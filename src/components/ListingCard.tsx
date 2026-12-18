import React from 'react';
import {
  Calculator,
  Calendar,
  ExternalLink,
  Heart,
  Home,
  MapPin,
  Maximize2,
  Scale,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Listing } from '../types';
import type { DealInfo } from '../utils/marketStats';
import {
  formatPriceTRY,
  formatRelativeDateTr,
  PORTAL_META,
  PROPERTY_TYPE_LABEL,
} from '../utils/portals';

interface ListingCardProps {
  listing: Listing;
  isFavorite: boolean;
  isSelected: boolean;
  isCompared: boolean;
  dealInfo?: DealInfo | null;
  canDelete: boolean;
  onToggleFavorite: (listing: Listing) => void;
  onToggleCompare: (listing: Listing) => void;
  onShare: (listing: Listing) => void;
  onOpenMortgage?: (listing: Listing) => void;
  onFocusOnMap: (listing: Listing) => void;
  onDelete?: (listing: Listing) => void;
}

export const ListingCard: React.FC<ListingCardProps> = ({
  listing,
  isFavorite,
  isSelected,
  isCompared,
  dealInfo,
  canDelete,
  onToggleFavorite,
  onToggleCompare,
  onShare,
  onOpenMortgage,
  onFocusOnMap,
  onDelete,
}) => {
  const portal = PORTAL_META[listing.portal] || PORTAL_META.emlak24;
  const pricePerSqm =
    listing.transactionType === 'satilik' &&
    typeof listing.price === 'number' &&
    listing.price > 0 &&
    listing.areaSqm > 0
      ? Math.round(listing.price / listing.areaSqm)
      : null;

  return (
    <article className={`listing-card ${isSelected ? 'selected' : ''}`}>
      <div className="listing-media-wrap">
        <a
          href={listing.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="listing-media-link"
          aria-label={`${listing.title} ilanını ${listing.portalLabel} sitesinde aç`}
        >
          <img
            src={listing.imageUrl || '/images/istanbul-daire.jpg'}
            alt={listing.title}
            className="listing-photo"
            loading="lazy"
          />
        </a>
        <div className="listing-top-badges">
          <span
            className="portal-chip"
            style={{ background: portal.badgeBg, color: portal.badgeText }}
          >
            <span className="portal-dot" style={{ background: portal.accent }} />
            {listing.portalLabel}
          </span>
          <span className={`tx-chip ${listing.transactionType}`}>
            {listing.transactionType === 'satilik' ? 'Satılık' : 'Kiralık'}
          </span>
          {dealInfo && (
            <span className="deal-badge-chip" title="Bölge medyan fiyatının altında">
              <Sparkles size={11} />
              <span>{dealInfo.label}</span>
            </span>
          )}
        </div>

        <button
          type="button"
          className={`card-fav-btn ${isFavorite ? 'saved' : ''}`}
          onClick={() => onToggleFavorite(listing)}
          aria-label={isFavorite ? 'Favorilerden çıkar' : 'Favorilere kaydet'}
        >
          <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>

        {typeof listing.distanceKm === 'number' && (
          <span className="distance-pill">{listing.distanceKm.toFixed(1)} km yakın</span>
        )}
      </div>

      <div className="listing-body">
        <div className="listing-price-row">
          <strong className="listing-price">
            {formatPriceTRY(listing.price, listing.transactionType)}
          </strong>
          {pricePerSqm !== null && (
            <span className="price-sqm">
              {new Intl.NumberFormat('tr-TR').format(pricePerSqm)} ₺/m²
            </span>
          )}
        </div>

        <a
          href={listing.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="listing-title-link"
        >
          <h3>{listing.title}</h3>
        </a>

        <p className="listing-address">
          <MapPin size={14} />
          <span>{listing.addressText}</span>
        </p>

        {listing.snippet && <p className="listing-snippet">{listing.snippet}</p>}

        <div className="listing-specs">
          <span>
            <Home size={13} />
            {listing.rooms}
          </span>
          {listing.areaSqm > 0 && (
            <span>
              <Maximize2 size={13} />
              {listing.areaSqm} m²
            </span>
          )}
          <span>{PROPERTY_TYPE_LABEL[listing.propertyType]}</span>
          {listing.floor && <span>{listing.floor}</span>}
        </div>

        <div className="listing-quick-tools">
          <button
            type="button"
            className={`card-tool-btn ${isCompared ? 'active' : ''}`}
            onClick={() => onToggleCompare(listing)}
          >
            <Scale size={13} />
            <span>{isCompared ? 'Karşılaştırmada' : 'Karşılaştır'}</span>
          </button>

          {listing.transactionType === 'satilik' &&
            typeof listing.price === 'number' &&
            listing.price > 0 &&
            onOpenMortgage && (
              <button
                type="button"
                className="card-tool-btn"
                onClick={() => onOpenMortgage(listing)}
              >
                <Calculator size={13} />
                <span>Kredi</span>
              </button>
            )}

          <button
            type="button"
            className="card-tool-btn"
            onClick={() => onShare(listing)}
            aria-label="İlanı paylaş"
          >
            <Share2 size={13} />
            <span>Paylaş</span>
          </button>
        </div>

        <div className="listing-footer">
          <span className="listing-date">
            <Calendar size={13} />
            {formatRelativeDateTr(listing.publishedAt)}
          </span>

          <div className="listing-actions">
            {canDelete && onDelete && (
              <button
                type="button"
                className="ghost-action-btn danger"
                onClick={() => onDelete(listing)}
                title="Eklediğim ilanı sil"
              >
                <Trash2 size={14} />
              </button>
            )}
            <button
              type="button"
              className="ghost-action-btn"
              onClick={() => onFocusOnMap(listing)}
            >
              Haritada Gör
            </button>
            <a
              href={listing.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="primary-go-btn"
            >
              <span>İlana Git</span>
              <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
};
