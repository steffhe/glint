import { Spotify } from './spotify.js';
import { Pager } from './pager.js';
import { grow } from './liquid.js';

// One set of controls for two sources: Spotify, or music files from this device.
export const shapes = {
  play: 'M7 4L14 8.2L14 15.8L7 20ZM14 8.2L20 12L20 12L14 15.8Z',
  pause: 'M6 4L10 4L10 20L6 20ZM14 4L18 4L18 20L14 20Z'
};
const problems = {
  denied: 'Spotify wasn’t connected.',
  login: 'The Spotify login didn’t finish. Try again.',
  expired: 'Your Spotify login has expired. Connect it again.',
  app: 'Spotify doesn’t know that Client ID.',
  offline: 'Couldn’t reach Spotify.',
  limit: 'Spotify asks Glint to wait a little.',
  refused: 'Spotify refused. The app’s owner needs Premium, and other people must be added to the app.',
  restricted: 'Spotify doesn’t allow that right now. The controls need Premium.',
  device: 'Open Spotify on one of your devices and start a song first.'
};
const listAge = 10 * 60000;
const perPage = 4, coversPerPage = 3;
const longest = 20;
const repeats = ['off', 'context', 'track'];
// What you can leaf through below the song, and what a search finds.
const own = { queue: 'Up next', recent: 'Recent', playlists: 'Playlists' };
const kinds = { songs: 'Songs', albums: 'Albums', artists: 'Artists', playlists: 'Playlists', podcasts: 'Podcasts' };
const minute = 60000;
const naps = [15, 30, 45, 60];
const sleepKey = 'glint-sleep';
// Episodes jump a little instead of going to the next one, as Spotify asks.
const leap = 15;
const arrows = {
  back: 'M19 5v14L8 12zM5 5v14', next: 'M5 5v14l11-7zM19 5v14',
  rewind: 'M5 4v5h5M5.5 9A8 8 0 1 1 4 14', forward: 'M19 4v5h-5M18.5 9A8 8 0 1 0 20 14'
};
const marks = { add: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17M12 8v8M8 12h8', added: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17M8 12.3l2.8 2.7l5.4-5.8' };
const clock = seconds => Number.isFinite(seconds)
  ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '0:00';

export class Player {
  audio = new Audio();
  tracks = [];
  index = 0;
  source = null;
  shown = false;
  glanced = false;  // A key shows whether it plays.
  nextPoll = 0;
  acting = 0;
  commands = 0;
  volumeSet = 0;
  playlists = null;
  tab = 'playlists';
  fetched = {};  // What is up next, and what you heard lately.
  queued = 0;
  found = null;  // What a search gave. It takes the place of your own lists.
  liked = null;  // Whether the song is among your Liked Songs, once Spotify has said so.
  sought = 0;
  sleepAt = Number(localStorage.getItem(sleepKey)) || null;
  listed = 0;
  files = { shuffle: false, repeat: 'off', order: [] };

