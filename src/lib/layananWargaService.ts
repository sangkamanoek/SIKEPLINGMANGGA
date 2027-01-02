/**
 * layananWargaService.ts
 * Layanan manajemen data Permohonan Surat Keterangan Online, Pengaduan Warga,
 * dan Master Jenis Surat Kelurahan Mangga 100% berbasis Cloud Firestore.
 */

import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from './firebase';
import { PermohonanSurat, AduanWarga, MasterJenisSurat, RiwayatStatusAduan, StatusAduanWarga } from '../types';
import { parseLingkunganNumber, toRomanLingkungan } from './civicFormatters';
import { kirimNotifTelegram } from '../utils/notifTelegram';

export interface PenandatanganPreset {
  key: 'lurah' | 'seklur';
  label: string;
  barisAtas: string;
  jabatan: string;
  nama: string;
  pangkat: string;
  nip: string;
}

export const PEJABAT_PENANDATANGAN_PRESETS: PenandatanganPreset[] = [
  {
    key: 'lurah',
    label: 'Lurah Mangga (Feriyanto Arapenta Tarigan, A.Md)',
    barisAtas: '',
    jabatan: 'Lurah Mangga,',
    nama: 'Feriyanto Arapenta Tarigan, A.Md',
    pangkat: 'Penata (III/c)',
    nip: 'NIP 19850215 201001 1 012',
  },
  {
    key: 'seklur',
    label: 'a.n. Lurah Mangga / Sekretaris Lurah (Ernita Perangin Angin, SE)',
    barisAtas: 'a.n. Lurah Mangga',
    jabatan: 'Sekretaris Lurah,',
    nama: 'Ernita Perangin Angin, SE',
    pangkat: 'Penata Tk. I (III/d)',
    nip: 'NIP 197504291994022001',
  },
];

export const DEFAULT_PEJABAT_LURAH = {
  barisAtas: '',
  nama: 'Feriyanto Arapenta Tarigan, A.Md',
  jabatan: 'Lurah Mangga,',
  pangkat: 'Penata (III/c)',
  nip: 'NIP 19850215 201001 1 012',
};

export interface ResolvedPenandatangan {
  barisAtas: string;
  jabatan: string;
  jabatanFull: string;
  nama: string;
  pangkat: string;
  nipDisplay: string;
  isAtasNama: boolean;
}

export function formatNipDisplay(rawNip?: string): string {
  const clean = (rawNip || '').trim();
  if (!clean) return DEFAULT_PEJABAT_LURAH.nip;
  if (/^NIP\.?\s*/i.test(clean)) {
    return `NIP ${clean.replace(/^NIP\.?\s*/i, '').trim()}`;
  }
  return `NIP ${clean}`;
}

export function resolvePenandatangan(
  permohonan: Partial<
    Pick<
      PermohonanSurat,
      | 'penandatanganBarisAtas'
      | 'penandatanganJabatan'
      | 'penandatanganNama'
      | 'penandatanganPangkat'
      | 'penandatanganNip'
    >
  >
): ResolvedPenandatangan {
  let barisAtas = (permohonan.penandatanganBarisAtas || '').trim();
  let jabatan = (permohonan.penandatanganJabatan || '').trim();

  if (!barisAtas && jabatan.includes('\n')) {
    const parts = jabatan
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      barisAtas = parts[0];
      jabatan = parts.slice(1).join(' ');
    }
  } else if (!barisAtas && /^a\.?n\.?\s+/i.test(jabatan)) {
    const m = jabatan.match(/^(a\.?n\.?\s+Lurah\s+Mangga)[,;\s/]+(.+)$/i);
    if (m) {
      barisAtas = m[1].trim();
      jabatan = m[2].trim();
    }
  }

  if (!jabatan) {
    jabatan = DEFAULT_PEJABAT_LURAH.jabatan;
  }

  const nama = (permohonan.penandatanganNama || '').trim() || DEFAULT_PEJABAT_LURAH.nama;
  const pangkat = (permohonan.penandatanganPangkat || '').trim() || DEFAULT_PEJABAT_LURAH.pangkat;
  const nipDisplay = formatNipDisplay(permohonan.penandatanganNip || DEFAULT_PEJABAT_LURAH.nip);

  // Kompatibilitas dokumen lama apabila nama Sekretaris Lurah tersimpan tanpa baris atas
  if (!barisAtas && /ernita\s+perangin/i.test(nama) && /sekretaris\s+lurah/i.test(jabatan)) {
    barisAtas = 'a.n. Lurah Mangga';
    if (!jabatan.endsWith(',')) jabatan = 'Sekretaris Lurah,';
  }

  const jabatanFull = barisAtas ? `${barisAtas}\n${jabatan}` : jabatan;
  return {
    barisAtas,
    jabatan,
    jabatanFull,
    nama,
    pangkat,
    nipDisplay,
    isAtasNama: Boolean(barisAtas),
  };
}

