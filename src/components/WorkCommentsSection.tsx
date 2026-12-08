import React, { useState, useEffect, useMemo, useCallback } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import {
  MessageSquare,
  Send,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  ArrowUpDown,
} from "lucide-react";
import {
  addWorkComment,
  deleteWorkComment,
  fetchWorkComments,
  WorkCommentRecord,
} from "../lib/firebaseDb";
import { buildCanonicalCommentWorkKey, WorkKind } from "../utils/hiddenWorksFilter";

interface WorkCommentsSectionProps {
  workKind: WorkKind;
  workId?: string;
  workTitle: string;
  workSourceUrl?: string;
  firebaseUser: FirebaseUser | null;
  isAdmin: boolean;
  profileDisplayName?: string;
  profileAvatarUrl?: string;
  onGoogleLogin?: () => Promise<void>;
}

const PLACEHOLDER_TITLES = new Set([
  "",
  "جاري التحميل...",
  "جاري تحميل العمل...",
]);

function CommentAvatar({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initial = (name || "ع").trim().charAt(0).toUpperCase() || "ع";
  const safeSrc =
    avatarUrl &&
    (avatarUrl.startsWith("https://") || avatarUrl.startsWith("http://"))
      ? avatarUrl
      : "";

  if (!safeSrc || failed) {
    return (
      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-red-700/70 to-purple-800/70 border border-white/15 flex items-center justify-center text-xs font-black text-white shrink-0">
        {initial}
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
    />
  );
}

function formatCommentDate(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return "الآن";
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `منذ ${diffHr} س`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `منذ ${diffDay} ي`;
  return new Date(ts).toLocaleDateString("ar-EG", {
    month: "short",
    day: "numeric",
  });
}

export default function WorkCommentsSection({
  workKind,
  workId,
  workTitle,
  workSourceUrl,
  firebaseUser,
  isAdmin,
  profileDisplayName,
  profileAvatarUrl,
  onGoogleLogin,
}: WorkCommentsSectionProps) {
  const cleanTitle = (workTitle || "").trim();
  const isReadyTitle = !PLACEHOLDER_TITLES.has(cleanTitle);

  const workKey = useMemo(() => {
    if (!isReadyTitle) return "";
    return buildCanonicalCommentWorkKey(workKind, workId, cleanTitle, workSourceUrl);
  }, [isReadyTitle, workKind, workId, cleanTitle, workSourceUrl]);

  const [comments, setComments] = useState<WorkCommentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(
    () => new Set()
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    if (!workKey) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const items = await fetchWorkComments(workKey);
      setComments(items);
    } catch (err) {
      console.warn("Failed fetching work comments:", err);
      setErrorMsg("تعذر تحميل التعليقات حالياً.");
    } finally {
      setLoading(false);
    }
  }, [workKey]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  const sortedComments = useMemo(() => {
    const arr = [...comments];
    if (sortOrder === "oldest") {
      arr.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
    } else {
      arr.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return arr;
  }, [comments, sortOrder]);

  const activeDisplayName = (
    profileDisplayName ||
    firebaseUser?.displayName ||
    "عضو Anime Zero"
  )
    .trim()
    .slice(0, 60);

  const activeAvatarUrl =
    profileAvatarUrl &&
    (profileAvatarUrl.startsWith("https://") ||
      profileAvatarUrl.startsWith("http://"))
      ? profileAvatarUrl
      : firebaseUser?.photoURL || "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !workKey || submitting) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await addWorkComment(firebaseUser.uid, {
        workKey,
        workKind,
        workTitle: cleanTitle,
        authorName: activeDisplayName,
        authorAvatar: activeAvatarUrl,
        isAdminAuthor: isAdmin,
        isSpoiler,
        text: trimmed,
      });
      setComments((prev) => [created, ...prev]);
      setText("");
      setIsSpoiler(false);
    } catch (err) {
      console.warn("Failed adding work comment:", err);
      setErrorMsg("تعذر إرسال التعليق حالياً. حاول مجدداً.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (!firebaseUser || deletingId) return;
    setDeletingId(commentId);
    setErrorMsg(null);
    try {
      await deleteWorkComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      console.warn("Failed deleting work comment:", err);
      setErrorMsg("تعذر حذف التعليق.");
    } finally {
      setDeletingId(null);
    }
  };

  const toggleRevealSpoiler = (id: string) => {
    setRevealedSpoilers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section
      className="rounded-2xl bg-[#18171c] border border-white/[0.07] p-4 sm:p-6 space-y-5"
      dir="rtl"
      id="work-comments-section"
      aria-label="تعليقات القراء حول العمل"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-4 h-4 text-red-400 shrink-0" />
          <h2 className="text-base sm:text-lg font-black text-white">
            التعليقات على العمل
          </h2>
          <span className="text-xs font-bold text-zinc-400 tabular-nums">
            · {comments.length}
          </span>
        </div>

        {comments.length > 1 && (
          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === "newest" ? "oldest" : "newest"))
            }
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#111015] hover:bg-[#222028] border border-white/[0.08] text-zinc-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-red-400" />
            <span>{sortOrder === "newest" ? "الأحدث أولاً" : "الأقدم أولاً"}</span>
          </button>
        )}
      </div>

      {/* Composer (Google Sign-In Exclusive) */}
      {!firebaseUser ? (
        <div className="rounded-2xl bg-[#121116] border border-white/[0.08] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-xs sm:text-sm font-black text-white">
              شارك برأيك حول هذا العمل
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              إضافة التعليقات متاحة حصرياً للحسابات المسجلة عبر غوغل للحفاظ على جودة النقاش. يمكنك قراءة جميع التعليقات بحرية.
            </p>
          </div>

          {onGoogleLogin && (
            <button
              type="button"
              disabled={loginBusy}
              onClick={async () => {
                setLoginBusy(true);
                try {
                  await onGoogleLogin();
                } finally {
                  setLoginBusy(false);
                }
              }}
              id="comments-google-signin-btn"
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 text-xs font-black inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-sm transition-all disabled:opacity-60"
            >
              {loginBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-2H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.2 7.3l3.2 2.3C7.2 7.6 9.4 6 12 6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 8.2 2 4.9 4.2 3.2 7.3z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 22c2.6 0 4.9-.9 6.5-2.4l-3-2.5c-.8.6-1.9 1-3.5 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5C4.9 19.7 8.2 22 12 22z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.6 12.2c0-.7-.1-1.2-.2-2H12v3.9h5.5c-.3 1.3-1 2.4-2 3.1l3 2.5c1.8-1.6 3.1-4.1 3.1-7.5z"
                  />
                </svg>
              )}
              <span>تسجيل الدخول عبر غوغل</span>
            </button>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#121116] border border-white/[0.08] p-3.5 sm:p-4 space-y-3"
          id="work-comment-form"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <CommentAvatar name={activeDisplayName} avatarUrl={activeAvatarUrl} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs sm:text-sm font-black text-white truncate">
                    {activeDisplayName}
                  </span>
                  {isAdmin && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-400 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>الإدارة</span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-500">
                  التعليق يظهر في صفحة العمل فقط
                </p>
              </div>
            </div>

            <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
              {text.length}/600
            </span>
          </div>

          <textarea
            rows={3}
            maxLength={600}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="اكتب رأيك أو انطباعك عن العمل بشكل محترم..."
            disabled={!isReadyTitle || submitting}
            className="w-full rounded-xl bg-[#0b0a0e] border border-white/[0.08] focus:border-red-500 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 outline-none resize-none transition-colors"
            id="work-comment-textarea"
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setIsSpoiler((prev) => !prev)}
              aria-pressed={isSpoiler}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isSpoiler
                  ? "bg-amber-500/15 border-amber-500/45 text-amber-300"
                  : "bg-[#17161c] border-white/[0.08] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{isSpoiler ? "سيتم إخفاء النص كحرق" : "تحذير: يحتوي على حرق"}</span>
            </button>

            <button
              type="submit"
              disabled={!isReadyTitle || submitting || text.trim().length === 0}
              id="work-comment-submit-btn"
              className="btn-crimson min-h-[42px] px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{submitting ? "جاري النشر..." : "نشر التعليق"}</span>
            </button>
          </div>
        </form>
      )}

      {errorMsg && (
        <p className="text-xs font-bold text-red-400">{errorMsg}</p>
      )}

      {/* Comments Feed */}
      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-red-500" />
          <span>جاري تحميل التعليقات...</span>
        </div>
      ) : sortedComments.length === 0 ? (
        <div className="rounded-2xl bg-[#121116]/70 border border-white/[0.05] py-8 px-4 text-center space-y-1">
          <p className="text-xs sm:text-sm font-bold text-zinc-300">
            لا توجد تعليقات على هذا العمل حتى الآن
          </p>
          <p className="text-[11px] text-zinc-500">
            كن أول من يشارك انطباعه حول القصة والرسم!
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sortedComments.map((cmt) => {
            const canDelete = Boolean(
              firebaseUser && (firebaseUser.uid === cmt.authorUid || isAdmin)
            );
            const isRevealed = revealedSpoilers.has(cmt.id);
            const hiddenSpoiler = cmt.isSpoiler && !isRevealed;

            return (
              <article
                key={cmt.id}
                className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 transition-colors ${
                  cmt.isAdminAuthor
                    ? "bg-[#171316] border-amber-500/25"
                    : "bg-[#121116] border-white/[0.06]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CommentAvatar name={cmt.authorName} avatarUrl={cmt.authorAvatar} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs sm:text-sm font-black text-white truncate">
                          {cmt.authorName}
                        </span>
                        {cmt.isAdminAuthor && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-400">
                            <ShieldCheck className="w-3 h-3" />
                            <span>الإدارة</span>
                          </span>
                        )}
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        <span className="text-[11px] text-zinc-400 tabular-nums">
                          {formatCommentDate(cmt.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      disabled={deletingId === cmt.id}
                      onClick={() => handleDelete(cmt.id)}
                      title="حذف التعليق"
                      aria-label="حذف التعليق"
                      className="p-2 rounded-xl text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {deletingId === cmt.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {hiddenSpoiler ? (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>هذا التعليق يحتوي على حرق للأحداث</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleRevealSpoiler(cmt.id)}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>إظهار التعليق</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 pr-1">
                    <p
                      className="text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-line break-words"
                      dir="auto"
                    >
                      {cmt.text}
                    </p>
                    {cmt.isSpoiler && (
                      <button
                        type="button"
                        onClick={() => toggleRevealSpoiler(cmt.id)}
                        className="text-[11px] font-bold text-zinc-500 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <EyeOff className="w-3 h-3" />
                        <span>إخفاء الحرق</span>
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
