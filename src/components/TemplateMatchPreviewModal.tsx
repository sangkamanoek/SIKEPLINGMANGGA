import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
  X,
  XCircle,
} from 'lucide-react';
import { DriveTemplateMapping, PermohonanSurat } from '../types';
import {
  PERMOHONAN_FIELD_OPTIONS,
  PHOTO_SLOT_OPTIONS,
  buildTemplateMatchReport,
  formatHumanLabelFromPlaceholder,
  parseCustomMappingTarget,
  serializeCustomMappingTarget,
} from '../lib/driveTemplateService';

interface TemplateMatchPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  surat: PermohonanSurat | null;
  mapping: DriveTemplateMapping | null;
  targetAction: 'docx' | 'print' | 'drive';
  isProcessing: boolean;
  onConfirmGenerate: (opts: {
    customMappingsOverride: Record<string, string>;
    perPrintOverrides: Record<string, string>;
    persistMappings: boolean;
    fallbackBuiltin?: boolean;
  }) => Promise<void>;
}

export const TemplateMatchPreviewModal: React.FC<TemplateMatchPreviewModalProps> = ({
  isOpen,
  onClose,
  surat,
  mapping,
  targetAction,
  isProcessing,
  onConfirmGenerate,
}) => {
  const [draftCustomMappings, setDraftCustomMappings] = useState<Record<string, string>>({});
  const [perPrintOverrides, setPerPrintOverrides] = useState<Record<string, string>>({});
  const [persistMappings, setPersistMappings] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen || !mapping) return;
    setDraftCustomMappings({ ...(mapping.customMappings || {}) });
    setPerPrintOverrides({});
    setPersistMappings(true);
  }, [isOpen, mapping, surat?.id]);

  const rows = useMemo(() => {
    if (!surat || !mapping) return [];
    return buildTemplateMatchReport(
      surat,
      mapping,
      draftCustomMappings,
      perPrintOverrides
    );
  }, [surat, mapping, draftCustomMappings, perPrintOverrides]);

  const stats = useMemo(() => {
    const total = rows.length;
    const textReady = rows.filter((r) => r.kind === 'text' && r.status === 'ready').length;
    const photoReady = rows.filter((r) => r.kind === 'photo' && r.status === 'ready').length;
    const attention = rows.filter((r) => r.status !== 'ready').length;
    return { total, textReady, photoReady, attention };
  }, [rows]);

  if (!isOpen || !surat || !mapping) return null;

  const actionLabel =
    targetAction === 'docx'
      ? 'Terapkan, Unduh Word & Simpan ke Drive'
      : targetAction === 'print'
      ? 'Terapkan, Pratinjau PDF & Simpan ke Drive'
      : 'Terapkan & Simpan ke Drive';

  const handleMappingChange = (placeholder: string, selectVal: string) => {
    setDraftCustomMappings((prev) => {
      const next = { ...prev };
      if (!selectVal || selectVal === '__AUTO__') {
        delete next[placeholder];
      } else if (selectVal === '__CITIZEN_INPUT__') {
        next[placeholder] = serializeCustomMappingTarget({
          type: 'citizen_input',
          label: formatHumanLabelFromPlaceholder(placeholder),
        });
      } else if (selectVal === '__LITERAL__') {
        next[placeholder] = serializeCustomMappingTarget({
          type: 'literal',
          value: perPrintOverrides[placeholder] ?? '',
        });
      } else {
        next[placeholder] = selectVal;
      }
      return next;
    });

    // Hapus override manual pada placeholder ini jika pengguna mengganti sumber pemetaannya
    setPerPrintOverrides((prev) => {
      if (!(placeholder in prev)) return prev;
      const next = { ...prev };
      delete next[placeholder];
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full p-5 sm:p-6 shadow-2xl space-y-5 my-4 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-slate-900">
              Pratinjau Pencocokan Variabel &amp; Lampiran Foto
            </h3>
            <p className="text-xs text-slate-500 mt-1 truncate">
              {surat.namaJenisSurat} · Pemohon: <strong className="text-slate-700">{surat.namaPemohon}</strong> · Template:{' '}
              <span className="font-mono text-slate-700">{mapping.driveFileName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0"
            aria-label="Tutup pratinjau pencocokan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Ringkasan Pencocokan */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50 shrink-0">
          <div className="p-3">
            <div className="text-[11px] font-medium text-slate-500">Total Variabel</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {stats.total}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[11px] font-medium text-slate-500">Variabel Teks Siap</div>
            <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
              {stats.textReady}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[11px] font-medium text-slate-500">Foto Lampiran Siap</div>
            <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
              {stats.photoReady}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[11px] font-medium text-slate-500">Perlu Dicek / Kosong</div>
            <div
              className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                stats.attention > 0 ? 'text-amber-700' : 'text-slate-500'
              }`}
            >
              {stats.attention}
            </div>
          </div>
        </div>

        {/* Tabel Verifikasi Variabel & Foto */}
        <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl">
          {rows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-600 space-y-2">
              <FileText className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="font-semibold text-slate-800">
                Belum ada penanda variabel khusus yang terdeteksi saat pemindaian awal.
              </p>
              <p className="text-slate-500 max-w-md mx-auto">
                Anda tetap dapat melanjutkan proses cetak; aplikasi akan menerapkan seluruh kamus variabel standar Kelurahan secara otomatis.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Variabel Template</th>
                    <th className="py-2.5 px-3">Sumber Pemetaan</th>
                    <th className="py-2.5 px-3">Nilai Isian Warga / Foto Lampiran</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {rows.map((row) => {
                    const currentRawRule = draftCustomMappings[row.placeholder] || '__AUTO__';
                    const parsed = parseCustomMappingTarget(currentRawRule);
                    const selectValue =
                      parsed.type === 'auto'
                        ? '__AUTO__'
                        : parsed.type === 'citizen_input'
                        ? '__CITIZEN_INPUT__'
                        : parsed.type === 'literal'
                        ? '__LITERAL__'
                        : currentRawRule;

                    return (
                      <tr key={row.placeholder} className="hover:bg-slate-50/70 align-top">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono text-[11px] font-semibold text-slate-900">
                            {row.placeholder}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {row.kind === 'photo' ? 'Slot Foto' : 'Variabel Teks'}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 min-w-[210px]">
                          <select
                            value={selectValue}
                            onChange={(e) => handleMappingChange(row.placeholder, e.target.value)}
                            className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#293880]"
                          >
                            <option value="__AUTO__">Otomatis ({row.sourceLabel})</option>
                            <optgroup label="Data Pemohon & Surat">
                              {PERMOHONAN_FIELD_OPTIONS.map((opt) => (
                                <option key={opt.id} value={`field:${opt.id}`}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Kotak Foto Lampiran">
                              {PHOTO_SLOT_OPTIONS.map((slot) => (
                                <option key={slot.field} value={`photo:${slot.field}`}>
                                  Foto: {slot.label}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Kustom">
                              <option value="__CITIZEN_INPUT__">Isian Form Warga</option>
                              <option value="__LITERAL__">Teks Tetap</option>
                            </optgroup>
                          </select>
                        </td>

                        <td className="py-2.5 px-3 min-w-[240px]">
                          {row.kind === 'photo' ? (
                            row.resolvedImageUrl ? (
                              <div className="flex items-center gap-2.5">
                                <img
                                  src={row.resolvedImageUrl}
                                  alt={row.sourceLabel}
                                  referrerPolicy="no-referrer"
                                  className="w-16 h-11 object-cover rounded border border-slate-200 bg-slate-100 shrink-0"
                                />
                                <div className="text-slate-700 leading-snug">
                                  <div className="font-semibold flex items-center gap-1">
                                    <ImageIcon className="w-3.5 h-3.5 text-[#293880]" />
                                    <span>{row.sourceLabel}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Akan disisipkan ke kotak lampiran
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <span className="text-amber-700 text-xs">
                                Berkas {row.sourceLabel} belum diunggah pemohon.
                              </span>
                            )
                          ) : (
                            <input
                              type="text"
                              value={
                                perPrintOverrides[row.placeholder] !== undefined
                                  ? perPrintOverrides[row.placeholder]
                                  : row.resolvedText
                              }
                              onChange={(e) =>
                                setPerPrintOverrides((prev) => ({
                                  ...prev,
                                  [row.placeholder]: e.target.value,
                                }))
                              }
                              placeholder="Ketik nilai pengganti jika kosong/kurang tepat..."
                              className="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#293880]"
                            />
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap pt-3.5">
                          {row.status === 'ready' ? (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Siap</span>
                            </span>
                          ) : row.status === 'empty' ? (
                            <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Kosong</span>
                            </span>
                          ) : (
                            <span className="text-rose-700 font-semibold inline-flex items-center gap-1">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Belum Cocok</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={persistMappings}
              onChange={(e) => setPersistMappings(e.target.checked)}
              className="rounded border-slate-300 text-[#293880] focus:ring-[#293880]"
            />
            <span>Simpan perubahan aturan pemetaan sumber data untuk jenis surat ini</span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              Batal
            </button>

            {targetAction !== 'drive' && (
              <button
                type="button"
                disabled={isProcessing}
                onClick={() =>
                  onConfirmGenerate({
                    customMappingsOverride: draftCustomMappings,
                    perPrintOverrides,
                    persistMappings: false,
                    fallbackBuiltin: true,
                  })
                }
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                Pakai Format Bawaan
              </button>
            )}

            <button
              type="button"
              disabled={isProcessing}
              onClick={() =>
                onConfirmGenerate({
                  customMappingsOverride: draftCustomMappings,
                  perPrintOverrides,
                  persistMappings,
                  fallbackBuiltin: false,
                })
              }
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#293880] hover:bg-[#1f2b66] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isProcessing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>{isProcessing ? 'Memproses Template...' : actionLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
