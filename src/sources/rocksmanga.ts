import * as cheerio from 'cheerio';
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { getUniqueId } from './generic';
import { proxiedFetch } from './fetch';

const BASE_URL = 'https://rocksmanga.com';
const API_BASE = 'https://api.rocksmanga.com';

const META_PLACEHOLDER_RX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|مجهول|unknown|n\/a|na|none|null|undefined|rocksmanga|rocks manga|روكس مانجا)$/i;

function cleanMetaValue(raw?: any): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const s = String(raw).replace(/\s+/g, ' ').trim();
  if (!s || META_PLACEHOLDER_RX.test(s)) return undefined;
  return s;
}

const ARABIC_TO_ENGLISH_TERMS: Record<string, string[]> = {
  'سولو': ['solo', 'solo leveling'],
  'ليفيلينغ': ['leveling', 'solo leveling'],
  'نانو': ['nano'],
  'امبراطور': ['emperor'],
  'إمبراطور': ['emperor'],
  'سياف': ['sword'],
  'سيف': ['sword'],
  'تنين': ['dragon'],
  'تناسخ': ['reincarnation', 'reborn'],
  'عائد': ['return'],
  'عودة': ['return'],
  'برج': ['tower'],
  'قارئ': ['reader'],
  'مرتزق': ['mercenary'],
  'بطل': ['hero'],
  'شريرة': ['villainess'],
  'ساحر': ['mage', 'magic'],
  'سحر': ['magic'],
  'ظل': ['shadow'],
  'صياد': ['hunter'],
  'ورد': ['rose'],
  'الورد': ['rose'],
  'ذئب': ['wolf'],
  'الذئب': ['wolf'],
};

function getSearchTerms(query: string): string[] {
  const clean = query.trim();
  if (!clean) return [];
  const terms: string[] = [clean];
  for (const [ar, ens] of Object.entries(ARABIC_TO_ENGLISH_TERMS)) {
    if (clean.includes(ar)) {
      terms.push(...ens);
    }
  }
  return Array.from(new Set(terms));
}

function normalizeUrl(url: string, baseUrl: string): string {
  if (!url) return '';
  try {
    if (url.startsWith('//')) return 'https:' + url;
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return new URL(url, baseUrl).href;
  } catch {
    return url;
  }
}

function extractSlugFromUrl(mangaUrl: string): string {
  try {
    const clean = mangaUrl.split('?')[0].replace(/\/$/, '');
    const parts = clean.split('/');
    return parts[parts.length - 1] || '';
  } catch {
    return '';
  }
}

