export interface KinerjaHarian {
  opsirPbbWp: number | string;
  opsirPbbKeterangan?: string;
  perlinsosKk: number | string;
  perlinsosKeterangan?: string;
  // Pendataan Perlinsos (Pengecekan, Verifikasi, Menolak, Tidak di Tempat)
  perlinsosKategoriKegiatan?: string; // e.g. 'Pendataan', 'Pengecekan', 'Verifikasi', 'Menolak', 'Tidak di Tempat'
  perlinsosMenolakKk?: number | string; // Jumlah KK / warga menolak
  perlinsosMenolakRincian?: string; // Nama & Alamat warga yang menolak
  perlinsosTidakDiTempatKk?: number | string; // Jumlah KK / warga tidak di tempat
  perlinsosTidakDiTempatRincian?: string; // Nama & Alamat warga yang tidak di tempat
  ikdOrang: number | string;
  ikdKeterangan?: string;
  bpjsKetenagakerjaanOrang: number | string;
  bpjsKetenagakerjaanKeterangan?: string;
  // Tugas Tambahan POSKAMLING / SISKAMLING
  poskamlingAdaGiat?: boolean;
  poskamlingStatus?: string; // e.g. 'Aktif Ronda', 'Patroli Bersama', 'Pemeriksaan Pos', 'Situasi Kondusif'
  poskamlingLokasi?: string; // e.g. 'Pos Ronda Lingkungan IV'
  poskamlingPetugas?: string; // e.g. 'Kepling & 3 Warga'
  poskamlingJumlahPetugas?: number | string; // e.g. 4 or '4 Orang'
  poskamlingJamOperasional?: string; // e.g. '21.00 - 04.00 WIB'
  poskamlingKeterangan?: string; // e.g. 'Patroli lingkungan berjalan aman dan kondusif'

  // Tugas Tambahan POSYANDU & LAYANAN KESEHATAN WARGA
  posyanduAdaGiat?: boolean;
  posyanduNama?: string; // e.g. 'Posyandu Melati Lingkungan IV'
  posyanduLokasi?: string; // e.g. 'Balai Warga Jl. Bunga Rinte No. 12'
  posyanduJumlahPetugasKader?: number | string; // e.g. '5 Kader + 1 Bidan Kelurahan'
  posyanduJumlahWargaTotal?: number | string; // Total kumulatif warga dilayani
  // Rincian Kelompok Usia Lengkap dari 0 Tahun sampai Lansia
  posyanduBayi02Tahun?: number | string; // Usia 0 - 2 Tahun (0-23 bulan / Baduta & Imunisasi)
  posyanduBalita25Tahun?: number | string; // Usia 2 - 5 Tahun (24-59 bulan / Balita & Stunting)
  posyanduAnak612Tahun?: number | string; // Usia 6 - 12 Tahun (Pra-Sekolah & Anak Sekolah)
  posyanduRemaja1318Tahun?: number | string; // Usia 13 - 18 Tahun (Remaja & Konseling)
  posyanduDewasaIbuHamil1959Tahun?: number | string; // Usia 19 - 59 Tahun (Ibu Hamil, Busui, Usia Produktif)
  posyanduLansia60TahunKeatas?: number | string; // Usia 60+ Tahun (Lansia / Lanjut Usia & PTM)
  posyanduJenisLayanan?: string[]; // ['Penimbangan & Pengukuran Stunting', 'Imunisasi Lengkap', 'Pemberian Vitamin A & Obat Cacing', 'PMT Balita/Bumil', 'Pemeriksaan ANC Bumil', 'Skrining Lansia & PTM', 'Integrasi Layanan Primer (ILP)']
  posyanduKeterangan?: string; // Catatan hasil posyandu
  kegiatanLainnya?: string;
  // Poin 6: Kegiatan Pemantauan Kondisi Infrastruktur Wilayah
  infrastrukturAdaGiat?: boolean;
  infrastrukturSubjek?: string; // e.g. 'Jalan Rusak / Berlubang', 'Drainase Tersumbat', 'Lampu Jalan Padam'
  infrastrukturLokasi?: string; // Jalan... Lk.. Kelurahan Mangga Kecamatan Medan Tuntungan
  infrastrukturTitikKoordinat?: string; // Berisi Link Google Maps
  infrastrukturTanggalPelaporan?: string;
  infrastrukturPelapor?: string; // Otomatis Nama Kepling
}

export interface FotoDokumentasi {
  id: string;
  url: string;
  name: string;
  namaFile?: string;
  timestamp: string;
  kategori?: 'poskamling' | 'posyandu' | 'pbb' | 'perlinsos' | 'ikd' | 'bpjs' | 'umum' | 'infrastruktur' | 'lainnya' | string;
  keterangan?: string;
}

export interface LaporanHarianItem {
  id: string;
  keplingId?: string; // e.g. "kepling1", "kepling24"
  hari: string;
  tanggal: string; // e.g. "03 SEPTEMBER 2025" or "YYYY-MM-DD"
  namaKepling: string;
  jabatan: string; // e.g. "Kepala Lingkungan XXIV"
  kelurahan: string; // e.g. "Kelurahan Mangga"
  kecamatan: string; // e.g. "Kecamatan Medan Tuntungan"
  kinerja: KinerjaHarian;
  jumlahDokumentasi: number;
  dokumentasiFoto?: FotoDokumentasi[];
  petugasNama?: string;
  petugasRole?: string;
  tanggalLaporan?: string;
  lingkungan?: string | number;
  uraianTugas?: string;
  catatanUmum?: string;
  nomorWaAtasan?: string;
  namaAtasan?: string;
  createdAt: string;
  updatedAt?: string;
  sheetRowIndex?: number;
  spreadsheetUrl?: string;
}

