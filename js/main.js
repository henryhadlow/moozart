// Loudmouth. The page: keyboard, stage, pads, song book, tricks, and the
// wiring between them, the recording flow and the MIDI keyboard.

import { Sound, PARAMS, LOW, HIGH, fold } from './audio.js';
import { Choir, NOTES, isBlack, letter } from './choir.js';
import { Midi, targetLabel } from './midi.js';
import { SILLIES } from './sillies.js';
import { Shelf, Takes, FILE_NAME } from './booth.js';
import { Studio } from './studio.js';
import { level } from './dsp.js';

const $ = (sel) => document.querySelector(sel);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const songs = await fetch('songs.json').then((r) => r.json());
const sound = new Sound();
sound.loadPads();
const shelf = new Shelf();
const takes = new Takes(sound, shelf);
const choir = new Choir(sound, takes);

const keyEls = new Map(); // note -> button

// Every C is one colour, every D another, and so on up the rainbow. The black
// keys are all "sharp".
const TONES = { 0: 'c', 2: 'd', 4: 'e', 5: 'f', 7: 'g', 9: 'a', 11: 'b' };
const toneOf = (note) => TONES[note % 12] ?? 'sharp';

// ---- stage ----------------------------------------------------------------

const stage = $('#stage');
const big = $('#big');
big.classList.add('idle');

function restart(node, className) {
  node.classList.remove(className);
  void node.offsetWidth; // lets the animation run again
  node.classList.add(className);
}

function showBig(emoji, word, tone) {
  $('#bigEmoji').textContent = emoji;
  $('#bigWord').textContent = word;
  big.classList.remove('idle');
  stage.dataset.tone = tone;
  restart(big, 'pop');
}

function floatUp(text, x) {
  const layer = $('#floaters');
  if (layer.childElementCount > 40) return;
  const node = el('span', 'floater', text);
  node.style.left = `${x}px`;
  node.style.setProperty('--tilt', `${Math.round(Math.random() * 24 - 12)}deg`);
  node.addEventListener('animationend', () => node.remove());
  layer.append(node);
}

function confetti(pieces = '🎉⭐👄🎤🎵🎶🎈') {
  const layer = $('#floaters');
  const set = [...pieces];
  for (let i = 0; i < 36; i++) {
    const node = el('span', 'confetti', set[i % set.length]);
    node.style.left = `${Math.random() * 100}%`;
    node.style.animationDuration = `${1.2 + Math.random() * 1.4}s`;
    node.style.animationDelay = `${Math.random() * 0.4}s`;
    node.addEventListener('animationend', () => node.remove());
    layer.append(node);
  }
}

function banner(text) {
  const node = $('#banner');
  node.hidden = !text;
  node.textContent = text || '';
}

// ---- keyboard ---------------------------------------------------------------

const TYPING = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';', "'"];
let typingBase = 60;

function buildKeyboard() {
  const board = $('#keyboard');
  let whites = 0;
  for (const note of NOTES) {
    const black = isBlack(note);
    const node = el('button', `key ${black ? 'black' : 'white'}`);
    node.type = 'button';
    node.dataset.note = note;
    node.dataset.tone = toneOf(note);
    node.append(el('span', 'label'), el('span', 'typed'));
    if (black) node.style.left = `calc(${whites} * var(--white) - var(--black) / 2)`;
    else whites++;
    board.append(node);
    keyEls.set(note, node);
  }

  // Press, and slide from key to key with the button or finger held.
  const pointers = new Map(); // pointer id -> note
  const noteAt = (e) => {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('.key');
    return hit ? +hit.dataset.note : null;
  };
  const move = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const note = noteAt(e);
    const old = pointers.get(e.pointerId);
    if (note === old) return;
    if (old !== null) noteOff(old);
    pointers.set(e.pointerId, note);
    if (note !== null) noteOn(note, 0.8);
  };
  const lift = (e) => {
    const old = pointers.get(e.pointerId);
    if (old !== null && old !== undefined) noteOff(old);
    pointers.delete(e.pointerId);
  };
  board.addEventListener('pointerdown', (e) => {
    const note = noteAt(e);
    if (note === null) return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, note);
    noteOn(note, 0.8);
  });
  board.addEventListener('pointermove', move);
  board.addEventListener('pointerup', lift);
  board.addEventListener('pointercancel', lift);
  // Space or Enter on a focused key, for anyone using Tab to get around.
  board.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && e.target.dataset.note) {
      e.preventDefault();
      noteOn(+e.target.dataset.note, 0.8);
      setTimeout(() => noteOff(+e.target.dataset.note), 200);
    }
  });
}

