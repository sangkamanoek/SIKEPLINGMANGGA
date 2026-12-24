/**
 * MasterPersyaratanModal.tsx
 * Modal untuk menambah atau mengubah Jenis & Persyaratan Surat Keterangan Lainnya
 * pada Layanan Administrasi Kelurahan Mangga (tersimpan di Firestore & Cache Lokal).
 */

import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, CheckCircle2, FilePlus2, Sparkles } from 'lucide-react';
import { MasterJenisSurat } from '../types';
import { saveMasterJenisSurat } from '../lib/layananWargaService';

interface MasterPersyaratanModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: MasterJenisSurat | null;
  onSaved?: (saved: MasterJenisSurat) => void;
}

const DEFAULT_SYARAT_WAJIB = [
  'Foto Kartu Keluarga (KK)',
  'Foto KTP Pemohon',
  'Foto Surat Pengantar Kepala Lingkungan',
  'Foto Bukti Lunas PBB tahun berjalan',
];

const QUICK_TEMPLATES: Array<{
  nama: string;
  prefixNomor: string;
  deskripsi: string;
  extraSyarat?: string;
  ketentuan: string;
}> = [
  {
    nama: 'Surat Keterangan Tidak Mampu (SKTM)',
    prefixNomor: '400.9.11.3/',
    deskripsi: 'Surat keterangan kondisi ekonomi kurang mampu untuk pengajuan keringanan biaya pendidikan, kesehatan, atau bantuan sosial.',
    extraSyarat: 'Foto Surat Pernyataan Tidak Mampu bermaterai (jika ada)',
    ketentuan: 'Cantumkan keperluan pengajuan SKTM (misal: Beasiswa Sekolah/Kuliah atau Keringanan Biaya Rumah Sakit).',
  },
  {
    nama: 'Surat Keterangan Belum Menikah',
    prefixNomor: '400.12.2.1/',
    deskripsi: 'Surat keterangan status belum pernah menikah untuk keperluan melamar pekerjaan, beasiswa, atau administrasi KUA/Catatan Sipil.',
    extraSyarat: 'Foto Surat Pernyataan Belum Menikah bermaterai diketahui Kepling',
    ketentuan: 'Pastikan status perkawinan pada KTP dan KK sesuai, lalu cantumkan tujuan penggunaan surat.',
  },
  {
    nama: 'Surat Keterangan Kematian',
    prefixNomor: '474.3/',
    deskripsi: 'Surat keterangan kematian warga untuk pengurusan akta kematian di Disdukcapil, ahli waris, atau klaim BPJS/asuransi.',
    extraSyarat: 'Foto Surat Keterangan Kematian dari RS / Dokter atau Kepling',
    ketentuan: 'Cantumkan nama almarhum/almarhumah, tanggal, waktu, tempat wafat, serta hubungan pelapor pada kolom Keterangan Tambahan.',
  },
  {
    nama: 'Surat Keterangan Ahli Waris',
    prefixNomor: '400.12.2.1/',
    deskripsi: 'Surat keterangan pendukung pengurusan hak waris, pencairan dana bank, atau balik nama aset keluarga.',
    extraSyarat: 'Foto Surat Keterangan Kematian & KTP seluruh Ahli Waris',
    ketentuan: 'Tuliskan daftar nama ahli waris beserta hubungan keluarga pada kolom Keterangan Tambahan.',
  },
];

