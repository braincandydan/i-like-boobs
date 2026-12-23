// Search page filters: the state shape, its URL form, and how it maps to TMDB /discover params.
// Homepage rows are described with the same shape, so "See all" can open any row as a search.

import { FAME, type MediaType } from './browseState';
import type { TMDBFilters } from './supabase';

export interface Named {
  id: number;
  name: string;
}

export type Role = 'any' | 'actor' | 'director' | 'writer';
export interface PersonFilter extends Named {
  role: Role;
}

export type Match = 'all' | 'any';
export type SearchSort = 'popular' | 'rating' | 'votes' | 'newest' | 'oldest' | 'title';

export interface SearchFilters {
  type: 'all' | MediaType;
  genres: string[];
  notGenres: string[];
  genreMatch: Match;
  people: PersonFilter[];
  peopleMatch: Match;
  services: string[]; // SERVICES keys, or a raw TMDB provider ID for anything else
  access: '' | 'sub' | 'free' | 'buy';
  studios: Named[];
  networks: Named[];
  keywords: Named[];
  notKeywords: Named[];
  keywordMatch: Match;
  from: string; // years
  to: string;
  rating: string;
  fame: string;
  length: string;
  under: string; // minutes
  over: string;
  cert: string;
  language: string;
  country: string;
  status: string;
  sort: SearchSort;
}

export const EMPTY_FILTERS: SearchFilters = {
  type: 'all', genres: [], notGenres: [], genreMatch: 'all', people: [], peopleMatch: 'all',
  services: [], access: '', studios: [], networks: [], keywords: [], notKeywords: [], keywordMatch: 'any',
  from: '', to: '', rating: '', fame: '', length: '', under: '', over: '', cert: '', language: '', country: '', status: '', sort: 'popular',
};

// TMDB uses different genre IDs for movies and TV, and some genres exist for only one of them.
export interface Genre {
  id: string;
  label: string;
  movie?: number;
  tv?: number;
  tvTopic?: number; // keyword ID, used to leave the genre out of TV, which has no such genre
}

export const GENRES: Genre[] = [
  { id: 'action', label: 'Action', movie: 28, tv: 10759 },
  { id: 'adventure', label: 'Adventure', movie: 12, tv: 10759 },
  { id: 'animation', label: 'Animation', movie: 16, tv: 16 },
  { id: 'comedy', label: 'Comedy', movie: 35, tv: 35 },
  { id: 'crime', label: 'Crime', movie: 80, tv: 80 },
  { id: 'documentary', label: 'Documentary', movie: 99, tv: 99 },
  { id: 'drama', label: 'Drama', movie: 18, tv: 18 },
  { id: 'family', label: 'Family', movie: 10751, tv: 10751 },
  { id: 'fantasy', label: 'Fantasy', movie: 14, tv: 10765 },
  { id: 'history', label: 'History', movie: 36, tvTopic: 282633 },
  { id: 'horror', label: 'Horror', movie: 27, tvTopic: 315058 },
  { id: 'kids', label: 'Kids', tv: 10762 },
  { id: 'music', label: 'Music', movie: 10402, tvTopic: 283297 },
  { id: 'mystery', label: 'Mystery', movie: 9648, tv: 9648 },
  { id: 'news', label: 'News', tv: 10763 },
  { id: 'reality', label: 'Reality', tv: 10764 },
  { id: 'romance', label: 'Romance', movie: 10749, tvTopic: 9840 },
  { id: 'scifi', label: 'Sci-Fi', movie: 878, tv: 10765 },
  { id: 'soap', label: 'Soap', tv: 10766 },
  { id: 'talk', label: 'Talk show', tv: 10767 },
  { id: 'thriller', label: 'Thriller', movie: 53, tvTopic: 316362 },
  { id: 'tv-movie', label: 'TV movie', movie: 10770 },
  { id: 'war', label: 'War', movie: 10752, tv: 10768 },
  { id: 'western', label: 'Western', movie: 37, tv: 37 },
];
export const genreById = (id: string) => GENRES.find((g) => g.id === id);
/** Left-out genres that TV can only recognise by topic. */
export const tvTopicsOut = (f: SearchFilters) => f.notGenres.map(genreById).filter((g): g is Genre => !!g?.tvTopic);

