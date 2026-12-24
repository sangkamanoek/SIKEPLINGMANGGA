import JSZip from 'jszip';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  DriveTemplateCitizenField,
  DriveTemplateMapping,
  MasterJenisSurat,
  PermohonanSurat,
} from '../types';
import {
  db,
  isFirestoreQuotaCooldownActive,
  markFirestoreQuotaExhausted,
} from './firebase';
import {
  DOCX_MIME,
  DriveAuthError,
  DriveFileEntry,
  GOOGLE_DOC_MIME,
  PDF_MIME,
  SURAT_PRINT_DRIVE_FOLDER_ID,
  copyDriveFileToFolder,
  deleteDriveFileSilent,
  downloadDriveFileArrayBuffer,
  exportGoogleDocBlob,
  uploadBlobToDriveFolder,
  uploadTempPublicImageForDocs,
} from './driveService';
import { buildGoogleDocsPayload, resolvePenandatangan } from './layananWargaService';

const STORAGE_KEY_TEMPLATE_MAPPINGS = 'sikepling_drive_template_mappings_v1';
const COLLECTION_TEMPLATE_MAPPINGS = 'drive_template_mappings';

export type PhotoSlotField =
  | 'fotoKK'
  | 'fotoKTP'
  | 'fotoPengantar'
  | 'fotoPBB'
  | 'fotoPernyataan';

export interface PermohonanFieldOption {
  id: string;
  label: string;
  extract: (p: PermohonanSurat) => string;
}

export const PHOTO_SLOT_OPTIONS: Array<{
  field: PhotoSlotField;
  label: string;
  shortLabel: string;
  widthPt: number;
  widthPx: number;
  heightPx: number;
}> = [
  {
    field: 'fotoKK',
    label: 'Foto Kartu Keluarga (KK)',
    shortLabel: 'Kartu Keluarga',
    widthPt: 195,
    widthPx: 250,
    heightPx: 175,
  },
  {
    field: 'fotoKTP',
    label: 'Foto KTP Pemohon',
    shortLabel: 'Kartu Tanda Penduduk',
    widthPt: 195,
    widthPx: 250,
    heightPx: 175,
  },
  {
    field: 'fotoPengantar',
    label: 'Foto Surat Pengantar Kepling',
    shortLabel: 'Surat Pengantar Kepling',
    widthPt: 340,
    widthPx: 420,
    heightPx: 250,
  },
  {
    field: 'fotoPBB',
    label: 'Foto Bukti Lunas PBB',
    shortLabel: 'Bukti Lunas PBB',
    widthPt: 340,
    widthPx: 420,
    heightPx: 250,
  },
  {
    field: 'fotoPernyataan',
    label: 'Foto Surat Pernyataan / Berkas 5',
    shortLabel: 'Surat Pernyataan',
    widthPt: 340,
    widthPx: 420,
    heightPx: 250,
  },
];

