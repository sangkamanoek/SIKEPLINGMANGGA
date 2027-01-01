import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import { ROMAN_NUMERALS } from '../data/keplingList';

export const IZIN_KEPLING_COLLECTION = 'izin_kepling';

export interface IzinKeplingAktif {
  id: string;
  lingkungan: string;
  nomorLingkungan: number;
  namaKepling: string;
  jenisIzin: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  penggantiSementara: string;
  alasan: string;
  status: string;
}

const ROMAN_TO_NUMBER: Record<string, number> = ROMAN_NUMERALS.reduce(
  (acc, roman, index) => {
    acc[roman.toUpperCase()] = index + 1;
    return acc;
  },
  {} as Record<string, number>
);

/**
 * Normalisasi representasi lingkungan (angka 1..24, Romawi I..XXIV,
 * "Lingkungan XIV", "Lk. 14", "kepling_14", dll.) menjadi angka 1..24.
 */
export const normalizeLingkunganNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const n = Math.floor(value);
    return n >= 1 && n <= 24 ? n : null;
  }

  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;

  const upper = raw.toUpperCase();

  // Cek kecocokan langsung angka Romawi I-XXIV
  if (ROMAN_TO_NUMBER[upper]) {
    return ROMAN_TO_NUMBER[upper];
  }

  // Hapus prefiks umum seperti "KEPALA LINGKUNGAN", "LINGKUNGAN", "LK.", "KEPLING_"
  const stripped = upper
    .replace(/KEPALA\s+LINGKUNGAN/g, '')
    .replace(/LINGKUNGAN/g, '')
    .replace(/KEPLING/g, '')
    .replace(/\bLK\.?\b/g, '')
    .replace(/\bNO\.?\b/g, '')
    .replace(/[_\-:/.]/g, ' ')
    .trim();

  if (ROMAN_TO_NUMBER[stripped]) {
    return ROMAN_TO_NUMBER[stripped];
  }

  // Cek token per kata (prioritaskan kecocokan Romawi murni atau angka 1..24)
  const tokens = stripped.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    if (ROMAN_TO_NUMBER[token]) {
      return ROMAN_TO_NUMBER[token];
    }
    if (/^\d{1,2}$/.test(token)) {
      const parsed = Number(token);
      if (parsed >= 1 && parsed <= 24) return parsed;
    }
  }

  // Fallback ekstraksi digit pertama (mis. "LK04" -> 4)
  const digitMatch = raw.match(/\d{1,2}/);
  if (digitMatch) {
    const parsed = Number(digitMatch[0]);
    if (parsed >= 1 && parsed <= 24) return parsed;
  }

  return null;
};

/**
 * Normalisasi tanggal ke format YYYY-MM-DD agar aman dibandingkan secara leksikografis.
 */
export const normalizeIsoDate = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const dmyMatch = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    return '';
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      const dt = (value as { toDate: () => Date }).toDate();
      if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    } catch {
      return '';
    }
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return '';
};

/**
 * Menentukan label badge singkat (Izin / Cuti / Sakit) berdasarkan jenisIzin.
 */
export const getIzinBadgeLabel = (jenisIzin?: string): 'Izin' | 'Cuti' | 'Sakit' => {
  const normalized = String(jenisIzin || '').trim().toLowerCase();
  if (normalized.includes('sakit')) return 'Sakit';
  if (normalized.includes('cuti')) return 'Cuti';
  return 'Izin';
};

// Cache ringan di memori sesi agar tidak membebani kuota read Firestore saat berpindah tab
let cachedApprovedIzin: IzinKeplingAktif[] | null = null;
let lastFetchedAt = 0;
let inFlightRequest: Promise<IzinKeplingAktif[]> | null = null;
const CACHE_TTL_MS = 2 * 60 * 1000;

export const getCachedApprovedIzinKepling = (): IzinKeplingAktif[] => {
  return cachedApprovedIzin ? [...cachedApprovedIzin] : [];
};

export const invalidateApprovedIzinCache = (): void => {
  cachedApprovedIzin = null;
  lastFetchedAt = 0;
};

