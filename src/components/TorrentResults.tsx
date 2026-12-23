import { useEffect, useState } from 'react';
import { createUrl } from '../lib/utils';

// Torrent search used by the search page's "Streams" mode. Independent of TMDB.
export default function TorrentResults({ query, category: searchCategory }: { query: string; category: 'Movies' | 'TV' }) {
  const [directTorrentResults, setDirectTorrentResults] = useState<any[]>([]);
  const [loadingDirectTorrents, setLoadingDirectTorrents] = useState(false);

  // Helper functions to extract info from stream titles
  const extractQuality = (title: string): string => {
    const qualityMatch = title.match(/\b(4K|2160p|1080p|720p|480p|360p|HD|SD)\b/i);
    return qualityMatch ? qualityMatch[1] : 'Unknown';
  };

  // Direct torrent search (independent of TMDB)
  const searchTorrentsDirectly = async (searchQuery: string, category: 'Movies' | 'TV' = 'Movies'): Promise<any[]> => {
    if (!searchQuery.trim()) {
      return [];
    }

    setLoadingDirectTorrents(true);
    
    try {
      // Clean up search query
      let cleanQuery = searchQuery
        .replace(/[^\w\s'-]/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');
      
      console.log(`🔍 Direct torrent search for: "${cleanQuery}" (category: ${category})`);
      
      // Variable to hold successful data
      let data: any = null;
      
      // Direct torrent search using public APIs (no external libraries needed)
      console.log('🔍 Starting direct torrent search via public APIs...');
      
      // Try multiple public torrent search APIs
      const corsProxies = [
        'https://api.allorigins.win/raw?url=',
        'https://corsproxy.io/?',
        'https://api.codetabs.com/v1/proxy?quest=',
      ];
      
      // Try searching via public torrent search services
      const searchEndpoints = [
        // Try a public torrent search API
        {
          name: 'torrentapi',
          url: `https://torrentapi.org/pubapi_v2.php?mode=search&search_string=${encodeURIComponent(cleanQuery)}&format=json_extended&app_id=torrent_search`,
          parse: (responseData: any) => {
            if (responseData.torrent_results && Array.isArray(responseData.torrent_results)) {
              return responseData.torrent_results.map((torrent: any) => ({
                title: torrent.title || 'Unknown',
                magnet: torrent.download || torrent.magnet || '',
                size: torrent.size ? formatBytes(torrent.size) : '',
                seeders: torrent.seeders || 0,
                leechers: torrent.leechers || 0,
                category: torrent.category || category,
                provider: 'torrentapi'
              })).filter((t: any) => t.magnet && t.magnet.startsWith('magnet:'));
            }
            return [];
          }
        }
      ];
      
      // Try each endpoint with CORS proxies
      for (const endpoint of searchEndpoints) {
        for (const proxy of corsProxies) {
          try {
            const apiUrl = proxy ? `${proxy}${encodeURIComponent(endpoint.url)}` : endpoint.url;
            console.log(`Trying ${endpoint.name} via ${proxy ? 'CORS proxy' : 'direct'}...`);
            
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            
            const response = await fetch(apiUrl, {
              method: 'GET',
              headers: { 'Accept': 'application/json' },
              signal: controller.signal,
            });
            
            clearTimeout(timeoutId);
            
            if (response.ok) {
              const responseData = await response.json();
              const parsed = endpoint.parse(responseData);
              
              if (parsed && parsed.length > 0) {
                data = parsed;
                console.log(`✅ Found ${data.length} torrents from ${endpoint.name}`);
                break; // Success!
              }
            }
          } catch (error: any) {
            if (error.name !== 'AbortError') {
              console.warn(`${endpoint.name} failed:`, error.message);
            }
            continue;
          }
        }
        
        if (data && data.length > 0) break; // Exit if we got results
      }
      
      // Helper function to format bytes
      function formatBytes(bytes: number): string {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
      }
      
      // If still no data, try HTML-based search via proxy (less reliable but might work)
      if (!data || data.length === 0) {
        console.log('Trying HTML-based search via proxy...');
        
        // Try 1337x search via proxy
        const searchUrl = `https://1337x.to/search/${encodeURIComponent(cleanQuery)}/1/`;
        
        for (const proxy of corsProxies) {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 15000);
            
            const response = await fetch(`${proxy}${encodeURIComponent(searchUrl)}`, {
              method: 'GET',
              headers: { 'Accept': 'text/html' },
              signal: controller.signal,
            });
            
            clearTimeout(timeoutId);
            
            if (response.ok) {
              const html = await response.text();
              
              // Extract magnet links using regex
              const magnetRegex = /magnet:\?xt=urn:btih:[a-zA-Z0-9]{40}[^"'\s<>]*/gi;
              const magnetMatches = html.match(magnetRegex);
              
              if (magnetMatches && magnetMatches.length > 0) {
                console.log(`✅ Found ${magnetMatches.length} magnet links in HTML`);
                
                // Try to extract titles (basic approach)
                const titleRegex = /<a[^>]*class="[^"]*name[^"]*"[^>]*>([^<]+)<\/a>/gi;
                const titles: string[] = [];
                let match;
                while ((match = titleRegex.exec(html)) !== null && titles.length < magnetMatches.length) {
                  const title = match[1].trim();
                  if (title && title.length > 3 && title.length < 200) {
                    titles.push(title);
                  }
                }
                
                data = magnetMatches.slice(0, 20).map((magnet, i) => ({
                  title: titles[i] || `Torrent ${i + 1} - ${cleanQuery}`,
                  magnet: magnet,
                  size: '',
                  seeders: 0,
                  leechers: 0,
                  category: category,
                  provider: '1337x'
                }));
                
                if (data.length > 0) {
                  console.log(`✅ Successfully extracted ${data.length} torrents from HTML`);
                  break;
                }
              }
            }
          } catch (error: any) {
            if (error.name !== 'AbortError') {
              console.warn(`HTML search via ${proxy} failed:`, error.message);
            }
            continue;
          }
        }
      }
      
      // Process and format results
      if (!data || data.length === 0) {
        console.warn(`No torrent data retrieved`);
        setLoadingDirectTorrents(false);
        setDirectTorrentResults([]);
        return [];
      }

      // Format streams with quality extraction
      const formattedStreams = data.map((torrent: any) => ({
        title: torrent.title,
        quality: extractQuality(torrent.title),
        size: torrent.size,
        magnet: torrent.magnet,
        seeders: torrent.seeders || 0,
        leechers: torrent.leechers || 0,
        category: torrent.category || category,
        provider: torrent.provider || 'torrent-search-api',
      }));

      // Sort by seeders (highest first)
      formattedStreams.sort((a: any, b: any) => b.seeders - a.seeders);
      
      setLoadingDirectTorrents(false);
      setDirectTorrentResults(formattedStreams);
      return formattedStreams;
    } catch (error) {
      console.error('Error in direct torrent search:', error);
      setLoadingDirectTorrents(false);
      setDirectTorrentResults([]);
      return [];
    }
  };

  useEffect(() => {
    if (query.trim()) searchTorrentsDirectly(query, searchCategory);
    else setDirectTorrentResults([]);
  }, [query, searchCategory]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <h2 className="text-2xl font-bold text-white mb-6">
        Torrent Search Results {query.trim() && `for "${query}"`}
        {directTorrentResults.length > 0 && ` (${directTorrentResults.length})`}
      </h2>
      {loadingDirectTorrents ? (
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600 mx-auto mb-4"></div>
          <p className="text-white">Searching torrents...</p>
        </div>
      ) : directTorrentResults.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {directTorrentResults.map((stream, index) => (
            <div
              key={index}
              className="bg-gray-800 rounded-lg overflow-hidden p-4"
            >
              <div className="flex flex-col">
                <h3 className="text-white text-sm font-medium mb-2 line-clamp-2">
                  {stream.title}
                </h3>
                <div className="flex items-center gap-2 mb-3 flex-wrap">
                  {stream.quality && (
                    <span className="text-xs bg-blue-600 text-white px-2 py-0.5 rounded">
                      {stream.quality}
                    </span>
                  )}
                  {stream.size && (
                    <span className="text-xs text-gray-400">
                      {stream.size}
                    </span>
                  )}
                  {stream.seeders > 0 && (
                    <span className="text-xs text-green-400">
                      {stream.seeders} seeds
                    </span>
                  )}
                  {stream.leechers > 0 && (
                    <span className="text-xs text-gray-400">
                      {stream.leechers} leech
                    </span>
                  )}
                </div>
                <a
                  href={stream.magnet ? createUrl(`/watch-torrent?title=${encodeURIComponent(stream.title || '')}&magnet=${encodeURIComponent(stream.magnet)}`) : '#'}
                  className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded text-sm font-medium transition-colors text-center"
                  onClick={(e) => {
                    if (!stream.magnet) {
                      e.preventDefault();
                      alert('No magnet link available for this stream.');
                    }
                  }}
                >
                  <i className="fas fa-play mr-1"></i>
                  Watch
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <div className="max-w-3xl mx-auto">
            <i className="fas fa-magnet text-6xl text-red-600 mb-6"></i>
            <h3 className="text-2xl font-bold text-white mb-4">Manual Magnet Link Entry</h3>
            <p className="text-gray-400 text-lg mb-6">
              Automatic torrent search is unavailable due to browser privacy restrictions and CORS limitations.
              <br />
              <span className="text-white font-medium">You can still watch torrents by adding magnet links manually.</span>
            </p>
            
            <div className="bg-gray-800 rounded-lg p-6 mb-6">
              <h4 className="text-white font-semibold mb-4 text-lg">
                <i className="fas fa-list-ol mr-2 text-red-500"></i>
                How to use:
              </h4>
              <ol className="text-left text-gray-300 space-y-3 mb-6">
                <li className="flex items-start">
                  <span className="bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-sm font-bold mr-3 flex-shrink-0 mt-0.5">1</span>
                  <span>Click the button below to open the torrent player</span>
                </li>
                <li className="flex items-start">
                  <span className="bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-sm font-bold mr-3 flex-shrink-0 mt-0.5">2</span>
                  <span>Find a magnet link from a torrent site (1337x, The Pirate Bay, YTS, etc.)</span>
                </li>
                <li className="flex items-start">
                  <span className="bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-sm font-bold mr-3 flex-shrink-0 mt-0.5">3</span>
                  <span>Paste the magnet link into the player and start streaming</span>
                </li>
              </ol>
              
              <div className="flex flex-wrap gap-3 justify-center mb-4">
                <a
                  href="https://1337x.to"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded transition-colors text-sm"
                >
                  <i className="fas fa-external-link-alt mr-2"></i>
                  1337x
                </a>
                <a
                  href="https://thepiratebay.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded transition-colors text-sm"
                >
                  <i className="fas fa-external-link-alt mr-2"></i>
                  The Pirate Bay
                </a>
                <a
                  href="https://yts.mx"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded transition-colors text-sm"
                >
                  <i className="fas fa-external-link-alt mr-2"></i>
                  YTS
                </a>
              </div>
            </div>
            
            <a
              href={createUrl(`/watch-torrent?title=${encodeURIComponent(query.trim())}`)}
              className="inline-block bg-red-600 hover:bg-red-700 text-white px-8 py-4 rounded-lg transition-colors font-bold text-lg shadow-lg hover:shadow-xl transform hover:scale-105 transition-transform"
            >
              <i className="fas fa-magnet mr-2"></i>
              Open Torrent Player
            </a>
            
            <p className="text-gray-500 text-sm mt-4">
              Search query: <span className="text-gray-400 font-mono">"{query.trim()}"</span>
            </p>
          </div>
        </div>
      )}
    </>
  );
}
