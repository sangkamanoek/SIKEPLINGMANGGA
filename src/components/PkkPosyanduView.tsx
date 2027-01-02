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
  FileText,
  Loader2,
  RefreshCw,
  Calendar,
  BarChart3,
  Layers,
  AlertCircle,
  Eye,
  Send,
  CheckCircle2,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from '../lib/firebase';
import {
  UserAccount,
  PosyanduReport,
  FotoDokumentasi,
  PosyanduSpmPelayanan,
  PosyanduPeriodeLaporan,
  PosyanduKeluhanBidang,
  PosyanduKeluhanSpmItem,
  KategoriAduanWarga,
  isPosyanduIlpRole,
} from '../types';
import {
  subscribePosyanduReports,
  fetchPosyanduReports,
  fetchSinglePosyanduReport,
  savePosyanduReport,
  deletePosyanduReport,
  hasMissingPosyanduPhotoUrls,
  getPosyanduReportYear,
  isPosyanduFormat2027,
  compressPosyanduPhotoToWebp,
  getPosyanduPhotosNormalized,
} from '../lib/pkkPosyanduService';
import {
  KETUA_PKK_LINGKUNGAN_ACCOUNTS,
  POSYANDU_ILP_UNITS,
  ROMAN_NUMERALS,
  ensurePosyanduIlpAccountsSeeded,
  resolveDefaultPosyanduPelaporName,
} from '../data/keplingList';
import { printOfficialDocument, downloadPdfDocument } from '../utils/printHelper';
import { kirimNotifTelegram } from '../utils/notifTelegram';
import { getDirectImageUrl } from '../lib/formatter';
import {
  ILP_AGE_GROUPS,
  BULAN_INDO,
  KELUHAN_SPM_BIDANG_OPTIONS,
  KELUHAN_SPM_BIDANG_TO_KEY,
  createEmptyPosyanduSpm,
  getKesehatanAgeTotal,
  normalizePosyanduSpm,
  normalizeKeluhanSpm,
  buildCatatanKendalaFromKeluhanSpm,
  resolveCatatanKendala2027,
  getTotalLintasSpm,
  resolvePosyanduUnitName,
  formatTanggalIndoLong,
  normalizePetugasDisplayName,
  resolvePosyanduPelaporDisplayName,
  PosyanduSinglePrintDocument,
  PosyanduRecapPrintDocument,
} from './PosyanduPrintTemplates';

type RecapTabMode = 'harian' | 'bulanan' | 'tahunan';

const LEGACY_LAYANAN_OPTIONS = [
  'Penimbangan & Pengukuran Gizi',
  'Imunisasi Dasar & Lanjutan',
  'Pemberian Vitamin A & PMT',
  'Pemeriksaan Ibu Hamil (ANC)',
  'Skrining PTM & Lansia',
  'Penyuluhan Kesehatan & PHBS',
];

