import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Megaphone,
  ExternalLink,
  Image as ImageIcon,
  X,
  Calendar,
  Maximize2,
} from 'lucide-react';
import {
  PENGUMUMAN_CACHE_KEY,
  PENGUMUMAN_UPDATED_EVENT,
  PengumumanBerandaData,
  PengumumanWarnaTema,
  fetchPengumumanBeranda,
  formatTanggalIndoSingkat,
  getCachedPengumumanBeranda,
  isPengumumanVisibleNow,
} from '../lib/pengumumanBerandaService';
import { getCachedPublicDataSync } from '../lib/publicCache';

interface PengumumanBerandaBannerProps {
  onInternalNavigate?: (path: string) => void;
}

const THEME_STYLES: Record<
  PengumumanWarnaTema,
  {
    wrapper: string;
    badge: string;
    dateText: string;
    bodyText: string;
    linkBtn: string;
    posterBtn: string;
    thumbBorder: string;
  }
> = {
  emerald: {
    wrapper: 'bg-emerald-50/90 border-emerald-200/90',
    badge: 'bg-[#0F766E] text-white',
    dateText: 'text-emerald-800/80',
    bodyText: 'text-slate-800',
    linkBtn:
      'text-[#0F766E] hover:text-[#115E59] bg-white/85 hover:bg-white border-emerald-200',
    posterBtn:
      'bg-white hover:bg-emerald-100/70 text-emerald-900 border-emerald-300',
    thumbBorder: 'border-emerald-200',
  },
  amber: {
    wrapper: 'bg-amber-50/95 border-amber-200/95',
    badge: 'bg-amber-600 text-white',
    dateText: 'text-amber-900/80',
    bodyText: 'text-slate-900',
    linkBtn:
      'text-amber-900 hover:text-amber-950 bg-white/85 hover:bg-white border-amber-300',
    posterBtn:
      'bg-white hover:bg-amber-100/80 text-amber-950 border-amber-300',
    thumbBorder: 'border-amber-200',
  },
  blue: {
    wrapper: 'bg-sky-50/95 border-sky-200/95',
    badge: 'bg-sky-700 text-white',
    dateText: 'text-sky-900/80',
    bodyText: 'text-slate-800',
    linkBtn:
      'text-sky-800 hover:text-sky-950 bg-white/85 hover:bg-white border-sky-200',
    posterBtn:
      'bg-white hover:bg-sky-100/80 text-sky-900 border-sky-300',
    thumbBorder: 'border-sky-200',
  },
};

