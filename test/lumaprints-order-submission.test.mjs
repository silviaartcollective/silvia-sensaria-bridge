import test from 'node:test';
import assert from 'node:assert/strict';
import { previewLumaprintsOrder, submitLumaprintsOrderForReceipt, verifyLumaprintsSubmission, lumaprintsRecipient, orientedSize,
  lumaprintsConfirmation } from '../src/lumaprints-order-submission.mjs';
import { transition } from '../src/supplier-order-ledger.mjs';

const RECEIPT = '4255797841';
const receipt = { receipt_id: Number(RECEIPT), shop_id: 77, was_paid: true, is_paid: true, name: 'Test Buyer', first_line: '1 Main St',
  city: 'Testville', state: 'TN', zip: '37046', country_iso: 'US',
  transactions: [{ transaction_id: 9, quantity: 1, sku: 'SAC0017-C-3040', listing_id: 1, price: { amount: 27335, divisor: 100 } }] };
const ENV = { FULFILLMENT_LIVE_SUBMISSION_ENABLED: 'true', LUMAPRINTS_FULFILLMENT_ENABLED: 'true', LUMAPRINTS_STORE_ID: '1088',
  SUPPLIER_SUBMISSION_ALLOWED_RECEIPTS: 'all' };

function world({ ledger = transition(null, 'prepared', { provider: 'lumaprints', fields: { receiptId: RECEIPT } }), env = ENV, submit } = {}) {
  const state = { ledger, review: { classification: 'regular', status: 'approved_for_manual_order',
    regularPlan: { supplier: 'sensaria', provider: 'Sensaria', artworkId: 'SAC0017' }, approval: { supplierOrderSubmitted: false } }, sent: [] };
  const deps = {
    env, now: () => new Date('2026-12-01T10:00:00Z'),
    readOrder: async () => ({ staged: { receipt, source: 'manual-etsy-import' }, review: state.review }),
    saveReview: async (id, review) => { state.review = review; },
    ledger: { read: async () => state.ledger, write: async (id, record) => { state.ledger = record; } },
    resolveAsset: async ({ artworkId, size }) => ({ key: `artworks/${artworkId}/fulfillment/3x4.jpg`, width: 9000, height: 12000, ratio: '3x4' }),
    artworkExists: async () => true,
    publicArtworkUrl: key => 'https://app.test/supplier-artwork/' + key,
    quoteItem: async () => ({ eligible: true, status: 'available', totalUsd: 141.2,
      meta: { subcategoryId: 101002, optionIds: [3, 7], productName: '1.25" Canvas', options: ['Wrap: Mirror'], shippingMethodName: 'Standard' } }),
    submitOrder: submit || (async payload => { state.sent.push(payload); return { duplicate: false, order: { orderNumber: 'LP-555' } }; }),
    findOrder: async () => null,
    checkImage: async () => ({ checked: true, ok: true }),
    orderShipping: async () => ({ message: '', shippingMethods: [{ carrier: 'FedEx/UPS/GLS', method: 'ground', cost: 21.5 }, { carrier: 'FedEx/UPS/GLS', method: '2_day', cost: 40 }] }),
    trackingRecord: async () => null
  };
  return { state, deps };
}

test('the Lumaprints order: the assigned order, each item as the quoted product, the artwork upright', async () => {
  const w = world();
  const p = await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: w.deps });
  assert.deepEqual(p.blockers, []);
  assert.deepEqual(p.switches, []);
  assert.equal(p.ready, true);
  assert.equal(p.reference, 'SAC-4255797841');
  assert.equal(p.items[0].product, '1.25" Canvas');
  assert.equal(p.items[0].printedAs, '30x40');
  assert.equal(p.expectedCost.lumaprintsQuoteUsd, 141.2);
  assert.deepEqual(p._payload.items[0], { externalItemId: '1', subcategoryId: 101002, quantity: 1, width: 30, height: 40,
    file: { imageUrl: 'https://app.test/supplier-artwork/artworks/SAC0017/fulfillment/3x4.jpg' }, orderItemOptions: [3, 7] });
  assert.equal(p._payload.recipient.firstName, 'Test');
  assert.equal(p._payload.recipient.lastName, 'Buyer');
  assert.equal(p._payload.recipient.zipCode, '37046');
});

test('preview blocks an order not assigned to Lumaprints, and says which switches are off', async () => {
  const sensaria = world({ ledger: transition(null, 'prepared', { provider: 'sensaria', fields: { receiptId: RECEIPT } }) });
  const p = await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: sensaria.deps });
  assert.ok(p.blockers.some(b => /assigned to sensaria\. Move it to Lumaprints first/.test(b)));
  const none = world({ ledger: null });
  assert.ok((await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: none.deps })).blockers.some(b => /recommended supplier is Sensaria\. Move this order to Lumaprints/.test(b)));
  const off = world({ env: {} });
  const q = await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: off.deps });
  assert.equal(q.ready, false);
  assert.equal(q.switches.length, 4);
  // Lumaprints cannot make the product: blocked with its reason.
  const no = world();
  no.deps.quoteItem = async () => ({ eligible: false, status: 'unsupported-size', reason: '30x40 is outside the size limits' });
  assert.ok((await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: no.deps })).blockers.some(b => /cannot make this: 30x40 is outside/.test(b)));
});

