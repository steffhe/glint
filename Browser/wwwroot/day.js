const seenKey = 'glint-seen', doneKey = 'glint-day-done';
const minute = 60000, hours = 60 * minute;

// What Glint makes of your day: when it sees you for the first time in the morning or after a long while,
// when it is late, and when your to-dos are done. It only looks at the clock, on this device.
export class Day {
  constructor(store = localStorage) { this.store = store; }

  // You are here. Returns 'morning', 'back' or null.
  greet(now = Date.now()) {
    const last = Number(this.store.getItem(seenKey));
    // Often enough, without writing at every tap.
    if (now < last || now - last > 5 * minute) this.store.setItem(seenKey, String(now));
    if (!last) return null;
    const hour = new Date(now).getHours();
    if (hour >= 5 && hour < 11 && last < new Date(now).setHours(4, 0, 0, 0)) return 'morning';
    return now - last >= 3 * hours && !this.late(now) ? 'back' : null;
  }

  late(now = Date.now()) {
    const hour = new Date(now).getHours();
    return hour >= 23 || hour < 6;
  }

  // You ticked off the last one. That is news once a day.
  finish(now = Date.now()) {
    const today = new Date(now).toDateString();
    if (this.store.getItem(doneKey) === today) return false;
    this.store.setItem(doneKey, today);
    return true;
  }
}
