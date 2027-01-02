import {
  FotoDokumentasi,
  JenisPembangunanType,
  LaporanHarianItem,
  RealisasiPembangunan,
  StatusRealisasiType,
  UserAccount,
} from '../types';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryConstraint,
  where,
} from 'firebase/firestore';
import { cleanFirestoreData } from './firestoreService';
import { resilientSetDoc, resilientDeleteDoc } from './firestoreWriteQueue';
import { kirimNotifTelegram } from '../utils/notifTelegram';
import {
  deleteReportFromIndexedDB,
  deleteSinglePembangunanFromIndexedDB,
  getPembangunanFromIndexedDB,
  getSingleReportFromIndexedDB,
  savePembangunanToIndexedDB,
  saveSinglePembangunanToIndexedDB,
  saveSingleReportToIndexedDB,
} from './indexedDbStorage';
import { mergeFotoArraysPreservingUrls } from './reportConsolidator';
import {
  KEPLING_ACCOUNTS,
  ROMAN_NUMERALS,
  getEffectiveProfile,
} from '../data/keplingList';
import { getNamaHariIndonesia, getTodayLocalIso } from './formatter';

export const PEMBANGUNAN_COLLECTION = 'realisasi_pembangunan';
export const PEMBANGUNAN_SUMMARY_COLLECTION = 'pembangunan_summary';
export const PEMBANGUNAN_STORAGE_KEY = 'sikepling_pembangunan_data_v1';
export const PEMBANGUNAN_SUMMARY_KEY = 'sikepling_pembangunan_summary_v1';
export const PEMBANGUNAN_CHANNEL = 'sikepling_pembangunan_channel';
const LAPORAN_STORAGE_KEY = 'kepling_local_laporan_history_v2';
const REALISASI_LAPORAN_PREFIX = '[Realisasi Fisik]';

export interface PembangunanQueryOptions {
  lingkunganNomor?: number;
  statusRealisasi?: StatusRealisasiType;
  jenisPembangunan?: JenisPembangunanType;
  limitCount?: number;
}

export interface PembangunanLingkunganStats {
  total: number;
  selesai: number;
  proses: number;
  usulan: number;
  pagu: number;
  realisasi: number;
}

export interface PembangunanOverviewSummary {
  totalProyek: number;
  byLingkungan: Record<string, PembangunanLingkunganStats>;
  updatedAt: string;
}

function stripBase64MediaForLocalCache(
  items: RealisasiPembangunan[]
): RealisasiPembangunan[] {
  const cleanStr = (val?: string): string | undefined => {
    if (typeof val !== 'string') return val;
    const t = val.trim();
    if (t.startsWith('data:image/') && t.length > 256) return undefined;
    return val;
  };
  const cleanArr = (arr?: string[]): string[] | undefined => {
    if (!Array.isArray(arr)) return undefined;
    const kept = arr.filter((u) => typeof u === 'string' && !(u.trim().startsWith('data:image/') && u.length > 256));
    return kept.length > 0 ? kept : undefined;
  };

  return (items || []).map((item) => {
    if (!item) return item;
    return {
      ...item,
      fotoSebelumUrl: cleanStr(item.fotoSebelumUrl),
      fotoSebelumList: cleanArr(item.fotoSebelumList),
      fotoProsesUrl: cleanStr(item.fotoProsesUrl),
      fotoProsesList: cleanArr(item.fotoProsesList),
      fotoSesudahUrl: cleanStr(item.fotoSesudahUrl),
      fotoSesudahList: cleanArr(item.fotoSesudahList),
    };
  });
}

function sortPembangunanDesc(items: RealisasiPembangunan[]): RealisasiPembangunan[] {
  return [...items].sort((a, b) =>
    (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
  );
}

function isMissingIndexError(err: any): boolean {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'failed-precondition' ||
    msg.includes('requires an index') ||
    msg.includes('index')
  );
}

