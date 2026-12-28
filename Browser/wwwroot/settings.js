// Everything you can set, in one place. The parts keep their own settings and dialogs, and this shows how they are doing.
import { choose, chosen, microphones } from './mic.js';

const passcodeKey = 'glint-passcode';
// What only the passcode opens. It is asked for again when the passcode is back.
const opened = [passcodeKey, 'glint-github', 'glint-youtube-search', 'glint-push'];
const make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const and = new Intl.ListFormat('en', { type: 'conjunction' });
const calendarNames = { google: 'Google', outlook: 'Outlook' };

// How each connection is doing: { text, state }, where state is 'good', 'bad' or 'none'. A connection that isn't good can be connected.
export const connections = ({ player, calendar, github, youtube, agents, store = localStorage }) => {
  const known = () => Boolean(store.getItem(passcodeKey));
  const locked = { text: 'Needs the passcode', state: 'none' };
  return {
    spotify: {
      name: 'Spotify', alone: true, open: () => player.setup(),
      async check() {
        if (!player.spotify.connected) return { text: 'Not connected', state: 'none' };
        const problem = await player.check();
        return problem ? { text: problem, state: 'bad' } : { text: 'Connected', state: 'good', change: true };
      }
    },
    calendars: {
      name: 'Calendars', open: () => calendar.connect(),
      async check() {
        if (!known()) return locked;
        const problem = await calendar.latest();
        if (problem) return { text: problem, state: 'bad' };
        const found = calendar.events.calendars.map(({ name }) => calendarNames[name] ?? name);
        return found.length ? { text: and.format(found), state: 'good' } : { text: 'No links in Cloudflare yet', state: 'none' };
      }
    },
    github: {
      name: 'GitHub', open: () => github.connect(),
      async check() {
        await github.loading;
        if (!known()) return locked;
        if (!github.linked) return github.trouble ? { text: github.trouble, state: 'bad' } : { text: 'Not connected', state: 'none' };
        const problem = await github.latest() || github.trouble;
        return problem ? { text: problem, state: 'bad' } : { text: github.data.login, state: 'good' };
      }
    },
    youtube: {
      name: 'YouTube', open: () => youtube.connect(),
      async check() {
        if (!known()) return locked;
        const problem = await youtube.check();
        return problem ? { text: problem, state: 'bad' } : { text: 'Ready', state: 'good' };
      }
    },
    agents: {
      name: 'AI coding', open: () => agents.connect(),
      async check() {
        if (!known()) return locked;
        const problem = await agents.check();
        if (problem) return { text: problem, state: 'bad' };
        if (!agents.linked) return { text: 'Nothing from your computer yet', state: 'none' };
        const { length } = agents.sessions;
        return { text: length ? `${length} session${length > 1 ? 's' : ''}` : 'Connected, no sessions now', state: 'good' };
      }
    }
  };
};

export class Settings {
  #turn;
  #words = {};  // What went wrong with a switch while you look.

