import { useState } from "react";
import { mockManhuas, defaultScraperSources } from "./data";
import { ReadingHistoryItem, ReaderSettings, Manhua, Chapter, ScraperSource, ReadingListItem } from "./types";

// Components
import Header from "./components/Header";
import BypassModal from "./components/BypassModal";

// Views
import HomeView from "./views/HomeView";
import ManhuaDetailsView from "./views/ManhuaDetailsView";
import ReaderView from "./views/ReaderView";
import SearchView from "./views/SearchView";
import HistoryView from "./views/HistoryView";
import MyListView from "./views/MyListView";
import WebtoonsView from "./views/WebtoonsView";
import NovelsView from "./views/NovelsView";
import NovelDetailsView from "./views/NovelDetailsView";

export default function App() {
  // Navigation Router state
  const [currentView, setCurrentView] = useState<
    "home" | "manhua" | "reader" | "search" | "history" | "mylists" | "webtoons" | "novels" | "novel-details"
  >("home");
  
  const [selectedManhuaId, setSelectedManhuaId] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  
  // Search parameters state passed to search view
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCategory, setSearchCategory] = useState<string | null>(null);
  
  // Scraper Sources & Cache
  const [sources] = useState<ScraperSource[]>(defaultScraperSources);
  const [manhuas, setManhuas] = useState<Manhua[]>(mockManhuas);
  const [scrapedManhuaCache, setScrapedManhuaCache] = useState<Manhua | null>(null);
  const [activeBranch, setActiveBranch] = useState<string>("all");
  const [selectedNovelSource, setSelectedNovelSource] = useState<string>("kolnovel");
  
  // Modals
  const [isBypassModalOpen, setIsBypassModalOpen] = useState(false);
  
  // Local Storage Bookmarks & Reading History (Zero Auth/Login Required!)
  const [readingList, setReadingList] = useState<ReadingListItem[]>(() => {
    try {
      const saved = localStorage.getItem("app_reading_list");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [history, setHistory] = useState<ReadingHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem("app_reading_history");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Reader Settings
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() => {
    try {
      const saved = localStorage.getItem("app_reader_settings");
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      readingMode: "webtoon",
      brightness: 100,
      zoom: 100,
      fitMode: "width",
      backgroundColor: "#09090b",
      showPageNumber: true,
      fullscreen: false,
      autoScroll: false,
      autoScrollSpeed: 1,
      showComments: false,
      enablePageCurl: false,
      pageCurlTransition: "simple",
    };
  });

  // Save Bookmarks to LocalStorage
  const handleAddToList = async (manhua: Manhua, listType: "favorite" | "reading" | "plan") => {
    const newItem: ReadingListItem = {
      id: "item-" + Date.now(),
      userId: "guest",
      manhuaId: manhua.id,
      listType,
      addedAt: new Date().toISOString(),
      manhuaTitle: manhua.title,
      manhuaCover: manhua.coverUrl,
    };
    setReadingList((prev) => {
      const filtered = prev.filter((i) => i.manhuaId !== manhua.id);
      const updated = [newItem, ...filtered];
      localStorage.setItem("app_reading_list", JSON.stringify(updated));
      return updated;
    });
  };

  const handleRemoveFromList = async (manhuaId: string) => {
    setReadingList((prev) => {
      const updated = prev.filter((i) => i.manhuaId !== manhuaId);
      localStorage.setItem("app_reading_list", JSON.stringify(updated));
      return updated;
    });
  };

  const handleClearHistory = () => {
    setHistory([]);
    localStorage.removeItem("app_reading_history");
  };

  const handleRemoveHistoryItem = (id: string) => {
    setHistory((prev) => {
      const updated = prev.filter((h) => h.id !== id);
      localStorage.setItem("app_reading_history", JSON.stringify(updated));
      return updated;
    });
  };

  const handleSelectManhua = (id: string, optionalMangaShell?: Manhua) => {
    if (optionalMangaShell) {
      setScrapedManhuaCache(optionalMangaShell);
      if (!manhuas.find((m) => m.id === optionalMangaShell.id)) {
        setManhuas((prev) => [...prev, optionalMangaShell]);
      }
    }
    setSelectedManhuaId(id);
    if ((optionalMangaShell as any)?.type === "novel" || optionalMangaShell?.sourceId === "novellunar" || optionalMangaShell?.sourceId === "kolnovel") {
      setCurrentView("novel-details");
    } else {
      setCurrentView("manhua");
    }
  };

  const handleSelectChapter = (chapterId: string, updatedManhua?: Manhua) => {
    if (updatedManhua) {
      setScrapedManhuaCache(updatedManhua);
    }
    setSelectedChapterId(chapterId);
    setCurrentView("reader");

    // Record History locally
    const m = updatedManhua || scrapedManhuaCache || manhuas.find((x) => x.id === selectedManhuaId);
    if (m && selectedManhuaId) {
      const ch = m.chapters?.find((c) => c.id === chapterId);
      const historyItem: ReadingHistoryItem = {
        id: "hist-" + Date.now(),
        manhuaId: selectedManhuaId,
        chapterId,
        chapterNumber: ch?.chapterNumber || 1,
        pageIndex: 0,
        progressPercent: 0,
        lastReadTime: new Date().toISOString(),
        manhuaTitle: m.title,
        manhuaCover: m.coverUrl,
        chapterTitle: ch?.title || (ch as any)?.name || "الفصل",
      };
      setHistory((prev) => {
        const filtered = prev.filter((h) => h.manhuaId !== selectedManhuaId);
        const updated = [historyItem, ...filtered].slice(0, 50);
        localStorage.setItem("app_reading_history", JSON.stringify(updated));
        return updated;
      });
    }
  };

  const handleSearchTrigger = (query: string) => {
    setSearchQuery(query);
    setSearchCategory(null);
    setCurrentView("search");
  };

  const handleNavigate = (view: any, branchId?: string, sourceId?: string) => {
    if (branchId) {
      setActiveBranch(branchId);
    }
    if (sourceId) {
      setSelectedNovelSource(sourceId);
    }
    if (view === "manhua") {
      setCurrentView("webtoons"); // Direct to English Manhwa
      return;
    }
    if (view === "novels") {
      setSelectedManhuaId(null);
      setScrapedManhuaCache(null);
    }
    setCurrentView(view);
  };

  const updateReaderSettings = (settings: Partial<ReaderSettings>) => {
    setReaderSettings((prev) => {
      const updated = { ...prev, ...settings };
      localStorage.setItem("app_reader_settings", JSON.stringify(updated));
      return updated;
    });
  };

  const activeManhua: Manhua = (scrapedManhuaCache?.id === selectedManhuaId && scrapedManhuaCache)
    ? scrapedManhuaCache
    : (manhuas.find((m) => m.id === selectedManhuaId) || ({
        id: selectedManhuaId || "manhua-default",
        title: "جاري التحميل...",
        description: "جاري جلب التفاصيل مباشرة من المصدر...",
        author: "غير معروف",
        artist: "غير معروف",
        status: "مستمر" as any,
        rating: 4.8,
        views: 0,
        coverUrl: "",
        categories: ["مانهوا"],
        chapters: [],
        releaseYear: 2026,
      } as Manhua));

  const activeChapter: Chapter = activeManhua?.chapters?.find((c) => c.id === selectedChapterId) || activeManhua?.chapters?.[0] || {
    id: selectedChapterId || "ch-1",
    manhuaId: activeManhua?.id || "manhua-default",
    chapterNumber: 1,
    title: "الفصل 1",
    releaseDate: "2026",
    pages: [],
    views: 0,
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-between selection:bg-indigo-500 selection:text-white" dir="rtl">
      
      {/* 1. TOP HEADER NAVIGATION BAR */}
      {currentView !== "reader" && (
        <Header 
          onNavigate={handleNavigate}
          currentView={currentView}
          onSearch={handleSearchTrigger}
        />
      )}

      {/* 2. MAIN CORE VIEW STAGE */}
      <main className={`flex-grow w-full ${currentView === "reader" ? "" : "max-w-7xl mx-auto px-4 py-6 sm:px-6"}`}>
        
        {/* HOMEPAGE: The Main Category Hubs */}
        {currentView === "home" && (
          <HomeView 
            onNavigate={handleNavigate}
            onSelectManhua={handleSelectManhua}
            sources={sources}
          />
        )}

        {/* WEBTOONS / FOREIGN MANHWA VIEW */}
        {currentView === "webtoons" && (
          <WebtoonsView 
            onSelectManhua={handleSelectManhua}
            onNavigate={handleNavigate}
            onBack={() => setCurrentView("home")}
          />
        )}

        {/* NOVELS VIEW */}
        {currentView === "novels" && (
          selectedManhuaId ? (
            <NovelDetailsView 
              manhua={(scrapedManhuaCache && scrapedManhuaCache.id === selectedManhuaId) ? scrapedManhuaCache : (manhuas.find(m => m.id === selectedManhuaId) || { id: selectedManhuaId, title: "تحميل...", type: "novel" })}
              onBack={() => {
                setSelectedManhuaId(null);
                setScrapedManhuaCache(null);
              }}
            />
          ) : (
            <NovelsView 
              activeBranch={activeBranch}
              sourceId={selectedNovelSource}
              onBack={() => setCurrentView("home")}
              onSelectManhua={(id, manhua) => {
                setScrapedManhuaCache(manhua);
                if (!manhuas.find(m => m.id === manhua.id)) {
                  setManhuas(prev => [...prev, manhua]);
                }
                setSelectedManhuaId(id);
                setCurrentView("novel-details");
              }}
            />
          )
        )}

        {/* NOVEL DETAILS VIEW */}
        {currentView === "novel-details" && (
          <NovelDetailsView 
            manhua={(scrapedManhuaCache && scrapedManhuaCache.id === selectedManhuaId) ? scrapedManhuaCache : (manhuas.find(m => m.id === selectedManhuaId) || { id: selectedManhuaId || "novel", title: "تحميل...", type: "novel" })}
            onBack={() => {
              setSelectedManhuaId(null);
              setScrapedManhuaCache(null);
              setCurrentView("novels");
            }}
          />
        )}

        {/* MANHUA DETAILS VIEW */}
        {currentView === "manhua" && activeManhua && (
          <ManhuaDetailsView 
            manhua={activeManhua}
            onSelectChapter={(chapterId, updated) => handleSelectChapter(chapterId, updated)}
            onSelectCategory={(cat) => {
              setSearchCategory(cat);
              setCurrentView("search");
            }}
            onBack={() => {
              setSelectedManhuaId(null);
              setCurrentView("home");
            }}
            user={null}
            readingList={readingList}
            onAddToList={handleAddToList}
            onRemoveFromList={handleRemoveFromList}
            onNavigate={handleNavigate}
          />
        )}

        {/* MANHUA CHAPTER READER VIEW */}
        {currentView === "reader" && activeManhua && (
          <ReaderView 
            manhua={activeManhua}
            chapter={activeChapter}
            readerSettings={readerSettings}
            updateReaderSettings={updateReaderSettings}
            onBackToManhua={() => setCurrentView("manhua")}
            onSelectChapter={(chId) => handleSelectChapter(chId)}
            onAddHistory={(item) => {
              const h: ReadingHistoryItem = {
                id: "hist-" + Date.now(),
                ...item,
                lastReadTime: new Date().toISOString(),
              };
              setHistory((prev) => [h, ...prev.filter(x => x.manhuaId !== item.manhuaId)].slice(0, 50));
            }}
            user={null}
            sources={sources}
          />
        )}

        {/* GLOBAL SEARCH VIEW */}
        {currentView === "search" && (
          <SearchView 
            manhuas={manhuas}
            initialQuery={searchQuery}
            initialCategory={searchCategory}
            onSelectManhua={handleSelectManhua}
            sources={sources}
            user={null}
            readingList={readingList}
            onAddToList={handleAddToList}
            onRemoveFromList={handleRemoveFromList}
            onNavigate={handleNavigate}
          />
        )}

        {/* BOOKMARKS / READING LIST VIEW */}
        {currentView === "mylists" && (
          <MyListView 
            user={null}
            readingList={readingList}
            onSelectManhua={handleSelectManhua}
            onRemoveFromList={handleRemoveFromList}
            onNavigate={handleNavigate}
          />
        )}

        {/* HISTORY VIEW */}
        {currentView === "history" && (
          <HistoryView 
            history={history}
            onSelectChapter={(manhuaId, chapterId) => {
              setSelectedManhuaId(manhuaId);
              setSelectedChapterId(chapterId);
              setCurrentView("reader");
            }}
            onRemoveItem={handleRemoveHistoryItem}
            onClearAll={handleClearHistory}
          />
        )}

      </main>

      {/* 3. CLOUDFLARE BYPASS / COOKIE MODAL */}
      <BypassModal
        isOpen={isBypassModalOpen}
        onClose={() => setIsBypassModalOpen(false)}
      />

      {/* 4. FOOTER */}
      {currentView !== "reader" && (
        <footer className="bg-zinc-950/90 border-t border-zinc-900 py-6 text-center text-xs text-zinc-500">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p>© 2026 بوابة الترفيه - مانهو • روايات</p>
            <p className="text-zinc-600">تصفح مباشر وسريع</p>
          </div>
        </footer>
      )}
    </div>
  );
}
