// Runs a search. There are two ways to get results:
//  - DiscoverFeed: TMDB does the filtering. Used when there's no text and nobody chosen.
//  - CandidateFeed: start from a list (text matches, or someone's credits) and filter it here,
//    because TMDB can't combine text with filters, can't filter TV by person, and can't tell
//    a director from any other crew member.

import { discoverWithFilters, fetchFromTMDB, getPersonCombinedCredits } from './tmdb';
import { mapLimit } from '../data/browseVocabulary';
import type { MediaType } from './browseState';
import {
  type SearchFilters, type SearchSort, type PersonFilter, LENGTHS, STATUSES,
  accessTypes, genreIds, impossibleReason, minuteRange, serviceIds, tvTopicsOut, toDiscoverParams, today, validYear, voteRange,
} from './searchFilters';

const PAGE = 20;
const MAX_TMDB_PAGE = 500;

export interface SearchBatch {
  items: any[];
  total: number | null; // null when it can't be known without checking every title
  done: boolean;
}

export interface SearchFeed {
  next(): Promise<SearchBatch>;
}

const typesFor = (f: SearchFilters): MediaType[] => (f.type === 'all' ? ['movie', 'tv'] : [f.type]);
const possibleTypes = (f: SearchFilters) => typesFor(f).filter((t) => !impossibleReason(f, t));
const keyOf = (item: any) => `${item.media_type}-${item.id}`;
const dateOf = (item: any): string => item.release_date || item.first_air_date || '';
const titleOf = (item: any): string => item.title || item.name || '';

function compare(a: any, b: any, sort: SearchSort): number {
  switch (sort) {
    case 'rating': return (b.vote_average || 0) - (a.vote_average || 0);
    case 'votes': return (b.vote_count || 0) - (a.vote_count || 0);
    case 'newest': return dateOf(b).localeCompare(dateOf(a));
    case 'oldest': return (dateOf(a) || '9999').localeCompare(dateOf(b) || '9999');
    case 'title': return titleOf(a).localeCompare(titleOf(b));
    default: return (b.popularity || 0) - (a.popularity || 0);
  }
}

interface Source {
  type: MediaType;
  params: Record<string, any>;
  page: number;
  totalPages: number;
  total: number;
  buffer: any[];
}

/** Movies and TV are separate TMDB queries, so merge the two sorted streams into one sorted list. */
class DiscoverFeed implements SearchFeed {
  private sources: Source[];
  private seen = new Set<string>();
  private pending: any[] = []; // kept across a failed request so a retry loses nothing

  constructor(private f: SearchFilters, extra: Record<string, any>) {
    this.sources = possibleTypes(f).map((type) => {
      const own = toDiscoverParams(f, type) as Record<string, any>;
      const params = { ...extra, ...own };
      if (extra.sort_by && f.sort === 'popular') params.sort_by = extra.sort_by;
      if (extra.without_genres && own.without_genres) params.without_genres = `${extra.without_genres},${own.without_genres}`;
      return { type, params, page: 0, totalPages: 1, total: 0, buffer: [] };
    });
  }

  private async fill(s: Source) {
    while (!s.buffer.length && s.page < s.totalPages) {
      const data = await discoverWithFilters(s.type, s.params, s.page + 1);
      s.page++;
      s.totalPages = Math.min(data.total_pages, MAX_TMDB_PAGE);
      s.total = data.total_results;
      s.buffer = data.results.map((r) => ({ ...r, media_type: s.type })).filter((r) => !this.seen.has(keyOf(r)));
      s.buffer.forEach((r) => this.seen.add(keyOf(r)));
    }
  }

  async next(): Promise<SearchBatch> {
    while (this.pending.length < PAGE) {
      await Promise.all(this.sources.map((s) => this.fill(s)));
      const live = this.sources.filter((s) => s.buffer.length);
      if (!live.length) break;
      const best = live.reduce((a, b) => (compare(b.buffer[0], a.buffer[0], this.f.sort) < 0 ? b : a));
      this.pending.push(best.buffer.shift());
    }
    const items = this.pending;
    this.pending = [];
    return {
      items,
      total: this.sources.reduce((sum, s) => sum + s.total, 0),
      done: this.sources.every((s) => !s.buffer.length && s.page >= s.totalPages),
    };
  }
}

const detailsCache = new Map<string, Promise<any>>();
export function getDetails(item: any): Promise<any> {
  const key = keyOf(item);
  let hit = detailsCache.get(key);
  if (!hit) {
    hit = fetchFromTMDB(`/${item.media_type}/${item.id}`, {
      append_to_response: `keywords,watch/providers${item.media_type === 'movie' ? ',release_dates' : ''}`,
    });
    hit.catch(() => detailsCache.delete(key)); // let a failed lookup be retried
    detailsCache.set(key, hit);
  }
  return hit;
}

