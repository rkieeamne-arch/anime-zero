import { Manga, Chapter, ChapterPage, SourceHandler } from './types';
import { proxiedFetch } from './fetch';

/**
 * Removes anti-scraping / font obfuscation markers used by NightNovel (wrapped between \uE000 and \uE001)
 */
export function cleanNightNovelContent(text: string): string {
  const obfuscationPattern = /\uE000[\s\S]*?\uE001/g;
  return String(text || '')
    .replace(obfuscationPattern, '')
    .replace(/\uE000|\uE001/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function resolveCoverUrl(novel: any): string {
  const rawCover = novel.coverPath || novel.cover_path || novel.image || novel.coverImage || novel.cover || '';
  if (!rawCover) return '';
  if (rawCover.startsWith('http://') || rawCover.startsWith('https://')) {
    return rawCover;
  }
  if (rawCover.startsWith('/')) {
    return `https://nightnovelapp.tech${rawCover}`;
  }
  return `https://nightnovelapp.tech/api/uploads/${rawCover}`;
}

export const nightNovelSourceHandler: SourceHandler = {
  id: 'nightnovel',
  name: 'روايات الليل (Night Novel)',
  lang: 'ar',
  baseUrl: 'https://nightnovelapp.tech',

  parsePopularList: async (page: number = 1, query?: string): Promise<Manga[]> => {
    const cleanQuery = query?.trim();

    if (cleanQuery && cleanQuery.length > 0) {
      const searchUrl = `https://nightnovelapp.tech/api/search?q=${encodeURIComponent(cleanQuery)}&type=all&lang=all`;
      const res = await proxiedFetch(searchUrl, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      const text = await res.text();
      let data: any = {};
      try { data = JSON.parse(text); } catch (e) {
        if (text.includes('<html') || text.includes('Cloudflare')) throw new Error('الموقع محمي بواسطة جدار حماية (Cloudflare).');
        throw new Error('الاستجابة من الخادم غير صالحة.');
      }
      const list = data.data?.novels || data.novels || [];
      return list.map((n: any) => {
        const slug = n.slug || String(n.id);
        return {
          id: slug,
          title: n.title || 'بدون عنوان',
          cover: resolveCoverUrl(n),
          url: `https://nightnovelapp.tech/api/novels/${slug}/details`,
          description: n.description || '',
          sourceId: 'nightnovel',
          totalChapters: n.chapters || n.totalChapters || 0,
        };
      });
    }

    // Default list: merge featured, recent, top and recommended lists
    const endpoints = [
      'https://nightnovelapp.tech/api/novels/recent',
      'https://nightnovelapp.tech/api/novels/top?limit=10',
      'https://nightnovelapp.tech/api/novels/recommended',
      'https://nightnovelapp.tech/api/novels/random'
    ];

    const map = new Map<string, any>();
    for (const ep of endpoints) {
      try {
        const res = await proxiedFetch(ep, {
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          }
        });
        const text = await res.text();
        let data: any = {};
        try { data = JSON.parse(text); } catch (e) { continue; }
        const list = data.novels || data.data?.novels || [];
        for (const item of list) {
          if (item && (item.slug || item.id)) {
            const key = String(item.slug || item.id);
            if (!map.has(key)) {
              map.set(key, item);
            }
          }
        }
      } catch (err) {
        console.warn(`[NightNovel] Failed fetching ${ep}:`, err);
      }
    }

    return Array.from(map.values()).map((n: any) => {
      const slug = n.slug || String(n.id);
      return {
        id: slug,
        title: n.title || 'بدون عنوان',
        cover: resolveCoverUrl(n),
        url: `https://nightnovelapp.tech/api/novels/${slug}/details`,
        description: n.description || '',
        sourceId: 'nightnovel',
        totalChapters: n.totalChapters || n.chapters || 0,
      };
    });
  },

  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    let targetUrl = mangaUrl;
    if (!targetUrl.startsWith('http')) {
      targetUrl = `https://nightnovelapp.tech/api/novels/${encodeURIComponent(mangaUrl)}/details`;
    } else if (!targetUrl.includes('/api/novels/')) {
      const match = targetUrl.match(/\/novels\/([^\/\?]+)/);
      if (match) {
        targetUrl = `https://nightnovelapp.tech/api/novels/${match[1]}/details`;
      }
    }

    const res = await proxiedFetch(targetUrl, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    const text = await res.text();
    let data: any = {};
    try {
      data = JSON.parse(text);
    } catch (e) {
      if (text.includes('<html') || text.includes('Cloudflare')) throw new Error('الموقع محمي بواسطة جدار حماية (Cloudflare). حاول مجدداً.');
      throw new Error('الاستجابة من الخادم غير صالحة.');
    }

    const novel = data.data?.novel || data.novel || {};
    const rawChapters = data.data?.chapters || data.chapters || [];

    const novelId = novel.id || '';
    const chapters: Chapter[] = rawChapters.map((ch: any) => ({
      id: String(ch.id || ch.number),
      name: ch.title || `الفصل ${ch.number}`,
      url: `https://nightnovelapp.tech/api/novels/${novelId}/chapters/${ch.number}`,
      isLocked: Boolean(ch.requiresLogin)
    }));

    return {
      id: String(novel.slug || novel.id),
      title: novel.title || 'بدون عنوان',
      cover: resolveCoverUrl(novel),
      url: targetUrl,
      description: novel.description || '',
      sourceId: 'nightnovel',
      totalChapters: chapters.length,
      chapters,
    };
  },

  parseChapterPages: async (chapterUrl: string): Promise<ChapterPage[]> => {
    let res;
    try {
      res = await proxiedFetch(chapterUrl, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
    } catch (err: any) {
      if (err.message?.includes('403') || err.message?.includes('Proxy request failed') || err.message?.includes('Access denied')) {
        throw new Error('يتطلب هذا الفصل تسجيل الدخول. افتح موقع Night Novel في متصفحك، سجل دخولك، وانسخ الكوكيز وضعها في إعدادات التطبيق (أيقونة الدرع أعلى الشاشة) لتخطي الحظر.');
      }
      throw err;
    }

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      if (text.includes('<html') || text.includes('Cloudflare')) {
        throw new Error('الموقع محمي بواسطة Cloudflare. استخدم إعدادات تخطي الحظر (الدرع أعلى الشاشة).');
      }
      throw new Error('الاستجابة من الخادم غير صالحة. يرجى المحاولة لاحقاً.');
    }

    const rawContent = json.data?.chapter?.content || '';
    if (!rawContent) {
      if (json.data?.chapter?.requiresLogin || json.message?.includes('denied') || json.message?.includes('login')) {
        throw new Error('يتطلب هذا الفصل تسجيل الدخول. افتح موقع Night Novel في متصفحك، سجل دخولك، وانسخ الكوكيز وضعها في إعدادات التطبيق (أيقونة الدرع أعلى الشاشة).');
      }
      throw new Error('لم يتم العثور على محتوى نصي داخل هذا الفصل.');
    }

    const cleaned = cleanNightNovelContent(rawContent);
    const paragraphs = cleaned
      .split(/\n+/)
      .map(p => p.trim())
      .filter(p => p.length > 0 && !p.startsWith('الفصل السابق') && !p.startsWith('الفصل التالي'));

    if (paragraphs.length === 0) {
      throw new Error('لم يتم العثور على فقرات نصية في هذا الفصل.');
    }

    return paragraphs.map((text, idx) => ({
      pageNumber: idx + 1,
      url: text
    }));
  }
};
