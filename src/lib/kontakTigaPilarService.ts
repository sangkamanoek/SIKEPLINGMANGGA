import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import {
  getCachedPublicDataSync,
  getPublicCache,
  setPublicCache,
} from './publicCache';

export type KontakPilarKey = 'waCenter' | 'babinsa' | 'bhabinkamtibmas';

export interface KontakPilarItem {
  label: string;
  subjudul: string;
  nomorWa: string;
}

export interface KontakTigaPilarData {
  waCenter: KontakPilarItem;
  babinsa: KontakPilarItem;
  bhabinkamtibmas: KontakPilarItem;
  updatedAt: string;
  updatedBy: string;
}

export interface KontakTigaPilarInput {
  waCenter: KontakPilarItem;
  babinsa: KontakPilarItem;
  bhabinkamtibmas: KontakPilarItem;
}

const COLLECTION_NAME = 'pengaturan';
const DOC_ID = 'kontak_tiga_pilar';

export const KONTAK_TIGA_PILAR_CACHE_KEY = 'public_kontak_tiga_pilar_v1';
export const KONTAK_TIGA_PILAR_UPDATED_EVENT = 'kontak-tiga-pilar-updated';

export const DEFAULT_KONTAK_TIGA_PILAR: KontakTigaPilarData = {
  waCenter: {
    label: 'WA Center Kelurahan',
    subjudul: 'Layanan & Informasi',
    nomorWa: '6281266475020',
  },
  babinsa: {
    label: 'Babinsa',
    subjudul: 'Kewilayahan & Keamanan',
    nomorWa: '6281381109008',
  },
  bhabinkamtibmas: {
    label: 'Bhabinkamtibmas',
    subjudul: 'Kamtibmas & Darurat',
    nomorWa: '6281370595203',
  },
  updatedAt: '',
  updatedBy: '',
};

/**
 * Normalisasi nomor WhatsApp:
 * - Menghapus spasi, tanda strip, tanda +, dan karakter non-angka
 * - Mengubah awalan 08 -> 628 (atau awalan 0 -> 62, awalan 8 -> 628)
 */
export function normalizeWaNumber(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('08')) return `62${digits.slice(1)}`;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

/**
 * Format nomor WA agar mudah dibaca warga:
 * 6281266475020 -> 0812-6647-5020
 */
export function formatReadableWaNumber(nomorWa: string): string {
  const normalized = normalizeWaNumber(nomorWa);
  if (!normalized) return '-';
  const local = normalized.startsWith('62') ? `0${normalized.slice(2)}` : normalized;
  if (local.length >= 11 && local.length <= 13) {
    return `${local.slice(0, 4)}-${local.slice(4, 8)}-${local.slice(8)}`;
  }
  if (local.length === 10) {
    return `${local.slice(0, 4)}-${local.slice(4, 7)}-${local.slice(7)}`;
  }
  return local.replace(/(\d{4})(?=\d)/g, '$1-');
}

