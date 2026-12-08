import * as cheerio from 'cheerio';
import { Anime, Chapter, Manhua } from '../types';
import { getProxiedUrl, proxiedFetch } from '../sources/fetch';
import { getUniqueId } from '../sources/generic';
import { fetchLatestEpisodes, fetchLatestSeries } from './animeScraper';
import { getCanonicalWorkKey, syncNewWorksFromFeed } from './newWorksDetector';

const DESPAIR_BASE = 'https://despair-world.com';
const DESPAIR_REST = `${DESPAIR_BASE}/supabase-api/rest/v1`;
const DESPAIR_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkwMzczMDE4LCJleHAiOjE5NDgwNTMwMTh9.xYgAlC_9SuUCdzdff6wBYGWzYFmAI9apP_mk4DCPaVI';

const AZORA_BASE = 'https://azorafly.com';
const ROCKS_BASE = 'https://rocksmanga.com';
const ROCKS_API = 'https://api.rocksmanga.com';
const MANGATUK_BASE = 'https://mangatuk.com';

const META_PLACEHOLDER_RX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|مجهول|قريبا|قريباً|unknown|n\/a|na|none|null|undefined)$/i;

export interface HomeWorkItem {
  key: string;
  kind: 'manhua' | 'anime';
  title: string;
  coverUrl: string;
  description: string;
  latestLabel?: string;
  isLocked?: boolean;
  timestampMs?: number;
  manhua?: Manhua;
  anime?: Anime;
}

export interface HomeReleaseItem {
  key: string;
  workKey: string;
  kind: 'manhua' | 'anime';
  title: string;
  coverUrl: string;
  releaseLabel: string;
  releaseUrl: string;
  chapterNumber?: number;
  episodeNumber?: number;
  isLocked?: boolean;
  timestampMs?: number;
  manhua?: Manhua;
  latestChapterObj?: Chapter;
  anime?: Anime;
}

export interface HomeLiveFeedResult {
  featuredWorks: HomeWorkItem[];
  latestWorks: HomeWorkItem[];
  latestReleases: HomeReleaseItem[];
  fetchedAt: number;
}

function cleanText(raw?: any): string {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || META_PLACEHOLDER_RX.test(cleaned)) return '';
  return cleaned;
}

function cleanAuthor(raw?: any): string | undefined {
  const s = cleanText(raw);
  if (!s) return undefined;
  const lower = s.toLowerCase();
  if (
    ['azorafly', 'azora manga', 'عزورا مانجا', 'mangatuk', 'مانجاتك', 'rocksmanga', 'rocks manga', 'روكس مانجا', 'despair', 'despair manga', 'ديسبير مانجا'].includes(
      lower
    )
  ) {
    return undefined;
  }
  return s;
}

function makeScrapedManhuaId(sourceId: string, rawId: string): string {
  if (rawId.startsWith(`scr-${sourceId}-`)) return rawId;
  const cleanRaw = rawId.replace(/^scr-/, '');
  return `scr-${sourceId}-${cleanRaw}`;
}

function makeScrapedChapterId(sourceId: string, rawId: string): string {
  if (rawId.startsWith(`ch-${sourceId}-`)) return rawId;
  const cleanRaw = rawId.replace(/^ch-/, '');
  return `ch-${sourceId}-${cleanRaw}`;
}

