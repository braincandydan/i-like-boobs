import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { getImageUrl, searchCompanies, searchKeywords, searchMulti } from '../lib/tmdb';
import { supabase, isSupabaseConfigured, type TMDBFilters } from '../lib/supabase';
import { createUrl } from '../lib/utils';
import { openTrailerModal } from '../lib/trailerModal';
import { type SearchFeed, createFeed, getDetails, skippedNotes } from '../lib/searchEngine';
import {
  type Named, type SearchFilters as Filters, type SearchSort,
  EMPTY_FILTERS, GENRES, SERVICES, SORTS, activeFilters, forShows, fromQuery, fromTmdbFilters, roleForDepartment, toQuery,
} from '../lib/searchFilters';
import { readWords } from '../lib/searchWords';
import type { SearchVocabulary } from '../data/searchVocabulary';
import SearchFilters, { type GroupId, GROUPS, TYPES, clearGroup, fetchServices, groupOf, savedServices } from './SearchFilters';
import HomeLists, { type InitialHome } from './HomeLists';
import { Icon } from './FinderIcons';
import TorrentResults from './TorrentResults';
import WatchlistButton from './WatchlistButton';
import '../styles/finder.css';

const MIN_BATCH = 10;
const MAX_REFILLS = 4;
const KNOWN_TITLE_VOTES = 500; // a title this well known wins over reading its words as filters
const PICK_BATCHES = 4;

const MOODS: [string, Partial<Filters>][] = [
  ['Funny', { genres: ['comedy'] }], ['Scary', { genres: ['horror'] }], ['Tense', { genres: ['thriller'] }],
  ['Romantic', { genres: ['romance'] }], ['Mind-bending', { genres: ['scifi', 'mystery'], genreMatch: 'any' }],
  ['Feel-good', { genres: ['comedy', 'family'], notGenres: ['horror'], genreMatch: 'any' }],
];
const IDEAS = ['scary under 100', 'thriller no horror', 'denis villeneuve sci-fi'];

/** An admin homepage row opened with "Search all": params the page has no control for stay in `params`. */
interface RowContext {
  title: string;
  params: Record<string, any>;
}

/** A line under the search box. Choosing it does one of these. */
interface Option {
  label: string;
  hint: string;
  filters?: Filters;
  text?: string; // search titles for this
  href?: string;
  fill?: string; // put this in the box
  askServices?: boolean;
}

function regionName(kind: 'language' | 'region', code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: kind }).of(code) || code;
  } catch {
    return code;
  }
}

const detailsUrl = (item: any) => createUrl(`/details?type=${item.media_type}&id=${item.id}`);
const nameOf = (item: any): string => item.title || item.name || '';
const yearOf = (item: any): string => (item.release_date || item.first_air_date || '').slice(0, 4);
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
const countOf = (n: number, type: Filters['type']) => {
  const [one, many] = { movie: ['movie', 'movies'], tv: ['show', 'shows'], all: ['title', 'titles'] }[type];
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
};

function ResultCard({ item }: { item: any }) {
  const type: 'movie' | 'tv' = item.media_type;
  const title = nameOf(item);
  return (
    <li className="card">
      <a href={detailsUrl(item)}>
        {item.poster_path
          ? <img src={getImageUrl(item.poster_path, 'w342')} alt="" width="342" height="513" loading="lazy" />
          : <span className="no-poster" />}
        <b>{title}</b>
        <span>{[yearOf(item), type === 'tv' ? 'Show' : 'Movie', item.vote_count > 0 && `Rated ${Number(item.vote_average).toFixed(1)}`].filter(Boolean).join(', ')}</span>
      </a>
      <WatchlistButton movieId={item.id} mediaType={type} title={title} posterPath={item.poster_path} />
      <button type="button" className="trailer" title="Watch trailer" aria-label={`Watch trailer for ${title}`} onClick={() => openTrailerModal(type, item.id, title)}>
        <Icon name="play" />
      </button>
    </li>
  );
}

/**
 * The finder: one search box, quick filters, all filters and results.
 * The homepage passes `home` and shows its lists until something is searched or filtered.
 */
