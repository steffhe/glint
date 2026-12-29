import { Pager } from './pager.js';
import { hour } from './clock.js';
import { grow } from './liquid.js';
import { unsaved } from './notes.js';
import { findStops, departures, ways, isLine, weather, summary, ahead } from './travel.js';

const todoKey = 'glint-todo', stopKey = 'glint-stop', stationKey = 'glint-station', goingKey = 'glint-going', walkKey = 'glint-walk';
const minute = 60000;
const home = 1;  // The overview, below the trains.
const perPage = 4;
const longest = 500;  // As much as the devices can share.
const hoursAhead = 12;
const millimetres = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const degree = value => `${value < 0 ? '−' : ''}${Math.abs(value)}°`;
const below = input => { const { x, y, height } = input.getBoundingClientRect(); return { x: x + 40, y: y + height }; };
const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

// The weather, the next event and a to-do list. Departures from your stop are below, and trains from
// another station are above.
export class Today {
  shown = false;
  glanced = new Set();  // What the keypad shows: 'weather', 'calls' or 'trains'.
  hours = null;
  calls = null;
  trains = null;
  weatherAt = 0;  // When to ask again.
  callsAt = 0;
  trainsAt = 0;
  loading = {};
  failed = new Set();  // What didn't answer last time: 'weather', 'calls' or 'trains'.
  busy = 0;  // How much is on its way that you haven't seen before.
  going = null;  // The departure Glint reminds you of.
  goingAt = 0;

  // next returns { event } from the calendar, or { connect } if there is none yet.
  constructor(root, stage, { stopDialog, linesDialog, todoDialog, goDialog, next, enabled, onNote, onGoing, onDone, onGone }) {
    Object.assign(this, { root, stopDialog, linesDialog, todoDialog, goDialog, next, onNote, onGoing, onDone, onGone, levels: root.querySelector('.levels') });
    this.panel = root.querySelector('#overview');
    this.sky = root.querySelector('.sky');
    this.ahead = root.querySelector('.hours');
    this.upcoming = root.querySelector('.upcoming');
    this.list = root.querySelector('.todos');
    this.weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
    this.short = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
    const saved = key => {
      const stop = read(key);
      if (!/^NSR:StopPlace:\d+$/.test(stop?.id)) return null;
      return { ...stop, ways: (Array.isArray(stop.ways) ? stop.ways : []).filter(way => isLine(way?.id)) };
    };
    this.restore();
    this.stop = saved(stopKey);
    this.station = saved(stationKey);
    this.sky.onclick = () => this.chooseStop();
    this.upcoming.onclick = () => this.next().connect?.();
    const field = todoDialog.querySelector('input');
    todoDialog.querySelector('form').onsubmit = e => {
      const value = e.submitter?.value, text = field.value.trim(), { edited } = this;
      if (edited) {
        // Either way, you get back to the list.
        e.preventDefault();
        if (value === 'cancel') this.edit(null);
        else if (value === 'remove') this.accept(this.remove(edited));
        else this.accept(text ? this.change(edited, text) : { problem: 'Write what it should say, or remove it.' });
      } else if (value !== 'cancel' && text) {
        // It stays open for the next one.
        e.preventDefault();
        if (!this.accept(this.add(text))) return;
        field.value = '';
        field.focus();
        const list = todoDialog.querySelector('.todos');
        list.scrollTop = list.scrollHeight;
      }
    };
    // You may try again without changing the text.
    field.oninput = todoDialog.querySelector('.actions').onclick = () => field.setCustomValidity('');
    todoDialog.onclose = () => this.edit(null);
    goDialog.querySelector('form').onsubmit = e => {
      if (e.submitter?.value === 'remind') this.remind(this.asked, goDialog.querySelector('input').valueAsNumber);
      else if (e.submitter?.value === 'remove') this.go(null);
    };
    const going = read(goingKey);
    if (going?.at > Date.now() && /^NSR:StopPlace:\d+$/.test(going.stop?.id)) this.going = going;
    this.search();
    linesDialog.querySelector('form').onsubmit = e => {
      if (e.submitter?.value === 'save') this.choose();
      else if (e.submitter?.value === 'another') this.chooseStop(this.choosing);
    };
    this.pager = new Pager(stage, {
      axis: 'y', size: () => root.clientHeight, enabled, pages: [this.panel], dots: [make('i')], onPage: () => {
        this.look();
        this.onNote();
      }
    });
    this.show();
    this.board();
    this.home();
    this.save();
    // Another tab may have changed the list.
    addEventListener('storage', e => { if (e.key === todoKey) this.refresh(); });
    setInterval(() => this.look(), 1000);
  }

