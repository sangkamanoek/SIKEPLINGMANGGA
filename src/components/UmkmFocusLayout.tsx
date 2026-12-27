/**
 * UmkmFocusLayout.tsx
 * Layout mode fokus khusus ekosistem Portal UMKM (`/daftar-umkm` dan `/umkm?fokus=umkm`).
 * Menyembunyikan seluruh menu navigasi utama SI-MANGGA dan hanya menampilkan:
 * - Header sticky minimalis: Logo Pemko Medan + "Portal UMKM · Kelurahan Mangga" + 2 tombol
 *   ("Pendaftaran UMKM" dan "Portal UMKM").
 * - Footer identitas singkat Kelurahan Mangga tanpa tautan ke layanan surat/pengaduan.
 */

import React from 'react';
import { BrandLogo } from './BrandLogo';
import { FloatingSocialButtons } from './FloatingSocialButtons';

interface UmkmFocusLayoutProps {
  activeTab: 'daftar' | 'portal';
  onGoToDaftar: () => void;
  onGoToPortal: () => void;
  bgClassName?: string;
  children: React.ReactNode;
}

export const UmkmFocusLayout: React.FC<UmkmFocusLayoutProps> = ({
  activeTab,
  onGoToDaftar,
  onGoToPortal,
  bgClassName = 'bg-[#FAF8F5]',
  children,
}) => {
  const isDaftar = activeTab === 'daftar';
  const isPortal = activeTab === 'portal';

  return (
    <div className={`min-h-screen ${bgClassName} text-slate-900 flex flex-col overflow-x-clip`}>
      {/* Header Fokus 2 Menu */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/80 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-2 sm:pt-0 sm:pb-0">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Kiri: Logo Pemko Medan + teks tanpa tautan ke Beranda */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-50/70 border border-teal-200/70 p-1 flex items-center justify-center shrink-0">
              <BrandLogo size="sm" />
            </div>
            <span className="font-display text-xs sm:text-base font-bold tracking-tight text-slate-900 truncate">
              Portal UMKM · Kelurahan Mangga
            </span>
          </div>

          {/* Kanan: HANYA 2 tombol */}
          <nav
            aria-label="Navigasi Fokus Portal UMKM"
            className="flex items-center gap-1.5 sm:gap-2 shrink-0"
          >
            <button
              type="button"
              onClick={onGoToDaftar}
              aria-current={isDaftar ? 'page' : undefined}
              className={`min-h-[44px] px-2.5 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                isDaftar
                  ? 'bg-teal-50 text-[#0F766E] border-teal-200/80'
                  : 'bg-white hover:bg-slate-50 text-slate-700 hover:text-[#0F766E] border-slate-200'
              }`}
            >
              Pendaftaran UMKM
            </button>
            <button
              type="button"
              onClick={onGoToPortal}
              aria-current={isPortal ? 'page' : undefined}
              className={`min-h-[44px] px-2.5 sm:px-3.5 py-1.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                isPortal
                  ? 'bg-teal-50 text-[#0F766E] border-teal-200/80'
                  : 'bg-white hover:bg-slate-50 text-slate-700 hover:text-[#0F766E] border-slate-200'
              }`}
            >
              Portal UMKM
            </button>
          </nav>
        </div>
      </header>

      {/* Konten Utama */}
      <main className="flex-1">{children}</main>

      {/* Footer Fokus Minimalis — tanpa tautan ke layanan surat/pengaduan */}
      <footer className="border-t border-slate-200/80 bg-white/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
          <p className="font-semibold text-slate-800">
            Kelurahan Mangga · Kecamatan Medan Tuntungan · Kota Medan
          </p>
          <p>Jl. Tembakau Raya No. 35A, Perumnas Simalingkar, Medan 20141</p>
        </div>
      </footer>

      {/* Floating Official Social Buttons (Ikon Bulat Ringkas Tanpa Teks) */}
      <FloatingSocialButtons />
    </div>
  );
};
