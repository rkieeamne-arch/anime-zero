import { useMemo, useState } from "react";
import {
  ArrowRight,
  Code2,
  Copy,
  Check,
  Play,
  Layers,
  Palette,
  Shield,
  BookOpen,
  MessageSquare,
  Sparkles,
  Loader2,
  KeyRound,
  Link2,
} from "lucide-react";
import { SiteThemeMode } from "../utils/sitePreferences";

interface ApiPortalViewProps {
  themeMode: SiteThemeMode;
  onBack: () => void;
}

type CategoryId = "all" | "design" | "auth" | "content" | "community";

interface ApiEndpointDoc {
  id: string;
  category: Exclude<CategoryId, "all">;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  testPath?: string;
  title: string;
  description: string;
  authRequired: "عام" | "تسجيل دخول غوغل" | "إدارة فقط";
  note?: string;
}

const ENDPOINTS: ApiEndpointDoc[] = [
  // Bootstrap & Core
  {
    id: "root-index",
    category: "design",
    method: "GET",
    path: "/api/v1",
    testPath: "/api/v1",
    title: "دليل واجهة API الشامل",
    description:
      "يرجع خريطة جميع المسارات المتاحة مع روابط مباشرة لنقطة البداية وملف التنسيقات.",
    authRequired: "عام",
  },
  {
    id: "bootstrap",
    category: "design",
    method: "GET",
    path: "/api/v1/bootstrap",
    testPath: "/api/v1/bootstrap?include=none",
    title: "حزمة التشغيل الكاملة (Bootstrap)",
    description:
      "طلب واحد يجمع نظام التصميم + مخطط الواجهة + إعدادات الدخول + الإعلانات + الأخبار + الأعمال المخفية + أحدث محتوى الرئيسية.",
    authRequired: "عام",
    note: "يمكن تمرير ?include=none لجلب التصميم والواجهة والإعدادات بدون انتظار جلب المحتوى، أو ?include=feed لجلب كل شيء معاً.",
  },
  {
    id: "design-json",
    category: "design",
    method: "GET",
    path: "/api/v1/design",
    testPath: "/api/v1/design",
    title: "نظام التصميم والألوان والخطوط (JSON)",
    description:
      "يرسل الثيمات الثلاثة (default, dark, light)، الألوان، الخطوط، زوايا البطاقات، الأزرار، والأفاتار الافتراضية.",
    authRequired: "عام",
  },
  {
    id: "design-css",
    category: "design",
    method: "GET",
    path: "/api/v1/design/css",
    testPath: "/api/v1/design/css",
    title: "ملف الأنماط الجاهز للربط (CSS)",
    description:
      "ملف CSS مستقل يمكن ربطه مباشرة داخل موقعك عبر وسم <link> ليطبّق نفس ألوان وخلفيات وأزرار Anime Zero.",
    authRequired: "عام",
  },
  {
    id: "ui-blueprint",
    category: "design",
    method: "GET",
    path: "/api/v1/ui",
    testPath: "/api/v1/ui",
    title: "مخطط الواجهة والصفحات (UI Blueprint)",
    description:
      "يرسل هيكل التنقل، القائمة السفلية، القائمة العائمة، أقسام الرئيسية، صفحات التفاصيل، القارئ، المشغل، والتصنيفات.",
    authRequired: "عام",
  },

  // Auth & User Sync
  {
    id: "auth-popup",
    category: "auth",
    method: "GET",
    path: "/auth/popup?origin=https://your-site.com",
    testPath: "/auth/popup",
    title: "بوابة تسجيل الدخول عبر غوغل لموقعك",
    description:
      "صفحة تسجيل دخول مستضافة تفتحها كنافذة منبثقة من موقعك وترجع رمز الجلسة (idToken و refreshToken) عبر postMessage.",
    authRequired: "عام",
    note: "أضف اسم نطاق موقعك في معامل ?origin= وسيرسل الرمز بأمان إلى نافذة موقعك فقط.",
  },
  {
    id: "auth-config",
    category: "auth",
    method: "GET",
    path: "/api/v1/auth/config",
    testPath: "/api/v1/auth/config",
    title: "إعدادات الدخول السحابي",
    description:
      "يرسل روابط بوابة الدخول وبريد الإدارة المعتمد ونوع المصادقة المتاحة.",
    authRequired: "عام",
  },
  {
    id: "auth-verify",
    category: "auth",
    method: "POST",
    path: "/api/v1/auth/verify",
    title: "التحقق من الجلسة ومعلومات المستخدم",
    description:
      "يتحقق من صلاحية Bearer idToken ويرجع بيانات الحساب وصلاحية الإدارة (isAdmin).",
    authRequired: "تسجيل دخول غوغل",
  },
  {
    id: "auth-refresh",
    category: "auth",
    method: "POST",
    path: "/api/v1/auth/refresh",
    title: "تجديد رمز الجلسة (Refresh Token)",
    description:
      "يستبدل refreshToken برمز idToken جديد دون مطالبة المستخدم بإعادة تسجيل الدخول.",
    authRequired: "عام",
  },
  {
    id: "me-bundle",
    category: "auth",
    method: "GET",
    path: "/api/v1/me/bundle",
    title: "حزمة حساب المستخدم السحابية",
    description:
      "يجلب البروفايل + تفضيلات الموقع + قائمة القراءة + سجل القراءة + سجل الحلقات المشاهدة دفعة واحدة.",
    authRequired: "تسجيل دخول غوغل",
  },
  {
    id: "me-profile",
    category: "auth",
    method: "PUT",
    path: "/api/v1/me/profile",
    title: "تحديث البروفايل السحابي",
    description: "حفظ الاسم، الوصف، وصورة الأفاتار في حساب المستخدم.",
    authRequired: "تسجيل دخول غوغل",
  },
  {
    id: "me-preferences",
    category: "auth",
    method: "PUT",
    path: "/api/v1/me/preferences",
    title: "حفظ تفضيلات الواجهة",
    description: "حفظ الثيم، وضع الأداء، وإظهار أو إخفاء الأقسام.",
    authRequired: "تسجيل دخول غوغل",
  },
  {
    id: "me-reading-list",
    category: "auth",
    method: "PUT",
    path: "/api/v1/me/reading-list",
    title: "إدارة قائمة القراءة والمفضلة",
    description: "إضافة أو تحديث حالة عمل في قائمة المستخدم (مع DELETE للحذف).",
    authRequired: "تسجيل دخول غوغل",
  },
  {
    id: "me-history",
    category: "auth",
    method: "PUT",
    path: "/api/v1/me/history",
    title: "مزامنة سجل القراءة والمشاهدة",
    description: "حفظ أو مسح سجل آخر فصل مقروء أو حلقة مشاهدة.",
    authRequired: "تسجيل دخول غوغل",
  },

  // Content
  {
    id: "feed",
    category: "content",
    method: "GET",
    path: "/api/v1/feed",
    testPath: "/api/v1/feed",
    title: "خلاصة الرئيسية الكاملة (Live Feed)",
    description:
      "يجلب المانهوا العربية، الفصول الجديدة، الأنمي المحدث، أحدث الحلقات، والمانهوا الأجنبية مع تطبيق قائمة الأعمال المخفية تلقائياً.",
    authRequired: "عام",
  },
  {
    id: "manhwa-list",
    category: "content",
    method: "GET",
    path: "/api/v1/manhwa/list?page=1&category=arabic",
    testPath: "/api/v1/manhwa/list?page=1&category=arabic",
    title: "قائمة المانهوا (عربية أو أجنبية)",
    description:
      "يجلب الأعمال مع الأغلفة المعالجة بروابط مطلقة جاهزة للعرض في موقعك. القيم المتاحة: arabic أو foreign.",
    authRequired: "عام",
  },
  {
    id: "manhwa-search",
    category: "content",
    method: "GET",
    path: "/api/v1/manhwa/search?q=solo&category=all",
    title: "البحث في المانهوا",
    description: "بحث مباشر في المصادر العربية والأجنبية أو كليهما.",
    authRequired: "عام",
  },
  {
    id: "manhwa-details",
    category: "content",
    method: "GET",
    path: "/api/v1/manhwa/details?url=...",
    title: "تفاصيل عمل المانهوا والفصول",
    description: "يرجع القصة، التصنيفات، الحالة، الغلاف، وقائمة الفصول الكاملة.",
    authRequired: "عام",
  },
  {
    id: "manhwa-chapter",
    category: "content",
    method: "GET",
    path: "/api/v1/manhwa/chapter?url=...",
    title: "صور صفحات الفصل",
    description:
      "يرجع مصفوفة صور الفصل جاهزة للعرض عبر وكيل الصور الآمن على هذا الخادم.",
    authRequired: "عام",
  },
  {
    id: "anime-home",
    category: "content",
    method: "GET",
    path: "/api/v1/anime/home",
    title: "الرئيسية والحلقات للأنمي",
    description: "يجلب قائمة الأنمي وآخر الحلقات المضافة.",
    authRequired: "عام",
  },
  {
    id: "anime-list",
    category: "content",
    method: "GET",
    path: "/api/v1/anime/list?page=1",
    title: "دليل الأنمي بالصفحات",
    description: "تصفح مكتبة الأنمي الكاملة صفحة بصفحة.",
    authRequired: "عام",
  },
  {
    id: "anime-search",
    category: "content",
    method: "GET",
    path: "/api/v1/anime/search?q=naruto",
    title: "البحث في الأنمي",
    description: "بحث مباشر عن أعمال الأنمي بالاسم.",
    authRequired: "عام",
  },
  {
    id: "anime-details",
    category: "content",
    method: "GET",
    path: "/api/v1/anime/details?url=...",
    title: "تفاصيل الأنمي والحلقات",
    description: "يجلب البوستر، القصة، التصنيفات، وقائمة الحلقات الكاملة.",
    authRequired: "عام",
  },
  {
    id: "anime-servers",
    category: "content",
    method: "GET",
    path: "/api/v1/anime/episode/servers?url=...",
    title: "سيرفرات مشاهدة الحلقة",
    description: "يرجع جميع سيرفرات الفيديو والجودات المتاحة للحلقة مع روابط البث.",
    authRequired: "عام",
  },
  {
    id: "movies-list",
    category: "content",
    method: "GET",
    path: "/api/v1/movies/list?category=anime-movies&page=1",
    title: "قائمة وتفاصيل وبحث الأفلام",
    description:
      "متوفر عبر /movies/categories و /movies/list و /movies/details و /movies/search.",
    authRequired: "عام",
  },

  // Community & Admin
  {
    id: "announcements",
    category: "community",
    method: "GET",
    path: "/api/v1/announcements",
    testPath: "/api/v1/announcements",
    title: "الإعلانات والتنبيهات المنشورة",
    description:
      "يرجع الإعلانات النشطة بنوعيها: العادية (banner) والمنبثقة مرة واحدة (popup).",
    authRequired: "عام",
  },
  {
    id: "news",
    category: "community",
    method: "GET",
    path: "/api/v1/notifications/news",
    testPath: "/api/v1/notifications/news",
    title: "أخبار وتحديثات الموقع",
    description: "قائمة أخبار المنصة والتحديثات الدورية.",
    authRequired: "عام",
  },
  {
    id: "hidden-works",
    category: "community",
    method: "GET",
    path: "/api/v1/hidden-works",
    testPath: "/api/v1/hidden-works",
    title: "قائمة الأعمال المخفية إدارياً",
    description: "الأعمال التي تم إخفاؤها من الظهور عبر لوحة الإدارة.",
    authRequired: "عام",
  },
  {
    id: "comments-get",
    category: "community",
    method: "GET",
    path: "/api/v1/comments?workKey=manhua:example",
    testPath: "/api/v1/comments?workKey=manhua:test",
    title: "تعليقات العمل (الأعمال فقط)",
    description:
      "جلب التعليقات على مستوى العمل فقط (manhua:... أو anime:...). يرفض تعليقات الفصول والحلقات.",
    authRequired: "عام",
  },
  {
    id: "comments-post",
    category: "community",
    method: "POST",
    path: "/api/v1/comments",
    title: "إضافة تعليق جديد (أو DELETE للحذف)",
    description:
      "حصري لحسابات غوغل المسجلة. يقبل workKey للعمل فقط مع نص التعليق.",
    authRequired: "تسجيل دخول غوغل",
  },
  {
    id: "admin-routes",
    category: "community",
    method: "POST",
    path: "/api/v1/admin/announcements",
    title: "إدارة الإعلانات والأعمال المخفية",
    description:
      "نشر/حذف الإعلانات أو إخفاء/إظهار الأعمال عبر /api/v1/admin/hidden-works لحساب الإدارة فقط.",
    authRequired: "إدارة فقط",
  },
];