// Major US services. Some have several TMDB provider IDs (plans/renames); any of them counts.
export const SERVICES: { key: string; name: string; ids: number[] }[] = [
  { key: 'netflix', name: 'Netflix', ids: [8, 1796] },
  { key: 'prime', name: 'Prime Video', ids: [9, 119] },
  { key: 'disney', name: 'Disney+', ids: [337] },
  { key: 'max', name: 'HBO Max', ids: [1899, 384] },
  { key: 'hulu', name: 'Hulu', ids: [15] },
  { key: 'apple', name: 'Apple TV', ids: [350] },
  { key: 'paramount', name: 'Paramount+', ids: [531, 2303, 2616] },
  { key: 'peacock', name: 'Peacock', ids: [386, 387] },
];

export const serviceIds = (keys: string[]): number[] =>
  keys.flatMap((k) => SERVICES.find((s) => s.key === k)?.ids ?? (Number(k) ? [Number(k)] : []));

export const ACCESS: Record<string, { label: string; types: string[] }> = {
  sub: { label: 'With a subscription', types: ['flatrate'] },
  free: { label: 'Free', types: ['free', 'ads'] },
  buy: { label: 'Rent or buy', types: ['rent', 'buy'] },
};
const DEFAULT_ACCESS = ['flatrate', 'free', 'ads'];
export const accessTypes = (f: SearchFilters) => ACCESS[f.access]?.types ?? DEFAULT_ACCESS;

export const LENGTHS: Record<string, { label: string; hint: string } & Record<MediaType, [number, number]>> = {
  short: { label: 'Short', hint: 'Movies under 95 min, episodes under 35', movie: [1, 94], tv: [1, 34] },
  medium: { label: 'Medium', hint: 'Movies 95\u2013130 min, episodes 35\u201355', movie: [95, 130], tv: [35, 55] },
  long: { label: 'Long', hint: 'Movies over 130 min, episodes over 55', movie: [131, 600], tv: [56, 300] },
};

/** Chosen minutes as an inclusive range. Movies under 40 minutes are shorts, so only a short limit finds them. */
export function minuteRange(f: SearchFilters, type: MediaType): [number, number] | null {
  const under = Number(f.under);
  const over = Number(f.over);
  if (!under && !over) return null;
  return [over || (type === 'movie' && under > 60 ? 40 : 1), under ? under - 1 : 1000];
}

export const STATUSES: Record<string, { label: string; param: Record<string, string> }> = {
  returning: { label: 'Still running', param: { with_status: '0' } },
  ended: { label: 'Finished', param: { with_status: '3' } },
  mini: { label: 'Miniseries', param: { with_type: '2' } },
};

export const CERTS = ['G', 'PG', 'PG-13', 'R', 'NC-17'];
export const RATINGS = ['6', '7', '8'];
export const ROLES: Record<Role, string> = { any: 'Any role', actor: 'Actor', director: 'Director', writer: 'Writer' };
export const SORTS: Record<SearchSort, string> = {
  popular: 'Most popular', rating: 'Highest rated', votes: 'Most seen',
  newest: 'Newest', oldest: 'Oldest', title: 'Title A\u2013Z',
};

export const DECADES = [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950];

export const roleForDepartment = (department?: string): Role =>
  ({ Acting: 'actor', Directing: 'director', Writing: 'writer' } as Record<string, Role>)[department || ''] || 'any';

/** Minimum votes before a rating means anything, used when sorting by or filtering on rating. */
export const VOTE_FLOOR: Record<MediaType, number> = { movie: 150, tv: 50 };

export const today = () => new Date().toISOString().slice(0, 10);

/** A usable year, or '' while it's blank or half typed. */
export const validYear = (y: string) => (/^(18|19|20)\d\d$/.test(y) ? y : '');

export function voteRange(f: SearchFilters, type: MediaType): [number, number | undefined] {
  const [min, max] = FAME[f.fame]?.[type] ?? [0];
  const floor = f.rating || f.sort === 'rating' ? VOTE_FLOOR[type] : 0;
  // A "few have seen it" range can sit below the floor, so never lift the minimum past the maximum
  return [max && max <= floor ? min : Math.max(min, floor), max];
}

/** Genre IDs for a media type. `missing` lists chosen genres that type doesn't have. */
export function genreIds(ids: string[], type: MediaType) {
  const chosen = ids.map(genreById).filter((g): g is Genre => !!g);
  return {
    ids: Array.from(new Set(chosen.map((g) => g[type]).filter((id): id is number => !!id))),
    missing: chosen.filter((g) => !g[type]).map((g) => g.label),
  };
}

