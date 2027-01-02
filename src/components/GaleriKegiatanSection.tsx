/**
 * GaleriKegiatanSection.tsx
 * Seksi "Galeri Kegiatan Kelurahan Mangga" pada halaman Beranda publik (`/`).
 * Menggabungkan secara otomatis seluruh dokumentasi berfoto dari 3 sumber koleksi Firestore:
 *  - `kegiatan_kelurahan`    -> Kelurahan (badge Emerald)
 *  - `realisasi_pembangunan` -> Pembangunan (badge Biru, limit 50 proyek, maks. 2 foto Selesai)
 *  - `pkk_posyandu_reports`  -> Posyandu (badge Teal/Cyan lembut)
 * Menggunakan query satu kali (`getDocs` dengan `limit(16)` untuk Kelurahan/Posyandu dan `limit(50)`
 * untuk Pembangunan) dengan cache memori 3 menit dan timeout 15 detik agar ringan serta tahan sinyal HP lemah.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Calendar,
  ExternalLink,
  X,
  AlertCircle,
  RefreshCw,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Copy,
  Check,
  Link2,
  Clock,
  Shield,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  type DocumentData,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from '../lib/firebase';
import { KategoriKegiatanKelurahan, KegiatanKelurahanItem } from '../types';
import {
  INSTAGRAM_KELURAHAN_URL,
  KATEGORI_KEGIATAN_OPTIONS,
  KEGIATAN_KELURAHAN_COLLECTION,
  MAX_KEGIATAN_PHOTOS,
  getKegiatanDescription,
  getKegiatanInstagramUrl,
  getKegiatanPhotos,
} from '../lib/galeriKegiatanService';
import { ROMAN_NUMERALS } from '../data/keplingList';
import { formatJudulKegiatan } from '../lib/civicFormatters';
import { StoreLinkIcon } from './StoreLinkIcon';
import {
  getCachedPublicData,
  getCachedPublicDataSync,
  setCachedPublicData,
} from '../lib/publicCache';
import { copyTextWithFallback, getPublicBaseUrl } from '../lib/musrenbangService';
import { POSKAMLING_COLLECTION } from '../lib/poskamlingService';

export { formatJudulKegiatan };

type GaleriSource = 'Kelurahan' | 'Pembangunan' | 'Posyandu' | 'Poskamling';
type GaleriFilter = 'Semua' | GaleriSource;
type GaleriCollectionName =
  | 'kegiatan_kelurahan'
  | 'realisasi_pembangunan'
  | 'pkk_posyandu_reports'
  | 'laporan_poskamling';

interface PoskamlingPhotoEntry {
  docId: string;
  lingkungan: number;
  lingkunganLabel: string;
  namaKepling: string;
  jamRonda: string;
  statusKondisi: string;
  catatan: string;
  foto: string;
}

interface GaleriItemNormalized {
  id: string;
  docId: string;
  collectionName: GaleriCollectionName;
  sumber: GaleriSource;
  badgeLabel: string;
  judul: string;
  tanggal: string;
  timestampMs: number;
  createdAtMs: number;
  keterangan: string;
  lokasi: string;
  coverPhoto?: string;
  photos: string[];
  jumlahFoto: number;
  fullPhotosLoaded: boolean;
  linkInstagram: string;
  linkPostingan: string;
  poskamlingEntries?: PoskamlingPhotoEntry[];
}

interface PublicGaleriApiItem {
  id?: string;
  docId?: string;
  collectionName?: string;
  sumber?: string;
  badgeLabel?: string;
  judul?: string;
  tanggal?: string;
  timestampMs?: number;
  createdAtMs?: number;
  keterangan?: string;
  lokasi?: string;
  coverFoto?: string;
  jumlahFoto?: number;
  linkInstagram?: string;
  linkPostingan?: string;
  postUrl?: string;
  linkPublikasi?: string;
  urlPostingan?: string;
}

const FILTER_OPTIONS: GaleriFilter[] = [
  'Semua',
  'Kelurahan',
  'Pembangunan',
  'Posyandu',
  'Poskamling',
];

const ITEMS_PER_PAGE = 8;
const PUBLIC_GALLERY_FETCH_LIMIT = 16;
const PUBLIC_PEMBANGUNAN_FETCH_LIMIT = 50;
const PUBLIC_POSKAMLING_FETCH_LIMIT = 48;
const MAX_PUBLIC_PEMBANGUNAN_PHOTOS = 2;
const PUBLIC_GALLERY_CACHE_TTL_MS = 3 * 60 * 1000;
const PUBLIC_GALLERY_TIMEOUT_MS = 15000;
const PUBLIC_GALLERY_EDGE_TIMEOUT_MS = 8000;

const PUBLIC_GALLERY_CACHE_KEY = 'public_galeri_kegiatan_v2';

interface PublicGalleryCacheEntry {
  fetchedAt: number;
  kelurahanItems: GaleriItemNormalized[];
  pembangunanItems: GaleriItemNormalized[];
  posyanduItems: GaleriItemNormalized[];
  poskamlingItems?: GaleriItemNormalized[];
}

// Cache memori sinkron di publicCache (0 ms) + IndexedDB persisten lintas reload
const fullPhotosMemoryCache = new Map<string, string[]>();

function getSyncGalleryCache(): PublicGalleryCacheEntry | null {
  return getCachedPublicDataSync<PublicGalleryCacheEntry>(PUBLIC_GALLERY_CACHE_KEY);
}

function getFreshGalleryCache(): PublicGalleryCacheEntry | null {
  const cached = getSyncGalleryCache();
  if (!cached) return null;
  if (Date.now() - cached.fetchedAt < PUBLIC_GALLERY_CACHE_TTL_MS) {
    return cached;
  }
  return null;
}

function saveGalleryCache(entry: PublicGalleryCacheEntry): void {
  setCachedPublicData(PUBLIC_GALLERY_CACHE_KEY, entry, { scope: 'public' }).catch(() => {});
}

function shouldUseEdgeGaleriApi(): boolean {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.run.app')
  ) {
    return false;
  }
  return true;
}

function normalizeCollectionName(
  raw: unknown,
  sumber: GaleriSource
): GaleriCollectionName {
  if (
    raw === 'kegiatan_kelurahan' ||
    raw === 'realisasi_pembangunan' ||
    raw === 'pkk_posyandu_reports'
  ) {
    return raw;
  }
  if (sumber === 'Pembangunan') return 'realisasi_pembangunan';
  if (sumber === 'Posyandu') return 'pkk_posyandu_reports';
  return 'kegiatan_kelurahan';
}

function createTimeoutError(): Error & { code: string } {
  const err = new Error('Koneksi lambat, permintaan melebihi batas waktu 15 detik.') as Error & {
    code: string;
  };
  err.code = 'timeout';
  return err;
}

function isTimeoutError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === 'timeout');
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timerId = window.setTimeout(() => {
      reject(createTimeoutError());
    }, ms);

    promise.then(
      (value) => {
        window.clearTimeout(timerId);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timerId);
        reject(err);
      }
    );
  });
}

/**
 * Ambil maks. `limit(fetchLimit)` dokumen terbaru dari 1 koleksi tanpa `where` + `orderBy` lintas field
 * agar tidak membutuhkan composite index, lengkap dengan fallback aman bila field tanggal kosong.
 */
async function fetchCollectionLatestLimited(
  collectionName: string,
  primaryOrderField: string,
  fallbackOrderField?: string,
  fetchLimit: number = PUBLIC_GALLERY_FETCH_LIMIT
): Promise<QuerySnapshot<DocumentData>> {
  if (!db) {
    throw Object.assign(new Error('Koneksi Firestore belum tersedia.'), {
      code: 'firestore-unavailable',
    });
  }

  const colRef = collection(db, collectionName);

  const runFetch = async (): Promise<QuerySnapshot<DocumentData>> => {
    try {
      const primarySnap = await getDocs(
        query(colRef, orderBy(primaryOrderField, 'desc'), limit(fetchLimit))
      );
      if (!primarySnap.empty) return primarySnap;
    } catch (err) {
      if (isQuotaExhaustedError(err) || isTimeoutError(err)) throw err;
    }

    if (fallbackOrderField && fallbackOrderField !== primaryOrderField) {
      try {
        const secondarySnap = await getDocs(
          query(colRef, orderBy(fallbackOrderField, 'desc'), limit(fetchLimit))
        );
        if (!secondarySnap.empty) return secondarySnap;
      } catch (err) {
        if (isQuotaExhaustedError(err) || isTimeoutError(err)) throw err;
      }
    }

    return getDocs(query(colRef, limit(fetchLimit)));
  };

  return withTimeout(runFetch(), PUBLIC_GALLERY_TIMEOUT_MS);
}

const BULAN_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const BULAN_NAME_MAP: Record<string, number> = {
  jan: 0, januari: 0, january: 0,
  feb: 1, februari: 1, february: 1,
  mar: 2, maret: 2, march: 2,
  apr: 3, april: 3,
  mei: 4, may: 4,
  jun: 5, juni: 5, june: 5,
  jul: 6, juli: 6, july: 6,
  agu: 7, agt: 7, agustus: 7, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  okt: 9, oktober: 9, oct: 9, october: 9,
  nov: 10, november: 10,
  des: 11, desember: 11, dec: 11, december: 11,
};