export const rocksMangaSourceHandler: SourceHandler = {
  id: 'rocksmanga',
  name: 'Rocks Manga',
  lang: 'ar',
  baseUrl: BASE_URL,

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const mangas: Manga[] = [];

    try {
      if (query && query.trim()) {
        const searchTerms = getSearchTerms(query);
        for (const term of searchTerms) {
          try {
            const res = await proxiedFetch(
              `${API_BASE}/manga?search=${encodeURIComponent(term)}&page=${page}&limit=24`
            );
            if (!res.ok) continue;
            const data = await res.json();
            const items = data?.items || [];
            for (const item of items) {
              const slug = item.slug || String(item.id);
              const sourceUrl = `${BASE_URL}/manga/${slug}`;
              const id = getUniqueId(sourceUrl);
              if (id && !mangas.some((m) => m.id === id)) {
                mangas.push({
                  id,
                  title: item.title || slug,
                  cover: item.cover_url ? normalizeUrl(item.cover_url, API_BASE) : '',
                  url: sourceUrl,
                  sourceId: 'rocksmanga',
                  latestChapter: item.latest_chapter_number
                    ? `الفصل ${item.latest_chapter_number}`
                    : '',
                });
              }
            }
            if (mangas.length > 0) {
              const lowerTerm = term.toLowerCase();
              mangas.sort((a, b) => {
                const aMatch = a.title.toLowerCase().includes(lowerTerm) || a.id.toLowerCase().includes(lowerTerm) ? 1 : 0;
                const bMatch = b.title.toLowerCase().includes(lowerTerm) || b.id.toLowerCase().includes(lowerTerm) ? 1 : 0;
                return bMatch - aMatch;
              });
              return mangas;
            }
          } catch (err) {
            console.warn(`[RocksManga] API search error for "${term}":`, err);
          }
        }
        return mangas;
      } else {
        const res = await proxiedFetch(`${API_BASE}/manga?page=${page}&limit=24`);
        if (res.ok) {
          const data = await res.json();
          const items = data?.items || [];
          for (const item of items) {
            const slug = item.slug || String(item.id);
            const sourceUrl = `${BASE_URL}/manga/${slug}`;
            const id = getUniqueId(sourceUrl);
            if (id && !mangas.some((m) => m.id === id)) {
              mangas.push({
                id,
                title: item.title || slug,
                cover: item.cover_url ? normalizeUrl(item.cover_url, API_BASE) : '',
                url: sourceUrl,
                sourceId: 'rocksmanga',
                latestChapter: item.latest_chapter_number
                  ? `الفصل ${item.latest_chapter_number}`
                  : '',
              });
            }
          }
          if (mangas.length > 0) return mangas;
        }
      }
    } catch (err) {
      console.warn('[RocksManga] API list failed, falling back to HTML:', err);
    }

    const urlsToTry =
      page > 1 ? [`${BASE_URL}/browse?page=${page}`, `${BASE_URL}/`] : [`${BASE_URL}/`, `${BASE_URL}/browse`];

    for (const targetUrl of urlsToTry) {
      try {
        const response = await proxiedFetch(targetUrl);
        if (!response.ok) continue;
        const html = await response.text();
        const $ = cheerio.load(html);

        $('div.unit, a.unit').each((_idx, el) => {
          const linkEl = $(el).is('a')
            ? $(el)
            : $(el).find('.info a[href*="/manga/"], a[href*="/manga/"]').first();
          const coverEl = $(el).find('img').first();
          const rawLink = linkEl.attr('href');
          if (!rawLink) return;

          const sourceUrl = normalizeUrl(rawLink, BASE_URL);
          const id = getUniqueId(sourceUrl);
          const rawCover =
            coverEl.attr('src') || coverEl.attr('data-src') || coverEl.attr('data-lazy-src') || '';

          let title =
            $(el).find('.info > a[href*="/manga/"], .info h6, h3, h4').first().text().trim() ||
            coverEl.attr('alt')?.trim() ||
            '';
          title = title.replace(/\s+/g, ' ').trim();

          const latestCh = $(el).find('ul.content li:first-child a span:first-child').text().replace(/\s+/g, ' ').trim();

          if (title && title.length > 1 && id && !mangas.some((m) => m.id === id)) {
            mangas.push({
              id,
              title,
              cover: rawCover ? normalizeUrl(rawCover, BASE_URL) : '',
              url: sourceUrl,
              sourceId: 'rocksmanga',
              latestChapter: latestCh,
            });
          }
        });

        if (mangas.length > 0) break;
      } catch (err) {
        console.warn(`[RocksManga] HTML fallback error (${targetUrl}):`, err);
      }
    }

    return mangas;
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    const slug = extractSlugFromUrl(mangaUrl);

    if (slug) {
      try {
        const [detailRes, chRes] = await Promise.all([
          proxiedFetch(`${API_BASE}/manga/${encodeURIComponent(slug)}`, undefined, 2),
          proxiedFetch(`${API_BASE}/manga/${encodeURIComponent(slug)}/chapters?limit=1000`, undefined, 2),
        ]);

        if (detailRes.ok) {
          const detailJson = await detailRes.json();
          const info = detailJson?.manga || detailJson;
          const chJson = chRes.ok ? await chRes.json() : { chapters: [] };
          const rawChapters = Array.isArray(chJson?.chapters) ? chJson.chapters : [];

          rawChapters.sort((a: any, b: any) => {
            const na = parseFloat(String(a.number ?? '0')) || 0;
            const nb = parseFloat(String(b.number ?? '0')) || 0;
            return na - nb;
          });

          const chapters: Chapter[] = rawChapters.map((ch: any) => {
            const chNum = ch.number ?? ch.id;
            const numericCh = parseFloat(String(chNum));
            const fullUrl = `${BASE_URL}/manga/${slug}/chapter/${chNum}`;
            const titleSuffix = ch.title && String(ch.title).trim() ? ` - ${String(ch.title).trim()}` : '';
            return {
              id: getUniqueId(fullUrl),
              name: `الفصل ${chNum}${titleSuffix}`,
              url: fullUrl,
              chapterNumber: Number.isFinite(numericCh) ? numericCh : undefined,
              isLocked: Boolean(ch.isLocked || ch.is_locked),
            };
          });

          if (info?.title) {
            const authorNames = (Array.isArray(info.authors)
              ? info.authors.map((a: any) => cleanMetaValue(a?.name)).filter(Boolean)
              : [cleanMetaValue(info.author)].filter(Boolean)
            ).join('، ');
            const artistNames = (Array.isArray(info.artists)
              ? info.artists.map((a: any) => cleanMetaValue(a?.name)).filter(Boolean)
              : [cleanMetaValue(info.artist)].filter(Boolean)
            ).join('، ');
            const categories = Array.isArray(info.genres)
              ? info.genres.map((g: any) => cleanMetaValue(g?.name)).filter((x): x is string => Boolean(x))
              : [];
            const releaseYear =
              typeof info.release_year === 'number' && info.release_year >= 1950 && info.release_year <= 2035
                ? info.release_year
                : undefined;
            const statusUpper = String(info.status || '').toUpperCase();
            const status =
              statusUpper === 'COMPLETED'
                ? 'مكتمل'
                : statusUpper === 'HIATUS' || statusUpper === 'ON_HOLD'
                ? 'متوقف مؤقتاً'
                : statusUpper === 'ONGOING'
                ? 'مستمر'
                : undefined;

            const description = cleanMetaValue(info.synopsis) || '';
            const altTitles = Array.isArray(info.alternative_titles)
              ? info.alternative_titles.map((t: any) => String(t || '').trim()).filter(Boolean).join('\n')
              : typeof info.alternative_titles === 'string'
                ? info.alternative_titles.trim()
                : undefined;
            const maxNum = chapters.length > 0
              ? Math.max(...chapters.map(c => c.chapterNumber || 0))
              : 0;

            return {
              id: getUniqueId(mangaUrl),
              title: info.title,
              alternativeTitles: altTitles || undefined,
              cover: info.cover_url ? normalizeUrl(info.cover_url, API_BASE) : '',
              description,
              author: authorNames || undefined,
              artist: artistNames || undefined,
              status,
              categories,
              releaseYear,
              rating: typeof info.average_rating === 'number' && info.average_rating > 0 ? info.average_rating : undefined,
              views: typeof info.view_count === 'number' ? info.view_count : undefined,
              url: mangaUrl,
              chapters,
              latestChapter: info.latest_chapter_number
                ? `الفصل ${info.latest_chapter_number}`
                : maxNum > 0
                  ? `الفصل ${maxNum}`
                  : undefined,
              totalChapters: chapters.length,
              sourceId: 'rocksmanga',
            };
          }
        }
      } catch (err) {
        console.warn('[RocksManga] API details failed, falling back to HTML:', err);
      }
    }

    const response = await proxiedFetch(mangaUrl);
    const html = await response.text();
    const $ = cheerio.load(html);

    const title = $('h1[itemProp="name"], h1.entry-title, .series-title, h1').first().text().trim() || slug || 'بدون عنوان';
    const cover =
      $('div.thumb img, .poster img, img.manga-card__cover').first().attr('src') ||
      $('meta[property="og:image"]').attr('content') ||
      '';
    const rawDesc = $('.description .text, div.entry-content p, .summary').first().text().trim() || '';
    const description = cleanMetaValue(rawDesc) || '';

    const chapters: Chapter[] = [];
    $('ul.scroll-sm li.item, .scroll-sm li, ul.cl li, li.wp-manga-chapter').each((_idx, el) => {
      const chapterLink = $(el).find('a').first();
      const rawUrl = chapterLink.attr('href');
      if (!rawUrl) return;
      const fullUrl = normalizeUrl(rawUrl, BASE_URL);
      const chapterName =
        chapterLink.find('span').first().text().replace(/\s+/g, ' ').trim() ||
        chapterLink.text().replace(/\s+/g, ' ').trim();

      if (chapterName && !chapters.some((c) => c.url === fullUrl)) {
        chapters.push({
          id: getUniqueId(fullUrl),
          name: chapterName,
          url: fullUrl,
        });
      }
    });

    const extractChNum = (c: Chapter): number => {
      const m = c.name.match(/(?:الفصل|chapter|ch)\s*([\d.]+)/i) || c.url.match(/\/chapter\/([\d.]+)/i);
      return m ? parseFloat(m[1]) || 0 : 0;
    };
    chapters.sort((a, b) => extractChNum(a) - extractChNum(b));

    return {
      id: getUniqueId(mangaUrl),
      title,
      cover: cover ? normalizeUrl(cover, BASE_URL) : '',
      description,
      url: mangaUrl,
      chapters,
      totalChapters: chapters.length,
      sourceId: 'rocksmanga',
    };
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const response = await proxiedFetch(chapterUrl);
    const html = await response.text();
    const $ = cheerio.load(html);
    const pages: ChapterPage[] = [];
    const seen = new Set<string>();

    const addPage = (rawUrl: string) => {
      if (!rawUrl) return;
      const baseForAsset = rawUrl.startsWith('/storage/') ? API_BASE : BASE_URL;
      const fullUrl = normalizeUrl(rawUrl, baseForAsset);
      if (
        fullUrl.startsWith('http') &&
        !fullUrl.includes('logo') &&
        !fullUrl.includes('banner') &&
        !seen.has(fullUrl)
      ) {
        seen.add(fullUrl);
        pages.push({ url: fullUrl });
      }
    };

    $('script').each((_idx, el) => {
      const text = $(el).html() || '';
      const escapedMatch = text.match(/\\"pages\\":\[([^\]]+)\]/);
      const plainMatch = text.match(/"pages":\[([^\]]+)\]/);
      const rawList = escapedMatch?.[1] || plainMatch?.[1];
      if (rawList) {
        const cleanedJson = `[${rawList.replace(/\\"/g, '"')}]`;
        try {
          const parsed = JSON.parse(cleanedJson);
          if (Array.isArray(parsed)) {
            for (const p of parsed) {
              if (typeof p === 'string') addPage(p);
              else if (p && typeof p.url === 'string') addPage(p.url);
            }
          }
        } catch {
          const urlMatches = rawList.match(/\/storage\/chapters\/[^"\\]+|https?:\/\/[^"\\]+/g) || [];
          urlMatches.forEach(addPage);
        }
      }
    });

    if (pages.length === 0) {
      $(
        'img.page-img, img.reader-page, img[src*="/storage/chapters/"], img.preload-image, div#readerarea img, .entry-content img, .read-container img, .page-break img'
      ).each((_idx, el) => {
        const imageUrl = $(el).attr('src') || $(el).attr('data-src') || $(el).attr('data-lazy-src') || '';
        addPage(imageUrl);
      });
    }

    return pages;
  },
};
