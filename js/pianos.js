// The pianos: a cat on every key, or a dog, or a clown's horn.
//
// Each one is a single short recording in pianos/, played faster for the high
// keys and slower for the low ones.

// home: the key the recording is at its own speed on. Most are above the middle,
//   as animals sound better slowed down than sped up.
export const PIANOS = [
  { id: 'miaow', name: 'Miaows', emoji: '🐱', says: 'Miaow', home: 67 },
  { id: 'woof', name: 'Woofs', emoji: '🐶', says: 'Woof', home: 65 },
  { id: 'moo', name: 'Moos', emoji: '🐮', says: 'Moo', home: 66 },
  { id: 'baa', name: 'Baas', emoji: '🐑', says: 'Baa', home: 64 },
  { id: 'honk', name: 'Clown horn', emoji: '🤡', says: 'Honk', home: 65 },
  { id: 'bell', name: 'Bike bell', emoji: '🚲', says: 'Ding', home: 58 },
  { id: 'quack', name: 'Quacks', emoji: '🦆', says: 'Quack', home: 62 },
  { id: 'fart', name: 'Farts', emoji: '💨', says: 'Parp', home: 64 },
  { id: 'burp', name: 'Burps', emoji: '🥤', says: 'Burp', home: 67 },
  { id: 'squeak', name: 'Squeaky toy', emoji: '🧸', says: 'Squeak', home: 63 },
  { id: 'boing', name: 'Boings', emoji: '🦘', says: 'Boing', home: 58 },
  { id: 'ribbit', name: 'Frogs', emoji: '🐸', says: 'Ribbit', home: 70 },
  { id: 'bee', name: 'Bees', emoji: '🐝', says: 'Bzzz', home: 63 },
];

// Two octaves, C to C. The songs all fit in them.
export const LOW = 48;
export const HIGH = 72;
export const NOTES = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);

const LETTERS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const letter = (note) => LETTERS[note % 12];
export const isBlack = (note) => letter(note).length > 1;

// Bring any note onto the keys, by octaves.
export function fold(note) {
  while (note < LOW) note += 12;
  while (note > HIGH) note -= 12;
  return note;
}

export const speed = (piano, note) => 2 ** ((note - piano.home) / 12);

export class Pianos {
  constructor(sound, base = 'pianos/') {
    this.sound = sound;
    this.base = base;
    this.ready = new Map(); // piano id -> AudioBuffer
  }

  async fetch(piano) {
    const buffer = await this.sound.load(`${this.base}${piano.id}.wav?v=2`);
    if (buffer) this.ready.set(piano.id, buffer);
    return buffer;
  }

  load() {
    return Promise.all(PIANOS.map((piano) => this.fetch(piano)));
  }

  // Sounds that share a `choke` id cut each other off: normally that is the same
  // key again, but a song played for you uses one id, so each sound makes way for
  // the next.
  sing(piano, note, velocity = 0.8, choke = note) {
    const play = (buffer) => this.sound.play(buffer, { rate: speed(piano, note), level: 0.45 + 0.75 * velocity, choke });
    if (this.ready.has(piano.id)) return play(this.ready.get(piano.id));
    // Not here yet: play it when it comes, unless the moment has gone.
    const asked = performance.now();
    this.fetch(piano).then((buffer) => { if (buffer && performance.now() - asked < 1500) play(buffer); });
  }
}
