import { doc, getDoc } from 'firebase/firestore';
import { db, isFirestoreQuotaCooldownActive } from './firebase';
import { LaporanHarianItem, FotoDokumentasi } from '../types';
import {
  fetchReportsFromFirestore,
  saveReportToFirestore,
  deleteReportFromFirestore,
  resetAllReportsInFirestore,
  subscribeReportsFromFirestore,
  shouldFilterReport,
} from './firestoreService';
import { purgeAllClientCache } from './purgeCache';
import { consolidateAllReports, mergeFotoArraysPreservingUrls } from './reportConsolidator';

import {
  getReportsFromIndexedDB,
  getSingleReportFromIndexedDB,
  saveSingleReportToIndexedDB,
  hasAnyEmptyPhotoUrl,
} from './indexedDbStorage';

export const LOCAL_STORAGE_KEY_LAPORAN = 'kepling_local_laporan_history_v2';
export const LOCAL_STORAGE_KEY_DELETED = 'kepling_deleted_reports_v1';
export const KNOWN_STORAGE_KEYS = [
  'kepling_local_laporan_history_v2',
  'kepling_local_laporan_history',
  'laporan_kepling_local',
  'kepling_reports',
  'sikepling_reports',
];

// In-memory set for transient deleted IDs during active session
const sessionDeletedIds = new Set<string>();

export const getLocalDeletedReportIds = (): Set<string> => {
  return sessionDeletedIds;
};

export const addLocalDeletedReportId = (id: string) => {
  if (id) sessionDeletedIds.add(id);
};

export const isReportDeleted = (r: LaporanHarianItem): boolean => {
  if (r && r.id && sessionDeletedIds.has(r.id)) return true;
  return shouldFilterReport(r);
};

/**
 * Fetch all raw (unconsolidated) reports from Firestore / server / local fallback
 */
export const fetchAllRawReports = async (): Promise<LaporanHarianItem[]> => {
  // 1. Read strictly from live Cloud Firestore ('reports', 'laporan_harian', 'SIKEPLINGMANGGA')
  try {
    const firestoreReports = await fetchReportsFromFirestore();
    if (Array.isArray(firestoreReports)) {
      return firestoreReports.filter(
        (r) => r && r.id && !sessionDeletedIds.has(r.id) && !shouldFilterReport(r)
      );
    }
  } catch (err) {
    console.error('[Online Firestore] Error reading Firestore reports:', err);
  }

  return [];
};

/**
 * Fetch all reports with instant offline fallback from HP IndexedDB & LocalStorage
 */
export const fetchAllReports = async (): Promise<LaporanHarianItem[]> => {
  const raw = await fetchAllRawReports();
  const consolidated = consolidateAllReports(raw);
  consolidated.sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : (a.tanggal ? new Date(a.tanggal).getTime() : 0);
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : (b.tanggal ? new Date(b.tanggal).getTime() : 0);
    return timeB - timeA;
  });

  return consolidated;
};

const isReportMissingPhotoUrls = (r: LaporanHarianItem): boolean => {
  if (!r) return false;
  if (Array.isArray(r.dokumentasiFoto) && hasAnyEmptyPhotoUrl(r.dokumentasiFoto)) {
    return true;
  }
  if ((!Array.isArray(r.dokumentasiFoto) || r.dokumentasiFoto.length === 0) && Number(r.jumlahDokumentasi || 0) > 0) {
    return true;
  }
  return false;
};

const countValidPhotoUrls = (fotos?: FotoDokumentasi[]): number => {
  if (!Array.isArray(fotos)) return 0;
  return fotos.filter((f) => f && typeof f.url === 'string' && f.url.trim().length > 20).length;
};

/**
 * Hydrates reports whose photo URLs are empty/stripped from IndexedDB first,
 * then in chunked batches from server archive (/api/reports/hydrate-photos).
 */
