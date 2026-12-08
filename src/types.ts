export type ManhuaStatus = 'مستمر' | 'مكتمل' | 'متوقف مؤقتاً';

export interface Chapter {
  id: string;
  manhuaId: string;
  title: string;
  chapterNumber: number;
  releaseDate: string;
  pages: string[];
  views: number;
  isLocked?: boolean;
  sourceUrl?: string;
}

export interface Manhua {
  id: string;
  title: string;
  englishTitle?: string;
  coverUrl: string;
  bannerUrl?: string;
  description: string;
  rating?: number; // out of 5
  views?: number;
  status?: ManhuaStatus;
  author?: string;
  artist?: string;
  categories: string[];
  releaseYear?: number;
  releaseDate?: string;
  isFeatured?: boolean;
  isTrending?: boolean;
  chapters: Chapter[];
  latestChapter?: string;
  sourceUrl?: string;
  sourceId?: string;
  type?: 'manhua' | 'novel';
  workType?: 'manhua' | 'novel' | 'anime';
  isLocked?: boolean;
  hasLockedChapters?: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  bannerUrl?: string;
  bio?: string;
  role: 'admin' | 'user';
  joinedAt: string;
  xp?: number;
  totalXp?: number;
}

export interface ReadingListItem {
  id: string;
  userId: string;
  manhuaId: string;
  manhuaTitle: string;
  manhuaCover: string;
  listType: 'watched' | 'reading' | 'plan' | 'dropped' | 'favorite';
  addedAt: string;
  workType?: 'manhua' | 'novel' | 'anime';
  sourceId?: string;
  sourceUrl?: string;
}

export interface ReadingHistoryItem {
  id: string; // unique history entry id
  manhuaId: string;
  manhuaTitle: string;
  manhuaCover: string;
  chapterId: string;
  chapterTitle: string;
  chapterNumber: number;
  lastReadTime: string;
  progressPercent: number; // e.g., page 5 of 10 -> 50%
  pageIndex: number;
}

export interface ReaderSettings {
  readingMode: 'webtoon' | 'vertical' | 'horizontal';
  zoomLevel: number; // 50 to 150 %
  isNightMode: boolean;
  navColor: string; // hex color for navigation buttons
  autoSync: boolean;
}

export interface ManhuaComment {
  id: string;
  manhuaId: string;
  chapterId?: string; // Optional if comment on the main page
  userEmail: string;
  userName: string;
  userAvatar: string;
  content: string;
  timestamp: string;
  likes: number;
  hasLiked?: boolean;
}

export interface ScraperSource {
  id: string;
  name: string;
  baseUrl: string;
  enabled?: boolean;
  popularPath: string;
  lang?: string;
  icon?: string;
  
  // 1. CSS Selectors for list page
  listCardSelector: string;
  listTitleSelector: string;
  listLinkSelector: string;
  listCoverSelector: string;
  listCoverAttr: string; // usually 'src' or 'data-src'
  listChapterSelector?: string; // selectors for latest chapter text
  
  // 2. CSS Selectors for details page
  detailTitleSelector: string;
  detailCoverSelector?: string;
  detailDescSelector: string;
  detailAuthorSelector: string;
  detailArtistSelector: string;
  detailStatusSelector: string;
  detailGenreSelector: string;
  
  // 3. CSS Selectors for chapter list on details page
  detailChapterItemSelector: string;
  detailChapterLinkSelector: string;
  detailChapterTitleSelector: string;
  
  // 4. CSS Selectors for reader pages page
  pageImgSelector: string;
  pageImgAttr: string; // usually 'src' or 'data-src' or 'data-cdn'
}

export type AnimeStatus = 'مستمر' | 'مكتمل' | 'متوقف مؤقتاً';

export interface Episode {
  id: string; // unique identifier
  animeId: string;
  title: string;
  episodeNumber: number;
  releaseDate?: string;
  servers: { name: string; url: string }[];
  views?: number;
}

export interface Anime {
  id: string;
  title: string;
  englishTitle?: string;
  coverUrl: string;
  rawCoverUrl?: string;
  bannerUrl?: string;
  description: string;
  rating?: number; // e.g. 8.4 or 4.2
  views?: number;
  status?: AnimeStatus;
  categories: string[];
  releaseYear?: number;
  season?: string;
  animeType?: string;
  sourceMaterial?: string;
  episodeDuration?: string;
  isFeatured?: boolean;
  isTrending?: boolean;
  episodes: Episode[];
  latestEpisode?: string;
  sourceUrl?: string;
  sourceId?: string;
}

export interface AnimeHistoryItem {
  id: string;
  userId: string;
  animeId: string;
  animeTitle: string;
  animeCover: string;
  episodeId: string;
  episodeTitle: string;
  episodeNumber: number;
  lastWatchedTime: string;
}

export interface GameItem {
  id: string;
  title: string;
  coverUrl: string;
  size?: string;
  source: string;
}

export interface GameDetails extends GameItem {
  description: string;
  images: string[];
  downloadLinks: {
    name: string;
    url: string;
    size?: string;
  }[];
  category?: string;
  rating?: string;
  releaseDate?: string;
}

export interface MovieServer {
  name: string;
  url: string;
  embedUrl?: string;
  type: 'stream' | 'download';
  quality?: string;
}

export interface Movie {
  id: string;
  title: string;
  poster: string;
  duration?: string;
  quality?: string;
  category?: string;
  watchUrl: string;
  year?: string;
}

export interface MovieDetails extends Movie {
  description: string;
  servers: MovieServer[];
  relatedMovies?: Movie[];
}


