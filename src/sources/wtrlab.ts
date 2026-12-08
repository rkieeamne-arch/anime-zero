
import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { proxiedFetch } from './fetch';
import * as cheerio from 'cheerio';

const ARABIC_NOVEL_KEYWORDS: Record<string, string[]> = {
  'تناسخ': ['reincarnation', 'reborn', 'transmigration'],
  'سحر': ['magic', 'mage', 'wizard'],
  'ساحر': ['mage', 'wizard', 'magus'],
  'امبراطور': ['emperor', 'monarch'],
  'إمبراطور': ['emperor', 'monarch'],
  'سياف': ['swordmaster', 'swordsman'],
  'سيف': ['sword', 'blade'],
  'تنين': ['dragon'],
  'عالم': ['world', 'realm'],
  'بطل': ['hero', 'heroic'],
  'شرير': ['villain', 'villainess'],
  'شريرة': ['villainess'],
  'دوق': ['duke'],
  'نظام': ['system'],
  'سولو': ['solo', 'leveling'],
  'زنزانة': ['dungeon'],
  'صياد': ['hunter'],
  'نهاية العالم': ['apocalypse']
};

async function getSearchQueries(query: string): Promise<string[]> {
  const clean = query.trim();
  if (!clean) return [];
  const queries: string[] = [clean];
  for (const [ar, ens] of Object.entries(ARABIC_NOVEL_KEYWORDS)) {
    if (clean.includes(ar)) {
      queries.push(...ens);
    }
  }
  // If query contains Arabic characters, translate to English automatically
  if (/[\u0600-\u06FF]/.test(clean)) {
    try {
      const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=ar&tl=en&q=${encodeURIComponent(clean)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        let translated = '';
        if (Array.isArray(data)) {
          if (Array.isArray(data[0])) translated = data[0][0] || '';
          else if (typeof data[0] === 'string') translated = data[0] || '';
        } else if (typeof data === 'string') {
          translated = data;
        }
        if (translated && translated.trim().toLowerCase() !== clean.toLowerCase()) {
          queries.push(translated.trim());
        }
      }
    } catch (_) {}
  }
  return Array.from(new Set(queries));
}

function cleanWtrTitle(title: string): string {
  if (!title) return '';
  return title.replace(/%\{([^|]+)\|[^}]+\}/g, '$1').trim();
}

function replaceGlossaryTokens(text: string, glossaryTerms: any[]): string {
  if (!text || !glossaryTerms || !Array.isArray(glossaryTerms) || glossaryTerms.length === 0) return text;
  return text.replace(/※(\d+)[⛬〓]/g, (_, idxStr) => {
    const idx = parseInt(idxStr, 10);
    const term = glossaryTerms[idx];
    if (Array.isArray(term)) return term[0] || '';
    if (typeof term === 'string') return term;
    return '';
  });
}

async function translateParagraphsClient(paragraphs: string[], targetLang: string = 'en'): Promise<string[]> {
  if (!paragraphs || paragraphs.length === 0) return paragraphs;
  try {
    const chunks: { startIndex: number; endIndex: number; text: string }[] = [];
    let currentChunk = '';
    let startIdx = 0;
    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      if ((currentChunk + '\n===\n' + p).length > 1200 && currentChunk.length > 0) {
        chunks.push({ startIndex: startIdx, endIndex: i - 1, text: currentChunk });
        currentChunk = p;
        startIdx = i;
      } else {
        currentChunk = currentChunk ? currentChunk + '\n===\n' + p : p;
      }
    }
    if (currentChunk) {
      chunks.push({ startIndex: startIdx, endIndex: paragraphs.length - 1, text: currentChunk });
    }
    const result = [...paragraphs];
    await Promise.all(chunks.map(async (chunk) => {
      try {
        let fullTranslated = '';
        // 1. Try clients5.google.com (reliable, no 429)
        try {
          const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${targetLang}&q=${encodeURIComponent(chunk.text)}`;
          const cRes = await fetch(url);
          if (cRes.ok) {
            const cData = await cRes.json();
            if (Array.isArray(cData)) {
              if (Array.isArray(cData[0])) {
                fullTranslated = cData[0][0] || '';
              } else if (typeof cData[0] === 'string') {
                fullTranslated = cData[0] || '';
              }
            } else if (typeof cData === 'string') {
              fullTranslated = cData;
            }
          }
        } catch (_) {}

        // 2. Fallback to gtx
        if (!fullTranslated) {
          try {
            const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(chunk.text)}`;
            const res = await fetch(url);
            if (res.ok) {
              const data = await res.json();
              if (Array.isArray(data[0])) {
                fullTranslated = data[0].map((item: any) => item[0]).join('');
              }
            }
          } catch (_) {}
        }

        if (fullTranslated) {
          const split = fullTranslated.split(/\n*===\n*/).map((s: string) => s.trim());
          for (let k = chunk.startIndex; k <= chunk.endIndex; k++) {
            const offset = k - chunk.startIndex;
            if (split[offset]) result[k] = split[offset];
          }
        }
      } catch (_) {}
    }));
    return result;
  } catch (_) {
    return paragraphs;
  }
}

