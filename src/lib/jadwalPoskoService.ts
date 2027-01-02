import {
  addDoc,
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import { cleanFirestoreData } from './firestoreService';
import { resilientDeleteDoc, resilientSetDoc } from './firestoreWriteQueue';
import { kirimNotifTelegram } from '../utils/notifTelegram';
import {
  deleteReportFromIndexedDB,
  saveSingleReportToIndexedDB,
} from './indexedDbStorage';
import {
  JadwalPoskoItem,
  KeplingPetugasPosko,
  LaporanHarianItem,
  MasterPoskoItem,
  UserAccount,
} from '../types';
import {
  KEPLING_ACCOUNTS,
  KEPLING_DATA_RESMI,
  ROMAN_NUMERALS,
  getEffectiveProfile,
} from '../data/keplingList';

export const JADWAL_POSKO_STORAGE_KEY = 'sikepling_jadwal_posko_v1';
export const JADWAL_POSKO_DELETED_KEY = 'sikepling_jadwal_posko_deleted_v1';
export const JADWAL_POSKO_COLLECTION = 'jadwal_posko_kelurahan';
export const MASTER_POSKO_COLLECTION = 'master_posko';

export const buildCustomPoskoJenisKey = (id: string): string =>
  `posko_custom_${String(id || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;

export const subscribeMasterPoskoFromFirestore = (
  cb: (items: MasterPoskoItem[]) => void
): (() => void) => {
  if (!db || isFirestoreQuotaCooldownActive()) {
    cb([]);
    return () => {};
  }
  try {
    const colRef = collection(db, MASTER_POSKO_COLLECTION);
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        const list: MasterPoskoItem[] = [];
        snap.forEach((d) => {
          const data = d.data() || {};
          if (typeof data.nama === 'string' && data.nama.trim()) {
            list.push({
              id: d.id,
              nama: data.nama.trim(),
              lokasiDefault: typeof data.lokasiDefault === 'string' ? data.lokasiDefault.trim() : '',
              jamDefault: typeof data.jamDefault === 'string' ? data.jamDefault.trim() : '',
              aktif: data.aktif !== false,
              createdAt: data.createdAt,
            });
          }
        });
        list.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
        cb(list);
      },
      (err) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        } else {
          console.warn('master_posko snapshot error:', err);
        }
        cb([]);
      }
    );
    return () => {
      try {
        unsub();
      } catch {}
    };
  } catch (err) {
    console.warn('master_posko subscribe error:', err);
    cb([]);
    return () => {};
  }
};

export const addMasterPoskoItem = async (payload: {
  nama: string;
  lokasiDefault?: string;
  jamDefault?: string;
}): Promise<string> => {
  if (!db) throw new Error('Firestore belum terhubung.');
  const cleanNama = payload.nama.trim();
  if (!cleanNama) throw new Error('Nama posko wajib diisi.');
  const docRef = await addDoc(collection(db, MASTER_POSKO_COLLECTION), {
    nama: cleanNama,
    lokasiDefault: (payload.lokasiDefault || '').trim(),
    jamDefault: (payload.jamDefault || '').trim(),
    aktif: true,
    createdAt: serverTimestamp(),
  });
  return docRef.id;
};

export const toggleMasterPoskoAktif = async (id: string, aktif: boolean): Promise<void> => {
  if (!db || !id) throw new Error('Data posko tidak valid.');
  await updateDoc(doc(db, MASTER_POSKO_COLLECTION, id), {
    aktif,
  });
};

let memoryJadwalPoskoList: JadwalPoskoItem[] = [];
let memoryPoskoHydrated = false;
let deletedPoskoIdsCache: string[] = [];

const getDeletedPoskoIds = (): string[] => {
  if (!Array.isArray(deletedPoskoIdsCache)) deletedPoskoIdsCache = [];
  return deletedPoskoIdsCache;
};

const markPoskoDeleted = (id: string): void => {
  const current = getDeletedPoskoIds();
  if (!current.includes(id)) {
    current.push(id);
    deletedPoskoIdsCache = current.slice(-200);
  }
};

/**
 * Buat seed awal jadwal posko harian jika belum ada
 */
export const getInitialSampleJadwalPosko = (): JadwalPoskoItem[] => {
  const today = new Date().toISOString().split('T')[0];

  // Shift 1: Kepling Lingkungan 1 - 6 untuk Posko Trantibum
  const petugasTrantibum: KeplingPetugasPosko[] = KEPLING_DATA_RESMI.slice(0, 6).map((k) => ({
    keplingId: `kepling_${k.nomor}`,
    nomorLingkungan: k.nomor,
    namaKepling: k.namaKepling,
    telepon: k.telepon,
    statusKehadiran: 'Belum Hadir',
  }));

  // Shift 2: Kepling Lingkungan 7 - 12 untuk Posko Kewaspadaan Banjir
  const petugasBanjir: KeplingPetugasPosko[] = KEPLING_DATA_RESMI.slice(6, 12).map((k) => ({
    keplingId: `kepling_${k.nomor}`,
    nomorLingkungan: k.nomor,
    namaKepling: k.namaKepling,
    telepon: k.telepon,
    statusKehadiran: 'Belum Hadir',
  }));

  // Shift 3: Kepling Lingkungan 13 - 18 untuk Posko Bersih Sampah Malam Hari
  const petugasSampah: KeplingPetugasPosko[] = KEPLING_DATA_RESMI.slice(12, 18).map((k) => ({
    keplingId: `kepling_${k.nomor}`,
    nomorLingkungan: k.nomor,
    namaKepling: k.namaKepling,
    telepon: k.telepon,
    statusKehadiran: 'Belum Hadir',
  }));

  const itemTrantibum: JadwalPoskoItem = {
    id: `posko_trantib_${today}`,
    jenisPosko: 'posko_trantibum',
    namaPosko: 'Posko Trantibum (Ketentraman & Ketertiban Umum)',
    tanggal: today,
    waktuMulai: 'Pukul 21.00 WIB s/d Selesai',
    lokasiPosko: 'Kantor Lurah',
    arahanTugas:
      'Lakukan apel malam pukul 21.00 WIB di Kantor Lurah, patroli pemantauan siskamling, pembubaran potensi kerumunan remaja/balap liar, dan koordinasi dengan Babinsa/Bhabinkamtibmas.',
    penanggungJawab: 'Kasi Ketentraman & Ketertiban Umum',
    status: 'TERJADWAL',
    petugasKepling: petugasTrantibum,
    createdById: 'kasi_trantibum',
    createdByName: 'KASI KETENTRAMAN & KETERTIBAN UMUM',
    createdByRole: 'kasi_trantibum',
    createdAt: new Date().toISOString(),
  };

  const itemBanjir: JadwalPoskoItem = {
    id: `posko_banjir_${today}`,
    jenisPosko: 'posko_banjir',
    namaPosko: 'Posko Kewaspadaan Banjir',
    tanggal: today,
    waktuMulai: 'Pukul 21.00 WIB s/d Selesai',
    lokasiPosko: 'Taman Segitiga Lk. 9',
    arahanTugas:
      'Siaga di Taman Segitiga Lk. 9, pantau debit saluran drainase primer/sekunder, cek potensi sumbatan sampah pada gorong-gorong, siagakan alat evakuasi ringan, dan laporkan ketinggian debit air berkala.',
    penanggungJawab: 'Lurah Kelurahan Mangga / Kasi Trantibum',
    status: 'TERJADWAL',
    petugasKepling: petugasBanjir,
    createdById: 'super_admin',
    createdByName: 'Feriyanto Arapenta Tarigan, A.Md (Lurah Mangga)',
    createdByRole: 'super_admin',
    createdAt: new Date().toISOString(),
  };

  const itemSampah: JadwalPoskoItem = {
    id: `posko_sampah_${today}`,
    jenisPosko: 'posko_bersih_sampah',
    namaPosko: 'Posko Bersih Sampah Malam Hari',
    tanggal: today,
    waktuMulai: 'Pukul 20.00 WIB s/d Selesai',
    lokasiPosko: 'Jalan Jamin Ginting',
    arahanTugas:
      'Lakukan pemantauan kebersihan lingkungan dan penertiban sampah liar di sepanjang Jalan Jamin Ginting mulai pukul 20.00 WIB s/d selesai.',
    penanggungJawab: 'Kasi Pembangunan / Lurah Mangga',
    status: 'TERJADWAL',
    petugasKepling: petugasSampah,
    createdById: 'super_admin',
    createdByName: 'Feriyanto Arapenta Tarigan, A.Md (Lurah Mangga)',
    createdByRole: 'super_admin',
    createdAt: new Date().toISOString(),
  };

  return [itemTrantibum, itemBanjir, itemSampah];
};

const ROMAN_TO_NUMBER_MAP: Record<string, number> = ROMAN_NUMERALS.reduce(
  (acc, roman, idx) => {
    acc[roman.toUpperCase()] = idx + 1;
    return acc;
  },
  {} as Record<string, number>
);

/**
 * Normalisasi angka lingkungan dari angka Arab (1..24), string ("Lingkungan 1", "Lk. 4", "kepling_9"),
 * maupun angka Romawi ("Lingkungan I", "LK XXIV", "IV").
 */
export const parseLingkunganNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const n = Math.trunc(value);
    return n >= 1 && n <= 24 ? n : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // 1. Angka murni ("1", "09", "24")
  if (/^\d{1,2}$/.test(trimmed)) {
    const n = parseInt(trimmed, 10);
    return n >= 1 && n <= 24 ? n : null;
  }

  // 2. Pola id/username kepling ("kepling_1", "kepling1", "kepling_iv")
  const keplingNumMatch = trimmed.match(/^kepling[_\s-]*(\d{1,2})$/i);
  if (keplingNumMatch) {
    const n = parseInt(keplingNumMatch[1], 10);
    return n >= 1 && n <= 24 ? n : null;
  }
  const keplingRomanMatch = trimmed.match(/^kepling[_\s-]*([ivx]+)$/i);
  if (keplingRomanMatch) {
    const n = ROMAN_TO_NUMBER_MAP[keplingRomanMatch[1].toUpperCase()];
    if (n) return n;
  }

  // 3. Pola teks "Lingkungan 12", "Lingk. 12", "Lk. 12", "(LK 12)"
  const labeledNumMatch = trimmed.match(/(?:lingkungan|lingk\.?|lk\.?)\s*[:#-]?\s*(\d{1,2})\b/i);
  if (labeledNumMatch) {
    const n = parseInt(labeledNumMatch[1], 10);
    return n >= 1 && n <= 24 ? n : null;
  }

  // 4. Pola teks Romawi "Lingkungan IV", "Lingk. XXIV", "Lk I", "(LK IX)"
  const labeledRomanMatch = trimmed.match(/(?:lingkungan|lingk\.?|lk\.?)\s*[:#-]?\s*([ivx]+)\b/i);
  if (labeledRomanMatch) {
    const n = ROMAN_TO_NUMBER_MAP[labeledRomanMatch[1].toUpperCase()];
    if (n) return n;
  }

  // 5. Angka Romawi tunggal ("I".."XXIV")
  const upperExact = trimmed.toUpperCase();
  if (ROMAN_TO_NUMBER_MAP[upperExact]) {
    return ROMAN_TO_NUMBER_MAP[upperExact];
  }

  // 6. Token Romawi dalam tanda kurung "(IV)"
  const parenRomanMatch = trimmed.match(/\(([ivx]+)\)/i);
  if (parenRomanMatch) {
    const n = ROMAN_TO_NUMBER_MAP[parenRomanMatch[1].toUpperCase()];
    if (n) return n;
  }

  return null;
};

/**
 * Normalisasi nama petugas/Kepling agar pencocokan toleran terhadap huruf besar/kecil,
 * spasi ganda, tanda baca, dan akhiran kurung seperti "(LK I)" atau "(Lingkungan 1)".
 */
export const normalizeKeplingName = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:lingkungan|lingk\.?|lk\.?)\s*(?:\d{1,2}|[ivx]+)\b/gi, ' ')
    .replace(/[.,;:/\\|_-]+/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
};

const extractKeplingUserSignals = (currentUser: Partial<UserAccount> | null | undefined) => {
  const idSet = new Set<string>();
  const nameSet = new Set<string>();

  if (!currentUser) {
    return { idSet, nameSet, nomorLingkungan: null as number | null };
  }

  const rawId = typeof currentUser.id === 'string' ? currentUser.id.trim().toLowerCase() : '';
  const rawUsername =
    typeof (currentUser as any).username === 'string'
      ? String((currentUser as any).username).trim().toLowerCase()
      : '';

  if (rawId) idSet.add(rawId);
  if (rawUsername) idSet.add(rawUsername);
  if (Array.isArray(currentUser.aliases)) {
    currentUser.aliases.forEach((a) => {
      if (typeof a === 'string' && a.trim()) idSet.add(a.trim().toLowerCase());
    });
  }

  const nomorLingkungan =
    parseLingkunganNumber(currentUser.nomorLingkungan) ??
    parseLingkunganNumber(currentUser.lingkungan) ??
    parseLingkunganNumber(currentUser.id) ??
    parseLingkunganNumber((currentUser as any).username);

  if (nomorLingkungan) {
    const roman = ROMAN_NUMERALS[nomorLingkungan - 1];
    idSet.add(`kepling_${nomorLingkungan}`);
    idSet.add(`kepling${nomorLingkungan}`);
    if (roman) {
      idSet.add(`kepling_${roman.toLowerCase()}`);
    }
  }

  const pushName = (val: unknown) => {
    const norm = normalizeKeplingName(val);
    if (norm) nameSet.add(norm);
  };

  pushName(currentUser.nama);
  pushName(currentUser.namaLengkap);
  pushName((currentUser as any).name);

  // Sertakan nama efektif/resmi Kepling pada nomor lingkungan tersebut agar tetap cocok meski ada pembaruan nama
  if (nomorLingkungan) {
    const acc = KEPLING_ACCOUNTS.find((a) => a.nomorLingkungan === nomorLingkungan);
    if (acc) {
      const effective = getEffectiveProfile(acc);
      pushName(effective.nama);
      pushName(acc.nama);
    }
    const resmi = KEPLING_DATA_RESMI.find((k) => k.nomor === nomorLingkungan);
    if (resmi) {
      pushName(resmi.namaKepling);
    }
  }

  return { idSet, nameSet, nomorLingkungan };
};

/**
 * Cek apakah satu entri petugas (bisa berupa string nama/lingkungan atau objek KeplingPetugasPosko/legacy)
 * merujuk pada akun Kepling yang sedang login.
 */
export const isPetugasEntryMatchingKepling = (
  entry: unknown,
  currentUser: Partial<UserAccount> | null | undefined
): boolean => {
  if (!entry || !currentUser) return false;

  const { idSet, nameSet, nomorLingkungan } = extractKeplingUserSignals(currentUser);

  if (typeof entry === 'string') {
    const raw = entry.trim();
    if (!raw) return false;
    const lower = raw.toLowerCase();
    if (idSet.has(lower)) return true;

    const entryLing = parseLingkunganNumber(raw);
    if (nomorLingkungan && entryLing && entryLing === nomorLingkungan) return true;

    const entryNormName = normalizeKeplingName(raw);
    if (entryNormName) {
      for (const targetName of nameSet) {
        if (
          entryNormName === targetName ||
          (entryNormName.length >= 5 && targetName.length >= 5 &&
            (entryNormName.includes(targetName) || targetName.includes(entryNormName)))
        ) {
          return true;
        }
      }
    }
    return false;
  }

  if (typeof entry === 'object') {
    const obj = entry as Record<string, any>;

    // a. Cocokkan ID / keplingId / username jika ada
    const entryIds = [obj.keplingId, obj.id, obj.username]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim().toLowerCase());
    if (entryIds.some((eid) => idSet.has(eid))) {
      return true;
    }

    // b. Cocokkan nama (namaKepling / nama / name) setelah normalisasi
    const entryNames = [obj.namaKepling, obj.nama, obj.name]
      .map((v) => normalizeKeplingName(v))
      .filter(Boolean);
    for (const en of entryNames) {
      for (const targetName of nameSet) {
        if (
          en === targetName ||
          (en.length >= 5 && targetName.length >= 5 &&
            (en.includes(targetName) || targetName.includes(en)))
        ) {
          return true;
        }
      }
    }

    // c. Cocokkan nomorLingkungan / lingkungan (angka Arab & Romawi)
    const entryLing =
      parseLingkunganNumber(obj.nomorLingkungan) ??
      parseLingkunganNumber(obj.lingkungan) ??
      parseLingkunganNumber(obj.keplingId) ??
      parseLingkunganNumber(obj.id) ??
      parseLingkunganNumber(obj.username) ??
      parseLingkunganNumber(obj.namaKepling) ??
      parseLingkunganNumber(obj.nama) ??
      parseLingkunganNumber(obj.name);

    if (nomorLingkungan && entryLing && entryLing === nomorLingkungan) {
      return true;
    }
  }

  return false;
};

/**
 * Bangun objek petugas posko lengkap dari akun resmi Kepling (terhubung ke user_accounts/profil aktif)
 * tanpa nilai undefined.
 */
export const buildKeplingPetugasPayload = (
  keplingIdOrNomor: string | number,
  existingPetugas?: Partial<KeplingPetugasPosko> | null
): KeplingPetugasPosko => {
  const no =
    parseLingkunganNumber(keplingIdOrNomor) ??
    parseLingkunganNumber(existingPetugas?.nomorLingkungan) ??
    parseLingkunganNumber(existingPetugas?.lingkungan) ??
    parseLingkunganNumber(existingPetugas?.keplingId) ??
    0;

  const acc = no > 0 ? KEPLING_ACCOUNTS.find((a) => a.nomorLingkungan === no) : undefined;
  const effective = acc ? getEffectiveProfile(acc) : undefined;
  const dataMaster = no > 0 ? KEPLING_DATA_RESMI.find((k) => k.nomor === no) : undefined;
  const roman = no > 0 ? ROMAN_NUMERALS[no - 1] : '';

  const resolvedId =
    acc?.id ||
    (no > 0 ? `kepling_${no}` : String(keplingIdOrNomor || existingPetugas?.keplingId || 'kepling_0'));
  const resolvedNama =
    effective?.nama ||
    dataMaster?.namaKepling ||
    existingPetugas?.namaKepling ||
    existingPetugas?.nama ||
    existingPetugas?.name ||
    (no > 0 ? `Kepling Lingkungan ${no}` : 'Petugas Kepling');
  const resolvedLingkungan =
    acc?.lingkungan ||
    (roman ? `Lingkungan ${roman}` : existingPetugas?.lingkungan || (no > 0 ? `Lingkungan ${no}` : ''));
  const resolvedTelepon =
    effective?.telepon || dataMaster?.telepon || existingPetugas?.telepon || '';

  const payload: KeplingPetugasPosko = {
    keplingId: resolvedId,
    id: resolvedId,
    username: resolvedId,
    nomorLingkungan: no,
    lingkungan: resolvedLingkungan,
    namaKepling: resolvedNama,
    nama: resolvedNama,
    telepon: resolvedTelepon,
    statusKehadiran: existingPetugas?.statusKehadiran || 'Belum Hadir',
  };

  if (existingPetugas?.jamHadir) payload.jamHadir = existingPetugas.jamHadir;
  if (existingPetugas?.fotoKehadiranUrl) payload.fotoKehadiranUrl = existingPetugas.fotoKehadiranUrl;
  if (existingPetugas?.waktuUploadFoto) payload.waktuUploadFoto = existingPetugas.waktuUploadFoto;
  if (existingPetugas?.catatanSituasi !== undefined && existingPetugas.catatanSituasi !== '') {
    payload.catatanSituasi = existingPetugas.catatanSituasi;
  }
  if (existingPetugas?.verifikasiAdminStatus) {
    payload.verifikasiAdminStatus = existingPetugas.verifikasiAdminStatus;
  }
  if (existingPetugas?.diverifikasiAdminOleh) {
    payload.diverifikasiAdminOleh = existingPetugas.diverifikasiAdminOleh;
  }
  if (existingPetugas?.diverifikasiAdminAt) {
    payload.diverifikasiAdminAt = existingPetugas.diverifikasiAdminAt;
  }

  return payload;
};

const normalizePetugasEntryForRead = (
  raw: unknown,
  fallbackIndex: number
): KeplingPetugasPosko | null => {
  if (!raw) return null;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const lingFromText = parseLingkunganNumber(trimmed);
    const normName = normalizeKeplingName(trimmed);
    let matchedAcc = lingFromText
      ? KEPLING_ACCOUNTS.find((a) => a.nomorLingkungan === lingFromText)
      : undefined;

    if (!matchedAcc && normName) {
      matchedAcc = KEPLING_ACCOUNTS.find((a) => {
        const effName = normalizeKeplingName(getEffectiveProfile(a).nama);
        const baseName = normalizeKeplingName(a.nama);
        return (
          effName === normName ||
          baseName === normName ||
          (normName.length >= 5 && (effName.includes(normName) || normName.includes(effName)))
        );
      });
    }

    if (matchedAcc) {
      return buildKeplingPetugasPayload(matchedAcc.id);
    }

    const no = lingFromText || 0;
    const roman = no > 0 ? ROMAN_NUMERALS[no - 1] : '';
    return {
      keplingId: no > 0 ? `kepling_${no}` : `petugas_${fallbackIndex + 1}`,
      id: no > 0 ? `kepling_${no}` : `petugas_${fallbackIndex + 1}`,
      nomorLingkungan: no,
      lingkungan: roman ? `Lingkungan ${roman}` : '',
      namaKepling: trimmed,
      nama: trimmed,
      statusKehadiran: 'Belum Hadir',
    };
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, any>;
    const no =
      parseLingkunganNumber(obj.nomorLingkungan) ??
      parseLingkunganNumber(obj.lingkungan) ??
      parseLingkunganNumber(obj.keplingId) ??
      parseLingkunganNumber(obj.id) ??
      parseLingkunganNumber(obj.username) ??
      parseLingkunganNumber(obj.namaKepling) ??
      parseLingkunganNumber(obj.nama) ??
      parseLingkunganNumber(obj.name) ??
      0;
    const roman = no > 0 ? ROMAN_NUMERALS[no - 1] : '';
    const resolvedId =
      (typeof obj.keplingId === 'string' && obj.keplingId.trim()) ||
      (typeof obj.id === 'string' && obj.id.trim()) ||
      (typeof obj.username === 'string' && obj.username.trim()) ||
      (no > 0 ? `kepling_${no}` : `petugas_${fallbackIndex + 1}`);
    const resolvedNama =
      (typeof obj.namaKepling === 'string' && obj.namaKepling.trim()) ||
      (typeof obj.nama === 'string' && obj.nama.trim()) ||
      (typeof obj.name === 'string' && obj.name.trim()) ||
      (no > 0 ? KEPLING_DATA_RESMI.find((k) => k.nomor === no)?.namaKepling : '') ||
      `Kepling Lingkungan ${no || fallbackIndex + 1}`;
    const validStatuses = ['Hadir', 'Belum Hadir', 'Izin', 'Sakit', 'Tidak Hadir'];
    const statusKehadiran = validStatuses.includes(obj.statusKehadiran)
      ? obj.statusKehadiran
      : 'Belum Hadir';

    return {
      ...(obj as KeplingPetugasPosko),
      keplingId: resolvedId,
      id: (typeof obj.id === 'string' && obj.id.trim()) || resolvedId,
      username: (typeof obj.username === 'string' && obj.username.trim()) || resolvedId,
      nomorLingkungan: no,
      lingkungan:
        (typeof obj.lingkungan === 'string' && obj.lingkungan.trim()) ||
        (roman ? `Lingkungan ${roman}` : ''),
      namaKepling: resolvedNama,
      nama: (typeof obj.nama === 'string' && obj.nama.trim()) || resolvedNama,
      statusKehadiran,
    };
  }

  return null;
};

/**
 * Temukan entri petugas yang sesuai dengan akun Kepling pada jadwal posko (mendukung format baru & lama).
 */
export const findAssignedPetugasForKepling = (
  jadwal: JadwalPoskoItem | null | undefined,
  currentUser: Partial<UserAccount> | null | undefined
): KeplingPetugasPosko | null => {
  if (!jadwal || !currentUser) return null;

  if (Array.isArray(jadwal.petugasKepling)) {
    const matched = jadwal.petugasKepling.find((entry) =>
      isPetugasEntryMatchingKepling(entry, currentUser)
    );
    if (matched) return matched;
  }

  if (Array.isArray(jadwal.petugas)) {
    const idx = jadwal.petugas.findIndex((entry) =>
      isPetugasEntryMatchingKepling(entry, currentUser)
    );
    if (idx >= 0) {
      return normalizePetugasEntryForRead(jadwal.petugas[idx], idx);
    }
  }

  return null;
};

/**
 * Helper bersama: cek apakah akun Kepling ditugaskan pada jadwal posko tertentu.
 */
export const isKeplingAssignedToPosko = (
  jadwal: JadwalPoskoItem | null | undefined,
  currentUser: Partial<UserAccount> | null | undefined
): boolean => {
  return Boolean(findAssignedPetugasForKepling(jadwal, currentUser));
};

const normalizeOfficialPoskoLocations = (items: JadwalPoskoItem[]): JadwalPoskoItem[] => {
  return items.map((item) => {
    let next = item;

    if (
      next.jenisPosko === 'posko_trantibum' &&
      next.lokasiPosko === 'Kantor Kelurahan Mangga & Patroli Mobile Wilayah'
    ) {
      next = { ...next, lokasiPosko: 'Kantor Lurah' };
    } else if (
      next.jenisPosko === 'posko_banjir' &&
      next.lokasiPosko === 'Pos Pantau Siaga Banjir & Titik Rawan Genangan Air Kelurahan Mangga'
    ) {
      next = { ...next, lokasiPosko: 'Taman Segitiga Lk. 9' };
    }

    // Normalisasi baca in-memory untuk dokumen lama / variasi struktur petugas tanpa mengubah Firestore
    const rawPetugasSource =
      Array.isArray(next.petugasKepling) && next.petugasKepling.length > 0
        ? next.petugasKepling
        : Array.isArray((next as any).petugas)
        ? (next as any).petugas
        : [];

    const normalizedPetugas = rawPetugasSource
      .map((entry: unknown, idx: number) => normalizePetugasEntryForRead(entry, idx))
      .filter((p: KeplingPetugasPosko | null): p is KeplingPetugasPosko => Boolean(p));

    if (normalizedPetugas !== next.petugasKepling) {
      next = { ...next, petugasKepling: normalizedPetugas };
    }

    return next;
  });
};

export const getLocalJadwalPoskoList = (): JadwalPoskoItem[] => {
  const deletedSet = new Set(getDeletedPoskoIds());
  if (memoryJadwalPoskoList.length > 0 || memoryPoskoHydrated) {
    return normalizeOfficialPoskoLocations(memoryJadwalPoskoList).filter(
      (x) => x && x.id && !deletedSet.has(x.id)
    );
  }
  return [];
};

export const saveLocalJadwalPoskoList = (items: JadwalPoskoItem[]): void => {
  memoryJadwalPoskoList = Array.isArray(items) ? items : [];
  memoryPoskoHydrated = true;
};

export const fetchJadwalPoskoFromFirestore = async (): Promise<JadwalPoskoItem[]> => {
  const local = getLocalJadwalPoskoList();
  if (!db || isFirestoreQuotaCooldownActive()) return local;

  try {
    const deletedSet = new Set(getDeletedPoskoIds());
    const q = query(collection(db, JADWAL_POSKO_COLLECTION), orderBy('tanggal', 'desc'));
    let snap;
    try {
      snap = await getDocsFromServer(q);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snap = await getDocs(q);
    }
    const list: JadwalPoskoItem[] = [];
    snap.forEach((d) => {
      const data = d.data() as JadwalPoskoItem;
      if (data && d.id && !deletedSet.has(d.id)) {
        list.push({ ...data, id: d.id });
      }
    });
    if (list.length > 0 || !snap.metadata.fromCache) {
      const normalized = normalizeOfficialPoskoLocations(list);
      saveLocalJadwalPoskoList(normalized);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('jadwal-posko-updated', { detail: normalized }));
      }
      return normalized;
    }
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.warn('Failed to fetch jadwal posko from Firestore, using local cache:', err);
    }
  }
  return local;
};

export const subscribeJadwalPoskoFromFirestore = (cb: (items: JadwalPoskoItem[]) => void) => {
  const initialLocal = getLocalJadwalPoskoList();
  if (initialLocal.length > 0) {
    cb(initialLocal);
  }

  if (!db || isFirestoreQuotaCooldownActive()) {
    if (initialLocal.length === 0) cb([]);
    return () => {};
  }

  let isActive = true;
  let receivedServerSnapshot = false;
  let fallbackTimer: any = null;

  try {
    const q = query(collection(db, JADWAL_POSKO_COLLECTION), orderBy('tanggal', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (!isActive) return;
        const deletedSet = new Set(getDeletedPoskoIds());
        const list: JadwalPoskoItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as JadwalPoskoItem;
          if (data && d.id && !deletedSet.has(d.id)) {
            list.push({ ...data, id: d.id });
          }
        });
        const normalized = normalizeOfficialPoskoLocations(list);
        if (!snap.metadata.fromCache) {
          receivedServerSnapshot = true;
          saveLocalJadwalPoskoList(normalized);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('jadwal-posko-updated', { detail: normalized }));
          }
          cb(normalized);
        } else if (normalized.length > 0) {
          saveLocalJadwalPoskoList(normalized);
          cb(normalized);
        }
      },
      (err) => {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
          isActive = false;
          if (fallbackTimer) clearTimeout(fallbackTimer);
          try { unsub(); } catch {}
          return;
        }
        console.warn('Jadwal posko snapshot error:', err);
        if (!isFirestoreQuotaCooldownActive()) {
          fetchJadwalPoskoFromFirestore().then((items) => {
            if (isActive) cb(items);
          });
        }
      }
    );

    fallbackTimer = setTimeout(() => {
      if (isActive && !receivedServerSnapshot && !isFirestoreQuotaCooldownActive()) {
        fetchJadwalPoskoFromFirestore().then((items) => {
          if (isActive && !receivedServerSnapshot) {
            cb(items);
          }
        });
      }
    }, 4500);

    return () => {
      isActive = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      try { unsub(); } catch {}
    };
  } catch (e) {
    console.warn('Jadwal posko subscribe error:', e);
    cb(getLocalJadwalPoskoList());
    return () => {};
  }
};

export const saveJadwalPoskoItem = async (item: JadwalPoskoItem): Promise<boolean> => {
  const current = getLocalJadwalPoskoList();
  const idx = current.findIndex((x) => x.id === item.id);
  const now = new Date().toISOString();
  const updatedItem = {
    ...item,
    updatedAt: now,
  };

  let updatedList: JadwalPoskoItem[];
  if (idx >= 0) {
    updatedList = [...current];
    updatedList[idx] = updatedItem;
  } else {
    updatedList = [updatedItem, ...current];
  }

  saveLocalJadwalPoskoList(updatedList);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('jadwal-posko-updated', { detail: updatedList }));
  }

  if (!item.id) return true;

  const cleaned = cleanFirestoreData(updatedItem);
  const res = await resilientSetDoc(JADWAL_POSKO_COLLECTION, item.id, cleaned, { merge: true });
  const savedOk = res.synced || res.queued;
  if (savedOk && idx < 0) {
    const jumlahPetugas = Array.isArray(updatedItem.petugasKepling)
      ? updatedItem.petugasKepling.length
      : 0;
    kirimNotifTelegram({
      judul: '🚨 Jadwal Posko Baru',
      pengirim: updatedItem.createdByName || updatedItem.penanggungJawab || 'Kelurahan Mangga',
      lingkungan: updatedItem.lokasiPosko || 'Kelurahan Mangga',
      kategori: updatedItem.namaPosko || updatedItem.jenisPosko || 'Posko',
      ringkasan: `[${updatedItem.tanggal}] ${updatedItem.waktuMulai || ''} | PJ: ${updatedItem.penanggungJawab || '-'} | ${jumlahPetugas} petugas`,
    });
  }
  return savedOk;
};

export const deleteJadwalPoskoItem = async (id: string): Promise<boolean> => {
  markPoskoDeleted(id);
  const current = getLocalJadwalPoskoList();
  const filtered = current.filter((x) => x.id !== id);
  saveLocalJadwalPoskoList(filtered);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('jadwal-posko-updated', { detail: filtered }));
  }

  if (!id) return true;

  const res = await resilientDeleteDoc(JADWAL_POSKO_COLLECTION, id);
  return res.synced || res.queued;
};

const HARI_POSKO_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const sanitizePoskoKey = (poskoId: string): string => {
  const clean = String(poskoId || 'pk').replace(/[^a-zA-Z0-9_-]/g, '');
  if (clean.length <= 55) return clean;
  let h = 0;
  for (let i = 0; i < clean.length; i++) {
    h = (h * 31 + clean.charCodeAt(i)) | 0;
  }
  return `${clean.slice(0, 35)}_${Math.abs(h).toString(36)}`;
};

export const buildPoskoAttendanceReportId = (
  poskoId: string,
  nomorLingkungan: number
): string => `lap_pk_${sanitizePoskoKey(poskoId)}_lk${nomorLingkungan}`;

const formatDeviceClockWib = (d: Date = new Date()): string => {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} WIB`;
};

