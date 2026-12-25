import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  writeBatch,
  onSnapshot,
  query,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  isQuotaExhaustedError,
  isFirestoreQuotaCooldownActive,
  markFirestoreQuotaExhausted,
} from './firebase';
import { SpptPbbItem, PbbRiwayatBayarEntry, INITIAL_PBB_SUMMARY } from '../data/pbbSampleData';
import { cleanFirestoreData } from './firestoreService';
import { KEPLING_ACCOUNTS } from '../data/keplingList';
import {
  savePbbToIndexedDB,
  getPbbFromIndexedDB,
  saveSinglePbbToIndexedDB,
  deleteSinglePbbFromIndexedDB,
} from './indexedDbStorage';
import { resilientSetDoc, resilientDeleteDoc } from './firestoreWriteQueue';
import { PRECOMPUTED_PBB_SUMMARY_2026 } from '../data/pbbSummaryData';

export interface LingkunganPbbSummary {
  lingkungan: number;
  targetNominal: number;
  realisasiNominal: number;
  totalWp: number;
  wpLunas: number;
  persentaseRealisasi: number;
  persentaseWpLunas: number;
  sisaNominal: number;
  totalBermasalah: number;
}

export interface KelurahanPbbOverview {
  year: number;
  totalTargetNominal: number;
  totalRealisasiNominal: number;
  totalSisaNominal: number;
  totalWp: number;
  totalWpLunas: number;
  totalWpBelumLunas: number;
  totalBermasalah: number;
  persentaseRealisasiNominal: number;
  persentaseWpLunas: number;
  lingkunganSummaries: LingkunganPbbSummary[];
}

export type EffectivePbbStatus = 'Sudah Bayar' | 'Belum Bayar' | 'Bermasalah';

/**
 * Hitung tahun berjalan berdasarkan zona waktu WIB (Asia/Jakarta).
 * Otomatis berpindah dari 2026 -> 2027 tepat pada 1 Januari 2027 pukul 00:00 WIB.
 */
export function getCurrentWibYear(): number {
  const num = Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
    }).format(new Date())
  );
  return Number.isFinite(num) && num >= 2026 ? num : 2026;
}

/**
 * Daftar pilihan tahun PBB dinamis mulai 2026 hingga Math.max(2027, currentWibYear).
 */
export function getSelectablePbbYears(currentYear: number = getCurrentWibYear()): number[] {
  const startYear = 2026;
  const endYear = Math.max(2027, currentYear);
  const years: number[] = [];
  for (let y = startYear; y <= endYear; y++) {
    years.push(y);
  }
  return years;
}

export const DEFAULT_PBB_YEAR = getCurrentWibYear();
export const AVAILABLE_PBB_YEARS = getSelectablePbbYears(DEFAULT_PBB_YEAR);

/**
 * Status efektif objek PBB untuk tahun pajak terpilih (Virtual Reset Tahunan):
 * a) Jika `isBermasalah` / `status === 'Bermasalah'` / `riwayatStatus[year] === 'Bermasalah'`,
 *    SELALU kembalikan `'Bermasalah'` di semua tahun hingga diselesaikan.
 * b) Jika `riwayatStatus[String(selectedYear)]` sudah ada, kembalikan nilai tersebut.
 * c) Jika `selectedYear === 2026` dan `riwayatStatus['2026']` belum ada, kembalikan `item.status` asli.
 * d) Jika `selectedYear >= 2027` dan `riwayatStatus[String(selectedYear)]` belum ada, kembalikan `'Belum Bayar'`.
 */
export function getEffectivePbbStatus(
  item: Partial<SpptPbbItem> | null | undefined,
  selectedYear: number
): EffectivePbbStatus {
  if (!item) return 'Belum Bayar';
  const yearKey = String(selectedYear);
  const historyStatus = item.riwayatStatus?.[yearKey];

  // a) Status Bermasalah selalu dipertahankan di semua tahun
  if (
    item.isBermasalah ||
    item.status === 'Bermasalah' ||
    historyStatus === 'Bermasalah'
  ) {
    return 'Bermasalah';
  }

  // b) Riwayat status spesifik tahun sudah tercatat
  if (historyStatus === 'Sudah Bayar' || historyStatus === 'Belum Bayar') {
    return historyStatus;
  }

  // c) Kompatibilitas 100% data lama tahun 2026
  if (selectedYear === 2026) {
    return item.status === 'Sudah Bayar' || item.status === 'LUNAS'
      ? 'Sudah Bayar'
      : 'Belum Bayar';
  }

  // d) Virtual reset untuk tahun >= 2027
  return 'Belum Bayar';
}

export function isEffectivePbbBermasalah(
  item: Partial<SpptPbbItem> | null | undefined,
  selectedYear: number
): boolean {
  return getEffectivePbbStatus(item, selectedYear) === 'Bermasalah';
}

export function getEffectivePbbJumlahBayar(
  item: Partial<SpptPbbItem> | null | undefined,
  selectedYear: number
): number | null {
  if (!item) return null;
  if (getEffectivePbbStatus(item, selectedYear) !== 'Sudah Bayar') return null;
  const yearKey = String(selectedYear);
  const entry = item.riwayatBayar?.[yearKey];
  if (
    entry &&
    entry.jumlahBayar !== undefined &&
    entry.jumlahBayar !== null &&
    Number(entry.jumlahBayar) > 0
  ) {
    return Number(entry.jumlahBayar);
  }
  if (
    selectedYear === 2026 &&
    item.jumlahBayar !== undefined &&
    item.jumlahBayar !== null &&
    Number(item.jumlahBayar) > 0
  ) {
    return Number(item.jumlahBayar);
  }
  return Number(item.pbbTerutang) || 0;
}

export function getEffectivePbbTglBayar(
  item: Partial<SpptPbbItem> | null | undefined,
  selectedYear: number
): string | null {
  if (!item) return null;
  if (getEffectivePbbStatus(item, selectedYear) !== 'Sudah Bayar') return null;
  const yearKey = String(selectedYear);
  const entry = item.riwayatBayar?.[yearKey];
  if (entry?.tglBayar) return String(entry.tglBayar);
  if (selectedYear === 2026 && item.tglBayar) return String(item.tglBayar);
  return null;
}

export function getCanonicalPbbYear(year: number = DEFAULT_PBB_YEAR): number {
  return year >= 2026 ? 2026 : year;
}

export function getPbbMasterCollectionName(year: number = DEFAULT_PBB_YEAR): string {
  return `${PBB_COLLECTION_PREFIX}${getCanonicalPbbYear(year)}`;
}

const STORAGE_KEY_PREFIX = 'sikepling_sppt_pbb_records_';
export const PBB_SUMMARY_STORAGE_KEY_PREFIX = 'sikepling_pbb_summary_';

export const getPbbStorageKey = (year: number): string => {
  return `${STORAGE_KEY_PREFIX}${getCanonicalPbbYear(year)}_v3`;
};

const memoryPbbOverviewCache = new Map<number, KelurahanPbbOverview>();
const memoryPbbSpptCache = new Map<number, SpptPbbItem[]>();

function buildVirtualResetOverview(
  baseOverview: KelurahanPbbOverview,
  targetYear: number
): KelurahanPbbOverview {
  const lingkunganSummaries = (baseOverview.lingkunganSummaries || []).map((lk) => ({
    lingkungan: lk.lingkungan,
    targetNominal: lk.targetNominal,
    realisasiNominal: 0,
    totalWp: lk.totalWp,
    wpLunas: 0,
    persentaseRealisasi: 0,
    persentaseWpLunas: 0,
    sisaNominal: lk.targetNominal,
    totalBermasalah: lk.totalBermasalah || 0,
  }));
  const totalBermasalah = baseOverview.totalBermasalah || 0;
  return {
    year: targetYear,
    totalTargetNominal: baseOverview.totalTargetNominal,
    totalRealisasiNominal: 0,
    totalSisaNominal: baseOverview.totalTargetNominal,
    totalWp: baseOverview.totalWp,
    totalWpLunas: 0,
    totalWpBelumLunas: Math.max(0, baseOverview.totalWp - totalBermasalah),
    totalBermasalah,
    persentaseRealisasiNominal: 0,
    persentaseWpLunas: 0,
    lingkunganSummaries,
  };
}

