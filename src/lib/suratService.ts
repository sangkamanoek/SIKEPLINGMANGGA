import { SuratKedinasanItem } from '../types';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import { cleanFirestoreData } from './firestoreService';
import {
  collection,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { resilientSetDoc, resilientDeleteDoc } from './firestoreWriteQueue';
import { kirimNotifTelegram } from '../utils/notifTelegram';
import {
  saveSuratToIndexedDB,
  getSuratFromIndexedDB,
  saveSingleSuratToIndexedDB,
  deleteSuratFromIndexedDB,
} from './indexedDbStorage';

export const SURAT_COLLECTION = 'surat_kedinasan';
export const SURAT_STORAGE_KEY = 'sikepling_surat_kedinasan_v1';
export const SURAT_DELETED_KEY = 'sikepling_surat_deleted_v1';
export const SURAT_CHANNEL = 'sikepling_surat_channel';

// 650,000 characters base64 is ~480KB binary, safely below Firestore 1,048,576 byte hard limit
const FIRESTORE_MAX_ATTACHMENT_BASE64_LEN = 650_000;

let memorySurat: SuratKedinasanItem[] = [];
let deletedSuratIdsCache: string[] = [];

export const getDeletedSuratIds = (): string[] => {
  if (!Array.isArray(deletedSuratIdsCache)) deletedSuratIdsCache = [];
  return deletedSuratIdsCache;
};

export const markSuratDeleted = (id: string): void => {
  const current = getDeletedSuratIds();
  if (!current.includes(id)) {
    current.push(id);
    deletedSuratIdsCache = current;
  }
};

/**
 * Get current cached surat list from memory (no localStorage fallback)
 */
export const getLocalSuratList = (): SuratKedinasanItem[] => {
  const deletedSet = new Set(getDeletedSuratIds());
  if (memorySurat.length > 0) {
    const cleaned = memorySurat.filter((x) => x && x.id && !deletedSet.has(x.id));
    memorySurat = cleaned;
    return cleaned;
  }
  return [];
};

function stripHeavySuratForBroadcast(items: SuratKedinasanItem[]): SuratKedinasanItem[] {
  return items.map((it) =>
    it && typeof it.fileUrl === 'string' && it.fileUrl.startsWith('data:') && it.fileUrl.length > 200
      ? { ...it, fileUrl: '' }
      : it
  );
}

/**
 * Save to in-memory, IndexedDB, and lightweight broadcast channel (without 20MB PDF cloning)
 */
export const setLocalSuratList = (
  items: SuratKedinasanItem[],
  options?: { skipIdbFullSync?: boolean }
): void => {
  memorySurat = items;
  if (!options?.skipIdbFullSync) {
    saveSuratToIndexedDB(items).catch(() => {});
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(SURAT_CHANNEL);
      bc.postMessage({ type: 'SYNC_SURAT', items: stripHeavySuratForBroadcast(items) });
      bc.close();
    }
  } catch (e) {}
};

/**
 * Merge lists while preserving file attachments and honoring deletions
 */