function formatTanggalIndo(raw?: string, fallbackToday = false): string {
  if (!raw) {
    if (!fallbackToday) return '.....................';
    return new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return String(raw);
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export const PERMOHONAN_FIELD_OPTIONS: PermohonanFieldOption[] = [
  { id: 'namaPemohon', label: 'Nama Pemohon', extract: (p) => p.namaPemohon || '' },
  {
    id: 'namaKapital',
    label: 'Nama Pemohon (HURUF KAPITAL)',
    extract: (p) => (p.namaPemohon || '').toUpperCase(),
  },
  { id: 'nikPemohon', label: 'NIK Pemohon (16 Digit)', extract: (p) => p.nikPemohon || '' },
  { id: 'jenisKelamin', label: 'Jenis Kelamin', extract: (p) => p.jenisKelamin || '' },
  {
    id: 'ttl',
    label: 'Tempat / Tanggal Lahir',
    extract: (p) => `${p.tempatLahir || ''}, ${formatTanggalIndo(p.tanggalLahir, false)}`,
  },
  { id: 'tempatLahir', label: 'Tempat Lahir', extract: (p) => p.tempatLahir || '' },
  {
    id: 'tanggalLahir',
    label: 'Tanggal Lahir',
    extract: (p) => formatTanggalIndo(p.tanggalLahir, false),
  },
  {
    id: 'kewarganegaraan',
    label: 'Kewarganegaraan',
    extract: (p) => p.kewarganegaraan || 'Indonesia',
  },
  { id: 'agama', label: 'Agama', extract: (p) => p.agama || '' },
  { id: 'pekerjaan', label: 'Pekerjaan', extract: (p) => p.pekerjaan || '' },
  { id: 'alamat', label: 'Alamat Lengkap KTP', extract: (p) => p.alamat || '' },
  {
    id: 'alamatDomisili',
    label: 'Alamat Domisili Sekarang',
    extract: (p) => p.alamatDomisili || p.alamat || '',
  },
  {
    id: 'lingkunganAngka',
    label: 'Nomor Lingkungan (Angka)',
    extract: (p) =>
      String(p.nomorLingkungan || (p.lingkungan || '').replace(/^Lingkungan\s*/i, '') || '-'),
  },
  {
    id: 'lingkungan',
    label: 'Nama Lingkungan (cth: Lingkungan 1)',
    extract: (p) => p.lingkungan || '',
  },
  {
    id: 'nomorSuratPengantar',
    label: 'Nomor Surat Pengantar Kepling',
    extract: (p) => p.nomorSuratPengantar || '-',
  },
  {
    id: 'tanggalSuratPengantar',
    label: 'Tanggal Surat Pengantar Kepling',
    extract: (p) => formatTanggalIndo(p.tanggalSuratPengantar, false),
  },
  {
    id: 'nomorSuratResmi',
    label: 'Nomor Surat Resmi Kelurahan',
    extract: (p) => p.nomorSuratResmi || `${p.prefixNomorSurat || ''}        `,
  },
  {
    id: 'tanggalSurat',
    label: 'Tanggal Surat Diterbitkan',
    extract: (p) => formatTanggalIndo(p.tanggalSurat, true),
  },
  {
    id: 'tanggalPernyataan',
    label: 'Tanggal Surat Pernyataan',
    extract: (p) => formatTanggalIndo(p.tanggalPernyataan, false),
  },
  {
    id: 'penghasilanPerBulan',
    label: 'Penghasilan Per Bulan',
    extract: (p) => p.penghasilanPerBulan || '-',
  },
  {
    id: 'jumlahTanggungan',
    label: 'Jumlah Tanggungan Anak',
    extract: (p) => String(p.jumlahTanggungan ?? '-'),
  },
  { id: 'jenisUsaha', label: 'Nama / Jenis Usaha', extract: (p) => p.jenisUsaha || '-' },
  { id: 'alamatUsaha', label: 'Alamat Lokasi Usaha', extract: (p) => p.alamatUsaha || '-' },
  {
    id: 'namaPemilikPernyataan',
    label: 'Nama Pemilik / Pembuat Pernyataan',
    extract: (p) => p.namaPemilikPernyataan || p.namaPemohon || '',
  },
  {
    id: 'tujuanPermohonan',
    label: 'Tujuan / Keperluan Permohonan',
    extract: (p) => p.tujuanPermohonan || '-',
  },
  {
    id: 'keteranganTambahan',
    label: 'Keterangan Tambahan',
    extract: (p) => p.keteranganTambahan || '-',
  },
  { id: 'noWhatsapp', label: 'No. WhatsApp Pemohon', extract: (p) => p.noWhatsapp || '-' },
  {
    id: 'penandatanganNama',
    label: 'Nama Lurah / Penandatangan',
    extract: (p) => resolvePenandatangan(p).nama,
  },
  {
    id: 'penandatanganJabatan',
    label: 'Jabatan Penandatangan',
    extract: (p) => resolvePenandatangan(p).jabatanFull,
  },
  {
    id: 'penandatanganPangkat',
    label: 'Pangkat / Golongan Penandatangan',
    extract: (p) => resolvePenandatangan(p).pangkat,
  },
  {
    id: 'penandatanganNip',
    label: 'NIP Penandatangan',
    extract: (p) => resolvePenandatangan(p).nipDisplay,
  },
  { id: 'id', label: 'Nomor Tiket Permohonan', extract: (p) => p.id || '' },
];

// Kamus kanonik sinonim variabel (dibandingkan setelah menghapus kurung & tanda baca)
const CANONICAL_TEXT_FIELD_MAP: Record<string, string> = {
  NAMA: 'namaPemohon',
  'NAMA LENGKAP': 'namaPemohon',
  'NAMA PEMOHON': 'namaPemohon',
  'NAMA WARGA': 'namaPemohon',
  'NAMA KAPITAL': 'namaKapital',
  'NAMA LENGKAP KAPITAL': 'namaKapital',
  'NAMA PEMOHON KAPITAL': 'namaKapital',
  NIK: 'nikPemohon',
  'NO NIK': 'nikPemohon',
  'NOMOR NIK': 'nikPemohon',
  'NIK PEMOHON': 'nikPemohon',
  'NOMOR INDUK KEPENDUDUKAN': 'nikPemohon',
  'JENIS KELAMIN': 'jenisKelamin',
  KELAMIN: 'jenisKelamin',
  JK: 'jenisKelamin',
  'TEMPAT TANGGAL LAHIR': 'ttl',
  'TEMPAT TGL LAHIR': 'ttl',
  TTL: 'ttl',
  'TEMPAT LAHIR': 'tempatLahir',
  'TANGGAL LAHIR': 'tanggalLahir',
  'TGL LAHIR': 'tanggalLahir',
  KEWARGANEGARAAN: 'kewarganegaraan',
  'WARGA NEGARA': 'kewarganegaraan',
  BANGSA: 'kewarganegaraan',
  AGAMA: 'agama',
  PEKERJAAN: 'pekerjaan',
  ALAMAT: 'alamat',
  'ALAMAT KTP': 'alamat',
  'ALAMAT LENGKAP': 'alamat',
  'ALAMAT TEMPAT TINGGAL': 'alamat',
  'ALAMAT DOMISILI': 'alamatDomisili',
  DOMISILI: 'alamatDomisili',
  'ALAMAT SEKARANG': 'alamatDomisili',
  'ALAMAT DOMISILI SEKARANG': 'alamatDomisili',
  LINGKUNGAN: 'lingkunganAngka',
  'NO LINGKUNGAN': 'lingkunganAngka',
  'NOMOR LINGKUNGAN': 'lingkunganAngka',
  'LINGKUNGAN ANGKA': 'lingkunganAngka',
  'LINGKUNGAN DOMISILI': 'lingkunganAngka',
  'LINGKUNGAN DOMISILI TEMPAT TINGGAL': 'lingkunganAngka',
  'NAMA LINGKUNGAN': 'lingkungan',
  'NOMOR PENGANTAR': 'nomorSuratPengantar',
  'NO PENGANTAR': 'nomorSuratPengantar',
  'NOMOR SURAT PENGANTAR': 'nomorSuratPengantar',
  'NO SURAT PENGANTAR': 'nomorSuratPengantar',
  PENGANTAR: 'nomorSuratPengantar',
  'TANGGAL PENGANTAR': 'tanggalSuratPengantar',
  'TGL PENGANTAR': 'tanggalSuratPengantar',
  'TANGGAL SURAT PENGANTAR': 'tanggalSuratPengantar',
  'TGL SURAT PENGANTAR': 'tanggalSuratPengantar',
  'NO WHATSAPP': 'noWhatsapp',
  'NO WA': 'noWhatsapp',
  'NO HP': 'noWhatsapp',
  TELEPON: 'noWhatsapp',
  'NAMA PEMILIK PERNYATAAN': 'namaPemilikPernyataan',
  'NAMA PEMILIK USAHA': 'namaPemilikPernyataan',
  'PEMILIK USAHA': 'namaPemilikPernyataan',
  'PEMBUAT PERNYATAAN': 'namaPemilikPernyataan',
  'TANGGAL PERNYATAAN': 'tanggalPernyataan',
  'TGL PERNYATAAN': 'tanggalPernyataan',
  'TANGGAL SURAT PERNYATAAN': 'tanggalPernyataan',
  'TGL SURAT PERNYATAAN': 'tanggalPernyataan',
  'JENIS USAHA': 'jenisUsaha',
  'NAMA USAHA': 'jenisUsaha',
  USAHA: 'jenisUsaha',
  'BIDANG USAHA': 'jenisUsaha',
  'ALAMAT USAHA': 'alamatUsaha',
  'LOKASI USAHA': 'alamatUsaha',
  'TEMPAT USAHA': 'alamatUsaha',
  PENGHASILAN: 'penghasilanPerBulan',
  'PENGHASILAN PER BULAN': 'penghasilanPerBulan',
  'PENGHASILAN PERBULAN': 'penghasilanPerBulan',
  'JUMLAH PENGHASILAN': 'penghasilanPerBulan',
  PENDAPATAN: 'penghasilanPerBulan',
  GAJI: 'penghasilanPerBulan',
  'JUMLAH TANGGUNGAN': 'jumlahTanggungan',
  TANGGUNGAN: 'jumlahTanggungan',
  'TANGGUNGAN ANAK': 'jumlahTanggungan',
  'JUMLAH ANAK': 'jumlahTanggungan',
  'TUJUAN PERMOHONAN': 'tujuanPermohonan',
  TUJUAN: 'tujuanPermohonan',
  KEPERLUAN: 'tujuanPermohonan',
  'UNTUK KEPERLUAN': 'tujuanPermohonan',
  'KETERANGAN TAMBAHAN': 'keteranganTambahan',
  KETERANGAN: 'keteranganTambahan',
  'NOMOR SURAT': 'nomorSuratResmi',
  'NO SURAT': 'nomorSuratResmi',
  NOMOR: 'nomorSuratResmi',
  'TANGGAL SURAT': 'tanggalSurat',
  'TGL SURAT': 'tanggalSurat',
  TANGGAL: 'tanggalSurat',
  'NAMA LURAH': 'penandatanganNama',
  LURAH: 'penandatanganNama',
  'NAMA PEJABAT': 'penandatanganNama',
  PENANDATANGAN: 'penandatanganNama',
  'JABATAN LURAH': 'penandatanganJabatan',
  JABATAN: 'penandatanganJabatan',
  'PANGKAT LURAH': 'penandatanganPangkat',
  PANGKAT: 'penandatanganPangkat',
  GOLONGAN: 'penandatanganPangkat',
  'NIP LURAH': 'penandatanganNip',
  NIP: 'penandatanganNip',
  'NOMOR TIKET': 'id',
  'NO TIKET': 'id',
  TIKET: 'id',
};

const CANONICAL_PHOTO_SLOT_MAP: Record<string, PhotoSlotField> = {
  'FOTO KK': 'fotoKK',
  KK: 'fotoKK',
  'KARTU KELUARGA': 'fotoKK',
  'FOTO KARTU KELUARGA': 'fotoKK',
  'LAMPIRAN KK': 'fotoKK',
  'LAMPIRAN KARTU KELUARGA': 'fotoKK',
  'FOTO KTP': 'fotoKTP',
  KTP: 'fotoKTP',
  'KARTU TANDA PENDUDUK': 'fotoKTP',
  'FOTO E KTP': 'fotoKTP',
  'FOTO KTP PEMOHON': 'fotoKTP',
  'LAMPIRAN KTP': 'fotoKTP',
  'FOTO PENGANTAR': 'fotoPengantar',
  'SURAT PENGANTAR': 'fotoPengantar',
  'FOTO SURAT PENGANTAR': 'fotoPengantar',
  'PENGANTAR KEPLING': 'fotoPengantar',
  'FOTO PENGANTAR KEPLING': 'fotoPengantar',
  'SURAT PENGANTAR KEPALA LINGKUNGAN': 'fotoPengantar',
  'FOTO SURAT PENGANTAR KEPALA LINGKUNGAN': 'fotoPengantar',
  'FOTO PBB': 'fotoPBB',
  PBB: 'fotoPBB',
  'BUKTI PBB': 'fotoPBB',
  'BUKTI LUNAS PBB': 'fotoPBB',
  'FOTO BUKTI PBB': 'fotoPBB',
  'FOTO BUKTI LUNAS PBB': 'fotoPBB',
  'STTS PBB': 'fotoPBB',
  'FOTO PERNYATAAN': 'fotoPernyataan',
  'SURAT PERNYATAAN': 'fotoPernyataan',
  'FOTO SURAT PERNYATAAN': 'fotoPernyataan',
  'LAMPIRAN PERNYATAAN': 'fotoPernyataan',
  'FOTO PERNYATAAN PENGHASILAN': 'fotoPernyataan',
  'BERKAS TAMBAHAN': 'fotoPernyataan',
  'FOTO BERKAS TAMBAHAN': 'fotoPernyataan',
  'FOTO PENDUKUNG': 'fotoPernyataan',
};

export function cleanInvisibleSpaces(text: string): string {
  return String(text || '')
    .replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripPlaceholderBrackets(raw: string): string {
  let s = cleanInvisibleSpaces(raw);
  if (s.startsWith('<<') && s.endsWith('>>')) return s.slice(2, -2).trim();
  if (s.startsWith('[[') && s.endsWith(']]')) return s.slice(2, -2).trim();
  if (s.startsWith('{{') && s.endsWith('}}')) return s.slice(2, -2).trim();
  if (s.startsWith('${') && s.endsWith('}')) return s.slice(2, -1).trim();
  if (s.startsWith('«') && s.endsWith('»')) return s.slice(1, -1).trim();
  if (s.startsWith('[') && s.endsWith(']')) return s.slice(1, -1).trim();
  return s;
}

export function canonicalizePlaceholderKey(raw: string): string {
  return stripPlaceholderBrackets(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatHumanLabelFromPlaceholder(raw: string): string {
  const inner = stripPlaceholderBrackets(raw)
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!inner) return 'Isian Tambahan';
  return inner
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export const ALL_PHOTO_PLACEHOLDER_SET = new Set(Object.keys(CANONICAL_PHOTO_SLOT_MAP));

// ---------------------------------------------------------------------------
// HELPER SERIALISASI PEMETAAN KUSTOM
// ---------------------------------------------------------------------------

export type ParsedMappingTarget =
  | { type: 'auto' }
  | { type: 'field'; fieldId: string }
  | { type: 'photo'; photoField: PhotoSlotField }
  | { type: 'citizen_input'; label: string }
  | { type: 'literal'; value: string };

export function parseCustomMappingTarget(raw?: string): ParsedMappingTarget {
  if (!raw || raw === '__AUTO__') return { type: 'auto' };
  if (raw.startsWith('photo:')) {
    const photoField = raw.slice('photo:'.length) as PhotoSlotField;
    if (PHOTO_SLOT_OPTIONS.some((o) => o.field === photoField)) {
      return { type: 'photo', photoField };
    }
  }
  if (raw.startsWith('citizen_input:')) {
    return { type: 'citizen_input', label: raw.slice('citizen_input:'.length) };
  }
  if (raw.startsWith('literal:')) {
    return { type: 'literal', value: raw.slice('literal:'.length) };
  }
  if (raw.startsWith('field:')) {
    return { type: 'field', fieldId: raw.slice('field:'.length) };
  }
  // Kompatibilitas format lama (langsung berupa fieldId)
  if (PERMOHONAN_FIELD_OPTIONS.some((o) => o.id === raw)) {
    return { type: 'field', fieldId: raw };
  }
  return { type: 'auto' };
}

export function serializeCustomMappingTarget(target: ParsedMappingTarget): string {
  switch (target.type) {
    case 'auto':
      return '';
    case 'field':
      return `field:${target.fieldId}`;
    case 'photo':
      return `photo:${target.photoField}`;
    case 'citizen_input':
      return `citizen_input:${target.label}`;
    case 'literal':
      return `literal:${target.value}`;
  }
}

export function resolvePhotoSlotForPlaceholder(
  rawPlaceholder: string,
  customMappings: Record<string, string> = {}
): PhotoSlotField | null {
  const custom = parseCustomMappingTarget(customMappings[rawPlaceholder]);
  if (custom.type === 'photo') return custom.photoField;
  if (custom.type === 'field' || custom.type === 'citizen_input' || custom.type === 'literal') {
    return null;
  }
  const canonical = canonicalizePlaceholderKey(rawPlaceholder);
  return CANONICAL_PHOTO_SLOT_MAP[canonical] || null;
}

export function deriveCitizenSchemaFromMapping(
  detectedPlaceholders: string[],
  customMappings: Record<string, string> = {}
): {
  citizenFormFields: DriveTemplateCitizenField[];
  hasPhoto5Slot: boolean;
} {
  const citizenFormFields: DriveTemplateCitizenField[] = [];
  let hasPhoto5Slot = false;
  const seenCanon = new Set<string>();

  for (const ph of detectedPlaceholders) {
    const photoSlot = resolvePhotoSlotForPlaceholder(ph, customMappings);
    if (photoSlot === 'fotoPernyataan') {
      hasPhoto5Slot = true;
    }
    if (photoSlot) continue;

    const custom = parseCustomMappingTarget(customMappings[ph]);
    if (custom.type === 'citizen_input') {
      const canon = canonicalizePlaceholderKey(ph);
      if (!seenCanon.has(canon)) {
        seenCanon.add(canon);
        citizenFormFields.push({
          placeholder: ph,
          label: custom.label || formatHumanLabelFromPlaceholder(ph),
          required: false,
        });
      }
    }
  }

  return { citizenFormFields, hasPhoto5Slot };
}

// ---------------------------------------------------------------------------
// PERSISTENCE PEMETAAN TEMPLATE (FIRESTORE + CACHE LOKAL)
// ---------------------------------------------------------------------------

let memoryTemplateMappings: Record<string, DriveTemplateMapping> = {};

export function getLocalDriveTemplateMappings(): Record<string, DriveTemplateMapping> {
  return memoryTemplateMappings;
}

function saveLocalDriveTemplateMappings(map: Record<string, DriveTemplateMapping>): void {
  memoryTemplateMappings = map && typeof map === 'object' ? map : {};
}

export async function saveDriveTemplateMapping(
  mapping: DriveTemplateMapping
): Promise<void> {
  const derived = deriveCitizenSchemaFromMapping(
    mapping.detectedPlaceholders || [],
    mapping.customMappings || {}
  );
  const enriched: DriveTemplateMapping = {
    ...mapping,
    citizenFormFields: derived.citizenFormFields,
    hasPhoto5Slot: derived.hasPhoto5Slot,
  };

  const current = getLocalDriveTemplateMappings();
  const next = { ...current, [enriched.jenisSuratId]: enriched };
  saveLocalDriveTemplateMappings(next);

  try {
    if (db && !isFirestoreQuotaCooldownActive()) {
      await setDoc(doc(db, COLLECTION_TEMPLATE_MAPPINGS, enriched.jenisSuratId), enriched, {
        merge: true,
      });
    }
  } catch (err: any) {
    console.warn('[DriveTemplate] Gagal menyimpan pemetaan ke Firestore:', err);
    markFirestoreQuotaExhausted(err);
  }
}

export async function deleteDriveTemplateMapping(jenisSuratId: string): Promise<void> {
  const current = getLocalDriveTemplateMappings();
  const next = { ...current };
  delete next[jenisSuratId];
  saveLocalDriveTemplateMappings(next);

  try {
    if (db && !isFirestoreQuotaCooldownActive()) {
      await deleteDoc(doc(db, COLLECTION_TEMPLATE_MAPPINGS, jenisSuratId));
    }
  } catch (err: any) {
    console.warn('[DriveTemplate] Gagal menghapus pemetaan di Firestore:', err);
    markFirestoreQuotaExhausted(err);
  }
}

export function subscribeDriveTemplateMappings(
  onUpdate: (mappings: Record<string, DriveTemplateMapping>) => void
): () => void {
  onUpdate(getLocalDriveTemplateMappings());

  if (!db || isFirestoreQuotaCooldownActive()) {
    return () => {};
  }

  try {
    const q = query(collection(db, COLLECTION_TEMPLATE_MAPPINGS), limit(50));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const cloud: Record<string, DriveTemplateMapping> = {};
        snapshot.forEach((d) => {
          const data = d.data() as DriveTemplateMapping;
          if (data && data.jenisSuratId && data.driveFileId) {
            cloud[data.jenisSuratId] = data;
          }
        });
        const merged = { ...getLocalDriveTemplateMappings(), ...cloud };
        saveLocalDriveTemplateMappings(merged);
        onUpdate(merged);
      },
      (err) => {
        console.warn('[DriveTemplate] onSnapshot error:', err);
        markFirestoreQuotaExhausted(err);
      }
    );
    return unsub;
  } catch {
    return () => {};
  }
}

// ---------------------------------------------------------------------------
// DETEKSI MULTI-KURUNG <<...>>, {{...}}, [[...]], [...], ${...}, «...»
// ---------------------------------------------------------------------------

const MULTI_PLACEHOLDER_PATTERNS: RegExp[] = [
  /<<[^<>]{1,80}>>/g,
  /«[^«»]{1,80}»/g,
  /\{\{[^{}]{1,80}\}\}/g,
  /\[\[[^\[\]]{1,80}\]\]/g,
  /\$\{[^{}]{1,80}\}/g,
  // Kurung siku tunggal [NAMA], [FOTO KTP], hanya jika mengandung huruf agar tidak salah menangkap nomor [1]
  /\[(?![\[\]])[A-Za-z][A-Za-z0-9 _/.,-]{1,60}\]/g,
];

export function extractPlaceholdersFromText(text: string): string[] {
  const cleanedSource = String(text || '').replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, ' ');
  const uniqueByCanonicalWithSample = new Map<string, string>();
  const rawSeen = new Set<string>();

  for (const regex of MULTI_PLACEHOLDER_PATTERNS) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(cleanedSource)) !== null) {
      const token = cleanInvisibleSpaces(m[0]);
      if (!token || rawSeen.has(token)) continue;
      // Lewati placeholder [.. ] jika berada persis di dalam [[..]]
      if (
        token.startsWith('[') &&
        !token.startsWith('[[') &&
        uniqueByCanonicalWithSample.has(`[[${token.slice(1, -1)}]]`)
      ) {
        continue;
      }
      rawSeen.add(token);
      uniqueByCanonicalWithSample.set(token, token);
    }
  }

  return Array.from(uniqueByCanonicalWithSample.values());
}

