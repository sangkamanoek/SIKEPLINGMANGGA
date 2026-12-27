/**
 * umkmService.ts
 * Layanan data Portal UMKM Kelurahan Mangga (Pendaftaran Publik, Etalase Multi-Produk, & Dashboard Petugas).
 * 100% membaca dan menyimpan langsung ke Cloud Firestore (koleksi `umkm_mangga`)
 * pada database `ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85`
 * tanpa penyimpanan lokal (localStorage / sessionStorage / fallback cadangan).
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getPublicBaseUrl } from './musrenbangService';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from './firebase';
import {
  JenisProdukUmkm,
  StatusHalalUmkm,
  StatusNibUmkm,
  UmkmItem,
  UmkmKtpPrivatRecord,
  UmkmProdukItem,
  UmkmStatus,
} from '../types';

export const UMKM_COLLECTION = 'umkm_mangga';
export const UMKM_KTP_COLLECTION = 'umkm_ktp_privat';
export const UMKM_PUBLIC_PAGE_SIZE = 12;
export const MAX_UMKM_PRODUCTS = 5;
export const MAX_UMKM_PHOTO_WIDTH = 900;
export const MAX_UMKM_PHOTO_QUALITY = 0.75;
export const MAX_UMKM_PHOTO_KB = 75;
export const MAX_NIB_PHOTO_WIDTH = 1200;
export const MAX_NIB_PHOTO_QUALITY = 0.78;
export const MAX_NIB_PHOTO_KB = 150;
export const MAX_NIB_PDF_KB = 450;
export const NIB_GRACE_PERIOD_DAYS = 90;
export const MAX_UMKM_DOC_BYTES = 920 * 1024; // Margin aman di bawah batas 1 MB Firestore

export const JENIS_PRODUK_OPTIONS: JenisProdukUmkm[] = [
  'Kuliner / Makanan & Minuman',
  'Ramuan Tradisional',
  'Kerajinan Tangan',
  'Fashion / Pakaian',
  'Jasa',
  'Pertanian / Sembako',
  'Lainnya',
];

const LEGACY_CATEGORY_MAP: Record<string, JenisProdukUmkm> = {
  Kuliner: 'Kuliner / Makanan & Minuman',
  Kerajinan: 'Kerajinan Tangan',
  Fashion: 'Fashion / Pakaian',
  Sembako: 'Pertanian / Sembako',
};

export function normalizeJenisProdukLabel(jenis?: string): string {
  const raw = String(jenis || '').trim();
  if (!raw) return 'Lainnya';
  return LEGACY_CATEGORY_MAP[raw] || raw;
}

export function matchesJenisProdukFilter(
  itemJenis: string,
  selectedFilter: string,
  kategoriList?: string[]
): boolean {
  if (!selectedFilter || selectedFilter === 'all') return true;
  const target = normalizeJenisProdukLabel(selectedFilter);
  if (itemJenis === selectedFilter || normalizeJenisProdukLabel(itemJenis) === target) {
    return true;
  }
  if (Array.isArray(kategoriList) && kategoriList.length > 0) {
    return kategoriList.some((k) => normalizeJenisProdukLabel(k) === target);
  }
  return false;
}

export function isFoodOrHerbalCategory(jenis?: string): boolean {
  const normalized = normalizeJenisProdukLabel(jenis);
  return normalized === 'Kuliner / Makanan & Minuman' || normalized === 'Ramuan Tradisional';
}

export function isKulinerCategory(jenis?: string): boolean {
  const normalized = normalizeJenisProdukLabel(jenis).toLowerCase();
  return normalized === 'kuliner / makanan & minuman' || normalized === 'kuliner';
}

export interface ProductDetailFieldMeta {
  bahanLabel: string;
  bahanPlaceholder: string;
  bahanDisplayPrefix: 'Ketentuan:' | 'Bahan:';
  deskripsiPlaceholder: string;
}

/**
 * Label & placeholder dinamis untuk kolom Bahan Baku / Ketentuan dan Deskripsi Produk
 * menyesuaikan kategori usaha UMKM.
 */
export function getProductDetailFieldMeta(jenis?: string): ProductDetailFieldMeta {
  const normalized = normalizeJenisProdukLabel(jenis).toLowerCase();
  if (normalized === 'kuliner / makanan & minuman' || normalized === 'kuliner') {
    return {
      bahanLabel: 'Bahan Baku / Komposisi (Opsional)',
      bahanPlaceholder: 'Contoh: Ayam kampung, bumbu rempah alami, tanpa pengawet',
      bahanDisplayPrefix: 'Bahan:',
      deskripsiPlaceholder: 'Contoh: 1 porsi isi nasi, ayam bakar, sambal & lalapan',
    };
  }
  if (normalized === 'ramuan tradisional') {
    return {
      bahanLabel: 'Bahan Baku / Komposisi (Opsional)',
      bahanPlaceholder: 'Contoh: Jahe merah segar, kunyit, serai, madu hutan, gula aren asli',
      bahanDisplayPrefix: 'Bahan:',
      deskripsiPlaceholder: 'Contoh: Kemasan botol 250 ml, tahan 5 hari di kulkas',
    };
  }
  if (
    normalized === 'fashion / pakaian' ||
    normalized === 'fashion' ||
    normalized === 'kerajinan tangan' ||
    normalized === 'kerajinan'
  ) {
    return {
      bahanLabel: 'Bahan / Material (Opsional)',
      bahanPlaceholder: 'Contoh: Katun combed 30s adem / Anyaman rotan asli',
      bahanDisplayPrefix: 'Bahan:',
      deskripsiPlaceholder: 'Contoh: Tersedia ukuran M, L, XL / ukuran 30x20 cm',
    };
  }
  if (normalized === 'jasa') {
    return {
      bahanLabel: 'Termasuk / Ketentuan Layanan (Opsional)',
      bahanPlaceholder: 'Contoh: Termasuk mobil + driver 12 jam dalam kota, belum BBM & parkir',
      bahanDisplayPrefix: 'Ketentuan:',
      deskripsiPlaceholder: 'Contoh: Unit Avanza/Xpander bersih & ber-AC, siap dalam/luar kota',
    };
  }
  return {
    bahanLabel: 'Bahan / Kemasan (Opsional)',
    bahanPlaceholder: 'Contoh: Organik segar, kemasan 1 kg',
    bahanDisplayPrefix: 'Bahan:',
    deskripsiPlaceholder: 'Contoh: Kualitas premium, panen segar setiap pagi',
  };
}

export function normalizeStatusHalal(raw: unknown): StatusHalalUmkm {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'halal') return 'halal';
  if (val === 'non_halal' || val === 'non-halal' || val === 'nonhalal') return 'non_halal';
  return '';
}

export function normalizeStatusNib(raw: unknown): StatusNibUmkm {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'sudah') return 'sudah';
  if (val === 'belum') return 'belum';
  return '';
}

/**
 * Hitung ISO timestamp batas waktu pengurusan NIB tepat 90 hari setelah `tayangAtIso`.
 */