/** Why a media type can't have any results with these filters, or null if it can. */
export function impossibleReason(f: SearchFilters, type: MediaType): string | null {
  const { ids, missing } = genreIds(f.genres, type);
  if (missing.length && (f.genreMatch === 'all' || ids.length === 0)) {
    return type === 'tv'
      ? `TMDB has no ${missing.join(' or ')} genre for TV. Try it as a topic instead.`
      : `${missing.join(' and ')} only applies to TV.`;
  }
  if (type === 'movie' && f.networks.length) return 'TV networks only apply to TV shows.';
  if (type === 'movie' && f.status) return 'Show status only applies to TV shows.';
  if (type === 'tv' && f.cert) return 'Age ratings are only available for movies.';
  return null;
}

/** TV has no Horror, Thriller, Romance, History or Music genre on TMDB, so ask for the topic instead. */
export function forShows(f: SearchFilters): SearchFilters {
  if (f.type !== 'tv') return f;
  const topics = f.genres.map(genreById).filter((g): g is Genre => !!g?.tvTopic && !f.keywords.some((k) => k.id === g.tvTopic));
  if (!topics.length) return f;
  return {
    ...f,
    genres: f.genres.filter((id) => !genreById(id)?.tvTopic),
    keywords: [...f.keywords, ...topics.map((g) => ({ id: g.tvTopic!, name: g.label }))],
  };
}

/** TMDB /discover params. People are handled separately (see searchEngine), as TV discover has no people filter. */
export function toDiscoverParams(f: SearchFilters, type: MediaType): TMDBFilters {
  const p: Record<string, any> = {};
  const date = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  const join = (items: Named[], match: Match) => items.map((i) => i.id).join(match === 'all' ? ',' : '|');

  const genres = genreIds(f.genres, type).ids;
  if (genres.length) p.with_genres = genres.join(f.genreMatch === 'all' ? ',' : '|');
  const notGenres = genreIds(f.notGenres, type).ids;
  if (notGenres.length) p.without_genres = notGenres.join(',');
  if (f.studios.length) p.with_companies = join(f.studios, 'any');
  if (f.networks.length) p.with_networks = join(f.networks, 'any');
  if (f.keywords.length) p.with_keywords = join(f.keywords, f.keywordMatch);
  const notKeywords = [...f.notKeywords.map((k) => k.id), ...(type === 'tv' ? tvTopicsOut(f).map((g) => g.tvTopic) : [])];
  if (notKeywords.length) p.without_keywords = notKeywords.join(',');

  if (f.services.length || f.access) {
    if (f.services.length) p.with_watch_providers = serviceIds(f.services).join('|');
    p.watch_region = 'US';
    p.with_watch_monetization_types = accessTypes(f).join('|');
  }

  const from = validYear(f.from);
  const to = validYear(f.to);
  if (from) p[`${date}.gte`] = `${from}-01-01`;
  if (to) p[`${date}.lte`] = `${to}-12-31`;
  else if (f.sort === 'newest') p[`${date}.lte`] = today();

  if (f.rating) p['vote_average.gte'] = Number(f.rating);
  const [minVotes, maxVotes] = voteRange(f, type);
  if (minVotes) p['vote_count.gte'] = minVotes;
  if (maxVotes) p['vote_count.lte'] = maxVotes;

  const length = minuteRange(f, type) ?? LENGTHS[f.length]?.[type];
  if (length) {
    p['with_runtime.gte'] = length[0];
    p['with_runtime.lte'] = length[1];
  }
  if (f.cert) {
    p.certification = f.cert;
    p.certification_country = 'US';
    if (f.cert === 'NC-17') p.include_adult = true; // only returned when adult content is included
  }
  if (f.language) p.with_original_language = f.language;
  if (f.country) p.with_origin_country = f.country;
  if (type === 'tv' && f.status) Object.assign(p, STATUSES[f.status]?.param);

  p.sort_by = {
    popular: 'popularity.desc', rating: 'vote_average.desc', votes: 'vote_count.desc',
    newest: `${date}.desc`, oldest: `${date}.asc`, title: type === 'movie' ? 'title.asc' : 'name.asc',
  }[f.sort];
  return p as TMDBFilters;
}

/* ---------- URL ---------- */

const clean = (name: string) => name.replace(/[|~]/g, ' ');
const packNamed = (items: Named[]) => items.map((i) => `${i.id}~${clean(i.name)}`).join('|');
const unpackNamed = (value: string | null): Named[] =>
  (value || '').split('|').map((part) => {
    const [id, name] = part.split('~');
    return { id: Number(id), name: name || `#${id}` };
  }).filter((i) => i.id > 0);
const list = (value: string | null) => (value || '').split(',').filter(Boolean);
const oneOf = (value: string | null, valid: Record<string, unknown>) => (value && Object.hasOwn(valid, value) ? value : '');

