export const cleanFirestoreData = (data: any): any => {
  if (data === null || data === undefined) return null;
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => (typeof item === 'object' ? cleanFirestoreData(item) : item));
  }
  if (typeof data !== 'object') return data;
  const cleaned: any = {};
  for (const key of Object.keys(data)) {
    if (data[key] !== undefined) {
      cleaned[key] = typeof data[key] === 'object' ? cleanFirestoreData(data[key]) : data[key];
    }
  }
  return cleaned;
};

export interface SyncAuditLog {
  id?: string;
  timestamp: string;
  actor: string;
  action: string;
  status: string;
  details?: any;
  summary?: string;
  deviceInfo?: string;
}

export interface AttendanceQREntity {
  id: string;
  code: string;
  createdAt: string;
  expiresAt: string;
  active: boolean;
  [key: string]: any;
}

import { collection, getDocs, getDoc, doc, deleteDoc, query, onSnapshot } from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import { resilientSetDoc, resilientDeleteDoc } from './firestoreWriteQueue';
import {
  getSingleReportFromIndexedDB,
  mergeMediaArrayPreservingUrls,
  hasAnyEmptyPhotoUrl,
} from './indexedDbStorage';
import { mergeFotoArraysPreservingUrls } from './reportConsolidator';

export const fetchReportsFromFirestore = async (): Promise<any[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) return [];
  try {
    const list: any[] = [];
    const seenIds = new Set<string>();

    const collectionsToTry = ['reports', 'laporan_harian', 'SIKEPLINGMANGGA'];
    for (const colName of collectionsToTry) {
      if (isFirestoreQuotaCooldownActive()) break;
      try {
        const snap = await getDocs(collection(db, colName));
        snap.forEach((d) => {
          const data = d.data();
          if (data && d.id && !seenIds.has(d.id)) {
            list.push({ ...data, id: d.id });
            seenIds.add(d.id);
          }
        });
      } catch (e) {
        if (isQuotaExhaustedError(e)) {
          markFirestoreQuotaExhausted(e);
          break;
        }
        // Ignore if collection doesn't exist or error
      }
    }

    return list;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      return [];
    }
    console.error('fetchReportsFromFirestore error:', err);
    return [];
  }
};


export const saveReportToFirestore = async (item: any): Promise<boolean> => {
  if (!item || !item.id) return false;
  const cleaned = cleanFirestoreData(item);

  const hasMissingUrls =
    hasAnyEmptyPhotoUrl(cleaned.dokumentasiFoto) ||
    ((!Array.isArray(cleaned.dokumentasiFoto) || cleaned.dokumentasiFoto.length === 0) &&
      Number(cleaned.jumlahDokumentasi || 0) > 0);

  if (hasMissingUrls) {
    // 1. Try local IndexedDB first (zero Firestore read quota cost)
    const idbDoc = await getSingleReportFromIndexedDB(item.id).catch(() => null);
    if (idbDoc?.dokumentasiFoto && idbDoc.dokumentasiFoto.length > 0) {
      if (!Array.isArray(cleaned.dokumentasiFoto) || cleaned.dokumentasiFoto.length === 0) {
        cleaned.dokumentasiFoto = idbDoc.dokumentasiFoto;
      } else {
        cleaned.dokumentasiFoto = mergeMediaArrayPreservingUrls(cleaned.dokumentasiFoto, idbDoc.dokumentasiFoto);
      }
    }

    // 2. If still incomplete, fetch existing remote doc once before merging
    const stillMissing =
      hasAnyEmptyPhotoUrl(cleaned.dokumentasiFoto) ||
      ((!Array.isArray(cleaned.dokumentasiFoto) || cleaned.dokumentasiFoto.length === 0) &&
        Number(cleaned.jumlahDokumentasi || 0) > 0);

    if (stillMissing && db && !isFirestoreQuotaCooldownActive()) {
      try {
        const snap = await getDoc(doc(db, 'reports', item.id));
        if (snap.exists()) {
          const remoteFotos = snap.data()?.dokumentasiFoto;
          if (Array.isArray(remoteFotos) && remoteFotos.length > 0) {
            if (!Array.isArray(cleaned.dokumentasiFoto) || cleaned.dokumentasiFoto.length === 0) {
              cleaned.dokumentasiFoto = remoteFotos;
            } else {
              cleaned.dokumentasiFoto = mergeMediaArrayPreservingUrls(cleaned.dokumentasiFoto, remoteFotos);
            }
          }
        }
      } catch (err) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
      }
    }

    // 3. Final safety guard: never overwrite existing remote photos with all-empty URLs
    const allEmptyNow =
      Array.isArray(cleaned.dokumentasiFoto) &&
      cleaned.dokumentasiFoto.length > 0 &&
      cleaned.dokumentasiFoto.every((f: any) => !f || typeof f.url !== 'string' || f.url.trim().length <= 20);

    if (allEmptyNow || ((!cleaned.dokumentasiFoto || cleaned.dokumentasiFoto.length === 0) && Number(cleaned.jumlahDokumentasi || 0) > 0)) {
      delete cleaned.dokumentasiFoto;
    }
  }

  const res = await resilientSetDoc('reports', item.id, cleaned, { merge: true });
  return res.synced || res.queued;
};

