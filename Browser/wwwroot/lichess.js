// Real games on Lichess, through its Board API. You log in at Lichess, and the login stays in this browser.
// Nothing here touches the page, and nothing here thinks about chess: outside help is forbidden in these games.
const host = 'https://lichess.org', scope = 'board:play', mark = 'lichess.';
const keys = { session: 'glint-lichess', pending: 'glint-lichess-login', game: 'glint-lichess-game' };
const second = 1000;

const kept = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const keep = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const base64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const random = () => base64(crypto.getRandomValues(new Uint8Array(48)));

export class LichessError extends Error {
  constructor(code, detail = '') { super(code); Object.assign(this, { code, detail }); }
}

// Reads a stream of JSON, one object on every line. Empty lines only show that the connection is alive.
export async function lines(body, onLine, onAlive = () => {}) {
  const reader = body.getReader(), decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    onAlive();
    const all = (rest + decoder.decode(value, { stream: true })).split('\n');
    rest = all.pop();
    for (const line of all) if (line.trim()) onLine(JSON.parse(line));
  }
  if (rest.trim()) onLine(JSON.parse(rest));
}

export class Lichess {
  address = location.origin + location.pathname.replace(/index\.html$/, '').replace(/^\/glint\/?$/i, '/glint/');

  constructor({ ask = (...how) => fetch(...how) } = {}) { this.ask = ask; }

  get name() { return kept(keys.session)?.name ?? ''; }
  get connected() { return Boolean(kept(keys.session)); }

  // The game you are in, so that you can come back to it after a reload.
  get game() { return kept(keys.game); }
  set game(id) { if (id) keep(keys.game, id); else localStorage.removeItem(keys.game); }

  async login() {
    const verifier = random(), state = mark + random();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    keep(keys.pending, { verifier, state });
    location.assign(`${host}/oauth?${new URLSearchParams({
      response_type: 'code', client_id: location.host, redirect_uri: this.address, scope, state,
      code_challenge_method: 'S256', code_challenge: base64(new Uint8Array(hash))
    })}`);
  }

  // Whether this visit is Lichess sending you back. Spotify does it in the same way.
  static get returning() { return Boolean(new URLSearchParams(location.search).get('state')?.startsWith(mark)); }

  async finish() {
    const query = new URLSearchParams(location.search), pending = kept(keys.pending);
    history.replaceState(null, '', location.pathname);
    localStorage.removeItem(keys.pending);
    if (query.has('error')) throw new LichessError(query.get('error') === 'access_denied' ? 'denied' : 'login');
    if (!pending || pending.state !== query.get('state') || !query.has('code')) throw new LichessError('login');
    const answer = await this.#send('/api/token', { method: 'POST', body: new URLSearchParams({
      grant_type: 'authorization_code', code: query.get('code'), code_verifier: pending.verifier, redirect_uri: this.address, client_id: location.host
    }) }, null);
    const { access_token: token } = await answer.json();
    const { username } = await (await this.#send('/api/account', {}, token)).json();
    keep(keys.session, { token, name: username });
  }

  async logout() {
    const session = kept(keys.session);
    localStorage.removeItem(keys.session);
    this.game = null;
    // Lichess forgets the login too.
    if (session) await this.#send('/api/token', { method: 'DELETE' }, session.token).catch(() => {});
  }

  async #send(path, options = {}, token = kept(keys.session)?.token) {
    let response;
    try { response = await this.ask(host + path, { ...options, ...token && { headers: { Authorization: `Bearer ${token}` } } }); } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new LichessError('away');
    }
    if (response.ok) return response;
    if (response.status === 401 && token) {
      if (token === kept(keys.session)?.token) localStorage.removeItem(keys.session);
      throw new LichessError('expired');
    }
    const { error } = await response.json().catch(() => ({}));
    throw new LichessError(response.status === 429 ? 'busy' : response.status === 404 ? 'missing' : response.status >= 500 ? 'away' : 'refused', typeof error === 'string' ? error : '');
  }

  post(path, fields) {
    return this.#send(path, { method: 'POST', ...fields && { body: new URLSearchParams(fields) }, signal: AbortSignal.timeout(10 * second) });
  }

  // Follows a stream until you close it, and opens it again if it breaks. onLine gets every object. When the server
  // closes it, over tells whether that was the end.
  follow(path, onLine, { over = () => false, onState = () => {}, silence = 20 * second } = {}) {
    let closed = false, tries = 0, control, heard = 0, wait, wake;
    const open = async () => {
      control = new AbortController();
      const { signal } = control;
      heard = Date.now();
      try {
        const { body } = await this.#send(path, { signal });
        tries = 0;
        onState('on');
        await lines(body, line => { if (!signal.aborted) onLine(line); }, () => heard = Date.now());
      } catch (error) {
        if (closed) return;
        if (!error.code) console.warn('Lichess', error);
        if (['expired', 'missing', 'refused'].includes(error.code)) {
          close();
          return onState(error.code);
        }
        if (error.code === 'busy') tries = Math.max(tries, 6);  // Lichess asks for a minute then.
      }
      if (closed) return;
      if (over()) return close();
      onState('off');
      await new Promise(resolve => {
        wake = resolve;
        wait = setTimeout(resolve, Math.min(60, 2 ** tries++) * second);
      });
      if (!closed) open();
    };
    // A phone that slept has a dead connection that says nothing.
    const watch = setInterval(() => { if (Date.now() - heard > silence) again(); }, 5 * second);
    const again = () => {
      if (Date.now() - heard < 9 * second) return;
      heard = Date.now();
      control.abort();
      wake?.();
    };
    const awake = () => { if (!document.hidden) again(); };
    document.addEventListener('visibilitychange', awake);
    addEventListener('online', awake);
    const close = () => {
      closed = true;
      control.abort();
      clearInterval(watch);
      clearTimeout(wait);
      document.removeEventListener('visibilitychange', awake);
      removeEventListener('online', awake);
    };
    open();
    return close;
  }

  events(onEvent, onState) { return this.follow('/api/stream/event', onEvent, { onState }); }

  // Asks for anyone, or for one player. It lasts as long as the connection, and resolves when Lichess closes that: with
  // what the player answered, or nothing.
  async seek({ minutes, increment, rated, rival }, signal, onMade = () => {}) {
    const fields = rival
      ? { 'clock.limit': 60 * minutes, 'clock.increment': increment, rated, keepAliveStream: true } : { time: minutes, increment, rated };
    const { body } = await this.#send(rival ? `/api/challenge/${encodeURIComponent(rival)}` : '/api/board/seek', { method: 'POST', body: new URLSearchParams(fields), signal });
    let answer;
    await lines(body, line => {
      if (line.done) answer = line.done;
      const id = line.challenge?.id ?? line.id;
      if (id) onMade(id);
    });
    return answer;
  }

  play(id, move) { return this.post(`/api/board/game/${id}/move/${move}`); }
  act(id, what) { return this.post(`/api/board/game/${id}/${what}`); }
  answer(challenge, yes) { return this.post(`/api/challenge/${challenge}/${yes ? 'accept' : 'decline'}`); }
  cancel(challenge) { return this.post(`/api/challenge/${challenge}/cancel`); }
}
