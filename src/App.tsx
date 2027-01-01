import React, { useState, useEffect, useCallback } from 'react';
import type { UserAccount } from './types';
import { PublicLayout, PublicRoutePath } from './components/PublicLayout';
import { PublicHomePage } from './components/PublicHomePage';
import { UmkmFocusLayout } from './components/UmkmFocusLayout';
import { ComponentLoader } from './components/ComponentLoader';
import { FloatingSocialButtons } from './components/FloatingSocialButtons';
import { clearInternalCaches } from './lib/publicCache';
import { lazyWithRetry } from './lib/lazyWithRetry';

// Lazy-loaded Staff Dashboard & Login (warga di Beranda / `/umkm` tidak ikut mengunduh kode Dashboard Petugas)
const StaffAppShell = lazyWithRetry(() =>
  import('./components/StaffAppShell').then((m) => ({ default: m.StaffAppShell }))
);
const LoginPage = lazyWithRetry(() =>
  import('./components/LoginPage').then((m) => ({ default: m.LoginPage }))
);

// Lazy-loaded Public Pages (Formulir Surat, Pengaduan, Musrenbang, UMKM, Lacak)
const PublicSuratPage = lazyWithRetry(() =>
  import('./components/PublicSuratPage').then((m) => ({ default: m.PublicSuratPage }))
);
const PublicPengaduanPage = lazyWithRetry(() =>
  import('./components/PublicPengaduanPage').then((m) => ({ default: m.PublicPengaduanPage }))
);
const PublicLacakPage = lazyWithRetry(() =>
  import('./components/PublicLacakPage').then((m) => ({ default: m.PublicLacakPage }))
);
const MusrenbangPortalPage = lazyWithRetry(() =>
  import('./components/MusrenbangPortalPage').then((m) => ({ default: m.MusrenbangPortalPage }))
);
const PublicUmkmPage = lazyWithRetry(() =>
  import('./components/PublicUmkmPage').then((m) => ({ default: m.PublicUmkmPage }))
);
const PublicDaftarUmkmPage = lazyWithRetry(() =>
  import('./components/PublicDaftarUmkmPage').then((m) => ({ default: m.PublicDaftarUmkmPage }))
);
const KelolaTokoPage = lazyWithRetry(() =>
  import('./components/KelolaTokoPage').then((m) => ({ default: m.KelolaTokoPage }))
);

// Lazy-loaded Public Modals
const PrivacyPolicyModal = lazyWithRetry(() =>
  import('./components/PrivacyPolicyModal').then((m) => ({ default: m.PrivacyPolicyModal }))
);
const PanduanSyaratModal = lazyWithRetry(() =>
  import('./components/PanduanSyaratModal').then((m) => ({ default: m.PanduanSyaratModal }))
);
const PWAInstallModal = lazyWithRetry(() =>
  import('./components/PWAInstallModal').then((m) => ({ default: m.PWAInstallModal }))
);

const ACTIVE_ACCOUNT_STORAGE_KEY = 'sikepling_active_account_id';

function parsePublicRouteFromLocation(): PublicRoutePath {
  try {
    const path = window.location.pathname.toLowerCase();
    const search = window.location.search.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    if (
      path.startsWith('/musrenbang') ||
      path.startsWith('/musrembang') ||
      search.includes('musrenbang') ||
      search.includes('musrembang') ||
      hash.includes('musrenbang') ||
      hash.includes('musrembang')
    ) {
      return '/musrenbang';
    }
    if (path.startsWith('/layanan')) return '/layanan';
    if (path.startsWith('/pengaduan')) return '/pengaduan';
    if (path.startsWith('/daftar-umkm')) return '/daftar-umkm';
    if (path.startsWith('/umkm')) return '/umkm';
    if (path.startsWith('/lacak')) return '/lacak';
    if (path.startsWith('/login')) return '/login';
    return '/';
  } catch {
    return '/';
  }
}

function parseUmkmFocusModeFromLocation(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('fokus')?.toLowerCase() === 'umkm';
  } catch {
    return false;
  }
}

function parseViewingPublicFromLocation(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('view')?.toLowerCase() === 'publik';
  } catch {
    return false;
  }
}

