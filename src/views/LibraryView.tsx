import React, { useState, useEffect, useMemo } from "react";
import {
  ArrowRight,
  BookOpen,
  Clock,
  Library,
  Lock,
  RefreshCcw,
  Scissors,
  X,
} from "lucide-react";
import { Manhua } from "../types";
import { getProxiedUrl, unwrapProxiedUrl } from "../sources/fetch";
import {
  getCachedArabicCatalog,
  loadArabicCatalogPage,
} from "../utils/catalogService";
import { HiddenWorkRecord, isWorkHidden } from "../utils/hiddenWorksFilter";

interface LibraryViewProps {
  onSelectManhua: (id: string, optionalMangaShell?: Manhua) => void;
  onBack: () => void;
  title?: string;
  subtitle?: string;
  hiddenWorks?: HiddenWorkRecord[];
}

function LibraryCover({
  title,
  coverUrl,
}: {
  title: string;
  coverUrl?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [useDirectFallback, setUseDirectFallback] = useState(false);

  const { proxiedSrc, directSrc } = useMemo(() => {
    if (!coverUrl) return { proxiedSrc: "", directSrc: "" };
    let clean = unwrapProxiedUrl(coverUrl) || coverUrl.trim();
    if (clean.startsWith("http://")) clean = clean.replace("http://", "https://");
    return {
      proxiedSrc: getProxiedUrl(clean) || clean,
      directSrc: clean,
    };
  }, [coverUrl]);

  const activeSrc = useDirectFallback ? directSrc : proxiedSrc;

  if (failed || !activeSrc) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#231713] via-[#120b0d] to-[#070507] flex flex-col items-center justify-center p-3 text-center">
        <BookOpen className="w-7 h-7 text-red-500/45 mb-2" />
        <p
          className="text-xs font-bold text-[#f7f1eb] line-clamp-3 leading-snug"
          dir="auto"
        >
          {title}
        </p>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={title}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
      onError={() => {
        if (!useDirectFallback && directSrc && directSrc !== proxiedSrc) {
          setUseDirectFallback(true);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}

export default function LibraryView({
  onSelectManhua,
  onBack,
  title = "المكتبة الكاملة",
  subtitle = "جميع الأعمال العربية المترجمة في مكان واحد جاهزة للمشاهدة.",
  hiddenWorks = [],
}: LibraryViewProps) {
  const [works, setWorks] = useState<Manhua[]>(() => getCachedArabicCatalog());
  const [loading, setLoading] = useState(() => getCachedArabicCatalog().length === 0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [visibleCount, setVisibleCount] = useState(48);
  const [lockedNoticeWork, setLockedNoticeWork] = useState<Manhua | null>(null);

  const fetchInitial = async (forceRefresh = false) => {
    setLoading(true);
    try {
      await loadArabicCatalogPage(
        1,
        (worksSoFar) => {
          setWorks([...worksSoFar]);
          if (worksSoFar.length > 0) setLoading(false);
        },
        forceRefresh
      );
      setPage(1);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInitial(false);
  }, []);

  const handleLoadMore = async () => {
    if (visibleCount < works.length) {
      setVisibleCount((prev) => prev + 48);
      return;
    }

    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      await loadArabicCatalogPage(nextPage, (worksSoFar) => {
        setWorks([...worksSoFar]);
      });
      setPage(nextPage);
      setVisibleCount((prev) => prev + 48);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleCardClick = (work: Manhua) => {
    if (work.isLocked) {
      setLockedNoticeWork(work);
      return;
    }
    onSelectManhua(work.id, work);
  };

  const filteredWorks = useMemo(
    () =>
      works.filter(
        (w) =>
          !isWorkHidden(hiddenWorks, {
            kind: "manhua",
            id: w.id,
            title: w.title,
            sourceUrl: w.sourceUrl,
          })
      ),
    [works, hiddenWorks]
  );

  const visibleWorks = useMemo(
    () => filteredWorks.slice(0, visibleCount),
    [filteredWorks, visibleCount]
  );

  return (
    <div className="space-y-8 pb-20" dir="rtl" id="full-library-view">
      {/* Top Bar */}
      <div className="surface-panel rounded-3xl p-5 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-500/35 flex items-center justify-center">
            <Library className="w-5 h-5 text-red-400" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-black text-[#f7f1eb]">
                {title}
              </h1>
              <span className="text-xs font-bold text-purple-300 tabular-nums">
                · {works.length} عمل
              </span>
            </div>
            <p className="text-xs text-[#bba698] mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchInitial(true)}
            disabled={loading}
            className="btn-brown px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            id="library-refresh-btn"
          >
            <RefreshCcw
              className={`w-3.5 h-3.5 text-red-400 ${
                loading ? "animate-spin" : ""
              }`}
            />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            id="library-back-home-btn"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>الرئيسية</span>
          </button>
        </div>
      </div>

      {/* Works Grid */}
      {loading && works.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
          {Array.from({ length: 24 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] rounded-2xl bg-[#19110e] border border-[#a86c48]/15 animate-pulse"
            />
          ))}
        </div>
      ) : works.length === 0 ? (
        <div className="surface-panel rounded-3xl py-16 text-center space-y-3">
          <BookOpen className="w-10 h-10 text-red-500/50 mx-auto" />
          <p className="text-sm text-[#bba698]">
            تعذر تحميل المكتبة حالياً. حاول التحديث مجدداً.
          </p>
          <button
            type="button"
            onClick={() => fetchInitial(true)}
            className="btn-crimson px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
            {visibleWorks.map((work, idx) => (
              <article
                key={`${work.id}-${idx}`}
                onClick={() => handleCardClick(work)}
                className={`manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col ${
                  work.isLocked ? "border-dashed border-red-500/45" : ""
                }`}
              >
                <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                  <div
                    className={
                      work.isLocked
                        ? "w-full h-full grayscale-[55%] opacity-65"
                        : "w-full h-full"
                    }
                  >
                    <LibraryCover
                      title={work.title}
                      coverUrl={work.coverUrl}
                    />
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75 pointer-events-none" />

                  {work.isLocked && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                      <div className="az-cut-strip w-[125%] -rotate-12 py-1.5 px-3 flex items-center justify-center gap-1.5 text-[11px] font-black text-red-200 shadow-lg">
                        <Scissors className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span>مقطوع · مقفل</span>
                        <Lock className="w-3 h-3 text-purple-300 shrink-0" />
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                  <h3
                    className={`text-xs sm:text-sm font-bold transition-colors line-clamp-2 leading-snug ${
                      work.isLocked
                        ? "text-[#bba698] line-through decoration-red-500/70"
                        : "text-[#f7f1eb] group-hover:text-red-400"
                    }`}
                    dir="auto"
                    title={work.title}
                  >
                    {work.title}
                  </h3>

                  <div className="flex items-center gap-1.5 text-[11px] text-[#bba698] truncate">
                    {work.isLocked ? (
                      <span className="text-red-400 font-semibold flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>يفتح بعد فترة</span>
                      </span>
                    ) : work.latestChapter ? (
                      <span className="text-purple-300/90 truncate tabular-nums">
                        {work.latestChapter}
                      </span>
                    ) : (
                      <span>مانهوا مترجمة</span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="btn-brown px-7 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-2"
              id="library-load-more-btn"
            >
              {loadingMore && (
                <RefreshCcw className="w-3.5 h-3.5 animate-spin text-purple-300" />
              )}
              <span>
                {visibleCount < works.length
                  ? `عرض المزيد (${works.length - visibleCount})`
                  : "تحميل المزيد من الأعمال"}
              </span>
            </button>
          </div>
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
