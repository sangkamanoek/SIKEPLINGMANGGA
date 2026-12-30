import React, { useEffect, useState } from 'react';
import QRCode from 'react-qr-code';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Upload,
  AlertCircle,
  Loader2,
  Copy,
  Check,
  Search,
  ShieldCheck,
  User,
  Paperclip,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import { DriveTemplateMapping, MasterJenisSurat, PermohonanSurat } from '../types';
import {
  DEFAULT_JENIS_SURAT_IDS,
  getLocalMasterJenisSurat,
  subscribeMasterJenisSurat,
  submitPermohonanSurat,
} from '../lib/layananWargaService';
import { subscribeDriveTemplateMappings } from '../lib/driveTemplateService';
import {
  AttachmentUploadResult,
  ROMAN_LINGKUNGAN_OPTIONS,
  formatDateDDMMYYYY,
  processCitizenAttachment,
  toRomanLingkungan,
} from '../lib/civicFormatters';
import { KONTAK_WA_KEPLING } from '../constants/kontakKepling';

interface PublicSuratPageProps {
  onBackToHome: () => void;
  onGoToTrack: (ticketId?: string) => void;
  onOpenPrivacyModal: () => void;
}

type AttachmentSlotKey = 'kk' | 'ktp' | 'pengantar' | 'pbb' | 'pernyataan';

const PUBLIC_SURAT_ORDER = ['domisili_diri', 'penghasilan', 'domisili_usaha'] as const;
const PUBLIC_SURAT_EXCLUDED_REGEX = /\bsktm\b|tidak\s+mampu/i;

const FALLBACK_SYARAT_BERKAS: Record<string, string[]> = {
  domisili_diri: [
    'Foto KK',
    'Foto KTP',
    'Foto Surat Pengantar Kepling',
    'Foto Bukti Lunas PBB tempat tinggal',
  ],
  penghasilan: [
    'Foto KK',
    'Foto KTP Pemohon',
    'Foto Surat Pengantar Kepling',
    'Foto Bukti Lunas PBB tahun berjalan',
    'Foto Surat Pernyataan Penghasilan (bermaterai/ditandatangani)',
  ],
  domisili_usaha: [
    'Foto KK terbaru',
    'Foto KTP Pemohon/Pemilik Usaha',
    'Foto Surat Pengantar Asli Kepling (ditandatangani & dicap)',
    'Foto Bukti Lunas PBB tahun berjalan',
  ],
};

function filterAndOrderPublicJenisSurat(items: MasterJenisSurat[]): MasterJenisSurat[] {
  const byId = new Map<string, MasterJenisSurat>();
  for (const item of items) {
    if (!item || item.isActive === false) continue;
    const idStr = String(item.id || '').trim();
    const namaStr = String(item.nama || '').trim();
    if (PUBLIC_SURAT_EXCLUDED_REGEX.test(idStr) || PUBLIC_SURAT_EXCLUDED_REGEX.test(namaStr)) {
      continue;
    }
    if ((PUBLIC_SURAT_ORDER as readonly string[]).includes(idStr)) {
      byId.set(idStr, item);
    }
  }
  return PUBLIC_SURAT_ORDER
    .map((id) => byId.get(id))
    .filter((item): item is MasterJenisSurat => Boolean(item));
}

