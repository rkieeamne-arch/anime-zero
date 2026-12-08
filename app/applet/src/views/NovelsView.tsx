import React, { useState, useEffect } from 'react';
import { RefreshCcw, AlertCircle, Search, X, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import { Manhua } from '../types';
import { novelcoolSourceHandler } from '../sources/novelcool';
import { novelIndexSourceHandler } from '../sources/novelindex';
import { galaxyNovelsSourceHandler } from '../sources/galaxynovels';
import { falooSourceHandler } from '../sources/faloo';
import { kjNovelsSourceHandler } from '../sources/kjnovels';
import { kolNovelSourceHandler } from '../sources/kolnovel';
import { wtrLabSourceHandler } from '../sources/wtrlab';
import { novelLunarSourceHandler } from '../sources/novellunar';

interface NovelsViewProps {
  onSelectManhua: (id: string, manhua: Manhua) => void;
  activeBranch?: string;
  sourceId?: string;
  onBack?: () => void;
}

const SOURCE_NAMES: Record<string, string> = {
  kolnovel: 'KolNovel',
  galaxynovels: 'Galaxy Novels',
  kjnovels: 'KJNovels',
  novelcool: 'NovelCool',
  'wtrlab-webplus': 'WTR-Lab',
  novellunar: 'NovelLunar',
  faloo: 'Faloo',
};

export default function NovelsView({ onSelectManhua, activeBranch, sourceId, onBack }: NovelsViewProps) {
  const getInitialSource = () => {
    if (sourceId && SOURCE_NAMES[sourceId]) return sourceId as any;
    if (activeBranch === 'novels-kol') return 'kolnovel';
    if (activeBranch === 'novels-galaxy') return 'galaxynovels';
    if (activeBranch === 'novels-kj') return 'kjnovels';
    if (activeBranch === 'novels-web') return 'novelcool';
    if (activeBranch === 'novels-wtr') return 'wtrlab-webplus';
    if (activeBranch === 'novels-novellunar') return 'novellunar';
    if (activeBranch === 'novels-faloo') return 'faloo';
    return 'kolnovel';
  };

  const [selectedSource, setSelectedSource] = useState<'kolnovel' | 'galaxynovels' | 'kjnovels' | 'faloo' | 'novelindex' | 'novelcool' | 'wtrlab-webplus' | 'novellunar'>(getInitialSource);

  useEffect(() => {
    const nextSource = getInitialSource();
    setSelectedSource(nextSource);
  }, [sourceId, activeBranch]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [manhuas, setManhuas] = useState<Manhua[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const fetchRequestIdRef = React.useRef<number>(0);

  const fetchNovels = async (targetSource: string, query?: string, pageNum: number = 1) => {
    const requestId = ++fetchRequestIdRef.current;
    const cleanQuery = query?.trim().replace(/\s+/g, ' ');
    setLoading(true);
    setError(null);
    try {
      let results: Manhua[] = [];
      const handler = 
        targetSource === 'novellunar' ? novelLunarSourceHandler :
        targetSource === 'kolnovel' ? kolNovelSourceHandler :
        targetSource === 'wtrlab-webplus' ? wtrLabSourceHandler :
        targetSource === 'novelcool' ? novelcoolSourceHandler :
        targetSource === 'faloo' ? falooSourceHandler :
        targetSource === 'galaxynovels' ? galaxyNovelsSourceHandler :
        targetSource === 'novelindex' ? novelIndexSourceHandler :
        targetSource === 'kjnovels' ? kjNovelsSourceHandler :
        kolNovelSourceHandler;

      const rawResults = await handler.parsePopularList(pageNum, cleanQuery);
      results = rawResults.map((item: any) => ({
        id: item.id || `novel-${Math.random().toString(36).substring(7)}`,
        title: item.title,
        description: item.description || '',
        coverUrl: item.cover || item.coverUrl || '',
        rating: 4.8,
        views: 1000,
        status: 'مستمر' as any,
        author: item.author || 'Unknown',
        artist: item.artist || 'Unknown',
        categories: ['روايات'],
        releaseYear: 2026,
        chapters: (item.chapters || []).map((ch: any, idx: number) => ({
          id: ch.id || `ch-${idx + 1}`,
          manhuaId: item.id,
          title: ch.name || ch.title || `الفصل ${idx + 1}`,
          chapterNumber: idx + 1,
          releaseDate: '2026',
          pages: [],
          views: 0,
        })),
        sourceUrl: item.url,
        sourceId: item.sourceId || targetSource,
        type: 'novel' as any,
      }));

      if (requestId === fetchRequestIdRef.current) {
        setManhuas(results);
        setPage(pageNum);
      }
    } catch (err: any) {
      if (requestId === fetchRequestIdRef.current) {
        setError(err.message || 'حدث خطأ أثناء جلب الروايات');
      }
    } finally {
      if (requestId === fetchRequestIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchNovels(selectedSource, searchQuery || undefined, 1);
  }, [selectedSource]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      fetchNovels(selectedSource, searchQuery.trim(), 1);
    }
  };

  const clearSearch = () => {
    setSearchQuery('');
    fetchNovels(selectedSource, undefined, 1);
  };

  const sourceDisplayName = SOURCE_NAMES[selectedSource] || selectedSource;

  return (
    <div className="space-y-6" dir="rtl">
      {/* Clean Header with Back Button & Search ONLY */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800/80">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white text-xs sm:text-sm font-bold transition-all border border-zinc-700 cursor-pointer shadow-sm"
              title="العودة للفروع"
            >
              <ArrowRight className="w-4 h-4" />
              <span>عودة</span>
            </button>
          )}
          
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-white font-mono">
              {sourceDisplayName}
            </h1>
            <button
              onClick={() => fetchNovels(selectedSource, searchQuery || undefined, page)}
              disabled={loading}
              className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white rounded-lg transition-all cursor-pointer"
              title="تحديث"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearch} className="relative flex items-center w-full sm:w-80">
          <input
            type="text"
            placeholder={`بحث في ${sourceDisplayName}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 rounded-xl py-2 px-4 pr-10 pl-10 text-xs sm:text-sm focus:outline-none focus:border-emerald-500 transition-all font-medium text-right"
            dir="rtl"
          />
          <button type="submit" className="absolute right-3 text-zinc-400 hover:text-emerald-500 transition-colors">
            <Search className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          {searchQuery && (
            <button type="button" onClick={clearSearch} className="absolute left-3 text-zinc-500 hover:text-zinc-300">
              <X className="w-4 h-4" />
            </button>
          )}
        </form>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-4">
          <RefreshCcw className="w-8 h-8 sm:w-10 sm:h-10 text-emerald-500 animate-spin" />
          <p className="text-sm sm:text-base text-zinc-400 font-medium animate-pulse">جاري جلب الروايات...</p>
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-6 sm:p-8 text-center space-y-4 max-w-lg mx-auto">
          <AlertCircle className="w-10 h-10 sm:w-12 sm:h-12 text-red-500 mx-auto" />
          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed font-medium">{error}</p>
          <button 
            onClick={() => fetchNovels(selectedSource, searchQuery || undefined, page)}
            className="px-5 py-2 sm:px-6 sm:py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 rounded-xl text-xs sm:text-sm font-bold transition-all border border-zinc-800 cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {manhuas.length === 0 ? (
            <div className="text-center py-20">
              <p className="text-zinc-500">لا توجد نتائج</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-6">
              {manhuas.map((manhua) => (
                <div 
                  key={manhua.id}
                  onClick={() => onSelectManhua(manhua.id, manhua)}
                  className="group cursor-pointer flex flex-col gap-2 sm:gap-3"
                >
                  <div className="relative aspect-[2/3] rounded-lg sm:rounded-2xl overflow-hidden bg-zinc-900 shadow-lg group-hover:shadow-emerald-500/10 transition-all duration-300 group-hover:-translate-y-1 sm:group-hover:-translate-y-2 border border-zinc-800/50 group-hover:border-emerald-500/30">
                    <img 
                      src={manhua.coverUrl || 'https://via.placeholder.com/400x600'} 
                      alt={manhua.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'https://via.placeholder.com/400x600?text=No+Cover';
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/20 to-transparent opacity-60 sm:opacity-80 transition-opacity duration-300 group-hover:opacity-90" />
                  </div>
                  <h3 className="font-bold text-xs sm:text-sm text-zinc-200 group-hover:text-emerald-400 transition-colors line-clamp-2 text-right" dir="ltr">
                    {manhua.title}
                  </h3>
                </div>
              ))}
            </div>
          )}

          {/* Pagination Controls */}
          <div className="flex items-center justify-center gap-4 pt-6 border-t border-zinc-900">
            <button
              onClick={() => fetchNovels(selectedSource, searchQuery || undefined, page + 1)}
              disabled={manhuas.length < 20}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-800 rounded-xl text-xs sm:text-sm font-bold text-zinc-300 hover:text-white transition-all cursor-pointer flex items-center gap-1.5"
            >
              <span>الصفحة التالية</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
            
            <span className="text-xs sm:text-sm font-medium text-zinc-400">
              الصفحة {page}
            </span>

            <button
              onClick={() => fetchNovels(selectedSource, searchQuery || undefined, page - 1)}
              disabled={page <= 1}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-800 rounded-xl text-xs sm:text-sm font-bold text-zinc-300 hover:text-white transition-all cursor-pointer flex items-center gap-1.5"
            >
              <ChevronRight className="w-4 h-4" />
              <span>الصفحة السابقة</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
