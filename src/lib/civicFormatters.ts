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
