const key = 'glint-focus', musicKey = 'glint-focus-music', roundsKey = 'glint-focus-rounds';
const minute = 60000;
const long = 4;  // The break after every fourth Focus is three times as long.
const gap = 60;  // How many minutes you can be away before you start counting again.

// A stretch of quiet work, and the break after it. Both run on the one timer Glint has, and give you your own time back afterwards.
export class Focus {
  before = null;  // How long the timer was set to, for as long as you focus or rest.
  resting = false;
  rest = 0;  // Minutes of break after this Focus.

  constructor(timer, store = localStorage) {
    Object.assign(this, { timer, store });
    const { before, rest, resting } = this.#read(key);
    if (before > 0) Object.assign(this, { before, rest: rest > 0 ? rest : 0, resting: resting === true });
    this.check();
  }

  #read(name) {
    try {
      const saved = JSON.parse(this.store.getItem(name));
      // Before there were breaks, it was only a number.
      return typeof saved === 'number' ? { before: saved } : saved ?? {};
    } catch { return {}; }
  }

  #save() { this.store.setItem(key, JSON.stringify({ before: this.before, rest: this.rest, resting: this.resting })); }

  // Whether the timer is taken, for quiet work or for a break.
  get busy() { return this.before !== null; }

  get on() { return this.busy && !this.resting; }

  // What the timer is running for.
  get use() { return this.on ? 'focus' : this.resting ? 'break' : 'timer'; }

  // Whether it brought its own music, which then pauses when the time is up.
  get music() { return this.on && Boolean(this.store.getItem(musicKey)); }

  start(minutes, music = false, rest = 0) {
    this.before ??= this.timer.length;
    Object.assign(this, { rest, resting: false });
    if (music) this.store.setItem(musicKey, 'yes');
    else this.store.removeItem(musicKey);
    this.#save();
    this.timer.set(minutes * minute);
  }

  // The time ran out at end. Returns how many minutes the break takes, or 0 if there is none or it is over already.
  finish(end = Date.now(), now = Date.now()) {
    if (!this.on) return this.stop();
    const { count = 0, at = 0 } = this.#read(roundsKey), round = end - at < (gap + this.timer.length / minute) * minute ? count % long + 1 : 1;
    this.store.setItem(roundsKey, JSON.stringify({ count: round, at: end }));
    const minutes = this.rest * (round === long ? 3 : 1);
    if (now - end >= minutes * minute) return this.stop();
    this.resting = true;
    this.store.removeItem(musicKey);
    this.#save();
    this.timer.set(minutes * minute, end);
    return minutes;
  }

  stop() {
    if (!this.busy) return 0;
    this.timer.reset(this.before);
    this.before = null;
    this.resting = false;
    this.store.removeItem(key);
    this.store.removeItem(musicKey);
    return 0;
  }

  // It is also over when the timer is stopped somewhere else.
  check() { if (this.timer.fresh) this.stop(); }
}
