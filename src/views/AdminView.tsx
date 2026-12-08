import React, { useState, useMemo, useEffect } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import {
  ShieldCheck,
  ArrowRight,
  Megaphone,
  Newspaper,
  Sparkles,
  Trash2,
  EyeOff,
  Eye,
  Search,
  Loader2,
  Check,
  Plus,
  BookOpen,
  Tv,
} from "lucide-react";
import {
  AnnouncementDisplayType,
  createSiteAnnouncement,
  deleteSiteAnnouncement,
  hideWorkFromSite,
  SiteAnnouncement,
  unhideWorkFromSite,
} from "../lib/firebaseDb";
import {
  HiddenWorkRecord,
  isWorkHidden,
  WorkKind,
} from "../utils/hiddenWorksFilter";
import { fetchHomeLiveFeed, getCachedHomeLiveFeed } from "../utils/homeLiveFeed";
import {
  getCachedAllCatalog,
  loadArabicCatalogPage,
  searchAllCatalogSources,
} from "../utils/catalogService";
import { fetchAnimeListPage, searchAnime } from "../utils/animeScraper";
import { getProxiedUrl } from "../sources/fetch";
import { SiteThemeMode } from "../utils/sitePreferences";

interface AdminViewProps {
  firebaseUser: FirebaseUser | null;
  isAdmin: boolean;
  announcements: SiteAnnouncement[];
  hiddenWorks: HiddenWorkRecord[];
  onAnnouncementsChanged: (next: SiteAnnouncement[]) => void;
  onHiddenWorksChanged: (next: HiddenWorkRecord[]) => void;
  themeMode: SiteThemeMode;
  onBack: () => void;
}

interface CandidateWork {
  key: string;
  kind: WorkKind;
  workId: string;
  title: string;
  sourceUrl?: string;
  coverUrl?: string;
}