export const PengumumanBerandaBanner: React.FC<PengumumanBerandaBannerProps> = ({
  onInternalNavigate,
}) => {
  const [data, setData] = useState<PengumumanBerandaData | null>(
    () => getCachedPublicDataSync<PengumumanBerandaData>(PENGUMUMAN_CACHE_KEY)
  );
  const [isPosterModalOpen, setIsPosterModalOpen] = useState(false);
  const [isMarqueePaused, setIsMarqueePaused] = useState(false);

  useEffect(() => {
    let isMounted = true;
    let hasLive = false;

    getCachedPengumumanBeranda()
      .then((cached) => {
        if (!isMounted || hasLive) return;
        if (cached) setData(cached);
      })
      .catch(() => {});

    fetchPengumumanBeranda()
      .then((fresh) => {
        if (!isMounted) return;
        hasLive = true;
        setData(fresh);
      })
      .catch(() => {});

    const handleLiveEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<PengumumanBerandaData | null>;
      if (!isMounted) return;
      hasLive = true;
      setData(customEv.detail ?? null);
    };
    window.addEventListener(PENGUMUMAN_UPDATED_EVENT, handleLiveEvent);

    return () => {
      isMounted = false;
      window.removeEventListener(PENGUMUMAN_UPDATED_EVENT, handleLiveEvent);
    };
  }, []);

  useEffect(() => {
    if (!isPosterModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPosterModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPosterModalOpen]);

  if (!isPengumumanVisibleNow(data)) {
    return null;
  }

  const item = data as PengumumanBerandaData;
  const theme = THEME_STYLES[item.warnaTema] || THEME_STYLES.emerald;
  const expiryLabel = item.tanggalBerakhir
    ? formatTanggalIndoSingkat(item.tanggalBerakhir)
    : '';
  const hasPoster = Boolean(item.fotoPoster);
  const hasLink = Boolean(item.tautanUrl);
  const linkLabel = item.tautanTeks || 'Selengkapnya';
  const isInternalLink = hasLink && item.tautanUrl.startsWith('/');

  const renderActionLink = (compact = false) => {
    if (!hasLink) return null;
    const cls = `inline-flex items-center gap-1 rounded-lg border font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
    } ${theme.linkBtn}`;

    if (isInternalLink && onInternalNavigate) {
      return (
        <button
          type="button"
          onClick={() => onInternalNavigate(item.tautanUrl)}
          className={cls}
        >
          <span>{linkLabel}</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </button>
      );
    }

    return (
      <a
        href={item.tautanUrl}
        target={isInternalLink ? undefined : '_blank'}
        rel={isInternalLink ? undefined : 'noopener noreferrer'}
        className={cls}
      >
        <span>{linkLabel}</span>
        <ExternalLink className="w-3 h-3 shrink-0" />
      </a>
    );
  };

  const posterModal =
    isPosterModalOpen && hasPoster ? (
      <div
        className="fixed inset-0 z-[9995] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsPosterModalOpen(false);
        }}
      >
        <div className="w-full max-w-2xl bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col animate-fade-in">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shrink-0 ${theme.badge}`}
              >
                {item.label}
              </span>
              {expiryLabel && (
                <span className="text-[11px] font-medium text-slate-500 truncate">
                  Berlaku s/d {expiryLabel}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsPosterModalOpen(false)}
              aria-label="Tutup poster"
              className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 sm:p-4 bg-slate-900/95 flex items-center justify-center overflow-auto">
            <img
              src={item.fotoPoster}
              alt={`Poster ${item.label}`}
              className="max-h-[65vh] w-auto max-w-full object-contain rounded-lg"
            />
          </div>

          <div className="p-4 space-y-2.5 bg-white">
            <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line break-words">
              {item.pesan}
            </p>
            {hasLink && <div className="pt-1">{renderActionLink(false)}</div>}
          </div>
        </div>
      </div>
    ) : null;

  return (
    <>
      {item.modeTampil === 'berjalan' ? (
        <section
          aria-label="Pengumuman Kelurahan Mangga"
          className={`rounded-2xl border shadow-xs px-3 py-2.5 sm:px-4 sm:py-2.5 mb-5 sm:mb-7 flex items-center gap-2.5 sm:gap-3 overflow-hidden ${theme.wrapper}`}
        >
          {/* Fixed Label Badge */}
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold tracking-wide whitespace-nowrap shrink-0 ${theme.badge}`}
          >
            <Megaphone className="w-3 h-3 shrink-0" />
            <span>{item.label}</span>
          </span>

          {/* Smooth Marquee Track (auto-pause on hover/touch) */}
          <div
            className="pengumuman-marquee-wrap flex-1 min-w-0 overflow-hidden select-none"
            onTouchStart={() => setIsMarqueePaused(true)}
            onTouchEnd={() => setIsMarqueePaused(false)}
            onTouchCancel={() => setIsMarqueePaused(false)}
            onMouseEnter={() => setIsMarqueePaused(true)}
            onMouseLeave={() => setIsMarqueePaused(false)}
          >
            <div
              className={`pengumuman-marquee-track inline-flex items-center gap-8 whitespace-nowrap text-xs sm:text-sm font-medium ${theme.bodyText} ${
                isMarqueePaused ? 'pengumuman-marquee-paused' : ''
              }`}
            >
              <span className="inline-flex items-center gap-3">
                <span>{item.pesan}</span>
                {expiryLabel && (
                  <span className={`text-[11px] font-semibold ${theme.dateText}`}>
                    (Berlaku s/d {expiryLabel})
                  </span>
                )}
                {hasLink && (
                  <span className="inline-flex items-center">
                    {renderActionLink(true)}
                  </span>
                )}
              </span>
              <span aria-hidden="true" className="opacity-35">
                •
              </span>
              <span aria-hidden="true" className="inline-flex items-center gap-3">
                <span>{item.pesan}</span>
                {expiryLabel && (
                  <span className={`text-[11px] font-semibold ${theme.dateText}`}>
                    (Berlaku s/d {expiryLabel})
                  </span>
                )}
                {hasLink && (
                  <span className="inline-flex items-center">
                    {renderActionLink(true)}
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* Optional Lihat Poster button at right end */}
          {hasPoster && (
            <button
              type="button"
              onClick={() => setIsPosterModalOpen(true)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${theme.posterBtn}`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Lihat Poster</span>
            </button>
          )}
        </section>
      ) : (
        <section
          aria-label="Pengumuman Kelurahan Mangga"
          className={`rounded-2xl border shadow-xs px-3.5 py-3 sm:px-4 sm:py-3.5 mb-5 sm:mb-7 overflow-hidden ${theme.wrapper}`}
        >
          <div className="flex items-start gap-3">
            {/* Optional Poster Thumbnail on left */}
            {hasPoster && (
              <button
                type="button"
                onClick={() => setIsPosterModalOpen(true)}
                title="Klik untuk memperbesar poster"
                className={`relative group w-14 h-14 rounded-lg overflow-hidden border shrink-0 bg-white cursor-pointer ${theme.thumbBorder}`}
              >
                <img
                  src={item.fotoPoster}
                  alt={`Poster ${item.label}`}
                  className="w-14 h-14 object-cover rounded-lg group-hover:scale-105 transition-transform"
                  loading="lazy"
                />
                <span className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/35 flex items-center justify-center transition-colors">
                  <Maximize2 className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                </span>
              </button>
            )}

            {/* Text & Optional Action */}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold tracking-wide whitespace-nowrap ${theme.badge}`}
                >
                  <Megaphone className="w-3 h-3 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {expiryLabel && (
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium ${theme.dateText}`}
                  >
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span>s/d {expiryLabel}</span>
                  </span>
                )}
              </div>

              <p
                className={`text-xs sm:text-sm font-medium leading-snug line-clamp-2 break-words ${theme.bodyText}`}
              >
                {item.pesan}
              </p>

              {(hasLink || hasPoster) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {hasLink && renderActionLink(true)}
                  {hasPoster && (
                    <button
                      type="button"
                      onClick={() => setIsPosterModalOpen(true)}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
                    >
                      Perbesar Poster
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {posterModal &&
        (typeof document !== 'undefined'
          ? createPortal(posterModal, document.body)
          : posterModal)}
    </>
  );
};
