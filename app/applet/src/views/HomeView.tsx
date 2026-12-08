import React, { useState } from "react";
import { 
  Sparkles, 
  BookOpen, 
  ArrowLeft, 
  ChevronLeft
} from "lucide-react";
import { Manhua, ScraperSource } from "../types";

interface HomeViewProps {
  onSelectManhua?: (id: string, optionalMangaShell?: Manhua) => void;
  onSelectChapter?: (manhuaId: string, chapterId: string) => void;
  onNavigate: (view: any, branchId?: string, sourceId?: string) => void;
  sources?: ScraperSource[];
}

type MainSectionId = "manhwa" | "novels";
type BranchId = "arabic" | "foreign";

interface SourceItem {
  id: string;
  name: string; // English ONLY
  targetView: string;
  targetBranch?: string;
  tags: string[];
}

const SECTION_DATA = {
  manhwa: {
    id: "manhwa" as const,
    title: "قسم مانهو",
    accentGradient: "from-indigo-600 via-purple-600 to-pink-600",
    borderGlow: "border-indigo-500/40 hover:border-indigo-400",
    bgGlow: "from-indigo-950/40 via-purple-950/20 to-zinc-950",
    icon: Sparkles,
  },
  novels: {
    id: "novels" as const,
    title: "قسم روايات",
    accentGradient: "from-emerald-500 via-teal-600 to-cyan-600",
    borderGlow: "border-emerald-500/40 hover:border-emerald-400",
    bgGlow: "from-emerald-950/40 via-teal-950/20 to-zinc-950",
    icon: BookOpen,
    branches: {
      arabic: {
        title: "الفرع العربي",
        sources: [
          {
            id: "kolnovel",
            name: "KolNovel",
            targetView: "novels",
            targetBranch: "novels-kol",
            tags: ["Arabic", "Translations"]
          },
          {
            id: "galaxynovels",
            name: "Galaxy Novels",
            targetView: "novels",
            targetBranch: "novels-galaxy",
            tags: ["Arabic", "Fantasy"]
          }
        ]
      },
      foreign: {
        title: "الفرع الأجنبي",
        sources: [
          {
            id: "kjnovels",
            name: "KJNovels",
            targetView: "novels",
            targetBranch: "novels-kj",
            tags: ["English", "Web Novels"]
          },
          {
            id: "novellunar",
            name: "NovelLunar",
            targetView: "novels",
            targetBranch: "novels-novellunar",
            tags: ["English", "Global"]
          },
          {
            id: "wtrlab-webplus",
            name: "WTR-Lab",
            targetView: "novels",
            targetBranch: "novels-wtr",
            tags: ["MTL AI", "100K+ Novels"]
          },
          {
            id: "novelcool",
            name: "NovelCool",
            targetView: "novels",
            targetBranch: "novels-web",
            tags: ["Global", "Web Novels"]
          },
          {
            id: "faloo",
            name: "Faloo",
            targetView: "novels",
            targetBranch: "novels-faloo",
            tags: ["Raw", "VIP"]
          }
        ]
      }
    }
  }
};