function buildPembangunanFirestoreQuery(
  options?: PembangunanQueryOptions,
  useCompositeOrder = true
) {
  const colRef = collection(db, PEMBANGUNAN_COLLECTION);
  const constraints: QueryConstraint[] = [];

  if (options?.lingkunganNomor && Number(options.lingkunganNomor) > 0) {
    constraints.push(where('lingkunganNomor', '==', Number(options.lingkunganNomor)));
  }
  if (options?.statusRealisasi) {
    constraints.push(where('statusRealisasi', '==', options.statusRealisasi));
  } else if (options?.jenisPembangunan && !options?.lingkunganNomor) {
    constraints.push(where('jenisPembangunan', '==', options.jenisPembangunan));
  }

  if (useCompositeOrder) {
    constraints.push(orderBy('createdAt', 'desc'));
  }

  if (options?.limitCount && options.limitCount > 0) {
    constraints.push(limit(options.limitCount));
  }

  return constraints.length > 0 ? query(colRef, ...constraints) : colRef;
}

let memoryPembangunanList: RealisasiPembangunan[] = [];
let memoryPembangunanSummary: PembangunanOverviewSummary | null = null;

export const getLocalPembangunanList = (lingkunganNomor?: number): RealisasiPembangunan[] => {
  if (lingkunganNomor && Number(lingkunganNomor) > 0) {
    return memoryPembangunanList.filter((p) => Number(p?.lingkunganNomor) === Number(lingkunganNomor));
  }
  return memoryPembangunanList;
};

export const getPembangunanFromIndexedDbAsync = async (
  lingkunganNomor?: number
): Promise<RealisasiPembangunan[]> => {
  try {
    const idbItems = await getPembangunanFromIndexedDB();
    if (Array.isArray(idbItems) && idbItems.length > 0) {
      const sorted = sortPembangunanDesc(idbItems);
      if (lingkunganNomor && Number(lingkunganNomor) > 0) {
        return sorted.filter((p) => Number(p?.lingkunganNomor) === Number(lingkunganNomor));
      }
      return sorted;
    }
  } catch (err) {
    console.warn('[pembangunanService] IDB read notice:', err);
  }
  return getLocalPembangunanList(lingkunganNomor);
};

export const setLocalPembangunanList = (
  items: RealisasiPembangunan[],
  options?: { pruneIdbMissing?: boolean }
): void => {
  const sorted = sortPembangunanDesc(items || []);
  memoryPembangunanList = sorted;

  // Simpan data lengkap (termasuk foto base64) ke IndexedDB tanpa memblokir UI
  savePembangunanToIndexedDB(sorted, {
    pruneMissing: Boolean(options?.pruneIdbMissing),
  }).catch(() => {});

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pembangunan-data-updated'));
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(PEMBANGUNAN_CHANNEL);
      bc.postMessage({ type: 'SYNC_PEMBANGUNAN', count: sorted.length });
      bc.close();
    }
  } catch {}
};

function mergeIncomingWithLocalCache(
  incoming: RealisasiPembangunan[],
  options?: PembangunanQueryOptions
): RealisasiPembangunan[] {
  const existing = getLocalPembangunanList();
  const isFullUnfiltered =
    !options?.lingkunganNomor &&
    !options?.statusRealisasi &&
    !options?.jenisPembangunan &&
    !options?.limitCount;

  if (isFullUnfiltered) {
    setLocalPembangunanList(incoming, { pruneIdbMissing: true });
    savePembangunanSummaryToFirestore(incoming).catch(() => {});
    return sortPembangunanDesc(incoming);
  }

  const map = new Map<string, RealisasiPembangunan>();
  existing.forEach((p) => {
    if (!p || !p.id) return;
    // Jika query spesifik per lingkungan & tanpa limit, buang item lama di lingkungan tersebut yang sudah terhapus di server
    if (
      options?.lingkunganNomor &&
      !options?.limitCount &&
      !options?.statusRealisasi &&
      Number(p.lingkunganNomor) === Number(options.lingkunganNomor)
    ) {
      return;
    }
    map.set(p.id, p);
  });

  incoming.forEach((p) => {
    if (p && p.id) map.set(p.id, p);
  });

  const mergedAll = sortPembangunanDesc(Array.from(map.values()));
  setLocalPembangunanList(mergedAll, { pruneIdbMissing: false });

  if (options?.lingkunganNomor) {
    return mergedAll.filter(
      (p) => Number(p.lingkunganNomor) === Number(options.lingkunganNomor)
    );
  }
  return sortPembangunanDesc(incoming);
}

