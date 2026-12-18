import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bookmark,
  ChevronDown,
  Clock,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  Heart,
  LayoutGrid,
  List,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Plus,
  Radar,
  RefreshCw,
  Scale,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react';
import turkeyCitiesRaw from './data/turkeyCities.json';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import type {
  CityItem,
  FavoriteDoc,
  Listing,
  MobileTab,
  PortalId,
  PropertyType,
  SavedSearchDoc,
  SortOption,
  TownItem,
  TransactionType,
} from './types';
import {
  buildPortalLinks,
  findNearestTurkishLocation,
  formatPriceTRY,
  haversineKm,
  PORTAL_META,
  PROPERTY_TYPE_OPTIONS,
  ROOM_OPTIONS,
} from './utils/portals';
import { computeMarketStats, getDealInfo } from './utils/marketStats';
import { ListingCard, type ListingViewMode } from './components/ListingCard';
import { RadarMap } from './components/RadarMap';
import { AddListingModal } from './components/AddListingModal';
import { InstallAppSection } from './components/InstallAppSection';
import { LocationPickerModal } from './components/LocationPickerModal';
import { LiveSourceModal } from './components/LiveSourceModal';
import { CompareModal } from './components/CompareModal';
import { MortgageModal } from './components/MortgageModal';

const TURKEY_CITIES = turkeyCitiesRaw as CityItem[];
const DEFAULT_CENTER = { lat: 40.9854, lng: 29.0279 }; // Kadıköy, İstanbul
const STORAGE_VIEW_MODE = 'emlak_radar_view_mode';
const STORAGE_RECENT_SEARCHES = 'emlak_radar_recent_searches';

interface RecentSearchItem {
  key: string;
  citySlug: string;
  districtSlug: string;
  transactionType: TransactionType;
  label: string;
}

const BUDGET_PRESETS: Record<TransactionType, { label: string; max: number | null }[]> = {
  satilik: [
    { label: 'Tüm Fiyatlar', max: null },
    { label: '≤ 3M ₺', max: 3_000_000 },
    { label: '≤ 5M ₺', max: 5_000_000 },
    { label: '≤ 8M ₺', max: 8_000_000 },
    { label: '≤ 12M ₺', max: 12_000_000 },
  ],
  kiralik: [
    { label: 'Tüm Kiralar', max: null },
    { label: '≤ 20B ₺', max: 20_000 },
    { label: '≤ 30B ₺', max: 30_000 },
    { label: '≤ 45B ₺', max: 45_000 },
    { label: '≤ 60B ₺', max: 60_000 },
  ],
};

