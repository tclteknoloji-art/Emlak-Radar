export const PORTALS = {
  sahibinden: {
    id: 'sahibinden',
    label: 'Sahibinden',
    domain: 'sahibinden.com',
    accent: '#EAB308',
    badgeBg: '#FEF9C3',
    badgeText: '#854D0E',
    allowedHosts: ['sahibinden.com', 'www.sahibinden.com', 'm.sahibinden.com'],
  },
  hepsiemlak: {
    id: 'hepsiemlak',
    label: 'Hepsiemlak',
    domain: 'hepsiemlak.com',
    accent: '#DC2626',
    badgeBg: '#FEE2E2',
    badgeText: '#991B1B',
    allowedHosts: ['hepsiemlak.com', 'www.hepsiemlak.com', 'hurriyetemlak.com', 'www.hurriyetemlak.com'],
  },
  emlakjet: {
    id: 'emlakjet',
    label: 'Emlakjet',
    domain: 'emlakjet.com',
    accent: '#16A34A',
    badgeBg: '#DCFCE7',
    badgeText: '#166534',
    allowedHosts: ['emlakjet.com', 'www.emlakjet.com'],
  },
  emlak24: {
    id: 'emlak24',
    label: 'Emlak24',
    domain: 'emlak24.com',
    accent: '#2563EB',
    badgeBg: '#DBEAFE',
    badgeText: '#1E40AF',
    allowedHosts: ['emlak24.com', 'www.emlak24.com'],
  },
};

export const ALLOWED_PROPERTY_TYPES = new Set([
  'daire',
  'rezidans',
  'mustakil-ev',
  'villa',
  'dubleks',
]);

export const PROPERTY_TYPE_LABELS = {
  daire: 'Daire',
  rezidans: 'Rezidans',
  'mustakil-ev': 'Müstakil Ev',
  villa: 'Villa',
  dubleks: 'Dubleks',
};

const COMMERCIAL_BLOCKLIST = [
  'dukkan',
  'dükkan',
  'depo',
  'isyeri',
  'işyeri',
  'is yeri',
  'iş yeri',
  'ofis',
  'buro',
  'büro',
  'plaza',
  'magaza',
  'mağaza',
  'fabrika',
  'atolye',
  'atölye',
  'antrepo',
  'arsa',
  'tarla',
  'sanayi',
  'ticari',
  'devren',
  'komple bina',
  'otel',
  'pansiyon',
];

