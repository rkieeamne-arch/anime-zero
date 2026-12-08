import { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  ArrowRight,
  Star,
  Calendar,
  Play,
  Film,
  Layers,
  Eye,
  ArrowUpDown,
  Search,
  Loader2,
  Tv,
  AlertCircle,
  Download,
  Copy,
  Check,
  X,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { Anime, Episode, Manhua, ReadingListItem } from '../types';
import {
  fetchAnimeDetails,
  fetchEpisodeDownloads,
  resolveDownloadLinkToken,
  EpisodeDownloadLink,
} from '../utils/animeScraper';
import EpisodeDownloadWarningModal, {
  isCleanAdFreeHost,
} from '../components/EpisodeDownloadWarningModal';
import AddToListPicker, { ListStatusType } from '../components/AddToListPicker';
import WorkCommentsSection from '../components/WorkCommentsSection';

interface AnimeDetailsViewProps {
  key?: string;
  animeUrl: string;
  onBack: () => void;
  onSelectEpisode: (
    animeUrl: string,
    episodeUrl: string,
    epNum: number,
    animeTitle: string
  ) => void;
  readingList?: ReadingListItem[];
  onAddAnimeToList?: (anime: Anime, listType: ListStatusType) => Promise<void>;
  onRemoveFromList?: (manhuaId: string) => Promise<void>;
  firebaseUser?: FirebaseUser | null;
  isAdmin?: boolean;
  profileDisplayName?: string;
  profileAvatarUrl?: string;
  onGoogleLogin?: () => Promise<void>;
}

const formatCompactNumber = (num?: number) => {
  if (!num || num <= 0) return '—';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
};

export default function AnimeDetailsView({
  animeUrl,
  onBack,
  onSelectEpisode,
  readingList = [],
  onAddAnimeToList,
  onRemoveFromList,
  firebaseUser = null,
  isAdmin = false,
  profileDisplayName,
  profileAvatarUrl,
  onGoogleLogin,
}: AnimeDetailsViewProps) {
  const [anime, setAnime] = useState<Anime | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [episodesQuery, setEpisodesQuery] = useState('');
  const [isAscending, setIsAscending] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [downloadModalEp, setDownloadModalEp] = useState<Episode | null>(null);
  const [modalDownloads, setModalDownloads] = useState<EpisodeDownloadLink[]>([]);
  const [modalDownloadsLoading, setModalDownloadsLoading] = useState(false);
  const [modalQualityFilter, setModalQualityFilter] = useState('الكل');
  const [resolvingModalIdx, setResolvingModalIdx] = useState<number | null>(null);
  const [copiedModalIdx, setCopiedModalIdx] = useState<number | null>(null);
  const [pendingModalDownload, setPendingModalDownload] = useState<EpisodeDownloadLink | null>(null);

  const ratingKey = `az_user_rating_anime_${animeUrl}`;

  const [userRating, setUserRating] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(ratingKey);
      return saved ? Number(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      const savedRating = localStorage.getItem(ratingKey);
      setUserRating(savedRating ? Number(savedRating) || 0 : 0);
    } catch {}
  }, [ratingKey]);

  const handleSetRating = (stars: number) => {
    const next = userRating === stars ? 0 : stars;
    setUserRating(next);
    try {
      localStorage.setItem(ratingKey, String(next));
    } catch {}
  };

  const loadDetails = async () => {
    setLoading(true);
    setError(null);
    setCoverFailed(false);
    try {
      const details = await fetchAnimeDetails(animeUrl);
      if (details) {
        setAnime(details);
      } else {
        setError('تعذر جلب تفاصيل الأنمي حالياً. يرجى المحاولة مرة أخرى.');
      }
    } catch (err) {
      console.error(err);
      setError('حدث خطأ أثناء تحميل بيانات الأنمي.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails();
  }, [animeUrl]);

  const openEpisodeDownloadModal = async (ep: Episode, force = false) => {
    setDownloadModalEp(ep);
    setModalDownloadsLoading(true);
    setModalDownloads([]);
    setModalQualityFilter('الكل');
    setResolvingModalIdx(null);
    setCopiedModalIdx(null);
    setPendingModalDownload(null);
    try {
      const links = await fetchEpisodeDownloads(ep.id, force);
      setModalDownloads(links);
    } catch (err) {
      console.error('Failed to fetch episode downloads:', err);
    } finally {
      setModalDownloadsLoading(false);
    }
  };

  const handleResolveLazyModalDownload = async (idx: number) => {
    const item = modalDownloads[idx];
    if (!item?.lazyToken) return;
    setResolvingModalIdx(idx);
    try {
      const resolvedUrl = await resolveDownloadLinkToken(
        item.lazyToken.episodeUrl,
        item.lazyToken.epId,
        item.lazyToken.token
      );
      if (resolvedUrl) {
        setModalDownloads((prev) =>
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
      setResolvingModalIdx(null);
    }
  };

  const handleCopyModalDownloadUrl = (url: string, idx: number) => {
    if (!url || url.startsWith('lazy://') || typeof navigator === 'undefined') return;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedModalIdx(idx);
      window.setTimeout(() => {
        setCopiedModalIdx((curr) => (curr === idx ? null : curr));
      }, 1800);
    }).catch(() => {});
  };

  // Stable Manhua-compatible shell so AddToListPicker integrates Anime into My List & Notifications
  const listShellId = useMemo(
    () => `anime-${anime?.id || encodeURIComponent(animeUrl)}`,
    [anime?.id, animeUrl]
  );

  const animeAsListShell: Manhua = useMemo(
    () => ({
      id: listShellId,
      title: anime?.title || '',
      coverUrl: anime?.coverUrl || '',
      description: anime?.description || '',
      categories: anime?.categories || [],
      chapters: [],
      sourceId: 'anime',
      sourceUrl: animeUrl,
      workType: 'anime',
    }),
    [listShellId, anime, animeUrl]
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4 text-center" dir="rtl">
        <Loader2 className="w-11 h-11 text-red-500 animate-spin" />
        <p className="text-[#bba698] text-sm">جاري جلب تفاصيل وحلقات الأنمي...</p>
      </div>
    );
  }

  if (error || !anime) {
    return (
      <div className="max-w-md mx-auto text-center py-20 px-4 space-y-5" dir="rtl">
        <div className="w-16 h-16 bg-red-600/15 border border-red-500/35 rounded-2xl flex items-center justify-center mx-auto text-red-400">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-black text-[#f7f1eb]">تعذر تحميل الأنمي</h2>
        <p className="text-xs text-[#bba698] leading-relaxed">
          {error || 'لم نتمكن من العثور على هذا الأنمي.'}
        </p>
        <div className="pt-2 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={loadDetails}
            className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
          <button
            type="button"
            onClick={onBack}
            className="btn-brown px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            العودة
          </button>
        </div>
      </div>
    );
  }

  const filteredEpisodes = anime.episodes.filter(
    (ep) =>
      ep.title.toLowerCase().includes(episodesQuery.toLowerCase()) ||
      ep.episodeNumber.toString().includes(episodesQuery)
  );

  const sortedEpisodes = [...filteredEpisodes].sort((a, b) =>
    isAscending ? a.episodeNumber - b.episodeNumber : b.episodeNumber - a.episodeNumber
  );

  const ascEpisodes = [...anime.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber);
  const firstEpisode = ascEpisodes[0];

  const cleanDesc = (anime.description || '').replace(/\s+/g, ' ').trim();
  const hasRealDesc =
    Boolean(cleanDesc) &&
    !/^(?:-|—|–|\?|؟|0|غير معروف|غير محدد|غير متوفر|لم تتم اضافة القصة|لم تتم إضافة القصة|لا توجد قصة|لا يوجد قصة|لا يوجد وصف|قريبا|قريباً)$/i.test(
      cleanDesc
    );

  // Clean unboxed metadata parts (zero static pills)
  const metaParts: string[] = [];
  if (anime.status) metaParts.push(anime.status);
  if (anime.season) metaParts.push(anime.season);
  if (anime.episodeDuration) metaParts.push(anime.episodeDuration);

  const statsStrip = (
    <div className="space-y-2.5">
      <div className="grid grid-cols-4 gap-2">
        <div className="rounded-xl bg-[#18171c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
          <span className="text-[11px] font-bold text-[#e5e5ea] tabular-nums">
            {anime.rating && anime.rating > 0 ? anime.rating.toFixed(1) : '—'}
          </span>
        </div>

        <div className="rounded-xl bg-[#18171c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Tv className="w-3.5 h-3.5 text-red-400" />
          <span className="text-[11px] font-bold text-[#e5e5ea] truncate max-w-full px-0.5">
            {anime.animeType || 'أنمي'}
          </span>
        </div>

        <div className="rounded-xl bg-[#18171c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Layers className="w-3.5 h-3.5 text-purple-300" />
          <span className="text-[11px] font-bold text-[#e5e5ea] tabular-nums">
            {anime.episodes.length}
          </span>
        </div>

        <div className="rounded-xl bg-[#18171c] border border-white/[0.07] py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center">
          <Calendar className="w-3.5 h-3.5 text-[#bba698]" />
          <span className="text-[11px] font-bold text-[#e5e5ea] tabular-nums">
            {anime.releaseYear || '—'}
          </span>
        </div>
      </div>

      {/* User Star Rating */}
      <div className="rounded-xl bg-[#18171c] border border-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => handleSetRating(star)}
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

      {/* Primary Watch Action + Add to My List */}
      <div className="flex items-center gap-2">
        {firstEpisode && (
          <button
            type="button"
            onClick={() =>
              onSelectEpisode(
                animeUrl,
                firstEpisode.id,
                firstEpisode.episodeNumber,
                anime.title
              )
            }
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span className="truncate">
              {firstEpisode.title || `مشاهدة الحلقة ${firstEpisode.episodeNumber}`}
            </span>
          </button>
        )}

        {onAddAnimeToList && onRemoveFromList && (
          <AddToListPicker
            user={null}
            manhua={animeAsListShell}
            readingList={readingList}
            onAddToList={async (_shell, type) => {
              await onAddAnimeToList(anime, type);
            }}
            onRemoveFromList={onRemoveFromList}
            useBookmarkIcon
            buttonClassName={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              readingList.some((r) => r.manhuaId === listShellId)
                ? 'bg-purple-600 border-purple-400/50 text-white'
                : 'bg-[#18171c] hover:bg-[#232128] border-white/[0.1] text-white'
            }`}
          />
        )}
      </div>
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.25 }}
      className="space-y-5 pb-20 text-right"
      dir="rtl"
    >
      {/* Back button */}
      <div className="flex justify-start">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowRight className="w-4 h-4 text-red-500" />
          <span>رجوع</span>
        </button>
      </div>

      {/* Main Layout: Sidebar & Content Side-by-Side */}
      <div className="grid grid-cols-1 md:grid-cols-[245px_minmax(0,1fr)] lg:grid-cols-[270px_minmax(0,1fr)] gap-6 items-start">
        {/* Desktop/Tablet Sidebar Column */}
        <aside className="hidden md:block space-y-3 w-full">
          <div className="az-sheen-layer group relative aspect-[2/3] rounded-xl overflow-hidden bg-[#141418] border border-white/[0.1] hover:border-red-500/45 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.9)] transition-all duration-300">
            {anime.coverUrl && !coverFailed ? (
              <img
                src={anime.coverUrl}
                alt={anime.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
                onError={() => setCoverFailed(true)}
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-zinc-400 p-4 text-center">
                <Film className="w-12 h-12 text-red-500/40 mb-2" />
                <span className="text-xs font-bold">{anime.title}</span>
              </div>
            )}
          </div>

          {statsStrip}
        </aside>

        {/* Mobile Compact Header Row (Poster beside Details) */}
        <div className="md:hidden space-y-3">
          <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3.5 items-start">
            <div className="relative aspect-[2/3] rounded-xl overflow-hidden bg-[#141418] border border-white/[0.08] shadow-xl">
              {anime.coverUrl && !coverFailed ? (
                <img
                  src={anime.coverUrl}
                  alt={anime.title}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setCoverFailed(true)}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-zinc-400 p-2 text-center">
                  <Film className="w-8 h-8 text-red-500/40 mb-1" />
                  <span className="text-[10px] font-bold line-clamp-2">{anime.title}</span>
                </div>
              )}
            </div>

            <div className="space-y-2 min-w-0 pt-0.5">
              <h1 className="text-base font-black text-white leading-snug break-words" dir="auto">
                {anime.title}
              </h1>

              {metaParts.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-red-300">
                  {metaParts.map((part, i) => (
                    <span key={part} className="inline-flex items-center gap-2">
                      {i > 0 && (
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                      )}
                      <span>{part}</span>
                    </span>
                  ))}
                </div>
              )}

              {anime.categories && anime.categories.length > 0 && (
                <div className="text-[11px] text-[#bba698] leading-relaxed">
                  {anime.categories.slice(0, 6).join(' · ')}
                </div>
              )}

              {hasRealDesc && (
                <p className="text-[11px] text-zinc-300 leading-relaxed line-clamp-4">
                  {cleanDesc}
                </p>
              )}
            </div>
          </div>

          {statsStrip}
        </div>

        {/* Main Content Column: Story & Info + Episodes Grid */}
        <div className="space-y-5 min-w-0">
          {/* Desktop/Tablet Clean Header & Synopsis */}
          <section className="hidden md:block rounded-2xl bg-[#18171c] border border-white/[0.07] p-6 space-y-3.5">
            <div className="space-y-1.5">
              <h1 className="text-2xl lg:text-3xl font-black text-white leading-tight break-words" dir="auto">
                {anime.title}
              </h1>
              {anime.englishTitle && anime.englishTitle !== anime.title && (
                <p className="text-xs text-zinc-400 font-mono break-words" dir="ltr">
                  {anime.englishTitle}
                </p>
              )}
            </div>

            {(metaParts.length > 0 || (anime.categories && anime.categories.length > 0)) && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#bba698]">
                {metaParts.map((part, i) => (
                  <span key={part} className="inline-flex items-center gap-2.5 text-red-300 font-bold">
                    {i > 0 && (
                      <span aria-hidden="true" className="text-zinc-600 font-normal">
                        ·
                      </span>
                    )}
                    <span>{part}</span>
                  </span>
                ))}
                {metaParts.length > 0 && anime.categories && anime.categories.length > 0 && (
                  <span aria-hidden="true" className="text-zinc-600">
                    /
                  </span>
                )}
                {anime.categories && anime.categories.length > 0 && (
                  <span>{anime.categories.join(' · ')}</span>
                )}
              </div>
            )}

            {hasRealDesc && (
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed pt-1 border-t border-white/[0.06]">
                {cleanDesc}
              </p>
            )}
          </section>

          {/* Episodes List */}
          <section className="rounded-2xl bg-[#18171c] border border-white/[0.07] p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/[0.07] pb-3.5">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">الحلقات</h2>
                <span className="text-xs text-zinc-400 tabular-nums">
                  ({anime.episodes.length})
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-52">
                  <input
                    type="text"
                    placeholder="ابحث برقم الحلقة..."
                    value={episodesQuery}
                    onChange={(e) => setEpisodesQuery(e.target.value)}
                    className="w-full min-h-[44px] bg-[#111015] border border-white/[0.08] text-xs text-white placeholder-zinc-500 rounded-xl py-2 px-3 pr-8 focus:outline-none focus:border-red-500 transition-colors"
                  />
                  <Search className="absolute right-2.5 top-3.5 w-3.5 h-3.5 text-zinc-500" />
                </div>

                <button
                  type="button"
                  onClick={() => setIsAscending(!isAscending)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#111015] hover:bg-[#222028] border border-white/[0.08] text-zinc-200 cursor-pointer flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-red-400" />
                  <span>{isAscending ? 'الأقدم' : 'الأحدث'}</span>
                </button>
              </div>
            </div>

            {sortedEpisodes.length === 0 ? (
              <div className="text-center py-14 text-zinc-400 text-xs">
                لا توجد حلقات متاحة مطابقة لبحثك.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                {sortedEpisodes.map((ep) => {
                  const maxEpNum = anime.episodes.reduce((m, x) => Math.max(m, x.episodeNumber || 0), 0);
                  const isNewestEp = maxEpNum > 0 && ep.episodeNumber >= maxEpNum - 1;
                  return (
                    <div
                      key={ep.id}
                      className={`az-sheen-layer min-h-[54px] rounded-xl flex items-stretch justify-between gap-1.5 group transition-all duration-200 hover:-translate-y-0.5 border overflow-hidden ${
                        isNewestEp
                          ? 'az-fresh-card bg-gradient-to-l from-red-950/30 via-[#141219] to-purple-950/20 border-red-500/45 hover:bg-[#1e1c24]'
                          : 'bg-[#121116] hover:bg-[#1e1c24] border-white/[0.06] hover:border-red-500/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onSelectEpisode(animeUrl, ep.id, ep.episodeNumber, anime.title)
                        }
                        className="flex-1 min-w-0 p-2.5 sm:p-3 flex items-center justify-between gap-2 text-right cursor-pointer relative z-10"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-all duration-200 ${
                              isNewestEp
                                ? 'bg-red-950/40 border-red-500/45'
                                : 'bg-[#1c1a20] border-white/[0.06] group-hover:border-red-500/40'
                            }`}
                          >
                            <Play className="w-3.5 h-3.5 text-red-500 fill-current" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-white group-hover:text-red-400 transition-colors truncate tabular-nums">
                              {ep.title || `الحلقة ${ep.episodeNumber}`}
                            </div>
                            <div className="text-[10px] sm:text-[11px] text-zinc-400 truncate mt-0.5 tabular-nums">
                              {ep.releaseDate || `الحلقة ${ep.episodeNumber}`}
                            </div>
                          </div>
                        </div>

                        {ep.views && ep.views > 0 ? (
                          <span className="hidden sm:inline-flex items-center gap-1 shrink-0 text-[11px] text-zinc-400 tabular-nums">
                            <Eye className="w-3 h-3" />
                            <span>{formatCompactNumber(ep.views)}</span>
                          </span>
                        ) : null}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEpisodeDownloadModal(ep)}
                        title={`تحميل ${ep.title || `الحلقة ${ep.episodeNumber}`}`}
                        aria-label={`تحميل ${ep.title || `الحلقة ${ep.episodeNumber}`}`}
                        className="w-11 shrink-0 border-r border-white/[0.06] bg-white/[0.02] hover:bg-red-600/20 text-zinc-400 hover:text-red-300 flex items-center justify-center cursor-pointer transition-colors relative z-10"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <WorkCommentsSection
            workKind="anime"
            workId={anime.id}
            workTitle={anime.title}
            workSourceUrl={animeUrl}
            firebaseUser={firebaseUser}
            isAdmin={isAdmin}
            profileDisplayName={profileDisplayName}
            profileAvatarUrl={profileAvatarUrl}
            onGoogleLogin={onGoogleLogin}
          />
        </div>
      </div>

      {/* Individual Episode Download Links Modal */}
      {downloadModalEp && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDownloadModalEp(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`روابط تحميل ${downloadModalEp.title}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-[#151319] border border-[#a86c48]/35 shadow-2xl overflow-hidden text-right"
            dir="rtl"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-red-400 text-xs font-bold">
                  <Download className="w-3.5 h-3.5" />
                  <span>روابط تحميل الحلقة</span>
                </div>
                <h3 className="text-sm sm:text-base font-black text-white truncate mt-0.5">
                  {anime.title} · {downloadModalEp.title || `الحلقة ${downloadModalEp.episodeNumber}`}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setDownloadModalEp(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 max-h-[68vh] overflow-y-auto space-y-3.5">
              {modalDownloadsLoading ? (
                <div className="flex flex-col items-center justify-center py-10 gap-3 text-xs text-[#bba698]">
                  <Loader2 className="w-7 h-7 text-red-500 animate-spin" />
                  <span>جاري جلب روابط تحميل هذه الحلقة...</span>
                </div>
              ) : modalDownloads.length === 0 ? (
                <div className="text-center py-8 space-y-3">
                  <p className="text-xs text-zinc-400">
                    لم يتم العثور على روابط تحميل مباشرة لهذه الحلقة حالياً.
                  </p>
                  <button
                    type="button"
                    onClick={() => openEpisodeDownloadModal(downloadModalEp, true)}
                    className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    إعادة المحاولة
                  </button>
                </div>
              ) : (
                <>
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

                  {(() => {
                    const modalQualities = Array.from(
                      new Set(modalDownloads.map((d) => d.quality).filter(Boolean))
                    );
                    if (modalQualities.length <= 1) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 pb-1">
                        {['الكل', ...modalQualities].map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setModalQualityFilter(q)}
                            className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                              modalQualityFilter === q
                                ? 'bg-red-600 text-white'
                                : 'bg-[#100f14] text-[#bba698] hover:text-white border border-white/[0.08]'
                            }`}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    );
                  })()}

                  <div className="space-y-2">
                    {modalDownloads
                      .filter(
                        (d) =>
                          modalQualityFilter === 'الكل' || d.quality === modalQualityFilter
                      )
                      .map((dl) => {
                        const actualIdx = modalDownloads.indexOf(dl);
                        const isLazy = dl.url.startsWith('lazy://');
                        const isResolving = resolvingModalIdx === actualIdx;
                        const isCopied = copiedModalIdx === actualIdx;
                        const isClean = isCleanAdFreeHost(dl);

                        return (
                          <div
                            key={`${dl.serverName}-${dl.quality}-${actualIdx}`}
                            className={`rounded-xl bg-[#100f14] border px-3.5 py-2.5 flex items-center justify-between gap-2.5 ${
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
                                  onClick={() => handleCopyModalDownloadUrl(dl.url, actualIdx)}
                                  title="نسخ الرابط"
                                  aria-label={`نسخ رابط ${dl.serverName}`}
                                  className="w-9 h-9 rounded-lg bg-[#191720] hover:bg-[#25222f] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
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
                                  onClick={() => handleResolveLazyModalDownload(actualIdx)}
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
                                  onClick={() => setPendingModalDownload(dl)}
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
                </>
              )}
            </div>

            <div className="px-5 py-3 border-t border-white/[0.07] bg-[#100f14] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const target = downloadModalEp;
                  setDownloadModalEp(null);
                  onSelectEpisode(animeUrl, target.id, target.episodeNumber, anime.title);
                }}
                className="min-h-[38px] btn-brown px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-red-400 fill-current" />
                <span>مشاهدة الحلقة</span>
              </button>

              <button
                type="button"
                onClick={() => setDownloadModalEp(null)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      <EpisodeDownloadWarningModal
        link={pendingModalDownload}
        allLinks={modalDownloads}
        onClose={() => setPendingModalDownload(null)}
        onSwitchLink={(alt) => setPendingModalDownload(alt)}
      />
    </motion.div>
  );
}
