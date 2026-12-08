import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Play, Search, Film, Star, Sparkles, Clock, 
  ChevronRight, ChevronLeft, Loader2, ArrowLeft,
  Flame, Globe, Tv, Compass, Zap, Smile, CheckCircle2, Download
} from 'lucide-react';
import { Movie } from '../types';
import { fetchMoviesList, searchMovies, MOVIE_CATEGORIES } from '../utils/moviesScraper';

interface MoviesViewProps {
  onSelectMovie: (vid: string) => void;
  onBack?: () => void;
}

export default function MoviesView({ onSelectMovie, onBack }: MoviesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('english-movies2');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Search state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<Movie[]>([]);
  const [loadingSearch, setLoadingSearch] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  // Load movies on category or page change
  useEffect(() => {
    async function loadCategoryMovies() {
      if (isSearching) return;
      setLoading(true);
      try {
        const data = await fetchMoviesList(selectedCategory, currentPage);
        setMovies(data);
      } catch (e) {
        console.error('Failed to load movies:', e);
      } finally {
        setLoading(false);
      }
    }
    loadCategoryMovies();
  }, [selectedCategory, currentPage, isSearching]);

  // Handle live search
  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setIsSearching(false);
      return;
    }

    setLoadingSearch(true);
    setIsSearching(true);
    try {
      const results = await searchMovies(searchQuery);
      setSearchResults(results);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingSearch(false);
    }
  };

  const clearSearch = () => {
    setSearchQuery('');
    setSearchResults([]);
    setIsSearching(false);
  };

  const handleCategoryChange = (catId: string) => {
    setSelectedCategory(catId);
    setCurrentPage(1);
    setIsSearching(false);
  };

  // Hero movie for spotlight
  const heroMovie = !isSearching && movies.length > 0 ? movies[0] : null;
  const gridMovies = !isSearching ? movies.slice(heroMovie ? 1 : 0) : searchResults;

  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case 'Globe': return <Globe className="w-4 h-4" />;
      case 'Flame': return <Flame className="w-4 h-4" />;
      case 'Tv': return <Tv className="w-4 h-4" />;
      case 'Sparkles': return <Sparkles className="w-4 h-4" />;
      case 'Compass': return <Compass className="w-4 h-4" />;
      case 'Film': return <Film className="w-4 h-4" />;
      case 'Zap': return <Zap className="w-4 h-4" />;
      case 'Smile': return <Smile className="w-4 h-4" />;
      default: return <Film className="w-4 h-4" />;
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35 }}
      className="space-y-8 py-2 text-right max-w-7xl mx-auto"
      dir="rtl"
    >
      {/* 1. Header & Cinema Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5 bg-gradient-to-r from-zinc-900/80 via-zinc-900/40 to-zinc-950/80 p-5 sm:p-6 rounded-2xl border border-zinc-800/70 backdrop-blur-md shadow-xl">
        <div>
          <div className="flex items-center gap-2 mb-1.5 justify-between md:justify-start">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-zinc-200 cursor-pointer transition-colors"
              >
                الرئيسية
              </button>
            )}
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-red-500 uppercase tracking-widest font-mono">سيرفرات سريعة ومجانية</span>
              <Film className="w-5 h-5 text-red-500 animate-pulse" />
            </div>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            بوابة عالم <span className="text-red-500 font-extrabold relative">الأفلام<span className="absolute -bottom-1 left-0 right-0 h-[2px] bg-red-500/40 rounded"></span></span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1.5 font-sans">
            أحدث الأفلام العربية والأجنبية والتركية والآسيوية بجودة عالية وروابط تحميل ومشاهدة مباشرة.
          </p>
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="relative w-full md:w-80">
          <input
            type="text"
            placeholder="ابحث عن فيلم بالاسم أو السنة..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-zinc-950/90 border border-zinc-700/80 text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 rounded-full py-2.5 px-4 pl-10 focus:outline-none focus:border-red-500 transition-all shadow-inner"
            id="movies-search-input"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute left-10 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 text-xs px-1 cursor-pointer"
            >
              ✕
            </button>
          )}
          <button
            type="submit"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 bg-red-600 hover:bg-red-500 text-white rounded-full transition-colors cursor-pointer"
            id="movies-search-btn"
          >
            {loadingSearch ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          </button>
        </form>
      </div>

      {/* 2. Categories Pills */}
      {!isSearching && (
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none select-none">
          {MOVIE_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => handleCategoryChange(cat.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-red-600 to-red-700 text-white shadow-lg shadow-red-950/50 scale-[1.03] ring-1 ring-red-400/40'
                    : 'bg-zinc-900/80 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 border border-zinc-800'
                }`}
                id={`cat-btn-${cat.id}`}
              >
                {getCategoryIcon(cat.icon)}
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Search Results Header */}
      {isSearching && (
        <div className="flex items-center justify-between bg-zinc-900/60 p-4 rounded-xl border border-zinc-800">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-red-400" />
            <span className="text-sm font-bold text-zinc-200">
              نتائج البحث عن: <span className="text-red-400 font-extrabold">"{searchQuery}"</span> ({searchResults.length} نتيجة)
            </span>
          </div>
          <button
            onClick={clearSearch}
            className="text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-3 py-1.5 rounded-lg border border-zinc-700 font-bold transition-all cursor-pointer"
          >
            إلغاء البحث والعودة
          </button>
        </div>
      )}

      {/* 4. Hero Spotlight (Featured Movie on Category View) */}
      {!isSearching && heroMovie && !loading && (
        <div className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl group">
          {/* Backdrop Glow & Blur */}
          <div 
            className="absolute inset-0 bg-cover bg-center opacity-25 scale-105 filter blur-xl transition-all duration-700 group-hover:scale-110"
            style={{ backgroundImage: `url(${heroMovie.poster})` }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/80 to-transparent" />

          {/* Hero Content */}
          <div className="relative p-6 sm:p-8 flex flex-col md:flex-row items-center md:items-end gap-6 z-10">
            <div 
              onClick={() => onSelectMovie(heroMovie.id)}
              className="relative w-36 sm:w-44 aspect-[2/3] rounded-2xl overflow-hidden shadow-2xl border-2 border-red-500/40 shrink-0 cursor-pointer group-hover:scale-105 transition-transform"
            >
              <img 
                src={heroMovie.poster} 
                alt={heroMovie.title}
                className="w-full h-full object-cover"
                loading="eager"
                referrerPolicy="no-referrer"
              />
              <div className="absolute top-2 right-2 bg-red-600 text-white text-[10px] font-black px-2 py-0.5 rounded shadow">
                {heroMovie.quality || 'HD'}
              </div>
            </div>

            <div className="flex-1 text-center md:text-right space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/10 border border-red-500/30 text-red-400 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>فيلم مميز ومتاح الآن</span>
              </div>
              
              <h2 className="text-xl sm:text-3xl font-black text-white leading-tight hover:text-red-400 transition-colors cursor-pointer"
                  onClick={() => onSelectMovie(heroMovie.id)}>
                {heroMovie.title}
              </h2>

              {heroMovie.duration && (
                <div className="flex items-center justify-center md:justify-start gap-4 text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-red-500" />
                    {heroMovie.duration}
                  </span>
                  <span className="flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    مترجم ومدبلج بجودة أصلية
                  </span>
                </div>
              )}

              <div className="pt-2 flex items-center justify-center md:justify-start gap-3">
                <button
                  onClick={() => onSelectMovie(heroMovie.id)}
                  className="flex items-center gap-2 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white font-black text-xs sm:text-sm px-6 py-3 rounded-xl shadow-lg shadow-red-950/60 transition-all transform active:scale-95 cursor-pointer"
                  id={`hero-watch-btn-${heroMovie.id}`}
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>مشاهدة وتحميل</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Movies Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-red-500" />
            <h3 className="text-lg font-black text-white">
              {isSearching ? 'نتائج البحث' : 'قائمة الأفلام'}
            </h3>
          </div>
          {!isSearching && (
            <span className="text-xs text-zinc-400 font-mono">
              الصفحة {currentPage}
            </span>
          )}
        </div>

        {loading || loadingSearch ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="animate-pulse space-y-2">
                <div className="aspect-[2/3] bg-zinc-900 rounded-2xl border border-zinc-800" />
                <div className="h-4 bg-zinc-900 rounded w-3/4" />
                <div className="h-3 bg-zinc-900 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : gridMovies.length === 0 ? (
          <div className="py-16 text-center space-y-3 bg-zinc-900/30 rounded-2xl border border-zinc-800">
            <Film className="w-12 h-12 text-zinc-600 mx-auto" />
            <p className="text-sm font-bold text-zinc-400">لم يتم العثور على أفلام في هذا القسم أو البحث.</p>
            {isSearching && (
              <button
                onClick={clearSearch}
                className="text-xs bg-red-600 text-white font-bold px-4 py-2 rounded-xl cursor-pointer"
              >
                العودة للتصنيفات
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
            {gridMovies.map((movie) => (
              <motion.div
                key={movie.id}
                whileHover={{ scale: 1.03, y: -4 }}
                transition={{ duration: 0.2 }}
                onClick={() => onSelectMovie(movie.id)}
                className="group relative bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800/80 hover:border-red-500/50 rounded-2xl overflow-hidden shadow-lg cursor-pointer transition-all flex flex-col"
                id={`movie-card-${movie.id}`}
              >
                {/* Poster */}
                <div className="relative aspect-[2/3] overflow-hidden bg-zinc-950">
                  <img
                    src={movie.poster}
                    alt={movie.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-108"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-transparent to-transparent opacity-80 group-hover:opacity-90 transition-opacity" />

                  {/* Badges */}
                  <div className="absolute top-2 right-2 flex flex-col gap-1 items-end">
                    {movie.quality && (
                      <span className="bg-red-600/90 backdrop-blur-sm text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow">
                        {movie.quality}
                      </span>
                    )}
                  </div>

                  {movie.duration && (
                    <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/70 backdrop-blur-sm text-zinc-300 text-[10px] font-bold px-1.5 py-0.5 rounded">
                      <Clock className="w-3 h-3 text-red-400" />
                      <span>{movie.duration}</span>
                    </div>
                  )}

                  {/* Play Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 backdrop-blur-[2px]">
                    <div className="w-12 h-12 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xl shadow-red-950 transform scale-75 group-hover:scale-100 transition-transform">
                      <Play className="w-5 h-5 fill-white mr-0.5" />
                    </div>
                  </div>
                </div>

                {/* Title & Info */}
                <div className="p-3 flex-1 flex flex-col justify-between space-y-1.5">
                  <h4 className="text-xs sm:text-sm font-bold text-zinc-100 line-clamp-2 leading-snug group-hover:text-red-400 transition-colors">
                    {movie.title}
                  </h4>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1 border-t border-zinc-800/60">
                    <span className="text-red-400/90 font-medium">مشاهدة وتحميل</span>
                    <Download className="w-3 h-3 text-zinc-400" />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* 6. Pagination (Category View only) */}
      {!isSearching && !loading && movies.length > 0 && (
        <div className="flex items-center justify-center gap-3 pt-6 pb-4">
          <button
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm font-bold text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
            id="movies-prev-page"
          >
            <ChevronRight className="w-4 h-4" />
            <span>الصفحة السابقة</span>
          </button>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs font-mono font-bold text-red-400">
            <span>صفحة {currentPage}</span>
          </div>

          <button
            onClick={() => setCurrentPage(p => p + 1)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm font-bold text-zinc-300 hover:text-white hover:bg-zinc-800 transition-all cursor-pointer"
            id="movies-next-page"
          >
            <span>الصفحة التالية</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </motion.div>
  );
}
