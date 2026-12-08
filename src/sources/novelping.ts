import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { proxiedFetch } from './fetch';
import * as cheerio from 'cheerio';

function getUniqueId(url: string): string {
  if (!url) return 'novelping-' + Math.random().toString(36).substring(7);
  const clean = url.replace(/\/$/, '');
  const parts = clean.split('/');
  const slug = parts[parts.length - 1] || 'novel';
  return `scr-novelping-${slug}`;
}

function isNovelUrl(href: string): boolean {
  try {
    const clean = href.replace(/^https?:\/\/novelping\.com/, '');
    const parts = clean.split('/').filter(Boolean);
    return parts.length === 2 && parts[0] === 'book' && !parts[1].toLowerCase().includes('chapter');
  } catch {
    return false;
  }
}

function getHighResCover(rawCover: string): string {
  if (!rawCover) return '';
  let url = rawCover.startsWith('http') ? rawCover : `https://novelping.com${rawCover.startsWith('/') ? '' : '/'}${rawCover}`;
  // Replace thumbnail sizes (e.g. /novel_150_223/) with crystal clear full original /novel/
  url = url.replace(/\/novel_\d+_\d+\//, '/novel/');
  return url;
}

export const novelPingSourceHandler: SourceHandler = {
  id: 'novelping',
  name: 'NovelPing',
  lang: 'ar',
  baseUrl: 'https://novelping.com',

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const list: Manga[] = [];
    const cleanQuery = query?.trim();

    let url = `https://novelping.com/?page=${page}`;
    if (cleanQuery) {
      url = `https://novelping.com/search?keyword=${encodeURIComponent(cleanQuery)}`;
    }

    try {
      const res = await proxiedFetch(url);
      const html = await res.text();
      const $ = cheerio.load(html);

      $('a[href*="/book/"]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href || !isNovelUrl(href)) return;

        const fullUrl = href.startsWith('http') ? href : `https://novelping.com${href.startsWith('/') ? '' : '/'}${href}`;
        const title = $(el).attr('title') || $(el).find('h3, h4, .title').text().trim() || $(el).text().trim();
        
        // Skip invalid non-book links, chapters, or generic buttons
        if (!title || title.length < 3 || /^chapter\s+\d+/i.test(title) || title.toLowerCase() === 'read now') return;

        const row = $(el).closest('.row, .item, tr');
        let rawCover = $(el).find('img').attr('src') || $(el).find('img').attr('data-src') || $(el).parent().find('img').attr('src') || row.find('img').attr('src') || row.find('img').attr('data-src') || '';
        const cover = getHighResCover(rawCover);

        if (!list.some(n => n.url === fullUrl)) {
          list.push({
            id: getUniqueId(fullUrl),
            title: title.replace(/\s+/g, ' ').trim(),
            cover: cover,
            url: fullUrl,
            sourceId: 'novelping'
          });
        }
      });
    } catch (err) {
      console.warn('[NovelPing] parsePopularList error:', err);
    }

    return list;
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    const targetUrl = mangaUrl.startsWith('http') ? mangaUrl : `https://novelping.com${mangaUrl.startsWith('/') ? '' : '/'}${mangaUrl}`;
    const res = await proxiedFetch(targetUrl);
    const html = await res.text();
    const $ = cheerio.load(html);

    const title = $('h1').first().text().trim() || 'رواية NovelPing';
    let rawCover = $('img[src*="/novel/"], img[src*="/novel_"], .book-info img, img').first().attr('src') || $('img').first().attr('data-src') || '';
    const cover = getHighResCover(rawCover);

    const description = $('#novel-description-content, .novel-description-content, .desc-text, .description, .summary').first().text().trim() || '';
    const authorEl = $('a[href*="/author/"], .author').first().text().trim();

    // Determine novelId for fetching the full chapter archive
    const novelId = $('[data-novel-id]').first().attr('data-novel-id') ||
                    $('#rating').attr('data-novel-id') ||
                    targetUrl.split('/book/')[1]?.split('/')[0]?.split('?')[0] ||
                    targetUrl.replace(/\/$/, '').split('/').pop() || '';

    const chaptersMap = new Map<string, Chapter>();

    // 1. Fetch complete chapters list from the NovelPing AJAX archive endpoint
    if (novelId) {
      try {
        const archiveUrl = `https://novelping.com/ajax/chapter-archive?novelId=${encodeURIComponent(novelId)}`;
        const arcRes = await proxiedFetch(archiveUrl);
        if (arcRes.ok) {
          const arcHtml = await arcRes.text();
          const $arc = cheerio.load(arcHtml);
          $arc('a[href*="/chapter-"], a[href*="/cchapter-"]').each((_, el) => {
            const href = $arc(el).attr('href');
            if (href && !href.includes('commentId')) {
              const fullChapterUrl = href.startsWith('http') ? href : `https://novelping.com${href.startsWith('/') ? '' : '/'}${href}`;
              let name = $arc(el).attr('title') || $arc(el).find('.chapter-title, .nchr-text').text().trim() || $arc(el).text().trim();
              if (name) {
                // Remove trailing whitespace and comment count numbers
                name = name.replace(/\s+/g, ' ').replace(/\s*\d+\s*$/, '').trim();
              }
              if (!name || name.toLowerCase() === 'read now') {
                const matchNum = fullChapterUrl.match(/c?chapter-(\d+)/i);
                name = matchNum ? `Chapter ${matchNum[1]}` : 'فصل';
              }
              if (!chaptersMap.has(fullChapterUrl)) {
                chaptersMap.set(fullChapterUrl, {
                  id: getUniqueId(fullChapterUrl),
                  name: name,
                  url: fullChapterUrl
                });
              }
            }
          });
        }
      } catch (err) {
        console.warn('[NovelPing] Failed to fetch full chapter archive:', err);
      }
    }

    // 2. Fallback: Parse chapters visible in the static HTML if archive was empty
    if (chaptersMap.size === 0) {
      $('a[href*="/chapter-"], a[href*="/cchapter-"]').each((_, el) => {
        const href = $(el).attr('href');
        let name = $(el).attr('title') || $(el).find('.chapter-title, .nchr-text').text().trim() || $(el).text().trim();
        if (href && !href.includes('commentId')) {
          const fullChapterUrl = href.startsWith('http') ? href : `https://novelping.com${href.startsWith('/') ? '' : '/'}${href}`;
          if (name) {
            name = name.replace(/\s+/g, ' ').replace(/\s*\d+\s*$/, '').trim();
          }
          if (!name || name.toLowerCase() === 'read now') {
            const matchNum = fullChapterUrl.match(/c?chapter-(\d+)/i);
            name = matchNum ? `Chapter ${matchNum[1]}` : 'فصل';
          }
          if (!chaptersMap.has(fullChapterUrl)) {
            chaptersMap.set(fullChapterUrl, {
              id: getUniqueId(fullChapterUrl),
              name: name,
              url: fullChapterUrl
            });
          }
        }
      });
    }

    let chapters = Array.from(chaptersMap.values());
    
    // Safety fallback: if no chapters found at all, create chapter 1 placeholder
    if (chapters.length === 0) {
      chapters.push({
        id: `${getUniqueId(targetUrl)}-ch-1`,
        name: 'الفصل 1',
        url: `${targetUrl}/chapter-1`
      });
    }

    return {
      id: getUniqueId(targetUrl),
      title,
      cover: cover || 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400&q=80',
      url: targetUrl,
      description,
      author: authorEl || 'Unknown',
      chapters,
      totalChapters: chapters.length,
      sourceId: 'novelping'
    };
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const targetUrl = chapterUrl.startsWith('http') ? chapterUrl : `https://novelping.com${chapterUrl.startsWith('/') ? '' : '/'}${chapterUrl}`;
    const res = await proxiedFetch(targetUrl, undefined, 2);
    const html = await res.text();
    const $ = cheerio.load(html);

    // Remove noise, scripts, styling and comment widgets
    $('script, style, nav, header, footer, noscript, .comment-item, [class*="comment"], [id*="comment"], button, .alert, .notification').remove();
    const paragraphs: string[] = [];

    // Extract text from the chapter reader container
    const contentEl = $('#chr-content, .chr-c, #chapter-content, .chapter-content, .reader-content');
    if (contentEl.length > 0) {
      contentEl.find('script, style, button, noscript, .comment-item').remove();
      contentEl.find('p').each((_, el) => {
        const t = $(el).text().trim();
        if (t && !t.includes('NovelPing') && !t.includes('Copyright') && !t.toLowerCase().includes('previous chapter') && !t.toLowerCase().includes('next chapter')) {
          paragraphs.push(t);
        }
      });

      // If text uses <br> without <p>
      if (paragraphs.length === 0) {
        const rawText = contentEl.html()?.replace(/<br\s*\/?>/gi, '\n') || '';
        const clean$ = cheerio.load(rawText);
        clean$.text().split('\n').forEach(line => {
          const l = line.trim();
          if (l.length > 0 && !l.includes('NovelPing') && !l.includes('Copyright')) {
            paragraphs.push(l);
          }
        });
      }
    }

    // Fallback if container not identified
    if (paragraphs.length === 0) {
      $('p').each((_, el) => {
        const t = $(el).text().trim();
        if (t.length > 15 && !t.includes('NovelPing') && !t.includes('Copyright') && !t.includes('Comments') && !t.toLowerCase().includes('previous chapter') && !t.toLowerCase().includes('next chapter')) {
          paragraphs.push(t);
        }
      });
    }

    if (paragraphs.length === 0) {
      throw new Error('لم يتم العثور على محتوى الفصل في NovelPing.');
    }

    return paragraphs.map(text => ({ url: text }));
  }
};
