import { load } from 'cheerio';
import { proxiedFetch } from './fetch';
import { Chapter, ChapterPage, Manga, SourceHandler } from './types';

function parseChapterNumber(rawName: string, rawUrl: string, index: number): number {
  const cleanName = (rawName || '').trim();

  // Match "الفصل X.Y" or "الفصل X - Y" or "الفصل X"
  const m1 = cleanName.match(/الفصل\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (m1) return parseFloat(m1[1]);

  const m2 = cleanName.match(/فصل\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (m2) return parseFloat(m2[1]);

  const m3 = cleanName.match(/chapter\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (m3) return parseFloat(m3[1]);

  const m4 = cleanName.match(/ch(?:apter)?[-_\s]*([0-9]+(?:\.[0-9]+)?)/i);
  if (m4) return parseFloat(m4[1]);

  const m5 = (rawUrl || '').match(/(?:chapter|ch|fsl|al-fasl)[-_]?([0-9]+(?:\.[0-9]+)?)/i);
  if (m5) return parseFloat(m5[1]);

  const m6 = cleanName.match(/([0-9]+(?:\.[0-9]+)?)/);
  if (m6) return parseFloat(m6[1]);

  return index;
}

export const kolNovelSourceHandler: SourceHandler = {
  id: 'kolnovel',
  name: 'ملوك الروايات (KolNovel)',
  lang: 'ar',
  baseUrl: 'https://kolnovel.com',

  parsePopularList: async (page = 1, query = ''): Promise<Manga[]> => {
    try {
      const trimmedQuery = (query || '').trim();
      let html = '';

      if (trimmedQuery) {
        // WordPress Fulltext search crashes on <= 2 character words; padding with trailing space prevents the 500 error
        const safeQuery = trimmedQuery.length <= 2 ? trimmedQuery + ' ' : trimmedQuery;
        const cleanQuery = encodeURIComponent(safeQuery);
        const encodedRaw = encodeURIComponent(trimmedQuery);

        const candidateUrls = [
          page > 1 ? `https://kolnovel.com/page/${page}/?s=${cleanQuery}` : `https://kolnovel.com/?s=${cleanQuery}`,
          `https://kolnovel.com/?s=${encodeURIComponent(trimmedQuery + ' ')}`,
          `https://kolnovel.com/series/?title=${encodedRaw}`,
          page > 1 ? `https://kolnovel.com/series/?page=${page}` : `https://kolnovel.com/series/`
        ];

        for (const targetUrl of candidateUrls) {
          try {
            const res = await proxiedFetch(targetUrl, undefined, 1);
            const text = await res.text();
            if (text && text.length > 500 && !text.includes('ووردبريس &rsaquo; خطأ') && !text.includes('كان هناك خطأ فادح')) {
              html = text;
              break;
            }
          } catch (err: any) {
            console.warn(`[KolNovel] Candidate URL failed (${targetUrl}):`, err.message);
          }
        }
      } else {
        const targetUrl = page > 1 
          ? `https://kolnovel.com/series/?page=${page}`
          : `https://kolnovel.com/series/`;
        try {
          const res = await proxiedFetch(targetUrl);
          html = await res.text();
        } catch (fetchErr: any) {
          console.warn('[KolNovel] Popular list fetch failed:', fetchErr.message);
        }
      }

      if (!html) {
        return [];
      }

      const $ = load(html);
      const items: Manga[] = [];
      
      // Select cards
      const elements = $('.listupd article, article.bs, article, .bsx, .novel-item');
      
      elements.each((_, el) => {
        const aTag = $(el).find('a').first();
        let url = aTag.attr('href') || '';
        if (!url || url.includes('/page/') || url.includes('kolnovel.com/#')) return;
        
        if (url.startsWith('/')) {
          url = 'https://kolnovel.com' + url;
        }

        // Only series / novel links
        if (!url.includes('/series/')) return;

        const title = $(el).find('.tt, .entry-title, .title, h2, h3, h4').first().text().trim() || aTag.attr('title') || '';
        if (!title) return;

        let cover = $(el).find('img').first().attr('data-src') || 
                    $(el).find('img').first().attr('src') || 
                    $(el).find('img').first().attr('data-lazy-src') || '';
        
        if (cover && cover.startsWith('/')) {
          cover = 'https://kolnovel.com' + cover;
        }

        // Avoid duplicate additions
        const existing = items.find(item => item.url === url);
        if (!existing) {
          const slug = url.replace(/https?:\/\/kolnovel\.com\/series\//i, '').replace(/\/+$/, '') || String(items.length + 1);
          items.push({
            id: `scr-kolnovel-${slug}`,
            sourceId: 'kolnovel',
            title,
            cover: cover || '',
            url,
          });
        }
      });

      // If query was searched and we fell back to the general series page, do client-side filter
      if (trimmedQuery && items.length > 0 && !html.includes('class="search"')) {
        const qLower = trimmedQuery.toLowerCase();
        const filtered = items.filter(item => item.title.toLowerCase().includes(qLower));
        if (filtered.length > 0) {
          return filtered;
        }
      }

      return items;
    } catch (err) {
      console.error('Error fetching KolNovel list:', err);
      return [];
    }
  },

  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    try {
      const res = await proxiedFetch(mangaUrl);
      const html = await res.text();
      const $ = load(html);

      const title = $('h1.entry-title, .entry-title, h1').first().text().trim() || $('title').text().replace(/–.*$/, '').trim();
      let cover = $('.thumb img, .series-thumb img, img.wp-post-image, .novel-cover img').first().attr('data-src') ||
                  $('.thumb img, .series-thumb img, img.wp-post-image, .novel-cover img').first().attr('src') || '';
      
      if (cover && cover.startsWith('/')) {
        cover = 'https://kolnovel.com' + cover;
      }

      let description = $('.entry-content[itemprop="description"], .entry-content, .synopsis, .novel-desc, .sersys').first().text().trim();
      if (!description) {
        description = $('p').map((_, el) => $(el).text().trim()).get().filter(t => t.length > 20).join('\n\n');
      }

      const author = $('.spe span:contains("المؤلف"), .info-item:contains("المؤلف"), .author').first().text().replace(/المؤلف:?/gi, '').trim() || '';

      const rawChapters: Array<{ id: string; name: string; url: string; chNum: number; rawIndex: number }> = [];
      const chapterElements = $('.eplister ul li, #chapterlist li, .bxcl ul li, .cl-sub li, ul.cl-sub li, .chaplist li');

      chapterElements.each((idx, el) => {
        const a = $(el).find('a').first();
        let chUrl = a.attr('href') || '';
        if (!chUrl) return;

        if (chUrl.startsWith('/')) {
          chUrl = 'https://kolnovel.com' + chUrl;
        }

        const numText = $(el).find('.chapternum, .epl-num').first().text().trim();
        const chTitle = $(el).find('.epl-title, .chapter-title').first().text().trim();

        let displayName = '';
        if (numText && chTitle && numText !== chTitle) {
          displayName = `${numText} - ${chTitle}`;
        } else {
          displayName = numText || chTitle || a.text().trim() || `الفصل ${idx + 1}`;
        }

        const chId = chUrl.replace(/https?:\/\/kolnovel\.com\//i, '').replace(/\/+$/, '') || `ch-${idx + 1}`;

        let safeChUrl = chUrl;
        try {
          safeChUrl = encodeURI(decodeURI(chUrl));
        } catch {
          safeChUrl = encodeURI(chUrl);
        }

        const chNum = parseChapterNumber(displayName, safeChUrl, idx + 1);

        rawChapters.push({
          id: `scr-kolnovel-ch-${chId}`,
          name: displayName,
          url: safeChUrl,
          chNum,
          rawIndex: idx,
        });
      });

      // Deduplicate chapters by URL
      const seenUrls = new Set<string>();
      const uniqueChapters: Array<{ id: string; name: string; url: string; chNum: number; rawIndex: number }> = [];
      for (const ch of rawChapters) {
        if (!seenUrls.has(ch.url)) {
          seenUrls.add(ch.url);
          uniqueChapters.push(ch);
        }
      }

      // Natural sort in ascending order (Chapter 1, Chapter 2, ..., Chapter N)
      uniqueChapters.sort((a, b) => {
        if (a.chNum !== b.chNum) {
          return a.chNum - b.chNum;
        }
        // In KolNovel's descending HTML list, higher rawIndex means earlier/older sub-part
        return b.rawIndex - a.rawIndex;
      });

      const finalChapters: Chapter[] = uniqueChapters.map(ch => ({
        id: ch.id,
        name: ch.name,
        url: ch.url,
      }));

      let safeMangaUrl = mangaUrl;
      try {
        safeMangaUrl = encodeURI(decodeURI(mangaUrl));
      } catch {
        safeMangaUrl = encodeURI(mangaUrl);
      }

      return {
        id: `scr-kolnovel-${mangaUrl.replace(/https?:\/\/kolnovel\.com\/series\//i, '').replace(/\/+$/, '')}`,
        sourceId: 'kolnovel',
        title,
        cover,
        description: author ? `المؤلف: ${author}\n\n${description}` : description,
        url: safeMangaUrl,
        chapters: finalChapters,
        totalChapters: finalChapters.length,
      };
    } catch (err) {
      console.error('Error fetching KolNovel details:', err);
      throw err;
    }
  },

  parseChapterPages: async (chapterUrl: string): Promise<ChapterPage[]> => {
    let cleanUrl = chapterUrl;
    try {
      cleanUrl = encodeURI(decodeURI(chapterUrl));
    } catch {
      cleanUrl = encodeURI(chapterUrl);
    }

    let lastErr: any = null;
    let html = '';

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await proxiedFetch(cleanUrl, undefined, 2);
        html = await res.text();
        if (html && html.length > 500) {
          break;
        }
      } catch (err: any) {
        lastErr = err;
        await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
      }
    }

    if (!html) {
      console.error('Error fetching KolNovel chapter pages:', lastErr);
      throw lastErr || new Error('فشل جلب نص الفصل من المصدر.');
    }

    try {
      const $ = load(html);

      // Extract text content paragraphs from standard or alternate containers
      let container = $('.epcontent.entry-content, .epcontent, .entry-content, div[itemprop="articleBody"], #chapter-content, .chapter-content, #content, .reading-content').first();
      
      if (!container.length) {
        container = $('article, main, .main-content').first();
      }

      // Clean unnecessary elements like ads, share buttons, scripts, navigation
      container.find('script, style, ins, .ads, .ad, .code-block, .sharedaddy, .wp-block-embed, .social-share, .nav-links, .nextprev, .chnav, .nav_block').remove();

      const isDisallowedParagraph = (text: string) => {
        if (!text || text.length < 2) return true;
        const lower = text.toLowerCase();
        if (lower.includes('kolnovel')) return true;
        if (text.includes('موقع ملوك الروايات') || text.includes('ملوك الروايات')) return true;
        if (text.includes('هذا المحتوى ترفيهي فقط') && text.includes('صلواتكم')) return true;
        if (text.includes('تابع أحدث الفصول براحة تامة') && text.includes('أوفلاين')) return true;
        if (text.includes('جميع الحقوق محفوظة') && text.includes('ترجمة')) return true;
        return false;
      };

      let paragraphs: string[] = [];
      container.find('p').each((_, el) => {
        const text = $(el).text().trim();
        if (!isDisallowedParagraph(text)) {
          paragraphs.push(text);
        }
      });

      // Fallback: check direct children or divs/spans if no <p> tags
      if (paragraphs.length === 0) {
        container.find('div, span, li').each((_, el) => {
          const t = $(el).text().trim();
          if (t.length > 15 && !isDisallowedParagraph(t) && !paragraphs.includes(t)) {
            paragraphs.push(t);
          }
        });
      }

      // Fallback: split raw text by double line breaks
      if (paragraphs.length === 0) {
        const rawText = container.text();
        paragraphs = rawText
          .split(/\n\s*\n|\n/)
          .map(l => l.trim())
          .filter(l => !isDisallowedParagraph(l));
      }

      // If still empty, search all <p> in entire body as last resort
      if (paragraphs.length === 0) {
        $('body').find('p').each((_, el) => {
          const text = $(el).text().trim();
          if (!isDisallowedParagraph(text)) {
            paragraphs.push(text);
          }
        });
      }

      if (paragraphs.length === 0) {
        throw new Error('لم يتم العثور على محتوى نصي للفصل داخل صفحة المصدر.');
      }

      // Return real paragraphs as text pages
      return paragraphs.map((text, idx) => ({
        pageNumber: idx + 1,
        url: text, // In novel mode, url holds the clean text paragraph
      }));
    } catch (err) {
      console.error('Error parsing KolNovel chapter content:', err);
      throw err;
    }
  },
};
