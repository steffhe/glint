import { spring } from './liquid.js';
import { hour } from './clock.js';

const second = 1000, minute = 60 * second;
const stays = 15 * second;  // How long each thing shows before the next.
const reach = 9;  // How many pixels everything wanders, so that nothing burns into the screen.

const wait = left => left < minute ? 'now' : `in ${Math.floor(left / minute)} min`;

// What is worth a glimpse, the most urgent first: { title, text, about, soon }. about is what a tap opens.
// What is soon counts down and stays until it is over.
export function glimpses({ timer, going, event, reminder, todos, weather }, now = Date.now()) {
  const left = going ? going.at - going.walk * minute - now : 0, until = event?.start - now;
  return [
    timer && { title: timer[0], text: timer[1], about: 'timer', soon: true },
    going && {
      title: left < 30 * minute ? `Leave ${wait(left)}` : `Leave at ${hour.format(now + left)}`, text: `${going.line} to ${going.to}`.trim(),
      about: 'train', soon: left < 30 * minute
    },
    event && {
      title: until >= 0 && until < 30 * minute ? wait(until).replace(/^./, first => first.toUpperCase()) : event.when, text: event.title,
      about: 'meeting', soon: until >= 0 && until < 30 * minute
    },
    reminder && { title: reminder.when, text: reminder.text, about: 'reminder' },
    todos.length && { title: todos.length === 1 ? 'To do' : `${todos.length} to-dos`, text: todos[0], about: 'todo' },
    weather && { title: weather.degrees, text: `${weather.text} · MET Norway`, about: 'weather' }
  ].filter(Boolean);
}

// What comes next, on one line under the big clock in desk view. A tap opens it.
export class Desk {
  #next = 0;
  #turn = 0;
  #shown;

  // read returns what glimpses needs, and onOpen gets what the line is about.
  constructor(root, { read, onOpen }) {
    Object.assign(this, { root, read });
    this.line = root.querySelector('button');
    this.line.onclick = () => onOpen(this.#shown.about);
  }

  start() {
    this.#next = this.#turn = 0;
    this.#show(null);
    this.tick();
  }

  // Called every second.
  tick(now = performance.now(), date = Date.now()) {
    // Slowly around in a loop that takes about an hour and a half.
    const at = Math.floor(date / minute);
    document.body.style.setProperty('--drift', `${(reach * Math.sin(at / 7)).toFixed(1)}px ${(reach * Math.cos(at / 9)).toFixed(1)}px`);
    const found = glimpses(this.read(), date), soon = found.filter(({ soon }) => soon), those = soon.length ? soon : found;
    // What shows is kept up to date, and makes way at once when it is over or something is soon.
    const same = those.find(({ text, about }) => text === this.#shown?.text && about === this.#shown.about);
    if (same && now < this.#next) return this.#show(same);
    this.#next = now + stays;
    this.#show(those[this.#turn++ % those.length] ?? null);
  }

  #show(one) {
    const { line } = this, [bold, plain] = line.children, before = this.#shown;
    this.#shown = one;
    line.hidden = !one;
    if (!one) return;
    if (bold.textContent !== one.title) bold.textContent = one.title;
    if (plain.textContent !== one.text) plain.textContent = one.text;
    if (one.text === before?.text && one.about === before.about || document.body.classList.contains('still')) return;
    // It swells out of a drop.
    line.animate([{ transform: 'scale(.1,.4)' }, { transform: 'none' }], { duration: 900, easing: spring() });
  }
}
