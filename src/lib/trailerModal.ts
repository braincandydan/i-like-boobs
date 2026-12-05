import { getTrailerKey } from './tmdb';

/**
 * Open a full-screen popup that plays the YouTube trailer for a movie or TV show.
 * Plain DOM so it can be used from React islands and Astro page scripts alike.
 * Closes on the X button, a click on the backdrop, or the Escape key.
 */
export async function openTrailerModal(type: 'movie' | 'tv', id: number, title: string = '') {
  // Only one trailer popup at a time
  document.getElementById('trailer-modal')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'trailer-modal';
  overlay.className = 'fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const box = document.createElement('div');
  box.className = 'relative w-full max-w-5xl';

  const header = document.createElement('div');
  header.className = 'flex items-center justify-between mb-3';

  const heading = document.createElement('h2');
  heading.className = 'text-white text-lg md:text-xl font-bold truncate pr-4';
  heading.textContent = title ? `${title} – Trailer` : 'Trailer';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'text-gray-300 hover:text-white transition-colors p-2 flex-shrink-0';
  closeBtn.setAttribute('aria-label', 'Close trailer');
  closeBtn.innerHTML = '<i class="fas fa-times text-2xl"></i>';

  header.append(heading, closeBtn);

  const frameWrap = document.createElement('div');
  frameWrap.className = 'relative w-full bg-black rounded-lg overflow-hidden flex items-center justify-center';
  frameWrap.style.aspectRatio = '16 / 9';
  frameWrap.innerHTML = '<div class="w-10 h-10 border-4 border-gray-700 border-t-red-600 rounded-full animate-spin"></div>';

  box.append(header, frameWrap);
  overlay.appendChild(box);

  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const close = () => {
    overlay.remove(); // removing the iframe stops playback
    document.body.style.overflow = prevOverflow;
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };

  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);

  document.body.appendChild(overlay);

  const key = await getTrailerKey(type, id);
  if (!overlay.isConnected) return; // closed while loading

  if (!key) {
    frameWrap.innerHTML = '<p class="text-gray-400 text-lg"><i class="fas fa-film mr-2"></i>No trailer available</p>';
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(key)}?autoplay=1&rel=0`;
  iframe.title = heading.textContent || 'Trailer';
  iframe.className = 'absolute inset-0 w-full h-full';
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  frameWrap.innerHTML = '';
  frameWrap.appendChild(iframe);
}