export type PosyanduSpmKey =
  | 'pendidikan'
  | 'kesehatan'
  | 'pekerjaanUmum'
  | 'perumahanRakyat'
  | 'trantibumlinmas'
  | 'sosial';

export type PosyanduPeriodeLaporan = 'Bulanan' | 'Tahunan' | 'Sewaktu-waktu';

export interface PosyanduSpmBidangData {
  aktif: boolean;
  jumlahSasaran: number;
  kegiatan: string[];
  catatan?: string;
}

export type PosyanduSpmPelayanan = Record<PosyanduSpmKey, PosyanduSpmBidangData>;

export interface PosyanduReport {
  id: string;
  pkkLingkunganId: string; // ID of the PKK Lingkungan account
  namaPetugas: string;
  lingkungan: string;
  nomorLingkungan: number;
  tanggal: string; // ISO date YYYY-MM-DD
  posyanduNama: string;
  posyanduLokasi: string;
  posyanduJumlahPetugasKader: number | string;
  posyanduJumlahWargaTotal: number;
  posyanduBayi02Tahun: number;
  posyanduBalita25Tahun: number;
  posyanduAnak612Tahun: number;
  posyanduRemaja1318Tahun: number;
  posyanduDewasaIbuHamil1959Tahun: number;
  posyanduLansia60TahunKeatas: number;
  posyanduJenisLayanan: string[];
  posyanduKeterangan: string;
  dokumentasiFoto?: FotoDokumentasi[];
  createdAt: string;
  updatedAt?: string;
  // Permendagri No. 13 Tahun 2024 (6 Bidang SPM & Pelaporan Berjenjang Pasal 24)
  regulasiAcuan?: 'PERMENDAGRI_13_2024';
  nomorRegistrasiPosyandu?: string;
  periodeLaporan?: PosyanduPeriodeLaporan;
  jumlahRujukanKesehatan?: number;
  sumberPendanaan?: string;
  permasalahan?: string;
  tindakLanjut?: string;
  spmPelayanan?: Partial<PosyanduSpmPelayanan>;
}

export interface GoogleUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export interface SheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  rootFolderId?: string;
  rootFolderUrl?: string;
}

export type TaskCategory = 'PBB' | 'PERLINSOS' | 'IKD' | 'BPJS' | 'LAPORAN_HARIAN';

export interface TaskReminder {
  id: string;
  category: TaskCategory;
  title: string;
  description: string;
  time: string; // e.g. "09:00"
  enabled: boolean;
  daysOfWeek: number[]; // 1=Senin, 2=Selasa, 3=Rabu, 4=Kamis, 5=Jumat, 6=Sabtu, 0=Minggu
  googleCalendarSync?: boolean;
}

export interface NotificationLog {
  id: string;
  title: string;
  message: string;
  category: TaskCategory;
  timestamp: string;
  read: boolean;
}

export interface CalendarScheduleItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  type: 'LAPORAN_SUBMITTED' | 'TASK_REMINDER';
  category: TaskCategory;
  details: string;
  status: 'COMPLETED' | 'SCHEDULED';
  googleCalendarLink?: string;
  reportId?: string;
}

export type UserRole =
  | 'super_admin'
  | 'sekretaris'
  | 'kepling'
  | 'kasi_pemerintahan'
  | 'kasi_pembangunan'
  | 'kasi_trantibum'
  | 'petugas_bapenda'
  | 'ketua_pkk_kelurahan'
  | 'ketua_pokja'
  | 'ketua_pkk_lingkungan'
  | 'sekretaris_pkk';

export const isKelurahanAdmin = (role: UserRole | string): boolean => {
  return (
    role === 'super_admin' ||
    role === 'sekretaris' ||
    role === 'kasi_pemerintahan' ||
    role === 'kasi_pembangunan' ||
    role === 'kasi_trantibum' ||
    role === 'petugas_bapenda'
  );
};

export const isPkkRole = (role: UserRole | string): boolean => {
  return (
    role === 'ketua_pkk_kelurahan' ||
    role === 'ketua_pokja' ||
    role === 'ketua_pkk_lingkungan' ||
    role === 'sekretaris_pkk'
  );
};

export const isKelurahanRole = (role: UserRole | string): boolean => {
  return (
    role === 'kepling' ||
    role === 'sekretaris' ||
    role === 'kasi_pemerintahan' ||
    role === 'kasi_pembangunan' ||
    role === 'kasi_trantibum' ||
    role === 'petugas_bapenda'
  );
};

export type KepalaSeksiRole = 'kasi_pemerintahan' | 'kasi_pembangunan' | 'kasi_trantibum';

export interface KepalaSeksiBidangTugas {
  judul: string;
  deskripsi: string;
  poinPenting: string[];
}

export interface KepalaSeksiIndikator {
  label: string;
  target: string;
  satuan: string;
}

export interface KepalaSeksiFitur {
  namaFitur: string;
  kegunaan: string;
}

export interface KepalaSeksiProfile {
  id: string; // 'kasi_pemerintahan' | 'kasi_pembangunan' | 'kasi_trantibum'
  role: KepalaSeksiRole;
  namaSeksi: string; // e.g. "Seksi Tata Pemerintahan"
  singkatan: string; // e.g. "Kasi Tata Pemerintahan (PBB, IKD & Apel)"
  namaPejabat: string; // e.g. "KASI TATA PEMERINTAHAN"
  nip?: string;
  telepon?: string;
  usernameUtama: string; // 'kasi_pemerintahan'
  usernameAliases: string[];
  passwordDefault: string; // 'pem_mangga2026'
  iconKey: 'pemerintahan' | 'pembangunan' | 'trantibum';
  tupoksiRingkas: string;
  bidangTugas: KepalaSeksiBidangTugas[];
  indikatorKinerja: KepalaSeksiIndikator[];
  fiturAplikasi: KepalaSeksiFitur[];
  catatanOperasional?: string;
  updatedAt?: string;
}

