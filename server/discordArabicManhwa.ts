import * as cheerio from 'cheerio';
import fs from 'fs/promises';
import type { Firestore } from 'firebase-admin/firestore';

export type ArabicManhwaSourceId = 'azorafly' | 'rocksmanga' | 'despair' | 'mangatuk';

const ALLOWED_ARABIC_MANHWA_SOURCES = new Set<ArabicManhwaSourceId>([
  'azorafly',
  'rocksmanga',
  'despair',
  'mangatuk',
]);

const DEFAULT_SITE_NAME = 'Anime Zero';

const DESPAIR_BASE = 'https://despair-world.com';
const DESPAIR_REST = `${DESPAIR_BASE}/supabase-api/rest/v1`;
const DESPAIR_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkwMzczMDE4LCJleHAiOjE5NDgwNTMwMTh9.xYgAlC_9SuUCdzdff6wBYGWzYFmAI9apP_mk4DCPaVI';

const AZORA_BASE = 'https://azorafly.com';
const ROCKS_BASE = 'https://rocksmanga.com';
const ROCKS_API = 'https://api.rocksmanga.com';
const MANGATUK_BASE = 'https://mangatuk.com';

const STATE_FILE_PATH = '/tmp/az-discord-arabic-manhwa.json';
const FIRESTORE_COLLECTION = 'discord_webhooks';
const FIRESTORE_DOC = 'arabic_manhwa';

const DISCORD_WEBHOOK_RX =
  /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+(?:\?[^\s#]+)?$/;

const META_PLACEHOLDER_RX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|مجهول|قريبا|قريباً|لا يوجد ملخص متوفر\.?|لا يوجد وصف متاح\.?|unknown|n\/a|na|none|null|undefined)$/i;

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface ScrapedWorkCandidate {
  workKey: string;
  sourceId: ArabicManhwaSourceId;
  slug: string;
  postId?: string;
  title: string;
  sourceUrl: string;
  coverUrl: string;
  description: string;
  chapterCount: number | null;
  status?: string;
  genres?: string[];
  latestChapterLabel?: string;
  latestChapterNumber?: number;
  createdAtMs?: number;
}

interface ScrapedChapterCandidate {
  chapterKey: string;
  workKey: string;
  sourceId: ArabicManhwaSourceId;
  slug: string;
  postId?: string;
  title: string;
  sourceUrl: string;
  coverUrl: string;
  description: string;
  chapterCount: number | null;
  chapterNumber?: number;
  chapterLabel: string;
  chapterUrl: string;
  isLocked: boolean;
  genres?: string[];
  status?: string;
  createdAtMs?: number;
}

interface ArabicManhwaDiscordState {
  seeded: boolean;
  seededAt?: number;
  lastSyncAt?: number;
  lastKnownAppUrl?: string;
  knownWorkKeys: string[];
  sentWorkKeys: string[];
  sentChapterKeys: string[];
  lastChapterByWork: Record<string, number>;
  sentWorksCount: number;
  sentChaptersCount: number;
}

export interface DiscordRoomStatus {
  arabicManhwaConfigured: boolean;
  seeded: boolean;
  lastSyncAt: number | null;
  sentWorksCount: number;
  sentChaptersCount: number;
  trackedWorksCount: number;
}

export interface DiscordSyncSummary {
  ok: boolean;
  configured: boolean;
  skipped?: boolean;
  reason?: string;
  dispatchedWorks: number;
  dispatchedChapters: number;
  trackedWorks: number;
}

let inFlightSync: Promise<DiscordSyncSummary> | null = null;
let lastSyncTriggerMs = 0;
let runtimeBaseUrl = '';

function cleanText(raw?: any): string {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || META_PLACEHOLDER_RX.test(cleaned)) return '';
  if (cleaned === 'الملخص' || cleaned.includes('تصفح أقوى الآراء')) return '';
  return cleaned;
}

