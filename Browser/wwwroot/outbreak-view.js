// Draws Outbreak, whose rules are in outbreak.js. The map, your drone and the controls are those of the Arena.
import { BattleView, clock, count } from './battle-view.js';
import { body, field, levels } from './battle.js';
import { Outbreak, isBoss, kinds, lunge, warning, waves } from './outbreak.js';
import { colors, hosts, shell, sides } from './paint.js';

const turn = 2 * Math.PI, size = 6.2, freeze = .06;

export class OutbreakView extends BattleView {
  get key() { return 'glint-outbreak'; }

  constructor(root, options) { super(root, { ...options, game: 'outbreak' }); }

  records(saved) {
    const each = values => Object.fromEntries(levels.map(level => [level, count(values?.[level])]));
    return { played: count(saved?.played), wins: count(saved?.wins), best: each(saved?.best), fastest: each(saved?.fastest) };
  }

  side({ id, kind }) { return id ? hosts[kind] ?? hosts.standard : sides[0]; }
  owner({ kind }) { return hosts[kind] ?? hosts.standard; }
  create() { return new Outbreak({ map: this.map, level: this.level, onEvent: (...event) => this.happen(...event) }); }
  get matchPoint() { return null; }

  happen(kind, event) {
    const { drone, by, at, cap, clean } = event, { looks, battle } = this, look = drone && looks[drone.id], yours = by?.id === 0, sound = (...how) => this.onSound(...how);
    if (yours && drone) Object.assign(this, { landed: 0, clean: clean || Boolean(cap) || kind === 'snatch' });
    if (kind === 'wave') {
      const next = Object.keys(kinds).find(name => kinds[name].from === event.wave && event.wave > 1 && name !== 'zero');
      this.cross(event.boss ? 'Patient Zero' : `Wave ${event.wave}`, event.boss ? `Wave ${event.wave} of ${waves}` : event.wave === waves - 1 ? 'The last one before the boss' : next ? `New: ${hosts[next].name}s` : '', event.boss ? hosts.zero.main : next ? hosts[next].main : colors.text, 1.6);
      if (event.boss) this.react('Here comes Patient Zero!', 'shocked');
      else if (event.wave === waves - 1) this.react('Almost there!', 'worried');
      else if (event.wave === 1) this.react('I’ve got your back!', 'ready');
      if (event.boss) sound('capLost');
    } else if (kind === 'cleared') {
      if (event.wave < waves) {
        this.announce(`Wave ${event.wave} cleared`, colors.gold, 4);
        this.react(battle.drones[0].health < 1 ? 'That was close!' : 'Nice shooting!', 'pleased');
        sound('power');
      }
    } else if (kind === 'warn') return;
    else if (kind === 'arrive') {
      Object.assign(look, { born: this.time, fell: -9, squash: 0, flash: 9, lean: 0 });
      this.splash(drone, this.side(drone).main, 5, .5);
      this.beams.push({ x: drone.x, y: drone.y, color: this.side(drone).main, age: 0, size: drone.size / body });
    } else if (kind === 'tell') {
      if (drone.kind === 'overloader' || drone.kind === 'zero') sound('charge');
    } else if (kind === 'strike') {
      if (event.reach > 3) {
        this.rings.push({ at: { x: drone.x, y: drone.y }, color: this.side(drone).main, age: 0, wide: event.reach - .7 });
        this.shake = Math.min(this.shake, .1);
        sound('crate');
      } else sound(event.leaps ? 'dash' : 'boltFar');
      look.struck = this.time;
    } else if (kind === 'mean') {
      this.react('It’s getting angry!', 'worried');
      this.rings.push({ at: { x: drone.x, y: drone.y }, color: hosts.zero.main, age: 0, wide: 3 });
      sound('capLost');
    } else if (kind === 'burst') {
      this.rings.push({ at: { x: drone.x, y: drone.y }, color: hosts.overloader.main, age: 0, wide: event.reach - .7 });
      this.boom(drone, event.reach * 1.5);
      this.splash(drone, hosts.overloader.main, 16, 1.5);
      this.splash(drone, colors.white, 8, 1.2);
      look.fell = -9;
      this.shake = Math.min(this.shake, .05);
      sound('blast');
    } else if (kind === 'hit') {
      Object.assign(look, { squash: 1, flash: 0 });
      this.splash(at, this.side(drone).main, drone.id ? 5 : 8);
      if (drone.id) return sound(clean ? 'clean' : 'tick');
      this.row = 0;
      this.shake = 0;
      this.alarm(by);
      sound('graze');
      if (drone.health < 1) this.react('Careful!', 'worried');
    } else if (kind === 'out' || kind === 'snatch') {
      const snatched = kind === 'snatch', side = this.side(drone), special = drone.kind === 'zero' || drone.kind === 'brute' || !battle.left;
      Object.assign(look, { fell: this.time, capped: kind === 'out' && !cap });
      if (!drone.id) {
        this.alarm(by);
        this.shake = 0;
        navigator.vibrate?.([70, 50, 70]);
        return sound('capLost');
      }
      if (snatched) this.flights.push({ side, who: 0, from: { x: drone.x, y: drone.y }, age: 0 });
      this.splash(drone, side.main, cap || snatched ? 8 : 9);
      if (!cap && !snatched) return sound('crash');
      this.stars(drone, special ? 40 : 18);
      this.boom(drone, special ? 3.6 + 1.6 * drone.size : 3.2);
      this.note(this.praise(snatched), drone, colors.gold, special ? 2.6 : 1.5, special ? 1.1 : .7, (drone.size - body) * 2);
      // There are many of these, so only the last of a wave and the big ones slow the world down.
      if (!this.still) {
        this.hold = special ? freeze : freeze / 3;
        if (special) this.slowed = .3;
      }
      if (special) this.shake = 0;
      navigator.vibrate?.(special ? 60 : 25);
      sound('capshot', this.chained);
      if (snatched) {
        sound('grab', this.row++);
        this.onState();
      }
    } else if (kind === 'take') {
      this.flights.push({ side: this.owner(cap), who: 0, from: { x: cap.x, y: cap.y }, age: 0 });
      this.splash(cap, colors.gold, 5, 1.2, true);
      sound('grab', this.row++);
      this.onState();
    } else super.happen(kind, event);
  }

