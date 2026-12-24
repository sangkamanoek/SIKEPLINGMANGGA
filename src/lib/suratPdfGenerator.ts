import { PermohonanSurat } from '../types';
import { resolvePenandatangan } from './layananWargaService';

function formatTanggalIndo(raw?: string, fallbackToday = false): string {
  if (!raw) {
    if (!fallbackToday) return '.....................';
    return new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return String(raw);
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

async function normalizeImageForPdf(
  dataUrl: string,
  maxDim = 1100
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
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({ dataUrl: jpegUrl, width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export function buildSuratPdfFileName(permohonan: PermohonanSurat): string {
  const safeJenis = (permohonan.jenisSuratId || 'surat')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .toUpperCase();
  const safeName = (permohonan.namaPemohon || 'Warga')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safeId = (permohonan.id || 'DOC').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `Surat_${safeJenis}_${safeName}_${safeId}.pdf`;
}

export async function generateSuratPdfBlob(permohonan: PermohonanSurat): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const isUsaha = permohonan.jenisSuratId === 'domisili_usaha';
  const isDiri = permohonan.jenisSuratId === 'domisili_diri';
  const isPenghasilan = permohonan.jenisSuratId === 'penghasilan';

  let judulSurat = 'SURAT KETERANGAN';
  if (isUsaha) judulSurat = 'SURAT KETERANGAN DOMISILI USAHA';
  else if (isDiri) judulSurat = 'SURAT KETERANGAN DOMISILI DIRI';
  else if (isPenghasilan) judulSurat = 'SURAT KETERANGAN';
  else if (permohonan.namaJenisSurat) judulSurat = permohonan.namaJenisSurat.toUpperCase();

  const prefixDefault = isPenghasilan ? '400.9.11.3/' : permohonan.prefixNomorSurat || '400.12.2.1/';
  const nomorSurat = permohonan.nomorSuratResmi
    ? permohonan.nomorSuratResmi
    : isPenghasilan
    ? `${prefixDefault}        `
    : `${prefixDefault}......../KM/2026`;

  const tanggalLahirIndo = formatTanggalIndo(permohonan.tanggalLahir, false);
  const tanggalSuratIndo = formatTanggalIndo(permohonan.tanggalSurat, true);
  const tanggalPernyataanIndo = formatTanggalIndo(permohonan.tanggalPernyataan, false);

  const signer = resolvePenandatangan(permohonan);
  const namaPejabat = signer.nama;
  const barisAtasPejabat = signer.barisAtas;
  const jabatanPejabat = signer.jabatan;
  const pangkatPejabat = signer.pangkat;
  const nipPejabat = signer.nipDisplay;

  const lingkunganAngka = String(
    permohonan.nomorLingkungan ||
      (permohonan.lingkungan || '').replace(/^Lingkungan\s*/i, '') ||
      '-'
  );

  const pageWidth = 210;
  const marginLeft = 22;
  const marginRight = 20;
  const contentWidth = pageWidth - marginLeft - marginRight;
  let y = 18;

  // KOP SURAT
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('PEMERINTAH KOTA MEDAN', pageWidth / 2, y, { align: 'center' });
  y += 5.5;
  doc.setFontSize(14);
  doc.text('KECAMATAN MEDAN TUNTUNGAN', pageWidth / 2, y, { align: 'center' });
  y += 6.5;
  doc.setFontSize(17);
  doc.text('KELURAHAN MANGGA', pageWidth / 2, y, { align: 'center' });
  y += 4.5;
  doc.setFont('times', 'italic');
  doc.setFontSize(9.5);
  doc.text('Jalan Robert Manurung No. 1 Medan - Kode Pos 20135', pageWidth / 2, y, {
    align: 'center',
  });
  y += 3;
  doc.setLineWidth(0.75);
  doc.line(marginLeft, y, pageWidth - marginRight, y);
  doc.setLineWidth(0.25);
  doc.line(marginLeft, y + 0.9, pageWidth - marginRight, y + 0.9);
  y += 9;

  // JUDUL SURAT & NOMOR
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text(judulSurat, pageWidth / 2, y, { align: 'center' });
  const titleWidth = doc.getTextWidth(judulSurat);
  doc.setLineWidth(0.35);
  doc.line((pageWidth - titleWidth) / 2, y + 0.8, (pageWidth + titleWidth) / 2, y + 0.8);
  y += 5.5;
  doc.setFontSize(11.5);
  doc.text(`Nomor : ${nomorSurat}`, pageWidth / 2, y, { align: 'center' });
  y += 10;

  // Helper untuk baris data
  const drawDataRow = (label: string, value: string, extraLine?: string, boldVal = false) => {
    const labelX = marginLeft + (isPenghasilan ? 2 : 0);
    const colonX = marginLeft + 56;
    const valX = marginLeft + 60;
    const valMaxWidth = pageWidth - marginRight - valX;

    doc.setFont('times', 'normal');
    doc.setFontSize(11.5);
    doc.text(label, labelX, y);
    doc.text(':', colonX, y);

    doc.setFont('times', boldVal ? 'bold' : 'normal');
    const wrapped = doc.splitTextToSize(value || '-', valMaxWidth);
    doc.text(wrapped, valX, y);
    y += Math.max(1, wrapped.length) * 5.2;

    if (extraLine) {
      doc.setFont('times', 'normal');
      const wrappedExtra = doc.splitTextToSize(extraLine, valMaxWidth);
      doc.text(wrappedExtra, valX, y);
      y += Math.max(1, wrappedExtra.length) * 5.2;
    }
    y += 0.6;
  };

  const drawJustifiedParagraph = (text: string, indentFirst = false) => {
    doc.setFont('times', 'normal');
    doc.setFontSize(11.5);
    const finalText = indentFirst ? `        ${text}` : text;
    const lines = doc.splitTextToSize(finalText, contentWidth);
    doc.text(lines, marginLeft, y, { align: 'justify', maxWidth: contentWidth });
    y += lines.length * 5.4 + 3.2;
  };

  if (isPenghasilan) {
    drawJustifiedParagraph(
      'Kepala Kelurahan Mangga Kecamatan Medan Tuntungan dengan ini menerangkan bahwa  :',
      false
    );
    y += 1;

    drawDataRow('1. Nama Lengkap', (permohonan.namaPemohon || '').toUpperCase(), undefined, true);
    drawDataRow('2. Jenis Kelamin', permohonan.jenisKelamin);
    drawDataRow('3. Tempat/ Tgl. Lahir', `${permohonan.tempatLahir}, ${tanggalLahirIndo}`);
    drawDataRow('4. N I K', permohonan.nikPemohon);
    drawDataRow('5. Kewarganegaraan', permohonan.kewarganegaraan || 'Indonesia');
    drawDataRow('6. Agama', permohonan.agama);
    drawDataRow('7. Pekerjaan', permohonan.pekerjaan);
    drawDataRow('8. Alamat', permohonan.alamat, 'Kelurahan Mangga Kecamatan Medan Tuntungan');

    y += 3;
    drawJustifiedParagraph(
      `Sesuai dengan data tersebut diatas dan berdasarkan Surat Pengantar Kepala Lingkungan ${lingkunganAngka} Nomor : ${
        permohonan.nomorSuratPengantar || '......'
      } adalah benar berdomisili pada alamat tersebut diatas.`
    );
    drawJustifiedParagraph(
      `Surat keterangan ini diberikan kepadanya berdasarkan pernyataan an. ${
        permohonan.namaPemohon
      } tanggal ${tanggalPernyataanIndo} bahwa sampai dengan saat sekarang ini yang bersangkutan mempunyai penghasilan sebesar ${
        permohonan.penghasilanPerBulan || '-'
      } per bulan dan tanggungan ${permohonan.jumlahTanggungan ?? '-'} orang anak. Surat Keterangan ini diberikan untuk ${
        permohonan.tujuanPermohonan || '-'
      }.`
    );
    drawJustifiedParagraph(
      'Demikian Surat Keterangan ini diperbuat untuk dapat dipergunakan sebagaimana mestinya.'
    );
  } else {
    drawJustifiedParagraph(
      'Yang bertanda tangan di bawah ini Lurah Mangga Kecamatan Medan Tuntungan Kota Medan, dengan ini menerangkan bahwa :',
      true
    );
    drawDataRow('Nama Lengkap', permohonan.namaPemohon, undefined, true);
    drawDataRow('Nomor Induk Kependudukan (NIK)', permohonan.nikPemohon);
    drawDataRow('Tempat / Tanggal Lahir', `${permohonan.tempatLahir}, ${tanggalLahirIndo}`);
    drawDataRow('Jenis Kelamin', permohonan.jenisKelamin);
    drawDataRow('Kewarganegaraan', permohonan.kewarganegaraan || 'Indonesia');
    drawDataRow('Agama', permohonan.agama);
    drawDataRow('Pekerjaan', permohonan.pekerjaan);
    drawDataRow('Alamat Sesuai KTP', permohonan.alamat);
    drawDataRow('Wilayah Lingkungan', permohonan.lingkungan);

    y += 2;
    const midText = isUsaha
      ? `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${
          permohonan.nomorSuratPengantar || '......'
        } dan Surat Pernyataan Tanggal ${tanggalPernyataanIndo}, bahwa yang bersangkutan benar memiliki / membuka usaha dengan rincian :`
      : isDiri
      ? `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${
          permohonan.nomorSuratPengantar || '......'
        }, bahwa yang bersangkutan adalah benar warga yang berdomisili dan bertempat tinggal pada alamat :`
      : `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${
          permohonan.nomorSuratPengantar || '......'
        }, bahwa nama tersebut di atas adalah benar warga Kelurahan Mangga Kecamatan Medan Tuntungan Kota Medan.`;
    drawJustifiedParagraph(midText, true);

    if (isUsaha) {
      drawDataRow(
        'Nama Pemilik Pernyataan',
        permohonan.namaPemilikPernyataan || permohonan.namaPemohon
      );
      drawDataRow('Jenis / Bidang Usaha', permohonan.jenisUsaha || '-');
      drawDataRow('Alamat Lokasi Usaha', permohonan.alamatUsaha || '-');
    } else if (isDiri) {
      drawDataRow(
        'Alamat Domisili Sekarang',
        permohonan.alamatDomisili || permohonan.alamat,
        undefined,
        true
      );
    } else if (permohonan.keteranganTambahan) {
      drawDataRow('Keterangan', permohonan.keteranganTambahan);
    }

    y += 2;
    drawJustifiedParagraph(
      `Surat Keterangan ini diberikan kepada yang bersangkutan untuk keperluan : ${
        permohonan.tujuanPermohonan || '-'
      }.`,
      true
    );
    drawJustifiedParagraph(
      'Demikian Surat Keterangan ini diperbuat dengan sebenarnya untuk dapat dipergunakan seperlunya.',
      true
    );
  }

  // TANDA TANGAN PEJABAT
  if (y > 235) {
    doc.addPage();
    y = 24;
  } else {
    y += 8;
  }

  const sigX = 118;
  doc.setFont('times', 'normal');
  doc.setFontSize(11.5);
  doc.text(`Medan, ${tanggalSuratIndo}`, sigX, y);
  y += 5.2;
  if (barisAtasPejabat) {
    doc.setFont('times', 'normal');
    doc.text(barisAtasPejabat, sigX, y);
    y += 5.2;
  }
  doc.setFont('times', 'normal');
  doc.text(jabatanPejabat, sigX, y);
  y += 22;

  doc.setFont('times', 'bold');
  doc.text(namaPejabat, sigX, y);
  if (!isPenghasilan) {
    const nameW = doc.getTextWidth(namaPejabat);
    doc.setLineWidth(0.3);
    doc.line(sigX, y + 0.8, sigX + nameW, y + 0.8);
  }
  y += 5;

  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text(pangkatPejabat, sigX, y);
  y += 4.8;
  doc.text(nipPejabat, sigX, y);

  // HALAMAN LAMPIRAN FOTO BERKAS
  const [kkImg, ktpImg, pengantarImg, pbbImg, pernyataanImg] = await Promise.all([
    normalizeImageForPdf(permohonan.fotoKK),
    normalizeImageForPdf(permohonan.fotoKTP),
    normalizeImageForPdf(permohonan.fotoPengantar),
    normalizeImageForPdf(permohonan.fotoPBB),
    isPenghasilan || permohonan.fotoPernyataan
      ? normalizeImageForPdf(permohonan.fotoPernyataan || '')
      : Promise.resolve(null),
  ]);

  doc.addPage();
  let ly = 20;
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.text('LAMPIRAN :', marginLeft, ly);
  ly += 8;

  const drawAttachmentImg = (
    title: string,
    imgData: { dataUrl: string; width: number; height: number } | null,
    x: number,
    yPos: number,
    maxW: number,
    maxH: number,
    emptyText: string
  ): number => {
    doc.setFont('times', 'bold');
    doc.setFontSize(10.5);
    doc.text(title, x, yPos);
    const boxY = yPos + 3;
    if (imgData) {
      const ratio = Math.min(maxW / imgData.width, maxH / imgData.height);
      const drawW = imgData.width * ratio;
      const drawH = imgData.height * ratio;
      doc.addImage(imgData.dataUrl, 'JPEG', x, boxY, drawW, drawH);
      return boxY + drawH + 5;
    } else {
      doc.setFont('times', 'italic');
      doc.setFontSize(9.5);
      doc.text(emptyText, x, boxY + 5);
      return boxY + 12;
    }
  };

  // Row 1: 1. KARTU KELUARGA & 2. KARTU TANDA PENDUDUK (side by side)
  const colW = (contentWidth - 8) / 2;
  const endY1 = drawAttachmentImg(
    '1. KARTU KELUARGA',
    kkImg,
    marginLeft,
    ly,
    colW,
    58,
    '(Tidak ada lampiran foto KK)'
  );
  const endY2 = drawAttachmentImg(
    '2. KARTU TANDA PENDUDUK',
    ktpImg,
    marginLeft + colW + 8,
    ly,
    colW,
    58,
    '(Tidak ada lampiran foto KTP)'
  );
  ly = Math.max(endY1, endY2) + 2;
  doc.setLineWidth(0.3);
  doc.line(marginLeft, ly, pageWidth - marginRight, ly);
  ly += 7;

  // 3. SURAT PENGANTAR KEPALA LINGKUNGAN
  if (ly > 210) {
    doc.addPage();
    ly = 20;
  }
  ly = drawAttachmentImg(
    '3. SURAT PENGANTAR KEPALA LINGKUNGAN',
    pengantarImg,
    marginLeft,
    ly,
    contentWidth,
    68,
    '(Tidak ada lampiran surat pengantar)'
  );
  doc.line(marginLeft, ly, pageWidth - marginRight, ly);
  ly += 7;

  // 4. BUKTI LUNAS PBB
  if (ly > 205) {
    doc.addPage();
    ly = 20;
  }
  ly = drawAttachmentImg(
    '4. BUKTI LUNAS PBB',
    pbbImg,
    marginLeft,
    ly,
    contentWidth,
    68,
    '(Tidak ada lampiran bukti lunas PBB)'
  );

  // 5. SURAT PERNYATAAN
  if (isPenghasilan || permohonan.fotoPernyataan) {
    doc.line(marginLeft, ly, pageWidth - marginRight, ly);
    ly += 7;
    if (ly > 205) {
      doc.addPage();
      ly = 20;
    }
    drawAttachmentImg(
      '5. SURAT PERNYATAAN',
      pernyataanImg,
      marginLeft,
      ly,
      contentWidth,
      68,
      '(Tidak ada lampiran surat pernyataan)'
    );
  }

  return doc.output('blob');
}
