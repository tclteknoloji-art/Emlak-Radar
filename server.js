import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initializeApp, getApps, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  buildPortalSearchUrls,
  normalizeExternalItem,
  PORTALS,
} from './adapters/portals.js';
import { SEED_LISTINGS } from './data/seedListings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(path.join(__dirname, '.env'));
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
const databaseId = firebaseConfig.firestoreDatabaseId || 'emlak-radar-db';

if (!getApps().length) {
  const appOptions = { projectId: firebaseConfig.projectId };
  try {
    appOptions.credential = applicationDefault();
  } catch {
    // Allow Cloud Run metadata server / default credentials fallback
  }
  initializeApp(appOptions);
}

const adminAuth = getAuth();
const adminDb = getFirestore(databaseId);

let seedReadyPromise = null;
async function ensureSeedListings() {
  if (seedReadyPromise) return seedReadyPromise;
  seedReadyPromise = (async () => {
    const col = adminDb.collection('listings');
    const existingSnap = await col.where('isSeed', '==', true).select('sourceUrl').get();
    const existingUrls = new Map(existingSnap.docs.map((d) => [d.id, d.data()?.sourceUrl]));

    const toWrite = SEED_LISTINGS.filter(
      (item) => !existingUrls.has(item.id) || existingUrls.get(item.id) !== item.sourceUrl
    );
    if (toWrite.length === 0) {
      return { seeded: false, totalSeed: SEED_LISTINGS.length };
    }

    const batch = adminDb.batch();
    for (const item of toWrite) {
      const { id, ...docData } = item;
      batch.set(col.doc(id), docData, { merge: true });
    }
    await batch.commit();
    console.log(`Synced ${toWrite.length} Turkish residential seed listings into Firestore (${databaseId}).`);
    return { seeded: true, count: toWrite.length, totalSeed: SEED_LISTINGS.length };
  })().catch((err) => {
    seedReadyPromise = null;
    console.error('Firestore seed check failed:', err?.message || err);
    throw err;
  });
  return seedReadyPromise;
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Oturum doğrulaması gerekli.' });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Geçersiz veya süresi dolmuş oturum.' });
  }
}

const app = express();
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', async (_req, res) => {
  res.json({
    status: 'ok',
    service: 'emlak-radari',
    residentialOnly: true,
    portals: Object.keys(PORTALS),
    apifyConfigured: Boolean(process.env.APIFY_TOKEN),
  });
});

app.get('/api/portal-links', (req, res) => {
  const transactionType = req.query.transactionType === 'kiralik' ? 'kiralik' : 'satilik';
  const citySlug = typeof req.query.citySlug === 'string' ? req.query.citySlug : '';
  const districtSlug = typeof req.query.districtSlug === 'string' ? req.query.districtSlug : '';
  const propertyType = typeof req.query.propertyType === 'string' ? req.query.propertyType : 'all';
  const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'date_desc';

  res.json({
    links: buildPortalSearchUrls({
      transactionType,
      citySlug,
      districtSlug,
      propertyType,
      sortBy,
    }),
  });
});

app.post('/api/bootstrap', async (_req, res) => {
  try {
    const result = await ensureSeedListings();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(503).json({
      ok: false,
      error: 'İlan kataloğu başlatılamadı.',
    });
  }
});

app.get('/api/listings', async (_req, res) => {
  try {
    await ensureSeedListings();
    const snap = await adminDb.collection('listings').limit(200).get();
    const listings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ listings });
  } catch (err) {
    console.error('Failed to fetch listings from Firestore:', err);
    res.status(503).json({ error: 'İlanlar şu an yüklenemedi.' });
  }
});

app.post('/api/listings', requireAuth, async (req, res) => {
  const normalized = normalizeExternalItem(
    { ...req.body, isSeed: false, ownerId: req.user.uid },
    req.user.uid
  );
  if (!normalized) {
    return res.status(400).json({
      error:
        'Geçerli bir konut ilanı girin. Yalnızca Sahibinden, Hepsiemlak, Emlakjet veya Emlak24 bağlantıları ve daire/ev kategorileri kabul edilir (dükkan/depo/işyeri hariçtir).',
    });
  }

  try {
    const ref = await adminDb.collection('listings').add(normalized);
    return res.status(201).json({ id: ref.id, ...normalized });
  } catch (err) {
    console.error('Failed to add listing:', err);
    return res.status(500).json({ error: 'İlan kaydedilemedi.' });
  }
});

app.delete('/api/listings/:id', requireAuth, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!id || id.length > 128) {
    return res.status(400).json({ error: 'Geçersiz ilan kimliği.' });
  }
  try {
    const ref = adminDb.collection('listings').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'İlan bulunamadı.' });
    }
    const data = snap.data();
    if (data?.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'Bu ilanı silme yetkiniz yok.' });
    }
    await ref.delete();
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('Failed to delete listing:', err);
    return res.status(500).json({ error: 'İlan silinemedi.' });
  }
});

app.post('/api/connectors/sync', requireAuth, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (items.length === 0 || items.length > 50) {
    return res.status(400).json({
      error: '1 ile 50 arasında harici konut ilanı JSON öğesi gönderin.',
    });
  }

  const accepted = [];
  let rejectedCommercialOrInvalid = 0;

  for (const raw of items) {
    const clean = normalizeExternalItem(
      { ...raw, isSeed: false, ownerId: req.user.uid },
      req.user.uid
    );
    if (clean) accepted.push(clean);
    else rejectedCommercialOrInvalid += 1;
  }

  if (accepted.length === 0) {
    return res.status(400).json({
      error: 'Geçerli konut ilanı bulunamadı (ticari ilanlar veya geçersiz URL filtrelendi).',
      rejected: rejectedCommercialOrInvalid,
    });
  }

  try {
    const col = adminDb.collection('listings');
    const batch = adminDb.batch();
    for (const item of accepted) {
      const ref = col.doc();
      batch.set(ref, item);
    }
    await batch.commit();
    return res.status(201).json({
      imported: accepted.length,
      rejected: rejectedCommercialOrInvalid,
    });
  } catch (err) {
    console.error('Connector sync error:', err);
    return res.status(500).json({ error: 'Harici kaynak aktarımı başarısız oldu.' });
  }
});

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  return res.sendFile(path.join(distDir, 'index.html'), (err) => {
    if (err) next();
  });
});

const portArg = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1];
const port = Number(process.env.PORT || portArg) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Emlak Radari listening on http://localhost:${port}`);
  ensureSeedListings().catch(() => {});
});
