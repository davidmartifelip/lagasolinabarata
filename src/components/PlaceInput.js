'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, LocateFixed, MapPin } from 'lucide-react';
import { resolveLocation, searchLocations } from '@/utils/geocode';

const MIN_CHARS = 3;

export default function PlaceInput({ label, placeholder, value, onChange, userLocation }) {
  // null while not editing: the input then shows the chosen place
  const [query, setQuery] = useState(null);
  const [response, setResponse] = useState(null);
  // Chosen suggestion whose coordinates are still being fetched
  const [pending, setPending] = useState(null);
  const [resolveFailed, setResolveFailed] = useState(false);
  const lastChoice = useRef(0);

  const text = query?.trim() ?? '';
  const searchable = text.length >= MIN_CHARS;

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const results = await searchLocations(text, controller.signal);
        if (!controller.signal.aborted) setResponse({ text, results });
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error(err);
        setResponse({ text, results: [], failed: true });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, searchable]);

  const current = searchable && response?.text === text ? response : null;
  const options = [
    ...(userLocation && !searchable ? [{ ...userLocation, label: 'Mi ubicación', isUser: true }] : []),
    ...(current?.results ?? []),
  ];

  const choose = async (place, input) => {
    const choice = ++lastChoice.current;
    setPending(place);
    setResolveFailed(false);
    setQuery(null);
    input?.blur();
    try {
      const location = await resolveLocation(place);
      if (choice === lastChoice.current) onChange(location);
    } catch (err) {
      console.error(err);
      if (choice === lastChoice.current) setResolveFailed(true);
    } finally {
      if (choice === lastChoice.current) setPending(null);
    }
  };

  const isOpen = query !== null && (options.length > 0 || searchable);

  return (
    <div className="relative w-full">
      <input
        type="text"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        value={query ?? pending?.label ?? value?.label ?? ''}
        onFocus={() => {
          setQuery('');
          setResolveFailed(false);
        }}
        onBlur={() => setQuery(null)}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && options.length > 0) choose(options[0], e.currentTarget);
          if (e.key === 'Escape') e.currentTarget.blur();
        }}
        // 16px on mobile: iOS zooms into inputs with a smaller font
        className="w-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-base md:text-sm font-semibold outline-none focus:ring-2 focus:ring-green-500 text-slate-700 dark:text-slate-200 placeholder:text-slate-400 px-3 py-1.5 md:py-2 rounded-xl shadow-sm truncate"
      />

      {resolveFailed && (
        <p className="px-1 pt-1 text-xs font-semibold text-red-600 dark:text-red-400">No se pudo localizar ese sitio. Inténtalo de nuevo.</p>
      )}

      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-1 z-50 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl shadow-2xl overflow-hidden">
          {options.map((place) => (
            <button
              key={place.label}
              type="button"
              // Keeps the focus on the input, whose blur would close the list before the click
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => choose(place, e.currentTarget.closest('.relative').querySelector('input'))}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              {place.isUser
                ? <LocateFixed className="w-3.5 h-3.5 shrink-0 text-blue-500" />
                : <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />}
              <span className="truncate">{place.label}</span>
            </button>
          ))}
          {searchable && options.length === 0 && (
            <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
              {!current ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Buscando...</>
                : current.failed ? 'No se pudo buscar. Inténtalo de nuevo.'
                : 'Sin resultados.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