export const MASTER_JENIS_SURAT_DEFAULT: MasterJenisSurat[] = [
  {
    id: 'domisili_usaha',
    nama: 'Surat Keterangan Domisili Usaha',
    prefixNomor: '400.12.2.1/',
    deskripsi: 'Surat keterangan domisili usaha untuk izin usaha, pembukaan rekening, atau administrasi niaga.',
    syaratBerkas: [
      'Foto Kartu Keluarga (KK) terbaru yang jelas dan dapat dibaca.',
      'Foto KTP Pemohon / Pemilik Usaha yang masih berlaku.',
      'Foto Surat Pengantar Asli dari Kepala Lingkungan (ditandatangani dan dicap).',
      'Foto Bukti Lunas PBB tahun berjalan.',
    ],
    ketentuanPengisian:
      'Warga wajib mengisi nama pemilik, jenis usaha, alamat lokasi usaha secara lengkap, serta tujuan permohonan surat (misalnya untuk pembukaan rekening bank, izin usaha mikro, atau administrasi legalitas).',
    isActive: true,
    isCustom: false,
  },
  {
    id: 'domisili_diri',
    nama: 'Surat Keterangan Domisili Diri',
    prefixNomor: '400.12.2.1/',
    deskripsi: 'Surat keterangan domisili tempat tinggal saat ini di wilayah Kelurahan Mangga.',
    syaratBerkas: [
      'Foto Kartu Keluarga (KK) warga pemohon.',
      'Foto KTP sesuai identitas diri.',
      'Foto Surat Pengantar Kepala Lingkungan tempat domisili saat ini.',
      'Foto Bukti Lunas PBB tempat tinggal.',
    ],
    ketentuanPengisian:
      'Digunakan untuk keperluan administrasi kependudukan, verifikasi tempat tinggal, melamar pekerjaan, atau urusan instansi yang memerlukan kepastian domisili di Kelurahan Mangga.',
    isActive: true,
    isCustom: false,
  },
  {
    id: 'penghasilan',
    nama: 'Surat Keterangan Penghasilan',
    prefixNomor: '400.9.11.3/',
    deskripsi: 'Surat keterangan penghasilan dan jumlah tanggungan keluarga untuk keperluan beasiswa, bantuan, dll.',
    syaratBerkas: [
      'Foto Kartu Keluarga (KK).',
      'Foto KTP Pemohon.',
      'Foto Surat Pengantar Kepala Lingkungan.',
      'Foto Bukti Lunas PBB tahun berjalan.',
      'Foto Surat Pernyataan Penghasilan (bermaterai / ditandatangani pemohon).',
    ],
    ketentuanPengisian:
      'Warga wajib mencantumkan nominal penghasilan per bulan (contoh: Rp 2.500.000,-), jumlah tanggungan anak/keluarga, serta tujuan permohonan surat (misal untuk keringanan biaya kuliah, beasiswa anak, atau bantuan sosial).',
    isActive: true,
    isCustom: false,
  },
];

export const DEFAULT_JENIS_SURAT_IDS = new Set(MASTER_JENIS_SURAT_DEFAULT.map((j) => j.id));

function mergeMasterJenisSurat(customItems: MasterJenisSurat[]): MasterJenisSurat[] {
  const map = new Map<string, MasterJenisSurat>();
  MASTER_JENIS_SURAT_DEFAULT.forEach((item) => map.set(item.id, item));
  customItems.forEach((item) => {
    if (item && item.id) {
      map.set(item.id, {
        ...item,
        isCustom: !DEFAULT_JENIS_SURAT_IDS.has(item.id),
        syaratBerkas: Array.isArray(item.syaratBerkas) ? item.syaratBerkas : [],
      });
    }
  });
  const defaults = MASTER_JENIS_SURAT_DEFAULT.map((d) => map.get(d.id)!);
  const customs = Array.from(map.values())
    .filter((item) => !DEFAULT_JENIS_SURAT_IDS.has(item.id))
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  return [...defaults, ...customs];
}

export function getLocalMasterJenisSurat(): MasterJenisSurat[] {
  // Returns built-in defaults only; custom entries come strictly from Firestore.
  return mergeMasterJenisSurat([]);
}

export function saveLocalMasterJenisSurat(_items: MasterJenisSurat[]): void {
  // Intentionally no-op: master jenis surat must only persist in Cloud Firestore.
}

export async function saveMasterJenisSurat(
  input: Omit<MasterJenisSurat, 'id'> & { id?: string }
): Promise<MasterJenisSurat> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted). Coba lagi beberapa saat.');
  }

  const now = new Date().toISOString();
  const slugBase = input.nama
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const id = input.id || `lainnya_${slugBase || 'surat'}_${Date.now().toString(36)}`;

  const item: MasterJenisSurat = {
    id,
    nama: input.nama.trim(),
    prefixNomor: (input.prefixNomor || '400.12.2.1/').trim(),
    deskripsi: input.deskripsi.trim(),
    syaratBerkas: input.syaratBerkas.map((s) => s.trim()).filter(Boolean),
    ketentuanPengisian: input.ketentuanPengisian?.trim() || '',
    isActive: input.isActive ?? true,
    isCustom: !DEFAULT_JENIS_SURAT_IDS.has(id),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };

  const cleanPayload = sanitizeFirestorePayload(item);

  try {
    await setDoc(doc(db, 'master_jenis_surat', id), cleanPayload, { merge: true });
    return cleanPayload as MasterJenisSurat;
  } catch (err: any) {
    console.error('[MasterJenisSurat] Gagal simpan ke Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal menyimpan jenis surat ke Firestore.'}`);
  }
}

export async function deleteMasterJenisSurat(id: string): Promise<void> {
  if (DEFAULT_JENIS_SURAT_IDS.has(id)) return;
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted).');
  }

  try {
    await deleteDoc(doc(db, 'master_jenis_surat', id));
  } catch (err: any) {
    console.error('[MasterJenisSurat] Gagal hapus di Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal menghapus jenis surat dari Firestore.'}`);
  }
}

