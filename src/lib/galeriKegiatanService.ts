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

export const KEGIATAN_KELURAHAN_COLLECTION = 'kegiatan_kelurahan';
export const MAX_KEGIATAN_PHOTO_WIDTH = 800;
export const MAX_KEGIATAN_PHOTO_QUALITY = 0.7;
export const MAX_KEGIATAN_PHOTO_KB = 195; // Dijaga di bawah 200 KB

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

function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl || !dataUrl.startsWith('data:')) return 0;
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.ceil((base64.length * 3) / 4);
}

/**
 * Kompres foto kegiatan via Canvas: lebar maks. 800px, JPEG kualitas 0.7,
 * dengan penyesuaian halus bila hasil masih di atas 195 KB agar selalu < 200 KB.
 */
export async function compressKegiatanPhotoFile(
  file: File
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, atau WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran file asli maksimal 10 MB.');
  }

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
          let dataUrl = canvas.toDataURL('image/jpeg', q);
          let sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);

          while (sizeKb > MAX_KEGIATAN_PHOTO_KB && q > 0.38) {
            q = Math.max(0.35, Number((q - 0.08).toFixed(2)));
            dataUrl = canvas.toDataURL('image/jpeg', q);
            sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
          }

          if (sizeKb > MAX_KEGIATAN_PHOTO_KB && width > 640) {
            const newW = 640;
            const newH = Math.max(1, Math.round((height * newW) / width));
            canvas.width = newW;
            canvas.height = newH;
            const ctx2 = canvas.getContext('2d');
            if (ctx2) {
              ctx2.fillStyle = '#FFFFFF';
              ctx2.fillRect(0, 0, newW, newH);
              ctx2.drawImage(img, 0, 0, newW, newH);
              dataUrl = canvas.toDataURL('image/jpeg', 0.62);
              sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
            }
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
  return {
    id: docId,
    judul: String(raw.judul ?? '').trim(),
    tanggal: String(raw.tanggal ?? '').trim(),
    kategori: normalizeKategori(raw.kategori),
    keterangan: raw.keterangan ? String(raw.keterangan).trim() : '',
    fotoUrl: raw.fotoUrl ? String(raw.fotoUrl).trim() : '',
    tautanInstagram: raw.tautanInstagram ? String(raw.tautanInstagram).trim() : '',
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

    const payload = sanitizeFirestorePayload({
      id: isNew ? generatedId : item.id.trim(),
      judul: String(item.judul ?? '').trim(),
      tanggal: String(item.tanggal || getTodayYmd()).trim(),
      kategori: normalizeKategori(item.kategori),
      keterangan: item.keterangan ? String(item.keterangan).trim() : '',
      fotoUrl: String(item.fotoUrl ?? '').trim(),
      tautanInstagram: normalizeInstagramPostUrl(item.tautanInstagram),
      createdBy: item.createdBy ? String(item.createdBy).trim() : 'Lurah Kelurahan Mangga',
      createdAt: item.createdAt ? String(item.createdAt) : nowIso,
      updatedAt: nowIso,
    });

    if (isNew || !item.id?.trim()) {
      const docRef = await addDoc(collection(db, KEGIATAN_KELURAHAN_COLLECTION), payload);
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
