import { CompanionData, CompanionType, CosmeticItem, COSMETIC_ITEMS, MoodState } from '../types/companion';

const STORAGE_KEY = 'manhua_reading_companion_v1';

const defaultCompanionData: CompanionData = {
  enabled: true,
  hasDiscoveredEgg: false,
  hasHatched: false,
  type: null,
  name: '',
  xp: 0,
  chaptersReadCount: 0,
  episodesWatchedCount: 0,
  chestsOpened: 0,
  lastInteractedAt: new Date().toISOString(),
  unlockedItemIds: ['coffee', 'book'],
};

export function getCompanionData(): CompanionData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...defaultCompanionData, ...parsed };
    }
  } catch (e) {
    console.error('Failed to load companion state:', e);
  }
  return defaultCompanionData;
}

export function saveCompanionData(data: CompanionData): CompanionData {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('Failed to save companion state:', e);
  }
  return data;
}

export function calculateCompanionLevel(xp: number): number {
  return Math.floor(xp / 50) + 1;
}

export function getXpForNextLevel(xp: number): { current: number; max: number; percent: number } {
  const level = calculateCompanionLevel(xp);
  const currentLevelBaseXp = (level - 1) * 50;
  const nextLevelXp = level * 50;
  const currentInLevel = xp - currentLevelBaseXp;
  const percent = Math.min(100, Math.max(0, (currentInLevel / 50) * 100));
  return {
    current: currentInLevel,
    max: 50,
    percent,
  };
}

export function checkCompanionMood(data: CompanionData): MoodState {
  if (!data.lastInteractedAt) return 'happy';
  const last = new Date(data.lastInteractedAt).getTime();
  const now = Date.now();
  const daysDiff = (now - last) / (1000 * 60 * 60 * 24);

  if (daysDiff >= 5) {
    return 'sad';
  }
  return 'happy';
}

export function restoreCompanionHappiness(data: CompanionData): CompanionData {
  const updated: CompanionData = {
    ...data,
    lastInteractedAt: new Date().toISOString(),
    xp: data.xp + 10,
  };
  return saveCompanionData(updated);
}

export function recordChapterRead(data: CompanionData): { updatedData: CompanionData; unlockedEggNow: boolean; earnedChestNow: boolean } {
  let unlockedEggNow = false;
  let earnedChestNow = false;

  const newChaptersCount = data.chaptersReadCount + 1;
  let hasDiscoveredEgg = data.hasDiscoveredEgg;

  if (!hasDiscoveredEgg && newChaptersCount >= 3) {
    hasDiscoveredEgg = true;
    unlockedEggNow = true;
  }

  // Check if milestone 100, 200, 300 chapters earned a chest
  if (newChaptersCount > 0 && newChaptersCount % 100 === 0) {
    earnedChestNow = true;
  }

  const newXp = data.xp + 10;
  const newLevel = calculateCompanionLevel(newXp);

  // Check for auto-unlocked items by level
  const unlockedItemIds = [...data.unlockedItemIds];
  COSMETIC_ITEMS.forEach(item => {
    if (item.unlockedAtLevel && newLevel >= item.unlockedAtLevel && !unlockedItemIds.includes(item.id)) {
      unlockedItemIds.push(item.id);
    }
  });

  const updatedData: CompanionData = {
    ...data,
    chaptersReadCount: newChaptersCount,
    hasDiscoveredEgg,
    xp: newXp,
    lastInteractedAt: new Date().toISOString(),
    unlockedItemIds,
  };

  saveCompanionData(updatedData);

  return {
    updatedData,
    unlockedEggNow,
    earnedChestNow,
  };
}

export function recordEpisodeWatched(data: CompanionData): CompanionData {
  const newXp = data.xp + 15;
  const newLevel = calculateCompanionLevel(newXp);

  const unlockedItemIds = [...data.unlockedItemIds];
  COSMETIC_ITEMS.forEach(item => {
    if (item.unlockedAtLevel && newLevel >= item.unlockedAtLevel && !unlockedItemIds.includes(item.id)) {
      unlockedItemIds.push(item.id);
    }
  });

  const updatedData: CompanionData = {
    ...data,
    episodesWatchedCount: data.episodesWatchedCount + 1,
    xp: newXp,
    lastInteractedAt: new Date().toISOString(),
    unlockedItemIds,
  };

  return saveCompanionData(updatedData);
}

export function chooseCompanionType(data: CompanionData, type: CompanionType, customName?: string): CompanionData {
  const defaultNames: Record<CompanionType, string> = {
    wolf: 'ذئب الشفق',
    dragon: 'التنين الصغير',
    fox: 'ثعلب النور',
    spirit: 'روح الأثير',
  };

  const updated: CompanionData = {
    ...data,
    hasDiscoveredEgg: true,
    hasHatched: true,
    type,
    name: customName || defaultNames[type] || 'رفيقي',
    lastInteractedAt: new Date().toISOString(),
  };

  return saveCompanionData(updated);
}

export function openLootChest(data: CompanionData): { updatedData: CompanionData; reward: CosmeticItem | { name: string; icon: string; xp: number } } {
  const lockedItems = COSMETIC_ITEMS.filter(item => !data.unlockedItemIds.includes(item.id));

  if (lockedItems.length > 0) {
    const randomIndex = Math.floor(Math.random() * lockedItems.length);
    const rewardItem = lockedItems[randomIndex];

    const updatedData: CompanionData = {
      ...data,
      chestsOpened: data.chestsOpened + 1,
      unlockedItemIds: [...data.unlockedItemIds, rewardItem.id],
    };

    saveCompanionData(updatedData);
    return { updatedData, reward: rewardItem };
  } else {
    // If all unlocked, give bonus XP
    const bonusXp = 50;
    const updatedData: CompanionData = {
      ...data,
      chestsOpened: data.chestsOpened + 1,
      xp: data.xp + bonusXp,
    };
    saveCompanionData(updatedData);
    return {
      updatedData,
      reward: {
        name: 'خبرة إضافية +50 XP',
        icon: '⭐',
        xp: bonusXp,
      },
    };
  }
}

export function resetCompanionProgress(): CompanionData {
  const resetData: CompanionData = { ...defaultCompanionData, enabled: true };
  return saveCompanionData(resetData);
}
