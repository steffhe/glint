// The private links to your calendars. They are never shown, and never logged.
export const linked = (env, name) => name === 'google' ? env.GOOGLE_CALENDAR : name === 'outlook' ? env.OUTLOOK_CALENDAR : undefined;
export const read = link => fetch(link.trim().replace(/^webcal:/i, 'https:'), { headers: { Accept: 'text/calendar' } });

// What a new event must be before it goes to your calendar.
function sound({ title, place = '', allDay, start, end } = {}) {
  const text = [title, place].every(each => typeof each === 'string' && each.length <= 200) && title.trim();
  const shape = allDay === true ? /^\d{4}-\d\d-\d\d$/ : /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
  const times = [start, end].every(each => typeof each === 'string' && shape.test(each)) && Date.parse(start) < Date.parse(end);
  return text && times ? { title, place, allDay: allDay === true, start, end } : null;
}

// Adds an event through your own script at Google, whose address is a secret too. Resolves to a problem in one word, if any.
export async function add(address, event) {
  const wanted = sound(event ?? {});
  if (!wanted) return 'form';
  address = address.trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(address)) {
    console.error('GOOGLE_EVENTS is not the address of a web app');
    return 'script';
  }
  try {
    // Google sends the answer from another address. A script that wants a login answers with a page instead.
    const response = await fetch(address, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(wanted), signal: AbortSignal.timeout(20000)
    });
    if ((await response.json()).saved === true) return;
    console.error('The Google script did not save');
  } catch (error) {
    // The message can hold the address.
    console.error('The Google script failed', error.name);
  }
  return 'unsure';
}