export interface UserAccount {
  id: string;
  role: UserRole;
  lingkungan: string; // e.g. "Lingkungan I" or "Kantor Kelurahan"
  nama: string; // e.g. "Juan Prananta Purba" or "SUPER ADMIN"
  namaLengkap?: string;
  jabatan: string; // e.g. "Kepala Lingkungan I" or "Super Admin Kelurahan Mangga"
  kelurahan: string; // "Kelurahan Mangga"
  kecamatan: string; // "Kecamatan Medan Tuntungan"
  nomorLingkungan?: number; // 1 - 24, undefined for super admin
  password: string; // Password / PIN akun
  telepon?: string; // Optional contact number
  nip?: string; // NIP Pejabat ASN
  aliases?: string[];
  legacyPasswords?: string[];
}

export interface UserProfileCustom {
  accountId: string;
  nama?: string;
  telepon?: string;
  updatedAt?: string;
}

export interface KeplingTargetCapaian {
  keplingId: string; // e.g. "kepling_1"
  nomorLingkungan: number;
  lingkungan: string;
  nama: string;
  // Target kinerja resmi (KK, WP, Orang)
  targetPerlinsos: number; // e.g. 429 KK
  targetPbb?: number; // Target WP (default or custom)
  targetIkd?: number; // Target Orang (default or custom)
  targetBpjs?: number; // Target Orang (default or custom)
  // Super Admin overrides / adjustments on total realized capaian
  overridePerlinsos?: number | null; // direct override on total Perlinsos KK
  overridePbb?: number | null; // direct override on total PBB WP
  overrideIkd?: number | null; // direct override on total IKD Orang
  overrideBpjs?: number | null; // direct override on total BPJS Orang
  catatanPenyesuaian?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type TargetsCapaianMap = Record<string, KeplingTargetCapaian>;

export interface CustomEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  location: string;
  description?: string;
  required: boolean;
  targetKeplingIds?: string[]; // Array of account IDs
  createdBy: string;
  createdAt: string;
}

export interface EventAttendance {
  id: string; // e.g. "att_eventid_accountId"
  eventId: string;
  accountId: string;
  namaKepling: string;
  lingkungan: string;
  nomorLingkungan?: number;
  status: 'Hadir' | 'Izin' | 'Sakit' | 'Dinas Luar' | 'Tidak Hadir';
  tanggal?: string;
  timestamp: string;
  createdAt?: string;
  fotoSelfieUrl?: string;
  lokasiGps?: string;
  catatan?: string;
}

// ==========================================
// WEBGIS & PEMETAAN LINGKUNGAN TYPES
// ==========================================

export interface LingkunganPolygon {
  id: string; // e.g. "poly_kepling_1"
  lingkunganId: string; // e.g. "kepling_1"
  lingkunganNomor: number; // 1 - 24
  lingkunganNama: string; // "Lingkungan I"
  keplingNama: string;
  coordinates: [number, number][]; // array of [lat, lng]
  color?: string; // Hex / CSS color
  updatedAt: string;
  updatedBy: string;
}

export type StatusWrs = 'AKTIF' | 'BELUM_MENOLAK' | 'MANDIRI' | 'BEBAS_WRS';
export type StatusPbb = 'LUNAS' | 'BELUM_LUNAS' | 'BEBAS_PAJAK';

export interface TitikRumahBangunan {
  id: string;
  lingkunganId: string; // "kepling_1"
  lingkunganNomor: number;
  namaJalan: string; // e.g. "Jl. Bunga Raya Gg. Melati"
  namaGang?: string;
  nomorRumah: string; // e.g. "No. 14A"
  alamat?: string;
  namaKepalaKeluarga: string;
  nikKk?: string;
  // Status Kartu Keluarga (KK) & Kewarganegaraan
  isKkMangga?: boolean; // true: KK Kelurahan Mangga, false: Bukan KK Mangga (Luar)
  asalKk?: string;
  kewarganegaraan?: 'WNI' | 'WNA' | string; // 'WNI' or 'WNA' (Warga Negara Asing)
  negaraAsalWna?: string; // Country of origin or passport info if WNA
  lat: number;
  lng: number;
  // Demografi
  jumlahJiwa: number;
  jumlahLakiLaki: number;
  jumlahPerempuan: number;
  jumlahLansia: number;
  jumlahAnak: number;
  pekerjaanKk: string;
  // Tingkat Kesejahteraan & Bansos (Data Utama)
  desilKesejahteraan?: string; // 'Desil 1 (Sangat Miskin)', 'Desil 2 (Miskin)', 'Desil 3 (Hampir Miskin)', 'Desil 4 (Rentan Miskin)', 'Desil 5 (Menengah Bawah)', 'Desil 6-10 (Mampu / Non-Desil)'
  desilBansos?: string; // fallback compatibility
  penerimaBansos: boolean;
  jenisBansos?: string[]; // ['PKH Medan Makmur', 'PKH Nasional', 'BPNT / Sembako', 'BLT / DBH', 'PBI-JK (BPJS Gratis)', 'Bedah Rumah / RTLH', 'PIP / Beasiswa', 'Lainnya']
  kategoriRentan?: boolean;
  
