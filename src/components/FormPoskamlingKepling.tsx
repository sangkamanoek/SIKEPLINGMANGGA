import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  Shield,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Camera,
  Trash2,
  RefreshCw,
  Send,
  FileText,
  Eye,
  X,
  Archive,
} from 'lucide-react';
import {
  LaporanPoskamlingItem,
  StatusKondisiPoskamling,
  UserAccount,
} from '../types';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from '../lib/firebase';
import {
  POSKAMLING_COLLECTION,
  buildPoskamlingDocId,
  compressPoskamlingPhotoToWebp,
  estimateBase64Kb,
  formatWaktuWib,
  savePoskamlingReport,
} from '../lib/poskamlingService';
import {
  extractNomorLingkungan,
  formatTanggalIndonesia,
  getTodayLocalIso,
} from '../lib/formatter';
import { ROMAN_NUMERALS } from '../data/keplingList';

interface FormPoskamlingKeplingProps {
  activeAccount: UserAccount;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
  onNavigateToRiwayat?: () => void;
}

const getYesterdayLocalIso = (): string => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getTodayLocalIso(d);
};

// Stale-while-revalidate in-memory & localStorage caches (keyed by lingkungan, tanggal & tahun)
const docMemCache = new Map<string, LaporanPoskamlingItem | null>();
const historyMemCache = new Map<string, LaporanPoskamlingItem[]>();
const DOC_CACHE_PREFIX = 'simangga_poskamling_doc_v1_';
const HIST_CACHE_PREFIX = 'simangga_poskamling_hist_v1_';
const FORM_FETCH_TIMEOUT_MS = 12000;

const normalizeDocRecord = (
  id: string,
  raw: Record<string, any>
): LaporanPoskamlingItem => {
  const tanggal = typeof raw.tanggal === 'string' ? raw.tanggal.trim() : '';
  const bulan =
    typeof raw.bulan === 'string' && raw.bulan.trim().length >= 7
      ? raw.bulan.trim().slice(0, 7)
      : tanggal.slice(0, 7);
  const lingkungan = Math.max(1, Math.min(24, Number(raw.lingkungan) || 1));
  const diinputOleh =
    typeof raw.diinputOleh === 'string' && raw.diinputOleh.trim()
      ? raw.diinputOleh.trim()
      : '';
  return {
    id,
    tanggal,
    bulan,
    lingkungan,
    namaKepling: typeof raw.namaKepling === 'string' ? raw.namaKepling : '',
    jamRonda: typeof raw.jamRonda === 'string' ? raw.jamRonda : '',
    catatan: typeof raw.catatan === 'string' ? raw.catatan : '',
    statusKondisi:
      raw.statusKondisi === 'Ada Catatan'
        ? 'Ada Catatan'
        : 'Terlaksana, Aman & Kondusif',
    foto: typeof raw.foto === 'string' ? raw.foto : '',
    waktuKirim: typeof raw.waktuKirim === 'string' ? raw.waktuKirim : '',
    ...(diinputOleh ? { diinputOleh } : {}),
  };
};

const withTimeout = <T,>(promise: Promise<T>, ms = FORM_FETCH_TIMEOUT_MS): Promise<T> => {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Permintaan data melewati batas waktu. Silakan coba lagi.'));
    }, ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
};

const readDocCache = (
  key: string
): { hit: boolean; value: LaporanPoskamlingItem | null } => {
  if (docMemCache.has(key)) {
    return { hit: true, value: docMemCache.get(key) ?? null };
  }
  try {
    const raw = localStorage.getItem(`${DOC_CACHE_PREFIX}${key}`);
    if (raw === null) return { hit: false, value: null };
    const parsed = JSON.parse(raw);
    const val = parsed && typeof parsed === 'object' ? (parsed as LaporanPoskamlingItem) : null;
    docMemCache.set(key, val);
    return { hit: true, value: val };
  } catch {
    return { hit: false, value: null };
  }
};

