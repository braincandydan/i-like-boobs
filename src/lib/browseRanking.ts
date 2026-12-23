// Ranking for the homepage browse grid.
// Instead of showing TMDB's raw popularity order, each batch pulls a larger pool of
// candidates, removes junk, scores them by a vote-count-adjusted rating (with a bonus
// for matching several chosen themes) and then spreads out franchises and genres.

import { discoverWithFilters } from './tmdb';
import { type BrowseState, toDiscoverParams, excludedGenreIds } from './browseState';
import { type BrowseVocabulary, VIBES, keywordIds } from '../data/browseVocabulary';

const MAX_TMDB_PAGE = 500;
const MAX_THEME_QUERIES = 4;
const THIN_VIBE_RESULTS = 40; // below this, a vibe's keyword tags are too sparse and we use its genres alone

interface Query {
  params: Record<string, any>;
  page: number; // last page fetched
  totalPages: number;
  totalResults: number;
}

export interface Batch {
  items: any[];
  total: number;
  approximate: boolean; // true when the total is summed across several theme queries
  done: boolean;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Bayesian weighted rating: pulls ratings with few votes towards the pool's average. */
export function weightedRating(item: any, m: number, c: number): number {
  const v = item.vote_count || 0;
  const r = item.vote_average || 0;
  return (v / (v + m)) * r + (m / (v + m)) * c;
}

function franchiseKey(item: any): string {
  return String(item.title || item.name || '')
    .split(/[:\u2013\u2014]| - /)[0]
    .replace(/\s+(\d+|ii|iii|iv|v|vi|part\s+\w+)$/i, '')
    .trim()
    .toLowerCase();
}

/** Greedy re-order so the same franchise doesn't repeat within 6 slots and one genre doesn't dominate 3 in a row. */
export function diversify(items: any[]): any[] {
  const remaining = [...items];
  const out: any[] = [];
  while (remaining.length) {
    const recent = out.slice(-6);
    const lastTwoGenres = out.slice(-2).map((i) => i.genre_ids?.[0]);
    let index = remaining.findIndex((item) => {
      const key = franchiseKey(item);
      if (key && recent.some((r) => franchiseKey(r) === key)) return false;
      const genre = item.genre_ids?.[0];
      return !(lastTwoGenres.length === 2 && genre !== undefined && lastTwoGenres.every((g) => g === genre));
    });
    if (index === -1) index = 0;
    out.push(remaining.splice(index, 1)[0]);
  }
  return out;
}

export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class BrowseFeed {
  private queries: Query[] = [];
  private seen = new Set<number>();
  private started = false;
  private shufflePages: number[] = [];

  constructor(private state: BrowseState, private vocab: BrowseVocabulary) {}

  private sortParams(): Record<string, any> {
    const isMovie = this.state.mediaType === 'movie';
    const minVotes = isMovie ? 50 : 20;
    const today = new Date().toISOString().slice(0, 10);
    switch (this.state.sort) {
      case 'best':
        // Most-voted first gives a pool of well-established titles to re-rank
        return { sort_by: 'vote_count.desc', 'vote_count.gte': minVotes };
      case 'hidden':
        return {
          sort_by: 'vote_average.desc',
          'vote_count.gte': minVotes,
          ...(this.state.fame ? {} : { 'vote_count.lte': isMovie ? 1500 : 300 }),
        };
      case 'newest':
        return {
          sort_by: 'primary_release_date.desc',
          'vote_count.gte': 10,
          ...(isMovie ? { 'primary_release_date.lte': today } : { 'first_air_date.lte': today }),
        };
      case 'popular':
      case 'shuffle':
      default:
        return { sort_by: 'popularity.desc', 'vote_count.gte': 10 };
    }
  }

  private buildQueries(useVibeKeywords: boolean): Query[] {
    const sortParams = this.sortParams();
    const merge = (base: Record<string, any>) => {
      const params = { ...base, ...sortParams };
      // Keep the stricter of the filter's and the sort's vote-count bounds
      if (base['vote_count.gte']) params['vote_count.gte'] = Math.max(base['vote_count.gte'], sortParams['vote_count.gte'] || 0);
      if (base['vote_count.lte']) params['vote_count.lte'] = base['vote_count.lte'];
      for (const key of ['primary_release_date.lte', 'first_air_date.lte']) {
        if (base[key] && sortParams[key]) params[key] = base[key] < sortParams[key] ? base[key] : sortParams[key];
      }
      return { params, page: 0, totalPages: 1, totalResults: 0 };
    };
    const themes = this.state.themes.slice(0, MAX_THEME_QUERIES);
    if (themes.length >= 2) {
      // One query per theme, so titles matching several themes can be found and boosted
      return themes.map((themeOverride) => merge(toDiscoverParams(this.state, this.vocab, { themeOverride, useVibeKeywords })));
    }
    return [merge(toDiscoverParams(this.state, this.vocab, { useVibeKeywords }))];
  }

  private async fetchPage(query: Query, page: number): Promise<any[]> {
    const data = await discoverWithFilters(this.state.mediaType, query.params, page);
    query.page = Math.max(query.page, page);
    query.totalPages = Math.min(data.total_pages || 1, MAX_TMDB_PAGE);
    query.totalResults = data.total_results || 0;
    return data.results || [];
  }

  private pagesPerBatch(): number {
    if (this.state.sort === 'best' || this.state.sort === 'hidden') return this.queries.length > 1 ? 1 : 3;
    return 1;
  }

  async next(): Promise<Batch> {
    let raw: any[][] = [];

    if (!this.started) {
      this.started = true;
      this.queries = this.buildQueries(true);
      raw = await Promise.all(this.queries.map((q) => this.fetchPage(q, 1)));

      // If a vibe's keyword tags matched too few titles, fall back to its genres
      const vibe = VIBES.find((v) => v.id === this.state.vibe)?.[this.state.mediaType];
      const usedVibeKeywords = !this.state.themes.length && keywordIds(this.vocab, vibe?.keywords).length > 0;
      if (usedVibeKeywords && this.queries[0].totalResults < THIN_VIBE_RESULTS) {
        this.queries = this.buildQueries(false);
        raw = await Promise.all(this.queries.map((q) => this.fetchPage(q, 1)));
      }

      if (this.state.sort === 'shuffle') {
        const pages = Array.from({ length: Math.min(this.queries[0].totalPages, 20) - 1 }, (_, i) => i + 2);
        this.shufflePages = shuffle(pages);
      }

      // Fill the rest of the first batch
      const extra = this.pagesPerBatch() - 1;
      if (extra > 0) {
        const more = await Promise.all(this.queries.flatMap((q) =>
          Array.from({ length: extra }, (_, i) => i + 2).filter((p) => p <= q.totalPages).map((p) => this.fetchPage(q, p))
        ));
        raw = [...raw, ...more];
      }
    } else if (this.state.sort === 'shuffle') {
      const page = this.shufflePages.shift();
      if (page) raw = [await this.fetchPage(this.queries[0], page)];
    } else {
      const perBatch = this.pagesPerBatch();
      raw = await Promise.all(this.queries.flatMap((q) =>
        Array.from({ length: perBatch }, (_, i) => q.page + 1 + i).filter((p) => p <= q.totalPages).map((p) => this.fetchPage(q, p))
      ));
    }

    // Count how many theme queries returned each title, and dedupe
    const matchCount = new Map<number, number>();
    const byId = new Map<number, any>();
    raw.flat().forEach((item) => {
      matchCount.set(item.id, (matchCount.get(item.id) || 0) + 1);
      if (!byId.has(item.id)) byId.set(item.id, item);
    });

    // Junk removal: missing poster/summary, already shown, or an excluded genre slipped through
    const excluded = new Set(excludedGenreIds(this.state));
    let items = [...byId.values()].filter((item) =>
      item.poster_path
      && item.overview?.trim()
      && !this.seen.has(item.id)
      && !(item.genre_ids || []).some((g: number) => excluded.has(g))
    );

    if (this.state.sort === 'best' || this.state.sort === 'hidden') {
      const m = Math.max(20, median(items.map((i) => i.vote_count || 0)));
      const c = items.reduce((sum, i) => sum + (i.vote_average || 0), 0) / (items.length || 1);
      const score = (item: any) => {
        const themeBonus = 0.25 * ((matchCount.get(item.id) || 1) - 1);
        if (this.state.sort === 'hidden') {
          return weightedRating(item, 50, c) - 0.3 * Math.log10((item.vote_count || 0) + 1) + themeBonus;
        }
        return weightedRating(item, m, c) + 0.15 * Math.log10((item.popularity || 0) + 1) + themeBonus;
      };
      items = diversify(items.sort((a, b) => score(b) - score(a)));
    } else if (this.state.sort === 'shuffle') {
      items = shuffle(items);
    }

    items.forEach((item) => this.seen.add(item.id));

    const done = this.state.sort === 'shuffle'
      ? this.shufflePages.length === 0
      : this.queries.every((q) => q.page >= q.totalPages);

    return {
      items,
      total: this.queries.reduce((sum, q) => sum + q.totalResults, 0),
      approximate: this.queries.length > 1,
      done,
    };
  }
}
