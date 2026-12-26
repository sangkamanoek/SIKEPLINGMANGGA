const PROJECT_ID = 'gen-lang-client-0584022510';
const DATABASE_ID = 'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85';
const COLLECTION = 'umkm_mangga';
const DEFAULT_IMAGE_URL = 'https://sikeplingmangga.vercel.app/icon-app-full.png';

function toSlug(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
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

function isApprovedForPublic(fields) {
  const status = readString(fields.status).toLowerCase();
  if (status === 'hidden' || status === 'pending' || status === 'rejected') {
    return false;
  }
  const isVisible = readBoolean(fields.isVisible, true);
  return isVisible !== false;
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

function getCoverImageValue(fields) {
  const directFields = ['fotoToko', 'foto', 'fotoUtama'];
  for (const key of directFields) {
    const val = readString(fields[key]);
    if (val) return val;
  }

  const produkValues = fields.produkList?.arrayValue?.values;
  if (Array.isArray(produkValues) && produkValues.length > 0) {
    for (const entry of produkValues) {
      const pf = entry?.mapValue?.fields || {};
      const prodPhoto = readString(pf.foto) || readString(pf.fotoUrl);
      if (prodPhoto) return prodPhoto;
    }
  }

  return readString(fields.fotoFlyerUrl) || readString(fields.fotoUrl) || '';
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

export default async function handler(req, res) {
  const rawSlug = Array.isArray(req.query?.slug) ? req.query.slug[0] : req.query?.slug || '';
  const safeSlug = toSlug(rawSlug);

  try {
    if (safeSlug) {
      const fields = await findApprovedStoreBySlug(safeSlug);
      if (fields) {
        const photo = getCoverImageValue(fields);

        if (photo && photo.startsWith('data:image/')) {
          const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s.exec(photo);
          if (match) {
            let mimeType = match[1].toLowerCase();
            if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
            const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
            res.setHeader('Content-Type', mimeType);
            res.setHeader('Content-Length', String(buffer.length));
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.status(200).send(buffer);
            return;
          }
        }

        if (photo && /^https?:\/\//i.test(photo)) {
          res.redirect(302, photo);
          return;
        }
      }
    }
  } catch {
    // Fallback redirect ke ikon default
  }

  res.redirect(302, DEFAULT_IMAGE_URL);
}