  // onStart runs before any music, so nothing else makes a sound over it.
  constructor(root, dialog, stage, { app, server, devices, onStart, onNote, onTell }) {
    const find = name => root.querySelector(`[data-player=${name}]`);
    Object.assign(this, {
      root, dialog, devices, onStart, onNote, onTell, form: dialog.querySelector('form'), spotify: new Spotify(app, server),
      title: find('title'), link: find('link'), seek: find('seek'), time: find('time'),
      toggle: find('toggle'), nextKey: find('next'), backKey: find('back'),
      artist: find('artist'), cover: find('cover'), likeKey: find('like'), sleepKey: find('sleep'),
      device: find('device'), volume: find('volume'), shuffleKey: find('shuffle'), repeatKey: find('repeat'),
      now: root.querySelector('#now'), sound: root.querySelector('#sound'), levels: root.querySelector('.levels'),
      shelf: root.querySelector('.shelf'), find: root.querySelector('.find')
    });
    const input = this.find.querySelector('input');
    this.find.onsubmit = e => {
      e.preventDefault();
      input.blur();  // Puts a phone's keyboard away.
      const text = input.value.trim();
      if (text) this.search(text);
      else this.clear();
    };
    input.onkeydown = e => { if (e.key === 'Escape') input.blur(); };
    this.find.querySelector('button').onclick = () => this.clear();
    const files = find('files');
    find('choose').onclick = () => files.click();
    find('connect').onclick = find('change').onclick = () => this.setup();
    files.onchange = () => {
      if (files.files.length) this.load([...files.files]);
      files.value = '';
    };
    this.toggle.onclick = () => this.playing ? this.pause() : this.play();
    this.nextKey.onclick = () => this.episode ? this.seekTo(this.position + leap) : this.skip(1);
    this.backKey.onclick = () => this.episode ? this.seekTo(this.position - leap) : this.back();
    this.likeKey.onclick = () => this.like();
    this.sleepKey.onclick = () => this.nap();
    this.device.onclick = find('where').onclick = () => this.where();
    this.cover.onerror = () => this.cover.parentElement.hidden = true;
    this.shuffleKey.onclick = () => this.shuffle();
    this.repeatKey.onclick = () => this.repeat();
    this.volume.oninput = () => this.setVolume(Number(this.volume.value));
    // Only the knob takes hold of the pointer, so a swipe can start on a line. A tap there jumps.
    // Chrome now and then sends no click for a tap right after a swipe, so listen for the finger
    // lifting instead. A swipe belongs to the visor by then and never arrives here.
    for (const [line, knob] of [[this.seek, 30], [this.volume, 44]]) line.parentElement.onpointerup = e => {
      if (e.target === line || line.disabled || !e.isPrimary || e.button !== 0) return;
      const { left, right, width, top, bottom } = line.getBoundingClientRect();
      if (e.clientY < top || e.clientY > bottom || e.clientX < left || e.clientX > right) return;
      line.value = (e.clientX - left - knob / 2) / (width - knob);
      line.oninput();
    };
    this.seek.oninput = () => {
      if (this.source === 'spotify') return this.seekTo(this.seek.value * this.track.duration);
      if (this.audio.duration) this.audio.currentTime = this.seek.value * this.audio.duration;
      this.progress();
    };
    this.audio.ontimeupdate = this.audio.ondurationchange = () => this.progress();
    this.audio.onplay = this.audio.onpause = () => this.show();
    this.audio.onended = () => this.ended();
    this.audio.onerror = () => { if (this.source === 'files') this.title.textContent = 'This file can’t be played'; };
    // These also put the controls on the lock screen and on headphone buttons.
    const actions = { play: () => this.play(), pause: () => this.pause(), nexttrack: () => this.skip(1), previoustrack: () => this.back() };
    for (const [name, action] of Object.entries(actions)) navigator.mediaSession?.setActionHandler(name, action);
    this.form.onsubmit = e => this.choose(e, files);
    dialog.querySelector('[data-copy]').onclick = async e => {
      await navigator.clipboard?.writeText(this.spotify.address);
      e.target.textContent = 'Copied';
    };
    // Volume above the song, and playlists or files below it.
    this.pager = new Pager(stage, {
      axis: 'y', screen: this.shelf, size: () => this.shelf.clientHeight, pages: [this.now], dots: [document.createElement('i')],
      enabled: () => this.shown
    });
    if (this.spotify.connected) this.source = 'spotify';
    this.arrange();
    setInterval(() => { this.doze(); this.tick(); }, 500);
    this.show();
  }

  get playing() { return this.source === 'spotify' ? Boolean(this.track?.playing) : !this.audio.paused; }

  get episode() { return this.source === 'spotify' && Boolean(this.track?.episode); }

  // Spotify sends the browser back here after the login.
  async returned() {
    try {
      if (await this.spotify.returned()) this.use('spotify');
    } catch (error) {
      this.report(error);
    }
  }

  async setup() {
    const { connected, app, preset, address, canFetch, canList, canLike, canRecall } = this.spotify;
    const steps = this.dialog.querySelector('[data-setup]'), connect = this.form.querySelector('[value=connect]');
    steps.hidden = connected || Boolean(preset) || canFetch;
    this.dialog.querySelector('[data-address]').textContent = address;
    this.dialog.querySelector('[data-copy]').textContent = 'Copy';
    const id = this.form.elements.app;
    id.value = app;
    id.disabled = steps.hidden;
    connect.disabled = canFetch;
    this.partly = connected && !(canList && canLike && canRecall);
    this.dialog.querySelector('[data-more]').hidden = !this.partly;
    connect.textContent = this.partly ? 'Approve in Spotify' : connected ? 'Use Spotify' : 'Connect Spotify';
    this.form.querySelector('[value=disconnect]').hidden = !connected;
    this.dialog.showModal();
    if (!canFetch) return;
    // Cloudflare may know the Client ID. Only if it doesn't do you need the steps.
    const asked = this.asked = {}, found = await this.spotify.fetchApp();
    if (asked !== this.asked) return;  // The dialog was opened again.
    if (found) id.value = found;
    steps.hidden = Boolean(found);
    id.disabled = steps.hidden;
    connect.disabled = false;
  }

