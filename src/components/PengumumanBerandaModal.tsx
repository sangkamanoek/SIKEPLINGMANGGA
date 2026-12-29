import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Megaphone,
  X,
  Upload,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Link2,
  Calendar,
  Image as ImageIcon,
  Eye,
  Save,
} from 'lucide-react';
import {
  DEFAULT_PENGUMUMAN_FORM,
  PENGUMUMAN_LABEL_OPTIONS,
  PengumumanBerandaData,
  PengumumanLabelType,
  PengumumanModeTampil,
  PengumumanWarnaTema,
  compressPosterToWebp,
  deletePengumumanBeranda,
  estimateDataUrlBytes,
  fetchPengumumanBeranda,
  formatTanggalIndoSingkat,
  getCachedPengumumanBeranda,
  savePengumumanBeranda,
} from '../lib/pengumumanBerandaService';

interface PengumumanBerandaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const TEMA_OPTIONS: Array<{
  value: PengumumanWarnaTema;
  label: string;
  swatch: string;
  activeBorder: string;
  previewCard: string;
  previewBadge: string;
}> = [
  {
    value: 'emerald',
    label: 'Hijau',
    swatch: 'bg-emerald-600',
    activeBorder: 'border-emerald-600 bg-emerald-50 text-emerald-900',
    previewCard: 'bg-emerald-50/90 border-emerald-200 text-emerald-950',
    previewBadge: 'bg-emerald-700 text-white',
  },
  {
    value: 'amber',
    label: 'Kuning',
    swatch: 'bg-amber-500',
    activeBorder: 'border-amber-500 bg-amber-50 text-amber-950',
    previewCard: 'bg-amber-50/90 border-amber-200 text-amber-950',
    previewBadge: 'bg-amber-600 text-white',
  },
  {
    value: 'blue',
    label: 'Biru',
    swatch: 'bg-sky-600',
    activeBorder: 'border-sky-600 bg-sky-50 text-sky-950',
    previewCard: 'bg-sky-50/90 border-sky-200 text-sky-950',
    previewBadge: 'bg-sky-700 text-white',
  },
];

