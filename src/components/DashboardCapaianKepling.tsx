import React, { useState, useMemo, useEffect, useRef } from 'react';
import { printOfficialDocument } from '../utils/printHelper';
import {
  Award,
  TrendingUp,
  FileCheck2,
  Calendar,
  Filter,
  Search,
  Users,
  Building2,
  Smartphone,
  Shield,
  CreditCard,
  Printer,
  ChevronRight,
  ChevronDown,
  Sparkles,
  BarChart3,
  CheckCircle2,
  AlertCircle,
  Trophy,
  Sliders,
  Target,
  Edit3,
  Sun,
  Activity,
  UserCheck,
  ShieldCheck,
  Radio,
  CalendarCheck,
  Store,
} from 'lucide-react';
import {
  LaporanHarianItem,
  UserAccount,
  TargetsCapaianMap,
  KeplingTargetCapaian,
  EventAttendance,
  AbsensiAgendaKepling,
  AbsensiApelHarian,
  JadwalPoskoItem,
  StatusApelPagi,
  StatusKehadiranKepling,
  UmkmItem,
  type CustomEvent,
} from '../types';
import { KEPLING_ACCOUNTS } from '../data/keplingList';
import {
  getDefaultTargetsCapaianMap,
  DEFAULT_PERLINSOS_TARGETS,
  calculateEffectiveKinerja,
} from '../data/targetsData';
import {
  fetchTargetsCapaian,
  saveKeplingTargetCapaian,
  saveAllTargetsCapaian,
  resetTargetsCapaianToDefaults,
  subscribeTargetsFromFirestore,
} from '../lib/targetsApi';
import { ModalEditTargetCapaian } from './ModalEditTargetCapaian';
import { ComponentLoader } from './ComponentLoader';

