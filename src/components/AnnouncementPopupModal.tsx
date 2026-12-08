import { motion, AnimatePresence } from "motion/react";
import { Megaphone, X, Check } from "lucide-react";
import { SiteAnnouncement } from "../lib/firebaseDb";

interface AnnouncementPopupModalProps {
  announcement: SiteAnnouncement | null;
  onDismiss: (announcementId: string) => void;
  themeMode?: "default" | "dark" | "light";
}

export default function AnnouncementPopupModal({
  announcement,
  onDismiss,
  themeMode = "default",
}: AnnouncementPopupModalProps) {
  const isLight = themeMode === "light";

  return (
    <AnimatePresence>
      {announcement && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          dir="rtl"
          id="site-announcement-popup-modal"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => onDismiss(announcement.id)}
            className="fixed inset-0 bg-black/75 backdrop-blur-xs cursor-pointer"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="popup-announcement-title"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative z-10 w-full max-w-lg rounded-3xl border p-6 sm:p-7 space-y-5 shadow-2xl text-right ${
              isLight
                ? "bg-white border-slate-200 text-slate-900"
                : "surface-panel text-[#f7f1eb] border-amber-500/35"
            }`}
          >
            <button
              type="button"
              onClick={() => onDismiss(announcement.id)}
              className={`absolute top-4 left-4 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                isLight
                  ? "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  : "text-[#bba698] hover:bg-white/10 hover:text-white"
              }`}
              aria-label="إغلاق الإعلان"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3.5 pl-8">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500/20 to-red-600/20 border border-amber-500/35 flex items-center justify-center shrink-0">
                <Megaphone className="w-5 h-5 text-amber-400" />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#bba698]">
                  <span className={isLight ? "text-amber-700" : "text-amber-300"}>
                    {announcement.categoryLabel || "إعلان الموقع"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {new Date(announcement.createdAt).toLocaleDateString("ar-EG", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </div>

                <h2
                  id="popup-announcement-title"
                  className={`text-lg sm:text-xl font-black leading-snug ${
                    isLight ? "text-slate-900" : "text-[#f7f1eb]"
                  }`}
                >
                  {announcement.title}
                </h2>
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 text-xs sm:text-sm leading-relaxed whitespace-pre-line ${
                isLight
                  ? "bg-slate-50 border-slate-200 text-slate-700"
                  : "bg-[#0e090a]/80 border-white/[0.07] text-[#e7dbd2]"
              }`}
            >
              {announcement.body}
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => onDismiss(announcement.id)}
                id="popup-announcement-dismiss-btn"
                className="btn-crimson min-h-[44px] px-6 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>حسناً، فهمت</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
