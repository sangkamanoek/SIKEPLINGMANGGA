/**
 * PublicDaftarUmkmPage.tsx
 * Halaman pendaftaran publik UMKM Kelurahan Mangga Tahun 2027 (`/daftar-umkm`).
 * Desain editorial modern berlatar krem lembut (#FAF8F5), banner diagonal penuh,
 * formulir 2 blok (Profil Usaha + Multi-Produk hingga 5 produk),
 * kompresi foto otomatis 500px / JPEG 0.6, tersimpan langsung ke Firestore `umkm_mangga`
 * dengan status `pending` menunggu verifikasi Lurah.
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  LayoutDashboard,
  Trash2,
  Upload,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Store,
  Image as ImageIcon,
  ExternalLink,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import bannerImg from '../assets/images/umkm_mangga_banner_1798112538230.jpg';
import { BrandLogo } from './BrandLogo';
import { StoreLinkIcon } from './StoreLinkIcon';
import { UmkmTransactionWarning } from './UmkmTransactionWarning';
import { JenisProdukUmkm, UmkmItem } from '../types';
import {
  JENIS_PRODUK_OPTIONS,
  MAX_UMKM_PRODUCTS,
  compressUmkmPhotoFile,
  getProductDetailFieldMeta,
  getSatuanHargaSuggestions,
  isKulinerCategory,
  normalizeJenisProdukLabel,
  normalizeWaNumber,
  parseStoreLink,
  processUmkmNibFile,
  saveUmkmItemServer,
  saveUmkmKtpPrivat,
  toSlug,
} from '../lib/umkmService';
import { LINGKUNGAN_ROMAWI_LIST } from '../lib/musrenbangService';
import { toProperCase, toUpperClean } from '../utils/textFormat';
import { kirimNotifTelegram } from '../utils/notifTelegram';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'sikepling_active_account_id';

interface PublicDaftarUmkmPageProps {
  onBackToUmkm: () => void;
  onBackToHome?: () => void;
}

interface ProductDraft {
  key: string;
  nama: string;
  harga: string;
  satuanHarga: string;
  bahanBaku: string;
  deskripsiProduk: string;
  fotoUrl: string;
  fotoSizeKb: number;
  isCompressing: boolean;
}

function createEmptyProduct(): ProductDraft {
  return {
    key: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    nama: '',
    harga: '',
    satuanHarga: '',
    bahanBaku: '',
    deskripsiProduk: '',
    fotoUrl: '',
    fotoSizeKb: 0,
    isCompressing: false,
  };
}

export const PublicDaftarUmkmPage: React.FC<PublicDaftarUmkmPageProps> = ({
  onBackToUmkm,
  onBackToHome,
}) => {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncLoginStatus = () => {
      try {
        setIsLoggedIn(localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY) !== null);
      } catch {
        setIsLoggedIn(false);
      }
    };
    window.addEventListener('storage', syncLoginStatus);
    return () => window.removeEventListener('storage', syncLoginStatus);
  }, []);

  const handleReturnToDashboard = () => {
    try {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      window.location.href = '/';
    }
    window.scrollTo(0, 0);
  };

  // Blok 1 — Profil Usaha
  const [namaUmkm, setNamaUmkm] = useState('');
  const [namaPemilik, setNamaPemilik] = useState('');
  const [jenisProduk, setJenisProduk] = useState<JenisProdukUmkm | ''>('');
  const [halalChoice, setHalalChoice] = useState<'halal' | 'non_halal' | 'tanpa_label' | ''>('');
  const [noSertifikatHalal, setNoSertifikatHalal] = useState('');
  const [fotoSertifikatHalal, setFotoSertifikatHalal] = useState('');
  const [fotoSertifikatSizeKb, setFotoSertifikatSizeKb] = useState(0);
  const [isCompressingSertifikat, setIsCompressingSertifikat] = useState(false);
  const [lingkungan, setLingkungan] = useState<string>('');
  const [alamatLengkap, setAlamatLengkap] = useState('');
  const [nomorWhatsApp, setNomorWhatsApp] = useState('');
  const [tautanTokoOnline, setTautanTokoOnline] = useState('');
  const [fotoToko, setFotoToko] = useState('');
  const [fotoTokoSizeKb, setFotoTokoSizeKb] = useState(0);
  const [isCompressingToko, setIsCompressingToko] = useState(false);
  const [fotoKtp, setFotoKtp] = useState('');
  const [fotoKtpSizeKb, setFotoKtpSizeKb] = useState(0);
  const [isCompressingKtp, setIsCompressingKtp] = useState(false);
  const [statusNib, setStatusNib] = useState<'sudah' | 'belum' | ''>('');
  const [setujuSyaratNib, setSetujuSyaratNib] = useState(false);
  const [nomorNib, setNomorNib] = useState('');
  const [dokumenNib, setDokumenNib] = useState('');
  const [dokumenNibTipe, setDokumenNibTipe] = useState<'image' | 'pdf' | ''>('');
  const [dokumenNibNama, setDokumenNibNama] = useState('');
  const [dokumenNibSizeKb, setDokumenNibSizeKb] = useState(0);
  const [isCompressingNib, setIsCompressingNib] = useState(false);

  // Blok 2 — Multi-Produk (1..5)
  const [produkDrafts, setProdukDrafts] = useState<ProductDraft[]>([createEmptyProduct()]);

  // Persetujuan & status submit
  const [isConsentChecked, setIsConsentChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedInfo, setSubmittedInfo] = useState<{
    namaUmkm: string;
    jumlahProduk: number;
    docId: string;
  } | null>(null);
  const [bannerLoadError, setBannerLoadError] = useState(false);

  const parsedStore = tautanTokoOnline.trim() ? parseStoreLink(tautanTokoOnline) : null;
  const formattedWaPreview = nomorWhatsApp.trim() ? normalizeWaNumber(nomorWhatsApp) : '';
  const isKuliner = jenisProduk ? isKulinerCategory(jenisProduk) : false;

  const handleJenisProdukChange = (nextJenis: JenisProdukUmkm | '') => {
    setJenisProduk(nextJenis);
    if (nextJenis && isKulinerCategory(nextJenis)) {
      setHalalChoice((prev) =>
        prev === 'halal' || prev === 'non_halal' || prev === 'tanpa_label'
          ? prev
          : 'tanpa_label'
      );
    } else {
      setHalalChoice('');
      setNoSertifikatHalal('');
      setFotoSertifikatHalal('');
      setFotoSertifikatSizeKb(0);
    }
  };

  const handleUploadFotoToko = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsCompressingToko(true);
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 900,
        quality: 0.75,
        targetMaxKb: 75,
      });
      setFotoToko(dataUrl);
      setFotoTokoSizeKb(sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto toko.');
    } finally {
      setIsCompressingToko(false);
      e.target.value = '';
    }
  };

  const handleUploadFotoSertifikat = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsCompressingSertifikat(true);
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 900,
        quality: 0.75,
        targetMaxKb: 75,
      });
      setFotoSertifikatHalal(dataUrl);
      setFotoSertifikatSizeKb(sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto sertifikat halal.');
    } finally {
      setIsCompressingSertifikat(false);
      e.target.value = '';
    }
  };

  const handleUploadFotoKtp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsCompressingKtp(true);
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 900,
        quality: 0.75,
        targetMaxKb: 75,
      });
      setFotoKtp(dataUrl);
      setFotoKtpSizeKb(sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto KTP pemilik.');
    } finally {
      setIsCompressingKtp(false);
      e.target.value = '';
    }
  };

  const handleUploadDokumenNib = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsCompressingNib(true);
    try {
      const processed = await processUmkmNibFile(file);
      setDokumenNib(processed.dataUrl);
      setDokumenNibTipe(processed.tipe);
      setDokumenNibNama(processed.fileName);
      setDokumenNibSizeKb(processed.sizeKb);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses file dokumen NIB.');
    } finally {
      setIsCompressingNib(false);
      e.target.value = '';
    }
  };

  const handleProductFieldChange = (
    key: string,
    field: 'nama' | 'harga' | 'satuanHarga' | 'bahanBaku' | 'deskripsiProduk',
    value: string
  ) => {
    setProdukDrafts((prev) =>
      prev.map((p) => (p.key === key ? { ...p, [field]: value } : p))
    );
  };

  const handleUploadProductPhoto = async (
    key: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setProdukDrafts((prev) =>
      prev.map((p) => (p.key === key ? { ...p, isCompressing: true } : p))
    );
    try {
      const { dataUrl, sizeKb } = await compressUmkmPhotoFile(file, {
        maxWidth: 900,
        quality: 0.75,
        targetMaxKb: 75,
      });
      setProdukDrafts((prev) =>
        prev.map((p) =>
          p.key === key
            ? { ...p, fotoUrl: dataUrl, fotoSizeKb: sizeKb, isCompressing: false }
            : p
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses foto produk.');
      setProdukDrafts((prev) =>
        prev.map((p) => (p.key === key ? { ...p, isCompressing: false } : p))
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleAddProduct = () => {
    if (produkDrafts.length >= MAX_UMKM_PRODUCTS) return;
    setProdukDrafts((prev) => [...prev, createEmptyProduct()]);
  };

  const handleRemoveProduct = (key: string) => {
    if (produkDrafts.length <= 1) return;
    setProdukDrafts((prev) => prev.filter((p) => p.key !== key));
  };

  const handleResetForm = () => {
    setNamaUmkm('');
    setNamaPemilik('');
    setJenisProduk('');
    setHalalChoice('');
    setNoSertifikatHalal('');
    setFotoSertifikatHalal('');
    setFotoSertifikatSizeKb(0);
    setLingkungan('');
    setAlamatLengkap('');
    setNomorWhatsApp('');
    setTautanTokoOnline('');
    setFotoToko('');
    setFotoTokoSizeKb(0);
    setFotoKtp('');
    setFotoKtpSizeKb(0);
    setStatusNib('');
    setSetujuSyaratNib(false);
    setNomorNib('');
    setDokumenNib('');
    setDokumenNibTipe('');
    setDokumenNibNama('');
    setDokumenNibSizeKb(0);
    setProdukDrafts([createEmptyProduct()]);
    setIsConsentChecked(false);
    setErrorMsg('');
    setSubmittedInfo(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!namaUmkm.trim()) {
      setErrorMsg('Nama Usaha / UMKM wajib diisi.');
      return;
    }
    if (!namaPemilik.trim()) {
      setErrorMsg('Nama Pemilik wajib diisi.');
      return;
    }
    if (!fotoKtp) {
      setErrorMsg('Foto KTP Pemilik wajib diunggah untuk verifikasi domisili Kelurahan Mangga.');
      return;
    }
    if (!statusNib) {
      setErrorMsg('Mohon pilih status kepemilikan Nomor Induk Berusaha (NIB) terlebih dahulu.');
      return;
    }
    const cleanNib = statusNib === 'sudah' ? nomorNib.replace(/\D/g, '') : '';
    if (statusNib === 'sudah') {
      if (!cleanNib) {
        setErrorMsg('Nomor Induk Berusaha (NIB) wajib diisi.');
        return;
      }
      if (!/^\d{13}$/.test(cleanNib)) {
        setErrorMsg('Nomor Induk Berusaha (NIB) harus terdiri dari tepat 13 digit angka.');
        return;
      }
      if (!dokumenNib) {
        setErrorMsg('Foto atau PDF sertifikat NIB wajib diunggah untuk verifikasi legalitas usaha.');
        return;
      }
    } else if (!setujuSyaratNib) {
      setErrorMsg(
        'Anda wajib mencentang persetujuan untuk mengurus NIB maksimal dalam waktu 3 bulan sejak toko ditayangkan.'
      );
      return;
    }
    if (!jenisProduk) {
      setErrorMsg('Jenis Produk wajib dipilih.');
      return;
    }
    if (
      isKuliner &&
      halalChoice === 'halal' &&
      (!noSertifikatHalal.trim() || !fotoSertifikatHalal)
    ) {
      setErrorMsg(
        "Untuk mencantumkan label Halal, wajib mengisi Nomor dan mengunggah Foto Sertifikat Halal resmi. Jika belum bersertifikat, pilih 'Tanpa Label'."
      );
      return;
    }
    if (!lingkungan) {
      setErrorMsg('Lingkungan wajib dipilih.');
      return;
    }
    if (!alamatLengkap.trim()) {
      setErrorMsg('Alamat Lengkap wajib diisi.');
      return;
    }
    const normalizedWa = normalizeWaNumber(nomorWhatsApp);
    if (!normalizedWa || normalizedWa.length < 10) {
      setErrorMsg('Mohon masukkan Nomor WhatsApp aktif yang valid.');
      return;
    }

    for (let i = 0; i < produkDrafts.length; i++) {
      const prod = produkDrafts[i];
      if (!prod.nama.trim()) {
        setErrorMsg(`Nama Produk #${i + 1} wajib diisi.`);
        return;
      }
      if (!prod.fotoUrl) {
        setErrorMsg(`Foto Produk #${i + 1} wajib diunggah.`);
        return;
      }
    }

    if (!isConsentChecked) {
      setErrorMsg('Anda wajib menyetujui publikasi data usaha di Portal UMKM SI-MANGGA.');
      return;
    }

    const produkList = produkDrafts.map((p) => ({
      nama: toProperCase(p.nama),
      harga: p.harga.trim(),
      satuanHarga: p.satuanHarga.trim(),
      bahanBaku: p.bahanBaku.trim(),
      deskripsiProduk: p.deskripsiProduk.trim(),
      fotoUrl: p.fotoUrl,
    }));

    const firstProd = produkList[0];
    const nowIso = new Date().toISOString();
    const generatedId = `umkm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const payload: UmkmItem = {
      id: generatedId,
      slug: toSlug(namaUmkm),
      namaUmkm: toUpperClean(namaUmkm),
      namaPemilik: toProperCase(namaPemilik),
      jenisProduk,
      statusHalal:
        isKuliner && halalChoice === 'halal'
          ? 'halal'
          : isKuliner && halalChoice === 'non_halal'
          ? 'non_halal'
          : '',
      noSertifikatHalal:
        isKuliner && halalChoice === 'halal' ? noSertifikatHalal.trim() : '',
      fotoSertifikatHalal:
        isKuliner && halalChoice === 'halal' ? fotoSertifikatHalal : '',
      namaProduk: firstProd.nama,
      harga: firstProd.harga || '',
      satuanHarga: firstProd.satuanHarga || '',
      lingkungan,
      alamatLengkap: toProperCase(alamatLengkap),
      nomorWhatsApp: normalizedWa,
      tautanTokoOnline: tautanTokoOnline.trim() || '',
      fotoToko: fotoToko || '',
      fotoUrl: firstProd.fotoUrl || '',
      fotoFlyerUrl: fotoToko || firstProd.fotoUrl || '',
      produkList,
      status: 'pending',
      sumber: 'pendaftaran_warga',
      persetujuanPublikasi: true,
      isVisible: false,
      hasKtp: true,
      statusNib,
      setujuSyaratNib: statusNib === 'belum' ? true : false,
      nomorNib: statusNib === 'sudah' ? cleanNib : '',
      hasDokumenNib: statusNib === 'sudah' ? true : false,
      tayangAt: '',
      batasWaktuNib: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setIsSubmitting(true);
    const res = await saveUmkmItemServer(payload, true);

    if (res.success) {
      const createdTokoId = res.id || generatedId;
      const ktpRes = await saveUmkmKtpPrivat(
        statusNib === 'sudah'
          ? {
              tokoId: createdTokoId,
              namaToko: payload.namaUmkm,
              namaPemilik: payload.namaPemilik,
              fotoKtp,
              dokumenNib,
              dokumenNibTipe: dokumenNibTipe || 'image',
              dokumenNibNama,
            }
          : {
              tokoId: createdTokoId,
              namaToko: payload.namaUmkm,
              namaPemilik: payload.namaPemilik,
              fotoKtp,
            }
      );
      setIsSubmitting(false);

      if (!ktpRes.success) {
        const kCode = ktpRes.error?.code || 'firestore-error';
        const kMsg = ktpRes.error?.message || 'Gagal menyimpan dokumen verifikasi.';
        setErrorMsg(
          `Data usaha tersimpan, namun dokumen verifikasi gagal disimpan [${kCode}]: ${kMsg}`
        );
        return;
      }

      kirimNotifTelegram({
        judul: '🏪 Pendaftar UMKM Baru',
        pengirim: `${payload.namaUmkm} (${payload.namaPemilik})`,
        lingkungan: payload.lingkungan || '',
        kategori: normalizeJenisProdukLabel(payload.jenisProduk),
        ringkasan: `${produkList.length} produk terdaftar (${firstProd.nama || payload.namaUmkm})`,
      });

      setSubmittedInfo({
        namaUmkm: payload.namaUmkm,
        jumlahProduk: produkList.length,
        docId: createdTokoId,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setIsSubmitting(false);
      const code = res.error?.code || 'firestore-error';
      const msg = res.error?.message || 'Gagal mengirim pendaftaran ke Firestore.';
      setErrorMsg(`Gagal menyimpan pendaftaran [${code}]: ${msg}`);
    }
  };

  const anyCompressing =
    isCompressingToko ||
    isCompressingSertifikat ||
    isCompressingKtp ||
    isCompressingNib ||
    produkDrafts.some((p) => p.isCompressing);

  return (
    <div className="pb-12">
      {/* Header Aksi Atas Halaman Pendaftaran UMKM */}
      <div className="bg-white/95 border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onBackToUmkm();
              window.scrollTo(0, 0);
            }}
            className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:text-[#0F766E] font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>
              <span className={isLoggedIn ? 'hidden sm:inline' : ''}>Kembali ke </span>
              Portal UMKM
            </span>
          </button>

          {isLoggedIn && (
            <button
              type="button"
              onClick={handleReturnToDashboard}
              className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white font-semibold text-xs sm:text-sm shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Kembali ke Dashboard</span>
            </button>
          )}
        </div>
      </div>

      {/* Banner Foto Full-Width dengan Potongan Diagonal */}
      <div className="relative w-full h-[200px] md:h-[260px] bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-900 overflow-hidden">
        {!bannerLoadError ? (
          <img
            src={bannerImg}
            alt="Suasana UMKM dan pasar tradisional Kelurahan Mangga"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setBannerLoadError(true)}
            className="w-full h-full object-cover object-center"
            style={{
              clipPath: 'polygon(0 0, 100% 0, 100% 84%, 0 100%)',
            }}
          />
        ) : (
          <div
            className="w-full h-full bg-gradient-to-br from-[#0F766E] via-teal-800 to-slate-900"
            style={{
              clipPath: 'polygon(0 0, 100% 0, 100% 84%, 0 100%)',
            }}
          />
        )}
        {/* Scrim lembut + penutup diagonal cream agar tepi bawah menyatu mulus */}
        <div
          className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/20 pointer-events-none"
          style={{
            clipPath: 'polygon(0 0, 100% 0, 100% 84%, 0 100%)',
          }}
        />
        <div
          className="absolute inset-x-0 bottom-0 h-14 md:h-20 bg-[#FAF8F5] pointer-events-none"
          style={{
            clipPath: 'polygon(0 100%, 100% 0, 100% 100%)',
          }}
        />
      </div>

      {/* Konten Utama Terpusat */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 -mt-2 relative z-10">
        {/* Identitas Resmi & Judul Editorial */}
        <header className="mb-8 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 p-1 flex items-center justify-center shrink-0 shadow-xs">
              <BrandLogo size="sm" />
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-600 leading-snug">
              Pemerintah Kota Medan — Kecamatan Medan Tuntungan — Kelurahan Mangga
            </p>
          </div>

          <h1
            className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-[1.15]"
            style={{ textWrap: 'balance' }}
          >
            Pendataan UMKM Kelurahan Mangga Tahun 2027
          </h1>

          <p className="text-xs sm:text-sm text-slate-500">
            Jl. Tembakau Raya No. 35A, Perumnas Simalingkar, Medan 20141
          </p>
        </header>

        {/* Layar Konfirmasi Sukses */}
        {submittedInfo ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-10 text-center space-y-5 shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-teal-50 text-[#0F766E] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                Terima Kasih, Pendaftaran Diterima
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Usaha <strong className="text-slate-900">{submittedInfo.namaUmkm}</strong> dengan{' '}
                <span className="tabular-nums font-semibold">{submittedInfo.jumlahProduk}</span>{' '}
                produk telah berhasil tersimpan ke sistem dan sedang menunggu verifikasi Lurah
                Kelurahan Mangga sebelum ditayangkan di Portal UMKM.
              </p>
              <p className="text-xs text-slate-500 pt-1">
                Kode Referensi: <span className="font-mono text-slate-700">{submittedInfo.docId}</span>
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={onBackToUmkm}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Lihat Portal UMKM
              </button>
              <button
                type="button"
                onClick={handleResetForm}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Daftar UMKM Lain
              </button>
            </div>
          </div>
        ) : (
          /* Kartu Formulir Putih Bersih */
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-8 shadow-xs space-y-8"
          >
            {/* BLOK 1 — PROFIL USAHA */}
            <section className="space-y-5">
              <div className="pb-3 border-b border-slate-200/80">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  01. Profil Usaha
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Lengkapi identitas usaha dan kontak aktif agar warga mudah menemukan toko Anda.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-slate-800">
                    Nama Usaha / UMKM <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={namaUmkm}
                    onChange={(e) => setNamaUmkm(e.target.value)}
                    onBlur={() => setNamaUmkm((prev) => toUpperClean(prev))}
                    placeholder="Contoh: Dapur Kue Mak Itam"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 placeholder:normal-case uppercase focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-slate-800">
                    Nama Pemilik <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={namaPemilik}
                    onChange={(e) => setNamaPemilik(e.target.value)}
                    onBlur={() => setNamaPemilik((prev) => toProperCase(prev))}
                    placeholder="Contoh: Ibu Siti Aminah"
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 placeholder:normal-case capitalize focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                  />
                </div>
              </div>

              {/* Upload Foto KTP Pemilik (Privat untuk Verifikasi Domisili Lurah) */}
              <div className="rounded-xl border border-teal-200/90 bg-teal-50/40 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <label className="block text-sm font-semibold text-slate-800">
                    Foto KTP Pemilik <span className="text-rose-600">*</span>
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Privat · Khusus Verifikasi Lurah</span>
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Foto KTP bersifat rahasia, hanya untuk verifikasi Lurah bahwa pemilik berdomisili di Kelurahan Mangga, dan TIDAK akan pernah ditampilkan ke publik.
                </p>

                {fotoKtp ? (
                  <div className="rounded-xl border border-teal-200 bg-white p-3 space-y-2.5">
                    <div className="w-full h-48 rounded-lg bg-slate-100 flex items-center justify-center overflow-hidden">
                      <img
                        src={fotoKtp}
                        alt="Pratinjau Foto KTP Pemilik"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#0F766E] font-medium">
                        Foto KTP siap dikirim{fotoKtpSizeKb > 0 ? ` (${fotoKtpSizeKb} KB)` : ''}
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Ganti Foto</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleUploadFotoKtp}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setFotoKtp('');
                            setFotoKtpSizeKb(0);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-teal-300 bg-white hover:bg-teal-50/40 px-4 py-5 cursor-pointer transition-colors">
                    {isCompressingKtp ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
                        <span className="text-xs font-medium text-[#0F766E]">
                          Mengompres foto KTP...
                        </span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-5 h-5 text-[#0F766E]" />
                        <span className="text-xs font-semibold text-slate-800">
                          Unggah Foto KTP Pemilik Usaha
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Format gambar, otomatis dikompres (&lt; 75 KB)
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadFotoKtp}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>

              {/* Legalitas Usaha — Status Kepemilikan Nomor Induk Berusaha (NIB) */}
              <div className="rounded-xl border border-amber-200/90 bg-amber-50/40 p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="block text-sm font-semibold text-slate-800">
                      Status Kepemilikan Nomor Induk Berusaha (NIB){' '}
                      <span className="text-rose-600">*</span>
                    </span>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Pilih apakah usaha Anda sudah memiliki NIB resmi dari OSS atau belum memilikinya.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Legalitas OSS</span>
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Status Kepemilikan NIB"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={statusNib === 'sudah'}
                    onClick={() => {
                      setStatusNib('sudah');
                      setSetujuSyaratNib(false);
                      setErrorMsg('');
                    }}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                      statusNib === 'sudah'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-white text-slate-800 border-slate-300 hover:border-emerald-500'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
                        statusNib === 'sudah' ? 'text-white' : 'text-emerald-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <span className="block text-xs sm:text-sm font-bold leading-tight">
                        Sudah Punya NIB
                      </span>
                      <span
                        className={`block text-[11px] leading-snug ${
                          statusNib === 'sudah' ? 'text-emerald-50' : 'text-slate-500'
                        }`}
                      >
                        Lampirkan nomor &amp; foto/PDF NIB
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={statusNib === 'belum'}
                    onClick={() => {
                      setStatusNib('belum');
                      setErrorMsg('');
                    }}
                    className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                      statusNib === 'belum'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-white text-slate-800 border-slate-300 hover:border-amber-500'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        statusNib === 'belum' ? 'text-white' : 'text-amber-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <span className="block text-xs sm:text-sm font-bold leading-tight">
                        Belum Punya NIB
                      </span>
                      <span
                        className={`block text-[11px] leading-snug ${
                          statusNib === 'belum' ? 'text-amber-50' : 'text-slate-500'
                        }`}
                      >
                        Masa tenggang pengurusan 3 bulan
                      </span>
                    </div>
                  </button>
                </div>

                {/* Opsi 1: Sudah Punya NIB */}
                {statusNib === 'sudah' && (
                  <div className="space-y-3 pt-1">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      File sertifikat NIB disimpan terpisah di koleksi privat khusus verifikasi Lurah dan tidak ditampilkan ke publik.
                    </p>

                    <div className="space-y-1.5">
                      <label className="block text-sm font-semibold text-slate-800">
                        Nomor Induk Berusaha (NIB) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={13}
                        value={nomorNib}
                        onChange={(e) =>
                          setNomorNib(e.target.value.replace(/\D/g, '').slice(0, 13))
                        }
                        placeholder="Contoh: 1234567890123"
                        required
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-amber-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 font-mono tracking-wider tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                      />
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Masukkan 13 digit angka NIB dari OSS (
                        <span
                          className={
                            nomorNib.length === 13
                              ? 'font-semibold text-emerald-700'
                              : 'font-semibold text-slate-700'
                          }
                        >
                          {nomorNib.length}/13 digit
                        </span>
                        ).
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-sm font-semibold text-slate-800">
                        Unggah Foto / PDF NIB <span className="text-rose-600">*</span>
                      </label>

                      {dokumenNib ? (
                        <div className="rounded-xl border border-amber-200 bg-white p-3 space-y-2.5">
                          {dokumenNibTipe === 'pdf' ? (
                            <div className="flex items-center gap-3 rounded-lg bg-amber-50/70 border border-amber-200/80 p-3">
                              <div className="w-11 h-11 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                                <FileText className="w-6 h-6" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                  {dokumenNibNama || 'Dokumen-NIB.pdf'}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  Dokumen PDF siap dikirim
                                  {dokumenNibSizeKb > 0 ? ` · ${dokumenNibSizeKb} KB` : ''}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className="w-full h-48 rounded-lg bg-slate-100 flex items-center justify-center overflow-hidden">
                              <img
                                src={dokumenNib}
                                alt="Pratinjau Sertifikat NIB"
                                decoding="async"
                                className="w-full h-full object-contain"
                              />
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-[#0F766E] font-medium">
                              {dokumenNibTipe === 'pdf' ? 'PDF NIB' : 'Foto NIB'} siap dikirim
                              {dokumenNibSizeKb > 0 ? ` (${dokumenNibSizeKb} KB)` : ''}
                            </span>
                            <div className="flex items-center gap-2">
                              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                <span>Ganti File</span>
                                <input
                                  type="file"
                                  accept="image/*,application/pdf,.pdf"
                                  onChange={handleUploadDokumenNib}
                                  className="sr-only"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setDokumenNib('');
                                  setDokumenNibTipe('');
                                  setDokumenNibNama('');
                                  setDokumenNibSizeKb(0);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-amber-300 bg-white hover:bg-amber-50/40 px-4 py-5 cursor-pointer transition-colors">
                          {isCompressingNib ? (
                            <>
                              <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
                              <span className="text-xs font-medium text-[#0F766E]">
                                Memproses dokumen NIB...
                              </span>
                            </>
                          ) : (
                            <>
                              <Upload className="w-5 h-5 text-amber-700" />
                              <span className="text-xs font-semibold text-slate-800">
                                Pilih Foto / Screenshot atau PDF Sertifikat NIB
                              </span>
                              <span className="text-[11px] text-slate-500 text-center">
                                Foto dikompres otomatis (&lt; 150 KB, teks &amp; QR tetap tajam) · PDF maks. 450 KB
                              </span>
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/*,application/pdf,.pdf"
                            onChange={handleUploadDokumenNib}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {/* Opsi 2: Belum Punya NIB (Peringatan Masa Tenggang 3 Bulan / 90 Hari) */}
                {statusNib === 'belum' && (
                  <div className="rounded-xl border border-amber-300 bg-amber-100/75 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                      <p className="text-xs sm:text-sm text-amber-950 leading-relaxed font-medium">
                        Perhatian: Pelaku usaha wajib segera mengurus Nomor Induk Berusaha (NIB)
                        gratis melalui{' '}
                        <a
                          href="https://oss.go.id"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-amber-900 underline decoration-amber-700 hover:text-[#0F766E]"
                        >
                          oss.go.id
                        </a>{' '}
                        atau datang langsung ke Mal Pelayanan Publik Kota Medan. Apabila dalam waktu
                        3 bulan (90 hari) sejak toko ditayangkan NIB belum diterbitkan dan
                        dilaporkan, maka toko akan dibekukan dan tidak tampil di Portal UMKM sampai
                        NIB diterbitkan dan dilaporkan.
                      </p>
                    </div>

                    <div>
                      <a
                        href="https://oss.go.id"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors shadow-2xs"
                      >
                        <span>Urus NIB Gratis di oss.go.id</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    </div>

                    <label className="flex items-start gap-2.5 pt-2 border-t border-amber-300/80 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={setujuSyaratNib}
                        onChange={(e) => setSetujuSyaratNib(e.target.checked)}
                        required
                        className="w-4 h-4 mt-0.5 accent-amber-700 shrink-0"
                      />
                      <span className="text-xs sm:text-sm text-amber-950 font-semibold leading-relaxed">
                        Saya memahami peringatan di atas dan bersedia mengurus NIB maksimal dalam
                        waktu 3 bulan. <span className="text-rose-600">*</span>
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-slate-800">
                    Jenis Produk / Kategori <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={jenisProduk}
                    onChange={(e) =>
                      handleJenisProdukChange(e.target.value as JenisProdukUmkm | '')
                    }
                    required
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E] ${
                      jenisProduk ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    <option value="">-- Pilih Jenis Produk --</option>
                    {JENIS_PRODUK_OPTIONS.map((opt) => (
                      <option key={opt} value={opt} className="text-slate-900">
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Status Kehalalan — Hanya tampil untuk kategori Kuliner */}
                {isKuliner && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-1">
                      <label className="block text-sm font-semibold text-slate-800">
                        Status Kehalalan
                      </label>
                      <span className="text-xs text-slate-500">
                        Default: Tanpa Label
                      </span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Status Kehalalan"
                      className="grid grid-cols-3 gap-2"
                    >
                      {(
                        [
                          {
                            value: 'tanpa_label',
                            label: 'Tanpa Label',
                            activeClass:
                              'bg-slate-700 text-white border-slate-700 shadow-xs',
                            inactiveClass:
                              'bg-white text-slate-700 border-slate-300 hover:border-slate-500',
                          },
                          {
                            value: 'halal',
                            label: 'Halal',
                            activeClass:
                              'bg-emerald-600 text-white border-emerald-600 shadow-xs',
                            inactiveClass:
                              'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700',
                          },
                          {
                            value: 'non_halal',
                            label: 'Non-Halal',
                            activeClass:
                              'bg-rose-600 text-white border-rose-600 shadow-xs',
                            inactiveClass:
                              'bg-white text-slate-700 border-slate-300 hover:border-rose-500 hover:text-rose-700',
                          },
                        ] as const
                      ).map((opt) => {
                        const isSelected = halalChoice === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => setHalalChoice(opt.value)}
                            className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isSelected ? opt.activeClass : opt.inactiveClass
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    {halalChoice === 'halal' && (
                      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-3">
                        <p className="text-xs text-emerald-900 leading-relaxed">
                          Label Halal khusus usaha yang memiliki Sertifikat Halal resmi (BPJPH/MUI). Jika belum, pilih &apos;Tanpa Label&apos;.
                        </p>

                      <div className="space-y-1.5">
                        <label className="block text-sm font-semibold text-slate-800">
                          Nomor Sertifikat Halal <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={noSertifikatHalal}
                          onChange={(e) => setNoSertifikatHalal(e.target.value)}
                          placeholder="ID12110000123456789"
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-emerald-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 font-mono"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-sm font-semibold text-slate-800">
                          Upload Foto Sertifikat Halal <span className="text-rose-600">*</span>
                        </label>
                        {fotoSertifikatHalal ? (
                          <div className="rounded-xl border border-emerald-200 bg-white p-2.5 space-y-2">
                            <div className="w-full h-44 rounded-lg bg-slate-100 flex items-center justify-center overflow-hidden">
                              <img
                                src={fotoSertifikatHalal}
                                alt="Pratinjau Sertifikat Halal"
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-emerald-700 font-medium">
                                Foto siap diunggah{fotoSertifikatSizeKb > 0 ? ` (${fotoSertifikatSizeKb} KB)` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setFotoSertifikatHalal('');
                                  setFotoSertifikatSizeKb(0);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus Foto</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-emerald-300 bg-white hover:bg-emerald-50/50 px-4 py-5 cursor-pointer transition-colors">
                            {isCompressingSertifikat ? (
                              <>
                                <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
                                <span className="text-xs font-medium text-emerald-800">
                                  Mengompres foto sertifikat...
                                </span>
                              </>
                            ) : (
                              <>
                                <Upload className="w-5 h-5 text-emerald-700" />
                                <span className="text-xs font-semibold text-emerald-800">
                                  Pilih Foto Sertifikat Halal (BPJPH/MUI)
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  Format gambar, otomatis dikompres agar ringan
                                </span>
                              </>
                            )}
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleUploadFotoSertifikat}
                              className="sr-only"
                            />
                          </label>
                        )}
                      </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-slate-800">
                    Lingkungan <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={lingkungan}
                    onChange={(e) => setLingkungan(e.target.value)}
                    required
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E] ${
                      lingkungan ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    <option value="">-- Pilih Lingkungan --</option>
                    {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                      <option key={lk} value={lk} className="text-slate-900">
                        {lk}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-800">
                  Alamat Lengkap Usaha <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={2}
                  value={alamatLengkap}
                  onChange={(e) => setAlamatLengkap(e.target.value)}
                  onBlur={() => setAlamatLengkap((prev) => toProperCase(prev))}
                  placeholder="Contoh: Jl. Tembakau Raya No. 42, Perumnas Simalingkar"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 placeholder:normal-case capitalize focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-800">
                  Nomor WhatsApp Aktif <span className="text-rose-600">*</span>
                </label>
                <input
                  type="tel"
                  value={nomorWhatsApp}
                  onChange={(e) => setNomorWhatsApp(e.target.value)}
                  onBlur={() => {
                    if (nomorWhatsApp.trim()) {
                      setNomorWhatsApp(normalizeWaNumber(nomorWhatsApp));
                    }
                  }}
                  placeholder="0812xxxxxxxx"
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E] tabular-nums"
                />
                {formattedWaPreview && (
                  <p className="text-xs text-slate-500 tabular-nums">
                    Format otomatis tersimpan: <span className="font-mono text-slate-700">{formattedWaPreview}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-slate-800">
                  Instagram / Tautan Toko Online{' '}
                  <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <input
                  type="text"
                  value={tautanTokoOnline}
                  onChange={(e) => setTautanTokoOnline(e.target.value)}
                  placeholder="@namausaha atau link Shopee, Tokopedia, TikTok, GoFood, GrabFood"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                />
                {parsedStore && (
                  <div className="flex items-center gap-2 pt-1 text-xs text-slate-600">
                    <span>Terdeteksi:</span>
                    <a
                      href={parsedStore.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                      style={{ color: parsedStore.color }}
                    >
                      <StoreLinkIcon iconType={parsedStore.iconType} className="w-4 h-4 shrink-0" />
                      <span>{parsedStore.label}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-semibold text-slate-800">
                  Foto / Flyer Toko <span className="font-normal text-slate-400">(Opsional)</span>
                </label>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="w-20 h-20 rounded-xl bg-[#FAF8F5] border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {fotoToko ? (
                      <img
                        src={fotoToko}
                        alt="Pratinjau foto toko"
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Store className="w-6 h-6 text-slate-300" />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <input
                      type="file"
                      accept="image/*"
                      id="daftar-foto-toko"
                      onChange={handleUploadFotoToko}
                      className="sr-only"
                    />
                    <label
                      htmlFor="daftar-foto-toko"
                      className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 cursor-pointer transition-colors"
                    >
                      {isCompressingToko ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                      ) : (
                        <Upload className="w-4 h-4 text-[#0F766E]" />
                      )}
                      <span>
                        {isCompressingToko
                          ? 'Mengompres foto...'
                          : fotoToko
                          ? 'Ganti Foto Toko'
                          : 'Unggah Foto Toko'}
                      </span>
                    </label>
                    <p className="text-xs text-slate-500">
                      {fotoToko && fotoTokoSizeKb > 0
                        ? `Terkompres otomatis · ${fotoTokoSizeKb} KB`
                        : 'Otomatis dikompres (maks. lebar 500px, ringan).'}
                    </p>
                    {fotoToko && (
                      <button
                        type="button"
                        onClick={() => {
                          setFotoToko('');
                          setFotoTokoSizeKb(0);
                        }}
                        className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Hapus foto toko
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* BLOK 2 — DAFTAR PRODUK (MULTI-PRODUK HINGGA 5 PRODUK) */}
            <section className="space-y-5 pt-2 border-t border-slate-200/80">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200/80">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    02. Daftar Produk
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Tambahkan hingga {MAX_UMKM_PRODUCTS} produk unggulan Anda beserta fotonya.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  {produkDrafts.length} / {MAX_UMKM_PRODUCTS} produk
                </span>
              </div>

              <div className="divide-y divide-slate-200/80">
                {produkDrafts.map((prod, idx) => (
                  <div
                    key={prod.key}
                    className={`${idx === 0 ? 'pb-6' : 'py-6'} space-y-4`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Produk #{idx + 1}
                      </h3>
                      {produkDrafts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveProduct(prod.key)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-sm font-semibold text-slate-800">
                          Nama Produk <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={prod.nama}
                          onChange={(e) =>
                            handleProductFieldChange(prod.key, 'nama', e.target.value)
                          }
                          onBlur={() =>
                            handleProductFieldChange(prod.key, 'nama', toProperCase(prod.nama))
                          }
                          placeholder="Contoh: Kue Lapis Legit Medan"
                          required
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 placeholder:normal-case capitalize focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-sm font-semibold text-slate-800">
                          Harga <span className="font-normal text-slate-400">(Opsional)</span>
                        </label>
                        <input
                          type="text"
                          value={prod.harga}
                          onChange={(e) =>
                            handleProductFieldChange(prod.key, 'harga', e.target.value)
                          }
                          placeholder="Contoh: 25000 atau Rp 25.000"
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E] tabular-nums"
                        />
                      </div>
                    </div>

                    {(() => {
                      const isJasaCat =
                        normalizeJenisProdukLabel(jenisProduk).toLowerCase() === 'jasa';
                      const suggestions = getSatuanHargaSuggestions(jenisProduk);
                      return (
                        <div className="space-y-2">
                          <label className="block text-sm font-semibold text-slate-800">
                            Satuan Harga{' '}
                            <span className="font-normal text-slate-400">(Opsional)</span>
                          </label>
                          <input
                            type="text"
                            value={prod.satuanHarga}
                            onChange={(e) =>
                              handleProductFieldChange(prod.key, 'satuanHarga', e.target.value)
                            }
                            placeholder={isJasaCat ? 'misal: per hari' : 'misal: per porsi'}
                            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            {suggestions.map((unit) => {
                              const active =
                                prod.satuanHarga.trim().toLowerCase() === unit.toLowerCase();
                              return (
                                <button
                                  key={unit}
                                  type="button"
                                  onClick={() =>
                                    handleProductFieldChange(
                                      prod.key,
                                      'satuanHarga',
                                      active ? '' : unit
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0F766E] hover:text-[#0F766E]'
                                  }`}
                                >
                                  {unit}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {(() => {
                      const detailMeta = getProductDetailFieldMeta(jenisProduk);
                      return (
                        <div className="space-y-3">
                          <div className="space-y-1.5">
                            <label className="block text-sm font-semibold text-slate-800">
                              {detailMeta.bahanLabel}
                            </label>
                            <input
                              type="text"
                              maxLength={200}
                              value={prod.bahanBaku}
                              onChange={(e) =>
                                handleProductFieldChange(prod.key, 'bahanBaku', e.target.value)
                              }
                              placeholder={detailMeta.bahanPlaceholder}
                              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-sm font-semibold text-slate-800">
                              Deskripsi Produk{' '}
                              <span className="font-normal text-slate-400">(Opsional)</span>
                            </label>
                            <textarea
                              rows={2}
                              maxLength={250}
                              value={prod.deskripsiProduk}
                              onChange={(e) =>
                                handleProductFieldChange(
                                  prod.key,
                                  'deskripsiProduk',
                                  e.target.value
                                )
                              }
                              placeholder={detailMeta.deskripsiPlaceholder}
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                            />
                          </div>
                        </div>
                      );
                    })()}

                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-slate-800">
                        Foto Produk #{idx + 1} <span className="text-rose-600">*</span>
                      </label>
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="w-20 h-20 rounded-xl bg-[#FAF8F5] border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                          {prod.fotoUrl ? (
                            <img
                              src={prod.fotoUrl}
                              alt={`Pratinjau ${prod.nama || `Produk #${idx + 1}`}`}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-6 h-6 text-slate-300" />
                          )}
                        </div>
                        <div className="space-y-1">
                          <input
                            type="file"
                            accept="image/*"
                            id={`daftar-foto-prod-${prod.key}`}
                            onChange={(e) => handleUploadProductPhoto(prod.key, e)}
                            className="sr-only"
                          />
                          <label
                            htmlFor={`daftar-foto-prod-${prod.key}`}
                            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-dashed border-[#0F766E] bg-teal-50/40 hover:bg-teal-50 text-xs sm:text-sm font-semibold text-[#0F766E] cursor-pointer transition-colors"
                          >
                            {prod.isCompressing ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Upload className="w-4 h-4" />
                            )}
                            <span>
                              {prod.isCompressing
                                ? 'Mengompres...'
                                : prod.fotoUrl
                                ? 'Ganti Foto Produk'
                                : 'Unggah Foto Produk'}
                            </span>
                          </label>
                          <p className="text-xs text-slate-500">
                            {prod.fotoUrl && prod.fotoSizeKb > 0
                              ? `Terkompres otomatis · ${prod.fotoSizeKb} KB`
                              : 'Wajib diisi · otomatis dikompres (maks. lebar 500px).'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {produkDrafts.length < MAX_UMKM_PRODUCTS && (
                <button
                  type="button"
                  onClick={handleAddProduct}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-[#0F766E] hover:bg-teal-50/30 text-sm font-semibold text-slate-700 hover:text-[#0F766E] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>+ Tambah Produk Lain</span>
                </button>
              )}
            </section>

            {/* PERSETUJUAN PUBLIKASI */}
            <section className="pt-4 border-t border-slate-200/80 space-y-5">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isConsentChecked}
                  onChange={(e) => setIsConsentChecked(e.target.checked)}
                  required
                  className="w-4 h-4 mt-1 accent-[#0F766E] shrink-0"
                />
                <span className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Saya menyatakan data usaha dan produk yang diisi adalah benar, serta menyetujui
                  informasi ini ditampilkan secara terbuka di Portal UMKM SI-MANGGA Kelurahan
                  Mangga setelah diverifikasi oleh Lurah.
                </span>
              </label>

              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs sm:text-sm text-rose-800 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              <UmkmTransactionWarning />

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onBackToUmkm();
                    window.scrollTo(0, 0);
                  }}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || anyCompressing}
                  className="min-h-[46px] px-7 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Mengirim Pendaftaran...</span>
                    </>
                  ) : (
                    <span>Kirim Pendaftaran UMKM</span>
                  )}
                </button>
              </div>
            </section>
          </form>
        )}
      </div>
    </div>
  );
};
