import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
} from '@vis.gl/react-google-maps';
import { Crosshair, ExternalLink, Heart, MapPin, Navigation } from 'lucide-react';
import type { Listing } from '../types';
import {
  formatPriceTRY,
  formatShortPricePin,
  PORTAL_META,
  PROPERTY_TYPE_LABEL,
} from '../utils/portals';

interface RadarMapProps {
  listings: Listing[];
  center: { lat: number; lng: number };
  zoom: number;
  userLocation: { lat: number; lng: number } | null;
  radiusKm: number | null;
  onRadiusChange: (km: number | null) => void;
  onLocateUser: () => void;
  onUseSampleRadarLocation: () => void;
  locating: boolean;
  locationError: string | null;
  selectedId: string | null;
  onSelectListing: (listing: Listing | null) => void;
  onPickRadarPoint?: (lat: number, lng: number) => void;
  favoriteIds: Set<string>;
  onToggleFavorite: (listing: Listing) => void;
}

function CameraController({
  center,
  zoom,
}: {
  center: { lat: number; lng: number };
  zoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo(center);
    map.setZoom(zoom);
  }, [map, center.lat, center.lng, zoom]);
  return null;
}

const RADIUS_OPTIONS: { value: number | null; label: string }[] = [
  { value: 5, label: '5 km' },
  { value: 15, label: '15 km' },
  { value: 30, label: '30 km' },
  { value: 100, label: '100 km' },
  { value: null, label: 'Tümü' },
];

