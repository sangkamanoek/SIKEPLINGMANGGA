/**
 * wordDocxGenerator.ts
 * Generator resmi dokumen Microsoft Word (.docx) Kelurahan Mangga
 * Memungkinkan pengunduhan draf surat resmi siap edit bagi staf kelurahan.
 */

import type {
  Paragraph as DocxParagraph,
  Table as DocxTable,
  TableRow as DocxTableRow,
} from 'docx';
import { PermohonanSurat } from '../types';
import { resolvePenandatangan } from './layananWargaService';

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function loadImageDimensions(dataUrl: string, maxWidthPx: number, maxHeightPx: number): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || maxWidthPx;
      const natH = img.naturalHeight || maxHeightPx;
      const scale = Math.min(maxWidthPx / natW, maxHeightPx / natH, 1);
      resolve({
        width: Math.max(80, Math.round(natW * scale)),
        height: Math.max(60, Math.round(natH * scale)),
      });
    };
    img.onerror = () => resolve({ width: maxWidthPx, height: Math.round(maxWidthPx * 0.65) });
    img.src = dataUrl;
  });
}

function detectDocxImageType(dataUrl: string): 'jpg' | 'png' | 'gif' | 'bmp' {
  const header = dataUrl.slice(0, 40).toLowerCase();
  if (header.includes('image/png')) return 'png';
  if (header.includes('image/gif')) return 'gif';
  if (header.includes('image/bmp')) return 'bmp';
  return 'jpg';
}

async function createLampiranImageParagraph(
  dataUrl: string | undefined,
  maxWidthPx: number,
  maxHeightPx: number,
  emptyLabel: string
): Promise<DocxParagraph> {
  const { Paragraph, ImageRun, TextRun } = await import('docx');
  if (dataUrl && dataUrl.startsWith('data:image')) {
    const bytes = dataUrlToUint8Array(dataUrl);
    if (bytes) {
      const dims = await loadImageDimensions(dataUrl, maxWidthPx, maxHeightPx);
      const imgType = detectDocxImageType(dataUrl);
      return new Paragraph({
        spacing: { before: 80, after: 160 },
        children: [
          new ImageRun({
            type: imgType,
            data: bytes,
            transformation: {
              width: dims.width,
              height: dims.height,
            },
          }),
        ],
      });
    }
  }
  return new Paragraph({
    spacing: { before: 60, after: 140 },
    children: [
      new TextRun({
        text: emptyLabel,
        font: 'Times New Roman',
        size: 20,
        italics: true,
        color: '64748B',
      }),
    ],
  });
}

