import React from 'react';
import {
  Home,
  Plus,
  FileText,
  Users,
  Compass,
  Award,
  ShieldCheck,
  Trophy,
  FileSpreadsheet,
  Wrench,
  ShieldAlert,
  Landmark,
  HeartHandshake,
  UserCheck,
  Wallet,
  Flower2,
  Store,
} from 'lucide-react';
import { UserAccount, isPkkRole } from '../types';
import { canAccountAccessTab } from '../lib/rolePermissions';

export type AppTabType =
  | 'hub'
  | 'form'
  | 'capaian'
  | 'monitoring'
  | 'capaian_admin'
  | 'riwayat'
  | 'kunjungan'
  | 'dashboard_kasi'
  | 'kegiatan_khusus'
  | 'rekap_pbb'
  | 'realisasi_pembangunan'
  | 'keuangan_pkk'
  | 'kegiatan_pkk'
  | 'posyandu_pkk'
  | 'dasa_wisma'
  | 'surat_kedinasan'
  | 'buku_pkk'
  | 'agenda'
  | 'jadwal_posko'
  | 'kegiatan_lurah'
  | 'absensi_kepling'
  | 'layanan_warga'
  | 'musrenbang_2027'
  | 'umkm_admin'
  | 'galeri_kegiatan'
  | 'lapor_poskamling'
  | 'rekap_poskamling'
  | 'izin_kepling'
  | 'kelola_izin_kepling';


