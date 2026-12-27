// Which sound each key plays, the songs, the ideas, the pads and the files.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { LOW, HIGH } from '../js/audio.js';
import { PIANOS, Pianos, deal, fit, place } from '../js/pianos.js';
import { Choir, COLOURS, NOTES, ORDER, isBlack, lender } from '../js/choir.js';
import { Takes } from '../js/booth.js';
import { THEMES, ideaNamed, ideasFor } from '../js/ideas.js';
import { takeFor } from '../js/studio.js';
import { SILLIES } from '../js/sillies.js';

const songs = JSON.parse(readFileSync(new URL('../songs.json', import.meta.url)));

const homes = JSON.parse(readFileSync(new URL('../pianos/pianos.json', import.meta.url)));

const shelf = () => {
  const things = new Map();
  return {
    things,
    put: async (key, value) => { things.set(key, value); },
    remove: async (key) => { things.delete(key); },
    all: async (prefix) => [...things].filter(([k]) => k.startsWith(prefix)),
  };
};
const beep = () => Float32Array.from({ length: 22050 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 262 * i) / 44100));
const stubTakes = (notes) => ({
  notes, count: notes.length, has: (n) => notes.includes(n), get: (n) => (notes.includes(n) ? { name: `sound ${n}`, emoji: '🐮' } : undefined),
  buffer: (from, note) => `${from} on ${note}`,
});

test('a key with its own sound plays it; others borrow by colour, then by distance', () => {
  assert.equal(lender(60, []), null);
  assert.equal(lender(60, [60, 62]), 60);
  assert.equal(lender(36, [60, 38]), 60, 'same colour beats nearer');
  assert.equal(lender(48, [36, 60, 72]), 36, 'as near either way: either will do, but always the same one');
  assert.equal(lender(65, [60, 64]), 64, 'nearest when the colour has none');
});

test('one sound for each colour fills every white key with its own colour', () => {
  assert.equal(COLOURS.length, 7);
  for (const note of NOTES.filter((n) => !isBlack(n))) assert.equal(lender(note, COLOURS) % 12, note % 12);
});

test('the recording order visits every key once, colours first', () => {
  assert.equal(ORDER.length, 37);
  assert.deepEqual([...ORDER].sort((a, b) => a - b), NOTES);
  assert.deepEqual(ORDER.slice(0, 7), COLOURS);
});

test('our own piano plays our sounds, or a toy piano until there are some', () => {
  const played = [];
  const sound = { toy: (n) => `toy ${n}`, play: (buffer) => played.push(buffer) };
  const empty = new Choir(sound, stubTakes([]));
  assert.deepEqual(empty.sing(61), { from: null, name: 'C♯', emoji: '🎵' });
  const choir = new Choir(sound, stubTakes([60, 62, 64]));
  assert.deepEqual(choir.sing(72), { from: 60, name: 'sound 60', emoji: '🐮' });
  assert.deepEqual(played, ['toy 61', '60 on 72']);
  assert.equal(choir.needs().length, 37);
});

test('every piano has its recordings, credits, and a use for each', () => {
  const credits = readFileSync(new URL('../pianos/CREDITS.md', import.meta.url), 'utf8');
  const pianos = new Pianos({}, homes);
  const wanted = new Set();
  for (const piano of PIANOS) {
    assert.ok(piano.high - piano.low >= 12 && !isBlack(piano.low) && !isBlack(piano.high), piano.name);
    assert.ok(credits.includes(`| ${piano.id} |`), piano.name);
    for (const mixed of [false, true]) {
      for (let note = piano.low; note <= piano.high; note++) {
        const { url, rate } = pianos.clip(piano, note, mixed);
        wanted.add(url);
        assert.ok(rate > 0.35 && rate < 2.3, `${url} on ${note} at ${rate}`);
      }
    }
  }
  const there = readdirSync(new URL('../pianos/', import.meta.url)).filter((f) => f.endsWith('.wav')).map((f) => `pianos/${f}`);
  assert.deepEqual([...wanted].sort(), there.sort(), 'every recording is on a key, and every key has one');
});

test('one sound means one sound; all different means the neighbours differ', () => {
  const pianos = new Pianos({}, homes);
  for (const piano of PIANOS) {
    const keys = Array.from({ length: piano.high - piano.low + 1 }, (_, i) => piano.low + i);
    const same = keys.map((n) => pianos.clip(piano, n, false));
    assert.equal(new Set(same.map((c) => c.url)).size, 1);
    same.slice(1).forEach((c, i) => assert.ok(Math.abs(c.rate / same[i].rate - 2 ** (1 / 12)) < 1e-9, 'each key a semitone up'));
    const mixed = keys.map((n) => pianos.clip(piano, n, true).url);
    mixed.forEach((url, i) => assert.ok(!mixed.slice(i + 1, i + 3).includes(url), `${piano.name} ${i}`));
  }
  assert.deepEqual(deal([60, 60, 60], { low: 60, high: 65 }), [0, 1, 2, 0, 1, 2]);
});