function truncateText(text: string, maxLen: number): string {
  if (!text) return '';
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function unescapeNextJsonStr(raw: string): string {
  if (!raw) return '';
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return raw
      .replace(/\\"/g, '"')
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .replace(/\\\\/g, '\\');
  }
}

function normalizeHttpsUrl(rawUrl: string, baseUrl: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  try {
    let resolved = trimmed;
    if (resolved.startsWith('//')) {
      resolved = `https:${resolved}`;
    } else if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) {
      resolved = new URL(resolved, baseUrl).href;
    }
    if (resolved.startsWith('http://')) {
      resolved = `https://${resolved.slice('http://'.length)}`;
    }
    const parsed = new URL(resolved);
    if (parsed.protocol !== 'https:') return '';
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.pathname.includes('/api/proxy')
    ) {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

function isValidCoverUrl(url: string): boolean {
  if (!url || !url.startsWith('https://')) return false;
  const lower = url.toLowerCase();
  if (
    lower.includes('family-safe-og') ||
    lower.includes('/api/og-image') ||
    lower.includes('/public/upload/') ||
    /fit=110(?:%2c|,)110/i.test(lower) ||
    /(?:^|[/_-])(logo|favicon|avatar|emote|icon)(?:[._/?-]|$)/i.test(lower)
  ) {
    return false;
  }
  return true;
}

function normalizeWorkKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

function parseIsoMs(val?: any): number | undefined {
  if (!val) return undefined;
  const ms = Date.parse(String(val));
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

function mapStatusLabel(raw?: any): string | undefined {
  const s = cleanText(raw).toLowerCase();
  if (!s) return undefined;
  if (s === 'completed' || s.includes('مكتمل')) return 'مكتمل';
  if (s === 'hiatus' || s === 'on_hold' || s === 'paused' || s.includes('متوقف')) return 'متوقف مؤقتاً';
  if (s === 'ongoing' || s.includes('مستمر')) return 'مستمر';
  return undefined;
}

function getConfiguredWebhookUrl(): string | null {
  const raw = (process.env.DISCORD_ARABIC_MANHWA_WEBHOOK || '').trim();
  if (!raw || !DISCORD_WEBHOOK_RX.test(raw)) {
    return null;
  }
  return raw;
}

export function rememberAppBaseUrl(candidate?: string): void {
  if (!candidate) return;
  const trimmed = candidate.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname !== 'localhost' &&
      parsed.hostname !== '127.0.0.1'
    ) {
      runtimeBaseUrl = `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // Ignore malformed candidate URLs
  }
}

function resolveAppBaseUrl(explicitBaseUrl?: string, state?: ArabicManhwaDiscordState): string {
  const candidates = [
    explicitBaseUrl,
    process.env.APP_URL,
    runtimeBaseUrl,
    state?.lastKnownAppUrl,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim().replace(/\/+$/, '');
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname !== 'localhost' &&
        parsed.hostname !== '127.0.0.1'
      ) {
        return `${parsed.protocol === 'http:' ? 'https:' : parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // Try next candidate
    }
  }
  return '';
}

function buildDirectWorkUrl(appBaseUrl: string, item: { sourceUrl: string; sourceId: ArabicManhwaSourceId; title: string }): string {
  if (!appBaseUrl) return '';
  const params = new URLSearchParams({
    manhua: item.sourceUrl,
    src: item.sourceId,
    title: item.title,
  });
  return `${appBaseUrl}/?${params.toString()}`;
}

function buildDirectChapterUrl(
  appBaseUrl: string,
  item: {
    sourceUrl: string;
    sourceId: ArabicManhwaSourceId;
    title: string;
    chapterUrl: string;
    chapterNumber?: number;
    chapterLabel: string;
  }
): string {
  if (!appBaseUrl) return '';
  const params = new URLSearchParams({
    manhua: item.sourceUrl,
    src: item.sourceId,
    ch: item.chapterNumber !== undefined ? String(item.chapterNumber) : item.chapterLabel,
    chUrl: item.chapterUrl,
    title: item.title,
  });
  return `${appBaseUrl}/?${params.toString()}`;
}

async function fetchJsonSafe<T = any>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept: 'application/json, text/plain, */*',
        ...headers,
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchTextSafe(url: string, headers: Record<string, string> = {}): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': DESKTOP_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ar,en;q=0.9',
        ...headers,
      },
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function emptyState(): ArabicManhwaDiscordState {
  return {
    seeded: false,
    knownWorkKeys: [],
    sentWorkKeys: [],
    sentChapterKeys: [],
    lastChapterByWork: {},
    sentWorksCount: 0,
    sentChaptersCount: 0,
  };
}

let firestoreAvailable = true;

function isFirestoreUnavailableError(err: any): boolean {
  const code = err?.code;
  const msg = String(err?.message || '');
  return (
    code === 5 ||
    code === '5' ||
    code === 'not-found' ||
    code === 7 ||
    code === '7' ||
    code === 'permission-denied' ||
    code === 16 ||
    code === 'unauthenticated' ||
    msg.includes('NOT_FOUND') ||
    msg.includes('does not exist') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('Could not load the default credentials')
  );
}

async function loadState(db: Firestore | null): Promise<ArabicManhwaDiscordState> {
  if (db && firestoreAvailable) {
    try {
      const snap = await db.collection(FIRESTORE_COLLECTION).doc(FIRESTORE_DOC).get();
      if (snap.exists) {
        const data = snap.data() as Partial<ArabicManhwaDiscordState> | undefined;
        if (data) {
          return {
            seeded: Boolean(data.seeded),
            seededAt: typeof data.seededAt === 'number' ? data.seededAt : undefined,
            lastSyncAt: typeof data.lastSyncAt === 'number' ? data.lastSyncAt : undefined,
            lastKnownAppUrl: typeof data.lastKnownAppUrl === 'string' ? data.lastKnownAppUrl : undefined,
            knownWorkKeys: Array.isArray(data.knownWorkKeys) ? data.knownWorkKeys.slice(-1500) : [],
            sentWorkKeys: Array.isArray(data.sentWorkKeys) ? data.sentWorkKeys.slice(-800) : [],
            sentChapterKeys: Array.isArray(data.sentChapterKeys) ? data.sentChapterKeys.slice(-1500) : [],
            lastChapterByWork:
              data.lastChapterByWork && typeof data.lastChapterByWork === 'object'
                ? { ...data.lastChapterByWork }
                : {},
            sentWorksCount: typeof data.sentWorksCount === 'number' ? data.sentWorksCount : 0,
            sentChaptersCount: typeof data.sentChaptersCount === 'number' ? data.sentChaptersCount : 0,
          };
        }
      }
    } catch (err) {
      if (isFirestoreUnavailableError(err)) {
        firestoreAvailable = false;
      }
    }
  }

  try {
    const raw = await fs.readFile(STATE_FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<ArabicManhwaDiscordState>;
    return {
      ...emptyState(),
      ...parsed,
      knownWorkKeys: Array.isArray(parsed.knownWorkKeys) ? parsed.knownWorkKeys.slice(-1500) : [],
      sentWorkKeys: Array.isArray(parsed.sentWorkKeys) ? parsed.sentWorkKeys.slice(-800) : [],
      sentChapterKeys: Array.isArray(parsed.sentChapterKeys) ? parsed.sentChapterKeys.slice(-1500) : [],
      lastChapterByWork:
        parsed.lastChapterByWork && typeof parsed.lastChapterByWork === 'object'
          ? parsed.lastChapterByWork
          : {},
    };
  } catch {
    return emptyState();
  }
}

async function saveState(db: Firestore | null, state: ArabicManhwaDiscordState): Promise<void> {
  const compacted: ArabicManhwaDiscordState = {
    ...state,
    knownWorkKeys: Array.from(new Set(state.knownWorkKeys)).slice(-1500),
    sentWorkKeys: Array.from(new Set(state.sentWorkKeys)).slice(-800),
    sentChapterKeys: Array.from(new Set(state.sentChapterKeys)).slice(-1500),
  };

  try {
    const tmpWritePath = `${STATE_FILE_PATH}.tmp`;
    await fs.writeFile(tmpWritePath, JSON.stringify(compacted), 'utf-8');
    await fs.rename(tmpWritePath, STATE_FILE_PATH);
  } catch {
    // Best-effort tmp persistence
  }

  if (!db || !firestoreAvailable) return;

  try {
    await db.collection(FIRESTORE_COLLECTION).doc(FIRESTORE_DOC).set(compacted, { merge: true });
  } catch (err) {
    if (isFirestoreUnavailableError(err)) {
      firestoreAvailable = false;
      return;
    }
    console.warn('[Discord Arabic Manhwa] Failed persisting state to Firestore:', (err as any)?.message || err);
  }
}

// ---------- Upstream Arabic Manhwa Scrapers (No Mock Data) ----------

async function fetchAzoraFeed(): Promise<{ works: ScrapedWorkCandidate[]; chapters: ScrapedChapterCandidate[] }> {
  const works: ScrapedWorkCandidate[] = [];
  const chapters: ScrapedChapterCandidate[] = [];

  const data = await fetchJsonSafe<any>('https://api.azorafly.com/api/posts?page=1&perPage=35');
  const posts = Array.isArray(data?.posts) ? data.posts : Array.isArray(data?.data) ? data.data : [];

  for (const post of posts) {
    if (!post?.slug) continue;
    const slug = String(post.slug);
    const title = cleanText(post.postTitle || '');
    if (!title || title.length < 2) continue;

    const workKey = `ar:${normalizeWorkKey(title) || slug.toLowerCase()}`;
    const sourceUrl = `${AZORA_BASE}/series/${slug}`;
    const coverUrl = normalizeHttpsUrl(String(post.featuredImage || ''), AZORA_BASE);
    const description = cleanText(post.postContent || '');
    const genres = Array.isArray(post.genres)
      ? post.genres.map((g: any) => cleanText(g?.name)).filter(Boolean).slice(0, 5)
      : [];
    const status = mapStatusLabel(post.seriesStatus);

    const postChapters = Array.isArray(post.chapters) ? post.chapters : [];
    const firstCh = postChapters[0];
    const chNum = firstCh && firstCh.number !== undefined ? Number(firstCh.number) : undefined;
    const countFromApi =
      typeof post._count?.chapters === 'number' && post._count.chapters > 0
        ? post._count.chapters
        : Number.isFinite(chNum) && chNum! > 0
          ? Math.floor(chNum!)
          : null;

    works.push({
      workKey,
      sourceId: 'azorafly',
      slug,
      postId: post.id ? String(post.id) : undefined,
      title,
      sourceUrl,
      coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
      description,
      chapterCount: countFromApi,
      status,
      genres,
      latestChapterLabel: firstCh ? `الفصل ${firstCh.number}` : countFromApi ? `${countFromApi} فصل` : undefined,
      latestChapterNumber: Number.isFinite(chNum) ? chNum : undefined,
      createdAtMs: parseIsoMs(post.createdAt || post.updatedAt),
    });

    if (firstCh?.slug) {
      const chSlug = String(firstCh.slug);
      const chapterUrl = `${AZORA_BASE}/series/${slug}/${chSlug}`;
      const chTitle = cleanText(firstCh.title);
      const isLocked = Boolean(
        firstCh.isPermanentlyLocked === true ||
          Number(firstCh.price) > 0 ||
          Number(firstCh.coins) > 0 ||
          Number(firstCh.price_coins) > 0 ||
          firstCh.isPremium === true ||
          firstCh.is_premium === true
      );
      const label = chTitle ? `الفصل ${firstCh.number} — ${chTitle}` : `الفصل ${firstCh.number}`;

      chapters.push({
        chapterKey: `azorafly:${slug}:${chSlug}`,
        workKey,
        sourceId: 'azorafly',
        slug,
        postId: post.id ? String(post.id) : undefined,
        title,
        sourceUrl,
        coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
        description,
        chapterCount: countFromApi,
        chapterNumber: Number.isFinite(chNum) ? chNum : undefined,
        chapterLabel: label,
        chapterUrl,
        isLocked,
        genres,
        status,
        createdAtMs: parseIsoMs(firstCh.createdAt || post.updatedAt),
      });
    }
  }

  return { works, chapters };
}

async function fetchRocksFeed(): Promise<{ works: ScrapedWorkCandidate[]; chapters: ScrapedChapterCandidate[] }> {
  const works: ScrapedWorkCandidate[] = [];
  const chapters: ScrapedChapterCandidate[] = [];

  const [newData, recentData] = await Promise.all([
    fetchJsonSafe<any>(`${ROCKS_API}/manga?page=1&limit=24&sort=new`),
    fetchJsonSafe<any>(`${ROCKS_API}/manga?page=1&limit=24`),
  ]);

  const seenWorks = new Set<string>();
  const allRows = [
    ...(Array.isArray(newData?.items) ? newData.items : []),
    ...(Array.isArray(recentData?.items) ? recentData.items : []),
  ];

  for (const item of allRows) {
    const slug = String(item.slug || item.id || '').trim();
    const title = cleanText(item.title || '');
    if (!slug || !title || title.length < 2) continue;

    const workKey = `ar:${normalizeWorkKey(title) || slug.toLowerCase()}`;
    const sourceUrl = `${ROCKS_BASE}/manga/${slug}`;
    const coverUrl = normalizeHttpsUrl(String(item.cover_url || ''), ROCKS_API);
    const description = cleanText(item.synopsis || '');
    const latestNum = Number(item.latest_chapter_number);
    const count =
      typeof item.chapters_count === 'number' && item.chapters_count > 0
        ? item.chapters_count
        : Number.isFinite(latestNum) && latestNum > 0
          ? Math.floor(latestNum)
          : null;
    const status = mapStatusLabel(item.status);
    const genres = Array.isArray(item.genres)
      ? item.genres.map((g: any) => cleanText(g?.name || g)).filter(Boolean).slice(0, 5)
      : [];

    if (!seenWorks.has(slug)) {
      seenWorks.add(slug);
      works.push({
        workKey,
        sourceId: 'rocksmanga',
        slug,
        title,
        sourceUrl,
        coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
        description,
        chapterCount: count,
        status,
        genres,
        latestChapterLabel: Number.isFinite(latestNum) && latestNum > 0 ? `الفصل ${latestNum}` : undefined,
        latestChapterNumber: Number.isFinite(latestNum) ? latestNum : undefined,
        createdAtMs: parseIsoMs(item.created_at || item.latest_chapter_at),
      });
    }

    const recentChs = Array.isArray(item.recent_chapters) ? item.recent_chapters : [];
    const latestCh = recentChs[0];
    if (latestCh && latestCh.number !== undefined) {
      const chNum = Number(latestCh.number);
      const chTitle = cleanText(latestCh.title);
      const chapterUrl = `${ROCKS_BASE}/manga/${slug}/chapter/${latestCh.number}`;
      const isLocked = Boolean(latestCh.isLocked || latestCh.is_locked);
      const label = chTitle ? `الفصل ${latestCh.number} — ${chTitle}` : `الفصل ${latestCh.number}`;

      chapters.push({
        chapterKey: `rocksmanga:${slug}:${latestCh.number}`,
        workKey,
        sourceId: 'rocksmanga',
        slug,
        title,
        sourceUrl,
        coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
        description,
        chapterCount: count,
        chapterNumber: Number.isFinite(chNum) ? chNum : undefined,
        chapterLabel: label,
        chapterUrl,
        isLocked,
        genres,
        status,
        createdAtMs: parseIsoMs(latestCh.created_at || item.latest_chapter_at),
      });
    }
  }

  return { works, chapters };
}

async function fetchDespairFeed(): Promise<{ works: ScrapedWorkCandidate[]; chapters: ScrapedChapterCandidate[] }> {
  const works: ScrapedWorkCandidate[] = [];
  const chapters: ScrapedChapterCandidate[] = [];

  const headers = {
    apikey: DESPAIR_ANON_KEY,
    Authorization: `Bearer ${DESPAIR_ANON_KEY}`,
  };

  const [worksRows, chRows] = await Promise.all([
    fetchJsonSafe<any[]>(
      `${DESPAIR_REST}/manga_works?select=id,title_ar,title_en,cover_url,thumbnail_url,synopsis,status,chapters_count,genres,slug,created_at,updated_at&order=created_at.desc&limit=24`,
      headers
    ),
    fetchJsonSafe<any[]>(
      `${DESPAIR_REST}/chapters?select=id,work_id,chapter_number,title,is_free,price_coins,created_at,manga_works(id,title_ar,title_en,cover_url,thumbnail_url,synopsis,status,chapters_count,genres,slug)&order=created_at.desc&limit=32`,
      headers
    ),
  ]);

  if (Array.isArray(worksRows)) {
    for (const row of worksRows) {
      const slug = String(row.slug || row.id || '').trim();
      const title = cleanText(row.title_ar || row.title_en || '');
      if (!slug || !title || title.length < 2) continue;

      const workKey = `ar:${normalizeWorkKey(title) || slug.toLowerCase()}`;
      const sourceUrl = `${DESPAIR_BASE}/manga/${encodeURIComponent(slug)}`;
      const coverUrl = normalizeHttpsUrl(String(row.cover_url || row.thumbnail_url || ''), DESPAIR_BASE);
      const description = cleanText(row.synopsis || '');
      const count = typeof row.chapters_count === 'number' && row.chapters_count > 0 ? row.chapters_count : null;
      const genres = Array.isArray(row.genres)
        ? row.genres.map((g: any) => cleanText(g)).filter(Boolean).slice(0, 5)
        : [];

      works.push({
        workKey,
        sourceId: 'despair',
        slug,
        postId: String(row.id),
        title,
        sourceUrl,
        coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
        description,
        chapterCount: count,
        status: mapStatusLabel(row.status),
        genres,
        latestChapterLabel: count ? `الفصل ${count}` : undefined,
        latestChapterNumber: count || undefined,
        createdAtMs: parseIsoMs(row.created_at || row.updated_at),
      });
    }
  }

  if (Array.isArray(chRows)) {
    for (const row of chRows) {
      const work = row.manga_works;
      if (!work) continue;
      const slug = String(work.slug || work.id || '').trim();
      const title = cleanText(work.title_ar || work.title_en || '');
      if (!slug || !title || title.length < 2) continue;

      const chNum = Number(row.chapter_number);
      const numericCh = Number.isFinite(chNum) ? chNum : 1;
      const workKey = `ar:${normalizeWorkKey(title) || slug.toLowerCase()}`;
      const sourceUrl = `${DESPAIR_BASE}/manga/${encodeURIComponent(slug)}`;
      const chapterUrl = `${DESPAIR_BASE}/read/${encodeURIComponent(slug)}/${encodeURIComponent(String(row.id))}`;
      const coverUrl = normalizeHttpsUrl(String(work.cover_url || work.thumbnail_url || ''), DESPAIR_BASE);
      const description = cleanText(work.synopsis || '');
      const chTitle = cleanText(row.title);
      const count =
        typeof work.chapters_count === 'number' && work.chapters_count > 0
          ? work.chapters_count
          : Number.isFinite(numericCh)
            ? Math.floor(numericCh)
            : null;
      const isLocked =
        row.is_free === false ||
        (typeof row.price_coins === 'number' && row.price_coins > 0);
      const label =
        chTitle && !/^الفصل\s*\d+/i.test(chTitle)
          ? `الفصل ${numericCh} — ${chTitle}`
          : chTitle || `الفصل ${numericCh}`;
      const genres = Array.isArray(work.genres)
        ? work.genres.map((g: any) => cleanText(g)).filter(Boolean).slice(0, 5)
        : [];

      chapters.push({
        chapterKey: `despair:${slug}:${row.id}`,
        workKey,
        sourceId: 'despair',
        slug,
        postId: String(work.id),
        title,
        sourceUrl,
        coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
        description,
        chapterCount: count,
        chapterNumber: numericCh,
        chapterLabel: label,
        chapterUrl,
        isLocked,
        genres,
        status: mapStatusLabel(work.status),
        createdAtMs: parseIsoMs(row.created_at),
      });
    }
  }

  return { works, chapters };
}

async function fetchMangatukFeed(): Promise<{ works: ScrapedWorkCandidate[]; chapters: ScrapedChapterCandidate[] }> {
  const works: ScrapedWorkCandidate[] = [];
  const chapters: ScrapedChapterCandidate[] = [];

  const html = await fetchTextSafe(MANGATUK_BASE);
  if (!html) return { works, chapters };

  const $ = cheerio.load(html);
  const seenSlugs = new Set<string>();

  $('script').each((_, el) => {
    const text = $(el).text();
    if (!text.includes('slug') || !text.includes('coverImage')) return;

    const regex = /\\"slug\\":\\"([^\\"]+)\\",\\"title\\":\\"([^\\"]+)\\"/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const slug = match[1];
      if (!slug || slug.startsWith('chapter-') || /^\d+$/.test(slug) || seenSlugs.has(slug)) {
        continue;
      }

      const pos = match.index;
      const nextSeriesRegex = /\\"slug\\":\\"[^\\"]+\\",\\"title\\":\\"/g;
      nextSeriesRegex.lastIndex = pos + match[0].length;
      const nextSeriesMatch = nextSeriesRegex.exec(text);
      const endPos = nextSeriesMatch ? nextSeriesMatch.index : Math.min(text.length, pos + 4500);
      const sub = text.substring(pos, endPos);

      const title = cleanText(unescapeNextJsonStr(match[2]));
      if (!title || title.length < 2) continue;

      const coverMatch = sub.match(/\\"coverImage\\":\\"([^\\"]+)\\"/);
      const rawCover = coverMatch && !coverMatch[1].includes('family-safe-og') ? coverMatch[1] : '';
      const coverUrl = normalizeHttpsUrl(rawCover, MANGATUK_BASE);

      const descMatch = sub.match(/\\"description\\":\\"((?:[^\\"]|\\\\\\"|\\\\|\\[^"])*)\\"/);
      const description = descMatch ? cleanText(unescapeNextJsonStr(descMatch[1])) : '';

      const statusMatch = sub.match(/\\"status\\":\\"([^\\"]+)\\"/);
      const status = mapStatusLabel(statusMatch?.[1]);

      const createdAtMatch = sub.match(/\\"createdAt\\":\\"([^\\"]+)\\"/);
      const updatedAtMatch = sub.match(/\\"updatedAt\\":\\"([^\\"]+)\\"/);

      const latestMatch = sub.match(
        /\\"latestChapter\\":\{[\s\S]{0,600}?\\"number\\":(\d+(?:\.\d+)?)[\s\S]{0,600}?\\"slug\\":\\"([^\\"]+)\\"(?:[\s\S]{0,400}?\\"title\\":\\"([^\\"]*)\\")?/
      );
      const chNumMatch = latestMatch
        ? latestMatch[1]
        : sub.match(/\\"latestChapter\\":\{[\s\S]{0,400}?\\"number\\":(\d+(?:\.\d+)?)/)?.[1];
      const chNum = chNumMatch ? Number(chNumMatch) : undefined;
      if (chNum !== undefined && chNum >= 10000) continue;

      const latestChSlug = latestMatch?.[2] || '';
      const latestChTitle = latestMatch?.[3] ? cleanText(unescapeNextJsonStr(latestMatch[3])) : '';
      const lockMatch = sub.match(/\\"coinAccess\\":\{\\"locked\\":(true|false)/);
      const isLocked = lockMatch ? lockMatch[1] === 'true' : false;

      seenSlugs.add(slug);
      const workKey = `ar:${normalizeWorkKey(title) || slug.toLowerCase()}`;
      const sourceUrl = `${MANGATUK_BASE}/series/${slug}`;
      const approxCount = Number.isFinite(chNum) && chNum! > 0 ? Math.floor(chNum!) : null;

      works.push({
        workKey,
        sourceId: 'mangatuk',
        slug,
        title,
        sourceUrl,
        coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
        description,
        chapterCount: approxCount,
        status,
        latestChapterLabel: Number.isFinite(chNum) ? `الفصل ${chNum}` : undefined,
        latestChapterNumber: Number.isFinite(chNum) ? chNum : undefined,
        createdAtMs: parseIsoMs(createdAtMatch?.[1] || updatedAtMatch?.[1]),
      });

      if (latestChSlug && Number.isFinite(chNum)) {
        const chapterUrl = `${MANGATUK_BASE}/series/${slug}/${latestChSlug}`;
        const label = latestChTitle ? `الفصل ${chNum} — ${latestChTitle}` : `الفصل ${chNum}`;
        chapters.push({
          chapterKey: `mangatuk:${slug}:${latestChSlug}`,
          workKey,
          sourceId: 'mangatuk',
          slug,
          title,
          sourceUrl,
          coverUrl: isValidCoverUrl(coverUrl) ? coverUrl : '',
          description,
          chapterCount: approxCount,
          chapterNumber: chNum,
          chapterLabel: label,
          chapterUrl,
          isLocked,
          status,
          createdAtMs: parseIsoMs(updatedAtMatch?.[1] || createdAtMatch?.[1]),
        });
      }
    }
  });

  return { works, chapters };
}