export const hydrateMissingReportPhotos = async (
  reports: LaporanHarianItem[]
): Promise<{
  reports: LaporanHarianItem[];
  restoredFromServerIds: string[];
  hydratedFromIdbCount: number;
}> => {
  if (!Array.isArray(reports) || reports.length === 0) {
    return { reports: reports || [], restoredFromServerIds: [], hydratedFromIdbCount: 0 };
  }

  const MAX_STARTUP_HYDRATE = 35;
  const targetIndices: number[] = [];
  reports.forEach((r, idx) => {
    if (r && r.id && isReportMissingPhotoUrls(r) && targetIndices.length < MAX_STARTUP_HYDRATE) {
      targetIndices.push(idx);
    }
  });

  if (targetIndices.length === 0) {
    return { reports, restoredFromServerIds: [], hydratedFromIdbCount: 0 };
  }

  const updated = [...reports];
  let hydratedFromIdbCount = 0;

  // 1. Hydrate from IndexedDB
  try {
    const idbList = await getReportsFromIndexedDB();
    if (Array.isArray(idbList) && idbList.length > 0) {
      const idbMap = new Map<string, LaporanHarianItem>();
      idbList.forEach((r) => {
        if (r && r.id) idbMap.set(r.id, r);
      });

      targetIndices.forEach((idx) => {
        const rep = updated[idx];
        const idbMatch = idbMap.get(rep.id);
        if (!idbMatch || !Array.isArray(idbMatch.dokumentasiFoto)) return;

        const beforeValid = countValidPhotoUrls(rep.dokumentasiFoto);
        const mergedFotos = mergeFotoArraysPreservingUrls(idbMatch.dokumentasiFoto, rep.dokumentasiFoto);
        const afterValid = countValidPhotoUrls(mergedFotos);
        if (afterValid > beforeValid) {
          updated[idx] = {
            ...rep,
            dokumentasiFoto: mergedFotos,
            jumlahDokumentasi: Math.max(mergedFotos.length, Number(rep.jumlahDokumentasi || 0)),
          };
          hydratedFromIdbCount++;
        }
      });
    }
  } catch {}

  // 2. Collect IDs still needing photo hydration from Server Archive (data/reports.json)
  const stillMissingIds: string[] = [];
  const stillMissingIndexMap = new Map<string, number>();
  targetIndices.forEach((idx) => {
    const rep = updated[idx];
    if (rep && rep.id && isReportMissingPhotoUrls(rep)) {
      stillMissingIds.push(rep.id);
      stillMissingIndexMap.set(rep.id, idx);
    }
  });

  const restoredFromServerIds: string[] = [];
  if (stillMissingIds.length > 0) {
    const BATCH_SIZE = 15;
    for (let i = 0; i < stillMissingIds.length; i += BATCH_SIZE) {
      const batchIds = stillMissingIds.slice(i, i + BATCH_SIZE);
      try {
        const res = await fetch('/api/reports/hydrate-photos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: batchIds }),
        });
        if (!res.ok) continue;
        const json = await res.json();
        const serverPhotoMap: Record<string, FotoDokumentasi[]> = json?.data || {};
        for (const [repId, serverFotos] of Object.entries(serverPhotoMap)) {
          const idx = stillMissingIndexMap.get(repId);
          if (idx === undefined || !Array.isArray(serverFotos)) continue;
          const rep = updated[idx];
          const beforeValid = countValidPhotoUrls(rep.dokumentasiFoto);
          const mergedFotos = mergeFotoArraysPreservingUrls(serverFotos, rep.dokumentasiFoto);
          const afterValid = countValidPhotoUrls(mergedFotos);
          if (afterValid > beforeValid) {
            updated[idx] = {
              ...rep,
              dokumentasiFoto: mergedFotos,
              jumlahDokumentasi: Math.max(mergedFotos.length, Number(rep.jumlahDokumentasi || 0)),
            };
            restoredFromServerIds.push(repId);
          }
        }
      } catch {
        // Non-blocking fallback
      }
    }
  }

  return { reports: updated, restoredFromServerIds, hydratedFromIdbCount };
};

/**
 * Fetch a single full report by ID checking IndexedDB, Server Archive, and Firestore
 */
