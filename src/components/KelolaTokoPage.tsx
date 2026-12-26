/**
 * KelolaTokoPage.tsx
 * Halaman Kelola Produk Mandiri khusus pemilik UMKM Kelurahan Mangga (`/kelola-toko/:slugToko`).
 * - Masuk tanpa email/password: cukup Nomor WhatsApp Terdaftar + PIN 6 Digit (validasi SHA-256 `pinHash`).
 * - Setelah lolos PIN, pemilik hanya dapat Tambah, Edit, dan Hapus produk tokonya sendiri
 *   (Nama Toko, Status Verifikasi, dan Label Halal tetap dikunci oleh Kelurahan Mangga).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Store,
  KeyRound,
  Phone,
  Plus,
  Edit2,
  Trash2,
  Upload,
  ExternalLink,
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  LogOut,
  X,
  Image as ImageIcon,
  ShieldCheck,
} from 'lucide-react';
import { UmkmItem, UmkmProdukItem } from '../types';
import {
  MAX_UMKM_PRODUCTS,
  compressUmkmPhotoFile,
  findApprovedUmkmBySlug,
  formatHargaProduk,
  getProductDetailFieldMeta,
  getSatuanHargaSuggestions,
  getUmkmProducts,
  getUmkmSlug,
  hashPin,
  normalizeJenisProdukLabel,
  saveOwnerStoreProducts,
  subscribeStoreExtraProducts,
} from '../lib/umkmService';
import { toProperCase } from '../utils/textFormat';

interface KelolaTokoPageProps {
  slugToko: string;
  onOpenStoreEtalase: (slug: string) => void;
  onBackToPortal: () => void;
}

interface UnifiedProductEntry {
  source: 'base' | 'extra';
  baseIndex?: number;
  extraId?: string;
  product: UmkmProdukItem;
}

export const KelolaTokoPage: React.FC<KelolaTokoPageProps> = ({
  slugToko,
  onOpenStoreEtalase,
  onBackToPortal,
}) => {
  const [store, setStore] = useState<UmkmItem | null>(null);
  const [isLoadingStore, setIsLoadingStore] = useState(true);
  const [extraProducts, setExtraProducts] = useState<UmkmProdukItem[]>([]);

  // Login PIN state
  const [inputWa, setInputWa] = useState('');
  const [inputPin, setInputPin] = useState('');
  const [authError, setAuthError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Toast / status feedback
  const [notice, setNotice] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Add / Edit Product Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<UnifiedProductEntry | null>(null);
  const [prodNama, setProdNama] = useState('');
  const [prodHarga, setProdHarga] = useState('');
  const [prodSatuan, setProdSatuan] = useState('');
  const [prodBahanBaku, setProdBahanBaku] = useState('');
  const [prodDeskripsi, setProdDeskripsi] = useState('');
  const [prodFotoUrl, setProdFotoUrl] = useState('');
  const [prodFotoSizeKb, setProdFotoSizeKb] = useState(0);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState<UnifiedProductEntry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoadingStore(true);
    setIsAuthenticated(false);
    setAuthError('');
    setInputWa('');
    setInputPin('');

    findApprovedUmkmBySlug(slugToko)
      .then((found) => {
        if (!active) return;
        setStore(found);
        setIsLoadingStore(false);
      })
      .catch(() => {
        if (!active) return;
        setStore(null);
        setIsLoadingStore(false);
      });

    return () => {
      active = false;
    };
  }, [slugToko]);

  useEffect(() => {
    if (!store?.id) {
      setExtraProducts([]);
      return;
    }
    const unsub = subscribeStoreExtraProducts(
      store.id,
      (prods) => setExtraProducts(prods),
      () => {}
    );
    return () => unsub();
  }, [store?.id]);

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ text, type });
    window.setTimeout(() => {
      setNotice((prev) => (prev && prev.text === text ? null : prev));
    }, 3500);
  };

  const baseProducts = useMemo<UmkmProdukItem[]>(() => {
    if (!store) return [];
    if (Array.isArray(store.produkList)) {
      return store.produkList
        .map((p) => ({
          nama: String(p?.nama || '').trim(),
          harga: String(p?.harga || '').trim(),
          satuanHarga: String(p?.satuanHarga || '').trim(),
          bahanBaku: String(p?.bahanBaku || '').trim(),
          deskripsiProduk: String(p?.deskripsiProduk || '').trim(),
          fotoUrl: String(p?.fotoUrl || '').trim(),
        }))
        .filter((p) => p.nama || p.fotoUrl);
    }
    return getUmkmProducts(store);
  }, [store]);

  const unifiedProducts = useMemo<UnifiedProductEntry[]>(() => {
    const baseEntries: UnifiedProductEntry[] = baseProducts.map((p, idx) => ({
      source: 'base',
      baseIndex: idx,
      product: p,
    }));
    const extraEntries: UnifiedProductEntry[] = extraProducts.map((p) => ({
      source: 'extra',
      extraId: p.id,
      product: p,
    }));
    return [...baseEntries, ...extraEntries];
  }, [baseProducts, extraProducts]);

  const satuanSuggestions = useMemo(
    () => (store ? getSatuanHargaSuggestions(store.jenisProduk) : ['per pcs', 'per porsi', 'per hari']),
    [store]
  );

  const detailMeta = useMemo(
    () => getProductDetailFieldMeta(store?.jenisProduk),
    [store]
  );

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store) return;
    setAuthError('');

    const cleanPin = inputPin.trim();
    if (!inputWa.trim() || !cleanPin) {
      setAuthError('Mohon isi Nomor WhatsApp Terdaftar dan PIN 6 Digit.');
      return;
    }
    if (!store.pinHash) {
      setAuthError(
        'PIN Kelola toko belum diaktifkan. Hubungi Kelurahan Mangga untuk mendapatkan PIN 6 digit.'
      );
      return;
    }

    setIsVerifying(true);
    try {
      const computed = await hashPin(inputWa, cleanPin);
      if (computed === store.pinHash) {
        setIsAuthenticated(true);
        setAuthError('');
      } else {
        setAuthError('Nomor WA atau PIN salah. Hubungi Kelurahan Mangga jika lupa PIN.');
      }
    } catch {
      setAuthError('Gagal memverifikasi PIN pada perangkat ini. Coba lagi.');
    } finally {
      setIsVerifying(false);
    }
  };

  const openAddProductModal = () => {
    setEditingEntry(null);
    setProdNama('');
    setProdHarga('');
    setProdSatuan('');
    setProdBahanBaku('');
    setProdDeskripsi('');
    setProdFotoUrl('');
    setProdFotoSizeKb(0);
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditProductModal = (entry: UnifiedProductEntry) => {
    setEditingEntry(entry);
    setProdNama(entry.product.nama || '');
    setProdHarga(entry.product.harga || '');
    setProdSatuan(entry.product.satuanHarga || '');
    setProdBahanBaku(entry.product.bahanBaku || '');
    setProdDeskripsi(entry.product.deskripsiProduk || '');
    setProdFotoUrl(entry.product.fotoUrl || '');
    setProdFotoSizeKb(0);
    setFormError('');
    setIsFormOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setIsCompressingPhoto(true);
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 500,
        quality: 0.6,
        targetMaxKb: 140,
      });
      setProdFotoUrl(dataUrl);
      setProdFotoSizeKb(sizeKb);
    } catch (err: any) {
      setFormError(err?.message || 'Gagal memproses foto produk.');
    } finally {
      setIsCompressingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store) return;
    setFormError('');

    if (!prodNama.trim()) {
      setFormError('Nama Produk wajib diisi.');
      return;
    }
    if (!prodFotoUrl) {
      setFormError('Foto Produk wajib diunggah.');
      return;
    }

    const formattedProduct: UmkmProdukItem = {
      nama: toProperCase(prodNama),
      harga: prodHarga.trim(),
      satuanHarga: prodSatuan.trim(),
      bahanBaku: prodBahanBaku.trim(),
      deskripsiProduk: prodDeskripsi.trim(),
      fotoUrl: prodFotoUrl,
    };

    setIsSaving(true);
    let nextBase = [...baseProducts];
    let nextExtraCount = extraProducts.length;
    let extraProductOp:
      | { type: 'add'; product: UmkmProdukItem }
      | { type: 'update'; productId: string; product: UmkmProdukItem }
      | undefined;

    if (editingEntry) {
      if (editingEntry.source === 'base' && editingEntry.baseIndex !== undefined) {
        nextBase[editingEntry.baseIndex] = formattedProduct;
      } else if (editingEntry.source === 'extra' && editingEntry.extraId) {
        extraProductOp = {
          type: 'update',
          productId: editingEntry.extraId,
          product: formattedProduct,
        };
      }
    } else {
      if (nextBase.length < MAX_UMKM_PRODUCTS) {
        nextBase.push(formattedProduct);
      } else {
        extraProductOp = {
          type: 'add',
          product: formattedProduct,
        };
        nextExtraCount += 1;
      }
    }

    const res = await saveOwnerStoreProducts({
      store,
      baseProducts: nextBase,
      extraProductOp,
      extraProductsCount: nextExtraCount,
    });
    setIsSaving(false);

    if (res.success) {
      const first = nextBase[0];
      setStore((prev) =>
        prev
          ? {
              ...prev,
              produkList: nextBase,
              namaProduk: first?.nama || '',
              harga: first?.harga || '',
              satuanHarga: first?.satuanHarga || '',
              fotoUrl: first?.fotoUrl || prev.fotoToko || '',
              jumlahProduk: nextBase.length + nextExtraCount,
            }
          : prev
      );
      setIsFormOpen(false);
      showNotice(
        editingEntry ? 'Perubahan produk berhasil disimpan!' : 'Produk baru berhasil ditambahkan!',
        'success'
      );
    } else {
      setFormError(res.error?.message || 'Gagal menyimpan produk ke server.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!store || !deleteTarget) return;
    setIsDeleting(true);

    let nextBase = [...baseProducts];
    let nextExtraCount = extraProducts.length;
    let extraProductOp: { type: 'delete'; productId: string } | undefined;

    if (deleteTarget.source === 'base' && deleteTarget.baseIndex !== undefined) {
      nextBase = nextBase.filter((_, i) => i !== deleteTarget.baseIndex);
    } else if (deleteTarget.source === 'extra' && deleteTarget.extraId) {
      extraProductOp = { type: 'delete', productId: deleteTarget.extraId };
      nextExtraCount = Math.max(0, nextExtraCount - 1);
    }

    const res = await saveOwnerStoreProducts({
      store,
      baseProducts: nextBase,
      extraProductOp,
      extraProductsCount: nextExtraCount,
    });
    setIsDeleting(false);

    if (res.success) {
      const first = nextBase[0];
      setStore((prev) =>
        prev
          ? {
              ...prev,
              produkList: nextBase,
              namaProduk: first?.nama || '',
              harga: first?.harga || '',
              satuanHarga: first?.satuanHarga || '',
              fotoUrl: first?.fotoUrl || prev.fotoToko || '',
              jumlahProduk: nextBase.length + nextExtraCount,
            }
          : prev
      );
      setDeleteTarget(null);
      showNotice('Produk berhasil dihapus dari etalase.', 'success');
    } else {
      showNotice(res.error?.message || 'Gagal menghapus produk.', 'error');
    }
  };

  const resolvedSlug = store ? getUmkmSlug(store) : slugToko;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#0F172A]">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-teal-50 text-[#0F766E] shrink-0">
              <Store className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#0F766E] uppercase tracking-wider leading-none">
                Portal UMKM Kelurahan Mangga
              </p>
              <h1 className="font-display text-sm sm:text-base font-extrabold text-slate-900 truncate mt-0.5">
                Kelola Produk Toko Mandiri
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToPortal}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Portal UMKM</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 sm:py-8">
        {isLoadingStore ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
            <Loader2 className="w-7 h-7 animate-spin text-[#0F766E] mx-auto mb-3" />
            <p className="text-sm text-slate-600 font-medium">Memuat data toko UMKM...</p>
          </div>
        ) : !store ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-3 shadow-xs max-w-lg mx-auto">
            <AlertCircle className="w-11 h-11 text-amber-500 mx-auto" />
            <h2 className="font-display text-lg font-extrabold text-slate-900">
              Toko tidak ditemukan atau sedang tidak aktif
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Pastikan tautan toko sudah benar atau usaha Anda telah diverifikasi oleh Kelurahan
              Mangga.
            </p>
            <button
              type="button"
              onClick={onBackToPortal}
              className="mt-2 min-h-[42px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Portal UMKM</span>
            </button>
          </div>
        ) : !isAuthenticated ? (
          /* ================= LAYAR MASUK PIN 6 DIGIT ================= */
          <div className="max-w-md mx-auto bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-sm space-y-5">
            <div className="text-center space-y-2 pb-4 border-b border-slate-100">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 text-[#0F766E] border border-teal-100 flex items-center justify-center mx-auto">
                <KeyRound className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-[#0F766E]">
                {normalizeJenisProdukLabel(store.jenisProduk)} · {store.lingkungan}
              </p>
              <h2 className="font-display text-xl font-extrabold text-slate-900 leading-tight">
                {store.namaUmkm}
              </h2>
              <p className="text-xs text-slate-500">
                Masukkan Nomor WhatsApp terdaftar dan PIN 6 Digit dari Kelurahan Mangga untuk
                mengelola produk toko Anda.
              </p>
            </div>

            {authError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800 font-medium">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleVerifyPin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Nomor WhatsApp Terdaftar *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    inputMode="tel"
                    value={inputWa}
                    onChange={(e) => setInputWa(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">PIN 6 Digit *</label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={inputPin}
                    onChange={(e) => setInputPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Masukkan 6 angka PIN"
                    className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 text-sm font-mono tracking-[0.25em] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isVerifying}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memverifikasi...</span>
                  </>
                ) : (
                  <span>Masuk Kelola Produk</span>
                )}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => onOpenStoreEtalase(resolvedSlug)}
                className="text-xs font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Lihat Etalase Toko</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          /* ================= PANEL KELOLA PRODUK PEMILIK ================= */
          <div className="space-y-5">
            {notice && (
              <div
                className={`rounded-xl px-4 py-3 border text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs ${
                  notice.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {notice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{notice.text}</span>
              </div>
            )}

            {/* Header Toko Pemilik */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Akses Pemilik Terverifikasi</span>
                  </span>
                  <span className="text-xs text-slate-500 font-medium">
                    {normalizeJenisProdukLabel(store.jenisProduk)} · {store.lingkungan}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                  {store.namaUmkm}
                </h2>
                <p className="text-xs text-slate-500">
                  Anda dapat menambah, mengubah, atau menghapus produk toko. Perubahan profil toko
                  atau label Halal dikelola oleh Kelurahan Mangga.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenStoreEtalase(resolvedSlug)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#0F766E] border border-teal-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>Lihat Etalase Toko Saya</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAuthenticated(false);
                    setInputPin('');
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>

            {/* Daftar Produk + Tombol Tambah */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                    Daftar Produk ({unifiedProducts.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Perubahan langsung tayang di etalase toko Anda secara real-time.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={openAddProductModal}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Produk</span>
                </button>
              </div>

              {unifiedProducts.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Store className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">Belum ada produk terdaftar</p>
                  <p className="text-xs text-slate-500">
                    Klik tombol &ldquo;Tambah Produk&rdquo; untuk menampilkan produk di etalase
                    toko Anda.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {unifiedProducts.map((entry, idx) => {
                    const priceDisplay = formatHargaProduk(
                      entry.product.harga,
                      entry.product.satuanHarga
                    );
                    return (
                      <div
                        key={`${entry.source}_${entry.extraId ?? entry.baseIndex ?? idx}`}
                        className="rounded-xl border border-slate-200 p-3.5 bg-white flex flex-col justify-between gap-3 hover:border-teal-200 transition-colors"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-20 h-20 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                            {entry.product.fotoUrl ? (
                              <img
                                src={entry.product.fotoUrl}
                                alt={entry.product.nama}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <ImageIcon className="w-6 h-6" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="text-sm font-bold text-slate-900 leading-snug break-words">
                              {entry.product.nama}
                            </h4>
                            {priceDisplay ? (
                              <p className="text-sm font-bold text-[#0F766E] tabular-nums">
                                {priceDisplay}
                              </p>
                            ) : (
                              <p className="text-xs text-slate-500">Harga sesuai konfirmasi</p>
                            )}
                            {entry.product.bahanBaku?.trim() && (
                              <p className="text-xs text-slate-600 line-clamp-1">
                                <span className="font-semibold text-slate-700">
                                  {detailMeta.bahanDisplayPrefix}
                                </span>{' '}
                                {entry.product.bahanBaku.trim()}
                              </p>
                            )}
                            {entry.product.deskripsiProduk?.trim() && (
                              <p className="text-xs text-slate-500 line-clamp-2">
                                {entry.product.deskripsiProduk.trim()}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditProductModal(entry)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-[#0F766E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(entry)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Modal Tambah / Edit Produk */}
      {isFormOpen && (
        <div
          onClick={() => !isSaving && setIsFormOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-[#FAF8F5]">
              <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                {editingEntry ? 'Edit Produk' : 'Tambah Produk Baru'}
              </h3>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsFormOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                aria-label="Tutup form produk"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800 font-medium">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Nama Produk *</label>
                <input
                  type="text"
                  value={prodNama}
                  onChange={(e) => setProdNama(e.target.value)}
                  placeholder="Contoh: Nasi Ayam Penyet Sambal Hijau"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  required
                />
                <p className="text-[11px] text-slate-500">
                  Otomatis dirapikan ke format huruf kapital awal kata (Proper Case).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Harga</label>
                  <input
                    type="text"
                    value={prodHarga}
                    onChange={(e) => setProdHarga(e.target.value)}
                    placeholder="Contoh: 25000 atau Rp 25.000"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Satuan Harga</label>
                  <input
                    type="text"
                    value={prodSatuan}
                    onChange={(e) => setProdSatuan(e.target.value)}
                    placeholder="Contoh: per porsi, per pcs, per hari"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              {satuanSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 font-medium">Pilih cepat:</span>
                  {satuanSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setProdSatuan(s)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-teal-50 hover:text-[#0F766E] text-slate-700 text-[11px] font-semibold cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  {detailMeta.bahanLabel}
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={prodBahanBaku}
                  onChange={(e) => setProdBahanBaku(e.target.value)}
                  placeholder={detailMeta.bahanPlaceholder}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Deskripsi Produk (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={250}
                  value={prodDeskripsi}
                  onChange={(e) => setProdDeskripsi(e.target.value)}
                  placeholder={detailMeta.deskripsiPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Foto Produk * (Otomatis dikompres &lt; 150 KB)
                </label>

                <div className="flex items-center gap-3">
                  <div className="w-24 h-24 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                    {prodFotoUrl ? (
                      <img
                        src={prodFotoUrl}
                        alt="Pratinjau produk"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-7 h-7 text-slate-400" />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#0F766E] border border-teal-200 text-xs font-semibold cursor-pointer">
                      {isCompressingPhoto ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Mengompres foto...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" />
                          <span>{prodFotoUrl ? 'Ganti Foto Produk' : 'Pilih Foto Produk'}</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoChange}
                        disabled={isCompressingPhoto || isSaving}
                        className="hidden"
                      />
                    </label>
                    {prodFotoSizeKb > 0 && (
                      <p className="text-[11px] text-emerald-700 font-semibold">
                        Ukuran terkompresi: {prodFotoSizeKb} KB
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsFormOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isCompressingPhoto}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingEntry ? 'Simpan Perubahan' : 'Simpan Produk'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Produk */}
      {deleteTarget && (
        <div
          onClick={() => !isDeleting && setDeleteTarget(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4"
          >
            <div className="space-y-1">
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Hapus Produk ini?
              </h3>
              <p className="text-xs sm:text-sm text-slate-600">
                Produk <strong>&ldquo;{deleteTarget.product.nama}&rdquo;</strong> akan dihapus dari
                etalase toko Anda.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Ya, Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