export function computeBatasWaktuNib(tayangAtIso: string): string {
  const baseMs = Date.parse(tayangAtIso);
  const startMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(startMs + NIB_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Cek apakah toko otomatis dibekukan dari `/umkm` karena melewati masa tenggang NIB 90 hari.
 * Toko lama tanpa `statusNib` / `batasWaktuNib`, toko pending, dan toko `statusNib === "sudah"`
 * tidak pernah dibekukan.
 */
export function isUmkmFrozenByNib(
  item: Pick<UmkmItem, 'statusNib' | 'batasWaktuNib'>,
  nowMs: number = Date.now()
): boolean {
  if (normalizeStatusNib(item.statusNib) !== 'belum') return false;
  const deadlineRaw = String(item.batasWaktuNib || '').trim();
  if (!deadlineRaw) return false;
  const deadlineMs = Date.parse(deadlineRaw);
  if (!Number.isFinite(deadlineMs)) return false;
  return nowMs > deadlineMs;
}

export interface UmkmNibGraceInfo {
  state: 'verified' | 'grace' | 'pending_tayang' | 'frozen' | 'legacy';
  label: string;
  daysRemaining: number | null;
}

/**
 * Informasi status NIB & sisa hari masa tenggang untuk tampilan Dashboard Lurah.
 */
export function getUmkmNibGraceInfo(
  item: Pick<UmkmItem, 'status' | 'statusNib' | 'tayangAt' | 'batasWaktuNib'>,
  nowMs: number = Date.now()
): UmkmNibGraceInfo {
  const statusNib = normalizeStatusNib(item.statusNib);
  if (statusNib === 'sudah') {
    return {
      state: 'verified',
      label: 'Terverifikasi NIB',
      daysRemaining: null,
    };
  }
  if (statusNib === 'belum') {
    const deadlineRaw = String(item.batasWaktuNib || '').trim();
    if (item.status === 'pending' || !deadlineRaw) {
      return {
        state: 'pending_tayang',
        label: 'Belum NIB (Menunggu Tayang)',
        daysRemaining: null,
      };
    }
    const deadlineMs = Date.parse(deadlineRaw);
    if (!Number.isFinite(deadlineMs)) {
      return {
        state: 'pending_tayang',
        label: 'Belum NIB (Menunggu Tayang)',
        daysRemaining: null,
      };
    }
    const diffMs = deadlineMs - nowMs;
    if (diffMs <= 0) {
      return {
        state: 'frozen',
        label: 'Dibekukan (Masa Tenggang NIB Habis)',
        daysRemaining: 0,
      };
    }
    const daysRemaining = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
    return {
      state: 'grace',
      label: `Belum NIB · Sisa ${daysRemaining} Hari`,
      daysRemaining,
    };
  }
  return {
    state: 'legacy',
    label: '',
    daysRemaining: null,
  };
}

export function toSlug(text: string): string {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function getUmkmSlug(item: Pick<UmkmItem, 'slug' | 'namaUmkm'>): string {
  const explicit = toSlug(item.slug || '');
  return explicit || toSlug(item.namaUmkm || '');
}

export function getUmkmStoreUrl(item: Pick<UmkmItem, 'slug' | 'namaUmkm'>): string {
  const origin = getPublicBaseUrl();
  const slug = getUmkmSlug(item);
  return slug ? `${origin}/umkm/${slug}` : `${origin}/umkm`;
}

export function getUmkmManageUrl(item: Pick<UmkmItem, 'slug' | 'namaUmkm'>): string {
  const origin = getPublicBaseUrl();
  const slug = getUmkmSlug(item);
  return slug ? `${origin}/kelola-toko/${slug}` : `${origin}/umkm`;
}

/**
 * Buat 6 digit angka acak (100000 - 999999) untuk PIN rahasia pemilik toko UMKM.
 */
export function generateRandomPin6(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const num = 100000 + (arr[0] % 900000);
    return String(num);
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Hash PIN pemilik UMKM memakai Web Crypto API (SHA-256) dari `${normalizeWaNumber(wa)}:${pin.trim()}`.
 */
export async function hashPin(wa: string, pin: string): Promise<string> {
  const normalized = normalizeWaNumber(wa);
  const input = `${normalized}:${String(pin || '').trim()}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function matchesUmkmSlug(
  item: Pick<UmkmItem, 'slug' | 'namaUmkm'>,
  rawParam: string
): boolean {
  let decoded = String(rawParam || '');
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw string if malformed encoding
  }
  const paramSlug = toSlug(decoded);
  if (!paramSlug) return false;
  const itemSlug = toSlug(item.slug || '');
  const nameSlug = toSlug(item.namaUmkm || '');
  if (itemSlug && itemSlug === paramSlug) return true;
  if (nameSlug && nameSlug === paramSlug) return true;
  const compactParam = paramSlug.replace(/-/g, '');
  if (compactParam && nameSlug.replace(/-/g, '') === compactParam) return true;
  if (compactParam && itemSlug && itemSlug.replace(/-/g, '') === compactParam) return true;
  return false;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl || !dataUrl.startsWith('data:')) return 0;
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.ceil((base64.length * 3) / 4);
}

export function estimateUtf8Bytes(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(json).length;
    }
    return json.length;
  } catch {
    return 0;
  }
}

let cachedUmkmWebpSupport: boolean | null = null;

function supportsUmkmWebpExport(): boolean {
  if (cachedUmkmWebpSupport !== null) return cachedUmkmWebpSupport;
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 1;
    testCanvas.height = 1;
    cachedUmkmWebpSupport = testCanvas.toDataURL('image/webp').startsWith('data:image/webp');
    testCanvas.width = 0;
    testCanvas.height = 0;
  } catch {
    cachedUmkmWebpSupport = false;
  }
  return cachedUmkmWebpSupport;
}

/**
 * Kompres foto UMKM (Foto Toko & Foto Produk) via HTML5 Canvas:
 * lebar maks. 900px, format WebP kualitas 0.75 (fallback otomatis ke JPEG bila browser tidak mendukung),
 * target < 75 KB per foto agar ringan di jaringan HP lemah & aman di bawah batas 1 MB Firestore.
 */
export async function compressUmkmPhotoFile(
  file: File,
  options?: { maxWidth?: number; quality?: number; targetMaxKb?: number }
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File yang dipilih harus berupa gambar (JPG, PNG, atau WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Ukuran file asli maksimal 8 MB.');
  }

  const maxWidth = options?.maxWidth ?? MAX_UMKM_PHOTO_WIDTH;
  const initialQuality = options?.quality ?? MAX_UMKM_PHOTO_QUALITY;
  const targetMaxKb = options?.targetMaxKb ?? MAX_UMKM_PHOTO_KB;
  const outputMime = supportsUmkmWebpExport() ? 'image/webp' : 'image/jpeg';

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

          if (width > maxWidth) {
            height = Math.max(1, Math.round((height * maxWidth) / width));
            width = maxWidth;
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

          let q = initialQuality;
          let dataUrl = canvas.toDataURL(outputMime, q);
          let sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);

          // Turunkan kualitas bertahap bila foto sangat detail dan masih >= targetMaxKb
          while (sizeKb >= targetMaxKb && q > 0.36) {
            q = Math.max(0.34, Number((q - 0.08).toFixed(2)));
            dataUrl = canvas.toDataURL(outputMime, q);
            sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
          }

          // Jika masih >= targetMaxKb, perkecil dimensi bertahap agar tetap < 75 KB
          const fallbackWidths = [760, 640, 520, 420];
          for (const targetW of fallbackWidths) {
            if (sizeKb < targetMaxKb || width <= targetW) break;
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
            while (sizeKb >= targetMaxKb && q2 > 0.36) {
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
 * Proses file dokumen NIB (Foto atau PDF):
 * - Foto (`image/*`): kompres otomatis via Canvas (max lebar 1200px, WebP 0.78 / fallback JPEG) < 150 KB
 *   agar teks & QR NIB tetap tajam terbaca.
 * - PDF (`application/pdf`): izinkan simpan langsung jika ukuran <= 450 KB sebagai Data URL.
 */
export async function processUmkmNibFile(file: File): Promise<{
  dataUrl: string;
  sizeKb: number;
  tipe: 'image' | 'pdf';
  fileName: string;
}> {
  const safeName = String(file.name || '').trim() || 'dokumen-nib';
  const isPdf =
    file.type === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf');
  const isImage = file.type.startsWith('image/');

  if (!isImage && !isPdf) {
    throw new Error('File NIB harus berupa foto/gambar (JPG, PNG, WebP) atau dokumen PDF.');
  }

  if (isPdf) {
    if (file.size > MAX_NIB_PDF_KB * 1024) {
      throw new Error(
        'Ukuran PDF melebihi 450 KB. Mohon unggah foto/screenshot sertifikat NIB agar otomatis dikompres sistem.'
      );
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file PDF NIB.'));
      reader.onload = (ev) => {
        const raw = String(ev.target?.result || '');
        if (!raw) {
          reject(new Error('File PDF NIB kosong atau tidak dapat dibaca.'));
          return;
        }
        const normalized = raw.startsWith('data:application/pdf')
          ? raw
          : raw.replace(/^data:[^;]+;base64,/, 'data:application/pdf;base64,');
        resolve(normalized);
      };
      reader.readAsDataURL(file);
    });

    return {
      dataUrl,
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
      tipe: 'pdf',
      fileName: safeName,
    };
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file asli foto NIB maksimal 15 MB.');
  }

  const outputMime = supportsUmkmWebpExport() ? 'image/webp' : 'image/jpeg';

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar NIB.'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => {
        img.src = '';
        reject(new Error('Format gambar NIB tidak dapat diproses. Gunakan JPG, PNG, atau WebP.'));
      };
      img.onload = () => {
        const canvas = document.createElement('canvas');
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          if (width > MAX_NIB_PHOTO_WIDTH) {
            height = Math.max(1, Math.round((height * MAX_NIB_PHOTO_WIDTH) / width));
            width = MAX_NIB_PHOTO_WIDTH;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            canvas.width = 0;
            canvas.height = 0;
            return reject(new Error('Gagal menginisialisasi Canvas untuk kompresi foto NIB.'));
          }

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let q = MAX_NIB_PHOTO_QUALITY;
          let dataUrl = canvas.toDataURL(outputMime, q);
          let sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);

          while (sizeKb >= MAX_NIB_PHOTO_KB && q > 0.4) {
            q = Math.max(0.38, Number((q - 0.08).toFixed(2)));
            dataUrl = canvas.toDataURL(outputMime, q);
            sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
          }

          const fallbackWidths = [1050, 900, 760, 640];
          for (const targetW of fallbackWidths) {
            if (sizeKb < MAX_NIB_PHOTO_KB || width <= targetW) break;
            const newW = targetW;
            const newH = Math.max(1, Math.round((height * newW) / width));
            canvas.width = newW;
            canvas.height = newH;
            const ctx2 = canvas.getContext('2d');
            if (!ctx2) break;
            ctx2.fillStyle = '#FFFFFF';
            ctx2.fillRect(0, 0, newW, newH);
            ctx2.drawImage(img, 0, 0, newW, newH);
            let q2 = 0.72;
            dataUrl = canvas.toDataURL(outputMime, q2);
            sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
            while (sizeKb >= MAX_NIB_PHOTO_KB && q2 > 0.38) {
              q2 = Math.max(0.36, Number((q2 - 0.08).toFixed(2)));
              dataUrl = canvas.toDataURL(outputMime, q2);
              sizeKb = Math.round(estimateDataUrlBytes(dataUrl) / 1024);
            }
            width = newW;
            height = newH;
          }

          canvas.width = 0;
          canvas.height = 0;
          img.src = '';
          resolve({
            dataUrl,
            sizeKb,
            tipe: 'image',
            fileName: safeName,
          });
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

function toTimestampMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const asNum = Number(val);
    if (Number.isFinite(asNum)) return asNum;
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function sortUmkmByCreatedAt(list: UmkmItem[]): UmkmItem[] {
  return [...list].sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
}

function normalizeProdukList(raw: Record<string, any>): UmkmProdukItem[] {
  if (Array.isArray(raw.produkList) && raw.produkList.length > 0) {
    return raw.produkList
      .slice(0, MAX_UMKM_PRODUCTS)
      .map((p: any) => ({
        nama: String(p?.nama ?? p?.namaProduk ?? '').trim(),
        harga: p?.harga != null ? String(p.harga).trim() : '',
        satuanHarga: p?.satuanHarga != null ? String(p.satuanHarga).trim() : '',
        bahanBaku: p?.bahanBaku != null ? String(p.bahanBaku).trim() : '',
        deskripsiProduk: p?.deskripsiProduk != null ? String(p.deskripsiProduk).trim() : '',
        fotoUrl: p?.fotoUrl ? String(p.fotoUrl).trim() : '',
      }))
      .filter((p) => p.nama || p.fotoUrl);
  }
  return [];
}

function normalizeStatus(rawStatus: unknown): UmkmStatus | undefined {
  if (
    rawStatus === 'pending' ||
    rawStatus === 'approved' ||
    rawStatus === 'hidden' ||
    rawStatus === 'rejected'
  ) {
    return rawStatus;
  }
  return undefined;
}

function normalizeKategoriList(rawList: unknown, primaryJenis: string): string[] {
  const set = new Set<string>();
  const primaryNorm = normalizeJenisProdukLabel(primaryJenis);
  if (primaryNorm) set.add(primaryNorm);
  if (Array.isArray(rawList)) {
    for (const k of rawList) {
      const norm = normalizeJenisProdukLabel(String(k || ''));
      if (norm) set.add(norm);
    }
  }
  return Array.from(set);
}

function normalizeUmkmDoc(docId: string, raw: Record<string, any>): UmkmItem {
  const produkList = normalizeProdukList(raw);
  const firstProd = produkList[0];
  const fotoToko = raw.fotoToko ? String(raw.fotoToko).trim() : '';
  const fotoUrl = raw.fotoUrl
    ? String(raw.fotoUrl).trim()
    : firstProd?.fotoUrl || (raw.fotoFlyerUrl ? String(raw.fotoFlyerUrl).trim() : '');
  const fotoFlyerUrl = raw.fotoFlyerUrl
    ? String(raw.fotoFlyerUrl).trim()
    : fotoToko || fotoUrl || '';
  const primaryJenis = (raw.jenisProduk || 'Kuliner / Makanan & Minuman') as JenisProdukUmkm;
  const baseCount = produkList.length > 0 ? produkList.length : 1;
  const rawJumlah = Number(raw.jumlahProduk);
  const jumlahProduk =
    Number.isFinite(rawJumlah) && rawJumlah >= baseCount ? Math.floor(rawJumlah) : baseCount;

  const item: UmkmItem = {
    id: docId,
    slug: raw.slug ? toSlug(String(raw.slug)) : '',
    namaUmkm: String(raw.namaUmkm ?? ''),
    namaPemilik: String(raw.namaPemilik ?? ''),
    jenisProduk: primaryJenis,
    kategoriList: normalizeKategoriList(raw.kategoriList, primaryJenis),
    statusHalal: normalizeStatusHalal(raw.statusHalal),
    noSertifikatHalal: raw.noSertifikatHalal ? String(raw.noSertifikatHalal).trim() : '',
    fotoSertifikatHalal: raw.fotoSertifikatHalal ? String(raw.fotoSertifikatHalal).trim() : '',
    namaProduk: String(raw.namaProduk ?? firstProd?.nama ?? ''),
    harga: raw.harga != null && String(raw.harga).trim() !== ''
      ? String(raw.harga)
      : firstProd?.harga || '',
    satuanHarga: raw.satuanHarga != null && String(raw.satuanHarga).trim() !== ''
      ? String(raw.satuanHarga).trim()
      : firstProd?.satuanHarga || '',
    lingkungan: String(raw.lingkungan ?? 'Lingkungan I'),
    alamatLengkap: String(raw.alamatLengkap ?? ''),
    nomorWhatsApp: String(raw.nomorWhatsApp ?? ''),
    tautanTokoOnline: raw.tautanTokoOnline ? String(raw.tautanTokoOnline) : '',
    fotoFlyerUrl,
    fotoToko,
    fotoUrl,
    produkList,
    jumlahProduk,
    sumber: raw.sumber ? String(raw.sumber) : '',
    persetujuanPublikasi: raw.persetujuanPublikasi === true,
    approvedBy: raw.approvedBy ? String(raw.approvedBy) : '',
    approvedAt: raw.approvedAt ? String(raw.approvedAt) : '',
    isVisible: raw.isVisible !== false,
    hasKtp: raw.hasKtp === true,
    statusNib: normalizeStatusNib(raw.statusNib),
    setujuSyaratNib: raw.setujuSyaratNib === true,
    nomorNib: raw.nomorNib ? String(raw.nomorNib).replace(/\D/g, '').slice(0, 13) : '',
    hasDokumenNib: raw.hasDokumenNib === true,
    tayangAt: raw.tayangAt ? String(raw.tayangAt).trim() : '',
    batasWaktuNib: raw.batasWaktuNib ? String(raw.batasWaktuNib).trim() : '',
    pinHash: raw.pinHash ? String(raw.pinHash).trim() : '',
    createdByUid: raw.createdByUid ? String(raw.createdByUid).trim() : '',
    didaftarkanOleh: raw.didaftarkanOleh ? String(raw.didaftarkanOleh).trim() : '',
    didaftarkanOlehRole: raw.didaftarkanOlehRole ? String(raw.didaftarkanOlehRole).trim() : '',
    didaftarkanOlehLingkungan: raw.didaftarkanOlehLingkungan
      ? String(raw.didaftarkanOlehLingkungan).trim()
      : '',
    createdAt: raw.createdAt ? String(raw.createdAt) : '',
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : '',
  };

  const parsedStatus = normalizeStatus(raw.status);
  if (parsedStatus) {
    item.status = parsedStatus;
  }

  return item;
}

/**
 * Apakah UMKM boleh tampil di katalog publik `/umkm`?
 * Hanya status === "approved" ATAU data lama yang belum memiliki field status (dan bukan disembunyikan
 * serta tidak melewati masa tenggang NIB 90 hari bagi pendaftar statusNib === "belum").
 */
export function isUmkmApprovedForPublic(item: UmkmItem): boolean {
  if (item.status === 'hidden' || item.status === 'pending' || item.status === 'rejected') {
    return false;
  }
  if (item.isVisible === false) return false;
  if (isUmkmFrozenByNib(item)) return false;
  return true;
}

export function isUmkmPending(item: UmkmItem): boolean {
  return item.status === 'pending';
}

export function isUmkmHidden(item: UmkmItem): boolean {
  if (item.status === 'hidden') return true;
  if ((!item.status || item.status === 'approved') && item.isVisible === false) return true;
  return false;
}

export function isUmkmApprovedTab(item: UmkmItem): boolean {
  if (isUmkmPending(item) || isUmkmHidden(item) || item.status === 'rejected') return false;
  return !item.status || item.status === 'approved';
}

/**
 * Cocokkan apakah sebuah dokumen UMKM didaftarkan oleh akun Kepling tertentu.
 * Memprioritaskan kecocokan `createdByUid === kepling.id`, dengan fallback aman untuk
 * dokumen tanpa `createdByUid` berdasarkan `didaftarkanOlehRole === 'kepling'` & lingkungan.
 */
export function isUmkmRegisteredByKepling(
  item: UmkmItem,
  kepling: { id?: string; lingkungan?: string }
): boolean {
  const uid = String(kepling.id || '').trim();
  const itemUid = String(item.createdByUid || '').trim();
  if (uid && itemUid) {
    return itemUid === uid;
  }
  const role = String(item.didaftarkanOlehRole || '').trim().toLowerCase();
  if (role !== 'kepling') return false;
  const targetLing = String(kepling.lingkungan || '').trim().toLowerCase();
  const itemLing = String(item.didaftarkanOlehLingkungan || '').trim().toLowerCase();
  return Boolean(targetLing && itemLing && itemLing === targetLing);
}

/**
 * Ambil daftar produk yang tersimpan langsung pada dokumen induk toko (`produkList` / data lama 1 produk).
 */
export function getUmkmProducts(item: UmkmItem): UmkmProdukItem[] {
  if (Array.isArray(item.produkList) && item.produkList.length > 0) {
    const cleaned = item.produkList
      .map((p) => ({
        nama: String(p?.nama || '').trim(),
        harga: String(p?.harga || '').trim(),
        satuanHarga: String(p?.satuanHarga || '').trim(),
        bahanBaku: String(p?.bahanBaku || '').trim(),
        deskripsiProduk: String(p?.deskripsiProduk || '').trim(),
        fotoUrl: String(p?.fotoUrl || '').trim(),
        jenisProduk: p?.jenisProduk ? String(p.jenisProduk).trim() : undefined,
        statusHalal: p?.statusHalal ? normalizeStatusHalal(p.statusHalal) : undefined,
      }))
      .filter((p) => p.nama || p.fotoUrl);
    if (cleaned.length > 0) return cleaned;
  }
  return [
    {
      nama: item.namaProduk || item.namaUmkm,
      harga: item.harga || '',
      satuanHarga: item.satuanHarga || '',
      bahanBaku: '',
      deskripsiProduk: '',
      fotoUrl: item.fotoUrl || item.fotoFlyerUrl || item.fotoToko || '',
    },
  ];
}

export function getUmkmTotalProductCount(item: UmkmItem): number {
  const baseCount = getUmkmProducts(item).length;
  const storedCount = Number(item.jumlahProduk);
  if (Number.isFinite(storedCount) && storedCount >= baseCount) {
    return Math.floor(storedCount);
  }
  return baseCount;
}

export function getCombinedStoreProducts(
  store: UmkmItem,
  extraProducts: UmkmProdukItem[]
): UmkmProdukItem[] {
  const base = getUmkmProducts(store);
  if (!extraProducts || extraProducts.length === 0) return base;
  return [...base, ...extraProducts];
}

export function getUmkmCoverPhoto(item: UmkmItem): string {
  if (item.fotoToko && item.fotoToko.trim()) return item.fotoToko.trim();
  const prods = getUmkmProducts(item);
  if (prods[0]?.fotoUrl) return prods[0].fotoUrl;
  return item.fotoFlyerUrl || item.fotoUrl || '';
}

function parseNumericPrice(hargaStr?: string): number | null {
  if (!hargaStr) return null;
  const digits = hargaStr.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function getUmkmDisplayPrice(item: UmkmItem): string {
  const prods = getUmkmProducts(item);
  const priced = prods
    .map((p) => ({
      raw: p.harga,
      satuanHarga: p.satuanHarga || '',
      num: parseNumericPrice(p.harga),
    }))
    .filter((x) => x.num !== null) as { raw: string; satuanHarga: string; num: number }[];

  if (priced.length === 0) {
    return formatHargaProduk(item.harga, item.satuanHarga);
  }
  if (prods.length === 1 || priced.length === 1) {
    return formatHargaProduk(priced[0].raw, priced[0].satuanHarga);
  }
  const minItem = priced.reduce((best, curr) => (curr.num < best.num ? curr : best), priced[0]);
  const unitDisplay = formatSatuanHargaDisplay(minItem.satuanHarga);
  return `Mulai Rp ${minItem.num.toLocaleString('id-ID')}${unitDisplay ? ` / ${unitDisplay}` : ''}`;
}

function buildSafeUmkmPayload(item: UmkmItem, docIdForField: string): Record<string, any> {
  const nowIso = new Date().toISOString();
  const cleanedProducts: UmkmProdukItem[] = (Array.isArray(item.produkList) ? item.produkList : [])
    .slice(0, MAX_UMKM_PRODUCTS)
    .map((p) => ({
      nama: String(p?.nama ?? '').trim(),
      harga: String(p?.harga ?? '').trim(),
      satuanHarga: String(p?.satuanHarga ?? '').trim(),
      bahanBaku: String(p?.bahanBaku ?? '').trim().slice(0, 200),
      deskripsiProduk: String(p?.deskripsiProduk ?? '').trim().slice(0, 250),
      fotoUrl: String(p?.fotoUrl ?? '').trim(),
    }))
    .filter((p) => p.nama || p.fotoUrl);

  const firstProd = cleanedProducts[0];
  const resolvedNamaProduk = String(firstProd?.nama || item.namaProduk || '').trim();
  const resolvedHarga = String(firstProd?.harga ?? item.harga ?? '').trim();
  const resolvedSatuanHarga = String(firstProd?.satuanHarga ?? item.satuanHarga ?? '').trim();
  const resolvedFotoToko = String(item.fotoToko ?? '').trim();
  const resolvedFotoUrl = String(firstProd?.fotoUrl || item.fotoUrl || item.fotoFlyerUrl || '').trim();
  const resolvedFotoFlyerUrl = String(
    resolvedFotoToko || resolvedFotoUrl || item.fotoFlyerUrl || ''
  ).trim();

  const resolvedStatus: UmkmStatus =
    item.status === 'pending' ||
    item.status === 'approved' ||
    item.status === 'hidden' ||
    item.status === 'rejected'
      ? item.status
      : 'approved';

  const resolvedJenis = String(item.jenisProduk || 'Kuliner / Makanan & Minuman').trim();
  const resolvedKategoriList = normalizeKategoriList(item.kategoriList, resolvedJenis);
  const baseProdCount = cleanedProducts.length > 0 ? cleanedProducts.length : 1;
  const resolvedJumlahProduk =
    typeof item.jumlahProduk === 'number' && item.jumlahProduk >= baseProdCount
      ? Math.floor(item.jumlahProduk)
      : baseProdCount;

  const isKuliner = isKulinerCategory(resolvedJenis);
  const resolvedStatusHalal = isKuliner ? normalizeStatusHalal(item.statusHalal) : '';

  const resolvedNamaUmkm = String(item.namaUmkm ?? '').trim();
  const resolvedSlug = toSlug(item.slug || resolvedNamaUmkm);

  return sanitizeFirestorePayload({
    id: docIdForField,
    slug: resolvedSlug,
    namaUmkm: resolvedNamaUmkm,
    namaPemilik: String(item.namaPemilik ?? '').trim(),
    jenisProduk: resolvedJenis,
    kategoriList: resolvedKategoriList,
    statusHalal: resolvedStatusHalal,
    noSertifikatHalal:
      resolvedStatusHalal === 'halal' && item.noSertifikatHalal
        ? String(item.noSertifikatHalal).trim()
        : '',
    fotoSertifikatHalal:
      resolvedStatusHalal === 'halal' && item.fotoSertifikatHalal
        ? String(item.fotoSertifikatHalal).trim()
        : '',
    namaProduk: resolvedNamaProduk,
    harga: resolvedHarga,
    satuanHarga: resolvedSatuanHarga,
    lingkungan: String(item.lingkungan ?? 'Lingkungan I').trim(),
    alamatLengkap: String(item.alamatLengkap ?? '').trim(),
    nomorWhatsApp: normalizeWhatsAppNumber(String(item.nomorWhatsApp ?? '')),
    tautanTokoOnline: item.tautanTokoOnline ? String(item.tautanTokoOnline).trim() : '',
    fotoToko: resolvedFotoToko,
    fotoUrl: resolvedFotoUrl,
    fotoFlyerUrl: resolvedFotoFlyerUrl,
    produkList: cleanedProducts,
    jumlahProduk: resolvedJumlahProduk,
    status: resolvedStatus,
    sumber: item.sumber ? String(item.sumber).trim() : '',
    persetujuanPublikasi: item.persetujuanPublikasi === true,
    approvedBy: item.approvedBy ? String(item.approvedBy).trim() : '',
    approvedAt: item.approvedAt ? String(item.approvedAt).trim() : '',
    isVisible: resolvedStatus === 'approved' ? item.isVisible !== false : false,
    hasKtp: item.hasKtp === true,
    statusNib: normalizeStatusNib(item.statusNib),
    setujuSyaratNib: item.setujuSyaratNib === true,
    nomorNib: item.nomorNib ? String(item.nomorNib).replace(/\D/g, '').slice(0, 13) : '',
    hasDokumenNib: item.hasDokumenNib === true,
    tayangAt: item.tayangAt ? String(item.tayangAt).trim() : '',
    batasWaktuNib:
      normalizeStatusNib(item.statusNib) === 'sudah'
        ? ''
        : item.batasWaktuNib
        ? String(item.batasWaktuNib).trim()
        : '',
    pinHash: item.pinHash ? String(item.pinHash).trim() : '',
    createdByUid: item.createdByUid ? String(item.createdByUid).trim() : '',
    didaftarkanOleh: item.didaftarkanOleh ? String(item.didaftarkanOleh).trim() : '',
    didaftarkanOlehRole: item.didaftarkanOlehRole ? String(item.didaftarkanOlehRole).trim() : '',
    didaftarkanOlehLingkungan: item.didaftarkanOlehLingkungan
      ? String(item.didaftarkanOlehLingkungan).trim()
      : '',
    createdAt: item.createdAt ? String(item.createdAt) : nowIso,
    updatedAt: nowIso,
  });
}

export async function fetchAllUmkmItems(): Promise<UmkmItem[]> {
  if (!db) {
    throw {
      code: 'firestore-unavailable',
      message: 'Koneksi Cloud Firestore belum tersedia.',
    };
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw {
      code: 'resource-exhausted',
      message: 'Kuota harian Firestore sedang jeda (cooldown).',
    };
  }
  try {
    const snap = await getDocs(collection(db, UMKM_COLLECTION));
    const list: UmkmItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data) list.push(normalizeUmkmDoc(d.id, data));
    });
    return sortUmkmByCreatedAt(list);
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('fetchAllUmkmItems error:', err);
    throw err;
  }
}

export async function findApprovedUmkmBySlug(slugParam: string): Promise<UmkmItem | null> {
  if (!slugParam || !toSlug(slugParam)) return null;
  try {
    const all = await fetchAllUmkmItems();
    const approved = all.filter(isUmkmApprovedForPublic);
    return approved.find((item) => matchesUmkmSlug(item, slugParam)) || null;
  } catch {
    return null;
  }
}

export function subscribeUmkmItems(
  onUpdate: (items: UmkmItem[]) => void,
  onError?: (err: any) => void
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
    const unsub = onSnapshot(
      collection(db, UMKM_COLLECTION),
      (snap) => {
        const list: UmkmItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data) list.push(normalizeUmkmDoc(d.id, data));
        });
        onUpdate(sortUmkmByCreatedAt(list));
      },
      (err) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        console.error('subscribeUmkmItems error:', err);
        onError?.(err);
      }
    );
    return unsub;
  } catch (err) {
    console.error('subscribeUmkmItems init error:', err);
    onError?.(err);
    return () => {};
  }
}