// A key is blank until it has a sound of its own. Keys that borrow one stay
// blank too, unless a trick has moved the sounds about.
function labelKeys() {
  for (const [note, node] of keyEls) {
    const from = choir.sourceOf(note);
    const own = from === note;
    const name = own || choir.mode === 'one' || choir.mode === 'shuffle' ? takes.get(from) && (takes.get(from).name || '🎤') : '';
    node.querySelector('.label').textContent = name || '';
    node.setAttribute('aria-label', `${letter(note)}${Math.floor(note / 12) - 1}${name ? `, ${name}` : ''}`);
    const typed = TYPING[note - typingBase];
    node.querySelector('.typed').textContent = typed ? typed.toUpperCase() : '';
  }
}

// ---- playing ----------------------------------------------------------------

const pressedAt = new Map();

function noteOn(raw, velocity = 0.8, fromDemo = false) {
  sound.unlock();
  const note = fold(raw);
  const node = keyEls.get(note);
  node.classList.add('down');
  pressedAt.set(note, performance.now());
  // In the recording booth a key plays its note for you to sing, not its sound.
  if (studio.recording) return studio.hold(note);
  const sung = choir.sing(note, velocity, fromDemo ? 'demo' : note);

  showBig(sung.emoji, sung.name, toneOf(note));
  const box = node.getBoundingClientRect();
  floatUp(`${sung.emoji} ${sung.name}`, box.left + box.width / 2 - stage.getBoundingClientRect().left);

  if (!fromDemo) {
    guide.heard(note);
    game.heard(sung.from);
  }
}

function noteOff(raw) {
  const note = fold(raw);
  // Keep the key lit long enough to see, even for the quickest tap.
  const wait = Math.max(0, 110 - (performance.now() - (pressedAt.get(note) ?? 0)));
  setTimeout(() => keyEls.get(note).classList.remove('down'), wait);
  if (studio.recording) studio.release(note);
}

// ---- pads -------------------------------------------------------------------

const padEls = [];

function buildPads() {
  const grid = $('#pads');
  SILLIES.forEach((silly, i) => {
    const node = el('button', 'pad');
    node.type = 'button';
    node.dataset.learn = `pad:${i}`;
    node.append(el('span', 'pad-emoji', silly.emoji), el('span', 'pad-name', silly.name));
    node.addEventListener('pointerdown', (e) => {
      if (document.body.classList.contains('learning')) return;
      e.preventDefault();
      hitPad(i, 1);
    });
    node.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) hitPad(i, 1);
    });
    // Drop a sound file on a pad to make it yours.
    node.addEventListener('dragover', (e) => { e.preventDefault(); node.classList.add('drop'); });
    node.addEventListener('dragleave', () => node.classList.remove('drop'));
    node.addEventListener('drop', (e) => {
      e.preventDefault();
      node.classList.remove('drop');
      if (e.dataTransfer.files[0]) ownPad(i, e.dataTransfer.files[0]);
    });
    grid.append(node);
    padEls.push(node);
  });
  // A file dropped anywhere else should not replace the page.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  $('#padsBack').addEventListener('click', async () => {
    for (const [key] of await shelf.all('pad:')) await shelf.remove(key);
    sound.ownPads = [];
    padEls.forEach((node) => { node.classList.remove('own'); node.removeAttribute('title'); });
  });
}

