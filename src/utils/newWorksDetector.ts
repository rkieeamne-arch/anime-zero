import { Anime, Manhua } from '../types';
import { formatRelativeArabicTime, HomeLiveFeedResult, HomeReleaseItem, HomeWorkItem } from './homeLiveFeed';

export interface DetectedNewWork {
  id: string;
  canonicalKey: string;
  workKey: string;
  kind: 'manhua' | 'anime';
  title: string;
  coverUrl: string;
  description: string;
  latestLabel?: string;
  detectedAt: number;
  upstreamCreatedAt?: number;
  manhua?: Manhua;
  anime?: Anime;
}

interface KnownWorksSnapshot {
  initializedAt: number;
  keys: Record<string, number>;
}

const KNOWN_WORKS_STORAGE_KEY = 'az_known_works_v1';
const DETECTED_NEW_WORKS_STORAGE_KEY = 'az_detected_new_works_v1';
const NEW_WORKS_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const INITIAL_RECENT_WINDOW_MS = 72 * 60 * 60 * 1000; // 72 hours
const LIVE_UPSTREAM_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days guard against old items resurfacing
const MAX_KNOWN_KEYS = 1200;
const MAX_DETECTED_ITEMS = 40;

export const NEW_WORKS_DETECTED_EVENT = 'az:new-works-detected';

function normalizeWorkTitleForKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function getCanonicalWorkKey(
  item: Pick<HomeWorkItem, 'kind' | 'title' | 'key'>
): string {
  const norm = normalizeWorkTitleForKey(item.title);
  return `${item.kind}:${norm || item.key}`;
}

function readKnownSnapshot(): KnownWorksSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KNOWN_WORKS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.initializedAt === 'number' && parsed.keys && typeof parsed.keys === 'object') {
      return parsed as KnownWorksSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}

function writeKnownSnapshot(snapshot: KnownWorksSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(snapshot.keys);
    if (entries.length > MAX_KNOWN_KEYS) {
      entries.sort((a, b) => b[1] - a[1]);
      snapshot.keys = Object.fromEntries(entries.slice(0, MAX_KNOWN_KEYS));
    }
    localStorage.setItem(KNOWN_WORKS_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

function compactDetectedWork(work: DetectedNewWork): DetectedNewWork {
  return {
    id: work.id,
    canonicalKey: work.canonicalKey,
    workKey: work.workKey,
    kind: work.kind,
    title: work.title,
    coverUrl: work.coverUrl,
    description: work.description.slice(0, 320),
    latestLabel: work.latestLabel,
    detectedAt: work.detectedAt,
    upstreamCreatedAt: work.upstreamCreatedAt,
    manhua: work.manhua
      ? {
          id: work.manhua.id,
          title: work.manhua.title,
          description: (work.manhua.description || '').slice(0, 320),
          coverUrl: work.manhua.coverUrl,
          author: work.manhua.author,
          artist: work.manhua.artist,
          categories: work.manhua.categories?.slice(0, 6) || [],
          chapters: [],
          latestChapter: work.manhua.latestChapter,
          sourceUrl: work.manhua.sourceUrl,
          sourceId: work.manhua.sourceId,
          type: work.manhua.type,
          isLocked: work.manhua.isLocked,
        }
      : undefined,
    anime: work.anime
      ? {
          id: work.anime.id,
          title: work.anime.title,
          coverUrl: work.anime.coverUrl,
          rawCoverUrl: work.anime.rawCoverUrl,
          description: (work.anime.description || '').slice(0, 320),
          status: work.anime.status,
          categories: work.anime.categories?.slice(0, 4) || [],
          animeType: work.anime.animeType,
          episodes: [],
          latestEpisode: work.anime.latestEpisode,
          sourceUrl: work.anime.sourceUrl,
          sourceId: work.anime.sourceId,
        }
      : undefined,
  };
}

export function getDetectedNewWorks(): DetectedNewWork[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DETECTED_NEW_WORKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return (parsed as DetectedNewWork[])
      .filter((w) => w && w.id && w.title && now - (w.detectedAt || 0) <= NEW_WORKS_RETENTION_MS)
      .sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0));
  } catch {
    return [];
  }
}

