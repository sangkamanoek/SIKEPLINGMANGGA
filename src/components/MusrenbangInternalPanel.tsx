/**
 * MusrenbangInternalPanel.tsx
 * Panel Pengelolaan Usulan Musrenbang Kelurahan Mangga Tahun 2027
 * khusus Aparatur Kelurahan & Superadmin di Dashboard Pelayanan Publik:
 * - Rekap Usulan + KPI + Filter Lingkungan (I-XXIV) & Urgensi
 * - Arsip Otomatis PDF & Word (.docx) ke Folder Google Drive tujuan
 *   (https://drive.google.com/drive/folders/1I2p49JTO87qYlVUe7XOuizSUknm-6Ldr)
 * - Ekspor CSV, Cetak Resmi, Unduh PDF/DOCX, & Hapus (dengan modal konfirmasi)
 * - Tab Privat: Tautan Google Sheets (Webhook Apps Script) tersembunyi dari warga publik
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Download,
  Printer,
  Trash2,
  MapPin,
  ExternalLink,
  UploadCloud,
  FolderOpen,
  FileText,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Loader2,
  Link2,
  TableProperties,
  Copy,
  Check,
  X,
  Image as ImageIcon,
  Send,
  Lock,
  Unlock,
  Share2,
  MessageCircle,
} from 'lucide-react';
import {
  MusrenbangSheetsConfig,
  UserAccount,
  UsulanMusrenbangItem,
} from '../types';
import {
  APPS_SCRIPT_TEMPLATE_CODE,
  DEFAULT_MUSRENBANG_LOCK_MESSAGE,
  LINGKUNGAN_ROMAWI_LIST,
  MusrenbangLockStatus,
  buildGoogleMapsLink,
  clearMusrenbangSheetsConfig,
  deleteMusrenbangItem,
  exportMusrenbangToCsv,
  fetchAllMusrenbangItems,
  fetchMusrenbangLockStatus,
  fetchMusrenbangSheetsConfig,
  getMusrenbangItems,
  getMusrenbangLockStatus,
  getMusrenbangSheetsConfig,
  getPublicMusrenbangShareUrl,
  getMusrenbangWhatsAppMessage,
  getMusrenbangWhatsAppShareUrl,
  copyTextWithFallback,
  printMusrenbangRekap,
  saveMusrenbangSheetsConfig,
  setMusrenbangLockStatus,
  subscribeMusrenbangLockStatus,
  syncMusrenbangItemViaServerOrClient,
  testMusrenbangWebhook,
} from '../lib/musrenbangService';
import {
  archiveMusrenbangItemToDrive,
  archiveMusrenbangRekapToDrive,
  generateMusrenbangItemDocxBlob,
  generateMusrenbangItemPdfBlob,
} from '../lib/musrenbangDriveService';
import { SURAT_PRINT_DRIVE_FOLDER_URL } from '../lib/driveService';
import { triggerBlobDownload } from '../lib/suratDriveArchiveService';
import {
  googleSignIn,
  initGoogleAuth,
  subscribeGoogleAuthState,
} from '../lib/googleAuthService';

interface MusrenbangInternalPanelProps {
  isSuperAdmin: boolean;
  isKepling: boolean;
  keplingNomorLingkungan?: number;
  needsGoogleAuth?: boolean;
  activeAccount?: UserAccount;
}

type InternalSubTab = 'rekap' | 'sheets';

const ROMAN_BY_NUMBER = LINGKUNGAN_ROMAWI_LIST;

export const MusrenbangInternalPanel: React.FC<MusrenbangInternalPanelProps> = ({
  isSuperAdmin,
  isKepling,
  keplingNomorLingkungan,
  needsGoogleAuth: needsGoogleAuthProp,
  activeAccount,
}) => {
  const [subTab, setSubTab] = useState<InternalSubTab>('rekap');
  const [items, setItems] = useState<UsulanMusrenbangItem[]>(() => getMusrenbangItems());
  const [isLoading, setIsLoading] = useState(false);
  const [internalNeedsGoogleAuth, setInternalNeedsGoogleAuth] = useState<boolean>(true);
  const needsGoogleAuth =
    typeof needsGoogleAuthProp === 'boolean' ? needsGoogleAuthProp : internalNeedsGoogleAuth;
  const [lockStatus, setLockStatus] = useState<MusrenbangLockStatus>(() =>
    getMusrenbangLockStatus()
  );
  const [isLockModalOpen, setIsLockModalOpen] = useState(false);
  const [lockMessageInput, setLockMessageInput] = useState(
    () => getMusrenbangLockStatus().lockMessage || DEFAULT_MUSRENBANG_LOCK_MESSAGE
  );
  const [isSavingLock, setIsSavingLock] = useState(false);

  // Filter state
  const defaultKeplingLingkungan =
    isKepling && keplingNomorLingkungan && ROMAN_BY_NUMBER[keplingNomorLingkungan - 1]
      ? ROMAN_BY_NUMBER[keplingNomorLingkungan - 1]
      : 'all';
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLingkungan, setFilterLingkungan] = useState<string>(defaultKeplingLingkungan);
  const [filterUrgensi, setFilterUrgensi] = useState<string>('all');

  // Drive upload & toast state
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [isArchivingRekap, setIsArchivingRekap] = useState(false);
  const [resendingItemId, setResendingItemId] = useState<string | null>(null);
  const [noticeToast, setNoticeToast] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
    pdfUrl?: string;
    docxUrl?: string;
  } | null>(null);

  // Modals
  const [deleteTarget, setDeleteTarget] = useState<UsulanMusrenbangItem | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; caption: string } | null>(null);
  const [confirmClearWebhook, setConfirmClearWebhook] = useState(false);

  // Webhook Google Sheets Config (Khusus Superadmin/Admin)
  const [sheetsConfig, setSheetsConfig] = useState<MusrenbangSheetsConfig>(() =>
    getMusrenbangSheetsConfig()
  );
  const [webhookInput, setWebhookInput] = useState(sheetsConfig.webhookUrl);
  const [spreadsheetUrlInput, setSpreadsheetUrlInput] = useState(
    sheetsConfig.spreadsheetUrl || ''
  );
  const [sheetsStatusMsg, setSheetsStatusMsg] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isTestingWebhook, setIsTestingWebhook] = useState(false);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedPublicLink, setCopiedPublicLink] = useState<'url' | 'wa' | null>(null);

  const publicMusrenbangUrl = getPublicMusrenbangShareUrl();
  const publicMusrenbangWaUrl = getMusrenbangWhatsAppShareUrl(publicMusrenbangUrl);

  const handleCopyPublicLink = async (mode: 'url' | 'wa') => {
    const textToCopy =
      mode === 'url'
        ? publicMusrenbangUrl
        : getMusrenbangWhatsAppMessage(publicMusrenbangUrl);
    const ok = await copyTextWithFallback(textToCopy);
    if (ok) {
      setCopiedPublicLink(mode);
      setTimeout(() => setCopiedPublicLink(null), 2500);
      setNoticeToast({
        type: 'success',
        text: mode === 'url' ? 'Tautan publik Musrenbang 2027 berhasil disalin.' : 'Pesan WhatsApp undangan Musrenbang 2027 berhasil disalin.',
      });
    } else {
      setNoticeToast({
        type: 'info',
        text: 'Browser membatasi salin otomatis. Silakan sorot dan salin tautan pada kotak di atas secara manual.',
      });
    }
  };

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [loadedItems, loadedCfg, loadedLock] = await Promise.all([
        fetchAllMusrenbangItems(),
        fetchMusrenbangSheetsConfig(),
        fetchMusrenbangLockStatus(),
      ]);
      setItems(loadedItems);
      setSheetsConfig(loadedCfg);
      setWebhookInput(loadedCfg.webhookUrl);
      setSpreadsheetUrlInput(loadedCfg.spreadsheetUrl || '');
      setLockStatus(loadedLock);
      setLockMessageInput(loadedLock.lockMessage || DEFAULT_MUSRENBANG_LOCK_MESSAGE);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    initGoogleAuth();
    const unsubAuth = subscribeGoogleAuthState(({ needsAuth }) => {
      setInternalNeedsGoogleAuth(needsAuth);
    });
    const unsubLock = subscribeMusrenbangLockStatus((st) => {
      setLockStatus(st);
    });
    loadData();
    return () => {
      unsubAuth();
      unsubLock();
    };
  }, []);

  const handleToggleLockConfirm = async () => {
    setIsSavingLock(true);
    try {
      const targetLocked = !lockStatus.isLocked;
      const updated = await setMusrenbangLockStatus({
        isLocked: targetLocked,
        lockMessage: lockMessageInput,
        lockedBy: activeAccount?.nama || activeAccount?.jabatan || 'Super Admin',
      });
      setLockStatus(updated);
      setIsLockModalOpen(false);
      setNoticeToast({
        type: targetLocked ? 'info' : 'success',
        text: targetLocked
          ? 'Usulan Musrenbang 2027 berhasil DIKUNCI. Warga tidak dapat lagi mengirim usulan baru.'
          : 'Kunci Musrenbang 2027 DIBUKA kembali. Warga dapat mengajukan usulan baru.',
      });
    } finally {
      setIsSavingLock(false);
    }
  };

  const scopedItems = useMemo(() => {
    if (isKepling && keplingNomorLingkungan && ROMAN_BY_NUMBER[keplingNomorLingkungan - 1]) {
      const targetLk = ROMAN_BY_NUMBER[keplingNomorLingkungan - 1];
      return items.filter((i) => i.lingkungan === targetLk);
    }
    return items;
  }, [items, isKepling, keplingNomorLingkungan]);

  const kpiStats = useMemo(() => {
    const total = scopedItems.length;
    const sangatMendesak = scopedItems.filter(
      (i) => i.tingkatUrgensi === 'Sangat Mendesak'
    ).length;
    const uniqueLingkungan = new Set(scopedItems.map((i) => i.lingkungan).filter(Boolean));
    return {
      total,
      sangatMendesak,
      lingkunganTerwakili: uniqueLingkungan.size,
    };
  }, [scopedItems]);

  const filteredItems = useMemo(() => {
    const kw = searchQuery.trim().toLowerCase();
    return scopedItems.filter((item) => {
      if (filterLingkungan !== 'all' && item.lingkungan !== filterLingkungan) return false;
      if (filterUrgensi !== 'all' && item.tingkatUrgensi !== filterUrgensi) return false;
      if (kw) {
        const haystack = [
          item.id,
          item.namaPengusul,
          item.judulUsulan,
          item.lokasiSpesifik,
          item.bidangUsulan,
          item.lingkungan,
          item.permasalahan,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [scopedItems, searchQuery, filterLingkungan, filterUrgensi]);

  const ensureGoogleSignedIn = async (): Promise<boolean> => {
    if (!needsGoogleAuth) return true;
    try {
      await googleSignIn();
      return true;
    } catch (err: any) {
      setNoticeToast({
        type: 'error',
        text: err?.message || 'Masuk dengan Google dibatalkan atau gagal.',
      });
      return false;
    }
  };

  const handleArchiveSingleToDrive = async (item: UsulanMusrenbangItem) => {
    const authed = await ensureGoogleSignedIn();
    if (!authed) return;

    setUploadingItemId(item.id);
    try {
      const res = await archiveMusrenbangItemToDrive(item);
      if (res.status === 'uploaded') {
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  drivePdfUrl: res.pdfUrl,
                  driveDocxUrl: res.docxUrl,
                  driveArchivedAt: new Date().toISOString(),
                }
              : entry
          )
        );
        setNoticeToast({
          type: 'success',
          text: res.message,
          pdfUrl: res.pdfUrl,
          docxUrl: res.docxUrl,
        });
      } else {
        setNoticeToast({
          type: res.status === 'needs_auth' ? 'info' : 'error',
          text: res.message,
        });
      }
    } finally {
      setUploadingItemId(null);
    }
  };

  const handleArchiveRekapToDrive = async () => {
    if (filteredItems.length === 0) return;
    const authed = await ensureGoogleSignedIn();
    if (!authed) return;

    setIsArchivingRekap(true);
    try {
      const res = await archiveMusrenbangRekapToDrive(filteredItems);
      setNoticeToast({
        type:
          res.status === 'uploaded'
            ? 'success'
            : res.status === 'needs_auth'
            ? 'info'
            : 'error',
        text: res.message,
        pdfUrl: res.pdfUrl,
        docxUrl: res.docxUrl,
      });
    } finally {
      setIsArchivingRekap(false);
    }
  };

  const handleDownloadLocalPdf = async (item: UsulanMusrenbangItem) => {
    const blob = await generateMusrenbangItemPdfBlob(item);
    triggerBlobDownload(blob, `Musrenbang_2027_${item.id}.pdf`);
  };

  const handleDownloadLocalDocx = async (item: UsulanMusrenbangItem) => {
    const blob = await generateMusrenbangItemDocxBlob(item);
    triggerBlobDownload(blob, `Musrenbang_2027_${item.id}.docx`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    try {
      await deleteMusrenbangItem(targetId, sheetsConfig.webhookUrl);
      setItems((prev) => prev.filter((i) => i.id !== targetId));
      setNoticeToast({
        type: 'info',
        text: `Usulan ${targetId} berhasil dihapus dari Firestore.`,
      });
    } catch (err: any) {
      setNoticeToast({
        type: 'error',
        text: `Gagal menghapus usulan ${targetId}: ${err?.message || 'Error'}`,
      });
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleResendToSheets = async (item: UsulanMusrenbangItem) => {
    if (!sheetsConfig.webhookUrl.trim()) {
      setNoticeToast({
        type: 'error',
        text: 'URL Webhook belum diatur di tab "Tautan Google Sheets".',
      });
      return;
    }
    setResendingItemId(item.id);
    try {
      const res = await syncMusrenbangItemViaServerOrClient(sheetsConfig.webhookUrl, item);
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                sheetsSyncStatus: res.ok ? 'terkirim' : 'gagal',
                sheetsSyncMessage: res.message,
              }
            : entry
        )
      );
      setNoticeToast({
        type: res.ok ? 'success' : 'error',
        text: `${item.id}: ${res.message}`,
      });
    } finally {
      setResendingItemId(null);
    }
  };

  const handleSaveWebhookConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedWebhook = webhookInput.trim();
    const cleanedSheet = spreadsheetUrlInput.trim();

    if (!cleanedWebhook) {
      setSheetsStatusMsg({
        type: 'error',
        text: 'Masukkan URL Web App Google Apps Script terlebih dahulu.',
      });
      return;
    }

    if (!/^https:\/\/.+/i.test(cleanedWebhook)) {
      setSheetsStatusMsg({
        type: 'error',
        text: 'URL Webhook harus diawali https:// (contoh: https://script.google.com/macros/s/.../exec).',
      });
      return;
    }

    if (cleanedSheet && !/^https?:\/\/.+/i.test(cleanedSheet)) {
      setSheetsStatusMsg({
        type: 'error',
        text: 'Tautan Google Spreadsheet harus diawali https://.',
      });
      return;
    }

    try {
      const saved = await saveMusrenbangSheetsConfig({
        webhookUrl: cleanedWebhook,
        spreadsheetUrl: cleanedSheet,
      });
      setSheetsConfig(saved);
      setSheetsStatusMsg({
        type: 'success',
        text: 'Konfigurasi Webhook privat tersimpan di Firestore. Pengajuan baru dari HP warga otomatis dikirim ke Google Sheets.',
      });
    } catch (err: any) {
      setSheetsStatusMsg({
        type: 'error',
        text: `Gagal menyimpan konfigurasi ke Firestore: ${err?.message || 'Error'}`,
      });
    }
  };

  const handleTestWebhook = async () => {
    const cleaned = webhookInput.trim();
    if (!/^https:\/\/.+/i.test(cleaned)) {
      setSheetsStatusMsg({
        type: 'error',
        text: 'Masukkan URL Webhook HTTPS yang valid sebelum menguji koneksi.',
      });
      return;
    }
    setIsTestingWebhook(true);
    const res = await testMusrenbangWebhook(cleaned);
    setSheetsStatusMsg({
      type: res.ok ? 'success' : 'error',
      text: res.message,
    });
    setIsTestingWebhook(false);
  };

  const handleSyncAllPending = async () => {
    if (!sheetsConfig.webhookUrl.trim()) {
      setSheetsStatusMsg({
        type: 'error',
        text: 'Simpan URL Webhook terlebih dahulu sebelum menyinkronkan data.',
      });
      return;
    }
    const pending = items.filter((i) => i.sheetsSyncStatus !== 'terkirim');
    if (pending.length === 0) {
      setSheetsStatusMsg({
        type: 'info',
        text: 'Seluruh data usulan sudah berstatus terkirim ke Google Sheets.',
      });
      return;
    }

    setIsSyncingAll(true);
    let okCount = 0;
    const statusUpdates = new Map<string, { status: 'terkirim' | 'gagal'; msg: string }>();

    for (const entry of pending) {
      const res = await syncMusrenbangItemViaServerOrClient(sheetsConfig.webhookUrl, entry);
      if (res.ok) okCount++;
      statusUpdates.set(entry.id, {
        status: res.ok ? 'terkirim' : 'gagal',
        msg: res.message,
      });
    }

    setItems((prev) =>
      prev.map((entry) => {
        const upd = statusUpdates.get(entry.id);
        if (!upd) return entry;
        return {
          ...entry,
          sheetsSyncStatus: upd.status,
          sheetsSyncMessage: upd.msg,
        };
      })
    );

    setSheetsStatusMsg({
      type: okCount > 0 ? 'success' : 'error',
      text: `Sinkronisasi selesai: ${okCount} dari ${pending.length} usulan berhasil dikirim ke Google Sheets.`,
    });
    setIsSyncingAll(false);
  };

  const handleConfirmClearWebhook = async () => {
    await clearMusrenbangSheetsConfig();
    setSheetsConfig({ webhookUrl: '', spreadsheetUrl: '' });
    setWebhookInput('');
    setSpreadsheetUrlInput('');
    setConfirmClearWebhook(false);
    setSheetsStatusMsg({
      type: 'info',
      text: 'Tautan Webhook Google Sheets telah dihapus.',
    });
  };

  const handleCopyScript = () => {
    navigator.clipboard?.writeText(APPS_SCRIPT_TEMPLATE_CODE);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  };

  return (
    <div className="space-y-5">
      {/* Header Internal Musrenbang + Sub-Tab Khusus Admin */}
      <div className="bg-gradient-to-r from-emerald-800 to-teal-800 text-white rounded-3xl p-5 sm:p-6 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-200 mb-1">
            Pengelolaan Internal · Kecamatan Medan Tuntungan
          </p>
          <h2 className="text-lg sm:text-2xl font-black tracking-tight">
            Usulan Musrenbang Kelurahan Mangga Tahun 2027
          </h2>
          <p className="text-xs text-emerald-100/90 mt-1">
            Rekap usulan warga, ekspor PDF/Word ke Google Drive Kelurahan, dan pengaturan privat Webhook Google Sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan Data</span>
          </button>

          <a
            href={SURAT_PRINT_DRIVE_FOLDER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white text-emerald-950 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FolderOpen className="w-4 h-4 text-emerald-700" />
            <span>Folder Drive Hasil Usulan</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Status Penguncian Menu Khusus Musrenbang 2027 */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs ${
          lockStatus.isLocked
            ? 'bg-rose-50/90 border-rose-300 text-rose-950'
            : 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              lockStatus.isLocked
                ? 'bg-rose-600 text-white'
                : 'bg-emerald-700 text-white'
            }`}
          >
            {lockStatus.isLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
          </div>
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/80 border border-current/20">
                Menu Khusus Musrenbang 2027
              </span>
              <h3 className="text-sm font-black">
                {lockStatus.isLocked
                  ? 'Status: DIKUNCI (Musrenbang Selesai)'
                  : 'Status: TERBUKA (Warga Dapat Mengajukan Usulan)'}
              </h3>
            </div>
            <p className="text-xs opacity-90">
              {lockStatus.isLocked
                ? lockStatus.lockMessage
                : 'Setelah pelaksanaan Musrenbang selesai, Super Admin dapat mengunci formulir agar tidak ada pengajuan baru dari portal warga.'}
            </p>
            {lockStatus.isLocked && lockStatus.lockedAt && (
              <p className="text-[11px] font-mono opacity-80">
                Dikunci pada{' '}
                {new Date(lockStatus.lockedAt).toLocaleString('id-ID', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
                {lockStatus.lockedBy ? ` · Oleh ${lockStatus.lockedBy}` : ''}
              </p>
            )}
          </div>
        </div>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => {
              setLockMessageInput(lockStatus.lockMessage || DEFAULT_MUSRENBANG_LOCK_MESSAGE);
              setIsLockModalOpen(true);
            }}
            className={`min-h-[42px] px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer whitespace-nowrap shadow-xs ${
              lockStatus.isLocked
                ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                : 'bg-rose-600 hover:bg-rose-500 text-white'
            }`}
          >
            {lockStatus.isLocked ? (
              <>
                <Unlock className="w-4 h-4" />
                <span>Buka Kunci Penerimaan</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Kunci Musrenbang 2027</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Link Khusus Masyarakat (Siap Dibagikan Langsung ke Warga / Grup WA Lingkungan) */}
      <div className="rounded-2xl border border-teal-200 bg-white p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-teal-100 text-teal-900">
              <Share2 className="w-3 h-3" />
              Link Khusus Masyarakat
            </span>
            <span className="text-xs font-bold text-slate-800">
              Tautan Langsung Formulir Usulan Musrenbang 2027 (Tanpa Login)
            </span>
          </div>
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <Link2 className="w-4 h-4 text-teal-700 shrink-0" />
            <code className="text-xs font-mono font-semibold text-teal-900 truncate select-all">
              {publicMusrenbangUrl}
            </code>
          </div>
          <p className="text-[11px] text-slate-500">
            Bagikan tautan publik ini ke grup WhatsApp Kepling, LPM, PKK, Karang Taruna, atau warga agar langsung masuk ke halaman Musrenbang 2027 (pastikan aplikasi sudah di-Publish/Share terbaru).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleCopyPublicLink('url')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedPublicLink === 'url' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedPublicLink === 'url' ? 'Link Tersalin!' : 'Salin Link'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopyPublicLink('wa')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedPublicLink === 'wa' ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-emerald-700" />
            )}
            <span>{copiedPublicLink === 'wa' ? 'Pesan WA Tersalin!' : 'Salin Pesan WA'}</span>
          </button>

          <a
            href={publicMusrenbangWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Kirim ke WA</span>
          </a>

          <a
            href="/?portal=musrenbang"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>Buka Pratinjau</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Sub-Tabs Internal (Tautan Google Sheets hanya untuk Superadmin / Admin bukan Kepling) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-emerald-100/80 border border-emerald-200 rounded-2xl">
          <button
            type="button"
            onClick={() => setSubTab('rekap')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              subTab === 'rekap'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-emerald-900 hover:bg-emerald-200/60'
            }`}
          >
            <TableProperties className="w-4 h-4" />
            <span>Rekap &amp; Arsip Drive</span>
            <span className="font-mono tabular-nums text-xs opacity-90">
              ({filteredItems.length})
            </span>
          </button>

          {!isKepling && (
            <button
              type="button"
              onClick={() => setSubTab('sheets')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                subTab === 'sheets'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-emerald-900 hover:bg-emerald-200/60'
              }`}
            >
              <Link2 className="w-4 h-4" />
              <span>Tautan Google Sheets</span>
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB INTERNAL 1: REKAP & ARSIP GOOGLE DRIVE                        */}
      {/* ================================================================= */}
      {subTab === 'rekap' && (
        <div className="space-y-4">
          {/* 3 KPI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500 block">Total Usulan</span>
              <span className="text-2xl sm:text-3xl font-black text-emerald-800 font-mono tabular-nums mt-1 block">
                {kpiStats.total}
              </span>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500 block">Sangat Mendesak</span>
              <span className="text-2xl sm:text-3xl font-black text-rose-700 font-mono tabular-nums mt-1 block">
                {kpiStats.sangatMendesak}
              </span>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <span className="text-xs font-semibold text-slate-500 block">
                Lingkungan Terwakili
              </span>
              <span className="text-2xl sm:text-3xl font-black text-teal-700 font-mono tabular-nums mt-1 block">
                {kpiStats.lingkunganTerwakili} / 24
              </span>
            </div>
          </div>

          {/* Filter & Bulk Action Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="relative md:col-span-5">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari tiket, judul, pengusul, atau lokasi..."
                  className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-xl border border-slate-300 text-sm sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {!isKepling && (
                <div className="md:col-span-4">
                  <select
                    value={filterLingkungan}
                    onChange={(e) => setFilterLingkungan(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="all">Semua Lingkungan (I – XXIV)</option>
                    {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                      <option key={lk} value={lk}>
                        {lk}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={isKepling ? 'md:col-span-7' : 'md:col-span-3'}>
                <select
                  value={filterUrgensi}
                  onChange={(e) => setFilterUrgensi(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm sm:text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">Semua Urgensi</option>
                  <option value="Sangat Mendesak">Sangat Mendesak</option>
                  <option value="Mendesak">Mendesak</option>
                  <option value="Cukup Mendesak">Cukup Mendesak</option>
                </select>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Menampilkan {filteredItems.length} dari {scopedItems.length} usulan
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleArchiveRekapToDrive}
                  disabled={filteredItems.length === 0 || isArchivingRekap}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isArchivingRekap ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UploadCloud className="w-4 h-4" />
                  )}
                  <span>
                    {isArchivingRekap
                      ? 'Mengunggah ke Drive...'
                      : 'Simpan Rekap ke Google Drive'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => exportMusrenbangToCsv(filteredItems)}
                  disabled={filteredItems.length === 0}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Ekspor CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => printMusrenbangRekap(filteredItems)}
                  disabled={filteredItems.length === 0}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4 text-teal-700" />
                  <span>Cetak</span>
                </button>
              </div>
            </div>
          </div>

          {noticeToast && (
            <div
              className={`rounded-2xl border p-3.5 text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                noticeToast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : noticeToast.type === 'error'
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-slate-100 border-slate-300 text-slate-800'
              }`}
            >
              <span>{noticeToast.text}</span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {noticeToast.pdfUrl && (
                  <a
                    href={noticeToast.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1 rounded-lg bg-white border border-current font-bold inline-flex items-center gap-1"
                  >
                    <span>Buka PDF Drive</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {noticeToast.docxUrl && (
                  <a
                    href={noticeToast.docxUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1 rounded-lg bg-white border border-current font-bold inline-flex items-center gap-1"
                  >
                    <span>Buka Word Drive</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setNoticeToast(null)}
                  className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
                  aria-label="Tutup pemberitahuan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* List Usulan */}
          {filteredItems.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-slate-500">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h3 className="text-base font-bold text-slate-800">
                Belum Ada Usulan Musrenbang 2027
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Usulan yang dikirim warga melalui Portal Publik Warga akan muncul di sini dan siap diarsipkan ke folder Google Drive Kelurahan.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredItems.map((item) => {
                const unsurTampil =
                  item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
                    ? `Lainnya (${item.unsurLainnyaDetail})`
                    : item.unsurPengusul;
                const mapsHref = buildGoogleMapsLink(item.koordinatGps);

                return (
                  <article
                    key={item.id}
                    className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-slate-100">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 mb-1">
                          <span className="font-mono font-bold text-emerald-800">{item.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.lingkungan}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {new Date(item.createdAt).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-bold ${
                              item.tingkatUrgensi === 'Sangat Mendesak'
                                ? 'text-rose-700'
                                : item.tingkatUrgensi === 'Mendesak'
                                ? 'text-amber-700'
                                : 'text-teal-700'
                            }`}
                          >
                            {item.tingkatUrgensi}
                          </span>
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
                          {item.judulUsulan}
                        </h3>
                        <p className="text-xs font-semibold text-teal-700 mt-0.5">
                          {item.bidangUsulan}
                        </p>
                      </div>

                      <div className="text-left sm:text-right text-xs shrink-0">
                        <span
                          className={`font-bold ${
                            item.sheetsSyncStatus === 'terkirim'
                              ? 'text-emerald-700'
                              : item.sheetsSyncStatus === 'gagal'
                              ? 'text-rose-600'
                              : 'text-slate-500'
                          }`}
                        >
                          {item.sheetsSyncStatus === 'terkirim'
                            ? 'Terkirim ke Google Sheets'
                            : item.sheetsSyncStatus === 'gagal'
                            ? 'Gagal Kirim ke Sheets'
                            : 'Belum Dikirim ke Sheets'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-2">
                        <div>
                          <span className="text-slate-400 block">Pengusul &amp; Unsur</span>
                          <span className="font-semibold text-slate-800">
                            {item.namaPengusul} · {unsurTampil}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Alamat Domisili</span>
                          <span className="text-slate-700">{item.alamatDomisili}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Permasalahan / Alasan</span>
                          <p className="text-slate-700 leading-relaxed">{item.permasalahan}</p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <span className="text-slate-400 block">Lokasi Spesifik Usulan</span>
                          <span className="font-semibold text-slate-800">{item.lokasiSpesifik}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Koordinat Google Maps</span>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            {item.koordinatGps?.trim() ? (
                              <>
                                <span className="font-mono text-slate-700">
                                  {item.koordinatGps.trim()}
                                </span>
                                {mapsHref && (
                                  <a
                                    href={mapsHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                                  >
                                    <MapPin className="w-3.5 h-3.5" />
                                    <span>Buka di Google Maps</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400 italic">Belum diisi</span>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div>
                            <span className="text-slate-400 block">Volume / Ukuran</span>
                            <span className="font-semibold text-slate-800">
                              {item.volumeKegiatan}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Penerima Manfaat</span>
                            <span className="font-semibold text-slate-800">
                              {item.penerimaManfaat}
                            </span>
                          </div>
                        </div>
                        {item.perkiraanAnggaran && (
                          <div>
                            <span className="text-slate-400 block">Perkiraan Anggaran</span>
                            <span className="font-semibold text-slate-800">
                              {item.perkiraanAnggaran}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {item.catatanTambahan && (
                      <div className="text-xs text-slate-700 bg-slate-50 rounded-2xl p-3 border border-slate-200/70">
                        <span className="font-bold text-slate-500 block mb-0.5">
                          Catatan Tambahan:
                        </span>
                        <p>{item.catatanTambahan}</p>
                      </div>
                    )}

                    {item.fotoKondisi.length > 0 && (
                      <div>
                        <span className="text-xs font-bold text-slate-600 block mb-2">
                          Foto Kondisi Lapangan ({item.fotoKondisi.length})
                        </span>
                        <div className="grid grid-cols-3 gap-2.5 max-w-md">
                          {item.fotoKondisi.map((foto, idx) => (
                            <button
                              key={foto.id}
                              type="button"
                              onClick={() =>
                                setPreviewPhoto({
                                  url: foto.dataUrl,
                                  caption: `${item.id} · Foto ${idx + 1}`,
                                })
                              }
                              className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 hover:border-emerald-500 transition-colors cursor-pointer bg-slate-100"
                            >
                              <img
                                src={foto.dataUrl}
                                alt={`Foto kondisi ${idx + 1} - ${item.judulUsulan}`}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Strip Aksi Admin: Drive Links, Simpan ke Drive, Unduh PDF/Word, Sync Sheets, Hapus */}
                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.drivePdfUrl && (
                          <a
                            href={item.drivePdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>PDF Drive</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {item.driveDocxUrl && (
                          <a
                            href={item.driveDocxUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <span>Word Drive</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => handleArchiveSingleToDrive(item)}
                          disabled={uploadingItemId === item.id}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          {uploadingItemId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UploadCloud className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {uploadingItemId === item.id
                              ? 'Mengunggah...'
                              : 'Simpan ke Google Drive'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadLocalPdf(item)}
                          className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Unduh PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadLocalDocx(item)}
                          className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-sky-700" />
                          <span>Unduh Word</span>
                        </button>

                        {!isKepling &&
                          sheetsConfig.webhookUrl &&
                          item.sheetsSyncStatus !== 'terkirim' && (
                            <button
                              type="button"
                              onClick={() => handleResendToSheets(item)}
                              disabled={resendingItemId === item.id}
                              className="min-h-[40px] px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {resendingItemId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              <span>Kirim ke Sheets</span>
                            </button>
                          )}
                      </div>

                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB INTERNAL 2: TAUTAN GOOGLE SHEETS (PRIVAT ADMIN / SUPERADMIN)  */}
      {/* ================================================================= */}
      {subTab === 'sheets' && !isKepling && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Integrasi Webhook Google Apps Script (Privat Internal)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tautan ini hanya dapat diakses oleh Admin/Superadmin dan tidak ditampilkan kepada warga di Portal Publik.
                </p>
              </div>
              <span
                className={`text-xs font-bold shrink-0 ${
                  sheetsConfig.webhookUrl ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {sheetsConfig.webhookUrl ? 'Webhook Aktif' : 'Belum Diatur'}
              </span>
            </div>

            <form onSubmit={handleSaveWebhookConfig} className="space-y-4">
              <div>
                <label
                  htmlFor="mrb-admin-webhook"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  URL Web App Google Apps Script <span className="text-rose-600">*</span>
                </label>
                <input
                  id="mrb-admin-webhook"
                  type="url"
                  value={webhookInput}
                  onChange={(e) => setWebhookInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="mrb-admin-sheet-url"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Tautan File Google Sheets{' '}
                  <span className="text-slate-400 font-normal">(Opsional, akses cepat admin)</span>
                </label>
                <input
                  id="mrb-admin-sheet-url"
                  type="url"
                  value={spreadsheetUrlInput}
                  onChange={(e) => setSpreadsheetUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm sm:text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {sheetsStatusMsg && (
                <div
                  className={`rounded-2xl border p-3.5 text-xs font-semibold flex items-start gap-2 ${
                    sheetsStatusMsg.type === 'success'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : sheetsStatusMsg.type === 'error'
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                >
                  {sheetsStatusMsg.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{sheetsStatusMsg.text}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Simpan Tautan</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestWebhook}
                  disabled={isTestingWebhook}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  {isTestingWebhook ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>Uji Koneksi</span>
                </button>

                {sheetsConfig.webhookUrl && (
                  <button
                    type="button"
                    onClick={handleSyncAllPending}
                    disabled={isSyncingAll}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {isSyncingAll ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4 text-emerald-700" />
                    )}
                    <span>Sinkronkan Semua Data</span>
                  </button>
                )}

                {sheetsConfig.spreadsheetUrl && (
                  <a
                    href={sheetsConfig.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                  >
                    <span>Buka Google Sheets</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                {sheetsConfig.webhookUrl && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearWebhook(true)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Hapus Tautan</span>
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-8 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Panduan Skrip Google Apps Script
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Buka Google Sheets → <strong>Ekstensi</strong> → <strong>Apps Script</strong>, tempel kode berikut, lalu Deploy sebagai <strong>Aplikasi Web</strong> (Akses: <em>Siapa saja / Anyone</em>).
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyScript}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedScript ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedScript ? 'Tersalin' : 'Salin Skrip'}</span>
              </button>
            </div>

            <pre className="p-4 rounded-2xl bg-slate-900 text-emerald-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
              <code>{APPS_SCRIPT_TEMPLATE_CODE}</code>
            </pre>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS ITEM */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">Hapus Usulan Musrenbang?</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Usulan <strong>{deleteTarget.id}</strong> — &ldquo;{deleteTarget.judulUsulan}&rdquo;
                  akan dihapus permanen.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Hapus Usulan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS WEBHOOK */}
      {confirmClearWebhook && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">
              Hapus Tautan Webhook Google Sheets?
            </h3>
            <p className="text-xs text-slate-600">
              Pengajuan baru tetap tersimpan di server aplikasi, namun tidak diteruskan ke Google Sheets sampai URL Webhook diatur kembali.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearWebhook(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmClearWebhook}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Hapus Tautan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW FOTO */}
      {previewPhoto && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-4 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                  {previewPhoto.caption}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Tutup pratinjau foto"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[78vh] overflow-auto flex items-center justify-center bg-slate-100 rounded-2xl">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.caption}
                className="max-w-full h-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI KUNCI / BUKA KUNCI MUSRENBANG 2027 (KHUSUS SUPER ADMIN) */}
      {isLockModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  lockStatus.isLocked
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {lockStatus.isLocked ? (
                  <Unlock className="w-5 h-5" />
                ) : (
                  <Lock className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {lockStatus.isLocked
                    ? 'Buka Kunci Musrenbang 2027?'
                    : 'Kunci Usulan Musrenbang 2027?'}
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {lockStatus.isLocked
                    ? 'Formulir pengajuan usulan Musrenbang 2027 pada Menu Khusus Warga akan dibuka kembali.'
                    : 'Setelah dikunci, formulir pengajuan usulan Musrenbang 2027 ditutup untuk seluruh warga dan hanya daftar usulan yang dapat dilihat.'}
                </p>
              </div>
            </div>

            {!lockStatus.isLocked && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Pesan Pemberitahuan untuk Warga
                </label>
                <textarea
                  rows={3}
                  value={lockMessageInput}
                  onChange={(e) => setLockMessageInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsLockModalOpen(false)}
                disabled={isSavingLock}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleToggleLockConfirm}
                disabled={isSavingLock}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                  lockStatus.isLocked
                    ? 'bg-emerald-700 hover:bg-emerald-600'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {isSavingLock && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {lockStatus.isLocked ? 'Ya, Buka Kunci' : 'Ya, Kunci Sekarang'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

