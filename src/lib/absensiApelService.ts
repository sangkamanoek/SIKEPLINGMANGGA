import {
  collection,
  deleteField,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  updateDoc,
} from 'firebase/firestore';

import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import { cleanFirestoreData } from './firestoreService';
import { resilientSetDoc } from './firestoreWriteQueue';
import { saveSingleReportToIndexedDB } from './indexedDbStorage';
import { kirimNotifTelegram } from '../utils/notifTelegram';
import {
  AbsensiApelEntry,
  AbsensiApelHarian,
  LaporanHarianItem,
  StatusApelPagi,
} from '../types';
import {
  KEPLING_ACCOUNTS,
  ROMAN_NUMERALS,
  getEffectiveProfile,
} from '../data/keplingList';
import {
  formatHariTanggalIndonesia,
  getEffectiveKeplingList,
  getMonthRangeFromYm,
  getWeekRangeFromIso,
  parseIsoLocal,
} from './absensiAgendaService';

export const APEL_PAGI_STORAGE_KEY = 'sikepling_absensi_apel_pagi_v1';
export const APEL_PAGI_COLLECTION = 'absensi_apel_pagi';

export const STATUS_APEL_OPTIONS: StatusApelPagi[] = [
  'Hadir',
  'Terlambat',
  'Izin',
  'Sakit',
  'Alpa',
];

/**
 * Skor disiplin per status Apel Pagi (skala 0..1):
 * Hadir tepat waktu = 1.0 (100%)
 * Terlambat = 0.6 (60%)
 * Izin / Sakit = 0.5 (50% - keterangan sah)
 * Alpa / Tanpa Keterangan = 0 (0%) + Penalti langsung Poin Capaian Target (IKKT)
 */
export const PENALTI_POIN_APEL_ALPA = 3.0;
export const PENALTI_POIN_AGENDA_ALPHA = 1.5;

export const getApelStatusScore = (status: StatusApelPagi | string | undefined): number => {
  if (status === 'Hadir') return 1;
  if (status === 'Terlambat') return 0.6;
  if (status === 'Izin' || status === 'Sakit') return 0.5;
  if (status === 'Alpa') return 0;
  return 1;
};

/**
 * Menghitung total pengurangan Poin Capaian Target (IKKT 0-100) akibat
 * ketidakhadiran tanpa keterangan (Alpa Apel Pagi & Tidak Hadir Agenda/Kegiatan).
 * Status Izin dan Sakit yang sah tidak dikenakan pengurangan poin langsung.
 */
export const calculatePenaltiTanpaKeterangan = (
  apelAlpa: number,
  kegiatanTidakHadirTanpaKeterangan: number = 0
): {
  penaltiApelAlpa: number;
  penaltiAgendaAlpha: number;
  totalPenalti: number;
} => {
  const safeApelAlpa = Math.max(0, Number(apelAlpa || 0));
  const safeAgendaAlpha = Math.max(0, Number(kegiatanTidakHadirTanpaKeterangan || 0));
  const penaltiApelAlpa = Number((safeApelAlpa * PENALTI_POIN_APEL_ALPA).toFixed(1));
  const penaltiAgendaAlpha = Number((safeAgendaAlpha * PENALTI_POIN_AGENDA_ALPHA).toFixed(1));
  const totalPenalti = Number((penaltiApelAlpa + penaltiAgendaAlpha).toFixed(1));
  return {
    penaltiApelAlpa,
    penaltiAgendaAlpha,
    totalPenalti,
  };
};

export const buildDefaultApelEntries = (
  defaultStatus: StatusApelPagi = 'Hadir'
): Record<string, AbsensiApelEntry> => {
  const map: Record<string, AbsensiApelEntry> = {};
  getEffectiveKeplingList().forEach((k) => {
    map[k.keplingId] = {
      keplingId: k.keplingId,
      nomorLingkungan: k.nomorLingkungan,
      namaKepling: k.namaKepling,
      jabatan: k.jabatan,
      status: defaultStatus,
      jamHadir: defaultStatus === 'Hadir' ? '07:45 WIB' : '',
      catatan: '',
    };
  });
  return map;
};

