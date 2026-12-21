import { useEffect, useRef, useState } from 'react';
import { discoverWithFilters } from '../lib/tmdb';
import {
  type BrowseState,
  type Preset,
  qualityPresets,
  famePresets,
  eraPresets,
  lengthPresets,
  toDiscoverParams,
} from '../lib/browseState';
import MediaCard from './MediaCard';

const chipBase = 'px-3 py-1.5 rounded-full text-sm border transition-colors whitespace-nowrap';
const chipOn = 'bg-netflix-red border-netflix-red text-white';
const chipOff = 'bg-transparent border-gray-600 text-gray-300 hover:border-gray-300 hover:text-white';

function PresetGroup({
  label,
  presets,
  value,
  onSelect,
}: {
  label: string;
  presets: Preset[];
  value: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
      <span className="text-gray-400 text-xs uppercase tracking-wide sm:w-24 shrink-0">{label}</span>
      <div className="flex gap-2 overflow-x-auto pb-1 -mb-1">
        <button className={`${chipBase} ${value === '' ? chipOn : chipOff}`} onClick={() => onSelect('')}>
          Any
        </button>
        {presets.map((p) => (
          <button
            key={p.id}
            title={p.hint}
            className={`${chipBase} ${value === p.id ? chipOn : chipOff}`}
            onClick={() => onSelect(value === p.id ? '' : p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function BrowseBar({
  state,
  onChange,
  onClear,
  filtered,
  resumed,
}: {
  state: BrowseState;
  onChange: (next: BrowseState) => void;
  onClear: () => void;
  filtered: boolean;
  resumed: boolean;
}) {
  const set = (patch: Partial<BrowseState>) => onChange({ ...state, ...patch });

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
      <div className="bg-netflix-black/80 border border-gray-800 rounded-xl p-4 md:p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-full bg-gray-800 p-1" role="group" aria-label="Movies or TV">
            {(['movie', 'tv'] as const).map((type) => (
              <button
                key={type}
                className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${
                  state.mediaType === type ? 'bg-white text-black' : 'text-gray-300 hover:text-white'
                }`}
                // Length options differ between movies and TV, so reset that one filter
                onClick={() => type !== state.mediaType && set({ mediaType: type, length: '' })}
              >
                {type === 'movie' ? 'Movies' : 'TV Shows'}
              </button>
            ))}
          </div>

          <button
            className={`${chipBase} ${state.englishOnly ? chipOn : chipOff}`}
            onClick={() => set({ englishOnly: !state.englishOnly })}
            title={state.englishOnly ? 'Showing English-language titles only' : 'Showing every language'}
          >
            <i className="fas fa-language mr-1.5"></i>
            {state.englishOnly ? 'English' : 'Any language'}
            {state.englishOnly && <i className="fas fa-times ml-1.5 text-xs"></i>}
          </button>

          {filtered && (
            <button onClick={onClear} className="ml-auto text-sm text-gray-400 hover:text-white">
              <i className="fas fa-undo mr-1.5"></i>
              Clear all
            </button>
          )}
        </div>

        {resumed && filtered && (
          <p className="text-sm text-gray-400">
            <i className="fas fa-history mr-1.5"></i>
            Picking up where you left off.
          </p>
        )}

        <div className="grid gap-3 lg:grid-cols-2">
          <PresetGroup label="Quality" presets={qualityPresets()} value={state.quality} onSelect={(quality) => set({ quality })} />
          <PresetGroup label="How known" presets={famePresets()} value={state.fame} onSelect={(fame) => set({ fame })} />
          <PresetGroup label="Era" presets={eraPresets()} value={state.era} onSelect={(era) => set({ era })} />
          <PresetGroup
            label="Length"
            presets={lengthPresets(state.mediaType)}
            value={state.length}
            onSelect={(length) => set({ length })}
          />
        </div>
      </div>
    </section>
  );
}

const MAX_TMDB_PAGE = 500;

export function BrowseResults({ state, onClear }: { state: BrowseState; onClear: () => void }) {
  const [results, setResults] = useState<any[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const requestId = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const loadPage = async (nextPage: number, reset: boolean) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(false);
    try {
      const data = await discoverWithFilters(state.mediaType, toDiscoverParams(state), nextPage);
      if (id !== requestId.current) return; // a newer filter change superseded this request
      setResults((prev) => {
        const base = reset ? [] : prev;
        const seen = new Set(base.map((r) => r.id));
        return [...base, ...data.results.filter((r) => !seen.has(r.id))];
      });
      setPage(nextPage);
      setTotalPages(Math.min(data.total_pages, MAX_TMDB_PAGE));
      setTotalResults(data.total_results);
    } catch {
      if (id === requestId.current) setError(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  // Restart from page 1 whenever the filters change
  useEffect(() => {
    setResults([]);
    setPage(0);
    loadPage(1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(state)]);

  // Infinite scroll: load the next page when the sentinel comes into view
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loading && !error && page > 0 && page < totalPages) {
          loadPage(page + 1, false);
        }
      },
      { rootMargin: '600px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, totalPages, loading, error]);

  const noun = state.mediaType === 'movie' ? 'movies' : 'TV shows';

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex items-baseline justify-between mb-6">
        <h2 className="text-2xl md:text-3xl font-bold text-white">All matches</h2>
        {page > 0 && (
          <span className="text-gray-400 text-sm">
            {totalResults.toLocaleString()} {noun}
          </span>
        )}
      </div>

      {page > 0 && results.length === 0 && !loading ? (
        <div className="text-center py-16">
          <i className="fas fa-filter text-5xl text-gray-600 mb-4"></i>
          <p className="text-white text-lg font-semibold mb-2">No {noun} match all of these filters</p>
          <p className="text-gray-400 mb-6">Try setting one of them back to "Any".</p>
          <button onClick={onClear} className="btn-secondary">Clear all</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {results.map((item) => (
            <MediaCard key={item.id} movie={item} mediaType={state.mediaType} />
          ))}
          {loading &&
            Array.from({ length: 12 }).map((_, i) => (
              <div key={`skeleton-${i}`} className="w-full aspect-[2/3] bg-gray-800 rounded-lg animate-pulse" />
            ))}
        </div>
      )}

      {error && (
        <div className="text-center py-8">
          <p className="text-gray-400 mb-4">Couldn't load results.</p>
          <button onClick={() => loadPage(page + 1, page === 0)} className="btn-secondary">Try again</button>
        </div>
      )}

      <div ref={sentinelRef} className="h-1" />
    </main>
  );
}
