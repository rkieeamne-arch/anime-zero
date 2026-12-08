import * as cheerio from 'cheerio';
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { proxiedFetch } from './fetch';

const BASE_URL = 'https://www.webtoons.com';

function cleanMetaValue(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return undefined;
  if (/^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لا يوجد|مجهول|قريبا|قريباً|unknown|n\/a|na|none|null|undefined|no summary|no description available\.?)$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function normalizeWebtoonsUrl(url: string, baseUrl: string): string {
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

const ARABIC_MANHWA_KEYWORDS: Record<string, string[]> = {
  'سولو': ['solo', 'solo leveling'],
  'ليفيلينغ': ['leveling', 'solo leveling'],
  'تسوية': ['leveling', 'solo leveling'],
  'نانو': ['nano', 'nano machine'],
  'ماشين': ['machine', 'nano machine'],
  'ماجيك': ['magic', 'magic emperor'],
  'امبراطور': ['emperor', 'magic emperor'],
  'إمبراطور': ['emperor', 'magic emperor'],
  'سياف': ['swordmaster', 'swordsman', 'sword'],
  'سيف': ['sword', 'swordmaster'],
  'تنين': ['dragon'],
  'تناسخ': ['reincarnation', 'reborn', 'reincarnated'],
  'عائد': ['return', 'regressor', 'regression'],
  'عودة': ['return', 'regressor', 'regression'],
  'برج': ['tower', 'tower of god'],
  'اله': ['god', 'tower of god'],
  'إله': ['god', 'tower of god'],
  'قارئ': ['reader', 'omniscient reader'],
  'لوكيسم': ['lookism'],
  'مرتزق': ['mercenary', 'mercenary enrollment'],
  'ملاكم': ['boxer', 'the boxer'],
  'نظام': ['system'],
  'بطل': ['hero', 'heroic'],
  'شرير': ['villain', 'villainess'],
  'شريرة': ['villainess'],
  'دوق': ['duke'],
  'ابنة': ['daughter'],
  'اميرة': ['princess'],
  'أميرة': ['princess'],
  'ساحر': ['mage', 'magus', 'wizard'],
  'سحر': ['magic'],
  'ظل': ['shadow'],
  'وحش': ['beast', 'monster'],
  'زنزانة': ['dungeon'],
  'لاعب': ['player'],
  'صياد': ['hunter'],
  'الصياد': ['hunter'],
  'عالم': ['world'],
  'نهاية العالم': ['apocalypse']
};

function getSearchTerms(query: string): string[] {
  const clean = query.trim();
  if (!clean) return [];
  const terms: string[] = [clean];
  
  for (const [ar, ens] of Object.entries(ARABIC_MANHWA_KEYWORDS)) {
    if (clean.includes(ar)) {
      terms.push(...ens);
    }
  }
  return Array.from(new Set(terms));
}

export const webtoonsSourceHandler: SourceHandler = {
  id: 'webtoons',
  name: 'Webtoons',
  lang: 'en',
  baseUrl: BASE_URL,

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const mangas: Manga[] = [];

    if (query && query.trim() !== '') {
      const searchTerms = getSearchTerms(query);
      for (const term of searchTerms) {
        const searchUrl = `${BASE_URL}/en/search?keyword=${encodeURIComponent(term)}`;
        try {
          const response = await proxiedFetch(searchUrl);
          if (!response.ok) continue;
          const html = await response.text();
          const $ = cheerio.load(html);

          $('a[href*="title_no="]').each((_, el) => {
            const a = $(el);
            const href = a.attr('href') || '';
            if (!href) return;

            let desktopUrl = normalizeWebtoonsUrl(href, BASE_URL);
            if (desktopUrl.includes('m.webtoons.com')) {
              desktopUrl = desktopUrl.replace('m.webtoons.com', 'www.webtoons.com');
            }

            const idMatch = desktopUrl.match(/title_no=(\d+)/);
            const titleNo = idMatch ? idMatch[1] : '';
            if (!titleNo) return;

            const title = a.find('.title').text().trim() || a.find('strong').text().trim();
            const cover = a.find('img').attr('src') || '';

            const id = `scr-webtoons-${titleNo}`;
            if (title && !mangas.some(m => m.id === id)) {
              mangas.push({
                id,
                title,
                cover: cover ? normalizeWebtoonsUrl(cover, BASE_URL) : '',
                url: desktopUrl,
                sourceId: 'webtoons'
              });
            }
          });

          if (mangas.length > 0) break;
        } catch (err) {
          console.error('[Webtoons Scraper] Error searching:', err);
        }
      }
    } else {
      // /en/originals has no page parameter; avoid returning duplicate page-1 items on page > 1
      if (page > 1) {
        return [];
      }

      const scheduleUrl = 'https://www.webtoons.com/en/originals';
      try {
        const response = await proxiedFetch(scheduleUrl);
        const html = await response.text();
        const $ = cheerio.load(html);

        $('a[href*="list?title_no="]').each((_, el) => {
          const a = $(el);
          const href = a.attr('href') || '';
          if (!href) return;

          const desktopUrl = normalizeWebtoonsUrl(href, BASE_URL);

          const idMatch = desktopUrl.match(/title_no=(\d+)/);
          const titleNo = idMatch ? idMatch[1] : '';
          if (!titleNo) return;

          let title = a.find('strong.title').text().trim() || a.find('p.subj').text().trim();
          if (!title) {
            title = a.find('.title').text().trim() || a.find('strong').text().trim();
          }

          const cover = a.find('img').attr('src') || '';
          const id = `scr-webtoons-${titleNo}`;

          if (title && !mangas.some(m => m.id === id)) {
            mangas.push({
              id,
              title: title,
              cover: cover ? normalizeWebtoonsUrl(cover, BASE_URL) : '',
              url: desktopUrl,
              sourceId: 'webtoons'
            });
          }
        });
      } catch (err) {
        console.error('[Webtoons Scraper] Error fetching daily schedule:', err);
      }
    }

    return mangas;
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    // Force use desktop URL for parsing detail pages to fetch actual episode tables
    let desktopUrl = mangaUrl;
    if (desktopUrl.includes('m.webtoons.com')) {
      desktopUrl = desktopUrl.replace('m.webtoons.com', 'www.webtoons.com');
    }

    const response = await proxiedFetch(desktopUrl);
    const html = await response.text();
    const $ = cheerio.load(html);

    // Get Title
    const title = $('h1.subj').text().trim() || $('h2.title').text().trim() || $('title').text().replace('- WEBTOON', '').trim();

    // Get Author (prefer clean meta tag, fallback to .author_area without button text)
    const metaAuthor = ($('meta[property="com-linewebtoon:webtoon:author"]').attr('content') || '').trim();
    const authorArea = $('.author_area').clone();
    authorArea.find('button, .ico_info, .ico_info2, ._btnAuthorInfo, span.info').remove();
    const areaAuthor = authorArea.text().replace(/\s+/g, ' ').replace(/\s*,\s*/g, '، ').replace(/^[،,\s]+|[،,\s]+$/g, '').trim();
    const author = cleanMetaValue(metaAuthor ? metaAuthor.replace(/\s*\/\s*/g, '، ') : areaAuthor);

    // Get Genre
    const genre = ($('.info .genre, h2.genre').first().text() || '').trim();
    const categories = genre ? [genre] : [];

    // Get Description
    const description = cleanMetaValue($('.summary').text() || $('.desc_area').text() || '') || '';

    // Get Cover Image
    let cover = $('meta[property="og:image"]').attr('content') || '';
    if (!cover) {
      cover = $('.thmb img').attr('src') || $('.image_wrap img').attr('src') || '';
    }

    const titleNoMatch = desktopUrl.match(/title_no=(\d+)/);
    const titleNo = titleNoMatch ? titleNoMatch[1] : 'webtoons';

    // Get Chapters: Fetch full episodes list from Webtoons mobile API (returns all episodes instead of only page 1's 10)
    const chapterEntries: { num: number; ch: Chapter }[] = [];
    const seenEpisodes = new Set<string>();

    if (titleNo && /^\d+$/.test(titleNo)) {
      try {
        const apiUrl = `https://m.webtoons.com/api/v1/webtoon/${titleNo}/episodes?pageSize=9999`;
        const apiRes = await proxiedFetch(apiUrl, {
          headers: { Accept: 'application/json' },
        });
        if (apiRes.ok) {
          const apiData = await apiRes.json();
          const episodeList: any[] = apiData?.result?.episodeList || [];
          for (const ep of episodeList) {
            const epNo = ep?.episodeNo;
            if (epNo === undefined || epNo === null) continue;
            const epNoStr = String(epNo);
            if (seenEpisodes.has(epNoStr)) continue;
            seenEpisodes.add(epNoStr);

            const viewerHref = ep.viewerLink || `${desktopUrl.replace('/list?', '/ep/viewer?')}&episode_no=${epNoStr}`;
            const fullUrl = normalizeWebtoonsUrl(viewerHref, BASE_URL);
            const rawTitle = ep.episodeTitle ? String(ep.episodeTitle).replace(/\s+/g, ' ').trim() : '';
            const name = rawTitle || `الفصل ${epNoStr}`;
            const isLocked = ep.serviceStatus === 'WAIT_FOR_FREE' || Boolean(ep.locked);

            chapterEntries.push({
              num: Number(epNo) || 0,
              ch: {
                id: `ch-webtoons-${titleNo}-${epNoStr}`,
                name,
                url: fullUrl,
                chapterNumber: Number(epNo) || 0,
                pages: [fullUrl],
                isLocked,
              },
            });
          }
        }
      } catch (err) {
        console.warn('[Webtoons] Mobile episodes API failed, using HTML episodes:', err);
      }
    }

    // Merge DOM episodes from page 1 (catches very newest / FastPass entries) or paginate HTML if API yielded nothing
    const collectDomEpisodes = (doc: cheerio.CheerioAPI) => {
      doc('li._episodeItem, li.detail_list_item').each((_, el) => {
        const li = doc(el);
        const linkEl = li.find('a');
        const href = linkEl.attr('href') || '';
        if (!href) return;

        const fullUrl = normalizeWebtoonsUrl(href, BASE_URL);
        const episodeMatch = fullUrl.match(/episode_no=(\d+)/);
        const episodeNo = episodeMatch ? episodeMatch[1] : '';
        if (!episodeNo || seenEpisodes.has(episodeNo)) return;
        seenEpisodes.add(episodeNo);

        const titleSpan = li.find('.subj span').first();
        let name = titleSpan.text().trim() || li.find('.subj').text().trim() || `Chapter ${episodeNo}`;
        name = name.replace(/\s+/g, ' ');
        const isLocked = li.hasClass('ico_fastpass') || li.find('.ico_coin').length > 0 || li.text().includes('Fast Pass');

        const epNum = parseInt(episodeNo, 10) || 0;
        chapterEntries.push({
          num: epNum,
          ch: {
            id: `ch-webtoons-${titleNo}-${episodeNo}`,
            name,
            url: fullUrl,
            chapterNumber: epNum,
            pages: [fullUrl],
            isLocked,
          },
        });
      });
    };

    collectDomEpisodes($);

    // If API failed and returned only page-1 DOM (~10 items), pull additional pagination pages if present
    if (chapterEntries.length <= 12) {
      const pageNums = $('.paginate a')
        .map((_, el) => parseInt($(el).text().trim(), 10))
        .get()
        .filter((n) => Number.isFinite(n) && n > 1);
      const maxVisiblePage = pageNums.length > 0 ? Math.min(25, Math.max(...pageNums)) : 1;
      if (maxVisiblePage > 1) {
        await Promise.allSettled(
          Array.from({ length: maxVisiblePage - 1 }, (_, i) => i + 2).map(async (p) => {
            try {
              const u = new URL(desktopUrl);
              u.searchParams.set('page', String(p));
              const pRes = await proxiedFetch(u.toString());
              if (!pRes.ok) return;
              const pHtml = await pRes.text();
              collectDomEpisodes(cheerio.load(pHtml));
            } catch {}
          })
        );
      }
    }

    chapterEntries.sort((a, b) => a.num - b.num);
    const chapters = chapterEntries.map(e => e.ch);

    return {
      id: `scr-webtoons-${titleNo}`,
      title,
      author,
      categories,
      cover: cover ? normalizeWebtoonsUrl(cover, BASE_URL) : '',
      description,
      url: desktopUrl,
      chapters,
      sourceId: 'webtoons'
    };
  },

  async parseMangaChapters(mangaUrl: string, page: number): Promise<Chapter[]> {
    let desktopUrl = mangaUrl;
    if (desktopUrl.includes('m.webtoons.com')) {
      desktopUrl = desktopUrl.replace('m.webtoons.com', 'www.webtoons.com');
    }

    const urlObj = new URL(desktopUrl);
    urlObj.searchParams.set('page', page.toString());
    const paginatedUrl = urlObj.toString();

    const response = await proxiedFetch(paginatedUrl);
    const html = await response.text();
    const $ = cheerio.load(html);

    const titleNoMatch = paginatedUrl.match(/title_no=(\d+)/);
    const titleNo = titleNoMatch ? titleNoMatch[1] : 'webtoons';

    const chapters: Chapter[] = [];
    const seenEpisodes = new Set<string>();

    $('li._episodeItem, li.detail_list_item').each((_, el) => {
      const li = $(el);
      const linkEl = li.find('a');
      const href = linkEl.attr('href') || '';
      if (!href) return;

      const fullUrl = normalizeWebtoonsUrl(href, BASE_URL);
      const episodeMatch = fullUrl.match(/episode_no=(\d+)/);
      const episodeNo = episodeMatch ? episodeMatch[1] : '';
      if (!episodeNo) return;

      if (seenEpisodes.has(episodeNo)) return;
      seenEpisodes.add(episodeNo);

      const titleSpan = li.find('.subj span').first();
      let name = titleSpan.text().trim() || li.find('.subj').text().trim() || `Chapter ${episodeNo}`;
      name = name.replace(/\s+/g, ' ');

      const isLocked = li.hasClass('ico_fastpass') || li.find('.ico_coin').length > 0 || li.text().includes('Fast Pass');

      chapters.push({
        id: `ch-webtoons-${titleNo}-${episodeNo}`,
        name: name,
        url: fullUrl,
        pages: [fullUrl],
        isLocked
      });
    });

    return chapters;
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const response = await proxiedFetch(chapterUrl);
    const html = await response.text();
    const $ = cheerio.load(html);
    const pages: ChapterPage[] = [];

    $('#_imageList img, .viewer_lst img').each((_, el) => {
      const img = $(el);
      // Webtoons lazy loads reader images using data-url
      const url = img.attr('data-url') || img.attr('src') || '';
      if (!url || url.includes('bg_transparency.png')) return;

      const fullUrl = normalizeWebtoonsUrl(url, BASE_URL);
      if (!pages.some(p => p.url === fullUrl)) {
        pages.push({ url: fullUrl });
      }
    });

    return pages;
  }
};
