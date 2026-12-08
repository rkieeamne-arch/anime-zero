export interface Manga {
  id: string;
  title: string;
  alternativeTitles?: string;
  cover: string;
  url: string;
  author?: string;
  artist?: string;
  description?: string;
  status?: string;
  categories?: string[];
  releaseYear?: number;
  releaseDate?: string;
  rating?: number;
  views?: number;
  chapters?: Chapter[];
  sourceId?: string;
  latestChapter?: string;
  totalChapters?: number;
  totalChaptersPages?: number;
  isLocked?: boolean;
  hasLockedChapters?: boolean;
}

export interface Chapter {
  id: string;
  name: string;
  url: string;
  chapterNumber?: number;
  pages?: string[];
  isLocked?: boolean;
}

export interface ChapterPage {
  url: string;
}

export interface SourceHandler {
  id: string;
  name: string;
  lang: string;
  baseUrl: string;
  parsePopularList(page?: number, query?: string, source?: any): Promise<Manga[]>;
  parseMangaDetails(mangaUrl: string, source?: any): Promise<Manga>;
  parseChapterPages(chapterUrl: string, source?: any): Promise<ChapterPage[]>;
  parseMangaChapters?(mangaUrl: string, page: number, source?: any): Promise<Chapter[]>;
}
