import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import {
  QueuedWriteRecord,
  putWriteQueueItemIDB,
  getAllWriteQueueItemsIDB,
  deleteWriteQueueItemIDB,
} from './indexedDbStorage';

const DEFAULT_WRITE_TIMEOUT_MS = 10000;

let isFlushingQueue = false;
let memoryPendingCount = 0;

function stripUndefinedDeep(data: any): any {
  if (data === null || data === undefined) return null;
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => (typeof item === 'object' ? stripUndefinedDeep(item) : item));
  }
  if (typeof data !== 'object') return data;
  const cleaned: any = {};
  for (const key of Object.keys(data)) {
    const val = data[key];
    if (val === undefined) {
      cleaned[key] = '';
    } else if (typeof val === 'object' && val !== null) {
      cleaned[key] = stripUndefinedDeep(val);
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
}

function formatFirestoreWriteError(err: any, fallback: string): Error {
  const code = err?.code ? `[${err.code}] ` : '';
  const msg = err?.message || fallback;
  const wrapped = new Error(`${code}${msg}`);
  if (err?.code) (wrapped as any).code = err.code;
  return wrapped;
}

function emitQueueUpdated(pendingCount: number): void {
  memoryPendingCount = pendingCount;
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sikepling-sync-queue-updated', {
          detail: { pendingCount },
        })
      );
    }
  } catch {}
}

export async function refreshPendingSyncCount(): Promise<number> {
  try {
    const idbItems = await getAllWriteQueueItemsIDB();
    const keySet = new Set<string>();
    idbItems.forEach((x) => x?.key && keySet.add(x.key));
    emitQueueUpdated(keySet.size);
    return keySet.size;
  } catch {
    emitQueueUpdated(0);
    return 0;
  }
}

export function getPendingSyncCount(): number {
  return memoryPendingCount;
}

export function isDocQueuedForWrite(_colName: string, _docId: string): boolean {
  return false;
}

async function enqueueWrite(record: QueuedWriteRecord): Promise<void> {
  try {
    await putWriteQueueItemIDB(record).catch(() => {});
    await refreshPendingSyncCount();
  } catch {
    // ignore
  }
}

async function removeQueuedWrite(key: string): Promise<void> {
  try {
    await deleteWriteQueueItemIDB(key).catch(() => {});
    await refreshPendingSyncCount();
  } catch {
    // ignore
  }
}

export interface ResilientWriteResult {
  synced: boolean;
  queued: boolean;
  reason?: string;
}

/**
 * Direct Firestore setDoc wrapper.
 * Sanitizes payloads (zero `undefined`), never stores app data in localStorage,
 * and throws real Firebase error code + message whenever Firestore rejects a write.
 */
export async function resilientSetDoc(
  colName: string,
  docId: string,
  data: Record<string, any>,
  options?: { merge?: boolean; timeoutMs?: number }
): Promise<ResilientWriteResult> {
  if (!colName || !docId) {
    throw new Error('[invalid-argument] Referensi koleksi atau ID dokumen tidak valid.');
  }

  const key = `${colName}::${docId}`;
  const merge = options?.merge !== undefined ? options.merge : true;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_WRITE_TIMEOUT_MS;
  const sanitized = stripUndefinedDeep(data);

  if (!db) {
    throw new Error('[firestore-unavailable] Koneksi Cloud Firestore belum tersedia.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('[unavailable] Perangkat sedang offline. Sambungkan internet untuk menyimpan ke Firestore.');
  }

  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('[resource-exhausted] Kuota harian Firestore sedang jeda. Coba lagi beberapa saat.');
  }

  let settled = false;
  const docRef = doc(db, colName, docId);
  const writePromise = setDoc(docRef, sanitized, { merge });

  return new Promise<ResilientWriteResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`[deadline-exceeded] Koneksi ke Firestore timeout saat menyimpan ke ${colName}/${docId}.`));
    }, timeoutMs);

    writePromise
      .then(async () => {
        clearTimeout(timer);
        await removeQueuedWrite(key);
        if (!settled) {
          settled = true;
          resolve({ synced: true, queued: false });
        }
      })
      .catch((err: any) => {
        clearTimeout(timer);
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        if (!settled) {
          settled = true;
          reject(formatFirestoreWriteError(err, `Gagal menyimpan dokumen ke ${colName}/${docId}.`));
        }
      });
  });
}

