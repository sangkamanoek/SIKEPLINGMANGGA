import React, { useState } from 'react';
import {
  Home,
  FileText,
  MessageSquareWarning,
  Search,
  Landmark,
  Smartphone,
  LogIn,
  Menu,
  X,
  ShieldCheck,
  MapPin,
  Clock,
  LayoutDashboard,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { FloatingSocialButtons } from './FloatingSocialButtons';

export type PublicRoutePath =
  | '/'
  | '/layanan'
  | '/pengaduan'
  | '/musrenbang'
  | '/umkm'
  | '/daftar-umkm'
  | '/lacak'
  | '/login';

interface PublicLayoutProps {
  currentPath: PublicRoutePath;
  onNavigate: (path: PublicRoutePath) => void;
  onOpenInstallModal: () => void;
  onOpenPrivacyModal: () => void;
  isLoggedIn?: boolean;
  onReturnToDashboard?: () => void;
  children: React.ReactNode;
}

const DESKTOP_NAV_ITEMS: { path: PublicRoutePath; label: string }[] = [
  { path: '/', label: 'Beranda' },
  { path: '/layanan', label: 'Surat Keterangan' },
  { path: '/pengaduan', label: 'Pengaduan' },
  { path: '/musrenbang', label: 'Musrenbang 2027' },
  { path: '/umkm', label: 'UMKM' },
  { path: '/lacak', label: 'Cek Status' },
];

const MOBILE_BOTTOM_ITEMS: {
  path: PublicRoutePath;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { path: '/', label: 'Beranda', icon: Home },
  { path: '/layanan', label: 'Surat', icon: FileText },
  { path: '/pengaduan', label: 'Aduan', icon: MessageSquareWarning },
  { path: '/lacak', label: 'Cek Status', icon: Search },
];

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  currentPath,
  onNavigate,
  onOpenInstallModal,
  onOpenPrivacyModal,
  isLoggedIn = false,
  onReturnToDashboard,
  children,
}) => {
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const handleNavClick = (path: PublicRoutePath) => {
    setIsMobileDrawerOpen(false);
    onNavigate(path);
  };

  const isHome = currentPath === '/';

  return (
    <div
      className={`${
        isHome ? '' : 'min-h-screen'
      } bg-[#F8FAFC] text-[#0F172A] flex flex-col font-sans overflow-x-clip`}
    >
      {/* Sticky 3-Zone Header */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-2 md:pt-0 md:pb-0 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 flex items-center justify-between gap-3">
          {/* Left: Brand Identity */}
          <button
            type="button"
            onClick={() => handleNavClick('/')}
            className="flex items-center gap-2.5 text-left cursor-pointer shrink-0 group min-h-[44px]"
          >
            <div className="w-10 h-10 rounded-xl bg-teal-50/70 border border-teal-200/70 p-0.5 overflow-hidden flex items-center justify-center shrink-0">
              <BrandLogo size="sm" className="!w-full !h-full" />
            </div>
            <div className="leading-tight">
              <span className="font-display block text-base font-extrabold tracking-tight text-[#0F172A] group-hover:text-[#0F766E] transition-colors whitespace-nowrap">
                SI-MANGGA
              </span>
              <span className="block text-[11px] font-medium text-[#64748B] whitespace-nowrap">
                Kelurahan Mangga
              </span>
            </div>
          </button>

          {/* Center: Desktop Nav Links */}
          <nav
            aria-label="Navigasi Utama Publik"
            className="hidden lg:flex items-center gap-1"
          >
            {DESKTOP_NAV_ITEMS.map((item) => {
              const isDisabled = item.path === '/layanan';
              const isActive = !isDisabled && currentPath === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  disabled={isDisabled}
                  aria-disabled={isDisabled ? 'true' : undefined}
                  onClick={(e) => {
                    if (isDisabled) {
                      e.preventDefault();
                      return;
                    }
                    handleNavClick(item.path);
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isDisabled
                      ? 'opacity-45 text-slate-400 cursor-not-allowed pointer-events-none select-none'
                      : isActive
                      ? 'bg-teal-50 text-[#0F766E] cursor-pointer'
                      : 'text-slate-600 hover:text-[#0F766E] hover:bg-slate-100/80 cursor-pointer'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Action Buttons & Mobile Hamburger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenInstallModal}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-[#0F766E] border border-[#E2E8F0] font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Pasang Aplikasi</span>
            </button>

            {isLoggedIn && onReturnToDashboard ? (
              <button
                type="button"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  onReturnToDashboard();
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white font-semibold text-[11px] sm:text-xs shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                <span>Kembali ke Dashboard</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavClick('/login')}
                className="hidden md:inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs sm:text-sm shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Masuk Petugas</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen((prev) => !prev)}
              aria-label={isMobileDrawerOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={isMobileDrawerOpen}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-700 cursor-pointer shrink-0"
            >
              {isMobileDrawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Hamburger Drawer */}
        {isMobileDrawerOpen && (
          <div className="lg:hidden border-t border-[#E2E8F0] bg-white px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] space-y-2 shadow-md max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain ios-momentum-scroll">
            <div className="grid grid-cols-1 gap-1">
              {DESKTOP_NAV_ITEMS.map((item) => {
                const isDisabled = item.path === '/layanan';
                const isActive = !isDisabled && currentPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    disabled={isDisabled}
                    aria-disabled={isDisabled ? 'true' : undefined}
                    onClick={(e) => {
                      if (isDisabled) {
                        e.preventDefault();
                        return;
                      }
                      handleNavClick(item.path);
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between transition-colors ${
                      isDisabled
                        ? 'opacity-45 text-slate-400 cursor-not-allowed pointer-events-none select-none'
                        : isActive
                        ? 'bg-teal-50 text-[#0F766E] cursor-pointer'
                        : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.path === '/musrenbang' && (
                      <Landmark className="w-4 h-4 text-[#D97706] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  onOpenInstallModal();
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Smartphone className="w-4 h-4 text-[#0F766E]" />
                <span>Pasang Aplikasi</span>
              </button>

              {isLoggedIn && onReturnToDashboard ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    onReturnToDashboard();
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Kembali ke Dashboard</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleNavClick('/login')}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Masuk Petugas</span>
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className={isHome ? '' : 'flex-1 pb-24 md:pb-8'}>{children}</main>

      {/* Official Footer (Tampil HANYA di Beranda '/') */}
      {isHome && (
        <footer className="bg-white border-t border-[#E2E8F0] mt-0 print:hidden">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-[calc(5rem+env(safe-area-inset-bottom))] md:py-8">
            <div className="space-y-3.5 md:space-y-0 md:grid md:grid-cols-3 md:gap-6 items-start">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-teal-50/70 border border-teal-200/70 p-0.5 overflow-hidden flex items-center justify-center shrink-0">
                    <BrandLogo size="xs" className="!w-full !h-full" />
                  </div>
                  <div className="leading-snug">
                    <p className="font-display font-bold text-sm text-[#0F172A]">
                      SI-MANGGA
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Sistem Informasi &amp; Administrasi Kelurahan Mangga
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[#64748B] leading-snug">
                  <span className="whitespace-nowrap">Pemerintah Kota Medan</span> •{' '}
                  <span className="whitespace-nowrap">Kec. Medan Tuntungan</span> •{' '}
                  <span className="whitespace-nowrap">Kelurahan Mangga &copy; 2027</span>
                </p>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600 leading-snug">
                <p className="font-semibold text-[#0F172A]">Kantor Kelurahan Mangga</p>
                <p className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                  <span>
                    Jl. Tembakau Raya No.35A, Perumnas Simalingkar, Kec. Medan Tuntungan, Kota Medan 20141
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                  <span>Senin – Jumat, 08.00 – 16.30 WIB (Sabtu, Minggu &amp; libur nasional tutup)</span>
                </p>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-xs text-[#0F172A]">
                  Kanal Informasi Resmi Kelurahan Mangga
                </p>
                <div className="flex flex-wrap items-center gap-2 sm:inline-flex sm:gap-3">
                  <a
                    href="https://whatsapp.com/channel/0029Vb7FJuWLI8YZsnZLlh1q"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Saluran WA Kelurahan Mangga"
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/70 text-emerald-900 text-[11px] sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-[#25D366] shrink-0" viewBox="0 0 24 24">
                      <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                    </svg>
                    <span className="text-[11px] sm:text-sm whitespace-nowrap">WA Kelurahan</span>
                  </a>
                  <a
                    href="https://www.instagram.com/kelurahanmangga/"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Instagram @kelurahanmangga"
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full border border-pink-200 bg-pink-50/50 hover:bg-pink-100/70 text-pink-900 text-[11px] sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-pink-600 shrink-0" viewBox="0 0 24 24">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                    </svg>
                    <span className="text-[11px] sm:text-sm whitespace-nowrap">@kelurahanmangga</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onOpenPrivacyModal}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                <span>Kebijakan Privasi</span>
              </button>
              {isLoggedIn && onReturnToDashboard ? (
                <button
                  type="button"
                  onClick={onReturnToDashboard}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-[#059669] hover:bg-emerald-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                  <span>Kembali ke Dashboard</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleNavClick('/login')}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl text-[#0F766E] hover:bg-teal-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>Masuk Petugas</span>
                </button>
              )}
            </div>
          </div>
        </footer>
      )}

      {/* Floating Official Social Buttons (Disembunyikan di Beranda '/') */}
      {currentPath !== '/' && currentPath !== '/login' && <FloatingSocialButtons />}

      {/* Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Navigasi Bawah Seluler"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E2E8F0] px-2 pt-1 pb-[calc(env(safe-area-inset-bottom)+0.25rem)] print:hidden shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-4 gap-1">
          {MOBILE_BOTTOM_ITEMS.map((item) => {
            const Icon = item.icon;
            const isDisabled = item.path === '/layanan';
            const isActive = !isDisabled && currentPath === item.path;
            return (
              <button
                key={item.path}
                type="button"
                disabled={isDisabled}
                aria-disabled={isDisabled ? 'true' : undefined}
                onClick={(e) => {
                  if (isDisabled) {
                    e.preventDefault();
                    return;
                  }
                  handleNavClick(item.path);
                }}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-semibold transition-colors ${
                  isDisabled
                    ? 'opacity-45 text-slate-400 pointer-events-none cursor-not-allowed select-none'
                    : isActive
                    ? 'text-[#0F766E] bg-teal-50/70 cursor-pointer'
                    : 'text-[#64748B] hover:text-slate-900 cursor-pointer'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
