// Konfigurasi sama persis dengan firebase-applet-config.json & src/lib/umkmService.ts
const PROJECT_ID = 'gen-lang-client-0584022510';
const DATABASE_ID = 'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85';
const COLLECTION_NAME = 'umkm_mangga';
const SITE_URL = 'https://sikeplingmangga.vercel.app';
const DEFAULT_IMAGE_URL = `${SITE_URL}/icon-app-full.png`;
const DOCUMENTS_BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;

function toSlug(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function safeDecode(value) {
  const raw = String(value || '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseFirestoreValue(value) {
  if (!value || typeof value !== 'object') return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) {
    const arr = value.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(parseFirestoreValue) : [];
  }
  if ('mapValue' in value) {
    return parseFirestoreFields(value.mapValue?.fields);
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
  return {
    docId,
    ...parseFirestoreFields(doc.fields),
  };
}

function getStoreName(doc) {
  return String(doc.namaUmkm || doc.namaToko || '').trim();
}

function isApprovedForPublic(doc) {
  const status = String(doc.status || '').trim().toLowerCase();
  if (status === 'hidden' || status === 'pending' || status === 'rejected') {
    return false;
  }
  if (doc.isVisible === false) return false;
  return true;
}

function matchesSlug(doc, rawTargetSlug) {
  const normalizedTarget = toSlug(safeDecode(rawTargetSlug));
  const compactTarget = normalizedTarget.replace(/-/g, '');
  if (!normalizedTarget) return false;

  const explicitSlug = toSlug(doc.slug || '');
  const nameSlug = toSlug(getStoreName(doc));

  const candidates = [explicitSlug, nameSlug].filter(Boolean);
  for (const cand of candidates) {
    if (cand === normalizedTarget) return true;
    if (compactTarget && cand.replace(/-/g, '') === compactTarget) return true;
  }
  return false;
}

async function listAllUmkmDocsLight() {
  // Primary: POST :runQuery dengan select ringan (menghindari 403 GET list pada rules live & memangkas payload base64)
  try {
    const resp = await fetch(`${DOCUMENTS_BASE_URL}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: COLLECTION_NAME }],
          select: {
            fields: [
              { fieldPath: 'slug' },
              { fieldPath: 'namaUmkm' },
              { fieldPath: 'namaToko' },
              { fieldPath: 'jenisProduk' },
              { fieldPath: 'lingkungan' },
              { fieldPath: 'status' },
              { fieldPath: 'isVisible' },
            ],
          },
          limit: 300,
        },
      }),
    });
    if (resp.ok) {
      const rows = await resp.json();
      if (Array.isArray(rows)) {
        return rows.map((row) => parseFirestoreDoc(row?.document)).filter(Boolean);
      }
    }
  } catch {
    // Lanjut ke fallback GET koleksi jika runQuery gagal sementara
  }

  // Fallback: GET koleksi tanpa filter slug
  const resp = await fetch(`${DOCUMENTS_BASE_URL}/${COLLECTION_NAME}?pageSize=300`, {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) return [];
  const data = await resp.json();
  const docs = Array.isArray(data.documents) ? data.documents : [];
  return docs.map(parseFirestoreDoc).filter(Boolean);
}

async function findApprovedStoreBySlug(rawSlug) {
  const docs = await listAllUmkmDocsLight();
  return docs.find((doc) => isApprovedForPublic(doc) && matchesSlug(doc, rawSlug)) || null;
}

function formatLingkunganLabel(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return 'Kelurahan Mangga';
  if (/^lingkungan/i.test(cleaned)) return cleaned;
  return `Lingkungan ${cleaned}`;
}

export default async function handler(req, res) {
  const rawSlug = Array.isArray(req.query?.slug) ? req.query.slug[0] : req.query?.slug || '';
  const decodedSlug = safeDecode(rawSlug);
  const safeSlug = toSlug(decodedSlug);
  const encodedSlug = encodeURIComponent(safeSlug || rawSlug);

  let title = 'Portal UMKM Kelurahan Mangga';
  let description =
    'Jelajahi katalog produk dan layanan UMKM warga Kelurahan Mangga, Kecamatan Medan Tuntungan. Pesan langsung via WhatsApp!';
  let imageUrl = DEFAULT_IMAGE_URL;
  let pageUrl = safeSlug ? `${SITE_URL}/umkm/${encodedSlug}` : `${SITE_URL}/umkm`;
  let redirectPath = safeSlug ? `/umkm/${encodedSlug}` : '/umkm';

  try {
    if (safeSlug) {
      const store = await findApprovedStoreBySlug(decodedSlug);
      if (store) {
        const namaToko = getStoreName(store) || 'UMKM Kelurahan Mangga';
        const kategori = String(store.jenisProduk || 'Produk & Jasa').trim() || 'Produk & Jasa';
        const lingkungan = formatLingkunganLabel(store.lingkungan);
        const resolvedSlug = toSlug(store.slug || namaToko) || safeSlug;
        const resolvedEncoded = encodeURIComponent(resolvedSlug);

        title = `${namaToko} — Portal UMKM Kelurahan Mangga`;
        description = `${kategori} • ${lingkungan} • Pesan langsung via WhatsApp!`;
        imageUrl = `${SITE_URL}/api/umkm-img?slug=${resolvedEncoded}`;
        pageUrl = `${SITE_URL}/umkm/${resolvedEncoded}`;
        redirectPath = `/umkm/${resolvedEncoded}`;
      }
    }
  } catch {
    // Tetap kembalikan meta default jika REST API Firestore sementara gagal
  }

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="800" />
  <meta property="og:image:height" content="800" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Portal UMKM Kelurahan Mangga" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
  <meta http-equiv="refresh" content="0;url=${escapeHtml(redirectPath)}" />
</head>
<body>
  <p>Mengalihkan ke <a href="${escapeHtml(redirectPath)}">${escapeHtml(title)}</a>...</p>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 's-maxage=300');
  res.status(200).send(html);
}
