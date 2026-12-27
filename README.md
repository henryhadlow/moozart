# 👄 Loudmouth

Twelve very silly pianos. Play tunes on miaows, moos, quacks, clown horns, bike
bells and worse.

**Play it: https://henryhadlow.github.io/loudmouth/**

It works with a USB MIDI keyboard (it was made for a 37-key Arturia MiniLab),
or with the mouse, a finger or the computer's own keys. Use Chrome, Edge or
Firefox on a computer for MIDI.

## The pianos

Miaows, woofs, moos, baas, clown horn, bike bell, quacks, farts, burps, squeaky
toy, boings and frogs. Click one, or change with the left and right arrow keys.

- **One sound** puts the same miaow on every key, higher and lower.
- **All different** gives each key a different one, still in tune.

They are real recordings, all public domain ([credits](pianos/CREDITS.md)). Each
piano only has the keys it still sounds right on, so some are shorter than
others. Keys off either end of it play the same note in the nearest octave. Songs
move up or down to where the piano sounds best.

## The rest

- **Song book.** Nine songs. *Show me* plays one, *My turn* points at each key and
  waits for you. **Demo** plays them all, on one piano after another.
- **Silly pads.** Sixteen real recordings, all public domain
  ([credits](sounds/CREDITS.md)). Drag a sound file onto a pad to swap it.
- **Box of tricks.** Add echo, wobble or helium, or make your own piano.
- **Setting up.** If the wrong keys light up or a knob does nothing, look at the
  bottom of the page.

## Making your own piano

*Record our sounds*, in the box of tricks, gives you an idea for each key (a moo,
a ho ho ho), plays you the note and records your go at it. Every sound is tuned
to its key. Seven, one for each colour, fill the whole keyboard. Then there is
one more piano to pick: *Our sounds*.

Recordings stay in the browser they were made in, and are never sent anywhere. To
move them to another computer, use *Save to a file* and *Load a file*.

## Changing things

It is a plain web page with nothing to build.

- The pianos are in `js/pianos.js`. Their sounds are listed in
  `tools/pianos.json` and made by `tools/make_pianos.py`.
- Ideas to record are in `js/ideas.js`.
- Songs are in `songs.json`, as `[note, beats, word]`, where note 60 is middle C.
- Pad sounds are made by `tools/make_sounds.py`.

```bash
npm start   # then open http://localhost:8080
```

```bash
npm test
```
