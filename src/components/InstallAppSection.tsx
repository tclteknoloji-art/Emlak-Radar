import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';

interface InstallAppSectionProps {
  canPromptInstall: boolean;
  isStandalone: boolean;
  onTriggerAndroidInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  onShowToast: (msg: string) => void;
}

export const InstallAppSection: React.FC<InstallAppSectionProps> = ({
  canPromptInstall,
  isStandalone,
  onTriggerAndroidInstall,
  onShowToast,
}) => {
  const [guidePlatform, setGuidePlatform] = useState<'apple' | 'android' | null>(null);

  async function handleAndroidClick() {
    if (isStandalone) {
      onShowToast('Emlak Radarı cihazınızda zaten uygulama olarak kurulu.');
      return;
    }
    const outcome = await onTriggerAndroidInstall();
    if (outcome === 'unavailable') {
      setGuidePlatform('android');
    }
  }

  function handleAppleClick() {
    if (isStandalone) {
      onShowToast('Emlak Radarı iPhone/iPad ana ekranınızda zaten kurulu.');
      return;
    }
    setGuidePlatform('apple');
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      onShowToast('Uygulama linki kopyalandı!');
    } catch {
      onShowToast(window.location.origin);
    }
  }

  return (
    <>
      <footer className="pwa-install-footer" aria-label="Uygulamayı Cihaza Kur">
        <div className="pwa-install-card">
          <div className="pwa-install-copy">
            <div className="pwa-install-badge">
              <Smartphone size={14} />
              <span>{isStandalone ? 'Uygulama Modu Aktif' : 'Telefon & Masaüstü Uygulaması'}</span>
            </div>
            <h2>Emlak Radarı’nı Ana Ekrana Ekle</h2>
            <p>
              Mağaza indirmeden tek dokunuşla telefonunuza veya bilgisayarınıza kurun, tam ekran
              uygulama gibi kullanın.
            </p>
          </div>

          <div className="pwa-install-buttons">
            <button
              id="btn-footer-install-android"
              type="button"
              className={`pwa-platform-btn android ${isStandalone ? 'installed' : ''}`}
              onClick={handleAndroidClick}
            >
              {isStandalone ? <CheckCircle2 size={18} /> : <Download size={18} />}
              <div className="pwa-btn-text">
                <strong>
                  {isStandalone
                    ? 'Android / Masaüstünde Kurulu'
                    : canPromptInstall
                    ? 'Android / Masaüstüne Kur'
                    : 'Android Ana Ekrana Ekle'}
                </strong>
                <span>
                  {isStandalone
                    ? 'Ana ekrandan açabilirsiniz'
                    : canPromptInstall
                    ? 'Tek tıkla otomatik kurulum'
                    : 'Chrome / Edge hızlı kurulum'}
                </span>
              </div>
            </button>

            <button
              id="btn-footer-install-apple"
              type="button"
              className={`pwa-platform-btn apple ${isStandalone ? 'installed' : ''}`}
              onClick={handleAppleClick}
            >
              {isStandalone ? <CheckCircle2 size={18} /> : <Share size={18} />}
              <div className="pwa-btn-text">
                <strong>
                  {isStandalone ? 'Apple Cihazda Kurulu' : 'Apple (iOS) Ana Ekrana Ekle'}
                </strong>
                <span>iPhone & iPad Safari kurulumu</span>
              </div>
            </button>
          </div>
        </div>
      </footer>

      {guidePlatform && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuidePlatform(null);
          }}
        >
          <div className="modal-sheet install-guide-sheet">
            <div className="modal-header">
              <div>
                <h2 id="install-guide-title">
                  {guidePlatform === 'apple'
                    ? 'Apple (iPhone / iPad) Ana Ekrana Ekle'
                    : 'Android / Masaüstü Ana Ekrana Ekle'}
                </h2>
                <p>
                  {guidePlatform === 'apple'
                    ? 'Apple güvenlik politikası gereği iOS cihazlarda kurulum Safari paylaş menüsünden 3 saniyede yapılır.'
                    : 'Tarayıcı otomatik kurulum penceresini henüz açmadıysa aşağıdaki 2 adımla hemen ekleyebilirsiniz.'}
                </p>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setGuidePlatform(null)}
                aria-label="Kapat"
              >
                <X size={20} />
              </button>
            </div>

            {guidePlatform === 'apple' ? (
              <ol className="install-steps-list">
                <li>
                  <span className="step-num">1</span>
                  <div>
                    <strong>Safari ile açın ve Paylaş simgesine dokunun</strong>
                    <p>
                      Ekranın alt (veya iPad’de üst) çubuğundaki <Share size={14} className="inline-icon" />{' '}
                      <strong>Paylaş</strong> düğmesine basın.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="step-num">2</span>
                  <div>
                    <strong>“Ana Ekrana Ekle” seçeneğini seçin</strong>
                    <p>
                      Açılan menüde aşağı kaydırıp <PlusSquare size={14} className="inline-icon" />{' '}
                      <strong>Ana Ekrana Ekle</strong> (Add to Home Screen) satırına dokunun.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="step-num">3</span>
                  <div>
                    <strong>Sağ üstten “Ekle”ye basın</strong>
                    <p>
                      Emlak Radarı ikonu doğrudan ana ekranınıza uygulama gibi kaydedilecektir.
                    </p>
                  </div>
                </li>
              </ol>
            ) : (
              <ol className="install-steps-list">
                <li>
                  <span className="step-num">1</span>
                  <div>
                    <strong>Tarayıcı menüsünü açın</strong>
                    <p>
                      Chrome veya Edge’de sağ üstteki <MoreVertical size={14} className="inline-icon" />{' '}
                      üç nokta menüsüne (veya adres çubuğundaki kurulum simgesine) dokunun.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="step-num">2</span>
                  <div>
                    <strong>“Uygulamayı Yükle” veya “Ana Ekrana Ekle” deyin</strong>
                    <p>
                      Onayladığınızda Emlak Radarı telefon ana ekranınıza / masaüstünüze uygulama
                      olarak kaydedilir.
                    </p>
                  </div>
                </li>
              </ol>
            )}

            <div className="install-guide-actions">
              <button type="button" className="ghost-action-btn copy-url-btn" onClick={handleCopyUrl}>
                <Copy size={14} />
                <span>Linki Kopyala</span>
              </button>
              <button
                type="button"
                className="submit-primary-btn"
                style={{ flex: 1 }}
                onClick={() => setGuidePlatform(null)}
              >
                Anladım
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