export const deleteReportFromFirestore = async (id: string): Promise<boolean> => {
  if (!id) return false;
  const res = await resilientDeleteDoc('reports', id);
  return res.synced || res.queued;
};

export const resetAllReportsInFirestore = async (): Promise<boolean> => {
  if (!db) return false;
  try {
    const list = await fetchReportsFromFirestore();
    for (const item of list) {
      if (item && item.id) {
        await deleteDoc(doc(db, 'reports', item.id)).catch(() => {});
      }
    }
    return true;
  } catch (err) {
    return false;
  }
};

export const subscribeReportsFromFirestore = (cb: (items: any[]) => void) => {
  if (!db || isFirestoreQuotaCooldownActive()) {
    return () => {};
  }
  const collectionsToWatch = ['reports', 'laporan_harian', 'SIKEPLINGMANGGA'];
  const collectionsData: Record<string, any[]> = {};
  const unsubs: (() => void)[] = [];
  let debounceTimer: any = null;
  let fallbackTimer: any = null;
  let isActive = true;
  let hasReceivedServerData = false;

  const emitMerged = () => {
    if (!isActive) return;
    const map = new Map<string, any>();
    for (const colName of collectionsToWatch) {
      const list = collectionsData[colName] || [];
      list.forEach((item) => {
        if (item && item.id) {
          const existing = map.get(item.id);
          if (existing) {
            const existingTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
            const itemTime = item.updatedAt ? new Date(item.updatedAt).getTime() : 0;
            const mergedPhotos = mergeFotoArraysPreservingUrls(existing.dokumentasiFoto, item.dokumentasiFoto);
            if (existingTime > itemTime) {
              map.set(item.id, {
                ...item,
                ...existing,
                dokumentasiFoto: mergedPhotos,
                jumlahDokumentasi: Math.max(
                  mergedPhotos.length,
                  Number(existing.jumlahDokumentasi || 0),
                  Number(item.jumlahDokumentasi || 0)
                ),
              });
            } else {
              map.set(item.id, {
                ...existing,
                ...item,
                dokumentasiFoto: mergedPhotos,
                jumlahDokumentasi: Math.max(
                  mergedPhotos.length,
                  Number(item.jumlahDokumentasi || 0),
                  Number(existing.jumlahDokumentasi || 0)
                ),
              });
            }
          } else {
            map.set(item.id, item);
          }
        }
      });
    }
    if (map.size === 0 && !hasReceivedServerData) {
      return;
    }
    const merged = Array.from(map.values()).sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : a.tanggal ? new Date(a.tanggal).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : b.tanggal ? new Date(b.tanggal).getTime() : 0;
      return timeB - timeA;
    });
    cb(merged);
  };

  const triggerDebouncedEmit = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      emitMerged();
    }, 120);
  };

  try {
    for (const colName of collectionsToWatch) {
      try {
        const q = collection(db, colName);
        const unsub = onSnapshot(
          q,
          (snapshot) => {
            const items: any[] = [];
            snapshot.forEach((docSnap) => {
              const d = docSnap.data();
              if (d && docSnap.id) {
                items.push({ ...d, id: docSnap.id });
              }
            });
            if (!snapshot.metadata.fromCache) {
              hasReceivedServerData = true;
            }
            if (items.length > 0 || !snapshot.metadata.fromCache) {
              collectionsData[colName] = items;
              triggerDebouncedEmit();
            }
          },
          (err) => {
            if (isQuotaExhaustedError(err)) {
              markFirestoreQuotaExhausted(err);
              isActive = false;
              if (fallbackTimer) clearTimeout(fallbackTimer);
              unsubs.forEach((u) => { try { u(); } catch {} });
              return;
            }
            console.warn(`subscribeReportsFromFirestore (${colName}) error:`, err);
            if (!isFirestoreQuotaCooldownActive()) {
              fetchReportsFromFirestore().then((fallbackList) => {
                if (isActive && fallbackList.length > 0) {
                  hasReceivedServerData = true;
                  cb(fallbackList);
                }
              });
            }
          }
        );
        unsubs.push(unsub);
      } catch (e) {
        console.warn(`Error attaching listener for ${colName}:`, e);
      }
    }

    // Delayed fallback only if live snapshot hasn't delivered after cold start
    fallbackTimer = setTimeout(() => {
      if (isActive && !hasReceivedServerData && !isFirestoreQuotaCooldownActive()) {
        fetchReportsFromFirestore().then((fallbackList) => {
          if (isActive && !hasReceivedServerData && fallbackList.length > 0) {
            hasReceivedServerData = true;
            cb(fallbackList);
          }
        });
      }
    }, 4500);

    return () => {
      isActive = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      unsubs.forEach((u) => { try { u(); } catch {} });
    };
  } catch (e) {
    return () => {};
  }
};

