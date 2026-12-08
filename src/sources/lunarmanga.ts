import { proxiedFetch } from "./fetch";
import { Chapter, ChapterPage, Manga, SourceHandler } from "./types";
import { genericSourceHandler } from "./generic";
import { defaultScraperSources } from "../data";
import { webtoonsSourceHandler } from "./webtoons";
import { mangatukSourceHandler } from "./mangatuk";

const BASE_URL = "https://lunarx.to/manga";
const API_BASE = "https://api.lunarx.to/api/manga";

const META_PLACEHOLDER_RX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم يحدد|لا يوجد|لا توجد|مجهول|unknown|n\/a|na|none|null|undefined|no synopsis.*|lunarx.*|lunarx manga)$/i;

function cleanMetaValue(raw?: any): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const s = String(raw).replace(/\s+/g, " ").trim();
  if (!s || META_PLACEHOLDER_RX.test(s)) return undefined;
  return s;
}

function cleanLunarDescription(raw?: any): string {
  if (!raw) return "";
  const cleaned = String(raw)
    .replace(/\s*\[Written by MAL Rewrite\]\s*/gi, "")
    .replace(/\s*\(Source:\s*[^)]+\)\s*$/gi, "")
    .trim();
  if (!cleaned || META_PLACEHOLDER_RX.test(cleaned)) return "";
  return cleaned;
}

