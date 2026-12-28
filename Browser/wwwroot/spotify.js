// Controls whatever Spotify is playing on your account, on any of your devices.
// Glint plays no Spotify audio itself. The login stays in this browser.
const login = 'https://accounts.spotify.com/';
const api = 'https://api.spotify.com/v1';
const scope = 'user-read-playback-state user-modify-playback-state playlist-read-private user-library-read user-library-modify user-read-recently-played';
const keys = { app: 'glint-spotify-app', session: 'glint-spotify', pending: 'glint-spotify-login' };

const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const base64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const random = () => base64(crypto.getRandomValues(new Uint8Array(48)));

// The smallest cover that is still sharp.
const cover = images => (images?.findLast(({ width }) => width >= 200) ?? images?.[0])?.url ?? '';

// A song or an episode, the way Glint lists it. What it belongs to plays on after it.
const people = artists => artists?.map(artist => artist.name).join(', ') ?? '';
const entry = ({ name, uri, images, artists, album, show }) => ({
  name, uri, image: cover(album?.images ?? (images?.length ? images : show?.images)),
  detail: people(artists) || show?.name || '', album: album?.uri ?? show?.uri, plays: true
});

export class SpotifyError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export class Spotify {
  // Must match the address registered in Spotify's dashboard, to the letter.
  // An old link with a capital G may still open the site, but only the small one is registered.
  address = location.origin + location.pathname.replace(/index\.html$/, '').replace(/^\/glint\/?$/i, '/glint/');
  blocked = 0;

  constructor(app, server) { Object.assign(this, { preset: app, server }); }

  get app() { return this.preset || read(keys.app) || ''; }
  get connected() { return Boolean(read(keys.session)); }
  // An older login doesn't include what was added to Glint later.
  can(what) { return Boolean(read(keys.session)?.scope?.split(' ').includes(what)); }
  get canList() { return this.can('playlist-read-private'); }
  get canLike() { return this.can('user-library-read') && this.can('user-library-modify'); }
  get canRecall() { return this.can('user-read-recently-played'); }
  disconnect() { localStorage.removeItem(keys.session); }

  // Whether the voice server may know the Client ID, so that you needn't paste it on this device.
  get canFetch() { return Boolean(!this.connected && !this.preset && this.server && localStorage.getItem('glint-passcode')); }

