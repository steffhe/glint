// Searches the web through Tavily, which has 1,000 free searches a month and needs no card.
const most = 5, longest = 1000, patience = 7000;
const clean = (text, length) => typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, length) : '';

// Tavily only knows countries by name.
const named = country => /^(?!XX|T1)[A-Z]{2}$/.test(country) ? new Intl.DisplayNames('en', { type: 'region' }).of(country).toLowerCase() : undefined;

// Gives null when there is nothing to search for.
export async function web(key, { search, news, recent, local }, country) {
  const query = clean(search, 300);
  if (!query) return null;
  const near = local === true && news !== true && named(country);
  const ask = body => fetch('https://api.tavily.com/search', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body), signal: AbortSignal.timeout(patience),
  });
  const body = {
    query, max_results: most, search_depth: 'basic', topic: news === true ? 'news' : 'general',
    ...['day', 'week', 'month', 'year'].includes(recent) && { time_range: recent },
  };
  let response = await ask(near ? { ...body, country: near } : body);
  // Tavily doesn't know every country. A refused search costs nothing.
  if (near && response.status === 400) response = await ask(body);
  // 432 and 433 mean that the month's searches are used up, and 429 that they come too fast.
  if (!response.ok) throw Object.assign(new Error(`Tavily answered ${response.status}`), { quota: [429, 432, 433].includes(response.status) });
  const { results } = await response.json();
  return {
    results: (Array.isArray(results) ? results : []).filter(({ url }) => /^https?:\/\//.test(url)).slice(0, most).map(({ title, url, content, published_date: published }) =>
      ({ title: clean(title, 200), url, text: clean(content, longest), ...published && { published: clean(published, 40) } })),
  };
}