export async function generateWordDocxBlob(permohonan: PermohonanSurat): Promise<Blob> {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    AlignmentType,
    WidthType,
    BorderStyle,
    PageBreak,
  } = await import('docx');

  const NO_BORDERS = {
    top: { style: BorderStyle.NONE },
    bottom: { style: BorderStyle.NONE },
    left: { style: BorderStyle.NONE },
    right: { style: BorderStyle.NONE },
  };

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

  const tanggalLahirIndo = permohonan.tanggalLahir
    ? new Date(permohonan.tanggalLahir).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';

  const tanggalSuratIndo = permohonan.tanggalSurat
    ? new Date(permohonan.tanggalSurat).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

  const tanggalPernyataanIndo = permohonan.tanggalPernyataan
    ? new Date(permohonan.tanggalPernyataan).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '.....................';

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

  // Helper row table
  const createIdentityRow = (label: string, value: string, extraSecondLine?: string, boldValue = false) => {
    const valueParagraphs = [
      new Paragraph({
        children: [
          new TextRun({
            text: value,
            bold: boldValue || label === 'Nama Lengkap' || label === '1. Nama Lengkap',
            size: 22,
            font: 'Times New Roman',
          }),
        ],
      }),
    ];
    if (extraSecondLine) {
      valueParagraphs.push(
        new Paragraph({
          children: [
            new TextRun({
              text: extraSecondLine,
              size: 22,
              font: 'Times New Roman',
            }),
          ],
        })
      );
    }

    return new TableRow({
      children: [
        new TableCell({
          width: { size: 3100, type: WidthType.DXA },
          borders: NO_BORDERS,
          children: [
            new Paragraph({
              children: [new TextRun({ text: label, size: 22, font: 'Times New Roman' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 300, type: WidthType.DXA },
          borders: NO_BORDERS,
          children: [
            new Paragraph({
              children: [new TextRun({ text: ':', size: 22, font: 'Times New Roman' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 6100, type: WidthType.DXA },
          borders: NO_BORDERS,
          children: valueParagraphs,
        }),
      ],
    });
  };

  const identityRows: DocxTableRow[] = isPenghasilan
    ? [
        createIdentityRow('1. Nama Lengkap', (permohonan.namaPemohon || '').toUpperCase(), undefined, true),
        createIdentityRow('2. Jenis Kelamin', permohonan.jenisKelamin),
        createIdentityRow('3. Tempat/ Tgl. Lahir', `${permohonan.tempatLahir}, ${tanggalLahirIndo}`),
        createIdentityRow('4. N I K', permohonan.nikPemohon),
        createIdentityRow('5. Kewarganegaraan', permohonan.kewarganegaraan || 'Indonesia'),
        createIdentityRow('6. Agama', permohonan.agama),
        createIdentityRow('7. Pekerjaan', permohonan.pekerjaan),
        createIdentityRow('8. Alamat', permohonan.alamat, 'Kelurahan Mangga Kecamatan Medan Tuntungan'),
      ]
    : [
        createIdentityRow('Nama Lengkap', permohonan.namaPemohon),
        createIdentityRow('Nomor Induk Kependudukan (NIK)', permohonan.nikPemohon),
        createIdentityRow('Tempat / Tanggal Lahir', `${permohonan.tempatLahir}, ${tanggalLahirIndo}`),
        createIdentityRow('Jenis Kelamin', permohonan.jenisKelamin),
        createIdentityRow('Kewarganegaraan', permohonan.kewarganegaraan || 'Indonesia'),
        createIdentityRow('Agama', permohonan.agama),
        createIdentityRow('Pekerjaan', permohonan.pekerjaan),
        createIdentityRow('Alamat Sesuai KTP', permohonan.alamat),
        createIdentityRow('Wilayah Lingkungan', permohonan.lingkungan),
      ];

  // Specific table rows for non-penghasilan letter types
  const specificRows: DocxTableRow[] = [];
  if (isUsaha) {
    specificRows.push(createIdentityRow('Nama Pemilik Pernyataan', permohonan.namaPemilikPernyataan || permohonan.namaPemohon));
    specificRows.push(createIdentityRow('Jenis / Bidang Usaha', permohonan.jenisUsaha || '-'));
    specificRows.push(createIdentityRow('Alamat Lokasi Usaha', permohonan.alamatUsaha || '-'));
  } else if (isDiri) {
    specificRows.push(createIdentityRow('Alamat Domisili Sekarang', permohonan.alamatDomisili || permohonan.alamat));
  } else if (!isPenghasilan && permohonan.keteranganTambahan) {
    specificRows.push(createIdentityRow('Keterangan Tambahan', permohonan.keteranganTambahan));
  }

  // Build Lampiran page children
  const [kkImgPara, ktpImgPara, pengantarImgPara, pbbImgPara, pernyataanImgPara] = await Promise.all([
    createLampiranImageParagraph(permohonan.fotoKK, 240, 175, '(Tidak ada lampiran Foto KK)'),
    createLampiranImageParagraph(permohonan.fotoKTP, 240, 175, '(Tidak ada lampiran Foto KTP)'),
    createLampiranImageParagraph(permohonan.fotoPengantar, 420, 240, '(Tidak ada lampiran Surat Pengantar)'),
    createLampiranImageParagraph(permohonan.fotoPBB, 420, 240, '(Tidak ada lampiran Bukti Lunas PBB)'),
    isPenghasilan || permohonan.fotoPernyataan
      ? createLampiranImageParagraph(permohonan.fotoPernyataan, 420, 240, '(Tidak ada lampiran Surat Pernyataan)')
      : Promise.resolve(null),
  ]);

  const lampiranChildren: (DocxParagraph | DocxTable)[] = [
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: 'LAMPIRAN :',
          font: 'Times New Roman',
          size: 22,
          bold: true,
        }),
      ],
    }),
    new Table({
      width: { size: 9500, type: WidthType.DXA },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 4750, type: WidthType.DXA },
              borders: NO_BORDERS,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: '1. KARTU KELUARGA', font: 'Times New Roman', size: 22, bold: true }),
                  ],
                }),
                kkImgPara,
              ],
            }),
            new TableCell({
              width: { size: 4750, type: WidthType.DXA },
              borders: NO_BORDERS,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: '2. KARTU TANDA PENDUDUK', font: 'Times New Roman', size: 22, bold: true }),
                  ],
                }),
                ktpImgPara,
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({
      border: { bottom: { color: '000000', space: 1, style: BorderStyle.SINGLE, size: 6 } },
      spacing: { before: 100, after: 140 },
      children: [],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: '3. SURAT PENGANTAR KEPALA LINGKUNGAN',
          font: 'Times New Roman',
          size: 22,
          bold: true,
        }),
      ],
    }),
    pengantarImgPara,
    new Paragraph({
      border: { bottom: { color: '000000', space: 1, style: BorderStyle.SINGLE, size: 6 } },
      spacing: { before: 80, after: 140 },
      children: [],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: '4. BUKTI LUNAS PBB',
          font: 'Times New Roman',
          size: 22,
          bold: true,
        }),
      ],
    }),
    pbbImgPara,
    ...(pernyataanImgPara
      ? [
          new Paragraph({
            border: { bottom: { color: '000000', space: 1, style: BorderStyle.SINGLE, size: 6 } },
            spacing: { before: 80, after: 140 },
            children: [],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: '5. SURAT PERNYATAAN',
                font: 'Times New Roman',
                size: 22,
                bold: true,
              }),
            ],
          }),
          pernyataanImgPara,
        ]
      : []),
  ];

  // Body paragraphs depending on type
  const middleParagraphs: (DocxParagraph | DocxTable)[] = isPenghasilan
    ? [
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { before: 200, after: 140 },
          children: [
            new TextRun({
              text: `Sesuai dengan data tersebut diatas dan berdasarkan Surat Pengantar Kepala Lingkungan ${lingkunganAngka} Nomor : ${
                permohonan.nomorSuratPengantar || '......'
              } adalah benar berdomisili pada alamat tersebut diatas.`,
              font: 'Times New Roman',
              size: 22,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: `Surat keterangan ini diberikan kepadanya berdasarkan pernyataan an. ${
                permohonan.namaPemohon
              } tanggal ${tanggalPernyataanIndo} bahwa sampai dengan saat sekarang ini yang bersangkutan mempunyai penghasilan sebesar ${
                permohonan.penghasilanPerBulan || '-'
              } per bulan dan tanggungan ${
                permohonan.jumlahTanggungan ?? '-'
              } orang anak. Surat Keterangan ini diberikan untuk ${
                permohonan.tujuanPermohonan || '-'
              }.`,
              font: 'Times New Roman',
              size: 22,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 280 },
          children: [
            new TextRun({
              text: 'Demikian Surat Keterangan ini diperbuat untuk dapat dipergunakan sebagaimana mestinya.',
              font: 'Times New Roman',
              size: 22,
            }),
          ],
        }),
      ]
    : [
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { before: 180, after: 120 },
          children: [
            new TextRun({
              text: isUsaha
                ? `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${permohonan.nomorSuratPengantar || '......'} dan Surat Pernyataan Tanggal ${tanggalPernyataanIndo}, bahwa yang bersangkutan benar memiliki / membuka usaha dengan keterangan sebagai berikut :`
                : isDiri
                ? `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${permohonan.nomorSuratPengantar || '......'}, bahwa yang bersangkutan adalah benar warga yang berdomisili dan bertempat tinggal pada alamat tersebut di atas :`
                : `Berdasarkan Surat Pengantar Kepala Lingkungan Nomor ${permohonan.nomorSuratPengantar || '......'}, bahwa nama tersebut di atas adalah benar warga Kelurahan Mangga Kecamatan Medan Tuntungan Kota Medan.`,
              font: 'Times New Roman',
              size: 22,
            }),
          ],
        }),
        ...(specificRows.length > 0
          ? [
              new Table({
                width: { size: 9500, type: WidthType.DXA },
                rows: specificRows,
              }),
            ]
          : []),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { before: 160, after: 160 },
          children: [
            new TextRun({
              text: `Surat Keterangan ini diberikan kepada yang bersangkutan untuk keperluan : `,
              font: 'Times New Roman',
              size: 22,
            }),
            new TextRun({
              text: permohonan.tujuanPermohonan || '-',
              font: 'Times New Roman',
              size: 22,
              bold: true,
            }),
            new TextRun({
              text: '.',
              font: 'Times New Roman',
              size: 22,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 280 },
          children: [
            new TextRun({
              text: 'Demikian Surat Keterangan ini diperbuat dengan sebenarnya untuk dapat dipergunakan seperlunya.',
              font: 'Times New Roman',
              size: 22,
            }),
          ],
        }),
      ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1000,
              right: 1200,
              bottom: 1000,
              left: 1200,
            },
          },
        },
        children: [
          // KOP SURAT
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'PEMERINTAH KOTA MEDAN',
                font: 'Times New Roman',
                size: 26,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'KECAMATAN MEDAN TUNTUNGAN',
                font: 'Times New Roman',
                size: 28,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'KELURAHAN MANGGA',
                font: 'Times New Roman',
                size: 34,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'Jalan Robert Manurung No. 1 Medan - Kode Pos 20135',
                font: 'Times New Roman',
                size: 20,
                italics: true,
              }),
            ],
          }),

          // Divider Line (Garis Pembatas Kop)
          new Paragraph({
            border: {
              bottom: {
                color: '000000',
                space: 1,
                style: BorderStyle.SINGLE,
                size: 24,
              },
            },
            spacing: { after: 200 },
            children: [],
          }),

          // JUDUL SURAT
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 100, after: 40 },
            children: [
              new TextRun({
                text: judulSurat,
                font: 'Times New Roman',
                size: 24,
                bold: true,
                underline: {},
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `Nomor : ${nomorSurat}`,
                font: 'Times New Roman',
                size: 22,
                bold: true,
              }),
            ],
          }),

          // PARAGRAF PEMBUKA
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: isPenghasilan
                  ? 'Kepala Kelurahan Mangga Kecamatan Medan Tuntungan dengan ini menerangkan bahwa  :'
                  : 'Yang bertanda tangan di bawah ini Lurah Mangga Kecamatan Medan Tuntungan Kota Medan, dengan ini menerangkan bahwa :',
                font: 'Times New Roman',
                size: 22,
              }),
            ],
          }),

          // TABEL IDENTITAS
          new Table({
            width: { size: 9500, type: WidthType.DXA },
            rows: identityRows,
          }),

          // ISI & PENUTUP
          ...middleParagraphs,

          // TANDA TANGAN PEJABAT
          new Table({
            width: { size: 9500, type: WidthType.DXA },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 4800, type: WidthType.DXA },
                    borders: NO_BORDERS,
                    children: [new Paragraph({ children: [] })],
                  }),
                  new TableCell({
                    width: { size: 4700, type: WidthType.DXA },
                    borders: NO_BORDERS,
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        spacing: { after: 40 },
                        children: [
                          new TextRun({
                            text: `Medan, ${tanggalSuratIndo}`,
                            font: 'Times New Roman',
                            size: 22,
                          }),
                        ],
                      }),
                      ...(barisAtasPejabat
                        ? [
                            new Paragraph({
                              alignment: AlignmentType.LEFT,
                              children: [
                                new TextRun({
                                  text: barisAtasPejabat,
                                  font: 'Times New Roman',
                                  size: 22,
                                }),
                              ],
                            }),
                          ]
                        : []),
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        children: [
                          new TextRun({
                            text: jabatanPejabat,
                            font: 'Times New Roman',
                            size: 22,
                          }),
                        ],
                      }),
                      new Paragraph({ children: [] }),
                      new Paragraph({ children: [] }),
                      new Paragraph({ children: [] }),
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        children: [
                          new TextRun({
                            text: namaPejabat,
                            font: 'Times New Roman',
                            size: 22,
                            bold: true,
                            underline: isPenghasilan ? undefined : {},
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        children: [
                          new TextRun({
                            text: pangkatPejabat,
                            font: 'Times New Roman',
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        children: [
                          new TextRun({
                            text: nipPejabat,
                            font: 'Times New Roman',
                            size: 20,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          // HALAMAN LAMPIRAN FOTO BERKAS
          ...lampiranChildren,
        ],
      },
    ],
  });

  return await Packer.toBlob(doc);
}

export async function downloadWordDocx(permohonan: PermohonanSurat): Promise<void> {
  const blob = await generateWordDocxBlob(permohonan);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = (permohonan.namaPemohon || 'Warga').replace(/[^a-zA-Z0-9]/g, '_');
  link.download = `Surat_${permohonan.jenisSuratId}_${safeName}_${permohonan.id}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