export function subscribeMasterJenisSurat(
  onUpdate: (items: MasterJenisSurat[]) => void
): () => void {
  onUpdate(mergeMasterJenisSurat([]));

  if (!db || isFirestoreQuotaCooldownActive()) {
    return () => {};
  }

  try {
    const q = query(collection(db, 'master_jenis_surat'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const cloudCustom: MasterJenisSurat[] = [];
        snapshot.forEach((d) => {
          const data = d.data() as MasterJenisSurat;
          if (data && data.nama) {
            cloudCustom.push({ ...data, id: data.id || d.id });
          }
        });
        onUpdate(mergeMasterJenisSurat(cloudCustom));
      },
      (err) => {
        console.error('[MasterJenisSurat] onSnapshot error:', err);
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
      }
    );
    return unsubscribe;
  } catch (e) {
    console.warn('[MasterJenisSurat] Subscribe failed:', e);
    return () => {};
  }
}

export function generateSuratTicketId(): string {
  const year = new Date().getFullYear();
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `SRT-${year}-${randomNum}`;
}

export function generateAduanTicketId(): string {
  const year = new Date().getFullYear();
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return `ADU-${year}-${randomNum}`;
}

export function generateAduanTrackingPin(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let pin = '';
  for (let i = 0; i < 6; i++) {
    pin += chars[Math.floor(Math.random() * chars.length)];
  }
  return pin;
}

// ----------------------------------------------------
// DATA SOURCE: 100% CLOUD FIRESTORE (NO LOCALSTORAGE)
// ----------------------------------------------------

export function getLocalPermohonanList(): PermohonanSurat[] {
  return [];
}

export function saveLocalPermohonanList(_list: PermohonanSurat[]): void {
  // Intentionally no-op: data must only persist in Cloud Firestore.
}

export function getLocalAduanList(): AduanWarga[] {
  return [];
}

export function saveLocalAduanList(_list: AduanWarga[]): void {
  // Intentionally no-op: data must only persist in Cloud Firestore.
}

// ----------------------------------------------------
// PERMOHONAN SURAT CRUD & REALTIME
// ----------------------------------------------------

export async function submitPermohonanSurat(data: Partial<PermohonanSurat>): Promise<PermohonanSurat> {
  const id = data.id || generateSuratTicketId();
  const now = new Date().toISOString();
  const numLingkungan = data.nomorLingkungan || parseLingkunganNumber(data.lingkungan) || 1;

  const item: PermohonanSurat = {
    id,
    jenisSuratId: data.jenisSuratId || 'domisili_usaha',
    namaJenisSurat: data.namaJenisSurat || 'Surat Keterangan Domisili Usaha',
    prefixNomorSurat: data.prefixNomorSurat || '400.12.2.1/',

    namaPemohon: data.namaPemohon || '',
    nikPemohon: data.nikPemohon || '',
    jenisKelamin: data.jenisKelamin || 'Laki-laki',
    tempatLahir: data.tempatLahir || '',
    tanggalLahir: data.tanggalLahir || '',
    tempatTanggalLahir: data.tempatTanggalLahir || `${data.tempatLahir || ''}, ${data.tanggalLahir || ''}`,
    kewarganegaraan: data.kewarganegaraan || 'Indonesia',
    agama: data.agama || 'Islam',
    pekerjaan: data.pekerjaan || '',
    alamat: data.alamat || '',
    lingkungan: data.lingkungan || toRomanLingkungan(numLingkungan),
    nomorLingkungan: numLingkungan,
    nomorSuratPengantar: data.nomorSuratPengantar || '',
    tanggalSuratPengantar: data.tanggalSuratPengantar,
    noWhatsapp: data.noWhatsapp || '',

    namaPemilikPernyataan: data.namaPemilikPernyataan,
    tanggalPernyataan: data.tanggalPernyataan,
    jenisUsaha: data.jenisUsaha,
    alamatUsaha: data.alamatUsaha,
    alamatDomisili: data.alamatDomisili,
    penghasilanPerBulan: data.penghasilanPerBulan,
    jumlahTanggungan: data.jumlahTanggungan,
    keteranganTambahan: data.keteranganTambahan,
    tujuanPermohonan: data.tujuanPermohonan || '',
    customFields: data.customFields,

    fotoKK: data.fotoKK || '',
    fotoKTP: data.fotoKTP || '',
    fotoPengantar: data.fotoPengantar || '',
    fotoPBB: data.fotoPBB || '',
    fotoPernyataan: data.fotoPernyataan,
    attachmentNames: data.attachmentNames,

    status: 'Menunggu Validasi Kepling',
    createdAt: data.createdAt || now,
    updatedAt: now,
  };

  const firestorePayload = sanitizeFirestorePayload(item);

  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted). Coba lagi beberapa saat.');
  }

  try {
    const docRef = doc(db, 'permohonan_surat', id);
    await setDoc(docRef, firestorePayload, { merge: true });
    return firestorePayload as PermohonanSurat;
  } catch (err: any) {
    console.error('[PermohonanSurat] Gagal simpan ke Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal menyimpan permohonan surat ke Firestore.'}`);
  }
}

export async function updateStatusPermohonanSurat(
  id: string,
  updates: Partial<PermohonanSurat>
): Promise<PermohonanSurat | null> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted).');
  }

  const now = new Date().toISOString();
  const cleanUpdates = sanitizeFirestorePayload({ ...updates, updatedAt: now });

  try {
    const docRef = doc(db, 'permohonan_surat', id);
    await setDoc(docRef, cleanUpdates, { merge: true });
    return { id, ...cleanUpdates } as PermohonanSurat;
  } catch (err: any) {
    console.error('[PermohonanSurat] Gagal update status di Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal memperbarui status surat di Firestore.'}`);
  }
}

