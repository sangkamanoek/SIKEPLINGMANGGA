/**
 * api/public-galeri.js
 * Vercel Serverless Function untuk daftar publik Galeri Kegiatan Kelurahan Mangga.
 * Mengambil dokumen terbaru dari 3 koleksi Firestore:
 *   - kegiatan_kelurahan (maks. 12 item)
 *   - realisasi_pembangunan (limit 50 item, maks. 2 foto bagian Selesai)
 *   - pkk_posyandu_reports (maks. 12 item)
 * Menggunakan REST API Firestore (Project ID & Database ID sama dengan api/umkm-og.js),
 * menyaring kata "rapat", dan hanya mengirim metadata + 1 foto sampul pertama (`coverFoto`)
 * serta `jumlahFoto` agar payload tetap ringan dan jauh di bawah batas 4.5 MB Vercel.
 */

const PROJECT_ID = 'gen-lang-client-0584022510';
const DATABASE_ID = 'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85';
const DOCUMENTS_BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;

const MAX_ITEMS_PER_COLLECTION = 12;
const MAX_PEMBANGUNAN_ITEMS = 50;
const FIRESTORE_FETCH_LIMIT = 24;
const PEMBANGUNAN_FETCH_LIMIT = 50;
const FIRESTORE_TIMEOUT_MS = 8500;
const MAX_KEGIATAN_PHOTOS = 6;
const MAX_PUBLIC_PEMBANGUNAN_PHOTOS = 2;
const MAX_RESPONSE_BYTES = 2600000; // Margin aman < 2.6 MB (jauh di bawah batas 4.5 MB Vercel)

// Hanya tarik field metadata + foto Selesai (+ fallback 1 foto Proses/Sebelum) agar query 50 proyek cepat & ringan
const PEMBANGUNAN_SELECT_FIELDS = [
  'namaProyek',
  'jenisPembangunan',
  'kategori',
  'statusRealisasi',
  'lingkunganNomor',
  'lokasiDetail',
  'volumeRealisasi',
  'keterangan',
  'tanggalSelesai',
  'tanggalMulai',
  'createdAt',
  'updatedAt',
  'fotoSesudahList',
  'fotoSesudahUrl',
  'fotoProsesUrl',
  'fotoSebelumUrl',
  'linkPostingan',
  'postUrl',
  'linkPublikasi',
  'urlPostingan',
  'linkInstagram',
];

const PUBLIC_EXCLUDE_RAPAT_REGEX = /\brapat\b/i;

const BULAN_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const BULAN_NAME_MAP = {
  jan: 0, januari: 0, january: 0,
  feb: 1, februari: 1, february: 1,
  mar: 2, maret: 2, march: 2,
  apr: 3, april: 3,
  mei: 4, may: 4,
  jun: 5, juni: 5, june: 5,
  jul: 6, juli: 6, july: 6,
  agu: 7, agt: 7, agustus: 7, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  okt: 9, oktober: 9, oct: 9, october: 9,
  nov: 10, november: 10,
  des: 11, desember: 11, dec: 11, december: 11,
};

const ROMAN_NUMERALS = [
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
  'XXI', 'XXII', 'XXIII', 'XXIV',
];

function parseFirestoreValue(value) {
  if (!value || typeof value !== 'object') return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) {
    const arr = value.arrayValue && value.arrayValue.values;
    return Array.isArray(arr) ? arr.map(parseFirestoreValue) : [];
  }
  if ('mapValue' in value) {
    return parseFirestoreFields(value.mapValue && value.mapValue.fields);
  }
  return undefined;
}

function parseFirestoreFields(fields) {
  const out = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [key, val] of Object.entries(fields)) {
    out[key] = parseFirestoreValue(val);
  }
  return out;
}

