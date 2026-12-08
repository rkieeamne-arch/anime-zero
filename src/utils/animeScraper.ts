import * as cheerio from 'cheerio';
import { Anime, Episode, AnimeStatus } from '../types';
import { proxiedFetch, getProxiedUrl } from '../sources/fetch';

export const ANIME_SOURCE_ORIGIN = 'https://4j.qmeh2db.shop';
export const ANIME_LIST_URL = `${ANIME_SOURCE_ORIGIN}/%d9%82%d8%a7%d8%a6%d9%85%d8%a9-%d8%a7%d9%84%d8%a7%d9%86%d9%85%d9%8a/`;

export interface ResolvedWatchServer {
  name: string;
  url: string;
  quality?: string;
  lazyToken?: {
    episodeUrl: string;
    epId: string;
    token: string;
  };
}

export interface EpisodeDownloadLink {
  serverName: string;
  quality: string;
  language: string;
  url: string;
  lazyToken?: {
    episodeUrl: string;
    epId: string;
    token: string;
  };
}

export interface AnimeListPageResult {
  items: Anime[];
  page: number;
  totalPages: number;
  hasNextPage: boolean;
}

const ANIME_PLACEHOLDER_PATTERN =
  /^(?:-|—|–|\?|؟|0|0\s*دقيقة|00:00|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|قريبا|قريباً|unknown|n\/a|na|none|null|undefined)$/i;

function cleanAnimeInfoValue(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = sanitizeAnimeText(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned || ANIME_PLACEHOLDER_PATTERN.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

function cleanAnimeDescription(raw: string, title?: string): string {
  const cleaned = sanitizeAnimeText(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned || ANIME_PLACEHOLDER_PATTERN.test(cleaned)) return '';

  if (
    /^(?:لم تتم اضافة القصة|لم تتم إضافة القصة|لا توجد قصة|لا يوجد قصة|لا يوجد وصف|قريبا|قريباً|غير متوفرة|غير معروفة?)[.\s]*$/i.test(
      cleaned
    )
  ) {
    return '';
  }

  // Detect stub-only tooltips / empty descriptions like "قصة انمي Title" with no actual synopsis
  let withoutPrefix = cleaned
    .replace(
      /^(?:قصة\s+(?:(?:الموسم|الجزء)\s+\S+\s+من\s+)?(?:انمي|أنمي|فيلم|فلم|أوفا|اوفا|سلسلة)\s+)/i,
      ''
    )
    .trim();

  if (title) {
    const normTitle = title.replace(/\s+/g, ' ').trim();
    if (normTitle && withoutPrefix.toLowerCase().startsWith(normTitle.toLowerCase())) {
      withoutPrefix = withoutPrefix.slice(normTitle.length).replace(/^[\s:.\-–—]+/, '').trim();
    }
  }

  if (!withoutPrefix || withoutPrefix.length < 10) {
    return '';
  }

  return cleaned;
}

// Rewrite canonical animee4up.com / anime4up.* / 4k.qqv2tio.shop links to 4j.qmeh2db.shop
export function normalizeAnimeSourceUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    return `${ANIME_SOURCE_ORIGIN}${trimmed}`;
  }
  return trimmed.replace(
    /^https?:\/\/(?:[a-z0-9-]+\.)?(?:animee4up\.com|anime4up\.[a-z]+|4j\.qmeh2db\.shop|4k\.qqv2tio\.shop)/i,
    ANIME_SOURCE_ORIGIN
  );
}

