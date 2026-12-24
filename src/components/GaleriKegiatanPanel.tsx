/**
 * GaleriKegiatanPanel.tsx
 * Panel Pengelolaan "Galeri Kegiatan" khusus Akun Lurah (`super_admin`) di Dashboard Petugas.
 * Terhubung langsung ke Firestore koleksi `kegiatan_kelurahan` tanpa `localStorage`.
 * Mendukung upload foto dengan kompresi otomatis Canvas (lebar maks. 800px, kualitas 0.7, < 200 KB),
 * tambah, edit, dan hapus kegiatan dengan dialog konfirmasi.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Plus,
  Edit2,
  Trash2,
  Upload,
  Loader2,
  X,
  Calendar,
  ExternalLink,
  AlertCircle,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  KategoriKegiatanKelurahan,
  KegiatanKelurahanItem,
  UserAccount,
} from '../types';
import {
  KATEGORI_KEGIATAN_OPTIONS,
  compressKegiatanPhotoFile,
  deleteKegiatanKelurahanServer,
  formatTanggalKegiatan,
  getTodayYmd,
  normalizeInstagramPostUrl,
  saveKegiatanKelurahanServer,
  subscribeKegiatanKelurahan,
} from '../lib/galeriKegiatanService';
import { StoreLinkIcon } from './StoreLinkIcon';

interface GaleriKegiatanPanelProps {
  currentUser: UserAccount;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const GaleriKegiatanPanel: React.FC<GaleriKegiatanPanelProps> = ({
  currentUser,
  onShowToast,
}) => {
  const isLurah = currentUser.role === 'super_admin';

  const [items, setItems] = useState<KegiatanKelurahanItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKategori, setFilterKategori] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<KegiatanKelurahanItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KegiatanKelurahanItem | null>(null);

  // Form states
  const [judul, setJudul] = useState('');
  const [tanggal, setTanggal] = useState(getTodayYmd());
  const [kategori, setKategori] = useState<KategoriKegiatanKelurahan>('Pelayanan Publik');
  const [keterangan, setKeterangan] = useState('');
  const [tautanInstagram, setTautanInstagram] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [fotoSizeKb, setFotoSizeKb] = useState(0);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isLurah) {
      setIsLoading(false);
      return;
    }
    const unsub = subscribeKegiatanKelurahan(
      (fetched) => {
        setItems(fetched);
        setIsLoading(false);
      },
      (err) => {
        setIsLoading(false);
        const code = err?.code ? ` [${err.code}]` : '';
        onShowToast(
          `Gagal memuat Galeri Kegiatan dari Firestore${code}: ${err?.message || ''}`,
          'error'
        );
      }
    );
    return () => unsub();
  }, [isLurah, onShowToast]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterKategori !== 'all' && item.kategori !== filterKategori) return false;
      if (q) {
        const hay = `${item.judul} ${item.kategori} ${item.keterangan || ''} ${item.tanggal}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, filterKategori]);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setJudul('');
    setTanggal(getTodayYmd());
    setKategori('Pelayanan Publik');
    setKeterangan('');
    setTautanInstagram('');
    setFotoUrl('');
    setFotoSizeKb(0);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: KegiatanKelurahanItem) => {
    setEditingItem(item);
    setJudul(item.judul);
    setTanggal(item.tanggal || getTodayYmd());
    setKategori(item.kategori || 'Umum');
    setKeterangan(item.keterangan || '');
    setTautanInstagram(item.tautanInstagram || '');
    setFotoUrl(item.fotoUrl || '');
    setFotoSizeKb(0);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleUploadFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsCompressing(true);
    try {
      const { dataUrl, sizeKb } = await compressKegiatanPhotoFile(file);
      setFotoUrl(dataUrl);
      setFotoSizeKb(sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengompres foto kegiatan.');
    } finally {
      setIsCompressing(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLurah) return;
    setErrorMsg('');

    if (!fotoUrl) {
      setErrorMsg('Foto kegiatan wajib diunggah.');
      return;
    }
    if (!judul.trim()) {
      setErrorMsg('Judul kegiatan wajib diisi.');
      return;
    }
    if (!tanggal.trim()) {
      setErrorMsg('Tanggal kegiatan wajib diisi.');
      return;
    }
    if (tautanInstagram.trim() && !normalizeInstagramPostUrl(tautanInstagram)) {
      setErrorMsg(
        'Tautan Instagram tidak valid. Gunakan format lengkap seperti https://www.instagram.com/p/...'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const payload: KegiatanKelurahanItem = {
      id: editingItem
        ? editingItem.id
        : `keg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      judul: judul.trim(),
      tanggal: tanggal.trim(),
      kategori,
      keterangan: keterangan.trim(),
      fotoUrl,
      tautanInstagram: normalizeInstagramPostUrl(tautanInstagram),
      createdBy: editingItem?.createdBy || currentUser.nama || 'Lurah Kelurahan Mangga',
      createdAt: editingItem?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setIsSubmitting(true);
    const res = await saveKegiatanKelurahanServer(payload, !editingItem);
    setIsSubmitting(false);

    if (res.success) {
      onShowToast(
        editingItem
          ? 'Kegiatan berhasil diperbarui di Firestore (kegiatan_kelurahan).'
          : 'Kegiatan baru berhasil dipublikasikan ke Beranda (kegiatan_kelurahan).',
        'success'
      );
      setIsModalOpen(false);
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menyimpan kegiatan.';
      const fullErr = `Gagal menyimpan ke Firestore [${code}]: ${msg}`;
      setErrorMsg(fullErr);
      onShowToast(fullErr, 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !isLurah) return;
    setIsDeleting(true);
    const res = await deleteKegiatanKelurahanServer(deleteTarget.id);
    setIsDeleting(false);

    if (res.success) {
      onShowToast(`Kegiatan "${deleteTarget.judul}" berhasil dihapus.`, 'success');
      setDeleteTarget(null);
    } else {
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal menghapus kegiatan.';
      onShowToast(`Gagal menghapus kegiatan [${code}]: ${msg}`, 'error');
    }
  };

  if (!isLurah) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-2">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h3 className="font-display text-lg font-bold text-slate-900">Akses Khusus Lurah</h3>
        <p className="text-sm text-slate-600">
          Pengelolaan Galeri Kegiatan Kelurahan Mangga hanya dapat diakses oleh akun Lurah (Super Admin).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Header Panel */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-teal-50 text-[#0F766E]">
              <Camera className="w-5 h-5" />
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A]">
              Galeri Kegiatan Kelurahan Mangga
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#64748B]">
            Unggah dokumentasi resmi Kelurahan Mangga. 6 kegiatan terbaru otomatis tampil di halaman Beranda publik.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Tambah Kegiatan</span>
        </button>
      </div>

      {/* Filter & Pencarian */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs sm:text-sm text-slate-600">
          Total Dokumentasi:{' '}
          <strong className="text-slate-900 tabular-nums">{items.length}</strong> kegiatan
          {items.length > 0 && (
            <span className="text-slate-400"> · 6 terbaru tayang di Beranda</span>
          )}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul kegiatan..."
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <select
            value={filterKategori}
            onChange={(e) => setFilterKategori(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
          >
            <option value="all">Semua Kategori</option>
            {KATEGORI_KEGIATAN_OPTIONS.map((kat) => (
              <option key={kat} value={kat}>
                {kat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Daftar Kegiatan */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-12 text-center text-slate-500 text-xs sm:text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-[#0F766E] mx-auto mb-2" />
          Memuat dokumentasi kegiatan dari Firestore...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-12 text-center space-y-3">
          <Camera className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">
            {items.length === 0
              ? 'Belum Ada Dokumentasi Kegiatan'
              : 'Tidak Ada Kegiatan Sesuai Pencarian'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Klik tombol &ldquo;+ Tambah Kegiatan&rdquo; untuk mengunggah foto kegiatan resmi Kelurahan Mangga.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item, idx) => {
            const igUrl = normalizeInstagramPostUrl(item.tautanInstagram);
            const isShownOnHome =
              filterKategori === 'all' && !searchQuery.trim() && idx < 6;

            return (
              <article
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden flex flex-col justify-between shadow-xs"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                    {item.fotoUrl ? (
                      <img
                        src={item.fotoUrl}
                        alt={item.judul}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-300">
                        <Camera className="w-8 h-8" />
                      </div>
                    )}
                    {isShownOnHome && (
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#0F766E] text-white text-[11px] font-bold shadow-xs">
                        Tayang di Beranda
                      </span>
                    )}
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-500 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{formatTanggalKegiatan(item.tanggal)}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[#0F766E] border border-teal-200/70 text-[11px] font-semibold">
                        {item.kategori}
                      </span>
                    </div>

                    <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 leading-snug line-clamp-2">
                      {item.judul}
                    </h3>

                    {item.keterangan && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {item.keterangan}
                      </p>
                    )}

                    {igUrl && (
                      <a
                        href={igUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E1306C] hover:underline pt-0.5"
                      >
                        <StoreLinkIcon iconType="instagram" className="w-3.5 h-3.5 shrink-0" />
                        <span>Tautan Postingan IG</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(item)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-teal-50 text-[#0F766E] border border-slate-200 hover:border-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Kegiatan */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingItem ? 'Edit Kegiatan Kelurahan' : 'Tambah Kegiatan Kelurahan'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup formulir"
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs sm:text-sm">
              {/* Upload Foto Kegiatan */}
              <div className="space-y-2">
                <label className="block font-semibold text-slate-800">
                  Foto Kegiatan <span className="text-rose-600">*</span>
                </label>
                <div className="aspect-[4/3] w-full max-w-sm rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center">
                  {fotoUrl ? (
                    <img
                      src={fotoUrl}
                      alt="Pratinjau foto kegiatan"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-slate-400 space-y-1">
                      <Camera className="w-8 h-8 mx-auto opacity-60" />
                      <p className="text-xs">Belum ada foto dipilih</p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    id="upload-foto-kegiatan"
                    onChange={handleUploadFoto}
                    className="sr-only"
                  />
                  <label
                    htmlFor="upload-foto-kegiatan"
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-dashed border-[#0F766E] bg-teal-50/50 hover:bg-teal-50 text-xs sm:text-sm font-semibold text-[#0F766E] cursor-pointer transition-colors"
                  >
                    {isCompressing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>
                      {isCompressing
                        ? 'Mengompres foto...'
                        : fotoUrl
                        ? 'Ganti Foto Kegiatan'
                        : 'Unggah Foto (JPG / PNG)'}
                    </span>
                  </label>
                  <span className="text-xs text-slate-500">
                    {fotoUrl && fotoSizeKb > 0
                      ? `Terkompres otomatis · ${fotoSizeKb} KB`
                      : 'Kompresi otomatis maks. lebar 800px (< 200 KB).'}
                  </span>
                </div>
              </div>

              {/* Judul Kegiatan */}
              <div className="space-y-1">
                <label className="block font-semibold text-slate-800">
                  Judul Kegiatan <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder="Contoh: Gotong Royong Pembersihan Drainase Lingkungan VI"
                  required
                  maxLength={250}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              {/* Tanggal & Kategori */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block font-semibold text-slate-800">
                    Tanggal Kegiatan <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    required
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-semibold text-slate-800">
                    Kategori <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={kategori}
                    onChange={(e) =>
                      setKategori(e.target.value as KategoriKegiatanKelurahan)
                    }
                    required
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    {KATEGORI_KEGIATAN_OPTIONS.map((kat) => (
                      <option key={kat} value={kat}>
                        {kat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Keterangan Singkat (Opsional) */}
              <div className="space-y-1">
                <label className="block font-semibold text-slate-800">
                  Keterangan Singkat{' '}
                  <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <textarea
                  rows={2}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Ringkasan singkat kegiatan yang tampil di bawah judul..."
                  maxLength={300}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              {/* Tautan Postingan Instagram (Opsional) */}
              <div className="space-y-1">
                <label className="block font-semibold text-slate-800">
                  Tautan Postingan Instagram{' '}
                  <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <input
                  type="url"
                  value={tautanInstagram}
                  onChange={(e) => setTautanInstagram(e.target.value)}
                  placeholder="https://www.instagram.com/p/..."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressing}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>{editingItem ? 'Simpan Perubahan' : 'Publikasikan Kegiatan'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Hapus */}
      {deleteTarget && (
        <div
          onClick={() => !isDeleting && setDeleteTarget(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Hapus Dokumentasi Kegiatan?
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Kegiatan <strong className="text-slate-900">&ldquo;{deleteTarget.judul}&rdquo;</strong>{' '}
                akan dihapus permanen dari Firestore dan tidak lagi tampil di Beranda.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isDeleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Ya, Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
