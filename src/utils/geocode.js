const PHOTON_URL = 'https://photon.komoot.io/api/';
const CARTOCIUDAD_URL = 'https://www.cartociudad.es/geocoder/api/geocoder/candidates';

const SPAIN_BBOX = '-18.5,27.4,4.6,44'; // Includes the Canary Islands
const MAX_RESULTS = 6;

// Their coordinates are the centre of a huge area, useless as the end of a trip
const TOO_BROAD = ['county', 'state', 'country', 'other'];

const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

async function fetchJson(url, params, signal) {
  const res = await fetch(`${url}?${new URLSearchParams(params)}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (!res.ok) throw new Error(`Geocoder error: ${res.status}`);
  return res.json();
}

// Official Spanish geocoder (IGN): the accurate one for addresses with a street number
async function searchAddresses(query, signal) {
  const data = await fetchJson(CARTOCIUDAD_URL, { q: query, limit: MAX_RESULTS }, signal);
  return data
    .filter(place => place.lat && place.lng)
    .map(place => ({ label: place.address, lat: place.lat, lon: place.lng }));
}

// OpenStreetMap geocoder: towns, streets and points of interest
async function searchPlaces(query, signal) {
  const data = await fetchJson(PHOTON_URL, { q: query, limit: 15, bbox: SPAIN_BBOX, lang: 'default' }, signal);
  const isMatchingCity = ({ properties: p }) =>
    p.osm_value === 'city' && normalize(p.name || '').startsWith(normalize(query));

  return data.features
    .filter(f => !TOO_BROAD.includes(f.properties.type))
    .sort((a, b) => isMatchingCity(b) - isMatchingCity(a))
    .map(({ properties: p, geometry }) => {
      const street = [p.street, p.housenumber].filter(Boolean).join(' ');
      const parts = [p.name || street, p.city, p.state].filter(Boolean);
      const [lon, lat] = geometry.coordinates;
      return { label: [...new Set(parts)].join(', '), lat, lon };
    });
}

export async function searchLocations(query, signal) {
  let results = [];
  if (/\d/.test(query)) {
    results = await searchAddresses(query, signal).catch(err => {
      if (signal.aborted) throw err;
      return [];
    });
  }
  if (results.length === 0) results = await searchPlaces(query, signal);

  const labels = new Set();
  return results
    .filter(({ label }) => label && !labels.has(label) && labels.add(label))
    .slice(0, MAX_RESULTS);
}