function parseFirestoreDoc(doc) {
  if (!doc || !doc.name) return null;
  const docId = String(doc.name).split('/').pop() || '';
  if (!docId) return null;
  return {
    docId,
    ...parseFirestoreFields(doc.fields),
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FIRESTORE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function runCollectionQuery(collectionName, orderField, limitCount, selectFields) {
  const structuredQuery = {
    from: [{ collectionId: collectionName }],
    limit: limitCount,
  };
  if (Array.isArray(selectFields) && selectFields.length > 0) {
    structuredQuery.select = {
      fields: selectFields.map((fieldPath) => ({ fieldPath })),
    };
  }
  if (orderField) {
    structuredQuery.orderBy = [
      {
        field: { fieldPath: orderField },
        direction: 'DESCENDING',
      },
    ];
  }

  const resp = await fetchWithTimeout(`${DOCUMENTS_BASE_URL}:runQuery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!resp.ok) {
    throw new Error(`Firestore runQuery ${collectionName} HTTP ${resp.status}`);
  }

  const rows = await resp.json();
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => parseFirestoreDoc(row && row.document)).filter(Boolean);
}

async function fetchLatestDocs(
  collectionName,
  primaryOrderField,
  fallbackOrderField,
  fetchLimit = FIRESTORE_FETCH_LIMIT,
  selectFields = null
) {
  // 1. Primary: runQuery ordered by primaryOrderField DESC
  try {
    const primaryDocs = await runCollectionQuery(
      collectionName,
      primaryOrderField,
      fetchLimit,
      selectFields
    );
    if (primaryDocs.length > 0) return primaryDocs;
  } catch {
    // Lanjut ke fallback order field
  }

  // 2. Fallback: runQuery ordered by fallbackOrderField DESC
  if (fallbackOrderField && fallbackOrderField !== primaryOrderField) {
    try {
      const secondaryDocs = await runCollectionQuery(
        collectionName,
        fallbackOrderField,
        fetchLimit,
        selectFields
      );
      if (secondaryDocs.length > 0) return secondaryDocs;
    } catch {
      // Lanjut ke unordered runQuery
    }
  }

  // 3. Fallback: unordered runQuery
  try {
    const unorderedDocs = await runCollectionQuery(collectionName, '', fetchLimit, selectFields);
    if (unorderedDocs.length > 0) return unorderedDocs;
  } catch {
    // Lanjut ke GET list fallback
  }

  // 4. Fallback terakhir: GET koleksi langsung (dengan field mask bila tersedia)
  const maskParams =
    Array.isArray(selectFields) && selectFields.length > 0
      ? `&${selectFields.map((f) => `mask.fieldPaths=${encodeURIComponent(f)}`).join('&')}`
      : '';
  const resp = await fetchWithTimeout(
    `${DOCUMENTS_BASE_URL}/${encodeURIComponent(collectionName)}?pageSize=${fetchLimit}${maskParams}`,
    { headers: { Accept: 'application/json' } }
  );
  if (!resp.ok) {
    throw new Error(`Firestore GET ${collectionName} HTTP ${resp.status}`);
  }
  const data = await resp.json();
  const docs = Array.isArray(data.documents) ? data.documents : [];
  return docs.map(parseFirestoreDoc).filter(Boolean);
}

function containsRapatKeyword(...values) {
  return values.some((val) => {
    const str = String(val == null ? '' : val).trim();
    return Boolean(str && PUBLIC_EXCLUDE_RAPAT_REGEX.test(str));
  });
}

function isValidPhotoUrl(url) {
  if (typeof url !== 'string') return false;
  const t = url.trim();
  return (
    t.length > 10 &&
    (t.startsWith('data:image/') ||
      t.startsWith('http://') ||
      t.startsWith('https://') ||
      t.startsWith('/'))
  );
}

function collectUniquePhotos(candidates) {
  const seen = new Set();
  const out = [];
  for (const raw of candidates) {
    if (!isValidPhotoUrl(raw)) continue;
    const clean = raw.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function extractPhotoObjUrl(f) {
  if (typeof f === 'string') return f.trim();
  if (!f || typeof f !== 'object') return '';
  return String(f.url || f.src || f.dataUrl || f.base64 || '').trim();
}

function parseDateMs(val) {
  if (val === null || val === undefined || val === '') return 0;

  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val < 1e11 ? val * 1000 : val;
  }

  const str = String(val).trim();
  if (!str) return 0;

  const ymdOnly = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (ymdOnly) {
    const dt = new Date(Date.UTC(Number(ymdOnly[1]), Number(ymdOnly[2]) - 1, Number(ymdOnly[3])));
    return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
  }

  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
  if (dmyMatch) {
    const dt = new Date(Date.UTC(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1])));
    return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
  }

  const withoutWeekday = str.replace(/^[A-Za-zÀ-ÿ]+,\s+/, '').trim();
  const textMatch = /^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/.exec(withoutWeekday);
  if (textMatch) {
    const mIdx = BULAN_NAME_MAP[textMatch[2].toLowerCase()];
    if (mIdx !== undefined) {
      const dt = new Date(Date.UTC(Number(textMatch[3]), mIdx, Number(textMatch[1])));
      return Number.isFinite(dt.getTime()) ? dt.getTime() : 0;
    }
  }

  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) return parsed;

  return 0;
}

function resolveBestDate(candidates) {
  for (const val of candidates) {
    const ms = parseDateMs(val);
    if (ms > 0) {
      return {
        raw: typeof val === 'string' ? val.trim() : '',
        timestampMs: ms,
      };
    }
  }
  return { raw: '', timestampMs: 0 };
}

function formatTanggalRapi(rawDate, timestampMs) {
  if (timestampMs > 0) {
    // Gunakan WIB (UTC+7) agar tidak bergeser hari di server UTC Vercel
    const dt = new Date(timestampMs + 7 * 60 * 60 * 1000);
    if (Number.isFinite(dt.getTime())) {
      return `${dt.getUTCDate()} ${BULAN_SHORT[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
    }
  }
  return rawDate || '-';
}

function formatLingkunganRoman(nomor, nama) {
  const cleanNama = typeof nama === 'string' ? nama.trim() : '';
  if (cleanNama) return cleanNama;
  const num = Number(nomor);
  if (Number.isFinite(num) && num >= 1 && num <= 24) {
    const roman = ROMAN_NUMERALS[num - 1] || String(num);
    return `Lingkungan ${roman}`;
  }
  return '';
}

function getShortKelurahanBadge(kategori) {
  switch (kategori) {
    case 'Pelayanan Publik':
      return 'Kelurahan · Pelayanan';
    case 'Gotong Royong':
      return 'Kelurahan · Gotong Royong';
    case 'Musrenbang':
      return 'Kelurahan · Musrenbang';
    case 'Posyandu & Kesehatan':
      return 'Kelurahan · Kesehatan';
    case 'Keamanan / Trantibum':
      return 'Kelurahan · Trantibum';
    case 'TP PKK':
      return 'Kelurahan · TP PKK';
    default:
      return 'Kelurahan';
  }
}

function formatJenisPembangunanLabel(jenis) {
  switch (jenis) {
    case 'PERBAIKAN_JALAN':
      return 'Perbaikan Jalan';
    case 'PERBAIKAN_DRAINASE':
      return 'Perbaikan Drainase';
    case 'PERBAIKAN_LAMPU_LPJU':
      return 'Perbaikan Lampu LPJU';
    case 'PENAMBAHAN_TIANG_LPJU':
      return 'Penambahan Tiang LPJU';
    case 'PEMASANGAN_PAVING_BLOK':
      return 'Pemasangan Paving Blok';
    default:
      return 'Pembangunan Infrastruktur';
  }
}

function formatStatusPembangunanLabel(status) {
  switch (status) {
    case 'SELESAI_100%':
      return 'Selesai 100%';
    case 'PROSES_PENGERJAAN':
      return 'Dalam Pengerjaan';
    case 'PEMELIHARAAN':
      return 'Pemeliharaan';
    case 'USULAN':
      return 'Usulan';
    default:
      return '';
  }
}

function normalizeKelurahanDoc(raw) {
  const docId = raw.docId;
  const judul = String(raw.judul || '').trim();
  const kategori = String(raw.kategori || 'Umum').trim() || 'Umum';
  if (containsRapatKeyword(judul, kategori)) return null;

  const rawList = Array.isArray(raw.fotoList)
    ? raw.fotoList.map((u) => String(u == null ? '' : u).trim()).filter(Boolean).slice(0, MAX_KEGIATAN_PHOTOS)
    : [];
  const legacySingle = String(raw.foto || raw.fotoUrl || '').trim();
  const candidates = rawList.length > 0 ? rawList : legacySingle ? [legacySingle] : [];
  const photos = collectUniquePhotos(candidates);

  const { raw: rawDate, timestampMs } = resolveBestDate([
    raw.tanggal,
    raw.createdAt,
    raw.updatedAt,
  ]);

  const keterangan = String(raw.keterangan || raw.deskripsi || '').trim();
  const linkInstagram = String(raw.linkInstagram || raw.tautanInstagram || '').trim();
  const linkPostingan = resolvePostLink(raw);

  return {
    id: `kelurahan_${docId}`,
    docId,
    collectionName: 'kegiatan_kelurahan',
    sumber: 'Kelurahan',
    badgeLabel: getShortKelurahanBadge(kategori),
    judul: judul || 'Kegiatan Kelurahan Mangga',
    tanggal: formatTanggalRapi(rawDate, timestampMs),
    timestampMs,
    createdAtMs: parseDateMs(raw.createdAt || raw.updatedAt),
    keterangan,
    lokasi: 'Kelurahan Mangga',
    coverFoto: photos[0] || '',
    jumlahFoto: photos.length,
    linkInstagram,
    linkPostingan,
  };
}

function normalizeExternalPostUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

function resolvePostLink(raw) {
  if (!raw || typeof raw !== 'object') return '';
  const candidates = [
    raw.linkPostingan,
    raw.postUrl,
    raw.linkPublikasi,
    raw.urlPostingan,
    raw.linkInstagram,
    raw.tautanInstagram,
  ];
  for (const cand of candidates) {
    const valid = normalizeExternalPostUrl(cand);
    if (valid) return valid;
  }
  return '';
}

function extractPublicPembangunanPhotos(raw) {
  // 1. Prioritas utama galeri publik: maksimal 2 foto dari bagian Selesai (Sesudah)
  const sesudahCandidates = [];
  if (Array.isArray(raw.fotoSesudahList)) {
    sesudahCandidates.push(...raw.fotoSesudahList.map(extractPhotoObjUrl));
  }
  sesudahCandidates.push(extractPhotoObjUrl(raw.fotoSesudahUrl));

  const sesudahPhotos = collectUniquePhotos(sesudahCandidates).slice(
    0,
    MAX_PUBLIC_PEMBANGUNAN_PHOTOS
  );
  if (sesudahPhotos.length > 0) {
    return sesudahPhotos;
  }

  // 2. Fallback aman jika proyek belum memiliki foto Selesai: maks. 2 foto Proses / Sebelum
  const fallbackCandidates = [];
  if (Array.isArray(raw.fotoProsesList)) {
    fallbackCandidates.push(...raw.fotoProsesList.map(extractPhotoObjUrl));
  }
  fallbackCandidates.push(extractPhotoObjUrl(raw.fotoProsesUrl));
  if (Array.isArray(raw.fotoSebelumList)) {
    fallbackCandidates.push(...raw.fotoSebelumList.map(extractPhotoObjUrl));
  }
  fallbackCandidates.push(extractPhotoObjUrl(raw.fotoSebelumUrl));

  return collectUniquePhotos(fallbackCandidates).slice(0, MAX_PUBLIC_PEMBANGUNAN_PHOTOS);
}

function normalizePembangunanDoc(raw) {
  const docId = raw.docId;
  if (containsRapatKeyword(raw.namaProyek, raw.jenisPembangunan, raw.kategori)) return null;

  const photos = extractPublicPembangunanPhotos(raw);
  if (photos.length === 0) return null;

  const { raw: rawDate, timestampMs } = resolveBestDate([
    raw.tanggalSelesai,
    raw.tanggalMulai,
    raw.createdAt,
    raw.updatedAt,
  ]);

  const jenisLabel = formatJenisPembangunanLabel(raw.jenisPembangunan);
  const statusLabel = formatStatusPembangunanLabel(raw.statusRealisasi);
  const lingLabel = formatLingkunganRoman(raw.lingkunganNomor, '');
  const lokasiDetail = String(raw.lokasiDetail || '').trim();
  const lokasiParts = [];
  if (lokasiDetail) lokasiParts.push(lokasiDetail);
  if (lingLabel && !lokasiDetail.toLowerCase().includes('lingkungan')) {
    lokasiParts.push(lingLabel);
  }

  // Privasi publik: hanya info fisik umum (tanpa estimasi/realisasi biaya maupun nama petugas)
  const metaParts = [jenisLabel];
  if (statusLabel) metaParts.push(statusLabel);
  const vol = String(raw.volumeRealisasi || '').trim();
  if (vol && vol !== '-') metaParts.push(`Vol: ${vol}`);
  const publicNote = String(raw.keterangan || '').trim();
  const keterangan = publicNote
    ? `${metaParts.join(' · ')}\n${publicNote}`
    : metaParts.join(' · ');

  return {
    id: `pembangunan_${docId}`,
    docId,
    collectionName: 'realisasi_pembangunan',
    sumber: 'Pembangunan',
    badgeLabel: 'Pembangunan',
    judul: String(raw.namaProyek || jenisLabel).trim() || jenisLabel,
    tanggal: formatTanggalRapi(rawDate, timestampMs),
    timestampMs,
    createdAtMs: parseDateMs(raw.createdAt || raw.updatedAt),
    keterangan,
    lokasi: lokasiParts.join(' · ') || 'Kelurahan Mangga',
    coverFoto: photos[0] || '',
    jumlahFoto: photos.length,
    linkInstagram: '',
    linkPostingan: resolvePostLink(raw),
  };
}

function normalizePosyanduDoc(raw) {
  const docId = raw.docId;
  if (
    containsRapatKeyword(
      raw.posyanduNama,
      raw.namaPosyandu,
      raw.nama,
      raw.namaKegiatan,
      raw.judul,
      raw.kategori
    )
  ) {
    return null;
  }

  const rawFotos = Array.isArray(raw.dokumentasiFoto)
    ? raw.dokumentasiFoto
    : Array.isArray(raw.fotoDokumentasi)
    ? raw.fotoDokumentasi
    : [];
  const candidates = rawFotos.map(extractPhotoObjUrl);
  if (raw.fotoUrl) candidates.push(raw.fotoUrl);
  if (raw.foto) candidates.push(raw.foto);
  const photos = collectUniquePhotos(candidates);
  if (photos.length === 0) return null;

  const { raw: rawDate, timestampMs } = resolveBestDate([
    raw.tanggal,
    raw.createdAt,
    raw.updatedAt,
  ]);

  const namaPosyandu = String(
    raw.posyanduNama || raw.namaPosyandu || raw.nama || 'Posyandu Kelurahan Mangga'
  ).trim();
  const lokasiRaw = String(raw.posyanduLokasi || raw.lokasi || '').trim();
  const lingLabel = formatLingkunganRoman(raw.nomorLingkungan || raw.lingkunganNomor, raw.lingkungan);
  const lokasiParts = [];
  if (lokasiRaw) lokasiParts.push(lokasiRaw);
  if (lingLabel && !lokasiRaw.toLowerCase().includes(lingLabel.toLowerCase())) {
    lokasiParts.push(lingLabel);
  }

  // Privasi publik ketat: tanpa nama petugas, jumlah bayi/balita/ibu hamil/lansia, atau catatan internal
  const layananList = Array.isArray(raw.posyanduJenisLayanan)
    ? raw.posyanduJenisLayanan.map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  const publicDesc = String(raw.posyanduKeterangan || raw.keterangan || '').trim();
  const layananText = layananList.length > 0 ? `Layanan: ${layananList.join(', ')}` : '';
  const keterangan = publicDesc
    ? layananText
      ? `${publicDesc}\n${layananText}`
      : publicDesc
    : layananText || 'Pelaksanaan layanan kesehatan masyarakat di Posyandu Kelurahan Mangga.';

  return {
    id: `posyandu_${docId}`,
    docId,
    collectionName: 'pkk_posyandu_reports',
    sumber: 'Posyandu',
    badgeLabel: 'Posyandu',
    judul: namaPosyandu,
    tanggal: formatTanggalRapi(rawDate, timestampMs),
    timestampMs,
    createdAtMs: parseDateMs(raw.createdAt || raw.updatedAt),
    keterangan,
    lokasi: lokasiParts.join(' · ') || 'Kelurahan Mangga',
    coverFoto: photos[0] || '',
    jumlahFoto: photos.length,
    linkInstagram: '',
    linkPostingan: '',
  };
}

function sortNewestFirst(items) {
  return [...items].sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
    return String(a.id).localeCompare(String(b.id));
  });
}

function enforcePayloadBudget(sortedItems) {
  let usedBytes = 2048; // Overhead JSON wrapper
  const result = [];

  for (const item of sortedItems) {
    const itemWithoutCover = { ...item, coverFoto: '' };
    const metaBytes = Buffer.byteLength(JSON.stringify(itemWithoutCover), 'utf8') + 2;
    const coverBytes = item.coverFoto ? Buffer.byteLength(item.coverFoto, 'utf8') + 16 : 0;

    if (usedBytes + metaBytes + coverBytes <= MAX_RESPONSE_BYTES) {
      result.push(item);
      usedBytes += metaBytes + coverBytes;
    } else if (usedBytes + metaBytes <= MAX_RESPONSE_BYTES) {
      // Tetap kirim metadata + jumlahFoto tanpa coverFoto jika melewati batas 1.85 MB
      result.push(itemWithoutCover);
      usedBytes += metaBytes;
    }
  }

  return result;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  const [kelRes, pbRes, posRes] = await Promise.allSettled([
    fetchLatestDocs('kegiatan_kelurahan', 'tanggal', 'createdAt', FIRESTORE_FETCH_LIMIT),
    fetchLatestDocs(
      'realisasi_pembangunan',
      'createdAt',
      'updatedAt',
      PEMBANGUNAN_FETCH_LIMIT,
      PEMBANGUNAN_SELECT_FIELDS
    ),
    fetchLatestDocs('pkk_posyandu_reports', 'tanggal', 'createdAt', FIRESTORE_FETCH_LIMIT),
  ]);

  let succeededCount = 0;

  const kelurahanItems = [];
  if (kelRes.status === 'fulfilled') {
    succeededCount += 1;
    const normalized = kelRes.value.map(normalizeKelurahanDoc).filter(Boolean);
    kelurahanItems.push(...sortNewestFirst(normalized).slice(0, MAX_ITEMS_PER_COLLECTION));
  }

  const pembangunanItems = [];
  if (pbRes.status === 'fulfilled') {
    succeededCount += 1;
    const normalized = pbRes.value.map(normalizePembangunanDoc).filter(Boolean);
    pembangunanItems.push(...sortNewestFirst(normalized).slice(0, MAX_PEMBANGUNAN_ITEMS));
  }

  const posyanduItems = [];
  if (posRes.status === 'fulfilled') {
    succeededCount += 1;
    const normalized = posRes.value.map(normalizePosyanduDoc).filter(Boolean);
    posyanduItems.push(...sortNewestFirst(normalized).slice(0, MAX_ITEMS_PER_COLLECTION));
  }

  if (succeededCount === 0) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({
      ok: false,
      error: 'Gagal mengambil data galeri publik dari Firestore.',
    });
    return;
  }

  const mergedSorted = sortNewestFirst([
    ...kelurahanItems,
    ...pembangunanItems,
    ...posyanduItems,
  ]);
  const safeItems = enforcePayloadBudget(mergedSorted);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.status(200).json({
    ok: true,
    generatedAt: new Date().toISOString(),
    counts: {
      kelurahan: safeItems.filter((it) => it.sumber === 'Kelurahan').length,
      pembangunan: safeItems.filter((it) => it.sumber === 'Pembangunan').length,
      posyandu: safeItems.filter((it) => it.sumber === 'Posyandu').length,
      total: safeItems.length,
    },
    items: safeItems,
  });
}
