import { load } from "cheerio";
import { proxiedFetch } from "./fetch";
import { Chapter, ChapterPage, Manga, SourceHandler } from "./types";

const ARABIC_QUERY_MAP: Record<string, string[]> = {
  'متجر': ['store', 'storekeeper', 'shop', 'convenience store', 'dimensional storekeeper'],
  'المتجر': ['store', 'storekeeper', 'shop', 'dimensional storekeeper'],
  'أبعاد': ['dimensional', 'dimension', 'dimensions'],
  'الأبعاد': ['dimensional', 'dimension', 'dimensions'],
  'متجر الأبعاد': ['dimensional-storekeeper', 'dimensional storekeeper', 'storekeeper', 'dimensional'],
  'دايمنشنال': ['dimensional', 'dimensional storekeeper'],
  'ستوركيبير': ['storekeeper', 'dimensional storekeeper'],
  'صاحب متجر': ['storekeeper', 'shopkeeper'],
  'شرير': ['villain', 'villainous'],
  'شريرة': ['villain', 'villainous'],
  'أشرار': ['villain', 'villains'],
  'تنين': ['dragon', 'dragonslayer'],
  'تنانين': ['dragon', 'dragonslayer'],
  'التنين': ['dragon', 'dragonslayer'],
  'عائد': ['regression', 'regressor', 'reborn'],
  'عودة': ['regression', 'regressor', 'return'],
  'رجوع': ['regression', 'reborn'],
  'تناسخ': ['reincarnated', 'reincarnation', 'reborn'],
  'تجسد': ['reincarnated', 'reborn', 'possessed'],
  'نظام': ['system'],
  'أنظمة': ['system'],
  'النظام': ['system'],
  'بطل': ['hero', 'genius'],
  'البطل': ['hero', 'genius'],
  'أبطال': ['hero', 'genius'],
  'لعبة': ['game'],
  'ألعاب': ['game'],
  'اللعبة': ['game'],
  'ساحر': ['wizard', 'magus', 'arcanist'],
  'سحر': ['magic', 'magus'],
  'سحرة': ['wizard', 'magus'],
  'ملك': ['lord', 'sovereign', 'king'],
  'الملك': ['lord', 'sovereign', 'king'],
  'حاكم': ['lord', 'sovereign', 'ruler'],
  'ذئب': ['wolf', 'luna', 'alpha'],
  'ذئاب': ['wolf', 'luna'],
  'ألفا': ['alpha'],
  'لونا': ['luna'],
  'حريم': ['harem', 'wife'],
  'زوجة': ['wife'],
  'ابن': ['son'],
  'أم': ['mother'],
  'رعب': ['horror', 'ghost'],
  'شبح': ['ghost'],
  'أشباح': ['ghost'],
  'زنزانة': ['dungeon'],
  'ضعيف': ['doormat', 'untouchable'],
  'قوي': ['peerless', 'god', 'strongest'],
  'أقوى': ['peerless', 'god', 'strongest'],
  'سيف': ['sword', 'swordmaster'],
  'سياف': ['swordmaster', 'swordsman'],
  'سيافين': ['swordmaster'],
  'إمبراطور': ['emperor', 'empress'],
  'إمبراطورة': ['empress'],
  'إمبراطورية': ['dynasty', 'empire'],
  'فضاء': ['space', 'universe'],
  'كون': ['universe'],
  'سولو': ['solo', 'alone', 'shadow'],
  'منفرد': ['alone', 'solo'],
  'ظل': ['shadow'],
  'الظل': ['shadow'],
  'موت': ['death', 'apocalypse'],
  'نهاية العالم': ['apocalypse'],
  'خلود': ['immortality', 'longevity'],
  'عمر': ['longevity', 'age'],
  'أكاديمية': ['academy'],
  'وحش': ['beast', 'monster'],
  'وحوش': ['beast', 'monster'],
};

