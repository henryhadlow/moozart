#!/usr/bin/env python3
"""Fetch the sound each piano is made of, and put it in tune.

Like the pads, these are public domain recordings from freesound.org, listed in
tools/pianos.json. Each is cut out of its recording, evened out, and nudged by
less than half a semitone so that it lands exactly on a note. The page plays it
faster or slower to get the other keys.

    python tools/make_pianos.py              # all of them
    python tools/make_pianos.py moo quack    # just these

It writes pianos/<name>.wav and pianos/CREDITS.md.

To swap a sound, change its line in tools/pianos.json: the recording, where the
sound starts and stops in it (seconds), and roughly what note it is on (60 is
middle C). Then set `home` for it in js/pianos.js to the note this prints, give
or take whole octaves. Short single hits work best. Needs what make_sounds.py
needs.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from make_sounds import RATE, fade, fetch, level, page, trim

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'pianos'
PIANOS = json.loads((HERE / 'pianos.json').read_text())
LONGEST = 1.1  # seconds


def find_note(x, about):
    """The exact note of the loudest part of `x`, given roughly what it is."""
    n = min(len(x), int(0.16 * RATE))
    power = np.convolve(x ** 2, np.ones(n), mode='valid')
    a = int(power.argmax())
    part = x[a:a + n] * np.hanning(n)
    size = 1 << 19
    spectrum = np.abs(np.fft.rfft(part, size))
    best, found = -1.0, float(about)
    for note in np.arange(about - 1.2, about + 1.2, 0.02):
        hz = 440 * 2 ** ((note - 69) / 12)
        tones = np.arange(1, 13) * hz
        tones = tones[tones < 10000]
        score = np.sqrt(spectrum[np.round(tones * size / RATE).astype(int)]).sum()
        if score > best:
            best, found = score, float(note)
    return found


def make(name, part):
    x = fetch(part)[int(part['start'] * RATE):int(part['stop'] * RATE)]
    x = trim(x, head=0.12)
    if len(x) > LONGEST * RATE:
        x = fade(x[:int(LONGEST * RATE)], end=0.35)
    x = fade(x, start=0.004, end=0.05)
    was = find_note(x, part['note'])
    note = round(was)
    # Speed it up or down by the odd bit, to sit exactly on the note.
    x = resample_poly(x, 4000, round(4000 * 2 ** ((note - was) / 12)))
    x = level(fade(x, end=0.02))
    sf.write(OUT / f'{name}.wav', x, RATE, subtype='PCM_16')
    print(f'{name:<7} {len(x) / RATE:4.2f}s  was on {was:5.2f}, now on {note}')


def credits():
    lines = [
        '# Where the piano sounds came from',
        '',
        'Each piano is one real recording that its maker released into the public',
        'domain ([Creative Commons 0](https://creativecommons.org/publicdomain/zero/1.0/))',
        'on [Freesound](https://freesound.org). Thank you, all of you, and your animals.',
        '',
        '| Piano | Recording | By |',
        '|---|---|---|',
    ]
    for name, part in PIANOS.items():
        lines.append(f"| `{name}.wav` | [{part['title']}]({page(part)}) | {part['user']} |")
    lines += ['', 'They were cut, levelled and tuned by `tools/make_pianos.py`.', '']
    (OUT / 'CREDITS.md').write_text('\n'.join(lines))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('names', nargs='*', help='which to make (default: all)')
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True)
    for name in args.names or PIANOS:
        if name not in PIANOS:
            sys.exit(f'No such piano: {name}. Choose from {", ".join(PIANOS)}')
        make(name, PIANOS[name])
    credits()


if __name__ == '__main__':
    main()
