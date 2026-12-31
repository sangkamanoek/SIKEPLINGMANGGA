/**
 * PortalPublikWarga.tsx
 * Portal Layanan Mandiri Warga Kelurahan Mangga:
 * - Tab 1: Permohonan Surat Keterangan Online (Domisili Usaha, Domisili Diri, Penghasilan)
 * - Tab 2: Layanan Pengaduan Masalah Lingkungan (Alamat & Kamera)
 * - Tab 3: Cek Status Pelacakan Tiket (Surat & Aduan)
 */

import React, { useState, useEffect } from 'react';
import {
  FileText,
  AlertTriangle,
  Search,
  ArrowLeft,
  Upload,
  CheckCircle2,
  Clock,
  Camera,
  Copy,
  Check,
  AlertCircle,
  FileCheck,
  Plus,
  Edit2,
  Trash2,
  FilePlus2,
} from 'lucide-react';
import QRCode from 'react-qr-code';
import { APP_LOGO_LOCAL, APP_LOGO_FALLBACK } from '../constants/branding';
import {
  PermohonanSurat,
  AduanWarga,
  KategoriAduanWarga,
  MasterJenisSurat,
  DriveTemplateMapping,
  UsulanMusrenbangItem,
} from '../types';
import {
  MASTER_JENIS_SURAT_DEFAULT,
  DEFAULT_JENIS_SURAT_IDS,
  subscribeMasterJenisSurat,
  deleteMasterJenisSurat,
  submitPermohonanSurat,
  submitAduanWarga,
  getAduanStatusMeta,
  findPermohonanByTicketOrNik,
  findAduanByTicket,
} from '../lib/layananWargaService';
import { findMusrenbangByTicket } from '../lib/musrenbangService';
import { subscribeDriveTemplateMappings } from '../lib/driveTemplateService';
import { compressImageFile } from '../lib/imageCompressor';
import { MasterPersyaratanModal } from './MasterPersyaratanModal';

interface PortalPublikWargaProps {
  onBackToHome: () => void;
  onOpenLoginInternal: () => void;
  isSuperAdmin?: boolean;
}

type TabPublic = 'persyaratan' | 'surat' | 'aduan' | 'lacak';

