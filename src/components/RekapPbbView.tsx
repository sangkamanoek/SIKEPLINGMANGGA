import React, { useState, useMemo, useEffect, useRef } from 'react';
import { printOfficialDocument } from '../utils/printHelper';
import {
  FileSpreadsheet,
  Building2,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Search,
  Filter,
  Download,
  Upload,
  BarChart3,
  Coins,
  RefreshCw,
  Printer,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Info,
  Check,
  ChevronRight,
  Plus,
  Edit3,
  Trash2,
  UserPlus,
  Save,
  X,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CreditCard,
  User,
  Users,
  Target,
  MapPin,
  Calendar,
  Eye,
  Lock,
  Copy,
  Share2,
  ArrowRightLeft,
  Bell,
} from 'lucide-react';
import { INITIAL_PBB_SUMMARY, SAMPLE_SPPT_ITEMS, SpptPbbItem } from '../data/pbbSampleData';
import {
  PbbPindahNotifItem,
  savePbbPindahNotif,
  subscribePbbPindahNotifs,
  markPbbPindahNotifRead,
  markAllPbbPindahNotifsRead,
  isPbbPindahNotifUnreadForAccount,
} from '../lib/pbbMoveNotifService';
import { parsePbbCsv } from '../utils/pbbParser';
import { UserAccount } from '../types';
import { DuplicateCheckBadge } from './DuplicateCheckBadge';
import { checkNopDuplicate } from '../lib/duplicateCheckService';
import { ComponentLoader } from './ComponentLoader';

// Lazy load heavy chart view (which pulls in all Recharts components)
const PbbTrendCharts = React.lazy(() =>
  import('./PbbTrendCharts').then((m) => ({ default: m.PbbTrendCharts }))
);
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Cell,
} from 'recharts';
import { LollipopBarShape } from './LollipopBarShape';
import {
  getCurrentWibYear,
  getSelectablePbbYears,
  getEffectivePbbStatus,
  isEffectivePbbBermasalah,
  getEffectivePbbJumlahBayar,
  getEffectivePbbTglBayar,
  buildPbbAnnualStatusUpdate,
  updatePbbStatusForYearInFirestore,
  getLocalSpptForYear,
  saveLocalSpptForYear,
  savePbbSpptToFirestore,
  batchSavePbbSpptToFirestore,
  deletePbbSpptFromFirestore,
  subscribePbbSpptFromFirestore,
  fetchPbbSpptFromFirestore,
  smartMergeSpptItems,
  wipeAllPbbSpptEverywhere,
  formatNop,
  stripNonDigits,
  computePbbOverview,
  formatRekapPbbWaText,
  subscribePbbSummary,
  getCachedPbbOverview,
  subscribePbbSpptForLingkungan,
  KelurahanPbbOverview,
  deduplicateSpptItems,
} from '../lib/pbbService';
import { RekapCapaianPbb24Lingkungan } from './RekapCapaianPbb24Lingkungan';
import { RekapNopBermasalahView } from './RekapNopBermasalahView';


