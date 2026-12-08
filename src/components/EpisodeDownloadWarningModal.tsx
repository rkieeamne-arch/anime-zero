import { useEffect } from 'react';
import { AlertTriangle, Download, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { EpisodeDownloadLink } from '../utils/animeScraper';

export function isCleanAdFreeHost(link: EpisodeDownloadLink): boolean {
  const hay = `${link.serverName} ${link.url}`.toLowerCase();
  return hay.includes('mediafire.com') || hay.includes('mega.nz');
}

interface EpisodeDownloadWarningModalProps {
  link: EpisodeDownloadLink | null;
  allLinks?: EpisodeDownloadLink[];
  onClose: () => void;
  onSwitchLink?: (alternative: EpisodeDownloadLink) => void;
}

export default function EpisodeDownloadWarningModal({
  link,
  allLinks = [],
  onClose,
  onSwitchLink,
}: EpisodeDownloadWarningModalProps) {
  useEffect(() => {
    if (!link) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [link, onClose]);

  if (!link) return null;

  const isClean = isCleanAdFreeHost(link);
  const cleanAlternatives = !isClean
    ? allLinks.filter(
        (alt) =>
          !alt.url.startsWith('lazy://') &&
          isCleanAdFreeHost(alt) &&
          alt.url !== link.url
      ).slice(0, 2)
    : [];

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="تنبيه قبل التحميل"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#16131a] border border-amber-500/35 shadow-2xl overflow-hidden text-right"
        dir="rtl"
      >
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-300 text-sm font-black">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>تنبيه قبل التحميل</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق التنبيه"
            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 space-y-1.5 text-xs leading-relaxed text-[#f3e9df]">
            <p>
              بعض روابط التنزيل قد تحتوي على إعلانات خارجية خارجة عن إرادة الموقع.
            </p>
            <p className="text-emerald-300 font-bold">
              أكثر الروابط النظيفة من الإعلانات (إن وُجدت في الحلقة) هي:{' '}
              <span dir="ltr" className="font-mono underline decoration-emerald-400/50">
                mediafire.com
              </span>{' '}
              و{' '}
              <span dir="ltr" className="font-mono underline decoration-emerald-400/50">
                mega.nz
              </span>
              .
            </p>
          </div>

          <div className="rounded-xl bg-[#100f14] border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate" dir="ltr">
                {link.serverName}
              </div>
              <div className="text-[11px] text-[#bba698] truncate">
                {link.quality} · {link.language}
              </div>
            </div>
            {isClean && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>رابط نظيف</span>
              </span>
            )}
          </div>

          {cleanAlternatives.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-emerald-300">
                روابط أنظف متوفرة لهذه الحلقة:
              </div>
              <div className="flex flex-wrap gap-2">
                {cleanAlternatives.map((alt, i) => (
                  <button
                    key={`${alt.serverName}-${i}`}
                    type="button"
                    onClick={() => onSwitchLink?.(alt)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span dir="ltr">{alt.serverName}</span>
                    <span className="text-[10px] opacity-80">({alt.quality})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] btn-brown px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="min-h-[40px] btn-crimson px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>متابعة التحميل</span>
              <ExternalLink className="w-3 h-3 opacity-85" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
