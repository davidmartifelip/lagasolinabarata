'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { parseStationsData } from '@/utils/parsers';
import { calculateDistance, estimateDrivingTime } from '@/utils/distance';
import { MAX_DETOUR_MIN, fetchDetours, fetchRoute, findStationsNearRoute } from '@/utils/route';

import StationList from '@/components/StationList';

// Dynamically import Map component to avoid SSR issues with Leaflet
const Map = dynamic(() => import('@/components/Map'), { 
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 absolute inset-0 z-0">
      <Loader2 className="w-10 h-10 animate-spin text-green-500 mb-4" />
      <span className="text-slate-500 font-bold">Cargando Mapa...</span>
    </div>
  )
});

const MADRID_CENTER = [40.4168, -3.7038];

export default function Home() {
  const [allStations, setAllStations] = useState([]);
  const [userLocation, setUserLocation] = useState(null);
  const [locationFailed, setLocationFailed] = useState(false);
  const [mapCenter, setMapCenter] = useState(MADRID_CENTER);
  const [mapBounds, setMapBounds] = useState(null);
  const [selectedStationId, setSelectedStationId] = useState(null);
  
  const [fuelType, setFuelType] = useState('95'); // '95' or 'A'
  const [maxTime, setMaxTime] = useState(999); // min
  const [maxPrice, setMaxPrice] = useState(2.1); // EUR limit default

  const [mode, setMode] = useState('near'); // 'near' or 'route'
  const [origin, setOrigin] = useState(null);
  const [destination, setDestination] = useState(null);
  const [maxDetour, setMaxDetour] = useState(MAX_DETOUR_MIN);
  const [trip, setTrip] = useState(null); // { origin, destination, route, detours, error }

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // 1. Fetch Gas Stations Data
  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch('/api/gas-stations');
        if (!res.ok) throw new Error('Error en llamada a API');
        const data = await res.json();
        const parsed = parseStationsData(data);
        setAllStations(parsed);
      } catch (err) {
        console.error(err);
        setError('No se pudieron cargar los datos de gasolineras.');
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  // 2. Request Geolocation
  useEffect(() => {
    // The geolocation timeout doesn't run while the permission prompt is unanswered
    const fallback = setTimeout(() => setLocationFailed(true), 8000);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          setUserLocation({ lat: latitude, lon: longitude });
          setMapCenter([latitude, longitude]);
        },
        (err) => {
          console.warn('Geolocation denied or error:', err);
          setLocationFailed(true);
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    }
    return () => clearTimeout(fallback);
  }, []);

  // 3. Calculate the route and the detour of every station near it
  useEffect(() => {
    if (!origin || !destination || allStations.length === 0) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function calculateTrip() {
      let route = null;
      try {
        route = await fetchRoute(origin, destination, signal);
        if (signal.aborted) return;
        setTrip({ origin, destination, route, detours: null, error: null });

        const detours = await fetchDetours(route, findStationsNearRoute(allStations, route), signal);
        if (signal.aborted) return;
        setTrip({ origin, destination, route, detours, error: null });
      } catch (err) {
        if (signal.aborted) return;
        console.error(err);
        const message = err.message?.startsWith('No ') ? err.message : 'No se pudo calcular la ruta. Inténtalo de nuevo.';
        setTrip({ origin, destination, route, detours: null, error: message });
      }
    }
    calculateTrip();
    return () => controller.abort();
  }, [origin, destination, allStations]);

  // Ignore the previous trip while a new one is being calculated
  const currentTrip = mode === 'route' && trip?.origin === origin && trip?.destination === destination ? trip : null;
  const route = currentTrip?.route ?? null;
  const detours = currentTrip?.detours ?? null;

  let routeStatus = 'ready';
  if (!origin || !destination) routeStatus = 'incomplete';
  else if (currentTrip?.error) routeStatus = 'error';
  else if (!detours) routeStatus = 'loading';

  const handleModeChange = (newMode) => {
    setMode(newMode);
    setSelectedStationId(null);
    if (newMode === 'route' && !origin && userLocation) {
      setOrigin({ label: 'Mi ubicación', ...userLocation });
    }
  };

  // Set Bounds Handler
  const handleBoundsChange = useCallback((bounds) => {
    setMapBounds(bounds);
  }, []);

  // Selection Handler
  const handleSelectStation = useCallback((id) => {
    setSelectedStationId(id);
  }, []);

  // 4. Filter and Sort
  const filteredStations = useMemo(() => {
    if (allStations.length === 0) return [];

    const getPrice = (station) => fuelType === '95' ? station.price95 : station.priceGasoilA;

    if (mode === 'route') {
      if (!detours) return [];
      return allStations
        .filter(s => getPrice(s) > 0 && detours.get(s.id)?.detour <= maxDetour)
        .map(station => {
          const { detour, fromOrigin } = detours.get(station.id);
          return { station, time: fromOrigin, detour };
        })
        .sort((a, b) => {
          if (a.station.id === selectedStationId) return -1;
          if (b.station.id === selectedStationId) return 1;
          return getPrice(a.station) - getPrice(b.station) || a.detour - b.detour;
        });
    }

    let mapped = allStations;
    
    // Bounds filter
    if (mapBounds) {
      const { lat: swLat, lng: swLng } = mapBounds.getSouthWest();
      const { lat: neLat, lng: neLng } = mapBounds.getNorthEast();
      mapped = mapped.filter(s => {
        return s.lat >= swLat && s.lat <= neLat && s.lon >= swLng && s.lon <= neLng;
      });
    }

    // Process variables
    mapped = mapped.map(station => {
      let time = null;
      if (userLocation) {
        const distance = calculateDistance(
          userLocation.lat, userLocation.lon,
          station.lat, station.lon
        );
        time = estimateDrivingTime(distance);
      }
      return { station, time };
    });

    // Filter limits
    const filtered = mapped.filter(item => {
      // 999 represents 'Any Time/Infinite', so don't filter if maxTime >= 999
      if (userLocation && maxTime < 999 && item.time > maxTime) return false;
      const price = getPrice(item.station);
      if (!price || price <= 0 || price > maxPrice) return false;
      return true;
    });

    // Sorting
    filtered.sort((a, b) => {
      // Prioritize selected station
      if (a.station.id === selectedStationId) return -1;
      if (b.station.id === selectedStationId) return 1;

      return getPrice(a.station) - getPrice(b.station);
    });

    return filtered;
  }, [allStations, userLocation, maxTime, maxPrice, fuelType, mapBounds, selectedStationId, mode, detours, maxDetour]);

  return (
    <main className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-slate-50 dark:bg-slate-900 overscroll-none">
      
      <div className="absolute inset-0 z-0">
        <Map 
          center={mapCenter} 
          stations={filteredStations} 
          userLocation={userLocation} 
          fuelType={fuelType}
          onBoundsChange={handleBoundsChange}
          selectedStationId={selectedStationId}
          onSelectStation={handleSelectStation}
          route={route}
        />
      </div>

      {(loading || error || (!userLocation && !locationFailed)) && (
        <div className="absolute inset-0 z-[2000] flex items-center justify-center pointer-events-none bg-black/20 backdrop-blur-sm">
          <div className="glass p-6 rounded-3xl flex flex-col items-center max-w-sm text-center shadow-2xl">
            {loading ? (
              <>
                <Loader2 className="w-10 h-10 animate-spin text-green-600 dark:text-green-400 mb-4" />
                <p className="font-bold text-slate-800 dark:text-slate-200 text-lg">Descargando precios...</p>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">Conectando con el Ministerio de Transición Ecológica.</p>
              </>
            ) : error ? (
              <p className="text-red-600 dark:text-red-400 font-bold">{error}</p>
            ) : !userLocation ? (
              <>
                <div className="text-5xl mb-4">📍</div>
                <p className="font-bold text-slate-800 dark:text-slate-200 text-lg">
                  Esperando ubicación...
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">Por favor, permite el acceso a tu posición en el navegador para encontrar las gasolineras más baratas cerca de ti.</p>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Lists */}
      {!loading && (userLocation || mapBounds) && (
        <StationList 
          stations={filteredStations} 
          fuelType={fuelType} 
          setFuelType={setFuelType}
          maxTime={maxTime}
          setMaxTime={setMaxTime}
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          selectedStationId={selectedStationId}
          onSelectStation={handleSelectStation}
          mode={mode}
          setMode={handleModeChange}
          origin={origin}
          setOrigin={setOrigin}
          destination={destination}
          setDestination={setDestination}
          userLocation={userLocation}
          maxDetour={maxDetour}
          setMaxDetour={setMaxDetour}
          route={route}
          routeStatus={routeStatus}
          routeError={currentTrip?.error}
        />
      )}
    </main>
  );
}