// ---------- Detail Enrichers (Guarantee real cover, description & chapter count) ----------

async function enrichCandidate<T extends {
  sourceId: ArabicManhwaSourceId;
  slug: string;
  postId?: string;
  title: string;
  sourceUrl: string;
  coverUrl: string;
  description: string;
  chapterCount: number | null;
  genres?: string[];
  status?: string;
}>(item: T): Promise<T> {
  const needsCover = !isValidCoverUrl(item.coverUrl);
  const needsDesc = !cleanText(item.description);
  const needsCount = !item.chapterCount || item.chapterCount <= 0;

  if (!needsCover && !needsDesc && !needsCount) {
    return item;
  }

  try {
    if (item.sourceId === 'azorafly') {
      const html = await fetchTextSafe(item.sourceUrl);
      if (html) {
        const $ = cheerio.load(html);
        if (needsCover) {
          const candidates = [
            $('img[src*="/upload/series/featured/"]').first().attr('src'),
            $('img[src*="storage.azorafly.com"]').first().attr('src'),
            $('meta[property="og:image"]').attr('content'),
          ];
          for (const c of candidates) {
            const norm = normalizeHttpsUrl(c || '', AZORA_BASE);
            if (isValidCoverUrl(norm)) {
              item.coverUrl = norm;
              break;
            }
          }
        }
        if (needsDesc) {
          const postContentMatch = html.match(/postContent:"((?:[^"\\]|\\.)*)"/);
          const rawDesc = postContentMatch
            ? postContentMatch[1].replace(/\\"/g, '"').replace(/\\n/g, '\n')
            : $('meta[property="og:description"]').attr('content') || '';
          const cleaned = cleanText(rawDesc);
          if (cleaned) item.description = cleaned;
        }
        if (needsCount) {
          const idMatch = html.match(/post:\$R\[\d+\]=\{id:(\d+),/) || html.match(/&quot;postId&quot;:\[0,(\d+)\]/);
          const resolvedId = item.postId || idMatch?.[1];
          if (resolvedId) {
            const chJson = await fetchJsonSafe<any>(
              `https://api.azorafly.com/api/chapters?postId=${encodeURIComponent(resolvedId)}&skip=0&take=5&order=desc`
            );
            const total =
              chJson?.total ??
              chJson?.post?._count?.chapters ??
              (Array.isArray(chJson?.chapters) ? chJson.chapters.length : 0);
            if (typeof total === 'number' && total > 0) {
              item.chapterCount = total;
            }
          }
        }
      }
    } else if (item.sourceId === 'rocksmanga') {
      const [detailJson, chJson] = await Promise.all([
        fetchJsonSafe<any>(`${ROCKS_API}/manga/${encodeURIComponent(item.slug)}`),
        needsCount
          ? fetchJsonSafe<any>(`${ROCKS_API}/manga/${encodeURIComponent(item.slug)}/chapters?limit=1000`)
          : Promise.resolve(null),
      ]);
      const info = detailJson?.manga || detailJson;
      if (info) {
        if (needsCover && info.cover_url) {
          const norm = normalizeHttpsUrl(String(info.cover_url), ROCKS_API);
          if (isValidCoverUrl(norm)) item.coverUrl = norm;
        }
        if (needsDesc && info.synopsis) {
          const cleaned = cleanText(info.synopsis);
          if (cleaned) item.description = cleaned;
        }
        if (!item.status && info.status) item.status = mapStatusLabel(info.status);
        if ((!item.genres || item.genres.length === 0) && Array.isArray(info.genres)) {
          item.genres = info.genres.map((g: any) => cleanText(g?.name || g)).filter(Boolean).slice(0, 5);
        }
        if (needsCount && typeof info.chapters_count === 'number' && info.chapters_count > 0) {
          item.chapterCount = info.chapters_count;
        }
      }
      if ((!item.chapterCount || item.chapterCount <= 0) && Array.isArray(chJson?.chapters) && chJson.chapters.length > 0) {
        item.chapterCount = chJson.chapters.length;
      }
    } else if (item.sourceId === 'despair') {
      const headers = {
        apikey: DESPAIR_ANON_KEY,
        Authorization: `Bearer ${DESPAIR_ANON_KEY}`,
      };
      const rows = await fetchJsonSafe<any[]>(
        `${DESPAIR_REST}/manga_works?or=(slug.eq.${encodeURIComponent(item.slug)},id.eq.${encodeURIComponent(item.slug)})&select=id,synopsis,cover_url,thumbnail_url,chapters_count,status,genres&limit=1`,
        headers
      );
      const work = rows?.[0];
      if (work) {
        if (needsCover) {
          const norm = normalizeHttpsUrl(String(work.cover_url || work.thumbnail_url || ''), DESPAIR_BASE);
          if (isValidCoverUrl(norm)) item.coverUrl = norm;
        }
        if (needsDesc && work.synopsis) {
          const cleaned = cleanText(work.synopsis);
          if (cleaned) item.description = cleaned;
        }
        if (needsCount && typeof work.chapters_count === 'number' && work.chapters_count > 0) {
          item.chapterCount = work.chapters_count;
        }
      }
    } else if (item.sourceId === 'mangatuk') {
      const html = await fetchTextSafe(item.sourceUrl);
      if (html) {
        const $ = cheerio.load(html);
        $('script[type="application/ld+json"]').each((_, el) => {
          try {
            const parsed = JSON.parse($(el).text() || '{}');
            const list = Array.isArray(parsed) ? parsed : [parsed];
            for (const node of list) {
              if (node?.['@type'] === 'ComicSeries' || node?.['@type'] === 'Book') {
                if (needsDesc && node.description) {
                  const cleaned = cleanText(node.description);
                  if (cleaned) item.description = cleaned;
                }
                if ((!item.genres || item.genres.length === 0) && Array.isArray(node.genre)) {
                  item.genres = node.genre.map((g: any) => cleanText(g)).filter(Boolean).slice(0, 5);
                }
              }
            }
          } catch {
            // Ignore invalid JSON-LD
          }
        });

        const escapedSlug = item.slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        let seriesId = '';
        const chNumbers = new Set<number>();

        $('script').each((_, el) => {
          const text = $(el).text() || '';
          if (!seriesId) {
            const idMatch = text.match(new RegExp(`\\\\"id\\\\":\\\\"([^\\\\"]+)\\\\",\\\\"slug\\\\":\\\\"${escapedSlug}\\\\"`));
            if (idMatch?.[1]) seriesId = idMatch[1];
          }
          if (needsDesc && !item.description) {
            const idx = text.indexOf(`\\"slug\\":\\"${item.slug}\\"`);
            if (idx !== -1) {
              const slice = text.slice(Math.max(0, idx - 120), Math.min(text.length, idx + 3200));
              const descMatch = slice.match(/\\"description\\":\\"((?:[^\\"]|\\.)*)\\"/);
              if (descMatch?.[1]) {
                const cleaned = cleanText(unescapeNextJsonStr(descMatch[1]));
                if (cleaned) item.description = cleaned;
              }
              if (needsCover) {
                const covMatch = slice.match(/\\"coverImage\\":\\"([^\\"]+)\\"/);
                if (covMatch?.[1]) {
                  const norm = normalizeHttpsUrl(covMatch[1], MANGATUK_BASE);
                  if (isValidCoverUrl(norm)) item.coverUrl = norm;
                }
              }
            }
          }
          if (seriesId) {
            const escapedSid = seriesId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const numRx = new RegExp(`\\\\"seriesId\\\\":\\\\"${escapedSid}\\\\"[\\s\\S]{0,600}?\\\\"number\\\\":\\"?(\\d+(?:\\.\\d+)?)\\"?`, 'g');
            let nm: RegExpExecArray | null;
            while ((nm = numRx.exec(text)) !== null) {
              const n = parseFloat(nm[1]);
              if (Number.isFinite(n) && n < 10000) chNumbers.add(n);
            }
          }
        });

        if (needsCover && !isValidCoverUrl(item.coverUrl)) {
          const og = normalizeHttpsUrl($('meta[property="og:image"]').attr('content') || '', MANGATUK_BASE);
          if (isValidCoverUrl(og)) item.coverUrl = og;
        }
        if (needsDesc && !item.description) {
          const ogDesc = cleanText(
            $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || ''
          );
          if (ogDesc && !ogDesc.includes('مانجاتك')) item.description = ogDesc;
        }
        if (needsCount && chNumbers.size > 0) {
          item.chapterCount = chNumbers.size;
        }
      }
    }
  } catch {
    // Enrichment best-effort
  }

  return item;
}

