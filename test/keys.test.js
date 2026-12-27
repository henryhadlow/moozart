// The pianos, the songs and the pads.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PIANOS, LOW, HIGH, NOTES, fold, isBlack, speed } from '../js/pianos.js';
import { SILLIES } from '../js/sillies.js';
import { level } from '../js/shelf.js';
import { Midi } from '../js/midi.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const wavs = (folder) => readdirSync(new URL(`../${folder}/`, import.meta.url)).filter((f) => f.endsWith('.wav')).sort();
const songs = JSON.parse(read('songs.json'));

test('two octaves, C to C', () => {
  assert.equal(NOTES.length, 25);
  assert.equal(LOW % 12, 0);
  assert.equal(HIGH - LOW, 24);
  assert.equal(NOTES.filter((n) => !isBlack(n)).length, 15);
});

test('every piano has one recording and says whose it is', () => {
  const credits = read('pianos/CREDITS.md');
  assert.deepEqual(PIANOS.map((p) => `${p.id}.wav`).sort(), wavs('pianos'));
  for (const p of PIANOS) {
    assert.ok(p.name && p.emoji && p.says);
    assert.ok(credits.includes(`\`${p.id}.wav\``), `credit for ${p.id}`);
  }
});

test('each key is a semitone up from the last, and the home key plays as recorded', () => {
  for (const p of PIANOS) {
    assert.ok(p.home >= LOW && p.home <= HIGH, p.name);
    assert.equal(speed(p, p.home), 1);
    assert.ok(Math.abs(speed(p, HIGH) / speed(p, LOW) - 4) < 1e-9);
  }
});

test('songs stay on the keyboard, and in time', () => {
  // Whole bars, give or take a pick-up at the start.
  const beats = { jingle: 64, wish: 25, deck: 64, twinkle: 48, buns: 16, ode: 32, frere: 32, birthday: 25 };
  for (const song of songs) {
    const notes = song.lines.flat();
    for (const [note, length, word] of notes) {
      assert.ok(note >= LOW && note <= HIGH && length > 0 && word, `${song.title}: ${note} ${length} ${word}`);
    }
    if (beats[song.id]) assert.equal(notes.reduce((sum, [, b]) => sum + b, 0), beats[song.id], song.title);
  }
  assert.equal(new Set(songs.map((s) => s.id)).size, songs.length);
});

test('sixteen pads, each with a recording and a line saying whose it is', () => {
  const credits = read('sounds/CREDITS.md');
  assert.equal(new Set(SILLIES.map((s) => s.id)).size, 16);
  assert.deepEqual(SILLIES.map((s) => `${s.id}.wav`).sort(), wavs('sounds'));
  for (const s of SILLIES) {
    assert.ok(s.name && s.emoji && typeof s.play === 'function');
    assert.ok(credits.includes(`\`${s.id}.wav\``), `credit for ${s.id}`);
  }
});

test('notes off either end fold back on', () => {
  assert.equal(fold(36), 48);
  assert.equal(fold(84), 72);
  assert.equal(fold(60), 60);
});

test('a sound dropped on a pad is brought to an even loudness', () => {
  const quiet = Float32Array.from({ length: 22050 }, (_, i) => 0.01 * Math.sin(i / 10));
  const loudest = Math.max(...level(quiet, 44100, 0.26));
  assert.ok(loudest > 0.2 && loudest <= 1, String(loudest));
});

test('teaching it your lowest key lines that key up with the lowest one on the page', () => {
  const played = [];
  const midi = new Midi({ note: (n) => played.push(n), change: () => {} });
  midi.findLowest();
  midi.noteOn(1, 36, 0.8);
  midi.noteOn(1, 60, 0.8);
  assert.deepEqual(played, [48, 72]);
});
