import { Manhua, Chapter } from '../types';

import { fetchImageAsBlob } from './imageFetcher';

const DB_NAME = 'ManhuaOfflineDB';
const DB_VERSION = 1;

export interface DownloadedManhua {
  id: string;
  title: string;
  coverUrl: string; // base64 representation for offline
  description: string;
  author: string;
  artist: string;
  categories: string[];
  status: string;
  downloadedAt: string;
}

export interface DownloadedChapter {
  id: string;
  manhuaId: string;
  title: string;
  chapterNumber: number;
  releaseDate: string;
  pages: string[]; // array of base64 images
  downloadedAt: string;
}

function initDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (!db.objectStoreNames.contains('manhuas')) {
        db.createObjectStore('manhuas', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('chapters')) {
        const chapterStore = db.createObjectStore('chapters', { keyPath: 'id' });
        chapterStore.createIndex('manhuaId', 'manhuaId', { unique: false });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

// Convert image URL to base64
export async function convertImgToBase64(url: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('data:image/')) return url; // Already base64
  
  try {
    const { blob } = await fetchImageAsBlob(url);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (error) {
    console.warn(`Failed to convert image to base64 (${url}):`, error);
    // Return original url as fallback
    return url;
  }
}

// Save downloaded chapter and its parent manhua metadata
export async function saveDownloadedChapter(
  manhua: Manhua,
  chapter: Chapter,
  pages: string[],
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const db = await initDb();

  // 1. Convert Cover and Pages to Base64
  let offlineCover = manhua.coverUrl;
  try {
    if (manhua.coverUrl) {
      offlineCover = await convertImgToBase64(manhua.coverUrl);
    }
  } catch (e) {
    console.error('Error saving offline cover:', e);
  }

  const totalPages = pages.length;
  const offlinePages: string[] = new Array(totalPages);
  let completedCount = 0;
  const CONCURRENCY = 4;
  
  for (let i = 0; i < totalPages; i += CONCURRENCY) {
    const batch = pages.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (pageUrl, idxInBatch) => {
        const pageIdx = i + idxInBatch;
        try {
          const base64Page = await convertImgToBase64(pageUrl);
          offlinePages[pageIdx] = base64Page;
        } catch (e) {
          console.error(`Error loading page ${pageIdx}:`, e);
          offlinePages[pageIdx] = pageUrl; // fallback to original
        } finally {
          completedCount++;
          if (onProgress) {
            onProgress(completedCount, totalPages);
          }
        }
      })
    );
  }

  // 2. Write to IDB
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(['manhuas', 'chapters'], 'readwrite');
    
    transaction.onerror = () => {
      reject(transaction.error);
    };

    transaction.oncomplete = () => {
      resolve();
    };

    const manhuasStore = transaction.objectStore('manhuas');
    const chaptersStore = transaction.objectStore('chapters');

    const downloadDate = new Date().toISOString();

    const downloadedManhua: DownloadedManhua = {
      id: manhua.id,
      title: manhua.title,
      coverUrl: offlineCover,
      description: manhua.description || '',
      author: manhua.author || '',
      artist: manhua.artist || '',
      categories: manhua.categories || [],
      status: manhua.status || '',
      downloadedAt: downloadDate,
    };

    const downloadedChapter: DownloadedChapter = {
      id: chapter.id,
      manhuaId: manhua.id,
      title: chapter.title,
      chapterNumber: chapter.chapterNumber,
      releaseDate: chapter.releaseDate,
      pages: offlinePages,
      downloadedAt: downloadDate,
    };

    manhuasStore.put(downloadedManhua);
    chaptersStore.put(downloadedChapter);
  });
}

// Get all downloaded manhuas
export async function getDownloadedManhuas(): Promise<DownloadedManhua[]> {
  const db = await initDb();
  return new Promise<DownloadedManhua[]>((resolve, reject) => {
    const transaction = db.transaction('manhuas', 'readonly');
    const store = transaction.objectStore('manhuas');
    const request = store.getAll();

    request.onsuccess = () => {
      resolve(request.result || []);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

// Get all downloaded chapters for a specific manhua
export async function getDownloadedChapters(manhuaId: string): Promise<DownloadedChapter[]> {
  const db = await initDb();
  return new Promise<DownloadedChapter[]>((resolve, reject) => {
    const transaction = db.transaction('chapters', 'readonly');
    const store = transaction.objectStore('chapters');
    const index = store.index('manhuaId');
    const request = index.getAll(manhuaId);

    request.onsuccess = () => {
      // Sort chapters by chapterNumber ascending
      const chapters = request.result || [];
      chapters.sort((a, b) => b.chapterNumber - a.chapterNumber); // newest first
      resolve(chapters);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

// Get pages of a downloaded chapter
export async function getDownloadedChapterPages(chapterId: string): Promise<string[]> {
  const db = await initDb();
  return new Promise<string[]>((resolve, reject) => {
    const transaction = db.transaction('chapters', 'readonly');
    const store = transaction.objectStore('chapters');
    const request = store.get(chapterId);

    request.onsuccess = () => {
      resolve(request.result?.pages || []);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

// Delete a single downloaded chapter, and delete manhua metadata if no chapters remain
export async function deleteDownloadedChapter(chapterId: string, manhuaId: string): Promise<void> {
  const db = await initDb();
  
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(['chapters', 'manhuas'], 'readwrite');
    const chapterStore = transaction.objectStore('chapters');
    const manhuaStore = transaction.objectStore('manhuas');
    
    transaction.onerror = () => {
      reject(transaction.error);
    };

    // 1. Delete the chapter
    const deleteRequest = chapterStore.delete(chapterId);
    
    deleteRequest.onsuccess = () => {
      // 2. Check if other chapters exist for this manhua using the index
      const index = chapterStore.index('manhuaId');
      const getRemainingRequest = index.getAllKeys(manhuaId);
      
      getRemainingRequest.onsuccess = () => {
        const remainingKeys = getRemainingRequest.result || [];
        // Since we deleted the chapter in this transaction, it might still show up or be excluded depending on the engine.
        // Let's filter out the currently deleted chapterId just to be 100% sure.
        const activeRemaining = remainingKeys.filter(k => k.toString() !== chapterId);
        
        if (activeRemaining.length === 0) {
          // No chapters left, delete the manhua record too
          const deleteManhuaRequest = manhuaStore.delete(manhuaId);
          deleteManhuaRequest.onsuccess = () => {
            resolve();
          };
          deleteManhuaRequest.onerror = () => {
            reject(deleteManhuaRequest.error);
          };
        } else {
          resolve();
        }
      };
      
      getRemainingRequest.onerror = () => {
        reject(getRemainingRequest.error);
      };
    };
    
    deleteRequest.onerror = () => {
      reject(deleteRequest.error);
    };
  });
}

// Check if a specific chapter is downloaded
export async function isChapterDownloaded(chapterId: string): Promise<boolean> {
  const db = await initDb();
  return new Promise<boolean>((resolve, reject) => {
    const transaction = db.transaction('chapters', 'readonly');
    const store = transaction.objectStore('chapters');
    const request = store.get(chapterId);

    request.onsuccess = () => {
      resolve(!!request.result);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

// Get set of all downloaded chapter IDs for quick lookup
export async function getAllDownloadedChapterIds(): Promise<Set<string>> {
  const db = await initDb();
  return new Promise<Set<string>>((resolve, reject) => {
    const transaction = db.transaction('chapters', 'readonly');
    const store = transaction.objectStore('chapters');
    const request = store.getAllKeys();

    request.onsuccess = () => {
      resolve(new Set((request.result || []).map(k => k.toString())));
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}
