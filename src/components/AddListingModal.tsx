import React, { useMemo, useState } from 'react';
import { Link2, UploadCloud, X, CheckCircle2, AlertCircle } from 'lucide-react';
import type { CityItem, PropertyType, TransactionType } from '../types';
import {
  detectPortalFromUrlClient,
  isTitleResidential,
  PORTAL_META,
  PROPERTY_TYPE_OPTIONS,
} from '../utils/portals';

interface AddListingModalProps {
  cities: CityItem[];
  onClose: () => void;
  onSubmitSingle: (payload: Record<string, unknown>) => Promise<void>;
  onSubmitBatch: (items: Record<string, unknown>[]) => Promise<{ imported: number; rejected: number }>;
}

const SAMPLE_FEED_JSON = JSON.stringify(
  [
    {
      title: 'Kadıköy Moda Cadde Yakını Yenilenmiş 2+1 Satılık Daire',
      sourceUrl: 'https://www.sahibinden.com/satilik-daire/istanbul-kadikoy',
      transactionType: 'satilik',
      propertyType: 'daire',
      price: 8950000,
      city: 'İstanbul',
      district: 'Kadıköy',
      neighborhood: 'Moda',
      rooms: '2+1',
      areaSqm: 100,
      lat: 40.9841,
      lng: 29.0265,
    },
  ],
  null,
  2
);

