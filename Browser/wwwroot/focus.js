const key = 'glint-focus', musicKey = 'glint-focus-music';

// A stretch of quiet work. It runs on the one timer Glint has, and gives you your own time back afterwards.
export class Focus {
  before = null;  // How long the timer was set to, for as long as you focus.

  constructor(timer, store = localStorage) {
    Object.assign(this, { timer, store });
    const before = Number(store.getItem(key));
    if (before > 0) this.before = before;
    this.check();
  }

  get on() { return this.before !== null; }

  // Whether it brought its own music, which then pauses when the time is up.
  get music() { return this.on && Boolean(this.store.getItem(musicKey)); }

  start(minutes, music = false) {
    this.before ??= this.timer.length;
    if (music) this.store.setItem(musicKey, 'yes');
    else this.store.removeItem(musicKey);
    this.store.setItem(key, String(this.before));
    this.timer.set(minutes * 60000);
  }

  stop() {
    if (!this.on) return;
    this.timer.reset(this.before);
    this.before = null;
    this.store.removeItem(key);
    this.store.removeItem(musicKey);
  }

  // It is also over when the timer is stopped somewhere else.
  check() { if (this.timer.fresh) this.stop(); }
}
