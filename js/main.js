// Loudmouth. The page: pianos, keyboard, stage, pads, song book, tricks, and
// the wiring between them, the recording flow and the MIDI keyboard.

import { Sound, PARAMS, LOW, HIGH } from './audio.js';
import { PIANOS, Pianos, fit, place } from './pianos.js?v=2'; // new number when it changes, or browsers mix old and new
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

const [songs, homes] = await Promise.all(
  ['songs.json?v=2', 'pianos/pianos.json?v=2'].map((url) => fetch(url).then((r) => r.json())),
);
const sound = new Sound();
sound.loadPads();
const shelf = new Shelf();
const takes = new Takes(sound, shelf);
const choir = new Choir(sound, takes);
const pianos = new Pianos(sound, homes);

const keyEls = new Map(); // note -> button

// Every C is one colour, every D another, and so on up the rainbow. The black
// keys are all "sharp".
const TONES = { 0: 'c', 2: 'd', 4: 'e', 5: 'f', 7: 'g', 9: 'a', 11: 'b' };
const toneOf = (note) => TONES[note % 12] ?? 'sharp';

// ---- pianos ----------------------------------------------------------------

// The one made of our own recordings. It has all 37 keys, and is only offered
// once there is something on it.
const OURS = { id: 'ours', name: 'Our sounds', emoji: '🎤', low: LOW, high: HIGH };
const REMEMBER = 'loudmouth.piano.v1';

let piano = PIANOS[0];
let mixed = false; // a different sound on every key?
const tiles = new Map(); // piano id -> button

const onOffer = () => (takes.count ? [...PIANOS, OURS] : PIANOS);

function buildPianos() {
  for (const each of [...PIANOS, OURS]) {
    const tile = el('button', 'tile');
    tile.type = 'button';
    tile.dataset.piano = each.id;
    tile.append(el('span', 'tile-emoji', each.emoji), el('span', 'tile-name', each.name));
    tile.addEventListener('click', () => choosePiano(each));
    $('#pianos').append(tile);
    tiles.set(each.id, tile);
  }
  $('#sameBtn').addEventListener('click', () => chooseMixed(false));
  $('#mixedBtn').addEventListener('click', () => chooseMixed(true));

  try {
    const last = JSON.parse(localStorage.getItem(REMEMBER));
    piano = PIANOS.find((p) => p.id === last?.id) ?? piano;
    mixed = !!last?.mixed;
    typingBase = piano.best < 62 ? 48 : 60;
  } catch { /* nothing remembered */ }
}

function remember() {
  try { localStorage.setItem(REMEMBER, JSON.stringify({ id: piano.id, mixed })); } catch { /* no matter */ }
}

// Put a piano on the keyboard.
function setPiano(next) {
  const resize = next.low !== piano.low || next.high !== piano.high;
  piano = next;
  typingBase = piano.best < 62 ? 48 : 60; // the C that puts most of its keys under your fingers
  if (resize) drawKeys();
  guide.lay(); // the song moves too, and keeps its place if you are half way through
  refresh();
}

// Someone picked one: put it on, and let them hear it.
function choosePiano(next) {
  sound.unlock();
  if (next !== piano) {
    game.stop();
    studio.close();
    setPiano(next);
    remember();
  }
  if (guide.state !== 'demo') hello();
}

function chooseMixed(yes) {
  sound.unlock();
  mixed = yes;
  refresh();
  remember();
  if (guide.state !== 'demo') hello();
}

// One go of the piano, or with a sound for every key, three.
function hello() {
  const notes = mixed && piano !== OURS ? [60, 64, 67] : [60];
  notes.forEach((note, i) => setTimeout(() => {
    if (guide.state === 'demo') return;
    noteOn(note, 0.8, true);
    setTimeout(() => noteOff(note), 200);
  }, i * 330));
}

function stepPiano(by) {
  const list = onOffer();
  choosePiano(list[(list.indexOf(piano) + by + list.length) % list.length]);
}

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

