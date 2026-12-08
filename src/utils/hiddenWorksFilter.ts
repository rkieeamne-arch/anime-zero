export type WorkKind = 'manhua' | 'anime';

export interface HiddenWorkRecord {
  id: string;
  kind: WorkKind;
  workId?: string;
  title: string;
  normalizedTitle: string;
  sourceUrl?: string;
  normalizedUrl?: string;
  coverUrl?: string;
  hiddenByUid: string;
  hiddenAt: string;
}

export function normalizeWorkTitleKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function normalizeWorkSourceUrl(raw?: string): string {
  const input = String(raw || '').trim();
  if (!input) return '';
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    return `${host}${pathname}`;
  } catch {
    return input
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?/i, '')
      .replace(/\/+$/, '');
  }
}

export function isWorkHidden(
  hiddenWorks: HiddenWorkRecord[] | undefined | null,
  candidate: {
    kind?: WorkKind;
    id?: string;
    title?: string;
    sourceUrl?: string;
  }
): boolean {
  if (!hiddenWorks || hiddenWorks.length === 0) return false;

  const candId = String(candidate.id || '').trim().toLowerCase();
  const candTitle = normalizeWorkTitleKey(candidate.title || '');
  const candUrl = normalizeWorkSourceUrl(candidate.sourceUrl);

  for (const hidden of hiddenWorks) {
    if (candidate.kind && hidden.kind !== candidate.kind) {
      // Still allow exact URL or exact workId matches if present, otherwise enforce kind match
      const hiddenWorkId = String(hidden.workId || '').trim().toLowerCase();
      if (!(candId && hiddenWorkId && candId === hiddenWorkId)) {
        continue;
      }
    }

    if (candId && hidden.workId && candId === hidden.workId.trim().toLowerCase()) {
      return true;
    }
    if (candUrl && hidden.normalizedUrl && candUrl === hidden.normalizedUrl) {
      return true;
    }
    if (
      candTitle &&
      candTitle.length >= 2 &&
      hidden.normalizedTitle &&
      candTitle === hidden.normalizedTitle
    ) {
      return true;
    }
  }

  return false;
}

export function buildCanonicalCommentWorkKey(
  kind: WorkKind,
  id?: string,
  title?: string,
  sourceUrl?: string
): string {
  const normUrl = normalizeWorkSourceUrl(sourceUrl);
  if (normUrl) {
    return `${kind}:url:${normUrl}`.slice(0, 250);
  }
  const normTitle = normalizeWorkTitleKey(title || '');
  if (normTitle) {
    return `${kind}:title:${normTitle}`.slice(0, 250);
  }
  const cleanId = String(id || 'work').trim().toLowerCase();
  return `${kind}:id:${cleanId}`.slice(0, 250);
}
