import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebaseApp';
import { ReadingHistoryItem, ReadingListItem } from '../types';
import {
  DEFAULT_LOCAL_PROFILE,
  DEFAULT_SITE_PREFERENCES,
  LocalProfileData,
  ProfileAccent,
  ProfileCardStyle,
  SitePreferences,
  SiteThemeMode,
  WatchedEpisodeRecord,
} from '../utils/sitePreferences';
import {
  HiddenWorkRecord,
  WorkKind,
  normalizeWorkSourceUrl,
  normalizeWorkTitleKey,
} from '../utils/hiddenWorksFilter';

const VALID_ACCENTS: ProfileAccent[] = ['crimson', 'purple', 'emerald', 'sky', 'amber'];
const VALID_CARD_STYLES: ProfileCardStyle[] = ['clean', 'glow', 'classic'];
const VALID_THEMES: SiteThemeMode[] = ['default', 'dark', 'light'];
const VALID_LIST_TYPES = ['watched', 'reading', 'plan', 'dropped', 'favorite'] as const;
const VALID_WORK_TYPES = ['manhua', 'novel', 'anime'] as const;

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

/**
 * Deterministic safe Firestore document ID matching ^[a-zA-Z0-9_\-]+$ and length <= 128
 */
export function toSafeFirestoreId(raw: string): string {
  const input = String(raw || 'item');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hashSuffix = `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
  const slugPart = input
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return (slugPart ? `${slugPart}_${hashSuffix}` : `id_${hashSuffix}`).slice(0, 128);
}

function sanitizeAvatarForCloud(raw: string): string {
  const trimmed = clampStr(raw, 1000);
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return '';
  }
  return trimmed;
}

function buildCloudProfilePayload(uid: string, profile: LocalProfileData) {
  const accent: ProfileAccent = VALID_ACCENTS.includes(profile.accent) ? profile.accent : 'crimson';
  const cardStyle: ProfileCardStyle = VALID_CARD_STYLES.includes(profile.cardStyle)
    ? profile.cardStyle
    : 'clean';
  return {
    uid: clampStr(uid, 128),
    displayName: clampStr(profile.displayName, 60) || DEFAULT_LOCAL_PROFILE.displayName,
    titleBadge: clampStr(profile.titleBadge, 60),
    bio: clampStr(profile.bio, 240),
    avatarUrl: sanitizeAvatarForCloud(profile.avatarUrl),
    avatarPresetId: clampStr(profile.avatarPresetId, 40) || 'zero-crimson',
    accent,
    cardStyle,
    updatedAt: clampStr(profile.updatedAt || new Date().toISOString(), 64),
  };
}

function buildCloudPrefsPayload(uid: string, prefs: SitePreferences) {
  const themeMode: SiteThemeMode = VALID_THEMES.includes(prefs.themeMode)
    ? prefs.themeMode
    : 'default';
  return {
    uid: clampStr(uid, 128),
    showAnime: Boolean(prefs.showAnime),
    showManhwa: Boolean(prefs.showManhwa),
    showForeignManhwa: Boolean(prefs.showForeignManhwa),
    showMovies: Boolean(prefs.showMovies),
    themeMode,
    performanceMode: Boolean(prefs.performanceMode),
    enableNewWorkNotifications: Boolean(prefs.enableNewWorkNotifications),
    updatedAt: new Date().toISOString(),
  };
}

function buildCloudReadingListPayload(uid: string, item: ReadingListItem) {
  const listType = (VALID_LIST_TYPES as readonly string[]).includes(item.listType)
    ? item.listType
    : 'favorite';
  const workType = item.workType && (VALID_WORK_TYPES as readonly string[]).includes(item.workType)
    ? item.workType
    : 'manhua';
  return {
    uid: clampStr(uid, 128),
    manhuaId: clampStr(item.manhuaId, 200) || 'unknown',
    manhuaTitle: clampStr(item.manhuaTitle, 250) || 'عمل',
    manhuaCover: clampStr(item.manhuaCover, 1000),
    listType,
    workType,
    sourceId: clampStr(item.sourceId, 60),
    sourceUrl: clampStr(item.sourceUrl, 1000),
    addedAt: clampStr(item.addedAt || new Date().toISOString(), 64),
  };
}

function buildCloudHistoryPayload(uid: string, item: ReadingHistoryItem) {
  return {
    uid: clampStr(uid, 128),
    manhuaId: clampStr(item.manhuaId, 200) || 'unknown',
    manhuaTitle: clampStr(item.manhuaTitle, 250) || 'عمل',
    manhuaCover: clampStr(item.manhuaCover, 1000),
    chapterId: clampStr(item.chapterId, 200) || 'ch-1',
    chapterTitle: clampStr(item.chapterTitle, 200),
    chapterNumber: Math.max(0, Math.min(100000, Number(item.chapterNumber) || 0)),
    progressPercent: Math.max(0, Math.min(100, Number(item.progressPercent) || 0)),
    pageIndex: Math.max(0, Math.min(5000, Number(item.pageIndex) || 0)),
    lastReadTime: clampStr(item.lastReadTime || new Date().toISOString(), 64),
  };
}

function buildCloudWatchedEpisodePayload(uid: string, ep: WatchedEpisodeRecord) {
  return {
    uid: clampStr(uid, 128),
    key: clampStr(ep.key, 400) || 'ep',
    animeUrl: clampStr(ep.animeUrl, 1000),
    episodeUrl: clampStr(ep.episodeUrl, 1000),
    episodeNumber: Math.max(0, Math.min(100000, Number(ep.episodeNumber) || 1)),
    animeTitle: clampStr(ep.animeTitle, 250) || 'أنمي',
    watchedAt: clampStr(ep.watchedAt || new Date().toISOString(), 64),
  };
}

export async function saveCloudProfile(uid: string, profile: LocalProfileData): Promise<void> {
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), buildCloudProfilePayload(uid, profile));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudProfile(uid: string): Promise<LocalProfileData | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<LocalProfileData>;
    return {
      ...DEFAULT_LOCAL_PROFILE,
      displayName: clampStr(data.displayName, 60) || DEFAULT_LOCAL_PROFILE.displayName,
      titleBadge: clampStr(data.titleBadge, 60),
      bio: clampStr(data.bio, 240),
      avatarUrl: clampStr(data.avatarUrl, 1000),
      avatarPresetId: clampStr(data.avatarPresetId, 40) || 'zero-crimson',
      accent: VALID_ACCENTS.includes(data.accent as ProfileAccent)
        ? (data.accent as ProfileAccent)
        : 'crimson',
      cardStyle: VALID_CARD_STYLES.includes(data.cardStyle as ProfileCardStyle)
        ? (data.cardStyle as ProfileCardStyle)
        : 'clean',
      updatedAt: clampStr(data.updatedAt, 64) || new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudSitePreferences(uid: string, prefs: SitePreferences): Promise<void> {
  const path = `users/${uid}/preferences/site`;
  try {
    await setDoc(doc(db, 'users', uid, 'preferences', 'site'), buildCloudPrefsPayload(uid, prefs));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudSitePreferences(uid: string): Promise<SitePreferences | null> {
  const path = `users/${uid}/preferences/site`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'site'));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<SitePreferences>;
    return {
      showAnime: typeof data.showAnime === 'boolean' ? data.showAnime : DEFAULT_SITE_PREFERENCES.showAnime,
      showManhwa: typeof data.showManhwa === 'boolean' ? data.showManhwa : DEFAULT_SITE_PREFERENCES.showManhwa,
      showForeignManhwa:
        typeof data.showForeignManhwa === 'boolean'
          ? data.showForeignManhwa
          : DEFAULT_SITE_PREFERENCES.showForeignManhwa,
      showMovies: typeof data.showMovies === 'boolean' ? data.showMovies : DEFAULT_SITE_PREFERENCES.showMovies,
      themeMode: VALID_THEMES.includes(data.themeMode as SiteThemeMode)
        ? (data.themeMode as SiteThemeMode)
        : 'default',
      performanceMode: Boolean(data.performanceMode),
      enableNewWorkNotifications:
        typeof data.enableNewWorkNotifications === 'boolean'
          ? data.enableNewWorkNotifications
          : true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function upsertCloudReadingListItem(uid: string, item: ReadingListItem): Promise<void> {
  const docId = toSafeFirestoreId(item.manhuaId);
  const path = `users/${uid}/readingList/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'readingList', docId), buildCloudReadingListPayload(uid, item));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudReadingListItem(uid: string, manhuaId: string): Promise<void> {
  const docId = toSafeFirestoreId(manhuaId);
  const path = `users/${uid}/readingList/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'readingList', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudReadingList(uid: string): Promise<ReadingListItem[]> {
  const path = `users/${uid}/readingList`;
  try {
    const q = query(collection(db, 'users', uid, 'readingList'), where('uid', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: uid,
        manhuaId: String(data.manhuaId || ''),
        manhuaTitle: String(data.manhuaTitle || ''),
        manhuaCover: String(data.manhuaCover || ''),
        listType: (data.listType as ReadingListItem['listType']) || 'favorite',
        workType: data.workType || 'manhua',
        sourceId: data.sourceId || undefined,
        sourceUrl: data.sourceUrl || undefined,
        addedAt: String(data.addedAt || new Date().toISOString()),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudHistoryItem(uid: string, item: ReadingHistoryItem): Promise<void> {
  const docId = toSafeFirestoreId(item.manhuaId);
  const path = `users/${uid}/history/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'history', docId), buildCloudHistoryPayload(uid, item));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudHistoryByManhuaId(uid: string, manhuaId: string): Promise<void> {
  const docId = toSafeFirestoreId(manhuaId);
  const path = `users/${uid}/history/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'history', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCloudReadingHistory(uid: string): Promise<void> {
  const path = `users/${uid}/history`;
  try {
    const q = query(collection(db, 'users', uid, 'history'), where('uid', '==', uid), limit(200));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudHistory(uid: string): Promise<ReadingHistoryItem[]> {
  const path = `users/${uid}/history`;
  try {
    const q = query(collection(db, 'users', uid, 'history'), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        manhuaId: String(data.manhuaId || ''),
        manhuaTitle: String(data.manhuaTitle || ''),
        manhuaCover: String(data.manhuaCover || ''),
        chapterId: String(data.chapterId || ''),
        chapterTitle: String(data.chapterTitle || 'الفصل'),
        chapterNumber: Number(data.chapterNumber) || 1,
        progressPercent: Number(data.progressPercent) || 0,
        pageIndex: Number(data.pageIndex) || 0,
        lastReadTime: String(data.lastReadTime || new Date().toISOString()),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudWatchedEpisode(
  uid: string,
  ep: WatchedEpisodeRecord
): Promise<void> {
  const docId = toSafeFirestoreId(ep.key);
  const path = `users/${uid}/watchedEpisodes/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'watchedEpisodes', docId), buildCloudWatchedEpisodePayload(uid, ep));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearCloudWatchedEpisodes(uid: string): Promise<void> {
  const path = `users/${uid}/watchedEpisodes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'watchedEpisodes'),
      where('uid', '==', uid),
      limit(250)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudWatchedEpisodes(uid: string): Promise<WatchedEpisodeRecord[]> {
  const path = `users/${uid}/watchedEpisodes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'watchedEpisodes'),
      where('uid', '==', uid),
      limit(250)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        key: String(data.key || d.id),
        animeUrl: String(data.animeUrl || ''),
        episodeUrl: String(data.episodeUrl || ''),
        episodeNumber: Number(data.episodeNumber) || 1,
        animeTitle: String(data.animeTitle || 'أنمي'),
        watchedAt: String(data.watchedAt || new Date().toISOString()),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CloudUserBundle {
  profile: LocalProfileData | null;
  preferences: SitePreferences | null;
  readingList: ReadingListItem[];
  history: ReadingHistoryItem[];
  watchedEpisodes: WatchedEpisodeRecord[];
}

