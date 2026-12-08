import { ScraperSource, Manhua, Chapter } from '../types';
import { sources, SourceId } from '../sources';
import { defaultScraperSources } from '../data';
import { getProxiedUrl } from '../sources/fetch';

export function createDynamicSource(id: string, baseUrl: string, name: string): ScraperSource {
  return {
    id,
    name,
    baseUrl,
    popularPath: '/',
    listCardSelector: 'a',
    listTitleSelector: 'h3, h1, .title',
    listLinkSelector: 'a',
    listCoverSelector: 'img',
    listCoverAttr: 'src',
    detailTitleSelector: 'h1',
    detailDescSelector: 'p, .description',
    detailAuthorSelector: 'unknown',
    detailArtistSelector: 'unknown',
    detailStatusSelector: 'unknown',
    detailGenreSelector: 'unknown',
    detailChapterItemSelector: 'a',
    detailChapterLinkSelector: 'a',
    detailChapterTitleSelector: 'span',
    pageImgSelector: 'img',
    pageImgAttr: 'src'
  };
}

export function resolveSourceForManhua(sourcesList: ScraperSource[] = [], manhua: Partial<Manhua>): ScraperSource {
  if (!manhua) {
    return defaultScraperSources[0];
  }

  // 1. Direct match by sourceId
  if (manhua.sourceId) {
    const found = sourcesList.find(s => s && s.id === manhua.sourceId);
    if (found) return found;
    const foundDef = defaultScraperSources.find(s => s.id === manhua.sourceId);
    if (foundDef) return foundDef;
  }

  // 2. Match by id prefix (e.g. scr-lightnovelpub-..., scr-azorafly-...)
  if (manhua.id && manhua.id.startsWith('scr-')) {
    const sortedSources = [...sourcesList, ...defaultScraperSources].sort((a, b) => (b.id?.length || 0) - (a.id?.length || 0));
    const found = sortedSources.find(s => s && s.id && manhua.id!.startsWith(`scr-${s.id}-`));
    if (found) return found;
  }

  // 3. Match by sourceUrl
  const url = manhua.sourceUrl || '';
  if (url) {
    const foundByUrl = [...sourcesList, ...defaultScraperSources].find(s => {
      try {
        if (!s.baseUrl) return false;
        const host = new URL(s.baseUrl).hostname.replace('www.', '');
        return url.includes(host);
      } catch {
        return false;
      }
    });
    if (foundByUrl) return foundByUrl;

    if (url.includes('azorafly.com')) return defaultScraperSources.find(s => s.id === 'azorafly') || createDynamicSource('azorafly', 'https://azorafly.com', 'Azora Manga');
    if (url.includes('rocksmanga.com')) return defaultScraperSources.find(s => s.id === 'rocksmanga') || createDynamicSource('rocksmanga', 'https://rocksmanga.com', 'Rocks Manga');
    if (url.includes('mangatuk.com')) return defaultScraperSources.find(s => s.id === 'mangatuk') || createDynamicSource('mangatuk', 'https://mangatuk.com', 'Mangatuk');
    if (url.includes('lunarx.to/manga') || url.includes('api.lunarx.to/api/manga')) return defaultScraperSources.find(s => s.id === 'lunarmanga') || createDynamicSource('lunarmanga', 'https://lunarx.to/manga', 'LunarX Manga');
    if (url.includes('webtoons.com')) return defaultScraperSources.find(s => s.id === 'webtoons') || createDynamicSource('webtoons', 'https://www.webtoons.com', 'Webtoons');
    if (url.includes('despair-world.com') || url.includes('despair-manga.net')) return defaultScraperSources.find(s => s.id === 'despair') || createDynamicSource('despair', 'https://despair-world.com', 'Despair Manga');
  }

  // 4. Try extracting source ID from ID string `scr-<sourceId>-<mangaId>`
  if (manhua.id && manhua.id.startsWith('scr-')) {
    const rawIdWithoutScr = manhua.id.slice(4);
    const firstDash = rawIdWithoutScr.indexOf('-');
    if (firstDash !== -1) {
      const extractedId = rawIdWithoutScr.slice(0, firstDash);
      if (sources[extractedId as SourceId]) {
        const matchingDef = defaultScraperSources.find(s => s.id === extractedId);
        if (matchingDef) return matchingDef;
        return createDynamicSource(extractedId, `https://${extractedId}.com`, extractedId);
      }
    }
  }

  // 5. Universal fallback
  return sourcesList[0] || defaultScraperSources[0] || createDynamicSource('generic', 'https://azorafly.com', 'مصدر افتراضي');
}

