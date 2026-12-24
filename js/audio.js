// The audio graph, playback and effects.

import { SILLIES } from './sillies.js';

export const LOW = 36; // C2
export const HIGH = 72; // C5

// Bring any note into the 37 keys the instrument has.
export function fold(note) {
  while (note < LOW) note += 12;
  while (note > HIGH) note -= 12;
  return note;
}

export const PARAMS = {
  volume: { label: 'Loud', emoji: '🔊', initial: 0.8 },
  echo: { label: 'Echo', emoji: '⛰️', initial: 0 },
  cave: { label: 'Cave', emoji: '🦇', initial: 0 },
  helium: { label: 'Helium', emoji: '🎈', initial: 0.5 },
  wobble: { label: 'Wobble', emoji: '🍮', initial: 0 },
};

export class Sound {
  constructor() {
    this.ctx = null; // made on the first click, as browsers require
    this.values = Object.fromEntries(Object.entries(PARAMS).map(([k, p]) => [k, p.initial]));
    this.bendSemis = 0;
    this.sounding = new Map(); // choke id -> { src, amp }
    this.cache = new Map(); // url -> Promise<AudioBuffer|null>
    this.padSounds = []; // the recording for each pad, once loaded
    this.ownPads = []; // sound files you have dropped on pads
    this.toys = new Map(); // note -> toy piano AudioBuffer
    this.started = new Promise((resolve) => { this.begin = resolve; });
  }

  build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    this.master.connect(limiter).connect(ctx.destination);

    this.bus = ctx.createGain();
    this.bus.connect(this.master);

    // Echo: a delay that feeds back through a filter, so repeats get duller.
    this.echoSend = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.3;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.5;
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 2600;
    this.bus.connect(this.echoSend).connect(delay);
    delay.connect(dull).connect(feedback).connect(delay);
    delay.connect(this.master);

