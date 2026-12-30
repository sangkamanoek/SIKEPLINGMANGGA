import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import { LaporanPoskamlingItem } from '../types';
import {
  fetchPoskamlingByBulan,
  fetchPoskamlingByTanggal,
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

  const [monthReports, setMonthReports] = useState<LaporanPoskamlingItem[]>([]);
  const [dailyReportsExtra, setDailyReportsExtra] = useState<LaporanPoskamlingItem[] | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [selectedPreview, setSelectedPreview] = useState<LaporanPoskamlingItem | null>(null);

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

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const bulanList = await fetchPoskamlingByBulan(selectedMonthPrefix);
      setMonthReports(bulanList);

      // Hemat kuota: jika tanggal terpilih masih di dalam bulan terpilih, tidak perlu query kedua
      if (selectedDate.slice(0, 7) !== selectedMonthPrefix) {
        const dayList = await fetchPoskamlingByTanggal(selectedDate);
        setDailyReportsExtra(dayList);
      } else {
        setDailyReportsExtra(null);
      }
    } catch {
      setErrorMsg('Gagal memuat data laporan Poskamling. Silakan coba muat ulang.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedMonthPrefix, selectedDate]);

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
        todayItem?.statusKondisi || '-',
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
              onClick={loadData}
              disabled={isLoading}
              className="h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#059669]' : ''}`} />
              <span>Muat Ulang</span>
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
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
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
          ) : (
            <>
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
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-extrabold text-emerald-900">
                                {row.lingkunganLabel}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                  report.statusKondisi === 'Ada Catatan'
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {report.statusKondisi === 'Ada Catatan' ? 'Ada Catatan' : 'Aman'}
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

                        <div className="pt-2 border-t border-rose-200/70">
                          {row.wa ? (
                            <a
                              href={buildWaReminderHref(row.wa, row.roman, row.namaKepling)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full h-8 px-2.5 rounded-lg bg-white hover:bg-emerald-50 border border-rose-200 hover:border-emerald-300 text-rose-700 hover:text-[#059669] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Ingatkan WA</span>
                            </a>
                          ) : (
                            <span className="block text-center text-[11px] text-slate-400 py-1">
                              Nomor WA belum tersedia
                            </span>
                          )}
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
                    <div className="flex items-center gap-3 text-[11px] font-semibold">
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
                    {selectedPreview.statusKondisi}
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
