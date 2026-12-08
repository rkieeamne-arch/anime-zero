import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  RefreshCcw,
  BookOpen,
  Lock,
  Scissors,
  Clock,
  X,
  ArrowRight,
  Tv,
} from "lucide-react";
import { Anime, Manhua } from "../types";
import { getProxiedUrl } from "../sources/fetch";
import {
  getCachedAllCatalog,
  getCachedArabicCatalog,
  loadAllCatalogPage,
  loadArabicCatalogPage,
  searchAllCatalogSources,
} from "../utils/catalogService";
import { searchAnime } from "../utils/animeScraper";
import { HiddenWorkRecord, isWorkHidden } from "../utils/hiddenWorksFilter";

interface SearchViewProps {
  onSelectManhua: (id: string, optionalMangaShell?: Manhua) => void;
  onSelectAnime: (anime: Anime) => void;
  onBack: () => void;
  showAnime?: boolean;
  showManhwa?: boolean;
  showForeignManhwa?: boolean;
  hiddenWorks?: HiddenWorkRecord[];
}

function SearchCover({
  title,
  coverUrl,
  isAnime,
}: {
  title: string;
  coverUrl?: string;
  isAnime?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const src = coverUrl ? getProxiedUrl(coverUrl) || coverUrl : "";

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#231713] via-[#120b0d] to-[#070507] flex flex-col items-center justify-center p-3 text-center">
        {isAnime ? (
          <Tv className="w-7 h-7 text-purple-400/50 mb-2" />
        ) : (
          <BookOpen className="w-7 h-7 text-red-500/45 mb-2" />
        )}
        <p className="text-xs font-bold text-[#f7f1eb] line-clamp-3 leading-snug" dir="auto">
          {title}
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
      onError={() => setFailed(true)}
    />
  );
}

const FOREIGN_SOURCE_IDS = new Set(["lunarmanga", "webtoons"]);