export interface PaginatedUmkmSnapshot {
  items: UmkmItem[];
  hasMore: boolean;
}

/**
 * Langganan real-time berpaginasi khusus Portal UMKM publik (`/umkm`).
 * Hanya mengambil daftar dokumen induk toko dengan `limit(...)` tanpa membaca sub-koleksi `produk`.
 */
export function subscribeUmkmItemsPaginated(
  pageLimit: number,
  onUpdate: (result: PaginatedUmkmSnapshot) => void,
  onError?: (err: any) => void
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
  const safeLimit = Math.max(UMKM_PUBLIC_PAGE_SIZE, Math.floor(pageLimit || UMKM_PUBLIC_PAGE_SIZE));
  try {
    const q = query(collection(db, UMKM_COLLECTION), limit(safeLimit + 1));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rawDocs: UmkmItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data) rawDocs.push(normalizeUmkmDoc(d.id, data));
        });
        const hasMore = rawDocs.length > safeLimit;
        const pageSlice = hasMore ? rawDocs.slice(0, safeLimit) : rawDocs;
        const approved = sortUmkmByCreatedAt(pageSlice.filter(isUmkmApprovedForPublic));
        onUpdate({ items: approved, hasMore });
      },
      (err) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        console.error('subscribeUmkmItemsPaginated error:', err);
        onError?.(err);
      }
    );
    return unsub;
  } catch (err) {
    console.error('subscribeUmkmItemsPaginated init error:', err);
    onError?.(err);
    return () => {};
  }
}

