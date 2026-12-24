import React, { useState } from 'react';
import QRCode from 'react-qr-code';
import {
  Smartphone,
  Download,
  CheckCircle2,
  Share2,
  X,
  Info,
  TabletSmartphone,
  Copy,
  Check,
  QrCode,
  ExternalLink,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BrandLogo } from './BrandLogo';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FALLBACK_PUBLIC_URL = 'https://ais-pre-ylr7rcnshlcw5yeq7pcvq6-920053872736.asia-southeast1.run.app';

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({ isOpen, onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installSuccess, setInstallSuccess] = useState(false);
  const [installGuideVisible, setInstallGuideVisible] = useState(false);
  const [platformTab, setPlatformTab] = useState<'android' | 'ios'>(() => (isIOS ? 'ios' : 'android'));
  const [isCopied, setIsCopied] = useState(false);

  const [shareUrl] = useState(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      return window.location.origin;
    }
    return FALLBACK_PUBLIC_URL;
  });

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    if (isInstallable) {
      const res = await install();
      if (res) {
        setInstallSuccess(true);
        setTimeout(() => {
          onClose();
        }, 1800);
      }
    } else {
      setInstallGuideVisible(true);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      // Fallback copy
      const el = document.createElement('textarea');
      el.value = shareUrl;
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-[#0F766E] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 shadow-sm">
              <BrandLogo size="sm" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-white leading-tight truncate">
                Pasang Aplikasi SI-MANGGA
              </h3>
              <p className="text-xs text-teal-100 truncate">
                Layanan Publik Kelurahan Mangga • Kota Medan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela pasang aplikasi"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-teal-100 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {isInstalled ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#16A34A] shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-slate-900">
                  Aplikasi Sudah Terpasang di Perangkat Ini
                </h4>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Anda sedang menjalankan SI-MANGGA dalam mode aplikasi mandiri langsung dari layar utama ponsel.
                </p>
              </div>
            </div>
          ) : (
            <div className="bg-teal-50/70 border border-teal-200 rounded-2xl p-4">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 p-1.5 flex items-center justify-center shrink-0 shadow-sm">
                  <BrandLogo size="sm" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Akses Cepat dari Layar Utama HP
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Pasang SI-MANGGA untuk mengurus permohonan surat, menyampaikan pengaduan, atau memantau tiket layanan langsung tanpa membuka browser.
                  </p>
                </div>
              </div>

              <button
                id="btn-trigger-pwa-install"
                type="button"
                onClick={handleInstallClick}
                className="mt-3.5 w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{installSuccess ? 'Aplikasi Sedang Dipasang...' : 'Pasang Aplikasi Sekarang'}</span>
              </button>

              {installGuideVisible && (
                <div className="mt-3 bg-white border border-amber-200 rounded-xl p-3 text-xs text-slate-700 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-amber-800 flex items-center gap-1.5">
                      <Info className="w-4 h-4 text-[#D97706] shrink-0" />
                      <span>Gunakan Menu Browser Anda</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setInstallGuideVisible(false)}
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Tutup petunjuk"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Jika dialog otomatis tidak muncul, ikuti panduan pemasangan <strong>Android Chrome</strong> atau <strong>iOS Safari</strong> di bawah ini.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Platform Tabbed Instructions: Android Chrome & iOS Safari */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="grid grid-cols-2 bg-slate-100 p-1 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setPlatformTab('android')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  platformTab === 'android'
                    ? 'bg-white text-[#0F766E] shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TabletSmartphone className="w-3.5 h-3.5" />
                <span>Android (Chrome)</span>
              </button>
              <button
                type="button"
                onClick={() => setPlatformTab('ios')}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  platformTab === 'ios'
                    ? 'bg-white text-[#0F766E] shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>iPhone / iPad (Safari)</span>
              </button>
            </div>

            <div className="p-4 bg-slate-50/60">
              {platformTab === 'android' ? (
                <ol className="space-y-2 text-xs text-slate-700 list-decimal pl-4 leading-relaxed">
                  <li>
                    Buka situs resmi SI-MANGGA menggunakan browser <strong>Google Chrome</strong> di HP Android.
                  </li>
                  <li>
                    Ketuk ikon <strong>menu titik tiga (⋮)</strong> di pojok kanan atas layar.
                  </li>
                  <li>
                    Pilih <strong>&quot;Instal Aplikasi&quot;</strong> atau <strong>&quot;Tambahkan ke Layar Utama&quot;</strong>.
                  </li>
                  <li>
                    Ketuk <strong>Instal</strong> untuk menambahkan ikon SI-MANGGA ke layar utama HP.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 text-xs text-slate-700 list-decimal pl-4 leading-relaxed">
                  <li>
                    Buka situs resmi SI-MANGGA menggunakan browser <strong>Safari</strong> di iPhone atau iPad.
                  </li>
                  <li>
                    Ketuk <strong>Tombol Bagikan (Share)</strong> di bilah bawah layar (ikon kotak dengan panah ke atas).
                  </li>
                  <li>
                    Gulir ke bawah lalu pilih menu <strong>&quot;Tambah ke Layar Utama&quot; (Add to Home Screen)</strong>.
                  </li>
                  <li>
                    Ketuk <strong>Tambah</strong> di pojok kanan atas untuk menyelesaikan pemasangan.
                  </li>
                </ol>
              )}
            </div>
          </div>

          {/* Local Client-Side QR Code & Share Link */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
              <div className="w-28 h-28 bg-white p-2.5 rounded-xl border border-slate-200 shrink-0 shadow-xs flex items-center justify-center">
                <QRCode
                  value={shareUrl}
                  size={92}
                  level="M"
                  fgColor="#0F172A"
                  bgColor="#FFFFFF"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-bold text-slate-900 flex items-center justify-center sm:justify-start gap-1.5">
                  <QrCode className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <span>Pindai QR Code dari Kamera HP</span>
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Arahkan kamera HP atau pemindai QR ke kode ini untuk membuka portal layanan warga SI-MANGGA secara instan.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-xl">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Tautan aplikasi SI-MANGGA"
                className="flex-1 min-w-0 bg-transparent text-xs text-slate-700 focus:outline-none px-1.5 truncate"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                {isCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Tautan</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex justify-end">
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:text-[#115E59]"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Buka di Tab Baru</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
