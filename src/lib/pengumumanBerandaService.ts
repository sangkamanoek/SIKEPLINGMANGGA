import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { db, isFirestoreQuotaCooldownActive, isQuotaExhaustedError, markFirestoreQuotaExhausted } from './firebase';
import { deletePublicCache, getPublicCache, setPublicCache } from './publicCache';

export type PengumumanLabelType = 'INFO PENTING' | 'JADWAL' | 'PENGUMUMAN';
export type PengumumanModeTampil = 'diam' | 'berjalan';
export type PengumumanWarnaTema = 'emerald' | 'amber' | 'blue';

export interface PengumumanBerandaData {
  aktif: boolean;
  label: PengumumanLabelType;
  pesan: string;
  modeTampil: PengumumanModeTampil;
  tanggalMulai: string;
  tanggalBerakhir: string;
  fotoPoster: string;
  tautanTeks: string;
  tautanUrl: string;
  warnaTema: PengumumanWarnaTema;
  updatedAt: string;
}

export const PENGUMUMAN_LABEL_OPTIONS: PengumumanLabelType[] = [
  'INFO PENTING',
  'JADWAL',
  'PENGUMUMAN',
];

export const PENGUMUMAN_CACHE_KEY = 'public_pengumuman_beranda_v1';
export const PENGUMUMAN_UPDATED_EVENT = 'pengumuman-beranda-updated';

const COLLECTION_NAME = 'pengaturan';
const DOC_ID = 'pengumuman_beranda';
const MAX_POSTER_DIMENSION = 900;
const MAX_POSTER_BYTES = 90 * 1024; // < 90 KB

export const DEFAULT_PENGUMUMAN_FORM: Omit<PengumumanBerandaData, 'updatedAt'> = {
  aktif: true,
  label: 'INFO PENTING',
  pesan: '',
  modeTampil: 'diam',
  tanggalMulai: '',
  tanggalBerakhir: '',
  fotoPoster: '',
  tautanTeks: '',
  tautanUrl: '',
  warnaTema: 'emerald',
};

export function getTodayWibYmd(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    return wib.toISOString().slice(0, 10);
  }
}

export function formatTanggalIndoSingkat(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const bulan = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const monthName = bulan[(m || 1) - 1] || '';
  return `${d} ${monthName} ${y}`;
}

export function sanitizeTautanUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return '';
}

function normalizeLabel(raw: unknown): PengumumanLabelType {
  if (raw === 'JADWAL' || raw === 'PENGUMUMAN' || raw === 'INFO PENTING') {
    return raw;
  }
  return 'INFO PENTING';
}

function normalizeModeTampil(raw: unknown): PengumumanModeTampil {
  return raw === 'berjalan' ? 'berjalan' : 'diam';
}

function normalizeWarnaTema(raw: unknown): PengumumanWarnaTema {
  if (raw === 'amber' || raw === 'blue' || raw === 'emerald') {
    return raw;
  }
  return 'emerald';
}

