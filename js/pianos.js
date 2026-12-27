// The pianos: a cat on every key, or a dog, or a clown's horn.
//
// Each one is made of short recordings in pianos/, played faster for the high
// keys and slower for the low ones. "One sound" uses the same recording on every
// key. "All different" shares out a dozen or so among them.

// low, high: the keys it has. A sped-up cow stops being a cow quite soon, so the
//   animals have fewer keys than the horns.
// best: the key its sounds are happiest around. Songs move up or down to be there.
export const PIANOS = [
  { id: 'miaow', name: 'Miaows', emoji: '🐱', says: 'Miaow', low: 55, high: 72, best: 65 },
  { id: 'woof', name: 'Woofs', emoji: '🐶', says: 'Woof', low: 52, high: 69, best: 60 },
  { id: 'moo', name: 'Moos', emoji: '🐮', says: 'Moo', low: 50, high: 67, best: 58 },
  { id: 'baa', name: 'Baas', emoji: '🐑', says: 'Baa', low: 53, high: 69, best: 61 },
  { id: 'honk', name: 'Clown horn', emoji: '🤡', says: 'Honk', low: 48, high: 72, best: 62 },
  { id: 'bell', name: 'Bike bell', emoji: '🚲', says: 'Ding', low: 48, high: 72, best: 60 },
  { id: 'quack', name: 'Quacks', emoji: '🦆', says: 'Quack', low: 55, high: 72, best: 64 },
  { id: 'fart', name: 'Farts', emoji: '💨', says: 'Parp', low: 48, high: 72, best: 63 },
  { id: 'burp', name: 'Burps', emoji: '🥤', says: 'Burp', low: 48, high: 72, best: 60 },
  { id: 'squeak', name: 'Squeaky toy', emoji: '🧸', says: 'Squeak', low: 53, high: 77, best: 65 },
  { id: 'boing', name: 'Boings', emoji: '🦘', says: 'Boing', low: 48, high: 72, best: 58 },
  { id: 'ribbit', name: 'Frogs', emoji: '🐸', says: 'Ribbit', low: 55, high: 74, best: 67 },
];

const isBlack = (note) => [1, 3, 6, 8, 10].includes(note % 12);

// How many keys up (or down) to move a song so that it sits where this piano
// sounds best. Black keys count against a place, as they are harder to play.
export function place(song, { low, high, best }) {
  if (best === undefined) return 0;
  const notes = song.lines.flat().map(([note]) => note);
  let found = 0;
  let least = Infinity;
  for (let by = low - Math.min(...notes); by <= high - Math.max(...notes); by++) {
    const far = Math.sqrt(notes.reduce((sum, n) => sum + (n + by - best) ** 2, 0) / notes.length);
    const cost = far + 8 * (notes.filter((n) => isBlack(n + by)).length / notes.length) + Math.abs(by) / 100;
    if (cost < least) [found, least] = [by, cost];
  }
  return found;
}

// Bring any note onto a piano's keys, by octaves.
export function fit(note, { low, high }) {
  while (note < low) note += 12;
  while (note > high) note -= 12;
  return note;
}

// Share sounds out among the keys, given the key each is most itself on. Every
// key gets one from nearby, but never the same as either of the last two keys.
export function deal(homes, { low, high }) {
  const dealt = [];
  const used = homes.map(() => 0);
  for (let note = low; note <= high; note++) {
    let best = 0;
    let least = Infinity;
    homes.forEach((home, i) => {
      const far = (note - home) * (note > home ? 1.4 : 1); // slower is better than faster
      const cost = far ** 2 / 4 + used[i] * 8 + (dealt.slice(-2).includes(i) ? 1000 : 0);
      if (cost < least) [best, least] = [i, cost];
    });
    used[best]++;
    dealt.push(best);
  }
  return dealt;
}

export class Pianos {
  // `homes` is pianos/pianos.json: the key each recording is at its own speed on.
  constructor(sound, homes, base = 'pianos/') {
    this.sound = sound;
    this.base = base;
    this.ready = new Map(); // url -> AudioBuffer
    this.clips = new Map(PIANOS.map((piano) => {
      const { same, mixed } = homes[piano.id];
      return [piano.id, {
        same: { url: `${base}${piano.id}.wav`, home: same },
        mixed: mixed.map((home, i) => ({ url: `${base}${piano.id}-${i + 1}.wav`, home })),
        dealt: deal(mixed, piano),
      }];
    }));
  }

  // Which recording a key plays, and how fast.
  clip(piano, note, mixed) {
    const clips = this.clips.get(piano.id);
    const { url, home } = mixed ? clips.mixed[clips.dealt[note - piano.low]] : clips.same;
    return { url, rate: 2 ** ((note - home) / 12) };
  }

  // Fetch what a piano needs, so that it is there when a key is pressed.
  async warm(piano, mixed) {
    const clips = this.clips.get(piano.id);
    await Promise.all((mixed ? clips.mixed : [clips.same]).map(({ url }) => this.fetch(url)));
  }

  async fetch(url) {
    const buffer = await this.sound.load(url);
    if (buffer) this.ready.set(url, buffer);
    return buffer;
  }

  sing(piano, note, mixed, velocity = 0.8, choke = note) {
    const { url, rate } = this.clip(piano, note, mixed);
    const play = (buffer) => this.sound.play(buffer, { rate, level: 0.45 + 0.75 * velocity, choke });
    if (this.ready.has(url)) return play(this.ready.get(url));
    // Not here yet: play it when it comes, unless the moment has gone.
    const asked = performance.now();
    this.fetch(url).then((buffer) => { if (buffer && performance.now() - asked < 1500) play(buffer); });
  }
}
