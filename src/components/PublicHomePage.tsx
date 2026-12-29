import React, { useState } from 'react';
import {
  FileText,
  MessageSquareWarning,
  Landmark,
  BookOpen,
  Search,
  ArrowRight,
  Store,
  Plus,
} from 'lucide-react';
import { PublicRoutePath } from './PublicLayout';
import { GaleriKegiatanSection } from './GaleriKegiatanSection';
import { PengumumanBerandaBanner } from './PengumumanBerandaBanner';

interface PublicHomePageProps {
  onNavigate: (path: PublicRoutePath, prefillTicket?: string) => void;
  onOpenPanduanModal: () => void;
  isMusrenbangLocked?: boolean;
}

export const PublicHomePage: React.FC<PublicHomePageProps> = ({
  onNavigate,
  onOpenPanduanModal,
  isMusrenbangLocked = false,
}) => {
  const [quickTicket, setQuickTicket] = useState('');

  const handleQuickTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate('/lacak', quickTicket.trim());
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3 sm:pt-5 pb-0">
      {/* Compact Hero Section */}
      <section className="bg-white rounded-3xl border border-[#E2E8F0] shadow-sm px-4 py-6 sm:px-8 sm:py-10 mb-5 sm:mb-8">
        <div className="max-w-3xl space-y-3.5 sm:space-y-5">
          <div className="space-y-2 sm:space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
              Portal Layanan Publik Resmi • Kelurahan Mangga • Kota Medan
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#0F172A] tracking-tight leading-[1.15] [text-wrap:balance]">
              Layanan Digital Kelurahan Mangga
            </h1>
            <p className="text-sm sm:text-base text-[#64748B] leading-relaxed">
              Ajukan surat keterangan secara bertahap, sampaikan pengaduan warga, berpartisipasi dalam pembangunan dan pantau progres tiket Anda dengan aman.
            </p>
          </div>

          {/* Quick Status Bar */}
          <form
            onSubmit={handleQuickTrackSubmit}
            className="flex flex-col sm:flex-row gap-2.5 pt-1"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={quickTicket}
                onChange={(e) => setQuickTicket(e.target.value)}
                placeholder="Masukkan nomor tiket (misal: SRT-2026-1024)"
                aria-label="Cek Status Tiket"
                className="w-full min-h-[46px] pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-xl bg-slate-50 focus:bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 transition-colors"
              />
            </div>
            <button
              type="submit"
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" />
              <span>Cek Status Tiket</span>
            </button>
          </form>

          {/* Primary CTA Buttons */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-0.5 sm:pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/layanan')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm flex items-center gap-2 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Ajukan Surat</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/musrenbang')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Landmark className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>Usulan Musrenbang</span>
              {isMusrenbangLocked && (
                <span className="text-[11px] font-medium text-amber-700">(Ditutup)</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                window.scrollTo(0, 0);
                onNavigate('/umkm');
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F0FDFA] hover:bg-teal-50 text-[#0F766E] border border-teal-200 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Store className="w-4 h-4 shrink-0" />
              <span>PORTAL UMKM Kelurahan Mangga</span>
            </button>

            <button
              type="button"
              onClick={() => {
                window.scrollTo(0, 0);
                onNavigate('/daftar-umkm');
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white hover:bg-teal-50/70 text-[#0F766E] border border-[#0F766E] font-semibold text-sm flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Daftarkan UMKM</span>
            </button>
          </div>
        </div>
      </section>

      {/* Banner Pengumuman Cepat Kelurahan Mangga (otomatis hilang bila nonaktif / lewat jadwal) */}
      <PengumumanBerandaBanner
        onInternalNavigate={(path) => {
          const validPaths: PublicRoutePath[] = [
            '/',
            '/layanan',
            '/pengaduan',
            '/lacak',
            '/musrenbang',
            '/umkm',
            '/daftar-umkm',
          ];
          if (validPaths.includes(path as PublicRoutePath)) {
            window.scrollTo(0, 0);
            onNavigate(path as PublicRoutePath);
          } else {
            window.location.assign(path);
          }
        }}
      />

      {/* Grid 4 Uniform Service Cards */}
      <section aria-labelledby="layanan-utama-heading" className="space-y-3 sm:space-y-4 mb-5 sm:mb-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2
              id="layanan-utama-heading"
              className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]"
            >
              Layanan Utama Warga
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Pilih layanan administrasi atau partisipasi warga Lingkungan I – XXIV.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          {/* Card 1: Surat Keterangan */}
          <button
            type="button"
            onClick={() => onNavigate('/layanan')}
            className="text-left bg-white rounded-2xl border border-[#E2E8F0] shadow-sm hover:border-[#0F766E]/50 hover:shadow-md p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4 transition-all cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-[#0F172A] group-hover:text-[#0F766E] transition-colors">
                  Surat Keterangan
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Domisili Diri, Penghasilan, Domisili Usaha — pengisian mudah dalam 3 langkah cepat.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
              <span>Buka Formulir</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </button>

          {/* Card 2: Layanan Pengaduan */}
          <button
            type="button"
            onClick={() => onNavigate('/pengaduan')}
            className="text-left bg-white rounded-2xl border border-[#E2E8F0] shadow-sm hover:border-[#0F766E]/50 hover:shadow-md p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4 transition-all cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                <MessageSquareWarning className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-[#0F172A] group-hover:text-[#0F766E] transition-colors">
                  Layanan Pengaduan
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Infrastruktur, Kebersihan, dan Trantibum — sampaikan laporan warga untuk segera ditindaklanjuti.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
              <span>Sampaikan Aduan</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </button>

          {/* Card 3: Musrenbang 2027 */}
          <button
            type="button"
            onClick={() => onNavigate('/musrenbang')}
            className="text-left bg-white rounded-2xl border border-[#E2E8F0] shadow-sm hover:border-[#0F766E]/50 hover:shadow-md p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4 transition-all cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-[#0F172A] group-hover:text-[#0F766E] transition-colors">
                  Musrenbang 2027
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Usulan pembangunan prioritas Lingkungan I–XXIV serta rekap publik transparan.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
              <span>Lihat & Usulkan</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </button>

          {/* Card 4: Portal UMKM */}
          <button
            type="button"
            onClick={() => onNavigate('/umkm')}
            className="text-left bg-white rounded-2xl border border-[#E2E8F0] shadow-sm hover:border-[#0F766E]/50 hover:shadow-md p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4 transition-all cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-[#0F172A] group-hover:text-[#0F766E] transition-colors">
                  Portal UMKM
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Katalog produk &amp; jasa warga Lingkungan I–XXIV via WhatsApp &amp; marketplace.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
              <span>Jelajahi Katalog</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </button>

          {/* Card 5: Panduan & Syarat */}
          <button
            type="button"
            onClick={onOpenPanduanModal}
            className="text-left bg-white rounded-2xl border border-[#E2E8F0] shadow-sm hover:border-[#0F766E]/50 hover:shadow-md p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4 transition-all cursor-pointer group"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-[#0F172A] group-hover:text-[#0F766E] transition-colors">
                  Panduan & Syarat
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Ringkasan syarat berkas surat, estimasi waktu SLA, dan jam layanan kantor.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
              <span>Buka Ringkasan</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </button>
        </div>
      </section>

      {/* Seksi Galeri Kegiatan Kelurahan Mangga */}
      <GaleriKegiatanSection />
    </div>
  );
};