export function subscribePermohonanSurat(
  onUpdate: (items: PermohonanSurat[]) => void,
  filterLingkunganNomor?: number,
  maxItems: number = 40
): () => void {
  if (!db || isFirestoreQuotaCooldownActive()) {
    onUpdate([]);
    return () => {};
  }

  let activeUnsub = () => {};
  let disposed = false;

  const attachListener = (useCompositeSort: boolean) => {
    if (disposed) return;
    try {
      const q = filterLingkunganNomor
        ? useCompositeSort
          ? query(
              collection(db, 'permohonan_surat'),
              where('nomorLingkungan', '==', filterLingkunganNomor),
              orderBy('createdAt', 'desc'),
              limit(maxItems)
            )
          : query(
              collection(db, 'permohonan_surat'),
              where('nomorLingkungan', '==', filterLingkunganNomor),
              limit(maxItems)
            )
        : query(
            collection(db, 'permohonan_surat'),
            orderBy('createdAt', 'desc'),
            limit(maxItems)
          );
      activeUnsub = onSnapshot(
        q,
        (snapshot) => {
          const cloudItems: PermohonanSurat[] = [];
          snapshot.forEach((d) => {
            const data = d.data() as PermohonanSurat;
            if (data) cloudItems.push({ ...data, id: data.id || d.id });
          });

          const sorted = cloudItems.sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          );

          if (filterLingkunganNomor) {
            onUpdate(sorted.filter((p) => p.nomorLingkungan === filterLingkunganNomor));
          } else {
            onUpdate(sorted);
          }
        },
        (err) => {
          if (useCompositeSort && err?.code === 'failed-precondition') {
            attachListener(false);
            return;
          }
          console.error('[PermohonanSurat] onSnapshot error:', err);
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted(err);
          }
        }
      );
    } catch (e) {
      if (useCompositeSort) {
        attachListener(false);
      } else {
        console.warn('[PermohonanSurat] Subscribe failed:', e);
      }
    }
  };

  attachListener(true);
  return () => {
    disposed = true;
    activeUnsub();
  };
}

export async function findPermohonanByTicketOrNik(queryStr: string): Promise<PermohonanSurat | null> {
  const clean = queryStr.trim().toUpperCase();
  if (!clean) return null;

  // Cek cache lokal dulu
  const localList = getLocalPermohonanList();
  const foundLocal = localList.find(
    (p) => p.id.toUpperCase() === clean || p.nikPemohon === clean
  );
  if (foundLocal) return foundLocal;

  // Cek Firestore
  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const docRef = doc(db, 'permohonan_surat', clean);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const item = snap.data() as PermohonanSurat;
        return item;
      }

      // Query by NIK with limit to avoid downloading full collection
      const nikQuery = query(
        collection(db, 'permohonan_surat'),
        where('nikPemohon', '==', clean),
        limit(10)
      );
      const qSnap = await getDocs(nikQuery);
      for (const d of qSnap.docs) {
        const p = d.data() as PermohonanSurat;
        if (p.nikPemohon === clean || p.id.toUpperCase() === clean) {
          return p;
        }
      }
    } catch (e) {
      console.warn('[findPermohonan] Firestore lookup error:', e);
    }
  }

  return null;
}

export async function verifyPermohonanTwoFactor(
  ticketId: string,
  last4Nik: string
): Promise<PermohonanSurat | null> {
  const cleanTicket = ticketId.trim().toUpperCase();
  const cleanLast4 = last4Nik.replace(/\D/g, '');
  if (!cleanTicket || cleanLast4.length !== 4) return null;

  const matchesFactor = (p: PermohonanSurat) => {
    const digits = String(p.nikPemohon || '').replace(/\D/g, '');
    return digits.length >= 4 && digits.slice(-4) === cleanLast4;
  };

  const localList = getLocalPermohonanList();
  const foundLocal = localList.find((p) => p.id.toUpperCase() === cleanTicket);
  if (foundLocal) {
    return matchesFactor(foundLocal) ? foundLocal : null;
  }

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const docRef = doc(db, 'permohonan_surat', cleanTicket);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const item = snap.data() as PermohonanSurat;
        return matchesFactor(item) ? item : null;
      }
    } catch (e) {
      console.warn('[verifyPermohonanTwoFactor] Firestore lookup error:', e);
    }
  }

  return null;
}

// ----------------------------------------------------
// ADUAN WARGA CRUD & REALTIME
// ----------------------------------------------------

export type NormalizedAduanStatus = 'baru' | 'diterima' | 'diteruskan' | 'selesai' | 'ditolak';

export function normalizeAduanStatus(status?: string): NormalizedAduanStatus {
  const s = (status || '').trim().toLowerCase();
  if (s === 'baru') return 'baru';
  if (s === 'diterima') return 'diterima';
  if (s === 'diteruskan' || s === 'diproses') return 'diteruskan';
  if (s === 'selesai') return 'selesai';
  if (s === 'ditolak') return 'ditolak';
  return 'baru';
}

export function isAduanActive(status?: string): boolean {
  const norm = normalizeAduanStatus(status);
  return norm !== 'selesai' && norm !== 'ditolak';
}

