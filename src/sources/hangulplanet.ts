import { load } from 'cheerio';
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { proxiedFetch, getProxiedUrl } from './fetch';

const BASE_URL = 'https://hangulplanet.com';

const ARABIC_TO_EN_KEYWORDS: Record<string, string[]> = {
  'ملاك': ['angel'],
  'موريم': ['murim'],
  'قتل': ['kill'],
  'فوري': ['instant'],
  'ساحر': ['wizard', 'sorcerer', 'mage', 'magic', 'grimoire'],
  'الساحر': ['wizard', 'sorcerer', 'mage', 'magic'],
  'برج': ['tower'],
  'البرج': ['tower'],
  'تسلق': ['climbing', 'climb'],
  'زمن': ['time'],
  'الزمن': ['time'],
  'توقف': ['stop'],
  'ايقاف': ['stop'],
  'إيقاف': ['stop'],
  'سفينة': ['ship'],
  'السفينة': ['ship'],
  'غرق': ['flooded'],
  'طوفان': ['flooded'],
  'فيضان': ['flooded'],
  'مستوى': ['level', 'levels'],
  'اقصى': ['max'],
  'أقصى': ['max'],
  'عامل': ['worker'],
  'متقاعد': ['retired'],
  'راحة': ['rest'],
  'ملجأ': ['shelter'],
  'مأوى': ['shelter'],
  'نبوءة': ['prophecy'],
  'النبوءة': ['prophecy'],
  'كتاب': ['book', 'grimoire'],
  'نهاية العالم': ['apocalypse'],
  'قيامة': ['apocalypse'],
  'مصاص دماء': ['vampire'],
  'دماء': ['vampire'],
  'متاهة': ['labyrinth'],
  'تجارة': ['business'],
  'سيول': ['seoul'],
  'شيطان': ['demon'],
  'سماوي': ['heavenly'],
  'شيطان سماوي': ['heavenly demon'],
  'هادئ': ['quietly'],
  'عبقري': ['genius'],
  'لوجستي': ['logistics'],
  'مركز': ['center'],
  'اخفاء': ['hiding'],
  'إخفاء': ['hiding'],
  'نفق': ['tunnel', 'tunnels'],
  'انفاق': ['tunnels'],
  'أنفاق': ['tunnels'],
  'زراعة': ['xianxia', 'cultivation'],
  'هاوية': ['abyss'],
  'الهاوية': ['abyss'],
  'عالم': ['world'],
  'العالم': ['world'],
  'نظام': ['system'],
  'تنين': ['dragon'],
  'ملك': ['king'],
  'سيف': ['sword'],
  'وحش': ['monster'],
  'ظل': ['shadow'],
  'اله': ['god'],
  'إله': ['god'],
  'قوة': ['power'],
  'تناسخ': ['reincarnation'],
  'تجسيد': ['reincarnation']
};

function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[-_:/.,!?()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeNovelUrl(rawUrl: string): string {
  let cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl.startsWith('http')) {
    cleanUrl = `${BASE_URL}${cleanUrl.startsWith('/') ? '' : '/'}${cleanUrl}`;
  }
  cleanUrl = cleanUrl.split('#')[0].split('?')[0].replace(/\/$/, '');
  const novelSlugMatch = cleanUrl.match(/^(https?:\/\/[^/]+\/novel\/[^/]+)/i);
  if (novelSlugMatch) {
    return novelSlugMatch[1];
  }
  return cleanUrl;
}