function parseIsoMs(val?: any): number | undefined {
  if (!val) return undefined;
  const ms = Date.parse(String(val));
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

function normalizeUrl(url: string, baseUrl: string): string {
  if (!url) return '';
  try {
    if (url.startsWith('//')) return `https:${url}`;
    if (url.startsWith('http://')) return url.replace('http://', 'https://');
    if (url.startsWith('https://')) return url;
    return new URL(url, baseUrl).href;
  } catch {
    return url;
  }
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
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

export function formatRelativeArabicTime(timestampMs?: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return diffMin === 1 ? 'منذ دقيقة' : `منذ ${diffMin} د`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return diffHours === 1 ? 'منذ ساعة' : `منذ ${diffHours} س`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return diffDays === 1 ? 'منذ يوم' : `منذ ${diffDays} يوم`;
  const diffMonths = Math.floor(diffDays / 30);
  return diffMonths === 1 ? 'منذ شهر' : `منذ ${diffMonths} شهر`;
}

// ============================================================================
// 1. AZORAFLY (Works + Latest Chapters)
// ============================================================================
async function fetchAzoraflyLive(bypassCache: boolean): Promise<{
  works: HomeWorkItem[];
  releases: HomeReleaseItem[];
}> {
  const works: HomeWorkItem[] = [];
  const releases: HomeReleaseItem[] = [];

  try {
    const res = await proxiedFetch('https://api.azorafly.com/api/posts?page=1&perPage=80', {
      bypassCache,
    });
    if (!res.ok) return { works, releases };
    const data = await res.json();
    const posts: any[] = Array.isArray(data?.posts)
      ? data.posts
      : Array.isArray(data?.data)
        ? data.data
        : [];

    for (const post of posts) {
      if (!post?.slug) continue;
      const title = cleanText(post.postTitle) || post.slug.replace(/-/g, ' ');
      if (!title || title.length < 2) continue;

      const sourceUrl = `${AZORA_BASE}/series/${post.slug}`;
      const manhuaId = makeScrapedManhuaId('azorafly', getUniqueId(sourceUrl));
      const cover = post.featuredImage ? normalizeUrl(String(post.featuredImage), AZORA_BASE) : '';
      const rawDesc = cleanText(post.postContent);
      const description = rawDesc && rawDesc !== 'الملخص' ? rawDesc : '';

      const ch0 = Array.isArray(post.chapters) && post.chapters.length > 0 ? post.chapters[0] : null;
      const latestChapterLabel = ch0
        ? `الفصل ${ch0.number}`
        : post._count?.chapters
          ? `الفصل ${post._count.chapters}`
          : '';

      const createdMs = parseIsoMs(post.createdAt);
      const releaseMs = parseIsoMs(ch0?.createdAt || post.lastChapterAddedAt || post.updatedAt);

      const manhuaShell: Manhua = {
        id: manhuaId,
        title,
        description,
        coverUrl: cover,
        author: cleanAuthor(post.author),
        artist: cleanAuthor(post.artist),
        categories: Array.isArray(post.genres)
          ? post.genres.map((g: any) => cleanText(g?.name)).filter(Boolean)
          : [],
        chapters: [],
        latestChapter: latestChapterLabel,
        sourceUrl,
        sourceId: 'azorafly',
        type: 'manhua',
      };

      works.push({
        key: `manhua:${manhuaId}`,
        kind: 'manhua',
        title,
        coverUrl: cover,
        description,
        latestLabel: latestChapterLabel || undefined,
        timestampMs: createdMs,
        manhua: manhuaShell,
      });

      if (ch0?.slug) {
        const chNum = typeof ch0.number === 'number' ? ch0.number : parseFloat(String(ch0.number ?? '1')) || 1;
        const chUrl = `${AZORA_BASE}/series/${post.slug}/${ch0.slug}`;
        const chTitleSuffix = ch0.title && cleanText(ch0.title) ? ` - ${cleanText(ch0.title)}` : '';
        const releaseLabel = `الفصل ${ch0.number}${chTitleSuffix}`;
        const isLocked = Boolean(
          ch0.isPermanentlyLocked ||
            ch0.price > 0 ||
            ch0.coins > 0 ||
            ch0.price_coins > 0 ||
            ch0.isPremium ||
            ch0.is_premium ||
            ch0.type === 'premium'
        );

        const chapterObj: Chapter = {
          id: makeScrapedChapterId('azorafly', getUniqueId(chUrl)),
          manhuaId,
          chapterNumber: chNum,
          title: releaseLabel,
          releaseDate: ch0.createdAt || '',
          pages: [chUrl],
          views: 0,
          isLocked,
        };

        releases.push({
          key: `rel:azorafly:${post.slug}:${ch0.slug}`,
          workKey: `manhua:${manhuaId}`,
          kind: 'manhua',
          title,
          coverUrl: cover,
          releaseLabel,
          releaseUrl: chUrl,
          chapterNumber: chNum,
          isLocked,
          timestampMs: releaseMs,
          manhua: manhuaShell,
          latestChapterObj: chapterObj,
        });
      }
    }

    // Azorafly API returns lastChapterAddedAt order by default; sort works copy by createdAt DESC
    works.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
  } catch (err) {
    console.warn('[HomeLiveFeed] Azorafly fetch failed:', err);
  }

  return { works, releases };
}

// ============================================================================
// 2. ROCKSMANGA (Newest Works via sort=new + Latest Chapters via default endpoint)
// ============================================================================
async function fetchRocksMangaLive(bypassCache: boolean): Promise<{
  works: HomeWorkItem[];
  releases: HomeReleaseItem[];
}> {
  const works: HomeWorkItem[] = [];
  const releases: HomeReleaseItem[] = [];

  try {
    const [newRes, updatesRes] = await Promise.all([
      proxiedFetch(`${ROCKS_API}/manga?page=1&limit=20&sort=new`, { bypassCache }).catch(() => null),
      proxiedFetch(`${ROCKS_API}/manga?page=1&limit=24`, { bypassCache }).catch(() => null),
    ]);

    if (newRes && newRes.ok) {
      const data = await newRes.json();
      const items: any[] = Array.isArray(data?.items) ? data.items : [];
      for (const item of items) {
        const slug = item.slug || String(item.id || '');
        const title = cleanText(item.title) || slug;
        if (!slug || !title) continue;

        const sourceUrl = `${ROCKS_BASE}/manga/${slug}`;
        const manhuaId = makeScrapedManhuaId('rocksmanga', getUniqueId(sourceUrl));
        const cover = item.cover_url ? normalizeUrl(String(item.cover_url), ROCKS_API) : '';
        const latestLabel = item.latest_chapter_number ? `الفصل ${item.latest_chapter_number}` : '';
        const createdMs = parseIsoMs(item.created_at);

        const manhuaShell: Manhua = {
          id: manhuaId,
          title,
          description: cleanText(item.synopsis),
          coverUrl: cover,
          categories: Array.isArray(item.genres)
            ? item.genres.map((g: any) => cleanText(g?.name || g)).filter(Boolean)
            : [],
          chapters: [],
          latestChapter: latestLabel,
          sourceUrl,
          sourceId: 'rocksmanga',
          type: 'manhua',
        };

        works.push({
          key: `manhua:${manhuaId}`,
          kind: 'manhua',
          title,
          coverUrl: cover,
          description: manhuaShell.description,
          latestLabel: latestLabel || undefined,
          timestampMs: createdMs,
          manhua: manhuaShell,
        });
      }
    }

    if (updatesRes && updatesRes.ok) {
      const data = await updatesRes.json();
      const items: any[] = Array.isArray(data?.items) ? data.items : [];
      for (const item of items) {
        const slug = item.slug || String(item.id || '');
        const title = cleanText(item.title) || slug;
        if (!slug || !title) continue;

        const recent0 = Array.isArray(item.recent_chapters) && item.recent_chapters.length > 0 ? item.recent_chapters[0] : null;
        const chNumRaw = item.latest_chapter_number ?? recent0?.number;
        if (chNumRaw === undefined || chNumRaw === null || chNumRaw === '') continue;

        const sourceUrl = `${ROCKS_BASE}/manga/${slug}`;
        const manhuaId = makeScrapedManhuaId('rocksmanga', getUniqueId(sourceUrl));
        const cover = item.cover_url ? normalizeUrl(String(item.cover_url), ROCKS_API) : '';
        const releaseLabel = `الفصل ${chNumRaw}`;
        const chUrl = `${ROCKS_BASE}/manga/${slug}/chapter/${chNumRaw}`;
        const chNum = parseFloat(String(chNumRaw)) || 1;
        const releaseMs = parseIsoMs(item.latest_chapter_at || recent0?.created_at || item.updated_at);
        const isLocked = Boolean(recent0?.isLocked || recent0?.is_locked);

        const manhuaShell: Manhua = {
          id: manhuaId,
          title,
          description: cleanText(item.synopsis),
          coverUrl: cover,
          categories: [],
          chapters: [],
          latestChapter: releaseLabel,
          sourceUrl,
          sourceId: 'rocksmanga',
          type: 'manhua',
        };

        const chapterObj: Chapter = {
          id: makeScrapedChapterId('rocksmanga', getUniqueId(chUrl)),
          manhuaId,
          chapterNumber: chNum,
          title: releaseLabel,
          releaseDate: item.latest_chapter_at || recent0?.created_at || '',
          pages: [chUrl],
          views: 0,
          isLocked,
        };

        releases.push({
          key: `rel:rocksmanga:${slug}:${chNumRaw}`,
          workKey: `manhua:${manhuaId}`,
          kind: 'manhua',
          title,
          coverUrl: cover,
          releaseLabel,
          releaseUrl: chUrl,
          chapterNumber: chNum,
          isLocked,
          timestampMs: releaseMs,
          manhua: manhuaShell,
          latestChapterObj: chapterObj,
        });
      }
    }
  } catch (err) {
    console.warn('[HomeLiveFeed] RocksManga fetch failed:', err);
  }

  return { works, releases };
}

// ============================================================================
// 3. DESPAIR (Newest Works via created_at.desc + Latest Chapters via chapters join)
// ============================================================================
async function fetchDespairLive(bypassCache: boolean): Promise<{
  works: HomeWorkItem[];
  releases: HomeReleaseItem[];
}> {
  const works: HomeWorkItem[] = [];
  const releases: HomeReleaseItem[] = [];
  const headers = {
    apikey: DESPAIR_ANON_KEY,
    Authorization: `Bearer ${DESPAIR_ANON_KEY}`,
    Accept: 'application/json',
  };

  try {
    const [worksRes, chaptersRes] = await Promise.all([
      proxiedFetch(
        `${DESPAIR_REST}/manga_works?select=id,title_ar,title_en,cover_url,thumbnail_url,synopsis,status,chapters_count,type,author_or_studio,slug,created_at,updated_at&order=created_at.desc&limit=18`,
        { headers, bypassCache }
      ).catch(() => null),
      proxiedFetch(
        `${DESPAIR_REST}/chapters?select=id,work_id,chapter_number,title,created_at,is_free,price_coins,manga_works(id,title_ar,title_en,slug,cover_url,thumbnail_url,synopsis,author_or_studio)&order=created_at.desc&limit=30`,
        { headers, bypassCache }
      ).catch(() => null),
    ]);

    if (worksRes && worksRes.ok) {
      const rows: any[] = await worksRes.json();
      for (const row of rows || []) {
        const slug = row.slug || row.id;
        if (!slug) continue;
        const title = cleanText(row.title_ar || row.title_en) || slug;
        const sourceUrl = `${DESPAIR_BASE}/manga/${encodeURIComponent(slug)}`;
        const manhuaId = makeScrapedManhuaId('despair', slug);
        const cover = normalizeUrl(row.cover_url || row.thumbnail_url || '', DESPAIR_BASE);
        const latestLabel = row.chapters_count ? `${row.chapters_count} فصل` : '';

        const manhuaShell: Manhua = {
          id: manhuaId,
          title,
          description: cleanText(row.synopsis),
          coverUrl: cover,
          author: cleanAuthor(row.author_or_studio),
          categories: [],
          chapters: [],
          latestChapter: latestLabel,
          sourceUrl,
          sourceId: 'despair',
          type: 'manhua',
        };

        works.push({
          key: `manhua:${manhuaId}`,
          kind: 'manhua',
          title,
          coverUrl: cover,
          description: manhuaShell.description,
          latestLabel: latestLabel || undefined,
          timestampMs: parseIsoMs(row.created_at),
          manhua: manhuaShell,
        });
      }
    }

    if (chaptersRes && chaptersRes.ok) {
      const rows: any[] = await chaptersRes.json();
      const seenWorks = new Set<string>();
      for (const ch of rows || []) {
        const w = ch.manga_works;
        if (!w || !ch.id) continue;
        const workSlug = w.slug || w.id;
        if (!workSlug || seenWorks.has(workSlug)) continue;
        seenWorks.add(workSlug);

        const title = cleanText(w.title_ar || w.title_en) || workSlug;
        const sourceUrl = `${DESPAIR_BASE}/manga/${encodeURIComponent(workSlug)}`;
        const manhuaId = makeScrapedManhuaId('despair', workSlug);
        const cover = normalizeUrl(w.cover_url || w.thumbnail_url || '', DESPAIR_BASE);
        const chNum = typeof ch.chapter_number === 'number' ? ch.chapter_number : parseFloat(String(ch.chapter_number ?? '1')) || 1;
        const rawChTitle = cleanText(ch.title);
        const releaseLabel = rawChTitle
          ? /^(?:الفصل|فصل)/i.test(rawChTitle)
            ? rawChTitle
            : `الفصل ${chNum} - ${rawChTitle}`
          : `الفصل ${chNum}`;
        const chUrl = `${DESPAIR_BASE}/read/${encodeURIComponent(workSlug)}/${encodeURIComponent(ch.id)}`;
        const isLocked = ch.is_free === false || (typeof ch.price_coins === 'number' && ch.price_coins > 0);

        const manhuaShell: Manhua = {
          id: manhuaId,
          title,
          description: cleanText(w.synopsis),
          coverUrl: cover,
          author: cleanAuthor(w.author_or_studio),
          categories: [],
          chapters: [],
          latestChapter: releaseLabel,
          sourceUrl,
          sourceId: 'despair',
          type: 'manhua',
        };

        const chapterObj: Chapter = {
          id: makeScrapedChapterId('despair', String(ch.id)),
          manhuaId,
          chapterNumber: chNum,
          title: releaseLabel,
          releaseDate: ch.created_at || '',
          pages: [chUrl],
          views: 0,
          isLocked,
        };

        releases.push({
          key: `rel:despair:${workSlug}:${ch.id}`,
          workKey: `manhua:${manhuaId}`,
          kind: 'manhua',
          title,
          coverUrl: cover,
          releaseLabel,
          releaseUrl: chUrl,
          chapterNumber: chNum,
          isLocked,
          timestampMs: parseIsoMs(ch.created_at),
          manhua: manhuaShell,
          latestChapterObj: chapterObj,
        });
      }
    }
  } catch (err) {
    console.warn('[HomeLiveFeed] Despair fetch failed:', err);
  }

  return { works, releases };
}

// ============================================================================
// 4. MANGATUK (Homepage Next.js Payload sorted by createdAt & updatedAt)
// ============================================================================
async function fetchMangatukLive(bypassCache: boolean): Promise<{
  works: HomeWorkItem[];
  releases: HomeReleaseItem[];
}> {
  const works: HomeWorkItem[] = [];
  const releases: HomeReleaseItem[] = [];

  try {
    const res = await proxiedFetch(MANGATUK_BASE, { bypassCache });
    if (!res.ok) return { works, releases };
    const html = await res.text();
    const $ = cheerio.load(html);

    const seenSlugs = new Set<string>();

    $('script').each((_, el) => {
      const text = $(el).text();
      if (!text.includes('slug') || !text.includes('coverImage')) return;

      const marker = '\\"slug\\":\\"';
      let cursor = 0;

      while (true) {
        const start = text.indexOf(marker, cursor);
        if (start === -1) break;
        const slugStart = start + marker.length;
        const slugEnd = text.indexOf('\\"', slugStart);
        if (slugEnd === -1) break;

        const slug = text.slice(slugStart, slugEnd);
        cursor = slugEnd + 2;

        if (!slug || slug.startsWith('chapter-') || /^\d+$/.test(slug) || seenSlugs.has(slug)) {
          continue;
        }

        let searchNextFrom = cursor;
        let nextSeriesPos = -1;
        while (true) {
          const candidate = text.indexOf(marker, searchNextFrom);
          if (candidate === -1) break;
          const cStart = candidate + marker.length;
          const cEnd = text.indexOf('\\"', cStart);
          if (cEnd === -1) break;
          const cSlug = text.slice(cStart, cEnd);
          searchNextFrom = cEnd + 2;
          if (cSlug && !cSlug.startsWith('chapter-') && !/^\d+$/.test(cSlug)) {
            nextSeriesPos = candidate;
            break;
          }
        }
        const endPos = nextSeriesPos !== -1 ? Math.min(nextSeriesPos, start + 6000) : Math.min(text.length, start + 6000);
        const sub = text.slice(start, endPos);

        const titleMatch = sub.match(/\\"title\\":\\"((?:[^\\"]|\\\\\\"|\\\\|\\[^"])*)\\"/);
        const coverMatch = sub.match(/\\"coverImage\\":\\"([^\\"]+)\\"/);
        if (!titleMatch || !coverMatch) continue;

        seenSlugs.add(slug);

        const title = cleanText(unescapeNextJsonStr(titleMatch[1])) || slug;
        const coverRaw = coverMatch[1];
        const cover = coverRaw && !coverRaw.includes('family-safe-og') ? normalizeUrl(coverRaw, MANGATUK_BASE) : '';

        const descMatch = sub.match(/\\"description\\":\\"((?:[^\\"]|\\\\\\"|\\\\|\\[^"])*)\\"/);
        let description = descMatch ? cleanText(unescapeNextJsonStr(descMatch[1])) : '';
        if (description.includes('تصفح أقوى الآراء')) description = '';

        const authorMatch = sub.match(/\\"author\\":\\"((?:[^\\"]|\\\\\\"|\\\\|\\[^"])*)\\"/);
        const author = authorMatch ? cleanAuthor(unescapeNextJsonStr(authorMatch[1])) : undefined;

        const createdMatch = sub.match(/\\"createdAt\\":\\"([^\\"]+)\\"/);
        const updatedMatch = sub.match(/\\"updatedAt\\":\\"([^\\"]+)\\"/);
        const createdMs = parseIsoMs(createdMatch?.[1]);
        const updatedMs = parseIsoMs(updatedMatch?.[1]) || createdMs;

        const lcIdx = sub.indexOf('\\"latestChapter\\":{');
        const latestBlock = lcIdx !== -1 ? sub.slice(lcIdx, lcIdx + 1200) : '';
        const latestNumMatch = latestBlock.match(/\\"number\\":(\d+(?:\.\d+)?)/);
        const latestSlugMatch = latestBlock.match(/\\"slug\\":\\"([^\\"]+)\\"/);
        const latestTitleMatch = latestBlock.match(/\\"title\\":\\"((?:[^\\"]|\\\\\\"|\\\\|\\[^"])*)\\"/);

        const latestLabel = latestNumMatch ? `الفصل ${latestNumMatch[1]}` : '';
        const sourceUrl = `${MANGATUK_BASE}/series/${slug}`;
        const manhuaId = makeScrapedManhuaId('mangatuk', slug);

        const coinLocks = [...sub.matchAll(/\\"coinAccess\\":\{\\"locked\\":(true|false)/g)].map((m) => m[1] === 'true');
        const hasLockedChapters = coinLocks.some(Boolean);
        const latestIsLocked = coinLocks.length > 0 ? coinLocks[0] : false;

        const manhuaShell: Manhua = {
          id: manhuaId,
          title,
          description,
          coverUrl: cover,
          author,
          categories: [],
          chapters: [],
          latestChapter: latestLabel,
          sourceUrl,
          sourceId: 'mangatuk',
          type: 'manhua',
          hasLockedChapters,
        };

        works.push({
          key: `manhua:${manhuaId}`,
          kind: 'manhua',
          title,
          coverUrl: cover,
          description,
          latestLabel: latestLabel || undefined,
          timestampMs: createdMs,
          manhua: manhuaShell,
        });

        if (latestSlugMatch && latestNumMatch) {
          const chSlug = latestSlugMatch[1];
          const chNum = parseFloat(latestNumMatch[1]) || 1;
          const chSubTitle = latestTitleMatch ? cleanText(unescapeNextJsonStr(latestTitleMatch[1])) : '';
          const releaseLabel = chSubTitle ? `الفصل ${latestNumMatch[1]} - ${chSubTitle}` : `الفصل ${latestNumMatch[1]}`;
          const chUrl = `${MANGATUK_BASE}/series/${slug}/${chSlug}`;

          const chapterObj: Chapter = {
            id: makeScrapedChapterId('mangatuk', chSlug),
            manhuaId,
            chapterNumber: chNum,
            title: releaseLabel,
            releaseDate: updatedMatch?.[1] || '',
            pages: [chUrl],
            views: 0,
            isLocked: latestIsLocked,
          };

          releases.push({
            key: `rel:mangatuk:${slug}:${chSlug}`,
            workKey: `manhua:${manhuaId}`,
            kind: 'manhua',
            title,
            coverUrl: cover,
            releaseLabel,
            releaseUrl: chUrl,
            chapterNumber: chNum,
            isLocked: latestIsLocked,
            timestampMs: updatedMs,
            manhua: manhuaShell,
            latestChapterObj: chapterObj,
          });
        }
      }
    });

    works.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
    releases.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
  } catch (err) {
    console.warn('[HomeLiveFeed] Mangatuk fetch failed:', err);
  }

  return { works, releases };
}