// ---------------------------------------------------------------------------
// SUMMARY RINGAN (pembangunan_summary/overview) UNTUK DASHBOARD CEPAT
// ---------------------------------------------------------------------------

export function computePembangunanSummary(
  items: RealisasiPembangunan[]
): PembangunanOverviewSummary {
  const byLingkungan: Record<string, PembangunanLingkunganStats> = {};

  for (const item of items || []) {
    if (!item || !item.id) continue;
    const lkKey = String(Number(item.lingkunganNomor || 0));
    if (!byLingkungan[lkKey]) {
      byLingkungan[lkKey] = {
        total: 0,
        selesai: 0,
        proses: 0,
        usulan: 0,
        pagu: 0,
        realisasi: 0,
      };
    }
    const bucket = byLingkungan[lkKey];
    bucket.total += 1;
    if (item.statusRealisasi === 'SELESAI_100%') bucket.selesai += 1;
    else if (item.statusRealisasi === 'PROSES_PENGERJAAN') bucket.proses += 1;
    else if (item.statusRealisasi === 'USULAN') bucket.usulan += 1;

    const pagu = Number(item.biayaEstimasiRp || 0);
    bucket.pagu += pagu;
    const prog =
      item.persentaseFisik !== undefined
        ? item.persentaseFisik
        : item.statusRealisasi === 'SELESAI_100%' || item.statusRealisasi === 'PEMELIHARAAN'
        ? 100
        : item.statusRealisasi === 'PROSES_PENGERJAAN'
        ? 65
        : 15;
    const real =
      item.realisasiBiayaRp !== undefined
        ? Number(item.realisasiBiayaRp)
        : item.statusRealisasi === 'SELESAI_100%'
        ? pagu
        : Math.round(pagu * (prog / 100));
    bucket.realisasi += real;
  }

  return {
    totalProyek: (items || []).length,
    byLingkungan,
    updatedAt: new Date().toISOString(),
  };
}

export function getCachedPembangunanSummary(): PembangunanOverviewSummary {
  if (memoryPembangunanSummary && typeof memoryPembangunanSummary.totalProyek === 'number') {
    return memoryPembangunanSummary;
  }
  return computePembangunanSummary(getLocalPembangunanList());
}

let lastSummaryWriteAt = 0;

export async function savePembangunanSummaryToFirestore(
  items: RealisasiPembangunan[]
): Promise<void> {
  const summary = computePembangunanSummary(items);
  memoryPembangunanSummary = summary;

  // Hindari penulisan summary berulang terlalu cepat (< 10 detik) kecuali saat list berubah signifikan
  const now = Date.now();
  if (now - lastSummaryWriteAt < 10_000) return;
  lastSummaryWriteAt = now;

  if (!db || isFirestoreQuotaCooldownActive()) return;
  try {
    await resilientSetDoc(
      PEMBANGUNAN_SUMMARY_COLLECTION,
      'overview',
      cleanFirestoreData(summary),
      { merge: true }
    );
  } catch (err) {
    if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted(err);
  }
}

