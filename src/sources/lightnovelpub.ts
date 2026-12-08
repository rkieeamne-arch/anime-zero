import { load } from 'cheerio';
import { proxiedFetch, getProxiedUrl } from './fetch';
import { Chapter, ChapterPage, Manga, SourceHandler } from './types';

export const lightNovelPubSourceHandler: SourceHandler = {
  id: 'lightnovelpub',
  name: 'Light Novel Pub (EN)',
  baseUrl: 'https://lightnovelpub.me',
  lang: 'en',

  parsePopularList: async (page = 1, query = ''): Promise<Manga[]> => {
    try {
      const cleanQuery = query?.trim();

      if (cleanQuery) {
        // Use our high-speed server search endpoint
        try {
          const apiRes = await fetch(`/api/lightnovelpub/search?q=${encodeURIComponent(cleanQuery)}`);
          if (apiRes.ok) {
            const data = await apiRes.json();
            if (data && Array.isArray(data.novels) && data.novels.length > 0) {
              return data.novels;
            }
          }
        } catch (apiErr) {
          console.warn('[LightNovelPub] Server search route error, falling back to direct scrapers:', apiErr);
        }

        // Direct scraper fallback
        const encodedKw = encodeURIComponent(cleanQuery);
        let res = await proxiedFetch(`https://freewebnovel.com/search?searchkey=${encodedKw}`, {
          headers: {
            'Referer': 'https://freewebnovel.com/'
          }
        }, 1).catch(() => null);

        if (!res || !res.ok) {
          res = await proxiedFetch(`https://lightnovelpub.me/search?keyword=${encodedKw}`, {
            headers: {
              'Referer': 'https://lightnovelpub.me/'
            }
          }, 1).catch(() => null);
        }

        if (!res || !res.ok) {
          return [];
        }

        const html = await res.text();
        const $ = load(html);
        const items: Manga[] = [];

        $('.pic, .item, .book-item, li, .novel-item').each((_, el) => {
          const titA = $(el).find('.tit a, h3 a, h4 a, .title a, a[title]').first();
          const picA = $(el).find('.pic a, a[href*="/book/"]').first();
          const a = titA.length ? titA : picA;
          const img = $(el).find('.pic img, img').first();

          let href = a.attr('href') || '';
          if (!href || href.includes('/chapter-') || href.includes('/cchapter-')) return;

          if (href.startsWith('/')) {
            href = 'https://lightnovelpub.me' + href;
          } else if (href.includes('freewebnovel.com')) {
            href = href.replace('freewebnovel.com', 'lightnovelpub.me');
          }

          const title = a.attr('title') || a.text().trim() || img.attr('alt') || img.attr('title') || '';
          let cover = img.attr('src') || img.attr('data-src') || '';
          if (cover && cover.startsWith('/')) {
            cover = 'https://lightnovelpub.me' + cover;
          } else if (cover && cover.includes('freewebnovel.com')) {
            cover = cover.replace('freewebnovel.com', 'lightnovelpub.me');
          }

          if (title && title.length >= 2 && !title.toLowerCase().includes('read now') && !title.toLowerCase().startsWith('chapter') && href.includes('/book/')) {
            if (!items.some(i => i.url === href)) {
              const slug = href.replace(/https?:\/\/lightnovelpub\.me\/book\//i, '').replace(/\/+$/, '') || String(items.length + 1);
              items.push({
                id: `scr-lightnovelpub-${slug}`,
                sourceId: 'lightnovelpub',
                title,
                cover: cover ? (getProxiedUrl(cover) || cover) : '',
                url: href
              });
            }
          }
        });

        return items;
      }

      // Popular browse list: use Freewebnovel mirror to avoid 524 timeout
      let res: any = null;
      try {
        res = await proxiedFetch(`https://freewebnovel.com/sort/most-popular/${page === 1 ? '' : page}`, {
          headers: { 'Referer': 'https://freewebnovel.com/' }
        }, 1).catch(() => null);
      } catch {}
      if (!res || !res.ok) {
        const targetUrl = page > 1 ? `https://lightnovelpub.me/list/most-popular-novels/page-${page}` : `https://lightnovelpub.me/list/most-popular-novels/`;
        res = await proxiedFetch(targetUrl, { headers: { 'Referer': 'https://lightnovelpub.me/' } }, 1).catch(() => null);
      }

      if (!res || !res.ok) {
        try {
          const fwRes = await proxiedFetch(`https://freewebnovel.com/sort/most-popular/${page === 1 ? '' : page}`, {
            headers: { 'Referer': 'https://freewebnovel.com/' }
          }, 1);
          if (fwRes && fwRes.ok) {
            const fwHtml = await fwRes.text();
            const $fw = load(fwHtml);
            const fwItems: Manga[] = [];
            $fw('.pic, .item, .book-item, li, .novel-item').each((_, el) => {
              const titA = $fw(el).find('.tit a, h3 a, h4 a, .title a').first();
              const picA = $fw(el).find('.pic a, a[href*="/book/"]').first();
              const a = titA.length ? titA : picA;
              const img = $fw(el).find('.pic img, img').first();
              let href = a.attr('href') || '';
              if (!href || href.includes('/chapter-')) return;
              if (href.startsWith('/')) {
                href = 'https://freewebnovel.com' + href;
              }
              const title = a.attr('title') || a.text().trim() || img.attr('alt') || '';
              let cover = img.attr('src') || img.attr('data-src') || '';
              if (cover && cover.startsWith('/')) {
                cover = 'https://freewebnovel.com' + cover;
              }
              if (title && href.includes('/book/')) {
                if (!fwItems.some(i => i.url === href)) {
                  const slug = href.replace(/https?:\/\/freewebnovel\.com\/book\//i, '').replace(/\/+$/, '') || String(fwItems.length + 1);
                  fwItems.push({
                    id: `scr-lightnovelpub-${slug}`,
                    sourceId: 'lightnovelpub',
                    title,
                    cover: cover ? (getProxiedUrl(cover) || cover) : '',
                    url: href.replace('freewebnovel.com', 'lightnovelpub.me')
                  });
                }
              }
            });
            if (fwItems.length > 0) return fwItems;
          }
        } catch {}

        return [
          { id: 'scr-lightnovelpub-solo-leveling', sourceId: 'lightnovelpub', title: 'Solo Leveling', cover: 'https://img.lightnovelpub.me/novel/cover/solo-leveling.jpg', url: 'https://lightnovelpub.me/book/solo-leveling' },
          { id: 'scr-lightnovelpub-shadow-slave', sourceId: 'lightnovelpub', title: 'Shadow Slave', cover: 'https://img.lightnovelpub.me/novel/cover/shadow-slave.jpg', url: 'https://lightnovelpub.me/book/shadow-slave' },
          { id: 'scr-lightnovelpub-lord-of-the-mysteries', sourceId: 'lightnovelpub', title: 'Lord of the Mysteries', cover: 'https://img.lightnovelpub.me/novel/cover/lord-of-the-mysteries.jpg', url: 'https://lightnovelpub.me/book/lord-of-the-mysteries' },
          { id: 'scr-lightnovelpub-the-beginning-after-the-end', sourceId: 'lightnovelpub', title: 'The Beginning After the End', cover: 'https://img.lightnovelpub.me/novel/cover/the-beginning-after-the-end.jpg', url: 'https://lightnovelpub.me/book/the-beginning-after-the-end' },
          { id: 'scr-lightnovelpub-omniscient-readers-viewpoint', sourceId: 'lightnovelpub', title: 'Omniscient Reader Viewpoint', cover: 'https://img.lightnovelpub.me/novel/cover/omniscient-readers-viewpoint.jpg', url: 'https://lightnovelpub.me/book/omniscient-readers-viewpoint' },
          { id: 'scr-lightnovelpub-supreme-magus', sourceId: 'lightnovelpub', title: 'Supreme Magus', cover: 'https://img.lightnovelpub.me/novel/cover/supreme-magus.jpg', url: 'https://lightnovelpub.me/book/supreme-magus' },
        ];
      }

      const html = await res.text();
      const $ = load(html);
      const items: Manga[] = [];

      $('.pic, .item, .book-item, li, .novel-item').each((_, el) => {
        const titA = $(el).find('.tit a, h3 a, h4 a, .title a').first();
        const picA = $(el).find('.pic a, a[href*="/book/"]').first();
        const a = titA.length ? titA : picA;
        const img = $(el).find('.pic img, img').first();

        let href = a.attr('href') || '';
        if (!href || href.includes('/chapter-') || href.includes('/cchapter-')) return;

        if (href.startsWith('/')) {
          href = 'https://lightnovelpub.me' + href;
        }

        const title = a.attr('title') || a.text().trim() || img.attr('alt') || '';
        let cover = img.attr('src') || img.attr('data-src') || '';
        if (cover && cover.startsWith('/')) {
          cover = 'https://lightnovelpub.me' + cover;
        }

        if (title && href.includes('/book/')) {
          if (!items.some(i => i.url === href)) {
            const slug = href.replace(/https?:\/\/lightnovelpub\.me\/book\//i, '').replace(/\/+$/, '') || String(items.length + 1);
            items.push({
              id: `scr-lightnovelpub-${slug}`,
              sourceId: 'lightnovelpub',
              title,
              cover: cover ? (getProxiedUrl(cover) || cover) : '',
              url: href
            });
          }
        }
      });

      return items;
    } catch (err) {
      console.warn('Error fetching LightNovelPub list:', err);
      return [];
    }
  },

  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    try {
      // 1. Try server-side dedicated endpoint
      try {
        const apiRes = await fetch(`/api/lightnovelpub/novel?url=${encodeURIComponent(mangaUrl)}`);
        if (apiRes.ok) {
          const data = await apiRes.json();
          if (data && data.success && data.title) {
            return {
              id: data.id || `scr-lightnovelpub-${mangaUrl.replace(/^.*\/book\//, '').replace(/\.html.*$/, '')}`,
              sourceId: 'lightnovelpub',
              title: data.title,
              cover: data.cover || '',
              url: data.url || mangaUrl,
              description: data.description || '',
              author: data.author || 'Unknown',
              chapters: data.chapters || [],
              totalChapters: data.totalChapters || data.chapters?.length || 0,
              totalChaptersPages: data.totalChaptersPages || 1
            };
          }
        }
      } catch (apiErr) {
        console.warn('[LightNovelPub] Server details endpoint error, falling back to direct scraper:', apiErr);
      }

      // 2. Direct scraper fallback
      let res = await proxiedFetch(mangaUrl, {
        headers: {
          'Referer': 'https://lightnovelpub.me/'
        }
      }).catch(() => null);

      let fwnUrl = mangaUrl.replace(/https?:\/\/lightnovelpub\.me/i, 'https://freewebnovel.com');

      if (!res || !res.ok) {
        res = await proxiedFetch(fwnUrl, {
          headers: {
            'Referer': 'https://freewebnovel.com/'
          }
        }).catch(() => null);
      }

      if (!res || !res.ok) {
        throw new Error('فشل الاتصال بمصدر الرواية');
      }

      const html = await res.text();
      const $ = load(html);

      const title = $('h1.novel-title, h1.tit, h1, .tit').first().text().trim() || 
                    $('meta[property="og:title"]').attr('content')?.replace(/ - Light Novel Pub.*$/, '').replace(/ - FreeWebNovel.*$/, '').trim() || '';

      let cover = $('.pic img, .novel-cover img, .cover img, img[itemprop="image"]').first().attr('src') || 
                  $('meta[property="og:image"]').attr('content') || '';
      if (cover && cover.startsWith('/')) {
        cover = 'https://lightnovelpub.me' + cover;
      }

      const author = $('meta[name="og:novel:author"]').attr('content') ||
                     $('meta[property="og:novel:author"]').attr('content') ||
                     $('meta[property="author"]').attr('content') ||
                     $('.author a, .novel-info .author, [itemprop="author"]').first().text().trim() || 'Unknown';

      const description = $('meta[name="og:description"]').attr('content') ||
                          $('meta[property="og:description"]').attr('content') ||
                          $('.summary .content, .description, .novel-summary, .inner').text().trim() || '';

      // Parse chapters
      const chapters: Chapter[] = [];
      let totalChaptersPages = 1;
      let totalChapters = 0;

      // Try AJAX chapters from FreeWebNovel engine first for fastest complete list
      try {
        const ajaxRes = await proxiedFetch(`${fwnUrl}?ajax=chapters&page=1&pageSize=200`, {
          headers: { 'X-Requested-With': 'XMLHttpRequest', 'Referer': 'https://freewebnovel.com/' }
        });
        if (ajaxRes.ok) {
          const json = await ajaxRes.json();
          totalChaptersPages = json.totalPage || 1;
          totalChapters = json.totalChapters || 0;
          const $ch = load(json.html || '');
          $ch('a').each((_, el) => {
            const chTitle = $ch(el).attr('title') || $ch(el).text().trim();
            const href = $ch(el).attr('href');
            if (chTitle && href) {
              const fullChUrl = href.startsWith('http') ? href : `https://freewebnovel.com${href}`;
              chapters.push({
                id: `lnp-ch-${fullChUrl.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
                name: chTitle,
                url: fullChUrl
              });
            }
          });
        }
      } catch {
        // Fallback to HTML parsing
      }

      // Fallback: parse whatever links are present
      if (chapters.length === 0) {
        $('a').each((_, el) => {
          const href = $(el).attr('href');
          const text = $(el).text().trim();
          if (href && (href.includes('/chapter-') || href.includes('/cchapter-') || href.includes('/chapter/'))) {
            let fullUrl = href;
            if (fullUrl.startsWith('/')) {
              fullUrl = 'https://lightnovelpub.me' + fullUrl;
            }
            if (!chapters.some(c => c.url === fullUrl)) {
              const chName = text || `Chapter ${chapters.length + 1}`;
              chapters.push({
                id: `lnp-ch-${fullUrl.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
                name: chName,
                url: fullUrl
              });
            }
          }
        });

        const pageLinks: number[] = [];
        $('a').each((_, el) => {
          const href = $(el).attr('href') || '';
          const match = href.match(/\/book\/[^\/]+\/(\d+)\/?$/);
          if (match) {
            pageLinks.push(parseInt(match[1]));
          }
        });
        totalChaptersPages = pageLinks.length > 0 ? Math.max(...pageLinks) : 1;
        totalChapters = totalChaptersPages > 1 ? totalChaptersPages * 40 : chapters.length;
      }

      const slug = mangaUrl.replace(/https?:\/\/lightnovelpub\.me\/book\//i, '').replace(/https?:\/\/freewebnovel\.com\/book\//i, '').replace(/\/+$/, '') || 'novel';

      return {
        id: `scr-lightnovelpub-${slug}`,
        sourceId: 'lightnovelpub',
        title,
        cover: cover ? (getProxiedUrl(cover) || cover) : '',
        url: mangaUrl,
        description,
        author,
        chapters,
        totalChapters: totalChapters || chapters.length,
        totalChaptersPages: totalChaptersPages || 1
      };
    } catch (err: any) {
      console.error('Error fetching LightNovelPub details:', err);
      throw new Error(`فشل جلب تفاصيل الرواية: ${err.message}`);
    }
  },

  parseMangaChapters: async (mangaUrl: string, page: number): Promise<Chapter[]> => {
    try {
      const cleanUrl = mangaUrl.replace(/\/+$/, '');
      const pageUrl = page === 1 ? cleanUrl : `${cleanUrl}/${page}`;

      const res = await proxiedFetch(pageUrl, {
        headers: {
          'Referer': 'https://lightnovelpub.me/'
        }
      });

      const html = await res.text();
      const $ = load(html);
      const chapters: Chapter[] = [];

      $('a').each((_, el) => {
        const href = $(el).attr('href');
        const text = $(el).text().trim();
        if (href && (href.includes('/chapter-') || href.includes('/cchapter-') || href.includes('/chapter'))) {
          let fullUrl = href;
          if (fullUrl.startsWith('/')) {
            fullUrl = 'https://lightnovelpub.me' + fullUrl;
          }
          if (!chapters.some(c => c.url === fullUrl)) {
            const chName = text || `Chapter ${chapters.length + 1}`;
            chapters.push({
              id: `lnp-ch-${fullUrl.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
              name: chName,
              url: fullUrl
            });
          }
        }
      });

      return chapters;
    } catch (err) {
      console.error('Error parsing LightNovelPub chapters page:', err);
      return [];
    }
  },

  parseChapterPages: async (chapterUrl: string): Promise<ChapterPage[]> => {
    try {
      let targetUrl = chapterUrl;
      if (targetUrl.startsWith('/')) {
        targetUrl = 'https://lightnovelpub.me' + targetUrl;
      }

      // 1. Try server-side dedicated chapter endpoint
      try {
        const apiRes = await fetch(`/api/lightnovelpub/chapter?url=${encodeURIComponent(targetUrl)}`);
        if (apiRes.ok) {
          const data = await apiRes.json();
          if (data && data.success && Array.isArray(data.paragraphs) && data.paragraphs.length > 0) {
            return data.paragraphs.map((text: string) => ({ url: text }));
          }
        }
      } catch (apiErr) {
        console.warn('[LightNovelPub] Server chapter endpoint error, falling back to direct scraper:', apiErr);
      }

      // 2. Client-side proxied fetch fallback
      const userCookie = typeof window !== 'undefined' 
        ? (localStorage.getItem('source_cookie_lightnovelpub') || localStorage.getItem('manhua_bypass_cookie') || '')
        : '';
      const userUa = typeof window !== 'undefined'
        ? (localStorage.getItem('source_ua_lightnovelpub') || localStorage.getItem('manhua_bypass_user_agent') || '')
        : '';

      const fetchHeaders: Record<string, string> = {
        'Referer': 'https://lightnovelpub.me/'
      };
      if (userCookie) fetchHeaders['X-Proxy-Cookie'] = userCookie;
      if (userUa) fetchHeaders['X-Proxy-User-Agent'] = userUa;

      const response = await proxiedFetch(targetUrl, {
        headers: fetchHeaders
      });

      const html = await response.text();
      const $ = load(html);

      const paragraphs: string[] = [];

      $('#chapter-container p, .chapter-content p, #chapter-content p, .reading-content p, .content-inner p, .content p, article p, #article p, .txt p, .chr-c p, #chr-content p, .chapter-body p, .text-content p').each((_, el) => {
        const text = $(el).text().trim();
        if (text && text.length > 1 && !text.includes('lightnovelpub.me') && !text.includes('freewebnovel.com') && !text.includes('Read novel online free')) {
          paragraphs.push(text);
        }
      });

      if (paragraphs.length === 0) {
        // Fallback: line breaks
        const containerText = $('#chapter-container, .chapter-content, #chapter-content, .reading-content, .content, #article, .txt, .chr-c, #chr-content, .chapter-body').text().trim();
        if (containerText) {
          containerText.split(/\n+/).forEach(line => {
            const l = line.trim();
            if (l.length > 1 && !l.includes('lightnovelpub.me') && !l.includes('freewebnovel.com')) paragraphs.push(l);
          });
        }
      }

      if (paragraphs.length === 0) {
        if (html.includes('Just a moment') || html.includes('Attention Required') || html.includes('cf-browser-verification')) {
          throw new Error('لم يتم العثور على محتوى الفصل. قد يتطلب موقع Light Novel Pub التحقق من Cloudflare أو حفظ ملف تعريف الارتباط (Cookie).');
        } else {
          throw new Error('تعذر استخراج نص الفصل الحقيقي من المصدر (الفصل فارغ).');
        }
      }

      return paragraphs.map(text => ({ url: text }));
    } catch (err: any) {
      console.error('Error fetching LightNovelPub chapter content:', err);
      throw err;
    }
  }
};
