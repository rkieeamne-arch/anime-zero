import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, ShieldCheck, Key, HelpCircle, Check, Trash2, ExternalLink, 
  RefreshCw, Info, AlertTriangle, Eye, EyeOff, Clipboard
} from 'lucide-react';

interface BypassModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function BypassModal({ isOpen, onClose }: BypassModalProps) {
  const [cookie, setCookie] = useState('');
  const [userAgent, setUserAgent] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Load active bypass data on open
  useEffect(() => {
    if (isOpen) {
      const savedCookie = localStorage.getItem('manhua_bypass_cookie') || '';
      const savedUA = localStorage.getItem('manhua_bypass_user_agent') || navigator.userAgent;
      setCookie(savedCookie);
      setUserAgent(savedUA);
      setIsActive(!!savedCookie);
      setTestResult(null);
    }
  }, [isOpen]);

  const handleSave = () => {
    if (!cookie.trim()) {
      localStorage.removeItem('manhua_bypass_cookie');
      localStorage.removeItem('manhua_bypass_user_agent');
      setIsActive(false);
      alert('تم إزالة الكوكيز المخصصة. سيتم استخدام الإعدادات الافتراضية.');
      return;
    }

    localStorage.setItem('manhua_bypass_cookie', cookie.trim());
    localStorage.setItem('manhua_bypass_user_agent', userAgent.trim() || navigator.userAgent);
    setIsActive(true);
    setTestResult(null);
    
    // Dispatch custom event to auto-retry request in background
    window.dispatchEvent(new CustomEvent('bypass-saved'));
    onClose();
  };

