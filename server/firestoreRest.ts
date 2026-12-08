import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json';

const ADMIN_EMAIL = 'rkieeamne@gmail.com';

const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)';
const WEB_API_KEY = firebaseConfig.apiKey;

const FIRESTORE_DOCUMENTS_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  PROJECT_ID
)}/databases/${encodeURIComponent(DATABASE_ID)}/documents`;

export interface VerifiedApiUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl: string;
  isAdmin: boolean;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedApiUser> {
  const cleanToken = String(idToken || '').trim();
  if (!cleanToken || cleanToken.length > 8192) {
    throw new Error('Missing or malformed token');
  }

  // 1. Try Firebase Admin local JWKS verification first
  try {
    const decoded = await getAuth().verifyIdToken(cleanToken);
    const email = String(decoded.email || '').trim();
    const emailVerified = Boolean(decoded.email_verified);
    return {
      uid: decoded.uid,
      email,
      emailVerified,
      displayName: String(decoded.name || email.split('@')[0] || 'عضو Anime Zero'),
      photoUrl: String(decoded.picture || ''),
      isAdmin: Boolean(emailVerified && email.toLowerCase() === ADMIN_EMAIL),
    };
  } catch (adminErr: any) {
    // 2. Fallback to Identity Toolkit accounts:lookup (works cleanly with public Firebase Web API Key)
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        WEB_API_KEY
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: cleanToken }),
      }
    );

    if (!lookupRes.ok) {
      const msg = adminErr?.message || `Token verification failed (${lookupRes.status})`;
      throw new Error(msg);
    }

    const lookupJson: any = await lookupRes.json();
    const user = Array.isArray(lookupJson?.users) ? lookupJson.users[0] : null;
    if (!user?.localId) {
      throw new Error('Invalid authentication token');
    }

    const email = String(user.email || '').trim();
    const emailVerified = Boolean(user.emailVerified);
    return {
      uid: String(user.localId),
      email,
      emailVerified,
      displayName: String(user.displayName || email.split('@')[0] || 'عضو Anime Zero'),
      photoUrl: String(user.photoUrl || ''),
      isAdmin: Boolean(emailVerified && email.toLowerCase() === ADMIN_EMAIL),
    };
  }
}

export async function refreshFirebaseIdToken(refreshToken: string): Promise<{
  idToken: string;
  refreshToken: string;
  expiresIn: number;
  user: VerifiedApiUser;
}> {
  const cleanRefresh = String(refreshToken || '').trim();
  if (!cleanRefresh) {
    throw new Error('refreshToken is required');
  }

  const res = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(WEB_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: cleanRefresh,
      }).toString(),
    }
  );

  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json?.id_token) {
    throw new Error(json?.error?.message || 'Failed refreshing token');
  }

  const user = await verifyFirebaseIdToken(json.id_token);
  return {
    idToken: String(json.id_token),
    refreshToken: String(json.refresh_token || cleanRefresh),
    expiresIn: Number(json.expires_in) || 3600,
    user,
  };
}

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(val: any): unknown {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((item: any) => fromFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

export function firestoreDocToPlain(doc: any): { docId: string; data: Record<string, any> } {
  const name = String(doc?.name || '');
  const docId = name.split('/').pop() || '';
  const fields = doc?.fields || {};
  const data: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    data[k] = fromFirestoreValue(v);
  }
  return { docId, data };
}

function buildRestHeaders(idToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return headers;
}

function appendApiKeyIfNeeded(url: string, idToken?: string): string {
  if (idToken) return url;
  return `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(WEB_API_KEY)}`;
}

export async function runFirestoreStructuredQuery(options: {
  parentPath?: string;
  collectionId: string;
  where?: {
    field: string;
    op: 'EQUAL' | 'IN';
    value: FirestoreValue;
  };
  limitCount?: number;
  idToken?: string;
}): Promise<Array<{ docId: string; data: Record<string, any> }>> {
  const base = options.parentPath
    ? `${FIRESTORE_DOCUMENTS_BASE}/${options.parentPath.replace(/^\/+/, '')}:runQuery`
    : `${FIRESTORE_DOCUMENTS_BASE}:runQuery`;

  const structuredQuery: Record<string, any> = {
    from: [{ collectionId: options.collectionId }],
    limit: options.limitCount ?? 100,
  };

  if (options.where) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: options.where.field },
        op: options.where.op,
        value: options.where.value,
      },
    };
  }

  const res = await fetch(appendApiKeyIfNeeded(base, options.idToken), {
    method: 'POST',
    headers: buildRestHeaders(options.idToken),
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore query failed (${res.status}): ${errText.slice(0, 220)}`);
  }

  const rows: any[] = await res.json();
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => Boolean(r?.document))
    .map((r) => firestoreDocToPlain(r.document));
}

export async function getFirestoreDocRest(
  docPath: string,
  idToken?: string
): Promise<{ docId: string; data: Record<string, any> } | null> {
  const url = appendApiKeyIfNeeded(
    `${FIRESTORE_DOCUMENTS_BASE}/${docPath.replace(/^\/+/, '')}`,
    idToken
  );
  const res = await fetch(url, {
    method: 'GET',
    headers: buildRestHeaders(idToken),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore get failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const doc = await res.json();
  return firestoreDocToPlain(doc);
}

export async function setFirestoreDocRest(
  docPath: string,
  data: Record<string, unknown>,
  idToken: string
): Promise<Record<string, any>> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }

  const url = `${FIRESTORE_DOCUMENTS_BASE}/${docPath.replace(/^\/+/, '')}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: buildRestHeaders(idToken),
    body: JSON.stringify({ fields }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore write failed (${res.status}): ${errText.slice(0, 220)}`);
  }
  const saved = await res.json();
  return firestoreDocToPlain(saved).data;
}

export async function deleteFirestoreDocRest(docPath: string, idToken: string): Promise<void> {
  const url = `${FIRESTORE_DOCUMENTS_BASE}/${docPath.replace(/^\/+/, '')}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: buildRestHeaders(idToken),
  });
  if (!res.ok && res.status !== 404) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore delete failed (${res.status}): ${errText.slice(0, 220)}`);
  }
}
