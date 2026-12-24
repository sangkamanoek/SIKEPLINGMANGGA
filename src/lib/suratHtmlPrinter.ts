/**
 * suratHtmlPrinter.ts
 * Utilitas cetak draf surat langsung di browser dengan format resmi Kelurahan Mangga
 */

import { PermohonanSurat } from '../types';
import { resolvePenandatangan } from './layananWargaService';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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
  if (Number.isNaN(parsed.getTime())) return escapeHtml(raw);
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function openPrintDialogSurat(permohonan: PermohonanSurat): void {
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
    ? escapeHtml(permohonan.nomorSuratResmi)
    : isPenghasilan
    ? `${escapeHtml(prefixDefault)}&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;`
    : `${escapeHtml(prefixDefault)}......../KM/2026`;

  const tanggalLahirIndo = formatTanggalIndo(permohonan.tanggalLahir, false);
  const tanggalSuratIndo = formatTanggalIndo(permohonan.tanggalSurat, true);
  const tanggalPernyataanIndo = formatTanggalIndo(permohonan.tanggalPernyataan, false);

  const signer = resolvePenandatangan(permohonan);
  const namaPejabat = escapeHtml(signer.nama);
  const barisAtasPejabat = signer.barisAtas ? escapeHtml(signer.barisAtas) : '';
  const jabatanPejabat = escapeHtml(signer.jabatan);
  const pangkatPejabat = escapeHtml(signer.pangkat);
  const nipPejabat = escapeHtml(signer.nipDisplay);

  const ttdBlockHtml = `
  <div class="ttd-container">
    <div class="ttd-box">
      <div>Medan, ${tanggalSuratIndo}</div>
      ${barisAtasPejabat ? `<div style="margin-top: 3px;">${barisAtasPejabat}</div>` : ''}
      <div style="${barisAtasPejabat ? '' : 'margin-top: 3px;'}">${jabatanPejabat}</div>
      <div class="ttd-pejabat-nama">${namaPejabat}</div>
      <div>${pangkatPejabat}</div>
      <div>${nipPejabat}</div>
    </div>
  </div>
  `;

  const lingkunganAngka = escapeHtml(
    permohonan.nomorLingkungan ||
      (permohonan.lingkungan || '').replace(/^Lingkungan\s*/i, '') ||
      '-'
  );

  const lampiranSectionHtml = `
  <div class="lampiran-page">
    <div class="lampiran-title">LAMPIRAN :</div>
    <div class="lampiran-grid-2">
      <div class="lampiran-item">
        <div class="lampiran-label">1. KARTU KELUARGA</div>
        ${
          permohonan.fotoKK
            ? `<img src="${permohonan.fotoKK}" alt="Foto Kartu Keluarga" class="lampiran-img" />`
            : `<div class="lampiran-empty">Tidak ada lampiran foto KK</div>`
        }
      </div>
      <div class="lampiran-item">
        <div class="lampiran-label">2. KARTU TANDA PENDUDUK</div>
        ${
          permohonan.fotoKTP
            ? `<img src="${permohonan.fotoKTP}" alt="Foto KTP" class="lampiran-img" />`
            : `<div class="lampiran-empty">Tidak ada lampiran foto KTP</div>`
        }
      </div>
    </div>

    <div class="lampiran-divider"></div>

    <div class="lampiran-item-full">
      <div class="lampiran-label">3. SURAT PENGANTAR KEPALA LINGKUNGAN</div>
      ${
        permohonan.fotoPengantar
          ? `<img src="${permohonan.fotoPengantar}" alt="Foto Surat Pengantar" class="lampiran-img-large" />`
          : `<div class="lampiran-empty">Tidak ada lampiran surat pengantar</div>`
      }
    </div>

    <div class="lampiran-divider"></div>

    <div class="lampiran-item-full">
      <div class="lampiran-label">4. BUKTI LUNAS PBB</div>
      ${
        permohonan.fotoPBB
          ? `<img src="${permohonan.fotoPBB}" alt="Foto Bukti PBB" class="lampiran-img-large" />`
          : `<div class="lampiran-empty">Tidak ada lampiran bukti lunas PBB</div>`
      }
    </div>

    ${
      isPenghasilan || permohonan.fotoPernyataan
        ? `
    <div class="lampiran-divider"></div>
    <div class="lampiran-item-full">
      <div class="lampiran-label">5. SURAT PERNYATAAN</div>
      ${
        permohonan.fotoPernyataan
          ? `<img src="${permohonan.fotoPernyataan}" alt="Foto Surat Pernyataan" class="lampiran-img-large" />`
          : `<div class="lampiran-empty">Tidak ada lampiran surat pernyataan</div>`
      }
    </div>
    `
        : ''
    }
  </div>
  `;

  const bodyHtml = isPenghasilan
    ? `
  <div class="kop-container">
    <div class="kop-instansi1">PEMERINTAH KOTA MEDAN</div>
    <div class="kop-instansi2">KECAMATAN MEDAN TUNTUNGAN</div>
    <div class="kop-instansi3">KELURAHAN MANGGA</div>
    <div class="kop-alamat">Jalan Robert Manurung No. 1 Medan - Kode Pos 20135</div>
  </div>

  <div class="judul-surat">
    <h2>${escapeHtml(judulSurat)}</h2>
    <p>Nomor : ${nomorSurat}</p>
  </div>

  <p class="paragraf-pembuka-flat">
    Kepala Kelurahan Mangga Kecamatan Medan Tuntungan dengan ini menerangkan bahwa &nbsp;:
  </p>

  <table class="data-table">
    <tr>
      <td class="td-label-num">1. Nama Lengkap</td>
      <td class="td-colon">:</td>
      <td class="td-value"><strong>${escapeHtml((permohonan.namaPemohon || '').toUpperCase())}</strong></td>
    </tr>
    <tr>
      <td class="td-label-num">2. Jenis Kelamin</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.jenisKelamin)}</td>
    </tr>
    <tr>
      <td class="td-label-num">3. Tempat/ Tgl. Lahir</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.tempatLahir)}, ${tanggalLahirIndo}</td>
    </tr>
    <tr>
      <td class="td-label-num">4. N I K</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.nikPemohon)}</td>
    </tr>
    <tr>
      <td class="td-label-num">5. Kewarganegaraan</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.kewarganegaraan || 'Indonesia')}</td>
    </tr>
    <tr>
      <td class="td-label-num">6. Agama</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.agama)}</td>
    </tr>
    <tr>
      <td class="td-label-num">7. Pekerjaan</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.pekerjaan)}</td>
    </tr>
    <tr>
      <td class="td-label-num">8. Alamat</td>
      <td class="td-colon">:</td>
      <td class="td-value">
        ${escapeHtml(permohonan.alamat)}<br/>
        Kelurahan Mangga Kecamatan Medan Tuntungan
      </td>
    </tr>
  </table>

  <p class="paragraf-narasi">
    Sesuai dengan data tersebut diatas dan berdasarkan Surat Pengantar Kepala Lingkungan ${lingkunganAngka} Nomor : ${escapeHtml(
        permohonan.nomorSuratPengantar || '......'
      )} adalah benar berdomisili pada alamat tersebut diatas.
  </p>

  <p class="paragraf-narasi">
    Surat keterangan ini diberikan kepadanya berdasarkan pernyataan an. ${escapeHtml(
      permohonan.namaPemohon
    )} tanggal ${tanggalPernyataanIndo} bahwa sampai dengan saat sekarang ini yang bersangkutan mempunyai penghasilan sebesar ${escapeHtml(
        permohonan.penghasilanPerBulan || '-'
      )} per bulan dan tanggungan ${escapeHtml(
        permohonan.jumlahTanggungan ?? '-'
      )} orang anak. Surat Keterangan ini diberikan untuk ${escapeHtml(
        permohonan.tujuanPermohonan || '-'
      )}.
  </p>

  <p class="paragraf-narasi">
    Demikian Surat Keterangan ini diperbuat untuk dapat dipergunakan sebagaimana mestinya.
  </p>

  ${ttdBlockHtml}

  ${lampiranSectionHtml}
  `
    : `
  <div class="kop-container">
    <div class="kop-instansi1">PEMERINTAH KOTA MEDAN</div>
    <div class="kop-instansi2">KECAMATAN MEDAN TUNTUNGAN</div>
    <div class="kop-instansi3">KELURAHAN MANGGA</div>
    <div class="kop-alamat">Jalan Robert Manurung No. 1 Medan - Kode Pos 20135</div>
  </div>

  <div class="judul-surat">
    <h2>${escapeHtml(judulSurat)}</h2>
    <p>Nomor : ${nomorSurat}</p>
  </div>

  <div class="paragraf-pembuka">
    Yang bertanda tangan di bawah ini Lurah Mangga Kecamatan Medan Tuntungan Kota Medan, dengan ini menerangkan bahwa :
  </div>

  <table class="data-table">
    <tr>
      <td class="td-label">Nama Lengkap</td>
      <td class="td-colon">:</td>
      <td class="td-value"><strong>${escapeHtml(permohonan.namaPemohon)}</strong></td>
    </tr>
    <tr>
      <td class="td-label">Nomor Induk Kependudukan (NIK)</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.nikPemohon)}</td>
    </tr>
    <tr>
      <td class="td-label">Tempat / Tanggal Lahir</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.tempatLahir)}, ${tanggalLahirIndo}</td>
    </tr>
    <tr>
      <td class="td-label">Jenis Kelamin</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.jenisKelamin)}</td>
    </tr>
    <tr>
      <td class="td-label">Kewarganegaraan</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.kewarganegaraan || 'Indonesia')}</td>
    </tr>
    <tr>
      <td class="td-label">Agama</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.agama)}</td>
    </tr>
    <tr>
      <td class="td-label">Pekerjaan</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.pekerjaan)}</td>
    </tr>
    <tr>
      <td class="td-label">Alamat Sesuai KTP</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.alamat)}</td>
    </tr>
    <tr>
      <td class="td-label">Wilayah Lingkungan</td>
      <td class="td-colon">:</td>
      <td class="td-value">${escapeHtml(permohonan.lingkungan)}</td>
    </tr>
  </table>

  <div class="paragraf-pembuka">
    ${
      isUsaha
        ? `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${escapeHtml(
            permohonan.nomorSuratPengantar || '......'
          )} dan Surat Pernyataan Tanggal ${tanggalPernyataanIndo}, bahwa yang bersangkutan benar memiliki / membuka usaha dengan rincian :`
        : isDiri
        ? `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${escapeHtml(
            permohonan.nomorSuratPengantar || '......'
          )}, bahwa yang bersangkutan adalah benar warga yang berdomisili dan bertempat tinggal pada alamat :`
        : `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${escapeHtml(
            permohonan.nomorSuratPengantar || '......'
          )}, bahwa nama tersebut di atas adalah benar warga Kelurahan Mangga Kecamatan Medan Tuntungan Kota Medan.`
    }
  </div>

  <table class="data-table">
    ${
      isUsaha
        ? `
      <tr>
        <td class="td-label">Nama Pemilik Pernyataan</td>
        <td class="td-colon">:</td>
        <td class="td-value">${escapeHtml(permohonan.namaPemilikPernyataan || permohonan.namaPemohon)}</td>
      </tr>
      <tr>
        <td class="td-label">Jenis / Bidang Usaha</td>
        <td class="td-colon">:</td>
        <td class="td-value">${escapeHtml(permohonan.jenisUsaha || '-')}</td>
      </tr>
      <tr>
        <td class="td-label">Alamat Lokasi Usaha</td>
        <td class="td-colon">:</td>
        <td class="td-value">${escapeHtml(permohonan.alamatUsaha || '-')}</td>
      </tr>
      `
        : isDiri
        ? `
      <tr>
        <td class="td-label">Alamat Domisili Sekarang</td>
        <td class="td-colon">:</td>
        <td class="td-value"><strong>${escapeHtml(permohonan.alamatDomisili || permohonan.alamat)}</strong></td>
      </tr>
      `
        : permohonan.keteranganTambahan
        ? `
      <tr>
        <td class="td-label">Keterangan</td>
        <td class="td-colon">:</td>
        <td class="td-value">${escapeHtml(permohonan.keteranganTambahan)}</td>
      </tr>
      `
        : ''
    }
  </table>

  <div class="paragraf-pembuka">
    Surat Keterangan ini diberikan kepada yang bersangkutan untuk keperluan : <strong>${escapeHtml(
      permohonan.tujuanPermohonan || '-'
    )}</strong>.
  </div>

  <div class="paragraf-pembuka" style="margin-top: 14px;">
    Demikian Surat Keterangan ini diperbuat dengan sebenarnya untuk dapat dipergunakan seperlunya.
  </div>

  ${ttdBlockHtml}

  ${lampiranSectionHtml}
  `;

  const htmlContent = `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(judulSurat)} - ${escapeHtml(permohonan.namaPemohon)}</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 20mm 18mm 25mm;
    }
    body {
      font-family: 'Times New Roman', Times, serif;
      font-size: 12pt;
      line-height: 1.45;
      color: #000;
      background: #fff;
      margin: 0;
      padding: 20px;
    }
    .kop-container {
      text-align: center;
      border-bottom: 3px double #000;
      padding-bottom: 6px;
      margin-bottom: 18px;
    }
    .kop-instansi1 { font-size: 13pt; font-weight: bold; letter-spacing: 0.5px; }
    .kop-instansi2 { font-size: 14pt; font-weight: bold; }
    .kop-instansi3 { font-size: 17pt; font-weight: bold; margin-top: 2px; }
    .kop-alamat { font-size: 9.5pt; font-style: italic; margin-top: 3px; }
    .judul-surat {
      text-align: center;
      margin: 18px 0 16px 0;
    }
    .judul-surat h2 {
      font-size: 13pt;
      font-weight: bold;
      text-decoration: underline;
      margin: 0;
      letter-spacing: 0.5px;
    }
    .judul-surat p {
      font-size: 11.5pt;
      font-weight: bold;
      margin: 3px 0 0 0;
    }
    .paragraf-pembuka {
      text-align: justify;
      text-indent: 32px;
      margin-bottom: 12px;
    }
    .paragraf-pembuka-flat {
      text-align: justify;
      margin: 0 0 14px 0;
    }
    .paragraf-narasi {
      text-align: justify;
      margin: 0 0 10px 0;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
    }
    table.data-table td {
      vertical-align: top;
      padding: 2.5px 0;
    }
    .td-label { width: 32%; }
    .td-label-num { width: 33%; padding-left: 8px; }
    .td-colon { width: 3%; }
    .td-value { width: 64%; }
    .ttd-container {
      width: 100%;
      margin-top: 28px;
      display: flex;
      justify-content: flex-end;
    }
    .ttd-box {
      width: 280px;
      text-align: left;
      padding-left: 20px;
    }
    .ttd-pejabat-nama {
      font-weight: bold;
      text-decoration: underline;
      margin-top: 64px;
      margin-bottom: 2px;
    }
    .lampiran-page {
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1.5px solid #000;
      page-break-before: always;
      break-before: page;
    }
    .lampiran-title {
      font-weight: bold;
      font-size: 12pt;
      margin-bottom: 14px;
    }
    .lampiran-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 16px;
    }
    .lampiran-label {
      font-weight: bold;
      font-size: 11pt;
      margin-bottom: 8px;
    }
    .lampiran-img {
      width: 100%;
      max-height: 230px;
      object-fit: contain;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
    }
    .lampiran-img-large {
      display: block;
      max-width: 100%;
      max-height: 260px;
      object-fit: contain;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
    }
    .lampiran-item-full {
      margin-bottom: 14px;
    }
    .lampiran-empty {
      padding: 18px;
      border: 1px dashed #94a3b8;
      color: #64748b;
      font-size: 10pt;
      text-align: center;
    }
    .lampiran-divider {
      border-top: 1px solid #000;
      margin: 14px 0;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
      .lampiran-page {
        border-top: none;
        margin-top: 0;
        padding-top: 0;
      }
    }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom: 20px; text-align: center; background: #f1f5f9; padding: 10px; border-radius: 6px;">
    <button onclick="window.print()" style="background: #2563eb; color: #fff; border: none; padding: 8px 24px; font-weight: bold; border-radius: 6px; cursor: pointer;">
      🖨️ Cetak Dokumen / Simpan PDF
    </button>
  </div>

  ${bodyHtml}
</body>
</html>
  `;

  const printWindow = window.open('', '_blank', 'width=850,height=950');
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
    return;
  }

  // Fallback jika pop-up diblokir oleh browser/iframe
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(htmlContent);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 2000);
    }, 300);
  }
}
