import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  Play,
  Search,
  Film,
  Star,
  Tv,
  ArrowRight,
  Loader2,
  X,
} from 'lucide-react';
import { Anime } from '../types';
import {
  fetchLatestEpisodes,
  fetchAnimeListPage,
  searchAnime,
} from '../utils/animeScraper';
import { HiddenWorkRecord, isWorkHidden } from '../utils/hiddenWorksFilter';

interface AnimeViewProps {
  onSelectAnime: (url: string) => void;
  onSelectEpisode: (
    animeUrl: string,
    episodeUrl: string,
    epNum: number,
    animeTitle: string
  ) => void;
  onBack?: () => void;
  hiddenWorks?: HiddenWorkRecord[];
}

export default function AnimeView({
  onSelectAnime,
  onSelectEpisode,
  onBack,
  hiddenWorks = [],
}: AnimeViewProps) {
  const [latestEpisodes, setLatestEpisodes] = useState<Anime[]>([]);
  const [recommendedSeries, setRecommendedSeries] = useState<Anime[]>([]);
  const [searchResults, setSearchResults] = useState<Anime[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [loadingLatest, setLoadingLatest] = useState(true);
  const [loadingRecs, setLoadingRecs] = useState(true);
  const [loadingMoreRecs, setLoadingMoreRecs] = useState(false);
  const [seriesPage, setSeriesPage] = useState(1);
  const [seriesTotalPages, setSeriesTotalPages] = useState(1);
  const [seriesHasMore, setSeriesHasMore] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        const episodes = await fetchLatestEpisodes();
        setLatestEpisodes(episodes);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingLatest(false);
      }

      try {
        const pageRes = await fetchAnimeListPage(1);
        setRecommendedSeries(pageRes.items);
        setSeriesPage(pageRes.page);
        setSeriesTotalPages(pageRes.totalPages);
        setSeriesHasMore(pageRes.hasNextPage);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingRecs(false);
      }
    }
    loadData();
  }, []);

  const handleLoadMoreSeries = async () => {
    if (loadingMoreRecs || !seriesHasMore) return;
    setLoadingMoreRecs(true);
    try {
      const nextPage = seriesPage + 1;
      const pageRes = await fetchAnimeListPage(nextPage);
      setRecommendedSeries((prev) => {
        const seen = new Set(prev.map((a) => a.sourceUrl || a.id));
        const combined = [...prev];
        for (const item of pageRes.items) {
          const key = item.sourceUrl || item.id;
          if (!seen.has(key)) {
            seen.add(key);
            combined.push(item);
          }
        }
        return combined;
      });
      setSeriesPage(pageRes.page);
      setSeriesTotalPages((prev) => Math.max(prev, pageRes.totalPages));
      setSeriesHasMore(pageRes.hasNextPage);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingMoreRecs(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setIsSearching(false);
      return;
    }

    setLoadingSearch(true);
    setIsSearching(true);
    try {
      const results = await searchAnime(searchQuery);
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

  const visibleSearchResults = searchResults.filter(
    (a) =>
      !isWorkHidden(hiddenWorks, {
        kind: 'anime',
        id: a.id,
        title: a.title,
        sourceUrl: a.sourceUrl,
      })
  );
  const visibleLatestEpisodes = latestEpisodes.filter(
    (a) =>
      !isWorkHidden(hiddenWorks, {
        kind: 'anime',
        id: a.id,
        title: a.title,
        sourceUrl: a.sourceUrl,
      })
  );
  const visibleRecommendedSeries = recommendedSeries.filter(
    (a) =>
      !isWorkHidden(hiddenWorks, {
        kind: 'anime',
        id: a.id,
        title: a.title,
        sourceUrl: a.sourceUrl,
      })
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3 }}
      className="space-y-10 pb-20 text-right"
      dir="rtl"
    >
      {/* Top Bar & Search */}
      <div className="surface-panel p-5 sm:p-6 rounded-3xl flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="btn-brown px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>الرئيسية</span>
            </button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <Tv className="w-5 h-5 text-red-400" />
              <h1 className="text-xl sm:text-2xl font-black text-[#f7f1eb]">
                قسم <span className="text-red-400">الأنمي</span>
              </h1>
            </div>
            <p className="text-xs text-[#bba698] mt-1">
              أحدث الحلقات ومسلسلات الأنمي المترجمة مباشرة
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2 w-full md:max-w-md">
          <div className="relative flex-grow">
            <input
              type="text"
              placeholder="ابحث عن أنمي..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#120b0d] border border-[#a86c48]/35 text-xs text-[#f7f1eb] placeholder-[#bba698]/60 rounded-xl py-2.5 px-4 pr-9 focus:outline-none focus:border-red-500 transition-all"
              dir="auto"
            />
            <Search className="absolute right-3 top-2.5 w-4 h-4 text-[#bba698]" />
            {isSearching && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute left-2.5 top-2.5 text-[#bba698] hover:text-white cursor-pointer"
                aria-label="إلغاء البحث"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="btn-crimson font-bold text-xs px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
          >
            بحث
          </button>
        </form>
      </div>

      {/* Search Results */}
      {isSearching && (
        <div className="space-y-5">
          <div className="flex items-center justify-between border-b border-[#a86c48]/20 pb-3">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-red-400" />
              <h2 className="text-base font-black text-[#f7f1eb]">
                نتائج البحث: &quot;{searchQuery}&quot;
              </h2>
            </div>
            <button
              type="button"
              onClick={clearSearch}
              className="btn-brown px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
            >
              إغلاق النتائج
            </button>
          </div>

          {loadingSearch ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <Loader2 className="w-9 h-9 text-red-500 animate-spin" />
              <p className="text-xs text-[#bba698]">جاري البحث في الأنمي...</p>
            </div>
          ) : visibleSearchResults.length === 0 ? (
            <div className="surface-panel text-center py-14 rounded-2xl space-y-3">
              <p className="text-sm text-[#bba698]">لم يتم العثور على نتائج مطابقة.</p>
              <button
                type="button"
                onClick={clearSearch}
                className="btn-brown text-xs px-4 py-2 rounded-xl font-bold cursor-pointer"
              >
                عودة
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {visibleSearchResults.map((anime, idx) => (
                <article
                  key={`${anime.id}-${idx}`}
                  onClick={() => anime.sourceUrl && onSelectAnime(anime.sourceUrl)}
                  className="manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col"
                >
                  <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                    {anime.coverUrl ? (
                      <img
                        src={anime.coverUrl}
                        alt={anime.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#bba698]">
                        <Film className="w-10 h-10" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75" />
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                    <h3
                      className="font-bold text-xs text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2"
                      dir="auto"
                    >
                      {anime.title}
                    </h3>
                    <span className="text-[11px] text-purple-300">أنمي</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {!isSearching && (
        <>
          {/* Latest Episodes Grid */}
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-[#a86c48]/20 pb-3">
              <div className="flex items-center gap-2">
                <Play className="w-4 h-4 text-red-400 fill-red-400" />
                <h2 className="text-lg font-black text-[#f7f1eb]">أحدث الحلقات المضافة</h2>
              </div>
              <span className="text-xs text-[#bba698] tabular-nums">
                {visibleLatestEpisodes.length} حلقة
              </span>
            </div>

            {loadingLatest ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[2/3] rounded-2xl bg-[#19110e] border border-[#a86c48]/15 animate-pulse"
                  />
                ))}
              </div>
            ) : visibleLatestEpisodes.length === 0 ? (
              <div className="text-center py-12 text-[#bba698] text-xs">
                لا تتوفر حلقات جديدة حالياً.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {visibleLatestEpisodes.map((anime, idx) => {
                  const ep = anime.episodes[0];
                  return (
                    <article
                      key={`ep-${anime.id}-${idx}`}
                      className="manhwa-card group rounded-2xl overflow-hidden flex flex-col"
                    >
                      <div
                        className="relative aspect-[2/3] overflow-hidden bg-[#070507] cursor-pointer"
                        onClick={() =>
                          ep && anime.sourceUrl
                            ? onSelectEpisode(anime.sourceUrl, ep.id, ep.episodeNumber, anime.title)
                            : anime.sourceUrl && onSelectAnime(anime.sourceUrl)
                        }
                      >
                        {anime.coverUrl ? (
                          <img
                            src={anime.coverUrl}
                            alt={anime.title}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#bba698]">
                            <Film className="w-10 h-10" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-80" />
                        <div className="absolute top-2.5 left-2.5 bg-red-600/95 text-white font-black text-[10px] px-2 py-0.5 rounded-md shadow">
                          {anime.latestEpisode || `الحلقة ${ep?.episodeNumber || 1}`}
                        </div>
                      </div>

                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <h3
                          onClick={() => anime.sourceUrl && onSelectAnime(anime.sourceUrl)}
                          className="text-xs font-bold text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug cursor-pointer"
                          dir="auto"
                        >
                          {anime.title}
                        </h3>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              ep &&
                              anime.sourceUrl &&
                              onSelectEpisode(anime.sourceUrl, ep.id, ep.episodeNumber, anime.title)
                            }
                            className="btn-crimson py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            <span>مشاهدة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => anime.sourceUrl && onSelectAnime(anime.sourceUrl)}
                            className="btn-brown py-1.5 rounded-lg text-[10px] font-bold cursor-pointer"
                          >
                            الحلقات
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Series List */}
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-[#a86c48]/20 pb-3">
              <div className="flex items-center gap-2">
                <Star className="w-4 h-4 text-purple-400 fill-purple-400/20" />
                <h2 className="text-lg font-black text-[#f7f1eb]">سلاسل الأنمي</h2>
              </div>
              <span className="text-xs text-[#bba698] tabular-nums">
                {visibleRecommendedSeries.length} سلسلة
              </span>
            </div>

            {loadingRecs ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[2/3] rounded-2xl bg-[#19110e] border border-[#a86c48]/15 animate-pulse"
                  />
                ))}
              </div>
            ) : visibleRecommendedSeries.length === 0 ? (
              <div className="text-center py-12 text-[#bba698] text-xs">
                لا تتوفر سلاسل حالياً.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                  {visibleRecommendedSeries.map((anime, idx) => {
                    const subLabel = [anime.animeType, anime.status].filter(Boolean).join(' · ');
                    return (
                      <article
                        key={`ser-${anime.id}-${idx}`}
                        onClick={() => anime.sourceUrl && onSelectAnime(anime.sourceUrl)}
                        className="manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col"
                      >
                        <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                          {anime.coverUrl ? (
                            <img
                              src={anime.coverUrl}
                              alt={anime.title}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#bba698]">
                              <Film className="w-10 h-10" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75" />
                        </div>
                        <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                          <h3
                            className="font-bold text-xs text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug"
                            dir="auto"
                          >
                            {anime.title}
                          </h3>
                          <span className="text-[11px] text-purple-300 truncate">
                            {subLabel || anime.latestEpisode || 'أنمي'}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {seriesHasMore && (
                  <div className="flex justify-center pt-3">
                    <button
                      type="button"
                      onClick={handleLoadMoreSeries}
                      disabled={loadingMoreRecs}
                      className="btn-brown px-7 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-2 disabled:opacity-60"
                      id="anime-series-load-more-btn"
                    >
                      {loadingMoreRecs && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                      )}
                      <span>
                        {loadingMoreRecs
                          ? 'جاري تحميل المزيد...'
                          : seriesTotalPages > 1
                            ? `عرض المزيد (صفحة ${seriesPage} من ${seriesTotalPages})`
                            : 'عرض المزيد'}
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </motion.div>
  );
}