// Remove any upstream source branding from titles, descriptions, and server names
export function sanitizeAnimeText(text: string): string {
  if (!text) return '';
  return text
    .replace(/anime4up\s*([0-9]*)/gi, (_, num) => (num ? `سيرفر رئيسي ${num}` : 'سيرفر رئيسي'))
    .replace(/animee4up|انمي فور اب|انمي فور آب|witanime|wit\s*anime|ristoanime|4j\.qmeh2db\.shop|4k\.qqv2tio\.shop/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTitle(title: string): string {
  if (!title) return '';
  return sanitizeAnimeText(title)
    .replace(/^(?:مشاهدة و تحميل|مشاهدة وتحميل|جميع حلقات|انمي)\s+/i, '')
    .replace(/\s+(?:مترجمة اون لاين|مترجم اون لاين|اون لاين)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseEpisodeNumber(titleText: string, fallbackUrl?: string): number {
  const cleanSeasonNoise = (str: string) =>
    str
      .replace(/\b\d+(?:st|nd|rd|th)[-_ ]*season\b/gi, ' ')
      .replace(/(?:season|part|الموسم|الجزء)[-_ ]*\d+/gi, ' ')
      .replace(/\b4j\.qmeh2db\.shop\b/gi, ' ');

  const tryExtract = (raw: string): number | null => {
    if (!raw) return null;
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {}
    const cleaned = cleanSeasonNoise(decoded);
    const epMatch = cleaned.match(
      /(?:الحلقة\s*الخاصة|الحلقة|الحلقه|الأوفا|الاوفا|اوفا|أوفا|الفلم|الفيلم|فلم|فيلم|episode|ep|ova|ona|special|movie)[-_ :\s]*([\d]+(?:\.[\d]+)?)/i
    );
    if (epMatch) {
      const n = parseFloat(epMatch[1]);
      if (!isNaN(n)) return n;
    }
    const plainMatch = cleaned.trim().match(/^(\d+(?:\.\d+)?)$/);
    if (plainMatch) {
      const n = parseFloat(plainMatch[1]);
      if (!isNaN(n)) return n;
    }
    return null;
  };

  const fromLabel = tryExtract(titleText);
  if (fromLabel !== null) return fromLabel;

  if (fallbackUrl) {
    const fromUrl = tryExtract(fallbackUrl);
    if (fromUrl !== null) return fromUrl;
  }

  const stripped = cleanSeasonNoise(titleText);
  const singleNumMatch = stripped.match(/\b(\d+(?:\.\d+)?)\b/);
  if (singleNumMatch) {
    const n = parseFloat(singleNumMatch[1]);
    if (!isNaN(n)) return n;
  }
  return 1;
}

function formatEpisodeLabel(rawLabel: string, epNum: number, epUrl?: string): string {
  const cleaned = sanitizeAnimeText(rawLabel)
    .replace(/^(?:مشاهدة و تحميل|مشاهدة وتحميل)\s+/i, '')
    .replace(/\s+(?:مترجمة اون لاين|مترجم اون لاين|اون لاين|مترجمة|مترجم)$/i, '')
    .trim();

  if (cleaned) {
    if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
      return `الحلقة ${cleaned}`;
    }
    if (/(?:الحلقة|الحلقه|الأوفا|الاوفا|أوفا|اوفا|الفلم|الفيلم|فلم|فيلم|خاصة|خاص)/i.test(cleaned)) {
      return cleaned;
    }
  }

  if (epUrl) {
    let decoded = epUrl;
    try {
      decoded = decodeURIComponent(epUrl);
    } catch {}
    if (/فيلم|فلم|movie/i.test(decoded)) return epNum > 1 ? `الفلم ${epNum}` : 'الفلم';
    if (/أوفا|اوفا|ova/i.test(decoded)) return `الأوفا ${epNum}`;
    if (/خاصة|special/i.test(decoded)) return `حلقة خاصة ${epNum}`;
  }

  return `الحلقة ${epNum}`;
}

function mapAnimeStatusText(raw: string): AnimeStatus | undefined {
  if (!raw) return undefined;
  const txt = raw.trim();
  if (txt.includes('مكتمل') || txt.includes('منتهي') || txt.includes('تمت')) return 'مكتمل';
  if (txt.includes('متوقف')) return 'متوقف مؤقتاً';
  if (txt.includes('مستمر') || txt.includes('يعرض') || txt.includes('حاليا') || txt.includes('يعرض الان')) return 'مستمر';
  return undefined;
}

function extractSlugId(url: string, prefix = 'anime'): string {
  try {
    const decoded = decodeURIComponent(url);
    const slug = decoded.split('/').filter(Boolean).pop() || url;
    return `${prefix}-${slug}`;
  } catch {
    const slug = url.split('/').filter(Boolean).pop() || url;
    return `${prefix}-${slug}`;
  }
}

function parseCardElement($: cheerio.CheerioAPI, el: any, isEpisodeCard = false): Anime | null {
  const card = $(el);
  const titleLink = card.find('.anime-card-title h3 a').first();
  const overlayLink = card.find('.anime-card-poster a.overlay').first();
  const epNumLink = card.find('.anime-card-poster .ep_num a').first();

  const seriesHrefRaw = titleLink.attr('href') || (!isEpisodeCard ? overlayLink.attr('href') : '') || '';
  const epHrefRaw = epNumLink.attr('href') || (isEpisodeCard ? overlayLink.attr('href') : '') || '';

  const seriesUrl = normalizeAnimeSourceUrl(seriesHrefRaw || epHrefRaw);
  if (!seriesUrl) return null;

  const imgEl = card.find('.anime-card-poster img').first();
  const rawTitle =
    titleLink.text().trim() ||
    card.find('.anime-card-title').attr('title') ||
    imgEl.attr('alt') ||
    '';
  const title = cleanTitle(rawTitle);
  if (!title || title.length < 2) return null;

  const rawCover = imgEl.attr('src') || imgEl.attr('data-image') || imgEl.attr('data-src') || '';
  const coverUrl = rawCover ? getProxiedUrl(rawCover) : '';

  const typeLabel = cleanAnimeInfoValue(card.find('.anime-card-type').text());
  const rawStatusText = card.find('.anime-card-status').text().trim();
  const status = mapAnimeStatusText(rawStatusText);
  const rawDesc = card.find('.anime-card-title').attr('data-content') || '';
  const description = cleanAnimeDescription(rawDesc, title);

  const epText = epNumLink.text().trim();
  const epUrl = normalizeAnimeSourceUrl(epHrefRaw);
  const epNum = epText || epUrl ? parseEpisodeNumber(epText, epUrl) : 1;

  const categories = typeLabel && typeLabel.length < 24 ? [typeLabel] : [];
  const id = extractSlugId(seriesUrl, 'anime');

  const episodes: Episode[] = epUrl
    ? [
        {
          id: epUrl,
          animeId: id,
          title: formatEpisodeLabel(epText, epNum, epUrl),
          episodeNumber: epNum,
          servers: [],
        },
      ]
    : [];

  return {
    id,
    title,
    coverUrl,
    rawCoverUrl: rawCover,
    description,
    status,
    categories,
    animeType: typeLabel || undefined,
    episodes,
    latestEpisode: epText ? formatEpisodeLabel(epText, epNum, epUrl) : typeLabel || undefined,
    sourceUrl: seriesUrl,
    sourceId: 'anime',
  };
}

let cachedHomeHtml: { html: string; ts: number } | null = null;
let inflightHomeHtmlPromise: Promise<string> | null = null;
const cachedCatalogPages = new Map<number, { data: AnimeListPageResult; ts: number }>();
const inflightCatalogPages = new Map<number, Promise<AnimeListPageResult>>();

async function fetchAnimeHomeHtml(force = false): Promise<string> {
  if (!force && cachedHomeHtml && Date.now() - cachedHomeHtml.ts < 60_000) {
    return cachedHomeHtml.html;
  }
  if (inflightHomeHtmlPromise) {
    return inflightHomeHtmlPromise;
  }

  const run = (async () => {
    try {
      const res = await proxiedFetch(
        `${ANIME_SOURCE_ORIGIN}/`,
        force ? { bypassCache: true } : undefined,
        2
      );
      if (!res.ok) throw new Error(`Status: ${res.status}`);
      const html = await res.text();
      if (html && html.length > 200) {
        cachedHomeHtml = { html, ts: Date.now() };
      }
      return html;
    } catch (err) {
      if (cachedHomeHtml?.html) {
        return cachedHomeHtml.html;
      }
      throw err;
    } finally {
      if (inflightHomeHtmlPromise === run) {
        inflightHomeHtmlPromise = null;
      }
    }
  })();

  inflightHomeHtmlPromise = run;
  return run;
}

export async function fetchAnimeListPage(
  page: number = 1,
  force: boolean = false
): Promise<AnimeListPageResult> {
  const safePage = Math.max(1, Math.floor(page));
  if (!force) {
    const cached = cachedCatalogPages.get(safePage);
    if (cached && Date.now() - cached.ts < 120_000) {
      return cached.data;
    }
  }

  const existingInflight = inflightCatalogPages.get(safePage);
  if (existingInflight) {
    return existingInflight;
  }

  const run = (async (): Promise<AnimeListPageResult> => {
    try {
      const pageUrl = safePage === 1 ? ANIME_LIST_URL : `${ANIME_LIST_URL}page/${safePage}/`;
      const res = await proxiedFetch(pageUrl, force ? { bypassCache: true } : undefined, 2);
      if (!res.ok) {
        return (
          cachedCatalogPages.get(safePage)?.data || {
            items: [],
            page: safePage,
            totalPages: safePage,
            hasNextPage: false,
          }
        );
      }

      const html = await res.text();
      const $ = cheerio.load(html);
      const items: Anime[] = [];
      const seen = new Set<string>();

      $('.anime-card-themex').each((_, el) => {
        const parsed = parseCardElement($, el, false);
        if (parsed && !seen.has(parsed.id)) {
          seen.add(parsed.id);
          items.push(parsed);
        }
      });

      let maxPage = safePage;
      $('a.page-numbers, span.page-numbers').each((_, el) => {
        const clone = $(el).clone();
        clone.find('.screen-reader-text').remove();
        const matches = clone.text().match(/\d+/g);
        if (matches) {
          for (const tok of matches) {
            const n = parseInt(tok, 10);
            if (!isNaN(n) && n > maxPage && n < 10000) maxPage = n;
          }
        }
      });

      const hasNext =
        items.length > 0 &&
        ($('a.next.page-numbers').length > 0 || safePage < maxPage);

      const result: AnimeListPageResult = {
        items,
        page: safePage,
        totalPages: Math.max(maxPage, hasNext ? safePage + 1 : safePage),
        hasNextPage: hasNext,
      };

      if (items.length > 0) {
        cachedCatalogPages.set(safePage, { data: result, ts: Date.now() });
      }
      return result;
    } catch (err: any) {
      const fallback = cachedCatalogPages.get(safePage)?.data;
      if (fallback) {
        return fallback;
      }
      console.warn(`[Anime Scraper] fetchAnimeListPage(${safePage}) failed:`, err?.message || err);
      return { items: [], page: safePage, totalPages: safePage, hasNextPage: false };
    } finally {
      inflightCatalogPages.delete(safePage);
    }
  })();

  inflightCatalogPages.set(safePage, run);
  return run;
}

export async function fetchLatestEpisodes(force = false): Promise<Anime[]> {
  try {
    const html = await fetchAnimeHomeHtml(force);
    const $ = cheerio.load(html);
    const results: Anime[] = [];
    const seen = new Set<string>();

    $('#wa-latest-episodes-grid .anime-card-themex').each((_, el) => {
      const parsed = parseCardElement($, el, true);
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id);
        results.push(parsed);
      }
    });

    if (results.length === 0) {
      $('.anime-card-themex').each((_, el) => {
        if ($(el).find('.ep_num a').length === 0) return;
        const parsed = parseCardElement($, el, true);
        if (parsed && !seen.has(parsed.id)) {
          seen.add(parsed.id);
          results.push(parsed);
        }
      });
    }

    return results;
  } catch (err: any) {
    console.warn('[Anime Scraper] fetchLatestEpisodes failed:', err?.message || err);
    return [];
  }
}

export async function fetchLatestSeries(homeOnly = false, force = false): Promise<Anime[]> {
  try {
    const [homeHtml, page1Result] = await Promise.all([
      fetchAnimeHomeHtml(force).catch(() => ''),
      homeOnly ? Promise.resolve(null) : fetchAnimeListPage(1, force).catch(() => null),
    ]);

    const seriesList: Anime[] = [];
    const seen = new Set<string>();

    const pushItem = (item: Anime | null) => {
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        seriesList.push(item);
      }
    };

    if (homeHtml) {
      const $h = cheerio.load(homeHtml);
      const latestAddedWidgets: any[] = [];
      const seasonalNewWidgets: any[] = [];

      $h('.main-widget').each((_, widget) => {
        if ($h(widget).find('#wa-latest-episodes-grid').length > 0) return;
        const headText = $h(widget).find('.main-didget-head h2, .main-didget-head h3').first().text().trim();
        if (!headText) return;
        // Skip pinned shows and continue-watching widgets so newly added anime always appear first
        if (headText.includes('المثبتة') || headText.includes('تابع المشاهدة') || headText.includes('الحلقات')) {
          return;
        }
        if (headText.includes('أحدث الأنميات')) {
          latestAddedWidgets.push(widget);
        } else if (headText.includes('أحدث أنميات') || headText.includes('جديد')) {
          seasonalNewWidgets.push(widget);
        }
      });

      // Extract literally newest added anime series first, then seasonal new anime
      for (const widget of [...latestAddedWidgets, ...seasonalNewWidgets]) {
        $h(widget).find('.anime-card-themex').each((_, el) => {
          if ($h(el).find('.ep_num a').length > 0) return;
          pushItem(parseCardElement($h, el, false));
        });
      }

      // Fallback only if upstream changed widget headings
      if (seriesList.length === 0) {
        $h('.anime-card-themex').each((_, el) => {
          if ($h(el).closest('#wa-latest-episodes-grid').length > 0) return;
          if ($h(el).find('.ep_num a').length > 0) return;
          const widgetHead = $h(el).closest('.main-widget').find('.main-didget-head').text();
          if (widgetHead.includes('المثبتة') || widgetHead.includes('تابع المشاهدة')) return;
          pushItem(parseCardElement($h, el, false));
        });
      }
    }

    if (page1Result && page1Result.items.length > 0) {
      for (const item of page1Result.items) {
        pushItem(item);
      }
    }

    return seriesList;
  } catch (err: any) {
    console.error('[Anime Scraper] fetchLatestSeries failed:', err?.message || err);
    return [];
  }
}