  finish({ winner, wave, time }) {
    const { saved, level } = this, won = winner === 0, seconds = Math.max(1, Math.round(time)), before = saved.best[level], fastest = saved.fastest[level];
    this.record = won ? fastest > 0 && seconds < fastest : before > 0 && wave > before;
    saved.played++;
    saved.best[level] = Math.max(before, wave);
    if (won) {
      saved.wins++;
      saved.fastest[level] = fastest ? Math.min(fastest, seconds) : seconds;
    }
    localStorage.setItem(this.key, JSON.stringify(saved));
    this.remains = 2.2;
    const at = this.battle.drones[winner];
    this.last = { x: at.x, y: at.y };
    Object.assign(this, { notes: [], drops: [], alarms: [], bursts: [], callout: null });
    if (won) this.stars(this.last, 60, 2);
    this.end(won ? 'You made it!' : 'Overrun', won ? colors.gold : this.side(at).main, won);
    if (won) navigator.vibrate?.([60, 70, 160]);
    // This time Glint is on your side.
    this.react(won ? 'We did it!' : wave === waves ? 'So close!' : 'We’ll get them!', won ? 'won' : 'lost');
    this.go('encore');
  }

  get words() {
    const { state, level, battle: { winner, wave, time }, saved: { best, fastest } } = this, won = winner === 0;
    const how = this.touch ? 'Left thumb moves, right thumb aims and shoots' : 'WASD to move, mouse to aim and shoot, Space to dash';
    const record = fastest[level] ? `Fastest on ${level}: ${clock(fastest[level])}` : best[level] ? `Best on ${level}: wave ${best[level]}` : '';
    return {
      ready: ['Outbreak', `Hold out through ${waves} waves of infected drones. Shoot them through the middle and grab their caps to heal. ${record || how}.`], playing: ['Outbreak', ''], paused: ['Paused', how], encore: [won ? 'You made it!' : 'Overrun', ''],
      over: [won ? 'You made it!' : 'Overrun', won ? `All ${waves} waves in ${clock(Math.max(1, Math.round(time)))}${this.record ? ', your fastest' : ` · ${record}`}` : `Wave ${wave} of ${waves}${this.record ? ', your best yet' : ` · ${record}`}`]
    }[state];
  }