// Sort values and numeric genre IDs used by links saved before this page was redesigned
const OLD_SORTS: Record<string, SearchSort> = {
  'rating.desc': 'rating', 'year.desc': 'newest', 'year.asc': 'oldest', 'title.asc': 'title',
};
const parseGenres = (value: string | null) =>
  list(value).map((v) => genreById(v)?.id ?? GENRES.find((g) => g.movie === Number(v) || g.tv === Number(v))?.id)
    .filter((id): id is string => !!id);

export function toQuery(filters: Partial<SearchFilters>, q = ''): URLSearchParams {
  const f = { ...EMPTY_FILTERS, ...filters };
  const values: Record<string, string> = {
    q: q.trim(),
    type: f.type === 'all' ? '' : f.type,
    genres: f.genres.join(','),
    not_genres: f.notGenres.join(','),
    genre_match: f.genres.length > 1 && f.genreMatch === 'any' ? 'any' : '',
    people: f.people.map((p) => `${p.id}~${p.role}~${clean(p.name)}`).join('|'),
    people_match: f.people.length > 1 && f.peopleMatch === 'any' ? 'any' : '',
    providers: f.services.join(','),
    access: f.access,
    studios: packNamed(f.studios),
    networks: packNamed(f.networks),
    about: packNamed(f.keywords),
    not_about: packNamed(f.notKeywords),
    about_match: f.keywords.length > 1 && f.keywordMatch === 'all' ? 'all' : '',
    start_year: f.from, end_year: f.to, rating: f.rating, fame: f.fame, length: f.length, max_min: f.under, min_min: f.over,
    cert: f.cert, lang: f.language, country: f.country, status: f.status,
    sort: f.sort === 'popular' ? '' : f.sort,
  };
  return new URLSearchParams(Object.entries(values).filter(([, v]) => v));
}

export function fromQuery(p: URLSearchParams): { q: string; filters: SearchFilters } {
  const type = p.get('type');
  const sort = p.get('sort') || '';
  return {
    q: p.get('q') || '',
    filters: {
      type: type === 'movie' || type === 'tv' ? type : 'all',
      genres: parseGenres(p.get('genres')),
      notGenres: parseGenres(p.get('not_genres')),
      genreMatch: p.get('genre_match') === 'any' ? 'any' : 'all',
      people: (p.get('people') || '').split('|').map((part) => {
        const [id, role, name] = part.split('~');
        return { id: Number(id), role: (Object.hasOwn(ROLES, role || '') ? role : 'any') as Role, name: name || `#${id}` };
      }).filter((i) => i.id > 0),
      peopleMatch: p.get('people_match') === 'any' ? 'any' : 'all',
      services: list(p.get('providers')).filter((k) => serviceIds([k]).length > 0),
      access: oneOf(p.get('access'), ACCESS) as SearchFilters['access'],
      studios: unpackNamed(p.get('studios')),
      networks: unpackNamed(p.get('networks')),
      keywords: unpackNamed(p.get('about')),
      notKeywords: unpackNamed(p.get('not_about')),
      keywordMatch: p.get('about_match') === 'all' ? 'all' : 'any',
      from: validYear(p.get('start_year') || ''),
      to: validYear(p.get('end_year') || ''),
      rating: Number(p.get('rating')) > 0 ? String(Number(p.get('rating'))) : '',
      fame: oneOf(p.get('fame'), FAME),
      length: oneOf(p.get('length'), LENGTHS),
      under: Number(p.get('max_min')) > 0 ? String(Number(p.get('max_min'))) : '',
      over: Number(p.get('min_min')) > 0 ? String(Number(p.get('min_min'))) : '',
      cert: p.get('cert') || '',
      language: p.get('lang') || '',
      country: p.get('country') || '',
      status: oneOf(p.get('status'), STATUSES),
      sort: Object.hasOwn(SORTS, sort) ? (sort as SearchSort) : OLD_SORTS[sort] || 'popular',
    },
  };
}

/* ---------- Active filters, shown as removable chips ---------- */

export interface ActiveFilter {
  key: string;
  label: string;
  negative?: boolean;
  remove: Partial<SearchFilters>;
}

