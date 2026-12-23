import { useEffect, useRef, useState } from 'react';
import { getImageUrl } from '../lib/tmdb';
import { createUrl } from '../lib/utils';
import { openTrailerModal } from '../lib/trailerModal';
import { BrowseFeed } from '../lib/browseRanking';
import type { BrowseState } from '../lib/browseState';
import { type BrowseVocabulary, GENRE_NAMES } from '../data/browseVocabulary';

/** One well-rated suggestion at a time, chosen at random from whatever mood and filters are set. */
export default function PickForMe({ state, vocabulary, onClose }: { state: BrowseState; vocabulary: BrowseVocabulary; onClose: () => void }) {
  const [pick, setPick] = useState<any>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const feed = useRef<BrowseFeed | null>(null);
  const queue = useRef<any[]>([]);
  const run = useRef(0);

  const next = async () => {
    const id = run.current;
    setStatus('loading');
    try {
      let done = false;
      while (!queue.current.length && !done) {
        const batch = await feed.current!.next();
        if (id !== run.current) return;
        queue.current.push(...batch.items);
        done = batch.done;
      }
      const item = queue.current.shift();
      setPick(item || null);
      setStatus(item ? 'ready' : 'empty');
    } catch {
      if (id === run.current) setStatus('error');
    }
  };

  const signature = JSON.stringify(state);
  useEffect(() => {
    run.current++;
    queue.current = [];
    feed.current = new BrowseFeed({ ...state, sort: 'shuffle', quality: state.quality || 'good' }, vocabulary);
    next();
    return () => { run.current++; };
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  const title = pick?.title || pick?.name || '';
  const facts = pick && [
    (pick.release_date || pick.first_air_date || '').slice(0, 4),
    ...(pick.genre_ids || []).slice(0, 3).map((g: number) => GENRE_NAMES[g]),
  ].filter(Boolean).join(' \u00b7 ');

  return (
    <section aria-label="Pick for me" aria-live="polite" className="relative overflow-hidden rounded-xl bg-gray-900 border border-gray-700 min-h-[17rem]">
      {pick?.backdrop_path && <img src={getImageUrl(pick.backdrop_path, 'w1280')} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />}
      <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 z-10 text-gray-300 hover:text-white p-2"><i className="fas fa-times"></i></button>
      <div className={`relative flex gap-4 md:gap-6 p-4 md:p-6 transition-opacity ${status === 'loading' ? 'opacity-50' : ''}`}>
        {pick && <img src={getImageUrl(pick.poster_path, 'w342')} alt="" className="w-28 md:w-40 aspect-[2/3] object-cover rounded-lg shrink-0 self-start" />}
        <div className="min-w-0 pr-8">
          {pick ? (
            <>
              <h2 className="text-2xl md:text-3xl font-bold text-white">{title}</h2>
              <p className="text-gray-300 text-sm mt-1">
                <i className="fas fa-star text-yellow-400 mr-1"></i>{Number(pick.vote_average).toFixed(1)} {'\u00b7'} {facts}
              </p>
              <p className="text-gray-200 text-sm mt-3 line-clamp-3 max-w-2xl">{pick.overview}</p>
            </>
          ) : (
            <p className="text-white text-lg font-semibold">
              {status === 'loading' ? 'Picking something\u2026' : status === 'error' ? 'Couldn\u2019t load a pick.' : 'Nothing left to pick with these filters.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2 mt-4">
            {pick && (
              <>
                <a href={createUrl(`/details?type=${state.mediaType}&id=${pick.id}`)} className="btn-primary"><i className="fas fa-play mr-2"></i>Watch this</a>
                <button type="button" onClick={() => openTrailerModal(state.mediaType, pick.id, title)} className="btn-secondary">Trailer</button>
              </>
            )}
            {status !== 'empty' && <button type="button" onClick={next} disabled={status === 'loading'} className="btn-secondary"><i className="fas fa-random mr-2"></i>{status === 'error' ? 'Try again' : 'Another'}</button>}
          </div>
        </div>
      </div>
    </section>
  );
}
