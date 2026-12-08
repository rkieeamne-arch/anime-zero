import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion } from "motion/react";
import {
  Play,
  ChevronRight,
  ChevronLeft,
  RefreshCcw,
  BookOpen,
  Lock,
  Scissors,
  Clock,
  X,
  Tv,
  ChevronDown,
  ChevronUp,
  Layers,
  Star,
  Calendar,
  Sparkles,
} from "lucide-react";
import { Anime, Chapter, Manhua } from "../types";
import { getProxiedUrl, unwrapProxiedUrl } from "../sources/fetch";
import {
  fetchHomeLiveFeed,
  formatRelativeArabicTime,
  getCachedHomeLiveFeed,
  HomeLiveFeedResult,
  HomeReleaseItem,
  HomeWorkItem,
} from "../utils/homeLiveFeed";
import {
  DetectedNewWork,
  getCanonicalWorkKey,
  getDetectedNewWorks,
  isWorkNewlyDetected,
  syncNewWorksFromFeed,
} from "../utils/newWorksDetector";
import { HiddenWorkRecord, isWorkHidden } from "../utils/hiddenWorksFilter";

interface HomeViewProps {
  onSelectManhua: (id: string, optionalMangaShell?: Manhua) => void;
  onSelectDirectChapter?: (manhuaShell: Manhua, chapter: Chapter) => void;
  onSelectAnime?: (anime: Anime) => void;
  onSelectEpisode?: (
    animeUrl: string,
    episodeUrl: string,
    epNum: number,
    animeTitle: string
  ) => void;
  showAnime?: boolean;
  showManhwa?: boolean;
  performanceMode?: boolean;
  onOpenSettings?: () => void;
  hiddenWorks?: HiddenWorkRecord[];
}

const LIVE_POLL_INTERVAL_MS = 10_000;
const SHOWCASE_DISPLAY_COUNT = 8;
const SHOWCASE_ROTATION_MS = 45_000;
const SHOWCASE_VISIT_STORAGE_KEY = "az_showcase_visit_offset_v1";

// Session cache for instant navigation back to Home while live 10s poll refreshes silently
let homeLiveSessionCache: HomeLiveFeedResult | null = null;
let sessionVisitOffsetCache: number | null = null;

function getInitialShowcaseOffset(): number {
  if (sessionVisitOffsetCache !== null) return sessionVisitOffsetCache;
  if (typeof window === "undefined") return 0;
  try {
    const prev = parseInt(localStorage.getItem(SHOWCASE_VISIT_STORAGE_KEY) || "0", 10) || 0;
    const next = (prev + 1) % 1000;
    localStorage.setItem(SHOWCASE_VISIT_STORAGE_KEY, String(next));
    const timeBucket = Math.floor(Date.now() / (2 * 60 * 1000)) % 1000;
    sessionVisitOffsetCache = next + timeBucket;
    return sessionVisitOffsetCache;
  } catch {
    return Math.floor(Date.now() / (2 * 60 * 1000)) % 1000;
  }
}

function selectRotatingShowcaseBatch(
  pool: HomeWorkItem[],
  batchOffset: number,
  count: number,
  newlyDetectedKeys: Set<string>
): HomeWorkItem[] {
  if (pool.length <= count) return pool;

  const animePool = pool.filter((w) => w.kind === "anime");
  const manhuaPool = pool.filter((w) => w.kind === "manhua");
  const picked: HomeWorkItem[] = [];
  const pickedKeys = new Set<string>();

  const pushUnique = (item?: HomeWorkItem) => {
    if (!item || picked.length >= count) return false;
    const ck = getCanonicalWorkKey(item);
    if (pickedKeys.has(ck)) return false;
    pickedKeys.add(ck);
    picked.push(item);
    return true;
  };

  // Include at most 2 newly detected works rotating with the batch so fresh releases get spotlighted
  const freshPool = pool.filter((w) => newlyDetectedKeys.has(getCanonicalWorkKey(w)));
  if (freshPool.length > 0) {
    const freshStart = batchOffset % freshPool.length;
    pushUnique(freshPool[freshStart]);
    if (freshPool.length > 2) {
      pushUnique(freshPool[(freshStart + 1) % freshPool.length]);
    }
  }

  // Rotate cleanly through both anime and manhua pools using coprime-friendly stride
  let aCursor = animePool.length > 0 ? (batchOffset * 3) % animePool.length : 0;
  let mCursor = manhuaPool.length > 0 ? (batchOffset * 3) % manhuaPool.length : 0;
  let guard = 0;

  while (picked.length < count && guard < pool.length * 2) {
    guard++;
    if (manhuaPool.length > 0 && picked.length < count) {
      pushUnique(manhuaPool[mCursor % manhuaPool.length]);
      mCursor++;
    }
    if (animePool.length > 0 && picked.length < count) {
      pushUnique(animePool[aCursor % animePool.length]);
      aCursor++;
    }
  }

  if (picked.length < count) {
    const fallbackStart = (batchOffset * 3) % pool.length;
    for (let i = 0; i < pool.length && picked.length < count; i++) {
      pushUnique(pool[(fallbackStart + i) % pool.length]);
    }
  }

  return picked;
}