/**
 * Get synchronously cached PBB overview from memory. Eliminates 0 (NOL) flickering on mobile devices.
 */
export function getCachedPbbOverview(year: number = DEFAULT_PBB_YEAR): KelurahanPbbOverview {
  const masterItems = memoryPbbSpptCache.get(getCanonicalPbbYear(year));
  if (Array.isArray(masterItems) && masterItems.length > 0) {
    return computePbbOverview(masterItems, year);
  }
  const cached = memoryPbbOverviewCache.get(year);
  if (cached && cached.totalWp > 0) {
    return cached;
  }
  if (year === 2026 && PRECOMPUTED_PBB_SUMMARY_2026) {
    return PRECOMPUTED_PBB_SUMMARY_2026 as KelurahanPbbOverview;
  }
  if (year >= 2027) {
    const base2026 =
      memoryPbbOverviewCache.get(2026) ||
      (PRECOMPUTED_PBB_SUMMARY_2026 as KelurahanPbbOverview | undefined);
    if (base2026 && base2026.totalWp > 0) {
      return buildVirtualResetOverview(base2026, year);
    }
  }
  return {
    year,
    totalTargetNominal: 0,
    totalRealisasiNominal: 0,
    totalSisaNominal: 0,
    totalWp: 0,
    totalWpLunas: 0,
    totalWpBelumLunas: 0,
    totalBermasalah: 0,
    persentaseRealisasiNominal: 0,
    persentaseWpLunas: 0,
    lingkunganSummaries: [],
  };
}

/**
 * Fetch PBB overview summary from Firestore document or server API buffer.
 * Only downloads 1 lightweight JSON document (~5KB) instead of 22,585 records (~18MB).
 */
export async function fetchPbbSummaryFromFirestore(year: number = DEFAULT_PBB_YEAR): Promise<KelurahanPbbOverview> {
  // Jika data master SPPT sudah dimuat di memori, hitung langsung secara virtual sesuai tahun terpilih
  const masterSppt = getLocalSpptForYear(year);
  if (masterSppt.length > 100) {
    const computed = computePbbOverview(masterSppt, year);
    memoryPbbOverviewCache.set(year, computed);
    return computed;
  }

  // Untuk tahun >= 2027, jika summary tahun tsb tidak ada, turunkan virtual reset dari pbb_summary/2026
  const summaryDocYear = year >= 2027 ? 2026 : year;

  // 1. Try Firestore doc `pbb_summary/{summaryDocYear}` when quota cooldown is not active
  if (!isFirestoreQuotaCooldownActive()) {
    try {
      const docRef = doc(db, 'pbb_summary', String(summaryDocYear));
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as KelurahanPbbOverview;
        if (data && data.totalWp > 0) {
          const resolved = year >= 2027 ? buildVirtualResetOverview(data, year) : data;
          memoryPbbOverviewCache.set(summaryDocYear, data);
          memoryPbbOverviewCache.set(year, resolved);
          return resolved;
        }
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      } else {
        console.warn(`[PBB Summary] Firestore notice for ${year}:`, err);
      }
    }
  }

  // 2. Try Server buffer route `/api/pbb/summary`
  try {
    const res = await fetch(`/api/pbb/summary?year=${summaryDocYear}&_t=${Date.now()}`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data && json.data.totalWp > 0) {
        const data = json.data as KelurahanPbbOverview;
        const resolved = year >= 2027 ? buildVirtualResetOverview(data, year) : data;
        memoryPbbOverviewCache.set(summaryDocYear, data);
        memoryPbbOverviewCache.set(year, resolved);
        return resolved;
      }
    }
  } catch (err) {
    console.warn(`[PBB Summary] Server buffer notice for ${year}:`, err);
  }

  return getCachedPbbOverview(year);
}

/**
 * Real-time listener for PBB overview summary directly from Firestore.
 */
export function subscribePbbSummary(
  year: number = DEFAULT_PBB_YEAR,
  onData: (overview: KelurahanPbbOverview) => void
): Unsubscribe {
  let isActive = true;
  const summaryDocYear = year >= 2027 ? 2026 : year;

  // 1. Immediately provide in-memory overview if available (virtual reset applied for 2027+)
  const initial = getCachedPbbOverview(year);
  onData(initial);

  // 2. Listen for locally computed live SPPT summary updates (from Firestore SPPT collection)
  const handlePbbUpdated = (e: Event) => {
    if (!isActive) return;
    const localSppt = getLocalSpptForYear(year);
    if (localSppt.length > 100) {
      const computed = computePbbOverview(localSppt, year);
      memoryPbbOverviewCache.set(year, computed);
      onData(computed);
      return;
    }
    const detail = (e as CustomEvent)?.detail;
    if (!detail?.year || detail.year === year) {
      const latestCached = memoryPbbOverviewCache.get(year);
      if (latestCached && latestCached.totalWp > 0) {
        onData(latestCached);
      }
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pbb-data-updated', handlePbbUpdated);
  }

  // 3. Background refresh from Firestore `pbb_summary/{summaryDocYear}`
  fetchPbbSummaryFromFirestore(year).then((latest) => {
    if (!isActive) return;
    const localSppt = getLocalSpptForYear(year);
    if (localSppt.length > 100) {
      const computed = computePbbOverview(localSppt, year);
      memoryPbbOverviewCache.set(year, computed);
      onData(computed);
      return;
    }
    if (latest && latest.totalWp > 0) {
      onData(latest);
    }
  }).catch(() => {});

  // 4. Realtime Firestore listener on `pbb_summary/{summaryDocYear}`
  let unsubSnapshot: Unsubscribe = () => {};
  try {
    if (!isFirestoreQuotaCooldownActive()) {
      const docRef = doc(db, 'pbb_summary', String(summaryDocYear));
      unsubSnapshot = onSnapshot(
        docRef,
        (snap) => {
          if (!isActive) return;
          const localSppt = getLocalSpptForYear(year);
          if (localSppt.length > 100) {
            const computed = computePbbOverview(localSppt, year);
            memoryPbbOverviewCache.set(year, computed);
            onData(computed);
            return;
          }
          if (snap.exists()) {
            const data = snap.data() as KelurahanPbbOverview;
            if (data && data.totalWp > 0) {
              const resolved = year >= 2027 ? buildVirtualResetOverview(data, year) : data;
              memoryPbbOverviewCache.set(summaryDocYear, data);
              memoryPbbOverviewCache.set(year, resolved);
              onData(resolved);
            }
          }
        },
        (err) => {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted(err);
            try { unsubSnapshot(); } catch {}
            return;
          }
          console.warn(`[PBB Summary] Listener notice for ${year}:`, err);
        }
      );
    }
  } catch (e) {
    console.warn('Error setting up pbb_summary subscription:', e);
  }

  return () => {
    isActive = false;
    unsubSnapshot();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pbb-data-updated', handlePbbUpdated);
    }
  };
}

/**
 * Save updated overview summary strictly to Firestore and update in-memory cache
 */
export async function savePbbSummaryToFirestore(overview: KelurahanPbbOverview, year: number = DEFAULT_PBB_YEAR): Promise<void> {
  await resilientSetDoc(
    'pbb_summary',
    String(year),
    { ...overview, updatedAt: new Date().toISOString() },
    { merge: true }
  );
  memoryPbbOverviewCache.set(year, overview);
}

/**
 * Load SPPT items from in-memory cache (no localStorage fallback)
 */
export function getLocalSpptForYear(year: number): SpptPbbItem[] {
  const canonical = getCanonicalPbbYear(year);
  const res = memoryPbbSpptCache.get(canonical);
  if (Array.isArray(res) && res.length > 0) return res;
  return [];
}

/**
 * Asynchronously read full PBB SPPT records from IndexedDB (supports 100MB+ without 5MB quota limit)
 */
export async function getPbbSpptFromIndexedDb(year: number = DEFAULT_PBB_YEAR): Promise<SpptPbbItem[]> {
  try {
    const idbData = await getPbbFromIndexedDB();
    if (Array.isArray(idbData) && idbData.length > 0) {
      memoryPbbSpptCache.set(getCanonicalPbbYear(year), idbData);
      return idbData;
    }
  } catch (err) {
    console.warn('[PBB IDB] Error loading from IndexedDB:', err);
  }
  return getLocalSpptForYear(year);
}