export function isGeneratedArchiveFileName(name: string): boolean {
  const upper = (name || '').toUpperCase();
  return (
    upper.startsWith('SURAT_') &&
    (upper.includes('SRT-') || /\d{4}_\d{4}/.test(upper))
  );
}

export function autoMatchFilesToJenisSurat(
  files: DriveFileEntry[],
  jenisList: MasterJenisSurat[]
): Record<string, DriveFileEntry> {
  const candidateFiles = files.filter((f) => !isGeneratedArchiveFileName(f.name));
  const result: Record<string, DriveFileEntry> = {};

  for (const jenis of jenisList) {
    const idLower = jenis.id.toLowerCase();
    const namaLower = jenis.nama.toLowerCase();
    const keywords = namaLower
      .replace(/surat|keterangan/g, '')
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    const matched = candidateFiles.find((file) => {
      const fn = file.name.toLowerCase();
      if (idLower.includes('penghasilan') && fn.includes('penghasilan')) return true;
      if (idLower.includes('domisili_usaha') && fn.includes('usaha')) return true;
      if (
        idLower.includes('domisili_diri') &&
        fn.includes('domisili') &&
        !fn.includes('usaha')
      ) {
        return true;
      }
      if (keywords.length > 0 && keywords.every((kw) => fn.includes(kw))) return true;
      return false;
    });

    if (matched) {
      result[jenis.id] = matched;
    }
  }

  return result;
}

