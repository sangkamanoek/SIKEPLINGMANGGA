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
import { PKK_DEFAULT_ANGGOTA_LIST } from '../data/pkkDefaultAnggota';

let memoryBuku1: PkkBuku1Anggota[] = [];
let memoryBuku4: PkkBuku4Notulen[] = [];
let memoryBuku5: PkkBuku5Inventaris[] = [];

export const getLocalBuku1List = (): PkkBuku1Anggota[] => memoryBuku1;
export const getLocalBuku4List = (): PkkBuku4Notulen[] => memoryBuku4;
export const getLocalBuku5List = (): PkkBuku5Inventaris[] => memoryBuku5;

export interface PkkBuku1Anggota {
  id: string;
  nik?: string;
  noRegistrasi?: string;
  nama: string;
  jabatan: string;
  jenisKelamin: 'L' | 'P';
  tempatLahir?: string;
  tanggalLahir?: string;
  statusPerkawinan?: 'Kawin' | 'Belum Kawin' | 'Janda/Duda' | string;
  statusPernikahan?: string;
  alamat?: string;
  pendidikan?: string;
  pekerjaan?: string;
  keterangan?: string;
  pasphotoUrl?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PkkBuku4Notulen {
  id: string;
  tanggal?: string;
  tanggalRapat?: string;
  tempat?: string;
  acara?: string;
  agenda?: string;
  pimpinanRapat: string;
  jumlahPeserta: number;
  notulenRingkas?: string;
  keputusanRapat?: string;
  hasilKeputusan?: string;
  catatanRapat?: string;
  dokumentasiUrl?: string;
  keterangan?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PkkBuku5Inventaris {
  id: string;
  namaBarang: string;
  asalBarang: string;
  tanggalPerolehan?: string;
  jumlah: number;
  satuan?: string;
  tahunPengadaan?: string;
  kondisiBarang?: 'Baik' | 'Rusak Ringan' | 'Rusak Berat' | string;
  kondisi?: string;
  hargaSatuan?: number;
  keterangan?: string;
  createdAt: string;
  updatedAt?: string;
}

// BUKU 1 SERVICE
const BUKU1_COL = 'pkk_buku_1_anggota';
const BUKU1_KEY = 'sikepling_pkk_buku_1_v1';
const BUKU1_CHAN = 'sikepling_buku_1_chan';

// 37 Data Anggota PKK Asli & Permanen dari Firestore
export const DEFAULT_BUKU1_ITEMS: PkkBuku1Anggota[] = PKK_DEFAULT_ANGGOTA_LIST;

export const fetchBuku1FromFirestore = async (): Promise<PkkBuku1Anggota[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) return [];
  try {
    const colRef = collection(db, BUKU1_COL);
    let snap;
    try {
      snap = await getDocsFromServer(colRef);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snap = await getDocs(colRef);
    }
    const items: PkkBuku1Anggota[] = [];
    snap.forEach((d) => {
      const data = d.data() as PkkBuku1Anggota;
      items.push({
        ...data,
        id: d.id,
        createdAt: data.createdAt || data.updatedAt || new Date().toISOString(),
      });
    });
    items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    memoryBuku1 = items;
    return items;
  } catch (e) {
    if (isQuotaExhaustedError(e)) {
      markFirestoreQuotaExhausted(e);
    } else {
      console.error('[pkkBukuService] fetchBuku1 error:', e);
    }
    throw e;
  }
};

export const subscribeBuku1 = (onUpdate: (items: PkkBuku1Anggota[]) => void) => {
  onUpdate(memoryBuku1);

  let isActive = true;
  let receivedServerSnapshot = false;
  let unsub: Unsubscribe | undefined;
  let fallbackTimer: any = null;

  try {
    if (db && !isFirestoreQuotaCooldownActive()) {
      const colRef = collection(db, BUKU1_COL);
      unsub = onSnapshot(
        colRef,
        (snap) => {
          if (!isActive) return;
          const items: PkkBuku1Anggota[] = [];
          snap.forEach((d) => {
            const data = d.data() as PkkBuku1Anggota;
            items.push({
              ...data,
              id: d.id,
              createdAt: data.createdAt || data.updatedAt || new Date().toISOString(),
            });
          });
          items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

          if (!snap.metadata.fromCache) {
            receivedServerSnapshot = true;
            memoryBuku1 = items;
            onUpdate(items);
          } else if (items.length > 0 && !receivedServerSnapshot) {
            memoryBuku1 = items;
            onUpdate(items);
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
          console.error('[pkkBukuService] subscribeBuku1 error:', err);
          if (!isFirestoreQuotaCooldownActive()) {
            fetchBuku1FromFirestore().then((items) => {
              if (isActive) onUpdate(items);
            }).catch(() => {});
          }
        }
      );

      fallbackTimer = setTimeout(() => {
        if (isActive && !receivedServerSnapshot && !isFirestoreQuotaCooldownActive()) {
          fetchBuku1FromFirestore().then((items) => {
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
      bc = new BroadcastChannel(BUKU1_CHAN);
      bc.onmessage = (e) => {
        if (isActive && e.data && e.data.items) {
          onUpdate(e.data.items);
        }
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

export const saveBuku1Item = async (item: PkkBuku1Anggota) => {
  const payload = { ...item, createdAt: item.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
  await resilientSetDoc(BUKU1_COL, item.id, cleanFirestoreData(payload), { merge: true });

  const idx = memoryBuku1.findIndex((x) => x.id === item.id);
  memoryBuku1 = idx >= 0 ? memoryBuku1.map((x) => (x.id === item.id ? payload : x)) : [payload, ...memoryBuku1];
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(BUKU1_CHAN);
      const light = memoryBuku1.map((x) => (x.pasphotoUrl?.startsWith('data:') ? { ...x, pasphotoUrl: '' } : x));
      bc.postMessage({ items: light });
      bc.close();
    }
  } catch (e) {}
  try {
    fetch('/api/pkk/buku1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: payload }),
    }).catch(() => {});
  } catch {}
};

export const deleteBuku1Item = async (id: string) => {
  await resilientDeleteDoc(BUKU1_COL, id);
  memoryBuku1 = memoryBuku1.filter((x) => x.id !== id);
  try {
    fetch(`/api/pkk/buku1/${id}`, {
      method: 'DELETE',
    }).catch(() => {});
  } catch {}
};

// BUKU 4 SERVICE
const BUKU4_COL = 'pkk_buku_4_notulen';
const BUKU4_KEY = 'sikepling_pkk_buku_4_v1';
const BUKU4_CHAN = 'sikepling_buku_4_chan';

export const fetchBuku4FromFirestore = async (): Promise<PkkBuku4Notulen[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) return [];
  try {
    const colRef = collection(db, BUKU4_COL);
    let snap;
    try {
      snap = await getDocsFromServer(colRef);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snap = await getDocs(colRef);
    }
    const items: PkkBuku4Notulen[] = [];
    snap.forEach((d) => {
      const data = d.data() as PkkBuku4Notulen;
      items.push({
        ...data,
        id: d.id,
        createdAt: data.createdAt || data.updatedAt || new Date().toISOString(),
      });
    });
    items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    memoryBuku4 = items;
    return items;
  } catch (e) {
    if (isQuotaExhaustedError(e)) {
      markFirestoreQuotaExhausted(e);
    } else {
      console.error('[pkkBukuService] fetchBuku4 error:', e);
    }
    throw e;
  }
};

export const subscribeBuku4 = (onUpdate: (items: PkkBuku4Notulen[]) => void) => {
  onUpdate(memoryBuku4);

  let isActive = true;
  let receivedServerSnapshot = false;
  let unsub: Unsubscribe | undefined;
  let fallbackTimer: any = null;

  try {
    if (db && !isFirestoreQuotaCooldownActive()) {
      const colRef = collection(db, BUKU4_COL);
      unsub = onSnapshot(
        colRef,
        (snap) => {
          if (!isActive) return;
          const items: PkkBuku4Notulen[] = [];
          snap.forEach((d) => {
            const data = d.data() as PkkBuku4Notulen;
            items.push({
              ...data,
              id: d.id,
              createdAt: data.createdAt || data.updatedAt || new Date().toISOString(),
            });
          });
          items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

          if (!snap.metadata.fromCache) {
            receivedServerSnapshot = true;
            memoryBuku4 = items;
            onUpdate(items);
          } else if (items.length > 0 && !receivedServerSnapshot) {
            memoryBuku4 = items;
            onUpdate(items);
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
          console.error('[pkkBukuService] subscribeBuku4 error:', err);
          if (!isFirestoreQuotaCooldownActive()) {
            fetchBuku4FromFirestore().then((items) => {
              if (isActive) onUpdate(items);
            }).catch(() => {});
          }
        }
      );

      fallbackTimer = setTimeout(() => {
        if (isActive && !receivedServerSnapshot && !isFirestoreQuotaCooldownActive()) {
          fetchBuku4FromFirestore().then((items) => {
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
      bc = new BroadcastChannel(BUKU4_CHAN);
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

export const saveBuku4Item = async (item: PkkBuku4Notulen) => {
  const payload = { ...item, createdAt: item.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
  await resilientSetDoc(BUKU4_COL, item.id, cleanFirestoreData(payload), { merge: true });

  const idx = memoryBuku4.findIndex((x) => x.id === item.id);
  memoryBuku4 = idx >= 0 ? memoryBuku4.map((x) => (x.id === item.id ? payload : x)) : [payload, ...memoryBuku4];
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(BUKU4_CHAN);
      const light = memoryBuku4.map((x) => (x.dokumentasiUrl?.startsWith('data:') ? { ...x, dokumentasiUrl: '' } : x));
      bc.postMessage({ items: light });
      bc.close();
    }
  } catch (e) {}
};

export const deleteBuku4Item = async (id: string) => {
  await resilientDeleteDoc(BUKU4_COL, id);
  memoryBuku4 = memoryBuku4.filter((x) => x.id !== id);
};

// BUKU 5 SERVICE
const BUKU5_COL = 'pkk_buku_5_inventaris';
const BUKU5_KEY = 'sikepling_pkk_buku_5_v1';
const BUKU5_CHAN = 'sikepling_buku_5_chan';

export const fetchBuku5FromFirestore = async (): Promise<PkkBuku5Inventaris[]> => {
  if (!db || isFirestoreQuotaCooldownActive()) return [];
  try {
    const colRef = collection(db, BUKU5_COL);
    let snap;
    try {
      snap = await getDocsFromServer(colRef);
    } catch (serverErr) {
      if (isQuotaExhaustedError(serverErr)) throw serverErr;
      snap = await getDocs(colRef);
    }
    const items: PkkBuku5Inventaris[] = [];
    snap.forEach((d) => {
      const data = d.data() as PkkBuku5Inventaris;
      items.push({
        ...data,
        id: d.id,
        createdAt: data.createdAt || data.updatedAt || new Date().toISOString(),
      });
    });
    items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    memoryBuku5 = items;
    return items;
  } catch (e) {
    if (isQuotaExhaustedError(e)) {
      markFirestoreQuotaExhausted(e);
    } else {
      console.error('[pkkBukuService] fetchBuku5 error:', e);
    }
    throw e;
  }
};

export const subscribeBuku5 = (onUpdate: (items: PkkBuku5Inventaris[]) => void) => {
  onUpdate(memoryBuku5);

  let isActive = true;
  let receivedServerSnapshot = false;
  let unsub: Unsubscribe | undefined;
  let fallbackTimer: any = null;

  try {
    if (db && !isFirestoreQuotaCooldownActive()) {
      const colRef = collection(db, BUKU5_COL);
      unsub = onSnapshot(
        colRef,
        (snap) => {
          if (!isActive) return;
          const items: PkkBuku5Inventaris[] = [];
          snap.forEach((d) => {
            const data = d.data() as PkkBuku5Inventaris;
            items.push({
              ...data,
              id: d.id,
              createdAt: data.createdAt || data.updatedAt || new Date().toISOString(),
            });
          });
          items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

          if (!snap.metadata.fromCache) {
            receivedServerSnapshot = true;
            memoryBuku5 = items;
            onUpdate(items);
          } else if (items.length > 0 && !receivedServerSnapshot) {
            memoryBuku5 = items;
            onUpdate(items);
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
          console.error('[pkkBukuService] subscribeBuku5 error:', err);
          if (!isFirestoreQuotaCooldownActive()) {
            fetchBuku5FromFirestore().then((items) => {
              if (isActive) onUpdate(items);
            }).catch(() => {});
          }
        }
      );

      fallbackTimer = setTimeout(() => {
        if (isActive && !receivedServerSnapshot && !isFirestoreQuotaCooldownActive()) {
          fetchBuku5FromFirestore().then((items) => {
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
      bc = new BroadcastChannel(BUKU5_CHAN);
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

export const saveBuku5Item = async (item: PkkBuku5Inventaris) => {
  const payload = {
    ...item,
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await resilientSetDoc(BUKU5_COL, item.id, cleanFirestoreData(payload), { merge: true });

  const idx = memoryBuku5.findIndex((x) => x.id === item.id);
  memoryBuku5 = idx >= 0 ? memoryBuku5.map((x) => (x.id === item.id ? payload : x)) : [payload, ...memoryBuku5];
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(BUKU5_CHAN);
      bc.postMessage({ items: memoryBuku5 });
      bc.close();
    }
  } catch (e) {}
};

export const deleteBuku5Item = async (id: string) => {
  await resilientDeleteDoc(BUKU5_COL, id);
  memoryBuku5 = memoryBuku5.filter((x) => x.id !== id);
};
