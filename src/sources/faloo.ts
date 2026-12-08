import { load } from 'cheerio';
import { proxiedFetch } from './fetch';
import { Chapter, ChapterPage, Manga, SourceHandler } from './types';

export const falooSourceHandler: SourceHandler = {
  id: 'faloo',
  name: 'Faloo Novels (CN)',
  lang: 'zh',
  baseUrl: 'https://wap.faloo.com',

  parsePopularList: async (page = 1, query = ''): Promise<Manga[]> => {
    try {
      let html = '';
      if (query && query.trim() !== '') {
        const searchUrl = `https://wap.faloo.com/search_0_1.html?k=${encodeURIComponent(query)}`;
        
        console.log(`[Faloo Scraper] Searching with URL: ${searchUrl}`);
        const res = await proxiedFetch(searchUrl);
        const arrayBuffer = await res.arrayBuffer();
        html = new TextDecoder('gbk').decode(arrayBuffer);
      } else {
        const categoryUrl = `https://wap.faloo.com/category_0_0_1_${page}.html`;
        console.log(`[Faloo Scraper] Fetching category list page ${page}: ${categoryUrl}`);
        const res = await proxiedFetch(categoryUrl);
        const arrayBuffer = await res.arrayBuffer();
        html = new TextDecoder('gbk').decode(arrayBuffer);
      }

      const $ = load(html);
      const results: Manga[] = [];

      if (query && query.trim() !== '') {
        // Parse search results (using .nl_r1 selector)
        $('.nl_r1').each((_, el) => {
          const titleNode = $(el).find('.bl_r1_tit a');
          const title = titleNode.text().trim();
          let href = titleNode.attr('href') || '';
          
          if (href.startsWith('//')) {
            href = 'https:' + href;
          } else if (href.startsWith('/')) {
            href = 'https://wap.faloo.com' + href;
          } else if (href && !href.startsWith('http')) {
            href = 'https://wap.faloo.com/' + href;
          }

          let cover = $(el).find('.nl_r1_l img').attr('src') || $(el).find('img').first().attr('src') || '';
          if (cover.startsWith('//')) {
            cover = 'https:' + cover;
          } else if (cover.startsWith('http://')) {
            cover = cover.replace('http://', 'https://');
          }
          if (cover.includes('images/cover/332x470.jpg')) {
            cover = '';
          }

          if (title && href) {
            results.push({
              id: `scr-faloo-${href.replace(/\//g, '_')}`,
              sourceId: 'faloo',
              title,
              cover,
              url: href,
            });
          }
        });
      } else {
        // Parse category page results (using .book_vessel selector)
        $('.book_vessel').each((_, el) => {
          const titleNode = $(el).find('.show_title2 a');
          const title = titleNode.text().trim();
          let href = titleNode.attr('href') || '';

          if (href.startsWith('//')) {
            href = 'https:' + href;
          } else if (href.startsWith('/')) {
            href = 'https://wap.faloo.com' + href;
          } else if (href && !href.startsWith('http')) {
            href = 'https://wap.faloo.com/' + href;
          }

          let cover = $(el).find('.book_vessel_left img').attr('src') || $(el).find('img.show_vesselimg').attr('src') || '';
          if (cover.startsWith('//')) {
            cover = 'https:' + cover;
          } else if (cover.startsWith('http://')) {
            cover = cover.replace('http://', 'https://');
          }
          if (cover.includes('images/cover/332x470.jpg')) {
            cover = '';
          }

          if (title && href) {
            results.push({
              id: `scr-faloo-${href.replace(/\//g, '_')}`,
              sourceId: 'faloo',
              title,
              cover,
              url: href,
            });
          }
        });
      }

      return results;
    } catch (err) {
      console.error('Error fetching Faloo popular list:', err);
      return [];
    }
  },

  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    try {
      console.log(`[Faloo Scraper] Fetching book details: ${mangaUrl}`);
      const res = await proxiedFetch(mangaUrl);
      const arrayBuffer = await res.arrayBuffer();
      const html = new TextDecoder('gbk').decode(arrayBuffer);
      const $ = load(html);

      const title = $('h1').text().trim() || $('.nodeTitle').text().replace(/（旧版）/g, '').trim() || $('title').text().replace(/_飞卢小说网/g, '').trim();
      
      let cover = $('#hidCoverUrl').val() as string || $('.bgLayout').attr('imgurl') || '';
      if (cover && cover.startsWith('//')) {
        cover = 'https:' + cover;
      }

      let description = $('.intro').first().text().trim();
      if (!description) {
        description = $('meta[name="description"]').attr('content') || 'لا يوجد وصف متاح.';
      }

      // Resolve book ID to fetch the table of contents
      const idMatch = mangaUrl.match(/\/(\d+)\.html/);
      let chapters: Chapter[] = [];

      if (idMatch) {
        const bookId = idMatch[1];
        const directoryUrl = `https://wap.faloo.com/booklist_${bookId}.html`;
        console.log(`[Faloo Scraper] Fetching table of contents: ${directoryUrl}`);
        
        const dirRes = await proxiedFetch(directoryUrl);
        const dirBuffer = await dirRes.arrayBuffer();
        const dirHtml = new TextDecoder('gbk').decode(dirBuffer);
        const $dir = load(dirHtml);

        $dir('a').each((_, el) => {
          let chUrl = $dir(el).attr('href') || '';
          const chName = $dir(el).text().trim();

          // Match paths like /1412043_1.html
          const isChapterLink = chUrl.includes('_') && chUrl.endsWith('.html') && 
                                !chUrl.includes('booklist') && !chUrl.includes('search') && 
                                !chUrl.includes('category') && chName !== '分卷' && chName !== '目录';

          if (isChapterLink) {
            if (chUrl.startsWith('//')) {
              chUrl = 'https:' + chUrl;
            } else if (chUrl.startsWith('/')) {
              chUrl = 'https://wap.faloo.com' + chUrl;
            } else if (!chUrl.startsWith('http')) {
              chUrl = 'https://wap.faloo.com/' + chUrl;
            }

            // Exclude empty and non-chapter items
            if (chName && chUrl) {
              const chIdMatch = chUrl.match(/_(\d+)\.html/);
              const chapterId = chIdMatch ? chIdMatch[1] : Math.random().toString(36).substring(7);
              
              chapters.push({
                id: `scr-faloo-chapter-${bookId}-${chapterId}`,
                name: chName,
                url: chUrl,
              });
            }
          }
        });
      }

      return {
        id: `scr-faloo-${mangaUrl.replace(/\//g, '_')}`,
        sourceId: 'faloo',
        title,
        cover,
        description,
        url: mangaUrl,
        chapters,
        totalChapters: chapters.length,
      };
    } catch (err) {
      console.error('Error parsing details from Faloo:', err);
      throw err;
    }
  },

  parseChapterPages: async (chapterUrl: string): Promise<ChapterPage[]> => {
    try {
      console.log(`[Faloo Scraper] Fetching chapter content: ${chapterUrl}`);
      const res = await proxiedFetch(chapterUrl);
      const arrayBuffer = await res.arrayBuffer();
      const html = new TextDecoder('gbk').decode(arrayBuffer);
      const $ = load(html);

      const paragraphs: string[] = [];
      $('.nodeContent p, div.nodeContent p').each((_, el) => {
        const text = $(el).text().trim();
        if (text) {
          paragraphs.push(text);
        }
      });

      // Fallback in case <p> tags aren't used
      if (paragraphs.length === 0) {
        const directText = $('.nodeContent').text().trim();
        if (directText) {
          directText.split('\n').forEach(line => {
            const trimmed = line.trim();
            if (trimmed) {
              paragraphs.push(trimmed);
            }
          });
        }
      }

      if (paragraphs.length === 0) {
        throw new Error('تعذر استخراج نص الفصل الحقيقي من المصدر (الفصل فارغ أو مدفوع).');
      }

      return paragraphs.map(text => ({ url: text }));
    } catch (err) {
      console.error('Error parsing chapter pages from Faloo:', err);
      throw err;
    }
  },
};
