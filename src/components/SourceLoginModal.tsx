import React, { useState, useEffect } from 'react';
import { ShieldCheck, LogIn, ExternalLink, Key, CheckCircle2, AlertCircle, Trash2, Globe, RefreshCw, X, Copy, Check } from 'lucide-react';

interface SourceLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceId?: string;
  sourceName?: string;
}

const SOURCE_LOGIN_CONFIGS: Record<string, { name: string; loginUrl: string; homeUrl: string; desc: string }> = {
  'wtrlab-webplus': {
    name: 'WTR-Lab',
    loginUrl: 'https://wtr-lab.com/en/login',
    homeUrl: 'https://wtr-lab.com/en/novel-finder',
    desc: 'موقع WTR-Lab يتطلب تسجيل الدخول لقراءة الفصول المتقدمة وتخطي حماية Cloudflare Turnstile.'
  },
  'galaxynovels': {
    name: 'مجرة الروايات (GalaxyNovels)',
    loginUrl: 'https://galaxynovels.com/my-account/',
    homeUrl: 'https://galaxynovels.com/',
    desc: 'مجرة الروايات العربية لترجمة وقراءة الروايات العالمية.'
  },
  'kolnovel': {
    name: 'ملوك الروايات (KolNovel)',
    loginUrl: 'https://kolnovel.com/wp-login.php',
    homeUrl: 'https://kolnovel.com/',
    desc: 'أكبر مكتبة روايات عربية ومترجمة.'
  },
  'nightnovel': {
    name: 'Night Novel',
    loginUrl: 'https://nightnovelapp.tech/wp-login.php',
    homeUrl: 'https://nightnovelapp.tech/',
    desc: 'روايات خفيفة ومترجمة.'
  },
  'freewebnovel': {
    name: 'FreeWebNovel',
    loginUrl: 'https://freewebnovel.com/login.html',
    homeUrl: 'https://freewebnovel.com/',
    desc: 'مكتبة روايات باللغة الإنجليزية.'
  },
  'hangulplanet': {
    name: 'HangulPlanet',
    loginUrl: 'https://hangulplanet.com/login',
    homeUrl: 'https://hangulplanet.com/browse',
    desc: 'مكتبة روايات كورية مترجمة إلى الإنجليزية (يدعم تسجيل الدخول لقراءة الفصول المدفوعة).'
  },
  'lightnovelpub': {
    name: 'Light Novel Pub (LightNovelPub.me)',
    loginUrl: 'https://lightnovelpub.me/login',
    homeUrl: 'https://lightnovelpub.me/',
    desc: 'مكتبة روايات عالمية باللغة الإنجليزية، تدعم حفظ ملفات تعريف الارتباط لتجاوز الحماية وقراءة الفصول.'
  }
};