  home() { this.pager.use(this.pager.pages, this.pager.dots, home); }

  // Finds stops while you type.
  search() {
    const input = this.stopDialog.querySelector('input'), results = this.stopDialog.querySelector('.results');
    let timer, latest = 0;
    this.stopDialog.querySelector('form').onsubmit = e => { if (e.submitter?.value !== 'cancel') e.preventDefault(); };
    input.oninput = () => {
      clearTimeout(timer);
      const text = input.value.trim(), turn = ++latest;
      if (text.length < 2) { results.replaceChildren(); return; }
      timer = setTimeout(async () => {
        let found;
        try {
          found = await findStops(text);
        } catch (error) {
          console.warn('Stops', error);
        }
        if (turn !== latest) return;
        results.replaceChildren(...found?.length ? found.map(stop => {
          const button = make('button', '', stop.label);
          button.type = 'button';
          button.onclick = () => { this.stopDialog.close(); this.use(stop); };
          return button;
        }) : [make('p', '', found ? 'No stops found.' : 'Couldn’t reach Entur.')]);
        grow(results.children, below(input));
      }, 350);
    };
  }

  chooseStop(trains = false) {
    this.choosing = trains;
    this.stopDialog.querySelector('h2').textContent = trains ? 'Your train station' : 'Your stop';
    this.stopDialog.querySelector('input').value = '';
    this.stopDialog.querySelector('.results').replaceChildren();
    this.stopDialog.showModal();
  }

  // Lines and directions at the stop you have, and how long you need to get there.
  async chooseLines(trains) {
    const { linesDialog } = this, place = trains ? this.station : this.stop, list = linesDialog.querySelector('.ways'), turn = this.asking = {};
    this.choosing = trains;
    this.offered = null;
    linesDialog.querySelector('h2').textContent = place.name;
    linesDialog.querySelector('[type=number]').value = read(walkKey)?.[place.id] ?? '';
    linesDialog.querySelector('[value=another]').textContent = trains ? 'Another station' : 'Another stop';
    list.replaceChildren(make('p', '', 'Finding the lines…'));
    linesDialog.showModal();
    let found;
    try { found = await ways(place, trains); } catch (error) { console.warn('Lines', error); }
    if (turn !== this.asking || !linesDialog.open) return;
    if (!found) return list.replaceChildren(make('p', '', 'Couldn’t reach Entur. Try again in a moment.'));
    const same = (a, b) => a.id === b.id && a.direction === b.direction && (a.direction || a.to === b.to), chosen = place.ways ?? [];
    // One you chose stays, also on a day it doesn't run.
    this.offered = [...found, ...chosen.filter(way => !found.some(each => same(way, each)))].map(way => {
      const row = make('label', 'switch'), box = Object.assign(make('input'), { type: 'checkbox', checked: chosen.some(each => same(way, each)) }), badge = make('b', '', way.line);
      badge.dataset.mode = way.mode;
      row.append(box, badge, make('span', '', way.to));
      return { way, box, row };
    });
    list.replaceChildren(...this.offered.length ? this.offered.map(({ row }) => row) : [make('p', '', 'Nothing leaves from here in the next day.')]);
  }

  choose() {
    const trains = this.choosing, name = trains ? 'station' : 'stop', what = trains ? 'trains' : 'calls', walk = this.linesDialog.querySelector('[type=number]').valueAsNumber;
    this.walks(this[name], Number.isNaN(walk) ? undefined : walk);
    if (this.offered) this[name] = { ...this[name], ways: this.offered.filter(({ box }) => box.checked).map(({ way }) => way) };
    localStorage.setItem(trains ? stationKey : stopKey, JSON.stringify(this[name]));
    this[what] = null;
    this[`${what}At`] = 0;
    this.board();
    this.look();
  }

  // How many minutes you need to get to a place. What leaves sooner isn't shown.
  walks({ id }, minutes) { localStorage.setItem(walkKey, JSON.stringify({ ...read(walkKey), [id]: minutes })); }
  walk(place) { return Math.max(0, Math.min(180, Number(read(walkKey)?.[place?.id]) || 0)); }

