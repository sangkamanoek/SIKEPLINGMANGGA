const PROJECT_ID = 'gen-lang-client-0584022510';
const DATABASE_ID = 'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85';
const COLLECTION = 'umkm_mangga';
const SITE_URL = 'https://sikeplingmangga.vercel.app';
const DEFAULT_IMAGE_URL = `${SITE_URL}/icon-app-full.png`;

function toSlug(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readString(field) {
  if (!field) return '';
  if (typeof field.stringValue === 'string') return field.stringValue.trim();
  return '';
}

function readBoolean(field, fallback = true) {
  if (!field) return fallback;
  if (typeof field.booleanValue === 'boolean') return field.booleanValue;
  return fallback;
}

function readNumber(field) {
  if (!field) return 0;
  if (field.integerValue !== undefined) return Number(field.integerValue) || 0;
  if (field.doubleValue !== undefined) return Number(field.doubleValue) || 0;
  return 0;
}

function isApprovedForPublic(fields) {
  const status = readString(fields.status).toLowerCase();
  if (status === 'hidden' || status === 'pending' || status === 'rejected') {
    return false;
  }
  const isVisible = readBoolean(fields.isVisible, true);
  return isVisible !== false;
}

function getProductCount(fields) {
  const stored = Math.floor(readNumber(fields.jumlahProduk));
  const arr = fields.produkList?.arrayValue?.values;
  const listCount = Array.isArray(arr)
    ? arr.filter((entry) => {
        const pf = entry?.mapValue?.fields || {};
        return Boolean(readString(pf.nama) || readString(pf.fotoUrl));
      }).length
    : 0;
  const baseCount = listCount > 0 ? listCount : 1;
  return stored >= baseCount ? stored : baseCount;
}

function matchesSlug(fields, targetSlug) {
  const normalizedTarget = toSlug(targetSlug);
  const compactTarget = normalizedTarget.replace(/-/g, '');
  if (!normalizedTarget) return false;

  const explicitSlug = toSlug(readString(fields.slug));
  const nameRaw = readString(fields.namaUmkm) || readString(fields.namaToko);
  const nameSlug = toSlug(nameRaw);

  const candidates = [explicitSlug, nameSlug].filter(Boolean);
  for (const cand of candidates) {
    if (cand === normalizedTarget) return true;
    if (compactTarget && cand.replace(/-/g, '') === compactTarget) return true;
  }
  return false;
}

async function findApprovedStoreBySlug(slug) {
  let pageToken = '';
  for (let page = 0; page < 5; page += 1) {
    const params = new URLSearchParams({ pageSize: '200' });
    if (pageToken) params.set('pageToken', pageToken);
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${COLLECTION}?${params.toString()}`;
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) break;
    const data = await resp.json();
    const docs = Array.isArray(data.documents) ? data.documents : [];
    for (const doc of docs) {
      const fields = doc?.fields;
      if (!fields || !isApprovedForPublic(fields)) continue;
      if (matchesSlug(fields, slug)) {
        return fields;
      }
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return null;
}

function formatLingkunganLabel(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return 'Kelurahan Mangga';
  if (/^lingkungan/i.test(cleaned)) return cleaned;
  return `Lingkungan ${cleaned}`;
}

export default async function handler(req, res) {
  const rawSlug = Array.isArray(req.query?.slug) ? req.query.slug[0] : req.query?.slug || '';
  const safeSlug = toSlug(rawSlug);
  const encodedSlug = encodeURIComponent(safeSlug || rawSlug);

  let title = 'Portal UMKM Kelurahan Mangga';
  let description = 'Jelajahi katalog produk dan layanan UMKM warga Kelurahan Mangga, Kecamatan Medan Tuntungan. Pesan langsung via WhatsApp!';
  let imageUrl = DEFAULT_IMAGE_URL;
  let pageUrl = safeSlug ? `${SITE_URL}/umkm/${encodedSlug}` : `${SITE_URL}/umkm`;
  let redirectPath = safeSlug ? `/umkm/${encodedSlug}` : '/umkm';

  try {
    if (safeSlug) {
      const fields = await findApprovedStoreBySlug(safeSlug);
      if (fields) {
        const namaToko = readString(fields.namaUmkm) || readString(fields.namaToko) || 'UMKM Kelurahan Mangga';
        const kategori = readString(fields.jenisProduk) || 'Produk & Jasa';
        const lingkungan = formatLingkunganLabel(readString(fields.lingkungan));
        const jumlahProduk = getProductCount(fields);
        const resolvedSlug = toSlug(readString(fields.slug) || namaToko) || safeSlug;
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
