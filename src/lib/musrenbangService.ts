/**
 * musrenbangService.ts
 * Layanan data terintegrasi (Backend Server Express + Firestore jika aktif + cache localStorage),
 * generator nomor tiket MRB-2027-XXX, ekspor CSV, cetak laporan resmi,
 * serta integrasi Google Apps Script Webhook privat untuk Superadmin
 * pada fitur Usulan Musrenbang Kelurahan Mangga Tahun 2027.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  sanitizeFirestorePayload,
} from './firebase';
import {
  BidangUsulanMusrenbang,
  MusrenbangSheetsConfig,
  UnsurPengusulMusrenbang,
  UrgensiMusrenbang,
  UsulanMusrenbangItem,
} from '../types';
import { maskName, parseLingkunganNumber, formatDateTimeDDMMYYYY } from './civicFormatters';
import { kirimNotifTelegram } from '../utils/notifTelegram';

let memoryTicketSeq = 0;
let memoryLockStatus: MusrenbangLockStatus = {
  isLocked: false,
  lockMessage: 'Pelaksanaan Musrenbang Kelurahan Mangga Tahun 2027 telah selesai dan penerimaan usulan baru resmi dikunci oleh Admin.',
};
let memorySheetsConfig: MusrenbangSheetsConfig = {
  webhookUrl: '',
  spreadsheetUrl: '',
};

export const DEFAULT_MUSRENBANG_LOCK_MESSAGE =
  'Pelaksanaan Musrenbang Kelurahan Mangga Tahun 2027 telah selesai dan penerimaan usulan baru resmi dikunci oleh Admin.';

export interface MusrenbangLockStatus {
  isLocked: boolean;
  lockedAt?: string;
  lockedBy?: string;
  lockMessage: string;
  updatedAt?: string;
}

export const LINGKUNGAN_ROMAWI_LIST: string[] = [
  'Lingkungan I',
  'Lingkungan II',
  'Lingkungan III',
  'Lingkungan IV',
  'Lingkungan V',
  'Lingkungan VI',
  'Lingkungan VII',
  'Lingkungan VIII',
  'Lingkungan IX',
  'Lingkungan X',
  'Lingkungan XI',
  'Lingkungan XII',
  'Lingkungan XIII',
  'Lingkungan XIV',
  'Lingkungan XV',
  'Lingkungan XVI',
  'Lingkungan XVII',
  'Lingkungan XVIII',
  'Lingkungan XIX',
  'Lingkungan XX',
  'Lingkungan XXI',
  'Lingkungan XXII',
  'Lingkungan XXIII',
  'Lingkungan XXIV',
];

export const UNSUR_PENGUSUL_OPTIONS: UnsurPengusulMusrenbang[] = [
  'Kepala Lingkungan (Kepling)',
  'LPM',
  'PKK',
  'Karang Taruna',
  'Posyandu',
  'Tokoh Masyarakat / Agama / Pemuda',
  'Warga Umum',
  'Lainnya',
];

export const BIDANG_USULAN_OPTIONS: BidangUsulanMusrenbang[] = [
  'Infrastruktur & Sarana Prasarana',
  'Ekonomi & Pemberdayaan Masyarakat',
  'Pelatihan Keterampilan Masyarakat',
  'Sosial, Budaya, Kesehatan & Pendidikan',
  'Lingkungan Hidup & Ketertiban Umum',
];

export const URGENSI_OPTIONS: {
  value: UrgensiMusrenbang;
  description: string;
}[] = [
  {
    value: 'Sangat Mendesak',
    description: 'Berdampak langsung pada keselamatan, akses vital, atau layanan dasar warga.',
  },
  {
    value: 'Mendesak',
    description: 'Perlu direalisasikan dalam tahun anggaran 2027 untuk kelancaran aktivitas warga.',
  },
  {
    value: 'Cukup Mendesak',
    description: 'Penunjang kualitas lingkungan dan peningkatan fasilitas jangka menengah.',
  },
];

export function buildGoogleMapsLink(coords?: string | null): string {
  const cleaned = String(coords || '').trim();
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `https://www.google.com/maps?q=${encodeURIComponent(cleaned)}`;
}

export function getPublicBaseUrl(): string {
  if (typeof window === 'undefined') return 'https://sikeplingmangga.vercel.app';
  const hostname = (window.location.hostname || '').toLowerCase();
  if (hostname.includes('run.app') || hostname.includes('localhost')) {
    return 'https://sikeplingmangga.vercel.app';
  }
  return window.location.origin;
}

export function getPublicMusrenbangShareUrl(): string {
  return `${getPublicBaseUrl()}/musrenbang`;
}

export function getMusrenbangWhatsAppMessage(shareUrl: string = getPublicMusrenbangShareUrl()): string {
  return [
    '*UNDANGAN PARTISIPASI WARGA — MUSRENBANG KELURAHAN MANGGA TAHUN 2027*',
    'Kecamatan Medan Tuntungan · Kota Medan',
    '',
    'Yth. Bapak/Ibu Kepling, LPM, PKK, Karang Taruna, Posyandu, Tokoh Masyarakat & Warga Kelurahan Mangga,',
    'Silakan sampaikan usulan pembangunan prioritas di lingkungan Anda untuk disampaikan pada Rancangan Pembangunan Pemerintah Kota Medan Tahun Anggaran 2028 melalui tautan resmi berikut:',
    '',
    shareUrl,
    '',
    'Terima kasih atas partisipasi Anda membangun Kelurahan Mangga.',
  ].join('\n');
}

export function getMusrenbangWhatsAppShareUrl(shareUrl: string = getPublicMusrenbangShareUrl()): string {
  return `https://wa.me/?text=${encodeURIComponent(getMusrenbangWhatsAppMessage(shareUrl))}`;
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for iframe / restricted browser permissions
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }

  return false;
}

export function getMusrenbangItems(): UsulanMusrenbangItem[] {
  return [];
}

export function saveMusrenbangItems(_items: UsulanMusrenbangItem[]): { ok: boolean; error?: string } {
  // Intentionally no-op: Musrenbang data must only persist in Cloud Firestore.
  return { ok: true };
}

export function generateNextMusrenbangTicket(existingItems: UsulanMusrenbangItem[]): string {
  let maxFromItems = 0;
  existingItems.forEach((item) => {
    const m = /^MRB-2027-(\d+)$/i.exec(item.id || '');
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxFromItems) maxFromItems = n;
    }
  });

  const nextNum = Math.max(maxFromItems, memoryTicketSeq) + 1;
  memoryTicketSeq = nextNum;

  return `MRB-2027-${String(nextNum).padStart(3, '0')}`;
}

export function getMusrenbangLockStatus(): MusrenbangLockStatus {
  return memoryLockStatus;
}

function updateMemoryLockStatus(status: MusrenbangLockStatus): void {
  memoryLockStatus = status;
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('musrenbang-lock-updated', { detail: status }));
    } catch {
      // ignore
    }
  }
}

export async function fetchMusrenbangLockStatus(): Promise<MusrenbangLockStatus> {
  let resolved: MusrenbangLockStatus | null = null;

  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const snap = await getDoc(doc(db, 'app_settings', 'musrenbang_2027'));
      if (snap.exists()) {
        const d = snap.data() as any;
        resolved = {
          isLocked: Boolean(d?.isLocked),
          lockedAt: d?.lockedAt || undefined,
          lockedBy: d?.lockedBy || undefined,
          lockMessage:
            typeof d?.lockMessage === 'string' && d.lockMessage.trim()
              ? d.lockMessage.trim()
              : DEFAULT_MUSRENBANG_LOCK_MESSAGE,
          updatedAt: d?.updatedAt || undefined,
        };
      }
    } catch (err: any) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted(err);
      }
    }
  }

  if (!resolved) {
    try {
      const resp = await fetch('/api/musrenbang/status');
      if (resp.ok) {
        const data = await resp.json();
        if (data?.success && data.status) {
          resolved = {
            isLocked: Boolean(data.status.isLocked),
            lockedAt: data.status.lockedAt || undefined,
            lockedBy: data.status.lockedBy || undefined,
            lockMessage:
              typeof data.status.lockMessage === 'string' && data.status.lockMessage.trim()
                ? data.status.lockMessage.trim()
                : DEFAULT_MUSRENBANG_LOCK_MESSAGE,
            updatedAt: data.status.updatedAt || undefined,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  if (resolved) {
    updateMemoryLockStatus(resolved);
    return resolved;
  }
  return memoryLockStatus;
}

export function subscribeMusrenbangLockStatus(
  onUpdate: (status: MusrenbangLockStatus) => void
): () => void {
  onUpdate(getMusrenbangLockStatus());

  const handleLocal = (ev: Event) => {
    const detail = (ev as CustomEvent<MusrenbangLockStatus>).detail;
    onUpdate(detail || getMusrenbangLockStatus());
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('musrenbang-lock-updated', handleLocal);
  }

  let unsubFirestore = () => {};
  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      unsubFirestore = onSnapshot(
        doc(db, 'app_settings', 'musrenbang_2027'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data() as any;
            const nextStatus: MusrenbangLockStatus = {
              isLocked: Boolean(d?.isLocked),
              lockedAt: d?.lockedAt || undefined,
              lockedBy: d?.lockedBy || undefined,
              lockMessage:
                typeof d?.lockMessage === 'string' && d.lockMessage.trim()
                  ? d.lockMessage.trim()
                  : DEFAULT_MUSRENBANG_LOCK_MESSAGE,
              updatedAt: d?.updatedAt || undefined,
            };
            updateMemoryLockStatus(nextStatus);
            onUpdate(nextStatus);
          }
        },
        (err) => {
          if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted(err);
        }
      );
    } catch {
      // ignore
    }
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('musrenbang-lock-updated', handleLocal);
    }
    unsubFirestore();
  };
}

export async function setMusrenbangLockStatus(params: {
  isLocked: boolean;
  lockMessage?: string;
  lockedBy?: string;
}): Promise<MusrenbangLockStatus> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted).');
  }

  const nowIso = new Date().toISOString();
  const nextStatus: MusrenbangLockStatus = {
    isLocked: params.isLocked,
    lockedAt: params.isLocked ? nowIso : undefined,
    lockedBy: params.isLocked ? params.lockedBy || 'Super Admin' : undefined,
    lockMessage:
      params.lockMessage && params.lockMessage.trim()
        ? params.lockMessage.trim()
        : DEFAULT_MUSRENBANG_LOCK_MESSAGE,
    updatedAt: nowIso,
  };

  try {
    await setDoc(
      doc(db, 'app_settings', 'musrenbang_2027'),
      sanitizeFirestorePayload({
        id: 'musrenbang_2027',
        isLocked: nextStatus.isLocked,
        lockedAt: nextStatus.lockedAt || null,
        lockedBy: nextStatus.lockedBy || null,
        lockMessage: nextStatus.lockMessage,
        updatedAt: nowIso,
      }),
      { merge: true }
    );
  } catch (err: any) {
    console.error('[Musrenbang] Gagal update lock status di Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal memperbarui status kunci Musrenbang di Firestore.'}`);
  }

  updateMemoryLockStatus(nextStatus);

  try {
    await fetch('/api/musrenbang/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // ignore optional server mirror failure
  }

  return nextStatus;
}

/**
 * Ambil seluruh usulan langsung dari Cloud Firestore (tanpa fallback localStorage)
 */
