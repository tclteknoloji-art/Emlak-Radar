export type PortalId =
  | 'sahibinden'
  | 'hepsiemlak'
  | 'emlakjet'
  | 'emlak24'
  | 'remax'
  | 'turyap'
  | 'coldwell';
export type TransactionType = 'satilik' | 'kiralik';
export type PropertyType = 'daire' | 'rezidans' | 'mustakil-ev' | 'villa' | 'dubleks';
export type SortOption = 'date_desc' | 'date_asc' | 'price_asc' | 'price_desc' | 'distance_asc';
export type MobileTab = 'kesfet' | 'harita' | 'favoriler' | 'kaynaklar';

export interface Listing {
  id: string;
  title: string;
  portal: PortalId;
  portalLabel: string;
  transactionType: TransactionType;
  propertyType: PropertyType;
  price: number | null;
  currency: 'TRY';
  city: string;
  citySlug: string;
  district: string;
  districtSlug: string;
  neighborhood?: string;
  addressText: string;
  rooms: string;
  areaSqm: number;
  floor?: string;
  buildingAge?: string;
  lat: number;
  lng: number;
  imageUrl?: string;
  sourceUrl: string;
  publishedAt: string;
  snippet?: string;
  isLiveMeta?: boolean;
  isSeed?: boolean;
  ownerId?: string;
  distanceKm?: number;
}

export interface FavoriteDoc {
  id: string;
  ownerId: string;
  listingId: string;
  title: string;
  price: number;
  portal: PortalId;
  transactionType: TransactionType;
  city: string;
  district: string;
  sourceUrl: string;
  createdAt: string;
}

export interface SavedSearchDoc {
  id: string;
  ownerId: string;
  label: string;
  transactionType: TransactionType;
  citySlug: string;
  districtSlug?: string;
  sortBy: SortOption;
  propertyType?: string;
  createdAt: string;
}

export interface TownItem {
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
}

export interface CityItem {
  id: number;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  towns: TownItem[];
}

export interface PortalLink {
  id: PortalId;
  label: string;
  domain: string;
  accent: string;
  badgeBg: string;
  badgeText: string;
  url: string;
  mapUrl?: string;
}