export const PengumumanBerandaModal: React.FC<PengumumanBerandaModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const [aktif, setAktif] = useState<boolean>(DEFAULT_PENGUMUMAN_FORM.aktif);
  const [label, setLabel] = useState<PengumumanLabelType>(DEFAULT_PENGUMUMAN_FORM.label);
  const [pesan, setPesan] = useState<string>(DEFAULT_PENGUMUMAN_FORM.pesan);
  const [modeTampil, setModeTampil] = useState<PengumumanModeTampil>(
    DEFAULT_PENGUMUMAN_FORM.modeTampil
  );
  const [tanggalMulai, setTanggalMulai] = useState<string>('');
  const [tanggalBerakhir, setTanggalBerakhir] = useState<string>('');
  const [fotoPoster, setFotoPoster] = useState<string>('');
  const [fotoSizeKb, setFotoSizeKb] = useState<number>(0);
  const [tautanTeks, setTautanTeks] = useState<string>('');
  const [tautanUrl, setTautanUrl] = useState<string>('');
  const [warnaTema, setWarnaTema] = useState<PengumumanWarnaTema>(
    DEFAULT_PENGUMUMAN_FORM.warnaTema
  );

  const [hasExistingDoc, setHasExistingDoc] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const applyDataToForm = (data: PengumumanBerandaData | null) => {
    if (!data) {
      setHasExistingDoc(false);
      setAktif(DEFAULT_PENGUMUMAN_FORM.aktif);
      setLabel(DEFAULT_PENGUMUMAN_FORM.label);
      setPesan('');
      setModeTampil(DEFAULT_PENGUMUMAN_FORM.modeTampil);
      setTanggalMulai('');
      setTanggalBerakhir('');
      setFotoPoster('');
      setFotoSizeKb(0);
      setTautanTeks('');
      setTautanUrl('');
      setWarnaTema(DEFAULT_PENGUMUMAN_FORM.warnaTema);
      return;
    }
    setHasExistingDoc(true);
    setAktif(Boolean(data.aktif));
    setLabel(data.label);
    setPesan(data.pesan);
    setModeTampil(data.modeTampil);
    setTanggalMulai(data.tanggalMulai);
    setTanggalBerakhir(data.tanggalBerakhir);
    setFotoPoster(data.fotoPoster);
    setFotoSizeKb(
      data.fotoPoster ? Math.max(1, Math.round(estimateDataUrlBytes(data.fotoPoster) / 1024)) : 0
    );
    setTautanTeks(data.tautanTeks);
    setTautanUrl(data.tautanUrl);
    setWarnaTema(data.warnaTema);
  };

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    let hasLive = false;
    setErrorMsg('');
    setSuccessMsg('');
    setConfirmDelete(false);
    setIsLoading(true);

    getCachedPengumumanBeranda()
      .then((cached) => {
        if (!active || hasLive || !cached) return;
        applyDataToForm(cached);
        setIsLoading(false);
      })
      .catch(() => {});

    fetchPengumumanBeranda()
      .then((fresh) => {
        if (!active) return;
        hasLive = true;
        applyDataToForm(fresh);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, isSaving, isDeleting]);

  if (!isOpen) return null;

  const handlePosterFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setSuccessMsg('');
    setIsCompressing(true);
    try {
      const result = await compressPosterToWebp(file);
      setFotoPoster(result.dataUrl);
      setFotoSizeKb(result.sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengompres foto poster.');
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemovePoster = () => {
    setFotoPoster('');
    setFotoSizeKb(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanPesan = pesan.trim();
    if (aktif && !cleanPesan) {
      setErrorMsg('Isi pengumuman wajib diisi saat banner dalam keadaan Aktif.');
      return;
    }
    if (tanggalMulai && tanggalBerakhir && tanggalBerakhir < tanggalMulai) {
      setErrorMsg('Tanggal berakhir tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    setIsSaving(true);
    const res = await savePengumumanBeranda({
      aktif,
      label,
      pesan: cleanPesan,
      modeTampil,
      tanggalMulai: tanggalMulai.trim(),
      tanggalBerakhir: tanggalBerakhir.trim(),
      fotoPoster: fotoPoster.trim(),
      tautanTeks: tautanTeks.trim(),
      tautanUrl: tautanUrl.trim(),
      warnaTema,
    });
    setIsSaving(false);

    if (res.success) {
      setHasExistingDoc(true);
      const msg = aktif
        ? 'Pengumuman Beranda berhasil disimpan & aktif sesuai jadwal tayang.'
        : 'Pengumuman Beranda disimpan (saat ini dinonaktifkan).';
      setSuccessMsg(msg);
      onSaved?.(msg, 'success');
      setTimeout(() => {
        onClose();
      }, 450);
    } else {
      const code = res.error?.code ? `[${res.error.code}] ` : '';
      const msg = `${code}${res.error?.message || 'Gagal menyimpan pengumuman.'}`;
      setErrorMsg(msg);
      onSaved?.(msg, 'error');
    }
  };

  const handleDelete = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setIsDeleting(true);
    const res = await deletePengumumanBeranda();
    setIsDeleting(false);

    if (res.success) {
      applyDataToForm(null);
      setConfirmDelete(false);
      const msg = 'Pengumuman Beranda berhasil dihapus dari halaman publik.';
      onSaved?.(msg, 'info');
      onClose();
    } else {
      const code = res.error?.code ? `[${res.error.code}] ` : '';
      const msg = `${code}${res.error?.message || 'Gagal menghapus pengumuman.'}`;
      setErrorMsg(msg);
      onSaved?.(msg, 'error');
    }
  };

  const activeThemeMeta =
    TEMA_OPTIONS.find((t) => t.value === warnaTema) || TEMA_OPTIONS[0];

  const modalNode = (
    <div
      className="fixed inset-0 z-[9990] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving && !isDeleting) {
          onClose();
        }
      }}
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col animate-fade-in">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Pengumuman Beranda Publik
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Tampil tepat di bawah Hero halaman Beranda warga (/)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving || isDeleting}
            aria-label="Tutup modal pengumuman"
            className="w-9 h-9 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4"
        >
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <p className="text-xs font-medium">Memuat pengaturan pengumuman...</p>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* 1. Saklar Aktif / Nonaktifkan */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    Status Tayang Banner
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {aktif
                      ? 'Banner aktif dan tampil otomatis di Beranda sesuai masa tayang.'
                      : 'Banner dinonaktifkan (disembunyikan sementara dari Beranda).'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={aktif}
                  onClick={() => setAktif((prev) => !prev)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    aktif ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      aktif ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* 2. Label & Warna Tema */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5 min-w-0">
                  <label className="block text-xs font-semibold text-slate-700">
                    Label Pengumuman
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PENGUMUMAN_LABEL_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setLabel(opt)}
                        className={`px-2 py-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer truncate ${
                          label === opt
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <label className="block text-xs font-semibold text-slate-700">
                    Warna Tema
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {TEMA_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setWarnaTema(opt.value)}
                        className={`px-2.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          warnaTema === opt.value
                            ? opt.activeBorder
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.swatch}`} />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 3. Mode Tampil */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Mode Tampil di Beranda
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setModeTampil('diam')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      modeTampil === 'diam'
                        ? 'border-emerald-600 bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">Teks Diam (Rapi)</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Kartu ringkas 2 baris dengan thumbnail poster di kiri bila dilampirkan.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModeTampil('berjalan')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      modeTampil === 'berjalan'
                        ? 'border-emerald-600 bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">
                      Tulisan Berjalan (Running Text)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Teks bergerak halus, berhenti saat disentuh, dan tombol Lihat Poster di kanan.
                    </p>
                  </button>
                </div>
              </div>

              {/* 4. Masa Tayang (Tanggal Mulai & Berakhir) */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>Masa Tayang Otomatis (Opsional · WIB)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <label
                      htmlFor="pengumuman-tgl-mulai"
                      className="block text-[11px] font-medium text-slate-500"
                    >
                      Tanggal Mulai
                    </label>
                    <input
                      id="pengumuman-tgl-mulai"
                      type="date"
                      value={tanggalMulai}
                      onChange={(e) => setTanggalMulai(e.target.value)}
                      className="w-full max-w-full min-w-0 block h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <label
                      htmlFor="pengumuman-tgl-berakhir"
                      className="block text-[11px] font-medium text-slate-500"
                    >
                      Tanggal Berakhir
                    </label>
                    <input
                      id="pengumuman-tgl-berakhir"
                      type="date"
                      value={tanggalBerakhir}
                      onChange={(e) => setTanggalBerakhir(e.target.value)}
                      className="w-full max-w-full min-w-0 block h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  Biarkan kosong jika ingin langsung tayang tanpa batas tanggal. Setelah lewat tanggal berakhir, banner otomatis hilang.
                </p>
              </div>

              {/* 5. Isi Pengumuman */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pengumuman-isi"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Isi Pengumuman <span className="text-rose-600">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {pesan.length}/320
                  </span>
                </div>
                <textarea
                  id="pengumuman-isi"
                  rows={3}
                  maxLength={320}
                  value={pesan}
                  onChange={(e) => setPesan(e.target.value)}
                  placeholder="Contoh: Pelayanan Kantor Kelurahan Mangga tutup pada Hari Jumat, 1 Mei 2026 (Libur Nasional) dan buka kembali Senin pukul 08.00 WIB."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 resize-y"
                />
              </div>

              {/* 6. Upload Opsional 1 Foto / Poster */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                    <span>Foto / Poster Pengumuman (Opsional)</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Otomatis kompres WebP &lt; 90 KB
                  </span>
                </div>

                {fotoPoster ? (
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-3">
                    <img
                      src={fotoPoster}
                      alt="Pratinjau poster pengumuman"
                      className="w-16 h-16 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        Poster siap ditayangkan
                      </p>
                      <p className="text-[11px] text-emerald-700 font-medium">
                        Ukuran terkompresi: ~{fotoSizeKb} KB (ringan)
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isCompressing}
                          className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer"
                        >
                          Ganti Foto
                        </button>
                        <button
                          type="button"
                          onClick={handleRemovePoster}
                          className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus Foto</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isCompressing}
                    className="w-full py-3.5 px-4 rounded-xl border border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/40 text-slate-600 flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isCompressing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                        <span>Mengompres poster ke WebP...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 text-emerald-600" />
                        <span>Pilih 1 Foto / Poster (Opsional)</span>
                      </>
                    )}
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePosterFileChange}
                  className="hidden"
                />
              </div>

              {/* 7. Teks & Link Tombol Opsional */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Link2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Tombol Tautan Tambahan (Opsional)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    maxLength={40}
                    value={tautanTeks}
                    onChange={(e) => setTautanTeks(e.target.value)}
                    placeholder="Teks tombol (misal: Lihat Jadwal)"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                  <input
                    type="text"
                    maxLength={240}
                    value={tautanUrl}
                    onChange={(e) => setTautanUrl(e.target.value)}
                    placeholder="Link URL (https://... atau /layanan)"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>

              {/* Pratinjau Singkat */}
              {pesan.trim() && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
                    <Eye className="w-3 h-3" />
                    <span>Pratinjau Tampilan Beranda</span>
                  </p>
                  <div
                    className={`rounded-xl border px-3 py-2.5 flex items-center gap-3 ${activeThemeMeta.previewCard}`}
                  >
                    {modeTampil === 'diam' && fotoPoster && (
                      <img
                        src={fotoPoster}
                        alt="Mini poster"
                        className="w-11 h-11 rounded-lg object-cover shrink-0 border border-black/10"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide ${activeThemeMeta.previewBadge}`}
                        >
                          {label}
                        </span>
                        {tanggalBerakhir && (
                          <span className="text-[10px] font-medium opacity-75">
                            s/d {formatTanggalIndoSingkat(tanggalBerakhir)}
                          </span>
                        )}
                        {modeTampil === 'berjalan' && (
                          <span className="text-[10px] font-semibold opacity-75">
                            · Running Text
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium line-clamp-2 break-words">
                        {pesan.trim()}
                      </p>
                    </div>
                    {modeTampil === 'berjalan' && fotoPoster && (
                      <span className="px-2 py-1 rounded-lg bg-white/80 border border-black/10 text-[10px] font-bold shrink-0">
                        Lihat Poster
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Konfirmasi Hapus Inline */}
              {confirmDelete && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                  <p className="text-xs font-bold text-rose-900">
                    Hapus permanen Pengumuman Beranda ini?
                  </p>
                  <p className="text-[11px] text-rose-700">
                    Banner pengumuman dan lampiran posternya akan langsung dihapus dari Firestore serta hilang dari Beranda publik.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={isDeleting}
                      className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>{isDeleting ? 'Menghapus...' : 'Ya, Hapus Pengumuman'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={isDeleting}
                      className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              {hasExistingDoc && !confirmDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={isSaving || isDeleting || isLoading}
                  className="h-9 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Pengumuman</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving || isDeleting}
                className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || isDeleting || isCompressing || isLoading}
                className="h-9 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>
                  {isSaving
                    ? 'Menyimpan...'
                    : hasExistingDoc
                    ? 'Perbarui Pengumuman'
                    : 'Simpan Pengumuman'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