const MIN_AREA_OPTIONS = [
  { label: 'Tüm m²', value: 0 },
  { label: '70+ m²', value: 70 },
  { label: '100+ m²', value: 100 },
  { label: '130+ m²', value: 130 },
  { label: '160+ m²', value: 160 },
];

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authNotice, setAuthNotice] = useState<{ message: string; standaloneUrl?: string } | null>(
    null
  );

  // Domain Data from Firestore + Live Multi-Portal Results
  const [listings, setListings] = useState<Listing[]>([]);
  const [liveListings, setLiveListings] = useState<Listing[]>([]);
  const [scanningLive, setScanningLive] = useState(false);
  const [liveMetaInfo, setLiveMetaInfo] = useState<{
    cached: boolean;
    isDeep: boolean;
    provider: string;
    count: number;
  } | null>(null);
  const [deepScanning, setDeepScanning] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [serverLiveConfigured, setServerLiveConfigured] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showLiveSourceModal, setShowLiveSourceModal] = useState(false);

  const [loadingListings, setLoadingListings] = useState(true);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<FavoriteDoc[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearchDoc[]>([]);

  // Filter & Sort State
  const [transactionType, setTransactionType] = useState<TransactionType>('satilik');
  const [citySlug, setCitySlug] = useState<string>('all');
  const [districtSlug, setDistrictSlug] = useState<string>('all');
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<string>('all');
  const [propertyType, setPropertyType] = useState<'all' | PropertyType>('all');
  const [roomFilter, setRoomFilter] = useState<string>('all');
  const [portalFilter, setPortalFilter] = useState<'all' | PortalId>('all');
  const [minPriceInput, setMinPriceInput] = useState<string>('');
  const [maxPriceInput, setMaxPriceInput] = useState<string>('');
  const [minAreaSqm, setMinAreaSqm] = useState<number>(0);
  const [dealsOnly, setDealsOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');
  const [searchText, setSearchText] = useState('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [viewMode, setViewMode] = useState<ListingViewMode>(() => {
    try {
      return localStorage.getItem(STORAGE_VIEW_MODE) === 'compact' ? 'compact' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_RECENT_SEARCHES);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
    } catch {
      return [];
    }
  });

  // Compare & Mortgage Tools
  const [compareList, setCompareList] = useState<Listing[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [mortgageListing, setMortgageListing] = useState<Listing | null>(null);

  // Radar & Map State
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [detectedLocation, setDetectedLocation] = useState<{
    city: CityItem;
    town: TownItem;
  } | null>(null);
  const [radiusKm, setRadiusKm] = useState<number | null>(15);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);

  // UI Navigation & Modals
  const [activeTab, setActiveTab] = useState<MobileTab>('kesfet');
  const [showAddModal, setShowAddModal] = useState(false);
  const [locationPickerMode, setLocationPickerMode] = useState<'city' | 'district' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean(nav.standalone)
    );
  });
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1080px)').matches : false
  );

  const liveSearchReqIdRef = useRef(0);
  const lastAutoScanKeyRef = useRef('');
  const inFlightFavRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1080px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Capture PWA beforeinstallprompt and appinstalled
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
      showToast('Emlak Radarı ana ekrana eklendi!');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Fast initial Firestore fetch via /api/listings + realtime Firestore Web SDK listener
  useEffect(() => {
    let active = true;
    fetch('/api/listings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.listings)) return;
        const realOnly = (data.listings as Listing[]).filter((d) => !d.isSeed);
        setListings(realOnly);
        setLoadingListings(false);
      })
      .catch(() => {
        if (active) setLoadingListings(false);
      });

    const unsub = onSnapshot(
      collection(db, 'listings'),
      (snap) => {
        const docs: Listing[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Listing, 'id'>),
          }))
          .filter((d) => !d.isSeed);
        setListings(docs);
        setLoadingListings(false);
        setFirestoreError(null);
      },
      (err) => {
        setLoadingListings(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'listings');
        } catch {
          // Handled gracefully when initial /api/listings already hydrated
        }
      }
    );
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Auth state + scoped private Firestore listeners
  useEffect(() => {
    let unsubFavs: Unsubscribe | null = null;
    let unsubSearches: Unsubscribe | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubFavs?.();
      unsubSearches?.();
      unsubFavs = null;
      unsubSearches = null;
      setUser(currentUser);

      if (!currentUser) {
        setFavorites([]);
        setSavedSearches([]);
        return;
      }

      setAuthNotice(null);

      const favQ = query(
        collection(db, 'favorites'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubFavs = onSnapshot(
        favQ,
        (snap) => {
          setFavorites(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<FavoriteDoc, 'id'>),
            }))
          );
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'favorites');
          } catch {
            // logged cleanly
          }
        }
      );

      const searchQ = query(
        collection(db, 'savedSearches'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubSearches = onSnapshot(
        searchQ,
        (snap) => {
          setSavedSearches(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SavedSearchDoc, 'id'>),
            }))
          );
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'savedSearches');
          } catch {
            // logged cleanly
          }
        }
      );
    });

    return () => {
      unsubAuth();
      unsubFavs?.();
      unsubSearches?.();
    };
  }, []);

  const selectedCity = useMemo(
    () => (citySlug === 'all' ? null : TURKEY_CITIES.find((c) => c.slug === citySlug) || null),
    [citySlug]
  );

  const selectedDistrict = useMemo(
    () =>
      !selectedCity || districtSlug === 'all'
        ? null
        : selectedCity.towns.find((t) => t.slug === districtSlug) || null,
    [selectedCity, districtSlug]
  );

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.listingId)), [favorites]);

  const portalLinks = useMemo(() => {
    const effectiveCitySlug =
      userLocation && detectedLocation
        ? detectedLocation.city.slug
        : citySlug === 'all'
        ? ''
        : citySlug;
    const effectiveDistrictSlug =
      userLocation && detectedLocation
        ? detectedLocation.town.slug
        : districtSlug === 'all'
        ? ''
        : districtSlug;

    return buildPortalLinks({
      transactionType,
      citySlug: effectiveCitySlug,
      districtSlug: effectiveDistrictSlug,
      propertyType,
      sortBy,
      rooms: roomFilter,
    });
  }, [
    transactionType,
    citySlug,
    districtSlug,
    propertyType,
    sortBy,
    roomFilter,
    userLocation,
    detectedLocation,
  ]);

  const allListings = useMemo(() => {
    const byUrl = new Map<string, Listing>();
    for (const item of listings) {
      byUrl.set(item.sourceUrl, item);
    }
    for (const item of liveListings) {
      if (!byUrl.has(item.sourceUrl)) {
        byUrl.set(item.sourceUrl, item);
      }
    }
    return Array.from(byUrl.values());
  }, [listings, liveListings]);

  const parsedMinPrice = useMemo(() => {
    const n = Number(minPriceInput.replace(/[^\d]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [minPriceInput]);

  const parsedMaxPrice = useMemo(() => {
    const n = Number(maxPriceInput.replace(/[^\d]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [maxPriceInput]);

  // Base district/category listings (used for authentic market median & deal detection)
  const marketBaseListings = useMemo(() => {
    return allListings
      .filter((item) => item.transactionType === transactionType)
      .filter((item) => (item.isLiveMeta ? true : citySlug === 'all' ? true : item.citySlug === citySlug))
      .filter((item) => (item.isLiveMeta ? true : districtSlug === 'all' ? true : item.districtSlug === districtSlug))
      .filter((item) => (propertyType === 'all' ? true : item.propertyType === propertyType))
      .filter((item) => (roomFilter === 'all' ? true : item.rooms === roomFilter));
  }, [allListings, transactionType, citySlug, districtSlug, propertyType, roomFilter]);

  const marketStats = useMemo(() => computeMarketStats(marketBaseListings), [marketBaseListings]);

  const neighborhoodOptions = useMemo(() => {
    const counts = new Map<string, number>();
    const activeDistLower = (selectedDistrict?.name || '').toLocaleLowerCase('tr-TR');
    const activeCityLower = (selectedCity?.name || '').toLocaleLowerCase('tr-TR');
    for (const item of marketBaseListings) {
      const raw = String(item.neighborhood || '').trim();
      if (!raw) continue;
      const lower = raw.toLocaleLowerCase('tr-TR');
      // Only include meaningful neighborhood names (skip generic city/district fallbacks)
      const isGeneric =
        lower === 'merkez' ||
        (activeDistLower && lower === activeDistLower) ||
        (activeCityLower && lower === activeCityLower);
      if (isGeneric) continue;
      counts.set(raw, (counts.get(raw) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  }, [marketBaseListings, selectedDistrict, selectedCity]);

  const filteredListings = useMemo(() => {
    const q = searchText.trim().toLocaleLowerCase('tr-TR');

    const enriched = marketBaseListings
      .filter((item) => (portalFilter === 'all' ? true : item.portal === portalFilter))
      .filter((item) =>
        selectedNeighborhood === 'all' ? true : item.neighborhood === selectedNeighborhood
      )
      .filter((item) => {
        if (parsedMinPrice !== null) {
          if (typeof item.price !== 'number' || item.price < parsedMinPrice) return false;
        }
        if (parsedMaxPrice !== null) {
          if (typeof item.price !== 'number' || item.price > parsedMaxPrice) return false;
        }
        if (minAreaSqm > 0) {
          if (!item.areaSqm || item.areaSqm < minAreaSqm) return false;
        }
        if (dealsOnly) {
          if (!marketStats.dealListingIds.has(item.id)) return false;
        }
        return true;
      })
      .filter((item) => {
        if (!q) return true;
        const hay = `${item.title} ${item.addressText} ${item.rooms} ${item.portalLabel} ${item.snippet || ''}`.toLocaleLowerCase('tr-TR');
        return hay.includes(q);
      })
      .map((item) => ({
        ...item,
        distanceKm: userLocation
          ? haversineKm(userLocation.lat, userLocation.lng, item.lat, item.lng)
          : undefined,
      }))
      .filter((item) => {
        if (item.isLiveMeta) return true;
        if (!userLocation || radiusKm === null) return true;
        return typeof item.distanceKm === 'number' && item.distanceKm <= radiusKm;
      });

    enriched.sort((a, b) => {
      switch (sortBy) {
        case 'price_asc': {
          const pa = a.price ?? Number.MAX_SAFE_INTEGER;
          const pb = b.price ?? Number.MAX_SAFE_INTEGER;
          return pa - pb;
        }
        case 'price_desc': {
          const pa = a.price ?? -1;
          const pb = b.price ?? -1;
          return pb - pa;
        }
        case 'date_asc':
          return Date.parse(a.publishedAt) - Date.parse(b.publishedAt);
        case 'distance_asc':
          return (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999);
        case 'date_desc':
        default:
          return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
      }
    });

    return enriched;
  }, [
    marketBaseListings,
    marketStats,
    portalFilter,
    selectedNeighborhood,
    parsedMinPrice,
    parsedMaxPrice,
    minAreaSqm,
    dealsOnly,
    searchText,
    userLocation,
    radiusKm,
    sortBy,
  ]);

  const compareIds = useMemo(() => new Set(compareList.map((c) => c.id)), [compareList]);

  const activeDetailFilterCount =
    (parsedMinPrice !== null || parsedMaxPrice !== null ? 1 : 0) +
    (minAreaSqm > 0 ? 1 : 0) +
    (dealsOnly ? 1 : 0) +
    (portalFilter !== 'all' ? 1 : 0) +
    (roomFilter !== 'all' ? 1 : 0) +
    (propertyType !== 'all' ? 1 : 0) +
    (selectedNeighborhood !== 'all' ? 1 : 0) +
    (searchText.trim() ? 1 : 0);

  const hasActiveAdvancedFilters = activeDetailFilterCount > 0;

  const portalCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of marketBaseListings) {
      counts[item.portal] = (counts[item.portal] || 0) + 1;
    }
    return counts;
  }, [marketBaseListings]);

  const mapCamera = useMemo(() => {
    if (selectedListingId) {
      const target = filteredListings.find((l) => l.id === selectedListingId);
      if (target) return { center: { lat: target.lat, lng: target.lng }, zoom: 14 };
    }
    if (userLocation) {
      const z = radiusKm && radiusKm <= 5 ? 13 : radiusKm && radiusKm <= 15 ? 12 : 10;
      return { center: userLocation, zoom: z };
    }
    if (selectedDistrict) {
      return {
        center: { lat: selectedDistrict.latitude, lng: selectedDistrict.longitude },
        zoom: 13,
      };
    }
    if (selectedCity) {
      return {
        center: { lat: selectedCity.latitude, lng: selectedCity.longitude },
        zoom: 11,
      };
    }
    if (filteredListings.length > 0) {
      return {
        center: { lat: filteredListings[0].lat, lng: filteredListings[0].lng },
        zoom: 6,
      };
    }
    return { center: DEFAULT_CENTER, zoom: 6 };
  }, [selectedListingId, filteredListings, userLocation, radiusKm, selectedDistrict, selectedCity]);

  async function ensureSignedIn(): Promise<User | null> {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGoogle();
    if (res.user) {
      setAuthNotice(null);
      return res.user;
    }
    if (res.error) {
      setAuthNotice({
        message: res.error,
        standaloneUrl: res.needsStandaloneWindow ? res.standaloneUrl : undefined,
      });
    }
    return null;
  }

  async function handleToggleFavorite(listing: Listing) {
    if (inFlightFavRef.current.has(listing.id)) return;
    inFlightFavRef.current.add(listing.id);
    try {
      const activeUser = await ensureSignedIn();
      if (!activeUser) return;

      const existing = favorites.find((f) => f.listingId === listing.id);
      if (existing) {
        await deleteDoc(doc(db, 'favorites', existing.id));
        showToast('Favorilerden çıkarıldı.');
      } else {
        const favId = `${activeUser.uid}_${listing.id}`;
        const safePortal = ['sahibinden', 'hepsiemlak', 'emlakjet', 'emlak24'].includes(
          listing.portal
        )
          ? listing.portal
          : 'emlak24';
        await setDoc(doc(db, 'favorites', favId), {
          ownerId: activeUser.uid,
          listingId: listing.id,
          title: listing.title.slice(0, 180),
          price: typeof listing.price === 'number' && listing.price > 0 ? listing.price : 1,
          portal: safePortal,
          transactionType: listing.transactionType,
          city: listing.city || 'Türkiye',
          district: listing.district || 'Merkez',
          sourceUrl: listing.sourceUrl,
          createdAt: new Date().toISOString(),
        });
        showToast('Favorilere kaydedildi.');
      }
    } catch (err) {
      showToast('Favori güncellenemedi.');
      try {
        handleFirestoreError(err, OperationType.WRITE, 'favorites');
      } catch {
        // handled
      }
    } finally {
      inFlightFavRef.current.delete(listing.id);
    }
  }

  async function handleSaveSearch() {
    const activeUser = await ensureSignedIn();
    if (!activeUser) return;

    const txLabel = transactionType === 'satilik' ? 'Satılık' : 'Kiralık';
    const locLabel = selectedDistrict
      ? `${selectedCity?.name} / ${selectedDistrict.name}`
      : selectedCity
      ? selectedCity.name
      : 'Tüm Türkiye';
    const label = `${locLabel} · ${txLabel}`.slice(0, 100);
    const id = `${activeUser.uid}_${Date.now()}`;

    try {
      await setDoc(doc(db, 'savedSearches', id), {
        ownerId: activeUser.uid,
        label,
        transactionType,
        citySlug,
        districtSlug,
        sortBy,
        propertyType,
        createdAt: new Date().toISOString(),
      });
      showToast('Arama kriteri kaydedildi.');
    } catch (err) {
      showToast('Arama kaydedilemedi.');
      try {
        handleFirestoreError(err, OperationType.CREATE, 'savedSearches');
      } catch {
        // handled
      }
    }
  }

  async function handleDeleteSavedSearch(id: string) {
    try {
      await deleteDoc(doc(db, 'savedSearches', id));
      showToast('Kayıtlı arama silindi.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `savedSearches/${id}`);
      } catch {
        // handled
      }
    }
  }

  function applySavedSearch(s: SavedSearchDoc) {
    setTransactionType(s.transactionType);
    setCitySlug(s.citySlug || 'all');
    setDistrictSlug(s.districtSlug || 'all');
    setSortBy(s.sortBy || 'date_desc');
    setPropertyType((s.propertyType as 'all' | PropertyType) || 'all');
    setUserLocation(null);
    setActiveTab('kesfet');
    showToast(`"${s.label}" uygulandı.`);
  }

  function activateRadarAtPoint(lat: number, lng: number, customToast?: string) {
    const nearest = findNearestTurkishLocation(lat, lng, TURKEY_CITIES);
    setDetectedLocation(nearest ? { city: nearest.city, town: nearest.town } : null);
    setUserLocation({ lat, lng });
    setCitySlug('all');
    setDistrictSlug('all');
    setSortBy('distance_asc');
    setLocationError(null);

    // Pick the tightest radius that actually contains listings for current transactionType
    const txListings = listings.filter((l) => l.transactionType === transactionType);
    const candidateRadii: (number | null)[] = [15, 30, 100, null];
    let chosenRadius: number | null = null;
    for (const r of candidateRadii) {
      if (r === null) {
        chosenRadius = null;
        break;
      }
      const hasMatch = txListings.some((l) => haversineKm(lat, lng, l.lat, l.lng) <= r);
      if (hasMatch) {
        chosenRadius = r;
        break;
      }
    }
    setRadiusKm(chosenRadius);

    if (customToast) {
      showToast(customToast);
    } else if (nearest) {
      const scopeMsg = chosenRadius ? `${chosenRadius} km` : 'en yakından uzağa';
      showToast(`Konum: ${nearest.city.name} / ${nearest.town.name} (${scopeMsg})`);
    } else {
      showToast('Konumunuz alındı! En yakın konutlar sıralandı.');
    }
  }

  function handleLocateUser() {
    if (!navigator.geolocation) {
      setLocationError('Tarayıcınız GPS konum servisini desteklemiyor. İl/İlçe seçebilir veya Kadıköy radarını deneyebilirsiniz.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setLocating(false);

        const insideTurkey = lat >= 35.5 && lat <= 42.8 && lng >= 25.5 && lng <= 45.2;
        if (!insideTurkey) {
          setUserLocation({ lat, lng });
          setDetectedLocation(null);
          setCitySlug('all');
          setDistrictSlug('all');
          setRadiusKm(null);
          setSortBy('distance_asc');
          setLocationError(
            'Konumunuz Türkiye sınırları dışında görünüyor. Tüm Türkiye ilanları mesafeye göre sıralandı; isterseniz Kadıköy radarını deneyebilirsiniz.'
          );
          return;
        }

        activateRadarAtPoint(lat, lng);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError(
            'Konum izni tarayıcıda kapalı. Tarayıcı ayarlarından konum izni verebilir, İl/İlçe seçebilir veya Kadıköy radarını deneyebilirsiniz.'
          );
        } else {
          setLocationError(
            'GPS konumu şu an alınamadı (zaman aşımı). Tekrar deneyebilir veya İl/İlçe seçebilirsiniz.'
          );
        }
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
    );
  }

  function handleUseSampleRadarLocation() {
    activateRadarAtPoint(40.9854, 29.0279, 'Kadıköy (İstanbul) merkezli yakın konum radarı aktif.');
  }

  function clearRadarLocation() {
    setUserLocation(null);
    setDetectedLocation(null);
    setLocationError(null);
    if (sortBy === 'distance_asc') setSortBy('date_desc');
  }

  async function handleCreateListing(payload: Record<string, unknown>) {
    const activeUser = await ensureSignedIn();
    if (!activeUser) throw new Error('İlan eklemek için Google ile giriş yapmalısınız.');
    const token = await activeUser.getIdToken();
    const res = await fetch('/api/listings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'İlan kaydedilemedi.');
    showToast('Yeni konut ilanı radara eklendi!');
  }

  async function handleBatchConnectorImport(items: Record<string, unknown>[]) {
    const activeUser = await ensureSignedIn();
    if (!activeUser) throw new Error('Toplu aktarım için Google ile giriş yapmalısınız.');
    const token = await activeUser.getIdToken();
    const res = await fetch('/api/connectors/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ items }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Aktarım başarısız.');
    showToast(`${data.imported} konut ilanı içe aktarıldı.`);
    return { imported: data.imported, rejected: data.rejected || 0 };
  }

  async function handleDeleteOwnListing(listing: Listing) {
    if (!auth.currentUser) return;
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`/api/listings/${encodeURIComponent(listing.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Silinemedi');
      showToast('İlan kaldırıldı.');
    } catch {
      showToast('İlan silinemedi.');
    }
  }

  // Check server live-search availability and admin role whenever auth state changes
  useEffect(() => {
    let active = true;
    async function checkStatus() {
      try {
        const headers: Record<string, string> = {};
        if (user) {
          const token = await user.getIdToken();
          headers.Authorization = `Bearer ${token}`;
        }
        const resp = await fetch('/api/live-search/status', { headers });
        const data = await resp.json().catch(() => ({}));
        if (!active) return;
        setServerLiveConfigured(Boolean(data?.configured));
        const adminFlag = Boolean(data?.isAdmin);
        setIsAdmin(adminFlag);
        if (!adminFlag) {
          setShowLiveSourceModal(false);
        }
      } catch {
        if (active) {
          setIsAdmin(false);
        }
      }
    }
    checkStatus();
    return () => {
      active = false;
    };
  }, [user]);

  async function runLiveMetaSearch(opts?: {
    forceRefresh?: boolean;
    deepScan?: boolean;
    silent?: boolean;
  }) {
    const targetCity =
      selectedCity?.name ||
      (userLocation && detectedLocation ? detectedLocation.city.name : 'İstanbul');
    const targetDistrict =
      selectedDistrict?.name ||
      (userLocation && detectedLocation ? detectedLocation.town.name : '');
    const anchorLat =
      selectedDistrict?.latitude ??
      selectedCity?.latitude ??
      userLocation?.lat ??
      DEFAULT_CENTER.lat;
    const anchorLng =
      selectedDistrict?.longitude ??
      selectedCity?.longitude ??
      userLocation?.lng ??
      DEFAULT_CENTER.lng;

    const reqId = ++liveSearchReqIdRef.current;
    const isExpanding = Boolean(opts?.deepScan && liveListings.length > 0);
    if (isExpanding) {
      setDeepScanning(true);
    } else {
      setScanningLive(true);
    }
    setLiveError(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (opts?.forceRefresh && isAdmin && auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }

      const resp = await fetch('/api/live-search', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          transactionType,
          city: targetCity,
          district: targetDistrict,
          propertyType,
          rooms: roomFilter,
          lat: anchorLat,
          lng: anchorLng,
          deepScan: Boolean(opts?.deepScan),
          forceRefresh: Boolean(opts?.forceRefresh && isAdmin),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (reqId !== liveSearchReqIdRef.current) return;

      if (data?.configured === false) {
        setServerLiveConfigured(false);
        setLiveListings([]);
        setLiveMetaInfo(null);
        if (!opts?.silent) {
          if (isAdmin) {
            setShowLiveSourceModal(true);
          } else {
            showToast('Canlı tarama hazırlanıyor; aşağıdaki portallardan anlık açabilirsiniz.');
          }
        }
        return;
      }

      if (!resp.ok) {
        throw new Error(data?.error || 'Canlı tarama tamamlanamadı.');
      }

      setServerLiveConfigured(true);
      const found = Array.isArray(data.listings) ? (data.listings as Listing[]) : [];
      setLiveListings(found);
      setLiveMetaInfo({
        cached: Boolean(data.cached),
        isDeep: Boolean(data.isDeep),
        provider: data.provider || 'live',
        count: found.length,
      });
      if (!opts?.silent) {
        showToast(
          found.length > 0
            ? `${found.length} güncel konut ilanı listelendi!`
            : 'Bu kriterde sonuç bulunamadı; farklı ilçe veya oda deneyin.'
        );
      }
    } catch (err) {
      if (reqId !== liveSearchReqIdRef.current) return;
      const msg = err instanceof Error ? err.message : 'Canlı arama şu an tamamlanamadı.';
      setLiveError(msg);
      if (opts?.forceRefresh) throw err;
    } finally {
      if (reqId === liveSearchReqIdRef.current) {
        setScanningLive(false);
        setDeepScanning(false);
      }
    }
  }

  // Automatically fetch live listings for all users when backend search is configured
  useEffect(() => {
    if (!serverLiveConfigured) return;
    const targetCity =
      selectedCity?.name ||
      (userLocation && detectedLocation ? detectedLocation.city.name : 'İstanbul');
    const targetDistrict =
      selectedDistrict?.name ||
      (userLocation && detectedLocation ? detectedLocation.town.name : '');
    const autoKey = `${transactionType}|${targetCity}|${targetDistrict}|${propertyType}|${roomFilter}`;
    if (lastAutoScanKeyRef.current === autoKey) return;
    lastAutoScanKeyRef.current = autoKey;

    const timer = window.setTimeout(() => {
      runLiveMetaSearch({ silent: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    serverLiveConfigured,
    transactionType,
    selectedCity,
    selectedDistrict,
    propertyType,
    roomFilter,
    userLocation,
    detectedLocation,
  ]);

  async function handleImportXmlFeed(feedUrl: string) {
    const activeUser = await ensureSignedIn();
    if (!activeUser) throw new Error('XML beslemesi aktarmak için Google ile giriş yapmalısınız.');
    const token = await activeUser.getIdToken();
    const resp = await fetch('/api/feeds/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ feedUrl }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data?.error || 'XML aktarımı başarısız oldu.');
    showToast(`${data.imported} konut ilanı XML’den aktarıldı!`);
    return { imported: data.imported || 0, rejected: data.rejected || 0 };
  }

  async function handleInstallPwa(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!installPrompt) return 'unavailable';
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      setIsStandalone(true);
      showToast('Emlak Radarı ana ekrana eklendi!');
      return 'accepted';
    }
    return 'dismissed';
  }

  function handleToggleCompare(listing: Listing) {
    setCompareList((prev) => {
      if (prev.some((item) => item.id === listing.id)) {
        showToast('Karşılaştırmadan çıkarıldı.');
        return prev.filter((item) => item.id !== listing.id);
      }
      if (prev.length >= 3) {
        showToast('En fazla 3 ilan aynı anda karşılaştırılabilir.');
        return prev;
      }
      const next = [...prev, listing];
      showToast(`Karşılaştırmaya eklendi (${next.length}/3).`);
      return next;
    });
  }

  async function handleShareListing(listing: Listing) {
    const priceLabel = formatPriceTRY(listing.price, listing.transactionType);
    const text = `🏠 ${listing.title}\n💰 ${priceLabel} · ${listing.rooms}${
      listing.areaSqm > 0 ? ` · ${listing.areaSqm} m²` : ''
    }\n📍 ${listing.addressText} (${listing.portalLabel})`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: listing.title,
          text,
          url: listing.sourceUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported — fallback to clipboard below
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${listing.sourceUrl}`);
      showToast('İlan bilgisi ve linki kopyalandı — WhatsApp’ta paylaşabilirsiniz!');
    } catch {
      showToast('Link kopyalanamadı; doğrudan İlanı Aç’ı kullanabilirsiniz.');
    }
  }

  function handleChangeViewMode(next: ListingViewMode) {
    setViewMode(next);
    try {
      localStorage.setItem(STORAGE_VIEW_MODE, next);
    } catch {
      // ignore
    }
  }

  function recordRecentSearch(nextCitySlug: string, nextDistrictSlug: string, tx: TransactionType) {
    if (!nextCitySlug || nextCitySlug === 'all') return;
    const cityObj = TURKEY_CITIES.find((c) => c.slug === nextCitySlug);
    if (!cityObj) return;
    const distObj =
      nextDistrictSlug && nextDistrictSlug !== 'all'
        ? cityObj.towns.find((t) => t.slug === nextDistrictSlug)
        : null;
    const locLabel = distObj ? `${cityObj.name} · ${distObj.name}` : cityObj.name;
    const txLabel = tx === 'kiralik' ? 'Kiralık' : 'Satılık';
    const key = `${nextCitySlug}|${nextDistrictSlug || 'all'}|${tx}`;
    const entry: RecentSearchItem = {
      key,
      citySlug: nextCitySlug,
      districtSlug: nextDistrictSlug || 'all',
      transactionType: tx,
      label: `${locLabel} (${txLabel})`,
    };
    setRecentSearches((prev) => {
      const next = [entry, ...prev.filter((r) => r.key !== key)].slice(0, 5);
      try {
        localStorage.setItem(STORAGE_RECENT_SEARCHES, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function handleApplyRecentSearch(item: RecentSearchItem) {
    setTransactionType(item.transactionType);
    setCitySlug(item.citySlug);
    setDistrictSlug(item.districtSlug);
    setSelectedNeighborhood('all');
    clearRadarLocation();
    setActiveTab('kesfet');
  }

  function handleRemoveRecentSearch(key: string) {
    setRecentSearches((prev) => {
      const next = prev.filter((r) => r.key !== key);
      try {
        localStorage.setItem(STORAGE_RECENT_SEARCHES, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function handleResetAdvancedFilters() {
    setMinPriceInput('');
    setMaxPriceInput('');
    setMinAreaSqm(0);
    setDealsOnly(false);
    setPortalFilter('all');
    setRoomFilter('all');
    setPropertyType('all');
    setSelectedNeighborhood('all');
    setSearchText('');
  }

  const favoriteListings = useMemo(() => {
    const byId = new Map(allListings.map((l) => [l.id, l]));
    return favorites.map((fav): Listing => {
      const matched = byId.get(fav.listingId);
      if (matched) return matched;
      const portalMeta = PORTAL_META[fav.portal] || PORTAL_META.emlak24;
      return {
        id: fav.listingId,
        title: fav.title,
        portal: fav.portal,
        portalLabel: portalMeta.label,
        transactionType: fav.transactionType,
        propertyType: 'daire',
        price: fav.price > 1 ? fav.price : null,
        currency: 'TRY',
        city: fav.city,
        citySlug: '',
        district: fav.district,
        districtSlug: '',
        neighborhood: fav.district,
        addressText: `${fav.district}, ${fav.city}`,
        rooms: 'Daire',
        areaSqm: 0,
        floor: '',
        buildingAge: '',
        lat: DEFAULT_CENTER.lat,
        lng: DEFAULT_CENTER.lng,
        imageUrl: '',
        sourceUrl: fav.sourceUrl,
        publishedAt: fav.createdAt,
        isLiveMeta: true,
      };
    });
  }, [favorites, allListings]);

  const activeLocationLabel = userLocation
    ? detectedLocation
      ? `${detectedLocation.city.name} · ${detectedLocation.town.name} (${
          radiusKm ? `${radiusKm} km` : 'En Yakından Uzağa'
        })`
      : `Konum Radarı (${radiusKm ? `${radiusKm} km` : 'En Yakından Uzağa'})`
    : selectedDistrict
    ? `${selectedCity?.name} · ${selectedDistrict.name}`
    : selectedCity
    ? selectedCity.name
    : 'Türkiye Geneli';

  const QUICK_RADII: { value: number | null; label: string }[] = [
    { value: 5, label: '5 km' },
    { value: 15, label: '15 km' },
    { value: 30, label: '30 km' },
    { value: 100, label: '100 km' },
    { value: null, label: 'Tümü' },
  ];

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="header-inner">
          <div className="brand-lockup">
            <img src="/icons/icon-192.png" alt="Emlak Radarı" className="brand-logo" />
            <div className="brand-text">
              <h1>Emlak Radarı</h1>
              <p>Türkiye Konut İlanları · Tek Ekran</p>
            </div>
          </div>

          <div className="header-actions">
            {installPrompt && (
              <button
                id="btn-install-pwa"
                type="button"
                className="install-pwa-btn"
                onClick={handleInstallPwa}
              >
                <Download size={15} />
                <span>Uygulamayı Kur</span>
              </button>
            )}

            {isAdmin && (
              <button
                id="btn-admin-panel"
                type="button"
                className="admin-pill-btn"
                onClick={() => setShowLiveSourceModal(true)}
                title="Yönetici Veri Altyapısı Ayarları"
              >
                <span
                  className={`admin-status-dot ${serverLiveConfigured ? 'active' : 'pending'}`}
                />
                <Shield size={14} />
                <span>Yönetici</span>
              </button>
            )}

            <button
              id="btn-open-add-listing"
              type="button"
              className="add-listing-btn"
              onClick={() => setShowAddModal(true)}
            >
              <Plus size={16} />
              <span>İlan Ekle</span>
            </button>

            {user ? (
              <button
                id="btn-sign-out"
                type="button"
                className="auth-pill-btn"
                onClick={() => signOutUser()}
                title={`${user.displayName || user.email} — Çıkış yap`}
              >
                {user.photoURL && <img src={user.photoURL} alt="" className="auth-avatar" />}
                <LogOut size={15} />
              </button>
            ) : (
              <button
                id="btn-sign-in"
                type="button"
                className="auth-pill-btn"
                onClick={() => ensureSignedIn()}
              >
                <LogIn size={15} />
                <span>Giriş</span>
              </button>
            )}
          </div>
        </div>

        {authNotice && (
          <div className="auth-notice-banner" role="alert">
            <span>{authNotice.message}</span>
            {authNotice.standaloneUrl && (
              <a
                href={authNotice.standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="standalone-signin-link"
              >
                <span>Tarayıcıda Aç ve Giriş Yap</span>
                <ExternalLink size={13} />
              </a>
            )}
          </div>
        )}
      </header>

      {(activeTab === 'kesfet' || activeTab === 'harita') && (
        <>
          <section className="filter-dock compact-dock" aria-label="İlan Filtreleri">
            <div className="filter-dock-inner">
              <div className="compact-primary-bar">
                <div className="tx-segmented" role="tablist" aria-label="Satılık veya Kiralık">
                  <button
                    id="btn-tx-satilik"
                    type="button"
                    role="tab"
                    aria-selected={transactionType === 'satilik'}
                    className={transactionType === 'satilik' ? 'active' : ''}
                    onClick={() => {
                      setTransactionType('satilik');
                      setMinPriceInput('');
                      setMaxPriceInput('');
                      setDealsOnly(false);
                      setSelectedNeighborhood('all');
                    }}
                  >
                    Satılık
                  </button>
                  <button
                    id="btn-tx-kiralik"
                    type="button"
                    role="tab"
                    aria-selected={transactionType === 'kiralik'}
                    className={transactionType === 'kiralik' ? 'active' : ''}
                    onClick={() => {
                      setTransactionType('kiralik');
                      setMinPriceInput('');
                      setMaxPriceInput('');
                      setDealsOnly(false);
                      setSelectedNeighborhood('all');
                    }}
                  >
                    Kiralık
                  </button>
                </div>

                <button
                  id="btn-pick-city"
                  type="button"
                  className={`compact-loc-btn ${selectedCity ? 'has-value' : ''}`}
                  onClick={() => setLocationPickerMode('city')}
                  aria-label="İl seçin"
                >
                  <MapPin size={14} />
                  <span className="picker-trigger-text">
                    {selectedCity
                      ? selectedCity.name
                      : userLocation && detectedLocation
                      ? `${detectedLocation.city.name} (GPS)`
                      : 'İl Seçin'}
                  </span>
                  <ChevronDown size={14} />
                </button>

                <button
                  id="btn-pick-district"
                  type="button"
                  className={`compact-loc-btn ${selectedDistrict ? 'has-value' : ''}`}
                  onClick={() => setLocationPickerMode('district')}
                  aria-label="İlçe seçin"
                >
                  <span className="picker-trigger-text">
                    {selectedDistrict
                      ? selectedDistrict.name
                      : selectedCity
                      ? 'Tüm İlçeler'
                      : userLocation && detectedLocation
                      ? `${detectedLocation.town.name} (GPS)`
                      : 'İlçe Seçin'}
                  </span>
                  <ChevronDown size={14} />
                </button>

                <button
                  id="btn-quick-radar"
                  type="button"
                  className={`radar-quick-btn ${userLocation ? 'active' : ''}`}
                  disabled={locating}
                  onClick={userLocation ? clearRadarLocation : handleLocateUser}
                >
                  <Crosshair size={14} />
                  <span>
                    {locating
                      ? 'Konum...'
                      : userLocation
                      ? 'Radarı Kapat'
                      : 'Yakınımdakiler'}
                  </span>
                </button>

                <button
                  id="btn-toggle-more-filters"
                  type="button"
                  className={`filters-toggle-btn ${
                    showMoreFilters || activeDetailFilterCount > 0 ? 'active' : ''
                  }`}
                  aria-expanded={showMoreFilters}
                  onClick={() => setShowMoreFilters((prev) => !prev)}
                >
                  <SlidersHorizontal size={14} />
                  <span>Filtreler</span>
                  {activeDetailFilterCount > 0 && (
                    <span className="filters-count-pill">{activeDetailFilterCount}</span>
                  )}
                </button>
              </div>

              {recentSearches.length > 0 && (
                <div className="recent-searches-strip" aria-label="Son Aramalarım">
                  <span className="recent-label">
                    <Clock size={12} />
                    <span>Son:</span>
                  </span>
                  <div className="recent-chips-scroll">
                    {recentSearches.map((item) => (
                      <div key={item.key} className="recent-chip-item">
                        <button
                          type="button"
                          className="recent-chip-btn"
                          onClick={() => handleApplyRecentSearch(item)}
                        >
                          {item.label}
                        </button>
                        <button
                          type="button"
                          className="recent-chip-del"
                          onClick={() => handleRemoveRecentSearch(item.key)}
                          aria-label={`${item.label} kaydını sil`}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showMoreFilters && (
                <div className="collapsible-filters-panel" aria-label="Detaylı Filtreler">
                  <div className="detail-filters-top">
                    <div className="search-input-wrap">
                      <Search size={15} color="#64748B" />
                      <input
                        id="input-search-query"
                        type="search"
                        placeholder="Mahalle, başlık, site adı (ör. metro, balkonlu)..."
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                      />
                    </div>

                    <select
                      id="select-property-type"
                      className="mini-area-select"
                      aria-label="Konut tipi"
                      value={propertyType}
                      onChange={(e) => setPropertyType(e.target.value as 'all' | PropertyType)}
                    >
                      {PROPERTY_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      id="btn-save-search"
                      type="button"
                      className="save-search-btn"
                      onClick={handleSaveSearch}
                    >
                      <Bookmark size={14} />
                      <span>Aramayı Kaydet</span>
                    </button>
                  </div>

                  <div className="room-filter-pills" role="group" aria-label="Oda sayısı">
                    {ROOM_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`radius-pill ${roomFilter === opt.value ? 'active' : ''}`}
                        onClick={() => setRoomFilter(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="budget-area-row" aria-label="Bütçe ve Alan Filtreleri">
                    <div className="budget-presets-group">
                      {BUDGET_PRESETS[transactionType].map((preset) => {
                        const isActive =
                          preset.max === null
                            ? parsedMaxPrice === null && parsedMinPrice === null
                            : parsedMaxPrice === preset.max && parsedMinPrice === null;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            className={`radius-pill ${isActive ? 'active' : ''}`}
                            onClick={() => {
                              setMinPriceInput('');
                              setMaxPriceInput(preset.max ? String(preset.max) : '');
                            }}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="budget-inputs-group">
                      <input
                        id="input-min-price"
                        type="text"
                        inputMode="numeric"
                        className="mini-num-input"
                        placeholder="Min ₺"
                        aria-label="Minimum fiyat (TL)"
                        value={minPriceInput}
                        onChange={(e) => setMinPriceInput(e.target.value.replace(/[^\d.]/g, ''))}
                      />
                      <span className="range-dash">–</span>
                      <input
                        id="input-max-price"
                        type="text"
                        inputMode="numeric"
                        className="mini-num-input"
                        placeholder="Max ₺"
                        aria-label="Maksimum fiyat (TL)"
                        value={maxPriceInput}
                        onChange={(e) => setMaxPriceInput(e.target.value.replace(/[^\d.]/g, ''))}
                      />
                      <select
                        id="select-min-area"
                        className="mini-area-select"
                        aria-label="Minimum metrekare"
                        value={minAreaSqm}
                        onChange={(e) => setMinAreaSqm(Number(e.target.value))}
                      >
                        {MIN_AREA_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {hasActiveAdvancedFilters && (
                        <button
                          type="button"
                          className="filter-reset-pill"
                          onClick={handleResetAdvancedFilters}
                        >
                          <X size={12} />
                          <span>Temizle</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="portal-filter-pills" role="group" aria-label="Kaynak Portal Filtresi">
                    <button
                      type="button"
                      className={`portal-pill-btn ${portalFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setPortalFilter('all')}
                    >
                      Tüm Siteler
                    </button>
                    {(Object.keys(PORTAL_META) as PortalId[]).map((pid) => {
                      const meta = PORTAL_META[pid];
                      const count = portalCounts[pid] || 0;
                      return (
                        <button
                          key={pid}
                          type="button"
                          className={`portal-pill-btn ${portalFilter === pid ? 'active' : ''}`}
                          onClick={() => setPortalFilter(pid)}
                        >
                          <span className="portal-dot" style={{ background: meta.accent }} />
                          <span>
                            {meta.label}
                            {count > 0 ? ` (${count})` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {userLocation && (
                <div className="active-radar-bar" role="status">
                  <div className="active-radar-info">
                    <MapPin size={15} />
                    <span>
                      <strong>
                        {detectedLocation
                          ? `${detectedLocation.city.name} / ${detectedLocation.town.name}`
                          : 'Konumunuz'}
                      </strong>{' '}
                      çevresinde aranıyor
                    </span>
                  </div>
                  <div className="radar-radius-group" role="group" aria-label="Mesafe yarıçapı">
                    {QUICK_RADII.map((opt) => (
                      <button
                        key={String(opt.value)}
                        type="button"
                        className={`radius-pill ${radiusKm === opt.value ? 'active' : ''}`}
                        onClick={() => setRadiusKm(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {locationError && (
                <div className="dock-location-alert" role="alert">
                  <span>{locationError}</span>
                  <div className="dock-alert-actions">
                    <button
                      type="button"
                      className="alert-link-btn"
                      onClick={() => setLocationPickerMode('city')}
                    >
                      İl / İlçe Seç
                    </button>
                    <button
                      type="button"
                      className="alert-link-btn"
                      onClick={handleUseSampleRadarLocation}
                    >
                      Kadıköy Radarı
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="compact-portal-strip" aria-label="Canlı Tarama ve Portal Kısayolları">
            <div className="compact-portal-strip-left">
              <button
                id="btn-live-scan-all"
                type="button"
                className="compact-scan-btn"
                disabled={scanningLive}
                onClick={() => runLiveMetaSearch({ forceRefresh: isAdmin })}
              >
                <RefreshCw size={14} className={scanningLive ? 'spin-icon' : ''} />
                <span>
                  {scanningLive
                    ? 'Taranıyor...'
                    : liveMetaInfo
                    ? 'İlanları Yenile'
                    : 'Tüm Sitelerde Tara'}
                </span>
              </button>

              {isAdmin && (
                <button
                  id="btn-configure-live-source"
                  type="button"
                  className="compact-admin-chip"
                  onClick={() => setShowLiveSourceModal(true)}
                >
                  <Shield size={13} />
                  <span>{serverLiveConfigured ? 'Yönetici' : 'API Bağla'}</span>
                </button>
              )}
            </div>

            <div className="compact-portal-links-scroll">
              <span className="strip-muted-label">Sitede Aç:</span>
              {portalLinks.map((pl) => (
                <div key={pl.id} className="compact-portal-pill-group">
                  <a
                    href={pl.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="compact-portal-link"
                    title={`${pl.label} ilanlarını sitede aç`}
                  >
                    <span className="portal-dot" style={{ background: pl.accent }} />
                    <span>{pl.label}</span>
                    <ExternalLink size={11} />
                  </a>
                  {pl.mapUrl && (
                    <a
                      href={pl.mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="compact-portal-map-link"
                      title={`${pl.label} harita görünümü`}
                      aria-label={`${pl.label} haritada aç`}
                    >
                      <MapIcon size={12} />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </section>

          {liveError && (
            <div className="main-workspace" style={{ paddingBottom: 0 }}>
              <div className="form-banner error" role="alert">
                <span>{liveError}</span>
              </div>
            </div>
          )}
        </>
      )}

      <main className="main-workspace">
        {firestoreError && (
          <div className="form-banner error" role="alert">
            <span>{firestoreError}</span>
          </div>
        )}

        {activeTab === 'kesfet' && (
          <>
            <div className="results-summary-bar">
              <div className="results-count-wrap">
                <div className="results-count">
                  <strong>{filteredListings.length}</strong> konut ilanı · {activeLocationLabel}
                </div>
                <span className="residential-only-tag">
                  <ShieldCheck size={13} />
                  Yalnızca Daire & Ev
                </span>
              </div>

              <div className="results-toolbar-right">
                <select
                  id="select-sort"
                  className="mini-area-select"
                  aria-label="Sıralama"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                >
                  <option value="date_desc">Tarih: Yeni → Eski</option>
                  <option value="date_asc">Tarih: Eski → Yeni</option>
                  <option value="price_asc">Fiyat: Artan</option>
                  <option value="price_desc">Fiyat: Azalan</option>
                  {userLocation && <option value="distance_asc">Konuma En Yakın</option>}
                </select>

                <div className="view-mode-toggle" role="group" aria-label="Görünüm modu">
                  <button
                    id="btn-view-cards"
                    type="button"
                    className={viewMode === 'cards' ? 'active' : ''}
                    onClick={() => handleChangeViewMode('cards')}
                    title="Kart görünümü"
                  >
                    <LayoutGrid size={14} />
                    <span>Kart</span>
                  </button>
                  <button
                    id="btn-view-compact"
                    type="button"
                    className={viewMode === 'compact' ? 'active' : ''}
                    onClick={() => handleChangeViewMode('compact')}
                    title="Kompakt liste görünümü"
                  >
                    <List size={14} />
                    <span>Liste</span>
                  </button>
                </div>
              </div>
            </div>

            {marketStats.pricedCount >= 2 && (
              <div className="market-intel-strip" aria-label="Bölge Piyasa Özeti">
                <div className="market-stat-cell">
                  <span>Bölge Medyan Fiyat</span>
                  <strong>{formatPriceTRY(marketStats.medianPrice, transactionType)}</strong>
                </div>
                {marketStats.avgPricePerSqm !== null && (
                  <div className="market-stat-cell">
                    <span>Ort. Birim Fiyat</span>
                    <strong>
                      {new Intl.NumberFormat('tr-TR').format(marketStats.avgPricePerSqm)} ₺/m²
                    </strong>
                  </div>
                )}
                {marketStats.minPrice !== null && (
                  <button
                    type="button"
                    className="market-stat-cell clickable"
                    onClick={() => {
                      setSortBy('price_asc');
                      if (marketStats.minPriceListingId) {
                        setSelectedListingId(marketStats.minPriceListingId);
                      }
                    }}
                    title="En uygun fiyatlı ilanları üste sırala"
                  >
                    <span>En Uygun Fiyat</span>
                    <strong>{formatPriceTRY(marketStats.minPrice, transactionType)}</strong>
                  </button>
                )}
                {marketStats.dealListingIds.size > 0 && (
                  <button
                    id="btn-filter-deals"
                    type="button"
                    className={`market-deal-toggle ${dealsOnly ? 'active' : ''}`}
                    onClick={() => setDealsOnly((prev) => !prev)}
                  >
                    <TrendingDown size={15} />
                    <span>Fırsatlar ({marketStats.dealListingIds.size})</span>
                  </button>
                )}
              </div>
            )}

            {neighborhoodOptions.length > 0 && (
              <div className="neighborhood-chips-bar" role="group" aria-label="Mahalle Filtresi">
                <button
                  type="button"
                  className={`neighborhood-pill ${selectedNeighborhood === 'all' ? 'active' : ''}`}
                  onClick={() => setSelectedNeighborhood('all')}
                >
                  Tüm Mahalleler
                </button>
                {neighborhoodOptions.map((n) => (
                  <button
                    key={n.name}
                    type="button"
                    className={`neighborhood-pill ${selectedNeighborhood === n.name ? 'active' : ''}`}
                    onClick={() =>
                      setSelectedNeighborhood((prev) => (prev === n.name ? 'all' : n.name))
                    }
                  >
                    <span>{n.name}</span>
                    <span className="nb-count">{n.count}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="explore-layout split-desktop">
              <div>
                {loadingListings || scanningLive ? (
                  <div className="empty-state">
                    <Radar size={28} />
                    <h3>
                      {scanningLive
                        ? 'Tüm emlak siteleri taranıyor...'
                        : 'İlanlar hazırlanıyor...'}
                    </h3>
                    <p>
                      Sahibinden, Hepsiemlak, Emlakjet, RE/MAX, Turyap ve Emlak24 taranıyor...
                    </p>
                  </div>
                ) : filteredListings.length === 0 ? (
                  <div className="empty-state">
                    <Sparkles size={26} />
                    {isAdmin && serverLiveConfigured === false ? (
                      <>
                        <h3>Yönetici: Canlı çoklu-site taramasını etkinleştirin</h3>
                        <p>
                          Yönetici Paneli’nden Tavily veya Serper.dev API anahtarınızı{' '}
                          <strong>1 kez</strong> sunucuya kaydedin; uygulamayı açan tüm kullanıcılar
                          hiçbir ayar yapmadan tüm emlak sitelerindeki ilanları otomatik görsün.
                        </p>
                        <div className="live-portals-links" style={{ justifyContent: 'center' }}>
                          <button
                            type="button"
                            className="submit-primary-btn"
                            style={{ padding: '0 18px' }}
                            onClick={() => setShowLiveSourceModal(true)}
                          >
                            Yönetici Panelini Aç
                          </button>
                        </div>
                      </>
                    ) : hasActiveAdvancedFilters ? (
                      <>
                        <h3>Seçili filtrelere uyan ilan bulunamadı</h3>
                        <p>
                          Mahalle, bütçe veya m² filtresini temizleyerek{' '}
                          <strong>{activeLocationLabel}</strong> ilanlarını yeniden görebilirsiniz.
                        </p>
                        <div className="live-portals-links" style={{ justifyContent: 'center' }}>
                          <button
                            type="button"
                            className="submit-primary-btn"
                            style={{ padding: '0 18px' }}
                            onClick={handleResetAdvancedFilters}
                          >
                            Filtreleri Temizle
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <h3>{activeLocationLabel} için tüm siteleri tarayın</h3>
                        <p>
                          Seçtiğiniz il ve ilçedeki satılık/kiralık daire ve ev ilanlarını tek
                          ekranda görmek için taramayı başlatabilir veya yukarıdaki portallardan
                          anlık geçiş yapabilirsiniz.
                        </p>
                        <div className="live-portals-links" style={{ justifyContent: 'center' }}>
                          <button
                            type="button"
                            className="submit-primary-btn"
                            style={{ padding: '0 18px' }}
                            onClick={() => runLiveMetaSearch()}
                          >
                            Tüm Sitelerde Canlı Tara
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    <div
                      className={viewMode === 'compact' ? 'listings-compact-list' : 'listings-grid'}
                    >
                      {filteredListings.map((item) => (
                        <ListingCard
                          key={item.id}
                          listing={item}
                          viewMode={viewMode}
                          isFavorite={favoriteIds.has(item.id)}
                          isSelected={selectedListingId === item.id}
                          isCompared={compareIds.has(item.id)}
                          dealInfo={getDealInfo(item, marketStats)}
                          canDelete={Boolean(user && item.ownerId === user.uid && !item.isSeed)}
                          onToggleFavorite={handleToggleFavorite}
                          onToggleCompare={handleToggleCompare}
                          onShare={handleShareListing}
                          onOpenMortgage={(l) => setMortgageListing(l)}
                          onFocusOnMap={(l) => {
                            setSelectedListingId(l.id);
                            if (!isDesktop) {
                              setActiveTab('harita');
                            }
                          }}
                          onDelete={handleDeleteOwnListing}
                        />
                      ))}
                    </div>

                    {serverLiveConfigured && !liveMetaInfo?.isDeep && (
                      <div className="deep-scan-footer">
                        <button
                          id="btn-deep-scan-more"
                          type="button"
                          className="submit-primary-btn"
                          style={{ padding: '0 22px', width: '100%', maxWidth: 420 }}
                          disabled={deepScanning || scanningLive}
                          onClick={() => runLiveMetaSearch({ deepScan: true })}
                        >
                          <RefreshCw size={16} className={deepScanning ? 'spin-icon' : ''} />
                          <span>
                            {deepScanning
                              ? 'Daha Fazla İlan Taranıyor (1+1, 2+1, 3+1, 4+1)...'
                              : 'Daha Fazla İlan Yükle (Derin Tarama)'}
                          </span>
                        </button>
                        <p className="deep-scan-hint">
                          Tüm oda tipleri ve portallarda ek tarama yaparak mevcut listeye yeni
                          ilanlar ekler.
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>

              <aside className="desktop-map-sticky" aria-label="Harita Görünümü">
                {isDesktop && (
                  <RadarMap
                    listings={filteredListings}
                    center={mapCamera.center}
                    zoom={mapCamera.zoom}
                    userLocation={userLocation}
                    radiusKm={radiusKm}
                    onRadiusChange={setRadiusKm}
                    onLocateUser={handleLocateUser}
                    onUseSampleRadarLocation={handleUseSampleRadarLocation}
                    locating={locating}
                    locationError={locationError}
                    selectedId={selectedListingId}
                    onSelectListing={(l) => setSelectedListingId(l?.id || null)}
                    favoriteIds={favoriteIds}
                    onToggleFavorite={handleToggleFavorite}
                  />
                )}
              </aside>
            </div>
          </>
        )}

        {activeTab === 'harita' && (
          <RadarMap
            listings={filteredListings}
            center={mapCamera.center}
            zoom={mapCamera.zoom}
            userLocation={userLocation}
            radiusKm={radiusKm}
            onRadiusChange={setRadiusKm}
            onLocateUser={handleLocateUser}
            onUseSampleRadarLocation={handleUseSampleRadarLocation}
            locating={locating}
            locationError={locationError}
            selectedId={selectedListingId}
            onSelectListing={(l) => setSelectedListingId(l?.id || null)}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
          />
        )}

        {activeTab === 'favoriler' && (
          <section className="panel-section">
            <h2>Favori İlanlarım ve Kayıtlı Aramalarım</h2>
            {!user ? (
              <div className="empty-state">
                <Heart size={28} />
                <h3>Favorilerinizi cihazlar arasında senkronize edin</h3>
                <p>
                  Beğendiğiniz daireleri ve sık aradığınız il/ilçe kriterlerini kaydetmek için
                  Google ile giriş yapın.
                </p>
                <button
                  type="button"
                  className="add-listing-btn"
                  onClick={() => ensureSignedIn()}
                >
                  <LogIn size={16} />
                  <span>Google ile Giriş Yap</span>
                </button>
              </div>
            ) : (
              <>
                <p className="panel-subtitle">
                  Kayıtlı aramalarınız ({savedSearches.length}) ve favori konutlarınız (
                  {favoriteListings.length})
                </p>

                {savedSearches.length > 0 && (
                  <div className="saved-search-list" style={{ marginBottom: 20 }}>
                    {savedSearches.map((s) => (
                      <div key={s.id} className="saved-search-card">
                        <div
                          className="saved-search-info"
                          onClick={() => applySavedSearch(s)}
                        >
                          <strong>{s.label}</strong>
                          <span>
                            Sıralama: {s.sortBy === 'price_asc' ? 'Ucuzdan Pahalıya' : s.sortBy === 'price_desc' ? 'Pahalıdan Ucuza' : 'Tarihe Göre'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="ghost-action-btn danger"
                          onClick={() => handleDeleteSavedSearch(s.id)}
                          aria-label="Kayıtlı aramayı sil"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {favoriteListings.length === 0 ? (
                  <div className="empty-state">
                    <Heart size={26} />
                    <h3>Henüz favori ilanınız yok</h3>
                    <p>Keşfet ekranında beğendiğiniz ilanların kalp simgesine dokunun.</p>
                  </div>
                ) : (
                  <div className="listings-grid">
                    {favoriteListings.map((item) => (
                      <ListingCard
                        key={item.id}
                        listing={item}
                        isFavorite={true}
                        isSelected={false}
                        isCompared={compareIds.has(item.id)}
                        canDelete={Boolean(item.ownerId === user.uid && !item.isSeed)}
                        onToggleFavorite={handleToggleFavorite}
                        onToggleCompare={handleToggleCompare}
                        onShare={handleShareListing}
                        onOpenMortgage={(l) => setMortgageListing(l)}
                        onFocusOnMap={(l) => {
                          setSelectedListingId(l.id);
                          setActiveTab('harita');
                        }}
                        onDelete={handleDeleteOwnListing}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {activeTab === 'kaynaklar' && (
          <section className="panel-section">
            <h2>Desteklenen Türkiye Emlak Portalları</h2>
            <p className="panel-subtitle">
              Emlak Radarı yalnızca satılık ve kiralık <strong>daire / ev</strong> kategorilerini
              listeler; dükkan, depo, işyeri ve arsa gibi ticari ilanlar otomatik olarak dışarıda
              bırakılır.
            </p>
            <div className="saved-search-list" style={{ marginBottom: 18 }}>
              {portalLinks.map((pl) => (
                <a
                  key={pl.id}
                  href={pl.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="saved-search-card"
                >
                  <div className="saved-search-info">
                    <strong>{pl.label}</strong>
                    <span>{pl.domain} · Canlı konut aramasını aç</span>
                  </div>
                  <ExternalLink size={16} />
                </a>
              ))}
            </div>
            <button
              type="button"
              className="submit-primary-btn"
              style={{ width: '100%' }}
              onClick={() => setShowAddModal(true)}
            >
              + Yeni İlan Linki veya JSON Akışı Ekle
            </button>
          </section>
        )}
      </main>

      <InstallAppSection
        canPromptInstall={Boolean(installPrompt)}
        isStandalone={isStandalone}
        onTriggerAndroidInstall={handleInstallPwa}
        onShowToast={showToast}
      />

      {compareList.length > 0 && (
        <div className="floating-compare-bar" role="region" aria-label="İlan Karşılaştırma Çubuğu">
          <button
            id="btn-open-compare"
            type="button"
            className="floating-compare-main"
            onClick={() => setShowCompareModal(true)}
          >
            <Scale size={16} />
            <span>Karşılaştır ({compareList.length}/3)</span>
          </button>
          <button
            type="button"
            className="floating-compare-clear"
            onClick={() => setCompareList([])}
            aria-label="Karşılaştırma listesini temizle"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="Ana Mobil Menü">
        <button
          id="nav-kesfet"
          type="button"
          className={`mobile-nav-btn ${activeTab === 'kesfet' ? 'active' : ''}`}
          onClick={() => setActiveTab('kesfet')}
        >
          <Compass size={20} />
          <span>Keşfet</span>
        </button>
        <button
          id="nav-harita"
          type="button"
          className={`mobile-nav-btn ${activeTab === 'harita' ? 'active' : ''}`}
          onClick={() => setActiveTab('harita')}
        >
          <MapIcon size={20} />
          <span>Harita</span>
        </button>
        <button
          id="nav-favoriler"
          type="button"
          className={`mobile-nav-btn ${activeTab === 'favoriler' ? 'active' : ''}`}
          onClick={() => setActiveTab('favoriler')}
        >
          <Heart size={20} />
          <span>Favoriler</span>
          {favorites.length > 0 && <span className="nav-badge">{favorites.length}</span>}
        </button>
        <button
          id="nav-kaynaklar"
          type="button"
          className={`mobile-nav-btn ${activeTab === 'kaynaklar' ? 'active' : ''}`}
          onClick={() => setActiveTab('kaynaklar')}
        >
          <Radar size={20} />
          <span>Portallar</span>
        </button>
      </nav>

      {showAddModal && (
        <AddListingModal
          cities={TURKEY_CITIES}
          onClose={() => setShowAddModal(false)}
          onSubmitSingle={handleCreateListing}
          onSubmitBatch={handleBatchConnectorImport}
        />
      )}

      {locationPickerMode && (
        <LocationPickerModal
          cities={TURKEY_CITIES}
          initialMode={locationPickerMode}
          selectedCitySlug={citySlug}
          selectedDistrictSlug={districtSlug}
          onSelect={(nextCitySlug, nextDistrictSlug) => {
            setCitySlug(nextCitySlug);
            setDistrictSlug(nextDistrictSlug);
            setSelectedNeighborhood('all');
            clearRadarLocation();
            recordRecentSearch(nextCitySlug, nextDistrictSlug, transactionType);
          }}
          onClose={() => setLocationPickerMode(null)}
        />
      )}

      {showLiveSourceModal && isAdmin && user && (
        <LiveSourceModal
          adminEmail={user.email || 'Yönetici'}
          getIdToken={() => user.getIdToken()}
          onConfigUpdated={(configured) => {
            setServerLiveConfigured(configured);
            if (configured) {
              lastAutoScanKeyRef.current = '';
            }
          }}
          onRunTestScan={async () => {
            await runLiveMetaSearch({ forceRefresh: true });
          }}
          onImportXmlFeed={handleImportXmlFeed}
          onClose={() => setShowLiveSourceModal(false)}
        />
      )}

      {showCompareModal && compareList.length > 0 && (
        <CompareModal
          listings={compareList}
          onRemove={(id) => {
            setCompareList((prev) => {
              const next = prev.filter((item) => item.id !== id);
              if (next.length === 0) setShowCompareModal(false);
              return next;
            });
          }}
          onClearAll={() => setCompareList([])}
          onClose={() => setShowCompareModal(false)}
        />
      )}

      {mortgageListing && (
        <MortgageModal listing={mortgageListing} onClose={() => setMortgageListing(null)} />
      )}

      {toast && (
        <div className="toast-pill" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
export default App;
