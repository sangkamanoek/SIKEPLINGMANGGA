/**
 * canvasWatermarkService.ts
 * Membubuhkan stempel waktu (Tanggal, Jam WIB, Nama Lingkungan, Lokasi GPS)
 * pada foto bukti tindak lanjut aduan warga menggunakan HTML5 Canvas
 * dengan pembersihan memori Canvas eksplisit untuk mencegah Out of Memory (OOM).
 */

export interface WatermarkData {
  lingkungan: string;
  petugasNama: string;
  petugasRole: string;
  koordinatText?: string;
  catatan?: string;
}

export async function addWatermarkToPhoto(
  imageSource: string | File,
  data: WatermarkData
): Promise<string> {
  return new Promise((resolve, reject) => {
    const processImage = (src: string) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => {
        img.src = '';
        reject(new Error('Gagal memuat gambar untuk pembubuhan stempel waktu'));
      };
      img.onload = () => {
        const canvas = document.createElement('canvas');
        try {
          const maxWidth = 1080;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const width = Math.round(img.width * scale);
          const height = Math.round(img.height * scale);

          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            canvas.width = 0;
            canvas.height = 0;
            img.src = '';
            return reject(new Error('Canvas 2D context error'));
          }

          // Draw base image
          ctx.drawImage(img, 0, 0, width, height);

          // Current date and time formatting in WIB
          const now = new Date();
          const dateOptions: Intl.DateTimeFormatOptions = {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Asia/Jakarta',
          };
          const timeOptions: Intl.DateTimeFormatOptions = {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
            timeZone: 'Asia/Jakarta',
          };

          const tanggalStr = now.toLocaleDateString('id-ID', dateOptions).toUpperCase();
          const jamStr = `${now.toLocaleTimeString('id-ID', timeOptions)} WIB`;

          // Draw Watermark Overlay Banner at the bottom
          const bannerHeight = Math.max(75, Math.round(height * 0.14));
          const bannerY = height - bannerHeight;

          // Semi-transparent dark gradient background
          const gradient = ctx.createLinearGradient(0, bannerY, 0, height);
          gradient.addColorStop(0, 'rgba(15, 23, 42, 0.85)'); // slate-900
          gradient.addColorStop(1, 'rgba(2, 6, 23, 0.95)');   // slate-950
          ctx.fillStyle = gradient;
          ctx.fillRect(0, bannerY, width, bannerHeight);

          // Accent top border line on banner
          ctx.fillStyle = '#F59E0B'; // Amber-500
          ctx.fillRect(0, bannerY, width, Math.max(3, Math.round(bannerHeight * 0.04)));

          // Text styling
          const baseFontSize = Math.max(12, Math.round(bannerHeight * 0.22));
          ctx.font = `bold ${baseFontSize}px sans-serif`;
          ctx.fillStyle = '#FFFFFF';
          ctx.textBaseline = 'top';

          const paddingX = Math.round(width * 0.03);
          let textY = bannerY + Math.round(bannerHeight * 0.15);

          // Line 1: Header Instansi & Wilayah
          ctx.fillText(`KELURAHAN MANGGA • ${data.lingkungan.toUpperCase()}`, paddingX, textY);

          // Line 2: Waktu & Tanggal
          textY += baseFontSize + 4;
          ctx.font = `600 ${Math.round(baseFontSize * 0.85)}px sans-serif`;
          ctx.fillStyle = '#FBBF24'; // amber-400
          ctx.fillText(`🕒 ${tanggalStr} • ${jamStr}`, paddingX, textY);

          // Line 3: Petugas & Koordinat
          textY += Math.round(baseFontSize * 0.85) + 4;
          ctx.font = `500 ${Math.round(baseFontSize * 0.75)}px sans-serif`;
          ctx.fillStyle = '#E2E8F0'; // slate-200
          const gpsPart = data.koordinatText ? ` | 📍 ${data.koordinatText}` : '';
          ctx.fillText(`👤 Petugas: ${data.petugasNama} (${data.petugasRole})${gpsPart}`, paddingX, textY);

          // Export as JPEG base64 (quality 0.72 to keep Firestore doc well under 1MB)
          const watermarkedBase64 = canvas.toDataURL('image/jpeg', 0.72);

          // Release GPU/Canvas memory immediately
          canvas.width = 0;
          canvas.height = 0;
          img.onload = null;
          img.onerror = null;
          img.src = '';

          resolve(watermarkedBase64);
        } catch (err) {
          canvas.width = 0;
          canvas.height = 0;
          img.src = '';
          reject(err);
        }
      };
      img.src = src;
    };

    if (typeof imageSource === 'string') {
      processImage(imageSource);
    } else {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.onload = (e) => processImage(e.target?.result as string);
      reader.readAsDataURL(imageSource);
    }
  });
}