test('submitted once, with the confirmation; a failure leaves it unknown and is never resent', async () => {
  const w = world();
  await assert.rejects(submitLumaprintsOrderForReceipt(RECEIPT, { confirm: 'yes', dashboardChecked: true }, { shopId: 77, deps: w.deps }), /SUBMIT 4255797841 TO LUMAPRINTS/);
  await assert.rejects(submitLumaprintsOrderForReceipt(RECEIPT, { confirm: lumaprintsConfirmation(RECEIPT) }, { shopId: 77, deps: w.deps }), /dashboard/);
  const record = await submitLumaprintsOrderForReceipt(RECEIPT, { confirm: lumaprintsConfirmation(RECEIPT), dashboardChecked: true }, { shopId: 77, deps: w.deps });
  assert.deepEqual([record.provider, record.state, record.supplierOrderId], ['lumaprints', 'submitted', 'LP-555']);
  assert.equal(w.state.sent.length, 1);
  assert.equal(w.state.review.status, 'supplier_submitted');
  assert.equal(w.state.review.approval.supplier, 'lumaprints');
  await assert.rejects(submitLumaprintsOrderForReceipt(RECEIPT, { confirm: lumaprintsConfirmation(RECEIPT), dashboardChecked: true }, { shopId: 77, deps: w.deps }), /Not submitted/);
  assert.equal(w.state.sent.length, 1);
  // A timeout: unknown, and verification finds it by its reference.
  const t = world({ submit: async () => { throw new Error('Lumaprints API is unavailable (HTTP 503).'); } });
  await assert.rejects(submitLumaprintsOrderForReceipt(RECEIPT, { confirm: lumaprintsConfirmation(RECEIPT), dashboardChecked: true }, { shopId: 77, deps: t.deps }), /may or may not have been created/);
  assert.equal(t.state.ledger.state, 'unknown');
  t.deps.findOrder = async reference => reference === 'SAC-4255797841' ? { orderNumber: 'LP-777', orderStatus: 'Processing' } : null;
  const v = await verifyLumaprintsSubmission(RECEIPT, { deps: t.deps });
  assert.deepEqual([v.found, v.orderId, v.record.state], [true, 'LP-777', 'submitted']);
  // A definite refusal: rejected.
  const r = world({ submit: async () => { throw new Error('Lumaprints API refused the request (HTTP 400): bad file.'); } });
  await assert.rejects(submitLumaprintsOrderForReceipt(RECEIPT, { confirm: lumaprintsConfirmation(RECEIPT), dashboardChecked: true }, { shopId: 77, deps: r.deps }), /rejected the order/);
  assert.equal(r.state.ledger.state, 'rejected');
  // Refused by Lumaprints (nothing created): once fixed, it may be submitted again.
  r.deps.submitOrder = async () => ({ duplicate: false, order: { orderNumber: 'LP-900' } });
  const again = await submitLumaprintsOrderForReceipt(RECEIPT, { confirm: lumaprintsConfirmation(RECEIPT), dashboardChecked: true }, { shopId: 77, deps: r.deps });
  assert.deepEqual([again.state, again.supplierOrderId], ['submitted', 'LP-900']);
});

test('recipient and print orientation', () => {
  assert.deepEqual(orientedSize('30x40', { width: 12000, height: 9000 }), { width: 40, height: 30 });
  assert.deepEqual(orientedSize('30x40', { width: 9000, height: 12000 }), { width: 30, height: 40 });
  const { issues } = lumaprintsRecipient({ name: 'A', first_line: '1 St', city: 'X', zip: '1', country_iso: 'US' });
  assert.ok(issues.some(i => /state or province/.test(i)));
});

test('the order ships with the cheapest method Lumaprints offers for the real address', async () => {
  const w = world();
  const preview = await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: w.deps });
  assert.equal(preview.shipping.method, 'ground');
  const noCarrier = world();
  noCarrier.deps.orderShipping = async () => ({ message: 'Standard carriers are temporarily unavailable for this address.', shippingMethods: [] });
  const blocked = await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: noCarrier.deps });
  assert.ok(blocked.blockers.some(b => /no shipping to this address.*temporarily unavailable/.test(b)));
});

test('freight (listed at $0, too large for regular carriers) is never chosen', async () => {
  const w = world();
  w.deps.orderShipping = async () => ({ message: 'The package is too large to ship via regular shipping method. Please contact customer service for freight quotation.',
    shippingMethods: [{ carrier: 'Freight', method: 'freight', cost: 0 }] });
  const preview = await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: w.deps });
  assert.equal(preview.shipping, null);
  assert.ok(preview.blockers.some(b => /no shipping to this address.*too large/.test(b)));
  const mixed = world();
  mixed.deps.orderShipping = async () => ({ shippingMethods: [{ carrier: 'Freight', method: 'freight', cost: 0 }, { carrier: 'FedEx/UPS/GLS', method: 'ground', cost: 30 }] });
  assert.equal((await previewLumaprintsOrder(RECEIPT, { shopId: 77, deps: mixed.deps })).shipping.method, 'ground');
});