export function subscribePembangunanSummary(
  cb: (summary: PembangunanOverviewSummary) => void
): () => void {
  cb(getCachedPembangunanSummary());

  const handleLocal = () => cb(getCachedPembangunanSummary());
  if (typeof window !== 'undefined') {
    window.addEventListener('pembangunan-data-updated', handleLocal);
  }

  if (!db || isFirestoreQuotaCooldownActive()) {
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pembangunan-data-updated', handleLocal);
      }
    };
  }

  let unsub: () => void = () => {};
  try {
    const docRef = doc(db, PEMBANGUNAN_SUMMARY_COLLECTION, 'overview');
    getDoc(docRef)
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as PembangunanOverviewSummary;
          if (data && typeof data.totalProyek === 'number') {
            memoryPembangunanSummary = data;
            cb(data);
          }
        }
      })
      .catch(() => {});

    unsub = onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PembangunanOverviewSummary;
          if (data && typeof data.totalProyek === 'number') {
            memoryPembangunanSummary = data;
            cb(data);
          }
        }
      },
      (err) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
          try { unsub(); } catch {}
        }
      }
    );
  } catch {}

  return () => {
    try { unsub(); } catch {}
    if (typeof window !== 'undefined') {
      window.removeEventListener('pembangunan-data-updated', handleLocal);
    }
  };
}

// ---------------------------------------------------------------------------
// FETCH & SUBSCRIBE REALISASI PEMBANGUNAN (TERINDEKS + FALLBACK AMAN)
// ---------------------------------------------------------------------------

export const fetchPembangunanAll = async (
  options?: PembangunanQueryOptions
): Promise<RealisasiPembangunan[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) {
    return await getPembangunanFromIndexedDbAsync(options?.lingkunganNomor);
  }

  const runFetch = async (useCompositeOrder: boolean) => {
    const q = buildPembangunanFirestoreQuery(options, useCompositeOrder);
    try {
      return await getDocsFromServer(q);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr) || isMissingIndexError(serverErr)) {
        throw serverErr;
      }
      return await getDocs(q);
    }
  };

  try {
    let snap;
    try {
      snap = await runFetch(true);
    } catch (err) {
      if (isMissingIndexError(err)) {
        console.warn('[pembangunanService] Index belum siap, memakai query fallback:', err);
        snap = await runFetch(false);
      } else {
        throw err;
      }
    }

    const items: RealisasiPembangunan[] = [];
    snap.forEach((d) => items.push({ ...(d.data() as RealisasiPembangunan), id: d.id }));
    const sorted = sortPembangunanDesc(items);
    if (sorted.length > 0 || !snap.metadata.fromCache) {
      return mergeIncomingWithLocalCache(sorted, options);
    }
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.warn('[pembangunanService] Firestore fetch error:', err);
    }
  }
  return await getPembangunanFromIndexedDbAsync(options?.lingkunganNomor);
};

export const savePembangunanToServer = async (
  item: RealisasiPembangunan
): Promise<RealisasiPembangunan> => {
  const nowIso = new Date().toISOString();
  const payload: RealisasiPembangunan = {
    ...item,
    createdAt: item.createdAt || nowIso,
    updatedAt: nowIso,
  };

  await saveSinglePembangunanToIndexedDB(payload).catch(() => {});

  const current = getLocalPembangunanList();
  const idx = current.findIndex((p) => p.id === item.id);
  const updatedList =
    idx >= 0
      ? current.map((p) => (p.id === item.id ? payload : p))
      : [payload, ...current];
  setLocalPembangunanList(updatedList, { pruneIdbMissing: false });

  // Segarkan ringkasan dashboard
  lastSummaryWriteAt = 0;
  savePembangunanSummaryToFirestore(updatedList).catch(() => {});

  const res = await resilientSetDoc(PEMBANGUNAN_COLLECTION, item.id, cleanFirestoreData(payload), {
    merge: true,
  });

  if (idx < 0 && (res.synced || res.queued)) {
    const lingkunganLabel = payload.lingkunganNomor
      ? `Lingkungan ${payload.lingkunganNomor}`
      : 'Kelurahan Mangga';
    const ringkasanParts = [payload.namaProyek || 'Proyek Pembangunan'];
    if (payload.lokasiDetail) ringkasanParts.push(`Lokasi: ${payload.lokasiDetail}`);
    if (payload.statusRealisasi) ringkasanParts.push(`Status: ${payload.statusRealisasi}`);
    if (payload.sumberDana) ringkasanParts.push(`Dana: ${payload.sumberDana}`);
    kirimNotifTelegram({
      judul: '🏗️ Realisasi Pembangunan Baru',
      pengirim: 'Pelaporan Pembangunan',
      lingkungan: lingkunganLabel,
      kategori: String(payload.jenisPembangunan || 'Pembangunan'),
      ringkasan: ringkasanParts.join(' | '),
    });
  }

  return payload;
};