/**
 * Cache SPPT items in memory AND IndexedDB (never localStorage) and notify all components
 */
export function saveLocalSpptForYear(items: SpptPbbItem[], year: number): void {
  const canonical = getCanonicalPbbYear(year);
  memoryPbbSpptCache.set(canonical, items);
  if (Array.isArray(items) && items.length >= 100) {
    const computed = computePbbOverview(items, year);
    if (computed && computed.totalWp > 0) {
      memoryPbbOverviewCache.set(year, computed);
    }
  }

  // Safely persist complete dataset directly to IndexedDB (prevents mobile quota drop & OOM)
  savePbbToIndexedDB(items).catch(() => {});
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('pbb-data-updated', { detail: { year, count: items.length } }));
  }
}

/**
 * Calculate comprehensive PBB statistics per Lingkungan and for entire Kelurahan.
 * If spptList is not yet loaded, automatically returns cached/precomputed overview so HP never displays 0!
 */
export function computePbbOverview(spptList: SpptPbbItem[], year: number = DEFAULT_PBB_YEAR): KelurahanPbbOverview {
  if (!spptList || spptList.length === 0) {
    return getCachedPbbOverview(year);
  }

  const lingkunganSummaries: LingkunganPbbSummary[] = [];
  let totalTargetNominal = 0;
  let totalRealisasiNominal = 0;
  let totalWp = 0;
  let totalWpLunas = 0;
  let totalBermasalah = 0;

  // Single-pass bucket aggregation for 24 Lingkungan
  interface LkBucket {
    count: number;
    lunasCount: number;
    nominalTotal: number;
    nominalLunas: number;
    bermasalahCount: number;
  }

  const buckets: LkBucket[] = Array.from({ length: 25 }, () => ({
    count: 0,
    lunasCount: 0,
    nominalTotal: 0,
    nominalLunas: 0,
    bermasalahCount: 0,
  }));

  for (let i = 0; i < spptList.length; i++) {
    const s = spptList[i];
    const n = Number(s.lingkungan);
    if (n >= 1 && n <= 24) {
      const b = buckets[n];
      b.count++;
      const terutang = Number(s.pbbTerutang) || 0;
      b.nominalTotal += terutang;
      const effStatus = getEffectivePbbStatus(s, year);
      if (effStatus === 'Bermasalah') {
        b.bermasalahCount++;
      } else if (effStatus === 'Sudah Bayar') {
        b.lunasCount++;
        const paid = getEffectivePbbJumlahBayar(s, year) ?? terutang;
        b.nominalLunas += paid;
      }
    }
  }

  for (let n = 1; n <= 24; n++) {
    const base = INITIAL_PBB_SUMMARY[n] || {
      targetNominal: 0,
      realisasiNominal: 0,
      totalWp: 0,
      wpLunas: 0,
    };

    const b = buckets[n];
    const lkTotalWp = b.count > 0 ? b.count : base.totalWp;
    const lkTargetNominal = b.nominalTotal > 0 ? b.nominalTotal : base.targetNominal;
    const lkWpLunas = b.count > 0 ? b.lunasCount : (year === 2026 ? base.wpLunas : 0);
    const lkRealisasiNominal = b.nominalTotal > 0 ? b.nominalLunas : (year === 2026 ? base.realisasiNominal : 0);
    const lkBermasalah = b.bermasalahCount;
    const lkSisaNominal = Math.max(0, lkTargetNominal - lkRealisasiNominal);

    const persentaseRealisasi = lkTargetNominal > 0 ? (lkRealisasiNominal / lkTargetNominal) * 100 : 0;
    const persentaseWpLunas = lkTotalWp > 0 ? (lkWpLunas / lkTotalWp) * 100 : 0;

    lingkunganSummaries.push({
      lingkungan: n,
      targetNominal: lkTargetNominal,
      realisasiNominal: lkRealisasiNominal,
      totalWp: lkTotalWp,
      wpLunas: lkWpLunas,
      persentaseRealisasi,
      persentaseWpLunas,
      sisaNominal: lkSisaNominal,
      totalBermasalah: lkBermasalah,
    });

    totalTargetNominal += lkTargetNominal;
    totalRealisasiNominal += lkRealisasiNominal;
    totalWp += lkTotalWp;
    totalWpLunas += lkWpLunas;
    totalBermasalah += lkBermasalah;
  }

  const totalSisaNominal = Math.max(0, totalTargetNominal - totalRealisasiNominal);
  const totalWpBelumLunas = Math.max(0, totalWp - totalWpLunas - totalBermasalah);
  const persentaseRealisasiNominal = totalTargetNominal > 0 ? (totalRealisasiNominal / totalTargetNominal) * 100 : 0;
  const persentaseWpLunas = totalWp > 0 ? (totalWpLunas / totalWp) * 100 : 0;

  return {
    year,
    totalTargetNominal,
    totalRealisasiNominal,
    totalSisaNominal,
    totalWp,
    totalWpLunas,
    totalWpBelumLunas,
    totalBermasalah,
    persentaseRealisasiNominal,
    persentaseWpLunas,
    lingkunganSummaries,
  };
}

/**
 * Fetch only the SPPT items belonging to a single lingkungan (e.g. for Kepling on mobile).
 * Reduces payload from 22,585 items to ~800 items.
 */
export async function fetchPbbSpptForLingkungan(year: number = DEFAULT_PBB_YEAR, lingkungan: number): Promise<SpptPbbItem[]> {
  if (isFirestoreQuotaCooldownActive()) return [];
  const colName = getPbbMasterCollectionName(year);
  try {
    const q = query(collection(db, colName), where('lingkungan', '==', lingkungan));
    let snap;
    try {
      snap = await getDocsFromServer(q);
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
        return [];
      }
      snap = await getDocs(q);
    }
    const items: SpptPbbItem[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as SpptPbbItem;
      const docId = docSnap.id || data?.id;
      if (data && docId) items.push({ ...data, id: docId });
    });
    items.sort((a, b) => (a.no || 0) - (b.no || 0));
    return items;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      return [];
    }
    console.warn(`[PBB Fetch] Notice fetching Lingkungan ${lingkungan}:`, err);
    return [];
  }
}

/**
 * Subscribe to SPPT items for a single lingkungan in real-time
 */
export function subscribePbbSpptForLingkungan(
  year: number = DEFAULT_PBB_YEAR,
  lingkungan: number,
  onData: (items: SpptPbbItem[]) => void
): Unsubscribe {
  if (isFirestoreQuotaCooldownActive()) {
    return () => {};
  }
  const colName = getPbbMasterCollectionName(year);
  const q = query(collection(db, colName), where('lingkungan', '==', lingkungan));
  let isActive = true;
  let receivedServerSnapshot = false;
  let unsub: Unsubscribe = () => {};

  unsub = onSnapshot(
    q,
    (snapshot) => {
      if (!isActive) return;
      const items: SpptPbbItem[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as SpptPbbItem;
        const docId = docSnap.id || data?.id;
        if (data && docId) items.push({ ...data, id: docId });
      });
      items.sort((a, b) => (a.no || 0) - (b.no || 0));
      if (!snapshot.metadata.fromCache) {
        receivedServerSnapshot = true;
        onData(items);
      } else if (items.length > 0 && !receivedServerSnapshot) {
        onData(items);
      }
    },
    (err) => {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
        try { unsub(); } catch {}
        return;
      }
      console.warn(`[PBB Subscribe] Notice for Lingkungan ${lingkungan}:`, err);
    }
  );

  // Delayed fallback ONLY if onSnapshot fails to emit from server within 4.5s
  const fallbackTimer = setTimeout(() => {
    if (!isActive || receivedServerSnapshot || isFirestoreQuotaCooldownActive()) return;
    fetchPbbSpptForLingkungan(year, lingkungan).then((items) => {
      if (isActive && !receivedServerSnapshot && items.length > 0) {
        receivedServerSnapshot = true;
        onData(items);
      }
    }).catch(() => {});
  }, 4500);

  return () => {
    isActive = false;
    clearTimeout(fallbackTimer);
    unsub();
  };
}

