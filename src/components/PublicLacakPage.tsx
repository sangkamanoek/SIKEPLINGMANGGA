import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Search,
  ShieldCheck,
  AlertCircle,
  Loader2,
  FileText,
  MessageSquareWarning,
  Landmark,
  Clock,
} from 'lucide-react';
import { AduanWarga, PermohonanSurat, UsulanMusrenbangItem } from '../types';
import {
  getAduanStatusMeta,
  verifyAduanTwoFactor,
  verifyPermohonanTwoFactor,
} from '../lib/layananWargaService';
import { verifyMusrenbangTwoFactor } from '../lib/musrenbangService';
import {
  ROMAN_LINGKUNGAN_OPTIONS,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  maskName,
  maskNik,
  toRomanLingkungan,
} from '../lib/civicFormatters';

interface PublicLacakPageProps {
  initialTicket?: string;
  onBackToHome: () => void;
}

const MAX_FAILED_ATTEMPTS = 3;
const COOLDOWN_SECONDS = 30;

export const PublicLacakPage: React.FC<PublicLacakPageProps> = ({
  initialTicket = '',
  onBackToHome,
}) => {
  const [ticketInput, setTicketInput] = useState(initialTicket);
  const [secondFactorInput, setSecondFactorInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);

  const [foundSurat, setFoundSurat] = useState<PermohonanSurat | null>(null);
  const [foundAduan, setFoundAduan] = useState<AduanWarga | null>(null);
  const [foundMusrenbang, setFoundMusrenbang] = useState<UsulanMusrenbangItem | null>(null);

  useEffect(() => {
    if (initialTicket) {
      setTicketInput(initialTicket);
      setSecondFactorInput('');
    }
  }, [initialTicket]);

  useEffect(() => {
    if (cooldownRemaining <= 0) return;
    const timer = setInterval(() => {
      setCooldownRemaining((prev) => {
        if (prev <= 1) {
          setFailedAttempts(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownRemaining]);

  const upperTicket = ticketInput.trim().toUpperCase();
  const isAduanPrefix = upperTicket.startsWith('ADU-');
  const isMusrenbangPrefix = upperTicket.startsWith('MRB-');

  const registerFailure = (reason: string) => {
    const nextFails = failedAttempts + 1;
    setFailedAttempts(nextFails);
    if (nextFails >= MAX_FAILED_ATTEMPTS) {
      setCooldownRemaining(COOLDOWN_SECONDS);
      setErrorMsg(
        `Percobaan verifikasi gagal ${MAX_FAILED_ATTEMPTS} kali. Demi keamanan privasi, tunggu ${COOLDOWN_SECONDS} detik sebelum mencoba kembali.`
      );
    } else {
      setErrorMsg(reason);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownRemaining > 0) return;

    setErrorMsg('');
    setFoundSurat(null);
    setFoundAduan(null);
    setFoundMusrenbang(null);

    const cleanTicket = ticketInput.trim().toUpperCase();
    const cleanFactor = secondFactorInput.trim();

    if (!cleanTicket || !cleanFactor) {
      setErrorMsg(
        'Masukkan Nomor Tiket beserta faktor verifikasi kedua (4 digit terakhir NIK, PIN Tiket, atau Wilayah Lingkungan).'
      );
      return;
    }

    setIsSearching(true);
    try {
      if (cleanTicket.startsWith('MRB-')) {
        const res = await verifyMusrenbangTwoFactor(cleanTicket, cleanFactor);
        if (res) {
          setFoundMusrenbang(res);
          setFailedAttempts(0);
        } else {
          registerFailure(
            'Data usulan tidak ditemukan atau wilayah lingkungan tidak cocok dengan nomor tiket.'
          );
        }
        return;
      }

      if (cleanTicket.startsWith('ADU-')) {
        const res = await verifyAduanTwoFactor(cleanTicket, cleanFactor);
        if (res) {
          setFoundAduan(res);
          setFailedAttempts(0);
        } else {
          registerFailure(
            'Tiket pengaduan tidak ditemukan atau PIN Tiket / 4 digit terakhir WhatsApp tidak cocok.'
          );
        }
        return;
      }

      if (cleanTicket.startsWith('SRT-')) {
        const digits = cleanFactor.replace(/\D/g, '');
        if (digits.length !== 4) {
          setErrorMsg('Untuk permohonan surat, faktor kedua wajib berupa 4 digit terakhir NIK.');
          return;
        }
        const res = await verifyPermohonanTwoFactor(cleanTicket, digits);
        if (res) {
          setFoundSurat(res);
          setFailedAttempts(0);
        } else {
          registerFailure(
            'Nomor tiket surat tidak ditemukan atau 4 digit terakhir NIK tidak sesuai.'
          );
        }
        return;
      }

      registerFailure(
        'Format nomor tiket tidak dikenali. Gunakan awalan SRT- (Surat), ADU- (Aduan), atau MRB- (Musrenbang) beserta verifikasi kedua.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const getSuratStatusBadgeClass = (status: string) => {
    if (status === 'Disetujui & Diterbitkan') return 'bg-emerald-50 text-[#16A34A] border-emerald-200';
    if (status === 'Ditolak' || status === 'Perlu Revisi') return 'bg-red-50 text-[#DC2626] border-red-200';
    return 'bg-sky-50 text-[#0284C7] border-sky-200';
  };

  const getAduanStatusBadgeClass = (status: string) => {
    return getAduanStatusMeta(status).badgeClass;
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <button
          type="button"
          onClick={onBackToHome}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-semibold cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Beranda</span>
        </button>
      </div>

      {/* 2-Factor Verification Search Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 sm:p-8 space-y-5">
        <div className="flex items-start gap-3.5 pb-4 border-b border-slate-100">
          <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
              Cek Status Tiket & Surat
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Demi perlindungan privasi warga, pelacakan wajib menggunakan kombinasi 2 faktor verifikasi.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="lacak-ticket-input"
                className="text-xs font-semibold text-slate-700 block"
              >
                Nomor Tiket Layanan <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="lacak-ticket-input"
                type="text"
                value={ticketInput}
                onChange={(e) => {
                  setTicketInput(e.target.value);
                  setSecondFactorInput('');
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Contoh: SRT-2026-1024"
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="lacak-factor-input"
                className="text-xs font-semibold text-slate-700 block"
              >
                {isMusrenbangPrefix ? (
                  <>Wilayah Lingkungan Pengusul <span className="text-[#DC2626]">*</span></>
                ) : (
                  '4 Digit Terakhir NIK / PIN Tiket *'
                )}
              </label>

              {isMusrenbangPrefix ? (
                <select
                  id="lacak-factor-input"
                  value={secondFactorInput}
                  onChange={(e) => setSecondFactorInput(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 cursor-pointer"
                >
                  <option value="">-- Pilih Lingkungan --</option>
                  {ROMAN_LINGKUNGAN_OPTIONS.map((opt) => (
                    <option key={opt.nomor} value={opt.label}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="lacak-factor-input"
                  type="text"
                  maxLength={isAduanPrefix ? 10 : 4}
                  value={secondFactorInput}
                  onChange={(e) => setSecondFactorInput(e.target.value)}
                  placeholder={
                    isAduanPrefix
                      ? 'Masukkan 6 karakter PIN atau 4 digit terakhir WA'
                      : 'Masukkan 4 digit terakhir NIK'
                  }
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              )}
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>{errorMsg}</p>
                {cooldownRemaining > 0 && (
                  <p className="font-semibold flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Tunggu {cooldownRemaining} detik lagi</span>
                  </p>
                )}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSearching || cooldownRemaining > 0}
            className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            {isSearching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Memverifikasi...</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                <span>
                  {cooldownRemaining > 0
                    ? `Tunggu ${cooldownRemaining}d`
                    : 'Verifikasi & Lacak Status'}
                </span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Masked Permohonan Surat Result */}
      {foundSurat && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#64748B] tabular-nums">{foundSurat.id}</p>
                <h2 className="font-display font-bold text-base sm:text-lg text-[#0F172A]">
                  {foundSurat.namaJenisSurat}
                </h2>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-lg border text-xs font-semibold ${getSuratStatusBadgeClass(
                foundSurat.status
              )}`}
            >
              {foundSurat.status}
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <dt className="text-[#64748B]">Pemohon (Disamarkan)</dt>
              <dd className="font-bold text-[#0F172A] mt-0.5">
                {maskName(foundSurat.namaPemohon)}
              </dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <dt className="text-[#64748B]">NIK (Disamarkan)</dt>
              <dd className="font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {maskNik(foundSurat.nikPemohon)}
              </dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <dt className="text-[#64748B]">Wilayah Domisili</dt>
              <dd className="font-bold text-[#0F172A] mt-0.5">
                {toRomanLingkungan(foundSurat.nomorLingkungan)}, Kelurahan Mangga
              </dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <dt className="text-[#64748B]">Tanggal Pengajuan</dt>
              <dd className="font-bold text-[#0F172A] mt-0.5">
                {formatDateDDMMYYYY(foundSurat.createdAt)}
              </dd>
            </div>
          </dl>

          {foundSurat.nomorSuratResmi && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <strong>Nomor Surat Resmi:</strong> {foundSurat.nomorSuratResmi} • Terbit{' '}
              {formatDateDDMMYYYY(foundSurat.tanggalSurat || foundSurat.disetujuiAt)}
            </div>
          )}

          {(foundSurat.catatanKepling || foundSurat.catatanKasi) && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-[#E2E8F0] text-xs text-slate-700 space-y-1">
              <p className="font-bold text-[#0F172A]">Catatan Petugas</p>
              {foundSurat.catatanKepling && <p>Kepling: {foundSurat.catatanKepling}</p>}
              {foundSurat.catatanKasi && <p>Kelurahan: {foundSurat.catatanKasi}</p>}
            </div>
          )}
        </div>
      )}

      {/* Masked Aduan Warga Result */}
      {foundAduan && (() => {
        const statusMeta = getAduanStatusMeta(foundAduan.status);
        const riwayatList =
          Array.isArray(foundAduan.riwayatStatus) && foundAduan.riwayatStatus.length > 0
            ? foundAduan.riwayatStatus
            : [
                {
                  status: 'baru' as const,
                  label: 'Aduan Masuk',
                  waktu: foundAduan.createdAt,
                },
                ...(statusMeta.key !== 'baru'
                  ? [
                      {
                        status: foundAduan.status,
                        label: statusMeta.label,
                        waktu: foundAduan.selesaiAt || foundAduan.updatedAt || foundAduan.createdAt,
                        instansiTujuan: foundAduan.instansiTujuan,
                        catatan: foundAduan.catatanPetugas,
                        petugas: foundAduan.ditindaklanjutiOleh,
                      },
                    ]
                  : []),
              ];

        return (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                  <MessageSquareWarning className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#64748B] tabular-nums">{foundAduan.id}</p>
                  <h2 className="font-display font-bold text-base sm:text-lg text-[#0F172A]">
                    {foundAduan.kategori}
                  </h2>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${getAduanStatusBadgeClass(
                  foundAduan.status
                )}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                <span>{statusMeta.label}</span>
              </span>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <dt className="text-[#64748B]">Pelapor</dt>
                <dd className="font-bold text-[#0F172A] mt-0.5">
                  {foundAduan.isAnonim ? 'Pelapor Anonim' : maskName(foundAduan.namaPelapor)}
                </dd>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <dt className="text-[#64748B]">Wilayah &amp; Waktu Masuk</dt>
                <dd className="font-bold text-[#0F172A] mt-0.5">
                  {toRomanLingkungan(foundAduan.nomorLingkungan)} •{' '}
                  {formatDateTimeDDMMYYYY(foundAduan.createdAt)}
                </dd>
              </div>
            </dl>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-[#E2E8F0] text-xs text-slate-700 space-y-1">
              <p className="font-bold text-[#0F172A]">Ringkasan Aduan</p>
              <p className="leading-relaxed">{foundAduan.deskripsi}</p>
            </div>

            {foundAduan.instansiTujuan && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-bold text-amber-800">Diteruskan ke Instansi Terkait</p>
                <p className="font-semibold text-amber-950">{foundAduan.instansiTujuan}</p>
              </div>
            )}

            {foundAduan.catatanPetugas && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <p className="font-bold">Catatan Petugas Kelurahan</p>
                <p className="leading-relaxed">{foundAduan.catatanPetugas}</p>
              </div>
            )}

            {/* Riwayat Status Penanganan */}
            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#0F172A]">Riwayat Penanganan Aduan</p>
                {foundAduan.updatedAt && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Diperbarui: {formatDateTimeDDMMYYYY(foundAduan.updatedAt)}
                  </span>
                )}
              </div>
              <ol className="relative border-l-2 border-slate-200 ml-2 space-y-3.5">
                {riwayatList.map((entry, idx) => {
                  const meta = getAduanStatusMeta(entry.status);
                  const isLatest = idx === riwayatList.length - 1;
                  return (
                    <li key={`${entry.waktu}-${idx}`} className="pl-4 relative">
                      <span
                        className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full border-2 border-white ${
                          isLatest ? meta.dotClass : 'bg-slate-300'
                        }`}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${meta.badgeClass}`}
                        >
                          {entry.label || meta.label}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatDateTimeDDMMYYYY(entry.waktu)}
                        </span>
                      </div>
                      {entry.instansiTujuan && (
                        <p className="text-xs font-semibold text-amber-800 mt-1">
                          Tujuan: {entry.instansiTujuan}
                        </p>
                      )}
                      {entry.catatan && (
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{entry.catatan}</p>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            {foundAduan.fotoTindakLanjut && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-[#0F172A]">Dokumentasi Penyelesaian</p>
                <img
                  src={foundAduan.fotoTindakLanjut}
                  alt="Bukti Penyelesaian Aduan"
                  loading="lazy"
                  decoding="async"
                  className="w-full max-h-64 object-cover rounded-xl border border-[#E2E8F0]"
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* Masked Musrenbang Result */}
      {foundMusrenbang && (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 text-[#D97706] flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[#64748B] tabular-nums">
                  {foundMusrenbang.id}
                </p>
                <h2 className="font-display font-bold text-base sm:text-lg text-[#0F172A]">
                  {foundMusrenbang.judulUsulan}
                </h2>
              </div>
            </div>
            <span className="px-3 py-1 rounded-lg border bg-amber-50 border-amber-200 text-amber-900 text-xs font-semibold">
              {foundMusrenbang.tingkatUrgensi}
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <dt className="text-[#64748B]">Unsur & Pengusul (Disamarkan)</dt>
              <dd className="font-bold text-[#0F172A] mt-0.5">
                {foundMusrenbang.unsurPengusul} ({maskName(foundMusrenbang.namaPengusul)})
              </dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <dt className="text-[#64748B]">Wilayah & Tanggal</dt>
              <dd className="font-bold text-[#0F172A] mt-0.5">
                {foundMusrenbang.lingkungan} • {formatDateDDMMYYYY(foundMusrenbang.createdAt)}
              </dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 sm:col-span-2">
              <dt className="text-[#64748B]">Bidang Usulan</dt>
              <dd className="font-bold text-[#0F766E] mt-0.5">{foundMusrenbang.bidangUsulan}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
};