/**
 * Mengambil sekali daftar izin_kepling berstatus "Disetujui" dengan getDocs (tanpa onSnapshot).
 */
export const fetchApprovedIzinKepling = async (
  forceRefresh = false
): Promise<IzinKeplingAktif[]> => {
  const now = Date.now();
  if (!forceRefresh && cachedApprovedIzin !== null && now - lastFetchedAt < CACHE_TTL_MS) {
    return [...cachedApprovedIzin];
  }

  if (inFlightRequest) {
    return inFlightRequest;
  }

  if (!db || isFirestoreQuotaCooldownActive()) {
    return cachedApprovedIzin ? [...cachedApprovedIzin] : [];
  }

  const runFetch = async (): Promise<IzinKeplingAktif[]> => {
    try {
      const q = query(
        collection(db, IZIN_KEPLING_COLLECTION),
        where('status', '==', 'Disetujui')
      );
      const snap = await getDocs(q);
      const list: IzinKeplingAktif[] = [];

      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        if (!d) return;

        const nomorLingkungan =
          normalizeLingkunganNumber(d.lingkungan) ??
          normalizeLingkunganNumber(d.nomorLingkungan) ??
          normalizeLingkunganNumber(d.keplingId) ??
          normalizeLingkunganNumber(d.jabatan);

        const tanggalMulai = normalizeIsoDate(d.tanggalMulai);
        const tanggalSelesai = normalizeIsoDate(d.tanggalSelesai) || tanggalMulai;

        if (!nomorLingkungan || !tanggalMulai) return;

        list.push({
          id: docSnap.id,
          lingkungan: String(d.lingkungan ?? `Lingkungan ${ROMAN_NUMERALS[nomorLingkungan - 1] || nomorLingkungan}`).trim(),
          nomorLingkungan,
          namaKepling: String(d.namaKepling ?? d.nama ?? '').trim(),
          jenisIzin: String(d.jenisIzin ?? 'Izin').trim() || 'Izin',
          tanggalMulai,
          tanggalSelesai,
          penggantiSementara: String(d.penggantiSementara ?? '').trim(),
          alasan: String(d.alasan ?? d.keterangan ?? '').trim(),
          status: String(d.status ?? 'Disetujui').trim(),
        });
      });

      cachedApprovedIzin = list;
      lastFetchedAt = Date.now();
      return [...list];
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      } else {
        console.warn('[izinKeplingHelper] Gagal memuat izin_kepling Disetujui:', err);
      }
      return cachedApprovedIzin ? [...cachedApprovedIzin] : [];
    } finally {
      inFlightRequest = null;
    }
  };

  inFlightRequest = runFetch();
  return inFlightRequest;
};

/**
 * Helper bersama: memeriksa apakah Kepling pada lingkungan tertentu sedang menjalani
 * izin/cuti/sakit berstatus Disetujui pada tanggalCek (YYYY-MM-DD).
 *
 * Cocok jika nomor lingkungan sama (normalisasi angka & Romawi I-XXIV)
 * DAN tanggalMulai <= tanggalCek <= tanggalSelesai.
 */
export const getIzinAktifPadaTanggal = (
  izinList: IzinKeplingAktif[],
  lingkungan: string | number,
  tanggalCek: string
): IzinKeplingAktif | null => {
  if (!Array.isArray(izinList) || izinList.length === 0) return null;

  const targetLingkungan = normalizeLingkunganNumber(lingkungan);
  const targetDate = normalizeIsoDate(tanggalCek);
  if (!targetLingkungan || !targetDate) return null;

  for (const item of izinList) {
    if (!item) continue;
    const itemLingkungan =
      item.nomorLingkungan || normalizeLingkunganNumber(item.lingkungan);
    if (itemLingkungan !== targetLingkungan) continue;

    const mulai = item.tanggalMulai || '';
    const selesai = item.tanggalSelesai || mulai;
    if (mulai && selesai && mulai <= targetDate && targetDate <= selesai) {
      return item;
    }
  }

  return null;
};