export function getAduanStatusMeta(status?: string): {
  key: NormalizedAduanStatus;
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  const key = normalizeAduanStatus(status);
  switch (key) {
    case 'diterima':
      return {
        key,
        label: 'Sudah Diterima',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
        dotClass: 'bg-sky-500',
      };
    case 'diteruskan':
      return {
        key,
        label: 'Diteruskan ke Instansi Terkait',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500',
      };
    case 'selesai':
      return {
        key,
        label: 'Selesai',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500',
      };
    case 'ditolak':
      return {
        key,
        label: 'Ditolak',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotClass: 'bg-rose-500',
      };
    default:
      return {
        key: 'baru',
        label: 'Baru Masuk',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        dotClass: 'bg-slate-400',
      };
  }
}

export function buildCleanRiwayatEntry(entry: RiwayatStatusAduan): RiwayatStatusAduan {
  const clean: RiwayatStatusAduan = {
    status: entry.status,
    label: entry.label || getAduanStatusMeta(entry.status).label,
    waktu: entry.waktu || new Date().toISOString(),
  };
  if (entry.petugas && entry.petugas.trim()) clean.petugas = entry.petugas.trim();
  if (entry.role && entry.role.trim()) clean.role = entry.role.trim();
  if (entry.instansiTujuan && entry.instansiTujuan.trim()) {
    clean.instansiTujuan = entry.instansiTujuan.trim();
  }
  if (entry.catatan && entry.catatan.trim()) clean.catatan = entry.catatan.trim();
  return clean;
}

export async function submitAduanWarga(data: Partial<AduanWarga>): Promise<AduanWarga> {
  const id = data.id || generateAduanTicketId();
  const now = new Date().toISOString();
  const numLingkungan = data.nomorLingkungan || parseLingkunganNumber(data.lingkungan) || 1;
  const isAnonim = Boolean(data.isAnonim);
  const trackingPin = data.trackingPin || generateAduanTrackingPin();
  const createdAt = data.createdAt || now;

  const item: AduanWarga = {
    id,
    namaPelapor: isAnonim ? 'Pelapor Anonim' : data.namaPelapor || '',
    noWhatsapp: isAnonim ? '' : data.noWhatsapp || '',
    kategori: data.kategori || 'Kebersihan / Sampah',
    lingkungan: data.lingkungan || toRomanLingkungan(numLingkungan),
    nomorLingkungan: numLingkungan,
    alamatLokasi: data.alamatLokasi || '',
    patokanLokasi: data.patokanLokasi || '',
    waktuKejadian: data.waktuKejadian || '',
    koordinatGps: data.koordinatGps || null,
    deskripsi: data.deskripsi || '',
    fotoAwal: data.fotoAwal || '',
    isAnonim,
    trackingPin,
    status: 'baru',
    riwayatStatus: [
      buildCleanRiwayatEntry({
        status: 'baru',
        label: 'Aduan Masuk',
        waktu: createdAt,
      }),
    ],
    createdAt,
    updatedAt: now,
  };

  const firestorePayload = sanitizeFirestorePayload(item);

  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted). Coba lagi beberapa saat.');
  }

  try {
    const docRef = doc(db, 'aduan_warga', id);
    await setDoc(docRef, firestorePayload, { merge: true });
    kirimNotifTelegram({
      judul: '📣 Pengaduan Warga Baru',
      pengirim: item.namaPelapor || 'Warga',
      lingkungan: item.lingkungan || '',
      kategori: String(item.kategori || ''),
      ringkasan: item.deskripsi || '',
    });
    return firestorePayload as AduanWarga;
  } catch (err: any) {
    console.error('[AduanWarga] Gagal simpan ke Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal menyimpan pengaduan warga ke Firestore.'}`);
  }
}

export interface AduanHistoryContext {
  existingRiwayat?: RiwayatStatusAduan[];
  petugas?: string;
  role?: string;
  instansiTujuan?: string;
  catatan?: string;
  label?: string;
}

export async function updateStatusAduanWarga(
  id: string,
  updates: Partial<AduanWarga>,
  historyContext?: AduanHistoryContext
): Promise<AduanWarga | null> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted).');
  }

  const now = new Date().toISOString();
  const payload: Partial<AduanWarga> = { ...updates, updatedAt: now };

  if (updates.status) {
    const existingList = Array.isArray(updates.riwayatStatus)
      ? updates.riwayatStatus
      : Array.isArray(historyContext?.existingRiwayat)
        ? historyContext.existingRiwayat
        : [];
    const cleanedExisting = existingList.map((entry) => buildCleanRiwayatEntry(entry));
    const newEntry = buildCleanRiwayatEntry({
      status: updates.status,
      label: historyContext?.label || getAduanStatusMeta(updates.status).label,
      waktu: now,
      petugas: historyContext?.petugas || updates.ditindaklanjutiOleh,
      role: historyContext?.role || updates.ditindaklanjutiRole,
      instansiTujuan: historyContext?.instansiTujuan || updates.instansiTujuan,
      catatan: historyContext?.catatan || updates.catatanPetugas,
    });
    payload.riwayatStatus = [...cleanedExisting, newEntry];
  }

  const cleanUpdates = sanitizeFirestorePayload(payload);

  try {
    const docRef = doc(db, 'aduan_warga', id);
    await setDoc(docRef, cleanUpdates, { merge: true });
    return { id, ...cleanUpdates } as AduanWarga;
  } catch (err: any) {
    console.error('[AduanWarga] Gagal update status di Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal memperbarui status pengaduan di Firestore.'}`);
  }
}

