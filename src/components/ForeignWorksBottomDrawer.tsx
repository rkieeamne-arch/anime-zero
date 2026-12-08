import React, { useState, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ChevronUp,
  ChevronDown,
  Globe,
  BookOpen,
  ListChecks,
  Search,
  Library,
  HardDrive,
  Tv,
  ShieldAlert,
  Film,
  X,
} from "lucide-react";
import { ReadingListItem } from "../types";
import { SiteThemeMode } from "../utils/sitePreferences";

export type BottomDrawerTargetView =
  | "library"
  | "anime"
  | "manhwa"
  | "search"
  | "foreign"
  | "movies"
  | "mylist"
  | "storage";

interface ForeignWorksBottomDrawerProps {
  onNavigateView: (view: BottomDrawerTargetView) => void;
  readingList?: ReadingListItem[];
  showAnime?: boolean;
  showManhwa?: boolean;
  showForeignManhwa?: boolean;
  showMovies?: boolean;
  themeMode?: SiteThemeMode;
}

export default function ForeignWorksBottomDrawer({
  onNavigateView,
  readingList = [],
  showAnime = true,
  showManhwa = true,
  showForeignManhwa = true,
  showMovies = false,
  themeMode = "default",
}: ForeignWorksBottomDrawerProps) {
  const isLight = themeMode === "light";
  const [isOpen, setIsOpen] = useState(false);
  const [isAccountSectionOpen, setIsAccountSectionOpen] = useState(true);
  const [showForeignNotice, setShowForeignNotice] = useState(false);

  const cleanListCount = useMemo(
    () => readingList.filter((item) => item.workType !== "novel").length,
    [readingList]
  );

  const handleOpenTab = (view: BottomDrawerTargetView) => {
    setShowForeignNotice(false);
    setIsOpen(false);
    onNavigateView(view);
  };

  const handleConfirmForeignWorks = () => {
    setShowForeignNotice(false);
    setIsOpen(false);
    onNavigateView("foreign");
  };

  return (
    <>
      {/* Arrow-Only Bottom Trigger Handle (Zero text when closed) */}
      {!isOpen && (
        <div className="fixed bottom-0 inset-x-0 z-40 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="pointer-events-auto group flex items-center justify-center w-14 h-8 rounded-t-2xl bg-gradient-to-b from-[#261714] to-[#0b0809] border-t border-x border-red-500/45 hover:border-red-400 shadow-[0_-10px_28px_rgba(0,0,0,0.85),0_0_20px_-4px_rgba(220,38,38,0.4)] hover:shadow-[0_-10px_32px_rgba(220,38,38,0.45)] cursor-pointer transition-all hover:h-9"
            aria-label="فتح القائمة السفلية"
            id="open-foreign-bottom-drawer-btn"
          >
            <ChevronUp className="w-4 h-4 text-red-400 group-hover:text-white transition-transform group-hover:-translate-y-0.5" />
          </button>
        </div>
      )}

      {/* Bottom Navigation Menu (Matches site Obsidian/Espresso/Crimson/Purple theme, opens full-page views) */}
      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed inset-0 z-50 flex flex-col justify-end"
            dir="rtl"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/80 cursor-pointer"
            />

            <motion.section
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              className={`relative z-10 w-full max-w-lg mx-auto rounded-t-3xl shadow-[0_-24px_70px_rgba(0,0,0,0.92)] overflow-hidden border-t border-x ${
                isLight
                  ? "bg-white border-slate-200 text-slate-900"
                  : "bg-gradient-to-b from-[#17100e] via-[#0e0909] to-[#070507] border-[#a86c48]/35"
              }`}
              id="foreign-works-bottom-drawer"
            >
              <div className="p-5 sm:p-6 space-y-5">
                {/* Top Header Row */}
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-lg sm:text-xl font-black tracking-wide text-[#f7f1eb] select-none">
                    ANIME ZERO
                  </span>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full border text-[11px] font-semibold select-none ${
                        isLight
                          ? "bg-slate-100 border-slate-200 text-slate-600"
                          : "bg-[#211613] border-[#a86c48]/35 text-[#bba698]"
                      }`}
                    >
                      Navigation
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className={`p-1.5 rounded-full border transition-colors cursor-pointer ${
                        isLight
                          ? "bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 border-slate-200"
                          : "bg-[#1a1110] hover:bg-[#2a1c17] text-[#bba698] hover:text-white border-[#a86c48]/30 hover:border-red-500/50"
                      }`}
                      aria-label="إغلاق القائمة السفلية"
                      id="close-foreign-bottom-drawer-btn"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Primary Navigation Cards (Driven by SitePreferences visibility flags) */}
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {showManhwa && (
                      <button
                        type="button"
                        onClick={() => handleOpenTab("library")}
                        className={`az-sheen-layer group rounded-2xl border ${
                          isLight
                            ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                            : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                        } hover:border-red-500/60 hover:shadow-[0_10px_24px_-8px_rgba(220,38,38,0.45)] hover:-translate-y-0.5 py-4 px-2 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                        id="menu-card-library"
                      >
                        <Library className="w-5 h-5 text-red-400 group-hover:scale-110 transition-transform" />
                        <span className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                          مكتبة
                        </span>
                      </button>
                    )}

                    {showAnime && (
                      <button
                        type="button"
                        onClick={() => handleOpenTab("anime")}
                        className={`az-sheen-layer group rounded-2xl border ${
                          isLight
                            ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                            : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                        } hover:border-purple-400/60 hover:shadow-[0_10px_24px_-8px_rgba(124,58,237,0.45)] hover:-translate-y-0.5 py-4 px-2 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                        id="menu-card-anime"
                      >
                        <Tv className="w-5 h-5 text-purple-300 group-hover:scale-110 transition-transform" />
                        <span className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                          أنمي
                        </span>
                      </button>
                    )}

                    {showManhwa && (
                      <button
                        type="button"
                        onClick={() => handleOpenTab("manhwa")}
                        className={`az-sheen-layer group rounded-2xl border ${
                          isLight
                            ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                            : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                        } hover:border-red-500/60 hover:shadow-[0_10px_24px_-8px_rgba(220,38,38,0.45)] hover:-translate-y-0.5 py-4 px-2 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                        id="menu-card-manhwa"
                      >
                        <BookOpen className="w-5 h-5 text-red-400 group-hover:scale-110 transition-transform" />
                        <span className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                          مانهوا
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenTab("search")}
                      className={`az-sheen-layer group rounded-2xl border ${
                        isLight
                          ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                          : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                      } hover:border-red-500/60 hover:shadow-[0_10px_24px_-8px_rgba(220,38,38,0.45)] hover:-translate-y-0.5 py-4 px-2 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                      id="menu-card-search"
                    >
                      <Search className="w-5 h-5 text-amber-300 group-hover:scale-110 transition-transform" />
                      <span className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                        بحث
                      </span>
                    </button>

                    {showManhwa && showForeignManhwa && (
                      <button
                        type="button"
                        onClick={() => setShowForeignNotice(true)}
                        className={`az-sheen-layer group rounded-2xl border ${
                          isLight
                            ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                            : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                        } hover:border-purple-400/60 hover:shadow-[0_10px_24px_-8px_rgba(124,58,237,0.45)] hover:-translate-y-0.5 py-4 px-2 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                        id="menu-card-foreign"
                      >
                        <Globe className="w-5 h-5 text-purple-300 group-hover:scale-110 transition-transform" />
                        <span className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                          أعمال أجنبية
                        </span>
                      </button>
                    )}

                    {showMovies && (
                      <button
                        type="button"
                        onClick={() => handleOpenTab("movies")}
                        className={`az-sheen-layer group rounded-2xl border ${
                          isLight
                            ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                            : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                        } hover:border-amber-400/60 hover:shadow-[0_10px_24px_-8px_rgba(245,158,11,0.4)] hover:-translate-y-0.5 py-4 px-2 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                        id="menu-card-movies"
                      >
                        <Film className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
                        <span className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                          الأفلام
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Hairline Divider */}
                <div className="border-t border-[#a86c48]/20" />

                {/* My Account & Library Section ("حسابي ومكتبتي") */}
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setIsAccountSectionOpen((prev) => !prev)}
                    className="w-full flex items-center justify-between text-right cursor-pointer group"
                    aria-expanded={isAccountSectionOpen}
                  >
                    <span className="text-sm sm:text-base font-bold text-[#f7f1eb] group-hover:text-red-300 transition-colors">
                      حسابي ومكتبتي
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#bba698] group-hover:text-white transition-transform duration-200 ${
                        isAccountSectionOpen ? "" : "rotate-180"
                      }`}
                    />
                  </button>

                  {isAccountSectionOpen && (
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenTab("mylist")}
                        className={`az-sheen-layer group rounded-2xl border ${
                          isLight
                            ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                            : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                        } hover:border-red-500/60 hover:shadow-[0_10px_24px_-8px_rgba(220,38,38,0.45)] hover:-translate-y-0.5 py-4 px-3 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                        id="menu-card-mylist"
                      >
                        <ListChecks className="w-5 h-5 text-red-400 group-hover:scale-110 transition-transform" />
                        <span className="text-xs sm:text-sm font-bold text-[#f7f1eb] tabular-nums">
                          قائمتي ({cleanListCount})
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenTab("storage")}
                        className={`az-sheen-layer group rounded-2xl border ${
                          isLight
                            ? "bg-slate-100 hover:bg-slate-200 border-slate-200"
                            : "bg-[#1b1210] hover:bg-[#271a16] border-[#a86c48]/25"
                        } hover:border-emerald-400/60 hover:shadow-[0_10px_24px_-8px_rgba(16,185,129,0.35)] hover:-translate-y-0.5 py-4 px-3 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all`}
                        id="menu-card-storage"
                      >
                        <HardDrive className="w-5 h-5 text-emerald-400 group-hover:scale-110 transition-transform" />
                        <span className="text-xs sm:text-sm font-bold text-[#f7f1eb]">
                          التخزين
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </motion.section>
          </div>
        )}
      </AnimatePresence>

      {/* Refined 18+ Notice Dialog for Foreign Works */}
      <AnimatePresence>
        {showForeignNotice && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4"
            dir="rtl"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowForeignNotice(false)}
              className="fixed inset-0 bg-black/85 backdrop-blur-sm cursor-pointer"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="relative z-10 w-full max-w-md rounded-3xl bg-gradient-to-b from-[#1a110f] via-[#110b0c] to-[#080608] border border-[#a86c48]/35 shadow-[0_24px_70px_rgba(0,0,0,0.9)] p-6 sm:p-7 space-y-5 text-center"
              id="foreign-works-18plus-modal"
            >
              <button
                type="button"
                onClick={() => setShowForeignNotice(false)}
                className="absolute top-4 left-4 p-1.5 rounded-full bg-[#1e1412] hover:bg-[#2a1c17] text-[#bba698] hover:text-white border border-[#a86c48]/25 transition-colors cursor-pointer"
                aria-label="إغلاق التنويه"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-950/70 to-[#1f1312] border border-purple-400/35 flex items-center justify-center relative">
                <ShieldAlert className="w-6 h-6 text-purple-300" />
                <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-[#17100e] border border-[#a86c48]/50 text-[10px] font-black text-amber-200 tracking-tighter">
                  18+
                </span>
              </div>

              <div className="space-y-2">
                <h3 className="text-lg font-black text-[#f7f1eb]">
                  تنويه قبل الدخول للأعمال الأجنبية
                </h3>
                <p className="text-xs sm:text-sm text-[#c7b5a8] leading-relaxed">
                  يحتوي قسم الأعمال الأجنبية على بعض العناوين المصنفة للفئة العمرية{" "}
                  <span className="text-amber-200 font-bold">(+18)</span> لكونها تُعرض مباشرة من مصادرها العالمية. نرجو تأكيد رغبتك في المتابعة.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowForeignNotice(false)}
                  className="btn-brown py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                  id="foreign-notice-cancel-btn"
                >
                  تراجع
                </button>
                <button
                  type="button"
                  onClick={handleConfirmForeignWorks}
                  className="btn-crimson py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                  id="foreign-notice-confirm-btn"
                >
                  متابعة الدخول
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
