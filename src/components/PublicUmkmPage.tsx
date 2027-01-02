/**
 * PublicUmkmPage.tsx
 * Katalog Publik Portal UMKM Kelurahan Mangga (`/umkm`).
 * Menampilkan 1 kartu per toko (hanya `status === "approved"` atau data lama tanpa field `status`),
 * tombol "+ Daftarkan UMKM Anda" menuju `/daftar-umkm`, filter kategori & Lingkungan I–XXIV,
 * serta Modal Etalase Multi-Produk dengan tombol "Pesan via WA" otomatis per produk.
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { doc, getDoc, increment, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  Store,
  Search,
  MapPin,
  ExternalLink,
  MessageCircle,
  ArrowLeft,
  X,
  AlertCircle,
  Loader2,
  RefreshCw,
  Eye,
  Plus,
  Minus,
  Check,
  Info,
  Truck,
  ShoppingBag,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import { UmkmItem, UmkmProdukItem } from '../types';
import {
  JENIS_PRODUK_OPTIONS,
  UmkmDeliveryMethod,
  buildUmkmWhatsAppOrderUrl,
  fetchAllUmkmItems,
  fetchStoreExtraProducts,
  formatHargaProduk,
  formatOrderQtyLabel,
  getCombinedStoreProducts,
  getProductDetailFieldMeta,
  getUmkmCoverPhoto,
  getUmkmDisplayPrice,
  getUmkmProducts,
  getUmkmStoreUrl,
  getUmkmTotalProductCount,
  isKulinerCategory,
  isSatuanHari,
  isUmkmApprovedForPublic,
  isUmkmJasa,
  matchesJenisProdukFilter,
  matchesUmkmSlug,
  normalizeJenisProdukLabel,
  parseHarga,
  parseStoreLink,
} from '../lib/umkmService';
import { LINGKUNGAN_ROMAWI_LIST } from '../lib/musrenbangService';
import { StoreLinkIcon } from './StoreLinkIcon';
import { UmkmTransactionWarning } from './UmkmTransactionWarning';
import {
  getCachedPublicData,
  getCachedPublicDataSync,
  sanitizeUmkmListForCache,
  setCachedPublicData,
} from '../lib/publicCache';

const UMKM_PAGE_SIZE = 8;
const PUBLIC_UMKM_CACHE_TTL_MS = 3 * 60 * 1000;
const PUBLIC_UMKM_TIMEOUT_MS = 15000;

const PUBLIC_UMKM_CACHE_KEY = 'public_umkm_catalog_v1';

const UMKM_PRIMARY_CATEGORIES = [
  'Kuliner / Makanan & Minuman',
  'Ramuan Tradisional',
  'Kerajinan Tangan',
  'Fashion / Pakaian',
  'Jasa',
  'Pertanian / Sembako',
  'Lainnya',
] as const;

function resolvePrimaryUmkmCategory(item: UmkmItem): string {
  const rawPrimary = item.jenisProduk?.trim() || item.kategoriList?.[0] || '';
  const normalized = normalizeJenisProdukLabel(rawPrimary);
  return (UMKM_PRIMARY_CATEGORIES as readonly string[]).includes(normalized)
    ? normalized
    : 'Lainnya';
}

interface PublicUmkmCacheEntry {
  fetchedAt: number;
  items: UmkmItem[];
  totalTransaksi: number;
}

// Cache memori sinkron (0 ms via publicCache) + IndexedDB persisten lintas reload
const publicExtraProductsCache = new Map<
  string,
  { fetchedAt: number; products: UmkmProdukItem[] }
>();

function getSyncUmkmCache(): PublicUmkmCacheEntry | null {
  return getCachedPublicDataSync<PublicUmkmCacheEntry>(PUBLIC_UMKM_CACHE_KEY);
}

function getFreshUmkmCache(): PublicUmkmCacheEntry | null {
  const cached = getSyncUmkmCache();
  if (!cached) return null;
  if (Date.now() - cached.fetchedAt < PUBLIC_UMKM_CACHE_TTL_MS) {
    return cached;
  }
  return null;
}

function savePublicUmkmCache(entry: PublicUmkmCacheEntry): void {
  setCachedPublicData(
    PUBLIC_UMKM_CACHE_KEY,
    {
      fetchedAt: entry.fetchedAt,
      items: sanitizeUmkmListForCache(entry.items),
      totalTransaksi: entry.totalTransaksi,
    },
    { scope: 'public' }
  ).catch(() => {});
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timerId = window.setTimeout(() => {
      const err = new Error('Koneksi lambat, permintaan melebihi batas waktu 15 detik.') as Error & {
        code: string;
      };
      err.code = 'timeout';
      reject(err);
    }, ms);

    promise.then(
      (value) => {
        window.clearTimeout(timerId);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timerId);
        reject(err);
      }
    );
  });
}

/**
 * PRNG deterministik (Mulberry32) berbasis seed kunjungan halaman,
 * digunakan untuk Fisher-Yates shuffle yang stabil selama sesi di halaman `/umkm`.
 */
