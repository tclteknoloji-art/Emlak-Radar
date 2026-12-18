import React from 'react';
import { ExternalLink, Scale, Trash2, X } from 'lucide-react';
import type { Listing } from '../types';
import { formatPriceTRY, PORTAL_META, PROPERTY_TYPE_LABEL } from '../utils/portals';

interface CompareModalProps {
  listings: Listing[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export const CompareModal: React.FC<CompareModalProps> = ({
  listings,
  onRemove,
  onClearAll,
  onClose,
}) => {
  const validPrices = listings
    .map((l) => l.price)
    .filter((p): p is number => typeof p === 'number' && p > 0);
  const lowestPrice = validPrices.length > 0 ? Math.min(...validPrices) : null;

  const validAreas = listings.map((l) => l.areaSqm).filter((a) => a > 0);
  const largestArea = validAreas.length > 0 ? Math.max(...validAreas) : null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet modal-sheet-wide">
        <div className="modal-header">
          <div>
            <h2 id="compare-modal-title">
              <Scale size={18} className="inline-icon" /> İlan Karşılaştırma ({listings.length}/3)
            </h2>
            <p>Farklı portallardaki seçili konutları yan yana inceleyin.</p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Kapat">
            <X size={20} />
          </button>
        </div>

        <div className="compare-grid">
          {listings.map((item) => {
            const portal = PORTAL_META[item.portal] || PORTAL_META.emlak24;
            const isCheapest =
              lowestPrice !== null &&
              typeof item.price === 'number' &&
              item.price === lowestPrice &&
              listings.length > 1;
            const isLargest =
              largestArea !== null && item.areaSqm === largestArea && listings.length > 1;
            const pricePerSqm =
              item.transactionType === 'satilik' &&
              typeof item.price === 'number' &&
              item.price > 0 &&
              item.areaSqm > 0
                ? Math.round(item.price / item.areaSqm)
                : null;

            return (
              <article key={item.id} className="compare-card">
                <div className="compare-card-top">
                  <span
                    className="portal-chip"
                    style={{ background: portal.badgeBg, color: portal.badgeText }}
                  >
                    <span className="portal-dot" style={{ background: portal.accent }} />
                    {item.portalLabel}
                  </span>
                  <button
                    type="button"
                    className="admin-inline-remove"
                    onClick={() => onRemove(item.id)}
                    aria-label="Karşılaştırmadan çıkar"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <h3 className="compare-card-title">{item.title}</h3>

                <dl className="compare-specs">
                  <div>
                    <dt>Fiyat</dt>
                    <dd className={isCheapest ? 'compare-win' : ''}>
                      {formatPriceTRY(item.price, item.transactionType)}
                      {isCheapest && <span className="compare-win-tag">En Uygun</span>}
                    </dd>
                  </div>
                  <div>
                    <dt>Oda</dt>
                    <dd>{item.rooms}</dd>
                  </div>
                  <div>
                    <dt>Alan</dt>
                    <dd className={isLargest ? 'compare-win' : ''}>
                      {item.areaSqm > 0 ? `${item.areaSqm} m²` : 'Belirtilmemiş'}
                      {isLargest && <span className="compare-win-tag">En Geniş</span>}
                    </dd>
                  </div>
                  <div>
                    <dt>Birim m²</dt>
                    <dd>
                      {pricePerSqm
                        ? `${new Intl.NumberFormat('tr-TR').format(pricePerSqm)} ₺/m²`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Konut Tipi</dt>
                    <dd>{PROPERTY_TYPE_LABEL[item.propertyType]}</dd>
                  </div>
                  <div>
                    <dt>Konum</dt>
                    <dd>{item.addressText}</dd>
                  </div>
                </dl>

                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="primary-go-btn"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 'auto' }}
                >
                  <span>İlana Git</span>
                  <ExternalLink size={14} />
                </a>
              </article>
            );
          })}
        </div>

        <div className="install-guide-actions" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="ghost-action-btn danger"
            style={{ height: 42 }}
            onClick={() => {
              onClearAll();
              onClose();
            }}
          >
            Listeyi Temizle
          </button>
          <button
            type="button"
            className="submit-primary-btn"
            style={{ flex: 1 }}
            onClick={onClose}
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
};
