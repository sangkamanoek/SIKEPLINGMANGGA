import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Baby,
  Plus,
  Trash2,
  Edit3,
  Download,
  Search,
  X,
  Camera,
  MapPin,
  Printer,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Check,
  AlertCircle,
} from 'lucide-react';
import {
  UserAccount,
  PosyanduReport,
  FotoDokumentasi,
  PosyanduSpmKey,
  PosyanduSpmBidangData,
  PosyanduSpmPelayanan,
  PosyanduPeriodeLaporan,
} from '../types';
import {
  subscribePosyanduReports,
  fetchPosyanduReports,
  fetchSinglePosyanduReport,
  savePosyanduReport,
  deletePosyanduReport,
  hasMissingPosyanduPhotoUrls,
} from '../lib/pkkPosyanduService';
import { KETUA_PKK_LINGKUNGAN_ACCOUNTS } from '../data/keplingList';
import { KopSuratPkk } from './KopSuratPkk';
import { RealtimeSyncStatusPanel } from './RealtimeSyncStatusPanel';
import { printOfficialDocument, downloadPdfDocument } from '../utils/printHelper';
import { compressMultipleFiles } from '../lib/imageCompressor';
import { getDirectImageUrl } from '../lib/formatter';
import {
  buildInternalCacheKey,
  deletePublicCache,
  getCachedPublicDataSync,
  getPublicCache,
  setPublicCache,
} from '../lib/publicCache';

interface SpmDefinition {
  key: PosyanduSpmKey;
  label: string;
  shortLabel: string;
  description: string;
  kegiatanOptions: string[];
  accentText: string;
  accentBg: string;
  accentBorder: string;
}

const SPM_DEFINITIONS: SpmDefinition[] = [
  {
    key: 'pendidikan',
    label: '1. Bidang Pendidikan',
    shortLabel: 'Pendidikan',
    description: 'Dukungan PAUD, taman bacaan/literasi, literasi digital, serta identifikasi kebutuhan alat peraga edukasi (APE).',
    kegiatanOptions: [
      'Dukungan & pendampingan PAUD',
      'Pengelolaan taman bacaan / literasi',
      'Edukasi literasi digital keluarga',
      'Identifikasi ketersediaan & kebutuhan APE',
      'Penyuluhan pendidikan anak usia dini',
    ],
    accentText: 'text-indigo-800',
    accentBg: 'bg-indigo-50',
    accentBorder: 'border-indigo-200',
  },
  {
    key: 'kesehatan',
    label: '2. Bidang Kesehatan (ILP / Siklus Hidup)',
    shortLabel: 'Kesehatan',
    description: 'Pelayanan ibu hamil, bayi, balita, anak prasekolah, usia sekolah, remaja, dewasa, lansia, serta rujukan Pustu/Puskesmas.',
    kegiatanOptions: [
      'Penimbangan & pengukuran gizi / deteksi stunting',
      'Imunisasi dasar lengkap & lanjutan',
      'Pemberian Vitamin A, obat cacing & TTD',
      'Pemberian Makanan Tambahan (PMT)',
      'Pemeriksaan ibu hamil (ANC) & KEK',
      'Skrining PTM dewasa & lansia (tensi/gula darah)',
      'Penyuluhan kesehatan, PHBS & ASI eksklusif',
      'Rujukan ke Pustu / Puskesmas',
    ],
    accentText: 'text-rose-800',
    accentBg: 'bg-rose-50',
    accentBorder: 'border-rose-200',
  },
  {
    key: 'pekerjaanUmum',
    label: '3. Bidang Pekerjaan Umum (PU)',
    shortLabel: 'Pekerjaan Umum',
    description: 'Edukasi air minum/bersih, pengelolaan sampah & limbah domestik, serta identifikasi kebutuhan sarana sanitasi lingkungan.',
    kegiatanOptions: [
      'Edukasi pemenuhan & kualitas air minum bersih',
      'Edukasi pemilahan sampah & limbah rumah tangga',
      'Identifikasi kebutuhan saluran drainase / sanitasi',
      'Identifikasi kebutuhan jalan / akses lingkungan',
      'Koordinasi kerja bakti fasilitas umum',
    ],
    accentText: 'text-sky-800',
    accentBg: 'bg-sky-50',
    accentBorder: 'border-sky-200',
  },
  {
    key: 'perumahanRakyat',
    label: '4. Bidang Perumahan Rakyat',
    shortLabel: 'Perumahan Rakyat',
    description: 'Identifikasi rumah tidak layak huni (RTLH), KIE lingkungan bersih & sehat, serta pemanfaatan pekarangan/pangan lokal.',
    kegiatanOptions: [
      'Identifikasi rumah tidak layak huni (RTLH)',
      'KIE lingkungan rumah bersih & sehat',
      'Edukasi pemanfaatan pekarangan / tanaman pangan lokal',
      'Sosialisasi lubang biopori / hidroponik / kompos',
      'Pendataan jamban sehat rumah tangga',
    ],
    accentText: 'text-emerald-800',
    accentBg: 'bg-emerald-50',
    accentBorder: 'border-emerald-200',
  },
  {
    key: 'trantibumlinmas',
    label: '5. Bidang Trantibumlinmas',
    shortLabel: 'Trantibumlinmas',
    description: 'Penyuluhan ketenteraman & ketertiban umum, kesiapsiagaan/mitigasi bencana, serta pencegahan KDRT dan perlindungan masyarakat.',
    kegiatanOptions: [
      'Penyuluhan ketenteraman & ketertiban umum',
      'Edukasi kesiapsiagaan & mitigasi bencana',
      'Pendampingan / koordinasi pascabencana',
      'Pencegahan KDRT & perlindungan anak/perempuan',
      'Deteksi dini gangguan keamanan lingkungan',
    ],
    accentText: 'text-amber-900',
    accentBg: 'bg-amber-50',
    accentBorder: 'border-amber-200',
  },
  {
    key: 'sosial',
    label: '6. Bidang Sosial',
    shortLabel: 'Sosial',
    description: 'Identifikasi PMKS, fakir miskin, penyandang disabilitas, lansia terlantar, serta fasilitasi akses bantuan sosial.',
    kegiatanOptions: [
      'Identifikasi PMKS / fakir miskin / warga rentan',
      'Pendataan penyandang disabilitas & lansia terlantar',
      'Fasilitasi akses bantuan sosial (PKH/BPNT/lainnya)',
      'Komunikasi, informasi & edukasi kesejahteraan sosial',
      'Pemberdayaan komunitas & gotong royong sosial',
    ],
    accentText: 'text-slate-800',
    accentBg: 'bg-slate-100',
    accentBorder: 'border-slate-300',
  },
];

const SUMBER_PENDANAAN_OPTIONS = [
  'APBD / Dana Kelurahan',
  'Swadaya Masyarakat',
  'Bantuan Pemerintah / CSR',
  'Campuran (APBD & Swadaya)',
  'Lainnya',
];

const PERIODE_OPTIONS: PosyanduPeriodeLaporan[] = ['Bulanan', 'Tahunan', 'Sewaktu-waktu'];

const createEmptySpmState = (): PosyanduSpmPelayanan => ({
  pendidikan: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  kesehatan: { aktif: true, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  pekerjaanUmum: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  perumahanRakyat: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  trantibumlinmas: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  sosial: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
});

const getKesehatanTotal = (report: PosyanduReport): number => {
  const sumAges =
    (Number(report.posyanduBayi02Tahun) || 0) +
    (Number(report.posyanduBalita25Tahun) || 0) +
    (Number(report.posyanduAnak612Tahun) || 0) +
    (Number(report.posyanduRemaja1318Tahun) || 0) +
    (Number(report.posyanduDewasaIbuHamil1959Tahun) || 0) +
    (Number(report.posyanduLansia60TahunKeatas) || 0);
  const stored = Number(report.posyanduJumlahWargaTotal) || 0;
  return sumAges > 0 ? sumAges : stored;
};

const normalizeSpmPelayanan = (report: PosyanduReport): PosyanduSpmPelayanan => {
  const base = createEmptySpmState();
  const kesTotal = getKesehatanTotal(report);
  const existing = report.spmPelayanan || {};

  (Object.keys(base) as PosyanduSpmKey[]).forEach((key) => {
    const incoming = existing[key];
    if (key === 'kesehatan') {
      const hasLegacyKes =
        kesTotal > 0 ||
        (Array.isArray(report.posyanduJenisLayanan) && report.posyanduJenisLayanan.length > 0);
      base.kesehatan = {
        aktif: incoming?.aktif ?? hasLegacyKes,
        jumlahSasaran: kesTotal > 0 ? kesTotal : Number(incoming?.jumlahSasaran) || 0,
        kegiatan:
          Array.isArray(incoming?.kegiatan) && incoming.kegiatan.length > 0
            ? incoming.kegiatan
            : Array.isArray(report.posyanduJenisLayanan)
              ? report.posyanduJenisLayanan
              : [],
        catatan: incoming?.catatan || report.posyanduKeterangan || '',
      };
    } else if (incoming) {
      base[key] = {
        aktif: Boolean(incoming.aktif || (Number(incoming.jumlahSasaran) || 0) > 0 || (incoming.kegiatan?.length || 0) > 0),
        jumlahSasaran: Number(incoming.jumlahSasaran) || 0,
        kegiatan: Array.isArray(incoming.kegiatan) ? incoming.kegiatan : [],
        catatan: incoming.catatan || '',
      };
    }
  });

  return base;
};

const getTotalSasaranLintasSpm = (report: PosyanduReport): number => {
  const spm = normalizeSpmPelayanan(report);
  return (Object.keys(spm) as PosyanduSpmKey[]).reduce(
    (acc, key) => acc + (spm[key].aktif ? Number(spm[key].jumlahSasaran) || 0 : 0),
    0
  );
};

const getActiveSpmKeys = (report: PosyanduReport): PosyanduSpmKey[] => {
  const spm = normalizeSpmPelayanan(report);
  return (Object.keys(spm) as PosyanduSpmKey[]).filter((k) => spm[k].aktif);
};

const getReportPeriode = (report: PosyanduReport): PosyanduPeriodeLaporan => {
  return report.periodeLaporan || 'Bulanan';
};

const resolvePosyanduFotoUrl = (foto: any): string => {
  if (!foto || typeof foto !== 'object') return '';
  const raw = foto.url || foto.src || foto.dataUrl || foto.base64 || '';
  if (!raw || typeof raw !== 'string') return '';
  return getDirectImageUrl(raw);
};

const formatProperWriting = (text: string): string => {
  if (!text) return '';
  let formatted = text.replace(/(^\s*|[.!?]\s+)([a-z])/g, (m) => m.toUpperCase());
  const keywords = [
    { pattern: /\bpkk\b/gi, replacement: 'PKK' },
    { pattern: /\btp-pkk\b/gi, replacement: 'TP-PKK' },
    { pattern: /\blurah\b/gi, replacement: 'Lurah' },
    { pattern: /\bkelurahan\b/gi, replacement: 'Kelurahan' },
    { pattern: /\bmangga\b/gi, replacement: 'Mangga' },
    { pattern: /\bkepling\b/gi, replacement: 'Kepling' },
    { pattern: /\bkepala lingkungan\b/gi, replacement: 'Kepala Lingkungan' },
    { pattern: /\btaman pkk\b/gi, replacement: 'Taman PKK' },
    { pattern: /\btoga\b/gi, replacement: 'TOGA' },
    { pattern: /\bpoltekkes\b/gi, replacement: 'Poltekkes' },
    { pattern: /\bkemenkes\b/gi, replacement: 'Kemenkes' },
    { pattern: /\bpkl\b/gi, replacement: 'PKL' },
    { pattern: /\bgizi\b/gi, replacement: 'Gizi' },
    { pattern: /\bdawis\b/gi, replacement: 'Dawis' },
    { pattern: /\bdasa wisma\b/gi, replacement: 'Dasa Wisma' },
    { pattern: /\bposyandu\b/gi, replacement: 'Posyandu' },
    { pattern: /\bspm\b/gi, replacement: 'SPM' },
    { pattern: /\bilp\b/gi, replacement: 'ILP' },
    { pattern: /\brtlh\b/gi, replacement: 'RTLH' },
    { pattern: /\bpmks\b/gi, replacement: 'PMKS' },
  ];
  keywords.forEach((kw) => {
    formatted = formatted.replace(kw.pattern, kw.replacement);
  });
  return formatted;
};

const normalizePetugasNama = (name?: string): string => {
  if (!name) return 'Pelapor PKK Lingkungan';
  if (name.includes('Ny. Sekretaris') || name === 'Ny. Sekretaris PKK Kelurahan Mangga' || name === 'sekretaris_pkk') {
    return 'Nur Aisyah Dewi, A.Md';
  }
  return name;
};

const getPetugasJabatan = (report: PosyanduReport): string => {
  const acc = KETUA_PKK_LINGKUNGAN_ACCOUNTS.find(
    (a) => a.nomorLingkungan === report.nomorLingkungan || a.id === report.pkkLingkunganId
  );
  if (acc) {
    return `Ketua TP-PKK ${acc.lingkungan}`;
  }
  if (report.namaPetugas?.includes('Aisyah') || report.namaPetugas?.includes('Sekretaris')) {
    return 'Sekretaris TP-PKK Kelurahan Mangga';
  }
  if (report.namaPetugas?.includes('Fransiska')) {
    return 'Ketua TP-PKK Kelurahan Mangga';
  }
  return `Ketua TP-PKK Lingkungan ${report.nomorLingkungan || ''}`;
};

const formatTanggalIndo = (dateStr?: string): string => {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return dateStr;
  }
};

