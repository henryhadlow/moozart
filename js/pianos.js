// The pianos: a cat on every key, or a dog, or a clown's horn.
//
// Each one is made of short recordings in pianos/, played faster for the high
// keys and slower for the low ones. "One sound" uses the same recording on every
// key. "All different" shares out a dozen or so among them.

// low, high: the keys it has. A sped-up cow stops being a cow quite soon, so the
//   animals have fewer keys than the horns. Every piano has at least 55 to 72,
//   which is what the songs use.
export const PIANOS = [
  { id: 'miaow', name: 'Miaows', emoji: '🐱', says: 'Miaow', low: 55, high: 72 },
  { id: 'woof', name: 'Woofs', emoji: '🐶', says: 'Woof', low: 55, high: 72 },
  { id: 'moo', name: 'Moos', emoji: '🐮', says: 'Moo', low: 53, high: 72 },
  { id: 'baa', name: 'Baas', emoji: '🐑', says: 'Baa', low: 53, high: 72 },
  { id: 'honk', name: 'Clown horn', emoji: '🤡', says: 'Honk', low: 48, high: 72 },
  { id: 'bell', name: 'Bike bell', emoji: '🚲', says: 'Ding', low: 48, high: 72 },
  { id: 'quack', name: 'Quacks', emoji: '🦆', says: 'Quack', low: 55, high: 72 },
  { id: 'fart', name: 'Farts', emoji: '💨', says: 'Parp', low: 48, high: 72 },
  { id: 'burp', name: 'Burps', emoji: '🥤', says: 'Burp', low: 48, high: 72 },
  { id: 'squeak', name: 'Squeaky toy', emoji: '🧸', says: 'Squeak', low: 53, high: 77 },
  { id: 'boing', name: 'Boings', emoji: '🦘', says: 'Boing', low: 48, high: 72 },
  { id: 'ribbit', name: 'Frogs', emoji: '🐸', says: 'Ribbit', low: 55, high: 72 },
];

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