function saveDetectedNewWorks(list: DetectedNewWork[]): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const cleaned = list
      .filter((w) => now - (w.detectedAt || 0) <= NEW_WORKS_RETENTION_MS)
      .sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0))
      .slice(0, MAX_DETECTED_ITEMS)
      .map(compactDetectedWork);
    localStorage.setItem(DETECTED_NEW_WORKS_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota errors
  }
}

function releaseToWorkItem(rel: HomeReleaseItem): HomeWorkItem | null {
  if (!rel.title || rel.isLocked) return null;
  if (rel.kind === 'manhua' && rel.manhua) {
    return {
      key: rel.workKey,
      kind: 'manhua',
      title: rel.title,
      coverUrl: rel.coverUrl,
      description: rel.manhua.description || '',
      latestLabel: rel.releaseLabel,
      isLocked: rel.isLocked,
      timestampMs: rel.timestampMs,
      manhua: rel.manhua,
    };
  }
  if (rel.kind === 'anime' && rel.anime) {
    return {
      key: rel.workKey,
      kind: 'anime',
      title: rel.title,
      coverUrl: rel.coverUrl,
      description: rel.anime.description || '',
      latestLabel: rel.anime.animeType || rel.releaseLabel,
      timestampMs: rel.timestampMs,
      anime: rel.anime,
    };
  }
  return null;
}

