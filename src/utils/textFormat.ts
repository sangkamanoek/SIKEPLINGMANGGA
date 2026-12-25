/**
 * textFormat.ts
 * Helper pemformatan huruf otomatis untuk input formulir UMKM SI-MANGGA.
 */

const LETTER_ONLY_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ]+$/;

/**
 * Mengubah seluruh teks menjadi HURUF KAPITAL dengan spasi rapi.
 * Contoh: "jack rent car" -> "JACK RENT CAR"
 */
export function toUpperClean(text: string): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/**
 * Mengubah huruf pertama setiap kata menjadi huruf besar (Proper Case),
 * sambil mempertahankan singkatan yang memang sudah diketik kapital
 * (misal: AC, LED, BBM, VIP, UMKM, III) serta tidak merusak URL/@username/email.
 *
 * Contoh:
 * - "budi santoso" -> "Budi Santoso"
 * - "paket sewa mobil + driver" -> "Paket Sewa Mobil + Driver"
 * - "servis AC rumahan" -> "Servis AC Rumahan"
 */
export function toProperCase(text: string): string {
  const cleaned = String(text ?? '')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!cleaned) return '';

  return cleaned
    .split(/(\s+|[/(),]+)/)
    .map((segment) => {
      if (!segment || /^(\s+|[/(),]+)$/.test(segment)) {
        return segment;
      }

      // Lewati URL, email, atau username @handle
      if (
        /^(https?:\/\/|www\.)/i.test(segment) ||
        segment.startsWith('@') ||
        segment.includes('@')
      ) {
        return segment;
      }

      // Cari bagian huruf inti (abaikan tanda baca di awal/akhir seperti "jl." atau "no.")
      const match = /^([^A-Za-zÀ-ÖØ-öø-ÿ]*)([A-Za-zÀ-ÖØ-öø-ÿ]+)([^A-Za-zÀ-ÖØ-öø-ÿ]*)$/.exec(
        segment
      );
      if (match) {
        const [, prefix, core, suffix] = match;
        // Pertahankan singkatan yang sudah seluruhnya kapital (>= 2 huruf)
        if (LETTER_ONLY_REGEX.test(core) && core.length >= 2 && core === core.toUpperCase()) {
          return `${prefix}${core}${suffix}`;
        }
        const formatted = core.charAt(0).toUpperCase() + core.slice(1).toLowerCase();
        return `${prefix}${formatted}${suffix}`;
      }

      // Kata bertanda hubung (misal: "kue-kue") atau pola campuran huruf+angka
      return segment.replace(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g, (word) => {
        if (word.length >= 2 && word === word.toUpperCase()) {
          return word;
        }
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      });
    })
    .join('');
}