const getNamaHariIndo = (dateStr?: string): string => {
  if (!dateStr) return '';
  try {
    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const d = new Date(dateStr);
    return days[d.getDay()] || 'Senin';
  } catch {
    return 'Senin';
  }
};

const canManageReport = (currentUser: UserAccount, report?: PosyanduReport): boolean => {
  if (
    currentUser.role === 'super_admin' ||
    currentUser.role === 'ketua_pkk_kelurahan' ||
    currentUser.role === 'sekretaris_pkk' ||
    currentUser.role === 'sekretaris' ||
    currentUser.role === 'ketua_pokja' ||
    currentUser.role === 'ketua_pkk_lingkungan'
  ) {
    return true;
  }
  return Boolean(report && currentUser.id === report.pkkLingkunganId);
};

interface PkkPosyanduViewProps {
  currentUser: UserAccount;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const PkkPosyanduView: React.FC<PkkPosyanduViewProps> = ({ currentUser, onShowToast }) => {
  const posyanduCacheKey = useMemo(
    () => buildInternalCacheKey('posyandu', currentUser.role),
    [currentUser.role]
  );
  const initialCachedReports = useMemo(
    () => getCachedPublicDataSync<PosyanduReport[]>(posyanduCacheKey),
    [posyanduCacheKey]
  );
  const [reports, setReports] = useState<PosyanduReport[]>(() => initialCachedReports ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(
    () => !(initialCachedReports && initialCachedReports.length > 0)
  );
  const [filterLingkungan, setFilterLingkungan] = useState<string>(
    currentUser.role === 'ketua_pkk_lingkungan' ? String(currentUser.nomorLingkungan) : 'ALL'
  );
  const [filterPeriode, setFilterPeriode] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(12);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setVisibleLimit(12);
  }, [filterLingkungan, filterPeriode, searchQuery]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Print & Preview Modal State
  const [selectedPrintReport, setSelectedPrintReport] = useState<PosyanduReport | null>(null);
  const [isRecapModalOpen, setIsRecapModalOpen] = useState<boolean>(false);
  const [isExportingPDF, setIsExportingPDF] = useState<boolean>(false);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  // Form State — Identitas & Kelembagaan
  const defaultLkNum = currentUser.nomorLingkungan || 1;
  const [formLingkunganNomor, setFormLingkunganNomor] = useState<number>(defaultLkNum);
  const [formNamaPetugas, setFormNamaPetugas] = useState<string>(currentUser.nama);
  const [formTanggal, setFormTanggal] = useState<string>(new Date().toISOString().split('T')[0]);
  const [formPeriode, setFormPeriode] = useState<PosyanduPeriodeLaporan>('Bulanan');
  const [formNoRegistrasi, setFormNoRegistrasi] = useState<string>('');
  const [formPosyanduNama, setFormPosyanduNama] = useState<string>('');
  const [formPosyanduLokasi, setFormPosyanduLokasi] = useState<string>('');
  const [formJumlahKader, setFormJumlahKader] = useState<string>('');
  const [formSumberPendanaan, setFormSumberPendanaan] = useState<string>(SUMBER_PENDANAAN_OPTIONS[0]);

  // Form State — Bidang Kesehatan (Siklus Hidup / ILP)
  const [formBayi02, setFormBayi02] = useState<string>('');
  const [formBalita25, setFormBalita25] = useState<string>('');
  const [formAnak612, setFormAnak612] = useState<string>('');
  const [formRemaja1318, setFormRemaja1318] = useState<string>('');
  const [formDewasaBumil1959, setFormDewasaBumil1959] = useState<string>('');
  const [formLansia60, setFormLansia60] = useState<string>('');
  const [formJumlahRujukan, setFormJumlahRujukan] = useState<string>('');

  // Form State — 6 Bidang SPM (Permendagri No. 13 Tahun 2024)
  const [formSpm, setFormSpm] = useState<PosyanduSpmPelayanan>(createEmptySpmState);
  const [expandedSpm, setExpandedSpm] = useState<Record<PosyanduSpmKey, boolean>>({
    pendidikan: false,
    kesehatan: true,
    pekerjaanUmum: false,
    perumahanRakyat: false,
    trantibumlinmas: false,
    sosial: false,
  });

  // Form State — Kendala, Tindak Lanjut & Catatan Umum
  const [formKeterangan, setFormKeterangan] = useState<string>('');
  const [formPermasalahan, setFormPermasalahan] = useState<string>('');
  const [formTindakLanjut, setFormTindakLanjut] = useState<string>('');
  const [fotoList, setFotoList] = useState<FotoDokumentasi[]>([]);
  const [isProcessingPhotos, setIsProcessingPhotos] = useState(false);
  const [failedPhotoKeys, setFailedPhotoKeys] = useState<Record<string, boolean>>({});
  const [hydratingReportId, setHydratingReportId] = useState<string | null>(null);
  const attemptedHydrationIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let isMounted = true;
    let hasLiveData = false;

    getPublicCache<PosyanduReport[]>(posyanduCacheKey)
      .then((cached) => {
        if (!isMounted || hasLiveData) return;
        if (Array.isArray(cached) && cached.length > 0) {
          setReports(cached);
          setIsLoading(false);
        }
      })
      .catch(() => {});

    const unsub = subscribePosyanduReports((items) => {
      if (!isMounted) return;
      hasLiveData = true;
      setReports(items);
      setIsLoading(false);
      setPublicCache(posyanduCacheKey, items, { scope: 'internal' }).catch(() => {});
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, [posyanduCacheKey]);

  useEffect(() => {
    const candidates = reports.filter(
      (r) => r && r.id && hasMissingPosyanduPhotoUrls(r) && !attemptedHydrationIdsRef.current.has(r.id)
    );
    if (candidates.length === 0) return;

    candidates.forEach((candidate) => {
      attemptedHydrationIdsRef.current.add(candidate.id);
      fetchSinglePosyanduReport(candidate.id, false)
        .then((hydrated) => {
          if (hydrated && !hasMissingPosyanduPhotoUrls(hydrated)) {
            setReports((prev) => prev.map((it) => (it.id === hydrated.id ? hydrated : it)));
          }
        })
        .catch(() => {});
    });
  }, [reports]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewPhotoUrl) {
        setPreviewPhotoUrl(null);
      } else if (selectedPrintReport) {
        setSelectedPrintReport(null);
      } else if (isRecapModalOpen) {
        setIsRecapModalOpen(false);
      } else if (isModalOpen) {
        setIsModalOpen(false);
      }
    };
    if (previewPhotoUrl || selectedPrintReport || isRecapModalOpen || isModalOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [previewPhotoUrl, selectedPrintReport, isRecapModalOpen, isModalOpen]);

  const totalKesehatanSiklusHidup = useMemo(() => {
    return (
      (parseInt(formBayi02, 10) || 0) +
      (parseInt(formBalita25, 10) || 0) +
      (parseInt(formAnak612, 10) || 0) +
      (parseInt(formRemaja1318, 10) || 0) +
      (parseInt(formDewasaBumil1959, 10) || 0) +
      (parseInt(formLansia60, 10) || 0)
    );
  }, [formBayi02, formBalita25, formAnak612, formRemaja1318, formDewasaBumil1959, formLansia60]);

  const totalSasaranForm6Spm = useMemo(() => {
    return SPM_DEFINITIONS.reduce((sum, def) => {
      if (def.key === 'kesehatan') {
        return sum + (formSpm.kesehatan.aktif ? totalKesehatanSiklusHidup : 0);
      }
      const data = formSpm[def.key];
      return sum + (data.aktif ? Number(data.jumlahSasaran) || 0 : 0);
    }, 0);
  }, [formSpm, totalKesehatanSiklusHidup]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return reports.filter((r) => {
      if (q) {
        const matchId = (r.id || '').toLowerCase().includes(q);
        const matchNama = (r.posyanduNama || '').toLowerCase().includes(q);
        const matchReg = (r.nomorRegistrasiPosyandu || '').toLowerCase().includes(q);
        const matchPetugas = (r.namaPetugas || '').toLowerCase().includes(q);
        const matchLokasi = (r.posyanduLokasi || '').toLowerCase().includes(q);
        const matchKet = (r.posyanduKeterangan || '').toLowerCase().includes(q);
        const matchLingkungan = (r.lingkungan || '').toLowerCase().includes(q);
        const isMatch =
          matchId || matchNama || matchReg || matchPetugas || matchLokasi || matchKet || matchLingkungan;

        if (!isMatch) return false;
        if (matchId) return true;
      }

      if (filterLingkungan !== 'ALL') {
        const targetLk = parseInt(filterLingkungan, 10);
        const reportLk = Number(r.nomorLingkungan);
        if (reportLk !== targetLk) return false;
      }

      if (filterPeriode !== 'ALL') {
        if (getReportPeriode(r) !== filterPeriode) return false;
      }

      return true;
    });
  }, [reports, filterLingkungan, filterPeriode, searchQuery]);