export const buildMergedApelEntries = (
  existing?: AbsensiApelHarian | null,
  fallbackStatus: StatusApelPagi = 'Hadir'
): Record<string, AbsensiApelEntry> => {
  const base = buildDefaultApelEntries(fallbackStatus);
  if (!existing || !existing.entries) return base;

  Object.keys(base).forEach((kId) => {
    const saved = existing.entries[kId];
    if (saved) {
      base[kId] = {
        ...base[kId],
        status: saved.status || fallbackStatus,
        jamHadir: saved.jamHadir || '',
        catatan: saved.catatan || '',
      };
    }
  });
  return base;
};

let memoryAbsensiApelList: AbsensiApelHarian[] = [];

export const getLocalAbsensiApelList = (): AbsensiApelHarian[] => {
  return memoryAbsensiApelList
    .filter((x) => x && x.id && x.tanggal)
    .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));
};

export const fetchAbsensiApelFromFirestore = async (): Promise<AbsensiApelHarian[]> => {
  const local = getLocalAbsensiApelList();
  if (!db || isFirestoreQuotaCooldownActive()) return local;

  try {
    const colRef = collection(db, APEL_PAGI_COLLECTION);
    let snap;
    try {
      snap = await getDocsFromServer(colRef);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snap = await getDocs(colRef);
    }

    const list: AbsensiApelHarian[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as AbsensiApelHarian;
      if (d && docSnap.id && d.tanggal) {
        list.push({ ...d, id: docSnap.id });
      }
    });

    list.sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));

    if (list.length > 0 || !snap.metadata.fromCache) {
      memoryAbsensiApelList = list;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('absensi-apel-updated'));
      }
      return list;
    }
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.warn('fetchAbsensiApelFromFirestore warn:', err);
    }
  }

  return local;
};

export const subscribeAbsensiApelFromFirestore = (
  cb: (items: AbsensiApelHarian[]) => void
) => {
  const initialLocal = getLocalAbsensiApelList();
  if (initialLocal.length > 0) {
    cb(initialLocal);
  }

  if (!db || isFirestoreQuotaCooldownActive()) {
    if (initialLocal.length === 0) cb([]);
    return () => {};
  }

  let isActive = true;
  let receivedServer = false;
  let fallbackTimer: any = null;

  try {
    const q = query(collection(db, APEL_PAGI_COLLECTION));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        if (!isActive) return;
        const list: AbsensiApelHarian[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as AbsensiApelHarian;
          if (d && docSnap.id && d.tanggal) {
            list.push({ ...d, id: docSnap.id });
          }
        });
        list.sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));

        if (!snapshot.metadata.fromCache) {
          receivedServer = true;
          memoryAbsensiApelList = list;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('absensi-apel-updated'));
          }
          cb(list);
        } else if (list.length > 0) {
          memoryAbsensiApelList = list;
          cb(list);
        }
      },
      (err) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
          isActive = false;
          if (fallbackTimer) clearTimeout(fallbackTimer);
          try {
            unsub();
          } catch {}
          return;
        }
        if (!isFirestoreQuotaCooldownActive()) {
          fetchAbsensiApelFromFirestore().then((items) => {
            if (isActive) cb(items);
          });
        }
      }
    );

    fallbackTimer = setTimeout(() => {
      if (isActive && !receivedServer && !isFirestoreQuotaCooldownActive()) {
        fetchAbsensiApelFromFirestore().then((items) => {
          if (isActive && !receivedServer) cb(items);
        });
      }
    }, 4500);

    return () => {
      isActive = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      try {
        unsub();
      } catch {}
    };
  } catch {
    cb(initialLocal);
    return () => {};
  }
};