export function activeFilters(f: SearchFilters, serviceNames: Record<string, string> = {}, regionName = (kind: 'language' | 'region', code: string) => code): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  const without = <K extends keyof SearchFilters>(key: K, i: number) =>
    ({ [key]: (f[key] as unknown[]).filter((_, j) => j !== i) }) as Partial<SearchFilters>;
  const add = (key: string, label: string, remove: Partial<SearchFilters>, negative = false) => out.push({ key, label, remove, negative });

  if (f.genres.length > 1 && f.genreMatch === 'any') add('g-any', f.genres.map((g) => genreById(g)?.label || g).join(' or '), { genres: [], genreMatch: 'all' });
  else f.genres.forEach((g, i) => add(`g-${g}`, genreById(g)?.label || g, without('genres', i)));
  f.notGenres.forEach((g, i) => add(`ng-${g}`, `No ${genreById(g)?.label || g}`, without('notGenres', i), true));
  f.people.forEach((p, i) => add(`p-${p.id}-${p.role}`, p.role === 'any' ? p.name : `${ROLES[p.role]}: ${p.name}`, without('people', i)));
  if (f.services.length) add('s', `On ${f.services.map((s) => SERVICES.find((x) => x.key === s)?.name || serviceNames[s] || 'service').join(' or ')}`, { services: [] });
  if (f.access) add('access', ACCESS[f.access].label, { access: '' });
  f.studios.forEach((s, i) => add(`c-${s.id}`, s.name, without('studios', i)));
  f.networks.forEach((n, i) => add(`n-${n.id}`, n.name, without('networks', i)));
  f.keywords.forEach((k, i) => add(`k-${k.id}`, `About: ${k.name}`, without('keywords', i)));
  f.notKeywords.forEach((k, i) => add(`nk-${k.id}`, `Not about ${k.name}`, without('notKeywords', i), true));
  const from = validYear(f.from);
  const to = validYear(f.to);
  if (from || to) add('years', from === to ? from : from && to ? `${from}\u2013${to}` : from ? `Since ${from}` : `Up to ${to}`, { from: '', to: '' });
  if (f.rating) add('rating', `Rated ${f.rating}+`, { rating: '' });
  if (f.fame) add('fame', FAME[f.fame].label, { fame: '' });
  if (f.under || f.over) add('time', [f.over && `Over ${f.over} min`, f.under && `Under ${f.under} min`].filter(Boolean).join(', '), { under: '', over: '' });
  if (f.length) add('length', LENGTHS[f.length].label, { length: '' });
  if (f.cert) add('cert', `Rated ${f.cert}`, { cert: '' });
  if (f.language) add('lang', `In ${regionName('language', f.language)}`, { language: '' });
  if (f.country) add('country', `From ${regionName('region', f.country)}`, { country: '' });
  if (f.status) add('status', STATUSES[f.status].label, { status: '' });
  return out;
}

/** Split an admin row's saved TMDB filters into editable filters plus `rest`, the raw params the page has no control for. */
export function fromTmdbFilters(raw: TMDBFilters): { filters: SearchFilters; rest: Record<string, any> } {
  const { media_type, ...rest } = raw as Record<string, any>;
  const type: MediaType = media_type === 'tv' ? 'tv' : 'movie';
  const filters: SearchFilters = { ...EMPTY_FILTERS, type };
  const take = (key: string) => { const v = rest[key]; delete rest[key]; return v; };

  if (rest.with_genres) {
    const text = Array.isArray(rest.with_genres) ? rest.with_genres.join(',') : String(rest.with_genres);
    const ids = text.split(/[,|]/).map(Number);
    const slugs = ids.map((id) => GENRES.find((g) => g[type] === id)?.id);
    if (slugs.every(Boolean)) {
      filters.genres = slugs as string[];
      filters.genreMatch = text.includes('|') ? 'any' : 'all';
      take('with_genres');
    }
  }
  if (rest['vote_average.gte']) filters.rating = String(take('vote_average.gte'));
  if (rest.certification && type === 'movie') filters.cert = take('certification');

  const year = take(type === 'movie' ? 'primary_release_year' : 'first_air_date_year');
  if (year) filters.from = filters.to = String(year);
  const date = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  // Only whole-year ranges fit the year boxes; anything finer stays as a raw param
  if (/-01-01$/.test(rest[`${date}.gte`] || '')) filters.from = take(`${date}.gte`).slice(0, 4);
  if (/-12-31$/.test(rest[`${date}.lte`] || '')) filters.to = take(`${date}.lte`).slice(0, 4);

  const sorts: Record<string, SearchSort> = {
    'popularity.desc': 'popular', 'vote_average.desc': 'rating', 'vote_count.desc': 'votes',
    'primary_release_date.desc': 'newest', 'release_date.desc': 'newest', 'first_air_date.desc': 'newest',
  };
  if (sorts[rest.sort_by]) filters.sort = sorts[take('sort_by')];
  Object.keys(rest).forEach((k) => {
    if (rest[k] === '' || rest[k] == null || (Array.isArray(rest[k]) && !rest[k].length)) delete rest[k];
  });
  return { filters, rest };
}
