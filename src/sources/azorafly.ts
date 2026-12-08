import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { getUniqueId } from './generic';
import * as cheerio from 'cheerio';
import { proxiedFetch } from './fetch';

const BASE_URL = 'https://azorafly.com';

const META_PLACEHOLDER_RX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|مجهول|unknown|n\/a|na|none|null|undefined|azorafly|azora manga|عزورا مانجا)$/i;

function cleanMetaValue(raw?: any): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const s = String(raw).replace(/\s+/g, ' ').trim();
  if (!s || META_PLACEHOLDER_RX.test(s)) return undefined;
  return s;
}

function getSlugTitle(url: string): string {
  try {
    const parts = url.replace(/\/$/, '').split('/');
    const slug = parts.pop() || '';
    return slug
      .split('-')
      .map(word => {
        if (!word) return '';
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .filter(Boolean)
      .join(' ');
  } catch {
    return 'بدون عنوان';
  }
}

function normalizeUrl(url: string, baseUrl: string): string {
  if (!url) return '';
  try {
    if (url.startsWith('//')) {
      return 'https:' + url;
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    return new URL(url, baseUrl).href;
  } catch {
    return url;
  }
}

function isValidAzoraSeriesCover(url?: string): boolean {
  if (!url) return false;
  const s = url.trim();
  if (!s || s.includes('undefined') || s.startsWith('data:')) return false;
  const lower = s.toLowerCase();
  if (
    lower.includes('/public/upload/') ||
    /fit=110(?:%2c|,)110/i.test(lower) ||
    lower.includes('/api/og-image') ||
    /(?:^|[/_-])(logo|favicon|avatar|emote|icon)(?:[._/?-]|$)/i.test(lower)
  ) {
    return false;
  }
  return true;
}

function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u0652]/g, '')
    .trim();
}

