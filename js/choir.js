// Which recording each key plays.
//
// You never have to record all 37 keys. A key with no recording borrows one:
// from a key of its own colour (the same note, an octave or two away) if it
// can, or else from the nearest key. Seven recordings, one for each colour,
// are enough to fill the keyboard.

import { LOW, HIGH } from './audio.js';
import { shuffled } from './ideas.js';

export const NOTES = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);

const LETTERS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const letter = (note) => LETTERS[note % 12];
export const isBlack = (note) => LETTERS[note % 12].length > 1;

// The order to record in: the seven colours first, in the octave the songs
// use, then the other keys the songs use, then the rest of the white keys,
// then the black ones.
export const COLOURS = [60, 62, 64, 65, 67, 69, 71];
export const ORDER = [...new Set([
  ...COLOURS, 55, 57, 59, 72, 66,
  ...NOTES.filter((n) => !isBlack(n)).reverse(),
  ...NOTES.filter(isBlack).reverse(),
])];

// The key that `note` gets its recording from, or null if there are none.
export function lender(note, recorded) {
  const nearest = (list) => list.reduce((best, n) => (
    best === null || Math.abs(n - note) < Math.abs(best - note) ? n : best), null);
  const all = [...recorded];
  if (all.includes(note)) return note;
  return nearest(all.filter((n) => n % 12 === note % 12)) ?? nearest(all);
}

export class Choir {
  constructor(sound, takes) {
    this.sound = sound;
    this.takes = takes;
    this.mode = 'ours'; // ours | one | shuffle | plain
    this.one = null; // the key whose recording every key plays
    this.deal = new Map(); // shuffle: note -> the key it borrows from
  }

  // The key whose recording `note` plays just now, or null for the toy piano.
  sourceOf(note) {
    if (this.mode === 'plain' || !this.takes.count) return null;
    if (this.mode === 'one' && this.takes.has(this.one)) return this.one;
    if (this.mode === 'shuffle' && this.takes.has(this.deal.get(note))) return this.deal.get(note);
    return lender(note, this.takes.notes);
  }

  shuffle() {
    let pool = [];
    for (const note of NOTES) {
      if (!pool.length) pool = shuffled(this.takes.notes);
      this.deal.set(note, pool.pop());
    }
  }

  setMode(mode, one = this.one) {
    this.mode = mode;
    this.one = one;
    if (mode === 'shuffle') this.shuffle();
  }

  // Every recording and note the keyboard needs now, so they can be got ready.
  needs() {
    return NOTES.map((note) => [this.sourceOf(note), note]).filter(([from]) => from !== null);
  }

  // Play whatever belongs on this key, and say what it was. Sounds that share
  // a `choke` id cut each other off: normally that is the same key again, but
  // a song played for you uses one id, so each sound makes way for the next.
  sing(note, velocity = 0.8, choke = note) {
    const from = this.sourceOf(note);
    const buffer = from === null ? this.sound.toy(note) : this.takes.buffer(from, note);
    this.sound.play(buffer, { level: (from === null ? 0.6 : 1) * (0.45 + 0.75 * velocity), choke });
    const take = this.takes.get(from);
    return { from, name: take?.name || letter(note), emoji: take?.emoji || '🎵' };
  }
}
