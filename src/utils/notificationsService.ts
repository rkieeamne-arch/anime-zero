import {
  Anime,
  Chapter,
  Manhua,
  ReadingHistoryItem,
  ReadingListItem,
  ScraperSource,
} from '../types';
import { getProxiedUrl } from '../sources/fetch';
import { fetchAnimeDetails } from './animeScraper';
import {
  formatRelativeArabicTime,
  fetchHomeLiveFeed,
  getCachedHomeLiveFeed,
} from './homeLiveFeed';
import {
  formatDetectedWorkTime,
  getDetectedNewWorks,
  syncNewWorksFromFeed,
} from './newWorksDetector';
import { resolveSourceForManhua, scrapeMangaDetails } from './scraper';

export interface ChapterNotificationItem {
  id: string;
  manhuaId: string;
  manhuaTitle: string;
  coverUrl: string;
  chapterId: string;
  chapterTitle: string;
  chapterNumber: number;
  timeLabel: string;
  timestampMs: number;
  isUnread: boolean;
  isNewSinceLastRead: boolean;
  manhuaShell: Manhua;
  chapterObj: Chapter;
}

export interface EpisodeNotificationItem {
  id: string;
  animeUrl: string;
  animeTitle: string;
  coverUrl: string;
  episodeUrl: string;
  episodeTitle: string;
  episodeNumber: number;
  timeLabel: string;
  timestampMs: number;
  isUnread: boolean;
}

export interface NewWorkNotificationItem {
  id: string;
  canonicalKey: string;
  workKey: string;
  kind: 'manhua' | 'anime';
  title: string;
  coverUrl: string;
  description: string;
  latestLabel?: string;
  timeLabel: string;
  timestampMs: number;
  isUnread: boolean;
  manhuaShell?: Manhua;
  animeShell?: Anime;
}

export interface SiteNewsItem {
  id: string;
  title: string;
  summary: string;
  categoryLabel: string;
  dateLabel: string;
  isUnread: boolean;
}

export interface NotificationsBundle {
  newWorks: NewWorkNotificationItem[];
  chapters: ChapterNotificationItem[];
  episodes: EpisodeNotificationItem[];
  news: SiteNewsItem[];
  fetchedAt: number;
}

const READ_STORAGE_KEY = 'az_notifications_read_ids_v1';
const DISMISSED_STORAGE_KEY = 'az_notifications_dismissed_ids_v1';

const SITE_NEWS_CATALOG: Omit<SiteNewsItem, 'isUnread'>[] = [
  {
    id: 'news-notifications-hub-2026',
    title: 'إطلاق صفحة الإشعارات المخصصة لأعمال قائمتك',
    summary:
      'أصبح بإمكانك متابعة أحدث الفصول والحلقات للأعمال المحفوظة في قائمتك فقط من مكان واحد، والانتقال مباشرة للقراءة أو المشاهدة بضغطة واحدة.',
    categoryLabel: 'تحديث المنصة',
    dateLabel: 'تحديث جديد',
  },
  {
    id: 'news-cross-source-chapters-2026',
    title: 'إكمال الفصول التلقائي عبر تعدد المصادر',
    summary:
      'عند دخول أي عمل يحتوي على فصول مفقودة أو غير مكتملة، يقوم النظام تلقائياً باستكمال الفصول الناقصة من المصادر المتوفرة لتصفح متواصل.',
    categoryLabel: 'تحسين الفصول',
    dateLabel: 'تحسين مستمر',
  },
  {
    id: 'news-anime-player-menu-2026',
    title: 'تنظيم مشغل الأنمي وقائمة السيرفرات',
    summary:
      'تمت إعادة ترتيب صفحة تفاصيل الأنمي والمشغل مع تجميع سيرفرات المشاهدة في قائمة اختيار مرتبة وإتاحة التنقل السريع بين الحلقات.',
    categoryLabel: 'مشغل الأنمي',
    dateLabel: 'واجهة محدثة',
  },
  {
    id: 'news-zip-downloads-2026',
    title: 'خيارات تحميل مرنة للفصول (ZIP أو حفظ بالتطبيق)',
    summary:
      'يمكنك الآن تحميل فصل واحد أو نطاق محدد من الفصول بصيغة ZIP على جهازك مباشرة أو حفظها للقراءة بدون إنترنت داخل قسم التخزين.',
    categoryLabel: 'التحميلات',
    dateLabel: 'ميزة متاحة',
  },
];