const HARI_APEL_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export const buildApelAttendanceReportId = (
  tanggal: string,
  nomorLingkungan: number
): string => {
  const cleanDate = String(tanggal || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `lap_ap_${cleanDate}_lk${nomorLingkungan}`;
};

/**
 * Otomatis mencatat seluruh status kehadiran Apel Pagi (HADIR, TERLAMBAT, IZIN, SAKIT, ALPA)
 * yang telah dikonfirmasi/disimpan oleh Admin ke dalam Laporan Harian Kepling
 * (Firestore `reports`, IndexedDB, LocalStorage).
 */
export const syncAbsensiApelToLaporanHarian = async (
  record: AbsensiApelHarian
): Promise<{
  syncedHadir: number;
  syncedTerlambat: number;
  syncedIzin: number;
  syncedSakit: number;
  syncedAlpa: number;
  totalSynced: number;
}> => {
  const LAPORAN_STORAGE_KEY = 'kepling_local_laporan_history_v2';
  const nowIso = new Date().toISOString();
  const parsedDate = parseIsoLocal(record.tanggal);
  const hari = HARI_APEL_ID[parsedDate.getDay()] || 'Senin';
  const formattedTanggal = formatHariTanggalIndonesia(record.tanggal);

  const apelTagPrefix = '[Absensi Apel Pagi]';
  const apelTitleMarker = 'Apel Pagi Kelurahan';
  const waktuApel = record.waktuApel || '07.30 - 08.00 WIB';
  const lokasiApel = record.lokasi || 'Halaman Kantor Lurah Mangga';

  const upsertedReports: LaporanHarianItem[] = [];
  const upsertedKeplingIds: string[] = [];

  let syncedHadir = 0;
  let syncedTerlambat = 0;
  let syncedIzin = 0;
  let syncedSakit = 0;
  let syncedAlpa = 0;

  const getStatusUpper = (status: StatusApelPagi | string | undefined): string => {
    if (status === 'Terlambat') return 'TERLAMBAT';
    if (status === 'Izin') return 'IZIN';
    if (status === 'Sakit') return 'SAKIT';
    if (status === 'Alpa') return 'ALPA';
    return 'HADIR';
  };

  const entries = Object.values(record.entries || {});

  for (const entry of entries) {
    if (!entry || !entry.nomorLingkungan) continue;
    const reportId = buildApelAttendanceReportId(record.tanggal, entry.nomorLingkungan);
    const acc = KEPLING_ACCOUNTS.find(
      (k) => k.nomorLingkungan === entry.nomorLingkungan || k.id === entry.keplingId
    );
    const profile = acc ? getEffectiveProfile(acc) : null;
    const roman = ROMAN_NUMERALS[entry.nomorLingkungan - 1] || String(entry.nomorLingkungan);
    const resolvedKeplingId = acc?.id || entry.keplingId || `kepling_${entry.nomorLingkungan}`;

    const status = entry.status || 'Hadir';
    const statusUpper = getStatusUpper(status);
    if (status === 'Hadir') syncedHadir += 1;
    else if (status === 'Terlambat') syncedTerlambat += 1;
    else if (status === 'Izin') syncedIzin += 1;
    else if (status === 'Sakit') syncedSakit += 1;
    else if (status === 'Alpa') syncedAlpa += 1;

    const jamSuffix =
      (status === 'Hadir' || status === 'Terlambat') && entry.jamHadir?.trim()
        ? ` • Pukul ${entry.jamHadir.trim()}`
        : '';

    const apelDetailText = `${apelTagPrefix} ${statusUpper}: ${apelTitleMarker} (${waktuApel}${jamSuffix}) di ${lokasiApel}${
      entry.catatan?.trim() ? ` — ${entry.catatan.trim()}` : ''
    }`;

    const reportItem: LaporanHarianItem = {
      id: reportId,
      keplingId: resolvedKeplingId,
      lingkungan: acc?.lingkungan || `Lingkungan ${roman}`,
      namaKepling: profile?.nama || acc?.nama || entry.namaKepling,
      jabatan: acc?.jabatan || entry.jabatan || `Kepala Lingkungan ${roman}`,
      kelurahan: 'Kelurahan Mangga',
      kecamatan: 'Kecamatan Medan Tuntungan',
      hari,
      tanggal: record.tanggal,
      tanggalLaporan: record.tanggal,
      kinerja: {
        opsirPbbWp: 0,
        perlinsosKk: 0,
        ikdOrang: 0,
        bpjsKetenagakerjaanOrang: 0,
        kegiatanLainnya: apelDetailText,
      },
      jumlahDokumentasi: 0,
      dokumentasiFoto: [],
      petugasNama: record.diinputOlehNama || 'Admin Kelurahan',
      petugasRole: record.diinputOlehRole || 'super_admin',
      uraianTugas: `Absensi Apel Pagi (${statusUpper}): ${formattedTanggal}`,
      catatanUmum: entry.catatan?.trim()
        ? `Catatan Apel Pagi (${statusUpper}): ${entry.catatan.trim()}`
        : `Tercatat otomatis dari Absensi Apel Pagi (Status: ${statusUpper}, dikonfirmasi oleh ${
            record.diinputOlehNama || 'Admin Kelurahan'
          }).`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    upsertedReports.push(reportItem);
    upsertedKeplingIds.push(resolvedKeplingId);
  }

  // Reports are updated via event dispatch and Firestore below (no localStorage mirror)

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('sikepling-reports-updated', {
        detail: {
          upsertedReports,
          deletedIds: [],
          deletedKeplingIds: upsertedKeplingIds,
          stripDate: record.tanggal,
          stripPrefix: apelTagPrefix,
          stripAgendaName: apelTitleMarker,
        },
      })
    );
  }

  const BATCH_SIZE = 6;
  for (let i = 0; i < upsertedReports.length; i += BATCH_SIZE) {
    const chunk = upsertedReports.slice(i, i + BATCH_SIZE);
    await Promise.all(
      chunk.map(async (item) => {
        await saveSingleReportToIndexedDB(item).catch(() => {});
        const cleaned = cleanFirestoreData(item);
        await resilientSetDoc('reports', item.id, cleaned, { merge: true }).catch(() => {});
      })
    );
  }

  return {
    syncedHadir,
    syncedTerlambat,
    syncedIzin,
    syncedSakit,
    syncedAlpa,
    totalSynced: upsertedReports.length,
  };
};