// ============================================================================
// 5. ANIME (Latest Anime Works + Latest Anime Episodes from 4j.qmeh2db.shop)
// ============================================================================
async function fetchAnimeLive(bypassCache: boolean): Promise<{
  works: HomeWorkItem[];
  releases: HomeReleaseItem[];
}> {
  const [seriesResult, episodesResult] = await Promise.allSettled([
    fetchLatestSeries(false, bypassCache),
    fetchLatestEpisodes(bypassCache),
  ]);

  const seriesList = seriesResult.status === 'fulfilled' ? seriesResult.value : [];
  const episodeList = episodesResult.status === 'fulfilled' ? episodesResult.value : [];

  const works: HomeWorkItem[] = seriesList.map((anime) => ({
    key: `anime:${anime.id}`,
    kind: 'anime',
    title: anime.title,
    coverUrl: anime.coverUrl || anime.rawCoverUrl || '',
    description: anime.description || '',
    latestLabel: anime.animeType || anime.status || 'أنمي',
    anime,
  }));

  const releases: HomeReleaseItem[] = [];
  for (const anime of episodeList) {
    const ep = anime.episodes?.[0];
    if (!ep?.id) continue;
    releases.push({
      key: `rel:anime:${anime.id}:${ep.episodeNumber}:${ep.id}`,
      workKey: `anime:${anime.id}`,
      kind: 'anime',
      title: anime.title,
      coverUrl: anime.coverUrl || anime.rawCoverUrl || '',
      releaseLabel: ep.title || anime.latestEpisode || `الحلقة ${ep.episodeNumber}`,
      releaseUrl: ep.id,
      episodeNumber: ep.episodeNumber,
      anime,
    });
  }

  return { works, releases };
}