export const MasterPersyaratanModal: React.FC<MasterPersyaratanModalProps> = ({
  isOpen,
  onClose,
  editingItem,
  onSaved,
}) => {
  const [nama, setNama] = useState('');
  const [prefixNomor, setPrefixNomor] = useState('400.12.2.1/');
  const [deskripsi, setDeskripsi] = useState('');
  const [syaratBerkas, setSyaratBerkas] = useState<string[]>(DEFAULT_SYARAT_WAJIB);
  const [newSyaratInput, setNewSyaratInput] = useState('');
  const [ketentuanPengisian, setKetentuanPengisian] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setNama(editingItem.nama || '');
      setPrefixNomor(editingItem.prefixNomor || '400.12.2.1/');
      setDeskripsi(editingItem.deskripsi || '');
      setSyaratBerkas(
        editingItem.syaratBerkas && editingItem.syaratBerkas.length > 0
          ? [...editingItem.syaratBerkas]
          : [...DEFAULT_SYARAT_WAJIB]
      );
      setKetentuanPengisian(editingItem.ketentuanPengisian || '');
    } else {
      setNama('');
      setPrefixNomor('400.12.2.1/');
      setDeskripsi('');
      setSyaratBerkas([...DEFAULT_SYARAT_WAJIB]);
      setKetentuanPengisian('');
    }
    setNewSyaratInput('');
  }, [isOpen, editingItem]);

  if (!isOpen) return null;

  const handleAddSyarat = () => {
    const clean = newSyaratInput.trim();
    if (!clean) return;
    setSyaratBerkas((prev) => [...prev, clean]);
    setNewSyaratInput('');
  };

  const handleRemoveSyarat = (idx: number) => {
    setSyaratBerkas((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateSyarat = (idx: number, val: string) => {
    setSyaratBerkas((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleApplyTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    setNama(tpl.nama);
    setPrefixNomor(tpl.prefixNomor);
    setDeskripsi(tpl.deskripsi);
    const nextSyarat = [...DEFAULT_SYARAT_WAJIB];
    if (tpl.extraSyarat) nextSyarat.push(tpl.extraSyarat);
    setSyaratBerkas(nextSyarat);
    setKetentuanPengisian(tpl.ketentuan);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNama = nama.trim();
    const cleanSyarat = syaratBerkas.map((s) => s.trim()).filter(Boolean);

    if (!cleanNama) {
      alert('Harap isi Nama Jenis Surat Keterangan.');
      return;
    }
    if (cleanSyarat.length === 0) {
      alert('Tambahkan minimal 1 item persyaratan berkas.');
      return;
    }

    setIsSaving(true);
    try {
      const saved = await saveMasterJenisSurat({
        id: editingItem?.id,
        createdAt: editingItem?.createdAt,
        nama: cleanNama,
        prefixNomor: prefixNomor.trim() || '400.12.2.1/',
        deskripsi:
          deskripsi.trim() ||
          `Layanan pengajuan ${cleanNama} Kelurahan Mangga Kecamatan Medan Tuntungan.`,
        syaratBerkas: cleanSyarat,
        ketentuanPengisian: ketentuanPengisian.trim() || undefined,
        isActive: editingItem?.isActive ?? true,
      });
      onSaved?.(saved);
      onClose();
    } catch (err: any) {
      alert(`Gagal menyimpan persyaratan surat: ${err?.message || 'Coba lagi'}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl my-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <FilePlus2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-base sm:text-lg text-slate-900 leading-snug">
                {editingItem ? 'Edit Persyaratan Surat' : 'Tambah Persyaratan Surat Lainnya'}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500">
                Tambahkan jenis surat keterangan baru beserta daftar berkas persyaratannya.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!editingItem && (
          <div className="mb-4 p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-600 mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Contoh Cepat (Opsional — klik untuk mengisi otomatis):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.nama}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-300 hover:border-emerald-300 transition-colors cursor-pointer"
                >
                  + {tpl.nama}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nama Jenis Surat Keterangan <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Surat Keterangan Belum Menikah"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Deskripsi Singkat Layanan
            </label>
            <textarea
              rows={2}
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              placeholder="Jelaskan kegunaan surat keterangan ini untuk warga..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Daftar Persyaratan Berkas */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Daftar Berkas Persyaratan ({syaratBerkas.length} item)</span>
            </label>

            <div className="space-y-2 mb-2.5">
              {syaratBerkas.map((syarat, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-slate-400 w-5 text-right shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={syarat}
                    onChange={(e) => handleUpdateSyarat(idx, e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveSyarat(idx)}
                    className="min-w-[36px] min-h-[36px] rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0 cursor-pointer"
                    title="Hapus syarat ini"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newSyaratInput}
                onChange={(e) => setNewSyaratInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSyarat();
                  }
                }}
                placeholder="Tambah berkas persyaratan lain (misal: Foto Akta Lahir)..."
                className="flex-1 px-3.5 py-2 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/40 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={handleAddSyarat}
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ketentuan Pengisian Data (Opsional)
            </label>
            <textarea
              rows={2}
              value={ketentuanPengisian}
              onChange={(e) => setKetentuanPengisian(e.target.value)}
              placeholder="Contoh: Warga wajib mengisi data tujuan surat dan keterangan pendukung dengan lengkap."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer"
            >
              {isSaving
                ? 'Menyimpan...'
                : editingItem
                ? 'Simpan Perubahan'
                : 'Simpan Persyaratan Surat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
