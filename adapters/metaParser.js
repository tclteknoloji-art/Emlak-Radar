import { isResidentialOnly, slugifyTr } from './portals.js';

export const META_PORTALS = [
  { id: 'sahibinden', label: 'Sahibinden', host: 'sahibinden.com' },
  { id: 'hepsiemlak', label: 'Hepsiemlak', host: 'hepsiemlak.com' },
  { id: 'emlakjet', label: 'Emlakjet', host: 'emlakjet.com' },
  { id: 'remax', label: 'RE/MAX', host: 'remax.com.tr' },
  { id: 'turyap', label: 'Turyap', host: 'turyap.com.tr' },
  { id: 'coldwell', label: 'Coldwell Banker', host: 'cb.com.tr' },
  { id: 'emlak24', label: 'Emlak24', host: 'emlak24.com' },
];

export function detectMetaPortal(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    for (const p of META_PORTALS) {
      if (host === p.host || host.endsWith(`.${p.host}`)) return p;
    }
    if (host.includes('hurriyetemlak.com')) {
      return { id: 'hepsiemlak', label: 'Hepsiemlak', host: 'hepsiemlak.com' };
    }
    return null;
  } catch {
    return null;
  }
}

export function parseTurkishPriceTRY(text = '', transactionType = 'satilik') {
  const str = String(text);
  const minBound = transactionType === 'kiralik' ? 4000 : 500000;
  const maxBound = transactionType === 'kiralik' ? 500000 : 350000000;

  // Match patterns like "4.850.000 TL", "₺ 5.250.000", "28.500 ₺", "4.850.000₺"
  const regexes = [
    /(?:₺|TL)\s*([0-9]{1,3}(?:[.,][0-9]{3})+)/gi,
    /([0-9]{1,3}(?:[.,][0-9]{3})+)\s*(?:TL|₺|Türk\s*Lirası)/gi,
    /([0-9]+(?:[.,][0-9]{1,2})?)\s*(?:milyon|M)\s*(?:TL|₺)/gi,
  ];

  for (let i = 0; i < regexes.length; i++) {
    const re = regexes[i];
    let m;
    while ((m = re.exec(str)) !== null) {
      let val = 0;
      if (i === 2) {
        val = Math.round(parseFloat(m[1].replace(',', '.')) * 1_000_000);
      } else {
        val = Number(m[1].replace(/[.,]/g, ''));
      }
      if (Number.isFinite(val) && val >= minBound && val <= maxBound) {
        return val;
      }
    }
  }
  return null;
}

export function parseRooms(text = '') {
  const m = String(text).match(/\b([1-9]\s*\+\s*[0-2]|stüdyo|1\+0)\b/i);
  if (!m) return 'Daire';
  return m[1].replace(/\s+/g, '');
}

export function parseAreaSqm(text = '') {
  const m = String(text).match(/\b([2-9][0-9]|[1-9][0-9]{2,3})\s*(?:m²|m2|mt²|mt2|metrekare)(?=[\s.,;)/-]|$)/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return n >= 20 && n <= 2000 ? n : 0;
}

export function parseNeighborhood(text = '', fallbackDistrict = '') {
  const m = String(text).match(/([A-ZÇĞİÖŞÜ][a-zçğıöşü]+(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]+){0,2}\s+(?:Mah\.|Mahallesi|Mh\.))/);
  if (m) return m[1];
  return fallbackDistrict ? `${fallbackDistrict}` : 'Merkez';
}

export function parseDateIso(rawDate) {
  if (!rawDate) return new Date().toISOString();
  const s = String(rawDate).trim().toLowerCase();
  const relHour = s.match(/(\d+)\s*(?:hour|hours|saat|sa)/);
  if (relHour) {
    return new Date(Date.now() - Number(relHour[1]) * 3600 * 1000).toISOString();
  }
  const relDay = s.match(/(\d+)\s*(?:day|days|gün)/);
  if (relDay) {
    return new Date(Date.now() - Number(relDay[1]) * 86400 * 1000).toISOString();
  }
  const parsed = Date.parse(rawDate);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  return new Date().toISOString();
}

