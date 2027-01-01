import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { UserAccount, LaporanHarianItem, isPkkRole } from '../types';
import { canAccountAccessTab, getAccessDeniedMessage } from '../lib/rolePermissions';
import {
  SUPER_ADMIN_ACCOUNT,
  ALL_ACCOUNTS,
  getEffectiveProfile,
  syncProfilesWithServer,
} from '../data/keplingList';
import { MobileBottomNav, AppTabType } from './MobileBottomNav';
import { KeplingAlertBanner } from './KeplingAlertBanner';
import { AppUpdateToastBanner } from './AppUpdateToastBanner';
import { StaffSidebar } from './StaffSidebar';
import { StaffTopHeader } from './StaffTopHeader';
import { ComponentLoader } from './ComponentLoader';
import { lazyWithRetry } from '../lib/lazyWithRetry';

// Dashboard Hub & Staff Modals - Lazy loaded
const SmartHubDashboard = lazyWithRetry(() =>
  import('./SmartHubDashboard').then((m) => ({ default: m.SmartHubDashboard }))
);
const AccountSelectorModal = lazyWithRetry(() =>
  import('./AccountSelectorModal').then((m) => ({ default: m.AccountSelectorModal }))
);
const UbahPasswordModal = lazyWithRetry(() =>
  import('./UbahPasswordModal').then((m) => ({ default: m.UbahPasswordModal }))
);
const EditProfileModal = lazyWithRetry(() =>
  import('./EditProfileModal').then((m) => ({ default: m.EditProfileModal }))
);
const AppUpdateModal = lazyWithRetry(() =>
  import('./AppUpdateModal').then((m) => ({ default: m.AppUpdateModal }))
);
const PWAInstallModal = lazyWithRetry(() =>
  import('./PWAInstallModal').then((m) => ({ default: m.PWAInstallModal }))
);
const NotifikasiSoundSettingsModal = lazyWithRetry(() =>
  import('./NotifikasiSoundSettingsModal').then((m) => ({ default: m.NotifikasiSoundSettingsModal }))
);

// Heavy Modals - Lazy loaded
const PanduanPPTModal = lazyWithRetry(() =>
  import('./PanduanPPTModal').then((m) => ({ default: m.PanduanPPTModal }))
);
const SyncVerificationModal = lazyWithRetry(() =>
  import('./SyncVerificationModal').then((m) => ({ default: m.SyncVerificationModal }))
);
const DetailLaporanModal = lazyWithRetry(() =>
  import('./DetailLaporanModal').then((m) => ({ default: m.DetailLaporanModal }))
);

// Heavy Views & Modules - Lazy loaded
const FormLaporan = lazyWithRetry(() =>
  import('./FormLaporan').then((m) => ({ default: m.FormLaporan }))
);
const MonitoringSuperAdmin = lazyWithRetry(() =>
  import('./MonitoringSuperAdmin').then((m) => ({ default: m.MonitoringSuperAdmin }))
);
const RiwayatLaporan = lazyWithRetry(() =>
  import('./RiwayatLaporan').then((m) => ({ default: m.RiwayatLaporan }))
);
const RekapPbbView = lazyWithRetry(() =>
  import('./RekapPbbView').then((m) => ({ default: m.RekapPbbView }))
);
const DashboardCapaianKepling = lazyWithRetry(() =>
  import('./DashboardCapaianKepling').then((m) => ({ default: m.DashboardCapaianKepling }))
);
const SuratKedinasanView = lazyWithRetry(() =>
  import('./SuratKedinasanView').then((m) => ({ default: m.SuratKedinasanView }))
);
const RealisasiPembangunanView = lazyWithRetry(() =>
  import('./RealisasiPembangunanView').then((m) => ({ default: m.RealisasiPembangunanView }))
);
const AgendaKelurahanView = lazyWithRetry(() =>
  import('./AgendaKelurahanView').then((m) => ({ default: m.AgendaKelurahanView }))
);
const JadwalPoskoView = lazyWithRetry(() =>
  import('./JadwalPoskoView').then((m) => ({ default: m.JadwalPoskoView }))
);
const KegiatanLurahView = lazyWithRetry(() =>
  import('./KegiatanLurahView').then((m) => ({ default: m.KegiatanLurahView }))
);
const AbsensiAgendaKeplingView = lazyWithRetry(() =>
  import('./AbsensiAgendaKeplingView').then((m) => ({ default: m.AbsensiAgendaKeplingView }))
);
const KunjunganHarianView = lazyWithRetry(() =>
  import('./KunjunganHarianView').then((m) => ({ default: m.KunjunganHarianView }))
);
const DashboardPbbKasi = lazyWithRetry(() =>
  import('./DashboardPbbKasi').then((m) => ({ default: m.DashboardPbbKasi }))
);
const DashboardPerlinsosKasi = lazyWithRetry(() =>
  import('./DashboardPerlinsosKasi').then((m) => ({ default: m.DashboardPerlinsosKasi }))
);
const DashboardTrantibumKasi = lazyWithRetry(() =>
  import('./DashboardTrantibumKasi').then((m) => ({ default: m.DashboardTrantibumKasi }))
);
const PkkHubDashboard = lazyWithRetry(() =>
  import('./PkkHubDashboard').then((m) => ({ default: m.PkkHubDashboard }))
);
const PkkBukuAdministrasiView = lazyWithRetry(() =>
  import('./PkkBukuAdministrasiView').then((m) => ({ default: m.PkkBukuAdministrasiView }))
);
const PkkKegiatanView = lazyWithRetry(() =>
  import('./PkkKegiatanView').then((m) => ({ default: m.PkkKegiatanView }))
);
const PkkPosyanduView = lazyWithRetry(() =>
  import('./PkkPosyanduView').then((m) => ({ default: m.PkkPosyanduView }))
);
const PkkDasaWismaView = lazyWithRetry(() =>
  import('./PkkDasaWismaView').then((m) => ({ default: m.PkkDasaWismaView }))
);
const LaporanKeuanganPkkView = lazyWithRetry(() =>
  import('./LaporanKeuanganPkkView').then((m) => ({ default: m.LaporanKeuanganPkkView }))
);
const DashboardLayananInternal = lazyWithRetry(() =>
  import('./DashboardLayananInternal').then((m) => ({ default: m.DashboardLayananInternal }))
);
const MusrenbangInternalPanel = lazyWithRetry(() =>
  import('./MusrenbangInternalPanel').then((m) => ({ default: m.MusrenbangInternalPanel }))
);
const UmkmInternalPanel = lazyWithRetry(() =>
  import('./UmkmInternalPanel').then((m) => ({ default: m.UmkmInternalPanel }))
);
const GaleriKegiatanPanel = lazyWithRetry(() =>
  import('./GaleriKegiatanPanel').then((m) => ({ default: m.GaleriKegiatanPanel }))
);
const FormPoskamlingKepling = lazyWithRetry(() =>
  import('./FormPoskamlingKepling').then((m) => ({ default: m.FormPoskamlingKepling }))
);
const RekapPoskamlingView = lazyWithRetry(() =>
  import('./RekapPoskamlingView').then((m) => ({ default: m.RekapPoskamlingView }))
);
const FormIzinKepling = lazyWithRetry(() =>
  import('./FormIzinKepling').then((m) => ({ default: m.FormIzinKepling }))
);
const KelolaIzinKeplingView = lazyWithRetry(() =>
  import('./KelolaIzinKeplingView').then((m) => ({ default: m.KelolaIzinKeplingView }))
);

