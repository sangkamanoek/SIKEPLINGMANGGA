import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
} from 'firebase/firestore';
import { resilientSetDoc, resilientDeleteDoc } from './firestoreWriteQueue';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from './firebase';
import { FotoDokumentasi, PosyanduReport } from '../types';
import { compressPoskamlingPhotoToWebp } from './poskamlingService';
import {
  savePosyanduToIndexedDB,
  getPosyanduFromIndexedDB,
  saveSinglePosyanduToIndexedDB,
  deletePosyanduFromIndexedDB,
} from './indexedDbStorage';

const COLLECTION_NAME = 'pkk_posyandu_reports';
export const POSYANDU_STORAGE_KEY = 'sikepling_pkk_posyandu_v1';
export const POSYANDU_UPDATED_EVENT = 'simangga-posyandu-reports-updated';

// In-memory unstripped cache so photos stay intact during the session
let memoryPosyanduCache: PosyanduReport[] = [];

/**
 * Ambil tahun laporan secara ketat berdasarkan field `tanggal` (`YYYY-MM-DD`).
 * Fallback aman ke field `tahun`, lalu `createdAt`, lalu tahun berjalan WIB.
 */
export const getPosyanduReportYear = (
  reportOrTanggal?: PosyanduReport | string | null
): number => {
  if (!reportOrTanggal) return new Date().getFullYear();
  if (typeof reportOrTanggal === 'string') {
    const parsed = Number(reportOrTanggal.trim().slice(0, 4));
    if (Number.isFinite(parsed) && parsed >= 2000 && parsed <= 2100) return parsed;
    return new Date().getFullYear();
  }
  const fromTanggal = Number(String(reportOrTanggal.tanggal || '').trim().slice(0, 4));
  if (Number.isFinite(fromTanggal) && fromTanggal >= 2000 && fromTanggal <= 2100) {
    return fromTanggal;
  }
  if (
    typeof reportOrTanggal.tahun === 'number' &&
    reportOrTanggal.tahun >= 2000 &&
    reportOrTanggal.tahun <= 2100
  ) {
    return reportOrTanggal.tahun;
  }
  const fromCreated = Number(String(reportOrTanggal.createdAt || '').trim().slice(0, 4));
  if (Number.isFinite(fromCreated) && fromCreated >= 2000 && fromCreated <= 2100) {
    return fromCreated;
  }
  return new Date().getFullYear();
};

/**
 * True jika tahun tanggal laporan >= 2027 (Format Baru Posyandu ILP 6 SPM).
 * False jika <= 2026 (Format Lama TP PKK wajib dipertahankan persis).
 */
export const isPosyanduFormat2027 = (
  reportOrTanggal?: PosyanduReport | string | null
): boolean => {
  return getPosyanduReportYear(reportOrTanggal) >= 2027;
};

/**
 * Kompres foto kegiatan Posyandu menjadi Base64 WebP < 120 KB (target 119 KB).
 */