function collectTextFromGoogleDocElements(elements: any[] = [], out: string[]): void {
  for (const el of elements) {
    if (el.paragraph?.elements) {
      let paraBuf = '';
      for (const pe of el.paragraph.elements) {
        if (pe.textRun?.content) {
          paraBuf += pe.textRun.content;
        }
      }
      if (paraBuf) out.push(paraBuf);
    } else if (el.table?.tableRows) {
      for (const row of el.table.tableRows) {
        for (const cell of row.tableCells || []) {
          collectTextFromGoogleDocElements(cell.content || [], out);
        }
      }
    } else if (el.tableOfContents?.content) {
      collectTextFromGoogleDocElements(el.tableOfContents.content, out);
    }
  }
}

export async function fetchGoogleDocJson(accessToken: string, docId: string): Promise<any> {
  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    throw new DriveAuthError('Sesi akses Google Docs telah kedaluwarsa. Silakan masuk ulang dengan Google.', 401);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal membaca dokumen Google Docs (${res.status}): ${errText}`);
  }
  return await res.json();
}

export async function scanTemplatePlaceholders(
  accessToken: string,
  file: DriveFileEntry
): Promise<string[]> {
  if (file.mimeType === GOOGLE_DOC_MIME) {
    const docJson = await fetchGoogleDocJson(accessToken, file.id);
    const chunks: string[] = [];
    collectTextFromGoogleDocElements(docJson.body?.content || [], chunks);
    Object.values(docJson.headers || {}).forEach((h: any) =>
      collectTextFromGoogleDocElements(h?.content || [], chunks)
    );
    Object.values(docJson.footers || {}).forEach((f: any) =>
      collectTextFromGoogleDocElements(f?.content || [], chunks)
    );
    return extractPlaceholdersFromText(chunks.join('\n'));
  }

  if (file.mimeType === DOCX_MIME) {
    const buffer = await downloadDriveFileArrayBuffer(accessToken, file.id);
    const zip = await JSZip.loadAsync(buffer);
    const xmlFiles = Object.keys(zip.files).filter(
      (name) =>
        name === 'word/document.xml' ||
        /^word\/(header|footer)\d*\.xml$/.test(name)
    );
    const paragraphs: string[] = [];
    for (const xmlPath of xmlFiles) {
      const xml = await zip.files[xmlPath].async('string');
      const pMatches = xml.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
      for (const pXml of pMatches) {
        const plain = unescapeXml(pXml.replace(/<[^>]+>/g, ''));
        if (plain.trim()) paragraphs.push(plain);
      }
    }
    return extractPlaceholdersFromText(paragraphs.join('\n'));
  }

  return [];
}

// ---------------------------------------------------------------------------
// KAMUS PENGGANTIAN VARIABEL LENGKAP & LAPORAN PENCOCOKAN
// ---------------------------------------------------------------------------

function resolveCustomCitizenFieldValue(
  permohonan: PermohonanSurat,
  rawPlaceholder: string
): string | undefined {
  if (!permohonan.customFields) return undefined;
  if (permohonan.customFields[rawPlaceholder] !== undefined) {
    return permohonan.customFields[rawPlaceholder];
  }
  const targetCanon = canonicalizePlaceholderKey(rawPlaceholder);
  for (const [k, v] of Object.entries(permohonan.customFields)) {
    if (canonicalizePlaceholderKey(k) === targetCanon) {
      return v;
    }
  }
  return undefined;
}

export function resolveTextValueForPlaceholder(
  permohonan: PermohonanSurat,
  rawPlaceholder: string,
  customMappings: Record<string, string> = {},
  perPrintOverrides: Record<string, string> = {}
): {
  matched: boolean;
  sourceLabel: string;
  fieldId?: string;
  value: string;
} {
  if (perPrintOverrides[rawPlaceholder] !== undefined) {
    return {
      matched: true,
      sourceLabel: 'Koreksi Manual Pra-Cetak',
      value: perPrintOverrides[rawPlaceholder],
    };
  }

  const parsed = parseCustomMappingTarget(customMappings[rawPlaceholder]);
  if (parsed.type === 'literal') {
    return {
      matched: true,
      sourceLabel: 'Teks Tetap Template',
      value: parsed.value,
    };
  }
  if (parsed.type === 'citizen_input') {
    const val = resolveCustomCitizenFieldValue(permohonan, rawPlaceholder) ?? '';
    return {
      matched: true,
      sourceLabel: `Isian Form Warga: ${parsed.label}`,
      value: val,
    };
  }
  if (parsed.type === 'field') {
    const opt = PERMOHONAN_FIELD_OPTIONS.find((f) => f.id === parsed.fieldId);
    if (opt) {
      return {
        matched: true,
        sourceLabel: opt.label,
        fieldId: opt.id,
        value: opt.extract(permohonan),
      };
    }
  }

  // Pencocokan otomatis berbasis kunci kanonik
  const canonical = canonicalizePlaceholderKey(rawPlaceholder);
  const autoFieldId = CANONICAL_TEXT_FIELD_MAP[canonical];
  if (autoFieldId) {
    const opt = PERMOHONAN_FIELD_OPTIONS.find((f) => f.id === autoFieldId);
    if (opt) {
      return {
        matched: true,
        sourceLabel: `${opt.label} (Otomatis)`,
        fieldId: opt.id,
        value: opt.extract(permohonan),
      };
    }
  }

  // Cek apakah ada di payload Google Docs standar
  const basePayload = buildGoogleDocsPayload(permohonan);
  for (const [k, v] of Object.entries(basePayload)) {
    if (canonicalizePlaceholderKey(k) === canonical) {
      return {
        matched: true,
        sourceLabel: 'Payload Standar Surat (Otomatis)',
        value: v ?? '',
      };
    }
  }

  // Cek apakah warga mengisinya lewat customFields
  const customVal = resolveCustomCitizenFieldValue(permohonan, rawPlaceholder);
  if (customVal !== undefined) {
    return {
      matched: true,
      sourceLabel: 'Isian Tambahan Warga',
      value: customVal,
    };
  }

  return {
    matched: false,
    sourceLabel: 'Belum Terpetakan',
    value: '',
  };
}

export function buildCompleteTextVariableMap(
  permohonan: PermohonanSurat,
  detectedPlaceholders: string[] = [],
  customMappings: Record<string, string> = {},
  perPrintOverrides: Record<string, string> = {}
): Record<string, string> {
  const base = buildGoogleDocsPayload(permohonan);
  const fullMap: Record<string, string> = { ...base };

  // Tambahkan seluruh kunci detectedPlaceholders yang cocok (termasuk {{...}}, [...], dsb.)
  detectedPlaceholders.forEach((rawPh) => {
    const photoSlot = resolvePhotoSlotForPlaceholder(rawPh, customMappings);
    if (photoSlot) return;

    const resolved = resolveTextValueForPlaceholder(
      permohonan,
      rawPh,
      customMappings,
      perPrintOverrides
    );
    if (resolved.matched) {
      fullMap[rawPh] = resolved.value;
    }
  });

  // Terapkan semua override langsung meskipun tidak ada dalam daftar detectedPlaceholders
  Object.entries(perPrintOverrides).forEach(([k, v]) => {
    if (!resolvePhotoSlotForPlaceholder(k, customMappings)) {
      fullMap[k] = v;
    }
  });

  return fullMap;
}

export function isKnownPlaceholder(
  placeholder: string,
  customMappings: Record<string, string> = {}
): boolean {
  if (resolvePhotoSlotForPlaceholder(placeholder, customMappings)) return true;
  const parsed = parseCustomMappingTarget(customMappings[placeholder]);
  if (parsed.type !== 'auto') return true;
  const canonical = canonicalizePlaceholderKey(placeholder);
  return Boolean(CANONICAL_TEXT_FIELD_MAP[canonical]);
}

export interface TemplateMatchRow {
  placeholder: string;
  kind: 'text' | 'photo';
  sourceLabel: string;
  mappingValue: string;
  resolvedText: string;
  photoSlot?: PhotoSlotField;
  resolvedImageUrl?: string;
  status: 'ready' | 'empty' | 'unmatched';
}

export function buildTemplateMatchReport(
  permohonan: PermohonanSurat,
  mapping: DriveTemplateMapping,
  customMappingsOverride?: Record<string, string>,
  perPrintOverrides: Record<string, string> = {}
): TemplateMatchRow[] {
  const effectiveCustomMappings = customMappingsOverride ?? mapping.customMappings ?? {};
  const placeholders = mapping.detectedPlaceholders || [];

  return placeholders.map((ph) => {
    const serialized = effectiveCustomMappings[ph] || '__AUTO__';
    const photoSlot = resolvePhotoSlotForPlaceholder(ph, effectiveCustomMappings);
    if (photoSlot) {
      const slotOpt = PHOTO_SLOT_OPTIONS.find((o) => o.field === photoSlot);
      const imgVal = (permohonan[photoSlot] as string | undefined) || '';
      const hasImg = Boolean(
        imgVal &&
          (imgVal.startsWith('data:image') ||
            imgVal.startsWith('https://') ||
            imgVal.startsWith('http://') ||
            imgVal.startsWith('blob:'))
      );
      return {
        placeholder: ph,
        kind: 'photo',
        sourceLabel: slotOpt ? slotOpt.label : photoSlot,
        mappingValue:
          serialized === '__AUTO__' ? `photo:${photoSlot}` : serialized,
        resolvedText: hasImg ? 'Foto Siap Disisipkan' : 'Foto Belum Dilampirkan',
        photoSlot,
        resolvedImageUrl: hasImg ? imgVal : undefined,
        status: hasImg ? 'ready' : 'empty',
      };
    }

    const res = resolveTextValueForPlaceholder(
      permohonan,
      ph,
      effectiveCustomMappings,
      perPrintOverrides
    );

    const hasMeaningfulText =
      res.matched &&
      res.value.trim().length > 0 &&
      res.value.trim() !== '.....................';

    return {
      placeholder: ph,
      kind: 'text',
      sourceLabel: res.sourceLabel,
      mappingValue:
        serialized === '__AUTO__' && res.fieldId
          ? `field:${res.fieldId}`
          : serialized,
      resolvedText: res.value,
      status: !res.matched ? 'unmatched' : hasMeaningfulText ? 'ready' : 'empty',
    };
  });
}

// ---------------------------------------------------------------------------
// UTILITAS GAMBAR UNTUK DOCS & DOCX (MENDUKUNG DATA URL & HTTPS/BLOB URL)
// ---------------------------------------------------------------------------

async function loadImageSourceAsDataUrl(rawSrc: string): Promise<string | null> {
  if (!rawSrc) return null;
  if (rawSrc.startsWith('data:image')) return rawSrc;
  if (rawSrc.startsWith('http://') || rawSrc.startsWith('https://') || rawSrc.startsWith('blob:')) {
    try {
      const resp = await fetch(rawSrc);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      return await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () =>
          resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
  return null;
}

async function normalizeDataUrlToJpeg(
  rawUrl: string,
  maxDim = 1100
): Promise<{ dataUrl: string; bytes: Uint8Array; width: number; height: number } | null> {
  const dataUrl = await loadImageSourceAsDataUrl(rawUrl);
  if (!dataUrl || !dataUrl.startsWith('data:image')) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const natW = img.naturalWidth || 800;
        const natH = img.naturalHeight || 600;
        const scale = Math.min(maxDim / natW, maxDim / natH, 1);
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
        const base64 = jpegUrl.split(',')[1];
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        resolve({ dataUrl: jpegUrl, bytes, width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// ---------------------------------------------------------------------------
// MESIN PENGISI TEMPLATE GOOGLE DOCS (DOCS API BATCHUPDATE)
// ---------------------------------------------------------------------------

interface PlaceholderOccurrence {
  key: string;
  startIndex: number;
  endIndex: number;
  segmentId?: string;
}

function findPlaceholderOccurrencesInGoogleElements(
  elements: any[] = [],
  matcher: (token: string) => boolean,
  segmentId: string | undefined,
  found: PlaceholderOccurrence[]
): void {
  for (const el of elements) {
    if (el.paragraph?.elements) {
      let fullParaText = '';
      const runSlices: Array<{ start: number; end: number; text: string }> = [];
      for (const pe of el.paragraph.elements) {
        const content: string = pe.textRun?.content || '';
        if (!content || typeof pe.startIndex !== 'number') continue;
        runSlices.push({
          start: pe.startIndex,
          end: pe.endIndex,
          text: content,
        });
        fullParaText += content;
      }
      if (!fullParaText) continue;

      const normalizedPara = fullParaText.replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, ' ');
      for (const regex of MULTI_PLACEHOLDER_PATTERNS) {
        regex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(normalizedPara)) !== null) {
          const rawToken = m[0];
          if (!matcher(rawToken)) continue;

          let offset = 0;
          let docStart = -1;
          let docEnd = -1;
          const matchStart = m.index;
          const matchEnd = m.index + rawToken.length;

          for (const slice of runSlices) {
            const sliceLen = slice.text.length;
            if (docStart === -1 && matchStart >= offset && matchStart < offset + sliceLen) {
              docStart = slice.start + (matchStart - offset);
            }
            if (matchEnd > offset && matchEnd <= offset + sliceLen) {
              docEnd = slice.start + (matchEnd - offset);
              break;
            }
            offset += sliceLen;
          }

          if (docStart >= 0 && docEnd > docStart) {
            // Hindari duplikasi indeks (mis. [[..]] vs [..])
            const duplicate = found.some(
              (prev) =>
                prev.segmentId === segmentId &&
                ((docStart >= prev.startIndex && docStart < prev.endIndex) ||
                  (docEnd > prev.startIndex && docEnd <= prev.endIndex))
            );
            if (!duplicate) {
              found.push({
                key: rawToken,
                startIndex: docStart,
                endIndex: docEnd,
                segmentId,
              });
            }
          }
        }
      }
    } else if (el.table?.tableRows) {
      for (const row of el.table.tableRows) {
        for (const cell of row.tableCells || []) {
          findPlaceholderOccurrencesInGoogleElements(
            cell.content || [],
            matcher,
            segmentId,
            found
          );
        }
      }
    } else if (el.tableOfContents?.content) {
      findPlaceholderOccurrencesInGoogleElements(
        el.tableOfContents.content,
        matcher,
        segmentId,
        found
      );
    }
  }
}

async function applyGoogleDocsBatchUpdate(
  accessToken: string,
  docId: string,
  requests: any[]
): Promise<void> {
  if (requests.length === 0) return;
  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );
  if (res.status === 401) {
    throw new DriveAuthError('Sesi akses Google Docs kedaluwarsa.', 401);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal memperbarui isi Google Docs (${res.status}): ${errText}`);
  }
}

