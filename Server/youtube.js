// Looks things up on YouTube with your key: searches, what is known about videos, a channel's address and
// what your channels put out lately. A search counts toward 100 a day. The rest costs a point each time, of 10,000.
const shown = 24, each = 8, atOnce = 50;
export const mostChannels = 30;
const isVideo = id => /^[\w-]{11}$/.test(id), isChannel = id => /^UC[\w-]{22}$/.test(id);
const ids = (list, valid, most) => Array.isArray(list) ? [...new Set(list.filter(id => typeof id === 'string' && valid(id)))].slice(0, most) : [];

class Refused extends Error {
  constructor(status, reason) {
    super(`YouTube answered ${status} ${reason ?? ''}`);
    Object.assign(this, { status, quota: status === 429 || /quota|limit/i.test(reason) });
  }
}

// PT1H2M3S in seconds.
export function seconds(duration) {
  const [, days, hours, minutes, rest] = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration ?? '') ?? [];
  return Number(days ?? 0) * 86400 + Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(rest ?? 0);
}

const tell = ({ id, snippet, contentDetails }) => ({
  video: id, name: snippet.title, channel: snippet.channelId, by: snippet.channelTitle, published: snippet.publishedAt,
  seconds: seconds(contentDetails?.duration), ...snippet.liveBroadcastContent === 'live' && { live: true },
});

export async function youtube(key, { search, videos, channels, handle }, country) {
  const ask = async (what, query) => {
    const response = await fetch(`https://youtube.googleapis.com/youtube/v3/${what}?${new URLSearchParams(query)}`, { headers: { 'x-goog-api-key': key } });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Refused(response.status, answer.error?.errors?.[0]?.reason);
    return answer.items ?? [];
  };
  const details = async (list, more = '') => list.length ? ask('videos', { part: `snippet,contentDetails${more}`, id: list.join(), maxResults: atOnce }) : [];

  const text = typeof search === 'string' ? search.trim().slice(0, 100) : '';
  if (text) {
    // Finds videos that may play outside YouTube, and in your country.
    const found = (await ask('search', {
      part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', maxResults: '12', q: text,
      ...(/^(?!XX)[A-Z]{2}$/.test(country) && { regionCode: country }),
    })).filter(({ id }) => id?.videoId);
    // The search doesn't know how long they are. Without that, it is still a good answer.
    const known = new Map((await details(found.map(({ id }) => id.videoId)).catch(error => console.error(error.message)) ?? []).map(item => [item.id, tell(item)]));
    // The search answers in HTML, and the page turns the name into text.
    return { videos: found.map(({ id, snippet }) => ({ ...known.get(id.videoId), video: id.videoId, name: snippet.title })) };
  }

  const wanted = ids(videos, isVideo, atOnce);
  if (wanted.length) return { videos: (await details(wanted)).map(tell) };

  if (typeof handle === 'string' && /^@[^\s/?#&]{1,60}$/.test(handle)) {
    const [found] = await ask('channels', { part: 'snippet', forHandle: handle });
    return { channels: found ? [{ channel: found.id, name: found.snippet.title }] : [] };
  }

  const followed = ids(channels, isChannel, mostChannels);
  if (!followed.length) return null;
  const known = await ask('channels', { part: 'snippet,contentDetails', id: followed.join(), maxResults: atOnce });
  const lists = await Promise.all(known.map(({ contentDetails }) => contentDetails?.relatedPlaylists?.uploads).filter(Boolean).map(playlistId =>
    ask('playlistItems', { part: 'contentDetails', playlistId, maxResults: each }).catch(error => {
      // A channel without videos has no list.
      if (error.status === 404) return [];
      throw error;
    })));
  const newest = lists.flat().map(({ contentDetails }) => contentDetails).filter(({ videoId }) => isVideo(videoId))
    .sort((a, b) => Date.parse(b.videoPublishedAt) - Date.parse(a.videoPublishedAt) || 0).slice(0, atOnce);
  const playable = (await details(newest.map(({ videoId }) => videoId), ',status'))
    .filter(({ snippet, status }) => status?.embeddable !== false && snippet.liveBroadcastContent !== 'upcoming');
  return {
    videos: playable.map(tell).sort((a, b) => Date.parse(b.published) - Date.parse(a.published)).slice(0, shown),
    channels: known.map(({ id, snippet }) => ({ channel: id, name: snippet.title })),
  };
}