const writeDocCache = (key: string, value: LaporanPoskamlingItem | null) => {
  docMemCache.set(key, value);
  try {
    localStorage.setItem(`${DOC_CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    try {
      const compact = value ? { ...value, foto: '' } : null;
      localStorage.setItem(`${DOC_CACHE_PREFIX}${key}`, JSON.stringify(compact));
    } catch {
      // Abaikan jika storage penuh
    }
  }
};

const readHistoryCache = (key: string): LaporanPoskamlingItem[] | null => {
  if (historyMemCache.has(key)) {
    return historyMemCache.get(key) || [];
  }
  try {
    const raw = localStorage.getItem(`${HIST_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      historyMemCache.set(key, parsed);
      return parsed;
    }
  } catch {
    // Abaikan jika rusak
  }
  return null;
};

const writeHistoryCache = (key: string, items: LaporanPoskamlingItem[]) => {
  historyMemCache.set(key, items);
  try {
    localStorage.setItem(`${HIST_CACHE_PREFIX}${key}`, JSON.stringify(items));
  } catch {
    try {
      const compact = items.map((it) => ({ ...it, foto: '' }));
      localStorage.setItem(`${HIST_CACHE_PREFIX}${key}`, JSON.stringify(compact));
    } catch {
      // Abaikan jika storage penuh
    }
  }
};

export const FormPoskamlingKepling: React.FC<FormPoskamlingKeplingProps> = ({
  activeAccount,
  onShowToast,
  onNavigateToRiwayat,
}) => {
  const hariIni = useMemo(() => getTodayLocalIso(), []);
  const kemarin = useMemo(() => getYesterdayLocalIso(), []);
  const currentYear = hariIni.slice(0, 4);

  const nomorLingkungan = useMemo(() => {
    return (
      activeAccount.nomorLingkungan ||
      extractNomorLingkungan(activeAccount.lingkungan) ||
      extractNomorLingkungan(activeAccount.id) ||
      1
    );
  }, [activeAccount]);

  const romanLingkungan = ROMAN_NUMERALS[nomorLingkungan - 1] || String(nomorLingkungan);
  const historyCacheKey = `lk${nomorLingkungan}_${currentYear}`;

  const [tanggal, setTanggal] = useState<string>(hariIni);
  const [jamRonda, setJamRonda] = useState<string>('');
  const [statusKondisi, setStatusKondisi] = useState<StatusKondisiPoskamling>(
    'Terlaksana, Aman & Kondusif'
  );
  const [catatan, setCatatan] = useState<string>('');
  const [foto, setFoto] = useState<string>('');
  const [fotoSizeKb, setFotoSizeKb] = useState<number>(0);

  const [existingReport, setExistingReport] = useState<LaporanPoskamlingItem | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(false);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  const initialHistoryCache = useMemo(
    () => readHistoryCache(historyCacheKey),
    [historyCacheKey]
  );
  const [recentReports, setRecentReports] = useState<LaporanPoskamlingItem[]>(
    () => initialHistoryCache ?? []
  );
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(
    () => initialHistoryCache === null
  );
  const [historyErrorMsg, setHistoryErrorMsg] = useState<string>('');
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docReqSeqRef = useRef<number>(0);
  const historyReqSeqRef = useRef<number>(0);

  const applyDocToForm = useCallback((found: LaporanPoskamlingItem | null) => {
    setExistingReport(found);
    if (found) {
      setJamRonda(found.jamRonda || '');
      setStatusKondisi(
        found.statusKondisi === 'Ada Catatan'
          ? 'Ada Catatan'
          : 'Terlaksana, Aman & Kondusif'
      );
      setCatatan(found.catatan || '');
      setFoto(found.foto || '');
      setFotoSizeKb(found.foto ? estimateBase64Kb(found.foto) : 0);
    } else {
      setJamRonda('');
      setStatusKondisi('Terlaksana, Aman & Kondusif');
      setCatatan('');
      setFoto('');
      setFotoSizeKb(0);
    }
  }, []);

  const loadExistingForDate = useCallback(
    async (targetDate: string, forceSpinner = false) => {
      if (!targetDate) return;
      const reqId = ++docReqSeqRef.current;
      const docKey = `lk${nomorLingkungan}_${targetDate}`;
      const cached = readDocCache(docKey);

      // Fallback cek dari cache riwayat jika dokumen per tanggal belum tersimpan terpisah
      const cachedHist = readHistoryCache(`lk${nomorLingkungan}_${targetDate.slice(0, 4)}`);
      const fromHist = cachedHist?.find((it) => it.tanggal === targetDate) ?? null;

      if (cached.hit && !forceSpinner) {
        applyDocToForm(cached.value);
        setIsLoadingDoc(false);
      } else if (fromHist && !forceSpinner) {
        applyDocToForm(fromHist);
        setIsLoadingDoc(false);
      } else {
        setIsLoadingDoc(true);
      }

      setErrorMsg('');
      setSuccessMsg('');

      try {
        if (!db) {
          throw new Error('Koneksi database belum siap.');
        }
        if (isFirestoreQuotaCooldownActive()) {
          throw new Error('Batas penggunaan harian sementara tercapai. Silakan coba lagi nanti.');
        }
        const docId = buildPoskamlingDocId(targetDate, nomorLingkungan);
        const snap = await withTimeout(getDoc(doc(db, POSKAMLING_COLLECTION, docId)));
        const found = snap.exists()
          ? normalizeDocRecord(snap.id, snap.data() as Record<string, any>)
          : null;

        writeDocCache(docKey, found);
        if (reqId === docReqSeqRef.current) {
          applyDocToForm(found);
        }
      } catch (err: any) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        if (reqId === docReqSeqRef.current) {
          setErrorMsg(
            err?.message || 'Gagal memuat data laporan untuk tanggal terpilih.'
          );
        }
      } finally {
        if (reqId === docReqSeqRef.current) {
          setIsLoadingDoc(false);
        }
      }
    },
    [nomorLingkungan, applyDocToForm]
  );

  const loadRecentHistory = useCallback(
    async (forceSpinner = false) => {
      const reqId = ++historyReqSeqRef.current;
      const cached = readHistoryCache(historyCacheKey);

      if (cached !== null && !forceSpinner) {
        setRecentReports(cached);
        setIsLoadingHistory(false);
      } else {
        setIsLoadingHistory(true);
      }
      setHistoryErrorMsg('');

      try {
        if (!db) {
          throw new Error('Koneksi database belum siap.');
        }
        if (isFirestoreQuotaCooldownActive()) {
          throw new Error('Batas penggunaan harian sementara tercapai. Silakan coba lagi nanti.');
        }
        const safeLk = Math.max(1, Math.min(24, Math.floor(Number(nomorLingkungan))));
        // Single-field where query + sort di client (tanpa composite index)
        const q = query(
          collection(db, POSKAMLING_COLLECTION),
          where('lingkungan', '==', safeLk)
        );
        const snap = await withTimeout(getDocs(q));
        const list: LaporanPoskamlingItem[] = [];
        snap.forEach((docSnap) => {
          list.push(normalizeDocRecord(docSnap.id, docSnap.data() as Record<string, any>));
        });
        const sortedTop = list
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
          .slice(0, 7);

        writeHistoryCache(historyCacheKey, sortedTop);
        if (reqId === historyReqSeqRef.current) {
          setRecentReports(sortedTop);
        }
      } catch (err: any) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted(err);
        }
        if (reqId === historyReqSeqRef.current) {
          setHistoryErrorMsg(
            err?.message || 'Gagal memuat riwayat Poskamling terbaru.'
          );
        }
      } finally {
        if (reqId === historyReqSeqRef.current) {
          setIsLoadingHistory(false);
        }
      }
    },
    [nomorLingkungan, historyCacheKey]
  );

  useEffect(() => {
    loadExistingForDate(tanggal);
  }, [tanggal, loadExistingForDate]);

  useEffect(() => {
    loadRecentHistory();
  }, [loadRecentHistory]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('File yang dipilih harus berupa gambar (JPG, PNG, atau WebP).');
      return;
    }

    setIsCompressing(true);
    setErrorMsg('');
    try {
      const result = await compressPoskamlingPhotoToWebp(file, 115);
      setFoto(result.dataUrl);
      setFotoSizeKb(result.sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengompres foto. Silakan pilih foto lain.');
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemovePhoto = () => {
    setFoto('');
    setFotoSizeKb(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isCompressing) return;

    if (!tanggal || tanggal > hariIni) {
      setErrorMsg('Tanggal laporan tidak boleh melebihi hari ini.');
      return;
    }

    setIsSaving(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const saved = await savePoskamlingReport({
        tanggal,
        lingkungan: nomorLingkungan,
        namaKepling: activeAccount.nama || `Kepala Lingkungan ${romanLingkungan}`,
        jamRonda: jamRonda.trim(),
        catatan: catatan.trim(),
        statusKondisi,
        foto: foto || '',
      });

      setExistingReport(saved);
      writeDocCache(`lk${nomorLingkungan}_${tanggal}`, saved);
      const msg = existingReport
        ? `Laporan Poskamling tanggal ${formatTanggalIndonesia(tanggal)} berhasil diperbarui.`
        : `Laporan Poskamling tanggal ${formatTanggalIndonesia(tanggal)} berhasil dikirim.`;
      setSuccessMsg(msg);
      onShowToast?.(msg, 'success');

      // Perbarui daftar riwayat singkat & cache SWR di bawah formulir
      setRecentReports((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        const nextList = [saved, ...filtered]
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
          .slice(0, 7);
        writeHistoryCache(historyCacheKey, nextList);
        return nextList;
      });
    } catch (err: any) {
      const errText = err?.message || 'Gagal menyimpan laporan Poskamling. Silakan coba lagi.';
      setErrorMsg(errText);
      onShowToast?.(errText, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-20 md:pb-8">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#059669] shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-snug">
                Laporan Poskamling Harian
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Lingkungan {romanLingkungan} · {activeAccount.nama}
              </p>
            </div>
          </div>

          {existingReport ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Sudah Lapor</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold shrink-0">
              <Clock className="w-3.5 h-3.5" />
              <span>Belum Lapor</span>
            </span>
          )}
        </div>

        {existingReport && (
          <div className="mt-3 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-2">
            <span>
              Laporan tanggal <strong>{formatTanggalIndonesia(existingReport.tanggal)}</strong> tercatat pukul{' '}
              <strong>{formatWaktuWib(existingReport.waktuKirim)}</strong>.
            </span>
            <span className="text-[11px] text-emerald-700 font-medium">
              Anda tetap dapat memperbarui data di bawah.
            </span>
          </div>
        )}
      </div>

      {/* Form Card */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4"
      >
        {isLoadingDoc && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#059669]" />
            <span>Memuat data layanan...</span>
          </div>
        )}

        {errorMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => loadExistingForDate(tanggal, true)}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-100 border border-rose-300 text-rose-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Coba Lagi</span>
            </button>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* 1. Tanggal Laporan */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="poskamling-tanggal"
              className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-[#059669]" />
              <span>Tanggal Ronda / Poskamling</span>
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTanggal(hariIni)}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  tanggal === hariIni
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setTanggal(kemarin)}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  tanggal === kemarin
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Kemarin
              </button>
            </div>
          </div>

          <input
            id="poskamling-tanggal"
            type="date"
            max={hariIni}
            value={tanggal}
            onChange={(e) => {
              if (e.target.value) setTanggal(e.target.value);
            }}
            required
            className="w-full max-w-full min-w-0 block box-border h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/20 text-sm font-medium text-slate-800 outline-none transition-all"
          />
          <p className="text-[11px] text-slate-500">
            Pilih tanggal kemarin jika melapor lewat pukul 00.00 WIB.
          </p>
        </div>

        {/* 2. Jam Ronda */}
        <div className="space-y-1.5">
          <label
            htmlFor="poskamling-jam"
            className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
          >
            <Clock className="w-3.5 h-3.5 text-[#059669]" />
            <span>Jam Ronda (Opsional)</span>
          </label>
          <input
            id="poskamling-jam"
            type="text"
            value={jamRonda}
            onChange={(e) => setJamRonda(e.target.value)}
            placeholder="Contoh: 21.00 - 03.00 WIB"
            maxLength={60}
            className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/20 text-sm text-slate-800 outline-none transition-all"
          />
        </div>

        {/* 3. Status Kondisi */}
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-slate-700 block">Status Kondisi Keamanan</span>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setStatusKondisi('Terlaksana, Aman & Kondusif')}
              className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 text-center leading-tight transition-all cursor-pointer ${
                statusKondisi !== 'Ada Catatan'
                  ? 'bg-emerald-50 border-[#059669] text-[#059669] shadow-2xs ring-2 ring-emerald-500/15'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Terlaksana, Aman &amp; Kondusif</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusKondisi('Ada Catatan')}
              className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                statusKondisi === 'Ada Catatan'
                  ? 'bg-amber-50 border-amber-500 text-amber-800 shadow-2xs ring-2 ring-amber-500/15'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Ada Catatan</span>
            </button>
          </div>
        </div>

        {/* 4. Catatan Singkat */}
        <div className="space-y-1.5">
          <label
            htmlFor="poskamling-catatan"
            className="text-xs font-bold text-slate-700 flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-[#059669]" />
            <span>Catatan Singkat (Opsional)</span>
          </label>
          <textarea
            id="poskamling-catatan"
            rows={3}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            placeholder="Contoh: Patroli keliling aman, 4 warga aktif berjaga di pos ronda."
            maxLength={500}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/20 text-sm text-slate-800 outline-none transition-all resize-y"
          />
        </div>

        {/* 5. Upload Foto WebP */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-[#059669]" />
              <span>Foto Dokumentasi Poskamling</span>
            </span>
            <span className="text-[11px] text-slate-500">Otomatis kompres WebP &lt; 120 KB</span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoChange}
            className="hidden"
          />

          {!foto ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isCompressing}
              className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-slate-200 hover:border-[#059669] bg-slate-50/70 hover:bg-emerald-50/40 flex flex-col items-center justify-center gap-2 text-slate-600 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isCompressing ? (
                <>
                  <RefreshCw className="w-6 h-6 text-[#059669] animate-spin" />
                  <span className="text-xs font-semibold text-slate-700">
                    Mengompres foto ke WebP...
                  </span>
                </>
              ) : (
                <>
                  <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#059669]">
                    <Camera className="w-5 h-5" />
                  </div>
                  <div className="text-center">
                    <p className="text-xs font-bold text-slate-800">
                      Ambil Foto atau Pilih dari Galeri
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Format JPG / PNG / WebP · Ringan &amp; cepat diunggah
                    </p>
                  </div>
                </>
              )}
            </button>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2.5">
              <div className="relative rounded-lg overflow-hidden bg-slate-900/5 max-h-64 flex items-center justify-center">
                <img
                  src={foto}
                  alt="Pratinjau foto Poskamling"
                  className="w-full max-h-64 object-contain cursor-pointer"
                  onClick={() => setPreviewPhotoUrl(foto)}
                />
                <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-semibold">
                  {foto.startsWith('data:image/webp') ? 'WebP' : 'Teroptimalisasi'} · {fotoSizeKb} KB
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isCompressing}
                  className="flex-1 h-9 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#059669]" />
                  <span>Ganti Foto</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="h-9 px-3 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-xs font-semibold text-rose-700 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Submit Button */}
        <div className="pt-1">
          <button
            type="submit"
            disabled={isSaving || isCompressing || isLoadingDoc}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-bold shadow-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Menyimpan data...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{existingReport ? 'Perbarui Laporan' : 'Kirim Laporan Poskamling'}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Recent Poskamling History Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Riwayat Poskamling Terbaru</h3>
            <p className="text-[11px] text-slate-500">
              Ketuk tanggal untuk melihat atau memperbarui laporan.
            </p>
          </div>
          {onNavigateToRiwayat && (
            <button
              type="button"
              onClick={onNavigateToRiwayat}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Arsip Harian</span>
            </button>
          )}
        </div>

        {isLoadingHistory ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <RefreshCw className="w-4 h-4 animate-spin text-[#059669]" />
            <span>Memuat data layanan...</span>
          </div>
        ) : historyErrorMsg && recentReports.length === 0 ? (
          <div className="py-6 px-4 text-center space-y-2.5 bg-rose-50/70 rounded-xl border border-rose-200">
            <p className="text-xs font-semibold text-rose-700">{historyErrorMsg}</p>
            <button
              type="button"
              onClick={() => loadRecentHistory(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : recentReports.length === 0 ? (
          <div className="py-6 px-4 text-center space-y-2.5 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            <p className="text-xs text-slate-500">
              Belum ada laporan Poskamling yang tercatat untuk Lingkungan {romanLingkungan}.
            </p>
            <button
              type="button"
              onClick={() => loadRecentHistory(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
            {recentReports.map((item) => {
              const isSelected = item.tanggal === tanggal;
              return (
                <div
                  key={item.id}
                  onClick={() => setTanggal(item.tanggal)}
                  className={`p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isSelected ? 'bg-emerald-50/70' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        {formatTanggalIndonesia(item.tanggal)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.statusKondisi === 'Ada Catatan'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {item.statusKondisi === 'Ada Catatan'
                          ? 'Ada Catatan'
                          : 'Terlaksana, Aman & Kondusif'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Kirim {formatWaktuWib(item.waktuKirim)}
                      {item.jamRonda ? ` · Ronda ${item.jamRonda}` : ''}
                      {item.catatan ? ` · ${item.catatan}` : ''}
                    </p>
                  </div>

                  {item.foto ? (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setPreviewPhotoUrl(item.foto);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[#059669] text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer hover:bg-emerald-100"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Foto</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400 shrink-0">Edit</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lightbox Preview Foto */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Foto Dokumentasi Poskamling</span>
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-50 flex items-center justify-center">
              <img
                src={previewPhotoUrl}
                alt="Dokumentasi Poskamling"
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
