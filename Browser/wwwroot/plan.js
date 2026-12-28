import { clock, isoDay, moment, on, two } from './notes.js';

// A new event is filled in here and opens in Google Calendar or Outlook, where you save it. If the voice server has
// the address of your script at Google, Glint saves it there itself, but only when you say so.
const minute = 60000, usual = 60;  // Minutes.
const longest = { title: 200, place: 200 };
const tidy = (text, most) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const later = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const midnight = { hours: 0, minutes: 0 };

// An event from what you said, with the same shape as those in events.js. A whole day ends when the next begins.
export function plan({ title, place, date, last_day, all_day, time, end_time, minutes }, now = Date.now()) {
  title = tidy(title, longest.title);
  if (!title) return { problem: 'What the event is called is missing.' };
  const about = { title, place: tidy(place, longest.place) };
  if (all_day) {
    if (!date) return { problem: 'The day is missing. Ask which day.' };
    const start = on(date, midnight), end = on(last_day || date, midnight);
    if (start === null || end === null) return { problem: 'There is no such day.' };
    if (end < start) return { problem: 'The last day is before the first.' };
    if (end < new Date(now).setHours(0, 0, 0, 0)) return { problem: 'That day has passed.' };
    return { event: { ...about, allDay: true, start: new Date(start), end: later(new Date(end), 1) } };
  }
  const { at, problem } = moment({ date, time }, now);
  if (problem) return { problem };
  const until = clock(end_time);
  if (end_time && !until) return { problem: 'The end time makes no sense.' };
  const length = minutes > 0 ? Number(minutes) : usual;
  if (!until && length >= 1440) return { problem: 'It lasts a day or more. Use all_day, with last_day.' };
  const start = new Date(at), end = until ? ending(start, until) : new Date(at + length * minute);
  return end ? { event: { ...about, allDay: false, start, end } } : { problem: 'It ends when it starts.' };
}

// An end that is earlier on the clock is after midnight. The same time is no end at all.
function ending(start, time) {
  const end = new Date(on(isoDay(start), time));
  if (end.getTime() === start.getTime()) return null;
  return end > start ? end : new Date(on(isoDay(later(start, 1)), time));
}

const plain = date => date.toISOString().replace(/\.\d+/, '');
const query = parts => Object.entries(parts).filter(([, value]) => value).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');

// Pages that open with the event filled in. Neither needs an app, a key or a login of Glint's.
export const links = {
  google: ({ title, place, allDay, start, end }) => {
    const write = allDay ? date => isoDay(date).replaceAll('-', '') : date => plain(date).replace(/[-:]/g, '');
    return `https://calendar.google.com/calendar/render?${query({ action: 'TEMPLATE', text: title, dates: `${write(start)}/${write(end)}`, location: place })}`;
  },
  // The address for work and school accounts. On phones, Outlook counts the last day as part of the event.
  outlook: ({ title, place, allDay, start, end }, phone = /Android|iPhone|iPad/.test(navigator.userAgent)) => {
    const write = allDay ? isoDay : plain;
    return `https://outlook.office.com/calendar/0/deeplink/compose?${query({
      path: '/calendar/action/compose', rru: 'addevent', startdt: write(start), enddt: write(allDay && phone ? later(end, -1) : end),
      allday: allDay && 'true', subject: title, location: place
    })}`;
  }
};

// The form where you check an event, whether you typed it or asked for it.
export class Planner {
  direct = false;  // Glint can save by itself.