// ---------- Discord Webhook Sender ----------

async function sendDiscordPayload(webhookUrl: string, payload: Record<string, any>): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12000),
      });

      if (res.status === 429) {
        const retryJson = await res.json().catch(() => ({} as any));
        const waitMs = Math.min(8000, Math.ceil((Number(retryJson?.retry_after) || 2) * 1000) + 250);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.warn(`[Discord Arabic Manhwa] Webhook returned HTTP ${res.status}: ${errBody.slice(0, 180)}`);
        return false;
      }

      return true;
    } catch (err: any) {
      console.warn('[Discord Arabic Manhwa] Webhook send error:', err?.message || err);
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
      }
    }
  }
  return false;
}

function buildNewWorkDiscordPayload(work: ScrapedWorkCandidate, appBaseUrl: string): Record<string, any> | null {
  if (!isValidCoverUrl(work.coverUrl) || !work.title) return null;
  const directUrl = buildDirectWorkUrl(appBaseUrl, work);
  if (!directUrl) return null;

  const cleanDesc = cleanText(work.description);
  const synopsisBlock = cleanDesc
    ? truncateText(cleanDesc, 650)
    : 'عمل مانهوا عربي جديد متاح الآن للقراءة عبر الموقع.';

  const countText =
    work.chapterCount && work.chapterCount > 0 ? `${work.chapterCount} فصل` : 'قيد التحديث';

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: '📚 عدد الفصول', value: countText, inline: true },
    { name: '🌐 الموقع', value: DEFAULT_SITE_NAME, inline: true },
  ];

  if (work.status) {
    fields.push({ name: '📌 الحالة', value: work.status, inline: true });
  }
  if (work.genres && work.genres.length > 0) {
    fields.push({ name: '🏷️ التصنيفات', value: work.genres.join(' • '), inline: false });
  }

  fields.push({
    name: '🔗 الرابط المباشر',
    value: `[اضغط هنا لفتح العمل في الموقع](${directUrl})`,
    inline: false,
  });

  const embed: Record<string, any> = {
    title: `✨ عمل مانهوا عربي جديد: ${work.title}`,
    url: directUrl,
    description: synopsisBlock,
    color: 0xdc2626,
    fields,
    image: { url: work.coverUrl },
    footer: {
      text: 'Anime Zero • روم المانهوا العربية',
    },
    timestamp: new Date(work.createdAtMs || Date.now()).toISOString(),
  };

  return {
    username: 'Anime Zero • مانهوا عربية',
    embeds: [embed],
  };
}

