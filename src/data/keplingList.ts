import { UserAccount } from '../types';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from '../lib/firebase';
import { doc, getDoc, setDoc, deleteDoc, getDocs, collection } from 'firebase/firestore';

export interface KeplingInfo {
  nomor: number;
  namaLingkungan: string;
  namaKepling: string;
  telepon: string;
}

export const ROMAN_NUMERALS = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
  'XXI', 'XXII', 'XXIII', 'XXIV',
];

/**
 * Data Resmi 24 Kepala Lingkungan Kelurahan Mangga
 */
export const KEPLING_DATA_RESMI: { nomor: number; namaKepling: string; telepon: string }[] = [
  { nomor: 1, namaKepling: 'Juan Prananta Purba', telepon: '08126010001' },
  { nomor: 2, namaKepling: 'Zulkarnaen Tarigan', telepon: '08126010002' },
  { nomor: 3, namaKepling: 'Benny Irwansyah Sembiring', telepon: '08126010003' },
  { nomor: 4, namaKepling: 'Andi Lopiga Sembiring', telepon: '08126010004' },
  { nomor: 5, namaKepling: 'Eduard Ergunanta Tarigan', telepon: '08126010005' },
  { nomor: 6, namaKepling: 'Nella Diva Filola Bangun', telepon: '08126010006' },
  { nomor: 7, namaKepling: 'Salsalina Br Bangun', telepon: '08126010007' },
  { nomor: 8, namaKepling: 'Reni Septiana', telepon: '08126010008' },
  { nomor: 9, namaKepling: 'Teruna Irawan', telepon: '08126010009' },
  { nomor: 10, namaKepling: 'Dina Novri Maulita', telepon: '08126010010' },
  { nomor: 11, namaKepling: 'Zulaiha Lubis', telepon: '08126010011' },
  { nomor: 12, namaKepling: 'Diki Alimsar', telepon: '08126010012' },
  { nomor: 13, namaKepling: 'Anton Perwira Bangun', telepon: '08126010013' },
  { nomor: 14, namaKepling: 'Dessy Novianti Lubis', telepon: '08126010014' },
  { nomor: 15, namaKepling: 'M. Rizky Dwilianto Sembiring', telepon: '08126010015' },
  { nomor: 16, namaKepling: 'Leo Said Eden Ginting', telepon: '08126010016' },
  { nomor: 17, namaKepling: 'Roy Rinaldi Tambunan', telepon: '08126010017' },
  { nomor: 18, namaKepling: 'Yuda Prabowo', telepon: '08126010018' },
  { nomor: 19, namaKepling: 'Frimonta Sebayang', telepon: '08126010019' },
  { nomor: 20, namaKepling: 'Maradu Tua', telepon: '08126010020' },
  { nomor: 21, namaKepling: 'Muhammad Shiddiq', telepon: '08126010021' },
  { nomor: 22, namaKepling: 'Dicky Ardian Depari', telepon: '08126010022' },
  { nomor: 23, namaKepling: 'Hasanuddin Sitepu, ST', telepon: '08126010023' },
  { nomor: 24, namaKepling: 'Daniel Dianta Tarigan', telepon: '08126010024' },
];

export const SUPER_ADMIN_ACCOUNT: UserAccount = {
  id: 'super_admin',
  aliases: ['admin_1', 'admin', 'superadmin', 'lurah'],
  role: 'super_admin',
  lingkungan: 'Kantor Kelurahan',
  nama: 'SUPER ADMIN',
  jabatan: 'Super Administrator Kelurahan Mangga',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'mangga2026',
  legacyPasswords: ['superadmin2026'],
};

export const SEKRETARIS_ACCOUNT: UserAccount = {
  id: 'sekretaris',
  aliases: ['sekretaris_lurah', 'seklur'],
  role: 'sekretaris',
  lingkungan: 'Kantor Kelurahan',
  nama: 'Sekretaris Kelurahan (Seklur)',
  jabatan: 'Sekretaris Lurah Kelurahan Mangga',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'sekretaris2026',
};

export const KASI_PEMERINTAHAN_ACCOUNT: UserAccount = {
  id: 'kasi_pemerintahan',
  aliases: ['kasi_pem', 'pemerintahan'],
  role: 'kasi_pemerintahan',
  lingkungan: 'Kantor Kelurahan',
  nama: 'KASI TATA PEMERINTAHAN',
  jabatan: 'Kepala Seksi Tata Pemerintahan (PBB)',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'pem_mangga2026',
};

export const KASI_PEMBANGUNAN_ACCOUNT: UserAccount = {
  id: 'kasi_pembangunan',
  aliases: ['kasi_bang', 'pembangunan'],
  role: 'kasi_pembangunan',
  lingkungan: 'Kantor Kelurahan',
  nama: 'KASI PEMBANGUNAN',
  jabatan: 'Kepala Seksi Pembangunan (Perlinsos)',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'bang_mangga2026',
};

export const KASI_TRANTIBUM_ACCOUNT: UserAccount = {
  id: 'kasi_trantibum',
  aliases: ['kasi_trantib', 'trantibum'],
  role: 'kasi_trantibum',
  lingkungan: 'Kantor Kelurahan',
  nama: 'KASI KETENTRAMAN & KETERTIBAN UMUM',
  jabatan: 'Kepala Seksi Ketentraman & Ketertiban Umum (Trantibum)',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'trantib_mangga2026',
  legacyPasswords: ['tran_mangga2026'],
};

export const KASI_ACCOUNTS: UserAccount[] = [
  KASI_PEMERINTAHAN_ACCOUNT,
  KASI_PEMBANGUNAN_ACCOUNT,
  KASI_TRANTIBUM_ACCOUNT,
];

