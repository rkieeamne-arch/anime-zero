import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { motion } from "motion/react";
import {
  CheckCircle2,
  Play,
  Bookmark,
  EyeOff,
  Trash2,
  BookOpen,
  ArrowRight,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { ReadingListItem, Manhua } from "../types";
import { getProxiedUrl } from "../sources/fetch";

interface MyListViewProps {
  readingList: ReadingListItem[];
  onRemoveFromList: (manhuaId: string) => Promise<void> | void;
  onSelectManhua: (id: string, optionalMangaShell?: Manhua) => void;
  onSelectAnime?: (animeUrl: string) => void;
  onBack: () => void;
  showAnime?: boolean;
  showManhwa?: boolean;
  showForeignManhwa?: boolean;
}

type MyListCategory = "reading" | "watched" | "plan" | "dropped";

const MY_LIST_TABS: {
  id: MyListCategory;
  label: string;
  emptyHint: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: "reading",
    label: "أشاهده حالياً",
    emptyHint: "لم تضف أي عمل قيد المشاهدة حالياً.",
    icon: Play,
  },
  {
    id: "watched",
    label: "تمت المشاهدة",
    emptyHint: "لم تضف أي عمل إلى قائمة تمت المشاهدة.",
    icon: CheckCircle2,
  },
  {
    id: "plan",
    label: "أرغب بمشاهدته",
    emptyHint: "لم تضف أي عمل للمشاهدة لاحقاً.",
    icon: Bookmark,
  },
  {
    id: "dropped",
    label: "لا أرغب بمشاهدته",
    emptyHint: "لا توجد أعمال مستبعدة في هذه القائمة.",
    icon: EyeOff,
  },
];

