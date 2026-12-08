import React, { useState, useEffect } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import {
  ArrowRight,
  Tv,
  BookOpen,
  Bookmark,
  Edit3,
  Upload,
  Check,
  X,
  RotateCcw,
  Play,
  Palette,
  User,
  HardDrive,
  Cloud,
  LogOut,
  RefreshCw,
  Loader2,
} from "lucide-react";
import {
  LocalProfileData,
  ProfileAccent,
  ProfileCardStyle,
  WatchedEpisodeRecord,
  SiteThemeMode,
  StorageMode,
} from "../utils/sitePreferences";

interface ProfileViewProps {
  profile: LocalProfileData;
  onSaveProfile: (next: LocalProfileData) => void;
  watchedEpisodes: WatchedEpisodeRecord[];
  onClearWatchedEpisodes: () => void;
  onOpenEpisode?: (
    animeUrl: string,
    episodeUrl: string,
    epNum: number,
    animeTitle: string
  ) => void;
  readingHistoryCount: number;
  savedListCount: number;
  themeMode: SiteThemeMode;
  storageMode: StorageMode;
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  cloudSyncing: boolean;
  cloudSyncError: string | null;
  cloudSyncSuccess: string | null;
  onSelectStorageMode: (mode: StorageMode) => void;
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onManualCloudSync: () => Promise<void>;
  onBack: () => void;
}

interface AvatarPreset {
  id: string;
  label: string;
  bgFrom: string;
  bgTo: string;
  stroke: string;
  glyph: "flame" | "moon" | "sword" | "void" | "bolt" | "crown";
}

const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "zero-crimson",
    label: "شعلة زيرو",
    bgFrom: "#450a0a",
    bgTo: "#dc2626",
    stroke: "#fecaca",
    glyph: "flame",
  },
  {
    id: "void-purple",
    label: "هالة بنفسجية",
    bgFrom: "#2e1065",
    bgTo: "#7c3aed",
    stroke: "#ddd6fe",
    glyph: "void",
  },
  {
    id: "katana-steel",
    label: "نصل الظل",
    bgFrom: "#18181b",
    bgTo: "#52525b",
    stroke: "#f4f4f5",
    glyph: "sword",
  },
  {
    id: "emerald-spirit",
    label: "روح زمردية",
    bgFrom: "#022c22",
    bgTo: "#059669",
    stroke: "#a7f3d0",
    glyph: "moon",
  },
  {
    id: "sky-aura",
    label: "برق سماوي",
    bgFrom: "#0c4a6e",
    bgTo: "#0284c7",
    stroke: "#bae6fd",
    glyph: "bolt",
  },
  {
    id: "amber-crest",
    label: "تاج ذهبي",
    bgFrom: "#451a03",
    bgTo: "#d97706",
    stroke: "#fde68a",
    glyph: "crown",
  },
];

const ACCENT_OPTIONS: {
  id: ProfileAccent;
  label: string;
  swatch: string;
  bannerGradient: string;
  badgeText: string;
  ringClass: string;
  glowShadow: string;
}[] = [
  {
    id: "crimson",
    label: "قرمزي",
    swatch: "bg-red-600",
    bannerGradient: "from-red-900/75 via-rose-950/60 to-[#160d0e]",
    badgeText: "text-red-400",
    ringClass: "border-red-500/55",
    glowShadow: "shadow-[0_0_28px_-8px_rgba(220,38,38,0.45)]",
  },
  {
    id: "purple",
    label: "بنفسجي",
    swatch: "bg-purple-600",
    bannerGradient: "from-purple-900/75 via-indigo-950/60 to-[#120d1b]",
    badgeText: "text-purple-400",
    ringClass: "border-purple-500/55",
    glowShadow: "shadow-[0_0_28px_-8px_rgba(124,58,237,0.45)]",
  },
  {
    id: "emerald",
    label: "زمردي",
    swatch: "bg-emerald-600",
    bannerGradient: "from-emerald-900/70 via-teal-950/60 to-[#0b1613]",
    badgeText: "text-emerald-400",
    ringClass: "border-emerald-500/55",
    glowShadow: "shadow-[0_0_28px_-8px_rgba(16,185,129,0.4)]",
  },
  {
    id: "sky",
    label: "سماوي",
    swatch: "bg-sky-500",
    bannerGradient: "from-sky-900/70 via-blue-950/60 to-[#0b121c]",
    badgeText: "text-sky-400",
    ringClass: "border-sky-500/55",
    glowShadow: "shadow-[0_0_28px_-8px_rgba(14,165,233,0.4)]",
  },
  {
    id: "amber",
    label: "ذهبي",
    swatch: "bg-amber-500",
    bannerGradient: "from-amber-900/70 via-orange-950/60 to-[#17110b]",
    badgeText: "text-amber-400",
    ringClass: "border-amber-500/55",
    glowShadow: "shadow-[0_0_28px_-8px_rgba(245,158,11,0.4)]",
  },
];