  // Sanitasi & Kesehatan Lingkungan Keluarga
  jambanKeluarga?: 'Jamban Sendiri (Leher Angsa / Septik SNI)' | 'Jamban Bersama / Komunal' | 'Jamban Cemplung / Plengsengan' | 'Tidak Memiliki Jamban (BABS)' | string;
  sumberAirMinum?: 'PDAM / Air Perpipaan' | 'Depot Isi Ulang' | 'Air Kemasan Bermerek' | 'Sumur Bor Terlindungi' | 'Sumur Gali' | 'Mata Air / Air Hujan' | string;
  sumberAirBersih?: 'PDAM Tirtanadi' | 'Sumur Bor Listrik' | 'Sumur Gali' | 'Sungai / Lainnya' | string;
  pembuanganSampahRumah?: 'Diangkut Petugas / WRS' | 'Bank Sampah / Daur Ulang' | 'Dibakar / Ditimbun Mandiri' | 'Dibuang Sembarangan' | string;
  statusStuntingRentan?: 'Ada Balita / Baduta Berisiko Stunting' | 'Ada Ibu Hamil KEK / Resti' | 'Bebas Risiko Stunting' | string;
  tempatAkhirTinja?: 'Tangki Septik / SPALD' | 'Saluran Terbuka / Parit' | 'Lubang Tanah / Lainnya' | string;
  // WRS (Wajib Retribusi Sampah)
  statusWrs: StatusWrs;
  tarifRetribusi?: number; // e.g. 15000
  petugasSampah?: string;
  // Usaha Rumah / UMKM
  memilikiUsaha?: boolean;
  jenisUsaha?: string;
  namaUsaha?: string;
  // Luas Tanah & Bangunan (m²)
  luasTanahM2?: number;
  luasBangunanM2?: number;
  // Kategori Bangunan & Fasilitas Publik (Rumah Ibadah, Sekolah, dll)
  kategoriBangunan?:
    | 'RUMAH_TINGGAL'
    | 'RUMAH_USAHA'
    | 'RUMAH_IBADAH'
    | 'SEKOLAH'
    | 'FASILITAS_KESEHATAN'
    | 'SPBU_STASIUN'
    | 'KANTOR_FASUM'
    | 'RUANG_PUBLIK_TAMAN'
    | 'PASAR_SARANA_EKONOMI';
  jenisFasilitas?: string; // e.g. "Gereja", "Masjid", "SD Negeri", "SMP", "Universitas", "Mushola"
  // PBB (Pajak Bumi & Bangunan)
  nopPbb?: string; // e.g. "12.71.010.001.001-0001.0"
  statusPbb?: StatusPbb;
  nominalPbb?: number; // e.g. 150000
  tahunPbb?: number; // e.g. 2026
  fotoRumahUrl?: string;
  catatan?: string;
  createdAt: string;
  updatedAt?: string;
  createdByName?: string;
}

export type KondisiJalanType = 'BAIK' | 'RUSAK_SEDANG' | 'RUSAK_BERAT';
export type KondisiDrainaseType = 'LANCAR' | 'TERSUMBAT' | 'TIDAK_ADA';

export type JenisPembangunanType =
  | 'PERBAIKAN_JALAN'
  | 'PERBAIKAN_DRAINASE'
  | 'PERBAIKAN_LAMPU_LPJU'
  | 'PENAMBAHAN_TIANG_LPJU'
  | 'PEMASANGAN_PAVING_BLOK';

export type StatusRealisasiType =
  | 'USULAN'
  | 'PROSES_PENGERJAAN'
  | 'SELESAI_100%'
  | 'PEMELIHARAAN';

export interface RealisasiPembangunan {
  id: string;
  lingkunganId: string;
  lingkunganNomor: number;
  jenisPembangunan: JenisPembangunanType;
  namaProyek: string;
  lokasiDetail: string;
  sumberDana: 'APBD Kota Medan' | 'Dinas SDABMBK' | 'Dinas Perkim' | 'Dinas Perhubungan (Dishub)' | 'Pokir DPRD' | 'Dana Kelurahan' | 'Swadaya Masyarakat' | string;
  statusRealisasi: StatusRealisasiType;
  volumeRealisasi: string;
  biayaEstimasiRp?: number;
  realisasiBiayaRp?: number;
  persentaseFisik?: number;
  tanggalMulai?: string;
  tanggalSelesai?: string;
  fotoSebelumUrl?: string;
  fotoProsesUrl?: string;
  fotoProsesList?: string[];
  fotoSesudahUrl?: string;
  fotoSebelumList?: string[];
  fotoSesudahList?: string[];
  titikKoordinat?: {
    lat: number;
    lng: number;
  };
  pelaksanaTeknis?: string;
  keterangan?: string;
  createdAt: string;
  updatedAt?: string;
  createdByName?: string;
}

