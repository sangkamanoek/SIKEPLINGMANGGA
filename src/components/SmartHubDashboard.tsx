import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileText,
  Award,
  Users,
  History,
  UserCheck,
  Shield,
  ShieldCheck,
  Trophy,
  Calendar,
  ArrowRight,
  ClipboardList,
  CheckCircle2,
  HelpCircle,
  Layers,
  Search,
  Sparkles,
  Landmark,
  LayoutGrid,
  Clock,
  Plus,
  FileSpreadsheet,
  Wrench,
  Wallet,
  RefreshCw,
  Database,
  Trash2,
  Baby,
  BookOpen,
  ShieldAlert,
  Briefcase,
  Building2,
  Flower2,
  Lock,
  Unlock,
  Mail,
  Copy,
  Check,
  MessageCircle,
  Share2,
  Store,
  Camera,
  SlidersHorizontal,
  ChevronDown,
  DownloadCloud,
  MessageSquareWarning,
  MapPin,
  Megaphone,
  PhoneCall,
  CalendarCheck2,
  CalendarOff,
} from 'lucide-react';
import { saveReportToFirestore } from '../lib/firestoreService';
import { fetchAllReports } from '../lib/reportsApi';
import { optimizeAndCleanBrowserMemory } from '../lib/safeStorage';
import { pullAllDataFromFirestore } from '../lib/globalSyncService';
import { UserAccount, LaporanHarianItem, AbsensiApelHarian, JadwalPoskoItem, isPkkRole } from '../types';
import { canAccountAccessTab } from '../lib/rolePermissions';
import { RealtimeSyncStatusPanel } from './RealtimeSyncStatusPanel';
import { FirestoreIndexModal } from './FirestoreIndexModal';
import { PengumumanBerandaModal } from './PengumumanBerandaModal';
import { KontakTigaPilarModal } from './KontakTigaPilarModal';
import { SpptPbbItem } from '../data/pbbSampleData';
import { AgendaKelurahanBanner } from './AgendaKelurahanBanner';
import {
  copyTextWithFallback,
  fetchAllMusrenbangItems,
  fetchMusrenbangLockStatus,
  getMusrenbangItems,
  getMusrenbangLockStatus,
  getMusrenbangWhatsAppShareUrl,
  getPublicMusrenbangShareUrl,
  MusrenbangLockStatus,
  subscribeMusrenbangLockStatus,
} from '../lib/musrenbangService';
import {
  getCurrentWibYear,
  getSelectablePbbYears,
  getEffectivePbbStatus,
  getEffectivePbbJumlahBayar,
  getLocalSpptForYear,
  getPbbSpptFromIndexedDb,
  subscribePbbSummary,
  getCachedPbbOverview,
  subscribePbbSpptForLingkungan,
  KelurahanPbbOverview,
} from '../lib/pbbService';
import {
  isReportMatchingKepling,
  isReportMatchingDate,
  getTodayLocalIso,
  isKunjunganMatchingKepling,
} from '../lib/formatter';
import { getLocalKunjunganList, subscribeKunjunganWarga } from '../lib/kunjunganService';
import { getLocalAgendaList, subscribeAgendaFromFirestore } from '../lib/agendaService';
import {
  getLocalJadwalPoskoList,
  subscribeJadwalPoskoFromFirestore,
  isKeplingAssignedToPosko,
  findAssignedPetugasForKepling,
} from '../lib/jadwalPoskoService';
import {
  getCachedPembangunanSummary,
  getLocalPembangunanList,
  subscribePembangunanSummary,
} from '../lib/pembangunanService';
import {
  getLocalAbsensiApelList,
  fetchAbsensiApelFromFirestore,
  subscribeAbsensiApelFromFirestore,
} from '../lib/absensiApelService';
import {
  getLocalPermohonanList,
  getLocalAduanList,
  subscribePermohonanSurat,
  subscribeAduanWarga,
  isAduanActive,
  filterAduanForAccount,
} from '../lib/layananWargaService';
import {
  subscribeUmkmItems,
  isUmkmPending,
  isUmkmApprovedForPublic,
} from '../lib/umkmService';
import {
  getCachedPublicData,
  getCachedPublicDataSync,
  setCachedPublicData,
} from '../lib/publicCache';

const ADMIN_KPI_CACHE_KEY = 'admin_dashboard_kpi_v1';

interface AdminDashboardKpiCache {
  pendingSuratCount: number;
  activeAduanCount: number;
  pendingUmkmCount: number;
  approvedUmkmCount: number;
}

interface SmartHubDashboardProps {
  activeAccount: UserAccount;
  reports: LaporanHarianItem[];
  unreadCounts?: Record<string, number>;
  onNavigate: (tab: 'form' | 'capaian' | 'monitoring' | 'capaian_admin' | 'riwayat' | 'kunjungan' | 'dashboard_kasi' | 'kegiatan_khusus' | 'rekap_pbb' | 'database_keluarga' | 'realisasi_pembangunan' | 'agenda' | 'absensi_kepling' | string) => void;
  onOpenPPTModal: () => void;
  onOpenUpdateModal?: () => void;
  isGoogleConnected?: boolean;
  googleUserEmail?: string | null;
  spreadsheetTitle?: string | null;
  onForceSyncAll?: () => Promise<void> | void;
}

