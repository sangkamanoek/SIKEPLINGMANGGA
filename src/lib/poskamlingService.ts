import {
  collection,
  doc,
  getDoc,
  getDocs,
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
import {
  LaporanHarianItem,
  LaporanPoskamlingItem,
  StatusKondisiPoskamling,
} from '../types';
import { ROMAN_NUMERALS } from '../data/keplingList';

export const POSKAMLING_COLLECTION = 'laporan_poskamling';
export const POSKAMLING_UPDATED_EVENT = 'poskamling-updated';

/**
 * ID dokumen deterministik: YYYY-MM-DD_LK01 .. YYYY-MM-DD_LK24
 * Menjamin 1 lingkungan hanya memiliki 1 laporan per hari dan aman diperbarui.
 */
export const buildPoskamlingDocId = (tanggal: string, nomorLingkungan: number): string => {
  const cleanDate = String(tanggal || '').trim();
  const safeLk = Math.max(1, Math.min(24, Math.floor(Number(nomorLingkungan) || 1)));
  return `${cleanDate}_LK${String(safeLk).padStart(2, '0')}`;
};

const normalizeStatusKondisi = (val: unknown): StatusKondisiPoskamling => {
  return val === 'Ada Catatan' ? 'Ada Catatan' : 'Terlaksana, Aman & Kondusif';
};

const normalizeDoc = (id: string, raw: Record<string, any>): LaporanPoskamlingItem => {
  const tanggal = typeof raw.tanggal === 'string' ? raw.tanggal.trim() : '';
  const bulan =
    typeof raw.bulan === 'string' && raw.bulan.trim().length >= 7
      ? raw.bulan.trim().slice(0, 7)
      : tanggal.slice(0, 7);
  const lingkungan = Math.max(1, Math.min(24, Number(raw.lingkungan) || 1));

  const diinputOleh =
    typeof raw.diinputOleh === 'string' && raw.diinputOleh.trim()
      ? raw.diinputOleh.trim()
      : '';

  return {
    id,
    tanggal,
    bulan,
    lingkungan,
    namaKepling: typeof raw.namaKepling === 'string' ? raw.namaKepling : '',
    jamRonda: typeof raw.jamRonda === 'string' ? raw.jamRonda : '',
    catatan: typeof raw.catatan === 'string' ? raw.catatan : '',
    statusKondisi: normalizeStatusKondisi(raw.statusKondisi),
    foto: typeof raw.foto === 'string' ? raw.foto : '',
    waktuKirim: typeof raw.waktuKirim === 'string' ? raw.waktuKirim : '',
    ...(diinputOleh ? { diinputOleh } : {}),
  };
};

/**
 * Estimasi ukuran Base64 Data URL dalam KB.
 */
export const estimateBase64Kb = (dataUrl: string): number => {
  if (!dataUrl) return 0;
  return Math.max(1, Math.ceil(dataUrl.length / 1024));
};

/**
 * Kompres foto (File / Blob dari unggah file maupun paste clipboard) ke Base64 WebP
 * menggunakan Canvas murni:
 * - Resize sisi terpanjang maks. 1024 px (jaga rasio)
 * - Kualitas mulai 0.78, turun bertahap -0.08 (min 0.40) hingga Base64 akhir < 120 KB
 * - Bila masih >= 120 KB, kecilkan sisi terpanjang ke 800 px (dengan jaring pengaman 640 / 480 px)
 * - Fallback otomatis ke image/jpeg bila WebP tidak didukung browser
 */
export async function compressPoskamlingPhotoToWebp(
  file: File | Blob,
  targetMaxKb = 119
): Promise<{ dataUrl: string; sizeKb: number }> {
  const maxBytes = Math.min(120 * 1024 - 1, Math.max(32, targetMaxKb) * 1024);

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => {
        img.src = '';
        reject(new Error('Format gambar tidak didukung.'));
      };
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const cleanup = () => {
          try {
            canvas.width = 0;
            canvas.height = 0;
            img.onload = null;
            img.onerror = null;
            img.src = '';
          } catch {}
        };

        try {
          const dimensionSteps = [1024, 800, 640, 480];
          const qualitySteps = [0.78, 0.7, 0.62, 0.54, 0.46, 0.4];
          let bestDataUrl = '';
          let bestBytes = Number.POSITIVE_INFINITY;

          const drawAtDimension = (maxDim: number) => {
            let width = img.naturalWidth || img.width || 1;
            let height = img.naturalHeight || img.height || 1;
            if (width > maxDim || height > maxDim) {
              if (width >= height) {
                height = Math.max(1, Math.round((height * maxDim) / width));
                width = maxDim;
              } else {
                width = Math.max(1, Math.round((width * maxDim) / height));
                height = maxDim;
              }
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Gagal menginisialisasi Canvas 2D.');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
          };

          // Cek dukungan WebP pada browser; fallback ke JPEG bila browser tidak mendukung WebP
          drawAtDimension(dimensionSteps[0]);
          const webpProbe = canvas.toDataURL('image/webp', 0.78);
          const mimeType = webpProbe.startsWith('data:image/webp')
            ? 'image/webp'
            : 'image/jpeg';

          outer: for (let dIdx = 0; dIdx < dimensionSteps.length; dIdx++) {
            if (dIdx > 0) {
              drawAtDimension(dimensionSteps[dIdx]);
            }
            for (const q of qualitySteps) {
              const candidate = canvas.toDataURL(mimeType, q);
              const bytes = candidate.length;
              if (bytes < bestBytes) {
                bestDataUrl = candidate;
                bestBytes = bytes;
              }
              if (bytes <= maxBytes) {
                break outer;
              }
            }
          }

          cleanup();
          const finalSizeKb = Number.isFinite(bestBytes)
            ? Math.max(1, Math.ceil(bestBytes / 1024))
            : 0;
          resolve({
            dataUrl: bestDataUrl,
            sizeKb: finalSizeKb,
          });
        } catch (err) {
          cleanup();
          reject(err);
        }
      };
      img.src = String(event.target?.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Ambil 1 dokumen laporan Poskamling berdasarkan tanggal & nomor lingkungan (1 read).
 */
export async function getPoskamlingByDateAndLingkungan(
  tanggal: string,
  nomorLingkungan: number
): Promise<LaporanPoskamlingItem | null> {
  if (!db || isFirestoreQuotaCooldownActive()) return null;
  const docId = buildPoskamlingDocId(tanggal, nomorLingkungan);
  try {
    const snap = await getDoc(doc(db, POSKAMLING_COLLECTION, docId));
    if (!snap.exists()) return null;
    return normalizeDoc(snap.id, snap.data() as Record<string, any>);
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      return null;
    }
    console.error('[Poskamling] Gagal memuat dokumen:', err);
    throw err;
  }
}

export interface SavePoskamlingInput {
  tanggal: string; // YYYY-MM-DD
  lingkungan: number; // 1 - 24
  namaKepling: string;
  jamRonda?: string;
  catatan?: string;
  statusKondisi: StatusKondisiPoskamling;
  foto?: string;
}

/**
 * Simpan atau perbarui laporan Poskamling harian dengan ID dokumen deterministik.
 * Dijamin tanpa field `undefined`.
 */
export async function savePoskamlingReport(
  input: SavePoskamlingInput
): Promise<LaporanPoskamlingItem> {
  if (!db) {
    throw new Error('Koneksi database belum siap.');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Batas penggunaan harian sementara tercapai. Silakan coba beberapa menit lagi.');
  }

  const tanggal = String(input.tanggal || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    throw new Error('Format tanggal tidak valid.');
  }

  const lingkungan = Math.max(1, Math.min(24, Math.floor(Number(input.lingkungan) || 1)));
  const bulan = tanggal.slice(0, 7);
  const docId = buildPoskamlingDocId(tanggal, lingkungan);
  const waktuKirim = new Date().toISOString();

  const payload = sanitizeFirestorePayload({
    tanggal,
    bulan,
    lingkungan,
    namaKepling: String(input.namaKepling || '').trim(),
    jamRonda: String(input.jamRonda || '').trim(),
    catatan: String(input.catatan || '').trim(),
    statusKondisi: normalizeStatusKondisi(input.statusKondisi),
    foto: typeof input.foto === 'string' ? input.foto : '',
    waktuKirim,
  });

  try {
    await setDoc(doc(db, POSKAMLING_COLLECTION, docId), payload);
    const saved: LaporanPoskamlingItem = {
      id: docId,
      ...payload,
    };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(POSKAMLING_UPDATED_EVENT, { detail: saved }));
    }
    return saved;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      throw new Error('Batas penggunaan harian sementara tercapai. Silakan coba lagi nanti.');
    }
    console.error('[Poskamling] Gagal menyimpan laporan:', err);
    throw err;
  }
}

