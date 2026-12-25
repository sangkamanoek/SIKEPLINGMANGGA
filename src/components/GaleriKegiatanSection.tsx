/**
 * GaleriKegiatanSection.tsx
 * Seksi "Galeri Kegiatan Kelurahan Mangga" pada halaman Beranda publik (`/`).
 * Menampilkan maksimal 6 kegiatan terbaru langsung dari Firestore koleksi `kegiatan_kelurahan`
 * dengan dukungan 1–6 foto per kegiatan, badge jumlah foto, serta modal galeri/lightbox interaktif.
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
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { KegiatanKelurahanItem } from '../types';
import {
  INSTAGRAM_KELURAHAN_URL,
  formatTanggalKegiatan,
  getKegiatanDescription,
  getKegiatanInstagramUrl,
  getKegiatanPhotos,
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
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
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

  const openLightbox = (item: KegiatanKelurahanItem) => {
    setLightboxItem(item);
    setActivePhotoIndex(0);
  };

  const lightboxPhotos = lightboxItem ? getKegiatanPhotos(lightboxItem) : [];
  const lightboxDesc = lightboxItem ? getKegiatanDescription(lightboxItem) : '';
  const lightboxIgUrl = lightboxItem ? getKegiatanInstagramUrl(lightboxItem) : '';

  const goPrevPhoto = () => {
    if (lightboxPhotos.length <= 1) return;
    setActivePhotoIndex((prev) => (prev - 1 + lightboxPhotos.length) % lightboxPhotos.length);
  };

  const goNextPhoto = () => {
    if (lightboxPhotos.length <= 1) return;
    setActivePhotoIndex((prev) => (prev + 1) % lightboxPhotos.length);
  };

  useEffect(() => {
    if (!lightboxItem) return;
    const total = getKegiatanPhotos(lightboxItem).length;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxItem(null);
      } else if (e.key === 'ArrowLeft' && total > 1) {
        setActivePhotoIndex((prev) => (prev - 1 + total) % total);
      } else if (e.key === 'ArrowRight' && total > 1) {
        setActivePhotoIndex((prev) => (prev + 1) % total);
      }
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
            Galeri Kegiatan Kelurahan Mangga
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
        /* Grid Responsif (1 kolom HP, 2 tablet, 3 desktop) */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const photos = getKegiatanPhotos(item);
            const coverPhoto = photos[0] || '';
            const desc = getKegiatanDescription(item);
            const imgFailed = Boolean(brokenImages[item.id]);

            return (
              <article
                key={item.id}
                onClick={() => openLightbox(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openLightbox(item);
                  }
                }}
                className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden flex flex-col group cursor-pointer transition-all duration-200 hover:border-teal-300/80 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              >
                {/* Foto Utama 4:3 (Utuh Tanpa Terpotong) */}
                <div className="relative aspect-[4/3] bg-slate-100 flex items-center justify-center overflow-hidden rounded-t-xl">
                  {coverPhoto && !imgFailed ? (
                    <img
                      src={coverPhoto}
                      alt={item.judul}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="object-contain w-full h-full"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-teal-50 to-slate-100 flex flex-col items-center justify-center p-4 text-center text-[#0F766E]">
                      <Camera className="w-8 h-8 opacity-60 mb-1.5" />
                      <span className="text-xs font-semibold text-slate-700 line-clamp-2">
                        {item.judul}
                      </span>
                    </div>
                  )}

                  {photos.length > 1 && (
                    <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur-xs text-white text-[11px] font-semibold shadow-sm tabular-nums">
                      📷 {photos.length} Foto
                    </span>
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

                    {desc && (
                      <p className="text-xs text-[#64748B] leading-relaxed line-clamp-2">
                        {desc}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F766E] group-hover:underline">
                      {photos.length > 1 ? `Lihat ${photos.length} Foto & Detail` : 'Lihat Detail Kegiatan'}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Galeri / Lightbox */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.judul}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl flex flex-col max-h-[92vh] my-auto"
          >
            {/* Bar Atas Modal dengan Tombol Tutup Mudah Disentuh */}
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 min-w-0">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{formatTanggalKegiatan(lightboxItem.tanggal)}</span>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-semibold text-[#0F766E] truncate">
                  {lightboxItem.kategori}
                </span>
                {lightboxPhotos.length > 1 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-700 tabular-nums">
                      Foto {activePhotoIndex + 1} / {lightboxPhotos.length}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Tutup galeri foto"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Area Scroll Isi Modal */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {/* Foto Besar Aktif + Tombol Navigasi Panah */}
              {lightboxPhotos.length > 0 && (
                <div className="bg-slate-900/95">
                  <div className="relative flex items-center justify-center bg-slate-900/95 p-2 sm:p-3">
                    <img
                      src={lightboxPhotos[activePhotoIndex] || lightboxPhotos[0]}
                      alt={`${lightboxItem.judul} - foto ${activePhotoIndex + 1}`}
                      referrerPolicy="no-referrer"
                      className="object-contain max-h-[65dvh] w-full mx-auto select-none"
                    />

                    {lightboxPhotos.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={goPrevPhoto}
                          aria-label="Foto sebelumnya"
                          className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                        >
                          <ChevronLeft className="w-6 h-6" />
                        </button>
                        <button
                          type="button"
                          onClick={goNextPhoto}
                          aria-label="Foto berikutnya"
                          className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                        >
                          <ChevronRight className="w-6 h-6" />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Barisan Thumbnail Kecil (1–6) */}
                  {lightboxPhotos.length > 1 && (
                    <div className="px-3 py-2.5 bg-slate-900 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto">
                      {lightboxPhotos.map((thumb, idx) => {
                        const isActive = idx === activePhotoIndex;
                        return (
                          <button
                            key={`${idx}-${thumb.slice(-12)}`}
                            type="button"
                            onClick={() => setActivePhotoIndex(idx)}
                            aria-label={`Tampilkan foto ${idx + 1}`}
                            className={`relative w-14 h-11 sm:w-16 sm:h-12 min-h-[44px] rounded-lg overflow-hidden shrink-0 cursor-pointer transition-all border-2 ${
                              isActive
                                ? 'border-teal-400 ring-2 ring-teal-400/40 opacity-100 scale-105'
                                : 'border-transparent opacity-60 hover:opacity-95'
                            }`}
                          >
                            <img
                              src={thumb}
                              alt={`Thumbnail ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Detail Judul, Tanggal, Keterangan Utuh & Tautan Instagram */}
              <div className="p-4 sm:p-6 space-y-3 bg-white">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    <span>{formatTanggalKegiatan(lightboxItem.tanggal)}</span>
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] leading-snug">
                    {lightboxItem.judul}
                  </h3>
                </div>

                {lightboxDesc && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {lightboxDesc}
                  </p>
                )}

                {lightboxIgUrl && (
                  <div className="pt-2">
                    <a
                      href={lightboxIgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-gradient-to-r from-[#E1306C] to-[#C13584] hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-sm transition-opacity"
                    >
                      <StoreLinkIcon iconType="instagram" className="w-4 h-4 shrink-0" />
                      <span>Lihat di Instagram @kelurahanmangga</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
