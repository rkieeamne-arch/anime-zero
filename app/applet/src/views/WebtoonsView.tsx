import React, { useState, useEffect } from 'react';
import { RefreshCcw, AlertCircle, BookOpen, Search, X, ArrowRight } from 'lucide-react';
import { Manhua } from '../types';
import { webtoonsSourceHandler } from '../sources/webtoons';
import { getProxiedUrl } from '../sources/fetch';

interface WebtoonsViewProps {
  onSelectManhua: (id: string, manhua: Manhua) => void;
  onNavigate?: (view: any) => void;
  onBack?: () => void;
}

export default function WebtoonsView({ onSelectManhua, onBack }: WebtoonsViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [manhuas, setManhuas] = useState<Manhua[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchResult, setIsSearchResult] = useState(false);

  const fetchWebtoons = async (query?: string) => {
    setLoading(true);
    setError(null);
    try {
      const results = await webtoonsSourceHandler.parsePopularList(1, query);
      setManhuas(results);
      setIsSearchResult(!!query);
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء جلب الأعمال');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWebtoons();
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      fetchWebtoons(searchQuery.trim());
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setIsSearchResult(false);
    fetchWebtoons();
  };

  const handleSelect = (mangaItem: any) => {
    const shell: Manhua = {
      id: mangaItem.id,
      title: mangaItem.title,
      coverUrl: mangaItem.cover || mangaItem.coverUrl || '',
      rating: 4.9,
      views: 5000,
      status: 'مستمر',
      author: 'Webtoons',
      artist: 'Webtoons',
      description: 'Webtoons Original Series',
      categories: ['Webtoon', 'English'],
      releaseYear: 2026,
      chapters: [],
      sourceUrl: mangaItem.url,
      sourceId: 'webtoons',
    };
    onSelectManhua(shell.id, shell);
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Search and Refresh Top Bar with Back Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800/80">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white text-xs sm:text-sm font-bold transition-all border border-zinc-700 cursor-pointer shadow-sm"
              title="العودة للرئيسية"
            >
              <ArrowRight className="w-4 h-4" />
              <span>عودة</span>
            </button>
          )}

          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-white font-mono">
              Webtoons
            </h1>
            <button
              onClick={() => fetchWebtoons(searchQuery || undefined)}
              disabled={loading}
              className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white rounded-lg transition-all cursor-pointer"
              title="تحديث"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="relative flex items-center w-full sm:w-80">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث في Webtoons..."
            className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-xl py-2 px-4 pr-10 pl-10 text-xs sm:text-sm text-white placeholder-zinc-500 font-medium transition-all text-right"
            dir="rtl"
          />
          <button type="submit" className="absolute right-3 text-zinc-400 hover:text-white">
            <Search className="w-4 h-4" />
          </button>
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute left-3 text-zinc-500 hover:text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </form>
      </div>

      {/* Content Grid */}
      {loading && manhuas.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20">
          <RefreshCcw className="w-8 h-8 text-indigo-500 animate-spin mb-3" />
          <p className="text-zinc-400 text-xs font-medium">جاري التحميل...</p>
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-8 text-center max-w-md mx-auto">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <p className="text-zinc-300 text-sm font-medium mb-4">{error}</p>
          <button
            onClick={() => fetchWebtoons(searchQuery)}
            className="px-5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl border border-zinc-800 cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : manhuas.length === 0 ? (
        <div className="bg-zinc-900/40 border border-zinc-800 rounded-2xl p-8 text-center max-w-md mx-auto">
          <BookOpen className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
          <p className="text-zinc-400 text-xs font-medium">لا توجد نتائج</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
          {manhuas.map((manhua, idx) => (
            <div
              key={manhua.id || idx}
              onClick={() => handleSelect(manhua)}
              className="group cursor-pointer flex flex-col bg-zinc-900/50 rounded-xl overflow-hidden border border-zinc-800/80 hover:border-indigo-500/60 transition-all duration-300 hover:-translate-y-1 shadow-md"
            >
              <div className="relative aspect-[3/4] overflow-hidden bg-zinc-900">
                <img
                  src={getProxiedUrl(manhua.cover || manhua.coverUrl) || 'https://via.placeholder.com/300x400?text=No+Cover'}
                  alt={manhua.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://via.placeholder.com/300x400?text=No+Cover';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/20 to-transparent opacity-60 group-hover:opacity-80 transition-opacity" />
              </div>

              <div className="p-2.5 flex flex-col flex-grow justify-between bg-zinc-900/90">
                <h3 className="font-bold text-xs sm:text-sm text-zinc-100 line-clamp-2 leading-snug group-hover:text-indigo-400 transition-colors" title={manhua.title}>
                  {manhua.title}
                </h3>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