// ============================================================================
// MERGE LATEST WORKS & LATEST RELEASES (REAL UPSTREAM ORDER + NO MOCK DATA)
// ============================================================================
function parseWorkChapterHint(label?: string): number {
  if (!label) return 0;
  const nums = label.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return 0;
  let max = 0;
  for (const n of nums) {
    const val = parseFloat(n);
    if (Number.isFinite(val) && val > max && val < 10000) {
      max = val;
    }
  }
  return max;
}

const HOME_SOURCE_PRIORITY: Record<string, number> = {
  azorafly: 4,
  mangatuk: 3,
  despair: 2,
  rocksmanga: 1,
};

function mergeLatestWorks(
  manhwaWorks: HomeWorkItem[],
  animeWorks: HomeWorkItem[]
): HomeWorkItem[] {
  // Sort manhwa works strictly by real upstream created_at / createdAt descending
  const sortedManhwa = [...manhwaWorks].sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));

  // Deduplicate manhwa works smartly so a 0-chapter stub (e.g. Rocksmanga entry with no chapters)
  // never hides a complete work with real chapters from a sibling source.
  const dedupedManhwa: HomeWorkItem[] = [];
  const manhwaIdxByKey = new Map<string, number>();

  for (const item of sortedManhwa) {
    const normKey = `${item.kind}:${normalizeTitleKey(item.title) || item.key}`;
    const existingIdx = manhwaIdxByKey.get(normKey);
    if (existingIdx === undefined) {
      manhwaIdxByKey.set(normKey, dedupedManhwa.length);
      dedupedManhwa.push(item);
      continue;
    }

    const existing = dedupedManhwa[existingIdx];
    const existingHint = parseWorkChapterHint(existing.latestLabel);
    const incomingHint = parseWorkChapterHint(item.latestLabel);
    const existingSrcScore = HOME_SOURCE_PRIORITY[existing.manhua?.sourceId || ''] || 0;
    const incomingSrcScore = HOME_SOURCE_PRIORITY[item.manhua?.sourceId || ''] || 0;

    if (
      (existingHint === 0 && incomingHint > 0) ||
      (!existing.coverUrl && Boolean(item.coverUrl) && incomingHint >= existingHint) ||
      (existingHint > 0 &&
        incomingHint >= existingHint &&
        incomingSrcScore > existingSrcScore &&
        Math.abs((existing.timestampMs || 0) - (item.timestampMs || 0)) < 7 * 86400000)
    ) {
      dedupedManhwa[existingIdx] = {
        ...item,
        timestampMs: Math.max(existing.timestampMs || 0, item.timestampMs || 0) || item.timestampMs,
      };
    }
  }

  // Interleave newest anime works (from "أحدث الأنميات" on upstream) proportionally with timestamped newest manhwa works
  const combined: HomeWorkItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: HomeWorkItem | undefined) => {
    if (!item) return;
    const normKey = `${item.kind}:${normalizeTitleKey(item.title) || item.key}`;
    if (seen.has(normKey)) return;
    seen.add(normKey);
    combined.push(item);
  };

  let mIdx = 0;
  let aIdx = 0;
  while (mIdx < dedupedManhwa.length || aIdx < animeWorks.length) {
    // Take 2 newest manhwa, then 1 newest anime so both streams appear genuinely fresh
    for (let k = 0; k < 2 && mIdx < dedupedManhwa.length; k++) {
      pushUnique(dedupedManhwa[mIdx++]);
    }
    if (aIdx < animeWorks.length) {
      pushUnique(animeWorks[aIdx++]);
    }
  }

  return combined;
}