export const PETUGAS_BAPENDA_ACCOUNT: UserAccount = {
  id: 'petugas_bapenda',
  aliases: ['bapenda', 'bapenda_medan'],
  role: 'petugas_bapenda',
  lingkungan: 'Bapenda Kota Medan',
  nama: 'PETUGAS BAPENDA KOTA MEDAN',
  jabatan: 'Pengawas / Auditor Pajak Daerah Bapenda Medan (Lihat Saja)',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'bapenda2026',
};

export const NAMA_KETUA_TP_PKK = 'Ny. Fransiska Fery Arapenta Tarigan';
export const NAMA_SEKRETARIS_PKK = 'Nur Aisyah Dewi, A.Md';

export const KETUA_PKK_KELURAHAN_ACCOUNT: UserAccount = {
  id: 'ketua_pkk',
  aliases: ['pkk_kelurahan', 'pkk'],
  role: 'ketua_pkk_kelurahan',
  lingkungan: 'Kantor Kelurahan Mangga',
  nama: 'Ny. Fransiska Fery Arapenta Tarigan',
  namaLengkap: 'Ny. Fransiska Fery Arapenta Tarigan',
  jabatan: 'Ketua Tim Penggerak PKK Kelurahan Mangga',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'pkk_mangga2026',
};

export const SEKRETARIS_PKK_ACCOUNT: UserAccount = {
  id: 'sekretaris_pkk',
  aliases: ['sekretaris_tp_pkk'],
  role: 'sekretaris_pkk',
  lingkungan: 'Kantor Kelurahan Mangga',
  nama: 'Nur Aisyah Dewi, A.Md',
  namaLengkap: 'Nur Aisyah Dewi, A.Md',
  jabatan: 'Sekretaris Tim Penggerak PKK Kelurahan Mangga',
  kelurahan: 'Kelurahan Mangga',
  kecamatan: 'Kecamatan Medan Tuntungan',
  password: 'sekretaris_pkk2026',
};

export const KETUA_POKJA_ACCOUNTS: UserAccount[] = [
  {
    id: 'pokja_1',
    role: 'ketua_pokja',
    lingkungan: 'Kelurahan Mangga',
    nama: 'Ketua Pokja I TP-PKK',
    jabatan: 'Ketua Pokja I (Pancasila & Gotong Royong)',
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    password: 'pokja1_2026',
  },
  {
    id: 'pokja_2',
    role: 'ketua_pokja',
    lingkungan: 'Kelurahan Mangga',
    nama: 'Ketua Pokja II TP-PKK',
    jabatan: 'Ketua Pokja II (Pendidikan & UP2K)',
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    password: 'pokja2_2026',
  },
  {
    id: 'pokja_3',
    role: 'ketua_pokja',
    lingkungan: 'Kelurahan Mangga',
    nama: 'Ketua Pokja III TP-PKK',
    jabatan: 'Ketua Pokja III (Pangan, Sandang, Rumah Sehat)',
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    password: 'pokja3_2026',
  },
  {
    id: 'pokja_4',
    role: 'ketua_pokja',
    lingkungan: 'Kelurahan Mangga',
    nama: 'Ketua Pokja IV TP-PKK',
    jabatan: 'Ketua Pokja IV (Kesehatan, Posyandu, PHBS, LH)',
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    password: 'pokja4_2026',
  },
];

export const KEPLING_ACCOUNTS: UserAccount[] = Array.from({ length: 24 }, (_, i) => {
  const nomor = i + 1;
  const roman = ROMAN_NUMERALS[i];
  const item = KEPLING_DATA_RESMI[i];
  const padNomor = String(nomor).padStart(2, '0');
  return {
    id: `kepling_${nomor}`,
    aliases: [`kepling${nomor}`, `kepling_${roman.toLowerCase()}`],
    role: 'kepling',
    lingkungan: `Lingkungan ${roman}`,
    nomorLingkungan: nomor,
    nama: item ? item.namaKepling : `Kepala Lingkungan ${roman}`,
    jabatan: `Kepala Lingkungan ${roman}`,
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    telepon: item?.telepon,
    password: `mangga${padNomor}`,
    legacyPasswords: [`kepling${nomor}2026`, `mangga${nomor}`],
  };
});

export const DEFAULT_PKK_LINGKUNGAN_NAMES: string[] = [
  'Anggi Prisilya Br. Sembiring', // Lingkungan I
  'Ny. Zulkarnaen Tarigan', // Lingkungan II
  'Dewi artati', // Lingkungan III
  'Leonila Br Ginting', // Lingkungan IV
  'Ny. Eduard Ergunanta Tarigan', // Lingkungan V
  'Ponianti', // Lingkungan VI
  'Ny. Salsalina Br Bangun', // Lingkungan VII
  'Sri nuraisyah', // Lingkungan VIII
  'Irmaini', // Lingkungan IX
  'Suriati Emma Maria Br Sipayung', // Lingkungan X
  'Rohinsa Br. Lumbangaol', // Lingkungan XI
  'Rosita', // Lingkungan XII
  'Ny. Anton Perwira Bangun', // Lingkungan XIII
  'Ny. Dessy Novianti Lubis', // Lingkungan XIV
  'Juliani Barus', // Lingkungan XV
  'Ny. Leo Said Eden Ginting', // Lingkungan XVI
  'Ziah Ananda Putri', // Lingkungan XVII
  'Ny. Yuda Prabowo', // Lingkungan XVIII
  'Nurlinda', // Lingkungan XIX
  'Ny. Maradu Tua', // Lingkungan XX
  'Fitrianni Tanjung', // Lingkungan XXI
  'Ny. Dicky Ardian Depari', // Lingkungan XXII
  'Ny. Hasanuddin Sitepu', // Lingkungan XXIII
  'Ny. Daniel Dianta Tarigan', // Lingkungan XXIV
];

