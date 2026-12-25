const OSRM_URL = 'https://router.project-osrm.org';

// Going out and back at motorway speed, a station further than this from the road can't be within 10 min
const CORRIDOR_KM = 10;
const BATCH_SIZE = 300;
const KM_PER_DEGREE = 111.32;

export const MAX_DETOUR_MIN = 10;

const toCoord = ({ lat, lon }) => `${lon.toFixed(5)},${lat.toFixed(5)}`;

async function fetchOsrm(path, signal) {
  const res = await fetch(`${OSRM_URL}${path}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  const data = await res.json().catch(() => null);
  if (data?.code === 'NoRoute') throw new Error('No hay ruta en coche entre esos dos puntos.');
  if (!res.ok || data?.code !== 'Ok') throw new Error('No se pudo calcular la ruta. Inténtalo de nuevo.');
  return data;
}

/**
 * Fetches the fastest route plus its alternatives. A station on an alternative road can add
 * just a few minutes in total even if it is far from the fastest route.
 */
export async function fetchRoute(origin, destination, signal) {
  const data = await fetchOsrm(
    `/route/v1/driving/${toCoord(origin)};${toCoord(destination)}?overview=full&geometries=geojson&alternatives=3`,
    signal
  );
  const paths = data.routes.map(r => r.geometry.coordinates.map(([lon, lat]) => [lat, lon]));
  return {
    origin,
    destination,
    path: paths[0],
    paths,
    minutes: data.routes[0].duration / 60,
    km: data.routes[0].distance / 1000,
  };
}

/** Drops points closer than ~500 m to the previous one: plenty for a 10 km corridor. */
function simplify(path) {
  const kept = [path[0]];
  for (const point of path) {
    const last = kept[kept.length - 1];
    if (Math.abs(point[0] - last[0]) + Math.abs(point[1] - last[1]) > 0.005) kept.push(point);
  }
  kept.push(path[path.length - 1]);
  return kept;
}

function isNearPath(station, path) {
  const kmPerLon = KM_PER_DEGREE * Math.cos((station.lat * Math.PI) / 180);
  for (let i = 1; i < path.length; i++) {
    // Segment endpoints in km, with the station at (0, 0)
    const ax = (path[i - 1][1] - station.lon) * kmPerLon;
    const ay = (path[i - 1][0] - station.lat) * KM_PER_DEGREE;
    const dx = (path[i][1] - station.lon) * kmPerLon - ax;
    const dy = (path[i][0] - station.lat) * KM_PER_DEGREE - ay;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq)) : 0;
    if (Math.hypot(ax + t * dx, ay + t * dy) <= CORRIDOR_KM) return true;
  }
  return false;
}

export function findStationsNearRoute(stations, route) {
  const paths = route.paths.map(simplify);
  return stations.filter(station => paths.some(path => isNearPath(station, path)));
}

/**
 * Real driving detour of each station: (origin → station → destination) − (origin → destination).
 * @returns {Promise<Map<string, {detour: number, fromOrigin: number}>>} Minutes by station id,
 * only for the stations within MAX_DETOUR_MIN
 */
export async function fetchDetours(route, stations, signal) {
  const detours = new Map();

  // One request at a time, as the public OSRM server asks for
  for (let i = 0; i < stations.length; i += BATCH_SIZE) {
    const batch = stations.slice(i, i + BATCH_SIZE);
    const coords = [route.origin, route.destination, ...batch].map(toCoord).join(';');
    const table = `/table/v1/driving/${coords}?annotations=duration&skip_waypoints=true`;

    const toStations = await fetchOsrm(`${table}&sources=0`, signal);
    const toDestination = await fetchOsrm(`${table}&destinations=1`, signal);
    const direct = toStations.durations[0][1];

    batch.forEach((station, j) => {
      const outbound = toStations.durations[0][j + 2];
      const onward = toDestination.durations[j + 2][0];
      if (direct === null || outbound === null || onward === null) return;
      const detour = Math.max(0, (outbound + onward - direct) / 60);
      if (detour <= MAX_DETOUR_MIN) detours.set(station.id, { detour, fromOrigin: outbound / 60 });
    });
  }

  return detours;
}

export function formatDuration(minutes) {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  return total % 60 ? `${Math.floor(total / 60)} h ${total % 60} min` : `${total / 60} h`;
}

export function formatDetour(minutes) {
  return minutes < 1 ? '< 1 min de desvío' : `+${Math.round(minutes)} min de desvío`;
}

/** Google Maps directions to the station or, with a route, origin → station → destination. */
export function getDirectionsLink(station, route) {
  const point = ({ lat, lon }) => `${lat},${lon}`;
  if (!route) return `https://www.google.com/maps/dir/?api=1&destination=${point(station)}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${point(route.origin)}&destination=${point(route.destination)}&waypoints=${point(station)}&travelmode=driving`;
}