function mergeLatestReleases(
  manhwaReleases: HomeReleaseItem[],
  animeReleases: HomeReleaseItem[]
): HomeReleaseItem[] {
  // Deduplicate manhwa by work, keeping highest timestamp or higher chapter number
  const manhwaByWork = new Map<string, HomeReleaseItem>();
  for (const rel of manhwaReleases) {
    const key = `${rel.kind}:${normalizeTitleKey(rel.title) || rel.workKey}`;
    const existing = manhwaByWork.get(key);
    if (!existing || (rel.timestampMs || 0) > (existing.timestampMs || 0)) {
      manhwaByWork.set(key, rel);
    }
  }

  const sortedManhwa = Array.from(manhwaByWork.values()).sort(
    (a, b) => (b.timestampMs || 0) - (a.timestampMs || 0)
  );

  // Interleave live anime latest episodes (already in exact newest-first DOM order from upstream)
  const combined: HomeReleaseItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: HomeReleaseItem | undefined) => {
    if (!item) return;
    const normKey = `${item.kind}:${normalizeTitleKey(item.title) || item.workKey}`;
    if (seen.has(normKey)) return;
    seen.add(normKey);
    combined.push(item);
  };

  let mIdx = 0;
  let aIdx = 0;
  while (mIdx < sortedManhwa.length || aIdx < animeReleases.length) {
    for (let k = 0; k < 2 && mIdx < sortedManhwa.length; k++) {
      pushUnique(sortedManhwa[mIdx++]);
    }
    if (aIdx < animeReleases.length) {
      pushUnique(animeReleases[aIdx++]);
    }
  }

  return combined;
}