function getSourceBadgeClass(sumber: GaleriSource): string {
  switch (sumber) {
    case 'Kelurahan':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
    case 'Pembangunan':
      return 'bg-blue-50 text-blue-700 border-blue-200/80';
    case 'Posyandu':
      return 'bg-cyan-50 text-cyan-800 border-cyan-200/80';
    case 'Poskamling':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200/80';
  }
}

function getFilterActiveClass(filter: GaleriFilter): string {
  switch (filter) {
    case 'Kelurahan':
      return 'bg-emerald-600 text-white border-emerald-600 shadow-xs';
    case 'Pembangunan':
      return 'bg-blue-600 text-white border-blue-600 shadow-xs';
    case 'Posyandu':
      return 'bg-cyan-700 text-white border-cyan-700 shadow-xs';
    case 'Poskamling':
      return 'bg-indigo-600 text-white border-indigo-600 shadow-xs';
    default:
      return 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs';
  }
}

function isValidPhotoUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const t = url.trim();
  return (
    t.length > 10 &&
    (t.startsWith('data:image/') ||
      t.startsWith('http://') ||
      t.startsWith('https://') ||
      t.startsWith('/'))
  );
}

function collectUniquePhotos(candidates: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    if (!isValidPhotoUrl(raw)) continue;
    const clean = raw.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function extractPhotoObjUrl(f: any): string {
  if (typeof f === 'string') return f.trim();
  if (!f || typeof f !== 'object') return '';
  return String(f.url || f.src || f.dataUrl || f.base64 || '').trim();
}

/**
 * Parser tanggal toleran untuk YYYY-MM-DD, DD/MM/YYYY, ISO string, nama bulan Indonesia,
 * Date instance, angka epoch, maupun Firestore Timestamp.
 */
function parseDateMs(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;

  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val < 1e11 ? val * 1000 : val;
  }

  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }

  if (typeof val === 'object') {
    const obj = val as Record<string, any>;
    if (typeof obj.toMillis === 'function') {
      const ms = Number(obj.toMillis());
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof obj.toDate === 'function') {
      const d = obj.toDate();
      if (d instanceof Date && Number.isFinite(d.getTime())) return d.getTime();
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000 + Math.floor((Number(obj.nanoseconds) || 0) / 1e6);
    }
    return 0;
  }

  const str = String(val).trim();
  if (!str) return 0;

  // Format YYYY-MM-DD atau YYYY/MM/DD (aman dari pergeseran timezone)
  const ymdOnly = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (ymdOnly) {
    const y = Number(ymdOnly[1]);
    const m = Number(ymdOnly[2]) - 1;
    const d = Number(ymdOnly[3]);
    const dt = new Date(y, m, d, 0, 0, 0);
    return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
  }

  // Format DD/MM/YYYY atau DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]) - 1;
    const y = Number(dmyMatch[3]);
    const dt = new Date(y, m, d, 0, 0, 0);
    return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
  }

  // Format nama bulan Indonesia/Inggris (mendukung awalan hari, mis. "Sabtu, 26 Desember 2026")
  const withoutWeekday = str.replace(/^[A-Za-zÀ-ÿ]+,\s+/, '').trim();
  const textMatch = /^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/.exec(withoutWeekday);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const mIdx = BULAN_NAME_MAP[textMatch[2].toLowerCase()];
    const y = Number(textMatch[3]);
    if (mIdx !== undefined) {
      const dt = new Date(y, mIdx, d, 0, 0, 0);
      return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
    }
  }

  // String ISO / timestamp standar
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})T/.exec(str);
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) return parsed;

  if (isoDateOnly) {
    const dt = new Date(Number(isoDateOnly[1]), Number(isoDateOnly[2]) - 1, Number(isoDateOnly[3]));
    return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
  }

  return 0;
}

