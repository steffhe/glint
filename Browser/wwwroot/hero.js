// The little scene on top of the menu of the big games, and of their results: who you meet, and how it went.
import { Painter, colors, hosts, sides } from './paint.js';

const turn = 2 * Math.PI, size = 215, ground = 124, every = 3.4;  // Every few seconds, someone loses a cap.
const crowd = [['zero', 250, 1.32], ['brute', 326, 1.1], ['standard', 186, .86], ['rusher', 292, .84]];

export class Hero extends Painter {
  time = 0;
  since = 0;  // Seconds that this scene has shown.

  constructor(canvas) {
    super();
    this.canvas = canvas;
    this.pen = canvas.getContext('2d');
  }

  // Mode is arena or outbreak. Before a game it shows who is there, and afterwards who won, with the caps in a stack.
  draw(dt, still, mode, over, { winner = null, scores = [], kind = 'standard' } = {}) {
    const { canvas, pen } = this, sharp = Math.min(3, devicePixelRatio), wide = Math.round(canvas.clientWidth * sharp), high = Math.round(canvas.clientHeight * sharp);
    if (!wide || !high) return;
    const scene = [mode, over, winner].join();
    if (scene !== this.scene) Object.assign(this, { scene, since: 0 });
    if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
    this.time += dt;
    this.since += dt;
    this.still = still;
    const unit = high / 154, across = wide / unit;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = '#121a27';
    pen.fillRect(0, 0, wide, high);
    pen.setTransform(unit, 0, 0, unit, (across / 2 - 170) * unit, 0);
    this.from = 170 - across / 2;
    this.to = 170 + across / 2;
    pen.fillStyle = colors.star;
    for (let i = 1; i < 34; i++) this.circle(this.from + across * (i * .618 % 1), ground * (i * .7549 % 1), .5 + .7 * (i * .37 % 1));
    this.box(this.from, ground, across, 40, 0, colors.floor);
    this.box(this.from, ground, across, 3, 0, mode === 'outbreak' && !(over && winner === 0) ? hosts.standard.main : colors.line);
    if (over) mode === 'arena' ? this.podium(winner, scores) : this.outcome(winner, scores[0], kind);
    else mode === 'arena' ? this.four() : this.surrounded();
  }

  // One of them on the ground. Its cap can be off for a moment.
  stand(x, scale, side, { look = 0, hop = 0, cap = true, eyes = '', phase = 0, tilt = 0, kind = null } = {}) {
    const { pen, still, time } = this, bob = still ? 0 : 1.6 * Math.sin(time * 3.4 + phase);
    pen.fillStyle = colors.slot;
    pen.beginPath();
    pen.ellipse(x, ground + 13, 20 * scale, 4.5 * scale, 0, 0, turn);
    pen.fill();
    pen.save();
    pen.translate(x, ground + 8 - 40 * scale - hop + bob);
    pen.rotate(tilt);
    pen.scale(size * scale, size * scale);
    const how = { look, move: 0, eyes, cap, blink: !still && (time + 1.3 * phase) % 3.3 < .12, flicker: still ? 0 : Math.sin(time * 38 + phase) };
    if (kind) this.infected(kind, how);
    else this.body(side, how);
    pen.restore();
    return ground + 8 - 40 * scale - hop + bob;
  }

  // You and your rivals. One after the other loses its cap, and it lands where it was.
  four() {
    const { still, time, pen } = this, part = still ? 9 : time % every, who = [1, 3, 2][Math.floor(time / every) % 3];
    const places = [[118, 1.12], [222, 1.02], [32, .84], [308, .84]];
    for (const id of [2, 3, 1, 0]) {
      const [x, scale] = places[id], off = id === who && part < 1.5, hit = off && part < .4;
      if (hit) {
        pen.fillStyle = colors.gold;
        this.burst(x, ground - 60, 34 * Math.sin(Math.PI * Math.min(1, part / .4 + .25)), 11, part);
      }
      const at = this.stand(x, scale, sides[id], { look: id === 0 ? .8 : id === 1 ? -.8 : id === 2 ? .6 : -.6, phase: id * 2, cap: !off, eyes: off ? 'wide' : '', tilt: hit ? .12 * Math.sin(part * 40) : 0 });
      if (off) {
        const up = part / 1.5;
        this.cap(x, at - .185 * size * scale - 34 * Math.sin(Math.PI * up), .255 * size * scale, sides[id], -1, turn * up);
      }
      if (id < 2) this.weapon(x + (id ? -21 : 21) * scale, at + 9 * scale, scale, id ? -1 : 1);
    }
  }