  get ending() { return { winner: this.battle.winner, scores: [this.battle.drones[0].score], kind: this.battle.drones[this.battle.winner ?? 1]?.kind }; }

  get results() {
    const { score, outs, fired, hits } = this.battle.drones[0];
    return [['Knockouts', outs], ['Caps', score], ['Accuracy', `${fired ? Math.round(100 * Math.min(1, hits / fired)) : 0}%`]];
  }

  get summary() { return `Wave ${this.battle.wave} of ${waves}, ${this.battle.drones[0].score} caps`; }

  tell() {
    const { battle: { drones: [you], winner, wave }, saved: { played, wins, best, fastest }, state } = this;
    return {
      outbreak_rules: `The person alone against ${waves} waves of infected drones, with the boss Patient Zero in every fifth. Capshots drop caps, and each cap mends the person. You cheer for the person.`,
      outbreak_map: this.mapName, outbreak_difficulty: this.level, outbreak_games: played, outbreak_wins: wins, outbreak_best_wave: best,
      ...wins && { outbreak_fastest_win_seconds: fastest }, ...state !== 'ready' && { outbreak_wave: wave, outbreak_caps: you.score }, ...winner !== null && { outbreak_last: winner ? 'overrun' : 'the person made it' }
    };
  }

  watch() {
    const { drones: [you], crowd } = this.battle, at = Math.sin(this.time * .9) > .3 && crowd[0] || you, { x, y } = this.point(at), box = this.zone.getBoundingClientRect();
    this.onLook({ x: box.x + x, y: box.y + y });
  }

  // Where someone is about to come in, the floor opens.
  pad() {
    super.pad();
    const { pen } = this;
    for (const at of this.battle.arriving) {
      const { x, y } = this.flip(at), part = 1 - at.left / warning, wide = kinds[at.kind].size * 2;
      this.tint(x, y, wide * Math.min(1, part * 3), shell, .8);
      pen.fillStyle = hosts[at.kind].main;
      this.circle(x, y, wide * .75 * part);
    }
  }

  under(drone, at) {
    if (!drone.id) return super.under(drone, at);
    const { pen } = this, { x, y } = at, { main } = this.side(drone), large = drone.size / body, kind = kinds[drone.kind];
    pen.fillStyle = '#334057';
    pen.beginPath();
    pen.ellipse(x + .1, y + .75 * large, .8 * large, .38 * large, 0, 0, turn);
    pen.fill();
    if (drone.leap > 0 && this.state === 'playing' && !this.still) this.ghosts.push({ x: drone.x, y: drone.y, color: main, age: 0, life: .3 });
    if (!drone.tell) return;
    // What it is about to hit. When the colour has filled it, it does.
    const part = 1 - drone.tell / drone.long, way = this.flip(drone.aim);
    if (drone.spits || drone.kind === 'rusher') {
      const reach = drone.spits ? 14 : lunge.time * lunge.speed * kind.speed * 8.5 + 1, angle = Math.atan2(way.y, way.x), wide = drone.spits ? .3 : 1.3;
      for (const off of drone.kind === 'zero' ? [-.4, -.2, 0, .2, .4] : [0]) {
        const dx = Math.cos(angle + off), dy = Math.sin(angle + off);
        for (const [share, long] of [[.25, 1], [.5, part]]) {
          pen.globalAlpha = share;
          pen.strokeStyle = main;
          pen.lineWidth = wide;
          pen.lineCap = 'butt';
          pen.beginPath();
          pen.moveTo(x, y);
          pen.lineTo(x + dx * reach * long, y + dy * reach * long);
          pen.stroke();
        }
      }
      pen.globalAlpha = 1;
      pen.lineCap = 'round';
      return;
    }
    this.tint(x, y, kind.reach, main, .22);
    this.tint(x, y, kind.reach * part, main, .4);
  }