  const handleClear = () => {
    localStorage.removeItem('manhua_bypass_cookie');
    localStorage.removeItem('manhua_bypass_user_agent');
    setCookie('');
    setUserAgent(navigator.userAgent);
    setIsActive(false);
    setTestResult(null);
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      // Temp save to localStorage so the proxiedFetch uses it
      localStorage.setItem('manhua_bypass_cookie', cookie.trim());
      localStorage.setItem('manhua_bypass_user_agent', userAgent.trim() || navigator.userAgent);

      // We fetch Azora's home or a simple endpoint through our proxy
      const testUrl = '/api/proxy?url=' + encodeURIComponent('https://azorafly.com/series?page=1');
      const res = await fetch(testUrl, {
        headers: {
          'X-Proxy-Cookie': cookie.trim(),
          'X-Proxy-User-Agent': userAgent.trim() || navigator.userAgent
        }
      });
      
      if (res.ok) {
        setTestResult({
          success: true,
          message: 'رائع! تم الاتصال بنجاح وتخطي حظر الكابتشا بنسبة 100%. المصادر تعمل الآن بشكل مثالي!'
        });
        setIsActive(true);
      } else {
        const data = await res.json().catch(() => ({}));
        setTestResult({
          success: false,
          message: data.error || `فشل الاتصال (${res.status}: ${res.statusText}). تأكد من أن الكوكيز المنسوخة صحيحة ولم تنتهِ صلاحيتها.`
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: `خطأ في الاتصال: ${err.message || 'تعذر الوصول للبروكسي المحلي'}`
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleFillMyUA = () => {
    setUserAgent(navigator.userAgent);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.6 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/80 z-[100] backdrop-blur-sm"
            id="bypass-modal-backdrop"
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: 'spring', duration: 0.4 }}
            className="fixed inset-x-4 top-[10%] md:top-[15%] max-w-xl mx-auto surface-panel rounded-3xl shadow-2xl z-[101] overflow-hidden flex flex-col font-sans"
            id="bypass-modal"
            dir="rtl"
          >
            {/* Header */}
            <div className="p-5 border-b border-[#a86c48]/20 bg-[#140d0c] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-purple-600/20 border border-purple-500/35 rounded-xl text-purple-300">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#f7f1eb]">مساعد تخطي حظر الكابتشا و Cloudflare</h3>
                  <p className="text-[10px] text-[#bba698] mt-0.5">تجاوز قيود الخوادم والحماية التلقائية للمواقع بنقرة واحدة</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1 rounded-full hover:bg-[#251814] text-[#bba698] hover:text-white transition-colors cursor-pointer"
                id="close-bypass-modal-btn"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 overflow-y-auto max-h-[70vh] space-y-5">
              
              {/* Alert Info Box */}
              <div className="bg-red-950/25 border border-red-500/25 rounded-2xl p-4 flex gap-3 text-[#f7f1eb]">
                <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1 leading-relaxed">
                  <p className="font-bold">لماذا يحدث الحظر؟</p>
                  <p className="text-[#bba698]">
                    نظراً لأن السيرفر يعمل في بيئة سحابية مشتركة، تقوم خوارزميات حماية المواقع (مثل Cloudflare) بحجب خوادم السحاب وعرض اختبار CAPTCHA.
                  </p>
                  <p className="text-[#e2d4c8] font-semibold text-[11px] pt-1">
                    عند نسخ الكوكيز (Cookie) الخاصة بمتصفحك ووضعها هنا، يمر الطلب بشكل طبيعي عبر الحماية.
                  </p>
                </div>
              </div>

              {/* Status Section */}
              <div className="flex items-center justify-between bg-[#140d0c] border border-[#a86c48]/25 p-3.5 rounded-2xl">
                <div className="flex items-center gap-2.5">
                  <div>
                    <span className="text-xs font-bold block text-[#f7f1eb]">
                      حالة تخطي الحظر المخصص: {isActive ? 'مُفعّل ونشط' : 'غير مُفعّل (افتراضي)'}
                    </span>
                    <span className="text-[10px] text-[#bba698]">
                      {isActive ? 'يتم إرسال كوكيز المتصفح الحقيقي مع كل طلب للبروكسي' : 'يتم استخدام إعدادات الخادم العامة'}
                    </span>
                  </div>
                </div>
                {isActive && (
                  <button
                    onClick={handleClear}
                    className="p-2 bg-red-600/15 hover:bg-red-600/30 text-red-300 rounded-xl transition-all flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                    title="إزالة الكوكيز المخصصة"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف الكوكيز
                  </button>
                )}
              </div>

              {/* Quick Action Button - Solve Captcha */}
              <div className="space-y-2">
                <span className="text-xs font-black text-[#f7f1eb] block">خطوة 1: فك تشفير الحظر في متصفحك</span>
                <a
                  href="https://azorafly.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-purple w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-xs font-black"
                >
                  <ExternalLink className="w-4 h-4" />
                  افتح موقع عزورا مانجا في علامة تبويب جديدة لحل الكابتشا
                </a>
                <p className="text-[10px] text-[#bba698] text-center">
                  إذا طلب الموقع منك حل الكابتشا في علامة التبويب المفتوحة، قم بحلها ثم عُد إلى هنا.
                </p>
              </div>

              {/* Inputs Form */}
              <div className="space-y-4 pt-2 border-t border-[#a86c48]/20">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-[#f7f1eb] flex items-center gap-1">
                      <span>خطوة 2: كود الكوكيز (Cookie) للطلب:</span>
                    </label>
                    <button
                      onClick={() => setShowGuide(!showGuide)}
                      className="text-[10px] text-purple-300 hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      كيف أنسخ الكوكيز؟
                    </button>
                  </div>

                  {/* Copy Instructions Guide */}
                  <AnimatePresence>
                    {showGuide && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="bg-[#140d0c] p-3 rounded-2xl border border-[#a86c48]/25 text-[11px] text-[#e2d4c8] space-y-2 leading-relaxed"
                      >
                        <p className="font-bold text-[#f7f1eb]">طريقة نسخ الكوكيز:</p>
                        <ol className="list-decimal list-inside space-y-1.5 text-[#bba698]">
                          <li>افتح أدوات المطور بالضغط على <kbd className="bg-[#251814] px-1 py-0.5 rounded text-[#f7f1eb] font-mono text-[9px]">F12</kbd>.</li>
                          <li>اذهب إلى التبويب <strong className="text-[#f7f1eb]">Network</strong> ثم حدّث الصفحة (<kbd className="bg-[#251814] px-1 py-0.5 rounded text-[#f7f1eb] font-mono text-[9px]">F5</kbd>).</li>
                          <li>انسخ قيمة <strong className="text-[#f7f1eb]">Cookie</strong> من Request Headers (التي تحتوي على <strong className="text-red-400">cf_clearance</strong>) والصقها أدناه.</li>
                        </ol>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <textarea
                    rows={3}
                    placeholder="ضع كود الكوكيز المنسوخ هنا (مثال: cf_clearance=xxxx; ...)"
                    value={cookie}
                    onChange={(e) => setCookie(e.target.value)}
                    className="w-full bg-[#070507] border border-[#a86c48]/30 rounded-2xl p-3 text-xs text-[#f7f1eb] placeholder-[#7d675b] focus:outline-none focus:border-red-500 font-mono resize-none"
                    id="bypass-cookie-textarea"
                  />
                </div>

                {/* User-Agent Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-[#f7f1eb]">
                      وكيل المستخدم (User-Agent):
                    </label>
                    <button
                      onClick={handleFillMyUA}
                      className="text-[10px] text-[#bba698] hover:text-white cursor-pointer"
                    >
                      استخدام متصفحي الحالي
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="User-Agent"
                    value={userAgent}
                    onChange={(e) => setUserAgent(e.target.value)}
                    className="w-full bg-[#070507] border border-[#a86c48]/30 rounded-2xl px-3 py-2 text-xs text-[#f7f1eb] placeholder-[#7d675b] focus:outline-none focus:border-red-500 font-mono"
                    id="bypass-ua-input"
                  />
                </div>
              </div>

              {/* Testing / Saving Actions */}
              <div className="space-y-3 pt-3 border-t border-[#a86c48]/20">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={handleTestConnection}
                    disabled={isTesting}
                    className="btn-brown py-2.5 px-4 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 text-purple-400 ${isTesting ? 'animate-spin' : ''}`} />
                    تجربة جودة الاتصال
                  </button>

                  <button
                    onClick={handleSave}
                    className="btn-crimson py-2.5 px-4 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    حفظ وتطبيق الآن
                  </button>
                </div>

                {/* Test Result Message */}
                {testResult && (
                  <div className={`p-3.5 rounded-2xl text-xs flex gap-2 border ${
                    testResult.success 
                      ? 'bg-purple-950/30 border-purple-500/35 text-purple-200' 
                      : 'bg-red-950/30 border-red-500/35 text-red-200'
                  }`}>
                    {testResult.success ? (
                      <Check className="w-4 h-4 shrink-0 mt-0.5 text-purple-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                    )}
                    <span className="leading-relaxed">{testResult.message}</span>
                  </div>
                )}
              </div>

            </div>

            {/* Footer Notice */}
            <div className="p-4 bg-[#140d0c] border-t border-[#a86c48]/20 text-center">
              <p className="text-[10px] text-[#bba698] flex items-center justify-center gap-1">
                <Info className="w-3.5 h-3.5 text-[#8c7366]" />
                جميع بيانات الكوكيز يتم حفظها محلياً على جهازك فقط.
              </p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