  weapon(x, y, scale, way) {
    const { pen } = this;
    pen.save();
    pen.translate(x, y);
    pen.scale(way * size * 1.2 * scale, size * 1.2 * scale);
    this.gun(1);
    pen.restore();
  }

  // You on one side, and all of them on the other.
  surrounded() {
    for (const [i, [kind, x, scale]] of crowd.entries()) this.stand(x, scale, hosts[kind], { kind, look: -.9, phase: i * 1.7, hop: this.still ? 0 : 5 * Math.max(0, Math.sin(this.time * 2.2 + i * 1.9)) * (kind === 'zero' ? .3 : 1) });
    const at = this.stand(52, 1.12, sides[0], { look: 1 });
    this.weapon(77, at + 10, 1.12, 1);
  }

  // The caps someone has won, one on top of the other. They land one after the other, and sway.
  stack(x, y, scale, caps, first = 0) {
    const { still, time, since } = this;
    caps.forEach((side, i) => {
      const part = still ? 1 : Math.max(0, Math.min(1, (since - .25 - .13 * (i + first)) / .22));
      if (!part) return;
      const sway = still ? 0 : .5 * i * i * Math.sin(time * 2.4) / 4;
      this.cap(x + sway, y - 10 * scale * (i + 1) - 46 * (1 - part) ** 2, .255 * size * scale * (1 - .02 * i), side, i % 2 ? 1 : -1, sway * .04);
    });
  }

  podium(winner, scores) {
    const others = scores.map((score, id) => ({ id, score })).filter(({ id }) => id !== winner).sort((a, b) => b.score - a.score), hop = this.still ? 0 : 7 * Math.abs(Math.sin(this.time * 4.5));
    [[72, .8], [268, .74], [14, .66]].forEach(([x, scale], i) => {
      const { id, score } = others[i], at = this.stand(x, scale, sides[id], { look: x < 170 ? .8 : -.8, phase: i * 2, eyes: id ? '' : 'wide' });
      this.stack(x, at - .185 * size * scale, scale, Array.from({ length: score }, (_, n) => sides[(id + 1 + n % 3) % 4]));
    });
    this.rays(170);
    const at = this.stand(170, .92, sides[winner], { hop });
    this.stack(170, at - .185 * size * .92, .8, Array.from({ length: scores[winner] - 1 }, (_, n) => sides[(winner + 1 + n % 3) % 4]));
  }

  outcome(winner, caps, kind) {
    const { still, time } = this, all = Object.values(hosts);
    if (winner === 0) {
      this.rays(170);
      const at = this.stand(170, .92, sides[0], { hop: still ? 0 : 7 * Math.abs(Math.sin(time * 4.5)) });
      return this.stack(170, at - .185 * size * .92, .8, Array.from({ length: Math.min(4, caps) }, (_, n) => all[n]));
    }
    [[10, .8, 'standard'], [322, .84, 'rusher'], [72, .86, 'standard']].forEach(([x, scale, one], i) => this.stand(x, scale, hosts[one], { kind: one, look: x < 170 ? .9 : -.9, phase: i * 2, hop: still ? 0 : 5 * Math.abs(Math.sin(time * 4 + i)) }));
    // Whoever got you holds up your cap.
    const large = kind === 'zero' ? 1.25 : kind === 'brute' ? 1.1 : .95, hop = still ? 0 : 4 * Math.abs(Math.sin(time * 4));
    const at = this.stand(238, large, hosts[kind], { kind, look: -.8, hop });
    this.stand(150, .86, sides[0], { cap: false, eyes: 'tiny', look: .6, tilt: -.1 });
    this.cap(238 - 34 * large, at - 4 - (still ? 0 : 5 * Math.abs(Math.sin(time * 4))), 40, sides[0], -1, -.3);
  }

  // Light behind whoever won.
  rays(x) {
    const { pen, still, time } = this;
    pen.save();
    pen.beginPath();
    pen.rect(this.from, 0, this.to - this.from, ground);
    pen.clip();
    pen.fillStyle = '#4b4530';
    this.beam(x, ground - 30, 340, 12, still ? 0 : time * .25);
    pen.restore();
  }
}
