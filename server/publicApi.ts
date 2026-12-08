import express from 'express';
import { defaultScraperSources } from '../src/data';
import {
  fetchAnimeDetails,
  fetchAnimeListPage,
  fetchEpisodeDownloads,
  fetchLatestEpisodes,
  fetchLatestSeries,
  fetchWatchServers,
  searchAnime,
} from '../src/utils/animeScraper';
import {
  loadAllCatalogPage,
  loadArabicCatalogPage,
  searchAllCatalogSources,
} from '../src/utils/catalogService';
import { fetchHomeLiveFeed, HomeLiveFeedResult } from '../src/utils/homeLiveFeed';
import {
  buildCanonicalCommentWorkKey,
  HiddenWorkRecord,
  isWorkHidden,
  normalizeWorkSourceUrl,
  normalizeWorkTitleKey,
  WorkKind,
} from '../src/utils/hiddenWorksFilter';
import { getSiteNewsItems } from '../src/utils/notificationsService';
import { MOVIE_CATEGORIES } from '../src/utils/moviesScraper';
import {
  resolveSourceForManhua,
  scrapeChapterPages,
  scrapeMangaDetails,
} from '../src/utils/scraper';
import {
  DEFAULT_LOCAL_PROFILE,
  DEFAULT_SITE_PREFERENCES,
  LocalProfileData,
  ProfileAccent,
  ProfileCardStyle,
  SitePreferences,
  SiteThemeMode,
} from '../src/utils/sitePreferences';
import firebaseConfig from '../firebase-applet-config.json';
import {
  deleteFirestoreDocRest,
  getFirestoreDocRest,
  refreshFirebaseIdToken,
  runFirestoreStructuredQuery,
  setFirestoreDocRest,
  VerifiedApiUser,
  verifyFirebaseIdToken,
} from './firestoreRest';
import {
  buildDesignSystemPayload,
  buildStandaloneDesignCss,
  buildUiBlueprintPayload,
} from './designAndUiManifest';
import { renderAuthPopupHtml } from './authPopupHtml';

const ALLOWED_UPSTREAM_DOMAINS = [
  'azorafly.com',
  'api.azorafly.com',
  'rocksmanga.com',
  'api.rocksmanga.com',
  'mangatuk.com',
  'despair-world.com',
  'despair-manga.net',
  'lunarx.to',
  'api.lunarx.to',
  'webtoons.com',
  'wtr-lab.com',
  'galaxynovels.com',
  'lightnovelpub.me',
  'freewebnovel.com',
  'animee4up.com',
  '4j.qmeh2db.shop',
  '4k.qqv2tio.shop',
  'qmeh2db.shop',
  'qqv2tio.shop',
  'fbpue2d.shop',
  'friwduh.shop',
  'eyshq.com',
  'r.cimalight.co',
];

const VALID_ACCENTS: ProfileAccent[] = ['crimson', 'purple', 'emerald', 'sky', 'amber'];
const VALID_CARD_STYLES: ProfileCardStyle[] = ['clean', 'glow', 'classic'];
const VALID_THEMES: SiteThemeMode[] = ['default', 'dark', 'light'];
const VALID_LIST_TYPES = ['watched', 'reading', 'plan', 'dropped', 'favorite'] as const;
const VALID_WORK_TYPES = ['manhua', 'novel', 'anime'] as const;

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function toSafeFirestoreId(raw: string): string {
  const input = String(raw || 'item');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hashSuffix = `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
  const slugPart = input
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return (slugPart ? `${slugPart}_${hashSuffix}` : `id_${hashSuffix}`).slice(0, 128);
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (/^(fc|fd|fe80)/i.test(h)) return true;
  return false;
}

function validateSafeUpstreamUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 1500) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (isPrivateOrLoopbackHost(parsed.hostname)) return null;

  const host = parsed.hostname.toLowerCase();
  const isAnime4up = /(?:^|\.)anime4up\.[a-z]+$/i.test(host);
  const allowed =
    isAnime4up ||
    ALLOWED_UPSTREAM_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  if (!allowed) return null;

  return parsed.href;
}

export function resolveRequestBaseUrl(req: express.Request): string {
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (hostHeader) {
    const protocol = protoHeader === 'http' || protoHeader === 'https' ? protoHeader : 'https';
    return `${protocol}://${hostHeader}`;
  }
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  return envUrl || 'http://localhost:3000';
}

function absolutizeMediaString(value: string, baseUrl: string): string {
  const s = value.trim();
  if (!s) return s;
  if (s.startsWith('/api/proxy') || s.startsWith('/api/anime/embed-proxy')) {
    return `${baseUrl}${s}`;
  }
  return s;
}

function absolutizeCoverField(value: string, baseUrl: string): string {
  const s = value.trim();
  if (!s) return s;
  if (s.startsWith('/api/proxy')) return `${baseUrl}${s}`;
  if ((s.startsWith('https://') || s.startsWith('http://')) && !s.startsWith(baseUrl)) {
    return `${baseUrl}/api/proxy?url=${encodeURIComponent(s)}`;
  }
  return s;
}

function absolutizePayload<T>(input: T, baseUrl: string): T {
  const visited = new WeakMap<object, any>();

  function walk(val: any, keyName?: string): any {
    if (val === null || val === undefined) return val;
    if (typeof val === 'string') {
      if (keyName === 'coverUrl' || keyName === 'cover' || keyName === 'bannerUrl') {
        return absolutizeCoverField(val, baseUrl);
      }
      return absolutizeMediaString(val, baseUrl);
    }
    if (typeof val !== 'object') return val;
    if (visited.has(val)) return visited.get(val);

    if (Array.isArray(val)) {
      const out = val.map((item) => {
        if (typeof item === 'string' && keyName === 'pages') {
          return absolutizeMediaString(item, baseUrl);
        }
        return walk(item);
      });
      visited.set(val, out);
      return out;
    }

    const out: Record<string, any> = {};
    visited.set(val, out);
    for (const [k, v] of Object.entries(val)) {
      out[k] = walk(v, k);
    }
    return out;
  }

  return walk(input);
}

function parseAllowedApiOrigins(): string[] {
  const raw = String(process.env.ALLOWED_API_ORIGINS || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      try {
        return new URL(s).origin;
      } catch {
        return '';
      }
    })
    .filter(Boolean);
}

function validateCorsOrigin(rawOrigin?: string): string | null {
  if (!rawOrigin) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const allowlist = parseAllowedApiOrigins();
  if (allowlist.length > 0) {
    return allowlist.includes(parsed.origin) ? parsed.origin : null;
  }
  return parsed.origin;
}

