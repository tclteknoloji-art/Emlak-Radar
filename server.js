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
  slugifyTr,
} from './adapters/portals.js';
import {
  mergeDedupeListings,
  parseXmlRealEstateFeed,
  searchViaSerper,
  searchViaTavily,
} from './adapters/metaParser.js';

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

let cleanupPromise = null;
async function cleanupDemoSeedListings() {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
    const col = adminDb.collection('listings');
    const snap = await col.where('isSeed', '==', true).get();
    if (snap.empty) return { removedDemoCount: 0 };
    const batch = adminDb.batch();
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    console.log(`Removed ${snap.size} demo seed listings from Firestore (${databaseId}).`);
    return { removedDemoCount: snap.size };
  })().catch((err) => {
    cleanupPromise = null;
    console.error('Demo cleanup check failed:', err?.message || err);
    throw err;
  });
  return cleanupPromise;
}

const ADMIN_EMAILS = new Set(
  (process.env.ADMIN_EMAILS || 'tclteknoloji@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

function isAdminUser(decoded) {
  const email = String(decoded?.email || '').trim().toLowerCase();
  return Boolean(email && decoded?.email_verified === true && ADMIN_EMAILS.has(email));
}

async function verifyBearerToken(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    return await adminAuth.verifyIdToken(match[1]);
  } catch {
    return null;
  }
}

async function requireAuth(req, res, next) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return res.status(401).json({ error: 'Oturum doğrulaması gerekli.' });
  }
  req.user = decoded;
  return next();
}

async function requireAdmin(req, res, next) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return res.status(401).json({ error: 'Yönetici oturumu gerekli.' });
  }
  if (!isAdminUser(decoded)) {
    return res.status(403).json({ error: 'Bu işlem yalnızca uygulama yöneticisine açıktır.' });
  }
  req.user = decoded;
  return next();
}

