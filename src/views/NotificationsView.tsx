import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Bell,
  BellOff,
  BookOpen,
  Tv,
  Newspaper,
  Sparkles,
  CheckCheck,
  RefreshCw,
  Loader2,
  BookmarkPlus,
  ChevronLeft,
  Trash2,
  X,
} from 'lucide-react';
import { SiteThemeMode } from '../utils/sitePreferences';
import { Chapter, Manhua, ReadingListItem } from '../types';
import {
  ChapterNotificationItem,
  EpisodeNotificationItem,
  NewWorkNotificationItem,
  NotificationsBundle,
  SiteNewsItem,
} from '../utils/notificationsService';

interface NotificationsViewProps {
  bundle: NotificationsBundle | null;
  loading: boolean;
  readingList: ReadingListItem[];
  onRefresh: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: (ids: string[]) => void;
  onOpenWork: (item: NewWorkNotificationItem) => void;
  onOpenChapter: (manhua: Manhua, chapter: Chapter, notifId: string) => void;
  onOpenEpisode: (
    animeUrl: string,
    episodeUrl: string,
    epNum: number,
    animeTitle: string,
    notifId: string
  ) => void;
  onNavigateBrowse: (view: 'home' | 'library' | 'anime' | 'mylist') => void;
  onBack: () => void;
  showAnime?: boolean;
  showManhwa?: boolean;
  showForeignManhwa?: boolean;
  enableNewWorkNotifications?: boolean;
  onToggleNewWorkNotifications?: () => void;
  onDeleteNotification?: (id: string) => void;
  onDeleteAllNotifications?: (ids: string[]) => void;
  themeMode?: SiteThemeMode;
}

type NotificationsTab = 'newWorks' | 'chapters' | 'episodes' | 'news';