async function fillGoogleDocCopy(
  accessToken: string,
  copiedDocId: string,
  permohonan: PermohonanSurat,
  mapping: DriveTemplateMapping,
  customMappingsOverride?: Record<string, string>,
  perPrintOverrides: Record<string, string> = {}
): Promise<void> {
  const effectiveCustomMappings = customMappingsOverride ?? mapping.customMappings ?? {};
  const varMap = buildCompleteTextVariableMap(
    permohonan,
    mapping.detectedPlaceholders,
    effectiveCustomMappings,
    perPrintOverrides
  );

  // 1. Ganti variabel teks standar via replaceAllText (diurutkan dari kunci terpanjang)
  const textEntries = Object.entries(varMap).sort((a, b) => b[0].length - a[0].length);
  const textRequests = textEntries.map(([placeholder, value]) => ({
    replaceAllText: {
      containsText: {
        text: placeholder,
        matchCase: false,
      },
      replaceText: value ?? '-',
    },
  }));

  if (textRequests.length > 0) {
    await applyGoogleDocsBatchUpdate(accessToken, copiedDocId, textRequests);
  }

  // 2. Sapu ulang teks placeholder tersisa (akibat spasi tak terlihat / NBSP / format kurung lain)
  let docJson = await fetchGoogleDocJson(accessToken, copiedDocId);
  const leftoverTextOccs: PlaceholderOccurrence[] = [];
  const isNonPhotoMatchedToken = (tok: string) => {
    if (resolvePhotoSlotForPlaceholder(tok, effectiveCustomMappings)) return false;
    const res = resolveTextValueForPlaceholder(
      permohonan,
      tok,
      effectiveCustomMappings,
      perPrintOverrides
    );
    return res.matched;
  };

  findPlaceholderOccurrencesInGoogleElements(
    docJson.body?.content || [],
    isNonPhotoMatchedToken,
    undefined,
    leftoverTextOccs
  );
  Object.entries(docJson.headers || {}).forEach(([segId, h]: [string, any]) => {
    findPlaceholderOccurrencesInGoogleElements(
      h?.content || [],
      isNonPhotoMatchedToken,
      segId,
      leftoverTextOccs
    );
  });
  Object.entries(docJson.footers || {}).forEach(([segId, f]: [string, any]) => {
    findPlaceholderOccurrencesInGoogleElements(
      f?.content || [],
      isNonPhotoMatchedToken,
      segId,
      leftoverTextOccs
    );
  });

  if (leftoverTextOccs.length > 0) {
    leftoverTextOccs.sort((a, b) => b.startIndex - a.startIndex);
    const cleanupReqs: any[] = [];
    for (const occ of leftoverTextOccs) {
      const resolved = resolveTextValueForPlaceholder(
        permohonan,
        occ.key,
        effectiveCustomMappings,
        perPrintOverrides
      );
      cleanupReqs.push({
        deleteContentRange: {
          range: {
            startIndex: occ.startIndex,
            endIndex: occ.endIndex,
            ...(occ.segmentId ? { segmentId: occ.segmentId } : {}),
          },
        },
      });
      cleanupReqs.push({
        insertText: {
          location: {
            index: occ.startIndex,
            ...(occ.segmentId ? { segmentId: occ.segmentId } : {}),
          },
          text: resolved.value ?? '-',
        },
      });
    }
    await applyGoogleDocsBatchUpdate(accessToken, copiedDocId, cleanupReqs);
    docJson = await fetchGoogleDocJson(accessToken, copiedDocId);
  }

  // 3. Tangani placeholder foto pada body, header, dan footer
  const photoOccurrences: PlaceholderOccurrence[] = [];
  const isPhotoToken = (tok: string) =>
    Boolean(resolvePhotoSlotForPlaceholder(tok, effectiveCustomMappings));

  findPlaceholderOccurrencesInGoogleElements(
    docJson.body?.content || [],
    isPhotoToken,
    undefined,
    photoOccurrences
  );
  Object.entries(docJson.headers || {}).forEach(([segId, h]: [string, any]) => {
    findPlaceholderOccurrencesInGoogleElements(
      h?.content || [],
      isPhotoToken,
      segId,
      photoOccurrences
    );
  });
  Object.entries(docJson.footers || {}).forEach(([segId, f]: [string, any]) => {
    findPlaceholderOccurrencesInGoogleElements(
      f?.content || [],
      isPhotoToken,
      segId,
      photoOccurrences
    );
  });

  if (photoOccurrences.length === 0) return;

  // Unggah foto sementara SEKALI per jenis berkas lalu coba URI kandidat terbaik secara terisolasi
  const uploadedCache = new Map<
    PhotoSlotField,
    {
      fileId: string;
      candidateUrls: string[];
      widthPt: number;
      heightPt: number;
    } | null
  >();
  const tempFileIds: string[] = [];

  try {
    // Urutkan indeks dari terbesar ke terkecil per segmentId agar startIndex tidak bergeser
    photoOccurrences.sort((a, b) => b.startIndex - a.startIndex);

    for (const occ of photoOccurrences) {
      const photoField = resolvePhotoSlotForPlaceholder(occ.key, effectiveCustomMappings);
      if (!photoField) continue;

      const slotCfg = PHOTO_SLOT_OPTIONS.find((o) => o.field === photoField);
      const rawUrl = (permohonan[photoField] as string | undefined) || '';

      if (!uploadedCache.has(photoField)) {
        let prepared: {
          fileId: string;
          candidateUrls: string[];
          widthPt: number;
          heightPt: number;
        } | null = null;

        if (rawUrl) {
          const normalized = await normalizeDataUrlToJpeg(rawUrl, 1000);
          if (normalized) {
            const tempImg = await uploadTempPublicImageForDocs(
              accessToken,
              SURAT_PRINT_DRIVE_FOLDER_ID,
              normalized.dataUrl,
              `_TEMP_${permohonan.id}_${photoField}_${Date.now()}.jpg`
            );
            if (tempImg && tempImg.candidateUrls.length > 0) {
              tempFileIds.push(tempImg.fileId);
              const wPt = slotCfg?.widthPt || 260;
              const rawHeightPt = Math.round(
                (normalized.height / Math.max(1, normalized.width)) * wPt
              );
              prepared = {
                fileId: tempImg.fileId,
                candidateUrls: tempImg.candidateUrls,
                widthPt: wPt,
                heightPt: Math.min(250, Math.max(95, rawHeightPt)),
              };
            }
          }
        }
        uploadedCache.set(photoField, prepared);
      }

      const cachedImg = uploadedCache.get(photoField);
      let insertedOk = false;

      if (cachedImg) {
        for (const uri of cachedImg.candidateUrls) {
          try {
            await applyGoogleDocsBatchUpdate(accessToken, copiedDocId, [
              {
                deleteContentRange: {
                  range: {
                    startIndex: occ.startIndex,
                    endIndex: occ.endIndex,
                    ...(occ.segmentId ? { segmentId: occ.segmentId } : {}),
                  },
                },
              },
              {
                insertInlineImage: {
                  location: {
                    index: occ.startIndex,
                    ...(occ.segmentId ? { segmentId: occ.segmentId } : {}),
                  },
                  uri,
                  objectSize: {
                    width: { magnitude: cachedImg.widthPt, unit: 'PT' },
                    height: { magnitude: cachedImg.heightPt, unit: 'PT' },
                  },
                },
              },
            ]);
            insertedOk = true;
            break;
          } catch (uriErr) {
            console.warn(`[DriveTemplate] Kandidat URI gambar Docs gagal (${uri}):`, uriErr);
          }
        }
      }

      if (!insertedOk) {
        try {
          await applyGoogleDocsBatchUpdate(accessToken, copiedDocId, [
            {
              deleteContentRange: {
                range: {
                  startIndex: occ.startIndex,
                  endIndex: occ.endIndex,
                  ...(occ.segmentId ? { segmentId: occ.segmentId } : {}),
                },
              },
            },
            {
              insertText: {
                location: {
                  index: occ.startIndex,
                  ...(occ.segmentId ? { segmentId: occ.segmentId } : {}),
                },
                text: rawUrl
                  ? `(Lampiran ${slotCfg?.shortLabel || 'berkas'} tersedia di arsip SI-MANGGA)`
                  : `(Tidak ada lampiran ${slotCfg?.shortLabel || 'berkas'})`,
              },
            },
          ]);
        } catch (fallbackErr) {
          console.warn('[DriveTemplate] Gagal menyisipkan teks fallback lampiran:', fallbackErr);
        }
      }
    }
  } finally {
    await Promise.all(tempFileIds.map((id) => deleteDriveFileSilent(accessToken, id)));
  }
}