function deterministicJitter(str, scale = 0.018) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const latOff = (((h >>> 0) % 1000) / 1000 - 0.5) * scale;
  const lngOff = ((((h >>> 10) & 1023) / 1023) - 0.5) * scale;
  return { latOff, lngOff };
}

function pickDefaultPhoto(transactionType, propertyType, index) {
  if (propertyType === 'villa' || propertyType === 'mustakil-ev') return '/images/antalya-villa.jpg';
  if (transactionType === 'kiralik') return '/images/modern-kiralik.jpg';
  const pool = ['/images/istanbul-daire.jpg', '/images/ankara-site.jpg', '/images/izmir-daire.jpg'];
  return pool[index % pool.length];
}

export function normalizeSearchHit(hit, ctx, idx) {
  const portal = detectMetaPortal(hit.url);
  if (!portal) return null;

  const rawTitle = String(hit.title || '').replace(/\s*\|\s*(hepsiemlak|emlakjet|sahibinden|re\/max|turyap|emlak24).*$/i, '').trim();
  const snippet = String(hit.snippet || hit.content || '').trim();
  const combined = `${rawTitle} ${snippet}`;

  if (!rawTitle || rawTitle.length < 6) return null;

  const propType =
    ctx.propertyType && ctx.propertyType !== 'all'
      ? ctx.propertyType
      : /villa/i.test(combined)
      ? 'villa'
      : /müstakil/i.test(combined)
      ? 'mustakil-ev'
      : /dubleks/i.test(combined)
      ? 'dubleks'
      : /rezidans|residence/i.test(combined)
      ? 'rezidans'
      : 'daire';

  if (!isResidentialOnly(combined, propType)) return null;

  const price = parseTurkishPriceTRY(combined, ctx.transactionType);
  const rooms = parseRooms(combined);
  const areaSqm = parseAreaSqm(combined);
  const neighborhood = parseNeighborhood(combined, ctx.district || ctx.city);
  const { latOff, lngOff } = deterministicJitter(hit.url);
  const baseLat = Number.isFinite(ctx.lat) ? ctx.lat : 41.0082;
  const baseLng = Number.isFinite(ctx.lng) ? ctx.lng : 28.9784;

  const img =
    typeof hit.imageUrl === 'string' && hit.imageUrl.startsWith('https://')
      ? hit.imageUrl.slice(0, 400)
      : pickDefaultPhoto(ctx.transactionType, propType, idx);

  const addrParts = [neighborhood, ctx.district, ctx.city].filter(Boolean);
  const uniqueAddr = [...new Set(addrParts)].join(', ');

  return {
    id: `live_${slugifyTr(portal.id)}_${Math.abs(
      hit.url.split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0)
    )}`,
    title: rawTitle.slice(0, 180),
    portal: portal.id,
    portalLabel: portal.label,
    transactionType: ctx.transactionType,
    propertyType: propType,
    price,
    currency: 'TRY',
    city: ctx.city || 'Türkiye',
    citySlug: slugifyTr(ctx.city || 'turkiye'),
    district: ctx.district || '',
    districtSlug: slugifyTr(ctx.district || ''),
    neighborhood,
    addressText: uniqueAddr || 'Türkiye',
    rooms,
    areaSqm,
    floor: '',
    buildingAge: '',
    lat: Number((baseLat + latOff).toFixed(6)),
    lng: Number((baseLng + lngOff).toFixed(6)),
    imageUrl: img,
    sourceUrl: hit.url.slice(0, 600),
    publishedAt: parseDateIso(hit.date),
    snippet: snippet.slice(0, 220),
    isLiveMeta: true,
  };
}

export function canonicalizeUrlKey(rawUrl = '') {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^(?:www\.|m\.)/, '');
    const pathname = u.pathname.replace(/\/+$/, '').toLowerCase();
    return `${host}${pathname}`;
  } catch {
    return String(rawUrl).trim().toLowerCase();
  }
}

export function isLikelyIndividualListing(url = '') {
  const lower = String(url).toLowerCase();
  return (
    /\/ilan\//.test(lower) ||
    /\/detay/.test(lower) ||
    /\/portfoy\//.test(lower) ||
    /-\d{6,}(?:\/|$|\?)/.test(lower) ||
    /\/\d{6,}(?:\/|$|\?)/.test(lower)
  );
}