  use(stop) {
    if (this.choosing) {
      this.station = stop;
      localStorage.setItem(stationKey, JSON.stringify(stop));
      this.trains = null;
      this.trainsAt = 0;
      this.failed.delete('trains');
      this.board();
      this.look();
      return;
    }
    this.stop = stop;
    localStorage.setItem(stopKey, JSON.stringify(stop));
    this.hours = this.calls = null;
    this.weatherAt = this.callsAt = 0;
    this.failed.delete('weather');
    this.failed.delete('calls');
    this.show();
    this.board();
    this.look();
  }

  // Ask only while you look: departures twice a minute, and the weather when a new forecast is due.
  look() {
    const now = Date.now();
    if (this.going && now > this.going.at + minute) this.go(null);
    // A delay counts even if you look at something else.
    if (this.going && now > this.goingAt) this.follow();
    if (!this.shown && !this.glanced.size || document.hidden) return;
    const { page } = this.pager, seen = (what, here) => this.shown && here || this.glanced.has(what);
    if (this.stop && seen('weather', page === home) && now > this.weatherAt) this.fetch('weather');
    if (this.stop && seen('calls', page > home) && now > this.callsAt) this.fetch('calls');
    if (this.station && seen('trains', page < home) && now > this.trainsAt) this.fetch('trains');
    const step = Math.floor(now / 10000);
    if (step === this.step) return;
    this.step = step;
    this.show();
    if (this.calls || this.trains) this.board();
  }

  // Glint reminds you of one departure at a time.
  go(going) {
    this.going = going;
    if (going) localStorage.setItem(goingKey, JSON.stringify(going));
    else localStorage.removeItem(goingKey);
    this.board();
  }

  askWalk(call, stop, trains) {
    const { goDialog } = this, mine = this.going?.id === call.id, walks = read(walkKey);
    this.asked = { ...call, stop, trains };
    goDialog.querySelector('p').textContent = `${call.line} to ${call.to} leaves ${stop.name} at ${hour.format(call.at)}.`;
    goDialog.querySelector('input').value = mine ? this.going.walk : walks?.[stop.id] ?? 10;
    goDialog.querySelector('[value=remove]').hidden = !mine;
    goDialog.showModal();
  }

  remind({ id, at, line, lineId, mode, to, cancelled, stop, trains }, walk) {
    this.walks(stop, walk);
    // The list now begins with what you can reach.
    this[trains ? 'trainsAt' : 'callsAt'] = 0;
    this.goingAt = Date.now() + minute;
    this.go({ id, at: at.getTime(), line, lineId, mode, to, cancelled, stop, trains, walk });
    this.onGoing();
  }

  // Asks every minute when it is soon time to go. Before that, every ten minutes will do.
  async follow() {
    const { going } = this;
    this.goingAt = Date.now() + (going.at - going.walk * minute - Date.now() < 60 * minute ? 1 : 10) * minute;
    try {
      this.heed(going, await departures(going.stop, going.trains, { lines: going.lineId ? [going.lineId] : [] }));
    } catch (error) {
      console.warn('Reminder', error);
    }
  }

  // Follows delays and cancellations.
  heed(going, calls) {
    const call = calls.find(({ id }) => id === going.id);
    if (!call || this.going?.id !== going.id) return;
    const at = call.at.getTime(), { cancelled } = call;
    if (at !== this.going.at || cancelled !== this.going.cancelled) this.go({ ...this.going, at, cancelled });
  }

  fetch(what) { return this.loading[what] = this.load(what); }

  // The newest weather, calls or trains, or nothing if there are none.
  async latest(what) {
    await (Date.now() > this[`${what}At`] ? this.fetch(what) : this.loading[what]);
    return what === 'weather' ? this.hours : this[what];
  }