function findSpecificSourceByUrl(sourcesList: ScraperSource[] = [], url: string): ScraperSource | null {
  if (!url) return null;
  const allKnown = [...sourcesList, ...defaultScraperSources];
  const foundByUrl = allKnown.find(s => {
    try {
      if (!s?.baseUrl) return false;
      const host = new URL(s.baseUrl).hostname.replace(/^www\./, '');
      return Boolean(host) && url.includes(host);
    } catch {
      return false;
    }
  });
  if (foundByUrl) return foundByUrl;

  if (url.includes('azorafly.com')) return defaultScraperSources.find(s => s.id === 'azorafly') || createDynamicSource('azorafly', 'https://azorafly.com', 'Azora Manga');
  if (url.includes('rocksmanga.com')) return defaultScraperSources.find(s => s.id === 'rocksmanga') || createDynamicSource('rocksmanga', 'https://rocksmanga.com', 'Rocks Manga');
  if (url.includes('mangatuk.com')) return defaultScraperSources.find(s => s.id === 'mangatuk') || createDynamicSource('mangatuk', 'https://mangatuk.com', 'Mangatuk');
  if (url.includes('lunarx.to/manga') || url.includes('api.lunarx.to/api/manga')) return defaultScraperSources.find(s => s.id === 'lunarmanga') || createDynamicSource('lunarmanga', 'https://lunarx.to/manga', 'LunarX Manga');
  if (url.includes('webtoons.com')) return defaultScraperSources.find(s => s.id === 'webtoons') || createDynamicSource('webtoons', 'https://www.webtoons.com', 'Webtoons');
  if (url.includes('despair-world.com') || url.includes('despair-manga.net')) return defaultScraperSources.find(s => s.id === 'despair') || createDynamicSource('despair', 'https://despair-world.com', 'Despair Manga');

  return null;
}

export function resolveSourceForChapter(sourcesList: ScraperSource[] = [], chapter: Partial<Chapter>, manhua?: Partial<Manhua>): ScraperSource {
  // 1. Always inspect the chapter's own source ID prefix first (supports cross-source merged chapters)
  const chId = chapter.id || '';
  if (chId.startsWith('ch-')) {
    const raw = chId.slice(3);
    const sortedSources = [...sourcesList, ...defaultScraperSources].sort((a, b) => (b.id?.length || 0) - (a.id?.length || 0));
    const found = sortedSources.find(s => s?.id && raw.startsWith(`${s.id}-`));
    if (found) return found;
  }

  // 2. Inspect chapter URL / first page URL if it points directly to a known manga source
  const targetUrl = (chapter as any)?.url || (chapter.pages && chapter.pages[0]) || '';
  if (targetUrl) {
    const foundByUrl = findSpecificSourceByUrl(sourcesList, targetUrl);
    if (foundByUrl) return foundByUrl;
  }

  // 3. Fall back to parent manhua source
  if (manhua) {
    const sourceFromManhua = resolveSourceForManhua(sourcesList, manhua);
    if (sourceFromManhua) return sourceFromManhua;
  }

  return resolveSourceForManhua(sourcesList, {});
}

export function normalizeUrl(url: string, baseUrl: string): string {
  if (!url) return '';
  try {
    if (url.startsWith('//')) {
      return 'https:' + url;
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    return new URL(url, baseUrl).href;
  } catch (e) {
    return url;
  }
}

const META_PLACEHOLDER_PATTERN =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لا يوجد|لا توجد|مجهول|قريبا|قريباً|unknown|n\/a|na|none|null|undefined|no description available\.?|لا يوجد وصف متاح\.?|لا يوجد ملخص متوفر\.?)$/i;

