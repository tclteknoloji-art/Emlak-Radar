import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildPortalSearchUrls,
  detectPortalFromUrl,
  isResidentialOnly,
  normalizeExternalItem,
  slugifyTr,
} from '../adapters/portals.js';
import { SEED_LISTINGS } from '../data/seedListings.js';

console.log('Running Emlak Radarı QA verification suite...');

// 1. Turkish slugification
assert.equal(slugifyTr('İstanbul'), 'istanbul');
assert.equal(slugifyTr('Kadıköy'), 'kadikoy');
assert.equal(slugifyTr('Çankaya'), 'cankaya');
assert.equal(slugifyTr('Eskişehir'), 'eskisehir');
assert.equal(slugifyTr('Şişli'), 'sisli');
assert.equal(slugifyTr('Muğla'), 'mugla');

// 2. Commercial listing rejection (strict residential-only guardrail)
assert.equal(isResidentialOnly('Moda Sahil 3+1 Satılık Daire', 'daire'), true);
assert.equal(isResidentialOnly('Urla Bahçeli Müstakil Villa', 'villa'), true);
assert.equal(isResidentialOnly('Cadde Üzeri Satılık Dükkan 120m2', 'daire'), false);
assert.equal(isResidentialOnly('Sanayide Kiralık Depo ve Antrepo', 'daire'), false);
assert.equal(isResidentialOnly('Merkezi İşyeri / Plaza Ofis', 'ofis'), false);
assert.equal(isResidentialOnly('İmarlı Yatırımlık Arsa', 'arsa'), false);

// 3. Portal URL detection & deep-link builder
assert.equal(detectPortalFromUrl('https://www.sahibinden.com/ilan/123')?.id, 'sahibinden');
assert.equal(detectPortalFromUrl('https://www.hepsiemlak.com/istanbul-satilik/daire')?.id, 'hepsiemlak');
assert.equal(detectPortalFromUrl('https://www.hurriyetemlak.com/istanbul-satilik')?.id, 'hepsiemlak');
assert.equal(detectPortalFromUrl('https://www.emlakjet.com/satilik-daire/izmir')?.id, 'emlakjet');
assert.equal(detectPortalFromUrl('https://emlak24.com/tr/listings')?.id, 'emlak24');
assert.equal(detectPortalFromUrl('https://evil.example.com/fake'), null);

const links = buildPortalSearchUrls({
  transactionType: 'satilik',
  citySlug: 'istanbul',
  districtSlug: 'kadikoy',
  propertyType: 'daire',
  sortBy: 'price_asc',
});
assert.equal(links.length, 4);
assert.ok(links[0].url.includes('sahibinden.com/satilik-daire/istanbul-kadikoy?sorting=price_asc'));
assert.ok(links[1].url.includes('hepsiemlak.com/kadikoy-satilik/daire'));
assert.ok(links[2].url.includes('emlakjet.com/satilik-daire/istanbul-kadikoy/?siralama=1'));

const avcilarLinks = buildPortalSearchUrls({
  transactionType: 'satilik',
  citySlug: 'istanbul',
  districtSlug: 'avcilar',
  propertyType: 'daire',
  sortBy: 'date_desc',
});
assert.ok(avcilarLinks[1].url.includes('hepsiemlak.com/avcilar-satilik/daire'));
assert.ok(SEED_LISTINGS.filter((l) => l.districtSlug === 'avcilar').length >= 5, 'Expected Avcilar satilik + kiralik listings');

// 4. External connector normalizer rejects commercial & invalid domains
assert.equal(
  normalizeExternalItem({
    title: 'Cadde Üzeri Devren Dükkan',
    sourceUrl: 'https://www.sahibinden.com/ilan/999',
    price: 5000000,
    lat: 41.0,
    lng: 29.0,
  }),
  null
);
const validItem = normalizeExternalItem({
  title: 'Kadıköy 2+1 Yenilenmiş Daire',
  sourceUrl: 'https://www.emlakjet.com/ilan/test-123',
  transactionType: 'kiralik',
  propertyType: 'daire',
  price: 31000,
  city: 'İstanbul',
  district: 'Kadıköy',
  rooms: '2+1',
  areaSqm: 95,
  lat: 40.985,
  lng: 29.028,
});
assert.ok(validItem);
assert.equal(validItem.portal, 'emlakjet');
assert.equal(validItem.citySlug, 'istanbul');
assert.equal(validItem.districtSlug, 'kadikoy');

// 5. Seed catalog integrity (all residential, valid coords in Turkey, valid local images & portal URLs)
assert.ok(SEED_LISTINGS.length >= 30, 'Expected at least 30 seed listings');
const portalsSeen = new Set();
const txSeen = new Set();
for (const item of SEED_LISTINGS) {
  assert.equal(isResidentialOnly(item.title, item.propertyType), true, `Non-residential seed: ${item.id}`);
  assert.ok(item.price > 0, `Invalid price: ${item.id}`);
  assert.ok(item.lat >= 35.5 && item.lat <= 42.5, `Invalid TR lat: ${item.id}`);
  assert.ok(item.lng >= 25.5 && item.lng <= 45.0, `Invalid TR lng: ${item.id}`);
  assert.ok(detectPortalFromUrl(item.sourceUrl), `Invalid portal URL: ${item.id}`);
  assert.ok(fs.existsSync(`public${item.imageUrl}`), `Missing image asset: public${item.imageUrl}`);
  portalsSeen.add(item.portal);
  txSeen.add(item.transactionType);
}
assert.equal(portalsSeen.size, 4, 'All 4 portals must be represented');
assert.equal(txSeen.size, 2, 'Both satilik and kiralik must be represented');

// 6. Turkey 81 cities dataset integrity
const cities = JSON.parse(fs.readFileSync('src/data/turkeyCities.json', 'utf8'));
assert.equal(cities.length, 81, 'Expected all 81 provinces of Turkey');

// 7. PWA manifest & icons integrity
const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8'));
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.lang, 'tr');
assert.ok(fs.existsSync('public/icons/icon-192.png'));
assert.ok(fs.existsSync('public/icons/icon-512.png'));
assert.ok(fs.existsSync('public/sw.js'));

console.log(`ALL QA CHECKS PASSED! (${SEED_LISTINGS.length} residential listings, ${cities.length} Turkish provinces, 4 portals, PWA manifest & icons verified.)`);
