import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Shield,
  ShieldCheck,
  Trophy,
  FileSpreadsheet,
  FileText,
  Users,
  History,
  Wrench,
  ChevronDown,
  Wallet,
  Baby,
  BookOpen,
  Mail,
  Award,
  Calendar,
  UserCheck,
  ShieldAlert,
  Briefcase,
  Building2,
  Flower2,
  ClipboardList,
  Lock,
  Landmark,
  Store,
  KeyRound,
  ExternalLink,
  LogOut,
  UserCircle,
} from 'lucide-react';
import { AppTabType } from './MobileBottomNav';
import { UserAccount, isPkkRole } from '../types';
import { BrandLogo } from './BrandLogo';
import { toRomanLingkungan } from '../lib/civicFormatters';
import {
  getMusrenbangLockStatus,
  subscribeMusrenbangLockStatus,
} from '../lib/musrenbangService';

interface TopNavigationBarProps {
  activeTab: AppTabType;
  onNavigate: (tab: AppTabType) => void;
  isAdmin?: boolean;
  activeAccount?: UserAccount;
  unreadCounts?: Record<string, number>;
  onOpenUbahPassword?: () => void;
  onViewPortal?: () => void;
  onLogout?: () => void;
}

interface RoleBadgeInfo {
  label: string;
  bg: string;
  text: string;
}