  constructor(dialog, { server, onOpen, onSaved }) {
    Object.assign(this, { dialog, server, onSaved, google: dialog.querySelector('[value=google]'), where: dialog.querySelector('.where') });
    this.usual = this.where.innerHTML;
    this.fields = Object.fromEntries(['title', 'date', 'last', 'time', 'end', 'whole', 'place'].map(name => [name, dialog.querySelector(`[name=${name}]`)]));
    const { fields } = this;
    for (const field of Object.values(fields)) field.addEventListener('input', () => this.#clear());
    fields.whole.onchange = () => this.#arrange();
    // The end follows the start, and the last day follows the first.
    fields.time.onchange = () => {
      const start = clock(fields.time.value);
      if (!start || !clock(fields.end.value)) return;
      const end = (start.hours * 60 + start.minutes + this.length) % 1440;
      fields.end.value = `${two(Math.floor(end / 60))}:${two(end % 60)}`;
    };
    fields.end.onchange = () => this.#measure();
    fields.date.onchange = () => { if (fields.last.value < fields.date.value) fields.last.value = fields.date.value; };
    dialog.querySelector('form').onsubmit = e => {
      const where = e.submitter?.value ?? 'google';
      if (where === 'cancel') return;
      if (where === 'google' && this.direct) {
        e.preventDefault();
        this.save();
        return;
      }
      const event = this.read();
      if (event) onOpen(where, links[where](event));
      else e.preventDefault();
    };
  }

  // An empty one begins at the next half hour, on the day you look at.
  async ask(day = new Date()) {
    await this.look();
    const half = 30 * minute, next = new Date(Math.ceil((Date.now() + 1) / half) * half);
    const today = isoDay(day) === isoDay(new Date());
    const start = today ? next : new Date(day.getFullYear(), day.getMonth(), day.getDate(), next.getHours(), next.getMinutes());
    this.show({ title: '', place: '', allDay: false, start, end: new Date(start.getTime() + usual * minute) });
  }

  show({ title, place, allDay, start, end }) {
    const { fields, dialog } = this, time = date => `${two(date.getHours())}:${two(date.getMinutes())}`;
    fields.title.value = title;
    fields.place.value = place;
    fields.whole.checked = allDay;
    fields.date.value = isoDay(start);
    fields.last.value = isoDay(allDay ? later(end, -1) : start);
    // If you turn a whole day off, it needs some time to begin with.
    fields.time.value = allDay ? '09:00' : time(start);
    fields.end.value = allDay ? '10:00' : time(end);
    this.#measure();
    this.#clear();
    this.#arrange();
    this.#offer();
    this.shown = Date.now();
    if (!dialog.open) dialog.showModal();
  }

  close() { this.dialog.close(); }

  // Asks whether Glint can save by itself. Without an answer, the form still opens your calendar.
  async look() {
    if (!this.direct) this.direct = Boolean((await this.#send({}, 1500)).ready);
  }

  async #send(more, patience) {
    const passcode = localStorage.getItem('glint-passcode');
    if (!this.server || !passcode) return {};
    try {
      const response = await fetch(new URL('event', this.server), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode, ...more }), signal: AbortSignal.timeout(patience)
      });
      return await response.json();
    } catch { return { error: 'unsure' }; }
  }

  #offer(problem) {
    const { where, google, direct } = this;
    google.textContent = direct ? 'Save' : 'Google';
    where.classList.toggle('bad', Boolean(problem));
    if (problem) where.textContent = problem;
    else if (direct) where.textContent = 'Saves in your Google calendar. Outlook opens with it filled in.';
    else where.innerHTML = this.usual;
  }

  // Saves what the form says now. Resolves to a problem, if any.
  async save() {
    if (this.saving) return 'It is being saved already.';
    const event = this.read();
    if (!event) return 'Something in the form is missing or wrong.';
    const { google, dialog } = this, write = event.allDay ? isoDay : plain;
    this.saving = true;
    google.textContent = 'Saving…';
    const buttons = [...dialog.querySelectorAll('button')];
    for (const button of buttons) button.disabled = true;
    const { saved, error } = await this.#send({ event: { ...event, start: write(event.start), end: write(event.end) } }, 25000);
    for (const button of buttons) button.disabled = false;
    this.saving = false;
    if (saved) {
      dialog.close();
      this.onSaved(event);
      return '';
    }
    // From here on the button opens Google Calendar instead, so that a second try can be seen.
    this.direct = false;
    const problem = error === 'unsure' ? 'Google didn’t answer, so it may or may not be saved. Look in Google Calendar before you try again.'
      : 'Glint couldn’t save it. You can open it in Google instead.';
    this.#offer(problem);
    return problem;
  }

  #clear() { for (const field of Object.values(this.fields)) field.setCustomValidity(''); }

  // How many minutes it lasts.
  #measure() {
    const [start, end] = ['time', 'end'].map(name => clock(this.fields[name].value));
    if (start && end) this.length = ((end.hours - start.hours) * 60 + end.minutes - start.minutes + 1440) % 1440 || usual;
    else this.length ??= usual;
  }

  // A whole day has a last day instead of times. What is hidden must not stop the form.
  #arrange() {
    const { fields } = this;
    for (const [name, shown] of [['last', fields.whole.checked], ['time', !fields.whole.checked], ['end', !fields.whole.checked]]) {
      fields[name].disabled = !shown;
      fields[name].closest('label').hidden = !shown;
    }
  }

  // The event, or nothing if a field needs another look. A day that has passed is fine here.
  read() {
    const { fields } = this, { date } = fields;
    const wrong = (field, message) => {
      field.setCustomValidity(message);
      field.reportValidity();
    };
    const about = { title: tidy(fields.title.value, longest.title), place: tidy(fields.place.value, longest.place) };
    if (fields.whole.checked) {
      if (fields.last.value < date.value) return wrong(fields.last, 'The last day is before the first.');
      return { ...about, allDay: true, start: new Date(on(date.value, midnight)), end: later(new Date(on(fields.last.value, midnight)), 1) };
    }
    const from = clock(fields.time.value), to = clock(fields.end.value);
    if (!from || !to) return wrong(from ? fields.end : fields.time, 'Write the time like 16:00.');
    const start = new Date(on(date.value, from)), end = ending(start, to);
    return end ? { ...about, allDay: false, start, end } : wrong(fields.end, 'It ends when it starts.');
  }
}