const EMPTY_MEDIA_OR_GPS_KEYS = new Set([
  'foto',
  'fotoUrl',
  'fotoSelfie',
  'fotoAbsen',
  'fotoAbsensi',
  'fotoKehadiran',
  'fotoKehadiranUrl',
  'fotoApel',
  'fotoKegiatan',
  'dokumentasiFoto',
  'photo',
  'photoUrl',
  'selfie',
  'selfieUrl',
  'buktiFoto',
  'lampiranFoto',
  'gps',
  'lokasiGps',
  'koordinat',
  'lat',
  'lng',
  'latitude',
  'longitude',
  'accuracy',
]);

/**
 * Bersihkan payload absensi secara rekursif:
 * - Hapus seluruh key bernilai `undefined`
 * - Hapus key foto / GPS yang bernilai `undefined`, `null`, string kosong, atau array kosong
 * agar simpan absensi langsung oleh Lurah tanpa foto selalu valid di Firestore.
 */
export const sanitizeAbsensiFirestorePayload = <T>(input: T): T => {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input
      .filter((item) => item !== undefined)
      .map((item) => (typeof item === 'object' && item !== null ? sanitizeAbsensiFirestorePayload(item) : item)) as unknown as T;
  }
  if (typeof input !== 'object') return input;

  const result: Record<string, any> = {};
  for (const [key, rawVal] of Object.entries(input as Record<string, any>)) {
    if (rawVal === undefined) continue;
    if (EMPTY_MEDIA_OR_GPS_KEYS.has(key)) {
      if (
        rawVal === null ||
        (typeof rawVal === 'string' && rawVal.trim() === '') ||
        (Array.isArray(rawVal) && rawVal.length === 0)
      ) {
        continue;
      }
    }
    if (rawVal !== null && typeof rawVal === 'object') {
      result[key] = sanitizeAbsensiFirestorePayload(rawVal);
    } else {
      result[key] = rawVal;
    }
  }
  return result as T;
};

export const formatFirestoreErrorDetail = (err: any, fallback: string): string => {
  const code = typeof err?.code === 'string' && err.code.trim() ? err.code.trim() : '';
  const rawMessage =
    typeof err?.message === 'string' && err.message.trim() ? err.message.trim() : fallback;
  if (code && !rawMessage.includes(code)) {
    return `[${code}] ${rawMessage}`;
  }
  return rawMessage || fallback;
};