export function mergeDedupeListings(existing = [], incoming = []) {
  const byKey = new Map();
  for (const item of existing) {
    if (!item?.sourceUrl) continue;
    byKey.set(canonicalizeUrlKey(item.sourceUrl), item);
  }
  for (const item of incoming) {
    if (!item?.sourceUrl) continue;
    const key = canonicalizeUrlKey(item.sourceUrl);
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  }
  const merged = Array.from(byKey.values());
  // Prioritize individual listing pages over generic portal category pages
  merged.sort((a, b) => {
    const aInd = isLikelyIndividualListing(a.sourceUrl) ? 1 : 0;
    const bInd = isLikelyIndividualListing(b.sourceUrl) ? 1 : 0;
    if (aInd !== bInd) return bInd - aInd;
    const aPrice = typeof a.price === 'number' && a.price > 0 ? 1 : 0;
    const bPrice = typeof b.price === 'number' && b.price > 0 ? 1 : 0;
    return bPrice - aPrice;
  });
  return merged;
}

function buildSearchTerms(ctx) {
  const txWord = ctx.transactionType === 'kiralik' ? 'kiralık' : 'satılık';
  const typeWord =
    ctx.propertyType === 'villa'
      ? 'villa'
      : ctx.propertyType === 'mustakil-ev'
      ? 'müstakil ev'
      : ctx.propertyType === 'rezidans'
      ? 'rezidans'
      : ctx.propertyType === 'dubleks'
      ? 'dubleks'
      : 'daire';
  const roomWord = ctx.rooms && ctx.rooms !== 'all' ? ` ${ctx.rooms}` : '';
  const loc = [ctx.city, ctx.district].filter(Boolean).join(' ');
  return { txWord, typeWord, roomWord, loc };
}

export async function searchViaSerper(apiKey, ctx, mode = 'standard') {
  const { txWord, typeWord, roomWord, loc } = buildSearchTerms(ctx);

  const standardSpecs = [
    { q: `site:sahibinden.com ${loc} ${txWord} ${typeWord}${roomWord} TL`, page: 1 },
    { q: `site:hepsiemlak.com ${loc} ${txWord} ${typeWord}${roomWord} TL`, page: 1 },
    { q: `site:emlakjet.com ${loc} ${txWord} ${typeWord}${roomWord} TL`, page: 1 },
    {
      q: `(site:remax.com.tr OR site:turyap.com.tr OR site:cb.com.tr OR site:emlak24.com) ${loc} ${txWord} ${typeWord}${roomWord} TL`,
      page: 1,
    },
  ];

  const deepSpecs = [
    { q: `site:emlakjet.com ${loc} ${txWord} ${typeWord}${roomWord} TL`, page: 2 },
    { q: `site:hepsiemlak.com ${loc} ${txWord} ${typeWord}${roomWord} TL`, page: 2 },
    { q: `site:sahibinden.com ${loc} ${txWord} ${typeWord}${roomWord} TL`, page: 2 },
    {
      q: `(site:emlakjet.com OR site:hepsiemlak.com OR site:sahibinden.com) ${loc} ${txWord} ${typeWord} 2+1 3+1 site içi TL`,
      page: 1,
    },
  ];

  const specs = mode === 'deep' ? deepSpecs : standardSpecs;

  const settled = await Promise.allSettled(
    specs.map(async (spec) => {
      const resp = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'X-API-KEY': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: spec.q,
          gl: 'tr',
          hl: 'tr',
          num: 20,
          page: spec.page,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.message || `Serper API hatası (${resp.status})`);
      }
      return Array.isArray(data?.organic) ? data.organic : [];
    })
  );

  const succeeded = settled.filter((r) => r.status === 'fulfilled');
  if (succeeded.length === 0) {
    const firstErr = settled.find((r) => r.status === 'rejected');
    throw firstErr?.reason || new Error('Serper API isteği başarısız oldu.');
  }

  const mergedRows = succeeded.flatMap((r) => r.value);
  const normalized = [];
  for (let i = 0; i < mergedRows.length; i++) {
    const row = mergedRows[i];
    if (!row?.link) continue;
    const item = normalizeSearchHit(
      {
        url: row.link,
        title: row.title,
        snippet: row.snippet,
        date: row.date,
        imageUrl: row.imageUrl || row.thumbnailUrl,
      },
      ctx,
      i
    );
    if (item) normalized.push(item);
  }

  return mergeDedupeListings([], normalized);
}