export default function SearchView({
  onSelectManhua,
  onSelectAnime,
  onBack,
  showAnime = true,
  showManhwa = true,
  showForeignManhwa = true,
  hiddenWorks = [],
}: SearchViewProps) {
  const filterManhwaList = (items: Manhua[]) => {
    if (!showManhwa) return [];
    return items.filter((item) => {
      if (!showForeignManhwa && FOREIGN_SOURCE_IDS.has((item.sourceId || "").toLowerCase())) {
        return false;
      }
      return !isWorkHidden(hiddenWorks, {
        kind: "manhua",
        id: item.id,
        title: item.title,
        sourceUrl: item.sourceUrl,
      });
    });
  };

  const initialCached = showManhwa
    ? showForeignManhwa
      ? getCachedAllCatalog()
      : getCachedArabicCatalog()
    : [];

  const [query, setQuery] = useState("");
  const [works, setWorks] = useState<Manhua[]>(() => filterManhwaList(initialCached));
  const [animes, setAnimes] = useState<Anime[]>([]);
  const [loading, setLoading] = useState(() => showManhwa && initialCached.length === 0);
  const [visibleCount, setVisibleCount] = useState(36);
  const [lockedNoticeWork, setLockedNoticeWork] = useState<Manhua | null>(null);
  const runIdRef = useRef(0);

  const loadAllCatalog = async (forceRefresh = false) => {
    const runId = ++runIdRef.current;
    if (!showManhwa) {
      setWorks([]);
      setAnimes([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setAnimes([]);
    try {
      const loader = showForeignManhwa ? loadAllCatalogPage : loadArabicCatalogPage;
      await loader(
        1,
        (worksSoFar) => {
          if (runIdRef.current !== runId) return;
          setWorks(filterManhwaList([...worksSoFar]));
          if (worksSoFar.length > 0) setLoading(false);
        },
        forceRefresh
      );
    } finally {
      if (runIdRef.current === runId) {
        setLoading(false);
      }
    }
  };

  const executeSearch = async (queryText: string) => {
    const clean = queryText.trim();
    const runId = ++runIdRef.current;
    setVisibleCount(36);

    if (!clean) {
      setAnimes([]);
      if (!showManhwa) {
        setWorks([]);
        setLoading(false);
        return;
      }
      const cached = showForeignManhwa
        ? getCachedAllCatalog()
        : getCachedArabicCatalog();
      if (cached.length > 0) {
        setWorks(filterManhwaList(cached));
        setLoading(false);
      } else {
        await loadAllCatalog(false);
      }
      return;
    }

    if (!showAnime && !showManhwa) {
      setAnimes([]);
      setWorks([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const tasks: Promise<any>[] = [];
    if (showManhwa) {
      tasks.push(
        searchAllCatalogSources(clean, (resultsSoFar) => {
          if (runIdRef.current !== runId) return;
          const filtered = filterManhwaList([...resultsSoFar]);
          setWorks(filtered);
          if (filtered.length > 0) setLoading(false);
        })
      );
    } else {
      setWorks([]);
    }

    if (showAnime) {
      tasks.push(
        searchAnime(clean).then((animeRes) => {
          if (runIdRef.current !== runId) return;
          setAnimes(animeRes || []);
          if ((animeRes || []).length > 0) setLoading(false);
        })
      );
    } else {
      setAnimes([]);
    }

    try {
      await Promise.allSettled(tasks);
    } finally {
      if (runIdRef.current === runId) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      executeSearch(query);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [query, showAnime, showManhwa, showForeignManhwa]);

  const handleOpenWork = (work: Manhua) => {
    if (work.isLocked) {
      setLockedNoticeWork(work);
      return;
    }
    onSelectManhua(work.id, work);
  };

  const visibleWorksList = filterManhwaList(works);
  const visibleAnimesList = animes.filter(
    (a) =>
      !isWorkHidden(hiddenWorks, {
        kind: "anime",
        id: a.id,
        title: a.title,
        sourceUrl: a.sourceUrl,
      })
  );
  const totalCount = visibleWorksList.length + visibleAnimesList.length;

  return (
    <div className="space-y-7 pb-20" dir="rtl" id="full-search-view">
      {/* Header & Search Bar */}
      <div className="surface-panel rounded-3xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-500/35 flex items-center justify-center">
              <Search className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-black text-[#f7f1eb]">
                  {query.trim() ? `نتائج البحث: "${query.trim()}"` : "البحث الشامل"}
                </h1>
                <span className="text-xs font-bold text-purple-300 tabular-nums">
                  · {totalCount} عمل
                </span>
              </div>
              <p className="text-xs text-[#bba698] mt-0.5">
                ابحث في جميع أعمال الأنمي والمانهوا بالاسم العربي أو الإنجليزي.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            id="search-back-home-btn"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>الرئيسية</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            executeSearch(query);
          }}
          className="flex items-center gap-2.5 max-w-2xl"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#bba698] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="اكتب اسم العمل للبحث..."
              className="w-full bg-[#0c0808] border border-[#a86c48]/35 focus:border-red-500 rounded-xl pr-10 pl-10 py-3 text-xs sm:text-sm text-[#f7f1eb] placeholder-[#bba698]/60 outline-none"
              id="full-search-input"
              dir="auto"
              autoFocus
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#bba698] hover:text-white cursor-pointer"
                aria-label="مسح البحث"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-crimson px-5 py-3 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5"
            id="full-search-submit-btn"
          >
            {loading && <RefreshCcw className="w-3.5 h-3.5 animate-spin" />}
            <span>بحث</span>
          </button>
        </form>
      </div>

      {/* Results */}
      {loading && totalCount === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
          {Array.from({ length: 18 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] rounded-2xl bg-[#19110e] border border-[#a86c48]/15 animate-pulse"
            />
          ))}
        </div>
      ) : totalCount === 0 ? (
        <div className="surface-panel rounded-3xl py-16 px-4 text-center space-y-2 max-w-md mx-auto">
          <p className="text-sm font-bold text-[#f7f1eb]">
            لا توجد نتائج مطابقة لبحثك
          </p>
          <p className="text-xs text-[#bba698]">
            جرب البحث بكلمات أخرى أو بالاسم الإنجليزي أو العربي.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
            {visibleAnimesList.map((anime, idx) => (
              <article
                key={`search-anime-${anime.id}-${idx}`}
                onClick={() => onSelectAnime(anime)}
                className="manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col"
              >
                <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                  <SearchCover title={anime.title} coverUrl={anime.coverUrl} isAnime />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75 pointer-events-none" />
                </div>
                <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                  <h3
                    className="text-xs sm:text-sm font-bold text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug"
                    dir="auto"
                  >
                    {anime.title}
                  </h3>
                  <div className="text-[11px] text-purple-300 font-semibold truncate">
                    أنمي{anime.animeType ? ` · ${anime.animeType}` : ""}
                  </div>
                </div>
              </article>
            ))}

            {visibleWorksList.slice(0, visibleCount).map((work, idx) => (
              <article
                key={`search-work-${work.id}-${idx}`}
                onClick={() => handleOpenWork(work)}
                className={`manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col ${
                  work.isLocked ? "border-dashed border-red-500/45" : ""
                }`}
              >
                <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                  <div className={work.isLocked ? "w-full h-full grayscale-[55%] opacity-65" : "w-full h-full"}>
                    <SearchCover title={work.title} coverUrl={work.coverUrl} />
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75 pointer-events-none" />

                  {work.isLocked && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                      <div className="az-cut-strip w-[125%] -rotate-12 py-1 px-2 flex items-center justify-center gap-1 text-[10px] font-black text-red-200 shadow-lg">
                        <Scissors className="w-3 h-3 text-red-400 shrink-0" />
                        <span>مقطوع · مقفل</span>
                        <Lock className="w-3 h-3 text-purple-300 shrink-0" />
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                  <h3
                    className={`text-xs sm:text-sm font-bold transition-colors line-clamp-2 leading-snug ${
                      work.isLocked
                        ? "text-[#bba698] line-through decoration-red-500/70"
                        : "text-[#f7f1eb] group-hover:text-red-400"
                    }`}
                    dir="auto"
                  >
                    {work.title}
                  </h3>
                  <div className="text-[11px] text-purple-300/90 truncate tabular-nums">
                    {work.isLocked ? (
                      <span className="text-red-400 font-semibold flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>يفتح بعد فترة</span>
                      </span>
                    ) : (
                      work.latestChapter || "مانهوا"
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>

          {visibleCount < visibleWorksList.length && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 36)}
                className="btn-brown px-7 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                id="search-load-more-btn"
              >
                عرض المزيد ({visibleWorksList.length - visibleCount})
              </button>
            </div>
          )}
        </>
      )}

      {/* Locked Notice Modal */}
      {lockedNoticeWork && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLockedNoticeWork(null)}
          dir="rtl"
        >
          <div
            className="surface-panel rounded-2xl max-w-md w-full p-6 text-center space-y-4 border border-red-500/40"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setLockedNoticeWork(null)}
                className="p-1 text-[#bba698] hover:text-white cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="w-16 h-16 bg-red-600/15 text-red-400 border border-dashed border-red-500/45 rounded-2xl flex items-center justify-center mx-auto gap-1">
              <Scissors className="w-6 h-6" />
              <Lock className="w-5 h-5 text-purple-300" />
            </div>
            <div className="space-y-2">
              <h3 className="text-base font-black text-[#f7f1eb]">
                العمل مغلق ومقطوع مؤقتاً
              </h3>
              <p className="text-xs font-bold text-red-300" dir="auto">
                {lockedNoticeWork.title}
              </p>
              <p className="text-xs text-[#bba698] leading-relaxed">
                هذا العمل مغلق حالياً من المصدر، وسيُفتح للمشاهدة بعد فترة تلقائياً.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLockedNoticeWork(null)}
              className="btn-crimson w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