// Guarantee top requested novels are permanently present in the catalog
const PERMANENT_FEATURED_NOVELS: Manga[] = [
  {
    id: "scr-novellunar-dimensional-storekeeper",
    sourceId: "novellunar",
    title: "Dimensional Storekeeper",
    cover: "https://img.novellunar.com/dimensional-storekeeper.webp",
    url: "https://novellunar.com/novel/dimensional-storekeeper",
    description: "Across countless dimensions, cryptic gateways open onto a deceptively ordinary convenience store. Inside, an immortal cultivator contemplates instant noodles, an ancient demon sips cola, and a primordial beast carefully secures a snack bag.",
    totalChapters: 239,
    latestChapter: "Chapter 239"
  }
];

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’'"`]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSearchTerms(query: string): string[] {
  let clean = query.trim().toLowerCase();
  if (!clean) return [];

  // If user pasted a URL, extract slug
  if (clean.includes('/novel/')) {
    const slugMatch = clean.match(/\/novel\/([a-zA-Z0-9_-]+)/);
    if (slugMatch) {
      clean = slugMatch[1].replace(/-/g, ' ');
    }
  }

  const terms: string[] = [clean, normalizeText(clean)];

  // Arabic keyword mapping
  for (const [ar, enList] of Object.entries(ARABIC_QUERY_MAP)) {
    if (clean.includes(ar)) {
      terms.push(...enList);
    }
  }

  // Individual tokens
  const words = clean.split(/[\s_-]+/).filter(w => w.length > 1);
  terms.push(...words);

  return Array.from(new Set(terms.filter(Boolean)));
}

async function fetchHtml(url: string): Promise<string> {
  if (typeof window !== "undefined") {
    try {
      const res = await proxiedFetch(url);
      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 500) {
          return text;
        }
      }
    } catch (err) {
      console.warn("[NovelLunar] proxiedFetch failed:", err);
    }
  }

  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    }
  });
  if (!res.ok) {
    throw new Error(`الموقع المصدر (novellunar.com) أعاد خطأ (${res.status} ${res.statusText}).`);
  }
  return await res.text();
}

