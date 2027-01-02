import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SILVIA_REFERENCE_CAD_PER_USD,
  SILVIA_POSTER_ETSY_CAD_PER_USD,
  SILVIA_RETAIL_PRICE_LADDER_CAD,
  SILVIA_RETAIL_PRICE_LADDER_USD,
  SILVIA_SALE_DISCOUNT_PERCENT,
  SILVIA_SIZE_LABELS,
  SILVIA_STYLES,
  buildOwnSilviaInventory
} from '../src/variants.mjs';

import { referenceRetailForSize } from '../src/custom-size-profit.mjs';

const catalog = {
  'P|8x10|NONE': { friendlySku: '42010000001', costUsd: 14.78 },
  'P|11x14|NONE': { friendlySku: '42010000006', costUsd: 14.27 },
  'C|12x16|NONE': { friendlySku: '19000200032', costUsd: 20.50 },
  'C|24x36|NONE': { friendlySku: '19000200002', costUsd: 42.06 },
  'FC|12x16|NAT': { friendlySku: '19010901004', costUsd: 36.82 },
  'FC|12x16|BLK': { friendlySku: '19010200030', costUsd: 36.82 }
};

test('uses buyer-friendly metric + inch size labels', () => {
  assert.equal(SILVIA_SIZE_LABELS['8x10'], '20x25 cm / 8x10″');
  assert.equal(SILVIA_SIZE_LABELS['24x36'], '60x90 cm / 24x36″');
  assert.equal(SILVIA_SIZE_LABELS['40x60'], '100x150 cm / 40x60″');
});

test('uses Fine Art Print – Matte Paper product style name', () => {
  assert.equal(SILVIA_STYLES[0].label, 'Fine Art Print – Matte Paper');
});

test('keeps the approved planning rate, poster Etsy conversion and 25% shop sale explicit', () => {
  assert.equal(SILVIA_REFERENCE_CAD_PER_USD, 1.39);
  assert.equal(SILVIA_POSTER_ETSY_CAD_PER_USD, 1.486);
  assert.equal(SILVIA_SALE_DISCOUNT_PERCENT, 25);
});

test('includes mapped 8x10 poster with exact converted USD retail price', () => {
  const inventory = buildOwnSilviaInventory({
    artworkId: 'SAC0042',
    catalog,
    readinessStateId: 123,
    defaultQuantity: 999
  });

  const eightByTen = inventory.products.find((product) =>
    product.property_values?.[0]?.values?.[0] === '20x25 cm / 8x10″' &&
    product.property_values?.[1]?.values?.[0] === 'Fine Art Print – Matte Paper'
  );

  assert.ok(eightByTen);
  assert.equal(eightByTen.sku, 'SAC0042-P-810');
  assert.equal(eightByTen.offerings[0].is_enabled, true);
  assert.equal(eightByTen.offerings[0].quantity, 999);
  assert.equal(eightByTen.offerings[0].price, 36.80);
});

test('poster prices rise with size despite supplier cost anomalies', () => {
  assert.equal(SILVIA_RETAIL_PRICE_LADDER_CAD.P['8x10'], 54.68);
  assert.equal(SILVIA_RETAIL_PRICE_LADDER_USD.P['8x10'], 36.80);
  assert.equal(SILVIA_RETAIL_PRICE_LADDER_USD.P['11x14'], 39.69);
  assert.ok(
    SILVIA_RETAIL_PRICE_LADDER_USD.P['11x14'] >
    SILVIA_RETAIL_PRICE_LADDER_USD.P['8x10']
  );
});

test('every adjacent small poster size increases in the regular CAD price ladder', () => {
  const p=SILVIA_RETAIL_PRICE_LADDER_CAD.P;
  for (const sequence of [
    ['5x7', '8x10', '8x12', '11x14', '12x16'],
    ['5x5', '8x8', '10x10', '12x12', '16x16']
  ]) {
    for (let i = 1; i < sequence.length; i++) {
      assert.ok(p[sequence[i]] > p[sequence[i - 1]],
        sequence[i] + ' should cost more than ' + sequence[i - 1]);
    }
  }
});

