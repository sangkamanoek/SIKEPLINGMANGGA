import { TransaksiKeuanganPkk } from '../types';
import {
  db,
  isFirestoreQuotaCooldownActive,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from './firebase';
import { cleanFirestoreData } from './firestoreService';
import {
  collection,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { resilientSetDoc, resilientDeleteDoc } from './firestoreWriteQueue';

let memoryKeuangan: TransaksiKeuanganPkk[] = [];

export const KEUANGAN_COLLECTION = 'pkk_keuangan';
export const KEUANGAN_STORAGE_KEY = 'sikepling_pkk_keuangan_v1';
export const KEUANGAN_CHANNEL = 'sikepling_pkk_keuangan_chan';

export const POS_ANGGARAN_LABELS: Record<string, string> = {
  SEKRETARIAT: 'Sekretariat',
  POKJA_I: 'Pokja I',
  POKJA_II: 'Pokja II',
  POKJA_III: 'Pokja III',
  POKJA_IV: 'Pokja IV',
  UP2K: 'UP2K PKK',
  BANTUAN_PEMERINTAH: 'Bantuan Pemerintah',
  IURAN_KAS: 'Iuran Kas',
  SWADAYA_SPONSOR: 'Swadaya / Sponsor',
  LAINNYA: 'Lainnya',
};

export const formatRupiah = (val: number): string => {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val || 0);
};

export const getLocalTransaksiPkk = (): TransaksiKeuanganPkk[] => {
  return memoryKeuangan;
};

function sortKeuanganDesc(items: TransaksiKeuanganPkk[]): TransaksiKeuanganPkk[] {
  return [...items].sort((a, b) =>
    (b.tanggal || b.createdAt || '').localeCompare(a.tanggal || a.createdAt || '')
  );
}

export const fetchPkkKeuanganFromFirestore = async (): Promise<TransaksiKeuanganPkk[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) return [];
  try {
    const colRef = collection(db, KEUANGAN_COLLECTION);
    let snap;
    try {
      snap = await getDocsFromServer(colRef);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snap = await getDocs(colRef);
    }
    const items: TransaksiKeuanganPkk[] = [];
    snap.forEach((d) => {
      const data = d.data() as TransaksiKeuanganPkk;
      items.push({ ...data, id: d.id });
    });
    const sorted = sortKeuanganDesc(items);
    memoryKeuangan = sorted;
    return sorted;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted(err);
    } else {
      console.error('[pkkKeuanganService] fetch error:', err);
    }
    throw err;
  }
};

export const subscribePkkKeuangan = (
  onUpdate: (items: TransaksiKeuanganPkk[]) => void
): (() => void) => {
  onUpdate(memoryKeuangan);

  let isActive = true;
  let receivedServerSnapshot = false;
  let unsub: Unsubscribe | undefined;
  let fallbackTimer: any = null;

  try {
    if (db && !isFirestoreQuotaCooldownActive()) {
      const colRef = collection(db, KEUANGAN_COLLECTION);
      unsub = onSnapshot(
        colRef,
        (snap) => {
          if (!isActive) return;
          const items: TransaksiKeuanganPkk[] = [];
          snap.forEach((d) => {
            const data = d.data() as TransaksiKeuanganPkk;
            items.push({ ...data, id: d.id });
          });
          const sorted = sortKeuanganDesc(items);

          if (!snap.metadata.fromCache) {
            receivedServerSnapshot = true;
            memoryKeuangan = sorted;
            onUpdate(sorted);
          } else if (sorted.length > 0 && !receivedServerSnapshot) {
            memoryKeuangan = sorted;
            onUpdate(sorted);
          }
        },
        (err) => {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted(err);
            isActive = false;
            if (fallbackTimer) clearTimeout(fallbackTimer);
            try { unsub?.(); } catch {}
            return;
          }
          console.error('[pkkKeuanganService] Subscription error:', err);
          if (!isFirestoreQuotaCooldownActive()) {
            fetchPkkKeuanganFromFirestore().then((items) => {
              if (isActive) onUpdate(items);
            }).catch(() => {});
          }
        }
      );

      fallbackTimer = setTimeout(() => {
        if (isActive && !receivedServerSnapshot && !isFirestoreQuotaCooldownActive()) {
          fetchPkkKeuanganFromFirestore().then((items) => {
            if (isActive && !receivedServerSnapshot && items.length > 0) {
              onUpdate(items);
            }
          }).catch(() => {});
        }
      }, 4500);
    }
  } catch (e) {}

  let bc: BroadcastChannel | undefined;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(KEUANGAN_CHANNEL);
      bc.onmessage = (e) => {
        if (isActive && e.data && e.data.items) onUpdate(e.data.items);
      };
    }
  } catch (e) {}

  return () => {
    isActive = false;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    if (unsub) { try { unsub(); } catch {} }
    if (bc) bc.close();
  };
};

export const saveTransaksiPkk = async (item: TransaksiKeuanganPkk) => {
  const payload = { ...item, updatedAt: new Date().toISOString() };
  await resilientSetDoc(KEUANGAN_COLLECTION, item.id, cleanFirestoreData(payload), { merge: true });

  const idx = memoryKeuangan.findIndex((x) => x.id === item.id);
  const updated = idx >= 0 ? memoryKeuangan.map((x) => (x.id === item.id ? payload : x)) : [payload, ...memoryKeuangan];
  memoryKeuangan = sortKeuanganDesc(updated);
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(KEUANGAN_CHANNEL);
      bc.postMessage({ items: memoryKeuangan });
      bc.close();
    }
  } catch (e) {}
};

export const deleteTransaksiPkk = async (id: string) => {
  await resilientDeleteDoc(KEUANGAN_COLLECTION, id);
  memoryKeuangan = memoryKeuangan.filter((x) => x.id !== id);
};

export const subscribeTransaksiPkk = subscribePkkKeuangan;
export const fetchPkkKeuanganFromServer = fetchPkkKeuanganFromFirestore;
export const fetchPkkKegiatanFromServer = async (): Promise<any[]> => [];
export const clearPkkKeuanganData = async (): Promise<void> => {
  memoryKeuangan = [];
};
export const exportPkkKeuanganToExcel = async (..._args: any[]): Promise<void> => {};


