import React, { useState, useEffect } from "react";
import {
  HardDrive,
  Trash2,
  BookOpen,
  ArrowRight,
  Play,
  RefreshCcw,
  Download,
} from "lucide-react";
import {
  getDownloadedManhuas,
  getDownloadedChapters,
  deleteDownloadedChapter,
  DownloadedManhua,
  DownloadedChapter,
} from "../utils/offlineDb";
import { getProxiedUrl } from "../sources/fetch";

interface DownloadsViewProps {
  onSelectOfflineChapter: (
    manhua: DownloadedManhua,
    chapter: DownloadedChapter
  ) => void;
  onBack: () => void;
}

function StorageCover({ title, coverUrl }: { title: string; coverUrl?: string }) {
  const [failed, setFailed] = useState(false);
  const src = coverUrl
    ? coverUrl.startsWith("data:") || coverUrl.startsWith("blob:")
      ? coverUrl
      : getProxiedUrl(coverUrl) || coverUrl
    : "";

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#231713] via-[#120b0d] to-[#070507] flex flex-col items-center justify-center p-3 text-center">
        <BookOpen className="w-7 h-7 text-emerald-400/55 mb-2" />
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

export default function DownloadsView({
  onSelectOfflineChapter,
  onBack,
}: DownloadsViewProps) {
  const [downloadedManhuas, setDownloadedManhuas] = useState<DownloadedManhua[]>([]);
  const [selectedManhua, setSelectedManhua] = useState<DownloadedManhua | null>(null);
  const [chapters, setChapters] = useState<DownloadedChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);

  const loadStorageData = async () => {
    setLoading(true);
    try {
      const list = await getDownloadedManhuas();
      setDownloadedManhuas(list);
      if (selectedManhua) {
        const stillThere = list.find((m) => m.id === selectedManhua.id);
        if (stillThere) {
          const chs = await getDownloadedChapters(selectedManhua.id);
          setChapters(chs);
        } else {
          setSelectedManhua(null);
          setChapters([]);
        }
      }
    } catch (err) {
      console.warn("Failed loading offline storage:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStorageData();
  }, []);

  const handleOpenStorageManhua = async (m: DownloadedManhua) => {
    setSelectedManhua(m);
    setConfirmDeleteChapterId(null);
    setLoading(true);
    try {
      const chs = await getDownloadedChapters(m.id);
      setChapters(chs);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteDownloadedChapter = async (
    chapterId: string,
    manhuaId: string
  ) => {
    if (confirmDeleteChapterId !== chapterId) {
      setConfirmDeleteChapterId(chapterId);
      return;
    }
    setConfirmDeleteChapterId(null);
    await deleteDownloadedChapter(chapterId, manhuaId);
    await loadStorageData();
  };

  return (
    <div className="space-y-7 pb-20" dir="rtl" id="full-storage-view">
      {/* Top Bar */}
      <div className="surface-panel rounded-3xl p-5 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center">
            <HardDrive className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-black text-[#f7f1eb]">
                التخزين المحلي
              </h1>
              <span className="text-xs font-bold text-emerald-400 tabular-nums">
                · {downloadedManhuas.length} عمل
              </span>
            </div>
            <p className="text-xs text-[#bba698] mt-0.5">
              الأعمال والفصول المحفوظة على جهازك للمشاهدة بدون إنترنت.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedManhua && (
            <button
              type="button"
              onClick={() => {
                setSelectedManhua(null);
                setChapters([]);
                setConfirmDeleteChapterId(null);
              }}
              className="btn-brown px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>الأعمال المحملة</span>
            </button>
          )}

          <button
            type="button"
            onClick={onBack}
            className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            id="storage-back-home-btn"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>الرئيسية</span>
          </button>
        </div>
      </div>

      {/* Content */}
      {loading && downloadedManhuas.length === 0 ? (
        <div className="surface-panel rounded-3xl py-16 text-center text-xs text-[#bba698] flex items-center justify-center gap-2">
          <RefreshCcw className="w-4 h-4 animate-spin text-emerald-400" />
          <span>جاري قراءة التخزين المحلي...</span>
        </div>
      ) : downloadedManhuas.length === 0 ? (
        <div className="surface-panel rounded-3xl py-16 px-4 text-center space-y-3 max-w-lg mx-auto">
          <Download className="w-8 h-8 text-emerald-400/75 mx-auto" />
          <p className="text-base font-black text-[#f7f1eb]">
            لا توجد أعمال منزلة على الجهاز حالياً
          </p>
          <p className="text-xs text-[#bba698] leading-relaxed">
            افتح أي عمل واضغط على زر التنزيل لحفظ الفصول ومشاهدتها لاحقاً بدون إنترنت.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="btn-crimson px-6 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            تصفح الأعمال
          </button>
        </div>
      ) : selectedManhua ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3.5 surface-panel rounded-2xl p-4">
            <div className="w-14 h-20 rounded-xl overflow-hidden shrink-0 bg-[#070507] border border-[#a86c48]/25">
              <StorageCover
                title={selectedManhua.title}
                coverUrl={selectedManhua.coverUrl}
              />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-black text-[#f7f1eb] truncate" dir="auto">
                {selectedManhua.title}
              </h2>
              <p className="text-xs text-emerald-400 font-bold mt-1 tabular-nums">
                {chapters.length} فصل محفوظ على الجهاز
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {chapters.map((ch) => (
              <div
                key={ch.id}
                onClick={() => onSelectOfflineChapter(selectedManhua, ch)}
                className="flex items-center justify-between p-3.5 rounded-2xl bg-[#160f0e] hover:bg-[#231715] border border-[#a86c48]/25 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-red-600/15 text-red-400 border border-red-500/30 flex items-center justify-center">
                    <Play className="w-4 h-4 fill-current" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                      {ch.title}
                    </p>
                    <p className="text-[11px] text-[#bba698] tabular-nums">
                      {ch.pages?.length || 0} صفحة
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteDownloadedChapter(ch.id, selectedManhua.id);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    confirmDeleteChapterId === ch.id
                      ? "bg-red-600 text-white"
                      : "bg-[#0d0809] text-[#bba698] hover:text-red-400 border border-[#a86c48]/25"
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {confirmDeleteChapterId === ch.id ? "تأكيد الحذف؟" : "حذف"}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
          {downloadedManhuas.map((m) => (
            <article
              key={m.id}
              onClick={() => handleOpenStorageManhua(m)}
              className="manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col"
            >
              <div className="relative aspect-[2/3] overflow-hidden bg-[#070507]">
                <StorageCover title={m.title} coverUrl={m.coverUrl} />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-75 pointer-events-none" />
              </div>
              <div className="p-3">
                <h3
                  className="text-xs sm:text-sm font-bold text-[#f7f1eb] group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug"
                  dir="auto"
                >
                  {m.title}
                </h3>
                <p className="text-[11px] text-emerald-400/90 mt-1 font-bold">
                  محفوظ على الجهاز
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
