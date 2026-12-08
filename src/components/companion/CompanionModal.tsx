import React, { useState } from 'react';
import { 
  X, Heart, Sparkles, Gift, Shirt, Award, RefreshCw, Volume2, 
  Check, Lock, ChevronLeft, ShieldCheck, Flame
} from 'lucide-react';
import { 
  CompanionData, CompanionType, CosmeticItem, COSMETIC_ITEMS, MoodState 
} from '../../types/companion';
import { 
  calculateCompanionLevel, getXpForNextLevel, chooseCompanionType, 
  restoreCompanionHappiness, openLootChest, checkCompanionMood, 
  saveCompanionData, resetCompanionProgress 
} from '../../lib/companionStore';
import { CompanionAvatar } from './CompanionAvatars';

interface CompanionModalProps {
  isOpen: boolean;
  onClose: () => void;
  companionData: CompanionData;
  onUpdateData: (newData: CompanionData) => void;
}

export default function CompanionModal({
  isOpen,
  onClose,
  companionData,
  onUpdateData,
}: CompanionModalProps) {
  const [activeTab, setActiveTab] = useState<'status' | 'closet' | 'chests' | 'settings'>('status');
  const [selectedType, setSelectedType] = useState<CompanionType>('wolf');
  const [customNameInput, setCustomNameInput] = useState('');
  const [chestReward, setChestReward] = useState<CosmeticItem | { name: string; icon: string; xp: number } | null>(null);
  const [showRewardModal, setShowRewardModal] = useState(false);
  const [messageToast, setMessageToast] = useState<string | null>(null);

  if (!isOpen) return null;

  const currentMood = checkCompanionMood(companionData);
  const level = calculateCompanionLevel(companionData.xp);
  const xpInfo = getXpForNextLevel(companionData.xp);

  // Trigger Egg Hatch / Choosing Companion
  const handleHatchEgg = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = chooseCompanionType(companionData, selectedType, customNameInput.trim());
    onUpdateData(updated);
    setMessageToast('✨ تم إفقاس البيضة! مرحباً برفيقك الجديد في رحلة القراءة!');
    setTimeout(() => setMessageToast(null), 4000);
  };

  // Care action: Give Love / Hug
  const handleGiveCare = () => {
    const updated = restoreCompanionHappiness(companionData);
    onUpdateData(updated);
    setMessageToast(`❤️ ${companionData.name} يشعر بالسعادة والمحبة الآن! (+10 XP)`);
    setTimeout(() => setMessageToast(null), 3500);
  };

  // Equip Item
  const handleEquipItem = (item: CosmeticItem) => {
    let updated: CompanionData = { ...companionData };
    if (item.type === 'hat') {
      updated.equippedHat = updated.equippedHat === item.id ? undefined : item.id;
    } else if (item.type === 'accessory') {
      updated.equippedAccessory = updated.equippedAccessory === item.id ? undefined : item.id;
    } else if (item.type === 'effect') {
      updated.equippedEffect = updated.equippedEffect === item.id ? undefined : item.id;
    }
    const saved = saveCompanionData(updated);
    onUpdateData(saved);
  };

  // Open Chest
  const handleOpenChest = () => {
    if (companionData.chaptersReadCount < (companionData.chestsOpened + 1) * 100) {
      setMessageToast('🔒 تحتاج إلى قراءة المزيد من الفصول لفتح الصندوق القادم!');
      setTimeout(() => setMessageToast(null), 3000);
      return;
    }

    const { updatedData, reward } = openLootChest(companionData);
    onUpdateData(updatedData);
    setChestReward(reward);
    setShowRewardModal(true);
  };

  // Toggle Enabled
  const handleToggleEnable = () => {
    const updated = saveCompanionData({ ...companionData, enabled: !companionData.enabled });
    onUpdateData(updated);
  };

  // Reset Progress
  const handleResetProgress = () => {
    if (window.confirm('هل أنت تأكد من إعادة تعيين رفيق القراءة؟ ستبدأ من البداية مع بيضة جديدة.')) {
      const reset = resetCompanionProgress();
      onUpdateData(reset);
      setMessageToast('تمت إعادة التعيين بنجاح.');
      setTimeout(() => setMessageToast(null), 3000);
    }
  };

  // Available Chest Count
  const availableChests = Math.max(0, Math.floor(companionData.chaptersReadCount / 100) - companionData.chestsOpened);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in" dir="rtl">
      
      {/* Container Card */}
      <div className="relative w-full max-w-xl bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-900 bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-red-600/10 border border-red-500/30 flex items-center justify-center text-red-500">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white font-display">رفيق القراءة</h2>
              <p className="text-[11px] text-zinc-400 font-medium">مساعدك اللطيف وتجربتك التفاعلية أثناء التصفح</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Message Toast Banner */}
        {messageToast && (
          <div className="bg-gradient-to-r from-red-600 to-amber-600 text-white text-xs font-bold py-2 px-4 text-center animate-pulse">
            {messageToast}
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* STEP 1: Egg Hatching view if not hatched yet */}
          {!companionData.hasHatched ? (
            <div className="space-y-6 text-center">
              <div className="space-y-2">
                <span className="inline-block text-3xl">🥚</span>
                <h3 className="text-xl font-black text-white">لقد وجدت بيضة غامضة!</h3>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  اختر الفصيلة التي ترغب ببدء رحلة القراءة معها. سيتطور رفيقك ويكبر كلما قرأت فصولاً جديدة!
                </p>
              </div>

              {/* Egg Graphic */}
              <div className="flex justify-center my-4">
                <CompanionAvatar type={null} isEgg={true} size={110} />
              </div>

              {/* Selector form */}
              <form onSubmit={handleHatchEgg} className="space-y-5">
                <div className="grid grid-cols-2 gap-3 text-right">
                  
                  <button
                    type="button"
                    onClick={() => setSelectedType('wolf')}
                    className={`p-3.5 rounded-2xl border transition-all text-right cursor-pointer flex items-center gap-3 ${
                      selectedType === 'wolf'
                        ? 'bg-red-950/40 border-red-500 ring-2 ring-red-500/30'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <span className="text-2xl">🐺</span>
                    <div>
                      <div className="text-xs font-bold text-white">ذئب الشفق</div>
                      <div className="text-[10px] text-zinc-400">وفي وذكي، يحب قصص المغامرات</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedType('dragon')}
                    className={`p-3.5 rounded-2xl border transition-all text-right cursor-pointer flex items-center gap-3 ${
                      selectedType === 'dragon'
                        ? 'bg-red-950/40 border-red-500 ring-2 ring-red-500/30'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <span className="text-2xl">🐉</span>
                    <div>
                      <div className="text-xs font-bold text-white">تنين صغير</div>
                      <div className="text-[10px] text-zinc-400">شجاع ومرح، ينبعث منه اللهب</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedType('fox')}
                    className={`p-3.5 rounded-2xl border transition-all text-right cursor-pointer flex items-center gap-3 ${
                      selectedType === 'fox'
                        ? 'bg-red-950/40 border-red-500 ring-2 ring-red-500/30'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <span className="text-2xl">🦊</span>
                    <div>
                      <div className="text-xs font-bold text-white">ثعلب النور</div>
                      <div className="text-[10px] text-zinc-400">ظريف وسريع، يعشق الروايات</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedType('spirit')}
                    className={`p-3.5 rounded-2xl border transition-all text-right cursor-pointer flex items-center gap-3 ${
                      selectedType === 'spirit'
                        ? 'bg-red-950/40 border-red-500 ring-2 ring-red-500/30'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <span className="text-2xl">👻</span>
                    <div>
                      <div className="text-xs font-bold text-white">روح الأثير</div>
                      <div className="text-[10px] text-zinc-400">غامض ولطيف، يطير بجانبك</div>
                    </div>
                  </button>

                </div>

                {/* Name Input */}
                <div className="space-y-1 text-right">
                  <label className="text-xs font-bold text-zinc-300">اسم الرفيق (اختياري):</label>
                  <input
                    type="text"
                    placeholder="مثال: ريكو، دراغو، بوبو..."
                    value={customNameInput}
                    onChange={(e) => setCustomNameInput(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-black text-sm rounded-xl shadow-lg shadow-red-950/50 transition-all active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>إفقاس البيضة وبدء الرحلة</span>
                </button>
              </form>
            </div>
          ) : (
            /* STEP 2: Main Companion Interface with Tabs */
            <>
              {/* Navigation Tabs */}
              <div className="flex items-center justify-between p-1 bg-zinc-900/90 rounded-2xl border border-zinc-800">
                <button
                  onClick={() => setActiveTab('status')}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeTab === 'status' ? 'bg-red-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>الرفيق</span>
                </button>

                <button
                  onClick={() => setActiveTab('closet')}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeTab === 'closet' ? 'bg-red-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Shirt className="w-3.5 h-3.5" />
                  <span>الخزانة</span>
                </button>

                <button
                  onClick={() => setActiveTab('chests')}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer relative ${
                    activeTab === 'chests' ? 'bg-red-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>المكافآت</span>
                  {availableChests > 0 && (
                    <span className="w-4 h-4 bg-amber-500 text-zinc-950 font-black text-[10px] rounded-full flex items-center justify-center animate-bounce">
                      {availableChests}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => setActiveTab('settings')}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    activeTab === 'settings' ? 'bg-red-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>الإعدادات</span>
                </button>
              </div>

              {/* TAB 1: STATUS & CARE */}
              {activeTab === 'status' && (
                <div className="space-y-6">
                  
                  {/* Companion Hero Display Card */}
                  <div className="relative p-6 rounded-3xl bg-gradient-to-b from-zinc-900 to-zinc-950 border border-zinc-800 text-center overflow-hidden">
                    
                    {/* Background glow */}
                    <div className="absolute top-0 inset-x-0 h-32 bg-gradient-to-b from-red-600/10 to-transparent pointer-events-none" />

                    {/* Avatar */}
                    <div className="flex justify-center mb-3">
                      <CompanionAvatar
                        type={companionData.type}
                        mood={currentMood}
                        equippedHat={companionData.equippedHat}
                        equippedAccessory={companionData.equippedAccessory}
                        equippedEffect={companionData.equippedEffect}
                        size={120}
                      />
                    </div>

                    {/* Name & Title */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-center gap-2">
                        <h3 className="text-xl font-black text-white">{companionData.name}</h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-red-950 border border-red-800 text-red-400 text-[11px] font-bold">
                          المستوى {level}
                        </span>
                      </div>

                      {/* Dialogue Bubble */}
                      <div className="mt-3 inline-block px-4 py-2 bg-zinc-800/80 border border-zinc-700/60 rounded-2xl text-xs text-zinc-200 shadow-lg">
                        {currentMood === 'sad' ? (
                          <span>🌙 "لقد اشتقت إليك كثيراً... يسعدني وجودك مجدداً!"</span>
                        ) : (
                          <span>✨ "أنا مستعد لمرافقتك في قراءة الفصول والأحداث القادمة!"</span>
                        )}
                      </div>
                    </div>

                    {/* Care Action Button */}
                    <div className="mt-5">
                      <button
                        onClick={handleGiveCare}
                        className="px-6 py-2.5 rounded-full bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-bold text-xs transition-all active:scale-95 shadow-md shadow-rose-950/40 cursor-pointer flex items-center justify-center gap-2 mx-auto"
                      >
                        <Heart className="w-4 h-4 fill-white" />
                        <span>{currentMood === 'sad' ? 'مسح رأسه ومعانقته' : 'إظهار المحبة (+10 XP)'}</span>
                      </button>
                    </div>

                  </div>

                  {/* Level & XP Progress Card */}
                  <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-zinc-300">تقدم مستوى الخبرة (XP)</span>
                      <span className="text-amber-400">{xpInfo.current} / {xpInfo.max} XP</span>
                    </div>

                    <div className="w-full bg-zinc-950 rounded-full h-3 overflow-hidden border border-zinc-800">
                      <div
                        className="bg-gradient-to-r from-red-600 to-amber-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${xpInfo.percent}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-400 pt-1">
                      <div className="flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-red-500" />
                        <span>فصول مقروءة: <strong className="text-white">{companionData.chaptersReadCount}</strong></span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-500" />
                        <span>حلقات مشاهَدة: <strong className="text-white">{companionData.episodesWatchedCount}</strong></span>
                      </div>
                    </div>
                  </div>

                </div>
              )}

              {/* TAB 2: CLOSET & COSMETICS */}
              {activeTab === 'closet' && (
                <div className="space-y-4">
                  <div className="text-xs text-zinc-400 font-medium">
                    قم بتزيين رفيقك بالقبعات والإكسسوارات والمؤثرات البصرية التي فتحتها مع تقدمك:
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {COSMETIC_ITEMS.map((item) => {
                      const isUnlocked = companionData.unlockedItemIds.includes(item.id);
                      const isEquipped =
                        companionData.equippedHat === item.id ||
                        companionData.equippedAccessory === item.id ||
                        companionData.equippedEffect === item.id;

                      return (
                        <button
                          key={item.id}
                          disabled={!isUnlocked}
                          onClick={() => handleEquipItem(item)}
                          className={`p-3 rounded-2xl border text-right transition-all flex flex-col justify-between h-28 relative cursor-pointer ${
                            isEquipped
                              ? 'bg-red-950/40 border-red-500 ring-2 ring-red-500/30'
                              : isUnlocked
                              ? 'bg-zinc-900/80 border-zinc-800 hover:border-zinc-700'
                              : 'bg-zinc-950/40 border-zinc-900 opacity-60 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">{item.icon}</span>
                            {isEquipped ? (
                              <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[9px] font-bold">
                                مجهَّز
                              </span>
                            ) : !isUnlocked ? (
                              <Lock className="w-3.5 h-3.5 text-zinc-500" />
                            ) : null}
                          </div>

                          <div>
                            <div className="text-xs font-bold text-white">{item.name}</div>
                            <div className="text-[10px] text-zinc-400 line-clamp-1">{item.description}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: CHESTS & LOOT */}
              {activeTab === 'chests' && (
                <div className="space-y-6 text-center">
                  <div className="space-y-2">
                    <span className="inline-block text-4xl">🎁</span>
                    <h3 className="text-lg font-black text-white">صناديق المكافآت التجميلية</h3>
                    <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                      تحصل على صندوق مكافآت عند قراءة كل 100 فصل! تفتح هذه الصناديق أزياء وإكسسوارات حصرية.
                    </p>
                  </div>

                  <div className="p-6 rounded-3xl bg-zinc-900/60 border border-zinc-800 space-y-4">
                    <div className="text-sm font-bold text-zinc-200">
                      الصناديق المتاحة للفتح حالياً: <span className="text-amber-400 text-lg font-black">{availableChests}</span>
                    </div>

                    <button
                      onClick={handleOpenChest}
                      disabled={availableChests <= 0}
                      className={`w-full py-3 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 ${
                        availableChests > 0
                          ? 'bg-gradient-to-r from-amber-500 to-red-600 hover:from-amber-400 hover:to-red-500 text-zinc-950 shadow-lg shadow-amber-950/40 cursor-pointer active:scale-95'
                          : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      <Gift className="w-4 h-4" />
                      <span>{availableChests > 0 ? 'فتح صندوق الآن!' : 'اقرأ المزيد لفتح الصناديق'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 4: SETTINGS & PRIVACY */}
              {activeTab === 'settings' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-white">تفعيل رفيق القراءة</div>
                        <div className="text-[10px] text-zinc-400">إظهار الرفيق التفاعلي في أسفل الشاشة أثناء التصفح والقراءة</div>
                      </div>

                      <button
                        onClick={handleToggleEnable}
                        className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
                          companionData.enabled ? 'bg-red-600' : 'bg-zinc-800'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 ${
                            companionData.enabled ? 'left-6' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="pt-2 border-t border-zinc-800 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-red-400">إعادة تعيين رفيق القراءة</div>
                        <div className="text-[10px] text-zinc-400">بدء رحلة جديدة واختيار بيضة من جديد</div>
                      </div>

                      <button
                        onClick={handleResetProgress}
                        className="px-3 py-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 border border-red-800 text-red-400 text-xs font-bold transition-colors cursor-pointer"
                      >
                        إعادة تعيين
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-900/30 border border-zinc-800/40 text-[11px] text-zinc-400 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>جميع بيانات ومستويات رفيق القراءة محفوظة محلياً في متصفحك لضمان الخصوصية التامة.</span>
                  </div>
                </div>
              )}
            </>
          )}

        </div>

        {/* REWARD ANIMATION MODAL */}
        {showRewardModal && chestReward && (
          <div className="absolute inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-6 text-center animate-fade-in">
            <div className="space-y-4 max-w-sm">
              <span className="text-5xl animate-bounce inline-block">{chestReward.icon}</span>
              <h4 className="text-lg font-black text-amber-400">مبروك! لقد فتحت مكافأة جديدة</h4>
              <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 text-sm font-bold text-white">
                {chestReward.name}
              </div>
              <button
                onClick={() => setShowRewardModal(false)}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                استلام المكافأة
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
