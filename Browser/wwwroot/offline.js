// Keeps a whole copy of Glint in this browser, so that it also opens without a connection. sw.js opens it then.
// A copy counts only when every file in it is from the same version, so old and new never meet.
const mark = './kept', second = 1000;
const text = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');

// files.json lists every file and its checksum. It is made when the site is built. Returns null without a connection.
export async function listed(ask = fetch) {
  try {
    const response = await ask('./files.json', { cache: 'no-store', signal: AbortSignal.timeout(8 * second) });
    return response.ok ? await response.json() : {};
  } catch { return null; }
}

// Fetches what is new. It can be interrupted at any time and goes on where it was. Returns whether the copy is whole.
export async function keep({ version, files }, { store = caches, ask = fetch } = {}) {
  const name = `glint-${version}`, copy = await store.open(name), others = (await store.keys()).filter(each => each.startsWith('glint-') && each !== name);
  if (!await copy.match(mark)) {
    const old = await Promise.all(others.map(each => store.open(each)));
    const waiting = Object.entries(files);
    const work = async () => {
      for (let next; next = waiting.pop();) {
        const [path, sum] = next, same = response => response?.headers.get('X-Sum') === sum;
        if (same(await copy.match(`./${path}`))) continue;
        // Most files are the same as in the copy before.
        let found = (await Promise.all(old.map(each => each.match(`./${path}`)))).find(same);
        if (!found) {
          const response = await ask(`./${path}`, { cache: 'no-cache' }), bytes = await response.arrayBuffer();
          // The site was updated in the meantime. The next visit gets the new list.
          if (!response.ok || text(await crypto.subtle.digest('SHA-256', bytes)) !== sum) throw new Error(`${path} is from another version`);
          found = new Response(bytes, { headers: { 'Content-Type': response.headers.get('Content-Type') ?? '', 'X-Sum': sum } });
        }
        await copy.put(`./${path}`, found);
      }
    };
    await Promise.all(Array.from({ length: 4 }, work));
    await copy.put(mark, new Response(''));
  }
  await Promise.all(others.map(each => store.delete(each)));
  return true;
}