const getHariIndonesiaFromIso = (isoDate: string): string => {
  const parts = (isoDate || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return HARI_POSKO_ID[dt.getDay()] || 'Senin';
  }
  return HARI_POSKO_ID[new Date().getDay()] || 'Senin';
};

/**
 * Otomatis mencatat status absen Posko / Kegiatan Khusus yang telah dikonfirmasi
 * (HADIR, IZIN, TIDAK HADIR, SAKIT) ke dalam Laporan Harian Kepling
 * (Firestore `reports`, IndexedDB, LocalStorage) dan menghapus entri otomatis
 * hanya bila status direset ke Belum Hadir atau ditolak Admin.
 */
export const syncPoskoKehadiranToLaporanHarian = async (
  posko: JadwalPoskoItem,
  petugas: KeplingPetugasPosko
): Promise<void> => {
  if (!posko || !petugas || !petugas.nomorLingkungan) return;

  const LAPORAN_STORAGE_KEY = 'kepling_local_laporan_history_v2';
  const nowIso = new Date().toISOString();
  const reportId = buildPoskoAttendanceReportId(posko.id, petugas.nomorLingkungan);
  const acc = KEPLING_ACCOUNTS.find(
    (k) => k.nomorLingkungan === petugas.nomorLingkungan || k.id === petugas.keplingId
  );
  const profile = acc ? getEffectiveProfile(acc) : null;
  const roman = ROMAN_NUMERALS[petugas.nomorLingkungan - 1] || String(petugas.nomorLingkungan);
  const resolvedKeplingId = acc?.id || petugas.keplingId || `kepling_${petugas.nomorLingkungan}`;

  const getPoskoLabel = (jenis: JadwalPoskoItem['jenisPosko']): string => {
    switch (jenis) {
      case 'posko_trantibum':
        return 'Posko Trantibum';
      case 'posko_banjir':
        return 'Posko Kewaspadaan Banjir';
      case 'posko_bersih_sampah':
        return 'Posko Bersih Sampah';
      case 'piket_loket_pelayanan':
        return 'Piket Loket Pelayanan';
      case 'kegiatan_khusus':
        return 'Kegiatan Khusus';
      default:
        return posko.namaPosko || 'Posko Kelurahan';
    }
  };
  const jenisLabel = getPoskoLabel(posko.jenisPosko);
  const poskoName = posko.namaPosko || jenisLabel;
  const poskoTagPrefix = '[Absensi Posko]';

  const isConfirmedByAdmin =
    petugas.verifikasiAdminStatus === 'TERVERIFIKASI' ||
    posko.status === 'SELESAI' ||
    Boolean(petugas.diverifikasiAdminOleh);

  const shouldRecordToLaporan =
    petugas.verifikasiAdminStatus !== 'DITOLAK' &&
    (petugas.statusKehadiran === 'Hadir' ||
      ((petugas.statusKehadiran === 'Izin' ||
        petugas.statusKehadiran === 'Tidak Hadir' ||
        petugas.statusKehadiran === 'Sakit') &&
        isConfirmedByAdmin));


  if (shouldRecordToLaporan) {
    const statusUpper =
      petugas.statusKehadiran === 'Izin'
        ? 'IZIN'
        : petugas.statusKehadiran === 'Tidak Hadir'
        ? 'TIDAK HADIR'
        : petugas.statusKehadiran === 'Sakit'
        ? 'SAKIT'
        : 'HADIR';

    const poskoDetail = `${poskoTagPrefix} ${statusUpper}: ${poskoName} [${jenisLabel}] (${
      petugas.jamHadir || formatDeviceClockWib()
    }) di ${posko.lokasiPosko}${
      petugas.catatanSituasi?.trim() ? ` — ${petugas.catatanSituasi.trim()}` : ''
    }`;

    const isTrantibumHadir =
      posko.jenisPosko === 'posko_trantibum' && petugas.statusKehadiran === 'Hadir';
    const fotos =
      petugas.statusKehadiran === 'Hadir' && petugas.fotoKehadiranUrl
        ? [
            {
              id: `foto_${reportId}`,
              url: petugas.fotoKehadiranUrl,
              name: `Kehadiran_${posko.jenisPosko}_Lk${petugas.nomorLingkungan}.jpg`,
              timestamp: petugas.waktuUploadFoto || nowIso,
              kategori: isTrantibumHadir ? 'poskamling' : 'umum',
              keterangan: `${posko.namaPosko} (${petugas.jamHadir || ''})`,
            },
          ]
        : [];

    const reportItem: LaporanHarianItem = {
      id: reportId,
      keplingId: resolvedKeplingId,
      lingkungan: acc?.lingkungan || `Lingkungan ${roman}`,
      namaKepling: profile?.nama || acc?.nama || petugas.namaKepling,
      jabatan: acc?.jabatan || `Kepala Lingkungan ${roman}`,
      kelurahan: 'Kelurahan Mangga',
      kecamatan: 'Kecamatan Medan Tuntungan',
      hari: getHariIndonesiaFromIso(posko.tanggal),
      tanggal: posko.tanggal,
      tanggalLaporan: posko.tanggal,
      kinerja: {
        opsirPbbWp: 0,
        perlinsosKk: 0,
        ikdOrang: 0,
        bpjsKetenagakerjaanOrang: 0,
        ...(isTrantibumHadir
          ? {
              poskamlingAdaGiat: true,
              poskamlingStatus: 'Piket Posko Trantibum',
              poskamlingLokasi: posko.lokasiPosko,
              poskamlingJamOperasional: petugas.jamHadir || posko.waktuMulai,
              poskamlingKeterangan:
                petugas.catatanSituasi?.trim() || 'Piket malam Posko Trantibum Kelurahan.',
            }
          : {}),
        kegiatanLainnya: poskoDetail,
      },
      jumlahDokumentasi: fotos.length,
      dokumentasiFoto: fotos,
      petugasNama: profile?.nama || acc?.nama || petugas.namaKepling,
      petugasRole: 'kepling',
      uraianTugas: `Absensi ${poskoName} (${statusUpper})${
        petugas.jamHadir ? ` (${petugas.jamHadir})` : ''
      }`,
      catatanUmum: petugas.catatanSituasi?.trim()
        ? `Status ${statusUpper} (${jenisLabel}): ${petugas.catatanSituasi.trim()}`
        : `Tercatat otomatis dari Absensi ${jenisLabel} di ${posko.lokasiPosko} (Status: ${statusUpper}${
            petugas.diverifikasiAdminOleh
              ? `, dikonfirmasi oleh ${petugas.diverifikasiAdminOleh}`
              : ''
          }).`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };



    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sikepling-reports-updated', {
          detail: {
            upsertedReports: [reportItem],
            deletedIds: [],
            deletedKeplingIds: [resolvedKeplingId],
            stripDate: posko.tanggal,
            stripPrefix: poskoTagPrefix,
            stripAgendaName: poskoName,
          },
        })
      );
    }

    await saveSingleReportToIndexedDB(reportItem).catch(() => {});
    await resilientSetDoc('reports', reportItem.id, cleanFirestoreData(reportItem), {
      merge: true,
    }).catch(() => {});
  } else {


    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sikepling-reports-updated', {
          detail: {
            upsertedReports: [],
            deletedIds: [reportId],
            deletedKeplingIds: [resolvedKeplingId],
            stripDate: posko.tanggal,
            stripPrefix: poskoTagPrefix,
            stripAgendaName: poskoName,
          },
        })
      );
    }

    await deleteReportFromIndexedDB(reportId).catch(() => {});
    await resilientDeleteDoc('reports', reportId).catch(() => {});
  }
};