export const AddListingModal: React.FC<AddListingModalProps> = ({
  cities,
  onClose,
  onSubmitSingle,
  onSubmitBatch,
}) => {
  const [tab, setTab] = useState<'single' | 'connector'>('single');
  const [sourceUrl, setSourceUrl] = useState('');
  const [title, setTitle] = useState('');
  const [transactionType, setTransactionType] = useState<TransactionType>('satilik');
  const [propertyType, setPropertyType] = useState<PropertyType>('daire');
  const [price, setPrice] = useState('');
  const [rooms, setRooms] = useState('2+1');
  const [areaSqm, setAreaSqm] = useState('105');
  const [citySlug, setCitySlug] = useState('istanbul');
  const [districtSlug, setDistrictSlug] = useState('kadikoy');
  const [neighborhood, setNeighborhood] = useState('');

  const [jsonFeed, setJsonFeed] = useState(SAMPLE_FEED_JSON);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedCity = useMemo(
    () => cities.find((c) => c.slug === citySlug) || cities[0],
    [cities, citySlug]
  );

  const selectedDistrict = useMemo(
    () => selectedCity?.towns.find((t) => t.slug === districtSlug) || selectedCity?.towns[0],
    [selectedCity, districtSlug]
  );

  const detectedPortal = detectPortalFromUrlClient(sourceUrl);

  async function handleSingleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!detectedPortal) {
      setError('Lütfen geçerli bir Sahibinden, Hepsiemlak, Emlakjet veya Emlak24 ilanı URL’si girin.');
      return;
    }
    if (!title.trim() || !isTitleResidential(title)) {
      setError('Yalnızca daire ve ev (konut) ilanları eklenebilir. Dükkan, depo, işyeri gibi ticari ilanlar kabul edilmez.');
      return;
    }
    const numericPrice = Number(price.replace(/[^\d]/g, ''));
    if (!numericPrice || numericPrice <= 0) {
      setError('Geçerli bir TL fiyat girin.');
      return;
    }

    setBusy(true);
    try {
      const jitterLat = (Math.random() - 0.5) * 0.012;
      const jitterLng = (Math.random() - 0.5) * 0.012;
      await onSubmitSingle({
        title: title.trim(),
        portal: detectedPortal,
        sourceUrl: sourceUrl.trim(),
        transactionType,
        propertyType,
        price: numericPrice,
        rooms: rooms.trim() || '2+1',
        areaSqm: Number(areaSqm) || 100,
        city: selectedCity.name,
        district: selectedDistrict?.name || selectedCity.name,
        neighborhood: neighborhood.trim() || `${selectedDistrict?.name || selectedCity.name} Merkez`,
        lat: (selectedDistrict?.latitude ?? selectedCity.latitude) + jitterLat,
        lng: (selectedDistrict?.longitude ?? selectedCity.longitude) + jitterLng,
        imageUrl: transactionType === 'kiralik' ? '/images/modern-kiralik.jpg' : '/images/istanbul-daire.jpg',
      });
      setSuccess('İlan radara eklendi ve tüm kullanıcılar için listelendi.');
      setSourceUrl('');
      setTitle('');
      setPrice('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İlan eklenirken hata oluştu.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonFeed);
      if (!Array.isArray(parsed)) throw new Error('JSON bir dizi ([...]) olmalıdır.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Geçersiz JSON formatı.');
      return;
    }

    setBusy(true);
    try {
      const result = await onSubmitBatch(parsed as Record<string, unknown>[]);
      setSuccess(
        `${result.imported} konut ilanı başarıyla içe aktarıldı${
          result.rejected > 0 ? ` (${result.rejected} ticari/geçersiz kayıt filtrelendi)` : ''
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toplu aktarım başarısız oldu.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-modal-title">
      <div className="modal-sheet">
        <div className="modal-header">
          <div>
            <h2 id="add-modal-title">Radara Konut İlanı Ekle</h2>
            <p>Sadece daire, rezidans ve ev ilanları kabul edilir.</p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Kapat">
            <X size={20} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={tab === 'single' ? 'active' : ''}
            onClick={() => {
              setTab('single');
              setError(null);
              setSuccess(null);
            }}
          >
            <Link2 size={15} />
            <span>İlan Linki Ekle</span>
          </button>
          <button
            type="button"
            className={tab === 'connector' ? 'active' : ''}
            onClick={() => {
              setTab('connector');
              setError(null);
              setSuccess(null);
            }}
          >
            <UploadCloud size={15} />
            <span>JSON / Apify Akışı</span>
          </button>
        </div>

        {error && (
          <div className="form-banner error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="form-banner success" role="status">
            <CheckCircle2 size={16} />
            <span>{success}</span>
          </div>
        )}

        {tab === 'single' ? (
          <form className="modal-form" onSubmit={handleSingleSubmit}>
            <label className="field-group">
              <span>Portal İlan Linki (Sahibinden, Hepsiemlak, Emlakjet, Emlak24)</span>
              <input
                type="url"
                required
                placeholder="https://www.sahibinden.com/ilan/..."
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
              />
              {detectedPortal && (
                <small className="portal-detected">
                  Algılanan kaynak: <strong>{PORTAL_META[detectedPortal].label}</strong>
                </small>
              )}
            </label>

            <label className="field-group">
              <span>İlan Başlığı</span>
              <input
                type="text"
                required
                maxLength={180}
                placeholder="Örn: Kadıköy Sahil Yakını Ferah 3+1 Daire"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <div className="form-grid-2">
              <label className="field-group">
                <span>İlan Türü</span>
                <select
                  value={transactionType}
                  onChange={(e) => setTransactionType(e.target.value as TransactionType)}
                >
                  <option value="satilik">Satılık</option>
                  <option value="kiralik">Kiralık</option>
                </select>
              </label>

              <label className="field-group">
                <span>Konut Tipi</span>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                >
                  {PROPERTY_TYPE_OPTIONS.filter((o) => o.value !== 'all').map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-grid-3">
              <label className="field-group">
                <span>Fiyat (₺)</span>
                <input
                  type="number"
                  required
                  min={1000}
                  placeholder={transactionType === 'kiralik' ? '32000' : '6500000'}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
              <label className="field-group">
                <span>Oda</span>
                <input
                  type="text"
                  maxLength={16}
                  value={rooms}
                  onChange={(e) => setRooms(e.target.value)}
                />
              </label>
              <label className="field-group">
                <span>Net m²</span>
                <input
                  type="number"
                  min={20}
                  max={2500}
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(e.target.value)}
                />
              </label>
            </div>

            <div className="form-grid-2">
              <label className="field-group">
                <span>İl</span>
                <select
                  value={citySlug}
                  onChange={(e) => {
                    const nextSlug = e.target.value;
                    setCitySlug(nextSlug);
                    const found = cities.find((c) => c.slug === nextSlug);
                    setDistrictSlug(found?.towns[0]?.slug || '');
                  }}
                >
                  {cities.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field-group">
                <span>İlçe</span>
                <select
                  value={districtSlug}
                  onChange={(e) => setDistrictSlug(e.target.value)}
                >
                  {(selectedCity?.towns || []).map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="field-group">
              <span>Mahalle / Semt</span>
              <input
                type="text"
                maxLength={80}
                placeholder="Örn: Caferağa Mah."
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
              />
            </label>

            <button type="submit" className="submit-primary-btn" disabled={busy}>
              {busy ? 'Kaydediliyor...' : 'Konut İlanını Radara Ekle'}
            </button>
          </form>
        ) : (
          <form className="modal-form" onSubmit={handleBatchSubmit}>
            <p className="connector-hint">
              Apify veri seti çıktınızı veya emlak ofisi JSON akışınızı yapıştırın. Sistem ticari
              ilanları (dükkan, depo, işyeri) otomatik olarak eler ve yalnızca konut ilanlarını
              ekler.
            </p>
            <label className="field-group">
              <span>Harici İlan JSON Dizisi (en fazla 50 kayıt)</span>
              <textarea
                rows={9}
                value={jsonFeed}
                onChange={(e) => setJsonFeed(e.target.value)}
                className="code-textarea"
              />
            </label>
            <button type="submit" className="submit-primary-btn" disabled={busy}>
              {busy ? 'Aktarılıyor...' : 'Konut İlanlarını İçe Aktar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
