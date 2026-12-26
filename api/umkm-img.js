// Konfigurasi sama persis dengan firebase-applet-config.json & src/lib/umkmService.ts
const PROJECT_ID = 'gen-lang-client-0584022510';
const DATABASE_ID = 'ai-studio-remixlaporankegi-ffd5ab59-6cbc-4b0f-aaed-d527ab34bb85';
const COLLECTION_NAME = 'umkm_mangga';
const DEFAULT_IMAGE_URL = 'https://sikeplingmangga.vercel.app/icon-app-full.png';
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

function extractString(val) {
  return typeof val === 'string' ? val.trim() : '';
}

function getCoverImageFromDoc(doc) {
  // Urutan sesuai getUmkmCoverPhoto() di src/lib/umkmService.ts
  const fotoToko = extractString(doc.fotoToko);
  if (fotoToko) return fotoToko;

  if (Array.isArray(doc.produkList)) {
    for (const prod of doc.produkList) {
      if (!prod || typeof prod !== 'object') continue;
      const prodPhoto = extractString(prod.fotoUrl) || extractString(prod.foto);
      if (prodPhoto) return prodPhoto;
    }
  }

  return (
    extractString(doc.fotoFlyerUrl) ||
    extractString(doc.fotoUrl) ||
    extractString(doc.foto) ||
    extractString(doc.fotoUtama) ||
    ''
  );
}

async function listAllUmkmIndex() {
  // Primary: POST :runQuery dengan select ringan untuk mencari docId tanpa mengunduh seluruh foto base64 toko lain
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
        return {
          docs: rows.map((row) => parseFirestoreDoc(row?.document)).filter(Boolean),
          isFull: false,
        };
      }
    }
  } catch {
    // Lanjut ke fallback GET koleksi
  }

  // Fallback: GET koleksi tanpa filter slug
  const resp = await fetch(`${DOCUMENTS_BASE_URL}/${COLLECTION_NAME}?pageSize=300`, {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) return { docs: [], isFull: false };
  const data = await resp.json();
  const docs = Array.isArray(data.documents) ? data.documents : [];
  return {
    docs: docs.map(parseFirestoreDoc).filter(Boolean),
    isFull: true,
  };
}

async function fetchFullUmkmDoc(docId) {
  const resp = await fetch(`${DOCUMENTS_BASE_URL}/${COLLECTION_NAME}/${encodeURIComponent(docId)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) return null;
  const doc = await resp.json();
  return parseFirestoreDoc(doc);
}

async function fetchFirstSubcollectionProductPhoto(docId) {
  const encodedId = encodeURIComponent(docId);

  // Primary: POST :runQuery pada parent doc untuk sub-koleksi `produk`
  try {
    const resp = await fetch(`${DOCUMENTS_BASE_URL}/${COLLECTION_NAME}/${encodedId}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'produk' }],
          limit: 10,
        },
      }),
    });
    if (resp.ok) {
      const rows = await resp.json();
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const prod = parseFirestoreDoc(row?.document);
          if (!prod) continue;
          const photo = extractString(prod.fotoUrl) || extractString(prod.foto);
          if (photo) return photo;
        }
      }
    }
  } catch {
    // Lanjut ke fallback GET sub-koleksi
  }

  // Fallback: GET sub-koleksi `produk`
  try {
    const resp = await fetch(
      `${DOCUMENTS_BASE_URL}/${COLLECTION_NAME}/${encodedId}/produk?pageSize=10`,
      { headers: { Accept: 'application/json' } }
    );
    if (!resp.ok) return '';
    const data = await resp.json();
    const docs = Array.isArray(data.documents) ? data.documents : [];
    for (const rawDoc of docs) {
      const prod = parseFirestoreDoc(rawDoc);
      if (!prod) continue;
      const photo = extractString(prod.fotoUrl) || extractString(prod.foto);
      if (photo) return photo;
    }
  } catch {
    // Abaikan error sub-koleksi
  }

  return '';
}

export default async function handler(req, res) {
  const rawSlug = Array.isArray(req.query?.slug) ? req.query.slug[0] : req.query?.slug || '';
  const decodedSlug = safeDecode(rawSlug);
  const safeSlug = toSlug(decodedSlug);

  try {
    if (safeSlug) {
      const { docs, isFull } = await listAllUmkmIndex();
      const matched = docs.find((doc) => isApprovedForPublic(doc) && matchesSlug(doc, decodedSlug));

      if (matched) {
        const fullDoc = isFull ? matched : (await fetchFullUmkmDoc(matched.docId)) || matched;
        let photo = getCoverImageFromDoc(fullDoc);

        if (!photo && matched.docId) {
          photo = await fetchFirstSubcollectionProductPhoto(matched.docId);
        }

        if (photo && /^data:image\//i.test(photo)) {
          const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/is.exec(photo);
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
