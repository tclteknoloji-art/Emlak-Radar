import React, { useMemo, useState } from 'react';
import { Calculator, ExternalLink, X } from 'lucide-react';
import type { Listing } from '../types';
import { calculateMortgage } from '../utils/marketStats';
import { formatPriceTRY } from '../utils/portals';

interface MortgageModalProps {
  listing: Listing;
  onClose: () => void;
}

const TERM_OPTIONS = [36, 60, 96, 120];
const DOWN_OPTIONS = [20, 30, 40, 50];

export const MortgageModal: React.FC<MortgageModalProps> = ({ listing, onClose }) => {
  const basePrice = typeof listing.price === 'number' && listing.price > 0 ? listing.price : 4000000;
  const [downPct, setDownPct] = useState<number>(20);
  const [months, setMonths] = useState<number>(120);
  const [monthlyRate, setMonthlyRate] = useState<string>('2.89');

  const rateNum = useMemo(() => {
    const parsed = parseFloat(monthlyRate.replace(',', '.'));
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 15 ? parsed : 2.89;
  }, [monthlyRate]);

  const result = useMemo(
    () => calculateMortgage(basePrice, downPct, months, rateNum),
    [basePrice, downPct, months, rateNum]
  );

  const fmt = (val: number) => `${new Intl.NumberFormat('tr-TR').format(val)} ₺`;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mortgage-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div>
            <h2 id="mortgage-modal-title">
              <Calculator size={18} className="inline-icon" /> Konut Kredisi Hesapla
            </h2>
            <p className="mortgage-listing-sub">
              {listing.title} · <strong>{formatPriceTRY(basePrice, 'satilik')}</strong>
            </p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Kapat">
            <X size={20} />
          </button>
        </div>

        <div className="mortgage-result-hero">
          <div className="mortgage-hero-main">
            <span>Tahmini Aylık Taksit</span>
            <strong>{fmt(result.monthlyPayment)}</strong>
          </div>
          <div className="mortgage-hero-grid">
            <div>
              <span>Peşinat (%{downPct})</span>
              <strong>{fmt(result.downPayment)}</strong>
            </div>
            <div>
              <span>Kredi Tutarı</span>
              <strong>{fmt(result.loanAmount)}</strong>
            </div>
            <div>
              <span>Toplam Geri Ödeme</span>
              <strong>{fmt(result.totalPayment)}</strong>
            </div>
          </div>
        </div>

        <div className="modal-form" style={{ marginTop: 14 }}>
          <div className="field-group">
            <span>Peşinat Oranı</span>
            <div className="preset-pill-row">
              {DOWN_OPTIONS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className={`radius-pill ${downPct === pct ? 'active' : ''}`}
                  onClick={() => setDownPct(pct)}
                >
                  %{pct}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <span>Vade (Ay)</span>
            <div className="preset-pill-row">
              {TERM_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`radius-pill ${months === m ? 'active' : ''}`}
                  onClick={() => setMonths(m)}
                >
                  {m} Ay ({m / 12} Yıl)
                </button>
              ))}
            </div>
          </div>

          <label className="field-group">
            <span>Aylık Faiz Oranı (%)</span>
            <input
              type="text"
              inputMode="decimal"
              value={monthlyRate}
              onChange={(e) => setMonthlyRate(e.target.value)}
              placeholder="2.89"
            />
            <small className="connector-hint">
              Bankaların güncel aylık konut kredisi oranına göre düzenleyebilirsiniz. Tahmini
              hesaplamadır; dosya masrafı ve sigorta hariçtir.
            </small>
          </label>

          <div className="install-guide-actions">
            <button
              type="button"
              className="ghost-action-btn"
              style={{ height: 44 }}
              onClick={onClose}
            >
              Kapat
            </button>
            <a
              href={listing.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="submit-primary-btn"
              style={{ flex: 1, textDecoration: 'none' }}
            >
              <span>İlana Git ({listing.portalLabel})</span>
              <ExternalLink size={15} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