/**
 * Direct Firestore deleteDoc wrapper.
 * Never stores tombstones in localStorage and throws real Firebase errors on failure.
 */
export async function resilientDeleteDoc(
  colName: string,
  docId: string,
  options?: { timeoutMs?: number }
): Promise<ResilientWriteResult> {
  if (!colName || !docId) {
    throw new Error('[invalid-argument] Referensi koleksi atau ID dokumen tidak valid.');
  }

  const key = `${colName}::${docId}`;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_WRITE_TIMEOUT_MS;

  if (!db) {
    throw new Error('[firestore-unavailable] Koneksi Cloud Firestore belum tersedia.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('[unavailable] Perangkat sedang offline. Sambungkan internet untuk menghapus data di Firestore.');
  }

  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('[resource-exhausted] Kuota harian Firestore sedang jeda. Coba lagi beberapa saat.');
  }

  let settled = false;
  const docRef = doc(db, colName, docId);
  const deletePromise = deleteDoc(docRef);

  return new Promise<ResilientWriteResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`[deadline-exceeded] Koneksi ke Firestore timeout saat menghapus ${colName}/${docId}.`));
    }, timeoutMs);

    deletePromise
      .then(async () => {
        clearTimeout(timer);
        await removeQueuedWrite(key);
        if (!settled) {
          settled = true;
          resolve({ synced: true, queued: false });
        }
      })
      .catch((err: any) => {
        clearTimeout(timer);
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        if (!settled) {
          settled = true;
          reject(formatFirestoreWriteError(err, `Gagal menghapus dokumen ${colName}/${docId}.`));
        }
      });
  });
}

/**
 * Flush all pending offline/weak-signal Firestore writes sequentially.
 */
export async function flushFirestoreWriteQueue(): Promise<{
  processed: number;
  succeeded: number;
  remaining: number;
}> {
  if (isFlushingQueue) {
    return { processed: 0, succeeded: 0, remaining: getPendingSyncCount() };
  }
  if (!db || (typeof navigator !== 'undefined' && !navigator.onLine) || isFirestoreQuotaCooldownActive()) {
    const remaining = await refreshPendingSyncCount();
    return { processed: 0, succeeded: 0, remaining };
  }

  isFlushingQueue = true;
  let processed = 0;
  let succeeded = 0;

  try {
    const idbRecords = await getAllWriteQueueItemsIDB();
    const mergedMap = new Map<string, QueuedWriteRecord>();

    idbRecords.forEach((rec) => {
      if (rec && rec.key) {
        mergedMap.set(rec.key, rec);
      }
    });

    const queue = Array.from(mergedMap.values()).sort((a, b) => a.enqueuedAt - b.enqueuedAt);
    if (queue.length === 0) {
      emitQueueUpdated(0);
      return { processed: 0, succeeded: 0, remaining: 0 };
    }

    for (const rec of queue) {
      if (!navigator.onLine || isFirestoreQuotaCooldownActive()) break;
      processed++;

      try {
        const ref = doc(db, rec.colName, rec.docId);
        const opPromise =
          rec.op === 'delete'
            ? deleteDoc(ref)
            : setDoc(ref, stripUndefinedDeep(rec.payload || {}), { merge: rec.merge ?? true });

        await Promise.race([
          opPromise,
          new Promise((_, reject) => setTimeout(() => reject(new Error('flush-timeout')), 9000)),
        ]);

        await removeQueuedWrite(rec.key);
        succeeded++;
      } catch (err: any) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
          break;
        }
        await enqueueWrite({
          ...rec,
          attempts: (rec.attempts || 0) + 1,
          lastError: err?.message || String(err),
        });
      }
    }
  } finally {
    isFlushingQueue = false;
  }

  const remaining = await refreshPendingSyncCount();
  return { processed, succeeded, remaining };
}