function setOwnPad(i, { samples, rate, name }) {
  const buffer = sound.ctx.createBuffer(1, samples.length, rate);
  buffer.getChannelData(0).set(samples);
  sound.ownPads[i] = buffer;
  padEls[i].classList.add('own');
  padEls[i].title = name;
}

// Put a sound file of your own on pad `i`, and remember it.
async function ownPad(i, file) {
  await sound.unlock();
  let audio;
  try {
    audio = await sound.ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    return showBig('🤷', 'Not a sound file', 'pad');
  }
  // One channel, twelve seconds at most, about as loud as the other pads.
  const length = Math.min(audio.length, audio.sampleRate * 12);
  const mixed = new Float32Array(length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let n = 0; n < length; n++) mixed[n] += data[n] / audio.numberOfChannels;
  }
  const own = { samples: level(mixed, audio.sampleRate, 0.26), rate: audio.sampleRate, name: file.name };
  setOwnPad(i, own);
  await shelf.put(`pad:${SILLIES[i].id}`, own);
  hitPad(i, 1);
}

async function restoreOwnPads() {
  const saved = await shelf.all('pad:');
  if (!saved.length) return;
  await sound.started;
  for (const [key, own] of saved) {
    const i = padIndex(key.slice(4));
    if (i >= 0 && own?.samples?.length) setOwnPad(i, own);
  }
}

function hitPad(i, velocity = 1) {
  const silly = SILLIES[i];
  if (!silly) return;
  sound.unlock();
  sound.silly(i, 0.5 + 0.5 * velocity);
  showBig(silly.emoji, silly.name, 'pad');
  padEls[i].classList.add('hit');
  setTimeout(() => padEls[i].classList.remove('hit'), 140);
}

const padIndex = (id) => SILLIES.findIndex((s) => s.id === id);

// ---- song book --------------------------------------------------------------

const guide = {
  song: null,
  steps: [],
  pos: 0,
  state: 'idle', // idle | demo | turn
  medley: false, // the Demo button: song after song until it is pressed again
  timer: null,

  build() {
    const tabs = $('#songTabs');
    for (const song of songs) {
      const tab = el('button', 'button small', `${song.emoji} ${song.title}`);
      tab.type = 'button';
      tab.dataset.song = song.id;
      tab.addEventListener('click', () => this.choose(song));
      tabs.append(tab);
    }
    $('#demoBtn').addEventListener('click', () => (this.medley ? this.stop() : this.start('demo', true)));
    $('#showBtn').addEventListener('click', () => this.start('demo'));
    $('#turnBtn').addEventListener('click', () => this.start('turn'));
    $('#stopBtn').addEventListener('click', () => this.stop());
    this.choose(songs[0]);
  },

  choose(song) {
    this.stop();
    this.song = song;
    for (const tab of $('#songTabs').children) tab.classList.toggle('active', tab.dataset.song === song.id);
    const lyrics = $('#lyrics');
    lyrics.replaceChildren();
    this.steps = [];
    for (const line of song.lines) {
      const row = el('div', 'line');
      for (const [note, beats, word] of line) {
        const chip = el('span', `chip${beats >= 2 ? ' long' : ''}`, word);
        chip.dataset.tone = toneOf(note);
        row.append(chip);
        this.steps.push({ note, beats, chip });
      }
      lyrics.append(row);
    }
  },

  mark() {
    this.steps.forEach((s, i) => {
      s.chip.classList.toggle('done', this.state !== 'idle' && i < this.pos);
      s.chip.classList.toggle('now', this.state !== 'idle' && i === this.pos);
    });
    for (const node of keyEls.values()) node.classList.remove('next');
    const step = this.steps[this.pos];
    if (this.state === 'turn' && step) keyEls.get(step.note).classList.add('next');
  },

  start(state, medley = false) {
    this.stop();
    game.stop();
    studio.close();
    sound.unlock();
    this.state = state;
    this.medley = medley;
    this.pos = 0;
    $('#stopBtn').hidden = false;
    $('#demoBtn').classList.toggle('on', medley);
    $('#demoBtn').setAttribute('aria-pressed', medley);
    $('#showBtn').classList.toggle('active', state === 'demo' && !medley);
    $('#turnBtn').classList.toggle('active', state === 'turn');
    banner(state === 'turn' ? 'Your turn! Press the flashing key' : `${this.song.emoji} ${this.song.title}`);
    this.mark();
    if (state === 'demo') this.demo(performance.now() + 250);
  },

  // Play the song by itself. `due` is when the current step should sound;
  // timing each step from the last one's due time stops the beat drifting.
  demo(due) {
    this.timer = setTimeout(() => {
      const step = this.steps[this.pos];
      if (!step) return this.finish();
      const length = step.beats * 60000 / this.song.bpm;
      this.mark();
      noteOn(step.note, 0.85, true);
      setTimeout(() => noteOff(step.note), Math.min(length * 0.8, 400));
      this.pos++;
      this.demo(due + length);
    }, Math.max(0, due - performance.now()));
  },

  heard(note) {
    if (this.state !== 'turn') return;
    if (note !== this.steps[this.pos].note) return;
    this.pos++;
    if (this.pos >= this.steps.length) this.finish(true);
    else this.mark();
  },

  finish(cheer = false) {
    const wasTurn = this.state === 'turn';
    if (this.medley) {
      // Let the last note ring, then on to the next song in the book.
      const next = songs[(songs.indexOf(this.song) + 1) % songs.length];
      this.timer = setTimeout(() => {
        this.choose(next);
        this.start('demo', true);
      }, 1100);
      return;
    }
    this.stop();
    if (cheer || wasTurn) {
      banner('You did it! 🎉');
      confetti();
      setTimeout(() => sound.silly(padIndex('tada')), 500);
      setTimeout(() => banner(''), 3000);
    }
  },

  stop() {
    clearTimeout(this.timer);
    this.state = 'idle';
    this.medley = false;
    this.pos = 0;
    $('#stopBtn').hidden = true;
    $('#demoBtn').classList.remove('on');
    $('#demoBtn').setAttribute('aria-pressed', false);
    $('#showBtn').classList.remove('active');
    $('#turnBtn').classList.remove('active');
    if (!game.on) banner('');
    this.mark();
  },
};

