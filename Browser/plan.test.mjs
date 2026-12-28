// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, links } from './wwwroot/plan.js';

const now = new Date(2026, 11, 28, 14, 40).getTime();  // A Monday, in Oslo.
const query = url => Object.fromEntries(new URL(url).searchParams);

test('an event lasts an hour unless you say otherwise', () => {
  const ask = more => plan({ title: ' Tannlege ', date: '2026-12-31', time: '10:00', ...more }, now).event;
  assert.deepEqual(ask(), { title: 'Tannlege', place: '', allDay: false, start: new Date(2026, 11, 31, 10), end: new Date(2026, 11, 31, 11) });
  assert.deepEqual(ask({ minutes: 45 }).end, new Date(2026, 11, 31, 10, 45));
  assert.deepEqual(ask({ end_time: '12:30' }).end, new Date(2026, 11, 31, 12, 30));
  // Past midnight, and into the next year.
  assert.deepEqual(ask({ time: '22:00', end_time: '01:00' }).end, new Date(2027, 0, 1, 1));
  assert.deepEqual(plan({ title: 'Trening', time: '08:00' }, now).event.start, new Date(2026, 11, 29, 8));
});

test('whole days end when the next begins', () => {
  const { event } = plan({ title: 'Hyttetur', all_day: true, date: '2026-12-31', last_day: '2027-01-02' }, now);
  assert.deepEqual([event.start, event.end], [new Date(2026, 11, 31), new Date(2027, 0, 3)]);
  assert.deepEqual(plan({ title: 'Fri', all_day: true, date: '2026-12-28' }, now).event.end, new Date(2026, 11, 29));
});

test('what is missing or makes no sense is explained', () => {
  const day = { title: 'x', date: '2026-12-31' };
  for (const [ask, problem] of [[{}, /called is missing/], [{ title: 'x', all_day: true }, /day is missing/], [day, /time is missing/],
    [{ ...day, all_day: true, last_day: '2026-12-30' }, /before the first/], [{ title: 'x', all_day: true, date: '2026-02-31' }, /no such day/],
    [{ title: 'x', all_day: true, date: '2026-12-27' }, /has passed/], [{ title: 'x', date: '2026-12-27', time: '10:00' }, /has passed/],
    [{ ...day, time: '10:00', end_time: '10:00' }, /ends when it starts/], [{ ...day, time: '10:00', end_time: 'ti' }, /makes no sense/],
    [{ ...day, time: '10:00', minutes: 3000 }, /day or more/]])
    assert.match(plan(ask, now).problem, problem);
});

test('Google and Outlook get the same event', () => {
  const { event } = plan({ title: 'Kaffe & kake + prat', date: '2026-07-05', time: '16:00', place: 'Grünerløkka' }, new Date(2026, 5, 1).getTime());
  assert.deepEqual(query(links.google(event)), { action: 'TEMPLATE', text: 'Kaffe & kake + prat', dates: '20260705T140000Z/20260705T150000Z', location: 'Grünerløkka' });
  assert.deepEqual(query(links.outlook(event, false)), {
    path: '/calendar/action/compose', rru: 'addevent', startdt: '2026-07-05T14:00:00Z', enddt: '2026-07-05T15:00:00Z', subject: 'Kaffe & kake + prat', location: 'Grünerløkka'
  });
  const { event: trip } = plan({ title: 'Hyttetur', all_day: true, date: '2026-12-31', last_day: '2027-01-02' }, now);
  assert.equal(query(links.google(trip)).dates, '20261231/20270103');
  const days = phone => { const { startdt, enddt, allday } = query(links.outlook(trip, phone)); return [startdt, enddt, allday]; };
  assert.deepEqual(days(false), ['2026-12-31', '2027-01-03', 'true']);
  assert.deepEqual(days(true), ['2026-12-31', '2027-01-02', 'true']);
});
