import React, { useState } from 'react';
import QRCode from 'react-qr-code';
import {
  ArrowLeft,
  MessageSquareWarning,
  Clock,
  Upload,
  Loader2,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Copy,
  Check,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { AduanWarga, KategoriAduanWarga } from '../types';
import { submitAduanWarga } from '../lib/layananWargaService';
import {
  AttachmentUploadResult,
  ROMAN_LINGKUNGAN_OPTIONS,
  formatDateTimeDDMMYYYY,
  processCitizenAttachment,
  toRomanLingkungan,
} from '../lib/civicFormatters';

interface PublicPengaduanPageProps {
  onBackToHome: () => void;
  onGoToTrack: (ticketId?: string) => void;
  onOpenPrivacyModal: () => void;
}

const ADUAN_CATEGORIES: {
  value: KategoriAduanWarga;
  slaLabel: string;
}[] = [
  {
    value: 'Kebersihan / Sampah',
    slaLabel: 'Estimasi tindak lanjut (SLA): 1 × 24 jam kerja oleh petugas kebersihan & Kepling.',
  },
  {
    value: 'Drainase / Banjir',
    slaLabel: 'Estimasi tindak lanjut (SLA): 1 × 24 jam kerja (prioritas cepat saat genangan/banjir).',
  },
  {
    value: 'Infrastruktur / Jalan / Lampu',
    slaLabel: 'Estimasi tindak lanjut (SLA): 2–3 hari kerja untuk survei lokasi dan koordinasi teknis.',
  },
  {
    value: 'Keamanan / Kamtibmas',
    slaLabel: 'Estimasi tindak lanjut (SLA): Respon awal < 12 jam oleh Kasi Trantibum & Kepling.',
  },
  {
    value: 'Layanan Aparatur Kelurahan',
    slaLabel: 'Estimasi tindak lanjut (SLA): 1–2 hari kerja ditindaklanjuti langsung oleh Lurah / Sekretaris Kelurahan.',
  },
  {
    value: 'Sosial / Lainnya',
    slaLabel: 'Estimasi tindak lanjut (SLA): 2 hari kerja setelah verifikasi laporan oleh kelurahan.',
  },
];

export const PublicPengaduanPage: React.FC<PublicPengaduanPageProps> = ({
  onBackToHome,
  onGoToTrack,
  onOpenPrivacyModal,
}) => {
  const [namaPelapor, setNamaPelapor] = useState('');
  const [noWhatsapp, setNoWhatsapp] = useState('');
  const [kategori, setKategori] = useState('');
  const [nomorLingkungan, setNomorLingkungan] = useState('');
  const [alamatLokasi, setAlamatLokasi] = useState('');
  const [patokanLokasi, setPatokanLokasi] = useState('');
  const [waktuKejadian, setWaktuKejadian] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [koordinatGps, setKoordinatGps] = useState<{
    latitude: number;
    longitude: number;
    accuracy?: number;
  } | null>(null);
  const [isCapturingGps, setIsCapturingGps] = useState(false);
  const [attachment, setAttachment] = useState<AttachmentUploadResult | null>(null);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [pdpAgreed, setPdpAgreed] = useState(false);

  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedAduan, setSubmittedAduan] = useState<AduanWarga | null>(null);
  const [copiedKey, setCopiedKey] = useState<'ticket' | 'pin' | null>(null);

  const activeCategorySla = ADUAN_CATEGORIES.find((c) => c.value === kategori)?.slaLabel;

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFormError('Perangkat ini tidak mendukung deteksi lokasi GPS.');
      return;
    }
    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setKoordinatGps({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        setIsCapturingGps(false);
      },
      () => {
        setFormError('Gagal mengambil titik GPS. Pastikan izin lokasi diaktifkan.');
        setIsCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setIsProcessingFile(true);
    try {
      const processed = await processCitizenAttachment(file);
      setAttachment(processed);
    } catch (err: any) {
      setFormError(err?.message || 'Berkas gagal diproses. Maksimal 2 MB (JPG/PNG/PDF).');
      e.target.value = '';
    } finally {
      setIsProcessingFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!namaPelapor.trim() || !noWhatsapp.trim()) {
      setFormError('Nama pelapor dan nomor WhatsApp wajib diisi.');
      return;
    }

    if (!kategori || !nomorLingkungan || !alamatLokasi.trim() || !deskripsi.trim()) {
      setFormError('Harap lengkapi kategori aduan, wilayah lingkungan, alamat lokasi, dan uraian laporan.');
      return;
    }

    if (!attachment) {
      setFormError('Harap lampirkan foto atau dokumen PDF bukti kondisi di lapangan.');
      return;
    }

    if (!pdpAgreed) {
      setFormError('Harap centang persetujuan Kebijakan Privasi (UU PDP) sebelum mengirim.');
      return;
    }

    const numLing = Number(nomorLingkungan);
    setIsSubmitting(true);
    try {
      const created = await submitAduanWarga({
        isAnonim: false,
        namaPelapor: namaPelapor.trim(),
        noWhatsapp: noWhatsapp.trim(),
        kategori: kategori as KategoriAduanWarga,
        lingkungan: toRomanLingkungan(numLing),
        nomorLingkungan: numLing,
        alamatLokasi: alamatLokasi.trim(),
        patokanLokasi: patokanLokasi.trim(),
        waktuKejadian: waktuKejadian.trim(),
        koordinatGps,
        deskripsi: deskripsi.trim(),
        fotoAwal: attachment.dataUrl,
      });
      setSubmittedAduan(created);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setFormError(err?.message || 'Gagal mengirim pengaduan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setSubmittedAduan(null);
    setNamaPelapor('');
    setNoWhatsapp('');
    setKategori('');
    setNomorLingkungan('');
    setAlamatLokasi('');
    setPatokanLokasi('');
    setWaktuKejadian('');
    setDeskripsi('');
    setKoordinatGps(null);
    setAttachment(null);
    setPdpAgreed(false);
    setFormError('');
  };

  if (submittedAduan) {
    const shareTrackUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/lacak` : '/lacak';

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <button
          type="button"
          onClick={onBackToHome}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-semibold cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Beranda</span>
        </button>

        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-5 border-b border-slate-100">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#16A34A] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
                Pengaduan Warga Berhasil Diterima
              </h1>
              <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
                Simpan Nomor Tiket dan PIN Pelacakan Anda untuk memantau tindak lanjut pengaduan di halaman Cek Status.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-6 items-center bg-slate-50 rounded-2xl border border-[#E2E8F0] p-5">
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-white border border-[#E2E8F0]">
                  <p className="text-[11px] font-semibold text-[#64748B]">Nomor Tiket</p>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="font-display text-lg font-extrabold text-[#0F766E] tabular-nums">
                      {submittedAduan.id}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(submittedAduan.id);
                        setCopiedKey('ticket');
                        setTimeout(() => setCopiedKey(null), 2000);
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      {copiedKey === 'ticket' ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                  <p className="text-[11px] font-semibold text-amber-900">PIN Pelacakan Rahasia</p>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="font-display text-lg font-extrabold text-[#D97706] tracking-wider tabular-nums">
                      {submittedAduan.trackingPin}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(submittedAduan.trackingPin || '');
                        setCopiedKey('pin');
                        setTimeout(() => setCopiedKey(null), 2000);
                      }}
                      className="px-2 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-semibold text-amber-900 cursor-pointer"
                    >
                      {copiedKey === 'pin' ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-[#64748B]">Mode Pelaporan</dt>
                  <dd className="font-semibold text-[#0F172A]">
                    {submittedAduan.isAnonim ? 'Laporan Anonim (Identitas Disembunyikan)' : 'Pelapor Terdaftar'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Wilayah & Waktu</dt>
                  <dd className="font-semibold text-[#0F172A]">
                    {toRomanLingkungan(submittedAduan.nomorLingkungan)} • {formatDateTimeDDMMYYYY(submittedAduan.createdAt)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="bg-white p-3 rounded-xl border border-[#E2E8F0] flex flex-col items-center gap-1.5 mx-auto">
              <QRCode
                value={`${submittedAduan.id}|${shareTrackUrl}`}
                size={108}
                level="M"
                fgColor="#0F172A"
                bgColor="#FFFFFF"
              />
              <span className="text-[11px] font-medium text-[#64748B]">Bukti Tiket Aduan</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Buat Aduan Baru
            </button>
            <button
              type="button"
              onClick={() => onGoToTrack(submittedAduan.id)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Cek Status Aduan</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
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

      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 sm:p-8 space-y-6">
        <div className="flex items-start gap-3.5 pb-4 border-b border-slate-100">
          <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
            <MessageSquareWarning className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
              Layanan Pengaduan Warga
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
              Laporkan kendala kebersihan, drainase, infrastruktur, atau trantibum di Kelurahan Mangga.
            </p>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Nama Lengkap Pelapor <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                value={namaPelapor}
                onChange={(e) => setNamaPelapor(e.target.value)}
                placeholder="Masukkan nama lengkap Anda"
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Nomor WhatsApp Aktif <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="tel"
                value={noWhatsapp}
                onChange={(e) => setNoWhatsapp(e.target.value)}
                placeholder="0812xxxxxxxx"
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Kategori Aduan <span className="text-[#DC2626]">*</span>
              </label>
              <select
                value={kategori}
                onChange={(e) => setKategori(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 cursor-pointer"
              >
                <option value="">-- Pilih Kategori Aduan --</option>
                {ADUAN_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.value}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Wilayah Lingkungan <span className="text-[#DC2626]">*</span>
              </label>
              <select
                value={nomorLingkungan}
                onChange={(e) => setNomorLingkungan(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 cursor-pointer"
              >
                <option value="">-- Pilih Lingkungan --</option>
                {ROMAN_LINGKUNGAN_OPTIONS.map((opt) => (
                  <option key={opt.nomor} value={String(opt.nomor)}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SLA Estimate Box under category */}
          <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 flex items-start gap-2.5 text-xs text-slate-700">
            <Clock className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#0F766E]">Estimasi Tindak Lanjut (SLA)</p>
              <p className="mt-0.5">
                {activeCategorySla ||
                  'Pilih kategori aduan untuk melihat estimasi waktu tindak lanjut petugas Kelurahan Mangga.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Alamat Lokasi Kejadian <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                value={alamatLokasi}
                onChange={(e) => setAlamatLokasi(e.target.value)}
                placeholder="Nama jalan, nomor rumah, atau gang"
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Patokan Lokasi
              </label>
              <input
                type="text"
                value={patokanLokasi}
                onChange={(e) => setPatokanLokasi(e.target.value)}
                placeholder="Dekat simpang / fasilitas umum"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Waktu Kejadian (DD/MM/YYYY)
              </label>
              <input
                type="text"
                value={waktuKejadian}
                onChange={(e) => setWaktuKejadian(e.target.value)}
                placeholder="DD/MM/YYYY atau perkiraan jam kejadian"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div>
              <button
                type="button"
                onClick={handleCaptureGps}
                disabled={isCapturingGps}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {isCapturingGps ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                    <span>Mengambil Titik GPS...</span>
                  </>
                ) : (
                  <>
                    <MapPin className="w-4 h-4 text-[#0F766E]" />
                    <span>
                      {koordinatGps
                        ? `GPS Tersimpan (${koordinatGps.latitude.toFixed(4)}, ${koordinatGps.longitude.toFixed(4)})`
                        : 'Sematkan Titik Lokasi GPS (Opsional)'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 block">
              Uraian Pengaduan <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              rows={3}
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Jelaskan kondisi permasalahan di lapangan secara ringkas dan jelas"
              required
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
            />
          </div>

          {/* Upload Photo / PDF */}
          <div className="p-4 rounded-xl border border-[#E2E8F0] bg-slate-50/70 space-y-2.5">
            <div>
              <label htmlFor="upload-aduan-file" className="text-xs font-bold text-[#0F172A] block">
                Bukti Foto atau Dokumen Pendukung (Maks. 2 MB) <span className="text-[#DC2626]">*</span>
              </label>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Mendukung format gambar (JPG/PNG/WEBP) dan PDF.
              </p>
            </div>

            <input
              id="upload-aduan-file"
              type="file"
              accept="image/*,application/pdf"
              required={!attachment}
              onChange={handleFileChange}
              className="sr-only"
            />

            <label
              htmlFor="upload-aduan-file"
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {isProcessingFile ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                  <span>Memproses berkas...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 text-[#0F766E]" />
                  <span>{attachment ? 'Ganti Lampiran Bukti' : 'Pilih Foto / PDF Bukti'}</span>
                </>
              )}
            </label>

            {attachment && (
              <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-emerald-200 text-xs">
                <span className="truncate font-medium text-slate-800">{attachment.fileName}</span>
                <span className="text-[11px] font-semibold text-[#16A34A] shrink-0 tabular-nums">
                  {attachment.sizeLabel}
                </span>
              </div>
            )}
          </div>

          {/* UU PDP Consent */}
          <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-1.5">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pdpAgreed}
                onChange={(e) => setPdpAgreed(e.target.checked)}
                required
                className="w-4 h-4 mt-0.5 accent-[#0F766E] rounded border-slate-300 cursor-pointer shrink-0"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                Saya menyetujui pengiriman laporan beserta lampiran ini untuk ditindaklanjuti perangkat Kelurahan Mangga sesuai{' '}
                <button
                  type="button"
                  onClick={onOpenPrivacyModal}
                  className="font-bold text-[#0F766E] hover:underline cursor-pointer"
                >
                  Kebijakan Privasi (UU PDP)
                </button>
                . <span className="text-[#DC2626]">*</span>
              </span>
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting || isProcessingFile}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-sm"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Mengirim Aduan...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Kirim Pengaduan</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
