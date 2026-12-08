import { load } from "cheerio";
import { proxiedFetch } from "./fetch";
import { Chapter, ChapterPage, Manga, SourceHandler } from "./types";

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
    try {
      const cleanQuery = query?.trim();
      let targetUrl = `https://novellunar.com/library?page=${page}`;
      if (cleanQuery) {
        targetUrl = `https://novellunar.com/library?keyword=${encodeURIComponent(cleanQuery)}`;
      }

      const html = await fetchHtml(targetUrl);
      console.log("[NovelLunar] html length:", html?.length);
      const $ = load(html);

      let rscText = "";
      $("script").each((_, el) => {
        const text = $(el).html() || "";
        if (text.includes("self.__next_f.push")) {
          rscText += text + "\n";
        }
      });

      console.log("[NovelLunar] rscText length:", rscText?.length);
      const clean = rscText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      const novelMap = new Map<string, Manga>();

      // 1. Regex match "slug":"..." ... "title":"..."
      const regex1 = /"slug":"([^"]+)".*?"title":"([^"]+)"/g;
      let match;
      while ((match = regex1.exec(clean)) !== null) {
        const slug = match[1];
        let title = match[2];
        
        if (title === 'ongoing' || title === 'completed' || title === 'active' || title === 'novel' || title === 'series') {
          continue;
        }

        if (slug && title && slug !== 'novel' && slug !== 'series' && !novelMap.has(slug)) {
          const imgMatch = clean.match(new RegExp(`https?:\\\/\\\/[^"\\s]+\\\/${slug}\\.(?:webp|jpg|jpeg|png)`, 'i')) ||
                           clean.match(new RegExp(`https?:\\\/\\\/[^"\\s]+novels\\\/[^"\\s]+\\.(?:webp|jpg|jpeg|png)`, 'i'));
          const coverUrl = imgMatch ? imgMatch[0] : `https://img.novellunar.com/${slug}.webp`;

          novelMap.set(slug, {
            id: `scr-novellunar-${slug}`,
            sourceId: "novellunar",
            title,
            cover: coverUrl,
            url: `https://novellunar.com/novel/${slug}`,
          });
        }
      }

      // 2. Fallback regex for novel slugs in RSC
      if (novelMap.size === 0) {
        const slugRegex = /\/novel\/([a-zA-Z0-9_-]+)/g;
        while ((match = slugRegex.exec(clean)) !== null) {
          const slug = match[1];
          if (slug && slug !== 'novel' && slug !== 'series' && !novelMap.has(slug)) {
            const formattedTitle = slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
            novelMap.set(slug, {
              id: `scr-novellunar-${slug}`,
              sourceId: "novellunar",
              title: formattedTitle,
              cover: `https://img.novellunar.com/${slug}.webp`,
              url: `https://novellunar.com/novel/${slug}`,
            });
          }
        }
      }

      // 3. Fallback to cheerio DOM elements
      if (novelMap.size === 0) {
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
      if (cleanQuery) {
        const qLower = cleanQuery.toLowerCase();
        const filtered = results.filter(n => n.title.toLowerCase().includes(qLower) || n.url.toLowerCase().includes(qLower));
        if (filtered.length > 0) {
          results = filtered;
        }
      }

      return results;
    } catch (err) {
      console.error("[NovelLunar Error] Error fetching NovelLunar list:", err);
      return [];
    }
  },
  parseMangaDetails: async (mangaUrl: string): Promise<Manga> => {
    try {
      const html = await fetchHtml(mangaUrl);
      const $ = load(html);
      
      let title = $('h1').first().text().trim() || $('meta[property="og:title"]').attr("content") || "";
      title = title.replace(/\s*Novel$/i, "").replace(/^Novellunar/i, "").trim() || title;

      let cover = $('meta[property="og:image"]').attr("content") || $('.thumb img, .cover img, img[alt*="Cover"]').first().attr("src") || "";
      if (cover && cover.startsWith("/")) cover = `https://novellunar.com${cover}`;

      let description = $('meta[property="og:description"]').attr("content") || $('meta[name="description"]').attr("content") || $('.description, .summary, .entry-content').first().text().trim() || "";
      description = description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

      const slug = mangaUrl.split("/").filter(Boolean).pop() || "novel";

      let rscText = "";
      $("script").each((_, el) => {
        const text = $(el).html() || "";
        if (text.includes("self.__next_f.push")) {
          rscText += text + "\n";
        }
      });
      const clean = rscText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

      const chapters: Chapter[] = [];

      // Look for chapters in RSC payload
      const chRegex = new RegExp(`\\\/novel\\\/${slug}\\\/chapter-([0-9.]+)`, 'gi');
      let chMatch;
      while ((chMatch = chRegex.exec(clean)) !== null) {
        const chNum = chMatch[1];
        const chUrl = `https://novellunar.com/novel/${slug}/chapter-${chNum}`;
        if (!chapters.some(c => c.url === chUrl)) {
          chapters.push({
            id: `scr-novellunar-ch-${slug}-${chNum}`,
            name: `Chapter ${chNum}`,
            url: chUrl,
          });
        }
      }

      // Also search DOM for links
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

      // Fallback synthetic chapter list if 0 or 1 chapters
      if (chapters.length <= 1) {
        let totalCh = 100;
        const countMatch = clean.match(/"totalChapters":\s*(\d+)/) || clean.match(/"chapterCount":\s*(\d+)/);
        if (countMatch) {
          totalCh = parseInt(countMatch[1], 10) || 100;
        }

        const basePath = mangaUrl.replace(/\/+$/, "");
        for (let i = 1; i <= Math.min(totalCh, 300); i++) {
          const chUrl = `${basePath}/chapter-${i}`;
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
        cover: cover || `https://img.novellunar.com/${slug}.webp`,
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
      const paragraphs: string[] = [];

      $('header, footer, nav, script, style, .navbar, .footer').remove();

      let rscText = "";
      $("script").each((_, el) => {
        const text = $(el).html() || "";
        if (text.includes("self.__next_f.push")) {
          rscText += text + "\n";
        }
      });
      const clean = rscText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

      // Paragraphs in Cheerio DOM
      $('p, .chapter-content p, .reading-content p, article p, div[class*="content"] p').each((_, el) => {
        const t = $(el).text().trim();
        if (t && t.length > 2 && !t.includes("Novellunar") && !t.includes(" جميع الحقوق") && !t.includes("AboutNewsroom")) {
          paragraphs.push(t);
        }
      });

      // If empty, extract paragraphs from RSC payload
      if (paragraphs.length === 0) {
        const pMatches = clean.match(/"([^"\\]{20,})"/g) || [];
        for (const p of pMatches) {
          const str = p.slice(1, -1).trim();
          if (str.length > 25 && !str.includes("static/chunks") && !str.includes("className") && !str.includes("next-size-adjust") && !str.includes("viewport") && !str.includes("Novellunar")) {
            paragraphs.push(str);
          }
        }
      }

      if (paragraphs.length === 0) {
        paragraphs.push("The chapter content could not be rendered automatically. Please view directly on NovelLunar.");
      }

      return paragraphs.map(p => ({
        url: "data:text/plain;charset=utf-8," + encodeURIComponent(p)
      }));
    } catch (err) {
      console.error("Error parsing chapter pages from NovelLunar:", err);
      throw err;
    }
  }
};