/** Checks that only need what's already in a search result or credit. */
function matchesBasics(item: any, f: SearchFilters): boolean {
  const type: MediaType = item.media_type;
  if (!possibleTypes(f).includes(type)) return false;
  const has: number[] = item.genre_ids || [];
  const want = genreIds(f.genres, type).ids;
  if (want.length && !(f.genreMatch === 'all' ? want.every((g) => has.includes(g)) : want.some((g) => has.includes(g)))) return false;
  if (genreIds(f.notGenres, type).ids.some((g) => has.includes(g))) return false;

  const date = dateOf(item);
  const year = date.slice(0, 4);
  const from = validYear(f.from);
  const to = validYear(f.to);
  if ((from || to) && (!year || (from && year < from) || (to && year > to))) return false;
  if (f.sort === 'newest' && !to && (!date || date > today())) return false;

  if (f.rating && (item.vote_average || 0) < Number(f.rating)) return false;
  const [minVotes, maxVotes] = voteRange(f, type);
  if ((item.vote_count || 0) < minVotes || (maxVotes && item.vote_count > maxVotes)) return false;
  return !f.language || item.original_language === f.language;
}

const needsDetails = (f: SearchFilters) =>
  !!(f.studios.length || f.networks.length || f.keywords.length || f.notKeywords.length || f.services.length
    || f.access || f.length || f.under || f.over || f.cert || f.country || f.status || (f.type !== 'movie' && tvTopicsOut(f).length));

/** Checks that need the title's own details. */
function matchesDetails(d: any, type: MediaType, f: SearchFilters): boolean {
  const ids = (items: any[] | undefined) => new Set<number>((items || []).map((i) => i.id));
  if (f.studios.length) {
    const has = ids(d.production_companies);
    if (!f.studios.some((s) => has.has(s.id))) return false;
  }
  if (f.networks.length) {
    const has = ids(d.networks);
    if (!f.networks.some((n) => has.has(n.id))) return false;
  }
  const topicsOut = [...f.notKeywords.map((k) => k.id), ...(type === 'tv' ? tvTopicsOut(f).map((g) => g.tvTopic!) : [])];
  if (f.keywords.length || topicsOut.length) {
    const has = ids(d.keywords?.keywords || d.keywords?.results);
    if (topicsOut.some((id) => has.has(id))) return false;
    if (f.keywords.length && !(f.keywordMatch === 'all' ? f.keywords.every((k) => has.has(k.id)) : f.keywords.some((k) => has.has(k.id)))) return false;
  }
  if (f.services.length || f.access) {
    const us = d['watch/providers']?.results?.US || {};
    const available = accessTypes(f).flatMap((t) => us[t] || []).map((p: any) => p.provider_id);
    const wanted = serviceIds(f.services);
    if (!(wanted.length ? available.some((id: number) => wanted.includes(id)) : available.length)) return false;
  }
  const length = minuteRange(f, type) ?? LENGTHS[f.length]?.[type];
  if (length) {
    const runtimes: number[] = type === 'movie' ? [d.runtime] : [...(d.episode_run_time || []), d.last_episode_to_air?.runtime];
    if (!runtimes.some((r) => r && r >= length[0] && r <= length[1])) return false;
  }
  if (f.cert) {
    const us = (d.release_dates?.results || []).find((r: any) => r.iso_3166_1 === 'US');
    if (!(us?.release_dates || []).some((r: any) => r.certification === f.cert)) return false;
  }
  if (f.country && !(d.origin_country || []).includes(f.country)) return false;
  if (f.status) {
    const label = { returning: d.status === 'Returning Series', ended: d.status === 'Ended', mini: d.type === 'Miniseries' };
    if (!label[f.status as keyof typeof STATUSES & keyof typeof label]) return false;
  }
  return true;
}

async function keepMatching(items: any[], f: SearchFilters): Promise<any[]> {
  const basic = items.filter((i) => matchesBasics(i, f));
  if (!needsDetails(f)) return basic;
  const ok = await mapLimit(basic, 8, async (item) => {
    try {
      return matchesDetails(await getDetails(item), item.media_type, f);
    } catch {
      return false;
    }
  });
  return basic.filter((_, i) => ok[i]);
}

const JOBS: Record<string, string[]> = {
  director: ['Director', 'Co-Director', 'Series Director', 'Creator'],
  writer: ['Writer', 'Screenplay', 'Story', 'Teleplay', 'Author', 'Co-Writer', 'Novel', 'Original Story', 'Creator'],
};