export const saveAbsensiApelRecord = async (
  record: AbsensiApelHarian
): Promise<{
  ok: boolean;
  syncedHadir: number;
  syncedTerlambat: number;
  syncedIzin: number;
  syncedSakit: number;
  syncedAlpa: number;
  totalSynced: number;
}> => {
  const current = getLocalAbsensiApelList();
  const nowIso = new Date().toISOString();
  const cleanTanggal = String(record.tanggal || '').trim().slice(0, 20);
  const targetId = String(record.id || `apel_${cleanTanggal}`).trim().slice(0, 120);
  const existing = current.find((x) => x.id === targetId || x.tanggal === cleanTanggal);

  const sanitizedEntries: Record<string, AbsensiApelEntry> = {};
  Object.entries(record.entries || {}).forEach(([kId, entry]) => {
    if (!entry) return;
    sanitizedEntries[kId] = sanitizeAbsensiFirestorePayload({
      keplingId: entry.keplingId || kId,
      nomorLingkungan: Number(entry.nomorLingkungan || 0),
      namaKepling: String(entry.namaKepling || '').trim(),
      jabatan: String(entry.jabatan || '').trim(),
      status: entry.status || 'Hadir',
      jamHadir: typeof entry.jamHadir === 'string' ? entry.jamHadir : '',
      catatan: typeof entry.catatan === 'string' ? entry.catatan : '',
    });
  });

  const payload: AbsensiApelHarian = sanitizeAbsensiFirestorePayload({
    id: targetId,
    tanggal: cleanTanggal,
    waktuApel: (record.waktuApel || '').trim() || '07.30 - 08.00 WIB',
    lokasi: (record.lokasi || '').trim() || 'Halaman Kantor Lurah Mangga',
    entries: sanitizedEntries,
    diinputOlehNama: String(record.diinputOlehNama || '').trim() || 'Admin Kelurahan',
    diinputOlehRole: String(record.diinputOlehRole || '').trim() || 'super_admin',
    createdAt: existing?.createdAt || record.createdAt || nowIso,
    updatedAt: nowIso,
  });

  const cleaned = cleanFirestoreData(payload);
  // Tulis ke Firestore terlebih dahulu agar error asli dari Firestore langsung tertangkap di catch UI
  const res = await resilientSetDoc(APEL_PAGI_COLLECTION, payload.id, cleaned, { merge: true });

  if ((res.synced || res.queued) && !existing) {
    const entriesList = Object.values(sanitizedEntries);
    const countStatus = (s: string) => entriesList.filter((e) => e.status === s).length;
    kirimNotifTelegram({
      judul: '🫡 Absensi Apel Pagi Baru',
      pengirim: payload.diinputOlehNama || 'Admin Kelurahan',
      lingkungan: payload.lokasi || 'Halaman Kantor Lurah Mangga',
      kategori: 'Apel Pagi',
      ringkasan: `[${payload.tanggal} · ${payload.waktuApel}] Hadir: ${countStatus('Hadir')}, Terlambat: ${countStatus('Terlambat')}, Izin: ${countStatus('Izin')}, Sakit: ${countStatus('Sakit')}, Alpa: ${countStatus('Alpa')}`,
    });
  }

  const updated = existing
    ? current.map((x) => (x.id === payload.id ? payload : x))
    : [payload, ...current];
  updated.sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));
  memoryAbsensiApelList = updated;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('absensi-apel-updated'));
  }

  const syncStats = await syncAbsensiApelToLaporanHarian(payload).catch(() => ({
    syncedHadir: 0,
    syncedTerlambat: 0,
    syncedIzin: 0,
    syncedSakit: 0,
    syncedAlpa: 0,
    totalSynced: 0,
  }));

  return {
    ok: res.synced || res.queued,
    ...syncStats,
  };
};

// =========================================================================
// PEMBERSIHAN FOTO ABSENSI LAMA (KHUSUS LURAH / SUPER_ADMIN)
// Hanya menghapus field foto via updateDoc + deleteField(); dokumen riwayat & skor utuh 100%
// =========================================================================

const PHOTO_FIELD_EXACT_LOWER = new Set([
  'foto',
  'fotourl',
  'fotoselfie',
  'fotoabsen',
  'fotoabsensi',
  'fotokehadiran',
  'fotokehadiranurl',
  'fotoapel',
  'fotokegiatan',
  'dokumentasifoto',
  'photo',
  'photourl',
  'selfie',
  'selfieurl',
  'image',
  'imageurl',
  'buktifoto',
  'lampiranfoto',
]);

const isPhotoFieldName = (key: string): boolean => {
  const lower = key.trim().toLowerCase();
  if (!lower) return false;
  if (lower.startsWith('jumlah') || lower.startsWith('total') || lower.startsWith('count')) {
    return false;
  }
  if (PHOTO_FIELD_EXACT_LOWER.has(lower)) return true;
  return (
    lower.includes('foto') ||
    lower.includes('selfie') ||
    lower.includes('photo')
  );
};

const hasActualPhotoValue = (val: unknown): boolean => {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === 'object') return Object.keys(val as Record<string, unknown>).length > 0;
  return false;
};

