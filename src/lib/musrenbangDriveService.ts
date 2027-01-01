/**
 * musrenbangDriveService.ts
 * Pembuatan dokumen PDF & Word (.docx) hasil Usulan Musrenbang 2027
 * dan pengarsipan otomatis ke folder Google Drive Kelurahan Mangga:
 * https://drive.google.com/drive/folders/1I2p49JTO87qYlVUe7XOuizSUknm-6Ldr
 */

import { UsulanMusrenbangItem } from '../types';
import {
  DOCX_MIME,
  DriveAuthError,
  PDF_MIME,
  SURAT_PRINT_DRIVE_FOLDER_ID,
  uploadBlobToDriveFolder,
} from './driveService';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
} from './googleAuthService';
import {
  buildGoogleMapsLink,
  updateMusrenbangItemMetadata,
} from './musrenbangService';

export interface MusrenbangDriveResult {
  status: 'uploaded' | 'needs_auth' | 'error';
  pdfUrl?: string;
  docxUrl?: string;
  csvUrl?: string;
  pdfFileName?: string;
  docxFileName?: string;
  message: string;
}

function sanitizeFilePart(text: string, maxLen = 36): string {
  return (text || 'Usulan')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen) || 'Usulan';
}

function formatTanggalId(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return String(iso || '-');
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

async function normalizeImageForPdf(
  dataUrl: string,
  maxDim = 1000
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image')) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const natW = img.naturalWidth || 800;
        const natH = img.naturalHeight || 600;
        const scale = Math.min(maxDim / natW, maxDim / natH, 1);
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.82),
          width: w,
          height: h,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Generate PDF Resmi untuk 1 Usulan Musrenbang 2027 (lengkap dengan foto lapangan)
 */
export async function generateMusrenbangItemPdfBlob(
  item: UsulanMusrenbangItem
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 18;
  const contentW = pageWidth - marginX * 2;
  let y = 18;

  // Kop Kelurahan Mangga
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('PEMERINTAH KOTA MEDAN', pageWidth / 2, y, { align: 'center' });
  y += 5;
  doc.setFontSize(12);
  doc.text('KECAMATAN MEDAN TUNTUNGAN · KELURAHAN MANGGA', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;
  doc.setFontSize(13);
  doc.setTextColor(6, 95, 70);
  doc.text('DOKUMEN USULAN MUSRENBANG TAHUN 2027', pageWidth / 2, y, {
    align: 'center',
  });
  doc.setTextColor(15, 23, 42);
  y += 4;
  doc.setDrawColor(6, 95, 70);
  doc.setLineWidth(0.8);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 8;

  // Ticket & Timestamp
  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(`NO. TIKET: ${item.id}`, marginX, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Tanggal: ${formatTanggalId(item.createdAt)}`, pageWidth - marginX, y, {
    align: 'right',
  });
  y += 8;

  const unsurTampil =
    item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
      ? `Lainnya (${item.unsurLainnyaDetail})`
      : item.unsurPengusul;

  const addSectionHeader = (title: string) => {
    if (y > pageHeight - 35) {
      doc.addPage();
      y = 18;
    }
    doc.setFillColor(236, 253, 245);
    doc.rect(marginX, y - 4, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(6, 78, 59);
    doc.text(title, marginX + 2.5, y + 0.5);
    doc.setTextColor(15, 23, 42);
    y += 7;
  };

  const addRow = (label: string, value: string) => {
    const labelW = 54;
    const valW = contentW - labelW - 4;
    const lines = doc.splitTextToSize(value || '-', valW);
    const rowHeight = Math.max(6, lines.length * 4.8 + 1.5);
    if (y + rowHeight > pageHeight - 20) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(label, marginX + 1, y);
    doc.setFont('helvetica', 'normal');
    doc.text(':', marginX + labelW - 2, y);
    doc.text(lines, marginX + labelW + 2, y);
    y += rowHeight;
  };

  addSectionHeader('I. IDENTITAS PENGUSUL');
  addRow('Nama Lengkap Pengusul', item.namaPengusul);
  addRow('Alamat Lengkap Domisili', item.alamatDomisili);
  addRow('Lingkungan', item.lingkungan);
  addRow('Unsur / Perwakilan', unsurTampil);
  y += 3;

  addSectionHeader('II. DETAIL USULAN KEGIATAN');
  addRow('Bidang Usulan', item.bidangUsulan);
  addRow('Judul Usulan Kegiatan', item.judulUsulan);
  addRow('Permasalahan / Alasan', item.permasalahan);
  addRow('Lokasi Spesifik Usulan', item.lokasiSpesifik);
  addRow('Koordinat GPS', item.koordinatGps?.trim() || '-');
  addRow('Tautan Google Maps', buildGoogleMapsLink(item.koordinatGps) || '-');
  addRow('Perkiraan Volume / Ukuran', item.volumeKegiatan);
  addRow('Perkiraan Penerima Manfaat', item.penerimaManfaat);
  addRow('Tingkat Urgensi / Prioritas', item.tingkatUrgensi);
  addRow('Perkiraan Anggaran', item.perkiraanAnggaran || '-');
  addRow('Catatan Tambahan', item.catatanTambahan || '-');

  // Dokumentasi Foto Lapangan
  if (item.fotoKondisi && item.fotoKondisi.length > 0) {
    y += 4;
    addSectionHeader(`III. DOKUMENTASI KONDISI LAPANGAN (${item.fotoKondisi.length} FOTO)`);
    for (let i = 0; i < item.fotoKondisi.length; i++) {
      const normalized = await normalizeImageForPdf(item.fotoKondisi[i].dataUrl, 960);
      if (!normalized) continue;
      const maxImgW = 120;
      const maxImgH = 75;
      const ratio = Math.min(maxImgW / normalized.width, maxImgH / normalized.height);
      const drawW = normalized.width * ratio;
      const drawH = normalized.height * ratio;

      if (y + drawH + 12 > pageHeight - 16) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`Foto ${i + 1}: ${item.fotoKondisi[i].fileName}`, marginX + 1, y);
      y += 3;
      doc.addImage(normalized.dataUrl, 'JPEG', marginX + 1, y, drawW, drawH);
      y += drawH + 7;
    }
  }

  return doc.output('blob');
}

/**
 * Generate Word (.docx) Resmi untuk 1 Usulan Musrenbang 2027
 */
export async function generateMusrenbangItemDocxBlob(
  item: UsulanMusrenbangItem
): Promise<Blob> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    ImageRun,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');
  const unsurTampil =
    item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
      ? `Lainnya (${item.unsurLainnyaDetail})`
      : item.unsurPengusul;

  const makeRow = (label: string, value: string) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 32, type: WidthType.PERCENTAGE },
          children: [
            new Paragraph({
              children: [new TextRun({ text: label, bold: true, size: 20 })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 68, type: WidthType.PERCENTAGE },
          children: [
            new Paragraph({
              children: [new TextRun({ text: value || '-', size: 20 })],
            }),
          ],
        }),
      ],
    });

  const children: any[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: 'PEMERINTAH KOTA MEDAN',
          bold: true,
          size: 24,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: 'KECAMATAN MEDAN TUNTUNGAN · KELURAHAN MANGGA',
          bold: true,
          size: 24,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: 'USULAN MUSRENBANG KELURAHAN MANGGA TAHUN 2027',
          bold: true,
          size: 26,
          color: '065F46',
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 160 },
      children: [
        new TextRun({ text: `Nomor Tiket: ${item.id}   |   `, bold: true, size: 20 }),
        new TextRun({
          text: `Tanggal Pengajuan: ${formatTanggalId(item.createdAt)}`,
          size: 20,
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      },
      rows: [
        makeRow('Nama Lengkap Pengusul', item.namaPengusul),
        makeRow('Alamat Domisili', item.alamatDomisili),
        makeRow('Lingkungan', item.lingkungan),
        makeRow('Unsur / Perwakilan', unsurTampil),
        makeRow('Bidang Usulan', item.bidangUsulan),
        makeRow('Judul Usulan Kegiatan', item.judulUsulan),
        makeRow('Permasalahan / Alasan', item.permasalahan),
        makeRow('Lokasi Spesifik Usulan', item.lokasiSpesifik),
        makeRow('Koordinat Google Maps', item.koordinatGps?.trim() || '-'),
        makeRow('Tautan Google Maps', buildGoogleMapsLink(item.koordinatGps) || '-'),
        makeRow('Perkiraan Volume', item.volumeKegiatan),
        makeRow('Perkiraan Penerima Manfaat', item.penerimaManfaat),
        makeRow('Tingkat Urgensi', item.tingkatUrgensi),
        makeRow('Perkiraan Anggaran', item.perkiraanAnggaran || '-'),
        makeRow('Catatan Tambahan', item.catatanTambahan || '-'),
      ],
    }),
  ];

  if (item.fotoKondisi && item.fotoKondisi.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 240, after: 120 },
        children: [
          new TextRun({
            text: `Dokumentasi Kondisi Lapangan (${item.fotoKondisi.length} Foto)`,
            bold: true,
            size: 22,
          }),
        ],
      })
    );
    for (let i = 0; i < item.fotoKondisi.length; i++) {
      const normalized = await normalizeImageForPdf(item.fotoKondisi[i].dataUrl, 800);
      if (!normalized) continue;
      const bytes = dataUrlToUint8Array(normalized.dataUrl);
      if (!bytes) continue;
      const scale = Math.min(420 / normalized.width, 280 / normalized.height, 1);
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 40 },
          children: [
            new TextRun({
              text: `Foto ${i + 1}: ${item.fotoKondisi[i].fileName}`,
              size: 18,
              bold: true,
            }),
          ],
        }),
        new Paragraph({
          spacing: { after: 120 },
          children: [
            new ImageRun({
              type: 'jpg',
              data: bytes,
              transformation: {
                width: Math.round(normalized.width * scale),
                height: Math.round(normalized.height * scale),
              },
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return await Packer.toBlob(doc);
}

/**
 * Generate PDF Rekapitulasi Seluruh Usulan Musrenbang 2027 (Landscape A4)
 */
export async function generateMusrenbangRekapPdfBlob(
  items: UsulanMusrenbangItem[]
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 297;
  const pageHeight = 210;
  const marginX = 14;
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('REKAPITULASI USULAN MUSRENBANG KELURAHAN MANGGA TAHUN 2027', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Kecamatan Medan Tuntungan · Kota Medan', pageWidth / 2, y, { align: 'center' });
  y += 4;
  doc.setDrawColor(6, 95, 70);
  doc.setLineWidth(0.7);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  doc.setFontSize(9);
  doc.text(`Total Usulan: ${items.length}`, marginX, y);
  doc.text(`Dicetak/Diarsipkan: ${formatTanggalId()}`, pageWidth - marginX, y, {
    align: 'right',
  });
  y += 5;

  const cols = [
    { title: 'No', w: 10 },
    { title: 'Tiket & Tgl', w: 30 },
    { title: 'Pengusul & Lk', w: 46 },
    { title: 'Judul Usulan & Bidang', w: 68 },
    { title: 'Lokasi & Koordinat', w: 54 },
    { title: 'Volume & Manfaat', w: 39 },
    { title: 'Urgensi', w: 22 },
  ];

  const drawHeader = () => {
    let x = marginX;
    doc.setFillColor(209, 250, 229);
    doc.setDrawColor(148, 163, 184);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    const totalW = cols.reduce((s, c) => s + c.w, 0);
    doc.rect(marginX, y, totalW, 8, 'FD');
    cols.forEach((c) => {
      doc.text(c.title, x + 1.5, y + 5.2);
      doc.line(x, y, x, y + 8);
      x += c.w;
    });
    doc.line(x, y, x, y + 8);
    y += 8;
  };

  drawHeader();

  items.forEach((item, idx) => {
    const unsur =
      item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
        ? `Lainnya (${item.unsurLainnyaDetail})`
        : item.unsurPengusul;

    const cells = [
      [String(idx + 1)],
      doc.splitTextToSize(`${item.id}\n${formatTanggalId(item.createdAt)}`, cols[1].w - 3),
      doc.splitTextToSize(`${item.namaPengusul}\n${item.lingkungan}\n${unsur}`, cols[2].w - 3),
      doc.splitTextToSize(
        `${item.judulUsulan}\n[${item.bidangUsulan}]\nMasalah: ${item.permasalahan}`,
        cols[3].w - 3
      ),
      doc.splitTextToSize(`${item.lokasiSpesifik}\nGPS: ${item.koordinatGps?.trim() || '-'}`, cols[4].w - 3),
      doc.splitTextToSize(
        `Vol: ${item.volumeKegiatan}\nManfaat: ${item.penerimaManfaat}\nAngg: ${item.perkiraanAnggaran || '-'}`,
        cols[5].w - 3
      ),
      doc.splitTextToSize(item.tingkatUrgensi, cols[6].w - 3),
    ];

    const maxLines = Math.max(...cells.map((c) => c.length));
    const rowH = Math.max(8, maxLines * 4 + 3);

    if (y + rowH > pageHeight - 14) {
      doc.addPage();
      y = 16;
      drawHeader();
    }

    let x = marginX;
    const totalW = cols.reduce((s, c) => s + c.w, 0);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, totalW, rowH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);

    cells.forEach((lines, ci) => {
      doc.text(lines, x + 1.5, y + 4.2);
      doc.line(x, y, x, y + rowH);
      x += cols[ci].w;
    });
    doc.line(x, y, x, y + rowH);
    y += rowH;
  });

  return doc.output('blob');
}

/**
 * Generate Word (.docx) Rekapitulasi Seluruh Usulan Musrenbang 2027
 */
export async function generateMusrenbangRekapDocxBlob(
  items: UsulanMusrenbangItem[]
): Promise<Blob> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');
  const headerRow = new TableRow({
    children: [
      'No',
      'Tiket & Lingkungan',
      'Pengusul & Unsur',
      'Judul Usulan & Masalah',
      'Lokasi & Koordinat',
      'Volume, Manfaat & Urgensi',
    ].map(
      (label) =>
        new TableCell({
          shading: { fill: 'D1FAE5' },
          children: [
            new Paragraph({
              children: [new TextRun({ text: label, bold: true, size: 18 })],
            }),
          ],
        })
    ),
  });

  const dataRows = items.map((item, idx) => {
    const unsur =
      item.unsurPengusul === 'Lainnya' && item.unsurLainnyaDetail
        ? `Lainnya (${item.unsurLainnyaDetail})`
        : item.unsurPengusul;

    const cellVals = [
      String(idx + 1),
      `${item.id}\n${item.lingkungan}\n${formatTanggalId(item.createdAt)}`,
      `${item.namaPengusul}\n${unsur}\n${item.alamatDomisili}`,
      `${item.judulUsulan}\n(${item.bidangUsulan})\nMasalah: ${item.permasalahan}`,
      `${item.lokasiSpesifik}\nGPS: ${item.koordinatGps?.trim() || '-'}`,
      `Vol: ${item.volumeKegiatan}\nManfaat: ${item.penerimaManfaat}\nUrgensi: ${item.tingkatUrgensi}\nAnggaran: ${item.perkiraanAnggaran || '-'}`,
    ];

    return new TableRow({
      children: cellVals.map(
        (val) =>
          new TableCell({
            children: val.split('\n').map(
              (line) =>
                new Paragraph({
                  children: [new TextRun({ text: line, size: 18 })],
                })
            ),
          })
      ),
    });
  });

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'REKAPITULASI USULAN MUSRENBANG KELURAHAN MANGGA TAHUN 2027',
                bold: true,
                size: 24,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: 'Kecamatan Medan Tuntungan · Kota Medan',
                size: 20,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...dataRows],
          }),
        ],
      },
    ],
  });

  return await Packer.toBlob(doc);
}

/**
 * Arsipkan 1 Usulan Musrenbang (PDF + Word .docx) ke Folder Google Drive 1I2p49JTO87qYlVUe7XOuizSUknm-6Ldr
 */
export async function archiveMusrenbangItemToDrive(
  item: UsulanMusrenbangItem
): Promise<MusrenbangDriveResult> {
  const token = await getGoogleAccessToken();
  if (!token) {
    return {
      status: 'needs_auth',
      message:
        'Hubungkan akun Google Anda terlebih dahulu melalui tombol Sign in with Google di atas agar hasil usulan dapat langsung disimpan ke folder Google Drive tujuan.',
    };
  }

  try {
    const safeTitle = sanitizeFilePart(item.judulUsulan, 32);
    const pdfFileName = `Musrenbang_2027_${item.id}_${safeTitle}.pdf`;
    const docxFileName = `Musrenbang_2027_${item.id}_${safeTitle}.docx`;

    const [pdfBlob, docxBlob] = await Promise.all([
      generateMusrenbangItemPdfBlob(item),
      generateMusrenbangItemDocxBlob(item),
    ]);

    const [uploadedPdf, uploadedDocx] = await Promise.all([
      uploadBlobToDriveFolder(
        token,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        pdfBlob,
        pdfFileName,
        PDF_MIME
      ),
      uploadBlobToDriveFolder(
        token,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        docxBlob,
        docxFileName,
        DOCX_MIME
      ),
    ]);

    const archivedAt = new Date().toISOString();
    await updateMusrenbangItemMetadata(item.id, {
      drivePdfUrl: uploadedPdf.webViewLink,
      driveDocxUrl: uploadedDocx.webViewLink,
      driveArchivedAt: archivedAt,
    });

    return {
      status: 'uploaded',
      pdfUrl: uploadedPdf.webViewLink,
      docxUrl: uploadedDocx.webViewLink,
      pdfFileName,
      docxFileName,
      message: `Hasil usulan ${item.id} (PDF & Word .docx) berhasil disimpan ke folder Google Drive Kelurahan.`,
    };
  } catch (err: any) {
    if (err instanceof DriveAuthError || err?.status === 401) {
      clearGoogleAccessToken();
      return {
        status: 'needs_auth',
        message: 'Sesi Google Drive berakhir. Silakan klik "Sign in with Google" kembali.',
      };
    }
    return {
      status: 'error',
      message: err?.message || 'Gagal menyimpan hasil usulan ke Google Drive.',
    };
  }
}

/**
 * Arsipkan Rekap Keseluruhan Usulan Musrenbang 2027 (PDF + Word .docx) ke Folder Google Drive
 */
export async function archiveMusrenbangRekapToDrive(
  items: UsulanMusrenbangItem[]
): Promise<MusrenbangDriveResult> {
  const token = await getGoogleAccessToken();
  if (!token) {
    return {
      status: 'needs_auth',
      message:
        'Hubungkan akun Google Anda terlebih dahulu melalui tombol Sign in with Google di atas untuk mengarsipkan rekap ke Google Drive.',
    };
  }

  try {
    const dateTag = new Date().toISOString().slice(0, 10);
    const pdfFileName = `Rekap_Musrenbang_Mangga_2027_${dateTag}.pdf`;
    const docxFileName = `Rekap_Musrenbang_Mangga_2027_${dateTag}.docx`;

    const pdfBlob = await generateMusrenbangRekapPdfBlob(items);
    const docxBlob = await generateMusrenbangRekapDocxBlob(items);

    const [uploadedPdf, uploadedDocx] = await Promise.all([
      uploadBlobToDriveFolder(
        token,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        pdfBlob,
        pdfFileName,
        PDF_MIME
      ),
      uploadBlobToDriveFolder(
        token,
        SURAT_PRINT_DRIVE_FOLDER_ID,
        docxBlob,
        docxFileName,
        DOCX_MIME
      ),
    ]);

    return {
      status: 'uploaded',
      pdfUrl: uploadedPdf.webViewLink,
      docxUrl: uploadedDocx.webViewLink,
      pdfFileName,
      docxFileName,
      message: `Rekap ${items.length} usulan Musrenbang 2027 (PDF & Word .docx) berhasil disimpan ke folder Google Drive tujuan.`,
    };
  } catch (err: any) {
    if (err instanceof DriveAuthError || err?.status === 401) {
      clearGoogleAccessToken();
      return {
        status: 'needs_auth',
        message: 'Sesi Google Drive berakhir. Silakan klik "Sign in with Google" kembali.',
      };
    }
    return {
      status: 'error',
      message: err?.message || 'Gagal mengarsipkan rekap Musrenbang ke Google Drive.',
    };
  }
}
