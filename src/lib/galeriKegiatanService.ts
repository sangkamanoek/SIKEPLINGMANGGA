/**
 * galeriKegiatanService.ts
 * Layanan data Galeri Kegiatan Kelurahan Mangga (Beranda Publik & Dashboard Lurah).
 * 100% terhubung langsung ke Cloud Firestore koleksi `kegiatan_kelurahan` pada database
 * `ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85` tanpa `localStorage`.
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  updateDoc,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from './firebase';
import { KategoriKegiatanKelurahan, KegiatanKelurahanItem } from '../types';
import { kirimNotifTelegram } from '../utils/notifTelegram';

export const KEGIATAN_KELURAHAN_COLLECTION = 'kegiatan_kelurahan';
export const MAX_KEGIATAN_PHOTOS = 6;
export const MAX_KEGIATAN_PHOTO_WIDTH = 900;
export const MAX_KEGIATAN_PHOTO_QUALITY = 0.75;
export const MAX_KEGIATAN_PHOTO_KB = 75; // Target < 75 KB/foto (WebP) agar ringan dimuat di jaringan HP lemah & aman di bawah 1 MiB Firestore
export const MAX_KEGIATAN_DOC_BYTES = 950 * 1024; // Buffer aman di bawah batas 1 MiB Firestore

export const KATEGORI_KEGIATAN_OPTIONS: KategoriKegiatanKelurahan[] = [
  'Pelayanan Publik',
  'Gotong Royong',
  'Musrenbang',
  'Posyandu & Kesehatan',
  'TP PKK',
  'Keamanan / Trantibum',
  'Umum',
];

export const INSTAGRAM_KELURAHAN_URL = 'https://www.instagram.com/kelurahanmangga/';

let cachedWebpSupport: boolean | null = null;

function supportsWebpExport(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 1;
    testCanvas.height = 1;
    cachedWebpSupport = testCanvas.toDataURL('image/webp').startsWith('data:image/webp');
    testCanvas.width = 0;
    testCanvas.height = 0;
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl) return 0;
  // Di Firestore, data URL disimpan sebagai string UTF-8 sehingga ukuran dokumen = panjang string base64 aktual
  return dataUrl.length;
}

/**
 * Hitung estimasi ukuran byte sebuah data URL base64.
 */
export function getDataUrlSizeKb(dataUrl: string): number {
  return Math.round(estimateDataUrlBytes(dataUrl) / 1024);
}

/**
 * Kompres foto kegiatan via HTML5 Canvas: lebar maks. 900px, WebP kualitas 0.75
 * (fallback otomatis ke JPEG jika browser tidak mendukung WebP), target < 75 KB per foto.
 */
export async function compressKegiatanPhotoFile(
  file: File
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, WebP, atau HEIC yang didukung browser).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file asli maksimal 15 MB per foto.');
  }

  const outputMime = supportsWebpExport() ? 'image/webp' : 'image/jpeg';

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => {
        img.src = '';
        reject(new Error('Format gambar tidak dapat diproses. Gunakan JPG atau PNG.'));
      };
      img.onload = () => {
        const canvas = document.createElement('canvas');
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          if (width > MAX_KEGIATAN_PHOTO_WIDTH) {
            height = Math.max(1, Math.round((height * MAX_KEGIATAN_PHOTO_WIDTH) / width));
            width = MAX_KEGIATAN_PHOTO_WIDTH;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            canvas.width = 0;
            canvas.height = 0;
            return reject(new Error('Gagal menginisialisasi Canvas untuk kompresi foto.'));
          }

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let q = MAX_KEGIATAN_PHOTO_QUALITY;
          let dataUrl = canvas.toDataURL(outputMime, q);
          let sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);

          while (sizeKb >= MAX_KEGIATAN_PHOTO_KB && q > 0.36) {
            q = Math.max(0.34, Number((q - 0.08).toFixed(2)));
            dataUrl = canvas.toDataURL(outputMime, q);
            sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
          }

          // Jika masih >= 75 KB karena detail foto sangat padat, perkecil dimensi bertahap
          const fallbackWidths = [760, 640, 520, 420];
          for (const targetW of fallbackWidths) {
            if (sizeKb < MAX_KEGIATAN_PHOTO_KB || width <= targetW) break;
            const newW = targetW;
            const newH = Math.max(1, Math.round((height * newW) / width));
            canvas.width = newW;
            canvas.height = newH;
            const ctx2 = canvas.getContext('2d');
            if (!ctx2) break;
            ctx2.fillStyle = '#FFFFFF';
            ctx2.fillRect(0, 0, newW, newH);
            ctx2.drawImage(img, 0, 0, newW, newH);
            let q2 = 0.7;
            dataUrl = canvas.toDataURL(outputMime, q2);
            sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
            while (sizeKb >= MAX_KEGIATAN_PHOTO_KB && q2 > 0.36) {
              q2 = Math.max(0.34, Number((q2 - 0.08).toFixed(2)));
              dataUrl = canvas.toDataURL(outputMime, q2);
              sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
            }
            width = newW;
            height = newH;
          }

          canvas.width = 0;
          canvas.height = 0;
          img.src = '';
          resolve({ dataUrl, sizeKb });
        } catch (err) {
          canvas.width = 0;
          canvas.height = 0;
          img.src = '';
          reject(err);
        }
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Ambil daftar foto kegiatan secara aman (kompatibel dengan data lama 1 foto maupun data baru <= 6 foto).
 */