/**
 * Ambil seluruh laporan Poskamling untuk 1 tanggal tertentu menggunakan getDocs + where('tanggal', '==', ...).
 */
export async function fetchPoskamlingByTanggal(
  tanggal: string
): Promise<LaporanPoskamlingItem[]> {
  if (!db || isFirestoreQuotaCooldownActive() || !tanggal) return [];
  try {
    const q = query(
      collection(db, POSKAMLING_COLLECTION),
      where('tanggal', '==', tanggal.trim())
    );
    const snap = await getDocs(q);
    const list: LaporanPoskamlingItem[] = [];
    snap.forEach((docSnap) => {
      list.push(normalizeDoc(docSnap.id, docSnap.data() as Record<string, any>));
    });
    return list.sort((a, b) => a.lingkungan - b.lingkungan);
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      return [];
    }
    console.error('[Poskamling] Gagal memuat laporan berdasarkan tanggal:', err);
    throw err;
  }
}

/**
 * Ambil seluruh laporan Poskamling untuk 1 bulan (YYYY-MM) menggunakan getDocs + where('bulan', '==', ...).
 */
export async function fetchPoskamlingByBulan(
  bulan: string
): Promise<LaporanPoskamlingItem[]> {
  if (!db || isFirestoreQuotaCooldownActive() || !bulan) return [];
  try {
    const q = query(
      collection(db, POSKAMLING_COLLECTION),
      where('bulan', '==', bulan.trim())
    );
    const snap = await getDocs(q);
    const list: LaporanPoskamlingItem[] = [];
    snap.forEach((docSnap) => {
      list.push(normalizeDoc(docSnap.id, docSnap.data() as Record<string, any>));
    });
    return list.sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.lingkungan - b.lingkungan);
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      return [];
    }
    console.error('[Poskamling] Gagal memuat laporan bulanan:', err);
    throw err;
  }
}