export const SmartHubDashboard: React.FC<SmartHubDashboardProps> = React.memo(({
  activeAccount,
  reports,
  unreadCounts = {},
  onNavigate,
  onOpenPPTModal,
  onOpenUpdateModal,
  isGoogleConnected = false,
  googleUserEmail,
  spreadsheetTitle,
  onForceSyncAll,
}) => {
  const isKepling = activeAccount.role === 'kepling';
  const isAdmin = activeAccount.role === 'super_admin';
  const isKasi = activeAccount.role.startsWith('kasi_');
  const isBapenda = activeAccount.role === 'petugas_bapenda';

  // Toggle state for Classic vs Consolidated Bento-Grid Dashboard layout with LocalStorage persistence
  const [dashboardStyle, setDashboardStyle] = useState<'classic' | 'consolidated'>(() => {
    return (localStorage.getItem('sikepling_dashboard_style') as 'classic' | 'consolidated') || 'consolidated';
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'laporan' | 'capaian' | 'absen'>('all');
  const [adminMainMenu, setAdminMainMenu] = useState<
    'all' | 'kepala_lingkungan' | 'pkk_kelurahan' | 'layanan_warga' | 'umkm_galeri'
  >('all');
  const [copiedMusrenbangLink, setCopiedMusrenbangLink] = useState(false);
  const [musrenbangLock, setMusrenbangLock] = useState<MusrenbangLockStatus>(() =>
    getMusrenbangLockStatus()
  );
  const [musrenbangCount, setMusrenbangCount] = useState<number>(() => getMusrenbangItems().length);
  const publicMusrenbangUrl = getPublicMusrenbangShareUrl();
  const publicMusrenbangWaUrl = getMusrenbangWhatsAppShareUrl(publicMusrenbangUrl);

  // Executive Utility Dropdown & Cloud Pull State (Super Admin)
  const [isUtilityMenuOpen, setIsUtilityMenuOpen] = useState(false);
  const utilityMenuRef = useRef<HTMLDivElement | null>(null);
  const [isPullingCloud, setIsPullingCloud] = useState(false);
  const [confirmPullCloud, setConfirmPullCloud] = useState(false);
  const [pullProgressMsg, setPullProgressMsg] = useState('');
  const [isIndexModalOpen, setIsIndexModalOpen] = useState(false);
  const [isPengumumanModalOpen, setIsPengumumanModalOpen] = useState(false);
  const [isKontakTigaPilarModalOpen, setIsKontakTigaPilarModalOpen] = useState(false);
  const [pengumumanFeedback, setPengumumanFeedback] = useState<{
    msg: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  // Live KPI Counters for Super Admin (Lurah) — 0ms sync cache + IndexedDB SWR (no flashing 0)
  const initialAdminKpi = isAdmin
    ? getCachedPublicDataSync<AdminDashboardKpiCache>(ADMIN_KPI_CACHE_KEY)
    : null;
  const localSuratList = useMemo(() => getLocalPermohonanList(), []);
  const localAduanList = useMemo(() => getLocalAduanList(), []);

  const [pendingSuratCount, setPendingSuratCount] = useState<number>(() => {
    if (initialAdminKpi) return initialAdminKpi.pendingSuratCount;
    return localSuratList.filter(
      (s) => s.status !== 'Disetujui & Diterbitkan' && s.status !== 'Ditolak'
    ).length;
  });
  const [activeAduanCount, setActiveAduanCount] = useState<number>(() => {
    if (initialAdminKpi) return initialAdminKpi.activeAduanCount;
    return filterAduanForAccount(localAduanList, activeAccount).filter((a) =>
      isAduanActive(a.status)
    ).length;
  });
  const [pendingUmkmCount, setPendingUmkmCount] = useState<number>(
    () => initialAdminKpi?.pendingUmkmCount ?? 0
  );
  const [approvedUmkmCount, setApprovedUmkmCount] = useState<number>(
    () => initialAdminKpi?.approvedUmkmCount ?? 0
  );
  const [isSuratKpiReady, setIsSuratKpiReady] = useState<boolean>(
    () => Boolean(initialAdminKpi) || localSuratList.length > 0
  );
  const [isAduanKpiReady, setIsAduanKpiReady] = useState<boolean>(
    () => Boolean(initialAdminKpi) || localAduanList.length > 0
  );
  const [isUmkmKpiReady, setIsUmkmKpiReady] = useState<boolean>(() => Boolean(initialAdminKpi));
  const kpiSnapshotRef = useRef<AdminDashboardKpiCache>({
    pendingSuratCount: initialAdminKpi?.pendingSuratCount ?? 0,
    activeAduanCount: initialAdminKpi?.activeAduanCount ?? 0,
    pendingUmkmCount: initialAdminKpi?.pendingUmkmCount ?? 0,
    approvedUmkmCount: initialAdminKpi?.approvedUmkmCount ?? 0,
  });

  useEffect(() => {
    if (!isUtilityMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (utilityMenuRef.current && !utilityMenuRef.current.contains(event.target as Node)) {
        setIsUtilityMenuOpen(false);
        setConfirmPullCloud(false);
        setConfirmCleanMemory(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsUtilityMenuOpen(false);
        setConfirmPullCloud(false);
        setConfirmCleanMemory(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isUtilityMenuOpen]);

  useEffect(() => {
    if (!isAdmin) return;
    let isMounted = true;
    let hasLiveSurat = false;
    let hasLiveAduan = false;
    let hasLiveUmkm = false;

    const persistKpi = () => {
      setCachedPublicData(ADMIN_KPI_CACHE_KEY, { ...kpiSnapshotRef.current }, { scope: 'internal' }).catch(
        () => {}
      );
    };

    getCachedPublicData<AdminDashboardKpiCache>(ADMIN_KPI_CACHE_KEY)
      .then((cached) => {
        if (!isMounted || !cached) return;
        if (!hasLiveSurat) {
          kpiSnapshotRef.current.pendingSuratCount = cached.pendingSuratCount;
          setPendingSuratCount(cached.pendingSuratCount);
          setIsSuratKpiReady(true);
        }
        if (!hasLiveAduan) {
          kpiSnapshotRef.current.activeAduanCount = cached.activeAduanCount;
          setActiveAduanCount(cached.activeAduanCount);
          setIsAduanKpiReady(true);
        }
        if (!hasLiveUmkm) {
          kpiSnapshotRef.current.pendingUmkmCount = cached.pendingUmkmCount;
          kpiSnapshotRef.current.approvedUmkmCount = cached.approvedUmkmCount;
          setPendingUmkmCount(cached.pendingUmkmCount);
          setApprovedUmkmCount(cached.approvedUmkmCount);
          setIsUmkmKpiReady(true);
        }
      })
      .catch(() => {});

    const unsubSurat = subscribePermohonanSurat((list) => {
      if (!isMounted) return;
      hasLiveSurat = true;
      const pending = list.filter(
        (s) => s.status !== 'Disetujui & Diterbitkan' && s.status !== 'Ditolak'
      ).length;
      kpiSnapshotRef.current.pendingSuratCount = pending;
      setPendingSuratCount(pending);
      setIsSuratKpiReady(true);
      persistKpi();
    });
    const unsubAduan = subscribeAduanWarga(
      (list) => {
        if (!isMounted) return;
        hasLiveAduan = true;
        const active = filterAduanForAccount(list, activeAccount).filter((a) =>
          isAduanActive(a.status)
        ).length;
        kpiSnapshotRef.current.activeAduanCount = active;
        setActiveAduanCount(active);
        setIsAduanKpiReady(true);
        persistKpi();
      },
      undefined,
      40,
      activeAccount.role
    );
    const unsubUmkm = subscribeUmkmItems((items) => {
      if (!isMounted) return;
      hasLiveUmkm = true;
      const pending = items.filter(isUmkmPending).length;
      const approved = items.filter(isUmkmApprovedForPublic).length;
      kpiSnapshotRef.current.pendingUmkmCount = pending;
      kpiSnapshotRef.current.approvedUmkmCount = approved;
      setPendingUmkmCount(pending);
      setApprovedUmkmCount(approved);
      setIsUmkmKpiReady(true);
      persistKpi();
    });

    return () => {
      isMounted = false;
      unsubSurat();
      unsubAduan();
      unsubUmkm();
    };
  }, [isAdmin]);

  const handleCopyMusrenbangLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyTextWithFallback(publicMusrenbangUrl);
    if (ok) {
      setCopiedMusrenbangLink(true);
      setTimeout(() => setCopiedMusrenbangLink(false), 2500);
      showHubNotice('Tautan publik Musrenbang 2027 berhasil disalin untuk dibagikan kepada masyarakat.', 'success');
    } else {
      showHubNotice('Salin otomatis dibatasi browser. Buka menu Musrenbang 2027 untuk menyalin tautan manual.', 'error');
    }
  };

  const handleStyleChange = (style: 'classic' | 'consolidated') => {
    setDashboardStyle(style);
    localStorage.setItem('sikepling_dashboard_style', style);
  };

  // Active PBB year (otomatis mengikuti tahun berjalan zona waktu WIB / Asia/Jakarta)
  const [pbbYear, setPbbYear] = useState<number>(() => getCurrentWibYear());

  const [isSyncingFirestore, setIsSyncingFirestore] = useState(false);
  const [hubNotice, setHubNotice] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const showHubNotice = (msg: string, type: 'success' | 'error' = 'success') => {
    setHubNotice({ msg, type });
    setTimeout(() => setHubNotice(null), 5000);
  };

  const handleSyncFirestore = async () => {
    setIsSyncingFirestore(true);
    try {
      for (const r of reports) {
        if (r && r.id) {
          await saveReportToFirestore(r).catch(() => {});
        }
      }
      const fresh = await fetchAllReports();
      if (onForceSyncAll) {
        await onForceSyncAll();
      }
      showHubNotice(`Berhasil menyinkronkan ${fresh.length} data laporan harian ke Cloud Firestore!`, 'success');
    } catch {
      showHubNotice('Gagal menyinkronkan data ke Firestore.', 'error');
    } finally {
      setIsSyncingFirestore(false);
    }
  };

  const handlePullCloudFromMenu = async () => {
    setConfirmPullCloud(false);
    setIsPullingCloud(true);
    setPullProgressMsg('Memuat data...');
    try {
      const res = await pullAllDataFromFirestore((msg) => setPullProgressMsg(msg));
      if (res.success) {
        if (onForceSyncAll) {
          await onForceSyncAll();
        }
        showHubNotice('Berhasil menarik seluruh data terbaru dari Cloud Firestore!', 'success');
      } else {
        showHubNotice('Sebagian data gagal ditarik dari Cloud Firestore.', 'error');
      }
    } catch {
      showHubNotice('Gagal menarik data dari Cloud Firestore.', 'error');
    } finally {
      setIsPullingCloud(false);
      setPullProgressMsg('');
      setIsUtilityMenuOpen(false);
    }
  };

  const [isCleaningMemory, setIsCleaningMemory] = useState(false);
  const [confirmCleanMemory, setConfirmCleanMemory] = useState(false);

  const handleCleanBrowserMemory = () => {
    setConfirmCleanMemory(false);
    setIsCleaningMemory(true);
    try {
      const res = optimizeAndCleanBrowserMemory();
      showHubNotice(`Pembersihan Memori Selesai! Berhasil membuang ${res.freedKeys} entri data lama/sementara sehingga browser lebih ringan.`, 'success');
    } catch {
      showHubNotice('Gagal membersihkan memori browser.', 'error');
    } finally {
      setIsCleaningMemory(false);
      setIsUtilityMenuOpen(false);
    }
  };

  const [summaryOverview, setSummaryOverview] = useState<KelurahanPbbOverview>(() => getCachedPbbOverview(pbbYear));

  // Reactive live SPPT list state
  const [spptList, setSpptList] = useState<SpptPbbItem[]>(() => {
    const list = getLocalSpptForYear(pbbYear);
    if (list.length > 0) return list;
    try {
      const legacy = localStorage.getItem(`sikepling_pbb_master_data_${pbbYear}`);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  });

  const [menuDataTick, setMenuDataTick] = useState(0);
  const [jadwalPoskoList, setJadwalPoskoList] = useState<JadwalPoskoItem[]>(() =>
    getLocalJadwalPoskoList()
  );

  // Reactive live subscriptions & window events for secondary Firestore collections (agenda, kunjungan, pembangunan, musrenbang, jadwal posko)
  useEffect(() => {
    const bump = () => setMenuDataTick((t) => t + 1);
    const unsubAgenda = subscribeAgendaFromFirestore(() => bump());
    const unsubKunjungan = subscribeKunjunganWarga(() => bump());
    const unsubPembangunan = subscribePembangunanSummary(() => bump());
    const unsubMusrenbangLock = subscribeMusrenbangLockStatus((st) => setMusrenbangLock(st));
    const unsubPosko = canAccountAccessTab(activeAccount.role, 'jadwal_posko')
      ? subscribeJadwalPoskoFromFirestore((items) => {
          setJadwalPoskoList(items);
          bump();
        })
      : () => {};

    if (canAccountAccessTab(activeAccount.role, 'musrenbang_2027')) {
      fetchMusrenbangLockStatus().then((st) => setMusrenbangLock(st)).catch(() => {});
      fetchAllMusrenbangItems().then((items) => setMusrenbangCount(items.length)).catch(() => {});
    }

    const handlePoskoUpdated = (e: Event) => {
      const detail = (e as CustomEvent<JadwalPoskoItem[]>).detail;
      if (Array.isArray(detail)) {
        setJadwalPoskoList(detail);
      } else {
        setJadwalPoskoList(getLocalJadwalPoskoList());
      }
      bump();
    };

    window.addEventListener('agenda-data-updated', bump);
    window.addEventListener('kunjungan-data-updated', bump);
    window.addEventListener('pembangunan-data-updated', bump);
    window.addEventListener('jadwal-posko-updated', handlePoskoUpdated);

    return () => {
      unsubAgenda();
      unsubKunjungan();
      unsubPembangunan();
      unsubMusrenbangLock();
      unsubPosko();
      window.removeEventListener('agenda-data-updated', bump);
      window.removeEventListener('kunjungan-data-updated', bump);
      window.removeEventListener('pembangunan-data-updated', bump);
      window.removeEventListener('jadwal-posko-updated', handlePoskoUpdated);
    };
  }, [activeAccount.role]);

  // Daftar tugas posko hari ini atau mendatang untuk akun Kepling (belum selesai)
  const keplingUpcomingPoskos = useMemo(() => {
    if (!isKepling) return [];
    const todayIso = getTodayLocalIso();
    return jadwalPoskoList
      .filter((p) => {
        if (!p || p.status === 'SELESAI') return false;
        if (!p.tanggal || p.tanggal < todayIso) return false;
        return isKeplingAssignedToPosko(p, activeAccount);
      })
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  }, [jadwalPoskoList, isKepling, activeAccount]);

  // Subscribe to real-time PBB updates (Firestore, API buffer, LocalStorage, BroadcastChannel)
  useEffect(() => {
    // 1. Subscribe to summary overview (instant 0ms loading)
    const unsubSummary = subscribePbbSummary(pbbYear, (ov) => {
      if (ov && ov.totalWp > 0) setSummaryOverview(ov);
    });

    let unsubSppt: () => void = () => {};

    if (isKepling && activeAccount.nomorLingkungan) {
      const lk = activeAccount.nomorLingkungan;
      getPbbSpptFromIndexedDb(pbbYear)
        .then((items) => {
          if (Array.isArray(items) && items.length > 0) {
            setSpptList(items.filter((it) => Number(it.lingkungan) === lk));
          }
        })
        .catch(() => {});
      unsubSppt = subscribePbbSpptForLingkungan(pbbYear, lk, (items) => {
        if (Array.isArray(items) && items.length > 0) setSpptList(items);
      });
    } else {
      // Super Admin or Kasi Pem: use local IndexedDB + 1-doc pbb_summary instead of downloading 22,585 docs on home dashboard
      const currentLocal = getLocalSpptForYear(pbbYear);
      if (currentLocal.length > 0) {
        setSpptList(currentLocal);
      }
      getPbbSpptFromIndexedDb(pbbYear)
        .then((items) => {
          if (Array.isArray(items) && items.length > 0) setSpptList(items);
        })
        .catch(() => {});
    }

    const handleSync = () => {
      if (!isKepling) {
        const updated = getLocalSpptForYear(pbbYear);
        setSpptList(updated);
      }
    };

    window.addEventListener('pbb-data-updated', handleSync);
    window.addEventListener('pbb-item-synced', handleSync);
    const handleWiped = () => setSpptList([]);
    window.addEventListener('pbb-wiped-all', handleWiped);

    const handleStorage = (e: StorageEvent) => {
      if (e.key && (e.key.includes('sikepling_sppt_pbb') || e.key.includes('sikepling_pbb_master_data'))) {
        handleSync();
      }
      if (e.key === 'sikepling_pbb_selected_year' && e.newValue) {
        const num = parseInt(e.newValue, 10);
        if (getSelectablePbbYears().includes(num)) setPbbYear(num);
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      unsubSummary();
      unsubSppt();
      window.removeEventListener('pbb-data-updated', handleSync);
      window.removeEventListener('pbb-item-synced', handleSync);
      window.removeEventListener('pbb-wiped-all', handleWiped);
      window.removeEventListener('storage', handleStorage);
    };
  }, [pbbYear, isKepling, activeAccount?.nomorLingkungan]);

  // Live PBB database summary computed directly from synced SPPT data (same as RekapPbbView)
  const pbbSummary = useMemo(() => {
    // For Kepling role, focus on their assigned Lingkungan; for Super Admin / Kasi, whole kelurahan
    const filteredList = isKepling && activeAccount.nomorLingkungan
      ? spptList.filter(item => Number(item.lingkungan) === activeAccount.nomorLingkungan)
      : spptList;

    if (filteredList.length > 0) {
      const totalCount = filteredList.length;
      const lunasList = filteredList.filter(item => getEffectivePbbStatus(item, pbbYear) === 'Sudah Bayar');
      const lunasCount = lunasList.length;
      const totalTarget = filteredList.reduce((acc, item) => acc + (Number(item.pbbTerutang) || 0), 0);
      const totalRealisasi = lunasList.reduce((acc, item) => {
        return acc + getEffectivePbbJumlahBayar(item, pbbYear);
      }, 0);
      const percent = totalTarget > 0 
        ? (totalRealisasi / totalTarget) * 100 
        : (totalCount > 0 ? (lunasCount / totalCount) * 100 : 0);
      const percentWp = totalCount > 0 ? (lunasCount / totalCount) * 100 : 0;

      return {
        totalCount,
        lunasCount,
        totalTarget,
        totalRealisasi,
        percent: percent > 0 ? percent : percentWp,
        percentWp,
      };
    }

    // Check summaryOverview baseline
    const overview = summaryOverview;
    if (overview && overview.totalWp > 0) {
      const lkTarget = isKepling && activeAccount.nomorLingkungan
        ? overview.lingkunganSummaries.find(lk => lk.lingkungan === activeAccount.nomorLingkungan)
        : null;

      if (lkTarget && lkTarget.totalWp > 0) {
        return {
          totalCount: lkTarget.totalWp,
          lunasCount: lkTarget.wpLunas,
          totalTarget: lkTarget.targetNominal,
          totalRealisasi: lkTarget.realisasiNominal,
          percent: lkTarget.persentaseRealisasi || lkTarget.persentaseWpLunas,
          percentWp: lkTarget.persentaseWpLunas,
        };
      }

      return {
        totalCount: overview.totalWp,
        lunasCount: overview.totalWpLunas,
        totalTarget: overview.totalTargetNominal,
        totalRealisasi: overview.totalRealisasiNominal,
        percent: overview.persentaseRealisasiNominal || overview.persentaseWpLunas,
        percentWp: overview.persentaseWpLunas,
      };
    }

    // Default clean state when database is empty (0 WP)
    return {
      totalCount: 0,
      lunasCount: 0,
      totalTarget: 0,
      totalRealisasi: 0,
      percent: 0,
      percentWp: 0,
    };
  }, [spptList, isKepling, activeAccount.nomorLingkungan, pbbYear, summaryOverview]);

  // Stats / Compliance Helpers
  const todayStr = getTodayLocalIso();
  
  const hasSubmittedReportToday = reports.some(
    (r) => isReportMatchingKepling(r, activeAccount) && isReportMatchingDate(r, todayStr)
  );

  const todayReportsList = reports.filter((r) => isReportMatchingDate(r, todayStr));
  const todayReportsCount = todayReportsList.length;
  const uniqueKeplingsWithReportsToday = new Set(
    todayReportsList.map((r) => r.keplingId || r.namaKepling || String(r.lingkungan))
  ).size;

  const todayReportsCountWib = useMemo(() => {
    const formatDateToWibIso = (dateInput: Date): string => {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Jakarta',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(dateInput);
      } catch {
        const wib = new Date(dateInput.getTime() + 7 * 60 * 60 * 1000);
        return wib.toISOString().slice(0, 10);
      }
    };

    const todayWibIso = formatDateToWibIso(new Date());
    const bulanIdMap: Record<string, string> = {
      januari: '01',
      februari: '02',
      maret: '03',
      april: '04',
      mei: '05',
      juni: '06',
      juli: '07',
      agustus: '08',
      september: '09',
      oktober: '10',
      november: '11',
      desember: '12',
    };

    const parseDateStringToIso = (raw?: string): string | null => {
      if (!raw || typeof raw !== 'string') return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;

      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return trimmed;
      }
      if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
        const parsed = new Date(trimmed);
        if (!isNaN(parsed.getTime())) return formatDateToWibIso(parsed);
        return trimmed.slice(0, 10);
      }

      const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
      if (dmy) {
        return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
      }

      const cleaned = trimmed.includes(',') ? trimmed.split(',').slice(1).join(',').trim() : trimmed;
      const parts = cleaned.split(/\s+/);
      if (parts.length >= 3) {
        const dayNum = parseInt(parts[0], 10);
        const monthStr = bulanIdMap[parts[1].toLowerCase()];
        const yearStr = parts[2];
        if (!isNaN(dayNum) && dayNum >= 1 && dayNum <= 31 && monthStr && /^\d{4}$/.test(yearStr)) {
          return `${yearStr}-${monthStr}-${String(dayNum).padStart(2, '0')}`;
        }
      }

      return null;
    };

    return reports.filter((r) => {
      if (!r) return false;
      const explicitDate = parseDateStringToIso(r.tanggalLaporan) || parseDateStringToIso(r.tanggal);
      if (explicitDate) {
        return explicitDate === todayWibIso;
      }
      if (r.createdAt) {
        const parsedCreated = new Date(r.createdAt);
        if (!isNaN(parsedCreated.getTime())) {
          return formatDateToWibIso(parsedCreated) === todayWibIso;
        }
      }
      return false;
    }).length;
  }, [reports]);

  const [apelRecords, setApelRecords] = useState<AbsensiApelHarian[]>(() => getLocalAbsensiApelList());

  useEffect(() => {
    let active = true;
    fetchAbsensiApelFromFirestore()
      .then((items) => {
        if (active && Array.isArray(items)) setApelRecords(items);
      })
      .catch(() => {});
    const unsubApel = subscribeAbsensiApelFromFirestore((items) => {
      if (active && Array.isArray(items)) setApelRecords(items);
    });
    const onApelLocal = () => {
      if (active) setApelRecords(getLocalAbsensiApelList());
    };
    window.addEventListener('absensi-apel-updated', onApelLocal);
    return () => {
      active = false;
      unsubApel();
      window.removeEventListener('absensi-apel-updated', onApelLocal);
    };
  }, []);

  const todayApelRecord = useMemo(
    () => apelRecords.find((r) => r.tanggal === todayStr) || null,
    [apelRecords, todayStr]
  );

  const myTodayApelEntry = useMemo(() => {
    if (!todayApelRecord || !isKepling) return null;
    return (
      todayApelRecord.entries?.[activeAccount.id] ||
      Object.values(todayApelRecord.entries || {}).find(
        (e) =>
          e.nomorLingkungan === activeAccount.nomorLingkungan ||
          e.namaKepling?.trim().toLowerCase() === activeAccount.nama.trim().toLowerCase()
      ) ||
      null
    );
  }, [todayApelRecord, isKepling, activeAccount]);

  const todayApelCount = useMemo(() => {
    if (todayApelRecord) {
      return Object.values(todayApelRecord.entries || {}).filter(
        (e) => e.status === 'Hadir' || e.status === 'Terlambat'
      ).length;
    }
    return 0;
  }, [todayApelRecord]);

  const hasAbsenApelToday = Boolean(
    myTodayApelEntry && (myTodayApelEntry.status === 'Hadir' || myTodayApelEntry.status === 'Terlambat')
  );
  const onOpenAbsenApel = () => {
    if (
      activeAccount.role === 'super_admin' ||
      activeAccount.role === 'sekretaris' ||
      activeAccount.role === 'kasi_pemerintahan'
    ) {
      onNavigate('absensi_kepling');
    } else {
      onNavigate('capaian');
    }
  };

  const isPbbAllowed =
    isKepling ||
    isAdmin ||
    activeAccount.role === 'sekretaris' ||
    activeAccount.role === 'kasi_pemerintahan' ||
    activeAccount.role === 'petugas_bapenda';

  // Helper to calculate incoming report & data record count for top-right card badges
  const getMenuCountBadge = useMemo(() => {
    return (id: string) => {
      switch (id) {
        case 'riwayat': {
          const count = isKepling
            ? reports.filter(r => isReportMatchingKepling(r, activeAccount)).length
            : reports.length;
          return { num: count, label: `${count} Laporan` };
        }
        case 'kunjungan': {
          const allVisits = getLocalKunjunganList();
          const count = isKepling
            ? allVisits.filter(v => isKunjunganMatchingKepling(v, activeAccount)).length
            : allVisits.length;
          return { num: count, label: `${count} Sambang` };
        }
        case 'agenda': {
          const count = getLocalAgendaList().length;
          return { num: count, label: `${count} Agenda` };
        }
        case 'jadwal_posko': {
          const allPosko = jadwalPoskoList.length > 0 ? jadwalPoskoList : getLocalJadwalPoskoList();
          const count = isKepling
            ? allPosko.filter((p) => isKeplingAssignedToPosko(p, activeAccount)).length
            : allPosko.length;
          return {
            num: count,
            label: isKepling ? `${count} Jadwal Saya` : `${count} Jadwal`,
          };
        }
        case 'absensi_kepling': {
          return { num: 24, label: `24 Kepling · PDF` };
        }
        case 'layanan_warga': {
          if (isAdmin) {
            return {
              num: pendingSuratCount + activeAduanCount,
              label: `${pendingSuratCount} Surat · ${activeAduanCount} Aduan`,
            };
          }
          return {
            num: isKepling ? 1 : 24,
            label: isKepling ? `Lingk. ${activeAccount.nomorLingkungan || ''}` : '24 Lingkungan',
          };
        }
        case 'umkm_admin': {
          return {
            num: pendingUmkmCount,
            label:
              pendingUmkmCount > 0
                ? `${pendingUmkmCount} Menunggu · ${approvedUmkmCount} Tayang`
                : `${approvedUmkmCount} UMKM Tayang`,
          };
        }
        case 'galeri_kegiatan': {
          return { num: 0, label: 'Beranda Publik' };
        }
        case 'musrenbang_2027': {
          return {
            num: musrenbangCount,
            label: `${musrenbangCount} Usulan · ${musrenbangLock.isLocked ? 'Dikunci' : 'Terbuka'}`,
          };
        }

        case 'pbb_lingkungan':
        case 'rekap_pbb': {
          const count = pbbSummary.totalCount || (isKepling && activeAccount.nomorLingkungan
            ? spptList.filter(item => Number(item.lingkungan) === activeAccount.nomorLingkungan).length
            : spptList.length);
          return { num: count, label: `${count.toLocaleString('id-ID')} SPPT` };
        }
        case 'realisasi_pembangunan': {
          const summary = getCachedPembangunanSummary();
          let count = 0;
          if (isKepling && activeAccount.nomorLingkungan) {
            const lkKey = String(Number(activeAccount.nomorLingkungan));
            count = summary.byLingkungan?.[lkKey]?.total || 0;
          } else {
            count = summary.totalProyek || 0;
          }
          if (count === 0) {
            const allPemb = getLocalPembangunanList(
              isKepling && activeAccount.nomorLingkungan ? activeAccount.nomorLingkungan : undefined
            );
            count = allPemb.length;
          }
          if (count === 0) {
            const scopedReps = isKepling
              ? reports.filter((r) => isReportMatchingKepling(r, activeAccount))
              : reports;
            count = scopedReps.filter((r) => Boolean(r.kinerja?.infrastrukturAdaGiat)).length;
          }
          return { num: count, label: `${count} Progres` };
        }
        case 'monitoring': {
          return { num: todayReportsCount, label: `${todayReportsCount} Lapor Hari Ini` };
        }
        case 'capaian':
        case 'capaian_admin': {
          return isKepling
            ? { num: 1, label: `Lingk. ${activeAccount.nomorLingkungan || ''}` }
            : { num: 24, label: `24 Kepling` };
        }
        case 'dashboard_kasi': {
          return { num: reports.length, label: `${reports.length} Laporan` };
        }
        case 'form': {
          const count = reports.filter(r => isReportMatchingKepling(r, activeAccount)).length;
          return { num: count, label: `${count} Laporan` };
        }
        default: {
          const defaultCount = isKepling
            ? reports.filter((r) => isReportMatchingKepling(r, activeAccount)).length
            : reports.length;
          return { num: defaultCount, label: `${defaultCount} Data` };
        }
      }
    };
  }, [
    reports,
    pbbSummary,
    spptList,
    jadwalPoskoList,
    isKepling,
    isAdmin,
    activeAccount,
    todayReportsCount,
    menuDataTick,
    pendingSuratCount,
    activeAduanCount,
    pendingUmkmCount,
    approvedUmkmCount,
    musrenbangCount,
    musrenbangLock.isLocked,
  ]);

  // Define menu items for UIX filtering strictly tailored per role
  const menuItems = useMemo(() => {
    const isPkk = isPkkRole(activeAccount.role);

    const pkkItems = [
      {
        id: 'kegiatan_pkk',
        mainGroup: 'pkk_kelurahan' as const,
        title: 'Laporan & Dokumentasi Kegiatan PKK',
        desc: 'Pencatatan dan dokumentasi foto kegiatan Pokja I, II, III, IV, Gotong Royong, PHBS, dan PKK Lingkungan.',
        category: 'laporan',
        icon: FileText,
        iconBg: 'bg-teal-50 text-teal-700',
        badge: 'Pokja I–IV',
        badgeColor: 'text-teal-700',
        bgGradient: 'bg-white text-slate-900 border-slate-200/80',
        action: () => onNavigate('kegiatan_pkk'),
      },
      {
        id: 'keuangan_pkk',
        mainGroup: 'pkk_kelurahan' as const,
        title: 'Buku Kas Umum (BKU) & Keuangan PKK',
        desc: 'Kelola kas masuk, kas keluar BKU, bukti alokasi dana, kuitansi transaksi, dan rekapitulasi keuangan TP PKK.',
        category: 'capaian',
        icon: Wallet,
        iconBg: 'bg-emerald-50 text-emerald-700',
        badge: 'Kas BKU',
        badgeColor: 'text-emerald-700',
        action: () => onNavigate('keuangan_pkk'),
      },
      {
        id: 'posyandu_pkk',
        mainGroup: 'pkk_kelurahan' as const,
        title: 'Laporan Posyandu (Permendagri 13/2024)',
        desc: 'Pelayanan 6 Bidang SPM Posyandu (Pendidikan, Kesehatan/ILP, PU, Perumahan, Trantibumlinmas, Sosial) dan rekap berjenjang.',
        category: 'laporan',
        icon: Baby,
        iconBg: 'bg-rose-50 text-rose-700',
        badge: '6 Bidang SPM',
        badgeColor: 'text-rose-700',
        action: () => onNavigate('posyandu_pkk'),
      },
      {
        id: 'dasa_wisma',
        mainGroup: 'pkk_kelurahan' as const,
        title: 'Rekapitulasi Dasa Wisma 24 Lingkungan',
        desc: 'Pencatatan kelompok Dasa Wisma, identitas ketua, binaan KK, ibu hamil, balita, lansia, & jamban sehat terpisah per-lingkungan.',
        category: 'laporan',
        icon: Users,
        iconBg: 'bg-emerald-50 text-emerald-700',
        badge: '24 Lingkungan',
        badgeColor: 'text-emerald-700',
        action: () => onNavigate('dasa_wisma'),
      },
      {
        id: 'buku_pkk',
        mainGroup: 'pkk_kelurahan' as const,
        title: '6 Buku Wajib Administrasi PKK',
        desc: 'Buku 1 Data Anggota, Buku 4 Notulen Rapat, Buku 5 Inventaris Aset, dan buku register wajib administrasi PKK.',
        category: 'laporan',
        icon: BookOpen,
        iconBg: 'bg-teal-50 text-teal-700',
        badge: 'Buku I–VI',
        badgeColor: 'text-teal-700',
        action: () => onNavigate('buku_pkk'),
      },
    ];

    // Dedicated Role Tim Penggerak PKK (Pusat Kendali Mandiri TP-PKK)
    if (isPkk) {
      return pkkItems;
    }

    if (isBapenda) {
      return [
        {
          id: 'pbb_lingkungan',
          title: `Rekapitulasi Realisasi PBB ${pbbYear}`,
          desc: `Pantau target dan realisasi penerimaan PBB-P2 Tahun ${pbbYear} di 24 Lingkungan Kelurahan Mangga (Akses Lihat Saja / Read-Only).`,
          category: 'capaian',
          icon: FileSpreadsheet,
          iconBg: 'bg-emerald-50 text-emerald-700',
          badge: `PBB ${pbbYear}`,
          badgeColor: 'bg-emerald-100 text-emerald-800',
          action: () => onNavigate('rekap_pbb'),
        },
      ];
    }

    // Role Kasi Tata Pemerintahan
    if (activeAccount.role === 'kasi_pemerintahan') {
      return [
        {
          id: 'dashboard_kasi',
          title: 'Dashboard Kasi Tata Pemerintahan',
          desc: 'Monitoring leaderboard penerimaan Opsir PBB dan capaian IKD 24 Kepling.',
          category: 'capaian',
          icon: Award,
          iconBg: 'bg-teal-50 text-teal-700',
          badge: 'UTAMA PEMERINTAHAN',
          badgeColor: 'bg-teal-100 text-teal-900',
          bgGradient: 'bg-white text-slate-900 border-slate-200/80',
          action: () => onNavigate('dashboard_kasi'),
        },
        {
          id: 'rekap_pbb',
          title: `Rekapitulasi Realisasi PBB-P2 ${pbbYear}`,
          desc: 'Monitoring data SPPT Wajib Pajak per lingkungan, status bayar lunas, dan ekspor lembar rekapitulasi PBB.',
          category: 'capaian',
          icon: FileSpreadsheet,
          iconBg: 'bg-emerald-50 text-emerald-700',
          badge: `PBB-P2 ${pbbYear}`,
          badgeColor: 'bg-emerald-100 text-emerald-800',
          action: () => onNavigate('rekap_pbb'),
        },
        {
          id: 'riwayat',
          title: 'Riwayat Laporan Pemerintahan',
          desc: 'Pusat arsip laporan kegiatan harian Kepling terkait administrasi kependudukan, IKD, dan pelayanan warga.',
          category: 'laporan',
          icon: History,
          iconBg: 'bg-slate-100 text-slate-700',
          badge: 'ARSIP LAPORAN',
          badgeColor: 'bg-slate-200 text-slate-800',
          action: () => onNavigate('riwayat'),
        },
        {
          id: 'layanan_warga',
          title: 'Layanan Surat & Aduan Warga',
          desc: 'Verifikasi berkas surat permohonan warga, penomoran resmi, download Word (.docx), dan pemantauan aduan.',
          category: 'laporan',
          icon: ClipboardList,
          iconBg: 'bg-blue-50 text-blue-700',
          badge: 'WARGA & SURAT',
          badgeColor: 'bg-blue-100 text-blue-900',
          action: () => onNavigate('layanan_warga'),
        },
      ];
    }

    // Role Kasi Pembangunan & Kesos
    if (activeAccount.role === 'kasi_pembangunan') {
      return [
        {
          id: 'dashboard_kasi',
          title: 'Dashboard Kasi Pembangunan & Kesos',
          desc: 'Monitoring realisasi pendataan 429 KK Perlinsos/DTKS, Posyandu, stunting, dan kepesertaan BPJS Ketenagakerjaan.',
          category: 'capaian',
          icon: Award,
          iconBg: 'bg-blue-50 text-blue-700',
          badge: 'UTAMA PEMBANGUNAN',
          badgeColor: 'bg-blue-100 text-blue-900',
          bgGradient: 'bg-white text-slate-900 border-slate-200/80',
          action: () => onNavigate('dashboard_kasi'),
        },
        {
          id: 'realisasi_pembangunan',
          title: 'Realisasi Pembangunan Infrastruktur',
          desc: 'Monitoring kondisi jalan rusak, perbaikan drainase/parit, paving block, lampu LPJU, dan Bedah Rumah RTLH.',
          category: 'laporan',
          icon: Wrench,
          iconBg: 'bg-indigo-50 text-indigo-700',
          badge: 'INFRASTRUKTUR & MUSRENBANG',
          badgeColor: 'bg-indigo-100 text-indigo-900',
          action: () => onNavigate('realisasi_pembangunan'),
        },
        {
          id: 'kunjungan',
          title: 'Kunjungan Harian Warga & Posyandu',
          desc: 'Log & rekam interaksi sambang silaturahmi, verifikasi bansos door-to-door, dan kegiatan sosial kemasyarakatan.',
          category: 'laporan',
          icon: Users,
          iconBg: 'bg-emerald-50 text-emerald-600',
          badge: 'KESEJAHTERAAN SOSIAL',
          badgeColor: 'bg-emerald-100 text-emerald-800',
          action: () => onNavigate('kunjungan'),
        },
        {
          id: 'riwayat',
          title: 'Riwayat Laporan Pembangunan & Kesos',
          desc: 'Pusat arsip laporan harian Kepling khusus bidang pembangunan fisik, posyandu, dan sosial kemasyarakatan.',
          category: 'laporan',
          icon: History,
          iconBg: 'bg-slate-100 text-slate-700',
          badge: 'ARSIP LAPORAN',
          badgeColor: 'bg-slate-200 text-slate-800',
          action: () => onNavigate('riwayat'),
        },
        {
          id: 'layanan_warga',
          title: 'Layanan Surat & Aduan Warga',
          desc: 'Pantau laporan aduan infrastruktur parit/jalan warga dan tindak lanjut lapangan.',
          category: 'laporan',
          icon: ClipboardList,
          iconBg: 'bg-blue-50 text-blue-700',
          badge: 'WARGA & ADUAN',
          badgeColor: 'bg-blue-100 text-blue-900',
          action: () => onNavigate('layanan_warga'),
        },
      ];
    }

    // Role Kasi Trantibum & Linmas
    if (activeAccount.role === 'kasi_trantibum') {
      return [
        {
          id: 'dashboard_kasi',
          title: 'Dashboard Kasi Trantibum & Linmas',
          desc: 'Monitoring 7 Bidang Trantibum: Poskamling, Infra Publik, Mediasi Warga, Posko Trantib, Bersemi, Sampah Liar, Faktor 74.',
          category: 'capaian',
          icon: Award,
          iconBg: 'bg-amber-50 text-amber-700',
          badge: '7 BIDANG TRANTIBUM',
          badgeColor: 'bg-amber-100 text-amber-900',
          bgGradient: 'bg-white text-slate-900 border-slate-200/80',
          action: () => onNavigate('dashboard_kasi'),
        },
        {
          id: 'jadwal_posko',
          title: 'Jadwal Posko (Trantibum, Banjir & Bersih Sampah)',
          desc: 'Kelola jadwal piket malam Kepling, penugasan personil, verifikasi foto kamera hadir, dan cetak PDF daftar hadir posko.',
          category: 'absen',
          icon: ShieldAlert,
          iconBg: 'bg-amber-50 text-amber-700',
          badge: 'POSKO MALAM',
          badgeColor: 'bg-amber-100 text-amber-900',
          action: () => onNavigate('jadwal_posko'),
        },
        {
          id: 'riwayat',
          title: 'Riwayat Laporan Ketentraman & Trantib',
          desc: 'Pusat arsip laporan giat ronda malam, penertiban sampah liar, mediasi perselisihan, dan penanganan gangguan kamtibmas.',
          category: 'laporan',
          icon: History,
          iconBg: 'bg-slate-100 text-slate-700',
          badge: 'ARSIP LAPORAN',
          badgeColor: 'bg-slate-200 text-slate-800',
          action: () => onNavigate('riwayat'),
        },
        {
          id: 'layanan_warga',
          title: 'Layanan Aduan Warga (Trantibum)',
          desc: 'Tindak lanjut laporan aduan kebersihan sampah liar, drainase parit, dan gangguan kamtibmas.',
          category: 'laporan',
          icon: ClipboardList,
          iconBg: 'bg-amber-50 text-amber-700',
          badge: 'ADUAN WARGA',
          badgeColor: 'bg-amber-100 text-amber-900',
          action: () => onNavigate('layanan_warga'),
        },
      ];
    }

    // Default: Super Admin or Kepling
    return [
      ...(!isKepling
        ? [
            {
              id: 'monitoring',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Monitoring Laporan 24 Lingkungan',
              desc: 'Pantau status pengiriman laporan harian, rekapitulasi kehadiran, dan kegiatan kebersihan/trantib 24 Lingkungan real-time.',
              category: 'laporan',
              icon: ShieldCheck,
              iconBg: 'bg-teal-50 text-teal-700',
              badge: 'Monitoring',
              badgeColor: 'text-teal-700',
              action: () => onNavigate('monitoring'),
            },
            ...(isAdmin
              ? [
                  {
                    id: 'rekap_poskamling',
                    mainGroup: 'kepala_lingkungan' as const,
                    title: 'Rekap Poskamling 24 Lingkungan',
                    desc: 'Pantau kepatuhan ronda malam harian, matriks bulanan 31 hari, pengingat WA Kepling, dan grafik peringkat kepatuhan.',
                    category: 'laporan',
                    icon: Shield,
                    iconBg: 'bg-emerald-50 text-emerald-700',
                    badge: 'Poskamling',
                    badgeColor: 'text-emerald-700',
                    action: () => onNavigate('rekap_poskamling'),
                  },
                  {
                    id: 'kelola_izin_kepling',
                    mainGroup: 'kepala_lingkungan' as const,
                    title: 'Persetujuan Izin / Cuti Kepling',
                    desc: 'Verifikasi pengajuan izin, cuti, dan sakit 24 Kepala Lingkungan yang otomatis tersinkron ke Absensi dan Rekap Poskamling.',
                    category: 'laporan',
                    icon: CalendarCheck2,
                    iconBg: 'bg-sky-50 text-sky-700',
                    badge: 'Izin Kepling',
                    badgeColor: 'text-sky-700',
                    action: () => onNavigate('kelola_izin_kepling'),
                  },
                ]
              : []),
          ]
        : []),
      {
        id: 'realisasi_pembangunan',
        mainGroup: 'kepala_lingkungan' as const,
        title: isKepling
          ? `Monitoring & Pembangunan Lingkungan ${activeAccount.nomorLingkungan || ''}`
          : 'Monitoring & Realisasi Pembangunan Wilayah',
        desc: isKepling
          ? `Pusat data realisasi fisik infrastruktur, perbaikan jalan, drainase parit, dan LPJU khusus Lingkungan ${activeAccount.nomorLingkungan || ''}.`
          : 'Pusat data realisasi fisik infrastruktur, perbaikan jalan, drainase parit, LPJU, dan Bedah Rumah RTLH.',
        category: 'laporan',
        icon: Wrench,
        iconBg: 'bg-rose-50 text-rose-700',
        badge: 'Sarpras',
        badgeColor: 'text-rose-700',
        action: () => onNavigate('realisasi_pembangunan'),
      },
      ...(canAccountAccessTab(activeAccount.role, 'musrenbang_2027')
        ? [
            {
              id: 'musrenbang_2027',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Usulan Musrenbang Kelurahan Mangga 2027',
              desc: musrenbangLock.isLocked
                ? 'Penerimaan warga sedang dikunci. Kelola rekap usulan, arsip Drive, dan buka kunci bila diperlukan.'
                : 'Kelola rekap usulan prioritas 2027, tautan Google Sheets, arsip Drive, serta bagikan link formulir ke masyarakat.',
              category: 'laporan',
              icon: musrenbangLock.isLocked ? Lock : Landmark,
              iconBg: musrenbangLock.isLocked ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700',
              badge: musrenbangLock.isLocked ? 'Dikunci' : 'Terbuka',
              badgeColor: musrenbangLock.isLocked ? 'text-rose-700' : 'text-amber-700',
              action: () => onNavigate('musrenbang_2027'),
            },
          ]
        : []),
      {
        id: 'layanan_warga',
        mainGroup: 'layanan_warga' as const,
        title: isKepling ? `Layanan Surat & Aduan Lingkungan ${activeAccount.nomorLingkungan || ''}` : 'Layanan Surat Keterangan & Aduan Warga',
        desc: isKepling
          ? `Validasi berkas 4-5 foto surat keterangan warga Lingkungan ${activeAccount.nomorLingkungan || ''} & tindak lanjuti aduan warga dengan foto stempel waktu.`
          : 'Pusat verifikasi permohonan surat keterangan warga 24 Lingkungan, penomoran resmi, download Word (.docx), & monitoring aduan warga.',
        category: 'laporan',
        icon: ClipboardList,
        iconBg: 'bg-blue-50 text-blue-700',
        badge: isKepling ? 'Verifikasi Kepling' : 'Layanan Publik',
        badgeColor: 'text-blue-700',
        action: () => onNavigate('layanan_warga'),
      },
      // 1. GIAT HARIAN (DAILY ACTIVITIES)
      ...(isKepling
        ? [
            {
              id: 'form',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Formulir Laporan Harian',
              desc: 'Input kegiatan harian Kepala Lingkungan: trantib, infrastruktur, kebersihan, PBB, & kemasyarakatan.',
              category: 'laporan',
              icon: FileText,
              iconBg: 'bg-emerald-50 text-emerald-600',
              badge: 'Utama',
              badgeColor: 'text-emerald-700',
              action: () => onNavigate('form'),
            },
            {
              id: 'lapor_poskamling',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Lapor Poskamling Harian',
              desc: 'Kirim laporan ronda malam harian lengkap dengan jam ronda, kondisi keamanan, catatan singkat, dan foto WebP.',
              category: 'laporan',
              icon: Shield,
              iconBg: 'bg-emerald-50 text-emerald-700',
              badge: 'Poskamling',
              badgeColor: 'text-emerald-700',
              action: () => onNavigate('lapor_poskamling'),
            },
            {
              id: 'izin_kepling',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Ajukan Izin / Cuti / Sakit',
              desc: 'Kirim permohonan izin resmi kepada Lurah Mangga lengkap dengan pengganti sementara, lampiran foto, & pencatatan otomatis Surat Masuk.',
              category: 'laporan',
              icon: CalendarCheck2,
              iconBg: 'bg-sky-50 text-sky-700',
              badge: 'Perizinan',
              badgeColor: 'text-sky-700',
              action: () => onNavigate('izin_kepling'),
            },
          ]
        : []),
      {
        id: 'kunjungan',
        mainGroup: 'kepala_lingkungan' as const,
        title: 'Buku Kunjungan Warga (Door-to-Door)',
        desc: 'Pencatatan langsung sambang warga per rumah, verifikasi status Perlinsos, aktivasi IKD, & kepatuhan PBB.',
        category: 'laporan',
        icon: Users,
        iconBg: 'bg-emerald-50 text-emerald-600',
        badge: 'Sambang Warga',
        badgeColor: 'text-emerald-700',
        action: () => onNavigate('kunjungan'),
      },
      {
        id: 'agenda',
        mainGroup: 'kepala_lingkungan' as const,
        title: 'Agenda & Jadwal Kegiatan Kelurahan',
        desc: 'Jadwal rapat, gotong royong, posyandu, dan agenda resmi kelurahan lengkap dengan status selesai, lokasi, peserta, & ekspor Excel.',
        category: 'laporan',
        icon: Calendar,
        iconBg: 'bg-emerald-50 text-emerald-700',
        badge: 'Agenda Resmi',
        badgeColor: 'text-emerald-700',
        action: () => onNavigate('agenda'),
      },
      {
        id: 'jadwal_posko',
        mainGroup: 'kepala_lingkungan' as const,
        title: 'Jadwal Posko (Trantibum, Banjir & Bersih Sampah)',
        desc: 'Jadwal piket malam Trantibum (Kantor Lurah), Siaga Banjir (Taman Segitiga Lk. 9), & Bersih Sampah Malam (Jl. Jamin Ginting), unggah foto kamera, & PDF.',
        category: 'absen',
        icon: ShieldAlert,
        iconBg: 'bg-amber-50 text-amber-700',
        badge: 'Posko Malam',
        badgeColor: 'text-amber-700',
        action: () => onNavigate('jadwal_posko'),
      },
      ...(isAdmin
        ? [
            {
              id: 'kegiatan_lurah',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Kegiatan Lurah Kelurahan Mangga',
              desc: 'Agenda & dokumentasi kegiatan resmi Lurah lengkap dengan nama kegiatan, hari/tanggal, waktu, lokasi, & foto kehadiran.',
              category: 'laporan',
              icon: Briefcase,
              iconBg: 'bg-indigo-50 text-indigo-700',
              badge: 'Kegiatan Lurah',
              badgeColor: 'text-indigo-700',
              action: () => onNavigate('kegiatan_lurah'),
            },
          ]
        : []),
      ...(isAdmin || activeAccount.role === 'sekretaris'
        ? [
            {
              id: 'surat_kedinasan',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Surat Kedinasan & Arsip Disposisi',
              desc: 'Kelola register surat masuk, surat keluar, SK Lurah, dan arsip persuratan resmi Kelurahan Mangga.',
              category: 'laporan',
              icon: Mail,
              iconBg: 'bg-teal-50 text-teal-700',
              badge: 'Persuratan',
              badgeColor: 'text-teal-700',
              action: () => onNavigate('surat_kedinasan'),
            },
          ]
        : []),
      ...((activeAccount.role as string) === 'super_admin' ||
      (activeAccount.role as string) === 'sekretaris' ||
      (activeAccount.role as string) === 'kasi_pemerintahan'
        ? [
            {
              id: 'absensi_kepling',
              mainGroup: 'kepala_lingkungan' as const,
              title:
                (activeAccount.role as string) === 'kasi_pemerintahan'
                  ? 'Absensi Apel Pagi Kepala Lingkungan (PDF)'
                  : 'Absensi Apel Pagi & Agenda Kepala Lingkungan (PDF)',
              desc:
                (activeAccount.role as string) === 'kasi_pemerintahan'
                  ? 'Daftar hadir Apel Pagi harian 24 Kepala Lingkungan (Hadir, Terlambat, Izin, Sakit, Alpa), rekap mingguan/bulanan & cetak PDF.'
                  : 'Daftar hadir Apel Pagi (10%) dan Agenda Kelurahan (5%) untuk 24 Kepala Lingkungan lengkap rekap harian, mingguan, bulanan & cetak PDF.',
              category: 'absen',
              icon: UserCheck,
              iconBg: 'bg-teal-50 text-teal-700',
              badge:
                (activeAccount.role as string) === 'kasi_pemerintahan'
                  ? 'Apel Pagi'
                  : 'Apel & Agenda',
              badgeColor: 'text-teal-700',
              action: () => onNavigate('absensi_kepling'),
            },
          ]
        : []),

      ...(isPbbAllowed
        ? [
            {
              id: 'pbb_lingkungan',
              mainGroup: 'kepala_lingkungan' as const,
              title: isKepling ? `Data PBB Lingkungan ${activeAccount.nomorLingkungan || ''}` : `Rekapitulasi Realisasi PBB ${pbbYear}`,
              desc: isKepling
                ? `Pantau target nominal PBB, daftar SPPT Wajib Pajak Lingkungan ${activeAccount.nomorLingkungan || ''}, dan tandai WP lunas.`
                : `Rekapitulasi target dan realisasi penerimaan PBB-P2 Tahun ${pbbYear} di 24 Lingkungan Kelurahan Mangga.`,
              category: 'capaian',
              icon: FileSpreadsheet,
              iconBg: 'bg-emerald-50 text-emerald-700',
              badge: isKepling ? 'PBB Lingkungan' : `PBB ${pbbYear}`,
              badgeColor: 'text-emerald-700',
              action: () => onNavigate('rekap_pbb'),
            },
          ]
        : []),

      // 3. INSIGHT & MONITORING (INSIGHT & MONITORING)
      {
        id: 'riwayat',
        mainGroup: 'kepala_lingkungan' as const,
        title: isKepling ? 'Riwayat Laporan Saya' : 'Database Riwayat Laporan',
        desc: isKepling
          ? 'Pusat arsip pencarian, filter, edit, dan ekspor laporan harian lingkungan Anda.'
          : 'Pusat arsip pencarian, filter, edit, verifikasi, dan ekspor laporan harian seluruh lingkungan.',
        category: 'laporan',
        icon: History,
        iconBg: 'bg-slate-100 text-slate-700',
        badge: 'Arsip',
        badgeColor: 'text-slate-600',
        action: () => onNavigate('riwayat'),
      },
      {
        id: 'capaian',
        mainGroup: 'kepala_lingkungan' as const,
        title: isKepling ? 'Dashboard Capaian Saya' : 'Kelola Target & Capaian 24 Kepling',
        desc: isKepling
          ? 'Grafik real-time realisasi target PBB, Perlinsos (DTKS), Kehadiran, dan Trantibum lingkungan Anda.'
          : 'Grafik real-time realisasi target PBB, Perlinsos (DTKS), dan Trantibum secara transparan.',
        category: 'capaian',
        icon: Trophy,
        iconBg: 'bg-amber-50 text-amber-600',
        badge: 'Target',
        badgeColor: 'text-amber-700',
        action: () => onNavigate(isKepling ? 'capaian' : 'capaian_admin'),
      },
      ...(isAdmin
        ? [
            {
              id: 'dashboard_kasi',
              mainGroup: 'kepala_lingkungan' as const,
              title: 'Dashboard Bidang Sektoral 3 Kasi',
              desc: 'Monitoring sektoral terpadu: PBB/IKD/Apel (Pemerintahan), Perlinsos/Posyandu (Pembangunan), dan Poskamling (Trantibum).',
              category: 'capaian',
              icon: Award,
              iconBg: 'bg-teal-50 text-teal-600',
              badge: '3 Sektoral',
              badgeColor: 'text-teal-700',
              action: () => onNavigate('dashboard_kasi'),
            },
            {
              id: 'umkm_admin',
              mainGroup: 'umkm_galeri' as const,
              title: 'Kelola Portal UMKM Kelurahan Mangga',
              desc: 'Verifikasi pendaftaran UMKM baru, gabung produk duplikat, sembunyikan/tayangkan etalase toko warga secara real-time.',
              category: 'laporan',
              icon: Store,
              iconBg: 'bg-amber-50 text-amber-700',
              badge: 'Portal UMKM',
              badgeColor: 'text-amber-700',
              action: () => onNavigate('umkm_admin'),
            },
            {
              id: 'galeri_kegiatan',
              mainGroup: 'umkm_galeri' as const,
              title: 'Galeri Kegiatan Kelurahan Mangga',
              desc: 'Kelola dokumentasi foto dan berita kegiatan resmi kelurahan yang tampil di halaman Beranda publik.',
              category: 'laporan',
              icon: Camera,
              iconBg: 'bg-teal-50 text-teal-700',
              badge: 'Dokumentasi Publik',
              badgeColor: 'text-teal-700',
              action: () => onNavigate('galeri_kegiatan'),
            },
            ...pkkItems,
          ]
        : []),
    ];
  }, [isBapenda, activeAccount.role, activeAccount.nomorLingkungan, isKepling, isAdmin, isPbbAllowed, pbbYear, musrenbangLock.isLocked, onNavigate]);

  const filteredMenus = menuItems.filter((item) => {
    const matchesSearch = item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          item.desc.toLowerCase().includes(searchQuery.toLowerCase());
    if (isAdmin) {
      const group = (item as { mainGroup?: string }).mainGroup || 'kepala_lingkungan';
      const matchesGroup = adminMainMenu === 'all' || group === adminMainMenu;
      return matchesSearch && matchesGroup;
    }
    const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-5 max-w-7xl mx-auto px-1 animate-fade-in">
      {/* Compact White Header Card — Clean Light Civic */}
      {isAdmin ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          {/* Row 1: Title + Subtitle */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight leading-snug truncate">
                Selamat Datang, <span className="text-[#059669]">{activeAccount.nama}</span>
              </h2>
              <p className="hidden sm:block text-xs text-slate-500 mt-0.5 truncate">
                SI-MANGGA · {activeAccount.jabatan} · Kelurahan Mangga, Medan Tuntungan
              </p>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
              <span>Realtime Aktif</span>
            </span>
          </div>

          {/* Row 2: Single-line Action Bar */}
          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={handleSyncFirestore}
              disabled={isSyncingFirestore}
              className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncingFirestore ? 'animate-spin' : ''}`} />
              <span>{isSyncingFirestore ? 'Menyinkronkan...' : 'Sinkronkan Cloud'}</span>
            </button>

            <div ref={utilityMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsUtilityMenuOpen((prev) => !prev)}
                aria-expanded={isUtilityMenuOpen}
                aria-haspopup="menu"
                className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                {isPullingCloud ? (
                  <RefreshCw className="w-3.5 h-3.5 text-[#059669] animate-spin shrink-0" />
                ) : (
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                )}
                <span>{isPullingCloud ? 'Menarik...' : 'Aksi'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                    isUtilityMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isUtilityMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 sm:w-80 rounded-xl bg-white text-slate-800 shadow-lg border border-slate-200 p-1.5 z-40 space-y-1 animate-fade-in"
                >
                  <div className="px-2.5 pt-1 pb-1 border-b border-slate-100">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                      Portal Publik &amp; Sistem
                    </p>
                  </div>

                  {/* 0. Pengumuman Beranda (Khusus Lurah / super_admin) */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      setIsPengumumanModalOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-emerald-50/70 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Megaphone className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Pengumuman Beranda</p>
                      <p className="text-[11px] text-slate-500 truncate">Tulis banner info &amp; poster warga (/)</p>
                    </div>
                  </button>

                  {/* 0b. Kontak Tiga Pilar (Khusus Lurah / super_admin) */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      setIsKontakTigaPilarModalOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-teal-50/70 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-teal-100 text-[#0F766E] flex items-center justify-center shrink-0">
                      <PhoneCall className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">Kontak Tiga Pilar</p>
                      <p className="text-[11px] text-slate-500 truncate">Edit WA Center, Babinsa &amp; Bhabinkamtibmas</p>
                    </div>
                  </button>

                  {/* 1. Tarik Data dari Cloud */}
                  {confirmPullCloud ? (
                    <div className="px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                      <p className="text-[11px] font-semibold text-emerald-950">
                        Tarik seluruh data terbaru dari server Cloud?
                      </p>
                      {pullProgressMsg && (
                        <p className="text-[10.5px] text-emerald-700 truncate">{pullProgressMsg}</p>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handlePullCloudFromMenu}
                          disabled={isPullingCloud}
                          className="flex-1 h-7 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isPullingCloud ? 'Menarik...' : 'Ya, Tarik Data'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPullCloud(false)}
                          className="px-2.5 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isPullingCloud}
                      onClick={() => setConfirmPullCloud(true)}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#059669] flex items-center justify-center shrink-0">
                        <DownloadCloud className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800">Tarik Data dari Cloud</p>
                        <p className="text-[11px] text-slate-500 truncate">Muat ulang seluruh koleksi Firestore</p>
                      </div>
                    </button>
                  )}

                  {/* 2. Siapkan Indeks Firestore */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      setIsIndexModalOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Database className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800">Siapkan Indeks Firestore</p>
                      <p className="text-[11px] text-slate-500 truncate">Panduan &amp; tautan indeks database</p>
                    </div>
                  </button>

                  {/* 3. Info Update */}
                  {onOpenUpdateModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityMenuOpen(false);
                        onOpenUpdateModal();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                        <Sparkles className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800">Info Update</p>
                        <p className="text-[11px] text-slate-500 truncate">Catatan versi &amp; fitur terbaru</p>
                      </div>
                    </button>
                  )}

                  {/* 4. Panduan */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      onOpenPPTModal();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                      <HelpCircle className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800">Panduan</p>
                      <p className="text-[11px] text-slate-500 truncate">Materi &amp; petunjuk SI-MANGGA</p>
                    </div>
                  </button>

                  {/* 5. Layout Mode Switcher */}
                  <div className="px-2.5 pt-2 pb-1.5 border-t border-slate-100 space-y-1.5">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                      Mode Tata Letak Ringkasan
                    </p>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100">
                      <button
                        type="button"
                        onClick={() => handleStyleChange('consolidated')}
                        className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          dashboardStyle === 'consolidated'
                            ? 'bg-white text-[#059669] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Terkonsolidasi
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStyleChange('classic')}
                        className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          dashboardStyle === 'classic'
                            ? 'bg-white text-[#059669] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Klasik
                      </button>
                    </div>
                  </div>

                  {/* 6. Destructive Action: Bersihkan Memori */}
                  <div className="pt-1 border-t border-slate-100">
                    {confirmCleanMemory ? (
                      <div className="px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
                        <p className="text-[11px] font-semibold text-rose-900">
                          Bersihkan cache sementara browser sekarang?
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleCleanBrowserMemory}
                            disabled={isCleaningMemory}
                            className="flex-1 h-7 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Ya, Bersihkan
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCleanMemory(false)}
                            className="px-2.5 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isCleaningMemory}
                        onClick={() => setConfirmCleanMemory(true)}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50 text-rose-600"
                      >
                        <span className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                          <Trash2 className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-rose-600">Bersihkan Memori</p>
                          <p className="text-[11px] text-rose-500/80 truncate">Ringankan cache sementara perangkat</p>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {pengumumanFeedback && (
            <div
              className={`mt-3 px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                pengumumanFeedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : pengumumanFeedback.type === 'info'
                  ? 'bg-slate-50 border-slate-200 text-slate-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <span>{pengumumanFeedback.msg}</span>
              <button
                type="button"
                onClick={() => setPengumumanFeedback(null)}
                className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>
          )}

          <FirestoreIndexModal
            isOpen={isIndexModalOpen}
            onClose={() => setIsIndexModalOpen(false)}
          />

          <PengumumanBerandaModal
            isOpen={isPengumumanModalOpen}
            onClose={() => setIsPengumumanModalOpen(false)}
            onSaved={(msg, type = 'success') => {
              setPengumumanFeedback({ msg, type });
              setTimeout(() => {
                setPengumumanFeedback((curr) => (curr?.msg === msg ? null : curr));
              }, 4500);
            }}
          />

          <KontakTigaPilarModal
            isOpen={isKontakTigaPilarModalOpen}
            onClose={() => setIsKontakTigaPilarModalOpen(false)}
            updatedBy={activeAccount.nama || activeAccount.jabatan || 'Lurah'}
            onSaved={(msg, type = 'success') => {
              setPengumumanFeedback({ msg, type });
              setTimeout(() => {
                setPengumumanFeedback((curr) => (curr?.msg === msg ? null : curr));
              }, 4500);
            }}
          />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          {/* Row 1: Title + Role Badge */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] tracking-tight leading-snug truncate">
                Halo, <span className="text-[#059669]">{activeAccount.nama}</span>
              </h2>
              <p className="hidden sm:block text-xs text-slate-500 mt-0.5 truncate">
                SI-MANGGA · {activeAccount.jabatan}
                {isKepling && ` · ${activeAccount.lingkungan ? (activeAccount.lingkungan.startsWith('Lingkungan') ? activeAccount.lingkungan : `Lingkungan ${activeAccount.lingkungan}`) : 'Wilayah Tugas'}`}
                {isKasi && ' · Dashboard Kasi Sektoral'}
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 whitespace-nowrap shrink-0">
              {activeAccount.jabatan}
            </span>
          </div>

          {/* Row 2: Single-line Action Bar */}
          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={handleSyncFirestore}
              disabled={isSyncingFirestore}
              className="bg-[#059669] hover:bg-[#047857] text-white h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
              title="Sinkronkan seluruh data laporan harian ke Cloud Firestore"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncingFirestore ? 'animate-spin' : ''}`} />
              <span>{isSyncingFirestore ? 'Menyinkronkan...' : 'Sinkronkan'}</span>
            </button>

            <div ref={utilityMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsUtilityMenuOpen((prev) => !prev)}
                aria-expanded={isUtilityMenuOpen}
                aria-haspopup="menu"
                className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Aksi</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                    isUtilityMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isUtilityMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-64 sm:w-72 rounded-xl bg-white text-slate-800 shadow-lg border border-slate-200 p-1.5 z-40 space-y-1 animate-fade-in"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsUtilityMenuOpen(false);
                      onOpenPPTModal();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 text-[#059669] shrink-0" />
                    <span className="text-xs font-semibold text-slate-700">Panduan Aplikasi</span>
                  </button>

                  {onOpenUpdateModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsUtilityMenuOpen(false);
                        onOpenUpdateModal();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="text-xs font-semibold text-slate-700">Info Update</span>
                    </button>
                  )}

                  <div className="px-2 py-2 border-t border-slate-100 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Mode Tata Letak
                    </p>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100">
                      <button
                        type="button"
                        onClick={() => handleStyleChange('consolidated')}
                        className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          dashboardStyle === 'consolidated'
                            ? 'bg-white text-[#059669] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Terkonsolidasi
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStyleChange('classic')}
                        className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          dashboardStyle === 'classic'
                            ? 'bg-white text-[#059669] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Klasik
                      </button>
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-100">
                    {confirmCleanMemory ? (
                      <div className="px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
                        <p className="text-[11px] font-semibold text-rose-900">Bersihkan cache sementara?</p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleCleanBrowserMemory}
                            className="flex-1 h-7 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Ya, Bersihkan
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCleanMemory(false)}
                            className="px-2.5 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCleanMemory(true)}
                        disabled={isCleaningMemory}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-50 text-left flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50 text-rose-600"
                        title="Bersihkan memori & cache sementara browser HP/komputer yang memperlambat sistem"
                      >
                        <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                        <span className="text-xs font-semibold text-rose-600">
                          {isCleaningMemory ? 'Membersihkan...' : 'Bersihkan Memori'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {hubNotice && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-bold flex items-center justify-between gap-2 border ${
            hubNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{hubNotice.msg}</span>
          <button
            type="button"
            onClick={() => setHubNotice(null)}
            className="px-2 py-0.5 rounded bg-white/80 hover:bg-white text-[11px] font-bold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Panel Ringkasan Status Sinkronisasi Real-Time (Hanya untuk non-Super Admin; Super Admin sudah terintegrasi di dropdown Aksi) */}
      {!isAdmin && (
        <RealtimeSyncStatusPanel
          isGoogleConnected={isGoogleConnected}
          googleUserEmail={googleUserEmail}
          spreadsheetTitle={spreadsheetTitle}
          onForceSyncAll={onForceSyncAll}
          isSuperAdmin={false}
        />
      )}

      {/* Agenda Kelurahan Banner / Slim Strip (Hanya Superadmin, Seklur & Kepling) */}
      {canAccountAccessTab(activeAccount.role, 'agenda') && (
        <AgendaKelurahanBanner
          activeAccount={activeAccount}
          onOpenAgenda={() => onNavigate('agenda')}
        />
      )}

      {/* Kartu Pengingat Ringkas Jadwal Posko & Piket untuk Akun Kepling (Hari Ini / Mendatang) */}
      {isKepling && keplingUpcomingPoskos.length > 0 && (() => {
        const todayIso = getTodayLocalIso();
        const nextPosko = keplingUpcomingPoskos[0];
        const isToday = nextPosko.tanggal === todayIso;
        const myEntry = findAssignedPetugasForKepling(nextPosko, activeAccount);
        const alreadyPresent = myEntry?.statusKehadiran === 'Hadir';
        const extraCount = keplingUpcomingPoskos.length - 1;
        const formattedDate = (() => {
          const [y, m, d] = (nextPosko.tanggal || '').split('-').map(Number);
          if (!y || !m || !d) return nextPosko.tanggal;
          return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          });
        })();

        return (
          <div className="bg-white text-slate-900 rounded-2xl p-3.5 sm:p-4 shadow-xs border border-amber-200/90 border-l-4 border-l-amber-500 overflow-hidden animate-fade-in">
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>

                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      ✓ Tugas Anda
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        isToday
                          ? 'bg-amber-100 text-amber-900 border border-amber-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {isToday ? 'Jadwal Hari Ini' : 'Jadwal Mendatang'}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        alreadyPresent
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {alreadyPresent ? 'Sudah Absen' : 'Belum Absen'}
                    </span>
                    {extraCount > 0 && (
                      <span className="text-[10px] font-semibold text-slate-500">
                        +{extraCount} jadwal lainnya
                      </span>
                    )}
                  </div>

                  <h4 className="font-bold text-sm sm:text-base text-slate-900 tracking-tight break-words leading-snug line-clamp-2">
                    {nextPosko.namaPosko}
                  </h4>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 break-words">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700 break-words">
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        {formattedDate}
                        {nextPosko.waktuMulai ? ` • ${nextPosko.waktuMulai}` : ''}
                      </span>
                    </span>
                    <span className="text-slate-300 hidden sm:inline">•</span>
                    <span className="inline-flex items-start gap-1 break-words min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                      <span className="break-words">{nextPosko.lokasiPosko}</span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 w-full md:w-auto pt-2.5 md:pt-0 border-t border-slate-100 md:border-t-0 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('jadwal_posko')}
                  className="w-full md:w-auto h-9 px-3.5 bg-[#059669] hover:bg-[#047857] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <span>{alreadyPresent ? 'Lihat Jadwal Posko' : 'Buka & Absen Posko'}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4 KARTU KPI RINGKASAN EKSEKUTIF LURAH (SUPER ADMIN) — 2x2 ABOVE THE FOLD */}
      {isAdmin && (
        <section aria-label="Ringkasan KPI Harian Lurah" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('layanan_warga')}
            className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 transition-all text-left cursor-pointer group flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 truncate">Antrean Surat</span>
              <span className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 border border-sky-100 flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </span>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums tracking-tight leading-none mt-1">
                {!isSuratKpiReady && pendingSuratCount === 0 ? '—' : pendingSuratCount}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span className="truncate">Menunggu verifikasi</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#059669] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('layanan_warga')}
            className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 transition-all text-left cursor-pointer group flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 truncate">Aduan Aktif</span>
              <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0">
                <MessageSquareWarning className="w-4 h-4" />
              </span>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums tracking-tight leading-none mt-1">
                {!isAduanKpiReady && activeAduanCount === 0 ? '—' : activeAduanCount}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span className="truncate">Diterima / diproses</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#059669] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('umkm_admin')}
            className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 transition-all text-left cursor-pointer group flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 truncate">UMKM Menunggu</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-100 flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </span>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums tracking-tight leading-none mt-1">
                {!isUmkmKpiReady && pendingUmkmCount === 0 ? '—' : pendingUmkmCount}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span className="truncate tabular-nums">
                  {!isUmkmKpiReady && approvedUmkmCount === 0
                    ? 'Memuat toko...'
                    : `${approvedUmkmCount} toko tayang`}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#059669] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('monitoring')}
            className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs hover:border-emerald-300 transition-all text-left cursor-pointer group flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 truncate">Laporan Hari Ini</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-100 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </span>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold text-[#0F172A] tabular-nums tracking-tight leading-none mt-1">
                {todayReportsCount}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span className="truncate tabular-nums">
                  {uniqueKeplingsWithReportsToday}/24 Kepling · {todayApelCount} apel
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#059669] group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </div>
          </button>
        </section>
      )}

      {/* MENU UTAMA SUPER ADMIN: KEPALA LINGKUNGAN, PKK KELURAHAN, LAYANAN WARGA, UMKM & GALERI */}
      {isAdmin && (
        <section aria-label="Menu Utama Super Admin" className="space-y-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Menu Utama Super Admin
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Akses cepat seluruh bidang kerja, layanan warga, UMKM, dan dokumentasi kegiatan kelurahan.
              </p>
            </div>
            {adminMainMenu !== 'all' && (
              <button
                type="button"
                onClick={() => setAdminMainMenu('all')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 underline cursor-pointer whitespace-nowrap"
              >
                Tampilkan Semua Sub-Menu
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            {/* 1. Kepala Lingkungan (13 sub-menu termasuk Musrenbang 2027 & Link Publik) */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setAdminMainMenu((prev) => (prev === 'kepala_lingkungan' ? 'all' : 'kepala_lingkungan'));
                document.getElementById('hub-submenu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setAdminMainMenu((prev) => (prev === 'kepala_lingkungan' ? 'all' : 'kepala_lingkungan'));
                }
              }}
              className={`rounded-2xl border p-5 text-left transition-all cursor-pointer flex flex-col justify-between gap-4 hover:shadow-sm ${
                adminMainMenu === 'kepala_lingkungan'
                  ? 'bg-teal-50/40 border-teal-500'
                  : 'bg-white border-slate-200/80 hover:border-teal-300'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-100/80 px-2 py-0.5 rounded-full tabular-nums">
                    13 sub-menu
                  </span>
                </div>
                <div>
                  <h4 className="text-[15px] font-bold text-slate-900">Kepala Lingkungan</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Monitoring 24 Kepling, Pembangunan, Musrenbang 2027, Agenda, Posko, Absensi, PBB-P2, Surat &amp; 3 Kasi.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleCopyMusrenbangLink}
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
                    title="Salin link formulir Musrenbang 2027 untuk masyarakat"
                  >
                    {copiedMusrenbangLink ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedMusrenbangLink ? 'Tersalin' : 'Link Musrenbang'}</span>
                  </button>

                  <a
                    href={publicMusrenbangWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Kirim WA</span>
                  </a>
                </div>
                <div className="flex items-center justify-between text-xs font-semibold text-teal-700">
                  <span>
                    {adminMainMenu === 'kepala_lingkungan' ? 'Sub-menu ditampilkan' : 'Lihat sub-menu'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* 2. PKK Kelurahan (5 sub-menu) */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setAdminMainMenu((prev) => (prev === 'pkk_kelurahan' ? 'all' : 'pkk_kelurahan'));
                document.getElementById('hub-submenu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setAdminMainMenu((prev) => (prev === 'pkk_kelurahan' ? 'all' : 'pkk_kelurahan'));
                }
              }}
              className={`rounded-2xl border p-5 text-left transition-all cursor-pointer flex flex-col justify-between gap-4 hover:shadow-sm ${
                adminMainMenu === 'pkk_kelurahan'
                  ? 'bg-teal-50/40 border-teal-500'
                  : 'bg-white border-slate-200/80 hover:border-teal-300'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 border border-teal-100 flex items-center justify-center shrink-0">
                    <Flower2 className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-100/80 px-2 py-0.5 rounded-full tabular-nums">
                    5 sub-menu
                  </span>
                </div>
                <div>
                  <h4 className="text-[15px] font-bold text-slate-900">PKK Kelurahan</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Kegiatan Pokja I–IV, Buku Kas Umum Keuangan PKK, Dasa Wisma 24 Lingkungan, Posyandu &amp; 6 Buku Wajib.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-teal-700">
                <span>
                  {adminMainMenu === 'pkk_kelurahan' ? 'Sub-menu ditampilkan' : 'Lihat sub-menu PKK'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>

            {/* 3. Layanan Warga */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('layanan_warga')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigate('layanan_warga');
                }
              }}
              className="rounded-2xl border border-slate-200/80 bg-white hover:border-teal-300 hover:shadow-sm p-5 text-left transition-all cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 border border-sky-100 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-100/80 px-2 py-0.5 rounded-full">
                    24 Lingkungan
                  </span>
                </div>
                <div>
                  <h4 className="text-[15px] font-bold text-slate-900">Layanan Warga</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Verifikasi permohonan surat keterangan online, penomoran resmi, cetak Word (.docx), arsip Drive &amp; aduan.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-sky-700">
                <span>Buka Surat &amp; Aduan</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>

            {/* 4. Portal UMKM & Galeri Kegiatan */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                setAdminMainMenu((prev) => (prev === 'umkm_galeri' ? 'all' : 'umkm_galeri'));
                document.getElementById('hub-submenu-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setAdminMainMenu((prev) => (prev === 'umkm_galeri' ? 'all' : 'umkm_galeri'));
                }
              }}
              className={`rounded-2xl border p-5 text-left transition-all cursor-pointer flex flex-col justify-between gap-4 hover:shadow-sm ${
                adminMainMenu === 'umkm_galeri'
                  ? 'bg-teal-50/40 border-teal-500'
                  : 'bg-white border-slate-200/80 hover:border-teal-300'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-100/80 px-2 py-0.5 rounded-full tabular-nums">
                    2 modul publik
                  </span>
                </div>
                <div>
                  <h4 className="text-[15px] font-bold text-slate-900">Portal UMKM &amp; Galeri</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Verifikasi pendaftaran UMKM warga, kelola etalase toko, dan publikasikan galeri kegiatan resmi kelurahan.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate('umkm_admin');
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>Kelola UMKM</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate('galeri_kegiatan');
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:text-amber-900 cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Galeri Kegiatan</span>
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs font-semibold text-teal-700">
                  <span>
                    {adminMainMenu === 'umkm_galeri' ? 'Sub-menu ditampilkan' : 'Lihat modul publik'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3 Pilar Utama SI-MANGGA Banner Quick Navigation (Seklur & Kepling) */}
      {(activeAccount.role === 'sekretaris' || isKepling) && (
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-700" />
              <h3 className="text-xs sm:text-sm font-bold uppercase text-slate-900 tracking-wider">
                3 Pilar Layanan Utama SI-MANGGA
              </h3>
            </div>
            <span className="text-[11px] font-medium text-slate-500 hidden sm:inline">
              Kelurahan Mangga · Medan Tuntungan
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Pilar 1 */}
            <div 
              onClick={() => onNavigate(isKepling ? 'form' : 'monitoring')}
              className="p-3.5 bg-slate-50/80 hover:bg-emerald-50/60 border border-slate-200/90 hover:border-emerald-300 rounded-xl transition-all cursor-pointer group flex items-center gap-3.5"
            >
              <div className="w-10 h-10 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-2xs transition-transform group-hover:scale-102">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-emerald-800 uppercase block tracking-wider">Pilar 1</span>
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {isKepling ? 'Laporan Harian & Kinerja' : 'Kinerja Kepling & Layanan'}
                </h4>
                <p className="text-[11px] text-slate-500 truncate">
                  {isKepling ? 'Input Laporan & Target' : 'Monitoring & Evaluasi Wilayah'}
                </p>
              </div>
            </div>

            {/* Pilar 2 */}
            <div 
              onClick={() => onNavigate(isKepling ? 'kunjungan' : 'absensi_kepling')}
              className="p-3.5 bg-slate-50/80 hover:bg-teal-50/60 border border-slate-200/90 hover:border-teal-300 rounded-xl transition-all cursor-pointer group flex items-center gap-3.5"
            >
              <div className="w-10 h-10 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-2xs transition-transform group-hover:scale-102">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-teal-800 uppercase block tracking-wider">Pilar 2</span>
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {isKepling ? 'Buku Kunjungan Warga' : 'Absensi Kepling'}
                </h4>
                <p className="text-[11px] text-slate-500 truncate">
                  {isKepling ? 'Sambang Door-to-Door Wilayah' : 'Daftar Hadir & Cetak PDF A4'}
                </p>
              </div>
            </div>

            {/* Pilar 3 */}
            <div 
              onClick={() => onNavigate(isKepling ? 'rekap_pbb' : 'surat_kedinasan')}
              className="p-3.5 bg-slate-50/80 hover:bg-blue-50/60 border border-slate-200/90 hover:border-blue-300 rounded-xl transition-all cursor-pointer group flex items-center gap-3.5"
            >
              <div className="w-10 h-10 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0 shadow-2xs transition-transform group-hover:scale-102">
                <Database className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-blue-800 uppercase block tracking-wider">Pilar 3</span>
                <h4 className="text-xs font-bold text-slate-900 truncate">
                  {isKepling ? `Realisasi PBB ${pbbYear}` : 'Surat Kedinasan'}
                </h4>
                <p className="text-[11px] text-slate-500 truncate">
                  {isKepling ? 'Cek SPPT & Pemetaan WP' : 'Arsip Surat Masuk, Keluar & SK'}
                </p>
              </div>
            </div>

            {/* Menu Khusus Berdampingan: Musrenbang 2027 */}
            <div
              onClick={() => onNavigate('musrenbang_2027')}
              className={`p-3.5 border-2 rounded-xl transition-all cursor-pointer group flex items-center gap-3.5 ${
                musrenbangLock.isLocked
                  ? 'bg-rose-50/70 hover:bg-rose-100/70 border-rose-300'
                  : 'bg-amber-50/70 hover:bg-amber-100/70 border-amber-300'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-lg text-white flex items-center justify-center shrink-0 shadow-2xs transition-transform group-hover:scale-102 ${
                  musrenbangLock.isLocked ? 'bg-rose-600' : 'bg-amber-600'
                }`}
              >
                {musrenbangLock.isLocked ? <Lock className="w-5 h-5" /> : <Landmark className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black text-amber-900 uppercase block tracking-wider">
                  Menu Khusus · {musrenbangLock.isLocked ? 'Dikunci' : `${musrenbangCount} Usulan`}
                </span>
                <h4 className="text-xs font-black text-slate-900 truncate">
                  Musrenbang 2027
                </h4>
                <p className="text-[11px] text-slate-600 truncate">
                  Rekap Usulan &amp; Ekspor Laporan
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MENU KHUSUS TERPISAH UNTUK KASI PEMERINTAHAN / PEMBANGUNAN */}
      {!isAdmin &&
        activeAccount.role !== 'sekretaris' &&
        !isKepling &&
        canAccountAccessTab(activeAccount.role, 'musrenbang_2027') && (
        <div
          onClick={() => onNavigate('musrenbang_2027')}
          className={`rounded-2xl p-4 sm:p-5 border-2 transition-all cursor-pointer shadow-sm hover:shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            musrenbangLock.isLocked
              ? 'bg-gradient-to-r from-rose-50 via-amber-50/50 to-white border-rose-300 hover:border-rose-500'
              : 'bg-gradient-to-r from-amber-50 via-emerald-50/60 to-white border-amber-300 hover:border-amber-500'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 shadow-xs text-white ${
                musrenbangLock.isLocked ? 'bg-rose-600' : 'bg-amber-600'
              }`}
            >
              {musrenbangLock.isLocked ? <Lock className="w-6 h-6" /> : <Landmark className="w-6 h-6" />}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md bg-slate-900 text-white">
                  Menu Khusus · Terpisah dari Layanan Reguler
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md ${
                    musrenbangLock.isLocked
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {musrenbangLock.isLocked ? (
                    <>
                      <Lock className="w-3 h-3" />
                      <span>Pengajuan Dikunci Admin</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3" />
                      <span>Penerimaan Terbuka</span>
                    </>
                  )}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Usulan Musrenbang Kelurahan Mangga Tahun 2027
              </h3>
              <p className="text-xs text-slate-600">
                Pantau rekap usulan pembangunan warga tahun anggaran 2027 serta ekspor laporan resmi Musrenbang.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
            <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-center">
              <span className="text-[10px] font-bold text-slate-500 block uppercase">Total Usulan</span>
              <span className="text-sm font-black text-slate-900">{musrenbangCount}</span>
            </div>
            <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black">
              <span>Buka Menu Khusus</span>
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>
        </div>
      )}

      {/* RENDER MODE A: MODERN CONSOLIDATED BENTO-GRID */}
      {dashboardStyle === 'consolidated' ? (
        <div className="space-y-6">
          {/* Quick Access Agenda Kelurahan, Jadwal Posko & Kegiatan Lurah (Filtered Strict by Role) */}
          {(canAccountAccessTab(activeAccount.role, 'agenda') ||
            canAccountAccessTab(activeAccount.role, 'jadwal_posko')) && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-700" />
                  <h3 className="text-xs sm:text-sm font-black uppercase text-slate-900 tracking-wider">
                    {activeAccount.role === 'kasi_trantibum'
                      ? 'Jadwal Posko Malam (Trantibum, Banjir & Kebersihan)'
                      : 'Agenda Kelurahan & Jadwal Posko'}
                  </h3>
                </div>
                <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                  Posko Malam 20.00 / 21.00 WIB s/d Selesai
                </span>
              </div>

              <div
                className={
                  isKepling
                    ? 'grid grid-cols-1 sm:grid-cols-3 gap-3'
                    : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'
                }
              >
                {canAccountAccessTab(activeAccount.role, 'agenda') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('agenda')}
                    className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/70 text-left transition-all cursor-pointer group flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                      <Calendar className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 truncate">Agenda Kelurahan</h4>
                      <p className="text-[11px] text-slate-600 truncate">Daftar agenda resmi kelurahan</p>
                    </div>
                  </button>
                )}

                {canAccountAccessTab(activeAccount.role, 'jadwal_posko') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('jadwal_posko')}
                    className="p-3.5 rounded-xl border border-amber-300 bg-amber-50/70 hover:bg-amber-100 text-left transition-all cursor-pointer group flex items-center gap-3 shadow-2xs"
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 truncate">Jadwal Posko</h4>
                      <p className="text-[11px] text-amber-900 font-semibold truncate">
                        Trantibum, Siaga Banjir &amp; Bersih Sampah Malam
                      </p>
                    </div>
                  </button>
                )}

                {isKepling && canAccountAccessTab(activeAccount.role, 'izin_kepling') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('izin_kepling')}
                    className="p-3.5 rounded-2xl border border-sky-200 bg-sky-50/70 hover:bg-sky-50 text-left transition-all cursor-pointer group flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                      <CalendarOff className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 truncate">Izin / Cuti</h4>
                      <p className="text-[11px] text-sky-900/80 font-medium truncate">
                        Ajukan cuti &amp; izin keluar wilayah
                      </p>
                    </div>
                  </button>
                )}

                {canAccountAccessTab(activeAccount.role, 'kegiatan_lurah') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('kegiatan_lurah')}
                    className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100/70 text-left transition-all cursor-pointer group flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                      <Briefcase className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 truncate">Kegiatan Lurah</h4>
                      <p className="text-[11px] text-slate-600 truncate">Dokumentasi kegiatan &amp; foto</p>
                    </div>
                  </button>
                )}

                {canAccountAccessTab(activeAccount.role, 'absensi_kepling') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('absensi_kepling')}
                    className="p-3.5 rounded-xl border border-teal-200 bg-teal-50/50 hover:bg-teal-100/70 text-left transition-all cursor-pointer group flex items-center gap-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-slate-900 truncate">Absensi Kepling (PDF)</h4>
                      <p className="text-[11px] text-slate-600 truncate">Cetak 1 Lembar A4 Presisi</p>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}
          
          {/* Quick Stats Bento Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            
            {/* 1. SEKSI TATA PEMERINTAHAN BENTO ROW */}
            {activeAccount.role === 'kasi_pemerintahan' && (
              <>
                <div 
                  onClick={() => onNavigate('dashboard_kasi')}
                  className="bg-slate-900 border border-slate-800 hover:border-teal-500/80 p-5 rounded-2xl text-white shadow-md transition-all cursor-pointer group relative overflow-hidden flex flex-col justify-between min-h-[220px]"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-teal-500/10 rounded-full blur-2xl -mr-8 -mt-8" />
                  <div className="space-y-1.5 z-10">
                    <span className="text-[9px] uppercase font-black tracking-widest text-teal-400 bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
                      🏛️ Tata Pemerintahan
                    </span>
                    <h3 className="text-lg font-black tracking-tight mt-2 flex items-center gap-1.5 text-slate-100">
                      <span>Dashboard Leaderboard PBB & IKD</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
                      Monitoring peringkat capaian Opsir PBB, IKD, dan kedisiplinan apel pagi di 24 Lingkungan.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-4 z-10">
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Status Wilayah</p>
                      <p className="text-xs sm:text-sm font-black text-teal-400 mt-1">24 Lingkungan</p>
                    </div>
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Keaktifan</p>
                      <p className="text-xs sm:text-sm font-black text-emerald-400 mt-1">{todayApelCount} Hadir</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-800/80 mt-4 flex items-center justify-between text-xs font-black text-teal-400 group-hover:text-teal-300">
                    <span>Buka Dashboard Pemerintahan →</span>
                  </div>
                </div>

                <div 
                  onClick={() => onNavigate('rekap_pbb')}
                  className="bg-white border border-slate-200 hover:border-emerald-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9px] uppercase font-black tracking-widest text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">
                        📊 Realisasi PBB-P2 2026
                      </span>
                      {(unreadCounts?.['rekap_pbb'] || 0) > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs animate-pulse">
                          {unreadCounts!['rekap_pbb']} Pindah NOP
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-bold">SPPT Master</span>
                      )}
                    </div>
                    <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                      Kolektibilitas Pajak PBB
                    </h3>
                    <div className="pt-2 space-y-2">
                      <div className="flex items-end justify-between text-xs font-black">
                        <span className="text-slate-500">Realisasi Penerimaan</span>
                        <span className="text-emerald-700 text-sm">{pbbSummary.percent.toFixed(1)}%</span>
                      </div>
                      <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                        <div 
                          className="h-full bg-emerald-600 rounded-full transition-all duration-1000 group-hover:bg-emerald-500"
                          style={{ width: `${Math.min(100, pbbSummary.percent)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-600 font-bold pt-1 leading-none">
                        <span className="text-emerald-700">Lunas: {pbbSummary.lunasCount.toLocaleString('id-ID')} WP</span>
                        <span className="text-slate-500">Target: {pbbSummary.totalCount.toLocaleString('id-ID')} WP</span>
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-emerald-700 group-hover:text-emerald-600">
                    <span>Kelola Lembar SPPT PBB →</span>
                  </div>
                </div>

                <div 
                  onClick={() => onNavigate('riwayat')}
                  className="bg-white border border-slate-200 hover:border-blue-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                >
                  <div className="space-y-1.5">
                    <span className="text-[9px] uppercase font-black tracking-widest text-blue-800 bg-blue-100 px-2 py-0.5 rounded border border-blue-200">
                      📜 Arsip Pemerintahan
                    </span>
                    <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                      Riwayat Laporan Pemerintahan
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium leading-relaxed mt-1">
                      Pusat arsip laporan harian Kepling bidang PBB-P2, akselerasi IKD, kependudukan, dan ketatawilayahan 24 Lingkungan.
                    </p>
                    <div className="bg-blue-50/60 p-2.5 rounded-xl border border-blue-100 mt-2">
                      <p className="text-[10px] text-blue-700 font-bold">Laporan Disaring Khusus</p>
                      <p className="text-xs font-black text-blue-900 mt-0.5">Seksi Tata Pemerintahan</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-blue-700 group-hover:text-blue-600">
                    <span>Buka Arsip Pemerintahan →</span>
                  </div>
                </div>
              </>
            )}

            {/* 2. SEKSI PEMBANGUNAN & KESOS BENTO ROW */}
            {activeAccount.role === 'kasi_pembangunan' && (
              <>
                <div 
                  onClick={() => onNavigate('dashboard_kasi')}
                  className="bg-slate-900 border border-slate-800 hover:border-blue-500/80 p-5 rounded-2xl text-white shadow-md transition-all cursor-pointer group relative overflow-hidden flex flex-col justify-between min-h-[220px]"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/10 rounded-full blur-2xl -mr-8 -mt-8" />
                  <div className="space-y-1.5 z-10">
                    <span className="text-[9px] uppercase font-black tracking-widest text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                      🏗️ Pembangunan & Kesos
                    </span>
                    <h3 className="text-lg font-black tracking-tight mt-2 flex items-center gap-1.5 text-slate-100">
                      <span>Dashboard Perlinsos & Stunting</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
                      Monitoring pendataan 429 KK Perlinsos/DTKS, penimbangan stunting posyandu, dan BPJS.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-4 z-10">
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Target Perlinsos</p>
                      <p className="text-xs sm:text-sm font-black text-blue-400 mt-1">429 KK Mangga</p>
                    </div>
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Layanan Posyandu</p>
                      <p className="text-xs sm:text-sm font-black text-emerald-400 mt-1">ILP Terpadu</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-800/80 mt-4 flex items-center justify-between text-xs font-black text-blue-400 group-hover:text-blue-300">
                    <span>Buka Dashboard Pembangunan →</span>
                  </div>
                </div>

                <div 
                  onClick={() => onNavigate('realisasi_pembangunan')}
                  className="bg-white border border-slate-200 hover:border-indigo-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] uppercase font-black tracking-widest text-indigo-800 bg-indigo-100 px-2 py-0.5 rounded border border-indigo-200">
                        🛣️ Sarpras & Infrastruktur
                      </span>
                      <span className="text-[10px] text-slate-400 font-bold">Fisik</span>
                    </div>
                    <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                      Realisasi Pembangunan Fisik
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium leading-relaxed mt-1">
                      Monitoring perbaikan jalan berlubang, drainase/parit, penerangan LPJU, paving blok, & bedah rumah.
                    </p>
                    <div className="bg-indigo-50/60 p-2.5 rounded-xl border border-indigo-100 mt-2">
                      <p className="text-[10px] text-indigo-700 font-bold">Musrenbang & Usulan Sarpras</p>
                      <p className="text-xs font-black text-indigo-900 mt-0.5">Monitoring Status Progres Fisik</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-indigo-700 group-hover:text-indigo-600">
                    <span>Kelola Pembangunan Fisik →</span>
                  </div>
                </div>

                <div 
                  onClick={() => onNavigate('kunjungan')}
                  className="bg-white border border-slate-200 hover:border-emerald-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9px] uppercase font-black tracking-widest text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">
                        🤝 Kesejahteraan Sosial
                      </span>
                      {unreadCounts?.['kunjungan'] && unreadCounts['kunjungan'] > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs animate-pulse ring-1 ring-white/50">
                          {unreadCounts['kunjungan']} Baru
                        </span>
                      ) : null}
                    </div>
                    <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                      Kunjungan Warga Rentan
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium leading-relaxed mt-1">
                      Log interaksi door-to-door sambang warga rentan, lansia, disabilitas, dan penerima bansos PKH/BPNT.
                    </p>
                    <div className="bg-emerald-50/60 p-2.5 rounded-xl border border-emerald-100 mt-2">
                      <p className="text-[10px] text-emerald-700 font-bold">Verifikasi Door-to-Door</p>
                      <p className="text-xs font-black text-emerald-900 mt-0.5">Desil 1–5 Terpantau</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-emerald-700 group-hover:text-emerald-600">
                    <span>Lihat Kunjungan Warga →</span>
                  </div>
                </div>
              </>
            )}

            {/* 3. SEKSI TRANTIBUM & LINMAS BENTO ROW */}
            {activeAccount.role === 'kasi_trantibum' && (
              <>
                <div 
                  onClick={() => onNavigate('dashboard_kasi')}
                  className="bg-slate-900 border border-slate-800 hover:border-amber-500/80 p-5 rounded-2xl text-white shadow-md transition-all cursor-pointer group relative overflow-hidden flex flex-col justify-between min-h-[220px]"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl -mr-8 -mt-8" />
                  <div className="space-y-1.5 z-10">
                    <span className="text-[9px] uppercase font-black tracking-widest text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      🛡️ Trantibum & Linmas
                    </span>
                    <h3 className="text-lg font-black tracking-tight mt-2 flex items-center gap-1.5 text-slate-100">
                      <span>Dashboard 7 Bidang Trantibum</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
                      Monitoring Pos Ronda, Fasum, Mediasi Sengketa Warga, Posko Trantib, Sampah Liar & Faktor 74.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-4 z-10">
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Poskamling</p>
                      <p className="text-xs sm:text-sm font-black text-amber-400 mt-1">24 Lingkungan</p>
                    </div>
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Situasi Kamtibmas</p>
                      <p className="text-xs sm:text-sm font-black text-emerald-400 mt-1">Kondusif</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-800/80 mt-4 flex items-center justify-between text-xs font-black text-amber-400 group-hover:text-amber-300">
                    <span>Buka Dashboard Trantibum →</span>
                  </div>
                </div>

                <div 
                  onClick={() => onNavigate('jadwal_posko')}
                  className="bg-white border border-slate-200 hover:border-amber-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] uppercase font-black tracking-widest text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-200">
                        🛡️ Jadwal Posko Malam
                      </span>
                      <span className="text-[10px] text-slate-400 font-bold">Trantibum</span>
                    </div>
                    <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                      Jadwal Posko &amp; Piket Kepling
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium leading-relaxed mt-1">
                      Kelola Posko Trantibum (Kantor Lurah), Siaga Banjir (Taman Segitiga Lk. 9), &amp; Bersih Sampah Malam (Jl. Jamin Ginting).
                    </p>
                    <div className="bg-amber-50/60 p-2.5 rounded-xl border border-amber-100 mt-2">
                      <p className="text-[10px] text-amber-800 font-bold">Penugasan &amp; PDF Daftar Hadir</p>
                      <p className="text-xs font-black text-amber-950 mt-0.5">Pukul 20.00 / 21.00 WIB s/d Selesai</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-amber-700 group-hover:text-amber-600">
                    <span>Kelola Jadwal Posko →</span>
                  </div>
                </div>

                <div 
                  onClick={() => onNavigate('riwayat')}
                  className="bg-white border border-slate-200 hover:border-emerald-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                >
                  <div className="space-y-1.5">
                    <span className="text-[9px] uppercase font-black tracking-widest text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">
                      📜 Arsip Laporan
                    </span>
                    <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                      Laporan Giat Ketertiban & Mediasi
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium leading-relaxed mt-1">
                      Pusat arsip laporan ronda malam, penertiban sampah liar, mediasi perselisihan, dan tanggap darurat bencana.
                    </p>
                    <div className="bg-emerald-50/60 p-2.5 rounded-xl border border-emerald-100 mt-2">
                      <p className="text-[10px] text-emerald-700 font-bold">Laporan Disaring Khusus</p>
                      <p className="text-xs font-black text-emerald-900 mt-0.5">Bidang Trantibum & Linmas</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-emerald-700 group-hover:text-emerald-600">
                    <span>Lihat Riwayat Trantibum →</span>
                  </div>
                </div>
              </>
            )}

            {/* 4. PETUGAS BAPENDA BENTO CARD */}
            {activeAccount.role === 'petugas_bapenda' && (
              <div
                onClick={() => onNavigate('rekap_pbb')}
                className="md:col-span-3 bg-white border border-emerald-200 hover:border-emerald-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[180px]"
              >
                <div className="space-y-1.5">
                  <span className="text-[9px] uppercase font-black tracking-widest text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">
                    📊 Petugas Bapenda · Read-Only
                  </span>
                  <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                    Rekapitulasi Realisasi PBB-P2 {pbbYear} (24 Lingkungan)
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Pantau target nominal, status lunas Wajib Pajak, dan realisasi penerimaan PBB-P2 Kelurahan Mangga secara real-time.
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-emerald-700">
                  <span>Buka Rekapitulasi PBB {pbbYear} →</span>
                </div>
              </div>
            )}

            {/* 5. SUPER ADMIN, SEKRETARIS & KEPLING BENTO ROW (DEFAULT) */}
            {activeAccount.role !== 'kasi_pemerintahan' &&
             activeAccount.role !== 'kasi_pembangunan' &&
             activeAccount.role !== 'kasi_trantibum' &&
             activeAccount.role !== 'petugas_bapenda' && (
              <>
                {/* Bento Card 1: Buku Kunjungan Warga Door-to-Door (Kiri / Utama) */}
                <div 
                  onClick={() => onNavigate('kunjungan')}
                  className="md:col-span-1 bg-slate-900 border border-slate-800 hover:border-emerald-500/80 p-5 rounded-2xl text-white shadow-md transition-all cursor-pointer group relative overflow-hidden flex flex-col justify-between min-h-[220px]"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-2xl -mr-8 -mt-8" />
                  
                  <div className="space-y-1.5 z-10">
                    <span className="text-[9px] uppercase font-black tracking-widest text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      👥 Kunjungan Door-to-Door
                    </span>
                    <h3 className="text-lg font-black tracking-tight mt-2 flex items-center gap-1.5 text-slate-100">
                      <span>{isKepling ? `Buku Sambang ${activeAccount.lingkungan || 'Lingkungan Saya'}` : 'Buku Sambang 24 Lingkungan'}</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
                      Pencatatan langsung sambang warga per rumah, verifikasi status Perlinsos, aktivasi IKD, dan cek SPPT PBB.
                    </p>
                  </div>

                  {/* Interactive preview indicators */}
                  <div className="grid grid-cols-2 gap-2 mt-4 z-10">
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Format Berbagi</p>
                      <p className="text-xs sm:text-sm font-black text-emerald-400 mt-1">Salin WA Instan</p>
                    </div>
                    <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                      <p className="text-[10px] text-slate-500 font-bold uppercase leading-none">Ekspor Berkas</p>
                      <p className="text-xs sm:text-sm font-black text-emerald-400 mt-1 flex items-center gap-1">
                        <span>Excel &amp; ZIP Foto</span>
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-800/80 mt-4 flex items-center justify-between text-xs font-black text-emerald-400 group-hover:text-emerald-300">
                    <span>Buka Buku Kunjungan →</span>
                  </div>
                </div>

                {/* Bento Card 2: Capaian & Target Realisasi PBB (Kanan Bawah-style) */}
                {isPbbAllowed && (
                  <div 
                    onClick={() => onNavigate('rekap_pbb')}
                    className="bg-white border border-slate-200 hover:border-emerald-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9px] uppercase font-black tracking-widest text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                          📊 Realisasi PBB-P2 {isKepling && activeAccount.nomorLingkungan ? `(Lingk. ${activeAccount.nomorLingkungan})` : `(${pbbYear})`}
                        </span>
                        {(unreadCounts?.['rekap_pbb'] || 0) > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs animate-pulse">
                            {unreadCounts!['rekap_pbb']} Pindah NOP
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-bold">
                            {pbbSummary.totalCount > 0 ? 'Live Database' : 'Siap Input'}
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                        Capaian Penerimaan PBB
                      </h3>
                      
                      {/* Custom bar chart representation */}
                      <div className="pt-2 space-y-2">
                        <div className="flex items-end justify-between text-xs font-black">
                          <span className="text-slate-500">Kolektivitas PBB</span>
                          <span className="text-indigo-600 text-sm">{pbbSummary.percent.toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                          <div 
                            className="h-full bg-indigo-600 rounded-full transition-all duration-1000 group-hover:bg-indigo-500"
                            style={{ width: `${Math.min(100, pbbSummary.percent)}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-600 font-bold pt-1 leading-none">
                          <span className="text-emerald-700">Lunas: {pbbSummary.lunasCount.toLocaleString('id-ID')} WP</span>
                          <span className="text-slate-500">Target: {pbbSummary.totalCount.toLocaleString('id-ID')} WP</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-indigo-600 group-hover:text-indigo-500">
                      <span>Kelola SPPT PBB-P2 →</span>
                    </div>
                  </div>
                )}

                {/* Bento Card 3: Radar Kepatuhan Harian & Presensi (Kanan Atas-style) */}
                <div 
                  onClick={() => onNavigate(isAdmin ? 'monitoring' : 'riwayat')}
                  className="bg-white border border-slate-200 hover:border-emerald-500 p-5 rounded-2xl shadow-sm transition-all cursor-pointer group flex flex-col justify-between min-h-[220px]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9px] uppercase font-black tracking-widest text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200">
                        👤 Keaktifan &amp; Agenda
                      </span>
                      {isAdmin ? (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            todayReportsCountWib > 0
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {todayReportsCountWib} Laporan Hari Ini
                        </span>
                      ) : unreadCounts?.['riwayat'] && unreadCounts['riwayat'] > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shadow-xs animate-pulse ring-1 ring-white/50">
                          {unreadCounts['riwayat']} Laporan Baru
                        </span>
                      ) : null}
                    </div>
                    <h3 className="text-lg font-black tracking-tight mt-2 text-slate-900">
                      {isAdmin ? 'Radar Tugas & Kehadiran' : 'Riwayat Laporan Saya'}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium leading-relaxed mt-1">
                      {isAdmin 
                        ? 'Pantau kepatuhan pengiriman laporan harian dan kehadiran apel pagi 24 Kepala Lingkungan secara langsung.'
                        : 'Lihat status pengiriman laporan kinerja harian dan verifikasi dokumentasi kegiatan.'}
                    </p>

                    <div className="flex items-center gap-3 mt-3">
                      <div className="flex -space-x-2">
                        <span className="w-7 h-7 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center text-[10px] font-black text-white shadow-2xs">✓</span>
                        <span className="w-7 h-7 rounded-full bg-emerald-400 border-2 border-white flex items-center justify-center text-[10px] font-black text-white shadow-2xs">✓</span>
                        <span className="w-7 h-7 rounded-full bg-emerald-300 border-2 border-white flex items-center justify-center text-[10px] font-black text-white shadow-2xs">✓</span>
                      </div>
                      <div>
                        <p className="text-xs font-black text-slate-800">
                          {isKepling
                            ? (hasSubmittedReportToday ? 'Sudah Lapor Hari Ini' : 'Belum Lapor Hari Ini')
                            : `${todayApelCount} Kepling Hadir Apel`}
                        </p>
                        <p className="text-[10px] text-slate-400 font-semibold">
                          {isKepling ? (activeAccount.lingkungan || 'Lingkungan Anda') : 'Tersinkronisasi Real-Time'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs font-black text-emerald-700 group-hover:text-emerald-600">
                    <span>{isAdmin ? 'Monitoring Kepling →' : 'Buka Riwayat Laporan →'}</span>
                  </div>
                </div>
              </>
            )}

          </div>

          {/* Quick Checklist For Active Kepling in Bento mode */}
          {isKepling && (
            <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/60 flex-wrap">
                <h4 className="font-black text-slate-800 text-xs sm:text-sm uppercase tracking-wide">Radar Kepatuhan Lingkungan {activeAccount.nomorLingkungan}</h4>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded-full">
                  {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' })}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                  hasSubmittedReportToday ? 'bg-emerald-50/50 border-emerald-200' : 'bg-rose-50/50 border-rose-200'
                }`}>
                  <div>
                    <p className="text-[11px] font-black text-slate-700 leading-none">Laporan Kegiatan Harian</p>
                    <p className="text-[10px] text-slate-500 mt-1">{hasSubmittedReportToday ? '✅ Laporan hari ini sudah terkirim' : '⚠️ Wajib kirim laporan harian'}</p>
                  </div>
                  <button 
                    onClick={() => onNavigate('form')}
                    className={`px-3 py-1 text-[10px] font-black rounded-lg ${
                      hasSubmittedReportToday ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-600 text-white hover:bg-rose-500'
                    }`}
                  >
                    {hasSubmittedReportToday ? 'Kirim Lagi' : 'Isi Laporan'}
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      ) : (
        /* RENDER MODE B: ORIGINAL CLASSIC VIEW */
        <div className="space-y-6">
          
          {/* COMPLIANCE CHECKLIST FOR KEPLING */}
          {isKepling && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-800 shrink-0">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 text-sm sm:text-base">Radar Tugas &amp; Kepatuhan Harian</h3>
                    <p className="text-[11px] text-slate-500 font-medium">Pantau 2 agenda wajib sebelum batas waktu berakhir hari ini.</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                  <span>Hari Ini:</span>
                  <span className="text-emerald-800 font-black">
                    {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' })}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {/* Kartu 1: Absen Apel Pagi */}
                <div
                  className={`p-3.5 sm:p-4 rounded-xl border flex flex-col justify-between gap-3 transition-all ${
                    myTodayApelEntry?.status === 'Hadir'
                      ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 shadow-xs'
                      : myTodayApelEntry?.status === 'Terlambat'
                      ? 'bg-amber-50/90 border-amber-300 text-amber-950 shadow-xs'
                      : myTodayApelEntry?.status === 'Alpa'
                      ? 'bg-rose-50/80 border-rose-300 text-rose-950 shadow-xs'
                      : 'bg-amber-50/80 border-amber-300 text-amber-950 shadow-xs ring-1 ring-amber-400/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black uppercase tracking-wider">1. Absen Apel Pagi</span>
                        {!myTodayApelEntry && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-400 text-slate-950">
                            07.30-08.00 WIB
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-semibold mt-1 opacity-90">
                        {myTodayApelEntry
                          ? myTodayApelEntry.status === 'Hadir'
                            ? `✅ Hadir Apel Pagi (${myTodayApelEntry.jamHadir || 'Tepat Waktu'})`
                            : myTodayApelEntry.status === 'Terlambat'
                            ? `⚠️ Hadir Terlambat (${myTodayApelEntry.jamHadir || '-'})`
                            : `📌 Status Apel: ${myTodayApelEntry.status}`
                          : todayApelRecord
                          ? 'Belum tercatat hadir pada apel hari ini'
                          : 'Diabsen Admin (Lurah / Seklur / Kasi Pem.)'}
                      </p>
                    </div>
                    {hasAbsenApelToday ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                    ) : (
                      <Clock className="w-5 h-5 text-amber-600 shrink-0" />
                    )}
                  </div>

                  {myTodayApelEntry ? (
                    <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between text-[11px] text-emerald-900 font-bold">
                      <span>Dicatat oleh Admin</span>
                      <button
                        onClick={onOpenAbsenApel}
                        className="underline hover:text-emerald-950 cursor-pointer"
                      >
                        Lihat Capaian Apel
                      </button>
                    </div>
                  ) : (
                    <button
                      id="btn-radar-absen-sekarang"
                      onClick={onOpenAbsenApel}
                      className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 active:scale-98 text-slate-950 text-xs font-black rounded-lg shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-transform"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>
                        {isAdmin || activeAccount.role === 'sekretaris' || activeAccount.role === 'kasi_pemerintahan'
                          ? 'Input Absensi Apel Pagi'
                          : 'Lihat Rekap Apel Pagi'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Kartu 2: Formulir Laporan Harian */}
                <div
                  className={`p-3.5 sm:p-4 rounded-xl border flex flex-col justify-between gap-3 transition-all ${
                    hasSubmittedReportToday
                      ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 shadow-xs'
                      : 'bg-rose-50/80 border-rose-300 text-rose-950 shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black uppercase tracking-wider">2. Laporan Harian</span>
                        {!hasSubmittedReportToday && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-500 text-white">
                            BELUM KIRIM
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-semibold mt-1 opacity-90">
                        {hasSubmittedReportToday
                          ? '✅ 1 Laporan Harian Lengkap Terkirim'
                          : '📝 Wajib 6 Foto Kegiatan Lapangan'}
                      </p>
                    </div>
                    {hasSubmittedReportToday ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                    ) : (
                      <FileText className="w-5 h-5 text-rose-600 shrink-0" />
                    )}
                  </div>

                  {hasSubmittedReportToday ? (
                    <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between text-[11px] text-emerald-800 font-bold">
                      <span>Tersimpan di Cloud</span>
                      <button
                        onClick={() => onNavigate('form')}
                        className="underline hover:text-emerald-950 cursor-pointer"
                      >
                        + Lapor Lagi
                      </button>
                    </div>
                  ) : (
                    <button
                      id="btn-radar-lapor-sekarang"
                      onClick={() => onNavigate('form')}
                      className="w-full py-2 px-3 bg-rose-600 hover:bg-rose-505 active:scale-98 text-white text-xs font-black rounded-lg shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-transform"
                    >
                      <Plus className="w-4 h-4 stroke-[3]" />
                      <span>Isi &amp; Kirim Laporan</span>
                    </button>
                  )}
                </div>

                {/* Kartu 3: Sambang Warga Lapangan */}
                <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/90 text-slate-800 flex flex-col justify-between gap-3 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-black uppercase tracking-wider text-slate-700">3. Sambang Warga Lapangan</span>
                      <p className="text-[11px] text-slate-500 mt-1 font-medium">Pencatatan door-to-door, Perlinsos, IKD, &amp; PBB.</p>
                    </div>
                    <Users className="w-5 h-5 text-emerald-700 shrink-0" />
                  </div>

                  <div className="pt-1">
                    <button
                      onClick={() => onNavigate('kunjungan')}
                      className="w-full py-2 px-3 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold rounded-xl shadow-2xs text-center cursor-pointer active:scale-98 flex items-center justify-center gap-1.5"
                    >
                      <span>👥 Buka Buku Kunjungan Warga</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* QUICK STATS FOR ADMIN */}
          {isAdmin && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Laporan Hari Ini</p>
                <p className="text-xl font-black text-emerald-800 mt-1">{todayReportsCount} Laporan</p>
                <p className="text-[9px] text-slate-500 mt-0.5">Dari {uniqueKeplingsWithReportsToday}/24 Kepling</p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Kehadiran Apel Hari Ini</p>
                <p className="text-xl font-black text-amber-700 mt-1">{todayApelCount}/24 Hadir</p>
                <p className="text-[9px] text-slate-500 mt-0.5">Sesi Apel Pagi Kelurahan</p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Total Database Laporan</p>
                <p className="text-xl font-black text-slate-900 mt-1">{reports.length} Data</p>
                <p className="text-[9px] text-slate-500 mt-0.5">Tersimpan di Cloud Firestore</p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Peta Pelayanan</p>
                <p className="text-xl font-black text-blue-700 mt-1">24 Lingkungan</p>
                <p className="text-[9px] text-slate-500 mt-0.5">Kelurahan Mangga Prima</p>
              </div>
            </div>
          )}

        </div>
      )}

      {/* COMPACT CLASSIFIED NAVIGATION MENU HUB */}
      <div id="hub-submenu-section" className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 scroll-mt-24">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-slate-100 text-slate-700 rounded-xl flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Daftar Sub-Menu &amp; Modul Layanan</h3>
              <p className="text-xs text-slate-500">
                {isAdmin
                  ? adminMainMenu === 'kepala_lingkungan'
                    ? 'Menampilkan 13 sub-menu Kepala Lingkungan (termasuk Musrenbang 2027).'
                    : adminMainMenu === 'pkk_kelurahan'
                    ? 'Menampilkan 5 sub-menu PKK Kelurahan (termasuk Posyandu Permendagri 13/2024).'
                    : adminMainMenu === 'layanan_warga'
                    ? 'Menampilkan sub-menu Layanan Warga.'
                    : adminMainMenu === 'umkm_galeri'
                    ? 'Menampilkan modul Portal UMKM & Galeri Kegiatan Kelurahan.'
                    : 'Menampilkan seluruh modul dari 4 menu utama Super Admin.'
                  : 'Temukan seluruh modul dengan cepat melalui pencarian atau filter kategori.'}
              </p>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama menu atau deskripsi..."
              className="w-full pl-9.5 pr-4 py-2 min-h-[40px] bg-slate-50 focus:bg-white border border-slate-200 focus:border-teal-600 rounded-xl text-xs font-medium text-slate-800 focus:outline-none transition-colors"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        {isAdmin ? (
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            {[
              { id: 'all', label: 'Semua Menu', shortLabel: 'Semua' },
              { id: 'kepala_lingkungan', label: 'Kepala Lingkungan', shortLabel: 'Kepling' },
              { id: 'pkk_kelurahan', label: 'PKK Kelurahan', shortLabel: 'PKK' },
              { id: 'layanan_warga', label: 'Layanan Warga', shortLabel: 'Warga' },
              { id: 'umkm_galeri', label: 'UMKM & Galeri', shortLabel: 'UMKM' },
            ].map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() =>
                  setAdminMainMenu(
                    grp.id as 'all' | 'kepala_lingkungan' | 'pkk_kelurahan' | 'layanan_warga' | 'umkm_galeri'
                  )
                }
                className={`px-3 sm:px-4 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer text-center whitespace-nowrap ${
                  adminMainMenu === grp.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="sm:hidden">{grp.shortLabel}</span>
                <span className="hidden sm:inline">{grp.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            {[
              { id: 'all', label: 'Semua Menu', shortLabel: 'Semua' },
              { id: 'laporan', label: 'Pelaporan Harian', shortLabel: 'Pelaporan' },
              { id: 'capaian', label: 'Target & Kinerja', shortLabel: 'Target' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id as 'all' | 'laporan' | 'capaian' | 'absen')}
                className={`px-2 sm:px-4 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer text-center whitespace-nowrap ${
                  selectedCategory === cat.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="sm:hidden">{cat.shortLabel}</span>
                <span className="hidden sm:inline">{cat.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Menu Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredMenus.map((menu) => {
            const unreadCount =
              menu.id === 'pbb_lingkungan' || menu.id === 'rekap_pbb'
                ? (unreadCounts?.['rekap_pbb'] ?? 0)
                : (unreadCounts?.[menu.id] ?? 0);
            const totalCountInfo = getMenuCountBadge(menu.id);

            return (
              <div
                key={menu.id}
                onClick={menu.action}
                className="group p-4 rounded-xl border border-slate-200 bg-white hover:border-emerald-600 transition-colors cursor-pointer flex items-start gap-3.5"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${menu.iconBg || 'bg-emerald-50 text-emerald-700'}`}>
                  {typeof menu.icon === 'string' ? menu.icon : React.createElement(menu.icon, { className: 'w-5 h-5' })}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-semibold text-sm text-slate-900 group-hover:text-emerald-800 transition-colors leading-snug">
                      {menu.title}
                    </h4>
                    <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-700 shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                    {menu.desc}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-[11px] text-slate-500 font-medium tabular-nums">
                    <span>{menu.badge}</span>
                    <span aria-hidden="true">·</span>
                    <span>{totalCountInfo.label}</span>
                    {unreadCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-rose-700">{unreadCount} baru</span>
                      </>
                    )}
                  </div>
                  {menu.id === 'musrenbang_2027' && (
                    <div className="pt-2 flex flex-wrap items-center gap-3 text-xs border-t border-slate-100 mt-2">
                      <button
                        type="button"
                        onClick={handleCopyMusrenbangLink}
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                      >
                        {copiedMusrenbangLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                        <span>{copiedMusrenbangLink ? 'Link Tersalin' : 'Salin Link Masyarakat'}</span>
                      </button>
                      <a
                        href={publicMusrenbangWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Bagikan WA</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {filteredMenus.length === 0 && (
            <div className="col-span-full py-12 text-center bg-slate-50 rounded-xl border border-slate-200">
              <p className="text-xs text-slate-500 font-medium">Tidak ada menu yang cocok dengan kata kunci "{searchQuery}".</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