function buildNewChapterDiscordPayload(ch: ScrapedChapterCandidate, appBaseUrl: string): Record<string, any> | null {
  if (!isValidCoverUrl(ch.coverUrl) || !ch.title) return null;
  const directChapterUrl = buildDirectChapterUrl(appBaseUrl, ch);
  const directWorkUrl = buildDirectWorkUrl(appBaseUrl, ch);
  if (!directChapterUrl || !directWorkUrl) return null;

  const cleanDesc = cleanText(ch.description);
  const synopsisBlock = cleanDesc
    ? truncateText(cleanDesc, 520)
    : 'فصل جديد صدر الآن لهذا العمل العربي — افتح الرابط المباشر للقراءة.';

  const countText =
    ch.chapterCount && ch.chapterCount > 0 ? `${ch.chapterCount} فصل` : 'قيد التحديث';

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: '🆕 الفصل الصادر', value: ch.chapterLabel, inline: true },
    { name: '📚 إجمالي الفصول', value: countText, inline: true },
    { name: '🌐 الموقع', value: DEFAULT_SITE_NAME, inline: true },
  ];

  if (ch.isLocked) {
    fields.push({ name: '🔐 الحالة', value: 'فصل مقفل / عملات', inline: true });
  }

  fields.push({
    name: '🔗 روابط القراءة المباشرة',
    value: `[اقرأ الفصل مباشرة الآن](${directChapterUrl})  •  [صفحة العمل](${directWorkUrl})`,
    inline: false,
  });

  const embed: Record<string, any> = {
    title: `📖 ${ch.title} — ${ch.chapterLabel}`,
    url: directChapterUrl,
    description: synopsisBlock,
    color: 0xea580c,
    fields,
    image: { url: ch.coverUrl },
    footer: {
      text: 'Anime Zero • تحديثات الفصول العربية',
    },
    timestamp: new Date(ch.createdAtMs || Date.now()).toISOString(),
  };

  return {
    username: 'Anime Zero • مانهوا عربية',
    embeds: [embed],
  };
}

