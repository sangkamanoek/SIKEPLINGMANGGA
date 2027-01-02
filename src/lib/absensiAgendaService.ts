import { collection, getDocs, getDocsFromServer, query, onSnapshot } from 'firebase/firestore';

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
  AbsensiAgendaKepling,
  AbsensiKeplingEntry,
  AgendaKelurahanItem,
  LaporanHarianItem,
  StatusKehadiranKepling,
} from '../types';
import {
  KEPLING_ACCOUNTS,
  ROMAN_NUMERALS,
  getEffectiveProfile,
} from '../data/keplingList';

export const ABSENSI_STORAGE_KEY = 'sikepling_absensi_agenda_kepling_v1';
export const ABSENSI_COLLECTION = 'absensi_agenda_kepling';

export const getEffectiveKeplingList = () => {
  return KEPLING_ACCOUNTS.map((acc) => {
    const profile = getEffectiveProfile(acc);
    return {
      keplingId: acc.id,
      nomorLingkungan: acc.nomorLingkungan || 1,
      namaKepling: profile.nama || acc.nama,
      jabatan: acc.jabatan,
    };
  }).sort((a, b) => a.nomorLingkungan - b.nomorLingkungan);
};

export const buildDefaultAbsensiEntries = (
  defaultStatus: StatusKehadiranKepling = 'Hadir'
): Record<string, AbsensiKeplingEntry> => {
  const map: Record<string, AbsensiKeplingEntry> = {};
  getEffectiveKeplingList().forEach((k) => {
    map[k.keplingId] = {
      keplingId: k.keplingId,
      nomorLingkungan: k.nomorLingkungan,
      namaKepling: k.namaKepling,
      jabatan: k.jabatan,
      status: defaultStatus,
      catatan: '',
    };
  });
  return map;
};

export const buildMergedEntriesForAgenda = (
  existing?: AbsensiAgendaKepling | null,
  fallbackStatus: StatusKehadiranKepling = 'Hadir'
): Record<string, AbsensiKeplingEntry> => {
  const base = buildDefaultAbsensiEntries(fallbackStatus);
  if (!existing || !existing.entries) return base;

  Object.keys(base).forEach((kId) => {
    const saved = existing.entries[kId];
    if (saved) {
      base[kId] = {
        ...base[kId],
        status: saved.status || fallbackStatus,
        catatan: saved.catatan || '',
      };
    }
  });
  return base;
};

let memoryAbsensiAgendaList: AbsensiAgendaKepling[] = [];

export const getLocalAbsensiAgendaList = (): AbsensiAgendaKepling[] => {
  return memoryAbsensiAgendaList.filter((x) => x && x.id && x.agendaId);
};

export const fetchAbsensiAgendaFromFirestore = async (): Promise<AbsensiAgendaKepling[]> => {
  const local = getLocalAbsensiAgendaList();
  if (!db || isFirestoreQuotaCooldownActive()) return local;

  try {
    const colRef = collection(db, ABSENSI_COLLECTION);
    let snap;
    try {
      snap = await getDocsFromServer(colRef);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snap = await getDocs(colRef);
    }

    const list: AbsensiAgendaKepling[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as AbsensiAgendaKepling;
      if (d && docSnap.id) {
        list.push({ ...d, id: docSnap.id });
      }
    });

    list.sort((a, b) => (b.tanggalKegiatan || '').localeCompare(a.tanggalKegiatan || ''));

    if (list.length > 0 || !snap.metadata.fromCache) {
      memoryAbsensiAgendaList = list;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('absensi-agenda-updated'));
      }
      return list;
    }
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.warn('fetchAbsensiAgendaFromFirestore warn:', err);
    }
  }

  return local;
};