export interface LaporanMonitoringInfrastruktur {
  id: string;
  nomorLaporan: string; // misal "158/MANGGA"
  subjek: string; // misal "LPJU Padam sebanyak 9 Titik"
  lokasi: string; // misal "Jl. Tali Air Kelurahan Mangga Kecamatan Medan Tuntungan"
  lingkunganNomor?: number;
  koordinatUrl?: string; // misal "https://maps.app.goo.gl/wVNAV1fu3ufn1ihy5?g_st=aw"
  tanggal: string; // misal "2026-09-30"
  pelapor: string; // misal "Fery Arapenta Tarigan"
  kategoriIsu?: 'LPJU / Penerangan' | 'Jalan Rusak / Berlubang' | 'Drainase / Parit Tersumbat' | 'Paving / Trotoar' | 'Lainnya' | string;
  statusTindakLanjut?: 'MENUNGGU_TINDAK_LANJUT' | 'SEDANG_DITANGANI' | 'SELESAI_DIPERBAIKI';
  keterangan?: string;
  instansiTujuan?: string; // misal "Dinas Perhubungan (Dishub) Kota Medan" / "Dinas SDABMBK"
  // Opsi Upload Foto sebanyak 3 dari angle yang berbeda:
  fotoAngle1Url?: string; // Angle 1 (Tampak Depan / Tiang Utama)
  fotoAngle1Label?: string;
  fotoAngle2Url?: string; // Angle 2 (Tampak Samping / Bentang Jalan)
  fotoAngle2Label?: string;
  fotoAngle3Url?: string; // Angle 3 (Tampak Luas / Detail Tambahan)
  fotoAngle3Label?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface RuasJalanLingkungan {
  id: string;
  lingkunganId: string;
  lingkunganNomor: number;
  namaJalan: string;
  panjangMeter: number;
  lebarMeter: number;
  jenisPerkerasan: 'Aspal Hotmix' | 'Rabat Beton' | 'Paving Block' | 'Tanah / Batu' | string;
  kondisiJalan: KondisiJalanType;
  kondisiDrainase: KondisiDrainaseType;
  titikKoordinat?: [number, number]; // center [lat, lng]
  garisKoordinat?: [number, number][]; // line vertices
  jumlahHunianRumah?: number;
  jumlahUsahaToko?: number;
  fotoJalanUrl?: string;
  catatan?: string;
  createdAt: string;
  updatedAt?: string;
  createdByName?: string;
}

// =========================================================================
// LAPORAN KEUANGAN TIM PENGGERAK PKK KELURAHAN MANGGA
// =========================================================================

export type JenisTransaksiPkk = 'PENERIMAAN' | 'PENGELUARAN';

export type PosAnggaranPkk =
  | 'SEKRETARIAT'
  | 'POKJA_I'
  | 'POKJA_II'
  | 'POKJA_III'
  | 'POKJA_IV'
  | 'UP2K'
  | 'BANTUAN_PEMERINTAH'
  | 'IURAN_KAS'
  | 'SWADAYA_SPONSOR'
  | 'LAINNYA';

export interface TransaksiKeuanganPkk {
  id: string;
  tanggal: string; // YYYY-MM-DD
  nomorBukti?: string; // e.g. "BKM-01/PKK/X/2026" atau "BKK-01/PKK/X/2026"
  jenis: JenisTransaksiPkk;
  posAnggaran: PosAnggaranPkk;
  uraian: string; // Keterangan transaksi / rincian belanja
  jumlah: number; // Nominal Rupiah
  sumberDana?: string; // e.g. "APBD Kelurahan", "Iuran Kas Rutin", "UP2K PKK", "Swadaya"
  penerimaPenyetor?: string; // Nama pihak penyetor / penerima
  lingkunganNomor?: number; // 1-24 jika ada alokasi per lingkungan, 0 jika TP PKK Kelurahan
  lingkunganNama?: string;
  buktiFotoUrl?: string; // Lampiran foto nota belanja / kuitansi / bukti transfer
  catatan?: string;
  dibuatOlehNama?: string;
  dibuatOlehRole?: string;
  createdAt: string;
  updatedAt?: string;
}

export type PokjaPkkType = 'SEKRETARIAT' | 'POKJA_I' | 'POKJA_II' | 'POKJA_III' | 'POKJA_IV' | 'PKK_LINGKUNGAN';

export interface LaporanKegiatanPkk {
  id: string;
  tanggal: string; // YYYY-MM-DD
  pokja: PokjaPkkType;
  namaKegiatan: string;
  kategoriProgram: string; // e.g. "Pola Asuh Anak", "UP2K", "HATINYA PKK", "Posyandu / PHBS", "Gotong Royong", dll.
  lokasi: string;
  lingkunganNomor?: number;
  lingkunganNama?: string;
  jumlahPeserta?: number;
  uraianHasil: string;
  tindakLanjut?: string;
  fotoDokumentasi?: FotoDokumentasi[];
  pelaporNama: string;
  pelaporRole: string;
  createdAt: string;
  updatedAt?: string;
}

export type JenisSuratKedinasan =
  | 'SURAT_MASUK'
  | 'SURAT_KELUAR'
  | 'NOTA_DINAS'
  | 'SURAT_EDARAN'
  | 'SURAT_KETERANGAN'
  | 'SK_LURAH'
  | 'UNDANGAN';

export interface SuratKedinasanItem {
  id: string;
  nomorSurat: string;
  tanggalSurat: string; // YYYY-MM-DD
  jenisSurat: JenisSuratKedinasan;
  perihal: string;
  kategori?: 'KELURAHAN' | 'PKK';
  asalSurat?: string; // Untuk surat masuk
  tujuanSurat?: string; // Untuk surat keluar
  sifat: 'BIASA' | 'PENTING' | 'RAHASIA' | 'SEGERA';
  status: 'DRAFT' | 'TERCATAT' | 'DISETUJUI' | 'DIARSIPKAN';
  isiRingkas: string;
  fileUrl?: string; // Attachment / scan PDF (Data URL or storage link)
  fileName?: string; // e.g. "Surat_Undangan_Rakor_005.pdf"
  fileSize?: number; // Size in bytes
  fileType?: string; // e.g. "application/pdf"
  penandatangan?: string;
  dibuatOlehNama?: string;
  dibuatOlehRole?: string;
  createdAt: string;
  updatedAt?: string;
}

export type StatusAgendaType = 'BELUM' | 'PROSES' | 'SELESAI' | 'BATAL';

export interface AgendaKelurahanItem {
  id: string;
  namaKegiatan: string;
  tanggalKegiatan: string; // YYYY-MM-DD
  jamKegiatan?: string; // e.g. "09:00 WIB"
  lokasi: string;
  peserta: string; // Target participants / audience
  statusSelesai: StatusAgendaType;
  catatan?: string; // Notes or additional descriptions
  fotoDokumenUrl?: string; // Optional photo/document image
  penanggungJawab?: string;
  createdByName?: string;
  createdByRole?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface KegiatanLurahItem {
  id: string;
  namaKegiatan: string;
  hariTanggal: string; // Hari / Tgl e.g. "Senin, 17 November 2026"
  waktu: string; // Waktu e.g. "09:00 - 11:00 WIB"
  lokasi: string;
  fotoKehadiranUrl?: string; // Foto Kehadiran
  catatan?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt?: string;
}

export type StatusKehadiranKepling = 'Hadir' | 'Tidak Hadir' | 'Sakit' | 'Izin';

export interface AbsensiKeplingEntry {
  keplingId: string;
  nomorLingkungan: number;
  namaKepling: string;
  jabatan: string;
  status: StatusKehadiranKepling;
  catatan?: string;
}

export interface AbsensiAgendaKepling {
  id: string;
  agendaId: string;
  namaKegiatan: string;
  tanggalKegiatan: string; // YYYY-MM-DD
  jamKegiatan?: string;
  lokasi?: string;
  entries: Record<string, AbsensiKeplingEntry>;
  diinputOlehNama?: string;
  diinputOlehRole?: string;
  createdAt: string;
  updatedAt?: string;
}

export type StatusApelPagi = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Alpa';

export interface AbsensiApelEntry {
  keplingId: string;
  nomorLingkungan: number;
  namaKepling: string;
  jabatan: string;
  status: StatusApelPagi;
  jamHadir?: string;
  catatan?: string;
}

export interface AbsensiApelHarian {
  id: string; // e.g. "apel_2026-11-18"
  tanggal: string; // YYYY-MM-DD
  waktuApel?: string; // e.g. "07.30 - 08.00 WIB"
  lokasi?: string; // e.g. "Halaman Kantor Lurah Mangga"
  entries: Record<string, AbsensiApelEntry>;
  diinputOlehNama?: string;
  diinputOlehRole?: string;
  createdAt: string;
  updatedAt?: string;
}

// Jadwal Posko Trantibum, Banjir, Bersih Sampah, Piket Loket Pelayanan & Kegiatan Khusus
export type JenisPosko =
  | 'posko_trantibum'
  | 'posko_banjir'
  | 'posko_bersih_sampah'
  | 'piket_loket_pelayanan'
  | 'kegiatan_khusus'
  | (string & {});
export type StatusPosko = 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI';

export interface MasterPoskoItem {
  id: string;
  nama: string;
  lokasiDefault?: string;
  jamDefault?: string;
  aktif: boolean;
  createdAt?: any;
}

export interface KeplingPetugasPosko {
  keplingId: string;
  nomorLingkungan: number;
  namaKepling: string;
  telepon?: string;
  statusKehadiran: 'Hadir' | 'Belum Hadir' | 'Izin' | 'Sakit' | 'Tidak Hadir';
  jamHadir?: string; // e.g. "21:10 WIB"
  fotoKehadiranUrl?: string; // Base64 or image URL
  waktuUploadFoto?: string; // ISO String
  catatanSituasi?: string; // Laporan kondisi lapangan
  verifikasiAdminStatus?: 'TERVERIFIKASI' | 'DITOLAK';
  diverifikasiAdminOleh?: string;
  diverifikasiAdminAt?: string;
}

export interface JadwalPoskoItem {
  id: string;
  jenisPosko: JenisPosko; // 'posko_trantibum' | 'posko_banjir'
  namaPosko: string; // "Posko Trantibum" | "Posko Kewaspadaan Banjir"
  tanggal: string; // YYYY-MM-DD
  waktuMulai: string; // default "21.00 WIB s/d Selesai"
  lokasiPosko: string; // cth: "Kantor Kelurahan Mangga"
  arahanTugas?: string;
  penanggungJawab: string; // cth: "Kasi Trantibum" / "Lurah Mangga"
  status: StatusPosko; // 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI'
  petugasKepling: KeplingPetugasPosko[];
  createdById: string;
  createdByName: string;
  createdByRole: string;
  createdAt: string;
  updatedAt?: string;
  selesaiAt?: string;
  catatanSelesai?: string;
  diverifikasiOlehNama?: string;
  diverifikasiOlehRole?: string;
}


export interface DasaWismaKkAnggota {
  id: string;
  namaKepalaKeluarga: string;
  alamat: string;
  jumlahJiwa: number;
  jumlahLakiLaki: number;
  jumlahPerempuan: number;
  sumberData?: string;
}

export interface PkkDasaWismaItem {
  id: string;
  namaKelompok: string;
  lingkunganNomor: number;
  lingkunganNama?: string;
  namaKetuaDawis?: string;
  namaKetua?: string; // Legacy alias
  namaKrt?: string; // Kepala Rumah Tangga
  teleponKetua?: string;
  rtRw?: string;
  createdByName?: string;
  daftarKkAnggota?: DasaWismaKkAnggota[];
  jumlahAnggota?: number;