export const KETUA_PKK_LINGKUNGAN_ACCOUNTS: UserAccount[] = Array.from({ length: 24 }, (_, i) => {
  const nomor = i + 1;
  const roman = ROMAN_NUMERALS[i];
  const padNomor = String(nomor).padStart(2, '0');
  const defaultNama = DEFAULT_PKK_LINGKUNGAN_NAMES[i] || `Ketua PKK Lingkungan ${roman}`;
  return {
    id: `pkk_lingkungan_${nomor}`,
    aliases: [`pkk_ling_${nomor}`, `pkklingkungan_${nomor}`, `pkk_${nomor}`, `pkkl_${nomor}`],
    role: 'ketua_pkk_lingkungan',
    lingkungan: `Lingkungan ${roman}`,
    nomorLingkungan: nomor,
    nama: defaultNama,
    jabatan: `Ketua Tim Penggerak PKK Lingkungan ${roman}`,
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    password: `pkkmangga${padNomor}`,
    legacyPasswords: [`pkkling${nomor}2026`, `pkkmangga${nomor}`],
  };
});

export const POSYANDU_ILP_UNITS: {
  id: string;
  nomor: number;
  roman: string;
  username: string;
  namaPosyandu: string;
}[] = Array.from({ length: 10 }, (_, i) => {
  const nomor = i + 1;
  const roman = ROMAN_NUMERALS[i];
  const username = `posyandu${nomor}`;
  return {
    id: username,
    nomor,
    roman,
    username,
    namaPosyandu: `Posyandu Mangga ${roman}`,
  };
});

export const POSYANDU_ILP_ACCOUNTS: UserAccount[] = POSYANDU_ILP_UNITS.map((unit) => {
  const padNomor = String(unit.nomor).padStart(2, '0');
  const romanLower = unit.roman.toLowerCase();
  return {
    id: unit.username,
    aliases: [
      `posyandu_${unit.nomor}`,
      `posyandu_${romanLower}`,
      `posyandu_mangga_${unit.nomor}`,
      `posyandu_mangga_${romanLower}`,
    ],
    role: 'posyandu_ilp',
    lingkungan: unit.namaPosyandu,
    namaPosyandu: unit.namaPosyandu,
    nomorPosyandu: unit.nomor,
    nama: `Ketua ${unit.namaPosyandu}`,
    jabatan: `Ketua ${unit.namaPosyandu}`,
    kelurahan: 'Kelurahan Mangga',
    kecamatan: 'Kecamatan Medan Tuntungan',
    password: `posyandu${padNomor}`,
    legacyPasswords: [`posyandu${unit.nomor}_2027`, `posyandu${unit.nomor}2027`],
  };
});

export const ALL_ACCOUNTS: UserAccount[] = [
  SUPER_ADMIN_ACCOUNT,
  SEKRETARIS_ACCOUNT,
  ...KASI_ACCOUNTS,
  PETUGAS_BAPENDA_ACCOUNT,
  KETUA_PKK_KELURAHAN_ACCOUNT,
  SEKRETARIS_PKK_ACCOUNT,
  ...KETUA_POKJA_ACCOUNTS,
  ...KEPLING_ACCOUNTS,
  ...KETUA_PKK_LINGKUNGAN_ACCOUNTS,
  ...POSYANDU_ILP_ACCOUNTS,
];

export const KEPLING_LIST: KeplingInfo[] = KEPLING_DATA_RESMI.map((k, i) => ({
  nomor: k.nomor,
  namaLingkungan: `Lingkungan ${ROMAN_NUMERALS[i]}`,
  namaKepling: k.namaKepling,
  telepon: k.telepon,
}));

const LEGACY_CUSTOM_PASSWORDS_KEY = 'sikepling_custom_passwords_v1';
const CUSTOM_PROFILES_KEY = 'sikepling_custom_profiles_v1';

// Cache kata sandi khusus HANYA di memori sesi aktif (tidak disimpan massal di localStorage)
const sessionCustomPasswords: Record<string, string> = {};

export const clearLegacyPasswordLocalStorage = (): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGACY_CUSTOM_PASSWORDS_KEY);
    }
  } catch {}
};

// Bersihkan sisa penyimpanan massal kata sandi lama di browser secara otomatis
clearLegacyPasswordLocalStorage();

export const getCustomPasswords = (): Record<string, string> => {
  return { ...sessionCustomPasswords };
};

export const hasCustomPassword = (accountId: string): boolean => {
  return Boolean(sessionCustomPasswords[accountId]);
};

export const getEffectivePassword = (account: UserAccount | string): string => {
  const id = typeof account === 'string' ? account : account?.id;
  const defaultPass =
    typeof account === 'string'
      ? ALL_ACCOUNTS.find((a) => a.id === id || (a.aliases && a.aliases.includes(id)))?.password ||
        '123456'
      : account?.password || '123456';
  return (id && sessionCustomPasswords[id]) || defaultPass;
};

/**
 * Ambil 1 dokumen kata sandi milik akun target saja dari `account_passwords/{accountId}`
 * menggunakan `getDoc` (tanpa membaca seluruh koleksi & tanpa menyimpan ke localStorage).
 */
export const fetchAccountPasswordFromFirestore = async (
  accountId: string
): Promise<string | null> => {
  const cleanId = (accountId || '').trim();
  if (!cleanId) return null;
  clearLegacyPasswordLocalStorage();

  if (!db || isFirestoreQuotaCooldownActive()) {
    return sessionCustomPasswords[cleanId] || null;
  }

  try {
    const snap = await getDoc(doc(db, 'account_passwords', cleanId));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      const remotePass = typeof data?.password === 'string' ? data.password.trim() : '';
      if (remotePass) {
        sessionCustomPasswords[cleanId] = remotePass;
        return remotePass;
      }
    } else {
      delete sessionCustomPasswords[cleanId];
    }
    return null;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    return sessionCustomPasswords[cleanId] || null;
  }
};