/**
 * Format teks resmi WhatsApp untuk Rekapitulasi Capaian PBB 24 Lingkungan (Persentase Kepatuhan WP).
 * Diurutkan dari Lingkungan 1 sampai dengan 24.
 */
export function formatRekapPbbWaText(overview: KelurahanPbbOverview, year: number = DEFAULT_PBB_YEAR): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const formatRp = (val: number) => 'Rp ' + Math.round(val || 0).toLocaleString('id-ID');

  let text = `*REKAPITULASI CAPAIAN REALISASI PBB-P2 KELURAHAN MANGGA*\n`;
  text += `*TAHUN PAJAK ${year}*\n`;
  text += `*KECAMATAN MEDAN TUNTUNGAN*\n\n`;
  text += `📅 Hari/Tanggal : ${dateStr}\n`;
  text += `⏰ Waktu Tarik   : Pukul ${timeStr} WIB\n`;
  text += `👥 Kepatuhan WP  : ${overview.totalWpLunas.toLocaleString('id-ID')} / ${overview.totalWp.toLocaleString('id-ID')} WP (${overview.persentaseWpLunas.toFixed(1)}% Lunas)\n`;
  text += `💰 Nominal Uang  : ${formatRp(overview.totalRealisasiNominal)} / ${formatRp(overview.totalTargetNominal)} (${overview.persentaseRealisasiNominal.toFixed(1)}%)\n\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `*DAFTAR CAPAIAN 24 LINGKUNGAN (URUT 1 - 24):*\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;

  // Urut Lingkungan 1 sampai 24
  const sorted = [...overview.lingkunganSummaries].sort((a, b) => a.lingkungan - b.lingkungan);

  sorted.forEach((item) => {
    const lkAccount = KEPLING_ACCOUNTS.find((k) => k.nomorLingkungan === item.lingkungan);
    const namaLingkungan = lkAccount?.lingkungan || `Lingkungan ${item.lingkungan}`;
    const namaKepling = lkAccount?.nama || 'Kepala Lingkungan';
    const pctWp = item.persentaseWpLunas.toFixed(1);
    const pctNominal = item.persentaseRealisasi.toFixed(1);

    // Indikator status kepatuhan (< 50% Merah, 50-74% Kuning, >= 75% Hijau)
    let badge = '🔴';
    if (item.persentaseWpLunas >= 75) badge = '🟢';
    else if (item.persentaseWpLunas >= 50) badge = '🟡';
    else badge = '🔴';

    text += `${badge} *${namaLingkungan}* (${namaKepling})\n`;
    text += `   • Rasio WP Lunas : *${pctWp}%* (${item.wpLunas}/${item.totalWp} WP)\n`;
    text += `   • Realisasi Uang : ${pctNominal}% (${formatRp(item.realisasiNominal)})\n`;
  });

  text += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `*TOTAL KELURAHAN MANGGA:*\n`;
  text += `• Total WP Lunas : *${overview.totalWpLunas.toLocaleString('id-ID')} / ${overview.totalWp.toLocaleString('id-ID')} WP (${overview.persentaseWpLunas.toFixed(1)}%)*\n`;
  text += `• Total Terbayar : *${formatRp(overview.totalRealisasiNominal)} / ${formatRp(overview.totalTargetNominal)} (${overview.persentaseRealisasiNominal.toFixed(1)}%)*\n`;
  text += `• Sisa Tunggakan : ${formatRp(overview.totalSisaNominal)} (${overview.totalWpBelumLunas.toLocaleString('id-ID')} WP Belum Bayar)\n\n`;
  text += `_Data tersinkronisasi langsung dengan Database SPPT PBB-P2 Kelurahan Mangga._`;

  return text;
}

// ====================================================
// SMART MERGE & DUAL-TIER SYNC (SERVER BUFFER + FIRESTORE)
// ====================================================

export const PBB_COLLECTION_PREFIX = 'pbb_sppt_';

/**
 * Format raw NOP digits (up to 18 digits) into XX.XX.XXX.XXX.XXX-XXXX.X dynamically as-you-type
 */
export function formatNop(nop: string): string {
  if (!nop) return '';
  const digits = nop.replace(/[^0-9]/g, '').substring(0, 18);
  let res = '';
  if (digits.length > 0) {
    res += digits.substring(0, 2);
  }
  if (digits.length > 2) {
    res += '.' + digits.substring(2, 4);
  }
  if (digits.length > 4) {
    res += '.' + digits.substring(4, 7);
  }
  if (digits.length > 7) {
    res += '.' + digits.substring(7, 10);
  }
  if (digits.length > 10) {
    res += '.' + digits.substring(10, 13);
  }
  if (digits.length > 13) {
    res += '-' + digits.substring(13, 17);
  }
  if (digits.length > 17) {
    res += '.' + digits.substring(17, 18);
  }
  return res;
}

/**
 * Remove dots and hyphens from NOP for comparison
 */
export function stripNonDigits(val: string): string {
  if (!val) return '';
  return val.replace(/[^0-9]/g, '');
}

/**
 * Strictly deduplicates SPPT items by cleaned NOP so no duplicate NOPs can ever exist.
 */
export function deduplicateSpptItems(items: SpptPbbItem[]): SpptPbbItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const nopMap = new Map<string, SpptPbbItem>();

  for (const item of items) {
    if (!item) continue;
    const cleanNop = item.nop ? stripNonDigits(item.nop) : '';
    const key = cleanNop || item.id || `item_${Math.random()}`;

    if (!nopMap.has(key)) {
      nopMap.set(key, { ...item });
    } else {
      const existing = nopMap.get(key)!;
      const existingTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      const itemTime = item.updatedAt ? new Date(item.updatedAt).getTime() : 0;

      const isPaid = existing.status === 'Sudah Bayar' || item.status === 'Sudah Bayar' ? 'Sudah Bayar' : (existing.status || item.status);
      const chosen = existingTime >= itemTime ? existing : item;
      nopMap.set(key, {
        ...existing,
        ...item,
        ...chosen,
        status: isPaid,
        jumlahBayar: isPaid === 'Sudah Bayar' ? (chosen.pbbTerutang || existing.pbbTerutang || item.pbbTerutang) : null,
      });
    }
  }

  const result = Array.from(nopMap.values());
  result.sort((a, b) => {
    if (a.lingkungan !== b.lingkungan) return a.lingkungan - b.lingkungan;
    return a.no - b.no;
  });
  return result;
}

/**
 * Smart merge SPPT items: overlays updates on top of base items with strict NOP deduplication.
 */
export function smartMergeSpptItems(baseList: SpptPbbItem[], updates: SpptPbbItem[], prioritizeRemote: boolean = false): SpptPbbItem[] {
  const cleanBase = deduplicateSpptItems(baseList);
  const cleanUpdates = deduplicateSpptItems(updates);
  if (cleanUpdates.length === 0) return cleanBase;

  const map = new Map<string, SpptPbbItem>();
  const nopMap = new Map<string, string>(); // cleaned nop -> canonical id

  // 1. Fill map with base items
  for (const item of cleanBase) {
    if (!item || !item.id) continue;
    map.set(item.id, { ...item });
    if (item.nop) {
      nopMap.set(stripNonDigits(item.nop), item.id);
    }
  }

  // 2. Overlay updates (matched by id or canonical stripped NOP)
  for (const update of cleanUpdates) {
    if (!update || !update.id) continue;
    const cleanNop = update.nop ? stripNonDigits(update.nop) : '';
    let targetId = update.id;
    if (!map.has(targetId) && cleanNop && nopMap.has(cleanNop)) {
      targetId = nopMap.get(cleanNop)!;
    }

    if (map.has(targetId)) {
      const existing = map.get(targetId)!;
      const existingTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      const updateTime = update.updatedAt ? new Date(update.updatedAt).getTime() : 0;

      const mergedRiwayatStatus = {
        ...(existing.riwayatStatus || {}),
        ...(update.riwayatStatus || {}),
      };
      const mergedRiwayatBayar = {
        ...(existing.riwayatBayar || {}),
        ...(update.riwayatBayar || {}),
      };

      if (existingTime > updateTime) {
        map.set(targetId, {
          ...update,
          ...existing,
          id: targetId,
          ...(Object.keys(mergedRiwayatStatus).length > 0 ? { riwayatStatus: { ...(update.riwayatStatus || {}), ...(existing.riwayatStatus || {}) } } : {}),
          ...(Object.keys(mergedRiwayatBayar).length > 0 ? { riwayatBayar: { ...(update.riwayatBayar || {}), ...(existing.riwayatBayar || {}) } } : {}),
        });
      } else {
        map.set(targetId, {
          ...existing,
          ...update,
          id: targetId,
          ...(Object.keys(mergedRiwayatStatus).length > 0 ? { riwayatStatus: mergedRiwayatStatus } : {}),
          ...(Object.keys(mergedRiwayatBayar).length > 0 ? { riwayatBayar: mergedRiwayatBayar } : {}),
        });
      }
    } else {
      const newItemPaid = update.jumlahBayar !== undefined 
        ? update.jumlahBayar 
        : (update.status === 'Sudah Bayar' ? update.pbbTerutang : null);
      map.set(update.id, { 
        ...update,
        jumlahBayar: newItemPaid ?? null,
        keterangan: update.keterangan || '',
      });
      if (cleanNop) {
        nopMap.set(cleanNop, update.id);
      }
    }
  }

  return deduplicateSpptItems(Array.from(map.values()));
}

