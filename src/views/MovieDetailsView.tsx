import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  ArrowLeft, Film, Clock, Download, Play, 
  Server, Sparkles, ExternalLink, Lightbulb, LightbulbOff,
  Share2, CheckCircle2, ChevronRight, Loader2, AlertCircle, Eye
} from 'lucide-react';
import { MovieDetails, MovieServer, Movie } from '../types';
import { fetchMovieDetails } from '../utils/moviesScraper';

interface MovieDetailsViewProps {
  movieId: string;
  onBack: () => void;
  onSelectMovie: (id: string) => void;
}

export default function MovieDetailsView({ movieId, onBack, onSelectMovie }: MovieDetailsViewProps) {
  const [movie, setMovie] = useState<MovieDetails | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Active streaming server
  const [activeServer, setActiveServer] = useState<MovieServer | null>(null);
  const [isCinemaMode, setIsCinemaMode] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    async function loadDetails() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchMovieDetails(movieId);
        if (data) {
          setMovie(data);
          // Set first streaming server as default, or fallback to first server
          const streamServer = data.servers.find(s => s.type === 'stream' && s.embedUrl);
          setActiveServer(streamServer || data.servers[0] || null);
        } else {
          setError('تعذر العثور على بيانات الفيلم المطلوب.');
        }
      } catch (err: any) {
        console.error(err);
        setError('حدث خطأ أثناء تحميل بيانات وسيرفرات الفيلم.');
      } finally {
        setLoading(false);
      }
    }
    loadDetails();
  }, [movieId]);

  const handleShare = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const streamServers = movie?.servers.filter(s => s.type === 'stream' && s.embedUrl) || [];
  const downloadServers = movie?.servers.filter(s => s.type === 'download' || !s.embedUrl) || [];

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-4 text-center">
        <Loader2 className="w-10 h-10 text-red-500 animate-spin" />
        <p className="text-sm font-bold text-zinc-400">جاري جلب تفاصيل الفيلم وسيرفرات المشاهدة والتحميل...</p>
      </div>
    );
  }

  if (error || !movie) {
    return (
      <div className="py-16 text-center space-y-4 max-w-md mx-auto bg-zinc-900/50 p-6 rounded-2xl border border-zinc-800" dir="rtl">
        <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
        <h3 className="text-base font-black text-white">{error || 'الفيلم غير متاح'}</h3>
        <button
          onClick={onBack}
          className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
        >
          العودة لعالم الأفلام
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.35 }}
      className={`space-y-8 max-w-6xl mx-auto py-2 text-right transition-colors duration-500 ${
        isCinemaMode ? 'bg-black/90 p-4 rounded-3xl' : ''
      }`}
      dir="rtl"
    >
      {/* 1. Top Navigation Bar */}
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 text-xs sm:text-sm font-bold transition-all cursor-pointer shadow"
          id="movie-back-btn"
        >
          <ChevronRight className="w-4 h-4 text-red-500" />
          <span>العودة للأفلام</span>
        </button>

        <div className="flex items-center gap-2">
          {/* Cinema Mode Toggle */}
          <button
            onClick={() => setIsCinemaMode(!isCinemaMode)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
              isCinemaMode 
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' 
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border-zinc-800'
            }`}
            title="وضع السينما (إغلاق الإضاءة)"
          >
            {isCinemaMode ? <Lightbulb className="w-3.5 h-3.5 text-amber-400" /> : <LightbulbOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isCinemaMode ? 'إلغاء وضع السينما' : 'وضع السينما'}</span>
          </button>

          {/* Share Button */}
          <button
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-xs font-bold transition-all cursor-pointer"
          >
            {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? 'تم النسخ!' : 'مشاركة'}</span>
          </button>
        </div>
      </div>

      {/* 2. Movie Header Info Card */}
      {!isCinemaMode && (
        <div className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 p-6 sm:p-8 shadow-2xl">
          {/* Ambient Glow */}
          <div
            className="absolute inset-0 bg-cover bg-center opacity-15 scale-105 filter blur-2xl"
            style={{ backgroundImage: `url(${movie.poster})` }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/80 to-transparent" />

          <div className="relative z-10 flex flex-col md:flex-row items-center md:items-start gap-6">
            {/* Movie Poster */}
            <div className="w-40 sm:w-48 aspect-[2/3] rounded-2xl overflow-hidden shadow-2xl border-2 border-red-500/50 shrink-0 bg-zinc-900">
              <img
                src={movie.poster}
                alt={movie.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>

            {/* Movie Details */}
            <div className="flex-1 text-center md:text-right space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/10 border border-red-500/30 text-red-400 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>مشاهدة وتحميل مباشر</span>
              </div>

              <h1 className="text-xl sm:text-3xl font-black text-white leading-tight">
                {movie.title}
              </h1>

              {movie.duration && (
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 text-xs text-zinc-400">
                  <span className="flex items-center gap-1 bg-zinc-900/80 px-2.5 py-1 rounded-lg border border-zinc-800">
                    <Clock className="w-3.5 h-3.5 text-red-500" />
                    المدة: {movie.duration}
                  </span>
                  <span className="flex items-center gap-1 bg-zinc-900/80 px-2.5 py-1 rounded-lg border border-zinc-800">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    الجودة: أصلية عالية الدقة
                  </span>
                </div>
              )}

              {movie.description && (
                <div className="pt-1">
                  <h4 className="text-xs font-bold text-zinc-400 mb-1">قصة الفيلم:</h4>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed font-sans max-h-36 overflow-y-auto pr-1">
                    {movie.description}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Cinema Video Player (If streaming embed available) */}
      {activeServer && activeServer.embedUrl && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Play className="w-5 h-5 text-red-500 fill-red-500" />
              <h3 className="text-base sm:text-lg font-black text-white">
                مشغل العرض المباشر ({activeServer.name})
              </h3>
            </div>
            <span className="text-xs text-zinc-400">إذا واجهت بطء يمكنك التبديل أو استخدام روابط التحميل أدناه</span>
          </div>

          {/* Video Iframe Container */}
          <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border-2 border-zinc-800 shadow-2xl">
            <iframe
              src={activeServer.embedUrl}
              className="w-full h-full border-0"
              allowFullScreen
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              title={movie.title}
            />
          </div>
        </div>
      )}

      {/* 4. High-Speed Cloud Download & Streaming Servers */}
      <div className="space-y-4 bg-zinc-900/40 p-6 rounded-2xl border border-zinc-800">
        <div className="flex items-center gap-2 pb-2 border-b border-zinc-800">
          <Download className="w-5 h-5 text-red-500" />
          <div>
            <h3 className="text-base sm:text-lg font-black text-white">
              سيرفرات المشاهدة والتحميل السحابي السريع
            </h3>
            <p className="text-xs text-zinc-400">
              روابط مباشرة تدعم الاستكمال وبأعلى سرعة ممكنة بدون نوافذ منبثقة مزعجة
            </p>
          </div>
        </div>

        {movie.servers.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">لا توجد سيرفرات خارجية مسجلة لهذا الفيلم حالياً.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {movie.servers.map((server, idx) => {
              const isStream = server.type === 'stream' && server.embedUrl;
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3.5 bg-zinc-950/80 hover:bg-zinc-900 border border-zinc-800/90 hover:border-red-500/50 rounded-xl transition-all shadow group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-red-600/10 text-red-400 border border-red-500/20 flex items-center justify-center group-hover:scale-105 transition-transform">
                      {isStream ? <Play className="w-4 h-4 fill-red-400" /> : <Server className="w-4 h-4" />}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-zinc-200 group-hover:text-red-400 transition-colors">
                        {server.name}
                      </h4>
                      <span className="text-[10px] text-zinc-500">
                        {isStream ? 'مشغل مدمج / مباشر' : 'سيرفر تحميل سحابي'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isStream && (
                      <button
                        onClick={() => setActiveServer(server)}
                        className={`text-xs px-2.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                          activeServer?.url === server.url
                            ? 'bg-red-600 text-white shadow'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        }`}
                      >
                        تشغيل
                      </button>
                    )}
                    <a
                      href={server.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-xs bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white px-2.5 py-1.5 rounded-lg border border-zinc-800 transition-all cursor-pointer"
                      title="فتح في علامة تبويب جديدة"
                    >
                      <span>فتح</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Related Movies */}
      {movie.relatedMovies && movie.relatedMovies.length > 0 && (
        <div className="space-y-4 pt-4">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-red-500" />
            <h3 className="text-base sm:text-lg font-black text-white">
              أفلام مقترحة قد تعجبك
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {movie.relatedMovies.map((relMovie) => (
              <motion.div
                key={relMovie.id}
                whileHover={{ scale: 1.03, y: -4 }}
                transition={{ duration: 0.2 }}
                onClick={() => onSelectMovie(relMovie.id)}
                className="group relative bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800/80 hover:border-red-500/50 rounded-2xl overflow-hidden shadow-lg cursor-pointer transition-all flex flex-col"
              >
                <div className="relative aspect-[2/3] overflow-hidden bg-zinc-950">
                  <img
                    src={relMovie.poster}
                    alt={relMovie.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-108"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-transparent to-transparent opacity-80" />
                  
                  {/* Play icon overlay */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
                    <div className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-4 h-4 fill-white mr-0.5" />
                    </div>
                  </div>
                </div>

                <div className="p-2.5 flex-1 flex flex-col justify-between">
                  <h4 className="text-xs font-bold text-zinc-200 line-clamp-2 leading-snug group-hover:text-red-400 transition-colors">
                    {relMovie.title}
                  </h4>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}
