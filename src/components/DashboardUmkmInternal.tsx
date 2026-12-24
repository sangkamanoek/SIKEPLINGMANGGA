import React, { useState, useEffect, useMemo } from 'react';
import {
  Store,
  Plus,
  Search,
  Filter,
  MapPin,
  Phone,
  Edit3,
  Trash2,
  ExternalLink,
  MessageCircle,
  ShoppingBag,
  Sparkles,
  X,
  Upload,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon,
} from 'lucide-react';
import { UmkmItem, JenisProdukUmkm, UserAccount } from '../types';
import {
  subscribeUmkmItems,
  saveUmkmItemServer,
  deleteUmkmItemServer,
  JENIS_PRODUK_OPTIONS,
  detectMarketplace,
  formatWhatsAppLink,
} from '../lib/umkmService';
import { LINGKUNGAN_ROMAWI_LIST } from '../lib/musrenbangService';
import { processCitizenAttachment, AttachmentUploadResult, toRomanLingkungan } from '../lib/civicFormatters';
import { ensureCompactDataUrl } from '../lib/imageCompressor';

interface DashboardUmkmInternalProps {
  currentUser: UserAccount;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const DashboardUmkmInternal: React.FC<DashboardUmkmInternalProps> = ({
  currentUser,
  onShowToast,
}) => {
  const [items, setItems] = useState<UmkmItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJenis, setSelectedJenis] = useState<string>('all');
  const [selectedLingkungan, setSelectedLingkungan] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<UmkmItem | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Form states
  const [namaUmkm, setNamaUmkm] = useState('');
  const [namaPemilik, setNamaPemilik] = useState('');
  const [jenisProduk, setJenisProduk] = useState<JenisProdukUmkm>('Kuliner');
  const [namaProduk, setNamaProduk] = useState('');
  const [alamatLengkap, setAlamatLengkap] = useState('');
  const [lingkungan, setLingkungan] = useState<string>('Lingkungan I');
  const [nomorWhatsApp, setNomorWhatsApp] = useState('');
  const [tautanTokoOnline, setTautanTokoOnline] = useState('');
  const [fotoFlyerUrl, setFotoFlyerUrl] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const isKeplingOrPkkLingkungan =
    currentUser.role === 'kepling' || currentUser.role?.startsWith('pkk_lingkungan_');
  const userLingkunganRomawi = currentUser.nomorLingkungan
    ? toRomanLingkungan(currentUser.nomorLingkungan)
    : 'Lingkungan I';

  useEffect(() => {
    const unsub = subscribeUmkmItems(
      (fetched) => {
        setItems(fetched);
      },
      (err) => {
        const code = err?.code || 'firestore-error';
        const msg = err?.message || String(err || 'Gagal memuat data UMKM');
        onShowToast(`Gagal memuat Firestore (umkm_mangga) [${code}]: ${msg}`, 'error');
      }
    );
    return () => unsub();
  }, [onShowToast]);