const CARD_STYLE_OPTIONS: { id: ProfileCardStyle; label: string }[] = [
  { id: "clean", label: "أنيق هادئ" },
  { id: "glow", label: "إضاءة خفيفة" },
  { id: "classic", label: "إطار كلاسيكي" },
];

function PresetAvatarSvg({ preset }: { preset: AvatarPreset }) {
  return (
    <svg
      viewBox="0 0 80 80"
      className="w-full h-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`av-${preset.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={preset.bgFrom} />
          <stop offset="100%" stopColor={preset.bgTo} />
        </linearGradient>
      </defs>
      <rect width="80" height="80" rx="40" fill={`url(#av-${preset.id})`} />
      <circle
        cx="40"
        cy="40"
        r="34"
        fill="none"
        stroke={preset.stroke}
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      {preset.glyph === "flame" && (
        <path
          d="M42 18c2 8-4 13-2 20 2 4 6 5 8 1 3 5 3 13-2 18-4 4-11 5-16 1-6-5-6-15-1-22 3-5 8-9 13-18Z"
          fill="none"
          stroke={preset.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {preset.glyph === "void" && (
        <>
          <circle
            cx="40"
            cy="40"
            r="14"
            fill="none"
            stroke={preset.stroke}
            strokeWidth="3"
          />
          <path
            d="M20 40c6-9 34-9 40 0M24 28c10 5 22 19 32 24"
            fill="none"
            stroke={preset.stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      )}
      {preset.glyph === "sword" && (
        <path
          d="M54 22 30 46m-4-4 8 8m-6-2-6 6M48 22h6v6"
          fill="none"
          stroke={preset.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {preset.glyph === "moon" && (
        <path
          d="M46 21a18 18 0 1 0 13 28 15 15 0 0 1-13-28Z"
          fill="none"
          stroke={preset.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {preset.glyph === "bolt" && (
        <path
          d="M44 18 26 42h13l-3 20 18-24H41l3-20Z"
          fill="none"
          stroke={preset.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {preset.glyph === "crown" && (
        <path
          d="M22 52h36l-3-21-9 9-6-13-6 13-9-9-3 21Z"
          fill="none"
          stroke={preset.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 240;
        const canvas = document.createElement("canvas");
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        const scale = Math.max(maxSize / img.width, maxSize / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (maxSize - w) / 2, (maxSize - h) / 2, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => reject(new Error("تعذر قراءة الصورة"));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("تعذر فتح الملف"));
    reader.readAsDataURL(file);
  });
}

export default function ProfileView({
  profile,
  onSaveProfile,
  watchedEpisodes,
  onClearWatchedEpisodes,
  onOpenEpisode,
  readingHistoryCount,
  savedListCount,
  themeMode,
  storageMode,
  firebaseUser,
  authReady,
  cloudSyncing,
  cloudSyncError,
  cloudSyncSuccess,
  onSelectStorageMode,
  onGoogleLogin,
  onGoogleLogout,
  onManualCloudSync,
  onBack,
}: ProfileViewProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.displayName);
  const [draftBadge, setDraftBadge] = useState(profile.titleBadge);
  const [draftBio, setDraftBio] = useState(profile.bio);
  const [draftAvatarUrl, setDraftAvatarUrl] = useState(profile.avatarUrl);
  const [draftPresetId, setDraftPresetId] = useState(profile.avatarPresetId);
  const [draftAccent, setDraftAccent] = useState<ProfileAccent>(profile.accent);
  const [draftCardStyle, setDraftCardStyle] = useState<ProfileCardStyle>(
    profile.cardStyle
  );
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [authActionBusy, setAuthActionBusy] = useState(false);

  useEffect(() => {
    setDraftName(profile.displayName);
    setDraftBadge(profile.titleBadge);
    setDraftBio(profile.bio);
    setDraftAvatarUrl(profile.avatarUrl);
    setDraftPresetId(profile.avatarPresetId);
    setDraftAccent(profile.accent);
    setDraftCardStyle(profile.cardStyle);
    setAvatarLoadError(false);
  }, [profile]);

  const activeAccent =
    ACCENT_OPTIONS.find((a) => a.id === (isEditing ? draftAccent : profile.accent)) ||
    ACCENT_OPTIONS[0];
  const activeCardStyle = isEditing ? draftCardStyle : profile.cardStyle;
  const activePreset =
    AVATAR_PRESETS.find(
      (p) => p.id === (isEditing ? draftPresetId : profile.avatarPresetId)
    ) || AVATAR_PRESETS[0];
  const activeAvatarUrl = isEditing ? draftAvatarUrl : profile.avatarUrl;

  const isLight = themeMode === "light";

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setUploadError("حجم الصورة يتجاوز 6 ميغابايت.");
      return;
    }
    try {
      setUploadError(null);
      const dataUrl = await resizeImageToDataUrl(file);
      setDraftAvatarUrl(dataUrl);
      setDraftPresetId("custom");
      setAvatarLoadError(false);
    } catch {
      setUploadError("تعذر معالجة الصورة المحددة.");
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = draftName.trim() || "عضو Anime Zero";
    onSaveProfile({
      displayName: cleanedName,
      titleBadge: draftBadge.trim(),
      bio: draftBio.trim(),
      avatarUrl: draftAvatarUrl.trim(),
      avatarPresetId: draftAvatarUrl.trim() ? draftPresetId : draftPresetId === "custom" ? "zero-crimson" : draftPresetId,
      accent: draftAccent,
      cardStyle: draftCardStyle,
      updatedAt: new Date().toISOString(),
    });
    setIsEditing(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  const handleCancelEdit = () => {
    setDraftName(profile.displayName);
    setDraftBadge(profile.titleBadge);
    setDraftBio(profile.bio);
    setDraftAvatarUrl(profile.avatarUrl);
    setDraftPresetId(profile.avatarPresetId);
    setDraftAccent(profile.accent);
    setDraftCardStyle(profile.cardStyle);
    setUploadError(null);
    setAvatarLoadError(false);
    setIsEditing(false);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-24" dir="rtl" id="profile-tab-view">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-500/35 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-[var(--az-cream)]">
              البروفايل
            </h1>
            <p className="text-xs text-[var(--az-sand)]">
              ملفك الشخصي وإحصائيات المشاهدة
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="btn-brown px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          id="profile-back-btn"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة</span>
        </button>
      </div>

      {savedNotice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-400 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>تم حفظ تخصيصات البروفايل بنجاح.</span>
        </div>
      )}

      {/* Optional Account & Storage Mode Switcher (Local vs Google / Firebase) */}
      <section
        className="surface-panel rounded-2xl p-4 sm:p-5 space-y-4"
        id="profile-storage-mode-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-[var(--az-cream)]">
              طريقة الحفظ وتسجيل الدخول (اختياري)
            </h2>
            <p className="text-[11px] sm:text-xs text-[var(--az-sand)] mt-0.5">
              اختر بين استخدام الموقع محلياً على جهازك فقط أو المزامنة السحابية عبر حساب غوغل.
            </p>
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
              storageMode === "firebase" && firebaseUser
                ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-400"
                : isLight
                  ? "bg-slate-100 border-slate-300 text-slate-700"
                  : "bg-white/5 border-white/10 text-[#bba698]"
            }`}
          >
            {storageMode === "firebase" && firebaseUser
              ? "الوضع السحابي (غوغل)"
              : "الوضع المحلي"}
          </span>
        </div>

        {/* 2-Option Segmented Storage Selector */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onSelectStorageMode("local")}
            disabled={cloudSyncing || authActionBusy}
            id="storage-mode-local-btn"
            className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex items-center gap-2.5 ${
              storageMode === "local"
                ? "bg-red-600/15 border-red-500 text-[var(--az-cream)] shadow-sm"
                : isLight
                  ? "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                  : "bg-[#140d0e] border-white/10 text-[var(--az-sand)] hover:border-white/25"
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                storageMode === "local"
                  ? "bg-red-600 text-white"
                  : isLight
                    ? "bg-slate-200 text-slate-600"
                    : "bg-white/5 text-[#bba698]"
              }`}
            >
              <HardDrive className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black truncate">حفظ محلي فقط</p>
              <p className="text-[11px] opacity-80 truncate">بدون تسجيل دخول</p>
            </div>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (firebaseUser) {
                onSelectStorageMode("firebase");
              } else {
                setAuthActionBusy(true);
                try {
                  await onGoogleLogin();
                } finally {
                  setAuthActionBusy(false);
                }
              }
            }}
            disabled={!authReady || cloudSyncing || authActionBusy}
            id="storage-mode-firebase-btn"
            className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex items-center gap-2.5 ${
              storageMode === "firebase" && firebaseUser
                ? "bg-emerald-600/15 border-emerald-500 text-[var(--az-cream)] shadow-sm"
                : isLight
                  ? "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                  : "bg-[#140d0e] border-white/10 text-[var(--az-sand)] hover:border-white/25"
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                storageMode === "firebase" && firebaseUser
                  ? "bg-emerald-600 text-white"
                  : isLight
                    ? "bg-slate-200 text-slate-600"
                    : "bg-white/5 text-[#bba698]"
              }`}
            >
              {authActionBusy || cloudSyncing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black truncate">حساب غوغل</p>
              <p className="text-[11px] opacity-80 truncate">
                {firebaseUser ? "مزامنة سحابية" : "تسجيل دخول اختياري"}
              </p>
            </div>
          </button>
        </div>

        {/* Google Account Connection Controls */}
        {!firebaseUser ? (
          <div
            className={`rounded-xl border px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-[#0d0809]/70 border-white/10"
            }`}
          >
            <p className="text-xs text-[var(--az-sand)] leading-relaxed">
              تستخدم الموقع الآن بالوضع المحلي بالكامل. إذا رغبت بحفظ مفضلتك وتقدمك عبر الأجهزة، يمكنك تسجيل الدخول بحساب غوغل.
            </p>
            <button
              type="button"
              disabled={!authReady || authActionBusy}
              onClick={async () => {
                setAuthActionBusy(true);
                try {
                  await onGoogleLogin();
                } finally {
                  setAuthActionBusy(false);
                }
              }}
              id="google-signin-btn"
              className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer border transition-all disabled:opacity-60 ${
                isLight
                  ? "bg-white border-slate-300 text-slate-900 hover:bg-slate-100 shadow-sm"
                  : "bg-white text-zinc-900 border-white/20 hover:bg-zinc-100 shadow-sm"
              }`}
            >
              {authActionBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-2H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.2 7.3l3.2 2.3C7.2 7.6 9.4 6 12 6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 8.2 2 4.9 4.2 3.2 7.3z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 22c2.6 0 4.9-.9 6.5-2.4l-3-2.5c-.8.6-1.9 1-3.5 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5C4.9 19.7 8.2 22 12 22z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.6 12.2c0-.7-.1-1.2-.2-2H12v3.9h5.5c-.3 1.3-1 2.4-2 3.1l3 2.5c1.8-1.6 3.1-4.1 3.1-7.5z"
                  />
                </svg>
              )}
              <span>تسجيل الدخول عبر غوغل</span>
            </button>
          </div>
        ) : (
          <div
            className={`rounded-xl border px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-[#0d0809]/70 border-white/10"
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={firebaseUser.displayName || "Google"}
                  className="w-9 h-9 rounded-full object-cover border border-white/20 shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-emerald-400" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-black text-[var(--az-cream)] truncate">
                  {firebaseUser.displayName || "حساب غوغل متصل"}
                </p>
                {firebaseUser.email && (
                  <p className="text-[11px] text-[var(--az-sand)] truncate" dir="ltr">
                    {firebaseUser.email}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {storageMode === "firebase" ? (
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={onManualCloudSync}
                  id="google-sync-now-btn"
                  className="btn-brown px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? "animate-spin" : ""}`} />
                  <span>{cloudSyncing ? "جاري المزامنة..." : "مزامنة الآن"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => onSelectStorageMode("firebase")}
                  className="btn-crimson px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>تفعيل المزامنة السحابية</span>
                </button>
              )}

              <button
                type="button"
                disabled={authActionBusy || cloudSyncing}
                onClick={async () => {
                  setAuthActionBusy(true);
                  try {
                    await onGoogleLogout();
                  } finally {
                    setAuthActionBusy(false);
                  }
                }}
                id="google-logout-btn"
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border ${
                  isLight
                    ? "bg-white border-slate-300 text-red-600 hover:bg-red-50"
                    : "bg-red-950/30 border-red-500/30 text-red-300 hover:bg-red-950/50"
                }`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        )}

        {cloudSyncError && (
          <p className="text-xs font-bold text-red-400">{cloudSyncError}</p>
        )}
        {cloudSyncSuccess && !cloudSyncError && (
          <p className="text-xs font-bold text-emerald-400">{cloudSyncSuccess}</p>
        )}
      </section>

      {/* Compact, Tasteful Profile Card */}
      <section
        className={`surface-panel rounded-2xl overflow-hidden transition-all ${
          activeCardStyle === "glow"
            ? `${activeAccent.ringClass} ${activeAccent.glowShadow}`
            : activeCardStyle === "classic"
              ? `border-2 ${activeAccent.ringClass}`
              : ""
        }`}
      >
        {/* Subtle Accent Cover Strip (Modest height) */}
        <div
          className={`h-24 sm:h-28 bg-gradient-to-l ${activeAccent.bannerGradient} relative`}
        >
          <div className="absolute inset-0 bg-black/15" />
        </div>

        <div className="px-5 sm:px-6 pb-6">
          {/* Avatar & Edit Action Row */}
          <div className="flex items-end justify-between gap-4 -mt-10 sm:-mt-11 relative z-10">
            <div
              className={`w-20 h-20 sm:w-22 sm:h-22 rounded-full overflow-hidden border-4 shrink-0 shadow-lg ${
                isLight ? "border-white bg-zinc-100" : "border-[#120b0c] bg-[#120b0c]"
              }`}
            >
              {activeAvatarUrl && !avatarLoadError ? (
                <img
                  src={activeAvatarUrl}
                  alt={profile.displayName}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadError(true)}
                />
              ) : (
                <PresetAvatarSvg preset={activePreset} />
              )}
            </div>

            {!isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                id="profile-edit-toggle-btn"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>تخصيص البروفايل</span>
              </button>
            )}
          </div>

          {/* Profile Identity Info */}
          <div className="mt-4 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black text-[var(--az-cream)]">
                {isEditing ? draftName || "عضو Anime Zero" : profile.displayName}
              </h2>
              {(isEditing ? draftBadge : profile.titleBadge) && (
                <>
                  <span aria-hidden="true" className="text-[var(--az-sand)] opacity-40">
                    ·
                  </span>
                  <span className={`text-xs font-bold ${activeAccent.badgeText}`}>
                    {isEditing ? draftBadge : profile.titleBadge}
                  </span>
                </>
              )}
            </div>

            <p className="text-xs sm:text-sm text-[var(--az-sand)] leading-relaxed max-w-xl">
              {(isEditing ? draftBio : profile.bio) || "لم تتم إضافة نبذة شخصية بعد."}
            </p>
          </div>

          {/* Clean Hairline Stats Bar */}
          <div
            className={`mt-5 pt-4 border-t grid grid-cols-3 gap-3 text-center ${
              isLight ? "border-slate-200" : "border-white/10"
            }`}
          >
            <div className="py-1">
              <div className="flex items-center justify-center gap-1.5 text-xs text-[var(--az-sand)] mb-1">
                <Tv className={`w-3.5 h-3.5 ${activeAccent.badgeText}`} />
                <span>حلقات تمت مشاهدتها</span>
              </div>
              <p
                className="text-xl sm:text-2xl font-black text-[var(--az-cream)] tabular-nums"
                id="profile-watched-episodes-count"
              >
                {watchedEpisodes.length}
              </p>
            </div>

            <div
              className={`py-1 border-x ${
                isLight ? "border-slate-200" : "border-white/10"
              }`}
            >
              <div className="flex items-center justify-center gap-1.5 text-xs text-[var(--az-sand)] mb-1">
                <BookOpen className="w-3.5 h-3.5 text-red-400" />
                <span>أعمال مقروءة</span>
              </div>
              <p className="text-xl sm:text-2xl font-black text-[var(--az-cream)] tabular-nums">
                {readingHistoryCount}
              </p>
            </div>

            <div className="py-1">
              <div className="flex items-center justify-center gap-1.5 text-xs text-[var(--az-sand)] mb-1">
                <Bookmark className="w-3.5 h-3.5 text-purple-400" />
                <span>في قائمتي</span>
              </div>
              <p className="text-xl sm:text-2xl font-black text-[var(--az-cream)] tabular-nums">
                {savedListCount}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Customization Form (Shown when editing) */}
      {isEditing && (
        <form
          onSubmit={handleSave}
          className="surface-panel rounded-2xl p-5 sm:p-6 space-y-5"
          id="profile-customize-form"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-red-400" />
              <h3 className="text-sm font-black text-[var(--az-cream)]">
                تخصيص البروفايل والتصميم
              </h3>
            </div>
            <button
              type="button"
              onClick={handleCancelEdit}
              className="p-1.5 rounded-lg text-[var(--az-sand)] hover:text-[var(--az-cream)] cursor-pointer"
              aria-label="إغلاق التعديل"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--az-cream)] block">
                الاسم الشخصي
              </label>
              <input
                type="text"
                maxLength={40}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="اكتب اسمك..."
                className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none border ${
                  isLight
                    ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                    : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                }`}
                id="profile-name-input"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--az-cream)] block">
                اللقب (اختياري)
              </label>
              <input
                type="text"
                maxLength={32}
                value={draftBadge}
                onChange={(e) => setDraftBadge(e.target.value)}
                placeholder="مثال: متابع أنمي"
                className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none border ${
                  isLight
                    ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                    : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
                }`}
                id="profile-badge-input"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[var(--az-cream)] block">
              نبذة قصيرة
            </label>
            <textarea
              maxLength={160}
              rows={2}
              value={draftBio}
              onChange={(e) => setDraftBio(e.target.value)}
              placeholder="اكتب نبذة بسيطة عنك..."
              className={`w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none border resize-none ${
                isLight
                  ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                  : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
              }`}
              id="profile-bio-input"
            />
          </div>

          {/* Avatar Picker: Presets + Upload + URL */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[var(--az-cream)]">
                الصورة الشخصية
              </label>

              <label className="btn-brown px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-red-400" />
                <span>رفع صورة من الجهاز</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
            </div>

            {uploadError && (
              <p className="text-xs font-bold text-red-400">{uploadError}</p>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {AVATAR_PRESETS.map((preset) => {
                const selected = !draftAvatarUrl && draftPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDraftAvatarUrl("");
                      setDraftPresetId(preset.id);
                      setAvatarLoadError(false);
                    }}
                    title={preset.label}
                    className={`w-11 h-11 rounded-full overflow-hidden border-2 cursor-pointer transition-transform ${
                      selected
                        ? "border-red-500 scale-110"
                        : "border-white/15 opacity-80 hover:opacity-100"
                    }`}
                  >
                    <PresetAvatarSvg preset={preset} />
                  </button>
                );
              })}
            </div>

            <input
              type="url"
              value={draftAvatarUrl.startsWith("data:") ? "" : draftAvatarUrl}
              onChange={(e) => {
                setDraftAvatarUrl(e.target.value);
                setDraftPresetId("custom");
                setAvatarLoadError(false);
              }}
              placeholder="أو الصق رابط صورة خارجي (https://...)"
              dir="ltr"
              className={`w-full rounded-xl px-3.5 py-2 text-xs outline-none border ${
                isLight
                  ? "bg-white border-slate-300 text-slate-900 focus:border-red-500"
                  : "bg-[#0c0809] border-white/15 text-[#f7f1eb] focus:border-red-500"
              }`}
            />
          </div>

          {/* Tasteful Design Controls: Accent Color + Frame Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-2">
              <label className="text-xs font-bold text-[var(--az-cream)] block">
                لون تصميم البطاقة
              </label>
              <div className="flex items-center gap-2.5">
                {ACCENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraftAccent(opt.id)}
                    title={opt.label}
                    className={`w-8 h-8 rounded-full ${opt.swatch} cursor-pointer flex items-center justify-center transition-transform ${
                      draftAccent === opt.id
                        ? "ring-2 ring-white ring-offset-2 ring-offset-[#120b0c] scale-110"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  >
                    {draftAccent === opt.id && (
                      <Check className="w-4 h-4 text-white stroke-[3]" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[var(--az-cream)] block">
                نمط الإطار
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {CARD_STYLE_OPTIONS.map((styleOpt) => (
                  <button
                    key={styleOpt.id}
                    type="button"
                    onClick={() => setDraftCardStyle(styleOpt.id)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                      draftCardStyle === styleOpt.id
                        ? "bg-red-600 text-white border-red-500"
                        : isLight
                          ? "bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200"
                          : "bg-[#17100e] text-[#bba698] border-white/10 hover:text-white"
                    }`}
                  >
                    {styleOpt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              id="profile-save-btn"
            >
              <Check className="w-4 h-4" />
              <span>حفظ التعديلات</span>
            </button>
            <button
              type="button"
              onClick={handleCancelEdit}
              className="btn-brown px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {/* Recent Watched Episodes Log */}
      <section className="surface-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tv className={`w-4 h-4 ${activeAccent.badgeText}`} />
            <h3 className="text-sm font-black text-[var(--az-cream)]">
              سجل الحلقات المشاهدة ({watchedEpisodes.length})
            </h3>
          </div>

          {watchedEpisodes.length > 0 && (
            <button
              type="button"
              onClick={onClearWatchedEpisodes}
              className="text-xs font-bold text-[var(--az-sand)] hover:text-red-400 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تصفير العداد</span>
            </button>
          )}
        </div>

        {watchedEpisodes.length === 0 ? (
          <p className="text-xs text-[var(--az-sand)] py-4 text-center">
            لم تشاهد أي حلقة بعد. عند تشغيل أي حلقة أنمي سيُحتسب عدد الحلقات تلقائياً هنا.
          </p>
        ) : (
          <div className="divide-y divide-white/10">
            {watchedEpisodes.slice(0, 8).map((ep) => (
              <div
                key={ep.key}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p
                    className="text-xs sm:text-sm font-bold text-[var(--az-cream)] truncate"
                    dir="auto"
                  >
                    {ep.animeTitle}
                  </p>
                  <p className="text-[11px] text-[var(--az-sand)] tabular-nums">
                    الحلقة {ep.episodeNumber}
                  </p>
                </div>

                {onOpenEpisode && ep.animeUrl && ep.episodeUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenEpisode(
                        ep.animeUrl,
                        ep.episodeUrl,
                        ep.episodeNumber,
                        ep.animeTitle
                      )
                    }
                    className="btn-brown px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Play className="w-3 h-3 text-red-400" />
                    <span>تشغيل</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
