/**
 * UmkmInternalPanel.tsx
 * Panel Pengelolaan & Verifikasi Portal UMKM Kelurahan Mangga (Dashboard Petugas).
 * - Tab "Menunggu Verifikasi" (badge antrean pending) & "Sudah Tayang" (approved / data lama).
 * - Formulir Tambah/Edit multi-produk (hingga 5 produk) dengan kompresi Canvas 500px / JPEG 0.6.
 * - Verifikasi khusus akun Lurah (`super_admin`): hanya Lurah yang dapat melihat/mengklik
 *   "Setujui & Tayangkan" dan "Tolak / Hapus", serta input Lurah langsung berstatus `approved`.
 * - Akun petugas selain Lurah (Seklur, Kasi, 24 Kepling, TP PKK): input tersimpan `pending`
 *   dengan lencana "Menunggu Verifikasi Lurah" dan tombol Setujui/Tolak disembunyikan.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Store,
  Plus,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  MessageCircle,
  ExternalLink,
  Image as ImageIcon,
  Search,
  Clock,
  Check,
  Copy,
  GitMerge,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Link2,
  KeyRound,
  ChevronDown,
  FileText,
  Download,
} from 'lucide-react';
import { JenisProdukUmkm, StatusNibUmkm, UmkmItem, UserAccount } from '../types';
import {
  buildInternalCacheKey,
  deletePublicCache,
  getCachedPublicDataSync,
  getPublicCache,
  sanitizeUmkmListForCache,
  setPublicCache,
} from '../lib/publicCache';
import {
  JENIS_PRODUK_OPTIONS,
  MAX_UMKM_PRODUCTS,
  buildUmkmApprovalWhatsAppUrl,
  compressUmkmPhotoFile,
  computeBatasWaktuNib,
  deleteUmkmItemServer,
  deleteUmkmKtpPrivat,
  deleteUmkmNibPrivat,
  fetchAllUmkmPinsPrivat,
  fetchUmkmKtpPrivat,
  findMatchingApprovedStore,
  formatHargaProduk,
  generateAndSaveUmkmPin,
  getProductDetailFieldMeta,
  getSatuanHargaSuggestions,
  getUmkmCoverPhoto,
  getUmkmDisplayPrice,
  getUmkmNibGraceInfo,
  getUmkmProducts,
  getUmkmStoreUrl,
  getUmkmTotalProductCount,
  isKulinerCategory,
  isUmkmApprovedTab,
  isUmkmFrozenByNib,
  isUmkmHidden,
  isUmkmPending,
  isUmkmRegisteredByKepling,
  mergePendingProductsToExistingStore,
  normalizeJenisProdukLabel,
  normalizeStatusHalal,
  normalizeStatusNib,
  normalizeWaNumber,
  parseStoreLink,
  replaceExistingStoreWithPending,
  saveUmkmItemServer,
  subscribeUmkmItems,
  toSlug,
  updateUmkmStatusServer,
} from '../lib/umkmService';
import { getPublicBaseUrl, LINGKUNGAN_ROMAWI_LIST } from '../lib/musrenbangService';
import { StoreLinkIcon } from './StoreLinkIcon';
import { toProperCase, toUpperClean } from '../utils/textFormat';

interface UmkmInternalPanelProps {
  currentUser: UserAccount;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface ProductDraft {
  key: string;
  nama: string;
  harga: string;
  satuanHarga: string;
  bahanBaku: string;
  deskripsiProduk: string;
  fotoUrl: string;
  fotoSizeKb: number;
  isCompressing: boolean;
}

function createEmptyProduct(): ProductDraft {
  return {
    key: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    nama: '',
    harga: '',
    satuanHarga: '',
    bahanBaku: '',
    deskripsiProduk: '',
    fotoUrl: '',
    fotoSizeKb: 0,
    isCompressing: false,
  };
}

export const UmkmInternalPanel: React.FC<UmkmInternalPanelProps> = ({
  currentUser,
  onShowToast,
}) => {
  const isLurah = currentUser.role === 'super_admin';
  const isKepling = currentUser.role === 'kepling';

  const umkmCacheKey = useMemo(
    () =>
      isKepling
        ? buildInternalCacheKey(
            'umkm_admin',
            currentUser.role,
            currentUser.id
          )
        : buildInternalCacheKey('umkm_admin', currentUser.role),
    [isKepling, currentUser.role, currentUser.id]
  );

  const initialCachedItems = useMemo(
    () => getCachedPublicDataSync<UmkmItem[]>(umkmCacheKey),
    [umkmCacheKey]
  );
  const [items, setItems] = useState<UmkmItem[]>(() => initialCachedItems ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(
    () => !(initialCachedItems && initialCachedItems.length > 0)
  );
  const [activeSubTab, setActiveSubTab] = useState<'pending' | 'approved' | 'hidden'>(
    isLurah || isKepling ? 'pending' : 'approved'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLingkungan, setFilterLingkungan] = useState('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<UmkmItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string; isReject: boolean } | null>(null);
  const [deleteNibTarget, setDeleteNibTarget] = useState<{ id: string; name: string } | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [busyPinId, setBusyPinId] = useState<string | null>(null);
  const [pinMap, setPinMap] = useState<Record<string, string>>({});
  const [isAksiOpen, setIsAksiOpen] = useState(false);
  const aksiMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (aksiMenuRef.current && !aksiMenuRef.current.contains(event.target as Node)) {
        setIsAksiOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  const [approvedBannerItem, setApprovedBannerItem] = useState<UmkmItem | null>(null);
  const [sertifikatPreviewModal, setSertifikatPreviewModal] = useState<{
    namaUmkm: string;
    noSertifikatHalal: string;
    fotoUrl: string;
  } | null>(null);
  const [ktpModal, setKtpModal] = useState<{
    tokoId: string;
    namaUmkm: string;
    namaPemilik: string;
    nomorNib: string;
    nibBadgeLabel: string;
    nibBadgeState: 'verified' | 'grace' | 'pending_tayang' | 'frozen' | 'legacy';
    activeDocTab: 'ktp' | 'nib';
    loading: boolean;
    fotoKtp: string;
    dokumenNib: string;
    dokumenNibTipe: 'image' | 'pdf' | '';
    dokumenNibNama: string;
    error: string;
    isDeletingKtp: boolean;
    isDeletingNib: boolean;
  } | null>(null);
  const [nibPdfBlobUrl, setNibPdfBlobUrl] = useState<string>('');

  // Konversi Data URL PDF NIB menjadi Blob URL agar dapat dibuka di tab baru atau diunduh tanpa diblokir browser
  useEffect(() => {
    const rawPdf =
      ktpModal?.dokumenNib &&
      (ktpModal.dokumenNibTipe === 'pdf' ||
        ktpModal.dokumenNib.startsWith('data:application/pdf'))
        ? ktpModal.dokumenNib
        : '';

    if (!rawPdf) {
      setNibPdfBlobUrl('');
      return;
    }

    let objectUrl = '';
    try {
      const base64Part = rawPdf.includes(',') ? rawPdf.split(',')[1] : rawPdf;
      const binaryStr = window.atob(base64Part);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      objectUrl = URL.createObjectURL(blob);
      setNibPdfBlobUrl(objectUrl);
    } catch {
      setNibPdfBlobUrl('');
    }

    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [ktpModal?.dokumenNib, ktpModal?.dokumenNibTipe]);

  // Form State — Blok 1 Profil Usaha
  const [namaUmkm, setNamaUmkm] = useState('');
  const [namaPemilik, setNamaPemilik] = useState('');
  const [statusNib, setStatusNib] = useState<StatusNibUmkm>('');
  const [nomorNib, setNomorNib] = useState('');
  const [jenisProduk, setJenisProduk] = useState<JenisProdukUmkm | ''>('');
  const [halalChoice, setHalalChoice] = useState<'halal' | 'non_halal' | 'tanpa_label' | ''>('');
  const [noSertifikatHalal, setNoSertifikatHalal] = useState('');
  const [fotoSertifikatHalal, setFotoSertifikatHalal] = useState('');
  const [fotoSertifikatSizeKb, setFotoSertifikatSizeKb] = useState(0);
  const [isCompressingSertifikat, setIsCompressingSertifikat] = useState(false);
  const [lingkungan, setLingkungan] = useState('');
  const [alamatLengkap, setAlamatLengkap] = useState('');
  const [nomorWhatsApp, setNomorWhatsApp] = useState('');
  const [tautanTokoOnline, setTautanTokoOnline] = useState('');
  const [fotoToko, setFotoToko] = useState('');
  const [fotoTokoSizeKb, setFotoTokoSizeKb] = useState(0);
  const [isCompressingToko, setIsCompressingToko] = useState(false);

  // Form State — Blok 2 Multi-Produk
  const [produkDrafts, setProdukDrafts] = useState<ProductDraft[]>([createEmptyProduct()]);
  const [isConsentChecked, setIsConsentChecked] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let isMounted = true;
    let hasLiveData = false;

    getPublicCache<UmkmItem[]>(umkmCacheKey)
      .then((cached) => {
        if (!isMounted || hasLiveData) return;
        if (Array.isArray(cached) && cached.length > 0) {
          setItems(cached);
          setIsLoading(false);
        }
      })
      .catch(() => {});

    const unsub = subscribeUmkmItems(
      (fetched) => {
        if (!isMounted) return;
        hasLiveData = true;
        setItems(fetched);
        setIsLoading(false);
        const scopedForCache = isKepling
          ? fetched.filter((it) => isUmkmRegisteredByKepling(it, currentUser))
          : fetched;
        setPublicCache(
          umkmCacheKey,
          sanitizeUmkmListForCache(scopedForCache),
          { scope: 'internal' }
        ).catch(() => {});
      },
      (err) => {
        if (!isMounted) return;
        setIsLoading(false);
        const code = err?.code ? ` [${err.code}]` : '';
        onShowToast(
          `Gagal memuat data UMKM dari Firestore${code}: ${err?.message || ''}`,
          'error'
        );
      }
    );
    return () => {
      isMounted = false;
      unsub();
    };
  }, [onShowToast, umkmCacheKey, isKepling, currentUser]);

  // Muat daftar PIN rahasia pemilik toko khusus untuk akun Lurah (super_admin)
  useEffect(() => {
    if (!isLurah) return;
    let active = true;
    fetchAllUmkmPinsPrivat().then((map) => {
      if (active) setPinMap(map);
    });
    return () => {
      active = false;
    };
  }, [isLurah]);

  const scopedItems = useMemo(
    () => (isKepling ? items.filter((item) => isUmkmRegisteredByKepling(item, currentUser)) : items),
    [items, isKepling, currentUser]
  );

  const pendingItems = useMemo(() => scopedItems.filter(isUmkmPending), [scopedItems]);
  const approvedItems = useMemo(() => scopedItems.filter(isUmkmApprovedTab), [scopedItems]);
  const hiddenItems = useMemo(() => scopedItems.filter(isUmkmHidden), [scopedItems]);

  const displayedItems = useMemo(() => {
    const base =
      activeSubTab === 'pending'
        ? pendingItems
        : activeSubTab === 'hidden'
        ? hiddenItems
        : approvedItems;
    const q = searchQuery.trim().toLowerCase();
    return base.filter((item) => {
      if (filterLingkungan !== 'all' && item.lingkungan !== filterLingkungan) return false;
      if (q) {
        const prodNames = getUmkmProducts(item)
          .map((p) => p.nama)
          .join(' ');
        const haystack = [
          item.namaUmkm,
          item.namaPemilik,
          item.namaProduk,
          prodNames,
          item.jenisProduk,
          ...(item.kategoriList || []),
          item.lingkungan,
          item.alamatLengkap,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [activeSubTab, pendingItems, approvedItems, hiddenItems, searchQuery, filterLingkungan]);

  const handleOpenAddModal = () => {
    setEditingItem(null);
    setNamaUmkm('');
    setNamaPemilik('');
    setStatusNib('');
    setNomorNib('');
    setJenisProduk('');
    setHalalChoice('');
    setNoSertifikatHalal('');
    setFotoSertifikatHalal('');
    setFotoSertifikatSizeKb(0);
    setLingkungan(isKepling ? currentUser.lingkungan || '' : '');
    setAlamatLengkap('');
    setNomorWhatsApp('');
    setTautanTokoOnline('');
    setFotoToko('');
    setFotoTokoSizeKb(0);
    setProdukDrafts([createEmptyProduct()]);
    setIsConsentChecked(true);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleJenisProdukChange = (nextJenis: JenisProdukUmkm | '') => {
    setJenisProduk(nextJenis);
    if (nextJenis && isKulinerCategory(nextJenis)) {
      setHalalChoice((prev) =>
        prev === 'halal' || prev === 'non_halal' || prev === 'tanpa_label'
          ? prev
          : 'tanpa_label'
      );
    } else {
      setHalalChoice('');
      setNoSertifikatHalal('');
      setFotoSertifikatHalal('');
      setFotoSertifikatSizeKb(0);
    }
  };

  const handleOpenEditModal = (item: UmkmItem) => {
    setEditingItem(item);
    setNamaUmkm(item.namaUmkm);
    setNamaPemilik(item.namaPemilik);
    setStatusNib(normalizeStatusNib(item.statusNib));
    setNomorNib(item.nomorNib || '');
    const normalizedCat =
      (normalizeJenisProdukLabel(item.jenisProduk) as JenisProdukUmkm) || JENIS_PRODUK_OPTIONS[0];
    setJenisProduk(normalizedCat);
    const existingHalal = normalizeStatusHalal(item.statusHalal);
    if (isKulinerCategory(normalizedCat)) {
      if (existingHalal === 'halal' || existingHalal === 'non_halal') {
        setHalalChoice(existingHalal);
      } else {
        setHalalChoice('tanpa_label');
      }
      setNoSertifikatHalal(existingHalal === 'halal' ? item.noSertifikatHalal || '' : '');
      setFotoSertifikatHalal(existingHalal === 'halal' ? item.fotoSertifikatHalal || '' : '');
    } else {
      setHalalChoice('');
      setNoSertifikatHalal('');
      setFotoSertifikatHalal('');
    }
    setFotoSertifikatSizeKb(0);
    setLingkungan(item.lingkungan || 'Lingkungan I');
    setAlamatLengkap(item.alamatLengkap || '');
    setNomorWhatsApp(item.nomorWhatsApp || '');
    setTautanTokoOnline(item.tautanTokoOnline || '');
    setFotoToko(item.fotoToko || '');
    setFotoTokoSizeKb(0);

    const existingProds = getUmkmProducts(item);
    setProdukDrafts(
      existingProds.length > 0
        ? existingProds.slice(0, MAX_UMKM_PRODUCTS).map((p, idx) => ({
            key: `edit_${item.id}_${idx}_${Date.now()}`,
            nama: p.nama,
            harga: p.harga || '',
            satuanHarga: p.satuanHarga || '',
            bahanBaku: p.bahanBaku || '',
            deskripsiProduk: p.deskripsiProduk || '',
            fotoUrl: p.fotoUrl || '',
            fotoSizeKb: 0,
            isCompressing: false,
          }))
        : [createEmptyProduct()]
    );

    setIsConsentChecked(true);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleUploadFotoToko = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsCompressingToko(true);
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 900,
        quality: 0.75,
        targetMaxKb: 75,
      });
      setFotoToko(dataUrl);
      setFotoTokoSizeKb(sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto toko.');
    } finally {
      setIsCompressingToko(false);
      e.target.value = '';
    }
  };

  const handleUploadFotoSertifikat = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsCompressingSertifikat(true);
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 900,
        quality: 0.75,
        targetMaxKb: 75,
      });
      setFotoSertifikatHalal(dataUrl);
      setFotoSertifikatSizeKb(sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto sertifikat halal.');
    } finally {
      setIsCompressingSertifikat(false);
      e.target.value = '';
    }
  };

  const handleProductFieldChange = (
    key: string,
    field: 'nama' | 'harga' | 'satuanHarga' | 'bahanBaku' | 'deskripsiProduk',
    value: string
  ) => {
    setProdukDrafts((prev) =>
      prev.map((p) => (p.key === key ? { ...p, [field]: value } : p))
    );
  };

  const handleUploadProductPhoto = async (
    key: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setProdukDrafts((prev) =>
      prev.map((p) => (p.key === key ? { ...p, isCompressing: true } : p))
    );
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 900,
        quality: 0.75,
        targetMaxKb: 75,
      });
      setProdukDrafts((prev) =>
        prev.map((p) =>
          p.key === key
            ? { ...p, fotoUrl: dataUrl, fotoSizeKb: sizeKb, isCompressing: false }
            : p
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto produk.');
      setProdukDrafts((prev) =>
        prev.map((p) => (p.key === key ? { ...p, isCompressing: false } : p))
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleAddProduct = () => {
    if (produkDrafts.length >= MAX_UMKM_PRODUCTS) return;
    setProdukDrafts((prev) => [...prev, createEmptyProduct()]);
  };

  const handleRemoveProduct = (key: string) => {
    if (produkDrafts.length <= 1) return;
    setProdukDrafts((prev) => prev.filter((p) => p.key !== key));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!namaUmkm.trim() || !namaPemilik.trim() || !nomorWhatsApp.trim()) {
      setErrorMsg('Mohon lengkapi Nama UMKM, Nama Pemilik, dan Nomor WhatsApp.');
      return;
    }
    if (!jenisProduk) {
      setErrorMsg('Jenis Produk wajib dipilih.');
      return;
    }
    const isKuliner = isKulinerCategory(jenisProduk);
    if (
      isKuliner &&
      halalChoice === 'halal' &&
      (!noSertifikatHalal.trim() || !fotoSertifikatHalal)
    ) {
      setErrorMsg(
        "Untuk mencantumkan label Halal, wajib mengisi Nomor dan mengunggah Foto Sertifikat Halal resmi. Jika belum bersertifikat, pilih 'Tanpa Label'."
      );
      return;
    }
    if (!lingkungan) {
      setErrorMsg('Lingkungan wajib dipilih.');
      return;
    }

    for (let i = 0; i < produkDrafts.length; i++) {
      if (!produkDrafts[i].nama.trim()) {
        setErrorMsg(`Nama Produk #${i + 1} wajib diisi.`);
        return;
      }
    }

    if (!isConsentChecked && !editingItem) {
      setErrorMsg('Anda wajib mencentang persetujuan publikasi data pelaku UMKM.');
      return;
    }

    const produkList = produkDrafts.map((p) => ({
      nama: toProperCase(p.nama),
      harga: p.harga.trim(),
      satuanHarga: p.satuanHarga.trim(),
      bahanBaku: p.bahanBaku.trim(),
      deskripsiProduk: p.deskripsiProduk.trim(),
      fotoUrl: p.fotoUrl || '',
    }));
    const firstProd = produkList[0];
    const nowIso = new Date().toISOString();

    // Tentukan status berdasarkan peran akun:
    // - Input baru oleh Lurah (super_admin) -> langsung `approved`
    // - Input baru oleh petugas lain -> wajib `pending` menunggu verifikasi Lurah
    // - Saat edit: pertahankan status lama agar petugas non-Lurah tidak bisa menyetujui sendiri
    const nextStatus = editingItem
      ? editingItem.status || 'approved'
      : isLurah
      ? 'approved'
      : 'pending';

    const nextVisible = editingItem
      ? editingItem.status === 'pending' || editingItem.status === 'hidden'
        ? false
        : editingItem.isVisible !== false
      : nextStatus === 'approved';

    const oldBaseCount = editingItem
      ? editingItem.produkList && editingItem.produkList.length > 0
        ? editingItem.produkList.length
        : editingItem.namaProduk
        ? 1
        : 0
      : 0;
    const oldExtraCount = editingItem
      ? Math.max(0, (editingItem.jumlahProduk || oldBaseCount) - oldBaseCount)
      : 0;
    const mergedKategoriList = Array.from(
      new Set([
        jenisProduk,
        ...(editingItem?.kategoriList || []).filter((k) => Boolean(k && k.trim())),
      ])
    );

    if (editingItem && isKepling) {
      setErrorMsg('Akun Kepling tidak memiliki akses untuk mengubah data UMKM.');
      return;
    }

    const cleanNib = nomorNib.replace(/\D/g, '').slice(0, 13);
    const resolvedStatusNib: StatusNibUmkm = isLurah
      ? statusNib
      : normalizeStatusNib(editingItem?.statusNib);

    if (isLurah && resolvedStatusNib === 'sudah' && !/^\d{13}$/.test(cleanNib)) {
      setErrorMsg(
        'Untuk status Terverifikasi NIB, wajib mengisi Nomor Induk Berusaha (NIB) tepat 13 digit angka.'
      );
      return;
    }

    const resolvedNomorNib = resolvedStatusNib === 'belum' ? '' : cleanNib;
    const resolvedTayangAt =
      nextStatus === 'approved'
        ? editingItem?.tayangAt || editingItem?.approvedAt || nowIso
        : editingItem?.tayangAt || '';
    const resolvedBatasWaktuNib =
      resolvedStatusNib === 'sudah'
        ? ''
        : resolvedStatusNib === 'belum'
        ? nextStatus === 'approved'
          ? editingItem?.batasWaktuNib || computeBatasWaktuNib(resolvedTayangAt || nowIso)
          : ''
        : editingItem?.batasWaktuNib || '';

    const item: UmkmItem = {
      id: editingItem
        ? editingItem.id
        : `umkm_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      slug: toSlug(namaUmkm),
      namaUmkm: toUpperClean(namaUmkm),
      namaPemilik: toProperCase(namaPemilik),
      jenisProduk,
      kategoriList: mergedKategoriList,
      jumlahProduk: produkList.length + oldExtraCount,
      statusHalal:
        isKuliner && halalChoice === 'halal'
          ? 'halal'
          : isKuliner && halalChoice === 'non_halal'
          ? 'non_halal'
          : '',
      noSertifikatHalal:
        isKuliner && halalChoice === 'halal' ? noSertifikatHalal.trim() : '',
      fotoSertifikatHalal:
        isKuliner && halalChoice === 'halal' ? fotoSertifikatHalal : '',
      namaProduk: firstProd.nama,
      harga: firstProd.harga || '',
      satuanHarga: firstProd.satuanHarga || '',
      lingkungan,
      alamatLengkap: toProperCase(alamatLengkap),
      nomorWhatsApp: normalizeWaNumber(nomorWhatsApp),
      tautanTokoOnline: tautanTokoOnline.trim() || '',
      fotoToko: fotoToko || '',
      fotoUrl: firstProd.fotoUrl || '',
      fotoFlyerUrl: fotoToko || firstProd.fotoUrl || '',
      produkList,
      status: nextStatus,
      sumber:
        editingItem?.sumber ||
        (isLurah ? 'dashboard_lurah' : isKepling ? 'input_kepling' : 'input_petugas'),
      persetujuanPublikasi: true,
      approvedBy:
        !editingItem && isLurah ? currentUser.nama || 'Lurah Kelurahan Mangga' : editingItem?.approvedBy || '',
      approvedAt: !editingItem && isLurah ? nowIso : editingItem?.approvedAt || '',
      isVisible: nextVisible,
      hasKtp: editingItem ? editingItem.hasKtp === true : false,
      statusNib: resolvedStatusNib,
      setujuSyaratNib: editingItem ? editingItem.setujuSyaratNib === true : false,
      nomorNib: resolvedNomorNib,
      hasDokumenNib: editingItem ? editingItem.hasDokumenNib === true : false,
      tayangAt: resolvedTayangAt,
      batasWaktuNib: resolvedBatasWaktuNib,
      pinHash: editingItem ? editingItem.pinHash || '' : '',
      createdByUid: editingItem ? editingItem.createdByUid || '' : currentUser.id || '',
      didaftarkanOleh: editingItem ? editingItem.didaftarkanOleh || '' : currentUser.nama || '',
      didaftarkanOlehRole: editingItem
        ? editingItem.didaftarkanOlehRole || ''
        : isKepling
        ? 'kepling'
        : currentUser.role || '',
      didaftarkanOlehLingkungan: editingItem
        ? editingItem.didaftarkanOlehLingkungan || ''
        : currentUser.lingkungan || '',
      createdAt: editingItem ? editingItem.createdAt : nowIso,
      updatedAt: nowIso,
    };

    setIsSubmitting(true);
    const res = await saveUmkmItemServer(item, !editingItem);
    setIsSubmitting(false);

    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      if (!editingItem && isLurah && res.id) {
        const pinRes = await generateAndSaveUmkmPin({
          id: res.id,
          namaUmkm: item.namaUmkm,
          namaPemilik: item.namaPemilik,
          nomorWhatsApp: item.nomorWhatsApp,
        });
        if (pinRes.success && pinRes.pinPlain) {
          setPinMap((prev) => ({ ...prev, [res.id!]: pinRes.pinPlain! }));
        }
      }
      if (!editingItem && !isLurah) {
        onShowToast(
          'Berhasil tersimpan ke Firestore (umkm_mangga) — Menunggu Verifikasi Lurah',
          'success'
        );
        setActiveSubTab('pending');
      } else {
        onShowToast('Berhasil tersimpan ke Firestore (umkm_mangga)', 'success');
      }
      setIsModalOpen(false);
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menyimpan data ke Firestore.';
      const fullErr = `Gagal menyimpan ke Firestore [${code}]: ${msg}`;
      setErrorMsg(fullErr);
      onShowToast(fullErr, 'error');
    }
  };

  const handleGenerateOrResetPin = async (item: UmkmItem) => {
    if (!isLurah) return;
    setBusyPinId(item.id);
    const res = await generateAndSaveUmkmPin(item);
    setBusyPinId(null);
    if (res.success && res.pinPlain) {
      setPinMap((prev) => ({ ...prev, [item.id]: res.pinPlain! }));
      onShowToast(`PIN Kelola "${item.namaUmkm}" berhasil dibuat: ${res.pinPlain}`, 'success');
    } else {
      onShowToast(res.error?.message || 'Gagal membuat PIN Kelola.', 'error');
    }
  };

  const handleApproveAndPublish = async (item: UmkmItem) => {
    if (!isLurah) return;
    setBusyActionId(item.id);
    const res = await updateUmkmStatusServer(
      item.id,
      'approved',
      currentUser.nama || 'Lurah Kelurahan Mangga',
      { currentItem: item }
    );

    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      let generatedPin = pinMap[item.id] || '';
      if (!item.pinHash || !generatedPin) {
        const pinRes = await generateAndSaveUmkmPin(item);
        if (pinRes.success && pinRes.pinPlain) {
          generatedPin = pinRes.pinPlain;
          setPinMap((prev) => ({ ...prev, [item.id]: pinRes.pinPlain! }));
        }
      }
      setBusyActionId(null);
      setApprovedBannerItem(item);
      const graceNote =
        normalizeStatusNib(item.statusNib) === 'belum'
          ? ' · Masa tenggang NIB 90 hari dimulai hari ini.'
          : '';
      onShowToast(
        generatedPin
          ? `UMKM "${item.namaUmkm}" disetujui & tayang di /umkm (PIN Kelola: ${generatedPin})${graceNote}`
          : `UMKM "${item.namaUmkm}" disetujui & langsung tayang di /umkm${graceNote}`,
        'success'
      );
    } else {
      setBusyActionId(null);
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menyetujui UMKM.';
      onShowToast(`Gagal menyetujui UMKM [${code}]: ${msg}`, 'error');
    }
  };

  const handleMergeToExisting = async (pendingItem: UmkmItem, targetStore: UmkmItem) => {
    if (!isLurah) return;
    setBusyActionId(pendingItem.id);
    const res = await mergePendingProductsToExistingStore(pendingItem, targetStore);
    setBusyActionId(null);

    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      const addedCount = getUmkmProducts(pendingItem).length;
      onShowToast(
        `${addedCount} produk dari "${pendingItem.namaUmkm}" berhasil digabungkan ke toko "${targetStore.namaUmkm}" dan antrean pending dihapus.`,
        'success'
      );
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menggabungkan produk.';
      onShowToast(`Gagal menggabungkan produk [${code}]: ${msg}`, 'error');
    }
  };

  const handleReplaceExisting = async (pendingItem: UmkmItem, targetStore: UmkmItem) => {
    if (!isLurah) return;
    setBusyActionId(pendingItem.id);
    const res = await replaceExistingStoreWithPending(
      pendingItem,
      targetStore,
      currentUser.nama || 'Lurah Kelurahan Mangga'
    );
    setBusyActionId(null);

    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      onShowToast(
        `Data toko "${targetStore.namaUmkm}" berhasil diperbarui dengan data terbaru (status tetap tayang).`,
        'success'
      );
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal mengganti data toko lama.';
      onShowToast(`Gagal mengganti data toko [${code}]: ${msg}`, 'error');
    }
  };

  const handleHideStore = async (item: UmkmItem) => {
    if (!isLurah) return;
    setBusyActionId(item.id);
    const res = await updateUmkmStatusServer(item.id, 'hidden');
    setBusyActionId(null);
    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      onShowToast(`UMKM "${item.namaUmkm}" disembunyikan dari /umkm.`, 'success');
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menyembunyikan UMKM.';
      onShowToast(`Gagal menyembunyikan UMKM [${code}]: ${msg}`, 'error');
    }
  };

  const handleRepublishStore = async (item: UmkmItem) => {
    if (!isLurah) return;
    setBusyActionId(item.id);
    const res = await updateUmkmStatusServer(
      item.id,
      'approved',
      currentUser.nama || 'Lurah Kelurahan Mangga',
      { currentItem: item }
    );
    setBusyActionId(null);
    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      onShowToast(`UMKM "${item.namaUmkm}" ditayangkan kembali di /umkm.`, 'success');
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menayangkan kembali UMKM.';
      onShowToast(`Gagal menayangkan kembali [${code}]: ${msg}`, 'error');
    }
  };

  const handleConfirmDeleteNibFile = async () => {
    if (!deleteNibTarget || !isLurah) return;
    setBusyActionId(deleteNibTarget.id);
    const res = await deleteUmkmNibPrivat(deleteNibTarget.id);
    setBusyActionId(null);
    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      onShowToast(
        `File NIB usaha "${deleteNibTarget.name}" telah dihapus permanen setelah verifikasi.`,
        'success'
      );
      setDeleteNibTarget(null);
    } else {
      onShowToast(res.error?.message || 'Gagal menghapus file NIB.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !isLurah) return;
    setBusyActionId(deleteTarget.id);
    const res = await deleteUmkmItemServer(deleteTarget.id);
    setBusyActionId(null);

    if (res.success) {
      deletePublicCache(umkmCacheKey).catch(() => {});
      onShowToast(
        deleteTarget.isReject
          ? `Pengajuan "${deleteTarget.name}" ditolak dan dihapus dari Firestore.`
          : `UMKM "${deleteTarget.name}" berhasil dihapus dari Firestore (umkm_mangga).`,
        'success'
      );
      setDeleteTarget(null);
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menghapus UMKM.';
      onShowToast(`Gagal menghapus UMKM [${code}]: ${msg}`, 'error');
    }
  };

  const handleOpenKtpModal = async (
    item: UmkmItem,
    initialTab: 'ktp' | 'nib' = 'ktp'
  ) => {
    if (!isLurah) return;
    const nibInfo = getUmkmNibGraceInfo(item);
    setKtpModal({
      tokoId: item.id,
      namaUmkm: item.namaUmkm,
      namaPemilik: item.namaPemilik,
      nomorNib: item.nomorNib || '',
      nibBadgeLabel: nibInfo.label,
      nibBadgeState: nibInfo.state,
      activeDocTab: initialTab,
      loading: true,
      fotoKtp: '',
      dokumenNib: '',
      dokumenNibTipe: '',
      dokumenNibNama: '',
      error: '',
      isDeletingKtp: false,
      isDeletingNib: false,
    });
    const res = await fetchUmkmKtpPrivat(item.id);
    if (!res.success) {
      setKtpModal((prev) =>
        prev && prev.tokoId === item.id
          ? {
              ...prev,
              loading: false,
              error: res.error?.message || 'Gagal memuat dokumen privat dari Firestore.',
            }
          : prev
      );
      return;
    }
    const fetchedKtp = res.data?.fotoKtp || '';
    const fetchedNib = res.data?.dokumenNib || '';
    const fetchedNibTipe = res.data?.dokumenNibTipe || '';
    const fetchedNibNama = res.data?.dokumenNibNama || '';

    if (!fetchedKtp && !fetchedNib) {
      setKtpModal((prev) =>
        prev && prev.tokoId === item.id
          ? {
              ...prev,
              loading: false,
              error: 'Dokumen KTP/NIB tidak ditemukan atau sudah dihapus sebelumnya.',
            }
          : prev
      );
      return;
    }

    const resolvedTab: 'ktp' | 'nib' =
      initialTab === 'nib'
        ? fetchedNib
          ? 'nib'
          : 'ktp'
        : fetchedKtp
        ? 'ktp'
        : 'nib';

    setKtpModal((prev) =>
      prev && prev.tokoId === item.id
        ? {
            ...prev,
            loading: false,
            activeDocTab: resolvedTab,
            fotoKtp: fetchedKtp,
            dokumenNib: fetchedNib,
            dokumenNibTipe: fetchedNibTipe,
            dokumenNibNama: fetchedNibNama,
          }
        : prev
    );
  };

  const handleDeleteKtpPrivat = async () => {
    if (!isLurah || !ktpModal) return;
    const targetId = ktpModal.tokoId;
    const targetName = ktpModal.namaUmkm;
    const stillHasNib = Boolean(ktpModal.dokumenNib);
    setKtpModal((prev) => (prev ? { ...prev, isDeletingKtp: true, error: '' } : prev));
    const res = await deleteUmkmKtpPrivat(targetId);
    if (res.success) {
      if (stillHasNib) {
        setKtpModal((prev) =>
          prev
            ? {
                ...prev,
                fotoKtp: '',
                activeDocTab: 'nib',
                isDeletingKtp: false,
              }
            : prev
        );
      } else {
        setKtpModal(null);
      }
      onShowToast(
        `Foto KTP pemilik "${targetName}" telah dihapus permanen setelah verifikasi.`,
        'success'
      );
    } else {
      const msg = res.error?.message || 'Gagal menghapus foto KTP.';
      setKtpModal((prev) => (prev ? { ...prev, isDeletingKtp: false, error: msg } : prev));
      onShowToast(msg, 'error');
    }
  };

  const handleDeleteNibPrivat = async () => {
    if (!isLurah || !ktpModal) return;
    const targetId = ktpModal.tokoId;
    const targetName = ktpModal.namaUmkm;
    const stillHasKtp = Boolean(ktpModal.fotoKtp);
    setKtpModal((prev) => (prev ? { ...prev, isDeletingNib: true, error: '' } : prev));
    const res = await deleteUmkmNibPrivat(targetId);
    if (res.success) {
      if (stillHasKtp) {
        setKtpModal((prev) =>
          prev
            ? {
                ...prev,
                dokumenNib: '',
                dokumenNibTipe: '',
                dokumenNibNama: '',
                activeDocTab: 'ktp',
                isDeletingNib: false,
              }
            : prev
        );
      } else {
        setKtpModal(null);
      }
      onShowToast(
        `File NIB usaha "${targetName}" telah dihapus permanen setelah verifikasi.`,
        'success'
      );
    } else {
      const msg = res.error?.message || 'Gagal menghapus file NIB.';
      setKtpModal((prev) => (prev ? { ...prev, isDeletingNib: false, error: msg } : prev));
      onShowToast(msg, 'error');
    }
  };

  const anyCompressing =
    isCompressingToko ||
    isCompressingSertifikat ||
    produkDrafts.some((p) => p.isCompressing);

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Compact White Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-3">
        {/* Baris 1: Judul + Filter Lingkungan */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight truncate">
              Kelola Portal UMKM
            </h2>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
              {isLurah
                ? 'Verifikasi pendaftaran warga, kelola etalase multi-produk, dan tayangkan langsung ke /umkm.'
                : isKepling
                ? 'Daftarkan UMKM baru warga dan pantau status verifikasi Lurah untuk UMKM yang Anda daftarkan.'
                : 'Bantu input dan perbarui data UMKM warga. Persetujuan tayang dilakukan oleh akun Lurah.'}
            </p>
          </div>

          {!isKepling && (
            <select
              value={filterLingkungan}
              onChange={(e) => setFilterLingkungan(e.target.value)}
              aria-label="Filter Lingkungan"
              className="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669] shrink-0"
            >
              <option value="all">Semua Lingkungan</option>
              {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                <option key={lk} value={lk}>
                  {lk}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Baris 2: Action Bar (Primary CTA + Aksi Dropdown) */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="h-9 px-3.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Tambah UMKM</span>
          </button>

          <div className="relative" ref={aksiMenuRef}>
            <button
              type="button"
              onClick={() => setIsAksiOpen((prev) => !prev)}
              className="h-9 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Aksi</span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isAksiOpen ? 'rotate-180' : ''}`} />
            </button>

            {isAksiOpen && (
              <div className="absolute left-0 sm:right-0 sm:left-auto mt-1.5 w-52 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-30 animate-in fade-in zoom-in-95 duration-150">
                <button
                  type="button"
                  onClick={async () => {
                    setIsAksiOpen(false);
                    const url = `${getPublicBaseUrl()}/daftar-umkm`;
                    try {
                      await navigator.clipboard.writeText(url);
                      onShowToast(`Link pendaftaran disalin: ${url}`, 'success');
                    } catch {
                      onShowToast(`Link pendaftaran: ${url}`, 'info');
                    }
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span>Salin Link Daftar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAksiOpen(false);
                    window.history.pushState({}, '', '/daftar-umkm');
                    window.dispatchEvent(new PopStateEvent('popstate'));
                    window.scrollTo(0, 0);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span>Buka Form Daftar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KPI Strip 2x2 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveSubTab('pending')}
          className={`bg-white rounded-xl border p-3.5 shadow-xs text-left transition-colors cursor-pointer ${
            activeSubTab === 'pending'
              ? 'border-amber-300 ring-1 ring-amber-200/70'
              : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 truncate">Menunggu Verifikasi</span>
            <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-amber-600 tabular-nums">
            {isLoading && items.length === 0 ? (
              <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              pendingItems.length
            )}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">Antrean pemeriksaan Lurah</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('approved')}
          className={`bg-white rounded-xl border p-3.5 shadow-xs text-left transition-colors cursor-pointer ${
            activeSubTab === 'approved'
              ? 'border-[#059669]/50 ring-1 ring-[#059669]/20'
              : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 truncate">Sudah Tayang</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#059669] tabular-nums">
            {isLoading && items.length === 0 ? (
              <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              approvedItems.length
            )}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">Aktif di portal /umkm</p>
        </button>

        {isLurah ? (
          <button
            type="button"
            onClick={() => setActiveSubTab('hidden')}
            className={`bg-white rounded-xl border p-3.5 shadow-xs text-left transition-colors cursor-pointer ${
              activeSubTab === 'hidden'
                ? 'border-slate-400 ring-1 ring-slate-200'
                : 'border-slate-200/80 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500 truncate">Disembunyikan</span>
              <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
              {isLoading && items.length === 0 ? (
                <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
              ) : (
                hiddenItems.length
              )}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">Arsip / non-aktif sementara</p>
          </button>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500 truncate">Total Produk</span>
              <Store className="w-3.5 h-3.5 text-[#059669] shrink-0" />
            </div>
            <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
              {isLoading && items.length === 0 ? (
                <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
              ) : (
                [...pendingItems, ...approvedItems].reduce(
                  (acc, it) => acc + getUmkmTotalProductCount(it),
                  0
                )
              )}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">Etalase terdaftar</p>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 truncate">Total UMKM</span>
            <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
            {isLoading && items.length === 0 ? (
              <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              pendingItems.length + approvedItems.length + (isLurah ? hiddenItems.length : 0)
            )}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">
            {isKepling ? 'Terdata oleh akun Anda' : 'Seluruh status UMKM'}
          </p>
        </div>
      </div>

      {/* Notifikasi Aksi Cepat "Kabari via WA" tepat setelah Lurah menyetujui UMKM */}
      {isLurah && approvedBannerItem && (() => {
        const bannerPin = pinMap[approvedBannerItem.id] || '';
        const waNotifyUrl = buildUmkmApprovalWhatsAppUrl(approvedBannerItem, bannerPin);
        return (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-start gap-3 min-w-0">
              <span className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-bold text-emerald-950">
                  Usaha &ldquo;{approvedBannerItem.namaUmkm}&rdquo; resmi tayang!
                </p>
                <p className="text-xs text-emerald-800">
                  {waNotifyUrl
                    ? `Kirim link etalase, link kelola produk, dan PIN rahasia${
                        bannerPin ? ` (${bannerPin})` : ''
                      } langsung ke pemilik via WhatsApp.`
                    : 'Nomor WhatsApp pemilik belum tersedia untuk dikirim notifikasi.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const storeUrl = getUmkmStoreUrl(approvedBannerItem);
                  try {
                    await navigator.clipboard.writeText(storeUrl);
                    onShowToast('Link toko berhasil disalin!', 'success');
                  } catch {
                    onShowToast(`Link toko: ${storeUrl}`, 'info');
                  }
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-teal-50 text-[#0F766E] border border-teal-200 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
                title="Salin link khusus etalase toko"
              >
                <Link2 className="w-4 h-4 shrink-0" />
                <span>Salin Link Toko</span>
              </button>
              {waNotifyUrl && (
                <a
                  href={waNotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1fb657] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 shrink-0 fill-current" />
                  <span>Kabari via WA</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setApprovedBannerItem(null)}
                className="p-2 rounded-xl hover:bg-emerald-100 text-emerald-800 cursor-pointer"
                aria-label="Tutup notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Filter Tabs + Pencarian */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Interactive Segmented Filter Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSubTab('pending')}
              className={`h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'pending'
                  ? 'bg-[#059669] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className={`w-3.5 h-3.5 shrink-0 ${activeSubTab === 'pending' ? 'text-white' : 'text-amber-600'}`} />
              <span>Menunggu Verifikasi</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                  activeSubTab === 'pending'
                    ? 'bg-white/20 text-white'
                    : pendingItems.length > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {pendingItems.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('approved')}
              className={`h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'approved'
                  ? 'bg-[#059669] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${activeSubTab === 'approved' ? 'text-white' : 'text-[#059669]'}`} />
              <span>Sudah Tayang</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                  activeSubTab === 'approved'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/80 text-slate-700'
                }`}
              >
                {approvedItems.length}
              </span>
            </button>

            {isLurah && (
              <button
                type="button"
                onClick={() => setActiveSubTab('hidden')}
                className={`h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'hidden'
                    ? 'bg-[#059669] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <EyeOff className={`w-3.5 h-3.5 shrink-0 ${activeSubTab === 'hidden' ? 'text-white' : 'text-slate-500'}`} />
                <span>Disembunyikan</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                    activeSubTab === 'hidden'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 text-slate-700'
                  }`}
                >
                  {hiddenItems.length}
                </span>
              </button>
            )}
          </div>

          {/* Search */}
          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari toko atau produk..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669]"
            />
          </div>
        </div>
      </div>

      {/* Daftar UMKM */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-slate-500 text-xs sm:text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-[#059669] mx-auto mb-2" />
          Memuat data UMKM dari Firestore...
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-12 text-center space-y-2">
          <Store className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">
            {activeSubTab === 'pending'
              ? isKepling
                ? 'Belum Ada UMKM Menunggu Verifikasi'
                : 'Tidak Ada Pendaftaran Menunggu Verifikasi'
              : activeSubTab === 'hidden'
              ? 'Tidak Ada UMKM Disembunyikan'
              : isKepling
              ? 'Belum Ada UMKM Anda yang Tayang'
              : 'Belum Ada UMKM Tayang'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500">
            {isKepling
              ? 'Klik "Tambah UMKM Baru" untuk mendaftarkan usaha warga. Daftar ini hanya menampilkan UMKM yang Anda daftarkan.'
              : activeSubTab === 'pending'
              ? 'Semua pengajuan pendaftaran warga sudah diverifikasi.'
              : activeSubTab === 'hidden'
              ? 'UMKM yang disembunyikan dari katalog publik akan tampil di sini.'
              : 'Klik "Tambah UMKM Baru" atau setujui pengajuan dari tab Menunggu Verifikasi.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-[#E2E8F0] text-slate-600 font-semibold">
                  <th className="p-4">Toko &amp; Produk</th>
                  <th className="p-4">Pemilik &amp; Kontak</th>
                  <th className="p-4">Lokasi</th>
                  <th className="p-4">Status</th>
                  {!isKepling && <th className="p-4 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#0F172A]">
                {displayedItems.map((item) => {
                  const coverPhoto = getUmkmCoverPhoto(item);
                  const prods = getUmkmProducts(item);
                  const totalProdCount = getUmkmTotalProductCount(item);
                  const priceLabel = getUmkmDisplayPrice(item);
                  const pending = isUmkmPending(item);
                  const hidden = isUmkmHidden(item);
                  const frozenByNib = isUmkmFrozenByNib(item);
                  const nibInfo = getUmkmNibGraceInfo(item);
                  const isBusy = busyActionId === item.id;
                  const duplicateMatch =
                    isLurah && pending ? findMatchingApprovedStore(item, approvedItems) : null;
                  const categoryDisplay =
                    item.kategoriList && item.kategoriList.length > 1
                      ? item.kategoriList.join(', ')
                      : normalizeJenisProdukLabel(item.jenisProduk);

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-4">
                        <div className="flex items-start gap-3">
                          <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                            {coverPhoto ? (
                              <img
                                src={coverPhoto}
                                alt={item.namaUmkm}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#0F766E]">
                                <Store className="w-5 h-5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <span className="font-bold text-slate-900 block">
                              {item.namaUmkm}
                            </span>
                            {duplicateMatch && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                                <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0" />
                                <span>
                                  Mirip toko sudah tayang: {duplicateMatch.store.namaUmkm}
                                </span>
                              </span>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                              <span className="text-[#0F766E] font-medium">
                                {categoryDisplay}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums font-medium text-slate-700">
                                {totalProdCount} Produk
                              </span>
                              {isKulinerCategory(item.jenisProduk) && item.statusHalal === 'halal' && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold">
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>Halal</span>
                                </span>
                              )}
                              {isKulinerCategory(item.jenisProduk) && item.statusHalal === 'non_halal' && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                                  Non-Halal
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 truncate max-w-xs">
                              {prods.map((p) => p.nama).filter(Boolean).join(', ')}
                            </p>
                            {priceLabel && (
                              <span className="text-xs font-bold text-[#0F766E] tabular-nums block">
                                {priceLabel}
                              </span>
                            )}
                            {isKulinerCategory(item.jenisProduk) &&
                              item.statusHalal === 'halal' &&
                              (item.noSertifikatHalal || item.fotoSertifikatHalal) && (
                                <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-1.5 max-w-xs">
                                  {item.fotoSertifikatHalal && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSertifikatPreviewModal({
                                          namaUmkm: item.namaUmkm,
                                          noSertifikatHalal: item.noSertifikatHalal || '',
                                          fotoUrl: item.fotoSertifikatHalal || '',
                                        })
                                      }
                                      className="w-10 h-10 rounded-md border border-emerald-200 bg-white overflow-hidden shrink-0 cursor-pointer hover:opacity-85 transition-opacity"
                                      title="Lihat Foto Sertifikat Halal ukuran penuh"
                                    >
                                      <img
                                        src={item.fotoSertifikatHalal}
                                        alt={`Sertifikat Halal ${item.namaUmkm}`}
                                        className="w-full h-full object-contain"
                                      />
                                    </button>
                                  )}
                                  <div className="min-w-0 text-[11px] leading-snug">
                                    <span className="block font-semibold text-emerald-800">
                                      No. Sertifikat Halal
                                    </span>
                                    <span className="block font-mono text-emerald-950 truncate">
                                      {item.noSertifikatHalal || '-'}
                                    </span>
                                    {item.fotoSertifikatHalal && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSertifikatPreviewModal({
                                            namaUmkm: item.namaUmkm,
                                            noSertifikatHalal: item.noSertifikatHalal || '',
                                            fotoUrl: item.fotoSertifikatHalal || '',
                                          })
                                        }
                                        className="text-emerald-700 hover:underline font-semibold cursor-pointer"
                                      >
                                        Lihat Foto
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                          </div>
                        </div>
                      </td>

                      <td className="p-4 space-y-1 align-top">
                        <span className="font-semibold block text-slate-800">
                          {item.namaPemilik}
                        </span>
                        <span className="text-xs font-mono text-slate-500 flex items-center gap-1 tabular-nums">
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{item.nomorWhatsApp}</span>
                        </span>
                        {isLurah && (nibInfo.label || item.nomorNib) && (
                          <div className="mt-1.5 space-y-1">
                            {nibInfo.state === 'verified' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                                <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span>{nibInfo.label}</span>
                              </span>
                            )}
                            {(nibInfo.state === 'grace' || nibInfo.state === 'pending_tayang') && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold">
                                <Clock className="w-3 h-3 text-amber-700 shrink-0" />
                                <span>{nibInfo.label}</span>
                              </span>
                            )}
                            {nibInfo.state === 'frozen' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-300 text-rose-800 text-[11px] font-bold">
                                <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                                <span>{nibInfo.label}</span>
                              </span>
                            )}
                            {item.nomorNib && (
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold">
                                <FileText className="w-3 h-3 text-emerald-700 shrink-0" />
                                <span>
                                  NIB:{' '}
                                  <strong className="font-mono tracking-wider tabular-nums text-slate-900">
                                    {item.nomorNib}
                                  </strong>
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                        {isLurah && (item.hasKtp || item.hasDokumenNib) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {item.hasKtp && (
                              <button
                                type="button"
                                onClick={() => handleOpenKtpModal(item, 'ktp')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-[#0F766E] text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>Lihat KTP Pemilik</span>
                              </button>
                            )}
                            {item.hasDokumenNib && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenKtpModal(item, 'nib')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
                                >
                                  <FileText className="w-3.5 h-3.5 shrink-0" />
                                  <span>Lihat Foto/PDF NIB</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteNibTarget({ id: item.id, name: item.namaUmkm })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
                                  title="Hapus file foto/PDF NIB dari penyimpanan setelah diverifikasi"
                                >
                                  <Trash2 className="w-3 h-3 shrink-0" />
                                  <span>Hapus File NIB</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                        {isLurah && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                              <KeyRound className="w-3 h-3 text-amber-700 shrink-0" />
                              <span>
                                PIN Kelola:{' '}
                                <strong className="font-mono tracking-wider">
                                  {pinMap[item.id] || (item.pinHash ? '••••••' : 'Belum dibuat')}
                                </strong>
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={busyPinId === item.id}
                              onClick={() => handleGenerateOrResetPin(item)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-amber-50 disabled:opacity-60 text-amber-900 border border-amber-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
                              title="Buat baru atau reset PIN 6 digit pemilik toko"
                            >
                              {busyPinId === item.id ? (
                                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                              ) : (
                                <RefreshCw className="w-3 h-3 shrink-0" />
                              )}
                              <span>{pinMap[item.id] || item.pinHash ? 'Reset PIN' : 'Buat PIN'}</span>
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="p-4 align-top">
                        <span className="font-semibold text-slate-800 block">
                          {item.lingkungan}
                        </span>
                        <span className="text-xs text-slate-500 block max-w-[220px] truncate">
                          {item.alamatLengkap}
                        </span>
                      </td>

                      <td className="p-4 align-top">
                        <div className="space-y-1.5">
                          {pending ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>Menunggu Verifikasi Lurah</span>
                            </span>
                          ) : hidden ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                              <EyeOff className="w-3.5 h-3.5 shrink-0" />
                              <span>Disembunyikan</span>
                            </span>
                          ) : frozenByNib ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>Dibekukan (Masa Tenggang NIB Habis)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Tayang di /umkm</span>
                            </span>
                          )}

                          {isLurah && item.didaftarkanOlehRole === 'kepling' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-[#0F766E] text-[11px] font-semibold">
                              Via Kepling {item.didaftarkanOlehLingkungan || item.lingkungan}
                            </span>
                          ) : pending && item.sumber ? (
                            <span className="block text-[11px] text-slate-500">
                              Sumber:{' '}
                              {item.sumber === 'pendaftaran_warga'
                                ? 'Pendaftaran Warga'
                                : 'Input Petugas'}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {!isKepling && (
                        <td className="p-4 text-right align-top">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {/* Tombol Verifikasi KHUSUS LURAH (super_admin) pada tab Menunggu Verifikasi */}
                          {isLurah && pending && duplicateMatch ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleMergeToExisting(item, duplicateMatch.store)
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <GitMerge className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>Gabungkan Produk ke Toko Lama</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleReplaceExisting(item, duplicateMatch.store)
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-900 border border-amber-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                                <span>Ganti Data Toko Lama</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleApproveAndPublish(item)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white hover:bg-teal-50 disabled:opacity-60 text-[#0F766E] border border-[#0F766E] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span>Tayangkan Terpisah</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setDeleteTarget({
                                    id: item.id,
                                    name: item.namaUmkm,
                                    isReject: true,
                                  })
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Tolak / Hapus
                              </button>
                            </>
                          ) : isLurah && pending ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleApproveAndPublish(item)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                <span>Setujui &amp; Tayangkan</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setDeleteTarget({
                                    id: item.id,
                                    name: item.namaUmkm,
                                    isReject: true,
                                  })
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Tolak / Hapus
                              </button>
                            </>
                          ) : null}

                          {/* Tombol pada tab Sudah Tayang khusus Lurah: Salin Link Toko, Kabari via WA & Sembunyikan */}
                          {isLurah && !pending && !hidden && (() => {
                            const waNotifyUrl = buildUmkmApprovalWhatsAppUrl(item, pinMap[item.id]);
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const storeUrl = getUmkmStoreUrl(item);
                                    try {
                                      await navigator.clipboard.writeText(storeUrl);
                                      onShowToast('Link toko berhasil disalin!', 'success');
                                    } catch {
                                      onShowToast(`Link toko: ${storeUrl}`, 'info');
                                    }
                                  }}
                                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white hover:bg-teal-50 text-[#0F766E] border border-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                                  title={`Salin link khusus ${item.namaUmkm}`}
                                >
                                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Salin Link Toko</span>
                                </button>
                                {waNotifyUrl && (
                                  <a
                                    href={waNotifyUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1fb657] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
                                    title={`Kirim kabar tayang ke pemilik ${item.namaUmkm} via WhatsApp`}
                                  >
                                    <MessageCircle className="w-3.5 h-3.5 shrink-0 fill-current" />
                                    <span>Kabari via WA</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleHideStore(item)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  title="Sembunyikan dari katalog publik"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>Sembunyikan</span>
                                </button>
                              </>
                            );
                          })()}

                          {/* Tombol pada tab Disembunyikan khusus Lurah: Tayangkan Kembali & Hapus Permanen */}
                          {isLurah && hidden && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRepublishStore(item)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>Tayangkan Kembali</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setDeleteTarget({
                                    id: item.id,
                                    name: item.namaUmkm,
                                    isReject: false,
                                  })
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Hapus Permanen</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(item)}
                            className="p-2 rounded-lg bg-teal-50 hover:bg-teal-100 text-[#0F766E] cursor-pointer"
                            title="Edit data UMKM"
                            aria-label="Edit UMKM"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          {isLurah && !pending && !hidden && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  id: item.id,
                                  name: item.namaUmkm,
                                  isReject: false,
                                })
                              }
                              className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title="Hapus UMKM"
                              aria-label="Hapus UMKM"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Form Tambah / Edit Multi-Produk UMKM */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-7 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="space-y-0.5">
                <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  {editingItem ? 'Edit Data UMKM' : 'Tambah UMKM Baru'}
                </h3>
                {!editingItem && !isLurah && (
                  <p className="text-xs text-amber-700 font-medium">
                    Data akan disimpan sebagai Menunggu Verifikasi Lurah sebelum tayang di /umkm.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6 text-xs sm:text-sm">
              {/* BLOK 1 — PROFIL USAHA */}
              <div className="space-y-4">
                <h4 className="font-display text-sm font-bold text-slate-900 pb-1.5 border-b border-slate-100">
                  01. Profil Usaha
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nama Usaha UMKM <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={namaUmkm}
                      onChange={(e) => setNamaUmkm(e.target.value)}
                      onBlur={() => setNamaUmkm((prev) => toUpperClean(prev))}
                      placeholder="Contoh: Dapur Kue Mak Itam"
                      required
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm placeholder:normal-case uppercase focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nama Pemilik <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={namaPemilik}
                      onChange={(e) => setNamaPemilik(e.target.value)}
                      onBlur={() => setNamaPemilik((prev) => toProperCase(prev))}
                      placeholder="Contoh: Ibu Siti Aminah"
                      required
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm placeholder:normal-case capitalize focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>
                </div>

                {/* Status & Nomor NIB (Khusus Lurah dapat memperbarui status NIB & membuka kembali toko dibekukan) */}
                {(() => {
                  const editNibInfo = editingItem ? getUmkmNibGraceInfo(editingItem) : null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="block font-semibold text-slate-800">
                            Status &amp; Nomor Induk Berusaha (NIB)
                          </label>
                          {isLurah && editNibInfo && editNibInfo.state === 'verified' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                              <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span>{editNibInfo.label}</span>
                            </span>
                          )}
                          {isLurah &&
                            editNibInfo &&
                            (editNibInfo.state === 'grace' ||
                              editNibInfo.state === 'pending_tayang') && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold">
                                <Clock className="w-3 h-3 text-amber-700 shrink-0" />
                                <span>{editNibInfo.label}</span>
                              </span>
                            )}
                          {isLurah && editNibInfo && editNibInfo.state === 'frozen' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-300 text-rose-800 text-[11px] font-bold">
                              <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                              <span>{editNibInfo.label}</span>
                            </span>
                          )}
                        </div>
                        {isLurah && editingItem?.hasDokumenNib && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenKtpModal(editingItem, 'nib')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span>Lihat Foto/PDF NIB</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteNibTarget({
                                  id: editingItem.id,
                                  name: editingItem.namaUmkm,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" />
                              <span>Hapus File NIB</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {isLurah && editNibInfo?.state === 'frozen' && (
                        <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed">
                          Toko ini sedang dibekukan dari Portal UMKM karena melewati masa tenggang
                          NIB 90 hari. Pilih <strong>Terverifikasi NIB</strong>, masukkan Nomor NIB
                          13 digit, lalu simpan agar toko langsung aktif tayang kembali.
                        </p>
                      )}

                      {isLurah && (
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-slate-600">
                            Status Verifikasi NIB
                          </span>
                          <div
                            role="radiogroup"
                            aria-label="Status Verifikasi NIB"
                            className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                          >
                            <button
                              type="button"
                              role="radio"
                              aria-checked={statusNib === 'sudah'}
                              onClick={() => setStatusNib('sudah')}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                                statusNib === 'sudah'
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500'
                              }`}
                            >
                              Terverifikasi NIB
                            </button>
                            <button
                              type="button"
                              role="radio"
                              aria-checked={statusNib === 'belum'}
                              onClick={() => setStatusNib('belum')}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                                statusNib === 'belum'
                                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-amber-500'
                              }`}
                            >
                              Belum Punya NIB
                            </button>
                            <button
                              type="button"
                              role="radio"
                              aria-checked={statusNib === ''}
                              onClick={() => setStatusNib('')}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                                statusNib === ''
                                  ? 'bg-slate-700 text-white border-slate-700 shadow-xs'
                                  : 'bg-white text-slate-600 border-slate-300 hover:border-slate-500'
                              }`}
                            >
                              Data Lama / Opsional
                            </button>
                          </div>
                        </div>
                      )}

                      {(!isLurah || statusNib !== 'belum') && (
                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-slate-700">
                            Nomor Induk Berusaha (NIB){' '}
                            {isLurah && statusNib === 'sudah' ? (
                              <span className="text-rose-600">*</span>
                            ) : (
                              <span className="font-normal text-slate-400">
                                (Opsional untuk data lama)
                              </span>
                            )}
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={13}
                            value={nomorNib}
                            onChange={(e) =>
                              setNomorNib(e.target.value.replace(/\D/g, '').slice(0, 13))
                            }
                            placeholder="Contoh: 1234567890123 (13 digit angka)"
                            className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tracking-wider tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                          />
                          {isLurah && statusNib === 'sudah' && (
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Wajib 13 digit angka ({nomorNib.length}/13 digit). Menyimpan perubahan
                              ini akan langsung menampilkan lencana Terverifikasi NIB dan membuka
                              kembali toko bila sebelumnya dibekukan.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="space-y-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Jenis Produk / Kategori <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={jenisProduk}
                      onChange={(e) =>
                        handleJenisProdukChange(e.target.value as JenisProdukUmkm | '')
                      }
                      required
                      className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] ${
                        jenisProduk ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      <option value="">-- Pilih Jenis Produk --</option>
                      {JENIS_PRODUK_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="text-slate-900">
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Status Kehalalan — Hanya tampil untuk kategori Kuliner */}
                  {jenisProduk && isKulinerCategory(jenisProduk) && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-1">
                        <label className="block font-semibold text-slate-700">
                          Status Kehalalan
                        </label>
                        <span className="text-[11px] text-slate-500">
                          Default: Tanpa Label
                        </span>
                      </div>
                      <div
                        role="radiogroup"
                        aria-label="Status Kehalalan"
                        className="grid grid-cols-3 gap-2"
                      >
                        {(
                          [
                            {
                              value: 'tanpa_label',
                              label: 'Tanpa Label',
                              activeClass:
                                'bg-slate-700 text-white border-slate-700 shadow-xs',
                              inactiveClass:
                                'bg-white text-slate-700 border-slate-300 hover:border-slate-500',
                            },
                            {
                              value: 'halal',
                              label: 'Halal',
                              activeClass:
                                'bg-emerald-600 text-white border-emerald-600 shadow-xs',
                              inactiveClass:
                                'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700',
                            },
                            {
                              value: 'non_halal',
                              label: 'Non-Halal',
                              activeClass:
                                'bg-rose-600 text-white border-rose-600 shadow-xs',
                              inactiveClass:
                                'bg-white text-slate-700 border-slate-300 hover:border-rose-500 hover:text-rose-700',
                            },
                          ] as const
                        ).map((opt) => {
                          const isSelected = halalChoice === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              onClick={() => setHalalChoice(opt.value)}
                              className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                isSelected ? opt.activeClass : opt.inactiveClass
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      {halalChoice === 'halal' && (
                        <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-3">
                          <p className="text-xs text-emerald-900 leading-relaxed">
                            Label Halal khusus usaha yang memiliki Sertifikat Halal resmi (BPJPH/MUI). Jika belum, pilih &apos;Tanpa Label&apos;.
                          </p>

                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Nomor Sertifikat Halal <span className="text-rose-600">*</span>
                              </label>
                              <input
                                type="text"
                                value={noSertifikatHalal}
                                onChange={(e) => setNoSertifikatHalal(e.target.value)}
                                placeholder="ID12110000123456789"
                                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-emerald-300 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                              />
                            </div>

                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Upload Foto Sertifikat Halal <span className="text-rose-600">*</span>
                              </label>
                              {fotoSertifikatHalal ? (
                                <div className="rounded-xl border border-emerald-200 bg-white p-2.5 space-y-2">
                                  <div className="w-full h-40 rounded-lg bg-slate-100 flex items-center justify-center overflow-hidden">
                                    <img
                                      src={fotoSertifikatHalal}
                                      alt="Pratinjau Sertifikat Halal"
                                      className="w-full h-full object-contain"
                                    />
                                  </div>
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="text-emerald-700 font-medium">
                                      Foto siap disimpan{fotoSertifikatSizeKb > 0 ? ` (${fotoSertifikatSizeKb} KB)` : ''}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setFotoSertifikatHalal('');
                                        setFotoSertifikatSizeKb(0);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Hapus Foto</span>
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-emerald-300 bg-white hover:bg-emerald-50/50 px-4 py-4 cursor-pointer transition-colors">
                                  {isCompressingSertifikat ? (
                                    <>
                                      <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
                                      <span className="text-xs font-medium text-emerald-800">
                                        Mengompres foto sertifikat...
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Upload className="w-5 h-5 text-emerald-700" />
                                      <span className="text-xs font-semibold text-emerald-800">
                                        Pilih Foto Sertifikat Halal (BPJPH/MUI)
                                      </span>
                                    </>
                                  )}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleUploadFotoSertifikat}
                                    className="sr-only"
                                  />
                                </label>
                              )}
                            </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Lingkungan <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={lingkungan}
                      onChange={(e) => setLingkungan(e.target.value)}
                      required
                      className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] ${
                        lingkungan ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      <option value="">-- Pilih Lingkungan --</option>
                      {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                        <option key={lk} value={lk} className="text-slate-900">
                          {lk}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Alamat Lengkap Usaha <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={alamatLengkap}
                    onChange={(e) => setAlamatLengkap(e.target.value)}
                    onBlur={() => setAlamatLengkap((prev) => toProperCase(prev))}
                    placeholder="Contoh: Jl. Tembakau Raya No. 42"
                    required
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm placeholder:normal-case capitalize focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Nomor WhatsApp Aktif <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="tel"
                      value={nomorWhatsApp}
                      onChange={(e) => setNomorWhatsApp(e.target.value)}
                      onBlur={() => {
                        if (nomorWhatsApp.trim()) {
                          setNomorWhatsApp(normalizeWaNumber(nomorWhatsApp));
                        }
                      }}
                      placeholder="0812xxxxxxxx"
                      required
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      IG / Tautan Toko Online{' '}
                      <span className="font-normal text-slate-400">(Opsional)</span>
                    </label>
                    <input
                      type="text"
                      value={tautanTokoOnline}
                      onChange={(e) => setTautanTokoOnline(e.target.value)}
                      placeholder="@toko atau link marketplace"
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>
                </div>

                {tautanTokoOnline.trim() && (() => {
                  const parsed = parseStoreLink(tautanTokoOnline);
                  return (
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <span>Pratinjau:</span>
                      <a
                        href={parsed.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                        style={{ color: parsed.color }}
                      >
                        <StoreLinkIcon iconType={parsed.iconType} className="w-4 h-4 shrink-0" />
                        <span>{parsed.label}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                  );
                })()}

                {/* Foto Toko Opsional */}
                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-700">
                    Foto / Flyer Toko <span className="font-normal text-slate-400">(Opsional)</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                      {fotoToko ? (
                        <img
                          src={fotoToko}
                          alt="Foto toko"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Store className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        id="staff-foto-toko"
                        onChange={handleUploadFotoToko}
                        className="sr-only"
                      />
                      <label
                        htmlFor="staff-foto-toko"
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        {isCompressingToko ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-[#0F766E]" />
                        )}
                        <span>{fotoToko ? 'Ganti Foto Toko' : 'Unggah Foto Toko'}</span>
                      </label>
                      {fotoToko && (
                        <button
                          type="button"
                          onClick={() => {
                            setFotoToko('');
                            setFotoTokoSizeKb(0);
                          }}
                          className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                      {fotoTokoSizeKb > 0 && (
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {fotoTokoSizeKb} KB
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* BLOK 2 — MULTI-PRODUK (HINGGA 5) */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    02. Daftar Produk ({produkDrafts.length} / {MAX_UMKM_PRODUCTS})
                  </h4>
                </div>

                <div className="divide-y divide-slate-200/80">
                  {produkDrafts.map((prod, idx) => (
                    <div key={prod.key} className="py-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">
                          Produk #{idx + 1}
                        </span>
                        {produkDrafts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveProduct(prod.key)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={prod.nama}
                          onChange={(e) =>
                            handleProductFieldChange(prod.key, 'nama', e.target.value)
                          }
                          onBlur={() =>
                            handleProductFieldChange(prod.key, 'nama', toProperCase(prod.nama))
                          }
                          placeholder="Nama produk (wajib)"
                          required
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm placeholder:normal-case capitalize focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                        <input
                          type="text"
                          value={prod.harga}
                          onChange={(e) =>
                            handleProductFieldChange(prod.key, 'harga', e.target.value)
                          }
                          placeholder="Harga (opsional, mis. 15000)"
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                      </div>

                      {(() => {
                        const isJasaCat =
                          normalizeJenisProdukLabel(jenisProduk).toLowerCase() === 'jasa';
                        const suggestions = getSatuanHargaSuggestions(jenisProduk);
                        return (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={prod.satuanHarga}
                              onChange={(e) =>
                                handleProductFieldChange(prod.key, 'satuanHarga', e.target.value)
                              }
                              placeholder={
                                isJasaCat
                                  ? 'Satuan harga (opsional, misal: per hari)'
                                  : 'Satuan harga (opsional, misal: per porsi)'
                              }
                              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                            />
                            <div className="flex flex-wrap items-center gap-1.5">
                              {suggestions.map((unit) => {
                                const active =
                                  prod.satuanHarga.trim().toLowerCase() === unit.toLowerCase();
                                return (
                                  <button
                                    key={unit}
                                    type="button"
                                    onClick={() =>
                                      handleProductFieldChange(
                                        prod.key,
                                        'satuanHarga',
                                        active ? '' : unit
                                      )
                                    }
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0F766E] hover:text-[#0F766E]'
                                    }`}
                                  >
                                    {unit}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {(() => {
                        const detailMeta = getProductDetailFieldMeta(jenisProduk);
                        return (
                          <div className="space-y-2">
                            <div className="space-y-1">
                              <label className="block text-[11px] font-semibold text-slate-600">
                                {detailMeta.bahanLabel}
                              </label>
                              <input
                                type="text"
                                maxLength={200}
                                value={prod.bahanBaku}
                                onChange={(e) =>
                                  handleProductFieldChange(prod.key, 'bahanBaku', e.target.value)
                                }
                                placeholder={detailMeta.bahanPlaceholder}
                                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Deskripsi Produk (Opsional)
                              </label>
                              <textarea
                                rows={2}
                                maxLength={250}
                                value={prod.deskripsiProduk}
                                onChange={(e) =>
                                  handleProductFieldChange(
                                    prod.key,
                                    'deskripsiProduk',
                                    e.target.value
                                  )
                                }
                                placeholder={detailMeta.deskripsiPlaceholder}
                                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                              />
                            </div>
                          </div>
                        );
                      })()}

                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                          {prod.fotoUrl ? (
                            <img
                              src={prod.fotoUrl}
                              alt={prod.nama || `Produk ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          id={`staff-foto-prod-${prod.key}`}
                          onChange={(e) => handleUploadProductPhoto(prod.key, e)}
                          className="sr-only"
                        />
                        <label
                          htmlFor={`staff-foto-prod-${prod.key}`}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-dashed border-[#0F766E] bg-teal-50/40 hover:bg-teal-50 text-xs font-semibold text-[#0F766E] cursor-pointer"
                        >
                          {prod.isCompressing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {prod.isCompressing
                              ? 'Mengompres...'
                              : prod.fotoUrl
                              ? 'Ganti Foto'
                              : 'Unggah Foto Produk'}
                          </span>
                        </label>
                        {prod.fotoSizeKb > 0 && (
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {prod.fotoSizeKb} KB
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {produkDrafts.length < MAX_UMKM_PRODUCTS && (
                  <button
                    type="button"
                    onClick={handleAddProduct}
                    className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-dashed border-slate-300 hover:border-[#0F766E] text-xs font-semibold text-slate-700 hover:text-[#0F766E] cursor-pointer"
                  >
                    + Tambah Produk Lain
                  </button>
                )}
              </div>

              {!editingItem && (
                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={isConsentChecked}
                    onChange={(e) => setIsConsentChecked(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#0F766E] shrink-0"
                    required
                  />
                  <span className="text-xs text-slate-600 leading-relaxed">
                    Data pelaku dan produk UMKM ini benar serta telah disetujui pemilik untuk
                    dipublikasikan di Portal UMKM Kelurahan Mangga.
                  </span>
                </label>
              )}

              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || anyCompressing}
                  className="min-h-[42px] px-6 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold text-xs inline-flex items-center gap-2 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Data UMKM'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Tolak / Hapus (Khusus Lurah) */}
      {deleteTarget && isLurah && (
        <div
          onClick={() => setDeleteTarget(null)}
          className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display font-bold text-slate-900 text-base">
                {deleteTarget.isReject ? 'Tolak & Hapus Pendaftaran?' : 'Hapus Data UMKM?'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Data <strong>{deleteTarget.name}</strong> akan dihapus permanen dari Firestore (
                <code>umkm_mangga</code>).
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyActionId === deleteTarget.id}
                onClick={handleConfirmDelete}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                {busyActionId === deleteTarget.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>{deleteTarget.isReject ? 'Ya, Tolak & Hapus' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Foto Sertifikat Halal (Ukuran Penuh) */}
      {sertifikatPreviewModal && (
        <div
          onClick={() => setSertifikatPreviewModal(null)}
          className="fixed inset-0 z-[70] bg-slate-900/90 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-emerald-50">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base truncate">
                  Sertifikat Halal — {sertifikatPreviewModal.namaUmkm}
                </h3>
                {sertifikatPreviewModal.noSertifikatHalal && (
                  <p className="text-xs font-mono text-emerald-800 truncate">
                    No. Halal: {sertifikatPreviewModal.noSertifikatHalal}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSertifikatPreviewModal(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-emerald-100 text-slate-700 cursor-pointer shrink-0"
                aria-label="Tutup pratinjau sertifikat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 p-4 bg-slate-100 flex items-center justify-center overflow-auto">
              <img
                src={sertifikatPreviewModal.fotoUrl}
                alt={`Sertifikat Halal ${sertifikatPreviewModal.namaUmkm}`}
                className="max-h-[72dvh] w-full object-contain mx-auto rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus File NIB (Khusus Lurah) */}
      {deleteNibTarget && isLurah && (
        <div
          onClick={() => setDeleteNibTarget(null)}
          className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 text-center"
          >
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display font-bold text-slate-900 text-base">
                Hapus File NIB (Sudah Diverifikasi)?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                File foto/PDF NIB milik <strong>{deleteNibTarget.name}</strong> akan dihapus dari
                penyimpanan privat untuk menghemat kapasitas. Nomor NIB dan status Terverifikasi NIB
                tetap tersimpan.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteNibTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyActionId === deleteNibTarget.id}
                onClick={handleConfirmDeleteNibFile}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                {busyActionId === deleteNibTarget.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Ya, Hapus File NIB</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Verifikasi Dokumen Privat KTP & NIB (Khusus Lurah / super_admin) */}
      {isLurah && ktpModal && (
        <div
          onClick={() =>
            !ktpModal.isDeletingKtp && !ktpModal.isDeletingNib && setKtpModal(null)
          }
          className="fixed inset-0 z-[70] bg-slate-900/90 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-teal-50">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 text-[#0F766E] flex-wrap">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base truncate">
                    Verifikasi Dokumen Privat — {ktpModal.namaUmkm}
                  </h3>
                  {ktpModal.nibBadgeLabel && ktpModal.nibBadgeState === 'verified' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                      {ktpModal.nibBadgeLabel}
                    </span>
                  )}
                  {ktpModal.nibBadgeLabel &&
                    (ktpModal.nibBadgeState === 'grace' ||
                      ktpModal.nibBadgeState === 'pending_tayang') && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                        {ktpModal.nibBadgeLabel}
                      </span>
                    )}
                  {ktpModal.nibBadgeLabel && ktpModal.nibBadgeState === 'frozen' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-bold">
                      {ktpModal.nibBadgeLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 truncate">
                  Pemilik: <span className="font-semibold text-slate-800">{ktpModal.namaPemilik}</span>
                  {ktpModal.nomorNib ? (
                    <>
                      {' '}
                      · NIB:{' '}
                      <span className="font-mono font-bold text-amber-900 tabular-nums">
                        {ktpModal.nomorNib}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
              <button
                type="button"
                disabled={ktpModal.isDeletingKtp || ktpModal.isDeletingNib}
                onClick={() => setKtpModal(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-teal-100 text-slate-700 cursor-pointer shrink-0 disabled:opacity-50"
                aria-label="Tutup pratinjau dokumen verifikasi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tab Switcher KTP vs NIB */}
            {!ktpModal.loading && (ktpModal.fotoKtp || ktpModal.dokumenNib) && (
              <div className="px-4 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center gap-2">
                {ktpModal.fotoKtp && (
                  <button
                    type="button"
                    onClick={() =>
                      setKtpModal((prev) => (prev ? { ...prev, activeDocTab: 'ktp' } : prev))
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      ktpModal.activeDocTab === 'ktp'
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Foto KTP Pemilik</span>
                  </button>
                )}
                {ktpModal.dokumenNib && (
                  <button
                    type="button"
                    onClick={() =>
                      setKtpModal((prev) => (prev ? { ...prev, activeDocTab: 'nib' } : prev))
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      ktpModal.activeDocTab === 'nib'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {ktpModal.dokumenNibTipe === 'pdf' ? 'PDF Sertifikat NIB' : 'Foto Sertifikat NIB'}
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 min-h-0 p-4 bg-slate-100 flex items-center justify-center overflow-auto">
              {ktpModal.loading ? (
                <div className="py-12 text-center space-y-2 text-slate-600">
                  <Loader2 className="w-6 h-6 animate-spin text-[#0F766E] mx-auto" />
                  <p className="text-xs font-medium">Mengambil dokumen privat dari Firestore...</p>
                </div>
              ) : ktpModal.error ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs font-medium text-rose-800 flex items-center gap-2 max-w-md">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{ktpModal.error}</span>
                </div>
              ) : ktpModal.activeDocTab === 'nib' && ktpModal.dokumenNib ? (
                ktpModal.dokumenNibTipe === 'pdf' ||
                ktpModal.dokumenNib.startsWith('data:application/pdf') ? (
                  <div className="w-full max-w-md bg-white rounded-2xl border border-amber-200 p-6 text-center space-y-4 shadow-xs">
                    <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
                      <FileText className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-900 break-words">
                        {ktpModal.dokumenNibNama || `NIB-${ktpModal.nomorNib || ktpModal.namaUmkm}.pdf`}
                      </p>
                      {ktpModal.nomorNib && (
                        <p className="text-xs font-mono text-amber-800 tabular-nums">
                          Nomor NIB: {ktpModal.nomorNib}
                        </p>
                      )}
                      <p className="text-xs text-slate-500">
                        Dokumen NIB berformat PDF. Buka di tab baru atau unduh untuk memeriksa keaslian OSS.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      {nibPdfBlobUrl && (
                        <a
                          href={nibPdfBlobUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>Buka PDF di Tab Baru</span>
                        </a>
                      )}
                      <a
                        href={nibPdfBlobUrl || ktpModal.dokumenNib}
                        download={
                          ktpModal.dokumenNibNama ||
                          `NIB-${ktpModal.nomorNib || ktpModal.tokoId}.pdf`
                        }
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Unduh PDF NIB</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <img
                    src={ktpModal.dokumenNib}
                    alt={`Sertifikat NIB ${ktpModal.namaUmkm}`}
                    decoding="async"
                    className="max-h-[65dvh] w-full object-contain mx-auto rounded-lg"
                  />
                )
              ) : ktpModal.fotoKtp ? (
                <img
                  src={ktpModal.fotoKtp}
                  alt={`Foto KTP ${ktpModal.namaPemilik}`}
                  decoding="async"
                  className="max-h-[65dvh] w-full object-contain mx-auto rounded-lg"
                />
              ) : (
                <p className="text-xs text-slate-500">Tidak ada dokumen yang tersedia untuk ditampilkan.</p>
              )}
            </div>

            <div className="shrink-0 px-4 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={ktpModal.isDeletingKtp || ktpModal.isDeletingNib}
                onClick={() => setKtpModal(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Tutup
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {ktpModal.fotoKtp && (
                  <button
                    type="button"
                    disabled={
                      ktpModal.loading || ktpModal.isDeletingKtp || ktpModal.isDeletingNib
                    }
                    onClick={handleDeleteKtpPrivat}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {ktpModal.isDeletingKtp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Hapus Foto KTP (Sudah Diverifikasi)</span>
                  </button>
                )}

                {ktpModal.dokumenNib && (
                  <button
                    type="button"
                    disabled={
                      ktpModal.loading || ktpModal.isDeletingKtp || ktpModal.isDeletingNib
                    }
                    onClick={handleDeleteNibPrivat}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {ktpModal.isDeletingNib ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Hapus File NIB (Sudah Diverifikasi)</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