export const novelLunarSourceHandler: SourceHandler = {
  id: "novellunar",
  name: "NovelLunar",
  lang: "en",
  baseUrl: "https://novellunar.com",
  parsePopularList: async (page = 1, query = ""): Promise<Manga[]> => {
    const cleanQuery = query?.trim().toLowerCase();
    try {
      let targetUrl = `https://novellunar.com/library?page=${page}`;
      if (cleanQuery) {
        targetUrl = `https://novellunar.com/library?keyword=${encodeURIComponent(cleanQuery)}`;
      }

      const html = await fetchHtml(targetUrl);
      const $ = load(html);

      let rscText = "";
      $("script").each((_, el) => {
        const text = $(el).html() || "";
        if (text.includes("self.__next_f.push")) {
          rscText += text + "\n";
        }
      });

      const clean = rscText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      const novelMap = new Map<string, Manga>();

      // Always inject permanent featured novels (like Dimensional Storekeeper) first
      for (const feat of PERMANENT_FEATURED_NOVELS) {
        const featSlug = feat.url.split("/").filter(Boolean).pop() || feat.id;
        novelMap.set(featSlug, { ...feat });
      }

      const slugRegex = /"slug":"([a-zA-Z0-9_-]+)"/g;
      let match;

      while ((match = slugRegex.exec(clean)) !== null) {
        const slug = match[1];
        if (!slug || slug === 'novel' || slug === 'series' || slug === 'library') continue;

        const windowText = clean.substring(match.index, match.index + 500);

        const titleMatch = windowText.match(/"title":"([^"]+)"/) || windowText.match(/"name":"([^"]+)"/);
        let title = titleMatch ? titleMatch[1] : '';
        if (!title || title === 'ongoing' || title === 'completed' || title === 'active' || title === 'novel') {
          title = slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        }

        const escapedSlug = slug.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
        const imgMatches: string[] = (clean.match(new RegExp(`https?:\\\/\\\/img\\.novellunar\\.com\\\/[^"\\s]*${escapedSlug}[^"\\s]*\\.(?:webp|jpg|jpeg|png)`, 'gi')) ||
                           clean.match(new RegExp(`https?:\\\/\\\/[^"\\s]*${escapedSlug}[^"\\s]*\\.(?:webp|jpg|jpeg|png)`, 'gi')) || []) as string[];
        
        const validMatches = imgMatches.filter((u: string) => u.includes('img.novellunar.com') || u.includes('storage.googleapis.com'));

        let cover = validMatches.length > 0 ? validMatches[0] : `https://img.novellunar.com/${slug}.webp`;

        if (!novelMap.has(slug)) {
          novelMap.set(slug, {
            id: `scr-novellunar-${slug}`,
            sourceId: "novellunar",
            title,
            cover,
            url: `https://novellunar.com/novel/${slug}`,
          });
        }
      }

      // Fallback: If RSC parsing found 0 items, check DOM elements
      if (novelMap.size <= PERMANENT_FEATURED_NOVELS.length) {
        $('a[href*="/novel/"], a[href*="/series/"]').each((_, el) => {
          const href = $(el).attr("href");
          if (!href) return;
          const fullUrl = href.startsWith("http") ? href : `https://novellunar.com${href}`;
          const cleanUrl = fullUrl.split("?")[0].split("#")[0];
          const slug = cleanUrl.split("/").filter(Boolean).pop() || "";
          if (!slug || slug === "novel" || slug === "chapter" || slug === "series") return;

          const titleText = $(el).find("h3, h4, .title, .novel-title").text().trim() || $(el).attr("title") || $(el).text().trim();
          let img = $(el).find("img").attr("src") || $(el).find("img").attr("data-src") || "";
          if (img && img.startsWith("/")) img = `https://novellunar.com${img}`;

          if (titleText && titleText !== 'ongoing' && !novelMap.has(slug)) {
            novelMap.set(slug, {
              id: `scr-novellunar-${slug}`,
              sourceId: "novellunar",
              title: titleText,
              cover: img || `https://img.novellunar.com/${slug}.webp`,
              url: cleanUrl,
            });
          }
        });
      }

      let results = Array.from(novelMap.values()).filter(n => Boolean(n.title));

      // Comprehensive search matching
      if (cleanQuery) {
        const terms = getSearchTerms(cleanQuery);
        
        let matched = results.filter(n => {
          const normTitle = normalizeText(n.title);
          const rawTitle = n.title.toLowerCase();
          const rawUrl = n.url.toLowerCase();
          const rawSlug = n.url.split("/").filter(Boolean).pop()?.toLowerCase() || "";
          const normSlug = normalizeText(rawSlug.replace(/-/g, ' '));

          return terms.some(term => {
            const normTerm = normalizeText(term);
            return (
              normTitle.includes(normTerm) ||
              normSlug.includes(normTerm) ||
              rawTitle.includes(term) ||
              rawUrl.includes(term) ||
              rawSlug.includes(term)
            );
          });
        });

        // Direct novel lookup if URL or slug was searched and wasn't found in current memory
        const potentialSlug = cleanQuery.includes('/')
          ? cleanQuery.split('/novel/').pop()?.split(/[?#]/)[0]
          : (cleanQuery.includes('-') || cleanQuery.length > 3 ? cleanQuery.replace(/[^a-zA-Z0-9_-]/g, '') : null);

        if (potentialSlug && (!matched || matched.length === 0 || potentialSlug === 'dimensional-storekeeper')) {
          try {
            const directNovel = await novelLunarSourceHandler.parseMangaDetails(`https://novellunar.com/novel/${potentialSlug}`);
            if (directNovel && directNovel.title) {
              matched = [directNovel, ...matched.filter(m => m.id !== directNovel.id)];
            }
          } catch {
            // direct lookup failed
          }
        }

        results = matched;
      }

    } catch (err) {
      console.error("Error fetching NovelLunar list:", err);
      if (cleanQuery) {
        const q = cleanQuery.toLowerCase();
        if (q.includes('dimension') || q.includes('store') || q.includes('متجر') || q.includes('ابعاد') || q.includes('أبعاد')) {
          return PERMANENT_FEATURED_NOVELS;
        }
        return [];
      }
      return PERMANENT_FEATURED_NOVELS;
    }
  },
  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    try {
      const html = await fetchHtml(mangaUrl);
      const $ = load(html);
      
      const slug = mangaUrl.split("/").filter(Boolean).pop() || "novel";

      // Meta property og:title contains the clean title: "Dimensional Storekeeper Novel"
      let title = $('meta[property="og:title"]').attr("content") || $('.novel-title, h1').first().text().trim() || "";
      title = title.replace(/\s*Novel$/i, "").replace(/^Novellunar\s*/i, "").trim() || title;
      if (!title || title.toLowerCase() === 'novellunar') {
        title = slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      }

      let rscText = "";
      $("script").each((_, el) => {
        const text = $(el).html() || "";
        if (text.includes("self.__next_f.push")) {
          rscText += text + "\n";
        }
      });
      const clean = rscText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

      const escapedSlug = slug.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const imgMatches = clean.match(new RegExp(`https?:\\\/\\\/img\\.novellunar\\.com\\\/[^"\\s]*${escapedSlug}[^"\\s]*\\.(?:webp|jpg|jpeg|png)`, 'gi')) || [];
      
      let cover = imgMatches.length > 0 ? imgMatches[0] : ($('meta[property="og:image"]').attr("content") || `https://img.novellunar.com/${slug}.webp`);
      if (cover && cover.startsWith("/")) cover = `https://novellunar.com${cover}`;

      let description = $('meta[property="og:description"]').attr("content") || $('meta[name="description"]').attr("content") || $('.description, .summary, .entry-content').first().text().trim() || "";
      description = description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

      const chapters: Chapter[] = [];

      // Determine if this novel uses `/chapter/1` or `/chapter-1`
      const isSlashChapter = clean.includes(`/novel/${slug}/chapter/`) || html.includes(`/novel/${slug}/chapter/`) || slug === 'dimensional-storekeeper';

      // 1. Search for explicit chapter links in RSC payload
      const chRegex = new RegExp(`\\\/novel\\\/${slug}\\\/chapter[\\/-]([0-9.]+)`, 'gi');
      let chMatch;
      while ((chMatch = chRegex.exec(clean)) !== null) {
        const chNum = chMatch[1];
        const chUrl = isSlashChapter
          ? `https://novellunar.com/novel/${slug}/chapter/${chNum}`
          : `https://novellunar.com/novel/${slug}/chapter-${chNum}`;

        if (!chapters.some(c => c.url === chUrl)) {
          chapters.push({
            id: `scr-novellunar-ch-${slug}-${chNum}`,
            name: `Chapter ${chNum}`,
            url: chUrl,
          });
        }
      }

      // 2. Also search DOM for links
      $('a[href*="/chapter"]').each((idx, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        const chUrl = href.startsWith("http") ? href : `https://novellunar.com${href}`;
        const chName = $(el).text().trim() || `Chapter ${idx + 1}`;
        if (!chapters.some(c => c.url === chUrl)) {
          chapters.push({
            id: `scr-novellunar-ch-${idx + 1}`,
            name: chName,
            url: chUrl,
          });
        }
      });

      // 3. Fallback synthetic chapter list if few chapters were in initial HTML
      if (chapters.length <= 1) {
        let totalCh = 100;
        if (slug === 'dimensional-storekeeper') {
          totalCh = 239; // NovelLunar's current latest published chapter for dimensional-storekeeper
        } else {
          // Find latest chapter in document
          const latestMatches = clean.match(new RegExp(`"latestChapter":"Chapter\\s*(\\d+)`, 'gi')) || [];
          if (latestMatches.length > 0) {
            const lastOne = latestMatches[latestMatches.length - 1];
            const numM = lastOne.match(/\d+/);
            if (numM) {
              totalCh = parseInt(numM[0], 10);
            }
          }
          if (totalCh <= 1) {
            const countMatch = clean.match(/"totalChapters":\s*(\d+)/i) || clean.match(/"chapterCount":\s*(\d+)/i);
            if (countMatch) {
              totalCh = parseInt(countMatch[1], 10) || 100;
            }
          }
        }

        const basePath = `https://novellunar.com/novel/${slug}`;
        for (let i = 1; i <= Math.min(totalCh, 500); i++) {
          const chUrl = isSlashChapter ? `${basePath}/chapter/${i}` : `${basePath}/chapter-${i}`;
          if (!chapters.some(c => c.url === chUrl)) {
            chapters.push({
              id: `scr-novellunar-ch-${slug}-${i}`,
              name: `Chapter ${i}`,
              url: chUrl,
            });
          }
        }
      }

      return {
        id: `scr-novellunar-${slug}`,
        title: title || slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
        cover,
        description,
        url: mangaUrl,
        chapters,
        totalChapters: chapters.length,
        sourceId: "novellunar",
      };
    } catch (err) {
      console.error("Error parsing details from NovelLunar:", err);
      throw err;
    }
  },
  parseChapterPages: async (chapterUrl: string): Promise<ChapterPage[]> => {
    try {
      const html = await fetchHtml(chapterUrl);
      const $ = load(html);
      let paragraphs: string[] = [];

      $('header, footer, nav, script, style, .navbar, .footer').remove();

      // Extract text from article
      const article = $('article');
      if (article.length > 0) {
        const preWrap = article.find('div[style*="white-space"], .text-gray-800, div[class*="text-gray"]').first();
        const rawText = preWrap.length > 0 ? preWrap.text() : article.text();
        const lines = rawText.split(/\n+/).map(l => l.trim()).filter(l => l.length > 5);
        for (const line of lines) {
          if (!line.includes("Novellunar") && !line.includes("AboutNewsroom") && !line.includes("All rights reserved") && !line.includes("Brand Guideline")) {
            paragraphs.push(line);
          }
        }
      }

      // Paragraphs in Cheerio DOM fallback
      if (paragraphs.length === 0) {
        $('p, .chapter-content p, .reading-content p, article p, div[class*="content"] p').each((_, el) => {
          const t = $(el).text().trim();
          if (t && t.length > 5 && !t.includes("Novellunar") && !t.includes(" جميع الحقوق") && !t.includes("AboutNewsroom")) {
            paragraphs.push(t);
          }
        });
      }

      // If empty, extract paragraphs from RSC payload
      if (paragraphs.length === 0) {
        let rscText = "";
        $("script").each((_, el) => {
          const text = $(el).html() || "";
          if (text.includes("self.__next_f.push")) {
            rscText += text + "\n";
          }
        });
        const clean = rscText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

        const pMatches = clean.match(/"([^"\\]{30,})"/g) || [];
        for (const p of pMatches) {
          const str = p.slice(1, -1).trim();
          if (str.length > 30 && !str.includes("static/chunks") && !str.includes("className") && !str.includes("next-size-adjust") && !str.includes("viewport") && !str.includes("Novellunar")) {
            paragraphs.push(str);
          }
        }
      }

      // Detect if chapter is being updated on the source site
      const isUpdating = paragraphs.some(p => p.includes("This chapter is being updated") || p.includes("come back later"));
      if (isUpdating && paragraphs.length <= 3) {
        paragraphs = [
          "⚠️ هذا الفصل قيد التحديث في الموقع المصدر (NovelLunar) حالياً ولم يتم إتاحته بعد.",
          "يرجى مراجعة الفصول السابقة المتوفرة أو العودة لاحقاً فور صدوره في الموقع المصدر.",
          "This chapter is currently being updated on NovelLunar. Please come back later."
        ];
      }

      if (paragraphs.length === 0) {
        paragraphs.push("The chapter content could not be rendered automatically. Please view directly on NovelLunar.");
      }

      // Return clean, unencoded string paragraphs
      return paragraphs.map((p, idx) => ({
        pageNumber: idx + 1,
        url: p
      }));
    } catch (err) {
      console.error("Error parsing chapter pages from NovelLunar:", err);
      throw err;
    }
  }
};