// Cross-tab broadcast channel for immediate 0ms sync between Super Admin & Kasi Pem on same device
const PBB_BROADCAST_CHANNEL_NAME = 'sikepling_pbb_sync_channel';
let pbbBroadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    pbbBroadcastChannel = new BroadcastChannel(PBB_BROADCAST_CHANNEL_NAME);
  }
} catch {
  // ignore
}

export function broadcastPbbChange(item: SpptPbbItem, year: number) {
  try {
    if (pbbBroadcastChannel) {
      pbbBroadcastChannel.postMessage({ type: 'UPDATE_ITEM', item, year, timestamp: Date.now() });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pbb-item-synced', { detail: { item, year } }));
      window.dispatchEvent(new CustomEvent('pbb-data-updated', { detail: { year } }));
    }
  } catch {
    // ignore
  }
}

// ----------------------------------------------------
// SERVER API BUFFER CLIENT (/api/pbb)
// ----------------------------------------------------

export async function fetchPbbFromApi(year: number = DEFAULT_PBB_YEAR): Promise<SpptPbbItem[]> {
  try {
    const res = await fetch(`/api/pbb?year=${year}&_t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (res.ok) {
      const json = await res.json();
      if (json && Array.isArray(json.data) && json.data.length > 0) {
        return json.data;
      }
    }
  } catch (err) {
    console.warn(`Notice fetching PBB from /api/pbb for ${year}:`, err);
  }
  return [];
}

export async function savePbbToApi(item: SpptPbbItem, year: number = DEFAULT_PBB_YEAR): Promise<boolean> {
  try {
    const res = await fetch('/api/pbb', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item, year }),
    });
    return res.ok;
  } catch (err) {
    console.warn(`Notice saving PBB to /api/pbb:`, err);
    return false;
  }
}

export async function batchSavePbbToApi(items: SpptPbbItem[], year: number = DEFAULT_PBB_YEAR): Promise<boolean> {
  try {
    if (!Array.isArray(items) || items.length === 0) return true;
    const res = await fetch('/api/pbb/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, year }),
    });
    return res.ok;
  } catch (err) {
    console.warn(`Notice batch saving PBB to /api/pbb:`, err);
    return false;
  }
}

export async function deletePbbFromApi(id: string, year: number = DEFAULT_PBB_YEAR): Promise<boolean> {
  try {
    const res = await fetch(`/api/pbb/${year}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch (err) {
    console.warn(`Notice deleting PBB from /api/pbb:`, err);
    return false;
  }
}

// ----------------------------------------------------
// COMBINED FETCH & PERSISTENCE (FIRESTORE + API BUFFER)
// ----------------------------------------------------

/**
 * Fetch SPPT data strictly online: Server API Buffer + Cloud Firestore
 */
const inFlightPbbFetchByYear = new Map<number, Promise<SpptPbbItem[]>>();

export async function fetchPbbSpptFromFirestore(year: number = DEFAULT_PBB_YEAR): Promise<SpptPbbItem[]> {
  const canonicalYear = getCanonicalPbbYear(year);
  const existingPromise = inFlightPbbFetchByYear.get(canonicalYear);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<SpptPbbItem[]> => {
    const colName = getPbbMasterCollectionName(year);

    // 1. Fetch authoritative live records from Firebase Firestore only if quota cooldown is NOT active
    if (!isFirestoreQuotaCooldownActive()) {
      try {
        console.log(`[PBB Fetch] Fetching from Firestore: ${colName}`);
        const colRef = collection(db, colName);
        let snapshot;
        try {
          snapshot = await getDocsFromServer(colRef);
        } catch (serverErr) {
          if (isQuotaExhaustedError(serverErr)) {
            markFirestoreQuotaExhausted(serverErr);
            throw serverErr;
          }
          snapshot = await getDocs(colRef);
        }
        const firestoreItems: SpptPbbItem[] = [];

        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as SpptPbbItem;
          const docId = docSnap.id || data?.id;
          if (data && docId) {
            firestoreItems.push({ ...data, id: docId });
          }
        });

        console.log(`[PBB Fetch] Firestore returned ${firestoreItems.length} items for ${colName}`);

        if (firestoreItems.length > 0) {
          firestoreItems.sort((a, b) => {
            if (a.lingkungan !== b.lingkungan) return a.lingkungan - b.lingkungan;
            return a.no - b.no;
          });
          saveLocalSpptForYear(firestoreItems, year);
          return firestoreItems;
        } else if (snapshot.size === 0 && !snapshot.metadata.fromCache) {
          console.warn(`[PBB Fetch] Firestore collection ${colName} is empty.`);
          return [];
        }
      } catch (err) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        } else {
          console.warn(`[PBB Fetch] Firestore notice for ${colName}, attempting local/server fallback:`, err);
        }
      }
    }

    // 2. Offline / Quota Fallback: IndexedDB -> Express Server Buffer (/api/pbb)
    let fallbackList: SpptPbbItem[] = [];
    try {
      const idbItems = await getPbbFromIndexedDB();
      if (idbItems && idbItems.length > 0) {
        fallbackList = smartMergeSpptItems(fallbackList, idbItems);
      }
    } catch {}

    try {
      const apiItems = await fetchPbbFromApi(year);
      if (apiItems.length > 0) {
        console.log(`[PBB Fetch] Fallback buffer returned ${apiItems.length} items`);
        fallbackList = smartMergeSpptItems(fallbackList, apiItems);
      }
    } catch (err) {
      console.warn(`[PBB Fetch] Buffer warning for ${year}:`, err);
    }

    return fallbackList;
  })();

  inFlightPbbFetchByYear.set(canonicalYear, task);
  try {
    return await task;
  } finally {
    inFlightPbbFetchByYear.delete(canonicalYear);
  }
}

/**
 * Sanitizes and normalizes an SPPT item for safe writing to Firestore.
 * Strictly guarantees `jumlahBayar` is either a valid number or null (NEVER undefined),
 * and removes any undefined fields to prevent Firestore serialization errors.
 */