// ---------------------------------------------------------------------------
// MESIN PENGISI TEMPLATE WORD (.DOCX) BERBASIS JSZIP XML
// ---------------------------------------------------------------------------

function escapeXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str: string): string {
  return str
    .replace(/&#160;|&nbsp;/gi, ' ')
    .replace(/&#171;|&laquo;/gi, '«')
    .replace(/&#187;|&raquo;/gi, '»')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function hasAnyPlaceholderOpener(text: string): boolean {
  return (
    text.includes('<<') ||
    text.includes('«') ||
    text.includes('{{') ||
    text.includes('[[') ||
    text.includes('${') ||
    /\[[A-Za-z]/.test(text) ||
    text.includes('[')
  );
}

/**
 * Menggabungkan run XML (<w:r>) yang terpecah di dalam satu paragraf (<w:p>)
 * ketika penanda variabel (<<...>>, {{...}}, [...], dll.) terpotong oleh tag spellcheck/proofErr
 * atau pemformatan Microsoft Word.
 */
function normalizeSplitPlaceholdersInParagraphXml(xml: string): string {
  return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paraXml) => {
    // Jangan menyentuh paragraf yang membungkus nested shape/table agar tidak merusak struktur gambar/textbox
    const withoutInnerTables = paraXml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, '');
    if (paraXml.includes('<w:drawing>') || paraXml.includes('<w:pict>')) {
      return paraXml;
    }

    const plainRaw = unescapeXml(withoutInnerTables.replace(/<[^>]+>/g, ''));
    if (!hasAnyPlaceholderOpener(plainRaw)) {
      return paraXml;
    }

    const textNodes: string[] = [];
    const tRegex = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let m: RegExpExecArray | null;
    while ((m = tRegex.exec(paraXml)) !== null) {
      textNodes.push(unescapeXml(m[1]).replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, ' '));
    }
    if (textNodes.length <= 1) {
      // Tetap normalisasi non-breaking space jika hanya 1 node
      return paraXml.replace(/&#160;|\u00A0/g, ' ');
    }

    // Periksa apakah setiap <w:t> memiliki kurung penanda yang seimbang
    const allSafe = textNodes.every((t) => {
      const c1 = (t.match(/<</g) || []).length === (t.match(/>>/g) || []).length;
      const c2 = (t.match(/\{\{/g) || []).length === (t.match(/\}\}/g) || []).length;
      const c3 = (t.match(/\[/g) || []).length === (t.match(/\]/g) || []).length;
      const c4 = (t.match(/«/g) || []).length === (t.match(/»/g) || []).length;
      const c5 = (t.match(/\$\{/g) || []).length <= (t.match(/\}/g) || []).length;
      return c1 && c2 && c3 && c4 && c5;
    });
    if (allSafe) {
      return paraXml.replace(/&#160;|\u00A0/g, ' ');
    }

    const pOpenMatch = paraXml.match(/^<w:p\b[^>]*>/);
    const pPrMatch = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/);
    const firstRPrMatch = paraXml.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    const mergedText = textNodes.join('');

    return `${pOpenMatch ? pOpenMatch[0] : '<w:p>'}${pPrMatch ? pPrMatch[0] : ''}<w:r>${
      firstRPrMatch ? firstRPrMatch[0] : ''
    }<w:t xml:space="preserve">${escapeXml(mergedText)}</w:t></w:r></w:p>`;
  });
}

function buildFlexiblePlaceholderXmlRegex(rawPlaceholder: string): RegExp {
  const escaped = escapeXml(cleanInvisibleSpaces(rawPlaceholder));
  // Izinkan variasi spasi fleksibel antar kata di dalam token XML
  const tokens = escaped.split(/\s+/).map((part) =>
    part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  );
  const pattern = tokens.join('(?:\\s|&#160;|\\u00A0)+');
  return new RegExp(pattern, 'gi');
}

function ensureDocxXmlNamespaces(xml: string): string {
  return xml.replace(/<w:document\b([^>]*)>/, (full, attrs) => {
    let nextAttrs = attrs;
    const needed: Array<[string, string]> = [
      ['xmlns:wp', 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'],
      ['xmlns:a', 'http://schemas.openxmlformats.org/drawingml/2006/main'],
      ['xmlns:pic', 'http://schemas.openxmlformats.org/drawingml/2006/picture'],
      ['xmlns:r', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'],
    ];
    for (const [attr, uri] of needed) {
      if (!nextAttrs.includes(`${attr}=`)) {
        nextAttrs += ` ${attr}="${uri}"`;
      }
    }
    return `<w:document${nextAttrs}>`;
  });
}

function getNextSafeDocPrId(xml: string): number {
  let maxId = 900000;
  const matches = xml.matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g);
  for (const m of matches) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val >= maxId) {
      maxId = val;
    }
  }
  return maxId + 1;
}

