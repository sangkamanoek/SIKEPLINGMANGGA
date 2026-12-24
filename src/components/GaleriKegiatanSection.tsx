/**
 * GaleriKegiatanSection.tsx
 * Seksi "Kegiatan Kelurahan Mangga" pada halaman Beranda publik (`/`).
 * Menampilkan maksimal 6 kegiatan terbaru langsung dari Firestore koleksi `kegiatan_kelurahan`
 * tanpa data dummy dan tanpa localStorage.
 */

import React, { useEffect, useState } from 'react';
import {
  Camera,
  Calendar,
  ExternalLink,
  X,
  AlertCircle,
  Loader2,
  ArrowUpRight,
} from 'lucide-react';
import { KegiatanKelurahanItem } from '../types';
import {
  INSTAGRAM_KELURAHAN_URL,
  formatTanggalKegiatan,
  normalizeInstagramPostUrl,
  subscribeKegiatanKelurahan,
} from '../lib/galeriKegiatanService';
import { StoreLinkIcon } from './StoreLinkIcon';

function getShortCategoryLabel(kategori: string): string {
  switch (kategori) {
    case 'Pelayanan Publik':
      return 'Pelayanan';
    case 'Posyandu & Kesehatan':
      return 'Posyandu';
    case 'Keamanan / Trantibum':
      return 'Trantibum';
    case 'TP PKK':
      return 'PKK';
    default:
      return kategori || 'Umum';
  }
}

export const GaleriKegiatanSection: React.FC = () => {
  const [items, setItems] = useState<KegiatanKelurahanItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lightboxItem, setLightboxItem] = useState<KegiatanKelurahanItem | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const unsub = subscribeKegiatanKelurahan(
      (fetched) => {
        setItems(fetched.slice(0, 6));
        setLoadError('');
        setIsLoading(false);
      },
      (err) => {
        const code = err?.code || 'firestore-error';
        const msg = err?.message || 'Gagal memuat galeri kegiatan.';
        setLoadError(`[${code}] ${msg}`);
        setIsLoading(false);
      },
      24
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!lightboxItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxItem]);

  return (
    <section aria-labelledby="kegiatan-kelurahan-heading" className="space-y-5">
      {/* Header Seksi */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
            DOKUMENTASI RESMI
          </p>
          <h2
            id="kegiatan-kelurahan-heading"
            className="font-display text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight"
          >
            Kegiatan Kelurahan Mangga
          </h2>
        </div>

        <a
          href={INSTAGRAM_KELURAHAN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start sm:self-auto inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-full bg-white hover:bg-rose-50/70 border border-slate-200/90 hover:border-rose-300 text-xs sm:text-sm font-semibold text-slate-800 hover:text-[#E1306C] shadow-xs transition-colors whitespace-nowrap shrink-0"
        >
          <StoreLinkIcon iconType="instagram" className="w-4 h-4 text-[#E1306C] shrink-0" />
          <span>Lihat di @kelurahanmangga</span>
          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </a>
      </div>

      {/* Konten Galeri */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-[#0F766E] mx-auto" />
          <p className="text-xs sm:text-sm text-slate-500">
            Memuat dokumentasi kegiatan dari Firestore...
          </p>
        </div>
      ) : loadError ? (
        <div className="bg-rose-50 rounded-2xl border border-rose-200 p-6 flex items-start gap-3 text-rose-800">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-xs sm:text-sm">
            <p className="font-bold">Gagal Memuat Galeri Kegiatan</p>
            <p className="break-words text-rose-700">{loadError}</p>
          </div>
        </div>
      ) : items.length === 0 ? (
        /* Kartu Ajakan Ringkas Bila Belum Ada Kegiatan */
        <div className="bg-white rounded-2xl border border-slate-200/80 p-7 sm:p-9 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 shadow-xs">
          <div className="flex items-start gap-4 max-w-xl">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
              <Camera className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A]">
                Ikuti Dokumentasi Kegiatan Kelurahan Mangga
              </h3>
              <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
                Dokumentasi kegiatan pelayanan, gotong royong, dan agenda warga Kelurahan Mangga
                akan ditampilkan di sini. Kunjungi Instagram resmi kami untuk pembaruan harian.
              </p>
            </div>
          </div>

          <a
            href={INSTAGRAM_KELURAHAN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 shadow-xs"
          >
            <StoreLinkIcon iconType="instagram" className="w-4 h-4 shrink-0" />
            <span>Kunjungi @kelurahanmangga</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      ) : (
        /* Grid Responsif Maksimal 6 Kegiatan Terbaru */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const igUrl = normalizeInstagramPostUrl(item.tautanInstagram);
            const hasIgLink = Boolean(igUrl);
            const imgFailed = Boolean(brokenImages[item.id]);

            return (
              <article
                key={item.id}
                onClick={() => {
                  if (!hasIgLink && item.fotoUrl && !imgFailed) {
                    setLightboxItem(item);
                  }
                }}
                role={!hasIgLink ? 'button' : undefined}
                tabIndex={!hasIgLink ? 0 : undefined}
                onKeyDown={(e) => {
                  if (!hasIgLink && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    if (item.fotoUrl && !imgFailed) setLightboxItem(item);
                  }
                }}
                className={`bg-white rounded-2xl border border-slate-200/80 overflow-hidden flex flex-col group transition-all duration-200 hover:border-teal-300/80 hover:shadow-md ${
                  !hasIgLink ? 'cursor-pointer' : ''
                }`}
              >
                {/* Foto Kegiatan 4:3 */}
                <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                  {item.fotoUrl && !imgFailed ? (
                    <img
                      src={item.fotoUrl}
                      alt={item.judul}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-teal-50 to-slate-100 flex flex-col items-center justify-center p-4 text-center text-[#0F766E]">
                      <Camera className="w-8 h-8 opacity-60 mb-1.5" />
                      <span className="text-xs font-semibold text-slate-700 line-clamp-2">
                        {item.judul}
                      </span>
                    </div>
                  )}
                </div>

                {/* Konten Kartu */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-500 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{formatTanggalKegiatan(item.tanggal)}</span>
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-teal-50 text-[#0F766E] border border-teal-200/70 text-[11px] font-semibold">
                        {getShortCategoryLabel(item.kategori)}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-[#0F172A] leading-snug line-clamp-2 group-hover:text-[#0F766E] transition-colors">
                      {item.judul}
                    </h3>

                    {item.keterangan && (
                      <p className="text-xs text-[#64748B] leading-relaxed line-clamp-2">
                        {item.keterangan}
                      </p>
                    )}
                  </div>

                  {hasIgLink ? (
                    <div className="pt-2 border-t border-slate-100">
                      <a
                        href={igUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E1306C] hover:text-[#b91c52] hover:underline transition-colors"
                      >
                        <StoreLinkIcon iconType="instagram" className="w-3.5 h-3.5 shrink-0" />
                        <span>Lihat Postingan IG →</span>
                      </a>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-100">
                      <span className="text-xs font-semibold text-[#0F766E] group-hover:underline">
                        Lihat Foto Penuh
                      </span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal untuk Kartu Tanpa Tautan IG */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.judul}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="tabular-nums">{formatTanggalKegiatan(lightboxItem.tanggal)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#0F766E]">{lightboxItem.kategori}</span>
                </div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  {lightboxItem.judul}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Tutup pratinjau foto"
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 flex items-center justify-center overflow-auto max-h-[68vh]">
              <img
                src={lightboxItem.fotoUrl}
                alt={lightboxItem.judul}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[68vh] object-contain"
              />
            </div>

            {lightboxItem.keterangan && (
              <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200">
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {lightboxItem.keterangan}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
