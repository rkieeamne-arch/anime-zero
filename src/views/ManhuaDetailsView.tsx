import React, { useState, useEffect, useRef } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { ArrowRight, BookOpen, Loader2, RefreshCw, Lock, Scissors, Download, CheckCircle, DownloadCloud, Smartphone, ArrowUpDown, AlertCircle, Star, Eye, Layers, Bookmark, Tag, X, Search, FileArchive, Check } from 'lucide-react';
import { Manhua, Chapter, ScraperSource, UserProfile, ReadingListItem } from '../types';
import { scrapeMangaDetails, scrapeMangaChapters, scrapeChapterPages, resolveSourceForManhua, resolveSourceForChapter } from '../utils/scraper';
import { saveDownloadedChapter, getAllDownloadedChapterIds } from '../utils/offlineDb';
import { fetchImageAsBlob } from '../utils/imageFetcher';
import { getProxiedUrl, unwrapProxiedUrl } from '../sources/fetch';
import AddToListPicker from '../components/AddToListPicker';
import WorkCommentsSection from '../components/WorkCommentsSection';

const formatCompactNumber = (num?: number) => {
  if (!num || num <= 0) return '—';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
};

const EMPTY_SOURCES: ScraperSource[] = [];

const SOURCE_LABELS = [
  'عزورا مانجا', 'مانجاتك', 'روكس مانجا', 'ديسبير مانجا', 'ديسباير',
  'azora manga', 'azorafly', 'mangatuk', 'rocks manga', 'rocksmanga',
  'lunarx', 'lunarx manga', 'webtoons', 'despair manga', 'despair'
];

const CREATOR_PLACEHOLDER_PATTERN =
  /^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لا يوجد|لا توجد|مجهول|قريبا|قريباً|unknown|n\/a|na|none|null|undefined)$/i;

function sanitizeCreatorName(name?: string): string {
  if (!name) return '';
  const trimmed = name.replace(/\s+/g, ' ').trim();
  const lower = trimmed.toLowerCase();
  if (
    !trimmed ||
    CREATOR_PLACEHOLDER_PATTERN.test(trimmed) ||
    SOURCE_LABELS.includes(lower)
  ) {
    return '';
  }
  return trimmed;
}

interface ManhuaDetailsViewProps {
  key?: string;
  manhua: Manhua;
  onBack: () => void;
  onSelectChapter: (chapterId: string, updatedManhua?: Manhua) => void;
  onSelectCategory?: (category: string) => void;
  sources?: ScraperSource[];
  onUpdateManhua?: (manhua: Manhua) => void;
  user: UserProfile | null;
  readingList: ReadingListItem[];
  onAddToList: (manhua: Manhua, type: 'watched' | 'reading' | 'plan' | 'dropped' | 'favorite') => Promise<void>;
  onRemoveFromList: (manhuaId: string) => Promise<void>;
  onNavigate?: (view: any) => void;
  firebaseUser?: FirebaseUser | null;
  isAdmin?: boolean;
  profileDisplayName?: string;
  profileAvatarUrl?: string;
  onGoogleLogin?: () => Promise<void>;
}

