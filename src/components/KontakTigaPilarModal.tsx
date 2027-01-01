import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PhoneCall,
  X,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Building2,
  Shield,
  ShieldCheck,
  RotateCcw,
  LucideIcon,
} from 'lucide-react';
import {
  DEFAULT_KONTAK_TIGA_PILAR,
  KontakPilarKey,
  KontakTigaPilarData,
  KontakTigaPilarInput,
  fetchKontakTigaPilar,
  formatReadableWaNumber,
  getCachedKontakTigaPilar,
  normalizeWaNumber,
  saveKontakTigaPilar,
} from '../lib/kontakTigaPilarService';

interface KontakTigaPilarModalProps {
  isOpen: boolean;
  onClose: () => void;
  updatedBy?: string;
  onSaved?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const PILAR_FIELDS: Array<{
  key: KontakPilarKey;
  title: string;
  accentStrip: string;
  iconBg: string;
  labelPlaceholder: string;
  subjudulPlaceholder: string;
  Icon: LucideIcon;
}> = [
  {
    key: 'waCenter',
    title: '1. WA Center Kelurahan',
    accentStrip: 'bg-[#0F766E]',
    iconBg: 'bg-teal-50 text-[#0F766E] border-teal-100',
    labelPlaceholder: 'Contoh: WA Center Kelurahan',
    subjudulPlaceholder: 'Contoh: Layanan & Informasi',
    Icon: Building2,
  },
  {
    key: 'babinsa',
    title: '2. Babinsa',
    accentStrip: 'bg-emerald-600',
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    labelPlaceholder: 'Contoh: Babinsa (atau Babinsa — Sertu ...)',
    subjudulPlaceholder: 'Contoh: Kewilayahan & Keamanan',
    Icon: Shield,
  },
  {
    key: 'bhabinkamtibmas',
    title: '3. Bhabinkamtibmas',
    accentStrip: 'bg-amber-500',
    iconBg: 'bg-amber-50 text-amber-700 border-amber-100',
    labelPlaceholder: 'Contoh: Bhabinkamtibmas (atau Bhabinkamtibmas — Aiptu ...)',
    subjudulPlaceholder: 'Contoh: Kamtibmas & Darurat',
    Icon: ShieldCheck,
  },
];

function createFormStateFromData(data: KontakTigaPilarData): KontakTigaPilarInput {
  return {
    waCenter: {
      label: data.waCenter.label,
      subjudul: data.waCenter.subjudul,
      nomorWa: data.waCenter.nomorWa,
    },
    babinsa: {
      label: data.babinsa.label,
      subjudul: data.babinsa.subjudul,
      nomorWa: data.babinsa.nomorWa,
    },
    bhabinkamtibmas: {
      label: data.bhabinkamtibmas.label,
      subjudul: data.bhabinkamtibmas.subjudul,
      nomorWa: data.bhabinkamtibmas.nomorWa,
    },
  };
}

export const KontakTigaPilarModal: React.FC<KontakTigaPilarModalProps> = ({
  isOpen,
  onClose,
  updatedBy = 'Lurah',
  onSaved,
}) => {
  const [form, setForm] = useState<KontakTigaPilarInput>(() =>
    createFormStateFromData(DEFAULT_KONTAK_TIGA_PILAR)
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    let hasLive = false;
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    getCachedKontakTigaPilar()
      .then((cached) => {
        if (!active || hasLive) return;
        setForm(createFormStateFromData(cached));
        setIsLoading(false);
      })
      .catch(() => {});

    fetchKontakTigaPilar()
      .then((fresh) => {
        if (!active) return;
        hasLive = true;
        setForm(createFormStateFromData(fresh));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, isSaving]);

  if (!isOpen) return null;

  const updateField = (
    key: KontakPilarKey,
    field: 'label' | 'subjudul' | 'nomorWa',
    value: string
  ) => {
    setForm((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
  };

  const handleResetDefault = () => {
    setErrorMsg('');
    setSuccessMsg('');
    setForm(createFormStateFromData(DEFAULT_KONTAK_TIGA_PILAR));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const keys: KontakPilarKey[] = ['waCenter', 'babinsa', 'bhabinkamtibmas'];
    for (const k of keys) {
      const item = form[k];
      if (!item.label.trim()) {
        setErrorMsg('Nama / Label untuk seluruh 3 kontak wajib diisi.');
        return;
      }
      const normalizedWa = normalizeWaNumber(item.nomorWa);
      if (normalizedWa.length < 10) {
        setErrorMsg(
          `Nomor WhatsApp untuk "${item.label.trim()}" tidak valid (minimal 10 digit).`
        );
        return;
      }
    }

    const normalizedPayload: KontakTigaPilarInput = {
      waCenter: {
        label: form.waCenter.label.trim(),
        subjudul:
          form.waCenter.subjudul.trim() ||
          DEFAULT_KONTAK_TIGA_PILAR.waCenter.subjudul,
        nomorWa: normalizeWaNumber(form.waCenter.nomorWa),
      },
      babinsa: {
        label: form.babinsa.label.trim(),
        subjudul:
          form.babinsa.subjudul.trim() ||
          DEFAULT_KONTAK_TIGA_PILAR.babinsa.subjudul,
        nomorWa: normalizeWaNumber(form.babinsa.nomorWa),
      },
      bhabinkamtibmas: {
        label: form.bhabinkamtibmas.label.trim(),
        subjudul:
          form.bhabinkamtibmas.subjudul.trim() ||
          DEFAULT_KONTAK_TIGA_PILAR.bhabinkamtibmas.subjudul,
        nomorWa: normalizeWaNumber(form.bhabinkamtibmas.nomorWa),
      },
    };

    setIsSaving(true);
    const res = await saveKontakTigaPilar(normalizedPayload, updatedBy);
    setIsSaving(false);

    if (res.success && res.data) {
      setForm(createFormStateFromData(res.data));
      const msg = 'Kontak Resmi Tiga Pilar berhasil diperbarui di Beranda publik.';
      setSuccessMsg(msg);
      onSaved?.(msg, 'success');
      setTimeout(() => {
        onClose();
      }, 450);
    } else {
      const code = res.error?.code ? `[${res.error.code}] ` : '';
      const msg = `${code}${res.error?.message || 'Gagal menyimpan Kontak Tiga Pilar.'}`;
      setErrorMsg(msg);
      onSaved?.(msg, 'error');
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[9990] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) {
          onClose();
        }
      }}
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col animate-fade-in">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Kontak Resmi Tiga Pilar
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Edit nomor WA &amp; label WA Center, Babinsa, dan Bhabinkamtibmas di Beranda (/)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Tutup modal kontak tiga pilar"
            className="w-9 h-9 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4"
        >
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#0F766E]" />
              <p className="text-xs font-medium">Memuat data Kontak Tiga Pilar...</p>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{successMsg}</span>
                </div>
              )}

              <p className="text-[11.5px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                Nomor WhatsApp otomatis dinormalisasi saat disimpan (misal <span className="font-semibold text-slate-700">0812-6647-5020</span> atau <span className="font-semibold text-slate-700">+62 812 6647 5020</span> otomatis disimpan menjadi <span className="font-semibold text-slate-700">6281266475020</span>).
              </p>

              <div className="space-y-3.5">
                {PILAR_FIELDS.map(
                  ({
                    key,
                    title,
                    accentStrip,
                    iconBg,
                    labelPlaceholder,
                    subjudulPlaceholder,
                    Icon,
                  }) => {
                    const item = form[key];
                    const normalizedPreview = normalizeWaNumber(item.nomorWa);
                    const readablePreview = normalizedPreview
                      ? formatReadableWaNumber(normalizedPreview)
                      : '-';

                    return (
                      <div
                        key={key}
                        className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                      >
                        <div className={`h-1 w-full ${accentStrip}`} />
                        <div className="p-3.5 sm:p-4 space-y-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${iconBg}`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                              {title}
                            </h4>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label
                                htmlFor={`kontak-${key}-label`}
                                className="block text-[11px] font-semibold text-slate-700"
                              >
                                Nama / Label Tampil <span className="text-rose-600">*</span>
                              </label>
                              <input
                                id={`kontak-${key}-label`}
                                type="text"
                                maxLength={80}
                                value={item.label}
                                onChange={(e) =>
                                  updateField(key, 'label', e.target.value)
                                }
                                placeholder={labelPlaceholder}
                                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                              />
                            </div>

                            <div className="space-y-1">
                              <label
                                htmlFor={`kontak-${key}-wa`}
                                className="block text-[11px] font-semibold text-slate-700"
                              >
                                Nomor WhatsApp <span className="text-rose-600">*</span>
                              </label>
                              <input
                                id={`kontak-${key}-wa`}
                                type="text"
                                inputMode="tel"
                                maxLength={30}
                                value={item.nomorWa}
                                onChange={(e) =>
                                  updateField(key, 'nomorWa', e.target.value)
                                }
                                placeholder="Contoh: 0812-6647-5020 atau 62812..."
                                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20 tabular-nums"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                            <div className="space-y-1">
                              <label
                                htmlFor={`kontak-${key}-subjudul`}
                                className="block text-[11px] font-semibold text-slate-700"
                              >
                                Subjudul Peran
                              </label>
                              <input
                                id={`kontak-${key}-subjudul`}
                                type="text"
                                maxLength={60}
                                value={item.subjudul}
                                onChange={(e) =>
                                  updateField(key, 'subjudul', e.target.value)
                                }
                                placeholder={subjudulPlaceholder}
                                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
                              />
                            </div>

                            <div className="text-[11px] text-slate-500 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                              Tampil: <span className="font-semibold text-slate-800 tabular-nums">{readablePreview}</span>
                              {normalizedPreview && (
                                <span className="text-slate-400"> · wa.me/{normalizedPreview}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </>
          )}

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={isSaving || isLoading}
              className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Isi Default</span>
            </button>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || isLoading}
                className="h-9 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Kontak'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
