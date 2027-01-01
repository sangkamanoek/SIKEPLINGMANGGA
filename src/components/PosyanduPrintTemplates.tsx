import React from 'react';
import { Camera } from 'lucide-react';
import {
  PosyanduReport,
  PosyanduSpmKey,
  PosyanduSpmPelayanan,
} from '../types';
import {
  POSYANDU_ILP_UNITS,
  ROMAN_NUMERALS,
  KETUA_PKK_LINGKUNGAN_ACCOUNTS,
} from '../data/keplingList';
import {
  getPosyanduPhotosNormalized,
  isPosyanduFormat2027,
} from '../lib/pkkPosyanduService';
import { getDirectImageUrl } from '../lib/formatter';
import { APP_LOGO_LOCAL, APP_LOGO_FALLBACK } from '../constants/branding';
import { PKK_LOGO_BASE64 } from '../assets/logoPkkBase64';
import { KopSuratPkk } from './KopSuratPkk';

export interface PosyanduSpmMeta {
  key: PosyanduSpmKey;
  number: number;
  label: string;
  shortLabel: string;
  description: string;
  kegiatanOptions: string[];
  accentText: string;
  accentBg: string;
  accentBorder: string;
}

export const POSYANDU_SPM_DEFINITIONS: PosyanduSpmMeta[] = [
  {
    key: 'pendidikan',
    number: 1,
    label: '1. Pendidikan',
    shortLabel: 'Pendidikan',
    description:
      'Dukungan PAUD, taman bacaan/literasi keluarga, literasi digital, serta identifikasi alat peraga edukasi (APE).',
    kegiatanOptions: [
      'Dukungan & pendampingan PAUD',
      'Pengelolaan taman bacaan / literasi',
      'Edukasi literasi digital keluarga',
      'Identifikasi ketersediaan & kebutuhan APE',
      'Penyuluhan pendidikan anak usia dini',
    ],
    accentText: 'text-emerald-900',
    accentBg: 'bg-emerald-50',
    accentBorder: 'border-emerald-200',
  },
  {
    key: 'kesehatan',
    number: 2,
    label: '2. Kesehatan',
    shortLabel: 'Kesehatan',
    description:
      'Pelayanan siklus hidup ILP (bayi, balita, anak sekolah, remaja, dewasa/bumil, lansia) & rujukan Pustu/Puskesmas.',
    kegiatanOptions: [
      'Penimbangan & pengukuran gizi / deteksi stunting',
      'Imunisasi dasar lengkap & lanjutan',
      'Pemberian Vitamin A, obat cacing & TTD',
      'Pemberian Makanan Tambahan (PMT)',
      'Pemeriksaan ibu hamil (ANC) & KEK',
      'Skrining PTM dewasa & lansia (tensi/gula darah)',
      'Penyuluhan kesehatan, PHBS & ASI eksklusif',
      'Rujukan ke Pustu / Puskesmas',
    ],
    accentText: 'text-emerald-900',
    accentBg: 'bg-emerald-50',
    accentBorder: 'border-emerald-200',
  },
  {
    key: 'pekerjaanUmum',
    number: 3,
    label: '3. Pekerjaan Umum',
    shortLabel: 'Pekerjaan Umum',
    description:
      'Edukasi air minum/bersih, pengelolaan sampah & limbah domestik, serta identifikasi sarana sanitasi/drainase.',
    kegiatanOptions: [
      'Edukasi pemenuhan & kualitas air minum bersih',
      'Edukasi pemilahan sampah & limbah rumah tangga',
      'Identifikasi kebutuhan saluran drainase / sanitasi',
      'Identifikasi kebutuhan jalan / akses lingkungan',
      'Koordinasi kerja bakti fasilitas umum',
    ],
    accentText: 'text-slate-800',
    accentBg: 'bg-slate-50',
    accentBorder: 'border-slate-200',
  },
  {
    key: 'perumahanRakyat',
    number: 4,
    label: '4. Perumahan Rakyat',
    shortLabel: 'Perumahan Rakyat',
    description:
      'Identifikasi rumah tidak layak huni (RTLH), KIE lingkungan bersih & sehat, serta pemanfaatan pekarangan.',
    kegiatanOptions: [
      'Identifikasi rumah tidak layak huni (RTLH)',
      'KIE lingkungan rumah bersih & sehat',
      'Edukasi pemanfaatan pekarangan / tanaman pangan lokal',
      'Sosialisasi lubang biopori / hidroponik / kompos',
      'Pendataan jamban sehat rumah tangga',
    ],
    accentText: 'text-slate-800',
    accentBg: 'bg-slate-50',
    accentBorder: 'border-slate-200',
  },
  {
    key: 'trantibumlinmas',
    number: 5,
    label: '5. Trantibum & Linmas',
    shortLabel: 'Trantibum & Linmas',
    description:
      'Penyuluhan ketenteraman & ketertiban umum, kesiapsiagaan/mitigasi bencana, pencegahan KDRT & perlindungan masyarakat.',
    kegiatanOptions: [
      'Penyuluhan ketenteraman & ketertiban umum',
      'Edukasi kesiapsiagaan & mitigasi bencana',
      'Pendampingan / koordinasi pascabencana',
      'Pencegahan KDRT & perlindungan anak/perempuan',
      'Deteksi dini gangguan keamanan lingkungan',
    ],
    accentText: 'text-slate-800',
    accentBg: 'bg-slate-50',
    accentBorder: 'border-slate-200',
  },
  {
    key: 'sosial',
    number: 6,
    label: '6. Sosial',
    shortLabel: 'Sosial',
    description:
      'Identifikasi PMKS, fakir miskin, penyandang disabilitas, lansia terlantar, serta fasilitasi akses bantuan sosial.',
    kegiatanOptions: [
      'Identifikasi PMKS / fakir miskin / warga rentan',
      'Pendataan penyandang disabilitas & lansia terlantar',
      'Fasilitasi akses bantuan sosial (PKH/BPNT/lainnya)',
      'Komunikasi, informasi & edukasi kesejahteraan sosial',
      'Pemberdayaan komunitas & gotong royong sosial',
    ],
    accentText: 'text-slate-800',
    accentBg: 'bg-slate-50',
    accentBorder: 'border-slate-200',
  },
];

export const ILP_AGE_GROUPS = [
  { key: 'posyanduBayi02Tahun' as const, short: '0-2 thn', ilpLabel: '0-2 thn (Bayi)', legacyLabel: '0-2 thn' },
  { key: 'posyanduBalita25Tahun' as const, short: '2-5 thn', ilpLabel: '2-5 thn (Balita & Apras)', legacyLabel: '2-5 thn' },
  { key: 'posyanduAnak612Tahun' as const, short: '6-12 thn', ilpLabel: '6-12 thn (Anak Usia Sekolah)', legacyLabel: '6-12 thn' },
  { key: 'posyanduRemaja1318Tahun' as const, short: '13-18 thn', ilpLabel: '13-18 thn (Remaja)', legacyLabel: '13-18 thn' },
  {
    key: 'posyanduDewasaIbuHamil1959Tahun' as const,
    short: '19-59 thn',
    ilpLabel: '19-59 thn (Dewasa & Ibu Hamil/Nifas/Menyusui)',
    legacyLabel: '19-59 thn (Dewasa & Bumil)',
  },
  {
    key: 'posyanduLansia60TahunKeatas' as const,
    short: '60+ thn',
    ilpLabel: '60+ thn (Lansia & Skrining PTM)',
    legacyLabel: '60+ thn (Lansia & PTM)',
  },
];

