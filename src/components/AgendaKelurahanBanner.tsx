import React, { useState, useEffect } from 'react';
import { Calendar, Clock, MapPin, Users, X, Info, ChevronRight, Volume2 } from 'lucide-react';
import { UserAccount, AgendaKelurahanItem } from '../types';
import { getLocalAgendaList, subscribeAgendaFromFirestore } from '../lib/agendaService';
import { getTodayLocalIso } from '../lib/formatter';

interface AgendaKelurahanBannerProps {
  activeAccount: UserAccount;
  onOpenAgenda?: () => void;
}

export const AgendaKelurahanBanner: React.FC<AgendaKelurahanBannerProps> = ({
  onOpenAgenda,
}) => {
  const [agendas, setAgendas] = useState<AgendaKelurahanItem[]>([]);
  const [archivedCount, setArchivedCount] = useState(0);
  const [latestArchived, setLatestArchived] = useState<AgendaKelurahanItem | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [selectedDetailAgenda, setSelectedDetailAgenda] = useState<AgendaKelurahanItem | null>(null);

  useEffect(() => {
    const filterAgendas = (all: AgendaKelurahanItem[]) => {
      const todayIso = getTodayLocalIso();
      const nonCanceled = all.filter((a) => a.statusSelesai !== 'BATAL');
      // Only show today or upcoming agendas that are not yet finished
      const upcoming = nonCanceled.filter(
        (a) => a.tanggalKegiatan >= todayIso && a.statusSelesai !== 'SELESAI'
      );
      upcoming.sort((a, b) => a.tanggalKegiatan.localeCompare(b.tanggalKegiatan));

      const pastOrDone = nonCanceled
        .filter((a) => a.tanggalKegiatan < todayIso || a.statusSelesai === 'SELESAI')
        .sort((a, b) => b.tanggalKegiatan.localeCompare(a.tanggalKegiatan));

      setAgendas(upcoming);
      setArchivedCount(nonCanceled.length);
      setLatestArchived(pastOrDone[0] || null);
      setCurrentIndex(0);
    };

    filterAgendas(getLocalAgendaList());

    const unsub = subscribeAgendaFromFirestore((live) => {
      filterAgendas(live);
    });

    const handleUpdate = () => {
      filterAgendas(getLocalAgendaList());
    };
    window.addEventListener('agenda-data-updated', handleUpdate);

    return () => {
      unsub();
      window.removeEventListener('agenda-data-updated', handleUpdate);
    };
  }, []);

  const visibleAgendas = agendas.filter((a) => !dismissedIds.includes(a.id));
  const currentAgenda = visibleAgendas[currentIndex] || visibleAgendas[0];

  if (!currentAgenda) {
    return (
      <>
        <div className="bg-white/95 rounded-xl border border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 text-slate-600 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </span>
            <span className="font-medium truncate">
              Tidak ada agenda mendesak hari ini
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {onOpenAgenda ? (
              <button
                type="button"
                onClick={onOpenAgenda}
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 transition-colors cursor-pointer"
              >
                <span>Lihat arsip agenda{archivedCount > 0 ? ` (${archivedCount})` : ''}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : latestArchived ? (
              <button
                type="button"
                onClick={() => setSelectedDetailAgenda(latestArchived)}
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 transition-colors cursor-pointer"
              >
                <span>Lihat arsip agenda</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>
        {selectedDetailAgenda && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
              <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                <div>
                  <span className="text-[10px] font-black uppercase bg-teal-100 text-teal-800 px-2.5 py-0.5 rounded-full">
                    Arsip Agenda Kelurahan
                  </span>
                  <h3 className="text-lg font-black text-slate-900 mt-1.5 leading-snug">
                    {selectedDetailAgenda.namaKegiatan}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetailAgenda(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2.5 text-xs text-slate-700">
                <p className="font-bold text-slate-900">
                  {selectedDetailAgenda.tanggalKegiatan} {selectedDetailAgenda.jamKegiatan ? `• ${selectedDetailAgenda.jamKegiatan}` : ''}
                </p>
                <p>{selectedDetailAgenda.lokasi}</p>
                {selectedDetailAgenda.catatan && (
                  <p className="p-3 bg-slate-50 rounded-xl border border-slate-200 whitespace-pre-wrap">
                    {selectedDetailAgenda.catatan}
                  </p>
                )}
              </div>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedDetailAgenda(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  const isFinished = currentAgenda.statusSelesai === 'SELESAI';

  return (
    <>
      <div className="bg-white text-slate-900 rounded-2xl p-3.5 sm:p-4 shadow-xs border border-slate-200/80 border-l-4 border-l-[#059669] animate-fade-in overflow-hidden">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#059669] border border-emerald-200 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>

            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 break-words">
                  Agenda Resmi Kelurahan
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1 break-words">
                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                  <span>
                    {currentAgenda.tanggalKegiatan}
                    {currentAgenda.jamKegiatan ? ` • ${currentAgenda.jamKegiatan}` : ''}
                  </span>
                </span>
                {isFinished && (
                  <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                    ✓ Selesai Terlaksana
                  </span>
                )}
              </div>

              <h4 className="font-bold text-sm sm:text-base text-slate-900 tracking-tight break-words leading-snug line-clamp-2">
                {currentAgenda.namaKegiatan}
              </h4>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 break-words">
                <span className="inline-flex items-start gap-1 break-words min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  <span className="break-words">{currentAgenda.lokasi}</span>
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span className="text-emerald-700 font-semibold break-words min-w-0">
                  PJ: {currentAgenda.penanggungJawab || currentAgenda.createdByName || 'Kelurahan Mangga'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between md:justify-end gap-2 w-full md:w-auto pt-2.5 md:pt-0 border-t border-slate-100 md:border-t-0 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 md:flex-none">
              {visibleAgendas.length > 1 && (
                <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 px-1 py-1 rounded-lg text-slate-700 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((prev) => (prev - 1 + visibleAgendas.length) % visibleAgendas.length)}
                    className="w-6 h-6 bg-white hover:bg-slate-50 border border-slate-200 rounded font-bold flex items-center justify-center text-xs cursor-pointer"
                    aria-label="Agenda sebelumnya"
                  >
                    ‹
                  </button>
                  <span className="text-[11px] font-bold px-1 font-mono tabular-nums">
                    {(currentIndex % visibleAgendas.length) + 1}/{visibleAgendas.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((prev) => (prev + 1) % visibleAgendas.length)}
                    className="w-6 h-6 bg-white hover:bg-slate-50 border border-slate-200 rounded font-bold flex items-center justify-center text-xs cursor-pointer"
                    aria-label="Agenda berikutnya"
                  >
                    ›
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSelectedDetailAgenda(currentAgenda)}
                className="flex-1 md:flex-none h-9 px-3 sm:px-3.5 bg-[#059669] hover:bg-[#047857] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 min-w-0"
              >
                <span className="truncate">Baca Detail Agenda</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-notif-sound-modal'))}
                title="Pengaturan Bunyi & Getar HP"
                aria-label="Pengaturan Bunyi & Getar HP"
                className="h-9 w-9 sm:w-auto sm:px-3 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <Volume2 className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="hidden sm:inline">Bunyi &amp; Getar HP</span>
              </button>

              <button
                type="button"
                onClick={() => setDismissedIds((prev) => [...prev, currentAgenda.id])}
                className="h-9 w-9 inline-flex items-center justify-center hover:bg-slate-100 border border-slate-200 md:border-transparent rounded-lg text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
                title="Tutup Banner"
                aria-label="Tutup Banner"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Read-Only Modal Detail Agenda for Kepling / PKK */}
      {selectedDetailAgenda && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-black uppercase bg-teal-100 text-teal-800 px-2.5 py-0.5 rounded-full">
                  Informasi Resmi Agenda Kelurahan (Read-Only)
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-1.5 leading-snug">
                  {selectedDetailAgenda.namaKegiatan}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailAgenda(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Tanggal & Waktu</span>
                  <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-teal-600" />
                    {selectedDetailAgenda.tanggalKegiatan} {selectedDetailAgenda.jamKegiatan ? `• ${selectedDetailAgenda.jamKegiatan}` : ''}
                  </span>
                </div>

                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Status Pelaksanaan</span>
                  <span className={`font-extrabold px-2 py-0.5 rounded-md inline-block ${
                    selectedDetailAgenda.statusSelesai === 'SELESAI'
                      ? 'bg-emerald-100 text-emerald-800'
                      : selectedDetailAgenda.statusSelesai === 'PROSES'
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}>
                    {selectedDetailAgenda.statusSelesai === 'SELESAI' ? 'Selesai 100%' : selectedDetailAgenda.statusSelesai === 'PROSES' ? 'Sedang Berlangsung' : 'Belum Selesai'}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Lokasi Pelaksanaan</span>
                <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-rose-500" />
                  {selectedDetailAgenda.lokasi}
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Peserta / Sasaran</span>
                <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-blue-600" />
                  {selectedDetailAgenda.peserta}
                </span>
              </div>

              {selectedDetailAgenda.catatan && (
                <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-amber-950 space-y-1">
                  <span className="font-bold text-[10px] text-amber-800 uppercase block">Catatan / Keterangan Tambahan:</span>
                  <p className="font-medium whitespace-pre-wrap leading-relaxed">{selectedDetailAgenda.catatan}</p>
                </div>
              )}

              <div className="p-3 bg-teal-50/70 rounded-2xl border border-teal-200 text-teal-900 text-[11px] flex items-center gap-2">
                <Info className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Agenda ini bersifat informatif. Kepala Lingkungan / PKK dapat membaca dan mempersiapkan diri sesuai jadwal.</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setSelectedDetailAgenda(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black shadow-md cursor-pointer hover:bg-slate-800 transition-colors"
              >
                Tutup Informasi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
