import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { MotionConfig } from "motion/react";
import type { User } from "firebase/auth";
import { mockManhuas, defaultScraperSources } from "./data";
import { getUniqueId } from "./sources/generic";
import {
  ReadingHistoryItem,
  ReaderSettings,
  Manhua,
  Chapter,
  ScraperSource,
  ReadingListItem,
  Anime,
} from "./types";
import { DownloadedManhua, DownloadedChapter } from "./utils/offlineDb";
import {
  NotificationsBundle,
  buildNewWorkNotifications,
  computeTotalUnreadCount,
  dismissAllNotifications,
  dismissNotification,
  fetchListNotifications,
  getCachedNotificationsBundle,
  getDismissedNotificationIds,
  getReadNotificationIds,
  getSiteNewsItems,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "./utils/notificationsService";
import { NEW_WORKS_DETECTED_EVENT } from "./utils/newWorksDetector";
import {
  DEFAULT_LOCAL_PROFILE,
  DEFAULT_SITE_PREFERENCES,
  LocalProfileData,
  SitePreferences,
  StorageMode,
  WatchedEpisodeRecord,
  applySitePreferencesToDom,
  clearWatchedEpisodes,
  loadLocalProfile,
  loadSitePreferences,
  loadStorageMode,
  loadWatchedEpisodes,
  recordWatchedEpisode,
  saveLocalProfile,
  saveSitePreferences,
  saveStorageMode,
} from "./utils/sitePreferences";
import {
  logout,
  signInWithGoogle,
  subscribeToAuthChanges,
} from "./lib/firebaseAuth";
import {
  clearCloudReadingHistory,
  clearCloudWatchedEpisodes,
  deleteCloudHistoryByManhuaId,
  deleteCloudReadingListItem,
  fetchHiddenWorks,
  fetchPublicAnnouncements,
  pullCloudUserBundle,
  pushLocalBundleToCloud,
  saveCloudProfile,
  saveCloudSitePreferences,
  SiteAnnouncement,
  upsertCloudHistoryItem,
  upsertCloudReadingListItem,
  upsertCloudWatchedEpisode,
} from "./lib/firebaseDb";
import { HiddenWorkRecord, isWorkHidden } from "./utils/hiddenWorksFilter";

// Components
import AmbientBackdrop from "./components/AmbientBackdrop";
import StartupLoaderOverlay from "./components/StartupLoaderOverlay";
import Header from "./components/Header";
import ForeignWorksBottomDrawer from "./components/ForeignWorksBottomDrawer";
import FloatingMenuFab from "./components/FloatingMenuFab";
import BypassModal from "./components/BypassModal";
import AnnouncementPopupModal from "./components/AnnouncementPopupModal";

// Views
import HomeView from "./views/HomeView";
import LibraryView from "./views/LibraryView";
import AnimeView from "./views/AnimeView";
import AnimeDetailsView from "./views/AnimeDetailsView";
import AnimePlayerView from "./views/AnimePlayerView";
import ManhuaDetailsView from "./views/ManhuaDetailsView";
import ReaderView from "./views/ReaderView";
import HistoryView from "./views/HistoryView";
import FavoritesView from "./views/FavoritesView";
import SearchView from "./views/SearchView";
import ForeignWorksView from "./views/ForeignWorksView";
import MyListView from "./views/MyListView";
import DownloadsView from "./views/DownloadsView";
import NotificationsView from "./views/NotificationsView";
import MoviesView from "./views/MoviesView";
import MovieDetailsView from "./views/MovieDetailsView";
import ProfileView from "./views/ProfileView";
import SiteSettingsView from "./views/SiteSettingsView";
import AdminView from "./views/AdminView";
import ApiPortalView from "./views/ApiPortalView";

const ADMIN_EMAIL = "rkieeamne@gmail.com";
const SEEN_POPUPS_STORAGE_KEY = "az_seen_popup_announcements_v1";

function getSeenPopupIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_POPUPS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function markPopupAsSeen(id: string): void {
  try {
    const set = getSeenPopupIds();
    set.add(id);
    localStorage.setItem(
      SEEN_POPUPS_STORAGE_KEY,
      JSON.stringify(Array.from(set).slice(-100))
    );
  } catch {
    // Ignore storage quota errors
  }
}

type BrowseView =
  | "home"
  | "library"
  | "anime"
  | "manhwa"
  | "search"
  | "foreign"
  | "movies"
  | "mylist"
  | "storage"
  | "favorites"
  | "notifications"
  | "profile"
  | "settings"
  | "admin"
  | "api-portal";

export default function App() {
  const [currentView, setCurrentView] = useState<
    | BrowseView
    | "anime-details"
    | "anime-player"
    | "movie-details"
    | "manhua"
    | "reader"
    | "history"
  >("home");
  const [lastBrowseView, setLastBrowseView] = useState<BrowseView>("home");

  const [selectedManhuaId, setSelectedManhuaId] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(
    null
  );

  // Anime selection state
  const [selectedAnimeUrl, setSelectedAnimeUrl] = useState<string | null>(null);
  const [selectedEpisodeUrl, setSelectedEpisodeUrl] = useState<string | null>(null);
  const [selectedEpisodeNum, setSelectedEpisodeNum] = useState<number>(1);
  const [selectedAnimeTitle, setSelectedAnimeTitle] = useState<string>("");

  // Movie selection state
  const [selectedMovieId, setSelectedMovieId] = useState<string | null>(null);

  // Optional Google Auth & Storage Mode (defaults strictly to local)
  const [storageMode, setStorageMode] = useState<StorageMode>(() =>
    loadStorageMode()
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudSyncing, setCloudSyncing] = useState<boolean>(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudSyncSuccess, setCloudSyncSuccess] = useState<string | null>(null);
  const syncedUidRef = useRef<string | null>(null);

  const isCloudActive =
    authReady && storageMode === "firebase" && Boolean(firebaseUser);
  const isAdmin = Boolean(
    authReady &&
      firebaseUser?.emailVerified &&
      firebaseUser.email?.toLowerCase() === ADMIN_EMAIL
  );

  // Public site-wide announcements & hidden works registry
  const [siteAnnouncements, setSiteAnnouncements] = useState<SiteAnnouncement[]>([]);
  const [hiddenWorks, setHiddenWorks] = useState<HiddenWorkRecord[]>([]);
  const [activePopupAnnouncement, setActivePopupAnnouncement] =
    useState<SiteAnnouncement | null>(null);

  // Site Preferences, Local Profile & Watched Episodes
  const [sitePrefs, setSitePrefs] = useState<SitePreferences>(() =>
    loadSitePreferences()
  );
  const [localProfile, setLocalProfile] = useState<LocalProfileData>(() =>
    loadLocalProfile()
  );
  const [watchedEpisodes, setWatchedEpisodes] = useState<WatchedEpisodeRecord[]>(
    () => loadWatchedEpisodes()
  );

  useEffect(() => {
    applySitePreferencesToDom(sitePrefs);
    saveSitePreferences(sitePrefs);
  }, [sitePrefs]);

  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges((user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        syncedUidRef.current = null;
      }
    });
    return () => unsubscribe();
  }, []);

  // Load public admin announcements & hidden works registry once on mount
  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([fetchPublicAnnouncements(), fetchHiddenWorks()]).then(
      ([annRes, hidRes]) => {
        if (cancelled) return;
        if (annRes.status === "fulfilled") {
          setSiteAnnouncements(annRes.value);
        }
        if (hidRes.status === "fulfilled") {
          setHiddenWorks(hidRes.value);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpdateSitePrefs = useCallback(
    (patch: Partial<SitePreferences>) => {
      setSitePrefs((prev) => {
        const next = { ...prev, ...patch };
        if (isCloudActive && firebaseUser) {
          void saveCloudSitePreferences(firebaseUser.uid, next).catch((err) =>
            console.warn("Cloud site preferences sync failed:", err)
          );
        }
        return next;
      });
    },
    [isCloudActive, firebaseUser]
  );

  const handleResetSitePrefs = useCallback(() => {
    const next = { ...DEFAULT_SITE_PREFERENCES };
    setSitePrefs(next);
    if (isCloudActive && firebaseUser) {
      void saveCloudSitePreferences(firebaseUser.uid, next).catch((err) =>
        console.warn("Cloud site preferences reset sync failed:", err)
      );
    }
  }, [isCloudActive, firebaseUser]);

  const handleSaveLocalProfile = useCallback(
    (next: LocalProfileData) => {
      setLocalProfile(next);
      saveLocalProfile(next);
      if (isCloudActive && firebaseUser) {
        void saveCloudProfile(firebaseUser.uid, next).catch((err) => {
          console.warn("Cloud profile save failed:", err);
          setCloudSyncError("تعذر حفظ التعديلات على السحابة، تم الحفظ محلياً.");
        });
      }
    },
    [isCloudActive, firebaseUser]
  );

  const handleClearWatchedEpisodes = useCallback(() => {
    setWatchedEpisodes(clearWatchedEpisodes());
    if (isCloudActive && firebaseUser) {
      void clearCloudWatchedEpisodes(firebaseUser.uid).catch((err) =>
        console.warn("Cloud watched episodes clear failed:", err)
      );
    }
  }, [isCloudActive, firebaseUser]);

  // Scraper Sources & Cache (Manhwa only)
  const [sources] = useState<ScraperSource[]>(defaultScraperSources);
  const [manhuas, setManhuas] = useState<Manhua[]>(mockManhuas);
  const [scrapedManhuaCache, setScrapedManhuaCache] = useState<Manhua | null>(
    null
  );

  // Cinematic Intro & Modals (skip intro automatically when opening a direct Discord/shared deep link)
  const [showIntro, setShowIntro] = useState(() => {
    if (typeof window === "undefined") return true;
    const params = new URLSearchParams(window.location.search);
    return !params.get("manhua") && !params.get("manga") && !params.get("view");
  });
  const [isBypassModalOpen, setIsBypassModalOpen] = useState(false);

  // Trigger at most one unseen popup announcement after startup intro completes
  useEffect(() => {
    if (showIntro || activePopupAnnouncement) return;
    const seen = getSeenPopupIds();
    const unseenPopup = siteAnnouncements.find(
      (a) => a.active && a.displayType === "popup" && !seen.has(a.id)
    );
    if (unseenPopup) {
      setActivePopupAnnouncement(unseenPopup);
    }
  }, [showIntro, siteAnnouncements, activePopupAnnouncement]);

  // Silent background trigger to keep Discord Room 1 (Arabic Manhwa) synced with latest releases
  useEffect(() => {
    if (typeof window === "undefined") return;
    const timer = window.setTimeout(() => {
      fetch("/api/discord/sync", { method: "POST" }).catch(() => {});
    }, 2500);
    return () => window.clearTimeout(timer);
  }, []);

  // Resolve deep-linked work/chapter URLs (e.g. from Discord Arabic Manhwa Room 1)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const rawView = params.get("view");
    const rawManhua = params.get("manhua");
    const rawMangaSlug = params.get("manga");
    const rawSrc = (params.get("src") || "").trim().toLowerCase();
    const rawTitle = (params.get("title") || "").trim();
    const rawCh = (params.get("ch") || "").trim();
    const rawChUrl = (params.get("chUrl") || "").trim();

    const safeHttpUrl = (val: string | null): string => {
      if (!val) return "";
      try {
        const parsed = new URL(val);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          return parsed.href;
        }
      } catch {}
      return "";
    };

    const inferredSourceFromUrl = (url: string): string => {
      if (url.includes("azorafly.com")) return "azorafly";
      if (url.includes("rocksmanga.com")) return "rocksmanga";
      if (url.includes("despair-world.com")) return "despair";
      if (url.includes("mangatuk.com")) return "mangatuk";
      if (url.includes("lunarx.to")) return "lunarmanga";
      if (url.includes("webtoons.com")) return "webtoons";
      return "azorafly";
    };

    const targetUrl = safeHttpUrl(rawManhua);
    const chTargetUrl = safeHttpUrl(rawChUrl);

    if (targetUrl) {
      const sourceId = rawSrc || inferredSourceFromUrl(targetUrl);
      const slugId = getUniqueId(targetUrl) || encodeURIComponent(targetUrl);
      const manhuaId = slugId.startsWith(`scr-${sourceId}-`)
        ? slugId
        : `scr-${sourceId}-${slugId.replace(/^scr-/, "")}`;

      const manhuaShell: Manhua = {
        id: manhuaId,
        title: rawTitle || "جاري تحميل العمل...",
        coverUrl: "",
        description: "",
        categories: [],
        chapters: [],
        sourceId,
        sourceUrl: targetUrl,
      };

      setShowIntro(false);

      if (chTargetUrl) {
        const chUnique = getUniqueId(chTargetUrl) || encodeURIComponent(chTargetUrl);
        const chapterId = chUnique.startsWith(`ch-${sourceId}-`)
          ? chUnique
          : `ch-${sourceId}-${chUnique.replace(/^ch-/, "")}`;
        const parsedNum = parseFloat(rawCh);
        const chNumber = Number.isFinite(parsedNum) ? parsedNum : 1;
        const chapterShell: Chapter = {
          id: chapterId,
          manhuaId,
          chapterNumber: chNumber,
          title: rawCh ? (/^\d+(?:\.\d+)?$/.test(rawCh) ? `الفصل ${rawCh}` : rawCh) : "الفصل",
          releaseDate: "",
          pages: [chTargetUrl],
          views: 0,
        };
        handleSelectDirectChapter(manhuaShell, chapterShell);
      } else {
        handleSelectManhua(manhuaId, manhuaShell);
      }
      return;
    }

    if (rawMangaSlug) {
      const existingMock = mockManhuas.find((m) => m.id === rawMangaSlug);
      setShowIntro(false);
      if (existingMock) {
        handleSelectManhua(existingMock.id, existingMock);
      } else {
        const slugUrl = `https://mangatuk.com/series/${encodeURIComponent(rawMangaSlug)}`;
        const manhuaId = `scr-mangatuk-${rawMangaSlug}`;
        handleSelectManhua(manhuaId, {
          id: manhuaId,
          title: rawTitle || rawMangaSlug,
          coverUrl: "",
          description: "",
          categories: [],
          chapters: [],
          sourceId: "mangatuk",
          sourceUrl: slugUrl,
        });
      }
      return;
    }

    if (rawView === "history") {
      setShowIntro(false);
      setCurrentView("history");
    } else if (rawView === "mylists") {
      setShowIntro(false);
      setCurrentView("mylist");
    } else if (rawView === "search") {
      setShowIntro(false);
      setCurrentView("search");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Local Storage Bookmarks & Reading History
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

  // Always-fresh snapshot ref for safe bidirectional local <-> cloud merges
  const latestSyncSnapshotRef = useRef({
    localProfile,
    sitePrefs,
    readingList,
    history,
    watchedEpisodes,
  });
  latestSyncSnapshotRef.current = {
    localProfile,
    sitePrefs,
    readingList,
    history,
    watchedEpisodes,
  };

  const syncFromAndToCloud = useCallback(
    async (user: User, showSuccessMessage = false) => {
      setCloudSyncing(true);
      setCloudSyncError(null);
      if (showSuccessMessage) {
        setCloudSyncSuccess(null);
      }

      try {
        const cloud = await pullCloudUserBundle(user.uid);
        const local = latestSyncSnapshotRef.current;

        // 1. Merge profile (preserve local base64/blob avatar if cloud avatarUrl is empty)
        let mergedProfile: LocalProfileData;
        if (cloud.profile) {
          const hasLocalDataAvatar =
            !cloud.profile.avatarUrl &&
            (local.localProfile.avatarUrl.startsWith("data:") ||
              local.localProfile.avatarUrl.startsWith("blob:"));
          mergedProfile = {
            ...cloud.profile,
            avatarUrl: hasLocalDataAvatar
              ? local.localProfile.avatarUrl
              : cloud.profile.avatarUrl,
            avatarPresetId: hasLocalDataAvatar
              ? local.localProfile.avatarPresetId
              : cloud.profile.avatarPresetId,
          };
        } else {
          mergedProfile = {
            ...local.localProfile,
            displayName:
              local.localProfile.displayName === DEFAULT_LOCAL_PROFILE.displayName &&
              user.displayName
                ? user.displayName.slice(0, 60)
                : local.localProfile.displayName,
            avatarUrl:
              !local.localProfile.avatarUrl &&
              local.localProfile.avatarPresetId ===
                DEFAULT_LOCAL_PROFILE.avatarPresetId &&
              user.photoURL
                ? user.photoURL
                : local.localProfile.avatarUrl,
            updatedAt: new Date().toISOString(),
          };
        }
        setLocalProfile(mergedProfile);
        saveLocalProfile(mergedProfile);

        // 2. Merge site preferences
        const mergedPrefs: SitePreferences = cloud.preferences
          ? cloud.preferences
          : local.sitePrefs;
        if (cloud.preferences) {
          setSitePrefs(cloud.preferences);
        }

        // 3. Merge reading list by manhuaId (keep newest addedAt)
        const listMap = new Map<string, ReadingListItem>();
        for (const item of [...cloud.readingList, ...local.readingList]) {
          const key = item.manhuaId;
          if (!key) continue;
          const existing = listMap.get(key);
          if (
            !existing ||
            new Date(item.addedAt).getTime() > new Date(existing.addedAt).getTime()
          ) {
            listMap.set(key, { ...item, userId: user.uid });
          }
        }
        const mergedList = Array.from(listMap.values()).sort(
          (a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime()
        );
        setReadingList(mergedList);
        localStorage.setItem("app_reading_list", JSON.stringify(mergedList));

        // 4. Merge reading history by manhuaId (keep newest lastReadTime, max 50)
        const historyMap = new Map<string, ReadingHistoryItem>();
        for (const item of [...cloud.history, ...local.history]) {
          const key = item.manhuaId;
          if (!key) continue;
          const existing = historyMap.get(key);
          if (
            !existing ||
            new Date(item.lastReadTime).getTime() >
              new Date(existing.lastReadTime).getTime()
          ) {
            historyMap.set(key, item);
          }
        }
        const mergedHistory = Array.from(historyMap.values())
          .sort(
            (a, b) =>
              new Date(b.lastReadTime).getTime() -
              new Date(a.lastReadTime).getTime()
          )
          .slice(0, 50);
        setHistory(mergedHistory);
        localStorage.setItem("app_reading_history", JSON.stringify(mergedHistory));

        // 5. Merge watched episodes by key (keep newest watchedAt, max 500)
        const watchedMap = new Map<string, WatchedEpisodeRecord>();
        for (const ep of [...cloud.watchedEpisodes, ...local.watchedEpisodes]) {
          if (!ep.key) continue;
          const existing = watchedMap.get(ep.key);
          if (
            !existing ||
            new Date(ep.watchedAt).getTime() >
              new Date(existing.watchedAt).getTime()
          ) {
            watchedMap.set(ep.key, ep);
          }
        }
        const mergedWatched = Array.from(watchedMap.values())
          .sort(
            (a, b) =>
              new Date(b.watchedAt).getTime() - new Date(a.watchedAt).getTime()
          )
          .slice(0, 500);
        setWatchedEpisodes(mergedWatched);
        localStorage.setItem(
          "az_watched_episodes_v1",
          JSON.stringify(mergedWatched)
        );

        // Push merged items back if cloud lacked profile, prefs, or any local records
        const cloudListSet = new Set(cloud.readingList.map((i) => i.manhuaId));
        const cloudHistSet = new Set(cloud.history.map((i) => i.manhuaId));
        const cloudEpSet = new Set(cloud.watchedEpisodes.map((i) => i.key));
        const needsPush =
          !cloud.profile ||
          !cloud.preferences ||
          mergedList.some((i) => !cloudListSet.has(i.manhuaId)) ||
          mergedHistory.some((i) => !cloudHistSet.has(i.manhuaId)) ||
          mergedWatched.some((i) => !cloudEpSet.has(i.key));

        if (needsPush) {
          await pushLocalBundleToCloud(user.uid, {
            profile: mergedProfile,
            preferences: mergedPrefs,
            readingList: mergedList,
            history: mergedHistory,
            watchedEpisodes: mergedWatched,
          });
        }

        if (showSuccessMessage) {
          setCloudSyncSuccess("تمت مزامنة بياناتك مع حساب غوغل بنجاح.");
        }
      } catch (err) {
        console.warn("Cloud sync failed:", err);
        setCloudSyncError(
          "تعذر إتمام المزامنة السحابية حالياً. بياناتك محفوظة محلياً."
        );
      } finally {
        setCloudSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!isCloudActive || !firebaseUser) return;
    if (syncedUidRef.current === firebaseUser.uid) return;
    syncedUidRef.current = firebaseUser.uid;
    void syncFromAndToCloud(firebaseUser, false);
  }, [isCloudActive, firebaseUser, syncFromAndToCloud]);

  const handleSelectStorageMode = useCallback(
    (mode: StorageMode) => {
      setStorageMode(mode);
      saveStorageMode(mode);
      setCloudSyncError(null);
      if (mode === "local") {
        setCloudSyncSuccess("تم التحويل إلى الحفظ المحلي فقط على جهازك.");
      } else if (firebaseUser) {
        setCloudSyncSuccess(null);
        syncedUidRef.current = firebaseUser.uid;
        void syncFromAndToCloud(firebaseUser, true);
      }
    },
    [firebaseUser, syncFromAndToCloud]
  );

  const handleGoogleLogin = useCallback(async () => {
    setCloudSyncError(null);
    setCloudSyncSuccess(null);
    try {
      const cred = await signInWithGoogle();
      setStorageMode("firebase");
      saveStorageMode("firebase");
      if (cred?.user) {
        syncedUidRef.current = cred.user.uid;
        await syncFromAndToCloud(cred.user, true);
      }
    } catch (err: any) {
      const code = String(err?.code || "");
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        setCloudSyncError("تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.");
      } else if (code === "auth/popup-blocked") {
        setCloudSyncError(
          "قام المتصفح بحظر نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة ثم حاول مجدداً."
        );
      } else {
        setCloudSyncError(
          "تعذر تسجيل الدخول عبر غوغل. يمكنك الاستمرار بالوضع المحلي أو المحاولة لاحقاً."
        );
      }
    }
  }, [syncFromAndToCloud]);

  const handleGoogleLogout = useCallback(async () => {
    setCloudSyncError(null);
    setCloudSyncSuccess(null);
    try {
      await logout();
      syncedUidRef.current = null;
      setStorageMode("local");
      saveStorageMode("local");
      setCloudSyncSuccess("تم تسجيل الخروج والعودة إلى الحفظ المحلي.");
    } catch {
      setCloudSyncError("تعذر تسجيل الخروج حالياً.");
    }
  }, []);

  const handleManualCloudSync = useCallback(async () => {
    if (!firebaseUser) return;
    await syncFromAndToCloud(firebaseUser, true);
  }, [firebaseUser, syncFromAndToCloud]);

  // Reader Settings
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() => {
    try {
      const saved = localStorage.getItem("app_reader_settings");
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          readingMode: parsed.readingMode || "webtoon",
          zoomLevel:
            typeof parsed.zoomLevel === "number" ? parsed.zoomLevel : 100,
          isNightMode: parsed.isNightMode ?? true,
          navColor: parsed.navColor || "#dc2626",
          autoSync: parsed.autoSync ?? false,
        };
      }
    } catch {}
    return {
      readingMode: "webtoon",
      zoomLevel: 100,
      isNightMode: true,
      navColor: "#dc2626",
      autoSync: false,
    };
  });

  const [notificationsBundle, setNotificationsBundle] =
    useState<NotificationsBundle | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsReadSeed, setNotificationsReadSeed] = useState(0);

  const refreshNotifications = useCallback(
    async (forceRefresh = false) => {
      setNotificationsLoading(true);
      try {
        const bundle = await fetchListNotifications({
          readingList,
          history,
          sources,
          forceRefresh,
        });
        setNotificationsBundle(bundle);
      } catch (err) {
        console.warn("Notifications check failed:", err);
      } finally {
        setNotificationsLoading(false);
      }
    },
    [readingList, history, sources]
  );

  useEffect(() => {
    if (showIntro) return;
    const cached = getCachedNotificationsBundle(readingList);
    if (cached) {
      setNotificationsBundle(cached);
    } else {
      refreshNotifications(false);
    }
  }, [showIntro, readingList, refreshNotifications]);

  useEffect(() => {
    if (showIntro || typeof window === "undefined") return;
    const handleNewWorksDetected = () => {
      const latestNewWorks = buildNewWorkNotifications();
      setNotificationsBundle((prev) => {
        if (!prev) {
          return {
            newWorks: latestNewWorks,
            chapters: [],
            episodes: [],
            news: getSiteNewsItems(),
            fetchedAt: Date.now(),
          };
        }
        return {
          ...prev,
          newWorks: latestNewWorks,
        };
      });
    };
    window.addEventListener(NEW_WORKS_DETECTED_EVENT, handleNewWorksDetected);
    return () => {
      window.removeEventListener(NEW_WORKS_DETECTED_EVENT, handleNewWorksDetected);
    };
  }, [showIntro]);

  const syncedBundle = useMemo(() => {
    const readIds = getReadNotificationIds();
    const dismissedIds = getDismissedNotificationIds();
    const mergedNews = getSiteNewsItems(readIds, dismissedIds, siteAnnouncements);

    if (!notificationsBundle) {
      return {
        newWorks: sitePrefs.enableNewWorkNotifications
          ? buildNewWorkNotifications(readIds, dismissedIds).filter(
              (w) =>
                (w.kind === "anime" ? sitePrefs.showAnime : sitePrefs.showManhwa) &&
                !isWorkHidden(hiddenWorks, {
                  kind: w.kind,
                  id: w.kind === "anime" ? w.animeShell?.id : w.manhuaShell?.id,
                  title: w.title,
                  sourceUrl:
                    w.kind === "anime"
                      ? w.animeShell?.sourceUrl
                      : w.manhuaShell?.sourceUrl,
                })
            )
          : [],
        chapters: [],
        episodes: [],
        news: mergedNews,
        fetchedAt: Date.now(),
      };
    }

    return {
      ...notificationsBundle,
      newWorks: sitePrefs.enableNewWorkNotifications
        ? (notificationsBundle.newWorks || [])
            .filter(
              (w) =>
                !dismissedIds.has(w.id) &&
                (w.kind === "anime" ? sitePrefs.showAnime : sitePrefs.showManhwa) &&
                !isWorkHidden(hiddenWorks, {
                  kind: w.kind,
                  id: w.kind === "anime" ? w.animeShell?.id : w.manhuaShell?.id,
                  title: w.title,
                  sourceUrl:
                    w.kind === "anime"
                      ? w.animeShell?.sourceUrl
                      : w.manhuaShell?.sourceUrl,
                })
            )
            .map((w) => ({
              ...w,
              isUnread: !readIds.has(w.id),
            }))
        : [],
      chapters: sitePrefs.showManhwa
        ? notificationsBundle.chapters
            .filter((c) => {
              if (dismissedIds.has(c.id)) return false;
              if (
                isWorkHidden(hiddenWorks, {
                  kind: "manhua",
                  id: c.manhuaId,
                  title: c.manhuaTitle,
                  sourceUrl: c.manhuaShell?.sourceUrl,
                })
              ) {
                return false;
              }
              if (sitePrefs.showForeignManhwa) return true;
              const src = (c.manhuaShell?.sourceId || "").toLowerCase();
              return src !== "lunarmanga" && src !== "webtoons";
            })
            .map((c) => ({
              ...c,
              isUnread: !readIds.has(c.id),
            }))
        : [],
      episodes: sitePrefs.showAnime
        ? notificationsBundle.episodes
            .filter(
              (e) =>
                !dismissedIds.has(e.id) &&
                !isWorkHidden(hiddenWorks, {
                  kind: "anime",
                  title: e.animeTitle,
                  sourceUrl: e.animeUrl,
                })
            )
            .map((e) => ({
              ...e,
              isUnread: !readIds.has(e.id),
            }))
        : [],
      news: mergedNews,
    };
  }, [
    notificationsBundle,
    notificationsReadSeed,
    siteAnnouncements,
    hiddenWorks,
    sitePrefs.showAnime,
    sitePrefs.showManhwa,
    sitePrefs.showForeignManhwa,
    sitePrefs.enableNewWorkNotifications,
  ]);

  const unreadNotificationsCount = useMemo(
    () =>
      computeTotalUnreadCount(
        syncedBundle,
        sitePrefs.enableNewWorkNotifications
      ),
    [syncedBundle, sitePrefs.enableNewWorkNotifications]
  );

  const handleAddToList = async (
    manhua: Manhua,
    listType: "watched" | "reading" | "plan" | "dropped" | "favorite"
  ) => {
    const newItem: ReadingListItem = {
      id: "item-" + Date.now(),
      userId: firebaseUser?.uid || "guest",
      manhuaId: manhua.id,
      listType,
      addedAt: new Date().toISOString(),
      manhuaTitle: manhua.title,
      manhuaCover: manhua.coverUrl,
      workType: manhua.workType || "manhua",
      sourceId: manhua.sourceId,
      sourceUrl: manhua.sourceUrl,
    };
    setReadingList((prev) => {
      const filtered = prev.filter((i) => i.manhuaId !== manhua.id);
      const updated = [newItem, ...filtered];
      localStorage.setItem("app_reading_list", JSON.stringify(updated));
      return updated;
    });
    if (isCloudActive && firebaseUser) {
      void upsertCloudReadingListItem(firebaseUser.uid, newItem).catch((err) =>
        console.warn("Cloud reading list upsert failed:", err)
      );
    }
  };

  const handleAddAnimeToList = async (
    anime: Anime,
    listType: "watched" | "reading" | "plan" | "dropped" | "favorite"
  ) => {
    const targetUrl = anime.sourceUrl || selectedAnimeUrl || "";
    const animeListId = `anime-${anime.id || encodeURIComponent(targetUrl)}`;
    const newItem: ReadingListItem = {
      id: "item-" + Date.now(),
      userId: firebaseUser?.uid || "guest",
      manhuaId: animeListId,
      listType,
      addedAt: new Date().toISOString(),
      manhuaTitle: anime.title,
      manhuaCover: anime.coverUrl || anime.rawCoverUrl || "",
      workType: "anime",
      sourceId: "anime",
      sourceUrl: targetUrl,
    };
    setReadingList((prev) => {
      const filtered = prev.filter(
        (i) => i.manhuaId !== animeListId && i.sourceUrl !== targetUrl
      );
      const updated = [newItem, ...filtered];
      localStorage.setItem("app_reading_list", JSON.stringify(updated));
      return updated;
    });
    if (isCloudActive && firebaseUser) {
      void upsertCloudReadingListItem(firebaseUser.uid, newItem).catch((err) =>
        console.warn("Cloud anime list upsert failed:", err)
      );
    }
  };

  const handleRemoveFromList = async (manhuaId: string) => {
    setReadingList((prev) => {
      const updated = prev.filter((i) => i.manhuaId !== manhuaId);
      localStorage.setItem("app_reading_list", JSON.stringify(updated));
      return updated;
    });
    if (isCloudActive && firebaseUser) {
      void deleteCloudReadingListItem(firebaseUser.uid, manhuaId).catch((err) =>
        console.warn("Cloud reading list delete failed:", err)
      );
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    localStorage.removeItem("app_reading_history");
    if (isCloudActive && firebaseUser) {
      void clearCloudReadingHistory(firebaseUser.uid).catch((err) =>
        console.warn("Cloud reading history clear failed:", err)
      );
    }
  };

  const handleRemoveHistoryItem = (id: string) => {
    const target = latestSyncSnapshotRef.current.history.find(
      (h) => h.id === id
    );
    setHistory((prev) => {
      const updated = prev.filter((h) => h.id !== id);
      localStorage.setItem("app_reading_history", JSON.stringify(updated));
      return updated;
    });
    if (isCloudActive && firebaseUser && target) {
      void deleteCloudHistoryByManhuaId(
        firebaseUser.uid,
        target.manhuaId
      ).catch((err) => console.warn("Cloud history item delete failed:", err));
    }
  };

  const handleSelectManhua = (id: string, optionalMangaShell?: Manhua) => {
    let resolvedShell = optionalMangaShell;
    if (!resolvedShell) {
      const fromList = readingList.find((x) => x.manhuaId === id);
      if (fromList) {
        resolvedShell = {
          id: fromList.manhuaId,
          title: fromList.manhuaTitle,
          coverUrl: fromList.manhuaCover,
          type: "manhua",
          sourceId: fromList.sourceId,
          sourceUrl: fromList.sourceUrl,
          categories: [],
          chapters: [],
          description: "",
        };
      }
    }

    if (resolvedShell) {
      setScrapedManhuaCache(resolvedShell);
      if (!manhuas.find((m) => m.id === resolvedShell!.id)) {
        setManhuas((prev) => [...prev, resolvedShell!]);
      }
    }
    setSelectedManhuaId(id);

    if (
      currentView === "home" ||
      currentView === "library" ||
      currentView === "anime" ||
      currentView === "manhwa" ||
      currentView === "search" ||
      currentView === "foreign" ||
      currentView === "mylist" ||
      currentView === "favorites" ||
      currentView === "notifications"
    ) {
      setLastBrowseView(currentView);
    }

    setCurrentView("manhua");
  };

  const handleSelectOfflineChapter = (
    downloadedManhua: DownloadedManhua,
    downloadedChapter: DownloadedChapter
  ) => {
    const offlineManhuaShell: Manhua = {
      id: downloadedManhua.id,
      title: downloadedManhua.title,
      coverUrl: downloadedManhua.coverUrl,
      description: downloadedManhua.description || "",
      author: downloadedManhua.author || undefined,
      artist: downloadedManhua.artist || undefined,
      status: (downloadedManhua.status as any) || undefined,
      categories: downloadedManhua.categories || [],
      chapters: [
        {
          id: downloadedChapter.id,
          manhuaId: downloadedManhua.id,
          chapterNumber: downloadedChapter.chapterNumber,
          title: downloadedChapter.title,
          releaseDate: downloadedChapter.releaseDate,
          pages: downloadedChapter.pages,
          views: 0,
        },
      ],
    };

    setScrapedManhuaCache(offlineManhuaShell);
    setSelectedManhuaId(downloadedManhua.id);
    setSelectedChapterId(downloadedChapter.id);
    setCurrentView("reader");
  };

  const handleSelectChapter = (chapterId: string, updatedManhua?: Manhua) => {
    if (updatedManhua) {
      setScrapedManhuaCache(updatedManhua);
    }
    setSelectedChapterId(chapterId);
    setCurrentView("reader");

    const m =
      updatedManhua ||
      scrapedManhuaCache ||
      manhuas.find((x) => x.id === selectedManhuaId);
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
      if (isCloudActive && firebaseUser) {
        void upsertCloudHistoryItem(firebaseUser.uid, historyItem).catch((err) =>
          console.warn("Cloud history upsert failed:", err)
        );
      }
    }
  };

  const handleSelectDirectChapter = (manhuaShell: Manhua, chapter: Chapter) => {
    const existing = manhuas.find((m) => m.id === manhuaShell.id);
    const preservedChapters =
      existing && existing.chapters && existing.chapters.length > 1
        ? existing.chapters
        : [chapter];
    const readerShell: Manhua = {
      ...manhuaShell,
      chapters: preservedChapters,
    };
    setScrapedManhuaCache(readerShell);
    setManhuas((prev) => {
      const filtered = prev.filter((m) => m.id !== readerShell.id);
      return [readerShell, ...filtered];
    });
    setSelectedManhuaId(readerShell.id);
    setSelectedChapterId(chapter.id);
    if (
      currentView === "home" ||
      currentView === "library" ||
      currentView === "favorites"
    ) {
      setLastBrowseView(currentView);
    }
    setCurrentView("reader");

    const historyItem: ReadingHistoryItem = {
      id: "hist-" + Date.now(),
      manhuaId: readerShell.id,
      chapterId: chapter.id,
      chapterNumber: chapter.chapterNumber || 1,
      pageIndex: 0,
      progressPercent: 0,
      lastReadTime: new Date().toISOString(),
      manhuaTitle: readerShell.title,
      manhuaCover: readerShell.coverUrl,
      chapterTitle: chapter.title || "الفصل",
    };
    setHistory((prev) => {
      const filtered = prev.filter((h) => h.manhuaId !== readerShell.id);
      const updated = [historyItem, ...filtered].slice(0, 50);
      localStorage.setItem("app_reading_history", JSON.stringify(updated));
      return updated;
    });
    if (isCloudActive && firebaseUser) {
      void upsertCloudHistoryItem(firebaseUser.uid, historyItem).catch((err) =>
        console.warn("Cloud direct history upsert failed:", err)
      );
    }
  };

  const handleSelectAnime = (animeOrUrl: Anime | string) => {
    const url = typeof animeOrUrl === "string" ? animeOrUrl : animeOrUrl.sourceUrl || "";
    if (!url) return;
    setSelectedAnimeUrl(url);
    if (typeof animeOrUrl !== "string" && animeOrUrl.title) {
      setSelectedAnimeTitle(animeOrUrl.title);
    }
    if (
      currentView === "home" ||
      currentView === "library" ||
      currentView === "anime" ||
      currentView === "search" ||
      currentView === "favorites" ||
      currentView === "notifications"
    ) {
      setLastBrowseView(currentView);
    }
    setCurrentView("anime-details");
  };

  const handleSelectEpisode = (
    animeUrl: string,
    episodeUrl: string,
    epNum: number,
    animeTitle: string
  ) => {
    setSelectedAnimeUrl(animeUrl);
    setSelectedEpisodeUrl(episodeUrl);
    setSelectedEpisodeNum(epNum);
    setSelectedAnimeTitle(animeTitle);
    setCurrentView("anime-player");
  };

  const handleNavigate = (
    view: BrowseView | "history"
  ) => {
    if (
      view !== "history" &&
      view !== "notifications" &&
      view !== "profile" &&
      view !== "settings" &&
      view !== "admin"
    ) {
      setLastBrowseView(view);
    }
    if (
      view === "home" ||
      view === "library" ||
      view === "anime" ||
      view === "manhwa" ||
      view === "search" ||
      view === "foreign" ||
      view === "movies" ||
      view === "mylist" ||
      view === "storage"
    ) {
      setSelectedManhuaId(null);
      setScrapedManhuaCache(null);
    }
    setCurrentView(view);
    if (typeof window !== "undefined") {
      if (window.location.search) {
        window.history.replaceState({}, "", window.location.pathname);
      }
      window.scrollTo({
        top: 0,
        behavior: sitePrefs.performanceMode ? "auto" : "smooth",
      });
    }
  };

  const updateReaderSettings = (settings: Partial<ReaderSettings>) => {
    setReaderSettings((prev) => {
      const updated = { ...prev, ...settings };
      localStorage.setItem("app_reader_settings", JSON.stringify(updated));
      return updated;
    });
  };

  const activeManhua: Manhua = useMemo(() => {
    if (scrapedManhuaCache && scrapedManhuaCache.id === selectedManhuaId) {
      return scrapedManhuaCache;
    }
    const found = manhuas.find((m) => m.id === selectedManhuaId);
    if (found) return found;
    return {
      id: selectedManhuaId || "manhua-default",
      title: "جاري التحميل...",
      description: "",
      coverUrl: "",
      categories: [],
      chapters: [],
    };
  }, [scrapedManhuaCache, selectedManhuaId, manhuas]);

  const activeChapter: Chapter =
    activeManhua?.chapters?.find((c) => c.id === selectedChapterId) ||
    activeManhua?.chapters?.[0] || {
      id: selectedChapterId || "ch-1",
      manhuaId: activeManhua?.id || "manhua-default",
      chapterNumber: 1,
      title: "الفصل 1",
      releaseDate: "",
      pages: [],
      views: 0,
    };

  return (
    <MotionConfig reducedMotion={sitePrefs.performanceMode ? "always" : "user"}>
      <div
        className="min-h-screen bg-[var(--az-black)] text-[var(--az-cream)] flex flex-col justify-between selection:bg-red-600 selection:text-white relative"
        dir="rtl"
      >
        {showIntro && <StartupLoaderOverlay onComplete={() => setShowIntro(false)} />}

        {currentView !== "reader" && (
          <AmbientBackdrop
            themeMode={sitePrefs.themeMode}
            performanceMode={sitePrefs.performanceMode}
          />
        )}

        {/* 1. TOP HEADER NAVIGATION BAR (Centered 3D Title + Left Notifications Button) */}
        {currentView !== "reader" && (
          <Header
            onNavigate={handleNavigate}
            onOpenNotifications={() => handleNavigate("notifications")}
            isNotificationsActive={currentView === "notifications"}
            unreadCount={unreadNotificationsCount}
            startIntro={!showIntro}
            themeMode={sitePrefs.themeMode}
            performanceMode={sitePrefs.performanceMode}
          />
        )}

        {/* 2. MAIN CORE VIEW STAGE */}
        <main
          className={`flex-grow w-full relative z-10 ${
            currentView === "reader"
              ? ""
              : currentView === "mylist"
                ? "w-full px-3 py-4 sm:px-6 lg:px-10"
                : currentView === "manhua" || currentView === "anime-details"
                  ? "max-w-[1440px] mx-auto px-3 py-4 sm:px-6 lg:px-8"
                  : "max-w-7xl mx-auto px-4 py-6 sm:px-6"
          }`}
        >
          {!showIntro && currentView === "home" && (
            <HomeView
              onSelectManhua={handleSelectManhua}
              onSelectDirectChapter={handleSelectDirectChapter}
              onSelectAnime={handleSelectAnime}
              onSelectEpisode={handleSelectEpisode}
              showAnime={sitePrefs.showAnime}
              showManhwa={sitePrefs.showManhwa}
              performanceMode={sitePrefs.performanceMode}
              onOpenSettings={() => handleNavigate("settings")}
              hiddenWorks={hiddenWorks}
            />
          )}

          {currentView === "library" &&
            (sitePrefs.showManhwa ? (
              <LibraryView
                onSelectManhua={handleSelectManhua}
                onBack={() => handleNavigate("home")}
                hiddenWorks={hiddenWorks}
              />
            ) : (
              <HiddenSectionFallback
                sectionName="قسم المانهوا والمكتبة"
                onHome={() => handleNavigate("home")}
                onOpenSettings={() => handleNavigate("settings")}
              />
            ))}

          {currentView === "manhwa" &&
            (sitePrefs.showManhwa ? (
              <LibraryView
                title="قسم المانهوا"
                subtitle="تصفح أحدث وأبرز أعمال المانهوا والمانجا العربية المترجمة."
                onSelectManhua={handleSelectManhua}
                onBack={() => handleNavigate("home")}
                hiddenWorks={hiddenWorks}
              />
            ) : (
              <HiddenSectionFallback
                sectionName="قسم المانهوا"
                onHome={() => handleNavigate("home")}
                onOpenSettings={() => handleNavigate("settings")}
              />
            ))}

          {currentView === "anime" &&
            (sitePrefs.showAnime ? (
              <AnimeView
                onSelectAnime={handleSelectAnime}
                onSelectEpisode={handleSelectEpisode}
                onBack={() => handleNavigate("home")}
                hiddenWorks={hiddenWorks}
              />
            ) : (
              <HiddenSectionFallback
                sectionName="قسم الأنمي"
                onHome={() => handleNavigate("home")}
                onOpenSettings={() => handleNavigate("settings")}
              />
            ))}

          {currentView === "search" && (
            <SearchView
              onSelectManhua={handleSelectManhua}
              onSelectAnime={handleSelectAnime}
              onBack={() => handleNavigate("home")}
              showAnime={sitePrefs.showAnime}
              showManhwa={sitePrefs.showManhwa}
              showForeignManhwa={sitePrefs.showForeignManhwa}
              hiddenWorks={hiddenWorks}
            />
          )}

          {currentView === "foreign" &&
            (sitePrefs.showManhwa && sitePrefs.showForeignManhwa ? (
              <ForeignWorksView
                onSelectManhua={handleSelectManhua}
                onBack={() => handleNavigate("home")}
                hiddenWorks={hiddenWorks}
              />
            ) : (
              <HiddenSectionFallback
                sectionName="قسم المانهوا الأجنبية"
                onHome={() => handleNavigate("home")}
                onOpenSettings={() => handleNavigate("settings")}
              />
            ))}

          {currentView === "movies" &&
            (sitePrefs.showMovies ? (
              <MoviesView
                onSelectMovie={(vid) => {
                  setSelectedMovieId(vid);
                  setCurrentView("movie-details");
                }}
                onBack={() => handleNavigate("home")}
              />
            ) : (
              <HiddenSectionFallback
                sectionName="قسم الأفلام"
                onHome={() => handleNavigate("home")}
                onOpenSettings={() => handleNavigate("settings")}
              />
            ))}

          {currentView === "movie-details" &&
            selectedMovieId &&
            (sitePrefs.showMovies ? (
              <MovieDetailsView
                movieId={selectedMovieId}
                onBack={() => handleNavigate("movies")}
                onSelectMovie={(vid) => setSelectedMovieId(vid)}
              />
            ) : (
              <HiddenSectionFallback
                sectionName="قسم الأفلام"
                onHome={() => handleNavigate("home")}
                onOpenSettings={() => handleNavigate("settings")}
              />
            ))}

          {currentView === "mylist" && (
            <MyListView
              readingList={readingList}
              onRemoveFromList={handleRemoveFromList}
              onSelectManhua={handleSelectManhua}
              onSelectAnime={handleSelectAnime}
              onBack={() => handleNavigate("home")}
              showAnime={sitePrefs.showAnime}
              showManhwa={sitePrefs.showManhwa}
              showForeignManhwa={sitePrefs.showForeignManhwa}
            />
          )}

          {currentView === "notifications" && (
            <NotificationsView
              bundle={syncedBundle}
              loading={notificationsLoading}
              readingList={readingList}
              showAnime={sitePrefs.showAnime}
              showManhwa={sitePrefs.showManhwa}
              showForeignManhwa={sitePrefs.showForeignManhwa}
              enableNewWorkNotifications={sitePrefs.enableNewWorkNotifications}
              themeMode={sitePrefs.themeMode}
              onToggleNewWorkNotifications={() =>
                handleUpdateSitePrefs({
                  enableNewWorkNotifications: !sitePrefs.enableNewWorkNotifications,
                })
              }
              onDeleteNotification={(id) => {
                dismissNotification(id);
                setNotificationsReadSeed((s) => s + 1);
              }}
              onDeleteAllNotifications={(ids) => {
                dismissAllNotifications(ids);
                setNotificationsReadSeed((s) => s + 1);
              }}
              onRefresh={() => refreshNotifications(true)}
              onMarkRead={(id) => {
                markNotificationAsRead(id);
                setNotificationsReadSeed((s) => s + 1);
              }}
              onMarkAllRead={(ids) => {
                markAllNotificationsAsRead(ids);
                setNotificationsReadSeed((s) => s + 1);
              }}
              onOpenWork={(workItem) => {
                markNotificationAsRead(workItem.id);
                setNotificationsReadSeed((s) => s + 1);
                if (workItem.kind === "anime" && workItem.animeShell) {
                  handleSelectAnime(workItem.animeShell);
                } else if (workItem.manhuaShell) {
                  handleSelectManhua(workItem.manhuaShell.id, workItem.manhuaShell);
                } else {
                  handleNavigate("home");
                }
              }}
              onOpenChapter={(manhuaShell, chapterObj, notifId) => {
                markNotificationAsRead(notifId);
                setNotificationsReadSeed((s) => s + 1);
                handleSelectDirectChapter(manhuaShell, chapterObj);
              }}
              onOpenEpisode={(animeUrl, episodeUrl, epNum, animeTitle, notifId) => {
                markNotificationAsRead(notifId);
                setNotificationsReadSeed((s) => s + 1);
                handleSelectEpisode(animeUrl, episodeUrl, epNum, animeTitle);
              }}
              onNavigateBrowse={(view) => handleNavigate(view)}
              onBack={() => handleNavigate(lastBrowseView || "home")}
            />
          )}

        {currentView === "storage" && (
          <DownloadsView
            onSelectOfflineChapter={handleSelectOfflineChapter}
            onBack={() => handleNavigate("home")}
          />
        )}

        {currentView === "anime-details" && selectedAnimeUrl && (
          <AnimeDetailsView
            key={selectedAnimeUrl}
            animeUrl={selectedAnimeUrl}
            onBack={() => setCurrentView(lastBrowseView)}
            onSelectEpisode={handleSelectEpisode}
            readingList={readingList}
            onAddAnimeToList={handleAddAnimeToList}
            onRemoveFromList={handleRemoveFromList}
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            profileDisplayName={localProfile.displayName}
            profileAvatarUrl={localProfile.avatarUrl}
            onGoogleLogin={handleGoogleLogin}
          />
        )}

        {currentView === "anime-player" && selectedEpisodeUrl && (
          <AnimePlayerView
            key={selectedEpisodeUrl}
            animeUrl={selectedAnimeUrl || ""}
            episodeUrl={selectedEpisodeUrl}
            episodeNumber={selectedEpisodeNum}
            animeTitle={selectedAnimeTitle}
            onBack={() =>
              setCurrentView(selectedAnimeUrl ? "anime-details" : lastBrowseView)
            }
            onNavigateEpisode={(epUrl, epNum) => {
              setSelectedEpisodeUrl(epUrl);
              setSelectedEpisodeNum(epNum);
            }}
            onEpisodeWatched={() => {
              const updated = recordWatchedEpisode({
                animeUrl: selectedAnimeUrl || "",
                episodeUrl: selectedEpisodeUrl,
                episodeNumber: selectedEpisodeNum,
                animeTitle: selectedAnimeTitle,
              });
              setWatchedEpisodes(updated);
              if (isCloudActive && firebaseUser && updated[0]) {
                void upsertCloudWatchedEpisode(firebaseUser.uid, updated[0]).catch(
                  (err) => console.warn("Cloud watched episode sync failed:", err)
                );
              }
            }}
          />
        )}

        {currentView === "profile" && (
          <ProfileView
            profile={localProfile}
            onSaveProfile={handleSaveLocalProfile}
            watchedEpisodes={watchedEpisodes}
            onClearWatchedEpisodes={handleClearWatchedEpisodes}
            onOpenEpisode={
              sitePrefs.showAnime
                ? (animeUrl, episodeUrl, epNum, animeTitle) =>
                    handleSelectEpisode(animeUrl, episodeUrl, epNum, animeTitle)
                : undefined
            }
            readingHistoryCount={history.length}
            savedListCount={readingList.filter((i) => i.workType !== "novel").length}
            themeMode={sitePrefs.themeMode}
            storageMode={storageMode}
            firebaseUser={firebaseUser}
            authReady={authReady}
            cloudSyncing={cloudSyncing}
            cloudSyncError={cloudSyncError}
            cloudSyncSuccess={cloudSyncSuccess}
            onSelectStorageMode={handleSelectStorageMode}
            onGoogleLogin={handleGoogleLogin}
            onGoogleLogout={handleGoogleLogout}
            onManualCloudSync={handleManualCloudSync}
            onBack={() => handleNavigate(lastBrowseView || "home")}
          />
        )}

        {currentView === "settings" && (
          <SiteSettingsView
            preferences={sitePrefs}
            onUpdatePreferences={handleUpdateSitePrefs}
            onResetPreferences={handleResetSitePrefs}
            onBack={() => handleNavigate(lastBrowseView || "home")}
          />
        )}

        {currentView === "admin" && (
          <AdminView
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            announcements={siteAnnouncements}
            hiddenWorks={hiddenWorks}
            onAnnouncementsChanged={(next) => setSiteAnnouncements(next)}
            onHiddenWorksChanged={(next) => setHiddenWorks(next)}
            themeMode={sitePrefs.themeMode}
            onBack={() => handleNavigate(lastBrowseView || "home")}
          />
        )}

        {currentView === "api-portal" && (
          <ApiPortalView
            themeMode={sitePrefs.themeMode}
            onBack={() => handleNavigate(lastBrowseView || "home")}
          />
        )}

        {currentView === "favorites" && (
          <FavoritesView
            readingList={readingList}
            onRemoveFromList={handleRemoveFromList}
            onSelectManhua={handleSelectManhua}
            onNavigate={handleNavigate}
          />
        )}

        {currentView === "manhua" && activeManhua && (
          <ManhuaDetailsView
            key={activeManhua.id}
            manhua={activeManhua}
            sources={sources}
            onUpdateManhua={(updated) => {
              setScrapedManhuaCache(updated);
              setManhuas((prev) => {
                const filtered = prev.filter((m) => m.id !== updated.id);
                return [updated, ...filtered];
              });
            }}
            onSelectChapter={(chapterId, updated) =>
              handleSelectChapter(chapterId, updated)
            }
            onSelectCategory={() => {}}
            onBack={() => {
              setSelectedManhuaId(null);
              setScrapedManhuaCache(null);
              setCurrentView(lastBrowseView);
            }}
            user={null}
            readingList={readingList}
            onAddToList={handleAddToList}
            onRemoveFromList={handleRemoveFromList}
            onNavigate={handleNavigate}
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            profileDisplayName={localProfile.displayName}
            profileAvatarUrl={localProfile.avatarUrl}
            onGoogleLogin={handleGoogleLogin}
          />
        )}

        {currentView === "reader" && activeManhua && (
          <ReaderView
            key={`${activeManhua.id}:${activeChapter.id}`}
            manhua={activeManhua}
            chapter={activeChapter}
            readerSettings={readerSettings}
            updateReaderSettings={updateReaderSettings}
            onBackToManhua={() => {
              if (activeManhua.chapters.length <= 1 && activeManhua.sourceUrl) {
                setScrapedManhuaCache({ ...activeManhua, chapters: [] });
              }
              setCurrentView("manhua");
            }}
            onSelectChapter={(chId) => handleSelectChapter(chId)}
            onAddHistory={(item) => {
              const h: ReadingHistoryItem = {
                id: "hist-" + Date.now(),
                ...item,
                lastReadTime: new Date().toISOString(),
              };
              setHistory((prev) => {
                const updated = [
                  h,
                  ...prev.filter((x) => x.manhuaId !== item.manhuaId),
                ].slice(0, 50);
                localStorage.setItem(
                  "app_reading_history",
                  JSON.stringify(updated)
                );
                return updated;
              });
              if (isCloudActive && firebaseUser) {
                void upsertCloudHistoryItem(firebaseUser.uid, h).catch((err) =>
                  console.warn("Cloud reader history sync failed:", err)
                );
              }
            }}
            user={null}
            sources={sources}
          />
        )}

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

      {/* 3. BOTTOM NAVIGATION DRAWER (Opens dedicated full-page tabs) */}
      {currentView !== "reader" && currentView !== "anime-player" && (
        <ForeignWorksBottomDrawer
          onNavigateView={(view) => handleNavigate(view)}
          readingList={readingList}
          showAnime={sitePrefs.showAnime}
          showManhwa={sitePrefs.showManhwa}
          showForeignManhwa={sitePrefs.showForeignManhwa}
          showMovies={sitePrefs.showMovies}
          themeMode={sitePrefs.themeMode}
        />
      )}

      {/* 3B. FLOATING SPEED-DIAL FAB (Admin above Profile & Site Settings) */}
      {currentView !== "reader" && currentView !== "anime-player" && (
        <FloatingMenuFab
          onOpenProfile={() => handleNavigate("profile")}
          onOpenSettings={() => handleNavigate("settings")}
          onOpenAdmin={() => handleNavigate("admin")}
          onOpenApiPortal={() => handleNavigate("api-portal")}
          isAdmin={isAdmin}
          currentView={currentView}
          performanceMode={sitePrefs.performanceMode}
        />
      )}

      {/* 4. SITE ANNOUNCEMENT ONCE-PER-VISITOR POPUP MODAL */}
      {!showIntro && (
        <AnnouncementPopupModal
          announcement={activePopupAnnouncement}
          themeMode={sitePrefs.themeMode}
          onDismiss={(id) => {
            markPopupAsSeen(id);
            setActivePopupAnnouncement(null);
          }}
        />
      )}

      {/* 5. CLOUDFLARE BYPASS MODAL */}
      <BypassModal
        isOpen={isBypassModalOpen}
        onClose={() => setIsBypassModalOpen(false)}
      />

      {/* 5. FOOTER */}
      {currentView !== "reader" && (
        <footer
          className={`border-t pt-6 pb-16 text-center text-xs relative z-10 ${
            sitePrefs.themeMode === "light"
              ? "bg-white/90 border-slate-200 text-slate-600"
              : "bg-[var(--az-black)]/95 border-[#a86c48]/20 text-[#bba698]"
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="font-bold text-[#f7f1eb]">
              © 2026 Anime Zero — منصة مشاهدة الأنمي والمانهوا
            </p>
            <p className="text-[#bba698]/80">
              مشاهدة مباشرة لجميع أعمال الأنمي والمانهوا
            </p>
          </div>
        </footer>
      )}
      </div>
    </MotionConfig>
  );
}

function HiddenSectionFallback({
  sectionName,
  onHome,
  onOpenSettings,
}: {
  sectionName: string;
  onHome: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <div className="surface-panel rounded-3xl p-8 sm:p-10 text-center max-w-lg mx-auto my-8 space-y-4">
      <h2 className="text-lg sm:text-xl font-black text-[#f7f1eb]">
        تم إخفاء {sectionName}
      </h2>
      <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed">
        هذا القسم معطّل حالياً من إعدادات الموقع. يمكنك إعادة إظهاره في أي وقت من تبويب الإعدادات.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          فتح الإعدادات
        </button>
        <button
          type="button"
          onClick={onHome}
          className="btn-brown px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          العودة للرئيسية
        </button>
      </div>
    </div>
  );
}
