import { useEffect, useRef, useState } from 'react';
import {
  type BrowseState,
  type Preset,
  type SortMode,
  SORT_OPTIONS,
  qualityPresets,
  famePresets,
  eraPresets,
  lengthPresets,
  exclusionsFor,
} from '../lib/browseState';
import { BrowseFeed } from '../lib/browseRanking';
import { type BrowseVocabulary, THEMES, VIBES } from '../data/browseVocabulary';
import HomeSearch from './HomeSearch';
import MediaCard from './MediaCard';
import PickForMe from './PickForMe';
import { createUrl } from '../lib/utils';

const chipBase = 'px-3 py-1.5 rounded-full text-sm border transition-colors whitespace-nowrap';
const chipOn = 'bg-netflix-red border-netflix-red text-white';
const chipOff = 'bg-transparent border-gray-600 text-gray-300 hover:border-gray-300 hover:text-white';
const chipExcluded = 'bg-gray-800 border-gray-500 text-gray-300 line-through decoration-netflix-red decoration-2';

const VISIBLE_THEMES = 14;

function SectionLabel({ children, hint }: { children: string; hint?: string }) {
  return (
    <p className="text-gray-300 text-sm font-semibold mb-2">
      {children}
      {hint && <span className="text-gray-500 font-normal ml-2">{hint}</span>}
    </p>
  );
}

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

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function BrowseBar({
  state,
  vocabulary,
  onChange,
  onClear,
  filtered,
  resumed,
}: {
  state: BrowseState;
  vocabulary: BrowseVocabulary;
  onChange: (next: BrowseState) => void;
  onClear: () => void;
  filtered: boolean;
  resumed: boolean;
}) {
  const [showAllThemes, setShowAllThemes] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [picking, setPicking] = useState(false);
  const set = (patch: Partial<BrowseState>) => onChange({ ...state, ...patch });

  const themes = THEMES.filter((t) => vocabulary.themes.includes(t.id));
  // Always show selected themes, even if they're past the fold
  const visibleThemes = showAllThemes
    ? themes
    : themes.filter((t, i) => i < VISIBLE_THEMES || state.themes.includes(t.id));
  const exclusions = exclusionsFor(state.mediaType);
  const filterCount = state.themes.length + state.exclude.length
    + [state.quality, state.fame, state.era, state.length].filter(Boolean).length + (state.englishOnly ? 0 : 1);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
      <h1 className="text-3xl md:text-4xl font-bold text-white mb-4">What are you in the mood for?</h1>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <HomeSearch />
          <button type="button" onClick={() => setPicking(true)} className="h-12 px-5 rounded-xl bg-netflix-red hover:bg-red-700 text-white font-semibold whitespace-nowrap transition-colors">
            <i className="fas fa-random mr-2"></i>Pick for me
          </button>
        </div>

        {picking && <PickForMe state={state} vocabulary={vocabulary} onClose={() => setPicking(false)} />}

        <div>
          <div className="flex gap-3 overflow-x-auto pb-2 -mb-2">
            {VIBES.map((vibe) => {
              const active = state.vibe === vibe.id;
              return (
                <button
                  key={vibe.id}
                  onClick={() => set({ vibe: active ? '' : vibe.id })}
                  aria-pressed={active}
                  className={`shrink-0 w-28 h-24 rounded-xl border flex flex-col items-center justify-center gap-1.5 px-2 text-center transition-colors ${
                    active
                      ? 'bg-netflix-red/20 border-netflix-red text-white'
                      : 'bg-gray-900 border-gray-700 text-gray-300 hover:border-gray-400 hover:text-white'
                  }`}
                >
                  <span className="text-2xl" aria-hidden="true">{vibe.emoji}</span>
                  <span className="text-xs font-semibold leading-tight">{vibe.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="inline-flex rounded-full bg-gray-800 p-1" role="group" aria-label="Movies or TV">
            {(['movie', 'tv'] as const).map((type) => (
              <button
                key={type}
                className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${
                  state.mediaType === type ? 'bg-white text-black' : 'text-gray-300 hover:text-white'
                }`}
                // Length and some exclusions differ between movies and TV, so drop the ones that don't carry over
                onClick={() => type !== state.mediaType && set({
                  mediaType: type,
                  length: '',
                  exclude: state.exclude.filter((id) => exclusionsFor(type).some((e) => e.id === id)),
                })}
              >
                {type === 'movie' ? 'Movies' : 'TV Shows'}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters(!showFilters)}
            className={`${chipBase} ${filterCount ? 'border-white text-white' : chipOff}`}
          >
            <i className="fas fa-sliders-h mr-2"></i>
            {showFilters ? 'Hide filters' : 'More filters'}{filterCount ? ` (${filterCount})` : ''}
          </button>
          {filtered && (
            <button onClick={onClear} className="text-sm text-gray-400 hover:text-white">
              <i className="fas fa-undo mr-1.5"></i>
              Clear all
            </button>
          )}
          {resumed && filtered && (
            <span className="text-sm text-gray-400">
              <i className="fas fa-history mr-1.5"></i>
              Picking up where you left off.
            </span>
          )}
          <a href={createUrl('/search')} className="text-sm text-gray-400 hover:text-white sm:ml-auto">
            Search by actor, studio, service and more<i className="fas fa-arrow-right ml-2 text-xs"></i>
          </a>
        </div>

        {showFilters && (
        <div className="bg-netflix-black/80 border border-gray-800 rounded-xl p-4 md:p-5 space-y-5">
          <button
            className={`${chipBase} ${state.englishOnly ? chipOn : chipOff}`}
            onClick={() => set({ englishOnly: !state.englishOnly })}
            title={state.englishOnly ? 'Showing English-language titles only' : 'Showing every language'}
          >
            <i className="fas fa-language mr-1.5"></i>
            {state.englishOnly ? 'English' : 'Any language'}
            {state.englishOnly && <i className="fas fa-times ml-1.5 text-xs"></i>}
          </button>

        {themes.length > 0 && (
          <div>
            <SectionLabel hint="pick any">It's about…</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {visibleThemes.map((theme) => (
                <button
                  key={theme.id}
                  aria-pressed={state.themes.includes(theme.id)}
                  className={`${chipBase} ${state.themes.includes(theme.id) ? chipOn : chipOff}`}
                  onClick={() => set({ themes: toggle(state.themes, theme.id) })}
                >
                  {theme.label}
                </button>
              ))}
              {themes.length > VISIBLE_THEMES && (
                <button
                  className="px-3 py-1.5 text-sm text-gray-400 hover:text-white"
                  onClick={() => setShowAllThemes(!showAllThemes)}
                >
                  {showAllThemes ? 'Fewer' : `+${themes.length - VISIBLE_THEMES} more`}
                </button>
              )}
            </div>
          </div>
        )}

        <div>
          <SectionLabel hint="leave these out">Not tonight</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {exclusions.map((exclusion) => {
              const active = state.exclude.includes(exclusion.id);
              return (
                <button
                  key={exclusion.id}
                  aria-pressed={active}
                  className={`${chipBase} ${active ? chipExcluded : chipOff}`}
                  onClick={() => set({ exclude: toggle(state.exclude, exclusion.id) })}
                >
                  {active && <i className="fas fa-ban mr-1.5 text-netflix-red no-underline"></i>}
                  {exclusion.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <SectionLabel>Fine-tune</SectionLabel>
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
        </div>
        )}
      </div>
    </section>
  );
}

const MIN_BATCH = 8; // keep fetching if junk removal leaves a batch nearly empty
const MAX_REFILLS = 3;

export function BrowseResults({
  state,
  vocabulary,
  onSortChange,
  onClear,
}: {
  state: BrowseState;
  vocabulary: BrowseVocabulary;
  onSortChange: (sort: SortMode) => void;
  onClear: () => void;
}) {
  const [results, setResults] = useState<any[]>([]);
  const [total, setTotal] = useState<{ count: number; approximate: boolean } | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const feedRef = useRef<BrowseFeed | null>(null);
  const requestId = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const loadMore = async () => {
    const feed = feedRef.current;
    if (!feed) return;
    const id = requestId.current;
    setLoading(true);
    setError(false);
    try {
      let items: any[] = [];
      let batch;
      let attempts = 0;
      do {
        batch = await feed.next();
        if (id !== requestId.current) return; // filters changed while loading
        items = [...items, ...batch.items];
        attempts++;
      } while (items.length < MIN_BATCH && !batch.done && attempts < MAX_REFILLS);
      setResults((prev) => [...prev, ...items]);
      setTotal({ count: batch.total, approximate: batch.approximate });
      setDone(batch.done);
    } catch {
      if (id === requestId.current) setError(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  // Start a fresh feed whenever the filters or sort change
  useEffect(() => {
    requestId.current++;
    feedRef.current = new BrowseFeed(state, vocabulary);
    setResults([]);
    setTotal(null);
    setDone(false);
    loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(state)]);

  // Infinite scroll: load the next batch when the sentinel comes into view
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loading && !error && !done && results.length > 0) loadMore();
      },
      { rootMargin: '600px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results.length, loading, error, done]);

  const noun = state.mediaType === 'movie' ? 'movies' : 'TV shows';
  const empty = !loading && !error && total !== null && results.length === 0;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-baseline gap-3">
          <h2 className="text-2xl md:text-3xl font-bold text-white">All matches</h2>
          {total !== null && total.count > 0 && (
            <span className="text-gray-400 text-sm">
              {total.approximate ? '~' : ''}{total.count.toLocaleString()} {noun}
            </span>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-400">
          Sort
          <select
            value={state.sort}
            onChange={(e) => onSortChange(e.target.value as SortMode)}
            className="bg-gray-900 border border-gray-700 text-white rounded-lg px-3 py-1.5 focus:outline-none focus:border-gray-400"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>

      {empty ? (
        <div className="text-center py-16">
          <i className="fas fa-filter text-5xl text-gray-600 mb-4"></i>
          <p className="text-white text-lg font-semibold mb-2">No {noun} match all of these filters</p>
          <p className="text-gray-400 mb-6">Try removing a theme or an exclusion, or setting a fine-tune option back to "Any".</p>
          <button onClick={onClear} className="btn-secondary">Clear all</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {results.map((item) => (
            <MediaCard key={item.id} movie={item} mediaType={state.mediaType} detailed />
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
          <button onClick={loadMore} className="btn-secondary">Try again</button>
        </div>
      )}

      <div ref={sentinelRef} className="h-1" />
    </main>
  );
}