export const deletePembangunanFromServer = async (id: string): Promise<void> => {
  await deleteSinglePembangunanFromIndexedDB(id).catch(() => {});

  const current = getLocalPembangunanList();
  const filtered = current.filter((p) => p.id !== id);
  setLocalPembangunanList(filtered, { pruneIdbMissing: false });

  lastSummaryWriteAt = 0;
  savePembangunanSummaryToFirestore(filtered).catch(() => {});

  await resilientDeleteDoc(PEMBANGUNAN_COLLECTION, id);
};

export const batchSyncPembangunan = async (
  items: RealisasiPembangunan[]
): Promise<boolean> => {
  if (!Array.isArray(items) || items.length === 0) return true;

  for (const item of items) {
    await savePembangunanToServer(item);
  }
  return true;
};

export const subscribePembangunan = (
  cb: (items: RealisasiPembangunan[]) => void,
  options?: PembangunanQueryOptions
): (() => void) => {
  let isActive = true;
  let receivedServerSnapshot = false;

  // 1. Emit metadata ringan 0ms dari localStorage
  const initialMeta = getLocalPembangunanList(options?.lingkunganNomor);
  cb(initialMeta);

  // 2. Hidrasi cepat data penuh + foto dari IndexedDB (~5-15ms)
  getPembangunanFromIndexedDbAsync(options?.lingkunganNomor)
    .then((idbItems) => {
      if (!isActive || receivedServerSnapshot) return;
      if (idbItems.length > 0) {
        cb(
          options?.limitCount && options.limitCount > 0
            ? idbItems.slice(0, options.limitCount)
            : idbItems
        );
      }
    })
    .catch(() => {});

  if (!db || isFirestoreQuotaCooldownActive()) return () => { isActive = false; };

  let currentUnsub: () => void = () => {};
  let fallbackTimer: any = null;

  const attachListener = (useCompositeOrder: boolean) => {
    try {
      const q = buildPembangunanFirestoreQuery(options, useCompositeOrder);
      currentUnsub = onSnapshot(
        q,
        (snap) => {
          if (!isActive) return;
          const items: RealisasiPembangunan[] = [];
          snap.forEach((d) =>
            items.push({ ...(d.data() as RealisasiPembangunan), id: d.id })
          );
          const sorted = sortPembangunanDesc(items);

          if (!snap.metadata.fromCache) {
            receivedServerSnapshot = true;
            const merged = mergeIncomingWithLocalCache(sorted, options);
            cb(merged);
          } else if (sorted.length > 0 && !receivedServerSnapshot) {
            const merged = mergeIncomingWithLocalCache(sorted, options);
            cb(merged);
          }
        },
        (err) => {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted(err);
            isActive = false;
            if (fallbackTimer) clearTimeout(fallbackTimer);
            try { currentUnsub(); } catch {}
            return;
          }
          if (useCompositeOrder && isMissingIndexError(err)) {
            console.warn(
              '[pembangunanService] Composite index belum aktif, beralih ke fallback listener:',
              err
            );
            try { currentUnsub(); } catch {}
            attachListener(false);
            return;
          }
          console.warn('[pembangunanService] Subscription error, using getDocs fallback:', err);
          if (!isFirestoreQuotaCooldownActive()) {
            fetchPembangunanAll(options).then((items) => {
              if (isActive) cb(items);
            });
          }
        }
      );
    } catch (e) {
      console.error('Pembangunan subscription failed:', e);
    }
  };

  attachListener(true);

  fallbackTimer = setTimeout(() => {
    if (isActive && !receivedServerSnapshot && !isFirestoreQuotaCooldownActive()) {
      fetchPembangunanAll(options).then((items) => {
        if (isActive && !receivedServerSnapshot && items.length > 0) {
          cb(items);
        }
      });
    }
  }, 4500);

  return () => {
    isActive = false;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    try { currentUnsub(); } catch {}
  };
};

