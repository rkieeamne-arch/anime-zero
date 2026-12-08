import { useState } from "react";
import {
  ArrowRight,
  Settings,
  Tv,
  BookOpen,
  Globe,
  Film,
  AlertTriangle,
  RotateCcw,
  Sun,
  Moon,
  Sparkles,
  Zap,
  Check,
  X,
} from "lucide-react";
import {
  DEFAULT_SITE_PREFERENCES,
  SitePreferences,
  SiteThemeMode,
} from "../utils/sitePreferences";

interface SiteSettingsViewProps {
  preferences: SitePreferences;
  onUpdatePreferences: (patch: Partial<SitePreferences>) => void;
  onResetPreferences: () => void;
  onBack: () => void;
}

type SectionKey = "showAnime" | "showManhwa" | "showForeignManhwa" | "showMovies";

interface PendingSectionConfirm {
  key: SectionKey;
  title: string;
  message: string;
}

export default function SiteSettingsView({
  preferences,
  onUpdatePreferences,
  onResetPreferences,
  onBack,
}: SiteSettingsViewProps) {
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingSectionConfirm | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setFeedbackMessage(msg);
    window.setTimeout(() => {
      setFeedbackMessage((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const sectionControls: {
    key: SectionKey;
    label: string;
    description: string;
    activeLabel: string;
    hiddenLabel: string;
    warningTitle: string;
    warningBody: string;
    icon: typeof Tv;
    iconAccent: string;
  }[] = [
    {
      key: "showAnime",
      label: "إظهار أو إخفاء الأنمي من الموقع",
      description:
        "عند الإغلاق تختفي أعمال الأنمي وأزراره من الرئيسية والبحث والقائمة السفلية، ويمكنك إرجاعها في أي وقت.",
      activeLabel: "ظاهر في الموقع",
      hiddenLabel: "مخفي مؤقتاً",
      warningTitle: "تنبيه: إخفاء الأنمي من الموقع",
      warningBody:
        "سيتم إخفاء قسم الأنمي وبطاقاته وأزراره من الصفحة الرئيسية والبحث والإشعارات والقائمة. يمكنك إعادة فتحه واسترجاع كل شيء في أي وقت من الإعدادات.",
      icon: Tv,
      iconAccent: "text-purple-400",
    },
    {
      key: "showManhwa",
      label: "إظهار أو إخفاء المانهوا من الموقع",
      description:
        "عند الإغلاق تختفي أعمال المانهوا والمكتبة وأزرارها من الموقع بالكامل، ويمكنك استعادتها في أي وقت.",
      activeLabel: "ظاهر في الموقع",
      hiddenLabel: "مخفي مؤقتاً",
      warningTitle: "تنبيه: إخفاء المانهوا من الموقع",
      warningBody:
        "سيتم إخفاء قسم المانهوا والمكتبة والفصول الجديدة وأزرارها من الصفحة الرئيسية والبحث والقائمة. يمكنك إعادة تفعيله واسترجاع الأعمال في أي وقت.",
      icon: BookOpen,
      iconAccent: "text-red-400",
    },
    {
      key: "showForeignManhwa",
      label: "حذف المانهوا الأجنبية من الظهور",
      description:
        "إغلاق هذا الخيار يحذف أعمال المانهوا الأجنبية وزرها من الظهور في القائمة السفلية ونتائج البحث.",
      activeLabel: "مفعّل (تظهر)",
      hiddenLabel: "محذوفة من الظهور",
      warningTitle: "تنبيه: حذف المانهوا الأجنبية من الظهور",
      warningBody:
        "سيتم إخفاء قسم «أعمال أجنبية» ونتائج المصادر الأجنبية من الظهور في الموقع. يمكنك إلغاء الحذف وإعادتها متى شئت من هذا الزر.",
      icon: Globe,
      iconAccent: "text-sky-400",
    },
    {
      key: "showMovies",
      label: "قسم الأفلام (حذف / إخفاء الأفلام)",
      description:
        "هذا القسم مغلق افتراضياً لإبقاء الموقع خفيفاً للأنمي والمانهوا، ويمكنك فتحه أو إغلاقه متى أردت.",
      activeLabel: "مفتوح (ظاهر)",
      hiddenLabel: "مغلق (محذوف)",
      warningTitle: "تنبيه: حذف وإغلاق قسم الأفلام",
      warningBody:
        "سيتم إغلاق قسم الأفلام وإخفاء زره من القائمة السفلية. يمكنك إعادة فتحه في أي وقت إذا رغبت.",
      icon: Film,
      iconAccent: "text-amber-400",
    },
  ];

  const handleToggleSection = (ctrl: (typeof sectionControls)[number]) => {
    const currentlyVisible = preferences[ctrl.key];
    if (currentlyVisible) {
      // Turning OFF -> show clear warning confirmation before hiding/deleting
      setPendingConfirm({
        key: ctrl.key,
        title: ctrl.warningTitle,
        message: ctrl.warningBody,
      });
    } else {
      // Turning ON -> restore immediately
      onUpdatePreferences({ [ctrl.key]: true });
      showToast(`تم إرجاع وتفعيل "${ctrl.label}" بنجاح.`);
    }
  };

  const confirmHideSection = () => {
    if (!pendingConfirm) return;
    onUpdatePreferences({ [pendingConfirm.key]: false });
    showToast("تم تطبيق الإخفاء، ويمكنك إرجاع القسم من هنا في أي وقت.");
    setPendingConfirm(null);
  };

  const themeOptions: {
    id: SiteThemeMode;
    label: string;
    desc: string;
    icon: typeof Sparkles;
    previewBg: string;
    previewCard: string;
    previewAccent: string;
  }[] = [
    {
      id: "default",
      label: "الوضع الافتراضي",
      desc: "التصميم الحالي للموقع (الأسود والعنّابي مع الأحمر والبنفسجي)",
      icon: Sparkles,
      previewBg: "bg-[#070507]",
      previewCard: "bg-[#17100e] border-[#a86c48]/40",
      previewAccent: "bg-red-600",
    },
    {
      id: "dark",
      label: "الوضع الداكن",
      desc: "داكن ليلي عميق بتباين مريح وعصري بدون إضاءات دافئة",
      icon: Moon,
      previewBg: "bg-[#040508]",
      previewCard: "bg-[#0f121a] border-slate-700/60",
      previewAccent: "bg-purple-500",
    },
    {
      id: "light",
      label: "الوضع الصباحي",
      desc: "مظهر نهاري فاتح وواضح للقراءة والتصفح في الإضاءة الساطعة",
      icon: Sun,
      previewBg: "bg-[#f3f4f6]",
      previewCard: "bg-white border-slate-300",
      previewAccent: "bg-red-600",
    },
  ];

  const hasCustomVisibility =
    preferences.showAnime !== DEFAULT_SITE_PREFERENCES.showAnime ||
    preferences.showManhwa !== DEFAULT_SITE_PREFERENCES.showManhwa ||
    preferences.showForeignManhwa !== DEFAULT_SITE_PREFERENCES.showForeignManhwa ||
    preferences.showMovies !== DEFAULT_SITE_PREFERENCES.showMovies;

  const isLight = preferences.themeMode === "light";

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-24" dir="rtl" id="settings-tab-view">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0">
            <Settings className="w-4 h-4 text-sky-400" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-[var(--az-cream)]">
              إعدادات الموقع
            </h1>
            <p className="text-xs text-[var(--az-sand)]">
              التحكم في الأقسام الظاهرة، المظهر، والأداء
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="btn-brown px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          id="settings-back-btn"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة</span>
        </button>
      </div>

      {feedbackMessage && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-400 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* SECTION 1: Content & Buttons Visibility */}
      <section className="surface-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-black text-[var(--az-cream)]">
              أزرار إظهار وإخفاء أقسام الموقع
            </h2>
            <p className="text-xs text-[var(--az-sand)] mt-0.5">
              تحكم فيما يظهر من الأنمي والمانهوا والأعمال الأجنبية والأفلام داخل الموقع
            </p>
          </div>

          {hasCustomVisibility && (
            <button
              type="button"
              onClick={() => {
                onUpdatePreferences({
                  showAnime: DEFAULT_SITE_PREFERENCES.showAnime,
                  showManhwa: DEFAULT_SITE_PREFERENCES.showManhwa,
                  showForeignManhwa: DEFAULT_SITE_PREFERENCES.showForeignManhwa,
                  showMovies: DEFAULT_SITE_PREFERENCES.showMovies,
                });
                showToast("تمت استعادة الإعدادات الافتراضية للأقسام.");
              }}
              className="btn-brown px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              id="settings-restore-sections-btn"
            >
              <RotateCcw className="w-3.5 h-3.5 text-red-400" />
              <span>استعادة الافتراضي</span>
            </button>
          )}
        </div>

        {/* Always-visible Alert Banner */}
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 text-xs leading-relaxed ${
            isLight
              ? "bg-amber-50 border-amber-300 text-amber-900"
              : "bg-amber-500/10 border-amber-500/30 text-amber-200"
          }`}
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            تنبيه: إغلاق أي زر أدناه يخفي أعماله وأزراره من الصفحات والقوائم فوراً، ويمكنك دائماً فتح الزر من جديد لاسترجاعها.
          </span>
        </div>

        {/* 4 Toggle Rows in exact requested order */}
        <div className="divide-y divide-white/10">
          {sectionControls.map((ctrl) => {
            const Icon = ctrl.icon;
            const isActive = preferences[ctrl.key];
            return (
              <div
                key={ctrl.key}
                className="py-4 first:pt-2 last:pb-1 flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                      isLight
                        ? "bg-slate-100 border-slate-200"
                        : "bg-white/5 border-white/10"
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${ctrl.iconAccent}`} />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-extrabold text-[var(--az-cream)]">
                        {ctrl.label}
                      </span>
                      <span aria-hidden="true" className="text-[var(--az-sand)] opacity-40">
                        ·
                      </span>
                      <span
                        className={`text-[11px] font-bold ${
                          isActive ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {isActive ? ctrl.activeLabel : ctrl.hiddenLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--az-sand)] leading-relaxed">
                      {ctrl.description}
                    </p>
                  </div>
                </div>

                {/* Accessible Open/Close Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  aria-label={ctrl.label}
                  id={`toggle-${ctrl.key}`}
                  onClick={() => handleToggleSection(ctrl)}
                  className={`relative w-14 h-8 rounded-full p-1 transition-colors shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                    isActive
                      ? "bg-emerald-600"
                      : isLight
                        ? "bg-slate-300"
                        : "bg-zinc-700"
                  }`}
                >
                  <span
                    className={`block w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 ${
                      isActive ? "translate-x-0" : "-translate-x-6"
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: Theme Mode Selector */}
      <section className="surface-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm sm:text-base font-black text-[var(--az-cream)]">
            مظهر الموقع
          </h2>
          <p className="text-xs text-[var(--az-sand)] mt-0.5">
            اختر بين الوضع الافتراضي الحالي، الوضع الداكن الليلي، أو الوضع الصباحي
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const selected = preferences.themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                id={`theme-option-${opt.id}`}
                onClick={() => {
                  onUpdatePreferences({ themeMode: opt.id });
                  showToast(`تم تفعيل ${opt.label}`);
                }}
                className={`rounded-2xl p-3.5 text-right border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  selected
                    ? "border-red-500 ring-1 ring-red-500/60"
                    : isLight
                      ? "border-slate-200 hover:border-slate-400 bg-slate-50"
                      : "border-white/10 hover:border-white/25 bg-white/[0.02]"
                }`}
              >
                {/* Mini Theme Swatch Preview */}
                <div
                  className={`w-full h-12 rounded-xl ${opt.previewBg} border border-white/10 p-2 flex items-center justify-between`}
                >
                  <div className={`w-2/3 h-full rounded-lg border ${opt.previewCard}`} />
                  <span className={`w-3.5 h-3.5 rounded-full ${opt.previewAccent}`} />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-black text-[var(--az-cream)] inline-flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5 text-red-400" />
                      <span>{opt.label}</span>
                    </span>
                    {selected && <Check className="w-4 h-4 text-red-500 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-[var(--az-sand)] leading-snug">
                    {opt.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: Performance Mode */}
      <section className="surface-panel rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                preferences.performanceMode
                  ? "bg-emerald-500/15 border-emerald-500/40"
                  : isLight
                    ? "bg-slate-100 border-slate-200"
                    : "bg-white/5 border-white/10"
              }`}
            >
              <Zap
                className={`w-5 h-5 ${
                  preferences.performanceMode ? "text-emerald-400" : "text-amber-400"
                }`}
              />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-[var(--az-cream)]">
                  وضع الأداء العالي
                </h2>
                <span aria-hidden="true" className="text-[var(--az-sand)] opacity-40">
                  ·
                </span>
                <span
                  className={`text-xs font-bold ${
                    preferences.performanceMode ? "text-emerald-400" : "text-[var(--az-sand)]"
                  }`}
                >
                  {preferences.performanceMode ? "مفعّل (أقصى سرعة)" : "متوقف"}
                </span>
              </div>
              <p className="text-xs text-[var(--az-sand)] leading-relaxed">
                يغلق جميع التأثيرات البصرية، الخلفيات المتحركة، الإضاءات الضبابية، وحركات التفاعل الثقيلة لتسريع التصفح وتوفير البطارية مع الإبقاء على التشغيل والقراءة والبحث بكامل كفاءتها.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={preferences.performanceMode}
            aria-label="تفعيل وضع الأداء العالي"
            id="toggle-performance-mode"
            onClick={() => {
              const next = !preferences.performanceMode;
              onUpdatePreferences({ performanceMode: next });
              showToast(
                next
                  ? "تم تفعيل وضع الأداء وإيقاف جميع المؤثرات."
                  : "تم إيقاف وضع الأداء وإعادة التأثيرات البصرية."
              );
            }}
            className={`relative w-14 h-8 rounded-full p-1 transition-colors shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              preferences.performanceMode
                ? "bg-emerald-600"
                : isLight
                  ? "bg-slate-300"
                  : "bg-zinc-700"
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 ${
                preferences.performanceMode ? "translate-x-0" : "-translate-x-6"
              }`}
            />
          </button>
        </div>

        {preferences.performanceMode && (
          <div className="mt-4 pt-3 border-t border-white/10 flex justify-end">
            <button
              type="button"
              onClick={() => {
                onResetPreferences();
                showToast("تمت استعادة كامل إعدادات الموقع الافتراضية.");
              }}
              className="text-xs font-bold text-red-400 hover:text-red-300 cursor-pointer"
            >
              استعادة كافة الإعدادات الافتراضية
            </button>
          </div>
        )}
      </section>

      {/* Warning Confirmation Modal when Hiding / Removing a Section */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPendingConfirm(null)}
          dir="rtl"
          id="settings-hide-warning-modal"
        >
          <div
            className="surface-panel rounded-2xl max-w-md w-full p-6 text-center space-y-4 border border-amber-500/40"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="p-1 text-[var(--az-sand)] hover:text-[var(--az-cream)] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-black text-[var(--az-cream)]">
                {pendingConfirm.title}
              </h3>
              <p className="text-xs sm:text-sm text-[var(--az-sand)] leading-relaxed">
                {pendingConfirm.message}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="btn-brown py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                id="settings-warning-cancel-btn"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmHideSection}
                className="btn-crimson py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                id="settings-warning-confirm-btn"
              >
                تأكيد الإخفاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
