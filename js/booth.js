// The recording side: your own sounds on the keys.
//
// Shelf: keeps things in this browser between visits. Nothing is sent anywhere.
// Takes: what you have recorded, one to a key, and each one sung on any key.
// Booth: the microphone. Plays a key's note, listens, and keeps what it hears.

import { analyse, carry, shift, trim, level, encodeWav, decodeWav, toBase64, fromBase64 } from './dsp.js';
import { LOW, HIGH } from './audio.js';

// ---- keeping things between visits -----------------------------------------------

// A little cupboard in the browser (IndexedDB). If the browser will not give
// us one, things are kept until the page is closed instead.
export class Shelf {
  constructor(name = 'loudmouth') {
    this.spare = new Map();
    this.db = new Promise((resolve) => {
      try {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('things');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async run(mode, work) {
    const db = await this.db;
    if (!db) return undefined;
    return new Promise((resolve) => {
      try {
        const request = work(db.transaction('things', mode).objectStore('things'));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  async put(key, value) {
    this.spare.set(key, value);
    await this.run('readwrite', (store) => store.put(value, key));
  }

  async remove(key) {
    this.spare.delete(key);
    await this.run('readwrite', (store) => store.delete(key));
  }

  // Everything whose key starts with `prefix`, as [key, value] pairs.
  async all(prefix) {
    const keys = await this.run('readonly', (store) => store.getAllKeys());
    const values = await this.run('readonly', (store) => store.getAll());
    const pairs = keys && values ? keys.map((k, i) => [k, values[i]]) : [...this.spare];
    return pairs.filter(([k]) => String(k).startsWith(prefix));
  }
}

// ---- the takes ---------------------------------------------------------------------

export const FILE_NAME = 'loudmouth-sounds.json';

export class Takes {
  constructor(sound, shelf) {
    this.sound = sound;
    this.shelf = shelf;
    this.takes = new Map(); // note -> { samples, rate, name, emoji, analysis? }
    this.cache = new Map(); // "from:note" -> AudioBuffer
    this.warming = 0;
  }

  has(note) { return this.takes.has(note); }
  get(note) { return this.takes.get(note); }
  get count() { return this.takes.size; }
  get notes() { return [...this.takes.keys()].sort((a, b) => a - b); }

  // Bring back what was recorded in this browser before.
  async restore() {
    for (const [key, take] of await this.shelf.all('key:')) {
      const note = +key.slice(4);
      if (note >= LOW && note <= HIGH && take?.samples?.length && !this.has(note)) this.set(note, take);
    }
    return this.count;
  }

  set(note, take) {
    this.forget(note);
    this.takes.set(note, take);
  }

  forget(note) {
    for (const id of [...this.cache.keys()]) if (id.startsWith(`${note}:`)) this.cache.delete(id);
  }

  store(note) {
    const { samples, rate, name, emoji } = this.get(note);
    return this.shelf.put(`key:${note}`, { samples, rate, name, emoji });
  }

  // Tidy a fresh recording and put it on a key. Returns the take, or null if
  // there was nothing to hear.
  async keep(note, raw, rate, { name = '', emoji = '🎤' } = {}) {
    const trimmed = trim(raw, rate);
    if (!trimmed) return null;
    const take = { samples: level(trimmed, rate), rate, name, emoji };
    this.set(note, take);
    await this.store(note);
    return take;
  }

  rename(note, name, emoji) {
    Object.assign(this.get(note), { name, emoji });
    return this.store(note);
  }

  async remove(note) {
    this.takes.delete(note);
    this.forget(note);
    await this.shelf.remove(`key:${note}`);
  }

  async clear() {
    for (const note of this.notes) await this.remove(note);
  }

  // The note a take was sung on, or null if it has none (a raspberry, say).
  pitch(note) {
    const take = this.get(note);
    if (!take) return null;
    take.analysis ??= analyse(take.samples, take.rate);
    return take.analysis.pitch;
  }

  // The take recorded on key `from`, sung on `note`.
  buffer(from, note) {
    const id = `${from}:${note}`;
    if (!this.cache.has(id)) {
      const take = this.get(from);
      const samples = this.pitch(from) === null
        ? shift(take.samples, take.rate, note - from) // no note to move, so just speed it up or down
        : carry(take.samples, take.rate, take.analysis, note);
      const buffer = this.sound.ctx.createBuffer(1, samples.length, take.rate);
      buffer.getChannelData(0).set(samples);
      this.cache.set(id, buffer);
    }
    return this.cache.get(id);
  }

  // Get [from, note] pairs ready one at a time, so the first press of a key
  // does not have to wait. A newer call takes over from an older one.
  warm(pairs) {
    const turn = ++this.warming;
    const jobs = [...pairs];
    const next = () => {
      const job = jobs.shift();
      if (!job || turn !== this.warming) return;
      if (this.has(job[0])) this.buffer(...job);
      setTimeout(next, 0);
    };
    this.sound.started.then(next);
  }

  // ---- files ----

  // Everything recorded, as the text of one file.
  write() {
    return JSON.stringify({
      what: 'Sounds for Loudmouth',
      version: 1,
      takes: this.notes.map((note) => {
        const { samples, rate, name, emoji } = this.get(note);
        return { note, name, emoji, rate, wav: toBase64(encodeWav(samples, rate)) };
      }),
    });
  }

  // Take in a file made by write(). Returns how many sounds it had. The file
  // is read right through first, so a bad one changes nothing.
  read(file) {
    if (!file || !Array.isArray(file.takes)) throw new Error('That is not a sounds file');
    const found = file.takes
      .filter((entry) => Number.isInteger(entry.note) && entry.note >= LOW && entry.note <= HIGH)
      .map(({ note, name, emoji, wav }) => [note, {
        ...decodeWav(fromBase64(wav)), name: String(name ?? '').slice(0, 24), emoji: String(emoji ?? '🎤').slice(0, 12),
      }]);
    for (const [note, take] of found) {
      this.set(note, take);
      this.store(note);
    }
    return found.length;
  }
}

// ---- the microphone -----------------------------------------------------------------

// How it goes: hold(note) plays the note to sing; release(note) starts
// listening; when the singing stops (or after three seconds) the take is
// tidied, kept and played back. go(note) does the hold and release for you.
// `label(note)` gives the name and picture to keep with a take. `show` is told
// about every change:
//   { state: 'closed' | 'ready' | 'note' | 'listening' | 'singing' | 'saving', note, result }
// where result is 'saved', 'silent' or 'failed' after a take.
export class Booth {
  constructor({ sound, takes, label, show }) {
    this.sound = sound;
    this.takes = takes;
    this.label = label;
    this.show = show;
    this.isOpen = false;
    this.state = 'closed';
    this.level = 0; // how loud the microphone is right now, 0 to 1
    this.note = null;
    this.take = null;
    this.stopTone = null;
    this.recent = [];
  }

  tell(state, extra = {}) {
    this.state = state;
    this.show({ state, note: this.note, ...extra });
  }

  async open() {
    if (this.isOpen) return;
    await this.sound.unlock();
    // Leave the voice alone: the browser's clean-up is meant for calls and
    // makes singing warble.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const ctx = this.sound.ctx;
    this.source = ctx.createMediaStreamSource(this.stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.source.connect(this.analyser);
    this.window = new Float32Array(this.analyser.fftSize);
    this.recent = [];
    this.timer = setInterval(() => this.listen(), 25);
    this.isOpen = true;
    this.tell('ready');
  }

  close() {
    if (!this.isOpen) return;
    this.drop();
    clearInterval(this.timer);
    this.source.disconnect();
    this.stream.getTracks().forEach((track) => track.stop());
    this.isOpen = false;
    this.level = 0;
    this.tell('closed');
  }

  // Play the note for a moment, then listen.
  go(note) {
    this.hold(note);
    this.pause = setTimeout(() => this.release(note), 900);
  }

  // A key has gone down: play its note for as long as it is held.
  hold(note) {
    this.drop();
    this.sound.hush('booth');
    this.note = note;
    // Nobody can sing the bottom octave, so play those notes an octave up.
    this.stopTone = this.sound.tone(note < 48 ? note + 12 : note);
    this.tell('note');
  }

  // The key has come up: stop the note, wait a moment for it to die away,
  // then start recording.
  release(note) {
    if (this.state !== 'note' || note !== this.note) return;
    this.quiet();
    const take = { note, chunks: [], loud: 0, heard: 0, lastLoud: 0, begun: 0 };
    this.take = take;
    this.tell('listening');
    setTimeout(() => {
      if (this.take !== take) return;
      try {
        take.recorder = new MediaRecorder(this.stream);
      } catch {
        this.take = null;
        return this.tell('ready', { result: 'failed' });
      }
      take.recorder.ondataavailable = (e) => take.chunks.push(e.data);
      take.recorder.onstop = () => this.finish(take);
      take.recorder.start();
      take.begun = performance.now();
    }, 140);
  }

  quiet() {
    clearTimeout(this.pause);
    this.stopTone?.();
    this.stopTone = null;
  }

  // Give up on the note or take in progress, if there is one.
  drop() {
    this.quiet();
    const take = this.take;
    this.take = null;
    if (take?.recorder?.state === 'recording') {
      take.dropped = true;
      take.recorder.stop();
    }
  }

  // Stop, and wait to be told what is next.
  rest() {
    this.drop();
    if (this.isOpen) this.tell('ready');
  }

  // Runs forty times a second while the booth is open: measures the
  // microphone, and decides when a take has started and finished.
  listen() {
    this.analyser.getFloatTimeDomainData(this.window);
    let sum = 0;
    for (const v of this.window) sum += v * v;
    const rms = Math.sqrt(sum / this.window.length);
    this.level = Math.min(1, rms * 5);

    // "Loud" means well above the quietest the room has been lately.
    this.recent.push(rms);
    if (this.recent.length > 120) this.recent.shift();
    const hush = Math.min(...this.recent);
    const loud = Math.max(0.006, hush * 4);

    const take = this.take;
    if (!take?.begun) return;
    const now = performance.now();
    if (rms > (take.heard ? loud * 0.6 : loud)) {
      take.loud++;
      take.lastLoud = now;
      if (!take.heard && take.loud >= 2) {
        take.heard = now;
        this.tell('singing');
      }
    } else if (!take.heard) {
      take.loud = 0;
    }
    const gaveUp = !take.heard && now - take.begun > 4000;
    const done = take.heard && (now - take.lastLoud > 550 || now - take.heard > 3000);
    if (gaveUp || done) {
      take.silent = gaveUp;
      this.take = null;
      this.tell('saving');
      take.recorder.stop();
    }
  }

  async finish(take) {
    if (take.dropped) return;
    let result = 'silent';
    if (!take.silent) {
      try {
        const label = this.label(take.note);
        const bytes = await new Blob(take.chunks, { type: take.recorder.mimeType }).arrayBuffer();
        const audio = await this.sound.ctx.decodeAudioData(bytes);
        if (await this.takes.keep(take.note, audio.getChannelData(0), audio.sampleRate, label)) result = 'saved';
      } catch (err) {
        console.warn(err);
        result = 'failed';
      }
    }
    // The next take may have begun while this one was being saved, or the
    // booth been shut: then say so without disturbing anything.
    if (this.state !== 'saving') return this.show({ state: this.state, note: this.note, result, late: true });
    if (result === 'saved') this.sound.play(this.takes.buffer(take.note, take.note), { choke: 'booth' });
    this.tell('ready', { result });
  }
}
