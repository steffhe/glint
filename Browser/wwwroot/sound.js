// The sounds of the chessboard and of Capshots, and the one that says Glint heard its name: drops of water, made on the spot instead of loaded.
let context;

// A tone that glides from one pitch to another while it dies out.
function drop(from, to, length, { delay = 0, loud = .3, type = 'sine' } = {}) {
  const at = context.currentTime + .02 + delay, tone = context.createOscillator(), volume = context.createGain();
  tone.type = type;
  tone.frequency.setValueAtTime(from, at);
  tone.frequency.exponentialRampToValueAtTime(to, at + length * .6);
  volume.gain.setValueAtTime(0, at);
  volume.gain.linearRampToValueAtTime(loud, at + .008);
  volume.gain.exponentialRampToValueAtTime(.001, at + length);
  tone.connect(volume).connect(context.destination);
  tone.start(at);
  tone.stop(at + length + .02);
}

const landing = .16;  // The piece has to get there first.
const tune = (notes, gap) => notes.forEach((note, i) => drop(note * .97, note, .5, { delay: landing + .1 + gap * i, loud: .22 }));
const sounds = {
  heard: () => {
    drop(560, 590, .22, { loud: .16 });
    drop(840, 880, .32, { delay: .1, loud: .16 });
  },
  move: () => drop(230, 520, .13, { delay: landing }),
  take: () => {
    drop(340, 110, .2, { delay: landing, loud: .4 });
    drop(260, 640, .14, { delay: landing + .1 });
  },
  check: () => {
    drop(340, 110, .2, { delay: landing, loud: .4 });
    for (const [delay, note] of [[.08, 622], [.2, 932]]) drop(note * .94, note, .45, { delay: landing + delay, loud: .2, type: 'triangle' });
  },
  won: () => {
    drop(300, 60, .5, { delay: landing, loud: .55 });
    tune([523, 659, 784, 1047, 1319], .11);
  },
  lost: () => {
    drop(300, 60, .5, { delay: landing, loud: .55 });
    tune([659, 587, 494, 392], .17);
  },
  draw: () => tune([523, 494, 523], .16),
  shot: () => drop(760, 210, .14, { loud: .22 }),
  shotBack: () => drop(420, 130, .16, { loud: .2 }),
  turn: () => drop(240, 330, .07, { loud: .1 }),
  bump: () => drop(180, 120, .1, { loud: .25 }),
  charge: () => drop(210, 620, .3, { loud: .12, type: 'triangle' }),
  dodge: () => drop(340, 1150, .2, { loud: .18, type: 'triangle' }),
  // The Arena has many shots, so they are short and quiet, and those of the others quieter still.
  bolt: () => drop(980, 360, .08, { loud: .13 }),
  boltFar: () => drop(620, 260, .06, { loud: .035 }),
  blast: () => {
    drop(520, 90, .2, { loud: .22 });
    drop(900, 200, .1, { loud: .1 });
  },
  rail: () => {
    drop(1700, 240, .26, { loud: .2 });
    drop(260, 80, .2, { loud: .2 });
  },
  // A hit through the middle rings higher.
  clean: () => drop(1300, 1760, .1, { loud: .16, type: 'triangle' }),
  tick: () => drop(900, 1300, .06, { loud: .14, type: 'triangle' }),
  block: () => drop(500, 760, .12, { loud: .14, type: 'triangle' }),
  glass: () => [2350, 3170, 4120].forEach((hz, i) => drop(hz, hz * .7, .12, { delay: .023 * i, loud: .045, type: 'triangle' })),
  crate: () => drop(230, 70, .2, { loud: .3 }),
  crash: () => drop(320, 90, .2, { loud: .16 }),
  dash: () => drop(260, 820, .13, { loud: .16 }),
  // Every cap in a row sounds a step higher.
  grab: (row = 0) => [1, 1.5].forEach((part, i) => {
    const note = 659 * part * 2 ** ([0, 2, 4, 7, 9, 12, 14][Math.min(row, 6)] / 12);
    drop(note * .97, note, .24, { delay: .07 * i, loud: .18, type: 'triangle' });
  }),
  count: () => drop(510, 523, .16, { loud: .16, type: 'triangle' }),
  go: () => [784, 1047].forEach(note => drop(note * .97, note, .35, { loud: .14, type: 'triangle' })),
  grabFar: () => drop(560, 590, .16, { loud: .07, type: 'triangle' }),
  appear: () => [659, 880].forEach((note, i) => drop(note * .97, note, .25, { delay: .09 * i, loud: .1 })),
  power: () => [523, 784, 1047].forEach((note, i) => drop(note * .97, note, .25, { delay: .06 * i, loud: .15, type: 'triangle' })),
  graze: () => drop(280, 130, .16, { loud: .35 }),
  // A pop and three bells that rise quickly, E, G and C, as in the big game.
  capshot: (row = 1) => {
    drop(340, 70, .3, { loud: .45 });
    [1319, 1568, 2093].map(note => note * 2 ** (2 * (Math.min(row, 4) - 1) / 12)).forEach((note, i) => drop(note * .985, note, .5, { delay: .06 + .07 * i, loud: .17, type: 'triangle' }));
  },
  // A ribbon slides across the map.
  ribbon: () => {
    drop(180, 520, .22, { loud: .16 });
    drop(523, 540, .4, { delay: .14, loud: .12, type: 'triangle' });
  },
  capLost: () => {
    drop(300, 50, .4, { loud: .45 });
    [1047, 784, 659].forEach((note, i) => drop(note * 1.02, note, .4, { delay: .06 + .08 * i, loud: .13, type: 'triangle' }));
  }
};

export function sound(name, ...how) {
  // The first one comes from a tap, or the browser keeps it silent.
  context ??= new AudioContext();
  context.resume();
  sounds[name](...how);
}