export function cleanPbbItemForFirestore(item: SpptPbbItem): Record<string, any> {
  const isBermasalahFlag = Boolean(item.isBermasalah || item.status === 'Bermasalah');
  const isLunas = !isBermasalahFlag && item.status === 'Sudah Bayar';
  const terutang = typeof item.pbbTerutang === 'number'
    ? item.pbbTerutang
    : (Number(String(item.pbbTerutang || 0).replace(/[^0-9]/g, '')) || 0);

  let jBayar: number | null = null;
  if (item.jumlahBayar !== undefined && item.jumlahBayar !== null) {
    const num = Number(item.jumlahBayar);
    jBayar = isNaN(num) ? null : num;
  } else if (isLunas) {
    jBayar = terutang;
  }

  const rawStatus = isBermasalahFlag
    ? 'Bermasalah'
    : isLunas
    ? 'Sudah Bayar'
    : 'Belum Bayar';

  const rawDoc: Record<string, any> = {
    id: String(item.id),
    no: Number(item.no) || 1,
    nop: item.nop ? String(item.nop).trim() : '',
    buku: item.buku ? String(item.buku) : 'I, II, III',
    namaWp: item.namaWp ? String(item.namaWp).trim() : '',
    alamatOp: item.alamatOp ? String(item.alamatOp).trim() : '',
    pbbTerutang: terutang,
    status: rawStatus,
    lingkungan: typeof item.lingkungan === 'number' && !isNaN(item.lingkungan)
      ? item.lingkungan
      : (!isNaN(Number(item.lingkungan)) ? Number(item.lingkungan) : 0),
    jumlahBayar: jBayar, // Guaranteed to be number or null, NEVER undefined!
    keterangan: item.keterangan ? String(item.keterangan).trim() : '',
    isBermasalah: isBermasalahFlag,
    masalahNote: item.masalahNote ? String(item.masalahNote).trim() : '',
    tglBayar: item.tglBayar ? String(item.tglBayar).trim() : (isLunas ? (item.updatedAt ? item.updatedAt.split('T')[0] : new Date().toISOString().split('T')[0]) : null),
    updatedAt: item.updatedAt || new Date().toISOString(),
  };

  if (item.riwayatStatus && typeof item.riwayatStatus === 'object') {
    const cleanMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(item.riwayatStatus)) {
      if (v === 'Sudah Bayar' || v === 'Belum Bayar' || v === 'Bermasalah') {
        cleanMap[String(k)] = v;
      }
    }
    if (Object.keys(cleanMap).length > 0) {
      rawDoc.riwayatStatus = cleanMap;
    }
  }

  if (item.riwayatBayar && typeof item.riwayatBayar === 'object') {
    const cleanBayar: Record<string, Record<string, any>> = {};
    for (const [k, entry] of Object.entries(item.riwayatBayar)) {
      if (!entry || typeof entry !== 'object') continue;
      const cleanEntry: Record<string, any> = {};
      if (entry.tglBayar !== undefined) cleanEntry.tglBayar = entry.tglBayar ? String(entry.tglBayar).trim() : null;
      if (entry.jumlahBayar !== undefined) {
        const n = Number(entry.jumlahBayar);
        cleanEntry.jumlahBayar = entry.jumlahBayar === null || isNaN(n) ? null : n;
      }
      if (entry.buktiBayarUrl) cleanEntry.buktiBayarUrl = String(entry.buktiBayarUrl).trim();
      if (entry.updatedAt) cleanEntry.updatedAt = String(entry.updatedAt);
      if (entry.updatedBy) cleanEntry.updatedBy = String(entry.updatedBy).trim();
      if (Object.keys(cleanEntry).length > 0) {
        cleanBayar[String(k)] = cleanEntry;
      }
    }
    if (Object.keys(cleanBayar).length > 0) {
      rawDoc.riwayatBayar = cleanBayar;
    }
  }

  return cleanFirestoreData(rawDoc);
}

/**
 * Membangun objek item lokal terbaru dan payload dot-notation Firestore untuk pembaruan status PBB per tahun.
 * - Menjaga arsip `riwayatStatus['2026']` saat mengedit tahun >= 2027.
 * - Menyinkronkan field root `status` bila `selectedYear === currentWibYear` atau status baru/lama adalah `'Bermasalah'`.
 */
export function buildPbbAnnualStatusUpdate(
  item: SpptPbbItem,
  selectedYear: number,
  newStatus: EffectivePbbStatus,
  options?: {
    jumlahBayar?: number | null;
    tglBayar?: string | null;
    buktiBayarUrl?: string | null;
    masalahNote?: string;
    updatedBy?: string;
    extraFields?: Partial<SpptPbbItem>;
  }
): {
  updatedItem: SpptPbbItem;
  firestoreDotPatch: Record<string, any>;
} {
  const nowIso = new Date().toISOString();
  const currentWibYear = getCurrentWibYear();
  const prevEffective = getEffectivePbbStatus(item, selectedYear);
  const yearKey = String(selectedYear);

  const isEnteringBermasalah = newStatus === 'Bermasalah';
  const isResolvingBermasalah = prevEffective === 'Bermasalah' && newStatus !== 'Bermasalah';
  const shouldSyncRootStatus =
    selectedYear === currentWibYear || isEnteringBermasalah || isResolvingBermasalah;

  const nextRiwayatStatus: Record<string, string> = {
    ...(item.riwayatStatus || {}),
    [yearKey]: newStatus,
  };
  const nextRiwayatBayar: Record<string, PbbRiwayatBayarEntry> = {
    ...(item.riwayatBayar || {}),
  };

  const firestoreDotPatch: Record<string, any> = {
    [`riwayatStatus.${yearKey}`]: newStatus,
    updatedAt: nowIso,
  };

  // Kunci arsip 2026 agar tidak pernah tertimpa saat mengedit tahun >= 2027
  if (selectedYear >= 2027 && !item.riwayatStatus?.['2026']) {
    const legacy2026Status: EffectivePbbStatus =
      item.status === 'Sudah Bayar' || item.status === 'LUNAS'
        ? 'Sudah Bayar'
        : item.isBermasalah || item.status === 'Bermasalah'
        ? 'Bermasalah'
        : 'Belum Bayar';
    nextRiwayatStatus['2026'] = legacy2026Status;
    firestoreDotPatch['riwayatStatus.2026'] = legacy2026Status;

    if (legacy2026Status === 'Sudah Bayar' && !item.riwayatBayar?.['2026']) {
      const legacy2026Bayar: PbbRiwayatBayarEntry = {
        tglBayar: item.tglBayar ? String(item.tglBayar).trim() : null,
        jumlahBayar:
          item.jumlahBayar !== undefined && item.jumlahBayar !== null && !isNaN(Number(item.jumlahBayar))
            ? Number(item.jumlahBayar)
            : Number(item.pbbTerutang) || 0,
        updatedAt: item.updatedAt || nowIso,
      };
      nextRiwayatBayar['2026'] = legacy2026Bayar;
      firestoreDotPatch['riwayatBayar.2026'] = legacy2026Bayar;
    }
  }

  // Simpan riwayat pembayaran per tahun tanpa nilai undefined
  const yearPayEntry: PbbRiwayatBayarEntry = {
    updatedAt: nowIso,
  };
  if (options?.updatedBy) {
    yearPayEntry.updatedBy = String(options.updatedBy).trim();
  }
  if (newStatus === 'Sudah Bayar') {
    const fallbackNominal = Number(options?.extraFields?.pbbTerutang ?? item.pbbTerutang) || 0;
    const resolvedJumlah =
      options?.jumlahBayar !== undefined && options?.jumlahBayar !== null && !isNaN(Number(options.jumlahBayar))
        ? Number(options.jumlahBayar)
        : fallbackNominal;
    const resolvedTgl =
      options?.tglBayar && String(options.tglBayar).trim()
        ? String(options.tglBayar).trim()
        : nowIso.split('T')[0];
    yearPayEntry.jumlahBayar = resolvedJumlah;
    yearPayEntry.tglBayar = resolvedTgl;
    if (options?.buktiBayarUrl && String(options.buktiBayarUrl).trim()) {
      yearPayEntry.buktiBayarUrl = String(options.buktiBayarUrl).trim();
    }
  } else {
    yearPayEntry.jumlahBayar = null;
    yearPayEntry.tglBayar = null;
  }
  nextRiwayatBayar[yearKey] = yearPayEntry;
  firestoreDotPatch[`riwayatBayar.${yearKey}`] = yearPayEntry;

  // Sinkronkan field root bila perlu
  let nextRootStatus = item.status;
  let nextIsBermasalah = Boolean(item.isBermasalah || item.status === 'Bermasalah');
  let nextMasalahNote = item.masalahNote || '';

  if (shouldSyncRootStatus) {
    nextRootStatus = newStatus;
    firestoreDotPatch.status = newStatus;
  }
  if (isEnteringBermasalah) {
    nextIsBermasalah = true;
    firestoreDotPatch.isBermasalah = true;
    if (options?.masalahNote !== undefined) {
      nextMasalahNote = String(options.masalahNote || '').trim();
      firestoreDotPatch.masalahNote = nextMasalahNote;
    }
  } else if (isResolvingBermasalah) {
    nextIsBermasalah = false;
    nextMasalahNote = '';
    firestoreDotPatch.isBermasalah = false;
    firestoreDotPatch.masalahNote = '';
  }

  let nextRootJumlahBayar = item.jumlahBayar ?? null;
  let nextRootTglBayar = item.tglBayar ?? null;
  if (selectedYear === currentWibYear) {
    nextRootJumlahBayar = yearPayEntry.jumlahBayar ?? null;
    nextRootTglBayar = yearPayEntry.tglBayar ?? null;
    firestoreDotPatch.jumlahBayar = nextRootJumlahBayar;
    firestoreDotPatch.tglBayar = nextRootTglBayar;
  }

  // Sertakan field profil non-status bila ikut diedit
  if (options?.extraFields) {
    const allowedExtraKeys: Array<keyof SpptPbbItem> = [
      'nop',
      'namaWp',
      'alamatOp',
      'buku',
      'pbbTerutang',
      'lingkungan',
      'keterangan',
    ];
    for (const k of allowedExtraKeys) {
      const val = options.extraFields[k];
      if (val !== undefined) {
        firestoreDotPatch[k] = val;
      }
    }
  }

  const updatedItem: SpptPbbItem = {
    ...item,
    ...(options?.extraFields || {}),
    status: nextRootStatus,
    isBermasalah: nextIsBermasalah,
    masalahNote: nextMasalahNote,
    jumlahBayar: nextRootJumlahBayar,
    tglBayar: nextRootTglBayar,
    riwayatStatus: nextRiwayatStatus,
    riwayatBayar: nextRiwayatBayar,
    updatedAt: nowIso,
  };

  return { updatedItem, firestoreDotPatch: cleanFirestoreData(firestoreDotPatch) };
}