  choose(e, files) {
    const action = e.submitter?.value;
    if (action === 'files') files.click();
    else if (action === 'disconnect') {
      this.spotify.disconnect();
      this.forget();
      this.use(this.tracks.length ? 'files' : null);
    } else if (action === 'connect') {
      if (this.spotify.connected && !this.partly) this.use('spotify');
      else this.spotify.connect(this.form.elements.app.value.trim()).catch(error => this.report(error));
    }
  }

  // Nothing from the account stays behind when the login is gone.
  forget() {
    this.track = this.playlists = this.found = this.turn = this.liked = null;
    this.fetched = {};
  }

  use(source) {
    if (source !== 'files') this.audio.pause();
    this.source = source;
    this.found = this.turn = this.shows = null;
    this.nextPoll = this.listed = 0;
    this.arrange();
    this.onNote();
    this.show();
    this.tick();
  }

  async load(files) {
    this.tracks = files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (this.source === 'spotify') await this.hush();
    this.deal();
    this.use('files');
    this.open(this.files.order[0]);
  }

  open(index) {
    this.index = index;
    if (this.url) URL.revokeObjectURL(this.url);
    this.audio.src = this.url = URL.createObjectURL(this.tracks[index]);
    const name = this.tracks[index].name.replace(/\.[^.]+$/, '');
    if (navigator.mediaSession) navigator.mediaSession.metadata = new MediaMetadata({ title: name, artist: 'Glint' });
    this.show();
    this.play();
  }

  play() {
    if (!this.source) return;
    this.onStart();
    if (this.source === 'spotify') this.command('play', { playing: true });
    // A rejected play leaves the button on play, or reports through onerror.
    else this.audio.play().catch(() => this.show());
  }

  pause() {
    if (this.source === 'spotify') this.command('pause', { playing: false });
    else this.audio.pause();
  }

  // Stops everything, for example before Glint starts to talk. Spotify may be playing on another device.
  async hush() {
    this.audio.pause();
    if (!this.spotify.connected) return true;
    let done = true;
    try {
      if ((await this.spotify.now())?.playing) await this.spotify.pause();
    } catch (error) {
      console.warn('Spotify', error.code ?? error);
      done = false;
    }
    this.nextPoll = 0;
    return done;
  }

  // Each press gives you more time, and after the longest one it is off.
  nap() {
    const left = this.sleepAt ? Math.ceil((this.sleepAt - Date.now()) / minute) : 0;
    const minutes = naps.find(each => each > left);
    this.sleep(minutes ? Date.now() + minutes * minute : null);
    this.onTell(minutes ? `The music pauses in ${minutes} minutes` : 'The sleep timer is off');
  }

  sleep(at) {
    this.sleepAt = at;
    if (at) localStorage.setItem(sleepKey, String(at));
    else localStorage.removeItem(sleepKey);
    this.show();
  }

  get sleepLeft() { return this.sleepAt ? Math.max(1, Math.ceil((this.sleepAt - Date.now()) / minute)) : 0; }

  // Pauses the music when the time is up. A page that wakes up long afterwards leaves it alone.
  async doze() {
    const { sleepAt } = this, late = Date.now() - sleepAt;
    if (!sleepAt) return;
    if (late < 0) return this.showSleep();
    if (this.dozing || Date.now() < this.dozeAgain) return;
    this.dozing = true;
    const over = late > 5 * minute || await this.hush();
    this.dozing = false;
    this.dozeAgain = over ? 0 : Date.now() + 15000;
    // You may have asked for more time meanwhile.
    if (over && this.sleepAt === sleepAt) this.sleep(null);
  }