function parseUmkmSlugFromLocation(): string {
  try {
    const path = window.location.pathname;
    const match = /^\/umkm\/([^/?#]+)\/?$/i.exec(path);
    return match && match[1] ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

function parseKelolaTokoSlugFromLocation(): string {
  try {
    const path = window.location.pathname;
    const match = /^\/kelola-toko\/([^/?#]+)\/?$/i.exec(path);
    return match && match[1] ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

function syncBrowserUrlPath(path: string, replace: boolean = false) {
  try {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== path) {
      if (replace) {
        window.history.replaceState({}, '', path);
      } else {
        window.history.pushState({}, '', path);
      }
    }
  } catch {
    // ignore history errors inside sandboxed contexts
  }
}

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  });
  const [loggedInAccount, setLoggedInAccount] = useState<UserAccount | null>(null);
  const [loginToast, setLoginToast] = useState<{
    msg: string;
    type?: 'success' | 'error' | 'info';
  } | null>(null);

  const [publicRoute, setPublicRoute] = useState<PublicRoutePath>(() =>
    parsePublicRouteFromLocation()
  );
  const [isViewingPublic, setIsViewingPublic] = useState<boolean>(() =>
    parseViewingPublicFromLocation()
  );
  const [isUmkmFocusMode, setIsUmkmFocusMode] = useState<boolean>(() =>
    parseUmkmFocusModeFromLocation()
  );
  const [umkmSlug, setUmkmSlug] = useState<string>(() => parseUmkmSlugFromLocation());
  const [kelolaTokoSlug, setKelolaTokoSlug] = useState<string>(() =>
    parseKelolaTokoSlugFromLocation()
  );
  const [lacakInitialTicket, setLacakInitialTicket] = useState<string>('');
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState<boolean>(false);
  const [isPanduanModalOpen, setIsPanduanModalOpen] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [isMusrenbangLocked, setIsMusrenbangLocked] = useState<boolean>(false);

  useEffect(() => {
    const initialRoute = parsePublicRouteFromLocation();
    if (initialRoute === '/musrenbang' && window.location.search.toLowerCase().includes('portal=')) {
      syncBrowserUrlPath('/musrenbang', true);
    }

    const handlePopOrHash = () => {
      setPublicRoute(parsePublicRouteFromLocation());
      setIsViewingPublic(parseViewingPublicFromLocation());
      setIsUmkmFocusMode(parseUmkmFocusModeFromLocation());
      setUmkmSlug(parseUmkmSlugFromLocation());
      setKelolaTokoSlug(parseKelolaTokoSlugFromLocation());
    };
    window.addEventListener('popstate', handlePopOrHash);
    window.addEventListener('hashchange', handlePopOrHash);

    return () => {
      window.removeEventListener('popstate', handlePopOrHash);
      window.removeEventListener('hashchange', handlePopOrHash);
    };
  }, []);

  // Muat status kunci Musrenbang hanya saat berada di Beranda publik (bukan di `/umkm` atau `/daftar-umkm`)
  useEffect(() => {
    if ((isLoggedIn && !isViewingPublic) || publicRoute !== '/') return;
    let active = true;
    let unsub: (() => void) | null = null;

    import('./lib/musrenbangService')
      .then((mod) => {
        if (!active) return;
        setIsMusrenbangLocked(mod.getMusrenbangLockStatus().isLocked);
        mod
          .fetchMusrenbangLockStatus()
          .then((st) => {
            if (active) setIsMusrenbangLocked(st.isLocked);
          })
          .catch(() => {});
        unsub = mod.subscribeMusrenbangLockStatus((st) => {
          if (active) setIsMusrenbangLocked(st.isLocked);
        });
      })
      .catch(() => {});

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [isLoggedIn, isViewingPublic, publicRoute]);

  const handleReturnToDashboard = useCallback(() => {
    setIsViewingPublic(false);
    setPublicRoute('/');
    setIsUmkmFocusMode(false);
    setUmkmSlug('');
    setKelolaTokoSlug('');
    syncBrowserUrlPath('/', true);
    window.scrollTo(0, 0);
  }, []);

  const navigatePublic = useCallback(
    (path: PublicRoutePath, prefillTicket?: string) => {
      if (isLoggedIn && path === '/login') {
        handleReturnToDashboard();
        return;
      }
      setPublicRoute(path);
      setIsUmkmFocusMode(false);
      setUmkmSlug('');
      setKelolaTokoSlug('');
      if (path === '/lacak') {
        setLacakInitialTicket(prefillTicket ?? '');
      } else if (prefillTicket !== undefined) {
        setLacakInitialTicket(prefillTicket);
      }
      const nextUrl =
        isLoggedIn && isViewingPublic
          ? path === '/'
            ? '/?view=publik'
            : `${path}?view=publik`
          : path;
      syncBrowserUrlPath(nextUrl, false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [isLoggedIn, isViewingPublic, handleReturnToDashboard]
  );

  const navigateUmkmFocusPortal = useCallback(() => {
    setPublicRoute('/umkm');
    setIsUmkmFocusMode(true);
    setUmkmSlug('');
    setKelolaTokoSlug('');
    syncBrowserUrlPath('/umkm?fokus=umkm', false);
    window.scrollTo(0, 0);
  }, []);

  const navigateDaftarUmkm = useCallback(() => {
    setPublicRoute('/daftar-umkm');
    setIsUmkmFocusMode(true);
    setUmkmSlug('');
    setKelolaTokoSlug('');
    syncBrowserUrlPath('/daftar-umkm', false);
    window.scrollTo(0, 0);
  }, []);

  const handleLoginSuccess = useCallback((account: UserAccount, _remember: boolean) => {
    setLoggedInAccount(account);
    setIsLoggedIn(true);
    setIsViewingPublic(false);
    setPublicRoute('/');
    setUmkmSlug('');
    setKelolaTokoSlug('');
    syncBrowserUrlPath('/', true);
    try {
      localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, account.id);
    } catch {}
    setLoginToast({ msg: `Berhasil masuk sebagai ${account.nama}!`, type: 'success' });
  }, []);

  const handleLogout = useCallback(() => {
    try {
      localStorage.removeItem(ACTIVE_ACCOUNT_STORAGE_KEY);
    } catch {}
    clearInternalCaches().catch(() => {});
    setLoggedInAccount(null);
    setLoginToast(null);
    setIsLoggedIn(false);
    setIsViewingPublic(false);
    setPublicRoute('/');
    setUmkmSlug('');
    setKelolaTokoSlug('');
    syncBrowserUrlPath('/', true);
  }, []);

  if (kelolaTokoSlug) {
    return (
      <>
        <React.Suspense fallback={<ComponentLoader label="Memuat halaman kelola produk toko..." />}>
          <KelolaTokoPage
            slugToko={kelolaTokoSlug}
            onOpenStoreEtalase={(slug) => {
              const targetPath = slug ? `/umkm/${slug}` : '/umkm';
              setKelolaTokoSlug('');
              setPublicRoute('/umkm');
              setIsUmkmFocusMode(false);
              setUmkmSlug(slug || '');
              syncBrowserUrlPath(targetPath, false);
              window.scrollTo(0, 0);
            }}
            onBackToPortal={() => {
              setKelolaTokoSlug('');
              navigateUmkmFocusPortal();
            }}
          />
        </React.Suspense>
        <FloatingSocialButtons />
      </>
    );
  }

  if (
    !isLoggedIn ||
    isViewingPublic ||
    publicRoute === '/musrenbang' ||
    publicRoute === '/daftar-umkm' ||
    publicRoute === '/umkm'
  ) {
    if (!isLoggedIn && publicRoute === '/login') {
      return (
        <React.Suspense fallback={<ComponentLoader label="Memuat halaman masuk petugas..." />}>
          <LoginPage
            onLoginSuccess={handleLoginSuccess}
            onOpenInstallModal={() => setIsInstallModalOpen(true)}
            initialMode="aparatur"
            onBackToLanding={() => navigatePublic('/')}
          />

          {isInstallModalOpen && (
            <PWAInstallModal
              isOpen={isInstallModalOpen}
              onClose={() => setIsInstallModalOpen(false)}
            />
          )}
        </React.Suspense>
      );
    }

    if (publicRoute === '/daftar-umkm') {
      return (
        <UmkmFocusLayout
          activeTab="daftar"
          onGoToDaftar={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          onGoToPortal={navigateUmkmFocusPortal}
          bgClassName="bg-[#FAF8F5]"
        >
          <React.Suspense fallback={<ComponentLoader label="Memuat formulir pendaftaran UMKM..." />}>
            <PublicDaftarUmkmPage onBackToUmkm={navigateUmkmFocusPortal} />
          </React.Suspense>
        </UmkmFocusLayout>
      );
    }

    if (publicRoute === '/umkm' && isUmkmFocusMode) {
      return (
        <UmkmFocusLayout
          activeTab="portal"
          onGoToDaftar={navigateDaftarUmkm}
          onGoToPortal={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          bgClassName="bg-[#F8FAFC]"
        >
          <React.Suspense fallback={<ComponentLoader label="Memuat Portal UMKM..." />}>
            <PublicUmkmPage
              focusMode={true}
              initialSlug={umkmSlug}
              onSlugCleared={() => setUmkmSlug('')}
              onBackToHome={navigateUmkmFocusPortal}
              onGoToDaftar={navigateDaftarUmkm}
            />
          </React.Suspense>
        </UmkmFocusLayout>
      );
    }

    return (
      <>
        <PublicLayout
          currentPath={publicRoute}
          isLoggedIn={isLoggedIn}
          onReturnToDashboard={handleReturnToDashboard}
          onNavigate={(path) => {
            if (isLoggedIn && path === '/login') {
              handleReturnToDashboard();
              return;
            }
            if (
              isLoggedIn &&
              !isViewingPublic &&
              path !== '/musrenbang' &&
              path !== '/umkm' &&
              path !== '/daftar-umkm'
            ) {
              handleReturnToDashboard();
              return;
            }
            navigatePublic(path);
          }}
          onOpenInstallModal={() => setIsInstallModalOpen(true)}
          onOpenPrivacyModal={() => setIsPrivacyModalOpen(true)}
        >
          <React.Suspense fallback={<ComponentLoader label="Memuat halaman layanan..." />}>
            {publicRoute === '/layanan' ? (
              <PublicSuratPage
                onBackToHome={() => navigatePublic('/')}
                onGoToTrack={(ticketId) => navigatePublic('/lacak', ticketId)}
                onOpenPrivacyModal={() => setIsPrivacyModalOpen(true)}
              />
            ) : publicRoute === '/pengaduan' ? (
              <PublicPengaduanPage
                onBackToHome={() => navigatePublic('/')}
                onGoToTrack={(ticketId) => navigatePublic('/lacak', ticketId)}
                onOpenPrivacyModal={() => setIsPrivacyModalOpen(true)}
              />
            ) : publicRoute === '/musrenbang' ? (
              <MusrenbangPortalPage
                embeddedInPublicLayout={true}
                isLoggedInInternal={isLoggedIn}
                onBackToHome={() => {
                  if (isLoggedIn && !isViewingPublic) {
                    handleReturnToDashboard();
                  } else {
                    navigatePublic('/');
                  }
                }}
                onOpenLoginInternal={() => {
                  if (isLoggedIn) {
                    handleReturnToDashboard();
                  } else {
                    navigatePublic('/login');
                  }
                }}
              />
            ) : publicRoute === '/umkm' ? (
              <PublicUmkmPage
                initialSlug={umkmSlug}
                onSlugCleared={() => setUmkmSlug('')}
                onBackToHome={() => navigatePublic('/')}
                onGoToDaftar={() => {
                  navigatePublic('/daftar-umkm');
                  window.scrollTo(0, 0);
                }}
              />
            ) : publicRoute === '/lacak' ? (
              <PublicLacakPage
                initialTicket={lacakInitialTicket}
                onBackToHome={() => navigatePublic('/')}
              />
            ) : (
              <PublicHomePage
                onNavigate={(path, prefillTicket) => navigatePublic(path, prefillTicket)}
                onOpenPanduanModal={() => setIsPanduanModalOpen(true)}
                isMusrenbangLocked={isMusrenbangLocked}
              />
            )}
          </React.Suspense>
        </PublicLayout>

        <React.Suspense fallback={null}>
          {isPrivacyModalOpen && (
            <PrivacyPolicyModal
              isOpen={isPrivacyModalOpen}
              onClose={() => setIsPrivacyModalOpen(false)}
            />
          )}

          {isPanduanModalOpen && (
            <PanduanSyaratModal
              isOpen={isPanduanModalOpen}
              onClose={() => setIsPanduanModalOpen(false)}
              onGoToLayanan={() => {
                setIsPanduanModalOpen(false);
                navigatePublic('/layanan');
              }}
            />
          )}

          {isInstallModalOpen && (
            <PWAInstallModal
              isOpen={isInstallModalOpen}
              onClose={() => setIsInstallModalOpen(false)}
            />
          )}
        </React.Suspense>
      </>
    );
  }

  return (
    <>
      <React.Suspense fallback={<ComponentLoader label="Memuat Dashboard Petugas SI-MANGGA..." />}>
        <StaffAppShell
          initialAccount={loggedInAccount}
          initialToast={loginToast}
          onLogout={handleLogout}
          onViewPortal={() => {
            setIsViewingPublic(true);
            setPublicRoute('/');
            setIsUmkmFocusMode(false);
            setUmkmSlug('');
            setKelolaTokoSlug('');
            syncBrowserUrlPath('/?view=publik', false);
            window.scrollTo(0, 0);
          }}
          onOpenPublicUmkm={() => {
            setIsViewingPublic(true);
            setPublicRoute('/umkm');
            setIsUmkmFocusMode(false);
            setUmkmSlug('');
            setKelolaTokoSlug('');
            syncBrowserUrlPath('/umkm?view=publik', false);
            window.scrollTo(0, 0);
          }}
        />
      </React.Suspense>
      <FloatingSocialButtons />
    </>
  );
}
