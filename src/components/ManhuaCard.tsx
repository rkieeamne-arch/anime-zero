import React from 'react';
import { Star, Eye, BookOpen } from 'lucide-react';
import { Manhua, UserProfile, ReadingListItem } from '../types';
import AddToListPicker from './AddToListPicker';
import FavoriteButton from './FavoriteButton';

interface ManhuaCardProps {
  key?: React.Key | string;
  manhua: Manhua;
  onSelect: (id: string) => void;
  user?: UserProfile | null;
  readingList?: ReadingListItem[];
  onAddToList?: (manhua: Manhua, type: 'favorite' | 'reading' | 'plan') => Promise<void>;
  onRemoveFromList?: (manhuaId: string) => Promise<void>;
  onNavigate?: (view: any) => void;
}

export default function ManhuaCard({ 
  manhua, 
  onSelect,
  user = null,
  readingList = [],
  onAddToList,
  onRemoveFromList,
  onNavigate
}: ManhuaCardProps) {
  // Format views to look attractive (e.g., 1.2M or 520K)
  const formatViews = (views: number) => {
    if (views >= 1000000) {
      return (views / 1000000).toFixed(1) + ' مليون';
    }
    if (views >= 1000) {
      return (views / 1000).toFixed(0) + ' ألف';
    }
    return views.toString();
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'مستمر':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
      case 'مكتمل':
        return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
      case 'متوقف مؤقتاً':
        return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
      default:
        return 'bg-zinc-500/10 text-zinc-400 border-zinc-500/30';
    }
  };

  return (
    <div 
      onClick={() => onSelect(manhua.id)}
      className="manhwa-card group rounded-2xl overflow-hidden cursor-pointer flex flex-col h-full"
      id={`manhua-card-${manhua.id}`}
    >
      {/* Cover Image container with badges */}
      <div className="az-sheen-layer relative aspect-[2/3] overflow-hidden bg-[#070507]">
        <img 
          src={manhua.coverUrl || undefined} 
          alt={manhua.title}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
        
        {/* Dark vignette gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#070507] via-transparent to-transparent opacity-80" />
        <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-red-600/25 via-purple-600/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

        {/* Status badge top-left */}
        {manhua.status && (
          <div className={`absolute top-2 left-2 px-2 py-1 rounded-lg text-[9px] font-bold border ${getStatusColor(manhua.status)}`}>
            {manhua.status}
          </div>
        )}

        {/* Favorite quick toggle top-right */}
        {onAddToList && onRemoveFromList && (
          <div className="absolute top-2 right-2 z-10" onClick={(e) => e.stopPropagation()}>
            <FavoriteButton
              work={manhua}
              readingList={readingList}
              onAddToList={onAddToList}
              onRemoveFromList={onRemoveFromList}
              variant="icon"
              size="sm"
            />
          </div>
        )}

        {/* Add to list trigger bottom-left */}
        {onAddToList && onRemoveFromList && (
          <div className="absolute bottom-2 left-2 z-10" onClick={(e) => e.stopPropagation()}>
            <AddToListPicker
              user={user}
              manhua={manhua}
              readingList={readingList}
              onAddToList={onAddToList}
              onRemoveFromList={onRemoveFromList}
              onNavigate={onNavigate}
            />
          </div>
        )}
      </div>

      {/* Details info */}
      <div className="p-3 flex-1 flex flex-col justify-between">
        <div className="space-y-1">
          <h3 className="font-bold text-sm text-slate-100 group-hover:text-blue-400 transition-colors line-clamp-2">
            {manhua.title}
          </h3>
          {manhua.englishTitle && (
            <p className="text-[10px] text-slate-500 truncate font-mono">
              {manhua.englishTitle}
            </p>
          )}
        </div>

        {/* Categories row */}
        <div className="flex flex-wrap gap-1 mt-2 mb-1.5 overflow-hidden max-h-5">
          {manhua.categories.slice(0, 2).map((cat) => (
            <span 
              key={cat}
              className="text-[9px] bg-slate-950 text-slate-400 px-1.5 py-0.5 rounded-md border border-slate-800"
            >
              {cat}
            </span>
          ))}
        </div>

        {/* Chapters count footer info */}
        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
          <span className="flex items-center gap-0.5">
            <BookOpen className="w-3 h-3 text-slate-500" />
            <span>{manhua.chapters.length > 0 ? `${manhua.chapters.length} فصول` : (manhua.latestChapter || 'غير محدد')}</span>
          </span>
          <span className="text-slate-500 font-mono">
            {manhua.releaseYear ? manhua.releaseYear : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