export interface UmkmMutationResult {
  success: boolean;
  id?: string;
  error?: { code?: string; message?: string };
}

export async function saveUmkmItemServer(
  item: UmkmItem,
  isNew: boolean = false
): Promise<UmkmMutationResult> {
  if (!db) {
    return {
      success: false,
      error: {
        code: 'firestore-unavailable',
        message: 'Koneksi Cloud Firestore belum tersedia. Data belum tersimpan ke server.',
      },
    };
  }
  if (isFirestoreQuotaCooldownActive()) {
    return {
      success: false,
      error: {
        code: 'resource-exhausted',
        message: 'Kuota harian Firestore sedang jeda (cooldown). Data belum tersimpan ke server.',
      },
    };
  }

  try {
    const generatedId =
      item.id?.trim() || `umkm_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const payload = buildSafeUmkmPayload(item, isNew ? generatedId : item.id.trim());

    const payloadBytes = estimateUtf8Bytes(payload);
    if (payloadBytes > MAX_UMKM_DOC_BYTES) {
      return {
        success: false,
        error: {
          code: 'invalid-argument',
          message: `Total ukuran data dan foto (${Math.round(
            payloadBytes / 1024
          )} KB) mendekati batas 1 MB Firestore. Silakan kurangi jumlah foto atau unggah ulang foto berukuran lebih kecil.`,
        },
      };
    }

    if (isNew || !item.id?.trim()) {
      const docRef = await addDoc(collection(db, UMKM_COLLECTION), payload);
      return { success: true, id: docRef.id };
    } else {
      const targetId = item.id.trim();
      const ref = doc(db, UMKM_COLLECTION, targetId);
      await updateDoc(ref, payload);
      return { success: true, id: targetId };
    }
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('saveUmkmItemServer error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export async function saveUmkmKtpPrivat(params: {
  tokoId: string;
  namaToko: string;
  namaPemilik: string;
  fotoKtp: string;
  dokumenNib?: string;
  dokumenNibTipe?: 'image' | 'pdf' | '';
  dokumenNibNama?: string;
}): Promise<UmkmMutationResult> {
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
  const cleanId = params.tokoId?.trim();
  if (!cleanId || (!params.fotoKtp && !params.dokumenNib)) {
    return {
      success: false,
      error: {
        code: 'invalid-argument',
        message: 'ID toko atau dokumen verifikasi tidak valid.',
      },
    };
  }

  try {
    const ref = doc(db, UMKM_KTP_COLLECTION, cleanId);
    const payload: Record<string, any> = {
      tokoId: cleanId,
      namaToko: String(params.namaToko || '').trim(),
      namaPemilik: String(params.namaPemilik || '').trim(),
      uploadedAt: serverTimestamp(),
    };
    if (params.fotoKtp) {
      payload.fotoKtp = params.fotoKtp;
    }
    if (params.dokumenNib) {
      payload.dokumenNib = params.dokumenNib;
      payload.dokumenNibTipe = params.dokumenNibTipe === 'pdf' ? 'pdf' : 'image';
      payload.dokumenNibNama = String(params.dokumenNibNama || '').trim();
    }
    await setDoc(ref, sanitizeFirestorePayload(payload), { merge: true });
    return { success: true, id: cleanId };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('saveUmkmKtpPrivat error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export async function fetchUmkmKtpPrivat(tokoId: string): Promise<{
  success: boolean;
  data?: UmkmKtpPrivatRecord | null;
  error?: { code?: string; message?: string };
}> {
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
  const cleanId = tokoId?.trim();
  if (!cleanId) {
    return {
      success: false,
      error: { code: 'invalid-argument', message: 'ID toko tidak valid.' },
    };
  }

  try {
    const snap = await getDoc(doc(db, UMKM_KTP_COLLECTION, cleanId));
    if (!snap.exists()) {
      return { success: true, data: null };
    }
    const raw = snap.data() || {};
    const rawNib = String(raw.dokumenNib || '');
    const rawNibTipe =
      raw.dokumenNibTipe === 'pdf' || rawNib.startsWith('data:application/pdf')
        ? 'pdf'
        : rawNib
        ? 'image'
        : '';
    return {
      success: true,
      data: {
        tokoId: String(raw.tokoId || cleanId),
        namaToko: String(raw.namaToko || ''),
        namaPemilik: String(raw.namaPemilik || ''),
        fotoKtp: String(raw.fotoKtp || ''),
        dokumenNib: rawNib,
        dokumenNibTipe: rawNibTipe,
        dokumenNibNama: String(raw.dokumenNibNama || '').trim(),
        pinPlain: raw.pinPlain ? String(raw.pinPlain).trim() : '',
        uploadedAt: raw.uploadedAt,
      },
    };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('fetchUmkmKtpPrivat error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

/**
 * Ambil seluruh PIN kelola UMKM dari koleksi privat `umkm_ktp_privat` (khusus Dashboard Lurah).
 */
export async function fetchAllUmkmPinsPrivat(): Promise<Record<string, string>> {
  if (!db || isFirestoreQuotaCooldownActive()) return {};
  try {
    const snap = await getDocs(collection(db, UMKM_KTP_COLLECTION));
    const pinMap: Record<string, string> = {};
    snap.forEach((d) => {
      const raw = d.data();
      if (raw && raw.pinPlain) {
        pinMap[d.id] = String(raw.pinPlain).trim();
      }
    });
    return pinMap;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('fetchAllUmkmPinsPrivat error:', err);
    return {};
  }
}

/**
 * Buat atau reset PIN 6 digit pemilik toko:
 * - Simpan hanya `pinHash` (SHA-256) di dokumen publik `umkm_mangga/{tokoId}`
 * - Simpan `pinPlain` hanya di dokumen privat `umkm_ktp_privat/{tokoId}` dengan `{ merge: true }`
 */
export async function generateAndSaveUmkmPin(
  store: Pick<UmkmItem, 'id' | 'namaUmkm' | 'namaPemilik' | 'nomorWhatsApp'>
): Promise<{
  success: boolean;
  pinPlain?: string;
  pinHash?: string;
  error?: { code?: string; message?: string };
}> {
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
  const cleanId = store.id?.trim();
  if (!cleanId) {
    return {
      success: false,
      error: { code: 'invalid-argument', message: 'ID toko tidak valid.' },
    };
  }
  const normalizedWa = normalizeWaNumber(store.nomorWhatsApp);
  if (!normalizedWa) {
    return {
      success: false,
      error: {
        code: 'invalid-argument',
        message: 'Nomor WhatsApp pemilik belum terdaftar sehingga PIN tidak dapat dibuat.',
      },
    };
  }

  try {
    const pin = generateRandomPin6();
    const pinHash = await hashPin(normalizedWa, pin);
    const nowIso = new Date().toISOString();

    await updateDoc(
      doc(db, UMKM_COLLECTION, cleanId),
      sanitizeFirestorePayload({
        pinHash,
        updatedAt: nowIso,
      })
    );

    await setDoc(
      doc(db, UMKM_KTP_COLLECTION, cleanId),
      sanitizeFirestorePayload({
        tokoId: cleanId,
        namaToko: String(store.namaUmkm || '').trim(),
        namaPemilik: String(store.namaPemilik || '').trim(),
        pinPlain: pin,
      }),
      { merge: true }
    );

    return { success: true, pinPlain: pin, pinHash };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('generateAndSaveUmkmPin error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export async function deleteUmkmKtpPrivat(tokoId: string): Promise<UmkmMutationResult> {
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
  const cleanId = tokoId?.trim();
  if (!cleanId) {
    return {
      success: false,
      error: { code: 'invalid-argument', message: 'ID toko tidak valid.' },
    };
  }

  try {
    const ktpRef = doc(db, UMKM_KTP_COLLECTION, cleanId);
    const existingSnap = await getDoc(ktpRef);
    const existingData = existingSnap.exists() ? existingSnap.data() || {} : {};
    const existingPin = String(existingData.pinPlain || '').trim();
    const existingNib = String(existingData.dokumenNib || '').trim();

    if (existingPin || existingNib) {
      await setDoc(ktpRef, { fotoKtp: '' }, { merge: true });
    } else {
      await deleteDoc(ktpRef);
    }

    await updateDoc(doc(db, UMKM_COLLECTION, cleanId), {
      hasKtp: false,
      updatedAt: new Date().toISOString(),
    });
    return { success: true, id: cleanId };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('deleteUmkmKtpPrivat error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export async function deleteUmkmNibPrivat(tokoId: string): Promise<UmkmMutationResult> {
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
  const cleanId = tokoId?.trim();
  if (!cleanId) {
    return {
      success: false,
      error: { code: 'invalid-argument', message: 'ID toko tidak valid.' },
    };
  }

  try {
    const ktpRef = doc(db, UMKM_KTP_COLLECTION, cleanId);
    const existingSnap = await getDoc(ktpRef);
    const existingData = existingSnap.exists() ? existingSnap.data() || {} : {};
    const existingPin = String(existingData.pinPlain || '').trim();
    const existingKtp = String(existingData.fotoKtp || '').trim();

    if (existingPin || existingKtp) {
      await setDoc(
        ktpRef,
        {
          dokumenNib: '',
          dokumenNibTipe: '',
          dokumenNibNama: '',
        },
        { merge: true }
      );
    } else {
      await deleteDoc(ktpRef);
    }

    await updateDoc(doc(db, UMKM_COLLECTION, cleanId), {
      hasDokumenNib: false,
      updatedAt: new Date().toISOString(),
    });
    return { success: true, id: cleanId };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('deleteUmkmNibPrivat error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export async function updateUmkmStatusServer(
  id: string,
  status: UmkmStatus,
  approverName?: string,
  options?: {
    currentItem?: Pick<UmkmItem, 'statusNib' | 'tayangAt' | 'batasWaktuNib'>;
  }
): Promise<UmkmMutationResult> {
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
        message: 'ID dokumen UMKM tidak valid.',
      },
    };
  }

  try {
    const nowIso = new Date().toISOString();
    const patchRaw: Record<string, any> = {
      status,
      isVisible: status === 'approved',
      approvedBy: status === 'approved' ? String(approverName || 'Lurah Kelurahan Mangga').trim() : '',
      approvedAt: status === 'approved' ? nowIso : '',
      updatedAt: nowIso,
    };

    if (status === 'approved' && options?.currentItem) {
      const nibStatus = normalizeStatusNib(options.currentItem.statusNib);
      if (nibStatus === 'belum') {
        const effectiveTayangAt = String(options.currentItem.tayangAt || '').trim() || nowIso;
        const effectiveBatas =
          String(options.currentItem.batasWaktuNib || '').trim() ||
          computeBatasWaktuNib(effectiveTayangAt);
        patchRaw.tayangAt = effectiveTayangAt;
        patchRaw.batasWaktuNib = effectiveBatas;
      } else if (nibStatus === 'sudah') {
        patchRaw.tayangAt = String(options.currentItem.tayangAt || '').trim() || nowIso;
        patchRaw.batasWaktuNib = '';
      }
    }

    const patch = sanitizeFirestorePayload(patchRaw);
    const ref = doc(db, UMKM_COLLECTION, id.trim());
    await updateDoc(ref, patch);
    return { success: true, id: id.trim() };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('updateUmkmStatusServer error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export async function deleteUmkmItemServer(id: string): Promise<UmkmMutationResult> {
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
        message: 'ID dokumen UMKM tidak valid.',
      },
    };
  }

  try {
    const targetId = id.trim();
    // Bersihkan dokumen sub-koleksi produk (jika ada) agar tidak menyisakan yatim
    try {
      const subSnap = await getDocs(collection(db, UMKM_COLLECTION, targetId, 'produk'));
      for (const subDoc of subSnap.docs) {
        await deleteDoc(doc(db, UMKM_COLLECTION, targetId, 'produk', subDoc.id));
      }
    } catch (subErr) {
      console.warn('Subcollection cleanup warning:', subErr);
    }

    try {
      await deleteDoc(doc(db, UMKM_KTP_COLLECTION, targetId));
    } catch (ktpErr) {
      console.warn('KTP privat cleanup warning:', ktpErr);
    }

    const ref = doc(db, UMKM_COLLECTION, targetId);
    await deleteDoc(ref);
    return { success: true, id: targetId };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('deleteUmkmItemServer error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

/**
 * Ambil produk tambahan dari sub-koleksi `umkm_mangga/{tokoId}/produk`.
 */
export async function fetchStoreExtraProducts(tokoId: string): Promise<UmkmProdukItem[]> {
  if (!db || !tokoId?.trim() || isFirestoreQuotaCooldownActive()) return [];
  try {
    const snap = await getDocs(collection(db, UMKM_COLLECTION, tokoId.trim(), 'produk'));
    const list: UmkmProdukItem[] = [];
    snap.forEach((d) => {
      const raw = d.data();
      if (raw) {
        list.push({
          id: d.id,
          nama: String(raw.nama ?? '').trim(),
          harga: raw.harga != null ? String(raw.harga).trim() : '',
          satuanHarga: raw.satuanHarga != null ? String(raw.satuanHarga).trim() : '',
          bahanBaku: raw.bahanBaku != null ? String(raw.bahanBaku).trim() : '',
          deskripsiProduk: raw.deskripsiProduk != null ? String(raw.deskripsiProduk).trim() : '',
          fotoUrl: raw.fotoUrl ? String(raw.fotoUrl).trim() : '',
          jenisProduk: raw.jenisProduk ? String(raw.jenisProduk).trim() : '',
          statusHalal: normalizeStatusHalal(raw.statusHalal),
          createdAt: raw.createdAt ? String(raw.createdAt) : '',
          fromSubcollection: true,
        });
      }
    });
    return list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt));
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('fetchStoreExtraProducts error:', err);
    return [];
  }
}

/**
 * Berlangganan real-time produk tambahan dari sub-koleksi `umkm_mangga/{tokoId}/produk`.
 */
export function subscribeStoreExtraProducts(
  tokoId: string,
  onUpdate: (products: UmkmProdukItem[]) => void,
  onError?: (err: any) => void
): () => void {
  if (!db || !tokoId?.trim() || isFirestoreQuotaCooldownActive()) {
    onUpdate([]);
    return () => {};
  }
  try {
    const unsub = onSnapshot(
      collection(db, UMKM_COLLECTION, tokoId.trim(), 'produk'),
      (snap) => {
        const list: UmkmProdukItem[] = [];
        snap.forEach((d) => {
          const raw = d.data();
          if (raw) {
            list.push({
              id: d.id,
              nama: String(raw.nama ?? '').trim(),
              harga: raw.harga != null ? String(raw.harga).trim() : '',
              satuanHarga: raw.satuanHarga != null ? String(raw.satuanHarga).trim() : '',
              bahanBaku: raw.bahanBaku != null ? String(raw.bahanBaku).trim() : '',
              deskripsiProduk: raw.deskripsiProduk != null ? String(raw.deskripsiProduk).trim() : '',
              fotoUrl: raw.fotoUrl ? String(raw.fotoUrl).trim() : '',
              jenisProduk: raw.jenisProduk ? String(raw.jenisProduk).trim() : '',
              statusHalal: normalizeStatusHalal(raw.statusHalal),
              createdAt: raw.createdAt ? String(raw.createdAt) : '',
              fromSubcollection: true,
            });
          }
        });
        list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt));
        onUpdate(list);
      },
      (err) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        console.error('subscribeStoreExtraProducts error:', err);
        onError?.(err);
      }
    );
    return unsub;
  } catch (err) {
    console.error('subscribeStoreExtraProducts init error:', err);
    onError?.(err);
    return () => {};
  }
}

export interface DuplicateMatchInfo {
  store: UmkmItem;
  matchedByWa: boolean;
  matchedByName: boolean;
}

function normalizeStoreNameForMatch(name?: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Deteksi otomatis di tab "Menunggu Verifikasi":
 * cocokkan Nomor WhatsApp (`62...`) atau Nama UMKM pendaftar `pending` dengan toko berstatus `approved`.
 */
export function findMatchingApprovedStore(
  pendingItem: UmkmItem,
  approvedStores: UmkmItem[]
): DuplicateMatchInfo | null {
  const pendingWa = normalizeWhatsAppNumber(pendingItem.nomorWhatsApp);
  const pendingName = normalizeStoreNameForMatch(pendingItem.namaUmkm);

  for (const store of approvedStores) {
    if (store.id === pendingItem.id) continue;
    const storeWa = normalizeWhatsAppNumber(store.nomorWhatsApp);
    const storeName = normalizeStoreNameForMatch(store.namaUmkm);
    const matchedByWa = Boolean(pendingWa && storeWa && pendingWa === storeWa);
    const matchedByName = Boolean(pendingName && storeName && pendingName === storeName);
    if (matchedByWa || matchedByName) {
      return { store, matchedByWa, matchedByName };
    }
  }
  return null;
}

/**
 * Gabungkan semua produk pendaftar `pending` (tanpa batas jumlah & lintas jenis produk)
 * ke sub-koleksi `umkm_mangga/{tokoLamaId}/produk`, perbarui `jumlahProduk` dan `kategoriList`
 * toko lama, lalu hapus dokumen `pending`.
 */
export async function mergePendingProductsToExistingStore(
  pendingItem: UmkmItem,
  targetStore: UmkmItem
): Promise<UmkmMutationResult> {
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
    const pendingBaseProducts = getUmkmProducts(pendingItem);
    const pendingExtraProducts = await fetchStoreExtraProducts(pendingItem.id);
    const allPendingProducts = [...pendingBaseProducts, ...pendingExtraProducts];

    const subColRef = collection(db, UMKM_COLLECTION, targetStore.id, 'produk');
    for (const prod of allPendingProducts) {
      const subPayload = sanitizeFirestorePayload({
        nama: String(prod.nama || pendingItem.namaUmkm).trim(),
        harga: String(prod.harga || '').trim(),
        satuanHarga: String(prod.satuanHarga || '').trim(),
        bahanBaku: String(prod.bahanBaku || '').trim().slice(0, 200),
        deskripsiProduk: String(prod.deskripsiProduk || '').trim().slice(0, 250),
        jenisProduk: normalizeJenisProdukLabel(prod.jenisProduk || pendingItem.jenisProduk),
        statusHalal: normalizeStatusHalal(prod.statusHalal ?? pendingItem.statusHalal),
        fotoUrl: String(prod.fotoUrl || '').trim(),
        createdAt: nowIso,
      });
      await addDoc(subColRef, subPayload);
    }

    // Hitung ulang total produk aktual (produkList toko lama + seluruh dokumen sub-koleksi)
    const updatedExtraSnap = await getDocs(subColRef);
    const baseCount = getUmkmProducts(targetStore).length;
    const totalProduk = baseCount + updatedExtraSnap.size;

    const mergedCategories = Array.from(
      new Set<string>([
        ...normalizeKategoriList(targetStore.kategoriList, targetStore.jenisProduk),
        ...normalizeKategoriList(pendingItem.kategoriList, pendingItem.jenisProduk),
      ])
    );

    const targetRef = doc(db, UMKM_COLLECTION, targetStore.id);
    await updateDoc(
      targetRef,
      sanitizeFirestorePayload({
        jumlahProduk: totalProduk,
        kategoriList: mergedCategories,
        updatedAt: nowIso,
      })
    );

    // Hapus dokumen pending beserta sub-koleksinya jika ada
    await deleteUmkmItemServer(pendingItem.id);

    return { success: true, id: targetStore.id };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('mergePendingProductsToExistingStore error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

/**
 * Ganti profil dan data produk induk toko lama dengan data terbaru dari pendaftar `pending`
 * (status toko lama tetap `approved`), lalu hapus dokumen `pending`.
 */
export async function replaceExistingStoreWithPending(
  pendingItem: UmkmItem,
  targetStore: UmkmItem,
  approverName?: string
): Promise<UmkmMutationResult> {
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
    const existingExtraSnap = await getDocs(
      collection(db, UMKM_COLLECTION, targetStore.id, 'produk')
    );
    const newBaseProducts = getUmkmProducts(pendingItem);
    const totalProduk = newBaseProducts.length + existingExtraSnap.size;

    const existingExtraCats: string[] = [];
    existingExtraSnap.forEach((d) => {
      const jp = d.data()?.jenisProduk;
      if (jp) existingExtraCats.push(String(jp));
    });
    const nextKategoriList = normalizeKategoriList(
      [...existingExtraCats, ...(pendingItem.kategoriList || [])],
      pendingItem.jenisProduk
    );

    const updatedStore: UmkmItem = {
      ...pendingItem,
      id: targetStore.id,
      kategoriList: nextKategoriList,
      jumlahProduk: totalProduk,
      status: 'approved',
      isVisible: true,
      approvedBy: targetStore.approvedBy || approverName || 'Lurah Kelurahan Mangga',
      approvedAt: targetStore.approvedAt || nowIso,
      createdAt: targetStore.createdAt || pendingItem.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const saveRes = await saveUmkmItemServer(updatedStore, false);
    if (!saveRes.success) return saveRes;

    await deleteUmkmItemServer(pendingItem.id);
    return { success: true, id: targetStore.id };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('replaceExistingStoreWithPending error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

export interface StoreLinkInfo {
  url: string;
  label: string;
  color: string;
  iconType: 'shopee' | 'tokopedia' | 'tiktok' | 'lazada' | 'food' | 'instagram' | 'facebook' | 'web';
}

export function parseStoreLink(rawInput: string): StoreLinkInfo {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { url: '', label: 'Toko Online', color: '#0F766E', iconType: 'web' };
  }

  const lower = trimmed.toLowerCase();

  // 1. Instagram detection (instagram.com, ig.me, @username, ig: username, instagram: username)
  if (
    lower.includes('instagram.com') ||
    lower.includes('ig.me') ||
    trimmed.startsWith('@') ||
    lower.startsWith('ig:') ||
    lower.startsWith('ig ') ||
    lower.startsWith('instagram:')
  ) {
    if (lower.includes('instagram.com/') || lower.includes('ig.me/')) {
      const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
      const cleanUrl = url.split('?')[0];
      const parts = cleanUrl.split('/').filter(Boolean);
      const user = parts[parts.length - 1] || 'kelurahanmangga';
      return {
        url: url.endsWith('/') ? url : `${url}/`,
        label: `@${user.replace(/^@/, '')}`,
        color: '#E1306C',
        iconType: 'instagram',
      };
    }
    const cleanUser =
      trimmed
        .replace(/^instagram:\s*/i, '')
        .replace(/^ig:\s*/i, '')
        .replace(/^ig\s+/i, '')
        .replace(/^@/, '')
        .trim()
        .split(' ')[0] || 'kelurahanmangga';
    return {
      url: `https://www.instagram.com/${cleanUser}/`,
      label: `@${cleanUser}`,
      color: '#E1306C',
      iconType: 'instagram',
    };
  }

  // 2. Facebook detection
  if (lower.includes('facebook.com') || lower.includes('fb.com') || lower.includes('fb.me')) {
    const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    return { url, label: 'Facebook', color: '#1877F2', iconType: 'facebook' };
  }

  // 3. Shopee detection
  if (lower.includes('shopee.co.id') || lower.includes('shp.ee')) {
    const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    return { url, label: 'Shopee', color: '#EE4D2D', iconType: 'shopee' };
  }

  // 4. Tokopedia detection
  if (lower.includes('tokopedia.com') || lower.includes('tokopedia.link')) {
    const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    return { url, label: 'Tokopedia', color: '#03AC0E', iconType: 'tokopedia' };
  }

  // 5. TikTok detection
  if (lower.includes('tiktok.com') || lower.includes('vt.tiktok.com')) {
    const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    return { url, label: 'TikTok Shop', color: '#111827', iconType: 'tiktok' };
  }

  // 6. Lazada detection
  if (lower.includes('lazada.co.id')) {
    const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    return { url, label: 'Lazada', color: '#0F146D', iconType: 'lazada' };
  }

  // 7. Food delivery (GoFood / GrabFood)
  if (
    lower.includes('gofood.co.id') ||
    lower.includes('gofood.link') ||
    lower.includes('grab.com') ||
    lower.includes('food.grab.com') ||
    lower.includes('shopee.co.id/universal')
  ) {
    const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    const label = lower.includes('grab') ? 'GrabFood' : 'GoFood';
    const color = lower.includes('grab') ? '#00B14F' : '#EE2737';
    return { url, label, color, iconType: 'food' };
  }

  // 8. General Web URL
  const finalUrl = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
  return { url: finalUrl, label: 'Toko Online', color: '#0F766E', iconType: 'web' };
}