  async load(what) {
    const place = what === 'trains' ? 'station' : 'stop', stop = this[place];
    this[`${what}At`] = Date.now() + minute;
    const first = !(what === 'weather' ? this.hours : this[what]);
    let solved;
    if (first) this.busy++;
    try {
      if (what === 'weather') {
        const { hours, expires } = await weather(stop);
        if (stop !== this.stop) return;
        solved = this.failed.delete(what);
        this.hours = hours;
        this.weatherAt = Math.max(expires || 0, Date.now() + 10 * minute);
        this.show();
        if (first) grow(this.ahead.children);
      } else {
        const calls = await departures(stop, what === 'trains', { after: this.walk(stop), chosen: stop.ways });
        if (stop !== this[place]) return;
        solved = this.failed.delete(what);
        this[what] = calls;
        if (this.going) this.heed(this.going, calls);
        this[`${what}At`] = Date.now() + 30000;
        this.board();
        if (first) grow(this.root.querySelectorAll('.board:not([inert]) .call'));
      }
      this.onNote(undefined, !solved);
    } catch (error) {
      console.warn(what, error);
      if (stop !== this[place]) return;
      this.failed.add(what);
      if (what === 'weather') this.show();
      else this.board();
      this.onNote(what === 'weather' ? 'Couldn’t get the weather.' : 'Couldn’t get the departures.');
    } finally {
      if (first) this.busy--;
    }
  }

  show() {
    const [degrees, words] = this.sky.querySelectorAll('span');
    if (!this.stop) {
      this.sky.dataset.parts = 'sun cloud';
      degrees.textContent = '';
      words.textContent = 'Choose your stop for weather and departures';
    } else if (!this.hours) {
      this.sky.dataset.parts = 'cloud';
      degrees.textContent = '–°';
      words.textContent = this.failed.has('weather') ? 'Couldn’t get\nthe weather' : this.stop.name;
    } else {
      const { temperature, high, low, parts, text } = summary(this.hours);
      this.sky.dataset.parts = parts.join(' ');
      degrees.textContent = degree(temperature);
      words.textContent = `${text}, ${degree(low)} to ${degree(high)}\nMET Norway`;
    }
    this.showHours();
    const { event, connect } = this.next(), [when, title] = this.upcoming.querySelectorAll('span');
    this.upcoming.disabled = !connect;
    this.upcoming.querySelector('i').className = event?.calendar ?? '';
    when.textContent = event ? this.when(event) : '';
    title.textContent = event?.title ?? (connect ? 'Connect calendars' : 'Nothing coming up');
  }

  showHours() {
    const coming = this.hours ? ahead(this.hours, hoursAhead) : [], drawn = JSON.stringify(coming);
    // The row keeps its place while the weather is on its way.
    this.ahead.hidden = !this.stop || !coming.length && (Boolean(this.hours) || this.failed.has('weather'));
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.ahead.classList.toggle('dry', !coming.some(({ rain }) => rain >= .1));
    this.ahead.replaceChildren(...coming.map(({ at, temperature, rain, parts, text }) => {
      const cell = make('li', ''), picture = this.sky.querySelector('svg').cloneNode(true);
      picture.removeAttribute('aria-hidden');
      picture.setAttribute('role', 'img');
      picture.setAttribute('aria-label', text);
      cell.dataset.parts = parts.join(' ');
      cell.append(make('span', '', hour.format(at)), picture, make('b', '', degree(temperature)), make('small', '', rain >= .1 ? `${millimetres.format(rain)} mm` : ''));
      return cell;
    }));
  }

  // The weather right now, in short.
  get sum() {
    if (!this.hours) return null;
    const { temperature, text } = summary(this.hours);
    return { degrees: degree(temperature), text };
  }