function getWtrCustomCookie(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem('source_cookie_wtrlab-webplus') || localStorage.getItem('manhua_bypass_cookie') || '';
}

function isCloudflareErrorOrHtml(msgOrHtml?: string): boolean {
  if (!msgOrHtml) return false;
  return (
    msgOrHtml.includes('Attention Required! | Cloudflare') ||
    msgOrHtml.includes('Sorry, you have been blocked') ||
    msgOrHtml.includes('<title>Just a moment...</title>')
  );
}

export const wtrLabSourceHandler: SourceHandler = {
  id: 'wtrlab-webplus',
  name: 'WTR-Lab',
  lang: 'en',
  baseUrl: 'https://wtr-lab.com',

  async parsePopularList(page: number = 1, query: string = ''): Promise<Manga[]> {
    const allNovels: Manga[] = [];
    const seenIds = new Set<string>();
    const customCookie = getWtrCustomCookie();
    const requestHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0',
      ...(customCookie ? { 'X-Proxy-Cookie': customCookie } : {})
    };

    if (query && (query.trim().startsWith('http://') || query.trim().startsWith('https://') || query.includes('wtr-lab.com'))) {
      const targetUrl = query.trim().startsWith('http') ? query.trim() : `https://${query.trim()}`;
      try {
        const details = await this.parseMangaDetails!(targetUrl);
        if (details) {
          return [{
            id: details.url,
            title: details.title,
            cover: details.cover,
            url: details.url,
            sourceId: 'wtrlab-webplus',
            description: details.description,
            author: details.author,
            totalChapters: details.totalChapters || details.chapters?.length || 0
          }];
        }
      } catch (e) {
        console.warn('[WTR-Lab] URL search parse error:', e);
      }
    }

    const addNovel = (item: any) => {
      const s = item.serie_data || item.serie || item;
      const rawId = s.raw_id || s.id;
      const slug = s.slug || '';
      if (!rawId) return;

      const rawTitle = cleanWtrTitle(s.data?.raw?.title || '');
      const engTitle = cleanWtrTitle(s.data?.title || s.title || '');
      const title = engTitle || rawTitle || 'WTR-Lab Novel';
      const displayTitle = engTitle || title;
      const author = s.data?.author || s.author || s.data?.raw?.author || '';
      let cover = s.data?.image || s.image || '';
      if (cover && !cover.startsWith('http')) {
        cover = 'https://wtr-lab.com' + cover;
      }
      if (cover && cover.includes('?w=')) {
        cover = cover.split('?')[0];
      }
      const novelUrl = `https://wtr-lab.com/en/novel/${rawId}/${slug || 'serie'}`;
      const chapterCount = s.raw_chapter_count || s.chapter_count || 0;
      const desc = s.data?.description || s.description || s.data?.raw?.description || '';

      const idKey = String(rawId);
      if (!seenIds.has(idKey)) {
        seenIds.add(idKey);
        allNovels.push({
          id: novelUrl,
          title: displayTitle,
          cover: cover,
          url: novelUrl,
          sourceId: 'wtrlab-webplus',
          description: desc,
          author: author,
          totalChapters: chapterCount
        });
      }
    };

    // 1. On page 1 without a search query, harvest sections from homepage first
    if (page === 1 && !query) {
      try {
        const res = await proxiedFetch('https://wtr-lab.com/en', { headers: requestHeaders });
        const html = await res.text();
        if (!isCloudflareErrorOrHtml(html)) {
          const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
          if (nextDataMatch) {
            const nextData = JSON.parse(nextDataMatch[1]);
            const pp = nextData?.props?.pageProps || {};
            const sections = [pp.series, pp.trending, pp.daily, pp.recently, pp.random, pp.beta_recommendation];
            for (const sec of sections) {
              if (Array.isArray(sec)) {
                sec.forEach(addNovel);
              }
            }
          }
        }
      } catch (_) {}
    }

    // 2. Fetch pages from novel-finder
    const searchTerms = query ? await getSearchQueries(query) : [''];
    for (const term of searchTerms) {
      const startFinderPage = (page - 1) * 2 + 1;
      const endFinderPage = startFinderPage + 1;

      for (let p = startFinderPage; p <= endFinderPage; p++) {
        let url = `https://wtr-lab.com/en/novel-finder?page=${p}`;
        if (term) {
          url += `&text=${encodeURIComponent(term)}`;
        } else {
          url += `&order=popular`;
        }

        try {
          const res = await proxiedFetch(url, { headers: requestHeaders });
          const html = await res.text();
          if (isCloudflareErrorOrHtml(html)) {
            break;
          }

          const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
          if (nextDataMatch) {
            const nextData = JSON.parse(nextDataMatch[1]);
            const seriesList = nextData?.props?.pageProps?.series;
            if (Array.isArray(seriesList) && seriesList.length > 0) {
              seriesList.forEach(addNovel);
            }
          } else {
            // Cheerio fallback
            const $ = cheerio.load(html);
            $('a[href*="/novel/"]').each((i, el) => {
              const href = $(el).attr('href');
              if (!href || href.includes('/continue') || href.includes('novel-list') || href.endsWith('/novel') || href.includes('/chapter-')) return;
              
              const fullUrl = href.startsWith('http') ? href : `https://wtr-lab.com${href.startsWith('/') ? '' : '/'}${href}`;
              const title = $(el).find('h3, h4, .title, .font-bold').text().trim() || $(el).text().trim();
              let img = $(el).find('img').attr('src') || $(el).find('img').attr('data-src') || '';
              if (img && !img.startsWith('http')) img = 'https://wtr-lab.com' + img;
              if (img && img.includes('?w=')) img = img.split('?')[0];

              if (title && title.length > 2 && !title.includes('Novel Details') && !title.includes('Start Reading') && !title.includes('Read')) {
                const matchId = fullUrl.match(/\/novel\/(\d+)/);
                const rawId = matchId ? matchId[1] : fullUrl;
                if (!seenIds.has(rawId)) {
                  seenIds.add(rawId);
                  allNovels.push({
                    id: fullUrl,
                    title: cleanWtrTitle(title),
                    cover: img,
                    url: fullUrl,
                    sourceId: 'wtrlab-webplus'
                  });
                }
              }
            });
          }
        } catch (_) {}
      }

      if (query && allNovels.length >= 25) break;
    }

    return allNovels;
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    let targetUrl = mangaUrl.startsWith('http') ? mangaUrl : `https://wtr-lab.com${mangaUrl.startsWith('/') ? '' : '/'}${mangaUrl}`;
    // Clean any prefix and normalize locale
    targetUrl = targetUrl.replace(/wtrlab-webplus_|wtrlab_/, '');
    targetUrl = targetUrl.replace('https://wtr-lab.com/ar/', 'https://wtr-lab.com/en/');
    if (!targetUrl.startsWith('http')) {
      targetUrl = `https://wtr-lab.com${targetUrl.startsWith('/') ? '' : '/'}${targetUrl}`;
    }
    // If targetUrl ends with /novel/{id} without slug, add /serie to prevent 404
    const bareMatch = targetUrl.match(/\/novel\/(\d+)\/?$/);
    if (bareMatch) {
      targetUrl = `https://wtr-lab.com/en/novel/${bareMatch[1]}/serie`;
    }

    const res = await proxiedFetch(targetUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const html = await res.text();

    // 1. Try __NEXT_DATA__
    try {
      const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (nextDataMatch) {
        const nextData = JSON.parse(nextDataMatch[1]);
        const pageProps = nextData?.props?.pageProps;
        const s = pageProps?.serie?.serie_data || pageProps?.serie || pageProps?.novel;
        if (s) {
          const rawTitle = cleanWtrTitle(s.data?.raw?.title || '');
          const engTitle = cleanWtrTitle(s.data?.title || s.title || '');
          const title = engTitle || rawTitle || 'WTR-Lab Novel';
          const author = s.data?.author || s.author || s.data?.raw?.author || '';
          let cover = s.data?.image || s.image || '';
          if (cover && !cover.startsWith('http')) cover = 'https://wtr-lab.com' + cover;
          const desc = s.data?.description || s.description || s.data?.raw?.description || '';
          
          let chapterCount = s.raw_chapter_count || s.chapter_count || pageProps?.serie?.serie_data?.raw_chapter_count || pageProps?.serie?.raw_chapter_count || pageProps?.raw_chapter_count || pageProps?.chapter_count || 0;
          if (Array.isArray(pageProps?.serie?.last_chapters) && pageProps.serie.last_chapters.length > 0) {
            const maxOrder = Math.max(...pageProps.serie.last_chapters.map((c: any) => c.order || 0));
            if (maxOrder > chapterCount) {
              chapterCount = maxOrder;
            }
          }
          if (chapterCount < 1) chapterCount = 1;

          const baseUrlClean = targetUrl.replace(/\/chapter-\d+.*$/, '').replace(/\/$/, '');
          const chapters: Chapter[] = [];

          // Fetch complete official chapters with English titles from WTR-Lab API
          const matchId = targetUrl.match(/\/novel\/(\d+)/);
          const rawId = matchId ? matchId[1] : null;

          if (rawId) {
            try {
              const batchSize = 3000;
              const totalExpected = chapterCount > 0 ? chapterCount : 3000;
              const batches: { start: number; end: number }[] = [];
              for (let st = 1; st <= totalExpected; st += batchSize) {
                batches.push({ start: st, end: st + batchSize - 1 });
              }

              const batchResults = await Promise.all(
                batches.map(async b => {
                  try {
                    const cRes = await proxiedFetch(`https://wtr-lab.com/api/chapters/${rawId}?start=${b.start}&end=${b.end}`);
                    if (cRes.ok) {
                      const cData = await cRes.json();
                      return Array.isArray(cData.chapters) ? cData.chapters : [];
                    }
                  } catch (_) {}
                  return [];
                })
              );

              const allApiChapters = batchResults.flat();
              if (allApiChapters.length > 0) {
                allApiChapters.sort((a, b) => (a.order || 0) - (b.order || 0));
                const seenOrders = new Set<number>();
                for (const ch of allApiChapters) {
                  const order = ch.order;
                  if (order && !seenOrders.has(order)) {
                    seenOrders.add(order);
                    const chTitle = ch.title || `Chapter ${order}`;
                    chapters.push({
                      id: `chapter-${order}`,
                      name: chTitle,
                      url: `${baseUrlClean}/chapter-${order}`
                    });
                  }
                }
                if (chapters.length > chapterCount) {
                  chapterCount = chapters.length;
                }
              }
            } catch (apiErr) {
              console.warn('[WTR-Lab] Chapter API batch error:', apiErr);
            }
          }

          // Fallback to sequential chapters if API didn't populate
          if (chapters.length === 0) {
            for (let i = 1; i <= chapterCount; i++) {
              chapters.push({
                id: `chapter-${i}`,
                name: `Chapter ${i}`,
                url: `${baseUrlClean}/chapter-${i}`
              });
            }
          }

          return {
            id: targetUrl,
            title,
            cover: cover || 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400&q=80',
            url: targetUrl,
            description: desc,
            author: author,
            chapters,
            totalChapters: chapters.length || chapterCount,
            sourceId: 'wtrlab-webplus'
          };
        }
      }
    } catch (e) {
      console.warn('[WTR-Lab] Details NEXT_DATA parsing error:', e);
    }

    // Cheerio fallback
    const $ = cheerio.load(html);
    const rawH1 = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content') || 'WTR-Lab Novel';
    const title = cleanWtrTitle(rawH1);
    let cover = $('img[alt]').first().attr('src') || $('meta[property="og:image"]').attr('content') || '';
    if (cover && !cover.startsWith('http')) cover = 'https://wtr-lab.com' + cover;
    const desc = $('.markdown, .prose, .description, p').first().text().trim() || $('meta[name="description"]').attr('content') || '';
    
    let chapterCount = 1;
    const countMatch = html.match(/(?:raw_chapter_count|chapter_count|chapters_count|total_chapters)["']?\s*:\s*(\d+)/i) ||
                       html.match(/(\d+)\s*(?:Chapters|chapters|فصل)/i);
    if (countMatch && parseInt(countMatch[1], 10) > 0) {
      chapterCount = parseInt(countMatch[1], 10);
    }

    const baseUrlClean = targetUrl.replace(/\/chapter-\d+.*$/, '').replace(/\/$/, '');
    const chapters: Chapter[] = [];

    // Try API fetch in Cheerio fallback as well
    const fallbackIdMatch = targetUrl.match(/\/novel\/(\d+)/);
    if (fallbackIdMatch) {
      try {
        const cRes = await proxiedFetch(`https://wtr-lab.com/api/chapters/${fallbackIdMatch[1]}?start=1&end=5000`);
        if (cRes.ok) {
          const cData = await cRes.json();
          if (Array.isArray(cData.chapters) && cData.chapters.length > 0) {
            cData.chapters.sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
            for (const ch of cData.chapters) {
              if (ch.order) {
                chapters.push({
                  id: `chapter-${ch.order}`,
                  name: ch.title || `Chapter ${ch.order}`,
                  url: `${baseUrlClean}/chapter-${ch.order}`
                });
              }
            }
          }
        }
      } catch (_) {}
    }

    if (chapters.length === 0) {
      for (let i = 1; i <= chapterCount; i++) {
        chapters.push({
          id: `chapter-${i}`,
          name: `Chapter ${i}`,
          url: `${baseUrlClean}/chapter-${i}`
        });
      }
    }

    return {
      id: targetUrl,
      title,
      cover,
      url: targetUrl,
      description: desc,
      chapters,
      totalChapters: chapters.length || chapterCount,
      sourceId: 'wtrlab-webplus'
    };
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const targetUrl = chapterUrl.startsWith('http') ? chapterUrl : `https://wtr-lab.com${chapterUrl}`;
    
    // Extract rawId and chapterNo from URL
    const rawIdMatch = targetUrl.match(/\/novel\/(\d+)/);
    const chapterNoMatch = targetUrl.match(/\/chapter-(\d+)/);
    const serviceMatch = targetUrl.match(/[?&]service=([a-zA-Z0-9]+)/);
    
    const rawId = rawIdMatch ? rawIdMatch[1] : null;
    const chapterNo = chapterNoMatch ? chapterNoMatch[1] : null;
    let service = serviceMatch ? serviceMatch[1].toLowerCase() : 'en';
    if (!service) service = 'en';

    const savedCookie = getWtrCustomCookie();

    // 1. Try dedicated endpoint first (includes direct reader API + automatic mirror fallback)
    if (rawId && chapterNo) {
      try {
        const fetchUrl = typeof window !== 'undefined' ? '/api/wtrlab/chapter' : 'http://localhost:3000/api/wtrlab/chapter';
        const apiRes = await fetch(fetchUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(savedCookie ? { 'x-proxy-cookie': savedCookie } : {})
          },
          body: JSON.stringify({
            raw_id: rawId,
            chapter_no: chapterNo,
            service,
            language: 'en',
            cookie: savedCookie
          })
        });

        if (apiRes.ok) {
          const resData = await apiRes.json();
          if (resData.success && Array.isArray(resData.paragraphs) && resData.paragraphs.length > 0) {
            return resData.paragraphs.map((text: string) => ({ url: text }));
          }
        }
      } catch (err: any) {
        console.warn('[WTR-Lab] API chapter fetch error:', err.message);
      }
    }

    // 2. If user provided a custom bypass cookie, try direct reader API via proxy as backup
    if (rawId && chapterNo && savedCookie) {
      const services = service === 'raw' ? ['raw', 'ai'] : ['ai', 'webplus', 'web', 'raw'];
      for (const s of services) {
        try {
          const payload = {
            translate: s,
            language: 'en',
            raw_id: Number(rawId),
            chapter_no: Number(chapterNo),
            retry: false,
            force_retry: false
          };

          const wtrRes = await proxiedFetch('https://wtr-lab.com/api/reader/get', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Referer': targetUrl,
              'X-Proxy-Cookie': savedCookie
            },
            body: JSON.stringify(payload)
          });

          if (wtrRes.ok) {
            const json = await wtrRes.json();
            let rawBody = json?.data?.data?.body || json?.data?.body;
            let terms = json?.data?.data?.glossary_data?.terms || json?.data?.glossary_data?.terms || [];

            if (!rawBody && json.content_url) {
              try {
                const contentPath = json.content_url.startsWith('http')
                  ? json.content_url
                  : `https://wtr-lab.com${json.content_url.startsWith('/') ? '' : '/'}${json.content_url}`;
                const contentRes = await proxiedFetch(contentPath);
                if (contentRes.ok) {
                  const cJson = await contentRes.json();
                  rawBody = cJson?.data?.data?.body || cJson?.data?.body || cJson?.body;
                  terms = cJson?.data?.data?.glossary_data?.terms || cJson?.data?.glossary_data?.terms || terms;
                }
              } catch (_) {}
            }

            if (Array.isArray(rawBody) && rawBody.length > 0) {
              let paragraphs = rawBody.map(p => {
                const str = typeof p === 'string' ? p : (p?.text || JSON.stringify(p));
                return replaceGlossaryTokens(str, terms).trim();
              }).filter(Boolean);

              const warningText = paragraphs.join(' ');
              if (warningText.includes('AI Translation Requires Registration') || warningText.includes('Guests can preview')) {
                continue;
              }

              const hasSubstantialText = paragraphs.some(p => p.length > 15);
              const isChinese = /[\u4e00-\u9fa5]/.test(paragraphs.slice(0, 3).join(' '));

              if (hasSubstantialText) {
                if (isChinese && service !== 'raw') {
                  const targetLang = service === 'ar' ? 'ar' : 'en';
                  try {
                    paragraphs = await translateParagraphsClient(paragraphs, targetLang);
                  } catch (_) {}
                }
                return paragraphs.map(text => ({ url: text }));
              }
            } else if (rawBody && typeof rawBody === 'string') {
              let lines = rawBody.split(/\n+/).map(l => replaceGlossaryTokens(l.trim(), terms)).filter(Boolean);
              const warningText = lines.join(' ');
              if (warningText.includes('AI Translation Requires Registration') || warningText.includes('Guests can preview')) {
                continue;
              }

              if (lines.length > 0) {
                const isChinese = /[\u4e00-\u9fa5]/.test(lines.slice(0, 3).join(' '));
                if (isChinese && service !== 'raw') {
                  const targetLang = service === 'ar' ? 'ar' : 'en';
                  try {
                    lines = await translateParagraphsClient(lines, targetLang);
                  } catch (_) {}
                }
                return lines.map(text => ({ url: text }));
              }
            }
          }
        } catch (directErr: any) {
          console.warn(`[WTR-Lab] Direct service ${s} attempt failed:`, directErr.message);
        }
      }
    }

    // 3. Fallback to scraping HTML page
    const res = await proxiedFetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });
    const html = await res.text();

    // Try parsing chapter body from Next.js pageProps data
    try {
      const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (nextDataMatch) {
        const nextData = JSON.parse(nextDataMatch[1]);
        const pageProps = nextData?.props?.pageProps;
        const rawContent = pageProps?.chapter?.body || pageProps?.chapter?.content || pageProps?.body || pageProps?.content || pageProps?.raw_data;
        if (rawContent && typeof rawContent === 'string' && rawContent.length > 50) {
          const lines = rawContent.split(/\n+/).map(l => l.trim()).filter(l => l.length > 0);
          if (lines.length > 0) {
            return lines.map(text => ({ url: text }));
          }
        } else if (Array.isArray(rawContent) && rawContent.length > 0) {
          return rawContent.map(line => ({ url: typeof line === 'string' ? line : JSON.stringify(line) }));
        }
      }
    } catch (_) {}

    // Parse from HTML DOM
    const $ = cheerio.load(html);
    $('script, style, nav, header, footer, noscript, .advertisement, .ad').remove();

    let paragraphs: string[] = [];
    // Include a broader set of potential content containers
    const mainContainer = $('.chapter-body, .reader-content, article, .reading-content, .prose, main, #chapter-content, .text-content, .novel-content');
    if (mainContainer.length > 0) {
      mainContainer.find('p, div.text-base, div.leading-relaxed, div.text-lg').each((_, el) => {
        const t = $(el).text().trim();
        // Relax constraints to ensure we don't miss valid content
        if (t.length > 5 && !t.match(/^(Prev|Next|Web\+AI|Web|DeepL|Contents|Start Reading|Chapter \d+)$/i)) {
          paragraphs.push(t);
        }
      });
    }

    if (paragraphs.length === 0) {
      $('p').each((_, el) => {
        const t = $(el).text().trim();
        if (t.length > 10 && !t.match(/^(Prev|Next|Web\+AI|Web|DeepL|Contents|Start Reading)$/i)) {
          paragraphs.push(t);
        }
      });
    }

    if (paragraphs.length === 0) {
      if (html.includes('Turnstile') || html.includes('Security Check Required')) {
        paragraphs.push('(المحتوى محمي بنظام التحقق الخاص بالموقع. يرجى استخدام زر حماية المصدر أعلى الصفحة لتجاوز الحماية.)');
      } else {
        paragraphs.push('(تعذر تحميل نص هذا الفصل مؤقتاً من المصدر. يرجى إعادة المحاولة لاحقاً.)');
      }
    }

    return paragraphs.map(text => ({ url: text }));
  }
};