function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYatesShuffleWithSeed<T>(source: T[], seed: number): T[] {
  const result = [...source];
  const rand = createSeededRng(seed);
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

interface PublicUmkmPageProps {
  onBackToHome: () => void;
  onGoToDaftar?: () => void;
  focusMode?: boolean;
  initialSlug?: string;
  onSlugCleared?: () => void;
}

export const PublicUmkmPage: React.FC<PublicUmkmPageProps> = ({
  onBackToHome,
  onGoToDaftar,
  focusMode = false,
  initialSlug = '',
  onSlugCleared,
}) => {
  const initialCache = getSyncUmkmCache();
  const hasInitialCache = Boolean(initialCache && Array.isArray(initialCache.items) && initialCache.items.length > 0);
  const [shuffleSeed] = useState<number>(() => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] || 1;
    }
    return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
  });
  const [items, setItems] = useState<UmkmItem[]>(() => initialCache?.items ?? []);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(() => !hasInitialCache);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJenis, setSelectedJenis] = useState<string>('all');
  const [selectedLingkungan, setSelectedLingkungan] = useState<string>('all');
  const [selectedHalal, setSelectedHalal] = useState<'all' | 'halal' | 'non_halal'>('all');
  const [activeStore, setActiveStore] = useState<UmkmItem | null>(null);
  const [extraProducts, setExtraProducts] = useState<UmkmProdukItem[]>([]);
  const [isLoadingExtraProducts, setIsLoadingExtraProducts] = useState(false);
  const [orderQuantities, setOrderQuantities] = useState<Record<number, number>>({});
  const [deliveryMethod, setDeliveryMethod] = useState<UmkmDeliveryMethod>('pickup');
  const [requestShareLoc, setRequestShareLoc] = useState<boolean>(true);
  const [buyerNote, setBuyerNote] = useState<string>('');
  const [lightboxImage, setLightboxImage] = useState<{ url: string; caption: string } | null>(null);
  const [slugNotFoundMsg, setSlugNotFoundMsg] = useState<string>('');
  const [copiedLinkToast, setCopiedLinkToast] = useState<string>('');
  const [expandedDescKeys, setExpandedDescKeys] = useState<Record<string, boolean>>({});
  const [totalTransaksi, setTotalTransaksi] = useState<number>(
    () => initialCache?.totalTransaksi ?? 0
  );
  const handledSlugRef = useRef<string>('');
  const copiedTimerRef = useRef<number | null>(null);
  const catalogTopRef = useRef<HTMLDivElement | null>(null);
  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const hasLiveDataRef = useRef<boolean>(Boolean(getFreshUmkmCache()));
  const hasHydratedItemsRef = useRef<boolean>(hasInitialCache);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleTrackWaOrder = useCallback((estimasiTotal: number) => {
    setTotalTransaksi((prev) => {
      const next = prev + 1;
      const existing = getSyncUmkmCache();
      if (existing) {
        savePublicUmkmCache({ ...existing, totalTransaksi: next });
      }
      return next;
    });
    try {
      setDoc(
        doc(db, 'counters', 'umkm_stats'),
        {
          totalTransaksi: increment(1),
          totalEstimasiRp: increment(Number(estimasiTotal) || 0),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
    } catch {
      // Non-blocking: tetap buka WhatsApp meski jaringan lambat atau gagal
    }
  }, []);

  const handleOpenStore = useCallback((store: UmkmItem) => {
    const totalCount = getUmkmTotalProductCount(store);
    setActiveStore(store);
    setExtraProducts([]);
    setOrderQuantities(totalCount === 1 ? { 0: 1 } : {});
    setExpandedDescKeys({});
    setDeliveryMethod('pickup');
    setRequestShareLoc(true);
    setBuyerNote('');
    setSlugNotFoundMsg('');
  }, []);

  const handleCloseStore = useCallback(() => {
    setActiveStore(null);
    if (typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith('/umkm/')) {
      const cleanPath = focusMode ? '/umkm?fokus=umkm' : '/umkm';
      try {
        window.history.replaceState({}, '', cleanPath);
      } catch {
        // ignore history errors
      }
      onSlugCleared?.();
    }
  }, [focusMode, onSlugCleared]);

  const handleCopyStoreLink = useCallback(async (store: UmkmItem) => {
    const storeUrl = getUmkmStoreUrl(store);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(storeUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = storeUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    } catch {
      // tetap tampilkan notifikasi jika browser membatasi clipboard
    }
    setCopiedLinkToast('Link toko berhasil disalin!');
    if (copiedTimerRef.current) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedLinkToast('');
    }, 2500);
  }, []);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  // Muat produk tambahan sekali ambil (`getDocs`) + cache 3 menit saat modal toko dibuka
  useEffect(() => {
    const storeId = activeStore?.id?.trim();
    if (!storeId) {
      setExtraProducts([]);
      setIsLoadingExtraProducts(false);
      return;
    }

    const cached = publicExtraProductsCache.get(storeId);
    if (cached && Date.now() - cached.fetchedAt < PUBLIC_UMKM_CACHE_TTL_MS) {
      setExtraProducts(cached.products);
      setIsLoadingExtraProducts(false);
      return;
    }

    let cancelled = false;
    setIsLoadingExtraProducts(true);

    withTimeout(fetchStoreExtraProducts(storeId), PUBLIC_UMKM_TIMEOUT_MS)
      .then((prods) => {
        if (cancelled) return;
        publicExtraProductsCache.set(storeId, { fetchedAt: Date.now(), products: prods });
        setExtraProducts(prods);
        setIsLoadingExtraProducts(false);
      })
      .catch(() => {
        if (cancelled) return;
        setIsLoadingExtraProducts(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeStore?.id]);

  const handleAdjustQty = (index: number, delta: number) => {
    setOrderQuantities((prev) => {
      const current = prev[index] || 0;
      const next = Math.max(0, Math.min(999, current + delta));
      return { ...prev, [index]: next };
    });
  };

  // Pengambilan satu kali (`getDocs` & `getDoc`) + SWR cache (Map 0ms + IndexedDB) & timeout 15 detik
  const loadUmkmData = useCallback(async (forceRefresh: boolean = false) => {
    if (!forceRefresh) {
      const cached = getFreshUmkmCache();
      if (cached) {
        setItems(cached.items);
        setTotalTransaksi(cached.totalTransaksi);
        hasHydratedItemsRef.current = cached.items.length > 0;
        hasLiveDataRef.current = true;
        setLoadError('');
        setIsLoading(false);
        return;
      }

      // Cold start: baca dari IndexedDB untuk tampilan instan (SWR) sementara server di-fetch di latar belakang
      if (!hasHydratedItemsRef.current) {
        getCachedPublicData<PublicUmkmCacheEntry>(PUBLIC_UMKM_CACHE_KEY)
          .then((idbEntry) => {
            if (!isMountedRef.current || hasLiveDataRef.current || !idbEntry) return;
            if (Array.isArray(idbEntry.items) && idbEntry.items.length > 0) {
              setItems(idbEntry.items);
              if (Number.isFinite(idbEntry.totalTransaksi)) {
                setTotalTransaksi(idbEntry.totalTransaksi);
              }
              hasHydratedItemsRef.current = true;
              setLoadError('');
              setIsLoading(false);
            }
          })
          .catch(() => {});
      }
    }

    const reqId = ++requestIdRef.current;
    if (!hasHydratedItemsRef.current || forceRefresh) {
      setIsLoading(true);
    }
    setLoadError('');

    const [umkmRes, statsRes] = await Promise.allSettled([
      withTimeout(fetchAllUmkmItems(), PUBLIC_UMKM_TIMEOUT_MS),
      db
        ? withTimeout(getDoc(doc(db, 'counters', 'umkm_stats')), PUBLIC_UMKM_TIMEOUT_MS)
        : Promise.resolve(null),
    ]);

    if (!isMountedRef.current || reqId !== requestIdRef.current) return;

    let nextTotalTransaksi = getSyncUmkmCache()?.totalTransaksi ?? 0;
    if (statsRes.status === 'fulfilled' && statsRes.value && statsRes.value.exists()) {
      const raw = Number(statsRes.value.data()?.totalTransaksi);
      if (Number.isFinite(raw) && raw >= 0) {
        nextTotalTransaksi = raw;
      }
    }

    if (umkmRes.status === 'fulfilled') {
      const approved = umkmRes.value.filter(isUmkmApprovedForPublic);
      hasLiveDataRef.current = true;
      hasHydratedItemsRef.current = true;
      setItems(approved);
      setTotalTransaksi(nextTotalTransaksi);
      setLoadError('');
      setIsLoading(false);
      savePublicUmkmCache({
        fetchedAt: Date.now(),
        items: approved,
        totalTransaksi: nextTotalTransaksi,
      });
    } else {
      setTotalTransaksi(nextTotalTransaksi);
      if (!hasHydratedItemsRef.current) {
        setLoadError('Koneksi lambat, gagal memuat data');
      }
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUmkmData(false);
  }, [loadUmkmData]);

  // Buka Modal Etalase otomatis saat mengunjungi link khusus `/umkm/:slugToko`
  useEffect(() => {
    const cleanSlug = (initialSlug || '').trim();
    if (!cleanSlug) {
      handledSlugRef.current = '';
      return;
    }
    if (isLoading) return;
    if (handledSlugRef.current === cleanSlug) return;
    handledSlugRef.current = cleanSlug;

    const matchedStore = items.find((it) => matchesUmkmSlug(it, cleanSlug));
    if (matchedStore) {
      handleOpenStore(matchedStore);
      return;
    }

    setSlugNotFoundMsg('Toko tidak ditemukan atau sedang tidak aktif');
  }, [initialSlug, isLoading, items, handleOpenStore]);

  // Tutup modal dengan tombol Escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) {
          setLightboxImage(null);
        } else if (activeStore) {
          handleCloseStore();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeStore, lightboxImage, handleCloseStore]);

  // Satu sumber daftar toko tayang unik berdasarkan `toko.id`, diacak stabil (Fisher-Yates) per kunjungan
  const publicApprovedItems = useMemo(() => {
    const seenIds = new Set<string>();
    const uniqueApproved: UmkmItem[] = [];
    for (const item of items) {
      if (!isUmkmApprovedForPublic(item)) continue;
      const idKey = (item.id || '').trim();
      if (idKey) {
        if (seenIds.has(idKey)) continue;
        seenIds.add(idKey);
      }
      uniqueApproved.push(item);
    }
    uniqueApproved.sort((a, b) =>
      String(a.id || a.slug || a.namaUmkm || '').localeCompare(
        String(b.id || b.slug || b.namaUmkm || '')
      )
    );
    return fisherYatesShuffleWithSeed(uniqueApproved, shuffleSeed);
  }, [items, shuffleSeed]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const normalizedSelectedJenis =
      selectedJenis !== 'all' ? normalizeJenisProdukLabel(selectedJenis) : 'all';

    return publicApprovedItems.filter((item) => {
      if (
        normalizedSelectedJenis !== 'all' &&
        resolvePrimaryUmkmCategory(item) !== normalizedSelectedJenis
      ) {
        return false;
      }
      if (selectedLingkungan !== 'all' && item.lingkungan !== selectedLingkungan) return false;
      if (
        selectedHalal !== 'all' &&
        (!isKulinerCategory(item.jenisProduk) || item.statusHalal !== selectedHalal)
      ) {
        return false;
      }
      if (q) {
        const prodNames = getUmkmProducts(item)
          .map((p) => p.nama)
          .join(' ');
        const haystack = [
          item.namaUmkm,
          item.namaPemilik,
          item.namaProduk,
          prodNames,
          item.jenisProduk,
          ...(item.kategoriList || []),
          item.lingkungan,
          item.alamatLengkap,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [publicApprovedItems, searchQuery, selectedJenis, selectedLingkungan, selectedHalal]);

  const totalFiltered = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / UMKM_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * UMKM_PAGE_SIZE;
  const showingFrom = totalFiltered === 0 ? 0 : pageStartIndex + 1;
  const showingTo = Math.min(pageStartIndex + UMKM_PAGE_SIZE, totalFiltered);

  const paginatedItems = useMemo(
    () => filteredItems.slice(pageStartIndex, pageStartIndex + UMKM_PAGE_SIZE),
    [filteredItems, pageStartIndex]
  );

  // Reset otomatis ke halaman 1 setiap kali pencarian atau filter berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedJenis, selectedLingkungan, selectedHalal]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handleUmkmPageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(nextPage, totalPages));
    if (clamped === safePage) return;
    setCurrentPage(clamped);
    requestAnimationFrame(() => {
      catalogTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const categoryBreakdown = useMemo(() => {
    const buckets: Record<string, Set<string>> = {
      'Kuliner / Makanan & Minuman': new Set<string>(),
      'Ramuan Tradisional': new Set<string>(),
      'Kerajinan Tangan': new Set<string>(),
      'Fashion / Pakaian': new Set<string>(),
      Jasa: new Set<string>(),
      'Pertanian / Sembako': new Set<string>(),
      Lainnya: new Set<string>(),
    };

    publicApprovedItems.forEach((item, idx) => {
      const storeKey = (item.id || '').trim() || `__idx_${idx}`;
      const primaryCategory = resolvePrimaryUmkmCategory(item);
      buckets[primaryCategory].add(storeKey);
    });

    return [
      { value: 'all', label: 'Semua', count: publicApprovedItems.length },
      {
        value: 'Kuliner / Makanan & Minuman',
        label: 'Kuliner',
        count: buckets['Kuliner / Makanan & Minuman'].size,
      },
      {
        value: 'Ramuan Tradisional',
        label: 'Ramuan Tradisional',
        count: buckets['Ramuan Tradisional'].size,
      },
      {
        value: 'Kerajinan Tangan',
        label: 'Kerajinan Tangan',
        count: buckets['Kerajinan Tangan'].size,
      },
      {
        value: 'Fashion / Pakaian',
        label: 'Fashion',
        count: buckets['Fashion / Pakaian'].size,
      },
      { value: 'Jasa', label: 'Jasa', count: buckets.Jasa.size },
      {
        value: 'Pertanian / Sembako',
        label: 'Pertanian / Sembako',
        count: buckets['Pertanian / Sembako'].size,
      },
      { value: 'Lainnya', label: 'Lainnya', count: buckets.Lainnya.size },
    ];
  }, [publicApprovedItems]);

  const handleOpenDaftar = () => {
    if (onGoToDaftar) {
      onGoToDaftar();
    } else {
      window.history.pushState({}, '', '/daftar-umkm');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    window.scrollTo(0, 0);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3 pb-16 sm:pb-20 animate-in fade-in duration-300">
      {/* Header & Aksi Daftar UMKM */}
      <div
        className={`flex flex-wrap items-center gap-2.5 mb-3 ${
          focusMode ? 'justify-end' : 'justify-between'
        }`}
      >
        {!focusMode && (
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs sm:text-sm font-semibold text-[#0F172A] hover:border-[#0F766E] hover:text-[#0F766E] transition-colors whitespace-nowrap cursor-pointer shadow-xs"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Beranda</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleOpenDaftar}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Daftarkan UMKM Anda</span>
        </button>
      </div>

      {/* Pesan Singkat jika link `/umkm/:slugToko` tidak ditemukan */}
      {slugNotFoundMsg && (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900 shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-semibold">{slugNotFoundMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSlugNotFoundMsg('');
              handleCloseStore();
            }}
            className="p-1 rounded-lg hover:bg-amber-100 text-amber-800 cursor-pointer shrink-0"
            aria-label="Tutup pesan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-[#0F766E] via-teal-800 to-[#115E59] text-white rounded-2xl py-4 px-5 md:py-5 md:px-6 shadow-sm border border-teal-900/20">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-teal-100 leading-tight">
              Ekonomi Kreatif &amp; Usaha Mikro · 24 Lingkungan
            </p>
            <h1 className="font-display text-xl md:text-2xl font-extrabold tracking-tight leading-tight text-white mt-0.5">
              Portal UMKM Kelurahan Mangga
            </h1>
            <p className="text-xs md:text-sm text-teal-100/95 mt-1 leading-snug">
              Jelajahi etalase produk warga setempat — kuliner, ramuan tradisional, kerajinan,
              fashion, dan jasa lokal yang siap dipesan langsung melalui WhatsApp.
            </p>
          </div>
          <div className="flex items-center gap-6 sm:gap-10 shrink-0 pt-1 md:pt-0">
            <div className="text-left md:text-right">
              <span className="block font-display text-3xl font-bold text-white leading-none tabular-nums">
                {isLoading && publicApprovedItems.length === 0 ? (
                  <span
                    className="inline-block w-12 h-7 rounded-lg bg-white/25 animate-pulse align-middle"
                    aria-label="Memuat jumlah toko UMKM"
                  />
                ) : (
                  publicApprovedItems.length.toLocaleString('id-ID')
                )}
              </span>
              <span className="block text-xs text-teal-100/90 mt-1">Total Toko UMKM Tayang</span>
            </div>
          </div>
        </div>

        {/* Rincian Jumlah Tiap Jenis Produk (Filter Cepat) */}
        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-white/15">
          {categoryBreakdown.map((cat) => {
            const isActive =
              cat.value === 'all'
                ? selectedJenis === 'all'
                : matchesJenisProdukFilter(cat.value, selectedJenis);
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => setSelectedJenis(cat.value)}
                aria-pressed={isActive}
                className={`text-xs px-2.5 py-1 rounded-full tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white text-teal-900 font-semibold shadow-xs'
                    : 'bg-white/10 hover:bg-white/20 text-white/95'
                }`}
              >
                {cat.label} · {isLoading && publicApprovedItems.length === 0 ? '—' : cat.count}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Filters */}
      <div
        ref={catalogTopRef}
        className="bg-white rounded-2xl border border-[#E2E8F0] mt-4 mb-6 p-3 shadow-xs scroll-mt-20"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama toko, produk, pemilik, atau lingkungan..."
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedJenis}
              onChange={(e) => setSelectedJenis(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">Semua Jenis Produk</option>
              {JENIS_PRODUK_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedLingkungan}
              onChange={(e) => setSelectedLingkungan(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">Semua Lingkungan (I – XXIV)</option>
              {LINGKUNGAN_ROMAWI_LIST.map((lk) => (
                <option key={lk} value={lk}>
                  {lk}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filter Cepat Status Kehalalan */}
        <div className="flex flex-wrap items-center gap-2 pt-2.5 mt-2.5 border-t border-slate-100">
          <span className="text-xs font-semibold text-slate-500 mr-1">Kehalalan:</span>
          {(
            [
              { value: 'all', label: 'Semua' },
              { value: 'halal', label: 'Halal' },
              { value: 'non_halal', label: 'Non-Halal' },
            ] as const
          ).map((pill) => {
            const active = selectedHalal === pill.value;
            let activeStyle = 'bg-[#0F766E] text-white border-[#0F766E]';
            if (pill.value === 'halal') {
              activeStyle = 'bg-emerald-600 text-white border-emerald-600';
            } else if (pill.value === 'non_halal') {
              activeStyle = 'bg-rose-600 text-white border-rose-600';
            }
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setSelectedHalal(pill.value)}
                className={`min-h-[34px] px-3.5 py-1 rounded-full border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? activeStyle
                    : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                }`}
              >
                {pill.value === 'halal' && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid Etalase Toko (1 kartu per UMKM — HP 2x4, Laptop 4x2 = 8 toko/halaman) */}
      {isLoading ? (
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
          aria-busy="true"
          aria-label="Memuat daftar toko UMKM"
        >
          {Array.from({ length: UMKM_PAGE_SIZE }).map((_, idx) => (
            <div
              key={`umkm_skeleton_${idx}`}
              className="bg-white rounded-2xl border border-[#E2E8F0] overflow-hidden flex flex-col animate-pulse"
            >
              <div className="aspect-[4/3] bg-slate-200/80" />
              <div className="p-3 sm:p-4 space-y-2.5">
                <div className="h-4 w-4/5 bg-slate-200 rounded-md" />
                <div className="h-3 w-3/5 bg-slate-100 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div className="bg-amber-50/80 rounded-2xl border border-amber-200 p-6 sm:p-8 text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Koneksi lambat, gagal memuat data
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Pastikan jaringan internet Anda stabil lalu coba muat ulang tanpa perlu menyegarkan
              seluruh halaman.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadUmkmData(true)}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>Muat Ulang Data</span>
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-12 text-center space-y-3">
          <Store className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-lg font-bold text-slate-800">Belum Ada Toko UMKM Ditemukan</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Coba ubah kata kunci pencarian atau pilih filter lainnya. Punya usaha di Kelurahan
            Mangga? Daftarkan toko Anda sekarang.
          </p>
          <button
            type="button"
            onClick={handleOpenDaftar}
            className="mt-2 inline-flex items-center gap-1.5 min-h-[42px] px-5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Daftarkan UMKM Anda</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Grid Simetris 8 Toko/Halaman: HP 2 Kolom x 4 Baris | Desktop 4 Kolom x 2 Baris */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {paginatedItems.map((item) => {
              const coverPhoto = getUmkmCoverPhoto(item);
              const productCount = getUmkmTotalProductCount(item);
              const displayPrice = getUmkmDisplayPrice(item);
              const storeInfo = item.tautanTokoOnline
                ? parseStoreLink(item.tautanTokoOnline)
                : null;
              const hasWhatsApp = Boolean(item.nomorWhatsApp && item.nomorWhatsApp.trim());
              const categoryLabel =
                item.kategoriList && item.kategoriList.length > 1
                  ? item.kategoriList.join(', ')
                  : normalizeJenisProdukLabel(item.jenisProduk);

              return (
                <article
                  key={item.id}
                  onClick={() => handleOpenStore(item)}
                  className="bg-white rounded-2xl border border-[#E2E8F0] hover:border-teal-300 hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col h-full cursor-pointer group"
                >
                  {/* Foto Sampul Toko */}
                  <div className="relative aspect-[4/3] shrink-0 bg-slate-100 overflow-hidden">
                    {coverPhoto ? (
                      <img
                        src={coverPhoto}
                        alt={item.namaUmkm}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-teal-50 to-slate-100 text-[#0F766E] p-3 text-center">
                        <Store className="w-8 h-8 sm:w-9 sm:h-9 mb-1.5 opacity-70" />
                        <span className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2">
                          {item.namaUmkm}
                        </span>
                        <span className="text-[10px] sm:text-xs text-slate-500 mt-0.5 line-clamp-1">
                          {categoryLabel}
                        </span>
                      </div>
                    )}
                    {isKulinerCategory(item.jenisProduk) && item.statusHalal === 'halal' && (
                      <span className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] sm:text-xs font-bold shadow-sm">
                        <Check className="w-3 h-3 shrink-0" />
                        <span>Halal</span>
                      </span>
                    )}
                    {isKulinerCategory(item.jenisProduk) && item.statusHalal === 'non_halal' && (
                      <span className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 inline-flex items-center px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] sm:text-xs font-bold shadow-sm">
                        Non-Halal
                      </span>
                    )}
                  </div>

                  {/* Isi Kartu Kompak (1 kartu per toko) */}
                  <div className="p-3 sm:p-4 flex-1 flex flex-col gap-2.5 sm:gap-3">
                    <div className="space-y-1 flex-1 flex flex-col">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] sm:text-xs text-slate-500">
                        <span className="font-medium text-[#0F766E] line-clamp-1">
                          {categoryLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                          {productCount} Produk
                        </span>
                      </div>

                      <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 leading-snug line-clamp-2 group-hover:text-[#0F766E] transition-colors">
                        {item.namaUmkm}
                      </h2>

                      {item.statusNib === 'sudah' && (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/90 text-[10px] sm:text-[11px] font-semibold">
                            <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>Terverifikasi NIB</span>
                          </span>
                        </div>
                      )}

                      {displayPrice ? (
                        <p className="text-xs sm:text-sm font-bold text-[#0F766E] tabular-nums truncate">
                          {displayPrice}
                        </p>
                      ) : (
                        <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                          Hubungi toko untuk info harga
                        </p>
                      )}

                      <p className="text-[11px] sm:text-xs text-slate-500 flex items-center gap-1 pt-0.5 truncate">
                        <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{item.lingkungan || item.alamatLengkap}</span>
                      </p>

                      {item.tautanTokoOnline && storeInfo && (
                        <div className="pt-1.5" onClick={(e) => e.stopPropagation()}>
                          <a
                            href={storeInfo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full min-h-[32px] px-2.5 py-1 rounded-xl border bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            style={{ borderColor: `${storeInfo.color}55` }}
                          >
                            <span
                              className="w-3.5 h-3.5 shrink-0 flex items-center justify-center"
                              style={{ color: storeInfo.color }}
                            >
                              <StoreLinkIcon iconType={storeInfo.iconType} className="w-3.5 h-3.5" />
                            </span>
                            <span className="truncate">{storeInfo.label}</span>
                            <ExternalLink className="w-3 h-3 text-slate-400 ml-auto shrink-0" />
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Aksi Kartu (selalu sejajar di dasar kartu) */}
                    <div
                      className="mt-auto pt-2.5 border-t border-slate-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenStore(item)}
                          className={`min-h-[36px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            !hasWhatsApp ? 'sm:col-span-2' : ''
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span>Lihat Toko</span>
                        </button>

                        {hasWhatsApp && (
                          <button
                            type="button"
                            onClick={() => handleOpenStore(item)}
                            className="min-h-[36px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#1fb657] text-white text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            title={`Pilih pesanan & pesan ke ${item.namaUmkm} via WhatsApp`}
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0 fill-current" />
                            <span>Pesan WA</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Navigasi Paginasi Rapi (8 Toko / Halaman) */}
          {totalPages > 1 && (
            <nav
              aria-label="Navigasi halaman katalog UMKM"
              className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-200/70"
            >
              <button
                type="button"
                onClick={() => handleUmkmPageChange(safePage - 1)}
                disabled={safePage <= 1}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                <span aria-hidden="true">←</span>
                <span>Sebelumnya</span>
              </button>

              <div className="text-center space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-slate-800 tabular-nums">
                  Halaman {safePage} dari {totalPages}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Menampilkan {showingFrom}–{showingTo} dari {totalFiltered} toko UMKM
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleUmkmPageChange(safePage + 1)}
                disabled={safePage >= totalPages}
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-white"
              >
                <span>Selanjutnya</span>
                <span aria-hidden="true">→</span>
              </button>
            </nav>
          )}
        </div>
      )}

      {/* Peringatan Tanggung Jawab Transaksi di bagian bawah Portal UMKM */}
      <div className="mt-8">
        <UmkmTransactionWarning />
      </div>

      {/* Modal Etalase Multi-Produk Toko */}
      {activeStore && (
        <div
          onClick={handleCloseStore}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={`Etalase ${activeStore.namaUmkm}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-4xl w-full h-[92dvh] sm:h-auto max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Header Modal Ringkas (1 Baris, shrink-0) */}
            <div className="shrink-0 px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-[#FAF8F5]">
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 leading-tight truncate">
                  {activeStore.namaUmkm}
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-teal-50 text-[#0F766E] border border-teal-200/80 text-[11px] font-semibold shrink-0">
                  {activeStore.kategoriList && activeStore.kategoriList.length > 1
                    ? activeStore.kategoriList[0]
                    : normalizeJenisProdukLabel(activeStore.jenisProduk)}
                </span>
                {isKulinerCategory(activeStore.jenisProduk) && activeStore.statusHalal === 'halal' && (
                  <>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold shrink-0">
                      <Check className="w-3 h-3 shrink-0" />
                      <span>Halal</span>
                    </span>
                    {activeStore.noSertifikatHalal?.trim() && (
                      <span className="text-[11px] font-medium text-emerald-800 whitespace-nowrap">
                        No. Halal: <span className="font-mono">{activeStore.noSertifikatHalal.trim()}</span>
                      </span>
                    )}
                  </>
                )}
                {isKulinerCategory(activeStore.jenisProduk) && activeStore.statusHalal === 'non_halal' && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold shrink-0">
                    Non-Halal
                  </span>
                )}
                {activeStore.statusNib === 'sudah' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold shrink-0">
                    <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span>Terverifikasi NIB</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyStoreLink(activeStore)}
                  className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-white hover:bg-teal-50 text-[#0F766E] border border-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
                  title="Salin link khusus etalase toko ini"
                >
                  {copiedLinkToast ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="text-emerald-700">Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Salin Link Toko</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCloseStore}
                  className="min-w-[40px] min-h-[40px] -mr-1 flex items-center justify-center rounded-xl hover:bg-slate-200/70 text-slate-600 cursor-pointer shrink-0"
                  aria-label="Tutup etalase toko"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {copiedLinkToast && (
              <div className="shrink-0 px-4 py-2 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{copiedLinkToast}</span>
              </div>
            )}

            {/* Body Scroll Utama & Footer Tipis Bawah */}
            {(() => {
              const storeProducts = getCombinedStoreProducts(activeStore, extraProducts);
              const isJasa = isUmkmJasa(activeStore);
              const onlineStoreInfo = activeStore.tautanTokoOnline
                ? parseStoreLink(activeStore.tautanTokoOnline)
                : null;

              // Item yang dipilih pembeli; bila belum ada yang dipilih, default produk pertama qty 1 saat klik WA
              const explicitlySelected = storeProducts
                .map((prod, idx) => ({
                  nama: prod.nama || activeStore.namaUmkm,
                  harga: prod.harga || '',
                  satuanHarga: prod.satuanHarga || '',
                  qty: orderQuantities[idx] || 0,
                }))
                .filter((x) => x.qty > 0);

              const effectiveOrderItems =
                explicitlySelected.length > 0
                  ? explicitlySelected
                  : storeProducts.length > 0
                  ? [
                      {
                        nama: storeProducts[0].nama || activeStore.namaUmkm,
                        harga: storeProducts[0].harga || '',
                        satuanHarga: storeProducts[0].satuanHarga || '',
                        qty: 1,
                      },
                    ]
                  : [];

              const selectedTotalCount = explicitlySelected.reduce((sum, x) => sum + x.qty, 0);
              const effectiveTotalCount = effectiveOrderItems.reduce((sum, x) => sum + x.qty, 0);
              const allEffectiveHari =
                effectiveOrderItems.length > 0 &&
                effectiveOrderItems.every((x) => isSatuanHari(x.satuanHarga));
              const allSelectedHari =
                explicitlySelected.length > 0 &&
                explicitlySelected.every((x) => isSatuanHari(x.satuanHarga));

              let allExactPrice = effectiveOrderItems.length > 0;
              let estimatedTotal = 0;
              for (const line of effectiveOrderItems) {
                const unit = parseHarga(line.harga);
                if (unit === null) {
                  allExactPrice = false;
                } else {
                  estimatedTotal += unit * line.qty;
                }
              }

              const normalizedCatLower = normalizeJenisProdukLabel(
                activeStore.jenisProduk
              ).toLowerCase();
              const isKuliner = normalizedCatLower.includes('kuliner');
              const buyerNotePlaceholder = isJasa
                ? 'Contoh: Pakai tgl 28 Des jam 08.00, jemput di Perumnas Simalingkar'
                : isKuliner
                ? 'Contoh: Sambal dipisah, tidak pedas'
                : 'Contoh: Ukuran L / warna hitam / catatan lainnya';

              const waOrderUrl = buildUmkmWhatsAppOrderUrl({
                store: activeStore,
                orderItems: effectiveOrderItems,
                deliveryMethod,
                requestShareLocation: requestShareLoc,
                catatanPembeli: buyerNote,
              });

              return (
                <>
                  {/* Body Modal Scrollable: Info Ringkas Toko -> Foto & Daftar Produk -> Pilihan Metode & Catatan -> Kotak Peringatan */}
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-4 bg-white">
                    {/* Info Ringkas Pemilik, Alamat & Tautan Toko Online */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                      <div className="space-y-0.5 min-w-0">
                        <p className="truncate">
                          Pemilik: <strong className="text-slate-900">{activeStore.namaPemilik}</strong>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="tabular-nums font-semibold text-slate-700">
                            {Math.max(getUmkmTotalProductCount(activeStore), storeProducts.length)}{' '}
                            {isJasa ? 'Layanan' : 'Produk'}
                          </span>
                        </p>
                        <p className="flex items-start gap-1 text-slate-500">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>
                            {activeStore.alamatLengkap}
                            {activeStore.alamatLengkap ? ', ' : ''}
                            {activeStore.lingkungan}
                          </span>
                        </p>
                      </div>

                      {onlineStoreInfo && (
                        <a
                          href={onlineStoreInfo.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold hover:underline shrink-0 self-start sm:self-center"
                          style={{ color: onlineStoreInfo.color }}
                        >
                          <StoreLinkIcon iconType={onlineStoreInfo.iconType} className="w-4 h-4 shrink-0" />
                          <span>{onlineStoreInfo.label}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>

                    {isLoadingExtraProducts && (
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F766E]" />
                        <span>Memuat seluruh produk toko...</span>
                      </div>
                    )}

                    {/* a) Foto & Daftar Produk */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          {isJasa ? 'Pilih Layanan' : 'Pilih Produk'}
                        </h3>
                        <span className="text-[11px] text-slate-400">
                          Ketuk foto untuk memperbesar
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {storeProducts.map((prod, index) => {
                          const formattedPrice = formatHargaProduk(prod.harga, prod.satuanHarga);
                          const unitNumeric = parseHarga(prod.harga);
                          const qty = orderQuantities[index] || 0;
                          const prodIsHari = isSatuanHari(prod.satuanHarga);
                          const prodCat = prod.jenisProduk
                            ? normalizeJenisProdukLabel(prod.jenisProduk)
                            : '';

                          return (
                            <div
                              key={`${activeStore.id}_prod_${prod.id || index}`}
                              className={`rounded-xl border p-3 bg-white flex flex-col justify-between gap-3 transition-colors ${
                                qty > 0
                                  ? 'border-[#0F766E] ring-1 ring-[#0F766E]/20 bg-teal-50/20'
                                  : 'border-slate-200'
                              }`}
                            >
                              <div className="flex items-start gap-3">
                                {/* Foto Produk Proporsional & Utuh (klik untuk lightbox) */}
                                {prod.fotoUrl ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({
                                        url: prod.fotoUrl,
                                        caption: `${activeStore.namaUmkm} · ${prod.nama}`,
                                      })
                                    }
                                    aria-label={`Perbesar foto ${prod.nama}`}
                                    className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                                  >
                                    <img
                                      src={prod.fotoUrl}
                                      alt={prod.nama}
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                                    />
                                  </button>
                                ) : (
                                  <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-lg bg-slate-100 border border-slate-200 flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                                    <Store className="w-6 h-6 opacity-60" />
                                  </div>
                                )}

                                {/* Detail Nama, Kategori/Halal & Harga Produk */}
                                <div className="min-w-0 flex-1 space-y-1">
                                  {(() => {
                                    const showProdHalal =
                                      prod.fromSubcollection &&
                                      isKulinerCategory(prod.jenisProduk || activeStore.jenisProduk) &&
                                      (prod.statusHalal === 'halal' || prod.statusHalal === 'non_halal');
                                    if (!prodCat && !showProdHalal) return null;
                                    return (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {prodCat && (
                                          <span className="text-[11px] font-medium text-[#0F766E]">
                                            {prodCat}
                                          </span>
                                        )}
                                        {showProdHalal && prod.statusHalal === 'halal' && (
                                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                                            <Check className="w-2.5 h-2.5 shrink-0" />
                                            <span>Halal</span>
                                          </span>
                                        )}
                                        {showProdHalal && prod.statusHalal === 'non_halal' && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                                            Non-Halal
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })()}

                                  <h4 className="text-sm font-bold text-slate-900 leading-snug break-words">
                                    {prod.nama}
                                  </h4>

                                  {formattedPrice ? (
                                    <p className="text-sm font-bold text-[#0F766E] tabular-nums">
                                      {formattedPrice}
                                    </p>
                                  ) : (
                                    <p className="text-xs text-slate-500">
                                      Harga sesuai konfirmasi
                                    </p>
                                  )}

                                  {(() => {
                                    const bahanText = (prod.bahanBaku || '').trim();
                                    const descText = (prod.deskripsiProduk || '').trim();
                                    if (!bahanText && !descText) return null;
                                    const detailMeta = getProductDetailFieldMeta(
                                      prod.jenisProduk || activeStore.jenisProduk
                                    );
                                    const descKey = `${activeStore.id}_${prod.id || index}`;
                                    const isExpanded = Boolean(expandedDescKeys[descKey]);
                                    const isLongDesc =
                                      descText.length > 75 || descText.includes('\n');

                                    return (
                                      <div className="pt-1 space-y-1">
                                        {bahanText && (
                                          <p className="text-xs text-slate-600 leading-snug break-words">
                                            <span className="font-semibold text-slate-700">
                                              {detailMeta.bahanDisplayPrefix}
                                            </span>{' '}
                                            {bahanText}
                                          </p>
                                        )}
                                        {descText && (
                                          <div className="space-y-0.5">
                                            <p
                                              className={`text-xs text-slate-500 leading-relaxed whitespace-pre-line break-words ${
                                                isExpanded ? '' : 'line-clamp-2'
                                              }`}
                                            >
                                              {descText}
                                            </p>
                                            {isLongDesc && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setExpandedDescKeys((prev) => ({
                                                    ...prev,
                                                    [descKey]: !prev[descKey],
                                                  }))
                                                }
                                                className="text-[11px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
                                              >
                                                {isExpanded ? 'Tutup' : 'Selengkapnya'}
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>

                              {/* Pengatur Jumlah Pesanan (- / qty / +) */}
                              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                <div className="text-xs text-slate-500">
                                  {qty > 0 && unitNumeric !== null ? (
                                    <span className="font-semibold text-slate-800 tabular-nums">
                                      Subtotal: Rp {(unitNumeric * qty).toLocaleString('id-ID')}
                                    </span>
                                  ) : (
                                    <span>
                                      {prodIsHari
                                        ? 'Jumlah (hari)'
                                        : isJasa
                                        ? 'Jumlah (x)'
                                        : 'Jumlah'}
                                    </span>
                                  )}
                                </div>

                                <div className="inline-flex items-center gap-1.5 bg-slate-100 rounded-xl p-1">
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustQty(index, -1)}
                                    disabled={qty <= 0}
                                    aria-label={`Kurangi jumlah ${prod.nama}`}
                                    className="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:border-slate-300 disabled:opacity-40 text-slate-700 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span
                                    className={`${
                                      prodIsHari ? 'min-w-[52px] px-1' : 'min-w-[28px]'
                                    } text-center text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap`}
                                  >
                                    {prodIsHari ? `${qty} hari` : qty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustQty(index, 1)}
                                    aria-label={`Tambah jumlah ${prod.nama}`}
                                    className="w-8 h-8 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* b) Pilihan Metode Pengambilan / Layanan + Kolom Catatan Pembeli */}
                    <div className="rounded-xl border border-slate-200 bg-[#FAF8F5] p-3.5 sm:p-4 space-y-3">
                      <div className="space-y-2">
                        <span className="block text-xs font-bold text-slate-700">
                          {isJasa ? 'Metode Layanan' : 'Cara Pengambilan'}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDeliveryMethod('pickup')}
                            aria-pressed={deliveryMethod === 'pickup'}
                            className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                              deliveryMethod === 'pickup'
                                ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-[#0F766E]'
                            }`}
                          >
                            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                            <span>{isJasa ? 'Datang ke Lokasi' : 'Ambil Sendiri di Toko'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeliveryMethod('delivery')}
                            aria-pressed={deliveryMethod === 'delivery'}
                            className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                              deliveryMethod === 'delivery'
                                ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-[#0F766E]'
                            }`}
                          >
                            <Truck className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {isJasa ? 'Layanan Panggilan / Penjemputan' : 'Minta Diantar'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {deliveryMethod === 'pickup' ? (
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={requestShareLoc}
                            onChange={(e) => setRequestShareLoc(e.target.checked)}
                            className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer shrink-0"
                          />
                          <span className="font-medium">
                            {isJasa
                              ? 'Minta Share Lokasi (Google Maps)'
                              : 'Minta Share Lokasi (Google Maps) Toko'}
                          </span>
                        </label>
                      ) : (
                        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span className="leading-snug">
                            {isJasa
                              ? 'Biaya transportasi/kunjungan menyesuaikan kesepakatan dengan penyedia jasa'
                              : 'Catatan: Biaya pengiriman (ongkir) sepenuhnya dibebankan kepada Pembeli sesuai kesepakatan dengan penjual.'}
                          </span>
                        </div>
                      )}

                      {/* Catatan untuk Penjual / Penyedia Jasa (Opsional) */}
                      <div className="space-y-1">
                        <label
                          htmlFor="umkm-buyer-note"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Catatan untuk {isJasa ? 'Penyedia Jasa' : 'Penjual'}{' '}
                          <span className="font-normal text-slate-400">(Opsional)</span>
                        </label>
                        <input
                          id="umkm-buyer-note"
                          type="text"
                          value={buyerNote}
                          onChange={(e) => setBuyerNote(e.target.value)}
                          placeholder={buyerNotePlaceholder}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E]"
                        />
                      </div>
                    </div>

                    {/* c) Kotak Peringatan Transaksi & Sanksi Pidana (Ikut Ter-scroll di dalam Body Modal) */}
                    <UmkmTransactionWarning />
                  </div>

                  {/* Footer Bawah Modal Tipis (shrink-0): Hanya Total / Estimasi + Tombol WhatsApp */}
                  <div className="shrink-0 border-t border-slate-200 bg-white px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-500 truncate tabular-nums">
                          {selectedTotalCount > 0
                            ? `${
                                allSelectedHari
                                  ? `${selectedTotalCount} hari`
                                  : isJasa
                                  ? `${selectedTotalCount}x layanan`
                                  : `${selectedTotalCount} item`
                              } · `
                            : ''}
                          {isJasa ? 'Estimasi Biaya' : 'Taksiran Total'}
                          {!isJasa && deliveryMethod === 'delivery' ? ' (belum ongkir)' : ''}
                        </p>
                        <p className="font-display text-sm sm:text-lg font-extrabold text-slate-900 tabular-nums truncate">
                          {allExactPrice && estimatedTotal > 0
                            ? `Rp ${estimatedTotal.toLocaleString('id-ID')}`
                            : isJasa
                            ? 'Sesuai konfirmasi'
                            : 'Sesuai konfirmasi'}
                        </p>
                      </div>

                      {waOrderUrl ? (
                        <a
                          href={waOrderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            handleTrackWaOrder(
                              allExactPrice && estimatedTotal > 0 ? estimatedTotal : 0
                            )
                          }
                          className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1fb657] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0 fill-current" />
                          <span>
                            {isJasa ? 'Pesan Jasa via WA' : 'Pesan via WhatsApp'}
                            {effectiveTotalCount > 0
                              ? allEffectiveHari
                                ? ` (${effectiveTotalCount} hari)`
                                : isJasa
                                ? ` (${effectiveTotalCount}x)`
                                : ` (${effectiveTotalCount})`
                              : ''}
                          </span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-500 font-medium shrink-0">
                          WA belum tersedia
                        </span>
                      )}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Lightbox Pratinjau Foto */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl overflow-hidden space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                {lightboxImage.caption}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                aria-label="Tutup pratinjau"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 rounded-xl">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.caption}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="max-w-full h-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