export const verifyAccountPassword = (
  accountOrId: UserAccount | string,
  enteredPass: string
): boolean => {
  const trimmed = (enteredPass || '').trim();
  if (!trimmed) return false;

  const targetAccount =
    typeof accountOrId === 'string'
      ? ALL_ACCOUNTS.find(
          (a) => a.id === accountOrId || (a.aliases && a.aliases.includes(accountOrId))
        ) || findAccountByUsername(accountOrId)
      : accountOrId;

  if (!targetAccount) return false;

  // Jika akun memiliki kata sandi kustom aktif pada sesi ini, hanya terima kata sandi tersebut
  const customPass = sessionCustomPasswords[targetAccount.id];
  if (customPass) {
    return customPass === trimmed;
  }

  // Validasi kata sandi bawaan milik akun target
  if (targetAccount.password === trimmed) return true;

  // Validasi kata sandi lama khusus milik akun target (bila dikonfigurasi)
  if (targetAccount.legacyPasswords && targetAccount.legacyPasswords.includes(trimmed)) {
    return true;
  }

  return false;
};

/**
 * Verifikasi login dengan membaca HANYA 1 dokumen target `account_passwords/{accountId}`.
 * Tidak ada master bypass password dan tidak ada sinkronisasi massal ke localStorage.
 */
export const verifyAccountPasswordWithServer = async (
  accountOrId: UserAccount | string,
  enteredPass: string
): Promise<boolean> => {
  const trimmed = (enteredPass || '').trim();
  if (!trimmed) return false;

  const targetAccount =
    typeof accountOrId === 'string'
      ? ALL_ACCOUNTS.find(
          (a) => a.id === accountOrId || (a.aliases && a.aliases.includes(accountOrId))
        ) || findAccountByUsername(accountOrId)
      : accountOrId;

  if (!targetAccount) return false;

  const remotePass = await fetchAccountPasswordFromFirestore(targetAccount.id);
  if (remotePass) {
    return remotePass === trimmed;
  }

  return verifyAccountPassword(targetAccount, trimmed);
};

export const saveCustomPassword = async (accountId: string, newPass: string): Promise<void> => {
  const cleanId = (accountId || '').trim();
  const trimmed = (newPass || '').trim();
  if (!cleanId || !trimmed) return;

  clearLegacyPasswordLocalStorage();
  sessionCustomPasswords[cleanId] = trimmed;

  // 1. Sync to server background (optional local dev endpoint)
  try {
    fetch('/api/passwords', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: cleanId, newPassword: trimmed }),
    }).catch(() => {});
  } catch {}

  // 2. Tulis HANYA 1 dokumen target pada koleksi `account_passwords/{accountId}`
  if (db && !isFirestoreQuotaCooldownActive()) {
    const now = new Date().toISOString();
    await setDoc(
      doc(db, 'account_passwords', cleanId),
      {
        accountId: cleanId,
        password: trimmed,
        updatedAt: now,
      },
      { merge: true }
    );
  }
};

export const resetCustomPassword = async (accountId: string): Promise<void> => {
  const cleanId = (accountId || '').trim();
  if (!cleanId) return;

  clearLegacyPasswordLocalStorage();
  delete sessionCustomPasswords[cleanId];

  try {
    fetch('/api/passwords/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: cleanId }),
    }).catch(() => {});
  } catch {}

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      await deleteDoc(doc(db, 'account_passwords', cleanId));
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      }
    }
  }
};

export const getCustomProfiles = (): Record<string, any> => {
  try {
    const raw = localStorage.getItem(CUSTOM_PROFILES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const saveCustomProfile = (
  accountOrId: string | UserAccount | { accountId?: string; id?: string; [key: string]: any },
  updates?: Partial<UserAccount>
): UserAccount => {
  let accountId = '';
  let patch: Partial<UserAccount> = {};

  if (typeof accountOrId === 'string') {
    accountId = accountOrId;
    patch = updates || {};
  } else if (accountOrId && typeof accountOrId === 'object') {
    accountId = (accountOrId as any).accountId || (accountOrId as any).id || '';
    patch = updates ? { ...accountOrId, ...updates } : { ...accountOrId };
  }

  // Find base account
  const baseAccount =
    ALL_ACCOUNTS.find(
      (a) => a.id === accountId || (a.aliases && a.aliases.includes(accountId))
    ) || findAccountByUsername(accountId);

  const cleanNama =
    patch.nama !== undefined
      ? String(patch.nama).trim()
      : baseAccount?.nama || accountId;
  const cleanTelepon =
    patch.telepon !== undefined
      ? String(patch.telepon).trim()
      : baseAccount?.telepon || '';
  const resolvedRole = baseAccount ? baseAccount.role : (patch.role as any) || 'kepling';
  const isPosyanduAccount = resolvedRole === 'posyandu_ilp';
  const cleanNamaKetua = isPosyanduAccount
    ? patch.namaKetua !== undefined
      ? String(patch.namaKetua).trim()
      : cleanNama
    : '';

  // Merge full valid UserAccount
  const updatedAccount: UserAccount = {
    ...(baseAccount || {
      id: accountId,
      role: (patch.role as any) || 'kepling',
      lingkungan: patch.lingkungan || 'Kelurahan Mangga',
      nama: cleanNama,
      jabatan: patch.jabatan || 'Pengguna',
      kelurahan: 'Kelurahan Mangga',
      kecamatan: 'Kecamatan Medan Tuntungan',
      password: '123456',
    }),
    ...patch,
    id: baseAccount ? baseAccount.id : accountId,
    role: resolvedRole,
    nama: cleanNama,
    ...(isPosyanduAccount ? { namaKetua: cleanNamaKetua } : {}),
    telepon: cleanTelepon,
  };

  // 1. Save to localStorage map
  try {
    const map = getCustomProfiles();
    map[updatedAccount.id] = {
      accountId: updatedAccount.id,
      nama: cleanNama,
      ...(isPosyanduAccount ? { namaKetua: cleanNamaKetua } : {}),
      telepon: cleanTelepon,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(CUSTOM_PROFILES_KEY, JSON.stringify(map));
  } catch (err) {
    console.warn('Failed to save profile to localStorage:', err);
  }

  // 2. Sync to server API in background (/api/profiles)
  try {
    fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: updatedAccount.id,
        nama: cleanNama,
        ...(isPosyanduAccount ? { namaKetua: cleanNamaKetua } : {}),
        telepon: cleanTelepon,
      }),
    }).catch(() => {});
  } catch {}

  // 3. Sync to Firebase Firestore in background
  try {
    if (db && updatedAccount.id) {
      const now = new Date().toISOString();
      const extraPosyandu = isPosyanduAccount ? { namaKetua: cleanNamaKetua } : {};
      setDoc(
        doc(db, 'user_profiles', updatedAccount.id),
        {
          accountId: updatedAccount.id,
          nama: cleanNama,
          ...extraPosyandu,
          telepon: cleanTelepon,
          updatedAt: now,
        },
        { merge: true }
      ).catch(() => {});

      setDoc(
        doc(db, 'user_accounts', updatedAccount.id),
        {
          nama: cleanNama,
          ...extraPosyandu,
          telepon: cleanTelepon,
          updatedAt: now,
        },
        { merge: true }
      ).catch(() => {});

      setDoc(
        doc(db, 'account_profiles', updatedAccount.id),
        {
          accountId: updatedAccount.id,
          nama: cleanNama,
          ...extraPosyandu,
          telepon: cleanTelepon,
          updatedAt: now,
        },
        { merge: true }
      ).catch(() => {});
    }
  } catch {}

  return updatedAccount;
};

