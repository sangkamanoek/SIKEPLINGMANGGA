import React, { useEffect, useState } from 'react';
import { FileText, Clock, CheckCircle2, FileCheck, ArrowRight, X } from 'lucide-react';
import { MasterJenisSurat } from '../types';
import { getLocalMasterJenisSurat, subscribeMasterJenisSurat } from '../lib/layananWargaService';

interface PanduanSyaratModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGoToLayanan?: () => void;
}

const PUBLIC_SURAT_ORDER = ['domisili_diri', 'penghasilan', 'domisili_usaha'] as const;
const PUBLIC_SURAT_EXCLUDED_REGEX = /\bsktm\b|tidak\s+mampu/i;

function filterAndOrderPublicJenisSurat(items: MasterJenisSurat[]): MasterJenisSurat[] {
  const byId = new Map<string, MasterJenisSurat>();
  for (const item of items) {
    if (!item || item.isActive === false) continue;
    const idStr = String(item.id || '').trim();
    const namaStr = String(item.nama || '').trim();
    if (PUBLIC_SURAT_EXCLUDED_REGEX.test(idStr) || PUBLIC_SURAT_EXCLUDED_REGEX.test(namaStr)) {
      continue;
    }
    if ((PUBLIC_SURAT_ORDER as readonly string[]).includes(idStr)) {
      byId.set(idStr, item);
    }
  }
  return PUBLIC_SURAT_ORDER
    .map((id) => byId.get(id))
    .filter((item): item is MasterJenisSurat => Boolean(item));
}

export const PanduanSyaratModal: React.FC<PanduanSyaratModalProps> = ({
  isOpen,
  onClose,
  onGoToLayanan,
}) => {
  const [jenisList, setJenisList] = useState<MasterJenisSurat[]>(() =>
    filterAndOrderPublicJenisSurat(getLocalMasterJenisSurat())
  );

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeMasterJenisSurat((items) => {
      setJenisList(filterAndOrderPublicJenisSurat(items));
    });
    return () => unsub();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-[#E2E8F0] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-[#0F766E] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base leading-tight">
                Panduan, Syarat Berkas & Estimasi SLA
              </h3>
              <p className="text-xs text-teal-100 truncate">
                Standar Pelayanan Kelurahan Mangga • Kota Medan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan layanan"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-teal-100 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {/* SLA & Office Hours Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold text-slate-900">Jam Operasional Kantor</p>
                <p className="text-slate-600 mt-0.5">
                  Senin – Jumat, 08.00 – 16.30 WIB (Sabtu, Minggu & libur nasional tutup)
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-2.5">
              <FileCheck className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold text-slate-900">Estimasi Waktu Penyelesaian (SLA)</p>
                <p className="text-slate-600 mt-0.5">
                  Permohonan Surat: Maksimal 1 hari kerja setelah berkas dinyatakan lengkap dan divalidasi Kepala Lingkungan.
                </p>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-[#E2E8F0] text-xs text-slate-700">
            <strong>Format Berkas Digital:</strong> Unggah foto (JPG/PNG/WebP) atau dokumen PDF yang jelas terbaca dengan ukuran maksimal <strong>2 MB</strong> per berkas.
          </div>

          {/* Requirements by Document Type */}
          <div className="space-y-3">
            <h4 className="font-display text-sm font-bold text-slate-900">
              Daftar Jenis Surat & Persyaratan
            </h4>
            {jenisList.map((jenis) => (
              <div
                key={jenis.id}
                className="p-4 rounded-xl border border-[#E2E8F0] bg-white shadow-2xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="font-display font-bold text-sm text-[#0F766E]">
                      {jenis.nama}
                    </h5>
                    <p className="text-xs text-slate-600 mt-0.5">{jenis.deskripsi}</p>
                  </div>
                </div>
                {jenis.syaratBerkas && jenis.syaratBerkas.length > 0 && (
                  <ul className="space-y-1 pt-1">
                    {jenis.syaratBerkas.map((syarat, idx) => (
                      <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0 mt-0.5" />
                        <span>{syarat}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
          >
            Tutup
          </button>
          {onGoToLayanan && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToLayanan();
              }}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Mulai Permohonan Surat</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
