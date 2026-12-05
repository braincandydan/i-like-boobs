import { createUrl } from './utils';

const API_KEY = import.meta.env.PUBLIC_TMDB_API_KEY;
const BASE_URL = import.meta.env.PUBLIC_TMDB_BASE_URL || 'https://api.themoviedb.org/3';
const IMAGE_BASE_URL = import.meta.env.PUBLIC_TMDB_IMAGE_BASE_URL || 'https://image.tmdb.org/t/p';

if (!API_KEY) {
  console.warn('TMDB API key is not configured. Movie data will not load.');
}

export async function fetchFromTMDB(endpoint: string, params: Record<string, any> = {}) {
  if (!API_KEY) {
    throw new Error('TMDB API key is not configured');
  }

  // Drop undefined/null values so they aren't sent as the literal string "undefined"/"null"
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
  );

  const searchParams = new URLSearchParams({
    api_key: API_KEY,
    ...cleanParams,
  });

  try {
    const url = `${BASE_URL}${endpoint}?${searchParams}`;
    const response = await fetch(url);
    
    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      throw new Error(`TMDB API Error: ${response.status} - ${errorText}`);
    }
    
    return await response.json();
  } catch (error: any) {
    console.error('TMDB API Request Error:', error);
    throw error;
  }
}

export function getImageUrl(path: string, size: string = 'w500'): string {
  if (!path) {
    return createUrl('images/placeholder-poster.jpg');
  }
  return `${IMAGE_BASE_URL}/${size}${path}`;
}