  // The Client ID kept in Cloudflare, or nothing. Then you can still paste it.
  async fetchApp() {
    const passcode = localStorage.getItem('glint-passcode');
    try {
      const response = await fetch(new URL('spotify', this.server), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }),
        signal: AbortSignal.timeout(5000)
      });
      if (response.ok) return (await response.json()).app;
      if (response.status === 401) localStorage.removeItem('glint-passcode');
    } catch (error) {
      console.warn('Spotify Client ID', error);
    }
  }

  async connect(app) {
    if (!this.preset) write(keys.app, app);
    const verifier = random(), state = random();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    // A phone may finish the login in a new tab, so this can't live in sessionStorage.
    write(keys.pending, { verifier, state });
    location.assign(`${login}authorize?${new URLSearchParams({
      client_id: app, response_type: 'code', redirect_uri: this.address, scope, state,
      code_challenge_method: 'S256', code_challenge: base64(new Uint8Array(hash))
    })}`);
  }

  // Finishes the login when Spotify sends the browser back. Returns false on any other visit.
  async returned() {
    const query = new URLSearchParams(location.search);
    if (!query.has('state') || !(query.has('code') || query.has('error'))) return false;
    history.replaceState(null, '', location.pathname);
    const pending = read(keys.pending);
    localStorage.removeItem(keys.pending);
    if (pending?.state !== query.get('state')) throw new SpotifyError('login');
    if (query.has('error')) throw new SpotifyError(query.get('error') === 'access_denied' ? 'denied' : 'login');
    await this.token({
      grant_type: 'authorization_code', code: query.get('code'),
      redirect_uri: this.address, code_verifier: pending.verifier
    });
    return true;
  }

  async token(fields) {
    const response = await this.send(`${login}api/token`, {
      method: 'POST', body: new URLSearchParams({ client_id: this.app, ...fields })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (body.error === 'invalid_grant') {
        this.disconnect();
        throw new SpotifyError('expired');
      }
      throw new SpotifyError(body.error === 'invalid_client' ? 'app' : 'offline');
    }
    write(keys.session, {
      access: body.access_token,
      refresh: body.refresh_token ?? fields.refresh_token,
      scope: body.scope ?? read(keys.session)?.scope,
      until: Date.now() + (body.expires_in - 60) * 1000
    });
  }

  // Refreshing replaces the old token, so two open tabs must take turns.
  access(stale) {
    return navigator.locks.request(keys.session, async () => {
      const session = read(keys.session);
      if (!session) throw new SpotifyError('expired');
      if (session.access !== stale && Date.now() < session.until) return session.access;
      await this.token({ grant_type: 'refresh_token', refresh_token: session.refresh });
      return read(keys.session).access;
    });
  }

  async send(url, options) {
    try { return await fetch(url, options); } catch { throw new SpotifyError('offline'); }
  }

  async call(method, path, body) {
    if (Date.now() < this.blocked) throw new SpotifyError('limit');
    let access = await this.access();
    const ask = () => this.send(api + path, {
      method, body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${access}`, ...body && { 'Content-Type': 'application/json' } }
    });
    let response = await ask();
    if (response.status === 401) {
      access = await this.access(access);
      response = await ask();
    }
    if (response.ok) return response;
    if (response.status === 429) {
      this.blocked = Date.now() + (Number(response.headers.get('Retry-After')) || 30) * 1000;
      throw new SpotifyError('limit');
    }
    if (response.status === 401) {
      this.disconnect();
      throw new SpotifyError('expired');
    }
    if (response.status === 403) throw new SpotifyError(method === 'GET' ? 'refused' : 'restricted');
    throw new SpotifyError(response.status === 404 ? 'device' : 'offline');
  }

  // What is playing now, or null when Spotify has been quiet for a while.
  async now() {
    const response = await this.call('GET', '/me/player?additional_types=track,episode');
    const state = response.status === 204 ? null : await response.json();
    if (!state?.item) return null;
    const { item } = state, block = state.actions?.disallows ?? {};
    return {
      uri: item.uri,
      title: item.name,
      artist: people(item.artists) || item.show?.name || '',
      episode: item.type === 'episode',
      cover: cover(item.album?.images ?? item.images ?? item.show?.images),
      link: item.external_urls?.spotify ?? 'https://open.spotify.com/',
      playing: state.is_playing,
      position: (state.progress_ms ?? 0) / 1000,
      duration: item.duration_ms / 1000,
      canSkip: !block.skipping_next,
      canBack: !block.skipping_prev,
      canSeek: !block.seeking,
      shuffle: Boolean(state.shuffle_state),
      canShuffle: !block.toggling_shuffle,
      repeat: state.repeat_state ?? 'off',
      canRepeat: !block.toggling_repeat_context,
      device: state.device?.name ?? '',
      volume: (state.device?.volume_percent ?? 0) / 100,
      canVolume: state.device?.supports_volume !== false && state.device?.volume_percent != null
    };
  }

  // Your playlists, as many as Spotify's guidelines let a list show.
  async playlists() {
    const { items } = await (await this.call('GET', '/me/playlists?limit=20')).json();
    return items.filter(Boolean).map(({ name, uri, images, items, tracks }) => ({ name, uri, image: cover(images), count: (items ?? tracks)?.total ?? 0 }));
  }

  // Ten of each kind are the most Spotify gives at once.
  async search(text) {
    const query = new URLSearchParams({ q: text, type: 'track,album,artist,playlist,show', limit: 10 });
    const found = await (await this.call('GET', `/search?${query}`)).json();
    // Spotify leaves holes where something isn't available.
    const all = (kind, detail) => (found[kind]?.items ?? []).filter(each => each && each.is_playable !== false).map(detail);
    return {
      songs: all('tracks', entry),
      albums: all('albums', ({ name, uri, images, artists }) => ({ name, uri, image: cover(images), detail: people(artists) })),
      artists: all('artists', ({ name, uri, images }) => ({ name, uri, image: cover(images) })),
      playlists: all('playlists', ({ name, uri, images, owner }) => ({ name, uri, image: cover(images), detail: owner?.display_name ?? '' })),
      podcasts: all('shows', ({ name, uri, images, id }) => ({ name, uri, image: cover(images), id }))
    };
  }

  // The newest episodes of a podcast.
  async episodes({ id, uri, name, image }) {
    const { items } = await (await this.call('GET', `/shows/${id}/episodes?limit=10`)).json();
    return items.filter(each => each && each.is_playable !== false).map(each => entry({ ...each, show: { uri, name, images: [{ url: image }] } }));
  }

  // What comes after this song. Jumping ahead goes one song at a time, so the list is short.
  async upcoming() {
    const { queue } = await (await this.call('GET', '/me/player/queue')).json();
    return queue.filter(Boolean).slice(0, 8).map(entry);
  }

  // The songs you heard last, each of them once.
  async recent() {
    const { items } = await (await this.call('GET', '/me/player/recently-played?limit=50')).json();
    const songs = new Map(items.filter(each => each?.track).map(({ track }) => [track.uri, entry(track)]));
    return [...songs.values()].slice(0, 20);
  }

  async liked(uri) {
    const [liked] = await (await this.call('GET', `/me/library/contains?${new URLSearchParams({ uris: uri })}`)).json();
    return liked;
  }

  like(uri, on) { return this.call(on ? 'PUT' : 'DELETE', `/me/library?${new URLSearchParams({ uris: uri })}`); }

  async devices() {
    const { devices } = await (await this.call('GET', '/me/player/devices')).json();
    return devices.filter(({ id, is_restricted }) => id && !is_restricted).map(({ id, name, is_active }) => ({ id, name, active: is_active }));
  }

  // The music goes on there, or stays paused.
  move(id) { return this.call('PUT', '/me/player', { device_ids: [id] }); }

  // Without an active device, wake one that has Spotify open.
  async anywhere(action) {
    try { return await action(''); } catch (error) {
      if (error.code !== 'device') throw error;
      const [device] = await this.devices();
      if (!device) throw error;
      return action(device.id);
    }
  }

  play() { return this.anywhere(device => this.call('PUT', `/me/player/play${device && `?device_id=${device}`}`)); }
  pause() { return this.call('PUT', '/me/player/pause'); }
  next() { return this.call('POST', '/me/player/next'); }
  previous() { return this.call('POST', '/me/player/previous'); }
  shuffle(on) { return this.call('PUT', `/me/player/shuffle?state=${on}`); }
  repeat(mode) { return this.call('PUT', `/me/player/repeat?state=${mode}`); }
  volume(level) { return this.call('PUT', `/me/player/volume?volume_percent=${Math.round(level * 100)}`); }

  seek(position) { return this.call('PUT', `/me/player/seek?position_ms=${Math.round(position * 1000)}`); }
  queue(uri) { return this.anywhere(device => this.call('POST', `/me/player/queue?${new URLSearchParams({ uri, ...device && { device_id: device } })}`)); }
  async jump(songs) { for (let i = 0; i < songs; i++) await this.next(); }

  // The rest of the album follows, so the music doesn't stop after one song.
  song({ uri, album }) {
    const what = album ? { context_uri: album, offset: { uri } } : { uris: [uri] };
    return this.anywhere(device => this.call('PUT', `/me/player/play${device && `?device_id=${device}`}`, what));
  }

  // An album, an artist or somebody's playlist, in the order you have chosen.
  whole({ uri }) {
    return this.anywhere(device => this.call('PUT', `/me/player/play${device && `?device_id=${device}`}`, { context_uri: uri }));
  }

  // Shuffle decides what comes next, so the first song needs a random place of its own.
  start({ uri, count }) {
    const offset = count ? { position: Math.floor(Math.random() * count) } : undefined;
    return this.anywhere(async device => {
      const at = device && `device_id=${device}`;
      // On a sleeping device, music must start before shuffle can turn on.
      if (!device) await this.shuffle(true);
      await this.call('PUT', `/me/player/play?${at}`, { context_uri: uri, offset });
      if (device) await this.call('PUT', `/me/player/shuffle?state=true&${at}`);
    });
  }
}