// Lazy load heavy chart components that import Recharts
const GrafikTrenBulanan = React.lazy(() =>
  import('./GrafikTrenBulanan').then((m) => ({ default: m.GrafikTrenBulanan }))
);
const GrafikTrenMingguan = React.lazy(() =>
  import('./GrafikTrenMingguan').then((m) => ({ default: m.GrafikTrenMingguan }))
);
import { isReportMatchingKepling, getReportIsoDate, isKunjunganMatchingKepling, getLingkunganIndex } from '../lib/formatter';
import {
  getLocalKunjunganList,
  subscribeKunjunganWarga,
  KunjunganWargaData,
} from '../lib/kunjunganService';
import {
  Map,
  MapPin,
  Compass,
  Layers,
  Navigation,
  ExternalLink,
  Trash,
  Home,
  Check,
  Phone,
  Coins,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import { VirtualList } from './VirtualList';
import {
  getCurrentWibYear,
  getSelectablePbbYears,
  getEffectivePbbStatus,
  getEffectivePbbTglBayar,
  getLocalSpptForYear,
  getPbbSpptFromIndexedDb,
  computePbbOverview,
  fetchPbbSpptFromFirestore,
  subscribePbbSummary,
  getCachedPbbOverview,
  subscribePbbSpptForLingkungan,
  KelurahanPbbOverview,
} from '../lib/pbbService';
import { SpptPbbItem } from '../data/pbbSampleData';
import {
  getLocalAbsensiAgendaList,
  fetchAbsensiAgendaFromFirestore,
  subscribeAbsensiAgendaFromFirestore,
  formatTanggalSingkatIndonesia,
} from '../lib/absensiAgendaService';
import {
  getApelStatusScore,
  calculatePenaltiTanpaKeterangan,
  getLocalAbsensiApelList,
  fetchAbsensiApelFromFirestore,
  subscribeAbsensiApelFromFirestore,
} from '../lib/absensiApelService';
import {
  getLocalJadwalPoskoList,
  fetchJadwalPoskoFromFirestore,
  subscribeJadwalPoskoFromFirestore,
  isKeplingPoskoDutyScored,
} from '../lib/jadwalPoskoService';
import {
  subscribeUmkmItems,
  isUmkmRegisteredByKepling,
  isUmkmApprovedTab,
  isUmkmPending,
} from '../lib/umkmService';

export type LeaderboardSortCriterion =
  | 'KOMPOSIT'
  | 'PBB'
  | 'PERLINSOS'
  | 'IKD'
  | 'BPJS'
  | 'KUNJUNGAN'
  | 'POSKAMLING'
  | 'APEL'
  | 'KEHADIRAN'
  | 'KEGIATAN'
  | 'KONSISTENSI'
  | 'UMKM';

interface DashboardCapaianKeplingProps {
  reports: LaporanHarianItem[];
  activeAccount: UserAccount;
  mode: 'kepling' | 'super_admin';
  onSelectKeplingRiwayat?: (namaKepling: string) => void;
  onOpenReportDetail?: (report: LaporanHarianItem) => void;
  onNavigateToForm?: () => void;
  onOpenRekapPbb?: () => void;
  onNavigateToKunjungan?: () => void;
  onOpenAbsensiKepling?: () => void;
  eventAttendanceList?: EventAttendance[];
  customEvents?: CustomEvent[];
  kunjunganList?: KunjunganWargaData[];
}

type PeriodCategory = 'HARIAN' | 'MINGGUAN' | 'BULANAN' | 'TRIWULAN' | 'TAHUNAN';

export type QuarterNumber = 1 | 2 | 3 | 4;

export interface QuarterMeta {
  quarter: QuarterNumber;
  roman: 'I' | 'II' | 'III' | 'IV';
  monthRangeLabel: string;
  label: string;
  startMonth: number;
  endMonth: number;
  startDay: string;
  endDay: string;
}

const QUARTER_OPTIONS: QuarterMeta[] = [
  {
    quarter: 1,
    roman: 'I',
    monthRangeLabel: 'Januari – Maret',
    label: 'Triwulan I (Januari – Maret)',
    startMonth: 1,
    endMonth: 3,
    startDay: '01-01',
    endDay: '03-31',
  },
  {
    quarter: 2,
    roman: 'II',
    monthRangeLabel: 'April – Juni',
    label: 'Triwulan II (April – Juni)',
    startMonth: 4,
    endMonth: 6,
    startDay: '04-01',
    endDay: '06-30',
  },
  {
    quarter: 3,
    roman: 'III',
    monthRangeLabel: 'Juli – September',
    label: 'Triwulan III (Juli – September)',
    startMonth: 7,
    endMonth: 9,
    startDay: '07-01',
    endDay: '09-30',
  },
  {
    quarter: 4,
    roman: 'IV',
    monthRangeLabel: 'Oktober – Desember',
    label: 'Triwulan IV (Oktober – Desember)',
    startMonth: 10,
    endMonth: 12,
    startDay: '10-01',
    endDay: '12-31',
  },
];

const WIB_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatDateToWibIso(date: Date): string {
  try {
    const formatted = WIB_DATE_FORMATTER.format(date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // fallback to local calendar date
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatCalendarIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentWibDate(): Date {
  const iso = formatDateToWibIso(new Date());
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  return new Date();
}

function toWibIsoDate(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) return formatDateToWibIso(parsed);
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    if (m) return m[1];
  } else if (raw instanceof Date && !isNaN(raw.getTime())) {
    return formatDateToWibIso(raw);
  } else if (typeof raw === 'object' && raw !== null) {
    const maybeTs = raw as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      if (!isNaN(d.getTime())) return formatDateToWibIso(d);
    }
    if (typeof maybeTs.seconds === 'number') {
      const d = new Date(maybeTs.seconds * 1000);
      if (!isNaN(d.getTime())) return formatDateToWibIso(d);
    }
  }
  return '';
}

export function getCurrentQuarterNumber(referenceDate: Date = getCurrentWibDate()): QuarterNumber {
  return (Math.floor(referenceDate.getMonth() / 3) + 1) as QuarterNumber;
}

export function buildQuarterPeriod(year: number, quarter: QuarterNumber): string {
  return `QUARTER_${year}_Q${quarter}`;
}

export function parseQuarterPeriod(period: string): { year: number; meta: QuarterMeta } | null {
  const match = /^QUARTER_(\d{4})_Q([1-4])$/.exec(period);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const qNum = parseInt(match[2], 10) as QuarterNumber;
  const meta = QUARTER_OPTIONS.find((q) => q.quarter === qNum);
  if (!meta || isNaN(year)) return null;
  return { year, meta };
}

export function getYearFromPeriod(period: string, fallbackYear: number): number {
  const parsedQ = parseQuarterPeriod(period);
  if (parsedQ) return parsedQ.year;
  if (period.startsWith('MONTH_')) {
    const y = parseInt(period.replace('MONTH_', '').split('-')[0], 10);
    if (!isNaN(y)) return y;
  }
  if (period.startsWith('YEAR_')) {
    const y = parseInt(period.replace('YEAR_', ''), 10);
    if (!isNaN(y)) return y;
  }
  return fallbackYear;
}

function getUmkmIsoDate(u: UmkmItem): string {
  const candidates: unknown[] = [u.createdAt, u.tayangAt, u.updatedAt];
  for (const raw of candidates) {
    const iso = toWibIsoDate(raw);
    if (iso) return iso;
  }
  return '';
}

export type PeriodFilter =
  | 'TODAY'
  | 'THIS_WEEK'
  | 'LAST_WEEK'
  | '7_DAYS'
  | 'WEEK_1'
  | 'WEEK_2'
  | 'WEEK_3'
  | 'WEEK_4'
  | 'THIS_MONTH'
  | 'THIS_YEAR'
  | 'ALL'
  | string;

const INDONESIAN_MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

/**
 * Returns helper dates for current week, last week, and month bounds
 */
export function getPeriodDateBounds(referenceDate: Date = getCurrentWibDate()) {
  const now = new Date(referenceDate);
  const year = now.getFullYear();
  const month = now.getMonth();
  const currentYearMonth = `${year}-${String(month + 1).padStart(2, '0')}`;
  const todayIso = formatCalendarIsoDate(now);
  const yearStartIso = `${year}-01-01`;

  // Current Week Bounds (Monday to Sunday), clamped to active year start on New Year week
  const dayOfWeek = now.getDay(); // 0 is Sunday, 1 is Monday, ...
  const diffToMonday = (dayOfWeek === 0 ? -6 : 1) - dayOfWeek;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  monday.setHours(12, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(12, 0, 0, 0);

  const rawThisWeekStartIso = formatCalendarIsoDate(monday);
  const thisWeekStartIso = rawThisWeekStartIso < yearStartIso ? yearStartIso : rawThisWeekStartIso;
  const thisWeekEndIso = formatCalendarIsoDate(sunday);

  // Last Week Bounds
  const lastMonday = new Date(monday);
  lastMonday.setDate(monday.getDate() - 7);
  const lastSunday = new Date(sunday);
  lastSunday.setDate(sunday.getDate() - 7);

  const lastWeekStartIso = formatCalendarIsoDate(lastMonday);
  const lastWeekEndIso = formatCalendarIsoDate(lastSunday);

  // Seven days ago (clamped to active year start so Jan 1-7 never includes previous year's December)
  const sevenDaysAgoDate = new Date(now);
  sevenDaysAgoDate.setDate(now.getDate() - 6);
  const rawSevenDaysAgo = formatCalendarIsoDate(sevenDaysAgoDate);
  const sevenDaysAgo = rawSevenDaysAgo < yearStartIso ? yearStartIso : rawSevenDaysAgo;

  return {
    todayIso,
    currentYearMonth,
    thisWeekStartIso,
    thisWeekEndIso,
    lastWeekStartIso,
    lastWeekEndIso,
    sevenDaysAgo,
    year,
    month,
  };
}

/**
 * Validates if an ISO date string falls into the selected period
 */
export function checkDateInPeriod(dateIso: string, period: string, referenceDate: Date = getCurrentWibDate()): boolean {
  if (period === 'ALL') {
    return true;
  }

  if (!dateIso) return false;

  const parsedQuarter = parseQuarterPeriod(period);
  if (parsedQuarter) {
    const startIso = `${parsedQuarter.year}-${parsedQuarter.meta.startDay}`;
    const endIso = `${parsedQuarter.year}-${parsedQuarter.meta.endDay}`;
    return dateIso >= startIso && dateIso <= endIso;
  }

  const bounds = getPeriodDateBounds(referenceDate);

  if (period === 'TODAY' || period === 'HARIAN') {
    return dateIso === bounds.todayIso;
  }

  if (period === 'THIS_WEEK') {
    return dateIso >= bounds.thisWeekStartIso && dateIso <= bounds.thisWeekEndIso;
  }

  if (period === 'LAST_WEEK') {
    return dateIso >= bounds.lastWeekStartIso && dateIso <= bounds.lastWeekEndIso;
  }

  if (period === '7_DAYS') {
    return dateIso >= bounds.sevenDaysAgo && dateIso <= bounds.todayIso;
  }

  if (period === 'THIS_MONTH') {
    return dateIso.startsWith(bounds.currentYearMonth);
  }

  if (period === 'THIS_YEAR') {
    return dateIso.startsWith(String(bounds.year));
  }

  // Week 1 to 4 of current month
  if (period === 'WEEK_1') {
    if (!dateIso.startsWith(bounds.currentYearMonth)) return false;
    const day = parseInt(dateIso.split('-')[2], 10);
    return day >= 1 && day <= 7;
  }
  if (period === 'WEEK_2') {
    if (!dateIso.startsWith(bounds.currentYearMonth)) return false;
    const day = parseInt(dateIso.split('-')[2], 10);
    return day >= 8 && day <= 14;
  }
  if (period === 'WEEK_3') {
    if (!dateIso.startsWith(bounds.currentYearMonth)) return false;
    const day = parseInt(dateIso.split('-')[2], 10);
    return day >= 15 && day <= 21;
  }
  if (period === 'WEEK_4') {
    if (!dateIso.startsWith(bounds.currentYearMonth)) return false;
    const day = parseInt(dateIso.split('-')[2], 10);
    return day >= 22;
  }

  // Specific Month (e.g. MONTH_2026-10, MONTH_2027-01)
  if (period.startsWith('MONTH_')) {
    const ym = period.replace('MONTH_', '');
    return dateIso.startsWith(ym);
  }

  // Specific Year (e.g. YEAR_2026, YEAR_2027)
  if (period.startsWith('YEAR_')) {
    const yr = period.replace('YEAR_', '');
    return dateIso.startsWith(yr);
  }

  return false;
}

/**
 * Target jumlah hari kalender berjalan dalam periode terpilih untuk menilai
 * Konsistensi Laporan Harian Kepling (15%).
 */
export function getElapsedCalendarDaysInPeriod(period: string, referenceDate: Date = getCurrentWibDate()): number {
  const now = new Date(referenceDate);
  const year = now.getFullYear();
  const month = now.getMonth();
  const dayOfMonth = now.getDate();
  const currentYearMonth = `${year}-${String(month + 1).padStart(2, '0')}`;

  if (period === 'TODAY' || period === 'HARIAN') return 1;

  if (period === 'THIS_WEEK') {
    const dow = now.getDay();
    const weekDaysElapsed = dow === 0 ? 7 : dow;
    return month === 0 ? Math.min(weekDaysElapsed, dayOfMonth) : weekDaysElapsed;
  }

  if (period === '7_DAYS') {
    return month === 0 ? Math.min(7, dayOfMonth) : 7;
  }

  if (period === 'LAST_WEEK' || period === 'WEEK_1' || period === 'WEEK_2' || period === 'WEEK_3') {
    return 7;
  }

  if (period === 'WEEK_4') {
    const totalDaysInMonth = new Date(year, month + 1, 0).getDate();
    if (dayOfMonth >= 22) return dayOfMonth - 21;
    return Math.max(1, totalDaysInMonth - 21);
  }

  if (period === 'THIS_MONTH') {
    return Math.max(1, dayOfMonth);
  }

  if (period.startsWith('MONTH_')) {
    const ym = period.replace('MONTH_', '');
    if (ym === currentYearMonth) return Math.max(1, dayOfMonth);
    const [yStr, mStr] = ym.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
      if (y > year || (y === year && m - 1 > month)) return 1;
      return new Date(y, m, 0).getDate();
    }
    return 30;
  }

  const parsedQuarter = parseQuarterPeriod(period);
  if (parsedQuarter) {
    const qStart = new Date(parsedQuarter.year, parsedQuarter.meta.startMonth - 1, 1);
    const qEnd = new Date(parsedQuarter.year, parsedQuarter.meta.endMonth, 0);
    const todayStart = new Date(year, month, dayOfMonth);
    if (todayStart < qStart) return 1;
    if (todayStart > qEnd) {
      return Math.max(1, Math.floor((qEnd.getTime() - qStart.getTime()) / 86400000) + 1);
    }
    return Math.max(1, Math.floor((todayStart.getTime() - qStart.getTime()) / 86400000) + 1);
  }

  if (period === 'THIS_YEAR' || period.startsWith('YEAR_')) {
    const targetYr = period === 'THIS_YEAR' ? year : parseInt(period.replace('YEAR_', ''), 10);
    if (!isNaN(targetYr)) {
      if (targetYr === year) {
        const startOfYear = new Date(year, 0, 1);
        const todayStart = new Date(year, month, dayOfMonth);
        return Math.max(1, Math.floor((todayStart.getTime() - startOfYear.getTime()) / 86400000) + 1);
      }
      if (targetYr < year) {
        return targetYr % 4 === 0 && (targetYr % 100 !== 0 || targetYr % 400 === 0) ? 366 : 365;
      }
    }
    return 1;
  }

  if (period === 'ALL') {
    const startRef = new Date(2026, 0, 1);
    const todayStart = new Date(year, month, dayOfMonth);
    return Math.max(1, Math.floor((todayStart.getTime() - startRef.getTime()) / 86400000) + 1);
  }

  return Math.max(1, dayOfMonth);
}

export const getPeriodLabel = (p: string, referenceDate: Date = getCurrentWibDate()) => {
  const bounds = getPeriodDateBounds(referenceDate);
  const curMonthName = INDONESIAN_MONTH_NAMES[bounds.month] || 'Bulan Ini';

  if (p === 'TODAY') return 'Hari Ini';
  if (p === 'THIS_WEEK') return `Minggu Ini (${bounds.thisWeekStartIso} s/d ${bounds.thisWeekEndIso})`;
  if (p === 'LAST_WEEK') return `Minggu Lalu (${bounds.lastWeekStartIso} s/d ${bounds.lastWeekEndIso})`;
  if (p === '7_DAYS') return '7 Hari Terakhir';
  if (p === 'WEEK_1') return `Minggu I (1 - 7 ${curMonthName} ${bounds.year})`;
  if (p === 'WEEK_2') return `Minggu II (8 - 14 ${curMonthName} ${bounds.year})`;
  if (p === 'WEEK_3') return `Minggu III (15 - 21 ${curMonthName} ${bounds.year})`;
  if (p === 'WEEK_4') return `Minggu IV (22 - Akhir ${curMonthName} ${bounds.year})`;
  if (p === 'THIS_MONTH') return `Bulan Ini (${curMonthName} ${bounds.year})`;
  if (p === 'THIS_YEAR') return `Tahun ${bounds.year} (Tahunan)`;
  if (p === 'ALL') return 'Kumulatif (Semua Waktu)';
  
  if (p.startsWith('MONTH_')) {
    const ym = p.replace('MONTH_', '');
    const [y, m] = ym.split('-');
    const idx = parseInt(m, 10) - 1;
    return `Bulan ${INDONESIAN_MONTH_NAMES[idx] || m} ${y}`;
  }

  const parsedQuarter = parseQuarterPeriod(p);
  if (parsedQuarter) {
    return `Triwulan ${parsedQuarter.meta.roman} (${parsedQuarter.meta.monthRangeLabel}) Tahun ${parsedQuarter.year}`;
  }

  if (p.startsWith('YEAR_')) {
    const yr = p.replace('YEAR_', '');
    return `Tahun ${yr} (Tahunan)`;
  }

  return p;
};

export const DashboardCapaianKepling: React.FC<DashboardCapaianKeplingProps> = ({
  reports,
  activeAccount,
  mode,
  onSelectKeplingRiwayat,
  onOpenReportDetail,
  onNavigateToForm,
  onOpenRekapPbb,
  onNavigateToKunjungan,
  onOpenAbsensiKepling,
  eventAttendanceList = [],
  customEvents = [],
  kunjunganList = [],
}) => {
  const [period, setPeriod] = useState<PeriodFilter>('THIS_MONTH');
  const [selectedQuarter, setSelectedQuarter] = useState<QuarterNumber>(() =>
    getCurrentQuarterNumber(getCurrentWibDate())
  );
  const [selectedQuarterYear, setSelectedQuarterYear] = useState<number>(() =>
    getCurrentWibDate().getFullYear()
  );
  const [isAksiOpen, setIsAksiOpen] = useState(false);
  const aksiMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (aksiMenuRef.current && !aksiMenuRef.current.contains(e.target as Node)) {
        setIsAksiOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedKeplingCard, setSelectedKeplingCard] = useState<string | null>(null);
  const [leaderboardSort, setLeaderboardSort] = useState<LeaderboardSortCriterion>('KOMPOSIT');
  const [adminReportSearch, setAdminReportSearch] = useState<string>('');
  const [adminReportKeplingFilter, setAdminReportKeplingFilter] = useState<string>('ALL');

  const isPbbAllowed = useMemo(() => {
    return (
      activeAccount.role === 'super_admin' ||
      activeAccount.role === 'kasi_pemerintahan' ||
      activeAccount.role === 'petugas_bapenda' ||
      activeAccount.role === 'kepling'
    );
  }, [activeAccount.role]);

  useEffect(() => {
    if (!isPbbAllowed && leaderboardSort === 'PBB') {
      setLeaderboardSort('KOMPOSIT');
    }
  }, [isPbbAllowed, leaderboardSort]);

  // Target & Capaian Management State
  const [targetsMap, setTargetsMap] = useState<TargetsCapaianMap>(getDefaultTargetsCapaianMap);
  const [isModalEditOpen, setIsModalEditOpen] = useState(false);
  const [editingKepling, setEditingKepling] = useState<UserAccount | null>(null);

  // Real-time SPPT & Realisasi PBB State (otomatis mengikuti tahun berjalan zona waktu WIB / Asia/Jakarta)
  const currentWibYear = useMemo(() => getCurrentWibYear(), []);
  const selectableYears = useMemo(() => getSelectablePbbYears(currentWibYear), [currentWibYear]);
  const [pbbYear, setPbbYear] = useState<number>(() => getCurrentWibYear());
  const [spptList, setSpptList] = useState<SpptPbbItem[]>(() => getLocalSpptForYear(pbbYear));
  const [isSyncingPbb, setIsSyncingPbb] = useState(false);

  // Real-time Kunjungan Warga State
  const [liveKunjunganList, setLiveKunjunganList] = useState<KunjunganWargaData[]>(() => {
    if (Array.isArray(kunjunganList) && kunjunganList.length > 0) return kunjunganList;
    return getLocalKunjunganList();
  });

  useEffect(() => {
    if (Array.isArray(kunjunganList)) {
      setLiveKunjunganList(kunjunganList);
    }
  }, [kunjunganList]);

  useEffect(() => {
    // Purge obsolete v1 cache key if present
    try {
      if (localStorage.getItem('sikepling_kunjungan_harian_list_v1')) {
        localStorage.removeItem('sikepling_kunjungan_harian_list_v1');
      }
    } catch {}

    const unsub = subscribeKunjunganWarga((items) => {
      if (Array.isArray(items)) {
        setLiveKunjunganList(items);
      }
    });

    const handleKunjunganLocalUpdate = () => {
      setLiveKunjunganList(getLocalKunjunganList());
    };
    window.addEventListener('kunjungan-data-updated', handleKunjunganLocalUpdate);

    return () => {
      unsub();
      window.removeEventListener('kunjungan-data-updated', handleKunjunganLocalUpdate);
    };
  }, []);

  // Real-time Data UMKM (Poin ke-10: Pendaftaran UMKM oleh Kepling)
  const [umkmList, setUmkmList] = useState<UmkmItem[]>([]);

  useEffect(() => {
    const unsubUmkm = subscribeUmkmItems(
      (items) => {
        if (Array.isArray(items)) {
          setUmkmList(items);
        }
      },
      () => {}
    );
    return () => unsubUmkm();
  }, []);

  // Real-time Absensi Kehadiran Kepala Lingkungan berdasarkan Agenda Kelurahan
  const [absensiAgendaList, setAbsensiAgendaList] = useState<AbsensiAgendaKepling[]>(() =>
    getLocalAbsensiAgendaList()
  );

  useEffect(() => {
    let active = true;
    fetchAbsensiAgendaFromFirestore()
      .then((items) => {
        if (active && Array.isArray(items)) {
          setAbsensiAgendaList(items);
        }
      })
      .catch(() => {});

    const unsubAbsensi = subscribeAbsensiAgendaFromFirestore((items) => {
      if (active && Array.isArray(items)) {
        setAbsensiAgendaList(items);
      }
    });

    const handleLocalUpdate = () => {
      if (active) {
        setAbsensiAgendaList(getLocalAbsensiAgendaList());
      }
    };
    window.addEventListener('absensi-agenda-updated', handleLocalUpdate);

    return () => {
      active = false;
      unsubAbsensi();
      window.removeEventListener('absensi-agenda-updated', handleLocalUpdate);
    };
  }, []);

  // Real-time Absensi Apel Pagi Kepala Lingkungan
  const [absensiApelList, setAbsensiApelList] = useState<AbsensiApelHarian[]>(() =>
    getLocalAbsensiApelList()
  );

  useEffect(() => {
    let active = true;
    fetchAbsensiApelFromFirestore()
      .then((items) => {
        if (active && Array.isArray(items)) setAbsensiApelList(items);
      })
      .catch(() => {});

    const unsubApel = subscribeAbsensiApelFromFirestore((items) => {
      if (active && Array.isArray(items)) setAbsensiApelList(items);
    });

    const handleApelUpdate = () => {
      if (active) setAbsensiApelList(getLocalAbsensiApelList());
    };
    window.addEventListener('absensi-apel-updated', handleApelUpdate);

    return () => {
      active = false;
      unsubApel();
      window.removeEventListener('absensi-apel-updated', handleApelUpdate);
    };
  }, []);

  // Real-time Jadwal Posko Malam (Trantibum, Banjir, Bersih Sampah)
  const [jadwalPoskoList, setJadwalPoskoList] = useState<JadwalPoskoItem[]>(() =>
    getLocalJadwalPoskoList()
  );

  useEffect(() => {
    let active = true;
    fetchJadwalPoskoFromFirestore()
      .then((items) => {
        if (active && Array.isArray(items)) setJadwalPoskoList(items);
      })
      .catch(() => {});

    const unsubPosko = subscribeJadwalPoskoFromFirestore((items) => {
      if (active && Array.isArray(items)) setJadwalPoskoList(items);
    });

    const handlePoskoUpdate = () => {
      if (active) setJadwalPoskoList(getLocalJadwalPoskoList());
    };
    window.addEventListener('jadwal-posko-updated', handlePoskoUpdate);

    return () => {
      active = false;
      unsubPosko();
      window.removeEventListener('jadwal-posko-updated', handlePoskoUpdate);
    };
  }, []);

  // Placeholders for removed WebGIS logic
  const myLingkunganStats = useMemo(() => ({
    totalRumah: 0,
    totalWrs: 0,
    totalPbb: 0,
    hasPolygon: false,
    polygonPointsCount: 0,
    bansosKk: 0,
    totalJiwa: 0,
    totalLakiLaki: 0,
    totalPerempuan: 0,
    totalAnak: 0,
    totalLansia: 0,
    persenKkMangga: 0,
    kkMangga: 0,
    kkLuar: 0,
    wrsAktif: 0,
    persenWrsAktif: 0,
    wrsMandiri: 0,
    wrsBelum: 0,
    potensiRetribusiWrs: 0,
    pbbLunas: 0,
    persenPbbLunas: 0,
    pbbBelumLunas: 0,
    pbbBebas: 0,
    totalNominalPbb: 0,
    totalRuasJalan: 0,
    totalPanjangJalanMeter: 0,
    jalanBaik: 0,
    jalanRusak: 0,
    recentHouses: []
  }), []);

  const kelurahanPemetaanOverview = useMemo(() => ({
    totalLingkunganTerpetakan: 0,
    totalRumahAll: 0,
    totalJiwaAll: 0,
    totalLakiLakiAll: 0,
    totalPerempuanAll: 0,
    persenKkManggaAll: 0,
    totalKkManggaAll: 0,
    totalKkLuarAll: 0,
    totalWrsAktifAll: 0,
    persenWrsAktifAll: 0,
    potensiRetribusiWrsAll: 0,
    totalPbbLunasAll: 0,
    persenPbbLunasAll: 0,
    totalNominalPbbAll: 0,
    totalRuasJalanAll: 0,
    totalPanjangJalanMeterAll: 0,
    perLingkunganMap: {},
  }), []);

  const [summaryOverview, setSummaryOverview] = useState<KelurahanPbbOverview>(() => getCachedPbbOverview(pbbYear));

  useEffect(() => {
    let active = true;
    // Reset instan ke ringkasan tahun terpilih (untuk tahun >= 2027 virtual reset otomatis ke 0%)
    setSummaryOverview(getCachedPbbOverview(pbbYear));

    // 1. Subscribe to summary overview (instant 0ms loading of 24 Lingkungan rankings)
    const unsubSummary = subscribePbbSummary(pbbYear, (ov) => {
      if (active && ov && ov.totalWp > 0) setSummaryOverview(ov);
    });

    // 2. Kepling role: subscribe only to own Lingkungan records to prevent mobile memory/network drops
    const isKeplingRole = activeAccount?.role === 'kepling' && activeAccount?.nomorLingkungan;
    let unsubSppt: () => void = () => {};

    if (isKeplingRole) {
      const lk = activeAccount.nomorLingkungan!;
      setSpptList(getLocalSpptForYear(pbbYear).filter((it) => Number(it.lingkungan) === lk));
      getPbbSpptFromIndexedDb(pbbYear)
        .then((items) => {
          if (active && Array.isArray(items) && items.length > 0) {
            setSpptList(items.filter((it) => Number(it.lingkungan) === lk));
          }
        })
        .catch(() => {});
      unsubSppt = subscribePbbSpptForLingkungan(pbbYear, lk, (items) => {
        if (active && Array.isArray(items)) setSpptList(items);
      });
    } else {
      setSpptList(getLocalSpptForYear(pbbYear));
      getPbbSpptFromIndexedDb(pbbYear)
        .then((items) => {
          if (active && Array.isArray(items) && items.length > 0) setSpptList(items);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      unsubSummary();
      unsubSppt();
    };
  }, [pbbYear, activeAccount?.role, activeAccount?.nomorLingkungan]);

  const handleManualSyncPbb = async () => {
    setIsSyncingPbb(true);
    try {
      const items = await fetchPbbSpptFromFirestore(pbbYear);
      if (Array.isArray(items)) {
        setSpptList(items);
      }
    } catch {} finally {
      setIsSyncingPbb(false);
    }
  };

  // Helper date calculations (mengikuti zona waktu WIB / Asia/Jakarta)
  const now = useMemo(() => getCurrentWibDate(), []);
  const bounds = useMemo(() => getPeriodDateBounds(now), [now]);
  const todayIso = bounds.todayIso;
  const currentYearMonth = bounds.currentYearMonth;

  // Total Kumulatif All-Time (untuk overview pagu / akhir tahun 31 Desember)
  const pbbOverview = useMemo(() => {
    if (spptList.length > 0 && activeAccount?.role !== 'kepling') {
      return computePbbOverview(spptList, pbbYear);
    }
    return summaryOverview;
  }, [spptList, pbbYear, summaryOverview, activeAccount?.role]);

  // Realisasi PBB berbasis Periode Terpilih (Opsi A: Murni Transaksi Bulan Ini jika memilih Bulan Ini)
  const isCumulativePeriod = period === 'ALL' || period === 'THIS_YEAR' || period.startsWith('YEAR_');
  const parsedQuarterPeriod = useMemo(() => parseQuarterPeriod(period), [period]);
  const isQuarterPeriod = parsedQuarterPeriod !== null;
  const activePeriodYear = useMemo(
    () => getYearFromPeriod(period, currentWibYear),
    [period, currentWibYear]
  );
  // Baseline Perlinsos & BPJS tahun 2026 hanya berlaku pada arsip/tahunan 2026 atau kumulatif semua waktu,
  // sehingga tahun 2027, 2028, dst. otomatis mulai dinilai dari 0.
  const shouldApply2026Baseline =
    period === 'ALL' || (isCumulativePeriod && activePeriodYear === 2026);

  // Sinkronkan tahun PBB otomatis dengan tahun periode aktif (arsip 2026 tetap terjaga, 2027+ mulai dari 0%)
  useEffect(() => {
    const syncedYear = activePeriodYear >= 2026 ? activePeriodYear : 2026;
    setPbbYear((prev) => (prev === syncedYear ? prev : syncedYear));
  }, [activePeriodYear]);

  const archiveSelectableYears = useMemo(() => {
    const maxYear = Math.max(2027, currentWibYear);
    const set = new Set<number>();
    for (let y = 2026; y <= maxYear; y += 1) {
      set.add(y);
    }
    selectableYears.forEach((y) => {
      if (y >= 2026) set.add(y);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [currentWibYear, selectableYears]);

  const quarterSelectableYears = archiveSelectableYears;

  const handleSelectQuarter = (quarter: QuarterNumber, year: number) => {
    setSelectedQuarter(quarter);
    setSelectedQuarterYear(year);
    setPeriod(buildQuarterPeriod(year, quarter));
    const syncedYear = year >= 2026 ? year : 2026;
    if (pbbYear !== syncedYear) {
      setPbbYear(syncedYear);
    }
  };

  const handleSelectPeriodValue = (val: string) => {
    setPeriod(val);
    const parsedQ = parseQuarterPeriod(val);
    if (parsedQ) {
      setSelectedQuarter(parsedQ.meta.quarter);
      setSelectedQuarterYear(parsedQ.year);
    }
    const targetYr = getYearFromPeriod(val, currentWibYear);
    const syncedYear = targetYr >= 2026 ? targetYr : 2026;
    if (pbbYear !== syncedYear) {
      setPbbYear(syncedYear);
    }
  };

  // SPPT yang lunas pada periode terpilih (berdasarkan tglBayar atau updatedAt sesuai tahun PBB terpilih)
  const filteredSpptByPeriod = useMemo(() => {
    if (isCumulativePeriod) {
      return spptList;
    }
    const yearKey = String(pbbYear);
    return spptList.map((item) => {
      if (getEffectivePbbStatus(item, pbbYear) !== 'Sudah Bayar') return item;
      // Cek apakah tanggal pembayaran jatuh ke dalam periode aktif
      const dateIso = getEffectivePbbTglBayar(item, pbbYear) || toWibIsoDate(item.updatedAt);
      const isInPeriod = dateIso ? checkDateInPeriod(dateIso, period, now) : false;
      if (isInPeriod) {
        return item;
      }
      // Jika pembayaran terjadi di luar periode aktif (misal bulan lalu), dalam periode ini belum dianggap lunas
      return {
        ...item,
        status: 'Belum Bayar' as const,
        jumlahBayar: null,
        riwayatStatus: {
          ...(item.riwayatStatus || {}),
          [yearKey]: 'Belum Bayar',
        },
        riwayatBayar: {
          ...(item.riwayatBayar || {}),
          [yearKey]: {
            ...(item.riwayatBayar?.[yearKey] || {}),
            jumlahBayar: null,
            tglBayar: null,
          },
        },
      };
    });
  }, [spptList, pbbYear, period, isCumulativePeriod, now]);

  const periodPbbOverview = useMemo(() => {
    if (isCumulativePeriod) return pbbOverview;
    return computePbbOverview(filteredSpptByPeriod, pbbYear);
  }, [isCumulativePeriod, pbbOverview, filteredSpptByPeriod, pbbYear]);

  const myPbbStats = useMemo(() => {
    return periodPbbOverview.lingkunganSummaries.find(lk => lk.lingkungan === (activeAccount.nomorLingkungan || 1));
  }, [periodPbbOverview, activeAccount.nomorLingkungan]);

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
  };

  // Load targets & capaian from server / local on mount, and listen to real-time updates
  useEffect(() => {
    let isMounted = true;
    fetchTargetsCapaian().then((data) => {
      if (isMounted && data) {
        setTargetsMap(data);
      }
    });
    const unsub = subscribeTargetsFromFirestore((data) => {
      if (isMounted && data && Object.keys(data).length > 0) {
        setTargetsMap((prev) => ({ ...prev, ...data }));
      }
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, []);

  const handleSaveKeplingTarget = async (
    item: Partial<KeplingTargetCapaian> & { keplingId: string }
  ) => {
    const updated = await saveKeplingTargetCapaian(item);
    setTargetsMap(updated);
  };

  const handleSaveAllTargets = async (allMap: TargetsCapaianMap) => {
    const updated = await saveAllTargetsCapaian(allMap);
    setTargetsMap(updated);
  };

  const handleResetDefaults = async () => {
    const updated = await resetTargetsCapaianToDefaults();
    setTargetsMap(updated);
  };

  // 1. Filter reports by selected period
  const filteredReportsByPeriod = useMemo(() => {
    return reports.filter((r) => {
      const dateIso = getReportIsoDate(r);
      return checkDateInPeriod(dateIso, period, now);
    });
  }, [reports, period, now]);

  // 2. (Removed Attendance logic)
  // 3. Filter Event Attendance by selected period
  const filteredEventAttendanceByPeriod = useMemo(() => {
    return (eventAttendanceList || []).filter((e) => {
      const dateIso = (e as any).tanggal || toWibIsoDate(e.createdAt);
      return checkDateInPeriod(dateIso, period, now);
    });
  }, [eventAttendanceList, period, now]);

  // 4. Filter Custom Events by selected period
  const filteredCustomEventsByPeriod = useMemo(() => {
    return (customEvents || []).filter((ev) => {
      const dateIso = (ev as any).tanggal || '';
      return checkDateInPeriod(dateIso, period, now);
    });
  }, [customEvents, period, now]);

  // 4B. Filter Absensi Kehadiran Kepala Lingkungan (berdasarkan Agenda Kelurahan) sesuai periode
  const filteredAbsensiAgendaByPeriod = useMemo(() => {
    return (absensiAgendaList || [])
      .filter((rec) => rec && rec.tanggalKegiatan && checkDateInPeriod(rec.tanggalKegiatan, period, now))
      .sort((a, b) => (b.tanggalKegiatan || '').localeCompare(a.tanggalKegiatan || ''));
  }, [absensiAgendaList, period, now]);

  // 4C. Filter Absensi Apel Pagi sesuai periode
  const filteredApelByPeriod = useMemo(() => {
    return (absensiApelList || [])
      .filter((rec) => rec && rec.tanggal && checkDateInPeriod(rec.tanggal, period, now))
      .sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || ''));
  }, [absensiApelList, period, now]);

  // 4D. Filter Jadwal Posko (Trantibum, Banjir, Bersih Sampah) sesuai periode
  const filteredPoskoByPeriod = useMemo(() => {
    return (jadwalPoskoList || [])
      .filter((p) => p && p.tanggal && checkDateInPeriod(p.tanggal, period, now));
  }, [jadwalPoskoList, period, now]);

  // Target hari kalender berjalan dalam periode terpilih (untuk Konsistensi Laporan Harian 15%)
  const konsistensiTargetHari = useMemo(
    () => getElapsedCalendarDaysInPeriod(period, now),
    [period, now]
  );

  // Kepling specific reports
  const myReports = useMemo(() => {
    if (mode !== 'kepling') return [];
    return filteredReportsByPeriod.filter((r) => isReportMatchingKepling(r, activeAccount));
  }, [filteredReportsByPeriod, activeAccount, mode]);

  // Admin filtered reports for Virtual Windowing feed
  const adminFilteredReports = useMemo(() => {
    if (mode !== 'super_admin') return [];
    return filteredReportsByPeriod.filter((rep) => {
      if (adminReportKeplingFilter !== 'ALL') {
        if (rep.namaKepling?.trim().toLowerCase() !== adminReportKeplingFilter.trim().toLowerCase()) {
          return false;
        }
      }
      if (!adminReportSearch) return true;
      const term = adminReportSearch.toLowerCase();
      return (
        (rep.namaKepling || '').toLowerCase().includes(term) ||
        (rep.jabatan || '').toLowerCase().includes(term) ||
        (rep.tanggal || '').toLowerCase().includes(term) ||
        (rep.hari || '').toLowerCase().includes(term) ||
        (rep.kinerja?.kegiatanLainnya || '').toLowerCase().includes(term) ||
        (rep.kinerja?.opsirPbbKeterangan || '').toLowerCase().includes(term) ||
        (rep.kinerja?.perlinsosKeterangan || '').toLowerCase().includes(term)
      );
    });
  }, [mode, filteredReportsByPeriod, adminReportKeplingFilter, adminReportSearch]);

  // All time Kepling reports (for calculating total days logged)
  const myAllTimeReports = useMemo(() => {
    if (mode !== 'kepling') return [];
    return reports.filter((r) => isReportMatchingKepling(r, activeAccount));
  }, [reports, activeAccount, mode]);

  // Capaian aggregasi untuk Single Kepling
  const myStats = useMemo(() => {
    // Ambil realisasi PBB riil dari data SPPT (Wajib Pajak yang berstatus Sudah Bayar)
    const pbbFromSppt = myPbbStats ? myPbbStats.wpLunas : 0;

    let reportedPbb = 0;
    let totalPerlinsos = 0;
    let totalIkd = 0;
    let totalBpjs = 0;

    myReports.forEach((r) => {
      reportedPbb += Number(r.kinerja?.opsirPbbWp) || 0;
      totalPerlinsos += Number(r.kinerja?.perlinsosKk) || 0;
      totalIkd += Number(r.kinerja?.ikdOrang) || 0;
      totalBpjs += Number(r.kinerja?.bpjsKetenagakerjaanOrang) || 0;
    });

    const uniqueDays = new Set(myReports.map((r) => getReportIsoDate(r)));
    const allUniqueDays = new Set(myAllTimeReports.map((r) => getReportIsoDate(r)));

    return {
      totalPbb: myPbbStats !== undefined ? pbbFromSppt : reportedPbb,
      totalPerlinsos,
      totalIkd,
      totalBpjs,
      laporanCount: myReports.length,
      hariMelapor: uniqueDays.size,
      totalHariMelaporAllTime: allUniqueDays.size,
    };
  }, [myReports, myAllTimeReports, myPbbStats]);

  // Raw reported stats map for modal and calculations
  const reportedStatsMap = useMemo(() => {
    const map: Record<
      string,
      { pbb: number; perlinsos: number; ikd: number; bpjs: number; reportCount: number }
    > = {};

    KEPLING_ACCOUNTS.forEach((k) => {
      const kReports = filteredReportsByPeriod.filter((r) => isReportMatchingKepling(r, k));

      let pbbReported = 0;
      let perlinsos = 0;
      let ikd = 0;
      let bpjs = 0;

      kReports.forEach((r) => {
        pbbReported += Number(r.kinerja?.opsirPbbWp) || 0;
        perlinsos += Number(r.kinerja?.perlinsosKk) || 0;
        ikd += Number(r.kinerja?.ikdOrang) || 0;
        bpjs += Number(r.kinerja?.bpjsKetenagakerjaanOrang) || 0;
      });

      // Ambil Realisasi PBB riil dari data SPPT yang lunas pada periode aktif ini (Opsi A)
      const lkNum = k.nomorLingkungan;
      const lkSummary = periodPbbOverview.lingkunganSummaries.find((s) => s.lingkungan === lkNum);
      const pbb = lkSummary !== undefined ? lkSummary.wpLunas : pbbReported;

      map[k.id] = {
        pbb,
        perlinsos,
        ikd,
        bpjs,
        reportCount: kReports.length,
      };
    });

    return map;
  }, [filteredReportsByPeriod, periodPbbOverview.lingkunganSummaries]);

  // Memori Kunjungan Harian (prioritas live state, props, lalu getLocalKunjunganList)
  const effectiveKunjunganList = useMemo(() => {
    if (Array.isArray(liveKunjunganList)) return liveKunjunganList;
    if (Array.isArray(kunjunganList)) return kunjunganList;
    return getLocalKunjunganList();
  }, [liveKunjunganList, kunjunganList]);

  // Filter Kunjungan Warga berdasarkan Periode Terpilih (ketat sesuai rentang tanggal periode aktif)
  const filteredKunjunganByPeriod = useMemo(() => {
    if (period === 'ALL') {
      return effectiveKunjunganList;
    }
    return effectiveKunjunganList.filter((kj: any) => {
      if (!kj) return false;
      const dateIso =
        getReportIsoDate(kj) ||
        (kj.tanggal && String(kj.tanggal).match(/^\d{4}-\d{2}-\d{2}$/) ? String(kj.tanggal) : '') ||
        toWibIsoDate(kj.createdAt);
      return checkDateInPeriod(dateIso, period, now);
    });
  }, [effectiveKunjunganList, period, now]);

  // Aggregasi untuk Seluruh 24 Kepling (9 Kriteria Kinerja Terpadu - Total 100%)
  const keplingSummaryList = useMemo(() => {
    // Dynamic Posko & Poskamling target based on period
    const isWeeklyOrDaily =
      period === 'TODAY' ||
      period === 'HARIAN' ||
      period === 'THIS_WEEK' ||
      period === 'LAST_WEEK' ||
      period === '7_DAYS' ||
      period.startsWith('WEEK_');
    const isYearlyOrAll = period === 'THIS_YEAR' || period.startsWith('YEAR_') || period === 'ALL';
    const targetPoskamlingPeriod =
      period === 'TODAY' || period === 'HARIAN'
        ? 1
        : isWeeklyOrDaily
        ? 2
        : isYearlyOrAll
        ? 96
        : isQuarterPeriod
        ? 24
        : 8;

    return KEPLING_ACCOUNTS.map((k, index) => {
      const kReports = filteredReportsByPeriod.filter((r) => isReportMatchingKepling(r, k));

      const reported = reportedStatsMap[k.id] || {
        pbb: 0,
        perlinsos: 0,
        ikd: 0,
        bpjs: 0,
        reportCount: 0,
      };

      const targetConfig = targetsMap[k.id];

      const rawAnnualPerlinsos =
        targetConfig?.targetPerlinsos ??
        DEFAULT_PERLINSOS_TARGETS[(k.nomorLingkungan || index + 1) - 1] ??
        300;
      const monthlyTargetPerlinsos = Math.max(1, Math.round(rawAnnualPerlinsos / 12));
      const targetPerlinsos = isCumulativePeriod
        ? rawAnnualPerlinsos
        : isQuarterPeriod
        ? monthlyTargetPerlinsos * 3
        : monthlyTargetPerlinsos;

      const lkNum = k.nomorLingkungan || index + 1;
      const lkSummary = periodPbbOverview.lingkunganSummaries.find((s) => s.lingkungan === lkNum);
      const allTimeLkSummary = pbbOverview.lingkunganSummaries.find((s) => s.lingkungan === lkNum);

      const rawAnnualTarget =
        targetConfig?.targetPbb && targetConfig.targetPbb !== 100
          ? targetConfig.targetPbb
          : allTimeLkSummary && allTimeLkSummary.totalWp > 0
          ? allTimeLkSummary.totalWp
          : targetConfig?.targetPbb || 100;

      const monthlyTargetPbb = Math.max(1, Math.round(rawAnnualTarget / 12));
      const targetPbb = isCumulativePeriod
        ? rawAnnualTarget
        : isQuarterPeriod
        ? monthlyTargetPbb * 3
        : monthlyTargetPbb;

      const rawAnnualIkd = targetConfig?.targetIkd ?? 50;
      const monthlyTargetIkd = Math.max(1, Math.round(rawAnnualIkd / 12));
      const targetIkd = isCumulativePeriod
        ? rawAnnualIkd
        : isQuarterPeriod
        ? monthlyTargetIkd * 3
        : monthlyTargetIkd;

      const rawAnnualBpjs =
        targetConfig?.targetBpjs && targetConfig.targetBpjs >= 50 ? targetConfig.targetBpjs : 50;
      const monthlyTargetBpjs = Math.max(1, Math.round(rawAnnualBpjs / 12));
      const targetBpjs = isCumulativePeriod
        ? rawAnnualBpjs
        : isQuarterPeriod
        ? monthlyTargetBpjs * 3
        : monthlyTargetBpjs;

      const effective = calculateEffectiveKinerja(reported, targetConfig, index, shouldApply2026Baseline);

      const uniqueDays = new Set(
        kReports
          .filter((r) => {
            const isAutoAttendance =
              r.id?.startsWith('lap_ag_') ||
              r.id?.startsWith('lap_pk_') ||
              r.id?.startsWith('lap_ap_');
            if (!isAutoAttendance) return true;
            const text = r.kinerja?.kegiatanLainnya || '';
            const hasHadir =
              text.replace(/TIDAK HADIR:/g, '').includes('HADIR:') ||
              text.includes('Hadir:') ||
              text.includes('TERLAMBAT:') ||
              Boolean(r.kinerja?.poskamlingAdaGiat);
            const hasNumericKinerja =
              Number(r.kinerja?.opsirPbbWp || 0) > 0 ||
              Number(r.kinerja?.perlinsosKk || 0) > 0 ||
              Number(r.kinerja?.ikdOrang || 0) > 0 ||
              Number(r.kinerja?.bpjsKetenagakerjaanOrang || 0) > 0 ||
              Number(r.jumlahDokumentasi || 0) > 0;
            return hasHadir || hasNumericKinerja;
          })
          .map((r) => getReportIsoDate(r))
      );
      const hariMelapor = uniqueDays.size;

      // 1. REALISASI PBB-P2 (Bobot 20%)
      const pbbPercentage =
        targetPbb > 0
          ? Math.round((effective.pbb / targetPbb) * 100)
          : lkSummary && lkSummary.persentaseWpLunas > 0
          ? Math.round(lkSummary.persentaseWpLunas)
          : 0;

      // 2. PENDATAAN PERLINSOS (Bobot 10%)
      const perlinsosPercentage =
        targetPerlinsos > 0 ? Math.round((effective.perlinsos / targetPerlinsos) * 100) : 0;

      // 3. AKTIVASI IKD (Bobot 10%)
      const ikdPercentage = targetIkd > 0 ? Math.round((effective.ikd / targetIkd) * 100) : 0;

      // 4. BPJS KETENAGAKERJAAN (Bobot 10%)
      const bpjsPercentage = targetBpjs > 0 ? Math.round((effective.bpjs / targetBpjs) * 100) : 0;

      // 5. KUNJUNGAN WARGA (Bobot 10% - disaring ketat sesuai periode aktif)
      const kKunjunganRecords = filteredKunjunganByPeriod.filter((kj: any) =>
        isKunjunganMatchingKepling(kj, k)
      );
      const targetKunjunganHarian = targetPerlinsos;
      const totalKunjungan = kKunjunganRecords.length;
      const kunjunganPercentage =
        targetPerlinsos > 0 ? Math.round((totalKunjungan / targetPerlinsos) * 100) : 0;

      // 6. POSKO & POSKAMLING (Bobot 10% - Trantibum, Banjir, Bersih Sampah + Poskamling Manual)
      const validPoskoCount = filteredPoskoByPeriod.filter((posko) => {
        const petugas = (posko.petugasKepling || []).find(
          (p) =>
            p.keplingId === k.id ||
            p.nomorLingkungan === k.nomorLingkungan ||
            p.namaKepling?.trim().toLowerCase() === k.nama.trim().toLowerCase()
        );
        return petugas ? isKeplingPoskoDutyScored(posko, petugas) : false;
      }).length;

      const poskoTidakHadirCount = filteredPoskoByPeriod.filter((posko) => {
        const petugas = (posko.petugasKepling || []).find(
          (p) =>
            p.keplingId === k.id ||
            p.nomorLingkungan === k.nomorLingkungan ||
            p.namaKepling?.trim().toLowerCase() === k.nama.trim().toLowerCase()
        );
        return petugas?.statusKehadiran === 'Tidak Hadir';
      }).length;

      const manualPoskamlingCount = kReports.filter(
        (r) =>
          !r.id?.startsWith('lap_pk_') &&
          (r.kinerja?.poskamlingAdaGiat === true ||
            (r.kinerja?.poskamlingStatus && r.kinerja.poskamlingStatus !== 'Tidak Ada') ||
            r.dokumentasiFoto?.some((f) => f.kategori === 'poskamling'))
      ).length;

      const targetPoskamlingBulan = targetPoskamlingPeriod;
      const poskamlingCount = validPoskoCount + manualPoskamlingCount;
      const poskamlingPercentage = Math.min(
        100,
        Math.round((poskamlingCount / targetPoskamlingBulan) * 100)
      );

      // 7. APEL PAGI (Bobot 10%)
      let apelHadir = 0;
      let apelTerlambat = 0;
      let apelIzin = 0;
      let apelSakit = 0;
      let apelAlpa = 0;
      let apelScoreSum = 0;

      filteredApelByPeriod.forEach((rec) => {
        const directEntry = rec.entries?.[k.id];
        const matchedEntry =
          directEntry ||
          Object.values(rec.entries || {}).find(
            (e) =>
              e.nomorLingkungan === k.nomorLingkungan ||
              e.namaKepling?.trim().toLowerCase() === k.nama.trim().toLowerCase()
          );
        const st: StatusApelPagi = matchedEntry?.status || 'Hadir';
        if (st === 'Hadir') apelHadir += 1;
        else if (st === 'Terlambat') apelTerlambat += 1;
        else if (st === 'Izin') apelIzin += 1;
        else if (st === 'Sakit') apelSakit += 1;
        else if (st === 'Alpa') apelAlpa += 1;
        apelScoreSum += getApelStatusScore(st);
      });

      const apelTotal = filteredApelByPeriod.length;
      const apelPercentage =
        apelTotal > 0 ? Math.min(100, Math.round((apelScoreSum / apelTotal) * 100)) : 0;

      // 8. KEHADIRAN AGENDA / RAPAT KELURAHAN (Bobot 5%)
      let kehadiranHadir = 0;
      let kehadiranTidakHadir = 0;
      let kehadiranSakit = 0;
      let kehadiranIzin = 0;

      filteredAbsensiAgendaByPeriod.forEach((rec) => {
        const directEntry = rec.entries?.[k.id];
        const matchedEntry =
          directEntry ||
          Object.values(rec.entries || {}).find(
            (e) =>
              e.nomorLingkungan === k.nomorLingkungan ||
              e.namaKepling?.trim().toLowerCase() === k.nama.trim().toLowerCase()
          );
        const st: StatusKehadiranKepling = matchedEntry?.status || 'Hadir';
        if (st === 'Hadir') kehadiranHadir += 1;
        else if (st === 'Tidak Hadir') kehadiranTidakHadir += 1;
        else if (st === 'Sakit') kehadiranSakit += 1;
        else if (st === 'Izin') kehadiranIzin += 1;
      });

      const kehadiranTotal = filteredAbsensiAgendaByPeriod.length;

      const kEventRecords = filteredEventAttendanceByPeriod.filter(
        (e) =>
          e.accountId === k.id ||
          e.nomorLingkungan === k.nomorLingkungan ||
          e.namaKepling?.trim().toLowerCase() === k.nama.trim().toLowerCase()
      );
      const legacyKegiatanHadir = kEventRecords.filter(
        (e) => e.status === 'Hadir' || e.status === 'Dinas Luar'
      ).length;
      const relevantEvents = filteredCustomEventsByPeriod.filter(
        (ev) => ev.required || !ev.targetKeplingIds?.length || ev.targetKeplingIds.includes(k.id)
      );

      const kegiatanHadir = kehadiranTotal > 0 ? kehadiranHadir : legacyKegiatanHadir;
      const agendaPercentage =
        kehadiranTotal > 0
          ? Math.min(100, Math.round((kehadiranHadir / kehadiranTotal) * 100))
          : relevantEvents.length > 0
          ? Math.min(100, Math.round((legacyKegiatanHadir / relevantEvents.length) * 100))
          : 0;
      const kehadiranPercentage = agendaPercentage;
      const kegiatanPercentage = agendaPercentage;

      // 9. KONSISTENSI LAPORAN HARIAN (Bobot 15% - Target = Jumlah Hari Kalender Berjalan)
      const konsistensiPercentage = Math.min(
        100,
        Math.round((hariMelapor / Math.max(1, konsistensiTargetHari)) * 100)
      );

      // 10. PENDAFTARAN UMKM (Otomatis & Real-time dari koleksi `umkm_mangga`, disaring ketat sesuai periode aktif)
      const keplingUmkmItems = umkmList.filter((u) => {
        if (!isUmkmRegisteredByKepling(u, k)) return false;
        return checkDateInPeriod(getUmkmIsoDate(u), period, now);
      });
      const umkmApprovedCount = keplingUmkmItems.filter(isUmkmApprovedTab).length;
      const umkmPendingCount = keplingUmkmItems.filter(isUmkmPending).length;
      const targetUmkm = 5;
      const umkmPercentage = Math.min(100, Math.round((umkmApprovedCount / targetUmkm) * 100));

      // SKOR KOMPOSIT 10 KRITERIA TERPADU (Indeks Kinerja Kepling / IKKT)
      // Poin 1–9 tetap utuh (PBB 20%, Perlinsos 10%, IKD 10%, BPJS TK 10%, Kunjungan 10%,
      // Posko/Poskamling 10%, Apel Pagi 10%, Agenda/Rapat 5%, Konsistensi Lapor 15% = 100%)
      // + Poin 10 Pendaftaran UMKM Terverifikasi Lurah (bobot setara 10%, dinormalisasi ke skala 100)
      // Dikurangi penalti langsung ketidakhadiran tanpa keterangan:
      // - Alpa Apel Pagi: -3.0 Poin / kejadian
      // - Tidak Hadir Agenda/Posko tanpa keterangan: -1.5 Poin / kejadian
      const base9ScoreRaw =
        Math.min(100, pbbPercentage) * 0.20 +
        Math.min(100, perlinsosPercentage) * 0.10 +
        Math.min(100, ikdPercentage) * 0.10 +
        Math.min(100, bpjsPercentage) * 0.10 +
        Math.min(100, kunjunganPercentage) * 0.10 +
        Math.min(100, poskamlingPercentage) * 0.10 +
        Math.min(100, apelPercentage) * 0.10 +
        Math.min(100, agendaPercentage) * 0.05 +
        Math.min(100, konsistensiPercentage) * 0.15;

      const baseCompositeScoreRaw =
        (base9ScoreRaw + Math.min(100, umkmPercentage) * 0.10) / 1.10;

      const totalKegiatanTanpaKeterangan = kehadiranTidakHadir + poskoTidakHadirCount;
      const {
        penaltiApelAlpa,
        penaltiAgendaAlpha,
        totalPenalti: totalPenaltiTanpaKeterangan,
      } = calculatePenaltiTanpaKeterangan(apelAlpa, totalKegiatanTanpaKeterangan);

      const compositeScoreRaw = Math.max(0, baseCompositeScoreRaw - totalPenaltiTanpaKeterangan);
      const compositeScore = Math.min(100, Math.round(compositeScoreRaw));
      const compositeScoreDecimal = Number(compositeScoreRaw.toFixed(1));
      const baseCompositeScoreDecimal = Number(Math.min(100, baseCompositeScoreRaw).toFixed(1));

      return {
        kepling: k,
        reportCount: kReports.length,
        hariMelapor,
        konsistensiTargetHari,
        konsistensiPercentage,
        // Poin 10: Pendaftaran UMKM (Real-Time)
        umkmApprovedCount,
        umkmPendingCount,
        targetUmkm,
        umkmPercentage,
        // Pilar Dasar
        pbb: effective.pbb,
        perlinsos: effective.perlinsos,
        ikd: effective.ikd,
        bpjs: effective.bpjs,
        reportedPerlinsos: reported.perlinsos,
        targetPerlinsos,
        targetPbb,
        rawAnnualTarget,
        targetIkd,
        targetBpjs,
        perlinsosPercentage,
        pbbPercentage,
        ikdPercentage,
        bpjsPercentage,
        // Apel Pagi (10%)
        apelHadir,
        apelTerlambat,
        apelIzin,
        apelSakit,
        apelAlpa,
        apelTotal,
        apelPercentage,
        // Agenda Kelurahan (5%)
        kehadiranHadir,
        kehadiranTidakHadir,
        kehadiranSakit,
        kehadiranIzin,
        kehadiranTotal,
        kehadiranPercentage,
        agendaPercentage,
        kegiatanHadir,
        relevantEventsCount: kehadiranTotal > 0 ? kehadiranTotal : relevantEvents.length,
        kegiatanPercentage,
        // Kunjungan & Posko
        totalKunjungan,
        targetKunjunganHarian,
        kunjunganPercentage,
        validPoskoCount,
        poskoTidakHadirCount,
        manualPoskamlingCount,
        poskamlingCount,
        targetPoskamlingBulan,
        poskamlingPercentage,
        // Penalti Kedisiplinan (Tanpa Keterangan)
        penaltiApelAlpa,
        penaltiAgendaAlpha,
        totalPenaltiTanpaKeterangan,
        baseCompositeScoreDecimal,
        // Skor Komposit
        compositeScore,
        compositeScoreDecimal,

        score: compositeScore,
        isPerlinsosOverridden: effective.isPerlinsosOverridden,
        isOverridden: effective.isOverridden,
        catatanPenyesuaian: targetConfig?.catatanPenyesuaian || '',
      };
    });
  }, [
    period,
    isCumulativePeriod,
    isQuarterPeriod,
    shouldApply2026Baseline,
    now,
    filteredReportsByPeriod,
    reportedStatsMap,
    targetsMap,
    filteredAbsensiAgendaByPeriod,
    filteredApelByPeriod,
    filteredPoskoByPeriod,
    filteredEventAttendanceByPeriod,
    filteredCustomEventsByPeriod,
    filteredKunjunganByPeriod,
    konsistensiTargetHari,
    periodPbbOverview.lingkunganSummaries,
    pbbOverview.lingkunganSummaries,
    umkmList,
  ]);

  // Sorted leaderboard - Mendukung Pengurutan Komposit 9 Kriteria & Kriteria Spesifik
  const sortedLeaderboard = useMemo(() => {
    return [...keplingSummaryList].sort((a, b) => {
      if (leaderboardSort === 'APEL') {
        if (b.apelPercentage !== a.apelPercentage) return b.apelPercentage - a.apelPercentage;
        if (b.apelHadir !== a.apelHadir) return b.apelHadir - a.apelHadir;
      } else if (leaderboardSort === 'KEHADIRAN' || leaderboardSort === 'KEGIATAN') {
        if (b.agendaPercentage !== a.agendaPercentage) return b.agendaPercentage - a.agendaPercentage;
        if (b.kehadiranHadir !== a.kehadiranHadir) return b.kehadiranHadir - a.kehadiranHadir;
      } else if (leaderboardSort === 'KONSISTENSI') {
        if (b.konsistensiPercentage !== a.konsistensiPercentage)
          return b.konsistensiPercentage - a.konsistensiPercentage;
        if (b.hariMelapor !== a.hariMelapor) return b.hariMelapor - a.hariMelapor;
      } else if (leaderboardSort === 'PERLINSOS') {
        if (b.perlinsosPercentage !== a.perlinsosPercentage)
          return b.perlinsosPercentage - a.perlinsosPercentage;
        if (b.perlinsos !== a.perlinsos) return b.perlinsos - a.perlinsos;
      } else if (leaderboardSort === 'IKD') {
        if (b.ikdPercentage !== a.ikdPercentage) return b.ikdPercentage - a.ikdPercentage;
        if (b.ikd !== a.ikd) return b.ikd - a.ikd;
      } else if (leaderboardSort === 'PBB') {
        if (b.pbbPercentage !== a.pbbPercentage) return b.pbbPercentage - a.pbbPercentage;
        if (b.pbb !== a.pbb) return b.pbb - a.pbb;
      } else if (leaderboardSort === 'BPJS') {
        if (b.bpjsPercentage !== a.bpjsPercentage) return b.bpjsPercentage - a.bpjsPercentage;
        if (b.bpjs !== a.bpjs) return b.bpjs - a.bpjs;
      } else if (leaderboardSort === 'KUNJUNGAN') {
        if (b.totalKunjungan !== a.totalKunjungan) return b.totalKunjungan - a.totalKunjungan;
        if (b.kunjunganPercentage !== a.kunjunganPercentage)
          return b.kunjunganPercentage - a.kunjunganPercentage;
      } else if (leaderboardSort === 'POSKAMLING') {
        if (b.poskamlingCount !== a.poskamlingCount) return b.poskamlingCount - a.poskamlingCount;
        if (b.poskamlingPercentage !== a.poskamlingPercentage)
          return b.poskamlingPercentage - a.poskamlingPercentage;
      } else if (leaderboardSort === 'UMKM') {
        if (b.umkmApprovedCount !== a.umkmApprovedCount)
          return b.umkmApprovedCount - a.umkmApprovedCount;
        if (b.umkmPendingCount !== a.umkmPendingCount)
          return b.umkmPendingCount - a.umkmPendingCount;
        if (b.umkmPercentage !== a.umkmPercentage) return b.umkmPercentage - a.umkmPercentage;
      } else {
        // 'KOMPOSIT' (Default: 10 Kriteria Terpadu)
        if (b.compositeScoreDecimal !== a.compositeScoreDecimal) {
          return b.compositeScoreDecimal - a.compositeScoreDecimal;
        }
      }

      // Tie-breakers
      if (b.compositeScoreDecimal !== a.compositeScoreDecimal)
        return b.compositeScoreDecimal - a.compositeScoreDecimal;
      if (b.pbbPercentage !== a.pbbPercentage) return b.pbbPercentage - a.pbbPercentage;
      if (b.perlinsosPercentage !== a.perlinsosPercentage)
        return b.perlinsosPercentage - a.perlinsosPercentage;
      if (b.reportCount !== a.reportCount) return b.reportCount - a.reportCount;
      return (a.kepling.nomorLingkungan || 0) - (b.kepling.nomorLingkungan || 0);
    });
  }, [keplingSummaryList, leaderboardSort]);

  // 1. Peringkat Resmi Komposit Bulanan 24 Kepling
  const monthlyCompositeRanking = useMemo(() => {
    return [...keplingSummaryList].sort((a, b) => {
      if (b.compositeScoreDecimal !== a.compositeScoreDecimal) {
        return b.compositeScoreDecimal - a.compositeScoreDecimal;
      }
      if (b.pbbPercentage !== a.pbbPercentage) return b.pbbPercentage - a.pbbPercentage;
      if (b.perlinsosPercentage !== a.perlinsosPercentage)
        return b.perlinsosPercentage - a.perlinsosPercentage;
      if (b.reportCount !== a.reportCount) return b.reportCount - a.reportCount;
      return (a.kepling.nomorLingkungan || 0) - (b.kepling.nomorLingkungan || 0);
    });
  }, [keplingSummaryList]);

  // 2. 5 Akun Kepling dengan Nilai Capaian Terendah Setiap Bulannya (5 Terbawah)
  const monthlyBottom5Accounts = useMemo(() => {
    if (monthlyCompositeRanking.length <= 5) return monthlyCompositeRanking;
    return monthlyCompositeRanking.slice(-5);
  }, [monthlyCompositeRanking]);

  const monthlyBottom5Ids = useMemo(() => {
    return new Set(monthlyBottom5Accounts.map((item) => item.kepling.id));
  }, [monthlyBottom5Accounts]);

  const monthlyBottom5NomorLingkungan = useMemo(() => {
    return new Set(monthlyBottom5Accounts.map((item) => item.kepling.nomorLingkungan));
  }, [monthlyBottom5Accounts]);

  useEffect(() => {
    try {
      const b5Array = Array.from(monthlyBottom5Ids);
      localStorage.setItem('sikepling_bottom5_monthly_kepling_ids', JSON.stringify(b5Array));
      window.dispatchEvent(new CustomEvent('sikepling_bottom5_updated', { detail: b5Array }));
    } catch {}
  }, [monthlyBottom5Ids]);

  const myPerformanceData = useMemo(() => {
    if (mode !== 'kepling') return null;
    const idx = monthlyCompositeRanking.findIndex(
      (item) =>
        item.kepling.id === activeAccount.id ||
        item.kepling.nomorLingkungan === activeAccount.nomorLingkungan ||
        item.kepling.nama.trim().toLowerCase() === activeAccount.nama.trim().toLowerCase()
    );
    if (idx === -1) return null;
    const item = monthlyCompositeRanking[idx];
    const rank = idx + 1;
    const isBottom5 =
      monthlyBottom5Ids.has(item.kepling.id) ||
      (item.kepling.nomorLingkungan ? monthlyBottom5NomorLingkungan.has(item.kepling.nomorLingkungan) : false) ||
      rank >= 20;
    const isTop3 = rank <= 3;
    const isTop10 = rank <= 10;

    return {
      rank,
      totalKepling: monthlyCompositeRanking.length || 24,
      item,
      isBottom5,
      isTop3,
      isTop10,
      score: item.compositeScoreDecimal,
    };
  }, [monthlyCompositeRanking, monthlyBottom5Ids, monthlyBottom5NomorLingkungan, activeAccount, mode]);

  const displayedKeplingCards = useMemo(() => {
    if (!searchQuery.trim()) return sortedLeaderboard;
    const q = searchQuery.toLowerCase();
    return sortedLeaderboard.filter(
      (item) =>
        item.kepling.nama.toLowerCase().includes(q) ||
        item.kepling.lingkungan.toLowerCase().includes(q) ||
        item.kepling.jabatan.toLowerCase().includes(q)
    );
  }, [sortedLeaderboard, searchQuery]);

  // Total agregat kelurahan
  const kelurahanTotals = useMemo(() => {
    let totalPbb = 0;
    let totalPerlinsos = 0;
    let totalTargetPerlinsos = 0;
    let totalIkd = 0;
    let totalTargetIkd = 0;
    let totalBpjs = 0;
    let totalTargetBpjs = 0;
    let totalKunjunganSum = 0;
    let totalKeplingHadir = 0;
    let totalKeplingTidakHadir = 0;
    let totalKeplingSakitIzin = 0;
    let totalSlotsKehadiran = 0;
    let sumApelPct = 0;
    let totalApelHadir = 0;
    let totalApelTerlambat = 0;
    let totalApelAlpa = 0;
    let sumKonsistensiPct = 0;
    let totalUmkmKeplingApproved = 0;
    let totalUmkmKeplingPending = 0;
    let totalTargetUmkm = 0;
    let totalReports = filteredReportsByPeriod.length;

    keplingSummaryList.forEach((item) => {
      totalPbb += item.pbb;
      totalPerlinsos += item.perlinsos;
      totalTargetPerlinsos += item.targetPerlinsos;
      totalIkd += item.ikd;
      totalTargetIkd += item.targetIkd;
      totalBpjs += item.bpjs;
      totalTargetBpjs += item.targetBpjs;
      totalKunjunganSum += item.totalKunjungan;
      totalKeplingHadir += item.kehadiranHadir;
      totalKeplingTidakHadir += item.kehadiranTidakHadir;
      totalKeplingSakitIzin += item.kehadiranSakit + item.kehadiranIzin;
      totalSlotsKehadiran += item.kehadiranTotal;
      sumApelPct += item.apelPercentage;
      totalApelHadir += item.apelHadir;
      totalApelTerlambat += item.apelTerlambat;
      totalApelAlpa += item.apelAlpa;
      sumKonsistensiPct += item.konsistensiPercentage;
      totalUmkmKeplingApproved += item.umkmApprovedCount;
      totalUmkmKeplingPending += item.umkmPendingCount;
      totalTargetUmkm += item.targetUmkm;
    });

    const totalAgendaTercatat = filteredAbsensiAgendaByPeriod.length;
    const avgKehadiranRate =
      totalSlotsKehadiran > 0 ? Math.round((totalKeplingHadir / totalSlotsKehadiran) * 100) : 0;

    const totalApelHari = filteredApelByPeriod.length;
    const avgApelRate = totalApelHari > 0 ? Math.round(sumApelPct / 24) : 0;
    const avgKonsistensiRate = Math.round(sumKonsistensiPct / 24);

    const periodKunjunganCount = filteredKunjunganByPeriod.length;
    const totalKunjungan = Math.max(totalKunjunganSum, periodKunjunganCount);

    const activeKeplingCount = keplingSummaryList.filter((k) => k.reportCount > 0).length;
    const kepatuhanRate = Math.round((activeKeplingCount / 24) * 100);
    const perlinsosPercentage =
      totalTargetPerlinsos > 0 ? Math.round((totalPerlinsos / totalTargetPerlinsos) * 100) : 0;
    const ikdPercentage = totalTargetIkd > 0 ? Math.round((totalIkd / totalTargetIkd) * 100) : 0;
    const bpjsPercentage =
      totalTargetBpjs > 0 ? Math.round((totalBpjs / totalTargetBpjs) * 100) : 0;
    const kunjunganPercentage =
      totalTargetPerlinsos > 0 ? Math.round((totalKunjungan / totalTargetPerlinsos) * 100) : 0;
    const umkmKeplingPercentage =
      totalTargetUmkm > 0 ? Math.min(100, Math.round((totalUmkmKeplingApproved / totalTargetUmkm) * 100)) : 0;

    return {
      totalPbb,
      totalPerlinsos,
      totalTargetPerlinsos,
      perlinsosPercentage,
      totalIkd,
      totalTargetIkd,
      ikdPercentage,
      totalBpjs,
      totalTargetBpjs,
      bpjsPercentage,
      totalKunjungan,
      kunjunganPercentage,
      totalReports,
      activeKeplingCount,
      kepatuhanRate,
      totalAgendaTercatat,
      totalKeplingHadir,
      totalKeplingTidakHadir,
      totalKeplingSakitIzin,
      totalSlotsKehadiran,
      avgKehadiranRate,
      totalApelHari,
      avgApelRate,
      totalApelHadir,
      totalApelTerlambat,
      totalApelAlpa,
      avgKonsistensiRate,
      konsistensiTargetHari,
      totalUmkmKeplingApproved,
      totalUmkmKeplingPending,
      totalTargetUmkm,
      umkmKeplingPercentage,
    };
  }, [
    filteredReportsByPeriod,
    filteredAbsensiAgendaByPeriod,
    filteredApelByPeriod,
    konsistensiTargetHari,
    keplingSummaryList,
    filteredKunjunganByPeriod,
  ]);

  // Rincian Riwayat Kehadiran Agenda Kelurahan milik Kepling aktif
  const myRecentAgendaAttendance = useMemo(() => {
    if (mode !== 'kepling') return [];
    return filteredAbsensiAgendaByPeriod.slice(0, 6).map((rec) => {
      const directEntry = rec.entries?.[activeAccount.id];
      const matchedEntry =
        directEntry ||
        Object.values(rec.entries || {}).find(
          (e) =>
            e.nomorLingkungan === activeAccount.nomorLingkungan ||
            e.namaKepling?.trim().toLowerCase() === activeAccount.nama.trim().toLowerCase()
        );
      return {
        id: rec.id,
        agendaId: rec.agendaId,
        namaKegiatan: rec.namaKegiatan,
        tanggalKegiatan: rec.tanggalKegiatan,
        lokasi: rec.lokasi,
        status: (matchedEntry?.status || 'Hadir') as StatusKehadiranKepling,
        catatan: matchedEntry?.catatan || '',
      };
    });
  }, [mode, filteredAbsensiAgendaByPeriod, activeAccount]);

  // Rincian Riwayat Apel Pagi milik Kepling aktif
  const myRecentApelAttendance = useMemo(() => {
    if (mode !== 'kepling') return [];
    return filteredApelByPeriod.slice(0, 6).map((rec) => {
      const directEntry = rec.entries?.[activeAccount.id];
      const matchedEntry =
        directEntry ||
        Object.values(rec.entries || {}).find(
          (e) =>
            e.nomorLingkungan === activeAccount.nomorLingkungan ||
            e.namaKepling?.trim().toLowerCase() === activeAccount.nama.trim().toLowerCase()
        );
      return {
        id: rec.id,
        tanggal: rec.tanggal,
        waktuApel: rec.waktuApel || '07.30 - 08.00 WIB',
        status: (matchedEntry?.status || 'Hadir') as StatusApelPagi,
        jamHadir: matchedEntry?.jamHadir || '',
        catatan: matchedEntry?.catatan || '',
      };
    });
  }, [mode, filteredApelByPeriod, activeAccount]);

  const officialPeriodSummaryHeading = `Evaluasi Capaian Kinerja Kepala Lingkungan — Periode ${getPeriodLabel(
    period,
    now
  )}`;

  const handlePrint = () => {
    const todayStr = formatCalendarIsoDate(now);
    const printTitle = parsedQuarterPeriod
      ? `EVALUASI_CAPAIAN_KINERJA_KEPLING_TRIWULAN_${parsedQuarterPeriod.meta.roman}_${parsedQuarterPeriod.year}`
      : `REKAP_CAPAIAN_KINERJA_KEPLING_${todayStr}`;
    printOfficialDocument('lembar-cetak-rekap-capaian', printTitle);
  };

  return (
    <div id="lembar-cetak-rekap-capaian" className="space-y-6">
      {/* Kop Resmi Khusus Cetak / Ekspor PDF */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-3 mb-4 text-center space-y-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
          Pemerintah Kota Medan · Kecamatan Medan Tuntungan · Kelurahan Mangga
        </p>
        <h1 className="text-sm font-black text-slate-950 uppercase tracking-tight">
          {officialPeriodSummaryHeading}
        </h1>
        <p className="text-[10px] text-slate-600">
          Jl. Tembakau Raya No. 35A, Perumnas Simalingkar, Medan 20141 · Dicetak pada{' '}
          {new Date().toLocaleDateString('id-ID', {
            timeZone: 'Asia/Jakarta',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
      </div>

      {/* Compact White Header Card — Clean Light Civic */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
        {/* Row 1: Title + Primary Sub-Period Filter */}
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight truncate">
              {mode === 'kepling'
                ? `Capaian Kinerja ${activeAccount.lingkungan}`
                : 'Capaian Kinerja 24 Kepling'}
            </h2>
            <p className="text-xs font-semibold text-[#059669] mt-0.5 leading-snug print:hidden">
              {officialPeriodSummaryHeading}
            </p>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5 truncate">
              {mode === 'kepling'
                ? 'Akumulasi pencapaian 10 kriteria kinerja terpadu lingkungan Anda.'
                : 'Monitoring evaluasi 10 kriteria kinerja terpadu seluruh 24 Lingkungan Kelurahan Mangga.'}
            </p>
          </div>

          <div className="shrink-0 print:hidden">
            <select
              aria-label="Pilih Periode Capaian"
              value={period}
              onChange={(e) => handleSelectPeriodValue(e.target.value)}
              className="h-9 max-w-[170px] sm:max-w-[250px] px-2.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669] cursor-pointer truncate"
            >
              <optgroup label="Harian">
                <option value="TODAY">Hari Ini</option>
              </optgroup>
              <optgroup label="Peringkat Per Minggu">
                <option value="THIS_WEEK">Minggu Ini (Berjalan)</option>
                <option value="LAST_WEEK">Minggu Lalu</option>
                <option value="7_DAYS">7 Hari Terakhir</option>
                <option value="WEEK_1">Minggu I (Tgl 1 - 7)</option>
                <option value="WEEK_2">Minggu II (Tgl 8 - 14)</option>
                <option value="WEEK_3">Minggu III (Tgl 15 - 21)</option>
                <option value="WEEK_4">Minggu IV (Tgl 22 - Akhir)</option>
              </optgroup>
              <optgroup label="Peringkat Per Bulan">
                <option value="THIS_MONTH">
                  Bulan Ini ({INDONESIAN_MONTH_NAMES[now.getMonth()]} {now.getFullYear()})
                </option>
                {Array.from({ length: now.getMonth() }, (_, i) => {
                  const mIdx = now.getMonth() - 1 - i;
                  const mNum = String(mIdx + 1).padStart(2, '0');
                  const mName = INDONESIAN_MONTH_NAMES[mIdx];
                  const val = `MONTH_${now.getFullYear()}-${mNum}`;
                  return (
                    <option key={val} value={val}>
                      Bulan {mName} {now.getFullYear()}
                    </option>
                  );
                })}
              </optgroup>
              <optgroup label={`Peringkat Per Triwulan (${selectedQuarterYear})`}>
                {QUARTER_OPTIONS.map((q) => {
                  const val = buildQuarterPeriod(selectedQuarterYear, q.quarter);
                  return (
                    <option key={val} value={val}>
                      {q.label} {selectedQuarterYear}
                    </option>
                  );
                })}
              </optgroup>
              <optgroup label="Peringkat Per Tahun">
                <option value="THIS_YEAR">Tahun {currentWibYear} (Tahunan)</option>
                {archiveSelectableYears
                  .filter((yr) => yr !== currentWibYear)
                  .map((yr) => (
                    <option key={`YEAR_${yr}`} value={`YEAR_${yr}`}>
                      Tahun {yr} (Tahunan)
                    </option>
                  ))}
                <option value="ALL">Kumulatif (Semua Waktu)</option>
              </optgroup>
            </select>
          </div>
        </div>

        {/* Row 2: Single-line Action Bar + Period Quick Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3 print:hidden">
          <div className="flex items-center gap-2">
            {mode === 'super_admin' ? (
              <button
                type="button"
                onClick={() => {
                  setEditingKepling(null);
                  setIsModalEditOpen(true);
                }}
                className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                title="Atur Target PERLINSOS dan Edit Capaian 24 Kepling"
              >
                <Sliders className="w-3.5 h-3.5 shrink-0" />
                <span>Atur Target</span>
              </button>
            ) : onNavigateToForm ? (
              <button
                type="button"
                onClick={onNavigateToForm}
                className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>Input Laporan</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePrint}
                className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Cetak Rekap</span>
              </button>
            )}

            {/* Secondary Dropdown: Aksi */}
            <div ref={aksiMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsAksiOpen((prev) => !prev)}
                aria-expanded={isAksiOpen}
                aria-haspopup="menu"
                className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <span>Aksi</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                    isAksiOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isAksiOpen && (
                <div
                  role="menu"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-52 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-40 space-y-0.5 animate-fade-in"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsAksiOpen(false);
                      handlePrint();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Cetak Rekapitulasi</span>
                  </button>
                  {onOpenAbsensiKepling && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAksiOpen(false);
                        onOpenAbsensiKepling();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-[#059669] shrink-0" />
                      <span>Buka Absensi Apel</span>
                    </button>
                  )}
                  {onOpenRekapPbb && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAksiOpen(false);
                        onOpenRekapPbb();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <Coins className="w-4 h-4 text-[#059669] shrink-0" />
                      <span>Buka Rekap PBB</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Compact Light Segmented Period Buttons: Hari Ini, Mingguan, Bulanan, Triwulan, Tahunan */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg w-full sm:w-auto overflow-x-auto">
            <button
              type="button"
              onClick={() => setPeriod('TODAY')}
              className={`flex-1 sm:flex-none px-2 sm:px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                period === 'TODAY'
                  ? 'bg-white text-[#059669] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Hari Ini</span>
            </button>

            <button
              type="button"
              onClick={() => setPeriod('THIS_WEEK')}
              className={`flex-1 sm:flex-none px-2 sm:px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                period === 'THIS_WEEK' || period === 'LAST_WEEK' || period === '7_DAYS' || period.startsWith('WEEK_')
                  ? 'bg-white text-[#059669] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Mingguan</span>
            </button>

            <button
              type="button"
              onClick={() => setPeriod('THIS_MONTH')}
              className={`flex-1 sm:flex-none px-2 sm:px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                period === 'THIS_MONTH' || period.startsWith('MONTH_')
                  ? 'bg-white text-[#059669] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Bulanan</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectQuarter(selectedQuarter, selectedQuarterYear)}
              className={`flex-1 sm:flex-none px-2 sm:px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                isQuarterPeriod
                  ? 'bg-white text-[#059669] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Triwulan</span>
            </button>

            <button
              type="button"
              onClick={() => setPeriod('THIS_YEAR')}
              className={`flex-1 sm:flex-none px-2 sm:px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                period === 'THIS_YEAR' || period.startsWith('YEAR_') || period === 'ALL'
                  ? 'bg-white text-[#059669] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Tahunan</span>
            </button>
          </div>
        </div>

        {/* Sub-Periode Pemilih Triwulan & Tahun (Aktif saat tab Triwulan dipilih) */}
        {isQuarterPeriod && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:hidden">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
              <Calendar className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span>Filter Triwulan &amp; Tahun:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Pilih Triwulan"
                value={selectedQuarter}
                onChange={(e) =>
                  handleSelectQuarter(Number(e.target.value) as QuarterNumber, selectedQuarterYear)
                }
                className="flex-1 sm:flex-none h-9 px-2.5 bg-emerald-50/60 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-950 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669] cursor-pointer"
              >
                {QUARTER_OPTIONS.map((q) => (
                  <option key={q.quarter} value={q.quarter}>
                    {q.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Pilih Tahun Triwulan"
                value={selectedQuarterYear}
                onChange={(e) => handleSelectQuarter(selectedQuarter, Number(e.target.value))}
                className="h-9 px-2.5 bg-emerald-50/60 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-950 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669] cursor-pointer tabular-nums"
              >
                {quarterSelectableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    Tahun {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 1. VIEW KEPLING (SINGLE KEPLING ACHIEVEMENTS)                            */}
      {/* ========================================================================= */}
      {mode === 'kepling' && (
        <div className="space-y-6">
          {/* Profile Card & Keaktifan */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-800 text-white flex items-center justify-center font-black text-lg shadow-md shrink-0">
                {activeAccount.nomorLingkungan || 'KL'}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold uppercase">
                    {activeAccount.lingkungan}
                  </span>
                  <span className="text-xs text-slate-400 font-medium">
                    Kelurahan Mangga
                  </span>
                  {myPerformanceData && (
                    myPerformanceData.isBottom5 ? (
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-red-600 text-white font-black animate-pulse flex items-center gap-1 shadow-xs">
                        🚨 KINERJA KEPLING TERBURUK
                      </span>
                    ) : myPerformanceData.rank === 1 ? (
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black flex items-center gap-1 shadow-xs">
                        🥇 KEPLING TERBAIK I
                      </span>
                    ) : myPerformanceData.rank === 2 ? (
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-slate-300 text-slate-900 font-black flex items-center gap-1 shadow-xs">
                        🥈 KEPLING TERBAIK II
                      </span>
                    ) : myPerformanceData.rank === 3 ? (
                      <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950 font-black flex items-center gap-1 shadow-xs">
                        🥉 KEPLING TERBAIK III
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold border border-slate-300">
                        Peringkat #{myPerformanceData.rank} dari 24
                      </span>
                    )
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  {activeAccount.nama}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeAccount.jabatan}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center flex-1 sm:flex-none sm:min-w-[140px]">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Konsistensi Lapor (15%)
                </span>
                <span className="text-lg font-black text-emerald-700">
                  {myStats.hariMelapor}{' '}
                  <span className="text-xs font-semibold text-slate-500">
                    / {konsistensiTargetHari} Hari
                  </span>
                </span>
                <span className="block text-[10px] font-bold text-emerald-600 mt-0.5">
                  {myPerformanceData?.item?.konsistensiPercentage ??
                    Math.min(
                      100,
                      Math.round((myStats.hariMelapor / Math.max(1, konsistensiTargetHari)) * 100)
                    )}
                  % Kalender Berjalan
                </span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center flex-1 sm:flex-none sm:min-w-[120px]">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Total Laporan Dibuat
                </span>
                <span className="text-lg font-black text-slate-900">
                  {myStats.laporanCount} <span className="text-xs font-semibold text-slate-500">Lap</span>
                </span>
              </div>
              {onNavigateToForm && (
                <button
                  type="button"
                  onClick={onNavigateToForm}
                  className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-colors cursor-pointer hidden md:flex items-center gap-1.5"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>Input Laporan</span>
                </button>
              )}
            </div>
          </div>

          {/* ========================================================================= */}
          {/* LENCANA INDEKS KINERJA KEPLING RESMI (DENGAN PERINGKAT & EVALUASI KHUSUS) */}
          {/* ========================================================================= */}
          {myPerformanceData && (
            <div
              className={`rounded-3xl p-5 sm:p-6 border-2 shadow-xl relative overflow-hidden transition-all ${
                myPerformanceData.isBottom5
                  ? 'bg-gradient-to-r from-red-700 via-rose-700 to-red-800 text-white border-red-400 shadow-red-600/25 ring-2 ring-red-400'
                  : myPerformanceData.rank === 1
                  ? 'bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600 text-slate-950 border-amber-300 shadow-amber-500/20 ring-2 ring-amber-300'
                  : myPerformanceData.rank === 2
                  ? 'bg-gradient-to-r from-slate-200 via-slate-100 to-slate-300 text-slate-900 border-slate-400 shadow-md ring-2 ring-slate-300'
                  : myPerformanceData.rank === 3
                  ? 'bg-gradient-to-r from-amber-700 via-amber-600 to-amber-800 text-white border-amber-400 shadow-md ring-2 ring-amber-400'
                  : myPerformanceData.rank <= 10
                  ? 'bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-900 text-white border-emerald-400 shadow-emerald-700/20'
                  : 'bg-gradient-to-r from-slate-800 via-indigo-950 to-slate-900 text-white border-slate-700 shadow-md'
              }`}
            >
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
                <div className="flex items-start sm:items-center gap-4">
                  <div
                    className={`w-16 h-16 rounded-2xl flex items-center justify-center font-black text-3xl shadow-lg shrink-0 border-2 ${
                      myPerformanceData.isBottom5
                        ? 'bg-white text-red-700 border-red-300 animate-bounce'
                        : myPerformanceData.rank === 1
                        ? 'bg-slate-950 text-amber-400 border-amber-300'
                        : myPerformanceData.rank === 2
                        ? 'bg-slate-800 text-slate-100 border-slate-400'
                        : myPerformanceData.rank === 3
                        ? 'bg-white text-amber-800 border-amber-300'
                        : 'bg-white/10 text-white border-white/20'
                    }`}
                  >
                    {myPerformanceData.isBottom5
                      ? '⚠️'
                      : myPerformanceData.rank === 1
                      ? '🥇'
                      : myPerformanceData.rank === 2
                      ? '🥈'
                      : myPerformanceData.rank === 3
                      ? '🥉'
                      : myPerformanceData.rank <= 10
                      ? '⭐'
                      : '📊'}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider shadow-sm inline-flex items-center gap-1.5 ${
                          myPerformanceData.isBottom5
                            ? 'bg-white text-red-700 border-2 border-red-300'
                            : myPerformanceData.rank === 1
                            ? 'bg-slate-950 text-amber-300 border border-amber-400'
                            : myPerformanceData.rank === 2
                            ? 'bg-slate-900 text-slate-100 border border-slate-400'
                            : myPerformanceData.rank === 3
                            ? 'bg-white text-amber-900 border border-amber-300'
                            : myPerformanceData.rank <= 10
                            ? 'bg-emerald-400 text-emerald-950 font-black'
                            : 'bg-blue-400 text-slate-950 font-black'
                        }`}
                      >
                        {myPerformanceData.isBottom5 && '🚨 LENCANA: KINERJA KEPLING TERBURUK'}
                        {myPerformanceData.rank === 1 && '🥇 LENCANA: KEPLING TERBAIK I'}
                        {myPerformanceData.rank === 2 && '🥈 LENCANA: KEPLING TERBAIK II'}
                        {myPerformanceData.rank === 3 && '🥉 LENCANA: KEPLING TERBAIK III'}
                        {myPerformanceData.rank > 3 && myPerformanceData.rank <= 10 && '⭐ LENCANA: KINERJA SANGAT BAIK'}
                        {myPerformanceData.rank > 10 && !myPerformanceData.isBottom5 && '🔷 LENCANA: KINERJA CUKUP'}
                      </span>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          myPerformanceData.isBottom5
                            ? 'bg-red-950/70 text-red-200 border border-red-300/40'
                            : 'bg-black/20 text-white/90 border border-white/20'
                        }`}
                      >
                        Peringkat {myPerformanceData.rank} dari {myPerformanceData.totalKepling} Kepling
                      </span>

                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-amber-300 text-amber-950 border border-amber-400 flex items-center gap-1 shadow-2xs">
                        <Calendar className="w-3 h-3 text-amber-950" />
                        Periode: {getPeriodLabel(period, now)}
                      </span>
                    </div>

                    <h4 className="text-lg sm:text-xl font-black tracking-tight">
                      {myPerformanceData.isBottom5 ? (
                        <span className="text-white">
                          Status Evaluasi Khusus: Peringkat {myPerformanceData.rank} (5 Terbawah)
                        </span>
                      ) : (
                        <span>
                          Indeks Kinerja Kepling Terpadu: Peringkat {myPerformanceData.rank}
                        </span>
                      )}
                    </h4>

                    <p
                      className={`text-xs max-w-2xl leading-relaxed ${
                        myPerformanceData.isBottom5
                          ? 'text-red-100 font-medium'
                          : myPerformanceData.rank === 1
                          ? 'text-slate-900 font-medium'
                          : 'text-white/80'
                      }`}
                    >
                      {myPerformanceData.isBottom5
                        ? 'Akumulasi skor kinerja bulanan Anda berada di 5 peringkat terbawah dari 24 Kepala Lingkungan. Sangat disarankan untuk segera meningkatkan percepatan realisasi PBB, pemutakhiran data perlinsos, serta patroli ronda poskamling warga.'
                        : myPerformanceData.rank === 1
                        ? 'Selamat! Anda memimpin peringkat kinerja tertinggi se-Kelurahan Mangga pada periode ini. Pertahankan keteladanan dalam kedisiplinan dan pelayanan masyarakat.'
                        : myPerformanceData.rank <= 3
                        ? 'Luar biasa! Anda berada di podium 3 besar Kepala Lingkungan terbaik se-Kelurahan Mangga pada periode ini.'
                        : myPerformanceData.rank <= 10
                        ? 'Kinerja Anda sangat baik dan berada di zona 10 besar keaktifan lingkungan se-Kelurahan Mangga.'
                        : 'Kinerja Anda dalam kategori cukup. Tingkatkan keaktifan dan penyelesaian target untuk mencapai zona 10 besar.'}
                    </p>
                  </div>
                </div>

                <div
                  className={`p-3.5 rounded-2xl text-center min-w-[140px] shrink-0 border shadow-md ${
                    myPerformanceData.isBottom5
                      ? 'bg-red-950/80 border-red-400/60 text-white'
                      : myPerformanceData.rank === 1
                      ? 'bg-slate-950 text-white border-amber-400'
                      : myPerformanceData.rank === 2
                      ? 'bg-slate-900 text-white border-slate-400'
                      : myPerformanceData.rank === 3
                      ? 'bg-amber-950 text-white border-amber-400'
                      : 'bg-black/30 border-white/20 text-white'
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider block opacity-80">
                    Skor Indeks Kinerja
                  </span>
                  <div className="text-3xl font-black tracking-tight mt-0.5">
                    {myPerformanceData.score}
                    <span className="text-xs font-bold ml-1 opacity-70">/100 Poin</span>
                  </div>
                  {(myPerformanceData.item?.totalPenaltiTanpaKeterangan || 0) > 0 && (
                    <span
                      className="inline-block mt-1 text-[10px] font-black px-2 py-0.5 rounded bg-rose-600 text-white border border-rose-300 shadow-2xs"
                      title={`Skor dasar ${myPerformanceData.item?.baseCompositeScoreDecimal} dikurangi potongan ketidakhadiran tanpa keterangan`}
                    >
                      Potongan Alpa: -{myPerformanceData.item?.totalPenaltiTanpaKeterangan} Poin
                    </span>
                  )}
                  <span
                    className={`inline-block mt-1 text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                      myPerformanceData.isBottom5
                        ? 'bg-red-600 text-white'
                        : myPerformanceData.rank <= 3
                        ? 'bg-amber-400 text-slate-950 font-black'
                        : myPerformanceData.rank <= 10
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-700 text-slate-200'
                    }`}
                  >
                    {myPerformanceData.isBottom5 ? '⚠️ 5 Terbawah' : `Top #${myPerformanceData.rank}`}
                  </span>
                </div>
              </div>

              {/* 10 Indikator Breakdown Mini Bar untuk Kepling */}
              {myPerformanceData.item && (
                <div
                  className={`mt-4 pt-3 border-t grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 text-[10px] ${
                    myPerformanceData.isBottom5
                      ? 'border-red-400/40'
                      : myPerformanceData.rank === 1
                      ? 'border-amber-600/40'
                      : 'border-white/10'
                  }`}
                >
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">💰 PBB (20%)</span>
                    <strong className="text-xs block mt-0.5">{myPerformanceData.item.pbbPercentage}%</strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">📋 Perlinsos (10%)</span>
                    <strong className="text-xs block mt-0.5">{myPerformanceData.item.perlinsosPercentage}%</strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">📱 IKD (10%)</span>
                    <strong className="text-xs block mt-0.5">{myPerformanceData.item.ikdPercentage}%</strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">🛡️ BPJS (10%)</span>
                    <strong className="text-xs block mt-0.5">{myPerformanceData.item.bpjsPercentage}%</strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">🏠 Kunjungan (10%)</span>
                    <strong className="text-xs block mt-0.5">
                      {myPerformanceData.item.kunjunganPercentage}%
                      <span className="font-normal opacity-80 ml-1">
                        ({myPerformanceData.item.totalKunjungan})
                      </span>
                    </strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">🔦 Posko (10%)</span>
                    <strong className="text-xs block mt-0.5">
                      {myPerformanceData.item.poskamlingPercentage}%
                      <span className="font-normal opacity-80 ml-1">
                        ({myPerformanceData.item.poskamlingCount})
                      </span>
                    </strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">🫡 Apel (10%)</span>
                    <strong className="text-xs block mt-0.5">
                      {myPerformanceData.item.apelPercentage}%
                      {myPerformanceData.item.apelTotal > 0 && (
                        <span className="font-normal opacity-80 ml-1">
                          ({myPerformanceData.item.apelHadir}/{myPerformanceData.item.apelTotal})
                        </span>
                      )}
                    </strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">🏛️ Agenda (5%)</span>
                    <strong className="text-xs block mt-0.5">
                      {myPerformanceData.item.agendaPercentage}%
                      {myPerformanceData.item.kehadiranTotal > 0 && (
                        <span className="font-normal opacity-80 ml-1">
                          ({myPerformanceData.item.kehadiranHadir}/{myPerformanceData.item.kehadiranTotal})
                        </span>
                      )}
                    </strong>
                  </div>
                  <div className="bg-black/20 p-2 rounded-xl text-center">
                    <span className="block opacity-80 font-bold">📅 Konsistensi (15%)</span>
                    <strong className="text-xs block mt-0.5">
                      {myPerformanceData.item.konsistensiPercentage}%
                      <span className="font-normal opacity-80 ml-1">
                        ({myPerformanceData.item.hariMelapor}/{myPerformanceData.item.konsistensiTargetHari})
                      </span>
                    </strong>
                  </div>
                  <div
                    className="bg-black/20 p-2 rounded-xl text-center"
                    title={`${myPerformanceData.item.umkmApprovedCount} UMKM Disetujui${
                      myPerformanceData.item.umkmPendingCount > 0
                        ? ` (${myPerformanceData.item.umkmPendingCount} Menunggu Verifikasi)`
                        : ''
                    }`}
                  >
                    <span className="block opacity-80 font-bold">🏪 UMKM (Poin 10)</span>
                    <strong className="text-xs block mt-0.5">
                      {myPerformanceData.item.umkmPercentage}%
                      <span className="font-normal opacity-80 ml-1">
                        ({myPerformanceData.item.umkmApprovedCount}
                        {myPerformanceData.item.umkmPendingCount > 0
                          ? `+${myPerformanceData.item.umkmPendingCount}`
                          : ''}
                        )
                      </span>
                    </strong>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4 Pilar Lapangan + Kedisiplinan & Konsistensi Cards */}
          {(() => {
            const activeTargetConfig = targetsMap[activeAccount.id];
            const rawActiveAnnualPerlinsos =
              activeTargetConfig?.targetPerlinsos ??
              DEFAULT_PERLINSOS_TARGETS[(activeAccount.nomorLingkungan || 1) - 1] ??
              300;
            const monthlyActivePerlinsos = Math.max(1, Math.round(rawActiveAnnualPerlinsos / 12));
            const activeTargetPerlinsos = isCumulativePeriod
              ? rawActiveAnnualPerlinsos
              : isQuarterPeriod
              ? monthlyActivePerlinsos * 3
              : monthlyActivePerlinsos;

            const rawActiveAnnualIkd = activeTargetConfig?.targetIkd ?? 50;
            const monthlyActiveIkd = Math.max(1, Math.round(rawActiveAnnualIkd / 12));
            const activeTargetIkd = isCumulativePeriod
              ? rawActiveAnnualIkd
              : isQuarterPeriod
              ? monthlyActiveIkd * 3
              : monthlyActiveIkd;

            const rawActiveAnnualBpjs =
              activeTargetConfig?.targetBpjs && activeTargetConfig.targetBpjs >= 50
                ? activeTargetConfig.targetBpjs
                : 50;
            const monthlyActiveBpjs = Math.max(1, Math.round(rawActiveAnnualBpjs / 12));
            const activeTargetBpjs = isCumulativePeriod
              ? rawActiveAnnualBpjs
              : isQuarterPeriod
              ? monthlyActiveBpjs * 3
              : monthlyActiveBpjs;

            const effectiveMyKinerja = calculateEffectiveKinerja(
              {
                pbb: myStats.totalPbb,
                perlinsos: myStats.totalPerlinsos,
                ikd: myStats.totalIkd,
                bpjs: myStats.totalBpjs,
              },
              activeTargetConfig,
              (activeAccount.nomorLingkungan || 1) - 1,
              shouldApply2026Baseline
            );
            const myPerlinsosPct =
              activeTargetPerlinsos > 0
                ? ((effectiveMyKinerja.perlinsos / activeTargetPerlinsos) * 100).toFixed(1)
                : '0';
            const sisaTargetPerlinsos = Math.max(0, activeTargetPerlinsos - effectiveMyKinerja.perlinsos);
            const myIkdPct =
              activeTargetIkd > 0
                ? Math.min(100, Math.round((effectiveMyKinerja.ikd / activeTargetIkd) * 100))
                : 0;
            const myBpjsPct =
              activeTargetBpjs > 0
                ? Math.min(100, Math.round((effectiveMyKinerja.bpjs / activeTargetBpjs) * 100))
                : 0;

            return (
              <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Realisasi PBB (Bobot 20% - Terkoneksi Master SPPT) */}
                <div
                  onClick={() => onOpenRekapPbb && onOpenRekapPbb()}
                  className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-all relative overflow-hidden group cursor-pointer"
                  title="Klik untuk membuka detail Rekapitulasi & SPPT PBB"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                        1. PBB-P2 ({pbbYear})
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                        20% IKKT
                      </span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                      <CreditCard className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900 tracking-tight">
                        {effectiveMyKinerja.pbb}
                      </span>
                      <span className="text-xs font-bold text-slate-400">
                        / {isQuarterPeriod
                          ? myPerformanceData?.item?.targetPbb ??
                            Math.max(1, Math.round((myPbbStats?.totalWp || activeTargetConfig?.targetPbb || 100) / 12)) * 3
                          : myPbbStats
                          ? myPbbStats.totalWp
                          : activeTargetConfig?.targetPbb || 100}{' '}
                        WP Lunas
                      </span>
                    </div>

                    {/* Progress Bar PBB */}
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                        <span className="text-emerald-950 font-black">Realisasi Nominal</span>
                        <span className="text-emerald-800 font-black">
                          {myPbbStats ? `${myPbbStats.persentaseRealisasi.toFixed(1)}%` : '0%'}
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, Math.max(0, myPbbStats ? myPbbStats.persentaseRealisasi : 0))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 mt-2 truncate font-medium">
                      {myPbbStats
                        ? `${formatRupiah(myPbbStats.realisasiNominal)} dari target ${formatRupiah(myPbbStats.targetNominal)}`
                        : 'Wajib Pajak yang telah melunasi PBB.'}
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                    <span>{myPbbStats ? `${myPbbStats.wpLunas} WP Lunas (${myPbbStats.persentaseWpLunas.toFixed(1)}%)` : 'Data SPPT PBB'}</span>
                    <span className="text-emerald-700 font-bold flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                      Buka Rekap <ChevronRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                {/* 2. Perlinsos (Bobot 10% - Target & Capaian Resmi) */}
                <div
                  onClick={() => onNavigateToKunjungan?.()}
                  className="bg-white rounded-2xl p-5 border-2 border-blue-200 shadow-sm hover:shadow-md transition-all relative overflow-hidden group cursor-pointer"
                  title="Klik untuk membuka Kunjungan Warga (Perlinsos)"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-black text-blue-900 uppercase tracking-wider">
                        2. Perlinsos
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[9px] font-black">
                        10% IKKT
                      </span>
                      {effectiveMyKinerja.isPerlinsosOverridden && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black" title="Capaian disesuaikan Super Admin">
                          Koreksi Admin
                        </span>
                      )}
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                      <Users className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900 tracking-tight">
                        {effectiveMyKinerja.perlinsos}
                      </span>
                      <span className="text-sm font-bold text-slate-400">
                        / {activeTargetPerlinsos} KK
                      </span>
                    </div>

                    {/* Progress Bar Target */}
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                        <span className="text-blue-950 font-black">Capaian Target</span>
                        <span className="text-blue-800 font-black">{myPerlinsosPct}%</span>
                      </div>
                      <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            Number(myPerlinsosPct) >= 100
                              ? 'bg-emerald-500'
                              : Number(myPerlinsosPct) >= 50
                              ? 'bg-blue-600'
                              : 'bg-amber-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, Number(myPerlinsosPct)))}%` }}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 mt-2">
                      {sisaTargetPerlinsos === 0
                        ? '🎉 Luar biasa! Target PERLINSOS Lingkungan ini telah terpenuhi.'
                        : `Sisa target yang harus dipenuhi: ${sisaTargetPerlinsos} KK lagi.`}
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                    <span>Target: {activeTargetPerlinsos} KK</span>
                    <span className={`font-bold ${Number(myPerlinsosPct) >= 100 ? 'text-emerald-700' : 'text-blue-700'}`}>
                      {Number(myPerlinsosPct) >= 100 ? 'Target Tercapai' : 'On Track'}
                    </span>
                  </div>
                </div>

                {/* 3. IKD (Bobot 10%) */}
                <div
                  onClick={() => onNavigateToKunjungan?.()}
                  className="bg-white rounded-2xl p-5 border border-purple-200 shadow-sm hover:shadow-md transition-all relative overflow-hidden group cursor-pointer"
                  title="Klik untuk membuka Kunjungan Warga (IKD)"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">
                        3. Aktivasi IKD
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[9px] font-black">
                        10% IKKT
                      </span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
                      <Smartphone className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900 tracking-tight">
                        {effectiveMyKinerja.ikd}
                      </span>
                      <span className="text-xs font-bold text-slate-400">
                        / {activeTargetIkd} Orang
                      </span>
                    </div>

                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                        <span className="text-purple-950 font-black">Capaian Target</span>
                        <span className="text-purple-800 font-black">{myIkdPct}%</span>
                      </div>
                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-purple-600 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(0, myIkdPct))}%` }}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 mt-2">
                      Warga yang berhasil aktivasi KTP Digital (IKD).
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                    <span>Target: {activeTargetIkd} Org</span>
                    <span className="text-purple-700 font-bold">Aktivasi IKD</span>
                  </div>
                </div>

                {/* 4. BPJS Ketenagakerjaan (Bobot 10%) */}
                <div
                  onClick={() => onNavigateToKunjungan?.()}
                  className="bg-white rounded-2xl p-5 border border-amber-200 shadow-sm hover:shadow-md transition-all relative overflow-hidden group cursor-pointer"
                  title="Klik untuk membuka Kunjungan Warga & BPJS"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
                        4. BPJS TK
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black">
                        10% IKKT
                      </span>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                      <Shield className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900 tracking-tight">
                        {effectiveMyKinerja.bpjs}
                      </span>
                      <span className="text-xs font-bold text-slate-400">
                        / {activeTargetBpjs} Orang
                      </span>
                    </div>

                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                        <span className="text-amber-950 font-black">Capaian Target</span>
                        <span className="text-amber-800 font-black">{myBpjsPct}%</span>
                      </div>
                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(0, myBpjsPct))}%` }}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 mt-2">
                      Pekerja rentan / mandiri teredukasi dan terdaftar.
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                    <span>Target: {activeTargetBpjs} Org</span>
                    <span className="text-amber-700 font-bold">Perlindungan Kerja</span>
                  </div>
                </div>
              </div>

              {/* 5. Kedisiplinan & Kepatuhan (Apel Pagi 10%, Agenda/Rapat 5%, Konsistensi Lapor 15%, Posko Terverifikasi 10%) */}
              {(() => {
                const kh = myPerformanceData?.item;
                const totalApel = kh?.apelTotal || 0;
                const hadirApel = kh?.apelHadir || 0;
                const terlambatApel = kh?.apelTerlambat || 0;
                const izinApel = kh?.apelIzin || 0;
                const sakitApel = kh?.apelSakit || 0;
                const alpaApel = kh?.apelAlpa || 0;
                const pctApel = kh?.apelPercentage ?? 100;

                const totalAg = kh?.kehadiranTotal || 0;
                const hadirAg = kh?.kehadiranHadir || 0;
                const alphaAg = kh?.kehadiranTidakHadir || 0;
                const sakitAg = kh?.kehadiranSakit || 0;
                const izinAg = kh?.kehadiranIzin || 0;
                const pctAg = kh?.agendaPercentage ?? (totalAg > 0 ? Math.round((hadirAg / totalAg) * 100) : 100);

                const hariMelapor = kh?.hariMelapor ?? myStats.hariMelapor;
                const targetHari = kh?.konsistensiTargetHari ?? konsistensiTargetHari;
                const pctKonsistensi =
                  kh?.konsistensiPercentage ??
                  Math.min(100, Math.round((hariMelapor / Math.max(1, targetHari)) * 100));

                const validPosko = kh?.validPoskoCount ?? 0;
                const manualRonda = kh?.manualPoskamlingCount ?? 0;
                const totalPoskoGiat = kh?.poskamlingCount ?? 0;
                const targetPoskoGiat = kh?.targetPoskamlingBulan ?? 8;
                const pctPosko = kh?.poskamlingPercentage ?? 0;

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Card 5A: Apel Pagi (10%) & Konsistensi Laporan Harian (15%) */}
                    <div className="bg-white rounded-2xl p-5 border-2 border-emerald-200 shadow-sm space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200">
                            <Sun className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-black text-emerald-950 uppercase tracking-wider">
                                5. Apel Pagi & Disiplin Laporan
                              </span>
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-black">
                                Bobot 25% IKKT
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Apel Pagi (10%) dicatat Admin/Kasi Pemerintahan · Konsistensi Laporan (15%) sesuai hari kalender berjalan.
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Sub-blok Apel Pagi 10% */}
                      <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-slate-800">
                            🫡 Apel Pagi Kepling (Bobot 10%)
                          </span>
                          <span className="text-sm font-black text-emerald-800">
                            {totalApel > 0 ? `${pctApel}%` : '—'}
                            <span className="text-[10px] font-semibold text-slate-500 ml-1">
                              ({totalApel > 0 ? `${hadirApel}/${totalApel} Apel` : 'Belum ada data apel'})
                            </span>
                          </span>
                        </div>
                        <div className="w-full bg-white h-2 rounded-full overflow-hidden border border-slate-200">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              pctApel >= 85 ? 'bg-emerald-500' : pctApel >= 65 ? 'bg-amber-500' : 'bg-rose-500'
                            }`}
                            style={{ width: `${totalApel > 0 ? Math.min(100, pctApel) : 0}%` }}
                          />
                        </div>
                        <div className="grid grid-cols-5 gap-1.5 text-[10px]">
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 text-center">
                            <span className="block text-emerald-700 font-bold">Hadir</span>
                            <strong className="text-emerald-950 text-xs">{hadirApel}</strong>
                          </div>
                          <div className="bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 text-center">
                            <span className="block text-amber-700 font-bold">Telat</span>
                            <strong className="text-amber-950 text-xs">{terlambatApel}</strong>
                          </div>
                          <div className="bg-blue-50 border border-blue-200 rounded-lg px-2 py-1 text-center">
                            <span className="block text-blue-700 font-bold">Izin</span>
                            <strong className="text-blue-950 text-xs">{izinApel}</strong>
                          </div>
                          <div className="bg-orange-50 border border-orange-200 rounded-lg px-2 py-1 text-center">
                            <span className="block text-orange-700 font-bold">Sakit</span>
                            <strong className="text-orange-950 text-xs">{sakitApel}</strong>
                          </div>
                          <div className="bg-rose-50 border border-rose-200 rounded-lg px-2 py-1 text-center">
                            <span className="block text-rose-700 font-bold">Alpa</span>
                            <strong className="text-rose-950 text-xs">{alpaApel}</strong>
                          </div>
                        </div>

                        {(kh?.totalPenaltiTanpaKeterangan || 0) > 0 && (
                          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-[11px] text-rose-900 space-y-0.5">
                            <div className="font-black flex items-center justify-between gap-2">
                              <span>⚠️ Pengurangan Poin Capaian Target (Tanpa Keterangan)</span>
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px]">
                                -{kh?.totalPenaltiTanpaKeterangan} Poin
                              </span>
                            </div>
                            <p className="text-[10px] text-rose-800 leading-snug">
                              {alpaApel > 0 && (
                                <span>
                                  • <strong>{alpaApel}x Alpa Apel Pagi</strong> (-{kh?.penaltiApelAlpa} Poin){' '}
                                </span>
                              )}
                              {((kh?.kehadiranTidakHadir || 0) + (kh?.poskoTidakHadirCount || 0)) > 0 && (
                                <span>
                                  • <strong>{(kh?.kehadiranTidakHadir || 0) + (kh?.poskoTidakHadirCount || 0)}x Tidak Hadir Agenda/Kegiatan</strong> (-{kh?.penaltiAgendaAlpha} Poin)
                                </span>
                              )}
                              <span className="block mt-0.5 text-rose-700 font-medium">
                                Kedisiplinan Apel Pagi sangat menentukan untuk memaksimalkan Poin Capaian Target (Izin/Sakit sah tidak memotong poin).
                              </span>
                            </p>
                          </div>
                        )}

                        {myRecentApelAttendance.length > 0 && (
                          <div className="pt-2 border-t border-slate-200 space-y-1">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                              Riwayat Apel Pagi Terbaru
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {myRecentApelAttendance.slice(0, 4).map((ap) => (
                                <div
                                  key={ap.id}
                                  className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-800 truncate">
                                      {formatTanggalSingkatIndonesia(ap.tanggal)}
                                    </p>
                                    <p className="text-[10px] text-slate-500">
                                      {ap.jamHadir ? `Pukul ${ap.jamHadir} WIB` : ap.waktuApel}
                                    </p>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 border ${
                                      ap.status === 'Hadir'
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                        : ap.status === 'Terlambat'
                                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                                        : ap.status === 'Izin'
                                        ? 'bg-blue-100 text-blue-800 border-blue-200'
                                        : ap.status === 'Sakit'
                                        ? 'bg-orange-100 text-orange-800 border-orange-200'
                                        : 'bg-rose-100 text-rose-800 border-rose-200'
                                    }`}
                                  >
                                    {ap.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Sub-blok Konsistensi Laporan Harian 15% */}
                      <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-teal-950">
                            📅 Konsistensi Laporan Harian (Bobot 15%)
                          </span>
                          <span className="text-sm font-black text-teal-900">
                            {pctKonsistensi}%
                          </span>
                        </div>
                        <div className="w-full bg-white h-2 rounded-full overflow-hidden border border-teal-200">
                          <div
                            className="h-full bg-teal-600 rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, pctKonsistensi)}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-teal-900 font-medium">
                          Melapor <strong>{hariMelapor} hari</strong> dari target{' '}
                          <strong>{targetHari} hari kalender berjalan</strong> pada periode{' '}
                          {getPeriodLabel(period, now)}.
                        </p>
                      </div>
                    </div>

                    {/* Card 5B: Kehadiran Agenda / Rapat (5%) & Posko Terverifikasi / Poskamling (10%) */}
                    <div className="bg-white rounded-2xl p-5 border-2 border-indigo-200 shadow-sm space-y-4 flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 border border-indigo-200">
                              <UserCheck className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[11px] font-black text-indigo-900 uppercase tracking-wider">
                                  6. Agenda Rapat & Posko Lapangan
                                </span>
                                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-black">
                                  Bobot 15% IKKT
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Kehadiran Agenda Kelurahan (5%) dan Tugas Posko/Poskamling Terverifikasi (10%).
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-2xl font-black text-indigo-950">
                              {totalAg > 0 ? `${pctAg}%` : '—'}
                            </div>
                            <div className="text-[10px] font-bold text-slate-500">
                              {totalAg > 0 ? `${hadirAg}/${totalAg} Agenda` : 'Belum ada agenda'}
                            </div>
                          </div>
                        </div>

                        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              pctAg >= 85 ? 'bg-emerald-500' : pctAg >= 65 ? 'bg-indigo-600' : 'bg-rose-500'
                            }`}
                            style={{ width: `${totalAg > 0 ? Math.min(100, pctAg) : 0}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5 flex items-center justify-between">
                            <span className="font-bold text-emerald-800">Hadir</span>
                            <span className="font-black text-emerald-950">{hadirAg}</span>
                          </div>
                          <div className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 flex items-center justify-between">
                            <span className="font-bold text-rose-800">Alpha</span>
                            <span className="font-black text-rose-950">{alphaAg}</span>
                          </div>
                          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 flex items-center justify-between">
                            <span className="font-bold text-amber-800">Sakit</span>
                            <span className="font-black text-amber-950">{sakitAg}</span>
                          </div>
                          <div className="bg-blue-50 border border-blue-200 rounded-xl px-3 py-1.5 flex items-center justify-between">
                            <span className="font-bold text-blue-800">Izin</span>
                            <span className="font-black text-blue-950">{izinAg}</span>
                          </div>
                        </div>

                        {myRecentAgendaAttendance.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1.5">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                              Riwayat Absensi Agenda Terbaru
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {myRecentAgendaAttendance.slice(0, 4).map((ag) => (
                                <div
                                  key={ag.id}
                                  className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-800 truncate">{ag.namaKegiatan}</p>
                                    <p className="text-[10px] text-slate-500">
                                      {formatTanggalSingkatIndonesia(ag.tanggalKegiatan)}
                                    </p>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 border ${
                                      ag.status === 'Hadir'
                                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                        : ag.status === 'Tidak Hadir'
                                        ? 'bg-rose-100 text-rose-800 border-rose-200'
                                        : ag.status === 'Sakit'
                                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                                        : 'bg-blue-100 text-blue-800 border-blue-200'
                                    }`}
                                  >
                                    {ag.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Sub-blok Posko & Poskamling (10%) */}
                      <div className="bg-purple-50/80 border border-purple-200 rounded-xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-purple-950">
                            🔦 Posko Terverifikasi & Poskamling (Bobot 10%)
                          </span>
                          <span className="text-sm font-black text-purple-900">
                            {pctPosko}% ({totalPoskoGiat}/{targetPoskoGiat} Giat)
                          </span>
                        </div>
                        <div className="w-full bg-white h-2 rounded-full overflow-hidden border border-purple-200">
                          <div
                            className="h-full bg-purple-600 rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, pctPosko)}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-purple-900 font-medium">
                          Terdiri dari <strong>{validPosko} tugas Posko sah</strong> (Trantibum / Banjir / Bersih Sampah dengan foto atau verifikasi Super Admin) dan{' '}
                          <strong>{manualRonda} giat Poskamling</strong>.
                        </p>
                      </div>
                    </div>

                    {/* Poin ke-10: Pendaftaran UMKM (Real-Time dari Portal UMKM Kelurahan) */}
                    {(() => {
                      const approvedUmkm = myPerformanceData?.item?.umkmApprovedCount ?? 0;
                      const pendingUmkm = myPerformanceData?.item?.umkmPendingCount ?? 0;
                      const targetUmkmCount = myPerformanceData?.item?.targetUmkm ?? 5;
                      const pctUmkm = myPerformanceData?.item?.umkmPercentage ?? 0;
                      return (
                        <div className="bg-white rounded-2xl p-5 border-2 border-teal-200 shadow-xs flex flex-col justify-between gap-4 lg:col-span-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <div className="w-11 h-11 rounded-2xl bg-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                                <Store className="w-5 h-5" />
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[11px] font-black text-teal-900 uppercase tracking-wider">
                                    10. Pendaftaran UMKM
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-teal-100 text-[#0F766E] text-[10px] font-black">
                                    Poin 10 IKKT · Otomatis Real-Time
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  Capaian sah dihitung otomatis dari UMKM yang Anda daftarkan dan telah Disetujui / Tayang oleh Lurah.
                                </p>
                              </div>
                            </div>

                            <div className="text-left sm:text-right shrink-0">
                              <div className="text-2xl font-black text-teal-950">
                                {approvedUmkm} UMKM Disetujui
                              </div>
                              <div className="text-xs font-bold text-slate-600 mt-0.5 flex flex-wrap sm:justify-end items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-teal-50 text-[#0F766E] border border-teal-200 font-black">
                                  {pctUmkm}% (Target {targetUmkmCount} UMKM)
                                </span>
                                {pendingUmkm > 0 && (
                                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                                    ({pendingUmkm} Menunggu)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#0F766E] rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, pctUmkm)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}
              </>
            );
          })()}

          {/* ========================================================================= */}
          {/* REALISASI PBB-P2 (DATABASE SPPT RESMI)                                   */}
          {/* ========================================================================= */}
          {isPbbAllowed && myPbbStats && (
            <div className="bg-white rounded-3xl p-6 text-slate-900 border border-slate-200 shadow-sm space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-700">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center font-black shadow-2xs shrink-0">
                    <Coins className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-black uppercase tracking-wider">
                        Realisasi PBB-P2 Resmi
                      </span>
                      <span className="text-xs text-emerald-800 font-bold">Database SPPT {pbbYear}</span>
                    </div>
                    <h3 className="text-lg font-black text-slate-900 mt-0.5">
                      Status Capaian Ketetapan PBB {activeAccount.lingkungan}
                    </h3>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
                    <Calendar className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-bold text-slate-700">Tahun:</span>
                    <select
                      value={pbbYear}
                      onChange={(e) => {
                        const yr = parseInt(e.target.value, 10);
                        setPbbYear(yr);
                        try {
                          localStorage.setItem('sikepling_pbb_selected_year', String(yr));
                        } catch {}
                      }}
                      className="bg-transparent text-emerald-800 text-xs font-black focus:outline-none cursor-pointer"
                    >
                      {selectableYears.map((yr) => (
                        <option key={yr} value={yr} className="bg-white text-slate-900 font-bold">
                          {yr} {yr === currentWibYear ? '(Aktif WIB)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleManualSyncPbb}
                    disabled={isSyncingPbb}
                    title="Sinkronkan data PBB dari Server Buffer & Cloud Firestore"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white text-xs font-bold transition-all cursor-pointer shadow-2xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingPbb ? 'animate-spin text-white' : 'text-white'}`} />
                    <span className="hidden sm:inline">{isSyncingPbb ? 'Menyinkronkan...' : 'Sinkronkan'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">Target Ketetapan</span>
                  <span className="text-lg font-black text-slate-900 block mt-0.5">{formatRupiah(myPbbStats.targetNominal)}</span>
                </div>
                <div className="bg-emerald-50/80 p-4 rounded-2xl border border-emerald-200">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-widest block">Realisasi Lunas</span>
                  <span className="text-lg font-black text-emerald-950 block mt-0.5">{formatRupiah(myPbbStats.realisasiNominal)}</span>
                  <div className="mt-2 w-full bg-emerald-200 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-emerald-600 h-full" 
                      style={{ width: `${Math.min(myPbbStats.persentaseRealisasi, 100)}%` }}
                    />
                  </div>
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">WP Lunas</span>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-lg font-black text-slate-900">{myPbbStats.wpLunas}</span>
                    <span className="text-xs text-slate-500">/ {myPbbStats.totalWp} SPPT</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-emerald-800 mt-2 font-bold">
                    <span>Kepatuhan:</span>
                    <span>{myPbbStats.persentaseWpLunas.toFixed(1)}%</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <p className="text-[11px] text-slate-500 italic">
                  * Data disinkronisasi langsung dari database SPPT resmi Kelurahan Mangga secara real-time.
                </p>
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10px] font-bold transition-all border border-slate-200 flex items-center gap-1.5 cursor-pointer"
                  onClick={() => onOpenRekapPbb?.()}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Lihat Rincian Daftar SPPT</span>
                </button>
              </div>
            </div>
          )}

          {/* Grafik Garis Tren Mingguan & Bulanan (Lazy Loaded Recharts) */}
          <React.Suspense fallback={<ComponentLoader label="Memuat grafik tren kinerja..." minHeight="min-h-[220px]" />}>
            <GrafikTrenMingguan
              reports={reports}
              activeAccount={activeAccount}
              mode="kepling"
              kunjunganList={kunjunganList}
              title={`Tren Capaian & Konsistensi Kinerja Mingguan (${activeAccount.lingkungan})`}
            />

            <GrafikTrenBulanan
              reports={reports}
              activeAccount={activeAccount}
              mode="kepling"
              title={`Tren Jumlah Laporan Selesai per Bulan (${activeAccount.lingkungan})`}
            />
          </React.Suspense>

          {/* Riwayat Capaian Harian Kepling Terbaru */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <BarChart3 className="w-5 h-5 text-emerald-700" />
                <div>
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                    Rincian Capaian Laporan Terbaru ({myReports.length} Laporan Periode Ini)
                  </h3>
                  <p className="text-[11px] text-slate-500 hidden sm:block">
                    Daftar laporan harian dengan sistem Virtual Windowing agar scroll lancar di HP
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>⚡ Virtual Windowing</span>
                </span>
                {onSelectKeplingRiwayat && (
                  <button
                    type="button"
                    onClick={() => onSelectKeplingRiwayat(activeAccount.nama)}
                    className="text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                  >
                    Lihat Semua Riwayat →
                  </button>
                )}
              </div>
            </div>

            {myReports.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl text-slate-500 space-y-2">
                <AlertCircle className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-xs font-bold text-slate-700">
                  Belum ada laporan untuk periode {getPeriodLabel(period, now)}.
                </p>
                <p className="text-[11px] text-slate-400">
                  Silakan buka formulir laporan dan input kinerja harian Anda hari ini.
                </p>
              </div>
            ) : (
              <VirtualList
                items={myReports}
                itemHeight={96}
                overscan={4}
                maxHeight="480px"
                keyExtractor={(rep) => rep.id}
                renderItem={(rep) => (
                  <div
                    key={rep.id}
                    onClick={() => onOpenReportDetail && onOpenReportDetail(rep)}
                    className="mb-2.5 p-4 bg-slate-50 hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 rounded-xl transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                          {rep.hari}
                        </span>
                        <span className="text-xs font-bold text-slate-800">
                          {rep.tanggal}
                        </span>
                      </div>
                      {rep.kinerja?.kegiatanLainnya && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-1">
                          {rep.kinerja.kegiatanLainnya}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 sm:gap-4 text-xs font-bold text-slate-700">
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                        <span className="text-[10px] text-slate-400 block font-normal">PBB</span>
                        <span className="text-emerald-700">{rep.kinerja?.opsirPbbWp || '0'} WP</span>
                      </div>
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                        <span className="text-[10px] text-slate-400 block font-normal">PERLINSOS</span>
                        <span className="text-blue-700">{rep.kinerja?.perlinsosKk || '0'} KK</span>
                      </div>
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                        <span className="text-[10px] text-slate-400 block font-normal">IKD</span>
                        <span className="text-purple-700">{rep.kinerja?.ikdOrang || '0'} Orang</span>
                      </div>
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                        <span className="text-[10px] text-slate-400 block font-normal">BPJS TK</span>
                        <span className="text-amber-700">{rep.kinerja?.bpjsKetenagakerjaanOrang || '0'} Orang</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </div>
                )}
              />
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. VIEW SUPER ADMIN (ALL 24 KEPLING ACHIEVEMENTS & LEADERBOARD)          */}
      {/* ========================================================================= */}
      {mode === 'super_admin' && (
        <div className="space-y-6">
          {/* Kelurahan Aggregation Metric Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {/* Konsistensi Laporan Harian (15%) */}
            <div className="bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-slate-500 truncate">
                  Konsistensi (15%)
                </span>
                <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold px-1.5 py-0.5 rounded-full shrink-0 tabular-nums">
                  {kelurahanTotals.konsistensiTargetHari} Hr
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums mt-1">
                {kelurahanTotals.avgKonsistensiRate}%
                <span className="text-xs font-medium text-slate-500 ml-1">
                  ({kelurahanTotals.totalReports})
                </span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-[#059669] h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.avgKonsistensiRate)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 truncate">
                {kelurahanTotals.activeKeplingCount}/24 Kepling aktif
              </p>
            </div>

            {/* Apel Pagi Kepling (10%) */}
            <div
              onClick={() => onOpenAbsensiKepling?.()}
              className={`bg-white rounded-xl p-3.5 border border-slate-200/80 shadow-xs transition-all ${
                onOpenAbsensiKepling ? 'cursor-pointer hover:border-emerald-300 group' : ''
              }`}
              title={
                onOpenAbsensiKepling
                  ? 'Klik untuk membuka Absensi Apel Pagi Kepala Lingkungan'
                  : 'Rata-rata kedisiplinan Apel Pagi 24 Kepala Lingkungan'
              }
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-slate-500 truncate group-hover:text-[#059669] transition-colors">
                  Apel Pagi (10%) {onOpenAbsensiKepling ? '↗' : ''}
                </span>
                <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold px-1.5 py-0.5 rounded-full shrink-0 tabular-nums">
                  {kelurahanTotals.totalApelHari} Hr
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums mt-1">
                {kelurahanTotals.totalApelHari > 0 ? `${kelurahanTotals.avgApelRate}%` : '—'}
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-[#059669] h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.avgApelRate)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 truncate">
                {kelurahanTotals.totalApelHari > 0
                  ? `${kelurahanTotals.totalApelHadir} Hadir · ${kelurahanTotals.totalApelTerlambat} Telat`
                  : 'Belum ada absensi apel'}
              </p>
            </div>

            {/* Kehadiran Agenda / Rapat (5%) */}
            <div
              onClick={() => onOpenAbsensiKepling?.()}
              className={`bg-white rounded-2xl p-4 sm:p-5 border-2 border-indigo-200 shadow-xs transition-all ${
                onOpenAbsensiKepling ? 'cursor-pointer hover:border-indigo-400 hover:shadow-md group' : ''
              }`}
              title={
                onOpenAbsensiKepling
                  ? 'Klik untuk membuka Absensi Kepala Lingkungan (Agenda & Cetak PDF)'
                  : 'Rata-rata kehadiran Kepala Lingkungan pada Agenda Kelurahan'
              }
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] sm:text-[11px] font-black text-indigo-900 uppercase block group-hover:text-indigo-700 transition-colors">
                  Agenda / Rapat (5%) {onOpenAbsensiKepling ? '↗' : ''}
                </span>
                <span className="text-[10px] bg-indigo-100 text-indigo-900 font-black px-1.5 py-0.5 rounded">
                  {kelurahanTotals.totalAgendaTercatat} Agenda
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-indigo-950 mt-1">
                {kelurahanTotals.totalAgendaTercatat > 0 ? `${kelurahanTotals.avgKehadiranRate}%` : '—'}
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.avgKehadiranRate)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1 truncate">
                {kelurahanTotals.totalAgendaTercatat > 0
                  ? `${kelurahanTotals.totalKeplingHadir} Hadir · ${kelurahanTotals.totalKeplingTidakHadir} Alpha`
                  : 'Belum ada absensi agenda'}
              </p>
            </div>

            {/* Total PBB Kelurahan (Terkoneksi Realisasi PBB SPPT Sesuai Periode Aktif) */}
            {isPbbAllowed && (
              <div
                onClick={() => onOpenRekapPbb && onOpenRekapPbb()}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-200 shadow-xs cursor-pointer hover:border-emerald-400 hover:shadow-sm transition-all group"
                title={`Klik untuk membuka Rekapitulasi Realisasi PBB Kelurahan. (Akumulasi All-Time: ${pbbOverview.totalWpLunas} WP / ${formatRupiah(pbbOverview.totalRealisasiNominal)})`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] sm:text-[11px] font-bold text-emerald-800 uppercase block">
                    Realisasi PBB {isCumulativePeriod ? `(${pbbYear})` : '(Periode Ini)'}
                  </span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded">
                    {periodPbbOverview.persentaseRealisasiNominal.toFixed(1)}%
                  </span>
                </div>
                <div className="text-2xl sm:text-3xl font-black text-emerald-900 mt-1">
                  {periodPbbOverview.totalWpLunas}
                  <span className="text-xs font-semibold text-slate-500 ml-1">
                    {isCumulativePeriod ? 'WP Lunas' : `WP Lunas ${getPeriodLabel(period, now)}`}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-700 font-semibold mt-1 truncate">
                  {formatRupiah(periodPbbOverview.totalRealisasiNominal)}
                  {!isCumulativePeriod && (
                    <span className="text-slate-400 ml-1 font-normal">
                      (Total Pagu: {formatRupiah(pbbOverview.totalRealisasiNominal)})
                    </span>
                  )}
                </p>
              </div>
            )}

            {/* Total Perlinsos (Target vs Realisasi Kelurahan) */}
            <div
              onClick={() => onNavigateToKunjungan?.()}
              className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-blue-200 shadow-xs cursor-pointer hover:border-blue-400 hover:shadow-md transition-all group"
              title="Klik untuk membuka Kunjungan Warga (Perlinsos)"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-[11px] font-black text-blue-900 uppercase block group-hover:text-blue-700 transition-colors">
                  Total Perlinsos ↗
                </span>
                <span className="text-[10px] bg-blue-100 text-blue-900 font-black px-1.5 py-0.5 rounded">
                  {kelurahanTotals.perlinsosPercentage}%
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-blue-950 mt-1">
                {kelurahanTotals.totalPerlinsos}
                <span className="text-xs font-semibold text-slate-500 ml-1">
                  / {kelurahanTotals.totalTargetPerlinsos} KK
                </span>
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-blue-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.perlinsosPercentage)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Target 24 Lingk: {kelurahanTotals.totalTargetPerlinsos} KK
              </p>
            </div>

            {/* Total IKD (10%) */}
            <div
              onClick={() => onNavigateToKunjungan?.()}
              className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-purple-200 shadow-xs cursor-pointer hover:border-purple-400 hover:shadow-md transition-all group"
              title="Klik untuk membuka Kunjungan Warga (IKD)"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-[11px] font-black text-purple-800 uppercase block group-hover:text-purple-950 transition-colors">
                  Total IKD (10%) ↗
                </span>
                <span className="text-[10px] bg-purple-100 text-purple-900 font-black px-1.5 py-0.5 rounded">
                  {kelurahanTotals.ikdPercentage}%
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-purple-900 mt-1">
                {kelurahanTotals.totalIkd}
                <span className="text-xs font-semibold text-slate-500 ml-1">
                  / {kelurahanTotals.totalTargetIkd} Org
                </span>
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-purple-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.ikdPercentage)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Target 24 Lingk: {kelurahanTotals.totalTargetIkd} Orang
              </p>
            </div>

            {/* Total BPJS Ketenagakerjaan */}
            <div
              onClick={() => onNavigateToKunjungan?.()}
              className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-teal-200 shadow-xs cursor-pointer hover:border-teal-400 hover:shadow-md transition-all group"
              title="Klik untuk membuka Kunjungan Warga & BPJS"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-[11px] font-black text-teal-900 uppercase block group-hover:text-teal-700 transition-colors">
                  Total BPJS TK ↗
                </span>
                <span className="text-[10px] bg-teal-100 text-teal-900 font-black px-1.5 py-0.5 rounded">
                  {kelurahanTotals.bpjsPercentage}%
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-teal-950 mt-1">
                {kelurahanTotals.totalBpjs}
                <span className="text-xs font-semibold text-slate-500 ml-1">
                  / {kelurahanTotals.totalTargetBpjs} Orang
                </span>
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-teal-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.bpjsPercentage)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Target 24 Lingk: {kelurahanTotals.totalTargetBpjs} Orang
              </p>
            </div>

            {/* Total Kunjungan Warga (Door-to-Door) */}
            <div
              onClick={() => onNavigateToKunjungan?.()}
              className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-amber-200 shadow-xs cursor-pointer hover:border-amber-400 hover:shadow-md transition-all group"
              title="Klik untuk membuka Menu Kunjungan Warga (Door-to-Door)"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-[11px] font-black text-amber-900 uppercase block group-hover:text-amber-700 transition-colors">
                  Total Kunjungan ↗
                </span>
                <span className="text-[10px] bg-amber-100 text-amber-900 font-black px-1.5 py-0.5 rounded">
                  {kelurahanTotals.kunjunganPercentage}%
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-amber-950 mt-1">
                {kelurahanTotals.totalKunjungan}
                <span className="text-xs font-semibold text-slate-500 ml-1">
                  / {kelurahanTotals.totalTargetPerlinsos} KK
                </span>
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-amber-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.kunjunganPercentage)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Door-to-Door Warga
              </p>
            </div>

            {/* Total Laporan Harian */}
            <div
              className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-200 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-[11px] font-black text-emerald-900 uppercase block">
                  Total Laporan Kinerja
                </span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-black px-1.5 py-0.5 rounded">
                  24 Lingkungan
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-emerald-900 mt-1">
                {reports.length}
                <span className="text-xs font-semibold text-slate-500 ml-1">Arsip</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Tersinkronisasi Real-Time
              </p>
            </div>

            {/* Poin ke-10: Pendaftaran UMKM (Via Kepling - Real-Time) */}
            <div
              className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-teal-200 shadow-xs"
              title={`Total UMKM Terverifikasi dari Kepling: ${kelurahanTotals.totalUmkmKeplingApproved} Disetujui${
                kelurahanTotals.totalUmkmKeplingPending > 0
                  ? ` (${kelurahanTotals.totalUmkmKeplingPending} Menunggu Verifikasi)`
                  : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] sm:text-[11px] font-black text-teal-900 uppercase block">
                  10. Pendaftaran UMKM
                </span>
                <span className="text-[10px] bg-teal-100 text-[#0F766E] font-black px-1.5 py-0.5 rounded">
                  {kelurahanTotals.umkmKeplingPercentage}%
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-teal-950 mt-1">
                {kelurahanTotals.totalUmkmKeplingApproved}
                <span className="text-xs font-semibold text-slate-500 ml-1">
                  UMKM Disetujui
                </span>
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-[#0F766E] h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, kelurahanTotals.umkmKeplingPercentage)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                {kelurahanTotals.totalUmkmKeplingPending > 0
                  ? `${kelurahanTotals.totalUmkmKeplingApproved} UMKM Disetujui (${kelurahanTotals.totalUmkmKeplingPending} Menunggu)`
                  : `Via 24 Kepling · Target ${kelurahanTotals.totalTargetUmkm} UMKM`}
              </p>
            </div>
          </div>

          {/* Grafik Garis Tren Mingguan & Bulanan (Lazy Loaded Recharts) */}
          <React.Suspense fallback={<ComponentLoader label="Memuat grafik tren kelurahan..." minHeight="min-h-[220px]" />}>
            <GrafikTrenMingguan
              reports={reports}
              activeAccount={activeAccount}
              mode="super_admin"
              kunjunganList={kunjunganList}
              title="Tren & Konsistensi Capaian Mingguan Se-Kelurahan Mangga"
            />

            <GrafikTrenBulanan
              reports={reports}
              activeAccount={activeAccount}
              mode="super_admin"
            />
          </React.Suspense>

          {/* Leaderboard & Ranking Section - 9 Kriteria Terpadu (Total 100%) */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
                  <Trophy className="w-6 h-6 text-amber-600" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-black text-slate-900 text-base sm:text-xl tracking-tight">
                      Rangking & Leaderboard 24 Kepling
                    </h3>
                    <span
                      className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                        leaderboardSort === 'KOMPOSIT'
                          ? 'bg-amber-100 text-amber-950 border-amber-300 ring-1 ring-amber-200'
                          : leaderboardSort === 'APEL'
                          ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                          : leaderboardSort === 'KEHADIRAN' || leaderboardSort === 'KEGIATAN'
                          ? 'bg-indigo-100 text-indigo-950 border-indigo-300'
                          : leaderboardSort === 'KONSISTENSI'
                          ? 'bg-teal-100 text-teal-950 border-teal-300'
                          : leaderboardSort === 'PERLINSOS'
                          ? 'bg-blue-100 text-blue-950 border-blue-300'
                          : leaderboardSort === 'IKD'
                          ? 'bg-purple-100 text-purple-950 border-purple-300'
                          : leaderboardSort === 'PBB'
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : leaderboardSort === 'BPJS'
                          ? 'bg-cyan-100 text-cyan-900 border-cyan-300'
                          : leaderboardSort === 'KUNJUNGAN'
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : leaderboardSort === 'UMKM'
                          ? 'bg-teal-100 text-teal-950 border-teal-300'
                          : 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300'
                      }`}
                    >
                      {leaderboardSort === 'KOMPOSIT' && '⭐ 10 Kriteria Terpadu (100%)'}
                      {leaderboardSort === 'PBB' && '💰 Realisasi PBB (20%)'}
                      {leaderboardSort === 'PERLINSOS' && '📋 Perlinsos (10%)'}
                      {leaderboardSort === 'IKD' && '📱 Aktivasi IKD (10%)'}
                      {leaderboardSort === 'BPJS' && '🛡️ BPJS TK (10%)'}
                      {leaderboardSort === 'KUNJUNGAN' && '🏠 Kunjungan Warga (10%)'}
                      {leaderboardSort === 'POSKAMLING' && '🔦 Posko & Poskamling (10%)'}
                      {leaderboardSort === 'APEL' && '🫡 Apel Pagi (10%)'}
                      {(leaderboardSort === 'KEHADIRAN' || leaderboardSort === 'KEGIATAN') && '🏛️ Agenda / Rapat (5%)'}
                      {leaderboardSort === 'KONSISTENSI' && '📅 Konsistensi Lapor (15%)'}
                      {leaderboardSort === 'UMKM' && '🏪 Pendaftaran UMKM (Poin 10)'}
                    </span>

                    <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1 shadow-2xs">
                      <Calendar className="w-3 h-3 text-emerald-600" />
                      <span>{getPeriodLabel(period, now)}</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 max-w-3xl leading-relaxed">
                    Peringkat resmi terpadu untuk periode <strong>{getPeriodLabel(period, now)}</strong> dihitung dari{' '}
                    <strong>10 Kriteria Kinerja Terpadu</strong>: Realisasi PBB 20%, Perlinsos 10%, IKD 10%, BPJS TK 10%,
                    Kunjungan Warga 10%, Posko & Poskamling Terverifikasi 10%, Apel Pagi 10%, Agenda/Rapat 5%,
                    Konsistensi Laporan Harian 15% (target {konsistensiTargetHari} hari kalender berjalan), dan{' '}
                    <strong>Poin 10: Pendaftaran UMKM</strong> terverifikasi Lurah (real-time).{' '}
                    <span className="text-rose-700 font-semibold">
                      Penalti Kedisiplinan: Setiap ketidakhadiran tanpa keterangan mengurangi langsung Poin Capaian Target (-3 Poin per Alpa Apel Pagi &amp; -1,5 Poin per Tidak Hadir Agenda/Kegiatan tanpa keterangan).
                    </span>
                    {isQuarterPeriod ? (
                      <span className="text-teal-700 font-semibold block mt-0.5">
                        📅 Mode Triwulan Aktif ({getPeriodLabel(period, now)}): Menyaring seluruh 10 indikator kinerja (termasuk Pendaftaran UMKM) selama 3 bulan penuh dengan target rutin proporsional 3× target bulanan.
                      </span>
                    ) : !isCumulativePeriod ? (
                      <span className="text-emerald-700 font-semibold block mt-0.5">
                        ⚡ Mode Bulanan Aktif: Akumulasi poin direset otomatis dari 0 pada tanggal 1 bulan berjalan (hanya menghitung transaksi & keaktifan bulan ini). Evaluasi total kumulatif setahun penuh dapat dilihat melalui filter "Tahun {now.getFullYear()}".
                      </span>
                    ) : (
                      <span className="text-blue-700 font-semibold block mt-0.5">
                        📊 Mode Kumulatif Tahunan Aktif: Menghitung total seluruh akumulasi kinerja tahun berjalan untuk evaluasi akhir tahun (31 Desember).
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Action and Search Box */}
              <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto print:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setEditingKepling(null);
                    setIsModalEditOpen(true);
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all shrink-0 cursor-pointer"
                  title="Atur Target PERLINSOS, IKD, BPJS dan Edit Capaian 24 Kepling"
                >
                  <Sliders className="w-3.5 h-3.5 text-amber-300" />
                  <span>Kelola Target & Capaian</span>
                </button>

                <div className="relative flex-1 sm:w-60">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari kepling / lingkungan..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-emerald-600 focus:bg-white transition-all font-medium text-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Filter & Kriteria Selection Toolbar (9 Kriteria = 100%) */}
            <div className="mt-4 pt-3 border-t border-slate-100 print:hidden">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500 mb-2">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <span>Pilih Urutan Peringkat Berdasarkan Kriteria (Total Bobot 100%):</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setLeaderboardSort('KOMPOSIT')}
                  className={`px-3 py-1.5 rounded-xl font-black text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'KOMPOSIT'
                      ? 'bg-amber-400 text-slate-950 shadow-sm ring-2 ring-amber-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>10 Kriteria Terpadu</span>
                </button>

                {isPbbAllowed && (
                  <button
                    type="button"
                    onClick={() => setLeaderboardSort('PBB')}
                    className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                      leaderboardSort === 'PBB'
                        ? 'bg-emerald-700 text-white shadow-sm ring-2 ring-emerald-400 scale-102'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>PBB (20%)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('PERLINSOS')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'PERLINSOS'
                      ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Perlinsos (10%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('IKD')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'IKD'
                      ? 'bg-purple-600 text-white shadow-sm ring-2 ring-purple-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>IKD (10%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('BPJS')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'BPJS'
                      ? 'bg-cyan-700 text-white shadow-sm ring-2 ring-cyan-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>BPJS TK (10%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('KUNJUNGAN')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'KUNJUNGAN'
                      ? 'bg-amber-600 text-white shadow-sm ring-2 ring-amber-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Kunjungan (10%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('POSKAMLING')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'POSKAMLING'
                      ? 'bg-fuchsia-700 text-white shadow-sm ring-2 ring-fuchsia-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Posko & Ronda (10%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('APEL')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'APEL'
                      ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Apel Pagi (10%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('KEHADIRAN')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'KEHADIRAN' || leaderboardSort === 'KEGIATAN'
                      ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Agenda / Rapat (5%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('KONSISTENSI')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'KONSISTENSI'
                      ? 'bg-teal-700 text-white shadow-sm ring-2 ring-teal-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <CalendarCheck className="w-3.5 h-3.5" />
                  <span>Konsistensi Lapor (15%)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLeaderboardSort('UMKM')}
                  className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    leaderboardSort === 'UMKM'
                      ? 'bg-[#0F766E] text-white shadow-sm ring-2 ring-teal-300 scale-102'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Pendaftaran UMKM (10)</span>
                </button>
              </div>
            </div>

            {/* Top 3 Podium Highlights with 9 Kriteria Breakdowns */}
            {sortedLeaderboard.length >= 3 && !searchQuery && (
              <div className="my-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    row: sortedLeaderboard[1],
                    rank: 2,
                    orderClass: 'order-2 md:order-1',
                    cardClass: 'p-4 bg-gradient-to-b from-slate-50 to-slate-100/70 border border-slate-200 shadow-2xs',
                    badgeClass: 'bg-slate-200 text-slate-800 text-[10px]',
                    badgeText: '🥈 Peringkat 2',
                    scoreClass: 'text-3xl text-slate-900',
                    subScoreClass: 'text-slate-600',
                    avatarClass: 'w-10 h-10 bg-slate-200 text-slate-800 text-sm',
                    borderClass: 'border-slate-200',
                    cellClass: 'bg-white/85 border-slate-100',
                  },
                  {
                    row: sortedLeaderboard[0],
                    rank: 1,
                    orderClass: 'order-1 md:order-2',
                    cardClass: 'p-5 bg-gradient-to-b from-amber-50 to-amber-100/70 border-2 border-amber-400 shadow-md',
                    badgeClass: 'bg-amber-400 text-slate-950 text-[11px]',
                    badgeText: '🥇 Peringkat 1 Terbaik',
                    scoreClass: 'text-4xl text-amber-950',
                    subScoreClass: 'text-amber-900 font-bold',
                    avatarClass: 'w-12 h-12 bg-amber-400 text-slate-950 text-base ring-2 ring-amber-300',
                    borderClass: 'border-amber-200',
                    cellClass: 'bg-white/90 border-amber-200',
                  },
                  {
                    row: sortedLeaderboard[2],
                    rank: 3,
                    orderClass: 'order-3',
                    cardClass: 'p-4 bg-gradient-to-b from-amber-50/40 to-orange-50/50 border border-amber-200 shadow-2xs',
                    badgeClass: 'bg-amber-200 text-amber-950 text-[10px]',
                    badgeText: '🥉 Peringkat 3',
                    scoreClass: 'text-3xl text-amber-950',
                    subScoreClass: 'text-amber-900',
                    avatarClass: 'w-10 h-10 bg-amber-200 text-amber-950 text-sm',
                    borderClass: 'border-amber-200',
                    cellClass: 'bg-white/85 border-amber-100',
                  },
                ].map((podium) => (
                  <div
                    key={podium.row.kepling.id}
                    className={`rounded-2xl text-center relative overflow-hidden flex flex-col justify-between ${podium.cardClass} ${podium.orderClass}`}
                  >
                    <div>
                      <span className={`inline-block px-3 py-0.5 rounded-full font-black uppercase mb-2 shadow-2xs ${podium.badgeClass}`}>
                        {podium.badgeText}
                      </span>
                      <div className={`font-black tracking-tight ${podium.scoreClass}`}>
                        {podium.row.compositeScoreDecimal}
                        <span className="text-xs font-bold opacity-70 ml-1">/100 Poin</span>
                      </div>
                      {podium.row.totalPenaltiTanpaKeterangan > 0 && (
                        <div className="inline-block mt-0.5 mb-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-black">
                          Potongan Alpa: -{podium.row.totalPenaltiTanpaKeterangan} Poin
                        </div>
                      )}
                      <div className={`text-[11px] mt-0.5 mb-2 ${podium.subScoreClass}`}>
                        Indeks Kinerja Kepling Terpadu
                      </div>

                      <div className={`rounded-full font-black mx-auto flex items-center justify-center mb-1 shadow-2xs ${podium.avatarClass}`}>
                        {podium.row.kepling.nomorLingkungan}
                      </div>
                      <h4 className="font-black text-slate-900 text-sm truncate">
                        {podium.row.kepling.nama}
                      </h4>
                      <p className="text-xs text-slate-600 font-semibold">
                        {podium.row.kepling.lingkungan}
                      </p>
                    </div>

                    <div className={`mt-3 pt-2.5 border-t grid grid-cols-3 gap-1.5 text-[10px] text-left ${podium.borderClass}`}>
                      {isPbbAllowed && (
                        <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                          <span className="text-slate-400 block font-medium">💰 PBB</span>
                          <strong className="text-emerald-800">{podium.row.pbbPercentage}%</strong>
                        </div>
                      )}
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">📋 Perlinsos</span>
                        <strong className="text-blue-700">{podium.row.perlinsosPercentage}%</strong>
                      </div>
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">📱 IKD</span>
                        <strong className="text-purple-700">{podium.row.ikdPercentage}%</strong>
                      </div>
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">🛡️ BPJS</span>
                        <strong className="text-cyan-800">{podium.row.bpjsPercentage}%</strong>
                      </div>
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">🏠 Kunjungan</span>
                        <strong className="text-amber-800">{podium.row.kunjunganPercentage}%</strong>
                      </div>
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">🔦 Posko</span>
                        <strong className="text-fuchsia-800">{podium.row.poskamlingCount} Giat</strong>
                      </div>
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">🫡 Apel Pagi</span>
                        <strong className="text-emerald-700">{podium.row.apelPercentage}%</strong>
                      </div>
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">🏛️ Agenda</span>
                        <strong className="text-indigo-700">{podium.row.agendaPercentage}%</strong>
                      </div>
                      <div className={`p-1.5 rounded-lg border ${podium.cellClass}`}>
                        <span className="text-slate-400 block font-medium">📅 Lapor</span>
                        <strong className="text-teal-800">{podium.row.hariMelapor}/{podium.row.konsistensiTargetHari}h</strong>
                      </div>
                      <div
                        className={`p-1.5 rounded-lg border col-span-3 ${podium.cellClass}`}
                        title={`${podium.row.umkmApprovedCount} UMKM Disetujui${
                          podium.row.umkmPendingCount > 0
                            ? ` (${podium.row.umkmPendingCount} Menunggu)`
                            : ''
                        }`}
                      >
                        <span className="text-slate-400 font-medium">🏪 Poin 10 · Pendaftaran UMKM: </span>
                        <strong className="text-[#0F766E]">
                          {podium.row.umkmApprovedCount} UMKM Disetujui
                          {podium.row.umkmPendingCount > 0 && (
                            <span className="text-amber-700 font-semibold ml-1">
                              ({podium.row.umkmPendingCount} Menunggu)
                            </span>
                          )}
                        </strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* List / Table of All 24 Kepling Performance (10 Kriteria Terpadu) */}
            <div className="mt-4 overflow-x-auto">
              <div className="divide-y divide-slate-100 xl:min-w-[1320px]">
                <div
                  className={`hidden xl:grid gap-1.5 py-2.5 px-3 text-[10px] font-black text-slate-500 uppercase tracking-wider items-center bg-slate-50/90 rounded-xl mb-1 border border-slate-200/70 ${
                    isPbbAllowed
                      ? 'xl:[grid-template-columns:48px_minmax(175px,1.4fr)_72px_repeat(10,minmax(72px,1fr))_70px]'
                      : 'xl:[grid-template-columns:48px_minmax(185px,1.4fr)_72px_repeat(9,minmax(76px,1fr))_70px]'
                  }`}
                >
                  <div className="text-center">Rank</div>
                  <div className="text-left">Kepala Lingkungan</div>
                  <div className="text-center bg-amber-100/80 text-amber-950 py-1 rounded-md font-black">
                    IKKT
                  </div>
                  {isPbbAllowed && <div className="text-center">💰 PBB (20%)</div>}
                  <div className="text-center">📋 Perlinsos (10%)</div>
                  <div className="text-center">📱 IKD (10%)</div>
                  <div className="text-center">🛡️ BPJS (10%)</div>
                  <div className="text-center">🏠 Kunj (10%)</div>
                  <div className="text-center">🔦 Posko (10%)</div>
                  <div className="text-center">🫡 Apel (10%)</div>
                  <div className="text-center">🏛️ Agenda (5%)</div>
                  <div className="text-center">📅 Lapor (15%)</div>
                  <div className="text-center">🏪 UMKM (10)</div>
                  <div className="text-right">Aksi</div>
                </div>

                {displayedKeplingCards.map((item, index) => {
                  const isTop1 = index === 0;
                  const isTop2 = index === 1;
                  const isTop3 = index === 2;

                  const scoreColorClass =
                    item.compositeScoreDecimal >= 85
                      ? 'bg-emerald-600 text-white'
                      : item.compositeScoreDecimal >= 70
                      ? 'bg-blue-600 text-white'
                      : item.compositeScoreDecimal >= 50
                      ? 'bg-amber-500 text-white'
                      : 'bg-rose-500 text-white';

                  return (
                    <div
                      key={item.kepling.id}
                      className={`py-3 px-3 hover:bg-slate-50/80 rounded-xl transition-colors flex flex-col xl:grid gap-2 xl:gap-1.5 items-start xl:items-center text-xs ${
                        isPbbAllowed
                          ? 'xl:[grid-template-columns:48px_minmax(175px,1.4fr)_72px_repeat(10,minmax(72px,1fr))_70px]'
                          : 'xl:[grid-template-columns:48px_minmax(185px,1.4fr)_72px_repeat(9,minmax(76px,1fr))_70px]'
                      }`}
                    >
                      {/* Rank Badge & Mobile Header */}
                      <div className="flex items-center gap-2 xl:justify-center w-full xl:w-auto justify-between">
                        <div className="flex items-center gap-2">
                          {(() => {
                            const rankNum = index + 1;
                            const isBottom5Rank = rankNum >= 20;
                            return (
                              <span
                                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                                  isTop1
                                    ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-300'
                                    : isTop2
                                    ? 'bg-slate-300 text-slate-900'
                                    : isTop3
                                    ? 'bg-amber-200 text-amber-950'
                                    : isBottom5Rank
                                    ? 'bg-red-600 text-white ring-2 ring-red-400'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                                title={isBottom5Rank ? 'Peringkat 5 Terbawah - Kinerja Kepling Terburuk' : `Peringkat #${rankNum}`}
                              >
                                {rankNum}
                              </span>
                            );
                          })()}
                          <div className="xl:hidden">
                            <span className="font-bold text-slate-900 block">
                              {item.kepling.lingkungan} • {item.kepling.nama}
                            </span>
                            {(index + 1) >= 20 ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-red-100 text-red-800 border border-red-300 mt-0.5">
                                🚨 KINERJA KEPLING TERBURUK
                              </span>
                            ) : isTop1 ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300 mt-0.5">
                                🥇 KEPLING TERBAIK I
                              </span>
                            ) : null}
                            <span className="text-[10px] text-slate-400 font-medium block">
                              {item.reportCount} Laporan ({item.hariMelapor}/{item.konsistensiTargetHari} Hari)
                            </span>
                          </div>
                        </div>

                        {/* Mobile Badge Skor */}
                        <div className="xl:hidden flex flex-col items-end gap-0.5">
                          <span className={`px-2 py-0.5 rounded-full font-black text-xs ${scoreColorClass}`}>
                            {item.compositeScoreDecimal}
                          </span>
                          {item.totalPenaltiTanpaKeterangan > 0 && (
                            <span className="text-[9px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-1.5 rounded">
                              -{item.totalPenaltiTanpaKeterangan} Alpa
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Info Kepling (Desktop) */}
                      <div className="hidden xl:block min-w-0">
                        <div className="font-bold text-xs text-slate-900 truncate flex items-center gap-1 flex-wrap">
                          <span className="truncate">{item.kepling.nama}</span>
                          {item.isOverridden && (
                            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" title="Capaian disesuaikan Super Admin" />
                          )}
                          {(index + 1) >= 20 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-red-100 text-red-800 border border-red-300 shadow-2xs">
                              🚨 TERBURUK
                            </span>
                          )}
                          {isTop1 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs">
                              🥇 TERBAIK I
                            </span>
                          )}
                          {isTop2 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-slate-200 text-slate-800 border border-slate-300 shadow-2xs">
                              🥈 TERBAIK II
                            </span>
                          )}
                          {isTop3 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-950 border border-amber-300 shadow-2xs">
                              🥉 TERBAIK III
                            </span>
                          )}
                        </div>
                        {(() => {
                          const lingStats = kelurahanPemetaanOverview.perLingkunganMap[item.kepling.id];
                          return (
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium mt-0.5">
                              <span>{item.kepling.lingkungan}</span>
                              {lingStats && lingStats.totalRumah > 0 && (
                                <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-1.5 py-0.5 rounded border border-emerald-200">
                                  {lingStats.totalRumah} Rumah
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      {/* Skor Komposit Terpadu (IKKT) */}
                      <div className="hidden xl:flex flex-col items-center justify-center gap-0.5">
                        <span
                          className={`px-2.5 py-1 rounded-full font-black text-xs shadow-2xs ${scoreColorClass}`}
                          title={
                            item.totalPenaltiTanpaKeterangan > 0
                              ? `Skor Dasar: ${item.baseCompositeScoreDecimal} - Potongan Alpa Apel (${item.penaltiApelAlpa}) - Potongan Tidak Hadir Agenda/Posko (${item.penaltiAgendaAlpha}) = ${item.compositeScoreDecimal}`
                              : `Skor Indeks Kinerja Kepling Terpadu: ${item.compositeScoreDecimal}/100`
                          }
                        >
                          {item.compositeScoreDecimal}
                        </span>
                        {item.totalPenaltiTanpaKeterangan > 0 && (
                          <span className="text-[9px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded whitespace-nowrap">
                            -{item.totalPenaltiTanpaKeterangan} Alpa
                          </span>
                        )}
                      </div>

                      {/* 9 Criteria Cells (Mobile Grid + Desktop xl:contents) */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 w-full xl:contents">
                        {/* 1. PBB (20%) */}
                        {isPbbAllowed && (
                          <div
                            onClick={() => onOpenRekapPbb && onOpenRekapPbb()}
                            className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg cursor-pointer hover:bg-emerald-50 transition-colors"
                            title="Klik untuk membuka Rekapitulasi SPPT PBB"
                          >
                            <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">💰 PBB (20%)</div>
                            <span className="inline-block font-black text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded text-[11px]">
                              {item.pbbPercentage}%
                            </span>
                            <span className="text-[10px] text-slate-500 font-semibold block truncate" title={`${item.pbb} dari target ${item.targetPbb} WP`}>
                              {item.pbb}/{item.targetPbb} WP
                            </span>
                          </div>
                        )}

                        {/* 2. Perlinsos (10%) */}
                        <div
                          onClick={() => onNavigateToKunjungan?.()}
                          className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg cursor-pointer hover:bg-blue-50 transition-colors"
                          title="Klik untuk membuka Kunjungan Warga (Perlinsos)"
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">📋 Perlinsos (10%)</div>
                          <span
                            className={`inline-block font-black px-1.5 py-0.5 rounded text-[11px] ${
                              item.perlinsosPercentage >= 100
                                ? 'text-emerald-700 bg-emerald-50'
                                : item.perlinsosPercentage >= 50
                                ? 'text-blue-700 bg-blue-50'
                                : 'text-amber-700 bg-amber-50'
                            }`}
                          >
                            {item.perlinsosPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate" title={`${item.perlinsos} dari ${item.targetPerlinsos} KK`}>
                            {item.perlinsos}/{item.targetPerlinsos} KK
                          </span>
                        </div>

                        {/* 3. IKD (10%) */}
                        <div
                          onClick={() => onNavigateToKunjungan?.()}
                          className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg cursor-pointer hover:bg-purple-50 transition-colors"
                          title="Klik untuk membuka Kunjungan Warga (IKD)"
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">📱 IKD (10%)</div>
                          <span className="inline-block font-black text-purple-800 bg-purple-50 px-1.5 py-0.5 rounded text-[11px]">
                            {item.ikdPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {item.ikd}/{item.targetIkd} Org
                          </span>
                        </div>

                        {/* 4. BPJS TK (10%) */}
                        <div
                          onClick={() => onNavigateToKunjungan?.()}
                          className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg cursor-pointer hover:bg-cyan-50 transition-colors"
                          title="Klik untuk membuka Kunjungan Warga (BPJS)"
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">🛡️ BPJS TK (10%)</div>
                          <span className="inline-block font-black text-cyan-800 bg-cyan-50 px-1.5 py-0.5 rounded text-[11px]">
                            {item.bpjsPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {item.bpjs}/{item.targetBpjs} Org
                          </span>
                        </div>

                        {/* 5. Kunjungan Warga (10%) */}
                        <div
                          onClick={() => onNavigateToKunjungan?.()}
                          className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg cursor-pointer hover:bg-amber-50 transition-colors"
                          title="Klik untuk membuka Buku Kunjungan Warga"
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">🏠 Kunjungan (10%)</div>
                          <span className="inline-block font-black text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded text-[11px]">
                            {item.kunjunganPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate" title={`${item.totalKunjungan} dari target ${item.targetPerlinsos} KK Perlinsos`}>
                            {item.totalKunjungan}/{item.targetPerlinsos} KK
                          </span>
                        </div>

                        {/* 6. Posko & Poskamling (10%) */}
                        <div
                          className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg"
                          title={`Posko Terverifikasi: ${item.validPoskoCount} · Poskamling Manual: ${item.manualPoskamlingCount} (Target: ${item.targetPoskamlingBulan} Giat)`}
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">🔦 Posko/Ronda (10%)</div>
                          <span className="inline-block font-black text-fuchsia-800 bg-fuchsia-50 px-1.5 py-0.5 rounded text-[11px]">
                            {item.poskamlingPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {item.poskamlingCount}/{item.targetPoskamlingBulan} Giat
                          </span>
                        </div>

                        {/* 7. Apel Pagi (10%) */}
                        <div
                          onClick={() => onOpenAbsensiKepling?.()}
                          className={`w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg ${
                            onOpenAbsensiKepling ? 'cursor-pointer hover:bg-emerald-50 transition-colors' : ''
                          }`}
                          title={`Apel Pagi — Hadir: ${item.apelHadir}, Telat: ${item.apelTerlambat}, Izin: ${item.apelIzin}, Sakit: ${item.apelSakit}, Alpa: ${item.apelAlpa} (dari ${item.apelTotal} hari apel)`}
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">🫡 Apel Pagi (10%)</div>
                          <span
                            className={`inline-block font-black px-1.5 py-0.5 rounded text-[11px] ${
                              item.apelPercentage >= 90
                                ? 'text-emerald-700 bg-emerald-50'
                                : item.apelPercentage >= 70
                                ? 'text-amber-700 bg-amber-50'
                                : 'text-rose-700 bg-rose-50'
                            }`}
                          >
                            {item.apelPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            {item.apelTotal > 0 ? `${item.apelHadir}/${item.apelTotal} Hadir` : '0 Apel'}
                            {item.apelAlpa > 0 && (
                              <span className="text-rose-700 font-black ml-1">({item.apelAlpa} Alpa)</span>
                            )}
                          </span>
                        </div>

                        {/* 8. Agenda / Rapat (5%) */}
                        <div
                          onClick={() => onOpenAbsensiKepling?.()}
                          className={`w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg ${
                            onOpenAbsensiKepling ? 'cursor-pointer hover:bg-indigo-50 transition-colors' : ''
                          }`}
                          title={`Agenda Rapat — Hadir: ${item.kehadiranHadir}, Alpha: ${item.kehadiranTidakHadir}, Sakit: ${item.kehadiranSakit}, Izin: ${item.kehadiranIzin} (dari ${item.kehadiranTotal} Agenda)`}
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">🏛️ Agenda (5%)</div>
                          <span
                            className={`inline-block font-black px-1.5 py-0.5 rounded text-[11px] ${
                              item.agendaPercentage >= 90
                                ? 'text-indigo-700 bg-indigo-50'
                                : item.agendaPercentage >= 70
                                ? 'text-blue-700 bg-blue-50'
                                : 'text-rose-700 bg-rose-50'
                            }`}
                          >
                            {item.agendaPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            {item.kehadiranTotal > 0 ? `${item.kehadiranHadir}/${item.kehadiranTotal} Rpt` : '0 Agd'}
                          </span>
                        </div>

                        {/* 9. Konsistensi Laporan Harian (15%) */}
                        <div
                          className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg"
                          title={`Konsistensi Laporan: ${item.hariMelapor} hari melapor dari target ${item.konsistensiTargetHari} hari kalender berjalan`}
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">📅 Konsistensi (15%)</div>
                          <span
                            className={`inline-block font-black px-1.5 py-0.5 rounded text-[11px] ${
                              item.konsistensiPercentage >= 85
                                ? 'text-teal-800 bg-teal-50'
                                : item.konsistensiPercentage >= 60
                                ? 'text-amber-700 bg-amber-50'
                                : 'text-rose-700 bg-rose-50'
                            }`}
                          >
                            {item.konsistensiPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {item.hariMelapor}/{item.konsistensiTargetHari} Hari
                          </span>
                        </div>

                        {/* 10. Pendaftaran UMKM (Real-Time) */}
                        <div
                          className="w-full xl:w-auto text-center bg-slate-50 xl:bg-transparent p-1.5 xl:p-0 rounded-lg"
                          title={`${item.umkmApprovedCount} UMKM Disetujui${
                            item.umkmPendingCount > 0
                              ? ` (${item.umkmPendingCount} Menunggu Verifikasi)`
                              : ''
                          }`}
                        >
                          <div className="text-[10px] text-slate-400 font-bold xl:hidden mb-0.5">🏪 UMKM (Poin 10)</div>
                          <span
                            className={`inline-block font-black px-1.5 py-0.5 rounded text-[11px] ${
                              item.umkmPercentage >= 80
                                ? 'text-[#0F766E] bg-teal-50'
                                : item.umkmPercentage >= 40
                                ? 'text-amber-700 bg-amber-50'
                                : 'text-slate-600 bg-slate-100'
                            }`}
                          >
                            {item.umkmPercentage}%
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {item.umkmApprovedCount} UMKM
                            {item.umkmPendingCount > 0 && (
                              <span className="text-amber-700 font-bold ml-0.5">
                                ({item.umkmPendingCount} Mng)
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Aksi Buttons */}
                      <div className="flex items-center justify-end gap-1.5 w-full xl:w-auto pt-2 xl:pt-0 border-t xl:border-0 border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKepling(item.kepling);
                            setIsModalEditOpen(true);
                          }}
                          className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 transition-colors cursor-pointer border border-amber-200"
                          title="Edit Target PERLINSOS, IKD, BPJS atau Total Capaian Kepling ini"
                        >
                          <Sliders className="w-3.5 h-3.5 text-amber-700" />
                        </button>

                        {onSelectKeplingRiwayat && (
                          <button
                            type="button"
                            onClick={() => onSelectKeplingRiwayat(item.kepling.nama)}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-100 hover:text-emerald-800 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer text-center"
                            title="Lihat riwayat laporan kepling ini"
                          >
                            Riwayat
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* RINCIAN SELURUH LAPORAN MASUK SE-KELURAHAN (VIRTUAL LIST WINDOWING)       */}
          {/* ========================================================================= */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center font-black shrink-0">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Rincian Seluruh Laporan Masuk ({filteredReportsByPeriod.length} Laporan Periode Ini)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Sistem Virtual Windowing aktif agar performa HP berspesifikasi rendah tetap lancar & hemat RAM
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>⚡ Virtual Windowing</span>
                </span>
              </div>
            </div>

            {/* Filter & Search Bar for Admin Reports */}
            <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2 border-t border-slate-100">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cari nama kepling, lingkungan, tanggal, kegiatan..."
                  value={adminReportSearch}
                  onChange={(e) => setAdminReportSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:border-emerald-500 focus:outline-none transition-colors"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={adminReportKeplingFilter}
                  onChange={(e) => setAdminReportKeplingFilter(e.target.value)}
                  className="w-full sm:w-48 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:bg-white focus:border-emerald-500 focus:outline-none transition-colors cursor-pointer"
                >
                  <option value="ALL">Semua 24 Lingkungan</option>
                  {KEPLING_ACCOUNTS.map((k) => (
                    <option key={k.id} value={k.nama}>
                      {k.lingkungan} - {k.nama}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Virtual List Container */}
            {adminFilteredReports.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl text-slate-500 space-y-2">
                <AlertCircle className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-xs font-bold text-slate-700">
                  Tidak ditemukan laporan yang sesuai dengan filter.
                </p>
                <p className="text-[11px] text-slate-400">
                  Coba ganti kata kunci pencarian atau ubah filter lingkungan.
                </p>
              </div>
            ) : (
              <VirtualList
                items={adminFilteredReports}
                itemHeight={96}
                overscan={4}
                maxHeight="480px"
                keyExtractor={(rep) => rep.id}
                renderItem={(rep) => (
                  <div
                    key={rep.id}
                    onClick={() => onOpenReportDetail && onOpenReportDetail(rep)}
                    className="mb-2.5 p-3.5 sm:p-4 bg-slate-50/80 hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-300 rounded-2xl transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                          {rep.hari}
                        </span>
                        <span className="text-xs font-bold text-slate-800">
                          {rep.tanggal}
                        </span>
                        <span className="text-xs font-black text-slate-900 bg-emerald-100/80 text-emerald-950 px-2 py-0.5 rounded">
                          {rep.namaKepling}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">
                          {rep.jabatan}
                        </span>
                        {rep.jumlahDokumentasi > 0 && (
                          <span className="text-[10px] font-bold text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                            📷 {rep.jumlahDokumentasi} Foto
                          </span>
                        )}
                      </div>
                      {rep.kinerja?.kegiatanLainnya && (
                        <p className="text-xs text-slate-600 line-clamp-1">
                          {rep.kinerja.kegiatanLainnya}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 text-xs font-bold text-slate-700 shrink-0 self-end sm:self-auto">
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs text-center">
                        <span className="text-[9px] text-slate-400 block font-normal uppercase">PBB</span>
                        <span className="text-emerald-700 text-[11px] font-black">{rep.kinerja?.opsirPbbWp || '0'} WP</span>
                      </div>
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs text-center">
                        <span className="text-[9px] text-slate-400 block font-normal uppercase">Perlinsos</span>
                        <span className="text-blue-700 text-[11px] font-black">{rep.kinerja?.perlinsosKk || '0'} KK</span>
                      </div>
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs text-center">
                        <span className="text-[9px] text-slate-400 block font-normal uppercase">IKD</span>
                        <span className="text-purple-700 text-[11px] font-black">{rep.kinerja?.ikdOrang || '0'} Org</span>
                      </div>
                      <div className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs text-center">
                        <span className="text-[9px] text-slate-400 block font-normal uppercase">BPJS</span>
                        <span className="text-amber-700 text-[11px] font-black">{rep.kinerja?.bpjsKetenagakerjaanOrang || '0'} Org</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </div>
                )}
              />
            )}
          </div>
        </div>
      )}

      {/* Modal Kelola Target & Capaian Kepling (Super Admin) */}
      {isModalEditOpen && (
        <ModalEditTargetCapaian
          isOpen={isModalEditOpen}
          onClose={() => {
            setIsModalEditOpen(false);
            setEditingKepling(null);
          }}
          selectedKeplingAccount={editingKepling}
          targetsMap={targetsMap}
          reportedStatsMap={reportedStatsMap}
          onSaveKepling={handleSaveKeplingTarget}
          onSaveAll={handleSaveAllTargets}
          onResetDefaults={handleResetDefaults}
        />
      )}
    </div>
  );
};
