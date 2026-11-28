import test from 'node:test';
import assert from 'node:assert/strict';
import { combineOffers, planItems, quoteSignature, eligibleRegularReceipt, SHIPPING_PER_ORDER } from '../src/regular-order-routing.mjs';
import { buildPrintShrimpPayload } from '../src/printshrimp-order-submission.mjs';
import { buildArteloPayload } from '../src/artelo-order-submission.mjs';
import { automaticPreparationDecision } from '../src/auto-fulfillment.mjs';

const offer = (provider, total, shipping, modeled = total) => ({ provider, eligible: true, status: 'available', totalUsd: total, modeledLandedUsd: modeled, shippingCost: shipping });
const line = (suppliers, quantity = 1) => ({ live: { suppliers }, quantity });

test('a combined order goes to the cheapest supplier that makes every item; PrintShrimp pays shipping once', () => {
  assert.ok(SHIPPING_PER_ORDER.has('printshrimp'));
  // Sensaria is cheaper per item ($20 vs $22), but PrintShrimp ships once ($12 of each $22 is shipping).
  const lines = [
    line({ sensaria: offer('Sensaria', 20, 9), printshrimp: offer('PrintShrimp', 22, 12) }),
    line({ sensaria: offer('Sensaria', 20, 9), printshrimp: offer('PrintShrimp', 22, 12) })
  ];
  const ranked = combineOffers(lines);
  assert.equal(ranked[0].supplier, 'printshrimp');
  assert.equal(ranked[0].quotedTotalUsd, 32);          // 10 + 10 + one $12 shipping
  assert.equal(ranked[0].shippingScope, 'once-per-order');
  assert.equal(ranked[1].supplier, 'sensaria');
  assert.equal(ranked[1].quotedTotalUsd, 40);          // per-item shipping, added up
  assert.equal(ranked[1].shippingScope, 'per-item');
  // Quantity counts each copy; PrintShrimp still ships once.
  const three = combineOffers([line({ printshrimp: offer('PrintShrimp', 22, 12) }, 3)]);
  assert.equal(three[0].quotedTotalUsd, 42);           // 3 × 10 + 12
  // A supplier that cannot make every item is left out.
  const partial = combineOffers([
    line({ sensaria: offer('Sensaria', 20, 9), printshrimp: offer('PrintShrimp', 22, 12) }),
    line({ sensaria: offer('Sensaria', 30, 9) })
  ]);
  assert.deepEqual(partial.map(o => o.supplier), ['sensaria']);
  assert.equal(partial[0].quotedTotalUsd, 50);
});

test('a receipt with two items is eligible as one combined order', () => {
  const receipt = { receipt_id: 4253013252, shop_id: 123, was_paid: true, is_paid: true, name: 'Test Buyer', first_line: '1 Main St',
    city: 'Testville', state: 'MB', zip: 'R0A 0A0', country_iso: 'CA',
    transactions: [{ quantity: 1, sku: 'SAC0075-P-1620', listing_id: 1 }, { quantity: 1, sku: 'SAC0002-P-1620', listing_id: 2 }] };
  const result = eligibleRegularReceipt({ staged: { receipt, source: 'manual-etsy-import' }, review: null }, 123);
  assert.deepEqual(result.items.map(i => [i.artworkId, i.size, i.quantity]), [['SAC0075', '16x20', 1], ['SAC0002', '16x20', 1]]);
  assert.equal(result.quantity, 2);
  assert.equal(result.item.artworkId, 'SAC0075');
});

test('one-item plans keep their signature; combined plans sign every item', () => {
  const single = { receiptId: '1', shopId: '2', sku: 'SAC0001-P-1216', countryCode: 'US', addressDigest: 'a', artworkId: 'SAC0001', assetKey: 'k',
    supplier: 'sensaria', quotedTotalUsd: 10, modeledLandedUsd: 11, generatedAt: '2026-01-01T00:00:00.000Z' };
  const withOneItem = { ...single, items: [{ sku: single.sku, quantity: 1, assetKey: 'k' }] };
  assert.equal(quoteSignature(single), quoteSignature(withOneItem));
  const combined = { ...single, items: [{ sku: single.sku, quantity: 1, assetKey: 'k' }, { sku: 'SAC0002-P-1216', quantity: 1, assetKey: 'k2' }] };
  const changed = { ...combined, items: [combined.items[0], { ...combined.items[1], assetKey: 'other' }] };
  assert.notEqual(quoteSignature(combined), quoteSignature(changed));
  // An older plan (no items) still reads as its one item.
  assert.deepEqual(planItems(single).map(i => [i.sku, i.quantity, i.assetKey]), [['SAC0001-P-1216', 1, 'k']]);
});

const receipt = { receipt_id: 4253013252, name: 'Test Buyer', first_line: '1 Main St', city: 'Testville', state: 'MB', zip: 'R0A 0A0', country_iso: 'CA',
  transactions: [{ transaction_id: 11, quantity: 1, sku: 'SAC0075-P-1620', price: { amount: 4650, divisor: 100 } },
    { transaction_id: 12, quantity: 2, sku: 'SAC0002-P-1620', price: { amount: 4651, divisor: 100 } }] };
const items = [{ sku: 'SAC0075-P-1620', artworkId: 'SAC0075', productCode: 'P', size: '16x20', quantity: 1, assetKey: 'a1' },
  { sku: 'SAC0002-P-1620', artworkId: 'SAC0002', productCode: 'P', size: '16x20', quantity: 2, assetKey: 'a2' }];
const assets = [{ key: 'a1', url: 'https://example.test/a1.jpg', orientation: 'portrait' }, { key: 'a2', url: 'https://example.test/a2.jpg', orientation: 'portrait' }];

test('PrintShrimp gets one order with every item, each with its own artwork and quantity', () => {
  const { payload, issues } = buildPrintShrimpPayload({ receipt, plan: { supplier: 'printshrimp', artworkId: 'SAC0075', items }, assets });
  assert.deepEqual(issues, []);
  assert.equal(payload.external_order_number, 'SAC-4253013252');
  assert.deepEqual(payload.products.map(p => [p.size, p.quantity, p.image.artwork_url]),
    [['16x20', 1, 'https://example.test/a1.jpg'], ['16x20', 2, 'https://example.test/a2.jpg']]);
  const missing = buildPrintShrimpPayload({ receipt, plan: { supplier: 'printshrimp', items }, assets: [assets[0], null] });
  assert.ok(missing.issues.some(issue => /no download URL \(SAC0002 16x20\)/.test(issue)));
});

test('Artelo gets one order with every item, priced from its own Etsy line', () => {
  const { payload, issues } = buildArteloPayload({ receipt, plan: { supplier: 'artelo', items }, assets });
  assert.deepEqual(issues, []);
  assert.deepEqual(payload.items.map(i => [i.orderItemId, i.quantity, i.productInfo.designs[0].sourceImage.url]),
    [['11', 1, 'https://example.test/a1.jpg'], ['12', 2, 'https://example.test/a2.jpg']]);
});

test('orders held only for having two items are routed again', () => {
  const order = message => ({ staged: { receipt: { was_paid: true, receipt_id: 1 } }, review: { classification: 'regular', automaticRouting: { status: 'manual_review', message } } });
  assert.equal(automaticPreparationDecision(order('One purchased item with quantity one is required for safe routing; review bundles and multi-item orders manually.')).action, 'prepare');
  assert.equal(automaticPreparationDecision(order('This item does not have a converted SAC variant SKU.')).action, 'skip');
});
