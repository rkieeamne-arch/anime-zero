import { load } from 'cheerio';
import { proxiedFetch } from './fetch';
import { Chapter, ChapterPage, Manga, SourceHandler } from './types';

export const kjNovelsSourceHandler: SourceHandler = {
  id: 'kjnovels',
  name: 'KJNovels',
  lang: 'en',
  baseUrl: 'https://kjnovels.com',

  parsePopularList: async (page = 1, query = ''): Promise<Manga[]> => {
    try {
      const cleanQuery = query?.trim();
      let targetUrl = `https://kjnovels.com/browse?page=${page}`;
      if (cleanQuery) {
        targetUrl = `https://kjnovels.com/search?q=${encodeURIComponent(cleanQuery)}`;
      }

      const res = await proxiedFetch(targetUrl);
      const html = await res.text();
      const $ = load(html);

      const novelMap = new Map<string, Manga>();

      $('a[href^="/novel/"]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href) return;
        const parts = href.split('/').filter(Boolean);
        if (parts.length !== 2) return; // Only /novel/[slug]

        const slug = parts[1];
        const fullUrl = `https://kjnovels.com/novel/${slug}`;

        const existing: Manga = novelMap.get(fullUrl) || {
          id: `scr-kjnovels-${slug}`,
          sourceId: 'kjnovels',
          title: '',
          cover: '',
          url: fullUrl,
        };

        const candidateTitle = $(el).find('img').attr('alt') || $(el).attr('title') || $(el).find('h3, h4, .title').text().trim() || $(el).parent().find('h3, h4, .title').text().trim() || $(el).text().trim();
        if (candidateTitle && candidateTitle !== 'ONGOING' && candidateTitle !== 'COMPLETED' && !candidateTitle.startsWith('Chapter')) {
          existing.title = candidateTitle;
        }

        let img = $(el).find('img').attr('src') || $(el).find('img').attr('data-src') || $(el).parent().find('img').attr('src') || '';
        if (!img) {
          const srcSet = $(el).find('img').attr('srcset') || $(el).parent().find('img').attr('srcset');
          if (srcSet) {
            // Find highest resolution from srcset or take the last one
            const setParts = srcSet.split(',');
            const lastPart = setParts[setParts.length - 1]?.trim().split(' ')[0];
            if (lastPart) img = lastPart;
          }
        }

        if (img && !existing.cover) {
          if (img.includes('url=')) {
            try {
              existing.cover = decodeURIComponent(img.split('url=')[1].split('&')[0]);
            } catch {
              existing.cover = img;
            }
          } else {
            existing.cover = img.startsWith('http') ? img : `https://kjnovels.com${img.startsWith('/') ? '' : '/'}${img}`;
          }
        }

        novelMap.set(fullUrl, existing);
      });

      return Array.from(novelMap.values()).filter(n => Boolean(n.title));
    } catch (err) {
      console.error('Error fetching KJNovels list:', err);
      return [];
    }
  },

  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    try {
      const res = await proxiedFetch(mangaUrl);
      const html = await res.text();
      const $ = load(html);

      const title = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content') || '';
      let cover = $('meta[property="og:image"]').attr('content') || $('img[alt*="Cover"]').attr('src') || '';
      let description = $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || '';
      
      // Clean HTML tags and excessive spacing in description
      description = description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

      const novelSlug = mangaUrl.split('/novel/')[1]?.split('/')[0] || '';
      let chapters: Chapter[] = [];

      // Extract full chapters array from Next.js RSC stream payload if available
      const startKeyword = 'chapters\\":[';
      let startIdx = html.indexOf(startKeyword);
      if (startIdx === -1) {
        startIdx = html.indexOf('"chapters":[');
      }

      if (startIdx !== -1) {
        const arrayStart = html.indexOf('[', startIdx);
        if (arrayStart !== -1) {
          let depth = 0;
          let endIdx = -1;
          for (let i = arrayStart; i < html.length; i++) {
            if (html[i] === '[') depth++;
            else if (html[i] === ']') {
              depth--;
              if (depth === 0) {
                endIdx = i + 1;
                break;
              }
            }
          }

          if (endIdx !== -1) {
            let raw = html.slice(arrayStart, endIdx);
            raw = raw.replace(/\\\\"/g, '\\"').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
            try {
              const list = JSON.parse(raw);
              if (Array.isArray(list) && list.length > 0) {
                chapters = list.map((ch: any) => {
                  let chName = ch.title || `Chapter ${ch.number}`;
                  if (ch.number && !chName.toLowerCase().includes('chapter') && !chName.toLowerCase().includes('prologue')) {
                    chName = `Chapter ${ch.number}: ${chName}`;
                  }
                  return {
                    id: `scr-kjnovels-ch-${ch.slug || ch.id || ch.number}`,
                    name: chName,
                    url: `https://kjnovels.com/novel/${novelSlug}/${ch.slug || 'chapter-' + ch.number}`,
                    isLocked: Boolean(ch.isLocked),
                    number: ch.number ?? 0,
                  };
                });
              }
            } catch (err) {
              console.warn('Failed to parse RSC chapters JSON:', err);
            }
          }
        }
      }

      // Fallback: extract visible chapter links from HTML
      if (chapters.length === 0) {
        $(`a[href*="/novel/${novelSlug}/chapter-"]`).each((_, el) => {
          const href = $(el).attr('href');
          const t = $(el).text().trim() || $(el).attr('title') || '';
          if (href && !chapters.find(c => c.url === href)) {
            chapters.push({
              id: `scr-kjnovels-ch-${href.replace(/\//g, '_')}`,
              name: t || 'Chapter',
              url: href.startsWith('http') ? href : `https://kjnovels.com${href}`,
            });
          }
        });
      }

      // Sort ascending by chapter number if available
      if (chapters.length > 0 && (chapters[0] as any).number !== undefined) {
        chapters.sort((a: any, b: any) => (a.number ?? 0) - (b.number ?? 0));
      }

      return {
        id: `scr-kjnovels-${novelSlug}`,
        title,
        cover: cover || '',
        description,
        url: mangaUrl,
        chapters,
        totalChapters: chapters.length,
        sourceId: 'kjnovels',
      };
    } catch (err) {
      console.error('Error parsing details from KJNovels:', err);
      throw err;
    }
  },

  parseChapterPages: async (chapterUrl: string): Promise<ChapterPage[]> => {
    try {
      const res = await proxiedFetch(chapterUrl);
      const html = await res.text();
      const $ = load(html);

      const paragraphs: string[] = [];

      // Extract paragraphs from readable content area
      $('main p, article p, div.prose p, [class*="chapter"] p').each((_, el) => {
        let t = $(el).text().trim();
        // Remove zero-width characters and hidden watermark artifacts
        t = t.replace(/[\u200B-\u200D\uFEFF\u200E\u200F\u2060-\u206F]/g, '').trim();

        // Skip boilerplate UI text or commentary prompts
        if (
          t &&
          !t.includes('All rights reserved') &&
          !t.includes('Want to join the discussion?') &&
          !t.includes('Log in to post a comment') &&
          !t.includes('KJNovels - Translated Web Novels')
        ) {
          paragraphs.push(t);
        }
      });

      // If Cheerio extracted paragraphs, return them
      if (paragraphs.length > 0) {
        return paragraphs.map(text => ({ url: text }));
      }

      // Fallback: extract content string from Next.js push chunk
      const contentMatch = html.match(/"chapterTitle":"([^"]*)","content":"([^"]*)"/);
      if (contentMatch) {
        const varName = contentMatch[2].replace(/^\$/, '');
        const varRegex = new RegExp(`(?:^|[\\\\n"])${varName}:"((?:\\\\.|[^"\\\\])*)"`);
        const valMatch = html.match(varRegex);
        if (valMatch) {
          let raw = valMatch[1];
          raw = raw.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
          const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
          if (lines.length > 0) {
            return lines.map(text => ({ url: text }));
          }
        }
      }

      return [{ url: 'لا يوجد محتوى متاح لهذا الفصل حالياً أو أنه يتطلب عضوية خاصة.' }];
    } catch (err) {
      console.error('Error parsing chapter content from KJNovels:', err);
      throw err;
    }
  },
};