export function formatDate(dateString: string): string {
  if (!dateString) return 'Unknown';
  
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

export function formatRuntime(minutes: number): string {
  if (!minutes) return 'Unknown';
  
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  
  if (hours === 0) {
    return `${mins}m`;
  }
  
  return `${hours}h ${mins}m`;
}

// API endpoints
export const tmdbEndpoints = {
  trending: '/trending/movie/week',
  popularMovies: '/movie/popular',
  topRatedMovies: '/movie/top_rated',
  upcomingMovies: '/movie/upcoming',
  popularTv: '/tv/popular',
  movieDetails: (id: number) => `/movie/${id}`,
  tvDetails: (id: number) => `/tv/${id}`,
  search: '/search/multi',
  searchPerson: '/search/person',
  genres: (type: 'movie' | 'tv' = 'movie') => `/genre/${type}/list`,
  discover: (type: 'movie' | 'tv' = 'movie') => `/discover/${type}`,
  keywords: '/search/keyword',
  companies: '/search/company',
  languages: '/configuration/languages',
  regions: '/configuration/countries',
  certifications: (type: 'movie' | 'tv' = 'movie') => `/certification/${type}/list`,
  personDetails: (id: number) => `/person/${id}`,
  personMovieCredits: (id: number) => `/person/${id}/movie_credits`,
  personTvCredits: (id: number) => `/person/${id}/tv_credits`,
  personCombinedCredits: (id: number) => `/person/${id}/combined_credits`,
  companyDetails: (id: number) => `/company/${id}`,
  networkDetails: (id: number) => `/network/${id}`,
  movieWatchProviders: (id: number) => `/movie/${id}/watch/providers`,
  tvWatchProviders: (id: number) => `/tv/${id}/watch/providers`,
};

// Import filter types from supabase
import type { TMDBFilters } from './supabase';

/**
 * Fetch genres for movies or TV shows
 */
export async function fetchGenres(type: 'movie' | 'tv' = 'movie'): Promise<{ id: number; name: string }[]> {
  try {
    const data = await fetchFromTMDB(tmdbEndpoints.genres(type));
    return data.genres || [];
  } catch (error) {
    console.error(`Error fetching ${type} genres:`, error);
    return [];
  }
}

/**
 * Search for companies by name
 */
export async function searchCompanies(query: string): Promise<{ id: number; name: string; logo_path?: string }[]> {
  try {
    if (!query.trim()) return [];
    const data = await fetchFromTMDB(tmdbEndpoints.companies, { query: query.trim() });
    return data.results || [];
  } catch (error) {
    console.error('Error searching companies:', error);
    return [];
  }
}

/**
 * Search for actors/people by name
 */
export async function searchActors(query: string): Promise<{ id: number; name: string; profile_path?: string; known_for_department?: string; popularity?: number }[]> {
  try {
    if (!query.trim()) return [];
    const data = await fetchFromTMDB(tmdbEndpoints.searchPerson, { 
      query: query.trim(),
      include_adult: true 
    });
    return (data.results || []).slice(0, 20); // Limit to 20 results
  } catch (error) {
    console.error('Error searching actors:', error);
    return [];
  }
}

/**
 * Fetch a person's details (bio, photo, birthday, etc.)
 */
export async function getPersonDetails(id: number): Promise<any | null> {
  try {
    return await fetchFromTMDB(tmdbEndpoints.personDetails(id));
  } catch (error) {
    console.error('Error fetching person details:', error);
    return null;
  }
}

/**
 * Fetch a person's combined movie + TV credits (both cast and crew roles)
 */
export async function getPersonCombinedCredits(id: number): Promise<{ cast: any[]; crew: any[] }> {
  try {
    const data = await fetchFromTMDB(tmdbEndpoints.personCombinedCredits(id));
    return { cast: data.cast || [], crew: data.crew || [] };
  } catch (error) {
    console.error('Error fetching person combined credits:', error);
    return { cast: [], crew: [] };
  }
}

/**
 * Fetch a production company's details (name, logo, description, etc.)
 */
export async function getCompanyDetails(id: number): Promise<any | null> {
  try {
    return await fetchFromTMDB(tmdbEndpoints.companyDetails(id));
  } catch (error) {
    console.error('Error fetching company details:', error);
    return null;
  }
}

/**
 * Fetch a TV network's details (name, logo, etc.)
 */
export async function getNetworkDetails(id: number): Promise<any | null> {
  try {
    return await fetchFromTMDB(tmdbEndpoints.networkDetails(id));
  } catch (error) {
    console.error('Error fetching network details:', error);
    return null;
  }
}

/**
 * Fetch watch providers (streaming platforms) for a movie or TV show, for a given region
 */
export async function getWatchProvidersForRegion(
  type: 'movie' | 'tv',
  id: number,
  region: string = 'US'
): Promise<{ link?: string; flatrate?: any[]; rent?: any[]; buy?: any[] }> {
  try {
    const endpoint = type === 'movie' ? tmdbEndpoints.movieWatchProviders(id) : tmdbEndpoints.tvWatchProviders(id);
    const data = await fetchFromTMDB(endpoint);
    return (data.results && data.results[region]) || {};
  } catch (error) {
    console.error('Error fetching watch providers:', error);
    return {};
  }
}

/**
 * Find the best YouTube trailer for a movie or TV show.
 * Prefers official trailers, then any trailer, then a teaser. Returns the YouTube video key or null.
 */
export async function getTrailerKey(type: 'movie' | 'tv', id: number): Promise<string | null> {
  try {
    const data = await fetchFromTMDB(`/${type}/${id}/videos`);
    const videos: any[] = (data.results || []).filter((v: any) => v.site === 'YouTube' && v.key);
    const pick =
      videos.find(v => v.type === 'Trailer' && v.official) ||
      videos.find(v => v.type === 'Trailer') ||
      videos.find(v => v.type === 'Teaser');
    return pick ? pick.key : null;
  } catch (error) {
    console.error('Error fetching trailer:', error);
    return null;
  }
}

/**
 * Discover movies or TV shows with filters
 * Uses TMDB discover API with comprehensive filter support
 */
export async function discoverWithFilters(
  type: 'movie' | 'tv',
  filters: TMDBFilters = {},
  page: number = 1
): Promise<{ results: any[]; total_pages: number; total_results: number }> {
  try {
    // Build query parameters from filters
    const params: Record<string, any> = {
      ...filters,
    };

    // Convert genre array to comma-separated string if present
    if (params.with_genres && Array.isArray(params.with_genres)) {
      params.with_genres = params.with_genres.join(',');
    }

    // Convert keyword array to comma-separated string if present
    if (params.with_keywords && Array.isArray(params.with_keywords)) {
      params.with_keywords = params.with_keywords.join(',');
    }

    // Convert companies array to '|' separated string (match ANY of the companies)
    if (params.with_companies && Array.isArray(params.with_companies)) {
      params.with_companies = params.with_companies.join('|');
    }

    // Adult content is excluded unless the caller explicitly asks for it
    params.include_adult = !!filters.include_adult;

    // Certification filters need a country; default to US
    if ((params.certification || params['certification.lte'] || params['certification.gte']) && !params.certification_country) {
      params.certification_country = 'US';
    }

    if (type === 'tv') {
      // Movie-only params are not supported by /discover/tv
      [
        'certification', 'certification.lte', 'certification.gte', 'certification_country',
        'include_video', 'primary_release_year', 'primary_release_date.gte', 'primary_release_date.lte',
        'release_date.gte', 'release_date.lte', 'with_cast', 'with_crew', 'with_people', 'with_release_type',
      ].forEach(key => delete params[key]);

      // Movie-only sorts -> TV equivalents
      if (typeof params.sort_by === 'string') {
        params.sort_by = params.sort_by
          .replace(/^(primary_release_date|release_date)\./, 'first_air_date.')
          .replace(/^(original_title|title)\./, 'name.')
          .replace(/^revenue\./, 'popularity.');
      }
    }

    // Set default sort if not provided
    if (!params.sort_by) {
      params.sort_by = 'popularity.desc';
    }

    // Remove media_type from params (it's in the endpoint)
    delete params.media_type;

    params.page = page;

    const data = await fetchFromTMDB(tmdbEndpoints.discover(type), params);
    return {
      results: data.results || [],
      total_pages: data.total_pages || 1,
      total_results: data.total_results || 0,
    };
  } catch (error) {
    console.error(`Error discovering ${type} with filters:`, error);
    throw error;
  }
}

/**
 * Search movies, TV shows, and people using TMDB multi-search
 */
export async function searchMulti(
  query: string,
  page: number = 1
): Promise<{ results: any[]; total_pages: number; total_results: number }> {
  const data = await fetchFromTMDB(tmdbEndpoints.search, {
    query: query.trim(),
    include_adult: true,
    page,
  });
  return {
    results: data.results || [],
    total_pages: data.total_pages || 1,
    total_results: data.total_results || 0,
  };
}

/**
 * Fetch available languages for filtering
 */
export async function fetchLanguages(): Promise<{ iso_639_1: string; english_name: string }[]> {
  try {
    const data = await fetchFromTMDB(tmdbEndpoints.languages);
    return data || [];
  } catch (error) {
    console.error('Error fetching languages:', error);
    return [];
  }
}

/**
 * Fetch available regions/countries for filtering
 */
export async function fetchRegions(): Promise<{ iso_3166_1: string; english_name: string }[]> {
  try {
    const data = await fetchFromTMDB(tmdbEndpoints.regions);
    return data || [];
  } catch (error) {
    console.error('Error fetching regions:', error);
    return [];
  }
}

/**
 * Search keywords for filtering
 */
export async function searchKeywords(query: string): Promise<{ id: number; name: string }[]> {
  if (!query.trim()) return [];
  
  try {
    const data = await fetchFromTMDB(tmdbEndpoints.keywords, { query: query.trim() });
    return (data.results || []).slice(0, 10);
  } catch (error) {
    console.error('Error searching keywords:', error);
    return [];
  }
}

/**
 * Fetch movie certifications (ratings) for filtering
 * Returns certifications for US by default, but includes all countries
 */
export async function fetchMovieCertifications(): Promise<{ country: string; certifications: { certification: string; meaning: string; order: number }[] }[]> {
  try {
    const data = await fetchFromTMDB(tmdbEndpoints.certifications('movie'));
    // Data structure: { certifications: { US: [...], CA: [...], ... } }
    const certifications = data.certifications || {};
    
    // Convert to array format for easier use
    return Object.entries(certifications).map(([country, certs]: [string, any]) => ({
      country,
      certifications: certs || []
    }));
  } catch (error) {
    console.error('Error fetching movie certifications:', error);
    return [];
  }
}

/**
 * Get all unique certifications across all countries, sorted by order
 * This is useful for a unified certification filter
 */
export async function getAllMovieCertifications(): Promise<{ certification: string; meaning: string; order: number }[]> {
  try {
    const countryCerts = await fetchMovieCertifications();
    const certMap = new Map<string, { certification: string; meaning: string; order: number }>();
    
    // Collect all unique certifications, prioritizing US if available
    const usCerts = countryCerts.find(c => c.country === 'US');
    if (usCerts) {
      usCerts.certifications.forEach(cert => {
        certMap.set(cert.certification, cert);
      });
    }
    
    // Add any other certifications not in US list
    countryCerts.forEach(countryCert => {
      countryCert.certifications.forEach(cert => {
        if (!certMap.has(cert.certification)) {
          certMap.set(cert.certification, cert);
        }
      });
    });
    
    // Sort by order
    return Array.from(certMap.values()).sort((a, b) => a.order - b.order);
  } catch (error) {
    console.error('Error getting all movie certifications:', error);
    return [];
  }
}

/**
 * Common sort_by options for discover API
 */
export const sortByOptions = [
  { value: 'popularity.desc', label: 'Popularity (Descending)' },
  { value: 'popularity.asc', label: 'Popularity (Ascending)' },
  { value: 'release_date.desc', label: 'Release Date (Newest)' },
  { value: 'release_date.asc', label: 'Release Date (Oldest)' },
  { value: 'vote_average.desc', label: 'Rating (Highest)' },
  { value: 'vote_average.asc', label: 'Rating (Lowest)' },
  { value: 'vote_count.desc', label: 'Most Votes' },
  { value: 'revenue.desc', label: 'Revenue (Highest)' },
  { value: 'primary_release_date.desc', label: 'Primary Release (Newest)' },
  { value: 'original_title.asc', label: 'Title (A-Z)' },
  { value: 'original_title.desc', label: 'Title (Z-A)' },
];

/**
 * TV-specific sort options
 */
export const tvSortByOptions = [
  { value: 'popularity.desc', label: 'Popularity (Descending)' },
  { value: 'popularity.asc', label: 'Popularity (Ascending)' },
  { value: 'first_air_date.desc', label: 'First Air Date (Newest)' },
  { value: 'first_air_date.asc', label: 'First Air Date (Oldest)' },
  { value: 'vote_average.desc', label: 'Rating (Highest)' },
  { value: 'vote_average.asc', label: 'Rating (Lowest)' },
  { value: 'vote_count.desc', label: 'Most Votes' },
  { value: 'name.asc', label: 'Name (A-Z)' },
  { value: 'name.desc', label: 'Name (Z-A)' },
];
