import { SourceHandler, Manga, Chapter, ChapterPage } from './types';
import { proxiedFetch } from './fetch';

const BASE_URL = 'https://despair-world.com';
const SUPABASE_REST = 'https://despair-world.com/supabase-api/rest/v1';
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkwMzczMDE4LCJleHAiOjE5NDgwNTMwMTh9.xYgAlC_9SuUCdzdff6wBYGWzYFmAI9apP_mk4DCPaVI';

const META_PLACEHOLDER_RX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|مجهول|unknown|n\/a|na|none|null|undefined|despair|despair manga|ديسبير مانجا|ديسباير)$/i;

function cleanMetaValue(raw?: any): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const s = String(raw).replace(/\s+/g, ' ').trim();
  if (!s || META_PLACEHOLDER_RX.test(s)) return undefined;
  return s;
}

const ARABIC_TO_ENGLISH_TERMS: Record<string, string[]> = {
  'سولو': ['solo', 'solo leveling'],
  'ليفيلينغ': ['leveling', 'solo leveling'],
  'نانو': ['nano', 'nano machine'],
  'فريرين': ['frieren'],
  'امبراطور': ['emperor'],
  'إمبراطور': ['emperor'],
  'سياف': ['sword', 'swordmaster'],
  'سيف': ['sword'],
  'تنين': ['dragon'],
  'تناسخ': ['reincarnation', 'reborn'],
  'عائد': ['return', 'regressor'],
  'عودة': ['return', 'regressor'],
  'برج': ['tower'],
  'قارئ': ['reader', 'omniscient'],
  'لوكيسم': ['lookism'],
  'مرتزق': ['mercenary'],
  'بطل': ['hero'],
  'شريرة': ['villainess'],
  'ساحر': ['mage', 'magic'],
  'سحر': ['magic'],
  'ظل': ['shadow'],
  'صياد': ['hunter'],
};

function getSearchTerms(query: string): string[] {
  const clean = query.trim();
  if (!clean) return [];
  const terms: string[] = [clean];
  for (const [ar, ens] of Object.entries(ARABIC_TO_ENGLISH_TERMS)) {
    if (clean.includes(ar)) {
      terms.push(...ens);
    }
  }
  return Array.from(new Set(terms));
}

