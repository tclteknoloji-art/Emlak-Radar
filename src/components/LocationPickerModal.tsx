import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, MapPin, Search, X, Check } from 'lucide-react';
import type { CityItem, TownItem } from '../types';
import { normalizeSearchTr } from '../utils/portals';

interface LocationPickerModalProps {
  cities: CityItem[];
  initialMode: 'city' | 'district';
  selectedCitySlug: string;
  selectedDistrictSlug: string;
  onSelect: (citySlug: string, districtSlug: string) => void;
  onClose: () => void;
}

const POPULAR_CITY_SLUGS = [
  'istanbul',
  'ankara',
  'izmir',
  'antalya',
  'bursa',
  'eskisehir',
  'kocaeli',
  'mugla',
  'adana',
  'konya',
];

export const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  cities,
  initialMode,
  selectedCitySlug,
  selectedDistrictSlug,
  onSelect,
  onClose,
}) => {
  const [step, setStep] = useState<'city' | 'district'>(() =>
    initialMode === 'district' && selectedCitySlug !== 'all' ? 'district' : 'city'
  );
  const [activeCitySlug, setActiveCitySlug] = useState<string>(selectedCitySlug);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeCity = useMemo(
    () => (activeCitySlug === 'all' ? null : cities.find((c) => c.slug === activeCitySlug) || null),
    [cities, activeCitySlug]
  );

  const popularCities = useMemo(
    () =>
      POPULAR_CITY_SLUGS.map((slug) => cities.find((c) => c.slug === slug)).filter(
        (c): c is CityItem => Boolean(c)
      ),
    [cities]
  );

  const normQuery = normalizeSearchTr(query);

  const filteredCities = useMemo(() => {
    if (!normQuery) return cities;
    return cities.filter((c) => normalizeSearchTr(c.name).includes(normQuery));
  }, [cities, normQuery]);

  // Allow searching ANY of Turkey's 973 districts directly from city step!
  const directDistrictMatches = useMemo(() => {
    if (step !== 'city' || normQuery.length < 2) return [];
    const results: { city: CityItem; town: TownItem }[] = [];
    for (const city of cities) {
      for (const town of city.towns) {
        if (normalizeSearchTr(town.name).includes(normQuery)) {
          results.push({ city, town });
          if (results.length >= 20) return results;
        }
      }
    }
    return results;
  }, [cities, step, normQuery]);

  const filteredTowns = useMemo(() => {
    if (!activeCity) return [];
    if (!normQuery) return activeCity.towns;
    return activeCity.towns.filter((t) => normalizeSearchTr(t.name).includes(normQuery));
  }, [activeCity, normQuery]);

  function handleChooseCity(city: CityItem) {
    setActiveCitySlug(city.slug);
    setQuery('');
    setStep('district');
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet location-picker-sheet">
        <div className="modal-header">
          <div>
            <h2 id="location-picker-title">
              {step === 'city'
                ? 'İl veya İlçe Seçin'
                : `${activeCity?.name || ''} — İlçe Seçin`}
            </h2>
            <p>
              {step === 'city'
                ? '81 il ve 973 ilçe arasından arayın veya dokunun'
                : 'Bir ilçe seçin ya da tüm ilçeleri görüntüleyin'}
            </p>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            onClick={onClose}
            aria-label="Kapat"
          >
            <X size={20} />
          </button>
        </div>

        {step === 'district' && (
          <div className="picker-breadcrumb">
            <button
              type="button"
              className="picker-back-btn"
              onClick={() => {
                setStep('city');
                setQuery('');
              }}
            >
              ← İllere Dön
            </button>
            {activeCity && (
              <button
                type="button"
                className="picker-all-district-btn"
                onClick={() => {
                  onSelect(activeCity.slug, 'all');
                  onClose();
                }}
              >
                <span>{activeCity.name} (Tüm İlçeler)</span>
                <Check size={14} />
              </button>
            )}
          </div>
        )}

        <div className="picker-search-wrap">
          <Search size={16} color="#64748B" />
          <input
            ref={inputRef}
            id="input-location-picker-search"
            type="search"
            placeholder={
              step === 'city'
                ? 'İl veya ilçe yazın (ör. İstanbul, Kadıköy, Çankaya)...'
                : `${activeCity?.name || ''} içinde ilçe ara...`
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="picker-clear-input"
              onClick={() => setQuery('')}
              aria-label="Aramayı temizle"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {step === 'city' && !normQuery && (
          <div className="picker-quick-chips">
            <button
              type="button"
              className={`picker-chip ${selectedCitySlug === 'all' ? 'active' : ''}`}
              onClick={() => {
                onSelect('all', 'all');
                onClose();
              }}
            >
              Tüm Türkiye
            </button>
            {popularCities.map((c) => (
              <button
                key={c.slug}
                type="button"
                className={`picker-chip ${selectedCitySlug === c.slug ? 'active' : ''}`}
                onClick={() => handleChooseCity(c)}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        <div className="picker-scroll-list">
          {step === 'city' ? (
            <>
              {!normQuery && (
                <button
                  type="button"
                  className={`picker-row ${selectedCitySlug === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    onSelect('all', 'all');
                    onClose();
                  }}
                >
                  <span className="picker-row-main">
                    <MapPin size={16} />
                    <strong>Tüm Türkiye (81 İl)</strong>
                  </span>
                  {selectedCitySlug === 'all' && <Check size={16} />}
                </button>
              )}

              {directDistrictMatches.length > 0 && (
                <>
                  <div className="picker-group-label">Eşleşen İlçeler</div>
                  {directDistrictMatches.map(({ city, town }) => (
                    <button
                      key={`${city.slug}-${town.slug}`}
                      type="button"
                      className={`picker-row ${
                        selectedCitySlug === city.slug && selectedDistrictSlug === town.slug
                          ? 'active'
                          : ''
                      }`}
                      onClick={() => {
                        onSelect(city.slug, town.slug);
                        onClose();
                      }}
                    >
                      <span className="picker-row-main">
                        <MapPin size={15} />
                        <span>
                          <strong>{town.name}</strong>{' '}
                          <small className="picker-row-sub">· {city.name}</small>
                        </span>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </>
              )}

              {filteredCities.length > 0 && (
                <>
                  {directDistrictMatches.length > 0 && (
                    <div className="picker-group-label">İller</div>
                  )}
                  {filteredCities.map((city) => (
                    <button
                      key={city.slug}
                      type="button"
                      className={`picker-row ${selectedCitySlug === city.slug ? 'active' : ''}`}
                      onClick={() => handleChooseCity(city)}
                    >
                      <span className="picker-row-main">
                        <span>{city.name}</span>
                        <small className="picker-row-sub">{city.towns.length} ilçe</small>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </>
              )}

              {filteredCities.length === 0 && directDistrictMatches.length === 0 && (
                <div className="picker-empty">“{query}” için eşleşen il veya ilçe bulunamadı.</div>
              )}
            </>
          ) : (
            <>
              {activeCity && !normQuery && (
                <button
                  type="button"
                  className={`picker-row ${
                    selectedCitySlug === activeCity.slug && selectedDistrictSlug === 'all'
                      ? 'active'
                      : ''
                  }`}
                  onClick={() => {
                    onSelect(activeCity.slug, 'all');
                    onClose();
                  }}
                >
                  <span className="picker-row-main">
                    <MapPin size={16} />
                    <strong>{activeCity.name} — Tüm İlçeler</strong>
                  </span>
                  {selectedCitySlug === activeCity.slug && selectedDistrictSlug === 'all' && (
                    <Check size={16} />
                  )}
                </button>
              )}

              {filteredTowns.map((town) => {
                const isSelected =
                  activeCity?.slug === selectedCitySlug && selectedDistrictSlug === town.slug;
                return (
                  <button
                    key={town.slug}
                    type="button"
                    className={`picker-row ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      if (activeCity) onSelect(activeCity.slug, town.slug);
                      onClose();
                    }}
                  >
                    <span className="picker-row-main">
                      <span>{town.name}</span>
                    </span>
                    {isSelected ? <Check size={16} /> : <ChevronRight size={16} />}
                  </button>
                );
              })}

              {filteredTowns.length === 0 && (
                <div className="picker-empty">“{query}” için ilçe bulunamadı.</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
