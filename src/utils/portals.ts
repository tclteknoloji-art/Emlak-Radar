import type { PortalId, PortalLink, PropertyType, SortOption, TransactionType } from '../types';

export const PORTAL_META: Record<
  PortalId,
  { id: PortalId; label: string; domain: string; accent: string; badgeBg: string; badgeText: string }
> = {
  sahibinden: {
    id: 'sahibinden',
    label: 'Sahibinden',
    domain: 'sahibinden.com',
    accent: '#CA8A04',
    badgeBg: '#FEF9C3',
    badgeText: '#854D0E',
  },
  hepsiemlak: {
    id: 'hepsiemlak',
    label: 'Hepsiemlak',
    domain: 'hepsiemlak.com',
    accent: '#DC2626',
    badgeBg: '#FEE2E2',
    badgeText: '#991B1B',
  },
  emlakjet: {
    id: 'emlakjet',
    label: 'Emlakjet',
    domain: 'emlakjet.com',
    accent: '#16A34A',
    badgeBg: '#DCFCE7',
    badgeText: '#166534',
  },
  emlak24: {
    id: 'emlak24',
    label: 'Emlak24',
    domain: 'emlak24.com',
    accent: '#2563EB',
    badgeBg: '#DBEAFE',
    badgeText: '#1E40AF',
  },
  remax: {
    id: 'remax',
    label: 'RE/MAX',
    domain: 'remax.com.tr',
    accent: '#1D4ED8',
    badgeBg: '#EFF6FF',
    badgeText: '#1E3A8A',
  },
  turyap: {
    id: 'turyap',
    label: 'Turyap',
    domain: 'turyap.com.tr',
    accent: '#B45309',
    badgeBg: '#FEF3C7',
    badgeText: '#78350F',
  },
  coldwell: {
    id: 'coldwell',
    label: 'Coldwell Banker',
    domain: 'cb.com.tr',
    accent: '#0369A1',
    badgeBg: '#E0F2FE',
    badgeText: '#0C4A6E',
  },
};

export const PROPERTY_TYPE_OPTIONS: { value: 'all' | PropertyType; label: string }[] = [
  { value: 'all', label: 'Tüm Konutlar' },
  { value: 'daire', label: 'Daire' },
  { value: 'rezidans', label: 'Rezidans' },
  { value: 'mustakil-ev', label: 'Müstakil Ev' },
  { value: 'villa', label: 'Villa' },
  { value: 'dubleks', label: 'Dubleks' },
];

export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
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
  'ofis',
  'büro',
  'plaza',
  'mağaza',
  'fabrika',
  'atölye',
  'arsa',
  'tarla',
  'ticari',
  'devren',
];

export function slugifyTr(value = ''): string {
  return value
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

export function isTitleResidential(title: string): boolean {
  const lower = title.toLocaleLowerCase('tr-TR');
  return !COMMERCIAL_BLOCKLIST.some((term) => lower.includes(term));
}

export function detectPortalFromUrlClient(rawUrl: string): PortalId | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('sahibinden.com')) return 'sahibinden';
    if (host.includes('hepsiemlak.com') || host.includes('hurriyetemlak.com')) return 'hepsiemlak';
    if (host.includes('emlakjet.com')) return 'emlakjet';
    if (host.includes('emlak24.com')) return 'emlak24';
    return null;
  } catch {
    return null;
  }
}

export const ROOM_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'Tüm Odalar' },
  { value: '1+1', label: '1+1' },
  { value: '2+1', label: '2+1' },
  { value: '3+1', label: '3+1' },
  { value: '4+1', label: '4+1' },
];

