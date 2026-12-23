import { useState, useEffect, useRef } from 'react';
import { supabase, isSupabaseConfigured, type HomepageSection, type CustomSection } from '../lib/supabase';
import { fetchFromTMDB, tmdbEndpoints, discoverWithFilters, getImageUrl } from '../lib/tmdb';
import { useStore } from '@nanostores/react';
import { createUrl } from '../lib/utils';
import { openTrailerModal } from '../lib/trailerModal';
import MediaCard from './MediaCard';
import { BrowseBar, BrowseResults } from './BrowseBar';
import { type BrowseVocabulary, EMPTY_VOCABULARY } from '../data/browseVocabulary';
import { type BrowseState, DEFAULT_BROWSE_STATE, isFiltered, loadBrowseState, saveBrowseState } from '../lib/browseState';
import { type HomeRow, SLOTS, dayNumber, loadSlot, loadWatchlistRow } from '../data/homeRows';
import { getWatchlist, onStorageChange } from '../lib/localStorage';
import { $user } from '../stores/auth';

interface Section {
  id: string;
  title: string;
  movies: any[];
  mediaType: 'movie' | 'tv';
  section_key: string;
  section_type: 'builtin' | 'custom';
  section_id?: string; // The homepage_sections table ID for fetching filters
  blurb?: string;
  more?: string; // Search page query for "See all"; rows without one use their database entry
}

// Streaming platforms, loadable as "Popular on X" rows when an admin configures them in homepage_sections
const STREAMING_PLATFORMS = [
  { id: 'netflix', providerId: '8', title: 'Popular on Netflix' },
  { id: 'hulu', providerId: '15', title: 'Popular on Hulu' },
  { id: 'disney-plus', providerId: '337', title: 'Popular on Disney+' },
] as const;

async function loadStreamingMovies(providerId: string): Promise<any[]> {
  try {
    const data = await discoverWithFilters('movie', {
      with_watch_providers: providerId,
      watch_region: 'US',
      with_watch_monetization_types: 'flatrate',
      sort_by: 'popularity.desc',
    }, 1);
    return (data?.results || []).slice(0, 18);
  } catch (error) {
    console.error(`Error loading streaming provider ${providerId}:`, error);
    return [];
  }
}

/** Rows baked in at build time, so the page is full before any script runs. */
export interface InitialHome {
  day: number; // the day `rows` were chosen for
  trending: any[];
  popularTv: any[];
  rows: Record<string, HomeRow>; // by slot ID
}

const EMPTY_HOME: InitialHome = { day: 0, trending: [], popularTv: [], rows: {} };

function defaultSections(trending: any[], popularTv: any[]): Section[] {
  return ([
    { id: 'trending', title: 'Trending Now', movies: trending.slice(0, 18), mediaType: 'movie', section_key: 'trending', section_type: 'builtin', more: 'type=movie' },
    { id: 'popular-tv', title: 'Popular TV Shows', movies: popularTv.slice(0, 18), mediaType: 'tv', section_key: 'popular-tv', section_type: 'builtin', more: 'type=tv' },
  ] satisfies Section[]).filter((section) => section.movies.length > 0);
}

const asSection = (row: HomeRow): Section => ({ ...row, section_key: row.id, section_type: 'builtin' });

