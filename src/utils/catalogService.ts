import { Manhua } from "../types";
import { azoraflySourceHandler } from "../sources/azorafly";
import { mangatukSourceHandler } from "../sources/mangatuk";
import { rocksMangaSourceHandler } from "../sources/rocksmanga";
import { despairSourceHandler } from "../sources/despair";
import { lunarMangaSourceHandler } from "../sources/lunarmanga";
import { webtoonsSourceHandler } from "../sources/webtoons";
import { SourceHandler } from "../sources/types";

export interface CatalogSourceConfig {
  id: string;
  lang: "ar" | "en";
  handler: SourceHandler;
}

export const ALL_CATALOG_SOURCES: CatalogSourceConfig[] = [
  { id: "azorafly", lang: "ar", handler: azoraflySourceHandler },
  { id: "mangatuk", lang: "ar", handler: mangatukSourceHandler },
  { id: "rocksmanga", lang: "ar", handler: rocksMangaSourceHandler },
  { id: "despair", lang: "ar", handler: despairSourceHandler },
  { id: "lunarmanga", lang: "en", handler: lunarMangaSourceHandler },
  { id: "webtoons", lang: "en", handler: webtoonsSourceHandler },
];

export const ARABIC_CATALOG_SOURCES: CatalogSourceConfig[] =
  ALL_CATALOG_SOURCES.filter((src) => src.lang === "ar");

const SOURCE_NAME_BLACKLIST = [
  "عزورا مانجا",
  "مانجاتك",
  "روكس مانجا",
  "ديسبير مانجا",
  "ديسباير",
  "azora manga",
  "azorafly",
  "mangatuk",
  "rocks manga",
  "rocksmanga",
  "lunarx",
  "lunarx manga",
  "webtoons",
  "despair manga",
  "despair",
];

const PLACEHOLDER_REGEX =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لا يوجد|لا توجد|مجهول|قريبا|قريباً|unknown|n\/a|na|none|null|undefined|no description available\.?|لا يوجد وصف متاح\.?|لا يوجد ملخص متوفر\.?)$/i;

function cleanAuthor(raw?: string): string {
  if (!raw) return "";
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (!trimmed || PLACEHOLDER_REGEX.test(trimmed) || SOURCE_NAME_BLACKLIST.includes(trimmed.toLowerCase())) {
    return "";
  }
  return trimmed;
}

function cleanDescription(raw?: string): string {
  if (!raw) return "";
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (!trimmed || PLACEHOLDER_REGEX.test(trimmed)) return "";
  return trimmed;
}

export function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

export function toCatalogManhua(
  raw: any,
  src: CatalogSourceConfig
): Manhua | null {
  if (!raw || !raw.title || !raw.url) return null;
  const title = String(raw.title).trim();
  if (title.length < 2) return null;

  const lower = title.toLowerCase();
  if (
    /^chapter\s+\d+(\.\d+)?$/i.test(title) ||
    lower === "home" ||
    lower === "sign in" ||
    title === "بدون عنوان"
  ) {
    return null;
  }

  const releaseYear =
    typeof raw.releaseYear === "number" && raw.releaseYear >= 1950 && raw.releaseYear <= 2035
      ? raw.releaseYear
      : undefined;

  return {
    id: raw.id || `scr-${src.id}-${Math.random().toString(36).slice(2, 9)}`,
    title,
    description: cleanDescription(raw.description),
    coverUrl: raw.cover || raw.coverUrl || "",
    rating: typeof raw.rating === "number" && raw.rating > 0 ? raw.rating : undefined,
    views: typeof raw.views === "number" ? raw.views : undefined,
    status: raw.status || undefined,
    author: cleanAuthor(raw.author) || undefined,
    artist: cleanAuthor(raw.artist) || undefined,
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    releaseYear,
    chapters: [],
    latestChapter: raw.latestChapter || "",
    sourceUrl: raw.url,
    sourceId: raw.sourceId || src.id,
    type: "manhua",
    isLocked: Boolean(raw.isLocked),
    hasLockedChapters: Boolean(raw.hasLockedChapters),
  };
}

