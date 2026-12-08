import * as cheerio from 'cheerio';
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { proxiedFetch } from './fetch';

const BASE_URL = 'https://mangatuk.com';

const META_PLACEHOLDER_RX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|مجهول|unknown|n\/a|na|none|null|undefined|mangatuk|مانجاتك)$/i;

function cleanMetaValue(raw?: any): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const s = String(raw).replace(/\s+/g, ' ').trim();
  if (!s || META_PLACEHOLDER_RX.test(s)) return undefined;
  return s;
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

// Local cache for sitemap URLs to search easily
let sitemapCache: string[] = [];
let homepageCache: Manga[] = [];
let cacheTimestamp = 0;
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

function normalizeUrl(url: string, baseUrl: string): string {
  if (!url) return '';
  try {
    if (url.startsWith('//')) {
      return 'https:' + url;
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    return new URL(url, baseUrl).href;
  } catch {
    return url;
  }
}

function transliterateArabicToEnglish(text: string): string {
  const map: Record<string, string> = {
    'ا': 'a', 'أ': 'a', 'إ': 'a', 'آ': 'a', 'ى': 'a',
    'ب': 'b',
    'ت': 't', 'ة': 't',
    'ث': 'th',
    'ج': 'j',
    'ح': 'h',
    'خ': 'kh',
    'د': 'd',
    'ذ': 'dh',
    'ر': 'r',
    'ز': 'z',
    'س': 's',
    'ش': 'sh',
    'ص': 's',
    'ض': 'd',
    'ط': 't',
    'ظ': 'z',
    'ع': 'a',
    'غ': 'gh',
    'ف': 'f',
    'ق': 'q',
    'ك': 'k',
    'ل': 'l',
    'م': 'm',
    'ن': 'n',
    'ه': 'h',
    'و': 'o',
    'ي': 'y', 'ئ': 'y', 'ء': 'a',
  };
  return text.split('').map(char => map[char] || char).join('');
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function fetchSitemapIfNeeded(): Promise<string[]> {
  const now = Date.now();
  if (sitemapCache.length > 0 && now - cacheTimestamp < CACHE_TTL) {
    return sitemapCache;
  }

  try {
    const sitemapUrl = `${BASE_URL}/sitemaps/series/0`;
    const response = await proxiedFetch(sitemapUrl);
    if (response.ok) {
      const xml = await response.text();
      const $ = cheerio.load(xml, { xmlMode: true });
      const urls: string[] = [];
      $('loc').each((_, el) => {
        const u = $(el).text().trim();
        if (u) urls.push(u);
      });
      if (urls.length > 0) {
        sitemapCache = urls;
        cacheTimestamp = now;
      }
    }
  } catch (e) {
    console.warn('[Mangatuk Scraper] Failed to fetch series sitemap:', e);
  }
  return sitemapCache;
}

export const mangatukSourceHandler: SourceHandler = {
  id: 'mangatuk',
  name: 'مانجاتك',
  lang: 'ar',
  baseUrl: BASE_URL,

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    // Homepage listing has only page 1; avoid returning duplicate page 1 items on page > 1
    if ((!query || !query.trim()) && page > 1) {
      return [];
    }

    let homepageMangas: Manga[] = [];
    try {
      const homeRes = await proxiedFetch(BASE_URL);
      if (homeRes.ok) {
        const homeHtml = await homeRes.text();
        const $home = cheerio.load(homeHtml);

        const extractedFromScript: Manga[] = [];
        const allLockedCandidateSlugs: string[] = [];

        $home('script').each((_, el) => {
          const text = $home(el).text();
          if (text.includes('slug') && text.includes('coverImage')) {
            const regex = /\\"slug\\":\\"([^\\"]+)\\",\\"title\\":\\"([^\\"]+)\\"/g;
            let match;
            while ((match = regex.exec(text)) !== null) {
              const slug = match[1];
              let title = unescapeNextJsonStr(match[2]).trim();
              const pos = match.index;

              if (slug.startsWith('chapter-') || /^\d+$/.test(slug)) {
                continue;
              }

              const nextSeriesRegex = /\\"slug\\":\\"[^\\"]+\\",\\"title\\":\\"/g;
              nextSeriesRegex.lastIndex = pos + match[0].length;
              const nextSeriesMatch = nextSeriesRegex.exec(text);
              const endPos = nextSeriesMatch ? nextSeriesMatch.index : Math.min(text.length, pos + 4500);
              const sub = text.substring(pos, endPos);

              const coverMatch = sub.match(/\\"coverImage\\":\\"([^\\"]+)\\"/);
              const cover = coverMatch && !coverMatch[1].includes('family-safe-og') ? coverMatch[1] : '';

              const descMatch = sub.match(/\\"description\\":\\"((?:[^\\"]|\\\\\\"|\\\\|\\[^"])*)\\"/);
              let description = descMatch ? unescapeNextJsonStr(descMatch[1]).trim() : '';
              if (META_PLACEHOLDER_RX.test(description) || description.includes('تصفح أقوى الآراء')) {
                description = '';
              }

              const authorMatch = sub.match(/\\"author\\":\\"((?:[^\\"]|\\\\\\"|\\\\|\\[^"])*)\\"/);
              const author = authorMatch ? cleanMetaValue(unescapeNextJsonStr(authorMatch[1])) : undefined;

              const latestNumMatch = sub.match(/\\"latestChapter\\":\{.*?\\"number\\":(\d+(?:\.\d+)?)/);
              const latestChapter = latestNumMatch ? `الفصل ${latestNumMatch[1]}` : '';

              const coinLocks = [...sub.matchAll(/\\"coinAccess\\":\{\\"locked\\":(true|false)/g)].map(m => m[1] === 'true');
              const allRecentLocked = coinLocks.length > 0 && coinLocks.every(Boolean);
              const someLocked = coinLocks.some(Boolean);

              if (allRecentLocked) {
                allLockedCandidateSlugs.push(slug);
              }

              if (!extractedFromScript.some(s => s.id === slug)) {
                extractedFromScript.push({
                  id: slug,
                  title: title || slug,
                  cover: cover ? normalizeUrl(cover, BASE_URL) : '',
                  url: `${BASE_URL}/series/${slug}`,
                  description,
                  author,
                  latestChapter,
                  sourceId: 'mangatuk',
                  hasLockedChapters: someLocked,
                  isLocked: false,
                });
              }
            }
          }
        });

        if (allLockedCandidateSlugs.length > 0) {
          await Promise.allSettled(
            allLockedCandidateSlugs.slice(0, 8).map(async (slug) => {
              try {
                const details = await mangatukSourceHandler.parseMangaDetails(`${BASE_URL}/series/${slug}`);
                const chaps = details.chapters || [];
                const isEveryChapterLocked = chaps.length > 0 && chaps.every(c => c.isLocked);
                const target = extractedFromScript.find(m => m.id === slug);
                if (target) {
                  target.isLocked = isEveryChapterLocked;
                }
              } catch {
                // Keep readable on transient network error
              }
            })
          );
        }

        if (extractedFromScript.length > 0) {
          homepageMangas = extractedFromScript;
        } else {
          $home('a[href^="/series/"]').each((_, el) => {
            const href = $home(el).attr('href') || '';
            if (href.includes('/chapter-') || href.includes('/episode-') || href.includes('/comments') || /\/\d+$/.test(href)) {
              return;
            }

            const id = href.replace('/series/', '').replace('/', '');
            const ariaLabel = $home(el).attr('aria-label') || '';
            const title = ariaLabel.replace(/^افتح\s+/, '').trim() || $home(el).text().trim().replace(/\s+/g, ' ');

            let cover = '';
            const innerImg = $home(el).find('img').first();
            if (innerImg.length) {
              cover = innerImg.attr('src') || innerImg.attr('data-src') || '';
            }

            if (!cover) {
              const parentImg = $home(el).parent().find('img').first();
              if (parentImg.length) {
                cover = parentImg.attr('src') || parentImg.attr('data-src') || '';
              }
            }

            let cleanTitle = title;
            if (cleanTitle === 'افتح السلسلة' || !cleanTitle || cleanTitle.includes('صورة غلاف')) {
              const altText = $home(el).parent().find('img').first().attr('alt') || '';
              const parentText = $home(el).parent().text().trim().replace(/\s+/g, ' ');
              cleanTitle = altText || parentText.split('أصل السلسلة')[0].trim() || 'مانجا';
            }

            cleanTitle = cleanTitle.replace(/^(مستمرة|مكتملة|متوقفة)?أصل السلسلة:\s*(manhwa|manhua|manga|comic)?/i, '').trim();

            const sourceUrl = `${BASE_URL}${href}`;
            const existing = homepageMangas.find(m => m.id === id);
            if (existing) {
              if (!existing.cover && cover) existing.cover = normalizeUrl(cover, BASE_URL);
              if ((existing.title === 'افتح السلسلة' || existing.title === 'مانجا') && cleanTitle && cleanTitle !== 'افتح السلسلة') {
                existing.title = cleanTitle;
              }
            } else {
              homepageMangas.push({
                id,
                title: cleanTitle || id,
                cover: cover ? normalizeUrl(cover, BASE_URL) : '',
                url: sourceUrl,
                sourceId: 'mangatuk',
              });
            }
          });
        }

        homepageCache = homepageMangas;
      }
    } catch (e) {
      console.warn('[Mangatuk Scraper] Failed to parse homepage:', e);
    }

    if (query && query.trim() !== '') {
      const normalizedQuery = query.toLowerCase().trim();
      const transliteratedQuery = slugify(transliterateArabicToEnglish(query));

      const results = homepageCache.filter(m =>
        m.title.toLowerCase().includes(normalizedQuery) ||
        m.id.toLowerCase().includes(normalizedQuery) ||
        (transliteratedQuery && m.id.toLowerCase().includes(transliteratedQuery))
      );

      const sitemapUrls = await fetchSitemapIfNeeded();
      const sitemapMatches = sitemapUrls.filter(u => {
        const slug = u.split('/').pop() || '';
        return slug.includes(normalizedQuery) || (transliteratedQuery && slug.includes(transliteratedQuery));
      });

      for (const url of sitemapMatches) {
        const slug = url.split('/').pop() || '';
        if (!results.some(r => r.id === slug)) {
          const homeMatch = homepageCache.find(m => m.id === slug);
          if (homeMatch) {
            results.push(homeMatch);
          } else {
            const humanTitle = slug.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
            results.push({
              id: slug,
              title: humanTitle,
              cover: '',
              url,
              sourceId: 'mangatuk',
            });
          }
        }
      }

      return results;
    }

    return homepageCache;
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    const response = await proxiedFetch(mangaUrl, undefined, 2);
    const html = await response.text();
    const $ = cheerio.load(html);

    const urlParts = mangaUrl.split('?')[0].replace(/\/$/, '').split('/');
    const slug = urlParts[urlParts.length - 1] || '';

    let title = $('h1').first().text().trim() || $('title').text().replace(/\|\s*مانجاتك/g, '').trim();
    let alternativeTitles: string | undefined = undefined;
    let cover = '';
    let description = '';
    let author: string | undefined = undefined;
    let artist: string | undefined = undefined;
    let status: string | undefined = undefined;
    let releaseYear: number | undefined = undefined;
    let rating: number | undefined = undefined;
    let seriesId = '';
    let latestChapterHint = '';
    const categories: string[] = [];
    const chapterLockMap = new Map<string, boolean>();
    const scriptChapters: { id: string; num: number; slug: string; title: string; isLocked: boolean }[] = [];

    const mapStatus = (raw?: string): string | undefined => {
      if (!raw) return undefined;
      const lower = raw.toLowerCase();
      if (lower === 'completed' || raw.includes('مكتمل')) return 'مكتمل';
      if (lower === 'hiatus' || lower === 'paused' || raw.includes('متوقف')) return 'متوقف مؤقتاً';
      if (lower === 'ongoing' || raw.includes('مستمر')) return 'مستمر';
      return undefined;
    };

    // 1. JSON-LD ComicSeries metadata
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const raw = $(el).text();
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const node of list) {
          if (node?.['@type'] === 'ComicSeries' || node?.['@type'] === 'Book') {
            if (!title && node.name) title = String(node.name).trim();
            if (!description && node.description) {
              const d = String(node.description).trim();
              if (d && !META_PLACEHOLDER_RX.test(d)) description = d;
            }
            if (!author && node.author) {
              const rawAuthor = typeof node.author === 'string' ? node.author : node.author?.name;
              author = cleanMetaValue(rawAuthor);
            }
            if (Array.isArray(node.genre)) {
              for (const g of node.genre) {
                const gs = cleanMetaValue(g);
                if (gs && !categories.includes(gs)) categories.push(gs);
              }
            }
            if (!rating && node.aggregateRating?.ratingValue) {
              const rv = parseFloat(String(node.aggregateRating.ratingValue));
              if (!isNaN(rv) && rv > 0) rating = rv;
            }
          }
        }
      } catch {}
    });

    // 2. Scoped Next.js hydration extraction strictly for THIS series' slug
    const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const idBeforeSlugRx = new RegExp(`\\\\"id\\\\":\\\\"([^\\\\"]+)\\\\",\\\\"slug\\\\":\\\\"${escapedSlug}\\\\"`);
    const slugMarker = `\\"slug\\":\\"${slug}\\",\\"title\\":\\"`;

    const allScriptsText: string[] = [];

    $('script').each((_, el) => {
      const text = $(el).text();
      if (!text) return;
      allScriptsText.push(text);

      // Capture exact seriesId anywhere this series object appears
      if (!seriesId) {
        const directMatch = text.match(idBeforeSlugRx);
        if (directMatch && directMatch[1] && !directMatch[1].startsWith('wpchap_')) {
          seriesId = directMatch[1];
        }
      }

      const markerIndex = text.indexOf(slugMarker);
      if (markerIndex !== -1) {
        // Slice strictly from shortly before the series id/slug until `"chapters":[` (the series header object)
        const startPos = Math.max(0, markerIndex - 180);
        const chaptersStart = text.indexOf('\\"chapters\\":[', markerIndex);
        const nextSeriesIdx = text.indexOf('\\"id\\":\\"wpser_', markerIndex + 20);
        let headerEnd = Math.min(text.length, markerIndex + 3600);
        if (chaptersStart !== -1 && chaptersStart < headerEnd) headerEnd = chaptersStart;
        if (nextSeriesIdx !== -1 && nextSeriesIdx < headerEnd) headerEnd = nextSeriesIdx;

        const headerSlice = text.substring(startPos, headerEnd);

        if (!seriesId) {
          const idMatch =
            headerSlice.match(/\\"id\\":\\"(wpser_[^\\"]+)\\"/) ||
            headerSlice.match(new RegExp(`\\\\"id\\\\":\\\\"([^\\\\"]+)\\\\"[^}]{0,120}\\\\"slug\\\\":\\\\"${escapedSlug}\\\\"`));
          if (idMatch) seriesId = idMatch[1];
        }

        const titleMatch = headerSlice.match(/\\"title\\":\\"((?:[^\\"]|\\.)*)\\"/);
        if (titleMatch && titleMatch[1] && (!title || title === slug)) {
          const parsedTitle = unescapeNextJsonStr(titleMatch[1]).trim();
          if (parsedTitle) title = parsedTitle;
        }

        if (!alternativeTitles) {
          const assocMatch = headerSlice.match(/\\"associatedNames\\":\\"((?:[^\\"]|\\.)*)\\"/);
          if (assocMatch && assocMatch[1]) {
            alternativeTitles = unescapeNextJsonStr(assocMatch[1]).trim() || undefined;
          }
        }

        if (!cover) {
          const covMatch = headerSlice.match(/\\"coverImage\\":\\"([^\\"]+)\\"/);
          if (covMatch && !covMatch[1].includes('family-safe-og')) {
            cover = covMatch[1];
          }
        }

        if (!author) {
          const authMatch = headerSlice.match(/\\"author\\":\\"((?:[^\\"]|\\.)*)\\"/);
          if (authMatch) {
            author = cleanMetaValue(unescapeNextJsonStr(authMatch[1]));
          }
        }

        if (!artist) {
          const artMatch = headerSlice.match(/\\"artist\\":\\"((?:[^\\"]|\\.)*)\\"/);
          if (artMatch) {
            artist = cleanMetaValue(unescapeNextJsonStr(artMatch[1]));
          }
        }

        if (!status) {
          const stMatch = headerSlice.match(/\\"status\\":\\"([^\\"]+)\\",\\"type\\":\\"/);
          if (stMatch) status = mapStatus(stMatch[1]);
        }

        if (!releaseYear) {
          const yrMatch = headerSlice.match(/\\"(?:releaseYear|year)\\":(\d{4})\b/);
          if (yrMatch) {
            const y = parseInt(yrMatch[1], 10);
            if (y >= 1950 && y <= 2035) releaseYear = y;
          }
        }

        if (!description) {
          const descMatch = headerSlice.match(/\\"description\\":\\"((?:[^\\"]|\\.)*)\\"/);
          if (descMatch) {
            const rawDesc = unescapeNextJsonStr(descMatch[1]).trim();
            if (rawDesc && !META_PLACEHOLDER_RX.test(rawDesc) && !rawDesc.includes('تصفح أقوى الآراء')) {
              description = rawDesc;
            }
          }
        }
      }

      // Also extract per-chapter lock status cleanly when chunked across scripts
      const chLockRegex = /\\"slug\\":\\"([^\\"]+)\\"(?:(?!\\"slug\\":)[\s\S]){0,900}?\\"coinAccess\\":\{\\"locked\\":(true|false)/g;
      let m;
      while ((m = chLockRegex.exec(text)) !== null) {
        chapterLockMap.set(m[1], m[2] === 'true');
      }
    });

    const combinedScripts = allScriptsText.join('\n');
    const seenScriptSlugs = new Set<string>();

    // Match ANY chapter object (both wpchap_ legacy IDs and modern nanoid/cuid IDs!) belonging to seriesId
    // Use bounded lookahead instead of [^}] so nested user/team profile objects never truncate chapter fields!
    if (seriesId) {
      const escapedSid = seriesId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const chapterObjRx = new RegExp(
        `\\\\"id\\\\":\\\\"([^\\\\"]+)\\\\",\\\\"seriesId\\\\":\\\\"${escapedSid}\\\\"([\\s\\S]{0,2200}?)(?=\\\\"id\\\\":\\\\"|\\]\\}|$)`,
        'g'
      );
      let cm: RegExpExecArray | null;
      while ((cm = chapterObjRx.exec(combinedScripts)) !== null) {
        const chunk = cm[2];
        const numMatch = chunk.match(/\\"number\\":\\"?(\d+(?:\.\d+)?)\\"?/);
        const slugMatch = chunk.match(/\\"slug\\":\\"([^\\"]+)\\"/);
        const chTitleMatch = chunk.match(/\\"title\\":\\"((?:[^\\"]|\\.)*)\\"/);
        const lockMatch = chunk.match(/\\"coinAccess\\":\{\\"locked\\":(true|false)/);
        const coinValMatch = chunk.match(/\\"coinValue\\":(\d+)/);
        const isLocked = lockMatch
          ? lockMatch[1] === 'true'
          : coinValMatch
            ? parseInt(coinValMatch[1], 10) > 0
            : false;

        if (slugMatch) {
          const chSlug = slugMatch[1];
          const chNum = numMatch ? parseFloat(numMatch[1]) : NaN;
          if (!Number.isFinite(chNum) || chNum >= 10000) continue; // skip upstream dummy/notice chapters like 100000
          const chTitle = chTitleMatch ? unescapeNextJsonStr(chTitleMatch[1]).trim() : '';
          chapterLockMap.set(chSlug, isLocked);
          if (!seenScriptSlugs.has(chSlug)) {
            seenScriptSlugs.add(chSlug);
            scriptChapters.push({
              id: chSlug,
              num: chNum,
              slug: chSlug,
              title: chTitle,
              isLocked,
            });
          }
        }
      }
    } else {
      // Fallback when seriesId wasn't found in script header: restrict strictly inside series block
      const markerIndex = combinedScripts.indexOf(slugMarker);
      if (markerIndex !== -1) {
        const chaptersStart = combinedScripts.indexOf('\\"chapters\\":[', markerIndex);
        const chapSliceStart = chaptersStart !== -1 ? chaptersStart : markerIndex;
        const nextSeriesIdx = combinedScripts.indexOf('\\"id\\":\\"wpser_', markerIndex + 20);
        const chapSliceEnd =
          nextSeriesIdx !== -1 && nextSeriesIdx > chapSliceStart
            ? nextSeriesIdx
            : Math.min(combinedScripts.length, chapSliceStart + 500000);
        const chapText = combinedScripts.substring(chapSliceStart, chapSliceEnd);
        const anyChapRx = /\\"id\\":\\"([^\\"]+)\\",\\"seriesId\\":\\"([^\\"]+)\\"([\s\S]{0,2200}?)(?=\\"id\\":\\"|\}\}|\$)/g;
        let cm: RegExpExecArray | null;
        while ((cm = anyChapRx.exec(chapText)) !== null) {
          const chunk = cm[3];
          const numMatch = chunk.match(/\\"number\\":\\"?(\d+(?:\.\d+)?)\\"?/);
          const slugMatch = chunk.match(/\\"slug\\":\\"([^\\"]+)\\"/);
          const chTitleMatch = chunk.match(/\\"title\\":\\"((?:[^\\"]|\\.)*)\\"/);
          const lockMatch = chunk.match(/\\"coinAccess\\":\{\\"locked\\":(true|false)/);
          const coinValMatch = chunk.match(/\\"coinValue\\":(\d+)/);
          const isLocked = lockMatch
            ? lockMatch[1] === 'true'
            : coinValMatch
              ? parseInt(coinValMatch[1], 10) > 0
              : false;
          if (slugMatch) {
            const chSlug = slugMatch[1];
            const chNum = numMatch ? parseFloat(numMatch[1]) : NaN;
            if (!Number.isFinite(chNum) || chNum >= 10000) continue;
            const chTitle = chTitleMatch ? unescapeNextJsonStr(chTitleMatch[1]).trim() : '';
            chapterLockMap.set(chSlug, isLocked);
            if (!seenScriptSlugs.has(chSlug)) {
              seenScriptSlugs.add(chSlug);
              scriptChapters.push({
                id: chSlug,
                num: chNum,
                slug: chSlug,
                title: chTitle,
                isLocked,
              });
            }
          }
        }
      }
    }

    if (!cover) {
      $('img').each((_, el) => {
        const src = $(el).attr('src') || '';
        const alt = $(el).attr('alt') || '';
        if (src && !src.includes('family-safe-og') && (src.includes('covers') || (title && alt.toLowerCase().includes(title.toLowerCase())))) {
          cover = src;
        }
      });
    }

    if (!cover) {
      const ogImg = $('meta[property="og:image"]').attr('content') || '';
      if (ogImg && !ogImg.includes('family-safe-og')) {
        cover = ogImg;
      }
    }

    if (!description) {
      const metaDesc = $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || '';
      if (metaDesc && !metaDesc.includes('مانجاتك') && !META_PLACEHOLDER_RX.test(metaDesc.trim())) {
        description = metaDesc.trim();
      }
    }

    const chapters: Chapter[] = [];
    const seenIds = new Set<string>();
    const scriptChapterBySlug = new Map(scriptChapters.map((sc) => [sc.slug, sc]));

    // First collect visible DOM chapters cleanly (skip action buttons BEFORE recording seenIds!)
    $('a').each((_, el) => {
      const href = $(el).attr('href') || '';
      if (!href.includes(`/series/${slug}/`)) return;

      const linkText = $(el).text().trim().replace(/\s+/g, ' ');
      if (
        !linkText ||
        linkText === 'ابدأ القراءة' ||
        linkText === 'قراءة' ||
        linkText.includes('حفظ') ||
        linkText.includes('الدخول') ||
        linkText.includes('التسجيل')
      ) {
        return;
      }

      const fullUrl = href.startsWith('http') ? href : `${BASE_URL}${href}`;
      const normalizedChUrl = fullUrl.replace(/\/$/, '');
      const id = normalizedChUrl.split('/').pop() || '';
      if (!id || seenIds.has(id)) return;

      const scMatch = scriptChapterBySlug.get(id);
      const numFromSlug = id.match(/chapter[-_/]?(\d+(?:\.\d+)?)/i) || id.match(/^(\d+(?:\.\d+)?)$/);
      const parsedDomNum = scMatch?.num ?? (numFromSlug ? parseFloat(numFromSlug[1]) : undefined);
      if (parsedDomNum !== undefined && parsedDomNum >= 10000) return;

      seenIds.add(id);

      const rowParent = $(el).parent();
      const chip = rowParent.find('.app-inline-chip').first().text().trim();
      const cleanAria = ($(el).attr('aria-label') || '').replace(/^اقرأ\s+/, '').trim();
      let name = chip || '';
      if (!name) {
        if (cleanAria) {
          name = /^(?:الفصل|فصل|chapter)/i.test(cleanAria) ? cleanAria : `الفصل ${cleanAria}`;
        } else {
          name = linkText;
        }
      }

      const hasCoinBadge = rowParent.find('.app-chapter-pill--coin, [data-chapter-tone="coin"], [title*="مقفل"]').length > 0;
      const parentText = rowParent.text();
      const hasLockText = parentText.includes('فصل مقفل') || parentText.includes('عملات');
      const mapLocked = chapterLockMap.has(id) ? chapterLockMap.get(id)! : false;
      const isLocked = hasCoinBadge || hasLockText || mapLocked || Boolean(scMatch?.isLocked);

      chapters.push({
        id,
        name: name || `الفصل ${id}`,
        url: fullUrl,
        chapterNumber: parsedDomNum,
        isLocked,
      });
    });

    // Merge ALL chapters from this series' Next.js payload not already in DOM
    for (const sc of scriptChapters) {
      if (seenIds.has(sc.slug)) continue;
      seenIds.add(sc.slug);
      const formattedNum = Number.isInteger(sc.num) ? String(sc.num) : String(sc.num);
      const name = sc.title ? `الفصل ${formattedNum} - ${sc.title}` : `الفصل ${formattedNum}`;
      chapters.push({
        id: sc.slug,
        name,
        url: `${BASE_URL}/series/${slug}/${sc.slug}`,
        chapterNumber: sc.num,
        isLocked: sc.isLocked,
      });
    }

    const extractChNum = (c: Chapter): number => {
      if (typeof c.chapterNumber === 'number' && Number.isFinite(c.chapterNumber)) {
        return c.chapterNumber;
      }
      const m = c.name.match(/(?:الفصل|chapter|ch)\s*([\d.]+)/i) || c.id.match(/chapter[-_/]?([\d.]+)/i) || c.id.match(/([\d.]+)/);
      return m ? parseFloat(m[1]) || 0 : 0;
    };
    chapters.sort((a, b) => extractChNum(a) - extractChNum(b));

    const isEveryChapterLocked = chapters.length > 0 && chapters.every(c => c.isLocked);
    if (!latestChapterHint && chapters.length > 0) {
      const lastCh = chapters[chapters.length - 1];
      const maxN = extractChNum(lastCh);
      if (maxN > 0) latestChapterHint = `الفصل ${maxN}`;
    }

    return {
      id: slug,
      title,
      alternativeTitles,
      author,
      artist,
      status,
      releaseYear,
      categories,
      rating,
      cover: cover ? normalizeUrl(cover, BASE_URL) : '',
      description,
      url: mangaUrl,
      chapters,
      latestChapter: latestChapterHint || undefined,
      sourceId: 'mangatuk',
      isLocked: isEveryChapterLocked,
    };
  },

  async parseMangaChapters(mangaUrl: string, page: number): Promise<Chapter[]> {
    const cleanUrl = mangaUrl.split('?')[0].replace(/\/$/, '');
    const slug = cleanUrl.split('/').pop() || '';
    const targetUrl = page <= 1 ? cleanUrl : `${cleanUrl}?page=${page}`;
    const response = await proxiedFetch(targetUrl);
    if (!response.ok) return [];
    const html = await response.text();
    const $ = cheerio.load(html);

    const chapters: Chapter[] = [];
    const seenIds = new Set<string>();

    $('a').each((_, el) => {
      const href = $(el).attr('href') || '';
      if (!href.includes(`/series/${slug}/`)) return;

      const linkText = $(el).text().trim().replace(/\s+/g, ' ');
      if (
        !linkText ||
        linkText === 'ابدأ القراءة' ||
        linkText === 'قراءة' ||
        linkText.includes('حفظ') ||
        linkText.includes('الدخول') ||
        linkText.includes('التسجيل')
      ) {
        return;
      }

      const fullUrl = href.startsWith('http') ? href : `${BASE_URL}${href}`;
      const normalizedChUrl = fullUrl.replace(/\/$/, '');
      const id = normalizedChUrl.split('/').pop() || '';
      if (!id || seenIds.has(id)) return;

      const numFromSlug = id.match(/chapter[-_/]?(\d+(?:\.\d+)?)/i) || id.match(/^(\d+(?:\.\d+)?)$/);
      const parsedNum = numFromSlug ? parseFloat(numFromSlug[1]) : undefined;
      if (parsedNum !== undefined && parsedNum >= 10000) return;

      seenIds.add(id);

      const rowParent = $(el).parent();
      const chip = rowParent.find('.app-inline-chip').first().text().trim();
      const cleanAria = ($(el).attr('aria-label') || '').replace(/^اقرأ\s+/, '').trim();
      let name = chip || '';
      if (!name) {
        if (cleanAria) {
          name = /^(?:الفصل|فصل|chapter)/i.test(cleanAria) ? cleanAria : `الفصل ${cleanAria}`;
        } else {
          name = linkText;
        }
      }

      const hasCoinBadge = rowParent.find('.app-chapter-pill--coin, [data-chapter-tone="coin"], [title*="مقفل"]').length > 0;
      const parentText = rowParent.text();
      const isLocked = hasCoinBadge || parentText.includes('فصل مقفل') || parentText.includes('عملات');

      chapters.push({
        id,
        name: name || `الفصل ${id}`,
        url: fullUrl,
        chapterNumber: parsedNum,
        isLocked,
      });
    });

    return chapters;
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const response = await proxiedFetch(chapterUrl);
    const html = await response.text();
    const $ = cheerio.load(html);
    const pages: ChapterPage[] = [];
    const seen = new Set<string>();

    const addPage = (rawSrc: string) => {
      if (!rawSrc) return;
      if (
        rawSrc.includes('/avatars/') ||
        rawSrc.includes('/logo/') ||
        rawSrc.includes('/brands/') ||
        rawSrc.includes('/users/') ||
        rawSrc.includes('logo-')
      ) {
        return;
      }
      const fullUrl = normalizeUrl(rawSrc, BASE_URL);
      if (!seen.has(fullUrl)) {
        seen.add(fullUrl);
        pages.push({ url: fullUrl });
      }
    };

    const numberedPages: { num: number; url: string }[] = [];
    $('script').each((_, el) => {
      const text = $(el).text();
      const pageEntryRegex =
        /\\"number\\":(\d+)[^}]*?\\"imageUrl\\":\\"(https?:\/\/[^\\"]+)\\"/g;
      let match;
      while ((match = pageEntryRegex.exec(text)) !== null) {
        numberedPages.push({
          num: parseInt(match[1], 10) || 0,
          url: match[2],
        });
      }
    });

    if (numberedPages.length > 0) {
      numberedPages.sort((a, b) => a.num - b.num);
      for (const entry of numberedPages) {
        addPage(entry.url);
      }
    }

    $('img').each((_, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src') || '';
      const alt = $(el).attr('alt') || '';
      if (!src) return;

      const hasPageKeyword =
        src.includes('/pages/') ||
        src.includes('/WP-manga/') ||
        src.includes('/wp-manga/') ||
        src.includes('/uploads/') ||
        src.includes('mangatuk.com/axis');
      const hasPageAlt =
        alt.includes('الصفحة') ||
        alt.includes('صفحة') ||
        alt.toLowerCase().includes('page');

      if (hasPageKeyword || hasPageAlt) {
        addPage(src);
      }
    });

    return pages;
  },
};