export const PortalPublikWarga: React.FC<PortalPublikWargaProps> = ({
  onBackToHome,
  onOpenLoginInternal,
  isSuperAdmin = false,
}) => {
  const [activeTab, setActiveTab] = useState<TabPublic>('persyaratan');
  const [expandedPersyaratan, setExpandedPersyaratan] = useState<string | null>('domisili_usaha');
  const [jenisSuratList, setJenisSuratList] = useState<MasterJenisSurat[]>(MASTER_JENIS_SURAT_DEFAULT);
  const [isMasterModalOpen, setIsMasterModalOpen] = useState(false);
  const [editingMasterSurat, setEditingMasterSurat] = useState<MasterJenisSurat | null>(null);
  const [driveMappings, setDriveMappings] = useState<Record<string, DriveTemplateMapping>>({});

  useEffect(() => {
    const unsub = subscribeMasterJenisSurat((items) => {
      setJenisSuratList(items);
    });
    const unsubMappings = subscribeDriveTemplateMappings((mappings) => {
      setDriveMappings(mappings);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
      if (typeof unsubMappings === 'function') unsubMappings();
    };
  }, []);

  // -----------------------------------------------------------------
  // FORM PERMOHONAN SURAT STATE
  // -----------------------------------------------------------------
  const [selectedJenisId, setSelectedJenisId] = useState<string>('domisili_usaha');
  const [namaPemohon, setNamaPemohon] = useState('');
  const [nikPemohon, setNikPemohon] = useState('');
  const [jenisKelamin, setJenisKelamin] = useState<'Laki-laki' | 'Perempuan' | ''>('');
  const [tempatLahir, setTempatLahir] = useState('');
  const [tanggalLahir, setTanggalLahir] = useState('');
  const [kewarganegaraan, setKewarganegaraan] = useState('');
  const [agama, setAgama] = useState('');
  const [pekerjaan, setPekerjaan] = useState('');
  const [alamatKtp, setAlamatKtp] = useState('');
  const [nomorLingkungan, setNomorLingkungan] = useState<number | ''>('');
  const [nomorPengantar, setNomorPengantar] = useState('');
  const [tanggalSuratPengantar, setTanggalSuratPengantar] = useState('');
  const [noWhatsapp, setNoWhatsapp] = useState('');

  // Dynamic Fields
  const [namaPemilikPernyataan, setNamaPemilikPernyataan] = useState('');
  const [tanggalPernyataan, setTanggalPernyataan] = useState('');
  const [jenisUsaha, setJenisUsaha] = useState('');
  const [alamatUsaha, setAlamatUsaha] = useState('');
  const [alamatDomisili, setAlamatDomisili] = useState('');
  const [penghasilanPerBulan, setPenghasilanPerBulan] = useState('');
  const [jumlahTanggungan, setJumlahTanggungan] = useState('');
  const [keteranganTambahan, setKeteranganTambahan] = useState('');
  const [tujuanPermohonan, setTujuanPermohonan] = useState('');
  const [customFields, setCustomFields] = useState<Record<string, string>>({});

  const activeTemplateMapping = driveMappings[selectedJenisId];
  const needsPhoto5Slot =
    selectedJenisId === 'penghasilan' ||
    !DEFAULT_JENIS_SURAT_IDS.has(selectedJenisId) ||
    Boolean(activeTemplateMapping?.hasPhoto5Slot);

  // Attachments State
  const [fotoKK, setFotoKK] = useState<string>('');
  const [fotoKTP, setFotoKTP] = useState<string>('');
  const [fotoPengantar, setFotoPengantar] = useState<string>('');
  const [fotoPBB, setFotoPBB] = useState<string>('');
  const [fotoPernyataan, setFotoPernyataan] = useState<string>('');
  const [compressingSlot, setCompressingSlot] = useState<string | null>(null);

  // Submission State
  const [isSubmittingSurat, setIsSubmittingSurat] = useState(false);
  const [submittedSurat, setSubmittedSurat] = useState<PermohonanSurat | null>(null);

  // -----------------------------------------------------------------
  // FORM PENGADUAN WARGA STATE
  // -----------------------------------------------------------------
  const [namaPelapor, setNamaPelapor] = useState('');
  const [noWaPelapor, setNoWaPelapor] = useState('');
  const [kategoriAduan, setKategoriAduan] = useState<KategoriAduanWarga | ''>('');
  const [lingkunganAduan, setLingkunganAduan] = useState<number | ''>('');
  const [alamatLokasiAduan, setAlamatLokasiAduan] = useState('');
  const [patokanLokasiAduan, setPatokanLokasiAduan] = useState('');
  const [waktuKejadianAduan, setWaktuKejadianAduan] = useState('');
  const [deskripsiAduan, setDeskripsiAduan] = useState('');
  const [fotoAwalAduan, setFotoAwalAduan] = useState('');
  const [isSubmittingAduan, setIsSubmittingAduan] = useState(false);
  const [submittedAduan, setSubmittedAduan] = useState<AduanWarga | null>(null);

  // -----------------------------------------------------------------
  // TAB LACAK TIKET STATE
  // -----------------------------------------------------------------
  const [searchTicketQuery, setSearchTicketQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResultSurat, setSearchResultSurat] = useState<PermohonanSurat | null>(null);
  const [searchResultAduan, setSearchResultAduan] = useState<AduanWarga | null>(null);
  const [searchResultMusrenbang, setSearchResultMusrenbang] =
    useState<UsulanMusrenbangItem | null>(null);
  const [searchNotFound, setSearchNotFound] = useState(false);
  const [hasCopied, setHasCopied] = useState(false);

  // Helper File Upload Handler with Canvas Compression
  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: 'kk' | 'ktp' | 'pengantar' | 'pbb' | 'pernyataan' | 'aduan'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setCompressingSlot(slot);
      const res = await compressImageFile(file, {
        maxWidth: 1200,
        maxHeight: 1200,
        quality: 0.72,
        targetMaxKb: 120,
      });

      if (slot === 'kk') setFotoKK(res.base64);
      else if (slot === 'ktp') setFotoKTP(res.base64);
      else if (slot === 'pengantar') setFotoPengantar(res.base64);
      else if (slot === 'pbb') setFotoPBB(res.base64);
      else if (slot === 'pernyataan') setFotoPernyataan(res.base64);
      else if (slot === 'aduan') setFotoAwalAduan(res.base64);
    } catch (err: any) {
      alert(`Gagal memproses gambar: ${err.message || 'File tidak didukung'}`);
    } finally {
      setCompressingSlot(null);
    }
  };

  // Submit Permohonan Surat
  const handleSubmitSurat = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validasi NIK 16 digit
    const cleanNik = nikPemohon.replace(/\D/g, '');
    if (cleanNik.length !== 16) {
      alert('Nomor Induk Kependudukan (NIK) harus berjumlah tepat 16 digit angka.');
      return;
    }

    // Validasi pilihan identitas wajib
    if (!jenisKelamin || !kewarganegaraan.trim() || !agama || !nomorLingkungan) {
      alert('Harap lengkapi seluruh pilihan identitas pemohon (Jenis Kelamin, Kewarganegaraan, Agama, dan Wilayah Lingkungan).');
      return;
    }

    // Validasi kelengkapan 4 berkas wajib
    if (!fotoKK || !fotoKTP || !fotoPengantar || !fotoPBB) {
      alert('Harap unggah seluruh 4 berkas lampiran wajib: Foto KK, Foto KTP, Foto Surat Pengantar Kepling, dan Foto Bukti Lunas PBB.');
      return;
    }

    // Jika surat penghasilan, wajib berkas ke-5
    if (selectedJenisId === 'penghasilan' && !fotoPernyataan) {
      alert('Khusus Surat Keterangan Penghasilan, Foto Surat Pernyataan Penghasilan wajib dilampirkan.');
      return;
    }

    const jenisObj = jenisSuratList.find((j) => j.id === selectedJenisId);
    const isCustomJenis = !DEFAULT_JENIS_SURAT_IDS.has(selectedJenisId);
    const numLingkungan = Number(nomorLingkungan);

    setIsSubmittingSurat(true);
    try {
      const permohonan = await submitPermohonanSurat({
        jenisSuratId: selectedJenisId,
        namaJenisSurat: jenisObj?.nama || 'Surat Keterangan',
        prefixNomorSurat: jenisObj?.prefixNomor || '400.12.2.1/',

        namaPemohon: namaPemohon.trim(),
        nikPemohon: cleanNik,
        jenisKelamin: jenisKelamin as 'Laki-laki' | 'Perempuan',
        tempatLahir: tempatLahir.trim(),
        tanggalLahir,
        tempatTanggalLahir: `${tempatLahir.trim()}, ${tanggalLahir}`,
        kewarganegaraan: kewarganegaraan.trim(),
        agama,
        pekerjaan: pekerjaan.trim(),
        alamat: alamatKtp.trim(),
        lingkungan: `Lingkungan ${numLingkungan}`,
        nomorLingkungan: numLingkungan,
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
        customFields:
          Object.keys(customFields).length > 0 ? { ...customFields } : undefined,

        fotoKK,
        fotoKTP,
        fotoPengantar,
        fotoPBB,
        fotoPernyataan:
          (selectedJenisId === 'penghasilan' ||
            isCustomJenis ||
            activeTemplateMapping?.hasPhoto5Slot) &&
          fotoPernyataan
            ? fotoPernyataan
            : undefined,
      });

      setSubmittedSurat(permohonan);
    } catch (err: any) {
      alert(`Terjadi kesalahan saat mengirim permohonan: ${err.message || 'Coba lagi'}`);
    } finally {
      setIsSubmittingSurat(false);
    }
  };

  // Submit Aduan Warga
  const handleSubmitAduan = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !namaPelapor.trim() ||
      !noWaPelapor.trim() ||
      !kategoriAduan ||
      !lingkunganAduan ||
      !alamatLokasiAduan.trim() ||
      !deskripsiAduan.trim()
    ) {
      alert(
        'Harap lengkapi nama pelapor, nomor WhatsApp, kategori masalah, lokasi lingkungan, alamat lokasi kejadian, dan uraian aduan.'
      );
      return;
    }

    if (!fotoAwalAduan) {
      alert('Harap lampirkan minimal 1 foto dokumentasi kondisi masalah di lapangan.');
      return;
    }

    const numLingkunganAduan = Number(lingkunganAduan);
    setIsSubmittingAduan(true);
    try {
      const aduan = await submitAduanWarga({
        namaPelapor: namaPelapor.trim(),
        noWhatsapp: noWaPelapor.trim(),
        kategori: kategoriAduan as KategoriAduanWarga,
        lingkungan: `Lingkungan ${numLingkunganAduan}`,
        nomorLingkungan: numLingkunganAduan,
        alamatLokasi: alamatLokasiAduan.trim(),
        patokanLokasi: patokanLokasiAduan.trim(),
        waktuKejadian: waktuKejadianAduan.trim(),
        deskripsi: deskripsiAduan.trim(),
        fotoAwal: fotoAwalAduan,
      });

      setSubmittedAduan(aduan);
    } catch (err: any) {
      alert(`Terjadi kesalahan saat mengirim aduan: ${err.message || 'Coba lagi'}`);
    } finally {
      setIsSubmittingAduan(false);
    }
  };

  // Search Ticket or NIK
  const handleSearchTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const queryStr = searchTicketQuery.trim();
    if (!queryStr) return;

    setIsSearching(true);
    setSearchNotFound(false);
    setSearchResultSurat(null);
    setSearchResultAduan(null);
    setSearchResultMusrenbang(null);

    try {
      if (queryStr.toUpperCase().startsWith('MRB-')) {
        const musrenbang = await findMusrenbangByTicket(queryStr);
        if (musrenbang) {
          setSearchResultMusrenbang(musrenbang);
        } else {
          setSearchNotFound(true);
        }
      } else if (queryStr.toUpperCase().startsWith('ADU-')) {
        const aduan = await findAduanByTicket(queryStr);
        if (aduan) {
          setSearchResultAduan(aduan);
        } else {
          setSearchNotFound(true);
        }
      } else {
        const surat = await findPermohonanByTicketOrNik(queryStr);
        if (surat) {
          setSearchResultSurat(surat);
        } else {
          const aduan = await findAduanByTicket(queryStr);
          if (aduan) {
            setSearchResultAduan(aduan);
          } else {
            const musrenbang = await findMusrenbangByTicket(queryStr);
            if (musrenbang) {
              setSearchResultMusrenbang(musrenbang);
            } else {
              setSearchNotFound(true);
            }
          }
        }
      }
    } catch (err) {
      console.error(err);
      setSearchNotFound(true);
    } finally {
      setIsSearching(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setHasCopied(true);
    setTimeout(() => setHasCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans pb-[calc(env(safe-area-inset-bottom)+4rem)]">
      {/* Top Navigation Bar */}
      <nav className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs px-3 sm:px-6 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-2.5 sm:pb-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToHome}
            className="min-w-[44px] min-h-[44px] -ml-1 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            title="Kembali ke Layar Utama"
            aria-label="Kembali ke Layar Utama"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img
              src={APP_LOGO_LOCAL}
              alt="Logo Pemko Medan"
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.dataset.fallbackApplied) {
                  img.dataset.fallbackApplied = '1';
                  img.src = APP_LOGO_FALLBACK;
                }
              }}
              className="w-8 h-8 sm:w-10 sm:h-10 object-contain drop-shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                <h1 className="text-xs sm:text-base font-black text-slate-900 tracking-tight truncate">
                  Layanan Mandiri Warga
                </h1>
                <img
                  src="/logo_medan_untuk_semua.png"
                  alt="Medan Untuk Semua"
                  className="h-3.5 sm:h-5 w-auto object-contain rounded shadow-xs shrink-0"
                />
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">Pemko Medan · Kelurahan Mangga</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenLoginInternal}
            className="px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Login Pegawai
          </button>
        </div>
      </nav>

      {/* Main Container */}
      <div className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {/* Segmented Control Tabs */}
        <div className="bg-slate-200/80 p-1.5 rounded-2xl grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-6 sm:mb-8 shadow-inner">
          <button
            type="button"
            onClick={() => setActiveTab('persyaratan')}
            className={`min-h-[44px] py-2 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
              activeTab === 'persyaratan'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">Persyaratan</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('surat')}
            className={`min-h-[44px] py-2 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
              activeTab === 'surat'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="truncate">Permohonan Surat</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('aduan')}
            className={`min-h-[44px] py-2 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
              activeTab === 'aduan'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
            <span className="truncate">Pengaduan</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lacak')}
            className={`min-h-[44px] py-2 px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
              activeTab === 'lacak'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Search className="w-4 h-4 text-blue-500 shrink-0" />
            <span className="truncate">Cek Status</span>
          </button>
        </div>

        {/* ============================================================= */}
        {/* TAB 0: PERSYARATAN LAYANAN ADMINISTRASI (ACCORDION)           */}
        {/* ============================================================= */}
        {activeTab === 'persyaratan' && (
          <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-300">
            <div className="bg-gradient-to-r from-[#293880] to-slate-900 text-white rounded-3xl p-5 sm:p-8 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-200 mb-2">
                  Informasi Transparansi Publik
                </p>
                <h2 className="text-xl sm:text-3xl font-black mb-2 leading-snug">
                  Persyaratan Layanan Administrasi
                  <br />
                  Kelurahan Mangga
                </h2>
                <p className="text-xs sm:text-sm text-slate-200 max-w-3xl leading-relaxed">
                  Wajib disiapkan oleh warga sebelum mengajukan permohonan surat keterangan online.
                  <br />
                  Seluruh berkas wajib dilampirkan dalam format foto yang jelas (KK, KTP, Surat Pengantar Kepling, dan Bukti Lunas PBB).
                </p>
              </div>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingMasterSurat(null);
                    setIsMasterModalOpen(true);
                  }}
                  className="w-full md:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shrink-0 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Persyaratan Surat Lainnya</span>
                </button>
              )}
            </div>

            <div className="space-y-3 sm:space-y-4">
              {jenisSuratList
                .filter((j) => j.isActive)
                .map((jenis, index) => {
                  const isExpanded = expandedPersyaratan === jenis.id;
                  const isCustom = !DEFAULT_JENIS_SURAT_IDS.has(jenis.id);
                  const numberBadge = String(index + 1).padStart(2, '0');
                  const colorScheme =
                    index === 0
                      ? {
                          badgeBg: 'bg-amber-50 text-amber-600',
                          pill: 'text-amber-600 bg-amber-50',
                          btn: 'bg-amber-600 hover:bg-amber-500',
                        }
                      : index === 1
                      ? {
                          badgeBg: 'bg-blue-50 text-blue-600',
                          pill: 'text-blue-600 bg-blue-50',
                          btn: 'bg-blue-600 hover:bg-blue-500',
                        }
                      : index === 2
                      ? {
                          badgeBg: 'bg-emerald-50 text-emerald-600',
                          pill: 'text-emerald-600 bg-emerald-50',
                          btn: 'bg-emerald-600 hover:bg-emerald-500',
                        }
                      : {
                          badgeBg: 'bg-teal-50 text-teal-700',
                          pill: 'text-teal-700 bg-teal-50',
                          btn: 'bg-teal-700 hover:bg-teal-600',
                        };

                  return (
                    <div
                      key={jenis.id}
                      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPersyaratan(isExpanded ? null : jenis.id)
                        }
                        className="w-full px-4 py-3.5 sm:px-6 sm:py-4 min-h-[60px] flex items-center justify-between gap-3 text-left font-bold text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl ${colorScheme.badgeBg} flex items-center justify-center font-bold shrink-0`}
                          >
                            {numberBadge}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                                {jenis.nama}
                              </h3>
                              {isCustom && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-200">
                                  Surat Lainnya
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] sm:text-xs font-semibold ${colorScheme.pill} px-2.5 sm:px-3 py-1 rounded-full shrink-0 whitespace-nowrap`}
                        >
                          {isExpanded ? 'Tutup' : 'Lihat Syarat'}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-5 sm:px-6 sm:pb-6 pt-2 border-t border-slate-100 bg-slate-50/50 space-y-4 text-xs sm:text-sm text-slate-700">
                          {jenis.deskripsi && (
                            <p className="text-slate-600 leading-relaxed">{jenis.deskripsi}</p>
                          )}

                          <div>
                            <h4 className="font-bold text-slate-900 mb-2 flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>
                                Berkas Persyaratan Wajib ({jenis.syaratBerkas.length} Lampiran):
                              </span>
                            </h4>
                            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
                              {jenis.syaratBerkas.map((syarat, sIdx) => (
                                <li key={sIdx}>{syarat}</li>
                              ))}
                            </ul>
                          </div>

                          {jenis.ketentuanPengisian && (
                            <div>
                              <h4 className="font-bold text-slate-900 mb-1">
                                Ketentuan Pengisian Data:
                              </h4>
                              <p className="text-slate-600 leading-relaxed">
                                {jenis.ketentuanPengisian}
                              </p>
                            </div>
                          )}

                          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedJenisId(jenis.id);
                                setActiveTab('surat');
                              }}
                              className={`w-full sm:w-auto min-h-[44px] px-5 py-2.5 ${colorScheme.btn} text-white font-bold rounded-xl text-xs transition-colors shadow-sm cursor-pointer`}
                            >
                              Ajukan Permohonan {jenis.nama.replace('Surat Keterangan ', '')} →
                            </button>

                            {isSuperAdmin && isCustom && (
                              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMasterSurat(jenis);
                                    setIsMasterModalOpen(true);
                                  }}
                                  className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  <span>Edit Syarat</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (
                                      window.confirm(
                                        `Hapus jenis dan persyaratan "${jenis.nama}"?`
                                      )
                                    ) {
                                      await deleteMasterJenisSurat(jenis.id);
                                      if (selectedJenisId === jenis.id) {
                                        setSelectedJenisId('domisili_usaha');
                                      }
                                    }
                                  }}
                                  className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Hapus</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

              {/* Tambah Persyaratan Surat Keterangan Lainnya Card (Khusus Super Admin) */}
              {isSuperAdmin && (
                <div className="bg-white rounded-2xl border-2 border-dashed border-emerald-300 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                      <FilePlus2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        Persyaratan Surat Keterangan Lainnya
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        Tambahkan jenis surat keterangan lainnya (seperti SKTM, Belum Menikah, Kematian, Ahli Waris, dll) beserta daftar berkas persyaratannya.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMasterSurat(null);
                      setIsMasterModalOpen(true);
                    }}
                    className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Persyaratan Surat Lainnya</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================= */}
        {/* TAB 1: PERMOHONAN SURAT KETERANGAN ONLINE                     */}
        {/* ============================================================= */}
        {activeTab === 'surat' && (
          <div>
            {submittedSurat ? (
              /* Kartu Bukti Tiket Pendaftaran Sukses */
              <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xl text-center animate-in fade-in zoom-in-95 duration-300">
                <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <h2 className="text-2xl font-black text-slate-900 mb-1">
                  Permohonan Berhasil Dikirim!
                </h2>
                <p className="text-sm text-slate-500 mb-6">
                  Surat Anda sedang dalam proses verifikasi oleh Kepala {submittedSurat.lingkungan}.
                </p>

                {/* QR Code & Nomor Tiket */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 max-w-sm mx-auto mb-6">
                  <div className="flex justify-center mb-4 p-3 bg-white rounded-xl shadow-xs inline-block">
                    <QRCode value={submittedSurat.id} size={140} />
                  </div>
                  <div className="text-xs text-slate-500 mb-1">NOMOR TIKET PERMOHONAN</div>
                  <div className="text-2xl font-mono font-black text-amber-600 tracking-wider flex items-center justify-center gap-2">
                    <span>{submittedSurat.id}</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(submittedSurat.id)}
                      className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 transition-colors"
                      title="Salin Nomor Tiket"
                    >
                      {hasCopied ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-2">
                    Simpan nomor tiket ini untuk melacak perkembangan surat Anda.
                  </div>
                </div>

                <div className="text-left bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200 text-xs sm:text-sm space-y-2 mb-6">
                  <div className="flex justify-between gap-3 border-b border-slate-200 pb-2">
                    <span className="text-slate-500 shrink-0">Nama Pemohon:</span>
                    <span className="font-bold text-slate-800 text-right break-words">{submittedSurat.namaPemohon}</span>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-slate-200 pb-2">
                    <span className="text-slate-500 shrink-0">NIK (16 Digit):</span>
                    <span className="font-mono text-slate-800 text-right">{submittedSurat.nikPemohon}</span>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-slate-200 pb-2">
                    <span className="text-slate-500 shrink-0">Jenis Surat:</span>
                    <span className="font-bold text-amber-600 text-right">{submittedSurat.namaJenisSurat}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Status Saat Ini:</span>
                    <span className="font-bold text-amber-600 text-right">{submittedSurat.status}</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedSurat(null);
                      // Reset form
                      setNamaPemohon('');
                      setNikPemohon('');
                      setJenisKelamin('');
                      setTempatLahir('');
                      setTanggalLahir('');
                      setKewarganegaraan('');
                      setAgama('');
                      setPekerjaan('');
                      setAlamatKtp('');
                      setNomorLingkungan('');
                      setNomorPengantar('');
                      setTanggalSuratPengantar('');
                      setNoWhatsapp('');
                      setNamaPemilikPernyataan('');
                      setTanggalPernyataan('');
                      setJenisUsaha('');
                      setAlamatUsaha('');
                      setAlamatDomisili('');
                      setPenghasilanPerBulan('');
                      setJumlahTanggungan('');
                      setTujuanPermohonan('');
                      setCustomFields({});
                      setFotoKK('');
                      setFotoKTP('');
                      setFotoPengantar('');
                      setFotoPBB('');
                      setFotoPernyataan('');
                      setKeteranganTambahan('');
                    }}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm transition-colors"
                  >
                    Buat Permohonan Baru
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTicketQuery(submittedSurat.id);
                      setActiveTab('lacak');
                    }}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors"
                  >
                    Lacak Status Tiket
                  </button>
                </div>
              </div>
            ) : (
              /* Formulir Pengajuan Surat */
              <form onSubmit={handleSubmitSurat} className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-8">
                {/* 1. Pemilihan Jenis Surat */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center text-xs font-black">1</span>
                      <span>Pilih Jenis Surat Keterangan Resmi</span>
                    </h2>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMasterSurat(null);
                          setIsMasterModalOpen(true);
                        }}
                        className="text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-xl flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Persyaratan Surat Lainnya</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {jenisSuratList
                      .filter((j) => j.isActive)
                      .map((jenis) => (
                      <label
                        key={jenis.id}
                        className={`border-2 rounded-2xl p-4 flex flex-col justify-between cursor-pointer transition-all ${
                          selectedJenisId === jenis.id
                            ? 'border-amber-500 bg-amber-50/50 text-slate-900'
                            : 'border-slate-200 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="jenisSurat"
                          value={jenis.id}
                          checked={selectedJenisId === jenis.id}
                          onChange={() => setSelectedJenisId(jenis.id)}
                          className="sr-only"
                        />
                        <div>
                          <div className="font-bold text-sm mb-2">{jenis.nama}</div>
                          <p className="text-xs text-slate-500 leading-relaxed">
                            {jenis.deskripsi}
                          </p>
                        </div>
                        <div className="mt-3 text-right">
                          <span
                            className={`inline-block w-4 h-4 rounded-full border-2 ${
                              selectedJenisId === jenis.id
                                ? 'border-amber-500 bg-amber-500 ring-2 ring-amber-200'
                                : 'border-slate-300'
                            }`}
                          />
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 2. Identitas Pemohon */}
                <div className="space-y-4 pt-4 border-t border-slate-200">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center text-xs font-black">2</span>
                    <span>Identitas Pemohon (Sesuai KTP)</span>
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Nama Lengkap Pemohon <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={namaPemohon}
                        onChange={(e) => setNamaPemohon(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        NIK (16 Digit Angka) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={16}
                        value={nikPemohon}
                        onChange={(e) => setNikPemohon(e.target.value.replace(/\D/g, ''))}
                        placeholder="Contoh: 1271012304900001"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Jenis Kelamin <span className="text-rose-500">*</span>
                      </label>
                      <select
                        required
                        value={jenisKelamin}
                        onChange={(e) => setJenisKelamin(e.target.value as any)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm bg-white ${
                          !jenisKelamin ? 'text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        <option value="" disabled>
                          Contoh: Laki-laki
                        </option>
                        <option value="Laki-laki" className="text-slate-900">Laki-laki</option>
                        <option value="Perempuan" className="text-slate-900">Perempuan</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Kewarganegaraan <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={kewarganegaraan}
                        onChange={(e) => setKewarganegaraan(e.target.value)}
                        placeholder="Contoh: Indonesia"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Tempat Lahir <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={tempatLahir}
                        onChange={(e) => setTempatLahir(e.target.value)}
                        placeholder="Contoh: Medan"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Tanggal Lahir <span className="text-rose-500">*</span>{' '}
                        <span className="text-[11px] font-normal text-slate-400">(Contoh: 17/08/1990)</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={tanggalLahir}
                        onChange={(e) => setTanggalLahir(e.target.value)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm bg-white ${
                          !tanggalLahir ? 'text-slate-400' : 'text-slate-900'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Agama <span className="text-rose-500">*</span>
                      </label>
                      <select
                        required
                        value={agama}
                        onChange={(e) => setAgama(e.target.value)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm bg-white ${
                          !agama ? 'text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        <option value="" disabled>
                          Contoh: Islam
                        </option>
                        <option value="Islam" className="text-slate-900">Islam</option>
                        <option value="Kristen Protestan" className="text-slate-900">Kristen Protestan</option>
                        <option value="Katolik" className="text-slate-900">Katolik</option>
                        <option value="Hindu" className="text-slate-900">Hindu</option>
                        <option value="Buddha" className="text-slate-900">Buddha</option>
                        <option value="Konghucu" className="text-slate-900">Konghucu</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Pekerjaan <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={pekerjaan}
                        onChange={(e) => setPekerjaan(e.target.value)}
                        placeholder="Contoh: Wiraswasta / Karyawan Swasta"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Alamat Lengkap Sesuai KTP <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={alamatKtp}
                        onChange={(e) => setAlamatKtp(e.target.value)}
                        placeholder="Contoh: Jl. Tembakau Raya No. 45"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Wilayah Lingkungan <span className="text-rose-500">*</span>
                      </label>
                      <select
                        required
                        value={nomorLingkungan}
                        onChange={(e) => setNomorLingkungan(e.target.value ? Number(e.target.value) : '')}
                        className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm bg-white ${
                          !nomorLingkungan ? 'text-slate-400 font-normal' : 'text-slate-900 font-semibold'
                        }`}
                      >
                        <option value="" disabled>
                          Contoh: Lingkungan 1
                        </option>
                        {Array.from({ length: 24 }, (_, i) => i + 1).map((num) => (
                          <option key={num} value={num} className="text-slate-900 font-semibold">
                            Lingkungan {num}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Nomor Surat Pengantar Kepling <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={nomorPengantar}
                        onChange={(e) => setNomorPengantar(e.target.value)}
                        placeholder="Contoh: 140/012/LK.IV/2026"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Tanggal Surat Pengantar Kepling{' '}
                        <span className="text-[11px] font-normal text-slate-400">(Opsional)</span>
                      </label>
                      <input
                        type="date"
                        value={tanggalSuratPengantar}
                        onChange={(e) => setTanggalSuratPengantar(e.target.value)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm bg-white ${
                          !tanggalSuratPengantar ? 'text-slate-400' : 'text-slate-900'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Nomor WhatsApp Aktif Pemohon <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={noWhatsapp}
                        onChange={(e) => setNoWhatsapp(e.target.value)}
                        placeholder="Contoh: 081234567890"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Field Dinamis Sesuai Jenis Surat */}
                <div className="space-y-4 pt-4 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center text-xs font-black">3</span>
                      <span>Informasi Khusus Surat</span>
                    </h2>
                    {activeTemplateMapping && (
                      <span className="text-[11px] text-slate-500">
                        Diselaraskan dengan format Drive:{' '}
                        <strong className="text-slate-700">{activeTemplateMapping.driveFileName}</strong>
                      </span>
                    )}
                  </div>

                  {/* Jika Domisili Usaha */}
                  {selectedJenisId === 'domisili_usaha' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-amber-50/40 p-4 rounded-2xl border border-amber-200/60">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Nama Pemilik Pernyataan Usaha
                        </label>
                        <input
                          type="text"
                          value={namaPemilikPernyataan}
                          onChange={(e) => setNamaPemilikPernyataan(e.target.value)}
                          placeholder="Contoh: Budi Santoso (isi jika berbeda dari pemohon)"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Tanggal Surat Pernyataan Usaha{' '}
                          <span className="text-[11px] font-normal text-slate-400">(Contoh: 25/05/2026)</span>
                        </label>
                        <input
                          type="date"
                          value={tanggalPernyataan}
                          onChange={(e) => setTanggalPernyataan(e.target.value)}
                          className={`w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm ${
                            !tanggalPernyataan ? 'text-slate-400' : 'text-slate-900'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Jenis / Nama Usaha <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={jenisUsaha}
                          onChange={(e) => setJenisUsaha(e.target.value)}
                          placeholder="Contoh: Rumah Makan / Toko Kelontong"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Alamat Lokasi Usaha <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={alamatUsaha}
                          onChange={(e) => setAlamatUsaha(e.target.value)}
                          placeholder="Contoh: Jl. Tembakau Raya No. 12"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {/* Jika Domisili Diri */}
                  {selectedJenisId === 'domisili_diri' && (
                    <div className="space-y-3 bg-blue-50/40 p-4 rounded-2xl border border-blue-200/60">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Alamat Domisili / Tempat Tinggal Sekarang <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={alamatDomisili}
                          onChange={(e) => setAlamatDomisili(e.target.value)}
                          placeholder="Contoh: Jl. Tembakau Raya Gg. Melati No. 8"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {/* Jika Penghasilan */}
                  {selectedJenisId === 'penghasilan' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-emerald-50/40 p-4 rounded-2xl border border-emerald-200/60">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Nama Pembuat Surat Pernyataan{' '}
                          <span className="text-[11px] font-normal text-slate-400">(Jika berbeda)</span>
                        </label>
                        <input
                          type="text"
                          value={namaPemilikPernyataan}
                          onChange={(e) => setNamaPemilikPernyataan(e.target.value)}
                          placeholder="Kosongkan jika sama dengan pemohon"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Tanggal Surat Pernyataan Penghasilan <span className="text-rose-500">*</span>{' '}
                          <span className="text-[11px] font-normal text-slate-400">(Contoh: 25/05/2026)</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={tanggalPernyataan}
                          onChange={(e) => setTanggalPernyataan(e.target.value)}
                          className={`w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm ${
                            !tanggalPernyataan ? 'text-slate-400' : 'text-slate-900'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Estimasi Penghasilan Rata-rata / Bulan <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={penghasilanPerBulan}
                          onChange={(e) => setPenghasilanPerBulan(e.target.value)}
                          placeholder="Contoh: Rp 2.500.000,-"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Jumlah Tanggungan Keluarga (Anak/Jiwa) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          required
                          value={jumlahTanggungan}
                          onChange={(e) => setJumlahTanggungan(e.target.value)}
                          placeholder="Contoh: 2"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {/* Jika Surat Keterangan Lainnya (Custom) */}
                  {!DEFAULT_JENIS_SURAT_IDS.has(selectedJenisId) && (() => {
                    const customJenis = jenisSuratList.find((j) => j.id === selectedJenisId);
                    if (!customJenis) return null;
                    return (
                      <div className="space-y-3 bg-teal-50/50 p-4 rounded-2xl border border-teal-200">
                        <div>
                          <div className="text-xs font-bold text-teal-900 mb-1">
                            Persyaratan {customJenis.nama}:
                          </div>
                          <ul className="list-disc pl-5 space-y-1 text-xs text-teal-800">
                            {customJenis.syaratBerkas.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                          {customJenis.ketentuanPengisian && (
                            <p className="text-xs text-teal-800 mt-2 bg-white/70 p-2.5 rounded-xl border border-teal-100">
                              <strong>Catatan:</strong> {customJenis.ketentuanPengisian}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Keterangan / Rincian Tambahan (Opsional)
                          </label>
                          <textarea
                            rows={2}
                            value={keteranganTambahan}
                            onChange={(e) => setKeteranganTambahan(e.target.value)}
                            placeholder="Contoh: Surat diperlukan untuk kelengkapan berkas pendaftaran sekolah / administrasi"
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Isian Dinamis Sesuai Kolom Template Google Drive */}
                  {activeTemplateMapping?.citizenFormFields &&
                    activeTemplateMapping.citizenFormFields.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                        <div className="sm:col-span-2 text-xs font-bold text-slate-800">
                          Isian Tambahan Mengikuti Template Surat ({activeTemplateMapping.driveFileName})
                        </div>
                        {activeTemplateMapping.citizenFormFields.map((field) => (
                          <div key={field.placeholder}>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              {field.label}
                              {field.required && <span className="text-rose-500"> *</span>}
                            </label>
                            <input
                              type="text"
                              required={Boolean(field.required)}
                              value={customFields[field.placeholder] ?? ''}
                              onChange={(e) =>
                                setCustomFields((prev) => ({
                                  ...prev,
                                  [field.placeholder]: e.target.value,
                                }))
                              }
                              placeholder={`Masukkan ${field.label.toLowerCase()}`}
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Tujuan Permohonan (Wajib untuk semua) */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Tujuan / Keperluan Permohonan Surat <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={tujuanPermohonan}
                      onChange={(e) => setTujuanPermohonan(e.target.value)}
                      placeholder="Contoh: Pengurusan izin usaha / Beasiswa anak / Pengajuan kredit bank"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                    />
                  </div>
                </div>

                {/* 4. Unggah Berkas Persyaratan */}
                <div className="space-y-4 pt-4 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center text-xs font-black">4</span>
                      <span>Unggah Berkas Lampiran Persyaratan</span>
                    </h2>
                    <span className="text-xs text-slate-500">Kompresi Otomatis ≤ 120KB</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Berkas 1: KK */}
                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-xs text-slate-800 mb-1">
                          1. Foto Kartu Keluarga (KK) <span className="text-rose-500">*</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mb-3">Foto lembar KK yang jelas dan terbaca</p>
                      </div>
                      {fotoKK ? (
                        <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-emerald-300">
                          <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>KK Siap Dilampirkan</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setFotoKK('')}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            Ganti
                          </button>
                        </div>
                      ) : (
                        <label className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-500 bg-white flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer transition-colors">
                          <Upload className="w-4 h-4 text-slate-400" />
                          <span>{compressingSlot === 'kk' ? 'Mengompresi...' : 'Pilih Foto KK'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleFileUpload(e, 'kk')}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>

                    {/* Berkas 2: KTP */}
                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-xs text-slate-800 mb-1">
                          2. Foto KTP Pemohon <span className="text-rose-500">*</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mb-3">Foto e-KTP asli pemohon</p>
                      </div>
                      {fotoKTP ? (
                        <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-emerald-300">
                          <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>KTP Siap Dilampirkan</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setFotoKTP('')}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            Ganti
                          </button>
                        </div>
                      ) : (
                        <label className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-500 bg-white flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer transition-colors">
                          <Upload className="w-4 h-4 text-slate-400" />
                          <span>{compressingSlot === 'ktp' ? 'Mengompresi...' : 'Pilih Foto KTP'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleFileUpload(e, 'ktp')}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>

                    {/* Berkas 3: Pengantar Kepling */}
                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-xs text-slate-800 mb-1">
                          3. Foto Surat Pengantar Kepling <span className="text-rose-500">*</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mb-3">Dari Kepala Lingkungan setempat</p>
                      </div>
                      {fotoPengantar ? (
                        <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-emerald-300">
                          <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>Pengantar Terlampir</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setFotoPengantar('')}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            Ganti
                          </button>
                        </div>
                      ) : (
                        <label className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-500 bg-white flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer transition-colors">
                          <Upload className="w-4 h-4 text-slate-400" />
                          <span>{compressingSlot === 'pengantar' ? 'Mengompresi...' : 'Pilih Foto Pengantar'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleFileUpload(e, 'pengantar')}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>

                    {/* Berkas 4: PBB */}
                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col justify-between">
                      <div>
                        <div className="font-bold text-xs text-slate-800 mb-1">
                          4. Foto Bukti Lunas PBB <span className="text-rose-500">*</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mb-3">STTS atau bukti bayar PBB terbaru</p>
                      </div>
                      {fotoPBB ? (
                        <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-emerald-300">
                          <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>Bukti PBB Terlampir</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setFotoPBB('')}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            Ganti
                          </button>
                        </div>
                      ) : (
                        <label className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-amber-500 bg-white flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer transition-colors">
                          <Upload className="w-4 h-4 text-slate-400" />
                          <span>{compressingSlot === 'pbb' ? 'Mengompresi...' : 'Pilih Foto PBB'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleFileUpload(e, 'pbb')}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>

                    {/* Berkas 5: Khusus Surat Keterangan Penghasilan, Surat Lainnya, atau Template Drive dgn Slot Foto 5 */}
                    {needsPhoto5Slot && (
                      <div className="sm:col-span-2 p-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 flex flex-col justify-between">
                        <div>
                          <div className="font-bold text-xs text-emerald-900 mb-1">
                            {selectedJenisId === 'penghasilan' ? (
                              <>
                                5. Foto Surat Pernyataan Penghasilan <span className="text-rose-500">*</span>
                              </>
                            ) : (
                              '5. Foto Surat Pernyataan / Berkas Pendukung Tambahan (Opsional)'
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 mb-3">
                            {selectedJenisId === 'penghasilan'
                              ? 'Surat pernyataan tertulis mengenai rincian penghasilan & tanggungan keluarga yang telah ditandatangani.'
                              : 'Unggah berkas pernyataan atau lampiran tambahan sesuai kotak lampiran pada template surat Drive.'}
                          </p>
                        </div>
                        {fotoPernyataan ? (
                          <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-emerald-300">
                            <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span>Berkas Pendukung Terlampir</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setFotoPernyataan('')}
                              className="text-xs text-rose-600 hover:underline"
                            >
                              Ganti
                            </button>
                          </div>
                        ) : (
                          <label className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-white flex items-center justify-center gap-2 text-xs font-semibold text-emerald-800 cursor-pointer transition-colors">
                            <Upload className="w-4 h-4 text-emerald-500" />
                            <span>
                              {compressingSlot === 'pernyataan'
                                ? 'Mengompresi...'
                                : selectedJenisId === 'penghasilan'
                                ? 'Pilih Foto Surat Pernyataan'
                                : 'Pilih Foto Berkas Tambahan'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleFileUpload(e, 'pernyataan')}
                              className="sr-only"
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Submit Action */}
                <div className="pt-4 border-t border-slate-200">
                  <button
                    type="submit"
                    disabled={isSubmittingSurat || compressingSlot !== null}
                    className="w-full py-4 px-6 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
                  >
                    {isSubmittingSurat ? (
                      <span>Mengirim Permohonan...</span>
                    ) : (
                      <>
                        <FileCheck className="w-5 h-5" />
                        <span>Kirim Permohonan Surat Online</span>
                      </>
                    )}
                  </button>
                  <p className="text-center text-xs text-slate-400 mt-2">
                    Setelah dikirim, permohonan akan diteruskan kepada Kepala Lingkungan untuk divalidasi.
                  </p>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ============================================================= */}
        {/* TAB 2: LAYANAN PENGADUAN WARGA (ADUAN LINGKUNGAN)             */}
        {/* ============================================================= */}
        {activeTab === 'aduan' && (
          <div>
            {submittedAduan ? (
              /* Kartu Bukti Aduan Sukses */
              <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xl text-center animate-in fade-in zoom-in-95 duration-300">
                <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <h2 className="text-2xl font-black text-slate-900 mb-1">
                  Laporan Aduan Diterima!
                </h2>
                <p className="text-sm text-slate-500 mb-6">
                  Pengaduan Anda telah diteruskan secara real-time ke Kepala {submittedAduan.lingkungan} dan Kasi Trantibum Kelurahan Mangga.
                </p>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 max-w-sm mx-auto mb-6">
                  <div className="text-xs text-slate-500 mb-1">NOMOR TIKET PENGADUAN</div>
                  <div className="text-2xl font-mono font-black text-rose-600 tracking-wider flex items-center justify-center gap-2">
                    <span>{submittedAduan.id}</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(submittedAduan.id)}
                      className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 transition-colors"
                      title="Salin Nomor Tiket"
                    >
                      {hasCopied ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedAduan(null);
                      setNamaPelapor('');
                      setNoWaPelapor('');
                      setKategoriAduan('');
                      setLingkunganAduan('');
                      setAlamatLokasiAduan('');
                      setPatokanLokasiAduan('');
                      setWaktuKejadianAduan('');
                      setDeskripsiAduan('');
                      setFotoAwalAduan('');
                    }}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm transition-colors"
                  >
                    Kirim Aduan Lain
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTicketQuery(submittedAduan.id);
                      setActiveTab('lacak');
                    }}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm transition-colors"
                  >
                    Pantau Tindak Lanjut
                  </button>
                </div>
              </div>
            ) : (
              /* Formulir Laporan Pengaduan */
              <form onSubmit={handleSubmitAduan} className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 mb-1">Form Pengaduan Warga Lingkungan</h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Sampaikan keluhan terkait kebersihan sampah, genangan drainase, jalan rusak, lampu mati, atau ketertiban lingkungan secara langsung ke kelurahan.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nama Pelapor <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={namaPelapor}
                      onChange={(e) => setNamaPelapor(e.target.value)}
                      placeholder="Contoh: Siti Aminah"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nomor WhatsApp Pelapor <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={noWaPelapor}
                      onChange={(e) => setNoWaPelapor(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Kategori Masalah <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={kategoriAduan}
                      onChange={(e) => setKategoriAduan(e.target.value as any)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white ${
                        !kategoriAduan ? 'text-slate-400 font-normal' : 'text-slate-900 font-semibold'
                      }`}
                    >
                      <option value="" disabled>
                        Contoh: Kebersihan / Sampah Menumpuk
                      </option>
                      <option value="Kebersihan / Sampah" className="text-slate-900 font-semibold">Kebersihan / Sampah Menumpuk</option>
                      <option value="Drainase / Banjir" className="text-slate-900 font-semibold">Drainase / Parit Tersumbat / Banjir</option>
                      <option value="Infrastruktur / Jalan / Lampu" className="text-slate-900 font-semibold">Infrastruktur / Jalan Berlubang / Lampu Padam</option>
                      <option value="Keamanan / Kamtibmas" className="text-slate-900 font-semibold">Keamanan / Ketertiban Umum (Kamtibmas)</option>
                      <option value="Layanan Aparatur Kelurahan" className="text-slate-900 font-semibold">Layanan Aparatur Kelurahan</option>
                      <option value="Sosial / Lainnya" className="text-slate-900 font-semibold">Sosial / Pelayanan Lainnya</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Lokasi Lingkungan Terkait <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={lingkunganAduan}
                      onChange={(e) => setLingkunganAduan(e.target.value ? Number(e.target.value) : '')}
                      className={`w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white ${
                        !lingkunganAduan ? 'text-slate-400 font-normal' : 'text-slate-900 font-semibold'
                      }`}
                    >
                      <option value="" disabled>
                        Contoh: Lingkungan 1
                      </option>
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((num) => (
                        <option key={num} value={num} className="text-slate-900 font-semibold">
                          Lingkungan {num}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Alamat / Nama Jalan Lokasi Kejadian <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={alamatLokasiAduan}
                      onChange={(e) => setAlamatLokasiAduan(e.target.value)}
                      placeholder="Contoh: Jl. Tembakau Raya No. 12 / Simpang Gg. Melati"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Patokan / Ciri-Ciri Sekitar Lokasi (Opsional)
                    </label>
                    <input
                      type="text"
                      value={patokanLokasiAduan}
                      onChange={(e) => setPatokanLokasiAduan(e.target.value)}
                      placeholder="Contoh: Depan Warung Ibu Sari / Dekat Tiang Listrik"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Waktu / Perkiraan Kejadian (Opsional)
                    </label>
                    <input
                      type="text"
                      value={waktuKejadianAduan}
                      onChange={(e) => setWaktuKejadianAduan(e.target.value)}
                      placeholder="Contoh: Sejak 3 hari lalu / Tadi pagi pukul 07.00 WIB"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Uraian Rinci Masalah <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={deskripsiAduan}
                      onChange={(e) => setDeskripsiAduan(e.target.value)}
                      placeholder="Contoh: Sampah menumpuk di pinggir Jl. Tembakau Raya No. 12 sejak 3 hari lalu sehingga menimbulkan bau."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-rose-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Foto Kondisi Masalah di Lokasi <span className="text-rose-500">*</span>
                    </label>
                    {fotoAwalAduan ? (
                      <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                        <img
                          src={fotoAwalAduan}
                          alt="Pratinjau Aduan"
                          className="w-20 h-20 object-cover rounded-xl border border-slate-300"
                        />
                        <div>
                          <span className="text-xs text-emerald-700 font-bold block mb-1">
                            Foto Berhasil Dilampirkan
                          </span>
                          <button
                            type="button"
                            onClick={() => setFotoAwalAduan('')}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            Hapus &amp; Ambil Ulang
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="w-full py-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-rose-500 bg-slate-50 hover:bg-slate-100 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors">
                        <Camera className="w-6 h-6 text-slate-400" />
                        <span className="text-xs font-bold text-slate-700">
                          {compressingSlot === 'aduan' ? 'Mengompresi Foto...' : 'Ambil Foto Kondisi Lapangan'}
                        </span>
                        <span className="text-[11px] text-slate-400">Kamera atau Galeri Foto HP</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleFileUpload(e, 'aduan')}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200">
                  <button
                    type="submit"
                    disabled={isSubmittingAduan || compressingSlot !== null}
                    className="w-full py-4 px-6 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 transition-all cursor-pointer"
                  >
                    {isSubmittingAduan ? (
                      <span>Mengirim Aduan...</span>
                    ) : (
                      <>
                        <AlertTriangle className="w-5 h-5" />
                        <span>Kirim Laporan Pengaduan Warga</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ============================================================= */}
        {/* TAB 3: CEK STATUS TIKET PELAYANAN                             */}
        {/* ============================================================= */}
        {activeTab === 'lacak' && (
          <div className="space-y-6">
            {/* Search Bar */}
            <form onSubmit={handleSearchTicket} className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900 mb-2">Lacak Status Permohonan / Aduan / Musrenbang</h2>
              <p className="text-xs text-slate-500 mb-4">
                Masukkan <strong>Nomor Tiket</strong> (contoh: <code>SRT-2026-1234</code>, <code>ADU-2026-1234</code>, atau <code>MRB-2027-001</code>) atau <strong>16 Digit NIK</strong> Anda.
              </p>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={searchTicketQuery}
                    onChange={(e) => setSearchTicketQuery(e.target.value)}
                    placeholder="Contoh: SRT-2026-1234, MRB-2027-001, atau NIK"
                    className="w-full pl-10 pr-4 py-3 min-h-[44px] rounded-xl border border-slate-300 font-mono text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 uppercase"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isSearching ? 'Mencari...' : 'Lacak Tiket'}
                </button>
              </div>
            </form>

            {/* Hasil Pencarian Surat */}
            {searchResultSurat && (
              <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 shadow-md animate-in fade-in duration-300">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 block">
                      Permohonan Surat Keterangan
                    </span>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900">{searchResultSurat.namaJenisSurat}</h3>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="text-xs text-slate-400 block font-mono">NOMOR TIKET</span>
                    <span className="text-base sm:text-lg font-mono font-black text-slate-800">{searchResultSurat.id}</span>
                  </div>
                </div>

                {/* Status Badge */}
                <div className="my-5 sm:my-6 p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 block">Status Progres Saat Ini:</span>
                      <span className="font-black text-sm sm:text-base text-amber-700">
                        {searchResultSurat.status}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-slate-400">
                    {new Date(searchResultSurat.updatedAt || searchResultSurat.createdAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                {/* Catatan Petugas */}
                {searchResultSurat.catatanKepling && (
                  <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 mb-6">
                    <span className="font-bold block mb-1">Catatan dari Kepala Lingkungan:</span>
                    <p>{searchResultSurat.catatanKepling}</p>
                  </div>
                )}

                {/* Nomor Surat Resmi jika Disetujui */}
                {searchResultSurat.nomorSuratResmi && (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 mb-6">
                    <span className="font-bold block mb-1">Nomor Surat Resmi Kelurahan:</span>
                    <p className="font-mono text-base font-bold text-emerald-800">
                      {searchResultSurat.nomorSuratResmi}
                    </p>
                    <span className="text-[11px] text-emerald-700 mt-1 block">
                      Surat telah diterbitkan dan dapat diambil langsung di Kantor Kelurahan Mangga atau dikonfirmasi ke Kepling Anda.
                    </span>
                  </div>
                )}

                {/* Rincian Permohonan */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 bg-slate-50 p-4 rounded-2xl">
                  <div>
                    <span className="text-slate-400 block">Nama Pemohon:</span>
                    <span className="font-semibold text-slate-800">{searchResultSurat.namaPemohon}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">NIK:</span>
                    <span className="font-mono text-slate-800">{searchResultSurat.nikPemohon}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Wilayah:</span>
                    <span className="font-semibold text-slate-800">{searchResultSurat.lingkungan}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Keperluan:</span>
                    <span className="font-semibold text-slate-800">{searchResultSurat.tujuanPermohonan}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Hasil Pencarian Aduan */}
            {searchResultAduan && (
              <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 shadow-md animate-in fade-in duration-300">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 block">
                      Laporan Pengaduan Warga
                    </span>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900">{searchResultAduan.kategori}</h3>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="text-xs text-slate-400 block font-mono">NOMOR TIKET</span>
                    <span className="text-base sm:text-lg font-mono font-black text-rose-600">{searchResultAduan.id}</span>
                  </div>
                </div>

                {/* Status Aduan */}
                {(() => {
                  const aduanMeta = getAduanStatusMeta(searchResultAduan.status);
                  const riwayatList =
                    Array.isArray(searchResultAduan.riwayatStatus) && searchResultAduan.riwayatStatus.length > 0
                      ? searchResultAduan.riwayatStatus
                      : [
                          {
                            status: 'baru' as const,
                            label: 'Aduan Masuk',
                            waktu: searchResultAduan.createdAt,
                          },
                          ...(aduanMeta.key !== 'baru'
                            ? [
                                {
                                  status: searchResultAduan.status,
                                  label: aduanMeta.label,
                                  waktu: searchResultAduan.selesaiAt || searchResultAduan.updatedAt || searchResultAduan.createdAt,
                                  instansiTujuan: searchResultAduan.instansiTujuan,
                                  catatan: searchResultAduan.catatanPetugas,
                                },
                              ]
                            : []),
                        ];

                  return (
                    <div className="my-5 sm:my-6 space-y-3">
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-1">
                          <span className="text-xs text-slate-500 block">Status Penanganan:</span>
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${aduanMeta.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${aduanMeta.dotClass}`} />
                            <span>{aduanMeta.label}</span>
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-slate-400">{searchResultAduan.lingkungan}</span>
                      </div>

                      {searchResultAduan.instansiTujuan && (
                        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                          <span className="font-bold text-amber-800 block mb-0.5">Diteruskan ke Instansi Terkait:</span>
                          <p className="font-semibold text-amber-950">{searchResultAduan.instansiTujuan}</p>
                        </div>
                      )}

                      {searchResultAduan.catatanPetugas && (
                        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                          <span className="font-bold block mb-0.5">Catatan Petugas Kelurahan:</span>
                          <p className="leading-relaxed">{searchResultAduan.catatanPetugas}</p>
                        </div>
                      )}

                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <span className="text-xs font-bold text-slate-800 block">Riwayat Penanganan:</span>
                        <ol className="relative border-l-2 border-slate-200 ml-2 space-y-3">
                          {riwayatList.map((entry, idx) => {
                            const meta = getAduanStatusMeta(entry.status);
                            return (
                              <li key={`${entry.waktu}-${idx}`} className="pl-4 relative text-xs">
                                <span
                                  className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full border-2 border-white ${
                                    idx === riwayatList.length - 1 ? meta.dotClass : 'bg-slate-300'
                                  }`}
                                />
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${meta.badgeClass}`}>
                                    {entry.label || meta.label}
                                  </span>
                                  <span className="text-[11px] text-slate-500 tabular-nums">
                                    {new Date(entry.waktu).toLocaleString('id-ID', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                                {entry.instansiTujuan && (
                                  <p className="text-xs font-semibold text-amber-800 mt-1">
                                    Tujuan: {entry.instansiTujuan}
                                  </p>
                                )}
                                {entry.catatan && (
                                  <p className="text-xs text-slate-600 mt-0.5">{entry.catatan}</p>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    </div>
                  );
                })()}

                {/* Alamat & Rincian */}
                <div className="text-xs text-slate-700 bg-slate-50 p-4 rounded-2xl mb-6 space-y-2.5">
                  {searchResultAduan.alamatLokasi && (
                    <div>
                      <span className="font-bold text-slate-500 block mb-0.5">Alamat Lokasi Kejadian:</span>
                      <p className="font-semibold text-slate-800">{searchResultAduan.alamatLokasi}</p>
                    </div>
                  )}
                  {(searchResultAduan.patokanLokasi || searchResultAduan.waktuKejadian) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {searchResultAduan.patokanLokasi && (
                        <div>
                          <span className="font-bold text-slate-500 block mb-0.5">Patokan Sekitar:</span>
                          <p className="text-slate-700">{searchResultAduan.patokanLokasi}</p>
                        </div>
                      )}
                      {searchResultAduan.waktuKejadian && (
                        <div>
                          <span className="font-bold text-slate-500 block mb-0.5">Waktu Kejadian:</span>
                          <p className="text-slate-700">{searchResultAduan.waktuKejadian}</p>
                        </div>
                      )}
                    </div>
                  )}
                  <div>
                    <span className="font-bold text-slate-500 block mb-1">Rincian Masalah:</span>
                    <p className="leading-relaxed">{searchResultAduan.deskripsi}</p>
                  </div>
                </div>

                {/* Bukti Foto Sebelum & Sesudah */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {searchResultAduan.fotoAwal && (
                    <div>
                      <span className="text-xs font-bold text-slate-700 block mb-1">Foto Laporan Awal:</span>
                      <img
                        src={searchResultAduan.fotoAwal}
                        alt="Kondisi Awal"
                        className="w-full h-48 object-cover rounded-2xl border border-slate-200 shadow-xs"
                      />
                    </div>
                  )}

                  {searchResultAduan.fotoTindakLanjut && (
                    <div>
                      <span className="text-xs font-bold text-emerald-800 block mb-1">
                        Foto Bukti Penyelesaian (Watermark Stempel Waktu):
                      </span>
                      <img
                        src={searchResultAduan.fotoTindakLanjut}
                        alt="Bukti Selesai"
                        className="w-full h-48 object-cover rounded-2xl border-2 border-emerald-400 shadow-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Hasil Pencarian Usulan Musrenbang 2027 */}
            {searchResultMusrenbang && (
              <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 shadow-md animate-in fade-in duration-300 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">
                      Usulan Musrenbang Kelurahan Mangga Tahun 2027
                    </span>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                      {searchResultMusrenbang.judulUsulan}
                    </h3>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="text-xs text-slate-400 block font-mono">NOMOR TIKET</span>
                    <span className="text-base sm:text-lg font-mono font-black text-emerald-700">
                      {searchResultMusrenbang.id}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4">
                  <div>
                    <span className="text-slate-500 block">Pengusul &amp; Lingkungan:</span>
                    <strong className="text-slate-900">
                      {searchResultMusrenbang.namaPengusul} · {searchResultMusrenbang.lingkungan}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Bidang &amp; Urgensi:</span>
                    <strong className="text-emerald-800">
                      {searchResultMusrenbang.bidangUsulan} ({searchResultMusrenbang.tingkatUrgensi})
                    </strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 block">Lokasi Spesifik:</span>
                    <span className="font-semibold text-slate-800">
                      {searchResultMusrenbang.lokasiSpesifik}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Jika tidak ditemukan */}
            {searchNotFound && (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-500">
                <AlertCircle className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                <h3 className="font-bold text-slate-800 mb-1">Tiket Tidak Ditemukan</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Pastikan Nomor Tiket (contoh: <code>SRT-2026-XXXX</code>, <code>MRB-2027-001</code>) atau 16 Digit NIK yang Anda masukkan sudah sesuai.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Persyaratan Surat Keterangan Lainnya (Khusus Super Admin) */}
      {isSuperAdmin && (
        <MasterPersyaratanModal
          isOpen={isMasterModalOpen}
          onClose={() => {
            setIsMasterModalOpen(false);
            setEditingMasterSurat(null);
          }}
          editingItem={editingMasterSurat}
          onSaved={(saved) => {
            setExpandedPersyaratan(saved.id);
            setSelectedJenisId(saved.id);
          }}
        />
      )}
    </div>
  );
};