export const SourceLoginModal: React.FC<SourceLoginModalProps> = ({
  isOpen,
  onClose,
  sourceId = 'wtrlab-webplus',
  sourceName
}) => {
  const currentConfig = SOURCE_LOGIN_CONFIGS[sourceId] || {
    name: sourceName || 'المصدر',
    loginUrl: `https://${sourceId.replace('-webplus', '')}.com`,
    homeUrl: `https://${sourceId.replace('-webplus', '')}.com`,
    desc: 'تسجيل الدخول في الموقع وحفظ الجلسة لتخطي الحماية وقراءة الفصول بسلاسة.'
  };

  const [cookieInput, setCookieInput] = useState('');
  const [userAgentInput, setUserAgentInput] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'failed'>('idle');
  const [testMessage, setTestMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen && typeof window !== 'undefined') {
      const savedCookie = localStorage.getItem(`source_cookie_${sourceId}`) || localStorage.getItem('manhua_bypass_cookie') || '';
      const savedUa = localStorage.getItem(`source_ua_${sourceId}`) || localStorage.getItem('manhua_bypass_user_agent') || '';
      setCookieInput(savedCookie);
      setUserAgentInput(savedUa);
      setIsSaved(Boolean(savedCookie));
      setTestStatus('idle');
      setTestMessage('');
    }
  }, [isOpen, sourceId]);

  if (!isOpen) return null;

  const handleSave = () => {
    if (typeof window !== 'undefined') {
      if (cookieInput.trim()) {
        localStorage.setItem(`source_cookie_${sourceId}`, cookieInput.trim());
        localStorage.setItem('manhua_bypass_cookie', cookieInput.trim());
      } else {
        localStorage.removeItem(`source_cookie_${sourceId}`);
        localStorage.removeItem('manhua_bypass_cookie');
      }

      if (userAgentInput.trim()) {
        localStorage.setItem(`source_ua_${sourceId}`, userAgentInput.trim());
        localStorage.setItem('manhua_bypass_user_agent', userAgentInput.trim());
      }

      setIsSaved(Boolean(cookieInput.trim()));
      setTestStatus('success');
      setTestMessage('تم حفظ ومزامنة بيانات الجلسة بنجاح! سيتم تطبيقها تلقائياً على جميع الفصول.');
    }
  };

  const handleClear = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(`source_cookie_${sourceId}`);
      localStorage.removeItem('manhua_bypass_cookie');
      localStorage.removeItem(`source_ua_${sourceId}`);
      localStorage.removeItem('manhua_bypass_user_agent');
      setCookieInput('');
      setUserAgentInput('');
      setIsSaved(false);
      setTestStatus('idle');
      setTestMessage('');
    }
  };

  const handleTestConnection = async () => {
    setTestStatus('testing');
    setTestMessage('جاري اختبار الاتصال بالمصدر...');

    try {
      const res = await fetch(`/api/proxy?url=${encodeURIComponent(currentConfig.homeUrl)}`, {
        headers: {
          ...(cookieInput ? { 'x-proxy-cookie': cookieInput } : {}),
          ...(userAgentInput ? { 'x-proxy-user-agent': userAgentInput } : {})
        }
      });

      if (res.ok) {
        setTestStatus('success');
        setTestMessage('الاتصال بالمصدر نشط والجلسة تعمل بنجاح! (200 OK)');
      } else {
        setTestStatus('failed');
        setTestMessage(`استجاب المصدر بحالة (${res.status}). يرجى التأكد من الـ Cookies.`);
      }
    } catch (err: any) {
      setTestStatus('failed');
      setTestMessage(`فشل الاتصال: ${err.message}`);
    }
  };

  const handleCopyHelperScript = () => {
    const script = `copy(document.cookie); alert('تم نسخ الـ Cookies بنجاح! الصقها الآن في تطبيق المانهوا.');`;
    navigator.clipboard.writeText(script);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]" dir="rtl">
        
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-800 flex items-center justify-between bg-zinc-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/10 border border-red-500/20 flex items-center justify-center text-red-500">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">تسجيل الدخول ومزامنة الحساب</h2>
              <p className="text-xs text-zinc-400 font-medium">{currentConfig.name}</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-sm">
          
          {/* Step 1: Open Login Link */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-red-950/30 to-zinc-900 border border-red-900/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-red-400 uppercase tracking-wider">الخطوة 1: تسجيل الدخول بالموقع الأصلي</span>
              <span className="text-[11px] bg-red-500/20 text-red-300 px-2 py-0.5 rounded-full font-bold">رابط مباشر</span>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              افتح صفحة تسجيل الدخول الرسمية للموقع لتسجيل دخولك وتخطي اختبارات الحماية (Cloudflare Turnstile):
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={currentConfig.loginUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-black shadow-lg shadow-red-900/20 transition-all hover:scale-[1.02]"
              >
                <LogIn className="w-4 h-4" />
                <span>فتح صفحة تسجيل الدخول في نافذة جديدة</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>
              <a
                href={currentConfig.homeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-bold transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>الصفحة الرئيسية</span>
              </a>
            </div>
          </div>

          {/* Step 2: Session & Cookies Persistence */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>الخطوة 2: حفظ جلسة تسجيل الدخول (Cookies)</span>
              </label>
              <button
                type="button"
                onClick={handleCopyHelperScript}
                className="text-[11px] text-zinc-400 hover:text-red-400 flex items-center gap-1 transition-colors"
                title="نسخ كود لجلب الـ Cookie من وحدة التحكم (Console)"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'تم نسخ كود المساعد!' : 'كود استخراج الكوكيز بنقرة'}</span>
              </button>
            </div>
            
            <p className="text-xs text-zinc-400 leading-relaxed">
              بعد تسجيل الدخول في الموقع، الصق نص الـ Cookies هنا لحفظ جلسة حسابك وفتح جميع الفصول تلقائياً بدون حظر:
            </p>

            <textarea
              value={cookieInput}
              onChange={(e) => setCookieInput(e.target.value)}
              placeholder="مثال: cf_clearance=...; session=...; user_token=..."
              className="w-full h-24 bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-200 font-mono focus:border-red-500 outline-none transition-colors resize-none placeholder:text-zinc-600"
              dir="ltr"
            />
          </div>

          {/* Status and feedback */}
          {testMessage && (
            <div className={`p-3 rounded-xl flex items-start gap-2.5 text-xs font-medium ${
              testStatus === 'success' 
                ? 'bg-emerald-950/40 border border-emerald-800/40 text-emerald-300' 
                : testStatus === 'failed'
                ? 'bg-red-950/40 border border-red-800/40 text-red-300'
                : 'bg-zinc-800/60 border border-zinc-700/40 text-zinc-300'
            }`}>
              {testStatus === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
              {testStatus === 'failed' && <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />}
              {testStatus === 'testing' && <RefreshCw className="w-4 h-4 text-blue-400 shrink-0 mt-0.5 animate-spin" />}
              <span>{testMessage}</span>
            </div>
          )}

          {isSaved && (
            <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-950/20 border border-emerald-900/30 px-3 py-2 rounded-xl">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>الجلسة محفوظة حالياً لهذا المصدر ويتم إرسالها مع كل طلب تلقائياً.</span>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-zinc-800 bg-zinc-950/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {isSaved && (
              <button
                type="button"
                onClick={handleClear}
                className="px-3 py-2 bg-zinc-800/80 hover:bg-red-950/40 hover:text-red-400 text-zinc-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>مسح الجلسة</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testStatus === 'testing'}
              className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testStatus === 'testing' ? 'animate-spin' : ''}`} />
              <span>اختبار الاتصال</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-bold transition-colors"
            >
              إغلاق
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-black shadow-lg shadow-red-900/20 transition-all hover:scale-[1.02]"
            >
              حفظ ومزامنة الجلسة
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