function normalizeDateYmd(raw: unknown): string {
  const val = String(raw ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : '';
}

export function sanitizePengumumanData(
  raw: Partial<PengumumanBerandaData> | Record<string, unknown> | null | undefined,
  updatedAtOverride?: string
): PengumumanBerandaData {
  const src = (raw || {}) as Record<string, unknown>;
  return {
    aktif: Boolean(src.aktif),
    label: normalizeLabel(src.label),
    pesan: String(src.pesan ?? '').trim(),
    modeTampil: normalizeModeTampil(src.modeTampil),
    tanggalMulai: normalizeDateYmd(src.tanggalMulai),
    tanggalBerakhir: normalizeDateYmd(src.tanggalBerakhir),
    fotoPoster: typeof src.fotoPoster === 'string' ? src.fotoPoster.trim() : '',
    tautanTeks: String(src.tautanTeks ?? '').trim(),
    tautanUrl: sanitizeTautanUrl(typeof src.tautanUrl === 'string' ? src.tautanUrl : ''),
    warnaTema: normalizeWarnaTema(src.warnaTema),
    updatedAt:
      updatedAtOverride ??
      (typeof src.updatedAt === 'string' && src.updatedAt.trim()
        ? src.updatedAt.trim()
        : new Date().toISOString()),
  };
}

export function isPengumumanVisibleNow(
  data: PengumumanBerandaData | null | undefined,
  todayWib?: string
): boolean {
  if (!data) return false;
  if (data.aktif !== true) return false;
  if (!data.pesan || !data.pesan.trim()) return false;

  const today = todayWib || getTodayWibYmd();
  if (data.tanggalMulai && /^\d{4}-\d{2}-\d{2}$/.test(data.tanggalMulai)) {
    if (today < data.tanggalMulai) return false;
  }
  if (data.tanggalBerakhir && /^\d{4}-\d{2}-\d{2}$/.test(data.tanggalBerakhir)) {
    if (today > data.tanggalBerakhir) return false;
  }
  return true;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl) return 0;
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.ceil((base64.length * 3) / 4);
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Mengompres 1 foto/poster menggunakan Canvas (maks 900px, WebP kualitas 0.75, target < 90 KB).
 * Menurunkan kualitas/dimensi secara bertahap bila ukuran masih >= 90 KB.
 */
export async function compressPosterToWebp(
  file: File
): Promise<{ dataUrl: string; sizeKb: number }> {
  const img = await loadImageElement(file);
  const origW = img.naturalWidth || img.width || 1;
  const origH = img.naturalHeight || img.height || 1;

  const dimensionSteps = [MAX_POSTER_DIMENSION, 760, 640, 520, 420];
  const qualitySteps = [0.75, 0.65, 0.55, 0.45, 0.36];

  let bestDataUrl = '';
  let bestBytes = Infinity;

  for (const maxDim of dimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung kompresi Canvas.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of qualitySteps) {
      let encoded = canvas.toDataURL('image/webp', q);
      // Fallback ke JPEG jika browser lama tidak mendukung encoding WebP (mengembalikan image/png)
      if (!encoded.startsWith('data:image/webp')) {
        encoded = canvas.toDataURL('image/jpeg', Math.min(q, 0.72));
      }
      const bytes = estimateDataUrlBytes(encoded);
      if (bytes < bestBytes) {
        bestBytes = bytes;
        bestDataUrl = encoded;
      }
      if (bytes < MAX_POSTER_BYTES) {
        return {
          dataUrl: encoded,
          sizeKb: Math.max(1, Math.round(bytes / 1024)),
        };
      }
    }
  }

  return {
    dataUrl: bestDataUrl,
    sizeKb: Math.max(1, Math.round(bestBytes / 1024)),
  };
}

function broadcastPengumumanUpdate(data: PengumumanBerandaData | null) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(PENGUMUMAN_UPDATED_EVENT, { detail: data })
    );
  } catch {}
}

export async function getCachedPengumumanBeranda(): Promise<PengumumanBerandaData | null> {
  try {
    const cached = await getPublicCache<PengumumanBerandaData | null>(
      PENGUMUMAN_CACHE_KEY
    );
    if (!cached || typeof cached !== 'object') return null;
    return sanitizePengumumanData(cached);
  } catch {
    return null;
  }
}

export async function fetchPengumumanBeranda(): Promise<PengumumanBerandaData | null> {
  if (isFirestoreQuotaCooldownActive()) {
    return getCachedPengumumanBeranda();
  }
  try {
    const ref = doc(db, COLLECTION_NAME, DOC_ID);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await deletePublicCache(PENGUMUMAN_CACHE_KEY).catch(() => {});
      return null;
    }
    const clean = sanitizePengumumanData(snap.data());
    await setPublicCache(PENGUMUMAN_CACHE_KEY, clean, { scope: 'public' }).catch(() => {});
    return clean;
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    return getCachedPengumumanBeranda();
  }
}

export async function savePengumumanBeranda(
  input: Omit<PengumumanBerandaData, 'updatedAt'>
): Promise<{
  success: boolean;
  data?: PengumumanBerandaData;
  error?: { code?: string; message: string };
}> {
  try {
    const payload = sanitizePengumumanData(input, new Date().toISOString());
    const ref = doc(db, COLLECTION_NAME, DOC_ID);
    await setDoc(ref, payload);
    await setPublicCache(PENGUMUMAN_CACHE_KEY, payload, { scope: 'public' }).catch(() => {});
    broadcastPengumumanUpdate(payload);
    return { success: true, data: payload };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    return {
      success: false,
      error: {
        code: err?.code ? String(err.code) : 'firestore-write-error',
        message: err?.message ? String(err.message) : 'Gagal menyimpan pengumuman ke Firestore.',
      },
    };
  }
}

export async function deletePengumumanBeranda(): Promise<{
  success: boolean;
  error?: { code?: string; message: string };
}> {
  try {
    const ref = doc(db, COLLECTION_NAME, DOC_ID);
    await deleteDoc(ref);
    await deletePublicCache(PENGUMUMAN_CACHE_KEY).catch(() => {});
    broadcastPengumumanUpdate(null);
    return { success: true };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    return {
      success: false,
      error: {
        code: err?.code ? String(err.code) : 'firestore-delete-error',
        message: err?.message ? String(err.message) : 'Gagal menghapus pengumuman dari Firestore.',
      },
    };
  }
}