export async function searchAnime(query: string): Promise<Anime[]> {
  if (!query || query.trim() === '') return [];
  try {
    const searchUrl = `${ANIME_SOURCE_ORIGIN}/?s=${encodeURIComponent(query.trim())}&search_param=animes`;
    const res = await proxiedFetch(searchUrl, undefined, 2);
    if (!res.ok) throw new Error(`Status: ${res.status}`);
    const html = await res.text();
    const $ = cheerio.load(html);

    const results: Anime[] = [];
    const seen = new Set<string>();

    $('.anime-card-themex').each((_, el) => {
      const parsed = parseCardElement($, el, false);
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id);
        results.push(parsed);
      }
    });

    return results;
  } catch (err: any) {
    console.warn('[Anime Scraper] searchAnime failed:', err?.message || err);
    return [];
  }
}

export async function fetchAnimeDetails(animeUrl: string): Promise<Anime | null> {
  try {
    const targetUrl = normalizeAnimeSourceUrl(animeUrl);
    const res = await proxiedFetch(targetUrl, undefined, 2);
    if (!res.ok) throw new Error(`Status: ${res.status}`);
    const html = await res.text();
    const $ = cheerio.load(html);

    const rawH1 =
      $('h1.anime-details-title').first().text().trim() ||
      $('h1').first().text().trim() ||
      $('title').text().split('-')[0].trim();
    const title = cleanTitle(rawH1) || 'أنمي';

    const thumbImg = $('.anime-thumbnail img').first();
    const rawCover =
      thumbImg.attr('src') ||
      thumbImg.attr('data-image') ||
      thumbImg.attr('data-src') ||
      '';
    const coverUrl = rawCover ? getProxiedUrl(rawCover) : '';

    const rawStory = $('.anime-story').first().text().trim();
    const description = cleanAnimeDescription(rawStory, title);

    let statusText: AnimeStatus | undefined = undefined;
    let releaseYear: number | undefined = undefined;
    let season: string | undefined = undefined;
    let animeType: string | undefined = undefined;
    let sourceMaterial: string | undefined = undefined;
    let episodeDuration: string | undefined = undefined;

    $('.anime-info').each((_, el) => {
      const txt = $(el).text().replace(/\s+/g, ' ').trim();
      const rawVal = txt.includes(':') ? txt.split(':').slice(1).join(':').trim() : txt;
      const val = cleanAnimeInfoValue(rawVal);

      if (txt.includes('الحالة') || txt.includes('حالة الأنمي')) {
        if (val) statusText = mapAnimeStatusText(val);
      }
      if (txt.includes('بداية العرض') || txt.includes('تاريخ الإصدار') || txt.includes('السنة')) {
        if (val) {
          const yMatch = val.match(/\b(19\d\d|20\d\d)\b/);
          if (yMatch) {
            const yr = parseInt(yMatch[1], 10);
            if (yr >= 1950 && yr <= 2035) releaseYear = yr;
          }
        }
      }
      if (txt.includes('الموسم:') && val) {
        season = val;
        if (!releaseYear) {
          const yMatch = val.match(/\b(19\d\d|20\d\d)\b/);
          if (yMatch) {
            const yr = parseInt(yMatch[1], 10);
            if (yr >= 1950 && yr <= 2035) releaseYear = yr;
          }
        }
      }
      if (txt.includes('نوع الأنمي:') && val) {
        animeType = val;
      }
      if (txt.includes('المصدر:') && val) {
        sourceMaterial = val;
      }
      if (txt.includes('مدة الحلقة:') && val) {
        episodeDuration = val;
      }
    });

    // Only inspect status badges belonging to this anime's detail header (never related anime cards)
    if (!statusText) {
      const scopedStatusEl = $(
        '.anime-details .anime-card-status, .anime-thumbnail .anime-card-status, .anime-details a[href*="anime-status"], .anime-details a[href*="/status/"]'
      ).first();
      const cardStatus = scopedStatusEl.text().trim();
      if (cardStatus) {
        statusText = mapAnimeStatusText(cardStatus);
      }
    }

    const categories: string[] = [];
    $('.anime-genres li a').each((_, el) => {
      const cat = cleanAnimeInfoValue($(el).text());
      if (cat && !categories.includes(cat)) categories.push(cat);
    });

    const animeId = extractSlugId(targetUrl, 'anime');
    const episodes: Episode[] = [];
    const seenEpUrls = new Set<string>();

    // Episode cards on series page (strictly require /episode/ link and skip related series cards)
    $('.anime-card-themex').each((_, el) => {
      const epAnchor = $(el).find('.ep_num a').first();
      const overlayAnchor = $(el).find('.anime-card-poster a.overlay').first();
      const epHrefRaw = epAnchor.attr('href') || overlayAnchor.attr('href') || '';
      if (!epHrefRaw || !epHrefRaw.includes('/episode/')) return;
      const epFullUrl = normalizeAnimeSourceUrl(epHrefRaw);
      if (seenEpUrls.has(epFullUrl)) return;
      seenEpUrls.add(epFullUrl);

      const epLabel = epAnchor.text().trim() || overlayAnchor.attr('aria-label') || '';
      const epNum = parseEpisodeNumber(epLabel, epFullUrl);

      episodes.push({
        id: epFullUrl,
        animeId,
        title: formatEpisodeLabel(epLabel, epNum, epFullUrl),
        episodeNumber: epNum,
        servers: [],
      });
    });

    // Scoped fallback scan inside episode container selectors only
    if (episodes.length === 0) {
      $('#DivEpisodesList a[href*="/episode/"], .episodes-list a[href*="/episode/"], .all-episodes a[href*="/episode/"], .anime-episodes a[href*="/episode/"]').each(
        (_, el) => {
          const epHrefRaw = $(el).attr('href') || '';
          if (!epHrefRaw) return;
          const epFullUrl = normalizeAnimeSourceUrl(epHrefRaw);
          if (seenEpUrls.has(epFullUrl)) return;
          seenEpUrls.add(epFullUrl);

          const epLabel = $(el).text().trim() || $(el).attr('aria-label') || '';
          const epNum = parseEpisodeNumber(epLabel, epFullUrl);

          episodes.push({
            id: epFullUrl,
            animeId,
            title: formatEpisodeLabel(epLabel, epNum, epFullUrl),
            episodeNumber: epNum,
            servers: [],
          });
        }
      );
    }

    episodes.sort((a, b) => a.episodeNumber - b.episodeNumber);

    return {
      id: animeId,
      title,
      coverUrl,
      rawCoverUrl: rawCover,
      description,
      status: statusText,
      categories,
      releaseYear,
      season,
      animeType,
      sourceMaterial,
      episodeDuration,
      episodes,
      latestEpisode: episodes.length > 0 ? episodes[episodes.length - 1].title : undefined,
      sourceUrl: targetUrl,
      sourceId: 'anime',
    };
  } catch (err: any) {
    console.error('[Anime Scraper] fetchAnimeDetails failed:', err?.message || err);
    return null;
  }
}