export default function SearchForm({ vocabulary, home }: { vocabulary: SearchVocabulary; home?: InitialHome }) {
  const blank: Filters = home ? { ...EMPTY_FILTERS, type: 'movie' } : EMPTY_FILTERS;
  const [ready, setReady] = useState(false); // URL has been read
  const [searched, setSearched] = useState('');
  const [filters, setFilters] = useState<Filters>(blank);
  const [row, setRow] = useState<RowContext | null>(null);
  const [streams, setStreams] = useState(false);

  const [results, setResults] = useState<any[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fixCounts, setFixCounts] = useState<Record<string, number>>({});
  const feed = useRef<SearchFeed | null>(null);
  const runId = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [active, setActive] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const box = useRef<HTMLInputElement>(null);
  const lookupId = useRef(0);

  const [panel, setPanel] = useState<{ group: GroupId | 'all'; leaveOut?: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const panelPushed = useRef(false); // changes made in one opening of the panel share one history entry
  const [services, setServices] = useState<Named[]>([]);

  const [picked, setPicked] = useState<{ item: any; details: any; note: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const pool = useRef<{ key: string; items: any[]; note: string }>({ key: '', items: [], note: '' });
  const pickedBefore = useRef(new Set<string>());
  const pickHeading = useRef<HTMLHeadingElement>(null);

  const serviceNames = useMemo(() => Object.fromEntries(services.map((s) => [String(s.id), s.name])), [services]);
  const chips = activeFilters(filters, serviceNames, regionName);
  const customised = chips.length > 0 || !!row || !!searched;
  const showLists = !!home && !customised && filters.type !== 'all';

  // The hand-picked rows below the lists make way for results
  useEffect(() => {
    const picks = document.getElementById('static-recommendations');
    if (picks) picks.style.display = showLists ? '' : 'none';
  }, [showLists]);

  const update = (patch: Partial<Filters>) => {
    setFilters((prev) => {
      const next = forShows({ ...prev, ...patch });
      if (next.genres.length < 2) next.genreMatch = 'all';
      return next;
    });
    // Choosing a person switches away from TMDB's own filtering, which row params rely on
    if (patch.people?.length) setRow(null);
  };
  const clearAll = () => {
    setFilters({ ...blank, type: filters.type, sort: filters.sort });
    setSearched('');
    setRow(null);
  };

  /* ----- URL <-> state ----- */

  const readUrl = (params: URLSearchParams) => {
    const saved = fromQuery(params);
    if (home && !params.get('type')) saved.filters.type = 'movie';
    if (params.get('type') === 'all') saved.filters.type = 'all';
    return { ...saved, filters: forShows(saved.filters) };
  };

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
      const saved = readUrl(params);
      const sectionId = params.get('sectionId');
      setPanel(null);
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
    try {
      const saved = JSON.parse(localStorage.getItem('notflix_recent_searches') || '[]');
      if (Array.isArray(saved)) setRecent(saved);
    } catch { /* storage unavailable */ }
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Only services outside the main eight need their names looked up
  const needsNames = filters.services.some((k) => !SERVICES.some((s) => s.key === k));
  useEffect(() => { if (needsNames) fetchServices().then(setServices); }, [needsNames]);

  const signature = JSON.stringify([searched, filters, row]);
  const firstRun = useRef(true);
  const syncUrl = () => {
    const params = toQuery(filters, searched);
    if (home) {
      if (filters.type === 'movie') params.delete('type');
      if (filters.type === 'all') params.set('type', 'all');
    }
    const sectionId = new URLSearchParams(window.location.search).get('sectionId');
    if (row && sectionId) params.set('sectionId', sectionId);
    const replace = firstRun.current || (!!panel && panelPushed.current);
    firstRun.current = false;
    const now = readUrl(new URLSearchParams(window.location.search));
    if (JSON.stringify([now.q.trim(), now.filters]) === JSON.stringify([searched, filters]) && (!sectionId || row)) return;
    if (panel) panelPushed.current = true;
    window.history[replace ? 'replaceState' : 'pushState']({}, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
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
      if (id === runId.current) setError('The results did not load. Check your connection and try again.');
    } finally {
      if (id === runId.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (!ready) return;
    syncUrl();
    runId.current++;
    feed.current = null; // or scrolling would load more of the previous search
    setResults([]);
    setTotal(null);
    setDone(false);
    setError('');
    setFixCounts({});
    setPicked(null);
    if (streams || showLists) return;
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

  // With few results, say how many titles each removed filter would give. Only TMDB's own filtering can count cheaply.
  const few = done && !loading && !error && results.length < 4 && chips.length > 0;
  const fixes = [
    ...(filters.genres.length > 1 && filters.genreMatch === 'all' ? [{ key: 'any', label: 'Match any of these genres', patch: { genreMatch: 'any' } as Partial<Filters> }] : []),
    ...chips.slice(0, 5).map((c) => ({ key: c.key, label: `Remove ${c.label}`, patch: c.remove })),
  ];
  useEffect(() => {
    if (!few || searched || row) return;
    const id = runId.current;
    fixes.forEach(async (fix) => {
      const changed = { ...filters, ...fix.patch };
      if (changed.people.length) return;
      try {
        const { total: count } = await createFeed('', changed).next();
        if (id === runId.current && count !== null) setFixCounts((prev) => ({ ...prev, [fix.key]: count }));
      } catch { /* the button works without its count */ }
    });
  }, [few, signature]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ----- The box: words become filters, titles, people, studios or topics ----- */

  const textOption = (text: string): Option => ({
    label: `Titles with “${text}”`, hint: 'Search', text,
    filters: chips.length ? filters : { ...EMPTY_FILTERS, sort: filters.sort },
  });
  const newLabels = (next: Filters) => {
    const before = chips.map((c) => c.label);
    const labels = activeFilters(next, serviceNames, regionName).map((c) => c.label).filter((l) => !before.includes(l));
    return next.type !== filters.type ? [TYPES[next.type], ...labels] : labels;
  };
  const addPerson = (base: Filters, p: any): Filters => ({
    ...base, people: [...base.people.filter((x) => x.id !== p.id), { id: p.id, name: p.name, role: roleForDepartment(p.known_for_department) }],
  });

  const readBox = (text: string) => {
    const reading = readWords(text, filters);
    reading.filters = forShows(reading.filters);
    if (reading.askServices) {
      const mine = savedServices();
      if (mine.length) reading.filters.services = mine;
      reading.askServices = !mine.length;
    }
    return reading;
  };
  const wordsOption = (next: Filters, askServices: boolean, left = ''): Option | null => {
    const labels = [...newLabels(next), ...(askServices ? ['On our services'] : []), ...(left ? [`“${left}”`] : [])];
    return labels.length ? { label: labels.join(' + '), hint: 'Use as filters', filters: next, askServices, text: left } : null;
  };

  const startOptions = (): Option[] => [
    ...recent.slice(0, 4).map((r) => ({ label: r, hint: 'Recent', fill: r })),
    ...IDEAS.map((idea) => ({ label: idea, hint: 'Try this', fill: idea })),
  ];

  /** What the typed text can mean, most likely first. Enter chooses the first. */
  const findOptions = async (text: string): Promise<Option[]> => {
    const reading = readBox(text);
    const wanted = plain(text);
    const [found, studios, topics, leftFound] = await Promise.all([
      searchMulti(text).then((d) => d.results, () => []),
      searchCompanies(text),
      searchKeywords(text),
      reading.used && reading.left.length > 3 ? searchMulti(reading.left).then((d) => d.results, () => []) : [],
    ]);
    const hasWords = (name: string, part: string) => ` ${plain(name)} `.includes(` ${plain(part)} `);
    const titles = found.filter((r: any) => r.media_type !== 'person' && r.poster_path);
    const people = found.filter((r: any) => r.media_type === 'person' && r.profile_path && hasWords(r.name, text));
    const known = titles.some((t: any) => plain(nameOf(t)) === wanted && t.vote_count >= KNOWN_TITLE_VOTES);

    const personOption = (p: any): Option => ({ label: p.name, hint: p.known_for_department === 'Directing' ? 'Director' : p.known_for_department === 'Acting' ? 'Actor' : 'Person', filters: addPerson(filters, p) });
    const leftPerson = leftFound.find((r: any) => r.media_type === 'person' && r.profile_path && hasWords(r.name, reading.left));
    const mixed = !reading.used ? null
      : leftPerson ? wordsOption(addPerson(reading.filters, leftPerson), reading.askServices)
        : wordsOption(reading.filters, reading.askServices, reading.left);
    const mixedFirst = !!mixed && !known && (!reading.left || !!leftPerson);
    const personFirst = !known && !mixedFirst && people.length > 0 && found[0]?.id === people[0].id;

    return [
      ...(mixedFirst ? [mixed!] : []),
      ...(personFirst ? [personOption(people[0])] : []),
      textOption(text),
      ...titles.slice(0, 3).map((t: any): Option => ({ label: nameOf(t), hint: [t.media_type === 'tv' ? 'Show' : 'Movie', yearOf(t)].filter(Boolean).join(', '), href: detailsUrl(t) })),
      ...(mixed && !mixedFirst ? [mixed] : []),
      ...people.slice(personFirst ? 1 : 0, 3).map(personOption),
      ...studios.filter((s) => s.logo_path && hasWords(s.name, text)).slice(0, 2)
        .map((s): Option => ({ label: s.name, hint: 'Studio', filters: { ...filters, studios: [...filters.studios.filter((x) => x.id !== s.id), { id: s.id, name: s.name }] } })),
      ...topics.filter((k) => plain(k.name) === wanted).slice(0, 1)
        .map((k): Option => ({ label: k.name, hint: 'Topic', filters: { ...filters, keywords: [...filters.keywords.filter((x) => x.id !== k.id), { id: k.id, name: k.name }] } })),
    ];
  };

  // Show what can be read at once, then add what TMDB finds
  const optionsFor = useRef('');
  useEffect(() => {
    const text = query.trim();
    const id = ++lookupId.current;
    setActive(0);
    optionsFor.current = '';
    if (!text) { setOptions(startOptions()); return; }
    if (streams) { setOptions([{ label: `Streams for “${text}”`, hint: 'Search', text }]); optionsFor.current = text; return; }
    const reading = readBox(text);
    const now = reading.used ? wordsOption(reading.filters, reading.askServices, reading.left) : null;
    setOptions([...(now && !reading.left ? [now] : []), textOption(text)]);
    const timer = setTimeout(async () => {
      const found = await findOptions(text);
      if (id !== lookupId.current) return;
      setOptions(found);
      optionsFor.current = text;
    }, 250);
    return () => clearTimeout(timer);
  }, [query, signature, streams, recent]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.fill) { setQuery(option.fill); box.current?.focus(); return; }
    const typed = query.trim();
    if (typed) {
      const next = [typed, ...recent.filter((r) => r !== typed)].slice(0, 8);
      setRecent(next);
      try { localStorage.setItem('notflix_recent_searches', JSON.stringify(next)); } catch { /* storage unavailable */ }
    }
    if (option.href) { window.location.href = option.href; return; }
    lookupId.current++;
    setQuery('');
    setListOpen(false);
    if (option.filters) { setFilters(option.filters); if (option.filters.people.length) setRow(null); }
    if (option.text !== undefined) { setSearched(option.text); if (option.text) setRow(null); }
    if (option.askServices) openPanel('services');
  };

  const onBoxKey = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { setListOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!listOpen) setListOpen(true);
      else setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const text = query.trim();
    if (!text && !listOpen) { setListOpen(true); return; }
    // Enter pressed before TMDB answered: wait, so a name is not searched as a title
    if (text && active === 0 && optionsFor.current !== text) {
      const id = ++lookupId.current;
      const found = await findOptions(text);
      if (id === lookupId.current) choose(found[0]);
    } else choose(options[active]);
  };

  useEffect(() => {
    const focusBox = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest?.('input,select,textarea,dialog')) return;
      e.preventDefault();
      box.current?.focus();
    };
    window.addEventListener('keydown', focusBox);
    return () => window.removeEventListener('keydown', focusBox);
  }, []);

  /* ----- Filter panel ----- */

  const place = useRef({ left: 0, top: 0 });
  const openPanel = (group: GroupId | 'all', leaveOut = false) => {
    const opener = document.querySelector(`.finder .tools [data-group="${group}"]`) || document.querySelector('.finder .tools');
    const r = opener!.getBoundingClientRect();
    place.current = { left: Math.max(16, Math.min(r.left, window.innerWidth - 480)), top: Math.max(16, Math.min(r.bottom + 6, window.innerHeight * 0.3)) };
    panelPushed.current = false;
    setPanel({ group, leaveOut });
  };
  useEffect(() => {
    if (panel) dialog.current?.showModal();
  }, [panel]);

  const toggleOurs = () => {
    if (filters.services.length) update({ services: [] });
    else if (savedServices().length) update({ services: savedServices() });
    else openPanel('services');
  };

  /* ----- Pick for us ----- */

  const pick = async () => {
    setPicking(true);
    try {
      const key = signature;
      if (pool.current.key !== key) {
        const gather = async (f: Filters) => {
          const source = createFeed(searched, { ...f, sort: 'votes' }, row?.params);
          const items: any[] = [];
          for (let i = 0; i < PICK_BATCHES; i++) {
            const batch = await source.next();
            items.push(...batch.items);
            if (batch.done) break;
          }
          return items.filter((i) => i.poster_path);
        };
        let items = await gather({ ...filters, rating: filters.rating || '7', language: filters.language || 'en' });
        let note = [!filters.rating && 'We pick titles rated 7+.', !filters.language && 'We pick English titles unless you choose a language.'].filter(Boolean).join(' ');
        if (!items.length) { items = await gather(filters); note = 'Nothing here is rated 7+ in English, so we picked from everything that fits.'; }
        pool.current = { key, items, note };
      }
      const { items, note } = pool.current;
      const idOf = (i: any) => `${i.media_type}-${i.id}`;
      let left = items.filter((i) => !pickedBefore.current.has(idOf(i)));
      if (!left.length) { pickedBefore.current.clear(); left = items.length > 1 && picked ? items.filter((i) => idOf(i) !== idOf(picked.item)) : items; }
      const item = left[Math.floor(Math.random() * left.length)];
      if (!item) { setPicked(null); return; }
      pickedBefore.current.add(idOf(item));
      const details = await getDetails(item).catch(() => null);
      setPicked({ item, details, note });
      requestAnimationFrame(() => { pickHeading.current?.focus({ preventScroll: true }); pickHeading.current?.closest('section')?.scrollIntoView({ block: 'nearest' }); });
    } catch (e) {
      console.error('Could not pick a title:', e);
      setError('We could not pick a title. Check your connection and try again.');
    } finally {
      setPicking(false);
    }
  };

  const pickCard = () => {
    if (!picked) return null;
    const { item, details, note } = picked;
    const title = nameOf(item);
    const seasons = details?.number_of_seasons;
    const length = item.media_type === 'tv' ? seasons && `${seasons} season${seasons === 1 ? '' : 's'}` : details?.runtime && `${details.runtime} min`;
    const providers: any[] = details?.['watch/providers']?.results?.US?.flatrate || [];
    const main = SERVICES.filter((s) => providers.some((p) => s.ids.includes(p.provider_id))).map((s) => s.name);
    const on = (main.length ? main : providers.map((p) => p.provider_name as string)).slice(0, 3);
    const watch = `/watch?type=${item.media_type}&id=${item.id}&title=${encodeURIComponent(title)}${item.media_type === 'tv' ? '&season=1&episode=1' : ''}`;
    return (
      <section className="pick" aria-label="Our pick">
        <img src={getImageUrl(item.poster_path, 'w342')} alt="" width="342" height="513" />
        <div className="pick-body">
          <h2 ref={pickHeading} tabIndex={-1}>{title}</h2>
          <p className="facts">{[yearOf(item), length, `rated ${Number(item.vote_average).toFixed(1)}`].filter(Boolean).join(', ')}{on.length > 0 && <><br />On {on.join(', ')}</>}</p>
          <p className="over">{item.overview}</p>
          {note && <p className="msg">{note}</p>}
          <div className="row">
            <a className="btn main" href={createUrl(watch)}>Watch this</a>
            <button type="button" className="btn" disabled={picking} onClick={pick}><Icon name="mix" />Another one</button>
            <a className="btn" href={detailsUrl(item)}>Details</a>
            <button type="button" className="btn" onClick={() => setPicked(null)}>Close</button>
          </div>
        </div>
      </section>
    );
  };

  /* ----- Page ----- */

  const narrow = filters.genreMatch === 'any' || results.length < 4 ? [] : GENRES
    .filter((g) => !filters.genres.includes(g.id) && (filters.type === 'all' ? g.movie && g.tv : g[filters.type]))
    .map((g) => ({ g, n: results.filter((r) => r.genre_ids?.includes(g[r.media_type as 'movie' | 'tv'])).length }))
    .filter(({ n }) => n > 1 && n < results.length)
    .sort((a, b) => b.n - a.n).slice(0, 4);
  const count = total !== null ? countOf(total, filters.type) : results.length ? `${results.length}${done ? '' : '+'} ${countOf(2, filters.type).slice(2)}` : '';
  const heading = customised ? (count || (loading ? 'Searching…' : '')) : 'Popular right now';
  const notes = skippedNotes(filters);
  const timeLabel = chips.find((c) => c.key === 'time' || c.key === 'length')?.label;
  const pickButton = (className: string) => (
    <button type="button" className={`btn main ${className}`} disabled={picking} onClick={pick}><Icon name="mix" />{picking ? 'Picking…' : 'Pick for us'}</button>
  );

  return (
    <div className="finder">
      <div className="finder-bar">
        <div className="inner">
          <div className="top">
            <div className="box" role="search">
              <Icon name="find" />
              <input
                ref={box} type="text" value={query} autoComplete="off" enterKeyHint="search"
                aria-label={streams ? 'Search streams' : 'Search, or type filters'} placeholder={streams ? 'Search streams' : 'Try “scary under 100”'}
                role="combobox" aria-expanded={listOpen} aria-controls="finder-options" aria-autocomplete="list"
                aria-activedescendant={listOpen && options[active] ? `finder-option-${active}` : undefined}
                onChange={(e) => { setQuery(e.target.value); setListOpen(true); }}
                onFocus={() => setListOpen(true)} onClick={() => setListOpen(true)} onBlur={() => setListOpen(false)} onKeyDown={onBoxKey}
              />
              {listOpen && (
                <ul id="finder-options" className="options" role="listbox" aria-label="Suggestions" onMouseDown={(e) => e.preventDefault()}>
                  {options.map((o, i) => (
                    <li key={`${o.hint}-${o.label}-${i}`} id={`finder-option-${i}`} role="option" aria-selected={i === active} onClick={() => choose(o)}>
                      <span>{o.label}</span><small>{o.hint}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {!streams && pickButton('desk')}
          </div>

          <div className="tools" role="group" aria-label="Filters">
            <select className="btn desk" aria-label="Movies or shows" value={filters.type} onChange={(e) => update({ type: e.target.value as Filters['type'] })}>
              {Object.entries(TYPES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            {!streams && (
              <>
                <button type="button" className="btn desk" data-group="genre" onClick={() => openPanel('genre')}>Genre<Icon name="down" /></button>
                <button type="button" className={`btn ${timeLabel ? 'set' : ''}`} data-group="time" onClick={() => openPanel('time')}><Icon name="time" />{timeLabel || 'Time'}</button>
                <button type="button" className="btn" data-group="services" aria-pressed={filters.services.length > 0} onClick={toggleOurs}><Icon name={filters.services.length ? 'ok' : 'tv'} />Our services</button>
                <button type="button" className="btn" data-group="all" onClick={() => openPanel('all')}><Icon name="all" /><span>All filters{chips.length ? ` (${chips.length})` : ''}</span></button>
                {pickButton('phone')}
              </>
            )}
            {!home && <button type="button" className="btn streams" aria-pressed={streams} title="Show torrent streams" onClick={() => setStreams(!streams)}>Streams</button>}
          </div>

          {customised && !streams && (
            <div className="row tokens" role="group" aria-label="Filters in use">
              {row && <span className="tok"><span>Row: {row.title}</span><button type="button" aria-label={`Remove row ${row.title}`} onClick={() => setRow(null)}><Icon name="x" /></button></span>}
              {searched && (
                <span className="tok">
                  <button type="button" aria-label={`Change the search for ${searched}`} onClick={() => { setQuery(searched); box.current?.focus(); }}>Title has “{searched}”</button>
                  <button type="button" aria-label={`Remove the search for ${searched}`} onClick={() => setSearched('')}><Icon name="x" /></button>
                </span>
              )}
              {chips.map((c) => (
                <span key={c.key} className={`tok ${c.negative ? 'no' : ''}`}>
                  <button type="button" aria-label={`Change ${c.label}`} onClick={() => openPanel(groupOf(c), c.negative)}>{c.label}</button>
                  <button type="button" aria-label={`Remove ${c.label}`} onClick={() => { update(c.remove); box.current?.closest('.finder')?.querySelector<HTMLElement>('.tools [data-group="all"]')?.focus(); }}><Icon name="x" /></button>
                </span>
              ))}
              <button type="button" className="btn" onClick={clearAll}>Clear all</button>
            </div>
          )}
        </div>
      </div>

      <div className="inner page">
        {streams ? <TorrentResults query={searched} category={filters.type === 'tv' ? 'TV' : 'Movies'} /> : (
          <>
            {pickCard()}
            {!customised && (
              <div className="suggest">
                <p>Start with a mood</p>
                <div className="row">
                  {MOODS.map(([label, mix]) => <button key={label} type="button" className="btn" onClick={() => update({ ...mix, language: 'en' })}>{label}</button>)}
                </div>
              </div>
            )}
            {customised && narrow.length > 0 && (
              <div className="suggest">
                <p>Narrow it down</p>
                <div className="row">
                  {narrow.map(({ g }) => <button key={g.id} type="button" className="btn" onClick={() => update({ genres: [...filters.genres, g.id] })}>{g.label}</button>)}
                  <button type="button" className="btn" onClick={() => openPanel('genre', true)}>Leave something out</button>
                </div>
              </div>
            )}

            {showLists ? (
              <>
                {error && <p className="msg" role="alert">{error}</p>}
                <HomeLists initial={home} type={filters.type as 'movie' | 'tv'} onMix={(more) => { setFilters(fromQuery(new URLSearchParams(more)).filters); window.scrollTo({ top: 0 }); }} />
              </>
            ) : (
              <section aria-label="Results">
                <div className="head">
                  <h2>{heading}</h2>
                  <label>Sort{' '}
                    <select className="btn" value={filters.sort} onChange={(e) => update({ sort: e.target.value as SearchSort })}>
                      {Object.entries(SORTS).map(([id, label]) => (
                        <option key={id} value={id}>{id === 'popular' && searched && !filters.people.length ? 'Best match' : label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {notes.map((n) => <p key={n} className="msg">{n}</p>)}
                <ul className="grid">
                  {results.map((item) => <ResultCard key={`${item.media_type}-${item.id}`} item={item} />)}
                  {loading && Array.from({ length: 12 }).map((_, i) => <li key={`s-${i}`} className="card" aria-hidden="true"><span className="no-poster" /></li>)}
                </ul>

                {!loading && !error && done && results.length < 4 && (
                  <div className="empty">
                    <h3>{results.length ? `Only ${countOf(results.length, filters.type)} ${results.length === 1 ? 'fits' : 'fit'}` : 'Nothing fits all of this'}</h3>
                    {chips.length > 0 ? (
                      <>
                        <p>Change one thing to see more titles.</p>
                        <div className="row">
                          {fixes.filter((x) => fixCounts[x.key] !== 0).map((x) => (
                            <button key={x.key} type="button" className="btn" onClick={() => update(x.patch)}>{x.label}{fixCounts[x.key] ? ` (${countOf(fixCounts[x.key], filters.type)})` : ''}</button>
                          ))}
                          <button type="button" className="btn" onClick={clearAll}>Clear all</button>
                        </div>
                      </>
                    ) : !results.length && <p>Check the spelling, or try fewer words.</p>}
                  </div>
                )}
                {!loading && !error && !done && (
                  <button type="button" className="btn more" onClick={loadMore}>{results.length ? 'Show more' : 'Keep looking'}</button>
                )}
                {error && (
                  <div className="empty" role="alert">
                    <p>{error}</p>
                    <button type="button" className="btn" onClick={loadMore}>Try again</button>
                  </div>
                )}
                <div ref={sentinel} className="h-px" />
              </section>
            )}
          </>
        )}
        <div className="sr-only" role="status">{!showLists && !loading && !streams ? count || 'Nothing fits' : ''}</div>
      </div>

      {panel && (
        <dialog
          ref={dialog} className={panel.group === 'all' ? 'all' : 'one'} aria-labelledby="finder-panel-title" onClose={() => setPanel(null)}
          style={{ '--left': `${place.current.left}px`, '--top': `${place.current.top}px` } as React.CSSProperties}
          onMouseDown={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
        >
          <div className="panel">
            <div className="panel-head">
              <h2 id="finder-panel-title">{panel.group === 'all' ? 'All filters' : GROUPS[panel.group].title}</h2>
              <button type="button" className="btn" aria-label="Close filters" onClick={() => dialog.current?.close()}><Icon name="x" /></button>
            </div>
            <div className="panel-body">
              <SearchFilters filters={filters} vocabulary={vocabulary} onChange={update} inUse={chips} only={panel.group === 'all' ? undefined : panel.group} leaveOut={panel.leaveOut} />
            </div>
            <div className="panel-foot">
              <button type="button" className="btn" onClick={() => (panel.group === 'all' ? clearAll() : update({ ...clearGroup(panel.group), ...(panel.group === 'type' ? { type: blank.type } : {}) }))}>Clear</button>
              <button type="button" className="btn main" onClick={() => dialog.current?.close()}>
                {showLists || loading ? 'Done' : results.length ? `Show ${count}` : 'Nothing fits. See what to change'}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