function drawKeys() {
  const board = $('#keyboard');
  board.replaceChildren();
  keyEls.clear();
  let whites = 0;
  for (let note = piano.low; note <= piano.high; note++) {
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
  board.style.setProperty('--whites', whites);
}

function buildKeyboard() {
  const board = $('#keyboard');
  drawKeys();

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

// Keys are blank, except the ones we have recorded a sound for ourselves.
function labelKeys() {
  for (const [note, node] of keyEls) {
    const name = piano === OURS && takes.has(note) ? takes.get(note).name || '🎤' : '';
    node.querySelector('.label').textContent = name;
    node.setAttribute('aria-label', `${letter(note)}${Math.floor(note / 12) - 1}${name ? `, ${name}` : ''}`);
    const typed = TYPING[note - typingBase];
    node.querySelector('.typed').textContent = typed ? typed.toUpperCase() : '';
  }
}

// ---- playing ----------------------------------------------------------------

const pressedAt = new Map();

function noteOn(raw, velocity = 0.8, fromDemo = false) {
  sound.unlock();
  const note = fit(raw, piano);
  const node = keyEls.get(note);
  node.classList.add('down');
  pressedAt.set(note, performance.now());
  // In the recording booth a key plays its note for you to sing, not its sound.
  if (studio.recording) return studio.hold(note);
  const choke = fromDemo ? 'demo' : note;
  let sung = { from: null, emoji: piano.emoji, name: piano.says };
  if (piano === OURS) sung = choir.sing(note, velocity, choke);
  else pianos.sing(piano, note, mixed, velocity, choke);

  showBig(sung.emoji, sung.name, toneOf(note));
  const box = node.getBoundingClientRect();
  floatUp(`${sung.emoji} ${sung.name}`, box.left + box.width / 2 - stage.getBoundingClientRect().left);

  if (!fromDemo) {
    guide.heard(note);
    game.heard(sung.from);
  }
}

function noteOff(raw) {
  const note = fit(raw, piano);
  // Keep the key lit long enough to see, even for the quickest tap.
  const wait = Math.max(0, 110 - (performance.now() - (pressedAt.get(note) ?? 0)));
  setTimeout(() => keyEls.get(note)?.classList.remove('down'), wait);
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
    this.lay();
  },

  // Set the song out for the piano that is on, moved to where it sounds best.
  lay() {
    const by = place(this.song, piano);
    const lyrics = $('#lyrics');
    lyrics.replaceChildren();
    this.steps = [];
    for (const line of this.song.lines) {
      const row = el('div', 'line');
      for (const [written, beats, word] of line) {
        const note = written + by;
        const chip = el('span', `chip${beats >= 2 ? ' long' : ''}`, this.song.letters ? letter(note) : word);
        chip.dataset.tone = toneOf(note);
        row.append(chip);
        this.steps.push({ note, beats, chip });
      }
      lyrics.append(row);
    }
    this.mark();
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
      // Let the last note ring, then on to the next song in the book, and the
      // next piano to play it on.
      const next = songs[(songs.indexOf(this.song) + 1) % songs.length];
      const list = onOffer();
      const other = list[(list.indexOf(piano) + 1) % list.length];
      if (other !== OURS) pianos.warm(other, mixed);
      this.timer = setTimeout(() => {
        setPiano(other);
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
    if (piano !== OURS) setPiano(OURS);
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
    const ready = this.choices.filter((n) => n !== this.target);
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

// Bring the page up to date after a new piano, or a recording comes or goes.
function refresh() {
  if (piano === OURS && !takes.count && !studio.isOpen) {
    piano = PIANOS[0];
    drawKeys();
    guide.lay();
  }
  tiles.get('ours').hidden = !takes.count && piano !== OURS;
  for (const [id, tile] of tiles) {
    tile.classList.toggle('active', id === piano.id);
    tile.setAttribute('aria-pressed', id === piano.id);
  }
  for (const [id, on] of [['#sameBtn', !mixed], ['#mixedBtn', mixed]]) {
    $(id).classList.toggle('active', on && piano !== OURS);
    $(id).setAttribute('aria-pressed', on);
    $(id).disabled = piano === OURS;
  }

  $('#soundsSave').hidden = !takes.count;
  $('#soundsClear').hidden = !takes.count;
  $('#findRow').hidden = !game.on && game.choices.length < 3;
  labelKeys();
  if (piano === OURS) takes.warm(choir.needs());
  else pianos.warm(piano, mixed);
}

const sliderEls = {};

function buildTricks() {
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
    refresh();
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
  sound.unlock();
  piano = OURS;
  typingBase = 60;
  drawKeys();
  guide.lay();
  studio.open();
  refresh();
  $('#booth').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // the button is further down the page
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
    if (takes.count) setPiano(OURS);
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
      typingBase = Math.max(piano.low - (piano.low % 12), Math.min(60, typingBase + (key === 'x' ? 12 : -12)));
      labelKeys();
      return;
    }
    if ((key === 'arrowleft' || key === 'arrowright') && !e.target.matches('input')) {
      e.preventDefault();
      return stepPiano(key === 'arrowright' ? 1 : -1);
    }
    const digit = /^Digit([1-8])$/.exec(e.code);
    if (digit) return hitPad(+digit[1] - 1 + (e.shiftKey ? 8 : 0), 1);
    const index = TYPING.indexOf(key);
    if (index < 0 || !keyEls.has(typingBase + index)) return;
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

buildPianos();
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

// The first screen.
async function begin(then) {
  $('#start').hidden = true;
  await sound.unlock();
  connectMidi(); // if it cannot, the light in the corner says why when clicked
  then?.();
}

$('#startDemoBtn').addEventListener('click', () => begin(() => guide.start('demo', true)));
$('#startBtn').addEventListener('click', () => begin());

// Fetch the other pianos too, so that each is ready when it is picked.
Promise.all(PIANOS.map((each) => pianos.warm(each, false)));
takes.restore().then((count) => { if (count) refresh(); });

// For poking around in the console.
window.loudmouth = {
  get piano() { return piano; }, get mixed() { return mixed; }, pianos, setPiano, sound, choir, takes, studio, shelf, midi, guide, game, noteOn, noteOff, hitPad,
};