const ANIME_MIRROR_EMBED_HOST_RX =
  /(?:^|\.)(?:animee4up\.com|anime4up\.[a-z]+|qmeh2db\.shop|qqv2tio\.shop|fbpue2d\.shop|friwduh\.shop|eyshq\.com|q4m8e7f\.shop|q9k3a2g\.shop|r46woqy\.shop|rvi65xb\.shop|s4djq44\.shop|si76d4j\.shop|swt3ir4\.shop|sxszrr4\.shop|sy462wn\.shop)$/i;

export function toPlayableEmbedUrl(rawUrl: string): string {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (ANIME_MIRROR_EMBED_HOST_RX.test(parsed.hostname)) {
      return `/api/anime/embed-proxy?url=${encodeURIComponent(parsed.href)}`;
    }
  } catch {}
  return rawUrl;
}

export async function resolveWatchServerToken(
  episodeUrl: string,
  epId: string,
  token: string
): Promise<string | null> {
  const normalizedEp = normalizeAnimeSourceUrl(episodeUrl);
  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/anime/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeUrl: normalizedEp, epId, token }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json?.play ? toPlayableEmbedUrl(json.play) : null;
    }

    const parsedEp = new URL(normalizedEp);
    const canonicalEpUrl = `https://animee4up.com${parsedEp.pathname}`;
    const resolveTarget = `${ANIME_SOURCE_ORIGIN}${parsedEp.pathname}?a4sl_media=1`;
    const res = await fetch(resolveTarget, {
      method: 'POST',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://animee4up.com',
        Referer: canonicalEpUrl,
      },
      body: new URLSearchParams({
        ep: String(epId),
        kind: 'watch',
        id: String(token),
      }).toString(),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.play || null;
  } catch {
    return null;
  }
}

