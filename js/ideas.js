// Things to sing into the keyboard. Each idea is [picture, name, what to say];
// leave the last one out when you just say the name. Add your own freely.

export const THEMES = [
  {
    id: 'animals', name: 'Animal sounds', emoji: '🐮',
    lowToHigh: true, // deepest first: they are dealt to the keys in this order
    ideas: [
      ['🐘', 'parooo'], ['🐮', 'moo'], ['🦁', 'roar'], ['🐷', 'oink'], ['🐸', 'ribbit'], ['🐶', 'woof'],
      ['🐑', 'baa'], ['🐴', 'neigh'], ['🦃', 'gobble'], ['🦆', 'quack'], ['🐺', 'awooo'], ['🦉', 'twit-twoo'],
      ['🐵', 'ooh-ooh'], ['🐔', 'cluck'], ['🐓', 'cock-a-doodle'], ['🐝', 'buzz'], ['🐱', 'miaow'],
      ['🐍', 'hiss'], ['🐦', 'tweet'], ['🐭', 'squeak'],
    ],
  },
  {
    id: 'body', name: 'Body parts', emoji: '👃',
    ideas: [
      ['👃', 'nose'], ['😋', 'tummy'], ['💪', 'elbow'], ['🦵', 'knee'], ['🦶', 'toes'], ['👂', 'ear'],
      ['🧔', 'chin'], ['👍', 'thumb'], ['🤨', 'eyebrow'], ['☝️', 'finger'], ['🦷', 'teeth'], ['💇', 'hair'],
      ['🤷', 'shoulders'], ['✋', 'hand'], ['👀', 'eyes'], ['👅', 'tongue'], ['🧠', 'brain'], ['🦒', 'neck'],
      ['👄', 'mouth'], ['🙂', 'head'],
    ],
  },
  {
    id: 'christmas', name: 'Christmas', emoji: '🎄',
    ideas: [
      ['🎅', 'Santa', 'ho ho ho'], ['🧝', 'elf', 'hee hee'], ['🦌', 'reindeer'], ['⛄', 'snowman', 'brrr'],
      ['🔔', 'bells', 'jingle jingle'], ['🥬', 'sprout'], ['🧨', 'cracker', 'bang'], ['🎁', 'present', 'ooooh'],
      ['⭐', 'star', 'twinkle'], ['👼', 'angel', 'aaaah'], ['🦃', 'turkey', 'gobble gobble'],
      ['🎶', 'carol', 'fa la la'], ['🥧', 'mince pie', 'yum'], ['🧦', 'stocking'], ['🍮', 'pudding'],
      ['😴', 'Grandad', 'a big snore'], ['🛷', 'sleigh', 'wheee'], ['🍊', 'satsuma'],
    ],
  },
  {
    id: 'food', name: 'Food', emoji: '🍌',
    ideas: [
      ['🍌', 'banana'], ['🥒', 'pickle'], ['🧀', 'cheese'], ['🍜', 'noodle'], ['🍮', 'jelly'], ['🍕', 'pizza'],
      ['🥞', 'pancake'], ['🥔', 'potato'], ['🍿', 'popcorn'], ['🥦', 'broccoli'], ['🍊', 'marmalade'],
      ['🍞', 'toast'], ['🍩', 'doughnut'], ['🥕', 'carrot'], ['🍝', 'spaghetti'], ['🥚', 'egg'],
      ['🍓', 'strawberry'], ['🍦', 'ice cream'], ['🥬', 'cabbage'], ['🍯', 'honey'],
    ],
  },
  {
    id: 'silly', name: 'Silly noises', emoji: '😜',
    ideas: [
      ['🌀', 'boing'], ['🤧', 'sneeze', 'aaachoo'], ['🥱', 'yawn', 'a big yawn'], ['🥶', 'brrr'], ['😬', 'uh-oh'],
      ['🎢', 'wheee'], ['🎤', 'la la la'], ['⏰', 'clock', 'tick tock'], ['🤖', 'robot', 'beep boop'],
      ['👋', 'yoo-hoo'], ['😴', 'snore', 'a big snore'], ['🤭', 'giggle', 'tee hee hee'], ['😮', 'hiccup', 'hic'],
      ['🍴', 'nom nom nom'], ['🎉', 'ta-da'], ['👻', 'ghost', 'woooo'], ['🚂', 'train', 'choo choo'],
      ['🏴‍☠️', 'pirate', 'arrr'], ['🤔', 'hmmm'], ['🤩', 'wow'],
    ],
  },
  { id: 'mix', name: 'A bit of everything', emoji: '🎲', ideas: null },
  { id: 'own', name: 'Our own ideas', emoji: '✏️', ideas: [] },
];

const shape = ([emoji, name, say = name]) => ({ emoji, name, say });

export function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The ideas for a theme, in a random order, leaving out names already used. In
// a theme that runs low to high, `at` says how far up each one belongs, 0 to 1.
export function ideasFor(id, used = new Set()) {
  const theme = THEMES.find((t) => t.id === id);
  const list = theme.ideas ?? THEMES.flatMap((t) => t.ideas ?? []);
  const seen = new Set(used);
  const placed = list.map((idea, i) => (theme.lowToHigh ? { ...shape(idea), at: i / (list.length - 1) } : shape(idea)));
  return shuffled(placed).filter(({ name }) => !seen.has(name) && seen.add(name));
}

// The idea for a name typed by hand: its picture and what to say, if it is one
// we know.
export function ideaNamed(name) {
  const wanted = name.trim().toLowerCase();
  const known = THEMES.flatMap((t) => t.ideas ?? []).find((i) => i[1].toLowerCase() === wanted);
  return { emoji: known?.[0] ?? '🎤', name, say: known?.[2] ?? name };
}
