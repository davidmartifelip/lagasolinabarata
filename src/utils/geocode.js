import { fetchWithTimeout } from './fetchWithTimeout';

// CartoCiudad: official geocoder of the Spanish National Geographic Institute (IGN)
const GEOCODER_URL = 'https://www.cartociudad.es/geocoder/api/geocoder';
const MAX_RESULTS = 6;

const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

async function fetchGeocoder(path, params, signal) {
  const { ok, status, data } = await fetchWithTimeout(
    `${GEOCODER_URL}/${path}?${new URLSearchParams(params)}`, signal, 10000
  );
  if (!ok || !data) throw new Error(`Geocoder error: ${status}`);
  return data;
}

function getLabel(place) {
  if (place.type === 'Municipio') return [...new Set([place.muni, place.province])].join(', ');
  if (place.type === 'poblacion') return [...new Set([place.poblacion, place.muni, place.province])].join(', ');
  return place.address;
}

/** Suggestions for a text. Most come without coordinates: get them with resolveLocation. */
export async function searchLocations(query, signal) {
  const places = await fetchGeocoder('candidates', { q: query, limit: 15 }, signal);

  // Main town of a municipality, or the municipality itself, named like the query
  const isMatchingTown = (place) =>
    (place.type === 'Municipio' || (place.type === 'poblacion' && place.poblacion === place.muni)) &&
    normalize(place.muni).startsWith(normalize(query));

  const labels = new Set();
  return places
    .sort((a, b) => isMatchingTown(b) - isMatchingTown(a))
    .map(place => ({
      id: place.id,
      type: place.type,
      address: place.address,
      label: getLabel(place),
      lat: place.lat || null,
      lon: place.lng || null,
    }))
    // A town and its municipality share the label: keep the first, the town
    .filter(({ label }) => label && !labels.has(label) && labels.add(label))
    .slice(0, MAX_RESULTS);
}

export async function resolveLocation({ id, type, address, label, lat, lon }) {
  if (lat && lon) return { label, lat, lon };
  const place = await fetchGeocoder('find', { q: address, type, id });
  if (!place.lat || !place.lng) throw new Error('Location without coordinates');
  return { label, lat: place.lat, lon: place.lng };
}