export const RadarMap: React.FC<RadarMapProps> = ({
  listings,
  center,
  zoom,
  userLocation,
  radiusKm,
  onRadiusChange,
  onLocateUser,
  onUseSampleRadarLocation,
  locating,
  locationError,
  selectedId,
  onSelectListing,
  onPickRadarPoint,
  favoriteIds,
  onToggleFavorite,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const win = window as unknown as { gm_authFailure?: () => void };
    win.gm_authFailure = () => {
      setAuthError(
        'Harita servisi doğrulanamadı (gm_authFailure). API anahtarı kısıtlamalarını ve harita kotasını kontrol edin.'
      );
    };
    return () => {
      delete win.gm_authFailure;
    };
  }, []);

  const selectedListing = listings.find((l) => l.id === selectedId) || null;

  return (
    <div className="radar-map-shell">
      <div className="radar-map-toolbar">
        <button
          id="btn-locate-radar"
          type="button"
          className={`radar-gps-btn ${userLocation ? 'active' : ''}`}
          onClick={onLocateUser}
          disabled={locating}
        >
          <Crosshair size={16} />
          <span>{locating ? 'Konum alınıyor...' : userLocation ? 'Konum Güncelle' : 'Yakınımdakileri Bul'}</span>
        </button>

        {!userLocation && (
          <button
            id="btn-sample-radar"
            type="button"
            className="radar-sample-btn"
            onClick={onUseSampleRadarLocation}
            title="İstanbul Kadıköy merkezli örnek yakın konum radarı"
          >
            <Navigation size={14} />
            <span>Kadıköy Radarı</span>
          </button>
        )}

        {userLocation && (
          <div className="radar-radius-group" role="group" aria-label="Radar yarıçapı">
            {RADIUS_OPTIONS.map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                className={`radius-pill ${radiusKm === opt.value ? 'active' : ''}`}
                onClick={() => onRadiusChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {locationError && (
        <div className="map-inline-alert" role="alert">
          <span>{locationError}</span>
          <button type="button" className="alert-link-btn" onClick={onUseSampleRadarLocation}>
            Kadıköy Konumunu Dene
          </button>
        </div>
      )}

      {!apiKey || authError ? (
        <div className="map-error-box" role="alert">
          <MapPin size={24} />
          <div>
            <strong>Harita yüklenemedi</strong>
            <p>
              {authError ||
                'Google Maps API anahtarı yapılandırılmamış (VITE_GOOGLE_MAPS_API_KEY).'}
            </p>
          </div>
        </div>
      ) : (
        <div className="map-canvas-container">
          <APIProvider apiKey={apiKey} language="tr" region="TR">
            <GoogleMap
              defaultCenter={center}
              defaultZoom={zoom}
              mapId={mapId}
              internalUsageAttributionIds={['gmp_git_agentskills_v1']}
              gestureHandling="greedy"
              disableDefaultUI={false}
              streetViewControl={false}
              fullscreenControl={false}
              style={{ width: '100%', height: '100%' }}
              onClick={(ev) => {
                if (selectedId) {
                  onSelectListing(null);
                  return;
                }
                const latLng = ev.detail?.latLng;
                if (latLng && onPickRadarPoint) {
                  onPickRadarPoint(latLng.lat, latLng.lng);
                }
              }}
            >
              <CameraController center={center} zoom={zoom} />

              {userLocation && (
                <AdvancedMarker position={userLocation} title="Konumunuz">
                  <div className="user-radar-dot" aria-label="Konumunuz">
                    <span className="user-radar-pulse" />
                    <span className="user-radar-core" />
                  </div>
                </AdvancedMarker>
              )}

              {listings.map((item) => {
                const portal = PORTAL_META[item.portal] || PORTAL_META.emlak24;
                const isSelected = item.id === selectedId;
                return (
                  <AdvancedMarker
                    key={item.id}
                    position={{ lat: item.lat, lng: item.lng }}
                    title={item.title}
                    zIndex={isSelected ? 50 : 10}
                    onClick={() => onSelectListing(item)}
                  >
                    <div
                      className={`price-map-pin ${isSelected ? 'selected' : ''}`}
                      style={{
                        borderColor: isSelected ? '#0F172A' : portal.accent,
                      }}
                    >
                      <span
                        className="pin-portal-dot"
                        style={{ backgroundColor: portal.accent }}
                      />
                      <span>{formatShortPricePin(item.price)}</span>
                    </div>
                  </AdvancedMarker>
                );
              })}

              {selectedListing && (
                <InfoWindow
                  position={{ lat: selectedListing.lat, lng: selectedListing.lng }}
                  pixelOffset={[0, -34]}
                  onCloseClick={() => onSelectListing(null)}
                >
                  <div className="map-infowindow-card">
                    <div className="infowindow-top">
                      <span
                        className="portal-chip"
                        style={{
                          background: (PORTAL_META[selectedListing.portal] || PORTAL_META.emlak24).badgeBg,
                          color: (PORTAL_META[selectedListing.portal] || PORTAL_META.emlak24).badgeText,
                        }}
                      >
                        {selectedListing.portalLabel}
                      </span>
                      <button
                        type="button"
                        className={`icon-fav-btn ${favoriteIds.has(selectedListing.id) ? 'saved' : ''}`}
                        onClick={() => onToggleFavorite(selectedListing)}
                        aria-label="Favorilere ekle"
                      >
                        <Heart
                          size={15}
                          fill={favoriteIds.has(selectedListing.id) ? 'currentColor' : 'none'}
                        />
                      </button>
                    </div>
                    <strong className="infowindow-price">
                      {formatPriceTRY(selectedListing.price, selectedListing.transactionType)}
                    </strong>
                    <p className="infowindow-title">{selectedListing.title}</p>
                    <p className="infowindow-meta">
                      {selectedListing.rooms}
                      {selectedListing.areaSqm > 0 ? ` · ${selectedListing.areaSqm} m²` : ''} ·{' '}
                      {PROPERTY_TYPE_LABEL[selectedListing.propertyType]}
                      {typeof selectedListing.distanceKm === 'number'
                        ? ` · ${selectedListing.distanceKm.toFixed(1)} km`
                        : ''}
                    </p>
                    <p className="infowindow-addr">{selectedListing.addressText}</p>
                    <a
                      href={selectedListing.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="infowindow-cta"
                    >
                      <span>{selectedListing.portalLabel} sitesinde aç</span>
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        </div>
      )}
    </div>
  );
};