export function getKegiatanPhotos(item?: Partial<KegiatanKelurahanItem> | null): string[] {
  if (!item) return [];
  if (Array.isArray(item.fotoList) && item.fotoList.length > 0) {
    const cleaned = item.fotoList
      .map((p) => String(p || '').trim())
      .filter(Boolean)
      .slice(0, MAX_KEGIATAN_PHOTOS);
    if (cleaned.length > 0) return cleaned;
  }
  const single = String(item.foto || item.fotoUrl || '').trim();
  return single ? [single] : [];
}

/**
 * Ambil keterangan kegiatan secara aman (mendukung field `keterangan` maupun `deskripsi`).
 */
export function getKegiatanDescription(item?: Partial<KegiatanKelurahanItem> | null): string {
  if (!item) return '';
  return String(item.keterangan || item.deskripsi || '').trim();
}

/**
 * Ambil URL postingan Instagram kegiatan secara aman.
 */
export function getKegiatanInstagramUrl(item?: Partial<KegiatanKelurahanItem> | null): string {
  if (!item) return '';
  return normalizeInstagramPostUrl(item.linkInstagram || item.tautanInstagram || '');
}

export function normalizeInstagramPostUrl(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(www\.)?instagram\.com\//i.test(trimmed)) return `https://${trimmed}`;
  return '';
}

export function formatTanggalKegiatan(ymd?: string): string {
  if (!ymd) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd.trim());
  if (!match) return ymd;
  const [, year, monthStr, dayStr] = match;
  const bulan = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const mIdx = Number(monthStr) - 1;
  const day = Number(dayStr);
  if (mIdx < 0 || mIdx > 11 || Number.isNaN(day)) return ymd;
  return `${day} ${bulan[mIdx]} ${year}`;
}

export function getTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toSortScore(item: KegiatanKelurahanItem): number {
  const tglMs = item.tanggal ? Date.parse(`${item.tanggal}T00:00:00`) : 0;
  return Number.isFinite(tglMs) ? tglMs : 0;
}

function toCreatedMs(val?: string): number {
  if (!val) return 0;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortKegiatanNewestFirst(items: KegiatanKelurahanItem[]): KegiatanKelurahanItem[] {
  return [...items].sort((a, b) => {
    const diff = toSortScore(b) - toSortScore(a);
    if (diff !== 0) return diff;
    return toCreatedMs(b.createdAt) - toCreatedMs(a.createdAt);
  });
}

function normalizeKategori(raw: unknown): KategoriKegiatanKelurahan {
  const val = String(raw || '').trim();
  if (KATEGORI_KEGIATAN_OPTIONS.includes(val as KategoriKegiatanKelurahan)) {
    return val as KategoriKegiatanKelurahan;
  }
  return 'Umum';
}

function normalizeKegiatanDoc(docId: string, raw: Record<string, any>): KegiatanKelurahanItem {
  const rawList: string[] = Array.isArray(raw.fotoList)
    ? raw.fotoList.map((u: unknown) => String(u ?? '').trim()).filter(Boolean).slice(0, MAX_KEGIATAN_PHOTOS)
    : [];
  const legacySingle = String(raw.foto ?? raw.fotoUrl ?? '').trim();
  const fotoList = rawList.length > 0 ? rawList : legacySingle ? [legacySingle] : [];
  const coverPhoto = fotoList[0] || '';
  const desc = String(raw.keterangan ?? raw.deskripsi ?? '').trim();
  const igLink = String(raw.linkInstagram ?? raw.tautanInstagram ?? '').trim();

  return {
    id: docId,
    judul: String(raw.judul ?? '').trim(),
    tanggal: String(raw.tanggal ?? '').trim(),
    kategori: normalizeKategori(raw.kategori),
    keterangan: desc,
    deskripsi: desc,
    fotoUrl: coverPhoto,
    foto: coverPhoto,
    fotoList,
    tautanInstagram: igLink,
    linkInstagram: igLink,
    createdBy: raw.createdBy ? String(raw.createdBy).trim() : '',
    createdAt: raw.createdAt ? String(raw.createdAt) : '',
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : '',
  };
}

export function subscribeKegiatanKelurahan(
  onUpdate: (items: KegiatanKelurahanItem[]) => void,
  onError?: (err: { code?: string; message?: string }) => void,
  maxDocs: number = 60
): () => void {
  if (!db || isFirestoreQuotaCooldownActive()) {
    onError?.({
      code: !db ? 'firestore-unavailable' : 'resource-exhausted',
      message: !db
        ? 'Koneksi Cloud Firestore belum tersedia.'
        : 'Kuota harian Firestore sedang jeda (cooldown).',
    });
    return () => {};
  }

  try {
    const q = query(collection(db, KEGIATAN_KELURAHAN_COLLECTION), limit(maxDocs));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: KegiatanKelurahanItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data) list.push(normalizeKegiatanDoc(d.id, data));
        });
        onUpdate(sortKegiatanNewestFirst(list));
      },
      (err: any) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        console.error('subscribeKegiatanKelurahan error:', err);
        onError?.({
          code: err?.code || 'firestore-error',
          message: err?.message || String(err),
        });
      }
    );
    return unsub;
  } catch (err: any) {
    console.error('subscribeKegiatanKelurahan init error:', err);
    onError?.({
      code: err?.code || 'firestore-error',
      message: err?.message || String(err),
    });
    return () => {};
  }
}

