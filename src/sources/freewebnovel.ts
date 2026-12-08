import { load } from 'cheerio';
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { proxiedFetch, getProxiedUrl } from './fetch';

export const freewebnovelSourceHandler: SourceHandler = {
  id: 'freewebnovel',
  name: 'FreeWebNovel',
  baseUrl: 'https://freewebnovel.com',
  lang: 'en',
  
  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const cleanQuery = (query || '').trim();
    
    // 1. Direct URL query
    if (cleanQuery && (cleanQuery.startsWith('http://') || cleanQuery.startsWith('https://') || cleanQuery.includes('freewebnovel.com'))) {
      try {
        const details = await this.parseMangaDetails(cleanQuery);
        if (details && details.title) {
          return [details];
        }
      } catch (e) {
        console.warn('[FreeWebNovel] Direct URL parse error:', e);
      }
    }

    // 2. Determine target URL
    let targetUrl = page === 1 
      ? 'https://freewebnovel.com/sort/most-popular/' 
      : `https://freewebnovel.com/sort/most-popular/${page}`;

    let searchKw = cleanQuery;
    if (searchKw) {
      // Auto-translate Arabic search term if applicable
      if (/[\u0600-\u06FF]/.test(searchKw)) {
        try {
          const trUrl = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=ar&tl=en&q=${encodeURIComponent(searchKw)}`;
          const trRes = await fetch(trUrl);
          if (trRes.ok) {
            const trData = await trRes.json();
            if (Array.isArray(trData) && trData[0]) {
              const trText = Array.isArray(trData[0]) ? trData[0][0] : trData[0];
              if (trText && typeof trText === 'string') {
                searchKw = trText.trim();
              }
            }
          }
        } catch (_) {}
      }
      targetUrl = `https://freewebnovel.com/search?searchkey=${encodeURIComponent(searchKw)}`;
    }

    try {
      const response = await proxiedFetch(targetUrl, {
        headers: { 'Referer': 'https://freewebnovel.com/' }
      });
      const html = await response.text();
      const $ = load(html);

      const novels: Manga[] = [];
      const seenUrls = new Set<string>();

      $('.li-row, .item, .book-item').each((_, el) => {
        const titleA = $(el).find('.tit a, h3 a, h2 a, a[title]').first();
        const title = titleA.text().trim() || titleA.attr('title') || '';
        let href = titleA.attr('href') || '';
        
        if (!href || href.includes('/chapter-') || href.includes('/cchapter-')) return;
        if (href.includes('/genre/') || href.includes('/sort/') || href.includes('/tag/') || href.includes('/latest-release/')) return;

        if (!href.startsWith('http')) {
          href = `https://freewebnovel.com${href.startsWith('/') ? '' : '/'}${href}`;
        }

        if (seenUrls.has(href)) return;
        seenUrls.add(href);

        let cover = $(el).find('.pic img, img').attr('src') || $(el).find('img').attr('data-src') || '';
        if (cover && !cover.startsWith('http')) {
          cover = `https://freewebnovel.com${cover.startsWith('/') ? '' : '/'}${cover}`;
        }
        
        const rawDesc = $(el).find('.intro, .desc').text().trim().replace(/\s+/g, ' ');
        const author = $(el).find('.author, .one').text().trim();

        if (title && href) {
          novels.push({
            id: `scr-fwn-${href.replace(/[^a-zA-Z0-9]/g, '_')}`,
            title,
            cover: getProxiedUrl(cover) || cover,
            url: href,
            description: rawDesc,
            author,
            sourceId: 'freewebnovel'
          });
        }
      });

      // If search returned empty on search endpoint, fallback to popular list filtered by keyword
      if (cleanQuery && novels.length === 0) {
        const popRes = await proxiedFetch('https://freewebnovel.com/sort/most-popular/', {
          headers: { 'Referer': 'https://freewebnovel.com/' }
        });
        const popHtml = await popRes.text();
        const $pop = load(popHtml);
        
        $pop('.li-row').each((_, el) => {
          const titleA = $pop(el).find('.tit a, h3 a').first();
          const title = titleA.text().trim() || titleA.attr('title') || '';
          let href = titleA.attr('href') || '';
          if (!href || href.includes('/genre/') || href.includes('/sort/')) return;
          if (!href.startsWith('http')) {
            href = `https://freewebnovel.com${href.startsWith('/') ? '' : '/'}${href}`;
          }

          if (title.toLowerCase().includes(searchKw.toLowerCase()) || title.toLowerCase().includes(cleanQuery.toLowerCase())) {
            if (!seenUrls.has(href)) {
              seenUrls.add(href);
              let cover = $pop(el).find('.pic img, img').attr('src') || '';
              if (cover && !cover.startsWith('http')) {
                cover = `https://freewebnovel.com${cover.startsWith('/') ? '' : '/'}${cover}`;
              }
              novels.push({
                id: `scr-fwn-${href.replace(/[^a-zA-Z0-9]/g, '_')}`,
                title,
                cover: getProxiedUrl(cover) || cover,
                url: href,
                description: $pop(el).find('.intro, .desc').text().trim().replace(/\s+/g, ' '),
                sourceId: 'freewebnovel'
              });
            }
          }
        });
      }

      return novels;
    } catch (err: any) {
      console.warn('[FreeWebNovel] parsePopularList error:', err.message || err);
      return [];
    }
  },

  async parseMangaDetails(sourceUrl: string): Promise<Manga> {
    const url = sourceUrl;
    const response = await proxiedFetch(url);
    const html = await response.text();
    const $ = load(html);

    const title = $('h1.tit').text().trim();
    let cover = $('.pic img').attr('src') || '';
    if (cover) {
      if (!cover.startsWith('http')) {
        cover = `https://freewebnovel.com${cover}`;
      }
      cover = getProxiedUrl(cover);
    }
    const description = $('.inner').text().trim();

    const chapters: Chapter[] = [];
    let totalChaptersPages = 1;
    let totalChapters = 0;

    // Fetch the first page of chapters via AJAX (pageSize=200 is extremely fast and reliable)
    try {
      const page1Url = `${url}?ajax=chapters&page=1&pageSize=200`;
      const res = await proxiedFetch(page1Url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      const json = await res.json();
      
      totalChaptersPages = json.totalPage || 1;
      totalChapters = json.totalChapters || 0;

      const page1Html = json.html || '';
      const $ch = load(page1Html);
      $ch('a').each((_, el) => {
        const chTitle = $ch(el).attr('title') || $ch(el).text().trim();
        const href = $ch(el).attr('href');
        if (chTitle && href) {
          chapters.push({
            id: `fwn-ch-${href.replace(/\//g, '_')}`,
            name: chTitle,
            url: href.startsWith('http') ? href : `https://freewebnovel.com${href}`
          });
        }
      });
    } catch (err) {
      console.error("Failed to fetch first AJAX page of chapters", err);
      // Fallback: parse whatever chapters are in the initial html (usually 40)
      $('#idData a').each((_, el) => {
        const chTitle = $(el).attr('title') || $(el).text().trim();
        const href = $(el).attr('href');
        if (chTitle && href) {
          chapters.push({
            id: `fwn-ch-${href.replace(/\//g, '_')}`,
            name: chTitle,
            url: href.startsWith('http') ? href : `https://freewebnovel.com${href}`
          });
        }
      });
      totalChapters = chapters.length;
      totalChaptersPages = 1;
    }

    return {
      id: `scr-fwn-${sourceUrl.replace(/\//g, '_')}`,
      title,
      cover,
      url: sourceUrl,
      description,
      chapters,
      totalChapters,
      totalChaptersPages,
      sourceId: 'freewebnovel'
    };
  },

  async parseMangaChapters(mangaUrl: string, page: number): Promise<Chapter[]> {
    const pageUrl = `${mangaUrl}?ajax=chapters&page=${page}&pageSize=200`;
    const res = await proxiedFetch(pageUrl, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    const json = await res.json();
    const html = json.html || '';
    const $ch = load(html);
    const chapters: Chapter[] = [];
    $ch('a').each((_, el) => {
      const chTitle = $ch(el).attr('title') || $ch(el).text().trim();
      const href = $ch(el).attr('href');
      if (chTitle && href) {
        chapters.push({
          id: `fwn-ch-${href.replace(/\//g, '_')}`,
          name: chTitle,
          url: href.startsWith('http') ? href : `https://freewebnovel.com${href}`
        });
      }
    });
    return chapters;
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    try {
      let targetUrl = chapterUrl;
      if (!targetUrl.startsWith('http')) {
        targetUrl = 'https://freewebnovel.com' + targetUrl;
      }

      // Try server-side dedicated chapter endpoint first
      try {
        const apiRes = await fetch(`/api/lightnovelpub/chapter?url=${encodeURIComponent(targetUrl)}`);
        if (apiRes.ok) {
          const data = await apiRes.json();
          if (data && data.success && Array.isArray(data.paragraphs) && data.paragraphs.length > 0) {
            return data.paragraphs.map((text: string) => ({ url: text }));
          }
        }
      } catch (apiErr) {
        console.warn('[FreeWebNovel] Server chapter endpoint error, falling back to direct scraper:', apiErr);
      }

      // Fallback to client-side proxy
      const response = await proxiedFetch(targetUrl);
      const html = await response.text();
      const $ = load(html);

      const textContent: string[] = [];
      $('div.txt p').each((_, el) => {
        const text = $(el).text().trim();
        if (text) {
          textContent.push(text);
        }
      });

      if (textContent.length === 0) {
        if (html.includes('Just a moment') || html.includes('Attention Required') || html.includes('cf-browser-verification')) {
          throw new Error('لم يتم العثور على محتوى الفصل. قد يتطلب الموقع التحقق من Cloudflare.');
        } else {
          throw new Error('تعذر استخراج نص الفصل الحقيقي من المصدر (الفصل فارغ).');
        }
      }

      return textContent.map(text => ({ url: text }));
    } catch (err: any) {
      console.error('Error fetching FreeWebNovel chapter content:', err);
      throw err;
    }
  }
};
