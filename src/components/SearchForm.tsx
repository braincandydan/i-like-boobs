import { useEffect, useMemo, useRef, useState } from 'react';
import { getImageUrl, searchActors, searchCompanies, searchKeywords } from '../lib/tmdb';
import { supabase, isSupabaseConfigured, type TMDBFilters } from '../lib/supabase';
import { createUrl } from '../lib/utils';
import { openTrailerModal } from '../lib/trailerModal';
import { type SearchFeed, createFeed, skippedNotes } from '../lib/searchEngine';
import {
  type Named, type SearchFilters as Filters, type SearchSort,
  EMPTY_FILTERS, SORTS, activeFilters, fromQuery, fromTmdbFilters, roleForDepartment, toQuery,
} from '../lib/searchFilters';
import type { SearchVocabulary } from '../data/searchVocabulary';
import SearchFilters, { fetchServices } from './SearchFilters';
import SkeletonCard from './SkeletonCard';
import TorrentResults from './TorrentResults';
import WatchlistButton from './WatchlistButton';

const GRID = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-3';
const MIN_BATCH = 10;
const MAX_REFILLS = 4;

/** An admin homepage row opened with "Search all": params the page has no control for stay in `params`. */
interface RowContext {
  title: string;
  params: Record<string, any>;
}

interface Suggestion {
  label: string;
  hint: string;
  image?: string;
  patch: (f: Filters) => Partial<Filters>;
}

function mixIdeas(vocabulary: SearchVocabulary): { label: string; mix: Partial<Filters> }[] {
  const a24 = vocabulary.studios.find((s) => s.name === 'A24');
  const hbo = vocabulary.networks.find((n) => n.name === 'HBO');
  return [
    { label: 'Horror that\u2019s also funny', mix: { type: 'movie', genres: ['horror', 'comedy'], rating: '6' } },
    { label: 'Short thrillers on Netflix', mix: { type: 'movie', genres: ['thriller'], length: 'short', services: ['netflix'] } },
    ...(a24 ? [{ label: 'The best of A24', mix: { type: 'movie' as const, studios: [a24], sort: 'rating' as const } }] : []),
    { label: 'Korean crime, 7+', mix: { genres: ['crime'], language: 'ko', rating: '7' } },
    { label: '80s sci-fi cult films', mix: { type: 'movie', genres: ['scifi'], from: '1980', to: '1989', fame: 'cult' } },
    { label: 'Miniseries rated 8+', mix: { type: 'tv', status: 'mini', rating: '8' } },
    ...(hbo ? [{ label: 'Finished HBO dramas', mix: { type: 'tv' as const, networks: [hbo], genres: ['drama'], status: 'ended', sort: 'rating' as const } }] : []),
    { label: 'Free family animation', mix: { genres: ['animation', 'family'], access: 'free' } },
  ];
}

function regionName(kind: 'language' | 'region', code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: kind }).of(code) || code;
  } catch {
    return code;
  }
}

function ResultCard({ item }: { item: any }) {
  const type: 'movie' | 'tv' = item.media_type;
  const title = item.title || item.name || '';
  const year = (item.release_date || item.first_air_date || '').slice(0, 4);
  return (
    <a href={createUrl(`/details?type=${type}&id=${item.id}`)} className="movie-card group block bg-gray-800">
      {item.poster_path ? (
        <img src={getImageUrl(item.poster_path, 'w342')} alt={title} className="w-full aspect-[2/3] object-cover" loading="lazy" />
      ) : (
        <div className="w-full aspect-[2/3] flex items-center justify-center"><i className="fas fa-image text-gray-600 text-4xl"></i></div>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-10 pb-2 px-2">
        <h3 className="text-white text-sm font-semibold line-clamp-2 leading-tight">{title}</h3>
        <p className="text-gray-300 text-xs mt-0.5">{[year, type === 'tv' ? 'TV' : 'Movie'].filter(Boolean).join(' \u00b7 ')}</p>
      </div>
      {item.vote_count > 0 && (
        <span className="absolute top-2 left-2 bg-black/75 text-white px-1.5 py-0.5 rounded text-xs font-semibold">
          <i className="fas fa-star text-yellow-400 mr-1"></i>{Number(item.vote_average || 0).toFixed(1)}
        </span>
      )}
      <div onClick={(e) => e.preventDefault()}>
        <WatchlistButton movieId={item.id} mediaType={type} title={title} posterPath={item.poster_path} />
      </div>
      <button
        type="button" title="Watch trailer" aria-label={`Watch trailer for ${title}`}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); openTrailerModal(type, item.id, title); }}
        className="absolute top-12 right-2 w-8 h-8 rounded-full bg-black/70 hover:bg-netflix-red text-white flex items-center justify-center transition-colors"
      >
        <i className="fas fa-play text-xs"></i>
      </button>
    </a>
  );
}

