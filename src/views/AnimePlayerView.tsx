import { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Tv,
  Server,
  Play,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Check,
  Loader2,
  AlertCircle,
  Search,
  Download,
  Copy,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchWatchServers,
  fetchEpisodeDownloads,
  fetchAnimeDetails,
  normalizeAnimeSourceUrl,
  resolveWatchServerToken,
  resolveDownloadLinkToken,
  ResolvedWatchServer,
  EpisodeDownloadLink,
} from '../utils/animeScraper';
import EpisodeDownloadWarningModal, {
  isCleanAdFreeHost,
} from '../components/EpisodeDownloadWarningModal';
import { Anime } from '../types';

interface AnimePlayerViewProps {
  key?: string;
  animeUrl: string;
  episodeUrl: string;
  episodeNumber: number;
  animeTitle: string;
  onBack: () => void;
  onNavigateEpisode: (episodeUrl: string, epNum: number) => void;
  user?: any;
  onEpisodeWatched?: () => void;
}

export default function AnimePlayerView({
  animeUrl,
  episodeUrl,
  episodeNumber,
  animeTitle,
  onBack,
  onNavigateEpisode,
  onEpisodeWatched,
}: AnimePlayerViewProps) {
  const [servers, setServers] = useState<ResolvedWatchServer[]>([]);
  const [activeServer, setActiveServer] = useState<ResolvedWatchServer | null>(null);
  const [isServerMenuOpen, setIsServerMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [resolvingServer, setResolvingServer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);
  const [fullAnime, setFullAnime] = useState<Anime | null>(null);
  const [episodeFilter, setEpisodeFilter] = useState('');
  const [downloadLinks, setDownloadLinks] = useState<EpisodeDownloadLink[]>([]);
  const [isDownloadsOpen, setIsDownloadsOpen] = useState(false);
  const [downloadsLoading, setDownloadsLoading] = useState(false);
  const [downloadsLoadedUrl, setDownloadsLoadedUrl] = useState<string | null>(null);
  const [downloadsReloadSeed, setDownloadsReloadSeed] = useState(0);
  const [resolvingDownloadIdx, setResolvingDownloadIdx] = useState<number | null>(null);
  const [activeQualityFilter, setActiveQualityFilter] = useState<string>('الكل');
  const [copiedDownloadIdx, setCopiedDownloadIdx] = useState<number | null>(null);
  const [pendingDownload, setPendingDownload] = useState<EpisodeDownloadLink | null>(null);

  const serverMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (serverMenuRef.current && !serverMenuRef.current.contains(e.target as Node)) {
        setIsServerMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsServerMenuOpen(false);
    };
    if (isServerMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEsc);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isServerMenuOpen]);

  useEffect(() => {
    async function loadServers() {
      setLoading(true);
      setError(null);
      setServers([]);
      setActiveServer(null);
      setIsServerMenuOpen(false);

      const rawWatchUrl = normalizeAnimeSourceUrl(episodeUrl);
      if (!rawWatchUrl) {
        setError('رابط الحلقة غير صالح.');
        setLoading(false);
        return;
      }

      try {
        const parsedServers = await fetchWatchServers(rawWatchUrl);
        if (parsedServers && parsedServers.length > 0) {
          setServers(parsedServers);
          setActiveServer(parsedServers[0]);
          onEpisodeWatched?.();
        } else {
          setError('تعذر جلب سيرفرات المشاهدة لهذه الحلقة حالياً.');
        }
      } catch (err) {
        console.error(err);
        setError('حدث خطأ أثناء الاتصال بخوادم المشاهدة.');
      } finally {
        setLoading(false);
      }
    }
    loadServers();
  }, [episodeUrl, retrySeed]);

  useEffect(() => {
    setIsDownloadsOpen(false);
    setDownloadLinks([]);
    setDownloadsLoadedUrl(null);
    setActiveQualityFilter('الكل');
    setResolvingDownloadIdx(null);
    setCopiedDownloadIdx(null);
    setPendingDownload(null);
  }, [episodeUrl]);

  useEffect(() => {
    if (!isDownloadsOpen) return;
    const rawEpUrl = normalizeAnimeSourceUrl(episodeUrl);
    if (!rawEpUrl) return;
    if (downloadsLoadedUrl === rawEpUrl && downloadsReloadSeed === 0) return;

    let active = true;
    async function loadEpisodeDownloads() {
      setDownloadsLoading(true);
      try {
        const links = await fetchEpisodeDownloads(rawEpUrl, downloadsReloadSeed > 0);
        if (active) {
          setDownloadLinks(links);
          setDownloadsLoadedUrl(rawEpUrl);
        }
      } catch (err) {
        console.error('Failed to load episode downloads:', err);
      } finally {
        if (active) setDownloadsLoading(false);
      }
    }
    loadEpisodeDownloads();
    return () => {
      active = false;
    };
  }, [isDownloadsOpen, episodeUrl, downloadsLoadedUrl, downloadsReloadSeed]);

  useEffect(() => {
    async function loadFullAnime() {
      if (!animeUrl) return;
      try {
        const details = await fetchAnimeDetails(animeUrl);
        if (details) {
          setFullAnime(details);
        }
      } catch (e) {
        console.error('Failed to load full anime details for player navigation:', e);
      }
    }
    loadFullAnime();
  }, [animeUrl]);

  const handleSelectServer = async (srv: ResolvedWatchServer, idx: number) => {
    setIsServerMenuOpen(false);

    if (!srv.url.startsWith('lazy://')) {
      setActiveServer(srv);
      return;
    }
    if (!srv.lazyToken) return;

    setResolvingServer(true);
    try {
      const resolvedUrl = await resolveWatchServerToken(
        srv.lazyToken.episodeUrl,
        srv.lazyToken.epId,
        srv.lazyToken.token
      );
      if (resolvedUrl) {
        const updatedSrv: ResolvedWatchServer = {
          name: srv.name,
          quality: srv.quality,
          url: resolvedUrl,
        };
        setServers((prev) => prev.map((item, i) => (i === idx ? updatedSrv : item)));
        setActiveServer(updatedSrv);
      }
    } finally {
      setResolvingServer(false);
    }
  };

  const handleNavigateEpisode = (direction: 'prev' | 'next') => {
    if (!fullAnime || fullAnime.episodes.length === 0) return;

    const currentIdx = fullAnime.episodes.findIndex(
      (ep) => ep.episodeNumber === episodeNumber || ep.id === episodeUrl
    );
    if (currentIdx === -1) return;

    const targetIdx = direction === 'prev' ? currentIdx - 1 : currentIdx + 1;
    if (targetIdx >= 0 && targetIdx < fullAnime.episodes.length) {
      const targetEp = fullAnime.episodes[targetIdx];
      onNavigateEpisode(targetEp.id, targetEp.episodeNumber);
    }
  };

  const handleResolveLazyDownload = async (idx: number) => {
    const item = downloadLinks[idx];
    if (!item?.lazyToken) return;
    setResolvingDownloadIdx(idx);
    try {
      const resolvedUrl = await resolveDownloadLinkToken(
        item.lazyToken.episodeUrl,
        item.lazyToken.epId,
        item.lazyToken.token
      );
      if (resolvedUrl) {
        setDownloadLinks((prev) =>
          prev.map((row, rowIdx) =>
            rowIdx === idx
              ? {
                  serverName: row.serverName,
                  quality: row.quality,
                  language: row.language,
                  url: resolvedUrl,
                }
              : row
          )
        );
      }
    } finally {
      setResolvingDownloadIdx(null);
    }
  };

  const handleCopyDownloadUrl = (url: string, idx: number) => {
    if (!url || url.startsWith('lazy://') || typeof navigator === 'undefined') return;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedDownloadIdx(idx);
      window.setTimeout(() => {
        setCopiedDownloadIdx((curr) => (curr === idx ? null : curr));
      }, 1800);
    }).catch(() => {});
  };

  const downloadQualities = Array.from(
    new Set(downloadLinks.map((d) => d.quality).filter(Boolean))
  );
  const filteredDownloadLinks = downloadLinks.filter(
    (d) => activeQualityFilter === 'الكل' || d.quality === activeQualityFilter
  );

  const currentIdx = fullAnime
    ? fullAnime.episodes.findIndex(
        (ep) => ep.id === episodeUrl || ep.episodeNumber === episodeNumber
      )
    : -1;
  const currentEpisodeObj =
    fullAnime && currentIdx !== -1 ? fullAnime.episodes[currentIdx] : undefined;
  const currentEpisodeLabel = currentEpisodeObj?.title || `الحلقة ${episodeNumber}`;
  const hasPrev = Boolean(fullAnime && currentIdx > 0);
  const hasNext = Boolean(
    fullAnime && currentIdx !== -1 && currentIdx < fullAnime.episodes.length - 1
  );

  const filteredEpisodes = (fullAnime?.episodes || []).filter(
    (ep) =>
      !episodeFilter.trim() ||
      ep.title.toLowerCase().includes(episodeFilter.toLowerCase()) ||
      String(ep.episodeNumber).includes(episodeFilter.trim())
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="max-w-5xl mx-auto space-y-5 pb-20 text-right"
      dir="rtl"
      id="anime-player-view"
    >
      {/* Top Bar: Back + Title + Current Episode */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-white/[0.08]">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] btn-brown flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowRight className="w-4 h-4" />
          <span>تفاصيل الأنمي</span>
        </button>

        <div className="min-w-0 text-right space-y-0.5">
          <div className="flex items-center justify-end sm:justify-start gap-1.5 text-[11px] text-red-400 font-bold">
            <Tv className="w-3.5 h-3.5" />
            <span>مشاهدة مباشرة</span>
          </div>
          <h1
            className="text-sm sm:text-lg font-black text-[#f7f1eb] truncate max-w-[75vw] sm:max-w-xl"
            dir="auto"
          >
            {animeTitle} <span className="text-[#bba698] font-normal">·</span>{' '}
            <span className="text-red-400">{currentEpisodeLabel}</span>
          </h1>
        </div>
      </div>

      {/* Video Player Frame (No Cinema Mode Overlay) */}
      <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[#a86c48]/30 shadow-2xl flex items-center justify-center">
        {loading || resolvingServer ? (
          <div className="flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-10 h-10 text-red-500 animate-spin" />
            <p className="text-xs text-[#bba698]">
              {resolvingServer ? 'جاري تجهيز السيرفر المختار...' : 'جاري تحميل مشغل الحلقة...'}
            </p>
          </div>
        ) : error ? (
          <div className="text-center p-6 space-y-4 max-w-sm">
            <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
            <p className="text-xs text-[#f7f1eb] leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={() => setRetrySeed((c) => c + 1)}
              className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : activeServer && !activeServer.url.startsWith('lazy://') ? (
          <iframe
            key={activeServer.url}
            src={activeServer.url}
            title={`${animeTitle} - ${currentEpisodeLabel}`}
            className="w-full h-full border-0"
            allowFullScreen
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
          />
        ) : null}
      </div>

      {/* Unified Control Strip: Servers Dropdown Menu + Prev/Next Episode Controls */}
      {!loading && !error && (
        <div className="rounded-2xl bg-[#18171c] border border-white/[0.08] p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Servers List Dropdown Menu */}
          <div className="relative" ref={serverMenuRef}>
            <button
              type="button"
              onClick={() => setIsServerMenuOpen((prev) => !prev)}
              aria-expanded={isServerMenuOpen}
              aria-haspopup="listbox"
              id="anime-server-dropdown-trigger"
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#111015] hover:bg-[#1f1d24] border border-purple-500/35 hover:border-purple-400/60 text-xs font-bold text-[#f7f1eb] flex items-center justify-between gap-3 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Server className="w-4 h-4 text-purple-300 shrink-0" />
                <span className="text-[#bba698]">السيرفر:</span>
                <span className="text-white font-extrabold truncate max-w-[160px]">
                  {activeServer?.name || 'اختر سيرفر'}
                </span>
                {activeServer?.quality && (
                  <span className="text-[11px] text-purple-300 tabular-nums">
                    ({activeServer.quality})
                  </span>
                )}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#bba698] shrink-0 transition-transform duration-150 ${
                  isServerMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isServerMenuOpen && (
              <div
                role="listbox"
                aria-label="قائمة سيرفرات المشاهدة"
                id="anime-server-dropdown-menu"
                className="absolute right-0 mt-2 w-full sm:w-72 max-h-64 overflow-y-auto rounded-2xl bg-[#131117] border border-[#a86c48]/35 shadow-2xl p-1.5 z-30 space-y-1"
              >
                <div className="px-3 py-1.5 text-[11px] font-bold text-[#bba698] border-b border-white/[0.06]">
                  قائمة السيرفرات المتاحة ({servers.length})
                </div>
                {servers.map((srv, idx) => {
                  const isActive =
                    activeServer?.name === srv.name && activeServer?.url === srv.url;
                  return (
                    <button
                      key={`${srv.name}-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      type="button"
                      onClick={() => handleSelectServer(srv, idx)}
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 text-right cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-red-600/20 text-white border border-red-500/40'
                          : 'text-[#e2d4c8] hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Play
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-red-400 fill-red-400' : 'text-purple-300'
                          }`}
                        />
                        <span className="truncate">{srv.name}</span>
                        {srv.quality && (
                          <span className="text-[10px] text-[#bba698] tabular-nums">
                            {srv.quality}
                          </span>
                        )}
                      </span>
                      {isActive && <Check className="w-4 h-4 text-red-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Prev / Current / Next Episode Controls */}
          <div className="flex items-center justify-between sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => handleNavigateEpisode('prev')}
              disabled={!hasPrev}
              className="min-h-[44px] btn-brown px-3.5 py-2 text-xs font-extrabold rounded-xl disabled:opacity-35 flex items-center gap-1.5 cursor-pointer disabled:pointer-events-none whitespace-nowrap"
            >
              <ChevronRight className="w-4 h-4" />
              <span>الحلقة السابقة</span>
            </button>

            <span className="hidden md:inline-block px-3 text-xs font-black text-[#f7f1eb] tabular-nums whitespace-nowrap">
              {currentEpisodeLabel}
            </span>

            <button
              type="button"
              onClick={() => handleNavigateEpisode('next')}
              disabled={!hasNext}
              className="min-h-[44px] btn-crimson px-3.5 py-2 text-xs font-extrabold rounded-xl disabled:opacity-35 flex items-center gap-1.5 cursor-pointer disabled:pointer-events-none whitespace-nowrap"
            >
              <span>الحلقة التالية</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Individual Episode Download Links Section (Opens & Closes cleanly per episode) */}
      <section
        id="episode-downloads-section"
        className="rounded-2xl bg-[#18171c] border border-white/[0.08] overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setIsDownloadsOpen((prev) => !prev)}
          aria-expanded={isDownloadsOpen}
          aria-controls="episode-downloads-panel"
          className="w-full min-h-[54px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors cursor-pointer text-right"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-red-600/15 border border-red-500/35 flex items-center justify-center shrink-0">
              <Download className="w-4 h-4 text-red-400" />
            </span>
            <span className="text-sm sm:text-base font-black text-white truncate">
              تحميل {currentEpisodeLabel}
            </span>
            {downloadsLoadedUrl && downloadLinks.length > 0 && (
              <span className="text-xs text-zinc-400 tabular-nums shrink-0">
                ({downloadLinks.length})
              </span>
            )}
          </span>

          <span className="flex items-center gap-2 text-xs font-bold text-[#bba698] shrink-0">
            <span>{isDownloadsOpen ? 'إغلاق' : 'عرض روابط التحميل'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                isDownloadsOpen ? 'rotate-180 text-red-400' : ''
              }`}
            />
          </span>
        </button>

        {isDownloadsOpen && (
          <div
            id="episode-downloads-panel"
            className="border-t border-white/[0.07] p-4 sm:p-5 space-y-3.5"
          >
            {/* Simple Ad Warning Advisory */}
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#f3e9df] leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                بعض روابط التنزيل تحتوي على إعلانات خارجة عن إرادة الموقع. أكثر الروابط نظافةً من الإعلانات (إن وُجدت في الحلقة) هي{' '}
                <span dir="ltr" className="font-mono font-bold text-emerald-300">
                  mediafire.com
                </span>{' '}
                و{' '}
                <span dir="ltr" className="font-mono font-bold text-emerald-300">
                  mega.nz
                </span>
                .
              </div>
            </div>

            {!downloadsLoading && downloadQualities.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {['الكل', ...downloadQualities].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setActiveQualityFilter(q)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      activeQualityFilter === q
                        ? 'bg-red-600 text-white'
                        : 'bg-[#111015] text-[#bba698] hover:text-white border border-white/[0.08]'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {downloadsLoading ? (
              <div className="flex items-center justify-center gap-2.5 py-6 text-xs text-[#bba698]">
                <Loader2 className="w-4 h-4 text-red-400 animate-spin" />
                <span>جاري استخراج روابط التحميل الخاصة بهذه الحلقة...</span>
              </div>
            ) : downloadLinks.length === 0 ? (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 py-3 text-xs text-zinc-400">
                <span>لم يتم العثور على روابط تحميل مباشرة لهذه الحلقة حالياً.</span>
                <button
                  type="button"
                  onClick={() => {
                    setDownloadsLoadedUrl(null);
                    setDownloadsReloadSeed((c) => c + 1);
                  }}
                  className="btn-brown px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  تحديث الروابط
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredDownloadLinks.map((dl) => {
                  const actualIdx = downloadLinks.indexOf(dl);
                  const isLazy = dl.url.startsWith('lazy://');
                  const isResolving = resolvingDownloadIdx === actualIdx;
                  const isCopied = copiedDownloadIdx === actualIdx;
                  const isClean = isCleanAdFreeHost(dl);

                  return (
                    <div
                      key={`${dl.serverName}-${dl.quality}-${actualIdx}`}
                      className={`rounded-xl bg-[#121116] border px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                        isClean
                          ? 'border-emerald-500/35 hover:border-emerald-400/60'
                          : 'border-white/[0.07] hover:border-red-500/40'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-extrabold text-white truncate" dir="ltr">
                            {dl.serverName}
                          </span>
                          {isClean && (
                            <ShieldCheck
                              className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                              aria-label="رابط نظيف من الإعلانات"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-[#bba698] truncate">
                          <span>{dl.quality}</span>
                          <span aria-hidden="true" className="mx-1.5 text-zinc-600">·</span>
                          <span>{dl.language}</span>
                          {isClean && (
                            <>
                              <span aria-hidden="true" className="mx-1.5 text-zinc-600">·</span>
                              <span className="text-emerald-400 font-bold">أنظف من الإعلانات</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isLazy && (
                          <button
                            type="button"
                            onClick={() => handleCopyDownloadUrl(dl.url, actualIdx)}
                            title="نسخ رابط التحميل"
                            aria-label={`نسخ رابط ${dl.serverName}`}
                            className="w-9 h-9 rounded-lg bg-[#1a1820] hover:bg-[#25222d] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}

                        {isLazy ? (
                          <button
                            type="button"
                            onClick={() => handleResolveLazyDownload(actualIdx)}
                            disabled={isResolving}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 text-purple-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            {isResolving ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            <span>{isResolving ? 'جاري التجهيز...' : 'تجهيز الرابط'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDownload(dl)}
                            className="min-h-[36px] btn-crimson px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>تحميل</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      <EpisodeDownloadWarningModal
        link={pendingDownload}
        allLinks={downloadLinks}
        onClose={() => setPendingDownload(null)}
        onSwitchLink={(alt) => setPendingDownload(alt)}
      />

      {/* Organized Episodes Grid directly on Watch Page */}
      {fullAnime && fullAnime.episodes.length > 0 && (
        <section className="rounded-2xl bg-[#18171c] border border-white/[0.08] p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/[0.07] pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white">حلقات الأنمي</h2>
              <span className="text-xs text-zinc-400 tabular-nums">
                ({fullAnime.episodes.length})
              </span>
            </div>

            {fullAnime.episodes.length > 8 && (
              <div className="relative w-full sm:w-52">
                <input
                  type="text"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="بحث برقم الحلقة..."
                  className="w-full min-h-[40px] bg-[#111015] border border-white/[0.08] rounded-xl py-1.5 px-3 pr-8 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500"
                />
                <Search className="absolute right-2.5 top-3 w-3.5 h-3.5 text-zinc-500" />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-0.5">
            {filteredEpisodes.map((ep) => {
              const isPlaying =
                ep.id === episodeUrl || ep.episodeNumber === episodeNumber;
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => onNavigateEpisode(ep.id, ep.episodeNumber)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-right text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isPlaying
                      ? 'bg-red-600/20 border-red-500/55 text-white'
                      : 'bg-[#121116] hover:bg-[#1e1c24] border-white/[0.06] text-[#e2d4c8]'
                  }`}
                >
                  <span className="truncate tabular-nums">
                    {ep.title || `الحلقة ${ep.episodeNumber}`}
                  </span>
                  <Play
                    className={`w-3 h-3 shrink-0 ${
                      isPlaying ? 'text-red-400 fill-red-400' : 'text-zinc-500'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </section>
      )}
    </motion.div>
  );
}