export const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const createEmptyPosyanduSpm = (): PosyanduSpmPelayanan => ({
  pendidikan: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  kesehatan: { aktif: true, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  pekerjaanUmum: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  perumahanRakyat: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  trantibumlinmas: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
  sosial: { aktif: false, jumlahSasaran: 0, kegiatan: [], catatan: '' },
});

export const getKesehatanAgeTotal = (report: PosyanduReport): number => {
  const sum =
    (Number(report.posyanduBayi02Tahun) || 0) +
    (Number(report.posyanduBalita25Tahun) || 0) +
    (Number(report.posyanduAnak612Tahun) || 0) +
    (Number(report.posyanduRemaja1318Tahun) || 0) +
    (Number(report.posyanduDewasaIbuHamil1959Tahun) || 0) +
    (Number(report.posyanduLansia60TahunKeatas) || 0);
  return sum > 0 ? sum : Number(report.posyanduJumlahWargaTotal) || 0;
};

export const normalizePosyanduSpm = (report: PosyanduReport): PosyanduSpmPelayanan => {
  const base = createEmptyPosyanduSpm();
  const kesTotal = getKesehatanAgeTotal(report);

  if (report.spmPelayanan) {
    (Object.keys(base) as PosyanduSpmKey[]).forEach((k) => {
      const src = report.spmPelayanan?.[k];
      if (src) {
        base[k] = {
          aktif: Boolean(src.aktif),
          jumlahSasaran: Number(src.jumlahSasaran) || 0,
          kegiatan: Array.isArray(src.kegiatan) ? src.kegiatan : [],
          catatan: String(src.catatan || ''),
        };
      }
    });
    if (base.kesehatan.jumlahSasaran === 0 && kesTotal > 0) {
      base.kesehatan.jumlahSasaran = kesTotal;
      base.kesehatan.aktif = true;
    }
    return base;
  }

  base.kesehatan = {
    aktif: true,
    jumlahSasaran: kesTotal,
    kegiatan: Array.isArray(report.posyanduJenisLayanan) ? report.posyanduJenisLayanan : [],
    catatan: String(report.posyanduKeterangan || ''),
  };
  return base;
};

export const getTotalLintasSpm = (report: PosyanduReport): number => {
  const spm = normalizePosyanduSpm(report);
  const nonKesehatan =
    (spm.pendidikan.aktif ? Number(spm.pendidikan.jumlahSasaran) || 0 : 0) +
    (spm.pekerjaanUmum.aktif ? Number(spm.pekerjaanUmum.jumlahSasaran) || 0 : 0) +
    (spm.perumahanRakyat.aktif ? Number(spm.perumahanRakyat.jumlahSasaran) || 0 : 0) +
    (spm.trantibumlinmas.aktif ? Number(spm.trantibumlinmas.jumlahSasaran) || 0 : 0) +
    (spm.sosial.aktif ? Number(spm.sosial.jumlahSasaran) || 0 : 0);
  const kes = spm.kesehatan.aktif
    ? Math.max(getKesehatanAgeTotal(report), Number(spm.kesehatan.jumlahSasaran) || 0)
    : 0;
  return kes + nonKesehatan;
};

export const getTotalNonKesehatanSpm = (report: PosyanduReport): number => {
  const spm = normalizePosyanduSpm(report);
  return (
    (spm.pendidikan.aktif ? Number(spm.pendidikan.jumlahSasaran) || 0 : 0) +
    (spm.pekerjaanUmum.aktif ? Number(spm.pekerjaanUmum.jumlahSasaran) || 0 : 0) +
    (spm.perumahanRakyat.aktif ? Number(spm.perumahanRakyat.jumlahSasaran) || 0 : 0) +
    (spm.trantibumlinmas.aktif ? Number(spm.trantibumlinmas.jumlahSasaran) || 0 : 0) +
    (spm.sosial.aktif ? Number(spm.sosial.jumlahSasaran) || 0 : 0)
  );
};

export const resolvePosyanduUnitName = (report: PosyanduReport): string => {
  const explicit = (report.namaPosyandu || report.posyanduNama || '').trim();
  if (explicit) return explicit;
  if (typeof report.nomorPosyandu === 'number' && report.nomorPosyandu >= 1 && report.nomorPosyandu <= 10) {
    const u = POSYANDU_ILP_UNITS.find((item) => item.nomor === report.nomorPosyandu);
    if (u) return u.namaPosyandu;
  }
  return 'Posyandu Kelurahan Mangga';
};

export const getLegacyLingkunganRoman = (report: PosyanduReport): string => {
  if (typeof report.nomorLingkungan === 'number' && report.nomorLingkungan >= 1 && report.nomorLingkungan <= 24) {
    return ROMAN_NUMERALS[report.nomorLingkungan - 1] || String(report.nomorLingkungan);
  }
  const m = String(report.lingkungan || '').match(/(\d+)/);
  if (m) {
    const num = parseInt(m[1], 10);
    if (num >= 1 && num <= 24) return ROMAN_NUMERALS[num - 1];
    return String(num);
  }
  const r = String(report.lingkungan || '').replace(/^lingkungan\s+/i, '').trim();
  return r;
};

export const formatTanggalIndoLong = (dateStr?: string): string => {
  if (!dateStr) return '-';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      if (y && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${d} ${BULAN_INDO[m - 1]} ${y}`;
      }
    }
    const dt = new Date(dateStr);
    return dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return dateStr;
  }
};

export const normalizePetugasDisplayName = (name?: string): string => {
  if (!name) return 'Petugas Posyandu';
  if (
    name.includes('Ny. Sekretaris') ||
    name === 'Ny. Sekretaris PKK Kelurahan Mangga' ||
    name === 'sekretaris_pkk'
  ) {
    return 'Nur Aisyah Dewi, A.Md';
  }
  return name;
};

const getLegacySignatoryTitle = (report: PosyanduReport): string => {
  const rom = getLegacyLingkunganRoman(report);
  if (rom) {
    return `KETUA TP-PKK LINGKUNGAN ${rom}`;
  }
  const acc = KETUA_PKK_LINGKUNGAN_ACCOUNTS.find(
    (a) => a.nomorLingkungan === report.nomorLingkungan || a.id === report.pkkLingkunganId
  );
  if (acc && acc.nomorLingkungan) {
    return `KETUA TP-PKK LINGKUNGAN ${ROMAN_NUMERALS[acc.nomorLingkungan - 1] || acc.nomorLingkungan}`;
  }
  return 'KETUA TP-PKK KELURAHAN MANGGA';
};

const get2027SignatoryTitle = (unitName: string): string => {
  const cleaned = unitName.trim().toUpperCase();
  if (cleaned.startsWith('POSYANDU MANGGA')) {
    return `KETUA ${cleaned}`;
  }
  return `KETUA ${cleaned || 'POSYANDU MANGGA'}`;
};

const resolveFotoImgUrl = (foto: any): string => {
  if (!foto) return '';
  if (typeof foto === 'string') return getDirectImageUrl(foto);
  const raw = foto.url || foto.src || foto.dataUrl || foto.base64 || '';
  return raw ? getDirectImageUrl(String(raw)) : '';
};

/**
 * Kop Surat Resmi Posyandu ILP 6 SPM (Mulai Tahun 2027)
 * Menampilkan Logo Pemko Medan (kiri) & Logo TP PKK Kelurahan Mangga (kanan)
 */
export const KopSuratPosyanduIlp2027: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`flex items-center justify-between pb-2.5 border-b-4 border-double border-black mb-4 ${className}`}
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottom: '4px double #000000',
      paddingBottom: '10px',
      marginBottom: '14px',
      width: '100%',
      boxSizing: 'border-box',
    }}
  >
    {/* Logo Pemko Medan (Kiri) */}
    <div style={{ width: '92px', minWidth: '92px', textAlign: 'center', flexShrink: 0 }}>
      <img
        src={APP_LOGO_LOCAL}
        alt="Logo Pemko Medan"
        style={{
          width: '74px',
          height: '86px',
          objectFit: 'contain',
          display: 'block',
          margin: '0 auto',
        }}
        onError={(e) => {
          const img = e.target as HTMLImageElement;
          if (!img.dataset.fallbackApplied) {
            img.dataset.fallbackApplied = '1';
            img.src = APP_LOGO_FALLBACK;
          }
        }}
      />
    </div>

    {/* Teks Tengah */}
    <div style={{ flex: 1, textAlign: 'center', padding: '0 8px' }}>
      <div
        style={{
          fontSize: '11.5pt',
          fontWeight: 'bold',
          fontFamily: "'Times New Roman', Times, serif",
          color: '#000000',
          lineHeight: '1.15',
          letterSpacing: '0.03em',
        }}
      >
        PEMERINTAH KOTA MEDAN
      </div>
      <div
        style={{
          fontSize: '11.5pt',
          fontWeight: 'bold',
          fontFamily: "'Times New Roman', Times, serif",
          color: '#000000',
          lineHeight: '1.15',
          letterSpacing: '0.02em',
        }}
      >
        KECAMATAN MEDAN TUNTUNGAN · KELURAHAN MANGGA
      </div>
      <div
        style={{
          fontSize: '13.5pt',
          fontWeight: '900',
          fontFamily: "'Times New Roman', Times, serif",
          color: '#000000',
          lineHeight: '1.18',
          margin: '2px 0',
          textTransform: 'uppercase',
          letterSpacing: '0.02em',
        }}
      >
        POSYANDU ILP 6 SPM &amp; TP-PKK KELURAHAN MANGGA
      </div>
      <div
        style={{
          fontSize: '8.5pt',
          fontFamily: "'Times New Roman', Times, serif",
          color: '#000000',
          lineHeight: '1.2',
        }}
      >
        Jl. Tembakau Raya No. 35A, Perumnas Simalingkar, Medan 20141
      </div>
    </div>

    {/* Logo TP PKK (Kanan) */}
    <div style={{ width: '92px', minWidth: '92px', textAlign: 'center', flexShrink: 0 }}>
      <img
        src={PKK_LOGO_BASE64}
        alt="Logo TP PKK Kelurahan Mangga"
        style={{
          width: '82px',
          height: '82px',
          objectFit: 'contain',
          display: 'block',
          margin: '0 auto',
        }}
      />
    </div>
  </div>
);

/**
 * Dokumen Cetak / PDF A4 Laporan Tunggal Posyandu
 * Otomatis memilih Format Lama (<= 2026) atau Format Baru ILP 6 SPM (>= 2027)
 */
export const PosyanduSinglePrintDocument: React.FC<{
  report: PosyanduReport;
  elementId?: string;
}> = ({ report, elementId = 'posyandu-single-print-doc' }) => {
  const is2027 = isPosyanduFormat2027(report);
  const unitName = resolvePosyanduUnitName(report);
  const photos = getPosyanduPhotosNormalized(report, 2);
  const spm = normalizePosyanduSpm(report);
  const totalUsia = getKesehatanAgeTotal(report);
  const totalLintasSpm = getTotalLintasSpm(report);

  if (!is2027) {
    // =========================================================================
    // FORMAT LAMA (TAHUN <= 2026) — DIPERTAHANKAN PERSIS
    // =========================================================================
    const legacyLkLabel = report.nomorLingkungan
      ? `Lk ${report.nomorLingkungan}`
      : report.lingkungan || '-';
    const layananList = Array.isArray(report.posyanduJenisLayanan)
      ? report.posyanduJenisLayanan
      : [];

    return (
      <div
        id={elementId}
        className="bg-white text-black mx-auto shadow-md border border-slate-300"
        style={{
          width: '210mm',
          minHeight: '297mm',
          padding: '14mm 16mm',
          boxSizing: 'border-box',
          fontFamily: "'Times New Roman', Times, serif",
          color: '#000000',
        }}
      >
        <KopSuratPkk />

        {/* Judul Format Lama */}
        <div className="text-center mb-4">
          <div
            className="font-bold uppercase tracking-wide underline"
            style={{ fontSize: '12.5pt', lineHeight: '1.3' }}
          >
            LAPORAN PELAYANAN POSYANDU &amp; KESEHATAN KELUARGA
          </div>
          <div style={{ fontSize: '10pt', marginTop: '3px', fontWeight: 'bold' }}>
            {unitName.toUpperCase()} ({legacyLkLabel})
          </div>
        </div>

        {/* Identitas Kegiatan */}
        <table
          className="w-full mb-4"
          style={{ width: '100%', fontSize: '9.5pt', borderCollapse: 'collapse' }}
        >
          <tbody>
            <tr>
              <td style={{ width: '28%', padding: '3px 4px', fontWeight: 'bold' }}>Nama Posyandu</td>
              <td style={{ width: '2%', padding: '3px 2px' }}>:</td>
              <td style={{ padding: '3px 4px', fontWeight: 'bold' }}>
                {unitName.toUpperCase()} ({legacyLkLabel})
              </td>
            </tr>
            <tr>
              <td style={{ padding: '3px 4px', fontWeight: 'bold' }}>Tanggal Pelayanan</td>
              <td style={{ padding: '3px 2px' }}>:</td>
              <td style={{ padding: '3px 4px' }}>{formatTanggalIndoLong(report.tanggal)}</td>
            </tr>
            <tr>
              <td style={{ padding: '3px 4px', fontWeight: 'bold' }}>Lokasi / Tempat</td>
              <td style={{ padding: '3px 2px' }}>:</td>
              <td style={{ padding: '3px 4px' }}>{report.posyanduLokasi || '-'}</td>
            </tr>
            <tr>
              <td style={{ padding: '3px 4px', fontWeight: 'bold' }}>Petugas / Kader Aktif</td>
              <td style={{ padding: '3px 2px' }}>:</td>
              <td style={{ padding: '3px 4px' }}>
                {report.posyanduJumlahPetugasKader || '-'} (Pelapor:{' '}
                {normalizePetugasDisplayName(report.namaPetugas)})
              </td>
            </tr>
          </tbody>
        </table>

        {/* Tabel 6 Kelompok Usia Format Lama */}
        <div className="mb-4">
          <div style={{ fontSize: '10pt', fontWeight: 'bold', marginBottom: '6px' }}>
            A. Rincian Sasaran Pelayanan Menurut Kelompok Usia
          </div>
          <table
            className="w-full"
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9.5pt' }}
          >
            <thead>
              <tr style={{ backgroundColor: '#F1F5F9' }}>
                <th
                  style={{
                    border: '1px solid #000000',
                    padding: '6px 8px',
                    width: '8%',
                    textAlign: 'center',
                  }}
                >
                  No
                </th>
                <th
                  style={{
                    border: '1px solid #000000',
                    padding: '6px 8px',
                    textAlign: 'left',
                  }}
                >
                  Kelompok Usia Sasaran
                </th>
                <th
                  style={{
                    border: '1px solid #000000',
                    padding: '6px 8px',
                    width: '24%',
                    textAlign: 'center',
                  }}
                >
                  Jumlah Dilayani (Jiwa)
                </th>
              </tr>
            </thead>
            <tbody>
              {ILP_AGE_GROUPS.map((grp, idx) => (
                <tr key={grp.key}>
                  <td
                    style={{
                      border: '1px solid #000000',
                      padding: '5px 8px',
                      textAlign: 'center',
                    }}
                  >
                    {idx + 1}
                  </td>
                  <td style={{ border: '1px solid #000000', padding: '5px 8px' }}>
                    {grp.legacyLabel}
                  </td>
                  <td
                    style={{
                      border: '1px solid #000000',
                      padding: '5px 8px',
                      textAlign: 'center',
                      fontWeight: 'bold',
                    }}
                  >
                    {Number(report[grp.key]) || 0}
                  </td>
                </tr>
              ))}
              <tr style={{ backgroundColor: '#F8FAFC' }}>
                <td
                  colSpan={2}
                  style={{
                    border: '1px solid #000000',
                    padding: '6px 8px',
                    fontWeight: 'bold',
                    textAlign: 'right',
                  }}
                >
                  TOTAL SASARAN DILAYANI
                </td>
                <td
                  style={{
                    border: '1px solid #000000',
                    padding: '6px 8px',
                    fontWeight: 'bold',
                    textAlign: 'center',
                  }}
                >
                  {totalUsia} Jiwa
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Jenis Layanan & Keterangan */}
        {(layananList.length > 0 || report.posyanduKeterangan) && (
          <div className="mb-4" style={{ fontSize: '9.5pt' }}>
            <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>
              B. Jenis Layanan &amp; Keterangan Kegiatan
            </div>
            <div
              style={{
                border: '1px solid #000000',
                padding: '8px 10px',
                lineHeight: '1.45',
              }}
            >
              {layananList.length > 0 && (
                <div style={{ marginBottom: report.posyanduKeterangan ? '6px' : '0' }}>
                  <strong>Layanan Dilaksanakan:</strong> {layananList.join(', ')}.
                </div>
              )}
              {report.posyanduKeterangan && (
                <div>
                  <strong>Catatan Kegiatan:</strong> {report.posyanduKeterangan}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Lampiran Maksimal 2 Foto Kegiatan */}
        {photos.length > 0 && (
          <div className="mb-5 avoid-break">
            <div style={{ fontSize: '10pt', fontWeight: 'bold', marginBottom: '6px' }}>
              C. Lampiran Dokumentasi Kegiatan (Maks. 2 Foto)
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: photos.length === 1 ? '1fr' : '1fr 1fr',
                gap: '10px',
              }}
            >
              {photos.slice(0, 2).map((foto, idx) => {
                const imgSrc = resolveFotoImgUrl(foto);
                return (
                  <div
                    key={foto.id || idx}
                    style={{
                      border: '1px solid #94A3B8',
                      padding: '6px',
                      textAlign: 'center',
                    }}
                  >
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={`Foto ${idx + 1}`}
                        style={{
                          width: '100%',
                          height: '160px',
                          objectFit: 'cover',
                          display: 'block',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          height: '160px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#64748B',
                          fontSize: '8.5pt',
                        }}
                      >
                        <Camera className="w-4 h-4 mr-1" /> Foto {idx + 1}
                      </div>
                    )}
                    <div style={{ fontSize: '8pt', marginTop: '4px', fontWeight: 'bold' }}>
                      Foto {idx + 1}: {unitName}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Penandatangan Format Lama */}
        <div
          className="avoid-break"
          style={{
            marginTop: '22px',
            display: 'flex',
            justifyContent: 'flex-end',
            fontSize: '9.5pt',
          }}
        >
          <div style={{ width: '250px', textAlign: 'center' }}>
            <div>Medan, {formatTanggalIndoLong(report.tanggal)}</div>
            <div style={{ fontWeight: 'bold', marginTop: '4px', textTransform: 'uppercase' }}>
              {getLegacySignatoryTitle(report)}
            </div>
            <div style={{ height: '54px' }} />
            <div style={{ fontWeight: 'bold', textDecoration: 'underline', textTransform: 'uppercase' }}>
              ( {normalizePetugasDisplayName(report.namaPetugas)} )
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // FORMAT BARU (TAHUN >= 2027) — POSYANDU ILP 6 SPM
  // ===========================================================================
  return (
    <div
      id={elementId}
      className="bg-white text-black mx-auto shadow-md border border-slate-300"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '13mm 15mm',
        boxSizing: 'border-box',
        fontFamily: "'Times New Roman', Times, serif",
        color: '#000000',
      }}
    >
      <KopSuratPosyanduIlp2027 />

      {/* Judul Format Baru 2027 */}
      <div className="text-center mb-3.5">
        <div
          className="font-bold uppercase tracking-wide underline"
          style={{ fontSize: '12.5pt', lineHeight: '1.25' }}
        >
          LAPORAN PELAYANAN POSYANDU ILP 6 SPM
        </div>
        <div style={{ fontSize: '10pt', marginTop: '2px', fontWeight: 'bold' }}>
          {unitName.toUpperCase()} · KELURAHAN MANGGA
        </div>
        <div style={{ fontSize: '8.5pt', color: '#334155' }}>
          Standar Pelayanan Minimal (Permendagri No. 13 Tahun 2024)
        </div>
      </div>

      {/* Identitas Kegiatan */}
      <table
        className="w-full mb-3.5"
        style={{ width: '100%', fontSize: '9pt', borderCollapse: 'collapse' }}
      >
        <tbody>
          <tr>
            <td style={{ width: '24%', padding: '2.5px 4px', fontWeight: 'bold' }}>Unit Posyandu</td>
            <td style={{ width: '2%', padding: '2.5px 2px' }}>:</td>
            <td style={{ width: '32%', padding: '2.5px 4px', fontWeight: 'bold' }}>{unitName}</td>
            <td style={{ width: '18%', padding: '2.5px 4px', fontWeight: 'bold' }}>Tanggal</td>
            <td style={{ width: '2%', padding: '2.5px 2px' }}>:</td>
            <td style={{ padding: '2.5px 4px' }}>{formatTanggalIndoLong(report.tanggal)}</td>
          </tr>
          <tr>
            <td style={{ padding: '2.5px 4px', fontWeight: 'bold' }}>Lokasi / Tempat</td>
            <td style={{ padding: '2.5px 2px' }}>:</td>
            <td style={{ padding: '2.5px 4px' }}>{report.posyanduLokasi || '-'}</td>
            <td style={{ padding: '2.5px 4px', fontWeight: 'bold' }}>Periode</td>
            <td style={{ padding: '2.5px 2px' }}>:</td>
            <td style={{ padding: '2.5px 4px' }}>{report.periodeLaporan || 'Harian'}</td>
          </tr>
          <tr>
            <td style={{ padding: '2.5px 4px', fontWeight: 'bold' }}>Kader / Petugas Aktif</td>
            <td style={{ padding: '2.5px 2px' }}>:</td>
            <td style={{ padding: '2.5px 4px' }}>{report.posyanduJumlahPetugasKader || '-'}</td>
            <td style={{ padding: '2.5px 4px', fontWeight: 'bold' }}>Pelapor</td>
            <td style={{ padding: '2.5px 2px' }}>:</td>
            <td style={{ padding: '2.5px 4px' }}>{normalizePetugasDisplayName(report.namaPetugas)}</td>
          </tr>
        </tbody>
      </table>

      {/* Tabel A: 6 Kelompok Usia ILP */}
      <div className="mb-3.5">
        <div style={{ fontSize: '9.5pt', fontWeight: 'bold', marginBottom: '5px' }}>
          A. Layanan Integrasi Layanan Primer (ILP) — 6 Kelompok Usia Siklus Hidup
        </div>
        <table
          className="w-full"
          style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9pt' }}
        >
          <thead>
            <tr style={{ backgroundColor: '#ECFDF5' }}>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', width: '7%', textAlign: 'center' }}>
                No
              </th>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', textAlign: 'left' }}>
                Kelompok Usia ILP
              </th>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', width: '24%', textAlign: 'center' }}>
                Jumlah Dilayani (Jiwa)
              </th>
            </tr>
          </thead>
          <tbody>
            {ILP_AGE_GROUPS.map((grp, idx) => (
              <tr key={grp.key}>
                <td style={{ border: '1px solid #000000', padding: '4px 6px', textAlign: 'center' }}>
                  {idx + 1}
                </td>
                <td style={{ border: '1px solid #000000', padding: '4px 6px' }}>{grp.ilpLabel}</td>
                <td
                  style={{
                    border: '1px solid #000000',
                    padding: '4px 6px',
                    textAlign: 'center',
                    fontWeight: 'bold',
                  }}
                >
                  {Number(report[grp.key]) || 0}
                </td>
              </tr>
            ))}
            <tr style={{ backgroundColor: '#F8FAFC' }}>
              <td
                colSpan={2}
                style={{
                  border: '1px solid #000000',
                  padding: '5px 6px',
                  fontWeight: 'bold',
                  textAlign: 'right',
                }}
              >
                TOTAL SASARAN 6 KELOMPOK USIA ILP
              </td>
              <td
                style={{
                  border: '1px solid #000000',
                  padding: '5px 6px',
                  fontWeight: 'bold',
                  textAlign: 'center',
                }}
              >
                {totalUsia} Jiwa
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Tabel B: 6 Bidang SPM (Permendagri No. 13 Tahun 2024) */}
      <div className="mb-3.5">
        <div style={{ fontSize: '9.5pt', fontWeight: 'bold', marginBottom: '5px' }}>
          B. Capaian Pelayanan 6 Bidang SPM (Permendagri No. 13 Tahun 2024)
        </div>
        <table
          className="w-full"
          style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.8pt' }}
        >
          <thead>
            <tr style={{ backgroundColor: '#ECFDF5' }}>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', width: '6%', textAlign: 'center' }}>
                No
              </th>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', width: '24%', textAlign: 'left' }}>
                Bidang SPM
              </th>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', width: '12%', textAlign: 'center' }}>
                Status
              </th>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', width: '15%', textAlign: 'center' }}>
                Jumlah Layanan
              </th>
              <th style={{ border: '1px solid #000000', padding: '5px 6px', textAlign: 'left' }}>
                Catatan / Kegiatan Singkat
              </th>
            </tr>
          </thead>
          <tbody>
            {POSYANDU_SPM_DEFINITIONS.map((def) => {
              const item = spm[def.key];
              const count =
                def.key === 'kesehatan'
                  ? item.aktif
                    ? Math.max(totalUsia, Number(item.jumlahSasaran) || 0)
                    : 0
                  : item.aktif
                  ? Number(item.jumlahSasaran) || 0
                  : 0;
              const notes: string[] = [];
              if (item.kegiatan && item.kegiatan.length > 0) {
                notes.push(item.kegiatan.join(', '));
              }
              if (item.catatan && item.catatan.trim()) {
                notes.push(item.catatan.trim());
              }
              return (
                <tr key={def.key}>
                  <td style={{ border: '1px solid #000000', padding: '4px 6px', textAlign: 'center' }}>
                    {def.number}
                  </td>
                  <td style={{ border: '1px solid #000000', padding: '4px 6px', fontWeight: 'bold' }}>
                    {def.shortLabel}
                  </td>
                  <td style={{ border: '1px solid #000000', padding: '4px 6px', textAlign: 'center' }}>
                    {item.aktif ? 'Terlaksana' : '-'}
                  </td>
                  <td
                    style={{
                      border: '1px solid #000000',
                      padding: '4px 6px',
                      textAlign: 'center',
                      fontWeight: 'bold',
                    }}
                  >
                    {count}
                  </td>
                  <td style={{ border: '1px solid #000000', padding: '4px 6px' }}>
                    {notes.length > 0 ? notes.join(' — ') : '-'}
                  </td>
                </tr>
              );
            })}
            <tr style={{ backgroundColor: '#F8FAFC' }}>
              <td
                colSpan={3}
                style={{
                  border: '1px solid #000000',
                  padding: '5px 6px',
                  fontWeight: 'bold',
                  textAlign: 'right',
                }}
              >
                TOTAL PELAYANAN LINTAS 6 BIDANG SPM
              </td>
              <td
                style={{
                  border: '1px solid #000000',
                  padding: '5px 6px',
                  fontWeight: 'bold',
                  textAlign: 'center',
                }}
              >
                {totalLintasSpm}
              </td>
              <td style={{ border: '1px solid #000000', padding: '5px 6px', fontSize: '8pt' }}>
                {report.jumlahRujukanKesehatan ? `Rujukan Pustu/Puskesmas: ${report.jumlahRujukanKesehatan} jiwa` : '-'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Catatan Tambahan */}
      {report.posyanduKeterangan && (
        <div className="mb-3.5" style={{ fontSize: '8.8pt' }}>
          <strong>Catatan / Kendala / Tindak Lanjut:</strong> {report.posyanduKeterangan}
        </div>
      )}

      {/* Lampiran Foto Maks. 2 */}
      {photos.length > 0 && (
        <div className="mb-4 avoid-break">
          <div style={{ fontSize: '9.5pt', fontWeight: 'bold', marginBottom: '5px' }}>
            C. Dokumentasi Kegiatan (Maks. 2 Foto)
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: photos.length === 1 ? '1fr' : '1fr 1fr',
              gap: '10px',
            }}
          >
            {photos.slice(0, 2).map((foto, idx) => {
              const imgSrc = resolveFotoImgUrl(foto);
              return (
                <div
                  key={foto.id || idx}
                  style={{
                    border: '1px solid #94A3B8',
                    padding: '5px',
                    textAlign: 'center',
                  }}
                >
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={`Foto ${idx + 1}`}
                      style={{
                        width: '100%',
                        height: '148px',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        height: '148px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#64748B',
                        fontSize: '8.5pt',
                      }}
                    >
                      <Camera className="w-4 h-4 mr-1" /> Foto {idx + 1}
                    </div>
                  )}
                  <div style={{ fontSize: '7.8pt', marginTop: '3px', fontWeight: 'bold' }}>
                    Foto {idx + 1}: {unitName} ({formatTanggalIndoLong(report.tanggal)})
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Penandatangan Format 2027 Detail */}
      <div
        className="avoid-break"
        style={{
          marginTop: '18px',
          display: 'flex',
          justifyContent: 'flex-end',
          fontSize: '9pt',
        }}
      >
        <div style={{ width: '250px', textAlign: 'center' }}>
          <div>Medan, {formatTanggalIndoLong(report.tanggal)}</div>
          <div style={{ fontWeight: 'bold', marginTop: '4px', textTransform: 'uppercase' }}>
            {get2027SignatoryTitle(unitName)}
          </div>
          <div style={{ height: '50px' }} />
          <div style={{ fontWeight: 'bold', textDecoration: 'underline', textTransform: 'uppercase' }}>
            ( {normalizePetugasDisplayName(report.namaPetugas)} )
          </div>
        </div>
      </div>
    </div>
  );
};

interface PosyanduRecapPrintDocumentProps {
  reports: PosyanduReport[];
  selectedYear: number;
  recapMode: 'bulanan' | 'tahunan';
  selectedMonth?: number; // 1..12 when recapMode === 'bulanan'
  filterUnitLabel?: string; // e.g. 'Semua Unit' or 'Posyandu Mangga I'
  elementId?: string;
}

/**
 * Dokumen Cetak / PDF A4 Rekapitulasi Bulanan & Tahunan Posyandu
 * Otomatis memilih Format Lama (<= 2026) atau Format Baru ILP 6 SPM (>= 2027)
 */
export const PosyanduRecapPrintDocument: React.FC<PosyanduRecapPrintDocumentProps> = ({
  reports,
  selectedYear,
  recapMode,
  selectedMonth = 1,
  filterUnitLabel = 'Semua Unit',
  elementId = 'posyandu-recap-print-doc',
}) => {
  const is2027 = selectedYear >= 2027;
  const periodeTitle =
    recapMode === 'bulanan'
      ? `BULAN ${BULAN_INDO[Math.max(0, Math.min(11, selectedMonth - 1))].toUpperCase()} TAHUN ${selectedYear}`
      : `TAHUN ${selectedYear}`;
  const todayStr = formatTanggalIndoLong(new Date().toISOString().slice(0, 10));

  // Total 6 kelompok usia
  const ageTotals = ILP_AGE_GROUPS.map((g) => ({
    ...g,
    total: reports.reduce((acc, r) => acc + (Number(r[g.key]) || 0), 0),
  }));
  const grandTotalUsia = ageTotals.reduce((acc, x) => acc + x.total, 0);

  if (!is2027) {
    // =========================================================================
    // REKAP FORMAT LAMA (TAHUN <= 2026)
    // =========================================================================
    // Kelompokkan per Posyandu + Lingkungan lama
    const unitMap = new Map<
      string,
      {
        nama: string;
        lk: string;
        count: number;
        u02: number;
        u25: number;
        u612: number;
        u1318: number;
        u1959: number;
        u60: number;
        total: number;
      }
    >();

    reports.forEach((r) => {
      const nama = resolvePosyanduUnitName(r);
      const lk = r.nomorLingkungan ? `Lk ${r.nomorLingkungan}` : r.lingkungan || '-';
      const key = `${nama.toLowerCase()}__${lk.toLowerCase()}`;
      const existing = unitMap.get(key) || {
        nama,
        lk,
        count: 0,
        u02: 0,
        u25: 0,
        u612: 0,
        u1318: 0,
        u1959: 0,
        u60: 0,
        total: 0,
      };
      existing.count += 1;
      existing.u02 += Number(r.posyanduBayi02Tahun) || 0;
      existing.u25 += Number(r.posyanduBalita25Tahun) || 0;
      existing.u612 += Number(r.posyanduAnak612Tahun) || 0;
      existing.u1318 += Number(r.posyanduRemaja1318Tahun) || 0;
      existing.u1959 += Number(r.posyanduDewasaIbuHamil1959Tahun) || 0;
      existing.u60 += Number(r.posyanduLansia60TahunKeatas) || 0;
      existing.total += getKesehatanAgeTotal(r);
      unitMap.set(key, existing);
    });

    const rows = Array.from(unitMap.values()).sort((a, b) => a.nama.localeCompare(b.nama));

    return (
      <div
        id={elementId}
        className="bg-white text-black mx-auto shadow-md border border-slate-300"
        style={{
          width: '210mm',
          minHeight: '297mm',
          padding: '13mm 14mm',
          boxSizing: 'border-box',
          fontFamily: "'Times New Roman', Times, serif",
          color: '#000000',
        }}
      >
        <KopSuratPkk />

        <div className="text-center mb-4">
          <div
            className="font-bold uppercase underline"
            style={{ fontSize: '12pt', lineHeight: '1.25' }}
          >
            REKAPITULASI {recapMode === 'bulanan' ? 'BULANAN' : 'TAHUNAN'} PELAYANAN POSYANDU &amp; KESEHATAN KELUARGA
          </div>
          <div style={{ fontSize: '10pt', fontWeight: 'bold', marginTop: '3px' }}>
            {periodeTitle}
          </div>
          {filterUnitLabel && filterUnitLabel !== 'Semua Unit' && (
            <div style={{ fontSize: '9pt', marginTop: '2px' }}>Filter: {filterUnitLabel}</div>
          )}
        </div>

        <table
          className="w-full mb-4"
          style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.3pt' }}
        >
          <thead>
            <tr style={{ backgroundColor: '#F1F5F9' }}>
              <th style={{ border: '1px solid #000', padding: '5px 4px', textAlign: 'center', width: '5%' }}>No</th>
              <th style={{ border: '1px solid #000', padding: '5px 5px', textAlign: 'left' }}>Nama Posyandu</th>
              <th style={{ border: '1px solid #000', padding: '5px 4px', textAlign: 'center', width: '9%' }}>Wilayah</th>
              <th style={{ border: '1px solid #000', padding: '5px 4px', textAlign: 'center', width: '7%' }}>Lap.</th>
              <th style={{ border: '1px solid #000', padding: '5px 3px', textAlign: 'center', width: '8%' }}>0-2</th>
              <th style={{ border: '1px solid #000', padding: '5px 3px', textAlign: 'center', width: '8%' }}>2-5</th>
              <th style={{ border: '1px solid #000', padding: '5px 3px', textAlign: 'center', width: '8%' }}>6-12</th>
              <th style={{ border: '1px solid #000', padding: '5px 3px', textAlign: 'center', width: '8%' }}>13-18</th>
              <th style={{ border: '1px solid #000', padding: '5px 3px', textAlign: 'center', width: '10%' }}>19-59</th>
              <th style={{ border: '1px solid #000', padding: '5px 3px', textAlign: 'center', width: '8%' }}>60+</th>
              <th style={{ border: '1px solid #000', padding: '5px 4px', textAlign: 'center', width: '10%' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} style={{ border: '1px solid #000', padding: '10px', textAlign: 'center' }}>
                  Belum ada laporan Posyandu pada periode ini.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={`${row.nama}_${row.lk}_${idx}`}>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{idx + 1}</td>
                  <td style={{ border: '1px solid #000', padding: '4px 5px', fontWeight: 'bold' }}>{row.nama}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.lk}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.count}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.u02}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.u25}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.u612}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.u1318}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.u1959}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center' }}>{row.u60}</td>
                  <td style={{ border: '1px solid #000', padding: '4px', textAlign: 'center', fontWeight: 'bold' }}>
                    {row.total}
                  </td>
                </tr>
              ))
            )}
            <tr style={{ backgroundColor: '#F8FAFC', fontWeight: 'bold' }}>
              <td colSpan={3} style={{ border: '1px solid #000', padding: '5px', textAlign: 'right' }}>
                JUMLAH TOTAL
              </td>
              <td style={{ border: '1px solid #000', padding: '5px', textAlign: 'center' }}>{reports.length}</td>
              {ageTotals.map((a) => (
                <td key={a.key} style={{ border: '1px solid #000', padding: '5px', textAlign: 'center' }}>
                  {a.total}
                </td>
              ))}
              <td style={{ border: '1px solid #000', padding: '5px', textAlign: 'center' }}>{grandTotalUsia}</td>
            </tr>
          </tbody>
        </table>

        {/* Tanda Tangan Rekap Format Lama */}
        <div
          className="avoid-break"
          style={{
            marginTop: '24px',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '24px',
            fontSize: '9pt',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div>Mengetahui,</div>
            <div style={{ fontWeight: 'bold', marginTop: '3px' }}>LURAH MANGGA</div>
            <div style={{ height: '54px' }} />
            <div style={{ fontWeight: 'bold', textDecoration: 'underline' }}>
              ( ________________________ )
            </div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div>Medan, {todayStr}</div>
            <div style={{ fontWeight: 'bold', marginTop: '3px' }}>KETUA TP-PKK KELURAHAN MANGGA</div>
            <div style={{ height: '54px' }} />
            <div style={{ fontWeight: 'bold', textDecoration: 'underline' }}>
              ( ________________________ )
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // REKAP FORMAT BARU (TAHUN >= 2027) — 10 UNIT POSYANDU MANGGA I–X + 6 BIDANG SPM
  // ===========================================================================
  const unitRows2027 = POSYANDU_ILP_UNITS.map((unit) => {
    const unitReports = reports.filter((r) => {
      const n = resolvePosyanduUnitName(r).toLowerCase();
      return (
        r.nomorPosyandu === unit.nomor ||
        r.unitPosyanduId === unit.id ||
        n === unit.namaPosyandu.toLowerCase()
      );
    });

    const u02 = unitReports.reduce((s, r) => s + (Number(r.posyanduBayi02Tahun) || 0), 0);
    const u25 = unitReports.reduce((s, r) => s + (Number(r.posyanduBalita25Tahun) || 0), 0);
    const u612 = unitReports.reduce((s, r) => s + (Number(r.posyanduAnak612Tahun) || 0), 0);
    const u1318 = unitReports.reduce((s, r) => s + (Number(r.posyanduRemaja1318Tahun) || 0), 0);
    const u1959 = unitReports.reduce((s, r) => s + (Number(r.posyanduDewasaIbuHamil1959Tahun) || 0), 0);
    const u60 = unitReports.reduce((s, r) => s + (Number(r.posyanduLansia60TahunKeatas) || 0), 0);
    const totalUsia = u02 + u25 + u612 + u1318 + u1959 + u60;
    const totalSpm = unitReports.reduce((s, r) => s + getTotalLintasSpm(r), 0);

    return {
      unit,
      count: unitReports.length,
      u02,
      u25,
      u612,
      u1318,
      u1959,
      u60,
      totalUsia,
      totalSpm,
    };
  });

  const spmSummary2027 = POSYANDU_SPM_DEFINITIONS.map((def) => {
    let aktifCount = 0;
    let totalLayanan = 0;
    reports.forEach((r) => {
      const spm = normalizePosyanduSpm(r);
      const d = spm[def.key];
      if (d.aktif) {
        aktifCount += 1;
        totalLayanan +=
          def.key === 'kesehatan'
            ? Math.max(getKesehatanAgeTotal(r), Number(d.jumlahSasaran) || 0)
            : Number(d.jumlahSasaran) || 0;
      }
    });
    return { def, aktifCount, totalLayanan };
  });

  const grandTotalLintasSpm = spmSummary2027.reduce((s, x) => s + x.totalLayanan, 0);
  const rightSignatory =
    filterUnitLabel && filterUnitLabel.toUpperCase().startsWith('POSYANDU MANGGA')
      ? `KETUA ${filterUnitLabel.toUpperCase()}`
      : 'TIM PEMBINA POSYANDU KELURAHAN MANGGA';

  return (
    <div
      id={elementId}
      className="bg-white text-black mx-auto shadow-md border border-slate-300"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '12mm 14mm',
        boxSizing: 'border-box',
        fontFamily: "'Times New Roman', Times, serif",
        color: '#000000',
      }}
    >
      <KopSuratPosyanduIlp2027 />

      <div className="text-center mb-3.5">
        <div
          className="font-bold uppercase underline"
          style={{ fontSize: '12pt', lineHeight: '1.25' }}
        >
          REKAPITULASI {recapMode === 'bulanan' ? 'BULANAN' : 'TAHUNAN'} PELAYANAN POSYANDU ILP 6 SPM
        </div>
        <div style={{ fontSize: '10pt', fontWeight: 'bold', marginTop: '2px' }}>
          {periodeTitle}
        </div>
        {filterUnitLabel && filterUnitLabel !== 'Semua Unit' && (
          <div style={{ fontSize: '9pt', marginTop: '2px' }}>Unit: {filterUnitLabel}</div>
        )}
      </div>

      {/* Tabel A: 10 Unit Posyandu Mangga I–X (6 Kelompok Usia ILP) */}
      <div className="mb-3.5">
        <div style={{ fontSize: '9.5pt', fontWeight: 'bold', marginBottom: '4px' }}>
          A. Rekapitulasi 10 Unit Posyandu Mangga I–X (6 Kelompok Usia ILP)
        </div>
        <table
          className="w-full"
          style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}
        >
          <thead>
            <tr style={{ backgroundColor: '#ECFDF5' }}>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '4%' }}>No</th>
              <th style={{ border: '1px solid #000', padding: '4px 5px', textAlign: 'left' }}>Unit Posyandu</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '6%' }}>Lap.</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '8%' }}>0-2 thn</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '8%' }}>2-5 thn</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '8%' }}>6-12 thn</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '8%' }}>13-18 thn</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '9%' }}>19-59 thn</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '8%' }}>60+ thn</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '9%' }}>Tot. ILP</th>
              <th style={{ border: '1px solid #000', padding: '4px 3px', textAlign: 'center', width: '10%' }}>Tot. 6 SPM</th>
            </tr>
          </thead>
          <tbody>
            {unitRows2027.map((row, idx) => (
              <tr key={row.unit.id}>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{idx + 1}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 5px', fontWeight: 'bold' }}>
                  {row.unit.namaPosyandu}
                </td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{row.count}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{row.u02}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{row.u25}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{row.u612}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{row.u1318}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{row.u1959}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center' }}>{row.u60}</td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center', fontWeight: 'bold' }}>
                  {row.totalUsia}
                </td>
                <td style={{ border: '1px solid #000', padding: '3.5px 3px', textAlign: 'center', fontWeight: 'bold' }}>
                  {row.totalSpm}
                </td>
              </tr>
            ))}
            <tr style={{ backgroundColor: '#F8FAFC', fontWeight: 'bold' }}>
              <td colSpan={2} style={{ border: '1px solid #000', padding: '4.5px 5px', textAlign: 'right' }}>
                JUMLAH TOTAL
              </td>
              <td style={{ border: '1px solid #000', padding: '4.5px 3px', textAlign: 'center' }}>
                {reports.length}
              </td>
              {ageTotals.map((a) => (
                <td key={a.key} style={{ border: '1px solid #000', padding: '4.5px 3px', textAlign: 'center' }}>
                  {a.total}
                </td>
              ))}
              <td style={{ border: '1px solid #000', padding: '4.5px 3px', textAlign: 'center' }}>
                {grandTotalUsia}
              </td>
              <td style={{ border: '1px solid #000', padding: '4.5px 3px', textAlign: 'center' }}>
                {grandTotalLintasSpm}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Tabel B: Rekapitulasi 6 Bidang SPM */}
      <div className="mb-4">
        <div style={{ fontSize: '9.5pt', fontWeight: 'bold', marginBottom: '4px' }}>
          B. Rekapitulasi Pelayanan 6 Bidang SPM (Permendagri No. 13 Tahun 2024)
        </div>
        <table
          className="w-full"
          style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.5pt' }}
        >
          <thead>
            <tr style={{ backgroundColor: '#ECFDF5' }}>
              <th style={{ border: '1px solid #000', padding: '4px 5px', width: '7%', textAlign: 'center' }}>No</th>
              <th style={{ border: '1px solid #000', padding: '4px 6px', textAlign: 'left' }}>Bidang SPM</th>
              <th style={{ border: '1px solid #000', padding: '4px 6px', width: '24%', textAlign: 'center' }}>
                Frekuensi Pelaksanaan
              </th>
              <th style={{ border: '1px solid #000', padding: '4px 6px', width: '24%', textAlign: 'center' }}>
                Total Penerima Layanan
              </th>
            </tr>
          </thead>
          <tbody>
            {spmSummary2027.map(({ def, aktifCount, totalLayanan }) => (
              <tr key={def.key}>
                <td style={{ border: '1px solid #000', padding: '4px 5px', textAlign: 'center' }}>
                  {def.number}
                </td>
                <td style={{ border: '1px solid #000', padding: '4px 6px', fontWeight: 'bold' }}>
                  {def.shortLabel}
                </td>
                <td style={{ border: '1px solid #000', padding: '4px 6px', textAlign: 'center' }}>
                  {aktifCount} kegiatan
                </td>
                <td style={{ border: '1px solid #000', padding: '4px 6px', textAlign: 'center', fontWeight: 'bold' }}>
                  {totalLayanan}
                </td>
              </tr>
            ))}
            <tr style={{ backgroundColor: '#F8FAFC', fontWeight: 'bold' }}>
              <td colSpan={3} style={{ border: '1px solid #000', padding: '4.5px 6px', textAlign: 'right' }}>
                TOTAL PELAYANAN LINTAS 6 BIDANG SPM
              </td>
              <td style={{ border: '1px solid #000', padding: '4.5px 6px', textAlign: 'center' }}>
                {grandTotalLintasSpm}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Tanda Tangan Rekap 2027 (Mengetahui Lurah Mangga) */}
      <div
        className="avoid-break"
        style={{
          marginTop: '20px',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '24px',
          fontSize: '9pt',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div>Mengetahui,</div>
          <div style={{ fontWeight: 'bold', marginTop: '3px' }}>LURAH MANGGA</div>
          <div style={{ height: '52px' }} />
          <div style={{ fontWeight: 'bold', textDecoration: 'underline' }}>
            ( ________________________ )
          </div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div>Medan, {todayStr}</div>
          <div style={{ fontWeight: 'bold', marginTop: '3px', textTransform: 'uppercase' }}>
            {rightSignatory}
          </div>
          <div style={{ height: '52px' }} />
          <div style={{ fontWeight: 'bold', textDecoration: 'underline' }}>
            ( ________________________ )
          </div>
        </div>
      </div>
    </div>
  );
};