    // Cave: reverb from a burst of decaying noise.
    this.caveSend = ctx.createGain();
    const cave = ctx.createConvolver();
    const seconds = 2.8;
    const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
      }
    }
    cave.buffer = impulse;
    this.bus.connect(this.caveSend).connect(cave).connect(this.master);

    // Pitch offset shared by every voice: helium and bend, plus the wobble.
    this.cents = ctx.createConstantSource();
    this.cents.offset.value = 0;
    this.cents.start();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6.5;
    this.wobbleDepth = ctx.createGain();
    this.wobbleDepth.gain.value = 0;
    lfo.connect(this.wobbleDepth);
    lfo.start();

    for (const name of Object.keys(PARAMS)) this.set(name, this.values[name]);
  }

  // Browsers keep audio silent until a click or key press, so this is called
  // from every one of those. The first call builds everything.
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this.build();
      this.begin();
    }
    if (this.ctx.state !== 'running') return this.ctx.resume().catch(() => {});
    return Promise.resolve();
  }

  set(name, value) {
    value = Math.max(0, Math.min(1, value));
    this.values[name] = value;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (name === 'volume') this.master.gain.setTargetAtTime(value * value * 1.6, now, 0.02);
    else if (name === 'echo') this.echoSend.gain.setTargetAtTime(value * 0.9, now, 0.02);
    else if (name === 'cave') this.caveSend.gain.setTargetAtTime(value * 1.4, now, 0.02);
    else if (name === 'wobble') this.wobbleDepth.gain.setTargetAtTime(value * 220, now, 0.02);
    else if (name === 'helium') this.updatePitch();
  }

  bend(semitones) {
    this.bendSemis = semitones;
    this.updatePitch();
  }

  // Helium is an octave either way, with a flat spot in the middle so the
  // slider is easy to put back to normal.
  heliumSemis() {
    const x = (this.values.helium - 0.5) * 2;
    const dead = 0.08;
    if (Math.abs(x) < dead) return 0;
    return Math.sign(x) * ((Math.abs(x) - dead) / (1 - dead)) * 12;
  }

  updatePitch() {
    if (!this.ctx) return;
    const cents = (this.heliumSemis() + this.bendSemis) * 100;
    this.cents.offset.setTargetAtTime(cents, this.ctx.currentTime, 0.015);
  }

  load(url) {
    if (!this.cache.has(url)) {
      this.cache.set(url, fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url}: ${r.status}`))))
        .then(async (bytes) => { await this.started; return this.ctx.decodeAudioData(bytes); })
        .catch((err) => { console.warn(err); return null; }));
    }
    return this.cache.get(url);
  }

  // Play a buffer. A new sound with the same `choke` id cuts the old one off,
  // so repeating a key restarts its sound instead of piling up.
  play(buffer, { rate = 1, level = 1, choke = null } = {}) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const live = !!src.detune;
    if (live) {
      this.cents.connect(src.detune);
      this.wobbleDepth.connect(src.detune);
    } else {
      src.playbackRate.value = rate * 2 ** ((this.heliumSemis() + this.bendSemis) / 12);
    }
    const amp = ctx.createGain();
    amp.gain.value = level;
    src.connect(amp).connect(this.bus);

    if (choke !== null) {
      const old = this.sounding.get(choke);
      if (old) {
        old.amp.gain.cancelScheduledValues(now);
        old.amp.gain.setTargetAtTime(0, now, 0.015);
        old.src.stop(now + 0.1);
      }
      this.sounding.set(choke, { src, amp });
    }
    src.onended = () => {
      if (live) {
        this.cents.disconnect(src.detune);
        this.wobbleDepth.disconnect(src.detune);
      }
      amp.disconnect();
      if (choke !== null && this.sounding.get(choke)?.src === src) this.sounding.delete(choke);
    };
    src.start(now);
  }

  // Stop whatever is sounding with this `choke` id.
  hush(choke) {
    const old = this.sounding.get(choke);
    if (!old) return;
    const now = this.ctx.currentTime;
    old.amp.gain.setTargetAtTime(0, now, 0.015);
    old.src.stop(now + 0.1);
    this.sounding.delete(choke);
  }

  // Fetch the pad recordings. Until one arrives (or if it never does) its
  // pad plays the made-up version from sillies.js instead.
  loadPads(base = 'sounds/') {
    return Promise.all(SILLIES.map((silly, i) => this.load(`${base}${silly.id}.wav`).then((buffer) => {
      this.padSounds[i] = buffer;
    })));
  }

  silly(index, level = 1) {
    const silly = SILLIES[index];
    if (!silly || !this.ctx) return;
    const buffer = this.ownPads[index] || this.padSounds[index];
    if (buffer) return this.play(buffer, { level: 0.7 * level, choke: `pad:${index}` });
    const out = this.ctx.createGain();
    out.gain.value = 0.9 * level;
    out.connect(this.bus);
    const dur = silly.play(this.ctx, out, this.ctx.currentTime + 0.005);
    setTimeout(() => out.disconnect(), (dur + 0.5) * 1000);
  }

  // A plain note to sing along to. Returns a function that stops it. It
  // skips the echo and the cave, so nothing is left ringing afterwards.
  tone(note) {
    const ctx = this.ctx;
    if (!ctx) return () => {};
    const now = ctx.currentTime;
    const hz = 440 * 2 ** ((note - 69) / 12);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(0.2, now + 0.03);
    amp.connect(this.master);
    const oscs = [[hz, 'triangle', 1], [hz * 2, 'sine', 0.3]].map(([f, type, gain]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(amp);
      osc.start(now);
      return osc;
    });
    return () => {
      const t = ctx.currentTime;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setTargetAtTime(0, t, 0.015);
      oscs.forEach((osc) => osc.stop(t + 0.12));
      setTimeout(() => amp.disconnect(), 300);
    };
  }

  // A toy piano note, for keys that have no sound of their own yet. It is an
  // ordinary buffer, so the knobs and the pitch strip work on it too.
  toy(note) {
    if (!this.toys.has(note)) {
      const { sampleRate } = this.ctx;
      const hz = 440 * 2 ** ((note - 69) / 12);
      const buffer = this.ctx.createBuffer(1, Math.floor(sampleRate * 1.3), sampleRate);
      const data = buffer.getChannelData(0);
      const parts = [[1, 0.5, 3.2], [2, 0.18, 4.5], [3, 0.12, 7], [5.4, 0.07, 14]].filter(([k]) => hz * k < sampleRate * 0.45);
      for (let i = 0; i < data.length; i++) {
        const t = i / sampleRate;
        const edge = Math.min(1, t / 0.003, (1.3 - t) / 0.05);
        for (const [k, gain, decay] of parts) data[i] += Math.sin(2 * Math.PI * hz * k * t) * gain * Math.exp(-decay * t) * edge;
      }
      this.toys.set(note, buffer);
    }
    return this.toys.get(note);
  }
}
