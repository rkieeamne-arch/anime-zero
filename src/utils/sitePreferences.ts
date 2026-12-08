export type SiteThemeMode = "default" | "dark" | "light";
export type StorageMode = "local" | "firebase";

const STORAGE_MODE_KEY = "az_storage_mode_v1";

export function loadStorageMode(): StorageMode {
  if (typeof window === "undefined") return "local";
  try {
    const raw = localStorage.getItem(STORAGE_MODE_KEY);
    return raw === "firebase" ? "firebase" : "local";
  } catch {
    return "local";
  }
}

export function saveStorageMode(mode: StorageMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_MODE_KEY, mode);
  } catch {}
}

export interface SitePreferences {
  showAnime: boolean;
  showManhwa: boolean;
  showForeignManhwa: boolean;
  showMovies: boolean;
  themeMode: SiteThemeMode;
  performanceMode: boolean;
  enableNewWorkNotifications: boolean;
}

export const DEFAULT_SITE_PREFERENCES: SitePreferences = {
  showAnime: true,
  showManhwa: true,
  showForeignManhwa: true,
  showMovies: false, // مغلق افتراضياً حسب الطلب
  themeMode: "default",
  performanceMode: false,
  enableNewWorkNotifications: true,
};

const PREFS_STORAGE_KEY = "az_site_preferences_v1";

export function loadSitePreferences(): SitePreferences {
  if (typeof window === "undefined") return DEFAULT_SITE_PREFERENCES;
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_SITE_PREFERENCES;
    const parsed = JSON.parse(raw);
    const themeMode: SiteThemeMode =
      parsed.themeMode === "dark" || parsed.themeMode === "light" || parsed.themeMode === "default"
        ? parsed.themeMode
        : "default";
    return {
      showAnime: typeof parsed.showAnime === "boolean" ? parsed.showAnime : true,
      showManhwa: typeof parsed.showManhwa === "boolean" ? parsed.showManhwa : true,
      showForeignManhwa:
        typeof parsed.showForeignManhwa === "boolean" ? parsed.showForeignManhwa : true,
      showMovies: typeof parsed.showMovies === "boolean" ? parsed.showMovies : false,
      themeMode,
      performanceMode: Boolean(parsed.performanceMode),
      enableNewWorkNotifications:
        typeof parsed.enableNewWorkNotifications === "boolean"
          ? parsed.enableNewWorkNotifications
          : true,
    };
  } catch {
    return DEFAULT_SITE_PREFERENCES;
  }
}

export function saveSitePreferences(prefs: SitePreferences): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

export function applySitePreferencesToDom(prefs: SitePreferences): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.azTheme = prefs.themeMode;
  root.dataset.azPerf = prefs.performanceMode ? "true" : "false";
  if (prefs.themeMode === "light") {
    root.classList.remove("dark");
  } else {
    root.classList.add("dark");
  }
}

export type ProfileAccent = "crimson" | "purple" | "emerald" | "sky" | "amber";
export type ProfileCardStyle = "clean" | "glow" | "classic";

export interface LocalProfileData {
  displayName: string;
  titleBadge: string;
  bio: string;
  avatarUrl: string;
  avatarPresetId: string;
  accent: ProfileAccent;
  cardStyle: ProfileCardStyle;
  updatedAt: string;
}

export const DEFAULT_LOCAL_PROFILE: LocalProfileData = {
  displayName: "عضو Anime Zero",
  titleBadge: "مشاهد أنمي ومانهوا",
  bio: "عاشق للأنمي والمانهوا، أتابع أحدث الحلقات والفصول هنا.",
  avatarUrl: "",
  avatarPresetId: "zero-crimson",
  accent: "crimson",
  cardStyle: "clean",
  updatedAt: new Date().toISOString(),
};

const PROFILE_STORAGE_KEY = "az_local_profile_v1";

export function loadLocalProfile(): LocalProfileData {
  if (typeof window === "undefined") return DEFAULT_LOCAL_PROFILE;
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_LOCAL_PROFILE;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_LOCAL_PROFILE,
      ...parsed,
      displayName: String(parsed.displayName || DEFAULT_LOCAL_PROFILE.displayName),
      titleBadge: String(parsed.titleBadge ?? DEFAULT_LOCAL_PROFILE.titleBadge),
      bio: String(parsed.bio ?? DEFAULT_LOCAL_PROFILE.bio),
      avatarUrl: String(parsed.avatarUrl || ""),
      avatarPresetId: String(parsed.avatarPresetId || "zero-crimson"),
    };
  } catch {
    return DEFAULT_LOCAL_PROFILE;
  }
}

export function saveLocalProfile(profile: LocalProfileData): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {}
}

export interface WatchedEpisodeRecord {
  key: string;
  animeUrl: string;
  episodeUrl: string;
  episodeNumber: number;
  animeTitle: string;
  watchedAt: string;
}

const WATCHED_EPISODES_KEY = "az_watched_episodes_v1";

function normalizeEpisodeWatchKey(animeUrl: string, episodeUrl: string): string {
  const cleanEp = (episodeUrl || "").trim().replace(/\/+$/, "").toLowerCase();
  if (cleanEp) return cleanEp;
  return `${animeUrl.trim().toLowerCase()}::unknown`;
}

export function loadWatchedEpisodes(): WatchedEpisodeRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(WATCHED_EPISODES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordWatchedEpisode(entry: {
  animeUrl: string;
  episodeUrl: string;
  episodeNumber: number;
  animeTitle: string;
}): WatchedEpisodeRecord[] {
  const existing = loadWatchedEpisodes();
  const key = normalizeEpisodeWatchKey(entry.animeUrl, entry.episodeUrl);
  const now = new Date().toISOString();
  const nextRecord: WatchedEpisodeRecord = {
    key,
    animeUrl: entry.animeUrl,
    episodeUrl: entry.episodeUrl,
    episodeNumber: entry.episodeNumber || 1,
    animeTitle: entry.animeTitle || "أنمي",
    watchedAt: now,
  };
  const filtered = existing.filter((item) => item.key !== key);
  const updated = [nextRecord, ...filtered].slice(0, 500);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(WATCHED_EPISODES_KEY, JSON.stringify(updated));
    } catch {}
  }
  return updated;
}

export function clearWatchedEpisodes(): WatchedEpisodeRecord[] {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(WATCHED_EPISODES_KEY);
    } catch {}
  }
  return [];
}
