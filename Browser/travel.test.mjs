// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ahead, departures, ways, weather } from './wwwroot/travel.js';

const stop = { id: 'NSR:StopPlace:58366' };
const call = (line, directionType, frontText, mode = 'bus') => ({
  aimedDepartureTime: '2026-12-28T10:00:00+01:00', expectedDepartureTime: '2026-12-28T10:00:00+01:00', realtime: true, cancellation: false,
  destinationDisplay: { frontText }, serviceJourney: { id: `${line} ${frontText}`, journeyPattern: { directionType }, line: { id: `RUT:Line:${line}`, publicCode: line, transportMode: mode } }
});
function entur(t, calls) {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    asked.push(JSON.parse(body).query);
    return Response.json({ data: { stopPlace: { estimatedCalls: calls } } });
  });
  return asked;
}

test('a direction is one choice, but trains are told apart by where they end', async t => {
  entur(t, [call('31', 'outbound', 'Fornebu'), call('31', 'outbound', 'Snarøya'), call('31', 'inbound', 'Grorud T'), call('4', 'inbound', 'Bergkrystallen'),
    call('L2', 'unknown', 'Ski', 'rail'), call('L2', 'unknown', 'Stabekk', 'rail')]);
  assert.deepEqual((await ways(stop)).map(({ line, to }) => `${line} ${to}`), ['4 Bergkrystallen', '31 Fornebu / Snarøya', '31 Grorud T', 'L2 Ski', 'L2 Stabekk']);
});

test('only the lines and directions you chose come back, from when you can be there', async t => {
  const asked = entur(t, [call('31', 'outbound', 'Snarøya'), call('31', 'inbound', 'Grorud T'), call('L2', 'unknown', 'Ski', 'rail'), call('L2', 'unknown', 'Stabekk', 'rail')]);
  const chosen = [{ id: 'RUT:Line:31', direction: 'outbound', to: 'Fornebu' }, { id: 'RUT:Line:L2', direction: null, to: 'Ski' }];
  assert.deepEqual((await departures(stop, false, { after: 10, chosen })).map(({ to }) => to), ['Snarøya', 'Ski']);
  assert.match(asked[0], /whiteListed: \{ lines: \["RUT:Line:31","RUT:Line:L2"\] \}/);
  const start = Date.parse(/startTime: "([^"]+)"/.exec(asked[0])[1]);
  assert.ok(Math.abs(start - Date.now() - 600000) < 5000);
});

test('without a choice, everything is asked for as before', async t => {
  const asked = entur(t, [call('31', 'outbound', 'Snarøya')]);
  assert.equal((await departures(stop, true)).length, 1);
  assert.doesNotMatch(asked[0], /whiteListed:|startTime/);
  assert.match(asked[0], /whiteListedModes: \[rail\]/);
});

test('the weather hour by hour begins after this hour and stops where single hours do', async t => {
  const now = new Date('2026-12-29T10:20:00Z'), entry = (time, temperature, more) => ({ time, data: { instant: { details: { air_temperature: temperature } }, ...more } });
  const single = (symbol_code, precipitation_amount) => ({ next_1_hours: { summary: { symbol_code }, details: { precipitation_amount } } });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ properties: { timeseries: [
    entry('2026-12-29T10:00:00Z', 5, single('fog', 0)), entry('2026-12-29T11:00:00Z', -.4, single('lightsnowshowers_night', .3)), entry('2026-12-29T12:00:00Z', 2.6, single('clearsky_day', 0)),
    entry('2026-12-29T13:00:00Z', 9, { next_6_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 8 } } })] } }));
  const { hours } = await weather({ lat: 59.91, lon: 10.75 });
  assert.deepEqual(ahead(hours, 12, now).map(({ temperature, rain, parts, text }) => [temperature, rain, parts.join(' '), text]),
    [[0, .3, 'moon cloud snow', 'Snow'], [3, 0, 'sun', 'Clear']]);
  assert.equal(ahead(hours, 1, now).length, 1);
});
