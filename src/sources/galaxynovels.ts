import { load } from 'cheerio';
import { proxiedFetch } from './fetch';
import { Chapter, ChapterPage, Manga, SourceHandler } from './types';

let cachedGalaxyItems: any[] | null = null;
let lastCacheTime = 0;

export const galaxyNovelsSourceHandler: SourceHandler = {
  id: 'galaxynovels',
  name: 'Galaxy Novels',
  lang: 'ar',
  baseUrl: 'https://galaxynovels.com',

  parsePopularList: async (page = 1, query = ''): Promise<Manga[]> => {
    try {
       const searchUrl = query ? 
         `https://galaxynovels.com/page/${page}/?s=${encodeURIComponent(query)}&post_type=wp-manga` :
         `https://galaxynovels.com/page/${page}/?s&post_type=wp-manga`;
         
       const res = await proxiedFetch(searchUrl);
       const html = await res.text();
       const $ = load(html);
       const items = $('article');
       
       const pageItems: Manga[] = [];
       
       items.each((_, el) => {
           const titleEl = $(el).find('h2 a');
           const title = titleEl.text().trim();
           let url = titleEl.attr('href');
           
           const imgEl = $(el).find('img');
           let cover = imgEl.attr('src');
           
           const meta = $(el).find('.wor-search-result-card__meta span').first().text().trim();
           let totalChapters = 0;
           if (meta && meta.includes('فصل')) {
               const match = meta.match(/\d+/);
               if (match) totalChapters = parseInt(match[0]);
           }
           
           if (title && url) {
               if (url.startsWith('/')) url = 'https://galaxynovels.com' + url;
               if (cover && cover.startsWith('/')) cover = 'https://galaxynovels.com' + cover;
               
               const idMatch = url.match(/\/novel\/([^/]+)/);
               const slug = idMatch ? idMatch[1] : url;
               
               pageItems.push({
                   id: `scr-galaxy-${slug}`,
                   sourceId: 'galaxynovels',
                   title,
                   cover: cover || '',
                   url,
                   totalChapters
               });
           }
       });
       
       return pageItems;
    } catch (err) {
      console.error('Error fetching Galaxy Novels:', err);
      return [];
    }
  },

  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    try {
      const res = await proxiedFetch(mangaUrl);
      const html = await res.text();
      const $ = load(html);

      const title = $('.wor-novel-hero__title h1').text().trim() || $('h1').text().trim() || 'رواية بدون عنوان';
      const cover = $('.wor-novel-hero__cover img').attr('data-src') || $('.wor-novel-hero__cover img').attr('src') || $('img.wp-post-image').attr('src');
      let description = $('.wor-novel-hero__synopsis').text().trim();
      if (!description) {
        description = $('p').map((_, el) => $(el).text().trim()).get().join('\n');
      }

      let chapters: Chapter[] = [];
      const seen = new Set<string>();

      // 1. Try to fetch full chapter list from manifest/pack cache if available
      const novelId = $('.wor-single-novel-page').attr('data-novel-id') || $('[data-novel-id]').attr('data-novel-id') || '';
      const manifestUrl = $('.wor-novel-chapters-wrap').attr('data-manifest-url') ||
        (novelId ? `https://galaxynovels.com/wp-content/uploads/wor-reader-cache/chapters/manifest/novel-${novelId}.json` : '');

      if (manifestUrl) {
        try {
          const mRes = await proxiedFetch(manifestUrl);
          if (mRes.ok) {
            const mData = await mRes.json();
            let rawList: any[] = [];
            const packUrl = mData.pack_url || mData.legacy_url;
            if (packUrl) {
              const pRes = await proxiedFetch(packUrl);
              if (pRes.ok) {
                const pData = await pRes.json();
                rawList = Array.isArray(pData) ? pData : (pData.chapters || pData.items || []);
              }
            }
            if (rawList.length === 0 && Array.isArray(mData.live_tail)) {
              rawList = mData.live_tail;
            }

            if (rawList.length > 0) {
              rawList.forEach((c: any) => {
                const chUrl = c.url || (c.id ? `https://galaxynovels.com/?p=${c.id}` : '');
                if (chUrl && !seen.has(chUrl)) {
                  seen.add(chUrl);
                  const chLabel = c.label || (c.number ? `الفصل ${c.number}` : 'الفصل');
                  const chTitle = c.title && c.title !== c.label ? ` : ${c.title}` : '';
                  chapters.push({
                    id: `scr-galaxy-${c.id || chUrl.replace(/\//g, '_')}`,
                    name: `${chLabel}${chTitle}`,
                    url: chUrl
                  });
                }
              });
            }
          }
        } catch (manifestErr) {
          console.warn('Galaxy Novels manifest parsing error, falling back to HTML links:', manifestErr);
        }
      }

      // 2. Fallback to HTML anchor links if manifest didn't populate chapters
      if (chapters.length === 0) {
        $('a').each((_, el) => {
          let href = $(el).attr('href');
          let name = $(el).text().trim();
          if (href && (href.includes('/chapter-') || href.includes('/chapter/'))) {
            if (href.startsWith('/')) href = 'https://galaxynovels.com' + href;
            if (seen.has(href)) return;
            seen.add(href);

            if (!name || name.length < 2 || name === 'إبدأ القراءة') {
              try {
                const decoded = decodeURIComponent(href);
                const parts = decoded.split('/').filter(Boolean);
                const lastSlug = parts[parts.length - 1];
                if (lastSlug && lastSlug.includes('الفصل')) {
                  name = lastSlug.replace(/-/g, ' ');
                } else {
                  const match = href.match(/chapter-(\d+)/);
                  name = match ? `الفصل ${match[1]}` : 'الفصل';
                }
              } catch {
                const match = href.match(/chapter-(\d+)/);
                name = match ? `الفصل ${match[1]}` : 'الفصل';
              }
            }

            chapters.push({
              id: `scr-galaxy-${href.replace(/\//g, '_')}`,
              name,
              url: href
            });
          }
        });
      }

      // Sort chapters in natural ascending order (e.g. Chapter 1 to Chapter N)
      if (chapters.length > 1) {
        chapters.sort((a, b) => {
          const numA = a.url.match(/chapter-(\d+)/i) || a.name.match(/(\d+)/);
          const numB = b.url.match(/chapter-(\d+)/i) || b.name.match(/(\d+)/);
          const valA = numA ? parseInt(numA[1], 10) : 0;
          const valB = numB ? parseInt(numB[1], 10) : 0;
          return valA - valB;
        });
      }

      return {
        id: `scr-galaxy-${mangaUrl.replace(/\//g, '_')}`,
        title,
        cover: cover || '',
        description,
        url: mangaUrl,
        chapters,
        totalChapters: chapters.length,
      };
    } catch (err) {
      console.error('Error parsing details from Galaxy Novels:', err);
      throw err;
    }
  },

  parseMangaChapters: async (mangaUrl: string, page: number): Promise<Chapter[]> => {
    try {
      const details = await galaxyNovelsSourceHandler.parseMangaDetails(mangaUrl);
      const perPage = 30;
      const start = (page - 1) * perPage;
      return details.chapters.slice(start, start + perPage);
    } catch (err) {
      console.warn('Galaxy Novels chapters pagination fetch failed:', err);
      return [];
    }
  },

  parseChapterPages: async (chapterUrl: string): Promise<ChapterPage[]> => {
    try {
      let url = chapterUrl;
      if (chapterUrl.includes('|')) {
        url = chapterUrl.split('|')[0];
      }

      const savedCookie = typeof window !== 'undefined' 
        ? (localStorage.getItem('source_cookie_galaxynovels') || localStorage.getItem('manhua_bypass_cookie') || '')
        : '';
      const fetchUrl = typeof window !== 'undefined' ? '/api/galaxynovels/chapter' : 'http://localhost:3000/api/galaxynovels/chapter';

      // 1. Try our dedicated decryption endpoint first (handles new reader-runtime with ECDH + AES-GCM)
      let endpointError = '';
      try {
        const decryptRes = await fetch(fetchUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(savedCookie ? { 'x-proxy-cookie': savedCookie } : {})
          },
          body: JSON.stringify({
            url,
            cookie: savedCookie
          })
        });
        const decryptJson = await decryptRes.json();
        if (decryptRes.ok && decryptJson.success && Array.isArray(decryptJson.paragraphs) && decryptJson.paragraphs.length > 0) {
          return decryptJson.paragraphs.map((p: string) => ({ url: p }));
        }
        if (decryptJson?.error) {
          endpointError = decryptJson.error;
        }
      } catch (endpointErr: any) {
        endpointError = endpointErr?.message || '';
        console.warn('Galaxy Novels dedicated chapter endpoint attempt error:', endpointErr);
      }

      // 2. Fallback to HTML parsing if endpoint was not used
      if (url && url.startsWith('http')) {
        const res = await proxiedFetch(url);
        const html = await res.text();
        const $ = load(html);
        
        // Remove UI overlays, docks, modals, comments, toolbars
        $(
          '.wor-reader-dock, .wor-reader-dock__panel, .wor-reader-extra-settings, .wor-reader-extra-card, ' +
          '.wor-comments-section, .wor-comments-panel, .wor-reader-continuous-modal, .wor-reader-words-sheet, ' +
          '.wor-offline-download-modal, .wor-auth-modal, .wor-chapter-report-modal, .wor-js-required, ' +
          '.wor-reading-page__header, header, footer, script, style, noscript, iframe, nav'
        ).remove();

        const ignoredSnippets = [
          'galaxynovels.com',
          'مجرة الروايات',
          'إذنًا عامًا',
          'مساعدات البرمجة',
          'automated bulk extraction',
          'Automated coding assistants',
          'Enable JavaScript and cookies',
          'Just a moment',
          'Cloudflare',
          'يمكنك حفظ هذه الرواية',
          'عند تفعيله تظهر أيقونة الساعة',
          'تابع الفصول العامة',
          'يخفي عنوان الفصل',
          'لمسة خفيفة على مساحة القراءة',
          'سيتم تحديد الفصل الظاهر',
          'سيتم تحميل الفصل التالي',
          'استبدل الكلمات أثناء القراءة',
          'اختر الفصول التي تريد تحميلها',
          'أكمل التحقق للمتابعة',
          'جاري تجهيز التنزيل',
          'سجل الدخول أو أنشئ حسابًا',
          'اكتب اسم المستخدم أو البريد',
          'بالدخول أو التسجيل، أنت توافق'
        ];

        const texts: string[] = [];
        $('.wor-reader-text-surface p, .entry-content p, .chapter-content p, article p, .reading-content p, #chapter-content p, p').each((_, el) => {
          const t = $(el).text().trim();
          if (
            t &&
            t.length > 5 &&
            !ignoredSnippets.some(snippet => t.includes(snippet))
          ) {
            texts.push(t);
          }
        });

        if (texts.length === 0) {
          const container = $('.wor-reader-text-surface, div.entry-content, div.chapter-content, .wor-reader-content, #chapter-content, .reading-content, article');
          if (container.length > 0) {
            container.find('script, style, noscript, iframe').remove();
            container.find('br').replaceWith('\n');
            const entryText = container.text().trim();
            if (entryText && !entryText.includes('Enable JavaScript') && !entryText.includes('Just a moment')) {
              const lines = entryText.split('\n').map(l => l.trim()).filter(l => (
                l.length > 5 &&
                !ignoredSnippets.some(snippet => l.includes(snippet))
              ));
              if (lines.length > 0) {
                return lines.map(text => ({ url: text }));
              }
            }
          }
        }

        if (texts.length > 0) {
          return texts.map(text => ({ url: text }));
        }
      }

      throw new Error(endpointError || 'لم يتم العثور على محتوى الفصل. قد يتطلب الموقع التحقق من Cloudflare.');
    } catch (err: any) {
      console.error('Error parsing chapter pages from Galaxy Novels:', err.message);
      throw err;
    }
  },
};