export const subscribeToPembangunan = subscribePembangunan;

// ---------------------------------------------------------------------------
// INTEGRASI OTOMATIS KE LAPORAN HARIAN KEPLING
// ---------------------------------------------------------------------------

const sanitizePembangunanKey = (rawId: string): string => {
  const clean = String(rawId || 'pb').replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean.length <= 60) return clean;
  let h = 0;
  for (let i = 0; i < clean.length; i++) {
    h = (h * 31 + clean.charCodeAt(i)) | 0;
  }
  return `${clean.slice(0, 42)}_${Math.abs(h).toString(36)}`;
};

export const buildPembangunanReportId = (pembangunanId: string): string =>
  `lap_pb_${sanitizePembangunanKey(pembangunanId)}`;

const isValidMediaUrl = (url?: string): boolean => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.length > 10 &&
    (trimmed.startsWith('data:image/') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('/'))
  );
};

const pickPembangunanIsoDate = (item: RealisasiPembangunan): string => {
  const candidates = [
    item.tanggalSelesai,
    item.tanggalMulai,
    typeof item.createdAt === 'string' ? item.createdAt.slice(0, 10) : '',
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.trim())) {
      return c.trim();
    }
  }
  return getTodayLocalIso();
};

const formatJenisPembangunanLabel = (
  jenis: RealisasiPembangunan['jenisPembangunan']
): string => {
  switch (jenis) {
    case 'PERBAIKAN_JALAN':
      return 'Perbaikan Jalan';
    case 'PERBAIKAN_DRAINASE':
      return 'Perbaikan Drainase';
    case 'PERBAIKAN_LAMPU_LPJU':
      return 'Perbaikan Lampu LPJU';
    case 'PENAMBAHAN_TIANG_LPJU':
      return 'Penambahan Tiang LPJU Baru';
    case 'PEMASANGAN_PAVING_BLOK':
      return 'Pemasangan Paving Blok';
    default:
      return 'Realisasi Infrastruktur';
  }
};

const formatStatusRealisasiLabel = (
  status: RealisasiPembangunan['statusRealisasi']
): string => {
  switch (status) {
    case 'SELESAI_100%':
      return 'Selesai 100%';
    case 'PROSES_PENGERJAAN':
      return 'Proses Pengerjaan';
    case 'USULAN':
      return 'Usulan Proyek';
    case 'PEMELIHARAAN':
      return 'Pemeliharaan';
    default:
      return String(status || '-');
  }
};

export const hasLinkedPembangunanLaporanHarian = async (
  pembangunanId: string
): Promise<boolean> => {
  const reportId = buildPembangunanReportId(pembangunanId);
  try {
    const idb = await getSingleReportFromIndexedDB(reportId);
    return Boolean(idb);
  } catch {
    return false;
  }
};

/**
 * Otomatis mencatat entri Realisasi Fisik Pembangunan yang diisi Kepala Lingkungan
 * ke dalam Laporan Harian Kepling (LocalStorage, React State Event, IndexedDB, Firestore, Server API).
 */
