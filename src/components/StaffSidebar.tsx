import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Compass,
  FileText,
  ClipboardList,
  Landmark,
  Store,
  Shield,
  ShieldCheck,
  Users,
  FileSpreadsheet,
  Wrench,
  Flower2,
  Mail,
  Calendar,
  UserCheck,
  Trophy,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  KeyRound,
  Archive,
  Camera,
  CalendarCheck2,
  Baby,
  X,
} from 'lucide-react';
import { AppTabType } from './MobileBottomNav';
import { UserAccount, isPkkRole, isPosyanduIlpRole } from '../types';
import { BrandLogo } from './BrandLogo';
import { toRomanLingkungan } from '../lib/civicFormatters';
import { canAccountAccessTab } from '../lib/rolePermissions';

const hasVisibleSidebarItems = (node: React.ReactNode): boolean => {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return false;
  }
  if (Array.isArray(node)) {
    return node.some((child) => hasVisibleSidebarItems(child));
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    if (node.type === React.Fragment) {
      return hasVisibleSidebarItems(node.props.children);
    }
    return true;
  }
  return Boolean(node);
};

interface StaffSidebarProps {
  activeTab: AppTabType;
  onNavigate: (tab: AppTabType) => void;
  activeAccount: UserAccount;
  unreadCounts?: Record<string, number>;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
  onOpenUbahPassword: () => void;
}

type SidebarGroupKey = 'utama' | 'layanan' | 'wilayah' | 'administrasi';

interface SidebarScrollPaneProps {
  isCollapsed: boolean;
  children: React.ReactNode;
  depKey: string;
}

const SidebarScrollPane: React.FC<SidebarScrollPaneProps> = ({
  isCollapsed,
  children,
  depKey,
}) => {
  const navRef = useRef<HTMLDivElement | null>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const updateScrollIndicators = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    setCanScrollUp(scrollTop > 8);
    setCanScrollDown(scrollTop + clientHeight < scrollHeight - 8);
  }, []);

  useEffect(() => {
    updateScrollIndicators();
    const raf = window.requestAnimationFrame(updateScrollIndicators);
    const el = navRef.current;
    let resizeObserver: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateScrollIndicators);
      resizeObserver.observe(el);
    }
    window.addEventListener('resize', updateScrollIndicators);
    return () => {
      window.cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateScrollIndicators);
    };
  }, [updateScrollIndicators, depKey, isCollapsed]);

  const scrollByAmount = (delta: number) => {
    navRef.current?.scrollBy({ top: delta, behavior: 'smooth' });
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      {/* Top scroll gradient & quick button */}
      {canScrollUp && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-gradient-to-b from-white via-white/95 to-transparent flex items-start justify-center pt-1">
          <button
            type="button"
            onClick={() => scrollByAmount(-200)}
            aria-label="Gulir menu ke atas"
            className="pointer-events-auto w-6 h-6 rounded-full bg-white border border-slate-200/90 shadow-xs text-slate-500 hover:text-teal-700 hover:border-teal-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scrollable menu container */}
      <div
        ref={navRef}
        onScroll={updateScrollIndicators}
        className="flex-1 overflow-y-auto overscroll-contain ios-momentum-scroll px-2.5 pt-3 pb-6 space-y-3.5 sidebar-thin-scrollbar"
      >
        {children}
      </div>

      {/* Bottom scroll gradient & quick pill button */}
      {canScrollDown && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-12 bg-gradient-to-t from-white via-white/95 to-transparent flex items-end justify-center pb-1.5">
          <button
            type="button"
            onClick={() => scrollByAmount(200)}
            aria-label="Gulir menu ke bawah"
            className={`pointer-events-auto rounded-full bg-white/95 border border-slate-200/90 shadow-xs text-slate-600 hover:text-teal-700 hover:border-teal-300 flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              isCollapsed ? 'w-6 h-6' : 'px-2.5 py-0.5 text-[11px] font-semibold'
            }`}
          >
            <ChevronDown className="w-3.5 h-3.5" />
            {!isCollapsed && <span>Menu lain</span>}
          </button>
        </div>
      )}
    </div>
  );
};