export const TopNavigationBar: React.FC<TopNavigationBarProps> = ({
  activeTab,
  onNavigate,
  activeAccount,
  unreadCounts,
  onOpenUbahPassword,
  onViewPortal,
  onLogout,
}) => {
  const role = activeAccount?.role;
  const isPkk = activeAccount ? isPkkRole(role) : false;
  const isSuperAdmin = role === 'super_admin';
  const isSekretaris = role === 'sekretaris';
  const isKasi = role?.startsWith('kasi_');
  const isKepling = role === 'kepling';
  const isBapenda = role === 'petugas_bapenda';

  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const [isMusrenbangLocked, setIsMusrenbangLocked] = useState<boolean>(
    () => getMusrenbangLockStatus().isLocked
  );

  useEffect(() => {
    const unsub = subscribeMusrenbangLockStatus((status) => {
      setIsMusrenbangLocked(status.isLocked);
    });
    return () => unsub();
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Role Badge Helper
  const getRoleBadge = (): RoleBadgeInfo => {
    if (isSuperAdmin) return { label: 'Lurah Mangga', bg: 'bg-teal-50 border-teal-200', text: 'text-[#0F766E]' };
    if (isSekretaris) return { label: 'Sekretaris Kelurahan', bg: 'bg-blue-50 border-blue-200', text: 'text-blue-800' };
    if (role === 'kasi_pemerintahan') return { label: 'Kasi Pemerintahan', bg: 'bg-indigo-50 border-indigo-200', text: 'text-indigo-800' };
    if (role === 'kasi_pembangunan') return { label: 'Kasi Pembangunan', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800' };
    if (role === 'kasi_trantibum') return { label: 'Kasi Trantibum', bg: 'bg-rose-50 border-rose-200', text: 'text-rose-800' };
    if (isKepling) return { label: `Lingkungan ${activeAccount?.nomorLingkungan ? toRomanLingkungan(activeAccount.nomorLingkungan) : ''}`, bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-800' };
    if (isBapenda) return { label: 'Petugas Bapenda', bg: 'bg-purple-50 border-purple-200', text: 'text-purple-800' };
    if (isPkk) return { label: 'TP PKK Kelurahan', bg: 'bg-rose-50 border-rose-200', text: 'text-rose-800' };
    return { label: 'Aparatur Kelurahan', bg: 'bg-slate-100 border-slate-200', text: 'text-slate-700' };
  };

  const badgeInfo = getRoleBadge();

  return (
    <nav
      aria-label="Navigasi Internal Petugas"
      className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-2 md:pt-0 md:pb-0 print:hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 flex items-center justify-between gap-3">
        {/* Left: Brand Identity & Role Badge */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-teal-50/70 border border-teal-200/70 p-0.5 overflow-hidden flex items-center justify-center shrink-0">
            <BrandLogo size="sm" className="!w-full !h-full" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-base font-extrabold tracking-tight text-[#0F172A] hidden sm:inline">
              SI-MANGGA
            </span>
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${badgeInfo.bg} ${badgeInfo.text}`}>
              {badgeInfo.label}
            </span>
          </div>
        </div>

        {/* Center: Role-Based Clean Navigation (Max 5 items with Dropdowns) */}
        <div ref={dropdownRef} className="hidden lg:flex items-center gap-1.5 relative">
          {/* 1. Ringkasan / Hub */}
          <button
            type="button"
            onClick={() => {
              setActiveDropdown(null);
              onNavigate('hub');
            }}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === 'hub'
                ? 'bg-teal-50 text-[#0F766E]'
                : 'text-slate-600 hover:text-[#0F766E] hover:bg-slate-100/80'
            }`}
          >
            <Compass className="w-4 h-4 shrink-0" />
            <span>Ringkasan</span>
          </button>

          {/* SUPER ADMIN / LURAH & SEKRETARIS */}
          {(isSuperAdmin || isSekretaris) && (
            <>
              {/* Dropdown 2: Layanan Warga */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setActiveDropdown(activeDropdown === 'layanan' ? null : 'layanan')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    ['layanan_warga', 'musrenbang_2027', 'umkm_admin'].includes(activeTab)
                      ? 'bg-teal-50 text-[#0F766E]'
                      : 'text-slate-600 hover:text-[#0F766E] hover:bg-slate-100/80'
                  }`}
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>Layanan Warga</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                </button>

                {activeDropdown === 'layanan' && (
                  <div className="absolute left-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 p-1.5 z-50 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('layanan_warga');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <ClipboardList className="w-4 h-4 text-[#0F766E]" />
                      <span>Surat &amp; Pengaduan Warga</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('musrenbang_2027');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <Landmark className="w-4 h-4 text-[#D97706]" />
                      <span>Musrenbang 2027</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('umkm_admin');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <Store className="w-4 h-4 text-emerald-600" />
                      <span>Kelola Portal UMKM</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Dropdown 3: Wilayah & PBB */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setActiveDropdown(activeDropdown === 'wilayah' ? null : 'wilayah')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    ['monitoring', 'rekap_poskamling', 'kunjungan', 'rekap_pbb', 'realisasi_pembangunan'].includes(activeTab)
                      ? 'bg-teal-50 text-[#0F766E]'
                      : 'text-slate-600 hover:text-[#0F766E] hover:bg-slate-100/80'
                  }`}
                >
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>Wilayah &amp; PBB</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                </button>

                {activeDropdown === 'wilayah' && (
                  <div className="absolute left-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 p-1.5 z-50 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('monitoring');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                      <span>Monitoring Laporan Kepling</span>
                    </button>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDropdown(null);
                          onNavigate('rekap_poskamling');
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                      >
                        <Shield className="w-4 h-4 text-emerald-600" />
                        <span>Rekap Poskamling</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('kunjungan');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-[#0F766E]" />
                      <span>Kunjungan Warga</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('rekap_pbb');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      <span>Realisasi PBB SPPT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('realisasi_pembangunan');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <Wrench className="w-4 h-4 text-amber-600" />
                      <span>Realisasi Pembangunan</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Item 4: TP PKK */}
              <button
                type="button"
                onClick={() => {
                  setActiveDropdown(null);
                  onNavigate('kegiatan_pkk');
                }}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  ['kegiatan_pkk', 'keuangan_pkk', 'dasa_wisma', 'posyandu_pkk', 'buku_pkk'].includes(activeTab)
                    ? 'bg-teal-50 text-[#0F766E]'
                    : 'text-slate-600 hover:text-[#0F766E] hover:bg-slate-100/80'
                }`}
              >
                <Flower2 className="w-4 h-4 shrink-0 text-rose-600" />
                <span>TP PKK</span>
              </button>

              {/* Dropdown 5: Kantor */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setActiveDropdown(activeDropdown === 'kantor' ? null : 'kantor')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    ['surat_kedinasan', 'agenda', 'jadwal_posko', 'absensi_kepling', 'capaian_admin', 'kegiatan_lurah'].includes(activeTab)
                      ? 'bg-teal-50 text-[#0F766E]'
                      : 'text-slate-600 hover:text-[#0F766E] hover:bg-slate-100/80'
                  }`}
                >
                  <Briefcase className="w-4 h-4 shrink-0" />
                  <span>Kantor</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                </button>

                {activeDropdown === 'kantor' && (
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 p-1.5 z-50 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('surat_kedinasan');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <Mail className="w-4 h-4 text-[#0F766E]" />
                      <span>Surat Kedinasan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('agenda');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <Calendar className="w-4 h-4 text-[#0F766E]" />
                      <span>Agenda &amp; Posko Malam</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('absensi_kepling');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-[#0F766E]" />
                      <span>Absensi Apel Kepling</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDropdown(null);
                        onNavigate('capaian_admin');
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <Trophy className="w-4 h-4 text-amber-600" />
                      <span>Capaian Target Kinerja</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* KASI ROLES */}
          {isKasi && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('layanan_warga')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'layanan_warga' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Layanan Warga</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dashboard_kasi')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'dashboard_kasi' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <Award className="w-4 h-4" />
                <span>Dashboard Seksional</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('musrenbang_2027')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'musrenbang_2027' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <Landmark className="w-4 h-4 text-[#D97706]" />
                <span>Musrenbang 2027</span>
              </button>
            </>
          )}

          {/* KEPLING ROLE */}
          {isKepling && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('form')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'form' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Laporan Harian</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('lapor_poskamling')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'lapor_poskamling' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <Shield className="w-4 h-4" />
                <span>Poskamling</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('layanan_warga')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'layanan_warga' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>Surat &amp; Aduan</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rekap_pbb')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'rekap_pbb' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Realisasi PBB</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('musrenbang_2027')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'musrenbang_2027' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <Landmark className="w-4 h-4 text-[#D97706]" />
                <span>Musrenbang 2027</span>
              </button>
            </>
          )}

          {/* BAPENDA ROLE */}
          {isBapenda && (
            <button
              type="button"
              onClick={() => onNavigate('rekap_pbb')}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                activeTab === 'rekap_pbb' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Realisasi PBB</span>
            </button>
          )}

          {/* TP PKK ROLE */}
          {isPkk && !isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('dasa_wisma')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'dasa_wisma' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Dasawisma</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('posyandu_pkk')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'posyandu_pkk' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <Baby className="w-4 h-4" />
                <span>Posyandu</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kegiatan_pkk')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'kegiatan_pkk' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Kegiatan</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('keuangan_pkk')}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex items-center gap-2 ${
                  activeTab === 'keuangan_pkk' ? 'bg-teal-50 text-[#0F766E]' : 'text-slate-600 hover:text-[#0F766E]'
                }`}
              >
                <Wallet className="w-4 h-4" />
                <span>Keuangan</span>
              </button>
            </>
          )}
        </div>

        {/* Right: Compact Profile Dropdown */}
        <div ref={profileRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
            className="min-h-[42px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer shadow-xs"
            aria-label="Menu Profil Petugas"
          >
            <div className="w-8 h-8 rounded-lg bg-teal-100 text-[#0F766E] font-bold text-xs flex items-center justify-center shrink-0">
              {(activeAccount?.nama || 'A').charAt(0).toUpperCase()}
            </div>
            <div className="text-left hidden sm:block max-w-[140px]">
              <p className="text-xs font-bold text-slate-900 truncate">
                {activeAccount?.nama || 'Petugas'}
              </p>
              <p className="text-[10px] text-slate-500 truncate">
                {badgeInfo.label}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {profileDropdownOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-50 space-y-1">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-0.5">
                <p className="text-xs font-bold text-slate-900 truncate">
                  {activeAccount?.nama || 'Petugas Kelurahan'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {activeAccount?.id}
                </p>
                <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeInfo.bg} ${badgeInfo.text}`}>
                  {badgeInfo.label}
                </span>
              </div>

              {onOpenUbahPassword && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    onOpenUbahPassword();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4 text-slate-500" />
                  <span>Ubah Kata Sandi</span>
                </button>
              )}

              {onViewPortal && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    onViewPortal();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 text-[#0F766E]" />
                  <span>Lihat Portal Warga</span>
                </button>
              )}

              <div className="border-t border-slate-100 my-1" />

              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    onLogout();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-rose-500" />
                  <span>Keluar Akun</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
};