/**
 * Cek apakah keikutsertaan Kepling pada Posko (Trantibum, Banjir, Bersih Sampah, Piket Loket Pelayanan, Kegiatan Khusus)
 * sah dihitung sebagai poin kinerja (10%):
 * Wajib status Hadir, tidak ditolak admin, serta (telah unggah foto kehadiran ATAU terverifikasi Super Admin / status SELESAI).
 */
export const isKeplingPoskoDutyScored = (
  posko: JadwalPoskoItem,
  petugas: KeplingPetugasPosko
): boolean => {
  if (!posko || !petugas) return false;
  if (petugas.statusKehadiran !== 'Hadir') return false;
  if (petugas.verifikasiAdminStatus === 'DITOLAK') return false;
  const hasFoto = Boolean(petugas.fotoKehadiranUrl && petugas.fotoKehadiranUrl.trim().length > 0);
  const isAdminVerified =
    petugas.verifikasiAdminStatus === 'TERVERIFIKASI' ||
    posko.status === 'SELESAI' ||
    Boolean(petugas.jamHadir && petugas.jamHadir.includes('Verifikasi Admin'));
  return hasFoto || isAdminVerified;
};

/**
 * Update kehadiran Kepling bertugas (Jam hadir, foto, catatan, verifikasi admin)
 */