export function detectMarketplace(url: string): StoreLinkInfo {
  return parseStoreLink(url);
}

/**
 * Normalisasi nomor WhatsApp ke format internasional Indonesia (`62...`):
 * - Hapus seluruh karakter selain angka
 * - Jika diawali `0`, ubah `0` di depan menjadi `62`
 * - Jika diawali `8`, tambahkan `62` di depan
 * - Jika sudah diawali `62`, biarkan tetap `62...`
 */
export function normalizeWaNumber(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function normalizeWhatsAppNumber(phone: string): string {
  return normalizeWaNumber(phone);
}

export function formatWhatsAppLink(phone: string, umkmName: string, productName?: string): string {
  const clean = normalizeWhatsAppNumber(phone);
  if (!clean) return '';
  const text = productName
    ? `Halo ${umkmName}, saya tertarik memesan ${productName} yang saya lihat di Portal UMKM Kelurahan Mangga.`
    : `Halo ${umkmName}, saya melihat toko Anda di Portal UMKM Kelurahan Mangga dan ingin bertanya informasi produk. Terima kasih!`;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

export function formatWhatsAppProductOrderLink(
  phone: string,
  umkmName: string,
  productName: string
): string {
  const clean = normalizeWhatsAppNumber(phone);
  if (!clean) return '';
  const text = `Halo ${umkmName}, saya tertarik memesan ${productName} yang saya lihat di Portal UMKM Kelurahan Mangga.`;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

export const SATUAN_HARGA_JASA_OPTIONS = [
  'per hari',
  'per jam',
  'per paket',
  'per layanan',
] as const;

export const SATUAN_HARGA_NON_JASA_OPTIONS = [
  'per pcs',
  'per porsi',
  'per paket',
  'per kg',
] as const;

export function getSatuanHargaSuggestions(jenisProduk?: string): readonly string[] {
  const normalized = normalizeJenisProdukLabel(jenisProduk).toLowerCase();
  return normalized === 'jasa' ? SATUAN_HARGA_JASA_OPTIONS : SATUAN_HARGA_NON_JASA_OPTIONS;
}

export function formatSatuanHargaDisplay(satuanHarga?: string): string {
  if (!satuanHarga || !satuanHarga.trim()) return '';
  return satuanHarga
    .trim()
    .replace(/^\/\s*/, '')
    .replace(/^per\s+/i, '')
    .trim();
}

export function isSatuanHari(satuanHarga?: string): boolean {
  return Boolean(satuanHarga && satuanHarga.toLowerCase().includes('hari'));
}

export function formatOrderQtyLabel(
  qty: number,
  isJasa: boolean,
  satuanHarga?: string
): string {
  if (isSatuanHari(satuanHarga)) {
    return `${qty} hari`;
  }
  return isJasa ? `${qty}x` : `${qty} pcs`;
}

export function formatHargaProduk(hargaStr?: string, satuanHarga?: string): string {
  if (!hargaStr || !hargaStr.trim()) return '';
  const trimmed = hargaStr.trim();
  let formatted = trimmed;
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isNaN(num) && num > 0) {
      formatted = `Rp ${num.toLocaleString('id-ID')}`;
    }
  }
  const unitDisplay = formatSatuanHargaDisplay(satuanHarga);
  if (unitDisplay) {
    const lowerFormatted = formatted.toLowerCase();
    const alreadyHasUnit =
      lowerFormatted.includes('/') ||
      new RegExp(`\\bper\\s+${unitDisplay.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(
        lowerFormatted
      );
    if (!alreadyHasUnit) {
      return `${formatted} / ${unitDisplay}`;
    }
  }
  return formatted;
}

/**
 * Mengambil nilai rupiah tunggal yang valid dari teks harga produk.
 * Mengembalikan `null` jika kosong, berupa kisaran harga (mis. 15.000 - 25.000 / mulai 10rb),
 * atau teks non-angka agar perhitungan total tidak pernah menghasilkan NaN.
 */
export function parseHarga(hargaText?: string): number | null {
  if (!hargaText || !hargaText.trim()) return null;
  const raw = hargaText.trim();
  const lower = raw.toLowerCase();

  // Hapus sufiks penulisan rupiah standar ",-" terlebih dahulu sebelum cek rentang tanda "-"
  const withoutDashSuffix = lower.replace(/,\s*-/g, '');

  // Tolak teks kisaran atau harga tidak pasti
  if (
    /\b(mulai|start|dari|kisaran|sekitar|sampai|hingga|s\/d|sd|nego|tanya|hubungi|tergantung)\b/i.test(
      withoutDashSuffix
    ) ||
    /[-–—~]/.test(withoutDashSuffix)
  ) {
    return null;
  }

  // Hapus desimal sen ",00" di akhir angka
  const cleaned = withoutDashSuffix.replace(/,00\b/g, '');

  // Cek format singkat ribuan seperti "25rb", "25 ribu", "25k", "12,5rb"
  const shortMatches = cleaned.match(/(\d+(?:[.,]\d+)?)\s*(rb|ribu|k)\b/gi);
  if (shortMatches) {
    if (shortMatches.length > 1) return null;
    const m = /(\d+(?:[.,]\d+)?)\s*(rb|ribu|k)\b/i.exec(shortMatches[0]);
    if (!m) return null;
    const base = Number(m[1].replace(',', '.'));
    if (!Number.isFinite(base) || base <= 0) return null;
    return Math.round(base * 1000);
  }

  // Ekstrak kelompok angka (termasuk pemisah ribuan titik/koma, mis. 25.000 atau 1.500.000)
  const numMatches = cleaned.match(/\d+(?:[.,]\d{3})*/g);
  if (!numMatches || numMatches.length !== 1) {
    return null;
  }

  const digitsOnly = numMatches[0].replace(/[.,]/g, '');
  const parsed = Number(digitsOnly);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export type UmkmDeliveryMethod = 'pickup' | 'delivery';

export interface UmkmOrderLineItem {
  nama: string;
  harga?: string;
  satuanHarga?: string;
  qty: number;
}

export interface UmkmWhatsAppOrderParams {
  store: UmkmItem;
  orderItems: UmkmOrderLineItem[];
  deliveryMethod: UmkmDeliveryMethod;
  requestShareLocation: boolean;
  catatanPembeli?: string;
}

export function isUmkmJasa(store: Pick<UmkmItem, 'jenisProduk' | 'kategoriList'>): boolean {
  const normalizedMain = normalizeJenisProdukLabel(store.jenisProduk).toLowerCase();
  if (normalizedMain === 'jasa') return true;
  if (
    store.kategoriList &&
    store.kategoriList.length === 1 &&
    normalizeJenisProdukLabel(store.kategoriList[0]).toLowerCase() === 'jasa'
  ) {
    return true;
  }
  return false;
}

export function buildUmkmWhatsAppOrderUrl({
  store,
  orderItems,
  deliveryMethod,
  requestShareLocation,
  catatanPembeli,
}: UmkmWhatsAppOrderParams): string {
  const cleanPhone = normalizeWhatsAppNumber(store.nomorWhatsApp);
  if (!cleanPhone) return '';

  const isJasa = isUmkmJasa(store);
  const categoryLabel = normalizeJenisProdukLabel(store.jenisProduk);
  const isKulinerStore = isKulinerCategory(store.jenisProduk);
  const halalSuffix =
    isKulinerStore && store.statusHalal === 'halal'
      ? ' (Halal)'
      : isKulinerStore && store.statusHalal === 'non_halal'
      ? ' (Non-Halal)'
      : '';

  const validLines = orderItems.filter((item) => item.qty > 0);
  const totalItems = validLines.reduce((acc, item) => acc + item.qty, 0);
  const cleanNote = (catatanPembeli || '').trim();

  let allHaveExactPrice = validLines.length > 0;
  let totalRupiah = 0;

  const formattedLines = validLines.map((item, idx) => {
    const unitPrice = parseHarga(item.harga);
    if (unitPrice === null) {
      allHaveExactPrice = false;
    } else {
      totalRupiah += unitPrice * item.qty;
    }
    const priceDisplay = item.harga?.trim()
      ? formatHargaProduk(item.harga, item.satuanHarga)
      : 'Harga sesuai konfirmasi';
    const qtyLabel = formatOrderQtyLabel(item.qty, isJasa, item.satuanHarga);
    return `${idx + 1}. ${item.nama} — ${qtyLabel} (${priceDisplay})`;
  });

  if (isJasa) {
    const totalLabel =
      allHaveExactPrice && totalRupiah > 0
        ? `Rp ${totalRupiah.toLocaleString('id-ID')}`
        : 'Menyesuaikan konfirmasi penyedia jasa';

    const methodLabel =
      deliveryMethod === 'delivery'
        ? 'Layanan Panggilan / Penjemputan'
        : 'Datang ke Lokasi';

    let closingLine = '';
    if (deliveryMethod === 'pickup') {
      closingLine = requestShareLocation
        ? 'Mohon info ketersediaan jadwal serta kirimkan Share Lokasi (Google Maps) alamat lokasi usaha. Terima kasih!'
        : 'Mohon info ketersediaan jadwal serta detail layanannya. Terima kasih!';
    } else {
      closingLine =
        'Mohon info ketersediaan jadwal serta rincian biaya penjemputan/kunjungan ke lokasi saya. Terima kasih!';
    }

    const lines = [
      `Halo Kak/Bapak/Ibu pengelola *${store.namaUmkm}*, saya tertarik menggunakan layanan dari Portal UMKM Kelurahan Mangga:`,
      '',
      '• Kategori: Jasa',
      '• Rincian Layanan:',
      ...formattedLines,
      `• Estimasi Biaya: *${totalLabel}*`,
      `• Metode Layanan: ${methodLabel}`,
    ];
    if (cleanNote) {
      lines.push(`• Catatan: ${cleanNote}`);
    }
    lines.push('', closingLine);

    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  const totalLabel =
    allHaveExactPrice && totalRupiah > 0
      ? `Rp ${totalRupiah.toLocaleString('id-ID')}`
      : 'Menyesuaikan konfirmasi penjual';

  const totalLine =
    deliveryMethod === 'delivery'
      ? `• Taksiran Total Pembelian: *${totalLabel}* (belum termasuk ongkir)`
      : `• Taksiran Total Pembelian: *${totalLabel}*`;

  const methodLine =
    deliveryMethod === 'delivery'
      ? '• Metode: Minta Diantar (biaya pengiriman dibebankan kepada Pembeli)'
      : '• Metode: Ambil Sendiri di Toko';

  let closingLine = '';
  if (deliveryMethod === 'pickup') {
    closingLine = requestShareLocation
      ? 'Mohon info ketersediaan serta kirimkan Share Lokasi (Google Maps) alamat toko agar saya mudah menuju ke lokasi. Terima kasih!'
      : 'Mohon info ketersediaan dan jam buka toko untuk pengambilan langsung. Terima kasih!';
  } else {
    closingLine =
      'Mohon info ketersediaan, estimasi biaya ongkir (ditanggung pembeli), dan waktu pengirimannya. Terima kasih!';
  }

  const lines = [
    `Halo Kak/Bapak/Ibu owner *${store.namaUmkm}*, saya ingin memesan dari Portal UMKM Kelurahan Mangga:`,
    '',
    `• Jenis Produk: ${categoryLabel}${halalSuffix}`,
    '• Rincian Pesanan:',
    ...formattedLines,
    `• Total Jumlah Pesanan: ${totalItems} item`,
    totalLine,
    methodLine,
  ];
  if (cleanNote) {
    lines.push(`• Catatan: ${cleanNote}`);
  }
  lines.push('', closingLine);

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/**
 * Simpan perubahan produk mandiri oleh pemilik toko (`/kelola-toko/:slugToko`).
 * Hanya mengubah daftar produk (`produkList` / subkoleksi `produk`), `jumlahProduk`,
 * dan `lastOwnerUpdatedAt: serverTimestamp()` — tidak pernah mengubah nama toko, status, atau label halal.
 */
export async function saveOwnerStoreProducts(params: {
  store: UmkmItem;
  baseProducts: UmkmProdukItem[];
  extraProductOp?:
    | { type: 'add'; product: UmkmProdukItem }
    | { type: 'update'; productId: string; product: UmkmProdukItem }
    | { type: 'delete'; productId: string };
  extraProductsCount: number;
}): Promise<UmkmMutationResult> {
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

  const tokoId = params.store.id?.trim();
  if (!tokoId) {
    return {
      success: false,
      error: { code: 'invalid-argument', message: 'ID toko tidak valid.' },
    };
  }

  try {
    const nowIso = new Date().toISOString();
    const cleanedBase = params.baseProducts
      .slice(0, MAX_UMKM_PRODUCTS)
      .map((p) => ({
        nama: String(p.nama || '').trim(),
        harga: String(p.harga || '').trim(),
        satuanHarga: String(p.satuanHarga || '').trim(),
        bahanBaku: String(p.bahanBaku || '').trim().slice(0, 200),
        deskripsiProduk: String(p.deskripsiProduk || '').trim().slice(0, 250),
        fotoUrl: String(p.fotoUrl || '').trim(),
      }))
      .filter((p) => p.nama || p.fotoUrl);

    if (params.extraProductOp) {
      const subColRef = collection(db, UMKM_COLLECTION, tokoId, 'produk');
      if (params.extraProductOp.type === 'add') {
        const p = params.extraProductOp.product;
        await addDoc(
          subColRef,
          sanitizeFirestorePayload({
            nama: String(p.nama || '').trim(),
            harga: String(p.harga || '').trim(),
            satuanHarga: String(p.satuanHarga || '').trim(),
            bahanBaku: String(p.bahanBaku || '').trim().slice(0, 200),
            deskripsiProduk: String(p.deskripsiProduk || '').trim().slice(0, 250),
            fotoUrl: String(p.fotoUrl || '').trim(),
            jenisProduk: normalizeJenisProdukLabel(params.store.jenisProduk),
            createdAt: nowIso,
          })
        );
      } else if (params.extraProductOp.type === 'update') {
        const p = params.extraProductOp.product;
        await updateDoc(
          doc(db, UMKM_COLLECTION, tokoId, 'produk', params.extraProductOp.productId),
          sanitizeFirestorePayload({
            nama: String(p.nama || '').trim(),
            harga: String(p.harga || '').trim(),
            satuanHarga: String(p.satuanHarga || '').trim(),
            bahanBaku: String(p.bahanBaku || '').trim().slice(0, 200),
            deskripsiProduk: String(p.deskripsiProduk || '').trim().slice(0, 250),
            fotoUrl: String(p.fotoUrl || '').trim(),
          })
        );
      } else if (params.extraProductOp.type === 'delete') {
        await deleteDoc(
          doc(db, UMKM_COLLECTION, tokoId, 'produk', params.extraProductOp.productId)
        );
      }
    }

    const firstProd = cleanedBase[0];
    const totalCount = Math.max(0, cleanedBase.length + Math.max(0, params.extraProductsCount));

    const parentPatch = sanitizeFirestorePayload({
      produkList: cleanedBase,
      namaProduk: firstProd?.nama || '',
      harga: firstProd?.harga || '',
      satuanHarga: firstProd?.satuanHarga || '',
      fotoUrl: firstProd?.fotoUrl || params.store.fotoToko || '',
      fotoFlyerUrl: params.store.fotoToko || firstProd?.fotoUrl || params.store.fotoFlyerUrl || '',
      jumlahProduk: totalCount,
      updatedAt: nowIso,
    });

    const approxBytes = estimateUtf8Bytes(parentPatch);
    if (approxBytes > MAX_UMKM_DOC_BYTES) {
      return {
        success: false,
        error: {
          code: 'invalid-argument',
          message:
            'Ukuran total foto produk mendekati batas 1 MB. Silakan gunakan foto dengan ukuran lebih kecil.',
        },
      };
    }

    await updateDoc(doc(db, UMKM_COLLECTION, tokoId), {
      ...parentPatch,
      lastOwnerUpdatedAt: serverTimestamp(),
    });

    return { success: true, id: tokoId };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    console.error('saveOwnerStoreProducts error:', err);
    return {
      success: false,
      error: {
        code: err?.code || 'firestore-error',
        message: err?.message || String(err),
      },
    };
  }
}

/**
 * Membangun tautan WhatsApp konfirmasi verifikasi & tayang untuk dikirim Lurah kepada pemilik UMKM.
 */
export function buildUmkmApprovalWhatsAppUrl(
  store: Pick<UmkmItem, 'namaUmkm' | 'nomorWhatsApp' | 'slug'>,
  pinPlain?: string
): string {
  const cleanPhone = normalizeWaNumber(store.nomorWhatsApp);
  if (!cleanPhone) return '';
  const origin = getPublicBaseUrl();
  const slugToko = getUmkmSlug(store);
  const storeUrl = slugToko ? `${origin}/umkm/${slugToko}` : `${origin}/umkm`;
  const portalUrl = `${origin}/umkm?fokus=umkm`;
  const manageUrl = slugToko ? `${origin}/kelola-toko/${slugToko}` : `${origin}/umkm`;
  const pinDisplay = (pinPlain || '').trim() || '(Hubungi Kelurahan Mangga untuk aktivasi PIN)';
  const lines = [
    `Halo Bapak/Ibu pemilik usaha *${store.namaUmkm}*, selamat! Pendaftaran usaha Anda telah diverifikasi dan kini resmi tayang di *Portal UMKM Kelurahan Mangga*.`,
    '',
    '🔗 *Link Khusus Etalase Toko Anda:*',
    storeUrl,
    '',
    '🛍️ *Portal UMKM Kelurahan Mangga:*',
    portalUrl,
    '',
    '🔧 *Kelola / Tambah Produk (Khusus Pemilik):*',
    manageUrl,
    `🔑 *PIN Rahasia:* ${pinDisplay} _(Jangan bagikan PIN ke orang lain)_`,
    '',
    'Silakan bagikan link etalase toko Anda ke pelanggan, status WhatsApp, maupun bio media sosial.',
    '',
    'Terima kasih telah bergabung. Mari tumbuh bersama! 🙏🏻',
    '*Pemerintah Kelurahan Mangga*',
  ];
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

