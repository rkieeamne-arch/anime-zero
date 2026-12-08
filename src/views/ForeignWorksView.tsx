import React, { useState, useEffect } from "react";
import { Globe, RefreshCcw, BookOpen, ArrowRight } from "lucide-react";
import { Manhua } from "../types";
import { lunarMangaSourceHandler } from "../sources/lunarmanga";
import { webtoonsSourceHandler } from "../sources/webtoons";
import { getProxiedUrl } from "../sources/fetch";
import { SourceHandler } from "../sources/types";
import { HiddenWorkRecord, isWorkHidden } from "../utils/hiddenWorksFilter";

interface ForeignWorksViewProps {
  onSelectManhua: (id: string, optionalMangaShell?: Manhua) => void;
  onBack: () => void;
  hiddenWorks?: HiddenWorkRecord[];
}

const FOREIGN_SOURCES: { id: "lunarmanga" | "webtoons"; handler: SourceHandler }[] = [
  { id: "lunarmanga", handler: lunarMangaSourceHandler },
  { id: "webtoons", handler: webtoonsSourceHandler },
];

let foreignWorksSessionCache: Manhua[] | null = null;

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

function ForeignCover({ title, coverUrl }: { title: string; coverUrl?: string }) {
  const [failed, setFailed] = useState(false);
  const src = coverUrl ? getProxiedUrl(coverUrl) || coverUrl : "";

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#231713] via-[#120b0d] to-[#070507] flex flex-col items-center justify-center p-3 text-center">
        <BookOpen className="w-7 h-7 text-purple-400/50 mb-2" />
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

export default function ForeignWorksView({
  onSelectManhua,
  onBack,
  hiddenWorks = [],
}: ForeignWorksViewProps) {
  const [works, setWorks] = useState<Manhua[]>(() => foreignWorksSessionCache || []);
  const [loading, setLoading] = useState(() => !foreignWorksSessionCache);
  const [error, setError] = useState<string | null>(null);

  const loadForeignWorks = async (forceRefresh = false) => {
    if (!forceRefresh && foreignWorksSessionCache && foreignWorksSessionCache.length > 0) {
      setWorks(foreignWorksSessionCache);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled(
        FOREIGN_SOURCES.map(async (src) => {
          const raw = await src.handler.parsePopularList(1);
          return (raw || [])
            .filter((item) => item && item.title && item.url)
            .map(
              (item, idx): Manhua => ({
                id: item.id || `scr-${src.id}-${idx}`,
                title: String(item.title).trim(),
                description: item.description || "",
                coverUrl: item.cover || "",
                rating: typeof item.rating === "number" && item.rating > 0 ? item.rating : undefined,
                views: typeof item.views === "number" ? item.views : undefined,
                status: (item.status as Manhua["status"]) || undefined,
                author: item.author || undefined,
                artist: item.artist || undefined,
                categories: Array.isArray(item.categories) ? item.categories : [],
                releaseYear: typeof item.releaseYear === "number" ? item.releaseYear : undefined,
                chapters: [],
                latestChapter: item.latestChapter || "",
                sourceUrl: item.url,
                sourceId: src.id,
                type: "manhua",
              })
            );
        })
      );

      const buckets: Manhua[][] = results.map((r) =>
        r.status === "fulfilled" ? r.value : []
      );
      const maxLen = Math.max(0, ...buckets.map((b) => b.length));
      const merged: Manhua[] = [];
      const seenKeys = new Set<string>();

      for (let i = 0; i < maxLen; i++) {
        for (const bucket of buckets) {
          const item = bucket[i];
          if (!item) continue;
          const key = normalizeTitleKey(item.title) || item.id;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            merged.push(item);
          }
        }
      }

      foreignWorksSessionCache = merged;
      setWorks(merged);
      if (merged.length === 0) {
        setError("تعذر جلب الأعمال الأجنبية حالياً.");
      }
    } catch (err: any) {
      setError(err?.message || "تعذر تحميل الأعمال الأجنبية حالياً.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadForeignWorks(false);
  }, []);

  return (
    <div className="space-y-8 pb-20" dir="rtl" id="full-foreign-view">
      {/* Top Bar */}
      <div className="surface-panel rounded-3xl p-5 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600/15 border border-purple-500/35 flex items-center justify-center">
            <Globe className="w-5 h-5 text-purple-300" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-black text-[#f7f1eb]">
                الأعمال الأجنبية
              </h1>
              <span className="text-xs font-bold text-purple-300 tabular-nums">
                · {works.length} عمل
              </span>
            </div>
            <p className="text-xs text-[#bba698] mt-0.5">
              أحدث إصدارات المانهوا والويبتون الأجنبية المجمعة في مكان واحد.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadForeignWorks(true)}
            disabled={loading}
            className="btn-brown px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            id="foreign-refresh-btn"
          >
            <RefreshCcw className={`w-3.5 h-3.5 text-purple-300 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            id="foreign-back-home-btn"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>الرئيسية</span>
          </button>
        </div>
      </div>

      {/* Grid */}
      {loading && works.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
          {Array.from({ length: 18 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[2/3] rounded-2xl bg-[#19110e] border border-[#a86c48]/15 animate-pulse"
            />
          ))}
        </div>
      ) : error && works.length === 0 ? (
        <div className="surface-panel rounded-3xl py-16 text-center space-y-3">
          <p className="text-sm text-[#bba698]">{error}</p>
          <button
            type="button"
            onClick={() => loadForeignWorks(true)}
            className="btn-purple px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : works.filter(
          (w) =>
            !isWorkHidden(hiddenWorks, {
              kind: "manhua",
              id: w.id,
              title: w.title,
              sourceUrl: w.sourceUrl,
            })
        ).length === 0 ? (
        <div className="surface-panel rounded-3xl py-16 text-center text-xs text-[#bba698]">
          لا توجد أعمال متاحة حالياً.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
          {works
            .filter(
              (w) =>
                !isWorkHidden(hiddenWorks, {
                  kind: "manhua",
                  id: w.id,
                  title: w.title,
                  sourceUrl: w.sourceUrl,
                })
            )
            .map((work, index) => (
            <article
              key={`${work.id}-${index}`}
              onClick={() => onSelectManhua(work.id, work)}
              className="manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col"
            >
              <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                <ForeignCover title={work.title} coverUrl={work.coverUrl} />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75 pointer-events-none" />
              </div>

              <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                <h3
                  className="text-xs sm:text-sm font-bold text-[#f7f1eb] group-hover:text-purple-300 transition-colors line-clamp-2 leading-snug"
                  dir="auto"
                >
                  {work.title}
                </h3>
                <div className="text-[11px] text-purple-300/90 truncate tabular-nums">
                  {work.latestChapter || "مانهوا أجنبية"}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