/**
 * Perbarui status PBB per tahun menggunakan Firestore `updateDoc` dot-notation
 * agar arsip tahun sebelumnya (mis. 2026) tidak pernah tertimpa.
 */
export async function updatePbbStatusForYearInFirestore(
  item: SpptPbbItem,
  selectedYear: number,
  newStatus: EffectivePbbStatus,
  options?: {
    jumlahBayar?: number | null;
    tglBayar?: string | null;
    buktiBayarUrl?: string | null;
    masalahNote?: string;
    updatedBy?: string;
    extraFields?: Partial<SpptPbbItem>;
  }
): Promise<SpptPbbItem> {
  const { updatedItem, firestoreDotPatch } = buildPbbAnnualStatusUpdate(
    item,
    selectedYear,
    newStatus,
    options
  );
  const colName = getPbbMasterCollectionName(selectedYear);

  if (!isFirestoreQuotaCooldownActive()) {
    const docRef = doc(db, colName, String(item.id));
    try {
      await updateDoc(docRef, firestoreDotPatch);
    } catch (err: any) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
        throw err;
      }
      // Fallback hanya bila dokumen belum ada sama sekali di Firestore
      if (err?.code === 'not-found') {
        const fullSafe = cleanPbbItemForFirestore(updatedItem);
        await setDoc(docRef, fullSafe, { merge: true });
      } else {
        throw err;
      }
    }
  }

  saveSinglePbbToIndexedDB(updatedItem).catch(() => {});
  broadcastPbbChange(updatedItem, selectedYear);
  savePbbToApi(updatedItem, selectedYear).catch(() => {});

  return updatedItem;
}

/**
 * Save single SPPT item to Firebase Firestore AND Server Buffer AND broadcast
 */
export async function savePbbSpptToFirestore(item: SpptPbbItem, year: number = DEFAULT_PBB_YEAR): Promise<boolean> {
  const safePayload = cleanPbbItemForFirestore(item) as unknown as SpptPbbItem;

  // 1. Write strictly to Cloud Firestore FIRST — throws real [err.code] err.message on failure
  const colName = getPbbMasterCollectionName(year);
  const res = await resilientSetDoc(colName, String(safePayload.id), safePayload as unknown as Record<string, any>, { merge: true });

  // 2. Sync IndexedDB, broadcast, and optional server mirror only after Firestore succeeds
  saveSinglePbbToIndexedDB(safePayload).catch(() => {});
  broadcastPbbChange(safePayload, year);
  savePbbToApi(safePayload, year).catch(() => {});

  return Boolean(res.synced);
}

/**
 * Batch save SPPT items to Firebase Firestore & Server Buffer
 */