export interface OldAttendancePhotoDocTarget {
  collectionName: 'absensi_apel_pagi' | 'absensi_agenda_kepling';
  docId: string;
  fieldPathsToDelete: string[];
  photoCountInDoc: number;
  detectedFieldNames: string[];
  needsIdBackfill: boolean;
}

export interface OldAttendancePhotoScanResult {
  targets: OldAttendancePhotoDocTarget[];
  totalDocsScanned: number;
  apelDocsWithPhoto: number;
  agendaDocsWithPhoto: number;
  totalPhotoFields: number;
  uniqueFieldNames: string[];
}

export const scanOldAbsensiPhotos = async (): Promise<OldAttendancePhotoScanResult> => {
  if (!db) {
    throw Object.assign(new Error('Koneksi Cloud Firestore belum tersedia.'), {
      code: 'firestore-unavailable',
    });
  }

  const collectionsToScan: Array<'absensi_apel_pagi' | 'absensi_agenda_kepling'> = [
    APEL_PAGI_COLLECTION,
    'absensi_agenda_kepling',
  ];

  const targets: OldAttendancePhotoDocTarget[] = [];
  let totalDocsScanned = 0;
  let apelDocsWithPhoto = 0;
  let agendaDocsWithPhoto = 0;
  let totalPhotoFields = 0;
  const fieldNameSet = new Set<string>();

  for (const colName of collectionsToScan) {
    const snap = await getDocs(collection(db, colName));
    snap.forEach((docSnap) => {
      totalDocsScanned += 1;
      const data = (docSnap.data() || {}) as Record<string, any>;
      const fieldPaths: string[] = [];
      const docFieldNames = new Set<string>();
      let photoCountInDoc = 0;

      // 1. Cek field foto tingkat atas dokumen
      Object.entries(data).forEach(([key, val]) => {
        if (isPhotoFieldName(key) && hasActualPhotoValue(val)) {
          fieldPaths.push(key);
          docFieldNames.add(key);
          fieldNameSet.add(key);
          photoCountInDoc += Array.isArray(val) ? Math.max(1, val.length) : 1;
        }
      });

      // 2. Cek field foto di dalam map `entries.{keplingId}` (jika ada)
      if (data.entries && typeof data.entries === 'object' && !Array.isArray(data.entries)) {
        Object.entries(data.entries as Record<string, any>).forEach(([entryKey, entryVal]) => {
          if (!entryVal || typeof entryVal !== 'object' || Array.isArray(entryVal)) return;
          // Hindari key yang mengandung titik agar dot-notation Firestore aman
          if (entryKey.includes('.')) return;
          Object.entries(entryVal as Record<string, any>).forEach(([subKey, subVal]) => {
            if (isPhotoFieldName(subKey) && hasActualPhotoValue(subVal)) {
              fieldPaths.push(`entries.${entryKey}.${subKey}`);
              docFieldNames.add(`entries.*.${subKey}`);
              fieldNameSet.add(subKey);
              photoCountInDoc += Array.isArray(subVal) ? Math.max(1, subVal.length) : 1;
            }
          });
        });
      }

      if (fieldPaths.length > 0) {
        targets.push({
          collectionName: colName,
          docId: docSnap.id,
          fieldPathsToDelete: fieldPaths,
          photoCountInDoc,
          detectedFieldNames: Array.from(docFieldNames),
          needsIdBackfill: typeof data.id !== 'string' || data.id.trim().length === 0,
        });
        totalPhotoFields += photoCountInDoc;
        if (colName === APEL_PAGI_COLLECTION) apelDocsWithPhoto += 1;
        else agendaDocsWithPhoto += 1;
      }
    });
  }

  return {
    targets,
    totalDocsScanned,
    apelDocsWithPhoto,
    agendaDocsWithPhoto,
    totalPhotoFields,
    uniqueFieldNames: Array.from(fieldNameSet),
  };
};

export interface CleanOldAbsensiPhotosResult {
  totalTargets: number;
  cleanedDocs: number;
  cleanedPhotoFields: number;
  failedDocs: Array<{ collectionName: string; docId: string; error: string }>;
}

/**
 * Hapus HANYA field foto pada dokumen yang dipilih secara bertahap (sequential)
 * menggunakan updateDoc + deleteField(). Dokumen kehadiran, nama, tanggal, status, dan skor tetap utuh 100%.
 */
