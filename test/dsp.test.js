// The recording booth's sums: finding the note in a recording, singing it on
// another note, trimming, and WAV files. The test singer is made of sums too:
// a buzz shaped like an open mouth, with a little wobble.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyse, carry, detectPitch, trim, level, shift, encodeWav, decodeWav, toBase64, fromBase64, noteHz,
} from '../js/dsp.js';

const near = (got, want, by, what) => assert.ok(got !== null && Math.abs(got - want) <= by, `${what}: wanted ${want}, got ${got}`);

function buzz(note, seconds, rate = 44100) {
  // A buzzy tone, a bit like a voice with no words.
  const x = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < x.length; i++) {
    for (let h = 1; h <= 6; h++) x[i] += Math.sin((2 * Math.PI * noteHz(note) * h * i) / rate) / (h * 4);
  }
  return x;
}

// Someone singing "aah": a buzz, louder around the resonances of a mouth, that
// swells, fades and never holds the note quite still.
function singer(note, seconds = 0.6, rate = 44100) {
  const x = new Float32Array(Math.round(seconds * rate));
  const mouth = (hz) => Math.exp(-(((hz - 800) / 350) ** 2)) + 0.6 * Math.exp(-(((hz - 1200) / 300) ** 2)) + 0.12;
  let turn = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / rate;
    const hz = noteHz(note + 0.25 * Math.sin(2 * Math.PI * 5.5 * t));
    turn += hz / rate;
    for (let h = 1; h * hz < 5000; h++) x[i] += Math.sin(2 * Math.PI * h * turn) * mouth(h * hz) / h ** 0.5;
    x[i] *= 0.12 * Math.min(1, t / 0.05, (seconds - t) / 0.1);
  }
  return { samples: x, rate };
}

test('finds the note of a plain tone', () => {
  for (const note of [38, 45, 57, 64, 72]) near(detectPitch(buzz(note, 0.6), 44100), note, 0.05, `note ${note}`);
});

test('hears no note in silence or hiss', () => {
  assert.equal(detectPitch(new Float32Array(20000), 44100), null);
  let seed = 1;
  const hiss = Float32Array.from({ length: 20000 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.5);
  assert.equal(detectPitch(hiss, 44100), null);
});

test('finds the note of a singer, low and high', () => {
  for (const note of [40, 45, 52, 57, 62, 67, 72]) {
    const { samples, rate } = singer(note);
    near(detectPitch(samples, rate), note, 0.3, `note ${note}`);
  }
});

test('sings a take on another key: in tune and the same length', () => {
  const { samples, rate } = singer(60);
  const analysis = analyse(samples, rate);
  for (const note of [48, 55, 60, 64, 72]) {
    const sung = carry(samples, rate, analysis, note);
    assert.equal(sung.length, samples.length, `length on ${note}`);
    near(detectPitch(sung, rate), note, 0.3, `on ${note}`);
  }
});

test('leaves a take with no note alone', () => {
  const thud = Float32Array.from({ length: 8000 }, (_, i) => Math.exp(-i / 300) * (i % 7 < 3 ? 0.5 : -0.5) * Math.sin(i * i));
  const analysis = analyse(thud, 44100);
  assert.equal(analysis.pitch, null);
  assert.equal(carry(thud, 44100, analysis, 60), thud);
});

test('speeding up changes note and length together', () => {
  const x = buzz(57, 0.5);
  const up = shift(x, 44100, 2);
  near(detectPitch(up, 44100), 59, 0.1, 'two semitones up');
  assert.ok(up.length < x.length);
});

test('trims the silence, and a clunk before the word', () => {
  const rate = 44100;
  const x = new Float32Array(rate * 3);
  x.set(buzz(60, 0.02).map((v) => v * 0.8), Math.round(0.2 * rate)); // key clunk
  x.set(buzz(60, 0.5), Math.round(1.2 * rate)); // the word
  const out = trim(x, rate);
  const seconds = out.length / rate;
  assert.ok(seconds > 0.5 && seconds < 0.7, `kept ${seconds} s`);
  assert.equal(trim(new Float32Array(rate), rate), null);
});

test('keeps a pause inside a word', () => {
  const rate = 44100;
  const x = new Float32Array(rate * 2);
  x.set(buzz(60, 0.25), Math.round(0.5 * rate)); // bel-ly
  x.set(buzz(60, 0.25), Math.round(0.9 * rate)); // but-ton
  const seconds = trim(x, rate).length / rate;
  assert.ok(seconds > 0.65 && seconds < 0.85, `kept ${seconds} s`);
});

test('levels a take without clipping it', () => {
  const quiet = buzz(60, 0.5).map((v) => v * 0.05);
  const out = level(quiet, 44100, 0.11);
  const rms = Math.sqrt(out.slice(4410, 17640).reduce((sum, v) => sum + v * v, 0) / 13230);
  assert.ok(Math.abs(rms - 0.11) < 0.01, `rms ${rms}`);
  const spike = new Float32Array(44100);
  spike[100] = 0.2;
  assert.ok(Math.max(...level(spike, 44100)) <= 0.951);
});

test('WAV files and base64 survive the round trip', () => {
  const x = buzz(60, 0.1, 22050);
  const back = decodeWav(fromBase64(toBase64(encodeWav(x, 22050))));
  assert.equal(back.rate, 22050);
  assert.equal(back.samples.length, x.length);
  for (let i = 0; i < x.length; i += 97) assert.ok(Math.abs(back.samples[i] - x[i]) < 1 / 16000);
  assert.throws(() => decodeWav(new Uint8Array(64)), /Not a WAV/);
});
