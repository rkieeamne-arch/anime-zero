import React, { useState, useEffect } from 'react';
import { 
  ArrowRight, DownloadCloud, HardDrive, Gamepad2, 
  Calendar, Monitor, Loader2, Image as ImageIcon, Star
} from 'lucide-react';
import { GameDetails } from '../types';
import { fetchGameDetails } from '../sources/gamesFetch';

interface GameDetailsViewProps {
  gameId: string;
  onBack: () => void;
}

export default function GameDetailsView({ gameId, onBack }: GameDetailsViewProps) {
  const [game, setGame] = useState<GameDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingLink, setDownloadingLink] = useState<string | null>(null);
  const [downloadSuccessLink, setDownloadSuccessLink] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleDownload = async (url: string) => {
    try {
      setDownloadingLink(url);
      setDownloadError(null);
      setDownloadSuccessLink(null);

      const res = await fetch(`/api/games/resolve-download?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      
      if (data.url) {
        // Use the backend proxy to stream the download and bypass referer blocks
        const streamUrl = `/api/games/download-stream?url=${encodeURIComponent(data.url)}`;
        
        // Trigger download via a hidden iframe so the main page never navigates away or turns white
        const iframe = document.createElement('iframe');
        iframe.style.display = 'none';
        iframe.src = streamUrl;
        document.body.appendChild(iframe);
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
        }, 30000);

        setDownloadSuccessLink(url);
        setTimeout(() => setDownloadSuccessLink(null), 8000);
      } else {
        setDownloadError('لم نتمكن من جلب رابط التحميل المباشر.');
      }
    } catch (err) {
      console.error('Failed to resolve download link:', err);
      setDownloadError('حدث خطأ أثناء بدء التحميل. حاول مجدداً.');
    } finally {
      setDownloadingLink(null);
    }
  };

  useEffect(() => {
    const loadDetails = async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await fetchGameDetails(gameId);
        if (data) {
          setGame(data);
        } else {
          setError('لم نتمكن من العثور على تفاصيل اللعبة.');
        }
      } catch (err) {
        setError('حدث خطأ أثناء تحميل التفاصيل.');
      } finally {
        setLoading(false);
      }
    };
    
    loadDetails();
  }, [gameId]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen text-zinc-400 gap-4" dir="rtl">
        <Loader2 className="w-10 h-10 animate-spin text-blue-500" />
        <p className="font-medium animate-pulse">جاري جلب تفاصيل اللعبة وروابط التحميل...</p>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen text-zinc-400 gap-4" dir="rtl">
        <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
          <Gamepad2 className="w-8 h-8 text-red-500" />
        </div>
        <p className="font-bold text-white">{error || 'حدث خطأ غير معروف'}</p>
        <button 
          onClick={onBack}
          className="px-6 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-sm text-white font-bold transition-colors"
        >
          العودة
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 min-h-screen" dir="rtl">
      
      {/* Top Nav */}
      <div className="flex items-center gap-4 mb-8">
        <button 
          onClick={onBack}
          className="p-2 sm:p-2.5 rounded-full hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors bg-zinc-900 border border-zinc-800 shadow-sm"
        >
          <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6" />
        </button>
        <h2 className="text-sm font-bold text-zinc-400">العودة لعالم الألعاب</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        
        {/* Right Column (Cover & Quick Info) */}
        <div className="space-y-6 lg:sticky lg:top-24">
          <div className="rounded-3xl overflow-hidden bg-zinc-900 border border-zinc-800 shadow-2xl relative aspect-[3/4]">
            <img referrerPolicy="no-referrer" 
              src={game.coverUrl || undefined} 
              alt={game.title}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-transparent to-transparent" />
            <div className="absolute bottom-0 inset-x-0 p-6 flex flex-col gap-2">
              <span className="px-3 py-1 bg-blue-600 text-white text-[10px] font-black rounded-full w-fit uppercase tracking-wider">
                {game.source}
              </span>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Monitor className="w-4 h-4 text-blue-400" />
              معلومات اللعبة
            </h3>
            <ul className="space-y-3 text-xs">
              {game.size && (
                <li className="flex items-center justify-between">
                  <span className="text-zinc-500 font-medium">حجم اللعبة</span>
                  <span className="text-zinc-200 font-bold flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-zinc-400" />
                    {game.size}
                  </span>
                </li>
              )}
              {game.category && (
                <li className="flex items-center justify-between">
                  <span className="text-zinc-500 font-medium">التصنيف</span>
                  <span className="text-zinc-200 font-bold">{game.category}</span>
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Left Column (Title, Description, Downloads, Media) */}
        <div className="lg:col-span-2 space-y-8">
          
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-5xl font-black text-white leading-tight font-display tracking-tight">
              {game.title}
            </h1>
            
            <div className="flex flex-wrap gap-2 pt-2">
              <span className="px-3 py-1 bg-zinc-900 border border-zinc-800 text-zinc-300 text-[11px] font-bold rounded-lg flex items-center gap-1.5">
                <Gamepad2 className="w-3.5 h-3.5 text-blue-500" />
                لعبة كمبيوتر (PC)
              </span>
            </div>
          </div>

          {/* Description */}
          {game.description && (
            <div className="bg-zinc-900 border border-zinc-800 p-6 rounded-3xl space-y-4">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Star className="w-4 h-4 text-blue-400" />
                عن اللعبة
              </h3>
              <p className="text-sm leading-relaxed text-zinc-400 whitespace-pre-wrap font-medium">
                {game.description}
              </p>
            </div>
          )}

          {/* Downloads Section */}
          <div className="bg-gradient-to-br from-blue-950/30 to-zinc-950 border border-blue-900/30 p-6 sm:p-8 rounded-3xl space-y-6 shadow-xl shadow-blue-950/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-blue-900/20 pb-6">
              <div className="space-y-1">
                <h3 className="text-xl font-black text-white flex items-center gap-3 font-display">
                  <DownloadCloud className="w-6 h-6 text-blue-500" />
                  روابط التحميل
                </h3>
                <p className="text-xs font-medium text-zinc-500">
                  قم بتحميل اللعبة بروابط مباشرة من المصدر الأصلي
                </p>
              </div>
            </div>

            {downloadError && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl text-xs font-bold text-center">
                {downloadError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {game.downloadLinks.length > 0 ? (
                game.downloadLinks.map((link, idx) => (
                  <div key={idx} className="flex flex-col gap-1">
                    <button 
                      onClick={() => handleDownload(link.url)}
                      disabled={downloadingLink === link.url}
                      className="group relative flex items-center justify-between p-4 bg-zinc-900/80 hover:bg-blue-600 border border-zinc-800 hover:border-blue-500 rounded-2xl transition-all duration-300 overflow-hidden cursor-pointer shadow-sm hover:shadow-lg hover:shadow-blue-900/20 disabled:opacity-50 disabled:cursor-not-allowed text-right w-full"
                    >
                      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-0 group-hover:opacity-10 mix-blend-overlay transition-opacity" />
                      
                      <div className="flex items-center gap-4 relative z-10">
                        <div className="w-10 h-10 rounded-xl bg-zinc-950 group-hover:bg-blue-700 flex items-center justify-center transition-colors shrink-0">
                          <HardDrive className="w-5 h-5 text-zinc-400 group-hover:text-white transition-colors" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-white group-hover:text-white transition-colors">
                            {link.name}
                          </div>
                          {link.size && (
                            <div className="text-[10px] text-zinc-500 group-hover:text-blue-200 transition-colors font-medium mt-0.5">
                              {link.size}
                            </div>
                          )}
                        </div>
                      </div>
                      
                      {downloadingLink === link.url ? (
                        <div className="flex items-center gap-2 text-xs font-bold text-blue-400 group-hover:text-white relative z-10">
                          <span>جاري التحضير...</span>
                          <Loader2 className="w-5 h-5 text-blue-400 animate-spin shrink-0" />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 relative z-10">
                          <span className="text-xs font-bold text-zinc-400 group-hover:text-white">تحميل مباشر</span>
                          <DownloadCloud className="w-5 h-5 text-zinc-500 group-hover:text-white transition-colors shrink-0" />
                        </div>
                      )}
                    </button>
                    {downloadSuccessLink === link.url && (
                      <p className="text-[11px] font-bold text-emerald-400 pr-2 flex items-center gap-1 animate-fadeIn">
                        ✓ بدأ التحميل المباشر بنجاح!
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <div className="col-span-full p-4 text-center text-sm font-bold text-zinc-500 bg-zinc-900/50 rounded-2xl border border-zinc-800">
                  لا توجد روابط تحميل متاحة
                </div>
              )}
            </div>
          </div>

          {/* Screenshots Gallery */}
          {game.images && game.images.length > 0 && (
            <div className="space-y-6">
              <h3 className="text-lg font-black text-white flex items-center gap-2 font-display">
                <ImageIcon className="w-5 h-5 text-blue-500" />
                صور من اللعبة
              </h3>
              
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {game.images.map((imgUrl, idx) => (
                  <div key={idx} className="aspect-video rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 group relative">
                    <img referrerPolicy="no-referrer" 
                      src={imgUrl || undefined} 
                      alt={`لقطة شاشة ${idx + 1}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>

    </div>
  );
}
