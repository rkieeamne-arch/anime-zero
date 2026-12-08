import { BookOpen, Trash2, Clock, Play } from "lucide-react";
import { ReadingHistoryItem } from "../types";

interface HistoryViewProps {
  history: ReadingHistoryItem[];
  onSelectChapter: (manhuaId: string, chapterId: string, pageIndex: number) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
}

export default function HistoryView({
  history,
  onSelectChapter,
  onRemoveItem,
  onClearAll,
}: HistoryViewProps) {
  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      const options: Intl.DateTimeFormatOptions = {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      };
      return date.toLocaleDateString("ar-EG", options);
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="max-w-5xl mx-auto pb-16" id="history-view-container" dir="rtl">
      <div className="surface-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/35 flex items-center justify-center text-purple-300">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-black text-[#f7f1eb]">سجل المشاهدة</h1>
            <p className="text-xs text-[#bba698]">
              تابِع المشاهدة مباشرة من النقطة التي توقفت عندها
            </p>
          </div>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="btn-brown px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
            id="clear-all-history-btn"
          >
            <Trash2 className="w-3.5 h-3.5 text-red-400" />
            <span>مسح السجل بالكامل</span>
          </button>
        )}
      </div>

      {history.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {history.map((item) => (
            <div
              key={item.id}
              className="manhwa-card flex gap-4 p-4 rounded-2xl group relative overflow-hidden"
            >
              <div className="w-16 h-24 rounded-xl overflow-hidden bg-[#070507] shrink-0 border border-[#a86c48]/25">
                {item.manhuaCover ? (
                  <img
                    src={item.manhuaCover}
                    alt={item.manhuaTitle}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#19110e]">
                    <BookOpen className="w-5 h-5 text-red-400/50" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-extrabold text-[#bba698] truncate max-w-[200px]">
                      {item.manhuaTitle}
                    </h3>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveItem(item.id);
                      }}
                      className="p-1.5 rounded-lg text-[#bba698] hover:text-red-400 hover:bg-red-950/30 transition-colors cursor-pointer"
                      title="حذف من السجل"
                      id={`delete-history-item-${item.id}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <h4 className="text-xs sm:text-sm font-bold text-[#f7f1eb] truncate group-hover:text-red-400 transition-colors mt-0.5">
                    {item.chapterTitle}
                  </h4>

                  <p className="text-[11px] text-purple-300 font-semibold mt-1 tabular-nums">
                    توقفت عند الصفحة: {item.pageIndex + 1} ({item.progressPercent}%)
                  </p>
                </div>

                <div className="space-y-2 mt-2">
                  <div className="w-full bg-[#070507] h-1.5 rounded-full overflow-hidden border border-[#a86c48]/20">
                    <div
                      className="bg-red-600 h-full rounded-full"
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[#bba698]">
                    <span className="flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3 text-purple-400" />
                      <span>{formatDate(item.lastReadTime)}</span>
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectChapter(item.manhuaId, item.chapterId, item.pageIndex)
                      }
                      className="btn-crimson px-3 py-1.5 text-white font-bold rounded-xl flex items-center gap-1 cursor-pointer text-[11px] whitespace-nowrap"
                      id={`resume-history-${item.id}`}
                    >
                      <Play className="w-3 h-3 fill-white text-white" />
                      <span>استكمال</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="surface-panel rounded-3xl py-20 text-center space-y-4">
          <BookOpen className="w-12 h-12 mx-auto text-red-500/40 stroke-1" />
          <h3 className="text-sm font-bold text-[#f7f1eb]">سجل المشاهدة خالي تماماً</h3>
          <p className="text-xs text-[#bba698] max-w-sm mx-auto">
            ابدأ بتصفح الأعمال وسيُحفظ تقدمك هنا تلقائياً لمتابعة المشاهدة لاحقاً.
          </p>
        </div>
      )}
    </div>
  );
}
