import { hour } from './clock.js';
import { spring } from './liquid.js';

const second = 1000;
const every = 50 * second, stays = 14 * second;  // How often something shows beside the clock, and for how long.
const reach = 9;  // How many pixels everything wanders, so that nothing burns into the screen.

// What is worth a glimpse, as pairs of a time or a number and what it is about.
export function glimpses({ going, event, reminder, todos, weather }) {
  return [
    going && [`Leave at ${hour.format(going.at - going.walk * 60 * second)}`, `${going.line} to ${going.to}`.trim()],
    event && [event.when, event.title],
    reminder && [reminder.when, reminder.text],
    todos.length && [todos.length === 1 ? 'To do' : `${todos.length} to-dos`, todos[0]],
    weather && [weather.degrees, `${weather.text} · MET Norway`]
  ].filter(Boolean);
}

// The small clock under the face in desk view. Now and then what comes next stretches out beside it.
export class Desk {
  #next = 0;
  #turn = 0;
  #hide = 0;
  #shown = '';

  // read returns { timer, ...what glimpses needs }. timer is a pair while one runs, and stays beside the clock.
  constructor(root, { read }) {
    Object.assign(this, { root, read });
    [this.time, this.words] = root.children;
  }

  start() {
    this.#next = performance.now() + 4 * second;
    this.#hide = 0;
    this.#show(null);
    this.tick();
  }

  // Called every second.
  tick(now = performance.now(), date = Date.now()) {
    const time = hour.format(date);
    if (this.time.textContent !== time) this.time.textContent = time;
    // Slowly around in a loop that takes about an hour and a half.
    const at = Math.floor(date / 60000);
    document.body.style.setProperty('--drift', `${(reach * Math.sin(at / 7)).toFixed(1)}px ${(reach * Math.cos(at / 9)).toFixed(1)}px`);
    const { timer, ...rest } = this.read();
    if (timer) return this.#show(timer);
    if (now >= this.#next) {
      const found = glimpses(rest);
      this.#next = now + every;
      this.#hide = now + stays;
      this.#show(found[this.#turn++ % found.length] ?? null);
    } else if (now >= this.#hide) this.#show(null);
  }

  #show(pair) {
    const [title, text] = pair ?? [], name = pair ? text : '', [bold, plain] = this.words.children;
    if (pair) {
      if (bold.textContent !== title) bold.textContent = title;
      if (plain.textContent !== text) plain.textContent = text;
    }
    if (name === this.#shown) return;
    const from = this.time.getBoundingClientRect().x, still = document.body.classList.contains('still');
    this.#shown = name;
    this.words.hidden = !pair;
    if (still) return;
    // The clock makes room, and the words grow out of it.
    const options = { duration: 900, easing: spring() }, by = from - this.time.getBoundingClientRect().x;
    if (by) this.time.animate([{ transform: `translateX(${by}px)` }, { transform: 'none' }], options);
    if (pair) this.words.animate([{ transform: `translateX(${by}px) scale(0)` }, { transform: 'none' }], options);
  }
}