// Separate component for carousel section to avoid hooks in map
function CarouselSection({ section }: { section: Section }) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(true);

  const checkScrollPosition = () => {
    if (!carouselRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
    setShowLeftArrow(scrollLeft > 0);
    setShowRightArrow(scrollLeft < scrollWidth - clientWidth - 10);
  };

  const scrollLeft = () => {
    if (carouselRef.current) {
      const cardWidth = carouselRef.current.querySelector('.movie-card')?.clientWidth || 200;
      carouselRef.current.scrollBy({ left: -cardWidth * 5, behavior: 'smooth' });
    }
  };

  const scrollRight = () => {
    if (carouselRef.current) {
      const cardWidth = carouselRef.current.querySelector('.movie-card')?.clientWidth || 200;
      carouselRef.current.scrollBy({ left: cardWidth * 5, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel) return;

    checkScrollPosition();
    carousel.addEventListener('scroll', checkScrollPosition);
    window.addEventListener('resize', checkScrollPosition);

    return () => {
      carousel.removeEventListener('scroll', checkScrollPosition);
      window.removeEventListener('resize', checkScrollPosition);
    };
  }, [section.movies]);

  return (
    <section className="carousel-container">
      <div className="flex items-end justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="text-xl md:text-2xl font-bold text-white">{section.title}</h2>
          {section.blurb && <p className="text-gray-400 text-sm">{section.blurb}</p>}
        </div>
        {section.more && (
          <a href={createUrl(`/search?${section.more}`)} className="shrink-0 text-sm text-gray-400 hover:text-white">
            See all<i className="fas fa-chevron-right ml-2 text-xs"></i>
          </a>
        )}
      </div>

      <div className="relative">
        {showLeftArrow && (
          <button
            onClick={scrollLeft}
            className="carousel-arrow carousel-arrow-left"
            aria-label="Scroll left"
          >
            <i className="fas fa-chevron-left"></i>
          </button>
        )}
        
        {showRightArrow && (
          <button
            onClick={scrollRight}
            className="carousel-arrow carousel-arrow-right"
            aria-label="Scroll right"
          >
            <i className="fas fa-chevron-right"></i>
          </button>
        )}

        <div ref={carouselRef} className="content-grid">
          {section.movies.map((movie: any) => (
            <MediaCard key={`${movie.id}-${movie.media_type || section.mediaType}`} movie={movie} mediaType={section.mediaType} detailed />
          ))}
          
          {/* Search All button for admin rows, which the search page loads from the database */}
          {!section.more && section.section_id && (
          <a
            href={createUrl(`/search?sectionId=${section.section_id || section.id}`)}
            className="search-all-card group"
          >
            <i className="fas fa-search text-4xl text-gray-400 group-hover:text-red-600 mb-4 transition-colors"></i>
            <p className="text-white font-semibold text-center text-sm">
              Search all
            </p>
            <p className="text-gray-400 text-center text-xs mt-1">
              {section.title}
            </p>
          </a>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * One of the daily rows. Uses the build's version if it was made today, otherwise loads
 * today's when it's about to scroll into view.
 */
function DailyRow({ slotId, initial, seen }: { slotId: string; initial?: HomeRow; seen: Set<string> }) {
  const [row, setRow] = useState<HomeRow | null | undefined>(initial);
  const placeholder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = placeholder.current;
    if (row !== undefined || !el) return;
    let mounted = true;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const loaded = await loadSlot(SLOTS.find((s) => s.id === slotId)!, dayNumber(), seen);
      if (mounted) setRow(loaded);
    }, { rootMargin: '500px' });
    observer.observe(el);
    return () => { mounted = false; observer.disconnect(); };
  }, [row]); // eslint-disable-line react-hooks/exhaustive-deps

  if (row) return <CarouselSection section={asSection(row)} />;
  if (row === null) return null;
  return (
    <div ref={placeholder} aria-hidden="true">
      <div className="h-7 w-56 bg-gray-800 rounded mb-4"></div>
      <div className="content-grid">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-[2/3] bg-gray-800 rounded-lg animate-pulse"></div>)}
      </div>
    </div>
  );
}

/** Suggestions built from the signed-in visitor's watchlist. */
function WatchlistRow() {
  const user = useStore($user);
  const [row, setRow] = useState<HomeRow | null>(null);
  useEffect(() => {
    let current = true;
    const load = async () => {
      const loaded = user ? await loadWatchlistRow(getWatchlist(user.id)) : null;
      if (current) setRow(loaded);
    };
    load();
    const stop = onStorageChange(load);
    return () => { current = false; stop(); };
  }, [user]);
  return row && <CarouselSection section={asSection(row)} />;
}

export default function HomepageSections({ vocabulary = EMPTY_VOCABULARY, initial = EMPTY_HOME }: { vocabulary?: BrowseVocabulary; initial?: InitialHome }) {
  const [sections, setSections] = useState<Section[]>(() => defaultSections(initial.trending, initial.popularTv));
  const [loading, setLoading] = useState(true);
  const [heroMovie, setHeroMovie] = useState<any>(initial.trending[0] || null);
  const [day, setDay] = useState(initial.day); // starts as the build's day so the first render matches the built HTML
  const seen = useRef(new Set([
    ...initial.trending.map((m) => `movie-${m.id}`),
    ...initial.popularTv.map((m) => `tv-${m.id}`),
  ])); // titles already on the page

  const [browse, setBrowse] = useState<BrowseState>(DEFAULT_BROWSE_STATE);
  const [resumed, setResumed] = useState(false);
  const filtered = isFiltered(browse);

  // Restore the visitor's filters from their last visit
  useEffect(() => {
    const saved = loadBrowseState();
    setBrowse(saved);
    setResumed(isFiltered(saved));
    setDay(dayNumber());
  }, []);

  const updateBrowse = (next: BrowseState) => {
    setBrowse(next);
    saveBrowseState(next);
    setResumed(false);
  };

  // In browse mode the static recommendations make way for the results grid
  useEffect(() => {
    const recommendations = document.getElementById('static-recommendations');
    if (recommendations) recommendations.style.display = filtered ? 'none' : '';
  }, [filtered]);

  useEffect(() => {
    console.log('HomepageSections: Component mounted, starting loadSections');
    let mounted = true;
    
    const load = async () => {
      try {
        await loadSections();
      } catch (error) {
        console.error('HomepageSections: Error in loadSections:', error);
        if (mounted) {
          setLoading(false);
        }
      }
    };
    
    load();
    
    return () => {
      mounted = false;
    };
  }, []);

  const loadSections = async () => {
    console.log('loadSections: Starting...');
    setLoading(true);
    
    try {
      console.log('loadSections: Checking Supabase config...', isSupabaseConfigured());
      if (!isSupabaseConfigured()) {
        // Fallback to default sections if Supabase not configured
        console.log('loadSections: Supabase not configured, loading defaults');
        await loadDefaultSections();
        return;
      }
      // Load homepage sections from database - filter by visibility on homepage
      const { data: homepageSections, error: sectionsError } = await supabase!
        .from('homepage_sections')
        .select('*')
        .eq('enabled', true)
        .order('order_index', { ascending: true });

      if (sectionsError) {
        console.error('Error loading homepage sections:', sectionsError);
        console.log('Falling back to default sections');
        await loadDefaultSections();
        return;
      }

      if (!homepageSections || homepageSections.length === 0) {
        console.log('No homepage sections found in database, loading defaults');
        await loadDefaultSections();
        return;
      }

      // Filter sections by homepage visibility and sort by page_order
      const visibleSections = homepageSections.filter(section => {
        const config = section.config || { visible_on: ['homepage'] };
        return (config.visible_on || ['homepage']).includes('homepage');
      }).sort((a, b) => {
        const aOrder = (a.config?.page_order || {})['homepage'] ?? a.order_index;
        const bOrder = (b.config?.page_order || {})['homepage'] ?? b.order_index;
        return aOrder - bOrder;
      });

      // Load data for each section
      const loadedSections: Section[] = [];

      for (const section of visibleSections) {
        if (section.section_type === 'builtin') {
          // Check if section has TMDB filters
          if (section.config?.tmdb_filters && section.config.tmdb_filters.media_type) {
            // Load with TMDB filters
            const discovered = await discoverWithFilters(
              section.config.tmdb_filters.media_type,
              section.config.tmdb_filters,
              1
            );
            const movies = (discovered?.results || []).slice(0, 18);
            if (movies && movies.length > 0) {
              loadedSections.push({
                id: section.id,
                title: section.title,
                movies: movies,
                mediaType: section.config.tmdb_filters.media_type,
                section_key: section.section_key,
                section_type: 'builtin',
                section_id: section.id,
              });
            }
          } else {
            // Load builtin section data from TMDB using default method
            const movies = await loadBuiltinSection(section.section_key);
            if (movies && movies.length > 0) {
              loadedSections.push({
                id: section.id,
                title: section.title,
                movies: movies,
                mediaType: getMediaTypeForSection(section.section_key),
                section_key: section.section_key,
                section_type: 'builtin',
                section_id: section.id,
              });
            }
          }
        } else if (section.section_type === 'custom' && section.custom_section_id) {
          // Check if custom section has TMDB filters for auto-generation
          if (section.config?.tmdb_filters && section.config.tmdb_filters.media_type) {
            // Auto-generated category - fetch from TMDB
            const discovered = await discoverWithFilters(
              section.config.tmdb_filters.media_type,
              section.config.tmdb_filters,
              1
            );
            const movies = (discovered?.results || []).slice(0, 18);
            if (movies && movies.length > 0) {
              loadedSections.push({
                id: section.id,
                title: section.title,
                movies: movies,
                mediaType: section.config.tmdb_filters.media_type,
                section_key: section.section_key,
                section_type: 'custom',
                section_id: section.id,
              });
            }
          } else {
            // Manual custom section - load from custom_sections
            const { data: customSection, error: customError } = await supabase!
              .from('custom_sections')
              .select('*')
              .eq('id', section.custom_section_id)
              .eq('enabled', true)
              .single();

            if (!customError && customSection && Array.isArray(customSection.movies)) {
              if (customSection.movies.length > 0) {
                loadedSections.push({
                  id: customSection.id,
                  title: customSection.title,
                  movies: customSection.movies,
                  mediaType: 'movie', // Default, but could be mixed
                  section_key: section.section_key,
                  section_type: 'custom',
                });
              } else {
                console.log(`Custom section "${customSection.title}" has no movies yet, skipping from homepage`);
              }
            } else if (customError) {
              console.error('Error loading custom section:', customError);
            }
          }
        }
      }

      if (loadedSections.length === 0) {
        await loadDefaultSections();
        return;
      }

      setSections(loadedSections);

      // Set hero movie from first section
      if (loadedSections.length > 0 && loadedSections[0].movies.length > 0) {
        setHeroMovie(loadedSections[0].movies[0]);
      }

      setLoading(false);
    } catch (error) {
      console.error('Error loading sections, falling back to defaults:', error);
      await loadDefaultSections();
    }
  };

  const loadBuiltinSection = async (sectionKey: string): Promise<any[]> => {
    try {
      let endpoint = '';
      switch (sectionKey) {
        case 'trending':
          endpoint = tmdbEndpoints.trending;
          break;
        case 'popular-movies':
          endpoint = tmdbEndpoints.popularMovies;
          break;
        case 'top-rated':
          endpoint = tmdbEndpoints.topRatedMovies;
          break;
        case 'popular-tv':
          endpoint = tmdbEndpoints.popularTv;
          break;
        case 'upcoming':
          endpoint = tmdbEndpoints.upcomingMovies;
          break;
        default: {
          const platform = STREAMING_PLATFORMS.find((p) => `streaming-${p.id}` === sectionKey);
          if (platform) return await loadStreamingMovies(platform.providerId);
          return [];
        }
      }

      const data = await fetchFromTMDB(endpoint);
      return (data.results || []).slice(0, 18);
    } catch (error) {
      console.error(`Error loading ${sectionKey}:`, error);
      return [];
    }
  };

  const getMediaTypeForSection = (sectionKey: string): 'movie' | 'tv' => {
    return sectionKey === 'popular-tv' ? 'tv' : 'movie';
  };

  const loadDefaultSections = async () => {
    setLoading(true);
    try {
      console.log('Loading default sections from TMDB...');
      console.log('TMDB API Key configured:', !!import.meta.env.PUBLIC_TMDB_API_KEY);
      
      const [trendingData, popularTvData] = await Promise.allSettled([
        fetchFromTMDB(tmdbEndpoints.trending),
        fetchFromTMDB(tmdbEndpoints.popularTv),
      ]);
      
      // Extract results from Promise.allSettled
      const getResults = (result: PromiseSettledResult<any>, sectionName: string) => {
        if (result.status === 'fulfilled') {
          console.log(`${sectionName}: Success`, result.value?.results?.length || 0, 'items');
          return result.value?.results || [];
        } else {
          console.error(`Error fetching ${sectionName}:`, result.reason);
          return [];
        }
      };
      
      const trendingResults = getResults(trendingData, 'Trending');
      const popularTvResults = getResults(popularTvData, 'Popular TV');

      const loaded = defaultSections(trendingResults, popularTvResults);
      
      if (loaded.length === 0) {
        console.error('All TMDB API calls failed or returned no data. Check your TMDB API key and network connection.');
        // Still set loading to false so error state shows
        setLoading(false);
        return;
      }

      setSections(loaded);

      // Set hero movie
      if (loaded.length > 0 && loaded[0].movies.length > 0) {
        setHeroMovie(loaded[0].movies[0]);
      }

      console.log('Default sections loaded:', loaded.length);
    } catch (error) {
      console.error('Error loading default sections:', error);
      // Even on error, set loading to false so we can show error state
    } finally {
      setLoading(false);
    }
  };

  // Only show the error once loading has finished and there's nothing at all to show
  if (!filtered && !loading && sections.length === 0 && !heroMovie) {
    const hasApiKey = !!import.meta.env.PUBLIC_TMDB_API_KEY;
    
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center">
          <i className="fas fa-exclamation-triangle text-6xl text-yellow-500 mb-6"></i>
          <h2 className="text-2xl font-bold text-white mb-4">No Content Available</h2>
          <p className="text-gray-400 mb-6 max-w-2xl mx-auto">
            Unable to load homepage content.
            {!hasApiKey && (
              <>
                <br />
                <strong className="text-red-500">TMDB API key is not configured.</strong>
                <br />
                Please set PUBLIC_TMDB_API_KEY in your environment variables.
              </>
            )}
            {hasApiKey && (
              <>
                <br />
                Please check your network connection and TMDB API configuration.
                <br />
                Open browser console (F12) for more details.
              </>
            )}
          </p>
          <div className="flex gap-4 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="btn-primary"
            >
              Refresh Page
            </button>
            <button
              onClick={() => {
                console.log('TMDB API Key configured:', hasApiKey);
                console.log('TMDB Base URL:', import.meta.env.PUBLIC_TMDB_BASE_URL);
                loadSections();
              }}
              className="btn-secondary"
            >
              Retry Loading
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <>
      <BrowseBar
        state={browse}
        vocabulary={vocabulary}
        onChange={updateBrowse}
        onClear={() => updateBrowse({ ...DEFAULT_BROWSE_STATE, sort: browse.sort })}
        filtered={filtered}
        resumed={resumed}
      />

      {filtered ? (
        <BrowseResults
          state={browse}
          vocabulary={vocabulary}
          onSortChange={(sort) => updateBrowse({ ...browse, sort })}
          onClear={() => updateBrowse({ ...DEFAULT_BROWSE_STATE, sort: browse.sort })}
        />
      ) : (
        <>
          {heroMovie && (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
              <div className="relative overflow-hidden rounded-xl h-72 md:h-96 flex items-end">
                <img
                  src={getImageUrl(heroMovie.backdrop_path || heroMovie.poster_path, 'w1280')}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent"></div>
                <div className="relative p-5 md:p-8 max-w-2xl">
                  <h2 className="text-3xl md:text-5xl font-bold text-white text-shadow">{heroMovie.title || heroMovie.name}</h2>
                  <p className="text-gray-200 text-sm md:text-base mt-2 line-clamp-2">{heroMovie.overview}</p>
                  <div className="flex gap-3 mt-4">
                    <a href={createUrl(`/details?type=${heroMovie.media_type || 'movie'}&id=${heroMovie.id}`)} className="btn-primary">
                      <i className="fas fa-play mr-2"></i>Watch now
                    </a>
                    <button type="button" onClick={() => openTrailerModal(heroMovie.media_type || 'movie', heroMovie.id, heroMovie.title || heroMovie.name)} className="btn-secondary">
                      Trailer
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}
          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
            {sections.slice(0, 1).map((section) => <CarouselSection key={section.id} section={section} />)}
            <WatchlistRow />
            {sections.slice(1).map((section) => <CarouselSection key={section.id} section={section} />)}
            {SLOTS.map((slot) => (
              <DailyRow key={`${slot.id}-${day}`} slotId={slot.id} initial={day === initial.day ? initial.rows[slot.id] : undefined} seen={seen.current} />
            ))}
          </main>
        </>
      )}
    </>
  );
}