export const subscribeAbsensiAgendaFromFirestore = (
  cb: (items: AbsensiAgendaKepling[]) => void
) => {
  const initialLocal = getLocalAbsensiAgendaList();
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
    const q = query(collection(db, ABSENSI_COLLECTION));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        if (!isActive) return;
        const list: AbsensiAgendaKepling[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data() as AbsensiAgendaKepling;
          if (d && docSnap.id) {
            list.push({ ...d, id: docSnap.id });
          }
        });
        list.sort((a, b) => (b.tanggalKegiatan || '').localeCompare(a.tanggalKegiatan || ''));

        if (!snapshot.metadata.fromCache) {
          receivedServer = true;
          memoryAbsensiAgendaList = list;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('absensi-agenda-updated'));
          }
          cb(list);
        } else if (list.length > 0) {
          memoryAbsensiAgendaList = list;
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
          fetchAbsensiAgendaFromFirestore().then((items) => {
            if (isActive) cb(items);
          });
        }
      }
    );

    fallbackTimer = setTimeout(() => {
      if (isActive && !receivedServer && !isFirestoreQuotaCooldownActive()) {
        fetchAbsensiAgendaFromFirestore().then((items) => {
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

const sanitizeAgendaKey = (agendaId: string): string => {
  const clean = String(agendaId || 'ag').replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean.length <= 55) return clean;
  let h = 0;
  for (let i = 0; i < clean.length; i++) {
    h = (h * 31 + clean.charCodeAt(i)) | 0;
  }
  return `${clean.slice(0, 35)}_${Math.abs(h).toString(36)}`;
};

export const buildAgendaAttendanceReportId = (
  agendaId: string,
  nomorLingkungan: number
): string => `lap_ag_${sanitizeAgendaKey(agendaId)}_lk${nomorLingkungan}`;

/**
 * Otomatis mencatat seluruh status kehadiran Kepala Lingkungan (HADIR, IZIN, TIDAK HADIR, SAKIT)
 * pada Agenda Kelurahan yang telah dikonfirmasi/disimpan oleh Admin
 * ke dalam Laporan Harian Kepling (Firestore `reports`, IndexedDB, LocalStorage).
 */
export const syncAbsensiAgendaHadirToLaporanHarian = async (
  record: AbsensiAgendaKepling,
  _previousRecord?: AbsensiAgendaKepling
): Promise<{
  syncedHadir: number;
  syncedIzin: number;
  syncedTidakHadir: number;
  syncedSakit: number;
  totalSynced: number;
  removedNonHadir: number;
}> => {
  const LAPORAN_STORAGE_KEY = 'kepling_local_laporan_history_v2';
  const nowIso = new Date().toISOString();
  const parsedDate = parseIsoLocal(record.tanggalKegiatan);
  const hari = HARI_ID[parsedDate.getDay()] || 'Senin';
  const formattedTanggal = formatHariTanggalIndonesia(record.tanggalKegiatan);

  const upsertedReports: LaporanHarianItem[] = [];
  const upsertedKeplingIds: string[] = [];

  let syncedHadir = 0;
  let syncedIzin = 0;
  let syncedTidakHadir = 0;
  let syncedSakit = 0;

  const agendaTagPrefix = '[Absensi Agenda Kelurahan]';
  const agendaNameMarker = `: ${record.namaKegiatan}`;

  const getStatusUpper = (status: StatusKehadiranKepling | string | undefined): string => {
    if (status === 'Izin') return 'IZIN';
    if (status === 'Tidak Hadir') return 'TIDAK HADIR';
    if (status === 'Sakit') return 'SAKIT';
    return 'HADIR';
  };

  const entries = Object.values(record.entries || {});

  for (const entry of entries) {
    if (!entry || !entry.nomorLingkungan) continue;
    const reportId = buildAgendaAttendanceReportId(record.agendaId, entry.nomorLingkungan);
    const acc = KEPLING_ACCOUNTS.find(
      (k) => k.nomorLingkungan === entry.nomorLingkungan || k.id === entry.keplingId
    );
    const profile = acc ? getEffectiveProfile(acc) : null;
    const roman = ROMAN_NUMERALS[entry.nomorLingkungan - 1] || String(entry.nomorLingkungan);
    const resolvedKeplingId = acc?.id || entry.keplingId || `kepling_${entry.nomorLingkungan}`;

    const status = entry.status || 'Hadir';
    const statusUpper = getStatusUpper(status);
    if (status === 'Hadir') syncedHadir += 1;
    else if (status === 'Izin') syncedIzin += 1;
    else if (status === 'Tidak Hadir') syncedTidakHadir += 1;
    else if (status === 'Sakit') syncedSakit += 1;

    const agendaDetailText = `${agendaTagPrefix} ${statusUpper}: ${record.namaKegiatan}${
      record.jamKegiatan ? ` (${record.jamKegiatan})` : ''
    }${record.lokasi ? ` di ${record.lokasi}` : ''}${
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
      tanggal: record.tanggalKegiatan,
      tanggalLaporan: record.tanggalKegiatan,
      kinerja: {
        opsirPbbWp: 0,
        perlinsosKk: 0,
        ikdOrang: 0,
        bpjsKetenagakerjaanOrang: 0,
        kegiatanLainnya: agendaDetailText,
      },
      jumlahDokumentasi: 0,
      dokumentasiFoto: [],
      petugasNama: record.diinputOlehNama || 'Admin Kelurahan',
      petugasRole: record.diinputOlehRole || 'super_admin',
      uraianTugas: `Absensi Kegiatan Kelurahan (${statusUpper}): ${record.namaKegiatan} (${formattedTanggal})`,
      catatanUmum: entry.catatan?.trim()
        ? `Catatan Absensi Agenda (${statusUpper}): ${entry.catatan.trim()}`
        : `Tercatat otomatis dari Absensi Kegiatan Kelurahan (Status: ${statusUpper}, dikonfirmasi oleh ${
            record.diinputOlehNama || 'Admin Kelurahan'
          }).`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    upsertedReports.push(reportItem);
    upsertedKeplingIds.push(resolvedKeplingId);
  }

  // 1. Dispatched via custom event & written strictly to Firestore below (no localStorage)

  // 2. Beri tahu App.tsx agar state Laporan Harian & Capaian Kinerja langsung terbarui
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('sikepling-reports-updated', {
        detail: {
          upsertedReports,
          deletedIds: [],
          deletedKeplingIds: upsertedKeplingIds,
          stripDate: record.tanggalKegiatan,
          stripPrefix: agendaTagPrefix,
          stripAgendaName: record.namaKegiatan,
        },
      })
    );
  }

  // 3. Sinkronkan ke IndexedDB & Cloud Firestore dalam batch kecil (6 dok/batch) agar ringan & bebas OutOfMemory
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
    syncedIzin,
    syncedTidakHadir,
    syncedSakit,
    totalSynced: upsertedReports.length,
    removedNonHadir: 0,
  };
};

const EMPTY_AGENDA_MEDIA_OR_GPS_KEYS = new Set([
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

const sanitizeAgendaAbsensiPayload = <T>(input: T): T => {
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input
      .filter((item) => item !== undefined)
      .map((item) =>
        typeof item === 'object' && item !== null ? sanitizeAgendaAbsensiPayload(item) : item
      ) as unknown as T;
  }
  if (typeof input !== 'object') return input;

  const result: Record<string, any> = {};
  for (const [key, rawVal] of Object.entries(input as Record<string, any>)) {
    if (rawVal === undefined) continue;
    if (EMPTY_AGENDA_MEDIA_OR_GPS_KEYS.has(key)) {
      if (
        rawVal === null ||
        (typeof rawVal === 'string' && rawVal.trim() === '') ||
        (Array.isArray(rawVal) && rawVal.length === 0)
      ) {
        continue;
      }
    }
    if (rawVal !== null && typeof rawVal === 'object') {
      result[key] = sanitizeAgendaAbsensiPayload(rawVal);
    } else {
      result[key] = rawVal;
    }
  }
  return result as T;
};

export const saveAbsensiAgendaRecord = async (
  record: AbsensiAgendaKepling
): Promise<{
  ok: boolean;
  syncedHadir: number;
  syncedIzin: number;
  syncedTidakHadir: number;
  syncedSakit: number;
  totalSynced: number;
}> => {
  const current = getLocalAbsensiAgendaList();
  const nowIso = new Date().toISOString();
  const cleanAgendaId = String(record.agendaId || '').trim().slice(0, 100);
  const targetId = String(record.id || `abs_${cleanAgendaId}`).trim().slice(0, 120);
  const previousRecord = current.find((x) => x.id === targetId);

  const sanitizedEntries: Record<string, AbsensiKeplingEntry> = {};
  Object.entries(record.entries || {}).forEach(([kId, entry]) => {
    if (!entry) return;
    sanitizedEntries[kId] = sanitizeAgendaAbsensiPayload({
      keplingId: entry.keplingId || kId,
      nomorLingkungan: Number(entry.nomorLingkungan || 0),
      namaKepling: String(entry.namaKepling || '').trim(),
      jabatan: String(entry.jabatan || '').trim(),
      status: entry.status || 'Hadir',
      catatan: typeof entry.catatan === 'string' ? entry.catatan : '',
    });
  });

  const payload: AbsensiAgendaKepling = sanitizeAgendaAbsensiPayload({
    id: targetId,
    agendaId: cleanAgendaId,
    namaKegiatan: String(record.namaKegiatan || 'Agenda Kelurahan').trim().slice(0, 300) || 'Agenda Kelurahan',
    tanggalKegiatan: String(record.tanggalKegiatan || '').trim().slice(0, 20),
    jamKegiatan: typeof record.jamKegiatan === 'string' ? record.jamKegiatan.trim() : '',
    lokasi: typeof record.lokasi === 'string' ? record.lokasi.trim() : '',
    entries: sanitizedEntries,
    diinputOlehNama: String(record.diinputOlehNama || '').trim() || 'Admin Kelurahan',
    diinputOlehRole: String(record.diinputOlehRole || '').trim() || 'super_admin',
    createdAt: previousRecord?.createdAt || record.createdAt || nowIso,
    updatedAt: nowIso,
  });

  const cleaned = cleanFirestoreData(payload);
  // Tulis ke Firestore terlebih dahulu agar error asli Firestore langsung tertangkap di UI
  const res = await resilientSetDoc(ABSENSI_COLLECTION, payload.id, cleaned, { merge: true });

  const exists = Boolean(previousRecord);
  if ((res.synced || res.queued) && !exists) {
    const entriesList = Object.values(sanitizedEntries);
    const countStatus = (s: string) => entriesList.filter((e) => e.status === s).length;
    kirimNotifTelegram({
      judul: '🗓️ Absensi Agenda/Rapat Kepling',
      pengirim: payload.diinputOlehNama || 'Admin Kelurahan',
      lingkungan: payload.lokasi || 'Kelurahan Mangga',
      kategori: 'Absensi Rapat',
      ringkasan: `[${payload.tanggalKegiatan}] ${payload.namaKegiatan} — Hadir: ${countStatus('Hadir')}, Izin: ${countStatus('Izin')}, Sakit: ${countStatus('Sakit')}, Tidak Hadir: ${countStatus('Tidak Hadir')}`,
    });
  }
  const updated = exists
    ? current.map((x) => (x.id === payload.id ? payload : x))
    : [payload, ...current];

  memoryAbsensiAgendaList = updated;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('absensi-agenda-updated'));
  }

  const syncStats = await syncAbsensiAgendaHadirToLaporanHarian(payload, previousRecord).catch(() => ({
    syncedHadir: 0,
    syncedIzin: 0,
    syncedTidakHadir: 0,
    syncedSakit: 0,
    totalSynced: 0,
    removedNonHadir: 0,
  }));

  return {
    ok: res.synced || res.queued,
    syncedHadir: syncStats.syncedHadir,
    syncedIzin: syncStats.syncedIzin,
    syncedTidakHadir: syncStats.syncedTidakHadir,
    syncedSakit: syncStats.syncedSakit,
    totalSynced: syncStats.totalSynced,
  };
};

// =========================================================================
// DATE & PERIOD HELPERS (HARIAN / MINGGUAN / BULANAN)
// =========================================================================

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const parseIsoLocal = (isoDate: string): Date => {
  const parts = (isoDate || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date();
};

export const toIsoDate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const formatHariTanggalIndonesia = (isoDate: string): string => {
  if (!isoDate) return '-';
  const d = parseIsoLocal(isoDate);
  const hari = HARI_ID[d.getDay()];
  const tgl = d.getDate();
  const bln = BULAN_ID[d.getMonth()];
  const thn = d.getFullYear();
  return `${hari}, ${tgl} ${bln} ${thn}`;
};

export const formatTanggalSingkatIndonesia = (isoDate: string): string => {
  if (!isoDate) return '-';
  const d = parseIsoLocal(isoDate);
  return `${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`;
};

export const getWeekRangeFromIso = (isoDate: string) => {
  const base = parseIsoLocal(isoDate);
  const day = base.getDay(); // 0=Sun .. 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(base);
  monday.setDate(base.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const startIso = toIsoDate(monday);
  const endIso = toIsoDate(sunday);
  return {
    startIso,
    endIso,
    label: `${formatHariTanggalIndonesia(startIso)} s/d ${formatHariTanggalIndonesia(endIso)}`,
  };
};

export const getMonthRangeFromYm = (ym: string) => {
  const [yStr, mStr] = (ym || '').split('-');
  const year = parseInt(yStr, 10) || new Date().getFullYear();
  const month = parseInt(mStr, 10) || new Date().getMonth() + 1;
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  return {
    startIso: toIsoDate(first),
    endIso: toIsoDate(last),
    label: `Bulan ${BULAN_ID[month - 1]} ${year}`,
    year,
    month,
  };
};

export const computeAttendanceSummaryForAgenda = (
  agenda: AgendaKelurahanItem,
  record?: AbsensiAgendaKepling | null
) => {
  const entries = Object.values(buildMergedEntriesForAgenda(record, 'Hadir'));
  const hasSavedRecord = Boolean(record);
  if (!hasSavedRecord) {
    return {
      agenda,
      hasSavedRecord: false,
      hadir: 0,
      tidakHadir: 0,
      sakit: 0,
      izin: 0,
      total: entries.length,
    };
  }
  let hadir = 0;
  let tidakHadir = 0;
  let sakit = 0;
  let izin = 0;
  entries.forEach((e) => {
    if (e.status === 'Hadir') hadir += 1;
    else if (e.status === 'Tidak Hadir') tidakHadir += 1;
    else if (e.status === 'Sakit') sakit += 1;
    else if (e.status === 'Izin') izin += 1;
  });
  return {
    agenda,
    hasSavedRecord: true,
    hadir,
    tidakHadir,
    sakit,
    izin,
    total: entries.length,
  };
};

export const exportAbsensiAgendaToExcel = async (
  title: string,
  periodeLabel: string,
  agendas: AgendaKelurahanItem[],
  recordsByAgendaId: Record<string, AbsensiAgendaKepling>,
  filename: string
) => {
  const XLSX = await import('xlsx');
  const keplingList = getEffectiveKeplingList();
  const workbook = XLSX.utils.book_new();

  // Sheet 1: Rekapitulasi 24 Kepling
  const summaryRows = keplingList.map((k, idx) => {
    let hadir = 0;
    let tidakHadir = 0;
    let sakit = 0;
    let izin = 0;
    let tercatat = 0;

    agendas.forEach((ag) => {
      const rec = recordsByAgendaId[ag.id];
      if (!rec) return;
      tercatat += 1;
      const st = rec.entries?.[k.keplingId]?.status || 'Hadir';
      if (st === 'Hadir') hadir += 1;
      else if (st === 'Tidak Hadir') tidakHadir += 1;
      else if (st === 'Sakit') sakit += 1;
      else if (st === 'Izin') izin += 1;
    });

    const pct = tercatat > 0 ? ((hadir / tercatat) * 100).toFixed(1) : '0.0';
    return {
      'No.': idx + 1,
      'Nama': k.namaKepling,
      'Jabatan': k.jabatan,
      'Total Agenda Tercatat': tercatat,
      'Hadir': hadir,
      'Tidak Hadir': tidakHadir,
      'Sakit': sakit,
      'Izin': izin,
      'Persentase Hadir (%)': `${pct}%`,
    };
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 6 },
    { wch: 30 },
    { wch: 26 },
    { wch: 20 },
    { wch: 10 },
    { wch: 13 },
    { wch: 10 },
    { wch: 10 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsSummary, 'Rekap Kehadiran Kepling');

  // Sheet 2: Rincian Per Agenda
  const detailRows: Record<string, any>[] = [];
  agendas.forEach((ag) => {
    const rec = recordsByAgendaId[ag.id];
    const entries = buildMergedEntriesForAgenda(rec, 'Hadir');
    keplingList.forEach((k, idx) => {
      const entry = entries[k.keplingId];
      const statusText = rec ? entry.status : 'Belum Diabsen';
      detailRows.push({
        'Hari / Tanggal': formatHariTanggalIndonesia(ag.tanggalKegiatan),
        'Nama Agenda': ag.namaKegiatan,
        'Lokasi': ag.lokasi || '-',
        'No.': idx + 1,
        'Nama': k.namaKepling,
        'Jabatan': k.jabatan,
        'Keterangan': statusText,
        'Catatan': entry?.catatan || '-',
      });
    });
  });

  if (detailRows.length > 0) {
    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    wsDetail['!cols'] = [
      { wch: 24 },
      { wch: 34 },
      { wch: 26 },
      { wch: 6 },
      { wch: 28 },
      { wch: 24 },
      { wch: 16 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(workbook, wsDetail, `Rincian ${title}`.slice(0, 31));
  }

  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
  return { periodeLabel };
};