import { useFeatureNotifications } from '../hooks/useFeatureNotifications';
import { useAgendaTugasRealtimeAlert } from '../hooks/useAgendaTugasRealtimeAlert';
import { getDefaultTargetsCapaianMap } from '../data/targetsData';
import {
  fetchAllRawReports,
  saveReportToServer,
  subscribeReportsFromFirestore,
  deleteReportFromServer,
  hydrateMissingReportPhotos,
} from '../lib/reportsApi';
import {
  subscribeKunjungan,
  getLocalKunjunganList,
  KunjunganWargaData,
  syncAllKunjunganToLaporanHarian,
  getExpectedKunjunganReportIds,
  mergeVisitListPreservingPhotos,
  mergeVisitWithPreservedPhoto,
  getVisitPhotoSrc,
} from '../lib/kunjunganService';
import { safeSetLocalStorage } from '../lib/safeStorage';
import {
  getReportsFromIndexedDB,
  getVisitsFromIndexedDB,
  saveReportsToIndexedDB,
  saveVisitsToIndexedDB,
} from '../lib/indexedDbStorage';
import { subscribeTargetsFromFirestore, saveReportToFirestore } from '../lib/firestoreService';
import {
  clearFirestoreQuotaCooldown,
  isFirestoreQuotaCooldownActive,
} from '../lib/firebase';
import {
  consolidateDailyReport,
  consolidateAllReports,
  mergeFotoArraysPreservingUrls,
  isAutoGeneratedReportId,
  isSameKeplingAndDate,
} from '../lib/reportConsolidator';
import { initBackgroundAutoSync } from '../lib/autoSyncService';
import {
  flushFirestoreWriteQueue,
  getPendingSyncCount,
  refreshPendingSyncCount,
  isDocQueuedForWrite,
} from '../lib/firestoreWriteQueue';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'sikepling_active_account_id';
const ACTIVE_TAB_STORAGE_KEY = 'sikepling_active_tab_v2';

export interface StaffAppShellProps {
  initialAccount?: UserAccount | null;
  onLogout: () => void;
  onViewPortal: () => void;
  onOpenPublicUmkm?: () => void;
  initialToast?: { msg: string; type?: 'success' | 'error' | 'info' } | null;
}