export async function batchSavePbbSpptToFirestore(items: SpptPbbItem[], year: number = DEFAULT_PBB_YEAR): Promise<number> {
  if (!Array.isArray(items) || items.length === 0) return 0;

  // 0. Pre-clean all items to guarantee clean fields (no undefined)
  const sanitizedItems = items.map((item) => cleanPbbItemForFirestore(item) as unknown as SpptPbbItem);

  // 1. Save to Server Buffer
  await batchSavePbbToApi(sanitizedItems, year).catch(() => {});

  // 2. Save to Firestore in chunks of 400
  try {
    const colName = getPbbMasterCollectionName(year);
    let savedCount = 0;

    for (let i = 0; i < sanitizedItems.length; i += 400) {
      const chunk = sanitizedItems.slice(i, i + 400);
      const batch = writeBatch(db);

      for (const item of chunk) {
        if (!item || !item.id) continue;
        const docRef = doc(db, colName, String(item.id));
        const safeDoc = cleanPbbItemForFirestore(item);
        batch.set(docRef, safeDoc, { merge: true });
        savedCount++;
      }

      await batch.commit();
    }
    return savedCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${PBB_COLLECTION_PREFIX}${year}`);
    return 0;
  }
}

/**
 * Delete SPPT item from Firebase Firestore & Server Buffer
 */
export async function deletePbbSpptFromFirestore(id: string, year: number = DEFAULT_PBB_YEAR): Promise<boolean> {
  // 1. Delete from Cloud Firestore FIRST — throws real [err.code] err.message on failure
  const colName = getPbbMasterCollectionName(year);
  const res = await resilientDeleteDoc(colName, id);

  // 2. Remove from IndexedDB and optional server buffer only after Firestore succeeds
  deleteSinglePbbFromIndexedDB(id).catch(() => {});
  deletePbbFromApi(id, year).catch(() => {});

  return Boolean(res.synced);
}

/**
 * Real-time listener for SPPT from Firebase Firestore + Server Polling + Cross-tab Broadcast
 */
export function subscribePbbSpptFromFirestore(
  year: number = DEFAULT_PBB_YEAR,
  onData: (items: SpptPbbItem[]) => void
): Unsubscribe {
  const colName = getPbbMasterCollectionName(year);
  const colRef = collection(db, colName);
  let isActive = true;
  let hasLiveFirestore = false;

  let activeList: SpptPbbItem[] = getLocalSpptForYear(year);
  if (activeList.length > 0) {
    onData(activeList);
  }

  // Hydrate immediately from IndexedDB for zero-lag mobile restoration ONLY before live Firestore responds
  getPbbFromIndexedDB().then((idb) => {
    if (!isActive || hasLiveFirestore) return;
    if (idb && idb.length > 0 && idb.length > activeList.length) {
      activeList = smartMergeSpptItems(activeList, idb);
      onData(activeList);
    }
  }).catch(() => {});

  // 1. Firestore Real-time listener (Authoritative) - ONLY attach when quota is not in cooldown
  let firestoreUnsub: (() => void) | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  if (!isFirestoreQuotaCooldownActive()) {
    firestoreUnsub = onSnapshot(
      colRef,
      (snapshot) => {
        if (!isActive) return;
        const firestoreItems: SpptPbbItem[] = [];
        const isFromCache = snapshot.metadata.fromCache;

        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as SpptPbbItem;
          const docId = docSnap.id || data?.id;
          if (data && docId) {
            firestoreItems.push({ ...data, id: docId });
          }
        });

        if (!isFromCache && firestoreItems.length > 0) {
          hasLiveFirestore = true;
          firestoreItems.sort((a, b) => {
            if (a.lingkungan !== b.lingkungan) return a.lingkungan - b.lingkungan;
            return a.no - b.no;
          });
          activeList = firestoreItems;
          saveLocalSpptForYear(activeList, year);
          onData(activeList);
        } else if (firestoreItems.length > 0 && !hasLiveFirestore) {
          activeList = smartMergeSpptItems(activeList, firestoreItems);
          savePbbToIndexedDB(activeList).catch(() => {});
          onData(activeList);
        } else if (snapshot.empty && !isFromCache) {
          hasLiveFirestore = true;
          activeList = [];
          onData([]);
        }
      },
      (err: any) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
          if (firestoreUnsub) {
            try { firestoreUnsub(); } catch {}
          }
          if (fallbackTimer) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          return;
        }
        console.warn(`[PBB Subscribe] Listener error for ${colName}:`, err?.message || err);
      }
    );

    // Delayed fallback ONLY if onSnapshot hasn't returned live data within 5s and no quota issue
    fallbackTimer = setTimeout(() => {
      if (!isActive || hasLiveFirestore || isFirestoreQuotaCooldownActive()) return;
      fetchPbbSpptFromFirestore(year).then((items) => {
        if (isActive && !hasLiveFirestore && items.length > 0) {
          hasLiveFirestore = true;
          activeList = items;
          onData(items);
        }
      }).catch(() => {});
    }, 5000);
  }

  // 2. Cross-tab BroadcastChannel listener (instant 0ms update between Super Admin and Kasi Pem)
  const canonicalYear = getCanonicalPbbYear(year);
  const handleBroadcast = (msg: any) => {
    if (isActive && getCanonicalPbbYear(msg?.data?.year ?? canonicalYear) === canonicalYear && msg?.data?.item) {
      activeList = smartMergeSpptItems(activeList, [msg.data.item]);
      onData(activeList);
    }
  };
  if (pbbBroadcastChannel) {
    pbbBroadcastChannel.addEventListener('message', handleBroadcast);
  }

  // 3. Custom DOM event in same tab / window
  const handleCustomEvent = (e: any) => {
    const detail = e.detail;
    if (isActive && getCanonicalPbbYear(detail?.year ?? canonicalYear) === canonicalYear && detail?.item) {
      activeList = smartMergeSpptItems(activeList, [detail.item]);
      onData(activeList);
    }
  };
  window.addEventListener('pbb-item-synced', handleCustomEvent);

  // 4. Periodic API-only fallback polling only when live Firestore is unavailable
  const pollInterval = setInterval(async () => {
    if (!isActive || hasLiveFirestore || isFirestoreQuotaCooldownActive() || (typeof document !== 'undefined' && document.hidden)) return;
    try {
      const apiItems = await fetchPbbFromApi(year);
      if (apiItems && apiItems.length > 0 && apiItems.length !== activeList.length) {
        activeList = smartMergeSpptItems(activeList, apiItems);
        onData(activeList);
      }
    } catch {
      // ignore
    }
  }, 600000);

  return () => {
    isActive = false;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    if (firestoreUnsub) firestoreUnsub();
    clearInterval(pollInterval);
    if (pbbBroadcastChannel) {
      pbbBroadcastChannel.removeEventListener('message', handleBroadcast);
    }
    window.removeEventListener('pbb-item-synced', handleCustomEvent);
  };
}

/**
 * Hapus seluruh data PBB SPPT dari Firestore, LocalStorage, dan Server Buffer
 */
export async function wipeAllPbbSpptEverywhere(years: number[] = [2025, 2026, 2027]): Promise<{ success: boolean; message: string }> {
  try {
    // 1. Clear in-memory cache & IndexedDB
    years.forEach((yr) => {
      memoryPbbSpptCache.delete(yr);
      memoryPbbOverviewCache.delete(yr);
    });
    await savePbbToIndexedDB([]).catch(() => {});

    // 2. Clear Server API buffer
    try {
      await fetch('/api/pbb/clear-all', { method: 'POST' });
    } catch (e) {
      console.warn('Server clear PBB notice:', e);
    }

    // 3. Clear Firestore Collections in 400-doc chunks
    if (!isFirestoreQuotaCooldownActive()) {
      const collectionsToClean = ['pbb_sppt', ...years.map((y) => `${PBB_COLLECTION_PREFIX}${y}`)];
      for (const colName of collectionsToClean) {
        if (isFirestoreQuotaCooldownActive()) break;
        try {
          const colRef = collection(db, colName);
          const snap = await getDocs(colRef);
          if (!snap.empty) {
            const docs = snap.docs;
            for (let i = 0; i < docs.length; i += 400) {
              const batch = writeBatch(db);
              const chunk = docs.slice(i, i + 400);
              chunk.forEach((d) => batch.delete(d.ref));
              await batch.commit();
            }
          }
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted(err);
            break;
          }
          handleFirestoreError(err, OperationType.DELETE, colName);
        }
      }
    }

    // 4. Dispatch broadcast
    if (pbbBroadcastChannel) {
      pbbBroadcastChannel.postMessage({ type: 'PBB_WIPED_ALL' });
    }
    window.dispatchEvent(new CustomEvent('pbb-wiped-all'));

    return { success: true, message: 'Seluruh data SPPT PBB berhasil dihapus dari Firebase Firestore, server, dan memori aplikasi.' };
  } catch (err: any) {
    console.error('Error in wipeAllPbbSpptEverywhere:', err);
    return { success: false, message: err?.message || 'Gagal menghapus data PBB' };
  }
}

/**
 * Reset seluruh status WP menjadi 'Belum Bayar' di Firestore, server, dan memori
 */
export async function resetAllPbbStatusEverywhere(year: number = DEFAULT_PBB_YEAR): Promise<{ success: boolean; message: string; count: number }> {
  try {
    const nowIso = new Date().toISOString();
    let totalUpdated = 0;

    // 1. Reset on Server Buffer
    try {
      await fetch('/api/pbb/reset', { method: 'POST' });
    } catch (e) {
      console.warn('Server reset PBB notice:', e);
    }

    // 2. Reset on Firestore in batches
    if (!isFirestoreQuotaCooldownActive()) {
      try {
        const colName = `${PBB_COLLECTION_PREFIX}${year}`;
        const colRef = collection(db, colName);
        const snap = await getDocs(colRef);

        const docsToReset: { id: string; ref: any }[] = [];
        snap.forEach((d) => {
          const data = d.data() as SpptPbbItem;
          if (data.status !== 'Belum Bayar' || (data.jumlahBayar !== null && data.jumlahBayar !== undefined)) {
            docsToReset.push({ id: d.id, ref: d.ref });
          }
        });

        for (let i = 0; i < docsToReset.length; i += 400) {
          const chunk = docsToReset.slice(i, i + 400);
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.update(item.ref, {
              status: 'Belum Bayar',
              jumlahBayar: null,
              updatedAt: nowIso,
            });
          }
          await batch.commit();
          totalUpdated += chunk.length;
        }
      } catch (err) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        } else {
          throw err;
        }
      }
    }

    // 3. Clear/Update IndexedDB & in-memory cache
    const idbItems = await getPbbFromIndexedDB().catch(() => null);
    if (Array.isArray(idbItems) && idbItems.length > 0) {
      const updatedIdb = idbItems.map((x) => ({
        ...x,
        status: 'Belum Bayar' as const,
        jumlahBayar: null,
        updatedAt: nowIso,
      }));
      saveLocalSpptForYear(updatedIdb, year);
      if (totalUpdated === 0) totalUpdated = updatedIdb.length;
    } else {
      memoryPbbSpptCache.delete(year);
      memoryPbbOverviewCache.delete(year);
    }

    // 4. Dispatch broadcast
    if (pbbBroadcastChannel) {
      pbbBroadcastChannel.postMessage({ type: 'PBB_RESET_ALL_STATUS', year });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pbb-data-updated', { detail: { year, resetStatus: true } }));
    }

    return {
      success: true,
      message: `Berhasil mereset seluruh status Wajib Pajak (${totalUpdated} WP) menjadi "Belum Bayar" di Cloud Firestore & Server.`,
      count: totalUpdated,
    };
  } catch (err: any) {
    console.error('Error in resetAllPbbStatusEverywhere:', err);
    return {
      success: false,
      message: err?.message || 'Gagal mereset status PBB',
      count: 0,
    };
  }
}