// ---- find it! ---------------------------------------------------------------

// The names are hidden and it asks for one of your sounds. A key that borrows
// that sound counts as well.
const game = {
  on: false,
  target: null, // the key whose sound to find
  misses: 0,
  score: 0,
  wasHidden: false,

  // The sounds it can ask for: they need a name, and no two the same.
  get choices() {
    const names = new Map(takes.notes.map((note) => [takes.get(note).name, note]));
    names.delete('');
    return [...names.values()];
  },

  start() {
    guide.stop();
    studio.close();
    if (this.choices.length < 3) return;
    if (choir.mode === 'one' || choir.mode === 'plain') setMode('ours');
    this.on = true;
    this.score = 0;
    this.wasHidden = document.body.classList.contains('hide-words');
    document.body.classList.add('hide-words');
    $('#findBtn').classList.add('active');
    $('#findBtn').textContent = '■ Stop the game';
    this.next();
  },

  get name() {
    return takes.get(this.target)?.name.toUpperCase() ?? '';
  },

  next() {
    if (!this.on) return;
    for (const node of keyEls.values()) node.classList.remove('found', 'next');
    // Only sounds that are on a key just now: a shuffle can leave some out.
    const ready = this.choices.filter((n) => n !== this.target && NOTES.some((k) => choir.sourceOf(k) === n));
    this.target = ready[Math.floor(Math.random() * ready.length)];
    this.misses = 0;
    banner(`Find the ${this.name}!${this.score ? `  ⭐ ${this.score}` : ''}`);
  },

  keysFor() {
    return NOTES.filter((n) => choir.sourceOf(n) === this.target).map((n) => keyEls.get(n));
  },

  heard(from) {
    if (!this.on || this.waiting) return;
    // Two sounds with one name are as good as each other.
    if (from !== null && takes.get(from).name.toUpperCase() === this.name) {
      this.score++;
      this.keysFor().forEach((node) => node.classList.add('found'));
      banner(`Yes! That's the ${this.name}!  ⭐ ${this.score}`);
      confetti('⭐🎉');
      this.waiting = true;
      setTimeout(() => sound.silly(padIndex('tada'), 0.7), 450);
      setTimeout(() => { this.waiting = false; this.next(); }, 2200);
    } else if (++this.misses === 6) {
      this.keysFor()[0]?.classList.add('next'); // a nudge after a few goes
    }
  },

  stop() {
    if (!this.on) return;
    this.on = false;
    this.waiting = false;
    for (const node of keyEls.values()) node.classList.remove('found', 'next');
    document.body.classList.toggle('hide-words', this.wasHidden);
    $('#findBtn').classList.remove('active');
    $('#findBtn').textContent = '🔍 Find it!';
    banner('');
  },
};

