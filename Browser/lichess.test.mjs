import assert from 'node:assert/strict';
import test from 'node:test';

// The little of a browser that it needs.
const store = new Map(), went = [];
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) };
globalThis.location = { origin: 'https://glint.example', host: 'glint.example', pathname: '/Glint/', search: '', assign: url => went.push(new URL(url)) };
globalThis.history = { replaceState: () => location.search = '' };
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
const { Lichess, LichessError, lines } = await import('./wwwroot/lichess.js');

const stream = (...parts) => new ReadableStream({ start(control) { for (const part of parts) control.enqueue(new TextEncoder().encode(part)); control.close(); } });
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
const soon = (check, time = 4000) => new Promise((resolve, reject) => {
  const began = Date.now(), look = () => check() ? resolve() : Date.now() - began > time ? reject(new Error('Too late')) : setTimeout(look, 10);
  look();
});

test('reads objects however the stream is cut', async () => {
  const seen = [];
  let alive = 0;
  await lines(stream('{"a":', '1}\n\n', '\n{"b":"æ"}\n{"c"', ':3}'), each => seen.push(each), () => alive++);
  assert.deepEqual(seen, [{ a: 1 }, { b: 'æ' }, { c: 3 }]);
  assert.equal(alive, 4);
});

test('logs in with a secret that never leaves in the address', async () => {
  const asked = [], lichess = new Lichess({ ask: async (url, options) => {
    asked.push([url, options]);
    return url.endsWith('/api/token') ? json({ access_token: 'lio_x' }) : json({ username: 'Someone' });
  } });
  await lichess.login();
  const query = went.at(-1).searchParams, { verifier } = JSON.parse(store.get('glint-lichess-login'));
  assert.deepEqual([query.get('redirect_uri'), query.get('scope'), query.get('code_challenge_method')], ['https://glint.example/glint/', 'board:play', 'S256']);
  assert.ok(!went.at(-1).href.includes(verifier));
  location.search = `?code=liu_1&state=${query.get('state')}`;
  assert.ok(Lichess.returning);
  await lichess.finish();
  assert.equal(asked[0][1].body.get('code_verifier'), verifier);
  assert.equal(asked[1][1].headers.Authorization, 'Bearer lio_x');
  assert.deepEqual([lichess.name, lichess.connected, location.search], ['Someone', true, '']);
  // Someone else's link can't log you in, and Spotify's way back is not for Lichess.
  location.search = '?code=liu_2&state=lichess.other';
  await assert.rejects(lichess.finish(), /login/);
  location.search = '?code=1&state=abc';
  assert.equal(Lichess.returning, false);
});

test('tells what went wrong, and forgets a login that no longer counts', async () => {
  const fails = (status, body = {}) => new Lichess({ ask: async () => json(body, status) });
  await assert.rejects(fails(400, { error: 'Not your turn' }).play('x', 'e2e4'), error => error instanceof LichessError && error.code === 'refused' && error.detail === 'Not your turn');
  await assert.rejects(fails(429).play('x', 'e2e4'), /busy/);
  await assert.rejects(fails(502).play('x', 'e2e4'), /away/);
  await assert.rejects(new Lichess({ ask: async () => { throw new TypeError(); } }).play('x', 'e2e4'), /away/);
  store.set('glint-lichess', '{"token":"old","name":"Someone"}');
  const lichess = fails(401);
  await assert.rejects(lichess.play('x', 'e2e4'), /expired/);
  assert.equal(lichess.connected, false);
});

test('opens a stream again when it breaks, until it is over', async () => {
  let opened = 0, over = false;
  const seen = [], states = [], lichess = new Lichess({ ask: async () => {
    if (++opened === 2) throw new TypeError();
    return new Response(stream(`{"n":${opened}}\n`));
  } });
  lichess.follow('/x', ({ n }) => { seen.push(n); over = n === 3; }, { over: () => over, onState: state => states.push(state) });
  await soon(() => over);
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.deepEqual([seen, opened, states], [[1, 3], 3, ['on', 'off', 'off', 'on']]);
  // A game that isn't there is not worth another try.
  const gone = [];
  new Lichess({ ask: async () => { opened++; return json({}, 404); } }).follow('/x', () => {}, { onState: state => gone.push(state) });
  await soon(() => gone.length);
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.deepEqual([gone, opened], [['missing'], 4]);
});

test('asks for anyone or for a friend', async () => {
  const asked = [], lichess = new Lichess({ ask: async (url, { body }) => {
    asked.push([new URL(url).pathname, String(body)]);
    return new Response(url.endsWith('seek') ? stream('\n') : stream('{"challenge":{"id":"abc"}}\n', '\n{"done":"declined"}\n'));
  } });
  assert.equal(await lichess.seek({ minutes: 10, increment: 5, rated: false }), undefined);
  let made;
  assert.equal(await lichess.seek({ minutes: 10, increment: 5, rated: true, rival: 'A friend' }, undefined, id => made = id), 'declined');
  assert.equal(made, 'abc');
  assert.deepEqual(asked, [['/api/board/seek', 'time=10&increment=5&rated=false'],
    ['/api/challenge/A%20friend', 'clock.limit=600&clock.increment=5&rated=true&keepAliveStream=true']]);
});
