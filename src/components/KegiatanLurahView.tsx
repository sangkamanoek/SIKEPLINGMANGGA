import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Camera,
  Plus,
  Search,
  Edit,
  Trash2,
  RefreshCw,
  X,
  CheckCircle2,
  AlertTriangle,
  ImageIcon,
  Briefcase,
  UserCheck,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { UserAccount, KegiatanLurahItem } from '../types';
import {
  getLocalKegiatanLurahList,
  fetchKegiatanLurahFromFirestore,
  subscribeKegiatanLurahFromFirestore,
  saveKegiatanLurahItem,
  deleteKegiatanLurahItem,
} from '../lib/kegiatanLurahService';
import {
  compressKegiatanPhotoFile,
  getDataUrlSizeKb,
} from '../lib/galeriKegiatanService';
import { formatJudulKegiatan } from '../lib/civicFormatters';

const MAX_LURAH_PHOTOS = 3;

interface KegiatanLurahViewProps {
  currentUser: UserAccount;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type KegiatanLurahExtended = KegiatanLurahItem & {
  tanggalIso?: string;
  fotos?: string[];
  fotoList?: string[];
  foto?: string;
  fotoKehadiran?: string;
};

function extractLurahPhotos(item: KegiatanLurahExtended): string[] {
  if (Array.isArray(item.fotos) && item.fotos.length > 0) {
    const cleaned = item.fotos.map((u) => String(u || '').trim()).filter(Boolean).slice(0, MAX_LURAH_PHOTOS);
    if (cleaned.length > 0) return cleaned;
  }
  if (Array.isArray(item.fotoList) && item.fotoList.length > 0) {
    const cleaned = item.fotoList.map((u) => String(u || '').trim()).filter(Boolean).slice(0, MAX_LURAH_PHOTOS);
    if (cleaned.length > 0) return cleaned;
  }
  const single = String(item.fotoKehadiranUrl || item.fotoKehadiran || item.foto || '').trim();
  return single ? [single] : [];
}

const INDO_MONTH_MAP: Record<string, number> = {
  januari: 1, jan: 1,
  februari: 2, feb: 2,
  maret: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5,
  juni: 6, jun: 6,
  juli: 7, jul: 7,
  agustus: 8, agu: 8, agt: 8,
  september: 9, sep: 9, sept: 9,
  oktober: 10, okt: 10,
  november: 11, nov: 11,
  desember: 12, des: 12,
};

function getTodayWibYmd(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

function formatHariTanggalWib(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!match) return '';
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0));
  if (!Number.isFinite(dt.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(dt);
}

function parseHariTanggalToIso(item: KegiatanLurahExtended): string {
  const existingIso = String(item.tanggalIso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(existingIso)) return existingIso;

  const raw = String(item.hariTanggal || '').trim();
  const ymdDirect = /(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (ymdDirect) return `${ymdDirect[1]}-${ymdDirect[2]}-${ymdDirect[3]}`;

  const indoMatch = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(raw);
  if (indoMatch) {
    const day = Number(indoMatch[1]);
    const month = INDO_MONTH_MAP[indoMatch[2].toLowerCase()];
    const year = Number(indoMatch[3]);
    if (month && day >= 1 && day <= 31 && year >= 2000) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return getTodayWibYmd();
}

function formatWaktuDisplay(jamMulai: string, sampaiSelesai: boolean, jamSelesai: string): string {
  const start = String(jamMulai || '09:00').trim() || '09:00';
  if (sampaiSelesai) {
    return `${start} - Selesai WIB`;
  }
  const end = String(jamSelesai || '12:00').trim() || '12:00';
  return `${start} - ${end} WIB`;
}

function parseWaktuToState(rawWaktu?: string): {
  jamMulai: string;
  sampaiSelesai: boolean;
  jamSelesai: string;
} {
  const raw = String(rawWaktu || '').trim();
  const matches = Array.from(raw.matchAll(/(\d{1,2})[:.](\d{2})/g)).map(
    (m) => `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`
  );
  const jamMulai = matches[0] || '09:00';
  if (/selesai/i.test(raw) || matches.length < 2) {
    return { jamMulai, sampaiSelesai: true, jamSelesai: '12:00' };
  }
  return { jamMulai, sampaiSelesai: false, jamSelesai: matches[1] };
}

export const KegiatanLurahView: React.FC<KegiatanLurahViewProps> = ({
  currentUser,
  onShowToast,
}) => {
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const [kegiatanList, setKegiatanList] = useState<KegiatanLurahItem[]>(() => getLocalKegiatanLurahList());
  const [searchQuery, setSearchQuery] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<KegiatanLurahItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<KegiatanLurahItem | null>(null);
  const [previewGallery, setPreviewGallery] = useState<{ photos: string[]; index: number; title: string } | null>(null);

  // Form State
  const [formNama, setFormNama] = useState('');
  const [formTanggalIso, setFormTanggalIso] = useState(() => getTodayWibYmd());
  const [formJamMulai, setFormJamMulai] = useState('09:00');
  const [formSampaiSelesai, setFormSampaiSelesai] = useState(true);
  const [formJamSelesai, setFormJamSelesai] = useState('12:00');
  const [formLokasi, setFormLokasi] = useState('');
  const [formCatatan, setFormCatatan] = useState('');
  const [formFotoList, setFormFotoList] = useState<string[]>([]);
  const [formFotoSizesKb, setFormFotoSizesKb] = useState<number[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressProgress, setCompressProgress] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const formattedHariTanggal = useMemo(
    () => formatHariTanggalWib(formTanggalIso),
    [formTanggalIso]
  );
  const formattedWaktu = useMemo(
    () => formatWaktuDisplay(formJamMulai, formSampaiSelesai, formJamSelesai),
    [formJamMulai, formSampaiSelesai, formJamSelesai]
  );

  useEffect(() => {
    fetchKegiatanLurahFromFirestore().then((items) => setKegiatanList(items)).catch(() => {});
    const unsub = subscribeKegiatanLurahFromFirestore((items) => {
      setKegiatanList(items);
    });

    const handleLocalSync = () => {
      setKegiatanList(getLocalKegiatanLurahList());
    };
    window.addEventListener('kegiatan-lurah-updated', handleLocalSync);

    return () => {
      unsub();
      window.removeEventListener('kegiatan-lurah-updated', handleLocalSync);
    };
  }, []);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      const items = await fetchKegiatanLurahFromFirestore();
      setKegiatanList(items);
      if (onShowToast) onShowToast('Data kegiatan lurah berhasil disinkronkan!', 'success');
    } catch {
      if (onShowToast) onShowToast('Gagal menyinkronkan data kegiatan lurah.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleOpenAddModal = () => {
    if (!isSuperAdmin) {
      if (onShowToast) onShowToast('Akses Dibatasi: Fitur tambah Kegiatan Lurah hanya khusus untuk Super Admin.', 'error');
      return;
    }
    setEditingItem(null);
    setFormNama('');
    setFormTanggalIso(getTodayWibYmd());
    setFormJamMulai('09:00');
    setFormSampaiSelesai(true);
    setFormJamSelesai('12:00');
    setFormLokasi('Kantor Kelurahan Mangga / Wilayah Kelurahan');
    setFormCatatan('');
    setFormFotoList([]);
    setFormFotoSizesKb([]);
    setCompressProgress('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item: KegiatanLurahItem) => {
    if (!isSuperAdmin) {
      if (onShowToast) onShowToast('Akses Dibatasi: Fitur ubah Kegiatan Lurah hanya khusus untuk Super Admin.', 'error');
      return;
    }
    const ext = item as KegiatanLurahExtended;
    const parsedTime = parseWaktuToState(item.waktu);
    const existingPhotos = extractLurahPhotos(ext);
    setEditingItem(item);
    setFormNama(item.namaKegiatan);
    setFormTanggalIso(parseHariTanggalToIso(ext));
    setFormJamMulai(parsedTime.jamMulai);
    setFormSampaiSelesai(parsedTime.sampaiSelesai);
    setFormJamSelesai(parsedTime.jamSelesai);
    setFormLokasi(item.lokasi);
    setFormCatatan(item.catatan || '');
    setFormFotoList(existingPhotos);
    setFormFotoSizesKb(existingPhotos.map((u) => getDataUrlSizeKb(u)));
    setCompressProgress('');
    setIsModalOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = MAX_LURAH_PHOTOS - formFotoList.length;
    if (remaining <= 0) {
      if (onShowToast) onShowToast(`Maksimal ${MAX_LURAH_PHOTOS} foto kehadiran per kegiatan.`, 'info');
      return;
    }

    const filesToProcess = files.slice(0, remaining);
    if (files.length > remaining && onShowToast) {
      onShowToast(
        `Hanya ${remaining} foto pertama yang ditambahkan (batas maksimal ${MAX_LURAH_PHOTOS} foto).`,
        'info'
      );
    }

    setIsCompressing(true);
    const newUrls: string[] = [];
    const newSizes: number[] = [];
    let failedCount = 0;

    try {
      for (let i = 0; i < filesToProcess.length; i++) {
        setCompressProgress(`Mengompres ${i + 1}/${filesToProcess.length}...`);
        try {
          const { dataUrl, sizeKb } = await compressKegiatanPhotoFile(filesToProcess[i]);
          newUrls.push(dataUrl);
          newSizes.push(sizeKb);
        } catch (err) {
          console.error(err);
          failedCount += 1;
        }
      }

      if (newUrls.length > 0) {
        setFormFotoList((prev) => [...prev, ...newUrls].slice(0, MAX_LURAH_PHOTOS));
        setFormFotoSizesKb((prev) => [...prev, ...newSizes].slice(0, MAX_LURAH_PHOTOS));
        if (onShowToast) {
          onShowToast(`${newUrls.length} foto kehadiran berhasil dikompresi & dimuat.`, 'success');
        }
      }
      if (failedCount > 0 && onShowToast) {
        onShowToast(`${failedCount} foto gagal diproses. Pastikan format JPG/PNG/WebP.`, 'error');
      }
    } finally {
      setIsCompressing(false);
      setCompressProgress('');
    }
  };

  const handleRemovePhoto = (index: number) => {
    setFormFotoList((prev) => prev.filter((_, idx) => idx !== index));
    setFormFotoSizesKb((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      if (onShowToast) onShowToast('Akses Dibatasi: Hanya Super Admin yang berwenang menyimpan Kegiatan Lurah.', 'error');
      return;
    }
    const formattedNama = formatJudulKegiatan(formNama);
    setFormNama(formattedNama);
    if (
      !formattedNama ||
      !formTanggalIso.trim() ||
      !formattedHariTanggal ||
      !formJamMulai.trim() ||
      (!formSampaiSelesai && !formJamSelesai.trim()) ||
      !formLokasi.trim()
    ) {
      if (onShowToast) onShowToast('Mohon lengkapi Nama Kegiatan, Hari/Tanggal, Waktu, dan Lokasi.', 'error');
      return;
    }

    const cleanPhotos = formFotoList
      .map((u) => String(u || '').trim())
      .filter(Boolean)
      .slice(0, MAX_LURAH_PHOTOS);
    const coverPhoto = cleanPhotos[0] || '';

    setIsSaving(true);
    try {
      const newItem: KegiatanLurahExtended = {
        id: editingItem ? editingItem.id : `keg_lurah_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        namaKegiatan: formattedNama,
        hariTanggal: formattedHariTanggal,
        tanggalIso: formTanggalIso.trim(),
        waktu: formattedWaktu,
        lokasi: formLokasi.trim(),
        catatan: formCatatan.trim(),
        fotos: cleanPhotos,
        fotoList: cleanPhotos,
        fotoKehadiranUrl: coverPhoto,
        fotoKehadiran: coverPhoto,
        foto: coverPhoto,
        createdByName: editingItem ? editingItem.createdByName : currentUser.nama,
        createdAt: editingItem ? editingItem.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const success = await saveKegiatanLurahItem(newItem);
      if (success) {
        if (onShowToast) onShowToast(editingItem ? 'Kegiatan Lurah berhasil diperbarui.' : 'Kegiatan Lurah baru berhasil ditambahkan.', 'success');
        setIsModalOpen(false);
      } else {
        if (onShowToast) onShowToast('Gagal menyimpan Kegiatan Lurah.', 'error');
      }
    } catch (err) {
      console.error(err);
      if (onShowToast) onShowToast('Terjadi kesalahan saat menyimpan.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!isSuperAdmin) {
      if (onShowToast) onShowToast('Akses Dibatasi: Hanya Super Admin yang berwenang menghapus Kegiatan Lurah.', 'error');
      return;
    }
    if (!itemToDelete) return;
    try {
      await deleteKegiatanLurahItem(itemToDelete.id);
      if (onShowToast) onShowToast('Kegiatan Lurah berhasil dihapus.', 'success');
      setItemToDelete(null);
    } catch (err) {
      console.error(err);
      if (onShowToast) onShowToast('Gagal menghapus kegiatan.', 'error');
    }
  };

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return kegiatanList;
    return kegiatanList.filter(
      (item) =>
        item.namaKegiatan.toLowerCase().includes(q) ||
        item.lokasi.toLowerCase().includes(q) ||
        item.hariTanggal.toLowerCase().includes(q)
    );
  }, [kegiatanList, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Compact White Header Card (Clean Light Civic) */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
              Kegiatan Lurah
            </h3>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
              Dokumentasi lengkap jadwal kegiatan, kehadiran, waktu, lokasi, dan bukti foto kegiatan Lurah Kelurahan Mangga.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="h-9 px-3.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white font-semibold text-xs inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Tambah Kegiatan Lurah</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleManualSync}
            disabled={isSyncing}
            className="h-9 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin text-[#059669]' : 'text-slate-500'}`} />
            <span>{isSyncing ? 'Sinkron...' : 'Sinkronkan'}</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:flex-1 min-w-0 sm:min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama kegiatan, lokasi, atau tanggal..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
          />
        </div>

        <div className="text-xs font-bold text-slate-600 px-2">
          Total: <strong className="text-emerald-700">{filteredList.length}</strong> Kegiatan Lurah
        </div>
      </div>

      {/* Kegiatan List Grid / Cards */}
      {filteredList.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <Briefcase className="w-12 h-12 text-slate-300 mx-auto" />
          <p className="text-sm font-black text-slate-800">Belum ada data Kegiatan Lurah</p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {searchQuery ? 'Tidak ada kegiatan yang cocok dengan kata kunci pencarian.' : 'Tekan tombol "Tambah Kegiatan Lurah" di atas untuk mulai mencatat agenda dan kehadiran.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredList.map((item) => {
            const ext = item as KegiatanLurahExtended;
            const cardPhotos = extractLurahPhotos(ext);
            const coverPhoto = cardPhotos[0] || '';
            const formattedTitle = formatJudulKegiatan(item.namaKegiatan);

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xs hover:shadow-md transition-all flex flex-col overflow-hidden group"
              >
                {/* Card Photo Preview Header */}
                <div className="relative h-48 bg-slate-900 overflow-hidden flex items-center justify-center">
                  {coverPhoto ? (
                    <img
                      src={coverPhoto}
                      alt={formattedTitle}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 cursor-pointer"
                      onClick={() =>
                        setPreviewGallery({
                          photos: cardPhotos,
                          index: 0,
                          title: formattedTitle,
                        })
                      }
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400 gap-1 p-4 text-center">
                      <ImageIcon className="w-10 h-10 stroke-1" />
                      <span className="text-[11px] font-medium">Belum ada foto kehadiran</span>
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/70 backdrop-blur-xs text-white text-[10px] font-black uppercase tracking-wider border border-white/20">
                    KEGIATAN LURAH
                  </div>
                  {cardPhotos.length > 1 && (
                    <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-slate-950/80 backdrop-blur-xs text-white text-[10px] font-bold tabular-nums">
                      📷 {cardPhotos.length} Foto
                    </div>
                  )}
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <h4 className="text-sm font-black text-slate-900 leading-snug">
                      {formatJudulKegiatan(item.namaKegiatan)}
                    </h4>

                    <div className="space-y-1.5 text-xs text-slate-600">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="font-bold text-slate-800">{item.hariTanggal}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        <span className="font-semibold">{item.waktu}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                        <span className="font-medium text-slate-700">{item.lokasi}</span>
                      </div>
                    </div>

                    {item.catatan && (
                      <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-xl border border-slate-100 italic">
                        "{item.catatan}"
                      </p>
                    )}
                  </div>

                  {/* Card Footer Actions */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400">
                      Oleh: {item.createdByName || 'Super Admin'}
                    </span>

                    {isSuperAdmin ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(item)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 transition-colors cursor-pointer"
                          title="Ubah Kegiatan"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemToDelete(item)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-800 transition-colors cursor-pointer"
                          title="Hapus Kegiatan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200">
                        <span>Mode Lihat Saja</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/70 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-emerald-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-4 flex items-center justify-between shrink-0">
              <h3 className="text-sm sm:text-base font-black flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-amber-300" />
                <span>{editingItem ? 'Ubah Kegiatan Lurah' : 'Tambah Kegiatan Lurah Baru'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 overflow-y-auto space-y-4 flex-1">
              <div>
                <label className="block text-xs font-black text-slate-700 uppercase mb-1">
                  Nama Kegiatan <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  onBlur={() => setFormNama((prev) => formatJudulKegiatan(prev))}
                  placeholder="Contoh: Rapat Koordinasi PKK dan UMKM di Lingkungan IX"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-black text-slate-700 uppercase">
                    Hari / Tanggal <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formTanggalIso}
                    onChange={(e) => setFormTanggalIso(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  {formattedHariTanggal && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2.5 py-1">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>{formattedHariTanggal}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-black text-slate-700 uppercase">
                    Waktu <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={formJamMulai}
                    onChange={(e) => setFormJamMulai(e.target.value)}
                    aria-label="Jam Mulai"
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={formSampaiSelesai}
                      onChange={(e) => setFormSampaiSelesai(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <span>Sampai Selesai</span>
                  </label>

                  {!formSampaiSelesai && (
                    <div className="space-y-1 pt-0.5">
                      <label className="block text-[11px] font-bold text-slate-600">
                        Jam Selesai <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="time"
                        required
                        value={formJamSelesai}
                        onChange={(e) => setFormJamSelesai(e.target.value)}
                        aria-label="Jam Selesai"
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  )}

                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200/70 rounded-lg px-2.5 py-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{formattedWaktu}</span>
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 uppercase mb-1">
                  Lokasi <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formLokasi}
                  onChange={(e) => setFormLokasi(e.target.value)}
                  placeholder="Contoh: Aula Kantor Camat Medan Tuntungan..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-black text-slate-700 uppercase">
                    Foto Kehadiran (Bukti Kehadiran)
                  </label>
                  <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                    {formFotoList.length} / {MAX_LURAH_PHOTOS} Foto
                  </span>
                </div>

                <label
                  className={`flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-dashed text-xs font-bold transition-all ${
                    isCompressing || formFotoList.length >= MAX_LURAH_PHOTOS
                      ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'border-slate-300 hover:border-emerald-500 bg-slate-50 hover:bg-emerald-50/50 text-slate-700 cursor-pointer'
                  }`}
                >
                  <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {isCompressing
                      ? compressProgress || 'Memproses Foto...'
                      : formFotoList.length >= MAX_LURAH_PHOTOS
                      ? `Batas Maksimal Tercapai (${MAX_LURAH_PHOTOS} / ${MAX_LURAH_PHOTOS} Foto)`
                      : `Unggah Foto Kehadiran (${formFotoList.length} / ${MAX_LURAH_PHOTOS})`}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handlePhotoUpload}
                    className="hidden"
                    disabled={isCompressing || formFotoList.length >= MAX_LURAH_PHOTOS}
                  />
                </label>

                <p className="text-[11px] text-slate-500">
                  Pilih hingga {MAX_LURAH_PHOTOS} foto sekaligus atau tambah bertahap. Otomatis dikompres (maks. 1000px, JPEG 0.72, target &lt; 120 KB/foto).
                </p>

                {formFotoList.length > 0 && (
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                    {formFotoList.map((src, idx) => {
                      const isMain = idx === 0;
                      const sizeKb = formFotoSizesKb[idx] || 0;
                      return (
                        <div
                          key={`${idx}-${src.slice(-14)}`}
                          className={`relative aspect-[4/3] rounded-xl overflow-hidden border bg-slate-100 ${
                            isMain
                              ? 'border-emerald-500 ring-2 ring-emerald-500/25'
                              : 'border-slate-200'
                          }`}
                        >
                          <img
                            src={src}
                            alt={`Foto kehadiran ${idx + 1}`}
                            className="w-full h-full object-contain"
                          />
                          {isMain && (
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-bold shadow-xs">
                              Foto Utama
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemovePhoto(idx)}
                            aria-label={`Hapus foto ke-${idx + 1}`}
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                          {sizeKb > 0 && (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-medium tabular-nums">
                              {sizeKb} KB
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 uppercase mb-1">
                  Catatan / Keterangan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={formCatatan}
                  onChange={(e) => setFormCatatan(e.target.value)}
                  placeholder="Catatan tambahan hasil kegiatan atau kehadiran..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isCompressing}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Kegiatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/70 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-rose-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-black text-slate-900">Hapus Kegiatan Lurah</h3>
            </div>
            <p className="text-xs text-slate-600">
              Apakah Anda yakin ingin menghapus kegiatan <strong className="text-slate-900">"{formatJudulKegiatan(itemToDelete.namaKegiatan)}"</strong>? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirmed}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-md cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Image Preview Modal (Mendukung 1-3 Foto) */}
      {previewGallery && previewGallery.photos.length > 0 && (
        <div
          onClick={() => setPreviewGallery(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs cursor-pointer animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full max-h-[90vh] overflow-hidden rounded-2xl bg-slate-950 border border-white/20 flex flex-col"
          >
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 text-white">
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{previewGallery.title}</p>
                {previewGallery.photos.length > 1 && (
                  <p className="text-[11px] text-slate-300 tabular-nums">
                    Foto {previewGallery.index + 1} dari {previewGallery.photos.length}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewGallery(null)}
                aria-label="Tutup pratinjau foto"
                className="p-2 rounded-full bg-white/10 hover:bg-rose-600 text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative flex items-center justify-center bg-black p-2 min-h-[240px]">
              <img
                src={previewGallery.photos[previewGallery.index] || previewGallery.photos[0]}
                alt={`${previewGallery.title} - foto ${previewGallery.index + 1}`}
                className="w-full h-full object-contain max-h-[72vh]"
              />
              {previewGallery.photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Foto sebelumnya"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index - 1 + prev.photos.length) % prev.photos.length,
                            }
                          : null
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/20 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Foto berikutnya"
                    onClick={() =>
                      setPreviewGallery((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index + 1) % prev.photos.length,
                            }
                          : null
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 text-white border border-white/20 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {previewGallery.photos.length > 1 && (
              <div className="px-3 py-2 bg-slate-900 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto">
                {previewGallery.photos.map((src, idx) => (
                  <button
                    key={`${idx}-${src.slice(-10)}`}
                    type="button"
                    onClick={() =>
                      setPreviewGallery((prev) => (prev ? { ...prev, index: idx } : null))
                    }
                    className={`w-14 h-10 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                      idx === previewGallery.index
                        ? 'border-emerald-400 opacity-100'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={src} alt={`Thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
