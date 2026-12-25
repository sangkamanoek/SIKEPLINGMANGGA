/**
 * LandingSelectionPage.tsx
 * Halaman Sambutan Utama SI-MANGGA dengan 4 Kartu Berdampingan (Latar Belakang Putih):
 * 1. Layanan Warga (Surat Keterangan & Pengaduan Lingkungan)
 * 2. Aparatur Kelurahan (Lurah, Seklur, Kasi, 24 Kepling)
 * 3. TP PKK Kelurahan (Pokja I-IV, Dasa Wisma, Posyandu)
 * 4. Menu Khusus: Musrenbang 2027 (Usulan Warga Tahun Anggaran 2027)
 */

import React from 'react';
import {
  FileText,
  Users,
  Flower2,
  ArrowRight,
  CheckCircle2,
  Download,
  Lock,
  Sparkles,
} from 'lucide-react';
import { APP_LOGO_LOCAL, APP_LOGO_FALLBACK } from '../constants/branding';

interface LandingSelectionPageProps {
  onSelectWarga: () => void;
  onSelectAparatur: () => void;
  onSelectPkk: () => void;
  onSelectMusrenbang: () => void;
  isMusrenbangLocked?: boolean;
  onOpenInstallModal?: () => void;
}

export const LandingSelectionPage: React.FC<LandingSelectionPageProps> = ({
  onSelectWarga,
  onSelectAparatur,
  onSelectPkk,
  onSelectMusrenbang,
  isMusrenbangLocked = false,
  onOpenInstallModal,
}) => {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col justify-between selection:bg-amber-500 selection:text-slate-950 font-sans relative overflow-x-clip">
      {/* Top Header Bar */}
      <header className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-4 sm:py-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={APP_LOGO_LOCAL}
            alt="Logo Pemko Medan"
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallbackApplied) {
                img.dataset.fallbackApplied = '1';
                img.src = APP_LOGO_FALLBACK;
              }
            }}
            className="w-10 h-10 sm:w-12 sm:h-12 object-contain drop-shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="text-lg sm:text-2xl font-black tracking-tight text-slate-900 whitespace-nowrap">
                SI-MANGGA
              </span>
              <img
                src="/logo_medan_untuk_semua.png"
                alt="Medan Untuk Semua"
                className="h-4 sm:h-6 w-auto object-contain rounded shadow-xs shrink-0"
              />
            </div>
            <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 leading-snug">
              Kelurahan Mangga · Kec. Medan Tuntungan · Pemerintah Kota Medan
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {onOpenInstallModal && (
            <button
              type="button"
              onClick={onOpenInstallModal}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0 text-amber-700" />
              <span className="sm:hidden">Pasang</span>
              <span className="hidden sm:inline">Pasang Aplikasi</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Hero & 4 Portal Cards Side-by-Side */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col justify-center">
        {/* Title & Headline */}
        <div className="text-center max-w-3xl mx-auto mb-7 sm:mb-9">
          <h1 className="text-[1.65rem] sm:text-4xl md:text-5xl font-black text-slate-900 tracking-tight leading-tight">
            <span className="block">Portal Layanan Terpadu</span>
            <span className="block text-[#235F47] mt-1 sm:mt-2 whitespace-nowrap">
              SI-MANGGA
            </span>
          </h1>
        </div>

        {/* 4 Action Cards Grid (3 Portal Utama + 1 Menu Khusus Musrenbang 2027 Berdampingan) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
          {/* KARTU 1: LAYANAN PUBLIK WARGA */}
          <div
            onClick={onSelectWarga}
            className="group relative bg-white hover:bg-amber-50/30 border-2 border-amber-300 hover:border-amber-500 rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-all duration-300 shadow-md shadow-slate-200/70 hover:shadow-xl hover:shadow-amber-500/10 xl:hover:-translate-y-1.5 cursor-pointer"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-4 sm:mb-5">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 group-hover:scale-105 transition-transform shrink-0">
                  <FileText className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                  Akses Terbuka
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-2 group-hover:text-amber-700 transition-colors">
                Layanan Warga
              </h2>

              <p className="text-xs sm:text-[13px] text-slate-600 mb-4 sm:mb-5 leading-relaxed">
                Pengajuan Surat Keterangan Online, Laporan Aduan Lingkungan, Informasi Persyaratan, dan Lacak Status Tiket.
              </p>

              <div className="space-y-2 pt-3.5 border-t border-slate-200 mb-5 sm:mb-6 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Surat Domisili Usaha, Diri &amp; Penghasilan</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Aduan Kebersihan, Parit &amp; Trantibum</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Pelacakan Nomor Tiket / 16 Digit NIK</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20 cursor-pointer"
            >
              <span>Buka Layanan Warga</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          {/* KARTU 2: LOGIN APARATUR KELURAHAN */}
          <div
            onClick={onSelectAparatur}
            className="group relative bg-white hover:bg-blue-50/30 border-2 border-blue-200 hover:border-blue-500 rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-all duration-300 shadow-md shadow-slate-200/70 hover:shadow-xl hover:shadow-blue-500/10 xl:hover:-translate-y-1.5 cursor-pointer"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-4 sm:mb-5">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 group-hover:scale-105 transition-transform shrink-0">
                  <Users className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-300 whitespace-nowrap">
                  Internal ASN / Kepling
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-2 group-hover:text-blue-700 transition-colors">
                Aparatur Kelurahan
              </h2>

              <p className="text-xs sm:text-[13px] text-slate-600 mb-4 sm:mb-5 leading-relaxed">
                Portal kerja internal Lurah, Seklur, para Kasi, Petugas Bapenda, dan 24 Kepala Lingkungan.
              </p>

              <div className="space-y-2 pt-3.5 border-t border-slate-200 mb-5 sm:mb-6 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Validasi Berkas &amp; Cetak Word (.docx)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Laporan Harian PBB, Perlinsos &amp; Sambang</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Absensi Apel Pagi, Agenda &amp; Posko</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-blue-600/20 cursor-pointer"
            >
              <span>Login Aparatur</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          {/* KARTU 3: LOGIN PKK KELURAHAN MANGGA */}
          <div
            onClick={onSelectPkk}
            className="group relative bg-white hover:bg-emerald-50/30 border-2 border-emerald-200 hover:border-emerald-500 rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-all duration-300 shadow-md shadow-slate-200/70 hover:shadow-xl hover:shadow-emerald-500/10 xl:hover:-translate-y-1.5 cursor-pointer"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-4 sm:mb-5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 group-hover:scale-105 transition-transform shrink-0">
                  <Flower2 className="w-6 h-6" />
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap">
                  Pengurus &amp; Kader
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-2 group-hover:text-emerald-700 transition-colors">
                TP PKK Kelurahan
              </h2>

              <p className="text-xs sm:text-[13px] text-slate-600 mb-4 sm:mb-5 leading-relaxed">
                Sistem informasi dan rekapitulasi 10 Program Pokok PKK, Buku Administrasi, Dasa Wisma, dan Posyandu Pokja IV.
              </p>

              <div className="space-y-2 pt-3.5 border-t border-slate-200 mb-5 sm:mb-6 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Buku Kas Umum (BKU) &amp; Keuangan PKK</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Rekap Posyandu &amp; Dasa Wisma</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>6 Buku Wajib Administrasi PKK</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-600/20 cursor-pointer"
            >
              <span>Login TP PKK</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          {/* KARTU 4 (MENU KHUSUS BERDAMPINGAN): MUSRENBANG 2027 */}
          <div
            onClick={onSelectMusrenbang}
            className={`group relative rounded-3xl p-5 sm:p-6 flex flex-col justify-between transition-all duration-300 shadow-md xl:hover:-translate-y-1.5 cursor-pointer border-2 ${
              isMusrenbangLocked
                ? 'bg-slate-50 hover:bg-rose-50/30 border-rose-300 hover:border-rose-500 shadow-slate-200/70'
                : 'bg-gradient-to-b from-teal-50/70 via-white to-white hover:from-teal-50 border-teal-400 hover:border-teal-600 shadow-teal-500/10 hover:shadow-xl hover:shadow-teal-600/15'
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-4 sm:mb-5">
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center group-hover:scale-105 transition-transform shrink-0 ${
                    isMusrenbangLocked
                      ? 'bg-rose-100 border-rose-200 text-rose-700'
                      : 'bg-teal-600 border-teal-700 text-white'
                  }`}
                >
                  {isMusrenbangLocked ? (
                    <Lock className="w-6 h-6" />
                  ) : (
                    <Sparkles className="w-6 h-6" />
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                    isMusrenbangLocked
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : 'bg-teal-100 text-teal-900 border-teal-300'
                  }`}
                >
                  {isMusrenbangLocked ? (
                    <>
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Dikunci Admin</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Menu Khusus · Terbuka</span>
                    </>
                  )}
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-2 group-hover:text-teal-800 transition-colors">
                Musrenbang 2027
              </h2>

              <p className="text-xs sm:text-[13px] text-slate-600 mb-4 sm:mb-5 leading-relaxed">
                {isMusrenbangLocked
                  ? 'Pelaksanaan Musrenbang 2027 telah selesai dan penerimaan usulan baru dikunci Admin. Warga tetap dapat memantau daftar arsip usulan.'
                  : 'Menu khusus pengajuan usulan pembangunan warga Lingkungan I–XXIV untuk Tahun Anggaran 2027.'}
              </p>

              <div className="space-y-2 pt-3.5 border-t border-slate-200 mb-5 sm:mb-6 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Formulir 3 Langkah + Nomor Tiket MRB</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Titik GPS Google Maps &amp; 3 Foto Lapangan</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Rekap Terbuka, Ekspor CSV &amp; Cetak</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className={`w-full min-h-[44px] py-2.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer ${
                isMusrenbangLocked
                  ? 'bg-slate-900 hover:bg-slate-800 text-white shadow-slate-900/15'
                  : 'bg-teal-700 hover:bg-teal-600 active:scale-[0.98] text-white shadow-teal-700/20'
              }`}
            >
              <span>{isMusrenbangLocked ? 'Lihat Arsip 2027' : 'Buka Musrenbang 2027'}</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] border-t border-slate-200 bg-white text-center text-xs text-slate-600">
        <p>© 2026 Kelurahan Mangga</p>
      </footer>
    </div>
  );
};