interface MobileBottomNavProps {
  activeTab: AppTabType;
  onSelectTab: (tab: AppTabType) => void;
  activeAccount: UserAccount;
  hasLaporToday?: boolean;
  unreadCounts?: Record<string, number>;
  onOpenPublicUmkm?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  activeAccount,
  hasLaporToday,
  unreadCounts,
  onOpenPublicUmkm,
}) => {
  const isKepling = activeAccount.role === 'kepling';
  const isAdmin = activeAccount.role === 'super_admin';
  const isSeklur = activeAccount.role === 'sekretaris';
  const isKasiPem = activeAccount.role === 'kasi_pemerintahan';
  const isKasiBang = activeAccount.role === 'kasi_pembangunan';
  const isKasiTrantib = activeAccount.role === 'kasi_trantibum';
  const isBapenda = activeAccount.role === 'petugas_bapenda';
  const isPkk = isPkkRole(activeAccount.role);
  const canKeplingSee = (tab: AppTabType) => !isKepling || canAccountAccessTab(activeAccount.role, tab);

  const renderBadge = (key: string) => {
    const count = unreadCounts?.[key] || 0;
    if (count <= 0) return null;
    return (
      <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-4 px-1 rounded-full text-[9px] font-black bg-rose-600 text-white flex items-center justify-center shadow-xs animate-pulse">
        {count > 99 ? '99+' : count}
      </span>
    );
  };

  if (isBapenda || activeAccount.role === 'posyandu_ilp') {
    return null;
  }

  // Khusus Akun Tim Penggerak PKK (Pemisahan Hak Akses Mandiri)
    if (isPkk) {
      return (
        <aside
          aria-label="Menu Navigasi Cepat PKK"
          className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-40 bg-pkk-teal border-t border-pkk-dark shadow-[0_-4px_16px_rgba(0,0,0,0.1)] px-2 pt-1.5 pb-safe"
        >
          <nav className="flex items-center justify-around max-w-lg mx-auto">
            {/* Tab 1: Beranda / Hub PKK */}
            <button
              type="button"
              onClick={() => onSelectTab('hub')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'hub' ? 'text-white font-black' : 'text-white/60 hover:text-white'
              }`}
            >
              <Home className={`w-5 h-5 ${activeTab === 'hub' ? 'stroke-[3]' : 'stroke-[1.8]'}`} />
              <span className="text-[10px] mt-0.5 tracking-tight font-bold">Beranda</span>
            </button>
  
            {/* Tab 2: Kegiatan PKK */}
            <button
              type="button"
              onClick={() => onSelectTab('kegiatan_pkk')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'kegiatan_pkk' ? 'text-white font-black' : 'text-white/60 hover:text-white'
              }`}
            >
              <div className="relative">
                <FileText className={`w-5 h-5 ${activeTab === 'kegiatan_pkk' ? 'stroke-[3]' : 'stroke-[1.8]'}`} />
                {renderBadge('kegiatan_pkk')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight font-bold">Kegiatan</span>
            </button>
  
            {/* Tab 3: Dasa Wisma */}
            <button
              type="button"
              onClick={() => onSelectTab('dasa_wisma')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'dasa_wisma' ? 'text-white font-black' : 'text-white/60 hover:text-white'
              }`}
            >
              <div className="relative">
                <Users className={`w-5 h-5 ${activeTab === 'dasa_wisma' ? 'stroke-[3]' : 'stroke-[1.8]'}`} />
                {renderBadge('dasa_wisma')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight font-bold">DasaWisma</span>
            </button>

            {/* Center Action Button: Keuangan PKK (BKU) */}
            <div className="flex-1 flex justify-center -mt-6">
              <button
                type="button"
                onClick={() => onSelectTab('keuangan_pkk')}
                className={`w-14 h-14 rounded-full flex flex-col items-center justify-center shadow-xl transition-transform active:scale-95 cursor-pointer border-4 border-pkk-teal relative ${
                  activeTab === 'keuangan_pkk'
                    ? 'bg-white text-pkk-teal ring-4 ring-white/20'
                    : 'bg-amber-400 text-slate-900 hover:brightness-105'
                }`}
                title="Buku Kas Umum PKK"
              >
                <Wallet className="w-6 h-6 stroke-[3]" />
                {renderBadge('keuangan_pkk')}
                <span className="sr-only">Kas PKK</span>
              </button>
            </div>

            {/* Tab 4: Posyandu PKK */}
            <button
              type="button"
              onClick={() => onSelectTab('posyandu_pkk')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'posyandu_pkk' ? 'text-white font-black' : 'text-white/60 hover:text-white'
              }`}
            >
              <div className="relative">
                <Flower2 className={`w-5 h-5 ${activeTab === 'posyandu_pkk' ? 'stroke-[3]' : 'stroke-[1.8]'}`} />
                {renderBadge('posyandu_pkk')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight font-bold">Posyandu</span>
            </button>
  

          </nav>
        </aside>
      );
    }

  return (
    <aside
      aria-label="Menu Navigasi Cepat Ponsel"
      className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] px-2 pt-1.5 pb-safe"
    >
      <nav className="flex items-center justify-around max-w-lg mx-auto">
        {/* Tab 1: Beranda / Hub */}
        {canKeplingSee('hub') && (
          <button
            id="btn-mobile-nav-hub"
            type="button"
            onClick={() => onSelectTab('hub')}
            className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
              activeTab === 'hub'
                ? 'text-[#059669] font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <Home className={`w-5 h-5 ${activeTab === 'hub' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              {isKepling && !hasLaporToday && (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-500 animate-ping" />
              )}
            </div>
            <span className="text-[10px] mt-0.5 tracking-tight">Beranda</span>
          </button>
        )}

        {/* 1. SEKSI TATA PEMERINTAHAN NAV BUTTONS */}
        {isKasiPem && (
          <>
            <button
              id="btn-mobile-nav-dashboard-pem"
              type="button"
              onClick={() => onSelectTab('dashboard_kasi')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'dashboard_kasi' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Award className={`w-5 h-5 ${activeTab === 'dashboard_kasi' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span className="text-[10px] mt-0.5 tracking-tight">Sektoral</span>
            </button>

            {/* Center Action Button: PBB-P2 */}
            <div className="flex-1 flex justify-center -mt-4">
              <button
                id="btn-mobile-nav-pbb-center"
                type="button"
                onClick={() => onSelectTab('rekap_pbb')}
                className={`w-12 h-12 rounded-full flex flex-col items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer border-2 border-white relative ${
                  activeTab === 'rekap_pbb'
                    ? 'bg-[#047857] text-white ring-2 ring-[#059669] ring-offset-2'
                    : 'bg-[#059669] hover:bg-[#047857] text-white'
                }`}
                title="Realisasi PBB-P2 2026"
              >
                <FileSpreadsheet className="w-5 h-5 stroke-[2.5]" />
                {renderBadge('rekap_pbb')}
                <span className="sr-only">PBB</span>
              </button>
            </div>

            <button
              id="btn-mobile-nav-apel-pem"
              type="button"
              onClick={() => onSelectTab('absensi_kepling')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'absensi_kepling' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <UserCheck className={`w-5 h-5 ${activeTab === 'absensi_kepling' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span className="text-[10px] mt-0.5 tracking-tight">Apel Pagi</span>
            </button>

            <button
              id="btn-mobile-nav-riwayat-pem"
              type="button"
              onClick={() => onSelectTab('riwayat')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'riwayat' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className="relative">
                <FileText className={`w-5 h-5 ${activeTab === 'riwayat' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                {renderBadge('riwayat')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight">Riwayat</span>
            </button>
          </>
        )}

        {/* 2. SEKSI PEMBANGUNAN & KESOS NAV BUTTONS */}
        {isKasiBang && (
          <>
            <button
              id="btn-mobile-nav-dashboard-bang"
              type="button"
              onClick={() => onSelectTab('dashboard_kasi')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'dashboard_kasi' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Award className={`w-5 h-5 ${activeTab === 'dashboard_kasi' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span className="text-[10px] mt-0.5 tracking-tight">Perlinsos</span>
            </button>

            {/* Center Action Button: Realisasi Pembangunan */}
            <div className="flex-1 flex justify-center -mt-4">
              <button
                id="btn-mobile-nav-infra-center"
                type="button"
                onClick={() => onSelectTab('realisasi_pembangunan')}
                className={`w-12 h-12 rounded-full flex flex-col items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer border-2 border-white relative ${
                  activeTab === 'realisasi_pembangunan'
                    ? 'bg-[#047857] text-white ring-2 ring-[#059669] ring-offset-2'
                    : 'bg-[#059669] hover:bg-[#047857] text-white'
                }`}
                title="Realisasi Pembangunan Fisik & Sarpras"
              >
                <Wrench className="w-5 h-5 stroke-[2.5]" />
                {renderBadge('realisasi_pembangunan')}
                <span className="sr-only">Infrastruktur</span>
              </button>
            </div>

            <button
              id="btn-mobile-nav-kunjungan-bang"
              type="button"
              onClick={() => onSelectTab('kunjungan')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'kunjungan' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className="relative">
                <Users className={`w-5 h-5 ${activeTab === 'kunjungan' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                {renderBadge('kunjungan')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight">Sambang</span>
            </button>

            <button
              id="btn-mobile-nav-riwayat-bang"
              type="button"
              onClick={() => onSelectTab('riwayat')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'riwayat' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className="relative">
                <FileText className={`w-5 h-5 ${activeTab === 'riwayat' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                {renderBadge('riwayat')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight">Riwayat</span>
            </button>
          </>
        )}

        {/* 3. SEKSI TRANTIBUM & LINMAS NAV BUTTONS */}
        {isKasiTrantib && (
          <>
            <button
              id="btn-mobile-nav-dashboard-trantib"
              type="button"
              onClick={() => onSelectTab('dashboard_kasi')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'dashboard_kasi' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Award className={`w-5 h-5 ${activeTab === 'dashboard_kasi' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span className="text-[10px] mt-0.5 tracking-tight">7 Bidang</span>
            </button>

            {/* Center Action Button: Jadwal Posko Trantibum, Banjir & Bersih Sampah */}
            <div className="flex-1 flex justify-center -mt-4">
              <button
                id="btn-mobile-nav-posko-center"
                type="button"
                onClick={() => onSelectTab('jadwal_posko')}
                className={`w-12 h-12 rounded-full flex flex-col items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer border-2 border-white ${
                  activeTab === 'jadwal_posko'
                    ? 'bg-[#047857] text-white ring-2 ring-[#059669] ring-offset-2'
                    : 'bg-[#059669] hover:bg-[#047857] text-white'
                }`}
                title="Jadwal Posko Trantibum, Banjir & Kebersihan"
              >
                <ShieldAlert className="w-5 h-5 stroke-[2.5]" />
                <span className="sr-only">Jadwal Posko</span>
              </button>
            </div>

            <button
              id="btn-mobile-nav-riwayat-trantib"
              type="button"
              onClick={() => onSelectTab('riwayat')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'riwayat' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className="relative">
                <FileText className={`w-5 h-5 ${activeTab === 'riwayat' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                {renderBadge('riwayat')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight">Arsip</span>
            </button>
          </>
        )}

        {/* 4. SEKRETARIS KELURAHAN (SEKLUR) */}
        {isSeklur && (
          <>
            <button
              id="btn-mobile-nav-monitoring-seklur"
              type="button"
              onClick={() => onSelectTab('monitoring')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'monitoring' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className="relative">
                <ShieldCheck className={`w-5 h-5 ${activeTab === 'monitoring' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                {renderBadge('monitoring')}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight">Monitoring</span>
            </button>

            <div className="flex-1 flex justify-center -mt-4">
              <button
                id="btn-mobile-nav-absensi-center"
                type="button"
                onClick={() => onSelectTab('absensi_kepling')}
                className={`w-12 h-12 rounded-full flex flex-col items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer border-2 border-white ${
                  activeTab === 'absensi_kepling'
                    ? 'bg-[#047857] text-white ring-2 ring-[#059669] ring-offset-2'
                    : 'bg-[#059669] hover:bg-[#047857] text-white'
                }`}
                title="Absensi Kepala Lingkungan (PDF)"
              >
                <UserCheck className="w-5 h-5 stroke-[2.5]" />
                <span className="sr-only">Absensi</span>
              </button>
            </div>

            <button
              id="btn-mobile-nav-pbb-seklur"
              type="button"
              onClick={() => onSelectTab('rekap_pbb')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'rekap_pbb' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Landmark className={`w-5 h-5 ${activeTab === 'rekap_pbb' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span className="text-[10px] mt-0.5 tracking-tight">PBB</span>
            </button>

            <button
              id="btn-mobile-nav-capaian-seklur"
              type="button"
              onClick={() => onSelectTab('capaian_admin')}
              className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                activeTab === 'capaian_admin' ? 'text-[#059669] font-bold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Trophy className={`w-5 h-5 ${activeTab === 'capaian_admin' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
              <span className="text-[10px] mt-0.5 tracking-tight">Capaian</span>
            </button>
          </>
        )}

        {/* 5. SUPER ADMIN & KEPLING (DEFAULT) */}
        {!isKasiPem && !isKasiBang && !isKasiTrantib && !isSeklur && (
          <>
            {isKepling && canKeplingSee('kunjungan') && (
              <button
                id="btn-mobile-nav-kunjungan"
                type="button"
                onClick={() => onSelectTab('kunjungan')}
                className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                  activeTab === 'kunjungan'
                    ? 'text-[#059669] font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <div className="relative">
                  <Users className={`w-5 h-5 ${activeTab === 'kunjungan' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                  {renderBadge('kunjungan')}
                </div>
                <span className="text-[10px] mt-0.5 tracking-tight">Sambang</span>
              </button>
            )}

            {isAdmin && (
              <button
                id="btn-mobile-nav-monitoring"
                type="button"
                onClick={() => onSelectTab('monitoring')}
                className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                  activeTab === 'monitoring'
                    ? 'text-[#059669] font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <div className="relative">
                  <ShieldCheck className={`w-5 h-5 ${activeTab === 'monitoring' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                  {renderBadge('monitoring')}
                </div>
                <span className="text-[10px] mt-0.5 tracking-tight">Monitoring</span>
              </button>
            )}

            {/* Center Action Button */}
            {(isAdmin || canKeplingSee('form')) && (
              <div className="flex-1 flex justify-center -mt-4">
                {isAdmin ? (
                  <button
                    id="btn-mobile-nav-umkm-center"
                    type="button"
                    onClick={() => onOpenPublicUmkm?.()}
                    className="w-12 h-12 rounded-full flex flex-col items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer border-2 border-white bg-[#059669] hover:bg-[#047857] text-white"
                    title="Portal UMKM"
                    aria-label="Portal UMKM"
                  >
                    <Store className="w-4 h-4 stroke-[2.4]" />
                    <span className="text-[9px] font-bold leading-none mt-0.5 tracking-tight">UMKM</span>
                  </button>
                ) : (
                  <button
                    id="btn-mobile-nav-lapor-center"
                    type="button"
                    onClick={() => onSelectTab('form')}
                    className={`w-12 h-12 rounded-full flex flex-col items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer border-2 border-white ${
                      activeTab === 'form'
                        ? 'bg-[#047857] text-white ring-2 ring-[#059669] ring-offset-2'
                        : 'bg-[#059669] hover:bg-[#047857] text-white'
                    }`}
                    title="Formulir Laporan Harian Kepling"
                  >
                    <Plus className="w-6 h-6 stroke-[3]" />
                    <span className="sr-only">Lapor</span>
                  </button>
                )}
              </div>
            )}

            {canKeplingSee('rekap_pbb') && (
              <button
                id="btn-mobile-nav-pbb"
                type="button"
                onClick={() => onSelectTab('rekap_pbb')}
                className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                  activeTab === 'rekap_pbb'
                    ? 'text-[#059669] font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <div className="relative">
                  <Landmark className={`w-5 h-5 ${activeTab === 'rekap_pbb' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                  {renderBadge('rekap_pbb')}
                </div>
                <span className="text-[10px] mt-0.5 tracking-tight">PBB</span>
              </button>
            )}

            {isKepling && canKeplingSee('capaian') && (
              <button
                id="btn-mobile-nav-capaian"
                type="button"
                onClick={() => onSelectTab('capaian')}
                className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                  activeTab === 'capaian'
                    ? 'text-[#059669] font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Trophy className={`w-5 h-5 ${activeTab === 'capaian' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                <span className="text-[10px] mt-0.5 tracking-tight">Capaian</span>
              </button>
            )}

            {isAdmin && (
              <button
                id="btn-mobile-nav-capaian-admin"
                type="button"
                onClick={() => onSelectTab('capaian_admin')}
                className={`flex flex-col items-center justify-center flex-1 py-1 transition-all cursor-pointer ${
                  activeTab === 'capaian_admin'
                    ? 'text-[#059669] font-bold'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Trophy className={`w-5 h-5 ${activeTab === 'capaian_admin' ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                <span className="text-[10px] mt-0.5 tracking-tight">Capaian</span>
              </button>
            )}
          </>
        )}
      </nav>
    </aside>
  );
};