/**
 * Ambil seluruh riwayat laporan Poskamling milik 1 Lingkungan tertentu menggunakan getDocs + where('lingkungan', '==', ...).
 * Digunakan untuk menggabungkan riwayat Poskamling di Arsip Laporan Harian Kepling tanpa duplikasi di Firestore.
 */
export async function fetchPoskamlingByLingkungan(
  nomorLingkungan: number
): Promise<LaporanPoskamlingItem[]> {
  if (!db || isFirestoreQuotaCooldownActive() || !nomorLingkungan) return [];
  const safeLk = Math.max(1, Math.min(24, Math.floor(Number(nomorLingkungan))));
  try {
    const q = query(
      collection(db, POSKAMLING_COLLECTION),
      where('lingkungan', '==', safeLk)
    );
    const snap = await getDocs(q);
    const list: LaporanPoskamlingItem[] = [];
    snap.forEach((docSnap) => {
      list.push(normalizeDoc(docSnap.id, docSnap.data() as Record<string, any>));
    });
    return list.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
      return [];
    }
    console.error('[Poskamling] Gagal memuat riwayat lingkungan:', err);
    return [];
  }
}

const NAMA_HARI_ID = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];

export const getIndonesianDayName = (isoDate: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return NAMA_HARI_ID[dt.getDay()] || '';
};

export const formatWaktuWib = (isoString: string): string => {
  if (!isoString) return '-';
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '-';
    return (
      d.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }) + ' WIB'
    );
  } catch {
    return '-';
  }
};

/**
 * Konversi 1 item `laporan_poskamling` ke bentuk `LaporanHarianItem` secara virtual saat render
 * di Arsip Laporan Harian milik Kepling (tanpa menulis/menggandakan data di Firestore).
 */
export const convertPoskamlingToLaporanHarianItem = (
  item: LaporanPoskamlingItem
): LaporanHarianItem => {
  const roman = ROMAN_NUMERALS[(item.lingkungan || 1) - 1] || String(item.lingkungan);
  const hasPhoto = Boolean(item.foto && item.foto.trim().length > 20);
  return {
    id: `poskamling_${item.id}`,
    keplingId: `kepling_${item.lingkungan}`,
    hari: getIndonesianDayName(item.tanggal) || 'HARIAN',
    tanggal: item.tanggal,
    tanggalLaporan: item.tanggal,
    namaKepling: item.namaKepling || `Kepala Lingkungan ${roman}`,
    jabatan: `Kepala Lingkungan ${roman}`,
    lingkungan: `Lingkungan ${roman}`,
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    kinerja: {
      opsirPbbWp: 0,
      perlinsosKk: 0,
      ikdOrang: 0,
      bpjsKetenagakerjaanOrang: 0,
      poskamlingAdaGiat: true,
      poskamlingStatus: item.statusKondisi,
      poskamlingLokasi: `Poskamling Lingkungan ${roman}`,
      poskamlingJamOperasional: item.jamRonda || '',
      poskamlingKeterangan: item.catatan || '',
    },
    jumlahDokumentasi: hasPhoto ? 1 : 0,
    dokumentasiFoto: hasPhoto
      ? [
          {
            id: `foto_poskamling_${item.id}`,
            url: item.foto,
            name: `Poskamling Lingkungan ${roman} (${item.tanggal})`,
            namaFile: `poskamling_${item.id}.webp`,
            timestamp: item.waktuKirim || new Date().toISOString(),
            kategori: 'poskamling',
            keterangan: item.catatan || item.statusKondisi,
          },
        ]
      : [],
    createdAt: item.waktuKirim || `${item.tanggal}T00:00:00.000Z`,
    updatedAt: item.waktuKirim || `${item.tanggal}T00:00:00.000Z`,
  };
};