const cachedEpisodeHtml = new Map<string, { html: string; ts: number }>();
const cachedEpisodeDownloads = new Map<string, { links: EpisodeDownloadLink[]; ts: number }>();

async function getEpisodePageHtml(normalizedEpisodeUrl: string, force = false): Promise<string> {
  if (!force) {
    const cached = cachedEpisodeHtml.get(normalizedEpisodeUrl);
    if (cached && Date.now() - cached.ts < 90_000) {
      return cached.html;
    }
  }
  const res = await proxiedFetch(normalizedEpisodeUrl, force ? { bypassCache: true } : undefined);
  if (!res.ok) throw new Error(`Status: ${res.status}`);
  const html = await res.text();
  cachedEpisodeHtml.set(normalizedEpisodeUrl, { html, ts: Date.now() });
  return html;
}

function extractEpisodeIdFromHtml(html: string): string {
  const fromConst = html.match(/const\s+episodeId\s*=\s*(\d+)/)?.[1];
  if (fromConst) return fromConst;
  const fromDlObj = html.match(/\{ep\s*:\s*(\d+)\s*,\s*kind\s*:\s*['"](?:download|watch)['"]/i)?.[1];
  if (fromDlObj) return fromDlObj;
  const fromDataAttr = html.match(/data-episode-id=["'](\d+)["']/i)?.[1];
  return fromDataAttr || '';
}

export async function resolveDownloadLinkToken(
  episodeUrl: string,
  epId: string,
  token: string
): Promise<string | null> {
  const normalizedEp = normalizeAnimeSourceUrl(episodeUrl);
  try {
    if (typeof window !== 'undefined') {
      const res = await fetch('/api/anime/resolve-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeUrl: normalizedEp, epId, token }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return typeof json?.url === 'string' && /^https?:\/\//i.test(json.url) ? json.url : null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchEpisodeDownloads(
  episodeUrl: string,
  force = false
): Promise<EpisodeDownloadLink[]> {
  try {
    const targetUrl = normalizeAnimeSourceUrl(episodeUrl);
    if (!targetUrl) return [];

    if (!force) {
      const cached = cachedEpisodeDownloads.get(targetUrl);
      if (cached && Date.now() - cached.ts < 180_000) {
        return cached.links;
      }
    }

    const html = await getEpisodePageHtml(targetUrl, force);
    const $ = cheerio.load(html);
    const epId = extractEpisodeIdFromHtml(html);

    interface RawDownloadRow {
      serverName: string;
      quality: string;
      language: string;
      token: string;
      directHref: string;
    }

    const rawRows: RawDownloadRow[] = [];
    const seenTokens = new Set<string>();

    $('#download table tbody tr, .download-list table tbody tr, .episode-download-container table tbody tr').each((_, row) => {
      const tr = $(row);
      const linkAnchor = tr.find('td.td-link a, a[data-a4sl-download], a').first();
      const token = (linkAnchor.attr('data-a4sl-download') || '').trim();
      const hrefRaw = (linkAnchor.attr('href') || '').trim();
      const directHref = /^https?:\/\//i.test(hrefRaw) ? hrefRaw : '';

      if (!token && !directHref) return;
      const dedupeKey = token || directHref;
      if (seenTokens.has(dedupeKey)) return;
      seenTokens.add(dedupeKey);

      const serverRaw =
        tr.find('td.td-server .server-name').first().text().trim() ||
        tr.find('td.td-server').first().text().trim() ||
        tr.find('td').eq(1).text().trim();
      const qualityRaw =
        tr.find('td.td-quality').first().text().trim() ||
        tr.find('td').eq(2).text().trim();
      const langRaw =
        tr.find('td.td-lang').first().text().trim() ||
        tr.find('td').eq(3).text().trim();

      rawRows.push({
        serverName: sanitizeAnimeText(serverRaw) || 'سيرفر تحميل',
        quality: sanitizeAnimeText(qualityRaw) || 'جودة متعددة',
        language: sanitizeAnimeText(langRaw) || 'مترجم',
        token,
        directHref,
      });
    });

    if (rawRows.length === 0) {
      return [];
    }

    // Eagerly resolve primary download mirrors (up to 10 in two parallel waves) so direct <a> links work instantaneously
    const immediateLimit = Math.min(10, rawRows.length);
    const immediateResolved: (EpisodeDownloadLink | null)[] = [];
    for (let i = 0; i < immediateLimit; i += 5) {
      const chunk = rawRows.slice(i, i + 5);
      const chunkOut = await Promise.all(
        chunk.map(async (row): Promise<EpisodeDownloadLink | null> => {
          if (row.directHref) {
            return {
              serverName: row.serverName,
              quality: row.quality,
              language: row.language,
              url: row.directHref,
            };
          }
          if (!epId || !row.token) return null;
          const resolvedUrl = await resolveDownloadLinkToken(targetUrl, epId, row.token);
          if (!resolvedUrl) return null;
          return {
            serverName: row.serverName,
            quality: row.quality,
            language: row.language,
            url: resolvedUrl,
          };
        })
      );
      immediateResolved.push(...chunkOut);
    }

    const links: EpisodeDownloadLink[] = immediateResolved.filter(
      (item): item is EpisodeDownloadLink => Boolean(item)
    );

    for (const row of rawRows.slice(immediateLimit)) {
      if (row.directHref) {
        links.push({
          serverName: row.serverName,
          quality: row.quality,
          language: row.language,
          url: row.directHref,
        });
      } else if (epId && row.token) {
        links.push({
          serverName: row.serverName,
          quality: row.quality,
          language: row.language,
          url: `lazy://${row.token}`,
          lazyToken: {
            episodeUrl: targetUrl,
            epId,
            token: row.token,
          },
        });
      }
    }

    if (links.length > 0) {
      cachedEpisodeDownloads.set(targetUrl, { links, ts: Date.now() });
    }
    return links;
  } catch (err: any) {
    console.error('[Anime Scraper] fetchEpisodeDownloads failed:', err?.message || err);
    return [];
  }
}

export async function fetchWatchServers(watchUrl: string): Promise<ResolvedWatchServer[]> {
  try {
    const targetUrl = normalizeAnimeSourceUrl(watchUrl);
    const html = await getEpisodePageHtml(targetUrl);
    const $ = cheerio.load(html);

    const epId = extractEpisodeIdFromHtml(html);

    const rawServers: { name: string; quality: string; token: string }[] = [];

    $('#episode-servers li[data-watch]').each((_, el) => {
      const token = $(el).attr('data-watch') || '';
      if (!token) return;

      const rawName = $(el).find('.watch-server-name').text().trim() || $(el).text().trim();
      const quality = $(el).find('.quality').text().trim();
      const cleanName = sanitizeAnimeText(rawName) || 'سيرفر مشاهدة';
      const displayName = quality ? `${cleanName} (${quality})` : cleanName;

      rawServers.push({
        name: displayName,
        quality,
        token,
      });
    });

    if (rawServers.length > 0 && epId) {
      // Resolve the top 5 servers immediately in parallel for instant playback; keep remaining as lazy tokens
      const immediateCount = Math.min(5, rawServers.length);
      const immediateResolved = await Promise.all(
        rawServers.slice(0, immediateCount).map(async (srv): Promise<ResolvedWatchServer | null> => {
          if (/^https?:\/\//i.test(srv.token)) {
            return { name: srv.name, url: toPlayableEmbedUrl(srv.token), quality: srv.quality };
          }
          const playUrl = await resolveWatchServerToken(targetUrl, epId, srv.token);
          if (!playUrl) return null;
          return {
            name: srv.name,
            url: toPlayableEmbedUrl(playUrl),
            quality: srv.quality,
          };
        })
      );

      const results: ResolvedWatchServer[] = immediateResolved.filter(
        (x): x is ResolvedWatchServer => Boolean(x)
      );

      for (const srv of rawServers.slice(immediateCount)) {
        if (/^https?:\/\//i.test(srv.token)) {
          results.push({ name: srv.name, url: toPlayableEmbedUrl(srv.token), quality: srv.quality });
        } else {
          results.push({
            name: srv.name,
            url: `lazy://${srv.token}`,
            quality: srv.quality,
            lazyToken: {
              episodeUrl: targetUrl,
              epId,
              token: srv.token,
            },
          });
        }
      }

      if (results.length > 0) return results;
    }

    // Fallback: direct iframes on page
    const fallbackServers: ResolvedWatchServer[] = [];
    $('iframe').each((i, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src') || '';
      if (src && /^https?:\/\//i.test(src)) {
        fallbackServers.push({
          name: `سيرفر رئيسي ${i + 1}`,
          url: toPlayableEmbedUrl(src),
        });
      }
    });

    return fallbackServers;
  } catch (err: any) {
    console.error('[Anime Scraper] fetchWatchServers failed:', err?.message || err);
    return [];
  }
}
