import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, links, channelIn, length, age, worth } from './wwwroot/youtube.js';

const video = 'dQw4w9WgXcQ', list = 'PLabcdefghijklmnop';

test('finds videos and playlists in the links people copy', () => {
  for (const link of [`https://www.youtube.com/watch?v=${video}`, `youtu.be/${video}?si=abc`, `https://m.youtube.com/shorts/${video}`,
    `https://youtube.com/live/${video}?feature=share`, `https://music.youtube.com/watch?v=${video}&list=RDAMVM${video}`, `https://www.youtube.com/watch?v=${video}&list=WL`])
    assert.deepEqual(parse(link), { video }, link);
  assert.deepEqual(parse(`https://www.youtube.com/playlist?list=${list}`), { list });
  assert.deepEqual(parse(`https://www.youtube.com/watch?v=${video}&list=${list}&t=1h2m3s`), { video, list, start: 3723 });
  assert.deepEqual(parse(`https://youtu.be/${video}?t=90`), { video, start: 90 });
});

test('refuses everything else', () => {
  for (const link of ['', 'vg.no', 'https://www.youtube.com/', 'https://www.youtube.com/@someone', 'https://www.youtube.com/playlist?list=WL',
    `https://youtube.com.evil.example/watch?v=${video}`, `javascript:alert(1)//youtu.be/${video}`, 'https://youtu.be/"><script>'])
    assert.equal(parse(link), null, link);
});

test('a link survives the way back', () => {
  for (const entry of [{ video }, { list }, { video, list, start: 90 }]) assert.deepEqual(parse(links(entry).watch), entry);
  assert.match(links({ video }).embed, /^https:\/\/www\.youtube\.com\/embed\/dQw4w9WgXcQ\?autoplay=1/);
  assert.match(links({ list }).embed, /^https:\/\/www\.youtube\.com\/embed\?.*listType=playlist&list=PL/);
});

test('finds the channel in a link or a name', () => {
  const channel = `UC${'a'.repeat(22)}`;
  for (const text of ['@glint', ' @glint ', 'youtube.com/@glint', 'https://m.youtube.com/@glint/videos?si=x']) assert.deepEqual(channelIn(text), { handle: '@glint' }, text);
  assert.deepEqual(channelIn('https://www.youtube.com/@bl%C3%A5b%C3%A6r'), { handle: '@blåbær' });
  assert.deepEqual(channelIn(`https://www.youtube.com/channel/${channel}/videos`), { channel });
  for (const text of ['', 'glint', '@', 'vg.no/@glint', 'https://youtube.com.evil.example/@glint', 'https://www.youtube.com/channel/x', `https://www.youtube.com/watch?v=${video}`, 'youtube.com/%'])
    assert.equal(channelIn(text), null, text);
});

test('tells how long and how old a video is', () => {
  assert.deepEqual([7, 754, 3725, 36000].map(length), ['0:07', '12:34', '1:02:05', '10:00:00']);
  const now = Date.parse('2026-12-28T12:00:00Z');
  assert.deepEqual(['2026-12-28T11:59:40Z', '2026-12-28T11:15:00Z', '2026-12-28T07:00:00Z', '2026-12-25T07:00:00Z', '2026-12-10T07:00:00Z', '2026-10-01T07:00:00Z', '2009-10-25T06:57:33Z', undefined]
    .map(at => age(at, now)), ['Just now', '45 min ago', '5 h ago', '3 d ago', '2 wk ago', '2 mo ago', '17 yr ago', '']);
});

test('comes back only to the middle of a video', () => {
  assert.deepEqual([[5, 600], [10, 600], [300, 600], [581, 600], [595, 600], [9, 15], [12, 0]].map(([at, of]) => worth(at, of)), [false, true, true, true, false, false, false]);
});