export const PublicSuratPage: React.FC<PublicSuratPageProps> = ({
  onBackToHome,
  onGoToTrack,
  onOpenPrivacyModal,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [jenisSuratList, setJenisSuratList] = useState<MasterJenisSurat[]>(() =>
    filterAndOrderPublicJenisSurat(getLocalMasterJenisSurat())
  );
  const [templateMappings, setTemplateMappings] = useState<
    Record<string, DriveTemplateMapping>
  >({});

  // Step 1: Data Diri Pemohon
  const [nikPemohon, setNikPemohon] = useState('');
  const [namaPemohon, setNamaPemohon] = useState('');
  const [tempatLahir, setTempatLahir] = useState('');
  const [tanggalLahir, setTanggalLahir] = useState('');
  const [jenisKelamin, setJenisKelamin] = useState('');
  const [kewarganegaraan, setKewarganegaraan] = useState('Indonesia');
  const [agama, setAgama] = useState('');
  const [pekerjaan, setPekerjaan] = useState('');
  const [noWhatsapp, setNoWhatsapp] = useState('');
  const [nomorLingkungan, setNomorLingkungan] = useState('');
  const [alamatKtp, setAlamatKtp] = useState('');

  // Step 2: Detail Jenis Surat
  const [selectedJenisId, setSelectedJenisId] = useState('');
  const [nomorPengantar, setNomorPengantar] = useState('');
  const [tanggalSuratPengantar, setTanggalSuratPengantar] = useState('');
  const [tujuanPermohonan, setTujuanPermohonan] = useState('');
  const [jenisUsaha, setJenisUsaha] = useState('');
  const [alamatUsaha, setAlamatUsaha] = useState('');
  const [namaPemilikPernyataan, setNamaPemilikPernyataan] = useState('');
  const [tanggalPernyataan, setTanggalPernyataan] = useState('');
  const [alamatDomisili, setAlamatDomisili] = useState('');
  const [penghasilanPerBulan, setPenghasilanPerBulan] = useState('');
  const [jumlahTanggungan, setJumlahTanggungan] = useState('');
  const [keteranganTambahan, setKeteranganTambahan] = useState('');
  const [customFields, setCustomFields] = useState<Record<string, string>>({});

  // Step 3: Unggah Berkas & UU PDP
  const [attachments, setAttachments] = useState<
    Partial<Record<AttachmentSlotKey, AttachmentUploadResult>>
  >({});
  const [processingSlot, setProcessingSlot] = useState<AttachmentSlotKey | null>(null);
  const [pdpAgreed, setPdpAgreed] = useState(false);

  // Submission & Feedback
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSurat, setSubmittedSurat] = useState<PermohonanSurat | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  useEffect(() => {
    const unsubJenis = subscribeMasterJenisSurat((items) => {
      const filtered = filterAndOrderPublicJenisSurat(items);
      setJenisSuratList(filtered);
      setSelectedJenisId((prev) =>
        prev && !filtered.some((j) => j.id === prev) ? '' : prev
      );
    });
    const unsubMap = subscribeDriveTemplateMappings((map) => {
      setTemplateMappings(map);
    });
    return () => {
      unsubJenis();
      unsubMap();
    };
  }, []);

  const selectedJenis = jenisSuratList.find((j) => j.id === selectedJenisId) || null;
  const activeTemplateMapping = selectedJenisId ? templateMappings[selectedJenisId] : undefined;
  const isCustomJenis = Boolean(selectedJenisId && !DEFAULT_JENIS_SURAT_IDS.has(selectedJenisId));
  const requiresBerkas5 =
    selectedJenisId === 'penghasilan' || Boolean(activeTemplateMapping?.hasPhoto5Slot);

  const handleFileChange = async (
    slot: AttachmentSlotKey,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setProcessingSlot(slot);
    try {
      const processed = await processCitizenAttachment(file);
      setAttachments((prev) => ({ ...prev, [slot]: processed }));
    } catch (err: any) {
      setFormError(err?.message || 'Berkas gagal diproses. Pastikan format JPG/PNG/PDF maks. 2 MB.');
      e.target.value = '';
    } finally {
      setProcessingSlot(null);
    }
  };

  const validateStep1 = (): boolean => {
    setFormError('');
    if (!selectedJenisId) {
      setFormError('Harap pilih jenis surat yang ingin diajukan.');
      return false;
    }
    if (!nomorLingkungan) {
      setFormError('Harap pilih Wilayah Lingkungan terlebih dahulu.');
      return false;
    }
    if (!namaPemohon.trim()) {
      setFormError('Nama Lengkap Sesuai KTP wajib diisi.');
      return false;
    }
    if (!alamatKtp.trim()) {
      setFormError('Alamat Lengkap Sesuai KTP wajib diisi.');
      return false;
    }
    if (!tujuanPermohonan.trim()) {
      setFormError('Tujuan / keperluan permohonan surat wajib diisi.');
      return false;
    }
    if (selectedJenisId === 'domisili_usaha' && (!jenisUsaha.trim() || !alamatUsaha.trim())) {
      setFormError('Harap lengkapi jenis usaha dan alamat lokasi usaha.');
      return false;
    }
    if (selectedJenisId === 'domisili_diri' && !alamatDomisili.trim()) {
      setFormError('Harap lengkapi alamat domisili saat ini.');
      return false;
    }
    if (
      selectedJenisId === 'penghasilan' &&
      (!penghasilanPerBulan.trim() || jumlahTanggungan === '')
    ) {
      setFormError('Harap lengkapi nominal penghasilan per bulan dan jumlah tanggungan.');
      return false;
    }
    if (activeTemplateMapping?.citizenFormFields) {
      for (const cf of activeTemplateMapping.citizenFormFields) {
        if (cf.required && !(customFields[cf.placeholder] || '').trim()) {
          setFormError(`Kolom "${cf.label}" wajib diisi.`);
          return false;
        }
      }
    }
    if (!nomorPengantar.trim()) {
      setFormError(
        'Nomor surat pengantar Kepling wajib diisi. Jika belum memiliki, silakan hubungi Kepala Lingkungan melalui tombol WhatsApp di bawah.'
      );
      return false;
    }
    return true;
  };

  const validateStep2 = (): boolean => {
    setFormError('');
    const cleanNik = nikPemohon.replace(/\D/g, '');
    if (cleanNik.length !== 16) {
      setFormError('NIK wajib berjumlah tepat 16 digit angka.');
      return false;
    }
    if (
      !tempatLahir.trim() ||
      !tanggalLahir ||
      !jenisKelamin ||
      !agama ||
      !pekerjaan.trim() ||
      !kewarganegaraan.trim() ||
      !noWhatsapp.trim()
    ) {
      setFormError('Harap lengkapi seluruh data pelengkap pemohon sebelum melanjutkan.');
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (step === 2 && validateStep2()) {
      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!attachments.kk || !attachments.ktp || !attachments.pengantar || !attachments.pbb) {
      setFormError('Harap unggah seluruh 4 berkas persyaratan wajib (KK, KTP, Pengantar Kepling, dan Bukti PBB).');
      return;
    }

    if (requiresBerkas5 && !attachments.pernyataan) {
      setFormError('Berkas Surat Pernyataan / Pendukung Tambahan wajib diunggah untuk jenis surat ini.');
      return;
    }

    if (!pdpAgreed) {
      setFormError('Harap centang persetujuan pemrosesan data pribadi sesuai Kebijakan Privasi (UU PDP).');
      return;
    }

    const cleanNik = nikPemohon.replace(/\D/g, '');
    const numLing = Number(nomorLingkungan);
    setIsSubmitting(true);

    try {
      const attachmentNames: Record<string, string> = {};
      (['kk', 'ktp', 'pengantar', 'pbb', 'pernyataan'] as AttachmentSlotKey[]).forEach((k) => {
        const entry = attachments[k];
        if (entry) attachmentNames[k] = `${entry.fileName} (${entry.sizeLabel})`;
      });

      const created = await submitPermohonanSurat({
        jenisSuratId: selectedJenisId,
        namaJenisSurat: selectedJenis?.nama || 'Surat Keterangan',
        prefixNomorSurat: selectedJenis?.prefixNomor || '400.12.2.1/',
        namaPemohon: namaPemohon.trim(),
        nikPemohon: cleanNik,
        jenisKelamin: jenisKelamin as 'Laki-laki' | 'Perempuan',
        tempatLahir: tempatLahir.trim(),
        tanggalLahir,
        tempatTanggalLahir: `${tempatLahir.trim()}, ${formatDateDDMMYYYY(tanggalLahir)}`,
        kewarganegaraan: kewarganegaraan.trim() || 'Indonesia',
        agama,
        pekerjaan: pekerjaan.trim(),
        alamat: alamatKtp.trim(),
        lingkungan: toRomanLingkungan(numLing),
        nomorLingkungan: numLing,
        nomorSuratPengantar: nomorPengantar.trim(),
        tanggalSuratPengantar: tanggalSuratPengantar || undefined,
        noWhatsapp: noWhatsapp.trim(),
        namaPemilikPernyataan: namaPemilikPernyataan.trim() || undefined,
        tanggalPernyataan: tanggalPernyataan || undefined,
        jenisUsaha: jenisUsaha.trim() || undefined,
        alamatUsaha: alamatUsaha.trim() || undefined,
        alamatDomisili: alamatDomisili.trim() || undefined,
        penghasilanPerBulan: penghasilanPerBulan.trim() || undefined,
        jumlahTanggungan:
          selectedJenisId === 'penghasilan' && jumlahTanggungan !== ''
            ? Number(jumlahTanggungan)
            : undefined,
        keteranganTambahan: isCustomJenis ? keteranganTambahan.trim() || undefined : undefined,
        tujuanPermohonan: tujuanPermohonan.trim(),
        customFields: Object.keys(customFields).length > 0 ? { ...customFields } : undefined,
        fotoKK: attachments.kk.dataUrl,
        fotoKTP: attachments.ktp.dataUrl,
        fotoPengantar: attachments.pengantar.dataUrl,
        fotoPBB: attachments.pbb.dataUrl,
        fotoPernyataan: attachments.pernyataan?.dataUrl,
        attachmentNames,
      });

      setSubmittedSurat(created);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setFormError(err?.message || 'Terjadi kesalahan saat mengirim permohonan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setSubmittedSurat(null);
    setStep(1);
    setNikPemohon('');
    setNamaPemohon('');
    setTempatLahir('');
    setTanggalLahir('');
    setJenisKelamin('');
    setAgama('');
    setPekerjaan('');
    setNoWhatsapp('');
    setNomorLingkungan('');
    setAlamatKtp('');
    setSelectedJenisId('');
    setNomorPengantar('');
    setTanggalSuratPengantar('');
    setTujuanPermohonan('');
    setJenisUsaha('');
    setAlamatUsaha('');
    setNamaPemilikPernyataan('');
    setTanggalPernyataan('');
    setAlamatDomisili('');
    setPenghasilanPerBulan('');
    setJumlahTanggungan('');
    setKeteranganTambahan('');
    setCustomFields({});
    setAttachments({});
    setPdpAgreed(false);
    setFormError('');
  };

  if (submittedSurat) {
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
                Permohonan Surat Berhasil Dikirim
              </h1>
              <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
                Simpan nomor tiket berikut beserta 4 digit terakhir NIK Anda untuk melacak progres surat.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-6 items-center bg-slate-50 rounded-2xl border border-[#E2E8F0] p-5">
            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold text-[#64748B]">Nomor Tiket Permohonan</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-display text-2xl font-extrabold text-[#0F766E] tabular-nums">
                    {submittedSurat.id}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(submittedSurat.id);
                      setCopiedTicket(true);
                      setTimeout(() => setCopiedTicket(false), 2000);
                    }}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedTicket ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedTicket ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-[#64748B]">Jenis Surat</dt>
                  <dd className="font-semibold text-[#0F172A]">{submittedSurat.namaJenisSurat}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Wilayah</dt>
                  <dd className="font-semibold text-[#0F172A]">
                    {toRomanLingkungan(submittedSurat.nomorLingkungan)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Tanggal Pengajuan</dt>
                  <dd className="font-semibold text-[#0F172A]">
                    {formatDateDDMMYYYY(submittedSurat.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Status Saat Ini</dt>
                  <dd className="font-semibold text-[#0284C7]">{submittedSurat.status}</dd>
                </div>
              </dl>
            </div>

            <div className="bg-white p-3 rounded-xl border border-[#E2E8F0] flex flex-col items-center gap-1.5 mx-auto">
              <QRCode
                value={`${submittedSurat.id}|${shareTrackUrl}`}
                size={108}
                level="M"
                fgColor="#0F172A"
                bgColor="#FFFFFF"
              />
              <span className="text-[11px] font-medium text-[#64748B]">Bukti Tiket Digital</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Ajukan Surat Lainnya
            </button>
            <button
              type="button"
              onClick={() => onGoToTrack(submittedSurat.id)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Cek Status Permohonan</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const ATTACHMENT_SLOTS: {
    key: AttachmentSlotKey;
    label: string;
    hint: string;
    required: boolean;
  }[] = [
    {
      key: 'kk',
      label: 'Kartu Keluarga (KK)',
      hint: 'Foto jelas atau scan PDF KK terbaru. Maks. 2 MB.',
      required: true,
    },
    {
      key: 'ktp',
      label: 'KTP Pemohon',
      hint: 'Foto/scan PDF KTP pemohon yang masih berlaku. Maks. 2 MB.',
      required: true,
    },
    {
      key: 'pengantar',
      label: 'Surat Pengantar Kepala Lingkungan',
      hint: 'Foto/scan PDF pengantar asli yang sudah ditandatangani & dicap Kepling. Maks. 2 MB.',
      required: true,
    },
    {
      key: 'pbb',
      label: 'Bukti Lunas PBB Tahun Berjalan',
      hint: 'Foto/scan PDF STTS/bukti lunas PBB terbaru. Maks. 2 MB.',
      required: true,
    },
  ];

  if (requiresBerkas5 || isCustomJenis) {
    ATTACHMENT_SLOTS.push({
      key: 'pernyataan',
      label:
        selectedJenisId === 'penghasilan'
          ? 'Surat Pernyataan Penghasilan (Bermaterai)'
          : 'Berkas Pendukung Tambahan',
      hint: 'Foto/scan PDF surat pernyataan atau dokumen pendukung terkait. Maks. 2 MB.',
      required: requiresBerkas5,
    });
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToHome}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#E2E8F0] text-slate-700 text-xs font-semibold cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Beranda</span>
        </button>

        <span className="text-xs font-semibold text-[#64748B] tabular-nums">
          Langkah {step} dari 3
        </span>
      </div>

      {/* Stepper Header Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-5 sm:p-6 space-y-5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
            Surat Keterangan
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-1">
            Lengkapi data secara bertahap agar verifikasi Kepala Lingkungan dan Kelurahan berjalan cepat.
          </p>
        </div>

        {/* 3-Step Indicator */}
        <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { num: 1, title: 'Pilih Jenis Surat', icon: FileText },
            { num: 2, title: 'Data Diri Pemohon', icon: User },
            { num: 3, title: 'Unggah Berkas & Persetujuan', icon: Paperclip },
          ].map((item) => {
            const Icon = item.icon;
            const isActive = step === item.num;
            const isDone = step > item.num;
            return (
              <li
                key={item.num}
                className={`p-3 rounded-xl border flex items-center gap-3 transition-colors ${
                  isActive
                    ? 'bg-teal-50/80 border-[#0F766E] text-[#0F766E]'
                    : isDone
                    ? 'bg-emerald-50/70 border-emerald-200 text-[#16A34A]'
                    : 'bg-slate-50 border-[#E2E8F0] text-[#64748B]'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : isDone
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-white border border-slate-300 text-slate-500'
                  }`}
                >
                  {isDone ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                    Langkah {item.num}
                  </p>
                  <p className="text-xs font-bold truncate text-slate-900">{item.title}</p>
                </div>
              </li>
            );
          })}
        </ol>

        {formError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* STEP 1: PILIH JENIS SURAT, IDENTITAS RINGKAS & PENGANTAR KEPLING */}
          {step === 1 && (
            <div className="space-y-4">
              {/* 1) Jenis Surat Keterangan * */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Jenis Surat Keterangan <span className="text-[#DC2626]">*</span>
                </label>
                <select
                  value={selectedJenisId}
                  onChange={(e) => setSelectedJenisId(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 cursor-pointer"
                >
                  <option value="">-- Pilih Jenis Surat --</option>
                  {jenisSuratList.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nama}
                    </option>
                  ))}
                </select>
              </div>

              {selectedJenis && (() => {
                const masterSyarat = Array.isArray(selectedJenis.syaratBerkas)
                  ? selectedJenis.syaratBerkas
                      .map((s) => String(s || '').trim())
                      .filter(Boolean)
                  : [];
                const syaratList =
                  masterSyarat.length > 0
                    ? masterSyarat
                    : FALLBACK_SYARAT_BERKAS[selectedJenis.id] || [
                        'Foto KK',
                        'Foto KTP Pemohon',
                        'Foto Surat Pengantar Kepling',
                        'Foto Bukti Lunas PBB tahun berjalan',
                      ];

                return (
                  <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 text-xs text-slate-700 space-y-2.5">
                    <div className="space-y-1">
                      <p className="font-bold text-[#0F766E]">{selectedJenis.nama}</p>
                      {selectedJenis.deskripsi && (
                        <p className="text-slate-600 leading-relaxed">{selectedJenis.deskripsi}</p>
                      )}
                      {selectedJenis.ketentuanPengisian && (
                        <p className="text-slate-600 leading-relaxed">
                          {selectedJenis.ketentuanPengisian}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-teal-200/70 space-y-1.5">
                      <p className="font-bold text-slate-800">
                        Syarat Berkas yang Perlu Disiapkan:
                      </p>
                      <ul className="space-y-1">
                        {syaratList.map((syarat, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-slate-700">
                            <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                            <span>{syarat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <p className="pt-2 border-t border-teal-200/70 text-[11px] font-medium text-[#0F766E] leading-relaxed">
                      Maks. 2 MB (JPG/PNG/WebP/PDF) • Estimasi SLA: maks. 1 hari kerja setelah lengkap &amp; divalidasi Kepling
                    </p>
                  </div>
                );
              })()}

              {/* 2) Wilayah Lingkungan * */}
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

              {/* 3) Nama Lengkap Sesuai KTP * */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Nama Lengkap Sesuai KTP <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={namaPemohon}
                  onChange={(e) => setNamaPemohon(e.target.value)}
                  placeholder="Masukkan nama lengkap"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              {/* 4) Alamat Lengkap Sesuai KTP * */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Alamat Lengkap Sesuai KTP <span className="text-[#DC2626]">*</span>
                </label>
                <textarea
                  rows={2}
                  value={alamatKtp}
                  onChange={(e) => setAlamatKtp(e.target.value)}
                  placeholder="Masukkan jalan, nomor rumah, dan gang sesuai KTP"
                  required
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              {/* 5) Tujuan / Keperluan Permohonan Surat * (+ field dinamis sesuai jenis surat) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Tujuan / Keperluan Permohonan Surat <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={tujuanPermohonan}
                  onChange={(e) => setTujuanPermohonan(e.target.value)}
                  placeholder="Keperluan pengajuan surat (misal: Administrasi Bank / Beasiswa)"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              {selectedJenisId === 'domisili_usaha' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Nama / Jenis Usaha <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="text"
                      value={jenisUsaha}
                      onChange={(e) => setJenisUsaha(e.target.value)}
                      placeholder="Bidang usaha atau nama toko"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Alamat Lokasi Usaha <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="text"
                      value={alamatUsaha}
                      onChange={(e) => setAlamatUsaha(e.target.value)}
                      placeholder="Alamat lengkap tempat usaha"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                    />
                  </div>
                </div>
              )}

              {selectedJenisId === 'domisili_diri' && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Alamat Domisili Saat Ini <span className="text-[#DC2626]">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={alamatDomisili}
                    onChange={(e) => setAlamatDomisili(e.target.value)}
                    placeholder="Alamat tempat tinggal saat ini di Kelurahan Mangga"
                    required
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>
              )}

              {selectedJenisId === 'penghasilan' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Penghasilan Per Bulan <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="text"
                      value={penghasilanPerBulan}
                      onChange={(e) => setPenghasilanPerBulan(e.target.value)}
                      placeholder="Nominal penghasilan (misal: Rp 2.500.000)"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Jumlah Tanggungan Keluarga <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={jumlahTanggungan}
                      onChange={(e) => setJumlahTanggungan(e.target.value)}
                      placeholder="Jumlah anggota keluarga tanggungan"
                      required
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Nama Pembuat Pernyataan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={namaPemilikPernyataan}
                      onChange={(e) => setNamaPemilikPernyataan(e.target.value)}
                      placeholder="Kosongkan jika sama dengan pemohon"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Tanggal Surat Pernyataan (DD/MM/YYYY)
                    </label>
                    <input
                      type="date"
                      value={tanggalPernyataan}
                      onChange={(e) => setTanggalPernyataan(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                    />
                  </div>
                </div>
              )}

              {activeTemplateMapping?.citizenFormFields &&
                activeTemplateMapping.citizenFormFields.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    {activeTemplateMapping.citizenFormFields.map((cf) => (
                      <div key={cf.placeholder} className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-700 block">
                          {cf.label} {cf.required && <span className="text-[#DC2626]">*</span>}
                        </label>
                        <input
                          type="text"
                          value={customFields[cf.placeholder] || ''}
                          onChange={(e) =>
                            setCustomFields((prev) => ({
                              ...prev,
                              [cf.placeholder]: e.target.value,
                            }))
                          }
                          required={Boolean(cf.required)}
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                        />
                      </div>
                    ))}
                  </div>
                )}

              {isCustomJenis && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Keterangan Tambahan
                  </label>
                  <textarea
                    rows={2}
                    value={keteranganTambahan}
                    onChange={(e) => setKeteranganTambahan(e.target.value)}
                    placeholder="Uraian tambahan sesuai kebutuhan surat"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>
              )}

              {/* 6) Nomor Surat Pengantar Kepling * & Tanggal Surat Pengantar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Nomor Surat Pengantar Kepling <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={nomorPengantar}
                    onChange={(e) => setNomorPengantar(e.target.value)}
                    placeholder="Nomor dari surat pengantar Kepling"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Tanggal Surat Pengantar (DD/MM/YYYY)
                  </label>
                  <input
                    type="date"
                    value={tanggalSuratPengantar}
                    onChange={(e) => setTanggalSuratPengantar(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                  {tanggalSuratPengantar && (
                    <p className="text-[11px] text-[#64748B]">
                      Format tampil: {formatDateDDMMYYYY(tanggalSuratPengantar)}
                    </p>
                  )}
                </div>
              </div>

              {/* Kotak & Tombol Hubungi Kepling [Romawi] via WA (Tepat di bawah Nomor Pengantar) */}
              {!nomorPengantar.trim() && (() => {
                const selectedKontak = nomorLingkungan
                  ? KONTAK_WA_KEPLING[Number(nomorLingkungan)]
                  : undefined;

                if (!selectedKontak) {
                  return (
                    <p className="text-[11px] text-[#64748B] flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                      <span>
                        Belum memiliki Nomor Surat Pengantar? Pilih Wilayah Lingkungan di atas agar tombol WhatsApp Kepala Lingkungan tampil otomatis.
                      </span>
                    </p>
                  );
                }

                const romawi = selectedKontak.romawi;
                const namaLengkap = namaPemohon;
                const alamatLengkap = alamatKtp;
                const jenisSuratLabel = selectedJenis?.nama || '(pilih jenis surat)';
                const keperluan = tujuanPermohonan;
                const pesan = [
                  `Halo Bapak/Ibu Kepala Lingkungan ${romawi} Kelurahan Mangga,`,
                  ``,
                  `Saya warga Lingkungan ${romawi} ingin memohon Surat/Nomor Pengantar Kepala Lingkungan untuk melanjutkan pengajuan surat melalui SI-MANGGA:`,
                  `- Nama Lengkap: ${namaLengkap.trim() || '(tulis nama sesuai KTP)'}`,
                  `- Alamat: ${alamatLengkap.trim() || '(tulis jalan & nomor rumah)'}`,
                  `- Jenis Surat: ${jenisSuratLabel}`,
                  `- Keperluan: ${keperluan.trim() || '(tulis keperluan Anda)'}`,
                  ``,
                  `Mohon arahan dan konfirmasinya. Terima kasih.`,
                ].join('\n');
                const waHref = `https://wa.me/${selectedKontak.wa}?text=${encodeURIComponent(
                  pesan
                )}`;

                return (
                  <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-emerald-950">
                          Belum punya Nomor Surat Pengantar Kepling?
                        </p>
                        <p className="text-[11px] text-emerald-800 leading-relaxed">
                          Hubungi langsung Kepala Lingkungan {romawi} via WhatsApp — Nama, Alamat, Jenis Surat, dan Keperluan yang Anda isi di atas sudah otomatis masuk ke pesan.
                        </p>
                      </div>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>Hubungi Kepling {romawi} via WA</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    </div>
                    <p className="pt-2 border-t border-emerald-200/70 text-[11px] text-emerald-900/90 leading-relaxed">
                      Belum direspon dalam 1×24 jam?{' '}
                      <a
                        href="/pengaduan"
                        className="font-bold text-[#0F766E] hover:underline"
                      >
                        Laporkan di Layanan Pengaduan →
                      </a>{' '}
                      atau datang langsung ke Kantor Kelurahan Mangga (Senin–Jumat, 08.00–16.30 WIB).
                    </p>
                  </div>
                );
              })()}
            </div>
          )}

          {/* STEP 2: DATA DIRI PELENGKAP PEMOHON */}
          {step === 2 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  NIK (16 Digit) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={16}
                  value={nikPemohon}
                  onChange={(e) => setNikPemohon(e.target.value.replace(/\D/g, '').slice(0, 16))}
                  placeholder="Masukkan 16 digit NIK sesuai KTP"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Tempat Lahir <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={tempatLahir}
                  onChange={(e) => setTempatLahir(e.target.value)}
                  placeholder="Kota atau kabupaten lahir"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Tanggal Lahir (DD/MM/YYYY) <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="date"
                  value={tanggalLahir}
                  onChange={(e) => setTanggalLahir(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
                {tanggalLahir && (
                  <p className="text-[11px] text-[#64748B]">
                    Format tampil: {formatDateDDMMYYYY(tanggalLahir)}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Jenis Kelamin <span className="text-[#DC2626]">*</span>
                </label>
                <select
                  value={jenisKelamin}
                  onChange={(e) => setJenisKelamin(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 cursor-pointer"
                >
                  <option value="">-- Pilih Jenis Kelamin --</option>
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Agama <span className="text-[#DC2626]">*</span>
                </label>
                <select
                  value={agama}
                  onChange={(e) => setAgama(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 cursor-pointer"
                >
                  <option value="">-- Pilih Agama --</option>
                  <option value="Islam">Islam</option>
                  <option value="Kristen Protestan">Kristen Protestan</option>
                  <option value="Katolik">Katolik</option>
                  <option value="Hindu">Hindu</option>
                  <option value="Buddha">Buddha</option>
                  <option value="Konghucu">Konghucu</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Pekerjaan <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={pekerjaan}
                  onChange={(e) => setPekerjaan(e.target.value)}
                  placeholder="Masukkan pekerjaan saat ini"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Kewarganegaraan <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={kewarganegaraan}
                  onChange={(e) => setKewarganegaraan(e.target.value)}
                  placeholder="Indonesia"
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
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>
            </div>
          )}

          {/* STEP 3: UNGGAH BERKAS & PERSETUJUAN UU PDP */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-[#E2E8F0] text-xs text-slate-700 flex items-center justify-between flex-wrap gap-2">
                <span>
                  Format berkas diterima: <strong>Gambar (JPG/PNG)</strong> atau <strong>PDF</strong>.
                </span>
                <span className="font-semibold text-[#0F766E]">Batas maksimal: 2 MB / berkas</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {ATTACHMENT_SLOTS.map((slot) => {
                  const uploaded = attachments[slot.key];
                  const isBusy = processingSlot === slot.key;
                  const inputId = `upload-surat-${slot.key}`;
                  return (
                    <div
                      key={slot.key}
                      className={`p-4 rounded-xl border space-y-2.5 ${
                        uploaded
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-white border-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <label
                            htmlFor={inputId}
                            className="text-xs font-bold text-[#0F172A] block"
                          >
                            {slot.label}{' '}
                            {slot.required && <span className="text-[#DC2626]">*</span>}
                          </label>
                          <p className="text-[11px] text-[#64748B] mt-0.5">{slot.hint}</p>
                        </div>
                      </div>

                      <input
                        id={inputId}
                        type="file"
                        accept="image/*,application/pdf"
                        required={slot.required && !uploaded}
                        onChange={(e) => handleFileChange(slot.key, e)}
                        className="sr-only"
                      />

                      <label
                        htmlFor={inputId}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                            <span>Memproses berkas...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4 text-[#0F766E]" />
                            <span>{uploaded ? 'Ganti Berkas' : 'Pilih Foto / PDF'}</span>
                          </>
                        )}
                      </label>

                      {uploaded && (
                        <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-emerald-200 text-xs">
                          <span className="truncate font-medium text-slate-800">
                            {uploaded.fileName}
                          </span>
                          <span className="text-[11px] font-semibold text-[#16A34A] shrink-0 tabular-nums">
                            {uploaded.sizeLabel}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Mandatory UU PDP Consent */}
              <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={pdpAgreed}
                    onChange={(e) => setPdpAgreed(e.target.checked)}
                    required
                    className="w-4 h-4 mt-0.5 accent-[#0F766E] rounded border-slate-300 cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    Saya menyetujui pemrosesan data pribadi dan dokumen persyaratan yang saya unggah untuk keperluan verifikasi dan penerbitan surat resmi Kelurahan Mangga sesuai{' '}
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
                <p className="text-[11px] text-[#64748B] flex items-center gap-1.5 pl-7">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  <span>Data dilindungi dan hanya diakses oleh aparatur berwenang.</span>
                </p>
              </div>
            </div>
          )}

          {/* Step Navigation Controls */}
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setStep((prev) => (prev === 3 ? 2 : 1));
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Sebelumnya</span>
              </button>
            ) : (
              <div />
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <span>Lanjut ke Langkah {step + 1}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={isSubmitting || processingSlot !== null}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Mengirim Permohonan...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Kirim Permohonan Surat</span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
