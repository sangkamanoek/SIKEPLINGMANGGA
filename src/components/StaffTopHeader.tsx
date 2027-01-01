import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Search,
  ExternalLink,
  ChevronDown,
  KeyRound,
  LogOut,
  Bell,
  Sparkles,
} from 'lucide-react';
import { UserAccount } from '../types';
import { AppTabType } from './MobileBottomNav';

interface StaffTopHeaderProps {
  activeTab: AppTabType;
  onToggleMobileSidebar: () => void;
  activeAccount: UserAccount;
  onViewPortal: () => void;
  onOpenUbahPassword: () => void;
  onLogout: () => void;
}

const TAB_TITLES: Record<AppTabType, { title: string; subtitle: string }> = {
  hub: { title: 'Ringkasan Dashboard', subtitle: 'Pusat kendali operasional kelurahan' },
  form: { title: 'Formulir Laporan Harian', subtitle: 'Pencatatan kegiatan harian kepling' },
  capaian: { title: 'Capaian Target Kinerja', subtitle: 'Pantau persentase realisasi tugas' },
  monitoring: {
    title: 'Laporan Kepling',
    subtitle: 'Pantau, verifikasi, dan rekap laporan harian Kepala Lingkungan I–XXIV.',
  },
  capaian_admin: { title: 'Manajemen Capaian', subtitle: 'Pengaturan target indikator kelurahan' },
  riwayat: { title: 'Arsip Riwayat & Laporan', subtitle: 'Rekapitulasi arsip seluruh kegiatan' },
  kunjungan: { title: 'Kunjungan Harian Warga', subtitle: 'Pendataan kunjungan rumah tangga' },
  dashboard_kasi: { title: 'Dashboard Seksional', subtitle: 'Rekapitulasi bidang pemerintahan & kesos' },
  kegiatan_khusus: { title: 'Kegiatan Khusus', subtitle: 'Agenda khusus kelurahan' },
  rekap_pbb: { title: 'Realisasi PBB SPPT', subtitle: 'Penerimaan pajak bumi dan bangunan' },
  realisasi_pembangunan: { title: 'Realisasi Pembangunan', subtitle: 'Progress fisik sarana & prasarana' },
  keuangan_pkk: { title: 'Buku Keuangan PKK', subtitle: 'Administrasi keuangan TP PKK' },
  kegiatan_pkk: { title: 'Kegiatan TP PKK', subtitle: 'Program kerja pokja PKK' },
  posyandu_pkk: { title: 'Laporan Posyandu', subtitle: 'Rekapitulasi Posyandu & ILP 6 SPM Kelurahan Mangga' },
  dasa_wisma: { title: 'Data Dasa Wisma', subtitle: 'Pendataan kelompok PKK RT/RW' },
  surat_kedinasan: { title: 'Surat Kedinasan', subtitle: 'Arsip persuratan resmi kantor lurah' },
  buku_pkk: { title: '6 Buku Wajib PKK', subtitle: 'Standar administrasi PKK' },
  agenda: { title: 'Agenda Kelurahan', subtitle: 'Jadwal kegiatan & rapat dinas' },
  jadwal_posko: { title: 'Jadwal Posko Kepling', subtitle: 'Piket posko malam kelurahan' },
  kegiatan_lurah: { title: 'Agenda Kegiatan Lurah', subtitle: 'Jadwal pimpinan kelurahan' },
  absensi_kepling: { title: 'Absensi Apel Kepling', subtitle: 'Kehadiran kepala lingkungan' },
  layanan_warga: { title: 'Surat & Aduan Warga', subtitle: 'Validasi permohonan surat & pengaduan' },
  musrenbang_2027: { title: 'Musrenbang 2027', subtitle: 'Usulan pembangunan partisipatif warga' },
  umkm_admin: { title: 'Kelola Portal UMKM', subtitle: 'Moderasi katalog produk & jasa warga' },
  galeri_kegiatan: { title: 'Galeri Kegiatan', subtitle: 'Dokumentasi resmi kegiatan Kelurahan Mangga' },
  lapor_poskamling: { title: 'Lapor Poskamling', subtitle: 'Laporan ronda malam harian kepala lingkungan' },
  rekap_poskamling: { title: 'Rekap Poskamling', subtitle: 'Monitoring kepatuhan Poskamling 24 lingkungan' },
  izin_kepling: { title: 'Ajukan Izin Kepling', subtitle: 'Pengajuan izin, cuti, atau sakit kepala lingkungan' },
  kelola_izin_kepling: { title: 'Izin Kepling', subtitle: 'Persetujuan izin, cuti, dan sakit 24 kepala lingkungan' },
};

export const StaffTopHeader: React.FC<StaffTopHeaderProps> = ({
  activeTab,
  onToggleMobileSidebar,
  activeAccount,
  onViewPortal,
  onOpenUbahPassword,
  onLogout,
}) => {
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const meta = TAB_TITLES[activeTab] || { title: 'Dashboard', subtitle: 'Kelurahan Mangga' };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <header className="sticky top-0 z-40 min-h-16 bg-white/90 backdrop-blur-md border-b border-[#E2E8F0] px-4 sm:px-6 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-2.5 md:py-0 flex items-center justify-between gap-4 print:hidden">
      {/* Left: Mobile Toggle & Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          aria-label="Buka menu navigasi"
          className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-slate-700 cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <h1 className="font-display text-sm sm:text-base font-bold text-[#0F172A] tracking-tight truncate">
            {meta.title}
          </h1>
          <p className="text-[11px] text-[#64748B] truncate hidden sm:block">
            {meta.subtitle}
          </p>
        </div>
      </div>

      {/* Right: Quick Portal Link & Profile Menu */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onViewPortal}
          className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#059669] border border-emerald-200 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
          title="Lihat halaman Portal Warga"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          <span>Lihat Portal Warga</span>
        </button>

        {/* Profile Dropdown */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => setProfileOpen(!profileOpen)}
            className="min-h-[42px] px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer shadow-xs"
            aria-label="Menu profil"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-200/70 font-bold text-xs flex items-center justify-center shrink-0">
              {(activeAccount.nama || 'A').charAt(0).toUpperCase()}
            </div>
            <div className="text-left hidden md:block max-w-[120px]">
              <p className="text-xs font-bold text-slate-900 truncate">
                {activeAccount.nama}
              </p>
              <p className="text-[10px] text-slate-500 truncate capitalize">
                {activeAccount.role?.replace(/_/g, ' ')}
              </p>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {profileOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-[999] space-y-1"
            >
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-0.5">
                <p className="text-xs font-bold text-slate-900 truncate">{activeAccount.nama}</p>
                <p className="text-[11px] text-slate-500 truncate">{activeAccount.id}</p>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewPortal();
                  setProfileOpen(false);
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-[#059669] flex items-center gap-2 cursor-pointer sm:hidden"
              >
                <ExternalLink className="w-4 h-4 text-[#059669]" />
                <span>Lihat Portal Warga</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenUbahPassword();
                  setProfileOpen(false);
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-slate-500" />
                <span>Ubah Kata Sandi</span>
              </button>

              <div className="border-t border-slate-100 my-1" />

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLogout();
                  setProfileOpen(false);
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-rose-500" />
                <span>Keluar Akun</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