let cachedInitialFeed: HomeLiveFeedResult | null = null;
let inflightInitialFeedPromise: Promise<HomeLiveFeedResult> | null = null;

export function getCachedHomeLiveFeed(): HomeLiveFeedResult | null {
  return cachedInitialFeed;
}

export async function fetchHomeLiveFeed(options?: {
  bypassCache?: boolean;
}): Promise<HomeLiveFeedResult> {
  const bypassCache = options?.bypassCache ?? true;

  // Deduplicate simultaneous startup calls within a short window
  if (inflightInitialFeedPromise) {
    return inflightInitialFeedPromise;
  }

  const run = (async () => {
    const [azoraRes, rocksRes, despairRes, mangatukRes, animeRes] = await Promise.allSettled([
      fetchAzoraflyLive(bypassCache),
      fetchRocksMangaLive(bypassCache),
      fetchDespairLive(bypassCache),
      fetchMangatukLive(bypassCache),
      fetchAnimeLive(bypassCache),
    ]);

    const azora = azoraRes.status === 'fulfilled' ? azoraRes.value : { works: [], releases: [] };
    const rocks = rocksRes.status === 'fulfilled' ? rocksRes.value : { works: [], releases: [] };
    const despair = despairRes.status === 'fulfilled' ? despairRes.value : { works: [], releases: [] };
    const mangatuk = mangatukRes.status === 'fulfilled' ? mangatukRes.value : { works: [], releases: [] };
    const anime = animeRes.status === 'fulfilled' ? animeRes.value : { works: [], releases: [] };

    const allManhwaWorks = [...azora.works, ...rocks.works, ...despair.works, ...mangatuk.works];
    const allManhwaReleases = [...azora.releases, ...rocks.releases, ...despair.releases, ...mangatuk.releases];

    const latestWorks = mergeLatestWorks(allManhwaWorks, anime.works);
    const latestReleases = mergeLatestReleases(allManhwaReleases, anime.releases);

    // Build an expanded pool (up to 36 diverse works) so HomeView can rotate showcase cards periodically
    const featuredPool: HomeWorkItem[] = [];
    const seenFeaturedKeys = new Set<string>();
    const pushFeatured = (w: HomeWorkItem | undefined) => {
      if (!w || w.isLocked || !w.coverUrl || featuredPool.length >= 36) return;
      const ck = getCanonicalWorkKey(w);
      if (seenFeaturedKeys.has(ck)) return;
      seenFeaturedKeys.add(ck);
      featuredPool.push(w);
    };

    // Prefer items that have both cover + description first, then fill with remaining covered works
    for (const w of latestWorks) {
      if (w.description) pushFeatured(w);
    }
    for (const w of latestWorks) {
      pushFeatured(w);
    }
    for (const rel of latestReleases) {
      if (rel.isLocked || !rel.coverUrl) continue;
      if (rel.kind === 'anime' && rel.anime) {
        pushFeatured({
          key: rel.workKey,
          kind: 'anime',
          title: rel.title,
          coverUrl: rel.coverUrl,
          description: rel.anime.description || '',
          latestLabel: rel.releaseLabel,
          timestampMs: rel.timestampMs,
          anime: rel.anime,
        });
      } else if (rel.kind === 'manhua' && rel.manhua) {
        pushFeatured({
          key: rel.workKey,
          kind: 'manhua',
          title: rel.title,
          coverUrl: rel.coverUrl,
          description: rel.manhua.description || '',
          latestLabel: rel.releaseLabel,
          isLocked: rel.isLocked,
          timestampMs: rel.timestampMs,
          manhua: rel.manhua,
        });
      }
    }

    const result: HomeLiveFeedResult = {
      featuredWorks: featuredPool.length > 0 ? featuredPool : latestWorks.slice(0, 12),
      latestWorks,
      latestReleases,
      fetchedAt: Date.now(),
    };

    if (result.latestWorks.length > 0 || result.latestReleases.length > 0) {
      const { allDetected } = syncNewWorksFromFeed(result);
      if (allDetected.length > 0) {
        const detectedMap = new Map(allDetected.map((d) => [d.canonicalKey, d]));
        // Enrich works missing upstream timestamps (e.g. newly discovered anime) with discovery timestamp
        result.latestWorks = result.latestWorks.map((w) => {
          if (w.timestampMs) return w;
          const hit = detectedMap.get(getCanonicalWorkKey(w));
          if (hit) {
            return { ...w, timestampMs: hit.detectedAt };
          }
          return w;
        });
        // Ensure brand-new detected works without upstream timestamps bubble up if discovered just now
        const freshNowCutoff = Date.now() - 24 * 60 * 60 * 1000;
        const brandNewAnime = result.latestWorks.filter(
          (w) => w.kind === 'anime' && (w.timestampMs || 0) >= freshNowCutoff
        );
        if (brandNewAnime.length > 0) {
          const brandNewSet = new Set(brandNewAnime.map((w) => getCanonicalWorkKey(w)));
          const rest = result.latestWorks.filter((w) => !brandNewSet.has(getCanonicalWorkKey(w)));
          result.latestWorks = [...brandNewAnime, ...rest];
        }
      }
      cachedInitialFeed = result;
    }

    return result;
  })();

  inflightInitialFeedPromise = run;
  try {
    return await run;
  } finally {
    inflightInitialFeedPromise = null;
  }
}

