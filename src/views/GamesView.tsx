import React, { useState, useEffect } from 'react';
import { Gamepad2, Search, ArrowRight, DownloadCloud, Loader2 } from 'lucide-react';
import { GameItem } from '../types';
import { fetchWifiGames } from '../sources/gamesFetch';

interface GamesViewProps {
  onNavigateGame: (gameId: string) => void;
  onNavigateHome: () => void;
}

export default function GamesView({ onNavigateGame, onNavigateHome }: GamesViewProps) {
  const [games, setGames] = useState<GameItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  const loadGames = async (reset = false, q = searchQuery) => {
    try {
      if (reset) {
        setLoading(true);
        setGames([]);
      }
      const newPage = reset ? 1 : page + 1;
      const data = await fetchWifiGames(q, newPage);
      
      if (data.length === 0) {
        setHasMore(false);
      } else {
        setGames(prev => reset ? data : [...prev, ...data]);
        setHasMore(true);
      }
      setPage(newPage);
    } catch (error) {
      console.error('Error loading games:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGames(true, '');
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadGames(true, searchQuery);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 min-h-screen" dir="rtl">
      
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-8">
        
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button 
            onClick={onNavigateHome}
            className="p-2 sm:p-2.5 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
          
          <div className="flex items-center gap-2 flex-1 sm:flex-none">
            <Gamepad2 className="w-6 h-6 sm:w-8 sm:h-8 text-blue-500" />
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight font-display">عالم الألعاب</h1>
          </div>
        </div>

        <form onSubmit={handleSearch} className="relative w-full sm:w-96">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن ألعاب..."
            className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl py-3 px-12 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
          />
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-500" />
          <button type="submit" className="hidden" />
        </form>

      </div>

      {/* Grid Section */}
      {loading && games.length === 0 ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6">
            {games.map((game, idx) => (
              <div 
                key={`${game.id}-${idx}`}
                onClick={() => onNavigateGame(game.id)}
                className="group relative rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 hover:border-blue-500/50 transition-all cursor-pointer hover:shadow-xl hover:shadow-blue-500/10 flex flex-col h-full"
              >
                <div className="aspect-[3/4] overflow-hidden relative">
                  <img referrerPolicy="no-referrer" 
                    src={game.coverUrl || undefined} 
                    alt={game.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent opacity-80" />
                  
                  {/* Hover action */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 backdrop-blur-sm">
                    <div className="bg-blue-600 text-white p-3 rounded-full translate-y-4 group-hover:translate-y-0 transition-transform">
                      <DownloadCloud className="w-6 h-6" />
                    </div>
                  </div>
                </div>

                <div className="p-4 flex flex-col flex-1">
                  <h3 className="text-sm font-bold text-white line-clamp-2 leading-tight group-hover:text-blue-400 transition-colors">
                    {game.title}
                  </h3>
                  
                  {game.size && (
                    <div className="mt-auto pt-3 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                      <DownloadCloud className="w-3.5 h-3.5 text-zinc-500" />
                      <span>{game.size}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {games.length > 0 && hasMore && (
            <div className="mt-12 flex justify-center">
              <button
                onClick={() => loadGames(false)}
                disabled={loading}
                className="px-8 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-sm transition-colors flex items-center gap-2 border border-zinc-800"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    جاري التحميل...
                  </>
                ) : (
                  'تحميل المزيد'
                )}
              </button>
            </div>
          )}
        </>
      )}

    </div>
  );
}
