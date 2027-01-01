import React, { useEffect, useState } from 'react';
import {
  Building2,
  Shield,
  ShieldCheck,
  MessageCircle,
  ArrowUpRight,
  LucideIcon,
} from 'lucide-react';
import {
  KONTAK_TIGA_PILAR_UPDATED_EVENT,
  KontakPilarKey,
  KontakTigaPilarData,
  buildKontakWaHref,
  fetchKontakTigaPilar,
  formatReadableWaNumber,
  getCachedKontakTigaPilar,
  getCachedKontakTigaPilarSync,
} from '../lib/kontakTigaPilarService';

interface PilarCardMeta {
  key: KontakPilarKey;
  stripClass: string;
  iconBgClass: string;
  buttonClass: string;
  Icon: LucideIcon;
}

const PILAR_CARDS: PilarCardMeta[] = [
  {
    key: 'waCenter',
    stripClass: 'bg-[#0F766E]',
    iconBgClass: 'bg-teal-50 border-teal-100 text-[#0F766E]',
    buttonClass:
      'bg-[#0F766E] hover:bg-[#115E59] text-white',
    Icon: Building2,
  },
  {
    key: 'babinsa',
    stripClass: 'bg-emerald-600',
    iconBgClass: 'bg-emerald-50 border-emerald-100 text-emerald-700',
    buttonClass:
      'bg-emerald-600 hover:bg-emerald-700 text-white',
    Icon: Shield,
  },
  {
    key: 'bhabinkamtibmas',
    stripClass: 'bg-amber-500',
    iconBgClass: 'bg-amber-50 border-amber-100 text-amber-700',
    buttonClass:
      'bg-amber-600 hover:bg-amber-700 text-white',
    Icon: ShieldCheck,
  },
];

export const KontakTigaPilarSection: React.FC = () => {
  const [kontak, setKontak] = useState<KontakTigaPilarData>(() =>
    getCachedKontakTigaPilarSync()
  );

  useEffect(() => {
    let active = true;
    let hasLive = false;

    getCachedKontakTigaPilar()
      .then((cached) => {
        if (!active || hasLive) return;
        setKontak(cached);
      })
      .catch(() => {});

    fetchKontakTigaPilar()
      .then((fresh) => {
        if (!active) return;
        hasLive = true;
        setKontak(fresh);
      })
      .catch(() => {});

    const handleUpdated = (event: Event) => {
      const detail = (event as CustomEvent<KontakTigaPilarData | undefined>).detail;
      if (detail && active) {
        setKontak(detail);
      }
    };

    window.addEventListener(KONTAK_TIGA_PILAR_UPDATED_EVENT, handleUpdated);
    return () => {
      active = false;
      window.removeEventListener(KONTAK_TIGA_PILAR_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  return (
    <section
      aria-labelledby="kontak-tiga-pilar-heading"
      className="mt-6 sm:mt-8 mb-6 sm:mb-8 space-y-3 sm:space-y-4"
    >
      <div>
        <h2
          id="kontak-tiga-pilar-heading"
          className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]"
        >
          Kontak Resmi Tiga Pilar Kelurahan Mangga
        </h2>
        <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
          Hubungi langsung melalui WhatsApp untuk informasi, kewilayahan, atau keadaan darurat.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {PILAR_CARDS.map(({ key, stripClass, iconBgClass, buttonClass, Icon }) => {
          const item = kontak[key];
          const readableNumber = formatReadableWaNumber(item.nomorWa);
          const waHref = buildKontakWaHref(key, item);

          return (
            <div
              key={key}
              className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-sm"
            >
              {/* Strip aksen warna tipis di atas kartu */}
              <div className={`h-1.5 w-full ${stripClass}`} />

              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconBgClass}`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display font-bold text-base text-[#0F172A] leading-snug break-words">
                      {item.label}
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {item.subjudul}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                      WhatsApp Resmi
                    </p>
                    <p className="text-sm font-bold text-[#0F172A] tabular-nums tracking-tight mt-0.5 truncate">
                      {readableNumber}
                    </p>
                  </div>

                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap shrink-0 ${buttonClass}`}
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Chat WA</span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-85" />
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