export function buildPortalLinks(params: {
  transactionType: TransactionType;
  citySlug: string;
  districtSlug: string;
  propertyType: 'all' | PropertyType;
  sortBy: SortOption;
  rooms?: string;
}): PortalLink[] {
  const tx = params.transactionType;
  const city = slugifyTr(params.citySlug);
  const district = slugifyTr(params.districtSlug);
  const rooms = params.rooms && params.rooms !== 'all' ? params.rooms : '';

  const shSort: Record<SortOption, string> = {
    date_desc: 'date_desc',
    date_asc: 'date_asc',
    price_asc: 'price_asc',
    price_desc: 'price_desc',
    distance_asc: 'date_desc',
  };
  const shCategory =
    params.propertyType === 'villa'
      ? `${tx}-villa`
      : params.propertyType === 'mustakil-ev'
      ? `${tx}-mustakil-ev`
      : params.propertyType === 'rezidans'
      ? `${tx}-rezidans`
      : `${tx}-daire`;
  const shLoc = city ? (district ? `/${city}-${district}` : `/${city}`) : '';

  const heCategoryBase =
    params.propertyType === 'villa'
      ? 'villa'
      : params.propertyType === 'mustakil-ev'
      ? 'mustakil-ev'
      : 'daire';
  const heCategory =
    heCategoryBase === 'daire' && rooms
      ? `daire-${rooms.replace('+', '-')}`
      : heCategoryBase;
  const heSort: Record<SortOption, string> = {
    date_desc: 'sortField=UPDATED_DATE&sortDirection=DESC',
    date_asc: 'sortField=UPDATED_DATE&sortDirection=ASC',
    price_asc: 'sortField=PRICE&sortDirection=ASC',
    price_desc: 'sortField=PRICE&sortDirection=DESC',
    distance_asc: 'sortField=UPDATED_DATE&sortDirection=DESC',
  };
  const heLoc = city
    ? district
      ? district === 'merkez'
        ? `${city}-merkez-${tx}`
        : `${district}-${tx}`
      : `${city}-${tx}`
    : tx;

  const ejCategory =
    params.propertyType === 'villa'
      ? `${tx}-villa`
      : params.propertyType === 'mustakil-ev'
      ? `${tx}-mustakil-ev`
      : `${tx}-daire`;
  const ejLoc = city ? (district ? `/${city}-${district}` : `/${city}`) : '';
  const ejSort: Record<SortOption, string> = {
    date_desc: 'siralama=4',
    date_asc: 'siralama=3',
    price_asc: 'siralama=1',
    price_desc: 'siralama=2',
    distance_asc: 'siralama=4',
  };

  const e24Params = new URLSearchParams({
    kind: 'residential',
    deal: tx === 'kiralik' ? 'rent' : 'sale',
  });
  if (city) e24Params.set('city', city);
  if (district) e24Params.set('district', district);

  return [
    {
      ...PORTAL_META.sahibinden,
      url: `https://www.sahibinden.com/${shCategory}${shLoc}?sorting=${shSort[params.sortBy]}`,
      mapUrl: `https://www.sahibinden.com/haritada-ara/${shCategory}${shLoc}`,
    },
    {
      ...PORTAL_META.hepsiemlak,
      url: `https://www.hepsiemlak.com/${heLoc}/${heCategory}?${heSort[params.sortBy]}`,
    },
    {
      ...PORTAL_META.emlakjet,
      url: `https://www.emlakjet.com/${ejCategory}${ejLoc}/?${ejSort[params.sortBy]}`,
      mapUrl: `https://www.emlakjet.com/harita/${ejCategory}${ejLoc}/`,
    },
    {
      ...PORTAL_META.emlak24,
      url: `https://emlak24.com/tr/listings?${e24Params.toString()}`,
    },
  ];
}

export function formatPriceTRY(price: number | null, transactionType: TransactionType): string {
  if (price === null || !Number.isFinite(price) || price <= 0) {
    return 'Fiyat sitede';
  }
  const formatted = new Intl.NumberFormat('tr-TR', {
    maximumFractionDigits: 0,
  }).format(price);
  return transactionType === 'kiralik' ? `${formatted} ₺/ay` : `${formatted} ₺`;
}

export function formatShortPricePin(price: number | null): string {
  if (price === null || !Number.isFinite(price) || price <= 0) {
    return 'İlan';
  }
  if (price >= 1_000_000) {
    const m = price / 1_000_000;
    return `${m >= 10 ? m.toFixed(1) : m.toFixed(2).replace(/\.00$/, '')}M ₺`;
  }
  if (price >= 1_000) {
    return `${Math.round(price / 1_000)}B ₺`;
  }
  return `${price} ₺`;
}

export function formatRelativeDateTr(isoString: string): string {
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return '';
  const diffHours = Math.max(0, Math.floor((Date.now() - ts) / 3600000));
  if (diffHours < 1) return 'Az önce';
  if (diffHours < 24) return `${diffHours} sa önce`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Dün';
  if (diffDays <= 7) return `${diffDays} gün önce`;
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(ts));
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function normalizeSearchTr(value = ''): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .trim();
}

export function findNearestTurkishLocation<
  TCity extends {
    name: string;
    slug: string;
    latitude: number;
    longitude: number;
    towns: { name: string; slug: string; latitude: number; longitude: number }[];
  }
>(
  lat: number,
  lng: number,
  cities: TCity[]
): { city: TCity; town: TCity['towns'][number]; distanceKm: number } | null {
  let best: { city: TCity; town: TCity['towns'][number]; distanceKm: number } | null = null;
  for (const city of cities) {
    for (const town of city.towns) {
      const d = haversineKm(lat, lng, town.latitude, town.longitude);
      if (!best || d < best.distanceKm) {
        best = { city, town, distanceKm: d };
      }
    }
  }
  return best;
}