export default function NotificationsView({
  bundle,
  loading,
  readingList,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onOpenWork,
  onOpenChapter,
  onOpenEpisode,
  onNavigateBrowse,
  onBack,
  showAnime = true,
  showManhwa = true,
  showForeignManhwa = true,
  enableNewWorkNotifications = true,
  onToggleNewWorkNotifications,
  onDeleteNotification,
  onDeleteAllNotifications,
  themeMode = 'default',
}: NotificationsViewProps) {
  const isLight = themeMode === 'light';
  const [activeTab, setActiveTab] = useState<NotificationsTab>(() => {
    if (
      enableNewWorkNotifications &&
      bundle &&
      bundle.newWorks.some((w) => w.isUnread)
    ) {
      return 'newWorks';
    }
    if (showManhwa) return 'chapters';
    if (showAnime) return 'episodes';
    return 'news';
  });
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const newWorks = enableNewWorkNotifications
    ? (bundle?.newWorks || []).filter((w) => {
        if (w.kind === 'anime') return showAnime;
        return showManhwa;
      })
    : [];
  const chapters = showManhwa
    ? (bundle?.chapters || []).filter((c) => {
        if (showForeignManhwa) return true;
        const src = (c.manhuaShell?.sourceId || '').toLowerCase();
        return src !== 'lunarmanga' && src !== 'webtoons';
      })
    : [];
  const episodes = showAnime ? bundle?.episodes || [] : [];
  const news = bundle?.news || [];

  const unreadNewWorksCount = newWorks.filter((w) => w.isUnread).length;
  const unreadChaptersCount = chapters.filter((c) => c.isUnread).length;
  const unreadEpisodesCount = episodes.filter((e) => e.isUnread).length;
  const unreadNewsCount = news.filter((n) => n.isUnread).length;
  const totalUnread =
    unreadNewWorksCount + unreadChaptersCount + unreadEpisodesCount + unreadNewsCount;

  const savedManhuaCount = showManhwa
    ? readingList.filter(
        (i) => i.workType !== 'novel' && i.workType !== 'anime' && i.sourceId !== 'anime'
      ).length
    : 0;
  const savedAnimeCount = showAnime
    ? readingList.filter(
        (i) => i.workType === 'anime' || i.sourceId === 'anime'
      ).length
    : 0;

  const allNotificationIds = [
    ...newWorks.map((w) => w.id),
    ...chapters.map((c) => c.id),
    ...episodes.map((e) => e.id),
    ...news.map((n) => n.id),
  ];

  const tabs: {
    id: NotificationsTab;
    label: string;
    total: number;
    unread: number;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    ...(showAnime || showManhwa
      ? [
          {
            id: 'newWorks' as const,
            label: 'أعمال جديدة',
            total: newWorks.length,
            unread: unreadNewWorksCount,
            icon: Sparkles,
          },
        ]
      : []),
    ...(showManhwa
      ? [
          {
            id: 'chapters' as const,
            label: 'آخر الفصول',
            total: chapters.length,
            unread: unreadChaptersCount,
            icon: BookOpen,
          },
        ]
      : []),
    ...(showAnime
      ? [
          {
            id: 'episodes' as const,
            label: 'آخر الحلقات',
            total: episodes.length,
            unread: unreadEpisodesCount,
            icon: Tv,
          },
        ]
      : []),
    {
      id: 'news' as const,
      label: 'أخبار الموقع',
      total: news.length,
      unread: unreadNewsCount,
      icon: Newspaper,
    },
  ];

  const effectiveTab: NotificationsTab = tabs.some((t) => t.id === activeTab)
    ? activeTab
    : tabs[0]?.id || 'news';

  const renderChapterRow = (item: ChapterNotificationItem) => {
    const coverBroken = failedCovers[item.id] || !item.coverUrl;
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenChapter(item.manhuaShell, item.chapterObj, item.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenChapter(item.manhuaShell, item.chapterObj, item.id);
          }
        }}
        className={`w-full text-right flex items-center justify-between gap-3.5 px-4 py-3.5 rounded-2xl border transition-all cursor-pointer group ${
          isLight
            ? item.isUnread
              ? 'bg-red-50/70 hover:bg-red-50 border-red-300'
              : 'bg-white hover:bg-slate-50 border-slate-200'
            : item.isUnread
              ? 'bg-[#1a1314] hover:bg-[#23191b] border-red-500/40'
              : 'bg-[#131012] hover:bg-[#1a1618] border-white/[0.06]'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="w-12 h-16 rounded-lg overflow-hidden bg-[#0a0809] border border-white/[0.08] shrink-0 flex items-center justify-center">
            {!coverBroken ? (
              <img
                src={item.coverUrl}
                alt={item.manhuaTitle}
                className="w-full h-full object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedCovers((prev) => ({ ...prev, [item.id]: true }))
                }
              />
            ) : (
              <BookOpen className="w-5 h-5 text-red-400/50" />
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3
                className="text-xs sm:text-sm font-black text-[#f7f1eb] group-hover:text-red-400 transition-colors truncate"
                dir="auto"
              >
                {item.manhuaTitle}
              </h3>
              {item.isUnread && (
                <span className="text-[10px] font-extrabold text-red-400 shrink-0">
                  جديد
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#e2d4c8] tabular-nums">
              <span className={`font-bold ${isLight ? 'text-red-600' : 'text-red-300'}`}>
                {item.chapterTitle}
              </span>
              <span aria-hidden="true" className="text-[#bba698]/50">
                ·
              </span>
              <span className="text-[#bba698]">{item.timeLabel}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 text-xs font-bold text-[#bba698]">
          <span className="hidden sm:inline group-hover:text-red-400 transition-colors">
            قراءة الفصل
          </span>
          <ChevronLeft className="w-4 h-4 text-red-400" />
          {onDeleteNotification && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNotification(item.id);
              }}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                isLight
                  ? 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                  : 'text-[#bba698]/65 hover:text-red-400 hover:bg-red-500/15'
              }`}
              title="حذف الإشعار"
              aria-label="حذف الإشعار"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderNewWorkRow = (item: NewWorkNotificationItem) => {
    const coverBroken = failedCovers[item.id] || !item.coverUrl;
    const isAnime = item.kind === 'anime';
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenWork(item)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenWork(item);
          }
        }}
        className={`w-full text-right flex items-center justify-between gap-3.5 px-4 py-3.5 rounded-2xl border transition-all cursor-pointer group ${
          isLight
            ? item.isUnread
              ? isAnime
                ? 'bg-purple-50/75 hover:bg-purple-50 border-purple-300'
                : 'bg-red-50/75 hover:bg-red-50 border-red-300'
              : 'bg-white hover:bg-slate-50 border-slate-200'
            : item.isUnread
              ? isAnime
                ? 'bg-[#17121b] hover:bg-[#1f1826] border-purple-500/45'
                : 'bg-[#1a1314] hover:bg-[#23191b] border-red-500/45'
              : 'bg-[#131012] hover:bg-[#1a1618] border-white/[0.06]'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="w-12 h-16 rounded-lg overflow-hidden bg-[#0a0809] border border-white/[0.08] shrink-0 flex items-center justify-center">
            {!coverBroken ? (
              <img
                src={item.coverUrl}
                alt={item.title}
                className="w-full h-full object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedCovers((prev) => ({ ...prev, [item.id]: true }))
                }
              />
            ) : isAnime ? (
              <Tv className="w-5 h-5 text-purple-300/50" />
            ) : (
              <BookOpen className="w-5 h-5 text-red-400/50" />
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3
                className={`text-xs sm:text-sm font-black text-[#f7f1eb] transition-colors truncate ${
                  isAnime ? 'group-hover:text-purple-400' : 'group-hover:text-red-400'
                }`}
                dir="auto"
              >
                {item.title}
              </h3>
              {item.isUnread && (
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-amber-400 shrink-0">
                  <Sparkles className="w-3 h-3" />
                  <span>عمل جديد</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#e2d4c8] tabular-nums">
              <span
                className={`font-bold ${
                  isAnime
                    ? isLight
                      ? 'text-purple-700'
                      : 'text-purple-300'
                    : isLight
                      ? 'text-red-600'
                      : 'text-red-300'
                }`}
              >
                {isAnime ? 'أنمي جديد' : 'مانهوا جديدة'}
              </span>
              {item.latestLabel && (
                <>
                  <span aria-hidden="true" className="text-[#bba698]/50">
                    ·
                  </span>
                  <span className="text-[#e2d4c8]">{item.latestLabel}</span>
                </>
              )}
              <span aria-hidden="true" className="text-[#bba698]/50">
                ·
              </span>
              <span className="text-[#bba698]">{item.timeLabel}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 text-xs font-bold text-[#bba698]">
          <span className="hidden sm:inline">عرض العمل</span>
          <ChevronLeft className={`w-4 h-4 ${isAnime ? 'text-purple-400' : 'text-red-400'}`} />
          {onDeleteNotification && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNotification(item.id);
              }}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                isLight
                  ? 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                  : 'text-[#bba698]/65 hover:text-red-400 hover:bg-red-500/15'
              }`}
              title="حذف الإشعار"
              aria-label="حذف الإشعار"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderEpisodeRow = (item: EpisodeNotificationItem) => {
    const coverBroken = failedCovers[item.id] || !item.coverUrl;
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        onClick={() =>
          onOpenEpisode(
            item.animeUrl,
            item.episodeUrl,
            item.episodeNumber,
            item.animeTitle,
            item.id
          )
        }
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenEpisode(
              item.animeUrl,
              item.episodeUrl,
              item.episodeNumber,
              item.animeTitle,
              item.id
            );
          }
        }}
        className={`w-full text-right flex items-center justify-between gap-3.5 px-4 py-3.5 rounded-2xl border transition-all cursor-pointer group ${
          isLight
            ? item.isUnread
              ? 'bg-purple-50/75 hover:bg-purple-50 border-purple-300'
              : 'bg-white hover:bg-slate-50 border-slate-200'
            : item.isUnread
              ? 'bg-[#17121b] hover:bg-[#1f1826] border-purple-500/40'
              : 'bg-[#131015] hover:bg-[#19151d] border-white/[0.06]'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="w-12 h-16 rounded-lg overflow-hidden bg-[#0a0809] border border-white/[0.08] shrink-0 flex items-center justify-center">
            {!coverBroken ? (
              <img
                src={item.coverUrl}
                alt={item.animeTitle}
                className="w-full h-full object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedCovers((prev) => ({ ...prev, [item.id]: true }))
                }
              />
            ) : (
              <Tv className="w-5 h-5 text-purple-300/50" />
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3
                className="text-xs sm:text-sm font-black text-[#f7f1eb] group-hover:text-purple-400 transition-colors truncate"
                dir="auto"
              >
                {item.animeTitle}
              </h3>
              {item.isUnread && (
                <span className="text-[10px] font-extrabold text-purple-400 shrink-0">
                  جديد
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#e2d4c8] tabular-nums">
              <span className={`font-bold ${isLight ? 'text-purple-700' : 'text-purple-200'}`}>
                {item.episodeTitle}
              </span>
              <span aria-hidden="true" className="text-[#bba698]/50">
                ·
              </span>
              <span className="text-[#bba698]">{item.timeLabel}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 text-xs font-bold text-[#bba698]">
          <span className="hidden sm:inline">مشاهدة الحلقة</span>
          <ChevronLeft className="w-4 h-4 text-purple-400" />
          {onDeleteNotification && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNotification(item.id);
              }}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                isLight
                  ? 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                  : 'text-[#bba698]/65 hover:text-red-400 hover:bg-red-500/15'
              }`}
              title="حذف الإشعار"
              aria-label="حذف الإشعار"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderNewsRow = (item: SiteNewsItem) => (
    <div
      key={item.id}
      role="button"
      tabIndex={0}
      onClick={() => onMarkRead(item.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onMarkRead(item.id);
        }
      }}
      className={`w-full text-right p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer space-y-2 ${
        isLight
          ? item.isUnread
            ? 'bg-amber-50/75 hover:bg-amber-50 border-amber-300'
            : 'bg-white hover:bg-slate-50 border-slate-200'
          : item.isUnread
            ? 'bg-[#1a1312] hover:bg-[#221918] border-amber-500/35'
            : 'bg-[#131012] hover:bg-[#191517] border-white/[0.06]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-bold text-[#bba698]">
          <span className={isLight ? 'text-amber-700' : 'text-amber-300'}>
            {item.categoryLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{item.dateLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          {item.isUnread ? (
            <span className={`text-[11px] font-extrabold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
              إشعار غير مقروء
            </span>
          ) : (
            <span className="text-[11px] font-medium text-[#bba698]/60">مقروء</span>
          )}
          {onDeleteNotification && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNotification(item.id);
              }}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight
                  ? 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                  : 'text-[#bba698]/65 hover:text-red-400 hover:bg-red-500/15'
              }`}
              title="حذف الإشعار"
              aria-label="حذف الإشعار"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <h3 className="text-sm sm:text-base font-black text-[#f7f1eb] leading-snug">
        {item.title}
      </h3>
      <p className="text-xs sm:text-sm text-[#c7b5a8] leading-relaxed">
        {item.summary}
      </p>
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="max-w-5xl mx-auto space-y-5 pb-24 text-right"
      dir="rtl"
      id="notifications-page-view"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#a86c48]/20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[#bba698] hover:text-[#f7f1eb] hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            id="notifications-back-btn"
          >
            <ArrowRight className="w-4 h-4 text-red-500" />
            <span>رجوع</span>
          </button>

          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-red-400 shrink-0" />
            <h1 className="text-xl sm:text-2xl font-black text-[#f7f1eb]">
              الإشعارات
            </h1>
            <span className="text-xs font-bold text-[#bba698] tabular-nums">
              · {totalUnread > 0 ? `${totalUnread} غير مقروء` : 'الكل مقروء'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors ${
              isLight
                ? 'bg-white hover:bg-slate-100 border-slate-200 text-slate-900'
                : 'bg-[#191314] hover:bg-[#241b1c] border-white/[0.08] text-[#f7f1eb]'
            }`}
            id="notifications-refresh-btn"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-red-400" />
            )}
            <span>تحديث</span>
          </button>

          {totalUnread > 0 && (
            <button
              type="button"
              onClick={() => onMarkAllRead(allNotificationIds)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                isLight
                  ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700'
                  : 'bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/35 text-emerald-300'
              }`}
              id="notifications-mark-all-btn"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>تحديد الكل كمقروء</span>
            </button>
          )}

          {onDeleteAllNotifications && allNotificationIds.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmDeleteAll(true)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                isLight
                  ? 'bg-red-50 hover:bg-red-100 border-red-200 text-red-700'
                  : 'bg-red-600/15 hover:bg-red-600/25 border-red-500/35 text-red-300'
              }`}
              id="notifications-delete-all-btn"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف الإشعارات</span>
            </button>
          )}
        </div>
      </div>

      {/* Control Strip: Toggle New Released Works Notifications (keeps Favorites/MyList Chapters & Episodes active) */}
      {(showAnime || showManhwa) && onToggleNewWorkNotifications && (
        <div
          className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isLight
              ? 'bg-white border-slate-200 shadow-xs'
              : 'bg-[#141013] border-white/[0.07]'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              {enableNewWorkNotifications ? (
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <BellOff className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <p className="text-xs sm:text-sm font-black text-[#f7f1eb]">
                إشعارات الأعمال الجديدة التي تصدر
              </p>
            </div>
            <p className="text-[11px] sm:text-xs text-[#bba698] leading-relaxed">
              إيقاف هذا الخيار يمنع إشعارات نزول الأعمال الجديدة فقط، ولا يؤثر على إشعارات الفصول والحلقات للأنمي والمانهوا المحفوظة في قائمتك / المفضلة.
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleNewWorkNotifications}
            role="switch"
            aria-checked={enableNewWorkNotifications}
            id="notifications-toggle-newworks-btn"
            className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              enableNewWorkNotifications
                ? isLight
                  ? 'bg-red-50 hover:bg-red-100 border-red-200 text-red-700'
                  : 'bg-red-600/15 hover:bg-red-600/25 border-red-500/35 text-red-300'
                : isLight
                  ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white'
                  : 'bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-400/40 text-emerald-300'
            }`}
          >
            {enableNewWorkNotifications ? (
              <>
                <BellOff className="w-3.5 h-3.5" />
                <span>إيقاف إشعارات الأعمال الجديدة</span>
              </>
            ) : (
              <>
                <Bell className="w-3.5 h-3.5" />
                <span>تفعيل إشعارات الأعمال الجديدة</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* 3 Section Tabs: Latest Chapters | Latest Episodes | Site News */}
      <div
        role="tablist"
        aria-label="أقسام الإشعارات"
        className="flex items-center gap-2 sm:gap-4 border-b border-white/[0.08] overflow-x-auto no-scrollbar"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              id={`notifications-tab-${tab.id}`}
              className={`relative min-h-[44px] px-3 py-2.5 text-xs sm:text-sm font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive
                  ? 'text-[#f7f1eb]'
                  : 'text-[#bba698]/75 hover:text-[#f7f1eb]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-red-400' : 'text-[#bba698]/60'
                }`}
              />
              <span>{tab.label}</span>
              <span className="text-[11px] font-bold text-[#bba698] tabular-nums">
                ({tab.unread > 0 ? tab.unread : tab.total})
              </span>
              {isActive && (
                <motion.span
                  layoutId="notifications-tab-underline"
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-0 h-[3px] bg-gradient-to-l from-red-500 via-rose-400 to-purple-500 rounded-t-full"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Section Body */}
      {loading && !bundle && effectiveTab !== 'news' ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
          <p className="text-xs sm:text-sm text-[#bba698]">
            جاري فحص أحدث الفصول والحلقات لأعمال قائمتك...
          </p>
        </div>
      ) : effectiveTab === 'newWorks' ? (
        <section className="space-y-3" aria-label="الأعمال الجديدة المضافة">
          <div className="flex items-center justify-between text-xs text-[#bba698]">
            <span>
              يتم هنا رصد الأعمال الجديدة (أنمي ومانهوا) فور نزولها على المنصة تلقائياً.
            </span>
            <button
              type="button"
              onClick={() => onNavigateBrowse('home')}
              className="text-red-400 hover:text-red-300 font-bold cursor-pointer whitespace-nowrap"
            >
              الرئيسية
            </button>
          </div>

          {!enableNewWorkNotifications ? (
            <div
              className={`rounded-2xl border py-14 px-4 text-center space-y-4 ${
                isLight
                  ? 'bg-white border-slate-200'
                  : 'bg-[#131012] border-white/[0.07]'
              }`}
            >
              <BellOff className="w-10 h-10 text-red-400/80 mx-auto" />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-base font-black text-[#f7f1eb]">
                  إشعارات الأعمال الجديدة متوقفة حالياً
                </h2>
                <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed">
                  تم إيقاف تنبيهات الأعمال الجديدة التي تصدر تلقائياً، بينما تستمر إشعارات الفصول والحلقات للأعمال المضافة إلى قائمتك والمفضلة بشكل طبيعي.
                </p>
              </div>
              {onToggleNewWorkNotifications && (
                <button
                  type="button"
                  onClick={onToggleNewWorkNotifications}
                  className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  إعادة تفعيل إشعارات الأعمال الجديدة
                </button>
              )}
            </div>
          ) : newWorks.length === 0 ? (
            <div
              className={`rounded-2xl border py-16 px-4 text-center space-y-4 ${
                isLight
                  ? 'bg-white border-slate-200'
                  : 'bg-[#131012] border-white/[0.07]'
              }`}
            >
              <Sparkles className="w-10 h-10 text-amber-300/75 mx-auto" />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-base font-black text-[#f7f1eb]">
                  لا توجد أعمال جديدة مكتشفة حالياً
                </h2>
                <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed">
                  سيقوم النظام تلقائياً بإشعارك هنا فور نزول أي عمل أنمي أو مانهوا جديد.
                </p>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                فحص الآن
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">{newWorks.map(renderNewWorkRow)}</div>
          )}
        </section>
      ) : effectiveTab === 'chapters' ? (
        <section className="space-y-3" aria-label="آخر الفصول لأعمال قائمتك">
          <div className="flex items-center justify-between text-xs text-[#bba698]">
            <span>
              تظهر هنا أحدث الفصول للأعمال المحفوظة في قائمتك فقط.
            </span>
            <button
              type="button"
              onClick={() => onNavigateBrowse('mylist')}
              className="text-red-400 hover:text-red-300 font-bold cursor-pointer whitespace-nowrap"
            >
              إدارة قائمتي ({savedManhuaCount})
            </button>
          </div>

          {chapters.length === 0 ? (
            <div
              className={`rounded-2xl border py-16 px-4 text-center space-y-4 ${
                isLight
                  ? 'bg-white border-slate-200'
                  : 'bg-[#131012] border-white/[0.07]'
              }`}
            >
              <BookmarkPlus className="w-10 h-10 text-red-400/75 mx-auto" />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-base font-black text-[#f7f1eb]">
                  {savedManhuaCount === 0
                    ? 'لم تضف أي مانهوا إلى قائمتك بعد'
                    : 'لا توجد فصول جديدة مكتشفة حالياً'}
                </h2>
                <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed">
                  {savedManhuaCount === 0
                    ? 'أضف أعمال المانهوا التي تتابعها إلى قائمتك لتصلك إشعارات نزول الفصول الجديدة هنا فور توفرها.'
                    : 'جميع فصول المانهوا في قائمتك محدثة حتى الآن، أو يمكنك الضغط على تحديث لإعادة الفحص.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateBrowse('library')}
                className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                تصفح المكتبة
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">{chapters.map(renderChapterRow)}</div>
          )}
        </section>
      ) : effectiveTab === 'episodes' ? (
        <section className="space-y-3" aria-label="آخر الحلقات لأعمال قائمتك">
          <div className="flex items-center justify-between text-xs text-[#bba698]">
            <span>
              تظهر هنا أحدث الحلقات لمسلسلات الأنمي المحفوظة في قائمتك فقط.
            </span>
            <button
              type="button"
              onClick={() => onNavigateBrowse('mylist')}
              className="text-purple-400 hover:text-purple-300 font-bold cursor-pointer whitespace-nowrap"
            >
              الأنمي المحفوظ ({savedAnimeCount})
            </button>
          </div>

          {episodes.length === 0 ? (
            <div
              className={`rounded-2xl border py-16 px-4 text-center space-y-4 ${
                isLight
                  ? 'bg-white border-slate-200'
                  : 'bg-[#131015] border-white/[0.07]'
              }`}
            >
              <Tv className="w-10 h-10 text-purple-300/75 mx-auto" />
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-base font-black text-[#f7f1eb]">
                  {savedAnimeCount === 0
                    ? 'لم تضف أي أنمي إلى قائمتك بعد'
                    : 'لا توجد حلقات جديدة مكتشفة حالياً'}
                </h2>
                <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed">
                  {savedAnimeCount === 0
                    ? 'افتح أي أنمي وأضفه إلى قائمتك حتى تصلك إشعارات الحلقات الجديدة هنا وتتمكن من مشاهدتها مباشرة.'
                    : 'جميع حلقات الأنمي المحفوظة في قائمتك محدثة حتى الآن.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateBrowse('anime')}
                className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                تصفح قسم الأنمي
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">{episodes.map(renderEpisodeRow)}</div>
          )}
        </section>
      ) : (
        <section className="space-y-3" aria-label="أخبار الموقع والتحديثات">
          <p className="text-xs text-[#bba698]">
            أحدث أخبار المنصة والتحسينات المضافة لتجربة القراءة والمشاهدة.
          </p>
          {news.length === 0 ? (
            <div
              className={`rounded-2xl border py-14 px-4 text-center space-y-2 ${
                isLight
                  ? 'bg-white border-slate-200'
                  : 'bg-[#131012] border-white/[0.07]'
              }`}
            >
              <Newspaper className="w-9 h-9 text-amber-400/70 mx-auto" />
              <p className="text-sm font-black text-[#f7f1eb]">لا توجد أخبار حالياً</p>
            </div>
          ) : (
            <div className="space-y-3">{news.map(renderNewsRow)}</div>
          )}
        </section>
      )}

      {/* Delete All Notifications Confirmation Dialog */}
      <AnimatePresence>
        {confirmDeleteAll && onDeleteAllNotifications && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4"
            dir="rtl"
          >
            <div
              onClick={() => setConfirmDeleteAll(false)}
              className="fixed inset-0 bg-black/75 cursor-pointer"
            />
            <div
              className={`relative z-10 w-full max-w-md rounded-3xl border p-6 space-y-5 text-center shadow-2xl ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-900'
                  : 'surface-panel text-[#f7f1eb]'
              }`}
              id="notifications-delete-confirm-modal"
            >
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                className="absolute top-4 left-4 p-1.5 rounded-full text-[#bba698] hover:text-red-400 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="mx-auto w-12 h-12 rounded-2xl bg-red-600/15 border border-red-500/35 flex items-center justify-center">
                <Trash2 className="w-6 h-6 text-red-400" />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-lg font-black text-[#f7f1eb]">
                  حذف جميع الإشعارات
                </h3>
                <p className="text-xs sm:text-sm text-[#bba698] leading-relaxed">
                  هل تريد حذف جميع الإشعارات الحالية ({allNotificationIds.length} إشعار)؟ ستصلك مستقبلاً الإشعارات الجديدة فقط عند صدور فصول أو حلقات جديدة.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="btn-brown py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAllNotifications(allNotificationIds);
                    setConfirmDeleteAll(false);
                  }}
                  className="btn-crimson py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                  id="notifications-confirm-delete-all-btn"
                >
                  حذف الإشعارات
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