function parseChapterHintFromLabel(label?: string): number {
  if (!label) return 0;
  const nums = label.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return 0;
  let max = 0;
  for (const n of nums) {
    const val = parseFloat(n);
    if (Number.isFinite(val) && val > max && val < 10000) {
      max = val;
    }
  }
  return max;
}

const SOURCE_QUALITY_WEIGHT: Record<string, number> = {
  azorafly: 40,
  mangatuk: 30,
  despair: 25,
  lunarmanga: 20,
  webtoons: 15,
  rocksmanga: 10,
};

function scoreCatalogCandidate(item: Manhua): number {
  const chHint = parseChapterHintFromLabel(item.latestChapter);
  let score = 0;
  score += item.isLocked ? -1000 : 1000;
  if (item.coverUrl) score += 200;
  if (chHint > 0) score += 150;
  score += SOURCE_QUALITY_WEIGHT[item.sourceId || ""] || 0;
  score += Math.min(chHint, 500) * 0.1;
  return score;
}

export function mergeCatalogBuckets(buckets: Manhua[][]): Manhua[] {
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));
  const merged: Manhua[] = [];
  const indexByTitleKey = new Map<string, number>();

  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      const item = bucket[i];
      if (!item) continue;
      const titleKey = normalizeTitleKey(item.title) || item.id;
      const existingIdx = indexByTitleKey.get(titleKey);
      if (existingIdx === undefined) {
        indexByTitleKey.set(titleKey, merged.length);
        merged.push(item);
      } else if (scoreCatalogCandidate(item) > scoreCatalogCandidate(merged[existingIdx])) {
        merged[existingIdx] = item;
      }
    }
  }

  merged.sort((a, b) => {
    const coverA = a.coverUrl ? 1 : 0;
    const coverB = b.coverUrl ? 1 : 0;
    return coverB - coverA;
  });

  return merged;
}

// Session cache for full catalog across all sources (pages fetched so far)
const cachedPages = new Map<number, Manhua[]>();
let combinedAllCatalog: Manhua[] = [];

export async function loadAllCatalogPage(
  page: number = 1,
  onProgress?: (worksSoFar: Manhua[]) => void,
  forceRefresh: boolean = false
): Promise<Manhua[]> {
  if (!forceRefresh && cachedPages.has(page)) {
    const existing = cachedPages.get(page)!;
    if (existing.length > 0) {
      onProgress?.(combinedAllCatalog.length > 0 ? combinedAllCatalog : existing);
      return existing;
    }
  }

  const buckets: Manhua[][] = ALL_CATALOG_SOURCES.map(() => []);

  await Promise.allSettled(
    ALL_CATALOG_SOURCES.map(async (src, idx) => {
      try {
        const list = await src.handler.parsePopularList(page);
        const normalized = (list || [])
          .map((item) => toCatalogManhua(item, src))
          .filter((x): x is Manhua => Boolean(x));

        buckets[idx] = normalized;
        const pageMerged = mergeCatalogBuckets(buckets);
        if (pageMerged.length > 0) {
          cachedPages.set(page, pageMerged);
          const mergedAll = mergeCatalogBuckets([
            ...Array.from(cachedPages.values()),
          ]);
          combinedAllCatalog = mergedAll;
          onProgress?.(mergedAll);
        }
      } catch (err) {
        console.warn(`[Catalog] Source ${src.id} page ${page} failed:`, err);
      }
    })
  );

  const finalPage = mergeCatalogBuckets(buckets);
  cachedPages.set(page, finalPage);
  combinedAllCatalog = mergeCatalogBuckets(Array.from(cachedPages.values()));
  onProgress?.(combinedAllCatalog);
  return finalPage;
}

export function getCachedAllCatalog(): Manhua[] {
  return combinedAllCatalog;
}