export const cleanOldAbsensiPhotos = async (
  targets: OldAttendancePhotoDocTarget[],
  onProgress?: (current: number, total: number, currentTarget: OldAttendancePhotoDocTarget) => void
): Promise<CleanOldAbsensiPhotosResult> => {
  if (!db) {
    throw Object.assign(new Error('Koneksi Cloud Firestore belum tersedia.'), {
      code: 'firestore-unavailable',
    });
  }

  let cleanedDocs = 0;
  let cleanedPhotoFields = 0;
  const failedDocs: Array<{ collectionName: string; docId: string; error: string }> = [];
  const total = targets.length;

  for (let i = 0; i < total; i++) {
    const target = targets[i];
    if (onProgress) {
      onProgress(i + 1, total, target);
    }

    try {
      const updatePayload: Record<string, any> = {};
      target.fieldPathsToDelete.forEach((path) => {
        updatePayload[path] = deleteField();
      });
      if (target.needsIdBackfill) {
        updatePayload.id = target.docId;
      }

      await updateDoc(doc(db, target.collectionName, target.docId), updatePayload);
      cleanedDocs += 1;
      cleanedPhotoFields += target.photoCountInDoc;
    } catch (err: any) {
      failedDocs.push({
        collectionName: target.collectionName,
        docId: target.docId,
        error: formatFirestoreErrorDetail(err, 'Gagal menghapus field foto pada dokumen absensi.'),
      });
    }
  }

  return {
    totalTargets: total,
    cleanedDocs,
    cleanedPhotoFields,
    failedDocs,
  };
};

export const exportAbsensiApelToExcel = async (
  title: string,
  periodeLabel: string,
  records: AbsensiApelHarian[],
  filename: string
) => {
  const XLSX = await import('xlsx');
  const keplingList = getEffectiveKeplingList();
  const workbook = XLSX.utils.book_new();

  const summaryRows = keplingList.map((k, idx) => {
    let hadir = 0;
    let terlambat = 0;
    let izin = 0;
    let sakit = 0;
    let alpa = 0;
    let scoreSum = 0;

    records.forEach((rec) => {
      const entry =
        rec.entries?.[k.keplingId] ||
        Object.values(rec.entries || {}).find(
          (e) =>
            e.nomorLingkungan === k.nomorLingkungan ||
            e.namaKepling?.trim().toLowerCase() === k.namaKepling.trim().toLowerCase()
        );
      const st: StatusApelPagi = entry?.status || 'Hadir';
      if (st === 'Hadir') hadir += 1;
      else if (st === 'Terlambat') terlambat += 1;
      else if (st === 'Izin') izin += 1;
      else if (st === 'Sakit') sakit += 1;
      else if (st === 'Alpa') alpa += 1;
      scoreSum += getApelStatusScore(st);
    });

    const total = records.length;
    const pct = total > 0 ? ((scoreSum / total) * 100).toFixed(1) : '0.0';
    return {
      'No.': idx + 1,
      'Nama': k.namaKepling,
      'Jabatan': k.jabatan,
      'Total Hari Apel': total,
      'Hadir': hadir,
      'Terlambat': terlambat,
      'Izin': izin,
      'Sakit': sakit,
      'Alpa': alpa,
      'Skor Disiplin Apel (%)': `${pct}%`,
    };
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 26 },
    { wch: 16 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsSummary, 'Rekap Apel Pagi');

  const detailRows: Record<string, any>[] = [];
  records.forEach((rec) => {
    const entries = buildMergedApelEntries(rec, 'Hadir');
    keplingList.forEach((k, idx) => {
      const entry = entries[k.keplingId];
      detailRows.push({
        'Hari / Tanggal': formatHariTanggalIndonesia(rec.tanggal),
        'Waktu Apel': rec.waktuApel || '07.30 - 08.00 WIB',
        'No.': idx + 1,
        'Nama': k.namaKepling,
        'Jabatan': k.jabatan,
        'Status Kehadiran': entry.status,
        'Jam Hadir': entry.jamHadir || '-',
        'Catatan': entry.catatan || '-',
      });
    });
  });

  if (detailRows.length > 0) {
    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    wsDetail['!cols'] = [
      { wch: 24 },
      { wch: 20 },
      { wch: 6 },
      { wch: 28 },
      { wch: 24 },
      { wch: 16 },
      { wch: 14 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(workbook, wsDetail, `Rincian ${title}`.slice(0, 31));
  }

  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
  return { periodeLabel, getWeekRangeFromIso, getMonthRangeFromYm };
};
