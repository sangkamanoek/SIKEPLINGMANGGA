/**
 * MusrenbangPortalPage.tsx
 * Halaman Portal Khusus untuk Usulan Musrenbang Kelurahan Mangga Tahun 2027.
 * Terisolasi dari Portal Layanan Warga reguler (Surat & Aduan) sesuai kebijakan Kelurahan Mangga.
 * Dapat diakses langsung melalui tautan khusus /musrenbang untuk dibagikan kepada masyarakat.
 */

import React, { useState } from 'react';
import { ArrowLeft, Building2, Check, MessageCircle, Share2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { MusrenbangWargaSection } from './MusrenbangWargaSection';
import {
  copyTextWithFallback,
  getMusrenbangWhatsAppMessage,
  getMusrenbangWhatsAppShareUrl,
  getPublicMusrenbangShareUrl,
} from '../lib/musrenbangService';

interface MusrenbangPortalPageProps {
  onBackToHome: () => void;
  onOpenLoginInternal: () => void;
  isLoggedInInternal?: boolean;
  embeddedInPublicLayout?: boolean;
}

export const MusrenbangPortalPage: React.FC<MusrenbangPortalPageProps> = ({
  onBackToHome,
  onOpenLoginInternal,
  isLoggedInInternal = false,
  embeddedInPublicLayout = true,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const shareUrl = getPublicMusrenbangShareUrl();
  const waShareUrl = getMusrenbangWhatsAppShareUrl(shareUrl);

  const handleCopyOrShare = async () => {
    const ok = await copyTextWithFallback(shareUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Musrenbang Kelurahan Mangga 2027',
          text: getMusrenbangWhatsAppMessage(shareUrl),
          url: shareUrl,
        });
      } catch {
        // user cancelled share sheet
      }
    }
  };

  const shareActions = (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      <a
        href={waShareUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="px-3 py-2 min-h-[44px] rounded-xl text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
        title="Bagikan tautan Musrenbang 2027 melalui WhatsApp"
      >
        <MessageCircle className="w-4 h-4 shrink-0" />
        <span>Kirim WA</span>
      </a>

      <button
        type="button"
        onClick={handleCopyOrShare}
        className="px-3 py-2 min-h-[44px] rounded-xl text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5"
        title="Salin tautan langsung Musrenbang 2027"
      >
        {copiedLink ? (
          <Check className="w-4 h-4 text-[#16A34A] shrink-0" />
        ) : (
          <Share2 className="w-4 h-4 text-[#0F766E] shrink-0" />
        )}
        <span>{copiedLink ? 'Link Tersalin' : 'Salin Link'}</span>
      </button>

      {(!embeddedInPublicLayout || isLoggedInInternal) && (
        <button
          type="button"
          onClick={onOpenLoginInternal}
          className="px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isLoggedInInternal ? 'Ke Dashboard' : 'Masuk Petugas'}
        </button>
      )}
    </div>
  );

  if (embeddedInPublicLayout) {
    return (
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-sm font-semibold text-[#0F172A] hover:border-[#0F766E] hover:text-[#0F766E] transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Beranda</span>
          </button>

          {shareActions}
        </div>

        <MusrenbangWargaSection />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col font-sans pb-[calc(env(safe-area-inset-bottom)+4rem)]">
      <nav className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-3 sm:px-6 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-2.5 sm:pb-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToHome}
            className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-[#0F172A] hover:text-[#0F766E] hover:bg-[#F0FDFA] flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Beranda</span>
          </button>
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <BrandLogo size="sm" />
            <div className="min-w-0">
              <h1 className="text-xs sm:text-base font-bold text-[#0F172A] tracking-tight truncate">
                Musrenbang Kelurahan Mangga 2027
              </h1>
              <p className="text-[11px] sm:text-xs text-[#64748B] truncate flex items-center gap-1.5">
                <Building2 className="w-3 h-3 shrink-0" />
                <span>Pemerintah Kota Medan · Kecamatan Medan Tuntungan</span>
              </p>
            </div>
          </div>
        </div>

        {shareActions}
      </nav>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <MusrenbangWargaSection />
      </main>
    </div>
  );
};
