'use client';

import PlaceInput from './PlaceInput';

export function ModeToggle({ mode, setMode }) {
  const buttonClass = (active) =>
    `px-2 py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-bold transition-all flex-1 ${active ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow' : 'text-slate-600 dark:text-slate-300'}`;

  return (
    <div className="flex bg-slate-200/50 dark:bg-slate-800/50 p-1 rounded-xl shadow-inner w-full border border-slate-300/30 dark:border-slate-600/30">
      <button type="button" aria-pressed={mode === 'near'} className={buttonClass(mode === 'near')} onClick={() => setMode('near')}>
        En el mapa
      </button>
      <button type="button" aria-pressed={mode === 'route'} className={buttonClass(mode === 'route')} onClick={() => setMode('route')}>
        En mi trayecto
      </button>
    </div>
  );
}

export default function RouteForm({ origin, setOrigin, destination, setDestination, userLocation }) {
  return (
    <div className="flex flex-col gap-2 w-full">
      <PlaceInput label="Origen" placeholder="Origen" value={origin} onChange={setOrigin} userLocation={userLocation} />
      <PlaceInput label="Destino" placeholder="Destino" value={destination} onChange={setDestination} userLocation={userLocation} />
    </div>
  );
}

export function DetourSelect({ maxDetour, setMaxDetour }) {
  return (
    <select
      aria-label="Desvío máximo"
      value={maxDetour}
      onChange={(e) => setMaxDetour(Number(e.target.value))}
      className="bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-[11px] md:text-xs font-bold outline-none cursor-pointer text-slate-700 dark:text-slate-200 px-2 py-1.5 rounded-xl md:rounded-lg shadow-sm h-[32px] shrink-0"
    >
      <option value={2}>Desvío ≤ 2 min</option>
      <option value={5}>Desvío ≤ 5 min</option>
      <option value={10}>Desvío ≤ 10 min</option>
    </select>
  );
}