test('songs move to suit the piano, and always fit on it', () => {
  for (const song of songs) {
    const notes = song.lines.flat().map(([note]) => note);
    for (const piano of PIANOS) {
      const there = notes.map((n) => n + place(song, piano));
      assert.ok(Math.min(...there) >= piano.low && Math.max(...there) <= piano.high, `${song.title} on ${piano.name}`);
      assert.ok(there.filter(isBlack).length / there.length < 0.15, `${song.title} on ${piano.name}: too many black keys`);
    }
    assert.equal(place(song, { low: LOW, high: HIGH }), 0, 'our own piano leaves songs where they are');
  }
});

test('songs stay on the keyboard, and in time', () => {
  // Whole bars, give or take a pick-up at the start.
  const beats = { jingle: 64, wish: 25, deck: 64, twinkle: 48, buns: 16, ode: 32, frere: 32, birthday: 25 };
  for (const song of songs) {
    const notes = song.lines.flat();
    for (const [note, length, word] of notes) {
      assert.ok(note >= 55 && note <= 72 && length > 0 && word, `${song.title}: ${note} ${length} ${word}`);
    }
    if (beats[song.id]) assert.equal(notes.reduce((sum, [, b]) => sum + b, 0), beats[song.id], song.title);
  }
  assert.equal(new Set(songs.map((s) => s.id)).size, songs.length);
});

test('every idea has a picture and a name, with none twice in a theme', () => {
  for (const theme of THEMES.filter((t) => t.ideas?.length)) {
    assert.ok(theme.ideas.length >= 14, theme.name);
    assert.equal(new Set(theme.ideas.map((i) => i[1])).size, theme.ideas.length, theme.name);
    for (const [emoji, name] of theme.ideas) assert.ok(emoji && name && name.length <= 18, name);
  }
  assert.ok(ideasFor('animals', new Set(['moo'])).every((i) => i.name !== 'moo'));
  assert.ok(ideasFor('mix').length > 60);
  assert.equal(ideaNamed(' Moo ').emoji, '🐮');
  assert.equal(ideaNamed('Santa').say, 'ho ho ho');
  assert.deepEqual(ideaNamed('Auntie Sue'), { emoji: '🎤', name: 'Auntie Sue', say: 'Auntie Sue' });
});

test('animals run from low to high along the keys', () => {
  for (let go = 0; go < 50; go++) {
    const deck = ideasFor('animals');
    const dealt = COLOURS.map((note) => takeFor(deck, note));
    assert.ok(['moo', 'parooo'].includes(dealt[0].name), dealt[0].name);
    assert.ok(['squeak', 'tweet'].includes(dealt[6].name), dealt[6].name);
    dealt.reduce((below, idea) => { assert.ok(idea.at > below.at, `${below.name} under ${idea.name}`); return idea; });
    assert.equal(deck.length, 13);
  }
  assert.equal(takeFor(ideasFor('food'), 60).at, undefined);
});

test('takes are kept, renamed, saved to a file and loaded again', async () => {
  const sound = { started: Promise.resolve() };
  const cupboard = shelf();
  const takes = new Takes(sound, cupboard);
  assert.equal(await takes.keep(60, new Float32Array(44100), 44100, { name: 'nothing' }), null);
  await takes.keep(60, beep(), 44100, { name: 'cow', emoji: '🐮' });
  await takes.rename(60, 'Daisy', '🎤');

  const next = new Takes(sound, cupboard);
  assert.equal(await next.restore(), 1);
  assert.equal(next.get(60).name, 'Daisy');

  const elsewhere = new Takes(sound, shelf());
  assert.equal(elsewhere.read(JSON.parse(takes.write())), 1);
  assert.equal(elsewhere.get(60).samples.length, takes.get(60).samples.length);
  assert.throws(() => elsewhere.read({ hello: 1 }), /not a sounds file/);
  assert.throws(() => elsewhere.read({ takes: [{ note: 62, wav: 'AAAA' }] }));
  assert.equal(elsewhere.count, 1, 'a bad file changes nothing');

  await next.clear();
  assert.equal(cupboard.things.size, 0);
});

test('sixteen pads, each with a recording and a line saying whose it is', () => {
  const credits = readFileSync(new URL('../sounds/CREDITS.md', import.meta.url), 'utf8');
  assert.equal(new Set(SILLIES.map((s) => s.id)).size, 16);
  for (const s of SILLIES) {
    assert.ok(s.name && s.emoji && typeof s.play === 'function');
    assert.ok(existsSync(new URL(`../sounds/${s.id}.wav`, import.meta.url)), s.id);
    assert.ok(credits.includes(`\`${s.id}.wav\``), `credit for ${s.id}`);
  }
});

test('notes off either end of a piano move onto it by octaves', () => {
  assert.equal(fit(36, { low: 55, high: 72 }), 60);
  assert.equal(fit(84, { low: 55, high: 72 }), 72);
  assert.equal(fit(60, { low: LOW, high: HIGH }), 60);
});
