import { KeplingTargetCapaian, TargetsCapaianMap } from '../types';
import { getDefaultTargetsCapaianMap } from '../data/targetsData';
import {
  fetchTargetsFromFirestore,
  saveTargetToFirestore,
  saveAllTargetsToFirestore,
  resetTargetsInFirestore,
  subscribeTargetsFromFirestore,
} from './firestoreService';

let memoryTargetsCache: TargetsCapaianMap | null = null;

/**
 * Baca target & capaian langsung dari Firebase Firestore (dengan defaults resmi jika koleksi kosong)
 */
export async function fetchTargetsCapaian(): Promise<TargetsCapaianMap> {
  let resultMap: TargetsCapaianMap | null = null;

  // 1. Prioritas utama: Firebase Firestore
  try {
    const firestoreMap = await fetchTargetsFromFirestore();
    if (firestoreMap && Object.keys(firestoreMap).length > 0) {
      resultMap = firestoreMap;
    }
  } catch (err) {
    // Already handled in fetchTargetsFromFirestore
  }

  // 2. Fallback defaults resmi (Fresh baseline) tanpa menimpa override Firestore
  const defaults = getDefaultTargetsCapaianMap();
  if (!resultMap || Object.keys(resultMap).length === 0) {
    resultMap = defaults;
  } else {
    Object.keys(defaults).forEach((k) => {
      if (resultMap && resultMap[k]) {
        if (resultMap[k].overrideBpjs === undefined) {
          resultMap[k].overrideBpjs = defaults[k].overrideBpjs;
        }
        if (resultMap[k].overridePerlinsos === undefined) {
          resultMap[k].overridePerlinsos = defaults[k].overridePerlinsos;
        }
        if (!resultMap[k].targetBpjs || resultMap[k].targetBpjs < 50) {
          resultMap[k].targetBpjs = 50;
        }
        // Align Kepling display name with official active Kepling directory if outdated
        resultMap[k].nama = defaults[k].nama;
        resultMap[k].lingkungan = defaults[k].lingkungan;
      } else if (resultMap) {
        resultMap[k] = defaults[k];
      }
    });
  }

  memoryTargetsCache = resultMap;
  return resultMap;
}

/**
 * Simpan target atau override capaian untuk satu Kepling langsung ke Firebase Firestore
 */
export async function saveKeplingTargetCapaian(
  item: Partial<KeplingTargetCapaian> & { keplingId: string }
): Promise<TargetsCapaianMap> {
  // 1. Simpan langsung ke Firebase Firestore terlebih dahulu (lempar error asli jika gagal)
  await saveTargetToFirestore(item);

  const currentMap: TargetsCapaianMap = memoryTargetsCache
    ? { ...memoryTargetsCache }
    : getDefaultTargetsCapaianMap();

  const existing = currentMap[item.keplingId] || {};
  currentMap[item.keplingId] = {
    ...existing,
    ...item,
    updatedAt: new Date().toISOString(),
  } as KeplingTargetCapaian;
  memoryTargetsCache = currentMap;

  // 2. Optional background mirror ke server buffer
  fetch('/api/targets-capaian', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  }).catch(() => {});

  return currentMap;
}

/**
 * Simpan batch seluruh target langsung ke Firebase Firestore
 */
export async function saveAllTargetsCapaian(
  allTargets: TargetsCapaianMap
): Promise<TargetsCapaianMap> {
  // 1. Simpan ke Firebase Firestore terlebih dahulu
  await saveAllTargetsToFirestore(allTargets);
  memoryTargetsCache = allTargets;

  // 2. Optional background mirror ke server buffer
  fetch('/api/targets-capaian', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ allTargets }),
  }).catch(() => {});

  return allTargets;
}

/**
 * Reset target ke nilai resmi Pemko Medan / Kelurahan Mangga langsung di Firebase Firestore
 */
export async function resetTargetsCapaianToDefaults(): Promise<TargetsCapaianMap> {
  const defaults = getDefaultTargetsCapaianMap();

  // 1. Reset di Firebase Firestore terlebih dahulu
  await resetTargetsInFirestore();
  memoryTargetsCache = defaults;

  // 2. Optional background mirror ke server buffer
  fetch('/api/targets-capaian/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  }).catch(() => {});

  return defaults;
}

export { subscribeTargetsFromFirestore };