  drone(drone, at) {
    if (!drone.id) return super.drone(drone, at);
    const { pen, still, time } = this, { id, gone, kind } = drone, side = this.side(drone), look = this.looks[id], down = gone ? (time - look.fell) / .5 : 0;
    if (gone && (still || down > 1)) return;
    const large = drone.size / body, { x, y } = at, since = Math.min(1, (time - look.born) / .35), grown = still || since === 1 ? 1 : Math.max(.02, 1 - (1 - since) ** 3);
    const toward = this.flip({ x: Math.cos(drone.angle), y: Math.sin(drone.angle) }), way = this.flip({ x: drone.vx, y: drone.vy }), wide = still ? 0 : look.squash * Math.sin(look.squash * 9) * .2;
    look.look += (Math.max(-1, Math.min(1, toward.x * 1.6)) - look.look) * (still ? 1 : .2);
    // It shivers while it gets ready.
    const ready = drone.tell > 0 ? 1 - drone.tell / drone.long : 0, shiver = still ? 0 : .09 * ready * Math.sin(time * 70), high = y - .35 * large + (still ? 0 : .07 * Math.sin(time * 5 + 2 * id));
    const white = look.flash < .07 || !still && kind === 'overloader' && ready && Math.sin(time * (18 + 30 * ready)) > .4;
    pen.save();
    pen.translate(x + shiver, high);
    if (gone) pen.rotate(down * down * 2.4);
    const scale = size * large * grown * (gone ? 1 - down ** 3 : 1);
    pen.scale(scale * (1 + wide), scale * (1 - wide));
    if (!gone) pen.rotate(.045 * look.lean + (still ? 0 : .05 * Math.sin(time * 6 + id)));
    this.infected(kind, {
      look: look.look, move: Math.max(-1, Math.min(1, way.x / 7.5)), blink: !still && (time + 1.7 * id) % 3.1 < .12, flicker: still ? 0 : Math.sin(time * 40 + id), cap: !gone || look.capped
    }, white);
    pen.restore();
    if (gone || drone.health > drone.whole - .01) return;
    const top = high - 2.2 * large, long = 1.9 * large;
    this.box(x - long / 2, top, long, .26, .13, '#334057');
    this.box(x - long / 2, top, Math.max(.26, long * drone.health / drone.whole), .26, .13, side.main);
  }

  scores() {
    const { pen, battle } = this, coming = this.flights.length;
    const rows = [['Caps', battle.drones[0].score - coming, colors.gold], ['Wave', `${Math.max(1, battle.wave)}/${waves}`, battle.wave && isBoss(battle.wave) ? hosts.zero.main : colors.text], ['Left', battle.left, colors.text], ['Best', this.saved.best[this.level] || '–', '#9caec3']];
    pen.textBaseline = 'middle';
    rows.forEach(([name, value, color], id) => {
      const { x, y, width } = this.cell(id), narrow = width < 84;
      if (!id) this.cap(x + 14, y + 1, 25, sides[0]);
      pen.fillStyle = '#9caec3';
      pen.textAlign = 'left';
      pen.font = `600 ${narrow ? 12 : 14}px Barlow, sans-serif`;
      pen.fillText(name, x + (id ? narrow ? 12 : 6 : 30), y + 1);
      pen.fillStyle = color;
      pen.textAlign = 'right';
      pen.font = '700 21px "Barlow Condensed", Barlow, sans-serif';
      pen.fillText(value, x + width - (narrow ? 6 : 10), y + 1);
    });
  }
}
