export type CompanionType = 'wolf' | 'dragon' | 'fox' | 'spirit';

export type MoodState = 'happy' | 'reading' | 'sleeping' | 'coffee' | 'sad' | 'excited';

export interface CosmeticItem {
  id: string;
  name: string;
  type: 'hat' | 'accessory' | 'effect' | 'background';
  icon: string;
  description: string;
  unlockedAtLevel?: number;
  unlockedFromChest?: boolean;
}

export interface CompanionData {
  enabled: boolean;
  hasDiscoveredEgg: boolean;
  hasHatched: boolean;
  type: CompanionType | null;
  name: string;
  xp: number;
  chaptersReadCount: number;
  episodesWatchedCount: number;
  chestsOpened: number;
  lastInteractedAt: string; // ISO string
  equippedHat?: string;
  equippedAccessory?: string;
  equippedEffect?: string;
  unlockedItemIds: string[];
}

export const COSMETIC_ITEMS: CosmeticItem[] = [
  // Hats / Headwear
  { id: 'glasses', name: 'نظارات القراءة', type: 'hat', icon: '👓', description: 'تمنح الرفيق مظهراً ذكياً أثناء القراءة', unlockedAtLevel: 2 },
  { id: 'wizard_hat', name: 'قبعة الساحر', type: 'hat', icon: '🧙‍♂️', description: 'قبعة سحرية مليئة بالنجوم البراقة', unlockedAtLevel: 5 },
  { id: 'crown', name: 'التاج الملكي', type: 'hat', icon: '👑', description: 'تاج ذهبي يليق بملك القراءة', unlockedAtLevel: 10 },
  { id: 'neko_ears', name: 'آذان القط', type: 'hat', icon: '🐱', description: 'آذان لطيفة تزيد من ظرافة الرفيق', unlockedFromChest: true },
  { id: 'scarf', name: 'وشاح القرمز', type: 'hat', icon: '🧣', description: 'وشاح شتوي دافئ لأيام القراءة الطويلة', unlockedAtLevel: 3 },

  // Accessories / Hand Items
  { id: 'coffee', name: 'كوب القهوة', type: 'accessory', icon: '☕', description: 'مشروب دافئ للتركيز في المانجو', unlockedAtLevel: 1 },
  { id: 'book', name: 'كتاب الأسرار', type: 'accessory', icon: '📖', description: 'كتاب صغير يقرؤه معك دائماً', unlockedAtLevel: 2 },
  { id: 'magic_wand', name: 'عصا السحر', type: 'accessory', icon: '🪄', description: 'تطلق شرارات سحرية مع كل صفحة', unlockedAtLevel: 7 },
  { id: 'sacred_sword', name: 'سيف الأسطورة', type: 'accessory', icon: '⚔️', description: 'سيف زينة ينير الظلام', unlockedFromChest: true },
  { id: 'lantern', name: 'فانوس النجوم', type: 'accessory', icon: '🏮', description: 'ينير طريق القراءة الليلية', unlockedAtLevel: 4 },

  // Visual Auras & Effects
  { id: 'sparkles', name: 'بريق النجوم', type: 'effect', icon: '✨', description: 'هالة من النجوم الساطعة حول الرفيق', unlockedAtLevel: 3 },
  { id: 'dragon_flame', name: 'لهب التنين', type: 'effect', icon: '🔥', description: 'شرارات نارية لطيفة تحيط به', unlockedAtLevel: 8 },
  { id: 'cherry_blossom', name: 'أوراق الساكورا', type: 'effect', icon: '🌸', description: 'بتلات وردية تتساقط برقة', unlockedFromChest: true },
  { id: 'runes', name: 'رموز غامضة', type: 'effect', icon: '🔮', description: 'رموز سحرية عائمة', unlockedAtLevel: 12 },
];