export const smartMergeSurat = (
  local: SuratKedinasanItem[],
  remote: SuratKedinasanItem[]
): SuratKedinasanItem[] => {
  const deletedSet = new Set(getDeletedSuratIds());
  const map = new Map<string, SuratKedinasanItem>();

  for (const item of local) {
    if (item && item.id && !deletedSet.has(item.id)) {
      map.set(item.id, item);
    }
  }

  for (const item of remote) {
    if (item && item.id && !deletedSet.has(item.id)) {
      const existing = map.get(item.id);
      if (existing) {
        const fileUrl = existing.fileUrl || item.fileUrl;
        const fileName = existing.fileName || item.fileName;
        const fileSize = existing.fileSize || item.fileSize;
        const fileType = existing.fileType || item.fileType;
        map.set(item.id, {
          ...existing,
          ...item,
          fileUrl,
          fileName,
          fileSize,
          fileType,
        });
      } else {
        map.set(item.id, item);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const dateA = a.tanggalSurat || a.createdAt || '';
    const dateB = b.tanggalSurat || b.createdAt || '';
    if (dateB !== dateA) return dateB.localeCompare(dateA);
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
};

/**
 * Hydrate Firestore authoritative list with local/IDB heavy attachments for matching IDs only
 */
function buildAuthoritativeSurat(
  remoteItems: SuratKedinasanItem[],
  attachmentPool: SuratKedinasanItem[]
): SuratKedinasanItem[] {
  const deletedSet = new Set(getDeletedSuratIds());
  const attachmentMap = new Map<string, SuratKedinasanItem>();
  attachmentPool.forEach((it) => {
    if (it && it.id) attachmentMap.set(it.id, it);
  });

  const resolved: SuratKedinasanItem[] = [];
  remoteItems.forEach((remote) => {
    if (!remote || !remote.id || deletedSet.has(remote.id)) return;
    const cached = attachmentMap.get(remote.id);
    resolved.push({
      ...remote,
      fileUrl: remote.fileUrl || cached?.fileUrl,
      fileName: remote.fileName || cached?.fileName,
      fileSize: remote.fileSize || cached?.fileSize,
      fileType: remote.fileType || cached?.fileType,
    });
  });

  resolved.sort((a, b) => {
    const dateA = a.tanggalSurat || a.createdAt || '';
    const dateB = b.tanggalSurat || b.createdAt || '';
    if (dateB !== dateA) return dateB.localeCompare(dateA);
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
  return resolved;
}

/**
 * Fetch all surat directly from Cloud Firestore (Priority) with Server API/IDB fallback
 */
export const fetchSuratFromServer = async (): Promise<SuratKedinasanItem[]> => {
  let idbItems: SuratKedinasanItem[] = [];
  try {
    const fromIdb = await getSuratFromIndexedDB();
    if (Array.isArray(fromIdb) && fromIdb.length > 0) {
      idbItems = fromIdb;
    }
  } catch (err) {
    console.warn('[suratService] IndexedDB read error:', err);
  }
  const currentLocal = getLocalSuratList();

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const colRef = collection(db, SURAT_COLLECTION);
      let snap;
      try {
        snap = await getDocsFromServer(colRef);
      } catch (serverErr) {
        if (isQuotaExhaustedError(serverErr)) throw serverErr;
        snap = await getDocs(colRef);
      }
      const remoteItems: SuratKedinasanItem[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as SuratKedinasanItem;
        const docId = docSnap.id || data?.id;
        if (data && docId) remoteItems.push({ ...data, id: docId });
      });

      if (remoteItems.length > 0 || !snap.metadata.fromCache) {
        const resolved = buildAuthoritativeSurat(remoteItems, [...idbItems, ...currentLocal]);
        setLocalSuratList(resolved);
        return resolved;
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      } else {
        console.warn('[suratService] Firestore fetch error:', err);
      }
    }
  }

  let serverItems: SuratKedinasanItem[] = [];
  try {
    const res = await fetch('/api/surat', {
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        serverItems = json.data;
      }
    }
  } catch (err) {
    console.warn('[suratService] Server API fetch error:', err);
  }

  const merged = smartMergeSurat(smartMergeSurat(currentLocal, idbItems), serverItems);
  setLocalSuratList(merged);
  return merged;
};

/**
 * Fetch complete single surat item (including heavy PDF attachment)
 * checks in-memory -> IndexedDB -> Server /api/surat/:id
 */
export const getSuratWithAttachment = async (id: string): Promise<SuratKedinasanItem | null> => {
  if (!id) return null;

  // 1. Check in-memory list first
  const inMem = memorySurat.find((s) => s.id === id);
  if (inMem && inMem.fileUrl) {
    return inMem;
  }

  // 2. Check IndexedDB
  try {
    const idbItems = await getSuratFromIndexedDB();
    if (Array.isArray(idbItems)) {
      const found = idbItems.find((s) => s.id === id);
      if (found && found.fileUrl) {
        memorySurat = memorySurat.map((s) => (s.id === id ? { ...s, fileUrl: found.fileUrl } : s));
        return found;
      }
    }
  } catch (e) {}

  // 3. Check Server API
  try {
    const res = await fetch(`/api/surat/${encodeURIComponent(id)}`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        const item = json.data as SuratKedinasanItem;
        if (item.fileUrl) {
          saveSingleSuratToIndexedDB(item).catch(() => {});
          memorySurat = memorySurat.map((s) => (s.id === id ? { ...s, fileUrl: item.fileUrl } : s));
          return item;
        }
      }
    }
  } catch (e) {}

  return inMem || null;
};

/**
 * Subscribe to real-time updates from IndexedDB, Server API, and Firestore
 */
export const subscribeSurat = (
  onUpdate: (items: SuratKedinasanItem[]) => void,
  onError?: (error: any) => void
): (() => void) => {
  let isActive = true;
  let hasLiveFirestore = false;

  // Initial immediate update
  const initial = getLocalSuratList();
  onUpdate(initial);

  // Load from IndexedDB asynchronously ONLY if live Firestore hasn't arrived yet
  (async () => {
    try {
      const fromIdb = await getSuratFromIndexedDB();
      if (!isActive || hasLiveFirestore) return;
      if (Array.isArray(fromIdb) && fromIdb.length > 0 && initial.length === 0) {
        const merged = smartMergeSurat(getLocalSuratList(), fromIdb);
        setLocalSuratList(merged);
        onUpdate(merged);
      }
    } catch {}
  })();

  let unsubscribeFirestore: Unsubscribe | undefined;
  let fallbackTimer: any = null;

  try {
    if (db && !isFirestoreQuotaCooldownActive()) {
      const colRef = collection(db, SURAT_COLLECTION);
      unsubscribeFirestore = onSnapshot(
        colRef,
        async (snapshot) => {
          if (!isActive) return;
          const remoteItems: SuratKedinasanItem[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as SuratKedinasanItem;
            const docId = docSnap.id || data?.id;
            if (data && docId) remoteItems.push({ ...data, id: docId });
          });

          if (!snapshot.metadata.fromCache) {
            hasLiveFirestore = true;
            let idbPool: SuratKedinasanItem[] = [];
            try {
              const idb = await getSuratFromIndexedDB();
              if (Array.isArray(idb)) idbPool = idb;
            } catch {}
            const resolved = buildAuthoritativeSurat(remoteItems, [...idbPool, ...getLocalSuratList()]);
            if (isActive) {
              setLocalSuratList(resolved);
              onUpdate(resolved);
            }
          } else if (remoteItems.length > 0 && !hasLiveFirestore) {
            const merged = smartMergeSurat(getLocalSuratList(), remoteItems);
            setLocalSuratList(merged);
            onUpdate(merged);
          }
        },
        (error) => {
          if (isQuotaExhaustedError(error)) {
            markFirestoreQuotaExhausted(error);
            isActive = false;
            if (fallbackTimer) clearTimeout(fallbackTimer);
            try { unsubscribeFirestore?.(); } catch {}
            if (onError) onError(error);
            return;
          }
          console.warn('Firestore surat subscription error (falling back to fetch):', error);
          if (!isFirestoreQuotaCooldownActive()) {
            fetchSuratFromServer().then((items) => {
              if (isActive) onUpdate(items);
            });
          }
          if (onError) onError(error);
        }
      );

      // Delayed cold-start fallback (only if snapshot did not deliver)
      fallbackTimer = setTimeout(() => {
        if (isActive && !hasLiveFirestore && !isFirestoreQuotaCooldownActive()) {
          fetchSuratFromServer().then((items) => {
            if (isActive && !hasLiveFirestore) {
              onUpdate(items);
            }
          });
        }
      }, 4500);
    }
  } catch (e) {
    console.warn('Firestore not initialized for surat:', e);
    if (onError) onError(e);
  }

  let channel: BroadcastChannel | undefined;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(SURAT_CHANNEL);
      channel.onmessage = (event) => {
        if (isActive && event.data && event.data.type === 'SYNC_SURAT' && Array.isArray(event.data.items)) {
          const merged = smartMergeSurat(getLocalSuratList(), event.data.items);
          memorySurat = merged;
          onUpdate(merged);
        }
      };
    }
  } catch (e) {}

  return () => {
    isActive = false;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    if (unsubscribeFirestore) { try { unsubscribeFirestore(); } catch {} }
    if (channel) channel.close();
  };
};