function extractSlug(urlOrSlug: string): string {
  if (!urlOrSlug) return "";
  const clean = urlOrSlug.trim();
  if (clean.includes("/manga/")) {
    const parts = clean.split("/manga/")[1].split("/").filter(Boolean);
    return parts[0] || "";
  }
  return clean.replace(/^https?:\/\/[^\/]+\//, "").split("/")[0] || clean;
}

function extractChapterInfo(url: string): { slug: string; chapter: string } {
  if (url.includes("/manga/")) {
    const parts = url.split("/manga/")[1].split("/").filter(Boolean);
    if (parts.length >= 2) {
      return { slug: parts[0], chapter: parts[1] };
    }
    if (parts.length === 1) {
      return { slug: parts[0], chapter: "1" };
    }
  }
  return { slug: extractSlug(url), chapter: "1" };
}

async function fetchLunarJson<T>(endpoint: string): Promise<T> {
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE}${endpoint}`;

  try {
    const res = await proxiedFetch(url, {
      headers: {
        Accept: "application/json",
      },
    });
    if (res.ok) {
      return (await res.json()) as T;
    }
  } catch (err) {
    console.warn(`[LunarX] proxiedFetch error for ${url}:`, err);
  }

  const directRes = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/json",
      Origin: "https://lunarx.to",
      Referer: "https://lunarx.to/",
    },
  });

  if (!directRes.ok) {
    throw new Error(`تعذر جلب البيانات من مصدر المانهو (${directRes.status} ${directRes.statusText})`);
  }

  return (await directRes.json()) as T;
}

const ARABIC_MANHWA_KEYWORDS: Record<string, string[]> = {
  'سولو': ['solo', 'solo leveling'],
  'ليفيلينغ': ['leveling', 'solo leveling'],
  'تسوية': ['leveling', 'solo leveling'],
  'نانو': ['nano', 'nano machine'],
  'ماشين': ['machine', 'nano machine'],
  'ماجيك': ['magic', 'magic emperor'],
  'امبراطور': ['emperor', 'magic emperor'],
  'إمبراطور': ['emperor', 'magic emperor'],
  'سياف': ['swordmaster', 'swordsman', 'sword'],
  'سيف': ['sword', 'swordmaster'],
  'تنين': ['dragon'],
  'تناسخ': ['reincarnation', 'reborn', 'reincarnated'],
  'عائد': ['return', 'regressor', 'regression'],
  'عودة': ['return', 'regressor', 'regression'],
  'برج': ['tower', 'tower of god'],
  'اله': ['god', 'tower of god'],
  'إله': ['god', 'tower of god'],
  'قارئ': ['reader', 'omniscient reader'],
  'لوكيسم': ['lookism'],
  'مرتزق': ['mercenary', 'mercenary enrollment'],
  'ملاكم': ['boxer', 'the boxer'],
  'نظام': ['system'],
  'بطل': ['hero', 'heroic'],
  'شرير': ['villain', 'villainess'],
  'شريرة': ['villainess'],
  'دوق': ['duke'],
  'ابنة': ['daughter'],
  'اميرة': ['princess'],
  'أميرة': ['princess'],
  'ساحر': ['mage', 'magus', 'wizard'],
  'سحر': ['magic'],
  'ظل': ['shadow'],
  'وحش': ['beast', 'monster'],
  'زنزانة': ['dungeon'],
  'لاعب': ['player'],
  'صياد': ['hunter'],
  'الصياد': ['hunter'],
  'عالم': ['world'],
  'نهاية العالم': ['apocalypse'],
};

function getSearchTerms(query: string): string[] {
  const clean = query.trim();
  if (!clean) return [];
  const terms: string[] = [clean];

  for (const [ar, ens] of Object.entries(ARABIC_MANHWA_KEYWORDS)) {
    if (clean.includes(ar)) {
      terms.push(...ens);
    }
  }
  return Array.from(new Set(terms));
}

const chapterPageCache = new Map<string, string[]>();

async function fetchWithTimeout<T>(promise: Promise<T>, ms: number = 12000): Promise<T> {
  let timer: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timeout")), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

function findBestChapter(chapters: Chapter[] = [], targetNum: string): Chapter | undefined {
  if (chapters.length === 0) return undefined;
  const numClean = targetNum.replace(/[^0-9.]/g, "") || "1";
  const regex = new RegExp(`\\b(ep|episode|chapter|ch|فصل)?\\.?\\s*${numClean}\\b`, "i");

  return (
    chapters.find(
      c =>
        regex.test(c.name) ||
        c.id.endsWith(`-${numClean}`) ||
        c.url.includes(`episode_no=${numClean}`) ||
        c.url.endsWith(`/${numClean}`)
    ) ||
    chapters.find(c => c.name.includes(numClean)) ||
    chapters[0]
  );
}

async function trySingleMirror(handler: any, query: string, targetNum: string, sourceObj?: any): Promise<string[]> {
  const results = sourceObj
    ? await genericSourceHandler.parsePopularList(1, query, sourceObj)
    : await handler.parsePopularList(1, query);

  if (!results || results.length === 0) return [];
  const best = results[0];
  const details = sourceObj
    ? await genericSourceHandler.parseMangaDetails(best.url, sourceObj)
    : await handler.parseMangaDetails(best.url);

  if (!details || !details.chapters || details.chapters.length === 0) return [];
  const matchedCh = findBestChapter(details.chapters, targetNum);

  if (!matchedCh) return [];
  const pages = sourceObj
    ? await genericSourceHandler.parseChapterPages(matchedCh.url, sourceObj)
    : await handler.parseChapterPages(matchedCh.url);

  if (pages && pages.length > 0) return pages.map((p: any) => p.url);
  return [];
}

async function resolveMultiMirrorPages(slug: string, chapter: string): Promise<string[]> {
  const primaryQuery = slug.trim().toLowerCase().replace(/-s-/g, "'s ").replace(/-/g, " ");
  const fallbackQuery = slug.trim().toLowerCase().replace(/-/g, " ");
  const targetNum = chapter.replace(/[^0-9.]/g, "") || "1";
  const despairSource = defaultScraperSources.find(s => s.id === "despair");

  const runAttempt = async (handler: any, q: string, sourceObj?: any) => {
    try {
      return await trySingleMirror(handler, q, targetNum, sourceObj);
    } catch {
      return [];
    }
  };

  const tasks = [
    fetchWithTimeout(runAttempt(webtoonsSourceHandler, primaryQuery), 12000).catch(() => []),
    fetchWithTimeout(runAttempt(mangatukSourceHandler, primaryQuery), 12000).catch(() => []),
    despairSource ? fetchWithTimeout(runAttempt(genericSourceHandler, primaryQuery, despairSource), 12000).catch(() => []) : Promise.resolve([]),
  ];

  if (primaryQuery !== fallbackQuery) {
    tasks.push(fetchWithTimeout(runAttempt(webtoonsSourceHandler, fallbackQuery), 12000).catch(() => []));
    tasks.push(fetchWithTimeout(runAttempt(mangatukSourceHandler, fallbackQuery), 12000).catch(() => []));
  }

  return new Promise<string[]>((resolve) => {
    let pending = tasks.length;
    let resolved = false;

    tasks.forEach(p => {
      p.then(pages => {
        if (pages && pages.length > 0 && !resolved) {
          resolved = true;
          resolve(pages);
        } else {
          pending--;
          if (pending === 0 && !resolved) {
            resolve([]);
          }
        }
      }).catch(() => {
        pending--;
        if (pending === 0 && !resolved) {
          resolve([]);
        }
      });
    });
  });
}

export const lunarMangaSourceHandler: SourceHandler = {
  id: "lunarmanga",
  name: "LunarX Manga (مانهو أجنبي)",
  lang: "en",
  baseUrl: BASE_URL,

  async parsePopularList(page = 1, query?: string): Promise<Manga[]> {
    if (query && query.trim()) {
      const searchTerms = getSearchTerms(query);
      const results: Manga[] = [];
      const seenSlugs = new Set<string>();

      for (const q of searchTerms) {
        try {
          let searchData: any = null;
          try {
            searchData = await fetchLunarJson<any>(`/search?query=${encodeURIComponent(q)}&page=${page}`);
          } catch {
            searchData = await fetchLunarJson<any>(`/search?q=${encodeURIComponent(q)}&page=${page}`);
          }

          const list = searchData?.manga || [];
          for (const item of list) {
            const slug = item.slug || "";
            if (slug && !seenSlugs.has(slug)) {
              seenSlugs.add(slug);
              const rawCover = item.cover_url || item.banner_url || "";
              results.push({
                id: `scr-lunarmanga-${slug}`,
                sourceId: "lunarmanga",
                title: item.title || slug,
                cover: rawCover.includes("placeholder") ? "" : rawCover,
                url: `https://lunarx.to/manga/${slug}`,
                author: cleanMetaValue(item.author),
                artist: cleanMetaValue(item.artist),
                description: cleanLunarDescription(item.description),
                latestChapter: item.latest_chapter ? `الفصل ${item.latest_chapter}` : undefined,
                totalChapters: item.total_chapters || undefined,
              });
            }
          }

          if (results.length > 0) {
            break;
          }
        } catch (err) {
          console.warn(`[LunarX] search error for query ${q}:`, err);
        }
      }
      return results;
    }

    try {
      const recentData = await fetchLunarJson<any>(`/recent?page=${page}&limit=24`);
      const ourMangas = recentData?.our_mangas || [];

      if (ourMangas.length > 0) {
        return ourMangas.map((item: any) => {
          const slug = item.slug || "";
          const latestCh = item.chapters && item.chapters.length > 0 ? item.chapters[0].chapter : undefined;
          let parsedCategories: string[] = [];
          if (item.genres) {
            try {
              const parsedGenres = typeof item.genres === "string" ? JSON.parse(item.genres) : item.genres;
              if (Array.isArray(parsedGenres)) {
                parsedCategories = parsedGenres.map(cleanMetaValue).filter((x): x is string => Boolean(x));
              }
            } catch {}
          }

          const rawCover = item.cover_url || "";
          return {
            id: `scr-lunarmanga-${slug}`,
            sourceId: "lunarmanga",
            title: item.title || slug,
            cover: rawCover.includes("placeholder") ? "" : rawCover,
            url: `https://lunarx.to/manga/${slug}`,
            description: cleanLunarDescription(item.description),
            categories: parsedCategories,
            latestChapter: latestCh ? `الفصل ${latestCh}` : undefined,
            totalChapters: item.chapters?.length || undefined,
          };
        });
      }
    } catch (err) {
      console.warn("[LunarX] recent endpoint error, falling back to new-projects:", err);
    }

    if (page > 1) return [];

    const fallbackData = await fetchLunarJson<any>(`/new-projects?days=30&limit=24`);
    const list = Array.isArray(fallbackData) ? fallbackData : fallbackData?.data || [];
    return list.map((item: any) => {
      const slug = item.slug || "";
      const rawCover = item.cover_url || item.banner_url || "";
      return {
        id: `scr-lunarmanga-${slug}`,
        sourceId: "lunarmanga",
        title: item.title || slug,
        cover: rawCover.includes("placeholder") ? "" : rawCover,
        url: `https://lunarx.to/manga/${slug}`,
        author: cleanMetaValue(item.author),
        artist: cleanMetaValue(item.artist),
        description: cleanLunarDescription(item.description),
        latestChapter: item.latest_chapter ? `الفصل ${item.latest_chapter}` : undefined,
      };
    });
  },

  async parseMangaDetails(mangaUrl: string): Promise<Manga> {
    const slug = extractSlug(mangaUrl);
    if (!slug) {
      throw new Error("تعذر تحديد معرّف العمل من الرابط.");
    }

    let title = slug.replace(/-/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
    let cover = "";
    let description = "";
    let author: string | undefined = undefined;
    let artist: string | undefined = undefined;
    let releaseYear: number | undefined = undefined;
    let status: string | undefined = undefined;
    let categories: string[] = [];

    try {
      const titleData = await fetchLunarJson<any>(`/title/${slug}`);
      const m = titleData?.manga;
      if (m) {
        if (m.title) title = m.title;
        if (m.cover_url && !String(m.cover_url).includes("placeholder")) cover = m.cover_url;
        description = cleanLunarDescription(m.description);
        author = cleanMetaValue(m.author);
        artist = cleanMetaValue(m.artist);
        if (typeof m.publication_year === "number" && m.publication_year >= 1950 && m.publication_year <= 2035) {
          releaseYear = m.publication_year;
        }
        if (m.publication_status) {
          const st = String(m.publication_status).toLowerCase();
          if (st === "completed") status = "مكتمل";
          else if (st === "hiatus" || st === "on_hold") status = "متوقف مؤقتاً";
          else if (st === "ongoing") status = "مستمر";
        }
        if (m.genres) {
          try {
            const parsedGenres = typeof m.genres === "string" ? JSON.parse(m.genres) : m.genres;
            if (Array.isArray(parsedGenres)) {
              categories = parsedGenres.map((g: any) => cleanMetaValue(g)).filter((x): x is string => Boolean(x));
            }
          } catch {}
        }
      }
    } catch (err) {
      console.warn(`[LunarX] Failed to fetch title info for ${slug}:`, err);
    }

    const detailsData = await fetchLunarJson<any>(`/${slug}`);
    const chaptersRaw: any[] = detailsData?.data || [];

    const sortedRaw = [...chaptersRaw].sort((a, b) => {
      if (a.language === "en" && b.language !== "en") return -1;
      if (b.language === "en" && a.language !== "en") return 1;
      return 0;
    });

    const seenChaps = new Set<string>();
    const chapterEntries: { ch: Chapter; num: number }[] = [];

    for (const c of sortedRaw) {
      const chNumStr = String(c.chapter ?? c.chapter_number ?? "1");
      if (!seenChaps.has(chNumStr)) {
        seenChaps.add(chNumStr);
        const chapterTitle =
          c.chapter_title && c.chapter_title !== `Chapter ${chNumStr}`
            ? `الفصل ${chNumStr}: ${c.chapter_title}`
            : `الفصل ${chNumStr}`;

        const parsedChNum = parseFloat(chNumStr) || 0;
        chapterEntries.push({
          num: parsedChNum,
          ch: {
            id: `ch-lunarmanga-${slug}-${chNumStr}`,
            name: chapterTitle,
            url: `https://lunarx.to/manga/${slug}/${chNumStr}`,
            chapterNumber: parsedChNum,
            isLocked: c.is_coming_soon || false,
          },
        });
      }
    }

    chapterEntries.sort((a, b) => a.num - b.num);
    const chapters = chapterEntries.map((e) => e.ch);

    return {
      id: `scr-lunarmanga-${slug}`,
      sourceId: "lunarmanga",
      title,
      cover,
      author,
      artist,
      releaseYear,
      status,
      categories,
      url: `https://lunarx.to/manga/${slug}`,
      description,
      chapters,
      totalChapters: chapters.length,
      latestChapter: chapters.length > 0 ? chapters[chapters.length - 1].name : undefined,
    };
  },

  async parseChapterPages(chapterUrl: string): Promise<ChapterPage[]> {
    if (chapterPageCache.has(chapterUrl)) {
      const cached = chapterPageCache.get(chapterUrl)!;
      if (cached && cached.length > 0) {
        return cached.map(url => ({ url }));
      }
    }

    const { slug, chapter } = extractChapterInfo(chapterUrl);
    if (!slug || !chapter) {
      throw new Error("تعذر تحديد رابط الفصل.");
    }

    let images: string[] = [];
    try {
      const chapterData = await fetchLunarJson<any>(`/${slug}/${chapter}`);
      images = chapterData?.data?.images || [];
    } catch (e) {
      console.warn(`[LunarX] API fetch failed for chapter ${slug}/${chapter}:`, e);
    }

    let isWorking = false;
    if (images.length > 0 && !images[0].includes("vault.lunarx.to")) {
      try {
        const imgRes = await proxiedFetch(images[0], undefined, 0);
        if (imgRes.ok) isWorking = true;
      } catch {
        isWorking = false;
      }
    }

    if (!isWorking) {
      const mirrorPages = await resolveMultiMirrorPages(slug, chapter);
      if (mirrorPages && mirrorPages.length > 0) {
        chapterPageCache.set(chapterUrl, mirrorPages);
        return mirrorPages.map(url => ({ url }));
      }
      throw new Error(`سيرفر صور هذا الفصل غير متاح حالياً لجميع فصول ${slug}.`);
    }

    chapterPageCache.set(chapterUrl, images);
    return images.map((imgUrl) => ({
      url: imgUrl,
    }));
  },
};
