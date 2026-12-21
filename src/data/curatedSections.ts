import { discoverWithFilters } from '../lib/tmdb';
import type { TMDBFilters } from '../lib/supabase';

// Curated homepage rows. Each row is a TMDB discover query tuned for quality
// (rating + minimum vote count) rather than raw popularity, so the homepage
// surfaces things worth watching instead of whatever is newest.
// TMDB genre IDs: https://developer.themoviedb.org/reference/genre-movie-list
export interface CuratedSection {
  id: string;
  title: string;
  mediaType: 'movie' | 'tv';
  filters: TMDBFilters;
}

export const CURATED_SECTIONS: CuratedSection[] = [
  {
    id: 'curated-hidden-gems',
    title: 'Hidden Gems',
    mediaType: 'movie',
    filters: {
      'vote_average.gte': 7.3,
      'vote_count.gte': 150,
      'vote_count.lte': 1500,
      'primary_release_date.gte': '1990-01-01',
      without_genres: '99', // documentaries have their own row
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-acclaimed-recent',
    title: 'Acclaimed Recent Movies',
    mediaType: 'movie',
    filters: {
      'primary_release_date.gte': '2021-01-01',
      'vote_average.gte': 7.2,
      'vote_count.gte': 1000,
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-binge-worthy-tv',
    title: 'Binge-Worthy TV',
    mediaType: 'tv',
    filters: {
      'vote_average.gte': 8,
      'vote_count.gte': 500,
      without_genres: '10763,10764,10767', // news, reality, talk
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-limited-series',
    title: 'Weekend Limited Series',
    mediaType: 'tv',
    filters: {
      with_type: '2', // TMDB TV type 2 = Miniseries
      'vote_average.gte': 7.5,
      'vote_count.gte': 200,
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-sci-fi',
    title: 'Mind-Bending Sci-Fi',
    mediaType: 'movie',
    filters: {
      with_genres: [878],
      'vote_average.gte': 7,
      'vote_count.gte': 2000,
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-thrillers',
    title: 'Edge-of-Your-Seat Thrillers',
    mediaType: 'movie',
    filters: {
      with_genres: [53],
      'vote_average.gte': 7,
      'vote_count.gte': 2000,
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-feel-good-comedies',
    title: 'Feel-Good Comedies',
    mediaType: 'movie',
    filters: {
      with_genres: [35],
      without_genres: '27,53,80', // horror, thriller, crime
      'vote_average.gte': 7,
      'vote_count.gte': 1500,
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-international',
    title: 'International Hits',
    mediaType: 'movie',
    filters: {
      with_original_language: 'ko|ja|fr|es|it|de|hi|zh|da|sv',
      'vote_average.gte': 7.5,
      'vote_count.gte': 1000,
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-90s-classics',
    title: '90s Classics',
    mediaType: 'movie',
    filters: {
      'primary_release_date.gte': '1990-01-01',
      'primary_release_date.lte': '1999-12-31',
      'vote_count.gte': 2000,
      sort_by: 'vote_average.desc',
    },
  },
  {
    id: 'curated-documentaries',
    title: 'Must-See Documentaries',
    mediaType: 'movie',
    filters: {
      with_genres: [99],
      'vote_average.gte': 7.5,
      'vote_count.gte': 300,
      sort_by: 'vote_average.desc',
    },
  },
];

export async function loadCuratedSection(section: CuratedSection): Promise<any[]> {
  try {
    const data = await discoverWithFilters(section.mediaType, section.filters, 1);
    return (data?.results || []).slice(0, 12);
  } catch (error) {
    console.error(`Error loading curated section ${section.id}:`, error);
    return [];
  }
}
