import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  RefreshCw,
  Eye,
  X,
  MessageCircle,
  Loader2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { UserAccount } from '../types';
import { KONTAK_WA_KEPLING } from '../constants/kontakKepling';
import { formatTanggalIndonesia } from '../lib/formatter';
import {
  IzinKeplingRecord,
  StatusIzinKepling,
  fetchAllIzinKepling,
  updateStatusIzinKepling,
} from '../lib/izinKeplingService';

interface KelolaIzinKeplingViewProps {
  currentUser: UserAccount;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type FilterStatusTab = 'Semua' | StatusIzinKepling;

export const KelolaIzinKeplingView: React.FC<KelolaIzinKeplingViewProps> = ({
  currentUser,
  onShowToast,
}) => {
  const [items, setItems] = useState<IzinKeplingRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<FilterStatusTab>('Semua');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [catatanMap, setCatatanMap] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; title: string } | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchAllIzinKepling();
      setItems(list);
    } catch {
      setErrorMsg('Gagal memuat daftar pengajuan izin Kepling.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    let menunggu = 0;
    let disetujui = 0;
    let ditolak = 0;
    items.forEach((it) => {
      if (it.status === 'Disetujui') disetujui += 1;
      else if (it.status === 'Ditolak') ditolak += 1;
      else menunggu += 1;
    });
    return { menunggu, disetujui, ditolak, total: items.length };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((it) => {
      if (filterStatus !== 'Semua' && it.status !== filterStatus) return false;
      if (!q) return true;
      return (
        it.namaKepling.toLowerCase().includes(q) ||
        it.lingkungan.toLowerCase().includes(q) ||
        it.jenisIzin.toLowerCase().includes(q) ||
        it.alasan.toLowerCase().includes(q) ||
        it.penggantiSementara.toLowerCase().includes(q)
      );
    });
  }, [items, filterStatus, searchTerm]);

  const handleUpdateStatus = async (
    item: IzinKeplingRecord,
    nextStatus: 'Disetujui' | 'Ditolak'
  ) => {
    setProcessingId(item.id);
    try {
      const catatan = (catatanMap[item.id] ?? item.catatanLurah ?? '').trim();
      const diprosesOleh = currentUser?.nama || 'Lurah';
      await updateStatusIzinKepling(item.id, nextStatus, catatan, diprosesOleh);

      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? {
                ...row,
                status: nextStatus,
                catatanLurah: catatan,
                diprosesOleh,
                diprosesPada: nowIso,
                updatedAt: nowIso,
              }
            : row
        )
      );

      onShowToast?.(
        nextStatus === 'Disetujui'
          ? `Permohonan ${item.jenisIzin} ${item.lingkungan} disetujui & tersinkron ke Absensi dan Poskamling.`
          : `Permohonan ${item.jenisIzin} ${item.lingkungan} ditolak.`,
        'success'
      );
    } catch (err: any) {
      onShowToast?.(err?.message || 'Gagal memperbarui status izin.', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const buildWaHref = (item: IzinKeplingRecord) => {
    const rawWa = KONTAK_WA_KEPLING[item.nomorLingkungan]?.wa || '';
    const digits = rawWa.replace(/\D/g, '');
    if (!digits) return '';
    const normWa = digits.startsWith('08') ? `62${digits.slice(1)}` : digits;
    const pesan = `Halo ${item.namaKepling} (${item.lingkungan}), terkait pengajuan ${item.jenisIzin} tanggal ${item.tanggalMulai} s.d. ${item.tanggalSelesai} melalui Aplikasi SI-MANGGA, status saat ini: ${item.status}. Terima kasih.`;
    return `https://wa.me/${normWa}?text=${encodeURIComponent(pesan)}`;
  };

  return (
    <div className="space-y-4 pb-20 md:pb-8">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Persetujuan Izin / Cuti Kepala Lingkungan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verifikasi permohonan izin 24 Kepling Kelurahan Mangga
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 self-start sm:self-center cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-600' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-sky-50/80 border border-sky-200/80 text-[11.5px] text-sky-900 flex items-start gap-2">
          <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
          <span>
            Pengajuan yang berstatus <strong>Disetujui</strong> otomatis terbaca pada tampilan{' '}
            <strong>Absensi Apel Pagi</strong>, <strong>Absensi Agenda Kepling</strong>, dan{' '}
            <strong>Rekap Poskamling</strong>.
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 3 KPI Ringkas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Menunggu Persetujuan</p>
            <p className="text-2xl font-extrabold text-amber-600 tabular-nums mt-1">
              {counts.menunggu}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Disetujui</p>
            <p className="text-2xl font-extrabold text-sky-700 tabular-nums mt-1">
              {counts.disetujui}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Ditolak</p>
            <p className="text-2xl font-extrabold text-rose-600 tabular-nums mt-1">
              {counts.ditolak}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter & Daftar Pengajuan */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['Semua', 'Menunggu', 'Disetujui', 'Ditolak'] as FilterStatusTab[]).map((tab) => {
              const active = filterStatus === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterStatus(tab)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama Kepling / lingkungan..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-600 text-xs text-slate-800 outline-none"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
            <span>Memuat pengajuan izin...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 px-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            Belum ada pengajuan izin Kepling yang sesuai filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredItems.map((item) => {
              const isBusy = processingId === item.id;
              const waHref = buildWaHref(item);
              const badgeClass =
                item.status === 'Disetujui'
                  ? 'bg-sky-100 text-sky-800 border-sky-200'
                  : item.status === 'Ditolak'
                  ? 'bg-rose-100 text-rose-700 border-rose-200'
                  : 'bg-amber-100 text-amber-800 border-amber-200';
              const cardBorder =
                item.status === 'Disetujui'
                  ? 'border-sky-200/90 bg-sky-50/25'
                  : item.status === 'Ditolak'
                  ? 'border-rose-200/80 bg-rose-50/20'
                  : 'border-amber-200/90 bg-amber-50/25';

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${cardBorder}`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-extrabold text-slate-900">
                            {item.lingkungan}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                            {item.jenisIzin}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-700 mt-0.5">
                          {item.namaKepling}
                        </p>
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10.5px] font-bold shrink-0 ${badgeClass}`}
                      >
                        {item.status}
                      </span>
                    </div>

                    <p className="text-[11.5px] font-bold text-sky-900">
                      {formatTanggalIndonesia(item.tanggalMulai)}
                      {item.tanggalSelesai && item.tanggalSelesai !== item.tanggalMulai
                        ? ` s.d. ${formatTanggalIndonesia(item.tanggalSelesai)}`
                        : ''}
                    </p>

                    <p className="text-xs text-slate-700 leading-relaxed">{item.alasan}</p>

                    {item.penggantiSementara && (
                      <p className="text-[11.5px] text-slate-600">
                        Pengganti Sementara:{' '}
                        <strong className="text-slate-900">{item.penggantiSementara}</strong>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {item.lampiranFoto && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhoto({
                              src: item.lampiranFoto,
                              title: `Lampiran ${item.jenisIzin} — ${item.lingkungan} (${item.namaKepling})`,
                            })
                          }
                          className="h-7 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat Lampiran</span>
                        </button>
                      )}

                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-7 px-2.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Hubungi WA</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Catatan Lurah + Tombol Persetujuan */}
                  <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
                    <input
                      type="text"
                      value={catatanMap[item.id] ?? item.catatanLurah ?? ''}
                      onChange={(e) =>
                        setCatatanMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Catatan Lurah (opsional)..."
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-sky-600"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isBusy || item.status === 'Disetujui'}
                        onClick={() => handleUpdateStatus(item, 'Disetujui')}
                        className="h-8 px-3 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>{item.status === 'Disetujui' ? 'Disetujui' : 'Setujui'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || item.status === 'Ditolak'}
                        onClick={() => handleUpdateStatus(item, 'Ditolak')}
                        className="h-8 px-3 rounded-lg bg-white hover:bg-rose-50 disabled:opacity-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{item.status === 'Ditolak' ? 'Ditolak' : 'Tolak'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Pratinjau Lampiran */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {previewPhoto.title}
              </p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 flex items-center justify-center">
              <img
                src={previewPhoto.src}
                alt={previewPhoto.title}
                className="max-h-[70vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
