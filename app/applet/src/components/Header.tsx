import React, { useState } from "react";
import { 
  Sparkles, 
  Search, 
  BookOpen, 
  Bookmark, 
  History, 
  Layers,
  Menu,
  X
} from "lucide-react";

interface HeaderProps {
  onNavigate: (view: any, branchId?: string, sourceId?: string) => void;
  currentView: string;
  onSearch: (query: string) => void;
}

export default function Header({
  onNavigate,
  currentView,
  onSearch,
}: HeaderProps) {
  const [searchVal, setSearchVal] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchVal.trim()) {
      onSearch(searchVal.trim());
      onNavigate("search");
    }
  };

  return (
    <header className="z-40 bg-zinc-950/95 backdrop-blur-xl border-b border-zinc-800/80 shadow-2xl sticky top-0" id="main-header" dir="rtl">
      <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-3 sm:gap-6">
          
          {/* Right: Brand Logo */}
          <div 
            onClick={() => onNavigate("home")} 
            className="cursor-pointer flex items-center gap-3 group select-none shrink-0"
            id="header-brand-logo"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl overflow-hidden border border-zinc-700/80 flex items-center justify-center bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-600 p-0.5 shadow-lg group-hover:scale-105 transition-all">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="flex flex-col text-right">
              <h1 className="text-sm sm:text-base font-black text-white tracking-tight flex items-center gap-1.5">
                <span>بوابة الترفيه</span>
              </h1>
              <span className="text-[10px] text-zinc-400 font-medium hidden sm:block">
                مانهو • روايات
              </span>
            </div>
          </div>

          {/* Center: Clean Category Tabs (Manhwa & Novels) */}
          <nav className="hidden md:flex items-center gap-1 bg-zinc-900/90 p-1 rounded-2xl border border-zinc-800 shadow-inner">
            <button
              onClick={() => onNavigate("home")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                currentView === "home"
                  ? "bg-zinc-800 text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>الرئيسية</span>
            </button>

            <button
              onClick={() => onNavigate("manhua")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                currentView === "manhua" || currentView === "webtoons" || currentView === "reader"
                  ? "bg-indigo-600 text-white shadow-md shadow-indigo-950/60"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
              }`}
              title="قسم مانهو"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>قسم مانهو</span>
            </button>

            <button
              onClick={() => onNavigate("novels")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                currentView === "novels" || currentView === "novel-details"
                  ? "bg-emerald-600 text-white shadow-md shadow-emerald-950/60"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
              }`}
              title="قسم روايات"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>قسم روايات</span>
            </button>
          </nav>

          {/* Left: Search & Utilities (Bookmarks, History) */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Quick Search */}
            <form onSubmit={handleSearchSubmit} className="relative hidden sm:flex items-center w-36 lg:w-56">
              <input
                type="text"
                placeholder="بحث عام..."
                value={searchVal}
                onChange={(e) => setSearchVal(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 rounded-xl py-2 px-3 pl-8 focus:outline-none focus:border-indigo-500 transition-all font-medium text-right"
                id="header-search-input"
              />
              <button
                type="submit"
                className="absolute left-2.5 p-0.5 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                id="header-search-submit-btn"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Bookmarks Quick Link */}
            <button
              onClick={() => onNavigate("mylists")}
              className={`p-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                currentView === "mylists" ? "border-amber-500/50 text-amber-400 bg-amber-950/30" : ""
              }`}
              title="المفضلة والمحفوظات"
            >
              <Bookmark className="w-4 h-4 text-amber-400" />
            </button>

            {/* History Quick Link */}
            <button
              onClick={() => onNavigate("history")}
              className={`p-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                currentView === "history" ? "border-indigo-500/50 text-indigo-400 bg-indigo-950/30" : ""
              }`}
              title="سجل القراءة"
            >
              <History className="w-4 h-4 text-indigo-400" />
            </button>

            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl transition-all cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Nav */}
        {mobileMenuOpen && (
          <div className="md:hidden pt-3 mt-3 border-t border-zinc-800/80 grid grid-cols-2 gap-2">
            <button
              onClick={() => { onNavigate("home"); setMobileMenuOpen(false); }}
              className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-zinc-200 flex items-center gap-2"
            >
              <Layers className="w-4 h-4 text-zinc-400" />
              <span>الرئيسية</span>
            </button>
            <button
              onClick={() => { onNavigate("manhua"); setMobileMenuOpen(false); }}
              className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-zinc-200 flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span>قسم مانهو</span>
            </button>
            <button
              onClick={() => { onNavigate("novels"); setMobileMenuOpen(false); }}
              className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-zinc-200 flex items-center gap-2 col-span-2"
            >
              <BookOpen className="w-4 h-4 text-emerald-400" />
              <span>قسم روايات</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