function buildDocxDrawingRun(
  rId: string,
  docPrId: number,
  widthEmu: number,
  heightEmu: number,
  name: string
): string {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${widthEmu}" cy="${heightEmu}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${escapeXml(
    name
  )}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${escapeXml(
    name
  )}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

/**
 * Mengganti token placeholder foto di dalam `<w:r>...</w:r>` dengan tetap mempertahankan
 * teks sebelum & sesudah token pada run terpisah agar label kotak lampiran tidak hilang.
 */
function replacePhotoPlaceholderRunsInXml(
  xml: string,
  placeholderToken: string,
  buildReplacementRun: () => string
): string {
  const tokenRegex = buildFlexiblePlaceholderXmlRegex(placeholderToken);

  return xml.replace(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g, (runXml) => {
    if (!runXml.includes('<w:t')) return runXml;
    const tMatch = runXml.match(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/);
    if (!tMatch) return runXml;

    const innerXmlText = tMatch[1];
    tokenRegex.lastIndex = 0;
    if (!tokenRegex.test(innerXmlText)) return runXml;

    const rPrMatch = runXml.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    const rPrXml = rPrMatch ? rPrMatch[0] : '';

    tokenRegex.lastIndex = 0;
    const parts = innerXmlText.split(tokenRegex);
    tokenRegex.lastIndex = 0;
    const matches = innerXmlText.match(tokenRegex) || [];

    const outRuns: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (parts[i]) {
        outRuns.push(`<w:r>${rPrXml}<w:t xml:space="preserve">${parts[i]}</w:t></w:r>`);
      }
      if (i < matches.length) {
        outRuns.push(buildReplacementRun());
      }
    }
    return outRuns.join('');
  });
}

