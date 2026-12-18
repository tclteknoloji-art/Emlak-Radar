import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Rss, Sparkles, X, AlertCircle } from 'lucide-react';

export type LiveSearchProvider = 'serper' | 'tavily';

interface LiveSourceModalProps {
  currentProvider: LiveSearchProvider;
  hasSavedKey: boolean;
  onSaveKey: (provider: LiveSearchProvider, apiKey: string) => void;
  onClearKey: () => void;
  onImportXmlFeed: (feedUrl: string) => Promise<{ imported: number; rejected: number }>;
  onClose: () => void;
}

export const LiveSourceModal: React.FC<LiveSourceModalProps> = ({
  currentProvider,
  hasSavedKey,
  onSaveKey,
  onClearKey,
  onImportXmlFeed,
  onClose,
}) => {
  const [tab, setTab] = useState<'meta' | 'xml'>('meta');
  const [provider, setProvider] = useState<LiveSearchProvider>(currentProvider);
  const [apiKey, setApiKey] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = apiKey.trim();
    if (trimmed.length < 10) {
      setError('Lütfen geçerli bir ücretsiz API anahtarı yapıştırın.');
      return;
    }
    onSaveKey(provider, trimmed);
    onClose();
  }

  async function handleXmlSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await onImportXmlFeed(feedUrl.trim());
      setSuccess(
        `${res.imported} konut ilanı XML beslemesinden aktarıldı${
          res.rejected > 0 ? ` (${res.rejected} ticari/eksik kayıt elendi)` : ''
        }.`
      );
      setFeedUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'XML beslemesi aktarılamadı.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-source-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div>
            <h2 id="live-source-title">Ücretsiz Canlı Veri Altyapısı</h2>
            <p>
              Sahibinden, Hepsiemlak, Emlakjet, RE/MAX, Turyap ve Emlak24 ilanlarını tek ekranda
              çekin.
            </p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Kapat">
            <X size={20} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={tab === 'meta' ? 'active' : ''}
            onClick={() => {
              setTab('meta');
              setError(null);
              setSuccess(null);
            }}
          >
            <Sparkles size={15} />
            <span>Ücretsiz Canlı Arama API</span>
          </button>
          <button
            type="button"
            className={tab === 'xml' ? 'active' : ''}
            onClick={() => {
              setTab('xml');
              setError(null);
              setSuccess(null);
            }}
          >
            <Rss size={15} />
            <span>Emlakçı XML Beslemesi</span>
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

        {tab === 'meta' ? (
          <form className="modal-form" onSubmit={handleSaveProvider}>
            <div className="provider-choice-grid">
              <button
                type="button"
                className={`provider-choice-card ${provider === 'serper' ? 'active' : ''}`}
                onClick={() => setProvider('serper')}
              >
                <strong>Serper.dev (Önerilen)</strong>
                <span>2.500 ücretsiz canlı Google araması · Kredi kartsız</span>
                <a
                  href="https://serper.dev/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="provider-signup-link"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>30 sn’de Ücretsiz Anahtar Al</span>
                  <ExternalLink size={12} />
                </a>
              </button>

              <button
                type="button"
                className={`provider-choice-card ${provider === 'tavily' ? 'active' : ''}`}
                onClick={() => setProvider('tavily')}
              >
                <strong>Tavily Search</strong>
                <span>Her ay 1.000 ücretsiz arama · Kredi kartsız</span>
                <a
                  href="https://app.tavily.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="provider-signup-link"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>30 sn’de Ücretsiz Anahtar Al</span>
                  <ExternalLink size={12} />
                </a>
              </button>
            </div>

            <label className="field-group">
              <span>
                <KeyRound size={13} className="inline-icon" />{' '}
                {provider === 'serper' ? 'Serper.dev API Anahtarı' : 'Tavily API Anahtarı (tvly-...)'}
              </span>
              <input
                id="input-live-api-key"
                type="password"
                required
                autoComplete="off"
                placeholder={
                  provider === 'serper' ? 'Serper API anahtarınızı yapıştırın' : 'tvly-...'
                }
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <small className="connector-hint">
                Anahtar yalnızca kendi cihazınızda saklanır. Aynı ilçe 6 saat içinde tekrar
                arandığında Firestore önbelleğinden <strong>0 kredi</strong> harcayarak anında
                gelir.
              </small>
            </label>

            <div className="install-guide-actions">
              {hasSavedKey && (
                <button
                  type="button"
                  className="ghost-action-btn danger"
                  style={{ height: 44 }}
                  onClick={() => {
                    onClearKey();
                    onClose();
                  }}
                >
                  Anahtarı Kaldır
                </button>
              )}
              <button type="submit" className="submit-primary-btn" style={{ flex: 1 }}>
                Kaydet ve Tüm Siteleri Tara
              </button>
            </div>
          </form>
        ) : (
          <form className="modal-form" onSubmit={handleXmlSubmit}>
            <p className="connector-hint">
              Türkiye’deki emlak ofislerinin veya gayrimenkul CRM sistemlerinin (Trovit XML /
              RSS / standart <code>&lt;ilan&gt;</code> XML) herkese açık HTTPS besleme adresini
              girin. Ticari ilanlar otomatik elenir, sadece daire ve evler eklenir — tamamen
              ücretsiz ve sınırsızdır.
            </p>
            <label className="field-group">
              <span>HTTPS XML / RSS Besleme URL’si</span>
              <input
                type="url"
                required
                placeholder="https://ornekemlakofisi.com/ilanlar.xml"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
              />
            </label>
            <button type="submit" className="submit-primary-btn" disabled={busy}>
              {busy ? 'XML Beslemesi Okunuyor...' : 'Konut İlanlarını İçe Aktar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