  // Basic Statistics (Firestore native + legacy aliases)
  jumlahRumah?: number;
  jumlahKk?: number;
  jumlahJiwa?: number;
  jumlahLakiLaki?: number;
  jumlahPerempuan?: number;
  jumlahJiwaLaki?: number; // Legacy alias
  jumlahJiwaPerempuan?: number; // Legacy alias

  // Health & Demographic Statistics
  jumlahIbuHamil?: number;
  jumlahIbuMenyusui?: number;
  jumlahIbuNifas?: number;
  jumlahBalita?: number;
  jumlahBalitaLaki?: number;
  jumlahBalitaPerempuan?: number;
  jumlahLansia?: number;

  // Family Planning & Literacy
  jumlahPus?: number; // Pasangan Usia Subur
  jumlahWus?: number; // Wanita Usia Subur
  jumlahAkseptorKb?: number;
  jumlahButaAksara?: number;
  jumlahBerkebutuhanKhusus?: number;

  // Environment, Sanitation & Basic Needs
  punyaJambanSehat?: number;
  punyaSpal?: number;
  punyaToga?: number;
  jumlahJambanSehat?: number; // Legacy alias
  jumlahSpal?: number; // Legacy alias
  jumlahTempatSampah?: number;
  jumlahPekaranganManfaat?: number;
  sumberAirBersih?: string;
  sumberAirMinum?: string;
  makananPokok?: string;
  kriteriaRumah?: string;
  stikerP4k?: string;

