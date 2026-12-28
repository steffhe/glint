// The same field, rotated with the phone, for the map picker and the match.
// Floors, roofs and road paint stay muted. Bright colours belong to caps and drones.
import { build, field, spawns } from './battle.js';
import { colors, Painter, sides } from './paint.js';

export const scenery = {
  orbit: { floor: '#3f4d63', edge: '#75dfca', wall: '#98a5b4', shade: '#313f54' },
  downtown: { floor: '#364353', edge: '#b8d3e0', wall: '#aebac7', shade: '#263344' },
  site: { floor: '#9b8068', edge: '#e4c692', wall: '#dbcca8', shade: '#73594b' }
};

function paving(painter, map, turned) {
  const { pen } = painter, rect = (...args) => painter.box(...args);
  if (map === 'orbit') {
    for (let x = 0; x < 30; x += 3) for (let y = -1; y < 22; y += 3) {
      rect(x + .03, y + .03, 2.94, 2.94, .12, '#46556b');
      rect(x + .18, y + .18, .28, .08, .04, '#59697c');
    }
    // Transfer deck, with inset solar cells and paired approach lights.
    for (const x of [5, 20]) for (const y of [.2, 20.8]) {
      rect(x, y, 5, 1, .08, '#72849a');
      for (let i = 0; i < 8; i++) rect(x + .1 + i * .61, y + .08, .53, .84, .04, '#334c70');
    }
    for (const x of [8, 9, 21, 22]) {
      pen.save();
      pen.translate(x, 11);
      pen.scale(x > 15 ? -1 : 1, 1);
      pen.lineWidth = .16;
      pen.strokeStyle = x > 15 ? '#a28b68' : '#6394a7';
      pen.stroke(new Path2D('M-.4-.65L.15 0L-.4.65'));
      pen.restore();
    }
  } else if (map === 'downtown') {
    // Kerbs, zebra crossings and a clear north-south road through the shops.
    for (const x of [2.8, 17]) for (const y of [2.9, 14]) {
      rect(x, y, 10.2, 5.1, .6, '#8793a0');
      rect(x + .12, y + .12, 9.96, 4.86, .5, '#657381');
      for (let i = 1; i < 10; i++) rect(x + i, y + .12, .045, 4.86, 0, '#586776');
    }
    for (let i = 0; i < 7; i++) for (const y of [7, 14.1]) rect(13.4 + i * .48, y, .24, .9, .02, '#85929c');
    for (let i = 0; i < 4; i++) for (const y of [.5, 16.5]) rect(14.94, y + i * 1.35, .12, .74, 0, '#baa170');
    for (const x of [5.4, 23.5]) for (let i = 0; i < 10; i++) rect(x, 8.65 + i * .5, 1.1, .24, .02, '#85929c');
  } else {
    // Sand, tyre tracks and the stencilled centre lane of the test range.
    for (let i = 1; i < 220; i++) {
      pen.fillStyle = i % 2 ? '#aa9078' : '#90745e';
      painter.circle(i * 13.18 % 30, i * 7.317 % 22, .05 + i % 3 * .04);
    }
    for (const y of [7.7, 11.3]) rect(0, y, 30, 3, 0, '#8c7461');
    for (const x of [0, 23]) for (const y of [8.3, 9.7, 12, 13.4]) rect(x, y, 7, .09, 0, '#816853');
    rect(10.6, 0, 8.8, 22, 0, '#b69c80');
    rect(11, 0, 8, 22, 0, '#675f5a');
    for (let i = 0; i < 11; i++) for (const x of [11.25, 18.55]) rect(x, i * 2, .2, 1.2, 0, '#ab9a7f');
    for (const y of [2.8, 19.2]) {
      pen.fillStyle = '#948675';
      pen.textAlign = 'center';
      pen.font = 'bold 2.5px sans-serif';
      pen.save();
      pen.translate(15, y);
      if (turned) pen.transform(0, 1, 1, 0, 0, 0);
      pen.fillText('07', 0, .8);
      pen.restore();
    }
  }
  pen.strokeStyle = scenery[map].shade;
  pen.lineWidth = .12;
  painter.circle(15, 11, 1.73, true);
}

function roof(painter, map, { x, y, width: w, height: h }) {
  const box = (...args) => painter.box(...args), { wall } = scenery[map];
  box(x, y, w, h, .23, '#526071');
  box(x, y - .08, w, h - .25, .2, wall);
  if (map === 'downtown') {
    const trim = (x < 15) === (y < 11) ? '#558985' : '#a25d5b';
    box(x + .14, y + .06, w - .28, h - .54, .09, '#647383');
    box(x + .24, y + h - .27, w - .48, .18, .03, '#b8d3e0');
    // Coloured fascia and rooftop ventilation.
    box(x, y - .08, w, .32, .1, trim);
    for (let i = 0; i < 4; i++) box(x + .38, y + .43 + i * .21, w - .76, .11, .05, '#a8b7c3');
  } else if (map === 'site') {
    const diner = (x < 15) === (y < 11);
    box(x + .16, y + .08, w - .32, h - .59, .08, diner ? '#a45f56' : '#527876');
    for (let i = .4; i < w - .25; i += .42) box(x + i, y + .12, .08, h - .69, .02, diner ? '#c77d6c' : '#77a29d');
    for (let i = 0; i < w - .29; i += .52) box(x + i, y + h - .5, .26, .3, .02, '#ece2c9');
  } else {
    for (let i = .48; i < w - .3; i += .48) box(x + i, y + .13, .12, h - .65, .04, '#76849a');
    box(x + .25, y + h - .24, w - .5, .1, .05, '#8ed4d7');
  }
}

export function terrain(painter, map, turned) {
  const { pen } = painter, { floor, shade } = scenery[map];
  pen.save();
  if (turned) pen.transform(0, 1, 1, 0, 0, 0);
  painter.box(-.22, -.22, field.width + .44, field.height + .44, 1.2, floor);
  pen.clip();
  paving(painter, map, turned);
  spawns.forEach(({ x, y }, id) => {
    pen.fillStyle = sides[id].dark + '55';
    painter.circle(x, y, 1.28);
    pen.strokeStyle = sides[id].main + '88';
    pen.lineWidth = .07;
    painter.circle(x, y, 1.28, true);
  });
  const walls = build(map).filter(wall => !wall.hits);
  for (const { x, y, width, height } of walls) painter.box(x + .22, y + .3, width, height, .23, shade);
  for (const wall of walls) roof(painter, map, wall);
  pen.restore();
}

export function preview(canvas, map) {
  const painter = new Painter(), pen = painter.pen = canvas.getContext('2d');
  pen.setTransform(canvas.width / field.width, 0, 0, canvas.height / field.height, 0, 0);
  terrain(painter, map, false);
  for (const wall of build(map)) if (wall.hits) painter.box(wall.x, wall.y, wall.width, wall.height, .1, wall.glass ? '#b8d3e0' : '#dba860');
  pen.fillStyle = colors.gold;
  painter.sparkle(15, 11, 1);
}
