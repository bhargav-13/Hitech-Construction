"use client";

import { useRef, useState } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";
import { ApiError, searchPlaces, type PlaceResult } from "@/lib/api";
import { readPlaceQuery } from "@/lib/placeQuery";

/**
 * Search box above the Edit Location map (PLAN-location-search.md). Type an area, road or landmark
 * and press Enter: up to six places come back and picking one moves the map there. Coordinates and
 * full Google Maps links jump straight there without a search. Searching runs on Enter / the button,
 * not on every key — OpenStreetMap's free search doesn't allow type-as-you-go.
 */
export function PlaceSearch({
  near,
  onPick,
}: {
  /** The map's current centre, so nearby places come first. */
  near: () => { lat: number; lng: number } | null;
  onPick: (p: PlaceResult) => void;
}) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [active, setActive] = useState(0);
  const [msg, setMsg] = useState("");
  const asked = useRef(0);

  function pick(p: PlaceResult) {
    setResults(null);
    setMsg("");
    onPick(p);
  }

  async function run() {
    const text = q.trim();
    setMsg("");
    if (!text) return;
    const read = readPlaceQuery(text);
    if (read.kind === "coords") {
      pick({ name: `${read.lat.toFixed(5)}, ${read.lng.toFixed(5)}`, area: "", lat: read.lat, lng: read.lng, south: null, west: null, north: null, east: null, kind: "point" });
      return;
    }
    if (read.kind === "shortLink") {
      setResults(null);
      setMsg("Short maps.app.goo.gl links can't be read here. Open it, then copy the full link from the address bar, or paste the coordinates.");
      return;
    }
    if (text.length < 3) {
      setMsg("Type at least 3 letters to search.");
      return;
    }
    const ticket = ++asked.current;
    setBusy(true);
    try {
      const list = await searchPlaces(text, near() ?? undefined);
      if (ticket !== asked.current) return; // a newer search has started
      setResults(list);
      setActive(0);
      if (list.length === 0) setMsg("No place found. Try a nearby road or landmark, or the city name.");
    } catch (err) {
      if (ticket !== asked.current) return;
      setResults(null);
      setMsg(err instanceof ApiError ? err.message : "Search isn't available right now. Move the map by hand or use Locate me.");
    } finally {
      if (ticket === asked.current) setBusy(false);
    }
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    // Enter must never submit the drawer's form.
    if (e.key === "Enter") {
      e.preventDefault();
      if (results && results.length > 0) pick(results[active]);
      else void run();
    } else if (e.key === "ArrowDown" && results?.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp" && results?.length) {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Escape" && results) {
      e.preventDefault();
      e.stopPropagation(); // close the list, not the drawer
      setResults(null);
    }
  }

  return (
    <div className="relative">
      <div className="flex gap-1.5">
        <div className="relative flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setResults(null); setMsg(""); }}
            onKeyDown={onKey}
            placeholder="Search area, road or landmark — or paste coordinates / a Google Maps link"
            aria-label="Search a place on the map"
            role="combobox"
            aria-expanded={!!results?.length}
            aria-controls="place-search-results"
            className="w-full rounded-lg border border-gray-200 bg-white py-1.5 pl-8 pr-7 text-sm text-gray-700 outline-none transition-colors focus:border-brand-accent"
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => { setQ(""); setResults(null); setMsg(""); }}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-600"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || !q.trim()}
          className="flex items-center gap-1 rounded-lg bg-brand-accent px-3 py-1.5 text-xs font-semibold text-white transition-all hover:opacity-90 active:scale-95 disabled:opacity-50"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} Search
        </button>
      </div>
      {results && results.length > 0 && (
        <ul
          id="place-search-results"
          role="listbox"
          className="absolute left-0 right-0 top-full z-[1100] mt-1 max-h-72 overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
        >
          {results.map((r, i) => (
            <li key={`${r.lat},${r.lng},${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(r)}
                className={`flex w-full items-start gap-2 px-3 py-2 text-left ${i === active ? "bg-cyan-50" : "hover:bg-gray-50"}`}
              >
                <MapPin size={14} className="mt-0.5 shrink-0 text-brand-accent" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-800">{r.name}</span>
                  {r.area && <span className="block truncate text-xs text-gray-500">{r.area}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="mt-1 text-xs text-amber-700">{msg}</p>}
    </div>
  );
}