/**
 * Save surat item to Memory, IndexedDB, Server API (/api/surat), and Firestore
 */
export const saveSuratItem = async (item: SuratKedinasanItem): Promise<void> => {
  const current = getLocalSuratList();
  const index = current.findIndex((x) => x.id === item.id);
  
  const isPkkDetected = (item.dibuatOlehRole && item.dibuatOlehRole.toLowerCase().includes('pkk')) ||
                        (item.asalSurat && item.asalSurat.toLowerCase().includes('pkk')) ||
                        (item.nomorSurat && item.nomorSurat.toLowerCase().includes('pkk')) ||
                        (item.tujuanSurat && item.tujuanSurat.toLowerCase().includes('pkk'));

  const payload: SuratKedinasanItem = {
    ...item,
    kategori: item.kategori || (isPkkDetected ? 'PKK' : 'KELURAHAN'),
    updatedAt: new Date().toISOString(),
  };

  let updated: SuratKedinasanItem[];
  if (index >= 0) {
    updated = current.map((x) => (x.id === item.id ? payload : x));
  } else {
    updated = [payload, ...current];
  }

  // 1. Save explicitly to IndexedDB with full attachment first
  await saveSingleSuratToIndexedDB(payload);

  // 2. Save to in-memory, localStorage & light BroadcastChannel without duplicating IDB sweep
  setLocalSuratList(updated, { skipIdbFullSync: true });

  // 3. Save to Server REST API (/api/surat) - supports up to 50MB
  try {
    const res = await fetch('/api/surat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: payload }),
    });
    if (!res.ok) {
      console.warn('[suratService] Server API responded with non-200:', res.status);
    }
  } catch (serverErr) {
    console.warn('[suratService] Server API save failed (offline or network error):', serverErr);
  }

  // 4. Save to Firestore with intelligent payload size protection & persistent retry queue
  const clean = cleanFirestoreData(payload);
  const isFileHeavy = clean.fileUrl && String(clean.fileUrl).length > FIRESTORE_MAX_ATTACHMENT_BASE64_LEN;

  const firestorePayload = { ...clean };
  if (isFileHeavy) {
    delete firestorePayload.fileUrl;
    firestorePayload.hasServerAttachment = true;
  }

  const res = await resilientSetDoc(SURAT_COLLECTION, item.id, firestorePayload, { merge: true });
  if (index < 0 && (res.synced || res.queued) && payload.sumber !== 'izin_kepling') {
    const jenisLabel = payload.jenisSurat === 'SURAT_KELUAR' ? 'Surat Keluar' : 'Surat Masuk';
    const pengirimLabel =
      payload.dibuatOlehNama || payload.asalSurat || payload.tujuanSurat || 'Kelurahan Mangga';
    const ringkasanParts = [`[${payload.tanggalSurat || '-'}] No: ${payload.nomorSurat || '-'}`];
    if (payload.perihal) ringkasanParts.push(`Perihal: ${payload.perihal}`);
    if (payload.asalSurat && payload.jenisSurat !== 'SURAT_KELUAR') {
      ringkasanParts.push(`Asal: ${payload.asalSurat}`);
    } else if (payload.tujuanSurat) {
      ringkasanParts.push(`Tujuan: ${payload.tujuanSurat}`);
    }
    kirimNotifTelegram({
      judul: '✉️ Surat Kedinasan Baru',
      pengirim: pengirimLabel,
      lingkungan: payload.kategori === 'PKK' ? 'TP PKK Kelurahan Mangga' : 'Kelurahan Mangga',
      kategori: `${jenisLabel} · ${payload.sifat || 'BIASA'}`,
      ringkasan: ringkasanParts.join(' | '),
    });
  }
};

/**
 * Delete surat item from Memory, IndexedDB, Server API, and Firestore
 */
export const deleteSuratItem = async (id: string): Promise<void> => {
  markSuratDeleted(id);
  const current = getLocalSuratList();
  const updated = current.filter((x) => x.id !== id);
  await deleteSuratFromIndexedDB(id);
  setLocalSuratList(updated, { skipIdbFullSync: true });

  // Delete from Server API
  try {
    await fetch(`/api/surat/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (serverErr) {
    console.warn('[suratService] Server delete notice:', serverErr);
  }

  // Delete from Firestore via resilient queue
  await resilientDeleteDoc(SURAT_COLLECTION, id);
};