  // Program / Boolean Flags
  kegiatanPosyandu?: boolean;
  kegiatanUp2kKoperasi?: boolean;
  industriPangan?: boolean;
  industriSandang?: boolean;
  ptpToga?: boolean;
  ptpWarungHidup?: boolean;
  ptpPeternakan?: boolean;
  ptpPerikanan?: boolean;

  // Other details
  jumlahIndustriRumah?: number;
  kegiatanUtama?: string;
  catatan?: string;
  validationWarnings?: any;

  createdAt?: string;
  updatedAt?: string;
}

export type StatusPermohonanSurat =
  | 'Menunggu Validasi Kepling'
  | 'Perlu Revisi'
  | 'Tervalidasi Kepling'
  | 'Disetujui & Diterbitkan'
  | 'Ditolak';

export interface PermohonanSurat {
  id: string; // e.g. "SRT-2026-0042"
  jenisSuratId: 'domisili_usaha' | 'domisili_diri' | 'penghasilan' | string;
  namaJenisSurat: string;
  prefixNomorSurat: string; // e.g. "400.12.2.1/" or "400.9.11.3/"

  // Identitas Dasar Pemohon
  namaPemohon: string;
  nikPemohon: string; // 16 digit
  jenisKelamin: 'Laki-laki' | 'Perempuan';
  tempatLahir: string;
  tanggalLahir: string; // YYYY-MM-DD
  tempatTanggalLahir?: string; // e.g. "Medan, 15-02-1985"
  kewarganegaraan: string; // Default: "Indonesia"
  agama: 'Islam' | 'Kristen Protestan' | 'Katolik' | 'Hindu' | 'Buddha' | 'Konghucu' | string;
  pekerjaan: string;
  alamat: string; // Alamat KTP
  lingkungan: string; // e.g. "Lingkungan 1" .. "Lingkungan 24"
  nomorLingkungan: number; // 1 .. 24
  nomorSuratPengantar: string;
  tanggalSuratPengantar?: string; // YYYY-MM-DD opsional sesuai format template
  noWhatsapp: string;

  // Field Dinamis
  namaPemilikPernyataan?: string;
  tanggalPernyataan?: string;
  jenisUsaha?: string;
  alamatUsaha?: string;
  alamatDomisili?: string;
  penghasilanPerBulan?: string;
  jumlahTanggungan?: number;
  keteranganTambahan?: string;
  tujuanPermohonan: string;
  customFields?: Record<string, string>; // Isian tambahan otomatis dari variabel template Drive

  // Berkas Lampiran Terkompresi (Base64 Data URL)
  fotoKK: string;
  fotoKTP: string;
  fotoPengantar: string;
  fotoPBB: string;
  fotoPernyataan?: string; // Wajib untuk surat keterangan penghasilan atau template dengan lampiran 5
  attachmentNames?: Record<string, string>;

  // Status & Alur Verifikasi
  status: StatusPermohonanSurat;
  catatanKepling?: string;
  catatanKasi?: string;
  diverifikasiOlehKeplingId?: string;
  diverifikasiOlehKeplingNama?: string;
  diverifikasiKeplingAt?: string;

  // Penerbitan Surat Resmi
  nomorSuratResmi?: string; // e.g. "400.12.2.1/045/KM/XI/2026"
  nomorUrutInput?: string; // e.g. "045"
  tanggalSurat?: string; // YYYY-MM-DD
  penandatanganBarisAtas?: string; // e.g. "a.n. Lurah Mangga" (opsional untuk Sekretaris Lurah)
  penandatanganNama?: string; // Default: Feriyanto Arapenta Tarigan, A.Md
  penandatanganJabatan?: string; // Default: Lurah Mangga,
  penandatanganPangkat?: string; // Default: Penata (III/c)
  penandatanganNip?: string; // Default: NIP 19850215 201001 1 012
  disetujuiAt?: string;

  // Arsip Otomatis Google Drive
  driveArchivedUrl?: string;
  driveDocUrl?: string;
  driveDocxUrl?: string;
  driveArchivedFileName?: string;
  driveArchivedAt?: string;

  createdAt: string;
  updatedAt: string;
}

export interface DriveTemplateCitizenField {
  placeholder: string;
  label: string;
  required?: boolean;
}

export interface DriveTemplateMapping {
  jenisSuratId: string;
  driveFileId: string;
  driveFileName: string;
  mimeType: string;
  templateType: 'google_doc' | 'docx';
  detectedPlaceholders: string[];
  customMappings?: Record<string, string>;
  citizenFormFields?: DriveTemplateCitizenField[];
  hasPhoto5Slot?: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export type KategoriAduanWarga =
  | 'Kebersihan / Sampah'
  | 'Drainase / Banjir'
  | 'Infrastruktur / Jalan / Lampu'
  | 'Keamanan / Kamtibmas'
  | 'Sosial / Lainnya';

export type StatusAduanWarga =
  | 'baru'
  | 'diterima'
  | 'diteruskan'
  | 'selesai'
  | 'Diterima'
  | 'Diproses'
  | 'Selesai'
  | 'Ditolak';

export interface RiwayatStatusAduan {
  status: StatusAduanWarga;
  label: string;
  waktu: string; // ISO timestamp
  petugas?: string;
  role?: string;
  instansiTujuan?: string;
  catatan?: string;
}

export interface AduanWarga {
  id: string; // e.g. "ADU-2026-0018"
  namaPelapor: string;
  noWhatsapp: string;
  kategori: KategoriAduanWarga | string;
  lingkungan: string; // "Lingkungan 1" .. "Lingkungan 24"
  nomorLingkungan: number;
  alamatLokasi?: string;
  patokanLokasi?: string;
  waktuKejadian?: string;
  koordinatGps?: {
    latitude: number;
    longitude: number;
    accuracy?: number;
  } | null;
  deskripsi: string;
  fotoAwal: string; // Base64 data URL
  isAnonim?: boolean;
  trackingPin?: string;