export default function ManhuaDetailsView({
  manhua,
  onBack,
  onSelectChapter,
  sources = EMPTY_SOURCES,
  onUpdateManhua,
  user,
  readingList,
  onAddToList,
  onRemoveFromList,
  onNavigate,
  firebaseUser = null,
  isAdmin = false,
  profileDisplayName,
  profileAvatarUrl,
  onGoogleLogin,
}: ManhuaDetailsViewProps) {
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scrapedManhua, setScrapedManhua] = useState<Manhua | null>(() => {
    const hasHydratedChapters =
      manhua.chapters &&
      (manhua.chapters.length > 1 || (!manhua.id.startsWith('scr-') && manhua.chapters.length > 0));
    return hasHydratedChapters ? manhua : null;
  });
  const lastFetchedIdRef = useRef<string | null>(
    manhua.chapters && (manhua.chapters.length > 1 || !manhua.id.startsWith('scr-'))
      ? manhua.id
      : null
  );
  const autoUpdatedRef = useRef<string | null>(null);
  const [chapterPage, setChapterPage] = useState(1);
  const [loadingMoreChapters, setLoadingMoreChapters] = useState(false);
  const [hasMoreChapters, setHasMoreChapters] = useState(() => {
    const srcId = manhua.sourceId || '';
    if (['azorafly', 'despair', 'rocksmanga', 'lunarmanga'].includes(srcId)) return false;
    if (srcId === 'webtoons' && (manhua.chapters?.length || 0) > 12) return false;
    return true;
  });
  const [showLockedDialog, setShowLockedDialog] = useState(false);
  const [selectedLockedChapter, setSelectedLockedChapter] = useState<Chapter | null>(null);

  // Download states
  const [downloadedChapterIds, setDownloadedChapterIds] = useState<Set<string>>(new Set());
  const [downloadProgress, setDownloadProgress] = useState<{[key: string]: {current: number, total: number}}>({});
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [downloadAllProgress, setDownloadAllProgress] = useState({ currentChapter: 0, totalChapters: 0, currentProgress: '', chapterTitle: '' });

  // Preferred download format: 'app' (browser DB/offline) or 'zip' (local ZIP file)
  const [downloadMode, setDownloadMode] = useState<'app' | 'zip'>(() => {
    return (localStorage.getItem('preferred_download_mode') as 'app' | 'zip') || 'app';
  });

  const handleSetDownloadMode = (mode: 'app' | 'zip') => {
    setDownloadMode(mode);
    localStorage.setItem('preferred_download_mode', mode);
  };

  // Unified download modal states
  const [showBulkDownloadModal, setShowBulkDownloadModal] = useState(false);
  const [downloadScope, setDownloadScope] = useState<'single' | 'range' | 'all'>('single');
  const [selectedSingleChapterId, setSelectedSingleChapterId] = useState<string>('');
  const [downloadChapterSearch, setDownloadChapterSearch] = useState<string>('');
  const [bulkStartChapterId, setBulkStartChapterId] = useState<string>('');
  const [bulkEndChapterId, setBulkEndChapterId] = useState<string>('');
  
  // Chapter sorting state: 'desc' is newest first (default), 'asc' is oldest first
  const [chaptersSortOrder, setChaptersSortOrder] = useState<'asc' | 'desc'>('desc');

  const isScraped = manhua.id.startsWith('scr-');

  const displayManhua = scrapedManhua || manhua;

  const ratingStorageKey = `az_user_rating_manhua_${displayManhua.id}`;
  const [userRating, setUserRating] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(ratingStorageKey);
      return saved ? Number(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ratingStorageKey);
      setUserRating(saved ? Number(saved) || 0 : 0);
    } catch {}
  }, [ratingStorageKey]);

  const handleSetUserRating = (stars: number) => {
    const next = userRating === stars ? 0 : stars;
    setUserRating(next);
    try {
      localStorage.setItem(ratingStorageKey, String(next));
    } catch {}
  };

  const rawDisplayCover = displayManhua.coverUrl || 
    (displayManhua as any).cover || 
    (displayManhua as any).rawCoverUrl || 
    manhua.coverUrl || 
    (manhua as any).cover || 
    (manhua as any).rawCoverUrl;
  const displayCover = getProxiedUrl(rawDisplayCover) || rawDisplayCover || '';

  const sortedChapters = [...(displayManhua.chapters || [])].sort((a, b) => {
    const numA = typeof a.chapterNumber === 'number' ? a.chapterNumber : 0;
    const numB = typeof b.chapterNumber === 'number' ? b.chapterNumber : 0;
    if (chaptersSortOrder === 'asc') {
      return numA - numB;
    } else {
      return numB - numA;
    }
  });

  useEffect(() => {
    if (!isScraped) {
      setScrapedManhua(null);
      return;
    }

    // Only reuse cached chapters when more than 1 chapter exists (so single-chapter direct launches still fetch the full series!)
    if (manhua.chapters && manhua.chapters.length > 1) {
      if (!scrapedManhua || scrapedManhua.id !== manhua.id) {
        setScrapedManhua(manhua);
      }
      lastFetchedIdRef.current = manhua.id;
      return;
    }

    // Prevent infinite refetch loops: only fetch if this manhua ID hasn't been fetched yet
    if (lastFetchedIdRef.current === manhua.id && scrapedManhua) {
      return;
    }

    const fetchDetails = async () => {
      lastFetchedIdRef.current = manhua.id;
      setLoading(true);
      setError(null);
      setChapterPage(1);
      try {
        const source = resolveSourceForManhua(sources, manhua);
        
        const details = await scrapeMangaDetails(source, manhua.sourceUrl || '', {
          title: manhua.title,
          latestChapter: manhua.latestChapter,
        });
        
        const isInvalidCover = (url?: string) => {
          if (!url || url.includes('undefined')) return true;
          return /\/public\/upload\/|fit=110(?:%2c|,)110|\/api\/og-image|(?:^|[/_-])(logo|favicon)(?:[._/?-]|$)/i.test(url);
        };
        const detailsCover = !isInvalidCover(details.coverUrl) ? details.coverUrl : '';
        const existingCover = !isInvalidCover(manhua.coverUrl)
          ? manhua.coverUrl
          : (!isInvalidCover((manhua as any).cover) ? (manhua as any).cover : '');
        const bestCover =
          detailsCover ||
          existingCover ||
          details.coverUrl ||
          manhua.coverUrl ||
          '';
        const finalManhua = {
          ...details,
          id: manhua.id,
          coverUrl: bestCover,
          sourceUrl: manhua.sourceUrl || details.sourceUrl,
          isFeatured: manhua.isFeatured,
          views: details.views ?? manhua.views,
        };
        setScrapedManhua(finalManhua);
        const srcId = source?.id || finalManhua.sourceId || '';
        const supportsMore =
          !['azorafly', 'despair', 'rocksmanga', 'lunarmanga'].includes(srcId) &&
          !(srcId === 'mangatuk' && (finalManhua.chapters?.length || 0) > 20) &&
          !(srcId === 'webtoons' && (finalManhua.chapters?.length || 0) > 12);
        setHasMoreChapters(supportsMore);
        
        if (onUpdateManhua) {
          onUpdateManhua(finalManhua);
        }
      } catch (err: any) {
        console.error(err);
        setError(err.message || 'فشل جلب تفاصيل العمل من المصدر الخارجي. قد يكون الموقع المستهدف تحت الحماية أو غير متاح.');
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [manhua.id, isScraped]);

  const loadMoreChapters = async () => {
    if (!isScraped || !displayManhua.sourceUrl || loadingMoreChapters) return;
    
    const source = resolveSourceForManhua(sources, manhua);
    if (!source) return;

    setLoadingMoreChapters(true);
    try {
      const nextPage = chapterPage + 1;
      const newChapters = await scrapeMangaChapters(source, displayManhua.sourceUrl, nextPage);
      
      if (newChapters.length === 0) {
        setHasMoreChapters(false);
      } else {
        setChapterPage(nextPage);
        const updatedChapters = [...(displayManhua.chapters || [])];
        
        // Add only unique chapters
        const existingIds = new Set(updatedChapters.map(c => c.id));
        let addedCount = 0;
        
        for (const ch of newChapters) {
          if (!existingIds.has(ch.id)) {
            updatedChapters.push(ch);
            existingIds.add(ch.id);
            addedCount++;
          }
        }

        if (addedCount === 0 && newChapters.length > 0) {
          // If we got chapters but they were all duplicates, we might have hit the end
          setHasMoreChapters(false);
        }

        const updatedManhua = {
          ...displayManhua,
          chapters: updatedChapters
        };
        
        if (scrapedManhua) {
          setScrapedManhua(updatedManhua);
        }
        if (onUpdateManhua) {
          onUpdateManhua(updatedManhua);
        }
      }
    } catch (err) {
      console.error("Failed to load more chapters:", err);
    } finally {
      setLoadingMoreChapters(false);
    }
  };

  // Synchronize downloaded chapters set
  useEffect(() => {
    const fetchDownloadedIds = async () => {
      try {
        const ids = await getAllDownloadedChapterIds();
        setDownloadedChapterIds(ids);
      } catch (err) {
        console.error('Failed to get downloaded chapter IDs:', err);
      }
    };
    fetchDownloadedIds();
  }, [manhua.id]);

  const downloadSingleChapter = async (chapterToDownload: Chapter, manhuaObj: Manhua) => {
    if (downloadMode === 'app' && downloadedChapterIds.has(chapterToDownload.id)) return;
    if (chapterToDownload.isLocked) return;

    // Set initial progress
    setDownloadProgress(prev => ({ ...prev, [chapterToDownload.id]: { current: 0, total: 100 } }));
    
    try {
      let pagesToDownload = chapterToDownload.pages;
      if (chapterToDownload.id.startsWith('ch-')) {
        const source = resolveSourceForChapter(sources, chapterToDownload, displayManhua);
        pagesToDownload = await scrapeChapterPages(source, chapterToDownload.pages[0]);
      }

      if (!pagesToDownload || pagesToDownload.length === 0) {
        throw new Error('فشل الحصول على صفحات الفصل المصورة.');
      }

      if (downloadMode === 'zip') {
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        const totalPages = pagesToDownload.length;
        
        const zipFolderName = `${manhuaObj.title} - ${chapterToDownload.title}`.replace(/[\\/:*?"<>|]/g, '_');
        const folder = zip.folder(zipFolderName) || zip;

        let validImagesCount = 0;
        let completedCount = 0;
        const CONCURRENCY = 4;

        for (let i = 0; i < totalPages; i += CONCURRENCY) {
          const batch = pagesToDownload.slice(i, i + CONCURRENCY);
          await Promise.all(
            batch.map(async (pageUrl, idxInBatch) => {
              const pageIdx = i + idxInBatch;
              try {
                const { blob, ext, isFallback } = await fetchImageAsBlob(pageUrl, pageIdx);
                if (!isFallback) {
                  validImagesCount++;
                }
                const fileName = `page_${String(pageIdx + 1).padStart(3, '0')}.${ext}`;
                folder.file(fileName, blob);
              } catch (e) {
                console.error(`Failed to add page ${pageIdx} to ZIP:`, e);
              } finally {
                completedCount++;
                setDownloadProgress(prev => ({
                  ...prev,
                  [chapterToDownload.id]: { current: completedCount, total: totalPages }
                }));
              }
            })
          );
        }

        if (validImagesCount === 0) {
          throw new Error('تعذر تنزيل صفحات الفصل: صور هذا الفصل غير متوفرة أو معطلة على خادم المصدر الخارجي حالياً.');
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const downloadUrl = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = `${zipFolderName}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(downloadUrl);
      } else {
        await saveDownloadedChapter(manhuaObj, chapterToDownload, pagesToDownload, (current, total) => {
          setDownloadProgress(prev => ({
            ...prev,
            [chapterToDownload.id]: { current, total }
          }));
        });

        // Update downloaded IDs set
        setDownloadedChapterIds(prev => {
          const next = new Set(prev);
          next.add(chapterToDownload.id);
          return next;
        });
      }
    } catch (err: any) {
      alert(`فشل التحميل: ${err.message || err}`);
    } finally {
      setDownloadProgress(prev => {
        const next = { ...prev };
        delete next[chapterToDownload.id];
        return next;
      });
    }
  };

  const availableChaptersForRange = [...(displayManhua.chapters || [])]
    .filter(c => !c.isLocked)
    .sort((a, b) => a.chapterNumber - b.chapterNumber);

  // Pre-populate selection inputs when opening modal
  useEffect(() => {
    if (showBulkDownloadModal && availableChaptersForRange.length > 0) {
      setSelectedSingleChapterId((prev) =>
        prev && availableChaptersForRange.some((c) => c.id === prev)
          ? prev
          : availableChaptersForRange[0].id
      );
      setBulkStartChapterId(availableChaptersForRange[0].id);
      setBulkEndChapterId(availableChaptersForRange[availableChaptersForRange.length - 1].id);
      setDownloadChapterSearch('');
    }
  }, [showBulkDownloadModal, displayManhua.chapters]);

  const executeChaptersBatchDownload = async (selectedChapters: Chapter[]) => {
    const chaptersToDownload =
      downloadMode === 'zip'
        ? selectedChapters
        : selectedChapters.filter((c) => !downloadedChapterIds.has(c.id));

    if (chaptersToDownload.length === 0) {
      alert('جميع الفصول المحددة محملة بالفعل على جهازك!');
      return;
    }

    setShowBulkDownloadModal(false);
    setIsDownloadingAll(true);
    setDownloadAllProgress({
      currentChapter: 0,
      totalChapters: chaptersToDownload.length,
      currentProgress: 'جاري البدء...',
      chapterTitle: '',
    });

    let succeededCount = 0;
    let failedCount = 0;
    const failedChapters: string[] = [];
    let isCancelled = false;

    (window as any)._cancelBulkDownload = () => {
      isCancelled = true;
    };

    let rootZip: any = null;
    if (downloadMode === 'zip') {
      const { default: JSZip } = await import('jszip');
      rootZip = new JSZip();
    }

    for (let i = 0; i < chaptersToDownload.length; i++) {
      if (isCancelled) {
        alert('تم إيقاف عملية التحميل بناءً على طلبك.');
        break;
      }

      const ch = chaptersToDownload[i];
      const chLabel = ch.title || `الفصل ${ch.chapterNumber}`;
      setDownloadAllProgress((prev) => ({
        ...prev,
        currentChapter: i + 1,
        chapterTitle: chLabel,
        currentProgress: 'جاري البدء...',
      }));

      try {
        let pagesToDownload = ch.pages;
        if (ch.id.startsWith('ch-')) {
          const source = resolveSourceForChapter(sources, ch, displayManhua);
          pagesToDownload = await scrapeChapterPages(source, ch.pages[0]);
        }

        if (!pagesToDownload || pagesToDownload.length === 0) {
          throw new Error('لم يتم العثور على صور لهذا الفصل.');
        }

        if (downloadMode === 'zip' && rootZip) {
          const folderName = `${displayManhua.title} - ${chLabel}`.replace(/[\\/:*?"<>|]/g, '_');
          const folder = rootZip.folder(folderName) || rootZip;
          const totalPages = pagesToDownload.length;

          for (let j = 0; j < totalPages; j++) {
            if (isCancelled) break;
            const pageUrl = pagesToDownload[j];
            try {
              const { blob, ext } = await fetchImageAsBlob(pageUrl, j);
              const fileName = `page_${String(j + 1).padStart(3, '0')}.${ext}`;
              folder.file(fileName, blob);
            } catch (e) {
              console.error('Failed to add bulk page to ZIP:', e);
            }

            const percent = Math.round(((j + 1) / totalPages) * 100);
            setDownloadAllProgress((prev) => ({
              ...prev,
              currentProgress: `جاري تحميل الصفحات: ${j + 1}/${totalPages} (${percent}%)`,
            }));
          }
          succeededCount++;
        } else {
          await saveDownloadedChapter(displayManhua, ch, pagesToDownload, (curr, tot) => {
            const percent = Math.round((curr / tot) * 100);
            setDownloadAllProgress((prev) => ({
              ...prev,
              currentProgress: `جاري حفظ الصفحات: ${curr}/${tot} (${percent}%)`,
            }));
          });

          succeededCount++;
          setDownloadedChapterIds((prev) => {
            const next = new Set(prev);
            next.add(ch.id);
            return next;
          });
        }
      } catch (err: any) {
        console.error(`Failed to download chapter ${chLabel}:`, err);
        failedCount++;
        failedChapters.push(chLabel);
      }
    }

    if (downloadMode === 'zip' && rootZip && succeededCount > 0 && !isCancelled) {
      try {
        setDownloadAllProgress((prev) => ({
          ...prev,
          currentProgress: 'جاري إنشاء ملف الـ ZIP النهائي...',
        }));
        const zipBlob = await rootZip.generateAsync({ type: 'blob' });
        const downloadUrl = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        const archiveName = `${displayManhua.title}_chapters`.replace(/[\\/:*?"<>|]/g, '_');
        a.download = `${archiveName}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(downloadUrl);
      } catch (zipErr) {
        console.error('Failed to generate ZIP archive:', zipErr);
        alert('فشل إنشاء ملف الـ ZIP النهائي.');
      }
    }

    setIsDownloadingAll(false);
    delete (window as any)._cancelBulkDownload;

    if (isCancelled) return;

    if (failedCount === 0) {
      if (downloadMode === 'zip') {
        alert(`تم تنزيل ${succeededCount} فصول بنجاح كملف مضغوط ZIP على جهازك!`);
      } else {
        alert(`تم تحميل ${succeededCount} فصول بنجاح على جهازك في تخزين التطبيق!`);
      }
    } else {
      alert(
        `اكتمل التحميل!\nنجح تحميل: ${succeededCount} فصول.\nفشل تحميل: ${failedCount} فصول.\nالفصول التي فشلت:\n${failedChapters.join(', ')}`
      );
    }
  };

  const handleStartUnifiedDownload = async () => {
    if (availableChaptersForRange.length === 0) {
      alert('لا توجد فصول متوفرة للتحميل!');
      return;
    }

    if (downloadScope === 'single') {
      const target = availableChaptersForRange.find((c) => c.id === selectedSingleChapterId);
      if (!target) {
        alert('الرجاء اختيار الفصل المطلوب أولاً.');
        return;
      }
      setShowBulkDownloadModal(false);
      await downloadSingleChapter(target, displayManhua);
      return;
    }

    if (downloadScope === 'all') {
      await executeChaptersBatchDownload(availableChaptersForRange);
      return;
    }

    if (!bulkStartChapterId || !bulkEndChapterId) {
      alert('الرجاء تحديد فصل البداية وفصل النهاية أولاً.');
      return;
    }

    const startIdx = availableChaptersForRange.findIndex((c) => c.id === bulkStartChapterId);
    const endIdx = availableChaptersForRange.findIndex((c) => c.id === bulkEndChapterId);

    if (startIdx === -1 || endIdx === -1) {
      alert('فصل البداية أو النهاية غير متاح.');
      return;
    }

    const minIdx = Math.min(startIdx, endIdx);
    const maxIdx = Math.max(startIdx, endIdx);
    const chaptersInRange = availableChaptersForRange.slice(minIdx, maxIdx + 1);
    await executeChaptersBatchDownload(chaptersInRange);
  };

  // Auto-update local manhua if it has a source URL
  useEffect(() => {
    if (isScraped || !manhua.sourceUrl || !onUpdateManhua) return;
    if (autoUpdatedRef.current === manhua.id) return;
    autoUpdatedRef.current = manhua.id;

    const autoUpdate = async () => {
      const source = resolveSourceForManhua(sources, manhua);
      if (!source) return;

      try {
        const details = await scrapeMangaDetails(source, manhua.sourceUrl, {
          title: manhua.title,
          latestChapter: manhua.latestChapter,
        });
        if (details.chapters && details.chapters.length > (manhua.chapters?.length || 0)) {
          const updatedManhua = {
            ...manhua,
            chapters: details.chapters,
            description: details.description && details.description !== 'لا يوجد ملخص متوفر.' ? details.description : manhua.description,
          };
          onUpdateManhua(updatedManhua);
        }
      } catch (err) {
        console.error("Auto-update of local manhua failed:", err);
      }
    };

    autoUpdate();
  }, [manhua.id, manhua.sourceUrl, isScraped]);

  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'مستمر':
        return 'text-red-400';
      case 'مكتمل':
        return 'text-purple-300';
      case 'متوقف مؤقتاً':
        return 'text-[#bba698]';
      default:
        return 'text-[#bba698]';
    }
  };

  const formatDate = (dateStr: string) => {
    if (dateStr === 'محدث') return 'محدث الآن';
    const date = new Date(dateStr);
    const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };
    try {
      return date.toLocaleDateString('ar-EG', options);
    } catch {
      return dateStr;
    }
  };

  // Only show full error screen if we have completely empty data
  if (error && (!displayManhua.title || displayManhua.title === 'جاري التحميل...') && sortedChapters.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-6 animate-fade-in" id="details-error-container">
        <div className="w-16 h-16 bg-red-600/15 border border-red-500/35 rounded-2xl flex items-center justify-center mx-auto text-red-400">
          <RefreshCw className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-base font-black text-[#f7f1eb]">فشل تحديث البيانات ديناميكياً</h2>
          <p className="text-xs text-[#bba698] leading-relaxed max-w-md mx-auto">
            {error}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="btn-brown px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            عودة
          </button>

          <button
            type="button"
            onClick={() => {
              lastFetchedIdRef.current = null;
              setLoading(true);
              const source = resolveSourceForManhua(sources, manhua);
              if (source) {
                scrapeMangaDetails(source, manhua.sourceUrl || '', {
                  title: manhua.title,
                  latestChapter: manhua.latestChapter,
                })
                  .then(details => {
                    const bestCover = (details.coverUrl && !details.coverUrl.includes('undefined')) 
                      ? details.coverUrl 
                      : (manhua.coverUrl || (manhua as any).cover || (details as any).cover || '');
                    const finalManhua = {
                      ...details,
                      id: manhua.id,
                      coverUrl: bestCover || details.coverUrl || manhua.coverUrl,
                      sourceUrl: manhua.sourceUrl || details.sourceUrl,
                      isFeatured: manhua.isFeatured,
                      views: details.views ?? manhua.views,
                    };
                    setScrapedManhua(finalManhua);
                    if (onUpdateManhua) {
                      onUpdateManhua(finalManhua);
                    }
                    setError(null);
                  })
                  .catch(err => setError(err.message))
                  .finally(() => setLoading(false));
              } else {
                setLoading(false);
              }
            }}
            className="btn-crimson px-5 py-2.5 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  const savedEntry = readingList.find(item => item.manhuaId === displayManhua.id);
  const ascChaptersList = [...(displayManhua.chapters || [])].sort(
    (a, b) => (a.chapterNumber || 0) - (b.chapterNumber || 0)
  );
  const firstFreeChapter = ascChaptersList.find(c => !c.isLocked) || ascChaptersList[0];
  const latestChapterIds = new Set(ascChaptersList.slice(-2).map(c => c.id));

  const authorName = sanitizeCreatorName(displayManhua.author);
  const artistName = sanitizeCreatorName(displayManhua.artist);
  const validYear =
    typeof displayManhua.releaseYear === 'number' &&
    displayManhua.releaseYear >= 1950 &&
    displayManhua.releaseYear <= 2035
      ? displayManhua.releaseYear
      : undefined;

  const realCategories = (displayManhua.categories || []).filter(
    c => c && !['مانهو أجنبي', 'مانهوا', 'عربي', 'مانهوا أجنبية'].includes(c.trim())
  );

  const cleanDesc = (displayManhua.description || '').replace(/\s+/g, ' ').trim();
  const hasRealDesc =
    Boolean(cleanDesc) &&
    !/^(?:-|—|–|\?|؟|0|الملخص|غير معروف|غير محدد|غير متوفر|لا يوجد|قريبا|قريباً|لا يوجد وصف متاح حالياً\.?|لا يوجد ملخص متوفر\.?|لا يوجد وصف متاح\.?|no description available\.?|no summary\.?|جاري جلب التفاصيل مباشرة من المصدر\.{0,3})$/i.test(
      cleanDesc
    );

  const statsStrip = (
    <>
      {/* 4-Tile Stat Row */}
      <div className="grid grid-cols-4 gap-2">
        <div className="rounded-xl bg-[#1a181c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Star className="w-3.5 h-3.5 text-white fill-white" />
          <span className="text-[11px] font-bold text-[#e5e5ea] tabular-nums">
            {displayManhua.rating && displayManhua.rating > 0 ? displayManhua.rating.toFixed(1) : '—'}
          </span>
        </div>

        <div className="rounded-xl bg-[#1a181c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Eye className="w-3.5 h-3.5 text-white" />
          <span className="text-[11px] font-bold text-[#e5e5ea] tabular-nums">
            {formatCompactNumber(displayManhua.views)}
          </span>
        </div>

        <div className="rounded-xl bg-[#1a181c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Layers className="w-3.5 h-3.5 text-white" />
          <span className="text-[11px] font-bold text-[#e5e5ea] tabular-nums">
            {(displayManhua.chapters || []).length}
          </span>
        </div>

        <div className="rounded-xl bg-[#1a181c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Bookmark className={`w-3.5 h-3.5 ${savedEntry ? 'text-red-400 fill-red-400' : 'text-white'}`} />
          <span className="text-[11px] font-bold text-[#e5e5ea] tabular-nums">
            {savedEntry ? '1' : '0'}
          </span>
        </div>
      </div>

      {/* Interactive 5-Star Rating Bar */}
      <div className="rounded-xl bg-[#1a181c] border border-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => handleSetUserRating(star)}
              className="p-0.5 cursor-pointer transition-transform hover:scale-110"
              aria-label={`تقييم ${star} من 5`}
            >
              <Star
                className={`w-4 h-4 ${
                  star <= userRating
                    ? 'text-amber-400 fill-amber-400'
                    : 'text-zinc-500'
                }`}
              />
            </button>
          ))}
        </div>
        <span className="text-xs font-bold text-white tabular-nums">
          {userRating}
          <span className="text-zinc-500 text-[10px]"> /5</span>
        </span>
      </div>

      {/* Primary Chapter Button + Bookmark Picker */}
      <div className="flex items-center gap-2">
        {firstFreeChapter && (
          <button
            type="button"
            onClick={() => {
              if (firstFreeChapter.isLocked) {
                setSelectedLockedChapter(firstFreeChapter);
                setShowLockedDialog(true);
              } else {
                onSelectChapter(firstFreeChapter.id, displayManhua);
              }
            }}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#1e1d22] hover:bg-red-600 text-white border border-white/[0.08] hover:border-red-500/60 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer truncate"
          >
            <span className="truncate">
              {firstFreeChapter.title || `الفصل ${firstFreeChapter.chapterNumber}`}
            </span>
          </button>
        )}

        <AddToListPicker
          user={user}
          manhua={displayManhua}
          readingList={readingList}
          onAddToList={onAddToList}
          onRemoveFromList={onRemoveFromList}
          onNavigate={onNavigate}
          useBookmarkIcon
          buttonClassName={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            savedEntry
              ? 'bg-red-600 border-red-400/50 text-white'
              : 'bg-[#1a181c] hover:bg-[#252329] border-white/[0.08] text-white'
          }`}
        />
      </div>
    </>
  );

  return (
    <div className="space-y-4 pb-16 animate-fade-in text-right" dir="rtl" id={`manhua-details-${displayManhua.id}`}>
      {/* Back Row */}
      <div className="flex justify-start">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          id="details-back-btn"
        >
          <ArrowRight className="w-4 h-4 text-red-500" />
          <span>عودة</span>
        </button>
      </div>

      {/* Main Layout: Sidebar & Content Side-by-Side */}
      <div className="grid grid-cols-1 md:grid-cols-[235px_minmax(0,1fr)] lg:grid-cols-[270px_minmax(0,1fr)] gap-5 items-start">
        {/* Desktop/Tablet Sidebar Column */}
        <aside className="hidden md:block space-y-3 w-full">
          <div className="az-sheen-layer group relative aspect-[2/3] rounded-xl overflow-hidden bg-[#141418] border border-white/[0.1] hover:border-red-500/45 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.9),0_0_24px_-8px_rgba(220,38,38,0.28)] transition-all duration-300">
            {displayCover ? (
              <img
                src={displayCover}
                alt={displayManhua.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const img = e.currentTarget;
                  const direct = unwrapProxiedUrl(displayCover);
                  if (direct && img.dataset.fallbackTried !== '1' && img.src !== direct) {
                    img.dataset.fallbackTried = '1';
                    img.src = direct;
                  } else {
                    img.style.display = 'none';
                  }
                }}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                <BookOpen className="w-10 h-10 text-red-500/40 mb-2" />
                <span className="text-xs font-bold text-zinc-400">{displayManhua.title}</span>
              </div>
            )}

            {displayManhua.status && (
              <div className="absolute top-2.5 right-2.5 bg-black/75 backdrop-blur-md border border-white/15 text-white text-[10px] font-bold px-2.5 py-1 rounded-full">
                <span className={getStatusColor(displayManhua.status)}>{displayManhua.status}</span>
              </div>
            )}
          </div>

          {statsStrip}
        </aside>

        {/* Mobile Compact Header Row (Poster beside Story Card) */}
        <div className="md:hidden space-y-3">
          <div className="grid grid-cols-[126px_minmax(0,1fr)] gap-3 items-start">
            <div className="relative aspect-[2/3] rounded-xl overflow-hidden bg-[#141418] border border-white/[0.08] shadow-xl">
              {displayCover ? (
                <img
                  src={displayCover}
                  alt={displayManhua.title}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const img = e.currentTarget;
                    const direct = unwrapProxiedUrl(displayCover);
                    if (direct && img.dataset.fallbackTried !== '1' && img.src !== direct) {
                      img.dataset.fallbackTried = '1';
                      img.src = direct;
                    } else {
                      img.style.display = 'none';
                    }
                  }}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                  <BookOpen className="w-8 h-8 text-red-500/40 mb-1" />
                  <span className="text-[10px] font-bold text-zinc-400 line-clamp-2">{displayManhua.title}</span>
                </div>
              )}

              {displayManhua.status && (
                <div className="absolute top-1.5 right-1.5 bg-black/80 text-white text-[9px] font-bold px-2 py-0.5 rounded-full">
                  <span className={getStatusColor(displayManhua.status)}>{displayManhua.status}</span>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#18171c] border border-white/[0.07] p-3.5 space-y-2.5 min-w-0">
              <h1 className="text-base font-black text-white leading-snug break-words" dir="auto">
                {displayManhua.title}
              </h1>

              {realCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {realCategories.slice(0, 6).map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#242329] text-zinc-200 text-[10px] font-semibold"
                    >
                      <Tag className="w-2.5 h-2.5 text-zinc-400" />
                      <span>{cat}</span>
                    </span>
                  ))}
                </div>
              )}

              {hasRealDesc && (
                <p className="text-[11px] text-zinc-300 leading-relaxed line-clamp-5">
                  {cleanDesc}
                </p>
              )}
            </div>
          </div>

          {statsStrip}
        </div>

        {/* Main Content Column: Top Details Card + Bottom Chapters Card */}
        <div className="space-y-5 min-w-0">
          {/* Desktop/Tablet Top Details Box */}
          <section className="hidden md:block rounded-2xl bg-[#18171c] border border-white/[0.07] p-6 space-y-3.5">
            <div className="space-y-1">
              <h1 className="text-2xl lg:text-3xl font-black text-white tracking-tight leading-tight break-words" dir="auto">
                {displayManhua.title}
              </h1>
              {displayManhua.englishTitle && displayManhua.englishTitle !== displayManhua.title && (
                <p className="text-xs text-zinc-400 font-mono break-words" dir="ltr">
                  {displayManhua.englishTitle}
                </p>
              )}
            </div>

            {realCategories.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {realCategories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#242329] text-zinc-200 text-xs font-semibold"
                  >
                    <Tag className="w-3 h-3 text-zinc-400" />
                    <span>{cat}</span>
                  </span>
                ))}
              </div>
            )}

            {hasRealDesc && (
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {cleanDesc}
              </p>
            )}

            {(authorName || artistName || validYear) && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400 pt-1">
                {authorName && <span>الكاتب: {authorName}</span>}
                {authorName && (artistName || validYear) && <span aria-hidden="true">·</span>}
                {artistName && <span>الرسام: {artistName}</span>}
                {artistName && validYear && <span aria-hidden="true">·</span>}
                {validYear && <span className="tabular-nums">{validYear}</span>}
              </div>
            )}
          </section>

          {/* Bottom Chapters Card */}
          <section className="rounded-2xl bg-[#18171c] border border-white/[0.07] p-4 sm:p-6 space-y-4">
            {error && (
              <div className="bg-[#1b1010] border border-red-500/35 p-3 rounded-xl flex items-center justify-between text-xs text-red-200">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    lastFetchedIdRef.current = null;
                    setLoading(true);
                    setError(null);
                    const source = resolveSourceForManhua(sources, manhua);
                    if (source) {
                      scrapeMangaDetails(source, manhua.sourceUrl || '', {
                        title: manhua.title,
                        latestChapter: manhua.latestChapter,
                      })
                        .then(details => {
                          const bestCover = (details.coverUrl && !details.coverUrl.includes('undefined'))
                            ? details.coverUrl
                            : (manhua.coverUrl || (manhua as any).cover || (details as any).cover || '');
                          const finalManhua = {
                            ...details,
                            id: manhua.id,
                            coverUrl: bestCover || details.coverUrl || manhua.coverUrl,
                            sourceUrl: manhua.sourceUrl || details.sourceUrl,
                            isFeatured: manhua.isFeatured,
                            views: details.views ?? manhua.views,
                          };
                          setScrapedManhua(finalManhua);
                          if (onUpdateManhua) onUpdateManhua(finalManhua);
                        })
                        .catch(err => setError(err.message))
                        .finally(() => setLoading(false));
                    }
                  }}
                  className="btn-crimson px-3 py-1 text-white rounded-lg font-bold cursor-pointer"
                >
                  إعادة المحاولة
                </button>
              </div>
            )}

            {/* Chapters Header */}
            <div className="flex flex-wrap items-center justify-between border-b border-white/[0.07] pb-3.5 gap-2.5">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">الفصول</h2>
                <span className="text-xs text-zinc-400 tabular-nums">
                  ({(displayManhua.chapters || []).length})
                </span>
                {loading && (
                  <span className="flex items-center gap-1 text-[11px] text-purple-300 font-bold">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    مزامنة...
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {(displayManhua.chapters || []).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowBulkDownloadModal(true)}
                    disabled={isDownloadingAll}
                    className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                    id="open-chapters-download-modal-btn"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تحميل الفصول</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setChaptersSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                  className="px-2.5 py-1.5 rounded-xl bg-[#111015] hover:bg-[#222028] border border-white/[0.08] text-zinc-200 flex items-center gap-1 text-xs font-bold cursor-pointer transition-colors"
                  title={chaptersSortOrder === 'asc' ? 'ترتيب تنازلي (الأحدث أولاً)' : 'ترتيب تصاعدي (الأقدم أولاً)'}
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-red-400" />
                  <span>{chaptersSortOrder === 'asc' ? 'الأقدم' : 'الأحدث'}</span>
                </button>
              </div>
            </div>

            {/* 2-Column Chapters Grid */}
            {loading && sortedChapters.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
                <span className="text-xs font-bold text-zinc-400">جاري جلب قائمة الفصول من المصدر...</span>
              </div>
            ) : sortedChapters.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                {sortedChapters.map((ch) => {
                  const isNewestChapter = !ch.isLocked && latestChapterIds.has(ch.id);
                  return (
                  <div
                    key={ch.id}
                    onClick={() => {
                      if (ch.isLocked) {
                        setSelectedLockedChapter(ch);
                        setShowLockedDialog(true);
                      } else {
                        onSelectChapter(ch.id, displayManhua);
                      }
                    }}
                    className={`az-sheen-layer relative overflow-hidden bg-[#121116] hover:bg-[#1e1c24] border rounded-xl p-2.5 sm:p-3 flex items-center justify-between gap-2 sm:gap-3 cursor-pointer group transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-8px_rgba(220,38,38,0.42)] ${
                      ch.isLocked
                        ? 'border-dashed border-red-500/45 opacity-75'
                        : isNewestChapter
                          ? 'az-fresh-card border-red-500/45 bg-gradient-to-l from-red-950/30 via-[#141219] to-purple-950/20'
                          : 'border-white/[0.06] hover:border-red-500/50'
                    }`}
                  >
                    {ch.isLocked && (
                      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-dashed border-red-500/45 pointer-events-none" />
                    )}

                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 relative z-10">
                      <div
                        className={`w-9 h-9 sm:w-11 sm:h-11 rounded-lg flex items-center justify-center border shrink-0 transition-all duration-200 ${
                          ch.isLocked
                            ? 'bg-[#1a120f] text-red-400 border-dashed border-red-500/45'
                            : isNewestChapter
                              ? 'bg-red-950/40 border-red-500/45 shadow-[0_0_14px_-3px_rgba(220,38,38,0.55)] group-hover:scale-105'
                              : 'bg-[#1c1a20] border-white/[0.06] group-hover:border-red-500/40 group-hover:shadow-[0_0_14px_-3px_rgba(220,38,38,0.4)]'
                        }`}
                      >
                        {ch.isLocked ? (
                          <Scissors className="w-4 h-4 text-red-400" />
                        ) : (
                          <Eye className="w-4 h-4 text-red-500 group-hover:scale-110 transition-transform" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <h4
                          className={`text-xs sm:text-sm font-bold transition-colors flex items-center gap-1 truncate tabular-nums ${
                            ch.isLocked
                              ? 'text-zinc-500 line-through decoration-red-500/65'
                              : 'text-white group-hover:text-red-400'
                          }`}
                        >
                          <span className="truncate">
                            {ch.title || `الفصل ${ch.chapterNumber}`}
                          </span>
                          {ch.isLocked && (
                            <span className="text-[10px] text-red-400 font-bold shrink-0 inline-flex items-center no-underline">
                              <Lock className="w-3 h-3" />
                            </span>
                          )}
                        </h4>
                        <span className="text-[10px] sm:text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5 truncate">
                          {ch.releaseDate ? formatDate(ch.releaseDate) : `الفصل ${ch.chapterNumber}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative z-10">
                      {ch.views > 0 && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-zinc-400 tabular-nums">
                          <Eye className="w-3 h-3" />
                          <span>{formatCompactNumber(ch.views)}</span>
                        </span>
                      )}

                      {!ch.isLocked && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            downloadSingleChapter(ch, displayManhua);
                          }}
                          disabled={!!downloadProgress[ch.id]}
                          className={`p-1.5 rounded-lg border transition-all ${
                            downloadedChapterIds.has(ch.id) && downloadMode === 'app'
                              ? 'bg-purple-600/20 border-purple-400/50 text-purple-300'
                              : downloadProgress[ch.id]
                              ? 'bg-[#111015] border-red-500/30 text-red-300 cursor-wait'
                              : 'bg-[#18171c] hover:bg-red-600 border-white/[0.08] text-zinc-400 hover:text-white cursor-pointer'
                          }`}
                          title={downloadedChapterIds.has(ch.id) && downloadMode === 'app' ? 'محمل وجاهز للقراءة دون إنترنت' : 'تحميل الفصل'}
                        >
                          {downloadedChapterIds.has(ch.id) && downloadMode === 'app' ? (
                            <CheckCircle className="w-3.5 h-3.5 text-purple-400" />
                          ) : downloadProgress[ch.id] ? (
                            <div className="flex items-center gap-0.5 text-[8px] font-mono font-bold">
                              <Loader2 className="w-2.5 h-2.5 animate-spin text-red-400" />
                              <span>{Math.round((downloadProgress[ch.id].current / downloadProgress[ch.id].total) * 100)}%</span>
                            </div>
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-10 text-zinc-400">
                <BookOpen className="w-12 h-12 mx-auto text-red-500/30 mb-2" />
                <p className="text-sm">لا توجد فصول متوفرة حالياً.</p>
              </div>
            )}

            {/* Load More Chapters Button */}
            {isScraped && hasMoreChapters && (displayManhua.chapters || []).length > 0 && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={loadMoreChapters}
                  disabled={loadingMoreChapters}
                  className="px-6 py-2.5 rounded-xl bg-[#111015] hover:bg-[#222028] border border-white/[0.08] text-zinc-200 flex items-center gap-2 text-xs sm:text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  {loadingMoreChapters ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-red-400" />
                      <span>جاري جلب المزيد...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4 text-purple-400" />
                      <span>مزيد من الفصول</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </section>

          <WorkCommentsSection
            workKind="manhua"
            workId={displayManhua.id}
            workTitle={displayManhua.title}
            workSourceUrl={displayManhua.sourceUrl}
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            profileDisplayName={profileDisplayName}
            profileAvatarUrl={profileAvatarUrl}
            onGoogleLogin={onGoogleLogin}
          />
        </div>
      </div>

      {/* Lock Dialog Modal */}
      {showLockedDialog && selectedLockedChapter && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in" style={{ direction: 'rtl' }}>
          <div className="surface-panel rounded-2xl max-w-md w-full p-6 text-center space-y-4">
            <div className="w-16 h-16 bg-red-600/15 text-red-400 border border-dashed border-red-500/45 rounded-2xl flex items-center justify-center mx-auto gap-1">
              <Scissors className="w-6 h-6" />
              <Lock className="w-5 h-5 text-purple-300" />
            </div>
            <div className="space-y-2">
              <h3 className="text-base font-black text-[#f7f1eb]">الفصل مقطوع ومغلق مؤقتاً</h3>
              <p className="text-xs text-[#bba698] leading-relaxed">
                هذا الفصل مغلق حالياً، وسيُفتح تلقائياً للمشاهدة بعد فترة.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowLockedDialog(false);
                  setSelectedLockedChapter(null);
                }}
                className="btn-crimson w-full py-2.5 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                إغلاق النافذة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Chapter Download Modal */}
      {showBulkDownloadModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          dir="rtl"
          onClick={() => setShowBulkDownloadModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#18171c] border border-white/[0.1] rounded-3xl max-w-lg w-full p-5 sm:p-6 text-right space-y-5 shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-400">
                  <DownloadCloud className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">تحميل الفصول</h3>
                  <p className="text-[11px] text-zinc-400">اختر صيغة الحفظ والفصول المطلوبة</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkDownloadModal(false)}
                className="p-2 rounded-xl bg-[#111015] hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step 1: Save Format (Device vs ZIP) */}
            <div className="space-y-2">
              <span className="text-xs font-extrabold text-zinc-300 block">1. طريقة الحفظ</span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSetDownloadMode('app')}
                  className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex items-start gap-3 ${
                    downloadMode === 'app'
                      ? 'bg-red-600/15 border-red-500/60 text-white'
                      : 'bg-[#121116] border-white/[0.07] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      downloadMode === 'app' ? 'bg-red-600 text-white' : 'bg-[#1d1c22] text-zinc-400'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black">على الجهاز</div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                      حفظ داخل التطبيق دون إنترنت
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSetDownloadMode('zip')}
                  className={`p-3.5 rounded-2xl border text-right transition-all cursor-pointer flex items-start gap-3 ${
                    downloadMode === 'zip'
                      ? 'bg-red-600/15 border-red-500/60 text-white'
                      : 'bg-[#121116] border-white/[0.07] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      downloadMode === 'zip' ? 'bg-red-600 text-white' : 'bg-[#1d1c22] text-zinc-400'
                    }`}
                  >
                    <FileArchive className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black">ملف ZIP</div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                      تنزيل ملف مضغوط إلى ملفاتك
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Step 2: Chapter Selection Mode */}
            <div className="space-y-3">
              <span className="text-xs font-extrabold text-zinc-300 block">2. اختيار الفصول</span>

              <div className="grid grid-cols-3 gap-1.5 bg-[#111015] p-1 rounded-xl border border-white/[0.07]">
                {[
                  { id: 'single' as const, label: 'فصل واحد' },
                  { id: 'range' as const, label: 'مجموعة فصول' },
                  { id: 'all' as const, label: 'جميع الفصول' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDownloadScope(opt.id)}
                    className={`py-2 px-2 rounded-lg text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                      downloadScope === opt.id
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Scope: Single Chapter Picker */}
              {downloadScope === 'single' && (
                <div className="space-y-2.5">
                  {availableChaptersForRange.length > 6 && (
                    <div className="relative">
                      <input
                        type="text"
                        value={downloadChapterSearch}
                        onChange={(e) => setDownloadChapterSearch(e.target.value)}
                        placeholder="ابحث برقم أو اسم الفصل..."
                        className="w-full bg-[#111015] border border-white/[0.08] rounded-xl py-2 px-3 pr-8 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500"
                      />
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-2.5" />
                    </div>
                  )}

                  <div className="max-h-52 overflow-y-auto space-y-1.5 pl-1">
                    {availableChaptersForRange
                      .filter(
                        (ch) =>
                          !downloadChapterSearch.trim() ||
                          (ch.title || '').toLowerCase().includes(downloadChapterSearch.toLowerCase()) ||
                          String(ch.chapterNumber).includes(downloadChapterSearch.trim())
                      )
                      .map((ch) => {
                        const isSelected = selectedSingleChapterId === ch.id;
                        const alreadySaved = downloadedChapterIds.has(ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => setSelectedSingleChapterId(ch.id)}
                            className={`w-full px-3 py-2.5 rounded-xl border text-right flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-red-600/15 border-red-500/60 text-white'
                                : 'bg-[#121116] border-white/[0.06] text-zinc-300 hover:bg-[#1c1b22]'
                            }`}
                          >
                            <span className="text-xs font-bold truncate tabular-nums">
                              {ch.title || `الفصل ${ch.chapterNumber}`}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {alreadySaved && downloadMode === 'app' && (
                                <span className="text-[10px] text-purple-300 font-bold">محمل</span>
                              )}
                              <div
                                className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                  isSelected
                                    ? 'bg-red-600 border-red-400 text-white'
                                    : 'border-zinc-600'
                                }`}
                              >
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Scope: Range Picker */}
              {downloadScope === 'range' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-zinc-400 block">من الفصل:</label>
                      <select
                        value={bulkStartChapterId}
                        onChange={(e) => setBulkStartChapterId(e.target.value)}
                        className="w-full bg-[#111015] border border-white/[0.08] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-red-500 font-bold"
                      >
                        {availableChaptersForRange.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.title || `الفصل ${ch.chapterNumber}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-zinc-400 block">إلى الفصل:</label>
                      <select
                        value={bulkEndChapterId}
                        onChange={(e) => setBulkEndChapterId(e.target.value)}
                        className="w-full bg-[#111015] border border-white/[0.08] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-red-500 font-bold"
                      >
                        {availableChaptersForRange.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.title || `الفصل ${ch.chapterNumber}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(() => {
                    const startIdx = availableChaptersForRange.findIndex((c) => c.id === bulkStartChapterId);
                    const endIdx = availableChaptersForRange.findIndex((c) => c.id === bulkEndChapterId);
                    if (startIdx === -1 || endIdx === -1) return null;
                    const minIdx = Math.min(startIdx, endIdx);
                    const maxIdx = Math.max(startIdx, endIdx);
                    const count = maxIdx - minIdx + 1;
                    const toDownloadCount =
                      downloadMode === 'zip'
                        ? count
                        : availableChaptersForRange
                            .slice(minIdx, maxIdx + 1)
                            .filter((c) => !downloadedChapterIds.has(c.id)).length;

                    return (
                      <div className="bg-[#121116] border border-white/[0.07] rounded-xl p-3 text-xs text-zinc-300 flex items-center justify-between">
                        <span>عدد الفصول المحددة:</span>
                        <span className="font-black text-white tabular-nums">
                          {toDownloadCount} فصل {downloadMode === 'zip' ? '(ZIP)' : '(جديد)'}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Scope: All Chapters */}
              {downloadScope === 'all' && (
                <div className="bg-[#121116] border border-white/[0.07] rounded-2xl p-4 text-xs text-zinc-300 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span>إجمالي الفصول المتاحة:</span>
                    <span className="font-black text-white tabular-nums">
                      {availableChaptersForRange.length} فصل
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {downloadMode === 'zip'
                      ? 'سيتم تجميع كافة الفصول في ملف ZIP واحد وتنزيله مباشرة.'
                      : 'سيتم حفظ كافة الفصول غير المحملة داخل تخزين التطبيق على جهازك.'}
                  </p>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="pt-1 flex gap-3">
              <button
                type="button"
                onClick={handleStartUnifiedDownload}
                className="btn-crimson flex-1 py-2.5 text-white rounded-xl text-xs sm:text-sm font-extrabold cursor-pointer flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>بدء التحميل</span>
              </button>
              <button
                type="button"
                onClick={() => setShowBulkDownloadModal(false)}
                className="px-5 py-2.5 rounded-xl bg-[#111015] hover:bg-[#222028] border border-white/[0.08] text-zinc-300 text-xs font-bold cursor-pointer transition-colors"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Download Progress Overlay */}
      {isDownloadingAll && (
        <div className="fixed bottom-14 left-6 z-50 surface-panel rounded-2xl p-4 shadow-2xl max-w-sm w-full space-y-3" dir="rtl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-[#f7f1eb]">تحميل الفصول دفعة واحدة...</span>
            <span className="text-[10px] text-purple-300 font-mono font-bold tabular-nums">
              {downloadAllProgress.currentChapter} / {downloadAllProgress.totalChapters}
            </span>
          </div>
          
          <div className="space-y-1">
            <p className="text-[11px] text-[#bba698] truncate text-right">جاري تحميل: <span className="text-white font-bold">{downloadAllProgress.chapterTitle}</span></p>
            <p className="text-[10px] text-[#bba698] text-right">{downloadAllProgress.currentProgress}</p>
          </div>

          <div className="w-full bg-[#070507] rounded-full h-1.5 overflow-hidden border border-[#a86c48]/20">
            <div 
              className="bg-red-600 h-full transition-all duration-300"
              style={{ width: `${(downloadAllProgress.currentChapter / downloadAllProgress.totalChapters) * 100}%` }}
            />
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                if ((window as any)._cancelBulkDownload) {
                  (window as any)._cancelBulkDownload();
                }
              }}
              className="btn-brown w-full py-1.5 rounded-xl text-[10px] font-bold cursor-pointer"
            >
              إلغاء التحميل
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
