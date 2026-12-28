// The rules of the Capshots page: two drones with caps hover around the rim of a round platform. The only thing they can
// do is shoot straight across and turn around, both at once. A capshot, a clean hit, knocks the cap off and scores. A graze
// only loosens the cap, and then the next hit takes it. Angles are in radians, and the rim is 1 from the middle.
export const goal = 3;
export const body = .1, ball = .045;  // How large a drone and a shot are.
export const reload = .6;
const clean = .085;  // How far beside the middle a capshot can hit.
const pace = 1.5, flight = 4.4, away = .9;  // Radians and distance per second, and how long a drone is gone after a hit.
const turn = 2 * Math.PI;

// The shortest way from one angle to another.
export const between = (from, to) => ((to - from) % turn + 1.5 * turn) % turn - turn / 2;
export const spot = angle => ({ x: Math.cos(angle), y: Math.sin(angle) });

export class Arena {
  score = [0, 0];
  shots = [];
  winner = null;

  // Drone 0 is you and 1 is Glint, whose skill goes from 0 to 1. onEvent hears of a shot, turn, bump, clash, graze, capshot and return.
  constructor({ skill = 0, random = Math.random, onEvent = () => { } } = {}) {
    Object.assign(this, { skill, random, onEvent });
    this.drones = [{ angle: Math.PI / 2, way: -1 }, { angle: -Math.PI / 2, way: -1 }].map(each => ({ ...each, wait: 0, gone: 0 }));
    this.aim();
    this.pause = 1.2;  // Glint lets you begin.
  }

  // Shoots if the next shot is ready, and turns around either way.
  act(who) {
    const me = this.drones[who];
    if (this.winner !== null || me.gone) return;
    const loaded = !me.wait;
    if (loaded) {
      this.shots.push({ who, angle: me.angle, far: 0 });
      me.wait = reload;
    }
    me.way *= -1;
    this.onEvent(loaded ? 'shot' : 'turn', who);
  }

  // How far a drone who keeps running will be from where a shot lands.
  miss(shot, who) {
    const { angle, way } = this.drones[who];
    return between(shot.angle + Math.PI, angle + way * pace * (2 - shot.far) / flight);
  }

  // How much Glint misjudges its next shot, and how long it waits with it.
  aim() {
    const { random, skill } = this;
    this.slip = (random() + random() - 1) * (.5 - .32 * skill);
    this.pause = (.3 + 1.3 * random()) * (1.1 - .7 * skill);
    this.patience = .8 + 1.2 * random();
  }

  think(dt) {
    const { skill, random, drones: [you, me] } = this;
    if (me.gone) return;
    for (const shot of this.shots) {
      if (shot.who || shot.seen === false) continue;
      // It sees some of your shots, and needs a moment to react.
      shot.seen ??= random() < .2 + .45 * skill && .3 - .14 * skill;
      if (shot.seen === false || (shot.seen -= dt) > 0) continue;
      shot.seen = false;
      if (Math.abs(this.miss(shot, 1)) < 1.6 * (body + ball)) return this.act(1);
    }
    this.pause -= dt;
    // While both run the same way, nobody ever gets into place. Then it turns around after a while.
    if (you.way === me.way) this.patience -= dt;
    if (you.gone || me.wait || this.pause > 0) return;
    if (Math.abs(this.miss({ angle: me.angle, far: 0 }, 0) - this.slip) < .05 || this.patience < 0) {
      this.act(1);
      this.aim();
    }
  }

  step(dt) {
    // Small steps, so that nothing runs through anything.
    for (let left = Math.min(dt, .1); left > 1e-9 && this.winner === null; left -= .01) this.tick(Math.min(left, .01));
  }

  tick(dt) {
    const { drones, shots } = this, [a, b] = drones;
    this.think(dt);
    drones.forEach((each, who) => {
      if (each.gone) {
        if ((each.gone = Math.max(0, each.gone - dt))) return;
        // Back a quarter of the way around, where no shot can be waiting.
        const other = drones[1 - who];
        each.angle = other.angle - other.way * Math.PI / 2;
        each.way = other.way;
        each.wait = 0;
        each.loose = false;
        this.onEvent('return', who);
        return;
      }
      each.angle += each.way * pace * dt;
      each.wait = Math.max(0, each.wait - dt);
    });
    const gap = between(a.angle, b.angle);
    if (!a.gone && !b.gone && Math.abs(gap) < 2 * body && a.way !== b.way && Math.sign(gap) === a.way) {
      a.way *= -1;
      b.way *= -1;
      this.onEvent('bump', 0);
    }
    for (const shot of shots) shot.far += flight * dt;
    const at = ({ angle, far }) => ({ x: Math.cos(angle) * (1 - far), y: Math.sin(angle) * (1 - far) });
    const near = (p, q, reach) => Math.hypot(p.x - q.x, p.y - q.y) < reach;
    for (const mine of shots.filter(({ who }) => !who)) {
      const other = shots.find(shot => shot.who && near(at(shot), at(mine), 2 * ball));
      if (!other) continue;
      this.shots = shots.filter(shot => shot !== mine && shot !== other);
      this.onEvent('clash', 0, at(mine));
      return;
    }
    for (const shot of shots) {
      const target = drones[1 - shot.who];
      if (target.gone || !near(at(shot), spot(target.angle), body + ball)) continue;
      if (!target.loose && Math.abs(between(shot.angle + Math.PI, target.angle)) > clean) {
        target.loose = true;
        this.shots = shots.filter(each => each !== shot);
        this.onEvent('graze', shot.who, spot(target.angle));
        return;
      }
      this.shots = [];
      target.gone = away;
      if (++this.score[shot.who] === goal) this.winner = shot.who;
      this.onEvent('capshot', shot.who, spot(target.angle));
      return;
    }
    this.shots = shots.filter(({ far }) => far < 2.15);
  }
}