  const openAddModal = () => {
    setEditingItem(null);
    setNamaUmkm('');
    setNamaPemilik(currentUser.nama || '');
    setJenisProduk('Kuliner');
    setNamaProduk('');
    setAlamatLengkap('');
    setLingkungan(isKeplingOrPkkLingkungan ? userLingkunganRomawi : 'Lingkungan I');
    setNomorWhatsApp(currentUser.telepon || '');
    setTautanTokoOnline('');
    setFotoFlyerUrl('');
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (item: UmkmItem) => {
    setEditingItem(item);
    setNamaUmkm(item.namaUmkm);
    setNamaPemilik(item.namaPemilik);
    setJenisProduk(item.jenisProduk);
    setNamaProduk(item.namaProduk);
    setAlamatLengkap(item.alamatLengkap);
    setLingkungan(item.lingkungan || 'Lingkungan I');
    setNomorWhatsApp(item.nomorWhatsApp);
    setTautanTokoOnline(item.tautanTokoOnline || '');
    setFotoFlyerUrl(item.fotoFlyerUrl || '');
    setFormError('');
    setIsModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setIsUploadingPhoto(true);
    try {
      const processed: AttachmentUploadResult = await processCitizenAttachment(file);
      let finalUrl = processed.dataUrl;
      const estimateBytes = (url: string) => {
        const idx = url.indexOf(',');
        const b64 = idx >= 0 ? url.slice(idx + 1) : url;
        return Math.ceil((b64.length * 3) / 4);
      };
      if (estimateBytes(finalUrl) > 290 * 1024) {
        finalUrl = await ensureCompactDataUrl(finalUrl, 720, 0.55);
      }
      if (estimateBytes(finalUrl) > 290 * 1024) {
        finalUrl = await ensureCompactDataUrl(finalUrl, 560, 0.45);
      }
      if (estimateBytes(finalUrl) > 300 * 1024) {
        setFormError('Ukuran foto masih melebihi 300 KB setelah dikompres. Gunakan foto lebih kecil.');
        e.target.value = '';
        return;
      }
      setFotoFlyerUrl(finalUrl);
      onShowToast('Foto poster UMKM berhasil dikompres dan dimuat!', 'success');
    } catch (err: any) {
      setFormError(err?.message || 'Gagal memproses gambar. Maksimal 2 MB (JPG/PNG).');
      e.target.value = '';
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const cleanWhatsAppNumber = (phone: string): string => {
    let clean = phone.replace(/[^0-9+]/g, '');
    if (clean.startsWith('+62')) {
      clean = clean.substring(1);
    } else if (clean.startsWith('0')) {
      clean = '62' + clean.substring(1);
    } else if (!clean.startsWith('62')) {
      clean = '62' + clean;
    }
    return clean;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!namaUmkm.trim() || !namaPemilik.trim() || !namaProduk.trim() || !alamatLengkap.trim() || !nomorWhatsApp.trim()) {
      setFormError('Harap lengkapi semua kolom wajib (Nama UMKM, Pemilik, Produk, Alamat, dan WhatsApp).');
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanedPhone = cleanWhatsAppNumber(nomorWhatsApp.trim());
      const itemId = editingItem ? editingItem.id : `umkm_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const createdAt = editingItem ? editingItem.createdAt : new Date().toISOString();

      const payload: UmkmItem = {
        id: itemId,
        namaUmkm: namaUmkm.trim(),
        namaPemilik: namaPemilik.trim(),
        jenisProduk,
        namaProduk: namaProduk.trim(),
        harga: editingItem?.harga || '',
        alamatLengkap: alamatLengkap.trim(),
        lingkungan,
        nomorWhatsApp: cleanedPhone,
        tautanTokoOnline: tautanTokoOnline.trim() || '',
        fotoFlyerUrl: fotoFlyerUrl.trim() || '',
        createdAt,
        updatedAt: new Date().toISOString(),
        isVisible: editingItem ? editingItem.isVisible !== false : true,
      };

      const res = await saveUmkmItemServer(payload, !editingItem);
      if (res.success) {
        onShowToast('Berhasil tersimpan ke Firestore (umkm_mangga)', 'success');
        setIsModalOpen(false);
      } else {
        const errCode = res.error?.code || 'firestore-error';
        const errMsg = res.error?.message || String(res.error || 'Gagal menyimpan');
        const fullErr = `Gagal menyimpan ke Firestore [${errCode}]: ${errMsg}`;
        setFormError(fullErr);
        onShowToast(fullErr, 'error');
      }
    } catch (err: any) {
      const errCode = err?.code || 'firestore-error';
      const errMsg = err?.message || String(err || 'Terjadi kesalahan sistem');
      const fullErr = `Gagal menyimpan ke Firestore [${errCode}]: ${errMsg}`;
      setFormError(fullErr);
      onShowToast(fullErr, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await deleteUmkmItemServer(id);
    if (res.success) {
      onShowToast('Data UMKM berhasil dihapus dari Firestore (umkm_mangga).', 'success');
      setDeleteConfirmId(null);
    } else {
      const errCode = res.error?.code || 'firestore-error';
      const errMsg = res.error?.message || 'Gagal menghapus data UMKM.';
      onShowToast(`Gagal menghapus dari Firestore [${errCode}]: ${errMsg}`, 'error');
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedJenis !== 'all' && item.jenisProduk !== selectedJenis) return false;
      if (selectedLingkungan !== 'all' && item.lingkungan !== selectedLingkungan) return false;
      if (q) {
        const haystack = [
          item.namaUmkm,
          item.namaPemilik,
          item.namaProduk,
          item.jenisProduk,
          item.lingkungan,
          item.alamatLengkap,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, selectedJenis, selectedLingkungan]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top Header & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
            Manajemen Portal UMKM
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
            Kelola katalog produk dan jasa warga dari 24 Lingkungan Kelurahan Mangga.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-xs cursor-pointer shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah UMKM</span>
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama UMKM, produk, pemilik, atau lingkungan..."
              className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedJenis}
              onChange={(e) => setSelectedJenis(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">-- Semua Kategori --</option>
              {JENIS_PRODUK_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedLingkungan}
              onChange={(e) => setSelectedLingkungan(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">-- Semua Lingkungan (I – XXIV) --</option>
              {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                <option key={lk} value={lk}>
                  {lk}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Data Table / Cards */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#E2E8F0] p-12 text-center space-y-3 shadow-sm">
          <Store className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-lg font-bold text-slate-800">Belum Ada Data UMKM</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Belum ada data UMKM terdaftar di sistem atau sesuai dengan pencarian Anda.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah UMKM Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-3xl border border-[#E2E8F0] shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
                  {item.fotoFlyerUrl ? (
                    <img
                      src={item.fotoFlyerUrl}
                      alt={item.namaUmkm}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-teal-50 text-[#0F766E]">
                      <Store className="w-8 h-8 mb-1" />
                      <span className="text-xs font-bold">{item.namaUmkm}</span>
                    </div>
                  )}
                  <div className="absolute top-3 left-3">
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-[#0F766E] text-white shadow-sm">
                      {item.jenisProduk}
                    </span>
                  </div>
                  <div className="absolute top-3 right-3">
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-white text-slate-900 border border-slate-200 shadow-xs">
                      {item.lingkungan}
                    </span>
                  </div>
                </div>

                <div className="p-5 space-y-3">
                  <div>
                    <h3 className="font-display text-base font-black text-[#0F172A] leading-snug">
                      {item.namaProduk}
                    </h3>
                    <p className="text-xs font-bold text-[#0F766E] mt-0.5">{item.namaUmkm}</p>
                  </div>

                  <div className="text-xs text-[#64748B] space-y-1">
                    <p>Pemilik: <strong className="text-slate-800">{item.namaPemilik}</strong></p>
                    <p>WhatsApp: <strong className="text-slate-800">+{item.nomorWhatsApp}</strong></p>
                    <p className="truncate">Alamat: {item.alamatLengkap}</p>
                  </div>
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="p-4 bg-slate-50 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
                <a
                  href={`https://wa.me/${item.nomorWhatsApp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5 fill-current" />
                  <span>WhatsApp</span>
                </a>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    title="Edit UMKM"
                  >
                    <Edit3 className="w-4 h-4 text-[#0F766E]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(item.id)}
                    className="p-2 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 cursor-pointer"
                    title="Hapus UMKM"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl overflow-y-auto max-h-[90vh] space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingItem ? 'Edit Data UMKM' : 'Tambah UMKM Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-rose-600 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Poster / Foto Produk UMKM
                </label>
                <div className="flex items-center gap-3">
                  {fotoFlyerUrl ? (
                    <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 shrink-0">
                      <img src={fotoFlyerUrl} alt="Preview" className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                  )}
                  <div className="flex-1">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                      id="umkm-photo-input"
                    />
                    <label
                      htmlFor="umkm-photo-input"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer border border-slate-300"
                    >
                      {isUploadingPhoto ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4 text-[#0F766E]" />}
                      <span>{fotoFlyerUrl ? 'Ganti Foto' : 'Unggah Foto'}</span>
                    </label>
                    <p className="text-[11px] text-slate-500 mt-1">Maks. 2 MB (JPG/PNG)</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Nama UMKM / Usaha <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={namaUmkm}
                    onChange={(e) => setNamaUmkm(e.target.value)}
                    placeholder="Contoh: Kripik Singkong Berkah"
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Nama Pemilik <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={namaPemilik}
                    onChange={(e) => setNamaPemilik(e.target.value)}
                    placeholder="Nama lengkap pemilik"
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Kategori Usaha <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={jenisProduk}
                    onChange={(e) => setJenisProduk(e.target.value as JenisProdukUmkm)}
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    {JENIS_PRODUK_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Nama Produk Utama <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={namaProduk}
                    onChange={(e) => setNamaProduk(e.target.value)}
                    placeholder="Contoh: Kripik Singkong Balado"
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Wilayah Lingkungan <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={lingkungan}
                    onChange={(e) => setLingkungan(e.target.value)}
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                      <option key={lk} value={lk}>
                        {lk}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Nomor WhatsApp Aktif <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="tel"
                    value={nomorWhatsApp}
                    onChange={(e) => setNomorWhatsApp(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Alamat Lengkap <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={2}
                  value={alamatLengkap}
                  onChange={(e) => setAlamatLengkap(e.target.value)}
                  placeholder="Jl. Tembakau Raya No...."
                  required
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Tautan Toko Online / Media Sosial (Opsional)
                </label>
                <input
                  type="url"
                  value={tautanTokoOnline}
                  onChange={(e) => setTautanTokoOnline(e.target.value)}
                  placeholder="https://shopee.co.id/... atau Instagram"
                  className="w-full min-h-[40px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isUploadingPhoto}
                  className="px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan UMKM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-bold text-slate-900">Hapus Data UMKM?</h3>
              <p className="text-xs text-slate-500">
                Data UMKM ini akan dihapus permanen dari sistem dan katalog publik.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deleteConfirmId)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