  // switches are { name: { on, set } }. push tells about notifications, before runs while an old passcode still works, and after when a new one does.
  constructor(dialog, { server, links, dialogs, switches, push, before, after, onMic, store = localStorage }) {
    Object.assign(this, { dialog, server, switches, push, after, store });
    this.links = Object.entries(links).filter(([, { alone }]) => server || alone);
    this.form = dialog.querySelector('[data-passcode]');
    this.form.hidden = !server;
    this.field = this.form.querySelector('input');
    this.rows = Object.fromEntries(this.links.map(([id, link]) => [id, this.#row(id, link)]));
    dialog.querySelector('.links').append(...Object.values(this.rows));
    for (const [name, { set }] of Object.entries(switches)) {
      const box = dialog.querySelector(`[name=${name}]`);
      box.onchange = () => {
        delete this.#words[name];
        set(box.checked);
        this.fill();
      };
    }
    this.mic = dialog.querySelector('[name=mic]');
    this.mic.onchange = () => {
      delete this.#words.hey;
      choose(this.mic.value);
      onMic();
      this.fill();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.#listMics());
    dialog.querySelector('[data-kinds]').onclick = () => {
      delete this.#words.push;
      push.offer();
    };
    this.form.onsubmit = e => {
      e.preventDefault();
      this.#save();
    };
    this.form.querySelector('[data-change]').onclick = () => {
      this.#edit(true);
      this.field.focus();
    };
    this.#remover(this.form.querySelector('[data-remove]'), async () => {
      // A slow server doesn't keep it here.
      await Promise.race([before(), new Promise(done => setTimeout(done, 5000))]);
      for (const each of opened) store.removeItem(each);
      // What it opened is gone from the page too.
      location.reload();
    });
    // A dialog that opens from here may change how things are.
    for (const each of dialogs) each.addEventListener('close', () => {
      if (dialog.open) this.look();
    });
    dialog.addEventListener('close', () => {
      this.#turn = null;
      this.field.value = '';
    });
  }

  ask() {
    this.#words = {};
    this.#edit(!this.store.getItem(passcodeKey));
    this.dialog.showModal();
    this.dialog.scrollTop = 0;
    this.look();
  }

  // Something went wrong with a switch. Behind this dialog you wouldn't see it.
  tell(name, words) {
    if (!this.dialog.open) return;
    this.#words[name] = words;
    this.fill();
  }

  fill() {
    if (!this.dialog.open) return;
    for (const [name, { on }] of Object.entries(this.switches)) this.dialog.querySelector(`[name=${name}]`).checked = on();
    const words = this.dialog.querySelector('[data-words=hey]');
    words.textContent = this.#words.hey ?? '';
    words.hidden = !this.#words.hey;
    const { push } = this, all = push.boxes.length, count = push.kinds.length, on = this.switches.alerts.on();
    const blocked = push.possible && Notification.permission === 'denied';
    this.dialog.querySelector('[data-push]').hidden = !push.possible;
    this.dialog.querySelector('[data-words=push]').textContent = this.#words.push ?? (!on ? 'Off, like the other alerts' : blocked ? 'Blocked in your browser’s settings'
      : push.chosen !== 'on' ? 'Off' : count === all ? 'On for everything' : count ? `On for ${count} of ${all} kinds` : 'Off');
    this.dialog.querySelector('[data-kinds]').hidden = !on || blocked;
  }

  // Asks every connection how it is doing.
  async look() {
    this.fill();
    this.#listMics();
    const turn = this.#turn = {}, before = this.store.getItem(passcodeKey);
    await Promise.all(this.links.map(async ([id, link]) => {
      let how;
      try { how = await link.check(); } catch (error) {
        console.warn(link.name, error);
        how = { text: 'Couldn’t check it now', state: 'bad' };
      }
      if (turn === this.#turn) this.#show(id, how);
    }));
    if (turn !== this.#turn) return;
    // The first one to find out that it is wrong forgets it.
    const now = this.store.getItem(passcodeKey);
    if (before && !now) this.#edit(true, 'The passcode saved here didn’t work.');
    else if (now && !this.field.value && this.form.dataset.state === 'missing') this.#edit(false);
  }

  // Hidden until the browser may use a microphone, because it doesn't tell their names before that.
  async #listMics() {
    const all = await microphones().catch(() => []), id = chosen();
    this.mic.replaceChildren(new Option('Your browser’s choice', ''), ...all.map(({ id, name }) => new Option(name, id)));
    if (id && !all.some(each => each.id === id)) this.mic.append(new Option('The one you chose isn’t connected', id));
    this.mic.value = id;
    this.mic.parentNode.hidden = !all.length;
  }

  #row(id, { name, open }) {
    const row = make('div', 'link'), words = make('span', '', 'Checking…'), title = make('b', '', name), button = make('button', '', 'Connect');
    row.dataset.link = id;
    button.type = 'button';
    button.hidden = true;
    button.onclick = open;
    row.append(make('i'), title, words, button);
    return row;
  }

  #show(id, { text, state, change }) {
    const row = this.rows[id], button = row.querySelector('button');
    row.dataset.state = state;
    row.querySelector('span').textContent = text;
    button.hidden = state === 'good' && !change;
    button.textContent = change ? 'Change' : state === 'bad' ? 'Fix' : 'Connect';
    button.setAttribute('aria-label', `${button.textContent} ${row.querySelector('b').textContent}`);
  }

  #edit(open, words) {
    const saved = Boolean(this.store.getItem(passcodeKey));
    this.form.dataset.state = open ? saved ? 'changing' : 'missing' : 'saved';
    this.form.querySelector('[data-edit]').hidden = !open;
    this.form.querySelector('[data-saved]').hidden = open;
    this.form.querySelector('p').textContent = words ?? (saved ? 'Saved on this device.' : 'Opens Talk, your calendars and the rest of what your Cloudflare Worker keeps.');
    this.form.querySelector('p').classList.toggle('bad', Boolean(words));
    this.field.value = '';
  }

  // Only a passcode that works replaces the one you have.
  async #save() {
    const passcode = this.field.value, button = this.form.querySelector('[data-edit] button');
    button.disabled = true;
    let problem;
    try {
      const response = await fetch(new URL('agents', this.server), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }), signal: AbortSignal.timeout(10000)
      });
      // Any other answer comes after the passcode was accepted.
      if ([401, 429, 503].includes(response.status))
        problem = { 401: 'That passcode didn’t work.', 429: 'Too many tries. Wait a minute.', 503: 'The voice server needs its passcode.' }[response.status];
    } catch { problem = 'Couldn’t reach the voice server.'; }
    button.disabled = false;
    if (problem) {
      this.#edit(true, problem);
      this.field.focus();
      return;
    }
    this.store.setItem(passcodeKey, passcode);
    this.after();
    this.#edit(false);
    this.look();
  }

  // The first tap only asks.
  #remover(button, run) {
    const label = button.textContent;
    let timer;
    const calm = () => {
      clearTimeout(timer);
      button.classList.remove('sure');
      button.textContent = label;
    };
    this.dialog.addEventListener('close', calm);
    button.onclick = async () => {
      if (!button.classList.contains('sure')) {
        button.classList.add('sure');
        button.textContent = 'Tap again to remove';
        timer = setTimeout(calm, 4000);
        return;
      }
      clearTimeout(timer);
      button.disabled = true;
      await run();
    };
  }
}