export const updateKeplingPoskoKehadiran = async (
  poskoId: string,
  keplingIdOrUser: string | Partial<UserAccount>,
  payload: {
    statusKehadiran: 'Hadir' | 'Belum Hadir' | 'Izin' | 'Sakit' | 'Tidak Hadir';
    jamHadir?: string;
    fotoKehadiranUrl?: string;
    catatanSituasi?: string;
    verifikasiAdminStatus?: 'TERVERIFIKASI' | 'DITOLAK' | null;
    diverifikasiAdminOleh?: string;
  }
): Promise<void> => {
  const list = getLocalJadwalPoskoList();
  const posko = list.find((p) => p.id === poskoId);
  if (!posko) return;

  const now = new Date().toISOString();
  const deviceWibTime = formatDeviceClockWib(new Date());

  const targetUser: Partial<UserAccount> =
    typeof keplingIdOrUser === 'string'
      ? {
          id: keplingIdOrUser,
          nomorLingkungan: parseLingkunganNumber(keplingIdOrUser) || undefined,
        }
      : keplingIdOrUser;

  let updatedTargetPetugas: KeplingPetugasPosko | undefined;

  const updatedPetugas = (posko.petugasKepling || []).map((k) => {
    if (isPetugasEntryMatchingKepling(k, targetUser)) {
      const nextVerifStatus =
        payload.verifikasiAdminStatus === null
          ? undefined
          : payload.verifikasiAdminStatus !== undefined
          ? payload.verifikasiAdminStatus
          : k.verifikasiAdminStatus;
      const nextPetugas: KeplingPetugasPosko = {
        ...k,
        statusKehadiran: payload.statusKehadiran,
        jamHadir: payload.jamHadir || deviceWibTime,
        fotoKehadiranUrl: payload.fotoKehadiranUrl || k.fotoKehadiranUrl,
        waktuUploadFoto: payload.fotoKehadiranUrl ? now : k.waktuUploadFoto,
        catatanSituasi: payload.catatanSituasi !== undefined ? payload.catatanSituasi : k.catatanSituasi,
        verifikasiAdminStatus: nextVerifStatus,
        diverifikasiAdminOleh:
          payload.verifikasiAdminStatus === null
            ? undefined
            : payload.diverifikasiAdminOleh || k.diverifikasiAdminOleh,
        diverifikasiAdminAt:
          payload.verifikasiAdminStatus === null
            ? undefined
            : payload.verifikasiAdminStatus
            ? now
            : k.diverifikasiAdminAt,
      };
      updatedTargetPetugas = nextPetugas;
      return nextPetugas;
    }
    return k;
  });

  // Jika ada petugas yang hadir, ubah status posko jadi BERLANGSUNG jika tadinya TERJADWAL
  let newStatus = posko.status;
  if (posko.status === 'TERJADWAL' && payload.statusKehadiran === 'Hadir') {
    newStatus = 'BERLANGSUNG';
  }

  const updatedPosko: JadwalPoskoItem = {
    ...posko,
    status: newStatus,
    petugasKepling: updatedPetugas,
    updatedAt: now,
  };

  const savedOk = await saveJadwalPoskoItem(updatedPosko);

  if (
    savedOk &&
    updatedTargetPetugas &&
    (payload.statusKehadiran === 'Hadir' ||
      payload.statusKehadiran === 'Izin' ||
      payload.statusKehadiran === 'Sakit' ||
      payload.statusKehadiran === 'Tidak Hadir')
  ) {
    const lingkunganPetugas =
      updatedTargetPetugas.lingkungan ||
      (updatedTargetPetugas.nomorLingkungan
        ? `Lingkungan ${ROMAN_NUMERALS[updatedTargetPetugas.nomorLingkungan - 1] || updatedTargetPetugas.nomorLingkungan}`
        : updatedPosko.lokasiPosko || '');
    const ringkasanParts = [
      `[${updatedPosko.tanggal}] Status: ${payload.statusKehadiran}`,
    ];
    if (updatedTargetPetugas.jamHadir) {
      ringkasanParts.push(`Jam: ${updatedTargetPetugas.jamHadir}`);
    }
    if (updatedTargetPetugas.catatanSituasi) {
      ringkasanParts.push(updatedTargetPetugas.catatanSituasi);
    }
    kirimNotifTelegram({
      judul: '✅ Absensi Petugas Posko',
      pengirim: updatedTargetPetugas.namaKepling || 'Petugas Posko',
      lingkungan: lingkunganPetugas,
      kategori: `${updatedPosko.namaPosko || 'Posko'} · ${payload.statusKehadiran}`,
      ringkasan: ringkasanParts.join(' | '),
    });
  }

  if (updatedTargetPetugas) {
    await syncPoskoKehadiranToLaporanHarian(updatedPosko, updatedTargetPetugas).catch(() => {});
  }
};

