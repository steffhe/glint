// Looks things up on the web for Glint, through the voice server, and links to the pages with the answer.
const problems = {
  missing: 'Web search is not set up yet. The voice server needs a key from Tavily.',
  quota: 'The free searches are used up for now. They start over on the first of the month.',
  attempts: 'That was too many tries. They can ask again in a minute.',
  search: 'What to search for is missing.'
};

export async function lookUp(server, ask) {
  let answer;
  try {
    const response = await fetch(new URL('search', server), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: localStorage.getItem('glint-passcode'), ...ask })
    });
    answer = await response.json();
    if (response.ok && Array.isArray(answer.results)) return answer;
  } catch (error) { console.warn('Search', error); }
  return { problem: problems[answer?.error] ?? 'The search did not answer.' };
}

// One link for each site.
export function links(results) {
  const box = document.createElement('div'), seen = new Set();
  box.className = 'found';
  for (const { url, title } of results) {
    if (!/^https?:\/\//i.test(url)) continue;
    const site = new URL(url).hostname.replace(/^www\./, '');
    if (seen.has(site)) continue;
    seen.add(site);
    // Opens beside Glint, so the conversation goes on.
    box.append(Object.assign(document.createElement('a'), { href: url, title, textContent: site, target: '_blank', rel: 'noopener noreferrer' }));
  }
  return box;
}
