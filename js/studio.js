// The setup flow: pick some ideas, then go from key to key recording them.
// It takes the place of the stage while it is open, right above the keyboard.

import { Booth } from './booth.js';
import { THEMES, ideaNamed, ideasFor } from './ideas.js';
import { COLOURS, NOTES, ORDER, isBlack } from './choir.js';

const $ = (sel) => document.querySelector(sel);

const COLOUR_NAMES = { c: 'red', d: 'orange', e: 'yellow', f: 'green', g: 'turquoise', a: 'blue', b: 'purple' };

function sayWhat({ say }) {
  if (!say) return 'Sing or say anything you like';
  return say.startsWith('a ') ? `Do ${say}` : `Sing or say “${say}”`;
}

// Take an idea for `note` out of the deck. If the ideas run from low to high,
// it is one of the two that suit the key best; the seven colours cover the
// whole range, and the keys either side carry on from its ends.
export function takeFor(deck, note) {
  if (deck[0]?.at === undefined) return deck.pop();
  const span = COLOURS.at(-1) - COLOURS[0];
  const want = Math.max(0, Math.min(1, (note - COLOURS[0]) / span));
  const best = [...deck].sort((a, b) => Math.abs(a.at - want) - Math.abs(b.at - want)).slice(0, 2);
  const chosen = best[Math.floor(Math.random() * best.length)];
  deck.splice(deck.indexOf(chosen), 1);
  return chosen;
}

export class Studio {
  // `changed` is called when the recordings change; `shut` when the flow
  // closes, with true if every colour has a sound.
  constructor({ sound, takes, keyEls, toneOf, changed, shut }) {
    Object.assign(this, { sound, takes, keyEls, toneOf, changed, shut });
    this.isOpen = false;
    this.theme = null;
    this.note = COLOURS[0];
    this.ideas = new Map(); // note -> the idea waiting to be recorded there
    this.deck = [];
    this.booth = new Booth({
      sound,
      takes,
      label: (note) => this.idea(note),
      show: (news) => this.show(news),
    });
  }

  build() {
    for (const theme of THEMES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'theme';
      button.dataset.theme = theme.id;
      const emoji = document.createElement('span');
      emoji.textContent = theme.emoji;
      button.append(emoji, theme.name);
      button.addEventListener('click', () => this.pick(theme.id));
      $('#themes').append(button);
    }
    for (const note of COLOURS) {
      const dot = document.createElement('li');
      dot.dataset.tone = this.toneOf(note);
      dot.dataset.dot = note;
      $('#boothDots').append(dot);
    }
    $('#boothRec').addEventListener('click', () => this.booth.go(this.note));
    $('#boothNext').addEventListener('click', () => this.next());
    $('#boothSwap').addEventListener('click', () => this.swap());
    $('#boothTheme').addEventListener('click', () => this.askTheme());
    $('#boothRub').addEventListener('click', () => this.rub());
    $('#boothDone').addEventListener('click', () => this.close());
    $('#boothName').addEventListener('input', (e) => this.rename(e.target.value.trimStart()));
    $('#boothName').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  }

