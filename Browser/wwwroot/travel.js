// Stops and departures from Entur, and the weather there from MET Norway. Both are open and need no key.
const entur = 'https://api.entur.io/';
const headers = { 'ET-Client-Name': 'glint-companion' };

async function json(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return { data: await response.json(), expires: Date.parse(response.headers.get('Expires')) };
}

export async function findStops(text) {
  const { data } = await json(`${entur}geocoder/v3/autocomplete?${new URLSearchParams({ q: text, layers: 'stopPlace', limit: 5 })}`, { headers });
  return data.features.filter(({ properties }) => /^NSR:StopPlace:\d+$/.test(properties.id)).map(({ properties, geometry }) => ({
    id: properties.id, name: properties.names.default, label: properties.names.display,
    // Two decimals are about a kilometre: enough for the weather.
    lat: Number(geometry.coordinates[1].toFixed(2)), lon: Number(geometry.coordinates[0].toFixed(2))
  }));
}

// Both ways of asking about a stop. The options end up in the question, so only pass on what is known to be safe.
async function calls(stop, trains, options, fields) {
  const query = `{ stopPlace(id: "${stop.id}") { estimatedCalls(timeRange: 86400${trains ? ', whiteListedModes: [rail]' : ''}, ${options}) {
    destinationDisplay { frontText } ${fields} } } }`;
  const { data } = await json(`${entur}journey-planner/v3/graphql`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ query })
  });
  if (!data.data?.stopPlace) throw new Error(data.errors?.[0]?.message ?? 'Unknown stop');
  return data.data.stopPlace.estimatedCalls;
}

export const isLine = id => typeof id === 'string' && /^[\w:.-]{1,100}$/.test(id);

// Entur knows the direction of buses, trams and metro. For trains it only knows where they end.
const direction = ({ journeyPattern }) => ['inbound', 'outbound'].includes(journeyPattern?.directionType) ? journeyPattern.directionType : null;

export const goesThere = (way, call) => way.id === call.lineId && (way.direction ? way.direction === call.direction : way.to === call.to);

// Every line and direction in the next day, as { id, line, mode, direction, to }.
export async function ways(stop, trains) {
  const found = new Map();
  for (const { destinationDisplay, serviceJourney } of await calls(stop, trains, 'numberOfDepartures: 300, numberOfDeparturesPerLineAndDestinationDisplay: 1',
    'serviceJourney { journeyPattern { directionType } line { id publicCode transportMode } }')) {
    const { line } = serviceJourney, way = direction(serviceJourney), to = destinationDisplay?.frontText ?? '', key = `${line.id} ${way ?? to}`, known = found.get(key);
    if (!isLine(line.id)) continue;
    if (!known) found.set(key, { id: line.id, line: line.publicCode ?? '', mode: line.transportMode, direction: way, to });
    // One direction can end in several places.
    else if (!known.to.split(' / ').includes(to)) known.to += ` / ${to}`;
  }
  return [...found.values()].sort((a, b) => a.mode.localeCompare(b.mode) || a.line.localeCompare(b.line, undefined, { numeric: true }) || a.to.localeCompare(b.to));
}

// With chosen ways, only those. after is how many minutes from now to begin, and lines are the ids to ask for.
export async function departures(stop, trains, { after = 0, chosen = [], lines = [...new Set(chosen.map(({ id }) => id))] } = {}) {
  const options = [`numberOfDepartures: ${lines.length ? 60 : 12}`, 'includeCancelledTrips: true',
    ...after ? [`startTime: "${new Date(Date.now() + after * 60000).toISOString()}"`] : [],
    ...lines.length ? [`whiteListed: { lines: ${JSON.stringify(lines)} }`] : []];
  const found = await calls(stop, trains, options.join(', '), `aimedDepartureTime expectedDepartureTime realtime cancellation
    serviceJourney { id journeyPattern { directionType } line { id publicCode transportMode } }`);
  return found.map(call => ({
    // The same departure keeps this name when it is delayed.
    id: `${call.serviceJourney.id} ${call.aimedDepartureTime}`,
    at: new Date(call.expectedDepartureTime), live: call.realtime, cancelled: call.cancellation,
    to: call.destinationDisplay?.frontText ?? '', line: call.serviceJourney.line.publicCode ?? '',
    mode: call.serviceJourney.line.transportMode, lineId: call.serviceJourney.line.id, direction: direction(call.serviceJourney)
  })).filter(call => !chosen.length || chosen.some(way => goesThere(way, call)));
}

export async function weather({ lat, lon }) {
  const { data, expires } = await json(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`);
  const hours = data.properties.timeseries.map(({ time, data }) => ({
    at: new Date(time), temperature: data.instant.details.air_temperature,
    symbol: (data.next_1_hours ?? data.next_6_hours)?.summary.symbol_code,
    // Millimetres in that hour. Some days ahead, MET Norway only knows six hours at a time.
    single: Boolean(data.next_1_hours), rain: data.next_1_hours?.details?.precipitation_amount ?? 0
  }));
  return { hours, expires };
}

// The parts of the picture, of which several can show at once, and what it is called.
function sight(symbol = 'cloudy') {
  const kind = symbol.split('_')[0];
  return {
    parts: [
      /^(clearsky|fair|partlycloudy)|showers/.test(kind) && (symbol.endsWith('_night') ? 'moon' : 'sun'),
      kind !== 'clearsky' && 'cloud',
      /rain|sleet/.test(kind) && 'rain', /snow|sleet/.test(kind) && 'snow', /thunder/.test(kind) && 'thunder'
    ].filter(Boolean),
    text: ({ clearsky: 'Clear', fair: 'Fair', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog' })[kind]
      ?? (/thunder/.test(kind) ? 'Thunder' : /sleet/.test(kind) ? 'Sleet' : /snow/.test(kind) ? 'Snow' : 'Rain')
  };
}

// The hours after the one you are in.
export const ahead = (hours, count, now = new Date()) => hours.filter(({ at, single }) => single && at > now).slice(0, count)
  .map(({ at, temperature, symbol, rain }) => ({ at, temperature: Math.round(temperature) || 0, rain, ...sight(symbol) }));

// The hour you are in, and the highest and lowest temperature until midnight.
export function summary(hours, now = new Date()) {
  const current = hours.findLast(({ at }) => at <= now) ?? hours[0];
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const rest = hours.filter(hour => hour === current || hour.at > now && hour.at <= midnight).map(hour => hour.temperature);
  return {
    temperature: Math.round(current.temperature) || 0, high: Math.round(Math.max(...rest)) || 0, low: Math.round(Math.min(...rest)) || 0,
    ...sight(current.symbol)
  };
}