export const StaffSidebar: React.FC<StaffSidebarProps> = ({
  activeTab,
  onNavigate,
  activeAccount,
  unreadCounts,
  isCollapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onLogout,
  onOpenUbahPassword,
}) => {
  const role = activeAccount.role;
  const isSuperAdmin = role === 'super_admin';
  const isSekretaris = role === 'sekretaris';
  const isKasi = role?.startsWith('kasi_');
  const isKepling = role === 'kepling';
  const isBapenda = role === 'petugas_bapenda';
  const isPkk = isPkkRole(role);
  const isPosyanduIlp = isPosyanduIlpRole(role);

  const [openGroups, setOpenGroups] = useState<Record<SidebarGroupKey, boolean>>({
    utama: true,
    layanan: true,
    wilayah: true,
    administrasi: true,
  });

  const toggleGroup = (key: SidebarGroupKey) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getBadge = (key: string) => {
    const count = unreadCounts?.[key] || 0;
    if (count <= 0) return null;
    return (
      <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold bg-rose-600 text-white inline-flex items-center justify-center tabular-nums shrink-0">
        {count > 99 ? '99+' : count}
      </span>
    );
  };

  const renderNavButton = (
    tab: AppTabType,
    label: string,
    icon: React.ComponentType<{ className?: string }>,
    badgeKey?: string
  ) => {
    if ((isKepling || isPosyanduIlp) && !canAccountAccessTab(role, tab)) {
      return null;
    }

    const Icon = icon;
    const isActive = activeTab === tab;
    const badgeCount = badgeKey ? unreadCounts?.[badgeKey] || 0 : 0;

    return (
      <button
        key={tab}
        type="button"
        onClick={() => {
          onNavigate(tab);
          onCloseMobile();
        }}
        className={`w-full min-h-[44px] md:min-h-0 py-2 px-3 rounded-xl text-[13.5px] flex items-center gap-2.5 transition-all cursor-pointer relative group ${
          isCollapsed ? 'justify-center px-0' : ''
        } ${
          isActive
            ? 'bg-emerald-50 text-[#059669] font-semibold'
            : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-slate-50/90'
        }`}
        title={isCollapsed ? label : undefined}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#059669]"
          />
        )}
        <Icon
          className={`w-4 h-4 shrink-0 transition-colors ${
            isActive ? 'text-[#059669]' : 'text-slate-400 group-hover:text-slate-700'
          }`}
        />
        {!isCollapsed && <span className="truncate flex-1 text-left leading-snug">{label}</span>}
        {!isCollapsed && badgeKey && getBadge(badgeKey)}
        {isCollapsed && badgeCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white"
          />
        )}
      </button>
    );
  };

  const renderGroup = (
    groupKey: SidebarGroupKey,
    title: string,
    items: React.ReactNode
  ) => {
    if ((isKepling || isPosyanduIlp) && !hasVisibleSidebarItems(items)) {
      return null;
    }
    const isOpen = isCollapsed || openGroups[groupKey];
    return (
      <div className="space-y-0.5">
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => toggleGroup(groupKey)}
            aria-expanded={openGroups[groupKey]}
            className="w-full px-3 py-1 flex items-center justify-between text-[10.5px] font-bold text-slate-400 hover:text-slate-600 uppercase tracking-wider transition-colors cursor-pointer rounded-lg"
          >
            <span>{title}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                openGroups[groupKey] ? 'rotate-0' : '-rotate-90'
              }`}
            />
          </button>
        )}
        {isOpen && <div className="space-y-0.5">{items}</div>}
      </div>
    );
  };

  const roleSubtitle = isSuperAdmin
    ? 'Super Admin'
    : isPosyanduIlp
    ? activeAccount.namaPosyandu || activeAccount.lingkungan || 'Posyandu ILP 6 SPM'
    : isKepling
    ? `Kepling Lingk. ${toRomanLingkungan(activeAccount.nomorLingkungan || 1)}`
    : (role || '').replace(/_/g, ' ');

  const openGroupDepKey = `${openGroups.utama}-${openGroups.layanan}-${openGroups.wilayah}-${openGroups.administrasi}-${role}`;

  const renderSidebarBody = (collapsedMode: boolean) => (
    <div className="h-full flex flex-col overflow-hidden bg-white select-none">
      {/* Sidebar Header (shrink-0) */}
      <div className="min-h-14 px-3.5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-3 md:pt-0 md:pb-0 md:h-14 flex items-center justify-between gap-2 border-b border-slate-200/80 shrink-0">
        {!collapsedMode ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/80 p-0.5 overflow-hidden flex items-center justify-center shrink-0">
              <BrandLogo size="xs" className="!w-full !h-full" />
            </div>
            <div className="min-w-0">
              <span className="font-display text-sm font-extrabold text-slate-900 tracking-tight truncate block leading-tight">
                SI-MANGGA
              </span>
              <span className="text-[10px] font-medium text-slate-500 truncate block leading-tight">
                Dashboard Petugas
              </span>
            </div>
          </div>
        ) : (
          <div className="mx-auto w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/80 p-0.5 overflow-hidden flex items-center justify-center">
            <BrandLogo size="xs" className="!w-full !h-full" />
          </div>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup menu navigasi"
          className="md:hidden min-w-[44px] min-h-[44px] -mr-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsedMode ? 'Bentangkan sidebar' : 'Ciutkan sidebar'}
          className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
        >
          {collapsedMode ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Scrollable Navigation Sections */}
      <SidebarScrollPane isCollapsed={collapsedMode} depKey={openGroupDepKey}>
        {isPosyanduIlp ? (
          renderGroup(
            'wilayah',
            'Posyandu ILP 6 SPM',
            renderNavButton('posyandu_pkk', 'Laporan & Arsip Posyandu', Baby)
          )
        ) : (
          <>
            {/* Section A: UTAMA */}
            {renderGroup(
              'utama',
              'Utama',
              renderNavButton('hub', 'Ringkasan Dashboard', Compass)
            )}

            {/* Section B: LAYANAN WARGA */}
            {!isBapenda &&
              renderGroup(
                'layanan',
                'Layanan Warga',
                <>
                  {renderNavButton('layanan_warga', 'Surat & Pengaduan', ClipboardList, 'layanan_warga')}
                  {renderNavButton('musrenbang_2027', 'Musrenbang 2027', Landmark, 'musrenbang_2027')}
                  {renderNavButton('umkm_admin', 'Kelola Portal UMKM', Store, 'umkm_admin')}
                  {isSuperAdmin && renderNavButton('galeri_kegiatan', 'Galeri Kegiatan', Camera)}
                </>
              )}

            {/* Section C: WILAYAH & PROGRAM */}
            {renderGroup(
              'wilayah',
              'Wilayah & Program',
              <>
                {isKepling && renderNavButton('form', 'Laporan Harian', FileText)}
                {isKepling && renderNavButton('lapor_poskamling', 'Lapor Poskamling', Shield)}
                {isKepling && renderNavButton('izin_kepling', 'Izin / Cuti', CalendarCheck2)}
                {(isSuperAdmin || isSekretaris || isKasi) &&
                  renderNavButton('monitoring', 'Laporan Kepling', ShieldCheck, 'monitoring')}
                {isSuperAdmin && renderNavButton('rekap_poskamling', 'Rekap Poskamling', Shield)}
                {isSuperAdmin && renderNavButton('kelola_izin_kepling', 'Izin Kepling', CalendarCheck2)}
                {renderNavButton('kunjungan', 'Kunjungan Warga', Users)}
                {renderNavButton('rekap_pbb', 'Realisasi PBB SPPT', FileSpreadsheet)}
                {renderNavButton('realisasi_pembangunan', 'Realisasi Pembangunan', Wrench)}
                {(isSuperAdmin || isSekretaris || isPkk) &&
                  renderNavButton('posyandu_pkk', 'Rekap Posyandu', Baby)}
                {(isSuperAdmin || isSekretaris || isPkk) &&
                  renderNavButton('kegiatan_pkk', 'TP PKK Kelurahan', Flower2)}
              </>
            )}

            {/* Section D: ADMINISTRASI */}
            {renderGroup(
              'administrasi',
              'Administrasi',
              <>
                {renderNavButton('surat_kedinasan', 'Surat Kedinasan', Mail)}
                {renderNavButton('agenda', 'Agenda & Posko', Calendar)}
                {renderNavButton('absensi_kepling', 'Absensi Kepling', UserCheck)}
                {isKepling
                  ? renderNavButton('capaian', 'Capaian Kinerja', Trophy)
                  : renderNavButton('capaian_admin', 'Capaian Kinerja', Trophy)}
                {renderNavButton('riwayat', 'Arsip Riwayat', Archive)}
              </>
            )}
          </>
        )}
      </SidebarScrollPane>

      {/* Compact Bottom Profile Card (shrink-0) */}
      <div className="px-2.5 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] md:pb-2.5 border-t border-slate-200/80 bg-slate-50/80 shrink-0">
        {!collapsedMode ? (
          <div className="space-y-2">
            <div className="px-2.5 py-2 rounded-xl bg-white border border-slate-200/80 flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-800 border border-teal-200/70 flex items-center justify-center text-[11px] font-bold shrink-0">
                {(activeAccount.nama || 'P').trim().charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 truncate leading-tight">
                  {activeAccount.nama}
                </p>
                <p className="text-[10.5px] text-slate-500 truncate capitalize leading-tight mt-0.5">
                  {roleSubtitle}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onOpenUbahPassword}
                className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Ubah Kata Sandi"
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">Sandi</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="h-8 px-2.5 rounded-lg bg-rose-50 border border-rose-200/90 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Keluar Akun"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Keluar</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenUbahPassword}
              aria-label="Ubah Kata Sandi"
              className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              title="Ubah Sandi"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Keluar Akun"
              className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 flex items-center justify-center cursor-pointer"
              title="Keluar"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col h-[100dvh] overflow-hidden bg-white border-r border-slate-200/80 fixed inset-y-0 left-0 z-30 transition-all duration-300 ${
          isCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarBody(isCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
          />
          <aside className="relative w-72 max-w-[85vw] h-[100dvh] flex flex-col overflow-hidden bg-white border-r border-slate-200/80 shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            {renderSidebarBody(false)}
          </aside>
        </div>
      )}
    </>
  );
};
