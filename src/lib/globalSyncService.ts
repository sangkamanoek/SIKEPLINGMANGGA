import { collection, getDocs, getDocsFromServer } from 'firebase/firestore';
import { db } from './firebase';
import {
  saveReportsToIndexedDB,
  saveSuratToIndexedDB,
  savePosyanduToIndexedDB,
  saveVisitsToIndexedDB,
  savePkkKegiatanToIndexedDB,
} from './indexedDbStorage';
import { saveLocalSpptForYear } from './pbbService';
import { MONITORING_INFRA_COLLECTION, setLocalMonitoringList } from './monitoringInfrastrukturService';
import { KUNJUNGAN_COLLECTION } from './kunjunganService';
import { setLocalPembangunanList } from './pembangunanService';
import { ABSENSI_COLLECTION } from './absensiAgendaService';
import { KEGIATAN_LURAH_COLLECTION } from './kegiatanLurahService';
import { setLocalSuratList } from './suratService';

async function getColDocs(colName: string) {
  const colRef = collection(db, colName);
  try {
    return await getDocsFromServer(colRef);
  } catch {
    return await getDocs(colRef);
  }
}

export const pullAllDataFromFirestore = async (
  onProgress: (msg: string) => void
): Promise<{ success: boolean; message: string }> => {
  if (!db) return { success: false, message: 'Database tidak tersedia' };

  try {
    // 1. PKK Kegiatan (Book 6)
    onProgress('Mengambil Data Kegiatan PKK (Buku 6)...');
    const pkkKegiatanSnap = await getColDocs('pkk_kegiatan');
    const pkkKegiatan: any[] = [];
    pkkKegiatanSnap.forEach((d) => pkkKegiatan.push({ ...d.data(), id: d.id }));
    savePkkKegiatanToIndexedDB(pkkKegiatan).catch(() => {});

    // 2. PKK Keuangan (Book 3)
    onProgress('Mengambil Data Keuangan PKK (Buku 3)...');
    await getColDocs('pkk_keuangan');

    // 3. PKK Dasa Wisma
    onProgress('Mengambil Data Dasa Wisma...');
    await getColDocs('pkk_dasa_wisma');

    // 4. PKK Buku Administrasi (1, 4, 5)
    onProgress('Mengambil Data Buku Administrasi PKK (1, 4, 5)...');
    for (const col of ['pkk_buku_1_anggota', 'pkk_buku_4_notulen', 'pkk_buku_5_inventaris']) {
      try {
        await getColDocs(col);
      } catch (e) {
        console.warn(`Failed to pull ${col}:`, e);
      }
    }

    // 5. Surat Kedinasan (Book 2)
    onProgress('Mengambil Arsip Surat Kedinasan (Buku 2)...');
    const suratSnap = await getColDocs('surat_kedinasan');
    const surat: any[] = [];
    suratSnap.forEach((d) => surat.push({ ...d.data(), id: d.id }));
    setLocalSuratList(surat);
    saveSuratToIndexedDB(surat).catch(() => {});

    // 7. Laporan Harian (Kepling)
    onProgress('Mengambil Seluruh Laporan Kinerja Kepling...');
    const reports: any[] = [];
    const seenReportIds = new Set<string>();

    const collectionsToTry = ['reports', 'laporan_harian', 'SIKEPLINGMANGGA'];
    for (const col of collectionsToTry) {
      try {
        const snap = await getColDocs(col);
        snap.forEach((d) => {
          if (!seenReportIds.has(d.id)) {
            reports.push({ ...d.data(), id: d.id });
            seenReportIds.add(d.id);
          }
        });
      } catch (e) {}
    }
    saveReportsToIndexedDB(reports).catch(() => {});

    // 8. Posyandu
    onProgress('Mengambil Laporan Posyandu...');
    const posyanduSnap = await getColDocs('pkk_posyandu_reports');
    const posyandu: any[] = [];
    posyanduSnap.forEach((d) => posyandu.push({ ...d.data(), id: d.id }));
    savePosyanduToIndexedDB(posyandu).catch(() => {});

    // 9. Agenda Kelurahan
    onProgress('Mengambil Agenda Kelurahan...');
    await getColDocs('agenda_kelurahan');

    // 10. Monitoring Infrastruktur
    onProgress('Mengambil Laporan Monitoring Infrastruktur...');
    const infraSnap = await getColDocs(MONITORING_INFRA_COLLECTION);
    const infra: any[] = [];
    infraSnap.forEach((d) => infra.push({ ...d.data(), id: d.id }));
    setLocalMonitoringList(infra);

    // 11. Kunjungan Warga
    onProgress('Mengambil Data Kunjungan Warga...');
    const visitSnap = await getColDocs(KUNJUNGAN_COLLECTION);
    const visits: any[] = [];
    visitSnap.forEach((d) => visits.push({ ...d.data(), id: d.id }));
    saveVisitsToIndexedDB(visits).catch(() => {});

    // 12. Realisasi Pembangunan
    onProgress('Mengambil Data Pembangunan...');
    const pembangunanSnap = await getColDocs('realisasi_pembangunan');
    const pembangunan: any[] = [];
    pembangunanSnap.forEach((d) => pembangunan.push({ ...d.data(), id: d.id }));
    setLocalPembangunanList(pembangunan, { pruneIdbMissing: true });

    // 13. PBB SPPT (Hanya Tahun Aktif 2026 agar ringan di memori HP)
    onProgress('Mengambil Data PBB SPPT Tahun 2026...');
    try {
      const pbbSnap = await getColDocs('pbb_sppt_2026');
      const pbb: any[] = [];
      pbbSnap.forEach((d) => pbb.push({ ...d.data(), id: d.id }));
      if (pbb.length > 0) {
        saveLocalSpptForYear(pbb, 2026);
      }
    } catch (e) {
      console.warn('PBB SPPT pull error:', e);
    }

    // 14. Absensi Kepala Lingkungan (Agenda Kelurahan)
    onProgress('Mengambil Data Absensi Kepala Lingkungan...');
    try {
      await getColDocs(ABSENSI_COLLECTION);
    } catch (e) {
      console.warn('Absensi Kepling pull error:', e);
    }

    // 15. Kegiatan Lurah
    onProgress('Mengambil Data Kegiatan Lurah...');
    try {
      await getColDocs(KEGIATAN_LURAH_COLLECTION);
    } catch (e) {
      console.warn('Kegiatan Lurah pull error:', e);
    }

    onProgress('Semua data berhasil ditarik dari Cloud!');

    // Trigger window events to notify UI to refresh
    window.dispatchEvent(new CustomEvent('agenda-data-updated'));
    window.dispatchEvent(new CustomEvent('absensi-agenda-updated'));
    window.dispatchEvent(new CustomEvent('kegiatan-lurah-updated'));
    window.dispatchEvent(new CustomEvent('kunjungan-data-updated'));
    window.dispatchEvent(new CustomEvent('pembangunan-data-updated'));
    window.dispatchEvent(new CustomEvent('pbb-data-updated', { detail: { year: 2026 } }));

    return { success: true, message: 'Berhasil menarik seluruh data dari Cloud Firestore.' };
  } catch (err) {
    console.error('Global Pull Error:', err);
    return { success: false, message: 'Gagal menarik data: ' + (err instanceof Error ? err.message : String(err)) };
  }
};

