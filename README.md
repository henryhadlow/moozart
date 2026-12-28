# 🐮 Moozart

Thirteen very silly pianos. Play tunes on miaows, moos, quacks, clown horns, bike
bells and worse.

**Play it: https://henryhadlow.github.io/moozart/**

It works with a USB MIDI keyboard (it was made for a 37-key Arturia MiniLab),
or with the mouse, a finger or the computer's own keys. Use Chrome, Edge or
Firefox on a computer for MIDI.

## The pianos

Miaows, woofs, moos, baas, clown horn, bike bell, quacks, farts, burps, squeaky
toy, boings, frogs and bees. Click one, or change with the left and right arrow keys.

Each one is a single real recording, played faster for the high keys and slower
for the low ones, over two octaves from C to C. They are all public domain
([credits](pianos/CREDITS.md)). Keys off either end of that play the same note in
the nearest octave.

## The rest

- **Song book.** Nine songs. *Show me* plays one, *My turn* points at each key and
  waits for you. **Demo** plays them all, on one piano after another.
- **Silly pads.** Sixteen real recordings, all public domain
  ([credits](sounds/CREDITS.md)). Drag a sound file onto a pad to swap it.
- **Knobs.** Echo, cave, helium and wobble.
- **Setting up.** If the wrong keys light up or a knob does nothing, look at the
  bottom of the page.

## Changing things

It is a plain web page with nothing to build.

- The pianos are in `js/pianos.js`. Their sounds are listed in
  `tools/pianos.json` and made by `tools/make_pianos.py`.
- Songs are in `songs.json`, as `[note, beats, word]`, where note 60 is middle C.
- Pad sounds are made by `tools/make_sounds.py`.

```bash
npm start   # then open http://localhost:8080
```

```bash
npm test
```