export function slugifyTr(value = '') {
  return String(value)
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isResidentialOnly(title = '', propertyType = 'daire') {
  const cleanType = slugifyTr(propertyType);
  if (!ALLOWED_PROPERTY_TYPES.has(cleanType)) return false;
  const hay = `${title} ${propertyType}`.toLocaleLowerCase('tr-TR');
  return !COMMERCIAL_BLOCKLIST.some((word) => hay.includes(word));
}

export function detectPortalFromUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    for (const portal of Object.values(PORTALS)) {
      if (portal.allowedHosts.includes(host)) return portal;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildPortalSearchUrls({
  transactionType = 'satilik',
  citySlug = '',
  districtSlug = '',
  propertyType = 'all',
  sortBy = 'date_desc',
  rooms = 'all',
} = {}) {
  const tx = transactionType === 'kiralik' ? 'kiralik' : 'satilik';
  const city = slugifyTr(citySlug);
  const district = slugifyTr(districtSlug);
  const cleanRooms = rooms && rooms !== 'all' ? String(rooms).trim() : '';

  const shSortMap = {
    date_desc: 'date_desc',
    date_asc: 'date_asc',
    price_asc: 'price_asc',
    price_desc: 'price_desc',
    distance_asc: 'date_desc',
  };
  const shCategory =
    propertyType === 'villa'
      ? `${tx}-villa`
      : propertyType === 'mustakil-ev'
      ? `${tx}-mustakil-ev`
      : propertyType === 'rezidans'
      ? `${tx}-rezidans`
      : `${tx}-daire`;
  const shLoc = city ? (district ? `/${city}-${district}` : `/${city}`) : '';
  const sahibindenUrl = `https://www.sahibinden.com/${shCategory}${shLoc}?sorting=${shSortMap[sortBy] || 'date_desc'}`;
  const sahibindenMapUrl = `https://www.sahibinden.com/haritada-ara/${shCategory}${shLoc}`;

  const heCategoryBase =
    propertyType === 'villa'
      ? 'villa'
      : propertyType === 'mustakil-ev'
      ? 'mustakil-ev'
      : 'daire';
  const heCategory =
    heCategoryBase === 'daire' && cleanRooms
      ? `daire-${cleanRooms.replace('+', '-')}`
      : heCategoryBase;
  const heSortMap = {
    date_desc: 'sortField=UPDATED_DATE&sortDirection=DESC',
    date_asc: 'sortField=UPDATED_DATE&sortDirection=ASC',
    price_asc: 'sortField=PRICE&sortDirection=ASC',
    price_desc: 'sortField=PRICE&sortDirection=DESC',
    distance_asc: 'sortField=UPDATED_DATE&sortDirection=DESC',
  };
  const heLocPrefix = city
    ? district
      ? district === 'merkez'
        ? `${city}-merkez-${tx}`
        : `${district}-${tx}`
      : `${city}-${tx}`
    : tx;
  const hepsiemlakUrl = `https://www.hepsiemlak.com/${heLocPrefix}/${heCategory}?${heSortMap[sortBy] || heSortMap.date_desc}`;

  const ejCategory =
    propertyType === 'villa'
      ? `${tx}-villa`
      : propertyType === 'mustakil-ev'
      ? `${tx}-mustakil-ev`
      : `${tx}-daire`;
  const ejLoc = city ? (district ? `/${city}-${district}` : `/${city}`) : '';
  const ejSortMap = {
    date_desc: 'siralama=4',
    date_asc: 'siralama=3',
    price_asc: 'siralama=1',
    price_desc: 'siralama=2',
    distance_asc: 'siralama=4',
  };
  const emlakjetUrl = `https://www.emlakjet.com/${ejCategory}${ejLoc}/?${ejSortMap[sortBy] || ejSortMap.date_desc}`;
  const emlakjetMapUrl = `https://www.emlakjet.com/harita/${ejCategory}${ejLoc}/`;

  const e24Params = new URLSearchParams({
    kind: 'residential',
    deal: tx === 'kiralik' ? 'rent' : 'sale',
  });
  if (city) e24Params.set('city', city);
  if (district) e24Params.set('district', district);
  const emlak24Url = `https://emlak24.com/tr/listings?${e24Params.toString()}`;

  return [
    { ...PORTALS.sahibinden, url: sahibindenUrl, mapUrl: sahibindenMapUrl },
    { ...PORTALS.hepsiemlak, url: hepsiemlakUrl },
    { ...PORTALS.emlakjet, url: emlakjetUrl, mapUrl: emlakjetMapUrl },
    { ...PORTALS.emlak24, url: emlak24Url },
  ];
}

export function normalizeExternalItem(raw, fallbackOwnerId = 'system-connector') {
  const portal = PORTALS[raw?.portal] || detectPortalFromUrl(raw?.sourceUrl);
  if (!portal) return null;

  const title = String(raw?.title || '').trim().slice(0, 180);
  const propertyType = ALLOWED_PROPERTY_TYPES.has(slugifyTr(raw?.propertyType))
    ? slugifyTr(raw?.propertyType)
    : 'daire';

  if (!title || !isResidentialOnly(title, propertyType)) {
    return null;
  }

  const transactionType = raw?.transactionType === 'kiralik' ? 'kiralik' : 'satilik';
  const price = Number(raw?.price);
  const areaSqm = Number(raw?.areaSqm || raw?.area || 100);
  const lat = Number(raw?.lat);
  const lng = Number(raw?.lng);

  if (!Number.isFinite(price) || price <= 0 || price > 500000000) return null;
  if (!Number.isFinite(lat) || lat < 35 || lat > 43 || !Number.isFinite(lng) || lng < 25 || lng > 46) return null;

  const city = String(raw?.city || 'İstanbul').trim().slice(0, 60);
  const district = String(raw?.district || 'Kadıköy').trim().slice(0, 60);
  const neighborhood = String(raw?.neighborhood || 'Merkez Mah.').trim().slice(0, 100);
  const addressText = String(raw?.addressText || `${neighborhood}, ${district}, ${city}`).trim().slice(0, 200);
  const rooms = String(raw?.rooms || '2+1').trim().slice(0, 20);
  const floor = String(raw?.floor || '3. Kat').trim().slice(0, 30);
  const buildingAge = String(raw?.buildingAge || '5-10 Yıl').trim().slice(0, 30);
  const imageUrl =
    typeof raw?.imageUrl === 'string' && (raw.imageUrl.startsWith('/images/') || raw.imageUrl.startsWith('https://'))
      ? raw.imageUrl.slice(0, 400)
      : '/images/istanbul-daire.jpg';

  const sourceUrl = String(raw?.sourceUrl || '').trim().slice(0, 600);
  if (!detectPortalFromUrl(sourceUrl)) return null;

  const publishedAt =
    typeof raw?.publishedAt === 'string' && !Number.isNaN(Date.parse(raw.publishedAt))
      ? new Date(raw.publishedAt).toISOString()
      : new Date().toISOString();

  return {
    title,
    portal: portal.id,
    portalLabel: portal.label,
    transactionType,
    propertyType,
    price: Math.round(price),
    currency: 'TRY',
    city,
    citySlug: slugifyTr(city),
    district,
    districtSlug: slugifyTr(district),
    neighborhood,
    addressText,
    rooms,
    areaSqm: Math.min(Math.max(Math.round(areaSqm), 20), 2500),
    floor,
    buildingAge,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    imageUrl,
    sourceUrl,
    publishedAt,
    isSeed: Boolean(raw?.isSeed),
    ownerId: String(raw?.ownerId || fallbackOwnerId).slice(0, 128),
  };
}
