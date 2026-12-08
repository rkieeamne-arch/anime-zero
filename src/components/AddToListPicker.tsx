import React, { useState, useEffect, useRef } from 'react';
import { Plus, Check, CheckCircle2, Play, Bookmark, EyeOff, Trash2, Loader2 } from 'lucide-react';
import { ReadingListItem, UserProfile, Manhua } from '../types';

export type ListStatusType = 'watched' | 'reading' | 'plan' | 'dropped' | 'favorite';

interface AddToListPickerProps {
  user: UserProfile | null;
  manhua: Manhua;
  readingList: ReadingListItem[];
  onAddToList: (manhua: Manhua, type: ListStatusType) => Promise<void>;
  onRemoveFromList: (manhuaId: string) => Promise<void>;
  onNavigate?: (view: any) => void;
  className?: string;
  buttonClassName?: string;
  useBookmarkIcon?: boolean;
}

export default function AddToListPicker({
  manhua,
  readingList,
  onAddToList,
  onRemoveFromList,
  className = '',
  buttonClassName,
  useBookmarkIcon = false,
}: AddToListPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeItem = readingList.find(item => item.manhuaId === manhua.id);
  const currentType = activeItem ? activeItem.listType : null;

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpen(!isOpen);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('click', handleClickOutside);
    }
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, [isOpen]);

  const handleSelectType = async (e: React.MouseEvent, type: ListStatusType) => {
    e.stopPropagation();
    setLoading(true);
    try {
      await onAddToList(manhua, type);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setIsOpen(false);
    }
  };

  const handleRemove = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentType) return;
    setLoading(true);
    try {
      await onRemoveFromList(manhua.id);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setIsOpen(false);
    }
  };

  const isWatched = currentType === 'watched' || currentType === 'favorite';

  return (
    <div className={`relative inline-block ${className}`} ref={dropdownRef}>
      <button
        type="button"
        onClick={handleToggle}
        className={
          buttonClassName ||
          `w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            currentType
              ? 'bg-red-600 text-white border border-red-400/50 shadow-sm hover:bg-red-500'
              : 'bg-[#0b0709]/85 hover:bg-red-600 text-[#e2d4c8] hover:text-white border border-[#a86c48]/30'
          } active:scale-90`
        }
        title="إضافة إلى قائمتي"
        id={`add-to-list-trigger-${manhua.id}`}
        disabled={loading}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : useBookmarkIcon ? (
          <Bookmark className={`w-4 h-4 ${currentType ? 'fill-current' : ''}`} />
        ) : currentType ? (
          <Check className="w-4 h-4 stroke-[3]" />
        ) : (
          <Plus className="w-4 h-4 stroke-[3]" />
        )}
      </button>

      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute z-50 left-0 mt-2 w-52 bg-[#120b0b] border border-[#a86c48]/30 rounded-xl shadow-2xl p-1.5 text-right"
        >
          <div className="space-y-1">
            <div className="text-[10px] text-[#bba698] px-2 py-1 border-b border-[#a86c48]/20 mb-1 font-bold text-center">
              حفظ في قائمتي:
            </div>

            <button
              type="button"
              onClick={(e) => handleSelectType(e, 'watched')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all text-right cursor-pointer ${
                isWatched
                  ? 'bg-red-600/20 text-red-400'
                  : 'text-[#e2d4c8] hover:text-red-400 hover:bg-[#1e1411]'
              }`}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تمت المشاهدة</span>
              </div>
              {isWatched && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>

            <button
              type="button"
              onClick={(e) => handleSelectType(e, 'reading')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all text-right cursor-pointer ${
                currentType === 'reading'
                  ? 'bg-purple-600/20 text-purple-300'
                  : 'text-[#e2d4c8] hover:text-purple-300 hover:bg-[#1e1411]'
              }`}
            >
              <div className="flex items-center gap-2">
                <Play className="w-3.5 h-3.5" />
                <span>أشاهده حالياً</span>
              </div>
              {currentType === 'reading' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>

            <button
              type="button"
              onClick={(e) => handleSelectType(e, 'plan')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all text-right cursor-pointer ${
                currentType === 'plan'
                  ? 'bg-[#2a1c17] text-[#f7f1eb]'
                  : 'text-[#e2d4c8] hover:text-[#f7f1eb] hover:bg-[#1e1411]'
              }`}
            >
              <div className="flex items-center gap-2">
                <Bookmark className="w-3.5 h-3.5" />
                <span>أرغب بمشاهدته</span>
              </div>
              {currentType === 'plan' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>

            <button
              type="button"
              onClick={(e) => handleSelectType(e, 'dropped')}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all text-right cursor-pointer ${
                currentType === 'dropped'
                  ? 'bg-[#1f1315] text-[#bba698]'
                  : 'text-[#bba698] hover:text-white hover:bg-[#1e1411]'
              }`}
            >
              <div className="flex items-center gap-2">
                <EyeOff className="w-3.5 h-3.5" />
                <span>لا أرغب بمشاهدته</span>
              </div>
              {currentType === 'dropped' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>

            {currentType && (
              <button
                type="button"
                onClick={handleRemove}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 mt-1 border-t border-[#a86c48]/20 rounded-lg text-xs font-bold text-red-400 hover:bg-red-950/30 transition-all text-right cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>إزالة من قائمتي</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