  when({ start, allDay }) {
    const now = new Date(), days = (new Date(start.getFullYear(), start.getMonth(), start.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000;
    if (start <= now) return allDay ? 'Today' : 'Now';
    const day = days < .5 ? '' : days < 6.5 ? this.weekday.format(start) : this.short.format(start);
    return allDay || days >= 6.5 ? day : `${day} ${hour.format(start)}`.trim();
  }

  // Whether the open page lists departures.
  get choosable() { return this.pager.page !== home && Boolean(this.pager.page < home ? this.trains?.length : this.calls?.length); }

  get open() { return this.todos.filter(({ done }) => !done).map(({ text }) => text); }

  restore() {
    const saved = read(todoKey), old = this.todos ?? [];
    // The list used to be saved as texts only.
    this.todos = (Array.isArray(saved) ? saved : []).map(todo => typeof todo === 'string' ? { id: crypto.randomUUID(), text: todo } : todo)
      .filter(todo => todo?.id && typeof todo.text === 'string');
    // One you just ticked off keeps its place until it goes.
    old.forEach((todo, index) => { if (todo.done && !this.todos.some(({ id }) => id === todo.id)) this.todos.splice(index, 0, todo); });
  }

  // The list was changed in another tab or on another device.
  refresh() {
    this.restore();
    this.draw();
  }

  // If it can't be saved, the list goes back to what was saved last. back takes back what that doesn't.
  store(back) {
    try {
      localStorage.setItem(todoKey, JSON.stringify(this.todos.filter(({ done }) => !done).map(({ id, text }) => ({ id, text }))));
      return {};
    } catch {
      back?.();
      this.restore();
      return { problem: unsaved };
    }
  }

  add(text) {
    this.todos.push({ id: crypto.randomUUID(), text: text.slice(0, longest) });
    return this.save();
  }

  change({ id }, text) {
    const todo = this.todos.find(each => each.id === id);
    text = text.slice(0, longest);
    // It may have been ticked off on another device in the meantime.
    if (todo) todo.text = text;
    else this.todos.push({ id, text });
    return this.save();
  }

  remove({ id }) {
    const index = this.todos.findIndex(each => each.id === id), todo = this.todos[index];
    if (!todo) return {};
    this.todos.splice(index, 1);
    const saved = this.save();
    if (!saved.problem) this.onGone('To-do deleted', () => {
      if (!this.todos.some(each => each.id === id)) this.todos.splice(index, 0, todo);
      return this.save();
    });
    return saved;
  }

  askTodo() {
    this.fill();
    this.todoDialog.showModal();
  }

  // Changes one in the field where you add them. What you had begun to write there comes back afterwards.
  edit(todo) {
    const field = this.todoDialog.querySelector('input');
    if (todo && !this.edited) this.begun = field.value;
    if (todo || this.edited) field.value = todo?.text ?? this.begun;
    field.setCustomValidity('');
    this.edited = todo;
    this.fill();
    if (todo) field.focus();
  }

  // What went wrong is told in the dialog, and your text stays.
  accept({ problem }) {
    const field = this.todoDialog.querySelector('input');
    if (!problem) {
      if (this.edited) this.edit(null);
      return true;
    }
    field.setCustomValidity(problem);
    field.reportValidity();
    return false;
  }

  // Ticks off the to-do with this text, or the only one that contains it. Returns nothing if there is none.
  finish(text) {
    const open = this.todos.filter(({ done }) => !done), plain = text.toLowerCase();
    const near = plain ? open.filter(todo => todo.text.toLowerCase().includes(plain)) : [];
    const todo = open.find(todo => todo.text.toLowerCase() === plain) ?? (near.length === 1 ? near[0] : null);
    return todo ? this.tick(todo) : null;
  }

  save() {
    const saved = this.store();
    this.draw();
    return saved;
  }

  draw() {
    const shown = this.todos.slice(0, perPage - 1), more = this.todos.length - shown.length;
    const add = make('button', 'add', more ? `+ Add · See ${more} more` : shown.length ? '+ Add or change' : '+ Add to-do');
    add.onclick = () => this.askTodo();
    this.list.replaceChildren(...shown.map(todo => todo.button = this.item(todo)), add);
    this.fill();
  }

  // The dialog has room for all of them.
  fill() {
    const { todoDialog, todos, edited } = this;
    todoDialog.querySelector('h2').textContent = edited ? 'Change to-do' : todos.length ? 'To-dos' : 'Add to-do';
    todoDialog.querySelector('label span').textContent = edited ? 'What should it say?' : 'What do you need to do?';
    todoDialog.querySelector('.primary').textContent = edited ? 'Save' : 'Add';
    todoDialog.querySelector('[value=remove]').hidden = !edited;
    todoDialog.querySelector('[value=cancel]').textContent = todos.length && !edited ? 'Close' : 'Cancel';
    todoDialog.querySelector('.todos').replaceChildren(...todos.map(todo => {
      const row = make('div', 'row'), pen = make('button', 'pen');
      row.classList.toggle('edited', todo.id === edited?.id);
      pen.type = 'button';
      pen.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/></svg>';
      pen.setAttribute('aria-label', `Change: ${todo.text}`);
      pen.onclick = () => this.edit(todo);
      row.append(todo.twin = this.item(todo), pen);
      return row;
    }));
  }

  item(todo) {
    const button = make('button');
    button.type = 'button';
    button.append(make('i'), make('span', '', todo.text));
    button.title = todo.text;
    button.setAttribute('aria-pressed', String(Boolean(todo.done)));
    button.onclick = () => this.tick(todo);
    return button;
  }

  // A finished one stays a few seconds, in case you hit the wrong one.
  tick(todo) {
    const turn = () => todo.done = !todo.done;
    turn();
    const saved = this.store(turn);
    if (saved.problem) {
      this.draw();
      if (this.todoDialog.open) this.accept(saved);
      else this.onNote(saved.problem);
      return saved;
    }
    if (todo.done) this.onDone(todo);
    for (const button of [todo.button, todo.twin]) button?.setAttribute('aria-pressed', String(todo.done));
    if (todo.done && this.edited?.id === todo.id) this.edit(null);
    clearTimeout(this.clearing);
    this.clearing = setTimeout(() => {
      this.todos = this.todos.filter(({ done }) => !done);
      this.save();
    }, 3000);
    return saved;
  }

  // The pages with departures: one with trains, and one or two from your stop.
  board() {
    const now = Date.now(), { going } = this, coming = (calls, place, trains) => {
      const after = now + this.walk(place) * minute, found = (calls ?? []).filter(({ id, at }) => id !== going?.id && at > after - 30000);
      // The one you wait for stays until it has left, so you can still remove it.
      const mine = going && going.stop.id === place?.id && Boolean(going.trains) === trains && going.at > now - 30000;
      return mine ? [calls?.find(({ id }) => id === going.id) ?? { ...going, at: new Date(going.at) }, ...found].sort((a, b) => a.at - b.at) : found;
    };
    const calls = coming(this.calls, this.stop, false).slice(0, 2 * perPage), pages = [];
    for (let i = 0; i < Math.max(1, calls.length); i += perPage)
      pages.push(this.departures(this.stop, this.calls, calls.slice(i, i + perPage), false, now));
    const trains = this.departures(this.station, this.trains, coming(this.trains, this.station, true).slice(0, perPage), true, now);
    this.root.querySelectorAll('.board').forEach(page => page.remove());
    this.panel.before(trains);
    this.levels.before(...pages);
    const all = [trains, this.panel, ...pages], dots = all.map(() => make('i'));
    this.levels.replaceChildren(...dots);
    this.pager.swap(all, dots);
  }

  departures(place, known, calls, trains, now) {
    const kind = trains ? 'Trains' : 'Departures', page = make('div', 'panel board'), walk = this.walk(place);
    const stop = make('button', 'stop', place ? `${walk ? `In ${walk}+ min` : kind} · ${place.name}` : trains ? 'Choose your train station' : 'Choose your stop');
    stop.title = place ? `${place.name}: choose lines, or another ${trains ? 'station' : 'stop'}` : '';
    page.setAttribute('role', 'group');
    page.setAttribute('aria-label', kind);
    stop.onclick = () => place ? this.chooseLines(trains) : this.chooseStop(trains);
    page.append(stop, ...calls.map(call => this.row(call, now, place, trains)));
    if (place && !calls.length) page.append(make('p', '', this.failed.has(trains ? 'trains' : 'calls') ? 'Couldn’t reach Entur right now' : !known ? 'Finding departures…' : trains ? 'No trains in the next day' : 'No departures today'));
    return page;
  }

  row(call, now, place, trains) {
    const { id, at, live, cancelled, to, line, mode } = call, mine = this.going?.id === id;
    const row = make(cancelled && !mine ? 'div' : 'button', 'call'), minutes = Math.floor((at - now) / minute);
    const badge = make('b', '', line);
    badge.dataset.mode = mode;
    const time = make('span', live ? 'live' : '', cancelled ? 'Cancelled' : minutes < 1 ? 'Now' : minutes < 15 ? `${minutes} min` : hour.format(at));
    row.classList.toggle('cancelled', cancelled);
    row.title = to;
    if (row.matches('button')) {
      row.setAttribute('aria-pressed', String(mine));
      row.onclick = () => this.askWalk(call, place, trains);
    }
    row.append(badge, make('span', '', to), time);
    return row;
  }
}
