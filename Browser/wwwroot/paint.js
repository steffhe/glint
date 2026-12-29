// The colours, caps and drones of Capshots, for both of its games. Everything is flat.
// The colours of Capshots itself: the Orbit map, the menus' blue for you and orange for the opponent, and gold for a capshot.
export const colors = {
  floor: '#46556b', hull: '#dfe6ef', gap: '#8f9db0', line: '#5fe3e0', slot: '#34425a', lid: '#36455a', solar: '#1f4680', star: '#dbe6f5',
  shell: '#f1f5fa', screen: '#0a0d14', earth: '#2f6fb5', land: '#4f9a78', gun: '#2f8f94', trim: '#8a3f9e', core: '#bfeaff', gold: '#ffcc4d', danger: '#ff606f', text: '#ebf3ff', white: '#ffffff'
};
// Yours is the cap of the logo. Zip and Chip only play in the Arena.
export const sides = [
  { main: '#70cbff', cap: '#0099ff', dark: '#005fcf', eyes: '#c9f1ff', name: 'YOU' },
  { main: '#ffa66c', cap: '#ff8a3d', dark: '#cf5a1b', eyes: '#abe0ff', name: 'GLINT' },
  { main: '#c79bff', cap: '#9a5cf5', dark: '#6b34c4', eyes: '#e6d6ff', name: 'ZIP' },
  { main: '#7fe0a0', cap: '#3fbf6e', dark: '#23864a', eyes: '#cdf7da', name: 'CHIP' }
];
// What the infection does to a shell, and the accents of the big game's infected.
export const shell = '#241f30';
const plate = '#4a4060';
export const hosts = {
  standard: { main: '#f2385a', cap: '#f2385a', dark: '#a01f3b', eyes: '#ff8fa3', name: 'Infected' },
  rusher: { main: '#ff7a2e', cap: '#ff7a2e', dark: '#b84a10', eyes: '#ffc49b', name: 'Rusher' },
  brute: { main: '#d9345c', cap: '#b81f3d', dark: '#75102a', eyes: '#ff9db0', name: 'Brute' },
  overloader: { main: '#ffdb1f', cap: '#ffdb1f', dark: '#b3920a', eyes: '#fff3b0', name: 'Overloader' },
  sentinel: { main: '#4ccfff', cap: '#33c7ff', dark: '#1682b0', eyes: '#c9f1ff', name: 'Sentinel' },
  zero: { main: '#b45cff', cap: '#ad3dff', dark: '#6f1cb0', eyes: '#e8c9ff', name: 'Patient Zero' }
};
for (const host of Object.values(hosts)) host.shell = shell;
// What each kind wears, in the measures of a drone's body.
const armour = {
  standard: [],
  rusher: ['M-.09-.17L-.2-.23L-.12-.1Z', 'M.09-.17L.2-.23L.12-.1Z', 'M-.07.02L-.16.1L-.07.09Z', 'M.07.02L.16.1L.07.09Z'],
  brute: ['M-.06-.03L-.17-.05L-.19.05L-.07.09Z', 'M.06-.03L.17-.05L.19.05L.07.09Z'],
  overloader: ['M-.07.0L-.13.02L-.13.08L-.07.1Z', 'M.07.0L.13.02L.13.08L.07.1Z'],
  sentinel: ['M-.1-.09L-.15-.3L-.07-.17Z', 'M.1-.09L.15-.3L.07-.17Z'],
  zero: ['M-.06-.03L-.19-.07L-.17.06L-.07.09Z', 'M.06-.03L.19-.07L.17.06L.07.09Z', 'M-.1-.1L-.17-.27L-.06-.18Z', 'M.1-.1L.17-.27L.06-.18Z']
};
for (const kind of Object.keys(armour)) armour[kind] = armour[kind].map(path => new Path2D(path));
const cracks = new Path2D('M-.05-.02L-.02.02L-.04.05M.03.1L.05.06L.03.03M.055-.18L.075-.15L.06-.135');
export const pick = list => list[Math.floor(Math.random() * list.length)];
const turn = 2 * Math.PI;
// The cap of the logo, in pieces around the middle of the head's top. It is one wide, and its bill points left.
const cap = {
  back: new Path2D('M.05-.4C.33-.38.5-.18.5.12Q.5.2.42.2L.2.18Z'),
  front: new Path2D('M-.42.1C-.38-.22-.18-.42.08-.41C.24-.24.28 0 .24.2Z'),
  bill: new Path2D('M-.42.06C-.14-.02.1.06.24.17C.12.29-.02.36-.18.33C-.36.29-.5.24-.68.33Q-.74.33-.7.27C-.62.17-.54.1-.42.06Z'),
  button: new Path2D('M-.02-.42Q-.01-.49.07-.49T.16-.42Z')
};
const sparkle = new Path2D('M0-1Q.16-.16 1 0Q.16.16 0 1Q-.16.16-1 0Q-.16-.16 0-1Z');

// Whoever draws with this has a pen, the canvas's context.
export class Painter {
  circle(x, y, radius, line) {
    this.pen.beginPath();
    this.pen.arc(x, y, Math.max(0, radius), 0, turn);
    if (line) this.pen.stroke();
    else this.pen.fill();
  }

  box(x, y, width, height, radius, color) {
    this.pen.fillStyle = color;
    this.pen.beginPath();
    this.pen.roundRect(x, y, width, height, radius);
    this.pen.fill();
  }

  sparkle(x, y, size, angle = 0) {
    const { pen } = this;
    pen.save();
    pen.translate(x, y);
    pen.rotate(angle);
    pen.scale(Math.max(0, size), Math.max(0, size));
    pen.fill(sparkle);
    pen.restore();
  }

