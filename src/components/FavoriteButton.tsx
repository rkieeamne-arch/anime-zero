import React, { useState } from 'react';
import { Heart } from 'lucide-react';
import { Manhua, ReadingListItem } from '../types';

interface FavoriteButtonProps {
  work: Manhua | {
    id: string;
    title: string;
    coverUrl?: string;
    cover?: string;
    type?: string;
    sourceId?: string;
    sourceUrl?: string;
  };
  readingList?: ReadingListItem[];
  onAddToList?: (manhua: Manhua, type: 'favorite' | 'reading' | 'plan') => Promise<void>;
  onRemoveFromList?: (manhuaId: string) => Promise<void>;
  variant?: 'icon' | 'button' | 'badge';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  showCount?: boolean;
}

export default function FavoriteButton({
  work,
  readingList = [],
  onAddToList,
  onRemoveFromList,
  variant = 'icon',
  size = 'md',
  className = '',
}: FavoriteButtonProps) {
  const [animating, setAnimating] = useState(false);

  const isFavorited = readingList.some(
    (item) => item.manhuaId === work.id && item.listType === 'favorite'
  );

  const handleToggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    setAnimating(true);
    setTimeout(() => setAnimating(false), 350);

    if (isFavorited) {
      if (onRemoveFromList) {
        await onRemoveFromList(work.id);
      }
    } else {
      if (onAddToList) {
        const manhuaObj: Manhua = {
          id: work.id,
          title: work.title || 'عمل بدون عنوان',
          coverUrl: work.coverUrl || (work as any).cover || '',
          sourceId: (work as any).sourceId,
          sourceUrl: (work as any).sourceUrl,
          type: 'manhua',
          rating: (work as any).rating,
          views: (work as any).views,
          status: (work as any).status,
          categories: (work as any).categories || [],
          releaseYear: (work as any).releaseYear,
          author: (work as any).author,
          artist: (work as any).artist,
          description: (work as any).description || '',
          chapters: (work as any).chapters || [],
        };
        await onAddToList(manhuaObj, 'favorite');
      }
    }
  };

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={handleToggle}
        className={`px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer select-none whitespace-nowrap ${
          isFavorited
            ? 'btn-purple text-white'
            : 'btn-brown text-[#f7f1eb]'
        } ${animating ? 'scale-105' : ''} ${className}`}
        title={isFavorited ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
      >
        <Heart
          className={`w-4 h-4 transition-transform duration-300 ${
            isFavorited ? 'fill-white text-white scale-110' : 'text-red-400'
          }`}
        />
        <span>{isFavorited ? 'في المفضلة' : 'أضف للمفضلة'}</span>
      </button>
    );
  }

  const sizeClasses = {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-10 h-10',
  }[size];

  const iconSizes = {
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-5 h-5',
  }[size];

  return (
    <button
      type="button"
      onClick={handleToggle}
      className={`rounded-full flex items-center justify-center transition-all cursor-pointer backdrop-blur-md active:scale-90 select-none shadow-lg ${
        isFavorited
          ? 'bg-red-600 text-white shadow-[0_0_16px_rgba(220,38,38,0.6)] ring-2 ring-red-400/50'
          : 'bg-[#070507]/80 hover:bg-[#251814] text-[#f7f1eb] border border-[#a86c48]/35 hover:border-red-500/60'
      } ${sizeClasses} ${animating ? 'scale-125' : ''} ${className}`}
      title={isFavorited ? 'في المفضلة (إزالة)' : 'إضافة للمفضلة'}
      aria-label={isFavorited ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
    >
      <Heart
        className={`${iconSizes} transition-all duration-300 ${
          isFavorited ? 'fill-white text-white' : 'text-red-400'
        }`}
      />
    </button>
  );
}
