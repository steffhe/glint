// The rules of the Capshots page: two drones with caps hover around the rim of a round platform. The only thing you can
// do is shoot straight across and turn around, both at once. A shot hits what is there at that moment. A capshot, a clean
// hit, knocks the cap off and scores. A graze only loosens the cap, and then the next hit takes it. Glint has to charge
// its gun first, so you can see a shot coming. Angles are in radians, and the rim is 1 from the middle.
export const goal = 3;
export const reload = .6, empty = 1.2;  // Seconds to load after a hit and after a miss, so wild shooting doesn't pay.
export const reach = .2;  // How far beside the middle of a drone a shot still hits.
const clean = .13;  // And how far for a capshot.
const pace = 1.3, away = .9;  // Radians per second, and how long a drone is gone without its cap.
const apart = .3;  // They bump into each other at this distance.
const dodgeWindow = .22, preview = .19;  // Seconds before Glint fires or the sights line up.
const turn = 2 * Math.PI;

// The shortest way from one angle to another.
export const between = (from, to) => ((to - from) % turn + 1.5 * turn) % turn - turn / 2;
export const spot = angle => ({ x: Math.cos(angle), y: Math.sin(angle) });

export class Arena {
  score = [0, 0];
  winner = null;
  stats = { shots: 0, hits: 0, dodges: 0 };

  // Drone 0 is you and 1 is Glint, whose skill goes from 0 to 1. onEvent hears of a shot, turn, charge, dodge, bump, graze, capshot and return.
  constructor({ skill = 0, random = Math.random, onEvent = () => { } } = {}) {
    Object.assign(this, { skill, random, onEvent });
    this.drones = [{ angle: Math.PI / 2, way: -1 }, { angle: -Math.PI / 2, way: -1 }].map(each => ({ ...each, drift: each.way, wait: 0, load: reload, gone: 0, charge: 0, loose: false }));
    this.aim();
    this.pause = 1.2;  // Glint lets you begin.
  }

  // How far the other one is beside the place a shot would hit, now or in a while if both go on as they have lately.
  miss(who, later = 0) {
    const me = this.drones[who], other = this.drones[1 - who];
    return between(me.angle + Math.PI + me.way * pace * later, other.angle + other.drift * pace * later);
  }

  // The sight follows actual headings, not the drift Glint uses to guess your next move.
  get sight() {
    const [you, glint] = this.drones;
    if (you.wait) return 'loading';
    if (you.gone || glint.gone) return 'idle';
    const miss = this.miss(0);
    if (Math.abs(miss) <= reach) return 'gold';
    const closing = (you.way - glint.way) * pace;
    return closing && miss / closing > 0 && miss / closing <= preview ? 'closing' : 'idle';
  }

  // Would the charged shot hit if you kept going? Only reward a turn that actually saves you.
  get danger() {
    const [you, glint] = this.drones;
    if (!glint.charge) return null;
    const gap = this.miss(0), travel = pace * glint.charge;
    if (Math.abs(gap + (glint.way - you.way) * travel) > reach) return null;
    return glint.charge <= dodgeWindow ? 'dodge' : 'incoming';
  }

  // Shoots if the gun is loaded, and turns around either way.
  act(who) {
    const me = this.drones[who], other = this.drones[1 - who];
    if (this.winner !== null || me.gone) return;
    const dodged = who === 1 && this.dodging;
    this.dodging = who === 0 && this.danger === 'dodge';
    if (me.wait) {
      me.wait = Math.min(me.load, me.wait + .25);  // Turning on an empty gun slows the loading, so mashing doesn't pay.
      me.way *= -1;
      return this.onEvent('turn', who);
    }
    const miss = Math.abs(this.miss(who));
    const hit = !other.gone && miss <= reach;
    if (who === 0) {
      this.stats.shots++;
      if (hit) this.stats.hits++;
    }
    me.wait = me.load = hit ? reload : empty;
    me.charge = 0;
    this.onEvent('shot', who);
    me.way *= -1;
    if (!hit) {
      if (dodged) {
        other.wait = 0;
        this.stats.dodges++;
        this.onEvent('dodge', 0, spot(other.angle));
      }
      return;
    }
    const at = spot(other.angle);
    if (miss > clean && !other.loose) {
      other.loose = true;
      return this.onEvent('graze', who, at);
    }
    other.gone = away;
    other.charge = 0;
    if (++this.score[who] === goal) this.winner = who;
    this.onEvent('capshot', who, at);
  }

  // How much Glint misjudges its next shot, how long it waits with it, and how soon it turns back to you.
  aim() {
    const { random, skill } = this;
    this.slip = (random() + random() - 1) * (.5 - .3 * skill);
    this.pause = (.2 + 1.2 * random()) * (1 - .7 * skill);
    this.patience = .25 + .5 * random();
  }

  think(dt) {
    const { skill, random, drones: [you, me] } = this;
    if (me.gone) return;
    if (me.charge) {
      if ((me.charge = Math.max(0, me.charge - dt))) return;
      this.act(1);
      return this.aim();
    }
    this.pause -= dt;
    if (you.gone) return;
    // While both go the same way, nobody ever gets into place.
    if (you.way === me.way) {
      if ((this.patience -= dt) > 0) return;
      return this.turnBack();
    }
    // It sees your crosshair coming, and now and then it slips away.
    const near = Math.abs(this.miss(0)), coming = Math.abs(this.miss(0, .05)) < near;
    if (!coming) this.seen = false;
    else if (near < .55 && !this.seen) {
      this.seen = true;
      if (!you.wait && random() < .08 + .4 * skill) return this.turnBack();
    }
    const charge = .55 - .17 * skill;
    if (me.wait || this.pause > 0 || Math.abs(this.miss(1, charge) - this.slip) > .05) return;
    me.charge = charge;
    this.dodging = false;
    this.onEvent('charge', 1);
  }

  turnBack() {
    this.drones[1].way *= -1;
    this.patience = .25 + .5 * this.random();
    this.onEvent('turn', 1);
  }

  step(dt) {
    // Small steps, so that nothing goes through anything.
    for (let left = Math.min(dt, .1); left > 1e-9 && this.winner === null; left -= .01) this.tick(Math.min(left, .01));
  }

  tick(dt) {
    const { drones } = this, [a, b] = drones;
    this.think(dt);
    if (this.winner !== null) return;
    drones.forEach((each, who) => {
      if (each.gone) {
        if ((each.gone = Math.max(0, each.gone - dt))) return;
        // Back a quarter of the way around, with a new cap, where no crosshair can be waiting.
        const other = drones[1 - who];
        Object.assign(each, { angle: other.angle - other.way * Math.PI / 2, way: -other.way, drift: -other.way, wait: 0, loose: false });
        this.onEvent('return', who);
        return;
      }
      each.angle += each.way * pace * dt;
      each.drift += (each.way - each.drift) * Math.min(1, dt / .15);
      each.wait = Math.max(0, each.wait - dt);
    });
    const gap = between(a.angle, b.angle);
    if (!a.gone && !b.gone && Math.abs(gap) < apart && a.way !== b.way && Math.sign(gap) === a.way) {
      a.way *= -1;
      b.way *= -1;
      this.onEvent('bump', 0);
    }
  }
}