const getTodayWibDate = (): string => {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2027';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

const getCurrentWibYear = (): number => {
  const parsed = Number(getTodayWibDate().slice(0, 4));
  return Number.isFinite(parsed) && parsed >= 2026 ? parsed : 2027;
};

const getCurrentWibMonth = (): number => {
  const parsed = Number(getTodayWibDate().slice(5, 7));
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 12 ? parsed : 1;
};

const resolveFotoThumbUrl = (foto: any): string => {
  if (!foto) return '';
  if (typeof foto === 'string') return getDirectImageUrl(foto);
  const raw = foto.url || foto.src || foto.dataUrl || foto.base64 || '';
  return raw ? getDirectImageUrl(String(raw)) : '';
};

const belongsToPosyanduIlpUser = (report: PosyanduReport, user: UserAccount): boolean => {
  const userUnitName = (user.namaPosyandu || '').trim().toLowerCase();
  const reportUnitName = resolvePosyanduUnitName(report).trim().toLowerCase();
  if (user.nomorPosyandu && report.nomorPosyandu === user.nomorPosyandu) return true;
  if (user.id && (report.unitPosyanduId === user.id || report.pkkLingkunganId === user.id)) {
    return true;
  }
  if (userUnitName && reportUnitName === userUnitName) return true;
  return false;
};

const canModifyReport = (user: UserAccount, report?: PosyanduReport): boolean => {
  if (user.role === 'super_admin' || user.role === 'sekretaris') return true;
  if (
    user.role === 'ketua_pkk_kelurahan' ||
    user.role === 'sekretaris_pkk' ||
    user.role === 'ketua_pokja'
  ) {
    return true;
  }
  if (isPosyanduIlpRole(user.role)) {
    if (!report) return true;
    return belongsToPosyanduIlpUser(report, user);
  }
  if (user.role === 'ketua_pkk_lingkungan') {
    if (!report) return true;
    return (
      report.pkkLingkunganId === user.id ||
      (user.nomorLingkungan !== undefined && report.nomorLingkungan === user.nomorLingkungan)
    );
  }
  return false;
};

interface PkkPosyanduViewProps {
  currentUser: UserAccount;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const mapBidangSpmToAduanKategori = (
  bidang?: PosyanduKeluhanBidang | string
): KategoriAduanWarga => {
  const normalized = String(bidang || '').trim().toLowerCase();
  if (normalized === 'pekerjaan umum') return 'Drainase / Banjir';
  if (normalized === 'trantibum & linmas' || normalized.includes('trantib')) {
    return 'Keamanan / Kamtibmas';
  }
  return 'Sosial / Lainnya';
};

const extractLingkunganFromAlamat = (
  alamat?: string
): { nomorLingkungan: number; lingkungan: string } => {
  const text = String(alamat || '').trim();
  if (!text) return { nomorLingkungan: 0, lingkungan: '' };

  // Cek format angka Arab: "Lingkungan 12", "Lingk. 5", "Lk. 03", "Lk 9"
  const arabicMatch = text.match(/(?:lingkungan|lingk\.?|lk\.?)\s*[-:]?\s*(\d{1,2})\b/i);
  if (arabicMatch) {
    const num = parseInt(arabicMatch[1], 10);
    if (Number.isFinite(num) && num >= 1 && num <= 24) {
      return {
        nomorLingkungan: num,
        lingkungan: `Lingkungan ${ROMAN_NUMERALS[num - 1] || num}`,
      };
    }
  }

  // Cek format angka Romawi: "Lingkungan XII", "Lk. IV", "Lingk VIII"
  const romanMatch = text.match(/(?:lingkungan|lingk\.?|lk\.?)\s*[-:]?\s*([ivx]{1,5})\b/i);
  if (romanMatch) {
    const romanUpper = romanMatch[1].toUpperCase();
    const romanIdx = ROMAN_NUMERALS.indexOf(romanUpper);
    if (romanIdx >= 0) {
      return {
        nomorLingkungan: romanIdx + 1,
        lingkungan: `Lingkungan ${ROMAN_NUMERALS[romanIdx]}`,
      };
    }
  }

  return { nomorLingkungan: 0, lingkungan: '' };
};

const buildSpmAduanDocId = (laporanId: string, index: number): string => {
  const safeReportId = String(laporanId || 'pos')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 82);
  const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
  return `SPM-${safeReportId}-${safeIndex}`.slice(0, 100);
};

export const PkkPosyanduView: React.FC<PkkPosyanduViewProps> = ({
  currentUser,
  onShowToast,
}) => {
  const isSuperAdmin = currentUser.role === 'super_admin';
  const isPosyanduIlp = isPosyanduIlpRole(currentUser.role);
  const isAdminViewer =
    currentUser.role === 'super_admin' ||
    currentUser.role === 'sekretaris' ||
    currentUser.role === 'ketua_pkk_kelurahan' ||
    currentUser.role === 'sekretaris_pkk';

  const defaultYear = isPosyanduIlp ? Math.max(2027, getCurrentWibYear()) : getCurrentWibYear();

  const [reports, setReports] = useState<PosyanduReport[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Filter & Navigation State
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [activeMode, setActiveMode] = useState<RecapTabMode>('harian');
  const [selectedMonth, setSelectedMonth] = useState<number>(getCurrentWibMonth());
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterUnit, setFilterUnit] = useState<string>(
    isPosyanduIlp
      ? currentUser.namaPosyandu || ''
      : currentUser.role === 'ketua_pkk_lingkungan' && currentUser.nomorLingkungan
      ? String(currentUser.nomorLingkungan)
      : 'ALL'
  );
  const [filterBidangSpm, setFilterBidangSpm] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(12);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modal Input / Edit State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string>('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Form Fields
  const [formTanggal, setFormTanggal] = useState<string>(getTodayWibDate());
  const [formPeriode, setFormPeriode] = useState<PosyanduPeriodeLaporan>('Harian');
  const [formUnitNomor2027, setFormUnitNomor2027] = useState<number>(
    currentUser.nomorPosyandu || 1
  );
  const [formLegacyLingkungan, setFormLegacyLingkungan] = useState<number>(
    currentUser.nomorLingkungan || 1
  );
  const [formLegacyPosyanduNama, setFormLegacyPosyanduNama] = useState<string>('');
  const [formLokasi, setFormLokasi] = useState<string>('');
  const [formNamaPetugas, setFormNamaPetugas] = useState<string>(
    resolveDefaultPosyanduPelaporName(currentUser)
  );
  const [pelaporManuallyEdited, setPelaporManuallyEdited] = useState<boolean>(false);
  const [formJumlahKader, setFormJumlahKader] = useState<string>('');
  const [formBayi02, setFormBayi02] = useState<string>('0');
  const [formBalita25, setFormBalita25] = useState<string>('0');
  const [formAnak612, setFormAnak612] = useState<string>('0');
  const [formRemaja1318, setFormRemaja1318] = useState<string>('0');
  const [formDewasa1959, setFormDewasa1959] = useState<string>('0');
  const [formLansia60, setFormLansia60] = useState<string>('0');
  const [formJumlahRujukan, setFormJumlahRujukan] = useState<string>('0');
  const [formSpm, setFormSpm] = useState<PosyanduSpmPelayanan>(createEmptyPosyanduSpm());
  const [formKeluhanSpm, setFormKeluhanSpm] = useState<PosyanduKeluhanSpmItem[]>([]);
  const [formLegacyLayanan, setFormLegacyLayanan] = useState<string[]>([]);
  const [formKeterangan, setFormKeterangan] = useState<string>('');
  const [formFotos, setFormFotos] = useState<Array<FotoDokumentasi & { sizeKb?: number }>>([]);

  // Detail Print & Recap Print Modals + Lightbox
  const [selectedPrintReport, setSelectedPrintReport] = useState<PosyanduReport | null>(null);
  const [isLoadingPrintReport, setIsLoadingPrintReport] = useState<boolean>(false);
  const [isRecapPrintOpen, setIsRecapPrintOpen] = useState<boolean>(false);
  const [recapPrintMode, setRecapPrintMode] = useState<'bulanan' | 'tahunan'>('bulanan');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [forwardingKeluhanKey, setForwardingKeluhanKey] = useState<string | null>(null);

  // Silent non-overwriting seeder for 10 Posyandu ILP accounts (super_admin / sekretaris)
  useEffect(() => {
    if (currentUser.role === 'super_admin' || currentUser.role === 'sekretaris') {
      ensurePosyanduIlpAccountsSeeded(false).catch(() => {});
    }
  }, [currentUser.role]);

  // Load reports via getDocs (NO onSnapshot)
  useEffect(() => {
    setIsLoading(true);
    const unsub = subscribePosyanduReports((items) => {
      setReports(items);
      setIsLoading(false);
    });
    return () => unsub();
  }, []);

  // Reset unit & SPM filters when switching between <= 2026 and >= 2027 (for admin/non-locked users)
  useEffect(() => {
    if (!isPosyanduIlp && currentUser.role !== 'ketua_pkk_lingkungan') {
      setFilterUnit('ALL');
    }
    setFilterBidangSpm('ALL');
    setFilterDate('');
    setVisibleLimit(12);
  }, [selectedYear, isPosyanduIlp, currentUser.role]);

  // ESC closes open preview modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewPhotoUrl) setPreviewPhotoUrl(null);
        else if (selectedPrintReport) setSelectedPrintReport(null);
        else if (isRecapPrintOpen) setIsRecapPrintOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewPhotoUrl, selectedPrintReport, isRecapPrintOpen]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const fresh = await fetchPosyanduReports();
      setReports(fresh);
      onShowToast?.('Data laporan Posyandu diperbarui.', 'info');
    } catch {
      onShowToast?.('Gagal menyegarkan data Posyandu.', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Scope reports strictly for posyandu_ilp & ketua_pkk_lingkungan
  const scopedReports = useMemo(() => {
    if (isPosyanduIlp) {
      return reports.filter((r) => belongsToPosyanduIlpUser(r, currentUser));
    }
    if (currentUser.role === 'ketua_pkk_lingkungan' && currentUser.nomorLingkungan) {
      return reports.filter(
        (r) =>
          r.nomorLingkungan === currentUser.nomorLingkungan ||
          r.pkkLingkunganId === currentUser.id
      );
    }
    return reports;
  }, [reports, isPosyanduIlp, currentUser]);

  // Available years dropdown: always include 2027 & 2026 (unless posyandu_ilp -> >= 2027 only)
  const availableYears = useMemo(() => {
    const yearSet = new Set<number>();
    yearSet.add(2027);
    if (!isPosyanduIlp) {
      yearSet.add(2026);
    }
    scopedReports.forEach((r) => {
      const y = getPosyanduReportYear(r);
      if (isPosyanduIlp && y < 2027) return;
      yearSet.add(y);
    });
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [scopedReports, isPosyanduIlp]);

  const isViewing2027 = selectedYear >= 2027;

  // Reports filtered by selectedYear + unit filter
  const yearUnitReports = useMemo(() => {
    return scopedReports.filter((r) => {
      const y = getPosyanduReportYear(r);
      if (y !== selectedYear) return false;

      if (!isPosyanduIlp && filterUnit !== 'ALL') {
        if (isViewing2027) {
          const unitObj = POSYANDU_ILP_UNITS.find((u) => u.namaPosyandu === filterUnit);
          const rName = resolvePosyanduUnitName(r).toLowerCase();
          if (unitObj) {
            const match =
              r.nomorPosyandu === unitObj.nomor ||
              r.unitPosyanduId === unitObj.id ||
              rName === unitObj.namaPosyandu.toLowerCase();
            if (!match) return false;
          } else if (rName !== filterUnit.toLowerCase()) {
            return false;
          }
        } else {
          if (String(r.nomorLingkungan || '') !== filterUnit) return false;
        }
      }

      return true;
    });
  }, [scopedReports, selectedYear, isPosyanduIlp, filterUnit, isViewing2027]);

  // Harian filtered list (adds date filter + Bidang SPM filter + search query)
  const harianReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return yearUnitReports.filter((r) => {
      if (filterDate && r.tanggal !== filterDate) return false;
      if (isViewing2027 && filterBidangSpm !== 'ALL') {
        const keluhan = normalizeKeluhanSpm(r);
        if (!keluhan.some((k) => k.bidang === filterBidangSpm)) return false;
      }
      if (q) {
        const keluhanText = normalizeKeluhanSpm(r)
          .map((k) => `${k.bidang} ${k.namaWarga} ${k.alamatLingkungan} ${k.permasalahan}`)
          .join(' ');
        const hay = [
          resolvePosyanduUnitName(r),
          r.posyanduLokasi || '',
          r.namaPelapor || '',
          r.namaPetugas || '',
          r.lingkungan || '',
          r.posyanduKeterangan || '',
          r.catatanKendala || '',
          keluhanText,
          r.tanggal || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [yearUnitReports, filterDate, isViewing2027, filterBidangSpm, searchQuery]);

  // Bulanan filtered list (selectedYear + selectedMonth)
  const selectedMonthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  const bulananReports = useMemo(() => {
    return yearUnitReports.filter((r) => {
      const b = r.bulan || (r.tanggal ? r.tanggal.slice(0, 7) : '');
      return b === selectedMonthPrefix;
    });
  }, [yearUnitReports, selectedMonthPrefix]);

  // Active dataset for KPI strip depending on active tab
  const activeDataset = useMemo(() => {
    if (activeMode === 'harian') return harianReports;
    if (activeMode === 'bulanan') return bulananReports;
    return yearUnitReports;
  }, [activeMode, harianReports, bulananReports, yearUnitReports]);

  const kpiStats = useMemo(() => {
    const totalLaporan = activeDataset.length;
    const totalUsia = activeDataset.reduce((s, r) => s + getKesehatanAgeTotal(r), 0);
    const totalLintasSpm = activeDataset.reduce((s, r) => s + getTotalLintasSpm(r), 0);
    const totalKeluhanSpm = activeDataset.reduce((s, r) => {
      const list = normalizeKeluhanSpm(r);
      return (
        s +
        (filterBidangSpm !== 'ALL'
          ? list.filter((k) => k.bidang === filterBidangSpm).length
          : list.length)
      );
    }, 0);
    const activeUnitSet = new Set(
      activeDataset.map((r) => resolvePosyanduUnitName(r).toLowerCase())
    );
    return {
      totalLaporan,
      totalUsia,
      totalLintasSpm,
      totalKeluhanSpm,
      unitCount: activeUnitSet.size,
    };
  }, [activeDataset, filterBidangSpm]);

  // Aggregation helper for Bulanan / Tahunan tables
  const buildUnitAggregation2027 = (dataset: PosyanduReport[]) => {
    const unitsToShow = isPosyanduIlp
      ? POSYANDU_ILP_UNITS.filter(
          (u) =>
            u.nomor === currentUser.nomorPosyandu ||
            u.namaPosyandu.toLowerCase() === (currentUser.namaPosyandu || '').toLowerCase()
        )
      : POSYANDU_ILP_UNITS;

    return unitsToShow.map((unit) => {
      const rows = dataset.filter((r) => {
        const n = resolvePosyanduUnitName(r).toLowerCase();
        return (
          r.nomorPosyandu === unit.nomor ||
          r.unitPosyanduId === unit.id ||
          n === unit.namaPosyandu.toLowerCase()
        );
      });
      const u02 = rows.reduce((s, r) => s + (Number(r.posyanduBayi02Tahun) || 0), 0);
      const u25 = rows.reduce((s, r) => s + (Number(r.posyanduBalita25Tahun) || 0), 0);
      const u612 = rows.reduce((s, r) => s + (Number(r.posyanduAnak612Tahun) || 0), 0);
      const u1318 = rows.reduce((s, r) => s + (Number(r.posyanduRemaja1318Tahun) || 0), 0);
      const u1959 = rows.reduce((s, r) => s + (Number(r.posyanduDewasaIbuHamil1959Tahun) || 0), 0);
      const u60 = rows.reduce((s, r) => s + (Number(r.posyanduLansia60TahunKeatas) || 0), 0);
      const totalUsia = u02 + u25 + u612 + u1318 + u1959 + u60;
      const totalKeluhan = rows.reduce((s, r) => {
        const list = normalizeKeluhanSpm(r);
        return (
          s +
          (filterBidangSpm !== 'ALL'
            ? list.filter((k) => k.bidang === filterBidangSpm).length
            : list.length)
        );
      }, 0);
      return {
        unit,
        count: rows.length,
        u02,
        u25,
        u612,
        u1318,
        u1959,
        u60,
        totalUsia,
        totalKeluhan,
      };
    });
  };

  const buildKeluhanAggregation2027 = (dataset: PosyanduReport[]) => {
    const allEntries = dataset.flatMap((r) => {
      const unitName = resolvePosyanduUnitName(r);
      return normalizeKeluhanSpm(r).map((k, keluhanIndex) => ({
        ...k,
        tanggal: r.tanggal || '',
        unitName,
        reportId: r.id,
        report: r,
        keluhanIndex,
      }));
    });
    const perBidang = KELUHAN_SPM_BIDANG_OPTIONS.map((bidang, idx) => {
      const matched = allEntries.filter((k) => k.bidang === bidang);
      const unitSet = new Set(matched.map((k) => k.unitName));
      return {
        number: idx + 1,
        bidang,
        totalKeluhan: matched.length,
        unitCount: unitSet.size,
      };
    });
    const filteredEntries =
      filterBidangSpm !== 'ALL'
        ? allEntries.filter((k) => k.bidang === filterBidangSpm)
        : allEntries;
    return {
      allEntries,
      filteredEntries,
      perBidang,
      totalAll: allEntries.length,
    };
  };

  const buildLegacyAggregation = (dataset: PosyanduReport[]) => {
    const map = new Map<
      string,
      {
        nama: string;
        lk: string;
        count: number;
        u02: number;
        u25: number;
        u612: number;
        u1318: number;
        u1959: number;
        u60: number;
        total: number;
      }
    >();
    dataset.forEach((r) => {
      const nama = resolvePosyanduUnitName(r);
      const lk = r.nomorLingkungan ? `Lk ${r.nomorLingkungan}` : r.lingkungan || '-';
      const key = `${nama.toLowerCase()}__${lk.toLowerCase()}`;
      const prev = map.get(key) || {
        nama,
        lk,
        count: 0,
        u02: 0,
        u25: 0,
        u612: 0,
        u1318: 0,
        u1959: 0,
        u60: 0,
        total: 0,
      };
      prev.count += 1;
      prev.u02 += Number(r.posyanduBayi02Tahun) || 0;
      prev.u25 += Number(r.posyanduBalita25Tahun) || 0;
      prev.u612 += Number(r.posyanduAnak612Tahun) || 0;
      prev.u1318 += Number(r.posyanduRemaja1318Tahun) || 0;
      prev.u1959 += Number(r.posyanduDewasaIbuHamil1959Tahun) || 0;
      prev.u60 += Number(r.posyanduLansia60TahunKeatas) || 0;
      prev.total += getKesehatanAgeTotal(r);
      map.set(key, prev);
    });
    return Array.from(map.values()).sort((a, b) => a.nama.localeCompare(b.nama));
  };

  // Monthly breakdown for Tahunan mode
  const monthlyBreakdown = useMemo(() => {
    return BULAN_INDO.map((namaBulan, idx) => {
      const prefix = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      const rows = yearUnitReports.filter((r) => {
        const b = r.bulan || (r.tanggal ? r.tanggal.slice(0, 7) : '');
        return b === prefix;
      });
      const totalUsia = rows.reduce((s, r) => s + getKesehatanAgeTotal(r), 0);
      const totalSpm = rows.reduce((s, r) => s + getTotalLintasSpm(r), 0);
      return { monthIndex: idx + 1, namaBulan, count: rows.length, totalUsia, totalSpm };
    });
  }, [yearUnitReports, selectedYear]);

  // ===========================================================================
  // FORM HELPERS
  // ===========================================================================
  const formYear = useMemo(() => getPosyanduReportYear(formTanggal), [formTanggal]);
  const isForm2027 = formYear >= 2027;

  const formTotalUsia = useMemo(() => {
    return (
      (parseInt(formBayi02, 10) || 0) +
      (parseInt(formBalita25, 10) || 0) +
      (parseInt(formAnak612, 10) || 0) +
      (parseInt(formRemaja1318, 10) || 0) +
      (parseInt(formDewasa1959, 10) || 0) +
      (parseInt(formLansia60, 10) || 0)
    );
  }, [formBayi02, formBalita25, formAnak612, formRemaja1318, formDewasa1959, formLansia60]);

  const autoCatatanKendala = useMemo(
    () => buildCatatanKendalaFromKeluhanSpm(formKeluhanSpm),
    [formKeluhanSpm]
  );

  const validKeluhanFormCount = useMemo(
    () =>
      formKeluhanSpm.filter(
        (item) =>
          item.namaWarga.trim() !== '' ||
          item.alamatLingkungan.trim() !== '' ||
          item.permasalahan.trim() !== ''
      ).length,
    [formKeluhanSpm]
  );

  // Auto-sync default namaPelapor saat membuat laporan >= 2027 selama belum diedit manual
  useEffect(() => {
    if (!isModalOpen || isEditing || !isForm2027 || pelaporManuallyEdited) return;
    const selectedUnit =
      POSYANDU_ILP_UNITS.find((u) => u.nomor === formUnitNomor2027) || POSYANDU_ILP_UNITS[0];
    const defaultPelapor = resolveDefaultPosyanduPelaporName(
      currentUser,
      isPosyanduIlp && currentUser.namaPosyandu
        ? currentUser.namaPosyandu
        : selectedUnit?.namaPosyandu
    );
    setFormNamaPetugas(defaultPelapor);
  }, [
    isModalOpen,
    isEditing,
    isForm2027,
    pelaporManuallyEdited,
    formUnitNomor2027,
    currentUser,
    isPosyanduIlp,
  ]);

  const openCreateModal = () => {
    const today = getTodayWibDate();
    const initialDate =
      selectedYear >= 2027
        ? today.startsWith(String(selectedYear))
          ? today
          : `${selectedYear}-01-15`
        : `${selectedYear}-12-15`;
    const effectiveInitDate = isPosyanduIlp
      ? today >= '2027-01-01'
        ? today
        : '2027-01-01'
      : initialDate;
    const isInit2027 = getPosyanduReportYear(effectiveInitDate) >= 2027;
    const initUnitNomor = currentUser.nomorPosyandu || 1;
    const initUnitObj =
      POSYANDU_ILP_UNITS.find((u) => u.nomor === initUnitNomor) || POSYANDU_ILP_UNITS[0];
    const initialPelaporName = isInit2027
      ? resolveDefaultPosyanduPelaporName(
          currentUser,
          isPosyanduIlp && currentUser.namaPosyandu
            ? currentUser.namaPosyandu
            : initUnitObj?.namaPosyandu
        )
      : currentUser.nama || '';

    setIsEditing(false);
    setEditingReportId(null);
    setPelaporManuallyEdited(false);
    setFormTanggal(effectiveInitDate);
    setFormPeriode('Harian');
    setFormUnitNomor2027(initUnitNomor);
    setFormLegacyLingkungan(currentUser.nomorLingkungan || 1);
    setFormLegacyPosyanduNama('');
    setFormLokasi('');
    setFormNamaPetugas(initialPelaporName);
    setFormJumlahKader('');
    setFormBayi02('0');
    setFormBalita25('0');
    setFormAnak612('0');
    setFormRemaja1318('0');
    setFormDewasa1959('0');
    setFormLansia60('0');
    setFormJumlahRujukan('0');
    setFormSpm(createEmptyPosyanduSpm());
    setFormKeluhanSpm([]);
    setFormLegacyLayanan([]);
    setFormKeterangan('');
    setFormFotos([]);
    setPhotoError('');
    setIsModalOpen(true);
  };

  const openEditModal = async (report: PosyanduReport) => {
    let target = report;
    if (hasMissingPosyanduPhotoUrls(report)) {
      const fresh = await fetchSinglePosyanduReport(report.id, true);
      if (fresh) target = fresh;
    }

    setIsEditing(true);
    setEditingReportId(target.id);
    setPelaporManuallyEdited(true);
    setFormTanggal(target.tanggal || getTodayWibDate());
    setFormPeriode(target.periodeLaporan || 'Harian');

    // Match 2027 unit
    const matchedUnit = POSYANDU_ILP_UNITS.find(
      (u) =>
        u.nomor === target.nomorPosyandu ||
        u.id === target.unitPosyanduId ||
        u.namaPosyandu.toLowerCase() === resolvePosyanduUnitName(target).toLowerCase()
    );
    setFormUnitNomor2027(matchedUnit?.nomor || currentUser.nomorPosyandu || 1);

    setFormLegacyLingkungan(target.nomorLingkungan || 1);
    setFormLegacyPosyanduNama(target.posyanduNama || target.namaPosyandu || '');
    setFormLokasi(target.posyanduLokasi || '');
    const targetIs2027 = isPosyanduFormat2027(target);
    setFormNamaPetugas(
      targetIs2027
        ? String(target.namaPelapor || target.namaPetugas || '').trim() ||
            resolveDefaultPosyanduPelaporName(currentUser, resolvePosyanduUnitName(target))
        : target.namaPetugas || currentUser.nama || ''
    );
    setFormJumlahKader(String(target.posyanduJumlahPetugasKader ?? ''));
    setFormBayi02(String(Number(target.posyanduBayi02Tahun) || 0));
    setFormBalita25(String(Number(target.posyanduBalita25Tahun) || 0));
    setFormAnak612(String(Number(target.posyanduAnak612Tahun) || 0));
    setFormRemaja1318(String(Number(target.posyanduRemaja1318Tahun) || 0));
    setFormDewasa1959(String(Number(target.posyanduDewasaIbuHamil1959Tahun) || 0));
    setFormLansia60(String(Number(target.posyanduLansia60TahunKeatas) || 0));
    setFormJumlahRujukan(String(Number(target.jumlahRujukanKesehatan) || 0));
    setFormSpm(normalizePosyanduSpm(target));
    setFormKeluhanSpm(normalizeKeluhanSpm(target));
    setFormLegacyLayanan(
      Array.isArray(target.posyanduJenisLayanan) ? target.posyanduJenisLayanan : []
    );
    setFormKeterangan(target.posyanduKeterangan || '');
    setFormFotos(getPosyanduPhotosNormalized(target, 2));
    setPhotoError('');
    setIsModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = 2 - formFotos.length;
    if (remaining <= 0) {
      setPhotoError('Maksimal 2 foto kegiatan per laporan.');
      return;
    }

    setPhotoError('');
    setIsCompressingPhoto(true);
    try {
      const toProcess = files.slice(0, remaining);
      const compressed: Array<FotoDokumentasi & { sizeKb?: number }> = [];
      for (let i = 0; i < toProcess.length; i++) {
        const res = await compressPosyanduPhotoToWebp(toProcess[i], formFotos.length + i);
        compressed.push(res);
      }
      setFormFotos((prev) => [...prev, ...compressed].slice(0, 2));
    } catch {
      setPhotoError('Gagal memproses foto. Pastikan format gambar valid.');
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const handleRemovePhoto = (idx: number) => {
    setFormFotos((prev) => prev.filter((_, i) => i !== idx));
    setPhotoError('');
  };

  const handleAddKeluhanSpm = (bidang: PosyanduKeluhanBidang) => {
    setFormKeluhanSpm((prev) => [
      ...prev,
      {
        id: `keluhan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        bidang,
        namaWarga: '',
        alamatLingkungan: '',
        permasalahan: '',
      },
    ]);
  };

  const handleUpdateKeluhanSpm = (
    id: string,
    field: keyof Omit<PosyanduKeluhanSpmItem, 'id'>,
    value: string
  ) => {
    setFormKeluhanSpm((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              [field]: field === 'bidang' ? (value as PosyanduKeluhanBidang) : value,
            }
          : item
      )
    );
  };

  const handleRemoveKeluhanSpm = (id: string) => {
    setFormKeluhanSpm((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const targetYear = getPosyanduReportYear(formTanggal);
    if (isPosyanduIlp && targetYear < 2027) {
      onShowToast?.('Akun Posyandu ILP hanya dapat menginput laporan mulai tahun 2027.', 'error');
      return;
    }

    const isNew2027Submit = targetYear >= 2027;
    const selectedUnit2027 =
      POSYANDU_ILP_UNITS.find((u) => u.nomor === formUnitNomor2027) || POSYANDU_ILP_UNITS[0];

    const finalUnitName = isNew2027Submit
      ? isPosyanduIlp && currentUser.namaPosyandu
        ? currentUser.namaPosyandu
        : selectedUnit2027.namaPosyandu
      : formLegacyPosyanduNama.trim();

    if (!finalUnitName) {
      onShowToast?.('Nama Posyandu wajib diisi.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const docId = editingReportId || `posyandu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const bulan = formTanggal.slice(0, 7);

      const u02 = parseInt(formBayi02, 10) || 0;
      const u25 = parseInt(formBalita25, 10) || 0;
      const u612 = parseInt(formAnak612, 10) || 0;
      const u1318 = parseInt(formRemaja1318, 10) || 0;
      const u1959 = parseInt(formDewasa1959, 10) || 0;
      const u60 = parseInt(formLansia60, 10) || 0;
      const totalUsia = u02 + u25 + u612 + u1318 + u1959 + u60;
      const rujukan = parseInt(formJumlahRujukan, 10) || 0;

      const sanitizedFotos: FotoDokumentasi[] = formFotos.slice(0, 2).map((f, idx) => ({
        id: f.id || `${docId}_foto_${idx}`,
        url: f.url || '',
        name: f.name || `Foto Kegiatan ${idx + 1}`,
        namaFile: f.namaFile || `foto_${idx + 1}.webp`,
        timestamp: f.timestamp || nowIso,
        kategori: 'posyandu',
        keterangan: f.keterangan || '',
      }));

      const cleanedKeluhanSpm: PosyanduKeluhanSpmItem[] = isNew2027Submit
        ? formKeluhanSpm
            .map((k, idx) => {
              const aduanId = typeof k.aduanId === 'string' ? k.aduanId.trim() : '';
              return {
                id: k.id || `${docId}_keluhan_${idx + 1}`,
                bidang: k.bidang || 'Kesehatan',
                namaWarga: k.namaWarga.trim(),
                alamatLingkungan: k.alamatLingkungan.trim(),
                permasalahan: k.permasalahan.trim(),
                aduanId,
                diteruskanKePengaduan: Boolean(k.diteruskanKePengaduan || aduanId !== ''),
                diteruskanPada:
                  typeof k.diteruskanPada === 'string' ? k.diteruskanPada.trim() : '',
              };
            })
            .filter(
              (k) =>
                k.namaWarga !== '' ||
                k.alamatLingkungan !== '' ||
                k.permasalahan !== ''
            )
        : [];

      const finalCatatanKendala = isNew2027Submit
        ? buildCatatanKendalaFromKeluhanSpm(cleanedKeluhanSpm)
        : '';

      const finalSpm: PosyanduSpmPelayanan = createEmptyPosyanduSpm();
      if (isNew2027Submit) {
        finalSpm.kesehatan = {
          aktif: totalUsia > 0 || cleanedKeluhanSpm.some((k) => k.bidang === 'Kesehatan'),
          jumlahSasaran: totalUsia,
          kegiatan: Array.isArray(formSpm.kesehatan.kegiatan) ? formSpm.kesehatan.kegiatan : [],
          catatan: '',
        };
        KELUHAN_SPM_BIDANG_OPTIONS.forEach((bidang) => {
          const matched = cleanedKeluhanSpm.filter((k) => k.bidang === bidang);
          const key = KELUHAN_SPM_BIDANG_TO_KEY[bidang];
          if (key === 'kesehatan') {
            finalSpm.kesehatan.catatan =
              matched.length > 0
                ? matched.map((m) => `${m.namaWarga || 'Warga'}: ${m.permasalahan || '-'}`).join('; ')
                : '';
          } else {
            finalSpm[key] = {
              aktif: matched.length > 0,
              jumlahSasaran: matched.length,
              kegiatan: [],
              catatan:
                matched.length > 0
                  ? matched
                      .map((m) => `${m.namaWarga || 'Warga'}: ${m.permasalahan || '-'}`)
                      .join('; ')
                  : '',
            };
          }
        });
      } else {
        finalSpm.kesehatan = {
          aktif: true,
          jumlahSasaran: totalUsia,
          kegiatan: formLegacyLayanan,
          catatan: formKeterangan.trim(),
        };
      }

      const matchedLegacyAcc = KETUA_PKK_LINGKUNGAN_ACCOUNTS.find(
        (a) => a.nomorLingkungan === formLegacyLingkungan
      );

      const resolvedFinalPelapor2027 =
        formNamaPetugas.trim() ||
        resolveDefaultPosyanduPelaporName(currentUser, finalUnitName) ||
        finalUnitName;

      const reportPayload: PosyanduReport = {
        id: docId,
        pkkLingkunganId: isNew2027Submit
          ? selectedUnit2027.id
          : matchedLegacyAcc?.id || currentUser.id,
        unitPosyanduId: isNew2027Submit ? selectedUnit2027.id : '',
        nomorPosyandu: isNew2027Submit ? selectedUnit2027.nomor : 0,
        nomorLingkungan: isNew2027Submit ? 0 : formLegacyLingkungan,
        lingkungan: isNew2027Submit
          ? finalUnitName
          : matchedLegacyAcc?.lingkungan || `Lingkungan ${formLegacyLingkungan}`,
        namaPetugas: isNew2027Submit
          ? resolvedFinalPelapor2027
          : formNamaPetugas.trim() || currentUser.nama || 'Petugas Posyandu',
        tanggal: formTanggal,
        bulan,
        tahun: targetYear,
        versiFormat: isNew2027Submit ? '2027_ILP_6SPM' : '2026_LEGACY',
        periodeLaporan: formPeriode || 'Harian',
        namaPosyandu: finalUnitName,
        posyanduNama: finalUnitName,
        posyanduLokasi: formLokasi.trim(),
        posyanduJumlahPetugasKader: formJumlahKader.trim(),
        posyanduJumlahWargaTotal: totalUsia,
        posyanduBayi02Tahun: u02,
        posyanduBalita25Tahun: u25,
        posyanduAnak612Tahun: u612,
        posyanduRemaja1318Tahun: u1318,
        posyanduDewasaIbuHamil1959Tahun: u1959,
        posyanduLansia60TahunKeatas: u60,
        posyanduJenisLayanan: isNew2027Submit ? finalSpm.kesehatan.kegiatan : formLegacyLayanan,
        posyanduKeterangan: formKeterangan.trim(),
        spmPelayanan: finalSpm,
        ...(isNew2027Submit
          ? {
              namaPelapor: resolvedFinalPelapor2027,
              keluhanSpm: cleanedKeluhanSpm,
              catatanKendala: finalCatatanKendala,
            }
          : {}),
        jumlahRujukanKesehatan: rujukan,
        dokumentasiFoto: sanitizedFotos,
        foto: sanitizedFotos.map((f) => f.url).filter((u) => u.length > 20),
        createdAt: isEditing
          ? reports.find((r) => r.id === docId)?.createdAt || nowIso
          : nowIso,
        updatedAt: nowIso,
      };

      await savePosyanduReport(reportPayload);
      if (isNew2027Submit && !isEditing) {
        kirimNotifTelegram({
          judul: '💜 Laporan Posyandu ILP 6 SPM',
          pengirim: resolvedFinalPelapor2027,
          lingkungan: finalUnitName,
          kategori: 'Posyandu 2027+',
          ringkasan: `Total kunjungan: ${totalUsia} warga | ${finalCatatanKendala || 'Tidak ada keluhan warga'}`,
        });
      }
      setIsModalOpen(false);
      setSelectedYear(targetYear);
      onShowToast?.(
        isEditing
          ? 'Laporan Posyandu berhasil diperbarui.'
          : 'Laporan Posyandu berhasil disimpan.',
        'success'
      );
    } catch (err) {
      console.error('[PkkPosyanduView] save error:', err);
      onShowToast?.('Gagal menyimpan laporan Posyandu. Periksa koneksi lalu coba lagi.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deletePosyanduReport(id);
      setConfirmDeleteId(null);
      onShowToast?.('Laporan Posyandu berhasil dihapus.', 'info');
    } catch {
      onShowToast?.('Gagal menghapus laporan Posyandu.', 'error');
    }
  };

  const handleOpenPrintDetail = async (report: PosyanduReport) => {
    setSelectedPrintReport(report);
    if (hasMissingPosyanduPhotoUrls(report)) {
      setIsLoadingPrintReport(true);
      try {
        const fresh = await fetchSinglePosyanduReport(report.id, true);
        if (fresh) setSelectedPrintReport(fresh);
      } finally {
        setIsLoadingPrintReport(false);
      }
    }
  };

  /**
   * Khusus Super Admin (Lurah): teruskan 1 item keluhan 6 Bidang SPM (2027+)
   * ke koleksi `aduan_warga` lalu tandai item tersebut pada dokumen `pkk_posyandu_reports`
   * agar tidak dapat diteruskan dua kali.
   */
  const handleForwardKeluhanToPengaduan = async (
    report: PosyanduReport,
    keluhanIndex: number,
    item: PosyanduKeluhanSpmItem
  ) => {
    if (!isSuperAdmin || !isPosyanduFormat2027(report)) return;
    const alreadyForwarded = Boolean(
      item.diteruskanKePengaduan || (item.aduanId && item.aduanId.trim() !== '')
    );
    if (alreadyForwarded) return;

    const actionKey = `${report.id}__${item.id || keluhanIndex}`;
    if (forwardingKeluhanKey) return;

    if (!db) {
      onShowToast?.('Koneksi Firestore belum siap.', 'error');
      return;
    }
    if (isFirestoreQuotaCooldownActive()) {
      onShowToast?.(
        'Batas penggunaan harian Firestore sedang jeda. Silakan coba beberapa saat lagi.',
        'error'
      );
      return;
    }

    setForwardingKeluhanKey(actionKey);
    try {
      const nowIso = new Date().toISOString();
      const todayWib = getTodayWibDate();
      const namaPosyandu = resolvePosyanduUnitName(report);
      const aduanId = buildSpmAduanDocId(report.id, keluhanIndex);
      const kategori = mapBidangSpmToAduanKategori(item.bidang);
      const { nomorLingkungan, lingkungan } = extractLingkunganFromAlamat(item.alamatLingkungan);
      const namaPelapor = String(item.namaWarga || '').trim() || `Warga via ${namaPosyandu}`;
      const alamatText = String(item.alamatLingkungan || '').trim();
      const masalahText = String(item.permasalahan || '').trim() || 'Keluhan warga dari Posyandu';
      const deskripsiLengkap = `[${item.bidang} - ${namaPosyandu}] ${masalahText}`;
      const trackingPin = String(100000 + Math.floor(Math.random() * 900000));
      const tanggalLaporan = report.tanggal || todayWib;

      // 1. Buat dokumen baru pada koleksi `aduan_warga` (seluruh field wajib rules terpenuhi, tanpa undefined)
      const aduanPayload = sanitizeFirestorePayload({
        id: aduanId,
        namaPelapor,
        noWhatsapp: '',
        kategori,
        lingkungan,
        nomorLingkungan,
        alamatLokasi: alamatText,
        alamat: alamatText,
        lokasi: alamatText,
        patokanLokasi: namaPosyandu,
        waktuKejadian: tanggalLaporan,
        koordinatGps: null,
        deskripsi: deskripsiLengkap,
        isiPengaduan: deskripsiLengkap,
        fotoAwal: '',
        isAnonim: false,
        trackingPin,
        status: 'baru',
        riwayatStatus: [
          {
            status: 'baru',
            label: 'Aduan Masuk (Posyandu ILP 6 SPM)',
            waktu: nowIso,
            petugas: currentUser.nama || 'Lurah',
            role: currentUser.role || 'super_admin',
            catatan: `Diteruskan dari ${namaPosyandu} — Bidang ${item.bidang}`,
          },
        ],
        sumber: 'posyandu_ilp_6spm',
        bidangSpm: item.bidang,
        namaPosyandu,
        tanggal: tanggalLaporan,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      await setDoc(doc(db, 'aduan_warga', aduanId), aduanPayload, { merge: true });

      // 2. Baca dokumen Posyandu terbaru via getDoc lalu tandai item keluhan dengan aduanId
      let baseKeluhan = normalizeKeluhanSpm(report);
      try {
        const latestSnap = await getDoc(doc(db, 'pkk_posyandu_reports', report.id));
        if (latestSnap.exists()) {
          const latestData = latestSnap.data() as PosyanduReport;
          const fromServer = normalizeKeluhanSpm({ ...latestData, id: report.id });
          if (fromServer.length > 0) baseKeluhan = fromServer;
        }
      } catch {}

      let matchedAny = false;
      const updatedKeluhanSpm: PosyanduKeluhanSpmItem[] = baseKeluhan.map((k, idx) => {
        const isMatch = (item.id && k.id === item.id) || idx === keluhanIndex;
        if (!isMatch) {
          return {
            id: k.id,
            bidang: k.bidang,
            namaWarga: k.namaWarga,
            alamatLingkungan: k.alamatLingkungan,
            permasalahan: k.permasalahan,
            aduanId: k.aduanId || '',
            diteruskanKePengaduan: Boolean(k.diteruskanKePengaduan || k.aduanId),
            diteruskanPada: k.diteruskanPada || '',
          };
        }
        matchedAny = true;
        return {
          id: k.id,
          bidang: k.bidang,
          namaWarga: k.namaWarga,
          alamatLingkungan: k.alamatLingkungan,
          permasalahan: k.permasalahan,
          aduanId,
          diteruskanKePengaduan: true,
          diteruskanPada: nowIso,
        };
      });

      if (!matchedAny) {
        updatedKeluhanSpm.push({
          id: item.id || `keluhan_${keluhanIndex + 1}`,
          bidang: item.bidang,
          namaWarga: item.namaWarga,
          alamatLingkungan: item.alamatLingkungan,
          permasalahan: item.permasalahan,
          aduanId,
          diteruskanKePengaduan: true,
          diteruskanPada: nowIso,
        });
      }

      const reportPatch = sanitizeFirestorePayload({
        keluhanSpm: updatedKeluhanSpm,
        updatedAt: nowIso,
      });

      await setDoc(doc(db, 'pkk_posyandu_reports', report.id), reportPatch, { merge: true });

      // 3. Sinkronkan state lokal secara instan agar tombol berubah menjadi badge "Sudah Diteruskan"
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? { ...r, keluhanSpm: updatedKeluhanSpm, updatedAt: nowIso }
            : r
        )
      );
      setSelectedPrintReport((prev) =>
        prev && prev.id === report.id
          ? { ...prev, keluhanSpm: updatedKeluhanSpm, updatedAt: nowIso }
          : prev
      );

      onShowToast?.(
        `Keluhan berhasil diteruskan ke antrean Pengaduan (${aduanId}).`,
        'success'
      );
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
        onShowToast?.('Kuota harian Firestore tercapai. Silakan coba lagi nanti.', 'error');
      } else {
        onShowToast?.('Gagal meneruskan keluhan ke antrean Pengaduan.', 'error');
      }
    } finally {
      setForwardingKeluhanKey(null);
    }
  };

  const renderForwardPengaduanAction = (
    report: PosyanduReport,
    keluhanIndex: number,
    item: PosyanduKeluhanSpmItem
  ) => {
    if (!isSuperAdmin || !isPosyanduFormat2027(report)) return null;
    const isForwarded = Boolean(
      item.diteruskanKePengaduan || (item.aduanId && item.aduanId.trim() !== '')
    );
    if (isForwarded) {
      return (
        <span
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold whitespace-nowrap select-none cursor-default"
          title={item.aduanId ? `Sudah diteruskan (${item.aduanId})` : 'Sudah diteruskan ke Pengaduan'}
        >
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>Sudah Diteruskan</span>
        </span>
      );
    }
    const actionKey = `${report.id}__${item.id || keluhanIndex}`;
    const isSending = forwardingKeluhanKey === actionKey;
    return (
      <button
        type="button"
        disabled={Boolean(forwardingKeluhanKey)}
        onClick={() => handleForwardKeluhanToPengaduan(report, keluhanIndex, item)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shadow-xs"
      >
        {isSending ? (
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
        ) : (
          <Send className="w-3 h-3 shrink-0" />
        )}
        <span>{isSending ? 'Meneruskan...' : 'Teruskan ke Pengaduan'}</span>
      </button>
    );
  };

  const handleDownloadSinglePdf = async () => {
    if (!selectedPrintReport) return;
    setIsGeneratingPdf(true);
    try {
      const slug = resolvePosyanduUnitName(selectedPrintReport)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_');
      await downloadPdfDocument(
        'posyandu-single-print-doc',
        `laporan_${slug}_${selectedPrintReport.tanggal || selectedYear}.pdf`
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadRecapPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const suffix =
        recapPrintMode === 'bulanan'
          ? `bulanan_${selectedYear}_${String(selectedMonth).padStart(2, '0')}`
          : `tahunan_${selectedYear}`;
      await downloadPdfDocument('posyandu-recap-print-doc', `rekap_posyandu_${suffix}.pdf`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const filterUnitLabelForRecap = useMemo(() => {
    if (isPosyanduIlp && currentUser.namaPosyandu) return currentUser.namaPosyandu;
    if (filterUnit === 'ALL') return 'Semua Unit';
    if (isViewing2027) return filterUnit;
    return `Lingkungan ${filterUnit}`;
  }, [isPosyanduIlp, currentUser.namaPosyandu, filterUnit, isViewing2027]);

  const recapModalDataset = recapPrintMode === 'bulanan' ? bulananReports : yearUnitReports;

  // Aggregation data for Bulanan & Tahunan screens
  const bulananUnits2027 = useMemo(
    () => (isViewing2027 ? buildUnitAggregation2027(bulananReports) : []),
    [isViewing2027, bulananReports, isPosyanduIlp, currentUser, filterBidangSpm]
  );
  const bulananKeluhan2027 = useMemo(
    () =>
      isViewing2027
        ? buildKeluhanAggregation2027(bulananReports)
        : { allEntries: [], filteredEntries: [], perBidang: [], totalAll: 0 },
    [isViewing2027, bulananReports, filterBidangSpm]
  );
  const bulananLegacyRows = useMemo(
    () => (!isViewing2027 ? buildLegacyAggregation(bulananReports) : []),
    [isViewing2027, bulananReports]
  );

  const tahunanUnits2027 = useMemo(
    () => (isViewing2027 ? buildUnitAggregation2027(yearUnitReports) : []),
    [isViewing2027, yearUnitReports, isPosyanduIlp, currentUser, filterBidangSpm]
  );
  const tahunanKeluhan2027 = useMemo(
    () =>
      isViewing2027
        ? buildKeluhanAggregation2027(yearUnitReports)
        : { allEntries: [], filteredEntries: [], perBidang: [], totalAll: 0 },
    [isViewing2027, yearUnitReports, filterBidangSpm]
  );
  const tahunanLegacyRows = useMemo(
    () => (!isViewing2027 ? buildLegacyAggregation(yearUnitReports) : []),
    [isViewing2027, yearUnitReports]
  );

  const viewFocusClass = isViewing2027
    ? 'focus:outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#5B21B6]/20'
    : 'focus:outline-none focus:ring-2 focus:ring-emerald-500/30';
  const formFocusClass = isForm2027
    ? 'focus:outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#5B21B6]/20'
    : 'focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20';

  return (
    <div className="space-y-5">
      {/* Header Banner — Clean Light Civic */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0 shadow-sm ${
                isViewing2027 ? 'bg-[#4C1D95]' : 'bg-emerald-600'
              }`}
            >
              <Baby className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                  {isPosyanduIlp
                    ? currentUser.namaPosyandu || 'Posyandu ILP 6 SPM'
                    : isViewing2027
                    ? 'Laporan Posyandu ILP 6 SPM'
                    : 'Arsip Posyandu & Kesehatan Keluarga'}
                </h2>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                    isViewing2027
                      ? 'bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE]'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {isViewing2027
                    ? `Format 2027+ · ILP 6 SPM (Permendagri 13/2024)`
                    : `Format Lama (≤ 2026) · TP-PKK`}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {isPosyanduIlp
                  ? 'Input laporan kegiatan harian, 6 Kelompok Usia ILP, 6 Bidang SPM & cetak arsip PDF.'
                  : isViewing2027
                  ? 'Rekap Harian, Bulanan & Tahunan 10 Unit Posyandu Mangga I–X serta 6 Bidang SPM.'
                  : 'Arsip resmi laporan pelayanan Posyandu tahun 2026 dan sebelumnya (format TP-PKK dipertahankan utuh).'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>

            {canModifyReport(currentUser) && (
              <button
                type="button"
                onClick={openCreateModal}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer ${
                  isViewing2027
                    ? 'bg-[#5B21B6] hover:bg-[#4C1D95]'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Input Laporan Posyandu</span>
              </button>
            )}
          </div>
        </div>

        {/* Year Switcher + Mode Tabs (Harian / Bulanan / Tahunan) */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          {/* Mode Tabs */}
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start">
            {(
              [
                { id: 'harian', label: 'Harian / Daftar', icon: Calendar },
                { id: 'bulanan', label: 'Rekap Bulanan', icon: BarChart3 },
                { id: 'tahunan', label: 'Rekap Tahunan', icon: Layers },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveMode(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? isViewing2027
                        ? 'bg-[#F5F3FF] text-[#5B21B6] shadow-sm border border-[#DDD6FE]'
                        : 'bg-white text-emerald-700 shadow-sm border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Year Filter + Unit Filter */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Year Selector */}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-bold text-slate-500">Tahun:</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className={`px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer ${viewFocusClass}`}
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y} {y >= 2027 ? '(ILP 6 SPM)' : '(Format Lama)'}
                  </option>
                ))}
              </select>
            </div>

            {activeMode === 'bulanan' && (
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className={`px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer ${viewFocusClass}`}
              >
                {BULAN_INDO.map((nama, idx) => (
                  <option key={nama} value={idx + 1}>
                    {nama}
                  </option>
                ))}
              </select>
            )}

            {isAdminViewer && (
              <select
                value={filterUnit}
                onChange={(e) => setFilterUnit(e.target.value)}
                className={`px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer ${viewFocusClass}`}
              >
                <option value="ALL">
                  {isViewing2027 ? 'Semua Unit (Mangga I–X)' : 'Semua Lingkungan (I–XXIV)'}
                </option>
                {isViewing2027
                  ? POSYANDU_ILP_UNITS.map((u) => (
                      <option key={u.id} value={u.namaPosyandu}>
                        {u.namaPosyandu}
                      </option>
                    ))
                  : KETUA_PKK_LINGKUNGAN_ACCOUNTS.map((acc) => (
                      <option key={acc.id} value={String(acc.nomorLingkungan)}>
                        {acc.lingkungan}
                      </option>
                    ))}
              </select>
            )}

            {isViewing2027 && (
              <select
                value={filterBidangSpm}
                onChange={(e) => setFilterBidangSpm(e.target.value)}
                aria-label="Filter Bidang SPM"
                className={`px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer ${viewFocusClass}`}
              >
                <option value="ALL">Semua Bidang SPM</option>
                {KELUHAN_SPM_BIDANG_OPTIONS.map((bidang) => (
                  <option key={bidang} value={bidang}>
                    Bidang: {bidang}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Laporan ({selectedYear})
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {kpiStats.totalLaporan}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {activeMode === 'bulanan'
              ? `Bulan ${BULAN_INDO[selectedMonth - 1]}`
              : activeMode === 'tahunan'
              ? `Sepanjang Tahun ${selectedYear}`
              : 'Sesuai filter aktif'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {isViewing2027 ? 'Sasaran 6 Usia ILP' : 'Total Sasaran Dilayani'}
          </div>
          <div
            className={`text-2xl font-black mt-1 tabular-nums ${
              isViewing2027 ? 'text-[#5B21B6]' : 'text-emerald-700'
            }`}
          >
            {kpiStats.totalUsia.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Jiwa terlayani (6 kelompok usia)</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {isViewing2027 ? 'Keluhan 6 Bidang SPM' : 'Format Laporan'}
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {isViewing2027 ? kpiStats.totalKeluhanSpm.toLocaleString('id-ID') : 'TP-PKK'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {isViewing2027
              ? filterBidangSpm !== 'ALL'
                ? `Bidang ${filterBidangSpm}`
                : 'Total keluhan warga 6 SPM'
              : 'Arsip Tahun ≤ 2026'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {isViewing2027 ? 'Unit Posyandu Aktif' : 'Posyandu Melapor'}
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {kpiStats.unitCount}
            {isViewing2027 && !isPosyanduIlp ? (
              <span className="text-sm font-bold text-slate-400"> / 10</span>
            ) : null}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {isViewing2027 ? 'Posyandu Mangga I–X' : 'Unit Posyandu Lama'}
          </div>
        </div>
      </div>

      {/* =====================================================================
          MODE 1: HARIAN / DAFTAR LAPORAN
         ===================================================================== */}
      {activeMode === 'harian' && (
        <div className="space-y-4">
          {/* Search & Date Filter Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama Posyandu, lokasi, petugas, atau catatan..."
                className={`w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 focus:bg-white ${viewFocusClass}`}
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className={`px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 ${viewFocusClass}`}
              />
              {filterDate && (
                <button
                  type="button"
                  onClick={() => setFilterDate('')}
                  className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* List Cards */}
          {isLoading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
              <Loader2
                className={`w-6 h-6 animate-spin mx-auto mb-2 ${
                  isViewing2027 ? 'text-[#5B21B6]' : 'text-emerald-600'
                }`}
              />
              <p className="text-xs font-semibold">Memuat laporan Posyandu...</p>
            </div>
          ) : harianReports.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="text-sm font-black text-slate-800">
                Belum Ada Laporan Posyandu ({selectedYear})
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {isViewing2027
                  ? 'Silakan klik tombol "Input Laporan Posyandu" untuk mencatat layanan 6 Kelompok Usia ILP & 6 Bidang SPM.'
                  : 'Tidak ditemukan arsip laporan Posyandu untuk filter tahun ini.'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {harianReports.slice(0, visibleLimit).map((report) => {
                  const reportIs2027 = isPosyanduFormat2027(report);
                  const unitName = resolvePosyanduUnitName(report);
                  const totalUsia = getKesehatanAgeTotal(report);
                  const keluhanList = reportIs2027 ? normalizeKeluhanSpm(report) : [];
                  const catatanKendala2027 = reportIs2027
                    ? resolveCatatanKendala2027(report)
                    : '';
                  const keluhanByBidang = reportIs2027
                    ? KELUHAN_SPM_BIDANG_OPTIONS.map((b) => ({
                        bidang: b,
                        count: keluhanList.filter((k) => k.bidang === b).length,
                      })).filter((x) => x.count > 0)
                    : [];
                  const photos = getPosyanduPhotosNormalized(report, 2);
                  const canEdit = canModifyReport(currentUser, report);

                  return (
                    <div
                      key={report.id}
                      className={`bg-white rounded-2xl border border-slate-200 p-4 shadow-sm transition-colors flex flex-col justify-between gap-3 ${
                        reportIs2027 ? 'hover:border-[#C4B5FD]' : 'hover:border-emerald-300'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                  reportIs2027
                                    ? 'bg-[#F5F3FF] text-[#5B21B6] border border-[#DDD6FE]'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}
                              >
                                {reportIs2027 ? 'ILP 6 SPM (2027+)' : `Arsip ${getPosyanduReportYear(report)}`}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-500">
                                {formatTanggalIndoLong(report.tanggal)}
                              </span>
                            </div>
                            <h3 className="text-sm font-black text-slate-900 mt-1 truncate">
                              {unitName}
                              {!reportIs2027 && report.nomorLingkungan ? (
                                <span className="text-slate-500 font-bold">
                                  {' '}
                                  · Lk {report.nomorLingkungan}
                                </span>
                              ) : null}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                              {report.posyanduLokasi && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                  {report.posyanduLokasi}
                                </span>
                              )}
                              <span>
                                Pelapor:{' '}
                                {reportIs2027
                                  ? resolvePosyanduPelaporDisplayName(report)
                                  : normalizePetugasDisplayName(report.namaPetugas)}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`text-lg font-black leading-none tabular-nums ${
                                reportIs2027 ? 'text-[#5B21B6]' : 'text-emerald-700'
                              }`}
                            >
                              {totalUsia}
                            </div>
                            <div className="text-[10px] font-bold text-slate-500 mt-0.5">
                              Jiwa ILP
                            </div>
                          </div>
                        </div>

                        {/* 6 Age Groups Compact Grid */}
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 bg-slate-50 rounded-xl p-2 border border-slate-100">
                          {ILP_AGE_GROUPS.map((grp) => (
                            <div key={grp.key} className="text-center">
                              <div className="text-[9px] font-bold text-slate-500 truncate">
                                {grp.short}
                              </div>
                              <div className="text-xs font-black text-slate-800 tabular-nums">
                                {Number(report[grp.key]) || 0}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* 6 Bidang SPM Keluhan & Catatan Kendala (only on >= 2027) */}
                        {reportIs2027 && (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                  keluhanList.length > 0
                                    ? 'bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE]'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {keluhanList.length > 0
                                  ? `${keluhanList.length} Keluhan 6 SPM`
                                  : 'Tidak ada keluhan warga'}
                              </span>
                              {keluhanByBidang.map(({ bidang, count }) => (
                                <span
                                  key={bidang}
                                  className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#F5F3FF] text-[#5B21B6] border border-[#DDD6FE]"
                                >
                                  {bidang} ({count})
                                </span>
                              ))}
                            </div>
                            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-2 text-[11px] text-slate-700 leading-relaxed line-clamp-2">
                              <span className="font-bold text-slate-800">Catatan &amp; Kendala: </span>
                              {catatanKendala2027}
                            </div>

                            {isSuperAdmin && keluhanList.length > 0 && (
                              <div className="space-y-1.5 pt-1">
                                {keluhanList.map((kItem, kIdx) => (
                                  <div
                                    key={`${report.id}_${kItem.id}_${kIdx}`}
                                    className="rounded-xl border border-[#DDD6FE] bg-[#F5F3FF]/60 px-2.5 py-2 flex flex-col gap-1.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#DDD6FE] text-[#5B21B6] text-[10px] font-bold">
                                          {kItem.bidang}
                                        </span>
                                        <span className="text-[11px] font-bold text-slate-800 truncate">
                                          {kItem.namaWarga || 'Warga'}
                                        </span>
                                      </div>
                                      {renderForwardPengaduanAction(report, kIdx, kItem)}
                                    </div>
                                    <p className="text-[11px] text-slate-700 leading-snug line-clamp-2">
                                      {kItem.permasalahan || '-'}
                                      {kItem.alamatLingkungan ? ` (${kItem.alamatLingkungan})` : ''}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Photos strip (max 2) */}
                        {photos.length > 0 && (
                          <div className="grid grid-cols-2 gap-2">
                            {photos.map((foto, idx) => {
                              const thumb = resolveFotoThumbUrl(foto);
                              return (
                                <button
                                  key={foto.id || idx}
                                  type="button"
                                  onClick={() => thumb && setPreviewPhotoUrl(thumb)}
                                  className="relative h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 group cursor-pointer"
                                >
                                  {thumb ? (
                                    <img
                                      src={thumb}
                                      alt={`Foto ${idx + 1}`}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-slate-400 text-[10px]">
                                      <Camera className="w-4 h-4 mr-1" /> Foto {idx + 1}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Action Footer */}
                      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenPrintDetail(report)}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                            reportIs2027
                              ? 'bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#5B21B6] border-[#DDD6FE]'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Detail &amp; Cetak PDF</span>
                        </button>

                        {canEdit && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(report)}
                              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                              title="Edit Laporan"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteId === report.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(report.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(report.id)}
                                className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 cursor-pointer"
                                title="Hapus Laporan"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {harianReports.length > visibleLimit && (
                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => v + 12)}
                    className="px-5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Tampilkan Lebih Banyak ({harianReports.length - visibleLimit} tersisa)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          MODE 2: REKAP BULANAN
         ===================================================================== */}
      {activeMode === 'bulanan' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Rekapitulasi Bulan {BULAN_INDO[selectedMonth - 1]} {selectedYear}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isViewing2027
                    ? 'Agregasi 10 Unit Posyandu Mangga I–X (6 Kelompok Usia ILP & 6 Bidang SPM).'
                    : 'Agregasi Format Lama TP-PKK (6 Kelompok Usia, Nama Posyandu & Lingkungan).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRecapPrintMode('bulanan');
                  setIsRecapPrintOpen(true);
                }}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer self-start sm:self-auto ${
                  isViewing2027
                    ? 'bg-[#5B21B6] hover:bg-[#4C1D95]'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Printer className="w-4 h-4" />
                <span>Cetak PDF Bulanan</span>
              </button>
            </div>

            {isViewing2027 ? (
              <div className="space-y-5">
                {/* Table A: 10 Units ILP */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700">
                        <th className="text-left py-2.5 px-3 font-bold rounded-tl-xl">Unit Posyandu</th>
                        <th className="text-center py-2.5 px-2 font-bold">Lap.</th>
                        <th className="text-center py-2.5 px-2 font-bold">0-2 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">2-5 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">6-12 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">13-18 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">19-59 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">60+ thn</th>
                        <th className="text-center py-2.5 px-2 font-bold text-[#5B21B6]">Total ILP</th>
                        <th className="text-center py-2.5 px-3 font-bold rounded-tr-xl text-slate-900">
                          Keluhan SPM
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bulananUnits2027.map((row) => (
                        <tr key={row.unit.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            {row.unit.namaPosyandu}
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums font-semibold">
                            {row.count}
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u02}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u25}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u612}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1318}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1959}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u60}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums font-black text-[#5B21B6]">
                            {row.totalUsia}
                          </td>
                          <td className="py-2.5 px-3 text-center tabular-nums font-black text-slate-900">
                            {row.totalKeluhan}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Table B: Rekap Keluhan 6 Bidang SPM + Filter */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-600">
                        Total Keluhan Warga per 6 Bidang SPM — {BULAN_INDO[selectedMonth - 1]} {selectedYear}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Klik salah satu bidang SPM atau pilih filter dropdown untuk menyaring daftar keluhan.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={filterBidangSpm}
                        onChange={(e) => setFilterBidangSpm(e.target.value)}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer focus:outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#5B21B6]/20"
                      >
                        <option value="ALL">Semua Bidang SPM ({bulananKeluhan2027.totalAll})</option>
                        {KELUHAN_SPM_BIDANG_OPTIONS.map((bidang) => (
                          <option key={bidang} value={bidang}>
                            {bidang}
                          </option>
                        ))}
                      </select>
                      {filterBidangSpm !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setFilterBidangSpm('ALL')}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {bulananKeluhan2027.perBidang.map(({ number, bidang, totalKeluhan, unitCount }) => {
                      const active = filterBidangSpm === bidang;
                      return (
                        <button
                          key={bidang}
                          type="button"
                          onClick={() => setFilterBidangSpm(active ? 'ALL' : bidang)}
                          className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                            active
                              ? 'border-[#5B21B6] bg-[#F5F3FF] ring-2 ring-[#5B21B6]/20'
                              : 'border-slate-200 bg-slate-50/70 hover:border-[#C4B5FD] hover:bg-white'
                          }`}
                        >
                          <div className="text-[11px] font-bold text-slate-700 truncate">
                            {number}. {bidang}
                          </div>
                          <div className="text-xl font-black text-[#5B21B6] mt-1 tabular-nums">
                            {totalKeluhan}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            keluhan · {unitCount} unit
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Table C: Daftar Keluhan Warga 6 Bidang SPM */}
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="text-center py-2 px-2.5 font-bold w-10">No</th>
                          <th className="text-left py-2 px-2.5 font-bold whitespace-nowrap">Tanggal</th>
                          <th className="text-left py-2 px-2.5 font-bold whitespace-nowrap">Unit Posyandu</th>
                          <th className="text-left py-2 px-2.5 font-bold whitespace-nowrap">Bidang SPM</th>
                          <th className="text-left py-2 px-2.5 font-bold">Nama Warga</th>
                          <th className="text-left py-2 px-2.5 font-bold">Alamat / Lingkungan</th>
                          <th className="text-left py-2 px-2.5 font-bold">Permasalahan / Keluhan</th>
                          {isSuperAdmin && (
                            <th className="text-center py-2 px-2.5 font-bold whitespace-nowrap">
                              Aksi Pengaduan
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bulananKeluhan2027.filteredEntries.length === 0 ? (
                          <tr>
                            <td
                              colSpan={isSuperAdmin ? 8 : 7}
                              className="py-6 text-center text-slate-500 italic"
                            >
                              {filterBidangSpm !== 'ALL'
                                ? `Tidak ada keluhan warga pada bidang ${filterBidangSpm}`
                                : 'Tidak ada keluhan warga'}
                            </td>
                          </tr>
                        ) : (
                          bulananKeluhan2027.filteredEntries.map((item, idx) => (
                            <tr key={`${item.reportId}_${item.id}_${idx}`} className="hover:bg-slate-50 align-top">
                              <td className="py-2 px-2.5 text-center tabular-nums text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap text-slate-600">
                                {formatTanggalIndoLong(item.tanggal)}
                              </td>
                              <td className="py-2 px-2.5 font-bold text-slate-900 whitespace-nowrap">
                                {item.unitName}
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap">
                                <span className="inline-block px-2 py-0.5 rounded-md bg-[#F5F3FF] text-[#5B21B6] border border-[#DDD6FE] font-bold text-[10px]">
                                  {item.bidang}
                                </span>
                              </td>
                              <td className="py-2 px-2.5 font-semibold text-slate-800">
                                {item.namaWarga || '-'}
                              </td>
                              <td className="py-2 px-2.5 text-slate-600">
                                {item.alamatLingkungan || '-'}
                              </td>
                              <td className="py-2 px-2.5 text-slate-700 leading-relaxed">
                                {item.permasalahan || '-'}
                              </td>
                              {isSuperAdmin && (
                                <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                  {renderForwardPengaduanAction(
                                    item.report,
                                    item.keluhanIndex,
                                    item
                                  )}
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : (
              /* Legacy <= 2026 Monthly Table */
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="text-left py-2.5 px-3 font-bold">Nama Posyandu</th>
                      <th className="text-center py-2.5 px-2 font-bold">Wilayah</th>
                      <th className="text-center py-2.5 px-2 font-bold">Lap.</th>
                      <th className="text-center py-2.5 px-2 font-bold">0-2</th>
                      <th className="text-center py-2.5 px-2 font-bold">2-5</th>
                      <th className="text-center py-2.5 px-2 font-bold">6-12</th>
                      <th className="text-center py-2.5 px-2 font-bold">13-18</th>
                      <th className="text-center py-2.5 px-2 font-bold">19-59</th>
                      <th className="text-center py-2.5 px-2 font-bold">60+</th>
                      <th className="text-center py-2.5 px-3 font-bold text-emerald-800">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulananLegacyRows.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-8 text-center text-slate-400">
                          Belum ada laporan pada bulan {BULAN_INDO[selectedMonth - 1]} {selectedYear}.
                        </td>
                      </tr>
                    ) : (
                      bulananLegacyRows.map((row, idx) => (
                        <tr key={`${row.nama}_${row.lk}_${idx}`} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-900">{row.nama}</td>
                          <td className="py-2.5 px-2 text-center text-slate-600">{row.lk}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.count}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u02}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u25}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u612}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1318}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1959}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u60}</td>
                          <td className="py-2.5 px-3 text-center tabular-nums font-black text-emerald-700">
                            {row.total}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 3: REKAP TAHUNAN
         ===================================================================== */}
      {activeMode === 'tahunan' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Rekapitulasi Tahunan Posyandu — Tahun {selectedYear}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isViewing2027
                    ? 'Akumulasi tahunan 10 Unit Posyandu Mangga I–X (6 Kelompok Usia ILP & 6 Bidang SPM).'
                    : 'Akumulasi arsip tahunan Format Lama TP-PKK Kelurahan Mangga.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRecapPrintMode('tahunan');
                  setIsRecapPrintOpen(true);
                }}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer self-start sm:self-auto ${
                  isViewing2027
                    ? 'bg-[#5B21B6] hover:bg-[#4C1D95]'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Printer className="w-4 h-4" />
                <span>Cetak PDF Tahunan</span>
              </button>
            </div>

            {isViewing2027 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700">
                        <th className="text-left py-2.5 px-3 font-bold">Unit Posyandu</th>
                        <th className="text-center py-2.5 px-2 font-bold">Lap.</th>
                        <th className="text-center py-2.5 px-2 font-bold">0-2 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">2-5 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">6-12 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">13-18 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">19-59 thn</th>
                        <th className="text-center py-2.5 px-2 font-bold">60+ thn</th>
                        <th className="text-center py-2.5 px-2 font-bold text-[#5B21B6]">Total ILP</th>
                        <th className="text-center py-2.5 px-3 font-bold text-slate-900">Keluhan SPM</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tahunanUnits2027.map((row) => (
                        <tr key={row.unit.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            {row.unit.namaPosyandu}
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums font-semibold">
                            {row.count}
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u02}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u25}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u612}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1318}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1959}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u60}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums font-black text-[#5B21B6]">
                            {row.totalUsia}
                          </td>
                          <td className="py-2.5 px-3 text-center tabular-nums font-black text-slate-900">
                            {row.totalKeluhan}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-600">
                        Total Keluhan Warga per 6 Bidang SPM — Tahun {selectedYear}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Klik bidang SPM atau gunakan filter dropdown untuk melihat rincian keluhan warga.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={filterBidangSpm}
                        onChange={(e) => setFilterBidangSpm(e.target.value)}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer focus:outline-none focus:border-[#5B21B6] focus:ring-2 focus:ring-[#5B21B6]/20"
                      >
                        <option value="ALL">Semua Bidang SPM ({tahunanKeluhan2027.totalAll})</option>
                        {KELUHAN_SPM_BIDANG_OPTIONS.map((bidang) => (
                          <option key={bidang} value={bidang}>
                            {bidang}
                          </option>
                        ))}
                      </select>
                      {filterBidangSpm !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setFilterBidangSpm('ALL')}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {tahunanKeluhan2027.perBidang.map(({ number, bidang, totalKeluhan, unitCount }) => {
                      const active = filterBidangSpm === bidang;
                      return (
                        <button
                          key={bidang}
                          type="button"
                          onClick={() => setFilterBidangSpm(active ? 'ALL' : bidang)}
                          className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                            active
                              ? 'border-[#5B21B6] bg-[#F5F3FF] ring-2 ring-[#5B21B6]/20'
                              : 'border-slate-200 bg-slate-50/70 hover:border-[#C4B5FD] hover:bg-white'
                          }`}
                        >
                          <div className="text-[11px] font-bold text-slate-700 truncate">
                            {number}. {bidang}
                          </div>
                          <div className="text-xl font-black text-[#5B21B6] mt-1 tabular-nums">
                            {totalKeluhan}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            keluhan · {unitCount} unit
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="text-center py-2 px-2.5 font-bold w-10">No</th>
                          <th className="text-left py-2 px-2.5 font-bold whitespace-nowrap">Tanggal</th>
                          <th className="text-left py-2 px-2.5 font-bold whitespace-nowrap">Unit Posyandu</th>
                          <th className="text-left py-2 px-2.5 font-bold whitespace-nowrap">Bidang SPM</th>
                          <th className="text-left py-2 px-2.5 font-bold">Nama Warga</th>
                          <th className="text-left py-2 px-2.5 font-bold">Alamat / Lingkungan</th>
                          <th className="text-left py-2 px-2.5 font-bold">Permasalahan / Keluhan</th>
                          {isSuperAdmin && (
                            <th className="text-center py-2 px-2.5 font-bold whitespace-nowrap">
                              Aksi Pengaduan
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {tahunanKeluhan2027.filteredEntries.length === 0 ? (
                          <tr>
                            <td
                              colSpan={isSuperAdmin ? 8 : 7}
                              className="py-6 text-center text-slate-500 italic"
                            >
                              {filterBidangSpm !== 'ALL'
                                ? `Tidak ada keluhan warga pada bidang ${filterBidangSpm}`
                                : 'Tidak ada keluhan warga'}
                            </td>
                          </tr>
                        ) : (
                          tahunanKeluhan2027.filteredEntries.map((item, idx) => (
                            <tr key={`${item.reportId}_${item.id}_${idx}`} className="hover:bg-slate-50 align-top">
                              <td className="py-2 px-2.5 text-center tabular-nums text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap text-slate-600">
                                {formatTanggalIndoLong(item.tanggal)}
                              </td>
                              <td className="py-2 px-2.5 font-bold text-slate-900 whitespace-nowrap">
                                {item.unitName}
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap">
                                <span className="inline-block px-2 py-0.5 rounded-md bg-[#F5F3FF] text-[#5B21B6] border border-[#DDD6FE] font-bold text-[10px]">
                                  {item.bidang}
                                </span>
                              </td>
                              <td className="py-2 px-2.5 font-semibold text-slate-800">
                                {item.namaWarga || '-'}
                              </td>
                              <td className="py-2 px-2.5 text-slate-600">
                                {item.alamatLingkungan || '-'}
                              </td>
                              <td className="py-2 px-2.5 text-slate-700 leading-relaxed">
                                {item.permasalahan || '-'}
                              </td>
                              {isSuperAdmin && (
                                <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                  {renderForwardPengaduanAction(
                                    item.report,
                                    item.keluhanIndex,
                                    item
                                  )}
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="text-left py-2.5 px-3 font-bold">Nama Posyandu</th>
                      <th className="text-center py-2.5 px-2 font-bold">Wilayah</th>
                      <th className="text-center py-2.5 px-2 font-bold">Lap.</th>
                      <th className="text-center py-2.5 px-2 font-bold">0-2</th>
                      <th className="text-center py-2.5 px-2 font-bold">2-5</th>
                      <th className="text-center py-2.5 px-2 font-bold">6-12</th>
                      <th className="text-center py-2.5 px-2 font-bold">13-18</th>
                      <th className="text-center py-2.5 px-2 font-bold">19-59</th>
                      <th className="text-center py-2.5 px-2 font-bold">60+</th>
                      <th className="text-center py-2.5 px-3 font-bold text-emerald-800">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tahunanLegacyRows.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-8 text-center text-slate-400">
                          Belum ada laporan Posyandu pada tahun {selectedYear}.
                        </td>
                      </tr>
                    ) : (
                      tahunanLegacyRows.map((row, idx) => (
                        <tr key={`${row.nama}_${row.lk}_${idx}`} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-900">{row.nama}</td>
                          <td className="py-2.5 px-2 text-center text-slate-600">{row.lk}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.count}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u02}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u25}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u612}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1318}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u1959}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums">{row.u60}</td>
                          <td className="py-2.5 px-3 text-center tabular-nums font-black text-emerald-700">
                            {row.total}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Sebaran Per Bulan */}
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 mb-2.5">
                Sebaran Laporan Per Bulan — Tahun {selectedYear}
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                {monthlyBreakdown.map((m) => (
                  <button
                    key={m.namaBulan}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(m.monthIndex);
                      setActiveMode('bulanan');
                    }}
                    className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      m.count > 0
                        ? isViewing2027
                          ? 'bg-[#F5F3FF] border-[#DDD6FE] hover:bg-[#EDE9FE]'
                          : 'bg-emerald-50/60 border-emerald-200 hover:bg-emerald-50'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-[11px] font-bold text-slate-700">{m.namaBulan}</div>
                    <div className="text-sm font-black text-slate-900 mt-0.5 tabular-nums">
                      {m.count} lap.
                    </div>
                    <div className="text-[10px] text-slate-500 tabular-nums">
                      {m.totalUsia} jiwa
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL INPUT / EDIT LAPORAN (OTOMATIS FORMAT <= 2026 vs >= 2027)
         ===================================================================== */}
      {isModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
          className="fixed inset-0 z-[120] bg-slate-950/70 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden my-3 flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div
              className={`${
                isForm2027 ? 'bg-[#4C1D95]' : 'bg-emerald-700'
              } text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0`}
            >
              <div className="min-w-0">
                <h3 className="font-black text-base truncate">
                  {isEditing
                    ? isForm2027
                      ? 'Edit Laporan Posyandu ILP 6 SPM'
                      : 'Edit Arsip Posyandu (Format Lama ≤ 2026)'
                    : isForm2027
                    ? 'Input Laporan Posyandu ILP 6 SPM (2027+)'
                    : 'Input Laporan Posyandu (Format Lama ≤ 2026)'}
                </h3>
                <p
                  className={`text-xs truncate ${
                    isForm2027 ? 'text-violet-100' : 'text-emerald-100'
                  }`}
                >
                  {isForm2027
                    ? '6 Kelompok Usia ILP + 6 Bidang SPM (Permendagri 13/2024) · Foto WebP maks. 2 (<120 KB)'
                    : 'Format lama TP-PKK dipertahankan utuh untuk laporan tahun ≤ 2026'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto flex-1">
              {/* 1. Identitas & Tanggal */}
              <div className="space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                  1. Identitas Unit &amp; Tanggal Kegiatan
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Tanggal Pelayanan *
                    </label>
                    <input
                      type="date"
                      required
                      min={isPosyanduIlp ? '2027-01-01' : undefined}
                      value={formTanggal}
                      onChange={(e) => setFormTanggal(e.target.value)}
                      className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white ${formFocusClass}`}
                    />
                  </div>

                  {isForm2027 ? (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Unit Posyandu ILP *
                      </label>
                      <select
                        value={formUnitNomor2027}
                        onChange={(e) => setFormUnitNomor2027(Number(e.target.value))}
                        disabled={isPosyanduIlp}
                        className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs font-bold bg-white disabled:bg-slate-100 ${formFocusClass}`}
                      >
                        {POSYANDU_ILP_UNITS.map((u) => (
                          <option key={u.id} value={u.nomor}>
                            {u.namaPosyandu}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Lingkungan (Format Lama)
                      </label>
                      <select
                        value={formLegacyLingkungan}
                        onChange={(e) => setFormLegacyLingkungan(Number(e.target.value))}
                        disabled={currentUser.role === 'ketua_pkk_lingkungan'}
                        className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white disabled:bg-slate-100 ${formFocusClass}`}
                      >
                        {KETUA_PKK_LINGKUNGAN_ACCOUNTS.map((acc) => (
                          <option key={acc.id} value={acc.nomorLingkungan}>
                            {acc.lingkungan}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Jenis Periode
                    </label>
                    <select
                      value={formPeriode}
                      onChange={(e) => setFormPeriode(e.target.value as PosyanduPeriodeLaporan)}
                      className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white ${formFocusClass}`}
                    >
                      <option value="Harian">Harian / Kegiatan</option>
                      <option value="Bulanan">Bulanan</option>
                      <option value="Tahunan">Tahunan</option>
                      <option value="Sewaktu-waktu">Sewaktu-waktu</option>
                    </select>
                  </div>
                </div>

                {!isForm2027 && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Nama Posyandu Lama *
                    </label>
                    <input
                      type="text"
                      required
                      value={formLegacyPosyanduNama}
                      onChange={(e) => setFormLegacyPosyanduNama(e.target.value)}
                      placeholder="Contoh: POSYANDU CENGKEH"
                      className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white ${formFocusClass}`}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Lokasi / Alamat Kegiatan
                    </label>
                    <input
                      type="text"
                      value={formLokasi}
                      onChange={(e) => setFormLokasi(e.target.value)}
                      placeholder="Contoh: Balai Posyandu / Jl..."
                      className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white ${formFocusClass}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Nama Ketua / Petugas Pelapor
                    </label>
                    <input
                      type="text"
                      value={formNamaPetugas}
                      onChange={(e) => {
                        setPelaporManuallyEdited(true);
                        setFormNamaPetugas(e.target.value);
                      }}
                      placeholder="Nama Ketua Posyandu / Kader"
                      className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white ${formFocusClass}`}
                    />
                    {isForm2027 && (
                      <p className="text-[10px] text-slate-500 mt-1">
                        Otomatis dari Profil Saya (dapat diedit manual jika petugas/kader lain yang melapor).
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Jumlah Kader / Petugas Aktif
                    </label>
                    <input
                      type="text"
                      value={formJumlahKader}
                      onChange={(e) => setFormJumlahKader(e.target.value)}
                      placeholder="Contoh: 5 Kader + 1 Bidan"
                      className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white ${formFocusClass}`}
                    />
                  </div>
                </div>
              </div>

              {/* 2. Section A: 6 Kelompok Usia ILP (always required) */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                    2. {isForm2027 ? '6 Kelompok Usia ILP (Siklus Hidup)' : '6 Kelompok Usia Sasaran'}
                  </div>
                  <span
                    className={`text-xs font-black border px-2.5 py-0.5 rounded-lg tabular-nums ${
                      isForm2027
                        ? 'text-[#5B21B6] bg-[#F5F3FF] border-[#DDD6FE]'
                        : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    }`}
                  >
                    Total: {formTotalUsia} jiwa
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                      0-2 thn (Bayi)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formBayi02}
                      onChange={(e) => setFormBayi02(e.target.value.replace(/^0+(?=\d)/, ''))}
                      className={`w-full p-2 rounded-xl border border-slate-300 text-xs font-bold text-center tabular-nums bg-white ${formFocusClass}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                      2-5 thn (Balita &amp; Apras)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formBalita25}
                      onChange={(e) => setFormBalita25(e.target.value.replace(/^0+(?=\d)/, ''))}
                      className={`w-full p-2 rounded-xl border border-slate-300 text-xs font-bold text-center tabular-nums bg-white ${formFocusClass}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                      6-12 thn (Anak Usia Sekolah)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formAnak612}
                      onChange={(e) => setFormAnak612(e.target.value.replace(/^0+(?=\d)/, ''))}
                      className={`w-full p-2 rounded-xl border border-slate-300 text-xs font-bold text-center tabular-nums bg-white ${formFocusClass}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                      13-18 thn (Remaja)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formRemaja1318}
                      onChange={(e) => setFormRemaja1318(e.target.value.replace(/^0+(?=\d)/, ''))}
                      className={`w-full p-2 rounded-xl border border-slate-300 text-xs font-bold text-center tabular-nums bg-white ${formFocusClass}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                      19-59 thn (Dewasa &amp; Bumil/Nifas)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formDewasa1959}
                      onChange={(e) => setFormDewasa1959(e.target.value.replace(/^0+(?=\d)/, ''))}
                      className={`w-full p-2 rounded-xl border border-slate-300 text-xs font-bold text-center tabular-nums bg-white ${formFocusClass}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                      60+ thn (Lansia &amp; Skrining PTM)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formLansia60}
                      onChange={(e) => setFormLansia60(e.target.value.replace(/^0+(?=\d)/, ''))}
                      className={`w-full p-2 rounded-xl border border-slate-300 text-xs font-bold text-center tabular-nums bg-white ${formFocusClass}`}
                    />
                  </div>
                </div>
              </div>

              {/* 3. Section B: 6 Bidang SPM Multi-Item Keluhan Warga (>= 2027) OR Legacy Layanan (<= 2026) */}
              {isForm2027 ? (
                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                        3. 6 Bidang SPM — Permasalahan / Keluhan Warga
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Catat keluhan warga lintas 6 Bidang SPM (Permendagri No. 13 Tahun 2024). Klik <strong>Tambah</strong> pada bidang terkait bila ada keluhan.
                      </p>
                    </div>
                    <span className="text-[11px] font-black px-2.5 py-1 rounded-lg border tabular-nums bg-[#F5F3FF] border-[#DDD6FE] text-[#5B21B6]">
                      Total: {validKeluhanFormCount} keluhan
                    </span>
                  </div>

                  <div className="space-y-2">
                    {KELUHAN_SPM_BIDANG_OPTIONS.map((bidang, bidangIdx) => {
                      const bidangItems = formKeluhanSpm.filter((item) => item.bidang === bidang);
                      const hasItems = bidangItems.length > 0;

                      return (
                        <div
                          key={bidang}
                          className={`rounded-xl border transition-colors ${
                            hasItems
                              ? 'border-[#DDD6FE] bg-white'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div
                            className={`px-3 py-2 flex items-center justify-between gap-2 border-b rounded-t-xl ${
                              hasItems
                                ? 'bg-[#F5F3FF] border-[#DDD6FE]'
                                : 'bg-slate-50/80 border-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-extrabold text-slate-800 truncate">
                                {bidangIdx + 1}. {bidang}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border tabular-nums shrink-0 bg-[#F5F3FF] border-[#DDD6FE] text-[#5B21B6]">
                                {bidangItems.length} keluhan
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddKeluhanSpm(bidang)}
                              className="px-2.5 py-1 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-bold flex items-center gap-1 shadow-xs cursor-pointer shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Tambah</span>
                            </button>
                          </div>

                          {!hasItems ? (
                            <div className="px-3 py-1.5 text-[11px] text-slate-400">
                              Tidak ada keluhan
                            </div>
                          ) : (
                            <div className="p-2.5 space-y-2.5 bg-white rounded-b-xl">
                              {bidangItems.map((item, idx) => (
                                <div
                                  key={item.id}
                                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80">
                                    <span className="text-[11px] font-black text-slate-700">
                                      {bidang} · Keluhan #{idx + 1}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveKeluhanSpm(item.id)}
                                      className="px-2 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Hapus</span>
                                    </button>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-700 mb-1">
                                        Nama Warga
                                      </label>
                                      <input
                                        type="text"
                                        value={item.namaWarga}
                                        onChange={(e) =>
                                          handleUpdateKeluhanSpm(
                                            item.id,
                                            'namaWarga',
                                            e.target.value
                                          )
                                        }
                                        placeholder="Contoh: Ibu Sari Br. Sembiring"
                                        className={`w-full p-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 ${formFocusClass}`}
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold text-slate-700 mb-1">
                                        Alamat / Lingkungan
                                      </label>
                                      <input
                                        type="text"
                                        value={item.alamatLingkungan}
                                        onChange={(e) =>
                                          handleUpdateKeluhanSpm(
                                            item.id,
                                            'alamatLingkungan',
                                            e.target.value
                                          )
                                        }
                                        placeholder="Jl. Kopi Raya No. 14, Lingkungan XII"
                                        className={`w-full p-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 ${formFocusClass}`}
                                      />
                                    </div>
                                  </div>

                                  <div>
                                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                                      Permasalahan / Keluhan
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={item.permasalahan}
                                      onChange={(e) =>
                                        handleUpdateKeluhanSpm(
                                          item.id,
                                          'permasalahan',
                                          e.target.value
                                        )
                                      }
                                      placeholder="Uraikan permasalahan atau keluhan warga secara singkat dan jelas..."
                                      className={`w-full p-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 ${formFocusClass}`}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Rujukan Kesehatan Opsional */}
                  <div className="max-w-xs pt-1">
                    <label className="block text-[10px] font-bold text-slate-700 mb-1">
                      Jumlah Rujukan ke Pustu / Puskesmas (Opsional)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formJumlahRujukan}
                      onChange={(e) =>
                        setFormJumlahRujukan(e.target.value.replace(/^0+(?=\d)/, ''))
                      }
                      className={`w-full p-2 rounded-xl border border-slate-300 text-xs font-bold tabular-nums bg-white ${formFocusClass}`}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 pt-3 border-t border-slate-200">
                  <div className="text-xs font-black uppercase tracking-wider text-slate-500">
                    3. Jenis Layanan Posyandu (Format Lama)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {LEGACY_LAYANAN_OPTIONS.map((opt) => {
                      const active = formLegacyLayanan.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setFormLegacyLayanan((prev) =>
                              active ? prev.filter((x) => x !== opt) : [...prev, opt]
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. Catatan dan Kendala & Dokumentasi Foto (Maks. 2 Foto WebP < 120 KB) */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                {isForm2027 ? (
                  <>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          4. Catatan dan Kendala (Ringkasan Otomatis 6 Bidang SPM)
                        </label>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F5F3FF] text-[#5B21B6] border border-[#DDD6FE]">
                          Otomatis Diperbarui
                        </span>
                      </div>
                      <div className="w-full p-3 rounded-xl border border-[#DDD6FE] bg-[#F5F3FF]/70 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                        {autoCatatanKendala}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Keterangan Tambahan Kegiatan (Opsional)
                      </label>
                      <textarea
                        rows={2}
                        value={formKeterangan}
                        onChange={(e) => setFormKeterangan(e.target.value)}
                        placeholder="Catatan umum tambahan di luar keluhan 6 Bidang SPM (opsional)..."
                        className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white ${formFocusClass}`}
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Catatan / Kendala / Tindak Lanjut Kegiatan
                    </label>
                    <textarea
                      rows={2}
                      value={formKeterangan}
                      onChange={(e) => setFormKeterangan(e.target.value)}
                      placeholder="Keterangan tambahan kegiatan Posyandu..."
                      className={`w-full p-2.5 rounded-xl border border-slate-300 text-xs bg-white ${formFocusClass}`}
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-[11px] font-bold text-slate-700">
                      Dokumentasi Foto Kegiatan (Maks. 2 Foto · Otomatis WebP &lt; 120 KB)
                    </label>
                    <span className="text-[11px] font-bold text-slate-500">
                      {formFotos.length} / 2 foto
                    </span>
                  </div>

                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />

                  <div className="grid grid-cols-2 gap-3">
                    {formFotos.map((f, idx) => (
                      <div
                        key={f.id || idx}
                        className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 h-32"
                      >
                        <img
                          src={resolveFotoThumbUrl(f)}
                          alt={`Foto ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
                          title="Hapus Foto"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        {typeof f.sizeKb === 'number' && (
                          <span className="absolute bottom-1.5 left-1.5 text-[10px] font-bold bg-black/70 text-white px-2 py-0.5 rounded-md">
                            {f.sizeKb.toFixed(0)} KB WebP
                          </span>
                        )}
                      </div>
                    ))}

                    {formFotos.length < 2 && (
                      <button
                        type="button"
                        disabled={isCompressingPhoto}
                        onClick={() => photoInputRef.current?.click()}
                        className={`h-32 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center gap-1.5 text-slate-600 cursor-pointer transition-colors disabled:opacity-60 ${
                          isForm2027
                            ? 'hover:border-[#5B21B6] hover:bg-[#F5F3FF]/60'
                            : 'hover:border-emerald-500 hover:bg-emerald-50/40'
                        }`}
                      >
                        {isCompressingPhoto ? (
                          <>
                            <Loader2
                              className={`w-5 h-5 animate-spin ${
                                isForm2027 ? 'text-[#5B21B6]' : 'text-emerald-600'
                              }`}
                            />
                            <span className="text-[11px] font-bold">Mengompres WebP...</span>
                          </>
                        ) : (
                          <>
                            <Camera
                              className={`w-5 h-5 ${
                                isForm2027 ? 'text-[#5B21B6]' : 'text-emerald-600'
                              }`}
                            />
                            <span className="text-[11px] font-bold">Tambah Foto Kegiatan</span>
                            <span className="text-[10px] text-slate-400">Kompres otomatis &lt; 120 KB</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {photoError && (
                    <div className="mt-1.5 text-[11px] text-rose-600 font-semibold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>{photoError}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Submit Footer */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressingPhoto}
                  className={`px-5 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60 ${
                    isForm2027
                      ? 'bg-[#5B21B6] hover:bg-[#4C1D95]'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isEditing ? 'Simpan Perubahan' : 'Simpan Laporan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL PRATINJAU & CETAK PDF LAPORAN TUNGGAL (AUTO <=2026 / >=2027)
         ===================================================================== */}
      {selectedPrintReport && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPrintReport(null);
          }}
          className="fixed inset-0 z-[130] bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
        >
          <div className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]">
            <div className="bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-sm font-black truncate">
                  Pratinjau Dokumen A4 — {resolvePosyanduUnitName(selectedPrintReport)}
                </div>
                <div className="text-[11px] text-slate-300">
                  {isPosyanduFormat2027(selectedPrintReport)
                    ? 'Template Resmi 2027+ · Posyandu ILP 6 SPM'
                    : 'Template Resmi Format Lama (≤ 2026) · TP-PKK Kelurahan Mangga'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printOfficialDocument(
                      'posyandu-single-print-doc',
                      `Laporan ${resolvePosyanduUnitName(selectedPrintReport)}`
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak</span>
                </button>
                <button
                  type="button"
                  disabled={isGeneratingPdf}
                  onClick={handleDownloadSinglePdf}
                  className={`px-3 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    isPosyanduFormat2027(selectedPrintReport)
                      ? 'bg-[#5B21B6] hover:bg-[#4C1D95]'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Unduh PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPrintReport(null)}
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isSuperAdmin &&
              isPosyanduFormat2027(selectedPrintReport) &&
              normalizeKeluhanSpm(selectedPrintReport).length > 0 && (
                <div className="px-4 py-3 bg-[#F5F3FF] border-b border-[#DDD6FE] space-y-2 shrink-0 max-h-48 overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#4C1D95]">
                      Tindak Lanjut Keluhan 6 Bidang SPM → Antrean Pengaduan (Khusus Lurah)
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-[#DDD6FE] text-[#5B21B6]">
                      {normalizeKeluhanSpm(selectedPrintReport).length} keluhan
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {normalizeKeluhanSpm(selectedPrintReport).map((kItem, kIdx) => (
                      <div
                        key={`detail_modal_${selectedPrintReport.id}_${kItem.id}_${kIdx}`}
                        className="bg-white rounded-xl border border-[#DDD6FE] px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-[#F5F3FF] text-[#5B21B6] border border-[#DDD6FE] text-[10px] font-bold">
                              {kItem.bidang}
                            </span>
                            <span className="text-xs font-bold text-slate-900">
                              {kItem.namaWarga || 'Warga'}
                            </span>
                            {kItem.alamatLingkungan && (
                              <span className="text-[11px] text-slate-500">
                                · {kItem.alamatLingkungan}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-700 leading-snug">
                            {kItem.permasalahan || '-'}
                          </p>
                        </div>
                        <div className="shrink-0">
                          {renderForwardPengaduanAction(selectedPrintReport, kIdx, kItem)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            <div className="p-4 bg-slate-200 overflow-auto flex-1">
              {isLoadingPrintReport ? (
                <div className="py-12 text-center text-slate-600 text-xs font-bold">
                  <Loader2
                    className={`w-6 h-6 animate-spin mx-auto mb-2 ${
                      isPosyanduFormat2027(selectedPrintReport)
                        ? 'text-[#5B21B6]'
                        : 'text-emerald-600'
                    }`}
                  />
                  Memuat dokumentasi lengkap...
                </div>
              ) : (
                <PosyanduSinglePrintDocument
                  report={selectedPrintReport}
                  elementId="posyandu-single-print-doc"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL PRATINJAU & CETAK PDF REKAP BULANAN / TAHUNAN
         ===================================================================== */}
      {isRecapPrintOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsRecapPrintOpen(false);
          }}
          className="fixed inset-0 z-[130] bg-slate-950/75 flex items-center justify-center p-2 sm:p-4"
        >
          <div className="bg-white rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[94vh]">
            <div className="bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-sm font-black truncate">
                  Cetak Rekapitulasi {recapPrintMode === 'bulanan' ? `Bulan ${BULAN_INDO[selectedMonth - 1]}` : 'Tahunan'}{' '}
                  {selectedYear}
                </div>
                <div className="text-[11px] text-slate-300">
                  {selectedYear >= 2027
                    ? 'Format Resmi 2027+ · 10 Unit Posyandu Mangga I–X & 6 Bidang SPM'
                    : 'Format Resmi Lama (≤ 2026) · TP-PKK Kelurahan Mangga'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printOfficialDocument(
                      'posyandu-recap-print-doc',
                      `Rekap Posyandu ${recapPrintMode} ${selectedYear}`
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak</span>
                </button>
                <button
                  type="button"
                  disabled={isGeneratingPdf}
                  onClick={handleDownloadRecapPdf}
                  className={`px-3 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    selectedYear >= 2027
                      ? 'bg-[#5B21B6] hover:bg-[#4C1D95]'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Unduh PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsRecapPrintOpen(false)}
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-rose-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-200 overflow-auto flex-1">
              <PosyanduRecapPrintDocument
                reports={recapModalDataset}
                selectedYear={selectedYear}
                recapMode={recapPrintMode}
                selectedMonth={selectedMonth}
                filterUnitLabel={filterUnitLabelForRecap}
                filterBidangSpm={isViewing2027 ? filterBidangSpm : 'ALL'}
                elementId="posyandu-recap-print-doc"
              />
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Foto */}
      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-[140] bg-black/90 flex items-center justify-center p-4 cursor-pointer"
        >
          <button
            type="button"
            onClick={() => setPreviewPhotoUrl(null)}
            className="fixed top-4 right-4 z-10 px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-full shadow-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Tutup</span>
          </button>
          <img
            src={previewPhotoUrl}
            alt="Dokumentasi Kegiatan Posyandu"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[84vh] object-contain rounded-2xl shadow-2xl border border-white/20 cursor-default"
          />
        </div>
      )}
    </div>
  );
};
