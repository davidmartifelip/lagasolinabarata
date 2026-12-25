'use client';

import { useEffect, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Popup, useMap, ZoomControl, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatDetour, getDirectionsLink } from '@/utils/route';

function MapRecenter({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [center, map, zoom]);
  return null;
}

function RouteFitter({ route }) {
  const map = useMap();
  useEffect(() => {
    // Leave room for the sidebar (desktop) or the filters and bottom sheet (mobile)
    const { x: width, y: height } = map.getSize();
    const padding = width >= 768
      ? { paddingTopLeft: [460, 40], paddingBottomRight: [60, 40] }
      : { paddingTopLeft: [30, 240], paddingBottomRight: [30, height * 0.35 + 20] };
    map.fitBounds(route.path, padding);
  }, [route, map]);
  return null;
}

function MapBoundsUpdater({ onBoundsChange }) {
  const map = useMapEvents({
    moveend: () => onBoundsChange(map.getBounds()),
    zoomend: () => onBoundsChange(map.getBounds())
  });

  useEffect(() => {
    if (map) onBoundsChange(map.getBounds());
  }, [map, onBoundsChange]);

  return null;
}

function MapPanner({ selectedStationId, stations }) {
  const map = useMap();
  const stationsRef = useRef(stations);
  
  useEffect(() => {
    stationsRef.current = stations;
  }, [stations]);

  useEffect(() => {
    if (selectedStationId) {
      const selected = stationsRef.current.find(s => s.station.id === selectedStationId);
      if (selected) {
        map.panTo([selected.station.lat, selected.station.lon], { animate: true, duration: 0.5 });
      }
    }
  }, [selectedStationId, map]);
  return null;
}

export default function Map({ center, stations, userLocation, fuelType, onBoundsChange, selectedStationId, onSelectStation, route }) {
  const [mounted, setMounted] = useState(false);
  
  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  const blueIcon = new L.Icon({
    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
  });

  const endpointIcon = (letter) => new L.divIcon({
    className: 'custom-div-icon',
    html: `<div class="w-7 h-7 rounded-full bg-slate-900 text-white border-2 border-white shadow-lg flex items-center justify-center text-xs font-bold">${letter}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  });

  return (
    <MapContainer 
      center={center} 
      zoom={13} 
      scrollWheelZoom={true}
      className="w-full h-full"
      zoomControl={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Rutas: <a href="https://project-osrm.org">OSRM</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ZoomControl position="topright" />
      {route ? <RouteFitter route={route} /> : <MapRecenter center={center} zoom={13} />}
      <MapBoundsUpdater onBoundsChange={onBoundsChange} />
      <MapPanner selectedStationId={selectedStationId} stations={stations} />

      {route && (
        <>
          <Polyline positions={route.path} pathOptions={{ color: '#2563eb', weight: 5, opacity: 0.7 }} />
          <Marker position={[route.origin.lat, route.origin.lon]} icon={endpointIcon('A')} zIndexOffset={5000}>
            <Popup><strong>{route.origin.label}</strong></Popup>
          </Marker>
          <Marker position={[route.destination.lat, route.destination.lon]} icon={endpointIcon('B')} zIndexOffset={5000}>
            <Popup><strong>{route.destination.label}</strong></Popup>
          </Marker>
        </>
      )}

      {userLocation && (
        <Marker position={[userLocation.lat, userLocation.lon]} icon={blueIcon}>
          <Popup><strong>Estás aquí</strong></Popup>
        </Marker>
      )}

      {stations.map((s, index) => {
        const p = s.station;
        const targetPrice = fuelType === '95' ? p.price95 : p.priceGasoilA;
        const formattedPrice = targetPrice ? targetPrice.toFixed(3) : 'N/A';
        
        let isCheapest = index === 0;
        let isSecond = index > 0 && index <= 4;
        let isSelected = p.id === selectedStationId;

        let cssClass = 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold border border-slate-300 dark:border-slate-600 shadow-md rounded-full px-2 py-1 flex items-center justify-center text-xs whitespace-nowrap w-max';
        if (isSelected) cssClass = 'bg-blue-500 text-white font-bold border-2 border-blue-300 shadow-lg shadow-blue-500/50 rounded-full px-3 py-1 flex items-center justify-center text-sm whitespace-nowrap z-[1100] relative w-max';
        else if (isCheapest) cssClass = 'bg-green-500 text-white font-bold border-2 border-green-300 shadow-lg shadow-green-500/50 rounded-full px-3 py-1 flex items-center justify-center text-sm whitespace-nowrap z-[1000] relative w-max';
        else if (isSecond) cssClass = 'bg-yellow-400 text-yellow-900 font-bold border-2 border-yellow-200 shadow-lg shadow-yellow-400/40 rounded-full px-3 py-1 flex items-center justify-center text-xs whitespace-nowrap z-[900] relative w-max';

        const priceIcon = new L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="${cssClass}">${formattedPrice}</div>`,
          iconSize: [0, 0],
          iconAnchor: [14, 14]
        });

        return (
          <Marker 
            key={p.id} 
            position={[p.lat, p.lon]}
            icon={priceIcon}
            zIndexOffset={isSelected ? 30000 : isCheapest ? 20000 : isSecond ? 10000 : 0}
            eventHandlers={{
              click: () => onSelectStation(p.id)
            }}
          >
            <Popup className="rounded-xl overflow-hidden shadow-sm">
              <div className="font-sans min-w-[140px] flex flex-col gap-1 p-0.5">
                <h4 className="font-bold text-sm text-slate-800 dark:text-slate-100 leading-tight">{p.brand || 'Gasolinera'}</h4>
                <div className="font-extrabold text-green-600 text-base mb-1">
                  {formattedPrice !== 'N/A' ? `${formattedPrice} €` : 'N/A'}
                </div>
                {s.detour !== undefined && (
                  <div className="font-bold text-xs text-slate-600 mb-1">{formatDetour(s.detour)}</div>
                )}
                <a 
                  href={getDirectionsLink(p, route)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full text-center bg-blue-600 hover:bg-blue-700 !text-white font-bold py-1.5 px-3 rounded-lg transition-colors text-xs shadow-md"
                  style={{ color: 'white', textDecoration: 'none' }}
                >
                  📍 Cómo llegar
                </a>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
