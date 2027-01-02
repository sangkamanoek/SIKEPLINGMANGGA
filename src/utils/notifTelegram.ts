/**
 * notifTelegram.ts
 * Pengirim notifikasi Telegram instan (non-blocking / fire-and-forget)
 * melalui webhook Google Apps Script untuk 5 fitur utama SI-MANGGA.
 * - Tidak menyimpan BOT_TOKEN atau CHAT_ID di frontend.
 * - Tidak pernah mengirim data sensitif (NIK, foto KTP, password, atau Base64 foto).
 * - Tidak pernah melempar error atau memperlambat proses simpan Firestore.
 */

export const TELEGRAM_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbwNUH81UgbZ5vX5djp2JXf-szJom02u4yQWGOtoqEuKfEHQJVUINEnYl_w6jydSH3Gy4w/exec';

export interface NotifTelegramPayload {
  judul: string;
  pengirim?: string;
  lingkungan?: string;
  kategori?: string;
  ringkasan?: string;
}

const sanitizeField = (value: unknown, maxLength = 450): string => {
  if (value === undefined || value === null) return '';
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  // Cegah pengiriman string Base64 gambar/dokumen secara tidak sengaja
  if (/^data:(image|application)\//i.test(text)) return '';
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
};

/**
 * Mengirim notifikasi ringkas ke webhook Telegram secara non-blocking (fire-and-forget).
 * Semua field disanitasi agar bebas dari `undefined` dan key kosong.
 */
export function kirimNotifTelegram(payload: NotifTelegramPayload): void {
  try {
    if (typeof fetch !== 'function') return;

    const judul = sanitizeField(payload?.judul, 160);
    if (!judul) return;

    const cleanBody: Record<string, string> = { judul };
    const pengirim = sanitizeField(payload?.pengirim, 160);
    const lingkungan = sanitizeField(payload?.lingkungan, 120);
    const kategori = sanitizeField(payload?.kategori, 120);
    const ringkasan = sanitizeField(payload?.ringkasan, 450);

    if (pengirim) cleanBody.pengirim = pengirim;
    if (lingkungan) cleanBody.lingkungan = lingkungan;
    if (kategori) cleanBody.kategori = kategori;
    if (ringkasan) cleanBody.ringkasan = ringkasan;

    fetch(TELEGRAM_WEBHOOK_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(cleanBody),
    }).catch(() => {
      // Abaikan kegagalan jaringan webhook agar tidak mengganggu alur utama
    });
  } catch {
    // Non-blocking: tidak boleh menggagalkan penyimpanan Firestore
  }
}