function cleanMetaValue(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed || META_PLACEHOLDER_PATTERN.test(trimmed)) return undefined;
  return trimmed;
}

function cleanValidYear(year?: number): number | undefined {
  if (typeof year !== 'number' || !Number.isFinite(year)) return undefined;
  if (year < 1950 || year > 2035) return undefined;
  return year;
}

export async function scrapeMangaList(source: ScraperSource, page: number = 1, query?: string): Promise<any[]> {
  try {
    const handlerId = source.id as SourceId;
    let handler = sources[handlerId];
    if (!handler) {
      if (source.baseUrl.includes('azorafly.com')) handler = sources['azorafly'];
      else handler = sources['generic'];
    }
    
    const result = await handler.parsePopularList(page, query, source);
    const validItems = (result || []).filter(m => m && m.title && m.title.trim().length >= 2 && m.url);
    
    return validItems.map(manga => {
      const chapters: any[] = Array.isArray(manga.chapters) ? manga.chapters : [];
      const cleanMangaId = manga.id.startsWith(`scr-${source.id}-`) ? manga.id.replace(`scr-${source.id}-`, '') : manga.id.replace(/^scr-/, '');
      const finalTitle = manga.title.replace(/\s+/g, ' ').trim();

      return {
        id: `scr-${source.id}-${cleanMangaId}`,
        title: finalTitle,
        coverUrl: getProxiedUrl(manga.cover),
        rawCoverUrl: manga.cover,
        sourceUrl: manga.url,
        sourceId: source.id,
        description: cleanMetaValue(manga.description) || '',
        author: cleanMetaValue(manga.author),
        artist: cleanMetaValue(manga.artist),
        status: manga.status as any,
        categories: manga.categories || [],
        releaseYear: cleanValidYear(manga.releaseYear),
        chapters,
        latestChapter: manga.latestChapter || ''
      };
    });
  } catch (err: any) {
    console.warn('Warning in scrapeMangaList (handled):', err.message || err);
    return [];
  }
}

function cleanTitleForNumber(title: string): string {
  return title
    .replace(/\(S\d+\)/gi, '')
    .replace(/(?:الموسم|season|s)\s*\d+/gi, '')
    .replace(/(?:تحديث|مستمر|مكتمل|جديد|حصرية|مميزة|حصريه|مميزه)/gi, '')
    .trim();
}