// Isolated session cache for Arabic-only library (excludes foreign sources)
const cachedArabicPages = new Map<number, Manhua[]>();
let combinedArabicCatalog: Manhua[] = [];

export async function loadArabicCatalogPage(
  page: number = 1,
  onProgress?: (worksSoFar: Manhua[]) => void,
  forceRefresh: boolean = false
): Promise<Manhua[]> {
  if (!forceRefresh && cachedArabicPages.has(page)) {
    const existing = cachedArabicPages.get(page)!;
    if (existing.length > 0) {
      onProgress?.(combinedArabicCatalog.length > 0 ? combinedArabicCatalog : existing);
      return existing;
    }
  }

  const buckets: Manhua[][] = ARABIC_CATALOG_SOURCES.map(() => []);

  await Promise.allSettled(
    ARABIC_CATALOG_SOURCES.map(async (src, idx) => {
      try {
        const list = await src.handler.parsePopularList(page);
        const normalized = (list || [])
          .map((item) => toCatalogManhua(item, src))
          .filter((x): x is Manhua => Boolean(x));

        buckets[idx] = normalized;
        const pageMerged = mergeCatalogBuckets(buckets);
        if (pageMerged.length > 0) {
          cachedArabicPages.set(page, pageMerged);
          const mergedAll = mergeCatalogBuckets([
            ...Array.from(cachedArabicPages.values()),
          ]);
          combinedArabicCatalog = mergedAll;
          onProgress?.(mergedAll);
        }
      } catch (err) {
        console.warn(`[ArabicCatalog] Source ${src.id} page ${page} failed:`, err);
      }
    })
  );

  const finalPage = mergeCatalogBuckets(buckets);
  cachedArabicPages.set(page, finalPage);
  combinedArabicCatalog = mergeCatalogBuckets(Array.from(cachedArabicPages.values()));
  onProgress?.(combinedArabicCatalog);
  return finalPage;
}

export function getCachedArabicCatalog(): Manhua[] {
  return combinedArabicCatalog;
}

export async function searchAllCatalogSources(
  query: string,
  onProgress?: (resultsSoFar: Manhua[]) => void
): Promise<Manhua[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return combinedAllCatalog;
  }

  // 1. Instant local match from cached catalog
  const qNorm = normalizeTitleKey(cleanQuery);
  const localMatches = combinedAllCatalog.filter((item) => {
    const tNorm = normalizeTitleKey(item.title);
    return (
      tNorm.includes(qNorm) ||
      item.title.toLowerCase().includes(cleanQuery.toLowerCase())
    );
  });
  if (localMatches.length > 0) {
    onProgress?.(localMatches);
  }

  // 2. Parallel live search across ALL 6 sources (Arabic + Foreign)
  const buckets: Manhua[][] = [localMatches, ...ALL_CATALOG_SOURCES.map(() => [])];

  await Promise.allSettled(
    ALL_CATALOG_SOURCES.map(async (src, idx) => {
      try {
        const rawResults = await src.handler.parsePopularList(1, cleanQuery);
        const normalized = (rawResults || [])
          .map((item) => toCatalogManhua(item, src))
          .filter((x): x is Manhua => Boolean(x));

        // Ensure query-matching items are ranked highest
        const qLower = cleanQuery.toLowerCase();
        normalized.sort((a, b) => {
          const aScore =
            normalizeTitleKey(a.title).includes(qNorm) ||
            a.title.toLowerCase().includes(qLower)
              ? 1
              : 0;
          const bScore =
            normalizeTitleKey(b.title).includes(qNorm) ||
            b.title.toLowerCase().includes(qLower)
              ? 1
              : 0;
          return bScore - aScore;
        });

        buckets[idx + 1] = normalized;
        const merged = mergeCatalogBuckets(buckets);
        onProgress?.(merged);
      } catch (err) {
        console.warn(`[Search] Source ${src.id} query failed:`, err);
      }
    })
  );

  const finalMerged = mergeCatalogBuckets(buckets);
  onProgress?.(finalMerged);
  return finalMerged;
}
