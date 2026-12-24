import React from 'react';
import { ShieldCheck, Lock, EyeOff, FileCheck2, MapPin, X } from 'lucide-react';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-[#E2E8F0] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-[#0F766E] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base leading-tight">
                Kebijakan Privasi & Pelindungan Data Pribadi
              </h3>
              <p className="text-xs text-teal-100 truncate">
                Kepatuhan UU No. 27 Tahun 2022 (UU PDP) • Kelurahan Mangga
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kebijakan privasi"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-teal-100 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
          <p className="text-slate-600">
            Pemerintah Kelurahan Mangga, Kecamatan Medan Tuntungan, Kota Medan berkomitmen melindungi kerahasiaan data pribadi warga yang disampaikan melalui portal layanan digital <strong>SI-MANGGA</strong> sesuai ketentuan <strong>Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP)</strong>.
          </p>

          <div className="p-4 rounded-xl bg-slate-50 border border-[#E2E8F0] space-y-2">
            <h4 className="font-display font-bold text-slate-900 flex items-center gap-2 text-sm">
              <FileCheck2 className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span>1. Tujuan Pemrosesan Data</span>
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600">
              <li>
                <strong>Permohonan Surat:</strong> Identitas (NIK, nama, TTL, alamat, nomor WhatsApp) dan dokumen pendukung (KK, KTP, pengantar Kepling, bukti PBB) hanya digunakan untuk verifikasi berjenjang dan penerbitan surat resmi kelurahan.
              </li>
              <li>
                <strong>Layanan Pengaduan:</strong> Data lokasi dan uraian laporan diproses untuk tindak lanjut penanganan oleh perangkat kelurahan; warga dapat memilih mode <strong>Laporan Anonim</strong> untuk menyembunyikan nama dan nomor WhatsApp.
              </li>
              <li>
                <strong>Musrenbang 2027:</strong> Usulan kegiatan digunakan dalam perencanaan pembangunan kelurahan.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-[#E2E8F0] space-y-2">
            <h4 className="font-display font-bold text-slate-900 flex items-center gap-2 text-sm">
              <Lock className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span>2. Keamanan Akses & Penyamaran Publik</span>
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600">
              <li>
                Pelacakan status layanan pada menu <strong>Cek Status</strong> wajib menggunakan verifikasi 2 faktor (Nomor Tiket beserta 4 digit terakhir NIK atau PIN Tiket).
              </li>
              <li>
                Nama pemohon, NIK, alamat lengkap, dan identitas pengusul Musrenbang disamarkan secara otomatis pada halaman yang dapat diakses publik.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-[#E2E8F0] space-y-2">
            <h4 className="font-display font-bold text-slate-900 flex items-center gap-2 text-sm">
              <EyeOff className="w-4 h-4 text-[#0F766E] shrink-0" />
              <span>3. Hak Subjek Data & Layanan Pengaduan Data</span>
            </h4>
            <p className="text-xs text-slate-600">
              Warga berhak meminta perbaikan, pembaruan, atau penghapusan arsip data pribadi sesuai peraturan perundang-undangan dengan mendatangi langsung kantor kelurahan atau menghubungi kanal resmi.
            </p>
            <div className="flex items-start gap-2 pt-1 text-xs text-slate-700 font-medium">
              <MapPin className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <span>
                Kantor Lurah Mangga: Jl. Tembakau Raya No.35A, Perumnas Simalingkar, Medan 20141 • Email: kel.mangga@pemkomedan.go.id
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Tutup & Mengerti
          </button>
        </div>
      </div>
    </div>
  );
};
