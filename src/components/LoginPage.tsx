import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  Smartphone,
  User,
  Lock,
  ArrowLeft,
  X,
  Building2,
  Users,
} from 'lucide-react';
import { UserAccount } from '../types';
import {
  findAccountByUsername,
  verifyAccountPasswordWithServer,
  clearLegacyPasswordLocalStorage,
} from '../data/keplingList';
import { BrandLogo } from './BrandLogo';

interface LoginPageProps {
  onLoginSuccess: (account: UserAccount, remember: boolean) => void;
  onOpenInstallModal?: () => void;
  onOpenPPTModal?: () => void;
  initialMode?: 'aparatur' | 'pkk';
  onBackToLanding?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onOpenInstallModal,
  initialMode = 'aparatur',
  onBackToLanding,
}) => {
  const [roleTab, setRoleTab] = useState<'aparatur' | 'pkk'>(initialMode);
  const [usernameInput, setUsernameInput] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isForgotHelpOpen, setIsForgotHelpOpen] = useState<boolean>(false);

  useEffect(() => {
    setRoleTab(initialMode);
  }, [initialMode]);

  // Bersihkan sisa cache kata sandi lama di localStorage saat halaman login dibuka
  useEffect(() => {
    clearLegacyPasswordLocalStorage();
  }, []);

  const handleTabSwitch = (nextTab: 'aparatur' | 'pkk') => {
    setRoleTab(nextTab);
    setErrorMessage('');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const trimmedUser = usernameInput.trim();
    if (!trimmedUser) {
      setErrorMessage('Silakan masukkan nama pengguna (username) akun Anda.');
      return;
    }

    if (!passwordInput.trim()) {
      setErrorMessage('Silakan masukkan kata sandi akun Anda.');
      return;
    }

    setIsLoading(true);

    try {
      const targetAccount = findAccountByUsername(trimmedUser);
      const isValid = targetAccount
        ? await verifyAccountPasswordWithServer(targetAccount, passwordInput)
        : false;

      if (targetAccount && isValid) {
        onLoginSuccess(targetAccount, rememberMe);
      } else {
        setErrorMessage(
          'Username atau kata sandi tidak sesuai. Periksa kembali data masuk Anda atau hubungi Admin Kelurahan.'
        );
        setIsLoading(false);
      }
    } catch {
      setErrorMessage(
        'Gagal memverifikasi kata sandi. Periksa koneksi internet Anda lalu coba lagi.'
      );
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col justify-between font-sans">
      {/* Top Bar */}
      <div className="max-w-4xl mx-auto w-full px-4 pt-[calc(env(safe-area-inset-top)+1rem)] sm:pt-6 flex items-center justify-between gap-3">
        <div>
          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs border border-[#E2E8F0] shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Beranda</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {onOpenInstallModal && (
            <button
              type="button"
              onClick={onOpenInstallModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-white hover:bg-slate-100 text-[#0F766E] font-semibold text-xs border border-[#E2E8F0] shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Pasang Aplikasi</span>
            </button>
          )}
        </div>
      </div>

      {/* Center Login Card */}
      <main className="w-full max-w-md mx-auto px-4 py-6 sm:py-10 flex-1 flex items-center">
        <div className="w-full bg-white rounded-2xl shadow-sm border border-[#E2E8F0] overflow-hidden">
          {/* Header */}
          <div className="px-6 pt-7 pb-5 text-center border-b border-slate-100 bg-gradient-to-b from-teal-50/50 to-white">
            <div className="w-20 h-20 mx-auto mb-3.5 bg-white rounded-2xl shadow-xs p-0.5 overflow-hidden flex items-center justify-center border border-[#E2E8F0]">
              <BrandLogo size="lg" className="!w-full !h-full" />
            </div>
            <h1 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight">
              Portal Masuk Petugas
            </h1>
            <p className="text-xs text-[#64748B] mt-1">
              SI-MANGGA • Kelurahan Mangga, Kec. Medan Tuntungan
            </p>
          </div>

          {/* 2 Role Tabs */}
          <div className="px-6 pt-5">
            <div
              role="tablist"
              aria-label="Pilih Portal Masuk"
              className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'aparatur'}
                onClick={() => handleTabSwitch('aparatur')}
                className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  roleTab === 'aparatur'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>Aparatur Kelurahan</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'pkk'}
                onClick={() => handleTabSwitch('pkk')}
                className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  roleTab === 'pkk'
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>TP PKK</span>
              </button>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-[#DC2626] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Username Field */}
            <div className="space-y-1.5">
              <label
                htmlFor="input-login-username"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <User className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>Username Akun</span>
              </label>
              <input
                id="input-login-username"
                type="text"
                autoComplete="username"
                value={usernameInput}
                onChange={(e) => {
                  setUsernameInput(e.target.value);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder={
                  roleTab === 'pkk'
                    ? 'Masukkan username TP PKK'
                    : 'Masukkan username aparatur'
                }
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 transition-colors"
                required
              />
              <p className="text-[11px] text-[#64748B] leading-relaxed">
                {roleTab === 'pkk'
                  ? 'Gunakan kredensial resmi pengurus TP PKK atau akun Posyandu ILP (posyandu1–posyandu10).'
                  : 'Gunakan kredensial resmi pegawai, Kasi, atau Kepala Lingkungan Kelurahan Mangga.'}
              </p>
            </div>

            {/* Password Field */}
            <div className="space-y-1.5">
              <label
                htmlFor="input-login-password"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>Kata Sandi</span>
              </label>

              <div className="relative">
                <input
                  id="input-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  placeholder="Masukkan kata sandi"
                  className="w-full pl-3.5 pr-12 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer"
                  tabIndex={-1}
                  aria-label="Tampilkan atau sembunyikan kata sandi"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me (default false) & Single Forgot Password Link */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none min-h-[40px]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E] rounded border-slate-300 cursor-pointer"
                />
                <span className="text-xs font-medium text-slate-700">
                  Ingat sesi di perangkat ini
                </span>
              </label>

              <button
                type="button"
                onClick={() => setIsForgotHelpOpen(true)}
                className="text-xs font-semibold text-[#0F766E] hover:text-[#115E59] hover:underline cursor-pointer py-2 whitespace-nowrap"
              >
                Lupa Kata Sandi?
              </button>
            </div>

            {/* Submit Button */}
            <button
              id="btn-submit-login"
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[46px] py-3 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              <span>{isLoading ? 'Memverifikasi...' : 'Masuk Petugas'}</span>
            </button>
          </form>
        </div>
      </main>

      {/* Footer Info */}
      <footer className="text-center pt-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] px-4 text-xs text-[#64748B] border-t border-[#E2E8F0] bg-white">
        Pemerintah Kota Medan • Kecamatan Medan Tuntungan • Kelurahan Mangga &copy; 2026
      </footer>

      {/* Modal Prosedur Reset Kata Sandi (Tanpa Daftar Username) */}
      {isForgotHelpOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsForgotHelpOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E2E8F0] overflow-hidden">
            <div className="bg-[#0F766E] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-amber-300" />
                <h3 className="font-display font-bold text-sm">Lupa Kata Sandi?</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsForgotHelpOpen(false)}
                aria-label="Tutup bantuan kata sandi"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-teal-100 hover:text-white rounded-xl hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
              <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-xl space-y-1.5">
                <p className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <span>Prosedur Pengaturan Ulang Akun</span>
                </p>
                <p className="text-slate-600">
                  Demi keamanan data administrasi kelurahan, pemulihan atau pengaturan ulang kata sandi dilakukan secara terpusat oleh pengelola sistem.
                </p>
              </div>

              <ol className="list-decimal list-inside space-y-2 text-slate-600">
                <li>
                  Hubungi <strong>Admin Kelurahan / Sekretaris Kelurahan Mangga</strong> secara langsung atau melalui saluran komunikasi internal kantor (`Jl. Tembakau Raya No.35A`).
                </li>
                <li>
                  Admin akan memverifikasi identitas jabatan Anda dan melakukan reset kata sandi melalui panel administrator.
                </li>
                <li>
                  Setelah berhasil masuk, Anda dapat mengganti kata sandi secara mandiri melalui menu <strong>Ubah Kata Sandi</strong> di pojok kanan atas dasbor (minimal 8 karakter).
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setIsForgotHelpOpen(false)}
                className="w-full min-h-[44px] py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold rounded-xl text-xs transition-colors cursor-pointer"
              >
                Saya Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