export default function SearchForm({ vocabulary }: { vocabulary: SearchVocabulary }) {
  const [ready, setReady] = useState(false); // URL has been read
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState(''); // query after the typing pause
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [row, setRow] = useState<RowContext | null>(null);
  const [streams, setStreams] = useState(false);

  const [results, setResults] = useState<any[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const feed = useRef<SearchFeed | null>(null);
  const runId = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [inputFocused, setInputFocused] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false); // mobile
  const [services, setServices] = useState<Named[]>([]);
  const serviceNames = useMemo(() => Object.fromEntries(services.map((s) => [String(s.id), s.name])), [services]);

  const chips = activeFilters(filters, serviceNames, regionName);
  const customised = chips.length > 0 || filters.type !== 'all' || !!row;
  const ideas = useMemo(() => mixIdeas(vocabulary), [vocabulary]);

  // Changing the text or choosing a person switches away from TMDB's own filtering, which row params rely on
  const update = (patch: Partial<Filters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    if (patch.people?.length) setRow(null);
  };
  const clearAll = () => {
    setFilters({ ...EMPTY_FILTERS, sort: filters.sort });
    setRow(null);
  };

  /* ----- URL <-> state ----- */

  const loadRow = async (sectionId: string, keepFilters: boolean) => {
    if (!isSupabaseConfigured() || !supabase) return;
    const { data: section, error: rowError } = await supabase
      .from('homepage_sections').select('id, title, config').eq('id', sectionId).single();
    if (rowError || !section?.config?.tmdb_filters) {
      console.error('Could not load homepage row:', rowError);
      return;
    }
    const { filters: rowFilters, rest } = fromTmdbFilters(section.config.tmdb_filters as TMDBFilters);
    if (!keepFilters) setFilters(rowFilters);
    if (Object.keys(rest).length) setRow({ title: section.title, params: rest });
  };

  useEffect(() => {
    const read = async () => {
      const params = new URLSearchParams(window.location.search);
      const saved = fromQuery(params);
      const sectionId = params.get('sectionId');
      setQuery(saved.q);
      setSearched(saved.q.trim());
      setFilters(saved.filters);
      setRow(null);
      if (sectionId) {
        try {
          await loadRow(sectionId, toQuery(saved.filters, saved.q).size > 0);
        } catch (e) {
          console.error('Could not load homepage row:', e);
        }
      }
      setReady(true);
    };
    read();
    fetchServices().then(setServices);
    try {
      setRecent(JSON.parse(localStorage.getItem('notflix_recent_searches') || '[]'));
    } catch { /* storage unavailable */ }
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const timer = setTimeout(() => setSearched(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => { if (searched) setRow(null); }, [searched]);

  const signature = JSON.stringify([searched, filters, row]);
  const firstRun = useRef(true);
  const lastSearched = useRef('');
  const syncUrl = () => {
    const params = toQuery(filters, searched);
    const sectionId = new URLSearchParams(window.location.search).get('sectionId');
    if (row && sectionId) params.set('sectionId', sectionId);
    const next = params.size ? `?${params}` : '';
    // Typing refines the current history entry; changing a filter adds one, so Back undoes it
    const typing = firstRun.current || lastSearched.current !== searched;
    firstRun.current = false;
    lastSearched.current = searched;
    if (new URLSearchParams(window.location.search).toString() === params.toString()) return;
    window.history[typing ? 'replaceState' : 'pushState']({}, '', `${window.location.pathname}${next}`);
  };

  /* ----- Running the search ----- */

  const loadMore = async () => {
    const id = runId.current;
    if (!feed.current) return;
    setLoading(true);
    setError('');
    try {
      let count = 0;
      for (let i = 0; i < MAX_REFILLS && count < MIN_BATCH; i++) {
        const batch = await feed.current.next();
        if (id !== runId.current) return;
        count += batch.items.length;
        setResults((prev) => [...prev, ...batch.items]);
        setTotal(batch.total);
        setDone(batch.done);
        if (batch.done) break;
      }
    } catch (e) {
      console.error('Search error:', e);
      if (id === runId.current) setError('Couldn\u2019t load results. Check your connection and try again.');
    } finally {
      if (id === runId.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!ready) return;
    syncUrl();
    runId.current++;
    setResults([]);
    setTotal(null);
    setDone(false);
    if (streams) return;
    setLoading(true);
    const start = setTimeout(() => {
      feed.current = createFeed(searched, filters, row?.params);
      loadMore();
    }, 150); // group quick clicks into one search
    return () => clearTimeout(start);
  }, [ready, signature, streams]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = sentinel.current;
    // With nothing found yet, wait for "Keep looking" rather than scanning on forever
    if (!el || loading || done || error || !results.length) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) loadMore(); }, { rootMargin: '600px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, done, error, results.length]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ----- Turning typed text into filters, and recent searches ----- */

  useEffect(() => {
    setSuggestions([]);
    if (searched.length < 3 || streams) return;
    let current = true;
    const text = searched.toLowerCase();
    const matches = (item: { name: string }) => item.name.toLowerCase().includes(text);
    Promise.all([searchActors(searched), searchCompanies(searched), searchKeywords(searched)]).then(([people, studios, topics]) => {
      if (!current) return;
      const exactFirst = (a: Named, b: Named) => Number(b.name.toLowerCase() === text) - Number(a.name.toLowerCase() === text);
      setSuggestions([
        ...people.filter((p) => matches(p) && p.profile_path).slice(0, 3).map((p): Suggestion => {
          const role = roleForDepartment(p.known_for_department);
          return {
            label: p.name, hint: p.known_for_department || 'Person', image: p.profile_path,
            patch: (f) => ({ people: [...f.people.filter((x) => x.id !== p.id), { id: p.id, name: p.name, role }] }),
          };
        }),
        ...studios.filter((s) => matches(s) && s.logo_path).sort(exactFirst).slice(0, 2).map((s): Suggestion => ({
          label: s.name, hint: 'Studio',
          patch: (f) => ({ studios: [...f.studios.filter((x) => x.id !== s.id), { id: s.id, name: s.name }] }),
        })),
        ...topics.filter((k) => k.name.toLowerCase() === text).map((k): Suggestion => ({
          label: k.name, hint: 'Topic',
          patch: (f) => ({ keywords: [...f.keywords.filter((x) => x.id !== k.id), { id: k.id, name: k.name }] }),
        })),
      ]);
    });
    return () => { current = false; };
  }, [searched, streams]);

  const applySuggestion = (s: Suggestion) => {
    update(s.patch(filters));
    setQuery('');
    setSearched('');
  };

  const remember = (text: string) => {
    if (!text.trim()) return;
    setRecent((prev) => {
      const next = [text.trim(), ...prev.filter((r) => r !== text.trim())].slice(0, 8);
      try { localStorage.setItem('notflix_recent_searches', JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearched(query.trim());
    remember(query);
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const notes = skippedNotes(filters);
  const heading = searched ? `Results for \u201c${searched}\u201d` : customised ? 'Your mix' : 'Popular right now';
  const count = total !== null ? `${total.toLocaleString()} ${total === 1 ? 'title' : 'titles'}` : results.length ? `${results.length}${done ? '' : '+'} titles` : '';

  const panel = (
    <SearchFilters filters={filters} vocabulary={vocabulary} onChange={update} services={services} serviceNames={serviceNames} />
  );

  return (
    <div className="w-full">
      <form onSubmit={submit} role="search" className="relative max-w-3xl mx-auto mb-4">
        <i className="fas fa-search absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
        <input
          type="text" value={query} aria-label="Search" autoComplete="off"
          placeholder={streams ? 'Search streams' : 'Title, person, studio or topic'}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setInputFocused(true)}
          onBlur={() => { setTimeout(() => setInputFocused(false), 150); remember(query); }}
          className="w-full pl-11 pr-12 py-3 text-lg bg-gray-800 text-white border border-gray-600 rounded-xl focus:outline-none focus:border-white"
        />
        {query && (
          <button type="button" onClick={() => { setQuery(''); setSearched(''); }} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-2">
            <i className="fas fa-times"></i>
          </button>
        )}
        {inputFocused && !query && recent.length > 0 && (
          <div className="absolute top-full inset-x-0 mt-1 bg-gray-800 border border-gray-700 rounded-xl shadow-xl z-40 overflow-hidden">
            {recent.map((r) => (
              <button key={r} type="button" onMouseDown={() => { setQuery(r); setSearched(r); }} className="w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-gray-700 hover:text-white">
                <i className="fas fa-history text-gray-500 text-xs mr-3"></i>{r}
              </button>
            ))}
          </div>
        )}
      </form>

      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
          <span className="text-sm text-gray-400">Filter by</span>
          {suggestions.map((s) => (
            <button key={`${s.hint}-${s.label}`} type="button" onClick={() => applySuggestion(s)} className="flex items-center gap-2 bg-gray-800 border border-gray-600 hover:border-white rounded-full pl-1.5 pr-3 py-1 text-sm text-white">
              {s.image ? <img src={getImageUrl(s.image, 'w92')} alt="" className="w-6 h-6 rounded-full object-cover" /> : <i className={`fas ${s.hint === 'Studio' ? 'fa-film' : 'fa-tag'} text-gray-400 text-xs ml-1.5`}></i>}
              {s.label} <span className="text-gray-400 text-xs">{s.hint}</span>
            </button>
          ))}
        </div>
      )}

      {ready && !searched && !customised && !streams && (
        <div className="mb-8">
          <h2 className="text-center text-sm text-gray-400 mb-3">Combine any filters you like. Start from one of these:</h2>
          <div className="flex flex-wrap justify-center gap-2">
            {ideas.map((idea) => (
              <button key={idea.label} type="button" onClick={() => setFilters({ ...EMPTY_FILTERS, ...idea.mix })} className="px-4 py-2 rounded-full bg-gray-800 hover:bg-gray-700 text-sm text-white transition-colors">
                {idea.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="inline-flex rounded-full bg-gray-800 p-1" role="group" aria-label="What to search">
          {(['all', 'movie', 'tv'] as const).map((type) => (
            <button key={type} type="button" aria-pressed={filters.type === type} onClick={() => update({ type })}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${filters.type === type ? 'bg-white text-black' : 'text-gray-300 hover:text-white'}`}>
              {{ all: 'All', movie: 'Movies', tv: 'TV Shows' }[type]}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={streams} title="Show torrent streams" onClick={() => setStreams(!streams)}
          className={`px-3 py-1.5 rounded-full text-sm ${streams ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'}`}>
          <i className="fas fa-stream mr-1.5"></i>Streams
        </button>
        {!streams && (
          <>
            <button type="button" onClick={() => setPanelOpen(true)} className="lg:hidden px-4 py-1.5 rounded-full border border-gray-600 text-sm text-white">
              <i className="fas fa-sliders-h mr-2"></i>Filters{chips.length ? ` (${chips.length})` : ''}
            </button>
            <label className="ml-auto flex items-center gap-2 text-sm text-gray-400">
              Sort
              <select value={filters.sort} onChange={(e) => update({ sort: e.target.value as SearchSort })} className="bg-gray-900 border border-gray-700 text-white rounded-lg px-3 py-1.5">
                {Object.entries(SORTS).map(([id, label]) => (
                  <option key={id} value={id}>{id === 'popular' && searched && !filters.people.length ? 'Best match' : label}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>

      {streams ? (
        <TorrentResults query={searched} category={filters.type === 'tv' ? 'TV' : 'Movies'} />
      ) : (
        <div className="lg:grid lg:grid-cols-[17rem_1fr] lg:gap-8">
          <aside aria-label="Filters" className={`${panelOpen ? 'fixed inset-0 z-[60] bg-netflix-black flex flex-col' : 'hidden'} lg:block lg:static lg:bg-transparent`}>
            <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-gray-800">
              <h2 className="text-white font-bold text-lg">Filters</h2>
              <button type="button" onClick={() => setPanelOpen(false)} aria-label="Close filters" className="text-gray-300 p-2"><i className="fas fa-times text-xl"></i></button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 lg:px-0 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:pr-3">{panel}</div>
            <div className="lg:hidden flex gap-3 p-4 border-t border-gray-800">
              <button type="button" onClick={clearAll} className="btn-secondary flex-1">Clear all</button>
              <button type="button" onClick={() => setPanelOpen(false)} className="btn-primary flex-1">{count ? `Show ${count}` : 'Show results'}</button>
            </div>
          </aside>

          <div className="min-w-0">
            {(chips.length > 0 || row) && (
              <div className="flex flex-wrap items-center gap-2 mb-4" aria-label="Filters in use">
                {row && (
                  <button type="button" onClick={() => setRow(null)} className="px-3 py-1 rounded-full bg-gray-700 hover:bg-gray-600 text-sm text-white">
                    Row: {row.title}<i className="fas fa-times ml-2 text-xs text-gray-400"></i>
                  </button>
                )}
                {chips.map((c) => (
                  <button key={c.key} type="button" onClick={() => update(c.remove)} aria-label={`Remove filter ${c.negative ? 'not ' : ''}${c.label}`} className="px-3 py-1 rounded-full bg-gray-700 hover:bg-gray-600 text-sm text-white">
                    {c.negative && <span className="text-gray-400">Not </span>}{c.label}<i className="fas fa-times ml-2 text-xs text-gray-400"></i>
                  </button>
                ))}
                <button type="button" onClick={clearAll} className="text-sm text-gray-400 hover:text-white px-2">Clear all</button>
              </div>
            )}

            <div className="flex items-baseline gap-3 mb-4" aria-live="polite">
              <h2 className="text-2xl font-bold text-white">{heading}</h2>
              <span className="text-sm text-gray-400">{count}</span>
            </div>
            {notes.map((n) => <p key={n} className="text-sm text-gray-400 mb-4">{n}</p>)}

            <div className={GRID}>
              {results.map((item) => <ResultCard key={`${item.media_type}-${item.id}`} item={item} />)}
              {loading && Array.from({ length: 10 }).map((_, i) => <SkeletonCard key={`s-${i}`} />)}
            </div>

            {!loading && !error && done && results.length === 0 && (
              <div className="text-center py-12">
                <h3 className="text-xl font-bold text-white mb-2">Nothing matches all of that</h3>
                {chips.length > 0 ? (
                  <>
                    <p className="text-gray-400 mb-4">Take one away to widen the search:</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {chips.map((c) => (
                        <button key={c.key} type="button" onClick={() => update(c.remove)} className="px-4 py-2 rounded-full border border-gray-500 hover:border-white text-sm text-white">
                          Remove {c.negative ? 'not ' : ''}{c.label}
                        </button>
                      ))}
                    </div>
                  </>
                ) : <p className="text-gray-400">Check the spelling, or try fewer words.</p>}
              </div>
            )}
            {!loading && !error && !done && (
              <div className="text-center py-6">
                <button type="button" onClick={loadMore} className="btn-secondary">{results.length ? 'Load more' : 'Keep looking'}</button>
              </div>
            )}
            {error && (
              <div className="text-center py-8">
                <p className="text-gray-300 mb-4">{error}</p>
                <button type="button" onClick={loadMore} className="btn-secondary">Try again</button>
              </div>
            )}
            <div ref={sentinel} className="h-1" />
          </div>
        </div>
      )}
    </div>
  );
}