export async function fetchAllMusrenbangItems(): Promise<UsulanMusrenbangItem[]> {
  if (!db || isFirestoreQuotaCooldownActive()) {
    return [];
  }

  const items: UsulanMusrenbangItem[] = [];
  try {
    const q = query(
      collection(db, 'usulan_musrenbang_2027'),
      limit(250)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data() as UsulanMusrenbangItem;
      if (data) items.push({ ...data, id: data.id || d.id });
    });
  } catch (err: any) {
    console.error('[Musrenbang] fetchAllMusrenbangItems error:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    throw err;
  }

  return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/**
 * Ajukan Usulan Baru langsung ke Cloud Firestore (tidak pernah menyimpan diam-diam ke localStorage)
 */
export async function submitMusrenbangProposal(
  draft: Omit<UsulanMusrenbangItem, 'id' | 'sheetsSyncStatus' | 'createdAt'>
): Promise<{ ok: boolean; item?: UsulanMusrenbangItem; error?: string; locked?: boolean }> {
  const latestLock = await fetchMusrenbangLockStatus().catch(() => getMusrenbangLockStatus());
  if (latestLock.isLocked) {
    return {
      ok: false,
      locked: true,
      error: latestLock.lockMessage || DEFAULT_MUSRENBANG_LOCK_MESSAGE,
    };
  }

  if (!db) {
    return {
      ok: false,
      error: 'Koneksi Cloud Firestore belum tersedia (firestore-unavailable).',
    };
  }
  if (isFirestoreQuotaCooldownActive()) {
    return {
      ok: false,
      error: 'Kuota harian Firestore sedang jeda (resource-exhausted). Coba lagi beberapa saat.',
    };
  }

  const nowIso = new Date().toISOString();
  let existingItems: UsulanMusrenbangItem[] = [];
  try {
    existingItems = await fetchAllMusrenbangItems();
  } catch {
    existingItems = [];
  }

  const ticketId = generateNextMusrenbangTicket(existingItems);
  const proposalItem: UsulanMusrenbangItem = {
    ...draft,
    koordinatGps: (draft.koordinatGps || '').trim(),
    id: ticketId,
    sheetsSyncStatus: 'lokal',
    createdAt: nowIso,
  };

  const firestorePayload = sanitizeFirestorePayload(proposalItem);

  try {
    await setDoc(doc(db, 'usulan_musrenbang_2027', ticketId), firestorePayload, {
      merge: true,
    });
    kirimNotifTelegram({
      judul: '📝 Usulan Musrenbang 2027',
      pengirim: proposalItem.namaPengusul || '',
      lingkungan: proposalItem.lingkungan || '',
      kategori: String(proposalItem.tingkatUrgensi || ''),
      ringkasan: proposalItem.judulUsulan || '',
    });
  } catch (err: any) {
    console.error('[Musrenbang] Gagal simpan ke Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    return {
      ok: false,
      error: `${code}${err?.message || 'Gagal menyimpan usulan Musrenbang ke Cloud Firestore.'}`,
    };
  }

  // Mirror opsional ke backend Express tanpa menutupi keberhasilan Firestore
  try {
    await fetch('/api/musrenbang', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(firestorePayload),
    });
  } catch {
    // ignore optional server mirror failure
  }

  return { ok: true, item: firestorePayload as UsulanMusrenbangItem };
}