  // Dragging makes many small changes. Only where you end up is sent.
  seekTo(position) {
    const { track } = this;
    if (!track) return;
    this.track = { ...track, position: Math.max(0, Math.min(track.duration - 1, position)), at: Date.now() };
    this.sought = Date.now();
    this.progress();
    clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => {
      if (this.track?.uri === track.uri) this.command('seek', {}, this.position);
    }, 300);
  }

  async like() {
    if (!this.spotify.canLike) return this.setup();
    const { uri, episode } = this.track, on = !this.liked.on;
    this.liked = { uri, on };
    if (await this.command('like', null, uri, on)) {
      const place = episode ? 'Your Episodes' : 'Liked Songs';
      this.onTell(on ? `Added to ${place}` : `Removed from ${place}`);
    } else if (this.liked?.uri === uri) {
      this.liked = { uri, on: !on };
      this.show();
    }
  }

  // Asks once for each song. A file of your own that Spotify plays can't be liked.
  async askLiked() {
    const { uri } = this.track ?? {};
    if (!this.spotify.canLike || !/^spotify:(track|episode):/.test(uri) || this.liked?.uri === uri) return;
    this.liked = { uri };
    try {
      const on = await this.spotify.liked(uri);
      if (this.liked.uri === uri && this.liked.on === undefined) this.liked = { uri, on };
    } catch (error) {
      console.warn('Spotify', error.code ?? error);
    }
    this.show();
  }

  // Your devices with Spotify open, to move the music to one of them.
  async where() {
    const list = this.devices.querySelector('ul'), text = this.devices.querySelector('p'), turn = this.looking = {};
    list.replaceChildren();
    text.textContent = 'Looking for your devices…';
    this.devices.showModal();
    let found = [];
    try {
      found = await this.spotify.devices();
      text.textContent = found.length ? 'The music moves to the one you choose.' : 'Open Spotify on a phone, a computer or a speaker first.';
    } catch (error) {
      text.textContent = problems[error.code] ?? problems.offline;
    }
    if (turn !== this.looking) return;
    list.replaceChildren(...found.map(({ id, name, active }) => {
      const row = document.createElement('li'), button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.setAttribute('aria-pressed', String(active));
      button.onclick = () => {
        this.devices.close();
        if (!active) this.command('move', { device: name }, id);
      };
      row.append(button);
      return row;
    }));
  }

  skip(by) {
    if (this.source === 'spotify') this.command(by > 0 ? 'next' : 'previous');
    else if (this.tracks.length) {
      const { order } = this.files;
      this.open(order[(order.indexOf(this.index) + by + order.length) % order.length]);
    }
  }

  // Like most players, go to the start first and to the previous song on a second press.
  back() {
    if (this.source !== 'spotify' && this.audio.currentTime > 3) this.audio.currentTime = 0;
    else this.skip(-1);
  }

  // The order in which the files play. A shuffle keeps the current one first.
  deal(first) {
    const order = this.tracks.map((_, index) => index);
    if (this.files.shuffle) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (first !== undefined) order.unshift(...order.splice(order.indexOf(first), 1));
    }
    this.files.order = order;
  }

  ended() {
    const { order, repeat } = this.files;
    if (repeat === 'track') this.play();
    else if (repeat === 'context' || order.indexOf(this.index) + 1 < order.length) this.skip(1);
  }

  shuffle() {
    if (this.source === 'spotify') {
      const on = !this.track.shuffle;
      this.command('shuffle', { shuffle: on }, on);
    } else {
      this.files.shuffle = !this.files.shuffle;
      this.deal(this.index);
      this.show();
    }
  }

  repeat() {
    const state = this.source === 'spotify' ? this.track : this.files;
    const mode = repeats[(repeats.indexOf(state.repeat) + 1) % repeats.length];
    if (this.source === 'spotify') this.command('repeat', { repeat: mode }, mode);
    else {
      state.repeat = mode;
      this.show();
    }
  }

  // Dragging makes many small changes. Send Spotify the newest one, a few times a second at most.
  setVolume(level) {
    if (this.source !== 'spotify') {
      this.audio.volume = level;
      this.show();
      return;
    }
    this.track = { ...this.track, volume: level };
    this.volumeSet = Date.now();
    this.show();
    this.volumeTimer ??= setTimeout(() => {
      this.volumeTimer = null;
      if (this.track) this.command('volume', {}, this.track.volume);
    }, 350);
  }

  // Lines up the pages above and below the song.
  arrange() {
    this.root.querySelectorAll('.list').forEach(list => list.remove());
    const lists = this.source === 'spotify' ? this.found ? this.foundPages() : this.ownPages()
      : this.source === 'files' ? this.pagesOf(this.tracks.slice(0, longest).map((file, index) => ({
        name: file.name.replace(/\.[^.]+$/, ''), action: () => { this.open(index); this.home(true); }
      }))) : [];
    this.shelf.append(...lists);
    this.find.hidden = this.source !== 'spotify';
    this.find.querySelector('button').hidden = !this.found;
    this.sound.hidden = !this.source;
    const pages = this.source ? [this.sound, this.now, ...lists] : [this.now];
    const dots = pages.map(() => document.createElement('i'));
    this.levels.replaceChildren(...this.source ? dots : []);
    // A list can arrive while you are already looking at its page, or on the way there.
    if (this.source && this.pager.pages.length > 1) this.pager.swap(pages, dots);
    else this.pager.use(pages, dots, this.source ? 1 : 0);
  }

  ownPages() {
    const { tab } = this, allow = name => [this.listPage('', { name, action: () =>
      this.spotify.connect(this.spotify.app).catch(error => this.report(error)) })];
    if (tab === 'playlists') {
      if (!this.spotify.canList) return allow('Allow playlists');
      if (!this.playlists) return [this.listPage('Finding your playlists…')];
      if (!this.playlists.length) return [this.listPage('No playlists yet')];
      return this.pagesOf(this.playlists.map(list => ({ name: list.name, image: list.image, action: () => this.start(list) })));
    }
    if (tab === 'recent' && !this.spotify.canRecall) return allow('Allow recent songs');
    const songs = this.fetched[tab]?.songs;
    if (!songs) return [this.listPage('One moment…')];
    if (!songs.length) return [this.listPage(tab === 'queue' ? 'Nothing is up next' : 'Nothing played yet')];
    return this.pagesOf(songs.map((song, index) => tab === 'queue' ? { ...song, action: () => this.jump(index + 1) } : this.tile(song)));
  }

  foundPages() {
    if (this.turn) return [this.listPage('Searching…')];
    const items = this.found[this.kind];
    if (!items?.length) return [this.listPage('Nothing found')];
    return this.pagesOf(items.map(item => this.tile(item)));
  }

  // Songs and episodes can also wait in the queue.
  tile(item) {
    if (item.plays) return { ...item, action: () => this.pick(item), queue: () => this.enqueue(item) };
    if (this.kind === 'podcasts' && this.found) return { ...item, action: () => this.browse(item) };
    return { ...item, action: () => this.pick(item, 'whole') };
  }

  // Shows another list, from its first page.
  leaf(tab) {
    if (this.found) this.kind = tab;
    else this.tab = tab;
    // A podcast you had opened closes again.
    if (this.shows) this.found.podcasts = this.shows;
    this.shows = null;
    this.arrange();
    this.top();
    // The tab you pressed was replaced, so the new one takes the focus.
    this.root.querySelector('.list:not([inert]) nav [aria-pressed=true]')?.focus({ preventScroll: true });
    this.tick();
  }

  top() {
    this.pager.use(this.pager.pages, this.pager.dots, this.pager.pages.indexOf(this.now) + 1);
    this.spring();
  }

  spring() { grow(this.root.querySelectorAll('.list:not([inert]) .tile')); }

  // Its newest episodes take the place of the podcasts.
  async browse(show) {
    const { found } = this;
    if (this.opening) return;
    this.opening = true;
    try {
      const episodes = await this.spotify.episodes(show);
      if (this.found === found && this.kind === 'podcasts') {
        this.shows = found.podcasts;
        found.podcasts = episodes;
        this.arrange();
        this.top();
      }
    } catch (error) {
      this.report(error);
    }
    this.opening = false;
  }

  // Asks for what comes next, or what you heard lately, while you look at it and the song has changed.
  async refill() {
    const { tab, track, fetched } = this;
    if (this.found || tab === 'playlists' || track === undefined || Date.now() < this.refillAt) return;
    if (!this.shown || this.pager.page <= this.pager.pages.indexOf(this.now) || tab === 'recent' && !this.spotify.canRecall) return;
    const key = [track?.uri, track?.shuffle, track?.repeat, this.queued].join(), old = fetched[tab];
    if (old?.key === key) return;
    const next = fetched[tab] = { key, songs: old?.songs };
    try {
      next.songs = await (tab === 'queue' ? this.spotify.upcoming() : this.spotify.recent());
    } catch (error) {
      next.songs ??= [];
      next.key = null;
      this.refillAt = Date.now() + minute;
      this.report(error);
    }
    if (fetched !== this.fetched || this.source !== 'spotify' || this.found || this.tab !== tab) return;
    if (JSON.stringify(next.songs) !== JSON.stringify(old?.songs)) this.arrange();
  }

  async search(text) {
    const turn = this.turn = {};
    this.found = {};
    this.shows = null;
    this.kind = 'songs';
    this.query = text;
    this.arrange();
    this.pager.go(this.pager.pages.indexOf(this.now) + 1);
    try {
      const found = await this.spotify.search(text);
      if (turn !== this.turn) return;
      this.found = found;
      this.kind = Object.keys(kinds).find(kind => found[kind].length) ?? 'songs';
      this.onNote();
    } catch (error) {
      if (turn !== this.turn) return;
      this.found = null;
      this.report(error);
    }
    this.turn = null;
    if (this.source !== 'spotify') return;
    this.arrange();
    this.spring();
  }

  clear() {
    this.find.querySelector('input').value = '';
    this.turn = this.found = this.shows = null;
    this.home(true);
    this.arrange();
  }

  pick(what, how = 'song') {
    this.onStart();
    this.home(true);
    this.command(how, null, what);
  }

  // Further down the queue, by skipping what comes before it.
  jump(songs) {
    this.onStart();
    this.home(true);
    this.command('jump', null, songs);
  }

  async enqueue({ uri, name }) {
    if (!await this.command('queue', null, uri)) return;
    this.queued++;
    this.onTell(`Added to the queue: ${name}`);
  }

  pagesOf(items) {
    // Spotify's lists have a cover on each row. File names stand two and two.
    const pages = [], size = this.source === 'spotify' ? coversPerPage : perPage;
    for (let i = 0; i < items.length; i += size)
      pages.push(this.listPage('', ...items.slice(i, i + size)));
    return pages;
  }

  listPage(note, ...items) {
    const page = document.createElement('div'), grid = document.createElement('div');
    const make = (tag, text, action) => {
      const each = document.createElement(tag);
      each.textContent = text;
      if (action) each.onclick = action;
      return each;
    };
    page.className = 'panel list';
    page.setAttribute('role', 'group');
    if (this.source === 'spotify') {
      const all = this.found ? kinds : own, open = this.found ? this.kind : this.tab;
      const heading = document.createElement('nav'), link = this.link.cloneNode(true);
      link.removeAttribute('data-player');
      link.href = this.found ? `https://open.spotify.com/search/${encodeURIComponent(this.query)}`
        : { playlists: 'https://open.spotify.com/collection/playlists' }[open] ?? 'https://open.spotify.com/';
      heading.append(link, ...Object.entries(all).map(([tab, name]) => {
        const button = make('button', name, () => this.leaf(tab));
        button.setAttribute('aria-pressed', String(tab === open));
        return button;
      }));
      page.setAttribute('aria-label', all[open]);
      page.append(heading);
    } else {
      page.setAttribute('aria-label', 'Your files');
      page.append(make('h3', 'Your files'));
    }
    if (note) page.append(make('p', note));
    grid.className = `rows${items[0]?.image !== undefined ? ' covers' : items.length === 1 ? ' single' : ''}`;
    grid.append(...items.map(({ name, detail, image, action, queue }) => {
      const tile = document.createElement('div'), button = make('button', '', action);
      tile.className = 'tile';
      if (image !== undefined) {
        const picture = document.createElement(image ? 'img' : 'i');
        if (image) Object.assign(picture, { src: image, alt: '', draggable: false });
        button.append(picture);
      }
      button.append(make('span', name));
      button.title = [name, detail].filter(Boolean).join(' · ');
      if (detail) button.append(make('small', detail));
      tile.append(button);
      if (queue) {
        const add = make('button', '', queue);
        add.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h9M4 18h7M17.5 12v8M13.5 16h8"/></svg>';
        add.setAttribute('aria-label', add.title = `Add ${name} to the queue`);
        tile.append(add);
      }
      return tile;
    }));
    if (items.length) page.append(grid);
    return page;
  }

  // Back to the song, sliding there if you can see it happen.
  home(slide) {
    const index = this.pager.pages.indexOf(this.now);
    if (slide) this.pager.go(index);
    else this.pager.use(this.pager.pages, this.pager.dots, index);
  }

  start(list) {
    this.onStart();
    this.home(true);
    this.command('start', null, list);
  }

  // For choosing one. Null means that Spotify isn't connected, or doesn't let Glint see them.
  async lists() {
    if (!this.spotify.canList) return null;
    if (this.source !== 'spotify') return this.spotify.playlists().catch(() => []);
    if (!this.playlists) await this.findPlaylists();
    return this.playlists ?? [];
  }

  async findPlaylists() {
    this.listed = Date.now();
    try {
      const playlists = await this.spotify.playlists();
      if (this.source !== 'spotify' || JSON.stringify(playlists) === JSON.stringify(this.playlists)) return;
      this.playlists = playlists;
      this.arrange();
    } catch (error) {
      this.report(error);
      // Try again in a minute.
      this.listed += 60000 - listAge;
    }
  }

  // Show the expected result at once and let the next look at Spotify correct it. Resolves to whether it worked.
  async command(name, expected, ...values) {
    const before = this.track;
    if (this.track && expected) this.track = { ...this.track, position: this.position, at: Date.now(), ...expected };
    this.acting++;
    this.commands++;
    this.show();
    let done = true;
    try {
      await this.spotify[name](...values);
      // Only a problem is over now. A message from another button stays.
      if (this.reported) this.onNote();
      this.reported = false;
    } catch (error) {
      done = false;
      if (expected) this.track = before;
      this.report(error);
    }
    this.acting--;
    // Spotify needs a moment before it reports the change.
    this.nextPoll = Date.now() + 500;
    return done;
  }

  get position() {
    const { position, duration, playing, at } = this.track;
    return Math.min(duration, position + (playing ? (Date.now() - at) / 1000 : 0));
  }

  // Look at Spotify only while the widget is in view, because the number of requests is limited.
  tick() {
    if (this.source !== 'spotify' || !(this.shown || this.glanced) || document.hidden) return;
    this.progress();
    if (this.shown && this.spotify.canList && Date.now() - this.listed > listAge) this.findPlaylists();
    this.refill();
    if (Date.now() < this.nextPoll || this.polling || this.acting) return;
    this.poll();
  }

  async poll() {
    this.polling = true;
    const { commands } = this;
    try {
      const track = await this.spotify.now();
      // A button pressed meanwhile knows better than this answer.
      if (commands !== this.commands) return;
      // Devices report a new volume late, so don't let the knob jump back meanwhile.
      if (track && this.track && Date.now() - this.volumeSet < 3000) track.volume = this.track.volume;
      // The same goes for where you are in the song.
      if (track?.uri === this.track?.uri && Date.now() - this.sought < 3000) track.position = this.position;
      this.track = track && { ...track, at: Date.now() };
      if (this.shown) this.askLiked();
      if (this.failed) this.onNote();
      this.failed = false;
      const left = track?.playing ? (track.duration - track.position) * 1000 + 700 : Infinity;
      this.nextPoll = Date.now() + Math.max(1000, Math.min(track?.playing ? 5000 : 10000, left));
    } catch (error) {
      this.failed = true;
      this.report(error);
      this.nextPoll = Math.max(Date.now() + 15000, this.spotify.blocked);
    } finally {
      this.polling = false;
      this.show();
    }
  }

  // Whether Spotify answers. Resolves to a problem in words, if any.
  async check() {
    try {
      await this.spotify.now();
    } catch (error) {
      if (!this.spotify.connected) this.report(error);
      return problems[error.code] ?? problems.offline;
    }
  }

  report(error) {
    console.warn('Spotify', error.code ?? error);
    if (!this.spotify.connected && this.source === 'spotify') {
      this.forget();
      this.source = this.tracks.length ? 'files' : null;
      this.arrange();
    }
    this.reported = true;
    this.onNote(problems[error.code] ?? problems.offline);
    this.show();
  }

  show() {
    const { source, track } = this, spotify = source === 'spotify';
    this.root.dataset.source = source ?? '';
    if (spotify) this.title.textContent = track?.title ?? 'Nothing playing';
    else if (this.tracks.length) this.title.textContent = this.tracks[this.index].name.replace(/\.[^.]+$/, '');
    this.title.title = this.title.textContent;
    this.link.href = this.cover.parentElement.href = track?.link ?? 'https://open.spotify.com/';
    this.artist.textContent = this.artist.title = !spotify ? '' : track ? track.artist : 'Start a song in Spotify';
    // Spotify's covers are shown as they are.
    const image = spotify && track?.cover || '';
    if ((this.cover.getAttribute('src') ?? '') !== image) {
      this.cover.parentElement.hidden = !image;
      if (image) this.cover.src = image;
      else this.cover.removeAttribute('src');
    }
    const { episode } = this, liked = this.liked?.uri === track?.uri ? this.liked?.on : undefined;
    for (const [key, plain, jump, name, short] of [
      [this.backKey, 'back', 'rewind', 'Previous song', 'Back 15 seconds'], [this.nextKey, 'next', 'forward', 'Next song', 'Forward 15 seconds']
    ]) {
      key.classList.toggle('leap', episode);
      key.querySelector('path').setAttribute('d', arrows[episode ? jump : plain]);
      key.querySelector('b').hidden = !episode;
      key.setAttribute('aria-label', episode ? short : name);
    }
    this.likeKey.disabled = !track || this.spotify.canLike && liked === undefined;
    this.likeKey.setAttribute('aria-pressed', String(Boolean(liked)));
    this.likeKey.setAttribute('aria-label', liked ? 'Remove from Liked Songs' : 'Add to Liked Songs');
    this.likeKey.querySelector('path').setAttribute('d', marks[liked ? 'added' : 'add']);
    this.showSleep();
    this.nextKey.disabled = spotify && !(episode ? track.canSeek : track?.canSkip);
    this.backKey.disabled = spotify && !(episode ? track.canSeek : track?.canBack);
    const state = spotify ? track : this.files;
    this.device.textContent = !spotify ? 'This device' : !track ? 'Nothing playing'
      : track.canVolume ? track.device : `${track.device || 'This device'} sets its own volume`;
    this.device.disabled = !spotify;
    this.volume.disabled = spotify && !track?.canVolume;
    this.volume.value = spotify ? track?.volume ?? 0 : this.audio.volume;
    this.volume.style.setProperty('--done', this.volume.value);
    this.shuffleKey.disabled = spotify && !track?.canShuffle;
    this.shuffleKey.setAttribute('aria-pressed', String(Boolean(state?.shuffle)));
    const repeat = state?.repeat ?? 'off';
    this.repeatKey.disabled = spotify && !track?.canRepeat;
    this.repeatKey.setAttribute('aria-pressed', String(repeat !== 'off'));
    this.repeatKey.setAttribute('aria-label', { off: 'Repeat', context: 'Repeat all', track: 'Repeat one' }[repeat]);
    this.repeatKey.querySelector('b').hidden = repeat !== 'track';
    this.seek.disabled = spotify && !track?.canSeek;
    this.toggle.querySelector('path').setAttribute('d', shapes[this.playing ? 'pause' : 'play']);
    this.toggle.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
    this.progress();
  }

  showSleep() {
    const { sleepLeft } = this, label = sleepLeft ? `Sleep timer, ${sleepLeft} min left` : 'Sleep timer', badge = this.sleepKey.querySelector('b');
    if (this.sleepKey.getAttribute('aria-label') === label) return;
    this.sleepKey.setAttribute('aria-label', label);
    this.sleepKey.setAttribute('aria-pressed', String(sleepLeft > 0));
    badge.hidden = !sleepLeft;
    badge.textContent = sleepLeft;
  }

  progress() {
    const spotify = this.source === 'spotify';
    const at = spotify ? this.track ? this.position : 0 : this.audio.currentTime;
    const duration = spotify ? this.track?.duration : this.audio.duration;
    const done = duration ? at / duration : 0;
    this.seek.value = done;
    this.seek.style.setProperty('--done', done);
    this.seek.setAttribute('aria-valuetext', `${clock(at)} of ${clock(duration)}`);
    const text = spotify && !this.track ? '' : `${clock(at)} / ${clock(duration)}`;
    if (this.time.textContent !== text) this.time.textContent = text;
  }
}
