/**
 * imageCompressor.ts
 * Utilitas kompresi gambar otomatis sisi klien menggunakan HTML5 Canvas
 * Mengoptimalkan foto KK, KTP, PBB, Surat Pengantar & Foto Aduan agar tajam namun berukuran ringan (<= 120KB)
 * Mendukung pemanggilan model legacy (string dataUrl) dan model struktural (CompressionResult),
 * serta membersihkan buffer Canvas secara eksplisit agar terbebas dari Out of Memory (OOM).
 */

import { FotoDokumentasi } from '../types';

export interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  targetMaxKb?: number;
}

export interface CompressionResult {
  base64: string;
  originalSizeKb: number;
  compressedSizeKb: number;
}

function releaseCanvasMemory(canvas: HTMLCanvasElement, img?: HTMLImageElement) {
  try {
    canvas.width = 0;
    canvas.height = 0;
    if (img) {
      img.onload = null;
      img.onerror = null;
      img.src = '';
    }
  } catch {
    // ignore cleanup errors
  }
}

// Function Overload 1: Return structured object when options object is provided
export function compressImageFile(
  file: File,
  options: CompressionOptions
): Promise<CompressionResult>;

// Function Overload 2: Return plain string when maxDimension / quality numbers or no options are provided
export function compressImageFile(
  file: File,
  maxDimension?: number,
  quality?: number
): Promise<string>;

// Implementation
export async function compressImageFile(
  file: File,
  param2?: number | CompressionOptions,
  param3?: number
): Promise<string | CompressionResult> {
  const isOptionsObject = typeof param2 === 'object' && param2 !== null;

  const maxWidth = isOptionsObject
    ? param2.maxWidth ?? 1200
    : typeof param2 === 'number'
    ? param2
    : 1200;

  const maxHeight = isOptionsObject
    ? param2.maxHeight ?? 1200
    : typeof param2 === 'number'
    ? param2
    : 1200;

  const quality = isOptionsObject
    ? param2.quality ?? 0.72
    : typeof param3 === 'number'
    ? param3
    : 0.72;

  const targetMaxKb = isOptionsObject ? param2.targetMaxKb ?? 150 : 250;
  const originalSizeKb = Math.round(file.size / 1024);

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => {
        img.src = '';
        reject(new Error('Format gambar tidak didukung'));
      };
      img.onload = () => {
        const canvas = document.createElement('canvas');
        try {
          let width = img.width;
          let height = img.height;

          // Resize proportional if larger than bounds
          if (width > maxWidth || height > maxHeight) {
            if (width / height > maxWidth / maxHeight) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            } else {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            releaseCanvasMemory(canvas, img);
            return reject(new Error('Gagal menginisialisasi Canvas 2D'));
          }

          // Draw with white background in case of PNG with transparency
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let currentQuality = quality;
          let base64 = canvas.toDataURL('image/jpeg', currentQuality);

          // Calculate size from base64 string
          let sizeKb = Math.round((base64.length * 3) / 4 / 1024);

          // Iterative reduction if still above target
          if (sizeKb > targetMaxKb && currentQuality > 0.4) {
            currentQuality = 0.55;
            base64 = canvas.toDataURL('image/jpeg', currentQuality);
            sizeKb = Math.round((base64.length * 3) / 4 / 1024);
          }

          releaseCanvasMemory(canvas, img);

          if (isOptionsObject) {
            resolve({
              base64,
              originalSizeKb,
              compressedSizeKb: sizeKb,
            });
          } else {
            resolve(base64);
          }
        } catch (err) {
          releaseCanvasMemory(canvas, img);
          reject(err);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Memastikan dataUrl base64 gambar tetap berukuran ringkas di bawah dimensi maksimal
 */
export async function ensureCompactDataUrl(
  dataUrl: string,
  maxDimension: number = 720,
  quality: number = 0.5
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      try {
        let width = img.width;
        let height = img.height;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          releaseCanvasMemory(canvas, img);
          return resolve(dataUrl);
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const result = canvas.toDataURL('image/jpeg', quality);
        releaseCanvasMemory(canvas, img);
        resolve(result);
      } catch {
        releaseCanvasMemory(canvas, img);
        resolve(dataUrl);
      }
    };
    img.onerror = () => {
      img.src = '';
      resolve(dataUrl);
    };
    img.src = dataUrl;
  });
}

/**
 * Kompresi array atau FileList foto secara serial untuk mencegah lonjakan memori (OOM) pada HP
 */
export async function compressMultipleFiles(
  files: FileList | File[],
  maxDimension: number = 960,
  quality: number = 0.65,
  kategori: string = 'umum'
): Promise<FotoDokumentasi[]> {
  const fileArray = Array.from(files);
  const results: FotoDokumentasi[] = [];
  for (let i = 0; i < fileArray.length; i++) {
    const f = fileArray[i];
    try {
      const url = await compressImageFile(f, maxDimension, quality);
      if (url) {
        results.push({
          id: `foto_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          url,
          name: f.name || `foto_${i + 1}.jpg`,
          namaFile: f.name || `foto_${i + 1}.jpg`,
          timestamp: new Date().toISOString(),
          kategori,
          keterangan: '',
        });
      }
    } catch {
      // skip invalid image
    }
  }
  return results;
}