export async function searchViaTavily(apiKey, ctx, mode = 'standard') {
  const { txWord, typeWord, roomWord, loc } = buildSearchTerms(ctx);
  const allMajor = ['emlakjet.com', 'hepsiemlak.com', 'sahibinden.com'];
  const agencies = ['remax.com.tr', 'turyap.com.tr', 'cb.com.tr', 'emlak24.com'];

  const standardSpecs = [
    {
      query: `${loc} ${txWord} ${typeWord}${roomWord} ilan TL`,
      include_domains: ['emlakjet.com'],
    },
    {
      query: `${loc} ${txWord} ${typeWord}${roomWord} TL`,
      include_domains: ['hepsiemlak.com'],
    },
    {
      query: `${loc} ${txWord} ${typeWord}${roomWord} ilan TL`,
      include_domains: ['sahibinden.com'],
    },
    {
      query: `${loc} ${txWord} ${typeWord}${roomWord} TL`,
      include_domains: agencies,
    },
    {
      query:
        ctx.rooms && ctx.rooms !== 'all'
          ? `${loc} ${txWord} ${typeWord} ${ctx.rooms} site içi balkonlu TL`
          : `${loc} ${txWord} ${typeWord} 2+1 3+1 ilan TL`,
      include_domains: allMajor,
    },
  ];

  const deepSpecs =
    ctx.rooms && ctx.rooms !== 'all'
      ? [
          {
            query: `${loc} ${txWord} ${typeWord} ${ctx.rooms} yeni bina asansörlü TL`,
            include_domains: ['emlakjet.com'],
          },
          {
            query: `${loc} ${txWord} ${typeWord} ${ctx.rooms} krediye uygun TL`,
            include_domains: ['hepsiemlak.com'],
          },
          {
            query: `${loc} ${txWord} ${typeWord} ${ctx.rooms} sahibinden TL`,
            include_domains: ['sahibinden.com'],
          },
          {
            query: `${loc} ${txWord} ${typeWord} ${ctx.rooms} metro metrobüs yakın TL`,
            include_domains: [...allMajor, ...agencies],
          },
          {
            query: `${loc} ${txWord} ${typeWord} ${ctx.rooms} fırsat acil TL`,
            include_domains: [...allMajor, ...agencies],
          },
        ]
      : [
          {
            query: `${loc} ${txWord} ${typeWord} 1+1 ilan TL`,
            include_domains: allMajor,
          },
          {
            query: `${loc} ${txWord} ${typeWord} 2+1 ilan TL`,
            include_domains: allMajor,
          },
          {
            query: `${loc} ${txWord} ${typeWord} 3+1 ilan TL`,
            include_domains: allMajor,
          },
          {
            query: `${loc} ${txWord} ${typeWord} 4+1 dubleks ilan TL`,
            include_domains: allMajor,
          },
          {
            query: `${loc} ${txWord} ${typeWord} sıfır site içi yeni bina TL`,
            include_domains: [...allMajor, ...agencies],
          },
        ];

  const specs = mode === 'deep' ? deepSpecs : standardSpecs;

  const settled = await Promise.allSettled(
    specs.map(async (spec) => {
      const resp = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          query: spec.query,
          max_results: 20,
          search_depth: 'basic',
          include_domains: spec.include_domains,
        }),
        signal: AbortSignal.timeout(14000),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.detail?.error || data?.error || `Tavily API hatası (${resp.status})`);
      }
      return Array.isArray(data?.results) ? data.results : [];
    })
  );

  const succeeded = settled.filter((r) => r.status === 'fulfilled');
  if (succeeded.length === 0) {
    const firstErr = settled.find((r) => r.status === 'rejected');
    throw firstErr?.reason || new Error('Tavily API isteği başarısız oldu.');
  }

  const mergedRows = succeeded.flatMap((r) => r.value);
  const normalized = [];
  for (let i = 0; i < mergedRows.length; i++) {
    const row = mergedRows[i];
    if (!row?.url) continue;
    const item = normalizeSearchHit(
      {
        url: row.url,
        title: row.title,
        content: row.content,
        date: row.published_date,
      },
      ctx,
      i
    );
    if (item) normalized.push(item);
  }

  return mergeDedupeListings([], normalized);
}

