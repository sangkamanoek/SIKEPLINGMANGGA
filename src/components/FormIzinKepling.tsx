import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  CalendarCheck2,
  Calendar,
  FileText,
  UserCheck,
  Upload,
  Trash2,
  Send,
  Loader2,
  CheckCircle2,
  Clock,
  XCircle,
  AlertTriangle,
  Eye,
  X,
  RefreshCw,
} from 'lucide-react';
import { UserAccount } from '../types';
import { ROMAN_NUMERALS, getEffectiveProfile } from '../data/keplingList';
import { formatTanggalIndonesia, getTodayLocalIso } from '../lib/formatter';
import { compressPoskamlingPhotoToWebp } from '../lib/poskamlingService';
import {
  IzinKeplingRecord,
  JenisIzinKepling,
  fetchIzinKeplingByLingkungan,
  submitIzinKepling,
} from '../lib/izinKeplingService';

interface FormIzinKeplingProps {
  activeAccount: UserAccount;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const JENIS_IZIN_OPTIONS: { value: JenisIzinKepling; label: string; desc: string }[] = [
  { value: 'Izin', label: 'Izin', desc: 'Keperluan pribadi / keluarga' },
  { value: 'Cuti', label: 'Cuti', desc: 'Cuti terjadwal / luar kota' },
  { value: 'Sakit', label: 'Sakit', desc: 'Istirahat karena kondisi kesehatan' },
];

export const FormIzinKepling: React.FC<FormIzinKeplingProps> = ({
  activeAccount,
  onShowToast,
}) => {
  const effectiveProfile = useMemo(() => getEffectiveProfile(activeAccount), [activeAccount]);
  const nomorLingkungan = activeAccount.nomorLingkungan || 1;
  const roman = ROMAN_NUMERALS[nomorLingkungan - 1] || String(nomorLingkungan);
  const namaKepling = effectiveProfile.nama || activeAccount.nama;
  const lingkunganLabel = `Lingkungan ${roman}`;
  const hariIni = useMemo(() => getTodayLocalIso(), []);

  const [jenisIzin, setJenisIzin] = useState<JenisIzinKepling>('Izin');
  const [tanggalMulai, setTanggalMulai] = useState<string>(hariIni);
  const [tanggalSelesai, setTanggalSelesai] = useState<string>(hariIni);
  const [alasan, setAlasan] = useState<string>('');
  const [penggantiSementara, setPenggantiSementara] = useState<string>('');
  const [lampiranFoto, setLampiranFoto] = useState<string>('');
  const [lampiranSizeKb, setLampiranSizeKb] = useState<number>(0);

  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');
  const [historyList, setHistoryList] = useState<IzinKeplingRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; title: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const items = await fetchIzinKeplingByLingkungan(nomorLingkungan);
      setHistoryList(items);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [nomorLingkungan]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleCompressImage = useCallback(async (fileOrBlob: File | Blob) => {
    setFormError('');
    setIsCompressing(true);
    try {
      const { dataUrl, sizeKb } = await compressPoskamlingPhotoToWebp(fileOrBlob, 119);
      setLampiranFoto(dataUrl || '');
      setLampiranSizeKb(sizeKb || 0);
    } catch (err: any) {
      setFormError(err?.message || 'Gagal mengompres foto lampiran.');
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await handleCompressImage(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLFormElement>) => {
    if (isSubmitting || isCompressing) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          handleCompressImage(blob);
          break;
        }
      }
    }
  };

  const handleRemovePhoto = () => {
    setLampiranFoto('');
    setLampiranSizeKb(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleTanggalMulaiChange = (val: string) => {
    setTanggalMulai(val);
    if (val && tanggalSelesai && tanggalSelesai < val) {
      setTanggalSelesai(val);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!tanggalMulai || !tanggalSelesai) {
      setFormError('Tanggal mulai dan tanggal selesai wajib diisi.');
      return;
    }
    if (tanggalSelesai < tanggalMulai) {
      setFormError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!alasan.trim()) {
      setFormError('Alasan permohonan izin wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { record, suratMasukRecorded } = await submitIzinKepling({
        keplingId: activeAccount.id || `kepling_${nomorLingkungan}`,
        nomorLingkungan,
        namaKepling,
        jenisIzin,
        tanggalMulai,
        tanggalSelesai,
        alasan: alasan.trim(),
        penggantiSementara: penggantiSementara.trim(),
        lampiranFoto,
        tanggalPengajuan: getTodayLocalIso(),
      });

      setHistoryList((prev) => [record, ...prev]);
      setAlasan('');
      setPenggantiSementara('');
      setLampiranFoto('');
      setLampiranSizeKb(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      onShowToast?.(
        suratMasukRecorded
          ? 'Permohonan izin berhasil diajukan & otomatis tercatat di Surat Masuk Kelurahan.'
          : 'Permohonan izin berhasil diajukan ke Lurah.',
        'success'
      );
    } catch (err: any) {
      const msg = err?.message || 'Gagal mengajukan permohonan izin.';
      setFormError(msg);
      onShowToast?.(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-20 md:pb-8">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Ajukan Izin / Cuti / Sakit Kepling
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {lingkunganLabel} · <span className="font-semibold text-slate-700">{namaKepling}</span>
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 self-start sm:self-center">
            <FileText className="w-3.5 h-3.5 text-sky-600" />
            <span>Tercatat otomatis di Surat Masuk</span>
          </span>
        </div>
      </div>

      {/* Form Ajukan Izin */}
      <form
        onSubmit={handleSubmit}
        onPaste={handlePaste}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-6 space-y-5"
      >
        {formError && (
          <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Jenis Izin */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-700 block">
            Jenis Pengajuan <span className="text-rose-500">*</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {JENIS_IZIN_OPTIONS.map((opt) => {
              const active = jenisIzin === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setJenisIzin(opt.value)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-sky-600 bg-sky-50/80 ring-2 ring-sky-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <p
                    className={`text-xs font-extrabold ${
                      active ? 'text-sky-900' : 'text-slate-800'
                    }`}
                  >
                    {opt.label}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Rentang Tanggal */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="izin-tanggal-mulai"
              className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-sky-600" />
              <span>
                Tanggal Mulai <span className="text-rose-500">*</span>
              </span>
            </label>
            <input
              id="izin-tanggal-mulai"
              type="date"
              required
              value={tanggalMulai}
              onChange={(e) => handleTanggalMulaiChange(e.target.value)}
              className="w-full max-w-full min-w-0 block box-border h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-600 text-xs sm:text-sm font-medium text-slate-800 outline-none"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="izin-tanggal-selesai"
              className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-sky-600" />
              <span>
                Tanggal Selesai <span className="text-rose-500">*</span>
              </span>
            </label>
            <input
              id="izin-tanggal-selesai"
              type="date"
              required
              min={tanggalMulai || undefined}
              value={tanggalSelesai}
              onChange={(e) => setTanggalSelesai(e.target.value)}
              className="w-full max-w-full min-w-0 block box-border h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-600 text-xs sm:text-sm font-medium text-slate-800 outline-none"
            />
          </div>
        </div>

        {/* Alasan */}
        <div className="space-y-1.5">
          <label htmlFor="izin-alasan" className="text-xs font-bold text-slate-700 block">
            Alasan / Keterangan <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="izin-alasan"
            rows={3}
            required
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            placeholder="Jelaskan keperluan izin, cuti, atau kondisi sakit secara singkat dan jelas..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-600 text-xs sm:text-sm text-slate-800 outline-none resize-y"
          />
        </div>

        {/* Pengganti Sementara */}
        <div className="space-y-1.5">
          <label
            htmlFor="izin-pengganti"
            className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
          >
            <UserCheck className="w-3.5 h-3.5 text-sky-600" />
            <span>Pengganti Sementara / Plh (Opsional)</span>
          </label>
          <input
            id="izin-pengganti"
            type="text"
            value={penggantiSementara}
            onChange={(e) => setPenggantiSementara(e.target.value)}
            placeholder="Contoh: Kepling Lingkungan sebelah / Sekretaris Lingkungan"
            className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-sky-600 text-xs sm:text-sm text-slate-800 outline-none"
          />
        </div>

        {/* Lampiran Foto / Surat Pendukung */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700">
              Lampiran Surat / Foto Bukti (Opsional)
            </label>
            <span className="text-[11px] text-slate-400">
              Bisa unggah atau tempel (Ctrl+V) · Otomatis WebP &lt; 120 KB
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          {lampiranFoto ? (
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center gap-3">
              <img
                src={lampiranFoto}
                alt="Pratinjau lampiran izin"
                className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0 cursor-pointer"
                onClick={() =>
                  setPreviewPhoto({
                    src: lampiranFoto,
                    title: 'Pratinjau Lampiran Permohonan Izin',
                  })
                }
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-bold text-slate-800 truncate">
                  Lampiran siap dikirim
                </p>
                <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10.5px] font-bold text-emerald-700">
                  Terkompres: {lampiranSizeKb} KB
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isCompressing || isSubmitting}
                  className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Ganti
                </button>
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  disabled={isCompressing || isSubmitting}
                  className="h-8 w-8 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 flex items-center justify-center cursor-pointer"
                  title="Hapus lampiran"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isCompressing || isSubmitting}
              className="w-full py-4 px-4 rounded-xl border-2 border-dashed border-slate-200 hover:border-sky-400 hover:bg-sky-50/40 transition-colors flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer disabled:opacity-60"
            >
              {isCompressing ? (
                <>
                  <Loader2 className="w-5 h-5 text-sky-600 animate-spin" />
                  <span className="text-xs font-semibold text-slate-600">
                    Mengompres lampiran...
                  </span>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5 text-slate-400" />
                  <span className="text-xs font-bold text-slate-700">
                    Unggah Foto Surat Keterangan / Bukti Dokter
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Opsional · Klik pilih file atau tekan Ctrl+V
                  </span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Submit */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
          <button
            type="submit"
            disabled={isSubmitting || isCompressing}
            className="w-full sm:w-auto h-11 px-6 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Mengirim Pengajuan...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Ajukan Izin</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Riwayat Pengajuan Kepling */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Riwayat Pengajuan Izin Saya
            </h3>
            <p className="text-xs text-slate-500">
              Pantau status persetujuan dari Lurah Mangga
            </p>
          </div>
          <button
            type="button"
            onClick={loadHistory}
            disabled={isLoadingHistory}
            className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {isLoadingHistory ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
            <span>Memuat riwayat pengajuan...</span>
          </div>
        ) : historyList.length === 0 ? (
          <div className="py-8 px-4 rounded-xl bg-slate-50 border border-slate-200/80 text-center text-xs text-slate-500">
            Belum ada riwayat pengajuan izin untuk {lingkunganLabel}.
          </div>
        ) : (
          <div className="space-y-3">
            {historyList.map((item) => {
              const statusStyle =
                item.status === 'Disetujui'
                  ? 'bg-sky-100 text-sky-800 border-sky-200'
                  : item.status === 'Ditolak'
                  ? 'bg-rose-100 text-rose-700 border-rose-200'
                  : 'bg-amber-100 text-amber-800 border-amber-200';
              const StatusIcon =
                item.status === 'Disetujui'
                  ? CheckCircle2
                  : item.status === 'Ditolak'
                  ? XCircle
                  : Clock;

              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[10.5px] font-bold">
                        {item.jenisIzin}
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        {formatTanggalIndonesia(item.tanggalMulai)}
                        {item.tanggalSelesai && item.tanggalSelesai !== item.tanggalMulai
                          ? ` s.d. ${formatTanggalIndonesia(item.tanggalSelesai)}`
                          : ''}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${statusStyle}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" />
                      <span>{item.status}</span>
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">{item.alasan}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {item.penggantiSementara && (
                        <span>
                          Pengganti:{' '}
                          <strong className="text-slate-700">{item.penggantiSementara}</strong>
                        </span>
                      )}
                      {item.catatanLurah && (
                        <span className="text-sky-800">
                          Catatan Lurah: <strong>{item.catatanLurah}</strong>
                        </span>
                      )}
                    </div>

                    {item.lampiranFoto && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewPhoto({
                            src: item.lampiranFoto,
                            title: `Lampiran ${item.jenisIzin} (${item.tanggalMulai})`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lihat Lampiran</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Pratinjau Lampiran */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {previewPhoto.title}
              </p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 flex items-center justify-center">
              <img
                src={previewPhoto.src}
                alt={previewPhoto.title}
                className="max-h-[70vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