function formatTanggalId(rawDate: string, timestampMs: number = 0): string {
  const effectiveMs = timestampMs > 0 ? timestampMs : parseDateMs(rawDate);
  if (effectiveMs > 0) {
    const dt = new Date(effectiveMs);
    if (Number.isFinite(dt.getTime())) {
      return `${dt.getDate()} ${BULAN_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
    }
  }
  return rawDate || '-';
}

function formatLingkunganRoman(nomor?: unknown, nama?: unknown): string {
  const cleanNama = typeof nama === 'string' ? nama.trim() : '';
  if (cleanNama) return cleanNama;
  const num = Number(nomor);
  if (Number.isFinite(num) && num >= 1 && num <= 24) {
    const roman = ROMAN_NUMERALS[num - 1] || String(num);
    return `Lingkungan ${roman}`;
  }
  return '';
}

function formatJenisPembangunanLabel(jenis?: string): string {
  switch (jenis) {
    case 'PERBAIKAN_JALAN':
      return 'Perbaikan Jalan';
    case 'PERBAIKAN_DRAINASE':
      return 'Perbaikan Drainase';
    case 'PERBAIKAN_LAMPU_LPJU':
      return 'Perbaikan Lampu LPJU';
    case 'PENAMBAHAN_TIANG_LPJU':
      return 'Penambahan Tiang LPJU';
    case 'PEMASANGAN_PAVING_BLOK':
      return 'Pemasangan Paving Blok';
    default:
      return 'Pembangunan Infrastruktur';
  }
}

function formatStatusPembangunanLabel(status?: string): string {
  switch (status) {
    case 'SELESAI_100%':
      return 'Selesai 100%';
    case 'PROSES_PENGERJAAN':
      return 'Dalam Pengerjaan';
    case 'PEMELIHARAAN':
      return 'Pemeliharaan';
    case 'USULAN':
      return 'Usulan';
    default:
      return '';
  }
}

function getShortKelurahanBadge(kategori?: string): string {
  switch (kategori) {
    case 'Pelayanan Publik':
      return 'Kelurahan · Pelayanan';
    case 'Gotong Royong':
      return 'Kelurahan · Gotong Royong';
    case 'Musrenbang':
      return 'Kelurahan · Musrenbang';
    case 'Posyandu & Kesehatan':
      return 'Kelurahan · Kesehatan';
    case 'Keamanan / Trantibum':
      return 'Kelurahan · Trantibum';
    case 'TP PKK':
      return 'Kelurahan · TP PKK';
    default:
      return 'Kelurahan';
  }
}

function resolveBestDate(candidates: unknown[]): { raw: string; timestampMs: number } {
  for (const val of candidates) {
    const ms = parseDateMs(val);
    if (ms > 0) {
      return {
        raw: typeof val === 'string' ? val.trim() : '',
        timestampMs: ms,
      };
    }
  }
  return { raw: '', timestampMs: 0 };
}

const PUBLIC_EXCLUDE_RAPAT_REGEX = /\brapat\b/i;

function containsRapatKeyword(...values: unknown[]): boolean {
  return values.some((val) => {
    const str = String(val ?? '').trim();
    return Boolean(str && PUBLIC_EXCLUDE_RAPAT_REGEX.test(str));
  });
}

function normalizeKelurahanKategori(raw: unknown): KategoriKegiatanKelurahan {
  const val = String(raw || '').trim();
  if (KATEGORI_KEGIATAN_OPTIONS.includes(val as KategoriKegiatanKelurahan)) {
    return val as KategoriKegiatanKelurahan;
  }
  return 'Umum';
}

function normalizeExternalPostUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

function resolveValidPostLink(raw: Record<string, unknown>): string {
  const candidates = [
    raw.linkPostingan,
    raw.postUrl,
    raw.linkPublikasi,
    raw.urlPostingan,
    raw.linkInstagram,
    raw.tautanInstagram,
  ];
  for (const cand of candidates) {
    const valid = normalizeExternalPostUrl(cand);
    if (valid) return valid;
  }
  return '';
}

function normalizeKelurahanDoc(docId: string, raw: Record<string, any>): GaleriItemNormalized | null {
  const rawList: string[] = Array.isArray(raw.fotoList)
    ? raw.fotoList
        .map((u: unknown) => String(u ?? '').trim())
        .filter(Boolean)
        .slice(0, MAX_KEGIATAN_PHOTOS)
    : [];
  const legacySingle = String(raw.foto ?? raw.fotoUrl ?? '').trim();
  const fotoList = rawList.length > 0 ? rawList : legacySingle ? [legacySingle] : [];
  const coverPhoto = fotoList[0] || '';
  const desc = String(raw.keterangan ?? raw.deskripsi ?? '').trim();
  const igLink = String(raw.linkInstagram ?? raw.tautanInstagram ?? '').trim();

  const item: KegiatanKelurahanItem = {
    id: docId,
    judul: String(raw.judul ?? '').trim(),
    tanggal: String(raw.tanggal ?? '').trim(),
    kategori: normalizeKelurahanKategori(raw.kategori),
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

  if (containsRapatKeyword(item.judul, item.kategori)) return null;
  const photos = collectUniquePhotos(getKegiatanPhotos(item));
  const { raw: rawDate, timestampMs } = resolveBestDate([
    item.tanggal,
    item.createdAt,
    item.updatedAt,
  ]);
  const resolvedIg = getKegiatanInstagramUrl(item);
  return {
    id: `kelurahan_${item.id}`,
    docId: item.id,
    collectionName: 'kegiatan_kelurahan',
    sumber: 'Kelurahan',
    badgeLabel: getShortKelurahanBadge(item.kategori),
    judul: formatJudulKegiatan(String(item.judul || 'Kegiatan Kelurahan Mangga')),
    tanggal: formatTanggalId(rawDate, timestampMs),
    timestampMs,
    createdAtMs: parseDateMs(item.createdAt || item.updatedAt),
    keterangan: getKegiatanDescription(item),
    lokasi: 'Kelurahan Mangga',
    photos,
    jumlahFoto: photos.length,
    fullPhotosLoaded: true,
    linkInstagram: resolvedIg,
    linkPostingan: resolveValidPostLink(raw) || normalizeExternalPostUrl(resolvedIg),
  };
}

function extractPublicPembangunanPhotos(raw: Record<string, any>): string[] {
  // 1. Prioritas utama galeri publik: maksimal 2 foto dari bagian Selesai (Sesudah)
  const sesudahCandidates: unknown[] = [];
  if (Array.isArray(raw.fotoSesudahList)) {
    sesudahCandidates.push(...raw.fotoSesudahList.map(extractPhotoObjUrl));
  }
  sesudahCandidates.push(extractPhotoObjUrl(raw.fotoSesudahUrl));

  const sesudahPhotos = collectUniquePhotos(sesudahCandidates).slice(
    0,
    MAX_PUBLIC_PEMBANGUNAN_PHOTOS
  );
  if (sesudahPhotos.length > 0) {
    return sesudahPhotos;
  }

  // 2. Fallback aman jika proyek belum memiliki foto Selesai: maks. 2 foto Proses / Sebelum
  const fallbackCandidates: unknown[] = [];
  if (Array.isArray(raw.fotoProsesList)) {
    fallbackCandidates.push(...raw.fotoProsesList.map(extractPhotoObjUrl));
  }
  fallbackCandidates.push(extractPhotoObjUrl(raw.fotoProsesUrl));
  if (Array.isArray(raw.fotoSebelumList)) {
    fallbackCandidates.push(...raw.fotoSebelumList.map(extractPhotoObjUrl));
  }
  fallbackCandidates.push(extractPhotoObjUrl(raw.fotoSebelumUrl));

  return collectUniquePhotos(fallbackCandidates).slice(0, MAX_PUBLIC_PEMBANGUNAN_PHOTOS);
}

function normalizePembangunanDoc(docId: string, raw: Record<string, any>): GaleriItemNormalized | null {
  if (containsRapatKeyword(raw.namaProyek, raw.jenisPembangunan, raw.kategori)) return null;

  const photos = extractPublicPembangunanPhotos(raw);
  if (photos.length === 0) return null;

  const { raw: rawDate, timestampMs } = resolveBestDate([
    raw.tanggalSelesai,
    raw.tanggalMulai,
    raw.createdAt,
    raw.updatedAt,
  ]);

  const jenisLabel = formatJenisPembangunanLabel(raw.jenisPembangunan);
  const statusLabel = formatStatusPembangunanLabel(raw.statusRealisasi);
  const lingLabel = formatLingkunganRoman(raw.lingkunganNomor, '');
  const lokasiDetail = String(raw.lokasiDetail || '').trim();
  const lokasiParts: string[] = [];
  if (lokasiDetail) lokasiParts.push(lokasiDetail);
  if (lingLabel && !lokasiDetail.toLowerCase().includes('lingkungan')) {
    lokasiParts.push(lingLabel);
  }

  // Privasi publik: hanya info fisik umum (tanpa estimasi/realisasi biaya maupun nama petugas pribadi)
  const metaParts: string[] = [jenisLabel];
  if (statusLabel) metaParts.push(statusLabel);
  const vol = String(raw.volumeRealisasi || '').trim();
  if (vol && vol !== '-') metaParts.push(`Vol: ${vol}`);
  const publicNote = String(raw.keterangan || '').trim();
  const keterangan = publicNote
    ? `${metaParts.join(' · ')}\n${publicNote}`
    : metaParts.join(' · ');

  return {
    id: `pembangunan_${docId}`,
    docId,
    collectionName: 'realisasi_pembangunan',
    sumber: 'Pembangunan',
    badgeLabel: 'Pembangunan',
    judul: formatJudulKegiatan(String(raw.namaProyek || jenisLabel)),
    tanggal: formatTanggalId(rawDate, timestampMs),
    timestampMs,
    createdAtMs: parseDateMs(raw.createdAt || raw.updatedAt),
    keterangan,
    lokasi: lokasiParts.join(' · ') || 'Kelurahan Mangga',
    photos,
    jumlahFoto: photos.length,
    fullPhotosLoaded: true,
    linkInstagram: '',
    linkPostingan: resolveValidPostLink(raw),
  };
}

function normalizePosyanduDoc(
  docId: string,
  raw: Record<string, any>,
  prefix: string
): GaleriItemNormalized | null {
  if (
    containsRapatKeyword(
      raw.posyanduNama,
      raw.namaPosyandu,
      raw.nama,
      raw.namaKegiatan,
      raw.judul,
      raw.kategori
    )
  ) {
    return null;
  }

  const rawFotos = Array.isArray(raw.dokumentasiFoto)
    ? raw.dokumentasiFoto
    : Array.isArray(raw.fotoDokumentasi)
    ? raw.fotoDokumentasi
    : [];
  const candidates: unknown[] = rawFotos.map(extractPhotoObjUrl);
  if (raw.fotoUrl) candidates.push(raw.fotoUrl);
  if (raw.foto) candidates.push(raw.foto);
  const photos = collectUniquePhotos(candidates);
  if (photos.length === 0) return null;

  const { raw: rawDate, timestampMs } = resolveBestDate([
    raw.tanggal,
    raw.createdAt,
    raw.updatedAt,
  ]);

  const namaPosyandu = String(raw.posyanduNama || raw.namaPosyandu || raw.nama || 'Posyandu Kelurahan Mangga').trim();
  const lokasiRaw = String(raw.posyanduLokasi || raw.lokasi || '').trim();
  const lingLabel = formatLingkunganRoman(raw.nomorLingkungan || raw.lingkunganNomor, raw.lingkungan);
  const lokasiParts: string[] = [];
  if (lokasiRaw) lokasiParts.push(lokasiRaw);
  if (lingLabel && !lokasiRaw.toLowerCase().includes(lingLabel.toLowerCase())) {
    lokasiParts.push(lingLabel);
  }

  // Privasi publik KETAT: DILARANG menampilkan nama petugas, jumlah bayi/balita/ibu hamil/lansia,
  // rujukan kesehatan, sumber pendanaan, atau catatan internal permasalahan.
  const layananList = Array.isArray(raw.posyanduJenisLayanan)
    ? raw.posyanduJenisLayanan.map((x: unknown) => String(x || '').trim()).filter(Boolean)
    : [];
  const publicDesc = String(raw.posyanduKeterangan || raw.keterangan || '').trim();
  const layananText = layananList.length > 0 ? `Layanan: ${layananList.join(', ')}` : '';
  const keterangan = publicDesc
    ? layananText
      ? `${publicDesc}\n${layananText}`
      : publicDesc
    : layananText || 'Pelaksanaan layanan kesehatan masyarakat di Posyandu Kelurahan Mangga.';

  return {
    id: `${prefix}_${docId}`,
    docId,
    collectionName: 'pkk_posyandu_reports',
    sumber: 'Posyandu',
    badgeLabel: 'Posyandu',
    judul: formatJudulKegiatan(namaPosyandu),
    tanggal: formatTanggalId(rawDate, timestampMs),
    timestampMs,
    createdAtMs: parseDateMs(raw.createdAt || raw.updatedAt),
    keterangan,
    lokasi: lokasiParts.join(' · ') || 'Kelurahan Mangga',
    photos,
    jumlahFoto: photos.length,
    fullPhotosLoaded: true,
    linkInstagram: '',
    linkPostingan: '',
  };
}

function normalizeEdgeApiItem(raw: PublicGaleriApiItem): GaleriItemNormalized | null {
  const sumberRaw = String(raw.sumber || '').trim();
  if (sumberRaw !== 'Kelurahan' && sumberRaw !== 'Pembangunan' && sumberRaw !== 'Posyandu') {
    return null;
  }
  const sumber: GaleriSource = sumberRaw;
  const id = String(raw.id || '').trim();
  const docId =
    String(raw.docId || '').trim() ||
    id.replace(/^(kelurahan|pembangunan|posyandu)_/, '');
  if (!id || !docId) return null;

  const judulRaw = String(raw.judul || '').trim();
  const badgeLabel = String(raw.badgeLabel || sumber).trim() || sumber;
  if (containsRapatKeyword(judulRaw, badgeLabel)) return null;

  const coverFoto = isValidPhotoUrl(raw.coverFoto) ? raw.coverFoto.trim() : '';
  const cachedFullPhotos = fullPhotosMemoryCache.get(id);
  const rawInitialPhotos = cachedFullPhotos && cachedFullPhotos.length > 0
    ? cachedFullPhotos
    : coverFoto
    ? [coverFoto]
    : [];
  const initialPhotos =
    sumber === 'Pembangunan'
      ? rawInitialPhotos.slice(0, MAX_PUBLIC_PEMBANGUNAN_PHOTOS)
      : rawInitialPhotos;
  const rawJumlahFoto = Math.max(Number(raw.jumlahFoto) || 0, initialPhotos.length);
  const jumlahFoto =
    sumber === 'Pembangunan'
      ? Math.min(MAX_PUBLIC_PEMBANGUNAN_PHOTOS, rawJumlahFoto)
      : rawJumlahFoto;
  const fullPhotosLoaded =
    Boolean(cachedFullPhotos && cachedFullPhotos.length > 0) ||
    jumlahFoto <= initialPhotos.length;

  return {
    id,
    docId,
    collectionName: normalizeCollectionName(raw.collectionName, sumber),
    sumber,
    badgeLabel,
    judul: formatJudulKegiatan(judulRaw || 'Kegiatan Kelurahan Mangga'),
    tanggal: formatTanggalId(String(raw.tanggal || '').trim(), Number(raw.timestampMs) || 0),
    timestampMs: Number(raw.timestampMs) || 0,
    createdAtMs: Number(raw.createdAtMs) || 0,
    keterangan: String(raw.keterangan || '').trim(),
    lokasi: String(raw.lokasi || 'Kelurahan Mangga').trim() || 'Kelurahan Mangga',
    photos: initialPhotos,
    jumlahFoto,
    fullPhotosLoaded,
    linkInstagram: String(raw.linkInstagram || '').trim(),
    linkPostingan: resolveValidPostLink(raw as Record<string, unknown>),
  };
}

async function fetchGalleryFromEdgeApi(): Promise<{
  kelurahanItems: GaleriItemNormalized[];
  pembangunanItems: GaleriItemNormalized[];
  posyanduItems: GaleriItemNormalized[];
}> {
  const response = await withTimeout(
    fetch('/api/public-galeri', {
      headers: { Accept: 'application/json' },
    }),
    PUBLIC_GALLERY_EDGE_TIMEOUT_MS
  );
  if (!response.ok) {
    throw new Error(`Edge API /api/public-galeri HTTP ${response.status}`);
  }
  const payload = await response.json();
  if (!payload || payload.ok !== true || !Array.isArray(payload.items)) {
    throw new Error('Format respons /api/public-galeri tidak valid.');
  }

  const kelurahanItems: GaleriItemNormalized[] = [];
  const pembangunanItems: GaleriItemNormalized[] = [];
  const posyanduItems: GaleriItemNormalized[] = [];

  for (const rawItem of payload.items as PublicGaleriApiItem[]) {
    const normalized = normalizeEdgeApiItem(rawItem);
    if (!normalized) continue;
    if (normalized.sumber === 'Kelurahan') {
      kelurahanItems.push(normalized);
    } else if (normalized.sumber === 'Pembangunan') {
      pembangunanItems.push(normalized);
    } else {
      posyanduItems.push(normalized);
    }
  }

  return { kelurahanItems, pembangunanItems, posyanduItems };
}

function randomizePoskamlingCovers(
  items: GaleriItemNormalized[]
): GaleriItemNormalized[] {
  return items.map((item) => {
    const pool =
      item.poskamlingEntries && item.poskamlingEntries.length > 0
        ? item.poskamlingEntries.map((e) => e.foto).filter(isValidPhotoUrl)
        : item.photos.filter(isValidPhotoUrl);
    if (pool.length === 0) return item;
    const picked = pool[Math.floor(Math.random() * pool.length)] || pool[0];
    return {
      ...item,
      coverPhoto: picked,
    };
  });
}

function groupPoskamlingSnapshotToCards(
  snap: QuerySnapshot<DocumentData>
): GaleriItemNormalized[] {
  const byDate = new Map<
    string,
    { entries: PoskamlingPhotoEntry[]; maxWaktuMs: number }
  >();

  snap.forEach((docSnap) => {
    const raw = (docSnap.data() || {}) as Record<string, any>;
    const foto = typeof raw.foto === 'string' ? raw.foto.trim() : '';
    if (!isValidPhotoUrl(foto)) return;

    const tanggalRaw =
      typeof raw.tanggal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.tanggal.trim())
        ? raw.tanggal.trim()
        : typeof docSnap.id === 'string' && /^\d{4}-\d{2}-\d{2}/.test(docSnap.id)
        ? docSnap.id.slice(0, 10)
        : '';
    if (!tanggalRaw) return;

    const lkNum = Math.max(1, Math.min(24, Math.floor(Number(raw.lingkungan) || 1)));
    const roman = ROMAN_NUMERALS[lkNum - 1] || String(lkNum);
    const statusKondisi =
      raw.statusKondisi === 'Ada Catatan'
        ? 'Ada Catatan'
        : 'Terlaksana, Aman & Kondusif';

    const entry: PoskamlingPhotoEntry = {
      docId: docSnap.id,
      lingkungan: lkNum,
      lingkunganLabel: `Lingkungan ${roman}`,
      namaKepling: typeof raw.namaKepling === 'string' ? raw.namaKepling.trim() : '',
      jamRonda: typeof raw.jamRonda === 'string' ? raw.jamRonda.trim() : '',
      statusKondisi,
      catatan: typeof raw.catatan === 'string' ? raw.catatan.trim() : '',
      foto,
    };

    const waktuMs = raw.waktuKirim ? Date.parse(String(raw.waktuKirim)) : 0;
    const safeWaktuMs = Number.isFinite(waktuMs) ? waktuMs : 0;

    const bucket = byDate.get(tanggalRaw);
    if (bucket) {
      // Hindari duplikasi lingkungan pada tanggal yang sama
      if (!bucket.entries.some((e) => e.lingkungan === entry.lingkungan)) {
        bucket.entries.push(entry);
      }
      if (safeWaktuMs > bucket.maxWaktuMs) {
        bucket.maxWaktuMs = safeWaktuMs;
      }
    } else {
      byDate.set(tanggalRaw, {
        entries: [entry],
        maxWaktuMs: safeWaktuMs,
      });
    }
  });

  const cards: GaleriItemNormalized[] = [];
  byDate.forEach((group, tanggalIso) => {
    if (group.entries.length === 0) return;
    const sortedEntries = [...group.entries].sort(
      (a, b) => a.lingkungan - b.lingkungan
    );
    const randomCover =
      sortedEntries[Math.floor(Math.random() * sortedEntries.length)]?.foto ||
      sortedEntries[0].foto;

    const [y, m, d] = tanggalIso.split('-').map(Number);
    const tsMs =
      y && m && d ? new Date(y, m - 1, d, 23, 55, 0).getTime() : group.maxWaktuMs;

    cards.push({
      id: `poskamling_${tanggalIso}`,
      docId: tanggalIso,
      collectionName: 'laporan_poskamling',
      sumber: 'Poskamling',
      badgeLabel: 'Poskamling',
      judul: 'Kegiatan Poskamling',
      tanggal: formatTanggalId(tanggalIso, tsMs),
      timestampMs: tsMs,
      createdAtMs: group.maxWaktuMs || tsMs,
      keterangan: `${sortedEntries.length} Lingkungan terdokumentasi`,
      lokasi: `${sortedEntries.length} Lingkungan`,
      coverPhoto: randomCover,
      photos: sortedEntries.map((e) => e.foto),
      jumlahFoto: sortedEntries.length,
      fullPhotosLoaded: true,
      linkInstagram: '',
      linkPostingan: '',
      poskamlingEntries: sortedEntries,
    });
  });

  return sortGalleryNewestFirst(cards);
}

async function fetchPoskamlingGalleryCards(): Promise<GaleriItemNormalized[]> {
  if (!db || isFirestoreQuotaCooldownActive()) return [];
  const snap = await fetchCollectionLatestLimited(
    POSKAMLING_COLLECTION,
    'tanggal',
    'waktuKirim',
    PUBLIC_POSKAMLING_FETCH_LIMIT
  );
  return groupPoskamlingSnapshotToCards(snap);
}

function sortGalleryNewestFirst(items: GaleriItemNormalized[]): GaleriItemNormalized[] {
  return [...items].sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
    return a.id.localeCompare(b.id);
  });
}

export const GaleriKegiatanSection: React.FC = () => {
  const initialCache = getSyncGalleryCache();
  const [kelurahanItems, setKelurahanItems] = useState<GaleriItemNormalized[]>(
    () => initialCache?.kelurahanItems ?? []
  );
  const [pembangunanItems, setPembangunanItems] = useState<GaleriItemNormalized[]>(
    () => initialCache?.pembangunanItems ?? []
  );
  const [posyanduItems, setPosyanduItems] = useState<GaleriItemNormalized[]>(
    () => initialCache?.posyanduItems ?? []
  );
  const [poskamlingItems, setPoskamlingItems] = useState<GaleriItemNormalized[]>(
    () => randomizePoskamlingCovers(initialCache?.poskamlingItems ?? [])
  );

  const hasInitialItems =
    (initialCache?.kelurahanItems?.length ?? 0) +
      (initialCache?.pembangunanItems?.length ?? 0) +
      (initialCache?.posyanduItems?.length ?? 0) +
      (initialCache?.poskamlingItems?.length ?? 0) >
    0;
  const [isLoading, setIsLoading] = useState<boolean>(() => !hasInitialItems);
  const [loadError, setLoadError] = useState('');

  const sectionRef = useRef<HTMLElement | null>(null);
  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const hasLiveDataRef = useRef<boolean>(
    Boolean(getFreshGalleryCache()?.poskamlingItems !== undefined && getFreshGalleryCache())
  );
  const hasHydratedItemsRef = useRef<boolean>(hasInitialItems);
  const [activeFilter, setActiveFilter] = useState<GaleriFilter>('Semua');
  const [currentPage, setCurrentPage] = useState(1);
  const [lightboxItem, setLightboxItem] = useState<GaleriItemNormalized | null>(null);
  const [poskamlingZoomIndex, setPoskamlingZoomIndex] = useState<number | null>(null);
  const [isLoadingFullPhotos, setIsLoadingFullPhotos] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [copiedLightboxId, setCopiedLightboxId] = useState<string | null>(null);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const activeLightboxIdRef = useRef<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyFeedbackTimerRef.current) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  const handleShareCopyLightbox = async (item: GaleriItemNormalized) => {
    const publicUrl = getPublicBaseUrl();
    const validPostLink = normalizeExternalPostUrl(item.linkPostingan || item.linkInstagram);
    const lines = [
      `*${item.judul}*`,
      item.lokasi ? `Lokasi: ${item.lokasi}` : '',
      item.tanggal && item.tanggal !== '-' ? `Tanggal: ${item.tanggal}` : '',
      validPostLink ? `Tautan Postingan: ${validPostLink}` : '',
      `Portal Resmi Kelurahan Mangga: ${publicUrl}`,
    ].filter(Boolean);
    const copied = await copyTextWithFallback(lines.join('\n'));
    if (copied && isMountedRef.current) {
      setCopiedLightboxId(item.id);
      if (copyFeedbackTimerRef.current) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        if (isMountedRef.current) setCopiedLightboxId(null);
      }, 2500);
    }
  };

  // Production: utamakan Edge Cache /api/public-galeri; localhost / run.app / saat gagal: fallback ke Firestore getDocs
  const loadGalleryData = useCallback(async (forceRefresh: boolean = false) => {
    if (!forceRefresh) {
      const freshMem = getFreshGalleryCache();
      if (freshMem && Array.isArray(freshMem.poskamlingItems)) {
        setKelurahanItems(freshMem.kelurahanItems);
        setPembangunanItems(freshMem.pembangunanItems);
        setPosyanduItems(freshMem.posyanduItems);
        setPoskamlingItems(randomizePoskamlingCovers(freshMem.poskamlingItems));
        hasHydratedItemsRef.current = true;
        hasLiveDataRef.current = true;
        setLoadError('');
        setIsLoading(false);
        return;
      }

      // Cold start: baca segera dari IndexedDB agar langsung tampil tanpa jeda kosong (SWR)
      if (!hasHydratedItemsRef.current) {
        getCachedPublicData<PublicGalleryCacheEntry>(PUBLIC_GALLERY_CACHE_KEY)
          .then((idbEntry) => {
            if (!isMountedRef.current || hasLiveDataRef.current || !idbEntry) return;
            const totalCached =
              (idbEntry.kelurahanItems?.length ?? 0) +
              (idbEntry.pembangunanItems?.length ?? 0) +
              (idbEntry.posyanduItems?.length ?? 0) +
              (idbEntry.poskamlingItems?.length ?? 0);
            if (totalCached > 0) {
              setKelurahanItems(idbEntry.kelurahanItems || []);
              setPembangunanItems(idbEntry.pembangunanItems || []);
              setPosyanduItems(idbEntry.posyanduItems || []);
              if (Array.isArray(idbEntry.poskamlingItems)) {
                setPoskamlingItems(randomizePoskamlingCovers(idbEntry.poskamlingItems));
              }
              hasHydratedItemsRef.current = true;
              setLoadError('');
              setIsLoading(false);
            }
          })
          .catch(() => {});
      }
    }

    const reqId = ++requestIdRef.current;
    if (!hasHydratedItemsRef.current || forceRefresh) {
      setIsLoading(true);
    }
    setLoadError('');

    // 1. Jalur cepat Production Edge Cache Vercel (/api/public-galeri) + Poskamling (getDocs limit 48)
    if (shouldUseEdgeGaleriApi()) {
      try {
        const [edgeData, nextPoskamling] = await Promise.all([
          fetchGalleryFromEdgeApi(),
          fetchPoskamlingGalleryCards().catch((err) => {
            if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted(err);
            return [] as GaleriItemNormalized[];
          }),
        ]);
        if (!isMountedRef.current || reqId !== requestIdRef.current) return;
        hasLiveDataRef.current = true;
        hasHydratedItemsRef.current = true;
        setKelurahanItems(edgeData.kelurahanItems);
        setPembangunanItems(edgeData.pembangunanItems);
        setPosyanduItems(edgeData.posyanduItems);
        setPoskamlingItems(nextPoskamling);
        setLoadError('');
        setIsLoading(false);
        saveGalleryCache({
          fetchedAt: Date.now(),
          kelurahanItems: edgeData.kelurahanItems,
          pembangunanItems: edgeData.pembangunanItems,
          posyanduItems: edgeData.posyanduItems,
          poskamlingItems: nextPoskamling,
        });
        return;
      } catch (edgeErr) {
        console.warn('[GaleriKegiatanSection] Fallback dari /api/public-galeri ke Firestore:', edgeErr);
      }
    }

    // 2. Fallback langsung ke Firestore getDocs (dipakai di localhost, preview run.app, atau jika Edge API gagal)
    if (!db || isFirestoreQuotaCooldownActive()) {
      if (!isMountedRef.current || reqId !== requestIdRef.current) return;
      setLoadError('Koneksi lambat, gagal memuat data');
      setIsLoading(false);
      return;
    }

    const [kelRes, pbRes, posRes, poskamlingRes] = await Promise.allSettled([
      fetchCollectionLatestLimited(
        KEGIATAN_KELURAHAN_COLLECTION,
        'tanggal',
        'createdAt',
        PUBLIC_GALLERY_FETCH_LIMIT
      ),
      fetchCollectionLatestLimited(
        'realisasi_pembangunan',
        'createdAt',
        'updatedAt',
        PUBLIC_PEMBANGUNAN_FETCH_LIMIT
      ),
      fetchCollectionLatestLimited(
        'pkk_posyandu_reports',
        'tanggal',
        'createdAt',
        PUBLIC_GALLERY_FETCH_LIMIT
      ),
      fetchPoskamlingGalleryCards(),
    ]);

    if (!isMountedRef.current || reqId !== requestIdRef.current) return;

    const handleErr = (reason: unknown, label: string) => {
      if (isQuotaExhaustedError(reason)) {
        markFirestoreQuotaExhausted(reason);
      } else {
        console.warn(`[GaleriKegiatanSection] Gagal memuat ${label}:`, reason);
      }
    };

    let succeededCount = 0;
    let failedCount = 0;

    const nextKelurahan: GaleriItemNormalized[] = [];
    if (kelRes.status === 'fulfilled') {
      succeededCount += 1;
      kelRes.value.forEach((docSnap) => {
        const item = normalizeKelurahanDoc(docSnap.id, docSnap.data() || {});
        if (item) nextKelurahan.push(item);
      });
    } else {
      failedCount += 1;
      handleErr(kelRes.reason, KEGIATAN_KELURAHAN_COLLECTION);
    }

    const nextPembangunan: GaleriItemNormalized[] = [];
    if (pbRes.status === 'fulfilled') {
      succeededCount += 1;
      pbRes.value.forEach((docSnap) => {
        const item = normalizePembangunanDoc(docSnap.id, docSnap.data() || {});
        if (item) nextPembangunan.push(item);
      });
    } else {
      failedCount += 1;
      handleErr(pbRes.reason, 'realisasi_pembangunan');
    }

    const nextPosyandu: GaleriItemNormalized[] = [];
    if (posRes.status === 'fulfilled') {
      succeededCount += 1;
      posRes.value.forEach((docSnap) => {
        const item = normalizePosyanduDoc(docSnap.id, docSnap.data() || {}, 'posyandu');
        if (item) nextPosyandu.push(item);
      });
    } else {
      failedCount += 1;
      handleErr(posRes.reason, 'pkk_posyandu_reports');
    }

    let nextPoskamling: GaleriItemNormalized[] = [];
    if (poskamlingRes.status === 'fulfilled') {
      succeededCount += 1;
      nextPoskamling = poskamlingRes.value;
    } else {
      failedCount += 1;
      handleErr(poskamlingRes.reason, POSKAMLING_COLLECTION);
    }

    if (succeededCount === 0) {
      if (!hasHydratedItemsRef.current) {
        setLoadError('Koneksi lambat, gagal memuat data');
      }
      setIsLoading(false);
      return;
    }

    hasLiveDataRef.current = true;
    hasHydratedItemsRef.current = true;
    setKelurahanItems(nextKelurahan);
    setPembangunanItems(nextPembangunan);
    setPosyanduItems(nextPosyandu);
    setPoskamlingItems(nextPoskamling);
    setLoadError('');
    setIsLoading(false);

    // Simpan ke cache memori & IndexedDB saat seluruh koleksi berhasil dimuat
    if (failedCount === 0) {
      saveGalleryCache({
        fetchedAt: Date.now(),
        kelurahanItems: nextKelurahan,
        pembangunanItems: nextPembangunan,
        posyanduItems: nextPosyandu,
        poskamlingItems: nextPoskamling,
      });
    }
  }, []);

  useEffect(() => {
    loadGalleryData(false);
  }, [loadGalleryData]);

  const allItems = useMemo(
    () =>
      sortGalleryNewestFirst([
        ...kelurahanItems,
        ...pembangunanItems,
        ...posyanduItems,
        ...poskamlingItems,
      ]),
    [kelurahanItems, pembangunanItems, posyanduItems, poskamlingItems]
  );

  const filterCounts = useMemo<Record<GaleriFilter, number>>(
    () => ({
      Semua: allItems.length,
      Kelurahan: kelurahanItems.length,
      Pembangunan: pembangunanItems.length,
      Posyandu: posyanduItems.length,
      Poskamling: poskamlingItems.length,
    }),
    [
      allItems.length,
      kelurahanItems.length,
      pembangunanItems.length,
      posyanduItems.length,
      poskamlingItems.length,
    ]
  );

  const visibleItems = useMemo(() => {
    if (activeFilter === 'Semua') return allItems;
    return allItems.filter((item) => item.sumber === activeFilter);
  }, [allItems, activeFilter]);

  const totalVisible = visibleItems.length;
  const totalPages = Math.max(1, Math.ceil(totalVisible / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const showingFrom = totalVisible === 0 ? 0 : pageStartIndex + 1;
  const showingTo = Math.min(pageStartIndex + ITEMS_PER_PAGE, totalVisible);

  const paginatedItems = useMemo(
    () => visibleItems.slice(pageStartIndex, pageStartIndex + ITEMS_PER_PAGE),
    [visibleItems, pageStartIndex]
  );

  // Reset ke halaman 1 setiap kali filter berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [activeFilter]);

  // Pastikan halaman aktif tidak melebihi total halaman jika jumlah data berubah
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handleSelectFilter = (filter: GaleriFilter) => {
    setActiveFilter(filter);
    setCurrentPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(nextPage, totalPages));
    if (clamped === safePage) return;
    setCurrentPage(clamped);
    requestAnimationFrame(() => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };


  const applyLoadedFullPhotos = useCallback(
    (targetItem: GaleriItemNormalized, fullPhotos: string[]) => {
      const cappedPhotos =
        targetItem.sumber === 'Pembangunan'
          ? fullPhotos.slice(0, MAX_PUBLIC_PEMBANGUNAN_PHOTOS)
          : fullPhotos;
      if (cappedPhotos.length === 0) return;
      fullPhotosMemoryCache.set(targetItem.id, cappedPhotos);

      const patchList = (list: GaleriItemNormalized[]) =>
        list.map((entry) =>
          entry.id === targetItem.id
            ? {
                ...entry,
                photos: cappedPhotos,
                jumlahFoto: cappedPhotos.length,
                fullPhotosLoaded: true,
              }
            : entry
        );

      if (targetItem.sumber === 'Kelurahan') {
        setKelurahanItems(patchList);
      } else if (targetItem.sumber === 'Pembangunan') {
        setPembangunanItems(patchList);
      } else {
        setPosyanduItems(patchList);
      }

      const existingGalleryCache = getSyncGalleryCache();
      if (existingGalleryCache) {
        saveGalleryCache({
          ...existingGalleryCache,
          kelurahanItems:
            targetItem.sumber === 'Kelurahan'
              ? patchList(existingGalleryCache.kelurahanItems)
              : existingGalleryCache.kelurahanItems,
          pembangunanItems:
            targetItem.sumber === 'Pembangunan'
              ? patchList(existingGalleryCache.pembangunanItems)
              : existingGalleryCache.pembangunanItems,
          posyanduItems:
            targetItem.sumber === 'Posyandu'
              ? patchList(existingGalleryCache.posyanduItems)
              : existingGalleryCache.posyanduItems,
        });
      }

      if (activeLightboxIdRef.current === targetItem.id) {
        setLightboxItem((prev) =>
          prev && prev.id === targetItem.id
            ? {
                ...prev,
                photos: cappedPhotos,
                jumlahFoto: cappedPhotos.length,
                fullPhotosLoaded: true,
              }
            : prev
        );
        setActivePhotoIndex((prevIdx) =>
          prevIdx >= cappedPhotos.length ? 0 : prevIdx
        );
      }
    },
    []
  );

  // Lazy-load foto sampul (maks. 2 foto Selesai untuk Pembangunan) untuk kartu di halaman aktif
  // jika coverFoto sempat dipangkas oleh anggaran payload Edge API /api/public-galeri
  const coverHydratingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!db || isFirestoreQuotaCooldownActive()) return;
    const missingCoverItems = paginatedItems.filter(
      (item) =>
        item.photos.length === 0 &&
        item.jumlahFoto > 0 &&
        !item.fullPhotosLoaded &&
        !coverHydratingIdsRef.current.has(item.id)
    );
    if (missingCoverItems.length === 0) return;

    missingCoverItems.forEach((item) => {
      coverHydratingIdsRef.current.add(item.id);
      const cached = fullPhotosMemoryCache.get(item.id);
      if (cached && cached.length > 0) {
        applyLoadedFullPhotos(item, cached);
        coverHydratingIdsRef.current.delete(item.id);
        return;
      }

      withTimeout(getDoc(doc(db, item.collectionName, item.docId)), 10000)
        .then((snap) => {
          if (!isMountedRef.current || !snap.exists()) return;
          const rawData = snap.data() || {};
          let normalized: GaleriItemNormalized | null = null;
          if (item.collectionName === 'kegiatan_kelurahan') {
            normalized = normalizeKelurahanDoc(snap.id, rawData);
          } else if (item.collectionName === 'realisasi_pembangunan') {
            normalized = normalizePembangunanDoc(snap.id, rawData);
          } else {
            normalized = normalizePosyanduDoc(snap.id, rawData, 'posyandu');
          }
          if (normalized && normalized.photos.length > 0) {
            applyLoadedFullPhotos(item, normalized.photos);
          }
        })
        .catch((err) => {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted(err);
          }
        })
        .finally(() => {
          coverHydratingIdsRef.current.delete(item.id);
        });
    });
  }, [paginatedItems, applyLoadedFullPhotos]);

  const closeLightbox = () => {
    activeLightboxIdRef.current = null;
    setLightboxItem(null);
    setPoskamlingZoomIndex(null);
    setIsLoadingFullPhotos(false);
    setCopiedLightboxId(null);
  };

  const openLightbox = async (item: GaleriItemNormalized) => {
    activeLightboxIdRef.current = item.id;
    setLightboxItem(item);
    setPoskamlingZoomIndex(null);
    setActivePhotoIndex(0);

    const needsFullPhotos =
      !item.fullPhotosLoaded &&
      (item.jumlahFoto > item.photos.length || (item.jumlahFoto > 1 && item.photos.length <= 1));

    if (!needsFullPhotos) {
      setIsLoadingFullPhotos(false);
      return;
    }

    const cachedPhotos = fullPhotosMemoryCache.get(item.id);
    if (cachedPhotos && cachedPhotos.length > 0) {
      applyLoadedFullPhotos(item, cachedPhotos);
      setIsLoadingFullPhotos(false);
      return;
    }

    if (!db || isFirestoreQuotaCooldownActive()) {
      setIsLoadingFullPhotos(false);
      return;
    }

    setIsLoadingFullPhotos(true);
    try {
      const snap = await withTimeout(
        getDoc(doc(db, item.collectionName, item.docId)),
        10000
      );
      if (!isMountedRef.current || activeLightboxIdRef.current !== item.id) return;
      if (snap.exists()) {
        const rawData = snap.data() || {};
        let normalized: GaleriItemNormalized | null = null;
        if (item.collectionName === 'kegiatan_kelurahan') {
          normalized = normalizeKelurahanDoc(snap.id, rawData);
        } else if (item.collectionName === 'realisasi_pembangunan') {
          normalized = normalizePembangunanDoc(snap.id, rawData);
        } else {
          normalized = normalizePosyanduDoc(snap.id, rawData, 'posyandu');
        }
        if (normalized && normalized.photos.length > 0) {
          applyLoadedFullPhotos(item, normalized.photos);
        }
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      } else {
        console.warn('[GaleriKegiatanSection] Gagal memuat foto lengkap on-demand:', err);
      }
    } finally {
      if (isMountedRef.current && activeLightboxIdRef.current === item.id) {
        setIsLoadingFullPhotos(false);
      }
    }
  };

  const lightboxPhotos = lightboxItem ? lightboxItem.photos : [];

  const goPrevPhoto = () => {
    if (lightboxPhotos.length <= 1) return;
    setActivePhotoIndex((prev) => (prev - 1 + lightboxPhotos.length) % lightboxPhotos.length);
  };

  const goNextPhoto = () => {
    if (lightboxPhotos.length <= 1) return;
    setActivePhotoIndex((prev) => (prev + 1) % lightboxPhotos.length);
  };

  useEffect(() => {
    if (!lightboxItem) return;
    const total = lightboxItem.photos.length;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowLeft' && total > 1) {
        setActivePhotoIndex((prev) => (prev - 1 + total) % total);
      } else if (e.key === 'ArrowRight' && total > 1) {
        setActivePhotoIndex((prev) => (prev + 1) % total);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxItem]);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="kegiatan-kelurahan-heading"
      className="space-y-3 sm:space-y-4 scroll-mt-20 pb-6 sm:pb-8"
    >
      {/* Header Seksi */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
            DOKUMENTASI RESMI
          </p>
          <h2
            id="kegiatan-kelurahan-heading"
            className="font-display text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight"
          >
            Galeri Kegiatan Kelurahan Mangga
          </h2>
        </div>

        <a
          href={INSTAGRAM_KELURAHAN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start sm:self-auto inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-full bg-white hover:bg-rose-50/70 border border-slate-200/90 hover:border-rose-300 text-xs sm:text-sm font-semibold text-slate-800 hover:text-[#E1306C] shadow-xs transition-colors whitespace-nowrap shrink-0"
        >
          <StoreLinkIcon iconType="instagram" className="w-4 h-4 text-[#E1306C] shrink-0" />
          <span>Lihat di @kelurahanmangga</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </a>
      </div>

      {/* 4 Tombol Filter Sumber Ringkas 1 Baris */}
      {!isLoading && allItems.length > 0 && (
        <div
          role="tablist"
          aria-label="Filter sumber galeri kegiatan"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {FILTER_OPTIONS.map((filter) => {
            const isActive = activeFilter === filter;
            const count = filterCounts[filter];
            return (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectFilter(filter)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  isActive
                    ? getFilterActiveClass(filter)
                    : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                <span>{filter}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Konten Galeri */}
      {isLoading ? (
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
          aria-busy="true"
          aria-label="Memuat galeri kegiatan Kelurahan Mangga"
        >
          {Array.from({ length: ITEMS_PER_PAGE }).map((_, idx) => (
            <div
              key={`galeri_skeleton_${idx}`}
              className="flex flex-col rounded-2xl border border-slate-200/80 bg-white overflow-hidden animate-pulse"
            >
              <div className="h-36 sm:h-44 w-full bg-slate-200/80" />
              <div className="p-2.5 sm:p-3.5 space-y-2.5">
                <div className="h-3.5 w-4/5 bg-slate-200 rounded-md" />
                <div className="h-3 w-3/5 bg-slate-100 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError && allItems.length === 0 ? (
        <div className="bg-amber-50/80 rounded-2xl border border-amber-200 p-6 sm:p-8 text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-bold text-slate-900">
              Koneksi lambat, gagal memuat data
            </p>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Pastikan jaringan internet Anda stabil lalu coba muat ulang tanpa perlu menyegarkan
              seluruh halaman.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadGalleryData(true)}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>Muat Ulang Data</span>
          </button>
        </div>
      ) : allItems.length === 0 ? (
        /* Kartu Ajakan Ringkas Bila Belum Ada Kegiatan */
        <div className="bg-white rounded-2xl border border-slate-200/80 p-7 sm:p-9 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 shadow-xs">
          <div className="flex items-start gap-4 max-w-xl">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
              <Camera className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A]">
                Ikuti Dokumentasi Kegiatan Kelurahan Mangga
              </h3>
              <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
                Dokumentasi kegiatan pelayanan, pembangunan, dan Posyandu Kelurahan Mangga akan
                ditampilkan di sini. Kunjungi Instagram resmi kami untuk pembaruan harian.
              </p>
            </div>
          </div>

          <a
            href={INSTAGRAM_KELURAHAN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 shadow-xs"
          >
            <StoreLinkIcon iconType="instagram" className="w-4 h-4 shrink-0" />
            <span>Kunjungi @kelurahanmangga</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-3">
          <Camera className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Belum ada dokumentasi berfoto pada kategori {activeFilter}.
          </p>
          <button
            type="button"
            onClick={() => handleSelectFilter('Semua')}
            className="inline-flex items-center px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
          >
            Tampilkan Semua ({allItems.length})
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Grid Responsif Simetris: HP 2 Kolom x 4 Baris | Desktop 4 Kolom x 2 Baris (8 Kartu/Halaman) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {paginatedItems.map((item) => {
            const coverPhoto = item.coverPhoto || item.photos[0] || '';
            const totalPhotoCount = Math.max(item.jumlahFoto, item.photos.length);
            const isPoskamlingCard = item.sumber === 'Poskamling';
            const imgFailed = Boolean(brokenImages[item.id]);

            return (
              <article
                key={item.id}
                onClick={() => openLightbox(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openLightbox(item);
                  }
                }}
                className="flex flex-col h-full rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden group cursor-pointer transition-all duration-200 hover:border-teal-300/80 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              >
                {/* Frame Foto Kompak (Utuh Tanpa Terpotong) */}
                <div className="relative h-36 sm:h-44 w-full bg-slate-100 flex items-center justify-center overflow-hidden">
                  {coverPhoto && !imgFailed ? (
                    <img
                      src={coverPhoto}
                      alt={item.judul}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-teal-50 to-slate-100 flex flex-col items-center justify-center p-3 text-center text-[#0F766E]">
                      <Camera className="w-6 h-6 sm:w-7 sm:h-7 opacity-60 mb-1" />
                      <span className="text-[11px] sm:text-xs font-semibold text-slate-700 line-clamp-2">
                        {item.judul}
                      </span>
                    </div>
                  )}

                  {isPoskamlingCard ? (
                    <span className="absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 px-1.5 sm:px-2 py-0.5 rounded-full bg-slate-900/80 backdrop-blur-xs text-white text-[10px] font-semibold shadow-sm tabular-nums">
                      📷 {totalPhotoCount} Lingkungan
                    </span>
                  ) : totalPhotoCount > 1 ? (
                    <span className="absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 px-1.5 sm:px-2 py-0.5 rounded-full bg-slate-900/80 backdrop-blur-xs text-white text-[10px] font-semibold shadow-sm tabular-nums">
                      📷 {totalPhotoCount} Foto
                    </span>
                  ) : null}
                </div>

                {/* Konten Kartu Kompak */}
                <div className="p-2.5 sm:p-3.5 space-y-1.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] text-slate-500 tabular-nums">
                        <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{formatTanggalId(item.tanggal, item.timestampMs)}</span>
                      </span>
                      <span
                        className={`inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-full border text-[9px] sm:text-[10px] font-semibold truncate max-w-full ${getSourceBadgeClass(
                          item.sumber
                        )}`}
                      >
                        {item.badgeLabel}
                      </span>
                    </div>

                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 leading-snug group-hover:text-[#0F766E] transition-colors">
                      {item.judul}
                    </h3>

                    {item.keterangan && (
                      <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-2">
                        {item.keterangan}
                      </p>
                    )}
                  </div>

                  <div className="pt-1.5 sm:pt-2 mt-1 border-t border-slate-100 flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-[#0F766E] group-hover:underline truncate">
                      {totalPhotoCount > 1
                        ? `Lihat ${totalPhotoCount} Foto`
                        : 'Lihat Detail'}
                    </span>
                    {item.sumber === 'Pembangunan' && normalizeExternalPostUrl(item.linkPostingan) ? (
                      <a
                        href={normalizeExternalPostUrl(item.linkPostingan)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Buka tautan postingan media sosial"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 hover:bg-teal-100 border border-teal-200/80 text-[10px] font-semibold text-[#0F766E] shrink-0 transition-colors"
                      >
                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                        <span>Postingan</span>
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                      </a>
                    ) : (
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          </div>

          {/* Navigasi Paginasi Rapi (8 Kartu / Halaman) */}
          {totalPages > 1 && (
            <nav
              aria-label="Navigasi halaman galeri kegiatan"
              className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-200/70"
            >
              <button
                type="button"
                onClick={() => handlePageChange(safePage - 1)}
                disabled={safePage <= 1}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                <span aria-hidden="true">←</span>
                <span>Sebelumnya</span>
              </button>

              <div className="text-center space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-slate-800 tabular-nums">
                  Halaman {safePage} dari {totalPages}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Menampilkan {showingFrom}–{showingTo} dari {totalVisible} kegiatan
                </p>
              </div>

              <button
                type="button"
                onClick={() => handlePageChange(safePage + 1)}
                disabled={safePage >= totalPages}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                <span>Selanjutnya</span>
                <span aria-hidden="true">→</span>
              </button>
            </nav>
          )}
        </div>
      )}

      {/* Modal Galeri / Lightbox */}
      {lightboxItem && (
        <div
          onClick={closeLightbox}
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.judul}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl flex flex-col max-h-[92vh] my-auto"
          >
            {/* Bar Atas Modal dengan Tombol Tutup Mudah Disentuh */}
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 min-w-0">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{formatTanggalId(lightboxItem.tanggal, lightboxItem.timestampMs)}</span>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${getSourceBadgeClass(
                    lightboxItem.sumber
                  )}`}
                >
                  {lightboxItem.badgeLabel}
                </span>
                {lightboxItem.sumber === 'Poskamling' && lightboxItem.poskamlingEntries ? (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-700 tabular-nums">
                      {lightboxItem.poskamlingEntries.length} Lingkungan
                    </span>
                  </>
                ) : Math.max(lightboxPhotos.length, lightboxItem.jumlahFoto) > 1 ? (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-700 tabular-nums inline-flex items-center gap-1.5">
                      <span>
                        Foto {activePhotoIndex + 1} /{' '}
                        {Math.max(lightboxPhotos.length, lightboxItem.jumlahFoto)}
                      </span>
                      {isLoadingFullPhotos && (
                        <span className="text-[10px] font-medium text-[#0F766E] animate-pulse">
                          (Memuat semua foto...)
                        </span>
                      )}
                    </span>
                  </>
                ) : null}
              </div>

              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Tutup galeri foto"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Area Scroll Isi Modal */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {lightboxItem.sumber === 'Poskamling' &&
              lightboxItem.poskamlingEntries &&
              lightboxItem.poskamlingEntries.length > 0 ? (
                <div className="bg-white">
                  {poskamlingZoomIndex !== null &&
                  lightboxItem.poskamlingEntries[poskamlingZoomIndex] ? (
                    (() => {
                      const entries = lightboxItem.poskamlingEntries!;
                      const currentEntry = entries[poskamlingZoomIndex];
                      return (
                        <div>
                          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setPoskamlingZoomIndex(null)}
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E] hover:underline cursor-pointer"
                            >
                              <ChevronLeft className="w-4 h-4" />
                              <span>Kembali ke Semua Lingkungan ({entries.length})</span>
                            </button>
                            <span className="text-xs font-bold text-slate-700 tabular-nums">
                              {poskamlingZoomIndex + 1} / {entries.length}
                            </span>
                          </div>
                          <div className="relative flex items-center justify-center bg-slate-900/95 p-2 sm:p-3">
                            <img
                              src={currentEntry.foto}
                              alt={`Kegiatan Poskamling ${currentEntry.lingkunganLabel}`}
                              className="object-contain max-h-[60dvh] w-full mx-auto select-none"
                            />
                            {entries.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPoskamlingZoomIndex(
                                      (poskamlingZoomIndex - 1 + entries.length) %
                                        entries.length
                                    )
                                  }
                                  aria-label="Lingkungan sebelumnya"
                                  className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 min-h-[42px] min-w-[42px] rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                                >
                                  <ChevronLeft className="w-5 h-5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPoskamlingZoomIndex(
                                      (poskamlingZoomIndex + 1) % entries.length
                                    )
                                  }
                                  aria-label="Lingkungan berikutnya"
                                  className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 min-h-[42px] min-w-[42px] rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                                >
                                  <ChevronRight className="w-5 h-5" />
                                </button>
                              </>
                            )}
                          </div>
                          <div className="p-4 sm:p-5 space-y-2 border-t border-slate-100">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="font-display text-base font-bold text-slate-900">
                                {currentEntry.lingkunganLabel}
                              </h4>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                  currentEntry.statusKondisi === 'Ada Catatan'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {currentEntry.statusKondisi}
                              </span>
                            </div>
                            {currentEntry.jamRonda && (
                              <p className="text-xs text-slate-600 inline-flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                                <span>Jam Ronda: {currentEntry.jamRonda}</span>
                              </p>
                            )}
                            {currentEntry.catatan && (
                              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                                {currentEntry.catatan}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="space-y-0.5">
                          <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] leading-snug inline-flex items-center gap-2">
                            <Shield className="w-5 h-5 text-indigo-600 shrink-0" />
                            <span>{lightboxItem.judul}</span>
                          </h3>
                          <p className="text-xs text-slate-500">
                            {formatTanggalId(lightboxItem.tanggal, lightboxItem.timestampMs)} ·{' '}
                            <strong className="text-slate-700">
                              {lightboxItem.poskamlingEntries.length} Lingkungan
                            </strong>{' '}
                            terdokumentasi
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {lightboxItem.poskamlingEntries.map((entry, idx) => (
                          <div
                            key={entry.docId || `${entry.lingkungan}-${idx}`}
                            className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs flex flex-col"
                          >
                            <button
                              type="button"
                              onClick={() => setPoskamlingZoomIndex(idx)}
                              className="relative h-44 w-full bg-slate-100 flex items-center justify-center overflow-hidden cursor-pointer group"
                              title={`Perbesar foto ${entry.lingkunganLabel}`}
                            >
                              <img
                                src={entry.foto}
                                alt={`Poskamling ${entry.lingkunganLabel}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform"
                              />
                            </button>
                            <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="text-xs font-extrabold text-slate-900">
                                    {entry.lingkunganLabel}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border leading-tight ${
                                      entry.statusKondisi === 'Ada Catatan'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    {entry.statusKondisi}
                                  </span>
                                </div>

                                {entry.jamRonda && (
                                  <p className="text-[11px] text-slate-600 inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-[#0F766E] shrink-0" />
                                    <span>Jam Ronda: {entry.jamRonda}</span>
                                  </p>
                                )}

                                {entry.catatan && (
                                  <p className="text-[11px] text-slate-500 line-clamp-2 italic">
                                    &ldquo;{entry.catatan}&rdquo;
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
              {/* Foto Besar Aktif + Tombol Navigasi Panah */}
              {lightboxPhotos.length === 0 && isLoadingFullPhotos ? (
                <div className="bg-slate-900/95 h-56 sm:h-72 flex flex-col items-center justify-center gap-2 text-slate-300">
                  <RefreshCw className="w-6 h-6 animate-spin text-teal-400" />
                  <span className="text-xs font-medium">Memuat foto dokumentasi...</span>
                </div>
              ) : lightboxPhotos.length > 0 ? (
                <div className="bg-slate-900/95">
                  <div className="relative flex items-center justify-center bg-slate-900/95 p-2 sm:p-3">
                    <img
                      src={lightboxPhotos[activePhotoIndex] || lightboxPhotos[0]}
                      alt={`${lightboxItem.judul} - foto ${activePhotoIndex + 1}`}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="object-contain max-h-[65dvh] w-full mx-auto select-none"
                    />

                    {lightboxPhotos.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={goPrevPhoto}
                          aria-label="Foto sebelumnya"
                          className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                        >
                          <ChevronLeft className="w-6 h-6" />
                        </button>
                        <button
                          type="button"
                          onClick={goNextPhoto}
                          aria-label="Foto berikutnya"
                          className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                        >
                          <ChevronRight className="w-6 h-6" />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Barisan Thumbnail Kecil */}
                  {lightboxPhotos.length > 1 && (
                    <div className="px-3 py-2.5 bg-slate-900 border-t border-white/10 flex items-center justify-start sm:justify-center gap-2 overflow-x-auto">
                      {lightboxPhotos.map((thumb, idx) => {
                        const isActive = idx === activePhotoIndex;
                        return (
                          <button
                            key={`${idx}-${thumb.slice(-12)}`}
                            type="button"
                            onClick={() => setActivePhotoIndex(idx)}
                            aria-label={`Tampilkan foto ${idx + 1}`}
                            className={`relative w-14 h-11 sm:w-16 sm:h-12 min-h-[44px] rounded-lg overflow-hidden shrink-0 cursor-pointer transition-all border-2 ${
                              isActive
                                ? 'border-teal-400 ring-2 ring-teal-400/40 opacity-100 scale-105'
                                : 'border-transparent opacity-60 hover:opacity-95'
                            }`}
                          >
                            <img
                              src={thumb}
                              alt={`Thumbnail ${idx + 1}`}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Detail Judul, Tanggal, Lokasi, Keterangan Utuh & Tautan Instagram */}
              <div className="p-4 sm:p-6 space-y-3 bg-white">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                      <span>{formatTanggalId(lightboxItem.tanggal, lightboxItem.timestampMs)}</span>
                    </span>
                    {lightboxItem.lokasi && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                        <span>{lightboxItem.lokasi}</span>
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] leading-snug">
                    {lightboxItem.judul}
                  </h3>
                </div>

                {lightboxItem.keterangan && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {lightboxItem.keterangan}
                  </p>
                )}

                {(() => {
                  const validPostLink = normalizeExternalPostUrl(lightboxItem.linkPostingan);
                  const validIgLink = normalizeExternalPostUrl(lightboxItem.linkInstagram);
                  const showInstagramKelurahanBtn =
                    lightboxItem.sumber === 'Kelurahan' && Boolean(validIgLink);
                  const showPostLinkBtn = !showInstagramKelurahanBtn && Boolean(validPostLink);
                  const isCopied = copiedLightboxId === lightboxItem.id;

                  return (
                    <div className="pt-2 flex flex-wrap items-center gap-2.5">
                      {showInstagramKelurahanBtn && (
                        <a
                          href={validIgLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-gradient-to-r from-[#E1306C] to-[#C13584] hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-sm transition-opacity"
                        >
                          <StoreLinkIcon iconType="instagram" className="w-4 h-4 shrink-0" />
                          <span>Lihat di Instagram @kelurahanmangga</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      )}

                      {showPostLinkBtn && (
                        <a
                          href={validPostLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
                        >
                          <Link2 className="w-4 h-4 shrink-0" />
                          <span>Lihat Postingan</span>
                          <ArrowUpRight className="w-4 h-4 shrink-0" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleShareCopyLightbox(lightboxItem)}
                        className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-full border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                          isCopied
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-4 h-4 shrink-0" />
                            <span>Tersalin!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 shrink-0" />
                            <span>Salin Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })()}
              </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
