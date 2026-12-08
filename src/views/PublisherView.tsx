import React, { useState, useEffect } from 'react';
import { 
  Sparkles, Save, BookOpen, Send, FileText, CheckCircle2, 
  AlertTriangle, Loader2, Globe, Settings, Key, RefreshCw, 
  ChevronLeft, User, Copy, HelpCircle
} from 'lucide-react';

export default function PublisherView() {
  // WordPress Connection Settings
  const [siteUrl, setSiteUrl] = useState(() => localStorage.getItem('manhua_wp_site_url') || 'https://galaxynovels.com');
  const [username, setUsername] = useState(() => localStorage.getItem('manhua_wp_username') || '');
  const [password, setPassword] = useState(() => localStorage.getItem('manhua_wp_password') || '');
  const [postType, setPostType] = useState(() => localStorage.getItem('manhua_wp_post_type') || 'post');
  const [postStatus, setPostStatus] = useState(() => localStorage.getItem('manhua_wp_post_status') || 'draft');
  const [saveCreds, setSaveCreds] = useState(true);

  // Translation & Content Settings
  const [englishText, setEnglishText] = useState('');
  const [arabicText, setArabicText] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');
  const [customPrompt, setCustomPrompt] = useState('قم بترجمة النص الإنجليزي التالي المأخوذ من رواية إلى لغة عربية أدبية فصيحة وممتعة ومحبوكة أدبياً، وحافظ على تنسيق الفقرات بدقة ولا تقم بتغيير أسماء الشخصيات والتقنيات والمصطلحات الرئيسية إلا لتناسب السياق الأدبي الفصيح.');

  // UI States
  const [translating, setTranslating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [publishedPost, setPublishedPost] = useState<{ id: number; link: string; title: string; status: string } | null>(null);

  // Auto-save connection settings when updated if saveCreds is active
  useEffect(() => {
    if (saveCreds) {
      localStorage.setItem('manhua_wp_site_url', siteUrl);
      localStorage.setItem('manhua_wp_username', username);
      localStorage.setItem('manhua_wp_password', password);
      localStorage.setItem('manhua_wp_post_type', postType);
      localStorage.setItem('manhua_wp_post_status', postStatus);
    } else {
      localStorage.removeItem('manhua_wp_site_url');
      localStorage.removeItem('manhua_wp_username');
      localStorage.removeItem('manhua_wp_password');
      localStorage.removeItem('manhua_wp_post_type');
      localStorage.removeItem('manhua_wp_post_status');
    }
  }, [siteUrl, username, password, postType, postStatus, saveCreds]);

  // Translate with Gemini
  const handleTranslate = async () => {
    if (!englishText.trim()) {
      setStatusMessage({ type: 'error', text: 'يرجى إدخال النص الإنجليزي المراد ترجمته أولاً' });
      return;
    }

    setTranslating(true);
    setStatusMessage({ type: 'info', text: 'جاري الترجمة باستخدام ذكاء Gemini الاصطناعي الفائق...' });
    setPublishedPost(null);

    try {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: englishText, prompt: customPrompt }),
      });

      const data = await response.json();
      if (data.success && data.translatedText) {
        setArabicText(data.translatedText);
        setStatusMessage({ type: 'success', text: 'تمت الترجمة الأدبية بنجاح! يمكنك الآن مراجعة النص وتعديله.' });
        
        // Auto-extract chapter title if possible
        const titleMatch = englishText.match(/(?:Chapter| الفصل)\s*(\d+)/i);
        if (titleMatch && !chapterTitle) {
          setChapterTitle(`الفصل ${titleMatch[1]}`);
        }
      } else {
        throw new Error(data.error || 'حدث خطأ غير معروف في خادم الترجمة');
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: `فشلت الترجمة: ${err.message}` });
    } finally {
      setTranslating(false);
    }
  };

  // Publish to WordPress
  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteUrl || !username || !password || !chapterTitle || !arabicText) {
      setStatusMessage({ type: 'error', text: 'يرجى ملء جميع بيانات الاتصال، وعنوان الفصل، ومحتوى الفصل العربي.' });
      return;
    }

    setPublishing(true);
    setStatusMessage({ type: 'info', text: 'جاري إرسال ونشر الفصل إلى موقع الروايات الخاص بك...' });
    setPublishedPost(null);

    try {
      const response = await fetch('/api/wp/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteUrl,
          username,
          password,
          title: chapterTitle,
          content: arabicText,
          status: postStatus,
          postType
        }),
      });

      const data = await response.json();
      if (data.success && data.post) {
        setPublishedPost(data.post);
        setStatusMessage({ 
          type: 'success', 
          text: `تم نشر الفصل بنجاح بنمط (${postStatus === 'draft' ? 'مسودة' : 'منشور علني'})!` 
        });
      } else {
        throw new Error(data.error || 'فشلت عملية النشر');
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: `خطأ في النشر: ${err.message}` });
    } finally {
      setPublishing(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert('تم نسخ النص إلى الحافظة!');
  };

  // Helper stats
  const getWordCount = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0;
  const getCharCount = (text: string) => text.length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto py-4" dir="rtl">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-zinc-950/60 p-6 rounded-2xl border border-zinc-900 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
            <Sparkles className="w-6 h-6 text-red-500 animate-pulse" />
          </div>
          <div>
            <h2 className="text-xl font-black text-white">بوابة النشر التلقائي للمترجمين</h2>
            <p className="text-xs text-zinc-400 mt-0.5">ترجم فصولك الإنجليزية بذكاء Gemini الفائق وانشرها تلقائياً بضغطة زر إلى موقع رواياتك الخاص</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-500 bg-zinc-900/60 px-3 py-1.5 rounded-lg border border-zinc-800">
          <Globe className="w-4 h-4 text-emerald-500" />
          <span>يدعم مواقع ووردبريس (WordPress REST API)</span>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Connection Settings Sidebar */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-zinc-950/60 rounded-2xl border border-zinc-900 p-5 shadow-xl space-y-5">
            <div className="flex items-center gap-2 border-b border-zinc-900 pb-3">
              <Settings className="w-5 h-5 text-red-500" />
              <h3 className="text-sm font-black text-white">إعدادات الاتصال بموقع الروايات</h3>
            </div>

            <form className="space-y-4">
              {/* Site URL */}
              <div>
                <label className="block text-xs font-bold text-zinc-400 mb-1.5">رابط الموقع (WordPress URL)</label>
                <div className="relative">
                  <Globe className="absolute right-3 top-2.5 w-4 h-4 text-zinc-500" />
                  <input
                    type="url"
                    value={siteUrl}
                    onChange={(e) => setSiteUrl(e.target.value)}
                    placeholder="https://galaxynovels.com"
                    className="w-full bg-zinc-900/90 border border-zinc-800 rounded-xl py-2 pr-9 pl-3 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600 transition-colors"
                  />
                </div>
                <p className="text-[10px] text-zinc-500 mt-1">مثال: https://galaxynovels.com أو موقع الروايات الخاص بك</p>
              </div>

              {/* Username */}
              <div>
                <label className="block text-xs font-bold text-zinc-400 mb-1.5">اسم المستخدم (Username)</label>
                <div className="relative">
                  <User className="absolute right-3 top-2.5 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="اسم حساب المترجم الخاص بك"
                    className="w-full bg-zinc-900/90 border border-zinc-800 rounded-xl py-2 pr-9 pl-3 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600 transition-colors"
                  />
                </div>
              </div>

              {/* Application Password */}
              <div>
                <label className="block text-xs font-bold text-zinc-400 mb-1.5">كلمة مرور التطبيق (Application Password)</label>
                <div className="relative">
                  <Key className="absolute right-3 top-2.5 w-4 h-4 text-zinc-500" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="xxxx xxxx xxxx xxxx"
                    className="w-full bg-zinc-900/90 border border-zinc-800 rounded-xl py-2 pr-9 pl-3 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600 transition-colors"
                  />
                </div>
                <div className="bg-zinc-900/40 border border-zinc-800/60 p-2.5 rounded-xl mt-2 text-[10px] text-zinc-400 leading-relaxed">
                  <span className="font-bold text-red-400">💡 كيف تحصل على كلمة مرور التطبيق؟</span>
                  <ol className="list-decimal list-inside space-y-1 mt-1">
                    <li>ادخل إلى لوحة تحكم موقع رواياتك.</li>
                    <li>اذهب إلى: أعضاء (Users) ثم حسابك شخصياً.</li>
                    <li>انزل للأسفل إلى "كلمات مرور التطبيق" (Application Passwords).</li>
                    <li>اكتب اسماً مثل "ManhuaWorld" واضغط توليد، ثم انسخ الرمز المكون من 16 حرفاً والصقه هنا.</li>
                  </ol>
                </div>
              </div>

              {/* Post Type Selector */}
              <div>
                <label className="block text-xs font-bold text-zinc-400 mb-1.5">نوع المحتوى (Post Type)</label>
                <select
                  value={postType}
                  onChange={(e) => setPostType(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-zinc-800 rounded-xl py-2 px-3 text-xs text-zinc-100 focus:outline-none focus:border-red-600 transition-colors"
                >
                  <option value="post">مقالة عادية (Standard Post)</option>
                  <option value="chapter">فصل رواية (Chapter Custom Post Type)</option>
                </select>
                <p className="text-[10px] text-zinc-500 mt-1">الروايات المترجمة في بعض المواقع تستخدم نوع "chapter" أو "post"</p>
              </div>

              {/* Post Status */}
              <div>
                <label className="block text-xs font-bold text-zinc-400 mb-1.5">حالة النشر المطلوبة</label>
                <select
                  value={postStatus}
                  onChange={(e) => setPostStatus(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-zinc-800 rounded-xl py-2 px-3 text-xs text-zinc-100 focus:outline-none focus:border-red-600 transition-colors"
                >
                  <option value="draft">حفظ كمسودة (Draft) - آمن للمراجعة</option>
                  <option value="publish">نشر علني مباشر (Publish)</option>
                </select>
              </div>

              {/* Save Credentials Checkbox */}
              <div className="flex items-center gap-2 pt-2 border-t border-zinc-900">
                <input
                  type="checkbox"
                  id="save-creds-checkbox"
                  checked={saveCreds}
                  onChange={(e) => setSaveCreds(e.target.checked)}
                  className="rounded border-zinc-800 text-red-600 focus:ring-red-500"
                />
                <label htmlFor="save-creds-checkbox" className="text-xs font-bold text-zinc-400 cursor-pointer select-none">
                  حفظ بيانات الاتصال بشكل آمن في المتصفح
                </label>
              </div>
            </form>
          </div>
        </div>

        {/* Translation & Publishing Workbench */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Status Message Display */}
          {statusMessage && (
            <div className={`p-4 rounded-xl border flex items-start gap-3 shadow-md animate-fadeIn ${
              statusMessage.type === 'success' 
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                : statusMessage.type === 'error'
                  ? 'bg-red-500/10 border-red-500/20 text-red-400'
                  : 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
            }`}>
              <div className="mt-0.5">
                {statusMessage.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                {statusMessage.type === 'error' && <AlertTriangle className="w-5 h-5 text-red-500" />}
                {statusMessage.type === 'info' && <RefreshCw className="w-5 h-5 text-indigo-500 animate-spin" />}
              </div>
              <div className="flex-grow">
                <p className="text-xs font-bold">{statusMessage.text}</p>
                {publishedPost && statusMessage.type === 'success' && (
                  <div className="mt-2.5 flex items-center gap-3">
                    <a 
                      href={publishedPost.link} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] rounded-lg transition-all"
                    >
                      عرض الفصل المنشور في الموقع 🌐
                    </a>
                    <button 
                      onClick={() => copyToClipboard(publishedPost.link)}
                      className="px-3 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-[11px] rounded-lg transition-all border border-zinc-800"
                    >
                      نسخ الرابط
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Step 1: Input English Text & Translate */}
          <div className="bg-zinc-950/60 rounded-2xl border border-zinc-900 p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-red-500" />
                <h3 className="text-sm font-black text-white">الخطوة 1: النص الإنجليزي المراد ترجمته (EN Raw)</h3>
              </div>
              <span className="text-[10px] text-zinc-500">الكلمات: {getWordCount(englishText)} | الحروف: {getCharCount(englishText)}</span>
            </div>

            <textarea
              value={englishText}
              onChange={(e) => setEnglishText(e.target.value)}
              placeholder="الصق النص الأصلي للفصل هنا باللغة الإنجليزية..."
              className="w-full h-44 bg-zinc-900/60 border border-zinc-800 rounded-xl p-4 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600 transition-colors custom-scrollbar"
              dir="ltr"
            />

            {/* Custom translation prompt settings */}
            <details className="group">
              <summary className="flex items-center gap-1 text-xs text-zinc-400 cursor-pointer select-none hover:text-white transition-colors">
                <Settings className="w-3.5 h-3.5" />
                <span>إعدادات الترجمة بالذكاء الاصطناعي (تخصيص نمط الرواية)</span>
              </summary>
              <div className="mt-3 p-4 bg-zinc-900/30 border border-zinc-900 rounded-xl space-y-3">
                <label className="block text-xs font-bold text-zinc-400">توجيهات المترجم لـ Gemini:</label>
                <textarea
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  rows={2}
                  className="w-full bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-300 focus:outline-none"
                />
                <p className="text-[10px] text-zinc-500">يمكنك إعطاء تعليمات مثل: "اجعل أسلوب الترجمة مضحكاً"، "ركز على الفخامة اللغوية"، "استخدم مصطلحات صينية أصلية للمزارعين".</p>
              </div>
            </details>

            <button
              onClick={handleTranslate}
              disabled={translating || !englishText.trim()}
              className="w-full py-3 bg-red-600 hover:bg-red-700 disabled:bg-zinc-800 disabled:opacity-30 disabled:text-zinc-500 text-white font-black rounded-xl text-sm transition-all shadow-lg shadow-red-950/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
            >
              {translating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>جاري صياغة الترجمة الأدبية...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5 text-yellow-300 animate-pulse" />
                  <span>ترجمة فورية بذكاء اصطناعي أدبي فصيح ✍️</span>
                </>
              )}
            </button>
          </div>

          {/* Step 2: Edit Arabized Output & Publish */}
          <div className="bg-zinc-950/60 rounded-2xl border border-zinc-900 p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-red-500" />
                <h3 className="text-sm font-black text-white">الخطوة 2: مراجعة النص العربي وصياغة الفصل</h3>
              </div>
              <span className="text-[10px] text-zinc-500">الكلمات: {getWordCount(arabicText)} | الحروف: {getCharCount(arabicText)}</span>
            </div>

            {/* Title fields */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-zinc-400 mb-1.5">عنوان الفصل المراد نشره</label>
                <input
                  type="text"
                  value={chapterTitle}
                  onChange={(e) => setChapterTitle(e.target.value)}
                  placeholder="مثال: الفصل 901: سيد السيف العظيم"
                  className="w-full bg-zinc-900/90 border border-zinc-800 rounded-xl py-2.5 px-3.5 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-400 mb-1.5">الحالة الحالية</label>
                <div className="bg-zinc-900 px-3.5 py-2.5 rounded-xl border border-zinc-800 text-xs font-bold text-zinc-400">
                  {arabicText ? 'جاهز للنشر 🚀' : 'ينتظر الترجمة ⏳'}
                </div>
              </div>
            </div>

            <textarea
              value={arabicText}
              onChange={(e) => setArabicText(e.target.value)}
              placeholder="سيظهر النص العربي المترجم هنا تلقائياً، ويمكنك تعديله أو إضافة لمساتك الخاصة كـ مترجم..."
              className="w-full h-80 bg-zinc-900/60 border border-zinc-800 rounded-xl p-4 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-red-600 transition-colors custom-scrollbar leading-relaxed"
              dir="rtl"
            />

            <div className="flex flex-col sm:flex-row items-center gap-3">
              <button
                onClick={() => copyToClipboard(arabicText)}
                disabled={!arabicText}
                className="w-full sm:w-auto px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold rounded-xl text-xs transition-all border border-zinc-800 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>نسخ النص العربي المترجم</span>
              </button>

              <button
                onClick={handlePublish}
                disabled={publishing || !arabicText || !chapterTitle}
                className="flex-grow w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-zinc-800 disabled:opacity-30 disabled:text-zinc-500 text-white font-black rounded-xl text-sm transition-all shadow-lg shadow-emerald-950/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>جاري الاتصال والرفع على ووردبريس...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-5 h-5" />
                    <span>نشر الفصل الآن إلى موقع الروايات 🚀</span>
                  </>
                )}
              </button>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}