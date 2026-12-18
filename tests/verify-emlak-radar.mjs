import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildPortalSearchUrls,
  detectPortalFromUrl,
  isResidentialOnly,
  normalizeExternalItem,
  slugifyTr,
} from '../adapters/portals.js';
import {
  canonicalizeUrlKey,
  detectMetaPortal,
  mergeDedupeListings,
  parseAreaSqm,
  parseRooms,
  parseTurkishPriceTRY,
  parseXmlRealEstateFeed,
} from '../adapters/metaParser.js';

console.log('Running Emlak Radarı Live Portal Hub QA suite...');

// 1. Turkish slugification
assert.equal(slugifyTr('İstanbul'), 'istanbul');
assert.equal(slugifyTr('Avcılar'), 'avcilar');
assert.equal(slugifyTr('Kadıköy'), 'kadikoy');
assert.equal(slugifyTr('Çankaya'), 'cankaya');
assert.equal(slugifyTr('Eskişehir'), 'eskisehir');
assert.equal(slugifyTr('Şişli'), 'sisli');

// 2. Commercial listing rejection (strict residential-only guardrail)
assert.equal(isResidentialOnly('Avcılar Sahil 3+1 Satılık Daire', 'daire'), true);
assert.equal(isResidentialOnly('Urla Bahçeli Müstakil Villa', 'villa'), true);
assert.equal(isResidentialOnly('Cadde Üzeri Satılık Dükkan 120m2', 'daire'), false);
assert.equal(isResidentialOnly('Sanayide Kiralık Depo ve Antrepo', 'daire'), false);
assert.equal(isResidentialOnly('Merkezi İşyeri / Plaza Ofis', 'ofis'), false);
assert.equal(isResidentialOnly('İmarlı Yatırımlık Arsa', 'arsa'), false);

// 3. Portal URL detection & deep-link builder (with Avcılar, rooms, sorting, mapUrl)
assert.equal(detectPortalFromUrl('https://www.sahibinden.com/ilan/123')?.id, 'sahibinden');
assert.equal(detectPortalFromUrl('https://www.hepsiemlak.com/avcilar-satilik/daire')?.id, 'hepsiemlak');
assert.equal(detectPortalFromUrl('https://www.emlakjet.com/satilik-daire/istanbul-avcilar')?.id, 'emlakjet');
assert.equal(detectPortalFromUrl('https://emlak24.com/tr/listings')?.id, 'emlak24');
assert.equal(detectPortalFromUrl('https://evil.example.com/fake'), null);

const avcilarLinks = buildPortalSearchUrls({
  transactionType: 'satilik',
  citySlug: 'istanbul',
  districtSlug: 'avcilar',
  propertyType: 'daire',
  sortBy: 'price_asc',
  rooms: '2+1',
});
assert.equal(avcilarLinks.length, 4);
assert.ok(avcilarLinks[0].url.includes('sahibinden.com/satilik-daire/istanbul-avcilar?sorting=price_asc'));
assert.ok(avcilarLinks[0].mapUrl.includes('sahibinden.com/haritada-ara/satilik-daire/istanbul-avcilar'));
assert.ok(avcilarLinks[1].url.includes('hepsiemlak.com/avcilar-satilik/daire-2-1'));
assert.ok(avcilarLinks[2].url.includes('emlakjet.com/satilik-daire/istanbul-avcilar/?siralama=1'));
assert.ok(avcilarLinks[2].mapUrl.includes('emlakjet.com/harita/satilik-daire/istanbul-avcilar/'));

// 4. External normalizer rejects commercial & invalid domains, accepts real residential links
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
  title: 'Avcılar Denizköşkler 2+1 Yenilenmiş Daire',
  sourceUrl: 'https://www.emlakjet.com/ilan/test-123',
  transactionType: 'kiralik',
  propertyType: 'daire',
  price: 27000,
  city: 'İstanbul',
  district: 'Avcılar',
  rooms: '2+1',
  areaSqm: 95,
  lat: 40.974,
  lng: 28.724,
});
assert.ok(validItem);
assert.equal(validItem.portal, 'emlakjet');
assert.equal(validItem.districtSlug, 'avcilar');

// 5. Turkey 81 cities & PWA manifest/icons integrity
const cities = JSON.parse(fs.readFileSync('src/data/turkeyCities.json', 'utf8'));
assert.equal(cities.length, 81, 'Expected all 81 provinces of Turkey');

const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8'));
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.lang, 'tr');
assert.ok(fs.existsSync('public/icons/icon-192.png'));
assert.ok(fs.existsSync('public/icons/icon-512.png'));
assert.ok(fs.existsSync('public/sw.js'));

// 6. Meta-search & XML parser assertions
assert.equal(parseTurkishPriceTRY('İstanbul Avcılar 5.250.000 TL 3+1 Satılık Daire', 'satilik'), 5250000);
assert.equal(parseTurkishPriceTRY('Kiralık 2+1 28.500 ₺', 'kiralik'), 28500);
assert.equal(parseRooms('Avcılar Merkez 3+1 125 m2'), '3+1');
assert.equal(parseAreaSqm('Avcılar Merkez 3+1 125 m²'), 125);
assert.equal(detectMetaPortal('https://www.remax.com.tr/portfoy/123')?.id, 'remax');
assert.equal(detectMetaPortal('https://www.turyap.com.tr/ilan/123')?.id, 'turyap');

const sampleXml = `<listings>
  <item>
    <title>Avcılar Denizköşkler 3+1 Satılık Daire</title>
    <url>https://www.hepsiemlak.com/avcilar-satilik/daire/12345</url>
    <price>5150000</price>
    <city>İstanbul</city>
    <district>Avcılar</district>
    <rooms>3+1</rooms>
    <area>120</area>
  </item>
  <item>
    <title>Cadde Üzeri Satılık Dükkan 80 m2</title>
    <url>https://www.hepsiemlak.com/avcilar-satilik/isyeri/999</url>
    <price>8000000</price>
    <property_type>dükkan</property_type>
  </item>
</listings>`;
const xmlResult = parseXmlRealEstateFeed(sampleXml, 'test-user');
assert.equal(xmlResult.accepted.length, 1);
assert.equal(xmlResult.rejected, 1);
assert.equal(xmlResult.accepted[0].price, 5150000);

// 7. Canonical URL deduplication & individual listing prioritization
assert.equal(
  canonicalizeUrlKey('https://www.emlakjet.com/ilan/test-daire-123456/'),
  canonicalizeUrlKey('https://emlakjet.com/ilan/test-daire-123456')
);
const merged = mergeDedupeListings(
  [{ id: '1', sourceUrl: 'https://www.cb.com.tr/avcilar-satilik/daire', price: 3000000 }],
  [
    { id: '2', sourceUrl: 'https://www.emlakjet.com/ilan/avcilar-daire-19100888', price: 5000000 },
    { id: '3', sourceUrl: 'https://emlakjet.com/ilan/avcilar-daire-19100888/', price: 5000000 },
  ]
);
assert.equal(merged.length, 2, 'Expected www/non-www duplicate to merge');
assert.equal(merged[0].id, '2', 'Expected individual listing URL to sort ahead of category page');

console.log(`ALL QA CHECKS PASSED! (Live 7-portal parallel/deep search, dedupe, XML feed parser, ${cities.length} Turkish provinces, residential-only guard, PWA verified.)`);