/**
 * Tandai posko telah SELESAI oleh Lurah atau Kasi Trantibum
 */
export const selesaikanPosko = async (
  poskoId: string,
  verifikator: {
    nama: string;
    role: string;
    catatan?: string;
  }
): Promise<void> => {
  const list = getLocalJadwalPoskoList();
  const posko = list.find((p) => p.id === poskoId);
  if (!posko) return;

  const now = new Date().toISOString();
  const updatedPetugas = (posko.petugasKepling || []).map((k) =>
    (k.statusKehadiran === 'Hadir' ||
      k.statusKehadiran === 'Izin' ||
      k.statusKehadiran === 'Sakit' ||
      k.statusKehadiran === 'Tidak Hadir') &&
    k.verifikasiAdminStatus !== 'DITOLAK'
      ? {
          ...k,
          verifikasiAdminStatus: 'TERVERIFIKASI' as const,
          diverifikasiAdminOleh: verifikator.nama,
          diverifikasiAdminAt: now,
        }
      : k
  );
  const updatedPosko: JadwalPoskoItem = {
    ...posko,
    status: 'SELESAI',
    selesaiAt: now,
    catatanSelesai: verifikator.catatan || 'Posko telah selesai dan daftar hadir diverifikasi lengkap.',
    diverifikasiOlehNama: verifikator.nama,
    diverifikasiOlehRole: verifikator.role,
    petugasKepling: updatedPetugas,
    updatedAt: now,
  };

  await saveJadwalPoskoItem(updatedPosko);

  await Promise.all(
    updatedPetugas
      .filter((k) => k.statusKehadiran !== 'Belum Hadir')
      .map((k) => syncPoskoKehadiranToLaporanHarian(updatedPosko, k).catch(() => {}))
  );
};
