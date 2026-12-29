/**
 * GaleriKegiatanPanel.tsx
 * Panel Pengelolaan "Galeri Kegiatan" khusus Akun Lurah (`super_admin`) di Dashboard Petugas.
 * Terhubung langsung ke Firestore koleksi `kegiatan_kelurahan` tanpa `localStorage`.
 * Mendukung hingga 6 foto per kegiatan dengan kompresi otomatis Canvas (lebar maks. 1000px,
 * kualitas JPEG 0.72, target < 120 KB per foto), pilih Foto Utama, tambah, edit, dan hapus.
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
  Star,
} from 'lucide-react';
import {
  KategoriKegiatanKelurahan,
  KegiatanKelurahanItem,
  UserAccount,
} from '../types';
import {
  KATEGORI_KEGIATAN_OPTIONS,
  MAX_KEGIATAN_PHOTOS,
  compressKegiatanPhotoFile,
  deleteKegiatanKelurahanServer,
  formatTanggalKegiatan,
  getDataUrlSizeKb,
  getKegiatanDescription,
  getKegiatanInstagramUrl,
  getKegiatanPhotos,
  getTodayYmd,
  normalizeInstagramPostUrl,
  saveKegiatanKelurahanServer,
  subscribeKegiatanKelurahan,
} from '../lib/galeriKegiatanService';
import { StoreLinkIcon } from './StoreLinkIcon';
import { formatJudulKegiatan } from '../lib/civicFormatters';
import {
  deletePublicCache,
  getCachedPublicDataSync,
  getPublicCache,
  setPublicCache,
} from '../lib/publicCache';

const GALERI_ADMIN_CACHE_KEY = 'admin_galeri_kegiatan_v1';

interface GaleriKegiatanPanelProps {
  currentUser: UserAccount;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const GaleriKegiatanPanel: React.FC<GaleriKegiatanPanelProps> = ({
  currentUser,
  onShowToast,
}) => {
  const isLurah = currentUser.role === 'super_admin';

  const initialCachedItems = useMemo(
    () => (isLurah ? getCachedPublicDataSync<KegiatanKelurahanItem[]>(GALERI_ADMIN_CACHE_KEY) : null),
    [isLurah]
  );
  const [items, setItems] = useState<KegiatanKelurahanItem[]>(() => initialCachedItems ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    isLurah ? !(initialCachedItems && initialCachedItems.length > 0) : false
  );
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
  const [linkInstagram, setLinkInstagram] = useState('');
  const [fotoList, setFotoList] = useState<string[]>([]);
  const [fotoSizesKb, setFotoSizesKb] = useState<number[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressProgress, setCompressProgress] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isLurah) {
      setIsLoading(false);
      return;
    }
    let isMounted = true;
    let hasLiveData = false;

    getPublicCache<KegiatanKelurahanItem[]>(GALERI_ADMIN_CACHE_KEY)
      .then((cached) => {
        if (!isMounted || hasLiveData) return;
        if (Array.isArray(cached) && cached.length > 0) {
          setItems(cached);
          setIsLoading(false);
        }
      })
      .catch(() => {});

    const unsub = subscribeKegiatanKelurahan(
      (fetched) => {
        if (!isMounted) return;
        hasLiveData = true;
        setItems(fetched);
        setIsLoading(false);
        setPublicCache(GALERI_ADMIN_CACHE_KEY, fetched, { scope: 'internal' }).catch(() => {});
      },
      (err) => {
        if (!isMounted) return;
        setIsLoading(false);
        const code = err?.code ? ` [${err.code}]` : '';
        onShowToast(
          `Gagal memuat Galeri Kegiatan dari Firestore${code}: ${err?.message || ''}`,
          'error'
        );
      }
    );
    return () => {
      isMounted = false;
      unsub();
    };
  }, [isLurah, onShowToast]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterKategori !== 'all' && item.kategori !== filterKategori) return false;
      if (q) {
        const desc = getKegiatanDescription(item);
        const hay = `${item.judul} ${item.kategori} ${desc} ${item.tanggal}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, filterKategori]);

  const totalSizeKb = useMemo(
    () => fotoSizesKb.reduce((sum, kb) => sum + (Number(kb) || 0), 0),
    [fotoSizesKb]
  );

  const handleOpenAdd = () => {
    setEditingItem(null);
    setJudul('');
    setTanggal(getTodayYmd());
    setKategori('Pelayanan Publik');
    setKeterangan('');
    setLinkInstagram('');
    setFotoList([]);
    setFotoSizesKb([]);
    setCompressProgress('');
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: KegiatanKelurahanItem) => {
    const existingPhotos = getKegiatanPhotos(item);
    setEditingItem(item);
    setJudul(item.judul);
    setTanggal(item.tanggal || getTodayYmd());
    setKategori(item.kategori || 'Umum');
    setKeterangan(getKegiatanDescription(item));
    setLinkInstagram(getKegiatanInstagramUrl(item));
    setFotoList(existingPhotos);
    setFotoSizesKb(existingPhotos.map((u) => getDataUrlSizeKb(u)));
    setCompressProgress('');
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleUploadFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = MAX_KEGIATAN_PHOTOS - fotoList.length;
    if (remaining <= 0) {
      setErrorMsg(`Maksimal ${MAX_KEGIATAN_PHOTOS} foto per kegiatan.`);
      return;
    }

    const filesToProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      onShowToast(
        `Hanya ${remaining} foto pertama yang ditambahkan karena batas maksimal ${MAX_KEGIATAN_PHOTOS} foto per kegiatan.`,
        'info'
      );
    }

    setErrorMsg('');
    setIsCompressing(true);

    const newUrls: string[] = [];
    const newSizes: number[] = [];
    const failedNames: string[] = [];

    try {
      for (let i = 0; i < filesToProcess.length; i++) {
        const file = filesToProcess[i];
        setCompressProgress(`Mengompres foto ${i + 1}/${filesToProcess.length}...`);
        try {
          const { dataUrl, sizeKb } = await compressKegiatanPhotoFile(file);
          newUrls.push(dataUrl);
          newSizes.push(sizeKb);
        } catch {
          failedNames.push(file.name);
        }
      }

      if (newUrls.length > 0) {
        setFotoList((prev) => [...prev, ...newUrls].slice(0, MAX_KEGIATAN_PHOTOS));
        setFotoSizesKb((prev) => [...prev, ...newSizes].slice(0, MAX_KEGIATAN_PHOTOS));
      }

      if (failedNames.length > 0) {
        setErrorMsg(
          `Beberapa foto gagal diproses: ${failedNames.join(', ')}. Pastikan file berformat JPG, PNG, atau WebP.`
        );
      }
    } finally {
      setIsCompressing(false);
      setCompressProgress('');
    }
  };

  const handleSetMainPhoto = (index: number) => {
    if (index <= 0 || index >= fotoList.length) return;
    setFotoList((prev) => {
      const next = [...prev];
      const [chosen] = next.splice(index, 1);
      next.unshift(chosen);
      return next;
    });
    setFotoSizesKb((prev) => {
      const next = [...prev];
      const [chosenSize] = next.splice(index, 1);
      next.unshift(chosenSize ?? 0);
      return next;
    });
  };

  const handleRemovePhoto = (index: number) => {
    setFotoList((prev) => prev.filter((_, idx) => idx !== index));
    setFotoSizesKb((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLurah) return;
    setErrorMsg('');

    if (fotoList.length === 0) {
      setErrorMsg('Minimal 1 foto kegiatan wajib diunggah.');
      return;
    }
    const formattedJudul = formatJudulKegiatan(judul);
    setJudul(formattedJudul);
    if (!formattedJudul) {
      setErrorMsg('Judul kegiatan wajib diisi.');
      return;
    }
    if (!tanggal.trim()) {
      setErrorMsg('Tanggal kegiatan wajib diisi.');
      return;
    }
    const cleanIg = normalizeInstagramPostUrl(linkInstagram);
    if (linkInstagram.trim() && !cleanIg) {
      setErrorMsg(
        'Tautan Instagram tidak valid. Gunakan format lengkap seperti https://www.instagram.com/p/...'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const cleanPhotos = fotoList.map((u) => String(u || '').trim()).filter(Boolean).slice(0, MAX_KEGIATAN_PHOTOS);
    const coverFoto = cleanPhotos[0] || '';
    const desc = keterangan.trim();

    const payload: KegiatanKelurahanItem = {
      id: editingItem
        ? editingItem.id
        : `keg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      judul: formattedJudul,
      tanggal: tanggal.trim(),
      kategori,
      keterangan: desc,
      deskripsi: desc,
      fotoList: cleanPhotos,
      foto: coverFoto,
      fotoUrl: coverFoto,
      linkInstagram: cleanIg,
      tautanInstagram: cleanIg,
      createdBy: editingItem?.createdBy || currentUser.nama || 'Lurah Kelurahan Mangga',
      createdAt: editingItem?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setIsSubmitting(true);
    const res = await saveKegiatanKelurahanServer(payload, !editingItem);
    setIsSubmitting(false);

    if (res.success) {
      deletePublicCache(GALERI_ADMIN_CACHE_KEY).catch(() => {});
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
      const remaining = items.filter((it) => it.id !== deleteTarget.id);
      setPublicCache(GALERI_ADMIN_CACHE_KEY, remaining, { scope: 'internal' }).catch(() => {});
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
      {/* Compact White Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-3">
        {/* Baris 1: Judul + Filter Kategori */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight truncate">
              Galeri Kegiatan
            </h2>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
              Unggah hingga {MAX_KEGIATAN_PHOTOS} foto dokumentasi resmi per kegiatan. 6 kegiatan terbaru otomatis tayang di halaman Beranda publik.
            </p>
          </div>

          <select
            value={filterKategori}
            onChange={(e) => setFilterKategori(e.target.value)}
            aria-label="Filter Kategori Kegiatan"
            className="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669] shrink-0"
          >
            <option value="all">Semua Kategori</option>
            {KATEGORI_KEGIATAN_OPTIONS.map((kat) => (
              <option key={kat} value={kat}>
                {kat}
              </option>
            ))}
          </select>
        </div>

        {/* Baris 2: Action Bar (Primary CTA + Pencarian Ringkas) */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleOpenAdd}
            className="h-9 px-3.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Tambah Kegiatan</span>
          </button>

          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul kegiatan..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669]"
            />
          </div>
        </div>
      </div>

      {/* KPI Strip 2x2 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-[11px] font-medium text-slate-500 truncate">Total Kegiatan</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
            {isLoading && items.length === 0 ? (
              <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              items.length
            )}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">Dokumentasi tersimpan</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-[11px] font-medium text-slate-500 truncate">Tayang di Beranda</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#059669] tabular-nums">
            {isLoading && items.length === 0 ? (
              <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              Math.min(items.length, 6)
            )}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">Otomatis tampil di Galeri Beranda</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-[11px] font-medium text-slate-500 truncate">Total Foto</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
            {isLoading && items.length === 0 ? (
              <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              items.reduce((sum, it) => sum + getKegiatanPhotos(it).length, 0)
            )}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">Seluruh lampiran foto</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs">
          <p className="text-[11px] font-medium text-slate-500 truncate">Kategori Aktif</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
            {isLoading && items.length === 0 ? (
              <span className="inline-block w-8 h-6 rounded bg-slate-200/80 animate-pulse align-middle" aria-label="Memuat" />
            ) : (
              new Set(items.map((it) => it.kategori)).size
            )}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">Jenis kegiatan terpublikasi</p>
        </div>
      </div>

      {/* Daftar Kegiatan */}
      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-slate-500 text-xs sm:text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-[#059669] mx-auto mb-2" />
          Memuat dokumentasi kegiatan dari Firestore...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-3">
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
            const photos = getKegiatanPhotos(item);
            const coverPhoto = photos[0] || '';
            const desc = getKegiatanDescription(item);
            const igUrl = getKegiatanInstagramUrl(item);
            const isShownOnHome =
              filterKategori === 'all' && !searchQuery.trim() && idx < 6;

            return (
              <article
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden flex flex-col justify-between shadow-xs"
              >
                <div>
                  <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                    {coverPhoto ? (
                      <img
                        src={coverPhoto}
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
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#059669] text-white text-[11px] font-bold shadow-xs">
                        Tayang di Beranda
                      </span>
                    )}
                    {photos.length > 1 && (
                      <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur-xs text-white text-[11px] font-semibold shadow-xs tabular-nums">
                        📷 {photos.length} Foto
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
                      {formatJudulKegiatan(item.judul)}
                    </h3>

                    {desc && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {desc}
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
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-teal-50 text-[#0F766E] border border-slate-200 hover:border-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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
          onClick={() => !isSubmitting && setIsModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-5 my-6 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingItem ? 'Edit Kegiatan Kelurahan' : 'Tambah Kegiatan Kelurahan'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup formulir"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs sm:text-sm">
              {/* Judul Kegiatan */}
              <div className="space-y-1">
                <label className="block font-semibold text-slate-800">
                  Judul Kegiatan <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  onBlur={() => setJudul((prev) => formatJudulKegiatan(prev))}
                  placeholder="Contoh: Gotong Royong Pembersihan Drainase Lingkungan VI"
                  required
                  maxLength={250}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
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
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    {KATEGORI_KEGIATAN_OPTIONS.map((kat) => (
                      <option key={kat} value={kat}>
                        {kat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Keterangan Kegiatan */}
              <div className="space-y-1">
                <label className="block font-semibold text-slate-800">
                  Keterangan Kegiatan{' '}
                  <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <textarea
                  rows={4}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Tuliskan uraian singkat kegiatan, lokasi, serta peserta yang hadir..."
                  maxLength={2000}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
                <p className="text-[11px] text-slate-400 text-right tabular-nums">
                  {keterangan.length} / 2000 karakter
                </p>
              </div>

              {/* Tautan Postingan Instagram (Opsional) */}
              <div className="space-y-1">
                <label className="block font-semibold text-slate-800">
                  Tautan Postingan Instagram{' '}
                  <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <input
                  type="url"
                  value={linkInstagram}
                  onChange={(e) => setLinkInstagram(e.target.value)}
                  placeholder="https://www.instagram.com/p/..."
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              {/* Foto Kegiatan (Maksimal 6 Foto) */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block font-semibold text-slate-800">
                    Foto Kegiatan (Maksimal {MAX_KEGIATAN_PHOTOS} Foto){' '}
                    <span className="text-rose-600">*</span>
                  </label>
                  {fotoList.length > 0 && (
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {fotoList.length}/{MAX_KEGIATAN_PHOTOS} foto
                      {totalSizeKb > 0 ? ` · ±${totalSizeKb} KB` : ''}
                    </span>
                  )}
                </div>

                {/* Tombol Tambah Foto (Multi-select + Bertahap) */}
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    id="upload-foto-kegiatan"
                    onChange={handleUploadFoto}
                    disabled={isCompressing || fotoList.length >= MAX_KEGIATAN_PHOTOS}
                    className="sr-only"
                  />
                  <label
                    htmlFor="upload-foto-kegiatan"
                    className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-dashed text-xs sm:text-sm font-semibold transition-colors ${
                      isCompressing || fotoList.length >= MAX_KEGIATAN_PHOTOS
                        ? 'border-slate-300 bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'border-[#0F766E] bg-teal-50/50 hover:bg-teal-50 text-[#0F766E] cursor-pointer'
                    }`}
                  >
                    {isCompressing ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Upload className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {isCompressing
                        ? compressProgress || 'Mengompres foto...'
                        : `+ Tambah Foto (${fotoList.length} / ${MAX_KEGIATAN_PHOTOS})`}
                    </span>
                  </label>
                  <span className="text-[11px] text-slate-500 leading-snug">
                    Bisa pilih banyak foto sekaligus atau tambah bertahap. Otomatis dikompres (&le; 1000px, JPEG 0.72, &lt; 120 KB/foto).
                  </span>
                </div>

                {/* Pratinjau Grid 3 Kolom */}
                {fotoList.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                    {fotoList.map((src, idx) => {
                      const isMain = idx === 0;
                      const sizeKb = fotoSizesKb[idx] || 0;
                      return (
                        <div
                          key={`${idx}-${src.slice(-16)}`}
                          className={`relative rounded-xl overflow-hidden border bg-slate-100 flex flex-col ${
                            isMain
                              ? 'border-[#0F766E] ring-2 ring-[#0F766E]/25'
                              : 'border-slate-200'
                          }`}
                        >
                          <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                            <img
                              src={src}
                              alt={`Foto kegiatan ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />

                            {/* Badge Foto Utama pada urutan ke-1 */}
                            {isMain && (
                              <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#0F766E] text-white text-[10px] font-bold inline-flex items-center gap-1 shadow-xs">
                                <Star className="w-2.5 h-2.5 fill-current" />
                                <span>Foto Utama</span>
                              </span>
                            )}

                            {/* Tombol Hapus (x) */}
                            <button
                              type="button"
                              onClick={() => handleRemovePhoto(idx)}
                              aria-label={`Hapus foto ke-${idx + 1}`}
                              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>

                            {sizeKb > 0 && (
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-medium tabular-nums">
                                {sizeKb} KB
                              </span>
                            )}
                          </div>

                          {/* Tombol Jadikan Utama untuk foto ke-2 s.d. ke-6 */}
                          {!isMain && (
                            <button
                              type="button"
                              onClick={() => handleSetMainPhoto(idx)}
                              className="w-full py-1.5 px-1.5 bg-white hover:bg-teal-50 text-[#0F766E] border-t border-slate-200 text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer text-center truncate"
                            >
                              Jadikan Utama
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-slate-400 space-y-1">
                    <Camera className="w-8 h-8 mx-auto opacity-60" />
                    <p className="text-xs">
                      Belum ada foto dipilih. Ketuk tombol &ldquo;+ Tambah Foto&rdquo; di atas.
                    </p>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressing}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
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
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