function readXmlTag(block, tagNames) {
  for (const tag of tagNames) {
    const re = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i');
    const m = block.match(re);
    if (m && m[1]?.trim()) return m[1].trim();
  }
  return '';
}

export function parseXmlRealEstateFeed(xmlText, ownerId) {
  const blocks = xmlText.match(/<(?:item|ad|listing|ilan)\b[\s\S]*?<\/(?:item|ad|listing|ilan)>/gi) || [];
  const accepted = [];
  let rejected = 0;

  for (const block of blocks.slice(0, 60)) {
    const title = readXmlTag(block, ['title', 'baslik', 'name']);
    const url = readXmlTag(block, ['url', 'link', 'ilan_url']);
    const desc = readXmlTag(block, ['description', 'content', 'aciklama']);
    const priceStr = readXmlTag(block, ['price', 'fiyat']);
    const city = readXmlTag(block, ['city', 'il', 'sehir']) || 'İstanbul';
    const district = readXmlTag(block, ['district', 'ilce', 'region']) || 'Merkez';
    const rooms = readXmlTag(block, ['rooms', 'oda', 'oda_sayisi']) || parseRooms(`${title} ${desc}`);
    const areaRaw = readXmlTag(block, ['floor_area', 'area', 'metrekare', 'm2']);
    const typeRaw = readXmlTag(block, ['property_type', 'type', 'emlak_tipi']) || 'daire';
    const txRaw = readXmlTag(block, ['transaction_type', 'purpose', 'islem_tipi']) || `${title} ${desc}`;
    const lat = Number(readXmlTag(block, ['latitude', 'lat']) || 41.0082);
    const lng = Number(readXmlTag(block, ['longitude', 'lng', 'lon']) || 28.9784);
    const imageUrl = readXmlTag(block, ['picture_url', 'image', 'photo', 'resim']);

    const tx = /kiral/i.test(txRaw) ? 'kiralik' : 'satilik';
    const price = Number(String(priceStr).replace(/[^\d]/g, '')) || parseTurkishPriceTRY(`${title} ${desc}`, tx);
    const portal = detectMetaPortal(url) || { id: 'emlak24', label: 'XML Besleme' };

    if (!title || !url || !url.startsWith('https://') || !price || !isResidentialOnly(`${title} ${typeRaw}`, typeRaw)) {
      rejected += 1;
      continue;
    }

    accepted.push({
      title: title.slice(0, 180),
      portal: ['sahibinden', 'hepsiemlak', 'emlakjet', 'emlak24'].includes(portal.id) ? portal.id : 'emlak24',
      portalLabel: portal.label,
      transactionType: tx,
      propertyType: 'daire',
      price,
      currency: 'TRY',
      city: city.slice(0, 60),
      citySlug: slugifyTr(city),
      district: district.slice(0, 60),
      districtSlug: slugifyTr(district),
      neighborhood: district.slice(0, 100),
      addressText: `${district}, ${city}`.slice(0, 200),
      rooms: String(rooms).slice(0, 20),
      areaSqm: Math.min(Math.max(Number(String(areaRaw).replace(/[^\d]/g, '')) || parseAreaSqm(desc) || 100, 20), 2500),
      floor: '',
      buildingAge: '',
      lat: Number.isFinite(lat) && lat >= 35 && lat <= 43 ? lat : 41.0082,
      lng: Number.isFinite(lng) && lng >= 25 && lng <= 46 ? lng : 28.9784,
      imageUrl: imageUrl.startsWith('https://') ? imageUrl.slice(0, 400) : '/images/istanbul-daire.jpg',
      sourceUrl: url.slice(0, 600),
      publishedAt: new Date().toISOString(),
      isSeed: false,
      ownerId,
    });
  }

  return { accepted, rejected };
}