export const compressPosyanduPhotoToWebp = async (
  file: File,
  index = 0
): Promise<FotoDokumentasi & { sizeKb: number }> => {
  const { dataUrl, sizeKb } = await compressPoskamlingPhotoToWebp(file, 119);
  const baseName = (file.name || `posyandu_${index + 1}`)
    .replace(/\.[^.]+$/, '')
    .trim();
  const webpName = `${baseName || `posyandu_${index + 1}`}.webp`;
  return {
    id: `foto_posyandu_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    url: dataUrl,
    name: webpName,
    namaFile: webpName,
    timestamp: new Date().toISOString(),
    kategori: 'posyandu',
    keterangan: '',
    sizeKb,
  };
};

const extractPhotoUrl = (f: any): string => {
  if (!f) return '';
  if (typeof f === 'string') return f;
  if (typeof f !== 'object') return '';
  return String(f.url || f.src || f.dataUrl || f.base64 || '');
};

/**
 * Ambil daftar foto ter-normalisasi (maks. 2 foto) baik dari `dokumentasiFoto` maupun `foto: string[]`.
 */
export const getPosyanduPhotosNormalized = (
  report?: PosyanduReport | null,
  maxPhotos = 2
): FotoDokumentasi[] => {
  if (!report) return [];
  if (Array.isArray(report.dokumentasiFoto) && report.dokumentasiFoto.length > 0) {
    return report.dokumentasiFoto.slice(0, maxPhotos);
  }
  if (Array.isArray(report.foto) && report.foto.length > 0) {
    return report.foto
      .filter((u): u is string => typeof u === 'string' && u.length > 20)
      .slice(0, maxPhotos)
      .map((url, idx) => ({
        id: `${report.id}_foto_${idx}`,
        url,
        name: `Foto Kegiatan ${idx + 1}`,
        namaFile: `foto_${idx + 1}.webp`,
        timestamp: report.createdAt || new Date().toISOString(),
        kategori: 'posyandu',
        keterangan: '',
      }));
  }
  return [];
};

export const hasMissingPosyanduPhotoUrls = (report?: PosyanduReport | null): boolean => {
  if (!report || !Array.isArray(report.dokumentasiFoto) || report.dokumentasiFoto.length === 0) {
    return false;
  }
  return report.dokumentasiFoto.some((f) => extractPhotoUrl(f).length <= 20);
};

function mergeFotoArrays(
  primaryFotos: FotoDokumentasi[] | undefined,
  fallbackFotos: FotoDokumentasi[] | undefined
): FotoDokumentasi[] | undefined {
  if (!Array.isArray(primaryFotos)) return fallbackFotos;
  if (!Array.isArray(fallbackFotos) || fallbackFotos.length === 0) {
    return primaryFotos.map((f) => {
      const url = extractPhotoUrl(f);
      return url && url !== f.url ? { ...f, url } : f;
    });
  }

  return primaryFotos.map((pf, idx) => {
    const primaryUrl = extractPhotoUrl(pf);
    if (primaryUrl.length > 20) {
      return primaryUrl !== pf.url ? { ...pf, url: primaryUrl } : pf;
    }

    const match =
      (pf?.id
        ? fallbackFotos.find((fb) => fb && fb.id === pf.id && extractPhotoUrl(fb).length > 20)
        : undefined) ||
      (pf?.name
        ? fallbackFotos.find(
            (fb, fbIdx) =>
              fb &&
              fb.name === pf.name &&
              (fbIdx === idx || fallbackFotos.length === primaryFotos.length) &&
              extractPhotoUrl(fb).length > 20
          )
        : undefined) ||
      (fallbackFotos[idx] && extractPhotoUrl(fallbackFotos[idx]).length > 20
        ? fallbackFotos[idx]
        : undefined);

    if (match) {
      return { ...pf, url: extractPhotoUrl(match) };
    }
    return pf;
  });
}

function mergeSinglePosyanduPhotos(
  primary: PosyanduReport,
  fallback?: PosyanduReport
): PosyanduReport {
  if (!fallback) {
    if (!Array.isArray(primary.dokumentasiFoto)) return primary;
    return {
      ...primary,
      dokumentasiFoto: mergeFotoArrays(primary.dokumentasiFoto, undefined),
    };
  }
  const mergedFotos = mergeFotoArrays(primary.dokumentasiFoto, fallback.dokumentasiFoto);
  return {
    ...primary,
    ...(mergedFotos !== undefined ? { dokumentasiFoto: mergedFotos } : {}),
  };
}

function sortPosyanduDesc(items: PosyanduReport[]): PosyanduReport[] {
  return [...items].sort((a, b) =>
    (b.tanggal || b.createdAt || '').localeCompare(a.tanggal || a.createdAt || '')
  );
}

export const getLocalPosyanduReports = (): PosyanduReport[] => {
  return memoryPosyanduCache;
};

function resolveAuthoritativePosyandu(
  serverItems: PosyanduReport[],
  photoPool: PosyanduReport[]
): PosyanduReport[] {
  const poolMap = new Map<string, PosyanduReport>();
  photoPool.forEach((it) => {
    if (!it || !it.id) return;
    const prev = poolMap.get(it.id);
    poolMap.set(it.id, prev ? mergeSinglePosyanduPhotos(it, prev) : it);
  });

  const resolved = serverItems.map((serverItem) => {
    const cached = poolMap.get(serverItem.id);
    return mergeSinglePosyanduPhotos(serverItem, cached);
  });

  return sortPosyanduDesc(resolved);
}

const dispatchPosyanduUpdated = (items: PosyanduReport[]) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POSYANDU_UPDATED_EVENT, { detail: items }));
  }
};

/**
 * Fetch all posyandu reports from Firestore using `getDocs` (NO `onSnapshot`)
 * and update in-memory cache & IndexedDB.
 */
export const fetchPosyanduReports = async (): Promise<PosyanduReport[]> => {
  let idbList: PosyanduReport[] = [];
  try {
    const idb = await getPosyanduFromIndexedDB();
    if (Array.isArray(idb)) idbList = idb;
  } catch {}

  if (!db || isFirestoreQuotaCooldownActive()) {
    const merged = resolveAuthoritativePosyandu(
      idbList.length > 0 ? idbList : getLocalPosyanduReports(),
      [...idbList, ...memoryPosyanduCache, ...getLocalPosyanduReports()]
    );
    memoryPosyanduCache = merged;
    return merged;
  }

  try {
    const q = collection(db, COLLECTION_NAME);
    let snapshot;
    try {
      snapshot = await getDocsFromServer(q);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snapshot = await getDocs(q);
    }
    const items = snapshot.docs.map((d) => ({
      ...d.data(),
      id: d.id,
    })) as PosyanduReport[];

    if (items.length > 0 || !snapshot.metadata.fromCache) {
      const resolved = resolveAuthoritativePosyandu(items, [
        ...idbList,
        ...memoryPosyanduCache,
        ...getLocalPosyanduReports(),
      ]);
      memoryPosyanduCache = resolved;
      savePosyanduToIndexedDB(resolved).catch(() => {});
      return resolved;
    }
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.warn('[pkkPosyanduService] fetchPosyanduReports warning:', err);
    }
  }

  const fallback = resolveAuthoritativePosyandu(
    idbList.length > 0 ? idbList : getLocalPosyanduReports(),
    [...idbList, ...memoryPosyanduCache, ...getLocalPosyanduReports()]
  );
  memoryPosyanduCache = fallback;
  return fallback;
};

/**
 * Fetch a single posyandu report directly by document ID via `getDoc`.
 */
export const fetchSinglePosyanduReport = async (
  id: string,
  forceServer = false
): Promise<PosyanduReport | null> => {
  if (!id) return null;

  const localList = getLocalPosyanduReports();
  const localFound = localList.find((x) => x.id === id);
  const memFound = memoryPosyanduCache.find((x) => x.id === id);

  let bestLocal: PosyanduReport | undefined = localFound
    ? mergeSinglePosyanduPhotos(localFound, memFound)
    : memFound;

  if (!forceServer && bestLocal && !hasMissingPosyanduPhotoUrls(bestLocal)) {
    return bestLocal;
  }

  let idbFound: PosyanduReport | undefined;
  try {
    const idbList = await getPosyanduFromIndexedDB();
    idbFound = idbList?.find((x) => x.id === id);
    if (idbFound) {
      bestLocal = bestLocal
        ? mergeSinglePosyanduPhotos(bestLocal, idbFound)
        : idbFound;
      if (!forceServer && !hasMissingPosyanduPhotoUrls(bestLocal)) {
        memoryPosyanduCache = [
          bestLocal,
          ...memoryPosyanduCache.filter((x) => x.id !== id),
        ];
        return bestLocal;
      }
    }
  } catch {}

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const docRef = doc(db, COLLECTION_NAME, id);
      let snap;
      try {
        snap = await getDocFromServer(docRef);
      } catch (serverErr) {
        if (isQuotaExhaustedError(serverErr)) throw serverErr;
        snap = await getDoc(docRef);
      }
      if (snap.exists()) {
        const serverItem = { ...snap.data(), id: snap.id } as PosyanduReport;
        const resolved = mergeSinglePosyanduPhotos(serverItem, bestLocal || idbFound);
        memoryPosyanduCache = [
          resolved,
          ...memoryPosyanduCache.filter((x) => x.id !== id),
        ];
        await saveSinglePosyanduToIndexedDB(resolved).catch(() => {});
        return resolved;
      }
    } catch (e) {
      if (isQuotaExhaustedError(e)) {
        markFirestoreQuotaExhausted(e);
      } else {
        console.warn(`[pkkPosyanduService] Failed to fetch single doc "${id}":`, e);
      }
    }
  }

  return bestLocal || null;
};

/**
 * Compatibility loader without `onSnapshot` (uses one-time `getDocs` + IndexedDB + local window sync event).
 */
export const subscribePosyanduReports = (onUpdate: (items: PosyanduReport[]) => void) => {
  let isActive = true;
  let hasServerResult = false;

  const initial = getLocalPosyanduReports();
  if (initial.length > 0) {
    onUpdate(initial);
  }

  getPosyanduFromIndexedDB()
    .then((idbItems) => {
      if (!isActive || hasServerResult || !Array.isArray(idbItems) || idbItems.length === 0) return;
      const hydrated = resolveAuthoritativePosyandu(
        initial.length > 0 ? initial : idbItems,
        [...idbItems, ...memoryPosyanduCache]
      );
      memoryPosyanduCache = hydrated;
      onUpdate(hydrated);
    })
    .catch(() => {});

  fetchPosyanduReports()
    .then((items) => {
      if (!isActive) return;
      hasServerResult = true;
      onUpdate(items);
    })
    .catch(() => {});

  const handleUpdated = (ev: Event) => {
    if (!isActive) return;
    const detail = (ev as CustomEvent<PosyanduReport[]>).detail;
    if (Array.isArray(detail)) {
      onUpdate(detail);
    } else {
      onUpdate(getLocalPosyanduReports());
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(POSYANDU_UPDATED_EVENT, handleUpdated);
  }

  return () => {
    isActive = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener(POSYANDU_UPDATED_EVENT, handleUpdated);
    }
  };
};

export const savePosyanduReport = async (item: PosyanduReport) => {
  let idbList: PosyanduReport[] = [];
  try {
    const idb = await getPosyanduFromIndexedDB();
    if (Array.isArray(idb)) idbList = idb;
  } catch {}

  const currentFull = resolveAuthoritativePosyandu(
    idbList.length > 0 ? idbList : getLocalPosyanduReports(),
    [...idbList, ...memoryPosyanduCache, ...getLocalPosyanduReports()]
  );
  const existingItem = currentFull.find((x) => x.id === item.id);

  const hydratedItem = mergeSinglePosyanduPhotos(item, existingItem);

  // Batasi maksimal 2 foto kegiatan (tiap foto sudah dikompres WebP < 120 KB)
  const limitedDokumentasi = Array.isArray(hydratedItem.dokumentasiFoto)
    ? hydratedItem.dokumentasiFoto.slice(0, 2)
    : [];
  const validPhotoUrls = limitedDokumentasi
    .map((f) => extractPhotoUrl(f))
    .filter((u) => u.length > 20)
    .slice(0, 2);

  const reportYear = getPosyanduReportYear(hydratedItem.tanggal);
  const isNew2027 = reportYear >= 2027;
  const bulan =
    typeof hydratedItem.tanggal === 'string' && hydratedItem.tanggal.length >= 7
      ? hydratedItem.tanggal.slice(0, 7)
      : '';

  const sanitizedKeluhanSpm = Array.isArray(hydratedItem.keluhanSpm)
    ? hydratedItem.keluhanSpm
        .map((k, idx) => {
          const aduanId = typeof k?.aduanId === 'string' ? k.aduanId.trim() : '';
          return {
            id: String(k?.id || `spm_${Date.now()}_${idx}`),
            bidang: (k?.bidang || 'Kesehatan') as PosyanduReport['keluhanSpm'] extends
              | Array<infer U>
              | undefined
              ? U extends { bidang: infer B }
                ? B
                : 'Kesehatan'
              : 'Kesehatan',
            namaWarga: String(k?.namaWarga || '').trim(),
            alamatLingkungan: String(k?.alamatLingkungan || '').trim(),
            permasalahan: String(k?.permasalahan || '').trim(),
            aduanId,
            diteruskanKePengaduan: Boolean(k?.diteruskanKePengaduan || aduanId !== ''),
            diteruskanPada: typeof k?.diteruskanPada === 'string' ? k.diteruskanPada.trim() : '',
          };
        })
        .filter((k) => k.namaWarga !== '' || k.alamatLingkungan !== '' || k.permasalahan !== '')
    : [];

  const payload: PosyanduReport = {
    ...hydratedItem,
    tanggal: hydratedItem.tanggal || '',
    bulan: hydratedItem.bulan || bulan,
    tahun: reportYear,
    versiFormat: isNew2027 ? '2027_ILP_6SPM' : hydratedItem.versiFormat || '2026_LEGACY',
    namaPosyandu: hydratedItem.namaPosyandu || hydratedItem.posyanduNama || '',
    posyanduNama: hydratedItem.posyanduNama || hydratedItem.namaPosyandu || '',
    posyanduLokasi: hydratedItem.posyanduLokasi || '',
    posyanduJumlahPetugasKader: hydratedItem.posyanduJumlahPetugasKader ?? '',
    posyanduJumlahWargaTotal: Number(hydratedItem.posyanduJumlahWargaTotal) || 0,
    posyanduBayi02Tahun: Number(hydratedItem.posyanduBayi02Tahun) || 0,
    posyanduBalita25Tahun: Number(hydratedItem.posyanduBalita25Tahun) || 0,
    posyanduAnak612Tahun: Number(hydratedItem.posyanduAnak612Tahun) || 0,
    posyanduRemaja1318Tahun: Number(hydratedItem.posyanduRemaja1318Tahun) || 0,
    posyanduDewasaIbuHamil1959Tahun: Number(hydratedItem.posyanduDewasaIbuHamil1959Tahun) || 0,
    posyanduLansia60TahunKeatas: Number(hydratedItem.posyanduLansia60TahunKeatas) || 0,
    posyanduJenisLayanan: Array.isArray(hydratedItem.posyanduJenisLayanan)
      ? hydratedItem.posyanduJenisLayanan
      : [],
    posyanduKeterangan: hydratedItem.posyanduKeterangan || '',
    ...(isNew2027
      ? {
          namaPelapor: String(
            hydratedItem.namaPelapor ||
              hydratedItem.namaPetugas ||
              hydratedItem.namaPosyandu ||
              ''
          ).trim(),
          keluhanSpm: sanitizedKeluhanSpm,
          catatanKendala:
            typeof hydratedItem.catatanKendala === 'string'
              ? hydratedItem.catatanKendala
              : '',
        }
      : {}),
    dokumentasiFoto: limitedDokumentasi,
    foto: validPhotoUrls,
    updatedAt: new Date().toISOString(),
  };

  // Pastikan 100% tidak ada nilai `undefined` yang dikirim ke Firestore
  const cleaned = sanitizeFirestorePayload(payload) as Record<string, any>;
  if (Array.isArray(cleaned.dokumentasiFoto) && hasMissingPosyanduPhotoUrls(payload)) {
    const validOnly = cleaned.dokumentasiFoto.filter(
      (f: any) => extractPhotoUrl(f).length > 20
    );
    if (validOnly.length === 0) {
      delete cleaned.dokumentasiFoto;
    } else {
      cleaned.dokumentasiFoto = validOnly;
    }
  }

  await resilientSetDoc(COLLECTION_NAME, item.id, cleaned, { merge: true });

  const idx = currentFull.findIndex((x) => x.id === item.id);
  const updated =
    idx >= 0
      ? currentFull.map((x) => (x.id === item.id ? payload : x))
      : [payload, ...currentFull];
  memoryPosyanduCache = sortPosyanduDesc(updated);
  saveSinglePosyanduToIndexedDB(payload).catch(() => {});
  dispatchPosyanduUpdated(memoryPosyanduCache);
};

export const deletePosyanduReport = async (id: string) => {
  await resilientDeleteDoc(COLLECTION_NAME, id);
  memoryPosyanduCache = memoryPosyanduCache.filter((x) => x.id !== id);
  await deletePosyanduFromIndexedDB(id).catch(() => {});
  dispatchPosyanduUpdated(memoryPosyanduCache);
};