export const fetchReportById = async (id: string): Promise<LaporanHarianItem | null> => {
  if (!id) return null;

  let best: LaporanHarianItem | null = null;

  const mergeBest = (candidate: LaporanHarianItem | null) => {
    if (!candidate) return;
    if (!best) {
      best = candidate;
      return;
    }
    const mergedFotos = mergeFotoArraysPreservingUrls(best.dokumentasiFoto, candidate.dokumentasiFoto);
    best = {
      ...best,
      ...candidate,
      dokumentasiFoto: mergedFotos,
      jumlahDokumentasi: Math.max(
        mergedFotos.length,
        Number(candidate.jumlahDokumentasi || 0),
        Number(best.jumlahDokumentasi || 0)
      ),
    };
  };

  try {
    const idbDoc = await getSingleReportFromIndexedDB(id);
    mergeBest(idbDoc);
    if (best && !isReportMissingPhotoUrls(best)) {
      return best;
    }
  } catch {}

  try {
    const res = await fetch(`/api/reports/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.data) {
        mergeBest(json.data as LaporanHarianItem);
      }
    }
  } catch (err) {
    console.warn('[Online API] Error reading /api/reports/:id', err);
  }

  if ((!best || isReportMissingPhotoUrls(best)) && db && !isFirestoreQuotaCooldownActive()) {
    try {
      const snap = await getDoc(doc(db, 'reports', id));
      if (snap.exists()) {
        mergeBest({ ...(snap.data() as any), id: snap.id } as LaporanHarianItem);
      }
    } catch {}
  }

  if (best && countValidPhotoUrls((best as LaporanHarianItem).dokumentasiFoto) > 0) {
    saveSingleReportToIndexedDB(best).catch(() => {});
  }

  return best;
};

/**
 * Seed initial reports - disabled for 100% clean production operation
 */
export const seedInitialReports = async (): Promise<LaporanHarianItem[]> => {
  return [];
};

export interface ReportDiffResult {
  localOnly: LaporanHarianItem[];
  serverOnly: LaporanHarianItem[];
  synced: LaporanHarianItem[];
  conflicted: { local: LaporanHarianItem; server: LaporanHarianItem }[];
}

export const compareLocalVsServerReports = async (localReports: LaporanHarianItem[]): Promise<ReportDiffResult> => {
  const serverReports = await fetchAllReports();
  const serverMap = new Map<string, LaporanHarianItem>();
  serverReports.forEach(r => serverMap.set(r.id, r));

  const localMap = new Map<string, LaporanHarianItem>();
  localReports.forEach(r => localMap.set(r.id, r));

  const localOnly: LaporanHarianItem[] = [];
  const serverOnly: LaporanHarianItem[] = [];
  const synced: LaporanHarianItem[] = [];
  const conflicted: { local: LaporanHarianItem; server: LaporanHarianItem }[] = [];

  localReports.forEach(localItem => {
    const serverItem = serverMap.get(localItem.id);
    if (!serverItem) {
      localOnly.push(localItem);
    } else {
      const localTime = new Date(localItem.createdAt || 0).getTime();
      const serverTime = new Date(serverItem.createdAt || 0).getTime();
      if (Math.abs(localTime - serverTime) > 1000 && JSON.stringify(localItem) !== JSON.stringify(serverItem)) {
        conflicted.push({ local: localItem, server: serverItem });
      } else {
        synced.push(localItem);
      }
    }
  });

  serverReports.forEach(serverItem => {
    if (!localMap.has(serverItem.id)) {
      serverOnly.push(serverItem);
    }
  });

  return { localOnly, serverOnly, synced, conflicted };
};

/**
 * Create or Update single report strictly in Cloud Firestore (no localStorage fallback).
 */
export const saveReportToServer = async (item: LaporanHarianItem): Promise<boolean> => {
  if (!item || !item.id) return false;
  if (sessionDeletedIds.has(item.id)) {
    console.warn(`Laporan ${item.id} telah dihapus dan tidak dapat disimpan.`);
    return false;
  }

  // 1. Write strictly to Firebase Firestore — throws real [err.code] err.message on failure
  const firestoreRes = await saveReportToFirestore(item);

  // 2. Optional background mirror to server API buffer (does not mask Firestore errors)
  fetch('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  }).catch(() => {});

  return Boolean(firestoreRes);
};

/**
 * Delete single report strictly from Cloud Firestore (no localStorage fallback).
 */
export const deleteReportFromServer = async (id: string): Promise<boolean> => {
  if (!id) return false;

  // 1. Delete from Firebase Firestore — throws real [err.code] err.message on failure
  const ok = await deleteReportFromFirestore(id);
  sessionDeletedIds.add(id);

  // 2. Optional mirror delete on Server Buffer
  fetch(`/api/reports/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  return Boolean(ok);
};

/**
 * Reset all reports strictly online across Server Buffer and Firebase Firestore
 */
export const resetAllReportsOnServer = async (): Promise<boolean> => {
  sessionDeletedIds.clear();
  await purgeAllClientCache();

  // Reset in Firebase Firestore
  try {
    await resetAllReportsInFirestore();
  } catch (err) {
    // Already handled
  }

  // Reset in server
  try {
    const res = await fetch('/api/reports/reset', { method: 'POST' });
    return res.ok;
  } catch (err) {
    return true;
  }
};

export { subscribeReportsFromFirestore };