function maskApiKey(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 5)}••••${s.slice(-4)}`;
}

const LIVE_CONFIG_DOC_PATH = 'systemConfig/liveSearch';
let cachedLiveConfig = null;
let cachedLiveConfigAt = 0;

async function getLiveSearchConfig(bypassCache = false) {
  if (!bypassCache && cachedLiveConfig && Date.now() - cachedLiveConfigAt < 30_000) {
    return cachedLiveConfig;
  }
  let stored = {};
  try {
    const snap = await adminDb.doc(LIVE_CONFIG_DOC_PATH).get();
    if (snap.exists) {
      stored = snap.data() || {};
    }
  } catch (err) {
    console.error('Failed to read systemConfig/liveSearch:', err?.message || err);
  }

  const serperApiKey = String(process.env.SERPER_API_KEY || stored.serperApiKey || '').trim();
  const tavilyApiKey = String(process.env.TAVILY_API_KEY || stored.tavilyApiKey || '').trim();
  const primaryProvider = stored.primaryProvider === 'serper' ? 'serper' : 'tavily';

  cachedLiveConfig = {
    serperApiKey,
    tavilyApiKey,
    primaryProvider,
    updatedAt: stored.updatedAt || null,
    updatedBy: stored.updatedBy || null,
  };
  cachedLiveConfigAt = Date.now();
  return cachedLiveConfig;
}

const app = express();
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', async (_req, res) => {
  res.json({
    status: 'ok',
    service: 'emlak-radari',
    mode: 'live-portal-hub',
    residentialOnly: true,
    portals: Object.keys(PORTALS),
  });
});

app.get('/api/portal-links', (req, res) => {
  const transactionType = req.query.transactionType === 'kiralik' ? 'kiralik' : 'satilik';
  const citySlug = typeof req.query.citySlug === 'string' ? req.query.citySlug : '';
  const districtSlug = typeof req.query.districtSlug === 'string' ? req.query.districtSlug : '';
  const propertyType = typeof req.query.propertyType === 'string' ? req.query.propertyType : 'all';
  const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'date_desc';
  const rooms = typeof req.query.rooms === 'string' ? req.query.rooms : 'all';

  res.json({
    links: buildPortalSearchUrls({
      transactionType,
      citySlug,
      districtSlug,
      propertyType,
      sortBy,
      rooms,
    }),
  });
});

app.post('/api/bootstrap', async (_req, res) => {
  try {
    const result = await cleanupDemoSeedListings();
    res.json({ ok: true, ...result });
  } catch {
    res.status(503).json({
      ok: false,
      error: 'Başlatma kontrolü tamamlanamadı.',
    });
  }
});

app.get('/api/listings', async (_req, res) => {
  try {
    await cleanupDemoSeedListings();
    const snap = await adminDb.collection('listings').limit(200).get();
    const listings = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((item) => !item.isSeed);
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

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function isSafePublicHttpsUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '[::1]'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

app.get('/api/live-search/status', async (req, res) => {
  const [cfg, decoded] = await Promise.all([
    getLiveSearchConfig(),
    verifyBearerToken(req),
  ]);
  const providersCount = (cfg.serperApiKey ? 1 : 0) + (cfg.tavilyApiKey ? 1 : 0);
  return res.json({
    configured: providersCount > 0,
    providersCount,
    isAdmin: Boolean(decoded && isAdminUser(decoded)),
  });
});

app.get('/api/admin/live-config', requireAdmin, async (_req, res) => {
  const cfg = await getLiveSearchConfig(true);
  return res.json({
    isAdmin: true,
    primaryProvider: cfg.primaryProvider,
    hasSerperKey: Boolean(cfg.serperApiKey),
    serperKeyMasked: maskApiKey(cfg.serperApiKey),
    hasTavilyKey: Boolean(cfg.tavilyApiKey),
    tavilyKeyMasked: maskApiKey(cfg.tavilyApiKey),
    updatedAt: cfg.updatedAt,
  });
});

app.post('/api/admin/live-config', requireAdmin, async (req, res) => {
  const incomingSerper =
    typeof req.body?.serperApiKey === 'string' ? req.body.serperApiKey.trim() : undefined;
  const incomingTavily =
    typeof req.body?.tavilyApiKey === 'string' ? req.body.tavilyApiKey.trim() : undefined;
  const clearSerper = Boolean(req.body?.clearSerper);
  const clearTavily = Boolean(req.body?.clearTavily);
  const primaryProvider =
    req.body?.primaryProvider === 'serper'
      ? 'serper'
      : req.body?.primaryProvider === 'tavily'
      ? 'tavily'
      : undefined;

  if (incomingSerper && (incomingSerper.length < 10 || incomingSerper.length > 256)) {
    return res.status(400).json({ error: 'Geçerli bir Serper.dev API anahtarı girin.' });
  }
  if (incomingTavily && (incomingTavily.length < 10 || incomingTavily.length > 256)) {
    return res.status(400).json({ error: 'Geçerli bir Tavily API anahtarı girin.' });
  }

  try {
    const docRef = adminDb.doc(LIVE_CONFIG_DOC_PATH);
    const prevSnap = await docRef.get();
    const prev = prevSnap.exists ? prevSnap.data() || {} : {};

    const nextSerper = clearSerper
      ? ''
      : incomingSerper
      ? incomingSerper
      : String(prev.serperApiKey || '');
    const nextTavily = clearTavily
      ? ''
      : incomingTavily
      ? incomingTavily
      : String(prev.tavilyApiKey || '');
    const nextPrimary =
      primaryProvider ||
      (prev.primaryProvider === 'serper' || prev.primaryProvider === 'tavily'
        ? prev.primaryProvider
        : nextTavily
        ? 'tavily'
        : 'serper');

    const updatedAt = new Date().toISOString();
    await docRef.set(
      {
        serperApiKey: nextSerper,
        tavilyApiKey: nextTavily,
        primaryProvider: nextPrimary,
        updatedAt,
        updatedBy: req.user.email || req.user.uid,
      },
      { merge: true }
    );

    const cfg = await getLiveSearchConfig(true);
    return res.json({
      saved: true,
      configured: Boolean(cfg.serperApiKey || cfg.tavilyApiKey),
      primaryProvider: cfg.primaryProvider,
      hasSerperKey: Boolean(cfg.serperApiKey),
      serperKeyMasked: maskApiKey(cfg.serperApiKey),
      hasTavilyKey: Boolean(cfg.tavilyApiKey),
      tavilyKeyMasked: maskApiKey(cfg.tavilyApiKey),
      updatedAt: cfg.updatedAt,
    });
  } catch (err) {
    console.error('Failed to save admin live-config:', err?.message || err);
    return res.status(500).json({ error: 'Yönetici ayarları kaydedilemedi.' });
  }
});

app.post('/api/admin/clear-cache', requireAdmin, async (_req, res) => {
  try {
    const snap = await adminDb.collection('searchCache').limit(200).get();
    if (snap.empty) return res.json({ cleared: 0 });
    const batch = adminDb.batch();
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    return res.json({ cleared: snap.size });
  } catch (err) {
    console.error('Failed to clear searchCache:', err?.message || err);
    return res.status(500).json({ error: 'Önbellek temizlenemedi.' });
  }
});

const LIVE_CACHE_VERSION = 2;

app.post('/api/live-search', async (req, res) => {
  const transactionType = req.body?.transactionType === 'kiralik' ? 'kiralik' : 'satilik';
  const city = String(req.body?.city || '').trim().slice(0, 60);
  const district = String(req.body?.district || '').trim().slice(0, 60);
  const propertyType = String(req.body?.propertyType || 'all').trim().slice(0, 30);
  const rooms = String(req.body?.rooms || 'all').trim().slice(0, 16);
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  const deepScan = Boolean(req.body?.deepScan);

  // Only verified admin can bypass the 6-hour shared cache (protects free quota)
  let forceRefresh = false;
  if (req.body?.forceRefresh) {
    const decoded = await verifyBearerToken(req);
    if (decoded && isAdminUser(decoded)) {
      forceRefresh = true;
    }
  }

  const cfg = await getLiveSearchConfig();
  const providerQueue =
    cfg.primaryProvider === 'serper'
      ? [
          ...(cfg.serperApiKey ? [{ id: 'serper', key: cfg.serperApiKey }] : []),
          ...(cfg.tavilyApiKey ? [{ id: 'tavily', key: cfg.tavilyApiKey }] : []),
        ]
      : [
          ...(cfg.tavilyApiKey ? [{ id: 'tavily', key: cfg.tavilyApiKey }] : []),
          ...(cfg.serperApiKey ? [{ id: 'serper', key: cfg.serperApiKey }] : []),
        ];

  const cacheKey = slugifyTr(
    `${city || 'turkiye'}_${district || 'all'}_${transactionType}_${propertyType}_${rooms}`
  ).slice(0, 120);

  // 1. Check 6-hour Firestore shared search cache first (0 API credits spent!)
  let existingCachedListings = [];
  let hasValidStandardCache = false;
  if (!forceRefresh) {
    try {
      const cacheSnap = await adminDb.collection('searchCache').doc(cacheKey).get();
      if (cacheSnap.exists) {
        const cached = cacheSnap.data();
        const ageMs = Date.now() - Number(cached?.updatedAtMs || 0);
        const isFreshV2 =
          cached?.cacheVersion === LIVE_CACHE_VERSION &&
          ageMs < CACHE_TTL_MS &&
          Array.isArray(cached?.listings) &&
          cached.listings.length > 0;
        if (isFreshV2) {
          existingCachedListings = cached.listings;
          hasValidStandardCache = true;
          if (!deepScan || cached.isDeep === true) {
            return res.json({
              configured: true,
              listings: cached.listings,
              cached: true,
              isDeep: Boolean(cached.isDeep),
              provider: cached.provider || cfg.primaryProvider,
              updatedAt: cached.updatedAt,
            });
          }
        }
      }
    } catch {
      // Proceed to live query if cache read fails
    }
  }

  if (providerQueue.length === 0) {
    return res.json({
      configured: false,
      listings: [],
      cached: false,
      isDeep: false,
      message: 'Canlı çoklu-site taraması henüz etkinleştirilmedi.',
    });
  }

  const ctx = {
    transactionType,
    city: city || 'İstanbul',
    district,
    propertyType,
    rooms,
    lat: Number.isFinite(lat) ? lat : 41.0082,
    lng: Number.isFinite(lng) ? lng : 28.9784,
  };

  let lastErr = null;
  for (const entry of providerQueue) {
    try {
      const runMode = (m) =>
        entry.id === 'tavily'
          ? searchViaTavily(entry.key, ctx, m)
          : searchViaSerper(entry.key, ctx, m);

      let freshListings = [];
      if (deepScan && hasValidStandardCache) {
        // Already have wave 1 cached; only run wave 2 and merge!
        const deepWave = await runMode('deep');
        freshListings = mergeDedupeListings(existingCachedListings, deepWave);
      } else if (deepScan) {
        // Run both waves in parallel and merge!
        const [stdWave, deepWave] = await Promise.all([runMode('standard'), runMode('deep')]);
        freshListings = mergeDedupeListings(stdWave, deepWave);
      } else {
        freshListings = await runMode('standard');
      }

      const updatedAt = new Date().toISOString();
      if (freshListings.length > 0) {
        await adminDb
          .collection('searchCache')
          .doc(cacheKey)
          .set({
            cacheVersion: LIVE_CACHE_VERSION,
            isDeep: deepScan,
            listings: freshListings,
            provider: entry.id,
            updatedAt,
            updatedAtMs: Date.now(),
          })
          .catch(() => {});
      }

      return res.json({
        configured: true,
        listings: freshListings,
        cached: false,
        isDeep: deepScan,
        provider: entry.id,
        updatedAt,
      });
    } catch (err) {
      lastErr = err;
      console.warn(`Live search provider ${entry.id} failed, trying fallback:`, err?.message || err);
    }
  }

  return res.status(502).json({
    configured: true,
    error: lastErr instanceof Error ? lastErr.message : 'Canlı arama sağlayıcısına ulaşılamadı.',
  });
});

app.post('/api/feeds/import', requireAdmin, async (req, res) => {
  const feedUrl = String(req.body?.feedUrl || '').trim();
  if (!isSafePublicHttpsUrl(feedUrl)) {
    return res.status(400).json({
      error: 'Geçerli, herkese açık bir HTTPS XML/RSS emlak besleme adresi girin.',
    });
  }

  try {
    const resp = await fetch(feedUrl, {
      headers: { Accept: 'application/xml, text/xml, application/rss+xml' },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      return res.status(502).json({ error: `XML beslemesi okunamadı (HTTP ${resp.status}).` });
    }
    const xmlText = (await resp.text()).slice(0, 1_500_000);
    const { accepted, rejected } = parseXmlRealEstateFeed(xmlText, req.user.uid);
    if (accepted.length === 0) {
      return res.status(400).json({
        error: 'Bu XML beslemesinde geçerli konut ilanı bulunamadı (ticari/eksik kayıtlar elendi).',
        rejected,
      });
    }

    const col = adminDb.collection('listings');
    const batch = adminDb.batch();
    for (const item of accepted) {
      batch.set(col.doc(), item);
    }
    await batch.commit();
    return res.status(201).json({ imported: accepted.length, rejected });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'XML beslemesi indirilemedi.',
    });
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
  cleanupDemoSeedListings().catch(() => {});
});
