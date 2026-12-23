import { getImageUrl } from '../lib/tmdb';
import { createUrl } from '../lib/utils';
import WatchlistButton from './WatchlistButton';
import { GENRE_NAMES } from '../data/browseVocabulary';

// Poster card used by homepage carousels and the browse grid.
// `detailed` adds the rating, genres and a short summary (hover overlay on desktop, text under the poster on mobile).
export default function MediaCard({
  movie,
  mediaType: fallbackType,
  detailed = false,
}: {
  movie: any;
  mediaType: 'movie' | 'tv';
  detailed?: boolean;
}) {
  const mediaType = movie.media_type || fallbackType;
  const movieId = movie.id;
  const title = movie.title || movie.name;
  const date = movie.release_date || movie.first_air_date;
  const year = date ? date.slice(0, 4) : null; // not via Date, which shifts Jan 1 to the previous year in the Americas
  const genres = (movie.genre_ids || []).map((id: number) => GENRE_NAMES[id]).filter(Boolean).slice(0, 2);
  const rating = movie.vote_count > 0 ? Number(movie.vote_average || 0).toFixed(1) : null;

  return (
    <div className="movie-card group relative">
      <a
        href={createUrl(`/details?type=${mediaType}&id=${movieId}`)}
        className="block"
      >
        {movie.poster_path ? (
          <div className="relative">
            <img
              src={getImageUrl(movie.poster_path, 'w500')}
              alt={title}
              className="w-full aspect-[2/3] object-cover rounded-lg mb-2 group-hover:scale-105 transition-transform"
              loading="lazy"
            />
            {detailed && rating && (
              <span className="absolute top-2 left-2 z-10 bg-black/75 text-white text-xs font-semibold px-1.5 py-0.5 rounded">
                <i className="fas fa-star text-yellow-400 mr-1"></i>
                {rating}
              </span>
            )}
            {detailed && movie.overview && (
              <div className="hidden md:flex absolute inset-0 mb-2 rounded-lg bg-black/85 p-3 flex-col justify-end opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                <p className="text-gray-200 text-xs leading-snug line-clamp-6">{movie.overview}</p>
              </div>
            )}
            <div className="absolute top-2 right-2 z-10" onClick={(e) => e.preventDefault()}>
              <WatchlistButton
                movieId={movieId}
                mediaType={mediaType}
                title={title}
                posterPath={movie.poster_path}
              />
            </div>
          </div>
        ) : (
          <div className="w-full aspect-[2/3] bg-gray-800 rounded-lg mb-2 flex items-center justify-center relative">
            <i className="fas fa-image text-gray-600 text-4xl"></i>
            <div className="absolute top-2 right-2 z-10" onClick={(e) => e.preventDefault()}>
              <WatchlistButton
                movieId={movieId}
                mediaType={mediaType}
                title={title}
                posterPath={movie.poster_path}
              />
            </div>
          </div>
        )}
        <h3 className="text-white font-semibold text-sm truncate group-hover:text-red-600 transition-colors">
          {title}
        </h3>
        {detailed ? (
          <>
            <p className="text-gray-400 text-xs truncate">
              {[year, ...genres].filter(Boolean).join(' \u00b7 ')}
            </p>
            {movie.overview && (
              <p className="md:hidden text-gray-400 text-xs leading-snug line-clamp-2 mt-1">{movie.overview}</p>
            )}
          </>
        ) : (
          year && <p className="text-gray-400 text-xs">{year}</p>
        )}
      </a>
    </div>
  );
}