export function syncNewWorksFromFeed(feed: HomeLiveFeedResult): {
  allDetected: DetectedNewWork[];
  newlyAdded: DetectedNewWork[];
} {
  if (typeof window === 'undefined') {
    return { allDetected: [], newlyAdded: [] };
  }

  const now = Date.now();
  const existingSnapshot = readKnownSnapshot();
  const isFirstInit = !existingSnapshot;
  const snapshot: KnownWorksSnapshot = existingSnapshot || {
    initializedAt: now,
    keys: {},
  };

  const currentDetected = getDetectedNewWorks();
  const detectedByKey = new Map<string, DetectedNewWork>(
    currentDetected.map((d) => [d.canonicalKey, d])
  );
  const newlyAdded: DetectedNewWork[] = [];

  // Combine latestWorks + top 12 releases (to catch new series dropping straight with Ep/Ch 1)
  const candidates: { item: HomeWorkItem; fromLatestWorks: boolean; animeRank: number }[] = [];
  const seenCandidateKeys = new Set<string>();
  let animeCounter = 0;

  for (const w of feed.latestWorks) {
    if (!w.title || w.isLocked) continue;
    const ck = getCanonicalWorkKey(w);
    if (seenCandidateKeys.has(ck)) continue;
    seenCandidateKeys.add(ck);
    const rank = w.kind === 'anime' ? animeCounter++ : -1;
    candidates.push({ item: w, fromLatestWorks: true, animeRank: rank });
  }

  for (const rel of feed.latestReleases.slice(0, 16)) {
    const w = releaseToWorkItem(rel);
    if (!w) continue;
    const ck = getCanonicalWorkKey(w);
    if (seenCandidateKeys.has(ck)) continue;
    seenCandidateKeys.add(ck);
    const rank = w.kind === 'anime' ? animeCounter++ : -1;
    candidates.push({ item: w, fromLatestWorks: false, animeRank: rank });
  }

  for (const { item, fromLatestWorks, animeRank } of candidates) {
    const ck = getCanonicalWorkKey(item);
    const alreadyKnown = snapshot.keys[ck] !== undefined;

    if (!alreadyKnown) {
      snapshot.keys[ck] = now;

      if (isFirstInit) {
        // On very first load: flag genuinely recent works (<= 72h) + top 3 newest anime series
        const isRecentUpstream =
          typeof item.timestampMs === 'number' &&
          now - item.timestampMs <= INITIAL_RECENT_WINDOW_MS;
        const isTopFreshAnime =
          fromLatestWorks && item.kind === 'anime' && animeRank >= 0 && animeRank < 3;

        if ((isRecentUpstream || isTopFreshAnime) && !detectedByKey.has(ck)) {
          const detectedAt =
            typeof item.timestampMs === 'number' && item.timestampMs <= now
              ? item.timestampMs
              : now - Math.max(0, animeRank) * 60_000;
          const record: DetectedNewWork = {
            id: `newwork:${ck}`,
            canonicalKey: ck,
            workKey: item.key,
            kind: item.kind,
            title: item.title,
            coverUrl: item.coverUrl,
            description: item.description,
            latestLabel: item.latestLabel,
            detectedAt,
            upstreamCreatedAt: item.timestampMs,
            manhua: item.manhua,
            anime: item.anime,
          };
          detectedByKey.set(ck, record);
        }
      } else {
        // Subsequent poll / visit: detect newly released works immediately!
        // Guard against old catalog items if a source temporarily failed on an earlier fetch
        const hasOldUpstreamTimestamp =
          typeof item.timestampMs === 'number' &&
          now - item.timestampMs > LIVE_UPSTREAM_MAX_AGE_MS;
        const isDeepAnimeRank =
          item.kind === 'anime' && animeRank >= 12;

        if (!hasOldUpstreamTimestamp && !isDeepAnimeRank) {
          const record: DetectedNewWork = {
            id: `newwork:${ck}`,
            canonicalKey: ck,
            workKey: item.key,
            kind: item.kind,
            title: item.title,
            coverUrl: item.coverUrl,
            description: item.description,
            latestLabel: item.latestLabel,
            detectedAt: now,
            upstreamCreatedAt: item.timestampMs,
            manhua: item.manhua,
            anime: item.anime,
          };
          detectedByKey.set(ck, record);
          newlyAdded.push(record);
        }
      }
    } else if (detectedByKey.has(ck)) {
      // Refresh metadata / latestLabel if work is already in recent detected list
      const existing = detectedByKey.get(ck)!;
      detectedByKey.set(ck, {
        ...existing,
        coverUrl: item.coverUrl || existing.coverUrl,
        description: item.description || existing.description,
        latestLabel: item.latestLabel || existing.latestLabel,
        manhua: item.manhua || existing.manhua,
        anime: item.anime || existing.anime,
      });
    }
  }

  writeKnownSnapshot(snapshot);
  const allDetected = Array.from(detectedByKey.values()).sort(
    (a, b) => (b.detectedAt || 0) - (a.detectedAt || 0)
  );
  saveDetectedNewWorks(allDetected);

  if (newlyAdded.length > 0) {
    try {
      window.dispatchEvent(
        new CustomEvent(NEW_WORKS_DETECTED_EVENT, {
          detail: { added: newlyAdded },
        })
      );
    } catch {
      // Ignore event dispatch failure
    }
  }

  return { allDetected, newlyAdded };
}

export function isWorkNewlyDetected(
  item: Pick<HomeWorkItem, 'kind' | 'title' | 'key' | 'timestampMs'>,
  detectedMap?: Map<string, DetectedNewWork>
): boolean {
  const now = Date.now();
  if (typeof item.timestampMs === 'number' && now - item.timestampMs <= INITIAL_RECENT_WINDOW_MS) {
    return true;
  }
  const ck = getCanonicalWorkKey(item);
  if (detectedMap) {
    const hit = detectedMap.get(ck);
    return Boolean(hit && now - hit.detectedAt <= INITIAL_RECENT_WINDOW_MS);
  }
  const list = getDetectedNewWorks();
  return list.some((d) => d.canonicalKey === ck && now - d.detectedAt <= INITIAL_RECENT_WINDOW_MS);
}

export function formatDetectedWorkTime(work: DetectedNewWork): string {
  return formatRelativeArabicTime(work.detectedAt) || 'جديد';
}
