import { compressImageFile } from './imageCompressor';

export const ROMAN_NUMERALS_24 = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XVI',
  'XVII',
  'XVIII',
  'XIX',
  'XX',
  'XXI',
  'XXII',
  'XXIII',
  'XXIV',
] as const;

export const ROMAN_LINGKUNGAN_OPTIONS = ROMAN_NUMERALS_24.map((roman, idx) => ({
  nomor: idx + 1,
  roman,
  label: `Lingkungan ${roman}`,
}));

export function toRomanLingkungan(nomor?: number | string | null): string {
  const parsed = parseLingkunganNumber(nomor);
  if (parsed >= 1 && parsed <= 24) {
    return `Lingkungan ${ROMAN_NUMERALS_24[parsed - 1]}`;
  }
  return typeof nomor === 'string' && nomor.trim() ? nomor.trim() : 'Lingkungan -';
}

export function parseLingkunganNumber(raw?: number | string | null): number {
  if (typeof raw === 'number' && raw >= 1 && raw <= 24) return raw;
  if (!raw) return 0;
  const cleaned = String(raw)
    .trim()
    .replace(/^Lingkungan\s*/i, '')
    .toUpperCase();
  const num = Number(cleaned);
  if (Number.isInteger(num) && num >= 1 && num <= 24) return num;
  const romanIdx = ROMAN_NUMERALS_24.indexOf(cleaned as (typeof ROMAN_NUMERALS_24)[number]);
  return romanIdx >= 0 ? romanIdx + 1 : 0;
}

export function formatDateDDMMYYYY(raw?: string | Date | null): string {
  if (!raw) return '-';
  if (typeof raw === 'string') {
    const ymdMatch = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
      return `${ymdMatch[3]}/${ymdMatch[2]}/${ymdMatch[1]}`;
    }
  }
  const date = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(date.getTime())) return String(raw);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTimeDDMMYYYY(raw?: string | Date | null): string {
  if (!raw) return '-';
  const date = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(date.getTime())) return String(raw);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function maskName(name?: string | null): string {
  if (!name || !name.trim()) return 'W***';
  const words = name.trim().split(/\s+/);
  return words
    .map((word) => {
      if (word.length <= 1) return `${word}*`;
      return `${word[0]}${'*'.repeat(Math.min(3, word.length - 1))}`;
    })
    .join(' ');
}

export function maskNik(nik?: string | null): string {
  const digits = String(nik || '').replace(/\D/g, '');
  if (digits.length < 4) return '••••••••••••';
  return `${'•'.repeat(Math.max(8, digits.length - 4))}${digits.slice(-4)}`;
}

export interface AttachmentUploadResult {
  dataUrl: string;
  fileName: string;
  sizeLabel: string;
  sizeBytes: number;
  isPdf: boolean;
}

export const MAX_ATTACHMENT_MB = 2;
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export async function processCitizenAttachment(file: File): Promise<AttachmentUploadResult> {
  if (!file) {
    throw new Error('File tidak ditemukan.');
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `Ukuran berkas "${file.name}" (${formatFileSize(file.size)}) melebihi batas maksimal ${MAX_ATTACHMENT_MB} MB.`
    );
  }

  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|heic|bmp)$/i.test(file.name);

  if (!isPdf && !isImage) {
    throw new Error('Format berkas harus berupa gambar (JPG/PNG/WEBP) atau PDF.');
  }

  if (isPdf) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca berkas PDF.'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
    return {
      dataUrl,
      fileName: file.name,
      sizeLabel: formatFileSize(file.size),
      sizeBytes: file.size,
      isPdf: true,
    };
  }

  const compressed = await compressImageFile(file, {
    maxWidth: 1200,
    maxHeight: 1200,
    quality: 0.72,
    targetMaxKb: 120,
  });

  return {
    dataUrl: compressed.base64,
    fileName: file.name,
    sizeLabel: `${compressed.compressedSizeKb} KB`,
    sizeBytes: compressed.compressedSizeKb * 1024,
    isPdf: false,
  };
}

const JUDUL_CONJUNCTION_LOWERCASE_SET = new Set([
  'dan', 'di', 'ke', 'dari', 'yang', 'untuk', 'pada', 'dengan', 'atau',
  'dalam', 'oleh', 'atas', 'serta', 'sebagai', 'bagi',
]);