function ListItemCover({ title, coverUrl }: { title: string; coverUrl?: string }) {
  const [failed, setFailed] = useState(false);
  const src = coverUrl ? getProxiedUrl(coverUrl) || coverUrl : "";

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#231713] via-[#120b0d] to-[#070507] flex flex-col items-center justify-center p-3 text-center">
        <BookOpen className="w-7 h-7 text-red-500/45 mb-2" />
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

export default function MyListView({
  readingList = [],
  onRemoveFromList,
  onSelectManhua,
  onSelectAnime,
  onBack,
  showAnime = true,
  showManhwa = true,
  showForeignManhwa = true,
}: MyListViewProps) {
  const [activeCategory, setActiveCategory] = useState<MyListCategory>("reading");

  const pagerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<MyListCategory, HTMLButtonElement | null>>({
    reading: null,
    watched: null,
    plan: null,
    dropped: null,
  });
  const paneRefs = useRef<Record<MyListCategory, HTMLElement | null>>({
    reading: null,
    watched: null,
    plan: null,
    dropped: null,
  });
  const programmaticScrollLockUntilRef = useRef<number>(0);

  const cleanList = useMemo(
    () =>
      readingList.filter((item) => {
        if (item.workType === "novel") return false;
        const isAnime = item.workType === "anime" || item.sourceId === "anime";
        if (isAnime) return showAnime;
        if (!showManhwa) return false;
        const isForeign = ["lunarmanga", "webtoons"].includes(
          (item.sourceId || "").toLowerCase()
        );
        if (isForeign && !showForeignManhwa) return false;
        return true;
      }),
    [readingList, showAnime, showManhwa, showForeignManhwa]
  );

  const groupedItems = useMemo<Record<MyListCategory, ReadingListItem[]>>(() => {
    const groups: Record<MyListCategory, ReadingListItem[]> = {
      reading: [],
      watched: [],
      plan: [],
      dropped: [],
    };
    for (const item of cleanList) {
      if (item.listType === "watched" || item.listType === "favorite") {
        groups.watched.push(item);
      } else if (item.listType === "reading") {
        groups.reading.push(item);
      } else if (item.listType === "plan") {
        groups.plan.push(item);
      } else if (item.listType === "dropped") {
        groups.dropped.push(item);
      }
    }
    return groups;
  }, [cleanList]);

  const scrollToCategory = useCallback((cat: MyListCategory) => {
    setActiveCategory(cat);
    programmaticScrollLockUntilRef.current = Date.now() + 550;

    const paneEl = paneRefs.current[cat];
    if (paneEl) {
      paneEl.scrollIntoView({
        behavior: "smooth",
        inline: "start",
        block: "nearest",
      });
    }

    const tabEl = tabRefs.current[cat];
    if (tabEl) {
      tabEl.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, []);

  // Sync active tab automatically when the user swipes/scrolls horizontally between sections
  useEffect(() => {
    const root = pagerRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < programmaticScrollLockUntilRef.current) return;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            const cat = entry.target.getAttribute("data-category") as MyListCategory | null;
            if (cat) {
              setActiveCategory(cat);
              tabRefs.current[cat]?.scrollIntoView({
                behavior: "smooth",
                inline: "center",
                block: "nearest",
              });
            }
          }
        }
      },
      {
        root,
        threshold: 0.55,
      }
    );

    for (const tab of MY_LIST_TABS) {
      const el = paneRefs.current[tab.id];
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  const activeIndex = MY_LIST_TABS.findIndex((t) => t.id === activeCategory);
  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < MY_LIST_TABS.length - 1;

  const handleStep = (direction: -1 | 1) => {
    const nextIdx = activeIndex + direction;
    if (nextIdx >= 0 && nextIdx < MY_LIST_TABS.length) {
      scrollToCategory(MY_LIST_TABS[nextIdx].id);
    }
  };

  const handleOpenItem = (item: ReadingListItem) => {
    if ((item.workType === "anime" || item.sourceId === "anime") && item.sourceUrl && onSelectAnime) {
      onSelectAnime(item.sourceUrl);
      return;
    }

    const shell: Manhua = {
      id: item.manhuaId,
      title: item.manhuaTitle,
      coverUrl: item.manhuaCover,
      type: "manhua",
      sourceId: item.sourceId,
      sourceUrl: item.sourceUrl,
      categories: [],
      chapters: [],
      description: "",
    };
    onSelectManhua(item.manhuaId, shell);
  };

  return (
    <div className="w-full pb-20" dir="rtl" id="full-mylist-view">
      {/* Unboxed Full-Width Page Header */}
      <div className="flex items-center justify-between gap-4 pb-4">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-bold text-[#bba698] hover:text-[#f7f1eb] hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          id="mylist-back-home-btn"
        >
          <ArrowRight className="w-4 h-4" />
          <span>الرئيسية</span>
        </button>

        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black text-[#f7f1eb] whitespace-nowrap">
            قائمتي
          </h1>
          <span className="text-[11px] sm:text-xs font-semibold text-[#bba698]/85 tabular-nums whitespace-nowrap">
            ({cleanList.length})
          </span>
        </div>
      </div>

      {/* Side-by-Side Horizontal Scrollable Tab Bar (No boxed rectangles) */}
      <div className="az-glow-divider sticky top-0 z-20 bg-[var(--az-black)]/90 backdrop-blur-md border-b border-[#a86c48]/25 flex items-center justify-between gap-2">
        <nav
          role="tablist"
          aria-label="أقسام قائمتي"
          className="flex items-center gap-6 sm:gap-9 overflow-x-auto no-scrollbar flex-1"
        >
          {MY_LIST_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeCategory === tab.id;
            const count = groupedItems[tab.id].length;

            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => scrollToCategory(tab.id)}
                id={`mylist-page-cat-${tab.id}`}
                className={`relative py-3.5 text-xs sm:text-sm font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? "text-[#f7f1eb]"
                    : "text-[#bba698]/75 hover:text-[#f7f1eb]"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    isActive
                      ? "text-red-500 scale-110 drop-shadow-[0_0_8px_rgba(220,38,38,0.65)]"
                      : "text-[#bba698]/60"
                  }`}
                />
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] sm:text-[11px] font-semibold tabular-nums ${
                    isActive ? "text-red-400" : "text-[#bba698]/60"
                  }`}
                >
                  ({count})
                </span>
                {isActive && (
                  <motion.span
                    layoutId="mylist-active-tab-underline"
                    aria-hidden="true"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute bottom-0 inset-x-0 h-[3px] bg-gradient-to-l from-red-500 via-rose-400 to-purple-500 rounded-t-full shadow-[0_0_14px_rgba(220,38,38,0.8)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Quick Left / Right Step Arrows between Side-by-Side Sections */}
        <div className="hidden sm:flex items-center gap-1 shrink-0 ps-2">
          <button
            type="button"
            onClick={() => handleStep(-1)}
            disabled={!hasPrev}
            aria-label="القسم السابق"
            className="p-2 rounded-lg text-[#bba698] hover:text-[#f7f1eb] hover:bg-white/5 disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleStep(1)}
            disabled={!hasNext}
            aria-label="القسم التالي"
            className="p-2 rounded-lg text-[#bba698] hover:text-[#f7f1eb] hover:bg-white/5 disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Full-Page Side-by-Side Horizontal Scroll-Snap Sections */}
      <div
        ref={pagerRef}
        className="flex items-start overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar w-full"
      >
        {MY_LIST_TABS.map((tab) => {
          const items = groupedItems[tab.id];
          const isCurrent = activeCategory === tab.id;

          return (
            <section
              key={tab.id}
              ref={(el) => {
                paneRefs.current[tab.id] = el;
              }}
              data-category={tab.id}
              role="tabpanel"
              aria-labelledby={`mylist-page-cat-${tab.id}`}
              className={`w-full shrink-0 snap-start pt-6 min-h-[62vh] ${
                isCurrent ? "" : "max-h-[70vh] overflow-hidden"
              }`}
            >
              {items.length === 0 ? (
                <div className="w-full py-20 px-4 flex flex-col items-center justify-center text-center space-y-3.5">
                  <div className="az-float-slow relative w-16 h-16 rounded-2xl bg-gradient-to-br from-red-950/50 via-[#19110e] to-purple-950/40 border border-red-500/30 shadow-[0_0_30px_-6px_rgba(220,38,38,0.45)] flex items-center justify-center">
                    <tab.icon className="w-8 h-8 text-red-400/85" />
                  </div>
                  <p className="text-base sm:text-lg font-extrabold text-[#f7f1eb]">
                    {tab.emptyHint}
                  </p>
                  <p className="text-xs sm:text-sm text-[#bba698] max-w-md leading-relaxed">
                    افتح أي عمل واضغط على أيقونة الإضافة لحفظه في «{tab.label}»، أو مرّر يميناً ويساراً للتنقل بين الأقسام.
                  </p>
                  <button
                    type="button"
                    onClick={onBack}
                    className="az-sheen-layer btn-crimson mt-2 px-6 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    تصفح الأعمال
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 gap-4 sm:gap-5">
                  {items.map((item, idx) => (
                    <motion.article
                      key={item.id || item.manhuaId}
                      initial={{ opacity: 0, y: 14, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.25,
                        delay: Math.min(idx, 12) * 0.025,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      onClick={() => handleOpenItem(item)}
                      className="group relative cursor-pointer flex flex-col transition-transform duration-200 hover:-translate-y-1.5"
                    >
                      <div className="az-sheen-layer relative aspect-[2/3] rounded-xl overflow-hidden bg-[#120c0b] border border-white/[0.08] group-hover:border-red-500/65 shadow-[0_12px_26px_-10px_rgba(0,0,0,0.85)] group-hover:shadow-[0_18px_36px_-10px_rgba(220,38,38,0.48),0_0_24px_-6px_rgba(124,58,237,0.38)] transition-all duration-300">
                        <ListItemCover title={item.manhuaTitle} coverUrl={item.manhuaCover} />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent opacity-80 pointer-events-none" />
                        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-red-600/28 via-purple-600/12 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await onRemoveFromList(item.manhuaId);
                          }}
                          className="z-20 absolute top-2 left-2 p-1.5 rounded-full bg-black/75 hover:bg-red-600 text-[#f7f1eb] opacity-85 group-hover:opacity-100 cursor-pointer transition-all hover:scale-110"
                          title="إزالة من القائمة"
                          aria-label="إزالة من القائمة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <h3
                        className="mt-2.5 text-xs sm:text-sm font-bold text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug"
                        dir="auto"
                      >
                        {item.manhuaTitle}
                      </h3>
                      {(item.workType === "anime" || item.sourceId === "anime") && (
                        <span className="mt-0.5 text-[11px] font-semibold text-purple-300">
                          أنمي
                        </span>
                      )}
                    </motion.article>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
