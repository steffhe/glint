import { Pager } from './pager.js';
import { onHold } from './keypad.js';
import { anchor, grow } from './liquid.js';

const keys = { videos: 'glint-youtube', channels: 'glint-youtube-channels', queue: 'glint-youtube-queue', places: 'glint-youtube-places', known: 'glint-youtube-known' };
const perPage = 4, limit = 40, mostChannels = 30, mostPlaces = 20;
const minute = 60000, day = 24 * 60 * minute;
const keep = 30 * day;  // YouTube lets no one keep what it tells for longer.
const tabs = { fresh: 'New', places: 'Continue', queue: 'Queue', videos: 'Saved' };
const problems = {
  passcode: 'That passcode didn’t work.',
  attempts: 'Too many tries. Wait a minute.',
  setup: 'The voice server needs its passcode.',
  missing: 'Cloudflare has no YouTube key yet.',
  quota: 'No searches left today.',
  youtube: 'YouTube refused. Check the key.',
  server: 'Couldn’t reach YouTube.'
};
const make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

// Finds the video or playlist in a YouTube link. Mixes and Watch Later belong to an account and can't be embedded.
export function parse(text) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, ''), path = url.pathname.split('/').filter(Boolean);
  let video;
  if (host === 'youtu.be') [video] = path;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com')
    video = ['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : url.searchParams.get('v');
  else return null;
  let list = url.searchParams.get('list');
  if (!/^[\w-]{11}$/.test(video)) video = undefined;
  if (!/^(?!RD)[\w-]{12,64}$/.test(list)) list = undefined;
  if (!video && !list) return null;
  // Both t=90 and t=1h2m3s are common.
  const [, h, m, s] = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(url.searchParams.get('t') ?? url.searchParams.get('start') ?? '') ?? [];
  const start = (h ?? 0) * 3600 + (m ?? 0) * 60 + Number(s ?? 0);
  return { ...video && { video }, ...list && { list }, ...start && { start } };
}