function normalizeTitleForCompare(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function getReadNotificationIds(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveReadNotificationIds(ids: Set<string>): void {
  try {
    localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-500)));
  } catch {
    // Ignore quota errors
  }
}

export function getDismissedNotificationIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveDismissedNotificationIds(ids: Set<string>): void {
  try {
    localStorage.setItem(
      DISMISSED_STORAGE_KEY,
      JSON.stringify(Array.from(ids).slice(-800))
    );
  } catch {
    // Ignore quota errors
  }
}

export function dismissNotification(id: string): void {
  const set = getDismissedNotificationIds();
  if (!set.has(id)) {
    set.add(id);
    saveDismissedNotificationIds(set);
  }
}

export function dismissAllNotifications(ids: string[]): void {
  const set = getDismissedNotificationIds();
  let changed = false;
  for (const id of ids) {
    if (!set.has(id)) {
      set.add(id);
      changed = true;
    }
  }
  if (changed) {
    saveDismissedNotificationIds(set);
  }
}

export function markNotificationAsRead(id: string): void {
  const set = getReadNotificationIds();
  if (!set.has(id)) {
    set.add(id);
    saveReadNotificationIds(set);
  }
}

export function markAllNotificationsAsRead(ids: string[]): void {
  const set = getReadNotificationIds();
  let changed = false;
  for (const id of ids) {
    if (!set.has(id)) {
      set.add(id);
      changed = true;
    }
  }
  if (changed) {
    saveReadNotificationIds(set);
  }
}

export function buildNewWorkNotifications(
  readIds?: Set<string>,
  dismissedIds?: Set<string>
): NewWorkNotificationItem[] {
  const resolvedRead = readIds || getReadNotificationIds();
  const resolvedDismissed = dismissedIds || getDismissedNotificationIds();
  return getDetectedNewWorks()
    .filter((w) => !resolvedDismissed.has(w.id))
    .map((w) => ({
      id: w.id,
      canonicalKey: w.canonicalKey,
      workKey: w.workKey,
      kind: w.kind,
      title: w.title,
      coverUrl: getProxiedUrl(w.coverUrl) || w.coverUrl,
      description: w.description,
      latestLabel: w.latestLabel,
      timeLabel: formatDetectedWorkTime(w),
      timestampMs: w.detectedAt,
      isUnread: !resolvedRead.has(w.id),
      manhuaShell: w.manhua,
      animeShell: w.anime,
    }));
}

export interface AdminAnnouncementInput {
  id: string;
  title: string;
  body: string;
  categoryLabel: string;
  displayType: 'normal' | 'popup';
  createdAt: string;
}

export function getSiteNewsItems(
  readIds?: Set<string>,
  dismissedIds?: Set<string>,
  adminAnnouncements: AdminAnnouncementInput[] = []
): SiteNewsItem[] {
  const resolvedRead = readIds || getReadNotificationIds();
  const resolvedDismissed = dismissedIds || getDismissedNotificationIds();

  const adminNormalItems: Omit<SiteNewsItem, 'isUnread'>[] = adminAnnouncements
    .filter((a) => a.displayType === 'normal')
    .map((a) => ({
      id: `admin-news-${a.id}`,
      title: a.title,
      summary: a.body,
      categoryLabel: a.categoryLabel || 'إعلان الإدارة',
      dateLabel: new Date(a.createdAt).toLocaleDateString('ar-EG', {
        month: 'short',
        day: 'numeric',
      }),
    }));

  return [...adminNormalItems, ...SITE_NEWS_CATALOG]
    .filter((item) => !resolvedDismissed.has(item.id))
    .map((item) => ({
      ...item,
      isUnread: !resolvedRead.has(item.id),
    }));
}

export function computeTotalUnreadCount(
  bundle: NotificationsBundle | null,
  enableNewWorkNotifications = true
): number {
  if (!bundle) {
    return (
      (enableNewWorkNotifications
        ? buildNewWorkNotifications().filter((w) => w.isUnread).length
        : 0) + getSiteNewsItems().filter((n) => n.isUnread).length
    );
  }
  return (
    (enableNewWorkNotifications
      ? bundle.newWorks.filter((w) => w.isUnread).length
      : 0) +
    bundle.chapters.filter((c) => c.isUnread).length +
    bundle.episodes.filter((e) => e.isUnread).length +
    bundle.news.filter((n) => n.isUnread).length
  );
}