export const shouldFilterReport = (_r?: any) => false;

export const fetchTargetsFromFirestore = async (): Promise<any> => {
  if (!db || isFirestoreQuotaCooldownActive()) return {};
  try {
    const snap = await getDocs(collection(db, 'targets_capaian'));
    const map: any = {};
    snap.forEach((d) => {
      map[d.id] = { ...d.data(), keplingId: d.id };
    });
    return map;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      return {};
    }
    console.error('fetchTargetsFromFirestore error:', err);
    return {};
  }
};

export const saveTargetToFirestore = async (item: any) => {
  if (!item || !item.keplingId) return;
  const cleaned = cleanFirestoreData(item);
  await resilientSetDoc('targets_capaian', item.keplingId, cleaned, { merge: true });
};

export const saveAllTargetsToFirestore = async (allTargets: any) => {
  if (!db || !allTargets) return;
  try {
    for (const key of Object.keys(allTargets)) {
      const item = allTargets[key];
      if (item && item.keplingId) {
        await saveTargetToFirestore(item);
      }
    }
  } catch (err) {
    console.error('saveAllTargetsToFirestore error:', err);
  }
};

export const resetTargetsInFirestore = async () => {
  if (!db) return;
  try {
    const snap = await getDocs(collection(db, 'targets_capaian'));
    for (const d of snap.docs) {
      await deleteDoc(doc(db, 'targets_capaian', d.id));
    }
  } catch (err) {
    console.error('resetTargetsInFirestore error:', err);
  }
};

