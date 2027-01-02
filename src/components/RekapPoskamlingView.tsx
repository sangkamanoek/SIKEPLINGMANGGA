import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { kirimNotifTelegram } from '../utils/notifTelegram';
import {
  Shield,
  Calendar,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  BarChart3,
  Grid2x2,
  Table2,
  Eye,
  MessageCircle,
  X,
  Clock,
  AlertTriangle,
  PencilLine,
  Upload,
  Trash2,
  Loader2,
  Save,
  Camera,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { LaporanPoskamlingItem, StatusKondisiPoskamling } from '../types';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from '../lib/firebase';
import {
  POSKAMLING_COLLECTION,
  POSKAMLING_UPDATED_EVENT,
  buildPoskamlingDocId,
  compressPoskamlingPhotoToWebp,
  formatWaktuWib,
} from '../lib/poskamlingService';
import {
  KEPLING_ACCOUNTS,
  ROMAN_NUMERALS,
  getEffectiveProfile,
} from '../data/keplingList';
import { KONTAK_WA_KEPLING } from '../constants/kontakKepling';
import { formatTanggalIndonesia, getTodayLocalIso } from '../lib/formatter';
import { LollipopBarShape } from './LollipopBarShape';

type RekapTabType = 'hari_ini' | 'bulanan' | 'grafik';

const BULAN_OPTIONS = [
  { value: '01', label: 'Januari' },
  { value: '02', label: 'Februari' },
  { value: '03', label: 'Maret' },
  { value: '04', label: 'April' },
  { value: '05', label: 'Mei' },
  { value: '06', label: 'Juni' },
  { value: '07', label: 'Juli' },
  { value: '08', label: 'Agustus' },
  { value: '09', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
];

const getDaysInMonth = (year: number, monthIndex1Based: number): number => {
  return new Date(year, monthIndex1Based, 0).getDate();
};

const getComplianceColor = (persen: number): string => {
  if (persen >= 80) return '#059669'; // Emerald
  if (persen >= 50) return '#D97706'; // Amber
  return '#E11D48'; // Rose
};

// Stale-while-revalidate in-memory & localStorage caches (keyed by filter & year/month/date)
const poskamlingMonthMemCache = new Map<string, LaporanPoskamlingItem[]>();
const poskamlingDayMemCache = new Map<string, LaporanPoskamlingItem[]>();
const MONTH_CACHE_PREFIX = 'simangga_rekap_poskamling_month_v1_';
const DAY_CACHE_PREFIX = 'simangga_rekap_poskamling_day_v1_';
const FETCH_TIMEOUT_MS = 12000;

const normalizePoskamlingDoc = (
  id: string,
  raw: Record<string, any>
): LaporanPoskamlingItem => {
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
  const inputManualLurah =
    raw.inputManualLurah === true ||
    (typeof raw.sumberInput === 'string' &&
      raw.sumberInput.trim().toLowerCase() === 'manual_lurah') ||
    diinputOleh.toLowerCase() === 'lurah';
  const sumberInput: 'kepling' | 'manual_lurah' = inputManualLurah
    ? 'manual_lurah'
    : 'kepling';

  return {
    id,
    tanggal,
    bulan,
    lingkungan,
    namaKepling: typeof raw.namaKepling === 'string' ? raw.namaKepling : '',
    jamRonda: typeof raw.jamRonda === 'string' ? raw.jamRonda : '',
    catatan: typeof raw.catatan === 'string' ? raw.catatan : '',
    statusKondisi:
      raw.statusKondisi === 'Ada Catatan'
        ? 'Ada Catatan'
        : 'Terlaksana, Aman & Kondusif',
    foto: typeof raw.foto === 'string' ? raw.foto : '',
    waktuKirim: typeof raw.waktuKirim === 'string' ? raw.waktuKirim : '',
    ...(diinputOleh ? { diinputOleh } : {}),
    inputManualLurah,
    sumberInput,
  };
};

const readPoskamlingCache = (
  memMap: Map<string, LaporanPoskamlingItem[]>,
  storageKey: string,
  key: string
): LaporanPoskamlingItem[] | null => {
  if (memMap.has(key)) {
    return memMap.get(key) || [];
  }
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memMap.set(key, parsed);
      return parsed;
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia atau rusak
  }
  return null;
};

const writePoskamlingCache = (
  memMap: Map<string, LaporanPoskamlingItem[]>,
  storageKey: string,
  key: string,
  items: LaporanPoskamlingItem[]
) => {
  memMap.set(key, items);
  try {
    localStorage.setItem(storageKey, JSON.stringify(items));
  } catch {
    // Fallback jika ukuran base64 foto melebihi kuota localStorage
    try {
      const compact = items.map((it) => ({ ...it, foto: '' }));
      localStorage.setItem(storageKey, JSON.stringify(compact));
    } catch {
      // Abaikan jika kuota penuh
    }
  }
};

const withFetchTimeout = <T,>(promise: Promise<T>, ms = FETCH_TIMEOUT_MS): Promise<T> => {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Permintaan data melewati batas waktu. Periksa koneksi lalu coba lagi.'));
    }, ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
};

// Single-field where query + client-side sort (tanpa composite index)
const queryPoskamlingByField = async (
  field: 'bulan' | 'tanggal',
  value: string
): Promise<LaporanPoskamlingItem[]> => {
  if (!db) {
    throw new Error('Koneksi database belum siap.');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Batas penggunaan harian sementara tercapai. Silakan coba lagi nanti.');
  }
  const q = query(collection(db, POSKAMLING_COLLECTION), where(field, '==', value.trim()));
  const snap = await withFetchTimeout(getDocs(q));
  const list: LaporanPoskamlingItem[] = [];
  snap.forEach((docSnap) => {
    list.push(normalizePoskamlingDoc(docSnap.id, docSnap.data() as Record<string, any>));
  });
  return field === 'bulan'
    ? list.sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.lingkungan - b.lingkungan)
    : list.sort((a, b) => a.lingkungan - b.lingkungan);
};