/**
 * Preloads the home feed and warms browser image cache for top featured, works, and release covers
 * while the startup video splash screen is playing.
 */
export async function preloadHomeExperience(
  onProgress?: (fraction: number) => void
): Promise<HomeLiveFeedResult | null> {
  try {
    onProgress?.(0.15);
    const feed = cachedInitialFeed || (await fetchHomeLiveFeed({ bypassCache: true }));
    onProgress?.(0.55);

    if (typeof window === 'undefined') {
      onProgress?.(1);
      return feed;
    }

    const coverSet = new Set<string>();
    const collect = (raw?: string) => {
      if (!raw || coverSet.size >= 24) return;
      let clean = raw.trim();
      if (clean.startsWith('http://')) clean = clean.replace('http://', 'https://');
      const finalUrl = getProxiedUrl(clean) || clean;
      if (finalUrl) coverSet.add(finalUrl);
    };

    for (const item of feed.featuredWorks.slice(0, 6)) collect(item.coverUrl);
    for (const item of feed.latestWorks.slice(0, 10)) collect(item.coverUrl);
    for (const item of feed.latestReleases.slice(0, 10)) collect(item.coverUrl);

    const urls = Array.from(coverSet);
    if (urls.length === 0) {
      onProgress?.(1);
      return feed;
    }

    let settled = 0;
    const warmPromises = urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.referrerPolicy = 'no-referrer';
          const done = () => {
            settled += 1;
            onProgress?.(0.55 + (settled / urls.length) * 0.45);
            resolve();
          };
          img.onload = done;
          img.onerror = done;
          img.src = url;
        })
    );

    // Wait for covers with a clean 2.5s cap so slow images never stall startup
    await Promise.race([
      Promise.all(warmPromises),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
    ]);

    onProgress?.(1);
    return feed;
  } catch {
    onProgress?.(1);
    return null;
  }
}
