import React from 'react';

const CHUNK_RELOAD_GUARD_KEY = 'simangga_chunk_reload_at';

function isDynamicImportFetchError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('error loading dynamically imported module')
  );
}

/**
 * Wrapper React.lazy dengan retry otomatis saat gagal memuat modul dinamis
 * (misalnya karena sinyal sesaat terputus atau setelah pembaruan versi aplikasi).
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries = 2
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportFetchError(err)) {
          throw err;
        }
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
        }
      }
    }

    // Pemulihan otomatis 1 kali via reload jika hash chunk lama sudah tidak tersedia di server
    if (typeof window !== 'undefined' && isDynamicImportFetchError(lastError)) {
      try {
        const lastReloadRaw = sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY);
        const lastReloadAt = lastReloadRaw ? Number(lastReloadRaw) : 0;
        const now = Date.now();
        if (!lastReloadAt || now - lastReloadAt > 15000) {
          sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
          window.location.reload();
          // Tahan promise sementara browser memuat ulang agar ErrorBoundary tidak berkedip
          return new Promise<{ default: T }>(() => {});
        }
      } catch {
        // Abaikan jika sessionStorage tidak tersedia
      }
    }

    throw lastError;
  });
}