  // A comic burst: long and short points in turn.
  burst(x, y, size, points = 12, angle = 0) {
    const { pen } = this;
    pen.beginPath();
    for (let i = 0; i < 2 * points; i++) {
      const far = i % 2 ? .56 : i % 4 ? .84 : 1, way = angle + Math.PI * i / points;
      pen.lineTo(x + Math.cos(way) * size * far, y + Math.sin(way) * size * far);
    }
    pen.closePath();
    pen.fill();
  }

  // Rays of light from one place.
  beam(x, y, size, count, angle) {
    const { pen } = this;
    pen.beginPath();
    for (let i = 0; i < count; i++) {
      const way = angle + turn * i / count, half = turn / count / 4;
      pen.moveTo(x, y);
      pen.lineTo(x + Math.cos(way - half) * size, y + Math.sin(way - half) * size);
      pen.lineTo(x + Math.cos(way + half) * size, y + Math.sin(way + half) * size);
    }
    pen.fill();
  }

  // The middle is where the cap sits on the head. The way is where its bill points, -1 for left.
  cap(x, y, size, { cap: front, dark }, way = -1, tilt = 0) {
    const { pen } = this;
    pen.save();
    pen.translate(x, y);
    pen.rotate(tilt);
    pen.scale(-way * size, size);
    pen.fillStyle = dark;
    pen.fill(cap.button);
    pen.fill(cap.back);
    pen.fillStyle = front;
    pen.fill(cap.front);
    pen.fillStyle = dark;
    pen.fill(cap.bill);
    pen.restore();
  }

  // A hover drone as in Capshots: a white shell with a band in its colour, a dark screen for a face, and a cap.
  // Look is where its eyes and bill point, and move how fast it goes to the side, both from -1 to 1.
  body(side, { look, move, blink = false, eyes = '', flicker = 0, cap = true, lift = 0, tilt = 0 }) {
    const { pen } = this, flame = .1 + .025 * flicker;
    // The jet underneath trails behind.
    pen.fillStyle = side.main;
    pen.beginPath();
    pen.moveTo(-.035, .115);
    pen.quadraticCurveTo(-.03 - .05 * move, .115 + flame * .6, -.09 * move, .115 + flame);
    pen.quadraticCurveTo(.03 - .05 * move, .115 + flame * .6, .035, .115);
    pen.fill();
    this.box(-.04, .1, .08, .025, .01, colors.lid);
    const shell = side.shell ?? colors.shell;
    this.box(-.068, -.03, .136, .145, .055, shell);
    this.box(-.072, .045, .144, .045, .015, side.main);
    pen.fillStyle = side.main;
    this.circle(.02 * look, .015, .014);
    // The ears, the head and its screen.
    this.circle(-.1, -.105, .026);
    this.circle(.1, -.105, .026);
    pen.fillStyle = shell;
    this.circle(0, -.105, .1);
    this.box(-.072 + .014 * look, -.142, .144, .088, .038, colors.screen);
    pen.fillStyle = side.eyes;
    for (const eye of [-1, 1]) {
      pen.beginPath();
      // Of an infected one, only a slit is left of one eye.
      if (eyes === 'broken') pen.ellipse(eye * .032 + .02 * look, -.098, eye < 0 ? .026 : .02, eye < 0 ? .005 : blink ? .004 : .02, eye < 0 ? .5 : 0, 0, turn);
      else if (eyes) pen.arc(eye * .032 + .02 * look, -.098, eyes === 'tiny' ? .012 : .022, 0, turn);
      else pen.ellipse(eye * .03 + .024 * look, -.098, .014, blink ? .0036 : .024, 0, 0, turn);
      pen.fill();
    }
    if (cap) this.cap(.004 * look, -.185 - lift, .255, side, look < 0 ? -1 : 1, tilt);
  }

  // An infected one: a dark, cracked shell with one good eye, and what its kind wears.
  infected(kind, how, white = false) {
    const { pen } = this, side = hosts[kind];
    this.body(white ? { ...side, main: colors.white, cap: colors.white, dark: colors.hull } : side, { ...how, eyes: 'broken' });
    pen.fillStyle = kind === 'overloader' || kind === 'zero' ? side.main : plate;
    for (const path of armour[kind]) pen.fill(path);
    pen.strokeStyle = white ? colors.white : side.main;
    pen.lineWidth = .009;
    pen.stroke(cracks);
  }

  // The gun points right. Its core fills while it loads.
  gun(full, form = 'pistol') {
    if (form === 'shotgun') {
      this.box(.05, -.036, .08, .072, .012, colors.gun);
      this.box(.115, -.042, .016, .084, .004, colors.trim);
    } else if (form === 'machine') {
      this.box(.05, -.026, .13, .02, .006, colors.trim);
      this.box(.05, .006, .13, .02, .006, colors.trim);
    } else if (form === 'sniper') {
      this.box(.05, -.012, .22, .024, .006, colors.trim);
      this.box(.25, -.02, .022, .04, .006, colors.gun);
    }
    this.box(-.045, -.03, .11, .06, .014, colors.gun);
    this.box(.02, -.03, .018, .06, .004, colors.trim);
    this.box(.06, -.02, .04, .04, .01, colors.trim);
    this.box(-.055, -.03, .016, .06, .006, colors.trim);
    this.box(-.035, -.014, .05, .028, .012, '#0d3b66');
    if (full > .3) this.box(-.035, -.014, .05 * full, .028, .012, colors.core);
  }
}