async function fetchSupabaseJson<T>(path: string): Promise<T> {
  const url = path.startsWith('http') ? path : `${SUPABASE_REST}${path}`;
  const res = await proxiedFetch(
    url,
    {
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${ANON_KEY}`,
        Accept: 'application/json',
      },
    },
    2
  );
  if (!res.ok) {
    throw new Error(`Despair API failed (${res.status})`);
  }
  return (await res.json()) as T;
}

function normalizeDespairCover(url?: string): string {
  if (!url) return '';
  if (url.startsWith('http://')) return url.replace('http://', 'https://');
  if (url.startsWith('/')) return `${BASE_URL}${url}`;
  return url;
}

function extractSlugFromUrl(mangaUrl: string): string {
  try {
    const clean = mangaUrl.split('?')[0].replace(/\/$/, '');
    const seg = clean.split('/').pop() || '';
    return decodeURIComponent(seg);
  } catch {
    return mangaUrl.split('/').pop() || '';
  }
}

function mapDespairStatus(raw?: string): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (s === 'completed' || s.includes('مكتمل')) return 'مكتمل';
  if (s === 'hiatus' || s === 'on_hold' || s.includes('متوقف')) return 'متوقف مؤقتاً';
  if (s === 'ongoing' || s.includes('مستمر')) return 'مستمر';
  return undefined;
}

export const despairSourceHandler: SourceHandler = {
  id: 'despair',
  name: 'Despair Manga',
  lang: 'ar',
  baseUrl: BASE_URL,

  async parsePopularList(page: number = 1, query?: string): Promise<Manga[]> {
    const limit = 24;
    const offset = Math.max(0, (page - 1) * limit);

    if (query && query.trim()) {
      const terms = getSearchTerms(query);
      const results: Manga[] = [];
      const seen = new Set<string>();

      for (const rawTerm of terms) {
        const sanitized = rawTerm.replace(/[(),*]/g, ' ').trim();
        if (!sanitized) continue;

        try {
          const orFilter = `or=(title_ar.ilike.*${encodeURIComponent(sanitized)}*,title_en.ilike.*${encodeURIComponent(sanitized)}*,slug.ilike.*${encodeURIComponent(sanitized)}*)`;
          const rows = await fetchSupabaseJson<any[]>(
            `/manga_works?select=id,title_ar,title_en,cover_url,thumbnail_url,synopsis,status,chapters_count,type,author_or_studio,slug&${orFilter}&order=updated_at.desc&limit=${limit}`
          );

          for (const row of rows || []) {
            const slug = row.slug || row.id;
            if (!slug || seen.has(slug)) continue;
            seen.add(slug);

            const title = (row.title_ar || row.title_en || slug).trim();
            const cover = normalizeDespairCover(row.cover_url || row.thumbnail_url);
            results.push({
              id: slug,
              title,
              cover,
              url: `${BASE_URL}/manga/${encodeURIComponent(slug)}`,
              description: cleanMetaValue(row.synopsis) || '',
              author: cleanMetaValue(row.author_or_studio),
              status: mapDespairStatus(row.status),
              sourceId: 'despair',
              latestChapter: row.chapters_count ? `${row.chapters_count} فصل` : '',
            });
          }

          if (results.length >= 10) break;
        } catch (err) {
          console.warn(`[Despair] Search failed for "${rawTerm}":`, err);
        }
      }

      return results;
    }

    try {
      const rows = await fetchSupabaseJson<any[]>(
        `/manga_works?select=id,title_ar,title_en,cover_url,thumbnail_url,synopsis,status,chapters_count,type,author_or_studio,slug&order=updated_at.desc&offset=${offset}&limit=${limit}`
      );

      return (rows || []).map((row) => {
        const slug = row.slug || row.id;
        return {
          id: slug,
          title: (row.title_ar || row.title_en || slug).trim(),
          cover: normalizeDespairCover(row.cover_url || row.thumbnail_url),
          url: `${BASE_URL}/manga/${encodeURIComponent(slug)}`,
          description: cleanMetaValue(row.synopsis) || '',
          author: cleanMetaValue(row.author_or_studio),
          status: mapDespairStatus(row.status),
          sourceId: 'despair',
          latestChapter: row.chapters_count ? `${row.chapters_count} فصل` : '',
        };
      });
    } catch (err) {
      console.warn('[Despair] parsePopularList failed:', err);
      return [];
    }
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    const slug = extractSlugFromUrl(mangaUrl);
    const works = await fetchSupabaseJson<any[]>(
      `/manga_works?or=(slug.eq.${encodeURIComponent(slug)},id.eq.${encodeURIComponent(slug)})&select=id,title_ar,title_en,cover_url,thumbnail_url,synopsis,status,chapters_count,type,author_or_studio,slug,genres,release_year,views_count,rating_avg&limit=1`
    );

    const work = works?.[0];
    if (!work) {
      throw new Error('تعذر العثور على هذا العمل في المصدر.');
    }

    const rawChapters: any[] = [];
    const batchSize = 1000;
    for (let offset = 0; offset < 10000; offset += batchSize) {
      const batch = await fetchSupabaseJson<any[]>(
        `/chapters?work_id=eq.${encodeURIComponent(work.id)}&select=id,chapter_number,title,is_free,price_coins&order=chapter_number.asc&offset=${offset}&limit=${batchSize}`
      );
      if (!Array.isArray(batch) || batch.length === 0) break;
      rawChapters.push(...batch);
      if (batch.length < batchSize) break;
    }

    rawChapters.sort((a, b) => (Number(a.chapter_number) || 0) - (Number(b.chapter_number) || 0));

    const workSlug = work.slug || work.id;
    const chapters: Chapter[] = rawChapters.map((ch) => {
      const numericCh = Number(ch.chapter_number);
      const chNum = Number.isFinite(numericCh) ? numericCh : 1;
      const rawTitle = ch.title ? String(ch.title).trim() : '';
      let chTitle = `الفصل ${chNum}`;
      if (rawTitle) {
        const titleNumMatch = rawTitle.match(/(?:الفصل|فصل|Chapter|Ch\.?)\s*([\d.]+)/i);
        if (titleNumMatch) {
          const parsedNum = parseFloat(titleNumMatch[1]);
          // If upstream title mistakenly put a wrong chapter number (e.g. 449 on chapter 249), fix it cleanly
          if (Math.abs(parsedNum - chNum) < 0.01) {
            chTitle = rawTitle;
          } else {
            chTitle = `الفصل ${chNum}`;
          }
        } else {
          chTitle = `الفصل ${chNum} - ${rawTitle}`;
        }
      }
      const isLocked =
        ch.is_free === false ||
        (typeof ch.price_coins === 'number' && ch.price_coins > 0);

      return {
        id: ch.id,
        name: chTitle,
        url: `${BASE_URL}/read/${encodeURIComponent(workSlug)}/${encodeURIComponent(ch.id)}`,
        chapterNumber: chNum,
        isLocked,
      };
    });

    const isEveryLocked =
      chapters.length > 0 && chapters.every((c) => Boolean(c.isLocked));

    const releaseYear =
      typeof work.release_year === 'number' && work.release_year >= 1950 && work.release_year <= 2035
        ? work.release_year
        : undefined;

    const primaryTitle = (work.title_ar || work.title_en || workSlug).trim();
    const altTitleEn = work.title_en && work.title_en.trim() !== primaryTitle ? work.title_en.trim() : undefined;

    return {
      id: workSlug,
      title: primaryTitle,
      alternativeTitles: altTitleEn,
      cover: normalizeDespairCover(work.cover_url || work.thumbnail_url),
      description: cleanMetaValue(work.synopsis) || '',
      author: cleanMetaValue(work.author_or_studio),
      status: mapDespairStatus(work.status),
      releaseYear,
      categories: Array.isArray(work.genres)
        ? work.genres.map((g: any) => cleanMetaValue(g)).filter((x): x is string => Boolean(x))
        : [],
      rating: typeof work.rating_avg === 'number' && work.rating_avg > 0 ? work.rating_avg : undefined,
      views: typeof work.views_count === 'number' ? work.views_count : undefined,
      url: `${BASE_URL}/manga/${encodeURIComponent(workSlug)}`,
      chapters,
      latestChapter: work.chapters_count ? `الفصل ${work.chapters_count}` : undefined,
      totalChapters: chapters.length,
      sourceId: 'despair',
      isLocked: isEveryLocked,
    };
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    const clean = chapterUrl.split('?')[0].replace(/\/$/, '');
    const chapterId = decodeURIComponent(clean.split('/').pop() || '');
    if (!chapterId) return [];

    const rows = await fetchSupabaseJson<any[]>(
      `/chapters?id=eq.${encodeURIComponent(chapterId)}&select=id,pages`
    );

    const pagesArr = rows?.[0]?.pages;
    if (!Array.isArray(pagesArr)) return [];

    return pagesArr
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .map((url) => ({
        url: normalizeDespairCover(url.trim()),
      }));
  },
};