  const summaryStats = useMemo(() => {
    const spmTotals: Record<PosyanduSpmKey, { reports: number; sasaran: number }> = {
      pendidikan: { reports: 0, sasaran: 0 },
      kesehatan: { reports: 0, sasaran: 0 },
      pekerjaanUmum: { reports: 0, sasaran: 0 },
      perumahanRakyat: { reports: 0, sasaran: 0 },
      trantibumlinmas: { reports: 0, sasaran: 0 },
      sosial: { reports: 0, sasaran: 0 },
    };

    let totalSasaran = 0;
    let totalRujukan = 0;
    let activeSpmCount = 0;

    filteredReports.forEach((r) => {
      const spm = normalizeSpmPelayanan(r);
      totalRujukan += Number(r.jumlahRujukanKesehatan) || 0;
      (Object.keys(spm) as PosyanduSpmKey[]).forEach((key) => {
        if (spm[key].aktif) {
          spmTotals[key].reports += 1;
          spmTotals[key].sasaran += Number(spm[key].jumlahSasaran) || 0;
          totalSasaran += Number(spm[key].jumlahSasaran) || 0;
        }
      });
    });

    (Object.keys(spmTotals) as PosyanduSpmKey[]).forEach((key) => {
      if (spmTotals[key].reports > 0) activeSpmCount += 1;
    });

    const kesehatanAges = filteredReports.reduce(
      (acc, r) => ({
        bayi02: acc.bayi02 + (Number(r.posyanduBayi02Tahun) || 0),
        balita25: acc.balita25 + (Number(r.posyanduBalita25Tahun) || 0),
        anak612: acc.anak612 + (Number(r.posyanduAnak612Tahun) || 0),
        remaja1318: acc.remaja1318 + (Number(r.posyanduRemaja1318Tahun) || 0),
        dewasaBumil: acc.dewasaBumil + (Number(r.posyanduDewasaIbuHamil1959Tahun) || 0),
        lansia60: acc.lansia60 + (Number(r.posyanduLansia60TahunKeatas) || 0),
      }),
      { bayi02: 0, balita25: 0, anak612: 0, remaja1318: 0, dewasaBumil: 0, lansia60: 0 }
    );

    const lingkunganSet = new Set(filteredReports.map((r) => Number(r.nomorLingkungan)).filter(Boolean));

    return {
      spmTotals,
      totalSasaran,
      totalRujukan,
      activeSpmCount,
      kesehatanAges,
      lingkunganCount: lingkunganSet.size,
    };
  }, [filteredReports]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const remainingSlots = Math.max(0, 4 - fotoList.length);
    if (remainingSlots === 0) {
      onShowToast?.('Maksimal 4 foto dokumentasi per laporan Posyandu.', 'info');
      e.target.value = '';
      return;
    }

    setIsProcessingPhotos(true);
    try {
      const selectedFiles = Array.from(files).slice(0, remainingSlots);
      const dataTransfer = new DataTransfer();
      selectedFiles.forEach((f) => dataTransfer.items.add(f));
      const compressedList = await compressMultipleFiles(dataTransfer.files, 720, 0.45, 'posyandu');
      if (compressedList.length > 0) {
        setFotoList((prev) => [...prev, ...compressedList].slice(0, 4));
        onShowToast?.(`Berhasil memproses ${compressedList.length} foto dokumentasi!`, 'success');
      }
    } catch (err) {
      console.warn('Gagal memproses foto posyandu:', err);
      onShowToast?.('Gagal memproses foto dokumentasi.', 'error');
    } finally {
      setIsProcessingPhotos(false);
      e.target.value = '';
    }
  };

  const handleToggleSpmAktif = (key: PosyanduSpmKey) => {
    setFormSpm((prev) => {
      const nextAktif = !prev[key].aktif;
      return {
        ...prev,
        [key]: { ...prev[key], aktif: nextAktif },
      };
    });
    setExpandedSpm((prev) => ({
      ...prev,
      [key]: true,
    }));
  };

  const handleToggleSpmKegiatan = (key: PosyanduSpmKey, option: string) => {
    setFormSpm((prev) => {
      const currentList = prev[key].kegiatan || [];
      const exists = currentList.includes(option);
      const nextList = exists ? currentList.filter((item) => item !== option) : [...currentList, option];
      return {
        ...prev,
        [key]: {
          ...prev[key],
          aktif: nextList.length > 0 ? true : prev[key].aktif,
          kegiatan: nextList,
        },
      };
    });
  };