function WorkCover({
  title,
  coverUrl,
  isAnime,
}: {
  title: string;
  coverUrl?: string;
  isAnime?: boolean;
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

  useEffect(() => {
    setFailed(false);
    setUseDirectFallback(false);
  }, [coverUrl]);

  const activeSrc = useDirectFallback ? directSrc : proxiedSrc;

  if (failed || !activeSrc) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#231713] via-[#120b0d] to-[#070507] flex flex-col items-center justify-center p-2.5 text-center">
        {isAnime ? (
          <Tv className="w-6 h-6 text-purple-400/50 mb-1.5" />
        ) : (
          <BookOpen className="w-6 h-6 text-red-500/45 mb-1.5" />
        )}
        <p className="text-[11px] font-bold text-[#f7f1eb] line-clamp-3 leading-snug" dir="auto">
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

export default function HomeView({
  onSelectManhua,
  onSelectDirectChapter,
  onSelectAnime,
  onSelectEpisode,
  showAnime = true,
  showManhwa = true,
  performanceMode = false,
  onOpenSettings,
  hiddenWorks = [],
}: HomeViewProps) {
  const initialSeed = homeLiveSessionCache || getCachedHomeLiveFeed();
  const [feed, setFeed] = useState<HomeLiveFeedResult | null>(() => initialSeed);
  const [loading, setLoading] = useState(!initialSeed);
  const [refreshing, setRefreshing] = useState(false);
  const [slideCursor, setSlideCursor] = useState(0);
  const [showcaseRotationOffset, setShowcaseRotationOffset] = useState<number>(() =>
    getInitialShowcaseOffset()
  );
  const [detectedNewWorks, setDetectedNewWorks] = useState<DetectedNewWork[]>(() =>
    getDetectedNewWorks()
  );
  const [isPaused, setIsPaused] = useState(false);
  const [showAllWorks, setShowAllWorks] = useState(false);
  const [visibleReleasesCount, setVisibleReleasesCount] = useState(24);
  const [lockedNoticeWork, setLockedNoticeWork] = useState<Manhua | null>(null);
  const [, setTimeTick] = useState(0);

  const isPollingRef = useRef(false);
  const horizontalStripRef = useRef<HTMLDivElement>(null);

  const runLivePoll = useCallback(async (showSpinner = false) => {
    if (isPollingRef.current) return;
    isPollingRef.current = true;
    if (showSpinner) setRefreshing(true);

    try {
      const nextFeed = await fetchHomeLiveFeed({ bypassCache: true });
      if (nextFeed.latestWorks.length > 0 || nextFeed.latestReleases.length > 0) {
        const { allDetected, newlyAdded } = syncNewWorksFromFeed(nextFeed);
        setDetectedNewWorks(allDetected);
        homeLiveSessionCache = nextFeed;
        setFeed((prev) => {
          if (!prev) return nextFeed;
          const prevWorksSig = prev.latestWorks
            .slice(0, 24)
            .map((w) => `${w.key}:${w.latestLabel || ""}`)
            .join("|");
          const nextWorksSig = nextFeed.latestWorks
            .slice(0, 24)
            .map((w) => `${w.key}:${w.latestLabel || ""}`)
            .join("|");
          const prevRelSig = prev.latestReleases
            .slice(0, 25)
            .map((r) => `${r.key}:${r.releaseLabel}`)
            .join("|");
          const nextRelSig = nextFeed.latestReleases
            .slice(0, 25)
            .map((r) => `${r.key}:${r.releaseLabel}`)
            .join("|");
          const prevFeatSig = prev.featuredWorks.map((f) => f.key).join("|");
          const nextFeatSig = nextFeed.featuredWorks.map((f) => f.key).join("|");

          if (
            newlyAdded.length === 0 &&
            prevWorksSig === nextWorksSig &&
            prevRelSig === nextRelSig &&
            prevFeatSig === nextFeatSig &&
            prev.latestWorks.length === nextFeed.latestWorks.length &&
            prev.latestReleases.length === nextFeed.latestReleases.length
          ) {
            return { ...prev, fetchedAt: nextFeed.fetchedAt };
          }
          return nextFeed;
        });
      }
    } catch (err) {
      console.warn("[HomeView] Live poll failed:", err);
    } finally {
      isPollingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Initial real fetch + strict 10-second live polling loop against upstream sources
  useEffect(() => {
    runLivePoll(!homeLiveSessionCache);

    const pollTimer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        runLivePoll(false);
      }
    }, LIVE_POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        const elapsed = Date.now() - (homeLiveSessionCache?.fetchedAt || 0);
        if (elapsed >= LIVE_POLL_INTERVAL_MS - 1000) {
          runLivePoll(false);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    // Keep relative timestamps accurate every 30s
    const timeTickTimer = setInterval(() => {
      setTimeTick((t) => (t + 1) % 1000);
    }, 30_000);

    return () => {
      clearInterval(pollTimer);
      clearInterval(timeTickTimer);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [runLivePoll]);

  const isKindAllowed = useCallback(
    (kind: "anime" | "manhua") =>
      (kind === "anime" && showAnime) || (kind === "manhua" && showManhwa),
    [showAnime, showManhwa]
  );

  const featuredWorks = useMemo(
    () =>
      (feed?.featuredWorks || []).filter(
        (w) =>
          isKindAllowed(w.kind) &&
          !isWorkHidden(hiddenWorks, {
            kind: w.kind,
            id: w.kind === "anime" ? w.anime?.id : w.manhua?.id,
            title: w.title,
            sourceUrl: w.kind === "anime" ? w.anime?.sourceUrl : w.manhua?.sourceUrl,
          })
      ),
    [feed, isKindAllowed, hiddenWorks]
  );
  const latestWorks = useMemo(
    () =>
      (feed?.latestWorks || []).filter(
        (w) =>
          isKindAllowed(w.kind) &&
          !isWorkHidden(hiddenWorks, {
            kind: w.kind,
            id: w.kind === "anime" ? w.anime?.id : w.manhua?.id,
            title: w.title,
            sourceUrl: w.kind === "anime" ? w.anime?.sourceUrl : w.manhua?.sourceUrl,
          })
      ),
    [feed, isKindAllowed, hiddenWorks]
  );
  const latestReleases = useMemo(
    () =>
      (feed?.latestReleases || []).filter(
        (r) =>
          isKindAllowed(r.kind) &&
          !isWorkHidden(hiddenWorks, {
            kind: r.kind,
            id: r.kind === "anime" ? r.anime?.id : r.manhua?.id,
            title: r.title,
            sourceUrl: r.kind === "anime" ? r.anime?.sourceUrl : r.manhua?.sourceUrl,
          })
      ),
    [feed, isKindAllowed, hiddenWorks]
  );

  const visibleDetectedNewWorks = useMemo(
    () =>
      detectedNewWorks.filter(
        (d) =>
          isKindAllowed(d.kind) &&
          !isWorkHidden(hiddenWorks, {
            kind: d.kind,
            id: d.kind === "anime" ? d.anime?.id : d.manhua?.id,
            title: d.title,
            sourceUrl: d.kind === "anime" ? d.anime?.sourceUrl : d.manhua?.sourceUrl,
          })
      ),
    [detectedNewWorks, isKindAllowed, hiddenWorks]
  );

  const detectedNewMap = useMemo(
    () => new Map(visibleDetectedNewWorks.map((d) => [d.canonicalKey, d])),
    [visibleDetectedNewWorks]
  );

  const newlyDetectedKeySet = useMemo(
    () => new Set(visibleDetectedNewWorks.map((d) => d.canonicalKey)),
    [visibleDetectedNewWorks]
  );

  const showcaseItems = useMemo(
    () =>
      selectRotatingShowcaseBatch(
        featuredWorks,
        showcaseRotationOffset,
        SHOWCASE_DISPLAY_COUNT,
        newlyDetectedKeySet
      ),
    [featuredWorks, showcaseRotationOffset, newlyDetectedKeySet]
  );

  useEffect(() => {
    if (showcaseItems.length <= 1 || isPaused || performanceMode) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const timer = setInterval(() => {
      setSlideCursor((prev) => prev + 1);
    }, 5200);
    return () => clearInterval(timer);
  }, [showcaseItems.length, isPaused, performanceMode]);

  // Periodically swap the batch of works shown in the showcase cards across the broader pool
  useEffect(() => {
    if (featuredWorks.length <= SHOWCASE_DISPLAY_COUNT || isPaused) return;
    const rotateTimer = setInterval(() => {
      setShowcaseRotationOffset((prev) => prev + 1);
      setSlideCursor(0);
    }, SHOWCASE_ROTATION_MS);
    return () => clearInterval(rotateTimer);
  }, [featuredWorks.length, isPaused]);

  const handlePrevSlide = () => {
    if (showcaseItems.length <= 1) return;
    setSlideCursor((prev) => prev - 1);
  };

  const handleNextSlide = () => {
    if (showcaseItems.length <= 1) return;
    setSlideCursor((prev) => prev + 1);
  };

  const handleWorkClick = (item: HomeWorkItem) => {
    if (item.kind === "anime" && item.anime) {
      onSelectAnime?.(item.anime);
      return;
    }
    if (item.manhua) {
      if (item.manhua.isLocked) {
        setLockedNoticeWork(item.manhua);
        return;
      }
      onSelectManhua(item.manhua.id, item.manhua);
    }
  };

  const handleReleaseWorkClick = (rel: HomeReleaseItem) => {
    if (rel.kind === "anime" && rel.anime) {
      onSelectAnime?.(rel.anime);
      return;
    }
    if (rel.manhua) {
      onSelectManhua(rel.manhua.id, rel.manhua);
    }
  };

  const handleReleaseActionClick = (rel: HomeReleaseItem) => {
    if (rel.kind === "anime" && rel.anime) {
      if (onSelectEpisode && rel.releaseUrl) {
        onSelectEpisode(
          rel.anime.sourceUrl,
          rel.releaseUrl,
          rel.episodeNumber || 1,
          rel.anime.title
        );
      } else {
        onSelectAnime?.(rel.anime);
      }
      return;
    }

    if (rel.manhua) {
      if (rel.isLocked) {
        setLockedNoticeWork(rel.manhua);
        return;
      }
      if (onSelectDirectChapter && rel.latestChapterObj) {
        onSelectDirectChapter(rel.manhua, rel.latestChapterObj);
      } else {
        onSelectManhua(rel.manhua.id, rel.manhua);
      }
    }
  };

  const scrollHorizontalStrip = (dir: "next" | "prev") => {
    const el = horizontalStripRef.current;
    if (!el) return;
    const distance = Math.max(280, Math.floor(el.clientWidth * 0.72));
    // In RTL container, negative scrollLeft moves forward towards newer/following cards visually on the left
    el.scrollBy({
      left: dir === "next" ? -distance : distance,
      behavior: "smooth",
    });
  };

  const activeShowcaseIdx = useMemo(() => {
    if (showcaseItems.length === 0) return 0;
    return (
      ((slideCursor % showcaseItems.length) + showcaseItems.length) %
      showcaseItems.length
    );
  }, [showcaseItems.length, slideCursor]);

  const activeShowcaseItem = showcaseItems[activeShowcaseIdx] || null;

  const releasesByTitle = useMemo(() => {
    const map = new Map<string, HomeReleaseItem[]>();
    for (const rel of latestReleases) {
      const k1 = rel.workKey;
      const k2 = rel.title.trim().toLowerCase();
      if (k1) {
        const arr = map.get(k1) || [];
        if (arr.length < 2) arr.push(rel);
        map.set(k1, arr);
      }
      if (k2) {
        const arr = map.get(k2) || [];
        if (arr.length < 2) arr.push(rel);
        map.set(k2, arr);
      }
    }
    return map;
  }, [latestReleases]);

  const visibleReleases = useMemo(
    () => latestReleases.slice(0, visibleReleasesCount),
    [latestReleases, visibleReleasesCount]
  );

  if (!showAnime && !showManhwa) {
    return (
      <div className="py-12" dir="rtl">
        <div className="surface-panel rounded-2xl max-w-md mx-auto p-6 text-center space-y-4">
          <BookOpen className="w-10 h-10 text-red-400/70 mx-auto" />
          <div className="space-y-1.5">
            <h2 className="text-base font-black text-[var(--az-cream)]">
              تم إخفاء الأنمي والمانهوا مؤقتاً
            </h2>
            <p className="text-xs text-[var(--az-sand)] leading-relaxed">
              لقد قمت بإخفاء كلا القسمين من إعدادات الموقع. يمكنك إعادتهما في أي وقت من صفحة الإعدادات.
            </p>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              فتح الإعدادات لاستعادتهم
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-20" dir="rtl">
      {/* 1. STACKED 3D COVERFLOW FEATURED SHOWCASE */}
      <section
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        aria-label="أبرز الأعمال"
      >
        {loading && showcaseItems.length === 0 ? (
          <div className="rounded-2xl sm:rounded-3xl bg-[#130b09]/95 border border-[#a86c48]/22 px-6 py-7 sm:px-10 sm:py-9 flex flex-col-reverse md:flex-row items-center justify-between gap-7 md:min-h-[340px]">
            <div className="flex-1 w-full space-y-3.5">
              <div className="h-3.5 w-32 rounded bg-[#2a1c17] animate-pulse" />
              <div className="h-8 sm:h-10 w-3/4 rounded-lg bg-[#2a1c17] animate-pulse" />
              <div className="h-4 w-full max-w-md rounded bg-[#2a1c17] animate-pulse" />
              <div className="h-10 w-32 rounded-xl bg-[#2a1c17] animate-pulse" />
            </div>
            <div className="w-[155px] sm:w-[185px] md:w-[200px] aspect-[2/3] rounded-2xl bg-[#211613] animate-pulse shrink-0" />
          </div>
        ) : activeShowcaseItem ? (
          <div className="rounded-2xl sm:rounded-3xl bg-[#130b09]/95 border border-[#a86c48]/22 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.92)] relative overflow-hidden px-5 py-6 sm:px-9 sm:py-8 md:px-12 md:py-9">
            {/* Subtle warm crimson & dark ambient aura behind the stacked deck */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(ellipse 46% 78% at 24% 52%, rgba(220, 38, 38, 0.14) 0%, transparent 72%), radial-gradient(ellipse 40% 60% at 80% 30%, rgba(124, 58, 237, 0.08) 0%, transparent 70%)",
              }}
            />

            <div className="relative z-10 flex flex-col-reverse md:flex-row items-center justify-between gap-6 md:gap-10 md:min-h-[300px]">
              {/* Right Column in RTL: Kicker, Title, Description, Red CTA, Dots & Arrows */}
              <div className="flex-1 min-w-0 w-full flex flex-col items-start text-right justify-center space-y-3.5 sm:space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-[13px]">
                  <span className="font-extrabold text-red-400">
                    {activeShowcaseItem.kind === "anime"
                      ? "أنمي مميز"
                      : "مانهوا مميزة"}
                  </span>
                  {activeShowcaseItem.latestLabel && (
                    <>
                      <span aria-hidden="true" className="text-white/25">
                        ·
                      </span>
                      <span className="font-semibold text-purple-300 tabular-nums">
                        {activeShowcaseItem.latestLabel}
                      </span>
                    </>
                  )}
                </div>

                <h1
                  className="text-2xl sm:text-3xl lg:text-[40px] font-black text-[#f7f1eb] leading-[1.18] line-clamp-2 cursor-pointer hover:text-red-400 transition-colors"
                  dir="auto"
                  onClick={() => handleWorkClick(activeShowcaseItem)}
                >
                  {activeShowcaseItem.title}
                </h1>

                {activeShowcaseItem.description && (
                  <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed line-clamp-3 max-w-xl">
                    {activeShowcaseItem.description}
                  </p>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => handleWorkClick(activeShowcaseItem)}
                    className="btn-crimson px-5 py-2.5 sm:px-6 sm:py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    id="featured-watch-btn"
                  >
                    {activeShowcaseItem.kind === "anime" ? (
                      <Play className="w-4 h-4 fill-white shrink-0" />
                    ) : (
                      <BookOpen className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {activeShowcaseItem.kind === "anime"
                        ? "شاهد الآن"
                        : "ابدأ القراءة"}
                    </span>
                  </button>
                </div>

                {showcaseItems.length > 1 && (
                  <div className="flex items-center gap-3 pt-1.5">
                    <button
                      type="button"
                      onClick={handlePrevSlide}
                      className="w-9 h-9 rounded-xl bg-[#1a100e] hover:bg-[#281613] border border-[#a86c48]/28 hover:border-red-500/55 text-[#f7f1eb] flex items-center justify-center transition-colors cursor-pointer"
                      aria-label="العمل السابق"
                      id="showcase-prev-btn"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    <div
                      className="flex items-center gap-1.5"
                      role="tablist"
                      aria-label="مؤشرات العرض"
                    >
                      {showcaseItems.map((item, idx) => {
                        const isActive = idx === activeShowcaseIdx;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-label={`عرض ${item.title}`}
                            onClick={() => setSlideCursor(idx)}
                            className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                              isActive
                                ? "w-6 bg-red-600 shadow-[0_0_12px_rgba(220,38,38,0.85)]"
                                : "w-1.5 bg-[#4a352f] hover:bg-[#7b574d]"
                            }`}
                          />
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={handleNextSlide}
                      className="w-9 h-9 rounded-xl bg-[#1a100e] hover:bg-[#281613] border border-[#a86c48]/28 hover:border-red-500/55 text-[#f7f1eb] flex items-center justify-center transition-colors cursor-pointer"
                      aria-label="العمل التالي"
                      id="showcase-next-btn"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Left Column in RTL: 5-Card 3D Fanned Coverflow Deck */}
              <motion.div
                dir="ltr"
                className="relative w-full md:w-[50%] lg:w-[48%] h-[230px] sm:h-[270px] md:h-[305px] flex items-center justify-center shrink-0 select-none touch-pan-y cursor-grab active:cursor-grabbing"
                drag={showcaseItems.length > 1 ? "x" : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.25}
                onDragEnd={(_, info) => {
                  if (info.offset.x < -36 || info.velocity.x < -200) {
                    handleNextSlide();
                  } else if (info.offset.x > 36 || info.velocity.x > 200) {
                    handlePrevSlide();
                  }
                }}
              >
                {showcaseItems.map((item, idx) => {
                  const total = showcaseItems.length;
                  let diff = idx - activeShowcaseIdx;
                  if (diff > total / 2) diff -= total;
                  if (diff < -total / 2) diff += total;
                  const absDiff = Math.abs(diff);

                  if (absDiff > 3 && total > 7) return null;

                  const isCenter = diff === 0;
                  const xPercent =
                    absDiff === 0
                      ? 0
                      : absDiff === 1
                        ? diff * 44
                        : absDiff === 2
                          ? diff * 41
                          : Math.sign(diff) * 105;

                  const scaleVal =
                    absDiff === 0
                      ? 1
                      : absDiff === 1
                        ? 0.84
                        : absDiff === 2
                          ? 0.69
                          : 0.55;

                  const opacityVal =
                    absDiff === 0
                      ? 1
                      : absDiff === 1
                        ? 0.82
                        : absDiff === 2
                          ? 0.44
                          : 0;

                  return (
                    <motion.button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        if (isCenter) {
                          handleWorkClick(item);
                        } else {
                          setSlideCursor((prev) => prev + diff);
                        }
                      }}
                      aria-label={
                        isCenter ? `فتح ${item.title}` : `تحديد ${item.title}`
                      }
                      style={{ zIndex: 30 - absDiff * 10 }}
                      animate={{
                        x: `${xPercent}%`,
                        scale: scaleVal,
                        opacity: opacityVal,
                      }}
                      transition={{
                        type: "spring",
                        stiffness: 230,
                        damping: 26,
                      }}
                      className={`group absolute w-[142px] sm:w-[172px] md:w-[196px] aspect-[2/3] rounded-2xl overflow-hidden bg-[#080507] cursor-pointer ${
                        isCenter
                          ? "border border-red-500/55 shadow-[0_22px_50px_-8px_rgba(0,0,0,0.95),0_0_28px_-6px_rgba(220,38,38,0.42)]"
                          : "border border-white/10 shadow-[0_14px_30px_-8px_rgba(0,0,0,0.85)]"
                      }`}
                    >
                      <WorkCover
                        title={item.title}
                        coverUrl={item.coverUrl}
                        isAnime={item.kind === "anime"}
                      />

                      {!isCenter && (
                        <div
                          aria-hidden="true"
                          className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${
                            absDiff === 1 ? "bg-black/35" : "bg-black/60"
                          }`}
                        />
                      )}

                      {isCenter && (
                        <div
                          dir="rtl"
                          className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/95 via-black/60 to-transparent text-right pointer-events-none"
                        >
                          <p
                            className="text-[11px] sm:text-xs font-extrabold text-white truncate"
                            dir="auto"
                          >
                            {item.title}
                          </p>
                          {item.latestLabel && (
                            <p className="text-[10px] font-bold text-red-400 truncate mt-0.5 tabular-nums">
                              {item.latestLabel}
                            </p>
                          )}
                        </div>
                      )}
                    </motion.button>
                  );
                })}
              </motion.div>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl bg-[#130b09]/95 border border-[#a86c48]/22 py-12 px-5 text-center space-y-3">
            <BookOpen className="w-10 h-10 text-red-500/50 mx-auto" />
            <p className="text-sm text-[#bba698]">
              تعذر تحميل الأعمال حالياً. تأكد من الاتصال ثم أعد المحاولة.
            </p>
            <button
              type="button"
              onClick={() => runLivePoll(true)}
              className="btn-crimson px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        )}
      </section>

      {/* 2. HORIZONTAL STRIP: LITERAL LATEST ADDED WORKS + "إظهار المزيد" BUTTON */}
      <section id="latest-works-section" className="space-y-4" aria-label="أحدث الأعمال">
        <div className="az-glow-divider flex flex-wrap items-center justify-between gap-3 border-b border-[#a86c48]/25 pb-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <span aria-hidden="true" className="w-1 h-6 rounded-full bg-gradient-to-b from-red-500 to-purple-500 shadow-[0_0_12px_rgba(220,38,38,0.75)]" />
            <h2 className="text-lg sm:text-xl font-black text-[#f7f1eb]">
              أحدث الأعمال
            </h2>
            {visibleDetectedNewWorks.length > 0 && (
              <>
                <span aria-hidden="true" className="text-[#6b4b3e]">·</span>
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300 tabular-nums">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{visibleDetectedNewWorks.length} عمل جديد</span>
                </span>
              </>
            )}

            {latestWorks.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllWorks((prev) => !prev)}
                className="btn-crimson px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                id="toggle-more-latest-works-btn"
              >
                <span>
                  {showAllWorks
                    ? "إظهار أقل"
                    : `إظهار المزيد (${latestWorks.length})`}
                </span>
                {showAllWorks ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!showAllWorks && latestWorks.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollHorizontalStrip("prev")}
                  className="btn-brown p-2 rounded-xl cursor-pointer"
                  aria-label="التمرير لليمين"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollHorizontalStrip("next")}
                  className="btn-brown p-2 rounded-xl cursor-pointer"
                  aria-label="التمرير لليسار"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => runLivePoll(true)}
              disabled={refreshing}
              className="btn-brown px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              id="refresh-home-live-btn"
            >
              <RefreshCcw className={`w-3.5 h-3.5 text-red-400 ${refreshing ? "animate-spin" : ""}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {loading && latestWorks.length === 0 ? (
          <div className="flex gap-4 overflow-hidden pb-2">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="w-36 sm:w-44 shrink-0 aspect-[2/3] rounded-2xl bg-[#19110e] border border-[#a86c48]/15 animate-pulse"
              />
            ))}
          </div>
        ) : showAllWorks ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
            {latestWorks.map((item, idx) => {
              const isNewWork = !item.isLocked && isWorkNewlyDetected(item, detectedNewMap);
              return (
              <motion.article
                key={`${item.key}-grid-${idx}`}
                initial={{ opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  duration: 0.25,
                  delay: Math.min(idx, 12) * 0.02,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onClick={() => handleWorkClick(item)}
                className={`manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col ${
                  item.isLocked
                    ? "border-dashed border-red-500/45"
                    : isNewWork || idx < 4
                      ? "border-red-500/40 shadow-[0_12px_28px_-10px_rgba(220,38,38,0.35)]"
                      : ""
                }`}
              >
                <div className="az-sheen-layer relative aspect-[2/3] overflow-hidden bg-[#070507]">
                  <div className={item.isLocked ? "w-full h-full grayscale-[55%] opacity-65" : "w-full h-full"}>
                    <WorkCover
                      title={item.title}
                      coverUrl={item.coverUrl}
                      isAnime={item.kind === "anime"}
                    />
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75 pointer-events-none" />
                  <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-red-600/25 via-purple-600/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                  <h3
                    className="text-xs sm:text-sm font-bold text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug"
                    dir="auto"
                    title={item.title}
                  >
                    {item.title}
                  </h3>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#bba698] truncate tabular-nums">
                    <span className="inline-flex items-center gap-1 truncate">
                      {item.kind === "anime" ? (
                        <Tv className="w-3 h-3 text-purple-300 shrink-0" />
                      ) : (
                        <BookOpen className="w-3 h-3 text-red-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {item.kind === "anime"
                          ? item.latestLabel && item.latestLabel !== "أنمي"
                            ? item.latestLabel
                            : "أنمي"
                          : item.latestLabel || "مانهوا"}
                      </span>
                    </span>
                    {isNewWork ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-300 shrink-0">
                        <Sparkles className="w-3 h-3" />
                        <span>عمل جديد</span>
                      </span>
                    ) : item.timestampMs ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-[#bba698]/75 shrink-0">
                        <Clock className="w-3 h-3 text-[#a86c48]" />
                        <span>{formatRelativeArabicTime(item.timestampMs)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </motion.article>
            );})}
          </div>
        ) : (
          <div
            ref={horizontalStripRef}
            className="flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory scroll-smooth"
          >
            {latestWorks.slice(0, 24).map((item, idx) => {
              const isNewWork = !item.isLocked && isWorkNewlyDetected(item, detectedNewMap);
              return (
              <motion.article
                key={`${item.key}-strip-${idx}`}
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  duration: 0.26,
                  delay: Math.min(idx, 9) * 0.028,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onClick={() => handleWorkClick(item)}
                className={`manhwa-card group w-36 sm:w-44 shrink-0 snap-start rounded-2xl overflow-hidden cursor-pointer flex flex-col ${
                  item.isLocked
                    ? "border-dashed border-red-500/45"
                    : isNewWork || idx < 4
                      ? "border-red-500/40 shadow-[0_12px_28px_-10px_rgba(220,38,38,0.35)]"
                      : ""
                }`}
              >
                <div className="az-sheen-layer relative aspect-[2/3] overflow-hidden bg-[#070507]">
                  <div className={item.isLocked ? "w-full h-full grayscale-[55%] opacity-65" : "w-full h-full"}>
                    <WorkCover
                      title={item.title}
                      coverUrl={item.coverUrl}
                      isAnime={item.kind === "anime"}
                    />
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75 pointer-events-none" />
                  <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-red-600/25 via-purple-600/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
                </div>

                <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                  <h3
                    className="text-xs sm:text-[13px] font-bold text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug"
                    dir="auto"
                    title={item.title}
                  >
                    {item.title}
                  </h3>
                  <div className="flex items-center justify-between gap-1 text-[11px] text-[#bba698] truncate tabular-nums">
                    <span className="inline-flex items-center gap-1 truncate text-purple-300/90">
                      {item.kind === "anime" ? (
                        <Tv className="w-3 h-3 text-purple-300 shrink-0" />
                      ) : (
                        <BookOpen className="w-3 h-3 text-red-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {item.kind === "anime"
                          ? item.latestLabel || "أنمي"
                          : item.latestLabel || "مانهوا"}
                      </span>
                    </span>
                    {isNewWork ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-300 shrink-0">
                        <Sparkles className="w-3 h-3" />
                        <span>عمل جديد</span>
                      </span>
                    ) : item.timestampMs ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-[#bba698]/75 shrink-0">
                        <Clock className="w-3 h-3 text-[#a86c48]" />
                        <span>{formatRelativeArabicTime(item.timestampMs)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </motion.article>
            );})}
          </div>
        )}
      </section>

      {/* 3. LATEST CHAPTERS & EPISODES (WORK + ITS LATEST RELEASED CHAPTER OR EPISODE) */}
      <section className="space-y-5" aria-label="أحدث الفصول والحلقات">
        <div className="az-glow-divider flex items-center justify-between gap-4 border-b border-[#a86c48]/25 pb-3.5">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="w-1 h-6 rounded-full bg-gradient-to-b from-red-500 to-purple-500 shadow-[0_0_12px_rgba(220,38,38,0.75)]" />
            <h2 className="text-lg sm:text-xl font-black text-[#f7f1eb]">
              أحدث الفصول والحلقات
            </h2>
            <span aria-hidden="true" className="text-[#6b4b3e]">·</span>
            <span className="text-xs font-bold text-[#bba698] tabular-nums">
              {latestReleases.length} تحديث
            </span>
          </div>
        </div>

        {loading && latestReleases.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {Array.from({ length: 12 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-2xl bg-[#19110e] border border-[#a86c48]/15 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {visibleReleases.map((rel, idx) => {
                const relTime = formatRelativeArabicTime(rel.timestampMs);
                const isFreshRelease =
                  !rel.isLocked &&
                  (idx < 6 ||
                    (!!rel.timestampMs &&
                      Date.now() - rel.timestampMs < 6 * 60 * 60 * 1000));

                return (
                  <motion.article
                    key={rel.key}
                    initial={{ opacity: 0, y: 14, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      duration: 0.25,
                      delay: Math.min(idx, 11) * 0.024,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className={`manhwa-card group rounded-2xl p-3 flex items-stretch gap-3.5 relative ${
                      isFreshRelease ? "az-fresh-card" : ""
                    }`}
                  >
                    {/* Subtle Corner Ambient Glow for Fresh Chapters */}
                    {isFreshRelease && (
                      <div
                        aria-hidden="true"
                        className="absolute -top-10 -left-10 w-28 h-28 rounded-full bg-red-600/18 blur-2xl pointer-events-none group-hover:bg-red-500/30 transition-colors"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => handleReleaseWorkClick(rel)}
                      className={`az-sheen-layer relative z-10 w-16 sm:w-[70px] aspect-[2/3] rounded-xl overflow-hidden bg-[#070507] shrink-0 cursor-pointer border transition-all duration-300 ${
                        isFreshRelease
                          ? "border-red-500/50 group-hover:border-red-400 group-hover:shadow-[0_0_20px_-4px_rgba(220,38,38,0.65)]"
                          : "border-[#a86c48]/25 group-hover:border-red-500/60"
                      }`}
                      aria-label={`فتح صفحة ${rel.title}`}
                    >
                      <WorkCover
                        title={rel.title}
                        coverUrl={rel.coverUrl}
                        isAnime={rel.kind === "anime"}
                      />
                    </button>

                    <div className="relative z-10 flex-1 min-w-0 flex flex-col justify-between py-0.5 text-right">
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => handleReleaseWorkClick(rel)}
                          className="text-right w-full cursor-pointer"
                        >
                          <h3
                            className="text-xs sm:text-sm font-extrabold text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug"
                            dir="auto"
                            title={rel.title}
                          >
                            {rel.title}
                          </h3>
                        </button>

                        <div className="flex items-center gap-1.5 text-[11px] text-[#bba698] tabular-nums">
                          <span>{rel.kind === "anime" ? "أنمي" : "مانهوا"}</span>
                          {relTime && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className={isFreshRelease ? "text-red-300 font-semibold" : "text-[#bba698]/85"}>
                                {relTime}
                              </span>
                            </>
                          )}
                          {isFreshRelease && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-black text-red-400">
                                <Sparkles className="w-3 h-3 text-amber-300" />
                                <span>جديد</span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleReleaseActionClick(rel)}
                        className={`az-sheen-layer group/btn mt-2 w-full px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-all duration-200 ${
                          rel.isLocked
                            ? "bg-red-950/25 border-red-500/35 text-red-300 hover:bg-red-950/40"
                            : isFreshRelease
                              ? "bg-gradient-to-l from-red-950/45 via-[#1c1112] to-purple-950/35 border-red-500/45 text-white hover:border-red-400 hover:shadow-[0_0_18px_-4px_rgba(220,38,38,0.6)]"
                              : "bg-[#1a1110] border-[#a86c48]/25 text-[#f7f1eb] hover:border-red-500/60 hover:bg-[#241614] hover:text-red-300"
                        }`}
                      >
                        <span className="truncate tabular-nums" dir="auto">
                          {rel.releaseLabel}
                        </span>
                        {rel.isLocked ? (
                          <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        ) : rel.kind === "anime" ? (
                          <Play className="w-3.5 h-3.5 text-purple-300 shrink-0 transition-transform duration-200 group-hover/btn:scale-110 group-hover/btn:-translate-x-0.5" />
                        ) : (
                          <BookOpen className="w-3.5 h-3.5 text-red-400 shrink-0 transition-transform duration-200 group-hover/btn:scale-110 group-hover/btn:-translate-x-0.5" />
                        )}
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </div>

            {visibleReleasesCount < latestReleases.length && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleReleasesCount((prev) => prev + 24)}
                  className="btn-brown px-7 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                  id="load-more-releases-btn"
                >
                  إظهار المزيد ({latestReleases.length - visibleReleasesCount})
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Locked Chapter/Work Notice Modal */}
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
                محتوى مقطوع ومقفل مؤقتاً
              </h3>
              <p className="text-xs font-bold text-red-300" dir="auto">
                {lockedNoticeWork.title}
              </p>
              <p className="text-xs text-[#bba698] leading-relaxed">
                هذا المحتوى مقفل حالياً من المصدر، وسيُفتح للمشاهدة بعد فترة تلقائياً.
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