const LIST_PRIORITY_ORDER: Record<string, number> = {
  reading: 0,
  plan: 1,
  watched: 2,
  favorite: 3,
  dropped: 4,
};

async function runWithConcurrency<T>(
  tasks: (() => Promise<T>)[],
  concurrency: number
): Promise<T[]> {
  const results: T[] = [];
  let index = 0;

  async function worker() {
    while (index < tasks.length) {
      const current = index++;
      results[current] = await tasks[current]();
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker())
  );
  return results;
}

let sessionCache: {
  signature: string;
  bundle: NotificationsBundle;
} | null = null;

function buildListSignature(readingList: ReadingListItem[]): string {
  return readingList
    .map((i) => `${i.manhuaId}:${i.listType}:${i.workType || 'manhua'}`)
    .sort()
    .join('|');
}

export function getCachedNotificationsBundle(
  readingList: ReadingListItem[]
): NotificationsBundle | null {
  if (!sessionCache) return null;
  if (sessionCache.signature !== buildListSignature(readingList)) return null;
  const readIds = getReadNotificationIds();
  const dismissedIds = getDismissedNotificationIds();
  return {
    newWorks: buildNewWorkNotifications(readIds, dismissedIds),
    chapters: sessionCache.bundle.chapters
      .filter((c) => !dismissedIds.has(c.id))
      .map((c) => ({
        ...c,
        isUnread: !readIds.has(c.id),
      })),
    episodes: sessionCache.bundle.episodes
      .filter((e) => !dismissedIds.has(e.id))
      .map((e) => ({
        ...e,
        isUnread: !readIds.has(e.id),
      })),
    news: getSiteNewsItems(readIds, dismissedIds),
    fetchedAt: sessionCache.bundle.fetchedAt,
  };
}