function parseNumberFromTitle(title: string, url?: string): number | null {
  if (url) {
    const urlQueryEpMatch = url.match(/[?&]episode_no=([\d.]+)/i);
    if (urlQueryEpMatch) {
      const num = parseFloat(urlQueryEpMatch[1]);
      if (!isNaN(num)) return num;
    }
  }
  const cleaned = cleanTitleForNumber(title);
  if (/^(?:prologue|مقدمة|المقدمة|تمهيد|فصل تمهيدي)$/i.test(cleaned)) {
    return 0;
  }
  const match = cleaned.match(/(?:الفصل|فصل|الـفصل|Chapter|Episode|Ep\.?|Ch\.?|No\.?)\s*([\d.]+)/i);
  if (match) {
    const num = parseFloat(match[1]);
    if (!isNaN(num)) return num;
  }
  if (url) {
    const urlEpMatch = url.match(/(?:\/chapter\/|\/chapter-)([\d.]+)/i);
    if (urlEpMatch) {
      const num = parseFloat(urlEpMatch[1]);
      if (!isNaN(num)) return num;
    }
  }
  const numMatch = cleaned.match(/^[\d.]+$/);
  if (numMatch) {
    const num = parseFloat(numMatch[0]);
    if (!isNaN(num)) return num;
  }
  const allNums = cleaned.match(/[\d.]+/g);
  if (allNums && allNums.length > 0) {
    if (allNums.length === 1) {
      const num = parseFloat(allNums[0]);
      if (!isNaN(num)) return num;
    }
    const hashMatch = cleaned.match(/#([\d.]+)/);
    if (hashMatch) {
      const num = parseFloat(hashMatch[1]);
      if (!isNaN(num)) return num;
    }
    const firstNum = parseFloat(allNums[0]);
    if (!isNaN(firstNum)) return firstNum;
  }
  return null;
}

function extractChapterNumbersAndDirection(
  uniqueChapters: { name: string; url?: string; chapterNumber?: number }[]
): number[] {
  const parsed = uniqueChapters.map((ch) => {
    if (typeof ch.chapterNumber === 'number' && Number.isFinite(ch.chapterNumber)) {
      return ch.chapterNumber;
    }
    return parseNumberFromTitle(ch.name, ch.url);
  });
  
  let ascScore = 0;
  let descScore = 0;
  let lastVal: number | null = null;
  
  for (const val of parsed) {
    if (val !== null) {
      if (lastVal !== null) {
        if (val > lastVal) {
          ascScore++;
        } else if (val < lastVal) {
          descScore++;
        }
      }
      lastVal = val;
    }
  }
  
  const isAscending = ascScore >= descScore;
  const total = uniqueChapters.length;
  
  return parsed.map((val, index) => {
    if (val !== null) return val;
    
    if (isAscending) {
      return index + 1;
    } else {
      return total - index;
    }
  });
}

// ============================================================================
// Cross-Source Chapter Completion Helpers
// ============================================================================
const SIBLING_SOURCE_PRIORITY = [
  'azorafly',
  'mangatuk',
  'despair',
  'rocksmanga',
  'lunarmanga',
  'webtoons',
] as const;

const SEQUEL_EXTENSION_RX =
  /^(?:2|3|4|ii|iii|iv|part|season|s\d|spinoff|side|sequel|prequel|novel|ragnarok|shippuden|nextgenerations|after|gaiden|zero|ova)/i;

function normalizeMatchString(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\((?:manga|manhwa|manhua|colored|official|novel|مانجا|مانهوا|ملونة|مترجمة|مترجم)\)/gi, ' ')
    .replace(/\[(?:manga|manhwa|manhua|colored|official)\]/gi, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

function extractSlugPhrase(url?: string): string {
  if (!url) return '';
  try {
    const pathname = new URL(url).pathname;
    const parts = pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] || '';
    if (!last || /^\d+$/.test(last)) return '';
    return decodeURIComponent(last)
      .replace(/-\d+$/g, '')
      .replace(/[-_]+/g, ' ')
      .trim();
  } catch {
    return '';
  }
}

function collectTitleNorms(title?: string, altTitles?: string, url?: string): Set<string> {
  const norms = new Set<string>();
  const addCandidate = (raw?: string) => {
    if (!raw) return;
    const full = normalizeMatchString(raw);
    if (full.length >= 4) norms.add(full);

    // Split mixed Arabic + Latin strings (e.g. "Ao no Hako الصندوق الأزرق")
    const latinOnly = raw.match(/[A-Za-z0-9][A-Za-z0-9\s:'"!?&.-]{3,}/g);
    if (latinOnly) {
      for (const seg of latinOnly) {
        const n = normalizeMatchString(seg);
        if (n.length >= 5) norms.add(n);
      }
    }
    const arabicOnly = raw.match(/[\u0600-\u06FF][\u0600-\u06FF\s]{3,}/g);
    if (arabicOnly) {
      for (const seg of arabicOnly) {
        const n = normalizeMatchString(seg);
        if (n.length >= 5) norms.add(n);
      }
    }
  };

  addCandidate(title);
  if (altTitles) {
    for (const part of altTitles.split(/[,;\/|\n()]+/)) {
      addCandidate(part);
    }
  }
  const slugPhrase = extractSlugPhrase(url);
  if (slugPhrase) addCandidate(slugPhrase);
  return norms;
}

function titlesMatchStrictly(
  candTitle: string | undefined,
  candAlt: string | undefined,
  candUrl: string | undefined,
  targetNorms: Set<string>
): boolean {
  const candNorms = collectTitleNorms(candTitle, candAlt, candUrl);
  for (const cn of candNorms) {
    if (targetNorms.has(cn)) return true;
  }
  for (const cn of candNorms) {
    for (const tn of targetNorms) {
      const shorter = cn.length <= tn.length ? cn : tn;
      const longer = cn.length <= tn.length ? tn : cn;
      if (shorter.length < 8) continue;
      const ratio = shorter.length / longer.length;
      if (ratio >= 0.72 && (longer.includes(shorter))) {
        const tail = longer.startsWith(shorter) ? longer.slice(shorter.length) : '';
        if (!tail || !SEQUEL_EXTENSION_RX.test(tail)) return true;
      }
      if (shorter.length >= 10 && longer.startsWith(shorter)) {
        const tail = longer.slice(shorter.length);
        if (!SEQUEL_EXTENSION_RX.test(tail)) return true;
      }
    }
  }
  return false;
}

function buildSearchQueriesForCompletion(
  title: string,
  hintTitle?: string,
  altTitles?: string,
  url?: string
): string[] {
  const candidates: string[] = [];
  const pushClean = (raw?: string) => {
    if (!raw) return;
    const cleaned = raw
      .replace(/[\[\]()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 3 && !candidates.some(c => c.toLowerCase() === cleaned.toLowerCase())) {
      candidates.push(cleaned);
    }
  };

  // Prefer Latin title / English alias first (works across Azorafly, Mangatuk, Despair, RocksManga, LunarX, Webtoons)
  const latinFromTitle = title.match(/[A-Za-z][A-Za-z0-9\s:'"!?,&.-]{3,}/)?.[0];
  if (latinFromTitle) pushClean(latinFromTitle);
  if (altTitles) {
    for (const part of altTitles.split(/[,;\/|\n]+/)) {
      const trimmed = part.trim();
      if (/^[A-Za-z]/.test(trimmed) && trimmed.length >= 4) {
        pushClean(trimmed);
        break;
      }
    }
  }
  const slugPhrase = extractSlugPhrase(url);
  if (slugPhrase) pushClean(slugPhrase);
  pushClean(title);
  if (hintTitle) pushClean(hintTitle);

  return candidates.slice(0, 3);
}

function parseExpectedChapterCount(latestLabel?: string, totalChapters?: number): number {
  let maxVal = typeof totalChapters === 'number' && Number.isFinite(totalChapters) ? totalChapters : 0;
  if (latestLabel) {
    const nums = latestLabel.match(/\d+(?:\.\d+)?/g);
    if (nums && nums.length > 0) {
      for (const n of nums) {
        const val = parseFloat(n);
        if (Number.isFinite(val) && val > maxVal && val < 10000) {
          maxVal = val;
        }
      }
    }
  }
  return maxVal;
}

async function fetchSiblingChaptersForCompletion(
  primarySourceId: string,
  primaryManhuaId: string,
  mangaTitle: string,
  altTitles: string | undefined,
  mangaUrl: string,
  existingChapters: Chapter[],
  hints?: { title?: string; latestChapter?: string }
): Promise<Chapter[]> {
  const targetNorms = collectTitleNorms(mangaTitle, altTitles, mangaUrl);
  if (hints?.title) {
    for (const n of collectTitleNorms(hints.title)) targetNorms.add(n);
  }
  if (targetNorms.size === 0) return existingChapters;

  const queries = buildSearchQueriesForCompletion(mangaTitle, hints?.title, altTitles, mangaUrl);
  if (queries.length === 0) return existingChapters;

  const siblingIds = SIBLING_SOURCE_PRIORITY.filter(id => id !== primarySourceId);
  const primaryQuery = queries[0];
  const secondaryQuery = queries.find(q => q.toLowerCase() !== primaryQuery.toLowerCase());

  const runWithTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([
      promise,
      new Promise<T>(resolve => setTimeout(() => resolve(fallback), ms)),
    ]);

  // Search all sibling sources in parallel with primary query (and secondary query if primary returned no match)
  const matchedPerSibling = new Map<string, { siblingId: string; siblingSource: ScraperSource; url: string; title: string }>();

  await runWithTimeout(
    Promise.allSettled(
      siblingIds.map(async (sibId) => {
        const handler = sources[sibId as SourceId];
        const sibSource =
          defaultScraperSources.find(s => s.id === sibId) ||
          createDynamicSource(sibId, handler?.baseUrl || '', handler?.name || sibId);
        if (!handler) return;

        const queriesToTry = [primaryQuery];
        if (secondaryQuery) queriesToTry.push(secondaryQuery);

        for (const q of queriesToTry) {
          try {
            const list = await handler.parsePopularList(1, q, sibSource);
            const match = (list || []).find(item =>
              item?.url && titlesMatchStrictly(item.title, item.alternativeTitles, item.url, targetNorms)
            );
            if (match) {
              matchedPerSibling.set(sibId, {
                siblingId: sibId,
                siblingSource: sibSource,
                url: match.url,
                title: match.title,
              });
              return;
            }
          } catch {
            // Try next query
          }
        }
      })
    ),
    8000,
    []
  );

  if (matchedPerSibling.size === 0) return existingChapters;

  // Fetch details from matched siblings in parallel (Arabic first, English fallback)
  const orderedMatches = siblingIds
    .map(id => matchedPerSibling.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const siblingDetailsResults = await runWithTimeout(
    Promise.allSettled(
      orderedMatches.map(async (m) => {
        const handler = sources[m.siblingId as SourceId];
        if (!handler) return null;
        const details = await handler.parseMangaDetails(m.url, m.siblingSource);
        if (!details || !Array.isArray(details.chapters) || details.chapters.length === 0) return null;
        if (!titlesMatchStrictly(details.title || m.title, details.alternativeTitles, m.url, targetNorms)) {
          return null;
        }
        const uniqueSibCh: typeof details.chapters = [];
        const seenSibIds = new Set<string>();
        for (const ch of details.chapters) {
          if (ch && ch.id && !seenSibIds.has(ch.id)) {
            seenSibIds.add(ch.id);
            uniqueSibCh.push(ch);
          }
        }
        const nums = extractChapterNumbersAndDirection(uniqueSibCh);
        const mapped: Chapter[] = uniqueSibCh.map((ch, idx) => ({
          id: ch.id.startsWith('ch-') ? ch.id : `ch-${m.siblingId}-${ch.id}`,
          manhuaId: primaryManhuaId,
          title: ch.name,
          chapterNumber: nums[idx],
          releaseDate: '',
          pages: ch.pages && ch.pages.length > 0 ? ch.pages : [ch.url],
          views: 0,
          isLocked: ch.isLocked,
        }));
        return { siblingId: m.siblingId, chapters: mapped };
      })
    ),
    9500,
    []
  );

  // Merge missing chapter numbers preserving priority: primary -> Arabic siblings -> English siblings
  const chapterByNum = new Map<string, Chapter>();
  const normalizeChKey = (num?: number, idx?: number) =>
    typeof num === 'number' && Number.isFinite(num)
      ? String(Math.round(num * 1000) / 1000)
      : `idx-${idx ?? 0}`;

  existingChapters.forEach((ch, idx) => {
    const key = normalizeChKey(ch.chapterNumber, idx);
    if (!chapterByNum.has(key)) {
      chapterByNum.set(key, ch);
    }
  });

  for (const res of siblingDetailsResults) {
    if (res.status !== 'fulfilled' || !res.value) continue;
    for (let i = 0; i < res.value.chapters.length; i++) {
      const ch = res.value.chapters[i];
      const key = normalizeChKey(ch.chapterNumber, i);
      const existing = chapterByNum.get(key);
      if (!existing) {
        chapterByNum.set(key, ch);
      } else if (existing.isLocked && !ch.isLocked) {
        // Prefer an unlocked mirror chapter over a locked stub
        chapterByNum.set(key, ch);
      }
    }
  }

  const merged = Array.from(chapterByNum.values());
  merged.sort((a, b) => (a.chapterNumber || 0) - (b.chapterNumber || 0));
  return merged;
}

export async function scrapeMangaDetails(
  source: ScraperSource,
  mangaUrl: string,
  hints?: { title?: string; latestChapter?: string }
): Promise<Manhua> {
  try {
    const handlerId = source.id as SourceId;
    let handler = sources[handlerId];
    if (!handler) {
      if (mangaUrl.includes('azorafly.com')) handler = sources['azorafly'];
      else if (source.baseUrl.includes('azorafly.com')) handler = sources['azorafly'];
      else handler = sources['generic'];
    }
    
    const manga = await handler.parseMangaDetails(mangaUrl, source);
    
    // Deduplicate chapters just in case
    const uniqueChapters = [];
    const seenIds = new Set();
    for (const ch of (manga.chapters || [])) {
      if (!seenIds.has(ch.id)) {
        uniqueChapters.push(ch);
        seenIds.add(ch.id);
      }
    }

    const chapterNumbers = extractChapterNumbersAndDirection(uniqueChapters);

    const cleanMangaId = manga.id.startsWith(`scr-${source.id}-`) ? manga.id.replace(`scr-${source.id}-`, '') : manga.id.replace(/^scr-/, '');
    const primaryManhuaId = `scr-${source.id}-${cleanMangaId}`;

    let chapters: Chapter[] = uniqueChapters.map((ch, idx) => ({
      id: ch.id.startsWith('ch-') ? ch.id : `ch-${source.id}-${ch.id}`,
      manhuaId: primaryManhuaId,
      title: ch.name,
      chapterNumber: chapterNumbers[idx],
      releaseDate: '',
      pages: ch.pages && ch.pages.length > 0 ? ch.pages : [ch.url],
      views: 0,
      isLocked: ch.isLocked
    }));

    chapters.sort((a, b) => (a.chapterNumber || 0) - (b.chapterNumber || 0));

    // Check if primary source returned an incomplete / gapped / stub chapter list
    const nums = chapters
      .map(c => c.chapterNumber)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    const minNum = nums.length > 0 ? Math.min(...nums) : 0;
    const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
    const expectedNum = Math.max(
      parseExpectedChapterCount(manga.latestChapter, manga.totalChapters),
      parseExpectedChapterCount(hints?.latestChapter)
    );
    const targetMax = Math.max(maxNum, expectedNum);
    const uniqueInts = Array.from(new Set(nums.map(n => Math.floor(n)))).sort((a, b) => a - b);
    let maxGap = 0;
    for (let i = 1; i < uniqueInts.length; i++) {
      const gap = uniqueInts[i] - uniqueInts[i - 1];
      if (gap > maxGap) maxGap = gap;
    }

    const isIncomplete =
      chapters.length === 0 ||
      (targetMax >= 8 && uniqueInts.length < Math.floor(targetMax * 0.88)) ||
      (maxGap >= 4 && chapters.length >= 2) ||
      (chapters.length > 0 && minNum > 5) ||
      (chapters.length <= 6 && source.id !== 'webtoons');

    const resolvedTitle = (manga.title || hints?.title || '').replace(/\s+/g, ' ').trim();

    if (isIncomplete && resolvedTitle) {
      try {
        chapters = await fetchSiblingChaptersForCompletion(
          source.id,
          primaryManhuaId,
          resolvedTitle,
          manga.alternativeTitles,
          manga.url || mangaUrl,
          chapters,
          hints
        );
      } catch (compErr) {
        console.warn('Cross-source chapter completion skipped:', compErr);
      }
    }

    return {
      id: primaryManhuaId,
      title: resolvedTitle || 'بدون عنوان',
      description: cleanMetaValue(manga.description) || '',
      coverUrl: getProxiedUrl(manga.cover),
      author: cleanMetaValue(manga.author),
      artist: cleanMetaValue(manga.artist),
      status: manga.status as any,
      categories: Array.isArray(manga.categories) ? manga.categories.filter(Boolean) : [],
      sourceId: source.id,
      sourceUrl: manga.url || mangaUrl,
      type: 'manhua',
      releaseYear: cleanValidYear(manga.releaseYear),
      releaseDate: cleanMetaValue(manga.releaseDate),
      views: manga.views,
      rating: manga.rating,
      chapters: chapters
    };
  } catch (err: any) {
    console.warn('Warning in scrapeMangaDetails (handled):', err.message || err);
    throw err;
  }
}

export async function scrapeMangaChapters(source: ScraperSource, mangaUrl: string, page: number): Promise<Chapter[]> {
  try {
    const handlerId = source.id as SourceId;
    let handler = sources[handlerId];
    if (!handler) {
      if (mangaUrl.includes('azorafly.com')) handler = sources['azorafly'];
      else handler = sources['generic'];
    }
    
    if (!handler.parseMangaChapters) {
      return []; // Not supported
    }

    const scrapedChapters = await handler.parseMangaChapters(mangaUrl, page, source);
    
    // Deduplicate
    const uniqueChapters = [];
    const seenIds = new Set();
    for (const ch of scrapedChapters) {
      if (!seenIds.has(ch.id)) {
        uniqueChapters.push(ch);
        seenIds.add(ch.id);
      }
    }

    const chapterNumbers = extractChapterNumbersAndDirection(uniqueChapters);

    const mapped = uniqueChapters.map((ch, idx) => ({
      id: ch.id.startsWith('ch-') ? ch.id : `ch-${source.id}-${ch.id}`,
      manhuaId: `scr-${source.id}-unknown`, // we won't strictly need this for rendering the list
      title: ch.name,
      chapterNumber: chapterNumbers[idx],
      releaseDate: '',
      pages: [ch.url],
      views: 0,
      isLocked: ch.isLocked
    }));
    mapped.sort((a, b) => (a.chapterNumber || 0) - (b.chapterNumber || 0));
    return mapped;
  } catch (err: any) {
    console.warn('Warning in scrapeMangaChapters (handled):', err.message || err);
    throw err;
  }
}

const scrapedChapterPagesCache = new Map<string, string[]>();

export async function scrapeChapterPages(source: ScraperSource, chapterUrl: string): Promise<string[]> {
  const cacheKey = `${source.id}:${chapterUrl}`;
  if (scrapedChapterPagesCache.has(cacheKey)) {
    const cached = scrapedChapterPagesCache.get(cacheKey)!;
    if (cached && cached.length > 0) {
      return cached;
    }
  }

  try {
    const handlerId = source.id as SourceId;
    let handler = sources[handlerId];
    if (!handler) {
      if (chapterUrl.includes('azorafly.com')) handler = sources['azorafly'];
      else if (source.baseUrl.includes('azorafly.com')) handler = sources['azorafly'];
      else handler = sources['generic'];
    }
    
    const pages = await handler.parseChapterPages(chapterUrl, source);
    const result = pages.map(p => getProxiedUrl(p.url));

    if (result && result.length > 0) {
      scrapedChapterPagesCache.set(cacheKey, result);
    }
    
    return result;
  } catch (err: any) {
    console.warn('Warning in scrapeChapterPages (handled):', err.message || err);
    throw err;
  }
}

export async function testSelector(targetUrl: string, selector: string, attribute?: string): Promise<string[]> {
  return ['Not supported with the new architecture.'];
}

export async function scrapePopularList(source: ScraperSource, query?: string): Promise<any[]> {
  try {
    const handlerId = source.id as SourceId;
    // هنا السر: نتأكد من اختيار المعالج الصحيح بناءً على الرابط أو المعرف
    let handler = sources[handlerId];
    
    if (!handler) {
      if (source.baseUrl.includes('azorafly.com')) handler = sources['azorafly'];
      else handler = sources['generic'];
    }
    
    // نمرر الـ query للمعالج لكي يقوم بالبحث الفعلي
    const result = await handler.parsePopularList(1, query, source);
    
    return result.map(manga => ({
      id: `scr-${source.id}-${manga.id}`,
      title: manga.title,
      coverUrl: getProxiedUrl(manga.cover),
      rawCoverUrl: manga.cover,
      sourceUrl: manga.url,
      sourceId: source.id,
      latestChapter: 'عرض الفصول'
    }));
  } catch (err: any) {
    console.warn('Warning in scrapePopularList (handled):', err.message || err);
    return []; // نرجع مصفوفة فارغة بدل التعطل
  }
}