  const handleSpmSasaranChange = (key: PosyanduSpmKey, rawVal: string) => {
    const cleaned = rawVal.replace(/^0+(?=\d)/, '');
    const num = Math.max(0, parseInt(cleaned, 10) || 0);
    setFormSpm((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        aktif: num > 0 ? true : prev[key].aktif,
        jumlahSasaran: num,
      },
    }));
  };

  const handleSpmCatatanChange = (key: PosyanduSpmKey, value: string) => {
    setFormSpm((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        catatan: value,
      },
    }));
  };

  const handleOpenAdd = () => {
    setIsEditing(false);
    setEditingId(null);
    setFormLingkunganNomor(currentUser.nomorLingkungan || 1);
    setFormNamaPetugas(currentUser.nama);
    setFormTanggal(new Date().toISOString().split('T')[0]);
    setFormPeriode('Bulanan');
    setFormNoRegistrasi('');
    setFormPosyanduNama('');
    setFormPosyanduLokasi('');
    setFormJumlahKader('');
    setFormSumberPendanaan(SUMBER_PENDANAAN_OPTIONS[0]);
    setFormBayi02('');
    setFormBalita25('');
    setFormAnak612('');
    setFormRemaja1318('');
    setFormDewasaBumil1959('');
    setFormLansia60('');
    setFormJumlahRujukan('');
    setFormSpm(createEmptySpmState());
    setExpandedSpm({
      pendidikan: false,
      kesehatan: true,
      pekerjaanUmum: false,
      perumahanRakyat: false,
      trantibumlinmas: false,
      sosial: false,
    });
    setFormKeterangan('');
    setFormPermasalahan('');
    setFormTindakLanjut('');
    setFotoList([]);
    setIsModalOpen(true);
  };

  const handleOpenEdit = async (report: PosyanduReport) => {
    let activeReport = report;
    if (hasMissingPosyanduPhotoUrls(report)) {
      const hydrated = await fetchSinglePosyanduReport(report.id, true).catch(() => null);
      if (hydrated) {
        activeReport = hydrated;
        setReports((prev) => prev.map((it) => (it.id === hydrated.id ? hydrated : it)));
      }
    }
    const normalizedSpm = normalizeSpmPelayanan(activeReport);

    setIsEditing(true);
    setEditingId(activeReport.id);
    setFormLingkunganNomor(activeReport.nomorLingkungan || 1);
    setFormNamaPetugas(normalizePetugasNama(activeReport.namaPetugas));
    setFormTanggal(activeReport.tanggal || new Date().toISOString().split('T')[0]);
    setFormPeriode(getReportPeriode(activeReport));
    setFormNoRegistrasi(activeReport.nomorRegistrasiPosyandu || '');
    setFormPosyanduNama(activeReport.posyanduNama || '');
    setFormPosyanduLokasi(activeReport.posyanduLokasi || '');
    setFormJumlahKader(String(activeReport.posyanduJumlahPetugasKader || ''));
    setFormSumberPendanaan(activeReport.sumberPendanaan || SUMBER_PENDANAAN_OPTIONS[0]);
    setFormBayi02(String(activeReport.posyanduBayi02Tahun || ''));
    setFormBalita25(String(activeReport.posyanduBalita25Tahun || ''));
    setFormAnak612(String(activeReport.posyanduAnak612Tahun || ''));
    setFormRemaja1318(String(activeReport.posyanduRemaja1318Tahun || ''));
    setFormDewasaBumil1959(String(activeReport.posyanduDewasaIbuHamil1959Tahun || ''));
    setFormLansia60(String(activeReport.posyanduLansia60TahunKeatas || ''));
    setFormJumlahRujukan(String(activeReport.jumlahRujukanKesehatan || ''));
    setFormSpm(normalizedSpm);
    setExpandedSpm({
      pendidikan: normalizedSpm.pendidikan.aktif,
      kesehatan: true,
      pekerjaanUmum: normalizedSpm.pekerjaanUmum.aktif,
      perumahanRakyat: normalizedSpm.perumahanRakyat.aktif,
      trantibumlinmas: normalizedSpm.trantibumlinmas.aktif,
      sosial: normalizedSpm.sosial.aktif,
    });
    setFormKeterangan(activeReport.posyanduKeterangan || '');
    setFormPermasalahan(activeReport.permasalahan || '');
    setFormTindakLanjut(activeReport.tindakLanjut || '');
    setFotoList(activeReport.dokumentasiFoto || []);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formPosyanduNama.trim()) {
      onShowToast?.('Nama Posyandu wajib diisi.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const selectedAcc =
        KETUA_PKK_LINGKUNGAN_ACCOUNTS.find((a) => a.nomorLingkungan === formLingkunganNomor) ||
        currentUser;

      const id = isEditing && editingId ? editingId : 'posyandu_' + Date.now();
      const existingReport = reports.find((r) => r.id === id);
      const lingkunganChanged =
        isEditing && existingReport && Number(existingReport.nomorLingkungan) !== Number(formLingkunganNomor);

      const kesKegiatan = formSpm.kesehatan.kegiatan || [];
      const preparedSpm: PosyanduSpmPelayanan = {
        pendidikan: {
          aktif: formSpm.pendidikan.aktif,
          jumlahSasaran: formSpm.pendidikan.aktif ? Number(formSpm.pendidikan.jumlahSasaran) || 0 : 0,
          kegiatan: formSpm.pendidikan.kegiatan || [],
          catatan: (formSpm.pendidikan.catatan || '').trim(),
        },
        kesehatan: {
          aktif: formSpm.kesehatan.aktif || totalKesehatanSiklusHidup > 0 || kesKegiatan.length > 0,
          jumlahSasaran: totalKesehatanSiklusHidup,
          kegiatan: kesKegiatan,
          catatan: (formSpm.kesehatan.catatan || '').trim(),
        },
        pekerjaanUmum: {
          aktif: formSpm.pekerjaanUmum.aktif,
          jumlahSasaran: formSpm.pekerjaanUmum.aktif ? Number(formSpm.pekerjaanUmum.jumlahSasaran) || 0 : 0,
          kegiatan: formSpm.pekerjaanUmum.kegiatan || [],
          catatan: (formSpm.pekerjaanUmum.catatan || '').trim(),
        },
        perumahanRakyat: {
          aktif: formSpm.perumahanRakyat.aktif,
          jumlahSasaran: formSpm.perumahanRakyat.aktif ? Number(formSpm.perumahanRakyat.jumlahSasaran) || 0 : 0,
          kegiatan: formSpm.perumahanRakyat.kegiatan || [],
          catatan: (formSpm.perumahanRakyat.catatan || '').trim(),
        },
        trantibumlinmas: {
          aktif: formSpm.trantibumlinmas.aktif,
          jumlahSasaran: formSpm.trantibumlinmas.aktif ? Number(formSpm.trantibumlinmas.jumlahSasaran) || 0 : 0,
          kegiatan: formSpm.trantibumlinmas.kegiatan || [],
          catatan: (formSpm.trantibumlinmas.catatan || '').trim(),
        },
        sosial: {
          aktif: formSpm.sosial.aktif,
          jumlahSasaran: formSpm.sosial.aktif ? Number(formSpm.sosial.jumlahSasaran) || 0 : 0,
          kegiatan: formSpm.sosial.kegiatan || [],
          catatan: (formSpm.sosial.catatan || '').trim(),
        },
      };

      const report: PosyanduReport = {
        ...(existingReport || {}),
        id,
        pkkLingkunganId: lingkunganChanged
          ? selectedAcc.id
          : existingReport?.pkkLingkunganId || selectedAcc.id,
        namaPetugas: formNamaPetugas.trim() || existingReport?.namaPetugas || selectedAcc.nama,
        lingkungan: `Lingkungan ${formLingkunganNomor}`,
        nomorLingkungan: formLingkunganNomor,
        tanggal: formTanggal,
        posyanduNama: formPosyanduNama.trim(),
        posyanduLokasi: formPosyanduLokasi.trim(),
        posyanduJumlahPetugasKader: formJumlahKader.trim(),
        posyanduJumlahWargaTotal: totalKesehatanSiklusHidup,
        posyanduBayi02Tahun: parseInt(formBayi02, 10) || 0,
        posyanduBalita25Tahun: parseInt(formBalita25, 10) || 0,
        posyanduAnak612Tahun: parseInt(formAnak612, 10) || 0,
        posyanduRemaja1318Tahun: parseInt(formRemaja1318, 10) || 0,
        posyanduDewasaIbuHamil1959Tahun: parseInt(formDewasaBumil1959, 10) || 0,
        posyanduLansia60TahunKeatas: parseInt(formLansia60, 10) || 0,
        posyanduJenisLayanan: kesKegiatan,
        posyanduKeterangan: formKeterangan.trim(),
        dokumentasiFoto: fotoList,
        createdAt: existingReport?.createdAt || new Date().toISOString(),
        regulasiAcuan: 'PERMENDAGRI_13_2024',
        nomorRegistrasiPosyandu: formNoRegistrasi.trim(),
        periodeLaporan: formPeriode,
        jumlahRujukanKesehatan: parseInt(formJumlahRujukan, 10) || 0,
        sumberPendanaan: formSumberPendanaan,
        permasalahan: formPermasalahan.trim(),
        tindakLanjut: formTindakLanjut.trim(),
        spmPelayanan: preparedSpm,
      };

      await savePosyanduReport(report);
      setReports((prev) => {
        const next = isEditing
          ? prev.map((r) => (r.id === report.id ? report : r))
          : [report, ...prev.filter((r) => r.id !== report.id)];
        setPublicCache(posyanduCacheKey, next, { scope: 'internal' }).catch(() => {});
        return next;
      });
      onShowToast?.(
        isEditing
          ? 'Laporan Posyandu (6 Bidang SPM) berhasil diperbarui.'
          : 'Laporan Posyandu (6 Bidang SPM) berhasil disimpan.',
        'success'
      );
      setIsModalOpen(false);
      setFotoList([]);
    } catch (err) {
      console.error(err);
      onShowToast?.('Gagal menyimpan laporan Posyandu.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    try {
      await deletePosyanduReport(id);
      setReports((prev) => {
        const next = prev.filter((r) => r.id !== id);
        setPublicCache(posyanduCacheKey, next, { scope: 'internal' }).catch(() => {});
        return next;
      });
      setConfirmDeleteId(null);
      onShowToast?.('Laporan Posyandu berhasil dihapus.', 'success');
    } catch {
      onShowToast?.('Gagal menghapus laporan.', 'error');
    }
  };

  const printSpmData = useMemo(
    () => (selectedPrintReport ? normalizeSpmPelayanan(selectedPrintReport) : null),
    [selectedPrintReport]
  );

  return (
    <div className="space-y-5 pb-12 animate-in fade-in duration-300 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-white text-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-0.5 flex-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
            Pokja IV PKK · Permendagri No. 13 Tahun 2024
          </p>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
            Laporan Posyandu 6 Bidang SPM
          </h1>
          <p className="hidden sm:block text-xs text-slate-500 max-w-2xl leading-relaxed">
            Pelayanan terpadu lintas Pendidikan, Kesehatan (ILP), Pekerjaan Umum, Perumahan Rakyat, Trantibumlinmas, dan Sosial dengan alur pelaporan berjenjang Pasal 24.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenAdd}
            className="h-9 px-3.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Buat Laporan</span>
          </button>
          <button
            type="button"
            onClick={() => setIsRecapModalOpen(true)}
            className="h-9 px-3 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ClipboardList className="w-4 h-4 shrink-0 text-slate-500" />
            <span>Rekap Periodik</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Total Laporan
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900 tabular-nums">
            {isLoading && reports.length === 0 ? (
              <span className="inline-block w-10 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              filteredReports.length
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {isLoading && reports.length === 0
              ? 'Memuat data...'
              : `${summaryStats.lingkunganCount} lingkungan terdata`}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Sasaran Lintas 6 SPM
          </div>
          <div className="mt-1 text-2xl font-black text-rose-800 tabular-nums">
            {isLoading && reports.length === 0 ? (
              <span className="inline-block w-12 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              summaryStats.totalSasaran.toLocaleString('id-ID')
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Total penerima layanan
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Rujukan Kesehatan
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900 tabular-nums">
            {isLoading && reports.length === 0 ? (
              <span className="inline-block w-10 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              summaryStats.totalRujukan.toLocaleString('id-ID')
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Ke Pustu / Puskesmas
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            Cakupan Bidang SPM
          </div>
          <div className="mt-1 text-2xl font-black text-emerald-800 tabular-nums">
            {isLoading && reports.length === 0 ? (
              <span className="inline-block w-12 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              `${summaryStats.activeSpmCount} / 6`
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Bidang aktif dilaporkan
          </div>
        </div>
      </div>

      <RealtimeSyncStatusPanel />

      {/* Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-auto sm:flex-1 min-w-0 sm:min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari nama Posyandu, no. registrasi, petugas, atau ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-rose-500 focus:outline-hidden"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={filterLingkungan}
            onChange={(e) => setFilterLingkungan(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white text-slate-800 focus:ring-2 focus:ring-rose-500"
          >
            <option value="ALL">Semua Lingkungan (24)</option>
            {KETUA_PKK_LINGKUNGAN_ACCOUNTS.map((acc) => (
              <option key={acc.id} value={acc.nomorLingkungan}>
                {acc.lingkungan} — {acc.nama}
              </option>
            ))}
          </select>

          <select
            value={filterPeriode}
            onChange={(e) => setFilterPeriode(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white text-slate-800 focus:ring-2 focus:ring-rose-500"
          >
            <option value="ALL">Semua Periode</option>
            {PERIODE_OPTIONS.map((p) => (
              <option key={p} value={p}>
                Periode {p}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={async () => {
              onShowToast?.('Menyinkronkan data laporan Posyandu...', 'info');
              try {
                await deletePublicCache(posyanduCacheKey);
                const data = await fetchPosyanduReports();
                setReports(data);
                setPublicCache(posyanduCacheKey, data, { scope: 'internal' }).catch(() => {});
                onShowToast?.(`Sinkronisasi selesai. ${data.length} laporan aktif.`, 'success');
              } catch {
                onShowToast?.('Gagal menyinkronkan data.', 'error');
              }
            }}
            className="px-3 py-2 rounded-xl border border-rose-200 text-xs font-bold bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sinkron Cloud</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setFilterLingkungan('ALL');
                setFilterPeriode('ALL');
                setSearchQuery('');
              }}
              className={`font-bold cursor-pointer transition-colors ${
                filterLingkungan === 'ALL' && filterPeriode === 'ALL'
                  ? 'text-rose-800 underline underline-offset-4'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({reports.length})
            </button>
            {currentUser.nomorLingkungan && (
              <button
                type="button"
                onClick={() => setFilterLingkungan(String(currentUser.nomorLingkungan))}
                className={`font-bold cursor-pointer transition-colors ${
                  filterLingkungan === String(currentUser.nomorLingkungan)
                    ? 'text-rose-800 underline underline-offset-4'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lingkungan Saya ({currentUser.nomorLingkungan})
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilterPeriode('Bulanan')}
              className={`font-bold cursor-pointer transition-colors ${
                filterPeriode === 'Bulanan'
                  ? 'text-rose-800 underline underline-offset-4'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setFilterPeriode('Tahunan')}
              className={`font-bold cursor-pointer transition-colors ${
                filterPeriode === 'Tahunan'
                  ? 'text-rose-800 underline underline-offset-4'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tahunan
            </button>
          </div>

          <span className="text-[11px] tabular-nums">
            Menampilkan <b className="text-slate-800">{filteredReports.length}</b> dari{' '}
            <b className="text-slate-800">{reports.length}</b> laporan
          </span>
        </div>
      </div>

      {/* Reports Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredReports.length === 0 ? (
          <div className="col-span-full p-12 text-center bg-white rounded-2xl border border-slate-200">
            <Baby className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="font-bold text-slate-800 text-sm">Belum ada laporan Posyandu</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Tidak ada data yang cocok dengan filter saat ini. Tampilkan semua laporan atau buat laporan baru sesuai format Permendagri No. 13 Tahun 2024.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFilterLingkungan('ALL');
                  setFilterPeriode('ALL');
                  setSearchQuery('');
                }}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
              >
                Reset Filter
              </button>
              <button
                type="button"
                onClick={handleOpenAdd}
                className="px-3.5 py-2 bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                Buat Laporan Baru
              </button>
            </div>
          </div>
        ) : (
          filteredReports.slice(0, visibleLimit).map((report) => {
            const spm = normalizeSpmPelayanan(report);
            const activeKeys = getActiveSpmKeys(report);
            const total6Spm = getTotalSasaranLintasSpm(report);
            const kesTotal = getKesehatanTotal(report);
            const periode = getReportPeriode(report);
            const isHighlighted =
              Boolean(searchQuery) && report.id.toLowerCase().includes(searchQuery.toLowerCase());
            const isConfirmingDelete = confirmDeleteId === report.id;

            return (
              <div
                key={report.id}
                className={`bg-white rounded-2xl border transition-all p-5 flex flex-col justify-between gap-4 hover:shadow-md ${
                  isHighlighted ? 'border-amber-400 ring-2 ring-amber-200' : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  {/* Unboxed Metadata Line */}
                  <div className="flex items-start justify-between gap-2 text-[11px] font-semibold text-slate-500">
                    <span className="truncate">
                      <span className="text-rose-800 font-bold">{report.lingkungan}</span>
                      {' · '}
                      <span>{periode}</span>
                      {' · '}
                      <span className="tabular-nums">{report.tanggal}</span>
                    </span>
                    {report.regulasiAcuan === 'PERMENDAGRI_13_2024' && (
                      <span className="text-[10px] font-bold text-emerald-700 shrink-0">
                        6 SPM
                      </span>
                    )}
                  </div>

                  {/* Posyandu Title */}
                  <div>
                    <h3 className="font-black text-slate-900 text-base leading-snug">
                      {report.posyanduNama}
                    </h3>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="truncate">
                        {report.posyanduLokasi || 'Lokasi belum diisi'}
                      </span>
                    </p>
                    {report.nomorRegistrasiPosyandu && (
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        Reg: {report.nomorRegistrasiPosyandu}
                      </p>
                    )}
                  </div>

                  {/* Total Sasaran Lintas 6 SPM & Kesehatan Breakdown */}
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-600">
                        Sasaran Lintas 6 SPM
                      </span>
                      <span className="text-sm font-black text-rose-800 tabular-nums">
                        {total6Spm.toLocaleString('id-ID')} jiwa
                      </span>
                    </div>

                    {spm.kesehatan.aktif && (
                      <div className="grid grid-cols-3 gap-x-2 gap-y-1 pt-2 border-t border-slate-200 text-[10px] text-slate-600 tabular-nums">
                        <div>0-2 Th: <b className="text-slate-900">{report.posyanduBayi02Tahun || 0}</b></div>
                        <div>2-5 Th: <b className="text-slate-900">{report.posyanduBalita25Tahun || 0}</b></div>
                        <div>6-12 Th: <b className="text-slate-900">{report.posyanduAnak612Tahun || 0}</b></div>
                        <div>13-18 Th: <b className="text-slate-900">{report.posyanduRemaja1318Tahun || 0}</b></div>
                        <div>19-59 Th: <b className="text-slate-900">{report.posyanduDewasaIbuHamil1959Tahun || 0}</b></div>
                        <div>60+ Th: <b className="text-slate-900">{report.posyanduLansia60TahunKeatas || 0}</b></div>
                      </div>
                    )}

                    {(report.jumlahRujukanKesehatan || 0) > 0 && (
                      <div className="pt-1.5 border-t border-slate-200 text-[10px] font-semibold text-amber-800 tabular-nums">
                        Rujukan Pustu / Puskesmas: {report.jumlahRujukanKesehatan} jiwa
                      </div>
                    )}
                  </div>

                  {/* Active 6 Bidang SPM summary (clean unboxed text line) */}
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      Bidang SPM Terlaksana ({activeKeys.length}/6)
                    </div>
                    <p className="text-[11px] font-semibold text-slate-700 leading-relaxed">
                      {activeKeys.length > 0
                        ? activeKeys
                            .map((k) => {
                              const def = SPM_DEFINITIONS.find((d) => d.key === k);
                              const count = k === 'kesehatan' ? kesTotal : spm[k].jumlahSasaran;
                              return `${def?.shortLabel} (${count})`;
                            })
                            .join(' · ')
                        : 'Belum ada bidang SPM dipilih'}
                    </p>
                  </div>

                  {report.posyanduKeterangan && (
                    <p className="text-xs text-slate-600 italic border-l-2 border-rose-200 pl-2.5 line-clamp-2">
                      {formatProperWriting(report.posyanduKeterangan)}
                    </p>
                  )}

                  {/* Foto Dokumentasi */}
                  {Array.isArray(report.dokumentasiFoto) && report.dokumentasiFoto.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                          <Camera className="w-3.5 h-3.5 text-rose-600" />
                          Foto ({report.dokumentasiFoto.length})
                        </span>
                        {hasMissingPosyanduPhotoUrls(report) && (
                          <button
                            type="button"
                            onClick={async () => {
                              setHydratingReportId(report.id);
                              const hydrated = await fetchSinglePosyanduReport(report.id, true).catch(() => null);
                              setHydratingReportId(null);
                              if (hydrated && !hasMissingPosyanduPhotoUrls(hydrated)) {
                                setReports((prev) => prev.map((it) => (it.id === hydrated.id ? hydrated : it)));
                                onShowToast?.('Foto dokumentasi berhasil dimuat dari Cloud.', 'success');
                              } else {
                                onShowToast?.('Data foto belum utuh di Cloud. Klik Edit untuk unggah ulang.', 'info');
                              }
                            }}
                            className="text-[10px] font-bold text-rose-700 hover:text-rose-900 flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${hydratingReportId === report.id ? 'animate-spin' : ''}`} />
                            <span>{hydratingReportId === report.id ? 'Memuat...' : 'Muat Foto'}</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {report.dokumentasiFoto.slice(0, 3).map((foto, fIdx) => {
                          const fotoUrl = resolvePosyanduFotoUrl(foto);
                          const photoKey = `${report.id}_${foto.id || fIdx}`;
                          const isRenderable = fotoUrl.length > 20 && !failedPhotoKeys[photoKey];
                          return (
                            <div
                              key={foto.id || fIdx}
                              onClick={async () => {
                                if (isRenderable) {
                                  setPreviewPhotoUrl(fotoUrl);
                                } else {
                                  setHydratingReportId(report.id);
                                  const hydrated = await fetchSinglePosyanduReport(report.id, true).catch(() => null);
                                  setHydratingReportId(null);
                                  if (hydrated) {
                                    setReports((prev) => prev.map((it) => (it.id === hydrated.id ? hydrated : it)));
                                    const hydratedUrl = resolvePosyanduFotoUrl(hydrated.dokumentasiFoto?.[fIdx]);
                                    if (hydratedUrl.length > 20) {
                                      setFailedPhotoKeys((prev) => {
                                        const next = { ...prev };
                                        delete next[photoKey];
                                        return next;
                                      });
                                      setPreviewPhotoUrl(hydratedUrl);
                                      return;
                                    }
                                  }
                                  onShowToast?.('File gambar masih kosong. Klik Edit untuk unggah ulang.', 'info');
                                }
                              }}
                              className="aspect-square rounded-lg overflow-hidden border border-slate-200 bg-slate-100 relative group cursor-pointer hover:border-rose-500 transition-colors flex items-center justify-center"
                              title={foto.name || `Foto ${fIdx + 1}`}
                            >
                              {isRenderable ? (
                                <>
                                  <img
                                    src={fotoUrl}
                                    alt={foto.name || `Foto ${fIdx + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                    onError={() => {
                                      setFailedPhotoKeys((prev) => ({ ...prev, [photoKey]: true }));
                                    }}
                                  />
                                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                    <Eye className="w-4 h-4" />
                                  </div>
                                </>
                              ) : (
                                <div className="p-1 text-center flex flex-col items-center justify-center text-slate-400">
                                  <ImageIcon className="w-4 h-4 text-slate-300" />
                                  <span className="text-[8px] text-rose-600 font-semibold mt-0.5">
                                    {hydratingReportId === report.id ? 'Memuat' : 'Ketuk muat'}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  {isConfirmingDelete ? (
                    <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-xs">
                      <span className="font-bold text-rose-900">Hapus laporan ini?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(report.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                        >
                          Ya, Hapus
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 truncate">
                        {normalizePetugasNama(report.namaPetugas)}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            setSelectedPrintReport(report);
                            if (hasMissingPosyanduPhotoUrls(report)) {
                              const hydrated = await fetchSinglePosyanduReport(report.id, true).catch(() => null);
                              if (hydrated) {
                                setSelectedPrintReport(hydrated);
                                setReports((prev) => prev.map((it) => (it.id === hydrated.id ? hydrated : it)));
                              }
                            }
                          }}
                          className="px-2.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-lg text-[10px] cursor-pointer flex items-center gap-1 transition-colors whitespace-nowrap"
                          title="Cetak Format Resmi A4 Permendagri 13/2024"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>PDF A4</span>
                        </button>
                        {canManageReport(currentUser, report) && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(report)}
                              className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                              title="Edit laporan"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(report.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Hapus laporan"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {filteredReports.length > visibleLimit && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 12)}
            className="px-5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-bold text-xs cursor-pointer transition-colors"
          >
            Muat Lebih Banyak ({filteredReports.length - visibleLimit} laporan tersisa)
          </button>
        </div>
      )}

      {/* MODAL REKAP PERIODIK (BULANAN / TAHUNAN) — PASAL 24 PERMENDAGRI 13/2024 */}
      {isRecapModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsRecapModalOpen(false);
          }}
          className="fixed inset-0 z-[120] bg-slate-950/85 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-6 flex flex-col max-h-[94vh]">
            <div className="bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <ClipboardList className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="font-black text-xs sm:text-sm truncate">
                  Rekapitulasi Periodik Posyandu 6 Bidang SPM (Pasal 24 Permendagri 13/2024)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setIsExportingPDF(true);
                    await downloadPdfDocument(
                      'lembar-cetak-rekap-posyandu-a4',
                      `Rekap_Posyandu_6SPM_Kel_Mangga_${filterPeriode}_${new Date().toISOString().slice(0, 10)}.pdf`
                    );
                    setIsExportingPDF(false);
                  }}
                  disabled={isExportingPDF}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExportingPDF ? 'Proses...' : 'Unduh PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printOfficialDocument(
                      'lembar-cetak-rekap-posyandu-a4',
                      `Rekap_Posyandu_6SPM_${filterPeriode}`
                    )
                  }
                  className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-lg cursor-pointer flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsRecapModalOpen(false)}
                  aria-label="Tutup Rekap"
                  className="p-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-6 overflow-auto bg-slate-200 flex-1">
              <div
                id="lembar-cetak-rekap-posyandu-a4"
                className="bg-white text-slate-900 w-[180mm] min-w-[180mm] mx-auto p-6 font-serif text-[8.5pt] leading-tight shadow-md border border-slate-300"
              >
                <KopSuratPkk />

                <div className="text-center my-3">
                  <h1 className="text-[11.5pt] font-black uppercase underline tracking-wide">
                    REKAPITULASI PELAPORAN POSYANDU 6 BIDANG SPM
                  </h1>
                  <div className="text-[8pt] font-sans mt-1 text-slate-700">
                    Acuan: Permendagri No. 13 Tahun 2024 (Pelaporan Berjenjang Pasal 24: Lurah → Camat)
                  </div>
                  <div className="text-[8pt] font-sans mt-0.5 font-bold text-slate-900">
                    Filter Wilayah: {filterLingkungan === 'ALL' ? 'Semua Lingkungan (24)' : `Lingkungan ${filterLingkungan}`} · Periode: {filterPeriode === 'ALL' ? 'Semua Periode' : filterPeriode} · Total Laporan: {filteredReports.length}
                  </div>
                </div>

                {/* Matriks Rekap 6 Bidang SPM */}
                <div className="mb-3 font-sans">
                  <div className="text-[8pt] font-bold uppercase mb-1">
                    A. REKAPITULASI CAPAIAN PER BIDANG SPM
                  </div>
                  <table className="w-full text-[8pt] border-[1.5px] border-black border-collapse">
                    <thead>
                      <tr className="bg-slate-100 font-bold">
                        <th className="w-8 border border-black py-1 text-center">NO</th>
                        <th className="border border-black py-1 px-2 text-left">BIDANG STANDAR PELAYANAN MINIMAL (SPM)</th>
                        <th className="w-28 border border-black py-1 text-center">JML. LAPORAN</th>
                        <th className="w-28 border border-black py-1 text-center">TOTAL SASARAN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SPM_DEFINITIONS.map((def, idx) => (
                        <tr key={def.key}>
                          <td className="border border-black py-1 text-center font-bold">{idx + 1}</td>
                          <td className="border border-black py-1 px-2 font-semibold">{def.shortLabel}</td>
                          <td className="border border-black py-1 text-center tabular-nums">
                            {summaryStats.spmTotals[def.key].reports}
                          </td>
                          <td className="border border-black py-1 text-center font-bold tabular-nums">
                            {summaryStats.spmTotals[def.key].sasaran.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 font-black">
                        <td className="border border-black py-1 text-center" colSpan={3}>
                          TOTAL AKUMULASI SASARAN LINTAS 6 BIDANG SPM
                        </td>
                        <td className="border border-black py-1 text-center text-rose-900 tabular-nums">
                          {summaryStats.totalSasaran.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Rekap Siklus Hidup Kesehatan */}
                <div className="mb-3 font-sans">
                  <div className="text-[8pt] font-bold uppercase mb-1">
                    B. REKAPITULASI SASARAN SIKLUS HIDUP BIDANG KESEHATAN (ILP) & RUJUKAN
                  </div>
                  <table className="w-full text-[7.5pt] border-[1.5px] border-black border-collapse text-center">
                    <thead>
                      <tr className="bg-slate-100 font-bold">
                        <th className="border border-black py-1 px-1">0–2 Th</th>
                        <th className="border border-black py-1 px-1">2–5 Th</th>
                        <th className="border border-black py-1 px-1">6–12 Th</th>
                        <th className="border border-black py-1 px-1">13–18 Th</th>
                        <th className="border border-black py-1 px-1">19–59 Th</th>
                        <th className="border border-black py-1 px-1">60+ Th</th>
                        <th className="border border-black py-1 px-1">Rujukan Pustu/Puskesmas</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-bold tabular-nums">
                        <td className="border border-black py-1.5">{summaryStats.kesehatanAges.bayi02}</td>
                        <td className="border border-black py-1.5">{summaryStats.kesehatanAges.balita25}</td>
                        <td className="border border-black py-1.5">{summaryStats.kesehatanAges.anak612}</td>
                        <td className="border border-black py-1.5">{summaryStats.kesehatanAges.remaja1318}</td>
                        <td className="border border-black py-1.5">{summaryStats.kesehatanAges.dewasaBumil}</td>
                        <td className="border border-black py-1.5">{summaryStats.kesehatanAges.lansia60}</td>
                        <td className="border border-black py-1.5 text-rose-900">{summaryStats.totalRujukan}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Daftar Ringkas Laporan */}
                <div className="mb-3 font-sans">
                  <div className="text-[8pt] font-bold uppercase mb-1">
                    C. DAFTAR LAPORAN YANG DIREKAP ({filteredReports.length} DOKUMEN)
                  </div>
                  <table className="w-full text-[7pt] border border-black border-collapse">
                    <thead>
                      <tr className="bg-slate-100 font-bold">
                        <th className="border border-black py-1 px-1 w-6 text-center">No</th>
                        <th className="border border-black py-1 px-1.5 text-left">Tanggal / Periode</th>
                        <th className="border border-black py-1 px-1.5 text-left">Lingkungan</th>
                        <th className="border border-black py-1 px-1.5 text-left">Nama Posyandu</th>
                        <th className="border border-black py-1 px-1.5 text-left">Bidang SPM Aktif</th>
                        <th className="border border-black py-1 px-1 w-14 text-center">Sasaran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredReports.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="border border-black py-2 text-center text-slate-500">
                            Belum ada data laporan pada filter ini.
                          </td>
                        </tr>
                      ) : (
                        filteredReports.map((r, idx) => (
                          <tr key={r.id}>
                            <td className="border border-black py-0.5 px-1 text-center">{idx + 1}</td>
                            <td className="border border-black py-0.5 px-1.5 tabular-nums">
                              {r.tanggal} ({getReportPeriode(r)})
                            </td>
                            <td className="border border-black py-0.5 px-1.5">{r.lingkungan}</td>
                            <td className="border border-black py-0.5 px-1.5 font-semibold">{r.posyanduNama}</td>
                            <td className="border border-black py-0.5 px-1.5">
                              {getActiveSpmKeys(r)
                                .map((k) => SPM_DEFINITIONS.find((d) => d.key === k)?.shortLabel)
                                .join(', ') || '-'}
                            </td>
                            <td className="border border-black py-0.5 px-1 text-center font-bold tabular-nums">
                              {getTotalSasaranLintasSpm(r)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pengesahan Berjenjang */}
                <div className="mt-5 font-sans text-[8pt] avoid-break grid grid-cols-2 gap-6">
                  <div className="text-center">
                    <div>Diteruskan Kepada,</div>
                    <div className="font-bold uppercase">CAMAT MEDAN TUNTUNGAN</div>
                    <div className="text-[7pt] text-slate-600">(Selaku Tim Pembina Posyandu Kecamatan)</div>
                    <div className="h-12" />
                    <div className="font-bold underline">( ________________________ )</div>
                  </div>
                  <div className="text-center">
                    <div>Medan, {formatTanggalIndo(new Date().toISOString().slice(0, 10))}</div>
                    <div className="font-bold uppercase">LURAH MANGGA</div>
                    <div className="text-[7pt] text-slate-600">(Selaku Ketua Tim Pembina Posyandu Kelurahan)</div>
                    <div className="h-12" />
                    <div className="font-bold underline">( ________________________ )</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU & CETAK LAPORAN POSYANDU SATUAN FORMAT A4 RESMI (PERMENDAGRI 13/2024) */}
      {selectedPrintReport && printSpmData && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPrintReport(null);
          }}
          className="fixed inset-0 z-[120] bg-slate-950/85 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-6 flex flex-col max-h-[94vh]">
            <div className="bg-slate-900 text-white px-3.5 py-3 sm:p-4 flex flex-col gap-2.5 shrink-0 border-b border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                  <h3 className="font-black text-xs sm:text-sm text-white truncate">
                    Pratinjau Laporan Posyandu A4 — Format Permendagri No. 13 Tahun 2024
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPrintReport(null)}
                  aria-label="Tutup Pratinjau"
                  className="min-w-[40px] min-h-[40px] px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl cursor-pointer flex items-center justify-center gap-1.5 shrink-0 font-bold text-xs"
                >
                  <X className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Tutup</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canManageReport(currentUser, selectedPrintReport) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedPrintReport;
                      setSelectedPrintReport(null);
                      handleOpenEdit(target);
                    }}
                    className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-amber-300 border border-amber-400/40 font-black text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Edit Laporan</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setIsExportingPDF(true);
                    const filename = `Laporan_Posyandu_6SPM_${selectedPrintReport.posyanduNama.replace(/[^a-zA-Z0-9]/g, '_')}_Lk_${selectedPrintReport.nomorLingkungan}_${selectedPrintReport.tanggal}.pdf`;
                    await downloadPdfDocument('lembar-cetak-posyandu-a4', filename);
                    setIsExportingPDF(false);
                  }}
                  disabled={isExportingPDF}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>{isExportingPDF ? 'Proses PDF...' : 'Unduh PDF A4'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const filename = `Laporan_Posyandu_6SPM_${selectedPrintReport.posyanduNama.replace(/[^a-zA-Z0-9]/g, '_')}_Lk_${selectedPrintReport.nomorLingkungan}`;
                    printOfficialDocument('lembar-cetak-posyandu-a4', filename);
                  }}
                  className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak / Print</span>
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-6 overflow-auto bg-slate-200 flex-1">
              <div
                id="lembar-cetak-posyandu-a4"
                className="bg-white text-slate-900 w-[180mm] min-w-[180mm] mx-auto p-6 font-serif text-[8.5pt] leading-tight shadow-md rounded border border-slate-300"
              >
                <KopSuratPkk />

                {/* Judul Laporan */}
                <div className="text-center my-3">
                  <h1 className="text-[11.5pt] font-black uppercase tracking-[0.03em] underline font-serif">
                    LAPORAN PELAYANAN POSYANDU 6 BIDANG SPM
                  </h1>
                  <div className="text-[8pt] font-sans text-slate-700 mt-0.5">
                    Sesuai Peraturan Menteri Dalam Negeri Nomor 13 Tahun 2024 tentang Posyandu
                  </div>
                  <div className="text-[8pt] font-sans mt-1 text-slate-900">
                    <span className="font-bold">Periode:</span> {getReportPeriode(selectedPrintReport).toUpperCase()}
                    &nbsp;&nbsp;|&nbsp;&nbsp;
                    <span className="font-bold">Hari/Tanggal:</span> {getNamaHariIndo(selectedPrintReport.tanggal).toUpperCase()}, {formatTanggalIndo(selectedPrintReport.tanggal).toUpperCase()}
                  </div>
                </div>

                {/* Identitas */}
                <div className="mb-3 text-[8pt] font-sans p-2.5 rounded border border-slate-400 bg-slate-50">
                  <table className="w-full text-left border-0">
                    <tbody>
                      <tr>
                        <td className="w-32 font-bold py-0.5">Nama Posyandu</td>
                        <td className="w-3">:</td>
                        <td className="font-bold uppercase text-rose-900">{selectedPrintReport.posyanduNama}</td>
                        <td className="w-28 font-bold py-0.5">No. Registrasi</td>
                        <td className="w-3">:</td>
                        <td className="font-mono">{selectedPrintReport.nomorRegistrasiPosyandu || '-'}</td>
                      </tr>
                      <tr>
                        <td className="font-bold py-0.5">Lokasi / Wilayah</td>
                        <td>:</td>
                        <td>{selectedPrintReport.posyanduLokasi || '-'} ({selectedPrintReport.lingkungan})</td>
                        <td className="font-bold py-0.5">Kelurahan</td>
                        <td>:</td>
                        <td>Mangga, Kec. Medan Tuntungan</td>
                      </tr>
                      <tr>
                        <td className="font-bold py-0.5">Petugas Pelapor</td>
                        <td>:</td>
                        <td className="font-semibold">{normalizePetugasNama(selectedPrintReport.namaPetugas)}</td>
                        <td className="font-bold py-0.5">Kader / Petugas</td>
                        <td>:</td>
                        <td>{selectedPrintReport.posyanduJumlahPetugasKader || '-'}</td>
                      </tr>
                      <tr>
                        <td className="font-bold py-0.5">Jabatan Pelapor</td>
                        <td>:</td>
                        <td>{getPetugasJabatan(selectedPrintReport)}</td>
                        <td className="font-bold py-0.5">Sumber Pendanaan</td>
                        <td>:</td>
                        <td>{selectedPrintReport.sumberPendanaan || 'APBD / Swadaya Masyarakat'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Tabel A: 6 Bidang SPM */}
                <div className="mb-3 font-sans">
                  <div className="text-[8pt] font-bold uppercase tracking-wider mb-1 text-slate-900">
                    A. REKAPITULASI PELAYANAN 6 BIDANG STANDAR PELAYANAN MINIMAL (SPM):
                  </div>
                  <table className="w-full text-left text-[7.5pt] border-[1.5px] border-black border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-900 font-bold">
                        <th className="w-7 text-center py-1 border border-black">NO</th>
                        <th className="w-36 py-1 px-1.5 border border-black">BIDANG SPM</th>
                        <th className="w-16 text-center py-1 border border-black">STATUS</th>
                        <th className="w-16 text-center py-1 border border-black">SASARAN</th>
                        <th className="py-1 px-1.5 border border-black">URAIAN KEGIATAN & CATATAN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SPM_DEFINITIONS.map((def, idx) => {
                        const row = printSpmData[def.key];
                        return (
                          <tr key={def.key}>
                            <td className="text-center font-bold border border-black py-1">{idx + 1}</td>
                            <td className="font-bold border border-black px-1.5 py-1">{def.shortLabel}</td>
                            <td className="text-center border border-black py-1 font-semibold">
                              {row.aktif ? 'Terlaksana' : '-'}
                            </td>
                            <td className="text-center font-bold border border-black py-1 tabular-nums">
                              {row.aktif ? row.jumlahSasaran : 0}
                            </td>
                            <td className="border border-black px-1.5 py-1">
                              {row.aktif ? (
                                <div className="space-y-0.5">
                                  {row.kegiatan.length > 0 && <div>{row.kegiatan.join('; ')}</div>}
                                  {row.catatan && (
                                    <div className="italic text-slate-700">{formatProperWriting(row.catatan)}</div>
                                  )}
                                  {row.kegiatan.length === 0 && !row.catatan && <span>-</span>}
                                </div>
                              ) : (
                                <span className="text-slate-400">Tidak ada kegiatan pada periode ini</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-100 font-black">
                        <td className="text-center border border-black py-1" colSpan={3}>
                          TOTAL SASARAN LINTAS 6 BIDANG SPM
                        </td>
                        <td className="text-center border border-black py-1 text-rose-900 text-[8.5pt] tabular-nums">
                          {getTotalSasaranLintasSpm(selectedPrintReport)}
                        </td>
                        <td className="border border-black px-1.5 py-1 text-[7pt] font-semibold">
                          Akumulasi seluruh bidang SPM aktif pada pelaporan ini
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Tabel B: Rincian Siklus Hidup Bidang Kesehatan & Rujukan */}
                <div className="mb-3 font-sans">
                  <div className="text-[8pt] font-bold uppercase tracking-wider mb-1 text-slate-900">
                    B. RINCIAN SASARAN SIKLUS HIDUP BIDANG KESEHATAN (ILP) & RUJUKAN:
                  </div>
                  <table className="w-full text-[7.5pt] border-[1.5px] border-black border-collapse text-center">
                    <thead>
                      <tr className="bg-slate-100 font-bold">
                        <th className="border border-black py-1 px-1">Bayi (0–2 Th)</th>
                        <th className="border border-black py-1 px-1">Balita (2–5 Th)</th>
                        <th className="border border-black py-1 px-1">Anak (6–12 Th)</th>
                        <th className="border border-black py-1 px-1">Remaja (13–18 Th)</th>
                        <th className="border border-black py-1 px-1">Dewasa / Bumil (19–59 Th)</th>
                        <th className="border border-black py-1 px-1">Lansia (60+ Th)</th>
                        <th className="border border-black py-1 px-1">Total ILP</th>
                        <th className="border border-black py-1 px-1">Rujukan Pustu/PKM</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-bold tabular-nums">
                        <td className="border border-black py-1">{selectedPrintReport.posyanduBayi02Tahun || 0}</td>
                        <td className="border border-black py-1">{selectedPrintReport.posyanduBalita25Tahun || 0}</td>
                        <td className="border border-black py-1">{selectedPrintReport.posyanduAnak612Tahun || 0}</td>
                        <td className="border border-black py-1">{selectedPrintReport.posyanduRemaja1318Tahun || 0}</td>
                        <td className="border border-black py-1">{selectedPrintReport.posyanduDewasaIbuHamil1959Tahun || 0}</td>
                        <td className="border border-black py-1">{selectedPrintReport.posyanduLansia60TahunKeatas || 0}</td>
                        <td className="border border-black py-1 text-rose-900">{getKesehatanTotal(selectedPrintReport)}</td>
                        <td className="border border-black py-1">{selectedPrintReport.jumlahRujukanKesehatan || 0}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Bagian C: Kendala, Tindak Lanjut & Catatan */}
                <div className="mb-3 font-sans">
                  <div className="text-[8pt] font-bold uppercase tracking-wider mb-1 text-slate-900">
                    C. PERMASALAHAN, TINDAK LANJUT & CATATAN PELAKSANAAN:
                  </div>
                  <div className="border border-black p-2 bg-slate-50 text-[7.5pt] space-y-1">
                    <div>
                      <strong>Permasalahan / Kendala:</strong>{' '}
                      {selectedPrintReport.permasalahan ? formatProperWriting(selectedPrintReport.permasalahan) : 'Tidak ada kendala berarti.'}
                    </div>
                    <div>
                      <strong>Rencana Tindak Lanjut / Solusi:</strong>{' '}
                      {selectedPrintReport.tindakLanjut ? formatProperWriting(selectedPrintReport.tindakLanjut) : 'Dilanjutkan sesuai jadwal pelayanan Posyandu berikutnya.'}
                    </div>
                    {selectedPrintReport.posyanduKeterangan && (
                      <div>
                        <strong>Catatan Umum:</strong> {formatProperWriting(selectedPrintReport.posyanduKeterangan)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bagian D: Dokumentasi Foto */}
                {selectedPrintReport.dokumentasiFoto && selectedPrintReport.dokumentasiFoto.length > 0 && (
                  <div className="mb-3 avoid-break">
                    <div className="text-[8pt] font-bold font-sans uppercase tracking-wider mb-1.5 text-slate-900">
                      D. DOKUMENTASI FOTO KEGIATAN TERLAMPIR ({selectedPrintReport.dokumentasiFoto.length} FOTO):
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {selectedPrintReport.dokumentasiFoto.map((foto, idx) => {
                        const printFotoUrl = resolvePosyanduFotoUrl(foto);
                        return (
                          <div key={foto.id || idx} className="rounded border border-slate-300 p-1.5 bg-white flex flex-col items-center">
                            <div className="w-full h-[125px] rounded overflow-hidden bg-slate-50 flex items-center justify-center border border-slate-200">
                              {printFotoUrl.length > 20 ? (
                                <img
                                  src={printFotoUrl}
                                  alt={foto.name || `Dokumentasi ${idx + 1}`}
                                  className="w-full h-full object-contain object-center"
                                  onError={(e) => {
                                    const target = e.currentTarget;
                                    target.style.display = 'none';
                                    const parent = target.parentElement;
                                    if (parent && !parent.querySelector('.posyandu-photo-fallback')) {
                                      const fb = document.createElement('div');
                                      fb.className = 'posyandu-photo-fallback flex flex-col items-center justify-center p-2 text-center text-slate-400 text-[7.5pt] h-full w-full';
                                      const titleEl = document.createElement('span');
                                      titleEl.className = 'font-bold text-slate-700';
                                      titleEl.textContent = foto.name || `Dokumentasi ${idx + 1}`;
                                      const subEl = document.createElement('span');
                                      subEl.className = 'text-[6.5pt] text-slate-400 italic mt-0.5';
                                      subEl.textContent = '(Dokumentasi Kegiatan)';
                                      fb.appendChild(titleEl);
                                      fb.appendChild(subEl);
                                      parent.appendChild(fb);
                                    }
                                  }}
                                />
                              ) : (
                                <div className="flex flex-col items-center justify-center p-2 text-center text-slate-400 text-[7.5pt]">
                                  <Camera className="w-5 h-5 text-slate-300 mb-1" />
                                  <span className="font-bold text-slate-700 truncate max-w-[140px]">
                                    {foto.name || `Dokumentasi ${idx + 1}`}
                                  </span>
                                </div>
                              )}
                            </div>
                            <div className="text-[7pt] font-bold text-slate-800 mt-1 truncate w-full text-center font-sans">
                              {foto.name ? `Foto ${idx + 1}: ${foto.name}` : `Foto ${idx + 1}: ${selectedPrintReport.posyanduNama}`}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Blok Pengesahan Berjenjang (Pasal 24 Permendagri No. 13 Tahun 2024) */}
                <div className="mt-5 pt-2 text-[8pt] font-sans avoid-break grid grid-cols-2 gap-6">
                  <div className="text-center flex flex-col items-center">
                    <div className="text-slate-700">Mengetahui,</div>
                    <div className="font-bold uppercase text-slate-900 mt-0.5">
                      LURAH MANGGA
                    </div>
                    <div className="text-[7pt] text-slate-600">
                      Ketua Tim Pembina Posyandu Kelurahan
                    </div>
                    <div className="h-12" />
                    <div className="font-bold underline uppercase text-slate-900">
                      ( ________________________ )
                    </div>
                    <div className="text-[7pt] text-slate-600 mt-0.5">
                      Alur Pasal 24: Diteruskan ke Kecamatan
                    </div>
                  </div>

                  <div className="text-center flex flex-col items-center">
                    <div>Medan, {formatTanggalIndo(selectedPrintReport.tanggal)}</div>
                    <div className="text-slate-700 mt-0.5">Yang Melaporkan,</div>
                    <div className="font-bold uppercase text-slate-900 mt-0.5">
                      {getPetugasJabatan(selectedPrintReport).toUpperCase()}
                    </div>
                    <div className="h-12" />
                    <div className="font-bold underline uppercase text-slate-900">
                      ( {normalizePetugasNama(selectedPrintReport.namaPetugas)} )
                    </div>
                    <div className="text-[7pt] text-slate-600 mt-0.5">
                      Pengurus Posyandu / TP-PKK Lingkungan
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-1.5 border-t border-slate-300 flex items-center justify-between text-[6.5pt] text-slate-500 italic font-sans">
                  <span>SI-MANGGA · Kelurahan Mangga, Kec. Medan Tuntungan</span>
                  <span>Format Laporan Posyandu Permendagri No. 13 Tahun 2024 · Dicetak: {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                </div>
              </div>
            </div>

            <div className="bg-slate-100 border-t border-slate-200 px-4 py-3 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                Tekan ESC atau klik di luar lembar untuk menutup
              </span>
              <button
                type="button"
                onClick={() => setSelectedPrintReport(null)}
                className="w-full sm:w-auto px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LIGHTBOX PREVIEW FOTO */}
      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-[140] bg-black/90 flex items-center justify-center p-4 cursor-pointer"
        >
          <button
            type="button"
            onClick={() => setPreviewPhotoUrl(null)}
            aria-label="Tutup Foto"
            className="fixed top-4 right-4 z-10 min-w-[44px] min-h-[44px] px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-full shadow-xl border border-white/30 cursor-pointer flex items-center justify-center gap-1.5 font-bold text-xs"
          >
            <X className="w-5 h-5" />
            <span>Tutup</span>
          </button>
          <div onClick={(e) => e.stopPropagation()} className="relative max-w-4xl max-h-[85vh] w-full flex flex-col items-center justify-center cursor-default">
            <img
              src={previewPhotoUrl}
              alt="Foto Dokumentasi"
              className="max-w-full max-h-[82vh] object-contain rounded-2xl shadow-2xl border border-white/20"
            />
          </div>
        </div>
      )}

      {/* MODAL INPUT / EDIT LAPORAN POSYANDU (PERMENDAGRI 13/2024) */}
      {isModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
          className="fixed inset-0 z-[120] bg-slate-950/75 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden my-3 sm:my-6 flex flex-col max-h-[92vh]">
            <div className="bg-gradient-to-r from-rose-900 to-rose-800 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="font-black text-base truncate">
                  {isEditing ? 'Edit Laporan Posyandu (6 Bidang SPM)' : 'Formulir Laporan Posyandu (Permendagri 13/2024)'}
                </h3>
                <p className="text-xs text-rose-200 truncate">
                  Standar 6 Bidang SPM & alur pelaporan berjenjang Pasal 24
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup Formulir"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-white bg-white/15 hover:bg-rose-600 rounded-xl shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
              {/* Bagian 1: Identitas Posyandu */}
              <div className="space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                  1. Identitas & Periode Pelaporan
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Lingkungan</label>
                    <select
                      value={formLingkunganNomor}
                      onChange={(e) => setFormLingkunganNomor(parseInt(e.target.value, 10))}
                      disabled={currentUser.role === 'ketua_pkk_lingkungan'}
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white disabled:bg-slate-100"
                    >
                      {KETUA_PKK_LINGKUNGAN_ACCOUNTS.map((acc) => (
                        <option key={acc.id} value={acc.nomorLingkungan}>
                          {acc.lingkungan} — {acc.nama}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Pelayanan</label>
                    <input
                      type="date"
                      value={formTanggal}
                      onChange={(e) => setFormTanggal(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Periode Laporan (Pasal 24)</label>
                    <select
                      value={formPeriode}
                      onChange={(e) => setFormPeriode(e.target.value as PosyanduPeriodeLaporan)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                    >
                      {PERIODE_OPTIONS.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Posyandu *</label>
                    <input
                      type="text"
                      required
                      value={formPosyanduNama}
                      onChange={(e) => setFormPosyanduNama(e.target.value)}
                      placeholder="Contoh: Posyandu Melati"
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">No. Registrasi Posyandu (opsional)</label>
                    <input
                      type="text"
                      value={formNoRegistrasi}
                      onChange={(e) => setFormNoRegistrasi(e.target.value)}
                      placeholder="Contoh: 12.71.07.1003.001"
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-mono bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Lokasi / Tempat</label>
                    <input
                      type="text"
                      value={formPosyanduLokasi}
                      onChange={(e) => setFormPosyanduLokasi(e.target.value)}
                      placeholder="Balai Warga Lk..."
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Petugas Pelapor</label>
                    <input
                      type="text"
                      value={formNamaPetugas}
                      onChange={(e) => setFormNamaPetugas(e.target.value)}
                      disabled={currentUser.role !== 'super_admin' && !isEditing}
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Kader / Petugas Aktif</label>
                    <input
                      type="text"
                      value={formJumlahKader}
                      onChange={(e) => setFormJumlahKader(e.target.value)}
                      placeholder="5 Kader + Bidan"
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Bagian 2: 6 Bidang SPM (Permendagri No. 13 Tahun 2024) */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                      2. Capaian 6 Bidang SPM (Permendagri No. 13 Tahun 2024)
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Aktifkan bidang yang dilaksanakan pada periode ini. Bidang Kesehatan memakai rincian siklus hidup (ILP).
                    </p>
                  </div>
                  <div className="text-xs font-black text-rose-800 bg-rose-50 border border-rose-200 px-3 py-1 rounded-lg tabular-nums">
                    Total Lintas SPM: {totalSasaranForm6Spm} jiwa
                  </div>
                </div>

                <div className="space-y-2">
                  {SPM_DEFINITIONS.map((def) => {
                    const data = formSpm[def.key];
                    const isOpen = expandedSpm[def.key];
                    const displaySasaran =
                      def.key === 'kesehatan' ? totalKesehatanSiklusHidup : data.jumlahSasaran;

                    return (
                      <div
                        key={def.key}
                        className={`rounded-xl border transition-colors ${
                          data.aktif ? `${def.accentBorder} ${def.accentBg}/40` : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={data.aktif}
                              onChange={() => handleToggleSpmAktif(def.key)}
                              className="w-4 h-4 rounded border-slate-300 text-rose-700 focus:ring-rose-500 cursor-pointer"
                            />
                            <span className={`text-xs font-black truncate ${data.aktif ? def.accentText : 'text-slate-700'}`}>
                              {def.label}
                            </span>
                          </label>

                          <div className="flex items-center gap-2 shrink-0">
                            {data.aktif && (
                              <span className="text-[11px] font-bold text-slate-700 tabular-nums">
                                {displaySasaran} sasaran
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSpm((prev) => ({ ...prev, [def.key]: !prev[def.key] }))
                              }
                              className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                              aria-label={`Buka/tutup ${def.shortLabel}`}
                            >
                              {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/80 space-y-3 bg-white rounded-b-xl">
                            <p className="text-[11px] text-slate-500">{def.description}</p>

                            {def.key === 'kesehatan' ? (
                              <div className="space-y-3">
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Bayi 0–2 Th</label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={formBayi02}
                                      onChange={(e) => setFormBayi02(e.target.value.replace(/^0+(?=\d)/, ''))}
                                      className="w-full p-2 rounded-lg border border-slate-300 text-xs font-bold text-center tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Balita 2–5 Th</label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={formBalita25}
                                      onChange={(e) => setFormBalita25(e.target.value.replace(/^0+(?=\d)/, ''))}
                                      className="w-full p-2 rounded-lg border border-slate-300 text-xs font-bold text-center tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Anak 6–12 Th</label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={formAnak612}
                                      onChange={(e) => setFormAnak612(e.target.value.replace(/^0+(?=\d)/, ''))}
                                      className="w-full p-2 rounded-lg border border-slate-300 text-xs font-bold text-center tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Remaja 13–18 Th</label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={formRemaja1318}
                                      onChange={(e) => setFormRemaja1318(e.target.value.replace(/^0+(?=\d)/, ''))}
                                      className="w-full p-2 rounded-lg border border-slate-300 text-xs font-bold text-center tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Dewasa / Bumil 19–59 Th</label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={formDewasaBumil1959}
                                      onChange={(e) => setFormDewasaBumil1959(e.target.value.replace(/^0+(?=\d)/, ''))}
                                      className="w-full p-2 rounded-lg border border-slate-300 text-xs font-bold text-center tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">Lansia 60+ Th</label>
                                    <input
                                      type="number"
                                      min="0"
                                      value={formLansia60}
                                      onChange={(e) => setFormLansia60(e.target.value.replace(/^0+(?=\d)/, ''))}
                                      className="w-full p-2 rounded-lg border border-slate-300 text-xs font-bold text-center tabular-nums"
                                    />
                                  </div>
                                </div>

                                <div className="max-w-xs">
                                  <label className="block text-[10px] font-bold text-rose-800 mb-1">
                                    Jumlah Rujukan ke Pustu / Puskesmas
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    value={formJumlahRujukan}
                                    onChange={(e) => setFormJumlahRujukan(e.target.value.replace(/^0+(?=\d)/, ''))}
                                    placeholder="0"
                                    className="w-full p-2 rounded-lg border border-rose-200 bg-rose-50/40 text-xs font-bold tabular-nums"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="max-w-xs">
                                <label className="block text-[10px] font-bold text-slate-700 mb-1">
                                  Jumlah Sasaran / Penerima Layanan
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  value={data.jumlahSasaran === 0 ? '' : String(data.jumlahSasaran)}
                                  onChange={(e) => handleSpmSasaranChange(def.key, e.target.value)}
                                  placeholder="0"
                                  className="w-full p-2 rounded-lg border border-slate-300 text-xs font-bold tabular-nums"
                                />
                              </div>
                            )}

                            {/* Checklist Kegiatan */}
                            <div className="space-y-1.5">
                              <span className="text-[10px] font-bold text-slate-500 uppercase">
                                Kegiatan / Layanan Dilaksanakan:
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {def.kegiatanOptions.map((opt) => {
                                  const checked = (data.kegiatan || []).includes(opt);
                                  return (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() => handleToggleSpmKegiatan(def.key, opt)}
                                      className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        checked
                                          ? 'border-rose-300 bg-rose-50 text-rose-900 font-semibold'
                                          : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      <Check className={`w-3.5 h-3.5 shrink-0 ${checked ? 'opacity-100 text-rose-700' : 'opacity-20'}`} />
                                      <span className="leading-snug">{opt}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-slate-700 mb-1">
                                Catatan singkat bidang {def.shortLabel}
                              </label>
                              <input
                                type="text"
                                value={data.catatan || ''}
                                onChange={(e) => handleSpmCatatanChange(def.key, e.target.value)}
                                placeholder={`Ringkasan hasil / sasaran bidang ${def.shortLabel}...`}
                                className="w-full p-2 rounded-lg border border-slate-300 text-xs"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bagian 3: Administrasi, Pendanaan, Kendala & Tindak Lanjut */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                  3. Pendanaan, Kendala & Tindak Lanjut
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Sumber Pendanaan</label>
                  <select
                    value={formSumberPendanaan}
                    onChange={(e) => setFormSumberPendanaan(e.target.value)}
                    className="w-full sm:max-w-sm p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                  >
                    {SUMBER_PENDANAAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Permasalahan / Kendala
                    </label>
                    <textarea
                      rows={2}
                      value={formPermasalahan}
                      onChange={(e) => setFormPermasalahan(e.target.value)}
                      placeholder="Kendala sarana, partisipasi warga, koordinasi lintas sektor..."
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Rencana Tindak Lanjut / Solusi
                    </label>
                    <textarea
                      rows={2}
                      value={formTindakLanjut}
                      onChange={(e) => setFormTindakLanjut(e.target.value)}
                      placeholder="Langkah koordinasi Pustu, kelurahan, atau jadwal lanjutan..."
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Catatan Umum Pelaksanaan (opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={formKeterangan}
                    onChange={(e) => setFormKeterangan(e.target.value)}
                    placeholder="Ringkasan kegiatan atau catatan tambahan..."
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                  />
                </div>
              </div>

              {/* Bagian 4: Dokumentasi Foto */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      4. Foto Dokumentasi Kegiatan
                    </label>
                    <span className="text-[10px] text-slate-500">
                      Maksimal 4 foto lapangan (otomatis dikompres ringan)
                    </span>
                  </div>
                  <label
                    className={`px-3 py-1.5 ${
                      isProcessingPhotos || fotoList.length >= 4
                        ? 'bg-slate-400 cursor-not-allowed'
                        : 'bg-rose-700 hover:bg-rose-800 cursor-pointer'
                    } text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5`}
                  >
                    {isProcessingPhotos ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Memproses...</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5" />
                        <span>Unggah Foto ({fotoList.length}/4)</span>
                        <input
                          type="file"
                          multiple
                          accept="image/*"
                          disabled={isProcessingPhotos || fotoList.length >= 4}
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </>
                    )}
                  </label>
                </div>

                {fotoList.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    {fotoList.map((foto, idx) => {
                      const editFotoUrl = resolvePosyanduFotoUrl(foto);
                      return (
                        <div
                          key={foto.id || idx}
                          className="relative group rounded-xl overflow-hidden border border-slate-200 aspect-square bg-slate-50 flex items-center justify-center"
                        >
                          {editFotoUrl.length > 20 ? (
                            <img
                              src={editFotoUrl}
                              alt={foto.name || `Foto ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="p-2 text-center flex flex-col items-center justify-center text-amber-700 bg-amber-50 w-full h-full">
                              <AlertCircle className="w-5 h-5 mb-1" />
                              <span className="text-[10px] font-bold">Foto kosong</span>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => setFotoList((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute top-1.5 right-1.5 p-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
                            title="Hapus foto ini"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                          <div className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-[10px] text-white px-1.5 py-0.5 truncate text-center">
                            {foto.name || `Foto ${idx + 1}`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-rose-700 text-white font-black text-xs hover:bg-rose-600 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'Menyimpan...'
                    : isEditing
                      ? 'Perbarui Laporan 6 SPM'
                      : 'Simpan Laporan 6 SPM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