export function buildKontakWaHref(key: KontakPilarKey, item: KontakPilarItem): string {
  const normalized = normalizeWaNumber(item.nomorWa);
  if (!normalized) return '#';
  const greetingMap: Record<KontakPilarKey, string> = {
    waCenter:
      'Halo WA Center Kelurahan Mangga, saya warga ingin menanyakan informasi layanan.',
    babinsa:
      'Halo Babinsa Kelurahan Mangga, saya warga ingin menyampaikan informasi kewilayahan/keamanan.',
    bhabinkamtibmas:
      'Halo Bapak Bhabinkamtibmas Kelurahan Mangga, saya menghubungi melalui Aplikasi SI-MANGGA sebagai warga untuk menyampaikan informasi terkait kamtibmas/keadaan darurat. Terima kasih.',
  };
  const pesan = greetingMap[key] || 'Halo, saya warga Kelurahan Mangga.';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(pesan)}`;
}

function sanitizeKontakItem(
  raw: unknown,
  fallback: KontakPilarItem
): KontakPilarItem {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const label = String(src.label ?? '').trim() || fallback.label;
  const subjudul = String(src.subjudul ?? '').trim() || fallback.subjudul;
  const normalizedWa = normalizeWaNumber(src.nomorWa);
  return {
    label,
    subjudul,
    nomorWa: normalizedWa || fallback.nomorWa,
  };
}

export function sanitizeKontakTigaPilarData(
  raw: Partial<KontakTigaPilarData> | Record<string, unknown> | null | undefined,
  overrides?: { updatedAt?: string; updatedBy?: string }
): KontakTigaPilarData {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const updatedAt =
    overrides?.updatedAt !== undefined
      ? String(overrides.updatedAt)
      : typeof src.updatedAt === 'string'
      ? src.updatedAt.trim()
      : '';
  const updatedBy =
    overrides?.updatedBy !== undefined
      ? String(overrides.updatedBy)
      : typeof src.updatedBy === 'string'
      ? src.updatedBy.trim()
      : '';

  return {
    waCenter: sanitizeKontakItem(src.waCenter, DEFAULT_KONTAK_TIGA_PILAR.waCenter),
    babinsa: sanitizeKontakItem(src.babinsa, DEFAULT_KONTAK_TIGA_PILAR.babinsa),
    bhabinkamtibmas: sanitizeKontakItem(
      src.bhabinkamtibmas,
      DEFAULT_KONTAK_TIGA_PILAR.bhabinkamtibmas
    ),
    updatedAt,
    updatedBy,
  };
}

function broadcastKontakTigaPilarUpdate(data: KontakTigaPilarData) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(KONTAK_TIGA_PILAR_UPDATED_EVENT, { detail: data })
    );
  } catch {}
}

export function getCachedKontakTigaPilarSync(): KontakTigaPilarData {
  try {
    const cached = getCachedPublicDataSync<KontakTigaPilarData>(
      KONTAK_TIGA_PILAR_CACHE_KEY
    );
    if (!cached || typeof cached !== 'object') {
      return DEFAULT_KONTAK_TIGA_PILAR;
    }
    return sanitizeKontakTigaPilarData(cached);
  } catch {
    return DEFAULT_KONTAK_TIGA_PILAR;
  }
}

export async function getCachedKontakTigaPilar(): Promise<KontakTigaPilarData> {
  try {
    const cached = await getPublicCache<KontakTigaPilarData | null>(
      KONTAK_TIGA_PILAR_CACHE_KEY
    );
    if (!cached || typeof cached !== 'object') {
      return DEFAULT_KONTAK_TIGA_PILAR;
    }
    return sanitizeKontakTigaPilarData(cached);
  } catch {
    return DEFAULT_KONTAK_TIGA_PILAR;
  }
}

/**
 * Ambil kontak resmi Tiga Pilar sekali pakai via getDoc (tanpa onSnapshot).
 * Mengembalikan nilai fallback default bila dokumen belum pernah disimpan.
 */
export async function fetchKontakTigaPilar(): Promise<KontakTigaPilarData> {
  if (isFirestoreQuotaCooldownActive()) {
    return getCachedKontakTigaPilar();
  }
  try {
    const ref = doc(db, COLLECTION_NAME, DOC_ID);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return DEFAULT_KONTAK_TIGA_PILAR;
    }
    const clean = sanitizeKontakTigaPilarData(snap.data());
    await setPublicCache(KONTAK_TIGA_PILAR_CACHE_KEY, clean, {
      scope: 'public',
    }).catch(() => {});
    return clean;
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    return getCachedKontakTigaPilar();
  }
}

/**
 * Simpan perubahan Kontak Resmi Tiga Pilar ke pengaturan/kontak_tiga_pilar
 * menggunakan setDoc(..., { merge: true }) tanpa nilai undefined.
 */
export async function saveKontakTigaPilar(
  input: KontakTigaPilarInput,
  updatedBy = 'Lurah'
): Promise<{
  success: boolean;
  data?: KontakTigaPilarData;
  error?: { code?: string; message: string };
}> {
  try {
    const payload = sanitizeKontakTigaPilarData(input, {
      updatedAt: new Date().toISOString(),
      updatedBy: String(updatedBy || 'Lurah').trim() || 'Lurah',
    });

    const ref = doc(db, COLLECTION_NAME, DOC_ID);
    await setDoc(ref, payload, { merge: true });
    await setPublicCache(KONTAK_TIGA_PILAR_CACHE_KEY, payload, {
      scope: 'public',
    }).catch(() => {});
    broadcastKontakTigaPilarUpdate(payload);
    return { success: true, data: payload };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    return {
      success: false,
      error: {
        code: err?.code ? String(err.code) : 'firestore-write-error',
        message: err?.message
          ? String(err.message)
          : 'Gagal menyimpan Kontak Tiga Pilar ke Firestore.',
      },
    };
  }
}
