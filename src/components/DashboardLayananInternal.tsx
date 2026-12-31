/**
 * DashboardLayananInternal.tsx
 * Dashboard Verifikasi & Tindak Lanjut Layanan Warga untuk:
 * - 24 Kepala Lingkungan (Filter otomatis wilayahnya sendiri)
 * - Kasi, Seklur, dan Super Admin (Supervisi seluruh 24 Lingkungan)
 * 
 * Fitur Utama:
 * 1. Verifikasi kelengkapan 4-5 berkas lampiran dengan modal zoom
 * 2. Validasi & Catatan Revisi Kepling
 * 3. Penerbitan Nomor Surat Resmi & Penandatangan Lurah Mangga
 * 4. Ekspor Dokumen Word (.docx) Siap Edit & Cetak Langsung Browser
 * 5. Integrasi Template & Arsip Otomatis Google Drive / Google Docs
 * 6. Tindak Lanjut Aduan Warga dengan Watermark Kamera Stempel Waktu Canvas
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileText,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  Eye,
  Download,
  Printer,
  MessageSquare,
  Camera,
  MapPin,
  ExternalLink,
  Settings,
  X,
  FileCheck,
  RefreshCw,
  Plus,
  Edit2,
  Trash2,
  FilePlus2,
  UploadCloud,
  FolderOpen,
  LogOut,
  Loader2,
  Layers,
  Building2,
  Send,
  Check,
  ChevronDown,
  SlidersHorizontal,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  UserAccount,
  PermohonanSurat,
  AduanWarga,
  MasterJenisSurat,
  DriveTemplateMapping,
} from '../types';
import {
  subscribePermohonanSurat,
  subscribeAduanWarga,
  subscribeMasterJenisSurat,
  deleteMasterJenisSurat,
  MASTER_JENIS_SURAT_DEFAULT,
  DEFAULT_JENIS_SURAT_IDS,
  updateStatusPermohonanSurat,
  updateStatusAduanWarga,
  deleteAduanWarga,
  getAduanStatusMeta,
  normalizeAduanStatus,
  canRoleViewAduanPimpinan,
  filterAduanForAccount,
  getAccountLingkunganNumber,
  getAduanLingkunganNumber,
  isAduanKhususPimpinan,
  DEFAULT_PEJABAT_LURAH,
  PEJABAT_PENANDATANGAN_PRESETS,
  resolvePenandatangan,
  formatNipDisplay,
} from '../lib/layananWargaService';
import { downloadWordDocx } from '../lib/wordDocxGenerator';
import { openPrintDialogSurat } from '../lib/suratHtmlPrinter';
import { addWatermarkToPhoto } from '../lib/canvasWatermarkService';
import { MasterPersyaratanModal } from './MasterPersyaratanModal';
import { DriveTemplateModal } from './DriveTemplateModal';
import { TemplateMatchPreviewModal } from './TemplateMatchPreviewModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  initGoogleAuth,
  subscribeGoogleAuthState,
  googleSignIn,
  logoutGoogle,
} from '../lib/googleAuthService';
import { SURAT_PRINT_DRIVE_FOLDER_URL } from '../lib/driveService';
import {
  saveDriveTemplateMapping,
  subscribeDriveTemplateMappings,
} from '../lib/driveTemplateService';
import {
  archiveSuratPrintToDrive,
  DriveArchiveResult,
  triggerBlobDownload,
} from '../lib/suratDriveArchiveService';

interface DashboardLayananInternalProps {
  activeAccount: UserAccount;
}

export const DashboardLayananInternal: React.FC<DashboardLayananInternalProps> = ({
  activeAccount,
}) => {
  const [internalTab, setInternalTab] = useState<'surat' | 'aduan'>('surat');
  const [isAksiOpen, setIsAksiOpen] = useState(false);
  const aksiMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (aksiMenuRef.current && !aksiMenuRef.current.contains(e.target as Node)) {
        setIsAksiOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const isKepling = activeAccount.role === 'kepling';
  const isSuperAdmin = activeAccount.role === 'super_admin';
  const isPimpinanAduan = canRoleViewAduanPimpinan(activeAccount.role);
  const keplingLingkunganNomor = getAccountLingkunganNumber(activeAccount) ?? undefined;

  // Data State
  const [permohonanList, setPermohonanList] = useState<PermohonanSurat[]>([]);
  const [aduanList, setAduanList] = useState<AduanWarga[]>([]);

  // Filtering State
  const [selectedLingkunganFilter, setSelectedLingkunganFilter] = useState<number | 'all'>(
    isKepling && keplingLingkunganNomor ? keplingLingkunganNomor : 'all'
  );
  const [selectedStatusSurat, setSelectedStatusSurat] = useState<string>('all');
  const [selectedStatusAduan, setSelectedStatusAduan] = useState<string>('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [visibleSuratCount, setVisibleSuratCount] = useState<number>(15);
  const [visibleAduanCount, setVisibleAduanCount] = useState<number>(15);

  // Modals State
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<{ url: string; title: string } | null>(null);
  const [revisiModalItem, setRevisiModalItem] = useState<PermohonanSurat | null>(null);
  const [catatanRevisiInput, setCatatanRevisiInput] = useState<string>('');

  // Penerbitan Surat Modal (Kasi / Super Admin)
  const [terbitModalItem, setTerbitModalItem] = useState<PermohonanSurat | null>(null);
  const [inputNomorUrut, setInputNomorUrut] = useState<string>('');
  const [inputTanggalSurat, setInputTanggalSurat] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [selectedPenandatanganKey, setSelectedPenandatanganKey] = useState<'lurah' | 'seklur' | 'custom'>('lurah');
  const [inputBarisAtasPejabat, setInputBarisAtasPejabat] = useState<string>(DEFAULT_PEJABAT_LURAH.barisAtas);
  const [inputNamaPejabat, setInputNamaPejabat] = useState<string>(DEFAULT_PEJABAT_LURAH.nama);
  const [inputJabatanPejabat, setInputJabatanPejabat] = useState<string>(DEFAULT_PEJABAT_LURAH.jabatan);
  const [inputPangkatPejabat, setInputPangkatPejabat] = useState<string>(DEFAULT_PEJABAT_LURAH.pangkat);
  const [inputNipPejabat, setInputNipPejabat] = useState<string>(DEFAULT_PEJABAT_LURAH.nip);
  const [isProcessingTerbit, setIsProcessingTerbit] = useState<boolean>(false);

  // Tindak Lanjut Aduan Modal (Selesai + optional foto berkop watermark)
  const [tindakLanjutAduanItem, setTindakLanjutAduanItem] = useState<AduanWarga | null>(null);
  const [fotoTindakLanjutRaw, setFotoTindakLanjutRaw] = useState<string>('');
  const [isApplyingWatermark, setIsApplyingWatermark] = useState<boolean>(false);
  const [catatanTindakLanjut, setCatatanTindakLanjut] = useState<string>('');

  // Pengelolaan Status & Hapus Aduan (Diterima, Diteruskan, Hapus Permanen Lurah)
  const [aduanActionNotice, setAduanActionNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [updatingAduanId, setUpdatingAduanId] = useState<string | null>(null);
  const [teruskanModalItem, setTeruskanModalItem] = useState<AduanWarga | null>(null);
  const [instansiTujuanInput, setInstansiTujuanInput] = useState<string>('');
  const [catatanTeruskanInput, setCatatanTeruskanInput] = useState<string>('');
  const [isSavingTeruskan, setIsSavingTeruskan] = useState<boolean>(false);
  const [deleteAduanTarget, setDeleteAduanTarget] = useState<AduanWarga | null>(null);
  const [isDeletingAduan, setIsDeletingAduan] = useState<boolean>(false);

  // Master Jenis & Persyaratan Surat Modal
  const [jenisSuratList, setJenisSuratList] = useState<MasterJenisSurat[]>(MASTER_JENIS_SURAT_DEFAULT);
  const [isKelolaSyaratOpen, setIsKelolaSyaratOpen] = useState<boolean>(false);
  const [isFormSyaratOpen, setIsFormSyaratOpen] = useState<boolean>(false);
  const [editingMasterSurat, setEditingMasterSurat] = useState<MasterJenisSurat | null>(null);

  // Google Drive Auto-Archive & Template Mapping State
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [needsGoogleAuth, setNeedsGoogleAuth] = useState<boolean>(true);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState<boolean>(false);
  const [uploadingSuratId, setUploadingSuratId] = useState<string | null>(null);
  const [driveMappings, setDriveMappings] = useState<Record<string, DriveTemplateMapping>>({});
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState<boolean>(false);
  const [confirmRearchiveTarget, setConfirmRearchiveTarget] = useState<{
    surat: PermohonanSurat;
    action: 'docx' | 'print' | 'drive';
  } | null>(null);
  const [pdfPreviewModal, setPdfPreviewModal] = useState<{
    url: string;
    fileName: string;
    title: string;
  } | null>(null);
  const [matchPreviewTarget, setMatchPreviewTarget] = useState<{
    surat: PermohonanSurat;
    action: 'docx' | 'print' | 'drive';
  } | null>(null);
  const [driveToast, setDriveToast] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
    link?: string;
    googleDocUrl?: string;
    docxUrl?: string;
  } | null>(null);

  // Google Auth Listener
  useEffect(() => {
    initGoogleAuth();
    const unsubAuth = subscribeGoogleAuthState(({ user, needsAuth }) => {
      setGoogleUser(user);
      setNeedsGoogleAuth(needsAuth);
    });
    return () => unsubAuth();
  }, []);

  // Real-time Subscriptions
  useEffect(() => {
    const unsubSurat = subscribePermohonanSurat(
      (items) => setPermohonanList(items),
      isKepling ? keplingLingkunganNomor : undefined
    );

    const unsubAduan = subscribeAduanWarga(
      (items) => setAduanList(filterAduanForAccount(items, activeAccount)),
      isKepling ? keplingLingkunganNomor : undefined,
      60,
      activeAccount.role
    );

    const unsubMasterSurat = subscribeMasterJenisSurat((items) => setJenisSuratList(items));
    const unsubTemplateMappings = subscribeDriveTemplateMappings((items) =>
      setDriveMappings(items)
    );

    return () => {
      if (typeof unsubSurat === 'function') unsubSurat();
      if (typeof unsubAduan === 'function') unsubAduan();
      if (typeof unsubMasterSurat === 'function') unsubMasterSurat();
      if (typeof unsubTemplateMappings === 'function') unsubTemplateMappings();
    };
  }, [isKepling, keplingLingkunganNomor, activeAccount]);

  useEffect(() => {
    setVisibleSuratCount(15);
    setVisibleAduanCount(15);
  }, [internalTab, selectedLingkunganFilter, selectedStatusSurat, selectedStatusAduan, searchKeyword]);

  // Filtered Permohonan
  const filteredPermohonan = useMemo(() => {
    return permohonanList.filter((item) => {
      // Filter Lingkungan
      if (isKepling && keplingLingkunganNomor) {
        if (item.nomorLingkungan !== keplingLingkunganNomor) return false;
      } else if (selectedLingkunganFilter !== 'all') {
        if (item.nomorLingkungan !== selectedLingkunganFilter) return false;
      }

      // Filter Status
      if (selectedStatusSurat !== 'all' && item.status !== selectedStatusSurat) {
        return false;
      }

      // Keyword
      if (searchKeyword.trim()) {
        const kw = searchKeyword.toLowerCase();
        const matchName = item.namaPemohon.toLowerCase().includes(kw);
        const matchNik = item.nikPemohon.includes(kw);
        const matchId = item.id.toLowerCase().includes(kw);
        if (!matchName && !matchNik && !matchId) return false;
      }

      return true;
    });
  }, [permohonanList, isKepling, keplingLingkunganNomor, selectedLingkunganFilter, selectedStatusSurat, searchKeyword]);

  // Daftar aduan tersaring sesuai hak akses peran & normalisasi wilayah lingkungan
  const visibleAduanList = useMemo(
    () => filterAduanForAccount(aduanList, activeAccount),
    [aduanList, activeAccount]
  );

  // Aduan status counts (respecting role visibility & Lingkungan filter)
  const aduanStatusCounts = useMemo(() => {
    const scoped = visibleAduanList.filter((item) => {
      if (!isKepling && selectedLingkunganFilter !== 'all') {
        return getAduanLingkunganNumber(item) === selectedLingkunganFilter;
      }
      return true;
    });
    const counts = { all: scoped.length, baru: 0, diterima: 0, diteruskan: 0, selesai: 0 };
    for (const item of scoped) {
      const norm = normalizeAduanStatus(item.status);
      if (norm === 'baru') counts.baru += 1;
      else if (norm === 'diterima') counts.diterima += 1;
      else if (norm === 'diteruskan') counts.diteruskan += 1;
      else if (norm === 'selesai') counts.selesai += 1;
    }
    return counts;
  }, [visibleAduanList, isKepling, selectedLingkunganFilter]);

  // Filtered Aduan
  const filteredAduan = useMemo(() => {
    return visibleAduanList.filter((item) => {
      if (!isKepling && selectedLingkunganFilter !== 'all') {
        if (getAduanLingkunganNumber(item) !== selectedLingkunganFilter) return false;
      }

      if (selectedStatusAduan !== 'all') {
        const norm = normalizeAduanStatus(item.status);
        if (norm !== selectedStatusAduan) return false;
      }

      if (searchKeyword.trim()) {
        const kw = searchKeyword.toLowerCase();
        const matchPelapor = (item.namaPelapor || '').toLowerCase().includes(kw);
        const matchId = (item.id || '').toLowerCase().includes(kw);
        const matchKategori = (item.kategori || '').toLowerCase().includes(kw);
        const matchDeskripsi = (item.deskripsi || '').toLowerCase().includes(kw);
        const matchAlamat = (item.alamatLokasi || '').toLowerCase().includes(kw);
        const matchPatokan = (item.patokanLokasi || '').toLowerCase().includes(kw);
        const matchInstansi = (item.instansiTujuan || '').toLowerCase().includes(kw);
        if (
          !matchPelapor &&
          !matchId &&
          !matchKategori &&
          !matchDeskripsi &&
          !matchAlamat &&
          !matchPatokan &&
          !matchInstansi
        ) {
          return false;
        }
      }

      return true;
    });
  }, [visibleAduanList, isKepling, selectedLingkunganFilter, selectedStatusAduan, searchKeyword]);

  // Quick Action Kepling: Validasi Berkas
  const handleValidasiBerkasKepling = async (item: PermohonanSurat) => {
    const confirmVal = window.confirm(
      `Validasi berkas permohonan dari ${item.namaPemohon}?\nBerkas akan diteruskan ke Kasi Pemerintahan & Lurah untuk penerbitan surat resmi.`
    );
    if (!confirmVal) return;

    try {
      await updateStatusPermohonanSurat(item.id, {
        status: 'Tervalidasi Kepling',
        diverifikasiOlehKeplingId: activeAccount.id,
        diverifikasiOlehKeplingNama: activeAccount.nama,
        diverifikasiKeplingAt: new Date().toISOString(),
      });
    } catch (e: any) {
      alert(`Gagal memvalidasi berkas di Firestore: ${e?.message || e}`);
    }
  };

  // Quick Action: Tolak / Minta Revisi
  const handleSimpanRevisi = async () => {
    if (!revisiModalItem || !catatanRevisiInput.trim()) return;

    try {
      await updateStatusPermohonanSurat(revisiModalItem.id, {
        status: 'Perlu Revisi',
        catatanKepling: catatanRevisiInput.trim(),
      });
      setRevisiModalItem(null);
      setCatatanRevisiInput('');
    } catch (e: any) {
      alert(`Gagal menyimpan catatan revisi ke Firestore: ${e?.message || e}`);
    }
  };

  // Helper pilih preset penandatangan resmi
  const handleSelectPenandatanganPreset = (key: 'lurah' | 'seklur') => {
    const preset = PEJABAT_PENANDATANGAN_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    setSelectedPenandatanganKey(key);
    setInputBarisAtasPejabat(preset.barisAtas);
    setInputJabatanPejabat(preset.jabatan);
    setInputNamaPejabat(preset.nama);
    setInputPangkatPejabat(preset.pangkat);
    setInputNipPejabat(preset.nip);
  };

  // Quick Action: Buka Modal Penerbitan Surat
  const handleOpenTerbitModal = (item: PermohonanSurat) => {
    setTerbitModalItem(item);
    // Auto generate sequential number suggestion
    const nextNum = String(Math.floor(Math.random() * 80) + 1).padStart(3, '0');
    setInputNomorUrut(item.nomorUrutInput || nextNum);
    setInputTanggalSurat(item.tanggalSurat || new Date().toISOString().split('T')[0]);
    const resolved = resolvePenandatangan(item);
    setInputBarisAtasPejabat(resolved.barisAtas);
    setInputNamaPejabat(resolved.nama);
    setInputJabatanPejabat(resolved.jabatan);
    setInputPangkatPejabat(resolved.pangkat);
    setInputNipPejabat(resolved.nipDisplay);

    if (/ernita\s+perangin/i.test(resolved.nama)) {
      setSelectedPenandatanganKey('seklur');
    } else if (/feriyanto\s+arapenta/i.test(resolved.nama)) {
      setSelectedPenandatanganKey('lurah');
    } else {
      setSelectedPenandatanganKey('custom');
    }
  };

  // Helper Format Nomor Surat Resmi
  const computedNomorSuratResmi = useMemo(() => {
    if (!terbitModalItem) return '';
    const now = new Date(inputTanggalSurat || Date.now());
    const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const romanMonth = romanMonths[now.getMonth()];
    const year = now.getFullYear();
    const cleanNum = inputNomorUrut.trim() || '001';
    return `${terbitModalItem.prefixNomorSurat}${cleanNum}/KM/${romanMonth}/${year}`;
  }, [terbitModalItem, inputNomorUrut, inputTanggalSurat]);

  // Simpan & Setujui Surat
  const handleSimpanPenerbitan = async () => {
    if (!terbitModalItem) return;
    setIsProcessingTerbit(true);

    try {
      const updated = await updateStatusPermohonanSurat(terbitModalItem.id, {
        status: 'Disetujui & Diterbitkan',
        nomorSuratResmi: computedNomorSuratResmi,
        nomorUrutInput: inputNomorUrut.trim(),
        tanggalSurat: inputTanggalSurat,
        penandatanganBarisAtas: inputBarisAtasPejabat.trim(),
        penandatanganNama: inputNamaPejabat.trim(),
        penandatanganJabatan: inputJabatanPejabat.trim(),
        penandatanganPangkat: inputPangkatPejabat.trim(),
        penandatanganNip: formatNipDisplay(inputNipPejabat),
        disetujuiAt: new Date().toISOString(),
      });

      setTerbitModalItem(null);
    } catch (e: any) {
      alert(`Gagal menyimpan penerbitan surat: ${e.message}`);
    } finally {
      setIsProcessingTerbit(false);
    }
  };

  const showAduanNotice = (type: 'success' | 'error', message: string) => {
    setAduanActionNotice({ type, message });
    setTimeout(() => {
      setAduanActionNotice((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  // Aksi 1: Tandai "Sudah Diterima"
  const handleTandaiDiterima = async (aduan: AduanWarga) => {
    setUpdatingAduanId(aduan.id);
    try {
      const petugasNama = activeAccount.nama;
      const petugasRole = activeAccount.jabatan || activeAccount.role;
      await updateStatusAduanWarga(
        aduan.id,
        {
          status: 'diterima',
          ditindaklanjutiOleh: petugasNama,
          ditindaklanjutiRole: petugasRole,
        },
        {
          existingRiwayat: aduan.riwayatStatus,
          petugas: petugasNama,
          role: petugasRole,
          catatan: 'Pengaduan telah diterima dan diverifikasi oleh pihak Kelurahan Mangga.',
        }
      );
      showAduanNotice('success', `Tiket ${aduan.id} diperbarui menjadi "Sudah Diterima".`);
    } catch (e: any) {
      showAduanNotice('error', `Gagal memperbarui status: ${e?.message || e}`);
    } finally {
      setUpdatingAduanId(null);
    }
  };

  // Aksi 2: Simpan "Diteruskan ke Instansi Terkait"
  const handleSimpanTeruskan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teruskanModalItem || !instansiTujuanInput.trim()) return;
    setIsSavingTeruskan(true);
    try {
      const petugasNama = activeAccount.nama;
      const petugasRole = activeAccount.jabatan || activeAccount.role;
      const instansiClean = instansiTujuanInput.trim();
      const catatanClean = catatanTeruskanInput.trim();

      const updates: Partial<AduanWarga> = {
        status: 'diteruskan',
        instansiTujuan: instansiClean,
        ditindaklanjutiOleh: petugasNama,
        ditindaklanjutiRole: petugasRole,
      };
      if (catatanClean) {
        updates.catatanPetugas = catatanClean;
      }

      await updateStatusAduanWarga(teruskanModalItem.id, updates, {
        existingRiwayat: teruskanModalItem.riwayatStatus,
        petugas: petugasNama,
        role: petugasRole,
        instansiTujuan: instansiClean,
        catatan: catatanClean || `Diteruskan kepada ${instansiClean}.`,
      });

      showAduanNotice(
        'success',
        `Tiket ${teruskanModalItem.id} diteruskan ke ${instansiClean}.`
      );
      setTeruskanModalItem(null);
      setInstansiTujuanInput('');
      setCatatanTeruskanInput('');
    } catch (err: any) {
      showAduanNotice('error', `Gagal meneruskan aduan: ${err?.message || err}`);
    } finally {
      setIsSavingTeruskan(false);
    }
  };

  // Aksi 3: Tandai "Selesai" (Catatan Penyelesaian opsional + Foto Watermark opsional)
  const handleProsesWatermarkAduan = async () => {
    if (!tindakLanjutAduanItem) return;

    setIsApplyingWatermark(true);
    try {
      const petugasNama = activeAccount.nama;
      const petugasRole = activeAccount.jabatan || activeAccount.role;
      const catatanClean = catatanTindakLanjut.trim();
      let watermarkedFoto = '';

      if (fotoTindakLanjutRaw) {
        watermarkedFoto = await addWatermarkToPhoto(fotoTindakLanjutRaw, {
          lingkungan: tindakLanjutAduanItem.lingkungan,
          petugasNama,
          petugasRole,
          koordinatText: tindakLanjutAduanItem.koordinatGps
            ? `${tindakLanjutAduanItem.koordinatGps.latitude}, ${tindakLanjutAduanItem.koordinatGps.longitude}`
            : tindakLanjutAduanItem.alamatLokasi || undefined,
          catatan: catatanClean,
        });
      }

      const updates: Partial<AduanWarga> = {
        status: 'selesai',
        catatanPetugas:
          catatanClean || 'Pengaduan telah selesai ditindaklanjuti oleh Kelurahan Mangga.',
        ditindaklanjutiOleh: petugasNama,
        ditindaklanjutiRole: petugasRole,
        selesaiAt: new Date().toISOString(),
      };
      if (watermarkedFoto) {
        updates.fotoTindakLanjut = watermarkedFoto;
      }

      await updateStatusAduanWarga(tindakLanjutAduanItem.id, updates, {
        existingRiwayat: tindakLanjutAduanItem.riwayatStatus,
        petugas: petugasNama,
        role: petugasRole,
        instansiTujuan: tindakLanjutAduanItem.instansiTujuan,
        catatan: updates.catatanPetugas,
      });

      showAduanNotice('success', `Tiket ${tindakLanjutAduanItem.id} berhasil ditandai "Selesai".`);
      setTindakLanjutAduanItem(null);
      setFotoTindakLanjutRaw('');
      setCatatanTindakLanjut('');
    } catch (e: any) {
      showAduanNotice('error', `Gagal menyelesaikan aduan: ${e?.message || e}`);
    } finally {
      setIsApplyingWatermark(false);
    }
  };

  // Aksi 4: Hapus Aduan Permanen (KHUSUS Lurah / super_admin)
  const handleConfirmDeleteAduan = async () => {
    if (!deleteAduanTarget || !isSuperAdmin) return;
    setIsDeletingAduan(true);
    try {
      const deletedId = deleteAduanTarget.id;
      await deleteAduanWarga(deletedId);
      setDeleteAduanTarget(null);
      showAduanNotice('success', `Aduan ${deletedId} berhasil dihapus permanen dari server.`);
    } catch (e: any) {
      showAduanNotice('error', `Gagal menghapus aduan: ${e?.message || e}`);
    } finally {
      setIsDeletingAduan(false);
    }
  };

  // Google Drive Auth & Auto-Archive Handlers
  const handleConnectGoogleDrive = async () => {
    setIsConnectingGoogle(true);
    setDriveToast(null);
    try {
      const res = await googleSignIn();
      setDriveToast({
        type: 'success',
        message: `Google Drive terhubung (${res.user.email || 'Akun Google'}). Semua hasil cetak akan otomatis tersimpan ke folder Drive Kelurahan.`,
        link: SURAT_PRINT_DRIVE_FOLDER_URL,
      });
    } catch (err: any) {
      const msg =
        err?.code === 'auth/popup-closed-by-user'
          ? 'Jendela masuk Google ditutup sebelum selesai.'
          : err?.message || 'Gagal menghubungkan akun Google Drive.';
      setDriveToast({ type: 'error', message: msg });
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogleDrive = async () => {
    try {
      await logoutGoogle();
      setDriveToast({
        type: 'info',
        message: 'Koneksi Google Drive telah diputuskan.',
      });
    } catch (err: any) {
      setDriveToast({ type: 'error', message: err?.message || 'Gagal keluar dari Google.' });
    }
  };

  const syncedTemplateCount = useMemo(
    () => jenisSuratList.filter((j) => Boolean(driveMappings[j.id]?.driveFileId)).length,
    [jenisSuratList, driveMappings]
  );

  const runDriveArchive = async (
    surat: PermohonanSurat,
    format: 'pdf' | 'docx',
    archiveOptions?: {
      customMappingsOverride?: Record<string, string>;
      perPrintOverrides?: Record<string, string>;
    }
  ): Promise<DriveArchiveResult | null> => {
    setUploadingSuratId(surat.id);
    try {
      const result = await archiveSuratPrintToDrive(surat, format, archiveOptions);
      if (result.status === 'uploaded') {
        setDriveToast({
          type: 'success',
          message: result.message,
          link: result.webViewLink || SURAT_PRINT_DRIVE_FOLDER_URL,
          googleDocUrl: result.googleDocUrl,
          docxUrl: result.docxUrl,
        });
      } else if (result.status === 'needs_auth') {
        setDriveToast({
          type: 'info',
          message: result.message,
        });
      } else {
        setDriveToast({
          type: 'error',
          message: result.message,
        });
      }
      return result;
    } finally {
      setUploadingSuratId(null);
    }
  };

  const closePdfPreviewModal = () => {
    if (pdfPreviewModal?.url) {
      URL.revokeObjectURL(pdfPreviewModal.url);
    }
    setPdfPreviewModal(null);
  };

  const executeSuratExportAction = async (
    surat: PermohonanSurat,
    action: 'docx' | 'print' | 'drive',
    shouldArchiveToDrive: boolean,
    archiveOptions?: {
      customMappingsOverride?: Record<string, string>;
      perPrintOverrides?: Record<string, string>;
    }
  ) => {
    if (!shouldArchiveToDrive) {
      if (action === 'docx') {
        await downloadWordDocx(surat);
      } else if (action === 'print') {
        openPrintDialogSurat(surat);
      }
      return;
    }

    if (action === 'drive' && needsGoogleAuth) {
      setIsConnectingGoogle(true);
      try {
        await googleSignIn();
      } catch (err: any) {
        setDriveToast({
          type: 'error',
          message: err?.message || 'Masuk dengan Google dibatalkan.',
        });
        return;
      } finally {
        setIsConnectingGoogle(false);
      }
    }

    const result = await runDriveArchive(
      surat,
      action === 'docx' ? 'docx' : 'pdf',
      archiveOptions
    );

    if (action === 'docx') {
      if (
        result?.status === 'uploaded' &&
        result.usedDriveTemplate &&
        result.docxBlob &&
        result.docxFileName
      ) {
        triggerBlobDownload(result.docxBlob, result.docxFileName);
      } else {
        await downloadWordDocx(surat);
      }
    } else if (action === 'print') {
      if (result?.status === 'uploaded' && result.usedDriveTemplate && result.pdfBlob) {
        if (pdfPreviewModal?.url) {
          URL.revokeObjectURL(pdfPreviewModal.url);
        }
        const blobUrl = URL.createObjectURL(result.pdfBlob);
        setPdfPreviewModal({
          url: blobUrl,
          fileName: result.fileName || `Surat_${surat.namaPemohon}.pdf`,
          title: `Pratinjau PDF (Template Drive) · ${surat.namaPemohon}`,
        });
      } else {
        openPrintDialogSurat(surat);
      }
    }
  };

  const triggerExportOrMatchPreview = async (
    surat: PermohonanSurat,
    action: 'docx' | 'print' | 'drive'
  ) => {
    const linkedTemplate = driveMappings[surat.jenisSuratId];
    if (!needsGoogleAuth && linkedTemplate?.driveFileId) {
      setMatchPreviewTarget({ surat, action });
      return;
    }
    await executeSuratExportAction(surat, action, true);
  };

  const handleUnduhWordDanArsip = async (surat: PermohonanSurat) => {
    if (needsGoogleAuth) {
      await downloadWordDocx(surat);
      setDriveToast({
        type: 'info',
        message:
          'File Word (.docx) bawaan terunduh. Klik "Sign in with Google" di atas untuk memakai template Drive asli & simpan otomatis ke folder tujuan.',
      });
      return;
    }
    if (surat.driveArchivedUrl) {
      setConfirmRearchiveTarget({ surat, action: 'docx' });
      return;
    }
    await triggerExportOrMatchPreview(surat, 'docx');
  };

  const handleCetakHtmlDanArsip = async (surat: PermohonanSurat) => {
    if (needsGoogleAuth) {
      openPrintDialogSurat(surat);
      setDriveToast({
        type: 'info',
        message:
          'Dokumen cetak dibuka. Klik "Sign in with Google" di atas untuk memakai template Drive asli & simpan PDF/Word otomatis ke folder tujuan.',
      });
      return;
    }
    if (surat.driveArchivedUrl) {
      setConfirmRearchiveTarget({ surat, action: 'print' });
      return;
    }
    await triggerExportOrMatchPreview(surat, 'print');
  };

  const handleSimpanPdfKeDrive = async (surat: PermohonanSurat) => {
    if (!needsGoogleAuth && surat.driveArchivedUrl) {
      setConfirmRearchiveTarget({ surat, action: 'drive' });
      return;
    }
    await triggerExportOrMatchPreview(surat, 'drive');
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 font-sans">
      {/* Compact White Header Card — Clean Light Civic */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs mb-4">
        {/* Row 1: Title + Compact Lingkungan/Status Filter */}
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight truncate">
              Surat &amp; Pengaduan Warga
            </h1>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5 truncate">
              {isKepling
                ? `Verifikasi Wilayah: ${activeAccount.lingkungan || 'Lingkungan Anda'}`
                : 'Validasi permohonan surat resmi & pengawasan tindak lanjut aduan 24 Lingkungan'}
            </p>
          </div>

          <div className="shrink-0">
            {!isKepling ? (
              <select
                aria-label="Filter Lingkungan"
                value={selectedLingkunganFilter}
                onChange={(e) =>
                  setSelectedLingkunganFilter(
                    e.target.value === 'all' ? 'all' : Number(e.target.value)
                  )
                }
                className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669] cursor-pointer"
              >
                <option value="all">Semua Lingk.</option>
                {Array.from({ length: 24 }, (_, i) => i + 1).map((num) => (
                  <option key={num} value={num}>
                    Lingk. {num}
                  </option>
                ))}
              </select>
            ) : (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                {activeAccount.lingkungan || 'Wilayah Anda'}
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Single-line Action Bar (Primary CTA + Aksi Dropdown) */}
        <div className="flex items-center justify-between gap-2 mt-3">
          <div className="flex items-center gap-2">
            {isSuperAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setEditingMasterSurat(null);
                  setIsFormSyaratOpen(true);
                }}
                className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Tambah Persyaratan</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(true)}
                className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Template Surat Drive</span>
              </button>
            )}

            {/* Secondary Dropdown: Aksi (holds Drive & Master Persyaratan actions) */}
            <div ref={aksiMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsAksiOpen((prev) => !prev)}
                aria-expanded={isAksiOpen}
                aria-haspopup="menu"
                className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Aksi</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                    isAksiOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isAksiOpen && (
                <div
                  role="menu"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-64 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-40 space-y-0.5 animate-fade-in"
                >
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAksiOpen(false);
                        setIsKelolaSyaratOpen(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <FilePlus2 className="w-4 h-4 text-[#059669] shrink-0" />
                      <span>Kelola Daftar Persyaratan</span>
                    </button>
                  )}

                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAksiOpen(false);
                        setIsTemplateModalOpen(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>Template Surat Drive</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                        {syncedTemplateCount}/{jenisSuratList.length}
                      </span>
                    </button>
                  )}

                  <a
                    href={SURAT_PRINT_DRIVE_FOLDER_URL}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setIsAksiOpen(false)}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700"
                  >
                    <FolderOpen className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="flex-1">Buka Folder Drive</span>
                    <ExternalLink className="w-3 h-3 text-slate-400" />
                  </a>

                  {needsGoogleAuth ? (
                    <button
                      type="button"
                      disabled={isConnectingGoogle}
                      onClick={() => {
                        setIsAksiOpen(false);
                        handleConnectGoogleDrive();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-emerald-50 text-left flex items-center gap-2 text-xs font-semibold text-[#059669] cursor-pointer disabled:opacity-50"
                    >
                      <UploadCloud className="w-4 h-4 shrink-0" />
                      <span>{isConnectingGoogle ? 'Menghubungkan...' : 'Hubungkan Google Drive'}</span>
                    </button>
                  ) : (
                    <div className="pt-1 mt-1 border-t border-slate-100">
                      <div className="px-2.5 py-1 text-[10px] text-slate-500 truncate">
                        Drive: {googleUser?.email || 'Terhubung'}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAksiOpen(false);
                          handleDisconnectGoogleDrive();
                        }}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 text-left flex items-center gap-2 text-xs font-semibold text-rose-600 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Putuskan Google Drive</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Subtle Drive status pill on desktop */}
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
              !needsGoogleAuth
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5 shrink-0" />
            <span>
              {!needsGoogleAuth
                ? `Drive Aktif (${syncedTemplateCount}/${jenisSuratList.length})`
                : 'Drive Belum Terhubung'}
            </span>
          </span>
        </div>
      </div>

      {/* 2x2 KPI Summary Cards Above the Fold */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <button
          type="button"
          onClick={() => setInternalTab('surat')}
          className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 text-left transition-colors cursor-pointer"
        >
          <span className="text-xs font-medium text-slate-500 block truncate">Permohonan Surat</span>
          <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums mt-1">
            {filteredPermohonan.length}
          </p>
          <span className="inline-flex mt-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold tabular-nums">
            {filteredPermohonan.filter((p) => p.status === 'Disetujui & Diterbitkan').length} Terbit
          </span>
        </button>

        <button
          type="button"
          onClick={() => setInternalTab('surat')}
          className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 text-left transition-colors cursor-pointer"
        >
          <span className="text-xs font-medium text-slate-500 block truncate">Surat Diproses</span>
          <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums mt-1">
            {filteredPermohonan.filter((p) => p.status !== 'Disetujui & Diterbitkan' && p.status !== 'Ditolak').length}
          </p>
          <span className="inline-flex mt-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
            Perlu Tindak Lanjut
          </span>
        </button>

        <button
          type="button"
          onClick={() => setInternalTab('aduan')}
          className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 text-left transition-colors cursor-pointer"
        >
          <span className="text-xs font-medium text-slate-500 block truncate">Total Aduan Warga</span>
          <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums mt-1">
            {aduanStatusCounts.all}
          </p>
          <span className="inline-flex mt-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold tabular-nums">
            {aduanStatusCounts.selesai} Selesai
          </span>
        </button>

        <button
          type="button"
          onClick={() => setInternalTab('aduan')}
          className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 text-left transition-colors cursor-pointer"
        >
          <span className="text-xs font-medium text-slate-500 block truncate">Aduan Aktif</span>
          <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums mt-1">
            {aduanStatusCounts.baru + aduanStatusCounts.diterima + aduanStatusCounts.diteruskan}
          </p>
          <span className="inline-flex mt-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold tabular-nums">
            {aduanStatusCounts.baru} Baru
          </span>
        </button>
      </div>

      {/* Toast Status Upload Google Drive */}
      {driveToast && (
        <div
          className={`rounded-2xl border px-4 py-3 mb-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs ${
            driveToast.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : driveToast.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : 'bg-blue-50 border-blue-300 text-blue-900'
          }`}
        >
          <div className="font-semibold flex items-center gap-2">
            {driveToast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : driveToast.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <UploadCloud className="w-4 h-4 text-blue-600 shrink-0" />
            )}
            <span>{driveToast.message}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {driveToast.link && (
              <a
                href={driveToast.link}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1 rounded-lg bg-white border border-current font-bold inline-flex items-center gap-1 hover:opacity-90 whitespace-nowrap"
              >
                <span>Buka PDF</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {driveToast.docxUrl && (
              <a
                href={driveToast.docxUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1 rounded-lg bg-white border border-current font-bold inline-flex items-center gap-1 hover:opacity-90 whitespace-nowrap"
              >
                <span>Word (.docx)</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {driveToast.googleDocUrl && (
              <a
                href={driveToast.googleDocUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1 rounded-lg bg-white border border-current font-bold inline-flex items-center gap-1 hover:opacity-90 whitespace-nowrap"
              >
                <span>Google Docs</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setDriveToast(null)}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              aria-label="Tutup notifikasi Drive"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Segmented Control & Global Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div className="grid grid-cols-2 lg:inline-flex p-1 bg-white border border-slate-200/80 rounded-xl shadow-xs w-full lg:w-auto gap-1">
          <button
            type="button"
            onClick={() => setInternalTab('surat')}
            className={`min-h-[40px] py-2 px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
              internalTab === 'surat'
                ? 'bg-[#059669] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <FileText className={`w-4 h-4 shrink-0 ${internalTab === 'surat' ? 'text-white' : 'text-[#059669]'}`} />
            <span className="truncate">Permohonan Surat</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums shrink-0 ${
              internalTab === 'surat' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
            }`}>
              {filteredPermohonan.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setInternalTab('aduan')}
            className={`min-h-[40px] py-2 px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer ${
              internalTab === 'aduan'
                ? 'bg-[#059669] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className={`w-4 h-4 shrink-0 ${internalTab === 'aduan' ? 'text-white' : 'text-rose-500'}`} />
            <span className="truncate">Aduan Warga</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums shrink-0 ${
              internalTab === 'aduan' ? 'bg-white/20 text-white' : 'bg-rose-50 text-rose-700'
            }`}>
              {filteredAduan.length}
            </span>
          </button>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            placeholder="Cari Nama, NIK, No. Tiket..."
            className="w-full h-10 pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 text-sm sm:text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669]"
          />
        </div>
      </div>

      {/* Filter Bar (Status untuk Surat & Aduan) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 mb-5 shadow-xs flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 text-xs">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
          {/* Status Selector / Filter Tabs */}
          {internalTab === 'surat' ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
              <span className="text-slate-500 font-semibold">Status Surat:</span>
              <select
                value={selectedStatusSurat}
                onChange={(e) => setSelectedStatusSurat(e.target.value)}
                className="w-full sm:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-[#059669]/30"
              >
                <option value="all">Semua Status</option>
                <option value="Menunggu Validasi Kepling">Menunggu Validasi Kepling</option>
                <option value="Tervalidasi Kepling">Tervalidasi Kepling</option>
                <option value="Disetujui & Diterbitkan">Disetujui &amp; Diterbitkan</option>
                <option value="Perlu Revisi">Perlu Revisi</option>
                <option value="Ditolak">Ditolak</option>
              </select>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter status aduan warga">
              {[
                { key: 'all', label: 'Semua', count: aduanStatusCounts.all },
                { key: 'baru', label: 'Baru', count: aduanStatusCounts.baru },
                { key: 'diterima', label: 'Diterima', count: aduanStatusCounts.diterima },
                { key: 'diteruskan', label: 'Diteruskan', count: aduanStatusCounts.diteruskan },
                { key: 'selesai', label: 'Selesai', count: aduanStatusCounts.selesai },
              ].map((tab) => {
                const active = selectedStatusAduan === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedStatusAduan(tab.key);
                      setVisibleAduanCount(15);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer inline-flex items-center gap-1.5 tabular-nums ${
                      active
                        ? 'bg-[#059669] text-white border-[#059669] shadow-xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10.5px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-slate-500 border border-slate-200/80'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="text-slate-500 font-mono text-[11px] tabular-nums">
          {internalTab === 'surat'
            ? `${filteredPermohonan.length} permohonan surat ditemukan`
            : `${filteredAduan.length} pengaduan warga ditemukan`}
        </div>
      </div>

      {/* ============================================================= */}
      {/* LIST PERMOHONAN SURAT                                         */}
      {/* ============================================================= */}
      {internalTab === 'surat' && (
        <div className="space-y-4">
          {filteredPermohonan.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500">
              <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="font-bold text-base text-slate-700 mb-1">Belum Ada Permohonan Surat</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Permohonan baru dari warga akan otomatis muncul di sini dan membunyikan notifikasi real-time.
              </p>
            </div>
          ) : (
            <>
            {filteredPermohonan.slice(0, visibleSuratCount).map((surat) => {
              const isUsaha = surat.jenisSuratId === 'domisili_usaha';
              const isDiri = surat.jenisSuratId === 'domisili_diri';
              const isPenghasilan = surat.jenisSuratId === 'penghasilan';

              return (
                <div
                  key={surat.id}
                  className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow"
                >
                  {/* Top Bar Card */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 pb-4 border-b border-slate-100">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                          {surat.lingkungan}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          Tiket: {surat.id}
                        </span>
                        <span className="text-xs text-slate-400 hidden sm:inline">·</span>
                        <span className="text-xs text-slate-500">
                          {new Date(surat.createdAt).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-black text-slate-900">{surat.namaPemohon}</h3>
                      <p className="text-xs text-slate-500 font-mono break-all">
                        NIK: {surat.nikPemohon} · Pengantar: {surat.nomorSuratPengantar}
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                          surat.status === 'Disetujui & Diterbitkan'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : surat.status === 'Tervalidasi Kepling'
                            ? 'bg-blue-100 text-blue-800 border border-blue-300'
                            : surat.status === 'Perlu Revisi'
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : 'bg-amber-100 text-amber-800 border border-amber-300'
                        }`}
                      >
                        {surat.status}
                      </span>
                      {surat.nomorSuratResmi && (
                        <div className="text-xs font-mono font-bold text-slate-700 mt-1">
                          No: {surat.nomorSuratResmi}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="my-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    {/* Kolom 1: Detail Surat */}
                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/70 space-y-1.5">
                      <div className="font-bold text-slate-800 text-[13px] text-amber-700 mb-1">
                        {surat.namaJenisSurat}
                      </div>
                      <div>
                        <span className="text-slate-400">Keperluan: </span>
                        <span className="font-semibold text-slate-700">{surat.tujuanPermohonan}</span>
                      </div>
                      {isUsaha && (
                        <>
                          <div>
                            <span className="text-slate-400">Nama Usaha: </span>
                            <span className="font-semibold text-slate-700">{surat.jenisUsaha}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Lokasi: </span>
                            <span className="font-semibold text-slate-700">{surat.alamatUsaha}</span>
                          </div>
                        </>
                      )}
                      {isDiri && (
                        <div>
                          <span className="text-slate-400">Domisili: </span>
                          <span className="font-semibold text-slate-700">{surat.alamatDomisili}</span>
                        </div>
                      )}
                      {isPenghasilan && (
                        <>
                          <div>
                            <span className="text-slate-400">Penghasilan: </span>
                            <span className="font-bold text-emerald-700">{surat.penghasilanPerBulan}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Tanggungan: </span>
                            <span className="font-bold text-slate-700">{surat.jumlahTanggungan} Jiwa</span>
                          </div>
                        </>
                      )}
                      {!isUsaha && !isDiri && !isPenghasilan && surat.keteranganTambahan && (
                        <div>
                          <span className="text-slate-400">Keterangan: </span>
                          <span className="font-semibold text-slate-700">{surat.keteranganTambahan}</span>
                        </div>
                      )}
                    </div>

                    {/* Kolom 2: Kontak & Alamat KTP */}
                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/70 space-y-1.5">
                      <div>
                        <span className="text-slate-400">Alamat KTP: </span>
                        <span className="font-semibold text-slate-700">{surat.alamat}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">TTL / Agama: </span>
                        <span className="font-semibold text-slate-700">
                          {surat.tempatTanggalLahir} · {surat.agama}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Pekerjaan: </span>
                        <span className="font-semibold text-slate-700">{surat.pekerjaan}</span>
                      </div>
                      <div className="pt-2 flex items-center gap-2">
                        <a
                          href={`https://wa.me/62${surat.noWhatsapp.replace(/^0/, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>WhatsApp Pemohon</span>
                        </a>
                      </div>
                    </div>

                    {/* Kolom 3: Berkas Lampiran */}
                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/70">
                      <div className="font-bold text-slate-700 mb-2">Berkas Lampiran Persyaratan:</div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl({ url: surat.fotoKK, title: `Foto KK - ${surat.namaPemohon}` })}
                          className="min-h-[40px] p-2 rounded-xl border border-slate-300 bg-white hover:border-amber-500 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Foto KK</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl({ url: surat.fotoKTP, title: `Foto KTP - ${surat.namaPemohon}` })}
                          className="min-h-[40px] p-2 rounded-xl border border-slate-300 bg-white hover:border-amber-500 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Foto KTP</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl({ url: surat.fotoPengantar, title: `Foto Surat Pengantar - ${surat.namaPemohon}` })}
                          className="min-h-[40px] p-2 rounded-xl border border-slate-300 bg-white hover:border-amber-500 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Pengantar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl({ url: surat.fotoPBB, title: `Foto Bukti PBB - ${surat.namaPemohon}` })}
                          className="min-h-[40px] p-2 rounded-xl border border-slate-300 bg-white hover:border-amber-500 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Bukti PBB</span>
                        </button>
                        {surat.fotoPernyataan && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhotoUrl({
                                url: surat.fotoPernyataan!,
                                title: `${
                                  isPenghasilan
                                    ? 'Foto Surat Pernyataan Penghasilan'
                                    : 'Foto Berkas Pendukung Tambahan'
                                } - ${surat.namaPemohon}`,
                              })
                            }
                            className="col-span-2 min-h-[40px] p-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              {isPenghasilan
                                ? 'Surat Pernyataan Penghasilan'
                                : 'Berkas Pendukung Tambahan'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Action Strip */}
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Aksi Khusus Kepling */}
                      {isKepling && surat.status === 'Menunggu Validasi Kepling' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleValidasiBerkasKepling(surat)}
                            className="flex-1 sm:flex-none min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>Validasi Berkas</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRevisiModalItem(surat);
                              setCatatanRevisiInput('');
                            }}
                            className="flex-1 sm:flex-none min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                            <span>Minta Revisi / Tolak</span>
                          </button>
                        </>
                      )}

                      {/* Aksi Khusus Kasi / Super Admin */}
                      {!isKepling && (
                        <>
                          {surat.status !== 'Disetujui & Diterbitkan' ? (
                            <button
                              type="button"
                              onClick={() => handleOpenTerbitModal(surat)}
                              className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                            >
                              <FileCheck className="w-4 h-4 shrink-0" />
                              <span>Penerbitan Nomor Surat</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenTerbitModal(surat)}
                              className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Settings className="w-4 h-4 text-slate-500 shrink-0" />
                              <span>Ubah Nomor &amp; TTD</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    {/* Tombol Ekspor Word (.docx), Cetak Langsung & Simpan Otomatis ke Google Drive */}
                    <div className="flex flex-wrap items-center gap-2">
                      {surat.driveArchivedUrl && (
                        <a
                          href={surat.driveArchivedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          title={surat.driveArchivedFileName || 'Buka salinan PDF di Google Drive'}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>PDF Drive</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                      {surat.driveDocxUrl && (
                        <a
                          href={surat.driveDocxUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          title="Buka salinan Word (.docx) di Google Drive"
                        >
                          <span>Word Drive</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                      {surat.driveDocUrl && (
                        <a
                          href={surat.driveDocUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-300 text-blue-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          title="Buka salinan Google Docs di Google Drive"
                        >
                          <span>Google Docs</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}

                      {driveMappings[surat.jenisSuratId]?.driveFileId && (
                        <button
                          type="button"
                          onClick={() => setMatchPreviewTarget({ surat, action: 'print' })}
                          disabled={uploadingSuratId === surat.id}
                          className="min-h-[42px] px-3 py-2 rounded-xl border border-[#293880]/30 bg-slate-50 hover:bg-slate-100 text-[#293880] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          title="Periksa pencocokan variabel warga dan foto lampiran sebelum mencetak template Drive"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>Cek Cocok Template</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleUnduhWordDanArsip(surat)}
                        disabled={uploadingSuratId === surat.id}
                        className="flex-1 sm:flex-none min-h-[42px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                        title="Unduh Draf Word & Otomatis Simpan ke Google Drive"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Unduh Word (.docx)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCetakHtmlDanArsip(surat)}
                        disabled={uploadingSuratId === surat.id}
                        className="flex-1 sm:flex-none min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                        title="Cetak Langsung / PDF & Otomatis Simpan ke Google Drive"
                      >
                        <Printer className="w-4 h-4 shrink-0" />
                        <span>Cetak HTML</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSimpanPdfKeDrive(surat)}
                        disabled={uploadingSuratId === surat.id || isConnectingGoogle}
                        className="flex-1 sm:flex-none min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                        title="Simpan Langsung Salinan PDF ke Folder Google Drive Kelurahan"
                      >
                        {uploadingSuratId === surat.id ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <UploadCloud className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {uploadingSuratId === surat.id ? 'Menyimpan...' : 'Simpan ke Drive'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredPermohonan.length > visibleSuratCount && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleSuratCount((c) => c + 15)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shadow-xs cursor-pointer transition-colors"
                >
                  Muat 15 Permohonan Lainnya (Tersisa {filteredPermohonan.length - visibleSuratCount})
                </button>
              </div>
            )}
            </>
          )}
        </div>
      )}

      {/* ============================================================= */}
      {/* LIST PENGADUAN WARGA                                          */}
      {/* ============================================================= */}
      {internalTab === 'aduan' && (
        <div className="space-y-4">
          {aduanActionNotice && (
            <div
              role="status"
              className={`rounded-2xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 border ${
                aduanActionNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <span>{aduanActionNotice.message}</span>
              <button
                type="button"
                onClick={() => setAduanActionNotice(null)}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
                aria-label="Tutup notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {filteredAduan.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-500">
              <AlertTriangle className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="font-bold text-base text-slate-700 mb-1">Belum Ada Pengaduan Warga</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Pengaduan lingkungan pada filter ini akan tampil secara real-time dan dapat langsung diperbarui statusnya.
              </p>
            </div>
          ) : (
            <>
            {filteredAduan.slice(0, visibleAduanCount).map((aduan) => {
              const statusMeta = getAduanStatusMeta(aduan.status);
              const isUpdating = updatingAduanId === aduan.id;

              return (
              <div
                key={aduan.id}
                className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                        {aduan.lingkungan}
                      </span>
                      {isPimpinanAduan && isAduanKhususPimpinan(aduan) && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                          Khusus Pimpinan
                        </span>
                      )}
                      <span className="font-mono text-xs font-bold text-slate-700">
                        Tiket: {aduan.id}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs text-slate-500">
                        {new Date(aduan.createdAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <h3 className="text-lg font-black text-slate-900">{aduan.kategori}</h3>
                    <p className="text-xs text-slate-500">
                      Pelapor: {aduan.namaPelapor} {aduan.noWhatsapp ? `(${aduan.noWhatsapp})` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${statusMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>
                </div>

                {/* Deskripsi & Detail Lokasi Aduan */}
                <div className="my-3 text-xs text-slate-700 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/70 space-y-2">
                  {(aduan.alamatLokasi || aduan.patokanLokasi || aduan.waktuKejadian) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-2 border-b border-slate-200/70">
                      {aduan.alamatLokasi && (
                        <div className="sm:col-span-2 flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold text-slate-500 block">Alamat Lokasi Kejadian:</span>
                            <span className="font-semibold text-slate-800">{aduan.alamatLokasi}</span>
                          </div>
                        </div>
                      )}
                      {aduan.patokanLokasi && (
                        <div>
                          <span className="font-bold text-slate-500 block">Patokan / Ciri Sekitar:</span>
                          <span className="text-slate-700">{aduan.patokanLokasi}</span>
                        </div>
                      )}
                      {aduan.waktuKejadian && (
                        <div>
                          <span className="font-bold text-slate-500 block">Waktu Kejadian:</span>
                          <span className="text-slate-700">{aduan.waktuKejadian}</span>
                        </div>
                      )}
                    </div>
                  )}
                  <div>
                    <span className="font-bold text-slate-500 block mb-1">Deskripsi Masalah:</span>
                    <p className="leading-relaxed">{aduan.deskripsi}</p>
                  </div>
                  {aduan.koordinatGps && (
                    <div className="text-[11px] font-mono text-blue-700 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-rose-500" />
                      <span>
                        Koordinat GPS: {aduan.koordinatGps.latitude}, {aduan.koordinatGps.longitude}
                      </span>
                    </div>
                  )}
                </div>

                {/* Info Instansi Tujuan (jika diteruskan) */}
                {aduan.instansiTujuan && (
                  <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 mb-3 flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-amber-800 block">Diteruskan ke Instansi Terkait:</span>
                      <span className="font-semibold text-amber-950">{aduan.instansiTujuan}</span>
                    </div>
                  </div>
                )}

                {/* Bukti Foto Laporan Awal & Penyelesaian */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-4">
                  {aduan.fotoAwal && (
                    <div>
                      <span className="text-xs font-bold text-slate-700 block mb-1">Lampiran Laporan Warga:</span>
                      {aduan.fotoAwal.startsWith('data:application/pdf') ? (
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl({ url: aduan.fotoAwal, title: `Lampiran PDF - ${aduan.namaPelapor || 'Anonim'}` })}
                          className="w-full h-44 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex flex-col items-center justify-center gap-2 text-slate-700 cursor-pointer transition-colors"
                        >
                          <FileText className="w-8 h-8 text-[#0F766E]" />
                          <span className="text-xs font-bold">Lihat Dokumen PDF Lampiran</span>
                        </button>
                      ) : (
                        <img
                          src={aduan.fotoAwal}
                          alt="Foto Awal"
                          loading="lazy"
                          decoding="async"
                          onClick={() => setPreviewPhotoUrl({ url: aduan.fotoAwal, title: `Laporan Awal - ${aduan.namaPelapor || 'Anonim'}` })}
                          className="w-full h-44 object-cover rounded-2xl border border-slate-200 cursor-pointer hover:opacity-95 transition-opacity"
                        />
                      )}
                    </div>
                  )}

                  {aduan.fotoTindakLanjut ? (
                    <div>
                      <span className="text-xs font-bold text-emerald-800 block mb-1">
                        Foto Bukti Selesai (Watermark Resmi):
                      </span>
                      <img
                        src={aduan.fotoTindakLanjut}
                        alt="Foto Selesai"
                        loading="lazy"
                        decoding="async"
                        onClick={() => setPreviewPhotoUrl({ url: aduan.fotoTindakLanjut!, title: `Bukti Penyelesaian - ${aduan.lingkungan}` })}
                        className="w-full h-44 object-cover rounded-2xl border-2 border-emerald-400 cursor-pointer hover:opacity-95 transition-opacity"
                      />
                    </div>
                  ) : (
                    <div className="border-2 border-dashed border-slate-200 rounded-2xl p-4 flex flex-col items-center justify-center text-center text-slate-400">
                      <Camera className="w-8 h-8 text-slate-300 mb-1" />
                      <span className="text-xs font-semibold">Belum Ada Foto Penyelesaian</span>
                      <span className="text-[11px]">Opsional: unggah foto berstempel waktu melalui tombol Selesai</span>
                    </div>
                  )}
                </div>

                {/* Catatan Tindak Lanjut */}
                {aduan.catatanPetugas && (
                  <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 mb-3">
                    <span className="font-bold block mb-0.5">Catatan Petugas:</span>
                    <p>{aduan.catatanPetugas}</p>
                    {aduan.ditindaklanjutiOleh && (
                      <span className="text-[10px] text-emerald-700 mt-1 block">
                        Oleh: {aduan.ditindaklanjutiOleh} ({aduan.ditindaklanjutiRole})
                      </span>
                    )}
                  </div>
                )}

                {/* Ringkasan Riwayat Status */}
                {Array.isArray(aduan.riwayatStatus) && aduan.riwayatStatus.length > 0 && (
                  <div className="mb-3 px-3.5 py-2.5 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                      Riwayat Perubahan Status ({aduan.riwayatStatus.length})
                    </span>
                    <div className="space-y-1">
                      {aduan.riwayatStatus.slice(-3).map((rw, idx) => {
                        const rwMeta = getAduanStatusMeta(rw.status);
                        return (
                          <div key={`${rw.waktu}-${idx}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${rwMeta.badgeClass}`}>
                              {rw.label || rwMeta.label}
                            </span>
                            <span className="text-slate-400 tabular-nums">
                              {new Date(rw.waktu).toLocaleString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {rw.instansiTujuan && (
                              <span className="font-semibold text-amber-800">→ {rw.instansiTujuan}</span>
                            )}
                            {rw.petugas && (
                              <span className="text-slate-500">({rw.petugas})</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Action Buttons: Hubungi Pelapor + 4 Aksi Status & Hapus */}
                <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    {aduan.isAnonim || !aduan.noWhatsapp ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 font-semibold text-xs border border-slate-200">
                        Laporan Anonim (Privasi Dilindungi)
                      </span>
                    ) : (
                      <a
                        href={`https://wa.me/62${aduan.noWhatsapp.replace(/^0/, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Hubungi Pelapor via WA</span>
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* a) Sudah Diterima */}
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleTandaiDiterima(aduan)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                        statusMeta.key === 'diterima'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
                      }`}
                    >
                      {isUpdating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Sudah Diterima</span>
                    </button>

                    {/* b) Diteruskan ke Instansi Terkait */}
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => {
                        setTeruskanModalItem(aduan);
                        setInstansiTujuanInput(aduan.instansiTujuan || '');
                        setCatatanTeruskanInput(aduan.catatanPetugas || '');
                      }}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                        statusMeta.key === 'diteruskan'
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Diteruskan ke Instansi</span>
                    </button>

                    {/* c) Selesai */}
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => {
                        setTindakLanjutAduanItem(aduan);
                        setFotoTindakLanjutRaw('');
                        setCatatanTindakLanjut(aduan.catatanPetugas || '');
                      }}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                        statusMeta.key === 'selesai'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Selesai</span>
                    </button>

                    {/* d) Hapus Aduan — KHUSUS Lurah (super_admin) */}
                    {isSuperAdmin && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => setDeleteAduanTarget(aduan)}
                        title="Hapus aduan secara permanen (Khusus Lurah)"
                        aria-label={`Hapus aduan ${aduan.id}`}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
            {filteredAduan.length > visibleAduanCount && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleAduanCount((c) => c + 15)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shadow-xs cursor-pointer transition-colors"
                >
                  Muat 15 Pengaduan Lainnya (Tersisa {filteredAduan.length - visibleAduanCount})
                </button>
              </div>
            )}
            </>
          )}
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL ZOOM PREVIEW FOTO                                       */}
      {/* ============================================================= */}
      {previewPhotoUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-4 overflow-hidden relative shadow-2xl">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-800">{previewPhotoUrl.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[80vh] overflow-auto flex flex-col items-center justify-center gap-3">
              {previewPhotoUrl.url.startsWith('data:application/pdf') ? (
                <>
                  <iframe
                    src={previewPhotoUrl.url}
                    title={previewPhotoUrl.title}
                    className="w-full h-[65vh] rounded-xl border border-slate-200"
                  />
                  <a
                    href={previewPhotoUrl.url}
                    download={`${previewPhotoUrl.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold"
                  >
                    Unduh Berkas PDF
                  </a>
                </>
              ) : (
                <img
                  src={previewPhotoUrl.url}
                  alt={previewPhotoUrl.title}
                  className="max-w-full h-auto rounded-xl object-contain shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL MINTA REVISI SURAT                                      */}
      {/* ============================================================= */}
      {revisiModalItem && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-base text-slate-900">
                Catatan Revisi / Tolak Berkas
              </h3>
              <button
                type="button"
                onClick={() => setRevisiModalItem(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Tuliskan alasan penolakan atau kekurangan berkas yang harus diperbaiki oleh pemohon (<strong>{revisiModalItem.namaPemohon}</strong>).
            </p>
            <textarea
              rows={4}
              required
              value={catatanRevisiInput}
              onChange={(e) => setCatatanRevisiInput(e.target.value)}
              placeholder="Contoh: Foto KTP buram dan tidak terbaca jelas. Mohon foto ulang dengan pencahayaan terang..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-rose-500"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevisiModalItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSimpanRevisi}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
              >
                Kirim Catatan Revisi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL PENERBITAN NOMOR SURAT RESMI (KASI & SUPER ADMIN)       */}
      {/* ============================================================= */}
      {terbitModalItem && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-7 shadow-2xl space-y-5 my-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-black text-lg text-slate-900">Penerbitan Surat Keterangan Resmi</h3>
                <p className="text-xs text-slate-500">{terbitModalItem.namaJenisSurat} · {terbitModalItem.lingkungan}</p>
              </div>
              <button
                type="button"
                onClick={() => setTerbitModalItem(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Preview Nomor Surat Otomatis */}
            <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 block mb-1">
                Format Penomoran Surat Resmi:
              </span>
              <div className="font-mono text-base font-black text-slate-900">
                {computedNomorSuratResmi}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nomor Urut Surat (Input Manual) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={inputNomorUrut}
                  onChange={(e) => setInputNomorUrut(e.target.value)}
                  placeholder="Contoh: 045"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm bg-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tanggal Surat <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={inputTanggalSurat}
                  onChange={(e) => setInputTanggalSurat(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm bg-white"
                />
              </div>

              <div className="sm:col-span-2 pt-3 border-t border-slate-100 space-y-2.5">
                <span className="font-bold text-slate-800 block">Pilih Pejabat Penandatangan Surat:</span>
                <div className="grid grid-cols-1 gap-2">
                  {PEJABAT_PENANDATANGAN_PRESETS.map((preset) => {
                    const isSelected = selectedPenandatanganKey === preset.key;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => handleSelectPenandatanganPreset(preset.key)}
                        className={`text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                          isSelected
                            ? 'bg-teal-50/80 border-teal-600 ring-1 ring-teal-600/20'
                            : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected ? 'border-teal-700' : 'border-slate-300'
                          }`}
                        >
                          {isSelected && <span className="w-2 h-2 rounded-full bg-teal-700" />}
                        </span>
                        <div className="text-xs leading-snug">
                          <div className="font-bold text-slate-900">
                            {preset.barisAtas ? `${preset.barisAtas} — ` : ''}
                            {preset.jabatan.replace(/,$/, '')}
                          </div>
                          <div className="font-semibold text-teal-800 mt-0.5">{preset.nama}</div>
                          <div className="text-[11px] text-slate-500">
                            {preset.pangkat} · {preset.nip}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Baris Atas Jabatan <span className="text-slate-400 font-normal">(opsional, misal: a.n. Lurah Mangga)</span>
                </label>
                <input
                  type="text"
                  value={inputBarisAtasPejabat}
                  onChange={(e) => {
                    setSelectedPenandatanganKey('custom');
                    setInputBarisAtasPejabat(e.target.value);
                  }}
                  placeholder="Kosongkan jika ditandatangani langsung oleh Lurah"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Jabatan</label>
                <input
                  type="text"
                  value={inputJabatanPejabat}
                  onChange={(e) => {
                    setSelectedPenandatanganKey('custom');
                    setInputJabatanPejabat(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Pejabat</label>
                <input
                  type="text"
                  value={inputNamaPejabat}
                  onChange={(e) => {
                    setSelectedPenandatanganKey('custom');
                    setInputNamaPejabat(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Pangkat / Golongan</label>
                <input
                  type="text"
                  value={inputPangkatPejabat}
                  onChange={(e) => {
                    setSelectedPenandatanganKey('custom');
                    setInputPangkatPejabat(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">NIP Pejabat</label>
                <input
                  type="text"
                  value={inputNipPejabat}
                  onChange={(e) => {
                    setSelectedPenandatanganKey('custom');
                    setInputNipPejabat(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>

              {/* Pratinjau Blok Tanda Tangan Resmi */}
              <div className="sm:col-span-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-2.5">
                  Pratinjau Blok Tanda Tangan Surat:
                </span>
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex justify-end">
                  <div className="w-[260px] text-left font-serif text-[13px] leading-snug text-slate-900">
                    <div>
                      Medan,{' '}
                      {inputTanggalSurat
                        ? new Date(`${inputTanggalSurat}T12:00:00`).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })
                        : '...'}
                    </div>
                    {inputBarisAtasPejabat.trim() && (
                      <div className="mt-0.5">{inputBarisAtasPejabat.trim()}</div>
                    )}
                    <div className={inputBarisAtasPejabat.trim() ? '' : 'mt-0.5'}>
                      {inputJabatanPejabat.trim() || DEFAULT_PEJABAT_LURAH.jabatan}
                    </div>
                    <div className="h-14" aria-hidden="true" />
                    <div className="font-bold underline">
                      {inputNamaPejabat.trim() || DEFAULT_PEJABAT_LURAH.nama}
                    </div>
                    <div>{inputPangkatPejabat.trim() || DEFAULT_PEJABAT_LURAH.pangkat}</div>
                    <div>{formatNipDisplay(inputNipPejabat)}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setTerbitModalItem(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isProcessingTerbit || !inputNomorUrut.trim()}
                onClick={handleSimpanPenerbitan}
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20"
              >
                {isProcessingTerbit ? 'Memproses...' : 'Setujui & Terbitkan Surat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL SELESAIKAN ADUAN (CATATAN OPSIONAL & WATERMARK FOTO)    */}
      {/* ============================================================= */}
      {tindakLanjutAduanItem && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 my-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-black text-lg text-slate-900">Tandai Aduan Selesai</h3>
                <p className="text-xs text-slate-500">
                  {tindakLanjutAduanItem.id} · {tindakLanjutAduanItem.kategori} · {tindakLanjutAduanItem.lingkungan}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTindakLanjutAduanItem(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Catatan Penyelesaian <span className="text-slate-400 font-normal">(Opsional)</span>
              </label>
              <textarea
                rows={3}
                value={catatanTindakLanjut}
                onChange={(e) => setCatatanTindakLanjut(e.target.value)}
                placeholder="Contoh: Parit telah dibersihkan bersama warga setempat / telah ditangani oleh Dinas terkait..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Foto Bukti Penyelesaian <span className="text-slate-400 font-normal">(Opsional · Otomatis Watermark Waktu)</span>
              </label>
              {fotoTindakLanjutRaw ? (
                <div className="space-y-2">
                  <img
                    src={fotoTindakLanjutRaw}
                    alt="Pratinjau Mentah"
                    className="w-full h-44 object-cover rounded-2xl border border-slate-300"
                  />
                  <button
                    type="button"
                    onClick={() => setFotoTindakLanjutRaw('')}
                    className="text-xs text-rose-600 hover:underline block text-center cursor-pointer"
                  >
                    Hapus / Ganti Foto
                  </button>
                </div>
              ) : (
                <label className="w-full py-6 rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors">
                  <Camera className="w-7 h-7 text-slate-400" />
                  <span className="text-xs font-bold text-slate-700">Unggah Foto Penyelesaian (Opsional)</span>
                  <span className="text-[11px] text-slate-400">Otomatis dibubuhi stempel waktu &amp; nama petugas</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (ev) => setFotoTindakLanjutRaw(ev.target?.result as string);
                      reader.readAsDataURL(file);
                    }}
                    className="sr-only"
                  />
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setTindakLanjutAduanItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isApplyingWatermark}
                onClick={handleProsesWatermarkAduan}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
              >
                {isApplyingWatermark ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{fotoTindakLanjutRaw ? 'Bubuhkan Watermark & Selesaikan' : 'Simpan Status Selesai'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL DITERUSKAN KE INSTANSI TERKAIT                          */}
      {/* ============================================================= */}
      {teruskanModalItem && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <form
            onSubmit={handleSimpanTeruskan}
            className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4 my-4"
          >
            <div className="flex items-start justify-between pb-3 border-b border-slate-200 gap-3">
              <div>
                <h3 className="font-black text-lg text-slate-900">Diteruskan ke Instansi Terkait</h3>
                <p className="text-xs text-slate-500">
                  {teruskanModalItem.id} · {teruskanModalItem.kategori} · {teruskanModalItem.lingkungan}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTeruskanModalItem(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Nama Instansi / Keterangan <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={instansiTujuanInput}
                onChange={(e) => setInstansiTujuanInput(e.target.value)}
                placeholder="Contoh: Dinas SDABMBK Kota Medan"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  'Dinas SDABMBK Kota Medan',
                  'Dinas Lingkungan Hidup',
                  'Kecamatan Medan Tuntungan',
                  'Satpol PP Kota Medan',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setInstansiTujuanInput(preset)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Catatan Petugas <span className="text-slate-400 font-normal">(Opsional)</span>
              </label>
              <textarea
                rows={2}
                value={catatanTeruskanInput}
                onChange={(e) => setCatatanTeruskanInput(e.target.value)}
                placeholder="Contoh: Surat pengantar koordinasi telah dikirim ke bidang terkait..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setTeruskanModalItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingTeruskan || !instansiTujuanInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                {isSavingTeruskan ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Simpan &amp; Teruskan</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL KONFIRMASI HAPUS ADUAN PERMANEN (KHUSUS LURAH)          */}
      {/* ============================================================= */}
      {isSuperAdmin && deleteAduanTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-black text-base text-slate-900">Hapus Aduan Permanen?</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Yakin ingin menghapus aduan ini secara permanen dari server?
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-0.5">
              <p className="font-mono font-bold text-slate-800">{deleteAduanTarget.id}</p>
              <p className="font-semibold text-slate-700">
                {deleteAduanTarget.kategori} · {deleteAduanTarget.lingkungan}
              </p>
              <p className="text-slate-500 line-clamp-2">{deleteAduanTarget.deskripsi}</p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isDeletingAduan}
                onClick={() => setDeleteAduanTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingAduan}
                onClick={handleConfirmDeleteAduan}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isDeletingAduan ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Ya, Hapus Permanen</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL KELOLA MASTER PERSYARATAN SURAT KETERANGAN LAINNYA      */}
      {/* ============================================================= */}
      {isSuperAdmin && isKelolaSyaratOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-4 my-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-black text-lg text-slate-900">
                  Kelola Jenis &amp; Persyaratan Surat
                </h3>
                <p className="text-xs text-slate-500">
                  Daftar jenis surat dan berkas persyaratan yang tampil pada Portal Layanan Warga.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsKelolaSyaratOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setEditingMasterSurat(null);
                  setIsFormSyaratOpen(true);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Persyaratan Surat Lainnya</span>
              </button>
            </div>

            <div className="space-y-3">
              {jenisSuratList.map((jenis, idx) => {
                const isCustom = !DEFAULT_JENIS_SURAT_IDS.has(jenis.id);
                return (
                  <div
                    key={jenis.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-500">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="font-bold text-sm text-slate-900">{jenis.nama}</span>
                          {isCustom ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-200">
                              Surat Lainnya
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                              Bawaan
                            </span>
                          )}
                        </div>
                      </div>

                      {isCustom && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMasterSurat(jenis);
                              setIsFormSyaratOpen(true);
                            }}
                            className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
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
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <ul className="list-disc pl-5 text-xs text-slate-600 space-y-0.5">
                      {jenis.syaratBerkas.map((s, sIdx) => (
                        <li key={sIdx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <MasterPersyaratanModal
          isOpen={isFormSyaratOpen}
          onClose={() => {
            setIsFormSyaratOpen(false);
            setEditingMasterSurat(null);
          }}
          editingItem={editingMasterSurat}
        />
      )}

      {/* Modal Sinkronisasi Template Surat Google Drive */}
      <DriveTemplateModal
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        jenisSuratList={jenisSuratList}
        mappings={driveMappings}
        needsGoogleAuth={needsGoogleAuth}
        onConnectGoogle={handleConnectGoogleDrive}
        isConnectingGoogle={isConnectingGoogle}
        actorName={activeAccount.nama}
      />

      {/* Modal Konfirmasi Simpan Salinan Baru ke Google Drive */}
      {confirmRearchiveTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <h3 className="font-bold text-base text-slate-900">
                Simpan Salinan Terbaru ke Google Drive?
              </h3>
              <button
                type="button"
                onClick={() => setConfirmRearchiveTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Arsip surat atas nama <strong>{confirmRearchiveTarget.surat.namaPemohon}</strong>{' '}
              sudah pernah tersimpan di Google Drive. Apakah Anda ingin membuat dan menyimpan salinan versi terbaru (.pdf, .docx, dan Google Docs) ke folder tujuan?
            </p>
            <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRearchiveTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              {confirmRearchiveTarget.action !== 'drive' && (
                <button
                  type="button"
                  onClick={async () => {
                    const target = confirmRearchiveTarget;
                    setConfirmRearchiveTarget(null);
                    await executeSuratExportAction(target.surat, target.action, false);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
                >
                  Hanya {confirmRearchiveTarget.action === 'docx' ? 'Unduh Lokal' : 'Cetak Lokal'}
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const target = confirmRearchiveTarget;
                  setConfirmRearchiveTarget(null);
                  await triggerExportOrMatchPreview(target.surat, target.action);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#293880] hover:bg-[#1f2b66] text-xs font-bold text-white cursor-pointer"
              >
                Simpan Salinan Baru
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Pencocokan Variabel & Foto Template Drive */}
      <TemplateMatchPreviewModal
        isOpen={Boolean(matchPreviewTarget)}
        onClose={() => setMatchPreviewTarget(null)}
        surat={matchPreviewTarget?.surat || null}
        mapping={
          matchPreviewTarget
            ? driveMappings[matchPreviewTarget.surat.jenisSuratId] || null
            : null
        }
        targetAction={matchPreviewTarget?.action || 'print'}
        isProcessing={
          Boolean(matchPreviewTarget && uploadingSuratId === matchPreviewTarget.surat.id)
        }
        onConfirmGenerate={async ({
          customMappingsOverride,
          perPrintOverrides,
          persistMappings,
          fallbackBuiltin,
        }) => {
          const target = matchPreviewTarget;
          if (!target) return;

          const existingMapping = driveMappings[target.surat.jenisSuratId];
          if (persistMappings && existingMapping && !fallbackBuiltin) {
            await saveDriveTemplateMapping({
              ...existingMapping,
              customMappings: customMappingsOverride,
              updatedAt: new Date().toISOString(),
              updatedBy: activeAccount.nama,
            });
          }

          setMatchPreviewTarget(null);

          if (fallbackBuiltin) {
            await executeSuratExportAction(target.surat, target.action, false);
            return;
          }

          await executeSuratExportAction(target.surat, target.action, true, {
            customMappingsOverride,
            perPrintOverrides,
          });
        }}
      />

      {/* Modal Pratinjau PDF Hasil Template Google Drive */}
      {pdfPreviewModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-5 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-slate-900 truncate">
                {pdfPreviewModal.title}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={pdfPreviewModal.url}
                  download={pdfPreviewModal.fileName}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#293880] hover:bg-[#1f2b66] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh PDF</span>
                </a>
                <button
                  type="button"
                  onClick={closePdfPreviewModal}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
            <iframe
              src={pdfPreviewModal.url}
              title={pdfPreviewModal.title}
              className="w-full flex-1 bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};