export function applyPublicCors(req: express.Request, res: express.Response): boolean {
  const allowlist = parseAllowedApiOrigins();
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (allowlist.length > 0 && originHeader) {
    const valid = validateCorsOrigin(originHeader);
    if (valid) {
      res.setHeader('Access-Control-Allow-Origin', valid);
      res.setHeader('Vary', 'Origin');
    }
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Proxy-Bypass-Cache, X-Proxy-Client'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function applyAuthenticatedCors(req: express.Request, res: express.Response): boolean {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (originHeader) {
    const valid = validateCorsOrigin(originHeader);
    if (!valid) {
      if (req.method === 'OPTIONS') {
        res.status(403).json({ ok: false, error: 'Origin not allowed' });
        return true;
      }
    } else {
      // Never emit wildcard '*' on authenticated endpoints; no credentials flag (Bearer only)
      res.setHeader('Access-Control-Allow-Origin', valid);
      res.setHeader('Vary', 'Origin');
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Proxy-Bypass-Cache, X-Proxy-Client'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

// Short-lived server caches for blazing-fast API responses
let cachedAnnouncements: { data: any[]; expiresAt: number } | null = null;
let cachedHiddenWorks: { data: HiddenWorkRecord[]; expiresAt: number } | null = null;
let cachedFeed: { data: HomeLiveFeedResult; expiresAt: number } | null = null;

async function getAnnouncementsCached(force = false) {
  if (!force && cachedAnnouncements && Date.now() < cachedAnnouncements.expiresAt) {
    return cachedAnnouncements.data;
  }
  try {
    const docs = await runFirestoreStructuredQuery({
      collectionId: 'siteAnnouncements',
      where: { field: 'active', op: 'EQUAL', value: { booleanValue: true } },
      limitCount: 40,
    });
    const list = docs
      .map(({ docId, data }) => ({
        id: clampStr(data.id || docId, 128),
        title: clampStr(data.title, 140),
        body: clampStr(data.body, 1200),
        categoryLabel: clampStr(data.categoryLabel, 40) || 'إعلان الموقع',
        displayType: data.displayType === 'popup' ? ('popup' as const) : ('normal' as const),
        active: Boolean(data.active),
        createdByUid: clampStr(data.createdByUid, 128),
        createdAt: clampStr(data.createdAt, 64) || new Date().toISOString(),
      }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    cachedAnnouncements = { data: list, expiresAt: Date.now() + 30_000 };
    return list;
  } catch (err: any) {
    console.warn('[PublicAPI] Failed reading announcements:', err?.message);
    return cachedAnnouncements?.data || [];
  }
}

async function getHiddenWorksCached(force = false): Promise<HiddenWorkRecord[]> {
  if (!force && cachedHiddenWorks && Date.now() < cachedHiddenWorks.expiresAt) {
    return cachedHiddenWorks.data;
  }
  try {
    const docs = await runFirestoreStructuredQuery({
      collectionId: 'hiddenWorks',
      where: {
        field: 'kind',
        op: 'IN',
        value: { arrayValue: { values: [{ stringValue: 'manhua' }, { stringValue: 'anime' }] } },
      },
      limitCount: 250,
    });
    const list: HiddenWorkRecord[] = docs
      .map(({ docId, data }) => ({
        id: clampStr(data.id || docId, 128),
        kind: (data.kind === 'anime' ? 'anime' : 'manhua') as WorkKind,
        workId: clampStr(data.workId, 200),
        title: clampStr(data.title, 250),
        normalizedTitle: clampStr(data.normalizedTitle, 250),
        sourceUrl: clampStr(data.sourceUrl, 1000),
        normalizedUrl: clampStr(data.normalizedUrl, 1000),
        coverUrl: clampStr(data.coverUrl, 1000),
        hiddenByUid: clampStr(data.hiddenByUid, 128),
        hiddenAt: clampStr(data.hiddenAt, 64) || new Date().toISOString(),
      }))
      .sort((a, b) => new Date(b.hiddenAt).getTime() - new Date(a.hiddenAt).getTime());
    cachedHiddenWorks = { data: list, expiresAt: Date.now() + 30_000 };
    return list;
  } catch (err: any) {
    console.warn('[PublicAPI] Failed reading hiddenWorks:', err?.message);
    return cachedHiddenWorks?.data || [];
  }
}

async function getFeedCached(fresh = false): Promise<HomeLiveFeedResult> {
  if (!fresh && cachedFeed && Date.now() < cachedFeed.expiresAt) {
    return cachedFeed.data;
  }
  const feed = await fetchHomeLiveFeed({ bypassCache: fresh });
  cachedFeed = { data: feed, expiresAt: Date.now() + 90_000 };
  return feed;
}

function filterFeedByHiddenWorks(
  feed: HomeLiveFeedResult,
  hiddenWorks: HiddenWorkRecord[]
): HomeLiveFeedResult {
  if (!hiddenWorks.length) return feed;
  return {
    featuredWorks: feed.featuredWorks.filter(
      (w) =>
        !isWorkHidden(hiddenWorks, {
          kind: w.kind,
          id: w.manhua?.id || w.anime?.id || w.key,
          title: w.title,
          sourceUrl: w.manhua?.sourceUrl || w.anime?.sourceUrl,
        })
    ),
    latestWorks: feed.latestWorks.filter(
      (w) =>
        !isWorkHidden(hiddenWorks, {
          kind: w.kind,
          id: w.manhua?.id || w.anime?.id || w.key,
          title: w.title,
          sourceUrl: w.manhua?.sourceUrl || w.anime?.sourceUrl,
        })
    ),
    latestReleases: feed.latestReleases.filter(
      (r) =>
        !isWorkHidden(hiddenWorks, {
          kind: r.kind,
          id: r.manhua?.id || r.anime?.id || r.workKey,
          title: r.title,
          sourceUrl: r.manhua?.sourceUrl || r.anime?.sourceUrl,
        })
    ),
    fetchedAt: feed.fetchedAt,
  };
}

interface AuthedRequest extends express.Request {
  apiUser?: VerifiedApiUser;
  bearerToken?: string;
}

async function requireGoogleUser(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ ok: false, error: 'Missing Authorization Bearer token' });
  }
  try {
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified) {
      return res.status(403).json({ ok: false, error: 'Email verification is required' });
    }
    req.apiUser = user;
    req.bearerToken = token;
    next();
  } catch (err: any) {
    return res.status(401).json({ ok: false, error: err?.message || 'Invalid session token' });
  }
}

async function requireAdminUser(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  await requireGoogleUser(req, res, () => {
    if (!req.apiUser?.isAdmin) {
      return res.status(403).json({ ok: false, error: 'Admin access denied' });
    }
    next();
  });
}

function isAuthenticatedApiPath(pathname: string): boolean {
  if (pathname.startsWith('/auth/verify') || pathname.startsWith('/auth/refresh')) return true;
  if (pathname.startsWith('/me')) return true;
  if (pathname.startsWith('/admin')) return true;
  return false;
}

export function buildApiDirectoryPayload(baseUrl: string) {
  const apiBase = `${baseUrl}/api/v1`;
  return {
    ok: true,
    name: 'Anime Zero Headless API',
    version: '1.0.0',
    baseUrl,
    apiBase,
    authBridgeUrl: `${baseUrl}/auth/popup`,
    endpoints: [
      { group: 'bootstrap', method: 'GET', path: '/api/v1/bootstrap', description: 'يرسل كل شيء في طلب واحد: التصميم + CSS + هيكل الواجهة + إعدادات الدخول + الإعلانات + الأعمال المخفية + خلاصة الرئيسية' },
      { group: 'design', method: 'GET', path: '/api/v1/design', description: 'نظام الألوان والثيمات والخطوط والأفاتار والكلاسات البصرية' },
      { group: 'design', method: 'GET', path: '/api/v1/design/css', description: 'ملف CSS كامل جاهز للربط مباشرة عبر <link rel="stylesheet">' },
      { group: 'ui', method: 'GET', path: '/api/v1/ui', description: 'مخطط كامل للواجهة والتبويبات والقائمة العائمة وأقسام الصفحات' },
      { group: 'auth', method: 'GET', path: '/api/v1/auth/config', description: 'إعدادات تسجيل الدخول عبر غوغل ورابط نافذة المصادقة' },
      { group: 'auth', method: 'GET', path: '/auth/popup?origin=https://your-site.com', description: 'صفحة تسجيل دخول غوغل الجاهزة ترسل رمز الجلسة وبيانات المستخدم عبر postMessage' },
      { group: 'auth', method: 'POST', path: '/api/v1/auth/verify', auth: 'Bearer', description: 'التحقق من صحة رمز الجلسة ومعرفة صلاحية الإدارة' },
      { group: 'auth', method: 'POST', path: '/api/v1/auth/refresh', description: 'تحديث رمز الجلسة باستخدام refreshToken' },
      { group: 'user', method: 'GET', path: '/api/v1/me/bundle', auth: 'Bearer', description: 'جلب البروفايل والتفضيلات والقوائم وسجل القراءة والمشاهدة للمستخدم' },
      { group: 'user', method: 'PUT', path: '/api/v1/me/profile', auth: 'Bearer', description: 'تحديث بيانات البروفايل السحابي' },
      { group: 'user', method: 'PUT', path: '/api/v1/me/preferences', auth: 'Bearer', description: 'تحديث إعدادات عرض الموقع والثيم' },
      { group: 'user', method: 'PUT', path: '/api/v1/me/reading-list', auth: 'Bearer', description: 'إضافة أو تعديل عمل في قوائم المستخدم' },
      { group: 'user', method: 'DELETE', path: '/api/v1/me/reading-list/:manhuaId', auth: 'Bearer', description: 'حذف عمل من قوائم المستخدم' },
      { group: 'user', method: 'PUT', path: '/api/v1/me/history', auth: 'Bearer', description: 'تسجيل تقدم القراءة' },
      { group: 'user', method: 'PUT', path: '/api/v1/me/watched-episodes', auth: 'Bearer', description: 'تسجيل حلقة تمت مشاهدتها' },
      { group: 'content', method: 'GET', path: '/api/v1/feed', description: 'الأعمال المميزة وأحدث الأعمال وأحدث الفصول والحلقات (مفلترة من الأعمال المخفية)' },
      { group: 'content', method: 'GET', path: '/api/v1/manhwa/list?lang=ar&page=1', description: 'كتالوج المانهوا العربية أو الأجنبية' },
      { group: 'content', method: 'GET', path: '/api/v1/manhwa/search?q=solo', description: 'بحث مباشر في جميع مصادر المانهوا' },
      { group: 'content', method: 'GET', path: '/api/v1/manhwa/details?url=...&sourceId=...', description: 'تفاصيل المانهوا مع الفصول ومفتاح التعليقات' },
      { group: 'content', method: 'GET', path: '/api/v1/manhwa/chapter?url=...&sourceId=...', description: 'صفحات صور الفصل بروابط جاهزة للعرض' },
      { group: 'content', method: 'GET', path: '/api/v1/anime/home', description: 'أحدث الأنميات وأحدث الحلقات' },
      { group: 'content', method: 'GET', path: '/api/v1/anime/list?page=1', description: 'قائمة الأنمي مع التصفح بالصفحات' },
      { group: 'content', method: 'GET', path: '/api/v1/anime/search?q=...', description: 'بحث مباشر في الأنمي' },
      { group: 'content', method: 'GET', path: '/api/v1/anime/details?url=...', description: 'تفاصيل الأنمي والحلقات ومفتاح التعليقات' },
      { group: 'content', method: 'GET', path: '/api/v1/anime/episode/servers?url=...', description: 'سيرفرات المشاهدة المباشرة وروابط التحميل للحلقة' },
      { group: 'content', method: 'GET', path: '/api/v1/movies/list?cat=english-movies2&page=1', description: 'قائمة الأفلام وتفاصيلها والبحث' },
      { group: 'community', method: 'GET', path: '/api/v1/announcements', description: 'الإعلانات النشطة (العادية والمنبثقة)' },
      { group: 'community', method: 'GET', path: '/api/v1/notifications/news', description: 'أخبار الموقع المجمعة' },
      { group: 'community', method: 'GET', path: '/api/v1/hidden-works', description: 'قائمة الأعمال المخفية من الإدارة' },
      { group: 'community', method: 'GET', path: '/api/v1/comments?workKey=...', description: 'التعليقات الخاصة بالعمل فقط' },
      { group: 'community', method: 'POST', path: '/api/v1/comments', auth: 'Bearer', description: 'إضافة تعليق على عمل لمستخدم غوغل' },
      { group: 'community', method: 'DELETE', path: '/api/v1/comments/:id', auth: 'Bearer', description: 'حذف تعليق (لصاحب التعليق أو المدير)' },
      { group: 'admin', method: 'POST', path: '/api/v1/admin/announcements', auth: 'Admin Bearer', description: 'نشر إعلان عادي أو منبثق (للمدير فقط)' },
      { group: 'admin', method: 'DELETE', path: '/api/v1/admin/announcements/:id', auth: 'Admin Bearer', description: 'حذف إعلان (للمدير فقط)' },
      { group: 'admin', method: 'POST', path: '/api/v1/admin/hidden-works', auth: 'Admin Bearer', description: 'إخفاء عمل من الموقع (للمدير فقط)' },
      { group: 'admin', method: 'DELETE', path: '/api/v1/admin/hidden-works/:id', auth: 'Admin Bearer', description: 'إعادة إظهار عمل (للمدير فقط)' },
    ],
  };
}

export function createPublicApiRouter(): express.Router {
  const router = express.Router();

  // CORS handling differentiating public vs authenticated routes
  router.use((req, res, next) => {
    const needsAuthCors =
      isAuthenticatedApiPath(req.path) ||
      (req.path.startsWith('/comments') && req.method !== 'GET' && req.method !== 'HEAD');
    const handled = needsAuthCors
      ? applyAuthenticatedCors(req, res)
      : applyPublicCors(req, res);
    if (handled) return;
    next();
  });

  // 1. API Directory
  router.get('/', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    res.json(buildApiDirectoryPayload(baseUrl));
  });

  // 2. Design System JSON & Standalone CSS
  router.get('/design', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    res.json({ ok: true, design: buildDesignSystemPayload(baseUrl) });
  });

  router.get('/design/css', async (_req, res) => {
    const css = await buildStandaloneDesignCss();
    res.setHeader('Content-Type', 'text/css; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(css);
  });

  // 3. Complete UI Blueprint JSON
  router.get('/ui', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    res.json({ ok: true, ui: buildUiBlueprintPayload(baseUrl) });
  });

  // 4. Auth Public Config
  router.get('/auth/config', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    res.json({
      ok: true,
      auth: {
        provider: 'google',
        loginPopupUrl: `${baseUrl}/auth/popup`,
        verifyUrl: `${baseUrl}/api/v1/auth/verify`,
        refreshUrl: `${baseUrl}/api/v1/auth/refresh`,
        tokenHeader: 'Authorization: Bearer <idToken>',
        firebaseWebConfig: {
          apiKey: firebaseConfig.apiKey,
          authDomain: firebaseConfig.authDomain,
          projectId: firebaseConfig.projectId,
          appId: firebaseConfig.appId,
          storageBucket: firebaseConfig.storageBucket,
          messagingSenderId: firebaseConfig.messagingSenderId,
          oAuthClientId: firebaseConfig.oAuthClientId,
        },
      },
    });
  });

  // 5. All-in-One Bootstrap Endpoint (/api/v1/bootstrap & /api/v1/all)
  const handleBootstrap = async (req: express.Request, res: express.Response) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const includeFeed = req.query.include !== 'none';
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';

    try {
      const [announcements, hiddenWorks, rawFeed] = await Promise.all([
        getAnnouncementsCached(fresh),
        getHiddenWorksCached(fresh),
        includeFeed ? getFeedCached(fresh).catch(() => null) : Promise.resolve(null),
      ]);

      const filteredFeed = rawFeed
        ? absolutizePayload(filterFeedByHiddenWorks(rawFeed, hiddenWorks), baseUrl)
        : null;

      const news = getSiteNewsItems(new Set(), new Set(), announcements);

      res.json({
        ok: true,
        apiVersion: '1.0.0',
        baseUrl,
        generatedAt: new Date().toISOString(),
        design: buildDesignSystemPayload(baseUrl),
        ui: buildUiBlueprintPayload(baseUrl),
        auth: {
          provider: 'google',
          loginPopupUrl: `${baseUrl}/auth/popup`,
          verifyUrl: `${baseUrl}/api/v1/auth/verify`,
          refreshUrl: `${baseUrl}/api/v1/auth/refresh`,
          firebaseWebConfig: {
            apiKey: firebaseConfig.apiKey,
            authDomain: firebaseConfig.authDomain,
            projectId: firebaseConfig.projectId,
            appId: firebaseConfig.appId,
            storageBucket: firebaseConfig.storageBucket,
            messagingSenderId: firebaseConfig.messagingSenderId,
            oAuthClientId: firebaseConfig.oAuthClientId,
          },
        },
        announcements,
        news,
        hiddenWorks,
        feed: filteredFeed,
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Bootstrap failed' });
    }
  };

  router.get('/bootstrap', handleBootstrap);
  router.get('/all', handleBootstrap);

  // 6. Token Verification & Refresh
  router.post('/auth/verify', async (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const bodyToken = clampStr(req.body?.idToken, 8192);
    const token = headerToken || bodyToken;
    if (!token) {
      return res.status(400).json({ ok: false, error: 'idToken is required' });
    }
    try {
      const user = await verifyFirebaseIdToken(token);
      return res.json({ ok: true, user });
    } catch (err: any) {
      return res.status(401).json({ ok: false, error: err?.message || 'Invalid token' });
    }
  });

  router.post('/auth/refresh', async (req, res) => {
    try {
      const refreshToken = clampStr(req.body?.refreshToken, 4096);
      if (!refreshToken) {
        return res.status(400).json({ ok: false, error: 'refreshToken is required' });
      }
      const result = await refreshFirebaseIdToken(refreshToken);
      return res.json({ ok: true, ...result });
    } catch (err: any) {
      return res.status(401).json({ ok: false, error: err?.message || 'Failed refreshing token' });
    }
  });

  // 7. Authenticated User Cloud Data Bundle & Mutations (/api/v1/me/*)
  router.get('/me/bundle', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    try {
      const [profileDoc, prefsDoc, readingListDocs, historyDocs, watchedDocs] = await Promise.all([
        getFirestoreDocRest(`users/${user.uid}`, token).catch(() => null),
        getFirestoreDocRest(`users/${user.uid}/preferences/site`, token).catch(() => null),
        runFirestoreStructuredQuery({
          parentPath: `users/${user.uid}`,
          collectionId: 'readingList',
          where: { field: 'uid', op: 'EQUAL', value: { stringValue: user.uid } },
          limitCount: 200,
          idToken: token,
        }).catch(() => []),
        runFirestoreStructuredQuery({
          parentPath: `users/${user.uid}`,
          collectionId: 'history',
          where: { field: 'uid', op: 'EQUAL', value: { stringValue: user.uid } },
          limitCount: 100,
          idToken: token,
        }).catch(() => []),
        runFirestoreStructuredQuery({
          parentPath: `users/${user.uid}`,
          collectionId: 'watchedEpisodes',
          where: { field: 'uid', op: 'EQUAL', value: { stringValue: user.uid } },
          limitCount: 250,
          idToken: token,
        }).catch(() => []),
      ]);

      return res.json({
        ok: true,
        user,
        profile: profileDoc?.data || {
          ...DEFAULT_LOCAL_PROFILE,
          displayName: user.displayName || DEFAULT_LOCAL_PROFILE.displayName,
          avatarUrl: user.photoUrl || '',
        },
        preferences: prefsDoc?.data || DEFAULT_SITE_PREFERENCES,
        readingList: readingListDocs.map((d) => ({ id: d.docId, ...d.data })),
        history: historyDocs.map((d) => ({ id: d.docId, ...d.data })),
        watchedEpisodes: watchedDocs.map((d) => ({ id: d.docId, ...d.data })),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed fetching user bundle' });
    }
  });

  router.put('/me/profile', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body: Partial<LocalProfileData> = req.body || {};
    const accent: ProfileAccent = VALID_ACCENTS.includes(body.accent as ProfileAccent)
      ? (body.accent as ProfileAccent)
      : 'crimson';
    const cardStyle: ProfileCardStyle = VALID_CARD_STYLES.includes(
      body.cardStyle as ProfileCardStyle
    )
      ? (body.cardStyle as ProfileCardStyle)
      : 'clean';

    const rawAvatar = clampStr(body.avatarUrl, 1000);
    const avatarUrl =
      rawAvatar && (rawAvatar.startsWith('https://') || rawAvatar.startsWith('http://'))
        ? rawAvatar
        : '';

    const payload = {
      uid: user.uid,
      displayName: clampStr(body.displayName, 60) || user.displayName || DEFAULT_LOCAL_PROFILE.displayName,
      titleBadge: clampStr(body.titleBadge, 60),
      bio: clampStr(body.bio, 240),
      avatarUrl,
      avatarPresetId: clampStr(body.avatarPresetId, 40) || 'zero-crimson',
      accent,
      cardStyle,
      updatedAt: new Date().toISOString(),
    };

    try {
      const saved = await setFirestoreDocRest(`users/${user.uid}`, payload, token);
      return res.json({ ok: true, profile: saved });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed saving profile' });
    }
  });

  router.put('/me/preferences', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body: Partial<SitePreferences> = req.body || {};
    const themeMode: SiteThemeMode = VALID_THEMES.includes(body.themeMode as SiteThemeMode)
      ? (body.themeMode as SiteThemeMode)
      : 'default';

    const payload = {
      uid: user.uid,
      showAnime: typeof body.showAnime === 'boolean' ? body.showAnime : DEFAULT_SITE_PREFERENCES.showAnime,
      showManhwa: typeof body.showManhwa === 'boolean' ? body.showManhwa : DEFAULT_SITE_PREFERENCES.showManhwa,
      showForeignManhwa:
        typeof body.showForeignManhwa === 'boolean'
          ? body.showForeignManhwa
          : DEFAULT_SITE_PREFERENCES.showForeignManhwa,
      showMovies: typeof body.showMovies === 'boolean' ? body.showMovies : DEFAULT_SITE_PREFERENCES.showMovies,
      themeMode,
      performanceMode: Boolean(body.performanceMode),
      enableNewWorkNotifications:
        typeof body.enableNewWorkNotifications === 'boolean'
          ? body.enableNewWorkNotifications
          : true,
      updatedAt: new Date().toISOString(),
    };

    try {
      const saved = await setFirestoreDocRest(`users/${user.uid}/preferences/site`, payload, token);
      return res.json({ ok: true, preferences: saved });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed saving preferences' });
    }
  });

  router.put('/me/reading-list', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body = req.body || {};
    const manhuaId = clampStr(body.manhuaId, 200);
    if (!manhuaId) {
      return res.status(400).json({ ok: false, error: 'manhuaId is required' });
    }
    const listType = (VALID_LIST_TYPES as readonly string[]).includes(body.listType)
      ? body.listType
      : 'favorite';
    const workType = (VALID_WORK_TYPES as readonly string[]).includes(body.workType)
      ? body.workType
      : 'manhua';
    const docId = toSafeFirestoreId(manhuaId);

    const payload = {
      uid: user.uid,
      manhuaId,
      manhuaTitle: clampStr(body.manhuaTitle, 250) || 'عمل',
      manhuaCover: clampStr(body.manhuaCover, 1000),
      listType,
      workType,
      sourceId: clampStr(body.sourceId, 60),
      sourceUrl: clampStr(body.sourceUrl, 1000),
      addedAt: clampStr(body.addedAt, 64) || new Date().toISOString(),
    };

    try {
      const saved = await setFirestoreDocRest(
        `users/${user.uid}/readingList/${docId}`,
        payload,
        token
      );
      return res.json({ ok: true, item: { id: docId, ...saved } });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed saving reading list item' });
    }
  });

  router.delete('/me/reading-list/:manhuaId', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const manhuaId = clampStr(req.params.manhuaId, 200);
    if (!manhuaId) return res.status(400).json({ ok: false, error: 'manhuaId is required' });
    const docId = toSafeFirestoreId(manhuaId);
    try {
      await deleteFirestoreDocRest(`users/${user.uid}/readingList/${docId}`, token);
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed removing reading list item' });
    }
  });

  router.put('/me/history', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body = req.body || {};
    const manhuaId = clampStr(body.manhuaId, 200);
    const chapterId = clampStr(body.chapterId, 200);
    if (!manhuaId || !chapterId) {
      return res.status(400).json({ ok: false, error: 'manhuaId and chapterId are required' });
    }
    const docId = toSafeFirestoreId(manhuaId);
    const payload = {
      uid: user.uid,
      manhuaId,
      manhuaTitle: clampStr(body.manhuaTitle, 250) || 'عمل',
      manhuaCover: clampStr(body.manhuaCover, 1000),
      chapterId,
      chapterTitle: clampStr(body.chapterTitle, 200) || 'الفصل',
      chapterNumber: Math.max(0, Math.min(100000, Number(body.chapterNumber) || 0)),
      progressPercent: Math.max(0, Math.min(100, Number(body.progressPercent) || 0)),
      pageIndex: Math.max(0, Math.min(5000, Number(body.pageIndex) || 0)),
      lastReadTime: clampStr(body.lastReadTime, 64) || new Date().toISOString(),
    };

    try {
      const saved = await setFirestoreDocRest(`users/${user.uid}/history/${docId}`, payload, token);
      return res.json({ ok: true, item: { id: docId, ...saved } });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed saving history item' });
    }
  });

  router.delete('/me/history/:manhuaId', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const manhuaId = clampStr(req.params.manhuaId, 200);
    const docId = toSafeFirestoreId(manhuaId);
    try {
      await deleteFirestoreDocRest(`users/${user.uid}/history/${docId}`, token);
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed deleting history item' });
    }
  });

  router.put('/me/watched-episodes', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body = req.body || {};
    const key = clampStr(body.key || body.episodeUrl, 400);
    if (!key) return res.status(400).json({ ok: false, error: 'key or episodeUrl is required' });
    const docId = toSafeFirestoreId(key);
    const payload = {
      uid: user.uid,
      key,
      animeUrl: clampStr(body.animeUrl, 1000),
      episodeUrl: clampStr(body.episodeUrl, 1000),
      episodeNumber: Math.max(0, Math.min(100000, Number(body.episodeNumber) || 1)),
      animeTitle: clampStr(body.animeTitle, 250) || 'أنمي',
      watchedAt: clampStr(body.watchedAt, 64) || new Date().toISOString(),
    };

    try {
      const saved = await setFirestoreDocRest(
        `users/${user.uid}/watchedEpisodes/${docId}`,
        payload,
        token
      );
      return res.json({ ok: true, item: { id: docId, ...saved } });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed saving watched episode' });
    }
  });

  // 8. Live Home Feed
  router.get('/feed', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    try {
      const [feed, hiddenWorks] = await Promise.all([
        getFeedCached(fresh),
        getHiddenWorksCached(fresh),
      ]);
      const filtered = filterFeedByHiddenWorks(feed, hiddenWorks);
      return res.json({
        ok: true,
        ...absolutizePayload(filtered, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading feed' });
    }
  });

  // 9. Manhwa Catalog, Search, Details, Chapters
  router.get('/manhwa/list', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const lang = req.query.lang === 'all' ? 'all' : 'ar';
    const page = Math.max(1, Math.min(50, Number(req.query.page) || 1));
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';

    try {
      const [items, hiddenWorks] = await Promise.all([
        lang === 'all'
          ? loadAllCatalogPage(page, undefined, fresh)
          : loadArabicCatalogPage(page, undefined, fresh),
        getHiddenWorksCached(),
      ]);

      const filtered = items.filter(
        (m) =>
          !isWorkHidden(hiddenWorks, {
            kind: 'manhua',
            id: m.id,
            title: m.title,
            sourceUrl: m.sourceUrl,
          })
      );

      return res.json({
        ok: true,
        lang,
        page,
        count: filtered.length,
        items: absolutizePayload(filtered, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading manhwa list' });
    }
  });

  router.get('/manhwa/search', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const q = clampStr(req.query.q, 120);
    if (!q) {
      return res.json({ ok: true, query: '', items: [] });
    }
    try {
      const [items, hiddenWorks] = await Promise.all([
        searchAllCatalogSources(q),
        getHiddenWorksCached(),
      ]);
      const filtered = items.filter(
        (m) =>
          !isWorkHidden(hiddenWorks, {
            kind: 'manhua',
            id: m.id,
            title: m.title,
            sourceUrl: m.sourceUrl,
          })
      );
      return res.json({
        ok: true,
        query: q,
        count: filtered.length,
        items: absolutizePayload(filtered, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Manhwa search failed' });
    }
  });

  router.get('/manhwa/details', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const rawUrl = clampStr(req.query.url, 1500);
    const safeUrl = validateSafeUpstreamUrl(rawUrl);
    if (!safeUrl) {
      return res.status(400).json({ ok: false, error: 'Valid supported source url is required' });
    }
    const sourceId = clampStr(req.query.sourceId, 60);
    const titleHint = clampStr(req.query.title, 200);

    try {
      const src = resolveSourceForManhua(defaultScraperSources, {
        sourceId: sourceId || undefined,
        sourceUrl: safeUrl,
      });
      const [details, hiddenWorks] = await Promise.all([
        scrapeMangaDetails(src, safeUrl, titleHint ? { title: titleHint } : undefined),
        getHiddenWorksCached(),
      ]);

      const hidden = isWorkHidden(hiddenWorks, {
        kind: 'manhua',
        id: details.id,
        title: details.title,
        sourceUrl: details.sourceUrl || safeUrl,
      });

      if (hidden) {
        return res.status(404).json({ ok: false, hidden: true, error: 'Work is hidden by admin' });
      }

      const commentWorkKey = buildCanonicalCommentWorkKey(
        'manhua',
        details.id,
        details.title,
        details.sourceUrl || safeUrl
      );

      return res.json({
        ok: true,
        commentWorkKey,
        manhua: absolutizePayload(details, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading manhwa details' });
    }
  });

  router.get('/manhwa/chapter', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const rawUrl = clampStr(req.query.url, 1500);
    const safeUrl = validateSafeUpstreamUrl(rawUrl);
    if (!safeUrl) {
      return res.status(400).json({ ok: false, error: 'Valid supported chapter url is required' });
    }
    const sourceId = clampStr(req.query.sourceId, 60);

    try {
      const src = resolveSourceForManhua(defaultScraperSources, {
        sourceId: sourceId || undefined,
        sourceUrl: safeUrl,
      });
      const pages = await scrapeChapterPages(src, safeUrl);
      return res.json({
        ok: true,
        chapterUrl: safeUrl,
        sourceId: src.id,
        pages: absolutizePayload(pages, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading chapter pages' });
    }
  });

  // 10. Anime Home, List, Latest Episodes, Search, Details, Servers
  router.get('/anime/home', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    try {
      const [latestSeries, latestEpisodes, hiddenWorks] = await Promise.all([
        fetchLatestSeries(false, fresh),
        fetchLatestEpisodes(fresh),
        getHiddenWorksCached(),
      ]);

      const filterAnime = <T extends { id: string; title: string; sourceUrl?: string }>(list: T[]) =>
        list.filter(
          (a) =>
            !isWorkHidden(hiddenWorks, {
              kind: 'anime',
              id: a.id,
              title: a.title,
              sourceUrl: a.sourceUrl,
            })
        );

      return res.json({
        ok: true,
        latestSeries: absolutizePayload(filterAnime(latestSeries), baseUrl),
        latestEpisodes: absolutizePayload(filterAnime(latestEpisodes), baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading anime home' });
    }
  });

  router.get('/anime/list', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const page = Math.max(1, Math.min(200, Number(req.query.page) || 1));
    try {
      const [result, hiddenWorks] = await Promise.all([
        fetchAnimeListPage(page),
        getHiddenWorksCached(),
      ]);
      const items = result.items.filter(
        (a) =>
          !isWorkHidden(hiddenWorks, {
            kind: 'anime',
            id: a.id,
            title: a.title,
            sourceUrl: a.sourceUrl,
          })
      );
      return res.json({
        ok: true,
        page: result.page,
        totalPages: result.totalPages,
        hasNextPage: result.hasNextPage,
        items: absolutizePayload(items, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading anime list' });
    }
  });

  router.get('/anime/latest-episodes', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    try {
      const [episodes, hiddenWorks] = await Promise.all([
        fetchLatestEpisodes(fresh),
        getHiddenWorksCached(),
      ]);
      const filtered = episodes.filter(
        (a) =>
          !isWorkHidden(hiddenWorks, {
            kind: 'anime',
            id: a.id,
            title: a.title,
            sourceUrl: a.sourceUrl,
          })
      );
      return res.json({
        ok: true,
        items: absolutizePayload(filtered, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading latest episodes' });
    }
  });

  router.get('/anime/search', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const q = clampStr(req.query.q, 120);
    if (!q) return res.json({ ok: true, query: '', items: [] });
    try {
      const [items, hiddenWorks] = await Promise.all([
        searchAnime(q),
        getHiddenWorksCached(),
      ]);
      const filtered = items.filter(
        (a) =>
          !isWorkHidden(hiddenWorks, {
            kind: 'anime',
            id: a.id,
            title: a.title,
            sourceUrl: a.sourceUrl,
          })
      );
      return res.json({
        ok: true,
        query: q,
        items: absolutizePayload(filtered, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Anime search failed' });
    }
  });

  router.get('/anime/details', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const rawUrl = clampStr(req.query.url, 1500);
    const safeUrl = validateSafeUpstreamUrl(rawUrl);
    if (!safeUrl) {
      return res.status(400).json({ ok: false, error: 'Valid supported anime url is required' });
    }
    try {
      const [anime, hiddenWorks] = await Promise.all([
        fetchAnimeDetails(safeUrl),
        getHiddenWorksCached(),
      ]);
      if (!anime) {
        return res.status(404).json({ ok: false, error: 'Anime not found' });
      }
      const hidden = isWorkHidden(hiddenWorks, {
        kind: 'anime',
        id: anime.id,
        title: anime.title,
        sourceUrl: anime.sourceUrl || safeUrl,
      });
      if (hidden) {
        return res.status(404).json({ ok: false, hidden: true, error: 'Work is hidden by admin' });
      }
      const commentWorkKey = buildCanonicalCommentWorkKey(
        'anime',
        anime.id,
        anime.title,
        anime.sourceUrl || safeUrl
      );
      return res.json({
        ok: true,
        commentWorkKey,
        anime: absolutizePayload(anime, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading anime details' });
    }
  });

  router.get('/anime/episode/servers', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const rawUrl = clampStr(req.query.url, 1500);
    const safeUrl = validateSafeUpstreamUrl(rawUrl);
    if (!safeUrl) {
      return res.status(400).json({ ok: false, error: 'Valid supported episode url is required' });
    }
    try {
      const [watchServers, downloadLinks] = await Promise.all([
        fetchWatchServers(safeUrl),
        fetchEpisodeDownloads(safeUrl),
      ]);
      return res.json({
        ok: true,
        episodeUrl: safeUrl,
        watchServers: absolutizePayload(watchServers, baseUrl),
        downloadLinks: absolutizePayload(downloadLinks, baseUrl),
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading episode servers' });
    }
  });

  // 10B. Movies Categories, List, Details & Search
  router.get('/movies/categories', (_req, res) => {
    res.json({ ok: true, categories: MOVIE_CATEGORIES });
  });

  router.get('/movies/list', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const cat = clampStr(req.query.cat, 60) || 'english-movies2';
    const page = Math.max(1, Math.min(50, Number(req.query.page) || 1));
    try {
      const localRes = await fetch(
        `http://127.0.0.1:3000/api/movies/list?cat=${encodeURIComponent(cat)}&page=${page}`
      );
      const data: any = await localRes.json();
      const movies = Array.isArray(data?.movies)
        ? data.movies.map((m: any) => ({
            ...m,
            poster: absolutizeCoverField(String(m.poster || ''), baseUrl),
          }))
        : [];
      return res.json({ ok: Boolean(data?.success), category: cat, page, movies });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading movies list' });
    }
  });

  router.get('/movies/details', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const vid = clampStr(req.query.vid, 120);
    if (!vid) return res.status(400).json({ ok: false, error: 'vid is required' });
    try {
      const localRes = await fetch(
        `http://127.0.0.1:3000/api/movies/details?vid=${encodeURIComponent(vid)}`
      );
      const data: any = await localRes.json();
      const movie = data?.movie
        ? {
            ...data.movie,
            poster: absolutizeCoverField(String(data.movie.poster || ''), baseUrl),
            relatedMovies: Array.isArray(data.movie.relatedMovies)
              ? data.movie.relatedMovies.map((rm: any) => ({
                  ...rm,
                  poster: absolutizeCoverField(String(rm.poster || ''), baseUrl),
                }))
              : [],
          }
        : null;
      return res.json({ ok: Boolean(data?.success && movie), movie });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading movie details' });
    }
  });

  router.get('/movies/search', async (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const q = clampStr(req.query.q, 120);
    if (!q) return res.json({ ok: true, query: '', results: [] });
    try {
      const localRes = await fetch(
        `http://127.0.0.1:3000/api/movies/search?q=${encodeURIComponent(q)}`
      );
      const data: any = await localRes.json();
      const results = Array.isArray(data?.results)
        ? data.results.map((r: any) => ({
            ...r,
            poster: absolutizeCoverField(String(r.poster || ''), baseUrl),
          }))
        : [];
      return res.json({ ok: Boolean(data?.success), query: q, results });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Movie search failed' });
    }
  });

  // 11. Announcements, News & Hidden Works (Public Reads)
  router.get('/announcements', async (req, res) => {
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const announcements = await getAnnouncementsCached(fresh);
    res.json({ ok: true, announcements });
  });

  router.get('/notifications/news', async (req, res) => {
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const announcements = await getAnnouncementsCached(fresh);
    const news = getSiteNewsItems(new Set(), new Set(), announcements);
    res.json({ ok: true, news });
  });

  router.get('/hidden-works', async (req, res) => {
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const hiddenWorks = await getHiddenWorksCached(fresh);
    res.json({ ok: true, hiddenWorks });
  });

  // 12. Work Comments (Read Public, Write/Delete Requires Google Sign-In, Strictly Work-Level Only)
  router.get('/comments', async (req, res) => {
    const workKey = clampStr(req.query.workKey, 250);
    if (!workKey) {
      return res.status(400).json({ ok: false, error: 'workKey is required' });
    }
    if (/:(?:chapter|episode|ep):/i.test(workKey)) {
      return res.status(400).json({
        ok: false,
        error: 'Comments are allowed on works only, not on chapters or episodes',
      });
    }
    try {
      const docs = await runFirestoreStructuredQuery({
        collectionId: 'workComments',
        where: { field: 'workKey', op: 'EQUAL', value: { stringValue: workKey } },
        limitCount: 80,
      });
      const comments = docs
        .map(({ docId, data }) => ({
          id: clampStr(data.id || docId, 128),
          workKey: clampStr(data.workKey, 250),
          workKind: (data.workKind === 'anime' ? 'anime' : 'manhua') as WorkKind,
          workTitle: clampStr(data.workTitle, 250),
          authorUid: clampStr(data.authorUid, 128),
          authorName: clampStr(data.authorName, 60) || 'عضو',
          authorAvatar: clampStr(data.authorAvatar, 1000),
          isAdminAuthor: Boolean(data.isAdminAuthor),
          isSpoiler: Boolean(data.isSpoiler),
          text: clampStr(data.text, 600),
          createdAt: clampStr(data.createdAt, 64) || new Date().toISOString(),
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      return res.json({ ok: true, workKey, comments });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed loading comments' });
    }
  });

  router.post('/comments', requireGoogleUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body = req.body || {};

    const workKey = clampStr(body.workKey, 250);
    const workKind: WorkKind = body.workKind === 'anime' ? 'anime' : 'manhua';
    const workTitle = clampStr(body.workTitle, 250);
    const text = clampStr(body.text, 600);
    const isSpoiler = Boolean(body.isSpoiler);

    if (!workKey || !workTitle || !text) {
      return res.status(400).json({
        ok: false,
        error: 'workKey, workTitle, and text are required',
      });
    }
    if (!workKey.startsWith('manhua:') && !workKey.startsWith('anime:')) {
      return res.status(400).json({ ok: false, error: 'Invalid workKey format' });
    }
    if (/:(?:chapter|episode|ep):/i.test(workKey)) {
      return res.status(400).json({
        ok: false,
        error: 'Comments are allowed on works only, not on chapters or episodes',
      });
    }

    const id = toSafeFirestoreId(`cmt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const rawAvatar = clampStr(body.authorAvatar || user.photoUrl, 1000);
    const authorAvatar =
      rawAvatar && (rawAvatar.startsWith('https://') || rawAvatar.startsWith('http://'))
        ? rawAvatar
        : '';

    const payload = {
      id,
      workKey,
      workKind,
      workTitle,
      authorUid: user.uid,
      authorName: clampStr(body.authorName || user.displayName, 60) || 'عضو Anime Zero',
      authorAvatar,
      isAdminAuthor: Boolean(user.isAdmin),
      isSpoiler,
      text,
      createdAt: new Date().toISOString(),
    };

    try {
      await setFirestoreDocRest(`workComments/${id}`, payload, token);
      return res.status(201).json({ ok: true, comment: payload });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed publishing comment' });
    }
  });

  router.delete('/comments/:id', requireGoogleUser, async (req: AuthedRequest, res) => {
    const token = req.bearerToken!;
    const commentId = clampStr(req.params.id, 128);
    if (!commentId || !/^[a-zA-Z0-9_-]+$/.test(commentId)) {
      return res.status(400).json({ ok: false, error: 'Invalid comment id' });
    }
    try {
      await deleteFirestoreDocRest(`workComments/${commentId}`, token);
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(403).json({ ok: false, error: err?.message || 'Failed deleting comment' });
    }
  });

  // 13. Admin Endpoints (Strictly verified rkieeamne@gmail.com)
  router.post('/admin/announcements', requireAdminUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body = req.body || {};
    const title = clampStr(body.title, 140);
    const textBody = clampStr(body.body, 1200);
    const categoryLabel = clampStr(body.categoryLabel, 40) || 'إعلان الإدارة';
    const displayType = body.displayType === 'popup' ? 'popup' : 'normal';

    if (!title || !textBody) {
      return res.status(400).json({ ok: false, error: 'title and body are required' });
    }

    const id = toSafeFirestoreId(`ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    const payload = {
      id,
      title,
      body: textBody,
      categoryLabel,
      displayType,
      active: true,
      createdByUid: user.uid,
      createdAt: new Date().toISOString(),
    };

    try {
      await setFirestoreDocRest(`siteAnnouncements/${id}`, payload, token);
      cachedAnnouncements = null;
      return res.status(201).json({ ok: true, announcement: payload });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed publishing announcement' });
    }
  });

  router.delete('/admin/announcements/:id', requireAdminUser, async (req: AuthedRequest, res) => {
    const token = req.bearerToken!;
    const id = clampStr(req.params.id, 128);
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return res.status(400).json({ ok: false, error: 'Invalid announcement id' });
    }
    try {
      await deleteFirestoreDocRest(`siteAnnouncements/${id}`, token);
      cachedAnnouncements = null;
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed deleting announcement' });
    }
  });

  router.post('/admin/hidden-works', requireAdminUser, async (req: AuthedRequest, res) => {
    const user = req.apiUser!;
    const token = req.bearerToken!;
    const body = req.body || {};
    const kind: WorkKind = body.kind === 'anime' ? 'anime' : 'manhua';
    const cleanTitle = clampStr(body.title, 250);
    if (!cleanTitle) {
      return res.status(400).json({ ok: false, error: 'title is required' });
    }

    const normalizedTitle = clampStr(normalizeWorkTitleKey(cleanTitle), 250) || cleanTitle.toLowerCase();
    const cleanUrl = clampStr(body.sourceUrl, 1000);
    const normalizedUrl = clampStr(normalizeWorkSourceUrl(cleanUrl), 1000);
    const cleanWorkId = clampStr(body.workId, 200);
    const docId = toSafeFirestoreId(`hide-${kind}-${normalizedUrl || cleanWorkId || normalizedTitle}`);

    const payload: HiddenWorkRecord = {
      id: docId,
      kind,
      workId: cleanWorkId,
      title: cleanTitle,
      normalizedTitle,
      sourceUrl: cleanUrl,
      normalizedUrl,
      coverUrl: clampStr(body.coverUrl, 1000),
      hiddenByUid: user.uid,
      hiddenAt: new Date().toISOString(),
    };

    try {
      await setFirestoreDocRest(`hiddenWorks/${docId}`, payload as unknown as Record<string, unknown>, token);
      cachedHiddenWorks = null;
      return res.status(201).json({ ok: true, hiddenWork: payload });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed hiding work' });
    }
  });

  router.delete('/admin/hidden-works/:id', requireAdminUser, async (req: AuthedRequest, res) => {
    const token = req.bearerToken!;
    const id = clampStr(req.params.id, 128);
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      return res.status(400).json({ ok: false, error: 'Invalid hidden work id' });
    }
    try {
      await deleteFirestoreDocRest(`hiddenWorks/${id}`, token);
      cachedHiddenWorks = null;
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed restoring hidden work' });
    }
  });

  return router;
}

export function registerAuthBridgeAndApiAlias(app: express.Express): void {
  // Discovery alias at GET /api
  app.get('/api', (req, res) => {
    applyPublicCors(req, res);
    if (req.method === 'OPTIONS') return;
    const baseUrl = resolveRequestBaseUrl(req);
    res.json(buildApiDirectoryPayload(baseUrl));
  });
  app.options('/api', (req, res) => {
    applyPublicCors(req, res);
  });

  // Hosted Google Sign-In Popup Bridge for external websites
  app.get('/auth/popup', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const rawOrigin = clampStr(req.query.origin || req.query.targetOrigin, 400);
    const validatedOrigin = rawOrigin ? validateCorsOrigin(rawOrigin) : null;
    if (rawOrigin && !validatedOrigin) {
      return res
        .status(403)
        .type('text/plain; charset=utf-8')
        .send('Origin not allowed for authentication bridge.');
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(renderAuthPopupHtml({ targetOrigin: validatedOrigin, baseUrl }));
  });
}