  status: StatusAduanWarga;
  instansiTujuan?: string;
  catatanPetugas?: string;
  fotoTindakLanjut?: string; // Base64 data URL dengan stempel waktu canvas
  ditindaklanjutiOleh?: string;
  ditindaklanjutiRole?: string;
  riwayatStatus?: RiwayatStatusAduan[];
  createdAt: string;
  updatedAt?: string;
  selesaiAt?: string;
}

export interface MasterJenisSurat {
  id: string;
  nama: string;
  prefixNomor: string;
  deskripsi: string;
  syaratBerkas: string[];
  ketentuanPengisian?: string;
  isActive: boolean;
  isCustom?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type BidangUsulanMusrenbang =
  | 'Infrastruktur & Sarana Prasarana'
  | 'Ekonomi & Pemberdayaan Masyarakat'
  | 'Pelatihan Keterampilan Masyarakat'
  | 'Sosial, Budaya, Kesehatan & Pendidikan'
  | 'Lingkungan Hidup & Ketertiban Umum';

export type UnsurPengusulMusrenbang =
  | 'Kepala Lingkungan (Kepling)'
  | 'LPM'
  | 'PKK'
  | 'Karang Taruna'
  | 'Posyandu'
  | 'Tokoh Masyarakat / Agama / Pemuda'
  | 'Warga Umum'
  | 'Lainnya';

export type UrgensiMusrenbang =
  | 'Sangat Mendesak'
  | 'Mendesak'
  | 'Cukup Mendesak';

export interface MusrenbangPhotoItem {
  id: string;
  dataUrl: string;
  fileName: string;
  compressedSizeKb: number;
}

export interface UsulanMusrenbangItem {
  id: string; // Format MRB-2027-001
  namaPengusul: string;
  alamatDomisili: string;
  lingkungan: string; // Lingkungan I .. Lingkungan XXIV
  unsurPengusul: UnsurPengusulMusrenbang;
  unsurLainnyaDetail?: string;

  bidangUsulan: BidangUsulanMusrenbang;
  judulUsulan: string;
  permasalahan: string;
  lokasiSpesifik: string;
  koordinatGps: string;
  volumeKegiatan: string;
  penerimaManfaat: string;
  tingkatUrgensi: UrgensiMusrenbang;
  perkiraanAnggaran?: string;

  fotoKondisi: MusrenbangPhotoItem[];
  catatanTambahan?: string;

  sheetsSyncStatus: 'terkirim' | 'lokal' | 'gagal';
  sheetsSyncMessage?: string;
  drivePdfUrl?: string;
  driveDocxUrl?: string;
  driveArchivedAt?: string;
  createdAt: string;
}

export interface MusrenbangSheetsConfig {
  webhookUrl: string;
  spreadsheetUrl?: string;
  isLocked?: boolean;
  lockedAt?: string;
  lockedBy?: string;
  lockMessage?: string;
  updatedAt?: string;
}

export type JenisProdukUmkm =
  | 'Kuliner / Makanan & Minuman'
  | 'Ramuan Tradisional'
  | 'Kerajinan Tangan'
  | 'Fashion / Pakaian'
  | 'Jasa'
  | 'Pertanian / Sembako'
  | 'Lainnya'
  // Legacy category labels kept for backward compatibility with older Firestore docs
  | 'Kuliner'
  | 'Kerajinan'
  | 'Fashion'
  | 'Sembako';

export type UmkmStatus = 'pending' | 'approved' | 'hidden' | 'rejected';

export type StatusHalalUmkm = 'halal' | 'non_halal' | '';

export interface UmkmProdukItem {
  id?: string;
  nama: string;
  harga: string;
  satuanHarga?: string;
  bahanBaku?: string;
  deskripsiProduk?: string;
  fotoUrl: string;
  jenisProduk?: string;
  statusHalal?: StatusHalalUmkm;
  createdAt?: string;
  fromSubcollection?: boolean;
}

export interface UmkmItem {
  id: string;
  slug?: string;
  namaUmkm: string;
  namaPemilik: string;
  jenisProduk: JenisProdukUmkm;
  kategoriList?: string[];
  statusHalal?: StatusHalalUmkm;
  noSertifikatHalal?: string;
  fotoSertifikatHalal?: string;
  namaProduk: string;
  harga?: string;
  satuanHarga?: string;
  lingkungan: string;
  alamatLengkap: string;
  nomorWhatsApp: string;
  tautanTokoOnline?: string;
  fotoFlyerUrl: string;
  fotoToko?: string;
  fotoUrl?: string;
  produkList?: UmkmProdukItem[];
  jumlahProduk?: number;
  status?: UmkmStatus;
  sumber?: string;
  persetujuanPublikasi?: boolean;
  approvedBy?: string;
  approvedAt?: string;
  isVisible?: boolean;
  hasKtp?: boolean;
  pinHash?: string;
  createdByUid?: string;
  didaftarkanOleh?: string;
  didaftarkanOlehRole?: string;
  didaftarkanOlehLingkungan?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface UmkmKtpPrivatRecord {
  tokoId: string;
  namaToko: string;
  namaPemilik: string;
  fotoKtp: string;
  pinPlain?: string;
  uploadedAt?: unknown;
}

export type KategoriKegiatanKelurahan =
  | 'Pelayanan Publik'
  | 'Gotong Royong'
  | 'Musrenbang'
  | 'Posyandu & Kesehatan'
  | 'TP PKK'
  | 'Keamanan / Trantibum'
  | 'Umum';

export interface KegiatanKelurahanItem {
  id: string;
  judul: string;
  tanggal: string; // YYYY-MM-DD
  kategori: KategoriKegiatanKelurahan;
  keterangan?: string;
  deskripsi?: string;
  fotoUrl: string;
  foto?: string;
  fotoList?: string[];
  tautanInstagram?: string;
  linkInstagram?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}


