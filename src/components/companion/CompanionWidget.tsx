import React, { useState, useEffect } from 'react';
import { Sparkles, Heart, X, ChevronUp, ChevronDown } from 'lucide-react';
import { CompanionData, MoodState } from '../../types/companion';
import { checkCompanionMood, calculateCompanionLevel } from '../../lib/companionStore';
import { CompanionAvatar } from './CompanionAvatars';

interface CompanionWidgetProps {
  companionData: CompanionData;
  onOpenModal: () => void;
  isReaderView?: boolean;
}

export default function CompanionWidget({
  companionData,
  onOpenModal,
  isReaderView = false,
}: CompanionWidgetProps) {
  const [isMinimized, setIsMinimized] = useState(false);
  const [randomActivity, setRandomActivity] = useState<MoodState>('reading');
  const [activityText, setActivityText] = useState('يقرأ معك...');

  const currentMood = checkCompanionMood(companionData);

  // Cycle random ambient behaviors every 12 seconds when reading or browsing
  useEffect(() => {
    if (currentMood === 'sad') return;

    const activities: { mood: MoodState; label: string }[] = [
      { mood: 'reading', label: 'يقرأ معك بتركيز...' },
      { mood: 'sleeping', label: 'أخذ استراحة نوم هادئة 😴' },
      { mood: 'coffee', label: 'يشرب القهوة الدافئة ☕' },
      { mood: 'happy', label: 'مستمتع بالفصل الحالي ✨' },
      { mood: 'excited', label: 'متحمس للأحداث القادمة! 🔥' },
    ];

    const interval = setInterval(() => {
      const idx = Math.floor(Math.random() * activities.length);
      setRandomActivity(activities[idx].mood);
      setActivityText(activities[idx].label);
    }, 12000);

    return () => clearInterval(interval);
  }, [currentMood]);

  if (!companionData.enabled) return null;

  const level = calculateCompanionLevel(companionData.xp);

  // If user hasn't hatched egg yet, show gentle floating discovery bubble
  if (!companionData.hasHatched) {
    return (
      <div className="fixed bottom-6 left-6 z-40 animate-bounce cursor-pointer select-none" onClick={onOpenModal} dir="rtl">
        <div className="bg-gradient-to-r from-red-600 to-amber-600 text-white font-black text-xs px-3.5 py-2 rounded-2xl shadow-2xl border border-amber-400/30 flex items-center gap-2">
          <span className="text-xl">🥚</span>
          <div>
            <div className="text-[11px] leading-tight">بيضة غامضة!</div>
            <div className="text-[9px] opacity-90 font-medium">انقر لإفقاس رفيق القراءة</div>
          </div>
        </div>
      </div>
    );
  }

  // Minimized Floating Badge
  if (isMinimized) {
    return (
      <button
        onClick={() => setIsMinimized(false)}
        className="fixed bottom-6 left-6 z-40 p-2 rounded-full bg-zinc-950/90 border border-zinc-800 shadow-2xl hover:scale-110 transition-transform cursor-pointer flex items-center justify-center text-white"
        title="فتح رفيق القراءة"
      >
        <CompanionAvatar
          type={companionData.type}
          mood={currentMood}
          equippedHat={companionData.equippedHat}
          equippedAccessory={companionData.equippedAccessory}
          equippedEffect={companionData.equippedEffect}
          size={38}
        />
      </button>
    );
  }

  return (
    <div
      className={`fixed ${
        isReaderView ? 'bottom-20 left-4 sm:bottom-6 sm:left-6' : 'bottom-6 left-6'
      } z-40 transition-all duration-300 select-none max-w-[210px]`}
      dir="rtl"
    >
      <div className="relative group bg-zinc-950/90 backdrop-blur-md border border-zinc-800/90 rounded-2xl p-2.5 shadow-2xl flex items-center gap-2.5">
        
        {/* Click Avatar to Open Companion Dashboard */}
        <div 
          onClick={onOpenModal} 
          className="cursor-pointer shrink-0 hover:scale-105 transition-transform"
        >
          <CompanionAvatar
            type={companionData.type}
            mood={currentMood === 'sad' ? 'sad' : randomActivity}
            equippedHat={companionData.equippedHat}
            equippedAccessory={companionData.equippedAccessory}
            equippedEffect={companionData.equippedEffect}
            size={48}
          />
        </div>

        {/* Info & Activity Label */}
        <div className="flex-1 min-w-0 text-right cursor-pointer" onClick={onOpenModal}>
          <div className="flex items-center gap-1">
            <span className="text-xs font-black text-white truncate">{companionData.name}</span>
            <span className="text-[9px] px-1.5 py-0.2 bg-red-950 text-red-400 font-bold rounded-md">
              Lvl {level}
            </span>
          </div>

          <p className="text-[10px] text-zinc-400 truncate mt-0.5">
            {currentMood === 'sad' ? '🌙 لقد اشتقت إليك!' : activityText}
          </p>
        </div>

        {/* Minimize Button */}
        <button
          onClick={() => setIsMinimized(true)}
          className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
          title="تصغير"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

      </div>
    </div>
  );
}
