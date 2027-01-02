import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from './firebase';
import { ROMAN_NUMERALS } from '../data/keplingList';
import { SuratKedinasanItem } from '../types';
import { saveSuratItem } from './suratService';
import {
  IZIN_KEPLING_COLLECTION,
  invalidateApprovedIzinCache,
  normalizeIsoDate,
  normalizeLingkunganNumber,
} from './izinKeplingHelper';
import { kirimNotifTelegram } from '../utils/notifTelegram';

export type JenisIzinKepling = 'Izin' | 'Cuti' | 'Sakit';
export type StatusIzinKepling = 'Menunggu' | 'Disetujui' | 'Ditolak';

export interface IzinKeplingRecord {
  id: string;
  keplingId: string;
  nomorLingkungan: number;
  lingkungan: string;
  lingkunganRomawi: string;
  namaKepling: string;
  jenisIzin: JenisIzinKepling;
  tanggalMulai: string;
  tanggalSelesai: string;
  alasan: string;
  penggantiSementara: string;
  lampiranFoto: string;
  status: StatusIzinKepling;
  catatanLurah: string;
  diprosesOleh: string;
  diprosesPada: string;
  tanggalPengajuan: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitIzinKeplingInput {
  keplingId: string;
  nomorLingkungan: number;
  namaKepling: string;
  jenisIzin: JenisIzinKepling;
  tanggalMulai: string;
  tanggalSelesai: string;
  alasan: string;
  penggantiSementara?: string;
  lampiranFoto?: string;
  tanggalPengajuan: string;
}

export interface SubmitIzinKeplingResult {
  record: IzinKeplingRecord;
  suratMasukRecorded: boolean;
}

const mapDocToIzinRecord = (
  docId: string,
  d: Record<string, unknown>
): IzinKeplingRecord | null => {
  const nomorLingkungan =
    normalizeLingkunganNumber(d.nomorLingkungan) ??
    normalizeLingkunganNumber(d.lingkungan) ??
    normalizeLingkunganNumber(d.keplingId) ??
    1;
  const roman = ROMAN_NUMERALS[nomorLingkungan - 1] || String(nomorLingkungan);
  const rawJenis = String(d.jenisIzin ?? 'Izin').trim();
  const jenisIzin: JenisIzinKepling =
    rawJenis === 'Cuti' ? 'Cuti' : rawJenis === 'Sakit' ? 'Sakit' : 'Izin';
  const rawStatus = String(d.status ?? 'Menunggu').trim();
  const status: StatusIzinKepling =
    rawStatus === 'Disetujui'
      ? 'Disetujui'
      : rawStatus === 'Ditolak'
      ? 'Ditolak'
      : 'Menunggu';
  const tanggalMulai = normalizeIsoDate(d.tanggalMulai);
  const tanggalSelesai = normalizeIsoDate(d.tanggalSelesai) || tanggalMulai;
  const createdAt = String(d.createdAt ?? '').trim() || new Date().toISOString();
  const tanggalPengajuan =
    normalizeIsoDate(d.tanggalPengajuan) || normalizeIsoDate(createdAt) || tanggalMulai;

  return {
    id: docId,
    keplingId: String(d.keplingId ?? `kepling_${nomorLingkungan}`).trim(),
    nomorLingkungan,
    lingkungan: String(d.lingkungan ?? `Lingkungan ${roman}`).trim() || `Lingkungan ${roman}`,
    lingkunganRomawi: String(d.lingkunganRomawi ?? roman).trim() || roman,
    namaKepling: String(d.namaKepling ?? d.nama ?? '').trim(),
    jenisIzin,
    tanggalMulai,
    tanggalSelesai,
    alasan: String(d.alasan ?? d.keterangan ?? '').trim(),
    penggantiSementara: String(d.penggantiSementara ?? '').trim(),
    lampiranFoto: String(d.lampiranFoto ?? '').trim(),
    status,
    catatanLurah: String(d.catatanLurah ?? '').trim(),
    diprosesOleh: String(d.diprosesOleh ?? '').trim(),
    diprosesPada: String(d.diprosesPada ?? '').trim(),
    tanggalPengajuan,
    createdAt,
    updatedAt: String(d.updatedAt ?? createdAt).trim(),
  };
};

/**
 * Mengajukan izin Kepling ke koleksi `izin_kepling` dan secara otomatis mencatat
 * 1 entri baru ke koleksi Surat Masuk (`surat_kedinasan`) dengan `try/catch`.
 */
export const submitIzinKepling = async (
  input: SubmitIzinKeplingInput
): Promise<SubmitIzinKeplingResult> => {
  if (!db) {
    throw new Error('Koneksi database belum siap.');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error(
      'Batas penggunaan harian sementara tercapai. Silakan coba beberapa menit lagi.'
    );
  }

  const nomorLingkungan = Math.max(1, Math.min(24, Math.floor(Number(input.nomorLingkungan) || 1)));
  const lingkunganRomawi = ROMAN_NUMERALS[nomorLingkungan - 1] || String(nomorLingkungan);
  const lingkungan = `Lingkungan ${lingkunganRomawi}`;
  const namaKepling = String(input.namaKepling || '').trim();
  const jenisIzin: JenisIzinKepling =
    input.jenisIzin === 'Cuti'
      ? 'Cuti'
      : input.jenisIzin === 'Sakit'
      ? 'Sakit'
      : 'Izin';
  const tanggalMulai = normalizeIsoDate(input.tanggalMulai);
  const tanggalSelesai = normalizeIsoDate(input.tanggalSelesai) || tanggalMulai;
  const tanggalPengajuan = normalizeIsoDate(input.tanggalPengajuan) || tanggalMulai;
  const alasan = String(input.alasan || '').trim();
  const penggantiSementara = String(input.penggantiSementara || '').trim();
  const lampiranFoto = typeof input.lampiranFoto === 'string' ? input.lampiranFoto.trim() : '';

  if (!tanggalMulai || !tanggalSelesai) {
    throw new Error('Tanggal mulai dan tanggal selesai izin wajib diisi.');
  }
  if (tanggalSelesai < tanggalMulai) {
    throw new Error('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
  }
  if (!alasan) {
    throw new Error('Alasan permohonan izin wajib diisi.');
  }

  const nowIso = new Date().toISOString();
  const suffix = Math.random().toString(36).slice(2, 6);
  const izinId = `izin_${tanggalPengajuan}_LK${String(nomorLingkungan).padStart(2, '0')}_${Date.now().toString(36)}${suffix}`;

  const record: IzinKeplingRecord = {
    id: izinId,
    keplingId: String(input.keplingId || `kepling_${nomorLingkungan}`).trim(),
    nomorLingkungan,
    lingkungan,
    lingkunganRomawi,
    namaKepling,
    jenisIzin,
    tanggalMulai,
    tanggalSelesai,
    alasan,
    penggantiSementara,
    lampiranFoto,
    status: 'Menunggu',
    catatanLurah: '',
    diprosesOleh: '',
    diprosesPada: '',
    tanggalPengajuan,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const cleanIzinPayload = sanitizeFirestorePayload(record);

  try {
    await setDoc(doc(db, IZIN_KEPLING_COLLECTION, izinId), cleanIzinPayload, { merge: true });
    kirimNotifTelegram({
      judul: '📋 Pengajuan Izin/Cuti Kepling',
      pengirim: namaKepling || lingkungan,
      lingkungan,
      kategori: jenisIzin,
      ringkasan: `${tanggalMulai} s.d. ${tanggalSelesai} — ${alasan}`,
    });
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      throw new Error('Batas penggunaan harian sementara tercapai. Silakan coba lagi nanti.');
    }
    throw err;
  }

  // Pencatatan otomatis 1 entri baru ke koleksi Surat Masuk (`surat_kedinasan`)
  let suratMasukRecorded = false;
  try {
    const keteranganPengganti = penggantiSementara
      ? ` — Pengganti Sementara: ${penggantiSementara}`
      : '';
    const isiRingkas = `${alasan} (${tanggalMulai} s.d. ${tanggalSelesai})${keteranganPengganti}`;

    const suratPayload: SuratKedinasanItem = {
      id: `surat_izin_${izinId}`,
      nomorSurat: `IZIN/LK-${lingkunganRomawi}/${tanggalPengajuan.replace(/-/g, '')}`,
      tanggalSurat: tanggalPengajuan,
      jenisSurat: 'SURAT_MASUK',
      kategori: 'KELURAHAN',
      perihal: `Permohonan Izin Kepala Lingkungan ${lingkunganRomawi} — ${namaKepling} (${jenisIzin})`,
      asalSurat: `Kepala Lingkungan ${lingkunganRomawi} (${namaKepling})`,
      tujuanSurat: 'Lurah Mangga',
      sifat: 'PENTING',
      status: 'TERCATAT',
      isiRingkas,
      fileUrl: lampiranFoto || '',
      fileName: lampiranFoto
        ? `Lampiran_Izin_LK_${lingkunganRomawi}_${tanggalPengajuan}.webp`
        : '',
      fileType: lampiranFoto ? 'image/webp' : '',
      dibuatOlehNama: namaKepling,
      dibuatOlehRole: 'kepling',
      sumber: 'izin_kepling',
      izinId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const cleanSuratPayload = sanitizeFirestorePayload(suratPayload) as SuratKedinasanItem;
    await saveSuratItem(cleanSuratPayload);
    suratMasukRecorded = true;
  } catch (suratErr) {
    console.warn(
      '[izinKeplingService] Pengajuan izin tersimpan, namun pencatatan otomatis ke Surat Masuk gagal:',
      suratErr
    );
  }

  return { record, suratMasukRecorded };
};

/**
 * Mengambil riwayat pengajuan izin untuk 1 Kepala Lingkungan (sekali muat, tanpa onSnapshot).
 */
export const fetchIzinKeplingByLingkungan = async (
  nomorLingkungan: number
): Promise<IzinKeplingRecord[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) return [];

  const targetNum = Math.max(1, Math.min(24, Math.floor(Number(nomorLingkungan) || 1)));
  try {
    const q = query(
      collection(db, IZIN_KEPLING_COLLECTION),
      where('nomorLingkungan', '==', targetNum),
      limit(60)
    );
    const snap = await getDocs(q);
    const list: IzinKeplingRecord[] = [];
    snap.forEach((docSnap) => {
      const mapped = mapDocToIzinRecord(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (mapped) list.push(mapped);
    });
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return list;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.warn('[izinKeplingService] Gagal memuat riwayat izin Kepling:', err);
    }
    return [];
  }
};

/**
 * Mengambil seluruh daftar pengajuan izin Kepling untuk Lurah (sekali muat, tanpa onSnapshot).
 */
export const fetchAllIzinKepling = async (): Promise<IzinKeplingRecord[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) return [];

  try {
    const q = query(collection(db, IZIN_KEPLING_COLLECTION), limit(150));
    const snap = await getDocs(q);
    const list: IzinKeplingRecord[] = [];
    snap.forEach((docSnap) => {
      const mapped = mapDocToIzinRecord(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (mapped) list.push(mapped);
    });
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return list;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.warn('[izinKeplingService] Gagal memuat daftar izin Kepling:', err);
    }
    return [];
  }
};

/**
 * Memperbarui status persetujuan izin Kepling oleh Lurah (Disetujui / Ditolak).
 */
export const updateStatusIzinKepling = async (
  izinId: string,
  status: 'Disetujui' | 'Ditolak',
  catatanLurah: string,
  diprosesOleh: string
): Promise<void> => {
  if (!db) {
    throw new Error('Koneksi database belum siap.');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error(
      'Batas penggunaan harian sementara tercapai. Silakan coba beberapa menit lagi.'
    );
  }

  const nowIso = new Date().toISOString();
  const payload = sanitizeFirestorePayload({
    status,
    catatanLurah: String(catatanLurah || '').trim(),
    diprosesOleh: String(diprosesOleh || 'Lurah').trim(),
    diprosesPada: nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(doc(db, IZIN_KEPLING_COLLECTION, izinId), payload, { merge: true });
    invalidateApprovedIzinCache();
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      throw new Error('Batas penggunaan harian sementara tercapai. Silakan coba lagi nanti.');
    }
    throw err;
  }
};
