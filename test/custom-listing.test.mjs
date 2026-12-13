import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listingIdFrom, checkCustomRequest, planCustomListing, customSku } from '../src/custom-listing.mjs';
import { inferOrder } from '../src/custom-order-store.mjs';
import { automaticPreparationDecision } from '../src/auto-fulfillment.mjs';
import { renderCustomListingPage } from '../src/custom-listing-page.mjs';

const source = { title: 'Rolling Hills Landscape Wall Art: Muted Sage Green and Earthy Brown Atmospheric Countryside Painting', description: 'ABOUT THIS ARTWORK\nA calm landscape.',
  tags: ['landscape art', 'sage wall art'], taxonomy_id: 1027, shipping_profile_id: 55, return_policy_id: 9, shop_section_id: 4, who_made: 'i_did', when_made: 'made_to_order' };

test('the request is checked: product, whole-inch sides, frame for framed canvas, price', () => {
  assert.equal(listingIdFrom('https://www.etsy.com/listing/4617658820/white-floral'), 4617658820);
  assert.equal(listingIdFrom('4617658820'), 4617658820);
  assert.throws(() => listingIdFrom('hello'), /listing ID/);
  const ok = checkCustomRequest({ productCode: 'fc', width: 30, height: 40, frame: 'Gold', price: '289.5', buyer: '  Kristine  ' });
  assert.deepEqual(ok, { productCode: 'FC', width: 30, height: 40, frame: 'Gold', price: 289.5, buyer: 'Kristine', note: '' });
  assert.equal(checkCustomRequest({ productCode: 'C', width: 30, height: 40, frame: 'Gold', price: 100 }).frame, '', 'no frame on a canvas');
  assert.throws(() => checkCustomRequest({ productCode: 'FC', width: 30, height: 40, price: 100 }), /frame/);
  assert.throws(() => checkCustomRequest({ productCode: 'C', width: 30.5, height: 40, price: 100 }), /whole number/);
  assert.throws(() => checkCustomRequest({ productCode: 'C', width: 30, height: 140, price: 100 }), /4 to 100/);
  assert.throws(() => checkCustomRequest({ productCode: 'C', width: 30, height: 40, price: 0.1 }), /price/);
});

test('the draft keeps the listing\'s details, puts the request first, and is one item at the agreed price', () => {
  const request = checkCustomRequest({ productCode: 'FC', width: 30, height: 40, frame: 'Gold', price: 289.5, buyer: 'Kristine', note: 'Hung vertically.' });
  const plan = planCustomListing({ source, artworkId: 'SAC0017', request, readinessStateId: 77 });
  assert.ok(plan.title.startsWith('Custom Order for Kristine · 30x40″ Framed Canvas, Gold Frame · Rolling Hills'));
  assert.ok(plan.title.length <= 140);
  assert.equal(plan.sku, 'SAC0017-CUSTOM-FC-3040-GLD');
  assert.ok(plan.description.startsWith('CUSTOM ORDER for Kristine\nSize: 76x102 cm / 30x40″\nProduct: Framed Canvas · Gold frame\n\nHung vertically.'));
  assert.ok(plan.description.includes('ABOUT THIS ARTWORK'));
  assert.deepEqual(plan.tags, ['landscape art', 'sage wall art', 'custom order']);
  assert.deepEqual([plan.listing.quantity, plan.listing.price, plan.listing.taxonomy_id, plan.listing.shipping_profile_id, plan.listing.readiness_state_id, plan.listing.should_auto_renew],
    [1, 289.5, 1027, 55, 77, false]);
  assert.deepEqual(plan.inventory.products, [{ sku: 'SAC0017-CUSTOM-FC-3040-GLD', property_values: [], offerings: [{ price: 289.5, quantity: 1, is_enabled: true, readiness_state_id: 77 }] }]);
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(planCustomListing({ source: { ...source, shipping_profile_id: null }, artworkId: 'SAC0017', request, readinessStateId: null }).problems.length, 2);
  assert.throws(() => customSku('', request), /artwork ID/);
});

test('when the buyer orders it, the order is a custom order, never routed automatically', () => {
  const request = checkCustomRequest({ productCode: 'C', width: 22, height: 50, price: 199 });
  const plan = planCustomListing({ source, artworkId: 'SAC0017', request, readinessStateId: 77 });
  const receipt = { receipt_id: 1, was_paid: true, transactions: [{ title: plan.title, sku: plan.sku, quantity: 1 }] };
  assert.equal(inferOrder(receipt).categoryHint, 'possible_custom');
  assert.equal(automaticPreparationDecision({ staged: { receipt }, review: null }).action, 'skip');
});

test('the page and its routes', () => {
  const page = renderCustomListingPage();
  for (const id of ['source', 'load', 'product', 'width', 'height', 'frame', 'price', 'suggest', 'buyer', 'note', 'preview', 'create']) assert.ok(page.includes('id="' + id + '"'), id);
  assert.match(page, /<option>Gold<\/option>/);
  const client = readFileSync(new URL('../src/custom-listing-client.js', import.meta.url), 'utf8');
  assert.match(client, /confirm:'CREATE CUSTOM LISTING'/);
  const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /url\.pathname==='\/custom-listing'/);
  assert.match(server, /if\(input\.confirm!=='CREATE CUSTOM LISTING'\)/);
  assert.match(server, /imageBuffer=Buffer\.from\(await response\.arrayBuffer\(\)\)/);
});