// ---- tricks -----------------------------------------------------------------

const MODE_HELP = {
  ours: 'Your sounds. A key without one of its own borrows from a key of the same colour.',
  one: 'Every key plays the same sound. Now play any tune you like.',
  shuffle: 'The sounds have moved! Press Shuffle again to move them again.',
  plain: 'Just the notes, for working out a tune.',
};

function setMode(mode) {
  choir.setMode(mode, +$('#oneSound').value);
  refresh();
}

// Bring the page up to date after a recording comes or goes, or a trick
// moves them about.
function refresh() {
  if (!takes.count && (choir.mode === 'one' || choir.mode === 'shuffle')) choir.setMode('ours');
  const select = $('#oneSound');
  const chosen = select.value;
  select.replaceChildren(...takes.notes.map((note) => {
    const { name, emoji } = takes.get(note);
    return new Option(`${emoji} ${name || letter(note)}`, note);
  }));
  if (takes.has(+chosen)) select.value = chosen;
  if (choir.mode === 'one') choir.one = +select.value;

  for (const button of document.querySelectorAll('.mode')) {
    const { mode } = button.dataset;
    button.classList.toggle('active', mode === choir.mode);
    button.disabled = !takes.count && (mode === 'one' || mode === 'shuffle');
  }
  select.disabled = !takes.count;
  $('#modeHelp').textContent = takes.count || choir.mode === 'plain'
    ? MODE_HELP[choir.mode]
    : 'Nothing recorded yet, so the keys play a toy piano. Press Record at the top to change that.';
  $('#soundsSave').disabled = !takes.count;
  $('#soundsClear').disabled = !takes.count;
  $('#findBtn').disabled = !game.on && game.choices.length < 3;
  $('#gameHelp').textContent = game.choices.length < 3
    ? 'Record at least three sounds with names to play Find it!'
    : 'Find it! hides the names and asks for one of your sounds. Keep pressing keys until you find it.';
  labelKeys();
  takes.warm(choir.needs());
}

const sliderEls = {};

function buildTricks() {
  $('#oneSound').addEventListener('change', () => setMode('one'));
  for (const button of document.querySelectorAll('.mode')) {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  }

  const sliders = $('#sliders');
  for (const [name, param] of Object.entries(PARAMS)) {
    const row = el('label', 'slider');
    row.dataset.learn = name;
    const input = el('input');
    input.type = 'range';
    input.min = 0;
    input.max = 1;
    input.step = 0.005;
    input.value = param.initial;
    input.addEventListener('input', () => sound.set(name, +input.value));
    input.addEventListener('dblclick', () => setParam(name, param.initial));
    row.append(el('span', '', `${param.emoji} ${param.label}`), input);
    sliders.append(row);
    sliderEls[name] = input;
  }

  $('#findBtn').addEventListener('click', () => (game.on ? game.stop() : game.start()));
  $('#hideWords').addEventListener('change', (e) => {
    game.wasHidden = e.target.checked;
    document.body.classList.toggle('hide-words', e.target.checked || game.on);
  });
}

function setParam(name, value) {
  sound.set(name, value);
  if (sliderEls[name]) sliderEls[name].value = sound.values[name];
}

