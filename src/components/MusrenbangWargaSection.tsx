/**
 * MusrenbangWargaSection.tsx
 * Tampilan Publik Warga (Akses Terbuka) untuk Usulan Musrenbang Kelurahan Mangga Tahun 2027.
 * Pengaturan Webhook / Tautan Google Sheets dan arsip Google Drive hanya tersedia
 * di Dashboard Pelayanan Publik (Superadmin / Aparatur), tidak ditampilkan ke warga.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Building2,
  ClipboardList,
  TableProperties,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Navigation,
  ExternalLink,
  Upload,
  Trash2,
  Search,
  Copy,
  Check,
  ChevronRight,
  ChevronLeft,
  X,
  Loader2,
  Image as ImageIcon,
  Send,
  Lock,
  Download,
  Printer,
} from 'lucide-react';
import {
  BidangUsulanMusrenbang,
  MusrenbangPhotoItem,
  UnsurPengusulMusrenbang,
  UrgensiMusrenbang,
  UsulanMusrenbangItem,
} from '../types';
import {
  BIDANG_USULAN_OPTIONS,
  LINGKUNGAN_ROMAWI_LIST,
  MusrenbangLockStatus,
  UNSUR_PENGUSUL_OPTIONS,
  URGENSI_OPTIONS,
  buildGoogleMapsLink,
  exportMusrenbangPublicCsv,
  fetchAllMusrenbangItems,
  fetchMusrenbangLockStatus,
  getMusrenbangItems,
  getMusrenbangLockStatus,
  printMusrenbangPublicRekap,
  submitMusrenbangProposal,
  subscribeMusrenbangLockStatus,
} from '../lib/musrenbangService';
import { compressImageFile } from '../lib/imageCompressor';
import { formatDateDDMMYYYY, maskName } from '../lib/civicFormatters';

type PublicMusrenbangTab = 'ajukan' | 'daftar';
type FormStep = 1 | 2 | 3;

export const MusrenbangWargaSection: React.FC = () => {
  const [lockStatus, setLockStatus] = useState<MusrenbangLockStatus>(() =>
    getMusrenbangLockStatus()
  );
  const [subTab, setSubTab] = useState<PublicMusrenbangTab>(() =>
    getMusrenbangLockStatus().isLocked ? 'daftar' : 'ajukan'
  );
  const hasManualTabSwitchRef = useRef(false);
  const [items, setItems] = useState<UsulanMusrenbangItem[]>(() => getMusrenbangItems());
  const [isLoadingList, setIsLoadingList] = useState(false);

  // -----------------------------------------------------------------
  // FORM 3-LANGKAH STATE (TANPA NOMOR HP / WHATSAPP)
  // -----------------------------------------------------------------
  const [step, setStep] = useState<FormStep>(1);

  // Bagian 1: Identitas Pengusul
  const [namaPengusul, setNamaPengusul] = useState('');
  const [alamatDomisili, setAlamatDomisili] = useState('');
  const [lingkungan, setLingkungan] = useState('');
  const [unsurPengusul, setUnsurPengusul] = useState<UnsurPengusulMusrenbang | ''>('');
  const [unsurLainnyaDetail, setUnsurLainnyaDetail] = useState('');

  // Bagian 2: Detail Usulan Kegiatan
  const [bidangUsulan, setBidangUsulan] = useState<BidangUsulanMusrenbang | ''>('');
  const [judulUsulan, setJudulUsulan] = useState('');
  const [permasalahan, setPermasalahan] = useState('');
  const [lokasiSpesifik, setLokasiSpesifik] = useState('');
  const [koordinatGps, setKoordinatGps] = useState('');
  const [volumeKegiatan, setVolumeKegiatan] = useState('');
  const [penerimaManfaat, setPenerimaManfaat] = useState('');
  const [tingkatUrgensi, setTingkatUrgensi] = useState<UrgensiMusrenbang | ''>('');
  const [perkiraanAnggaran, setPerkiraanAnggaran] = useState('');

  // Bagian 3: Dokumentasi & Catatan
  const [fotoKondisi, setFotoKondisi] = useState<MusrenbangPhotoItem[]>([]);
  const [catatanTambahan, setCatatanTambahan] = useState('');

  // Inline Errors & Status
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [stepErrorBanner, setStepErrorBanner] = useState<string>('');
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [photoErrorMsg, setPhotoErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Post-submit Confirmation Modal
  const [submittedModalItem, setSubmittedModalItem] = useState<UsulanMusrenbangItem | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  // Rekap Publik (Read-Only, tanpa hapus & tanpa tautan webhook)
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLingkungan, setFilterLingkungan] = useState<string>('all');
  const [filterUrgensi, setFilterUrgensi] = useState<string>('all');
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; caption: string } | null>(null);

  const formTopRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoadingList(true);
    const applyLockStatus = (st: MusrenbangLockStatus) => {
      if (!active) return;
      setLockStatus(st);
      if (!hasManualTabSwitchRef.current) {
        setSubTab(st.isLocked ? 'daftar' : 'ajukan');
      }
    };
    fetchMusrenbangLockStatus().then(applyLockStatus);
    const unsubLock = subscribeMusrenbangLockStatus(applyLockStatus);
    fetchAllMusrenbangItems()
      .then((loaded) => {
        if (active) setItems(loaded);
      })
      .finally(() => {
        if (active) setIsLoadingList(false);
      });
    return () => {
      active = false;
      unsubLock();
    };
  }, []);

  const clearError = (key: string) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (stepErrorBanner) setStepErrorBanner('');
  };

  const validateStep1 = (): boolean => {
    const errors: Record<string, string> = {};
    if (!namaPengusul.trim()) errors.namaPengusul = 'Nama lengkap pengusul wajib diisi.';
    if (!alamatDomisili.trim()) errors.alamatDomisili = 'Alamat lengkap domisili wajib diisi.';
    if (!lingkungan) errors.lingkungan = 'Pilih Lingkungan I sampai Lingkungan XXIV.';
    if (!unsurPengusul) {
      errors.unsurPengusul = 'Pilih salah satu unsur atau perwakilan pengusul.';
    } else if (unsurPengusul === 'Lainnya' && !unsurLainnyaDetail.trim()) {
      errors.unsurLainnyaDetail = 'Sebutkan keterangan unsur pengusul lainnya.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setStepErrorBanner(
        'Lengkapi seluruh kolom wajib pada Langkah 1 (Identitas Pengusul) sebelum melanjutkan.'
      );
      return false;
    }
    setStepErrorBanner('');
    return true;
  };

  const validateStep2 = (): boolean => {
    const errors: Record<string, string> = {};
    if (!bidangUsulan) errors.bidangUsulan = 'Bidang usulan kegiatan wajib dipilih.';
    if (!judulUsulan.trim()) errors.judulUsulan = 'Nama / judul usulan kegiatan wajib diisi.';
    if (!permasalahan.trim()) errors.permasalahan = 'Permasalahan / alasan pengusulan wajib diisi.';
    if (!lokasiSpesifik.trim()) errors.lokasiSpesifik = 'Lokasi spesifik usulan wajib diisi.';
    if (!koordinatGps.trim()) {
      errors.koordinatGps = 'Koordinat Google Maps wajib diisi atau diambil melalui tombol GPS.';
    }
    if (!volumeKegiatan.trim()) {
      errors.volumeKegiatan = 'Perkiraan volume / ukuran kegiatan wajib diisi.';
    }
    if (!penerimaManfaat.trim()) {
      errors.penerimaManfaat = 'Perkiraan penerima manfaat wajib diisi.';
    }
    if (!tingkatUrgensi) {
      errors.tingkatUrgensi = 'Pilih tingkat urgensi atau prioritas kegiatan.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setStepErrorBanner(
        'Lengkapi seluruh kolom wajib pada Langkah 2 (Detail Usulan Kegiatan) sebelum melanjutkan.'
      );
      return false;
    }
    setStepErrorBanner('');
    return true;
  };

  const handleNextStep = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (step === 2 && validateStep2()) {
      setStep(3);
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handlePrevStep = () => {
    setStepErrorBanner('');
    setFieldErrors({});
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleJumpToStep = (target: FormStep) => {
    if (target < step) {
      setStepErrorBanner('');
      setFieldErrors({});
      setStep(target);
      return;
    }
    if (target === 2 && step === 1 && validateStep1()) {
      setStep(2);
    } else if (target === 3) {
      if (step === 1 && validateStep1()) {
        if (validateStep2()) setStep(3);
        else setStep(2);
      } else if (step === 2 && validateStep2()) {
        setStep(3);
      }
    }
  };

  const handleGetCurrentGps = () => {
    setGpsStatusMsg(null);
    if (!navigator.geolocation) {
      setGpsStatusMsg({
        type: 'error',
        text: 'Perangkat atau browser ini tidak mendukung layanan GPS. Masukkan koordinat secara manual.',
      });
      return;
    }

    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const formatted = `${lat}, ${lng}`;
        setKoordinatGps(formatted);
        clearError('koordinatGps');
        setGpsStatusMsg({
          type: 'success',
          text: `Koordinat GPS berhasil diambil (${formatted}).`,
        });
        setIsLocatingGps(false);
      },
      (err) => {
        let msg = 'Gagal mengambil lokasi GPS. Pastikan izin lokasi diaktifkan.';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'Izin akses lokasi ditolak browser. Aktifkan izin lokasi atau isi koordinat manual.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'Waktu pencarian sinyal GPS habis. Coba lagi atau ketik koordinat manual.';
        }
        setGpsStatusMsg({ type: 'error', text: msg });
        setIsLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setPhotoErrorMsg('');
    const remainingSlots = 3 - fotoKondisi.length;
    if (remainingSlots <= 0) {
      setPhotoErrorMsg('Maksimal 3 foto kondisi lapangan yang dapat dilampirkan.');
      e.target.value = '';
      return;
    }

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    const skippedCount = files.length - selectedFiles.length;

    setIsCompressingPhoto(true);
    const addedPhotos: MusrenbangPhotoItem[] = [];
    let invalidTypeDetected = false;

    for (const file of selectedFiles) {
      const extOk = /\.(jpe?g|png|webp)$/i.test(file.name);
      if (!allowedTypes.includes(file.type.toLowerCase()) && !extOk) {
        invalidTypeDetected = true;
        continue;
      }

      try {
        const compressed = await compressImageFile(file, {
          maxWidth: 1024,
          maxHeight: 1024,
          quality: 0.68,
          targetMaxKb: 85,
        });
        addedPhotos.push({
          id: `mrb_foto_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          dataUrl: compressed.base64,
          fileName: file.name,
          compressedSizeKb: compressed.compressedSizeKb,
        });
      } catch {
        setPhotoErrorMsg('Salah satu file gagal diproses. Pastikan format JPG, PNG, atau WEBP.');
      }
    }

    if (addedPhotos.length > 0) {
      setFotoKondisi((prev) => [...prev, ...addedPhotos].slice(0, 3));
    }
    if (invalidTypeDetected) {
      setPhotoErrorMsg('Hanya file gambar berformat JPG, PNG, atau WEBP yang diperbolehkan.');
    } else if (skippedCount > 0) {
      setPhotoErrorMsg(`Maksimal 3 foto. ${skippedCount} foto tambahan dilewati.`);
    }

    setIsCompressingPhoto(false);
    e.target.value = '';
  };

  const handleRemovePhoto = (photoId: string) => {
    setFotoKondisi((prev) => prev.filter((p) => p.id !== photoId));
    setPhotoErrorMsg('');
  };

  const resetForm = () => {
    setStep(1);
    setNamaPengusul('');
    setAlamatDomisili('');
    setLingkungan('');
    setUnsurPengusul('');
    setUnsurLainnyaDetail('');
    setBidangUsulan('');
    setJudulUsulan('');
    setPermasalahan('');
    setLokasiSpesifik('');
    setKoordinatGps('');
    setVolumeKegiatan('');
    setPenerimaManfaat('');
    setTingkatUrgensi('');
    setPerkiraanAnggaran('');
    setFotoKondisi([]);
    setCatatanTambahan('');
    setFieldErrors({});
    setStepErrorBanner('');
    setGpsStatusMsg(null);
    setPhotoErrorMsg('');
  };

  const handleSubmitFinal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }

    setIsSubmitting(true);
    setStepErrorBanner('');

    try {
      const result = await submitMusrenbangProposal({
        namaPengusul: namaPengusul.trim(),
        alamatDomisili: alamatDomisili.trim(),
        lingkungan,
        unsurPengusul: unsurPengusul as UnsurPengusulMusrenbang,
        unsurLainnyaDetail:
          unsurPengusul === 'Lainnya' ? unsurLainnyaDetail.trim() : undefined,
        bidangUsulan: bidangUsulan as BidangUsulanMusrenbang,
        judulUsulan: judulUsulan.trim(),
        permasalahan: permasalahan.trim(),
        lokasiSpesifik: lokasiSpesifik.trim(),
        koordinatGps: koordinatGps.trim(),
        volumeKegiatan: volumeKegiatan.trim(),
        penerimaManfaat: penerimaManfaat.trim(),
        tingkatUrgensi: tingkatUrgensi as UrgensiMusrenbang,
        perkiraanAnggaran: perkiraanAnggaran.trim() || undefined,
        fotoKondisi: [...fotoKondisi],
        catatanTambahan: catatanTambahan.trim() || undefined,
      });

      if (!result.ok || !result.item) {
        if (result.locked) {
          setLockStatus((prev) => ({
            ...prev,
            isLocked: true,
            lockMessage: result.error || prev.lockMessage,
          }));
        }
        setStepErrorBanner(result.error || 'Gagal menyimpan usulan. Silakan coba lagi.');
        return;
      }

      setItems((prev) => [result.item!, ...prev.filter((i) => i.id !== result.item!.id)]);
      setSubmittedModalItem(result.item);
      resetForm();
    } catch (err: any) {
      setStepErrorBanner(err?.message || 'Gagal menyimpan usulan ke Cloud Firestore. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const kpiStats = useMemo(() => {
    const total = items.length;
    const sangatMendesak = items.filter((i) => i.tingkatUrgensi === 'Sangat Mendesak').length;
    const uniqueLingkungan = new Set(items.map((i) => i.lingkungan).filter(Boolean));
    return {
      total,
      sangatMendesak,
      lingkunganTerwakili: uniqueLingkungan.size,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const kw = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterLingkungan !== 'all' && item.lingkungan !== filterLingkungan) return false;
      if (filterUrgensi !== 'all' && item.tingkatUrgensi !== filterUrgensi) return false;
      if (kw) {
        const haystack = [
          item.id,
          item.judulUsulan,
          item.lokasiSpesifik,
          item.bidangUsulan,
          item.lingkungan,
          item.unsurPengusul,
          item.permasalahan,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [items, searchQuery, filterLingkungan, filterUrgensi]);

  const handleCopyTicket = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedTicket(true);
    setTimeout(() => setCopiedTicket(false), 2000);
  };

  const googleMapsPreviewUrl = buildGoogleMapsLink(koordinatGps);

  return (
    <div className="space-y-5 sm:space-y-6 animate-in fade-in duration-300">
      {/* Header Banner Resmi Civic Teal & Emas Medan */}
      <div className="bg-[#0F766E] text-white rounded-3xl p-5 sm:p-8 shadow-sm border border-[#115E59]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-200 mb-1.5">
              Musyawarah Perencanaan Pembangunan Partisipatif
            </p>
            <h2
              className="text-xl sm:text-3xl font-extrabold tracking-tight leading-snug text-white font-display"
            >
              Usulan Musrenbang<br />
              <span className="whitespace-nowrap">Kelurahan Mangga</span> Tahun 2027
            </h2>
            <p className="text-xs sm:text-sm text-teal-50/90 mt-2">
              Kecamatan Medan Tuntungan · Kota Medan
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs text-teal-50 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold border ${
                lockStatus.isLocked
                  ? 'bg-[#DC2626] text-white border-red-300/40'
                  : 'bg-[#D97706] text-white border-amber-300/40'
              }`}
            >
              {lockStatus.isLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Dikunci / Selesai</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Penerimaan Terbuka</span>
                </>
              )}
            </span>
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-200 shrink-0" />
              <span className="font-mono tabular-nums font-semibold text-white">
                {kpiStats.total} Usulan Masuk · {kpiStats.lingkunganTerwakili}/24 Lingkungan
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2 Tab Publik Warga: Ajukan Usulan & Daftar Usulan (Kontras Tinggi Saat Aktif & Nonaktif) */}
      <div className="bg-slate-100 border border-[#E2E8F0] p-1.5 rounded-2xl grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            hasManualTabSwitchRef.current = true;
            setSubTab('ajukan');
          }}
          className={`min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'ajukan'
              ? lockStatus.isLocked
                ? 'bg-slate-800 text-white shadow-sm'
                : 'bg-[#0F766E] text-white shadow-sm'
              : 'bg-transparent text-[#0F172A] hover:bg-white hover:text-[#0F766E]'
          }`}
        >
          {lockStatus.isLocked ? (
            <Lock className="w-4 h-4 shrink-0" />
          ) : (
            <ClipboardList className="w-4 h-4 shrink-0" />
          )}
          <span>{lockStatus.isLocked ? 'Pengajuan Dikunci' : 'Ajukan Usulan'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hasManualTabSwitchRef.current = true;
            setSubTab('daftar');
          }}
          className={`min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'daftar'
              ? 'bg-[#0F766E] text-white shadow-sm'
              : 'bg-transparent text-[#0F172A] hover:bg-white hover:text-[#0F766E]'
          }`}
        >
          <TableProperties className="w-4 h-4 shrink-0" />
          <span>Daftar Usulan Warga</span>
          <span
            className={`font-mono tabular-nums text-xs ${
              subTab === 'daftar' ? 'text-teal-100' : 'text-[#0F766E]'
            }`}
          >
            ({items.length})
          </span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: AJUKAN USULAN (3 LANGKAH BERTAHAP / TERKUNCI BILA SELESAI) */}
      {/* ================================================================= */}
      {subTab === 'ajukan' && lockStatus.isLocked && (
        <div className="bg-white rounded-3xl border-2 border-rose-200 p-6 sm:p-10 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <div className="max-w-xl mx-auto space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
              Musrenbang 2027 Telah Selesai
            </span>
            <h3 className="text-xl sm:text-2xl font-black text-slate-900">
              Pengajuan Usulan Musrenbang 2027 Telah Dikunci
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lockStatus.lockMessage}
            </p>
            {lockStatus.lockedAt && (
              <p className="text-xs text-slate-500 font-mono">
                Dikunci pada{' '}
                {new Date(lockStatus.lockedAt).toLocaleString('id-ID', {
                  dateStyle: 'long',
                  timeStyle: 'short',
                })}
                {lockStatus.lockedBy ? ` · Oleh ${lockStatus.lockedBy}` : ''}
              </p>
            )}
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setSubTab('daftar')}
              className="min-h-[44px] px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <TableProperties className="w-4 h-4" />
              <span>Lihat Daftar Usulan Warga ({items.length})</span>
            </button>
          </div>
        </div>
      )}

      {subTab === 'ajukan' && !lockStatus.isLocked && (
        <div
          ref={formTopRef}
          className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 shadow-sm"
        >
          <div className="mb-6 pb-5 border-b border-slate-200">
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
              {[
                { num: 1 as FormStep, title: 'Identitas Pengusul' },
                { num: 2 as FormStep, title: 'Detail Usulan' },
                { num: 3 as FormStep, title: 'Dokumentasi & Catatan' },
              ].map((s) => {
                const isActive = step === s.num;
                const isCompleted = step > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => handleJumpToStep(s.num)}
                    className={`min-h-[48px] p-2.5 sm:p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                      isActive
                        ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                        : isCompleted
                        ? 'border-teal-300 bg-teal-50/40 text-teal-900 hover:bg-teal-50'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 font-mono tabular-nums ${
                        isActive
                          ? 'bg-emerald-700 text-white'
                          : isCompleted
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {isCompleted ? <Check className="w-4 h-4" /> : s.num}
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold block text-slate-500">
                        Langkah {s.num}
                      </span>
                      <span className="text-xs sm:text-sm font-bold block truncate">
                        {s.title}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmitFinal} noValidate className="space-y-6">
            {/* LANGKAH 1 */}
            {step === 1 && (
              <div className="space-y-5 animate-in fade-in duration-200">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Bagian 1 · Identitas Pengusul
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Isi identitas pengusul dan wilayah lingkungan di Kelurahan Mangga.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="mrb-nama-pengusul"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    1. Nama Lengkap Pengusul <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="mrb-nama-pengusul"
                    type="text"
                    value={namaPengusul}
                    onChange={(e) => {
                      setNamaPengusul(e.target.value);
                      clearError('namaPengusul');
                    }}
                    placeholder="Contoh: Budi Santoso"
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.namaPengusul
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                  />
                  {fieldErrors.namaPengusul && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.namaPengusul}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-alamat-domisili"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    2. Alamat Lengkap Domisili <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="mrb-alamat-domisili"
                    rows={3}
                    value={alamatDomisili}
                    onChange={(e) => {
                      setAlamatDomisili(e.target.value);
                      clearError('alamatDomisili');
                    }}
                    placeholder="Contoh: Jl. Tembakau Raya No. 18, Perumnas Simalingkar, Kel. Mangga"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.alamatDomisili
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                  />
                  {fieldErrors.alamatDomisili && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.alamatDomisili}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-lingkungan"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    3. Lingkungan <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="mrb-lingkungan"
                    value={lingkungan}
                    onChange={(e) => {
                      setLingkungan(e.target.value);
                      clearError('lingkungan');
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-base sm:text-sm bg-white focus:outline-none focus:ring-2 ${
                      fieldErrors.lingkungan
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                  >
                    <option value="">-- Pilih Lingkungan (I – XXIV) --</option>
                    {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                      <option key={lk} value={lk}>
                        {lk}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.lingkungan && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.lingkungan}</span>
                    </p>
                  )}
                </div>

                <div>
                  <span className="block text-xs font-bold text-slate-700 mb-2">
                    4. Unsur / Perwakilan Pengusul <span className="text-rose-600">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {UNSUR_PENGUSUL_OPTIONS.map((opsi) => {
                      const selected = unsurPengusul === opsi;
                      return (
                        <label
                          key={opsi}
                          className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-colors ${
                            selected
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-semibold'
                              : 'border-slate-200 bg-white hover:border-emerald-300 text-slate-700'
                          }`}
                        >
                          <input
                            type="radio"
                            name="unsurPengusul"
                            value={opsi}
                            checked={selected}
                            onChange={() => {
                              setUnsurPengusul(opsi);
                              clearError('unsurPengusul');
                              if (opsi !== 'Lainnya') {
                                setUnsurLainnyaDetail('');
                                clearError('unsurLainnyaDetail');
                              }
                            }}
                            className="w-4 h-4 accent-emerald-700 shrink-0"
                          />
                          <span className="text-xs sm:text-sm">{opsi}</span>
                        </label>
                      );
                    })}
                  </div>
                  {fieldErrors.unsurPengusul && (
                    <p className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.unsurPengusul}</span>
                    </p>
                  )}

                  {unsurPengusul === 'Lainnya' && (
                    <div className="mt-3">
                      <label
                        htmlFor="mrb-unsur-lainnya"
                        className="block text-xs font-bold text-slate-700 mb-1.5"
                      >
                        Sebutkan Unsur / Perwakilan Lainnya{' '}
                        <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="mrb-unsur-lainnya"
                        type="text"
                        value={unsurLainnyaDetail}
                        onChange={(e) => {
                          setUnsurLainnyaDetail(e.target.value);
                          clearError('unsurLainnyaDetail');
                        }}
                        placeholder="Contoh: Pengurus BKM / Komunitas Warga"
                        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                          fieldErrors.unsurLainnyaDetail
                            ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                            : 'border-slate-300 focus:ring-emerald-600'
                        }`}
                      />
                      {fieldErrors.unsurLainnyaDetail && (
                        <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldErrors.unsurLainnyaDetail}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* LANGKAH 2 */}
            {step === 2 && (
              <div className="space-y-5 animate-in fade-in duration-200">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Bagian 2 · Detail Usulan Kegiatan
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Jelaskan bidang, lokasi spesifik, koordinat peta, volume, dan tingkat urgensi usulan.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="mrb-bidang"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    1. Bidang Usulan <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="mrb-bidang"
                    value={bidangUsulan}
                    onChange={(e) => {
                      setBidangUsulan(e.target.value as BidangUsulanMusrenbang);
                      clearError('bidangUsulan');
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-base sm:text-sm bg-white focus:outline-none focus:ring-2 ${
                      fieldErrors.bidangUsulan
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                  >
                    <option value="">-- Pilih Bidang Usulan --</option>
                    {BIDANG_USULAN_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.bidangUsulan && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.bidangUsulan}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-judul"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    2. Nama / Judul Usulan Kegiatan <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="mrb-judul"
                    type="text"
                    value={judulUsulan}
                    onChange={(e) => {
                      setJudulUsulan(e.target.value);
                      clearError('judulUsulan');
                    }}
                    placeholder="Contoh: Normalisasi dan Pemasangan U-Ditch Drainase Jl. Sawit"
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.judulUsulan
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                  />
                  {fieldErrors.judulUsulan && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.judulUsulan}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-permasalahan"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    3. Permasalahan / Alasan Pengusulan <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="mrb-permasalahan"
                    rows={3}
                    value={permasalahan}
                    onChange={(e) => {
                      setPermasalahan(e.target.value);
                      clearError('permasalahan');
                    }}
                    placeholder="Jelaskan kondisi permasalahan di lapangan dan dampak yang dirasakan warga..."
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.permasalahan
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                  />
                  {fieldErrors.permasalahan && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.permasalahan}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-lokasi"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    4. Lokasi Spesifik Usulan <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="mrb-lokasi"
                    rows={2}
                    value={lokasiSpesifik}
                    onChange={(e) => {
                      setLokasiSpesifik(e.target.value);
                      clearError('lokasiSpesifik');
                    }}
                    placeholder="Contoh: Sepanjang Jalan Sawit Raya Blok C s/d Simpang Jl. Kopi, Lingkungan V"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.lokasiSpesifik
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600'
                    }`}
                  />
                  {fieldErrors.lokasiSpesifik && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.lokasiSpesifik}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-koordinat"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    5. Koordinat Google Maps <span className="text-rose-600">*</span>
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="mrb-koordinat"
                      type="text"
                      value={koordinatGps}
                      onChange={(e) => {
                        setKoordinatGps(e.target.value);
                        clearError('koordinatGps');
                      }}
                      placeholder="Contoh: 3.516240, 98.625190"
                      className={`flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl border font-mono text-base sm:text-sm focus:outline-none focus:ring-2 ${
                        fieldErrors.koordinatGps
                          ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                          : 'border-slate-300 focus:ring-emerald-600'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleGetCurrentGps}
                      disabled={isLocatingGps}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isLocatingGps ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Navigation className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isLocatingGps ? 'Mencari GPS...' : 'Ambil GPS Saat Ini'}</span>
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    {googleMapsPreviewUrl ? (
                      <a
                        href={googleMapsPreviewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>Buka di Google Maps</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">
                        Tautan Google Maps akan aktif setelah koordinat terisi.
                      </span>
                    )}
                  </div>

                  {gpsStatusMsg && (
                    <p
                      className={`mt-1.5 text-xs font-semibold flex items-center gap-1.5 ${
                        gpsStatusMsg.type === 'success' ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {gpsStatusMsg.type === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{gpsStatusMsg.text}</span>
                    </p>
                  )}

                  {fieldErrors.koordinatGps && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.koordinatGps}</span>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="mrb-volume"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      6. Perkiraan Volume / Ukuran Kegiatan{' '}
                      <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="mrb-volume"
                      type="text"
                      value={volumeKegiatan}
                      onChange={(e) => {
                        setVolumeKegiatan(e.target.value);
                        clearError('volumeKegiatan');
                      }}
                      placeholder="Contoh: Panjang 250 m x Lebar 1,2 m"
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                        fieldErrors.volumeKegiatan
                          ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                          : 'border-slate-300 focus:ring-emerald-600'
                      }`}
                    />
                    {fieldErrors.volumeKegiatan && (
                      <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{fieldErrors.volumeKegiatan}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="mrb-manfaat"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      7. Perkiraan Penerima Manfaat <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="mrb-manfaat"
                      type="text"
                      value={penerimaManfaat}
                      onChange={(e) => {
                        setPenerimaManfaat(e.target.value);
                        clearError('penerimaManfaat');
                      }}
                      placeholder="Contoh: 140 KK / ± 520 Jiwa"
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-2 ${
                        fieldErrors.penerimaManfaat
                          ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500'
                          : 'border-slate-300 focus:ring-emerald-600'
                      }`}
                    />
                    {fieldErrors.penerimaManfaat && (
                      <p className="mt-1 text-xs font-semibold text-rose-600 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{fieldErrors.penerimaManfaat}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-bold text-slate-700 mb-2">
                    8. Tingkat Urgensi / Prioritas <span className="text-rose-600">*</span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {URGENSI_OPTIONS.map((opt) => {
                      const selected = tingkatUrgensi === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`p-3.5 rounded-xl border cursor-pointer transition-colors flex items-start gap-2.5 ${
                            selected
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 bg-white hover:border-emerald-300 text-slate-700'
                          }`}
                        >
                          <input
                            type="radio"
                            name="tingkatUrgensi"
                            value={opt.value}
                            checked={selected}
                            onChange={() => {
                              setTingkatUrgensi(opt.value);
                              clearError('tingkatUrgensi');
                            }}
                            className="w-4 h-4 mt-0.5 accent-emerald-700 shrink-0"
                          />
                          <div>
                            <span className="block text-xs sm:text-sm font-bold">{opt.value}</span>
                            <span className="block text-[11px] text-slate-500 mt-0.5 leading-snug">
                              {opt.description}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  {fieldErrors.tingkatUrgensi && (
                    <p className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.tingkatUrgensi}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-anggaran"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    9. Perkiraan Kebutuhan Anggaran{' '}
                    <span className="text-slate-400 font-normal">(Opsional)</span>
                  </label>
                  <input
                    id="mrb-anggaran"
                    type="text"
                    value={perkiraanAnggaran}
                    onChange={(e) => setPerkiraanAnggaran(e.target.value)}
                    placeholder="Contoh: Rp 150.000.000 (jika sudah ada estimasi)"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            )}

            {/* LANGKAH 3 */}
            {step === 3 && (
              <div className="space-y-5 animate-in fade-in duration-200">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Bagian 3 · Dokumentasi &amp; Catatan
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Lampirkan foto kondisi lapangan (maksimal 3 foto, otomatis dikompresi di browser).
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-bold text-slate-700">
                      1. Upload Foto Kondisi Lapangan{' '}
                      <span className="text-slate-400 font-normal">(Maks. 3 foto · JPG/PNG/WEBP)</span>
                    </label>
                    <span className="text-xs font-mono tabular-nums text-emerald-700 font-bold">
                      {fotoKondisi.length}/3 Foto
                    </span>
                  </div>

                  {fotoKondisi.length < 3 && (
                    <div className="mb-4">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        multiple
                        onChange={handleUploadPhotos}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isCompressingPhoto}
                        className="w-full min-h-[112px] border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/40 hover:bg-emerald-50/70 rounded-2xl p-5 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
                      >
                        {isCompressingPhoto ? (
                          <>
                            <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
                            <span className="text-xs font-bold text-emerald-800">
                              Mengompresi foto di browser...
                            </span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-7 h-7 text-emerald-700" />
                            <span className="text-xs sm:text-sm font-bold text-emerald-950">
                              Ketuk untuk Memilih Foto Kondisi Lapangan
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Format JPG, PNG, atau WEBP · Kompresi otomatis ringan sebelum disimpan
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {photoErrorMsg && (
                    <p className="mb-3 text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{photoErrorMsg}</span>
                    </p>
                  )}

                  {fotoKondisi.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {fotoKondisi.map((foto, idx) => (
                        <div
                          key={foto.id}
                          className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
                        >
                          <div className="relative aspect-[4/3] bg-slate-200">
                            <img
                              src={foto.dataUrl}
                              alt={`Dokumentasi lapangan ${idx + 1}`}
                              onClick={() =>
                                setPreviewPhoto({
                                  url: foto.dataUrl,
                                  caption: `Foto ${idx + 1} · ${foto.fileName}`,
                                })
                              }
                              className="w-full h-full object-cover cursor-pointer"
                            />
                          </div>
                          <div className="p-2.5 flex items-center justify-between gap-2 bg-white border-t border-slate-200">
                            <div className="min-w-0">
                              <span className="block text-[11px] font-semibold text-slate-800 truncate">
                                {foto.fileName}
                              </span>
                              <span className="block text-[10px] font-mono tabular-nums text-slate-500">
                                {foto.compressedSizeKb} KB
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemovePhoto(foto.id)}
                              className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors shrink-0 cursor-pointer"
                              aria-label={`Hapus foto ${idx + 1}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="mrb-catatan"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    2. Catatan Tambahan{' '}
                    <span className="text-slate-400 font-normal">(Opsional)</span>
                  </label>
                  <textarea
                    id="mrb-catatan"
                    rows={3}
                    value={catatanTambahan}
                    onChange={(e) => setCatatanTambahan(e.target.value)}
                    placeholder="Tambahkan keterangan pendukung seperti kesiapan lahan, hasil rembuk warga, atau informasi teknis lainnya..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 text-xs text-slate-700 space-y-1.5">
                  <div className="font-bold text-emerald-900">Ringkasan Pengajuan Usulan</div>
                  <p>
                    <span className="text-slate-500">Pengusul:</span>{' '}
                    <strong className="text-slate-900">{namaPengusul || '-'}</strong> ·{' '}
                    <span>{lingkungan || '-'}</span> ·{' '}
                    <span>
                      {unsurPengusul === 'Lainnya' && unsurLainnyaDetail
                        ? `Lainnya (${unsurLainnyaDetail})`
                        : unsurPengusul || '-'}
                    </span>
                  </p>
                  <p>
                    <span className="text-slate-500">Kegiatan:</span>{' '}
                    <strong className="text-slate-900">{judulUsulan || '-'}</strong> ·{' '}
                    <span>{bidangUsulan || '-'}</span> ·{' '}
                    <strong className="text-emerald-800">{tingkatUrgensi || '-'}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Lokasi &amp; GPS:</span>{' '}
                    <span>{lokasiSpesifik || '-'}</span> ·{' '}
                    <span className="font-mono">{koordinatGps || '-'}</span>
                  </p>
                </div>
              </div>
            )}

            {stepErrorBanner && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-50 border border-rose-300 p-3.5 text-xs font-semibold text-rose-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{stepErrorBanner}</span>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={handlePrevStep}
                  className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Kembali</span>
                </button>
              ) : (
                <div className="text-xs text-slate-400">Langkah {step} dari 3</div>
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                >
                  <span>Lanjut ke Langkah {step + 1}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressingPhoto}
                  className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-md cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting ? 'Mengirim Usulan...' : 'Kirim Usulan Musrenbang'}
                  </span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: DAFTAR USULAN WARGA (READ-ONLY PUBLIK)                     */}
      {/* ================================================================= */}
      {subTab === 'daftar' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
              <span className="text-xs font-semibold text-slate-500 block">Total Usulan</span>
              <span className="text-2xl sm:text-3xl font-black text-emerald-800 font-mono tabular-nums mt-1 block">
                {kpiStats.total}
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
              <span className="text-xs font-semibold text-slate-500 block">Sangat Mendesak</span>
              <span className="text-2xl sm:text-3xl font-black text-rose-700 font-mono tabular-nums mt-1 block">
                {kpiStats.sangatMendesak}
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
              <span className="text-xs font-semibold text-slate-500 block">
                Lingkungan Terwakili
              </span>
              <span className="text-2xl sm:text-3xl font-black text-teal-700 font-mono tabular-nums mt-1 block">
                {kpiStats.lingkunganTerwakili} / 24
              </span>
            </div>
          </div>

          {/* Filter & Header Rekap Publik (Tombol Ekspor CSV & Cetak Selalu Tampil) */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-sm space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-extrabold text-[#0F172A]">
                  Rekap Usulan Musrenbang 2027
                </h3>
                <p className="text-xs text-[#64748B]">
                  Identitas nama pengusul disamarkan pada tampilan &amp; unduhan publik sesuai UU PDP.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={filteredItems.length === 0}
                  onClick={() => exportMusrenbangPublicCsv(filteredItems)}
                  title={
                    filteredItems.length === 0
                      ? 'Belum ada data usulan'
                      : 'Unduh rekap usulan Musrenbang format CSV'
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  <span>Ekspor CSV</span>
                </button>
                <button
                  type="button"
                  disabled={filteredItems.length === 0}
                  onClick={() => printMusrenbangPublicRekap(filteredItems)}
                  title={
                    filteredItems.length === 0
                      ? 'Belum ada data usulan'
                      : 'Cetak rekap usulan Musrenbang'
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  <span>Cetak</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="relative md:col-span-5">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari tiket, judul, atau lokasi..."
                  className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div className="md:col-span-4">
                <select
                  value={filterLingkungan}
                  onChange={(e) => setFilterLingkungan(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                >
                  <option value="all">-- Pilih Semua Lingkungan (I – XXIV) --</option>
                  {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                    <option key={lk} value={lk}>
                      {lk}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={filterUrgensi}
                  onChange={(e) => setFilterUrgensi(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                >
                  <option value="all">-- Pilih Semua Urgensi --</option>
                  <option value="Sangat Mendesak">Sangat Mendesak</option>
                  <option value="Mendesak">Mendesak</option>
                  <option value="Cukup Mendesak">Cukup Mendesak</option>
                </select>
              </div>
            </div>
          </div>

          {isLoadingList && items.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-slate-500 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-700 mx-auto mb-2" />
              Memuat daftar usulan warga...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center">
              <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
              <h3 className="text-base font-bold text-slate-800">
                {items.length === 0
                  ? 'Belum Ada Usulan Musrenbang'
                  : 'Tidak Ada Usulan yang Cocok'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {items.length === 0
                  ? 'Jadilah warga pertama yang mengajukan usulan pembangunan Kelurahan Mangga Tahun 2027.'
                  : 'Coba ubah kata kunci pencarian atau pilih filter lingkungan lainnya.'}
              </p>
              {items.length === 0 && (
                <button
                  type="button"
                  onClick={() => setSubTab('ajukan')}
                  className="mt-4 min-h-[42px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Ajukan Usulan Sekarang
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredItems.map((item) => {
                const unsurTampil =
                  item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
                    ? `Lainnya (${item.unsurLainnyaDetail})`
                    : item.unsurPengusul;
                const mapsHref = buildGoogleMapsLink(item.koordinatGps);

                return (
                  <article
                    key={item.id}
                    className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
                  >
                    <div className="pb-3 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mb-1">
                        <span className="font-mono font-bold text-emerald-800">{item.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.lingkungan}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDateDDMMYYYY(item.createdAt)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-bold ${
                            item.tingkatUrgensi === 'Sangat Mendesak'
                              ? 'text-[#DC2626]'
                              : item.tingkatUrgensi === 'Mendesak'
                              ? 'text-[#D97706]'
                              : 'text-[#0F766E]'
                          }`}
                        >
                          {item.tingkatUrgensi}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
                        {item.judulUsulan}
                      </h3>
                      <p className="text-xs font-semibold text-[#0F766E] mt-0.5">
                        {item.bidangUsulan}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-2">
                        <div>
                          <span className="text-slate-500 block">Pengusul &amp; Unsur</span>
                          <span className="font-semibold text-slate-800">
                            {maskName(item.namaPengusul)} · {unsurTampil}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Permasalahan / Alasan</span>
                          <p className="text-slate-700 leading-relaxed">{item.permasalahan}</p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <span className="text-slate-400 block">Lokasi Spesifik Usulan</span>
                          <span className="font-semibold text-slate-800">{item.lokasiSpesifik}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Koordinat Google Maps</span>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <span className="font-mono text-slate-700">{item.koordinatGps}</span>
                            {mapsHref && (
                              <a
                                href={mapsHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                <span>Buka di Google Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div>
                            <span className="text-slate-400 block">Volume / Ukuran</span>
                            <span className="font-semibold text-slate-800">
                              {item.volumeKegiatan}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Penerima Manfaat</span>
                            <span className="font-semibold text-slate-800">
                              {item.penerimaManfaat}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {item.fotoKondisi.length > 0 && (
                      <div>
                        <span className="text-xs font-bold text-slate-600 block mb-2">
                          Foto Kondisi Lapangan ({item.fotoKondisi.length})
                        </span>
                        <div className="grid grid-cols-3 gap-2.5 max-w-md">
                          {item.fotoKondisi.map((foto, idx) => (
                            <button
                              key={foto.id}
                              type="button"
                              onClick={() =>
                                setPreviewPhoto({
                                  url: foto.dataUrl,
                                  caption: `${item.id} · Foto ${idx + 1}`,
                                })
                              }
                              className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 hover:border-emerald-500 transition-colors cursor-pointer bg-slate-100"
                            >
                              <img
                                src={foto.dataUrl}
                                alt={`Foto kondisi ${idx + 1} - ${item.judulUsulan}`}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL KONFIRMASI SETELAH SUBMIT BERHASIL */}
      {submittedModalItem && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl space-y-5 animate-in fade-in duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900">Usulan Musrenbang Diterima</h3>
                  <p className="text-xs text-slate-500">
                    Usulan Anda telah tercatat untuk diteruskan ke Kelurahan Mangga.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubmittedModalItem(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
                aria-label="Tutup modal konfirmasi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-2">
              <span className="text-xs font-semibold text-emerald-800 block">
                Nomor Tiket Usulan Anda
              </span>
              <div className="flex items-center justify-center gap-2.5">
                <span className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-900 tracking-wide">
                  {submittedModalItem.id}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyTicket(submittedModalItem.id)}
                  className="p-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                  aria-label="Salin nomor tiket"
                >
                  {copiedTicket ? (
                    <Check className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="text-xs text-slate-700 bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-1.5">
              <p>
                <span className="text-slate-500">Judul Usulan:</span>{' '}
                <strong className="text-slate-900">{submittedModalItem.judulUsulan}</strong>
              </p>
              <p>
                <span className="text-slate-500">Pengusul:</span>{' '}
                <strong>{submittedModalItem.namaPengusul}</strong> ·{' '}
                <span>{submittedModalItem.lingkungan}</span>
              </p>
              <p>
                <span className="text-slate-500">Tingkat Urgensi:</span>{' '}
                <strong>{submittedModalItem.tingkatUrgensi}</strong>
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSubmittedModalItem(null);
                  setSubTab('daftar');
                }}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                Lihat Daftar Usulan
              </button>
              <button
                type="button"
                onClick={() => setSubmittedModalItem(null)}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer"
              >
                Ajukan Usulan Baru
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW FOTO ZOOM */}
      {previewPhoto && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-4 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                  {previewPhoto.caption}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Tutup pratinjau foto"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[78vh] overflow-auto flex items-center justify-center bg-slate-100 rounded-2xl">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.caption}
                className="max-w-full h-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