async function fillDocxTemplateBuffer(
  templateBuffer: ArrayBuffer,
  permohonan: PermohonanSurat,
  mapping: DriveTemplateMapping,
  customMappingsOverride?: Record<string, string>,
  perPrintOverrides: Record<string, string> = {}
): Promise<Blob> {
  const effectiveCustomMappings = customMappingsOverride ?? mapping.customMappings ?? {};
  const zip = await JSZip.loadAsync(templateBuffer);
  const varMap = buildCompleteTextVariableMap(
    permohonan,
    mapping.detectedPlaceholders,
    effectiveCustomMappings,
    perPrintOverrides
  );

  // Urutkan placeholder teks dari terpanjang agar tidak terjadi penggantian parsial
  const textEntries = Object.entries(varMap).sort((a, b) => b[0].length - a[0].length);

  const relsPath = 'word/_rels/document.xml.rels';
  let relsXml = zip.files[relsPath]
    ? await zip.files[relsPath].async('string')
    : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';

  const contentTypesPath = '[Content_Types].xml';
  let contentTypesXml = zip.files[contentTypesPath]
    ? await zip.files[contentTypesPath].async('string')
    : '';
  if (contentTypesXml) {
    if (!/Extension="jpg"/i.test(contentTypesXml)) {
      contentTypesXml = contentTypesXml.replace(
        '</Types>',
        '<Default Extension="jpg" ContentType="image/jpeg"/></Types>'
      );
    }
    if (!/Extension="jpeg"/i.test(contentTypesXml)) {
      contentTypesXml = contentTypesXml.replace(
        '</Types>',
        '<Default Extension="jpeg" ContentType="image/jpeg"/></Types>'
      );
    }
    zip.file(contentTypesPath, contentTypesXml);
  }

  const docXmlInit = zip.files['word/document.xml']
    ? await zip.files['word/document.xml'].async('string')
    : '';
  let docPrCounter = getNextSafeDocPrId(docXmlInit);
  let mediaCounter = 0;

  // Cache foto terkompresi agar tidak memproses ulang untuk placeholder duplikat
  const preparedImagesCache = new Map<
    PhotoSlotField,
    { bytes: Uint8Array; width: number; height: number } | null
  >();

  // Daftar seluruh token foto (termasuk yang terdeteksi dari file template & kustom)
  const photoTokensToProcess: Array<{ token: string; photoField: PhotoSlotField }> = [];
  const seenTokens = new Set<string>();

  for (const ph of mapping.detectedPlaceholders || []) {
    const slot = resolvePhotoSlotForPlaceholder(ph, effectiveCustomMappings);
    if (slot) {
      seenTokens.add(ph.toUpperCase());
      photoTokensToProcess.push({ token: ph, photoField: slot });
    }
  }
  for (const [canonKey, slot] of Object.entries(CANONICAL_PHOTO_SLOT_MAP)) {
    const standardBracketed = `<<${canonKey}>>`;
    if (!seenTokens.has(standardBracketed)) {
      seenTokens.add(standardBracketed);
      photoTokensToProcess.push({ token: standardBracketed, photoField: slot });
    }
  }

  const xmlFiles = Object.keys(zip.files).filter(
    (name) =>
      name === 'word/document.xml' || /^word\/(header|footer)\d*\.xml$/.test(name)
  );

  for (const xmlPath of xmlFiles) {
    let xml = await zip.files[xmlPath].async('string');
    xml = normalizeSplitPlaceholdersInParagraphXml(xml);

    if (xmlPath === 'word/document.xml') {
      xml = ensureDocxXmlNamespaces(xml);

      // 1. Sisipkan foto lampiran terlebih dahulu pada body utama (sebelum teks fallback)
      for (const { token, photoField } of photoTokensToProcess) {
        const testRx = buildFlexiblePlaceholderXmlRegex(token);
        if (!testRx.test(xml)) continue;

        if (!preparedImagesCache.has(photoField)) {
          const rawUrl = (permohonan[photoField] as string | undefined) || '';
          const norm = rawUrl ? await normalizeDataUrlToJpeg(rawUrl, 1000) : null;
          preparedImagesCache.set(photoField, norm);
        }

        const preparedImg = preparedImagesCache.get(photoField);
        const slotCfg = PHOTO_SLOT_OPTIONS.find((o) => o.field === photoField);

        if (preparedImg) {
          xml = replacePhotoPlaceholderRunsInXml(xml, token, () => {
            mediaCounter += 1;
            docPrCounter += 1;
            const mediaName = `lampiran_${photoField}_${mediaCounter}.jpg`;
            const rId = `rIdSimanggaImg${mediaCounter}`;
            zip.file(`word/media/${mediaName}`, preparedImg.bytes);
            relsXml = relsXml.replace(
              '</Relationships>',
              `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${mediaName}"/></Relationships>`
            );

            const targetW = slotCfg?.widthPx || 320;
            const targetH = slotCfg?.heightPx || 220;
            const ratio = Math.min(
              targetW / Math.max(1, preparedImg.width),
              targetH / Math.max(1, preparedImg.height)
            );
            const emuPerPx = 9525;
            const widthEmu = Math.round(preparedImg.width * ratio * emuPerPx);
            const heightEmu = Math.round(preparedImg.height * ratio * emuPerPx);

            return buildDocxDrawingRun(
              rId,
              docPrCounter,
              widthEmu,
              heightEmu,
              slotCfg?.shortLabel || photoField
            );
          });
        } else {
          const fallbackLabel = `(Tidak ada lampiran ${slotCfg?.shortLabel || 'berkas'})`;
          xml = xml.replace(
            buildFlexiblePlaceholderXmlRegex(token),
            escapeXml(fallbackLabel)
          );
        }
      }
    }

    // 2. Ganti seluruh variabel teks secara presisi (fleksibel terhadap spasi & NBSP)
    for (const [key, val] of textEntries) {
      const regex = buildFlexiblePlaceholderXmlRegex(key);
      xml = xml.replace(regex, escapeXml(val ?? '-'));
    }

    zip.file(xmlPath, xml);
  }

  zip.file(relsPath, relsXml);

  return await zip.generateAsync({
    type: 'blob',
    mimeType: DOCX_MIME,
    compression: 'DEFLATE',
  });
}

// ---------------------------------------------------------------------------
// ORKESTRATOR GENERATE & ARSIP DUAL-FORMAT DARI TEMPLATE DRIVE
// ---------------------------------------------------------------------------

export interface GeneratedFromDriveTemplateResult {
  pdfBlob: Blob;
  docxBlob: Blob;
  pdfFileName: string;
  docxFileName: string;
  pdfUrl: string;
  docxUrl: string;
  googleDocUrl: string;
  googleDocId: string;
}

export async function generateAndArchiveFromDriveTemplate(
  accessToken: string,
  permohonan: PermohonanSurat,
  mapping: DriveTemplateMapping,
  options?: {
    customMappingsOverride?: Record<string, string>;
    perPrintOverrides?: Record<string, string>;
  }
): Promise<GeneratedFromDriveTemplateResult> {
  const safeJenis = (permohonan.jenisSuratId || 'surat')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .toUpperCase();
  const safeName = (permohonan.namaPemohon || 'Warga')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const baseName = `Surat_${safeJenis}_${safeName}_${permohonan.id}`;
  const pdfFileName = `${baseName}.pdf`;
  const docxFileName = `${baseName}.docx`;

  if (mapping.templateType === 'google_doc') {
    const copiedDoc = await copyDriveFileToFolder(
      accessToken,
      mapping.driveFileId,
      SURAT_PRINT_DRIVE_FOLDER_ID,
      baseName
    );

    await fillGoogleDocCopy(
      accessToken,
      copiedDoc.fileId,
      permohonan,
      mapping,
      options?.customMappingsOverride,
      options?.perPrintOverrides
    );

    const [pdfBlob, docxBlob] = await Promise.all([
      exportGoogleDocBlob(accessToken, copiedDoc.fileId, PDF_MIME),
      exportGoogleDocBlob(accessToken, copiedDoc.fileId, DOCX_MIME),
    ]);

    const [uploadedPdf, uploadedDocx] = await Promise.all([
      uploadBlobToDriveFolder(
        accessToken,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        pdfBlob,
        pdfFileName,
        PDF_MIME
      ),
      uploadBlobToDriveFolder(
        accessToken,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        docxBlob,
        docxFileName,
        DOCX_MIME
      ),
    ]);

    return {
      pdfBlob,
      docxBlob,
      pdfFileName,
      docxFileName,
      pdfUrl: uploadedPdf.webViewLink,
      docxUrl: uploadedDocx.webViewLink,
      googleDocUrl: copiedDoc.webViewLink,
      googleDocId: copiedDoc.fileId,
    };
  }

  // Template berupa Microsoft Word (.docx)
  const templateBuffer = await downloadDriveFileArrayBuffer(
    accessToken,
    mapping.driveFileId
  );
  const docxBlob = await fillDocxTemplateBuffer(
    templateBuffer,
    permohonan,
    mapping,
    options?.customMappingsOverride,
    options?.perPrintOverrides
  );

  const uploadedDocx = await uploadBlobToDriveFolder(
    accessToken,
    SURAT_PRINT_DRIVE_FOLDER_ID,
    docxBlob,
    docxFileName,
    DOCX_MIME
  );

  const googleDocCopy = await copyDriveFileToFolder(
    accessToken,
    uploadedDocx.fileId,
    SURAT_PRINT_DRIVE_FOLDER_ID,
    baseName,
    GOOGLE_DOC_MIME
  );

  const pdfBlob = await exportGoogleDocBlob(accessToken, googleDocCopy.fileId, PDF_MIME);
  const uploadedPdf = await uploadBlobToDriveFolder(
    accessToken,
    SURAT_PRINT_DRIVE_FOLDER_ID,
    pdfBlob,
    pdfFileName,
    PDF_MIME
  );

  return {
    pdfBlob,
    docxBlob,
    pdfFileName,
    docxFileName,
    pdfUrl: uploadedPdf.webViewLink,
    docxUrl: uploadedDocx.webViewLink,
    googleDocUrl: googleDocCopy.webViewLink,
    googleDocId: googleDocCopy.fileId,
  };
}