function extractHangulImageUrl(rawSrc?: string): string {
  if (!rawSrc) return '';
  const trimmed = rawSrc.trim();
  if (!trimmed) return '';

  if (trimmed.includes('/_next/image')) {
    try {
      const parsed = new URL(trimmed, BASE_URL);
      const innerUrl = parsed.searchParams.get('url');
      if (innerUrl) {
        return innerUrl.startsWith('http') ? innerUrl : `${BASE_URL}${innerUrl.startsWith('/') ? '' : '/'}${innerUrl}`;
      }
    } catch {
      // ignore URL parse failure
    }
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `${BASE_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function parseChapterNumberFromUrl(href: string): number {
  const dashDecimalMatch = href.match(/\/chapter-(\d+)-(\d+)(?:[/?#]|$)/i);
  if (dashDecimalMatch) {
    return parseFloat(`${dashDecimalMatch[1]}.${dashDecimalMatch[2]}`);
  }
  const simpleMatch = href.match(/\/chapter-(\d+(?:\.\d+)?)(?:[/?#]|$)/i);
  if (simpleMatch) {
    return parseFloat(simpleMatch[1]);
  }
  const fallbackMatch = href.match(/(\d+(?:\.\d+)?)/);
  return fallbackMatch ? parseFloat(fallbackMatch[1]) : 0;
}

function extractChaptersFromHtml(html: string): Array<Chapter & { _num: number }> {
  const $ = load(html);
  const list: Array<Chapter & { _num: number }> = [];
  const seen = new Set<string>();

  $('a[href*="/chapter-"]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!href) return;

    const plainText = $(el).text().trim().toLowerCase();
    if (plainText === 'start reading' || plainText === 'continue reading') {
      return;
    }

    const fullUrl = href.startsWith('http')
      ? href
      : `${BASE_URL}${href.startsWith('/') ? '' : '/'}${href}`;

    const cleanUrl = fullUrl.split('#')[0].split('?')[0];
    if (seen.has(cleanUrl)) return;
    seen.add(cleanUrl);

    const numVal = parseChapterNumberFromUrl(cleanUrl);
    const spans = $(el).find('span');
    const numSpan = spans.eq(0).text().trim();
    const titleSpan = spans.eq(1).text().trim();

    const displayNum = numSpan || (numVal ? String(numVal) : '');
    let chName = displayNum ? `Chapter ${displayNum}` : 'Chapter';
    if (titleSpan && titleSpan !== displayNum) {
      chName = displayNum ? `Chapter ${displayNum}: ${titleSpan}` : titleSpan;
    }

    list.push({
      id: `hp-ch-${cleanUrl.replace(/[^a-zA-Z0-9]/g, '_')}`,
      name: chName,
      url: cleanUrl,
      _num: numVal
    });
  });

  return list;
}

function parseBrowseNovelsHtml(html: string): Manga[] {
  const $ = load(html);
  const novels: Manga[] = [];
  const seenUrls = new Set<string>();

  $('a[href^="/novel/"], a[href*="hangulplanet.com/novel/"]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!href || href.includes('/chapter-')) return;

    const cleanUrl = normalizeNovelUrl(href);
    if (seenUrls.has(cleanUrl)) return;

    const title = $(el).find('h2, h3').first().text().trim();
    if (!title) return;

    seenUrls.add(cleanUrl);

    const rawImg = $(el).find('img').attr('src') || $(el).find('img').attr('data-src') || '';
    const coverDirect = extractHangulImageUrl(rawImg);

    novels.push({
      id: `scr-hp-${cleanUrl.replace(/[^a-zA-Z0-9]/g, '_')}`,
      title,
      cover: getProxiedUrl(coverDirect) || coverDirect,
      url: cleanUrl,
      sourceId: 'hangulplanet'
    });
  });

  return novels;
}

async function buildEnglishSearchTerms(rawQuery: string): Promise<string[]> {
  const candidates = new Set<string>();
  const clean = rawQuery.trim();
  if (!clean) return [];

  candidates.add(clean);

  // If query is Arabic, map using built-in novel dictionary first (fast & immune to rate limits)
  if (/[\u0600-\u06FF]/.test(clean)) {
    const matchedGroups: string[][] = [];
    for (const [arKey, enList] of Object.entries(ARABIC_TO_EN_KEYWORDS)) {
      if (clean.includes(arKey)) {
        matchedGroups.push(enList);
        for (const enTerm of enList) {
          candidates.add(enTerm);
        }
      }
    }

    // Try live translation as an extra candidate if available
    try {
      const trUrl = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=ar&tl=en&q=${encodeURIComponent(clean)}`;
      const trRes = await fetch(trUrl);
      if (trRes.ok) {
        const contentType = trRes.headers.get('content-type') || '';
        if (contentType.includes('json')) {
          const trData = await trRes.json();
          if (Array.isArray(trData) && trData[0]) {
            const trText = Array.isArray(trData[0]) ? trData[0][0] : trData[0];
            if (trText && typeof trText === 'string' && !trText.includes('<html')) {
              candidates.add(trText.trim());
            }
          }
        }
      }
    } catch (_) {}

    if (matchedGroups.length > 1) {
      candidates.add(matchedGroups.map(g => g[0]).join(' '));
    }
  }

  return Array.from(candidates);
}