const JUDUL_UPPERCASE_ABBR_SET = new Set([
  // Akronim pemerintahan, infrastruktur, kesehatan, sosial, administrasi & layanan
  'LPJU', 'PJU', 'PLN', 'PDAM', 'PAM', 'IPAL', 'TPS', 'TPS3R', 'TPA', 'MCK',
  'RTH', 'PUPR', 'PERKIM', 'DISHUB', 'DLH', 'DINSOS', 'DINKES', 'DISDIK',
  'DISDUKCAPIL', 'DISKOMINFO', 'BAPENDA', 'BAPPEDA', 'BPBD', 'PP', 'FKDM',
  'LKM', 'KSM', 'KWT', 'UPT', 'UPTD', 'E-KTP', 'KTP-EL', 'KIA', 'NPWP', 'NIB',
  'OSS', 'PIRT', 'BPOM', 'MUI', 'BPJPH', 'ODGJ', 'PMKS', 'DTKS', 'DTSEN', 'PIP',
  'KIP', 'KIS', 'BPNT', 'BST', 'P2K2', 'B2SA', 'PHBS', 'STBM', 'KB', 'PMT',
  'ASI', 'IMD', 'TBC', 'TB', 'ISPA', 'UKM', 'IKM', 'KUD', 'DAU', 'DAK',
  'APBN', 'LED', 'AC', 'VIP', 'RAB', 'SPJ', 'DPA', 'NIP', 'SK', 'SE', 'CSR',
  'LSM', 'KPU', 'KPPS', 'PPS', 'PPK', 'SDM', 'SDA', 'TIK', 'HP', 'QR', 'QRIS',
  'TK', 'RS', 'BNN', 'PMI', 'LINMAS', 'KAMTIBMAS',
  'PKK', 'TP', 'LPM', 'PBB', 'PBB-P2', 'SPPT', 'UMKM', 'KTP', 'KK', 'NIK',
  'SKTM', 'IKD', 'RT', 'RW', 'ASN', 'PNS', 'TNI', 'POLRI', 'APBD', 'RKPD',
  'OPD', 'SOP', 'PAUD', 'SD', 'SMP', 'SMA', 'SMK', 'RSUD', 'BPJS', 'PKH',
  'BLT', 'DBD', 'CCTV', 'GPS', 'WIB', 'HUT', 'RI', 'NKRI', 'DPRD', 'WA',
  'IG', 'PDF', 'BBM', 'MTQ', 'STQ', 'PHBI', 'K3', 'P3K', 'KUA', 'BUMN',
  'BUMD', 'SI-MANGGA', 'PPKM', 'BKM', 'UP2K', 'BKB', 'BKR', 'BKL', 'PIK-R',
  // Angka Romawi Lingkungan I s.d. XXIV
  ...ROMAN_NUMERALS_24,
]);

function formatJudulSegment(
  origSegment: string,
  isFirstToken: boolean,
  isAllCapsInput: boolean
): string {
  if (!origSegment) return '';
  const lower = origSegment.toLowerCase();
  const upper = origSegment.toUpperCase();

  // 1. Kamus singkatan resmi & angka Romawi I–XXIV
  if (JUDUL_UPPERCASE_ABBR_SET.has(upper)) {
    return upper;
  }

  // 2. Deteksi akronim otomatis tanpa kamus: 2–5 huruf murni alfabet tanpa vokal (a, i, u, e, o)
  if (/^[a-z]{2,5}$/.test(lower) && !/[aiueo]/.test(lower)) {
    return upper;
  }

  // 3. Jika teks input campuran (bukan ALL CAPS), pertahankan kata 2–6 huruf yang sengaja diketik KAPITAL
  if (
    !isAllCapsInput &&
    /^[A-Z]{2,6}$/.test(origSegment) &&
    !JUDUL_CONJUNCTION_LOWERCASE_SET.has(lower)
  ) {
    return origSegment;
  }

  // 4. Kata hubung/depan di tengah kalimat tetap huruf kecil
  if (!isFirstToken && JUDUL_CONJUNCTION_LOWERCASE_SET.has(lower)) {
    return lower;
  }

  // 5. Proper Case standar
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Helper bersama untuk memformat judul kegiatan (Kegiatan Lurah & Galeri Kegiatan):
 * - Proper Case seragam meski input HURUF BESAR SEMUA atau huruf kecil semua.
 * - Kata hubung/depan di tengah kalimat tetap huruf kecil.
 * - Seluruh akronim resmi, kata 2–5 huruf tanpa vokal, & angka Romawi I–XXIV otomatis KAPITAL,
 *   termasuk bila menempel tanda baca seperti `(lpju)`, `pbb-p2`, `rt/rw`.
 */
export function formatJudulKegiatan(text: string): string {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';

  const hasLetters = /[a-zA-Z]/.test(trimmed);
  const isAllCapsInput =
    hasLetters && trimmed === trimmed.toUpperCase() && trimmed !== trimmed.toLowerCase();

  const tokens = trimmed.split(/\s+/);
  return tokens
    .map((origToken, idx) => {
      const m = /^([("'[{<«]+)?(.*?)([)"'\]}>».,:;!?]+)?$/.exec(origToken);
      const lead = m?.[1] || '';
      const origCore = m?.[2] || '';
      const trail = m?.[3] || '';
      if (!origCore) return origToken;

      const upperCore = origCore.toUpperCase();
      if (JUDUL_UPPERCASE_ABBR_SET.has(upperCore)) {
        return `${lead}${upperCore}${trail}`;
      }

      // Tangani kata berstrip atau bergaris miring (mis. gotong-royong, pbb-p2, rt/rw, (lpju))
      if (/[-/]/.test(origCore)) {
        const parts = origCore.split(/([-/])/).map((part) => {
          if (part === '-' || part === '/') return part;
          const partMatch = /^([("'[{]+)?(.*?)([)"'\]}.,:;!?]+)?$/.exec(part);
          const pLead = partMatch?.[1] || '';
          const pCore = partMatch?.[2] || '';
          const pTrail = partMatch?.[3] || '';
          if (!pCore) return part;
          return `${pLead}${formatJudulSegment(pCore, true, isAllCapsInput)}${pTrail}`;
        });
        return `${lead}${parts.join('')}${trail}`;
      }

      const formatted = formatJudulSegment(origCore, idx === 0, isAllCapsInput);
      return `${lead}${formatted}${trail}`;
    })
    .join(' ');
}
