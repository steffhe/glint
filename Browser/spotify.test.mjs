// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Spotify } from './wwwroot/spotify.js';

test('Spotify gets the registered address however the site was opened', () => {
  const at = (origin, pathname) => {
    globalThis.location = { origin, pathname };
    return new Spotify('', '').address;
  };
  for (const path of ['/glint/', '/Glint/', '/glint', '/glint/index.html'])
    assert.equal(at('https://steffhe.github.io', path), 'https://steffhe.github.io/glint/');
  assert.equal(at('http://127.0.0.1:8028', '/'), 'http://127.0.0.1:8028/');
});

// A logged-in Spotify that answers with what you give it.
function answering(answers) {
  const calls = [], spotify = new Spotify('', '');
  spotify.call = async (method, path) => { calls.push(`${method} ${path}`); return { json: async () => answers }; };
  return { spotify, calls };
}

test('A search survives the holes Spotify leaves', async () => {
  const { spotify } = answering({
    tracks: { items: [null, { name: 'Take On Me', uri: 'spotify:track:1', artists: [{ name: 'a-ha' }], album: { uri: 'spotify:album:1', images: [640, 300, 64].map(width => ({ width, url: `cover-${width}` })) } }, { name: 'Gone', is_playable: false }] },
    playlists: { items: [null, { name: 'Best of', uri: 'spotify:playlist:1', owner: {} }] }
  });
  const found = await spotify.search('a-ha');
  assert.deepEqual(found.songs, [{ name: 'Take On Me', uri: 'spotify:track:1', image: 'cover-300', detail: 'a-ha', album: 'spotify:album:1', plays: true }]);
  assert.deepEqual(found.playlists, [{ name: 'Best of', uri: 'spotify:playlist:1', image: '', detail: '' }]);
  assert.deepEqual([found.albums, found.artists, found.podcasts], [[], [], []]);
});

test('A song you heard twice is listed once, and jumping goes one song at a time', async () => {
  const heard = id => ({ track: { name: `Song ${id}`, uri: `spotify:track:${id}`, artists: [], album: {} } });
  const { spotify, calls } = answering({ items: [heard(1), heard(2), heard(1)] });
  assert.deepEqual((await spotify.recent()).map(({ name }) => name), ['Song 1', 'Song 2']);
  calls.length = 0;
  await spotify.jump(3);
  assert.deepEqual(calls, Array(3).fill('POST /me/player/next'));
});