export const syncPembangunanToLaporanHarian = async (
  item: RealisasiPembangunan,
  actor?: UserAccount
): Promise<LaporanHarianItem | null> => {
  if (!item || !item.id) return null;

  const nomorLingkungan = Number(item.lingkunganNomor || actor?.nomorLingkungan || 0);
  if (!nomorLingkungan || nomorLingkungan < 1) return null;

  const acc = KEPLING_ACCOUNTS.find((k) => k.nomorLingkungan === nomorLingkungan) || null;
  const profile = acc ? getEffectiveProfile(acc) : null;
  const roman = ROMAN_NUMERALS[nomorLingkungan - 1] || String(nomorLingkungan);
  const resolvedKeplingId = acc?.id || item.lingkunganId || `kepling_${nomorLingkungan}`;
  const resolvedLingkungan = acc?.lingkungan || `Lingkungan ${roman}`;
  const resolvedNama = profile?.nama || acc?.nama || actor?.nama || `Kepling Lingkungan ${roman}`;
  const resolvedJabatan = acc?.jabatan || `Kepala Lingkungan ${roman}`;

  const reportId = buildPembangunanReportId(item.id);
  const tanggalIso = pickPembangunanIsoDate(item);
  const nowIso = new Date().toISOString();

  let existingReport: LaporanHarianItem | undefined;
  try {
    const idbReport = await getSingleReportFromIndexedDB(reportId);
    if (idbReport) existingReport = idbReport;
  } catch {
    // ignore
  }

  // Kumpulkan dokumentasi foto (prioritas: Sesudah -> Proses -> Sebelum), dibatasi agar aman < 1 MB
  const candidateUrls: Array<{ url: string; stage: string }> = [];
  const pushUrl = (u: string | undefined, stage: string) => {
    if (isValidMediaUrl(u) && !candidateUrls.some((c) => c.url === u!.trim())) {
      candidateUrls.push({ url: u!.trim(), stage });
    }
  };
  (item.fotoSesudahList || []).forEach((u) => pushUrl(u, 'Sesudah (100%)'));
  pushUrl(item.fotoSesudahUrl, 'Sesudah (100%)');
  (item.fotoProsesList || []).forEach((u) => pushUrl(u, 'Proses (50%)'));
  pushUrl(item.fotoProsesUrl, 'Proses (50%)');
  (item.fotoSebelumList || []).forEach((u) => pushUrl(u, 'Sebelum (0%)'));
  pushUrl(item.fotoSebelumUrl, 'Sebelum (0%)');

  const MAX_PHOTOS = 4;
  const MAX_TOTAL_CHARS = 340_000;
  const fotos: FotoDokumentasi[] = [];
  let totalChars = 0;

  candidateUrls.forEach((cand, idx) => {
    if (fotos.length >= MAX_PHOTOS) return;
    if (totalChars + cand.url.length > MAX_TOTAL_CHARS) return;
    totalChars += cand.url.length;
    fotos.push({
      id: `foto_${reportId}_${idx + 1}`,
      url: cand.url,
      name: `[REALISASI FISIK] ${item.namaProyek} (${cand.stage})`,
      timestamp: item.updatedAt || item.createdAt || nowIso,
      kategori: 'infrastruktur',
      keterangan: `${cand.stage} — ${item.lokasiDetail || resolvedLingkungan}`,
    });
  });

  const existingValidFotos = Array.isArray(existingReport?.dokumentasiFoto)
    ? existingReport!.dokumentasiFoto.filter((f) => f && isValidMediaUrl(f.url))
    : [];
  const effectiveFotos =
    fotos.length > 0
      ? mergeFotoArraysPreservingUrls(existingReport?.dokumentasiFoto, fotos)
      : existingValidFotos;

  const jenisLabel = formatJenisPembangunanLabel(item.jenisPembangunan);
  const statusLabel = formatStatusRealisasiLabel(item.statusRealisasi);
  const progressStr =
    item.persentaseFisik !== undefined ? ` (${item.persentaseFisik}%)` : '';
  const coordStr =
    item.titikKoordinat?.lat && item.titikKoordinat?.lng
      ? `https://maps.google.com/?q=${item.titikKoordinat.lat},${item.titikKoordinat.lng}`
      : '';

  const reportItem: LaporanHarianItem = {
    id: reportId,
    keplingId: resolvedKeplingId,
    lingkungan: resolvedLingkungan,
    namaKepling: resolvedNama,
    jabatan: resolvedJabatan,
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    hari: getNamaHariIndonesia(tanggalIso),
    tanggal: tanggalIso,
    tanggalLaporan: tanggalIso,
    kinerja: {
      opsirPbbWp: 0,
      opsirPbbKeterangan: '',
      perlinsosKk: 0,
      perlinsosKeterangan: '',
      ikdOrang: 0,
      ikdKeterangan: '',
      bpjsKetenagakerjaanOrang: 0,
      bpjsKetenagakerjaanKeterangan: '',
      infrastrukturAdaGiat: true,
      infrastrukturSubjek: `${REALISASI_LAPORAN_PREFIX} ${jenisLabel}: ${item.namaProyek}`,
      infrastrukturLokasi: item.lokasiDetail || `${resolvedLingkungan}, Kelurahan Mangga`,
      infrastrukturTitikKoordinat: coordStr,
      infrastrukturTanggalPelaporan: tanggalIso,
      infrastrukturPelapor: resolvedNama,
      kegiatanLainnya: `${REALISASI_LAPORAN_PREFIX} ${jenisLabel} — ${item.namaProyek} (Vol: ${
        item.volumeRealisasi || '-'
      }, Status: ${statusLabel}${progressStr}, Pelaksana: ${item.sumberDana || '-'})${
        item.keterangan?.trim() ? ` — ${item.keterangan.trim()}` : ''
      }`,
    },
    jumlahDokumentasi: Math.max(effectiveFotos.length, candidateUrls.length),
    dokumentasiFoto: effectiveFotos,
    petugasNama: resolvedNama,
    petugasRole: 'kepling',
    uraianTugas: `Realisasi Fisik (${jenisLabel}): ${item.namaProyek} di ${
      item.lokasiDetail || resolvedLingkungan
    }`,
    catatanUmum: item.keterangan?.trim()
      ? item.keterangan.trim()
      : `Tercatat otomatis dari Menu Realisasi Fisik (${statusLabel}${progressStr}).`,
    createdAt: existingReport?.createdAt || item.createdAt || nowIso,
    updatedAt: nowIso,
  };



  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('sikepling-reports-updated', {
        detail: { upsertedReports: [reportItem], deletedIds: [] },
      })
    );
  }

  await Promise.allSettled([
    saveSingleReportToIndexedDB(reportItem).catch(() => {}),
    resilientSetDoc('reports', reportItem.id, cleanFirestoreData(reportItem), {
      merge: true,
    }).catch(() => {}),
    fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reportItem),
    }).catch(() => {}),
  ]);

  return reportItem;
};

export const deletePembangunanLaporanHarian = async (
  pembangunanId: string
): Promise<void> => {
  if (!pembangunanId) return;
  const reportId = buildPembangunanReportId(pembangunanId);



  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('sikepling-reports-updated', {
        detail: { upsertedReports: [], deletedIds: [reportId] },
      })
    );
  }

  await Promise.allSettled([
    deleteReportFromIndexedDB(reportId).catch(() => {}),
    resilientDeleteDoc('reports', reportId).catch(() => {}),
    fetch(`/api/reports/${encodeURIComponent(reportId)}`, { method: 'DELETE' }).catch(
      () => {}
    ),
  ]);
};