test('24x36 canvas uses the approved Silvia CAD-equivalent USD retail price', () => {
  const inventory = buildOwnSilviaInventory({
    artworkId: 'SAC0042',
    catalog,
    readinessStateId: 123
  });
  const product = inventory.products.find((item) =>
    item.property_values?.[0]?.values?.[0] === '60x90 cm / 24x36″' &&
    item.property_values?.[1]?.values?.[0] === 'Canvas'
  );
  assert.ok(product);
  assert.equal(product.offerings[0].price, 207.16);
});

test('framed canvas colours share one exact converted USD customer price per size', () => {
  const inventory = buildOwnSilviaInventory({
    artworkId: 'SAC0042',
    catalog,
    readinessStateId: 123
  });
  const natural = inventory.products.find((item) =>
    item.property_values?.[0]?.values?.[0] === '30x40 cm / 12x16″' &&
    item.property_values?.[1]?.values?.[0] === 'Framed Canvas - Natural Oak'
  );
  const black = inventory.products.find((item) =>
    item.property_values?.[0]?.values?.[0] === '30x40 cm / 12x16″' &&
    item.property_values?.[1]?.values?.[0] === 'Framed Canvas - Matte Black'
  );
  assert.equal(natural.offerings[0].price, 145.76);
  assert.equal(black.offerings[0].price, 145.76);
});

test('after Silvia\'s 25% sale, posters show Japandi\'s prices (the old Gelato listings), squares and panoramics by area', () => {
  const shown = size => Math.round(SILVIA_RETAIL_PRICE_LADDER_USD.P[size] * (1 - SILVIA_SALE_DISCOUNT_PERCENT / 100) * 100) / 100;
  assert.equal(SILVIA_SALE_DISCOUNT_PERCENT, 25);
  const old = { '11x14': 29.77, '12x16': 30.41, '12x18': 31.05, '16x20': 32.94, '16x24': 34.22, '18x24': 35.16, '24x36': 51.07, '30x40': 57.43 };
  for (const [size, price] of Object.entries(old)) assert.equal(shown(size), price, size);
  for (const sequence of [['5x7', '8x10', '8x12', '11x14', '12x16', '12x18', '16x20', '16x24', '18x24', '20x30', '24x36', '30x40'],
    ['5x5', '8x8', '10x10', '12x12', '16x16', '18x18', '20x20', '24x24', '30x30'], ['8x16', '10x20', '12x36', '20x40', '24x48']])
    for (let i = 1; i < sequence.length; i++) assert.ok(shown(sequence[i]) > shown(sequence[i - 1]), sequence[i]);
  assert.ok(shown('16x16') < shown('16x20'));
});

test('canvas sale prices match Japandi in both currencies, including custom-size references', () => {
  // Japandi after 20% off. Exercise each layout and a CAD/USD rounding boundary.
  for (const [format, size, usd, cad] of [
    ['C', '8x8', 63.28, 87.96], ['C', '12x16', 80.54, 111.96],
    ['C', '40x60', 385.58, 535.96], ['FC', '12x16', 109.32, 151.96],
    ['FC', '30x60', 517.96, 719.96], ['FC', '40x60', 460.40, 639.96]
  ]) {
    const regularUsd = SILVIA_RETAIL_PRICE_LADDER_USD[format][size];
    const regularCad = SILVIA_RETAIL_PRICE_LADDER_CAD[format][size];
    const sale = price => Number((price * (1 - SILVIA_SALE_DISCOUNT_PERCENT / 100)).toFixed(2));
    assert.equal(sale(regularUsd), usd, format + size);
    assert.equal(sale(regularCad), cad, format + size);
    const quote = referenceRetailForSize({
      productCode: format, size, ladderCad: SILVIA_RETAIL_PRICE_LADDER_CAD,
      ladderUsd: SILVIA_RETAIL_PRICE_LADDER_USD
    });
    assert.equal(quote.regularUsd, regularUsd);
    assert.equal(quote.regularCad, regularCad);
  }
});
