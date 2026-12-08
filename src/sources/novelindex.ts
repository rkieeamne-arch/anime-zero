import { load } from 'cheerio';
import { proxiedFetch, getProxiedUrl } from './fetch';
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export const novelIndexSourceHandler: SourceHandler = {
  id: 'novelindex',
  name: 'Novel-Index (FR)',
  baseUrl: 'https://www.novel-index.com',
  lang: 'fr',

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const url = `https://www.novel-index.com/Oeuvres?page=${page}`;
    const response = await proxiedFetch(url);
    const html = await response.text();
    const $ = load(html);

    const novels: Manga[] = [];
    $('a[href*="/oeuvre/"]').each((_, el) => {
      const title = $(el).attr('title') || $(el).text().trim() || $(el).find('img').attr('alt') || '';
      const href = $(el).attr('href') || '';
      
      const img = $(el).find('img').first();
      let cover = img.attr('src') || img.attr('srcset') || '';
      if (cover && cover.includes('url=')) {
        const match = cover.match(/url=([^&,\s]+)/);
        if (match) {
          try {
            cover = decodeURIComponent(match[1]);
          } catch {
            cover = match[1];
          }
        }
      }
      if (cover && (cover.startsWith('/uploads/') || cover.startsWith('/storage/'))) {
        cover = `https://api-test.novel-index.com${cover}`;
      } else if (cover && cover.startsWith('/')) {
        cover = `https://www.novel-index.com${cover}`;
      }

      if (title && href) {
        const absoluteUrl = href.startsWith('http') ? href : `https://www.novel-index.com${href}`;
        const id = `scr-novelindex-${href.replace(/\//g, '_')}`;
        
        // Avoid duplicate additions
        if (!novels.some(n => n.url === absoluteUrl)) {
          novels.push({
            id,
            title,
            cover,
            url: absoluteUrl,
            sourceId: 'novelindex'
          });
        }
      }
    });

    if (query && query.trim() !== '') {
      const lowerQuery = query.toLowerCase();
      return novels.filter(n => n.title.toLowerCase().includes(lowerQuery));
    }

    return novels;
  },

  async parseMangaDetails(sourceUrl: string): Promise<Manga> {
    const response = await proxiedFetch(sourceUrl);
    const html = await response.text();
    const $ = load(html);

    const title = $('h1').first().text().trim();
    
    // Find cover on the novel page
    let cover = '';
    $('img').each((_, el) => {
      const alt = $(el).attr('alt') || '';
      if (alt.includes('Couverture de')) {
        cover = $(el).attr('src') || '';
        return false; // break
      }
    });
    if (!cover) {
      cover = $('img[src*="/storage/"]').first().attr('src') || $('img').first().attr('src') || '';
    }
    if (cover && cover.includes('url=')) {
      const match = cover.match(/url=([^&,\s]+)/);
      if (match) {
        try {
          cover = decodeURIComponent(match[1]);
        } catch {
          cover = match[1];
        }
      }
    }
    if (cover && (cover.startsWith('/uploads/') || cover.startsWith('/storage/'))) {
      cover = `https://api-test.novel-index.com${cover}`;
    } else if (cover && cover.startsWith('/')) {
      cover = `https://www.novel-index.com${cover}`;
    }

    // Get description
    let description = '';
    $('h2, h3').each((_, el) => {
      const text = $(el).text().trim().toLowerCase();
      if (text.includes('synopsis') || text.includes('résumé')) {
        let sibling = $(el).next();
        while (sibling.length && (sibling.is('p') || sibling.is('div') || sibling.is('span'))) {
          const siblingClass = sibling.attr('class') || '';
          if (siblingClass.includes('ad-') || siblingClass.includes('promo')) {
            break;
          }
          description += sibling.text().trim() + '\n';
          sibling = sibling.next();
        }
        return false;
      }
    });
    if (!description) {
      description = $('p').slice(0, 5).map((_, el) => $(el).text().trim()).get().join('\n');
    }

    let chapters: Chapter[] = [];
    try {
      const pathSegments = sourceUrl.split('/');
      const lastSegment = pathSegments[pathSegments.length - 1] || '';
      const dashIndex = lastSegment.indexOf('-');
      const documentId = dashIndex !== -1 ? lastSegment.substring(0, dashIndex) : lastSegment;
      const oeuvreSlug = dashIndex !== -1 ? lastSegment.substring(dashIndex + 1) : '';

      if (documentId) {
        const firstApiUrl = `https://www.novel-index.com/api/oeuvre/${documentId}/chapitres?page=1&pageSize=100&sort=asc`;
        const firstRes = await proxiedFetch(firstApiUrl);
        if (firstRes.ok) {
          const firstData = await firstRes.json();
          let items = Array.isArray(firstData.items) ? firstData.items : [];
          const total = firstData.total || 0;
          const pageSize = 100;
          const totalPages = Math.ceil(total / pageSize);
          
          if (totalPages > 1) {
            const pagePromises = [];
            for (let p = 2; p <= totalPages; p++) {
              const url = `https://www.novel-index.com/api/oeuvre/${documentId}/chapitres?page=${p}&pageSize=${pageSize}&sort=asc`;
              pagePromises.push(
                proxiedFetch(url).then(async (r) => {
                  if (r.ok) {
                    const d = await r.json();
                    return Array.isArray(d.items) ? d.items : [];
                  }
                  return [];
                }).catch(() => [])
              );
            }
            const allRestItems = await Promise.all(pagePromises);
            allRestItems.forEach((restItems) => {
              items = items.concat(restItems);
            });
          }
          
          if (items.length > 0) {
            chapters = items.map((ch: any) => {
              const chSlug = slugify(ch.titre);
              const relativePath = `/lire/${oeuvreSlug}/${chSlug}/${ch.documentId}`;
              const absoluteUrl = `https://www.novel-index.com${relativePath}`;
              return {
                id: `ni-ch-${relativePath.replace(/\//g, '_')}`,
                name: ch.titre,
                url: absoluteUrl
              };
            });
          }
        }
      }
    } catch (err) {
      console.error('Error fetching chapters from Novel-Index API:', err);
    }

    // Fallback to HTML parsing if API yielded no chapters
    if (chapters.length === 0) {
      $('a[href*="/lire/"]').each((_, el) => {
        const chTitle = $(el).text().trim().replace(/\s+/g, ' ');
        const href = $(el).attr('href');
        if (chTitle && href) {
          const absoluteUrl = href.startsWith('http') ? href : `https://www.novel-index.com${href}`;
          chapters.push({
            id: `ni-ch-${href.replace(/\//g, '_')}`,
            name: chTitle,
            url: absoluteUrl
          });
        }
      });
      // Reverse chapters list to be oldest first (ascending order)
      chapters.reverse();
    }

    return {
      id: `scr-novelindex-${sourceUrl.replace(/\//g, '_')}`,
      title,
      cover,
      url: sourceUrl,
      description,
      chapters,
      sourceId: 'novelindex'
    };
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const response = await proxiedFetch(chapterUrl);
    const html = await response.text();
    const $ = load(html);

    // Let's find the redirection / reading link
    let readUrl = '';
    $('a').each((_, el) => {
      const href = $(el).attr('href') || '';
      const text = $(el).text().trim();
      if (href.startsWith('https://') || href.startsWith('http://')) {
        if (!href.includes('novel-index.com') && !href.includes('discord.gg') && !href.includes('x.com') && !href.includes('twitter.com') && !href.includes('facebook.com')) {
          readUrl = href;
          if (text.includes('Lire') || text.includes('chapitre') || text.includes('→')) {
            readUrl = href;
            return false;
          }
        }
      }
    });

    if (!readUrl) {
      const paragraphs: string[] = [];
      $('p').each((_, el) => {
        const txt = $(el).text().trim();
        if (txt && !txt.includes('indexation') && !txt.includes('héberge aucune') && !txt.includes('cadenas')) {
          paragraphs.push(txt);
        }
      });
      if (paragraphs.length === 0) {
        throw new Error('تعذر استخراج نص الفصل الحقيقي من المصدر (الفصل فارغ).');
      }
      return paragraphs.map(p => ({ url: p }));
    }

    try {
      const extRes = await proxiedFetch(readUrl);
      if (extRes.ok) {
        const extHtml = await extRes.text();
        const $ext = load(extHtml);
        const paragraphs: string[] = [];
        
        $ext('p').each((_, el) => {
          const txt = $ext(el).text().trim();
          if (txt && txt.length > 5 && !txt.includes('disqus') && !txt.includes('analytics')) {
            paragraphs.push(txt);
          }
        });

        if (paragraphs.length > 0) {
          return paragraphs.map(p => ({ url: p }));
        }
      }
    } catch (err) {
      console.error(`Failed to fetch external translation page ${readUrl}:`, err);
    }

    // Fallback if scraping is blocked or not possible: Return special redirect indicator
    return [
      { url: `EXTERNAL_REDIRECT_LINK:${readUrl}` }
    ];
  }
};