  // ---- opening and closing ----

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    document.body.classList.add('booth-open');
    $('#booth').hidden = false;
    $('#stage').hidden = true;
    if (this.takes.has(this.note)) this.note = this.nextFree() ?? this.note;
    if (this.theme) this.pick(this.theme);
    else this.askTheme();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.booth.close();
    document.body.classList.remove('booth-open');
    $('#booth').hidden = true;
    $('#stage').hidden = false;
    this.point();
    this.shut(this.full);
  }

  get full() {
    return COLOURS.every((note) => this.takes.has(note));
  }

  // ---- step one: ideas ----

  askTheme() {
    this.booth.rest();
    $('#boothThemes').hidden = false;
    $('#boothCard').hidden = true;
    $('#boothTrouble').textContent = '';
    this.dots();
    this.point();
  }

  async pick(id) {
    if (id !== this.theme) {
      this.theme = id;
      this.ideas.clear();
      this.deck = [];
    }
    try {
      await this.booth.open();
    } catch (err) {
      this.askTheme();
      $('#boothTrouble').textContent = window.top !== window
        ? 'The microphone is blocked inside this preview. Open the page at its own address to record.'
        : `No microphone (${err.name}). Allow it in the browser's site settings and try again.`;
      return;
    }
    if (!this.isOpen) return this.booth.close(); // shut while the browser was asking
    $('#boothThemes').hidden = true;
    $('#boothCard').hidden = false;
    this.choose(this.note);
  }

  // ---- step two: a sound for each key ----

  deal(note) {
    if (this.theme === 'own' || !this.theme) return { emoji: '🎤', name: '', say: '' };
    if (!this.deck.length) {
      const used = [...this.takes.notes.map((n) => this.takes.get(n).name), ...[...this.ideas.values()].map((i) => i.name)];
      this.deck = ideasFor(this.theme, new Set(used));
      if (!this.deck.length) this.deck = ideasFor(this.theme); // been through them all: start again
    }
    return takeFor(this.deck, note);
  }

  // What the card shows for a key: the idea waiting, else what is recorded
  // there already, else a new idea.
  idea(note) {
    if (this.ideas.has(note)) return this.ideas.get(note);
    const take = this.takes.get(note);
    if (take) return { ...ideaNamed(take.name), emoji: take.emoji };
    this.ideas.set(note, this.deal(note));
    return this.ideas.get(note);
  }

  get recording() {
    return this.isOpen && this.booth.isOpen && !$('#boothCard').hidden;
  }

  // A key held down, here or on the real keyboard, picks it and records it.
  hold(note) {
    if (note !== this.note) this.choose(note);
    this.booth.hold(note);
  }

  release(note) {
    this.booth.release(note);
  }

  choose(note) {
    this.note = note;
    this.booth.rest();
  }

  // The next key with nothing on it. Colours come first, going back for any
  // that were skipped, then the other keys.
  nextFree() {
    const after = (list) => {
      const from = list.indexOf(this.note);
      return [...list.slice(from + 1), ...list.slice(0, Math.max(0, from))].find((n) => !this.takes.has(n));
    };
    return after(COLOURS) ?? after(ORDER);
  }

  next() {
    const from = ORDER.indexOf(this.note);
    this.choose(this.nextFree() ?? ORDER[(from + 1) % ORDER.length]);
  }

  swap() {
    this.ideas.set(this.note, this.deal(this.note));
    this.booth.rest();
    if (this.theme === 'own') $('#boothName').focus();
  }

  async rub() {
    await this.takes.remove(this.note);
    this.changed();
    this.booth.rest();
  }

  rename(name) {
    const idea = ideaNamed(name);
    if (this.takes.has(this.note) && !this.ideas.has(this.note)) {
      this.takes.rename(this.note, name, idea.emoji);
      this.changed();
    } else {
      this.ideas.set(this.note, idea);
    }
    $('#boothEmoji').textContent = idea.emoji;
    $('#boothSay').textContent = sayWhat(idea);
  }

  // ---- showing it ----

  show({ state, result, late }) {
    if (result === 'saved') {
      if (!late) this.ideas.delete(this.note);
      this.changed();
    }
    if (!this.isOpen) return;
    if (late) return this.dots();
    this.dots();
    this.point();

    const { note } = this;
    const idea = this.idea(note);
    const has = this.takes.has(note) && !this.ideas.has(note);
    const tone = this.toneOf(note);
    const busy = state !== 'ready';
    const live = state === 'listening' || state === 'singing';
    $('#boothCard').dataset.tone = tone;
    $('#boothCard').classList.toggle('live', live);
    $('#boothEmoji').textContent = idea.emoji;
    if (document.activeElement !== $('#boothName')) $('#boothName').value = idea.name;
    $('#boothSay').textContent = sayWhat(idea);

    const key = isBlack(note) ? 'this black key' : `the ${COLOUR_NAMES[tone]} key`;
    let says = `Press Record, or hold ${key}. You'll hear its note, then it's your turn.`;
    if (has) says = `This one is on ${key}. Do it again, or carry on.`;
    if (state === 'note') says = '🎵 This is the note. Get ready…';
    else if (state === 'listening') says = '🔴 Now! Nice and loud!';
    else if (state === 'singing') says = '🔴 Got you…';
    else if (state === 'saving') says = '…';
    else if (result === 'silent') says = "Didn't hear anything. Have another go, a bit louder.";
    else if (result === 'failed') says = "That one didn't work. Have another go.";
    else if (result === 'saved') {
      says = this.full && COLOURS.includes(note)
        ? "🎉 That's every colour, so the whole keyboard sings! Go and play, or carry on and give more keys their own sound."
        : `✅ That's on ${key}.`;
    }
    $('#boothStatus').textContent = says;

    $('#boothRec').disabled = busy;
    $('#boothRec').textContent = live ? '🔴 Now!' : has ? '↻ Again' : '⏺ Record';
    $('#boothNext').textContent = has ? 'Next →' : 'Skip →';
    $('#boothNext').classList.toggle('active', has && !busy);
    $('#boothSwap').hidden = this.theme === 'own' && !has;
    $('#boothSwap').textContent = this.theme === 'own' ? '✏️ Something new' : '🎲 Another idea';
    $('#boothRub').hidden = !has;
    this.meter();
  }

  dots() {
    for (const dot of $('#boothDots').children) {
      const note = +dot.dataset.dot;
      dot.classList.toggle('done', this.takes.has(note));
      dot.classList.toggle('now', note === this.note);
    }
    const { count } = this.takes;
    $('#boothCount').textContent = this.full
      ? `${count} of ${NOTES.length} keys`
      : `${COLOURS.filter((n) => this.takes.has(n)).length} of ${COLOURS.length} colours`;
    $('#boothDone').textContent = count ? "▶ Let's play" : '✕ Close';
    $('#boothDone').classList.toggle('active', this.full);
  }

  // Point at the key being recorded, and slide the keyboard along on a small
  // screen so that it can be seen.
  point() {
    for (const [note, node] of this.keyEls) node.classList.toggle('next', this.recording && note === this.note);
    if (!this.recording) return;
    const node = this.keyEls.get(this.note);
    const strip = node.closest('.keyboard-wrap');
    strip.scrollLeft = node.offsetLeft + node.offsetWidth / 2 - strip.clientWidth / 2;
  }

  // Keep the microphone level bar moving while the booth is open.
  meter() {
    if (this.metering) return;
    this.metering = true;
    const draw = () => {
      $('#boothMeter').style.width = `${Math.round(Math.sqrt(this.booth.level) * 100)}%`;
      if (this.booth.isOpen) requestAnimationFrame(draw);
      else this.metering = false;
    };
    draw();
  }
}