export const RekapPoskamlingView: React.FC<{
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}> = ({ onShowToast }) => {
  const hariIni = useMemo(() => getTodayLocalIso(), []);
  const defaultYear = hariIni.slice(0, 4);
  const defaultMonth = hariIni.slice(5, 7);

  const [selectedDate, setSelectedDate] = useState<string>(hariIni);
  const [selectedYear, setSelectedYear] = useState<string>(defaultYear);
  const [selectedMonthNum, setSelectedMonthNum] = useState<string>(defaultMonth);
  const [activeSubTab, setActiveSubTab] = useState<RekapTabType>('hari_ini');

  const initialMonthPrefix = `${defaultYear}-${defaultMonth}`;
  const initialCachedMonth = useMemo(
    () =>
      readPoskamlingCache(
        poskamlingMonthMemCache,
        `${MONTH_CACHE_PREFIX}${initialMonthPrefix}`,
        initialMonthPrefix
      ),
    [initialMonthPrefix]
  );

  const [monthReports, setMonthReports] = useState<LaporanPoskamlingItem[]>(
    () => initialCachedMonth ?? []
  );
  const [dailyReportsExtra, setDailyReportsExtra] = useState<LaporanPoskamlingItem[] | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => initialCachedMonth === null);
  const [isRevalidating, setIsRevalidating] = useState<boolean>(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(() => initialCachedMonth !== null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [selectedPreview, setSelectedPreview] = useState<LaporanPoskamlingItem | null>(null);
  const fetchSeqRef = useRef<number>(0);

  // State Modal Isi Manual (Khusus Lurah / super_admin)
  const [manualTarget, setManualTarget] = useState<{
    nomor: number;
    roman: string;
    lingkunganLabel: string;
    namaKepling: string;
  } | null>(null);
  const [manualJamRonda, setManualJamRonda] = useState<string>('');
  const [manualStatusKondisi, setManualStatusKondisi] =
    useState<StatusKondisiPoskamling>('Terlaksana, Aman & Kondusif');
  const [manualCatatan, setManualCatatan] = useState<string>('');
  const [manualFoto, setManualFoto] = useState<string>('');
  const [manualFotoSizeKb, setManualFotoSizeKb] = useState<number>(0);
  const [isCompressingManualPhoto, setIsCompressingManualPhoto] = useState<boolean>(false);
  const [isSavingManual, setIsSavingManual] = useState<boolean>(false);
  const [manualError, setManualError] = useState<string>('');
  const manualFileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedMonthPrefix = `${selectedYear}-${selectedMonthNum}`;

  const yearOptions = useMemo(() => {
    const curY = Number(defaultYear) || 2026;
    const set = new Set<number>([curY - 1, curY, curY + 1]);
    return Array.from(set).sort((a, b) => b - a).map(String);
  }, [defaultYear]);

  // Daftar 24 Kepling efektif beserta nomor WA resmi
  const keplingRows = useMemo(() => {
    return KEPLING_ACCOUNTS.map((acc) => {
      const eff = getEffectiveProfile(acc);
      const nomor = acc.nomorLingkungan || 1;
      const roman = ROMAN_NUMERALS[nomor - 1] || String(nomor);
      const wa = KONTAK_WA_KEPLING[nomor]?.wa || '';
      return {
        nomor,
        roman,
        lingkunganLabel: `Lingkungan ${roman}`,
        shortLabel: `Lk. ${roman}`,
        namaKepling: eff.nama || acc.nama,
        wa,
      };
    });
  }, []);

  const loadData = useCallback(
    async (forceManualRefresh = false) => {
      const reqId = ++fetchSeqRef.current;
      const needsExtraDay = selectedDate.slice(0, 7) !== selectedMonthPrefix;
      const monthStorageKey = `${MONTH_CACHE_PREFIX}${selectedMonthPrefix}`;
      const dayStorageKey = `${DAY_CACHE_PREFIX}${selectedDate}`;

      const cachedMonth = readPoskamlingCache(
        poskamlingMonthMemCache,
        monthStorageKey,
        selectedMonthPrefix
      );
      const cachedDay = needsExtraDay
        ? readPoskamlingCache(poskamlingDayMemCache, dayStorageKey, selectedDate)
        : null;

      const hasUsableCache =
        cachedMonth !== null && (!needsExtraDay || cachedDay !== null);

      if (hasUsableCache) {
        setMonthReports(cachedMonth);
        setDailyReportsExtra(needsExtraDay ? cachedDay : null);
        setHasLoadedOnce(true);
        setIsLoading(false);
        setIsRevalidating(true);
      } else {
        setIsLoading(true);
        setIsRevalidating(false);
      }

      if (forceManualRefresh) {
        setIsRevalidating(true);
      }
      setErrorMsg('');

      try {
        const bulanList = await queryPoskamlingByField('bulan', selectedMonthPrefix);
        writePoskamlingCache(
          poskamlingMonthMemCache,
          monthStorageKey,
          selectedMonthPrefix,
          bulanList
        );

        let dayList: LaporanPoskamlingItem[] | null = null;
        if (needsExtraDay) {
          dayList = await queryPoskamlingByField('tanggal', selectedDate);
          writePoskamlingCache(poskamlingDayMemCache, dayStorageKey, selectedDate, dayList);
        }

        if (reqId === fetchSeqRef.current) {
          setMonthReports(bulanList);
          setDailyReportsExtra(dayList);
          setHasLoadedOnce(true);
        }
      } catch (err: any) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        if (reqId === fetchSeqRef.current) {
          setErrorMsg(
            err?.message ||
              'Gagal memuat data laporan Poskamling. Silakan coba muat ulang.'
          );
        }
      } finally {
        if (reqId === fetchSeqRef.current) {
          setIsLoading(false);
          setIsRevalidating(false);
        }
      }
    },
    [selectedMonthPrefix, selectedDate]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Sinkronkan filter bulan/tahun ketika date picker dipindahkan ke bulan lain
  const handleDateChange = (newDate: string) => {
    if (!newDate) return;
    setSelectedDate(newDate);
    const y = newDate.slice(0, 4);
    const m = newDate.slice(5, 7);
    if (y && m) {
      setSelectedYear(y);
      setSelectedMonthNum(m);
    }
  };

  // Map laporan untuk tanggal terpilih (key = nomor lingkungan 1..24)
  const dailyReportMap = useMemo(() => {
    const source =
      dailyReportsExtra !== null
        ? dailyReportsExtra
        : monthReports.filter((r) => r.tanggal === selectedDate);
    const map = new Map<number, LaporanPoskamlingItem>();
    source.forEach((r) => {
      map.set(r.lingkungan, r);
    });
    return map;
  }, [dailyReportsExtra, monthReports, selectedDate]);

  // Map laporan bulanan: key `${lingkungan}_${dayNumber}`
  const monthlyMatrixMap = useMemo(() => {
    const map = new Map<string, LaporanPoskamlingItem>();
    monthReports.forEach((r) => {
      const dayNum = Number(r.tanggal.slice(8, 10));
      if (dayNum >= 1 && dayNum <= 31) {
        map.set(`${r.lingkungan}_${dayNum}`, r);
      }
    });
    return map;
  }, [monthReports]);

  // Hitung hari berjalan dalam bulan terpilih (untuk persentase kepatuhan)
  const { daysInSelectedMonth, elapsedDaysInMonth } = useMemo(() => {
    const y = Number(selectedYear);
    const m = Number(selectedMonthNum);
    const totalDays = getDaysInMonth(y, m);
    const todayMonth = hariIni.slice(0, 7);
    if (selectedMonthPrefix < todayMonth) {
      return { daysInSelectedMonth: totalDays, elapsedDaysInMonth: totalDays };
    }
    if (selectedMonthPrefix > todayMonth) {
      return { daysInSelectedMonth: totalDays, elapsedDaysInMonth: 0 };
    }
    const todayDay = Math.min(totalDays, Number(hariIni.slice(8, 10)) || 1);
    return { daysInSelectedMonth: totalDays, elapsedDaysInMonth: todayDay };
  }, [selectedYear, selectedMonthNum, selectedMonthPrefix, hariIni]);

  // Statistik bulanan per 24 lingkungan
  const monthlySummaryByKepling = useMemo(() => {
    return keplingRows.map((row) => {
      let totalHari = 0;
      for (let d = 1; d <= daysInSelectedMonth; d++) {
        if (monthlyMatrixMap.has(`${row.nomor}_${d}`)) {
          totalHari += 1;
        }
      }
      const persen =
        elapsedDaysInMonth > 0
          ? Math.min(100, Math.round((totalHari / elapsedDaysInMonth) * 1000) / 10)
          : 0;
      return {
        ...row,
        totalHari,
        elapsedDays: elapsedDaysInMonth,
        persen,
        color: getComplianceColor(persen),
      };
    });
  }, [keplingRows, daysInSelectedMonth, elapsedDaysInMonth, monthlyMatrixMap]);

  // Urutan grafik: dari % tertinggi ke terendah
  const chartDataSorted = useMemo(() => {
    return [...monthlySummaryByKepling].sort(
      (a, b) => b.persen - a.persen || b.totalHari - a.totalHari || a.nomor - b.nomor
    );
  }, [monthlySummaryByKepling]);

  // 3 KPI ringkas
  const sudahLaporCount = dailyReportMap.size;
  const belumLaporCount = Math.max(0, 24 - sudahLaporCount);
  const rataRataKepatuhanBulan = useMemo(() => {
    if (monthlySummaryByKepling.length === 0) return 0;
    const sum = monthlySummaryByKepling.reduce((acc, item) => acc + item.persen, 0);
    return Math.round((sum / monthlySummaryByKepling.length) * 10) / 10;
  }, [monthlySummaryByKepling]);

  const selectedMonthLabel = useMemo(() => {
    const mName =
      BULAN_OPTIONS.find((m) => m.value === selectedMonthNum)?.label || selectedMonthNum;
    return `${mName} ${selectedYear}`;
  }, [selectedMonthNum, selectedYear]);

  // Ekspor CSV (UTF-8 BOM)
  const handleDownloadCsv = () => {
    const headers = [
      'No',
      'Lingkungan',
      'Nama Kepling',
      `Status (${selectedDate})`,
      'Jam Kirim',
      'Jam Ronda',
      'Kondisi',
      ...Array.from({ length: 31 }, (_, idx) => `Tgl ${idx + 1}`),
      `Total Hari (${selectedMonthLabel})`,
      'Kepatuhan (%)',
    ];

    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const rows = monthlySummaryByKepling.map((row) => {
      const todayItem = dailyReportMap.get(row.nomor);
      const dayCells = Array.from({ length: 31 }, (_, idx) => {
        const d = idx + 1;
        if (d > daysInSelectedMonth) return '-';
        const cellDate = `${selectedMonthPrefix}-${String(d).padStart(2, '0')}`;
        if (cellDate > hariIni) return '-';
        return monthlyMatrixMap.has(`${row.nomor}_${d}`) ? 'V' : 'X';
      });
      return [
        row.nomor,
        row.lingkunganLabel,
        row.namaKepling,
        todayItem ? 'Sudah Lapor' : 'Belum Lapor',
        todayItem ? formatWaktuWib(todayItem.waktuKirim) : '-',
        todayItem?.jamRonda || '-',
        todayItem
          ? todayItem.statusKondisi === 'Ada Catatan'
            ? 'Ada Catatan'
            : 'Terlaksana, Aman & Kondusif'
          : '-',
        ...dayCells,
        row.totalHari,
        `${row.persen}%`,
      ]
        .map(escapeCsv)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Rekap_Poskamling_${selectedMonthPrefix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowToast?.(`File Rekap_Poskamling_${selectedMonthPrefix}.csv berhasil diunduh.`, 'success');
  };

  const buildWaReminderHref = (wa: string, roman: string, namaKepling: string) => {
    const cleanWa = wa.replace(/\D/g, '');
    const tglLabel = formatTanggalIndonesia(selectedDate);
    const text = `Kepada ${namaKepling} (Kepala Lingkungan ${roman}), agar segera melaporkan Laporan Poskamling Harian tanggal ${tglLabel} melalui Aplikasi SI-MANGGA dan WA Grup. Ketidakpatuhan terhadap tugas dan kewajiban akan dikenakan sanksi disiplin sesuai ketentuan yang berlaku. Terima kasih.`;
    return `https://wa.me/${cleanWa}?text=${encodeURIComponent(text)}`;
  };

  const openManualModal = (row: {
    nomor: number;
    roman: string;
    lingkunganLabel: string;
    namaKepling: string;
  }) => {
    setManualTarget(row);
    setManualJamRonda('');
    setManualStatusKondisi('Terlaksana, Aman & Kondusif');
    setManualCatatan('');
    setManualFoto('');
    setManualFotoSizeKb(0);
    setManualError('');
    if (manualFileInputRef.current) {
      manualFileInputRef.current.value = '';
    }
  };

  const closeManualModal = () => {
    if (isSavingManual) return;
    setManualTarget(null);
    setManualError('');
  };

  useEffect(() => {
    if (!manualTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingManual) {
        setManualTarget(null);
        setManualError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [manualTarget, isSavingManual]);

  const processManualImageBlob = useCallback(async (fileOrBlob: File | Blob) => {
    setManualError('');
    setIsCompressingManualPhoto(true);
    try {
      const { dataUrl, sizeKb } = await compressPoskamlingPhotoToWebp(fileOrBlob, 119);
      setManualFoto(dataUrl || '');
      setManualFotoSizeKb(sizeKb || 0);
    } catch (err: any) {
      setManualError(err?.message || 'Gagal mengompres foto kegiatan.');
    } finally {
      setIsCompressingManualPhoto(false);
      if (manualFileInputRef.current) {
        manualFileInputRef.current.value = '';
      }
    }
  }, []);

  useEffect(() => {
    if (!manualTarget) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isSavingManual || isCompressingManualPhoto) return;
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      let imageFile: File | null = null;
      if (clipboardData.items && clipboardData.items.length > 0) {
        for (let i = 0; i < clipboardData.items.length; i++) {
          const item = clipboardData.items[i];
          if (item.type && item.type.startsWith('image/')) {
            imageFile = item.getAsFile();
            if (imageFile) break;
          }
        }
      }
      if (!imageFile && clipboardData.files && clipboardData.files.length > 0) {
        for (let i = 0; i < clipboardData.files.length; i++) {
          const f = clipboardData.files[i];
          if (f.type && f.type.startsWith('image/')) {
            imageFile = f;
            break;
          }
        }
      }

      if (imageFile) {
        e.preventDefault();
        processManualImageBlob(imageFile);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [manualTarget, isSavingManual, isCompressingManualPhoto, processManualImageBlob]);

  const handleManualPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processManualImageBlob(file);
  };

  const handleRemoveManualPhoto = () => {
    setManualFoto('');
    setManualFotoSizeKb(0);
    if (manualFileInputRef.current) {
      manualFileInputRef.current.value = '';
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTarget || isSavingManual) return;

    if (!db) {
      setManualError('Koneksi database belum siap.');
      return;
    }
    if (isFirestoreQuotaCooldownActive()) {
      setManualError(
        'Batas penggunaan harian sementara tercapai. Silakan coba beberapa menit lagi.'
      );
      return;
    }

    const tanggal = String(selectedDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      setManualError('Format tanggal pantauan tidak valid.');
      return;
    }

    const safeFoto = typeof manualFoto === 'string' ? manualFoto.trim() : '';
    if (safeFoto) {
      const base64Body = safeFoto.includes(',') ? safeFoto.split(',')[1] || '' : safeFoto;
      const estimatedBytes = Math.ceil((base64Body.length * 3) / 4);
      if (estimatedBytes > 120 * 1024) {
        setManualError(
          'Ukuran foto melebihi batas 120 KB WebP. Silakan hapus lalu pilih ulang foto.'
        );
        return;
      }
    }

    const nomorLingkungan = Math.max(
      1,
      Math.min(24, Math.floor(Number(manualTarget.nomor) || 1))
    );
    const bulan = tanggal.slice(0, 7);
    const docId = buildPoskamlingDocId(tanggal, nomorLingkungan);
    const waktuKirim = new Date().toISOString();

    const statusKondisi: StatusKondisiPoskamling =
      manualStatusKondisi === 'Ada Catatan'
        ? 'Ada Catatan'
        : 'Terlaksana, Aman & Kondusif';

    const payload = sanitizeFirestorePayload({
      tanggal,
      bulan,
      lingkungan: nomorLingkungan,
      namaKepling: String(manualTarget.namaKepling || '').trim(),
      jamRonda: String(manualJamRonda || '').trim(),
      catatan: String(manualCatatan || '').trim(),
      statusKondisi,
      foto: safeFoto,
      waktuKirim,
      diinputOleh: 'Lurah',
      inputManualLurah: true,
      sumberInput: 'manual_lurah',
    });

    setManualError('');
    setIsSavingManual(true);
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    try {
      const savePromise = setDoc(doc(db, POSKAMLING_COLLECTION, docId), payload, {
        merge: true,
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(
            new Error('Koneksi ke server terlalu lama. Periksa jaringan lalu coba lagi.')
          );
        }, 15_000);
      });
      await Promise.race([savePromise, timeoutPromise]);

      const ringkasanManualParts = [`[${tanggal}] Kondisi: ${statusKondisi}`];
      if (payload.jamRonda) ringkasanManualParts.push(`Jam ronda: ${payload.jamRonda}`);
      if (payload.catatan) ringkasanManualParts.push(payload.catatan);
      kirimNotifTelegram({
        judul: '🛡️ Laporan Poskamling (Input Manual Lurah)',
        pengirim: `Lurah (untuk ${payload.namaKepling || manualTarget.lingkunganLabel})`,
        lingkungan: manualTarget.lingkunganLabel,
        kategori: statusKondisi,
        ringkasan: ringkasanManualParts.join(' | '),
      });

      const savedItem: LaporanPoskamlingItem = {
        id: docId,
        tanggal: payload.tanggal,
        bulan: payload.bulan,
        lingkungan: payload.lingkungan,
        namaKepling: payload.namaKepling,
        jamRonda: payload.jamRonda,
        catatan: payload.catatan,
        statusKondisi,
        foto: payload.foto,
        waktuKirim: payload.waktuKirim,
        diinputOleh: 'Lurah',
        inputManualLurah: true,
        sumberInput: 'manual_lurah',
      };

      // Perbarui state lokal & cache SWR seketika agar tab Hari Ini, KPI ringkasan, Rekap Bulanan, & Grafik Kepatuhan langsung sinkron
      if (savedItem.bulan === selectedMonthPrefix) {
        setMonthReports((prev) => {
          const filtered = prev.filter((item) => item.id !== savedItem.id);
          const nextList = [...filtered, savedItem].sort(
            (a, b) => b.tanggal.localeCompare(a.tanggal) || a.lingkungan - b.lingkungan
          );
          writePoskamlingCache(
            poskamlingMonthMemCache,
            `${MONTH_CACHE_PREFIX}${selectedMonthPrefix}`,
            selectedMonthPrefix,
            nextList
          );
          return nextList;
        });
      }

      setDailyReportsExtra((prev) => {
        if (prev === null) return null;
        if (savedItem.tanggal !== selectedDate) return prev;
        const filtered = prev.filter((item) => item.id !== savedItem.id);
        const nextList = [...filtered, savedItem].sort((a, b) => a.lingkungan - b.lingkungan);
        writePoskamlingCache(
          poskamlingDayMemCache,
          `${DAY_CACHE_PREFIX}${selectedDate}`,
          selectedDate,
          nextList
        );
        return nextList;
      });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(POSKAMLING_UPDATED_EVENT, { detail: savedItem })
        );
      }

      const targetLabel = manualTarget.lingkunganLabel;
      setManualTarget(null);
      onShowToast?.(
        `Laporan Poskamling ${targetLabel} (${formatTanggalIndonesia(tanggal)}) berhasil diinput manual oleh Lurah.`,
        'success'
      );
    } catch (err: any) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
        setManualError(
          'Batas penggunaan harian sementara tercapai. Silakan coba lagi nanti.'
        );
      } else {
        setManualError(
          err?.message || 'Gagal menyimpan input manual laporan Poskamling.'
        );
      }
    } finally {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
      setIsSavingManual(false);
    }
  };

  return (
    <div className="space-y-4 pb-20 md:pb-8">
      {/* Header & Filter Bar (Clean Light Civic) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#059669] shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-snug">
                Rekapitulasi Poskamling 24 Lingkungan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pemantauan kepatuhan ronda malam harian &amp; bulanan Kelurahan Mangga
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={isLoading || isRevalidating}
              className="h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isLoading || isRevalidating ? 'animate-spin text-[#059669]' : ''
                }`}
              />
              <span>{isRevalidating && !isLoading ? 'Menyinkronkan...' : 'Muat Ulang'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh CSV</span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
          <div className="space-y-1 min-w-0">
            <label
              htmlFor="rekap-poskamling-date"
              className="text-[11px] font-bold text-slate-600 flex items-center gap-1"
            >
              <Calendar className="w-3.5 h-3.5 text-[#059669]" />
              <span>Tanggal Pantauan Harian</span>
            </label>
            <input
              id="rekap-poskamling-date"
              type="date"
              max={hariIni}
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full max-w-full min-w-0 block box-border h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#059669] text-xs sm:text-sm font-medium text-slate-800 outline-none"
            />
          </div>

          <div className="space-y-1 min-w-0">
            <label
              htmlFor="rekap-poskamling-month"
              className="text-[11px] font-bold text-slate-600 block"
            >
              Filter Bulan Rekap
            </label>
            <select
              id="rekap-poskamling-month"
              value={selectedMonthNum}
              onChange={(e) => setSelectedMonthNum(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#059669] text-xs sm:text-sm font-medium text-slate-800 outline-none cursor-pointer"
            >
              {BULAN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1 min-w-0">
            <label
              htmlFor="rekap-poskamling-year"
              className="text-[11px] font-bold text-slate-600 block"
            >
              Filter Tahun
            </label>
            <select
              id="rekap-poskamling-year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#059669] text-xs sm:text-sm font-medium text-slate-800 outline-none cursor-pointer"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => loadData(true)}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 border border-rose-300 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* 3 Kartu Ringkas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Sudah Lapor Hari Ini</p>
            <p className="text-2xl font-extrabold text-[#059669] tabular-nums mt-1">
              {sudahLaporCount}
              <span className="text-sm font-bold text-slate-400">/24</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {formatTanggalIndonesia(selectedDate)}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#059669] shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Belum Lapor</p>
            <p className="text-2xl font-extrabold text-rose-600 tabular-nums mt-1">
              {belumLaporCount}
              <span className="text-sm font-bold text-slate-400">/24</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Perlu pengingat WhatsApp
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">
              Rata-rata Kepatuhan Bulan Ini
            </p>
            <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
              {rataRataKepatuhanBulan}%
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {selectedMonthLabel} ({elapsedDaysInMonth} hari berjalan)
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
            <BarChart3 className="w-5 h-5 text-[#059669]" />
          </div>
        </div>
      </div>

      {/* 3 Tab Navigasi */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-4 pt-3 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto scrollbar-none bg-slate-50/70">
          <button
            type="button"
            onClick={() => setActiveSubTab('hari_ini')}
            className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'hari_ini'
                ? 'border-[#059669] text-[#059669] bg-white rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Grid2x2 className="w-4 h-4" />
            <span>Hari Ini</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('bulanan')}
            className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'bulanan'
                ? 'border-[#059669] text-[#059669] bg-white rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Table2 className="w-4 h-4" />
            <span>Rekap Bulanan</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('grafik')}
            className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'grafik'
                ? 'border-[#059669] text-[#059669] bg-white rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Grafik Kepatuhan</span>
          </button>
        </div>

        <div className="p-4 sm:p-5">
          {isLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
              <RefreshCw className="w-4 h-4 animate-spin text-[#059669]" />
              <span>Memuat data layanan...</span>
            </div>
          ) : errorMsg && !hasLoadedOnce ? (
            <div className="py-10 px-4 rounded-xl bg-rose-50/70 border border-rose-200 text-center space-y-3">
              <AlertTriangle className="w-7 h-7 text-rose-500 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-rose-900">Gagal Memuat Data Poskamling</p>
                <p className="text-xs text-rose-700 max-w-md mx-auto">{errorMsg}</p>
              </div>
              <button
                type="button"
                onClick={() => loadData(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Coba Lagi</span>
              </button>
            </div>
          ) : (
            <>
              {monthReports.length === 0 && !errorMsg && (
                <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Belum ada laporan Poskamling tercatat untuk periode <strong>{selectedMonthLabel}</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => loadData(true)}
                    disabled={isRevalidating}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${isRevalidating ? 'animate-spin' : ''}`} />
                    <span>Coba Lagi</span>
                  </button>
                </div>
              )}
              {/* TAB 1: HARI INI (Grid 24 Kotak) */}
              {activeSubTab === 'hari_ini' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {keplingRows.map((row) => {
                    const report = dailyReportMap.get(row.nomor);
                    const sudahLapor = Boolean(report);

                    if (sudahLapor && report) {
                      return (
                        <div
                          key={row.nomor}
                          className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 flex flex-col justify-between gap-2.5 transition-all hover:border-emerald-300"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-xs font-extrabold text-emerald-900">
                                {row.lingkunganLabel}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold leading-tight ${
                                  report.statusKondisi === 'Ada Catatan'
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {report.statusKondisi === 'Ada Catatan'
                                  ? 'Ada Catatan'
                                  : 'Terlaksana, Aman & Kondusif'}
                              </span>
                            </div>

                            <p className="text-xs font-semibold text-slate-800 truncate">
                              {report.namaKepling || row.namaKepling}
                            </p>

                            <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 font-medium">
                              <Clock className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                              <span>Kirim {formatWaktuWib(report.waktuKirim)}</span>
                            </div>

                            {report.jamRonda && (
                              <p className="text-[11px] text-slate-600 truncate">
                                Ronda: {report.jamRonda}
                              </p>
                            )}
                            {report.catatan && (
                              <p className="text-[11px] text-slate-600 line-clamp-2 italic">
                                &ldquo;{report.catatan}&rdquo;
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-emerald-200/70">
                            <button
                              type="button"
                              onClick={() => setSelectedPreview(report)}
                              className="w-full h-8 px-2.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-[#059669] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{report.foto ? 'Lihat Foto' : 'Lihat Detail'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={row.nomor}
                        className="rounded-xl border border-rose-200/90 bg-rose-50/55 p-3.5 flex flex-col justify-between gap-2.5 transition-all hover:border-rose-300"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-extrabold text-rose-900">
                              {row.lingkunganLabel}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                              Belum Lapor
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-800 truncate">
                            {row.namaKepling}
                          </p>
                          <p className="text-[11px] text-rose-700/85">
                            Belum ada laporan untuk {formatTanggalIndonesia(selectedDate)}.
                          </p>
                        </div>

                        <div className="pt-2 border-t border-rose-200/70 grid grid-cols-2 gap-2">
                          {row.wa ? (
                            <a
                              href={buildWaReminderHref(row.wa, row.roman, row.namaKepling)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-8 px-2 rounded-lg bg-white hover:bg-rose-100/70 border border-rose-200 text-rose-700 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Ingatkan WA</span>
                            </a>
                          ) : (
                            <span className="h-8 px-2 rounded-lg bg-rose-100/50 border border-rose-200/60 text-rose-400 text-[11px] font-semibold flex items-center justify-center whitespace-nowrap select-none">
                              WA Kosong
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => openManualModal(row)}
                            className="h-8 px-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <PencilLine className="w-3.5 h-3.5 shrink-0" />
                            <span>Isi Manual</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TAB 2: REKAP BULANAN (Matriks 24 baris × 31 kolom) */}
              {activeSubTab === 'bulanan' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span>
                      Matriks Kepatuhan <strong>{selectedMonthLabel}</strong> (klik tanda{' '}
                      <strong className="text-[#059669]">✓</strong> untuk melihat detail/foto).
                    </span>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 text-[#059669]">
                        <span className="font-black">✓</span> Lapor
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-600">
                        <span className="font-black">✗</span> Kosong
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <span className="font-black">–</span> Belum berjalan
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100/90 text-slate-700 border-b border-slate-200">
                          <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5 text-left font-bold min-w-[175px] border-r border-slate-200">
                            Lingkungan / Kepling
                          </th>
                          {Array.from({ length: 31 }, (_, idx) => (
                            <th
                              key={idx + 1}
                              className="px-1.5 py-2.5 text-center font-bold min-w-[28px] tabular-nums"
                            >
                              {idx + 1}
                            </th>
                          ))}
                          <th className="px-2.5 py-2.5 text-center font-bold border-l border-slate-200 whitespace-nowrap bg-slate-100">
                            Total Hari
                          </th>
                          <th className="px-2.5 py-2.5 text-center font-bold whitespace-nowrap bg-slate-100">
                            % Kepatuhan
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {monthlySummaryByKepling.map((row) => (
                          <tr key={row.nomor} className="hover:bg-slate-50/80 transition-colors">
                            <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                              <p className="font-bold text-slate-900 leading-tight">
                                {row.lingkunganLabel}
                              </p>
                              <p className="text-[10.5px] text-slate-500 truncate max-w-[160px]">
                                {row.namaKepling}
                              </p>
                            </td>

                            {Array.from({ length: 31 }, (_, idx) => {
                              const dayNum = idx + 1;
                              const isOutOfMonth = dayNum > daysInSelectedMonth;
                              const cellIso = `${selectedMonthPrefix}-${String(dayNum).padStart(2, '0')}`;
                              const isFuture = isOutOfMonth || cellIso > hariIni;
                              const docItem = !isFuture
                                ? monthlyMatrixMap.get(`${row.nomor}_${dayNum}`)
                                : undefined;

                              if (isFuture) {
                                return (
                                  <td
                                    key={dayNum}
                                    className="px-1 py-2 text-center text-slate-300 font-semibold select-none"
                                  >
                                    –
                                  </td>
                                );
                              }

                              if (docItem) {
                                return (
                                  <td key={dayNum} className="px-1 py-2 text-center">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPreview(docItem)}
                                      title={`${row.lingkunganLabel} · ${cellIso} · ${docItem.statusKondisi} (${formatWaktuWib(docItem.waktuKirim)})`}
                                      className="w-6 h-6 rounded-md bg-emerald-50 hover:bg-emerald-100 text-[#059669] font-black inline-flex items-center justify-center cursor-pointer transition-colors"
                                    >
                                      ✓
                                    </button>
                                  </td>
                                );
                              }

                              return (
                                <td
                                  key={dayNum}
                                  title={`${row.lingkunganLabel} · ${cellIso} · Belum Lapor`}
                                  className="px-1 py-2 text-center text-rose-500 font-bold"
                                >
                                  ✗
                                </td>
                              );
                            })}

                            <td className="px-2.5 py-2 text-center font-extrabold text-slate-800 border-l border-slate-200 tabular-nums whitespace-nowrap">
                              {row.totalHari}
                              <span className="text-[10px] font-medium text-slate-400">
                                /{row.elapsedDays}
                              </span>
                            </td>

                            <td className="px-2.5 py-2 text-center tabular-nums whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                  row.persen >= 80
                                    ? 'bg-emerald-50 text-[#059669]'
                                    : row.persen >= 50
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {row.persen}%
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: GRAFIK KEPATUHAN (Lollipop / Dot Plot Minimalis, Diurutkan Tertinggi -> Terendah) */}
              {activeSubTab === 'grafik' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Peringkat Kepatuhan Poskamling — {selectedMonthLabel}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Diurutkan dari persentase kepatuhan tertinggi ke terendah ({elapsedDaysInMonth}{' '}
                        hari berjalan).
                      </p>
                    </div>
                  </div>

                  <div className="w-full overflow-x-auto">
                    <div className="min-w-[680px] h-[340px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={chartDataSorted}
                          margin={{ top: 18, right: 16, left: 10, bottom: 26 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="#E2E8F0"
                          />
                          <XAxis
                            dataKey="shortLabel"
                            tick={{ fontSize: 10.5, fill: '#475569', fontWeight: 600 }}
                            axisLine={{ stroke: '#CBD5E1' }}
                            tickLine={false}
                            interval={0}
                            angle={-35}
                            textAnchor="end"
                            height={44}
                          />
                          <YAxis
                            domain={[0, 100]}
                            ticks={[0, 25, 50, 75, 100]}
                            tickFormatter={(val) => `${val}%`}
                            tick={{ fontSize: 11, fill: '#64748B', fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                            width={46}
                          />
                          <Tooltip
                            cursor={{ fill: 'rgba(241, 245, 249, 0.7)' }}
                            content={({ active, payload }) => {
                              if (!active || !payload || !payload.length) return null;
                              const d = payload[0].payload as (typeof chartDataSorted)[number];
                              return (
                                <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1">
                                  <p className="font-extrabold text-slate-900">
                                    {d.lingkunganLabel}
                                  </p>
                                  <p className="text-slate-600 font-medium">{d.namaKepling}</p>
                                  <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-4">
                                    <span className="text-slate-500">Kepatuhan:</span>
                                    <span
                                      className="font-extrabold tabular-nums"
                                      style={{ color: d.color }}
                                    >
                                      {d.persen}% ({d.totalHari}/{d.elapsedDays} hari)
                                    </span>
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Bar
                            dataKey="persen"
                            barSize={18}
                            shape={<LollipopBarShape stemWidth={2.5} dotRadius={5.5} />}
                          >
                            {chartDataSorted.map((entry) => (
                              <Cell key={`cell-${entry.nomor}`} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Klasifikasi Warna Legend */}
                  <div className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-slate-100 text-xs font-semibold text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-full bg-[#059669] border-2 border-white shadow-xs" />
                      <span>Tinggi (&ge; 80%)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-full bg-[#D97706] border-2 border-white shadow-xs" />
                      <span>Sedang (50% – 79%)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-full bg-[#E11D48] border-2 border-white shadow-xs" />
                      <span>Perlu Pembinaan (&lt; 50%)</span>
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modal Lihat Foto & Detail Laporan */}
      {selectedPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedPreview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Poskamling Lingkungan{' '}
                  {ROMAN_NUMERALS[(selectedPreview.lingkungan || 1) - 1] ||
                    selectedPreview.lingkungan}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {selectedPreview.namaKepling} · {formatTanggalIndonesia(selectedPreview.tanggal)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPreview(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              {selectedPreview.foto ? (
                <div className="rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
                  <img
                    src={selectedPreview.foto}
                    alt={`Foto Poskamling Lingkungan ${selectedPreview.lingkungan}`}
                    className="max-h-[52vh] w-auto object-contain"
                  />
                </div>
              ) : (
                <div className="py-8 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Tidak ada lampiran foto pada laporan ini.
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Status Kondisi
                  </span>
                  <span
                    className={`font-bold mt-0.5 block ${
                      selectedPreview.statusKondisi === 'Ada Catatan'
                        ? 'text-amber-700'
                        : 'text-[#059669]'
                    }`}
                  >
                    {selectedPreview.statusKondisi === 'Ada Catatan'
                      ? 'Ada Catatan'
                      : 'Terlaksana, Aman & Kondusif'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Waktu Kirim
                  </span>
                  <span className="font-bold text-slate-800 mt-0.5 block">
                    {formatWaktuWib(selectedPreview.waktuKirim)}
                  </span>
                </div>
              </div>

              {selectedPreview.jamRonda && (
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Jam Ronda
                  </span>
                  <span className="font-semibold text-slate-800">{selectedPreview.jamRonda}</span>
                </div>
              )}

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Catatan Singkat
                </span>
                <p className="text-slate-700 mt-0.5 whitespace-pre-line">
                  {selectedPreview.catatan || 'Tidak ada catatan tambahan.'}
                </p>
              </div>

              {selectedPreview.diinputOleh && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-[11px]">
                  <span className="text-emerald-800 font-medium">Sumber Input</span>
                  <span className="font-bold text-[#059669]">
                    Diinput Manual oleh {selectedPreview.diinputOleh}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Isi Manual Laporan Poskamling (Khusus Lurah / super_admin) */}
      {manualTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          onClick={closeManualModal}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-[#059669] flex items-center justify-center shrink-0">
                  <PencilLine className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    Isi Manual Laporan Poskamling
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate">
                    Input langsung oleh Lurah ke Rekap Harian &amp; Bulanan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeManualModal}
                disabled={isSavingManual}
                aria-label="Tutup modal isi manual"
                className="w-8 h-8 rounded-lg hover:bg-slate-200/70 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Body */}
            <form
              onSubmit={handleSaveManual}
              className="p-4 sm:p-5 overflow-y-auto space-y-3.5"
            >
              {manualError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words">{manualError}</span>
                </div>
              )}

              {/* Info Terkunci: Tanggal, Lingkungan & Nama Kepling */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/90">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Tanggal Laporan
                  </span>
                  <p className="text-xs font-bold text-slate-900 mt-0.5">
                    {formatTanggalIndonesia(selectedDate)}
                  </p>
                  <p className="text-[10.5px] text-slate-500 tabular-nums">{selectedDate}</p>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Lingkungan &amp; Kepling
                  </span>
                  <p className="text-xs font-bold text-[#059669] mt-0.5 truncate">
                    {manualTarget.lingkunganLabel}
                  </p>
                  <p className="text-[11px] font-medium text-slate-700 truncate">
                    {manualTarget.namaKepling}
                  </p>
                </div>
              </div>

              {/* Status Kondisi */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Status Kondisi
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setManualStatusKondisi('Terlaksana, Aman & Kondusif')}
                    className={`min-h-[40px] py-1.5 px-2.5 rounded-xl border text-[11.5px] font-bold flex items-center justify-center gap-1.5 text-center leading-tight transition-colors cursor-pointer ${
                      manualStatusKondisi !== 'Ada Catatan'
                        ? 'border-[#059669] bg-emerald-50 text-[#059669]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Terlaksana, Aman &amp; Kondusif</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualStatusKondisi('Ada Catatan')}
                    className={`min-h-[40px] py-1.5 px-2.5 rounded-xl border text-[11.5px] font-bold flex items-center justify-center gap-1.5 text-center leading-tight transition-colors cursor-pointer ${
                      manualStatusKondisi === 'Ada Catatan'
                        ? 'border-amber-500 bg-amber-50 text-amber-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Ada Catatan</span>
                  </button>
                </div>
              </div>

              {/* Jam Ronda (Opsional) */}
              <div className="space-y-1">
                <label
                  htmlFor="manual-poskamling-jam-ronda"
                  className="block text-xs font-bold text-slate-700"
                >
                  Jam Ronda <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <input
                  id="manual-poskamling-jam-ronda"
                  type="text"
                  maxLength={60}
                  value={manualJamRonda}
                  onChange={(e) => setManualJamRonda(e.target.value)}
                  placeholder="Contoh: 22.00 - 02.00 WIB"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/20"
                />
              </div>

              {/* Catatan (Opsional) */}
              <div className="space-y-1">
                <label
                  htmlFor="manual-poskamling-catatan"
                  className="block text-xs font-bold text-slate-700"
                >
                  Catatan <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <textarea
                  id="manual-poskamling-catatan"
                  rows={3}
                  maxLength={400}
                  value={manualCatatan}
                  onChange={(e) => setManualCatatan(e.target.value)}
                  placeholder="Contoh: Dilaporkan via WA Grup"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#059669] focus:ring-2 focus:ring-[#059669]/20 resize-y"
                />
              </div>

              {/* Foto Kegiatan (Opsional, WebP < 120 KB) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-slate-500" />
                    <span>
                      Foto Kegiatan <span className="font-normal text-slate-400">(Opsional)</span>
                    </span>
                  </label>
                  <span className="text-[10.5px] text-slate-400">Otomatis WebP &lt; 120 KB</span>
                </div>

                {manualFoto ? (
                  <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-3">
                    <img
                      src={manualFoto}
                      alt="Pratinjau foto poskamling manual"
                      className="w-16 h-16 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-[#059669] text-[10.5px] font-bold tabular-nums">
                          Terkompres: {manualFotoSizeKb} KB
                        </span>
                        <span className="text-[10.5px] text-slate-500">
                          {manualFoto.startsWith('data:image/webp') ? 'WebP' : 'JPEG'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => manualFileInputRef.current?.click()}
                          disabled={isCompressingManualPhoto || isSavingManual}
                          className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer"
                        >
                          Ganti Foto
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveManualPhoto}
                          disabled={isSavingManual}
                          className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => manualFileInputRef.current?.click()}
                    disabled={isCompressingManualPhoto || isSavingManual}
                    className="w-full py-3.5 px-3 rounded-xl border border-dashed border-slate-300 hover:border-[#059669] hover:bg-emerald-50/40 text-slate-600 flex flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isCompressingManualPhoto ? (
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#059669]" />
                        <span>Mengompres foto ke WebP (&lt; 120 KB)...</span>
                      </span>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1.5 text-slate-700">
                          <Upload className="w-4 h-4 text-[#059669]" />
                          <span>Pilih Foto atau Tempel Langsung (Ctrl+V)</span>
                        </span>
                        <span className="text-[10.5px] font-normal text-slate-400">
                          Opsional · Otomatis ubah ukuran &amp; kompres WebP &lt; 120 KB
                        </span>
                      </>
                    )}
                  </button>
                )}

                <input
                  ref={manualFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleManualPhotoChange}
                  className="hidden"
                />
              </div>

              {/* Footer Buttons */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeManualModal}
                  disabled={isSavingManual}
                  className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingManual || isCompressingManualPhoto}
                  className="h-9 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSavingManual ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{isSavingManual ? 'Menyimpan...' : 'Simpan Laporan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