export default function HomeView({ onNavigate }: HomeViewProps) {
  const [selectedSection, setSelectedSection] = useState<MainSectionId | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<BranchId>("arabic");

  const handleSectionClick = (sectionId: MainSectionId) => {
    if (sectionId === "manhwa") {
      // Direct navigation to manhwa (Webtoons) without any extra sub-screen
      onNavigate("webtoons");
      return;
    }
    setSelectedSection(sectionId);
    setSelectedBranch("arabic");
  };

  const handleBackToMain = () => {
    setSelectedSection(null);
  };

  const handleSourceClick = (source: SourceItem) => {
    onNavigate(source.targetView, source.targetBranch, source.id);
  };

  // SCREEN 1: THE 2 MAIN SECTION CARDS ONLY
  if (!selectedSection) {
    return (
      <div className="min-h-[80vh] bg-zinc-950 text-zinc-100 py-10 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto flex flex-col justify-center" dir="rtl">
        <div className="text-center mb-10 sm:mb-14">
          <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight">
            اختر <span className="text-transparent bg-clip-text bg-gradient-to-l from-indigo-400 to-emerald-400">القسم</span>
          </h1>
        </div>

        {/* 2 Grand Portals (Manhwa & Novels) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {Object.values(SECTION_DATA).map((sec) => {
            const Icon = sec.icon;
            return (
              <div
                key={sec.id}
                onClick={() => handleSectionClick(sec.id)}
                className={`group rounded-3xl p-8 bg-gradient-to-b ${sec.bgGlow} border ${sec.borderGlow} shadow-2xl transition-all duration-300 hover:-translate-y-2 cursor-pointer flex flex-col justify-between min-h-[240px] relative overflow-hidden`}
              >
                <div className={`absolute top-0 right-0 w-40 h-40 bg-gradient-to-br ${sec.accentGradient} opacity-10 blur-3xl group-hover:opacity-30 transition-opacity pointer-events-none`} />

                <div className="space-y-4 relative z-10">
                  <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${sec.accentGradient} flex items-center justify-center text-white shadow-lg group-hover:scale-110 transition-transform`}>
                    <Icon className="w-7 h-7" />
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-black text-white group-hover:text-zinc-100 transition-colors">
                    {sec.title}
                  </h2>
                </div>

                <div className="pt-6 relative z-10">
                  <div className={`w-full py-3.5 rounded-2xl bg-gradient-to-l ${sec.accentGradient} text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg group-hover:shadow-indigo-500/30 transition-all`}>
                    <span>دخول {sec.title}</span>
                    <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // SCREEN 2: NOVELS BRANCH SELECTION (الفرع العربي والفرع الأجنبي)
  const currentSectionData = SECTION_DATA.novels;
  const activeBranchKey: BranchId = selectedBranch || "arabic";
  const currentBranchData = currentSectionData.branches[activeBranchKey];

  return (
    <div className="min-h-[80vh] bg-zinc-950 text-zinc-100 py-6 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto" dir="rtl">
      {/* Navigation Breadcrumb & Branch Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8 pb-4 border-b border-zinc-800/80">
        <button
          onClick={handleBackToMain}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white transition-all border border-zinc-800 text-xs sm:text-sm font-bold cursor-pointer"
        >
          <span>← العودة للرئيسية</span>
        </button>

        {/* Branch Toggle Tabs */}
        <div className="flex items-center gap-2 bg-zinc-900/90 p-1 rounded-2xl border border-zinc-800 shadow-md">
          <button
            onClick={() => setSelectedBranch("arabic")}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeBranchKey === "arabic"
                ? `bg-gradient-to-l ${currentSectionData.accentGradient} text-white shadow-lg`
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
            }`}
          >
            <span>الفرع العربي</span>
          </button>

          <button
            onClick={() => setSelectedBranch("foreign")}
            className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              activeBranchKey === "foreign"
                ? `bg-gradient-to-l ${currentSectionData.accentGradient} text-white shadow-lg`
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50"
            }`}
          >
            <span>الفرع الأجنبي</span>
          </button>
        </div>
      </div>

      {/* Sources Grid with English names ONLY */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-12">
        {currentBranchData.sources.map((source) => (
          <div
            key={source.id}
            onClick={() => handleSourceClick(source)}
            className="group rounded-2xl p-6 bg-zinc-900/80 hover:bg-zinc-900 border border-zinc-800 hover:border-emerald-500/50 transition-all duration-300 hover:-translate-y-1.5 cursor-pointer shadow-lg flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xl font-black text-white tracking-wide group-hover:text-emerald-400 transition-colors font-mono">
                  {source.name}
                </h3>
                <div className="p-2 rounded-xl bg-zinc-800 text-zinc-300 group-hover:bg-emerald-600 group-hover:text-white transition-all">
                  <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 mt-2">
                {source.tags.map((tag, i) => (
                  <span key={i} className="text-[11px] px-2.5 py-0.5 rounded-lg bg-zinc-950 text-zinc-400 border border-zinc-800 font-medium">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