const METHOD_BADGE: Record<ApiEndpointDoc["method"], string> = {
  GET: "bg-emerald-500/15 text-emerald-300 border-emerald-400/35",
  POST: "bg-sky-500/15 text-sky-300 border-sky-400/35",
  PUT: "bg-amber-500/15 text-amber-300 border-amber-400/35",
  DELETE: "bg-red-500/15 text-red-300 border-red-400/35",
};

export default function ApiPortalView({
  themeMode,
  onBack,
}: ApiPortalViewProps) {
  const isLight = themeMode === "light";
  const [activeCategory, setActiveCategory] = useState<CategoryId>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    id: string;
    url: string;
    status: number;
    durationMs: number;
    contentType: string;
    body: string;
  } | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const apiBase = `${origin}/api/v1`;

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2000);
    } catch {
      // Clipboard might be restricted; ignore silently
    }
  };

  const handleTestEndpoint = async (endpoint: ApiEndpointDoc) => {
    if (!endpoint.testPath) return;
    const targetUrl = `${origin}${endpoint.testPath}`;
    setTestingId(endpoint.id);
    const started = performance.now();
    try {
      const response = await fetch(targetUrl);
      const durationMs = Math.round(performance.now() - started);
      const contentType = response.headers.get("content-type") || "text/plain";
      const rawText = await response.text();
      let formatted = rawText;
      if (contentType.includes("application/json")) {
        try {
          formatted = JSON.stringify(JSON.parse(rawText), null, 2);
        } catch {
          formatted = rawText;
        }
      }
      if (formatted.length > 6000) {
        formatted = `${formatted.slice(0, 6000)}\n\n... (تم اختصار المعاينة لسهولة العرض — الإجمالي ${formatted.length} حرف)`;
      }
      setTestResult({
        id: endpoint.id,
        url: targetUrl,
        status: response.status,
        durationMs,
        contentType,
        body: formatted,
      });
    } catch (err) {
      setTestResult({
        id: endpoint.id,
        url: targetUrl,
        status: 0,
        durationMs: Math.round(performance.now() - started),
        contentType: "error",
        body: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingId(null);
    }
  };

  const filteredEndpoints = useMemo(() => {
    if (activeCategory === "all") return ENDPOINTS;
    return ENDPOINTS.filter((ep) => ep.category === activeCategory);
  }, [activeCategory]);

  const integrationSnippet = useMemo(
    () => `<!-- 1) ربط تنسيقات وثيمات Anime Zero مباشرة في موقعك -->
<link rel="stylesheet" href="${apiBase}/design/css" />

<script type="module">
  const API = "${apiBase}";

  // 2) جلب كل شيء في طلب واحد (التصميم + الواجهة + الإعلانات + الرئيسية)
  const res = await fetch(\`\${API}/bootstrap\`);
  const app = await res.json();
  console.log("Design:", app.design, "UI:", app.ui, "Feed:", app.feed);

  // 3) تسجيل الدخول عبر غوغل من موقعك الخارجي واستقبال التوكن
  function openGoogleLogin(onSuccess) {
    const bridge = "${origin}/auth/popup?origin=" + encodeURIComponent(window.location.origin);
    const popup = window.open(bridge, "az_auth", "width=480,height=640");
    function onMsg(event) {
      if (event.origin !== "${origin}") return;
      if (event.data?.type === "ANIME_ZERO_AUTH_RESULT" && event.data.ok) {
        window.removeEventListener("message", onMsg);
        localStorage.setItem("az_id_token", event.data.idToken);
        localStorage.setItem("az_refresh_token", event.data.refreshToken);
        onSuccess(event.data);
      }
    }
    window.addEventListener("message", onMsg);
    return popup;
  }

  // 4) جلب حزمة المستخدم أو نشر تعليق بعد تسجيل الدخول
  async function fetchMyCloudBundle() {
    const token = localStorage.getItem("az_id_token");
    const r = await fetch(\`\${API}/me/bundle\`, {
      headers: { Authorization: \`Bearer \${token}\` }
    });
    return r.json();
  }
</script>`,
    [apiBase, origin]
  );

  const categories: { id: CategoryId; label: string; icon: typeof Layers }[] = [
    { id: "all", label: `الكل (${ENDPOINTS.length})`, icon: Layers },
    { id: "design", label: "التصميم والواجهة", icon: Palette },
    { id: "auth", label: "الدخول والمستخدم", icon: Shield },
    { id: "content", label: "المحتوى والوسائط", icon: BookOpen },
    { id: "community", label: "التعليقات والإدارة", icon: MessageSquare },
  ];

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-5 pt-4 pb-28 space-y-6" dir="rtl">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold border transition cursor-pointer ${
            isLight
              ? "bg-white border-slate-300 text-slate-800 hover:bg-slate-100"
              : "bg-white/5 border-white/10 text-white hover:bg-white/10"
          }`}
        >
          <ArrowRight className="w-4 h-4" />
          رجوع
        </button>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
            <Sparkles className="w-3.5 h-3.5" />
            Headless API v1 جاهز للربط الخارجي
          </span>
        </div>
      </div>

      {/* Hero Summary Banner */}
      <div className="surface-panel rounded-2xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-red-600 to-purple-700 flex items-center justify-center text-white shadow-lg">
                <Code2 className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                  بوابة API الشاملة للموقع
                </h1>
                <p
                  className={`text-xs sm:text-sm ${
                    isLight ? "text-slate-600" : "text-slate-300"
                  }`}
                >
                  استقبل التصميم الكامل، مخطط الواجهة، تسجيل الدخول عبر غوغل، مزامنة
                  المستخدم، التعليقات، وكل محتوى الأنمي والمانهوا والأفلام لموقعك الآخر.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleCopy("base-url", apiBase)}
              className="btn-crimson px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              {copiedId === "base-url" ? (
                <>
                  <Check className="w-4 h-4" />
                  تم نسخ رابط API
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  نسخ الرابط الأساسي
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy("css-url", `${apiBase}/design/css`)}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold border inline-flex items-center gap-2 transition cursor-pointer ${
                isLight
                  ? "bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200"
                  : "bg-white/5 border-white/15 text-white hover:bg-white/10"
              }`}
            >
              {copiedId === "css-url" ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  تم نسخ رابط CSS
                </>
              ) : (
                <>
                  <Palette className="w-4 h-4 text-sky-400" />
                  نسخ رابط ملف التصميم CSS
                </>
              )}
            </button>
          </div>
        </div>

        {/* Key Endpoints Quick Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div
            className={`rounded-xl p-3.5 border ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-black/30 border-white/10"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-extrabold text-red-400 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" />
                الرابط الأساسي للطلبات
              </span>
              <button
                type="button"
                onClick={() => handleCopy("strip-base", apiBase)}
                className="text-[11px] font-bold opacity-80 hover:opacity-100 cursor-pointer"
              >
                {copiedId === "strip-base" ? "تم النسخ" : "نسخ"}
              </button>
            </div>
            <code className="block text-xs font-mono break-all select-all text-sky-300" dir="ltr">
              {apiBase}
            </code>
          </div>

          <div
            className={`rounded-xl p-3.5 border ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-black/30 border-white/10"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-extrabold text-amber-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                طلب البدء الموحّد (كل شيء)
              </span>
              <button
                type="button"
                onClick={() => handleCopy("strip-boot", `${apiBase}/bootstrap`)}
                className="text-[11px] font-bold opacity-80 hover:opacity-100 cursor-pointer"
              >
                {copiedId === "strip-boot" ? "تم النسخ" : "نسخ"}
              </button>
            </div>
            <code className="block text-xs font-mono break-all select-all text-emerald-300" dir="ltr">
              {`${apiBase}/bootstrap`}
            </code>
          </div>

          <div
            className={`rounded-xl p-3.5 border ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-black/30 border-white/10"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-extrabold text-purple-400 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                بوابة تسجيل الدخول عبر غوغل
              </span>
              <button
                type="button"
                onClick={() => handleCopy("strip-auth", `${origin}/auth/popup`)}
                className="text-[11px] font-bold opacity-80 hover:opacity-100 cursor-pointer"
              >
                {copiedId === "strip-auth" ? "تم النسخ" : "نسخ"}
              </button>
            </div>
            <code className="block text-xs font-mono break-all select-all text-purple-300" dir="ltr">
              {`${origin}/auth/popup`}
            </code>
          </div>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => {
          const Icon = cat.icon;
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold border transition cursor-pointer ${
                active
                  ? "bg-red-600 text-white border-red-400 shadow-lg"
                  : isLight
                    ? "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                    : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
              }`}
            >
              <Icon className="w-4 h-4" />
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Live Response Preview Drawer (Shown whenever user tests an endpoint) */}
      {testResult && (
        <div className="surface-panel rounded-2xl p-4 sm:p-5 border border-emerald-400/35 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                  testResult.status >= 200 && testResult.status < 300
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-red-500/20 text-red-300"
                }`}
              >
                HTTP {testResult.status || "ERR"}
              </span>
              <span className="text-xs font-bold opacity-80">
                {testResult.durationMs}ms
              </span>
              <code className="text-xs font-mono opacity-85" dir="ltr">
                {testResult.url}
              </code>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy("test-output", testResult.body)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/15 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === "test-output" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    تم النسخ
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    نسخ النتيجة
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTestResult(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/15 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>

          <pre
            dir="ltr"
            className={`max-h-96 overflow-auto rounded-xl p-3.5 text-xs font-mono leading-relaxed ${
              isLight
                ? "bg-slate-900 text-emerald-200"
                : "bg-black/60 text-emerald-200 border border-white/10"
            }`}
          >
            {testResult.body}
          </pre>
        </div>
      )}

      {/* Endpoints Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredEndpoints.map((ep) => {
          const fullEndpointUrl = `${origin}${ep.path}`;
          const isTesting = testingId === ep.id;
          return (
            <div
              key={ep.id}
              className="surface-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-black border ${
                        METHOD_BADGE[ep.method]
                      }`}
                    >
                      {ep.method}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                        ep.authRequired === "إدارة فقط"
                          ? "bg-red-500/15 text-red-300"
                          : ep.authRequired === "تسجيل دخول غوغل"
                            ? "bg-purple-500/15 text-purple-300"
                            : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {ep.authRequired}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {ep.testPath && (
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => handleTestEndpoint(ep)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-400/30 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        {isTesting ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Play className="w-3 h-3" />
                        )}
                        اختبار الطلب
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(ep.id, fullEndpointUrl)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/10 hover:bg-white/15 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === ep.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          نُسخ
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          نسخ
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <h2 className="text-sm sm:text-base font-black">{ep.title}</h2>
                <code
                  dir="ltr"
                  className={`block rounded-lg px-2.5 py-1.5 text-xs font-mono break-all ${
                    isLight
                      ? "bg-slate-100 text-slate-800 border border-slate-200"
                      : "bg-black/40 text-sky-300 border border-white/10"
                  }`}
                >
                  {ep.path}
                </code>
                <p
                  className={`text-xs leading-relaxed ${
                    isLight ? "text-slate-600" : "text-slate-300"
                  }`}
                >
                  {ep.description}
                </p>
                {ep.note && (
                  <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-400/20 rounded-lg px-2.5 py-1.5">
                    {ep.note}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ready-to-Use Integration Code Card */}
      <div className="surface-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-black">
              كود الربط الجاهز لموقعك الآخر
            </h2>
            <p
              className={`text-xs sm:text-sm ${
                isLight ? "text-slate-600" : "text-slate-300"
              }`}
            >
              انسخ هذا المثال في موقعك الخارجي لتحميل التصميم والواجهة والمحتوى وتفعيل
              تسجيل الدخول عبر غوغل والمزامنة السحابية فوراً.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy("sdk-snippet", integrationSnippet)}
            className="btn-purple px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            {copiedId === "sdk-snippet" ? (
              <>
                <Check className="w-4 h-4" />
                تم نسخ الكود
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                نسخ كود الربط
              </>
            )}
          </button>
        </div>

        <pre
          dir="ltr"
          className="max-h-96 overflow-auto rounded-xl p-4 text-xs font-mono leading-relaxed bg-black/65 text-slate-100 border border-white/10"
        >
          {integrationSnippet}
        </pre>
      </div>
    </div>
  );
}
