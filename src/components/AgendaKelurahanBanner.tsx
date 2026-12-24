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
      <div className="bg-gradient-to-r from-teal-900 via-emerald-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-sm border border-teal-500/30 relative overflow-hidden animate-fade-in">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-40 h-40 bg-teal-500/10 rounded-full blur-xl pointer-events-none" />
        
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 flex-1 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-500/40 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-teal-500 text-slate-950 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider">
                  Agenda Resmi Kelurahan
                </span>
                <span className="text-xs font-bold text-teal-200 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-teal-400" /> {currentAgenda.tanggalKegiatan} {currentAgenda.jamKegiatan ? `• ${currentAgenda.jamKegiatan}` : ''}
                </span>
                {isFinished && (
                  <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold px-2 py-0.5 rounded-full">
                    ✓ Selesai Terlaksana
                  </span>
                )}
              </div>

              <h4 className="font-black text-sm sm:text-base text-white tracking-tight truncate">
                {currentAgenda.namaKegiatan}
              </h4>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 pt-0.5">
                <span className="flex items-center gap-1 truncate max-w-xs">
                  <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" /> {currentAgenda.lokasi}
                </span>
                <span className="text-slate-500">•</span>
                <span className="text-teal-300 font-bold truncate max-w-xs">
                  PJ: {currentAgenda.penanggungJawab || currentAgenda.createdByName || 'Kelurahan Mangga'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end md:self-center shrink-0 flex-wrap">
            {visibleAgendas.length > 1 && (
              <div className="flex items-center gap-1 bg-white/10 px-2 py-1 rounded-xl text-white">
                <button
                  type="button"
                  onClick={() => setCurrentIndex((prev) => (prev - 1 + visibleAgendas.length) % visibleAgendas.length)}
                  className="w-6 h-6 bg-white/10 hover:bg-white/20 rounded-lg font-black flex items-center justify-center text-xs cursor-pointer"
                >
                  ‹
                </button>
                <span className="text-xs font-black px-1 font-mono tabular-nums">
                  {(currentIndex % visibleAgendas.length) + 1} / {visibleAgendas.length}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentIndex((prev) => (prev + 1) % visibleAgendas.length)}
                  className="w-6 h-6 bg-white/10 hover:bg-white/20 rounded-lg font-black flex items-center justify-center text-xs cursor-pointer"
                >
                  ›
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSelectedDetailAgenda(currentAgenda)}
              className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5"
            >
              <span>Baca Detail Agenda</span>
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-notif-sound-modal'))}
              title="Pengaturan Bunyi & Getar HP"
              className="px-3 py-2 bg-teal-950/80 hover:bg-teal-900 border border-teal-500/40 text-teal-200 rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-4 h-4 text-teal-300" />
              <span className="hidden sm:inline">Bunyi &amp; Getar HP</span>
            </button>

            <button
              type="button"
              onClick={() => setDismissedIds((prev) => [...prev, currentAgenda.id])}
              className="p-2 hover:bg-white/10 rounded-xl text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Tutup Banner"
            >
              <X className="w-4 h-4" />
            </button>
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