export async function pullCloudUserBundle(uid: string): Promise<CloudUserBundle> {
  const [profile, preferences, readingList, history, watchedEpisodes] = await Promise.all([
    fetchCloudProfile(uid),
    fetchCloudSitePreferences(uid),
    fetchCloudReadingList(uid),
    fetchCloudHistory(uid),
    fetchCloudWatchedEpisodes(uid),
  ]);
  return { profile, preferences, readingList, history, watchedEpisodes };
}

export async function pushLocalBundleToCloud(
  uid: string,
  bundle: {
    profile: LocalProfileData;
    preferences: SitePreferences;
    readingList: ReadingListItem[];
    history: ReadingHistoryItem[];
    watchedEpisodes: WatchedEpisodeRecord[];
  }
): Promise<void> {
  await Promise.all([
    saveCloudProfile(uid, bundle.profile),
    saveCloudSitePreferences(uid, bundle.preferences),
  ]);

  const batch = writeBatch(db);
  let ops = 0;

  for (const item of bundle.readingList.slice(0, 120)) {
    const docId = toSafeFirestoreId(item.manhuaId);
    batch.set(
      doc(db, 'users', uid, 'readingList', docId),
      buildCloudReadingListPayload(uid, item)
    );
    ops++;
  }
  for (const h of bundle.history.slice(0, 60)) {
    const docId = toSafeFirestoreId(h.manhuaId);
    batch.set(doc(db, 'users', uid, 'history', docId), buildCloudHistoryPayload(uid, h));
    ops++;
  }
  for (const ep of bundle.watchedEpisodes.slice(0, 150)) {
    const docId = toSafeFirestoreId(ep.key);
    batch.set(
      doc(db, 'users', uid, 'watchedEpisodes', docId),
      buildCloudWatchedEpisodePayload(uid, ep)
    );
    ops++;
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/batchSync`);
    }
  }
}

// ============================================================================
// Site Announcements, Hidden Works & Work Comments
// ============================================================================

export type AnnouncementDisplayType = 'normal' | 'popup';

export interface SiteAnnouncement {
  id: string;
  title: string;
  body: string;
  categoryLabel: string;
  displayType: AnnouncementDisplayType;
  active: boolean;
  createdByUid: string;
  createdAt: string;
}

export interface WorkCommentRecord {
  id: string;
  workKey: string;
  workKind: WorkKind;
  workTitle: string;
  authorUid: string;
  authorName: string;
  authorAvatar: string;
  isAdminAuthor: boolean;
  isSpoiler: boolean;
  text: string;
  createdAt: string;
}

function sanitizeSafeHttpsUrl(raw: unknown): string {
  const trimmed = clampStr(raw, 1000);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href.slice(0, 1000);
    }
  } catch {
    // Ignore malformed URLs
  }
  return '';
}

export async function fetchPublicAnnouncements(): Promise<SiteAnnouncement[]> {
  const path = 'siteAnnouncements';
  try {
    const q = query(collection(db, 'siteAnnouncements'), where('active', '==', true), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const displayType: AnnouncementDisplayType =
          data.displayType === 'popup' ? 'popup' : 'normal';
        return {
          id: clampStr(data.id || d.id, 128),
          title: clampStr(data.title, 140),
          body: clampStr(data.body, 1200),
          categoryLabel: clampStr(data.categoryLabel, 40) || 'إعلان الموقع',
          displayType,
          active: Boolean(data.active),
          createdByUid: clampStr(data.createdByUid, 128),
          createdAt: clampStr(data.createdAt, 64) || new Date().toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSiteAnnouncement(
  uid: string,
  input: {
    title: string;
    body: string;
    categoryLabel: string;
    displayType: AnnouncementDisplayType;
  }
): Promise<SiteAnnouncement> {
  const id = toSafeFirestoreId(`ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const path = `siteAnnouncements/${id}`;
  const payload: SiteAnnouncement = {
    id,
    title: clampStr(input.title, 140) || 'إعلان من الإدارة',
    body: clampStr(input.body, 1200) || '-',
    categoryLabel: clampStr(input.categoryLabel, 40) || 'إعلان الإدارة',
    displayType: input.displayType === 'popup' ? 'popup' : 'normal',
    active: true,
    createdByUid: clampStr(uid, 128),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'siteAnnouncements', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSiteAnnouncement(announcementId: string): Promise<void> {
  const safeId = clampStr(announcementId, 128);
  const path = `siteAnnouncements/${safeId}`;
  try {
    await deleteDoc(doc(db, 'siteAnnouncements', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchHiddenWorks(): Promise<HiddenWorkRecord[]> {
  const path = 'hiddenWorks';
  try {
    const q = query(collection(db, 'hiddenWorks'), where('kind', 'in', ['manhua', 'anime']), limit(250));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const kind: WorkKind = data.kind === 'anime' ? 'anime' : 'manhua';
        return {
          id: clampStr(data.id || d.id, 128),
          kind,
          workId: clampStr(data.workId, 200),
          title: clampStr(data.title, 250),
          normalizedTitle: clampStr(data.normalizedTitle, 250),
          sourceUrl: clampStr(data.sourceUrl, 1000),
          normalizedUrl: clampStr(data.normalizedUrl, 1000),
          coverUrl: clampStr(data.coverUrl, 1000),
          hiddenByUid: clampStr(data.hiddenByUid, 128),
          hiddenAt: clampStr(data.hiddenAt, 64) || new Date().toISOString(),
        };
      })
      .sort((a, b) => new Date(b.hiddenAt).getTime() - new Date(a.hiddenAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function hideWorkFromSite(
  uid: string,
  work: {
    kind: WorkKind;
    workId?: string;
    title: string;
    sourceUrl?: string;
    coverUrl?: string;
  }
): Promise<HiddenWorkRecord> {
  const cleanTitle = clampStr(work.title, 250) || 'عمل';
  const normalizedTitle = clampStr(normalizeWorkTitleKey(cleanTitle), 250) || cleanTitle.toLowerCase();
  const cleanUrl = clampStr(work.sourceUrl, 1000);
  const normalizedUrl = clampStr(normalizeWorkSourceUrl(cleanUrl), 1000);
  const cleanWorkId = clampStr(work.workId, 200);
  const docId = toSafeFirestoreId(`hide-${work.kind}-${normalizedUrl || cleanWorkId || normalizedTitle}`);
  const path = `hiddenWorks/${docId}`;

  const payload: HiddenWorkRecord = {
    id: docId,
    kind: work.kind === 'anime' ? 'anime' : 'manhua',
    workId: cleanWorkId,
    title: cleanTitle,
    normalizedTitle,
    sourceUrl: cleanUrl,
    normalizedUrl,
    coverUrl: clampStr(work.coverUrl, 1000),
    hiddenByUid: clampStr(uid, 128),
    hiddenAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'hiddenWorks', docId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unhideWorkFromSite(workDocId: string): Promise<void> {
  const safeId = clampStr(workDocId, 128);
  const path = `hiddenWorks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'hiddenWorks', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchWorkComments(workKey: string): Promise<WorkCommentRecord[]> {
  const cleanKey = clampStr(workKey, 250);
  if (!cleanKey) return [];
  const path = `workComments`;
  try {
    const q = query(collection(db, 'workComments'), where('workKey', '==', cleanKey), limit(80));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const workKind: WorkKind = data.workKind === 'anime' ? 'anime' : 'manhua';
        return {
          id: clampStr(data.id || d.id, 128),
          workKey: clampStr(data.workKey, 250),
          workKind,
          workTitle: clampStr(data.workTitle, 250),
          authorUid: clampStr(data.authorUid, 128),
          authorName: clampStr(data.authorName, 60) || 'عضو',
          authorAvatar: sanitizeSafeHttpsUrl(data.authorAvatar),
          isAdminAuthor: Boolean(data.isAdminAuthor),
          isSpoiler: Boolean(data.isSpoiler),
          text: clampStr(data.text, 600),
          createdAt: clampStr(data.createdAt, 64) || new Date().toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addWorkComment(
  uid: string,
  input: {
    workKey: string;
    workKind: WorkKind;
    workTitle: string;
    authorName: string;
    authorAvatar?: string;
    isAdminAuthor: boolean;
    isSpoiler: boolean;
    text: string;
  }
): Promise<WorkCommentRecord> {
  const id = toSafeFirestoreId(`cmt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const path = `workComments/${id}`;
  const payload: WorkCommentRecord = {
    id,
    workKey: clampStr(input.workKey, 250) || 'work',
    workKind: input.workKind === 'anime' ? 'anime' : 'manhua',
    workTitle: clampStr(input.workTitle, 250) || 'عمل',
    authorUid: clampStr(uid, 128),
    authorName: clampStr(input.authorName, 60) || 'عضو Anime Zero',
    authorAvatar: sanitizeSafeHttpsUrl(input.authorAvatar),
    isAdminAuthor: Boolean(input.isAdminAuthor),
    isSpoiler: Boolean(input.isSpoiler),
    text: clampStr(input.text, 600),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'workComments', id), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWorkComment(commentId: string): Promise<void> {
  const safeId = clampStr(commentId, 128);
  const path = `workComments/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workComments', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