export const hangulPlanetSourceHandler: SourceHandler = {
  id: 'hangulplanet',
  name: 'HangulPlanet',
  baseUrl: BASE_URL,
  lang: 'en',

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const cleanQuery = (query || '').trim();

    // 1. Direct URL query (novel or chapter URL)
    if (
      cleanQuery &&
      (cleanQuery.includes('hangulplanet.com/novel/') ||
        (cleanQuery.startsWith('http') && cleanQuery.includes('hangulplanet.com')))
    ) {
      try {
        const details = await this.parseMangaDetails(cleanQuery);
        if (details && details.title) {
          return [details];
        }
      } catch (e) {
        console.warn('[HangulPlanet] Direct URL parse error:', e);
      }
    }

    // 2. Non-search listing (/browse or /browse?page=N)
    if (!cleanQuery) {
      try {
        const targetUrl = page === 1 ? `${BASE_URL}/browse` : `${BASE_URL}/browse?page=${page}`;
        const response = await proxiedFetch(targetUrl, {
          headers: { Referer: `${BASE_URL}/` }
        });
        const html = await response.text();
        return parseBrowseNovelsHtml(html);
      } catch (err: any) {
        console.warn('[HangulPlanet] parsePopularList error:', err.message || err);
        return [];
      }
    }

    // 3. Search mode (only page 1 has search results; page > 1 returns empty to signal end of pagination)
    if (page > 1) {
      return [];
    }

    try {
      const searchTerms = await buildEnglishSearchTerms(cleanQuery);
      const resultsMap = new Map<string, Manga>();

      // First try HangulPlanet's native /browse?q=... for the primary English term
      const primaryLatinTerm = searchTerms.find(t => /[a-zA-Z]/.test(t));
      if (primaryLatinTerm) {
        try {
          const nativeRes = await proxiedFetch(`${BASE_URL}/browse?q=${encodeURIComponent(primaryLatinTerm)}`, {
            headers: { Referer: `${BASE_URL}/browse` }
          });
          const nativeHtml = await nativeRes.text();
          for (const item of parseBrowseNovelsHtml(nativeHtml)) {
            resultsMap.set(item.url, item);
          }
        } catch (err) {
          console.warn('[HangulPlanet] Native ?q= search failed, using catalog filter:', err);
        }
      }

      // Check full /browse catalog with normalized word matching when native search is empty or synonym terms exist
      if (resultsMap.size === 0 || searchTerms.length > 1) {
        const browseRes = await proxiedFetch(`${BASE_URL}/browse`, {
          headers: { Referer: `${BASE_URL}/` }
        });
        const browseHtml = await browseRes.text();
        const catalog = parseBrowseNovelsHtml(browseHtml);

        const stopWords = new Set(['the', 'a', 'an', 'in', 'on', 'of', 'to', 'and', 'or', 'for', 'with']);

        for (const novel of catalog) {
          const normTitle = normalizeSearchText(novel.title);
          const normSlug = normalizeSearchText(novel.url.split('/novel/')[1] || '');
          const haystack = `${normTitle} ${normSlug}`;

          let matched = false;
          for (const term of searchTerms) {
            const normTerm = normalizeSearchText(term);
            if (!normTerm) continue;

            if (haystack.includes(normTerm)) {
              matched = true;
              break;
            }

            const words = normTerm.split(' ').filter(w => w.length > 1 && !stopWords.has(w));
            if (words.length > 0 && words.every(w => haystack.includes(w))) {
              matched = true;
              break;
            }
          }

          if (matched && !resultsMap.has(novel.url)) {
            resultsMap.set(novel.url, novel);
          }
        }
      }

      return Array.from(resultsMap.values());
    } catch (err: any) {
      console.warn('[HangulPlanet] search error:', err.message || err);
      return [];
    }
  },

  async parseMangaDetails(sourceUrl: string): Promise<Manga> {
    const cleanUrl = normalizeNovelUrl(sourceUrl);

    const response = await proxiedFetch(cleanUrl, {
      headers: { Referer: `${BASE_URL}/` }
    });
    const html = await response.text();
    const $ = load(html);

    const title = $('h1').first().text().trim();

    const ogImage = $('meta[property="og:image"]').attr('content') || '';
    const imgFallback = extractHangulImageUrl(
      $('img[src*="/_next/image"], img[src*="cdn.hangulplanet.com"]').first().attr('src') || ''
    );
    const rawCover = ogImage || imgFallback;
    const cover = rawCover ? (getProxiedUrl(rawCover) || rawCover) : '';

    const description =
      $('.prose').first().text().trim() ||
      $('meta[name="description"]').attr('content')?.trim() ||
      '';

    // Extract author from header block around h1
    let author = 'Unknown';
    const headerMetaNodes = $('h1').first().parent().find('p, a, span');
    if (headerMetaNodes.length > 0) {
      const lastText = headerMetaNodes.last().text().trim();
      if (lastText && lastText !== title) {
        author = lastText;
      }
    }

    // Detect total chapter pages (?cpage=N)
    let maxPage = 1;
    $('a[href*="cpage="]').each((_, el) => {
      const href = $(el).attr('href') || '';
      const match = href.match(/cpage=(\d+)/);
      if (match) {
        const p = parseInt(match[1], 10);
        if (p > maxPage) maxPage = p;
      }
    });

    const allChaptersMap = new Map<string, Chapter & { _num: number }>();
    for (const ch of extractChaptersFromHtml(html)) {
      allChaptersMap.set(ch.url, ch);
    }

    // Fetch remaining chapter pages in small parallel batches so all chapters & EPUB download work cleanly
    if (maxPage > 1) {
      const remainingPages = Array.from({ length: maxPage - 1 }, (_, idx) => idx + 2);
      const BATCH_SIZE = 5;
      for (let i = 0; i < remainingPages.length; i += BATCH_SIZE) {
        const batch = remainingPages.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          batch.map(async (p) => {
            try {
              const pRes = await proxiedFetch(`${cleanUrl}?cpage=${p}`, {
                headers: { Referer: cleanUrl }
              });
              const pHtml = await pRes.text();
              return extractChaptersFromHtml(pHtml);
            } catch (e) {
              console.warn(`[HangulPlanet] Failed to fetch cpage=${p}:`, e);
              return [];
            }
          })
        );

        for (const chList of batchResults) {
          for (const ch of chList) {
            if (!allChaptersMap.has(ch.url)) {
              allChaptersMap.set(ch.url, ch);
            }
          }
        }
      }
    }

    const sortedChapters: Chapter[] = Array.from(allChaptersMap.values())
      .sort((a, b) => a._num - b._num)
      .map(({ _num, ...ch }) => ch);

    return {
      id: `scr-hp-${cleanUrl.replace(/[^a-zA-Z0-9]/g, '_')}`,
      title,
      cover,
      url: cleanUrl,
      description,
      author,
      chapters: sortedChapters,
      totalChapters: sortedChapters.length,
      totalChaptersPages: 1,
      sourceId: 'hangulplanet'
    };
  },

  async parseMangaChapters(mangaUrl: string, page: number): Promise<Chapter[]> {
    const cleanUrl = normalizeNovelUrl(mangaUrl);
    const res = await proxiedFetch(`${cleanUrl}?cpage=${page}`, {
      headers: { Referer: cleanUrl }
    });
    const html = await res.text();
    return extractChaptersFromHtml(html).map(({ _num, ...ch }) => ch);
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    let targetUrl = (chapterUrl || '').trim();
    if (!targetUrl.startsWith('http')) {
      targetUrl = `${BASE_URL}${targetUrl.startsWith('/') ? '' : '/'}${targetUrl}`;
    }

    const response = await proxiedFetch(targetUrl, {
      headers: { Referer: `${BASE_URL}/` }
    });
    const html = await response.text();
    const $ = load(html);

    const h1Text = $('h1').first().text().trim().toLowerCase();
    if (h1Text.includes('sign in to continue')) {
      throw new Error('هذا الفصل مدفوع (Premium) ويتطلب تسجيل الدخول في HangulPlanet لقراءته.');
    }

    const paragraphs: string[] = [];
    $('.reader-prose p, .reader-prose h1, .reader-prose h2, .reader-prose h3, .reader-prose blockquote').each((_, el) => {
      const text = $(el).text().trim();
      if (text) {
        paragraphs.push(text);
      }
    });

    if (paragraphs.length === 0) {
      $('article.mx-auto p').each((_, el) => {
        const text = $(el).text().trim();
        if (text) {
          paragraphs.push(text);
        }
      });
    }

    if (paragraphs.length === 0) {
      if (html.includes('Just a moment') || html.includes('Attention Required')) {
        throw new Error('لم يتم العثور على محتوى الفصل. قد يتطلب الموقع التحقق من Cloudflare.');
      }
      throw new Error('تعذر استخراج نص الفصل من المصدر (الفصل فارغ أو محمي).');
    }

    return paragraphs.map((text) => ({ url: text }));
  }
};
