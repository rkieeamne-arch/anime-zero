import fs from 'fs/promises';
import path from 'path';
import { categoriesList, defaultScraperSources } from '../src/data';

let cachedStandaloneCss: string | null = null;

export async function buildStandaloneDesignCss(): Promise<string> {
  if (cachedStandaloneCss) return cachedStandaloneCss;
  try {
    const rawCss = await fs.readFile(path.join(process.cwd(), 'src', 'index.css'), 'utf8');
    // Strip Vite/Tailwind build-only directives so external sites can load this CSS directly via <link>
    const cleaned = rawCss
      .replace(/^@import\s+["']tailwindcss["'];\s*$/gm, '')
      .replace(/^@custom-variant\s+[^\n]+$/gm, '')
      .replace(/@theme\s*\{[\s\S]*?\}\s*/gm, '');

    const extraBaseHelpers = `
/* Anime Zero Standalone Headless Design Export */
:root {
  --font-sans: "Cairo", ui-sans-serif, system-ui, sans-serif;
  --font-display: "Outfit", "Cairo", sans-serif;
  --font-mono: "JetBrains Mono", monospace;
}
*, *::before, *::after {
  box-sizing: border-box;
}
body {
  margin: 0;
}
`;
    cachedStandaloneCss = `${cleaned}\n${extraBaseHelpers}`;
    return cachedStandaloneCss;
  } catch {
    return `:root { --az-black: #070507; --az-brown: #17100e; --az-red: #dc2626; --az-purple: #7c3aed; --az-cream: #f7f1eb; --az-sand: #bba698; } body { background: var(--az-black); color: var(--az-cream); font-family: "Cairo", system-ui, sans-serif; direction: rtl; }`;
  }
}

export function buildDesignSystemPayload(baseUrl: string) {
  return {
    brand: {
      name: 'Anime Zero',
      shortName: 'AZ',
      lang: 'ar',
      dir: 'rtl',
      title: 'Anime Zero | منصة مشاهدة الأنمي والمانهوا',
      description:
        'منصة Anime Zero لمشاهدة وقراءة أعمال الأنمي والمانهوا العربية المترجمة بجودة عالية وتجربة عرض انسيابية.',
      faviconUrl: `${baseUrl}/favicon.png`,
    },
    cssUrl: `${baseUrl}/api/v1/design/css`,
    typography: {
      googleFontsUrl:
        'https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&family=Outfit:wght@600;700;800&family=JetBrains+Mono:wght@500;700&display=swap',
      families: {
        sans: '"Cairo", ui-sans-serif, system-ui, sans-serif',
        display: '"Outfit", "Cairo", sans-serif',
        mono: '"JetBrains Mono", monospace',
      },
    },
    themes: {
      default: {
        id: 'default',
        label: 'أوبسيديان زيرو (الافتراضي)',
        htmlDataAttribute: 'data-az-theme="default"',
        isDark: true,
        tokens: {
          '--az-black': '#070507',
          '--az-black-deep': '#040304',
          '--az-brown': '#17100e',
          '--az-brown-elevated': '#211613',
          '--az-brown-border': 'rgba(168, 108, 72, 0.24)',
          '--az-red': '#dc2626',
          '--az-red-dark': '#991b1b',
          '--az-purple': '#7c3aed',
          '--az-purple-soft': 'rgba(124, 58, 237, 0.16)',
          '--az-cream': '#f7f1eb',
          '--az-sand': '#bba698',
        },
      },
      dark: {
        id: 'dark',
        label: 'ليل عميق',
        htmlDataAttribute: 'data-az-theme="dark"',
        isDark: true,
        tokens: {
          '--az-black': '#040508',
          '--az-black-deep': '#020305',
          '--az-brown': '#0d1017',
          '--az-brown-elevated': '#141824',
          '--az-brown-border': 'rgba(148, 163, 184, 0.18)',
          '--az-red': '#dc2626',
          '--az-red-dark': '#991b1b',
          '--az-purple': '#7c3aed',
          '--az-purple-soft': 'rgba(124, 58, 237, 0.16)',
          '--az-cream': '#f8fafc',
          '--az-sand': '#94a3b8',
        },
      },
      light: {
        id: 'light',
        label: 'الوضع النهاري',
        htmlDataAttribute: 'data-az-theme="light"',
        isDark: false,
        tokens: {
          '--az-black': '#f3f4f8',
          '--az-black-deep': '#e6e8f0',
          '--az-brown': '#ffffff',
          '--az-brown-elevated': '#f8fafc',
          '--az-brown-border': 'rgba(15, 23, 42, 0.12)',
          '--az-red': '#dc2626',
          '--az-red-dark': '#991b1b',
          '--az-purple': '#7c3aed',
          '--az-purple-soft': 'rgba(124, 58, 237, 0.16)',
          '--az-cream': '#111827',
          '--az-sand': '#4b5563',
        },
      },
    },
    accents: [
      {
        id: 'crimson',
        label: 'قرمزي',
        primaryHex: '#dc2626',
        bannerGradient: 'from-red-900/75 via-rose-950/60 to-[#160d0e]',
      },
      {
        id: 'purple',
        label: 'بنفسجي',
        primaryHex: '#7c3aed',
        bannerGradient: 'from-purple-900/75 via-indigo-950/60 to-[#120d1b]',
      },
      {
        id: 'emerald',
        label: 'زمردي',
        primaryHex: '#059669',
        bannerGradient: 'from-emerald-900/70 via-teal-950/60 to-[#0b1613]',
      },
      {
        id: 'sky',
        label: 'سماوي',
        primaryHex: '#0284c7',
        bannerGradient: 'from-sky-900/70 via-blue-950/60 to-[#0b121c]',
      },
      {
        id: 'amber',
        label: 'ذهبي',
        primaryHex: '#d97706',
        bannerGradient: 'from-amber-900/70 via-orange-950/60 to-[#171108]',
      },
    ],
    avatarPresets: [
      { id: 'zero-crimson', label: 'شعلة زيرو', bgFrom: '#450a0a', bgTo: '#dc2626', stroke: '#fecaca', glyph: 'flame' },
      { id: 'void-purple', label: 'هالة بنفسجية', bgFrom: '#2e1065', bgTo: '#7c3aed', stroke: '#ddd6fe', glyph: 'void' },
      { id: 'katana-steel', label: 'نصل الظل', bgFrom: '#18181b', bgTo: '#52525b', stroke: '#f4f4f5', glyph: 'sword' },
      { id: 'emerald-spirit', label: 'روح زمردية', bgFrom: '#022c22', bgTo: '#059669', stroke: '#a7f3d0', glyph: 'moon' },
      { id: 'sky-aura', label: 'برق سماوي', bgFrom: '#0c4a6e', bgTo: '#0284c7', stroke: '#bae6fd', glyph: 'bolt' },
      { id: 'amber-crest', label: 'تاج ذهبي', bgFrom: '#451a03', bgTo: '#d97706', stroke: '#fde68a', glyph: 'crown' },
    ],
    componentClasses: {
      surfaces: ['surface-panel', 'showcase-standalone-card', 'manhwa-card'],
      buttons: ['btn-crimson', 'btn-brown', 'btn-purple'],
      effects: ['az-sheen-layer', 'az-fresh-card', 'az-glow-divider', 'az-float-slow', 'az-brand-letter'],
      backdropAnimations: ['az-aurora-orb-1', 'az-aurora-orb-2', 'az-aurora-beam', 'az-ember', 'az-bg-grid'],
    },
  };
}

export function buildUiBlueprintPayload(baseUrl: string) {
  return {
    layout: {
      direction: 'rtl',
      language: 'ar',
      header: {
        sticky: true,
        grid: '44px 1fr 44px',
        brandWordmark: {
          text: 'Anime Zero',
          animation: '3d-shatter-reform',
          cycleIntervalMs: 8500,
        },
        rightActions: ['notificationsBell'],
      },
      bottomDrawer: {
        position: 'bottom-centered-dock',
        items: [
          { view: 'home', label: 'الرئيسية', icon: 'Home', endpoint: `${baseUrl}/api/v1/feed` },
          { view: 'manhwa', label: 'المانهوا', icon: 'BookOpen', prefKey: 'showManhwa', endpoint: `${baseUrl}/api/v1/manhwa/list?lang=ar` },
          { view: 'anime', label: 'الأنمي', icon: 'Tv', prefKey: 'showAnime', endpoint: `${baseUrl}/api/v1/anime/home` },
          { view: 'foreign', label: 'أعمال أجنبية', icon: 'Globe', prefKey: 'showForeignManhwa', endpoint: `${baseUrl}/api/v1/manhwa/list?lang=all` },
          { view: 'movies', label: 'الأفلام', icon: 'Film', prefKey: 'showMovies', defaultHidden: true, endpoint: `${baseUrl}/api/v1/movies/list` },
          { view: 'search', label: 'بحث', icon: 'Search', endpoint: `${baseUrl}/api/v1/manhwa/search` },
          { view: 'mylist', label: 'قوائمي', icon: 'Bookmark', endpoint: `${baseUrl}/api/v1/me/bundle` },
          { view: 'favorites', label: 'المفضلة', icon: 'Heart', endpoint: `${baseUrl}/api/v1/me/bundle` },
          { view: 'storage', label: 'التخزين', icon: 'HardDrive', clientOnly: true },
        ],
      },
      floatingMenuFab: {
        position: 'bottom-right',
        actions: [
          {
            id: 'admin',
            label: 'الإدارة',
            icon: 'ShieldCheck',
            requiresAdmin: true,
            order: 1,
            endpoints: [
              `${baseUrl}/api/v1/admin/announcements`,
              `${baseUrl}/api/v1/admin/hidden-works`,
            ],
          },
          {
            id: 'profile',
            label: 'البروفايل',
            icon: 'User',
            order: 2,
            endpoints: [`${baseUrl}/api/v1/auth/config`, `${baseUrl}/api/v1/me/bundle`],
          },
          {
            id: 'settings',
            label: 'الإعدادات',
            icon: 'Settings',
            order: 3,
            endpoints: [`${baseUrl}/api/v1/me/preferences`],
          },
          {
            id: 'api-portal',
            label: 'بوابة API',
            icon: 'Code2',
            order: 4,
            endpoints: [`${baseUrl}/api/v1`],
          },
        ],
      },
    },
    views: {
      home: {
        title: 'الرئيسية',
        sections: [
          {
            id: 'featuredShowcase',
            title: 'أعمال مميزة',
            type: 'carousel-showcase',
            autoRotateMs: 7000,
            dataKey: 'featuredWorks',
          },
          {
            id: 'latestWorks',
            title: 'أحدث الأعمال المضافة',
            type: 'responsive-grid',
            columns: { mobile: 2, tablet: 4, desktop: 6 },
            dataKey: 'latestWorks',
          },
          {
            id: 'latestReleases',
            title: 'أحدث الفصول والحلقات',
            type: 'release-grid',
            columns: { mobile: 2, tablet: 3, desktop: 5 },
            dataKey: 'latestReleases',
          },
        ],
      },
      manhuaDetails: {
        title: 'تفاصيل المانهوا',
        endpoint: `${baseUrl}/api/v1/manhwa/details?url={sourceUrl}&sourceId={sourceId}`,
        blocks: ['heroMeta', 'actions(favorite,list,readFirst)', 'synopsis', 'genres', 'chaptersList', 'workCommentsSection'],
        commentsConfig: {
          scope: 'work-only',
          endpointGet: `${baseUrl}/api/v1/comments?workKey={commentWorkKey}`,
          endpointPost: `${baseUrl}/api/v1/comments`,
          endpointDelete: `${baseUrl}/api/v1/comments/{id}`,
          requiresGoogleSignInToWrite: true,
          supportsSpoilerFlag: true,
          supportsSort: ['newest', 'oldest'],
        },
      },
      animeDetails: {
        title: 'تفاصيل الأنمي',
        endpoint: `${baseUrl}/api/v1/anime/details?url={sourceUrl}`,
        blocks: ['heroMeta', 'actions(favorite,list,watchFirst)', 'synopsis', 'genres', 'episodesList', 'workCommentsSection'],
        commentsConfig: {
          scope: 'work-only',
          endpointGet: `${baseUrl}/api/v1/comments?workKey={commentWorkKey}`,
          endpointPost: `${baseUrl}/api/v1/comments`,
          endpointDelete: `${baseUrl}/api/v1/comments/{id}`,
          requiresGoogleSignInToWrite: true,
          supportsSpoilerFlag: true,
          supportsSort: ['newest', 'oldest'],
        },
      },
      reader: {
        title: 'قارئ الفصول',
        endpoint: `${baseUrl}/api/v1/manhwa/chapter?url={chapterUrl}&sourceId={sourceId}`,
        commentsEnabled: false,
        settingsSchema: {
          readingModes: ['webtoon', 'vertical', 'horizontal'],
          zoomRange: [50, 150],
          nightMode: true,
        },
      },
      animePlayer: {
        title: 'مشغل الحلقات',
        endpoint: `${baseUrl}/api/v1/anime/episode/servers?url={episodeUrl}`,
        commentsEnabled: false,
      },
      notifications: {
        title: 'الإشعارات',
        tabs: [
          { id: 'newWorks', label: 'أعمال جديدة', toggleablePref: 'enableNewWorkNotifications' },
          { id: 'chapters', label: 'فصول المفضلة' },
          { id: 'episodes', label: 'حلقات المفضلة' },
          { id: 'news', label: 'أخبار الموقع', endpoint: `${baseUrl}/api/v1/notifications/news` },
        ],
        popupAnnouncementsEndpoint: `${baseUrl}/api/v1/announcements`,
      },
      profile: {
        title: 'البروفايل والحساب',
        storageModes: [
          { id: 'local', label: 'تخزين محلي فقط (بدون تسجيل دخول)' },
          { id: 'firebase', label: 'مزامنة سحابية عبر حساب غوغل' },
        ],
        authBridgeUrl: `${baseUrl}/auth/popup`,
        listTypes: [
          { id: 'reading', label: 'أقرأه حالياً' },
          { id: 'watched', label: 'تمت المشاهدة' },
          { id: 'plan', label: 'أخطط لمتابعته' },
          { id: 'favorite', label: 'المفضلة' },
          { id: 'dropped', label: 'متوقف' },
        ],
      },
      settings: {
        title: 'إعدادات الموقع',
        defaults: {
          showAnime: true,
          showManhwa: true,
          showForeignManhwa: true,
          showMovies: false,
          themeMode: 'default',
          performanceMode: false,
          enableNewWorkNotifications: true,
        },
      },
      admin: {
        title: 'لوحة الإدارة',
        requiresVerifiedAdminToken: true,
        capabilities: ['publishAnnouncement(normal|popup)', 'deleteAnnouncement', 'hideWorkFromSite', 'unhideWorkFromSite'],
      },
    },
    categories: categoriesList,
    sources: defaultScraperSources.map((s) => ({
      id: s.id,
      name: s.name,
      lang: s.lang || 'ar',
    })),
  };
}