// ---------- Main Sync Orchestrator ----------

export async function getArabicManhwaDiscordStatus(db: Firestore | null): Promise<DiscordRoomStatus> {
  const webhookUrl = getConfiguredWebhookUrl();
  const state = await loadState(db);
  return {
    arabicManhwaConfigured: Boolean(webhookUrl),
    seeded: state.seeded,
    lastSyncAt: state.lastSyncAt || null,
    sentWorksCount: state.sentWorksCount || 0,
    sentChaptersCount: state.sentChaptersCount || 0,
    trackedWorksCount: state.knownWorkKeys.length,
  };
}

export async function syncArabicManhwaToDiscord(
  db: Firestore | null,
  options: { appBaseUrl?: string; minCooldownMs?: number } = {}
): Promise<DiscordSyncSummary> {
  const webhookUrl = getConfiguredWebhookUrl();
  if (!webhookUrl) {
    return {
      ok: true,
      configured: false,
      skipped: true,
      reason: 'webhook_not_configured',
      dispatchedWorks: 0,
      dispatchedChapters: 0,
      trackedWorks: 0,
    };
  }

  const now = Date.now();
  const minCooldownMs = options.minCooldownMs ?? 45_000;
  if (inFlightSync) {
    return inFlightSync;
  }
  if (now - lastSyncTriggerMs < minCooldownMs) {
    const state = await loadState(db);
    return {
      ok: true,
      configured: true,
      skipped: true,
      reason: 'cooldown',
      dispatchedWorks: 0,
      dispatchedChapters: 0,
      trackedWorks: state.knownWorkKeys.length,
    };
  }

  lastSyncTriggerMs = now;
  inFlightSync = (async (): Promise<DiscordSyncSummary> => {
    try {
      const state = await loadState(db);
      const appBaseUrl = resolveAppBaseUrl(options.appBaseUrl, state);
      if (appBaseUrl) {
        state.lastKnownAppUrl = appBaseUrl;
      }

      if (!appBaseUrl) {
        // Without a public https URL we cannot generate direct links back to Anime Zero cleanly
        await saveState(db, state);
        return {
          ok: true,
          configured: true,
          skipped: true,
          reason: 'missing_public_app_url',
          dispatchedWorks: 0,
          dispatchedChapters: 0,
          trackedWorks: state.knownWorkKeys.length,
        };
      }

      const [azora, rocks, despair, mangatuk] = await Promise.all([
        fetchAzoraFeed(),
        fetchRocksFeed(),
        fetchDespairFeed(),
        fetchMangatukFeed(),
      ]);

      // Enforce strictly Arabic Manhwa sources only
      const rawWorks = [...azora.works, ...rocks.works, ...despair.works, ...mangatuk.works].filter((w) =>
        ALLOWED_ARABIC_MANHWA_SOURCES.has(w.sourceId)
      );
      const rawChapters = [...azora.chapters, ...rocks.chapters, ...despair.chapters, ...mangatuk.chapters].filter((c) =>
        ALLOWED_ARABIC_MANHWA_SOURCES.has(c.sourceId)
      );

      if (rawWorks.length === 0 && rawChapters.length === 0) {
        return {
          ok: true,
          configured: true,
          skipped: true,
          reason: 'no_upstream_items',
          dispatchedWorks: 0,
          dispatchedChapters: 0,
          trackedWorks: state.knownWorkKeys.length,
        };
      }

      // Deduplicate works per cycle preferring entries with richer metadata/timestamps
      const dedupedWorksMap = new Map<string, ScrapedWorkCandidate>();
      for (const w of rawWorks) {
        const existing = dedupedWorksMap.get(w.workKey);
        if (!existing) {
          dedupedWorksMap.set(w.workKey, w);
        } else {
          if (!existing.coverUrl && w.coverUrl) existing.coverUrl = w.coverUrl;
          if (!existing.description && w.description) existing.description = w.description;
          if ((!existing.chapterCount || existing.chapterCount <= 0) && w.chapterCount) {
            existing.chapterCount = w.chapterCount;
          }
          if ((!existing.createdAtMs || (w.createdAtMs && w.createdAtMs > existing.createdAtMs))) {
            existing.createdAtMs = w.createdAtMs;
          }
        }
      }
      const uniqueWorks = Array.from(dedupedWorksMap.values());

      // Deduplicate chapters by chapterKey
      const dedupedChMap = new Map<string, ScrapedChapterCandidate>();
      for (const ch of rawChapters) {
        if (!dedupedChMap.has(ch.chapterKey)) {
          dedupedChMap.set(ch.chapterKey, ch);
        }
      }
      const uniqueChapters = Array.from(dedupedChMap.values());

      const knownWorkSet = new Set(state.knownWorkKeys);
      const sentWorkSet = new Set(state.sentWorkKeys);
      const sentChapterSet = new Set(state.sentChapterKeys);

      let dispatchedWorks = 0;
      let dispatchedChapters = 0;

      if (!state.seeded) {
        // First-time baseline seeding: post only up to 1 newest Arabic work + 2 newest Arabic chapters
        // while registering all existing catalog works & chapter numbers so no old backlog spams Discord.
        const sortedWorks = [...uniqueWorks]
          .filter((w) => isValidCoverUrl(w.coverUrl))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

        const sortedChapters = [...uniqueChapters]
          .filter((c) => isValidCoverUrl(c.coverUrl))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

        const initialWorksToSend = sortedWorks.slice(0, 1);
        const initialChaptersToSend = sortedChapters.slice(0, 2);

        for (const w of initialWorksToSend) {
          const enriched = await enrichCandidate(w);
          const payload = buildNewWorkDiscordPayload(enriched, appBaseUrl);
          if (payload && (await sendDiscordPayload(webhookUrl, payload))) {
            sentWorkSet.add(enriched.workKey);
            dispatchedWorks++;
            state.sentWorksCount++;
            await new Promise((r) => setTimeout(r, 850));
          }
        }

        for (const ch of initialChaptersToSend) {
          const enriched = await enrichCandidate(ch);
          const payload = buildNewChapterDiscordPayload(enriched, appBaseUrl);
          if (payload && (await sendDiscordPayload(webhookUrl, payload))) {
            sentChapterSet.add(enriched.chapterKey);
            dispatchedChapters++;
            state.sentChaptersCount++;
            await new Promise((r) => setTimeout(r, 850));
          }
        }

        // Seed full baseline of existing works and latest chapter numbers
        for (const w of uniqueWorks) {
          knownWorkSet.add(w.workKey);
          if (w.latestChapterNumber !== undefined) {
            const prev = state.lastChapterByWork[w.workKey] ?? 0;
            if (w.latestChapterNumber > prev) {
              state.lastChapterByWork[w.workKey] = w.latestChapterNumber;
            }
          }
        }
        for (const ch of uniqueChapters) {
          knownWorkSet.add(ch.workKey);
          sentChapterSet.add(ch.chapterKey);
          if (ch.chapterNumber !== undefined) {
            const prev = state.lastChapterByWork[ch.workKey] ?? 0;
            if (ch.chapterNumber > prev) {
              state.lastChapterByWork[ch.workKey] = ch.chapterNumber;
            }
          }
        }

        state.seeded = true;
        state.seededAt = now;
      } else {
        // Subsequent cycles: detect genuinely new works + newly released chapters
        const newWorks = uniqueWorks
          .filter((w) => !knownWorkSet.has(w.workKey) && !sentWorkSet.has(w.workKey))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
          .slice(0, 4);

        for (const w of newWorks) {
          knownWorkSet.add(w.workKey);
          const enriched = await enrichCandidate(w);
          const payload = buildNewWorkDiscordPayload(enriched, appBaseUrl);
          if (payload && (await sendDiscordPayload(webhookUrl, payload))) {
            sentWorkSet.add(enriched.workKey);
            dispatchedWorks++;
            state.sentWorksCount++;
            await new Promise((r) => setTimeout(r, 900));
          }
        }

        // Register all seen works (even if skipped due to cap) so catalog entries stay tracked
        for (const w of uniqueWorks) {
          knownWorkSet.add(w.workKey);
        }

        // Detect newly published chapters (either new chapterKey with higher chapter number than recorded, or brand-new recent chapter)
        const newChapters = uniqueChapters
          .filter((ch) => {
            if (sentChapterSet.has(ch.chapterKey)) return false;
            const lastNum = state.lastChapterByWork[ch.workKey];
            if (ch.chapterNumber !== undefined && lastNum !== undefined) {
              return ch.chapterNumber > lastNum;
            }
            // If we haven't seen a chapter number for this work yet, only treat as new if timestamp is within last 6 hours
            if (ch.createdAtMs && Date.now() - ch.createdAtMs <= 6 * 60 * 60 * 1000) {
              return true;
            }
            return lastNum === undefined && !knownWorkSet.has(ch.workKey);
          })
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
          .slice(0, 5);

        for (const ch of newChapters) {
          const enriched = await enrichCandidate(ch);
          const payload = buildNewChapterDiscordPayload(enriched, appBaseUrl);
          if (payload && (await sendDiscordPayload(webhookUrl, payload))) {
            sentChapterSet.add(enriched.chapterKey);
            if (enriched.chapterNumber !== undefined) {
              const prev = state.lastChapterByWork[enriched.workKey] ?? 0;
              if (enriched.chapterNumber > prev) {
                state.lastChapterByWork[enriched.workKey] = enriched.chapterNumber;
              }
            }
            dispatchedChapters++;
            state.sentChaptersCount++;
            await new Promise((r) => setTimeout(r, 900));
          }
        }

        // Update baseline chapter numbers for tracked chapters
        for (const ch of uniqueChapters) {
          knownWorkSet.add(ch.workKey);
          if (ch.chapterNumber !== undefined) {
            const prev = state.lastChapterByWork[ch.workKey] ?? 0;
            if (ch.chapterNumber > prev) {
              state.lastChapterByWork[ch.workKey] = ch.chapterNumber;
            }
          }
        }
      }

      state.knownWorkKeys = Array.from(knownWorkSet);
      state.sentWorkKeys = Array.from(sentWorkSet);
      state.sentChapterKeys = Array.from(sentChapterSet);
      state.lastSyncAt = Date.now();

      await saveState(db, state);

      return {
        ok: true,
        configured: true,
        dispatchedWorks,
        dispatchedChapters,
        trackedWorks: state.knownWorkKeys.length,
      };
    } catch (err: any) {
      console.warn('[Discord Arabic Manhwa] Sync failed:', err?.message || err);
      return {
        ok: false,
        configured: true,
        reason: 'sync_error',
        dispatchedWorks: 0,
        dispatchedChapters: 0,
        trackedWorks: 0,
      };
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

let workerStarted = false;

export function startDiscordArabicManhwaWorker(db: Firestore | null): void {
  if (workerStarted) return;
  workerStarted = true;

  // Initial check 12 seconds after server boot
  setTimeout(() => {
    void syncArabicManhwaToDiscord(db, { minCooldownMs: 0 });
  }, 12_000);

  // Poll every 3 minutes for newly published Arabic Manhwa works & chapters
  setInterval(() => {
    void syncArabicManhwaToDiscord(db, { minCooldownMs: 120_000 });
  }, 3 * 60 * 1000);
}
