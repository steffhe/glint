// What Google Search gave an answer: Google's own search suggestions, unchanged, and links to the sources.
const secure = link => /^https:\/\//i.test(link ?? '');

export function results({ suggestions, sources }) {
  const box = document.createElement('div');
  box.className = 'found';
  if (suggestions) {
    // Google sends ready-made HTML with styles of its own. The shadow keeps those away from the rest of the page,
    // and nothing in it may run.
    const holder = document.createElement('div'), page = new DOMParser().parseFromString(suggestions, 'text/html');
    holder.className = 'google';
    for (const each of page.querySelectorAll('script,iframe,object,embed,form,base,meta,link')) each.remove();
    for (const each of page.querySelectorAll('*'))
      for (const { name, value } of [...each.attributes])
        if (/^on/i.test(name) || /href$/i.test(name) && !secure(value) && !value.startsWith('#')) each.removeAttribute(name);
    for (const link of page.querySelectorAll('a')) outward(link);
    holder.attachShadow({ mode: 'open' }).append(...page.head.childNodes, ...page.body.childNodes);
    box.append(holder);
  }
  for (const { uri, title } of sources.filter(({ uri }) => secure(uri)).slice(0, 5)) {
    const link = document.createElement('a');
    link.href = uri;
    link.textContent = title || new URL(uri).hostname;
    outward(link);
    box.append(link);
  }
  return box;
}

// Opens beside Glint, so the conversation goes on.
function outward(link) {
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}