export default function AdminView({
  firebaseUser,
  isAdmin,
  announcements,
  hiddenWorks,
  onAnnouncementsChanged,
  onHiddenWorksChanged,
  themeMode,
  onBack,
}: AdminViewProps) {
  const isLight = themeMode === "light";
  const [activeTab, setActiveTab] = useState<"announcements" | "hiddenWorks">(
    "announcements"
  );

  // Announcements form state
  const [annTitle, setAnnTitle] = useState("");
  const [annCategory, setAnnCategory] = useState("إعلان الإدارة");
  const [annDisplayType, setAnnDisplayType] =
    useState<AnnouncementDisplayType>("normal");
  const [annBody, setAnnBody] = useState("");
  const [annSubmitting, setAnnSubmitting] = useState(false);
  const [annDeletingId, setAnnDeletingId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  // Hidden works search & manual state
  const [workSearchQuery, setWorkSearchQuery] = useState("");
  const [poolCandidates, setPoolCandidates] = useState<CandidateWork[]>([]);
  const [searchCandidates, setSearchCandidates] = useState<CandidateWork[] | null>(
    null
  );
  const [searchingWorks, setSearchingWorks] = useState(false);
  const [hidingKey, setHidingKey] = useState<string | null>(null);
  const [unhidingId, setUnhidingId] = useState<string | null>(null);

  const [manualKind, setManualKind] = useState<WorkKind>("manhua");
  const [manualTitle, setManualTitle] = useState("");
  const [manualUrl, setManualUrl] = useState("");

  // Load initial candidate pool from cache/live feed + catalog + anime page 1 when opening hiddenWorks tab
  useEffect(() => {
    if (!isAdmin || activeTab !== "hiddenWorks") return;
    let cancelled = false;

    const collectPool = async () => {
      const map = new Map<string, CandidateWork>();
      const pushCandidate = (c: CandidateWork) => {
        if (!c.title.trim()) return;
        const mapKey = `${c.kind}:${c.sourceUrl || c.workId || c.title.toLowerCase()}`;
        if (!map.has(mapKey)) {
          map.set(mapKey, c);
        }
      };

      const feed =
        getCachedHomeLiveFeed() ||
        (await fetchHomeLiveFeed({ bypassCache: false }).catch(() => null));
      if (feed) {
        for (const item of [...feed.featuredWorks, ...feed.latestWorks]) {
          pushCandidate({
            key: item.key,
            kind: item.kind,
            workId:
              item.kind === "anime"
                ? item.anime?.id || ""
                : item.manhua?.id || "",
            title: item.title,
            sourceUrl:
              item.kind === "anime"
                ? item.anime?.sourceUrl
                : item.manhua?.sourceUrl,
            coverUrl: item.coverUrl,
          });
        }
      }

      const cachedCatalog = getCachedAllCatalog();
      if (cachedCatalog.length > 0) {
        for (const m of cachedCatalog.slice(0, 60)) {
          pushCandidate({
            key: `manhua:${m.id}`,
            kind: "manhua",
            workId: m.id,
            title: m.title,
            sourceUrl: m.sourceUrl,
            coverUrl: m.coverUrl,
          });
        }
      } else {
        await loadArabicCatalogPage(1, (items) => {
          if (cancelled) return;
          for (const m of items.slice(0, 40)) {
            pushCandidate({
              key: `manhua:${m.id}`,
              kind: "manhua",
              workId: m.id,
              title: m.title,
              sourceUrl: m.sourceUrl,
              coverUrl: m.coverUrl,
            });
          }
        }).catch(() => {});
      }

      const animePage = await fetchAnimeListPage(1).catch(() => null);
      if (animePage?.items) {
        for (const a of animePage.items.slice(0, 30)) {
          pushCandidate({
            key: `anime:${a.id}`,
            kind: "anime",
            workId: a.id,
            title: a.title,
            sourceUrl: a.sourceUrl,
            coverUrl: a.coverUrl,
          });
        }
      }

      if (!cancelled) {
        setPoolCandidates(Array.from(map.values()));
      }
    };

    collectPool();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, activeTab]);

  if (!isAdmin || !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto py-16 px-4 text-center space-y-4" dir="rtl">
        <div className="w-14 h-14 rounded-2xl bg-red-600/15 border border-red-500/35 flex items-center justify-center mx-auto text-red-400">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h1 className="text-lg font-black text-[var(--az-cream)]">
          هذه الصفحة مخصصة للإدارة فقط
        </h1>
        <p className="text-xs text-[var(--az-sand)] leading-relaxed">
          يرجى تسجيل الدخول بحساب الإدارة المعتمد للوصول إلى أدوات النشر وإدارة المحتوى.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          العودة
        </button>
      </div>
    );
  }

  const showTempNotice = (msg: string) => {
    setErrorNotice(null);
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (annSubmitting) return;
    const cleanTitle = annTitle.trim();
    const cleanBody = annBody.trim();
    if (!cleanTitle || !cleanBody) {
      setErrorNotice("يرجى كتابة عنوان ونص الإعلان قبل النشر.");
      return;
    }

    setAnnSubmitting(true);
    setErrorNotice(null);
    try {
      const created = await createSiteAnnouncement(firebaseUser.uid, {
        title: cleanTitle,
        body: cleanBody,
        categoryLabel: annCategory.trim() || "إعلان الإدارة",
        displayType: annDisplayType,
      });
      onAnnouncementsChanged([created, ...announcements]);
      setAnnTitle("");
      setAnnBody("");
      showTempNotice(
        created.displayType === "popup"
          ? "تم نشر الإعلان المنبثق، وسيظهر للزوار في الواجهة مرة واحدة."
          : "تم نشر الإعلان في قسم أخبار الموقع بنجاح."
      );
    } catch (err) {
      console.warn("Publish announcement failed:", err);
      setErrorNotice("تعذر نشر الإعلان حالياً.");
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (annDeletingId) return;
    setAnnDeletingId(id);
    setErrorNotice(null);
    try {
      await deleteSiteAnnouncement(id);
      onAnnouncementsChanged(announcements.filter((a) => a.id !== id));
      showTempNotice("تم حذف الإعلان بنجاح.");
    } catch (err) {
      console.warn("Delete announcement failed:", err);
      setErrorNotice("تعذر حذف الإعلان.");
    } finally {
      setAnnDeletingId(null);
    }
  };

  const handleSearchWorks = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = workSearchQuery.trim();
    if (!q) {
      setSearchCandidates(null);
      return;
    }
    setSearchingWorks(true);
    setErrorNotice(null);
    try {
      const foundMap = new Map<string, CandidateWork>();
      const pushFound = (c: CandidateWork) => {
        const key = `${c.kind}:${c.sourceUrl || c.workId || c.title.toLowerCase()}`;
        if (!foundMap.has(key)) foundMap.set(key, c);
      };

      const [manhuaRes, animeRes] = await Promise.allSettled([
        searchAllCatalogSources(q),
        searchAnime(q),
      ]);

      if (animeRes.status === "fulfilled") {
        for (const a of animeRes.value || []) {
          pushFound({
            key: `anime:${a.id}:${a.sourceUrl}`,
            kind: "anime",
            workId: a.id,
            title: a.title,
            sourceUrl: a.sourceUrl,
            coverUrl: a.coverUrl,
          });
        }
      }
      if (manhuaRes.status === "fulfilled") {
        for (const m of manhuaRes.value || []) {
          pushFound({
            key: `manhua:${m.id}:${m.sourceUrl || ""}`,
            kind: "manhua",
            workId: m.id,
            title: m.title,
            sourceUrl: m.sourceUrl,
            coverUrl: m.coverUrl,
          });
        }
      }

      setSearchCandidates(Array.from(foundMap.values()));
    } catch (err) {
      console.warn("Admin work search failed:", err);
      setErrorNotice("حدث خطأ أثناء البحث في الأعمال.");
    } finally {
      setSearchingWorks(false);
    }
  };

  const handleHideCandidate = async (candidate: CandidateWork) => {
    if (hidingKey) return;
    setHidingKey(candidate.key);
    setErrorNotice(null);
    try {
      const record = await hideWorkFromSite(firebaseUser.uid, {
        kind: candidate.kind,
        workId: candidate.workId,
        title: candidate.title,
        sourceUrl: candidate.sourceUrl,
        coverUrl: candidate.coverUrl,
      });
      const updated = [
        record,
        ...hiddenWorks.filter((h) => h.id !== record.id),
      ];
      onHiddenWorksChanged(updated);
      showTempNotice(`تم إخفاء "${candidate.title}" من الظهور في الموقع.`);
    } catch (err) {
      console.warn("Hide work failed:", err);
      setErrorNotice("تعذر إخفاء العمل حالياً.");
    } finally {
      setHidingKey(null);
    }
  };

  const handleManualHide = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = manualTitle.trim();
    if (!title || hidingKey) {
      setErrorNotice("يرجى إدخال اسم العمل المراد إخفاؤه.");
      return;
    }
    setHidingKey("manual");
    setErrorNotice(null);
    try {
      const record = await hideWorkFromSite(firebaseUser.uid, {
        kind: manualKind,
        title,
        sourceUrl: manualUrl.trim() || undefined,
      });
      const updated = [
        record,
        ...hiddenWorks.filter((h) => h.id !== record.id),
      ];
      onHiddenWorksChanged(updated);
      setManualTitle("");
      setManualUrl("");
      showTempNotice(`تم إخفاء "${title}" من الظهور في الموقع.`);
    } catch (err) {
      console.warn("Manual hide failed:", err);
      setErrorNotice("تعذر إخفاء العمل.");
    } finally {
      setHidingKey(null);
    }
  };

  const handleUnhideWork = async (workDocId: string, title: string) => {
    if (unhidingId) return;
    setUnhidingId(workDocId);
    setErrorNotice(null);
    try {
      await unhideWorkFromSite(workDocId);
      onHiddenWorksChanged(hiddenWorks.filter((w) => w.id !== workDocId));
      showTempNotice(`تمت استعادة "${title}" ليظهر في الموقع مجدداً.`);
    } catch (err) {
      console.warn("Unhide work failed:", err);
      setErrorNotice("تعذر استعادة العمل.");
    } finally {
      setUnhidingId(null);
    }
  };

  const displayedCandidates = useMemo(() => {
    const base = searchCandidates !== null ? searchCandidates : poolCandidates;
    if (searchCandidates !== null) return base;
    const q = workSearchQuery.trim().toLowerCase();
    if (!q) return base.slice(0, 18);
    return base.filter((c) => c.title.toLowerCase().includes(q)).slice(0, 24);
  }, [searchCandidates, poolCandidates, workSearchQuery]);

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24" dir="rtl" id="admin-dashboard-view">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-red-600/20 border border-amber-500/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-[var(--az-cream)]">
              لوحة الإدارة
            </h1>
            <p className="text-xs text-[var(--az-sand)]">
              نشر الإعلانات والأخبار وإدارة ظهور الأعمال في الموقع
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="btn-brown min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          id="admin-back-btn"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة</span>
        </button>
      </div>

      {/* Notices */}
      {statusNotice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-400 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}
      {errorNotice && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-400">
          {errorNotice}
        </div>
      )}

      {/* Section Tabs */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab("announcements")}
          id="admin-tab-announcements"
          className={`min-h-[48px] px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer transition-all ${
            activeTab === "announcements"
              ? "bg-red-600/15 border-red-500 text-[var(--az-cream)]"
              : isLight
                ? "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                : "bg-[#140e10] border-white/10 text-[var(--az-sand)] hover:border-white/25"
          }`}
        >
          <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
          <span>الإعلانات والأخبار ({announcements.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("hiddenWorks")}
          id="admin-tab-hidden-works"
          className={`min-h-[48px] px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer transition-all ${
            activeTab === "hiddenWorks"
              ? "bg-red-600/15 border-red-500 text-[var(--az-cream)]"
              : isLight
                ? "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                : "bg-[#140e10] border-white/10 text-[var(--az-sand)] hover:border-white/25"
          }`}
        >
          <EyeOff className="w-4 h-4 text-red-400 shrink-0" />
          <span>إخفاء الأعمال ({hiddenWorks.length})</span>
        </button>
      </div>

      {/* TAB 1: Site Announcements & News */}
      {activeTab === "announcements" && (
        <div className="space-y-6">
          <form
            onSubmit={handlePublishAnnouncement}
            className="surface-panel rounded-2xl p-5 sm:p-6 space-y-4"
            id="admin-publish-announcement-form"
          >
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <Megaphone className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm sm:text-base font-black text-[var(--az-cream)]">
                نشر إعلان أو خبر جديد في الموقع
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--az-cream)] block">
                  عنوان الإعلان
                </label>
                <input
                  type="text"
                  maxLength={140}
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="مثال: تحديث جديد في الموقع..."
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none border ${
                    isLight
                      ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                      : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                  }`}
                  id="admin-announcement-title-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--az-cream)] block">
                  التصنيف
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={annCategory}
                  onChange={(e) => setAnnCategory(e.target.value)}
                  placeholder="مثال: إعلان الإدارة أو تحديث جديد"
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none border ${
                    isLight
                      ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                      : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                  }`}
                  id="admin-announcement-category-input"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[var(--az-cream)] block">
                طريقة ظهور الإعلان
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setAnnDisplayType("normal")}
                  id="admin-ann-type-normal"
                  className={`p-3 rounded-xl border text-right flex items-center gap-3 cursor-pointer transition-all ${
                    annDisplayType === "normal"
                      ? "bg-red-600/15 border-red-500 text-[var(--az-cream)]"
                      : isLight
                        ? "bg-slate-50 border-slate-200 text-slate-600"
                        : "bg-[#120b0d] border-white/10 text-[var(--az-sand)]"
                  }`}
                >
                  <Newspaper className="w-5 h-5 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-black">إعلان عادي</p>
                    <p className="text-[11px] opacity-80">
                      يظهر في قسم أخبار الموقع بالإشعارات
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setAnnDisplayType("popup")}
                  id="admin-ann-type-popup"
                  className={`p-3 rounded-xl border text-right flex items-center gap-3 cursor-pointer transition-all ${
                    annDisplayType === "popup"
                      ? "bg-amber-500/15 border-amber-500 text-[var(--az-cream)]"
                      : isLight
                        ? "bg-slate-50 border-slate-200 text-slate-600"
                        : "bg-[#120b0d] border-white/10 text-[var(--az-sand)]"
                  }`}
                >
                  <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-black">إعلان منبثق بالواجهة</p>
                    <p className="text-[11px] opacity-80">
                      يظهر كنافذة منبثقة للزوار مرة واحدة فقط
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[var(--az-cream)]">
                  محتوى الإعلان أو الخبر
                </label>
                <span className="text-[11px] text-[var(--az-sand)] tabular-nums">
                  {annBody.length}/1200
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={1200}
                required
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="اكتب تفاصيل الإعلان أو الخبر..."
                className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none border resize-y ${
                  isLight
                    ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                    : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                }`}
                id="admin-announcement-body-input"
              />
            </div>

            <button
              type="submit"
              disabled={annSubmitting}
              id="admin-announcement-publish-btn"
              className="btn-crimson min-h-[44px] px-6 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {annSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>{annSubmitting ? "جاري النشر..." : "نشر الإعلان"}</span>
            </button>
          </form>

          {/* Published Announcements List */}
          <section className="surface-panel rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-[var(--az-cream)]">
              الإعلانات المنشورة حالياً ({announcements.length})
            </h3>

            {announcements.length === 0 ? (
              <p className="text-xs text-[var(--az-sand)] py-4 text-center">
                لم تنشر أي إعلانات إدارية حتى الآن.
              </p>
            ) : (
              <div className="space-y-3">
                {announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className={`rounded-2xl border p-4 flex items-start justify-between gap-3 ${
                      isLight
                        ? "bg-slate-50 border-slate-200"
                        : "bg-[#120b0d] border-white/10"
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[var(--az-sand)]">
                        <span className="text-amber-400">
                          {ann.displayType === "popup" ? "منبثق (مرة واحدة)" : "عادي (أخبار الموقع)"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ann.categoryLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(ann.createdAt).toLocaleDateString("ar-EG", {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>

                      <h4 className="text-sm font-black text-[var(--az-cream)]">
                        {ann.title}
                      </h4>
                      <p className="text-xs text-[var(--az-sand)] leading-relaxed whitespace-pre-line">
                        {ann.body}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={annDeletingId === ann.id}
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      aria-label={`حذف ${ann.title}`}
                      className="min-w-[40px] min-h-[40px] rounded-xl text-red-400 hover:bg-red-500/15 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {annDeletingId === ann.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Hide Works from Site */}
      {activeTab === "hiddenWorks" && (
        <div className="space-y-6">
          {/* Search & Pick Works */}
          <section className="surface-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm sm:text-base font-black text-[var(--az-cream)]">
                البحث عن عمل لإخفائه من الموقع
              </h2>
              <p className="text-xs text-[var(--az-sand)]">
                إخفاء العمل يمنعه من الظهور للزوار في صفحات الموقع والبحث فقط، ويمكنك استعادته في أي وقت.
              </p>
            </div>

            <form onSubmit={handleSearchWorks} className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={workSearchQuery}
                  onChange={(e) => {
                    setWorkSearchQuery(e.target.value);
                    if (!e.target.value.trim()) setSearchCandidates(null);
                  }}
                  placeholder="اكتب اسم المانهوا أو الأنمي للبحث..."
                  dir="auto"
                  className={`w-full rounded-xl py-2.5 pr-9 pl-3.5 text-xs sm:text-sm outline-none border ${
                    isLight
                      ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                      : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                  }`}
                  id="admin-hide-search-input"
                />
                <Search className="w-4 h-4 text-[var(--az-sand)] absolute right-3 top-3 pointer-events-none" />
              </div>

              <button
                type="submit"
                disabled={searchingWorks}
                className="btn-crimson min-h-[42px] px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
              >
                {searchingWorks ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                <span>بحث شامل</span>
              </button>
            </form>

            {displayedCandidates.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pl-1">
                {displayedCandidates.map((cand) => {
                  const alreadyHidden = isWorkHidden(hiddenWorks, {
                    kind: cand.kind,
                    id: cand.workId,
                    title: cand.title,
                    sourceUrl: cand.sourceUrl,
                  });
                  const imgSrc = cand.coverUrl
                    ? getProxiedUrl(cand.coverUrl) || cand.coverUrl
                    : "";
                  return (
                    <div
                      key={cand.key}
                      className={`rounded-xl border p-2.5 flex items-center justify-between gap-2.5 ${
                        isLight
                          ? "bg-slate-50 border-slate-200"
                          : "bg-[#120b0d] border-white/10"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-14 rounded-lg overflow-hidden bg-black/50 shrink-0 flex items-center justify-center">
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={cand.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : cand.kind === "anime" ? (
                            <Tv className="w-4 h-4 text-purple-400" />
                          ) : (
                            <BookOpen className="w-4 h-4 text-red-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p
                            className="text-xs font-bold text-[var(--az-cream)] truncate"
                            dir="auto"
                          >
                            {cand.title}
                          </p>
                          <p className="text-[11px] text-[var(--az-sand)]">
                            {cand.kind === "anime" ? "أنمي" : "مانهوا"}
                          </p>
                        </div>
                      </div>

                      {alreadyHidden ? (
                        <span className="text-[11px] font-bold text-red-400 shrink-0 px-2">
                          مخفي
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={hidingKey === cand.key}
                          onClick={() => handleHideCandidate(cand)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-600/15 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/35 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          {hidingKey === cand.key ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                          <span>إخفاء</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Manual Quick Hide Form */}
          <form
            onSubmit={handleManualHide}
            className="surface-panel rounded-2xl p-5 space-y-3.5"
          >
            <h3 className="text-xs sm:text-sm font-black text-[var(--az-cream)]">
              إخفاء عمل يدوياً بالاسم أو الرابط
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr_1fr] gap-2.5">
              <select
                value={manualKind}
                onChange={(e) =>
                  setManualKind(e.target.value === "anime" ? "anime" : "manhua")
                }
                className={`rounded-xl px-3 py-2.5 text-xs font-bold outline-none border ${
                  isLight
                    ? "bg-white border-slate-300 text-slate-900"
                    : "bg-[#0c0809] border-white/15 text-[#f7f1eb]"
                }`}
              >
                <option value="manhua">مانهوا / مانجا</option>
                <option value="anime">أنمي</option>
              </select>

              <input
                type="text"
                maxLength={200}
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="اسم العمل الدقيق..."
                dir="auto"
                className={`rounded-xl px-3.5 py-2.5 text-xs outline-none border ${
                  isLight
                    ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                    : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                }`}
              />

              <input
                type="url"
                maxLength={800}
                value={manualUrl}
                onChange={(e) => setManualUrl(e.target.value)}
                placeholder="رابط المصدر (اختياري https://...)"
                dir="ltr"
                className={`rounded-xl px-3.5 py-2.5 text-xs outline-none border ${
                  isLight
                    ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                    : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                }`}
              />
            </div>

            <button
              type="submit"
              disabled={hidingKey === "manual" || !manualTitle.trim()}
              className="btn-brown min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <EyeOff className="w-3.5 h-3.5 text-red-400" />
              <span>إخفاء من الموقع</span>
            </button>
          </form>

          {/* Currently Hidden Works Registry */}
          <section className="surface-panel rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-[var(--az-cream)]">
              الأعمال المخفية حالياً ({hiddenWorks.length})
            </h3>

            {hiddenWorks.length === 0 ? (
              <p className="text-xs text-[var(--az-sand)] py-4 text-center">
                لا توجد أي أعمال مخفية من الموقع حالياً.
              </p>
            ) : (
              <div className="space-y-2.5">
                {hiddenWorks.map((hw) => (
                  <div
                    key={hw.id}
                    className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                      isLight
                        ? "bg-slate-50 border-slate-200"
                        : "bg-[#120b0d] border-white/10"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p
                        className="text-xs sm:text-sm font-bold text-[var(--az-cream)] truncate"
                        dir="auto"
                      >
                        {hw.title}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-[var(--az-sand)]">
                        <span>{hw.kind === "anime" ? "أنمي" : "مانهوا"}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(hw.hiddenAt).toLocaleDateString("ar-EG", {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={unhidingId === hw.id}
                      onClick={() => handleUnhideWork(hw.id, hw.title)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/35 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                    >
                      {unhidingId === hw.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>إعادة إظهار</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