export interface KegiatanMutationResult {
  success: boolean;
  id?: string;
  error?: { code?: string; message?: string };
}

export async function saveKegiatanKelurahanServer(
  item: KegiatanKelurahanItem,
  isNew: boolean
): Promise<KegiatanMutationResult> {
  if (!db) {
    return {
      success: false,
      error: {
        code: 'firestore-unavailable',
        message: 'Koneksi Cloud Firestore belum tersedia.',
      },
    };
  }
  if (isFirestoreQuotaCooldownActive()) {
    return {
      success: false,
      error: {
        code: 'resource-exhausted',
        message: 'Kuota harian Firestore sedang jeda (cooldown).',
      },
    };
  }

  try {
    const nowIso = new Date().toISOString();
    const generatedId =
      item.id?.trim() || `keg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const cleanFotoList = getKegiatanPhotos(item).slice(0, MAX_KEGIATAN_PHOTOS);
    const coverFoto = cleanFotoList[0] || '';
    const desc = getKegiatanDescription(item);
    const igUrl = getKegiatanInstagramUrl(item);

    const payload = sanitizeFirestorePayload({
      id: isNew ? generatedId : item.id.trim(),
      judul: String(item.judul ?? '').trim(),
      tanggal: String(item.tanggal || getTodayYmd()).trim(),
      kategori: normalizeKategori(item.kategori),
      keterangan: desc,
      deskripsi: desc,
      fotoList: cleanFotoList,
      foto: coverFoto,
      fotoUrl: coverFoto,
      linkInstagram: igUrl,
      tautanInstagram: igUrl,
      createdBy: item.createdBy ? String(item.createdBy).trim() : 'Lurah Kelurahan Mangga',
      createdAt: item.createdAt ? String(item.createdAt) : nowIso,
      updatedAt: nowIso,
    });

    // Pastikan total ukuran dokumen aman di bawah batas 1 MiB Firestore
    // (foto disimpan di fotoList + foto + fotoUrl, jadi hitung string JSON aktual)
    const approxBytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    if (approxBytes > MAX_KEGIATAN_DOC_BYTES) {
      return {
        success: false,
        error: {
          code: 'payload-too-large',
          message: `Ukuran total data kegiatan (${Math.round(approxBytes / 1024)} KB) melebihi batas aman Firestore (950 KB). Kurangi jumlah foto atau ganti dengan foto yang lebih ringan.`,
        },
      };
    }

    if (isNew || !item.id?.trim()) {
      const docRef = await addDoc(collection(db, KEGIATAN_KELURAHAN_COLLECTION), payload);
      kirimNotifTelegram({
        judul: '📸 Galeri Kegiatan Kelurahan Baru',
        pengirim: payload.createdBy || 'Kelurahan Mangga',
        lingkungan: 'Kelurahan Mangga',
        kategori: String(payload.kategori || 'Kegiatan Kelurahan'),
        ringkasan: `[${payload.tanggal}] ${payload.judul}${desc ? ` — ${desc}` : ''}`,
      });
      return { success: true, id: docRef.id };
    } else {
      const targetId = item.id.trim();
      const ref = doc(db, KEGIATAN_KELURAHAN_COLLECTION, targetId);
      await updateDoc(ref, payload);
      return { success: true, id: targetId };
    }
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('saveKegiatanKelurahanServer error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export async function deleteKegiatanKelurahanServer(id: string): Promise<KegiatanMutationResult> {
  if (!db) {
    return {
      success: false,
      error: {
        code: 'firestore-unavailable',
        message: 'Koneksi Cloud Firestore belum tersedia.',
      },
    };
  }
  if (isFirestoreQuotaCooldownActive()) {
    return {
      success: false,
      error: {
        code: 'resource-exhausted',
        message: 'Kuota harian Firestore sedang jeda (cooldown).',
      },
    };
  }
  if (!id || !id.trim()) {
    return {
      success: false,
      error: {
        code: 'invalid-argument',
        message: 'ID dokumen kegiatan tidak valid.',
      },
    };
  }

  try {
    const ref = doc(db, KEGIATAN_KELURAHAN_COLLECTION, id.trim());
    await deleteDoc(ref);
    return { success: true, id: id.trim() };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('deleteKegiatanKelurahanServer error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}
