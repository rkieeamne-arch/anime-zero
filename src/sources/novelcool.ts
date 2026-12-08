import { load } from 'cheerio';
import { proxiedFetch, getProxiedUrl } from './fetch';
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';

export const novelcoolSourceHandler: SourceHandler = {
  id: 'novelcool',
  name: 'NovelCool',
  baseUrl: 'https://www.novelcool.com',
  lang: 'en',
  
  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    let url = `https://www.novelcool.com/category/Light-Novel_0_0_0_0_${page}.html`;
    if (query) {
      url = `https://www.novelcool.com/search/?name=${encodeURIComponent(query)}`;
    }

    const response = await proxiedFetch(url);
    const html = await response.text();
    const $ = load(html);

    const novels: Manga[] = [];

    $('.book-item').each((_, el) => {
      const title = $(el).attr('title') || $(el).find('.book-name').first().text().trim();
      const href = $(el).find('a').attr('href');
      const imgEl = $(el).find('img');
      let cover = imgEl.attr('data-original') || imgEl.attr('data-src') || imgEl.attr('src') || '';
      if (cover.startsWith('data:image') || cover.includes('blank.gif') || cover.includes('1x1')) {
        cover = imgEl.attr('data-original') || imgEl.attr('data-src') || '';
      }
      
      if (title && href) {
        const id = `scr-novelcool-${href.replace(/\//g, '_')}`;
        novels.push({
          id,
          title,
          cover,
          url: href.startsWith('http') ? href : `https://www.novelcool.com${href}`,
          sourceId: 'novelcool'
        });
      }
    });

    const isFirstPageAndNoQuery = page === 1 && (!query || query.trim() === '');
    if (isFirstPageAndNoQuery) {
      novels.unshift({
        id: 'scr-fwn-emperors-domination',
        title: '⭐ Emperor\'s Domination',
        cover: getProxiedUrl('https://freewebnovel.com/files/article/image/0/447/447s.jpg'),
        url: 'https://freewebnovel.com/novel/emperors-domination',
        sourceId: 'freewebnovel'
      });
    }

    return novels;
  },

  async parseMangaDetails(sourceUrl: string): Promise<Manga> {
    const response = await proxiedFetch(sourceUrl);
    const html = await response.text();
    const $ = load(html);

    const title = $('.bookinfo-title').first().text().trim() || $('h1').first().text().trim();
    const cover = $('.bookinfo-pic img').attr('src') || '';
    
    let description = '';
    $('.bookinfo-review p').each((_, el) => {
      description += $(el).text() + '\n';
    });
    if (!description) {
      description = $('.bookinfo-summary span[itemprop="description"]').text().trim() || $('.desc').text().trim();
    }
    
    const author = $('.bookinfo-author span[itemprop="creator"]').first().text().trim() || $('.bookinfo-author a').first().text().trim();

    const chapters: Chapter[] = [];
    $('.chp-item a').each((_, el) => {
      const chTitle = $(el).find('.chapter-item-title').text().trim() || $(el).attr('title') || $(el).text().trim();
      const href = $(el).attr('href');
      if (chTitle && href) {
        chapters.push({
          id: `nc-ch-${href.replace(/\//g, '_')}`,
          name: chTitle,
          url: href.startsWith('http') ? href : `https://www.novelcool.com${href}`
        });
      }
    });

    // Reorder chapters to be asc
    chapters.reverse();
    
    return {
      id: `scr-novelcool-${sourceUrl.replace(/\//g, '_')}`,
      title,
      cover,
      url: sourceUrl,
      description,
      chapters,
      sourceId: 'novelcool'
    };
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const response = await proxiedFetch(chapterUrl);
    const html = await response.text();
    const $ = load(html);

    const textContent: string[] = [];
    
    $('p').each((_, el) => {
      const text = $(el).text().trim();
      if (text && !text.includes('If you find any errors') && !text.includes('Chapter ')) {
        textContent.push(text);
      }
    });

    if (textContent.length === 0) {
      throw new Error('تعذر استخراج نص الفصل الحقيقي من المصدر (الفصل فارغ).');
    }

    return textContent.map(text => ({ url: text }));
  }
};