export const StaffAppShell: React.FC<StaffAppShellProps> = ({
  initialAccount,
  onLogout,
  onViewPortal,
  onOpenPublicUmkm,
  initialToast,
}) => {
  const [activeAccount, setActiveAccount] = useState<UserAccount>(() => {
    if (initialAccount) return getEffectiveProfile(initialAccount);
    try {
      const savedId = localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY);
      if (savedId) {
        const found = ALL_ACCOUNTS.find(
          (a) => a.id === savedId || (a.aliases && a.aliases.includes(savedId))
        );
        if (found) return getEffectiveProfile(found);
      }
    } catch {}
    return getEffectiveProfile(SUPER_ADMIN_ACCOUNT);
  });

  useEffect(() => {
    if (initialAccount) {
      setActiveAccount(getEffectiveProfile(initialAccount));
    }
  }, [initialAccount]);

  const [activeTab, setActiveTab] = useState<AppTabType>(() => {
    const defaultTab: AppTabType =
      activeAccount?.role === 'posyandu_ilp' ? 'posyandu_pkk' : 'hub';
    try {
      const savedTab = localStorage.getItem(ACTIVE_TAB_STORAGE_KEY) as AppTabType;
      if (savedTab && canAccountAccessTab(activeAccount?.role, savedTab)) {
        return savedTab;
      }
    } catch {}
    return defaultTab;
  });

  // Data States (hanya berjalan setelah petugas login karena komponen ini lazy-loaded & mounted hanya saat isLoggedIn)
  const rawReportsMapRef = useRef<Map<string, LaporanHarianItem>>(new Map());
  const deletedReportIdsRef = useRef<Set<string>>(new Set());

  const [reports, setReports] = useState<LaporanHarianItem[]>([]);
  const [kunjunganList, setKunjunganList] = useState<KunjunganWargaData[]>(() =>
    getLocalKunjunganList()
  );
  const kunjunganListRef = useRef<KunjunganWargaData[]>(kunjunganList);
  useEffect(() => {
    kunjunganListRef.current = kunjunganList;
  }, [kunjunganList]);
  const [targetsMap, setTargetsMap] = useState(getDefaultTargetsCapaianMap);
  const [selectedRiwayatKepling, setSelectedRiwayatKepling] = useState<string>('');

  // Modals & Layout
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isUbahPasswordOpen, setIsUbahPasswordOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isPPTModalOpen, setIsPPTModalOpen] = useState(false);
  const [isAppUpdateOpen, setIsAppUpdateOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isSyncVerificationOpen, setIsSyncVerificationOpen] = useState(false);
  const [isNotifSoundModalOpen, setIsNotifSoundModalOpen] = useState(false);
  const [quotaNoticeVisible, setQuotaNoticeVisible] = useState<boolean>(() =>
    isFirestoreQuotaCooldownActive()
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => getPendingSyncCount());
  const [isFlushingSync, setIsFlushingSync] = useState<boolean>(false);
  const [restoredPhotoReportIds, setRestoredPhotoReportIds] = useState<string[]>([]);
  const [isRestoringPhotosToCloud, setIsRestoringPhotosToCloud] = useState<boolean>(false);

  const [toast, setToast] = useState<{ msg: string; type?: 'success' | 'error' | 'info' } | null>(
    initialToast || null
  );

  useEffect(() => {
    if (initialToast) {
      setToast(initialToast);
      const t = setTimeout(() => setToast(null), 3500);
      return () => clearTimeout(t);
    }
  }, [initialToast]);

  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Real-time audio chime & mobile vibration alert
  const { activeAlert, dismissAlert, replayAlertSound } = useAgendaTugasRealtimeAlert(activeAccount);

  // Unread feature notifications engine
  const { unreadCounts, markFeatureAsSeen } = useFeatureNotifications({
    activeAccount,
    activeTab,
    reports,
    kunjunganList,
    enabled: true,
  });

  useEffect(() => {
    const handleOpenFullSelector = () => setIsAccountModalOpen(true);
    const handleOpenNotifSound = () => setIsNotifSoundModalOpen(true);
    const handleProfileUpdate = () => {
      setActiveAccount((prev) => {
        const base = ALL_ACCOUNTS.find((a) => a.id === prev.id) || prev;
        return getEffectiveProfile(base);
      });
    };
    const handleQuotaExceeded = () => setQuotaNoticeVisible(true);
    window.addEventListener('open-account-selector-full', handleOpenFullSelector);
    window.addEventListener('open-notif-sound-modal', handleOpenNotifSound);
    window.addEventListener('sikepling_profile_updated', handleProfileUpdate);
    window.addEventListener('firestore-quota-exceeded', handleQuotaExceeded);

    return () => {
      window.removeEventListener('open-account-selector-full', handleOpenFullSelector);
      window.removeEventListener('open-notif-sound-modal', handleOpenNotifSound);
      window.removeEventListener('sikepling_profile_updated', handleProfileUpdate);
      window.removeEventListener('firestore-quota-exceeded', handleQuotaExceeded);
    };
  }, []);

  // Sync custom profiles & heavy internal Firestore subscriptions (ONLY runs after staff login)
  useEffect(() => {
    let isMounted = true;

    syncProfilesWithServer()
      .then(() => {
        if (isMounted) {
          setActiveAccount((prev) => (prev ? getEffectiveProfile(prev) : prev));
        }
      })
      .catch(() => {});

    if (kunjunganListRef.current.length === 0) {
      const localK = getLocalKunjunganList();
      if (localK.length > 0) {
        kunjunganListRef.current = localK;
        setKunjunganList(localK);
      }
    }

    const commitRawReportsToState = (_persistLocal: boolean = false) => {
      const rawList = Array.from(rawReportsMapRef.current.values());
      const unified = consolidateAllReports(rawList);
      setReports(unified);
      return { rawList, unified };
    };

    const applyReportsAndHydrate = (
      fetchedReports: LaporanHarianItem[],
      isAuthoritativeServer: boolean = false
    ) => {
      const fetchedIds = new Set<string>();
      const nowMs = Date.now();

      fetchedReports.forEach((r) => {
        if (!r || !r.id || deletedReportIdsRef.current.has(r.id)) return;
        fetchedIds.add(r.id);
        const existing = rawReportsMapRef.current.get(r.id);
        if (existing) {
          const mergedFotos = mergeFotoArraysPreservingUrls(existing.dokumentasiFoto, r.dokumentasiFoto);
          rawReportsMapRef.current.set(r.id, {
            ...existing,
            ...r,
            dokumentasiFoto: mergedFotos,
            jumlahDokumentasi: Math.max(
              mergedFotos.length,
              Number(r.jumlahDokumentasi || 0),
              Number(existing.jumlahDokumentasi || 0)
            ),
          });
        } else {
          rawReportsMapRef.current.set(r.id, r);
        }
      });

      if (isAuthoritativeServer && fetchedIds.size > 0) {
        const activeKunjunganReportIds = getExpectedKunjunganReportIds(kunjunganListRef.current);
        for (const [id, item] of rawReportsMapRef.current.entries()) {
          if (isAutoGeneratedReportId(id) && !fetchedIds.has(id)) {
            if (isDocQueuedForWrite('reports', id)) continue;
            if (id.startsWith('lap_kj_') && activeKunjunganReportIds.has(id)) continue;
            const updatedAtMs = item.updatedAt ? new Date(item.updatedAt).getTime() : 0;
            if (!updatedAtMs || nowMs - updatedAtMs > 15_000) {
              rawReportsMapRef.current.delete(id);
            }
          }
        }
      }

      const { rawList } = commitRawReportsToState(true);
      saveReportsToIndexedDB(rawList).catch(() => {});

      hydrateMissingReportPhotos(rawList)
        .then(({ reports: hydrated, restoredFromServerIds, hydratedFromIdbCount }) => {
          if (!isMounted) return;
          if (restoredFromServerIds.length > 0 || hydratedFromIdbCount > 0) {
            hydrated.forEach((h) => {
              if (!h || !h.id) return;
              const currentRaw = rawReportsMapRef.current.get(h.id);
              if (currentRaw) {
                const mergedFotos = mergeFotoArraysPreservingUrls(
                  currentRaw.dokumentasiFoto,
                  h.dokumentasiFoto
                );
                rawReportsMapRef.current.set(h.id, {
                  ...currentRaw,
                  dokumentasiFoto: mergedFotos,
                  jumlahDokumentasi: Math.max(
                    mergedFotos.length,
                    Number(currentRaw.jumlahDokumentasi || 0)
                  ),
                });
              }
            });
            const { rawList: updatedRaw } = commitRawReportsToState(false);
            saveReportsToIndexedDB(updatedRaw).catch(() => {});
          }
          if (restoredFromServerIds.length > 0) {
            setRestoredPhotoReportIds(restoredFromServerIds);
          }
          if (kunjunganListRef.current.length > 0) {
            const latestRawList = Array.from(rawReportsMapRef.current.values());
            syncAllKunjunganToLaporanHarian(
              kunjunganListRef.current,
              latestRawList,
              deletedReportIdsRef.current
            ).catch(() => {});
          }
        })
        .catch(() => {
          if (!isMounted) return;
          if (kunjunganListRef.current.length > 0) {
            syncAllKunjunganToLaporanHarian(
              kunjunganListRef.current,
              Array.from(rawReportsMapRef.current.values()),
              deletedReportIdsRef.current
            ).catch(() => {});
          }
        });
    };

    getReportsFromIndexedDB()
      .then((idbReports) => {
        if (!isMounted || !idbReports || idbReports.length === 0) return;
        idbReports.forEach((r) => {
          if (r && r.id && !deletedReportIdsRef.current.has(r.id)) {
            const existing = rawReportsMapRef.current.get(r.id);
            if (existing) {
              const mergedFotos = mergeFotoArraysPreservingUrls(existing.dokumentasiFoto, r.dokumentasiFoto);
              const existingTime = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
              const idbTime = r.updatedAt ? new Date(r.updatedAt).getTime() : 0;
              rawReportsMapRef.current.set(r.id, {
                ...(idbTime > existingTime ? { ...existing, ...r } : { ...r, ...existing }),
                dokumentasiFoto: mergedFotos,
                jumlahDokumentasi: Math.max(
                  mergedFotos.length,
                  Number(existing.jumlahDokumentasi || 0),
                  Number(r.jumlahDokumentasi || 0)
                ),
              });
            } else {
              rawReportsMapRef.current.set(r.id, r);
            }
          }
        });
        commitRawReportsToState(false);
      })
      .catch(() => {});

    getVisitsFromIndexedDB()
      .then((idbVisits) => {
        if (!isMounted || !idbVisits || idbVisits.length === 0) return;
        setKunjunganList((prev) => {
          const map = new Map<string, KunjunganWargaData>();
          prev.forEach((v) => {
            if (v && v.id) map.set(v.id, v);
          });
          idbVisits.forEach((v) => {
            if (!v || !v.id) return;
            const existing = map.get(v.id);
            if (!existing) {
              map.set(v.id, v);
            } else if (!getVisitPhotoSrc(existing) && getVisitPhotoSrc(v)) {
              map.set(v.id, mergeVisitWithPreservedPhoto(existing, v));
            }
          });
          const next = Array.from(map.values());
          kunjunganListRef.current = next;
          return next;
        });
      })
      .catch(() => {});

    let gotLiveReports = false;
    const unsub = subscribeReportsFromFirestore((fetched) => {
      if (isMounted && Array.isArray(fetched)) {
        gotLiveReports = true;
        applyReportsAndHydrate(fetched, true);
      }
    });

    const reportsFallbackTimer = setTimeout(() => {
      if (!gotLiveReports && !isFirestoreQuotaCooldownActive()) {
        fetchAllRawReports()
          .then((fetched) => {
            if (isMounted && !gotLiveReports && Array.isArray(fetched) && fetched.length > 0) {
              applyReportsAndHydrate(fetched, false);
            }
          })
          .catch(() => {});
      }
    }, 5000);

    const unsubKunjungan = subscribeKunjungan((fetched) => {
      if (isMounted && Array.isArray(fetched)) {
        const merged = mergeVisitListPreservingPhotos(fetched, kunjunganListRef.current);
        kunjunganListRef.current = merged;
        setKunjunganList(merged);
        saveVisitsToIndexedDB(merged).catch(() => {});
        if (merged.length > 0) {
          syncAllKunjunganToLaporanHarian(
            merged,
            Array.from(rawReportsMapRef.current.values()),
            deletedReportIdsRef.current
          ).catch(() => {});
        }
      }
    });

    const handleKunjunganUpdated = () => {
      if (isMounted) {
        const latest = mergeVisitListPreservingPhotos(
          getLocalKunjunganList(),
          kunjunganListRef.current
        );
        kunjunganListRef.current = latest;
        setKunjunganList(latest);
      }
    };
    window.addEventListener('kunjungan-data-updated', handleKunjunganUpdated);

    const unsubTargets = subscribeTargetsFromFirestore((map) => {
      if (map && Object.keys(map).length > 0) {
        setTargetsMap({ ...getDefaultTargetsCapaianMap(), ...map });
      }
    });

    const cleanupAutoSync = initBackgroundAutoSync();
    refreshPendingSyncCount()
      .then((count) => setPendingSyncCount(count))
      .catch(() => {});

    const handleQueueUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === 'number') {
        setPendingSyncCount(detail.count);
      } else {
        setPendingSyncCount(getPendingSyncCount());
      }
    };
    window.addEventListener('sikepling-sync-queue-updated', handleQueueUpdated);

    const handleReportsUpdated = (ev: Event) => {
      if (!isMounted) return;
      const detail = (
        ev as CustomEvent<{
          upsertedReports?: LaporanHarianItem[];
          deletedIds?: string[];
          deletedKeplingIds?: string[];
          stripDate?: string;
          stripPrefix?: string;
          stripAgendaName?: string;
        }>
      ).detail;
      const upserted = Array.isArray(detail?.upsertedReports) ? detail.upsertedReports : [];
      const deletedSet = new Set(Array.isArray(detail?.deletedIds) ? detail.deletedIds : []);
      const deletedKeplingSet = new Set(
        Array.isArray(detail?.deletedKeplingIds) ? detail.deletedKeplingIds : []
      );
      const stripDate = detail?.stripDate || '';
      const stripPrefix = detail?.stripPrefix || '';
      const stripAgendaName = detail?.stripAgendaName || '';

      deletedSet.forEach((delId) => {
        deletedReportIdsRef.current.add(delId);
        rawReportsMapRef.current.delete(delId);
      });

      if (stripPrefix && deletedKeplingSet.size > 0) {
        const agendaNameMarker = stripAgendaName ? `: ${stripAgendaName}` : '';
        for (const [id, r] of rawReportsMapRef.current.entries()) {
          if (
            deletedKeplingSet.has(r.keplingId || '') &&
            (!stripDate || r.tanggal === stripDate || r.tanggalLaporan === stripDate) &&
            r.kinerja?.kegiatanLainnya?.includes(stripPrefix) &&
            (!agendaNameMarker || r.kinerja.kegiatanLainnya.includes(agendaNameMarker))
          ) {
            const filteredLines = r.kinerja.kegiatanLainnya
              .split('\n')
              .filter(
                (line) =>
                  !(
                    line.includes(stripPrefix) &&
                    (!agendaNameMarker || line.includes(agendaNameMarker))
                  )
              )
              .map((line) => line.replace(/^•\s*/, '').trim())
              .filter(Boolean);
            rawReportsMapRef.current.set(id, {
              ...r,
              kinerja: {
                ...r.kinerja,
                kegiatanLainnya: filteredLines.join('\n• '),
              },
            });
          }
        }
      }

      upserted.forEach((u) => {
        if (u && u.id) {
          deletedReportIdsRef.current.delete(u.id);
          const existing = rawReportsMapRef.current.get(u.id);
          if (existing) {
            const mergedFotos = mergeFotoArraysPreservingUrls(
              existing.dokumentasiFoto,
              u.dokumentasiFoto
            );
            rawReportsMapRef.current.set(u.id, {
              ...existing,
              ...u,
              dokumentasiFoto: mergedFotos,
              jumlahDokumentasi: Math.max(
                mergedFotos.length,
                Number(u.jumlahDokumentasi || 0),
                Number(existing.jumlahDokumentasi || 0)
              ),
            });
          } else {
            rawReportsMapRef.current.set(u.id, u);
          }
        }
      });

      commitRawReportsToState(true);
    };
    window.addEventListener('sikepling-reports-updated', handleReportsUpdated);

    return () => {
      isMounted = false;
      cleanupAutoSync();
      window.removeEventListener('sikepling-sync-queue-updated', handleQueueUpdated);
      window.removeEventListener('sikepling-reports-updated', handleReportsUpdated);
      window.removeEventListener('kunjungan-data-updated', handleKunjunganUpdated);
      clearTimeout(reportsFallbackTimer);
      unsub();
      unsubKunjungan();
      unsubTargets();
    };
  }, []);

  const handleTabChange = useCallback(
    (tab: AppTabType) => {
      if (activeAccount && !canAccountAccessTab(activeAccount.role, tab)) {
        const fallbackTab: AppTabType =
          activeAccount.role === 'posyandu_ilp' ? 'posyandu_pkk' : 'hub';
        showToast(getAccessDeniedMessage(activeAccount.role, tab), 'info');
        setActiveTab(fallbackTab);
        safeSetLocalStorage(ACTIVE_TAB_STORAGE_KEY, fallbackTab);
        return;
      }
      setActiveTab(tab);
      markFeatureAsSeen(tab);
      safeSetLocalStorage(ACTIVE_TAB_STORAGE_KEY, tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeAccount, markFeatureAsSeen, showToast]
  );

  useEffect(() => {
    if (!activeAccount) return;
    if (!canAccountAccessTab(activeAccount.role, activeTab)) {
      const fallbackTab: AppTabType =
        activeAccount.role === 'posyandu_ilp' ? 'posyandu_pkk' : 'hub';
      if (activeAccount.role !== 'posyandu_ilp' || activeTab !== 'hub') {
        showToast(getAccessDeniedMessage(activeAccount.role, activeTab), 'info');
      }
      setActiveTab(fallbackTab);
      safeSetLocalStorage(ACTIVE_TAB_STORAGE_KEY, fallbackTab);
    }
  }, [activeAccount, activeTab, showToast]);

  const handleAccountSelect = useCallback(
    (acc: UserAccount) => {
      const effective = getEffectiveProfile(acc);
      setActiveAccount(effective);
      try {
        localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, acc.id);
      } catch {}
      setIsAccountModalOpen(false);
      handleTabChange(effective.role === 'posyandu_ilp' ? 'posyandu_pkk' : 'hub');
    },
    [handleTabChange]
  );

  const handleInternalLogout = () => {
    rawReportsMapRef.current.clear();
    kunjunganListRef.current = [];
    setReports([]);
    setKunjunganList([]);
    onLogout();
  };

  const [selectedReportForModal, setSelectedReportForModal] = useState<LaporanHarianItem | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);

  const handleSelectReport = async (report: LaporanHarianItem) => {
    setSelectedReportForModal(report);
    setIsDetailModalOpen(true);

    const hasEmptyFoto =
      Array.isArray(report.dokumentasiFoto) &&
      report.dokumentasiFoto.some((f) => !f || typeof f.url !== 'string' || f.url.trim().length <= 20);
    const needsFullFetch =
      (report.jumlahDokumentasi > 0 && (!report.dokumentasiFoto || report.dokumentasiFoto.length === 0)) ||
      hasEmptyFoto;

    if (needsFullFetch && report.id) {
      const { fetchReportById } = await import('../lib/reportsApi');
      const full = await fetchReportById(report.id);
      if (full && full.dokumentasiFoto && full.dokumentasiFoto.length > 0) {
        const mergedFotos = mergeFotoArraysPreservingUrls(report.dokumentasiFoto, full.dokumentasiFoto);
        const enriched: LaporanHarianItem = {
          ...report,
          ...full,
          dokumentasiFoto: mergedFotos,
          jumlahDokumentasi: Math.max(
            mergedFotos.length,
            Number(full.jumlahDokumentasi || 0),
            Number(report.jumlahDokumentasi || 0)
          ),
        };
        setSelectedReportForModal(enriched);
        setReports((prev) => prev.map((r) => (r.id === enriched.id ? enriched : r)));
      }
    }
  };

  const handleRestorePhotosToCloud = async () => {
    if (restoredPhotoReportIds.length === 0 || isRestoringPhotosToCloud) return;
    setIsRestoringPhotosToCloud(true);
    let restoredCount = 0;
    const remainingIds: string[] = [];

    try {
      const reportMap = new Map<string, LaporanHarianItem>();
      reports.forEach((r) => {
        if (r && r.id) reportMap.set(r.id, r);
      });

      for (const repId of restoredPhotoReportIds) {
        const target = reportMap.get(repId);
        if (!target) continue;
        const ok = await saveReportToFirestore(target).catch(() => false);
        if (ok) {
          restoredCount++;
        } else {
          remainingIds.push(repId);
        }
      }

      setRestoredPhotoReportIds(remainingIds);
      if (restoredCount > 0) {
        showToast(`Berhasil memulihkan foto pada ${restoredCount} laporan ke Cloud Firestore!`, 'success');
      } else {
        showToast('Belum berhasil menyinkronkan foto ke Cloud Firestore. Coba lagi saat koneksi stabil.', 'info');
      }
    } finally {
      setIsRestoringPhotosToCloud(false);
    }
  };

  const handleRefreshReports = async () => {
    try {
      const fetched = await fetchAllRawReports();
      if (Array.isArray(fetched) && fetched.length > 0) {
        fetched.forEach((r) => {
          if (r && r.id && !deletedReportIdsRef.current.has(r.id)) {
            const existing = rawReportsMapRef.current.get(r.id);
            if (existing) {
              const mergedFotos = mergeFotoArraysPreservingUrls(existing.dokumentasiFoto, r.dokumentasiFoto);
              rawReportsMapRef.current.set(r.id, {
                ...existing,
                ...r,
                dokumentasiFoto: mergedFotos,
                jumlahDokumentasi: Math.max(
                  mergedFotos.length,
                  Number(r.jumlahDokumentasi || 0),
                  Number(existing.jumlahDokumentasi || 0)
                ),
              });
            } else {
              rawReportsMapRef.current.set(r.id, r);
            }
          }
        });
        const rawList = Array.from(rawReportsMapRef.current.values());
        const { reports: hydrated, restoredFromServerIds } = await hydrateMissingReportPhotos(rawList);
        hydrated.forEach((h) => {
          if (h && h.id) rawReportsMapRef.current.set(h.id, h);
        });
        const nextRaw = Array.from(rawReportsMapRef.current.values());
        setReports(consolidateAllReports(nextRaw));
        saveReportsToIndexedDB(nextRaw).catch(() => {});
        if (kunjunganListRef.current.length > 0) {
          syncAllKunjunganToLaporanHarian(
            kunjunganListRef.current,
            nextRaw,
            deletedReportIdsRef.current
          ).catch(() => {});
        }
        if (restoredFromServerIds.length > 0) {
          setRestoredPhotoReportIds(restoredFromServerIds);
        }
        showToast('Riwayat laporan berhasil disegarkan.', 'success');
      }
    } catch {
      showToast('Gagal menyegarkan data laporan.', 'error');
    }
  };

  const handleUpdateReport = async (updatedItem: LaporanHarianItem) => {
    const existingRaw = rawReportsMapRef.current.get(updatedItem.id);
    const sameDayAutoReports = Array.from(rawReportsMapRef.current.values()).filter(
      (r) =>
        r.id !== updatedItem.id &&
        isAutoGeneratedReportId(r.id) &&
        isSameKeplingAndDate(r, updatedItem)
    );

    let rawToSave: LaporanHarianItem = updatedItem;

    if (existingRaw && sameDayAutoReports.length > 0) {
      const prevConsolidated = consolidateAllReports([existingRaw, ...sameDayAutoReports])[0];
      if (prevConsolidated) {
        const adjustNumeric = (
          key:
            | 'opsirPbbWp'
            | 'perlinsosKk'
            | 'perlinsosMenolakKk'
            | 'perlinsosTidakDiTempatKk'
            | 'ikdOrang'
            | 'bpjsKetenagakerjaanOrang'
        ) => {
          const prevConsVal = Number(prevConsolidated.kinerja?.[key] || 0);
          const nextConsVal = Number(updatedItem.kinerja?.[key] || 0);
          const prevRawVal = Number(existingRaw.kinerja?.[key] || 0);
          const delta = nextConsVal - prevConsVal;
          return Math.max(0, prevRawVal + delta);
        };

        rawToSave = {
          ...updatedItem,
          kinerja: {
            ...updatedItem.kinerja,
            opsirPbbWp: adjustNumeric('opsirPbbWp'),
            perlinsosKk: adjustNumeric('perlinsosKk'),
            perlinsosMenolakKk: adjustNumeric('perlinsosMenolakKk'),
            perlinsosTidakDiTempatKk: adjustNumeric('perlinsosTidakDiTempatKk'),
            ikdOrang: adjustNumeric('ikdOrang'),
            bpjsKetenagakerjaanOrang: adjustNumeric('bpjsKetenagakerjaanOrang'),
          },
        };
      }
    }

    try {
      await saveReportToServer(rawToSave);
      deletedReportIdsRef.current.delete(rawToSave.id);
      rawReportsMapRef.current.set(rawToSave.id, rawToSave);
      const rawList = Array.from(rawReportsMapRef.current.values());
      setReports(consolidateAllReports(rawList));
      showToast('Laporan harian berhasil diperbarui di Firestore!', 'success');
    } catch (err: any) {
      console.error('[LaporanHarian] Gagal update ke Firestore:', err);
      showToast(`Gagal memperbarui laporan ke Firestore: ${err?.message || 'Error'}`, 'error');
      throw err;
    }
  };

  const handleDeleteReport = async (id: string) => {
    try {
      await deleteReportFromServer(id);
      deletedReportIdsRef.current.add(id);
      rawReportsMapRef.current.delete(id);
      const rawList = Array.from(rawReportsMapRef.current.values());
      setReports(consolidateAllReports(rawList));
      showToast('Laporan harian berhasil dihapus dari Firestore.', 'success');
    } catch (err: any) {
      console.error('[LaporanHarian] Gagal hapus dari Firestore:', err);
      showToast(`Gagal menghapus laporan dari Firestore: ${err?.message || 'Error'}`, 'error');
      throw err;
    }
  };

  const handleSaveReport = async (item: LaporanHarianItem) => {
    const existingManual = Array.from(rawReportsMapRef.current.values()).find(
      (r) =>
        r.id !== item.id &&
        !isAutoGeneratedReportId(r.id) &&
        isSameKeplingAndDate(r, item)
    );
    let finalItem = item;
    let oldIdToDelete: string | null = null;

    if (existingManual) {
      finalItem = consolidateDailyReport(existingManual, item);
      if (item.id && item.id !== finalItem.id) {
        oldIdToDelete = item.id;
      }
    }

    try {
      await saveReportToServer(finalItem);
      if (oldIdToDelete && oldIdToDelete !== finalItem.id) {
        await deleteReportFromServer(oldIdToDelete).catch(() => {});
      }
      deletedReportIdsRef.current.delete(finalItem.id);
      rawReportsMapRef.current.set(finalItem.id, finalItem);
      if (oldIdToDelete && oldIdToDelete !== finalItem.id) {
        deletedReportIdsRef.current.add(oldIdToDelete);
        rawReportsMapRef.current.delete(oldIdToDelete);
      }

      const rawList = Array.from(rawReportsMapRef.current.values());
      setReports(consolidateAllReports(rawList));
      showToast(
        existingManual
          ? 'Laporan harian berhasil digabungkan dan disimpan ke Firestore!'
          : 'Laporan harian berhasil disimpan ke Firestore!',
        'success'
      );
      handleTabChange('riwayat');
    } catch (err: any) {
      console.error('[LaporanHarian] Gagal simpan ke Firestore:', err);
      showToast(`Gagal menyimpan laporan ke Firestore: ${err?.message || 'Error'}`, 'error');
      throw err;
    }
  };

  const handleDraftForKepling = (kepling: UserAccount) => {
    handleAccountSelect(kepling);
    handleTabChange('form');
  };

  const handleSwitchToRiwayat = (keplingName: string) => {
    setSelectedRiwayatKepling(keplingName);
    handleTabChange('riwayat');
  };

  const isPkk = useMemo(() => (activeAccount ? isPkkRole(activeAccount.role) : false), [activeAccount]);

  useEffect(() => {
    if (isPkk) {
      const allowedPkkTabs = [
        'hub',
        'kegiatan_pkk',
        'keuangan_pkk',
        'posyandu_pkk',
        'dasa_wisma',
        'buku_pkk',
      ];
      if (!allowedPkkTabs.includes(activeTab)) {
        setActiveTab('hub');
      }
    }
  }, [isPkk, activeAccount, activeTab]);

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-[#0F172A] flex flex-col font-sans pb-[calc(env(safe-area-inset-bottom)+6rem)] md:pb-8 overflow-x-clip">
      <StaffSidebar
        activeTab={activeTab}
        onNavigate={handleTabChange}
        activeAccount={activeAccount}
        unreadCounts={unreadCounts}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        mobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onLogout={handleInternalLogout}
        onOpenUbahPassword={() => setIsUbahPasswordOpen(true)}
      />

      <div
        className={`flex-1 flex flex-col transition-all duration-300 ${
          isSidebarCollapsed ? 'md:pl-[72px]' : 'md:pl-64'
        }`}
      >
        <StaffTopHeader
          activeTab={activeTab}
          onToggleMobileSidebar={() => setIsMobileSidebarOpen(true)}
          activeAccount={activeAccount}
          onViewPortal={onViewPortal}
          onOpenUbahPassword={() => setIsUbahPasswordOpen(true)}
          onLogout={handleInternalLogout}
        />

        <KeplingAlertBanner
          alert={activeAlert}
          onDismiss={dismissAlert}
          onNavigateTab={handleTabChange}
          onReplayAlertSound={replayAlertSound}
        />

        <AppUpdateToastBanner onOpenUpdateModal={() => setIsAppUpdateOpen(true)} />

        {quotaNoticeVisible && (
          <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3">
            <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 shadow-sm">
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Mode Cache Lokal Aktif — Kuota Harian Firestore Tercapai
                </p>
                <p className="text-amber-800">
                  Batas pembacaan gratis harian database Cloud Firestore telah tercapai dan akan direset besok. Data tersimpan lokal tetap dapat dilihat & digunakan.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    clearFirestoreQuotaCooldown();
                    window.location.reload();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-medium hover:bg-amber-700 transition-colors cursor-pointer"
                >
                  Coba Sinkron Ulang
                </button>
                <button
                  type="button"
                  onClick={() => setQuotaNoticeVisible(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 font-medium hover:bg-amber-200 transition-colors cursor-pointer"
                  aria-label="Tutup pemberitahuan kuota"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {pendingSyncCount > 0 && (
          <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3">
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-blue-950 shadow-sm">
              <p className="font-semibold">
                {pendingSyncCount} perubahan tersimpan aman di perangkat dan menunggu sinkronisasi ke Cloud Firestore (sinyal lemah/offline).
              </p>
              <button
                type="button"
                disabled={isFlushingSync}
                onClick={async () => {
                  setIsFlushingSync(true);
                  try {
                    const res = await flushFirestoreWriteQueue();
                    setPendingSyncCount(res.remaining);
                    if (res.remaining === 0) {
                      showToast('Seluruh antrean perubahan berhasil disinkronkan ke Cloud Firestore!', 'success');
                    } else {
                      showToast(`${res.succeeded} data tersinkron, ${res.remaining} masih menunggu koneksi stabil.`, 'info');
                    }
                  } finally {
                    setIsFlushingSync(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold transition-colors cursor-pointer shrink-0"
              >
                {isFlushingSync ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto p-3 sm:p-6 space-y-4">
          <React.Suspense fallback={<ComponentLoader label="Memuat modul tampilan..." />}>
            {activeTab === 'hub' &&
              (isPkk ? (
                <PkkHubDashboard
                  currentUser={activeAccount}
                  onNavigateTab={(pkkTab) => handleTabChange(pkkTab)}
                  onOpenUpdateModal={() => setIsAppUpdateOpen(true)}
                />
              ) : (
                <SmartHubDashboard
                  activeAccount={activeAccount}
                  reports={reports}
                  unreadCounts={unreadCounts}
                  onNavigate={(tab) => handleTabChange(tab as AppTabType)}
                  onOpenPPTModal={() => setIsPPTModalOpen(true)}
                  onOpenUpdateModal={() => setIsAppUpdateOpen(true)}
                />
              ))}

            {activeTab === 'form' && canAccountAccessTab(activeAccount.role, 'form') && (
              <FormLaporan
                onSaveReport={handleSaveReport}
                isSaving={false}
                hasGoogleAuth={false}
                onConnectGoogle={() => {}}
                activeAccount={activeAccount}
                existingReports={reports}
                onBackToRangkuman={() => handleTabChange('hub')}
              />
            )}

            {activeTab === 'monitoring' && canAccountAccessTab(activeAccount.role, 'monitoring') && (
              <MonitoringSuperAdmin
                reports={reports}
                onSelectReport={handleSelectReport}
                onDraftForKepling={handleDraftForKepling}
                onSwitchToRiwayat={handleSwitchToRiwayat}
                onOpenCapaianDashboard={() => handleTabChange('capaian_admin')}
                onOpenPbb={() => handleTabChange('rekap_pbb')}
                currentUser={activeAccount}
              />
            )}

            {activeTab === 'riwayat' && canAccountAccessTab(activeAccount.role, 'riwayat') && (
              <RiwayatLaporan
                items={reports}
                isLoading={false}
                onRefresh={handleRefreshReports}
                sheetMeta={null}
                onSelectReport={handleSelectReport}
                hasGoogleAuth={false}
                activeAccount={activeAccount}
                initialPetugasFilter={activeAccount.role === 'kepling' ? activeAccount.nama : selectedRiwayatKepling}
                isAdmin={activeAccount.role === 'super_admin' || activeAccount.role === 'sekretaris'}
                onDeleteReport={activeAccount?.role === 'super_admin' ? handleDeleteReport : undefined}
                restoredPhotoCount={restoredPhotoReportIds.length}
                onRestorePhotosToCloud={handleRestorePhotosToCloud}
                isRestoringPhotos={isRestoringPhotosToCloud}
              />
            )}

            {activeTab === 'rekap_pbb' && canAccountAccessTab(activeAccount.role, 'rekap_pbb') && (
              <RekapPbbView activeAccount={activeAccount} onShowToast={showToast} />
            )}

            {(activeTab === 'capaian' || activeTab === 'capaian_admin') &&
              canAccountAccessTab(activeAccount.role, activeTab) && (
                <DashboardCapaianKepling
                  reports={reports}
                  activeAccount={activeAccount}
                  mode={activeAccount.role === 'kepling' ? 'kepling' : 'super_admin'}
                  onSelectKeplingRiwayat={handleSwitchToRiwayat}
                  onNavigateToForm={() => handleTabChange('form')}
                  onOpenRekapPbb={() => handleTabChange('rekap_pbb')}
                  onNavigateToKunjungan={() => handleTabChange('kunjungan')}
                  onOpenAbsensiKepling={
                    activeAccount.role === 'super_admin' ||
                    activeAccount.role === 'sekretaris' ||
                    activeAccount.role === 'kasi_pemerintahan'
                      ? () => handleTabChange('absensi_kepling')
                      : undefined
                  }
                  kunjunganList={kunjunganList}
                />
              )}

            {activeTab === 'surat_kedinasan' &&
              canAccountAccessTab(activeAccount.role, 'surat_kedinasan') && (
                <SuratKedinasanView currentUser={activeAccount} onShowToast={showToast} />
              )}

            {activeTab === 'realisasi_pembangunan' &&
              canAccountAccessTab(activeAccount.role, 'realisasi_pembangunan') && (
                <RealisasiPembangunanView currentUser={activeAccount} />
              )}

            {activeTab === 'agenda' && canAccountAccessTab(activeAccount.role, 'agenda') && (
              <AgendaKelurahanView currentUser={activeAccount} onShowToast={showToast} />
            )}

            {activeTab === 'jadwal_posko' && canAccountAccessTab(activeAccount.role, 'jadwal_posko') && (
              <JadwalPoskoView
                currentUser={activeAccount}
                onShowToast={showToast}
                reports={reports}
                kunjunganList={kunjunganList}
              />
            )}

            {activeTab === 'kegiatan_lurah' &&
              canAccountAccessTab(activeAccount.role, 'kegiatan_lurah') && (
                <KegiatanLurahView currentUser={activeAccount} onShowToast={showToast} />
              )}

            {activeTab === 'absensi_kepling' &&
              canAccountAccessTab(activeAccount.role, 'absensi_kepling') && (
                <AbsensiAgendaKeplingView
                  currentUser={activeAccount}
                  onShowToast={showToast}
                  onGoToAgendaTab={() => handleTabChange('agenda')}
                />
              )}

            {activeTab === 'kunjungan' && canAccountAccessTab(activeAccount.role, 'kunjungan') && (
              <KunjunganHarianView currentUser={activeAccount} kunjunganList={kunjunganList} />
            )}

            {activeTab === 'dashboard_kasi' &&
              canAccountAccessTab(activeAccount.role, 'dashboard_kasi') &&
              (activeAccount.role === 'kasi_pemerintahan' ? (
                <DashboardPbbKasi
                  reports={reports}
                  targetsMap={targetsMap}
                  currentUser={activeAccount}
                  onOpenRekapPbb={() => handleTabChange('rekap_pbb')}
                  onSelectKeplingRiwayat={handleSwitchToRiwayat}
                />
              ) : activeAccount.role === 'kasi_pembangunan' ? (
                <DashboardPerlinsosKasi
                  reports={reports}
                  targetsMap={targetsMap}
                  currentUser={activeAccount}
                  onOpenKunjunganWarga={() => handleTabChange('kunjungan')}
                  onSelectKeplingRiwayat={handleSwitchToRiwayat}
                />
              ) : (
                <DashboardTrantibumKasi
                  reports={reports}
                  currentUser={activeAccount}
                  onSelectKeplingRiwayat={handleSwitchToRiwayat}
                />
              ))}

            {activeTab === 'keuangan_pkk' && (
              <LaporanKeuanganPkkView currentUser={activeAccount} onShowToast={showToast} />
            )}
            {activeTab === 'kegiatan_pkk' && (
              <PkkKegiatanView currentUser={activeAccount} onShowToast={showToast} />
            )}
            {activeTab === 'posyandu_pkk' && (
              <PkkPosyanduView currentUser={activeAccount} onShowToast={showToast} />
            )}
            {activeTab === 'dasa_wisma' && (
              <PkkDasaWismaView currentUser={activeAccount} onShowToast={showToast} />
            )}
            {activeTab === 'buku_pkk' && (
              <PkkBukuAdministrasiView currentUser={activeAccount} onShowToast={showToast} />
            )}

            {activeTab === 'layanan_warga' &&
              canAccountAccessTab(activeAccount.role, 'layanan_warga') && (
                <DashboardLayananInternal activeAccount={activeAccount} />
              )}

            {activeTab === 'musrenbang_2027' &&
              canAccountAccessTab(activeAccount.role, 'musrenbang_2027') && (
                <MusrenbangInternalPanel
                  isSuperAdmin={activeAccount.role === 'super_admin'}
                  isKepling={activeAccount.role === 'kepling'}
                  keplingNomorLingkungan={activeAccount.nomorLingkungan}
                  activeAccount={activeAccount}
                />
              )}

            {activeTab === 'umkm_admin' && canAccountAccessTab(activeAccount.role, 'umkm_admin') && (
              <UmkmInternalPanel currentUser={activeAccount} onShowToast={showToast} />
            )}

            {activeTab === 'galeri_kegiatan' &&
              activeAccount.role === 'super_admin' &&
              canAccountAccessTab(activeAccount.role, 'galeri_kegiatan') && (
                <GaleriKegiatanPanel currentUser={activeAccount} onShowToast={showToast} />
              )}

            {activeTab === 'lapor_poskamling' &&
              activeAccount.role === 'kepling' &&
              canAccountAccessTab(activeAccount.role, 'lapor_poskamling') && (
                <FormPoskamlingKepling
                  activeAccount={activeAccount}
                  onShowToast={showToast}
                  onNavigateToRiwayat={() => handleTabChange('riwayat')}
                />
              )}

            {activeTab === 'rekap_poskamling' &&
              activeAccount.role === 'super_admin' &&
              canAccountAccessTab(activeAccount.role, 'rekap_poskamling') && (
                <RekapPoskamlingView onShowToast={showToast} />
              )}

            {activeTab === 'izin_kepling' &&
              activeAccount.role === 'kepling' &&
              canAccountAccessTab(activeAccount.role, 'izin_kepling') && (
                <FormIzinKepling activeAccount={activeAccount} onShowToast={showToast} />
              )}

            {activeTab === 'kelola_izin_kepling' &&
              activeAccount.role === 'super_admin' &&
              canAccountAccessTab(activeAccount.role, 'kelola_izin_kepling') && (
                <KelolaIzinKeplingView currentUser={activeAccount} onShowToast={showToast} />
              )}
          </React.Suspense>
        </main>
      </div>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={handleTabChange}
        activeAccount={activeAccount}
        unreadCounts={unreadCounts}
        onOpenPublicUmkm={onOpenPublicUmkm}
      />

      {isAccountModalOpen && (
        <React.Suspense fallback={null}>
          <AccountSelectorModal
            isOpen={isAccountModalOpen}
            onClose={() => setIsAccountModalOpen(false)}
            activeAccount={activeAccount}
            onSelectAccount={handleAccountSelect}
          />
        </React.Suspense>
      )}

      {isUbahPasswordOpen && (
        <React.Suspense fallback={null}>
          <UbahPasswordModal
            isOpen={isUbahPasswordOpen}
            onClose={() => setIsUbahPasswordOpen(false)}
            activeAccount={activeAccount}
            onSuccess={() => showToast('Kata sandi berhasil diperbarui!', 'success')}
          />
        </React.Suspense>
      )}

      {isEditProfileOpen && (
        <React.Suspense fallback={null}>
          <EditProfileModal
            isOpen={isEditProfileOpen}
            onClose={() => setIsEditProfileOpen(false)}
            activeAccount={activeAccount}
            onProfileUpdated={(updated) => {
              if (updated && updated.id) {
                setActiveAccount(updated);
                try {
                  localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, updated.id);
                } catch {}
                showToast(`Profil ${updated.nama} berhasil diperbarui!`, 'success');
              }
            }}
          />
        </React.Suspense>
      )}

      {isPPTModalOpen && (
        <React.Suspense fallback={null}>
          <PanduanPPTModal isOpen={isPPTModalOpen} onClose={() => setIsPPTModalOpen(false)} />
        </React.Suspense>
      )}

      {isAppUpdateOpen && (
        <React.Suspense fallback={null}>
          <AppUpdateModal isOpen={isAppUpdateOpen} onClose={() => setIsAppUpdateOpen(false)} />
        </React.Suspense>
      )}

      {isInstallModalOpen && (
        <React.Suspense fallback={null}>
          <PWAInstallModal isOpen={isInstallModalOpen} onClose={() => setIsInstallModalOpen(false)} />
        </React.Suspense>
      )}

      {isSyncVerificationOpen && (
        <React.Suspense fallback={null}>
          <SyncVerificationModal
            isOpen={isSyncVerificationOpen}
            onClose={() => setIsSyncVerificationOpen(false)}
            localReports={reports}
            currentUser={activeAccount}
            onSyncComplete={(updated) => {
              updated.forEach((r) => {
                if (r && r.id) rawReportsMapRef.current.set(r.id, r);
              });
              const rawList = Array.from(rawReportsMapRef.current.values());
              setReports(consolidateAllReports(rawList));
            }}
            showToast={showToast}
          />
        </React.Suspense>
      )}

      {isNotifSoundModalOpen && (
        <React.Suspense fallback={null}>
          <NotifikasiSoundSettingsModal
            isOpen={isNotifSoundModalOpen}
            onClose={() => setIsNotifSoundModalOpen(false)}
            currentUser={activeAccount}
          />
        </React.Suspense>
      )}

      {isDetailModalOpen && (
        <React.Suspense fallback={null}>
          <DetailLaporanModal
            item={selectedReportForModal}
            isOpen={isDetailModalOpen}
            onClose={() => {
              setIsDetailModalOpen(false);
              setSelectedReportForModal(null);
            }}
            sheetMeta={null}
            hasGoogleAuth={false}
            isAdmin={activeAccount?.role === 'super_admin' || activeAccount?.role === 'sekretaris'}
            onUpdateReport={handleUpdateReport}
            onDeleteReport={activeAccount?.role === 'super_admin' ? handleDeleteReport : undefined}
          />
        </React.Suspense>
      )}

      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-6 z-50 animate-bounce">
          <div
            className={`px-4 py-2.5 rounded-2xl shadow-2xl text-xs font-bold text-white flex items-center gap-2 ${
              toast.type === 'error'
                ? 'bg-rose-600'
                : toast.type === 'info'
                ? 'bg-blue-600'
                : 'bg-emerald-600'
            }`}
          >
            <span>{toast.msg}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffAppShell;