/** Guest spots and archive footage aren't what "starring" means, except in documentaries. */
function isRealRole(credit: any): boolean {
  const genres: number[] = credit.genre_ids || [];
  if (genres.includes(10767) || genres.includes(10763)) return false;
  return genres.includes(99) || !/\b(self|himself|herself|themselves|archive footage)\b/i.test(credit.character || '');
}

const creditsCache = new Map<number, ReturnType<typeof getPersonCombinedCredits>>();
async function creditsFor(person: PersonFilter): Promise<Map<string, any>> {
  let pending = creditsCache.get(person.id);
  if (!pending) {
    pending = getPersonCombinedCredits(person.id);
    creditsCache.set(person.id, pending);
  }
  const { cast, crew } = await pending;
  if (!cast.length && !crew.length) creditsCache.delete(person.id);
  const chosen = [
    ...(person.role === 'any' || person.role === 'actor' ? cast.filter(isRealRole) : []),
    ...(person.role === 'any' ? crew : crew.filter((c) => JOBS[person.role]?.includes(c.job))),
  ];
  return new Map(chosen.filter((c) => !c.adult).map((c) => [keyOf(c), c]));
}

class PeopleFeed implements SearchFeed {
  private queue: any[] | null = null;
  private found = 0;

  constructor(private q: string, private f: SearchFilters) {}

  private async start() {
    const { people, peopleMatch, sort } = this.f;
    const credits = await Promise.all(people.map(creditsFor));
    const all = new Map(credits.flatMap((c) => [...c]));
    let items = [...all.values()];
    if (peopleMatch === 'all') items = items.filter((i) => credits.every((c) => c.has(keyOf(i))));
    const text = this.q.toLowerCase();
    if (text) items = items.filter((i) => titleOf(i).toLowerCase().includes(text));
    return items.filter((i) => matchesBasics(i, this.f)).sort((a, b) => compare(a, b, sort));
  }

  async next(): Promise<SearchBatch> {
    this.queue ??= await this.start();
    const exact = !needsDetails(this.f);
    const total = exact ? this.found + this.queue.length : null;
    const items: any[] = [];
    while (items.length < PAGE && this.queue.length) {
      items.push(...(await keepMatching(this.queue.splice(0, PAGE), this.f)));
    }
    this.found += items.length;
    const done = !this.queue.length;
    return { items, total: total ?? (done ? this.found : null), done };
  }
}

class TextFeed implements SearchFeed {
  private page = 0;
  private totalPages = 1;
  private seen = new Set<string>();
  private found = 0;

  constructor(private q: string, private f: SearchFilters) {}

  private async fetchPage(): Promise<any[]> {
    const { type } = this.f;
    const data = await fetchFromTMDB(`/search/${type === 'all' ? 'multi' : type}`, {
      query: this.q, include_adult: true, page: this.page + 1,
    });
    this.page++;
    this.totalPages = Math.min(data.total_pages || 1, MAX_TMDB_PAGE);
    return (data.results || [])
      .map((r: any) => ({ ...r, media_type: type === 'all' ? r.media_type : type }))
      .filter((r: any) => {
        if (r.media_type === 'person' || this.seen.has(keyOf(r))) return false;
        this.seen.add(keyOf(r));
        return true;
      });
  }

  async next(): Promise<SearchBatch> {
    const items: any[] = [];
    // TMDB only returns text matches by relevance, so gather several pages before applying another order
    const sorted = this.f.sort !== 'popular';
    const maxPages = this.page + (sorted ? 5 : 4);
    while (this.page < Math.min(this.totalPages, maxPages) && (sorted || items.length < PAGE)) {
      items.push(...(await keepMatching(await this.fetchPage(), this.f)));
    }
    if (sorted) items.sort((a, b) => compare(a, b, this.f.sort));
    this.found += items.length;
    const done = this.page >= this.totalPages;
    return { items, total: done ? this.found : null, done };
  }
}

export function createFeed(q: string, f: SearchFilters, extra: Record<string, any> = {}): SearchFeed {
  const text = q.trim();
  if (f.people.length) return new PeopleFeed(text, f);
  if (text) return new TextFeed(text, f);
  return new DiscoverFeed(f, extra);
}

/** Notes explaining why movies or TV shows are missing from the results. */
export function skippedNotes(f: SearchFilters): string[] {
  const possible = possibleTypes(f);
  const byTopic = possible.includes('tv') ? tvTopicsOut(f).map((g) => g.label) : [];
  const notes = byTopic.length ? [`TMDB has no ${byTopic.join(' or ')} genre for shows, so we leave out shows with that topic. Some may still appear.`] : [];
  return notes.concat(typesFor(f).flatMap((t) => {
    const reason = impossibleReason(f, t);
    if (!reason) return [];
    return [possible.length ? `Showing ${t === 'tv' ? 'movies' : 'shows'} only. ${reason}` : reason];
  }));
}