// ---- recordings ---------------------------------------------------------------

const studio = new Studio({
  sound,
  takes,
  keyEls,
  toneOf,
  changed: refresh,
  shut: (full) => {
    if (!full || guide.state !== 'idle') return;
    banner('Your keyboard is ready! 🎉');
    confetti();
    sound.silly(padIndex('tada'));
    setTimeout(() => { if (guide.state === 'idle' && !game.on) banner(''); }, 3000);
  },
});

function record() {
  if (studio.isOpen) return studio.close();
  guide.stop();
  game.stop();
  if (choir.mode !== 'ours') setMode('ours');
  sound.unlock();
  studio.open();
}

function buildSounds() {
  studio.build();
  $('#recBtn').addEventListener('click', record);
  $('#soundsClear').addEventListener('click', async () => {
    if (!window.confirm('Rub out every sound recorded in this browser?')) return;
    game.stop();
    await takes.clear();
    refresh();
  });
  $('#soundsSave').addEventListener('click', () => {
    const link = el('a');
    link.href = URL.createObjectURL(new Blob([takes.write()], { type: 'application/json' }));
    link.download = FILE_NAME;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    $('#soundsHelp').textContent = `Saved as ${FILE_NAME}. Load it on another computer to have the same sounds there.`;
  });
  $('#soundsLoad').addEventListener('click', () => $('#soundsFile').click());
  $('#soundsFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const count = takes.read(JSON.parse(await file.text()));
      $('#soundsHelp').textContent = `Loaded ${count} ${count === 1 ? 'sound' : 'sounds'} from ${file.name}.`;
    } catch {
      $('#soundsHelp').textContent = `${file.name} is not a sounds file.`;
    }
    refresh();
  });
}

// ---- MIDI -------------------------------------------------------------------

let blink = null;

const midi = new Midi({
  note: (note, velocity, on) => (on ? noteOn(note, velocity) : noteOff(note)),
  pad: (i, velocity) => hitPad(i, velocity),
  param: (name, value) => setParam(name, value),
  bend: (semitones) => sound.bend(semitones),
  change: () => showMidi(),
  activity: () => {
    const dot = $('#midiDot');
    dot.classList.add('blink');
    clearTimeout(blink);
    blink = setTimeout(() => dot.classList.remove('blink'), 90);
  },
});

let midiTrouble = null; // why there is no keyboard, if the browser told us

// The corner of the page shows a small light and, once one is plugged in, the
// keyboard's name. Anything longer waits until the light is clicked.
function showMidi() {
  const names = midi.inputs();
  $('#midiDot').classList.toggle('on', names.length > 0);
  $('#midiBtn').classList.toggle('on', names.length > 0);
  $('#midiText').textContent = names.length ? names.join(', ') : 'MIDI';
  $('#midiSay').textContent = names.length
    ? `Playing from ${names.join(' and ')}. If the wrong keys light up, see “Setting up” at the bottom of the page.`
    : midiTrouble
      || (midi.access
        ? 'No keyboard plugged in. Plug one in and it turns up here by itself.'
        : 'Not connected to a keyboard yet.');
  $('#midiConnect').hidden = !midi.supported || !!midi.access;
  $('#shiftValue').textContent = (midi.shift > 0 ? '+' : '') + midi.shift;
  $('#lowestBtn').classList.toggle('active', midi.findingLowest);
  $('#lowestBtn').textContent = midi.findingLowest ? 'Now press your lowest key' : 'Find my lowest key';

  const learning = document.body.classList.contains('learning');
  $('#learnBtn').classList.toggle('active', learning);
  $('#learnBtn').textContent = learning ? 'Done teaching' : 'Teach';
  for (const node of document.querySelectorAll('[data-learn]')) {
    node.classList.toggle('waiting', learning && midi.learning === node.dataset.learn);
  }
  if (!learning) $('#learnHelp').textContent = '';
  else if (midi.learning) {
    $('#learnHelp').textContent = `Now ${midi.learning.startsWith('pad:') ? 'hit a pad' : 'move a knob'} on your keyboard for ${targetLabel(midi.learning)}.`;
  } else if (lastTaught) {
    $('#learnHelp').textContent = `Got it: ${targetLabel(lastTaught)}. Click another, or press Done teaching.`;
  } else {
    $('#learnHelp').textContent = 'Click a slider or a pad on this page.';
  }
}