export async function updateMusrenbangItemMetadata(
  id: string,
  updates: Partial<UsulanMusrenbangItem>
): Promise<void> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted).');
  }

  const cleanUpdates = sanitizeFirestorePayload(updates);
  try {
    await setDoc(doc(db, 'usulan_musrenbang_2027', id), cleanUpdates, { merge: true });
  } catch (err: any) {
    console.error('[Musrenbang] Gagal update di Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal memperbarui usulan di Firestore.'}`);
  }

  try {
    await fetch(`/api/musrenbang/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanUpdates),
    });
  } catch {
    // ignore optional server mirror failure
  }
}

export async function deleteMusrenbangItem(
  id: string,
  webhookUrl?: string
): Promise<void> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  if (isFirestoreQuotaCooldownActive()) {
    throw new Error('Kuota harian Firestore sedang jeda (resource-exhausted).');
  }

  try {
    await deleteDoc(doc(db, 'usulan_musrenbang_2027', id));
  } catch (err: any) {
    console.error('[Musrenbang] Gagal hapus di Firestore:', err);
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    }
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal menghapus usulan dari Firestore.'}`);
  }

  try {
    await fetch(`/api/musrenbang/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    // ignore optional server mirror failure
  }

  try {
    let targetWebhook = (webhookUrl || getMusrenbangSheetsConfig().webhookUrl || '').trim();
    if (!targetWebhook) {
      const loadedConfig = await fetchMusrenbangSheetsConfig();
      targetWebhook = (loadedConfig.webhookUrl || '').trim();
    }
    if (targetWebhook) {
      await fetch(targetWebhook, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          action: 'delete',
          nomorTiket: id,
        }),
      });
    }
  } catch {
    // Jangan gagalkan penghapusan Firestore bila webhook Google Sheets sedang offline/gagal
  }
}

export async function findMusrenbangByTicket(
  ticketQuery: string
): Promise<UsulanMusrenbangItem | null> {
  const normalized = ticketQuery.trim().toUpperCase();
  if (!normalized) return null;

  const all = await fetchAllMusrenbangItems();
  return all.find((item) => item.id.toUpperCase() === normalized) || null;
}

export async function verifyMusrenbangTwoFactor(
  ticketQuery: string,
  lingkunganQuery: string
): Promise<UsulanMusrenbangItem | null> {
  const cleanTicket = ticketQuery.trim().toUpperCase();
  const targetNum = parseLingkunganNumber(lingkunganQuery);
  if (!cleanTicket || !targetNum) return null;

  const found = await findMusrenbangByTicket(cleanTicket);
  if (!found) return null;
  return parseLingkunganNumber(found.lingkungan) === targetNum ? found : null;
}

export function getMusrenbangSheetsConfig(): MusrenbangSheetsConfig {
  return memorySheetsConfig;
}

export async function fetchMusrenbangSheetsConfig(): Promise<MusrenbangSheetsConfig> {
  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      const snap = await getDoc(doc(db, 'app_settings', 'musrenbang_sheets_config'));
      if (snap.exists()) {
        const d = snap.data() as any;
        const cfg: MusrenbangSheetsConfig = {
          webhookUrl: typeof d?.webhookUrl === 'string' ? d.webhookUrl : '',
          spreadsheetUrl: typeof d?.spreadsheetUrl === 'string' ? d.spreadsheetUrl : '',
          updatedAt: d?.updatedAt,
        };
        memorySheetsConfig = cfg;
        return cfg;
      }
    } catch (err: any) {
      if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted(err);
    }
  }
  try {
    const resp = await fetch('/api/musrenbang/config');
    if (resp.ok) {
      const data = await resp.json();
      if (data?.success && data.config) {
        const cfg: MusrenbangSheetsConfig = {
          webhookUrl: data.config.webhookUrl || '',
          spreadsheetUrl: data.config.spreadsheetUrl || '',
          updatedAt: data.config.updatedAt,
        };
        memorySheetsConfig = cfg;
        return cfg;
      }
    }
  } catch {
    // ignore
  }
  return memorySheetsConfig;
}

export async function saveMusrenbangSheetsConfig(
  config: MusrenbangSheetsConfig
): Promise<MusrenbangSheetsConfig> {
  if (!db) {
    throw new Error('Koneksi Cloud Firestore belum tersedia (firestore-unavailable).');
  }
  const payload: MusrenbangSheetsConfig = {
    webhookUrl: config.webhookUrl.trim(),
    spreadsheetUrl: (config.spreadsheetUrl || '').trim(),
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(
      doc(db, 'app_settings', 'musrenbang_sheets_config'),
      sanitizeFirestorePayload({ id: 'musrenbang_sheets_config', ...payload }),
      { merge: true }
    );
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted(err);
    const code = err?.code ? `[${err.code}] ` : '';
    throw new Error(`${code}${err?.message || 'Gagal menyimpan konfigurasi webhook ke Firestore.'}`);
  }

  memorySheetsConfig = payload;

  try {
    await fetch('/api/musrenbang/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // ignore
  }
  return payload;
}

export async function clearMusrenbangSheetsConfig(): Promise<void> {
  memorySheetsConfig = { webhookUrl: '', spreadsheetUrl: '' };
  if (db && !isFirestoreQuotaCooldownActive()) {
    try {
      await deleteDoc(doc(db, 'app_settings', 'musrenbang_sheets_config'));
    } catch (err: any) {
      if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted(err);
      const code = err?.code ? `[${err.code}] ` : '';
      throw new Error(`${code}${err?.message || 'Gagal menghapus konfigurasi webhook dari Firestore.'}`);
    }
  }
  try {
    await fetch('/api/musrenbang/config', { method: 'DELETE' });
  } catch {
    // ignore
  }
}

export async function syncMusrenbangItemViaServerOrClient(
  webhookUrl: string,
  item: UsulanMusrenbangItem
): Promise<{ ok: boolean; message: string; updatedItem?: UsulanMusrenbangItem }> {
  try {
    const resp = await fetch(`/api/musrenbang/${encodeURIComponent(item.id)}/sync-sheets`, {
      method: 'POST',
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.item) {
        return {
          ok: Boolean(data.success),
          message: data.message || 'Sinkronisasi selesai.',
          updatedItem: data.item,
        };
      }
    }
  } catch {
    // fallback to browser fetch
  }

  const res = await sendMusrenbangToWebhook(webhookUrl, item);
  return { ok: res.ok, message: res.message };
}

export async function sendMusrenbangToWebhook(
  webhookUrl: string,
  item: UsulanMusrenbangItem
): Promise<{ ok: boolean; message: string }> {
  const target = webhookUrl.trim();
  if (!target) {
    return { ok: false, message: 'URL Webhook Google Apps Script belum diatur.' };
  }

  const unsurLengkap =
    item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
      ? `Lainnya (${item.unsurLainnyaDetail})`
      : item.unsurPengusul;

  const payload = {
    sumber: 'SI-MANGGA_MUSRENBANG_2027',
    nomorTiket: item.id,
    tanggalPengajuan: item.createdAt,
    namaPengusul: item.namaPengusul,
    alamatDomisili: item.alamatDomisili,
    lingkungan: item.lingkungan,
    unsurPengusul: unsurLengkap,
    bidangUsulan: item.bidangUsulan,
    judulUsulan: item.judulUsulan,
    permasalahan: item.permasalahan,
    lokasiSpesifik: item.lokasiSpesifik,
    koordinatGps: (item.koordinatGps || '').trim(),
    tautanGoogleMaps: buildGoogleMapsLink(item.koordinatGps),
    volumeKegiatan: item.volumeKegiatan,
    penerimaManfaat: item.penerimaManfaat,
    tingkatUrgensi: item.tingkatUrgensi,
    perkiraanAnggaran: item.perkiraanAnggaran || '-',
    jumlahFoto: item.fotoKondisi.length,
    catatanTambahan: item.catatanTambahan || '-',
  };

  try {
    const response = await fetch(target, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      return { ok: true, message: 'Data berhasil dikirim ke Google Sheets.' };
    }
    return {
      ok: false,
      message: `Server Sheets merespons status ${response.status}.`,
    };
  } catch {
    try {
      await fetch(target, {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
      });
      return {
        ok: true,
        message: 'Permintaan pengiriman diteruskan ke Google Apps Script.',
      };
    } catch (err: any) {
      return {
        ok: false,
        message: err?.message || 'Gagal menghubungi URL Webhook Google Apps Script.',
      };
    }
  }
}

export async function testMusrenbangWebhook(
  webhookUrl: string
): Promise<{ ok: boolean; message: string }> {
  const target = webhookUrl.trim();
  if (!target) {
    return { ok: false, message: 'Masukkan URL Webhook terlebih dahulu.' };
  }

  const pingPayload = {
    sumber: 'SI-MANGGA_MUSRENBANG_2027_PING',
    action: 'ping',
    waktuUji: new Date().toISOString(),
  };

  try {
    const res = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(pingPayload),
    });
    if (res.ok) {
      return { ok: true, message: 'Koneksi Webhook aktif dan merespons normal.' };
    }
    return { ok: false, message: `Endpoint merespons status HTTP ${res.status}.` };
  } catch {
    try {
      await fetch(target, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(pingPayload),
      });
      return {
        ok: true,
        message:
          'Sinyal uji terkirim ke Google Apps Script (mode lintas domain). Periksa Sheet Anda untuk memastikan.',
      };
    } catch (err: any) {
      return {
        ok: false,
        message: err?.message || 'Gagal menjangkau URL Webhook. Periksa koneksi internet atau URL.',
      };
    }
  }
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportMusrenbangToCsv(items: UsulanMusrenbangItem[]): void {
  const headers = [
    'No. Tiket',
    'Tanggal Pengajuan',
    'Nama Pengusul',
    'Alamat Domisili',
    'Lingkungan',
    'Unsur / Perwakilan',
    'Bidang Usulan',
    'Judul Usulan Kegiatan',
    'Permasalahan / Alasan',
    'Lokasi Spesifik',
    'Koordinat GPS',
    'Tautan Google Maps',
    'Perkiraan Volume',
    'Penerima Manfaat',
    'Tingkat Urgensi',
    'Perkiraan Anggaran',
    'Jumlah Foto',
    'Catatan Tambahan',
    'Status Sync Sheets',
    'Tautan PDF Drive',
  ];

  const rows = items.map((item) => {
    const unsur =
      item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
        ? `Lainnya (${item.unsurLainnyaDetail})`
        : item.unsurPengusul;
    const tanggal = new Date(item.createdAt).toLocaleString('id-ID');

    return [
      item.id,
      tanggal,
      item.namaPengusul,
      item.alamatDomisili,
      item.lingkungan,
      unsur,
      item.bidangUsulan,
      item.judulUsulan,
      item.permasalahan,
      item.lokasiSpesifik,
      (item.koordinatGps || '').trim(),
      buildGoogleMapsLink(item.koordinatGps),
      item.volumeKegiatan,
      item.penerimaManfaat,
      item.tingkatUrgensi,
      item.perkiraanAnggaran || '-',
      item.fotoKondisi.length,
      item.catatanTambahan || '-',
      item.sheetsSyncStatus,
      item.drivePdfUrl || '-',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute('download', `Rekap_Musrenbang_Mangga_2027_${dateTag}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printMusrenbangRekap(items: UsulanMusrenbangItem[]): void {
  const printedAt = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const rowsHtml = items
    .map((item, idx) => {
      const unsur =
        item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
          ? `Lainnya (${item.unsurLainnyaDetail})`
          : item.unsurPengusul;
      return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td style="font-family:monospace; white-space:nowrap;">${escapeHtml(item.id)}</td>
        <td>
          <strong>${escapeHtml(item.namaPengusul)}</strong><br/>
          <span style="color:#475569; font-size:10px;">${escapeHtml(item.lingkungan)} · ${escapeHtml(unsur)}</span><br/>
          <span style="color:#64748b; font-size:10px;">${escapeHtml(item.alamatDomisili)}</span>
        </td>
        <td>
          <strong>${escapeHtml(item.judulUsulan)}</strong><br/>
          <span style="color:#0f766e; font-size:10px; font-weight:bold;">${escapeHtml(item.bidangUsulan)}</span><br/>
          <span style="color:#475569; font-size:10px;">Masalah: ${escapeHtml(item.permasalahan)}</span>
        </td>
        <td>
          ${escapeHtml(item.lokasiSpesifik)}<br/>
          <span style="font-family:monospace; font-size:10px; color:#334155;">GPS: ${escapeHtml(item.koordinatGps?.trim() || '-')}</span>
        </td>
        <td>
          Vol: ${escapeHtml(item.volumeKegiatan)}<br/>
          Manfaat: ${escapeHtml(item.penerimaManfaat)}<br/>
          Anggaran: ${escapeHtml(item.perkiraanAnggaran || '-')}
        </td>
        <td style="font-weight:bold;">${escapeHtml(item.tingkatUrgensi)}</td>
      </tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Rekap Usulan Musrenbang Kelurahan Mangga Tahun 2027</title>
  <style>
    @page { size: A4 landscape; margin: 14mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
    .kop { border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 14px; text-align: center; }
    .kop h1 { font-size: 15px; margin: 0 0 3px; text-transform: uppercase; letter-spacing: 0.5px; }
    .kop p { margin: 2px 0; font-size: 11px; color: #334155; }
    .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 11px; color: #475569; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; text-align: left; }
    th { background-color: #ecfdf5; color: #064e3b; font-size: 11px; }
    tr:nth-child(even) td { background-color: #f8fafc; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>Rekapitulasi Usulan Musrenbang Kelurahan Mangga Tahun 2027</h1>
    <p>Kecamatan Medan Tuntungan · Kota Medan</p>
  </div>
  <div class="meta">
    <span>Jumlah Usulan Tercetak: <strong>${items.length}</strong> Usulan</span>
    <span>Tanggal Cetak: ${escapeHtml(printedAt)}</span>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:28px; text-align:center;">No</th>
        <th style="width:95px;">No. Tiket</th>
        <th style="width:170px;">Pengusul &amp; Lingkungan</th>
        <th>Usulan Kegiatan &amp; Permasalahan</th>
        <th style="width:165px;">Lokasi &amp; Koordinat</th>
        <th style="width:155px;">Volume, Manfaat &amp; Anggaran</th>
        <th style="width:95px;">Urgensi</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="7" style="text-align:center; padding:18px;">Belum ada data usulan.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const docEl = iframe.contentDocument || iframe.contentWindow?.document;
  if (docEl) {
    docEl.open();
    docEl.write(html);
    docEl.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }
    }, 250);
  }
}

export function exportMusrenbangPublicCsv(items: UsulanMusrenbangItem[]): void {
  const headers = [
    'No. Tiket',
    'Tanggal Pengajuan',
    'Pengusul (Disamarkan)',
    'Lingkungan',
    'Unsur / Perwakilan',
    'Bidang Usulan',
    'Judul Usulan Kegiatan',
    'Permasalahan / Alasan',
    'Lokasi Spesifik',
    'Perkiraan Volume',
    'Penerima Manfaat',
    'Tingkat Urgensi',
    'Perkiraan Anggaran',
  ];

  const rows = items.map((item) => {
    const unsur =
      item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
        ? `Lainnya (${item.unsurLainnyaDetail})`
        : item.unsurPengusul;
    const tanggal = formatDateTimeDDMMYYYY(item.createdAt);

    return [
      item.id,
      tanggal,
      maskName(item.namaPengusul),
      item.lingkungan,
      unsur,
      item.bidangUsulan,
      item.judulUsulan,
      item.permasalahan,
      item.lokasiSpesifik,
      item.volumeKegiatan,
      item.penerimaManfaat,
      item.tingkatUrgensi,
      item.perkiraanAnggaran || '-',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute('download', `Rekap_Publik_Musrenbang_Mangga_2027_${dateTag}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printMusrenbangPublicRekap(items: UsulanMusrenbangItem[]): void {
  const printedAt = formatDateTimeDDMMYYYY(new Date());

  const rowsHtml = items
    .map((item, idx) => {
      const unsur =
        item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
          ? `Lainnya (${item.unsurLainnyaDetail})`
          : item.unsurPengusul;
      return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td style="font-family:monospace; white-space:nowrap;">${escapeHtml(item.id)}</td>
        <td>
          <strong>${escapeHtml(unsur)}</strong><br/>
          <span style="color:#475569; font-size:10px;">${escapeHtml(item.lingkungan)} • ${escapeHtml(maskName(item.namaPengusul))}</span>
        </td>
        <td>
          <strong>${escapeHtml(item.judulUsulan)}</strong><br/>
          <span style="color:#0f766e; font-size:10px; font-weight:bold;">${escapeHtml(item.bidangUsulan)}</span><br/>
          <span style="color:#475569; font-size:10px;">Masalah: ${escapeHtml(item.permasalahan)}</span>
        </td>
        <td>${escapeHtml(item.lokasiSpesifik)}</td>
        <td>
          Vol: ${escapeHtml(item.volumeKegiatan)}<br/>
          Manfaat: ${escapeHtml(item.penerimaManfaat)}<br/>
          Anggaran: ${escapeHtml(item.perkiraanAnggaran || '-')}
        </td>
        <td style="font-weight:bold;">${escapeHtml(item.tingkatUrgensi)}</td>
      </tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Rekap Publik Usulan Musrenbang Kelurahan Mangga Tahun 2027</title>
  <style>
    @page { size: A4 landscape; margin: 14mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
    .kop { border-bottom: 3px double #0f766e; padding-bottom: 10px; margin-bottom: 14px; text-align: center; }
    .kop h1 { font-size: 15px; margin: 0 0 3px; text-transform: uppercase; letter-spacing: 0.5px; }
    .kop p { margin: 2px 0; font-size: 11px; color: #334155; }
    .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 11px; color: #475569; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; text-align: left; }
    th { background-color: #f0fdfa; color: #0f766e; font-size: 11px; }
    tr:nth-child(even) td { background-color: #f8fafc; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>Rekapitulasi Publik Usulan Musrenbang Kelurahan Mangga Tahun 2027</h1>
    <p>Kecamatan Medan Tuntungan • Kota Medan</p>
  </div>
  <div class="meta">
    <span>Jumlah Usulan: <strong>${items.length}</strong> Usulan</span>
    <span>Tanggal Cetak: ${escapeHtml(printedAt)}</span>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:28px; text-align:center;">No</th>
        <th style="width:95px;">No. Tiket</th>
        <th style="width:170px;">Unsur &amp; Lingkungan</th>
        <th>Usulan Kegiatan &amp; Permasalahan</th>
        <th style="width:155px;">Lokasi Spesifik</th>
        <th style="width:155px;">Volume, Manfaat &amp; Anggaran</th>
        <th style="width:95px;">Urgensi</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="7" style="text-align:center; padding:18px;">Belum ada data usulan.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const docEl = iframe.contentDocument || iframe.contentWindow?.document;
  if (docEl) {
    docEl.open();
    docEl.write(html);
    docEl.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1500);
      }
    }, 250);
  }
}

export const APPS_SCRIPT_TEMPLATE_CODE = `function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    var data = JSON.parse(e.postData.contents);

    if (data.action === 'ping') {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ok', message: 'Webhook aktif' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        'No. Tiket',
        'Tanggal Pengajuan',
        'Nama Pengusul',
        'Alamat Domisili',
        'Lingkungan',
        'Unsur Pengusul',
        'Bidang Usulan',
        'Judul Usulan Kegiatan',
        'Permasalahan / Alasan',
        'Lokasi Spesifik',
        'Koordinat GPS',
        'Tautan Google Maps',
        'Volume / Ukuran',
        'Penerima Manfaat',
        'Tingkat Urgensi',
        'Perkiraan Anggaran',
        'Jumlah Foto',
        'Catatan Tambahan'
      ]);
    }

    sheet.appendRow([
      data.nomorTiket || '',
      data.tanggalPengajuan || '',
      data.namaPengusul || '',
      data.alamatDomisili || '',
      data.lingkungan || '',
      data.unsurPengusul || '',
      data.bidangUsulan || '',
      data.judulUsulan || '',
      data.permasalahan || '',
      data.lokasiSpesifik || '',
      data.koordinatGps || '',
      data.tautanGoogleMaps || '',
      data.volumeKegiatan || '',
      data.penerimaManfaat || '',
      data.tingkatUrgensi || '',
      data.perkiraanAnggaran || '-',
      data.jumlahFoto || 0,
      data.catatanTambahan || '-'
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok', ticket: data.nomorTiket }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;