export async function deleteAduanWarga(id: string): Promise<void> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted).');
  }

  try {
    const docRef = doc(db, 'aduan_warga', id);
    await deleteDoc(docRef);
  } catch (err: any) {
    console.error('[AduanWarga] Gagal menghapus aduan di Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal menghapus pengaduan dari Firestore.'}`);
  }
}

export const KATEGORI_ADUAN_PIMPINAN = 'Layanan Aparatur Kelurahan';

export const KATEGORI_ADUAN_ORDERED = [
  'Kebersihan / Sampah',
  'Drainase / Banjir',
  'Infrastruktur / Jalan / Lampu',
  'Keamanan / Kamtibmas',
  'Layanan Aparatur Kelurahan',
  'Sosial / Lainnya',
] as const;

/**
 * Cek apakah aduan termasuk kategori tertutup khusus pimpinan
 * ("Layanan Aparatur Kelurahan").
 */
export function isAduanKhususPimpinan(
  aduanOrKategori?: Partial<AduanWarga> | string | null
): boolean {
  const rawKategori =
    typeof aduanOrKategori === 'string'
      ? aduanOrKategori
      : aduanOrKategori?.kategori;
  if (!rawKategori) return false;
  const normalized = String(rawKategori).trim().toLowerCase().replace(/\s+/g, ' ');
  return (
    normalized === 'layanan aparatur kelurahan' ||
    normalized.includes('layanan aparatur kelurahan')
  );
}

/**
 * Peran pimpinan yang berhak melihat aduan kategori "Layanan Aparatur Kelurahan":
 * Lurah (super_admin) dan Sekretaris Kelurahan (sekretaris).
 */
export function canRoleViewAduanPimpinan(role?: string | null): boolean {
  return role === 'super_admin' || role === 'sekretaris';
}

/**
 * Normalisasi format lingkungan (angka, string angka, angka Romawi, atau "Lingkungan XIV")
 * menjadi angka integer 1..24 agar pencocokan wilayah Kepling tidak pernah terlewat.
 */
export function normalizeLingkunganNumber(raw?: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 && raw <= 24 ? raw : null;
  }
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;

  const direct = parseLingkunganNumber(str);
  if (direct >= 1 && direct <= 24) return direct;

  const stripped = str
    .replace(/^(?:lingkungan|lingk\.?|lk\.?|kepling)\s*(?:no\.?\s*)?[_-]?/i, '')
    .trim()
    .toUpperCase();

  const afterStrip = parseLingkunganNumber(stripped);
  if (afterStrip >= 1 && afterStrip <= 24) return afterStrip;

  const prefixedMatch = str.match(
    /(?:lingkungan|lingk\.?|lk\.?|kepling)\s*(?:no\.?\s*)?[_-]?\s*([A-Za-z0-9]+)/i
  );
  if (prefixedMatch?.[1]) {
    const fromPrefix = parseLingkunganNumber(prefixedMatch[1]);
    if (fromPrefix >= 1 && fromPrefix <= 24) return fromPrefix;
  }

  const tokens = stripped.split(/[^A-Z0-9]+/).filter(Boolean);
  if (tokens.length === 1) {
    const parsed = parseLingkunganNumber(tokens[0]);
    if (parsed >= 1 && parsed <= 24) return parsed;
  }

  return null;
}

export function getAduanLingkunganNumber(
  aduan?: Partial<AduanWarga> | null
): number | null {
  if (!aduan) return null;
  return (
    normalizeLingkunganNumber(aduan.nomorLingkungan) ??
    normalizeLingkunganNumber(aduan.lingkungan)
  );
}

export interface AduanViewerAccount {
  id?: string | null;
  role?: string | null;
  nomorLingkungan?: number | string | null;
  lingkungan?: string | null;
}

export function getAccountLingkunganNumber(
  account?: AduanViewerAccount | null
): number | null {
  if (!account) return null;
  return (
    normalizeLingkunganNumber(account.nomorLingkungan) ??
    normalizeLingkunganNumber(account.lingkungan) ??
    normalizeLingkunganNumber(account.id)
  );
}

/**
 * Aturan visibilitas pengaduan berdasarkan peran:
 * 1. "Layanan Aparatur Kelurahan": HANYA tampil untuk Lurah (super_admin) & Sekretaris Kelurahan.
 *    Disembunyikan 100% dari Kepala Lingkungan dan peran non-pimpinan lainnya.
 * 2. 5 kategori lainnya: WAJIB tampil untuk Kepling sesuai wilayah lingkungannya
 *    (normalisasi angka & Romawi), serta tampil untuk Lurah, Sekretaris Kelurahan, & Kasi terkait.
 */
export function canAccountViewAduan(
  aduan: Partial<AduanWarga> | null | undefined,
  account?: AduanViewerAccount | null
): boolean {
  if (!aduan || !account?.role) return false;
  const role = account.role;

  if (isAduanKhususPimpinan(aduan)) {
    return canRoleViewAduanPimpinan(role);
  }

  if (role === 'kepling') {
    const accountLing = getAccountLingkunganNumber(account);
    const aduanLing = getAduanLingkunganNumber(aduan);
    return accountLing !== null && aduanLing !== null && accountLing === aduanLing;
  }

  return true;
}

export function filterAduanForAccount(
  items: AduanWarga[],
  account?: AduanViewerAccount | null
): AduanWarga[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => canAccountViewAduan(item, account));
}

export function subscribeAduanWarga(
  onUpdate: (items: AduanWarga[]) => void,
  filterLingkunganNomor?: number | string,
  maxItems: number = 40,
  viewerRole?: string
): () => void {
  if (!db || isFirestoreQuotaCooldownActive()) {
    onUpdate([]);
    return () => {};
  }

  const normalizedFilterLing = normalizeLingkunganNumber(filterLingkunganNomor);
  const fetchLimit = normalizedFilterLing ? Math.max(maxItems, 100) : maxItems;

  let activeUnsub = () => {};
  let disposed = false;

  const attachListener = (useSort: boolean) => {
    if (disposed) return;
    try {
      const q = useSort
        ? query(
            collection(db, 'aduan_warga'),
            orderBy('createdAt', 'desc'),
            limit(fetchLimit)
          )
        : query(collection(db, 'aduan_warga'), limit(fetchLimit));
      activeUnsub = onSnapshot(
        q,
        (snapshot) => {
          const cloudItems: AduanWarga[] = [];
          snapshot.forEach((d) => {
            const data = d.data() as AduanWarga;
            if (data) cloudItems.push({ ...data, id: data.id || d.id });
          });

          const sorted = cloudItems.sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          );

          if (viewerRole) {
            onUpdate(
              filterAduanForAccount(sorted, {
                role: viewerRole,
                nomorLingkungan: normalizedFilterLing ?? undefined,
              })
            );
          } else if (normalizedFilterLing !== null) {
            onUpdate(
              sorted.filter(
                (a) =>
                  !isAduanKhususPimpinan(a) &&
                  getAduanLingkunganNumber(a) === normalizedFilterLing
              )
            );
          } else {
            onUpdate(sorted);
          }
        },
        (err) => {
          if (useSort && err?.code === 'failed-precondition') {
            attachListener(false);
            return;
          }
          console.error('[AduanWarga] onSnapshot error:', err);
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted(err);
          }
        }
      );
    } catch (e) {
      if (useSort) {
        attachListener(false);
      } else {
        console.warn('[AduanWarga] Subscribe failed:', e);
      }
    }
  };

  attachListener(true);
  return () => {
    disposed = true;
    activeUnsub();
  };
}

export async function findAduanByTicket(queryStr: string): Promise<AduanWarga | null> {
  const clean = queryStr.trim().toUpperCase();
  if (!clean) return null;

  const localList = getLocalAduanList();
  const foundLocal = localList.find((a) => a.id.toUpperCase() === clean);
  if (foundLocal) return foundLocal;

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const docRef = doc(db, 'aduan_warga', clean);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return snap.data() as AduanWarga;
      }
    } catch (e) {
      console.warn('[findAduanByTicket] Firestore error:', e);
    }
  }

  return null;
}

export async function verifyAduanTwoFactor(
  ticketId: string,
  pinOrLast4Wa: string
): Promise<AduanWarga | null> {
  const cleanTicket = ticketId.trim().toUpperCase();
  const cleanFactor = pinOrLast4Wa.trim().toUpperCase();
  const digitsFactor = pinOrLast4Wa.replace(/\D/g, '');
  if (!cleanTicket || !cleanFactor) return null;

  const matchesFactor = (a: AduanWarga) => {
    if (a.trackingPin && a.trackingPin.toUpperCase() === cleanFactor) {
      return true;
    }
    if (!a.isAnonim && a.noWhatsapp && digitsFactor.length === 4) {
      const waDigits = a.noWhatsapp.replace(/\D/g, '');
      return waDigits.length >= 4 && waDigits.slice(-4) === digitsFactor;
    }
    return false;
  };

  const localList = getLocalAduanList();
  const foundLocal = localList.find((a) => a.id.toUpperCase() === cleanTicket);
  if (foundLocal) {
    return matchesFactor(foundLocal) ? foundLocal : null;
  }

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const docRef = doc(db, 'aduan_warga', cleanTicket);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const item = snap.data() as AduanWarga;
        return matchesFactor(item) ? item : null;
      }
    } catch (e) {
      console.warn('[verifyAduanTwoFactor] Firestore error:', e);
    }
  }

  return null;
}

export interface PublicTransparencyStats {
  suratSelesaiBulanIni: number;
  aduanDitindaklanjuti: number;
  usulanMusrenbang: number;
}

export async function fetchPublicTransparencyStats(): Promise<PublicTransparencyStats> {
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const isSameMonth = (iso?: string) => {
    if (!iso) return false;
    const d = new Date(iso);
    return !Number.isNaN(d.getTime()) && d.getMonth() === currentMonth && d.getFullYear() === currentYear;
  };

  const suratMap = new Map<string, PermohonanSurat>();
  const aduanMap = new Map<string, AduanWarga>();
  let usulanCount = 0;

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const [suratSnap, aduanSnap, mrbSnap] = await Promise.all([
        getDocs(query(collection(db, 'permohonan_surat'), limit(80))),
        getDocs(query(collection(db, 'aduan_warga'), limit(80))),
        getDocs(query(collection(db, 'usulan_musrenbang_2027'), limit(100))),
      ]);
      suratSnap.forEach((d) => {
        const s = d.data() as PermohonanSurat;
        if (s?.id) suratMap.set(s.id, s);
      });
      aduanSnap.forEach((d) => {
        const a = d.data() as AduanWarga;
        if (a?.id) aduanMap.set(a.id, a);
      });
      if (mrbSnap.size > usulanCount) {
        usulanCount = mrbSnap.size;
      }
    } catch (err: any) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      }
    }
  }

  const suratSelesaiBulanIni = Array.from(suratMap.values()).filter(
    (s) => s.status === 'Disetujui & Diterbitkan' && isSameMonth(s.disetujuiAt || s.updatedAt || s.createdAt)
  ).length;

  const aduanDitindaklanjuti = Array.from(aduanMap.values()).filter((a) => {
    const st = normalizeAduanStatus(a.status);
    return st === 'diterima' || st === 'diteruskan' || st === 'selesai';
  }).length;

  return {
    suratSelesaiBulanIni,
    aduanDitindaklanjuti,
    usulanMusrenbang: usulanCount,
  };
}

// ----------------------------------------------------
// GOOGLE APPS SCRIPT WEBHOOK CALLER
// ----------------------------------------------------

export function buildGoogleDocsPayload(permohonan: PermohonanSurat): Record<string, string> {
  const tanggalLahirIndo = permohonan.tanggalLahir
    ? new Date(permohonan.tanggalLahir).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';

  const tanggalSuratIndo = permohonan.tanggalSurat
    ? new Date(permohonan.tanggalSurat).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

  const tanggalPernyataanIndo = permohonan.tanggalPernyataan
    ? new Date(permohonan.tanggalPernyataan).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';

  const lingkunganAngka = String(
    permohonan.nomorLingkungan ||
      (permohonan.lingkungan || '').replace(/^Lingkungan\s*/i, '') ||
      '-'
  );

  const tanggalPengantarIndo = permohonan.tanggalSuratPengantar
    ? new Date(permohonan.tanggalSuratPengantar).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';

  return {
    '<<NAMA PEMOHON>>': permohonan.namaPemohon,
    '<<Nama Pemohon>>': permohonan.namaPemohon,
    '<<NAMA KAPITAL>>': permohonan.namaPemohon.toUpperCase(),
    '<<NIK PEMOHON>>': permohonan.nikPemohon,
    '<<NIK>>': permohonan.nikPemohon,
    '<<TEMPAT TANGGAL LAHIR>>': `${permohonan.tempatLahir}, ${tanggalLahirIndo}`,
    '<<TEMPAT / TANGGAL LAHIR>>': `${permohonan.tempatLahir}, ${tanggalLahirIndo}`,
    '<<TEMPAT LAHIR>>': permohonan.tempatLahir,
    '<<TANGGAL LAHIR>>': tanggalLahirIndo,
    '<<JENIS KELAMIN>>': permohonan.jenisKelamin,
    '<<KEWARGANEGARAAN>>': permohonan.kewarganegaraan || 'Indonesia',
    '<<AGAMA>>': permohonan.agama,
    '<<PEKERJAAN>>': permohonan.pekerjaan,
    '<<ALAMAT LENGKAP>>': permohonan.alamat,
    '<<ALAMAT KTP>>': permohonan.alamat,
    '<<ALAMAT>>': permohonan.alamat,
    '<<LINGKUNGAN>>': permohonan.lingkungan,
    '<<LINGKUNGAN DOMISILI TEMPAT TINGGAL>>': lingkunganAngka,
    '<<NOMOR PENGANTAR>>': permohonan.nomorSuratPengantar,
    '<<NOMOR SURAT PENGANTAR>>': permohonan.nomorSuratPengantar,
    '<<TANGGAL SURAT PENGANTAR>>': tanggalPengantarIndo,
    '<<TANGGAL PENGANTAR>>': tanggalPengantarIndo,
    '<<NO WHATSAPP>>': permohonan.noWhatsapp,
    '<<NO HP>>': permohonan.noWhatsapp,

    // Variabel Khusus Domisili Usaha
    '<<NAMA PEMILIK PERNYATAAN>>': permohonan.namaPemilikPernyataan || permohonan.namaPemohon,
    '<<TANGGAL PERNYATAAN>>': tanggalPernyataanIndo,
    '<<Tanggal Surat Pernyataan>>': tanggalPernyataanIndo,
    '<<JENIS USAHA>>': permohonan.jenisUsaha || '-',
    '<<ALAMAT USAHA>>': permohonan.alamatUsaha || '-',

    // Variabel Khusus Domisili Diri
    '<<ALAMAT DOMISILI>>': permohonan.alamatDomisili || permohonan.alamat,

    // Variabel Khusus Penghasilan
    '<<Penghasilan>>': permohonan.penghasilanPerBulan || '-',
    '<<PENGHASILAN>>': permohonan.penghasilanPerBulan || '-',
    '<<JUMLAH TANGGUNGAN>>': String(permohonan.jumlahTanggungan ?? '-'),

    // Variabel Umum
    '<<KETERANGAN TAMBAHAN>>': permohonan.keteranganTambahan || '-',
    '<<TUJUAN PERMOHONAN>>': permohonan.tujuanPermohonan || '-',
    '<<NOMOR SURAT>>': permohonan.nomorSuratResmi || `${permohonan.prefixNomorSurat}......`,
    '<<TANGGAL SURAT>>': tanggalSuratIndo,
    '<<NAMA LURAH>>': resolvePenandatangan(permohonan).nama,
    '<<JABATAN LURAH>>': resolvePenandatangan(permohonan).jabatanFull,
    '<<PANGKAT LURAH>>': resolvePenandatangan(permohonan).pangkat,
    '<<NIP LURAH>>': resolvePenandatangan(permohonan).nipDisplay,
    '<<NOMOR TIKET>>': permohonan.id,
  };
}
