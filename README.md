# 👄 Loudmouth

A toy keyboard you fill with your own voices. Record a moo, a la or a ho ho
ho, and play tunes with it.

**Play it: https://henryhadlow.github.io/loudmouth/**

It works with a USB MIDI keyboard (it was made for a 37-key Arturia MiniLab),
or with the mouse, a finger or the computer's own keys. Use Chrome, Edge or
Firefox on a computer for MIDI.

## Recording your sounds

1. Press **Record** and pick some ideas: animal sounds, body parts, Christmas, food,
   silly noises, a bit of everything, or your own.
2. Press the red button, or hold a key. You hear that key's note, then it is
   your turn. It stops by itself when you do.
3. **Next**, and round again.

Sing it or just say it: every sound is tuned to its key. The ideas are only
ideas, and you can type any name you like over them.

You don't have to fill all 37 keys. Seven sounds, one for each colour, fill the
whole keyboard, because a key without a sound borrows one from a key of the
same colour. Until something is recorded, the keys play a toy piano.

**Where the recordings go.** They stay in the browser they were made in, and are
never sent anywhere. To move them to another computer, or keep them safe, use
*Save to a file* and *Load a file* in the box of tricks.

## The rest

- **Song book.** Nine songs. *Show me* plays one, *My turn* points at each key and
  waits for you. **Demo** plays them all, one after another.
- **Silly pads.** Sixteen real recordings, all public domain
  ([credits](sounds/CREDITS.md)). Drag a sound file onto a pad to swap it.
- **Box of tricks.** Put one sound on every key, shuffle them, add echo or helium,
  or play *Find it!*
- **Setting up.** If the wrong keys light up or a knob does nothing, look at the
  bottom of the page.

## Changing things

It is a plain web page with nothing to build.

- Ideas to record are in `js/ideas.js`.
- Songs are in `songs.json`, as `[note, beats, word]`, where note 60 is middle C.
- Pad sounds are made by `tools/make_sounds.py`.

```bash
npm start   # then open http://localhost:8080
```

```bash
npm test
```