let lastTaught = null;

async function connectMidi() {
  midiTrouble = await midi.connect();
  showMidi();
}

function buildMidi() {
  const pill = $('#midiBtn');
  const pop = $('#midiPop');
  const open = (yes) => {
    pop.hidden = !yes;
    pill.setAttribute('aria-expanded', yes);
  };
  pill.addEventListener('click', () => open(pop.hidden));
  $('#midiConnect').addEventListener('click', connectMidi);
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !e.target.closest('.midi')) open(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') open(false);
  });
}

function buildSetup() {
  buildMidi();
  $('#lowestBtn').addEventListener('click', () => midi.findLowest(!midi.findingLowest));
  $('#shiftDown').addEventListener('click', () => midi.setShift(midi.shift - 1));
  $('#shiftUp').addEventListener('click', () => midi.setShift(midi.shift + 1));
  $('#resetBtn').addEventListener('click', () => { lastTaught = null; midi.reset(); });
  $('#learnBtn').addEventListener('click', () => {
    document.body.classList.toggle('learning');
    lastTaught = null;
    midi.learn(null);
  });
  // While teaching, a click on a slider or pad picks it instead of using it.
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('learning')) return;
    const target = e.target.closest('[data-learn]');
    if (!target) return;
    e.preventDefault();
    lastTaught = target.dataset.learn;
    midi.learn(target.dataset.learn);
  }, true);
}

// ---- typing on the computer keyboard ------------------------------------------

const typed = new Map(); // key -> note

function buildTyping() {
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.matches('select, input[type="text"]')) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') { guide.stop(); game.stop(); studio.close(); return; }
    if (key === 'z' || key === 'x') {
      typingBase = Math.max(LOW, Math.min(60, typingBase + (key === 'x' ? 12 : -12)));
      labelKeys();
      return;
    }
    const digit = /^Digit([1-8])$/.exec(e.code);
    if (digit) return hitPad(+digit[1] - 1 + (e.shiftKey ? 8 : 0), 1);
    const index = TYPING.indexOf(key);
    if (index < 0 || typingBase + index > HIGH) return;
    e.preventDefault();
    typed.set(key, typingBase + index);
    noteOn(typingBase + index, 0.8);
  });
  window.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    if (!typed.has(key)) return;
    noteOff(typed.get(key));
    typed.delete(key);
  });
}

// ---- go ---------------------------------------------------------------------

buildKeyboard();
buildPads();
buildTricks();
buildSounds();
restoreOwnPads();
buildSetup();
buildTyping();
guide.build();
refresh();
showMidi();

// The first screen. With nothing recorded yet the way in is to record; on
// later visits it is to play.
async function begin(then) {
  $('#start').hidden = true;
  await sound.unlock();
  connectMidi(); // if it cannot, the light in the corner says why when clicked
  then?.();
}

$('#startRecBtn').addEventListener('click', () => begin(record));
$('#startDemoBtn').addEventListener('click', () => begin(() => guide.start('demo', true)));
$('#startBtn').addEventListener('click', () => begin());

takes.restore().then((count) => {
  if (!count) return;
  refresh();
  $('#startSay').textContent = `Welcome back! Your ${count === 1 ? 'sound is' : `${count} sounds are`} on the keys.`;
  $('#startRecBtn').textContent = '🎤 Record more';
  $('#startRecBtn').classList.remove('first');
  $('#startBtn').classList.add('first');
  $('.start-buttons').prepend($('#startBtn'));
  if (!$('#start').hidden) $('#startBtn').focus();
});

// For poking around in the console.
window.loudmouth = { sound, choir, takes, studio, shelf, midi, guide, game, noteOn, noteOff, hitPad };