interface RekapPbbViewProps {
  activeAccount?: UserAccount | null;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const RekapPbbView: React.FC<RekapPbbViewProps> = ({ activeAccount, onShowToast }) => {
  const isKepling = activeAccount?.role === 'kepling';
  const keplingLingkunganNum = isKepling ? (activeAccount.nomorLingkungan || 1) : undefined;
  const [isAksiOpen, setIsAksiOpen] = useState(false);
  const aksiMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (aksiMenuRef.current && !aksiMenuRef.current.contains(e.target as Node)) {
        setIsAksiOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Check authorization for Edit & Add WP & Status change (Only Super Admin and Kasi Pemerintahan; Kepling is read-only)
  const canManageWp =
    activeAccount?.role === 'super_admin' ||
    activeAccount?.role === 'kasi_pemerintahan' ||
    (!activeAccount && process.env.NODE_ENV !== 'production');

  // Allow Kepala Lingkungan (Kepling) to edit SPPT details and move NOP to correct Lingkungan
  const canEditWp = canManageWp || isKepling;

  // Year State (otomatis mengikuti tahun berjalan zona waktu WIB / Asia/Jakarta)
  const currentWibYear = useMemo(() => getCurrentWibYear(), []);
  const selectableYears = useMemo(() => getSelectablePbbYears(currentWibYear), [currentWibYear]);
  const [selectedYear, setSelectedYear] = useState<number>(() => getCurrentWibYear());

  const [isSyncingFirestore, setIsSyncingFirestore] = useState<boolean>(false);

  // State for search and filters
  const [selectedLingkungan, setSelectedLingkungan] = useState<string>(() => {
    if (activeAccount?.role === 'kepling' && activeAccount?.nomorLingkungan) {
      return String(activeAccount.nomorLingkungan);
    }
    return 'all';
  });

  // Ensure kepling is strictly locked to their own lingkungan
  useEffect(() => {
    if (isKepling && keplingLingkunganNum) {
      if (selectedLingkungan !== String(keplingLingkunganNum)) {
        setSelectedLingkungan(String(keplingLingkunganNum));
      }
    }
  }, [isKepling, keplingLingkunganNum, selectedLingkungan]);

  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  const [selectedNopClassification, setSelectedNopClassification] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'lingkungan' | 'persentase' | 'target' | 'wp_lunas_pct' | 'wp_lunas_qty'>('persentase');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [activeSubTab, setActiveTab] = useState<'rekap_lingkungan' | 'grafik_tren' | 'detail_sppt' | 'rekap_bermasalah' | 'import_csv'>(() => {
    if (activeAccount?.role === 'kepling') {
      return 'detail_sppt';
    }
    return 'rekap_lingkungan';
  });

  // Ensure read-only users cannot access import_csv tab
  useEffect(() => {
    if (!canManageWp && activeSubTab === 'import_csv') {
      setActiveTab('detail_sppt');
    }
  }, [canManageWp, activeSubTab]);

  // Custom SPPT item list state with LocalStorage persistence & Firebase sync
  const [spptList, setSpptList] = useState<SpptPbbItem[]>(() => {
    return deduplicateSpptItems(getLocalSpptForYear(selectedYear));
  });
  const [summaryOverview, setSummaryOverview] = useState<KelurahanPbbOverview>(() => getCachedPbbOverview(selectedYear));
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [copiedPbbWa, setCopiedPbbWa] = useState<boolean>(false);

  const [pbbMoveNotifs, setPbbMoveNotifs] = useState<PbbPindahNotifItem[]>([]);

  useEffect(() => {
    const unsubSummary = subscribePbbSummary(selectedYear, (ov) => {
      if (ov && ov.totalWp > 0) setSummaryOverview(ov);
    });
    return () => unsubSummary();
  }, [selectedYear]);

  useEffect(() => {
    const unsubMoveNotifs = subscribePbbPindahNotifs((items) => {
      setPbbMoveNotifs(Array.isArray(items) ? items : []);
    });
    return () => unsubMoveNotifs();
  }, []);

  const unreadMoveNotifs = useMemo(() => {
    return pbbMoveNotifs.filter((n) =>
      isPbbPindahNotifUnreadForAccount(n, activeAccount)
    );
  }, [pbbMoveNotifs, activeAccount]);

  // Compute live 24-Lingkungan PBB overview for official WA reporting
  const livePbbOverview = useMemo(() => {
    if (spptList.length > 0 && !isKepling) {
      return computePbbOverview(spptList, selectedYear);
    }
    return summaryOverview;
  }, [spptList, selectedYear, summaryOverview, isKepling]);

  // Scoped SPPT List strictly for Kepling's own environment
  const scopedSpptList = useMemo(() => {
    if (isKepling && keplingLingkunganNum) {
      return spptList.filter((item) => Number(item.lingkungan) === keplingLingkunganNum);
    }
    return spptList;
  }, [spptList, isKepling, keplingLingkunganNum]);

  // Handler Salin Rekap PBB WA
  const handleCopyPbbWa = () => {
    if (isKepling) return;
    try {
      const text = formatRekapPbbWaText(livePbbOverview, selectedYear);
      navigator.clipboard.writeText(text);
      setCopiedPbbWa(true);
      notify('Teks Rekap Capaian PBB 24 Lingkungan berhasil disalin ke clipboard! Siap kirim ke WhatsApp.', 'success');
      setTimeout(() => setCopiedPbbWa(false), 3000);
    } catch (err) {
      console.error(err);
      notify('Gagal menyalin rekap PBB ke clipboard.', 'error');
    }
  };

  // Tracks the last downloaded/synced state from Firestore
  const lastFirestoreItemsRef = React.useRef<SpptPbbItem[]>([]);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`sikepling_pbb_last_sync_time_${selectedYear}`) || null;
    } catch {
      return null;
    }
  });

  // Calculate unsynced items by cross-referencing spptList (local) and lastFirestoreItemsRef (server)
  const unsyncedItems = useMemo(() => {
    const firestoreMap = new Map<string, SpptPbbItem>();
    lastFirestoreItemsRef.current.forEach(item => {
      if (item && item.id) firestoreMap.set(item.id, item);
    });

    return spptList.filter(item => {
      const match = firestoreMap.get(item.id);
      if (!match) return true; // Added locally, not on server
      return (
        getEffectivePbbStatus(match, selectedYear) !== getEffectivePbbStatus(item, selectedYear) ||
        match.namaWp !== item.namaWp ||
        match.lingkungan !== item.lingkungan ||
        isEffectivePbbBermasalah(match, selectedYear) !== isEffectivePbbBermasalah(item, selectedYear) ||
        (match.masalahNote || '') !== (item.masalahNote || '')
      ); // Modified locally, not synced
    });
  }, [spptList, selectedYear, lastFirestoreItemsRef.current]);

  // Toast notification trigger for unsynced data
  const prevUnsyncedCountRef = React.useRef<number>(0);
  useEffect(() => {
    const currentCount = unsyncedItems.length;
    if (currentCount > 0 && prevUnsyncedCountRef.current === 0) {
      notify(`Ditemukan ${currentCount} data PBB lokal yang belum tersinkronisasi ke Firestore. Hubungkan ke internet dan ketuk tombol sinkronisasi!`, 'info');
    }
    prevUnsyncedCountRef.current = currentCount;
  }, [unsyncedItems.length]);

  // Subscribe to Firebase Firestore & Server Buffer real-time updates for active year
  useEffect(() => {
    let unsubscribe: () => void = () => {};

    if (isKepling && keplingLingkunganNum) {
      // Kepling on mobile: load only their own lingkungan (~800 items instead of 22,585 items)
      unsubscribe = subscribePbbSpptForLingkungan(selectedYear, keplingLingkunganNum, (items) => {
        if (Array.isArray(items)) {
          lastFirestoreItemsRef.current = items;
          setSpptList(prev => {
            if (!prev || prev.length === 0) return items;
            return smartMergeSpptItems(items, prev, false);
          });
          const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          setLastSyncTime(nowStr);
        }
      });
    } else {
      // Super Admin or Kasi Pem: single subscription (no duplicate parallel getDocsFromServer)
      unsubscribe = subscribePbbSpptFromFirestore(selectedYear, (items) => {
        if (Array.isArray(items)) {
          lastFirestoreItemsRef.current = items;
          setSpptList(prev => {
            if (!prev || prev.length === 0) return items;
            return smartMergeSpptItems(items, prev, false);
          });
          const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          setLastSyncTime(nowStr);
          try {
            localStorage.setItem(`sikepling_pbb_last_sync_time_${selectedYear}`, nowStr);
          } catch {}
        }
      });
    }

    const handleWipedEvent = () => {
      setSpptList([]);
      lastFirestoreItemsRef.current = [];
    };
    window.addEventListener('pbb-wiped-all', handleWipedEvent);

    return () => {
      unsubscribe();
      window.removeEventListener('pbb-wiped-all', handleWipedEvent);
    };
  }, [selectedYear, isKepling, keplingLingkunganNum]);

  // Sync state changes to localStorage for active year
  useEffect(() => {
    if (spptList && spptList.length > 0) {
      saveLocalSpptForYear(spptList, selectedYear);
    }
  }, [spptList, selectedYear]);

  // Manual Full Sync handler (reconciles server buffer, Firestore, and client state)
  const handleManualSync = async (forceCloud: boolean = false) => {
    setIsSyncing(true);
    try {
      if (forceCloud) {
        if (!window.confirm("⚠️ TINDAKAN TEGAS: Gunakan data dari Cloud (Firebase) dan TIMPA data di HP/Laptop ini? Perubahan lokal yang belum tersimpan akan DIHAPUS. Lanjutkan?")) {
          setIsSyncing(false);
          return;
        }
      }

      // 1. Ambil data ter-update secara online dari Firestore/Server terlebih dahulu
      const onlineItems = await fetchPbbSpptFromFirestore(selectedYear);
      const onlineArray = Array.isArray(onlineItems) ? onlineItems : [];

      if (forceCloud) {
        // Abaikan data lokal, gunakan online murni
        const effectiveList = isKepling && keplingLingkunganNum
          ? onlineArray.filter((item) => Number(item.lingkungan) === keplingLingkunganNum)
          : onlineArray;
        setSpptList(effectiveList);
        lastFirestoreItemsRef.current = effectiveList;
        saveLocalSpptForYear(effectiveList, selectedYear);
        notify(`Pemulihan Data Cloud Berhasil! Data PBB Tahun ${selectedYear} di perangkat ini kini 100% identik dengan Firestore.`, 'success');
      } else {
        // 2. Gabungkan secara cerdas:
        // Gunakan onlineArray sebagai base dan spptList (lokal) sebagai updates dengan perbandingan timestamp.
        // Dengan cara ini, jika ada NOP yang baru dipindahkan lingkungannya di layar, perubahannya TIDAK AKAN tertimpa data lama server!
        const mergedList = smartMergeSpptItems(onlineArray, spptList, false); 

        // 3. Simpan hasil penggabungan aman ke server & Firestore
        await batchSavePbbSpptToFirestore(mergedList, selectedYear);
        
        // 4. Perbarui state lokal & reference
        setSpptList(mergedList);
        lastFirestoreItemsRef.current = mergedList;
        saveLocalSpptForYear(mergedList, selectedYear);

        const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        setLastSyncTime(nowStr);
        try {
          localStorage.setItem(`sikepling_pbb_last_sync_time_${selectedYear}`, nowStr);
        } catch {}

        notify(`Sinkronisasi Berhasil! Seluruh perubahan pemindahan lingkungan telah tersimpan permanen di Cloud Firestore.`, 'success');
      }
    } catch (err) {
      console.error('Error during manual sync:', err);
      notify('Gagal sinkronisasi data PBB', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // Clear all PBB data handler
  const handleWipeAllPbb = async () => {
    if (!window.confirm('PERINGATAN: Apakah Anda yakin ingin MENGHAPUS SEMUA data entri SPPT PBB di aplikasi dan Firestore? Data akan dikosongkan untuk persiapan impor CSV baru.')) {
      return;
    }
    setIsSyncing(true);
    try {
      const res = await wipeAllPbbSpptEverywhere();
      setSpptList([]);
      notify(res.message, res.success ? 'success' : 'error');
    } catch (err: any) {
      notify(err?.message || 'Gagal menghapus data PBB', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // Handle Year Change
  const handleYearChange = (newYear: number) => {
    setSelectedYear(newYear);
    try {
      localStorage.setItem('sikepling_pbb_selected_year', String(newYear));
    } catch {
      // ignore
    }
    const loaded = getLocalSpptForYear(newYear);
    setSpptList(loaded);
    notify(`Beralih ke data PBB-P2 Tahun Pajak ${newYear}`, 'info');
  };

  const [rawCsvInput, setRawCsvInput] = useState<string>('');
  const [importMode, setImportMode] = useState<'master' | 'sync_status' | 'move_lingkungan'>('master');
  const [targetMoveLingkungan, setTargetMoveLingkungan] = useState<number>(1);
  const [parseSuccessMsg, setParseSuccessMsg] = useState<string | null>(null);

  // States for upload mapping wizard
  const [parsedItems, setParsedItems] = useState<any[]>([]);
  const [mappingPreviewActive, setMappingPreviewActive] = useState<boolean>(false);

  const handleParseCsvData = async () => {
    if (!rawCsvInput.trim()) return;

    const lines = rawCsvInput.split(/\r?\n/).filter(line => line.trim());
    const results: any[] = [];
    
    if (importMode === 'master') {
      // Handles both 8 columns (with Lingkungan) and 7 columns (with Year, mapping to Lingkungan 0)
      lines.forEach((line, index) => {
        // Smart delimiter detection: if tab is present, use tab (Excel paste). 
        // Otherwise use comma, but handle names with commas correctly if they are tab-separated.
        const delimiter = line.includes('\t') ? '\t' : ',';
        const parts = line.split(delimiter).map(p => p.trim().replace(/^"(.*)"$/, '$1'));
        
        if (parts.length >= 7) {
          const nopRaw = stripNonDigits(parts[1]);
          if (nopRaw.length < 5) return;
          
          // Detect if column index 2 is a Year (like 2026) instead of Buku (like "IV, V")
          const col2 = parts[2] || '';
          const isYear = /^(202\d)$/.test(col2);
          
          const pbbVal = parseInt(parts[5].replace(/[^0-9]/g, ''), 10) || 0;
          const statusStr = parts[6] || 'Belum Bayar';
          const isLunas = statusStr.toLowerCase().includes('sudah') || statusStr.toLowerCase().includes('lunas');
          const formattedNop = formatNop(nopRaw);

          // Smart Lingkungan Resolution:
          // 1. Column 8 if valid number
          let detectedLing = parseInt(parts[7], 10);

          // 2. Check if already exists in database
          if (!detectedLing || isNaN(detectedLing) || detectedLing <= 0) {
            const existing = spptList.find(i => stripNonDigits(i.nop) === nopRaw);
            if (existing && existing.lingkungan > 0) {
              detectedLing = existing.lingkungan;
            }
          }

          // 3. Infer from NOP block (e.g. .009.001- -> Block 001 is Lingkungan 1)
          if (!detectedLing || isNaN(detectedLing) || detectedLing <= 0) {
            const blockMatch = formattedNop.match(/\.009\.(\d{3})-/i);
            if (blockMatch) {
              const bNum = parseInt(blockMatch[1], 10);
              if (bNum >= 1 && bNum <= 24) {
                detectedLing = bNum;
              }
            }
          }

          results.push({
            id: `pbb_${selectedYear}_${nopRaw}`,
            no: index + 1,
            nop: formattedNop,
            buku: isYear ? 'I, II, III' : (parts[2] || 'I, II, III'),
            namaWp: parts[3].toUpperCase(),
            alamatOp: parts[4].toUpperCase(),
            pbbTerutang: pbbVal,
            jumlahBayar: isLunas ? pbbVal : 0,
            status: isLunas ? 'Sudah Bayar' : 'Belum Bayar',
            lingkungan: detectedLing || 0,
            tahun: selectedYear,
            updatedAt: new Date().toISOString()
          });
        }
      });
      setParsedItems(results);
      setMappingPreviewActive(true);
    } else if (importMode === 'sync_status') {
      // Flexible NOP detection for payment status sync
      lines.forEach(line => {
        const delimiter = line.includes('\t') ? '\t' : ',';
        const parts = line.split(delimiter).map(p => p.trim());
        let detectedNop = '';
        
        // Find something that looks like an NOP
        for (const part of parts) {
          const clean = stripNonDigits(part);
          if (clean.length >= 18) {
            detectedNop = formatNop(clean);
            break;
          }
        }

        if (detectedNop) {
          const cleanNop = stripNonDigits(detectedNop);
          // Look for existing item in master
          const existing = spptList.find(i => stripNonDigits(i.nop) === cleanNop);
          
          let lingVal = existing?.lingkungan || 0;
          if (!lingVal || lingVal <= 0) {
            const blockMatch = detectedNop.match(/\.009\.(\d{3})-/i);
            if (blockMatch) {
              const bNum = parseInt(blockMatch[1], 10);
              if (bNum >= 1 && bNum <= 24) lingVal = bNum;
            }
          }

          results.push({
            id: existing?.id || `pbb_${selectedYear}_${cleanNop}`,
            no: existing?.no || 0,
            nop: detectedNop,
            buku: existing?.buku || 'IV, V',
            namaWp: existing?.namaWp || parts.find(p => p.length > 3 && !p.includes('.'))?.toUpperCase() || 'NOP BARU (BELUM DIEDIT)',
            alamatOp: existing?.alamatOp || 'KELURAHAN MANGGA',
            pbbTerutang: existing?.pbbTerutang || 0,
            status: 'Sudah Bayar',
            mappingSource: existing ? 'Master SPPT' : (lingVal > 0 ? `Blok Lingk ${lingVal}` : 'Manual'),
            lingkungan: lingVal,
            tahun: selectedYear,
            updatedAt: new Date().toISOString()
          });
        }
      });
      setParsedItems(results);
      setMappingPreviewActive(true);
    }
 else if (importMode === 'move_lingkungan') {
      // Mode 3: Mass move environment for a list of NOPs
      lines.forEach(line => {
        const delimiter = line.includes('\t') ? '\t' : ',';
        const parts = line.split(delimiter).map(p => p.trim());
        // Since it's move_lingkungan, we usually expect just the NOP, 
        // but it might be a full line copy-pasted. We take the first NOP found.
        let targetNopRaw = '';
        for (const p of parts) {
          const clean = stripNonDigits(p);
          if (clean.length >= 10) {
            targetNopRaw = clean;
            break;
          }
        }

        if (targetNopRaw) {
          const formattedNop = formatNop(targetNopRaw);
          const existing = spptList.find(i => stripNonDigits(i.nop) === targetNopRaw);
          
          results.push({
            id: existing?.id || `pbb_${selectedYear}_${targetNopRaw}`,
            no: existing?.no || 0,
            nop: formattedNop,
            buku: existing?.buku || 'IV, V',
            namaWp: existing?.namaWp || 'NOP BARU (BELUM ADA DI MASTER)',
            alamatOp: existing?.alamatOp || '-',
            pbbTerutang: existing?.pbbTerutang || 0,
            status: existing?.status || 'Belum Bayar',
            mappingSource: existing ? 'Master SPPT' : 'NOP Baru (Tidak Ada di Master)',
            lingkungan: existing ? targetMoveLingkungan : 0, // Jika tidak ada di database, otomatis Lingkungan 0
            tahun: selectedYear,
            updatedAt: new Date().toISOString()
          });
        }
      });
      setParsedItems(results);
      setMappingPreviewActive(true);
    }
  };

  // Modal State for Add/Edit WP
  const [isWpModalOpen, setIsWpModalOpen] = useState<boolean>(false);
  const [editingWpItem, setEditingWpItem] = useState<SpptPbbItem | null>(null);

  // Dedicated Pindah Lingkungan Modal State
  const [isPindahLingkunganModalOpen, setIsPindahLingkunganModalOpen] = useState<boolean>(false);
  const [pindahTargetItem, setPindahTargetItem] = useState<SpptPbbItem | null>(null);
  const [targetLingkunganNum, setTargetLingkunganNum] = useState<number>(1);

  const handleOpenPindahLingkunganModal = (item: SpptPbbItem) => {
    setPindahTargetItem(item);
    setTargetLingkunganNum(item.lingkungan > 0 ? item.lingkungan : (activeAccount?.nomorLingkungan || 1));
    setIsPindahLingkunganModalOpen(true);
  };

  const handleSavePindahLingkungan = () => {
    if (!pindahTargetItem) return;
    const dariLingkungan = Number(pindahTargetItem.lingkungan) || 0;
    const keLingkungan = Number(targetLingkunganNum) || 0;

    const updatedItem: SpptPbbItem = {
      ...pindahTargetItem,
      lingkungan: keLingkungan,
      updatedAt: new Date().toISOString(),
    };
    setSpptList((prev) =>
      prev.map((i) => (i.id === pindahTargetItem.id ? updatedItem : i))
    );
    savePbbSpptToFirestore(updatedItem, selectedYear)
      .then(() => {
        if (isKepling && dariLingkungan !== keLingkungan && keLingkungan > 0) {
          savePbbPindahNotif({
            spptId: pindahTargetItem.id,
            nop: pindahTargetItem.nop,
            namaWp: pindahTargetItem.namaWp || '-',
            alamatOp: pindahTargetItem.alamatOp || '-',
            tahun: selectedYear,
            dariLingkungan,
            keLingkungan,
            dipindahOlehId: activeAccount?.id || 'kepling',
            dipindahOlehNama: activeAccount?.nama || 'Kepala Lingkungan',
            dipindahOlehRole: activeAccount?.role || 'kepling',
            readBy: activeAccount?.id ? [activeAccount.id] : [],
          }).catch((err: any) => {
            notify(`NOP dipindahkan, namun notifikasi gagal tersimpan: ${err?.message || 'Error'}`, 'error');
          });
          notify(
            `Berhasil memindahkan NOP ${pindahTargetItem.nop} (${pindahTargetItem.namaWp}) ke Lingkungan ${keLingkungan}! Notifikasi terkirim ke Kasi Pemerintahan, Super Admin, & Kepling Lingkungan ${keLingkungan}.`,
            'success'
          );
        } else {
          notify(
            `Berhasil memindahkan NOP ${pindahTargetItem.nop} (${pindahTargetItem.namaWp}) ke Lingkungan ${keLingkungan}!`,
            'success'
          );
        }
      })
      .catch((err: any) => {
        setSpptList((prev) =>
          prev.map((i) => (i.id === pindahTargetItem.id ? pindahTargetItem : i))
        );
        notify(`Gagal menyimpan perubahan ke Firestore: ${err?.message || 'Error'}`, 'error');
      });

    setIsPindahLingkunganModalOpen(false);
    setPindahTargetItem(null);
  };

  // Dedicated NOP Bermasalah Modal State (Kepling & quick problem reporting)
  const NOP_BERMASALAH_PRESET_OPTIONS = [
    'Objek Pajak Tidak Ditemukan',
    'WP Sudah Meninggal / Pindah',
    'Nama Berbeda dengan Sertifikat',
    'Alamat Tidak Jelas',
    'NOP Ganda',
    'Bangunan Sudah Runtuh/Dihapus',
    'Sengketa Lahan',
  ];
  const CUSTOM_MASALAH_OPTION = 'Ketik Masalah Lainnya (Tulis Manual)';

  const [isBermasalahModalOpen, setIsBermasalahModalOpen] = useState<boolean>(false);
  const [bermasalahTargetItem, setBermasalahTargetItem] = useState<SpptPbbItem | null>(null);
  const [selectedMasalahOption, setSelectedMasalahOption] = useState<string>('');
  const [customMasalahText, setCustomMasalahText] = useState<string>('');
  const [bermasalahModalError, setBermasalahModalError] = useState<string | null>(null);

  const handleOpenBermasalahModal = (item: SpptPbbItem) => {
    setBermasalahTargetItem(item);
    setBermasalahModalError(null);
    const existingNote = (item.masalahNote || '').trim();
    if (item.isBermasalah && existingNote) {
      if (NOP_BERMASALAH_PRESET_OPTIONS.includes(existingNote)) {
        setSelectedMasalahOption(existingNote);
        setCustomMasalahText('');
      } else if (
        existingNote === 'Dilaporkan bermasalah oleh Kepala Lingkungan' ||
        existingNote === 'Masalah Lainnya (Tulis di Keterangan)'
      ) {
        setSelectedMasalahOption(CUSTOM_MASALAH_OPTION);
        setCustomMasalahText('');
      } else {
        setSelectedMasalahOption(CUSTOM_MASALAH_OPTION);
        setCustomMasalahText(existingNote);
      }
    } else {
      setSelectedMasalahOption('');
      setCustomMasalahText('');
    }
    setIsBermasalahModalOpen(true);
  };

  const handleSaveBermasalahModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bermasalahTargetItem) return;

    if (!selectedMasalahOption) {
      setBermasalahModalError('Silakan pilih salah satu jenis masalah atau pilih "Ketik Masalah Lainnya".');
      return;
    }

    let finalNote = selectedMasalahOption;
    if (selectedMasalahOption === CUSTOM_MASALAH_OPTION) {
      if (!customMasalahText.trim()) {
        setBermasalahModalError('Silakan ketik detail masalah NOP pada kolom yang tersedia.');
        return;
      }
      finalNote = customMasalahText.trim();
    }

    const prevItem = bermasalahTargetItem;
    const { updatedItem: optimisticItem } = buildPbbAnnualStatusUpdate(
      prevItem,
      selectedYear,
      'Bermasalah',
      {
        masalahNote: finalNote,
        updatedBy: activeAccount?.nama || activeAccount?.id || '',
      }
    );
    setSpptList((prev) =>
      prev.map((i) => (i.id === prevItem.id ? optimisticItem : i))
    );
    updatePbbStatusForYearInFirestore(prevItem, selectedYear, 'Bermasalah', {
      masalahNote: finalNote,
      updatedBy: activeAccount?.nama || activeAccount?.id || '',
    })
      .then((savedItem) => {
        setSpptList((prev) =>
          prev.map((i) => (i.id === prevItem.id ? savedItem : i))
        );
        notify(
          `NOP ${prevItem.nop} (${prevItem.namaWp}) ditandai BERMASALAH: "${finalNote}" (berlaku lintas tahun).`,
          'info'
        );
      })
      .catch((err: any) => {
        setSpptList((prev) => prev.map((i) => (i.id === prevItem.id ? prevItem : i)));
        notify(`Gagal menyimpan status bermasalah ke Firestore: ${err?.message || 'Error'}`, 'error');
      });
    setIsBermasalahModalOpen(false);
    setBermasalahTargetItem(null);
  };

  const handleClearBermasalahFromModal = () => {
    if (!bermasalahTargetItem) return;
    const prevItem = bermasalahTargetItem;
    const preservedStatus =
      prevItem.riwayatStatus?.[String(selectedYear)] &&
      prevItem.riwayatStatus[String(selectedYear)] !== 'Bermasalah'
        ? (prevItem.riwayatStatus[String(selectedYear)] as 'Sudah Bayar' | 'Belum Bayar')
        : selectedYear === 2026 && (prevItem.status === 'Sudah Bayar' || prevItem.status === 'LUNAS')
        ? 'Sudah Bayar'
        : 'Belum Bayar';
    const preservedBayar = prevItem.riwayatBayar?.[String(selectedYear)];
    const { updatedItem: optimisticItem } = buildPbbAnnualStatusUpdate(
      prevItem,
      selectedYear,
      preservedStatus,
      {
        jumlahBayar:
          preservedStatus === 'Sudah Bayar'
            ? preservedBayar?.jumlahBayar ?? prevItem.jumlahBayar ?? prevItem.pbbTerutang
            : null,
        tglBayar:
          preservedStatus === 'Sudah Bayar'
            ? preservedBayar?.tglBayar ?? prevItem.tglBayar ?? null
            : null,
        updatedBy: activeAccount?.nama || activeAccount?.id || '',
      }
    );
    setSpptList((prev) =>
      prev.map((i) => (i.id === prevItem.id ? optimisticItem : i))
    );
    updatePbbStatusForYearInFirestore(prevItem, selectedYear, preservedStatus, {
      jumlahBayar:
        preservedStatus === 'Sudah Bayar'
          ? preservedBayar?.jumlahBayar ?? prevItem.jumlahBayar ?? prevItem.pbbTerutang
          : null,
      tglBayar:
        preservedStatus === 'Sudah Bayar'
          ? preservedBayar?.tglBayar ?? prevItem.tglBayar ?? null
          : null,
      updatedBy: activeAccount?.nama || activeAccount?.id || '',
    })
      .then((savedItem) => {
        setSpptList((prev) =>
          prev.map((i) => (i.id === prevItem.id ? savedItem : i))
        );
        notify(
          `Status bermasalah pada NOP ${prevItem.nop} (${prevItem.namaWp}) telah dicabut.`,
          'success'
        );
      })
      .catch((err: any) => {
        setSpptList((prev) => prev.map((i) => (i.id === prevItem.id ? prevItem : i)));
        notify(`Gagal mencabut status bermasalah di Firestore: ${err?.message || 'Error'}`, 'error');
      });
    setIsBermasalahModalOpen(false);
    setBermasalahTargetItem(null);
  };

  // Form Fields State
  const [formNop, setFormNop] = useState<string>('');
  const [formNamaWp, setFormNamaWp] = useState<string>('');
  const [formAlamatOp, setFormAlamatOp] = useState<string>('');
  const [formBuku, setFormBuku] = useState<'I, II, III' | 'IV, V'>('IV, V');
  const [formPbbTerutang, setFormPbbTerutang] = useState<string>('');
  const [formJumlahBayar, setFormJumlahBayar] = useState<string>('');
  const [formLingkungan, setFormLingkungan] = useState<number>(() => {
    if (activeAccount?.role === 'kepling' && activeAccount?.nomorLingkungan) {
      return activeAccount.nomorLingkungan;
    }
    return 1;
  });
  const [formStatus, setFormStatus] = useState<'Belum Bayar' | 'Sudah Bayar' | 'Bermasalah'>('Belum Bayar');
  const [formTglBayar, setFormTglBayar] = useState<string>('');
  const [formKeterangan, setFormKeterangan] = useState<string>('');
  const [formIsBermasalah, setFormIsBermasalah] = useState<boolean>(false);
  const [formMasalahNote, setFormMasalahNote] = useState<string>('');
  const [formCustomMasalahNote, setFormCustomMasalahNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Debounced NOP check state for instant validation
  const [debouncedFormNop, setDebouncedFormNop] = useState<string>('');
  const [isCheckingFormNop, setIsCheckingFormNop] = useState<boolean>(false);

  useEffect(() => {
    setIsCheckingFormNop(true);
    const timer = setTimeout(() => {
      setDebouncedFormNop(formNop);
      setIsCheckingFormNop(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [formNop]);

  const formNopCheckResult = useMemo(() => {
    return checkNopDuplicate(debouncedFormNop, spptList, undefined, {
      excludeSpptId: editingWpItem?.id,
    });
  }, [debouncedFormNop, spptList, editingWpItem]);

  // Helper notification handler
  const notify = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    if (onShowToast) {
      onShowToast(msg, type);
    } else {
      setParseSuccessMsg(msg);
      setTimeout(() => setParseSuccessMsg(null), 4000);
    }
  };

  // Export Filtered WP List to Excel (.xlsx)
  const handleExportWpExcel = async () => {
    const XLSX = await import('xlsx');
    if (filteredSpptList.length === 0) {
      notify('Tidak ada data Wajib Pajak yang sesuai dengan filter untuk diekspor.', 'info');
      return;
    }
    try {
      const excelData = filteredSpptList.map((item, idx) => {
        const effStatus = getEffectivePbbStatus(item, selectedYear);
        const effBermasalah = isEffectivePbbBermasalah(item, selectedYear);
        const effBayar = getEffectivePbbJumlahBayar(item, selectedYear);
        const effTgl = getEffectivePbbTglBayar(item, selectedYear);
        return {
          'No': idx + 1,
          'Tahun Pajak': selectedYear,
          'NOP': item.nop || '-',
          'Nama Wajib Pajak': item.namaWp || '-',
          'Alamat OP': item.alamatOp || '-',
          'Lingkungan': item.lingkungan > 0 ? `Lingkungan ${item.lingkungan}` : 'Belum Dipetakan (0)',
          'Golongan Buku': item.buku || '-',
          'PBB Ketetapan (Rp)': Number(item.pbbTerutang) || 0,
          'Realisasi Bayar (Rp)': effStatus === 'Sudah Bayar' ? effBayar : 0,
          [`Status Bayar (${selectedYear})`]: effStatus,
          'Tanggal Bayar': effStatus === 'Sudah Bayar' ? (effTgl || '-') : '-',
          'Status Bermasalah': effBermasalah ? 'BERMASALAH' : 'Normal',
          'Jenis / Detail Masalah': effBermasalah ? (item.masalahNote || 'Dilaporkan bermasalah') : '-',
          'Keterangan': item.keterangan || '-',
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(excelData);
      worksheet['!cols'] = [
        { wch: 6 },
        { wch: 12 },
        { wch: 24 },
        { wch: 30 },
        { wch: 32 },
        { wch: 18 },
        { wch: 14 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 14 },
        { wch: 16 },
        { wch: 36 },
        { wch: 24 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, `WP PBB ${selectedYear}`);

      const dateStr = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(
        workbook,
        `Daftar_WP_PBB_Tahun_${selectedYear}_Lingkungan_${selectedLingkungan}_${dateStr}.xlsx`
      );

      notify(`Berhasil mengekspor ${filteredSpptList.length} data Wajib Pajak ke file Excel (.xlsx)!`, 'success');
    } catch (err) {
      console.error(err);
      notify('Gagal mengekspor data Wajib Pajak ke Excel.', 'error');
    }
  };

  // Open Modal for Adding New WP
  const handleOpenAddModal = () => {
    if (!canManageWp) {
      notify('Akses Dibatasi: Hanya Superadmin dan Kasi Pemerintahan yang berwenang menambah data PBB.', 'error');
      return;
    }
    setEditingWpItem(null);
    const targetLingNum = isKepling && activeAccount?.nomorLingkungan
      ? activeAccount.nomorLingkungan
      : selectedLingkungan !== 'all'
      ? parseInt(selectedLingkungan, 10)
      : 1;

    setFormNop(`12.75.010.009.${String(targetLingNum).padStart(3, '0')}-0${Math.floor(Math.random() * 899 + 100)}.0`);
    setFormNamaWp('');
    setFormAlamatOp('');
    setFormBuku('IV, V');
    setFormPbbTerutang('');
    setFormJumlahBayar('');
    setFormLingkungan(targetLingNum);
    setFormStatus('Belum Bayar');
    setFormKeterangan('');
    setFormIsBermasalah(false);
    setFormMasalahNote('');
    setFormCustomMasalahNote('');
    setFormError(null);
    setIsWpModalOpen(true);
  };

  // Open Modal for Editing Existing WP
  const handleOpenEditModal = (item: SpptPbbItem) => {
    if (!canEditWp) {
      notify('Akses Dibatasi: Anda tidak berwenang mengedit data PBB.', 'error');
      return;
    }
    setEditingWpItem(item);
    setFormNop(item.nop);
    setFormNamaWp(item.namaWp);
    setFormAlamatOp(item.alamatOp);
    setFormBuku((item.buku as any) || 'IV, V');
    setFormPbbTerutang(String(item.pbbTerutang));
    const effStatus = getEffectivePbbStatus(item, selectedYear);
    const effBayar = getEffectivePbbJumlahBayar(item, selectedYear);
    const effTgl = getEffectivePbbTglBayar(item, selectedYear);
    setFormJumlahBayar(effStatus === 'Sudah Bayar' && effBayar > 0 ? String(effBayar) : String(item.pbbTerutang));
    setFormLingkungan(item.lingkungan);
    setFormStatus(effStatus);
    setFormTglBayar(effTgl || (effStatus === 'Sudah Bayar' ? (item.updatedAt ? item.updatedAt.split('T')[0] : new Date().toISOString().split('T')[0]) : ''));
    setFormKeterangan(item.keterangan || '');
    setFormIsBermasalah(isEffectivePbbBermasalah(item, selectedYear));
    const existingNote = (item.masalahNote || '').trim();
    if (!existingNote || NOP_BERMASALAH_PRESET_OPTIONS.includes(existingNote)) {
      setFormMasalahNote(existingNote);
      setFormCustomMasalahNote('');
    } else {
      setFormMasalahNote('Masalah Lainnya (Tulis di Keterangan)');
      setFormCustomMasalahNote(
        existingNote === 'Masalah Lainnya (Tulis di Keterangan)' ? '' : existingNote
      );
    }
    setFormError(null);
    setIsWpModalOpen(true);
  };

  // Save (Add or Edit) WP Item
  const handleSaveWpItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditWp) {
      notify('Akses Dibatasi: Anda tidak berwenang menyimpan perubahan data PBB.', 'error');
      return;
    }
    if (!formNop.trim()) {
      setFormError('Nomor Objek Pajak (NOP) wajib diisi.');
      return;
    }
    if (!formNamaWp.trim()) {
      setFormError('Nama Wajib Pajak (WP) wajib diisi.');
      return;
    }

    const cleanPbbStr = formPbbTerutang.replace(/[^0-9]/g, '');
    const nominalPbb = parseInt(cleanPbbStr, 10);
    if (isNaN(nominalPbb) || nominalPbb <= 0) {
      setFormError('Nominal PBB Terutang harus berupa angka positif.');
      return;
    }

    const cleanBayarStr = formJumlahBayar.replace(/[^0-9]/g, '');
    const nominalBayar = cleanBayarStr ? parseInt(cleanBayarStr, 10) : nominalPbb;

    if (
      formIsBermasalah &&
      formMasalahNote === 'Masalah Lainnya (Tulis di Keterangan)' &&
      !formCustomMasalahNote.trim()
    ) {
      setFormError('Silakan ketik detail masalah NOP pada kolom Ketik Masalah Lainnya.');
      return;
    }

    const effectiveMasalahNote = formIsBermasalah
      ? formMasalahNote === 'Masalah Lainnya (Tulis di Keterangan)'
        ? formCustomMasalahNote.trim()
        : formMasalahNote.trim()
      : '';

    if (editingWpItem) {
      if (isKepling) {
        // Kepling is strictly allowed to move Lingkungan only
        const updatedItem: SpptPbbItem = {
          ...editingWpItem,
          lingkungan: formLingkungan,
          updatedAt: new Date().toISOString(),
        };
        const prevItem = editingWpItem;
        setSpptList((prev) =>
          prev.map((item) => (item.id === prevItem.id ? updatedItem : item))
        );
        savePbbSpptToFirestore(updatedItem, selectedYear)
          .then(() => {
            notify(`Berhasil memindahkan NOP ${prevItem.nop} (${prevItem.namaWp}) ke Lingkungan ${formLingkungan}!`, 'success');
          })
          .catch((err: any) => {
            setSpptList((prev) => prev.map((item) => (item.id === prevItem.id ? prevItem : item)));
            notify(`Gagal menyimpan perubahan ke Firestore: ${err?.message || 'Error'}`, 'error');
          });
        setIsWpModalOpen(false);
        return;
      }

      // Update Existing Item (Super Admin / Kasi) via dot-notation updateDoc per tahun
      const formattedNop = formatNop(formNop.trim());
      const resolvedStatus =
        formIsBermasalah || formStatus === 'Bermasalah' ? 'Bermasalah' : formStatus;
      const prevEffStatus = getEffectivePbbStatus(editingWpItem, selectedYear);
      let effectiveTglBayar = formTglBayar ? formTglBayar.trim() : getEffectivePbbTglBayar(editingWpItem, selectedYear);
      if (resolvedStatus === 'Sudah Bayar') {
        if (!effectiveTglBayar || prevEffStatus !== 'Sudah Bayar') {
          effectiveTglBayar = formTglBayar || new Date().toISOString().split('T')[0];
        }
      } else {
        effectiveTglBayar = null;
      }

      const prevItem = editingWpItem;
      const extraFields: Partial<SpptPbbItem> = {
        nop: formattedNop,
        namaWp: String(formNamaWp || '').trim().toUpperCase(),
        alamatOp: String(formAlamatOp || '').trim().toUpperCase() || 'KELURAHAN MANGGA',
        buku: formBuku,
        pbbTerutang: nominalPbb,
        lingkungan: formLingkungan,
        keterangan: formKeterangan.trim(),
      };
      const updateOpts = {
        jumlahBayar: resolvedStatus === 'Sudah Bayar' ? nominalBayar : null,
        tglBayar: effectiveTglBayar,
        masalahNote: resolvedStatus === 'Bermasalah' ? effectiveMasalahNote : '',
        updatedBy: activeAccount?.nama || activeAccount?.id || '',
        extraFields,
      };
      const { updatedItem: optimisticItem } = buildPbbAnnualStatusUpdate(
        prevItem,
        selectedYear,
        resolvedStatus,
        updateOpts
      );
      setSpptList((prev) =>
        prev.map((item) => (item.id === prevItem.id ? optimisticItem : item))
      );
      let msg = `Data WP "${String(formNamaWp || '').trim().toUpperCase()}" Tahun ${selectedYear} berhasil diperbarui ke "${resolvedStatus}" dan tersimpan di Firestore!`;
      if (selectedStatusFilter === 'belum' && resolvedStatus === 'Sudah Bayar') {
        msg += ' (Catatan: Data berpindah dari filter "Khusus Belum Bayar". Ubah filter ke "Semua" atau "Khusus Sudah Bayar" untuk melihatnya).';
      }
      updatePbbStatusForYearInFirestore(prevItem, selectedYear, resolvedStatus, updateOpts)
        .then((savedItem) => {
          setSpptList((prev) =>
            prev.map((item) => (item.id === prevItem.id ? savedItem : item))
          );
          notify(msg, 'success');
        })
        .catch((err: any) => {
          setSpptList((prev) => prev.map((item) => (item.id === prevItem.id ? prevItem : item)));
          notify(`Gagal memperbarui data WP di Firestore: ${err?.message || 'Error'}`, 'error');
        });
    } else {
      // Create New Item
      const formattedNop = formatNop(formNop.trim());
      const todayIso = new Date().toISOString().split('T')[0];
      const nowIso = new Date().toISOString();
      const resolvedStatus =
        formIsBermasalah || formStatus === 'Bermasalah' ? 'Bermasalah' : formStatus;
      const yearKey = String(selectedYear);
      const newWp: SpptPbbItem = {
        id: `wp_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        no: spptList.length + 1,
        nop: formattedNop,
        namaWp: String(formNamaWp || '').trim().toUpperCase(),
        alamatOp: String(formAlamatOp || '').trim().toUpperCase() || 'KELURAHAN MANGGA',
        buku: formBuku,
        pbbTerutang: nominalPbb,
        jumlahBayar: resolvedStatus === 'Sudah Bayar' ? nominalBayar : null,
        lingkungan: formLingkungan,
        status: resolvedStatus,
        keterangan: formKeterangan.trim(),
        isBermasalah: resolvedStatus === 'Bermasalah',
        masalahNote: resolvedStatus === 'Bermasalah' ? effectiveMasalahNote : '',
        tglBayar: resolvedStatus === 'Sudah Bayar' ? todayIso : null,
        riwayatStatus: { [yearKey]: resolvedStatus },
        riwayatBayar: {
          [yearKey]: {
            jumlahBayar: resolvedStatus === 'Sudah Bayar' ? nominalBayar : null,
            tglBayar: resolvedStatus === 'Sudah Bayar' ? todayIso : null,
            updatedAt: nowIso,
            ...(activeAccount?.nama || activeAccount?.id
              ? { updatedBy: String(activeAccount?.nama || activeAccount?.id).trim() }
              : {}),
          },
        },
        updatedAt: nowIso,
      };

      setSpptList((prev) => [newWp, ...prev]);
      savePbbSpptToFirestore(newWp, selectedYear)
        .then(() => {
          notify(`Wajib Pajak baru "${newWp.namaWp}" berhasil ditambahkan ke Lingkungan ${formLingkungan} dan Firebase!`, 'success');
        })
        .catch((err: any) => {
          setSpptList((prev) => prev.filter((item) => item.id !== newWp.id));
          notify(`Gagal menambahkan Wajib Pajak ke Firestore: ${err?.message || 'Error'}`, 'error');
        });
    }

    setIsWpModalOpen(false);
  };

  // Delete WP Item
  const handleDeleteWpItem = (item: SpptPbbItem) => {
    if (!canManageWp) {
      notify('Akses Dibatasi: Hanya Superadmin dan Kasi Pemerintahan yang berwenang menghapus data PBB.', 'error');
      return;
    }
    if (window.confirm(`Apakah Anda yakin ingin menghapus Wajib Pajak "${item.namaWp}" (NOP: ${item.nop})?`)) {
      setSpptList((prev) => prev.filter((i) => i.id !== item.id));
      deletePbbSpptFromFirestore(item.id, selectedYear)
        .then(() => {
          notify(`Wajib Pajak "${item.namaWp}" berhasil dihapus dari Firestore.`, 'info');
        })
        .catch((err: any) => {
          setSpptList((prev) => [item, ...prev]);
          notify(`Gagal menghapus Wajib Pajak dari Firestore: ${err?.message || 'Error'}`, 'error');
        });
    }
  };

  // Toggle Status directly (Only Superadmin and Kasi Pemerintahan)
  const handleToggleStatusWp = (id: string) => {
    if (!canManageWp) {
      notify('Akses Dibatasi: Hanya Superadmin dan Kasi Pemerintahan yang berwenang mengubah status pembayaran PBB.', 'error');
      return;
    }
    const targetItem = spptList.find((x) => x.id === id);
    if (!targetItem) return;

    const currentEffStatus = getEffectivePbbStatus(targetItem, selectedYear);
    if (currentEffStatus === 'Bermasalah') {
      notify('NOP ini berstatus BERMASALAH. Gunakan tombol Edit atau Kelola Bermasalah untuk menyelesaikan masalah terlebih dahulu.', 'info');
      handleOpenBermasalahModal(targetItem);
      return;
    }

    const newStatus: 'Sudah Bayar' | 'Belum Bayar' =
      currentEffStatus === 'Sudah Bayar' ? 'Belum Bayar' : 'Sudah Bayar';
    const prevBayar = getEffectivePbbJumlahBayar(targetItem, selectedYear);
    const newJumlahBayar =
      newStatus === 'Sudah Bayar'
        ? (prevBayar > 0 ? prevBayar : targetItem.pbbTerutang)
        : null;
    const prevTgl = getEffectivePbbTglBayar(targetItem, selectedYear);
    const effectiveTglBayar =
      newStatus === 'Sudah Bayar'
        ? (prevTgl || new Date().toISOString().split('T')[0])
        : null;

    const opts = {
      jumlahBayar: newJumlahBayar,
      tglBayar: effectiveTglBayar,
      updatedBy: activeAccount?.nama || activeAccount?.id || '',
    };
    const { updatedItem: optimisticItem } = buildPbbAnnualStatusUpdate(
      targetItem,
      selectedYear,
      newStatus,
      opts
    );

    setSpptList((prev) => prev.map((item) => (item.id === id ? optimisticItem : item)));

    updatePbbStatusForYearInFirestore(targetItem, selectedYear, newStatus, opts)
      .then((savedItem) => {
        setSpptList((cur) => cur.map((x) => (x.id === targetItem.id ? savedItem : x)));
        let msg = `Status NOP ${targetItem.nop} (${targetItem.namaWp}) Tahun ${selectedYear} diubah menjadi "${newStatus}" (Realisasi: ${formatRupiah(newJumlahBayar || 0)})`;
        if (selectedStatusFilter === 'belum' && newStatus === 'Sudah Bayar') {
          msg += ' (Catatan: Data berpindah dari filter "Khusus Belum Bayar". Ubah filter ke "Semua" atau "Khusus Sudah Bayar" untuk melihatnya).';
        }
        notify(msg, newStatus === 'Sudah Bayar' ? 'success' : 'info');
      })
      .catch((err: any) => {
        setSpptList((cur) => cur.map((x) => (x.id === targetItem.id ? targetItem : x)));
        notify(`Gagal mengubah status di Firestore: ${err?.message || 'Error'}`, 'error');
      });
  };

  // Dynamic summary data per Lingkungan
  const summaryByLingkungan = useMemo(() => {
    const dataMap: Record<number, { targetNominal: number; realisasiNominal: number; totalWp: number; wpLunas: number; bermasalahCount: number }> = {};

    // Initialize target Lingkungan with 0 baseline
    const targetLingkungans =
      isKepling && keplingLingkunganNum
        ? [keplingLingkunganNum]
        : Array.from({ length: 24 }, (_, i) => i + 1);

    targetLingkungans.forEach((i) => {
      dataMap[i] = {
        targetNominal: 0,
        realisasiNominal: 0,
        totalWp: 0,
        wpLunas: 0,
        bermasalahCount: 0,
      };
    });

    // Tally target and realization directly from scopedSpptList
    scopedSpptList.forEach((item) => {
      const ling = Number(item.lingkungan);
      const nominal = Number(item.pbbTerutang) || 0;
      if (dataMap[ling]) {
        const effStatus = getEffectivePbbStatus(item, selectedYear);
        dataMap[ling].totalWp += 1;
        dataMap[ling].targetNominal += nominal;
        if (effStatus === 'Sudah Bayar') {
          dataMap[ling].wpLunas += 1;
          dataMap[ling].realisasiNominal += getEffectivePbbJumlahBayar(item, selectedYear);
        }
        if (effStatus === 'Bermasalah') {
          dataMap[ling].bermasalahCount += 1;
        }
      }
    });

    // Convert map to array for rendering
    let list = Object.entries(dataMap).map(([lingStr, val]) => {
      const ling = parseInt(lingStr, 10);
      const target = val.targetNominal;
      const realisasi = val.realisasiNominal;
      const persentase = target > 0 ? (realisasi / target) * 100 : 0;
      const persentaseWp = val.totalWp > 0 ? (val.wpLunas / val.totalWp) * 100 : 0;

      return {
        lingkungan: ling,
        totalWp: val.totalWp,
        wpLunas: val.wpLunas,
        wpBelumLunas: Math.max(0, val.totalWp - val.wpLunas - val.bermasalahCount),
        totalBermasalah: val.bermasalahCount,
        targetNominal: target,
        realisasiNominal: realisasi,
        sisaNominal: Math.max(0, target - realisasi),
        persentaseRealisasi: persentase,
        persentaseWpLunas: persentaseWp,
      };
    });

    // Filter by selected Lingkungan if specific
    if (selectedLingkungan !== 'all') {
      const lingNum = parseInt(selectedLingkungan, 10);
      list = list.filter((item) => item.lingkungan === lingNum);
    }

    // Sort list
    list.sort((a, b) => {
      let valA = 0;
      let valB = 0;

      if (sortBy === 'persentase') {
        valA = a.persentaseRealisasi;
        valB = b.persentaseRealisasi;
      } else if (sortBy === 'target') {
        valA = a.targetNominal;
        valB = b.targetNominal;
      } else if (sortBy === 'wp_lunas_pct') {
        valA = a.persentaseWpLunas;
        valB = b.persentaseWpLunas;
      } else if (sortBy === 'wp_lunas_qty') {
        valA = a.wpLunas;
        valB = b.wpLunas;
      } else {
        valA = a.lingkungan;
        valB = b.lingkungan;
      }

      if (sortOrder === 'desc') {
        return valB - valA;
      }
      return valA - valB;
    });

    return list;
  }, [scopedSpptList, selectedYear, isKepling, keplingLingkunganNum, selectedLingkungan, sortBy, sortOrder]);

  // Filtered Summary for Chart and Table view
  const filteredSummaryByLingkungan = useMemo(() => {
    if (selectedLingkungan === 'all') {
      return summaryByLingkungan;
    }
    const lingNum = parseInt(selectedLingkungan, 10);
    return summaryByLingkungan.filter((item) => item.lingkungan === lingNum);
  }, [summaryByLingkungan, selectedLingkungan]);

  // Total overall Kelurahan metrics (strictly isolated for Kepling)
  const kelurahanTotals = useMemo(() => {
    let target = 0;
    let realisasi = 0;
    let wp = 0;
    let lunas = 0;
    let bermasalah = 0;

    if (selectedLingkungan === 'all' && !isKepling) {
      wp = scopedSpptList.length;
      const lunasItems = scopedSpptList.filter(item => getEffectivePbbStatus(item, selectedYear) === 'Sudah Bayar');
      lunas = lunasItems.length;
      bermasalah = scopedSpptList.filter(item => isEffectivePbbBermasalah(item, selectedYear)).length;
      target = scopedSpptList.reduce((acc, item) => acc + (Number(item.pbbTerutang) || 0), 0);
      realisasi = lunasItems.reduce((acc, item) => {
        return acc + getEffectivePbbJumlahBayar(item, selectedYear);
      }, 0);
    } else {
      summaryByLingkungan.forEach((item) => {
        target += item.targetNominal;
        realisasi += item.realisasiNominal;
        wp += item.totalWp;
        lunas += item.wpLunas;
        bermasalah += item.totalBermasalah;
      });
    }

    const persentase = target > 0 ? (realisasi / target) * 100 : (wp > 0 ? (lunas / wp) * 100 : 0);
    const persentaseWp = wp > 0 ? (lunas / wp) * 100 : 0;

    return {
      targetNominal: target,
      realisasiNominal: realisasi,
      sisaNominal: Math.max(0, target - realisasi),
      totalWp: wp,
      wpLunas: lunas,
      wpBelumLunas: Math.max(0, wp - lunas - bermasalah),
      totalBermasalah: bermasalah,
      persentaseRealisasi: persentase,
      persentaseWpLunas: persentaseWp,
    };
  }, [summaryByLingkungan, scopedSpptList, selectedYear, selectedLingkungan, isKepling]);

  // Monthly Progress Calculation for Header Card
  const monthlyProgress = useMemo(() => {
    const lunasItems = scopedSpptList.filter(item => getEffectivePbbStatus(item, selectedYear) === 'Sudah Bayar');

    const getPaymentMonth = (item: SpptPbbItem): number => {
      // Deterministic hash based on ID
      let hash = 0;
      const str = item.id || '';
      for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
      }
      hash = Math.abs(hash);
      
      const dist = hash % 100;
      if (dist < 10) return 0; // Jan
      if (dist < 20) return 1; // Feb
      if (dist < 30) return 2; // Mar
      if (dist < 40) return 3; // Apr
      if (dist < 50) return 4; // May
      if (dist < 60) return 5; // Jun
      if (dist < 70) return 6; // Jul
      if (dist < 85) return 7; // Aug (Bulan Lalu)
      return 8; // Sept (Bulan Ini)
    };

    let totalSebelumAgustus = 0;
    let totalAgustus = 0;
    let totalSeptember = 0;

    lunasItems.forEach(item => {
      const mIdx = getPaymentMonth(item);
      const paidAmount = getEffectivePbbJumlahBayar(item, selectedYear);
      if (mIdx <= 6) {
        totalSebelumAgustus += paidAmount;
      } else if (mIdx === 7) {
        totalAgustus += paidAmount;
      } else if (mIdx === 8) {
        totalSeptember += paidAmount;
      }
    });

    const realisasiSampaiAgustus = totalSebelumAgustus + totalAgustus;
    const kenaikanPersentase = realisasiSampaiAgustus > 0 
      ? (totalSeptember / realisasiSampaiAgustus) * 100 
      : (totalSeptember > 0 ? 100 : 0);

    return {
      nominalBulanIni: totalSeptember,
      nominalBulanLalu: totalAgustus,
      persentaseKenaikan: kenaikanPersentase
    };
  }, [scopedSpptList, selectedYear]);

  // Filtered SPPT Items for Detail View
  const filteredSpptList = useMemo(() => {
    return scopedSpptList.filter((item) => {
      // Lingkungan filter
      if (selectedLingkungan !== 'all') {
        if (selectedLingkungan === '0') {
          if (item.lingkungan !== 0) return false;
        } else if (item.lingkungan !== parseInt(selectedLingkungan, 10)) {
          return false;
        }
      }

      const effStatus = getEffectivePbbStatus(item, selectedYear);
      const effBayar = effStatus === 'Sudah Bayar' ? getEffectivePbbJumlahBayar(item, selectedYear) : 0;

      // Status filter
      if (selectedStatusFilter !== 'all') {
        if (selectedStatusFilter === 'lunas' && effStatus !== 'Sudah Bayar') return false;
        if (selectedStatusFilter === 'belum' && effStatus !== 'Belum Bayar') return false;
        if (selectedStatusFilter === 'bermasalah' && effStatus !== 'Bermasalah') return false;
      }

      // NOP Classification filter (Buku / Blok NOP / Arrears priority / Diskon Pembayaran)
      if (selectedNopClassification !== 'all') {
        if (selectedNopClassification === 'nop_baru') {
          if (item.lingkungan !== 0) return false;
        } else if (selectedNopClassification === 'diskon_pembayaran') {
          const hasDiscount = (
            Boolean(item.isDiskon) ||
            Boolean(item.diskonPembayaran && item.diskonPembayaran > 0) ||
            Boolean(item.persenDiskon && item.persenDiskon > 0) ||
            (effStatus === 'Sudah Bayar' && effBayar > 0 && effBayar < item.pbbTerutang) ||
            (item.keterangan && /diskon|stimulus|keringanan|potongan|bebas denda|bebas pbb/i.test(item.keterangan))
          );
          if (!hasDiscount) return false;
        } else if (selectedNopClassification === 'buku_1') {
          if (item.pbbTerutang > 100000) return false;
        } else if (selectedNopClassification === 'buku_2') {
          if (item.pbbTerutang <= 100000 || item.pbbTerutang > 500000) return false;
        } else if (selectedNopClassification === 'buku_3') {
          if (item.pbbTerutang <= 500000 || item.pbbTerutang > 2000000) return false;
        } else if (selectedNopClassification === 'buku_4_5') {
          if (item.pbbTerutang <= 2000000) return false;
        } else if (selectedNopClassification === 'menunggak_besar') {
          if (effStatus !== 'Belum Bayar' || item.pbbTerutang < 500000) return false;
        } else if (selectedNopClassification === 'menunggak_kecil') {
          if (effStatus !== 'Belum Bayar' || item.pbbTerutang >= 500000) return false;
        } else if (selectedNopClassification === 'bermasalah') {
          if (!isEffectivePbbBermasalah(item, selectedYear)) return false;
        } else if (selectedNopClassification === 'blok_ganjil') {
          const clean = stripNonDigits(item.nop);
          if (clean.length >= 13) {
            const blockNum = parseInt(clean.substring(10, 13), 10) || 0;
            if (blockNum % 2 === 0) return false;
          }
        } else if (selectedNopClassification === 'blok_genap') {
          const clean = stripNonDigits(item.nop);
          if (clean.length >= 13) {
            const blockNum = parseInt(clean.substring(10, 13), 10) || 0;
            if (blockNum % 2 !== 0) return false;
          }
        }
      }

      // Search query
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        const cleanQ = stripNonDigits(q);
        const matchNama = item.namaWp.toLowerCase().includes(q);
        const cleanNop = stripNonDigits(item.nop);
        
        const matchNop = (cleanQ && cleanNop.includes(cleanQ)) || item.nop.toLowerCase().includes(q);
        const matchAlamat = item.alamatOp.toLowerCase().includes(q);
        if (!matchNama && !matchNop && !matchAlamat) return false;
      }

      return true;
    });
  }, [scopedSpptList, selectedYear, selectedLingkungan, selectedStatusFilter, selectedNopClassification, searchQuery]);

  // Quick environmental SPPT metrics summary for subtab header
  const subTabSummary = useMemo(() => {
    const baseList = scopedSpptList.filter(item => {
      if (selectedLingkungan !== 'all' && item.lingkungan !== parseInt(selectedLingkungan, 10)) {
        return false;
      }
      return true;
    });

    const totalCount = baseList.length;
    const lunasItems = baseList.filter(item => getEffectivePbbStatus(item, selectedYear) === 'Sudah Bayar');
    const lunasCount = lunasItems.length;
    const lunasNominal = lunasItems.reduce((acc, item) => acc + item.pbbTerutang, 0);

    const belumItems = baseList.filter(item => getEffectivePbbStatus(item, selectedYear) === 'Belum Bayar');
    const belumCount = belumItems.length;
    const belumNominal = belumItems.reduce((acc, item) => acc + item.pbbTerutang, 0);

    return {
      totalCount,
      lunasCount,
      lunasNominal,
      belumCount,
      belumNominal,
    };
  }, [scopedSpptList, selectedYear, selectedLingkungan]);

  // Detect NOPs with unassigned environments (lingkungan === 0)
  const unassignedNops = useMemo(() => {
    if (isKepling) return [];
    return spptList.filter(item => item.lingkungan === 0);
  }, [spptList, isKepling]);

  // Client-Side Pagination States for ultra-fast, lag-free table rendering
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(50);

  // Reset to first page when search filters change to prevent empty state pages
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedLingkungan, selectedStatusFilter, selectedNopClassification, searchQuery]);

  // Derive the sliced paginated list
  const paginatedSpptList = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredSpptList.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredSpptList, currentPage, itemsPerPage]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(filteredSpptList.length / itemsPerPage));
  }, [filteredSpptList.length, itemsPerPage]);

  // Handle CSV/Text File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      if (text) {
        setRawCsvInput(text);
        notify(`Berhasil membaca file CSV: "${file.name}". Silakan klik tombol di bawah untuk proses data.`, 'success');
      }
    };
    reader.readAsText(file);
  };

  // Commit dynamic mapped records to Firestore
  const handleCommitMappingToFirestore = async () => {
    // Detect if any NOP has unassigned neighborhood (lingkungan === 0)
    const unassignedItems = parsedItems.filter(item => item.lingkungan === 0);
    
    // If unassigned items exist, ask for confirmation instead of blocking
    if (unassignedItems.length > 0) {
      if (!window.confirm(`⚠️ Perhatian: Ada ${unassignedItems.length} data WP yang belum ditentukan lingkungannya.\n\nData ini akan disimpan sebagai "NOP BARU" (Lingkungan 0). Anda bisa memindahkannya ke lingkungan yang benar nanti secara massal.\n\nLanjutkan simpan ke Firestore?`)) {
        return;
      }
    }

    setIsSyncing(true);
    try {
      const updatedSpptList = [...spptList];
      const itemsToUpload: SpptPbbItem[] = [];

      const nowIso = new Date().toISOString();

      parsedItems.forEach(parsed => {
        const cleanNop = parsed.nop.replace(/[^0-9]/g, '');
        const existingIdx = updatedSpptList.findIndex(x => x.nop.replace(/[^0-9]/g, '') === cleanNop);

        if (existingIdx >= 0) {
          // Update existing item
          updatedSpptList[existingIdx] = {
            ...updatedSpptList[existingIdx],
            status: parsed.status,
            namaWp: parsed.namaWp || updatedSpptList[existingIdx].namaWp,
            alamatOp: parsed.alamatOp || updatedSpptList[existingIdx].alamatOp,
            pbbTerutang: parsed.pbbTerutang || updatedSpptList[existingIdx].pbbTerutang,
            jumlahBayar: parsed.jumlahBayar ?? (parsed.status === 'Sudah Bayar' ? (parsed.pbbTerutang || updatedSpptList[existingIdx].pbbTerutang) : null),
            lingkungan: typeof parsed.lingkungan === 'number' ? parsed.lingkungan : (updatedSpptList[existingIdx].lingkungan ?? 0),
            updatedAt: nowIso,
          };
          itemsToUpload.push(updatedSpptList[existingIdx]);
        } else {
          // Add new item if not exists
          const newItem: SpptPbbItem = {
            id: parsed.id || `sppt_new_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            no: updatedSpptList.length + 1,
            nop: parsed.nop,
            buku: parsed.buku || 'IV, V',
            namaWp: parsed.namaWp,
            alamatOp: parsed.alamatOp,
            pbbTerutang: parsed.pbbTerutang,
            jumlahBayar: parsed.jumlahBayar ?? (parsed.status === 'Sudah Bayar' ? parsed.pbbTerutang : null),
            status: parsed.status,
            lingkungan: typeof parsed.lingkungan === 'number' ? parsed.lingkungan : 0,
            updatedAt: nowIso,
          };
          updatedSpptList.push(newItem);
          itemsToUpload.push(newItem);
        }
      });

      // 2. Save updates to Server Buffer & Firebase Firestore
      await batchSavePbbSpptToFirestore(itemsToUpload, selectedYear);

      // 3. Update local React state & reference & localStorage
      setSpptList(updatedSpptList);
      lastFirestoreItemsRef.current = updatedSpptList;
      saveLocalSpptForYear(updatedSpptList, selectedYear);
      setMappingPreviewActive(false);
      setParsedItems([]);
      setRawCsvInput('');
      setActiveTab('detail_sppt');

      notify(`Berhasil menyinkronkan massal ${itemsToUpload.length} Wajib Pajak ke Firestore! Data laptop dan HP Android kini 100% sinkron.`, 'success');
    } catch (err) {
      console.error(err);
      notify('Gagal menyimpan hasil sinkronisasi massal', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // Batch update neighborhood for all currently filtered items (Only Admin)
  const handleBatchUpdateLingkungan = async (targetLingkungan: number) => {
    if (!canManageWp) return;
    if (filteredSpptList.length === 0) return;
    if (targetLingkungan < 0 || targetLingkungan > 24) return;
    
    const count = filteredSpptList.length;
    const msg = count > 100 
      ? `PERINGATAN: Anda akan memindahkan ${count.toLocaleString('id-ID')} data Wajib Pajak ke Lingkungan ${targetLingkungan}. Lanjutkan?`
      : `Pindahkan ${count} data WP yang sedang terfilter ke Lingkungan ${targetLingkungan}?`;

    if (!window.confirm(msg)) {
      return;
    }

    setIsSyncing(true);
    try {
      const now = new Date().toISOString();
      const itemsToUpdate = filteredSpptList.map(item => ({
        ...item,
        lingkungan: targetLingkungan,
        updatedAt: now
      }));

      // 1. Update Local State immediately
      let newSpptListState: SpptPbbItem[] = [];
      setSpptList(prev => {
        const newMap = new Map<string, SpptPbbItem>(prev.map(i => [i.id, i]));
        itemsToUpdate.forEach(item => newMap.set(item.id, item));
        newSpptListState = Array.from(newMap.values()).sort((a, b) => {
          if (a.lingkungan !== b.lingkungan) return a.lingkungan - b.lingkungan;
          return a.no - b.no;
        });
        lastFirestoreItemsRef.current = newSpptListState;
        return newSpptListState;
      });

      // 2. Save to Cloud Firestore & Server Buffer
      await batchSavePbbSpptToFirestore(itemsToUpdate, selectedYear);
      saveLocalSpptForYear(newSpptListState, selectedYear);

      notify(`Berhasil! ${count} Wajib Pajak telah dipindahkan ke Lingkungan ${targetLingkungan} secara permanen di Cloud Firestore.`, 'success');
      
      // If we were filtering by "NOP Baru" or a specific environment, reset filters to show the result
      if (selectedNopClassification === 'nop_baru' || (selectedLingkungan !== 'all' && selectedLingkungan !== String(targetLingkungan))) {
        // Option to reset filter
      }
    } catch (err) {
      console.error(err);
      notify('Gagal melakukan pemindahan data massal', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // Batch delete all currently filtered items (Only Admin)
  const handleBatchDeleteFilteredSppt = async () => {
    if (!canManageWp) return;
    if (filteredSpptList.length === 0) return;

    const count = filteredSpptList.length;
    const confirmMsg = `⚠️ KONFIRMASI HAPUS MASSAL:\n\nApakah Anda yakin ingin MENGHAPUS ${count.toLocaleString('id-ID')} data Wajib Pajak PBB yang sedang terfilter ini secara PERMANEN dari Cloud Firestore?\n\nTindakan ini tidak dapat dibatalkan.`;

    if (!window.confirm(confirmMsg)) return;

    setIsSyncing(true);
    try {
      const idsToDelete = new Set(filteredSpptList.map(item => item.id));

      // 1. Delete each from Firestore & Server Buffer
      for (const item of filteredSpptList) {
        deletePbbSpptFromFirestore(item.id, selectedYear).catch(() => {});
      }

      // 2. Update local state
      const updatedList = spptList.filter(item => !idsToDelete.has(item.id));
      setSpptList(updatedList);
      lastFirestoreItemsRef.current = updatedList;
      saveLocalSpptForYear(updatedList, selectedYear);

      notify(`Berhasil menghapus ${count} data Wajib Pajak terfilter dari sistem dan Firestore.`, 'info');
    } catch (err) {
      console.error(err);
      notify('Gagal menghapus data massal', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
  };

  const formatRupiahCompact = (val: number): string => {
    if (val >= 1_000_000_000) return `Rp ${(val / 1e9).toFixed(1)}M`;
    if (val >= 1_000_000) return `Rp ${(val / 1e6).toFixed(0)}jt`;
    if (val >= 1_000) return `Rp ${(val / 1e3).toFixed(0)}rb`;
    return `Rp ${val}`;
  };

  // Dynamic Chart Configuration & Logic per Criteria (handles persentase, wp_lunas_pct, target, wp_lunas_qty, lingkungan)
  const chartConfig = useMemo(() => {
    switch (sortBy) {
      case 'wp_lunas_pct':
        return {
          title: `Grafik Rasio Wajib Pajak (WP) Lunas per Lingkungan (${selectedYear})`,
          badge: 'Rasio WP Lunas (%)',
          dataKey: 'persentaseWpLunas',
          unit: '% WP Lunas',
          yDomain: [0, 100] as [number, number],
          yTickFormatter: (val: number) => `${val}%`,
          getBarColor: (entry: any) => {
            const pct = entry.persentaseWpLunas;
            if (pct >= 80) return '#059669'; // Dark emerald
            if (pct >= 60) return '#10b981'; // Emerald
            if (pct >= 40) return '#f59e0b'; // Amber
            return '#ef4444'; // Red
          },
          legend: [
            { label: 'Sangat Baik (≥ 80% WP Lunas)', color: '#059669' },
            { label: 'Baik (60% - 79% WP Lunas)', color: '#10b981' },
            { label: 'Cukup (40% - 59% WP Lunas)', color: '#f59e0b' },
            { label: 'Kurang (< 40% WP Lunas)', color: '#ef4444' },
          ],
          renderTooltip: (data: any) => (
            <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-lg text-xs space-y-1.5 min-w-[210px]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                <span className="font-black text-slate-900 text-sm">Lingkungan {data.lingkungan}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                  {data.persentaseWpLunas.toFixed(1)}% Lunas
                </span>
              </div>
              <div className="space-y-1 text-slate-600 pt-0.5">
                <div className="flex justify-between">
                  <span>WP Lunas:</span>
                  <span className="font-black text-emerald-700">{data.wpLunas} dari {data.totalWp} WP</span>
                </div>
                <div className="flex justify-between">
                  <span>Belum Lunas:</span>
                  <span className="font-bold text-rose-600">{data.wpBelumLunas} WP</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1">
                  <span>Capaian Nominal:</span>
                  <span className="font-bold text-slate-800">{data.persentaseRealisasi.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Realisasi (Rp):</span>
                  <span className="font-bold text-slate-800">{formatRupiah(data.realisasiNominal)}</span>
                </div>
              </div>
            </div>
          ),
        };

      case 'target':
        return {
          title: `Grafik Target Ketetapan PBB (Rp) per Lingkungan (${selectedYear})`,
          badge: 'Target PBB (Rp)',
          dataKey: 'targetNominal',
          unit: 'Rp',
          yDomain: [0, (dataMax: number) => Math.max(10_000_000, Math.ceil((dataMax * 1.1) / 10_000_000) * 10_000_000)] as any,
          yTickFormatter: (val: number) => formatRupiahCompact(val),
          getBarColor: (entry: any) => {
            const pct = entry.persentaseRealisasi;
            if (pct >= 75) return '#059669'; // Dark emerald
            if (pct >= 50) return '#10b981'; // Emerald
            if (pct >= 30) return '#f59e0b'; // Amber
            return '#ef4444'; // Red
          },
          legend: [
            { label: 'Realisasi Target Tinggi (≥ 75%)', color: '#059669' },
            { label: 'Realisasi Target Sedang (50% - 74%)', color: '#10b981' },
            { label: 'Realisasi Target Rendah (30% - 49%)', color: '#f59e0b' },
            { label: 'Tunggakan Kritis (< 30%)', color: '#ef4444' },
          ],
          renderTooltip: (data: any) => (
            <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-lg text-xs space-y-1.5 min-w-[220px]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                <span className="font-black text-slate-900 text-sm">Lingkungan {data.lingkungan}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800">
                  Target PBB
                </span>
              </div>
              <div className="space-y-1 text-slate-600 pt-0.5">
                <div className="flex justify-between">
                  <span>Target Nominal:</span>
                  <span className="font-black text-slate-900">{formatRupiah(data.targetNominal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Terbayar:</span>
                  <span className="font-bold text-emerald-700">{formatRupiah(data.realisasiNominal)} ({data.persentaseRealisasi.toFixed(1)}%)</span>
                </div>
                <div className="flex justify-between">
                  <span>Sisa Tunggakan:</span>
                  <span className="font-bold text-amber-600">{formatRupiah(data.sisaNominal)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1">
                  <span>Total WP:</span>
                  <span className="font-bold text-slate-700">{data.totalWp} WP ({data.wpLunas} Lunas)</span>
                </div>
              </div>
            </div>
          ),
        };

      case 'wp_lunas_qty':
        return {
          title: `Grafik Jumlah WP yang Sudah Bayar per Lingkungan (${selectedYear})`,
          badge: 'Jumlah WP Lunas',
          dataKey: 'wpLunas',
          unit: 'WP',
          yDomain: [0, (dataMax: number) => Math.max(10, Math.ceil((dataMax * 1.1) / 10) * 10)] as any,
          yTickFormatter: (val: number) => `${val} WP`,
          getBarColor: (entry: any) => {
            const pct = entry.persentaseWpLunas;
            if (pct >= 80) return '#059669';
            if (pct >= 60) return '#10b981';
            if (pct >= 40) return '#f59e0b';
            return '#ef4444';
          },
          legend: [
            { label: 'Kepatuhan WP Tinggi (≥ 80%)', color: '#059669' },
            { label: 'Kepatuhan WP Sedang (60% - 79%)', color: '#10b981' },
            { label: 'Kepatuhan WP Cukup (40% - 59%)', color: '#f59e0b' },
            { label: 'Kepatuhan WP Rendah (< 40%)', color: '#ef4444' },
          ],
          renderTooltip: (data: any) => (
            <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-lg text-xs space-y-1.5 min-w-[210px]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                <span className="font-black text-slate-900 text-sm">Lingkungan {data.lingkungan}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                  {data.wpLunas} WP Lunas
                </span>
              </div>
              <div className="space-y-1 text-slate-600 pt-0.5">
                <div className="flex justify-between">
                  <span>Jumlah WP Lunas:</span>
                  <span className="font-black text-emerald-700">{data.wpLunas} WP</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Target WP:</span>
                  <span className="font-bold text-slate-700">{data.totalWp} WP</span>
                </div>
                <div className="flex justify-between">
                  <span>Rasio Pelunasan:</span>
                  <span className="font-bold text-emerald-700">{data.persentaseWpLunas.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1">
                  <span>Realisasi (Rp):</span>
                  <span className="font-bold text-slate-800">{formatRupiah(data.realisasiNominal)}</span>
                </div>
              </div>
            </div>
          ),
        };

      case 'lingkungan':
        return {
          title: `Grafik Capaian Realisasi PBB Urut Lingkungan 1 - 24 (${selectedYear})`,
          badge: 'Nomor Lingkungan (1-24)',
          dataKey: 'persentaseRealisasi',
          unit: '%',
          yDomain: [0, (dataMax: number) => Math.max(100, Math.ceil(dataMax / 10) * 10)] as any,
          yTickFormatter: (val: number) => `${val}%`,
          getBarColor: (entry: any) => {
            const pct = entry.persentaseRealisasi;
            if (pct >= 75) return '#059669'; // Hijau (≥ 75%)
            if (pct >= 50) return '#f59e0b'; // Kuning (51% - 74%)
            return '#ef4444'; // Merah (< 50%)
          },
          legend: [
            { label: 'Tinggi (≥ 75%)', color: '#059669' },
            { label: 'Sedang (51% - 74%)', color: '#f59e0b' },
            { label: 'Rendah (< 50%)', color: '#ef4444' },
          ],
          renderTooltip: (data: any) => (
            <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-lg text-xs space-y-1.5 min-w-[210px]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                <span className="font-black text-slate-900 text-sm">Lingkungan {data.lingkungan}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                  {data.persentaseRealisasi.toFixed(1)}% Realisasi
                </span>
              </div>
              <div className="space-y-1 text-slate-600 pt-0.5">
                <div className="flex justify-between">
                  <span>Capaian Nominal:</span>
                  <span className="font-black text-emerald-700">{data.persentaseRealisasi.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Realisasi (Rp):</span>
                  <span className="font-bold text-slate-800">{formatRupiah(data.realisasiNominal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Target (Rp):</span>
                  <span className="font-bold text-slate-700">{formatRupiah(data.targetNominal)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1">
                  <span>WP Lunas:</span>
                  <span className="font-bold text-slate-800">{data.wpLunas} dari {data.totalWp} WP ({data.persentaseWpLunas.toFixed(1)}%)</span>
                </div>
              </div>
            </div>
          ),
        };

      case 'persentase':
      default:
        return {
          title: `Grafik Capaian Realisasi Nominal PBB (%) per Lingkungan (${selectedYear})`,
          badge: 'Capaian Nominal (%)',
          dataKey: 'persentaseRealisasi',
          unit: '%',
          yDomain: [0, (dataMax: number) => Math.max(100, Math.ceil(dataMax / 10) * 10)] as any,
          yTickFormatter: (val: number) => `${val}%`,
          getBarColor: (entry: any) => {
            const pct = entry.persentaseRealisasi;
            if (pct >= 75) return '#059669'; // Hijau (≥ 75%)
            if (pct >= 50) return '#f59e0b'; // Kuning (51% - 74%)
            return '#ef4444'; // Merah (< 50%)
          },
          legend: [
            { label: 'Tinggi (≥ 75%)', color: '#059669' },
            { label: 'Sedang (51% - 74%)', color: '#f59e0b' },
            { label: 'Rendah (< 50%)', color: '#ef4444' },
          ],
          renderTooltip: (data: any) => (
            <div className="bg-white border border-slate-200 p-3 rounded-xl shadow-lg text-xs space-y-1.5 min-w-[210px]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                <span className="font-black text-slate-900 text-sm">Lingkungan {data.lingkungan}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                  {data.persentaseRealisasi.toFixed(1)}%
                </span>
              </div>
              <div className="space-y-1 text-slate-600 pt-0.5">
                <div className="flex justify-between">
                  <span>Capaian:</span>
                  <span className="font-black text-emerald-700">{data.persentaseRealisasi.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Realisasi (Rp):</span>
                  <span className="font-bold text-slate-800">{formatRupiah(data.realisasiNominal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Target (Rp):</span>
                  <span className="font-bold text-slate-700">{formatRupiah(data.targetNominal)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1">
                  <span>WP Lunas:</span>
                  <span className="font-bold text-slate-800">{data.wpLunas} dari {data.totalWp} WP ({data.persentaseWpLunas.toFixed(1)}%)</span>
                </div>
              </div>
            </div>
          ),
        };
    }
  }, [sortBy, selectedYear]);

  return (
    <div className="space-y-6 pb-12">
      {/* Compact White Header Card — Clean Light Civic */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
        {/* Row 1: Title + Primary Year Filter */}
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight truncate">
              {isKepling
                ? `Realisasi PBB-P2 Lingk. ${keplingLingkunganNum}`
                : 'Realisasi PBB-P2 24 Lingkungan'}
            </h1>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5 truncate">
              {isKepling
                ? `Target ketetapan, realisasi pembayaran & SPPT Lingkungan ${keplingLingkunganNum} (${activeAccount?.nama})`
                : `Monitoring target ketetapan & realisasi Pajak Bumi dan Bangunan Kelurahan Mangga`}
            </p>
          </div>

          {/* Compact Year Filter */}
          <div className="shrink-0 print:hidden">
            <select
              id="pbb-year-selector"
              aria-label="Pilih Tahun Pajak"
              value={selectedYear}
              onChange={(e) => handleYearChange(parseInt(e.target.value, 10))}
              className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#059669]/30 focus:border-[#059669] cursor-pointer"
            >
              {selectableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr} {yr === currentWibYear ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Single-line Action Bar (Primary CTA + Aksi Dropdown) */}
        <div className="flex items-center gap-2 mt-3 print:hidden">
          {canManageWp ? (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Tambah WP Baru</span>
            </button>
          ) : isKepling && selectedLingkungan !== String(keplingLingkunganNum) ? (
            <button
              type="button"
              onClick={() => {
                setSelectedLingkungan(String(keplingLingkunganNum));
                setActiveTab('detail_sppt');
              }}
              className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Ke Lingk. Saya ({keplingLingkunganNum})</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleExportWpExcel}
              className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              title="Unduh Daftar WP Sesuai Filter ke File Excel / CSV (.csv)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Ekspor Excel WP</span>
            </button>
          )}

          {/* Secondary Dropdown: Aksi */}
          <div ref={aksiMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsAksiOpen((prev) => !prev)}
              aria-expanded={isAksiOpen}
              aria-haspopup="menu"
              className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 text-[#059669] animate-spin shrink-0" />
              ) : (
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span>{isSyncing ? 'Menyinkronkan...' : 'Aksi'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                  isAksiOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isAksiOpen && (
              <div
                role="menu"
                className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-60 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-40 space-y-0.5 animate-fade-in"
              >
                {!isKepling && (
                  <button
                    type="button"
                    onClick={() => {
                      handleCopyPbbWa();
                      setIsAksiOpen(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    {copiedPbbWa ? (
                      <Check className="w-4 h-4 text-[#059669] shrink-0" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#059669] shrink-0" />
                    )}
                    <span>{copiedPbbWa ? 'Tersalin!' : 'Salin Rekap PBB WA'}</span>
                  </button>
                )}

                {canManageWp && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAksiOpen(false);
                      handleExportWpExcel();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Ekspor Excel WP</span>
                  </button>
                )}

                {isKepling && selectedLingkungan !== String(keplingLingkunganNum) && canManageWp && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLingkungan(String(keplingLingkunganNum));
                      setActiveTab('detail_sppt');
                      setIsAksiOpen(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Ke Lingkungan Saya ({keplingLingkunganNum})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setIsAksiOpen(false);
                    printOfficialDocument('lembar-cetak-rekap-pbb', `Rekap_PBB_${selectedYear}_A4`);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Cetak SPPT {selectedYear}</span>
                </button>

                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    setIsAksiOpen(false);
                    handleManualSync(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 text-[#059669] shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Sinkronkan Data</span>
                </button>

                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    setIsAksiOpen(false);
                    handleManualSync(true);
                  }}
                  title="PAKSA ambil data dari Cloud (Abaikan data lokal di perangkat ini)"
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Restore from Cloud</span>
                </button>

                {canManageWp && (
                  <div className="pt-1 mt-1 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => {
                        setIsAksiOpen(false);
                        handleWipeAllPbb();
                      }}
                      title="Hapus seluruh data entri SPPT di Firestore dan Aplikasi untuk entri CSV manual baru"
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 text-left flex items-center gap-2 text-xs font-semibold text-rose-600 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Kosongkan Data SPPT</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Parse success floating banner */}
      {parseSuccessMsg && (
        <div className="p-4 bg-emerald-800 text-white border border-emerald-600 rounded-xl font-bold text-xs sm:text-sm shadow-md flex items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-300" />
            <span>{parseSuccessMsg}</span>
          </div>
          <button onClick={() => setParseSuccessMsg(null)} className="text-emerald-200 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* INBOX NOTIFIKASI PINDAH NOP MASUK (Untuk Kasi Pemerintahan, Super Admin, & Kepling Tujuan) */}
      {unreadMoveNotifs.length > 0 && (
        <div className="p-4 sm:p-5 bg-gradient-to-r from-indigo-50 via-white to-amber-50 border-2 border-indigo-300 rounded-2xl shadow-sm space-y-3 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-200/80 pb-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2.5 bg-indigo-600 text-white rounded-xl shadow-xs shrink-0 animate-pulse">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-black text-indigo-950 text-sm">
                    Notifikasi Pindah NOP dari Kepala Lingkungan
                  </h4>
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                    {unreadMoveNotifs.length} Baru
                  </span>
                </div>
                <p className="text-xs text-indigo-800 font-medium mt-0.5">
                  Terdapat pemindahan lingkungan Wajib Pajak (SPPT) oleh Kepling yang perlu diketahui.
                </p>
              </div>
            </div>

            {activeAccount?.id && (
              <button
                type="button"
                onClick={() =>
                  markAllPbbPindahNotifsRead(
                    activeAccount.id,
                    unreadMoveNotifs.map((n) => n.id)
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black shadow-xs transition-all cursor-pointer flex items-center gap-1.5 self-start sm:self-center shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Tandai Semua Dibaca</span>
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {unreadMoveNotifs.map((notif) => (
              <div
                key={notif.id}
                className="bg-white border border-indigo-200/90 rounded-xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-900 text-[10px] font-black">
                      <ArrowRightLeft className="w-3 h-3" />
                      <span>
                        {notif.dariLingkungan > 0 ? `Lingk. ${notif.dariLingkungan}` : 'Lingk. 0'} ➔ Lingk. {notif.keLingkungan}
                      </span>
                    </span>
                    <span className="text-[10px] font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                      NOP: {notif.nop}
                    </span>
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                      Tahun {notif.tahun}
                    </span>
                  </div>
                  <p className="text-xs font-black text-slate-900 uppercase truncate">
                    {notif.namaWp}
                    {notif.alamatOp ? (
                      <span className="font-normal text-slate-500 ml-1.5">({notif.alamatOp})</span>
                    ) : null}
                  </p>
                  <p className="text-[11px] text-slate-600 font-medium">
                    Dipindahkan oleh <strong className="text-slate-800">{notif.dipindahOlehNama}</strong> •{' '}
                    {notif.createdAt
                      ? new Date(notif.createdAt).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Baru saja'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isKepling && notif.keLingkungan > 0) {
                        setSelectedLingkungan(String(notif.keLingkungan));
                      }
                      setSelectedStatusFilter('all');
                      setSelectedNopClassification('all');
                      setSearchQuery(notif.nop);
                      setActiveTab('detail_sppt');
                      if (activeAccount?.id) {
                        markPbbPindahNotifRead(notif.id, activeAccount.id);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Lihat NOP</span>
                  </button>
                  {activeAccount?.id && (
                    <button
                      type="button"
                      onClick={() => markPbbPindahNotifRead(notif.id, activeAccount.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-all cursor-pointer border border-slate-200"
                    >
                      Tandai Dibaca
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NOP BARU / UNMAPPED DETECTED WARNING BANNER */}
      {unassignedNops.length > 0 && (
        <div className="p-4 bg-gradient-to-r from-rose-50 to-amber-50 border-2 border-rose-200 rounded-2xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-rose-600 text-white rounded-xl shadow-xs shrink-0 mt-0.5 md:mt-0 animate-pulse">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-black text-rose-950 text-sm">⚠️ Terdeteksi {unassignedNops.length} NOP Baru Belum Ditentukan Lingkungan</h4>
              <p className="text-xs text-rose-800 font-semibold mt-1">
                Data SPPT ini tidak akan dihitung masuk ke rekapitulasi lingkungan mana pun sebelum Anda memetakan nomor lingkungannya secara manual.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              setSelectedLingkungan('all');
              setSelectedStatusFilter('all');
              setSearchQuery('');
              setSelectedNopClassification('nop_baru');
              setActiveTab('detail_sppt');
              notify(`Menampilkan ${unassignedNops.length} NOP Baru. Silakan klik tombol edit (ikon pensil kuning) pada baris tabel untuk memetakan lingkungannya!`, 'info');
            }}
            className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-black rounded-xl shadow-md cursor-pointer transition-all hover:scale-102 flex items-center gap-1.5 shrink-0 self-start md:self-center"
          >
            <span>Petakan Sekarang</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Cards — 2x2 Mobile Above-the-Fold */}
      <div className={`grid grid-cols-2 ${isKepling ? 'lg:grid-cols-5' : 'lg:grid-cols-3 xl:grid-cols-6'} gap-3`}>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-xs space-y-1.5 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 truncate">Total Ketetapan</span>
            <div className="w-7 h-7 bg-slate-100 text-slate-600 rounded-lg flex items-center justify-center shrink-0">
              <Coins className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-sm sm:text-base font-bold text-[#0F172A] tabular-nums tracking-tight truncate mt-1" title={formatRupiah(kelurahanTotals.targetNominal)}>
            {formatRupiah(kelurahanTotals.targetNominal)}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {selectedLingkungan === 'all' ? '24 Lingkungan' : `Target Lingk. ${selectedLingkungan}`}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-xs space-y-1.5 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 truncate">Realisasi Bayar</span>
            <div className="w-7 h-7 bg-emerald-50 text-[#059669] rounded-lg flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-sm sm:text-base font-bold text-[#0F172A] tabular-nums tracking-tight truncate mt-1" title={formatRupiah(kelurahanTotals.realisasiNominal)}>
            {formatRupiah(kelurahanTotals.realisasiNominal)}
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold tabular-nums">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>{kelurahanTotals.persentaseRealisasi.toFixed(2)}%</span>
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-xs space-y-1.5 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 truncate">Sisa Tunggakan</span>
            <div className="w-7 h-7 bg-amber-50 text-amber-700 rounded-lg flex items-center justify-center shrink-0">
              <XCircle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-sm sm:text-base font-bold text-[#0F172A] tabular-nums tracking-tight truncate mt-1" title={formatRupiah(kelurahanTotals.sisaNominal)}>
            {formatRupiah(kelurahanTotals.sisaNominal)}
          </div>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold tabular-nums">
            Sisa {(100 - kelurahanTotals.persentaseRealisasi).toFixed(2)}%
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-xs space-y-1.5 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 truncate">WP Lunas</span>
            <div className="w-7 h-7 bg-emerald-50 text-[#059669] rounded-lg flex items-center justify-center shrink-0">
              <BarChart3 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-sm sm:text-base font-bold text-[#0F172A] tabular-nums tracking-tight truncate mt-1">
            {kelurahanTotals.wpLunas.toLocaleString('id-ID')}{' '}
            <span className="text-[11px] text-slate-500 font-normal">/ {kelurahanTotals.totalWp.toLocaleString('id-ID')}</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
            <div className="bg-[#059669] h-full rounded-full" style={{ width: `${kelurahanTotals.persentaseWpLunas}%` }} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('rekap_bermasalah')}
          title="Klik untuk membuka Diagram, Rekap & Daftar NOP Bermasalah"
          className="bg-white p-3.5 rounded-xl border border-slate-200/80 hover:border-rose-300 shadow-xs space-y-1.5 overflow-hidden text-left transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 truncate">NOP Bermasalah</span>
            <div className="w-7 h-7 bg-rose-50 text-rose-700 rounded-lg flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="text-sm sm:text-base font-bold text-[#0F172A] tabular-nums tracking-tight truncate mt-1">
            {kelurahanTotals.totalBermasalah.toLocaleString('id-ID')} <span className="text-[11px] text-slate-500 font-normal">NOP</span>
          </div>
          <div className="text-[11px] text-rose-700 font-semibold flex items-center justify-between gap-1">
            <span className="truncate">Lihat Detail</span>
            <ChevronRight className="w-3.5 h-3.5 text-rose-500 group-hover:translate-x-0.5 transition-transform shrink-0" />
          </div>
        </button>

        {/* Progres Bulanan PBB (Hanya untuk Super Admin / Kasi Pemerintahan, disembunyikan untuk Akun Kepling) */}
        {!isKepling && (
          <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-xs space-y-1.5 overflow-hidden">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-slate-500 truncate">Progres Bulan Ini</span>
              <div className="w-7 h-7 bg-slate-100 text-slate-600 rounded-lg flex items-center justify-center shrink-0">
                <Calendar className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="text-sm sm:text-base font-bold text-[#0F172A] tabular-nums tracking-tight truncate mt-1" title={formatRupiah(monthlyProgress.nominalBulanIni)}>
              {formatRupiah(monthlyProgress.nominalBulanIni)}
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold tabular-nums">
              <TrendingUp className="w-3 h-3 shrink-0" />
              <span>+{monthlyProgress.persentaseKenaikan.toFixed(1)}%</span>
            </span>
          </div>
        )}
      </div>

      {/* Dedikasi Perbandingan Wajib Pajak Panel */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#059669]" />
              <span>Perbandingan Target WP vs WP Lunas</span>
            </h4>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
              Tingkat partisipasi &amp; pelunasan Wajib Pajak (SPPT) aktif {selectedLingkungan === 'all' ? 'se-Kelurahan Mangga' : `di Lingkungan ${selectedLingkungan}`}
            </p>
          </div>
          <span className="inline-flex items-center text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 self-start sm:self-center tabular-nums">
            Rasio Pelunasan: {kelurahanTotals.persentaseWpLunas.toFixed(2)}%
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {/* Target Wajib Pajak Stat */}
          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
            <p className="text-[11px] font-medium text-slate-500 truncate">Total SPPT</p>
            <p className="text-base sm:text-lg font-bold text-[#0F172A] tabular-nums mt-0.5">{kelurahanTotals.totalWp.toLocaleString('id-ID')}</p>
            <p className="hidden sm:block text-[11px] text-slate-500 mt-0.5">Terdaftar {selectedYear}</p>
          </div>

          {/* WP Sudah Membayar Stat */}
          <div className="bg-emerald-50/50 p-3 rounded-xl border border-emerald-200/70">
            <p className="text-[11px] font-medium text-emerald-700 truncate">Sudah Lunas</p>
            <p className="text-base sm:text-lg font-bold text-emerald-800 tabular-nums mt-0.5">{kelurahanTotals.wpLunas.toLocaleString('id-ID')}</p>
            <p className="text-[11px] text-emerald-700 font-semibold tabular-nums mt-0.5">{kelurahanTotals.persentaseWpLunas.toFixed(1)}%</p>
          </div>

          {/* Sisa WP Belum Membayar Stat */}
          <div className="bg-amber-50/50 p-3 rounded-xl border border-amber-200/70">
            <p className="text-[11px] font-medium text-amber-700 truncate">Belum Lunas</p>
            <p className="text-base sm:text-lg font-bold text-amber-800 tabular-nums mt-0.5">{kelurahanTotals.wpBelumLunas.toLocaleString('id-ID')}</p>
            <p className="text-[11px] text-amber-700 font-semibold tabular-nums mt-0.5">{(100 - kelurahanTotals.persentaseWpLunas).toFixed(1)}%</p>
          </div>
        </div>

        {/* Clean Progress Bar */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-emerald-700 tabular-nums">Lunas: {kelurahanTotals.wpLunas.toLocaleString('id-ID')} WP</span>
            <span className="text-slate-500 tabular-nums">Belum: {kelurahanTotals.wpBelumLunas.toLocaleString('id-ID')} WP</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
            <div
              className="bg-[#059669] h-full rounded-full transition-all duration-300"
              style={{ width: `${kelurahanTotals.persentaseWpLunas}%` }}
            />
          </div>
        </div>
      </div>

      {/* Sub Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 pt-2 pb-2 rounded-xl shadow-2xs print:hidden overflow-x-auto">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('rekap_lingkungan')}
            className={`py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'rekap_lingkungan'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4" />
              <span>
                {isKepling
                  ? `Rekapitulasi Lingkungan ${keplingLingkunganNum}`
                  : 'Rekapitulasi 24 Lingkungan'}
              </span>
            </span>
          </button>

          <button
            onClick={() => setActiveTab('grafik_tren')}
            className={`py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'grafik_tren'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>Grafik &amp; Tren Realisasi</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-black">
                Visual
              </span>
            </span>
          </button>

          <button
            onClick={() => setActiveTab('detail_sppt')}
            className={`py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'detail_sppt'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4" />
              <span>Detail SPPT Per Wajib Pajak</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800">
                {filteredSpptList.length}
              </span>
            </span>
          </button>

          <button
            onClick={() => setActiveTab('rekap_bermasalah')}
            className={`py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'rekap_bermasalah'
                ? 'border-rose-600 text-rose-800 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Diagram &amp; Rekap NOP Bermasalah</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-rose-100 text-rose-800 font-black">
                {kelurahanTotals.totalBermasalah}
              </span>
            </span>
          </button>

          {canManageWp && (
            <button
              onClick={() => setActiveTab('import_csv')}
              className={`py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeSubTab === 'import_csv'
                  ? 'border-emerald-600 text-emerald-800 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2">
                <Upload className="w-4 h-4" />
                <span>Import / Paste Spreadsheet</span>
              </span>
            </button>
          )}
        </div>

        {/* Sync Status Badge */}
        <div className="flex items-center gap-2 py-2 pr-2 shrink-0 self-end sm:self-center">
          {unsyncedItems.length === 0 ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-bold shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Tersinkronisasi Firebase</span>
              {lastSyncTime && (
                <span className="text-[10px] text-slate-500 font-normal">
                  (Pukul {lastSyncTime})
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-extrabold shadow-3xs">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{unsyncedItems.length} Data Belum Sinkron</span>
              </div>
              <button
                onClick={() => handleManualSync()}
                disabled={isSyncing}
                className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[10px] font-black rounded-lg transition-colors cursor-pointer flex items-center gap-1 shadow-3xs"
                title="Tekan untuk sinkronisasikan data lokal Anda ke Firebase sekarang!"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Sinkronkan</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SUB-TAB 1: REKAPITULASI LINGKUNGAN */}
      {activeSubTab === 'rekap_lingkungan' && (
        <div id="lembar-cetak-rekap-pbb" className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-4 uppercase">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-slate-500" />
              <span className="text-xs font-bold text-slate-700 uppercase">Filter &amp; Urutan:</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Year Filter */}
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/80 text-xs font-bold text-emerald-900">
                <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                <span>Tahun:</span>
                <select
                  value={selectedYear}
                  onChange={(e) => handleYearChange(parseInt(e.target.value, 10))}
                  className="bg-white border border-emerald-300 text-emerald-950 font-black rounded px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer text-xs"
                >
                  {selectableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr} {yr === currentWibYear ? '(Aktif WIB)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Lingkungan Filter */}
              {isKepling && keplingLingkunganNum ? (
                <span className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-black text-emerald-900">
                  👑 Lingkungan {keplingLingkunganNum} (Wilayah Anda)
                </span>
              ) : (
                <select
                  value={selectedLingkungan}
                  onChange={(e) => setSelectedLingkungan(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">Semua Lingkungan (1 - 24)</option>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={String(n)}>
                      Lingkungan {n}
                    </option>
                  ))}
                </select>
              )}

              {/* Sort By */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="persentase">Urutkan: Capaian nominal tertinggi (%)</option>
                <option value="target">Urutkan: Target terbesar (Rp)</option>
                <option value="wp_lunas_pct">Urutkan: Rasio WP Lunas tertinggi (%)</option>
                <option value="wp_lunas_qty">Urutkan: Jumlah WP Lunas terbanyak</option>
                <option value="lingkungan">Urutkan: Nomor Lingkungan</option>
              </select>

              {/* Order */}
              <button
                onClick={() => setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
              >
                {sortOrder === 'desc' ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                <span>{sortOrder === 'desc' ? 'Tinggi ke Rendah' : 'Rendah ke Tinggi'}</span>
              </button>
            </div>
          </div>

          {/* Visual Chart: Ringkasan Realisasi PBB Per Lingkungan Dinamis Sesuai Kriteria */}
          <div className="bg-slate-50/80 rounded-2xl border border-slate-200 p-4 sm:p-5 print:hidden space-y-3 shadow-2xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h4 className="text-xs sm:text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{chartConfig.title}</span>
                </h4>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  Metrik Aktif: <span className="font-extrabold text-emerald-800 bg-emerald-100/80 border border-emerald-300 px-1.5 py-0.5 rounded text-[10px]">{chartConfig.badge}</span>
                </p>
              </div>

              {/* Quick Metric Selector Pill Buttons */}
              <div className="flex flex-wrap items-center gap-1 bg-slate-200/80 p-1 rounded-xl self-start lg:self-auto border border-slate-300/70">
                <button
                  type="button"
                  onClick={() => setSortBy('persentase')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    sortBy === 'persentase'
                      ? 'bg-emerald-700 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="Tampilkan & urutkan capaian nominal terbayar (%)"
                >
                  % Capaian Nominal
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('wp_lunas_pct')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    sortBy === 'wp_lunas_pct'
                      ? 'bg-emerald-700 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="Tampilkan & urutkan rasio kepatuhan WP Lunas (%)"
                >
                  % Rasio WP Lunas
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('target')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    sortBy === 'target'
                      ? 'bg-emerald-700 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="Tampilkan & urutkan target nominal PBB (Rp)"
                >
                  Target PBB (Rp)
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('wp_lunas_qty')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    sortBy === 'wp_lunas_qty'
                      ? 'bg-emerald-700 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="Tampilkan & urutkan jumlah jiwa/WP yang sudah lunas"
                >
                  Jumlah WP Lunas
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('lingkungan')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    sortBy === 'lingkungan'
                      ? 'bg-emerald-700 text-white shadow-2xs font-black'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="Urutkan berurutan nomor Lingkungan 1 s/d 24"
                >
                  No. Lingkungan
                </button>
              </div>
            </div>
            
            <div className="h-52 w-full pt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={filteredSummaryByLingkungan}
                  margin={{ top: 16, right: 14, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="lingkungan"
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) => `Ling ${val}`}
                    tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={sortBy === 'target' ? 76 : 48}
                    domain={chartConfig.yDomain}
                    tickFormatter={chartConfig.yTickFormatter}
                    tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
                  />
                  <RechartsTooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.1)' }}
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return chartConfig.renderTooltip(data);
                      }
                      return null;
                    }}
                  />
                  <Bar
                    dataKey={chartConfig.dataKey}
                    shape={<LollipopBarShape stemWidth={2.5} dotRadius={5.5} />}
                    maxBarSize={32}
                  >
                    {filteredSummaryByLingkungan.map((entry, index) => {
                      const fill = chartConfig.getBarColor(entry);
                      return <Cell key={`cell-${entry.lingkungan || index}`} fill={fill} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            
            {/* Dynamic Legend based on selected criteria */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-200/70 text-[10px] text-slate-600 font-bold">
              <span className="text-slate-400 font-normal">Keterangan Klasifikasi:</span>
              {chartConfig.legend.map((item, idx) => (
                <span key={idx} className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0 shadow-3xs" style={{ backgroundColor: item.color }} />
                  <span>{item.label}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Table Capaian Per Lingkungan dengan Kolom Aktif yang Selaras */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-100 text-slate-700 uppercase font-black tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-3.5 px-4 text-center w-12">No</th>
                  <th 
                    className={`py-3.5 px-4 cursor-pointer hover:bg-slate-200 transition-colors ${sortBy === 'lingkungan' ? 'bg-emerald-100/70 text-emerald-950 font-black' : ''}`}
                    onClick={() => {
                      setSortBy('lingkungan');
                      setSortOrder(sortBy === 'lingkungan' && sortOrder === 'asc' ? 'desc' : 'asc');
                    }}
                    title="Klik untuk mengurutkan berdasarkan nomor lingkungan"
                  >
                    <div className="flex items-center gap-1">
                      <span>Lingkungan</span>
                      {sortBy === 'lingkungan' && <span>{sortOrder === 'desc' ? '▼' : '▲'}</span>}
                    </div>
                  </th>
                  <th 
                    className={`py-3.5 px-4 text-center cursor-pointer hover:bg-slate-200 transition-colors ${sortBy === 'wp_lunas_pct' || sortBy === 'wp_lunas_qty' ? 'bg-emerald-100/70 text-emerald-950 font-black' : ''}`}
                    onClick={() => {
                      setSortBy(sortBy === 'wp_lunas_pct' ? 'wp_lunas_qty' : 'wp_lunas_pct');
                      setSortOrder('desc');
                    }}
                    title="Klik untuk mengurutkan berdasarkan WP Lunas / Rasio WP Lunas"
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>WP Lunas (% Rasio)</span>
                      {(sortBy === 'wp_lunas_pct' || sortBy === 'wp_lunas_qty') && <span>{sortOrder === 'desc' ? '▼' : '▲'}</span>}
                    </div>
                  </th>
                  <th 
                    className={`py-3.5 px-4 text-right cursor-pointer hover:bg-slate-200 transition-colors ${sortBy === 'target' ? 'bg-emerald-100/70 text-emerald-950 font-black' : ''}`}
                    onClick={() => {
                      setSortBy('target');
                      setSortOrder(sortBy === 'target' && sortOrder === 'desc' ? 'asc' : 'desc');
                    }}
                    title="Klik untuk mengurutkan berdasarkan Target Ketetapan Nominal PBB"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Target PBB (Rp)</span>
                      {sortBy === 'target' && <span>{sortOrder === 'desc' ? '▼' : '▲'}</span>}
                    </div>
                  </th>
                  <th className="py-3.5 px-4 text-right">Terbayar (Rp)</th>
                  <th className="py-3.5 px-4 text-right">Sisa Terutang (Rp)</th>
                  <th 
                    className={`py-3.5 px-4 text-center w-48 cursor-pointer hover:bg-slate-200 transition-colors ${sortBy === 'persentase' ? 'bg-emerald-100/70 text-emerald-950 font-black' : ''}`}
                    onClick={() => {
                      setSortBy('persentase');
                      setSortOrder(sortBy === 'persentase' && sortOrder === 'desc' ? 'asc' : 'desc');
                    }}
                    title="Klik untuk mengurutkan berdasarkan % Capaian Realisasi Nominal"
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>% Capaian Realisasi</span>
                      {sortBy === 'persentase' && <span>{sortOrder === 'desc' ? '▼' : '▲'}</span>}
                    </div>
                  </th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-800">
                {filteredSummaryByLingkungan.map((row, idx) => {
                  let statusBadgeClass = 'bg-rose-100 text-rose-800 border-rose-200';
                  let statusLabel = 'Rendah (< 50%)';

                  if (row.persentaseRealisasi >= 75) {
                    statusBadgeClass = 'bg-emerald-100 text-emerald-900 border-emerald-300';
                    statusLabel = 'Tinggi (≥ 75%)';
                  } else if (row.persentaseRealisasi >= 50) {
                    statusBadgeClass = 'bg-amber-100 text-amber-800 border-amber-200';
                    statusLabel = 'Sedang (51% - 74%)';
                  } else {
                    statusBadgeClass = 'bg-rose-100 text-rose-800 border-rose-200';
                    statusLabel = 'Rendah (< 50%)';
                  }

                  const isOwnLingkungan = isKepling && row.lingkungan === keplingLingkunganNum;

                  return (
                    <tr
                      key={row.lingkungan}
                      onClick={() => {
                        setSelectedLingkungan(String(row.lingkungan));
                        setActiveTab('detail_sppt');
                      }}
                      className={`transition-colors cursor-pointer group ${
                        isOwnLingkungan
                          ? 'bg-amber-50/80 hover:bg-amber-100/90 font-bold border-l-4 border-amber-500 shadow-2xs'
                          : 'hover:bg-emerald-50/60'
                      }`}
                      title={`Klik untuk melihat detail SPPT Wajib Pajak Lingkungan ${row.lingkungan}`}
                    >
                      <td className="py-3 px-4 text-center font-bold text-slate-500">
                        {isOwnLingkungan ? '⭐' : idx + 1}
                      </td>
                      <td className="py-3 px-4 font-black text-slate-900 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>Lingkungan {row.lingkungan}</span>
                          {isOwnLingkungan && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 border border-amber-300 text-[10px] font-black uppercase">
                              👑 Lingkungan Anda
                            </span>
                          )}
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 transition-colors print:hidden" />
                      </td>
                      <td className={`py-3 px-4 text-center ${sortBy === 'wp_lunas_pct' || sortBy === 'wp_lunas_qty' ? 'bg-emerald-50/70 font-black' : 'font-semibold'}`}>
                        <div className="flex flex-col items-center gap-0.5">
                          <div>
                            <span className="text-emerald-700 font-black">{row.wpLunas}</span>
                            <span className="text-slate-400 text-xs font-normal"> / {row.totalWp}</span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            row.persentaseWpLunas >= 80 
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                              : row.persentaseWpLunas >= 50 
                              ? 'bg-teal-100 text-teal-800' 
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {row.persentaseWpLunas.toFixed(1)}% Lunas
                          </span>
                        </div>
                      </td>
                      <td className={`py-3 px-4 text-right font-semibold ${sortBy === 'target' ? 'bg-blue-50/70 font-black text-blue-950' : 'text-slate-700'}`}>
                        {formatRupiah(row.targetNominal)}
                      </td>
                      <td className="py-3 px-4 text-right font-black text-emerald-700">{formatRupiah(row.realisasiNominal)}</td>
                      <td className="py-3 px-4 text-right text-slate-500 font-medium">{formatRupiah(row.sisaNominal)}</td>
                      <td className={`py-3 px-4 ${sortBy === 'persentase' ? 'bg-emerald-50/70 font-black' : ''}`}>
                        <div className="space-y-1">
                          <div className="flex justify-between items-center text-xs font-bold">
                            <span className={`font-black ${
                              row.persentaseRealisasi >= 75
                                ? 'text-emerald-800'
                                : row.persentaseRealisasi >= 50
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}>{row.persentaseRealisasi.toFixed(1)}%</span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200/60">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                row.persentaseRealisasi >= 75
                                  ? 'bg-emerald-600'
                                  : row.persentaseRealisasi >= 50
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.min(100, row.persentaseRealisasi)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusBadgeClass}`}>
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-900 text-white font-black text-xs sm:text-sm border-t-2 border-slate-700">
                <tr>
                  <td colSpan={2} className="py-3.5 px-4 text-right uppercase">
                    {isKepling ? `TOTAL LINGKUNGAN ${keplingLingkunganNum}:` : 'TOTAL KELURAHAN MANGGA:'}
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    {kelurahanTotals.wpLunas.toLocaleString('id-ID')} / {kelurahanTotals.totalWp.toLocaleString('id-ID')}
                  </td>
                  <td className="py-3.5 px-4 text-right">{formatRupiah(kelurahanTotals.targetNominal)}</td>
                  <td className="py-3.5 px-4 text-right text-emerald-400">{formatRupiah(kelurahanTotals.realisasiNominal)}</td>
                  <td className="py-3.5 px-4 text-right text-amber-300">{formatRupiah(kelurahanTotals.sisaNominal)}</td>
                  <td className="py-3.5 px-4 text-center text-emerald-300">{kelurahanTotals.persentaseRealisasi.toFixed(2)}%</td>
                  <td className="py-3.5 px-4 text-center">
                    <span className="px-2 py-0.5 bg-emerald-700 text-white rounded text-[10px] font-bold">TOTAL</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Rekap Total Capaian Kepatuhan PBB 24 Lingkungan (Grid & Tabel + Salin WA) */}
          {!isKepling && (
            <div className="pt-4 border-t border-slate-200">
              <RekapCapaianPbb24Lingkungan
                overview={livePbbOverview}
                selectedYear={selectedYear}
                onSelectLingkungan={(lingkunganNum) => {
                  setSelectedLingkungan(String(lingkunganNum));
                  setActiveTab('detail_sppt');
                }}
                onShowToast={notify}
                defaultViewMode="grid"
              />
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB: GRAFIK & TREN REALISASI */}
      {activeSubTab === 'grafik_tren' && (
        <React.Suspense fallback={<ComponentLoader label="Memuat grafik tren & komparasi PBB-P2..." minHeight="min-h-[350px]" />}>
          <PbbTrendCharts
            selectedYear={selectedYear}
            selectedLingkungan={selectedLingkungan}
            onSelectLingkungan={setSelectedLingkungan}
            spptList={scopedSpptList}
            summaryByLingkungan={summaryByLingkungan}
            kelurahanTotals={kelurahanTotals}
            isKepling={isKepling}
            keplingLingkunganNum={keplingLingkunganNum}
          />
        </React.Suspense>
      )}

      {/* SUB-TAB: DIAGRAM & REKAP NOP BERMASALAH */}
      {activeSubTab === 'rekap_bermasalah' && (
        <RekapNopBermasalahView
          spptList={scopedSpptList}
          selectedYear={selectedYear}
          isKepling={isKepling}
          keplingLingkunganNum={keplingLingkunganNum}
          canEditWp={canEditWp}
          onManageBermasalah={handleOpenBermasalahModal}
          onShowToast={notify}
        />
      )}

      {/* SUB-TAB 2: DETAIL SPPT PER WP */}
      {activeSubTab === 'detail_sppt' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-4">
          {/* Quick Statistics Summary Panel */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/60 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-100 text-blue-700 rounded-lg">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] uppercase font-extrabold tracking-wider text-slate-500 leading-none mb-1">Total SPPT PBB</p>
                <p className="text-xs sm:text-sm font-black text-slate-800">
                  {subTabSummary.totalCount.toLocaleString('id-ID')}{' '}
                  <span className="text-xs font-normal text-slate-500">Ketetapan</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 border-t md:border-t-0 md:border-l border-slate-200 pt-2.5 md:pt-0 md:pl-4">
              <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-lg">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] uppercase font-extrabold tracking-wider text-emerald-800 leading-none mb-1">Total SPPT Lunas</p>
                <p className="text-xs sm:text-sm font-black text-emerald-950">
                  {subTabSummary.lunasCount.toLocaleString('id-ID')}{' '}
                  <span className="text-xs font-normal text-slate-500">WP ({formatRupiah(subTabSummary.lunasNominal)})</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 border-t md:border-t-0 md:border-l border-slate-200 pt-2.5 md:pt-0 md:pl-4">
              <div className="p-2.5 bg-rose-100 text-rose-700 rounded-lg animate-pulse">
                <XCircle className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <p className="text-[10px] uppercase font-extrabold tracking-wider text-rose-800 leading-none mb-1">Sisa Tunggakan SPPT</p>
                <p className="text-xs sm:text-sm font-black text-rose-950">
                  {subTabSummary.belumCount.toLocaleString('id-ID')}{' '}
                  <span className="text-xs font-normal text-slate-500">WP ({formatRupiah(subTabSummary.belumNominal)})</span>
                </p>
              </div>
            </div>
          </div>

          {/* Search, Filter, and Mass Actions */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-auto sm:flex-1 min-w-0 sm:min-w-[240px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari Nama WP, NOP, atau Alamat Objek Pajak..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Year Filter */}
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 text-xs font-bold text-emerald-900">
                  <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Tahun:</span>
                  <select
                    value={selectedYear}
                    onChange={(e) => handleYearChange(parseInt(e.target.value, 10))}
                    className="bg-white border border-emerald-300 text-emerald-950 font-black rounded-lg px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer text-xs"
                  >
                    {selectableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr} {yr === currentWibYear ? '(Aktif WIB)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={selectedStatusFilter}
                  onChange={(e) => setSelectedStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">Semua Status</option>
                  <option value="lunas">Khusus Sudah Bayar (Lunas)</option>
                  <option value="belum">Khusus Belum Bayar</option>
                  <option value="bermasalah">Khusus Bermasalah</option>
                </select>

                <select
                  value={selectedNopClassification}
                  onChange={(e) => setSelectedNopClassification(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-indigo-300 text-xs font-bold text-indigo-900 bg-indigo-50/50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  title="Klasifikasi NOP Lapangan (Buku, Blok, Prioritas Penagihan)"
                >
                  <option value="all">📁 Semua Golongan NOP</option>
                  {!isKepling && (
                    <option value="nop_baru" className="text-rose-600 font-black">
                      🆕 NOP BARU (Belum Masuk Lingkungan)
                    </option>
                  )}
                  <option value="bermasalah" className="text-rose-700 font-black bg-rose-50">❌ NOP BERMASALAH (Laporan Lapangan)</option>
                  <option value="diskon_pembayaran" className="text-emerald-700 font-black bg-emerald-50">🏷️ Mendapat Diskon / Keringanan Pembayaran (Stimulus PBB)</option>
                  <option value="buku_1">📗 Buku 1 (Ketetapan ≤ Rp 100rb)</option>
                  <option value="buku_2">📘 Buku 2 (Rp 100rb - Rp 500rb)</option>
                  <option value="buku_3">📙 Buku 3 (Rp 500rb - Rp 2jt)</option>
                  <option value="buku_4_5">🟥 Buku 4 &amp; 5 (Komersial &gt; Rp 2jt)</option>
                  <option value="menunggak_besar">⚠️ Tunggakan Besar (≥ Rp 500rb)</option>
                  <option value="menunggak_kecil">💸 Tunggakan Kecil (&lt; Rp 500rb)</option>
                  <option value="blok_ganjil">🔢 Blok NOP Ganjil</option>
                  <option value="blok_genap">🔢 Blok NOP Genap</option>
                </select>

                {isKepling ? (
                  <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-black text-emerald-900 flex items-center gap-2 shadow-xs">
                    <span>👑 Lingkungan {keplingLingkunganNum} (Wilayah Anda)</span>
                  </div>
                ) : (
                  <select
                    value={selectedLingkungan}
                    onChange={(e) => setSelectedLingkungan(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="all">Semua Lingkungan (1-24)</option>
                    {spptList.some(item => item.lingkungan === 0) && (
                      <option value="0" className="text-rose-600 font-extrabold bg-rose-50">⚠️ TERDETEKSI NOP BARU (0)</option>
                    )}
                    {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={String(n)}>
                        Lingkungan {n}
                      </option>
                    ))}
                  </select>
                )}

                {canManageWp && (searchQuery || selectedLingkungan !== 'all' || selectedNopClassification !== 'all') && filteredSpptList.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-1 bg-amber-50 border border-amber-200 px-2 py-1 rounded-xl shadow-xs">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-amber-700" />
                      <span className="text-[10px] font-black text-amber-800 uppercase mr-1">Koreksi Massal:</span>
                      <select
                        onChange={(e) => {
                          const strVal = e.target.value;
                          if (strVal === "move_to_0") {
                            handleBatchUpdateLingkungan(0);
                            e.target.value = "0";
                          } else {
                            const val = parseInt(strVal, 10);
                            if (val > 0) {
                              handleBatchUpdateLingkungan(val);
                              e.target.value = "0"; // reset dropdown
                            }
                          }
                        }}
                        className="bg-white border border-amber-300 text-amber-950 font-black rounded px-2 py-0.5 text-[10px] cursor-pointer"
                      >
                        <option value="0">Pindah Ke Lingk...</option>
                        <option value="move_to_0" className="text-rose-600 font-bold">⚠️ Lingkungan 0 (NOP Baru)</option>
                        {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>Lingkungan {n}</option>
                        ))}
                      </select>
                    </div>

                    {/* Batch Delete Filtered Items Button */}
                    <button
                      type="button"
                      onClick={handleBatchDeleteFilteredSppt}
                      className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-[10px] rounded-xl transition-all cursor-pointer flex items-center gap-1 shadow-2xs shrink-0"
                      title={`Hapus Permanen ${filteredSpptList.length} data yang sedang terfilter`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus {filteredSpptList.length} Data Terfilter</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleManualSync()}
                  disabled={isSyncing}
                  title="Sinkronisasi Data Real-time (Firestore & Server Buffer)"
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-98 border border-slate-300 text-slate-800 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Data'}</span>
                </button>

                {canManageWp && (
                  <button
                    onClick={handleOpenAddModal}
                    className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Tambah WP Baru</span>
                  </button>
                )}
              </div>
            </div>
          </div>


          {/* Mobile Scroll Hint Banner */}
          <div className="flex sm:hidden items-center justify-between gap-2 px-3 py-2 bg-amber-50 text-amber-900 text-[11px] font-bold rounded-xl border border-amber-200">
            <span className="flex items-center gap-1">
              ↔️ Geser tabel ke kanan untuk melihat Tombol Hapus 🗑️ &amp; Edit ✏️
            </span>
            <span className="text-amber-800 font-extrabold shrink-0">{filteredSpptList.length} Data</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-100 text-slate-700 uppercase font-black tracking-wider text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3 text-center w-10">No</th>
                  <th className="py-3 px-3">NOP</th>
                  <th className="py-3 px-3">Nama Wajib Pajak (WP)</th>
                  <th className="py-3 px-3">Alamat Objek Pajak</th>
                  <th className="py-3 px-3 text-center">Buku</th>
                  <th className="py-3 px-3 text-right">PBB Terutang (Rp)</th>
                  <th className="py-3 px-3 text-right">Realisasi Bayar (Rp)</th>
                  <th className="py-3 px-3 text-center">% Bayar</th>
                  <th className="py-3 px-3 text-center">Lingk.</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-center print:hidden">Aksi &amp; Kontrol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-800">
                {filteredSpptList.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-500 font-medium">
                      Tidak ada data SPPT PBB yang cocok dengan pencarian / filter Anda.
                    </td>
                  </tr>
                ) : (
                  paginatedSpptList.map((item, idx) => {
                    const globalIdx = (currentPage - 1) * itemsPerPage + idx + 1;
                    const effStatus = getEffectivePbbStatus(item, selectedYear);
                    const effBermasalah = effStatus === 'Bermasalah';
                    const effPaid = effStatus === 'Sudah Bayar' ? getEffectivePbbJumlahBayar(item, selectedYear) : 0;
                    return (
                      <tr 
                        key={item.id} 
                      className={`hover:bg-slate-50 transition-colors ${
                        item.lingkungan === 0 
                          ? 'bg-rose-50/70 border-l-4 border-l-rose-500' 
                          : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center font-bold text-slate-400">{globalIdx}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-700">{item.nop}</td>
                      <td className="py-2.5 px-3 font-black text-slate-900">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span>{item.namaWp}</span>
                          {item.lingkungan === 0 && (
                            <span className="px-2 py-0.5 rounded text-[8px] font-black bg-rose-600 text-white animate-pulse border border-rose-700 whitespace-nowrap">
                              🆕 NOP BARU
                            </span>
                          )}
                          {(
                            Boolean(item.isDiskon) ||
                            Boolean(item.diskonPembayaran && item.diskonPembayaran > 0) ||
                            Boolean(item.persenDiskon && item.persenDiskon > 0) ||
                            (effStatus === 'Sudah Bayar' && effPaid > 0 && effPaid < item.pbbTerutang) ||
                            (item.keterangan && /diskon|stimulus|keringanan|potongan|bebas denda|bebas pbb/i.test(item.keterangan))
                          ) && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300 flex items-center gap-1 whitespace-nowrap" title="Mendapat Diskon / Keringanan Pembayaran PBB">
                              🏷️ DISKON
                            </span>
                          )}
                          {effStatus === 'Sudah Bayar' && effPaid > item.pbbTerutang && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-purple-100 text-purple-900 border border-purple-300 flex items-center gap-1 whitespace-nowrap" title={`Termasuk Denda Keterlambatan Pembayaran PBB (+${formatRupiah(effPaid - item.pbbTerutang)})`}>
                              ⚡ +DENDA
                            </span>
                          )}
                          {effBermasalah && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-100 text-rose-900 border border-rose-300 inline-flex items-center gap-1 max-w-[230px]"
                              title={item.masalahNote || 'Laporan kendala lapangan'}
                            >
                              <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                              <span className="shrink-0">! BERMASALAH</span>
                              {item.masalahNote && (
                                <span className="truncate font-semibold text-rose-700">
                                  — {item.masalahNote}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 text-xs">{item.alamatOp}</td>
                      <td className="py-2.5 px-3 text-center font-semibold text-slate-500">{item.buku}</td>
                      <td className="py-2.5 px-3 text-right font-black text-slate-800">{formatRupiah(item.pbbTerutang)}</td>
                      <td className="py-2.5 px-3 text-right font-black text-emerald-700">
                        {effStatus !== 'Sudah Bayar' ? 'Rp 0' : formatRupiah(effPaid)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-black">
                        {(() => {
                          if (effStatus !== 'Sudah Bayar') return <span className="text-rose-600">0%</span>;
                          const pct = item.pbbTerutang > 0 ? (effPaid / item.pbbTerutang) * 100 : 100;
                          if (pct < 99.95) {
                            return (
                              <div className="flex flex-col items-center leading-none gap-0.5">
                                <span className="text-amber-600 font-extrabold">{Math.round(pct)}%</span>
                                <span className="text-[8px] font-black px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded border border-amber-200 uppercase tracking-tight scale-90">Potong</span>
                              </div>
                            );
                          } else if (pct > 100.05) {
                            const diffPct = Math.round(pct - 100);
                            return (
                              <div className="flex flex-col items-center leading-none gap-0.5">
                                <span className="text-purple-700 font-black">{Math.round(pct)}%</span>
                                <span className="text-[8px] font-black px-1.5 py-0.5 bg-purple-100 text-purple-900 rounded border border-purple-300 uppercase tracking-tight scale-90" title={`Termasuk Denda Keterlambatan +${diffPct}%`}>
                                  +{diffPct}% Denda
                                </span>
                              </div>
                            );
                          }
                          return <span className="text-emerald-700">100%</span>;
                        })()}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold">
                        {item.lingkungan === 0 ? (
                          <span className="text-rose-600 font-extrabold text-[11px] animate-pulse">Belum Dipetakan</span>
                        ) : (
                          `Lingk ${item.lingkungan}`
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black border ${
                            effStatus === 'Sudah Bayar'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : effStatus === 'Bermasalah'
                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                              : 'bg-red-100 text-red-800 border-red-200'
                          }`}
                        >
                          {effStatus === 'Sudah Bayar' ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>LUNAS</span>
                            </>
                          ) : effStatus === 'Bermasalah' ? (
                            <>
                              <AlertTriangle className="w-3 h-3 text-amber-700" />
                              <span>BERMASALAH</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3 text-red-600" />
                              <span>BELUM</span>
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center print:hidden">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {isKepling ? (
                            <>
                              {/* Pindah Lingkungan Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenPindahLingkunganModal(item)}
                                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10px] font-black transition-all shadow-xs flex items-center gap-1 cursor-pointer border border-amber-400"
                                title="Pindah Lingkungan NOP"
                              >
                                <MapPin className="w-3 h-3" />
                                <span>Pindah Lingkungan</span>
                              </button>

                              {/* NOP Bermasalah Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenBermasalahModal(item)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all shadow-xs flex items-center gap-1 cursor-pointer border ${
                                  effBermasalah
                                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700 animate-pulse'
                                    : 'bg-slate-100 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-slate-700 border-slate-300'
                                }`}
                                title={
                                  effBermasalah
                                    ? `Masalah: ${item.masalahNote || 'Bermasalah'} — Klik untuk ubah atau cabut status`
                                    : 'Klik untuk memilih jenis masalah atau ketik masalah NOP'
                                }
                              >
                                <AlertTriangle className="w-3 h-3" />
                                <span>{effBermasalah ? 'NOP Bermasalah' : 'Tandai Bermasalah'}</span>
                              </button>
                            </>
                          ) : canEditWp ? (
                            <>
                              {/* Toggle status button */}
                              <button
                                onClick={() => handleToggleStatusWp(item.id)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                                  effStatus === 'Sudah Bayar'
                                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                                    : effStatus === 'Bermasalah'
                                    ? 'bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-2xs'
                                }`}
                                title={
                                  effStatus === 'Sudah Bayar'
                                    ? `Ubah status ${selectedYear} ke Belum Bayar`
                                    : effStatus === 'Bermasalah'
                                    ? 'Kelola status Bermasalah NOP'
                                    : `Tandai Lunas / Sudah Bayar untuk ${selectedYear}`
                                }
                              >
                                {effStatus === 'Sudah Bayar'
                                  ? 'Ubah Belum'
                                  : effStatus === 'Bermasalah'
                                  ? 'Kelola Masalah'
                                  : 'Tandai Lunas'}
                              </button>

                              {/* Edit & Pindah Lingkungan button */}
                              <button
                                onClick={() => handleOpenEditModal(item)}
                                className={`p-1 rounded-lg cursor-pointer transition-colors ${
                                  item.lingkungan === 0
                                    ? 'bg-rose-600 text-white hover:bg-rose-700 border border-rose-700 animate-pulse ring-2 ring-rose-400'
                                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300'
                                }`}
                                title={item.lingkungan === 0 ? "⚠️ Klik untuk Petakan Lingkungan Secara Manual" : "Edit / Pindah Lingkungan Data Wajib Pajak"}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete button (Restricted to Superadmin & Kasi) */}
                              {canManageWp && (
                                <button
                                  onClick={() => handleDeleteWpItem(item)}
                                  className="p-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 cursor-pointer transition-colors"
                                  title="Hapus Data Wajib Pajak"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200"
                              title="Kepling hanya berwenang memantau data PBB (Read-only)"
                            >
                              <Eye className="w-3 h-3 text-slate-400" />
                              <span>Hanya Lihat</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Premium & Seamless Pagination Controls */}
          {filteredSpptList.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-slate-700 mt-3">
              <div className="flex items-center gap-4 flex-wrap justify-center sm:justify-start">
                <div>
                  Menampilkan <strong className="text-slate-900">{(currentPage - 1) * itemsPerPage + 1}</strong> s/d{" "}
                  <strong className="text-slate-900">
                    {Math.min(currentPage * itemsPerPage, filteredSpptList.length)}
                  </strong>{" "}
                  dari <strong className="text-slate-900">{filteredSpptList.length}</strong> data Wajib Pajak
                </div>
                <div className="flex items-center gap-1.5 border-l border-slate-300 pl-4">
                  <span className="font-semibold text-slate-500">Baris:</span>
                  <select
                    value={itemsPerPage}
                    onChange={(e) => {
                      setItemsPerPage(parseInt(e.target.value, 10));
                      setCurrentPage(1);
                    }}
                    className="bg-white border border-slate-300 rounded px-1.5 py-0.5 font-bold text-slate-800 cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={250}>250</option>
                    <option value={500}>500</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-lg font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  title="Halaman Pertama"
                >
                  « First
                </button>
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-lg font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  Prev
                </button>
                
                <span className="px-3 py-1 bg-emerald-50 text-emerald-800 font-extrabold rounded-lg border border-emerald-100">
                  Halaman {currentPage} dari {totalPages}
                </span>

                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-lg font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  Next
                </button>
                <button
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-lg font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  title="Halaman Terakhir"
                >
                  Last »
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: IMPORT / PASTE SPREADSHEET */}
      {activeSubTab === 'import_csv' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1 flex-1">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Upload className="w-5 h-5 text-emerald-600" />
                <span>Import atau Sinkronisasi Data SPPT PBB dari Excel / Sheets</span>
              </h2>
              <p className="text-xs text-slate-600">
                Gunakan fasilitas ini untuk menambahkan data master baru atau memperbarui status pembayaran PBB secara massal dari file Excel Anda.
              </p>
            </div>
            
            {/* Target Year Selector for Import */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 text-xs font-bold text-emerald-900 self-start shadow-2xs">
              <Calendar className="w-4 h-4 text-emerald-700" />
              <span>Target Tahun Pajak:</span>
              <select
                value={selectedYear}
                onChange={(e) => handleYearChange(parseInt(e.target.value, 10))}
                className="bg-white border border-emerald-300 text-emerald-950 font-black rounded px-2.5 py-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer text-xs transition-all"
              >
                {selectableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr} {yr === currentWibYear ? '(Aktif WIB)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!mappingPreviewActive ? (
            <>
              {/* Mode Selector */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-1.5 bg-slate-100 rounded-2xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('master');
                    setRawCsvInput('');
                  }}
                  className={`px-4 py-3 rounded-xl text-xs font-bold transition-all flex items-center gap-2 justify-center cursor-pointer ${
                    importMode === 'master'
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <div className="text-left">
                    <p className="font-black text-[11px]">1. Import Master Baru</p>
                    <p className="text-[9px] opacity-80 font-normal">8 Kolom Lengkap</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setImportMode('sync_status');
                    setRawCsvInput('');
                  }}
                  className={`px-4 py-3 rounded-xl text-xs font-bold transition-all flex items-center gap-2 justify-center cursor-pointer ${
                    importMode === 'sync_status'
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                  <div className="text-left">
                    <p className="font-black text-[11px]">2. Sinkron Bayar (NOP)</p>
                    <p className="text-[9px] opacity-80 font-normal">Otomatis Petakan Lingk.</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setImportMode('move_lingkungan');
                    setRawCsvInput('');
                  }}
                  className={`px-4 py-3 rounded-xl text-xs font-bold transition-all flex items-center gap-2 justify-center cursor-pointer ${
                    importMode === 'move_lingkungan'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <div className="text-left">
                    <p className="font-black text-[11px]">3. Pindah Lingkungan Massal</p>
                    <p className="text-[9px] opacity-80 font-normal">Pindah List NOP ke Lingk. Lain</p>
                  </div>
                </button>
              </div>

              {/* Destination Selector (Only for Move Lingkungan mode) */}
              {importMode === 'move_lingkungan' && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-amber-100 rounded-xl text-amber-700">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-black text-amber-900">Pilih Lingkungan Tujuan</p>
                      <p className="text-[10px] text-amber-700">Semua NOP yang Anda tempel di bawah akan dipindahkan ke lingkungan ini.</p>
                    </div>
                  </div>
                  <select
                    value={targetMoveLingkungan}
                    onChange={(e) => setTargetMoveLingkungan(parseInt(e.target.value, 10))}
                    className="w-full sm:w-48 bg-white border-2 border-amber-300 text-amber-950 font-black rounded-xl px-4 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer text-sm shadow-sm"
                  >
                    {Array.from({ length: 24 }, (_, i) => i + 1).map(n => (
                      <option key={n} value={n}>Lingkungan {n}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* File Upload Dropzone */}
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-emerald-700" />
                  <span>Metode A: Unggah File CSV / Excel (.csv, .txt)</span>
                </label>
                <label className="flex flex-col items-center justify-center w-full h-20 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer bg-slate-50 hover:bg-emerald-50/45 hover:border-emerald-500 transition-all">
                  <div className="flex flex-col items-center justify-center py-2.5">
                    <p className="text-xs text-slate-800 font-bold flex items-center gap-1">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                      <span>Klik untuk memilih &amp; membaca File CSV dari Laptop</span>
                    </p>
                    <p className="text-[10px] text-slate-500">Mendukung file teks dipisahkan koma atau tab</p>
                  </div>
                  <input
                    type="file"
                    accept=".csv,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Paste Text Area */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-800 flex items-center gap-1 block">
                    <Plus className="w-4 h-4 text-emerald-700" />
                    <span>Metode B: Tempel (Paste) Salinan Tabel dari Excel</span>
                  </label>
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                    {importMode === 'master' 
                      ? 'Format: NO | NOP | BUKU | NAMA | ALAMAT | PBB | STATUS | LING' 
                      : importMode === 'move_lingkungan'
                      ? 'List NOP (Satu NOP per baris)'
                      : 'Format Bebas: NOP akan dicari otomatis'}
                  </span>
                </div>

                <textarea
                  rows={6}
                  value={rawCsvInput}
                  onChange={(e) => setRawCsvInput(e.target.value)}
                  placeholder={importMode === 'master' 
                    ? `Contoh (Format 8 Kolom):\n1,12.75.010.009.001-0001.0,"IV, V",MULIA MELIALA,JL LETJEN DJAMIN GINTING 88, Rp 2.835.604 ,Belum Bayar,1\n2,12.75.010.009.001-0002.0,"IV, V",PANTAS MELIALA,JL LETJEN DJAMIN GINTING 86, Rp 3.209.724 ,Belum Bayar,1`
                    : importMode === 'move_lingkungan'
                    ? `Tempel/Paste daftar NOP yang ingin dipindahkan ke Lingkungan ${targetMoveLingkungan}:\n12.75.010.009.008-0030.0\n12.75.010.009.008-0045.0\n12.75.010.009.008-0177.0`
                    : `Tempel/Paste kolom dari Excel WP Sudah Bayar Anda (sistem otomatis mencari NOP):\n12.75.010.009.001-0004\tGINTING\tSudah Bayar\n12.75.010.009.001-0016\tOPONG GINTING\tSudah Bayar\n12.75.010.009.002-0002\tMOMIN SITEPU\tSudah Bayar`}
                  className="w-full p-3.5 rounded-xl border border-slate-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50 leading-relaxed"
                />
              </div>

              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-1 text-xs">
                <p className="font-black text-amber-900 flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>{importMode === 'master' ? 'Cara Import Master SPPT:' : importMode === 'move_lingkungan' ? 'Cara Pindah Lingkungan Massal:' : 'Cara Sinkronisasi Massal (Pemetaan NOP):'}</span>
                </p>
                <p className="text-amber-800 text-[11px] leading-relaxed">
                  {importMode === 'master' 
                    ? 'Gunakan opsi ini saat pertama kali mengimpor master database SPPT PBB tahunan Kelurahan Mangga. Jika Anda belum memiliki data lingkungan, Anda bisa mengosongkan kolom lingkungan (data akan disimpan sebagai "NOP BARU" untuk dipetakan massal nanti).'
                    : importMode === 'move_lingkungan'
                    ? `Gunakan opsi ini jika Anda memiliki daftar NOP yang ingin dipindahkan ke suatu lingkungan. Cukup tempel daftar NOP dan pilih Lingkungan ${targetMoveLingkungan}. NOP yang terdaftar di database akan dipindahkan ke Lingkungan ${targetMoveLingkungan}, sedangkan NOP yang belum terdaftar di database akan otomatis ditandai sebagai "Lingkungan 0 (NOP BARU)" agar data lingkungan tujuan tetap akurat.`
                    : 'Gunakan opsi ini jika Excel pembayaran Anda TIDAK memuat kolom lingkungan. Sistem akan mencocokkan NOP di setiap baris dengan database Master SPPT & kode blok NOP Kelurahan Mangga untuk mencari tahu nomor lingkungan aslinya secara otomatis!'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Sistem otomatis mengabaikan baris judul (header) dan karakter rupiah.</span>
                </div>

                <button
                  onClick={handleParseCsvData}
                  disabled={!rawCsvInput.trim()}
                  className={`px-5 py-2.5 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-2 shadow-2xs ${
                    importMode === 'move_lingkungan' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{importMode === 'master' ? 'Proses Impor Master SPPT' : importMode === 'move_lingkungan' ? `Proses Pindah Ke Lingkungan ${targetMoveLingkungan}` : 'Analisis & Petakan Lingkungan (NOP)'}</span>
                </button>
              </div>
            </>
          ) : (
            /* INTERACTIVE MAPPING PREVIEW & REVIEW WIZARD */
            <div className="space-y-4 animate-fade-in">
              <div className={`p-4 rounded-xl border space-y-1 ${
                parsedItems.some(i => i.lingkungan === 0)
                  ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
              }`}>
                <h3 className="text-xs font-black flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Review Hasil Pemetaan Lingkungan &amp; Status Pembayaran PBB</span>
                </h3>
                <div className="text-[11px] leading-relaxed">
                  {importMode === 'move_lingkungan' ? (
                    <p>
                      Total diproses: <b>{parsedItems.length} NOP</b>. Sebanyak{' '}
                      <b className="text-emerald-700">{parsedItems.filter(i => i.lingkungan > 0).length} NOP ditemukan di database master</b> (akan dipindahkan ke Lingkungan {targetMoveLingkungan}), dan{' '}
                      <span className="font-black text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                        {parsedItems.filter(i => i.lingkungan === 0).length} NOP TIDAK ADA di database (otomatis ditandai sebagai Lingkungan 0 / NOP Baru)
                      </span>.
                    </p>
                  ) : (
                    <p>
                      Ditemukan <b>{parsedItems.length} data WP</b>. Sistem secara otomatis mencocokkan NOP dengan <b>basis data Master SPPT</b> dan <b>kode blok NOP</b> untuk mendeteksi lingkungannya masing-masing. Silakan koreksi lingkungan jika diperlukan sebelum menekan tombol simpan massal ke Firestore.
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-96">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 uppercase font-black text-[10px] tracking-wider border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-10">No</th>
                      <th className="py-2.5 px-3">NOP</th>
                      <th className="py-2.5 px-3">Nama Wajib Pajak</th>
                      <th className="py-2.5 px-3">Alamat OP</th>
                      <th className="py-2.5 px-3 text-right">Ketetapan PBB</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-center">Sumber Pemetaan</th>
                      <th className="py-2.5 px-3 text-center w-36">Nomor Lingkungan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-800">
                    {parsedItems.map((item, idx) => (
                      <tr 
                        key={item.id} 
                        className={`hover:bg-slate-50 transition-colors ${
                          item.lingkungan === 0 
                            ? 'bg-rose-50/70 border-l-4 border-l-rose-500' 
                            : ''
                        }`}
                      >
                        <td className="py-2 px-3 text-center font-bold text-slate-400">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-700">{item.nop}</td>
                        <td className="py-2 px-3 font-black text-slate-900">{item.namaWp}</td>
                        <td className="py-2 px-3 text-slate-500 text-[10px]">{item.alamatOp}</td>
                        <td className="py-2 px-3 text-right font-bold">{formatRupiah(item.pbbTerutang)}</td>
                        <td className="py-2 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                            {item.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center">
                          {item.lingkungan === 0 ? (
                            <span className="px-2 py-0.5 rounded text-[9px] font-black bg-rose-600 text-white animate-pulse border border-rose-700">
                              🆕 NOP BARU
                            </span>
                          ) : (
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              item.mappingSource === 'Master SPPT' 
                                ? 'bg-blue-100 text-blue-800 border border-blue-200' 
                                : 'bg-amber-100 text-amber-800 border border-amber-200'
                            }`}>
                              ⚡ {item.mappingSource}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-center">
                          <div className="flex items-center gap-1 justify-center">
                            <span className="text-[10px] font-bold text-slate-500">Lingk:</span>
                            <select
                              value={item.lingkungan}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                setParsedItems(prev => prev.map(p => p.id === item.id ? { ...p, lingkungan: val, mappingSource: 'Manual', namaWp: p.namaWp === 'NOP BARU (BELUM DIEDIT)' ? `WP BARU LINGKUNGAN ${val}` : p.namaWp } : p));
                              }}
                              className={`border rounded-lg px-2 py-1 text-xs font-black focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                                item.lingkungan === 0 
                                  ? 'bg-rose-100 border-rose-500 text-rose-700 animate-pulse' 
                                  : 'bg-white border-slate-300 text-slate-800'
                              }`}
                            >
                              {item.lingkungan === 0 && (
                                <option value="0">⚠️ Lingkungan 0 (NOP Baru)</option>
                              )}
                              {Array.from({ length: 24 }, (_, i) => i + 1).map(num => (
                                <option key={num} value={num}>Lingkungan {num}</option>
                              ))}
                            </select>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setMappingPreviewActive(false);
                    setParsedItems([]);
                  }}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  Batal / Ulangi Impor
                </button>

                <button
                  type="button"
                  onClick={handleCommitMappingToFirestore}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs rounded-xl transition-all flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Save className="w-4 h-4 animate-pulse" />
                  <span>Simpan &amp; Sinkronkan Massal ke Firestore (Android Sinkron)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL KHUSUS PINDAH LINGKUNGAN */}
      {isPindahLingkunganModalOpen && pindahTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs animate-fade-in print:hidden">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-scale-up">
            <div className="bg-gradient-to-r from-amber-600 to-amber-700 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-amber-200" />
                <h3 className="text-sm font-black tracking-tight">Pindah Lingkungan Objek Pajak (NOP)</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPindahLingkunganModalOpen(false)}
                className="p-1 rounded-lg hover:bg-amber-800/60 text-amber-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1">
                <p className="text-[10px] font-bold text-slate-400 uppercase">Informasi Objek Pajak</p>
                <p className="text-xs font-mono font-bold text-slate-800">NOP: {pindahTargetItem.nop}</p>
                <p className="text-xs font-black text-slate-900 uppercase">Nama WP: {pindahTargetItem.namaWp || '-'}</p>
                <p className="text-[11px] text-slate-600 uppercase">Alamat: {pindahTargetItem.alamatOp || '-'}</p>
                <p className="text-[11px] font-bold text-amber-800 pt-1">
                  Lingkungan Saat Ini: {pindahTargetItem.lingkungan === 0 ? 'Belum Dipetakan (Lingkungan 0)' : `Lingkungan ${pindahTargetItem.lingkungan}`}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <span>Pilih Lingkungan Tujuan Baru <span className="text-red-500">*</span></span>
                </label>
                <select
                  value={targetLingkunganNum}
                  onChange={(e) => setTargetLingkunganNum(parseInt(e.target.value, 10))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
                >
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      Lingkungan {n} {n === activeAccount?.nomorLingkungan ? '(Lingkungan Anda)' : ''}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-500">
                  Sistem akan memperbarui nomor lingkungan NOP ini secara instan di database lokal & Cloud Firestore.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsPindahLingkunganModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSavePindahLingkungan}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black transition-all shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Pemindahan Lingkungan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KHUSUS NOP BERMASALAH (KEPLING) */}
      {isBermasalahModalOpen && bermasalahTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs animate-fade-in print:hidden">
          <div className="bg-white rounded-2xl shadow-2xl border border-rose-200 w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden animate-scale-up">
            <div className="bg-gradient-to-r from-rose-600 to-rose-700 text-white p-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-rose-800/60 rounded-lg border border-rose-400/40">
                  <AlertTriangle className="w-5 h-5 text-rose-100" />
                </div>
                <div>
                  <h3 className="text-sm font-black tracking-tight">Tandai / Kelola NOP Bermasalah</h3>
                  <p className="text-[10px] text-rose-100 font-medium">
                    Pilih jenis kendala di lapangan atau ketik masalah secara manual
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBermasalahModalOpen(false)}
                className="p-1 rounded-lg hover:bg-rose-800/60 text-rose-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBermasalahModal} className="p-5 space-y-4 overflow-y-auto">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Informasi Objek Pajak</p>
                  {isEffectivePbbBermasalah(bermasalahTargetItem, selectedYear) && (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-rose-100 text-rose-700 border border-rose-300">
                      SAAT INI BERMASALAH
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono font-bold text-slate-800">NOP: {bermasalahTargetItem.nop}</p>
                <p className="text-xs font-black text-slate-900 uppercase">Nama WP: {bermasalahTargetItem.namaWp || '-'}</p>
                <p className="text-[11px] text-slate-600 uppercase">Alamat: {bermasalahTargetItem.alamatOp || '-'}</p>
              </div>

              {bermasalahModalError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{bermasalahModalError}</span>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-800 block">
                  Pilih Jenis Masalah NOP <span className="text-rose-600">*</span>
                </label>

                <div className="grid grid-cols-1 gap-1.5">
                  {NOP_BERMASALAH_PRESET_OPTIONS.map((option) => {
                    const isSelected = selectedMasalahOption === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => {
                          setSelectedMasalahOption(option);
                          setBermasalahModalError(null);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                          isSelected
                            ? 'bg-rose-50 border-rose-500 text-rose-900 ring-2 ring-rose-200'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <span>{option}</span>
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300'
                          }`}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5" />}
                        </span>
                      </button>
                    );
                  })}

                  {/* Pilihan ke-8: Ketik Masalah Lainnya */}
                  {(() => {
                    const isCustomSelected = selectedMasalahOption === CUSTOM_MASALAH_OPTION;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMasalahOption(CUSTOM_MASALAH_OPTION);
                          setBermasalahModalError(null);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-black transition-all flex items-center justify-between cursor-pointer ${
                          isCustomSelected
                            ? 'bg-amber-50 border-amber-500 text-amber-950 ring-2 ring-amber-200'
                            : 'bg-slate-50 border-dashed border-slate-300 text-slate-800 hover:bg-amber-50/50 hover:border-amber-400'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Edit3 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{CUSTOM_MASALAH_OPTION}</span>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isCustomSelected ? 'border-amber-600 bg-amber-600 text-white' : 'border-slate-300'
                          }`}
                        >
                          {isCustomSelected && <Check className="w-2.5 h-2.5" />}
                        </span>
                      </button>
                    );
                  })()}
                </div>

                {selectedMasalahOption === CUSTOM_MASALAH_OPTION && (
                  <div className="pt-2 space-y-1.5 animate-fade-in">
                    <label className="text-[11px] font-black text-amber-900 block">
                      Ketik Detail Masalah NOP <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={customMasalahText}
                      onChange={(e) => {
                        setCustomMasalahText(e.target.value);
                        if (bermasalahModalError) setBermasalahModalError(null);
                      }}
                      placeholder="Contoh: Tanah sudah diwakafkan untuk mushola / Ahli waris belum sepakat / Salah ketik nama dan luas bangunan..."
                      autoFocus
                      className="w-full px-3.5 py-2.5 rounded-xl border border-amber-400 text-xs font-medium text-slate-900 bg-amber-50/40 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <p className="text-[10px] text-slate-500">
                      Keterangan yang Anda ketik akan langsung tampil di tabel PBB serta dapat dibaca oleh Kasi Pemerintahan dan Super Admin.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div>
                  {isEffectivePbbBermasalah(bermasalahTargetItem, selectedYear) && (
                    <button
                      type="button"
                      onClick={handleClearBermasalahFromModal}
                      className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-black transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Cabut Status (Normal)</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setIsBermasalahModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition-all shadow-md cursor-pointer flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Status Bermasalah</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDIT / TAMBAH WAJIB PAJAK */}
      {isWpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/55 backdrop-blur-xs animate-fade-in print:hidden">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-100">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-emerald-900 to-teal-900 text-white px-5 py-2.5 flex items-center justify-between shrink-0 border-b border-slate-100/15">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 bg-emerald-800/75 rounded-lg border border-emerald-600/40 shrink-0">
                  {editingWpItem ? <Edit3 className="w-4 h-4 text-emerald-200" /> : <UserPlus className="w-4 h-4 text-emerald-200" />}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-semibold truncate leading-tight">
                    {editingWpItem ? 'Edit Data Wajib Pajak (SPPT PBB)' : 'Tambah Wajib Pajak Baru'}
                  </h3>
                  <p className="text-xs opacity-80 text-emerald-100 font-normal truncate leading-tight mt-0.5">
                    {editingWpItem ? `NOP: ${editingWpItem.nop}` : 'Superadmin & Kasi Input Mode'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="submit"
                  form="form-wp-pbb"
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/90 hover:bg-emerald-400 text-white font-medium text-xs transition-all cursor-pointer flex items-center gap-1.5 border border-emerald-300/35 active:scale-95"
                  title="Simpan Data Wajib Pajak"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Simpan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsWpModalOpen(false)}
                  className="p-1.5 rounded-lg text-emerald-100/80 hover:text-white hover:bg-emerald-800/60 transition-colors cursor-pointer"
                  title="Tutup Modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Form Body */}
            <form id="form-wp-pbb" onSubmit={handleSaveWpItem} className="flex flex-col flex-1 overflow-hidden">
              <div className="px-5 py-3 overflow-y-auto space-y-2.5 flex-1">
                {formError && (
                  <div className="px-3.5 py-2 bg-red-50/90 border border-red-200 rounded-xl text-xs leading-snug font-medium text-red-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  {/* Baris 1: NOP (5) | Nama Wajib Pajak (7) */}
                  <div className="sm:col-span-5">
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <label className="text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0">
                        <CreditCard className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>Nomor Objek Pajak (NOP) <span className="text-red-500">*</span></span>
                      </label>
                      {!isCheckingFormNop && formNopCheckResult.severity === 'info' && (
                        <span
                          title={formNopCheckResult.message}
                          className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[10px] font-medium text-sky-700 truncate max-w-[110px]"
                        >
                          {formNopCheckResult.message}
                        </span>
                      )}
                      {!isCheckingFormNop && formNopCheckResult.severity === 'success' && (
                        <span
                          title={formNopCheckResult.message}
                          className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-medium text-emerald-700 truncate max-w-[110px]"
                        >
                          {formNopCheckResult.message}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      disabled={isKepling}
                      maxLength={24}
                      value={formNop}
                      onChange={(e) => setFormNop(formatNop(e.target.value))}
                      placeholder="12.75.010.009.005-0012.0"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white font-mono text-[13px] text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50 disabled:text-slate-600 transition-colors"
                    />
                    {(isCheckingFormNop ||
                      formNopCheckResult.severity === 'warning' ||
                      formNopCheckResult.severity === 'error') && (
                      <DuplicateCheckBadge
                        type="nop"
                        result={formNopCheckResult}
                        isChecking={isCheckingFormNop}
                        className="!mt-1 !px-2.5 !py-1 !rounded-lg !text-[11px] !leading-snug"
                      />
                    )}
                  </div>

                  <div className="sm:col-span-7">
                    <label className="text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>Nama Wajib Pajak (WP) <span className="text-red-500">*</span></span>
                    </label>
                    <input
                      type="text"
                      required
                      disabled={isKepling}
                      value={formNamaWp}
                      onChange={(e) => setFormNamaWp(e.target.value)}
                      placeholder="Nama lengkap pemilik/wajib pajak..."
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-[13px] font-semibold uppercase text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50 disabled:text-slate-600 transition-colors"
                    />
                  </div>

                  {/* Baris 2: Alamat OP (6) | Lingkungan (3) | Golongan Buku (3) */}
                  <div className="sm:col-span-6">
                    <label className="text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>Alamat Objek Pajak</span>
                    </label>
                    <input
                      type="text"
                      disabled={isKepling}
                      value={formAlamatOp}
                      onChange={(e) => setFormAlamatOp(e.target.value)}
                      placeholder="Jl. Letjen Djamin Ginting No..."
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-[13px] uppercase text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50 disabled:text-slate-600 transition-colors"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-xs font-semibold text-slate-700 mb-1 block">Lingkungan</label>
                    <select
                      value={formLingkungan}
                      onChange={(e) => setFormLingkungan(parseInt(e.target.value, 10))}
                      disabled={isKepling}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50 disabled:text-slate-600 transition-colors"
                    >
                      {!isKepling && (
                        <option value={0} className="text-rose-600 font-semibold">⚠️ Lingkungan 0 (NOP Baru / Belum Masuk Lingkungan)</option>
                      )}
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          Lingkungan {n} {isKepling && n === keplingLingkunganNum ? '(Lingkungan Anda)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-xs font-semibold text-slate-700 mb-1 block">Golongan Buku</label>
                    <select
                      value={formBuku}
                      disabled={isKepling}
                      onChange={(e) => setFormBuku(e.target.value as any)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-[13px] font-medium text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50 disabled:text-slate-600 transition-colors"
                    >
                      <option value="I, II, III">Buku I, II, III</option>
                      <option value="IV, V">Buku IV, V</option>
                    </select>
                  </div>

                  {/* Baris 3: PBB Terutang (4) | Status Pembayaran (8) */}
                  <div className="sm:col-span-4">
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <label className="text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0">
                        <Coins className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>PBB Terutang (Rp) <span className="text-red-500">*</span></span>
                      </label>
                      {formPbbTerutang && !isNaN(parseInt(formPbbTerutang.replace(/[^0-9]/g, ''), 10)) && (
                        <span className="text-[11px] font-semibold text-emerald-600 truncate">
                          = {formatRupiah(parseInt(formPbbTerutang.replace(/[^0-9]/g, ''), 10))}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      disabled={isKepling}
                      value={formPbbTerutang}
                      onChange={(e) => setFormPbbTerutang(e.target.value)}
                      placeholder="Contoh: 450000"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white font-mono font-semibold text-[13px] text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 disabled:bg-slate-50 disabled:text-slate-600 transition-colors"
                    />
                  </div>

                  <div className="sm:col-span-8">
                    <label className="text-xs font-semibold text-slate-700 mb-1 block">
                      Status Pembayaran Tahun {selectedYear}
                    </label>
                    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1fr)] gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFormStatus('Belum Bayar');
                          setFormIsBermasalah(false);
                        }}
                        className={`h-9 px-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-all ${
                          formStatus === 'Belum Bayar'
                            ? 'bg-rose-50/90 border-rose-500 text-rose-800 font-semibold shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>Belum Bayar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFormStatus('Sudah Bayar');
                          setFormIsBermasalah(false);
                          if (!formJumlahBayar) {
                            setFormJumlahBayar(formPbbTerutang);
                          }
                        }}
                        className={`h-9 px-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-all ${
                          formStatus === 'Sudah Bayar'
                            ? 'bg-emerald-50/90 border-emerald-500 text-emerald-800 font-semibold shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Sudah Bayar (Lunas)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFormStatus('Bermasalah');
                          setFormIsBermasalah(true);
                        }}
                        className={`h-9 px-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-all ${
                          formStatus === 'Bermasalah'
                            ? 'bg-amber-50/90 border-amber-500 text-amber-900 font-semibold shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Bermasalah</span>
                      </button>
                    </div>
                  </div>

                  {/* Kotak Hijau Sudah Bayar (Lunas) */}
                  {formStatus === 'Sudah Bayar' && (
                    <div className="sm:col-span-12 rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-3.5 py-2.5 space-y-2 animate-fade-in">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <label className="text-xs font-semibold leading-snug text-slate-700 flex items-center gap-1.5">
                            <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Nominal Realisasi yang Dibayar (Rp)</span>
                          </label>
                          <div className="flex items-center gap-1.5 text-[11px] leading-snug">
                            <span className="text-slate-600">
                              Ketetapan: {formPbbTerutang ? formatRupiah(parseInt(formPbbTerutang.replace(/[^0-9]/g, ''), 10)) : '-'}
                            </span>
                            <span className="text-slate-300">•</span>
                            {(() => {
                              const originalVal = parseInt(formPbbTerutang.replace(/[^0-9]/g, ''), 10) || 0;
                              const paidVal = parseInt(formJumlahBayar.replace(/[^0-9]/g, ''), 10) || originalVal;
                              if (paidVal < originalVal) {
                                const potong = originalVal - paidVal;
                                const potongPct = originalVal > 0 ? ((potong / originalVal) * 100).toFixed(1) : '0';
                                return (
                                  <span className="text-amber-700 font-semibold">
                                    ⚠️ Terpotong: -{formatRupiah(potong)} (-{potongPct}%)
                                  </span>
                                );
                              } else if (paidVal > originalVal) {
                                const denda = paidVal - originalVal;
                                const dendaPct = originalVal > 0 ? ((denda / originalVal) * 100).toFixed(1) : '0';
                                return (
                                  <span className="text-purple-700 font-semibold">
                                    ⚡ Termasuk Denda: +{formatRupiah(denda)} (+{dendaPct}%)
                                  </span>
                                );
                              }
                              return (
                                <span className="text-emerald-700 font-semibold">
                                  Bayar Penuh (100% Sesuai Ketetapan)
                                </span>
                              );
                            })()}
                          </div>
                        </div>
                        <input
                          type="text"
                          value={formJumlahBayar}
                          onChange={(e) => setFormJumlahBayar(e.target.value)}
                          placeholder="Masukkan nominal jika berbeda dengan PBB Terutang..."
                          className="w-full h-9 px-3 rounded-lg border border-slate-200 font-mono text-[13px] text-slate-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 bg-white transition-colors"
                        />
                      </div>

                      {/* Presets Denda / Diskon (1 Baris Sejajar Tanpa Wrap) */}
                      {(() => {
                        const base = parseInt(formPbbTerutang.replace(/[^0-9]/g, ''), 10) || 0;
                        const currentPaid = parseInt(formJumlahBayar.replace(/[^0-9]/g, ''), 10) || 0;
                        const val1Pct = base > 0 ? base + Math.round(base * 0.01) : 0;
                        const val2Pct = base > 0 ? base + Math.round(base * 0.02) : 0;
                        const val10Disc = base > 0 ? base - Math.round(base * 0.10) : 0;
                        const is1Pct = base > 0 && currentPaid === val1Pct;
                        const is2Pct = base > 0 && currentPaid === val2Pct;
                        const is10Disc = base > 0 && currentPaid === val10Disc;
                        const isFull = base > 0 && currentPaid === base;

                        return (
                          <div className="space-y-2">
                            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto">
                              <span className="text-xs font-semibold text-slate-700 shrink-0">Preset:</span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (base > 0) {
                                    const denda1 = Math.round(base * 0.01);
                                    setFormJumlahBayar(String(base + denda1));
                                    setFormKeterangan('Termasuk Denda Keterlambatan PBB 1% (1 Bulan)');
                                  }
                                }}
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
                                  is1Pct
                                    ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                                    : 'bg-purple-50 hover:bg-purple-100 text-purple-900 border-purple-200'
                                }`}
                                title="Denda 1% keterlambatan 1 bulan (Aturan Baru)"
                              >
                                ⚡ Denda 1% (1 bln)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (base > 0) {
                                    const denda2 = Math.round(base * 0.02);
                                    setFormJumlahBayar(String(base + denda2));
                                    setFormKeterangan('Termasuk Denda Keterlambatan PBB 2% (2 Bulan)');
                                  }
                                }}
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
                                  is2Pct
                                    ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                                    : 'bg-purple-50 hover:bg-purple-100 text-purple-900 border-purple-200'
                                }`}
                                title="Denda 2% keterlambatan 2 bulan"
                              >
                                ⚡ Denda 2% (2 bln)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (base > 0) {
                                    const diskon10 = Math.round(base * 0.10);
                                    setFormJumlahBayar(String(base - diskon10));
                                    setFormKeterangan('Mendapat Diskon Stimulus PBB 10% Bapenda Pemko Medan');
                                  }
                                }}
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
                                  is10Disc
                                    ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                                    : 'bg-emerald-100/80 hover:bg-emerald-200/80 text-emerald-900 border-emerald-200'
                                }`}
                                title="Diskon stimulus 10% Bapenda"
                              >
                                🏷️ Diskon 10%
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (base > 0) {
                                    setFormJumlahBayar(String(base));
                                    setFormKeterangan('');
                                  }
                                }}
                                className={`px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
                                  isFull
                                    ? 'bg-slate-800 text-white border-slate-900 shadow-xs'
                                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                                }`}
                                title="Kembalikan ke nominal penuh sesuai ketetapan"
                              >
                                Reset 100%
                              </button>
                            </div>

                            {/* Tanggal Pelunasan & Catatan Pembayaran (2 Kolom Sejajar) */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="text-xs font-semibold text-slate-700 block mb-1">
                                  Tanggal Pelunasan (Capaian Bulan)
                                </label>
                                <input
                                  type="date"
                                  value={formTglBayar || new Date().toISOString().split('T')[0]}
                                  onChange={(e) => setFormTglBayar(e.target.value)}
                                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-[13px] text-slate-800 bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 font-medium"
                                />
                              </div>
                              <div>
                                <label className="text-xs font-semibold text-slate-700 block mb-1">
                                  Catatan / Keterangan Pembayaran
                                </label>
                                <input
                                  type="text"
                                  value={formKeterangan}
                                  onChange={(e) => setFormKeterangan(e.target.value)}
                                  placeholder="Keterangan denda/diskon/keringanan..."
                                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-[13px] text-slate-800 bg-white focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Kotak NOP Bermasalah? (Bar Horizontal Ramping) */}
                  <div className="sm:col-span-12 rounded-xl border border-rose-200/70 bg-rose-50/50">
                    <div className="px-3.5 py-2 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span className="text-xs font-semibold text-rose-900 shrink-0">NOP Bermasalah?</span>
                        {!formIsBermasalah && (
                          <span className="text-[11px] text-rose-800/80 truncate">
                            — Aktifkan jika objek pajak tidak ditemukan, ganda, atau perlu verifikasi lapangan.
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormIsBermasalah(!formIsBermasalah)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none cursor-pointer ${
                          formIsBermasalah ? 'bg-rose-600' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-2xs transition-transform ${
                            formIsBermasalah ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {formIsBermasalah && (
                      <div className="px-3.5 pb-2.5 pt-2 border-t border-rose-200/50 space-y-2 animate-fade-in">
                        <div>
                          <label className="text-xs font-semibold text-rose-900 block mb-1">
                            Jenis / Catatan Masalah
                          </label>
                          <select
                            value={formMasalahNote}
                            onChange={(e) => {
                              setFormMasalahNote(e.target.value);
                              if (e.target.value !== 'Masalah Lainnya (Tulis di Keterangan)') {
                                setFormCustomMasalahNote('');
                              }
                            }}
                            className="w-full h-9 px-3 rounded-lg border border-rose-200 text-[13px] font-medium text-rose-950 bg-white focus:outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-500/20"
                          >
                            <option value="">-- Pilih Jenis Masalah --</option>
                            <option value="Objek Pajak Tidak Ditemukan">Objek Pajak Tidak Ditemukan</option>
                            <option value="WP Sudah Meninggal / Pindah">WP Sudah Meninggal / Pindah</option>
                            <option value="Nama Berbeda dengan Sertifikat">Nama Berbeda dengan Sertifikat</option>
                            <option value="Alamat Tidak Jelas">Alamat Tidak Jelas</option>
                            <option value="NOP Ganda">NOP Ganda</option>
                            <option value="Bangunan Sudah Runtuh/Dihapus">Bangunan Sudah Runtuh/Dihapus</option>
                            <option value="Sengketa Lahan">Sengketa Lahan</option>
                            <option value="Masalah Lainnya (Tulis di Keterangan)">Ketik Masalah Lainnya (Tulis Manual)</option>
                          </select>
                        </div>
                        {formMasalahNote === 'Masalah Lainnya (Tulis di Keterangan)' && (
                          <div>
                            <label className="text-xs font-semibold text-rose-900 block mb-1">
                              Detail Masalah NOP <span className="text-red-600">*</span>
                            </label>
                            <textarea
                              rows={2}
                              value={formCustomMasalahNote}
                              onChange={(e) => setFormCustomMasalahNote(e.target.value)}
                              placeholder="Ketik masalah spesifik NOP di lapangan..."
                              className="w-full py-1.5 px-3 rounded-lg border border-rose-200 text-[13px] text-slate-900 bg-white focus:outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-500/20"
                            />
                          </div>
                        )}
                        <p className="text-[11px] leading-snug text-rose-700 opacity-85">
                          * NOP bertanda masalah akan muncul di rekapitulasi khusus NOP Bermasalah.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Action Footer */}
              <div className="sticky bottom-0 bg-white border-t border-slate-100 px-5 py-2.5 flex items-center justify-between gap-3 shrink-0 z-20">
                <button
                  type="button"
                  onClick={() => setIsWpModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer border border-slate-200"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 text-white font-medium text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-xs hover:shadow-md active:scale-98 border border-emerald-600/25"
                >
                  <Save className="w-4 h-4 text-emerald-200" />
                  <span>Simpan Data WP</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
