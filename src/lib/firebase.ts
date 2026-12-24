import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  indexedDBLocalPersistence,
  Auth,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  Firestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

let app: any;
let auth: Auth;

export const FIREBASE_PROJECT_ID: string = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID =
  'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85';
const dbId = FIRESTORE_DATABASE_ID;

app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

let db: Firestore;
try {
  db = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85'
  );
} catch (e) {
  console.warn(
    'Persistent local cache Firestore tidak tersedia, menggunakan fallback getFirestore:',
    e
  );
  db = getFirestore(
    app,
    'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85'
  );
}

export { db };

try {
  auth = getAuth(app);
} catch {
  try {
    auth = initializeAuth(app, {
      persistence: [browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    auth = getAuth(app);
  }
}

const QUOTA_COOLDOWN_STORAGE_KEY = 'sikepling_firestore_quota_cooldown_until';
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000; // 5 menit jeda saat kuota habis agar tidak membanjiri backend
let memoryQuotaCooldownUntil = 0;
let lastQuotaWarnTime = 0;

export const isQuotaExhaustedError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    code === 'resource-exhausted' ||
    code.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('resource-exhausted')
  );
};

export const isFirestoreQuotaCooldownActive = (): boolean => {
  const now = Date.now();
  if (memoryQuotaCooldownUntil > now) return true;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(QUOTA_COOLDOWN_STORAGE_KEY);
      if (raw) {
        const until = Number(raw);
        if (Number.isFinite(until) && until > now) {
          memoryQuotaCooldownUntil = until;
          return true;
        }
        sessionStorage.removeItem(QUOTA_COOLDOWN_STORAGE_KEY);
      }
    }
  } catch {}
  return false;
};

export const sanitizeFirestorePayload = <T>(input: T): T => {
  if (input === undefined || input === null) {
    return '' as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeFirestorePayload(item)) as unknown as T;
  }
  if (typeof input === 'object' && input.constructor === Object) {
    const cleaned: Record<string, any> = {};
    Object.entries(input as Record<string, any>).forEach(([k, v]) => {
      if (v === undefined) {
        cleaned[k] = '';
      } else if (v === null) {
        cleaned[k] = null;
      } else if (Array.isArray(v) || (typeof v === 'object' && v.constructor === Object)) {
        cleaned[k] = sanitizeFirestorePayload(v);
      } else {
        cleaned[k] = v;
      }
    });
    return cleaned as T;
  }
  return input;
};

export const markFirestoreQuotaExhausted = (err?: any): void => {
  // CRITICAL: Only enter quota cooldown for actual resource-exhausted / quota errors.
  // Calling this on permission-denied, failed-precondition, or invalid-argument errors
  // would mistakenly shut down Firestore reads/writes across the entire app for 5 minutes.
  if (err !== undefined && !isQuotaExhaustedError(err)) {
    console.warn('[Firestore] Non-quota error (cooldown NOT triggered):', err?.code || '', err?.message || err);
    return;
  }
  const now = Date.now();
  const until = now + QUOTA_COOLDOWN_MS;
  memoryQuotaCooldownUntil = until;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(QUOTA_COOLDOWN_STORAGE_KEY, String(until));
    }
  } catch {}

  if (now - lastQuotaWarnTime > 30000) {
    lastQuotaWarnTime = now;
    console.warn(
      '[Firestore Quota] Batas kuota harian Firestore tercapai (resource-exhausted). Mode hemat kuota aktif.',
      err?.message || ''
    );
  }

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('firestore-quota-exceeded', {
          detail: {
            projectId: (firebaseConfig as any).projectId,
            databaseId: dbId,
            message: err?.message || 'Quota exceeded.',
          },
        })
      );
    }
  } catch {}
};

export const clearFirestoreQuotaCooldown = (): void => {
  memoryQuotaCooldownUntil = 0;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(QUOTA_COOLDOWN_STORAGE_KEY);
    }
  } catch {}
};

async function testConnection() {
  if (typeof window === 'undefined' || !db) return;
  if ((window as any).__sikeplingFirestoreConnChecked || isFirestoreQuotaCooldownActive()) return;
  (window as any).__sikeplingFirestoreConnChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted(error);
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      // Retry once after brief delay in case Firestore database is cold-starting
      await new Promise((r) => setTimeout(r, 1500));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (isQuotaExhaustedError(retryError)) {
          markFirestoreQuotaExhausted(retryError);
          return;
        }
        if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
          console.warn('Firestore connection check notice (offline/cached mode):', retryError.message);
        }
      }
    }
  }
}
testConnection();

export enum OperationType {
  READ = 'read',
  WRITE = 'write',
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

export const handleFirestoreError = (error: any, operationType: OperationType, path: string | null) => {
  if (isQuotaExhaustedError(error)) {
    markFirestoreQuotaExhausted(error);
    return;
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
};

export const getAccessToken = async (): Promise<string | null> => {
  const { getGoogleAccessToken } = await import('./googleAuthService');
  return getGoogleAccessToken();
};

export { app, auth };