export const azoraflySourceHandler: SourceHandler = {
  id: 'azorafly',
  name: 'Azora Manga',
  lang: 'ar',
  baseUrl: BASE_URL,

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const list: Manga[] = [];

    try {
      const searchTermsToTry =
        query && query.trim()
          ? Array.from(
              new Set([
                query.trim(),
                ...(query.includes('سولو') ? ['solo', 'solo leveling'] : []),
                ...(query.includes('نانو') ? ['nano'] : []),
                ...(query.includes('سياف') || query.includes('سيف') ? ['sword'] : []),
                ...(query.includes('برج') ? ['tower'] : []),
                ...(query.includes('قارئ') ? ['reader'] : []),
                ...(query.includes('عائد') || query.includes('عودة') ? ['return'] : []),
                ...(query.includes('امبراطور') || query.includes('إمبراطور') ? ['emperor'] : []),
                ...(query.includes('تنين') ? ['dragon'] : []),
                ...(query.includes('ظل') ? ['shadow'] : []),
              ])
            )
          : [''];

      for (const term of searchTermsToTry) {
        let apiRes;
        if (term) {
          apiRes = await proxiedFetch(`https://api.azorafly.com/api/posts?searchTerm=${encodeURIComponent(term)}`);
        } else {
          apiRes = await proxiedFetch(`https://api.azorafly.com/api/posts?page=${page}`);
        }

        const textData = await apiRes.text();
        let apiData: any = null;
        try {
          apiData = JSON.parse(textData);
        } catch {
          if (term) {
            apiRes = await proxiedFetch(`https://api.azorafly.com/api/posts?title=${encodeURIComponent(term)}`);
            apiData = await apiRes.json();
          }
        }

        const postsArray = Array.isArray(apiData?.posts)
          ? apiData.posts
          : Array.isArray(apiData?.data)
            ? apiData.data
            : [];

        if (postsArray.length > 0) {
          for (const post of postsArray) {
            if (!post?.slug) continue;
            const url = `${BASE_URL}/series/${post.slug}`;
            const id = getUniqueId(url);
            if (list.some((m) => m.id === id)) continue;

            let latestChapter = '';
            if (post.chapters && post.chapters.length > 0) {
              const firstCh = post.chapters[0];
              if (firstCh) {
                latestChapter = `الفصل ${firstCh.number}`;
              }
            } else if (post._count?.chapters) {
              latestChapter = `الفصل ${post._count.chapters}`;
            }

            const rawDesc = post.postContent
              ? String(post.postContent).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
              : '';
            const description =
              rawDesc && !META_PLACEHOLDER_RX.test(rawDesc) && rawDesc !== 'الملخص' ? rawDesc : '';

            const normalizedFeatured = post.featuredImage ? normalizeUrl(String(post.featuredImage), BASE_URL) : '';
            list.push({
              id,
              title: (post.postTitle || '').trim() || getSlugTitle(url),
              cover: isValidAzoraSeriesCover(normalizedFeatured) ? normalizedFeatured : '',
              url,
              description,
              sourceId: 'azorafly',
              latestChapter,
            });
          }
          if (list.length > 0 && !term) {
            return list;
          }
        }
      }

      if (list.length > 0) {
        return list;
      }
    } catch (err) {
      console.warn('Azorafly API failed, falling back to HTML parsing:', err);
    }

    const candidateUrls = [
      `${BASE_URL}/series?page=${page}`,
      `https://azoraworld.com/series?page=${page}`,
      `https://azora.to/series?page=${page}`,
      `${BASE_URL}/`,
    ];

    for (const url of candidateUrls) {
      try {
        const response = await proxiedFetch(url);
        if (!response.ok) continue;
        const html = await response.text();
        const $ = cheerio.load(html);

        $('a').each((_, anchor) => {
          const $anchor = $(anchor);
          if ($anchor.find('img').length === 0) return;

          const href = $anchor.attr('href') || '';
          if (!href || href === '/series' || href === '/series/' || href.includes('?page=') || href.includes('/chapter')) return;
          if (!href.includes('/series') && !href.includes('/manga')) return;

          const normalizedHref = normalizeUrl(href, this.baseUrl);
          const uniqueId = getUniqueId(normalizedHref);

          if (list.some(item => item.id === uniqueId)) return;

          let title =
            $(anchor).attr('title') ||
            $(anchor).attr('aria-label') ||
            $(anchor).find('h3, h2, h4, h5, h6, .title, .name').first().text().trim() ||
            $(anchor).text().replace(/\s+/g, ' ').trim() ||
            '';

          if (!title || title.length < 2 || title.includes('مشاهدة') || title.includes('تحميل')) {
            const parent = $(anchor).parent();
            title =
              parent.find('h3, h2, h4, h5, h6, .title, .name').first().text().trim() ||
              getSlugTitle(normalizedHref);
          }

          title = title.replace(/\s+/g, ' ').trim();

          let latestChapter = '';
          const chapText =
            $(anchor).find('.chapter, .ep, .epxs, .chapter-name, :contains("الفصل")').last().text() ||
            $(anchor).parent().find('.chapter, .ep, .epxs, .chapter-name, :contains("الفصل")').last().text();
          const chapMatch = chapText.match(/(?:الفصل|ch|chapter)\s*([\d.]+)/i) || chapText.match(/\b(\d+)\b/);
          if (chapMatch) {
            latestChapter = `الفصل ${chapMatch[1]}`;
          }

          const coverCandidates = [
            $(anchor).find('img').attr('src'),
            $(anchor).find('img').attr('data-src'),
            $(anchor).find('img').attr('data-lazy-src'),
            $(anchor).parent().find('img').attr('src'),
            $(anchor).parent().find('img').attr('data-src'),
            $(anchor).closest('div.bg-card, div.rounded-xl, .card, .item').find('img').attr('src'),
            $(anchor).closest('div.bg-card, div.rounded-xl, .card, .item').find('img').attr('data-src'),
          ];
          let cover = '';
          for (const rawCover of coverCandidates) {
            if (!rawCover) continue;
            const normalizedCover = normalizeUrl(rawCover, BASE_URL);
            if (isValidAzoraSeriesCover(normalizedCover)) {
              cover = normalizedCover;
              break;
            }
          }

          list.push({
            id: uniqueId,
            title,
            cover,
            url: normalizedHref,
            sourceId: 'azorafly',
            latestChapter,
          });
        });

        if (list.length > 0) break;
      } catch (err) {
        console.warn(`[Azorafly] Failed fetching from ${url}:`, err);
      }
    }

    const validList = list.filter(m => m.title && m.title.length >= 2 && m.title !== 'بدون عنوان');

    if (query && query.trim() !== '') {
      const normalizedQuery = normalizeArabic(query);
      return validList.filter(m => {
        const normalizedTitle = normalizeArabic(m.title);
        if (normalizedTitle.includes(normalizedQuery)) return true;

        const queryWords = normalizedQuery.split(/\s+/).filter(w => w.length > 1);
        return queryWords.length > 0 && queryWords.every(word => normalizedTitle.includes(word));
      });
    }

    return validList;
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    const pRes = await proxiedFetch(mangaUrl, undefined, 2);
    const html = await pRes.text();
    const $first = cheerio.load(html);

    const slugSegment = decodeURIComponent(mangaUrl.split('?')[0].replace(/\/$/, '').split('/').pop() || '');
    let title = $first('h1').first().text().trim() || getSlugTitle(mangaUrl);

    const pickDomPoster = (): string => {
      const candidates: string[] = [];
      $first('img[src*="/upload/series/featured/"], img[data-src*="/upload/series/featured/"]').each((_, el) => {
        const src = $first(el).attr('src') || $first(el).attr('data-src') || '';
        if (src) candidates.push(src);
      });
      $first('img[src*="storage"], img[data-src*="storage"]').each((_, el) => {
        const src = $first(el).attr('src') || $first(el).attr('data-src') || '';
        if (src && !src.includes('/chapters/')) candidates.push(src);
      });
      const ogImg = $first('meta[property="og:image"]').attr('content') || '';
      if (ogImg) candidates.push(ogImg);

      for (const raw of candidates) {
        const normalized = normalizeUrl(raw, BASE_URL);
        if (isValidAzoraSeriesCover(normalized)) return normalized;
      }
      return '';
    };
    let cover = pickDomPoster();

    const decodeJsString = (raw: string): string => {
      if (!raw) return '';
      return raw
        .replace(/\\x3C/gi, '<')
        .replace(/\\x3E/gi, '>')
        .replace(/\\u003C/gi, '<')
        .replace(/\\u003E/gi, '>')
        .replace(/\\r\\n|\\n|\\r/g, '\n')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
    };

    const cleanDescText = (raw: string): string => {
      if (!raw) return '';
      const decoded = decodeJsString(raw)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]+/g, ' ')
        .trim();
      if (
        !decoded ||
        decoded === 'الملخص' ||
        decoded === 'لا يوجد ملخص متوفر.' ||
        decoded === 'لا يوجد وصف متاح.' ||
        META_PLACEHOLDER_RX.test(decoded)
      ) {
        return '';
      }
      return decoded;
    };

    // Scope hydration slice strictly to the target series object matching slugSegment
    const escapedSlug = slugSegment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const postBlockRx = new RegExp(`post:\\$R\\[\\d+\\]=\\{id:(\\d+),slug:"${escapedSlug}"`);
    const slugObjRx = new RegExp(`\\{id:(\\d+),slug:"${escapedSlug}"`);
    const postMatch = html.match(postBlockRx) || html.match(slugObjRx);
    let scopedBlock = '';
    if (postMatch && postMatch.index !== undefined) {
      const startIdx = postMatch.index;
      // Slice until chapters array or next series object (capped at 4000 chars)
      const nextChapterIdx = html.indexOf('chapters:$R[', startIdx);
      const nextPostIdx = html.indexOf(',post:$R[', startIdx + 20);
      let endIdx = Math.min(html.length, startIdx + 4000);
      if (nextChapterIdx !== -1 && nextChapterIdx < endIdx) endIdx = nextChapterIdx + 200;
      if (nextPostIdx !== -1 && nextPostIdx < endIdx) endIdx = nextPostIdx;
      scopedBlock = html.slice(startIdx, endIdx);
    }

    const extractScopedString = (field: string): string => {
      if (!scopedBlock) return '';
      const rx = new RegExp(`(?:,|\\{)${field}:"((?:[^"\\\\]|\\\\.)*)"`);
      const m = scopedBlock.match(rx);
      return m ? decodeJsString(m[1]).trim() : '';
    };

    const mapAzoraStatus = (raw?: string): string | undefined => {
      if (!raw) return undefined;
      const u = raw.toUpperCase();
      if (u === 'COMPLETED' || raw.includes('مكتمل')) return 'مكتمل';
      if (u === 'HIATUS' || u === 'ON_HOLD' || raw.includes('متوقف')) return 'متوقف مؤقتاً';
      if (u === 'ONGOING' || raw.includes('مستمر')) return 'مستمر';
      return undefined;
    };

    const parseYearValue = (raw?: any): number | undefined => {
      if (typeof raw === 'number' && raw >= 1950 && raw <= 2035) return raw;
      if (typeof raw === 'string') {
        const m = raw.match(/\b(19\d\d|20\d\d)\b/);
        if (m) {
          const y = parseInt(m[1], 10);
          if (y >= 1950 && y <= 2035) return y;
        }
      }
      return undefined;
    };

    const scopedTitle = extractScopedString('postTitle');
    if (scopedTitle && (!title || title === 'بدون عنوان')) title = scopedTitle;
    const scopedCover = extractScopedString('featuredImage');
    if (scopedCover) {
      const normalizedScoped = normalizeUrl(scopedCover, BASE_URL);
      if (isValidAzoraSeriesCover(normalizedScoped)) {
        cover = normalizedScoped;
      }
    }

    let description = cleanDescText(extractScopedString('postContent'));
    let author = cleanMetaValue(extractScopedString('author'));
    let artist = cleanMetaValue(extractScopedString('artist'));
    let releaseYear = parseYearValue(extractScopedString('releaseDate'));
    if (!releaseYear && scopedBlock) {
      const ryMatch = scopedBlock.match(/releaseYear:(\d{4})\b/);
      if (ryMatch) releaseYear = parseYearValue(ryMatch[1]);
    }
    let status = mapAzoraStatus(extractScopedString('seriesStatus'));
    let categories: string[] = [];

    if (scopedBlock) {
      const genresBlockMatch = scopedBlock.match(/genres:\$R\[\d+\]=\[((?:[^[\]]|\[\d+\])*)\]/);
      if (genresBlockMatch) {
        const nameRx = /name:"([^"]+)"/g;
        let gm;
        while ((gm = nameRx.exec(genresBlockMatch[1])) !== null) {
          const gName = cleanMetaValue(gm[1]);
          if (gName && !categories.includes(gName)) categories.push(gName);
        }
      }
    }

    let allChapters: Chapter[] = [];

    const jsonPropsMatch = html.match(/&quot;initialChap&quot;:\[1,\[(.*?)\]\]\]/);
    const postIdMatch =
      postMatch ||
      html.match(/&quot;postId&quot;:\[0,(\d+)\]/);

    let resolvedPostId = postIdMatch?.[1] || '';

    // Only call posts lookup if resolvedPostId is missing, and NEVER fall back to posts[0]!
    if (!resolvedPostId && slugSegment) {
      const cleanWords = slugSegment.replace(/[-_]+/g, ' ').trim();
      const alphaWords = slugSegment.replace(/[^a-zA-Z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();
      const lookupCandidates = Array.from(
        new Set([cleanWords, alphaWords, alphaWords.split(' ').slice(0, 4).join(' ')].filter(Boolean))
      );

      for (const candidateTerm of lookupCandidates) {
        if (resolvedPostId) break;
        try {
          const lookupRes = await proxiedFetch(
            `https://api.azorafly.com/api/posts?searchTerm=${encodeURIComponent(candidateTerm)}&perPage=30`,
            undefined,
            2
          );
          if (lookupRes.ok) {
            const lookupJson = await lookupRes.json();
            const posts = lookupJson?.posts || lookupJson?.data || [];
            const normalizedTarget = slugSegment.toLowerCase();
            const exact = posts.find((p: any) => {
              if (!p?.slug) return false;
              const decodedP = decodeURIComponent(String(p.slug)).toLowerCase();
              return decodedP === normalizedTarget || String(p.slug).toLowerCase() === normalizedTarget;
            });
            if (exact) {
              if (exact.id) resolvedPostId = String(exact.id);
              if (!title && exact.postTitle) title = String(exact.postTitle).trim();
              if (exact.featuredImage) {
                const normalizedExactCover = normalizeUrl(String(exact.featuredImage).trim(), BASE_URL);
                if (isValidAzoraSeriesCover(normalizedExactCover) && !isValidAzoraSeriesCover(cover)) {
                  cover = normalizedExactCover;
                }
              }
              if (!description && exact.postContent) description = cleanDescText(String(exact.postContent));
              if (!author) author = cleanMetaValue(exact.author);
              if (!artist) artist = cleanMetaValue(exact.artist);
              if (!releaseYear) releaseYear = parseYearValue(exact.releaseYear ?? exact.releaseDate);
              if (!status && exact.seriesStatus) status = mapAzoraStatus(exact.seriesStatus);
              if (categories.length === 0 && Array.isArray(exact.genres)) {
                categories = exact.genres.map((g: any) => cleanMetaValue(g?.name)).filter((x): x is string => Boolean(x));
              }
            }
          }
        } catch {}
      }
    }

    if (resolvedPostId) {
      try {
        const take = 500;
        let skip = 0;
        while (skip < 5000) {
          const apiRes = await proxiedFetch(
            `https://api.azorafly.com/api/chapters?postId=${resolvedPostId}&skip=${skip}&take=${take}&order=asc`,
            undefined,
            2
          );
          const apiData = await apiRes.json();
          const rawChapters = apiData?.post?.chapters || apiData?.chapters || apiData?.data;
          if (!rawChapters || !Array.isArray(rawChapters) || rawChapters.length === 0) break;

          let addedInBatch = 0;
          for (const ch of rawChapters) {
            const num = parseFloat(String(ch.number));
            const slug = ch.slug;
            const chapterTitle = ch.title ? String(ch.title).trim() : '';
            const fullUrl = `${BASE_URL}/series/${slugSegment}/${slug}`;
            const id = getUniqueId(fullUrl);
            const name = chapterTitle ? `الفصل ${ch.number} - ${chapterTitle}` : `الفصل ${ch.number}`;
            const isLocked =
              ch.isPermanentlyLocked === true ||
              ch.price > 0 ||
              ch.coins > 0 ||
              ch.price_coins > 0 ||
              ch.isPremium === true ||
              ch.is_premium === true ||
              ch.type === 'premium' ||
              (chapterTitle &&
                (chapterTitle.includes('مدفوع') ||
                  chapterTitle.includes('VIP') ||
                  chapterTitle.includes('vip') ||
                  chapterTitle.includes('بريميوم')));
            if (!allChapters.some(c => c.id === id)) {
              allChapters.push({
                id,
                name,
                url: fullUrl,
                chapterNumber: Number.isFinite(num) ? num : undefined,
                isLocked: !!isLocked,
              });
              addedInBatch++;
            }
          }

          if (addedInBatch === 0) break;
          const totalCount = apiData?.total ?? apiData?.post?._count?.chapters;
          skip += rawChapters.length;
          if (typeof totalCount === 'number' && allChapters.length >= totalCount) break;
          if (rawChapters.length < 50) break;
        }
      } catch (err) {
        console.error('Failed to fetch Azorafly chapters from API', err);
      }
    }

    if (allChapters.length === 0 && jsonPropsMatch) {
      const inner = jsonPropsMatch[1];
      const regex = /&quot;number&quot;:\[0,([0-9.]+)\](.*?)&quot;slug&quot;:\[0,&quot;([^&]+)&quot;\](.*?)&quot;title&quot;:\[0,&quot;([^&]*)&quot;\]/g;
      let m;
      while ((m = regex.exec(inner)) !== null) {
        const num = m[1];
        const slug = m[3];
        const chapterTitle = m[5].replace(/\\&quot;/g, '"');
        const fullUrl = `${BASE_URL}/series/${slugSegment}/${slug}`;
        const id = getUniqueId(fullUrl);
        const name = chapterTitle ? `الفصل ${num} - ${chapterTitle}` : `الفصل ${num}`;
        const isLocked =
          chapterTitle &&
          (chapterTitle.includes('مدفوع') ||
            chapterTitle.includes('VIP') ||
            chapterTitle.includes('vip') ||
            chapterTitle.includes('بريميوم'));
        if (!allChapters.some(c => c.id === id)) {
          allChapters.push({ id, name, url: fullUrl, isLocked: !!isLocked });
        }
      }
    }

    if (allChapters.length === 0) {
      $first(`a[href*="/series/${slugSegment}/"]`).each((_, el) => {
        const href = $first(el).attr('href');
        const text = $first(el).text().trim();
        if (href && (href.toLowerCase().includes('chapter') || text.includes('الفصل'))) {
          const fullUrl = href.startsWith('http') ? href : `${BASE_URL}${href}`;
          const hrefNumMatch = href.match(/chapter[-_/]([\d.]+)/i);
          const cleanSpanText = $first(el).find('span').first().text().trim();
          const rawName =
            cleanSpanText ||
            (hrefNumMatch ? `الفصل ${hrefNumMatch[1]}` : text.replace(/ابدأ القراءة/g, '').replace(/\s+/g, ' ').trim()) ||
            'فصل';
          const id = getUniqueId(fullUrl);

          if (!allChapters.some(c => c.id === id)) {
            allChapters.push({ id, name: rawName, url: fullUrl, isLocked: false });
          }
        }
      });
    }

    const extractChNum = (c: Chapter): number => {
      if (typeof c.chapterNumber === 'number' && Number.isFinite(c.chapterNumber)) {
        return c.chapterNumber;
      }
      const m = c.name.match(/(?:الفصل|chapter|ch)\s*([\d.]+)/i) || c.url.match(/chapter[-_/]?([\d.]+)/i);
      return m ? parseFloat(m[1]) || 0 : 0;
    };
    allChapters.sort((a, b) => extractChNum(a) - extractChNum(b));

    return {
      id: getUniqueId(mangaUrl),
      title,
      description,
      cover,
      author,
      artist,
      releaseYear,
      status,
      categories,
      url: mangaUrl,
      chapters: allChapters,
      sourceId: 'azorafly',
    };
  },

  async parseMangaChapters(mangaUrl: string, page: number): Promise<Chapter[]> {
    const slugSegment = decodeURIComponent(mangaUrl.split('?')[0].replace(/\/$/, '').split('/').pop() || '');
    const pageUrl = page === 1 ? mangaUrl : `${mangaUrl}?page=${page}`;
    const pRes = await proxiedFetch(pageUrl);
    const html = await pRes.text();
    const $ = cheerio.load(html);

    const pageChapters: Chapter[] = [];
    const escapedSlug = slugSegment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const postIdMatch =
      html.match(new RegExp(`post:\\$R\\[\\d+\\]=\\{id:(\\d+),slug:"${escapedSlug}"`)) ||
      html.match(/&quot;postId&quot;:\[0,(\d+)\]/);

    if (postIdMatch) {
      const postId = postIdMatch[1];
      try {
        const take = 500;
        const skip = Math.max(0, (page - 1) * take);
        const apiRes = await proxiedFetch(`https://api.azorafly.com/api/chapters?postId=${postId}&skip=${skip}&take=${take}&order=asc`);
        const apiData = await apiRes.json();
        const rawChapters = apiData?.post?.chapters || apiData?.chapters || apiData?.data;
        if (rawChapters && Array.isArray(rawChapters)) {
          for (const ch of rawChapters) {
            const num = ch.number;
            const slug = ch.slug;
            const chapterTitle = ch.title ? String(ch.title).trim() : '';
            const fullUrl = `${BASE_URL}/series/${slugSegment}/${slug}`;
            const id = getUniqueId(fullUrl);
            const name = chapterTitle ? `الفصل ${num} - ${chapterTitle}` : `الفصل ${num}`;
            if (!pageChapters.some(c => c.id === id)) {
              pageChapters.push({ id, name, url: fullUrl });
            }
          }
        }
      } catch (err) {
        console.error('Failed to fetch Azorafly chapters from API in parseMangaChapters', err);
      }
    }

    if (pageChapters.length === 0) {
      $(`a[href*="/series/${slugSegment}/"]`).each((_, el) => {
        const href = $(el).attr('href');
        if (href && href.includes('/chapter-')) {
          const fullUrl = href.startsWith('http') ? href : `${BASE_URL}${href}`;
          const nameText = $(el).text().replace(/\s+/g, ' ').trim();
          const match = nameText.match(/الفصل\s*[\d.]+/);
          const name = match ? match[0] : nameText || 'فصل';
          const id = getUniqueId(fullUrl);
          if (!pageChapters.some(c => c.id === id)) {
            pageChapters.push({ id, name, url: fullUrl });
          }
        }
      });
    }
    return pageChapters;
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const response = await proxiedFetch(chapterUrl);
    const html = await response.text();
    const $ = cheerio.load(html);
    const pagesSet = new Set<string>();

    $('img[data-reader-page-image], .comic-images-wrapper img, .reader-mode-strip img, article img').each((_, img) => {
      const rawImgUrl = $(img).attr('src') || $(img).attr('data-src') || $(img).attr('data-reader-page-image') || '';
      const cleanImgUrl = normalizeUrl(rawImgUrl, this.baseUrl);
      if (cleanImgUrl && cleanImgUrl.startsWith('http') && !cleanImgUrl.includes('logo') && !cleanImgUrl.includes('avatar') && !cleanImgUrl.includes('emote')) {
        pagesSet.add(cleanImgUrl);
      }
    });

    const regex = /https:\/\/storage\.azorafly\.com\/upload\/series\/[^\s"']+/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
      const url = match[0].replace(/[\\'">\)]+$/, '');
      if (url.includes('/page-') || url.includes('.jpg') || url.includes('.png') || url.includes('.webp')) {
        pagesSet.add(url);
      }
    }

    const regexAlt = /https:\/\/storage\.azorafly\.com\/[0-9]{4}\/[^\s"']+/gi;
    while ((match = regexAlt.exec(html)) !== null) {
      const url = match[0].replace(/[\\'">\)]+$/, '');
      if (url.includes('.webp') || url.includes('.jpg')) {
        pagesSet.add(url);
      }
    }

    return Array.from(pagesSet).map(url => ({ url }));
  },
};