export const resetCustomProfile = (accountId: string): void => {
  try {
    const map = getCustomProfiles();
    delete map[accountId];
    localStorage.setItem(CUSTOM_PROFILES_KEY, JSON.stringify(map));
  } catch {}
};

export const extractLingkunganNumber = (text: string): number | null => {
  if (!text) return null;
  const str = text.toUpperCase();

  // Roman numerals sorted by length descending so XXIV matches before IV
  const romanOrder = [
    'XXIV', 'XXIII', 'XXII', 'XXI', 'XX', 'XIX', 'XVIII', 'XVII', 'XVI', 'XV',
    'XIV', 'XIII', 'XII', 'XI', 'X', 'IX', 'VIII', 'VII', 'VI', 'V',
    'IV', 'III', 'II', 'I'
  ];
  for (const r of romanOrder) {
    const regex = new RegExp(`(?:LINGKUNGAN|LING|LINGK|L)[\\s\\-_\\.]*${r}\\b`, 'i');
    if (regex.test(str)) {
      const idx = ROMAN_NUMERALS.indexOf(r);
      if (idx !== -1) return idx + 1;
    }
  }

  const digitMatch = str.match(/(?:LINGKUNGAN|LING|LINGK|L)[\s\-_\.]*(\d+)/i);
  if (digitMatch) {
    const num = parseInt(digitMatch[1], 10);
    if (num >= 1 && num <= 24) return num;
  }

  const anyRomanMatch = str.match(/\b(XXIV|XXIII|XXII|XXI|XX|XIX|XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/);
  if (anyRomanMatch) {
    const idx = ROMAN_NUMERALS.indexOf(anyRomanMatch[1]);
    if (idx !== -1) return idx + 1;
  }

  return null;
};



export const getEffectiveProfile = (account: UserAccount): UserAccount => {
  if (!account) return account;
  const map = getCustomProfiles();
  const custom = map[account.id];

  // Dynamic Lookup from custom profiles

  // Auto-Fix (Self-Healing) for Sekretaris PKK if still using old default names
  if (account.id === 'sekretaris_pkk') {
    const currentName = custom?.nama || account.nama || '';
    const isOldPlaceholder =
      currentName.includes('Ny. Sekretaris') ||
      currentName === 'Ny. Sekretaris PKK Kelurahan Mangga' ||
      currentName === 'sekretaris_pkk';

    if (isOldPlaceholder) {
      return {
        ...account,
        nama: NAMA_SEKRETARIS_PKK,
        namaLengkap: NAMA_SEKRETARIS_PKK,
      };
    }
  }

  // Auto-Fix (Self-Healing) for PKK Lingkungan accounts if name is generic placeholder
  if (account.id && account.id.startsWith('pkk_lingkungan_')) {
    const numMatch = account.id.match(/pkk_lingkungan_(\d+)/);
    if (numMatch) {
      const idx = parseInt(numMatch[1], 10) - 1;
      const expectedName = DEFAULT_PKK_LINGKUNGAN_NAMES[idx];
      const currentName = custom?.nama || account.nama || '';
      if (expectedName && (currentName.startsWith('Ketua PKK Lingkungan') || currentName.includes('Ketua PKK'))) {
        return {
          ...account,
          nama: expectedName,
        };
      }
    }
  }

  const effectiveNama =
    custom?.nama && String(custom.nama).trim()
      ? String(custom.nama).trim()
      : account.nama;

  let resolvedNamaKetua: string | undefined = account.namaKetua;
  if (account.role === 'posyandu_ilp') {
    const unitLabel = String(account.namaPosyandu || account.lingkungan || '').trim();
    const defaultGeneric = unitLabel ? `ketua ${unitLabel}`.toLowerCase() : '';
    const isGenericDefault = (val: string): boolean => {
      const lower = val.trim().toLowerCase();
      if (!lower) return true;
      if (defaultGeneric && lower === defaultGeneric) return true;
      if (unitLabel && lower === unitLabel.toLowerCase()) return true;
      return false;
    };

    const customKetua = custom?.namaKetua ? String(custom.namaKetua).trim() : '';
    const accountKetua = account.namaKetua ? String(account.namaKetua).trim() : '';
    const customNama = custom?.nama ? String(custom.nama).trim() : '';
    const accountNama = account.nama ? String(account.nama).trim() : '';

    if (customKetua && !isGenericDefault(customKetua)) {
      resolvedNamaKetua = customKetua;
    } else if (accountKetua && !isGenericDefault(accountKetua)) {
      resolvedNamaKetua = accountKetua;
    } else if (customNama && !isGenericDefault(customNama)) {
      resolvedNamaKetua = customNama;
    } else if (accountNama && !isGenericDefault(accountNama)) {
      resolvedNamaKetua = accountNama;
    } else {
      resolvedNamaKetua = '';
    }
  }

  return {
    ...account,
    nama: effectiveNama,
    ...(account.role === 'posyandu_ilp' ? { namaKetua: resolvedNamaKetua || '' } : {}),
    telepon: custom?.telepon !== undefined ? String(custom.telepon).trim() : account.telepon,
  };
};

/**
 * Mengembalikan default Nama Ketua / Petugas Pelapor (`namaPelapor`) untuk Laporan Posyandu >= 2027:
 * 1. `user.namaKetua` (Nama yang disimpan di Profil Saya akun Posyandu), jika tidak kosong
 * 2. Jika kosong, fallback ke `user.namaPosyandu` (mis. `Posyandu Mangga I`–`X`).
 */
export const resolveDefaultPosyanduPelaporName = (
  user: UserAccount,
  selectedUnitName?: string
): string => {
  const effective = getEffectiveProfile(user);
  if (effective.role === 'posyandu_ilp') {
    const namaKetua = String(effective.namaKetua || '').trim();
    if (namaKetua) return namaKetua;
    return String(effective.namaPosyandu || selectedUnitName || effective.lingkungan || '').trim();
  }

  if (selectedUnitName) {
    const matchedUnitAcc = POSYANDU_ILP_ACCOUNTS.find(
      (a) =>
        (a.namaPosyandu || '').toLowerCase() === selectedUnitName.trim().toLowerCase()
    );
    if (matchedUnitAcc) {
      const effectiveUnit = getEffectiveProfile(matchedUnitAcc);
      const unitKetua = String(effectiveUnit.namaKetua || '').trim();
      if (unitKetua) return unitKetua;
      return String(effectiveUnit.namaPosyandu || selectedUnitName).trim();
    }
  }

  return String(effective.nama || selectedUnitName || '').trim();
};

export interface FixedAccountOption {
  id: string;
  username: string;
  label: string;
  role: string;
}

export const findAccountByUsername = (username: string): UserAccount | undefined => {
  const q = (username || '').toLowerCase().trim();
  if (!q) return undefined;

  // Direct match on ID or aliases
  const matched = ALL_ACCOUNTS.find((a) => {
    if (a.id.toLowerCase() === q) return true;
    if (a.aliases && a.aliases.some((alias) => alias.toLowerCase() === q)) return true;
    if ((a as any).username && (a as any).username.toLowerCase() === q) return true;
    return false;
  });
  if (matched) return matched;

  // Specific alias patterns
  if (
    q === 'admin' ||
    q === 'superadmin' ||
    q === 'super_admin' ||
    q === 'admin_1' ||
    q === 'lurah'
  ) {
    return SUPER_ADMIN_ACCOUNT;
  }
  if (q === 'sekretaris' || q === 'seklur' || q === 'sekretaris_lurah') {
    return SEKRETARIS_ACCOUNT;
  }
  if (q === 'pemerintahan' || q === 'kasi_pem' || q === 'kasi_pemerintahan') {
    return KASI_PEMERINTAHAN_ACCOUNT;
  }
  if (q === 'pembangunan' || q === 'kasi_bang' || q === 'kasi_pembangunan') {
    return KASI_PEMBANGUNAN_ACCOUNT;
  }
  if (q === 'trantibum' || q === 'kasi_trantib' || q === 'kasi_trantibum') {
    return KASI_TRANTIBUM_ACCOUNT;
  }
  if (q === 'bapenda' || q === 'petugas_bapenda') {
    return PETUGAS_BAPENDA_ACCOUNT;
  }
  if (q === 'ketua_pkk' || q === 'pkk_kelurahan' || q === 'pkk') {
    return KETUA_PKK_KELURAHAN_ACCOUNT;
  }
  if (q === 'sekretaris_pkk') {
    return SEKRETARIS_PKK_ACCOUNT;
  }

  // Handle kepling variations: kepling_1, kepling1, kepling-1, dll.
  const keplingMatch = q.match(/^kepling[_\-\s]?(\d+)$/);
  if (keplingMatch) {
    const num = parseInt(keplingMatch[1], 10);
    return KEPLING_ACCOUNTS.find((k) => k.nomorLingkungan === num);
  }

  // Handle PKK Lingkungan variations: pkk_lingkungan_1, pkk_ling_1, pkkl_1, pkkling1
  const pkkMatch = q.match(/^pkk[_\-\s]?(?:lingkungan|ling|l)?[_\-\s]?(\d+)$/);
  if (pkkMatch) {
    const num = parseInt(pkkMatch[1], 10);
    return KETUA_PKK_LINGKUNGAN_ACCOUNTS.find((p) => p.nomorLingkungan === num);
  }

  // Handle Posyandu ILP 6 SPM accounts: posyandu1..posyandu10, posyandu_1..posyandu_10
  const posyanduMatch = q.match(/^posyandu[_\-\s]?(?:mangga[_\-\s]?)?(\d+)$/);
  if (posyanduMatch) {
    const num = parseInt(posyanduMatch[1], 10);
    return POSYANDU_ILP_ACCOUNTS.find((p) => p.nomorPosyandu === num);
  }

  return undefined;
};

export const FIXED_ACCOUNTS_LIST: FixedAccountOption[] = ALL_ACCOUNTS.map((a) => ({
  id: a.id,
  username: a.id,
  label: `${a.nama} (${a.jabatan})`,
  role: a.role,
}));

const DYNAMIC_ACCOUNTS_KEY = 'sikepling_dynamic_accounts_v1';
const DELETED_ACCOUNTS_KEY = 'sikepling_deleted_accounts_v1';

export const getDeletedAccountIds = (): string[] => {
  try {
    const raw = localStorage.getItem(DELETED_ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const saveDeletedAccountIds = (ids: string[]): void => {
  try {
    localStorage.setItem(DELETED_ACCOUNTS_KEY, JSON.stringify(ids));
  } catch {}
};

export const getDynamicAccounts = (): UserAccount[] => {
  try {
    const raw = localStorage.getItem(DYNAMIC_ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const addDynamicAccount = (acc: UserAccount): void => {
  const current = getDynamicAccounts();
  const filtered = current.filter((a) => a.id !== acc.id);
  const updated = [...filtered, acc];
  try {
    localStorage.setItem(DYNAMIC_ACCOUNTS_KEY, JSON.stringify(updated));
  } catch {}
};

export const deleteAccountById = (id: string): void => {
  const deleted = getDeletedAccountIds();
  if (!deleted.includes(id)) {
    saveDeletedAccountIds([...deleted, id]);
  }
};

export const restoreAccountById = (id: string): void => {
  const deleted = getDeletedAccountIds();
  saveDeletedAccountIds(deleted.filter((d) => d !== id));
};

export const getAllEffectiveAccounts = (): UserAccount[] => {
  const deletedSet = new Set(getDeletedAccountIds());
  const dynamic = getDynamicAccounts();
  const allBase = [...ALL_ACCOUNTS, ...dynamic];
  const map = new Map<string, UserAccount>();
  for (const acc of allBase) {
    if (!deletedSet.has(acc.id)) {
      map.set(acc.id, getEffectiveProfile(acc));
    }
  }
  return Array.from(map.values());
};

let inFlightAccountsSync: Promise<void> | null = null;
let inFlightProfilesSync: Promise<void> | null = null;
let lastProfilesSyncAt = 0;

export const syncAccountsWithServer = async (): Promise<void> => {
  if (!db || isFirestoreQuotaCooldownActive()) return;
  if (inFlightAccountsSync) return inFlightAccountsSync;
  inFlightAccountsSync = (async () => {
    try {
      const snap = await getDocs(collection(db, 'user_accounts'));
      const baseIds = new Set(ALL_ACCOUNTS.map((a) => a.id));
      const currentDynamic = getDynamicAccounts();
      const dynamicMap = new Map<string, UserAccount>();
      currentDynamic.forEach((a) => {
        if (a && a.id) {
          const { password: _ignoredPass, ...safeExisting } = a as UserAccount & {
            password?: string;
          };
          dynamicMap.set(a.id, { ...safeExisting, password: '' } as UserAccount);
        }
      });

      snap.forEach((docSnap) => {
        const d = docSnap.data() as any;
        const id = d?.id || docSnap.id;
        if (id && !baseIds.has(id) && d.role && d.nama) {
          const { password: _ignoredPass, ...safeRemote } = d;
          dynamicMap.set(id, { ...safeRemote, id, password: '' } as UserAccount);
        }
      });

      try {
        localStorage.setItem(DYNAMIC_ACCOUNTS_KEY, JSON.stringify(Array.from(dynamicMap.values())));
      } catch {}
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      } else {
        console.warn('Failed to sync dynamic accounts from Firestore:', err);
      }
    } finally {
      inFlightAccountsSync = null;
    }
  })();
  return inFlightAccountsSync;
};

/**
 * Sinkronisasi massal koleksi `account_passwords` ke localStorage telah dinonaktifkan.
 * Fungsi ini dipertahankan sebagai pembersih sisa cache lama agar kompatibilitas impor tetap aman.
 */
export const syncPasswordsWithServer = async (): Promise<void> => {
  clearLegacyPasswordLocalStorage();
};

export const syncProfilesWithServer = async (force = false): Promise<void> => {
  if (!force && Date.now() - lastProfilesSyncAt < 60_000) return;
  if (inFlightProfilesSync) return inFlightProfilesSync;

  inFlightProfilesSync = (async () => {
    const local = getCustomProfiles();
    const merged: Record<string, any> = { ...local };

    const mergeProfileEntry = (
      accountId: string,
      incoming: { nama?: string; namaKetua?: string; telepon?: string; updatedAt?: string }
    ) => {
      if (!accountId || !incoming) return;
      const existing = merged[accountId];
      const incomingTime = incoming.updatedAt ? new Date(incoming.updatedAt).getTime() : 0;
      const existingTime = existing?.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      if (!existing || incomingTime >= existingTime) {
        merged[accountId] = {
          ...existing,
          accountId,
          nama: incoming.nama !== undefined && String(incoming.nama).trim() ? incoming.nama : existing?.nama,
          namaKetua:
            incoming.namaKetua !== undefined && String(incoming.namaKetua).trim()
              ? incoming.namaKetua
              : existing?.namaKetua,
          telepon: incoming.telepon !== undefined ? incoming.telepon : existing?.telepon,
          updatedAt: incoming.updatedAt || existing?.updatedAt,
        };
      } else if (existing && !existing.telepon && incoming.telepon) {
        merged[accountId] = {
          ...existing,
          telepon: incoming.telepon,
        };
      }
    };

    // 1. Fetch from server API (fallback baseline)
    try {
      const res = await fetch('/api/profiles');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.profiles && typeof data.profiles === 'object') {
          Object.entries(data.profiles).forEach(([accId, prof]: [string, any]) => {
            mergeProfileEntry(accId, prof);
          });
        }
      }
    } catch (err) {
      console.warn('Failed to sync profiles with server:', err);
    }

    // 2. Fetch from Firebase Firestore across user_accounts, user_profiles, and account_profiles
    try {
      if (db && !isFirestoreQuotaCooldownActive()) {
        const handleErr = (e: any) => {
          if (isQuotaExhaustedError(e)) markFirestoreQuotaExhausted(e);
          return null;
        };
        const [accountsSnap, profilesSnap, accountProfilesSnap] = await Promise.all([
          getDocs(collection(db, 'user_accounts')).catch(handleErr),
          getDocs(collection(db, 'user_profiles')).catch(handleErr),
          getDocs(collection(db, 'account_profiles')).catch(handleErr),
        ]);

        accountsSnap?.forEach((docSnap) => {
          const d = docSnap.data();
          const accId = d?.id || docSnap.id;
          if (accId && (d?.nama || d?.namaKetua || d?.telepon)) {
            mergeProfileEntry(accId, {
              nama: d.nama,
              namaKetua: d.namaKetua,
              telepon: d.telepon,
              updatedAt: d.updatedAt,
            });
          }
        });

        profilesSnap?.forEach((docSnap) => {
          const d = docSnap.data();
          const accId = d?.accountId || docSnap.id;
          if (accId && (d?.nama || d?.namaKetua || d?.telepon)) {
            mergeProfileEntry(accId, {
              nama: d.nama,
              namaKetua: d.namaKetua,
              telepon: d.telepon,
              updatedAt: d.updatedAt,
            });
          }
        });

        accountProfilesSnap?.forEach((docSnap) => {
          const d = docSnap.data();
          const accId = d?.accountId || docSnap.id;
          if (accId && (d?.nama || d?.namaKetua || d?.telepon)) {
            mergeProfileEntry(accId, {
              nama: d.nama,
              namaKetua: d.namaKetua,
              telepon: d.telepon,
              updatedAt: d.updatedAt,
            });
          }
        });
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      } else {
        console.warn('Failed to sync profiles from Firestore:', err);
      }
    }

    lastProfilesSyncAt = Date.now();
    try {
      localStorage.setItem(CUSTOM_PROFILES_KEY, JSON.stringify(merged));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sikepling_profile_updated'));
      }
    } catch {}
    inFlightProfilesSync = null;
  })();

  return inFlightProfilesSync;
};

const POSYANDU_ILP_SEEDED_KEY = 'simangga_posyandu_ilp_accounts_seeded_v1';
let inFlightPosyanduIlpSeed: Promise<{ createdAccounts: number; createdPasswords: number }> | null = null;

/**
 * Seeder aman & idempoten untuk 10 akun Posyandu ILP 6 SPM (`posyandu1` s.d. `posyandu10`)
 * pada koleksi `user_accounts` dan `account_passwords`.
 * - Menggunakan `getDocs` (tanpa `onSnapshot`) untuk memeriksa dokumen yang sudah ada.
 * - TIDAK PERNAH menimpa akun maupun kata sandi yang sudah ada di Firestore.
 * - Tidak mengirim nilai `undefined`.
 */
export const ensurePosyanduIlpAccountsSeeded = async (
  forceCheck = false
): Promise<{ createdAccounts: number; createdPasswords: number }> => {
  if (!db || isFirestoreQuotaCooldownActive()) {
    return { createdAccounts: 0, createdPasswords: 0 };
  }
  if (!forceCheck) {
    try {
      if (localStorage.getItem(POSYANDU_ILP_SEEDED_KEY) === '1') {
        return { createdAccounts: 0, createdPasswords: 0 };
      }
    } catch {}
  }
  if (inFlightPosyanduIlpSeed) return inFlightPosyanduIlpSeed;

  inFlightPosyanduIlpSeed = (async () => {
    let createdAccounts = 0;
    let createdPasswords = 0;
    try {
      const accountsSnap = await getDocs(collection(db, 'user_accounts'));

      const existingAccountIds = new Set<string>();
      accountsSnap.forEach((docSnap) => {
        existingAccountIds.add(docSnap.id);
        const d = docSnap.data() as Record<string, unknown>;
        if (typeof d?.id === 'string' && d.id) existingAccountIds.add(d.id);
        if (typeof d?.username === 'string' && d.username) existingAccountIds.add(d.username);
      });

      const nowIso = new Date().toISOString();

      for (const acc of POSYANDU_ILP_ACCOUNTS) {
        if (!existingAccountIds.has(acc.id)) {
          await setDoc(doc(db, 'user_accounts', acc.id), {
            id: acc.id,
            username: acc.id,
            role: 'posyandu_ilp',
            namaPosyandu: acc.namaPosyandu || acc.lingkungan,
            nomorPosyandu: acc.nomorPosyandu || 0,
            lingkungan: acc.namaPosyandu || acc.lingkungan,
            nama: acc.nama,
            jabatan: acc.jabatan,
            kelurahan: acc.kelurahan,
            kecamatan: acc.kecamatan,
            telepon: acc.telepon || '',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          createdAccounts += 1;
        }

        // Periksa HANYA 1 dokumen target `account_passwords/{acc.id}` via getDoc (tanpa list massal)
        const existingPassSnap = await getDoc(doc(db, 'account_passwords', acc.id));
        if (!existingPassSnap.exists()) {
          await setDoc(doc(db, 'account_passwords', acc.id), {
            accountId: acc.id,
            username: acc.id,
            password: acc.password || '',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          createdPasswords += 1;
        }
      }

      try {
        localStorage.setItem(POSYANDU_ILP_SEEDED_KEY, '1');
      } catch {}
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      } else {
        console.warn('[keplingList] ensurePosyanduIlpAccountsSeeded warning:', err);
      }
    } finally {
      inFlightPosyanduIlpSeed = null;
    }
    return { createdAccounts, createdPasswords };
  })();

  return inFlightPosyanduIlpSeed;
};

export type { UserAccount };
