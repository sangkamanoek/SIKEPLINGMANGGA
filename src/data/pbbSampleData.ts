export interface PbbRiwayatBayarEntry {
  tglBayar?: string | null;
  jumlahBayar?: number | null;
  buktiBayarUrl?: string | null;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SpptPbbItem {
  id: string;
  no?: number;
  nop: string;
  namaWp: string;
  alamatObjek?: string;
  alamatOp?: string;
  lingkungan?: number;
  buku?: string | number;
  pbbTerutang?: number;
  ketetapan?: number;
  terbayar?: number;
  jumlahBayar?: number | null;
  status: 'LUNAS' | 'BELUM_LUNAS' | 'Sudah Bayar' | 'Belum Bayar' | 'Bermasalah' | string;
  keterangan?: string;
  tglBayar?: string | null;
  updatedAt?: string;
  isDiskon?: boolean;
  diskonPembayaran?: number;
  persenDiskon?: number;
  isBermasalah?: boolean;
  masalahNote?: string;
  riwayatStatus?: Record<string, 'Sudah Bayar' | 'Belum Bayar' | 'Bermasalah' | string>;
  riwayatBayar?: Record<string, PbbRiwayatBayarEntry>;
}

export const INITIAL_PBB_SUMMARY = { totalKetetapan: 0, totalTerbayar: 0, persentase: 0 };
export const SAMPLE_SPPT_ITEMS: SpptPbbItem[] = [];
export const PBB_SAMPLE_DATA = [];
