import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Rss,
  Shield,
  Trash2,
  X,
} from 'lucide-react';

export type LiveSearchProvider = 'serper' | 'tavily';

export interface AdminLiveConfigStatus {
  isAdmin: boolean;
  primaryProvider: LiveSearchProvider;
  hasSerperKey: boolean;
  serperKeyMasked: string;
  hasTavilyKey: boolean;
  tavilyKeyMasked: string;
  updatedAt: string | null;
}

interface LiveSourceModalProps {
  adminEmail: string;
  getIdToken: () => Promise<string>;
  onConfigUpdated: (configured: boolean) => void;
  onRunTestScan: () => Promise<void>;
  onImportXmlFeed: (feedUrl: string) => Promise<{ imported: number; rejected: number }>;
  onClose: () => void;
}

export const LiveSourceModal: React.FC<LiveSourceModalProps> = ({
  adminEmail,
  getIdToken,
  onConfigUpdated,
  onRunTestScan,
  onImportXmlFeed,
  onClose,
}) => {
  const [tab, setTab] = useState<'keys' | 'xml'>('keys');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  const [config, setConfig] = useState<AdminLiveConfigStatus | null>(null);
  const [primaryProvider, setPrimaryProvider] = useState<LiveSearchProvider>('tavily');
  const [tavilyKey, setTavilyKey] = useState('');
  const [serperKey, setSerperKey] = useState('');

  const [feedUrl, setFeedUrl] = useState('');
  const [xmlBusy, setXmlBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadConfig() {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/live-config', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Yönetici yapılandırması yüklenemedi.');
      }
      setConfig(data as AdminLiveConfigStatus);
      setPrimaryProvider(data.primaryProvider === 'serper' ? 'serper' : 'tavily');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yönetici ayarları okunamadı.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  async function handleSaveKeys(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const trimmedTavily = tavilyKey.trim();
    const trimmedSerper = serperKey.trim();
    if (!trimmedTavily && !trimmedSerper && !config?.hasTavilyKey && !config?.hasSerperKey) {
      setError('Lütfen en az bir Tavily veya Serper.dev API anahtarı yapıştırın.');
      return;
    }

    setSaving(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/live-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          primaryProvider,
          ...(trimmedTavily ? { tavilyApiKey: trimmedTavily } : {}),
          ...(trimmedSerper ? { serperApiKey: trimmedSerper } : {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Anahtarlar kaydedilemedi.');
      }
      setConfig(data as AdminLiveConfigStatus);
      setTavilyKey('');
      setSerperKey('');
      onConfigUpdated(Boolean(data.configured));
      setSuccess(
        'Sunucu ayarları kaydedildi! Artık uygulamayı açan tüm kullanıcılar hiçbir ayar yapmadan canlı ilanları görebilir.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kayıt başarısız oldu.');
    } finally {
      setSaving(false);
    }
  }

  async function handleClearProvider(target: 'tavily' | 'serper') {
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/live-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          target === 'tavily' ? { clearTavily: true } : { clearSerper: true }
        ),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Anahtar kaldırılamadı.');
      setConfig(data as AdminLiveConfigStatus);
      onConfigUpdated(Boolean(data.configured));
      setSuccess(
        `${target === 'tavily' ? 'Tavily' : 'Serper.dev'} anahtarı sunucudan kaldırıldı.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız oldu.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setError(null);
    setSuccess(null);
    setTesting(true);
    try {
      await onRunTestScan();
      setSuccess('Canlı tarama başarıyla çalıştırıldı! Sonuçlar ana ekrana yüklendi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Canlı test başarısız oldu.');
    } finally {
      setTesting(false);
    }
  }

  async function handleClearCache() {
    setError(null);
    setSuccess(null);
    setClearingCache(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/clear-cache', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data?.error || 'Önbellek temizlenemedi.');
      setSuccess(`${data.cleared || 0} önbellek kaydı temizlendi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Önbellek temizlenemedi.');
    } finally {
      setClearingCache(false);
    }
  }

  async function handleXmlSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setXmlBusy(true);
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
      setXmlBusy(false);
    }
  }

  const hasAnyKey = Boolean(config?.hasTavilyKey || config?.hasSerperKey);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div>
            <h2 id="admin-panel-title">
              <Shield size={18} className="inline-icon" /> Yönetici Veri Altyapısı
            </h2>
            <p>
              Yalnızca <strong>{adminEmail}</strong> tarafından görünür. Anahtarlar sunucuda
              saklanır; normal kullanıcılar ayar yapmadan tüm ilanları görür.
            </p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Kapat">
            <X size={20} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={tab === 'keys' ? 'active' : ''}
            onClick={() => {
              setTab('keys');
              setError(null);
              setSuccess(null);
            }}
          >
            <KeyRound size={15} />
            <span>Sunucu API Anahtarları</span>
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
            <span>XML Besleme & Önbellek</span>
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

        {tab === 'keys' ? (
          loading ? (
            <div className="empty-state" style={{ padding: '24px 16px' }}>
              <p style={{ margin: 0 }}>Sunucu durumu kontrol ediliyor...</p>
            </div>
          ) : (
            <form className="modal-form" onSubmit={handleSaveKeys}>
              <div className="admin-status-grid">
                <div className={`admin-status-card ${config?.hasTavilyKey ? 'connected' : ''}`}>
                  <div className="admin-status-card-top">
                    <strong>Tavily Search</strong>
                    <span className={`admin-badge ${config?.hasTavilyKey ? 'ok' : 'idle'}`}>
                      {config?.hasTavilyKey ? 'Bağlı' : 'Bağlı Değil'}
                    </span>
                  </div>
                  <span className="admin-status-sub">
                    {config?.hasTavilyKey
                      ? `Anahtar: ${config.tavilyKeyMasked}`
                      : 'Her ay 1.000 ücretsiz arama · Google ile anında giriş'}
                  </span>
                  <div className="admin-status-card-actions">
                    <a
                      href="https://app.tavily.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="provider-signup-link"
                    >
                      <span>Tavily Paneli</span>
                      <ExternalLink size={12} />
                    </a>
                    {config?.hasTavilyKey && (
                      <button
                        type="button"
                        className="admin-inline-remove"
                        disabled={saving}
                        onClick={() => handleClearProvider('tavily')}
                      >
                        <Trash2 size={12} />
                        <span>Kaldır</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className={`admin-status-card ${config?.hasSerperKey ? 'connected' : ''}`}>
                  <div className="admin-status-card-top">
                    <strong>Serper.dev</strong>
                    <span className={`admin-badge ${config?.hasSerperKey ? 'ok' : 'idle'}`}>
                      {config?.hasSerperKey ? 'Bağlı' : 'Bağlı Değil'}
                    </span>
                  </div>
                  <span className="admin-status-sub">
                    {config?.hasSerperKey
                      ? `Anahtar: ${config.serperKeyMasked}`
                      : '2.500 ücretsiz Google TR araması · Yedek/Birincil'}
                  </span>
                  <div className="admin-status-card-actions">
                    <a
                      href="https://serper.dev/api-keys"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="provider-signup-link"
                    >
                      <span>Serper Paneli</span>
                      <ExternalLink size={12} />
                    </a>
                    {config?.hasSerperKey && (
                      <button
                        type="button"
                        className="admin-inline-remove"
                        disabled={saving}
                        onClick={() => handleClearProvider('serper')}
                      >
                        <Trash2 size={12} />
                        <span>Kaldır</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <label className="field-group">
                <span>Tavily API Anahtarı (Aylık 1.000 Ücretsiz)</span>
                <input
                  id="input-admin-tavily-key"
                  type="password"
                  autoComplete="off"
                  placeholder={
                    config?.hasTavilyKey
                      ? 'Değiştirmek için yeni Tavily anahtarı girin (boş bırakılırsa korunur)'
                      : 'tvly-...'
                  }
                  value={tavilyKey}
                  onChange={(e) => setTavilyKey(e.target.value)}
                />
              </label>

              <label className="field-group">
                <span>Serper.dev API Anahtarı (İsteğe Bağlı / Yedek)</span>
                <input
                  id="input-admin-serper-key"
                  type="password"
                  autoComplete="off"
                  placeholder={
                    config?.hasSerperKey
                      ? 'Değiştirmek için yeni Serper anahtarı girin (boş bırakılırsa korunur)'
                      : 'Serper API anahtarınızı yapıştırın'
                  }
                  value={serperKey}
                  onChange={(e) => setSerperKey(e.target.value)}
                />
              </label>

              <label className="field-group">
                <span>Öncelik Sırası (Biri hata verirse diğeri otomatik devreye girer)</span>
                <select
                  value={primaryProvider}
                  onChange={(e) =>
                    setPrimaryProvider(e.target.value === 'serper' ? 'serper' : 'tavily')
                  }
                >
                  <option value="tavily">Tavily Öncelikli → Serper Otomatik Yedek</option>
                  <option value="serper">Serper.dev Öncelikli → Tavily Otomatik Yedek</option>
                </select>
                <small className="connector-hint">
                  Tüm kullanıcıların aynı ilçe aramaları <strong>6 saatlik ortak önbellekten</strong>{' '}
                  0 kredi ile servis edilir.
                </small>
              </label>

              <div className="install-guide-actions">
                {hasAnyKey && (
                  <button
                    type="button"
                    className="ghost-action-btn"
                    style={{ height: 44, padding: '0 14px' }}
                    disabled={testing || saving}
                    onClick={handleTestConnection}
                  >
                    <RefreshCw size={14} className={testing ? 'spin-icon' : ''} />
                    <span>{testing ? 'Taranıyor...' : 'Canlı Test Et'}</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="submit-primary-btn"
                  style={{ flex: 1 }}
                  disabled={saving}
                >
                  {saving ? 'Sunucuya Kaydediliyor...' : 'Sunucuya Kaydet (Tüm Kullanıcılar İçin)'}
                </button>
              </div>
            </form>
          )
        ) : (
          <div className="modal-form">
            <form className="modal-form" onSubmit={handleXmlSubmit}>
              <p className="connector-hint">
                Emlak ofislerinin herkese açık HTTPS XML / RSS besleme adresinden yalnızca satılık
                ve kiralık konut ilanlarını tek tıkla aktarın.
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
              <button type="submit" className="submit-primary-btn" disabled={xmlBusy}>
                {xmlBusy ? 'XML Beslemesi Okunuyor...' : 'Konut İlanlarını İçe Aktar'}
              </button>
            </form>

            <div className="admin-cache-box">
              <div>
                <strong>6 Saatlik Arama Önbelleği</strong>
                <p>Tüm ilçelerin önbellekteki eski sonuçlarını sıfırlamak için kullanın.</p>
              </div>
              <button
                type="button"
                className="ghost-action-btn danger"
                style={{ height: 38 }}
                disabled={clearingCache}
                onClick={handleClearCache}
              >
                <Trash2 size={14} />
                <span>{clearingCache ? 'Temizleniyor...' : 'Önbelleği Temizle'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
