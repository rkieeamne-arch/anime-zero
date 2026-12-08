import React, { useMemo, useState } from "react";
import { Heart, Trash2, ExternalLink, BookOpen } from "lucide-react";
import { ReadingListItem, Manhua } from "../types";
import { getProxiedUrl } from "../sources/fetch";

interface FavoritesViewProps {
  readingList: ReadingListItem[];
  onRemoveFromList: (manhuaId: string) => Promise<void> | void;
  onSelectManhua: (id: string, optionalMangaShell?: Manhua) => void;
  onNavigate: (view: "home" | "favorites" | "history") => void;
}

function FavoriteCover({ title, coverUrl }: { title: string; coverUrl?: string }) {
  const [failed, setFailed] = useState(false);
  const src = coverUrl ? getProxiedUrl(coverUrl) || coverUrl : "";

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#231713] via-[#120b0d] to-[#070507] flex flex-col items-center justify-center p-3 text-center">
        <BookOpen className="w-7 h-7 text-red-500/45 mb-2" />
        <p className="text-xs font-bold text-[#f7f1eb] line-clamp-3" dir="auto">
          {title}
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title}
      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export default function FavoritesView({
  readingList = [],
  onRemoveFromList,
  onSelectManhua,
  onNavigate,
}: FavoritesViewProps) {
  // Keep only manhua favorites (exclude any legacy novel entries)
  const favorites = useMemo(() => {
    return readingList.filter((item) => {
      if (item.workType === "novel") return false;
      return item.listType === "favorite" || !item.listType;
    });
  }, [readingList]);

  const handleOpenItem = (item: ReadingListItem) => {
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
    <div className="space-y-8 pb-16" dir="rtl">
      <div className="surface-panel rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <Heart className="w-5 h-5 fill-red-600 text-red-500" />
            <h1 className="text-2xl sm:text-3xl font-black text-[#f7f1eb]">
              المفضلة
            </h1>
            <span className="text-xs font-bold text-[#bba698] tabular-nums">
              · {favorites.length} عمل
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#bba698]">
            قائمة أعمال المانهوا المحفوظة لمتابعة مشاهدتها في أي وقت.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("home")}
          className="btn-brown px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          العودة للرئيسية
        </button>
      </div>

      {favorites.length === 0 ? (
        <div className="surface-panel rounded-3xl py-20 px-4 text-center max-w-xl mx-auto space-y-5">
          <div className="w-16 h-16 bg-red-600/15 border border-red-500/30 text-red-400 rounded-2xl flex items-center justify-center mx-auto">
            <Heart className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-black text-[#f7f1eb]">
              قائمة المفضلة فارغة حالياً
            </h2>
            <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed max-w-md mx-auto">
              اضغط على زر القلب في أي مانهوا لحفظها هنا والرجوع إليها بسرعة.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="btn-crimson px-6 py-2.5 text-white font-bold text-xs rounded-xl cursor-pointer"
          >
            تصفح الأعمال
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {favorites.map((item) => (
            <article
              key={item.id || item.manhuaId}
              onClick={() => handleOpenItem(item)}
              className="manhwa-card group relative rounded-2xl overflow-hidden flex flex-col h-full cursor-pointer"
            >
              <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                <FavoriteCover title={item.manhuaTitle} coverUrl={item.manhuaCover} />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-80" />

                <button
                  type="button"
                  onClick={async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    await onRemoveFromList(item.manhuaId);
                  }}
                  className="absolute top-2.5 left-2.5 p-2 rounded-full bg-[#070507]/85 hover:bg-red-600 text-[#f7f1eb] border border-[#a86c48]/30 backdrop-blur-md transition-all cursor-pointer"
                  title="إزالة من المفضلة"
                  aria-label="إزالة من المفضلة"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-3 flex flex-col flex-1 justify-between gap-2.5">
                <h3
                  className="font-bold text-xs sm:text-sm text-[#f7f1eb] group-hover:text-red-400 transition-colors line-clamp-2 leading-snug text-right"
                  dir="auto"
                >
                  {item.manhuaTitle}
                </h3>

                <div className="flex items-center justify-between pt-2 border-t border-[#a86c48]/15 text-[11px]">
                  <span className="text-[#bba698] tabular-nums">
                    {new Date(item.addedAt).toLocaleDateString("ar-EG", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  <span className="flex items-center gap-1 text-red-400 font-bold">
                    <span>مشاهدة</span>
                    <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