export async function fetchListNotifications(options: {
  readingList: ReadingListItem[];
  history: ReadingHistoryItem[];
  sources: ScraperSource[];
  forceRefresh?: boolean;
}): Promise<NotificationsBundle> {
  const { readingList, history, sources, forceRefresh = false } = options;
  const signature = buildListSignature(readingList);
  const readIds = getReadNotificationIds();

  if (
    !forceRefresh &&
    sessionCache &&
    sessionCache.signature === signature &&
    Date.now() - sessionCache.bundle.fetchedAt < 4 * 60 * 1000
  ) {
    return getCachedNotificationsBundle(readingList)!;
  }

  const manhuaItems = readingList
    .filter(
      (item) =>
        item.workType !== 'novel' &&
        item.workType !== 'anime' &&
        item.sourceId !== 'anime'
    )
    .sort(
      (a, b) =>
        (LIST_PRIORITY_ORDER[a.listType] ?? 9) -
        (LIST_PRIORITY_ORDER[b.listType] ?? 9)
    )
    .slice(0, 14);

  const animeItems = readingList
    .filter((item) => item.workType === 'anime' || item.sourceId === 'anime')
    .sort(
      (a, b) =>
        (LIST_PRIORITY_ORDER[a.listType] ?? 9) -
        (LIST_PRIORITY_ORDER[b.listType] ?? 9)
    )
    .slice(0, 14);

  // Always inspect live/cached home feed so newly added works are detected even if readingList is empty
  const feed = forceRefresh
    ? await fetchHomeLiveFeed({ bypassCache: true }).catch(() => getCachedHomeLiveFeed())
    : getCachedHomeLiveFeed() ||
      (await fetchHomeLiveFeed({ bypassCache: false }).catch(() => null));

  if (feed) {
    syncNewWorksFromFeed(feed);
  }

  const chapterMap = new Map<string, ChapterNotificationItem>();
  const episodeMap = new Map<string, EpisodeNotificationItem>();

  // 1. Live release feed match for saved Manhua & Anime works
  if (feed) {
    const savedManhuaNorms = new Map<string, ReadingListItem>();
    for (const m of manhuaItems) {
      savedManhuaNorms.set(m.manhuaId, m);
      const norm = normalizeTitleForCompare(m.manhuaTitle);
      if (norm) savedManhuaNorms.set(norm, m);
    }

    const savedAnimeNorms = new Map<string, ReadingListItem>();
    for (const a of animeItems) {
      if (a.sourceUrl) savedAnimeNorms.set(a.sourceUrl, a);
      const norm = normalizeTitleForCompare(a.manhuaTitle);
      if (norm) savedAnimeNorms.set(norm, a);
    }

    for (const rel of feed.latestReleases) {
      if (rel.kind === 'manhua' && rel.manhua && rel.latestChapterObj) {
        const match =
          savedManhuaNorms.get(rel.manhua.id) ||
          savedManhuaNorms.get(normalizeTitleForCompare(rel.title));
        if (!match) continue;

        const chNum = rel.chapterNumber ?? rel.latestChapterObj.chapterNumber ?? 1;
        const notifId = `ch-notif:${match.manhuaId}:${chNum}`;
        const hist = history.find((h) => h.manhuaId === match.manhuaId);
        const isNewSinceLastRead = !hist || chNum > (hist.chapterNumber || 0);

        chapterMap.set(notifId, {
          id: notifId,
          manhuaId: match.manhuaId,
          manhuaTitle: match.manhuaTitle || rel.title,
          coverUrl: getProxiedUrl(match.manhuaCover || rel.coverUrl) || match.manhuaCover || rel.coverUrl,
          chapterId: rel.latestChapterObj.id,
          chapterTitle: rel.releaseLabel,
          chapterNumber: chNum,
          timeLabel: formatRelativeArabicTime(rel.timestampMs) || 'حديث',
          timestampMs: rel.timestampMs || Date.now(),
          isUnread: !readIds.has(notifId),
          isNewSinceLastRead,
          manhuaShell: {
            ...rel.manhua,
            id: match.manhuaId,
            title: match.manhuaTitle || rel.title,
            coverUrl: match.manhuaCover || rel.coverUrl,
            sourceId: match.sourceId || rel.manhua.sourceId,
            sourceUrl: match.sourceUrl || rel.manhua.sourceUrl,
          },
          chapterObj: rel.latestChapterObj,
        });
      }

      if (rel.kind === 'anime' && rel.anime && rel.releaseUrl) {
        const animeUrl = rel.anime.sourceUrl || '';
        const match =
          (animeUrl ? savedAnimeNorms.get(animeUrl) : undefined) ||
          savedAnimeNorms.get(normalizeTitleForCompare(rel.title));
        if (!match || !(match.sourceUrl || animeUrl)) continue;

        const targetAnimeUrl = match.sourceUrl || animeUrl;
        const epNum = rel.episodeNumber ?? 1;
        const notifId = `ep-notif:${targetAnimeUrl}:${epNum}`;

        episodeMap.set(notifId, {
          id: notifId,
          animeUrl: targetAnimeUrl,
          animeTitle: match.manhuaTitle || rel.title,
          coverUrl: match.manhuaCover || rel.coverUrl,
          episodeUrl: rel.releaseUrl,
          episodeTitle: rel.releaseLabel || `الحلقة ${epNum}`,
          episodeNumber: epNum,
          timeLabel: formatRelativeArabicTime(rel.timestampMs) || 'حلقة جديدة',
          timestampMs: rel.timestampMs || Date.now(),
          isUnread: !readIds.has(notifId),
        });
      }
    }
  }

  // 2. Direct details check for saved Manhua items with sourceUrl
  const manhuaTasks = manhuaItems
    .filter((item) => Boolean(item.sourceUrl))
    .map((item) => async () => {
      try {
        const src = resolveSourceForManhua(sources, {
          id: item.manhuaId,
          sourceId: item.sourceId,
          sourceUrl: item.sourceUrl,
        });
        const details = await scrapeMangaDetails(src, item.sourceUrl!, {
          title: item.manhuaTitle,
        });
        const chapters = details?.chapters || [];
        if (chapters.length === 0) return;

        const latestSlice = [...chapters]
          .sort((a, b) => (b.chapterNumber || 0) - (a.chapterNumber || 0))
          .slice(0, 2);

        const hist = history.find((h) => h.manhuaId === item.manhuaId);
        const manhuaShell: Manhua = {
          ...details,
          id: item.manhuaId,
          title: item.manhuaTitle || details.title,
          coverUrl: item.manhuaCover || details.coverUrl,
          sourceUrl: item.sourceUrl || details.sourceUrl,
        };

        for (let idx = 0; idx < latestSlice.length; idx++) {
          const ch = latestSlice[idx];
          const chNum = ch.chapterNumber ?? 0;
          const notifId = `ch-notif:${item.manhuaId}:${chNum}`;
          if (chapterMap.has(notifId)) {
            const existing = chapterMap.get(notifId)!;
            existing.manhuaShell = manhuaShell;
            continue;
          }
          const isNewSinceLastRead = !hist || chNum > (hist.chapterNumber || 0);
          chapterMap.set(notifId, {
            id: notifId,
            manhuaId: item.manhuaId,
            manhuaTitle: item.manhuaTitle || details.title,
            coverUrl:
              getProxiedUrl(item.manhuaCover || details.coverUrl) ||
              item.manhuaCover ||
              details.coverUrl,
            chapterId: ch.id,
            chapterTitle: ch.title || `الفصل ${chNum}`,
            chapterNumber: chNum,
            timeLabel: ch.releaseDate || (idx === 0 ? 'أحدث فصل' : 'فصل متاح'),
            timestampMs: Date.now() - idx * 60_000,
            isUnread: !readIds.has(notifId),
            isNewSinceLastRead,
            manhuaShell,
            chapterObj: ch,
          });
        }
      } catch {
        // Ignore single source error cleanly
      }
    });

  // 3. Direct details check for saved Anime items with sourceUrl
  const animeTasks = animeItems
    .filter((item) => Boolean(item.sourceUrl))
    .map((item) => async () => {
      try {
        const details = await fetchAnimeDetails(item.sourceUrl!);
        if (!details || !Array.isArray(details.episodes) || details.episodes.length === 0) {
          return;
        }
        const latestSlice = [...details.episodes]
          .sort((a, b) => (b.episodeNumber || 0) - (a.episodeNumber || 0))
          .slice(0, 2);

        for (let idx = 0; idx < latestSlice.length; idx++) {
          const ep = latestSlice[idx];
          const epNum = ep.episodeNumber ?? 0;
          const notifId = `ep-notif:${item.sourceUrl}:${epNum}`;
          if (episodeMap.has(notifId)) continue;

          episodeMap.set(notifId, {
            id: notifId,
            animeUrl: item.sourceUrl!,
            animeTitle: item.manhuaTitle || details.title,
            coverUrl: item.manhuaCover || details.coverUrl,
            episodeUrl: ep.id,
            episodeTitle: ep.title || `الحلقة ${epNum}`,
            episodeNumber: epNum,
            timeLabel: ep.releaseDate || (idx === 0 ? 'أحدث حلقة' : 'حلقة متاحة'),
            timestampMs: Date.now() - idx * 60_000,
            isUnread: !readIds.has(notifId),
          });
        }
      } catch {
        // Ignore single anime fetch failure
      }
    });

  await Promise.all([
    runWithConcurrency(manhuaTasks, 3),
    runWithConcurrency(animeTasks, 3),
  ]);

  const dismissedIds = getDismissedNotificationIds();

  const chapters = Array.from(chapterMap.values())
    .filter((c) => !dismissedIds.has(c.id))
    .sort((a, b) => {
      if (a.isUnread !== b.isUnread) return a.isUnread ? -1 : 1;
      if (a.isNewSinceLastRead !== b.isNewSinceLastRead) {
        return a.isNewSinceLastRead ? -1 : 1;
      }
      if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
      return b.chapterNumber - a.chapterNumber;
    });

  const episodes = Array.from(episodeMap.values())
    .filter((e) => !dismissedIds.has(e.id))
    .sort((a, b) => {
      if (a.isUnread !== b.isUnread) return a.isUnread ? -1 : 1;
      if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
      return b.episodeNumber - a.episodeNumber;
    });

  const bundle: NotificationsBundle = {
    newWorks: buildNewWorkNotifications(readIds, dismissedIds),
    chapters,
    episodes,
    news: getSiteNewsItems(readIds, dismissedIds),
    fetchedAt: Date.now(),
  };

  sessionCache = {
    signature,
    bundle,
  };

  return bundle;
}
