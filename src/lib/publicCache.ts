// Pure IndexedDB + Synchronous Memory Map Stale-While-Revalidate (SWR) cache helper.
// Zero external dependencies; gracefully degrades if IndexedDB is unavailable.

const DB_NAME = 'simangga_public_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'kv_cache';

export type CacheScope = 'public' | 'internal';

export interface CacheEntry<T = unknown> {
  key: string;
  data: T;
  updatedAt: number;
  scope: CacheScope;
}

export const INTERNAL_CACHE_PREFIXES = [
  'admin_',
  'pembangunan_',
  'posyandu_',
  'pkk_kegiatan_',
  'jadwal_posko_',
  'umkm_admin_',
] as const;

const SENSITIVE_UMKM_KEY_PATTERN =
  /(ktp|dokumennib|filenib|pdfnib|fotonib|pinpemilik|pinhash|pinmap|nikpemilik)/i;

// Synchronous in-memory Map cache (0 ms read on React useState initialization)
const memoryCache = new Map<string, CacheEntry>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        console.warn('[publicCache] Gagal membuka IndexedDB:', request.error);
        dbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        console.warn('[publicCache] Pembukaan IndexedDB terblokir tab lain.');
        resolve(null);
      };
    } catch (err) {
      console.warn('[publicCache] Exception membuka IndexedDB:', err);
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export function normalizeCacheKeyPart(value?: string | number | null): string {
  if (value === undefined || value === null) return 'anon';
  const cleaned = String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'anon';
}

export function buildInternalCacheKey(
  base: string,
  ...parts: Array<string | number | undefined | null>
): string {
  const normalizedBase = normalizeCacheKeyPart(base);
  const normalizedParts = parts
    .filter((p) => p !== undefined && p !== null && String(p).trim() !== '')
    .map((p) => normalizeCacheKeyPart(p));
  return normalizedParts.length > 0
    ? `${normalizedBase}_${normalizedParts.join('_')}`
    : normalizedBase;
}

/**
 * Defensive sanitizer untuk daftar UMKM sebelum disimpan ke cache.
 * Memastikan dokumen privat sensitif (umkm_ktp_privat, Foto KTP, File PDF/Foto NIB, PIN)
 * tidak pernah ikut tersimpan di memori maupun IndexedDB.
 */
export function sanitizeUmkmListForCache<T extends Record<string, any>>(
  items: T[]
): T[] {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(item)) {
      if (SENSITIVE_UMKM_KEY_PATTERN.test(k)) continue;
      clean[k] = v;
    }
    return clean as T;
  });
}

function stripSensitiveDataIfNeeded<T>(key: string, data: T): T {
  const lowerKey = key.toLowerCase();
  if (!lowerKey.includes('umkm')) return data;
  if (Array.isArray(data)) {
    return sanitizeUmkmListForCache(data as Record<string, any>[]) as unknown as T;
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, any>;
    if (Array.isArray(obj.items)) {
      return {
        ...obj,
        items: sanitizeUmkmListForCache(obj.items),
      } as unknown as T;
    }
  }
  return data;
}

/**
 * Pembacaan sinkron 0 ms dari Map memori untuk inisialisasi langsung `useState(...)`.
 */
export function getCachedPublicDataSync<T>(key: string): T | null {
  if (!key) return null;
  const entry = memoryCache.get(key) as CacheEntry<T> | undefined;
  return entry ? entry.data : null;
}

export const getPublicCacheSync = getCachedPublicDataSync;

export async function getPublicCacheEntry<T>(
  key: string
): Promise<CacheEntry<T> | null> {
  if (!key) return null;
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem;

  const db = await openCacheDb();
  if (!db) return null;

  return new Promise<CacheEntry<T> | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const result = req.result as CacheEntry<T> | undefined;
        if (result) {
          memoryCache.set(key, result);
        }
        resolve(result ?? null);
      };
      req.onerror = () => {
        console.warn('[publicCache] Gagal membaca key IndexedDB:', key, req.error);
        resolve(null);
      };
    } catch (err) {
      console.warn('[publicCache] Exception membaca key IndexedDB:', key, err);
      resolve(null);
    }
  });
}

export async function getPublicCache<T>(key: string): Promise<T | null> {
  const entry = await getPublicCacheEntry<T>(key);
  return entry ? entry.data : null;
}

export const getCachedPublicData = getPublicCache;

export async function setCachedPublicData<T>(
  key: string,
  data: T,
  options?: { scope?: CacheScope }
): Promise<void> {
  if (!key) return;
  if (key.toLowerCase().includes('umkm_ktp_privat')) {
    console.warn('[publicCache] Diblokir: dokumen privat KTP tidak boleh di-cache:', key);
    return;
  }

  const isInternalPrefix = INTERNAL_CACHE_PREFIXES.some((prefix) =>
    key.startsWith(prefix)
  );
  const scope: CacheScope =
    options?.scope ?? (isInternalPrefix ? 'internal' : 'public');

  const safeData = stripSensitiveDataIfNeeded(key, data);

  const entry: CacheEntry<T> = {
    key,
    data: safeData,
    updatedAt: Date.now(),
    scope,
  };

  // Simpan sinkron ke Map memori (0 ms untuk perpindahan halaman/menu berikutnya)
  memoryCache.set(key, entry);

  const db = await openCacheDb();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        console.warn('[publicCache] Gagal menyimpan ke IndexedDB (tx.onerror):', key, tx.error);
        resolve();
      };
      tx.onabort = () => {
        console.warn('[publicCache] Penyimpanan IndexedDB dibatalkan (tx.onabort):', key, tx.error);
        resolve();
      };
    } catch (err) {
      console.warn('[publicCache] Gagal menyimpan ke IndexedDB (catch):', key, err);
      resolve();
    }
  });
}

export const setPublicCache = setCachedPublicData;

export async function deletePublicCache(key: string): Promise<void> {
  if (!key) return;
  memoryCache.delete(key);

  const db = await openCacheDb();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        console.warn('[publicCache] Gagal menghapus key IndexedDB:', key, tx.error);
        resolve();
      };
      tx.onabort = () => resolve();
    } catch (err) {
      console.warn('[publicCache] Exception menghapus key IndexedDB:', key, err);
      resolve();
    }
  });
}

export const deleteCachedPublicData = deletePublicCache;

export async function deletePublicCacheByPrefixes(
  prefixes: readonly string[]
): Promise<void> {
  if (!prefixes.length) return;

  for (const [k, entry] of memoryCache.entries()) {
    if (entry.scope === 'internal' || prefixes.some((p) => k.startsWith(p))) {
      memoryCache.delete(k);
    }
  }

  const db = await openCacheDb();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const entry = cursor.value as CacheEntry | undefined;
        const entryKey = String(cursor.key ?? '');
        const matchesPrefix = prefixes.some((p) => entryKey.startsWith(p));
        if (matchesPrefix || entry?.scope === 'internal') {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        console.warn('[publicCache] Gagal membersihkan prefix IndexedDB:', tx.error);
        resolve();
      };
      tx.onabort = () => resolve();
    } catch (err) {
      console.warn('[publicCache] Exception membersihkan prefix IndexedDB:', err);
      resolve();
    }
  });
}

/**
 * Menghapus seluruh cache internal akun login (Lurah/Staf, Kepling, TP PKK)
 * dari memori maupun IndexedDB saat pengguna keluar (logout) agar perangkat bersama tetap aman.
 */
export async function clearInternalCaches(): Promise<void> {
  await deletePublicCacheByPrefixes(INTERNAL_CACHE_PREFIXES);
}
