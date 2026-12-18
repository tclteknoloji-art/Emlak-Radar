import type { Listing } from '../types';

export interface MarketStats {
  pricedCount: number;
  medianPrice: number | null;
  avgPrice: number | null;
  minPrice: number | null;
  minPriceListingId: string | null;
  avgPricePerSqm: number | null;
  dealListingIds: Set<string>;
}

export interface DealInfo {
  discountPct: number;
  label: string;
}

export function computeMarketStats(listings: Listing[]): MarketStats {
  const priced = listings.filter(
    (item): item is Listing & { price: number } =>
      typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0
  );

  if (priced.length === 0) {
    return {
      pricedCount: 0,
      medianPrice: null,
      avgPrice: null,
      minPrice: null,
      minPriceListingId: null,
      avgPricePerSqm: null,
      dealListingIds: new Set(),
    };
  }

  const sortedByPrice = [...priced].sort((a, b) => a.price - b.price);
  const mid = Math.floor(sortedByPrice.length / 2);
  const medianPrice =
    sortedByPrice.length % 2 === 1
      ? sortedByPrice[mid].price
      : Math.round((sortedByPrice[mid - 1].price + sortedByPrice[mid].price) / 2);

  const sum = sortedByPrice.reduce((acc, l) => acc + l.price, 0);
  const avgPrice = Math.round(sum / sortedByPrice.length);
  const cheapest = sortedByPrice[0];

  const withSqm = priced.filter((l) => typeof l.areaSqm === 'number' && l.areaSqm >= 25);
  const avgPricePerSqm =
    withSqm.length > 0
      ? Math.round(
          withSqm.reduce((acc, l) => acc + l.price / l.areaSqm, 0) / withSqm.length
        )
      : null;

  const dealListingIds = new Set<string>();
  if (priced.length >= 4 && medianPrice > 0) {
    for (const item of priced) {
      const ratio = item.price / medianPrice;
      // Between 35% and 85% of median => genuine below-market deal (excludes obvious data typos)
      if (ratio >= 0.35 && ratio <= 0.85) {
        dealListingIds.add(item.id);
      }
    }
  }

  return {
    pricedCount: priced.length,
    medianPrice,
    avgPrice,
    minPrice: cheapest.price,
    minPriceListingId: cheapest.id,
    avgPricePerSqm,
    dealListingIds,
  };
}

export function getDealInfo(listing: Listing, stats: MarketStats): DealInfo | null {
  if (
    !stats.medianPrice ||
    !stats.dealListingIds.has(listing.id) ||
    typeof listing.price !== 'number'
  ) {
    return null;
  }
  const discountPct = Math.round(((stats.medianPrice - listing.price) / stats.medianPrice) * 100);
  if (discountPct < 15) return null;
  return {
    discountPct,
    label: `Fırsat · %${discountPct} Altında`,
  };
}

export interface MortgageResult {
  downPayment: number;
  loanAmount: number;
  monthlyPayment: number;
  totalPayment: number;
  totalInterest: number;
}

export function calculateMortgage(
  price: number,
  downPaymentPct: number,
  months: number,
  monthlyRatePct: number
): MortgageResult {
  const safePrice = Math.max(0, Number(price) || 0);
  const clampedDownPct = Math.min(Math.max(downPaymentPct, 0), 90);
  const safeMonths = Math.max(1, Math.round(months));
  const downPayment = Math.round(safePrice * (clampedDownPct / 100));
  const loanAmount = Math.max(0, safePrice - downPayment);
  const r = Math.max(0, monthlyRatePct) / 100;

  let monthlyPayment = 0;
  if (loanAmount > 0) {
    if (r === 0) {
      monthlyPayment = Math.round(loanAmount / safeMonths);
    } else {
      const factor = Math.pow(1 + r, safeMonths);
      monthlyPayment = Math.round((loanAmount * r * factor) / (factor - 1));
    }
  }

  const totalPayment = monthlyPayment * safeMonths;
  const totalInterest = Math.max(0, totalPayment - loanAmount);
  return {
    downPayment,
    loanAmount,
    monthlyPayment,
    totalPayment,
    totalInterest,
  };
}