// Finds the channel in a link, or in a name such as @glint.
export function channelIn(text) {
  let path = text.trim();
  if (!path.startsWith('@')) {
    let url;
    try { url = new URL(/^https?:\/\//i.test(path) ? path : `https://${path}`); } catch { return null; }
    if (!/^(www\.|m\.)?youtube\.com$/.test(url.hostname)) return null;
    try { path = decodeURIComponent(url.pathname.slice(1)); } catch { return null; }
  }
  const [first, second] = path.split('/');
  if (/^@[^\s?#&]{1,60}$/.test(first)) return { handle: first };
  return first === 'channel' && /^UC[\w-]{22}$/.test(second) ? { channel: second } : null;
}

export function links({ video, list, start }) {
  const embed = new URLSearchParams({ autoplay: 1, playsinline: 1, rel: 0, ...!video && { listType: 'playlist' }, ...list && { list }, ...start && { start } });
  const watch = new URLSearchParams({ ...video && { v: video }, ...list && { list }, ...start && { t: `${start}s` } });
  return {
    embed: `https://www.youtube.com/embed${video ? `/${video}` : ''}?${embed}`,
    watch: `https://www.youtube.com/${video ? 'watch' : 'playlist'}?${watch}`
  };
}

// 754 seconds is 12:34.
export function length(seconds) {
  const two = value => String(value).padStart(2, '0'), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

export function age(published, now = Date.now()) {
  const past = now - Date.parse(published);
  if (!Number.isFinite(past)) return '';
  for (const [size, unit] of [[365 * day, 'yr'], [30 * day, 'mo'], [7 * day, 'wk'], [day, 'd'], [60 * minute, 'h'], [minute, 'min']])
    if (past >= size) return `${Math.floor(past / size)} ${unit} ago`;
  return 'Just now';
}

// Whether a place in a video is worth coming back to.
export const worth = (at, of) => at >= 10 && at < of - Math.max(10, .03 * of);

// YouTube's search answers in HTML, such as &amp; for an ampersand.
const plain = html => new DOMParser().parseFromString(html, 'text/html').body.textContent;
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const list = (key, valid) => { const saved = read(key); return Array.isArray(saved) ? saved.filter(valid) : []; };
const isVideo = id => /^[\w-]{11}$/.test(id), isChannel = id => /^UC[\w-]{22}$/.test(id);
// What stands for a video or a playlist, whichever video in it you had come to.
const keyOf = ({ video, list }) => list ?? video;

// YouTube's own script tells how far a video has come and when it ends. Without it, videos still play.
let script;
const remote = () => script ??= new Promise((resolve, reject) => {
  window.onYouTubeIframeAPIReady = () => resolve(window.YT);
  const tag = make('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  tag.onerror = () => {
    script = null;
    tag.remove();
    reject(new Error('YouTube’s script didn’t load'));
  };
  document.head.append(tag);
});

// New videos from the channels you follow, the ones you haven't finished, your queue and the ones you saved, or
// what a search found. A video opens in a plain screen, because nothing may cover YouTube's player.
export class YouTube {
  playing = null;
  shown = false;
  found = null;  // What a search gave. Until then, one of your own lists shows.
  loading = false;
  freshAt = 0;  // When to ask for new videos again.
  asked = new Set();  // What YouTube has been asked about without an answer.

  constructor(root, { dialog, connectDialog, moreDialog, channelDialog, tv }, stage, { server, enabled, onPlay, onChange, onNote }) {
    Object.assign(this, { root, dialog, connectDialog, moreDialog, channelDialog, tv, server, onPlay, onChange, onNote });
    this.shelf = root.querySelector('.shelf');
    this.levels = root.querySelector('.levels');
    this.nav = root.querySelector('nav');
    const { about, fresh } = read(keys.known) ?? {};
    this.about = about ?? {};  // What YouTube has told about videos, playlists and channels.
    this.fresh = Array.isArray(fresh?.videos) && Array.isArray(fresh.of) ? fresh : { at: 0, of: [], videos: [] };
    this.freshAt = this.fresh.at + 15 * minute;
    this.load();
    this.tab = this.channels.length ? 'fresh' : 'videos';
    this.nav.append(...Object.entries(tabs).map(([tab, name]) => {
      const button = make('button', '', name);
      button.onclick = () => this.leaf(tab);
      return button;
    }));

    const form = dialog.querySelector('form'), { name, url } = form.elements;
    url.oninput = () => url.setCustomValidity('');
    form.onsubmit = e => {
      const action = e.submitter?.value, old = this.videos.find(({ id }) => id === this.editing);
      if (action === 'cancel') return;
      if (action === 'remove') this.videos = this.videos.filter(each => each !== old);
      else {
        const found = parse(url.value.trim()), channel = !found && !old && channelIn(url.value);
        if (channel) {
          this.followLink(channel);
          return;
        }
        if (!found) {
          e.preventDefault();
          url.setCustomValidity(old ? 'Paste a link to a YouTube video or playlist' : 'Paste a link to a YouTube video, playlist or channel');
          url.reportValidity();
          return;
        }
        const entry = { id: old?.id ?? crypto.randomUUID(), ...found, ...name.value.trim() && { name: name.value.trim() } };
        if (old) this.videos[this.videos.indexOf(old)] = entry;
        else this.videos.push(entry);
        this.asked.delete(keyOf(entry));
      }
      this.save('videos');
      this.update();
    };

    const find = this.find = root.querySelector('.find'), input = find.querySelector('input');
    find.hidden = !server;
    find.onsubmit = e => {
      e.preventDefault();
      input.blur();  // Puts a phone's keyboard away.
      const query = input.value.trim();
      if (query) this.search(query);
      else this.show(null);
    };
    input.onkeydown = e => { if (e.key === 'Escape') input.blur(); };
    connectDialog.querySelector('form').onsubmit = e => {
      const { wish } = this, query = input.value.trim();
      if (e.submitter?.value === 'cancel') return;
      localStorage.setItem('glint-passcode', connectDialog.querySelector('input').value);
      localStorage.setItem('glint-youtube-search', 'on');
      this.freshAt = 0;
      if (wish) this.followLink(wish);
      else if (query) this.search(query);
      this.draw();
      this.update();
    };

    const channel = channelDialog.querySelector('input');
    channel.oninput = () => channel.setCustomValidity('');
    channelDialog.querySelector('form').onsubmit = async e => {
      if (e.submitter?.value === 'cancel') return;
      e.preventDefault();
      const found = channelIn(channel.value);
      if (!found) {
        channel.setCustomValidity('Paste a link to a channel, or its name with @ in front');
        channel.reportValidity();
      } else if (await this.followLink(found)) {
        channel.value = '';
        this.listChannels();
      }
    };

    this.next = tv.querySelector('.next');
    this.next.onclick = () => this.advance();
    tv.querySelector('.shut').onclick = () => this.close();
    this.pager = new Pager(stage, {
      axis: 'y', screen: this.shelf, size: () => this.shelf.clientHeight, enabled: () => enabled() && !this.playing, pages: [make('div')], dots: [make('i')]
    });
    this.draw();
    // Another tab may have changed them.
    addEventListener('storage', e => { if (e.key !== keys.known && Object.values(keys).includes(e.key)) this.refresh(); });
    addEventListener('pagehide', () => this.mark());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.mark();
      // The next video waits until you can see it.
      else if (this.waiting) this.advance();
    });
    setInterval(() => { if (!document.hidden) this.mark(); }, 5000);
    setInterval(() => this.update(), 1000);
  }

  get linked() { return Boolean(this.server && localStorage.getItem('glint-passcode') && localStorage.getItem('glint-youtube-search')); }

  // Whether you are waiting for something that isn't there yet.
  get busy() { return Boolean(this.turn || this.loading && this.tab === 'fresh' && !this.found && !this.entries.length); }

  // What the page lists.
  get entries() {
    if (this.found) return this.found;
    if (this.tab === 'queue') return this.queue.map(video => ({ video }));
    if (this.tab === 'fresh') return this.fresh.videos.filter(id => this.channels.some(({ channel }) => channel === this.about[id]?.channel)).map(video => ({ video }));
    return this[this.tab];
  }

  load() {
    this.videos = list(keys.videos, each => each?.video || each?.list);
    // Older ones have no id, which the devices need to tell them apart.
    if (this.videos.some(({ id, thumb }) => !id || thumb)) {
      this.videos = this.videos.map(({ id = crypto.randomUUID(), video, list, start, name }) => ({ id, video, list, start, ...name && { name } }));
      localStorage.setItem(keys.videos, JSON.stringify(this.videos));
      this.videos = read(keys.videos);
    }
    this.channels = list(keys.channels, each => each?.id && isChannel(each.channel));
    this.queue = list(keys.queue, isVideo);
    this.places = list(keys.places, each => isVideo(each?.video) && each.when > Date.now() - keep);
  }

  // They were changed in another tab or on another device.
  refresh() {
    this.load();
    this.draw();
    this.onChange();
  }

  home() { this.pager.use(this.pager.pages, this.pager.dots, 0); }

  leaf(tab) {
    this.tab = tab;
    this.find.querySelector('input').value = '';
    this.show(null);
    grow(this.shelf.querySelectorAll('.panel:not([inert]) button'));
    this.update();
  }

  save(what) {
    localStorage.setItem(keys[what], JSON.stringify(this[what]));
    this.remember();
    this.draw();
    this.onChange();
  }

  // Keeps what YouTube told about what is in your lists, for as long as it allows.
  remember() {
    const used = new Set([...[...this.videos, ...this.places].flatMap(({ video, list }) => [video, list]), ...this.queue, ...this.channels.map(({ channel }) => channel), ...this.fresh.videos]);
    for (const [id, { at }] of Object.entries(this.about)) if (!(at > Date.now() - keep)) delete this.about[id];
    localStorage.setItem(keys.known, JSON.stringify({ about: Object.fromEntries(Object.entries(this.about).filter(([id]) => used.has(id))), fresh: this.fresh }));
  }

  learn(videos) {
    for (const { video, ...about } of videos) this.about[video] = { ...about, at: Date.now() };
  }

  // Asks the voice server, which keeps the key and wants the passcode. Gives an answer or a problem.
  async ask(what) {
    let problem;
    try {
      const response = await fetch(new URL('videos', this.server), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode: localStorage.getItem('glint-passcode'), ...what })
      });
      const answer = await response.json();
      if (response.ok) return { answer };
      problem = answer.error;
    } catch (error) {
      console.warn('YouTube', error);
      problem = 'server';
    }
    if (problem === 'passcode') localStorage.removeItem('glint-passcode');
    if (problem === 'passcode' || problem === 'missing') localStorage.removeItem('glint-youtube-search');
    return { problem };
  }

  // Asks for new videos and for what is missing or a day old, while you look.
  update() {
    if (!this.shown || document.hidden || this.playing) return;
    if (this.linked && this.channels.length && !this.loading) {
      if (Date.now() >= this.freshAt || this.channels.some(({ channel }) => !this.fresh.of.includes(channel)) && Date.now() >= (this.pause ?? 0)) this.freshen();
    }
    const known = id => {
      const { at, seconds } = this.about[id] ?? {}, whole = this.linked && isVideo(id);
      return this.asked.has(id) || at > Date.now() - (whole ? day : keep) && (!whole || seconds !== undefined);
    };
    const entries = [...this.videos, ...this.places, ...this.queue.map(video => ({ video }))];
    const ids = [...new Set(entries.map(({ video }) => video))].filter(id => id && !known(id)).slice(0, 50);
    if (ids.length && this.linked) this.study(ids);
    else for (const video of ids) this.describe({ video });
    for (const { list } of entries) if (list && !known(list)) this.describe({ list });
  }

  async freshen() {
    this.loading = true;
    const first = !this.entries.length, of = this.channels.map(({ channel }) => channel);
    if (first) this.draw();
    const { answer, problem } = await this.ask({ channels: of });
    this.loading = false;
    this.pause = Date.now() + 2 * minute;
    this.freshAt = Date.now() + (problem ? 2 : 15) * minute;
    this.sorry = problem ? problems[problem] ?? problems.server : '';
    if (answer?.channels) {
      this.learn(answer.videos);
      for (const { channel, name } of answer.channels) this.about[channel] = { name, at: Date.now() };
      this.fresh = { at: Date.now(), of, videos: answer.videos.map(({ video }) => video) };
      this.remember();
      if (this.channelDialog.open) this.listChannels(true);
    }
    if (this.found || this.tab !== 'fresh') return;
    this.draw();
    if (first) grow(this.shelf.querySelectorAll('.panel:not([inert]) button'));
    this.onNote(this.sorry || undefined);
  }

  async study(ids) {
    for (const id of ids) this.asked.add(id);
    const { answer } = await this.ask({ videos: ids });
    if (!answer?.videos) return;
    this.learn(answer.videos);
    for (const { video } of answer.videos) this.asked.delete(video);
    this.remember();
    this.draw();
  }

  // Without a key, the title comes from YouTube's page for links, if it lets the browser ask.
  async describe(entry) {
    const id = keyOf(entry);
    this.asked.add(id);
    try {
      const response = await fetch(`https://www.youtube.com/oembed?${new URLSearchParams({ format: 'json', url: links(entry).watch })}`);
      if (!response.ok) return;
      const { title, author_name: by, thumbnail_url: thumb } = await response.json();
      this.about[id] = { name: String(title ?? '').slice(0, 100), by, ...entry.list && /^https:\/\/i\.ytimg\.com\//.test(thumb) && { thumb }, at: Date.now() };
      this.asked.delete(id);
      this.remember();
      this.draw();
    } catch (error) {
      console.info('YouTube gave no title', error);
    }
  }

  // A search from a conversation, which has the passcode already. Resolves to a problem in words, if any.
  async look(query) {
    this.find.querySelector('input').value = query;
    localStorage.setItem('glint-youtube-search', 'on');
    return this.search(query);
  }

  // It goes on with the channel you wished to follow, or with what you typed in the search bar.
  connect(wish = null) {
    this.wish = wish;
    this.connectDialog.querySelector('input').value = localStorage.getItem('glint-passcode') ?? '';
    this.connectDialog.showModal();
  }

  // Whether you can search, without spending one of the day's searches. Resolves to a problem in words, if any.
  async check() {
    // With a key, it only misses what to search for.
    const { problem } = await this.ask({ search: '' });
    return problem === 'search' ? this.trouble : problems[problem] ?? problems.server;
  }

  async search(query) {
    if (!this.linked) {
      this.connect();
      return;
    }
    const turn = this.turn = {};
    this.show([]);
    const { answer, problem } = await this.ask({ search: query });
    if (turn !== this.turn) return 'Another search came first.';
    if (answer) {
      this.turn = null;
      this.trouble = '';
      const videos = answer.videos.map(video => ({ ...video, name: plain(video.name).slice(0, 100) }));
      this.learn(videos);
      this.show(videos.map(({ video, name }) => ({ video, name })));
      grow(this.shelf.querySelectorAll('.panel:not([inert]) button'));
      this.onNote();
      return;
    }
    this.show(null);
    const words = this.trouble = problems[problem] ?? problems.server;
    this.onNote(words);
    return words;
  }

  show(found) {
    if (!found) this.turn = null;
    this.found = found;
    this.draw();
    this.home();
    this.onChange();
  }

  draw() {
    const { found, tab } = this, tiles = this.entries.map(entry => this.tile(entry));
    const add = (text, action) => {
      const button = make('button', 'add', text);
      button.onclick = action;
      tiles.push(button);
    };
    let words = '';
    if (found) words = this.turn ? 'Searching…' : 'Nothing found';
    else if (tab === 'videos') {
      if (this.videos.length < limit) add(tiles.length ? '+ Add' : 'Paste a link', () => this.edit());
    } else if (tab === 'places') words = 'Nothing to continue';
    else if (tab === 'queue') words = 'Hold a video to queue it';
    else if (!this.channels.length) {
      words = 'New videos from your channels';
      add('Follow a channel', () => this.linked ? this.askChannels() : this.connect());
    } else if (!this.linked && !tiles.length) {
      words = 'New videos from your channels';
      add('Connect YouTube', () => this.connect());
    } else {
      if (!tiles.length) words = this.sorry || (this.loading || !this.fresh.at ? 'Finding new videos…' : 'No new videos');
      add('Channels', () => this.askChannels());
    }
    const lone = words && tiles.length < 2, pages = [];
    for (let i = 0; i === 0 || i < tiles.length; i += perPage) {
      const page = make('div', 'panel videos'), grid = make('div', 'tiles');
      page.setAttribute('role', 'group');
      page.setAttribute('aria-label', found ? 'Videos' : tabs[tab]);
      grid.append(...tiles.slice(i, i + perPage));
      if (lone && !this.entries.length) page.append(make('p', '', words));
      if (tiles.length) page.append(grid);
      pages.push(page);
    }
    // The search bar and the tabs stay put while the videos below them slide.
    this.shelf.replaceChildren(...pages);
    const empty = !found && ![this.videos, this.channels, this.queue, this.places].some(({ length }) => length);
    this.root.classList.toggle('empty', empty);
    this.nav.hidden = empty;
    [...this.nav.children].forEach((button, index) => button.setAttribute('aria-pressed', String(!found && Object.keys(tabs)[index] === tab)));
    const dots = pages.map(() => make('i'));
    this.levels.replaceChildren(...dots);
    this.pager.swap(pages, dots);
  }

  title(entry) { return entry.name || this.about[entry.list]?.name || this.about[entry.video]?.name || (entry.video ? 'YouTube video' : 'Playlist'); }

  // Where you stopped last time.
  place(entry) { return this.places.find(each => keyOf(each) === keyOf(entry)); }

  tile(entry) {
    const name = this.title(entry), place = this.place(entry), video = entry.video ?? place?.video, { by, seconds, published, live } = this.about[video] ?? this.about[entry.list] ?? {};
    const button = make('button'), picture = make('span', 'picture'), thumb = video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : this.about[entry.list]?.thumb;
    if (thumb) {
      const image = make('img');
      Object.assign(image, { src: thumb, alt: '', draggable: false });
      image.onerror = () => image.remove();
      picture.append(image);
    }
    const left = place && Math.max(1, Math.round((place.of - place.at) / 60));
    const facts = [live ? 'Live' : left ? `${left} min left` : seconds ? length(seconds) : '', published && !live ? age(published) : ''].filter(Boolean).join(' · ');
    button.title = [name, by, facts].filter(Boolean).join('\n');
    button.append(picture);
    if (place) {
      // Below the picture, because YouTube's pictures should stay as they are.
      const line = make('i');
      line.style.setProperty('--seen', place.at / place.of);
      button.append(line);
    }
    button.append(make('span', 'name', name));
    if (by || facts) {
      const more = make('small');
      if (by) more.append(make('span', '', by));
      if (facts) more.append(make('span', '', facts));
      button.append(more);
    }
    button.onclick = () => {
      if (this.tab === 'queue' && !this.found) {
        this.queue = this.queue.filter(id => id !== entry.video);
        this.save('queue');
      }
      this.play(entry);
    };
    onHold(button, () => this.more(entry));
    return button;
  }

  // What else you can do with a video.
  more(entry) {
    const { moreDialog, about } = this;
    if (moreDialog.open) return;
    const { channel, by } = about[entry.video] ?? {}, saved = this.videos.find(each => keyOf(each) === keyOf(entry)), queued = this.queue.includes(entry.video), place = this.place(entry);
    const followed = this.channels.find(each => each.channel === channel), choices = [];
    const choose = (text, action) => {
      const button = make('button', '', text);
      button.type = 'button';
      button.onclick = () => { moreDialog.close(); action(); };
      choices.push(button);
    };
    if (entry.video && !entry.list) choose(queued ? 'Take out of the queue' : 'Add to queue', () => {
      if (!queued && this.queue.length >= limit) return this.onNote('Your queue is full');
      this.queue = queued ? this.queue.filter(id => id !== entry.video) : [...this.queue, entry.video];
      this.save('queue');
      this.onNote(queued ? 'Out of the queue' : 'Added to your queue');
    });
    if (place) {
      choose('Start from the beginning', () => { this.forget(entry); this.play(entry); });
      choose('Don’t continue it', () => { this.forget(entry); this.draw(); });
    }
    if (saved) choose('Change or remove', () => this.edit(saved));
    else choose('Save', () => {
      if (this.videos.length >= limit) return this.onNote('Your list is full');
      const { video, list, start } = entry;
      this.videos.push({ id: crypto.randomUUID(), video, list, start });
      this.save('videos');
      this.onNote('Saved to your videos');
    });
    if (isChannel(channel)) choose(`${followed ? 'Unfollow' : 'Follow'} ${by}`, () => {
      if (followed) this.unfollow(channel);
      else this.follow({ channel, name: by });
    });
    moreDialog.querySelector('h2').textContent = this.title(entry);
    moreDialog.querySelector('.stack').replaceChildren(...choices);
    moreDialog.showModal();
  }

  edit(saved) {
    const form = this.dialog.querySelector('form'), { name, url } = form.elements;
    this.editing = saved?.id;
    this.dialog.querySelector('h2').textContent = saved ? 'Change video' : 'Add a video';
    url.parentElement.firstChild.textContent = saved ? 'Link to a video or playlist ' : 'Link to a video, playlist or channel ';
    form.querySelector('[value=remove]').hidden = !saved;
    name.value = saved?.name ?? '';
    name.placeholder = saved ? this.title({ ...saved, name: '' }) : '';
    url.value = saved ? links(saved).watch : '';
    url.setCustomValidity('');
    this.dialog.showModal();
  }

  follow({ channel, name }) {
    if (this.channels.some(each => each.channel === channel)) return true;
    if (this.channels.length >= mostChannels) {
      this.onNote(`You can follow ${mostChannels} channels`);
      return false;
    }
    this.about[channel] ??= { name, at: Date.now() };
    this.channels.push({ id: crypto.randomUUID(), channel });
    this.pause = 0;
    this.save('channels');
    this.onNote(name ? `Following ${name}` : 'Following the channel');
    this.update();
    return true;
  }

  unfollow(channel) {
    this.channels = this.channels.filter(each => each.channel !== channel);
    this.save('channels');
  }

  // Only YouTube knows which channel an @name belongs to. Resolves to whether you follow it now.
  async followLink({ channel, handle }) {
    const say = words => {
      this.onNote(words);
      this.channelDialog.querySelector('p').textContent = words;
    };
    if (!this.linked) {
      this.channelDialog.close();
      this.connect({ channel, handle });
      return false;
    }
    if (channel) return this.follow({ channel });
    const { answer, problem } = await this.ask({ handle });
    const found = answer?.channels?.[0];
    if (found) return this.follow(found);
    say(problem ? problems[problem] ?? problems.server : `YouTube knows no ${handle}`);
    return false;
  }

  askChannels() {
    this.channelDialog.querySelector('input').value = '';
    this.listed = [];
    this.listChannels();
    this.channelDialog.showModal();
  }

  // One you unfollow stays in the list until you close it, so you can change your mind.
  listChannels() {
    const { channelDialog, channels, about } = this;
    this.listed = [...new Set([...this.listed, ...channels.map(({ channel }) => channel)])];
    channelDialog.querySelector('p').textContent = 'You see their newest videos under New. You can also hold a video to follow its channel.';
    channelDialog.querySelector('ul').replaceChildren(...this.listed.map(channel => {
      const row = make('li'), button = make('button', '', 'Unfollow'), name = about[channel]?.name || 'YouTube channel';
      const show = () => {
        const on = this.channels.some(each => each.channel === channel);
        button.textContent = on ? 'Unfollow' : 'Follow';
        button.setAttribute('aria-label', `${button.textContent} ${name}`);
      };
      button.type = 'button';
      button.onclick = () => {
        if (this.channels.some(each => each.channel === channel)) this.unfollow(channel);
        else this.follow({ channel, name });
        show();
      };
      show();
      row.append(make('span', '', name), button);
      return row;
    }));
  }

  play(entry) {
    this.playing = entry;
    this.onPlay();
    const screen = this.tv.querySelector('.tube');
    document.body.classList.add('watching');
    this.tv.hidden = false;
    this.caption();
    anchor(screen, this.tv.getBoundingClientRect());
    // YouTube wants the player in place before it starts.
    const start = () => { if (this.playing === entry && !screen.firstChild) this.open(entry); };
    const growing = screen.getAnimations();
    if (growing.length) Promise.allSettled(growing.map(({ finished }) => finished)).then(start);
    else start();
    this.tv.querySelector('.shut').focus({ preventScroll: true });
  }

  // From where you stopped, with a few seconds to get back into it.
  from(entry) {
    const place = this.place(entry);
    return { ...entry, ...place && { video: place.video, start: Math.max(1, Math.floor(place.at) - 3) } };
  }

  caption() {
    this.tv.querySelector('a').href = links(this.playing).watch;
    this.next.hidden = !this.queue.length;
    this.next.title = this.queue.length ? this.title({ video: this.queue[0] }) : '';
  }

  async open(entry) {
    const frame = make('iframe');
    Object.assign(frame, {
      title: this.title(entry), allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', referrerPolicy: 'strict-origin-when-cross-origin',
      src: `${links(this.from(entry)).embed}&${new URLSearchParams({ enablejsapi: 1, origin: location.origin })}`
    });
    this.tv.querySelector('.tube').replaceChildren(frame);
    try {
      const { Player } = await remote();
      if (!frame.isConnected) return;
      const player = new Player(frame, { events: {
        onReady: () => { if (frame.isConnected) this.player = player; },
        onStateChange: ({ data }) => {
          if (!frame.isConnected) return;
          if (data === 0) this.ended(player);
          else if (data === 2) this.mark();
        }
      } });
    } catch (error) {
      console.info('YouTube won’t tell how far you are', error);
    }
  }

  // Notes how far you are.
  mark() {
    const { playing, player } = this;
    if (!playing || !player) return;
    const at = player.getCurrentTime?.(), of = player.getDuration?.(), video = parse(player.getVideoUrl?.() ?? '')?.video;
    // Right after a change, the player may still tell about the one before.
    if (!video || !playing.list && video !== playing.video || !(at >= 10) || !(of > 0) || this.about[video]?.live) return;
    // At the end of one video in a playlist, the next one is about to begin.
    if (playing.list && !worth(at, of)) return;
    this.places = this.places.filter(each => keyOf(each) !== keyOf(playing));
    if (worth(at, of)) this.places.unshift({ video, ...playing.list && { list: playing.list }, at: Math.floor(at), of: Math.round(of), when: Date.now() });
    this.places.length = Math.min(this.places.length, mostPlaces);
    localStorage.setItem(keys.places, JSON.stringify(this.places));
  }

  forget(entry) {
    this.places = this.places.filter(each => keyOf(each) !== keyOf(entry));
    localStorage.setItem(keys.places, JSON.stringify(this.places));
  }

  ended(player) {
    const { playing } = this;
    // A playlist goes on by itself.
    if (playing.list && player.getPlaylistIndex() < (player.getPlaylist()?.length ?? 0) - 1) return;
    this.forget(playing);
    if (!this.queue.length) return;
    if (document.hidden) this.waiting = true;
    else this.advance();
  }

  // On to the next one in the queue, in the same player.
  advance() {
    this.waiting = false;
    if (!this.playing || !this.queue.length) return;
    this.mark();
    const entry = this.playing = { video: this.queue[0] };
    this.queue = this.queue.slice(1);
    this.save('queue');
    this.caption();
    if (!this.player) {
      this.open(entry);
      return;
    }
    const { video, start } = this.from(entry);
    this.tv.querySelector('iframe').title = this.title(entry);
    this.player.loadVideoById({ videoId: video, startSeconds: start ?? 0 });
  }

  close() {
    if (!this.playing) return;
    this.mark();
    this.player = this.playing = null;
    this.waiting = false;
    this.tv.querySelector('.tube').replaceChildren();
    this.tv.hidden = true;
    document.body.classList.remove('watching');
    this.remember();
    this.draw();
  }
}