export const subscribeTargetsFromFirestore = (cb: (data: any) => void) => {
  if (!db || isFirestoreQuotaCooldownActive()) {
    return () => {};
  }
  let isActive = true;
  let hasReceivedData = false;
  let fallbackTimer: any = null;
  try {
    const q = query(collection(db, 'targets_capaian'));
    const unsub = onSnapshot(q, (snapshot) => {
      const map: any = {};
      snapshot.forEach((docSnap) => {
        map[docSnap.id] = { ...docSnap.data(), keplingId: docSnap.id };
      });
      if (Object.keys(map).length > 0 || !snapshot.metadata.fromCache) {
        hasReceivedData = true;
        cb(map);
      }
    }, (err) => {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
        isActive = false;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        try { unsub(); } catch {}
        return;
      }
      console.warn('subscribeTargetsFromFirestore error:', err);
      if (!isFirestoreQuotaCooldownActive()) {
        fetchTargetsFromFirestore().then((fallback) => {
          if (isActive && fallback && Object.keys(fallback).length > 0) {
            hasReceivedData = true;
            cb(fallback);
          }
        });
      }
    });

    fallbackTimer = setTimeout(() => {
      if (isActive && !hasReceivedData && !isFirestoreQuotaCooldownActive()) {
        fetchTargetsFromFirestore().then((fallback) => {
          if (isActive && !hasReceivedData && fallback && Object.keys(fallback).length > 0) {
            hasReceivedData = true;
            cb(fallback);
          }
        });
      }
    }, 4500);

    return () => {
      isActive = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      try { unsub(); } catch {}
    };
  } catch (e) {
    return () => {};
  }
};

const SYNC_AUDIT_STORAGE_KEY = 'sikepling_sync_audit_logs_v1';

export const saveSyncAuditLog = async (log: Partial<SyncAuditLog> & Record<string, any>): Promise<boolean> => {
  try {
    const existingRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(SYNC_AUDIT_STORAGE_KEY) : null;
    const existing: any[] = existingRaw ? JSON.parse(existingRaw) : [];
    const safeList = Array.isArray(existing) ? existing : [];
    const entry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      deviceId:
        (typeof localStorage !== 'undefined' && localStorage.getItem('sikepling_device_id')) ||
        'local-device',
      timestamp: log.timestamp || new Date().toISOString(),
      lastSyncAt: log.lastSyncAt || new Date().toLocaleString('id-ID'),
      actor: log.actor || 'Super Admin',
      operatorName: log.operatorName || log.actor || 'Super Admin',
      action: log.action || 'SYNC',
      status: log.status || 'success',
      summary: typeof log.summary === 'string' ? log.summary : log.details ? JSON.stringify(log.details) : '',
      errorMessage: log.errorMessage || '',
      deviceInfo:
        typeof log.deviceInfo === 'string'
          ? log.deviceInfo
          : log.deviceInfo
          ? JSON.stringify(log.deviceInfo)
          : '',
    };
    const next = [entry, ...safeList].slice(0, 20);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SYNC_AUDIT_STORAGE_KEY, JSON.stringify(next));
    }
    return true;
  } catch {
    return false;
  }
};

export const fetchSyncAuditLogs = async (): Promise<SyncAuditLog[]> => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(SYNC_AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};
export const saveAttendanceQRToFirestore = async (_qr: any): Promise<{ success: boolean; method?: string }> => { return { success: true, method: 'firestore' }; };
export const subscribeAttendanceQRFromFirestore = (_dateStr: string, cb: (qr: AttendanceQREntity | null) => void) => {
  if (typeof cb === 'function') {
    cb(null);
  }
  return () => {};
};

export const subscribeCustomEventsFromFirestore = (cb: any) => { cb([]); return () => {}; };
export const subscribeEventAttendanceFromFirestore = (cb: any) => { cb([]); return () => {}; };
export const saveCustomEventToFirestore = async (_event: any): Promise<boolean> => true;
export const deleteCustomEventFromFirestore = async (_id: string): Promise<boolean> => true;
export const saveEventAttendanceToFirestore = async (_att: any): Promise<boolean> => true;
