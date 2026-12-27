import test from 'node:test';
import assert from 'node:assert/strict';
import { previewPrintifyOrder, submitPrintifyOrder, verifyPrintifySubmission, autoSubmitPrintifyOrder, syncPrintifyAutoActivation, printifyConfirmation,
  placeArtwork, choosePrintifyOffer, printifyAddress, printifyOrderCost } from '../src/printify-order-submission.mjs';
import { findPrintifyOrders, sendPrintifyOrderToProduction } from '../src/printify.mjs';
import { transition } from '../src/supplier-order-ledger.mjs';

const RECEIPT = '4255797841', KEY = 'SAC-' + RECEIPT;
const ENV = { FULFILLMENT_LIVE_SUBMISSION_ENABLED: 'true', PRINTIFY_FULFILLMENT_ENABLED: 'true' };
const http = (status, message) => Object.assign(new Error('Printify API ' + status + ': ' + message), { status });
const area = (id, width, height) => ({ id, placeholders: [{ position: 'front', width, height }] });
const offer = (variantId, quotedTotalUsd, more = {}) => ({ blueprintId: 944, providerId: 99, variantId, variantTitle: '40" x 60" / Black', product: 'Framed canvas', printProvider: 'Choice',
  productionUsd: quotedTotalUsd - 133.09, shippingUsd: 133.09, quotedTotalUsd, ...more });

// A fake Printify that keeps orders and moves them along as its documentation says.
function world({ assigned = true, env = ENV, review = {}, transactions, answers = {} } = {}) {
  const receipt = { receipt_id: Number(RECEIPT), shop_id: 77, was_paid: true, is_paid: true, name: 'Test Buyer', first_line: '1 Main St', city: 'Testville', state: 'TN', zip: '37046', country_iso: 'US',
    create_timestamp: Date.parse('2026-12-26T09:00:00Z') / 1000, transactions: transactions || [{ transaction_id: 9, quantity: 1, sku: 'SAC0104-FC-4060-BLK', listing_id: 1, price: { amount: 46000, divisor: 100 } }] };
  const w = { orders: [], calls: [], status: 'cost-calculation', cost: 18461, ship: 13309, auto: {},
    ledger: assigned ? transition(null, 'prepared', { provider: 'printify', fields: { receiptId: RECEIPT } }) : null,
    review: { classification: 'regular', status: 'approved_for_manual_order', regularPlan: { supplier: 'lumaprints', artworkId: 'SAC0104' }, ...review } };
  const find = id => w.orders.find(order => order.id === id);
  w.deps = { env, now: () => new Date('2026-12-26T10:00:00Z'), wait: async () => {}, trackingRecord: async () => null,
    readOrder: async () => ({ staged: { receipt, source: 'manual-etsy-import' }, review: w.review }), saveReview: async (id, value) => { w.review = value; },
    ledger: { read: async () => w.ledger, write: async (id, record) => { w.ledger = structuredClone(record); } },
    autoState: { read: async () => w.auto, write: async value => { w.auto = value; } },
    resolveAsset: async ({ artworkId }) => ({ key: 'artworks/' + artworkId + '/fulfillment/2x3.jpg', width: 12000, height: 18000 }), artworkExists: async () => true,
    publicArtworkUrl: key => 'https://app.test/' + key,
    quoteItem: async () => ({ meta: { offers: [offer(2, 317.88), offer(1, 317.70), offer(3, 346.05)] } }),
    variants: async () => [area(1, 18000, 12000), area(2, 12000, 18000), area(3, 12000, 18000)],
    shippingCost: async payload => { w.calls.push(['shipping', payload]); return { standard: w.ship }; },
    findOrders: async reference => w.orders.filter(order => order.reference === reference),
    createOrder: async payload => { w.calls.push(['create', payload]); if (w.orders.some(order => order.reference === payload.external_id)) throw http(409, 'exists');
      const order = { id: 'pfy' + (w.orders.length + 1), reference: payload.external_id, status: w.status, total_shipping: w.ship, total_tax: 2204, reads: 0, line_items: payload.line_items.map(line => ({ cost: 0, quantity: line.quantity })) };
      w.orders.push(order); return { id: order.id }; },
    getOrder: async id => { const order = find(id); w.calls.push(['get', order.status]);
      if (order.status === 'cost-calculation' && ++order.reads > 1) { order.status = 'on-hold'; for (const line of order.line_items) line.cost = w.cost; }
      else if (order.status === 'sending-to-production') order.status = 'in-production';
      return structuredClone(order); },
    sendToProduction: async id => { w.calls.push(['produce', id]); find(id).status = w.declined ? 'payment-not-received' : 'sending-to-production'; return { id }; },
    cancelOrder: async id => { w.calls.push(['cancel', id]); find(id).status = 'canceled'; return {}; }, ...answers };
  w.count = name => w.calls.filter(call => call[0] === name).length;
  w.submit = (input = {}) => submitPrintifyOrder(RECEIPT, { confirm: printifyConfirmation(RECEIPT), expectedUsd: 317.88, ...input }, { shopId: 77, deps: w.deps });
  return w;
}

test('preview: the cheapest offer in the artwork\'s shape, the real shipping, and nothing is created', async () => {
  const w = world(), p = await previewPrintifyOrder(RECEIPT, { shopId: 77, deps: w.deps });
  assert.deepEqual([p.blockers, p.ready, p.reference], [[], true, KEY]);
  // Offer 1 is cheaper, but it is the landscape one.
  assert.equal(p._payload.line_items[0].variant_id, 2);
  assert.deepEqual(p._payload.line_items[0].print_areas.front, [{ src: 'https://app.test/artworks/SAC0104/fulfillment/2x3.jpg', scale: 1, x: 0.5, y: 0.5, angle: 0 }]);
  assert.deepEqual(p._payload.line_items[0].print_details, { print_on_side: 'mirror' });
  assert.deepEqual([p.expectedCost.totalUsd, p._payload.shipping_method, p._payload.send_shipping_notification], [317.88, 1, false]);
  assert.equal(w.count('create') + w.count('produce'), 0);
});

test('one OK: created, price checked, sent to production once', async () => {
  const w = world(), record = await w.submit();
  assert.deepEqual([record.state, record.production, record.supplierOrderId, record.chargedUsd], ['submitted', 'sent', 'pfy1', 317.7]);
  assert.deepEqual([w.count('create'), w.count('produce'), w.count('cancel')], [1, 1, 0]);
  assert.deepEqual([w.review.status, w.review.supplierOrderId], ['supplier_submitted', 'pfy1']);
  await assert.rejects(w.submit(), /already/);
  assert.equal(w.count('create'), 1, 'never twice');
});

test('a double click sends one order', async () => {
  const w = world(), results = await Promise.allSettled([w.submit(), w.submit()]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.deepEqual([w.count('create'), w.count('produce')], [1, 1]);
});

test('a dearer order is cancelled before it is charged, and can be sent again or moved', async () => {
  const w = world(); w.cost = 30000;
  const record = await w.submit();
  assert.equal(record.state, 'rejected'); assert.match(record.lastError, /\$433\.09.*nothing was charged/);
  assert.deepEqual([w.count('produce'), w.count('cancel'), w.review.status, w.review.supplierOrderId], [0, 1, 'approved_for_manual_order', null]);
  w.cost = 18461;
  assert.equal((await w.submit()).production, 'sent');
  assert.equal(w.orders[1].reference, KEY + '-2', 'Printify refuses a reference it already had');
});

test('a timeout does not lose or repeat the order', async () => {
  const w = world(), create = w.deps.createOrder;
  w.deps.createOrder = async payload => { await create(payload); throw new Error('The operation was aborted due to timeout'); };
  assert.equal((await w.submit()).production, 'sent');
  assert.deepEqual([w.count('create'), w.count('produce')], [1, 1]);
  // Printify shows it only later: "Check Printify status" finishes it.
  const late = world(), createLate = late.deps.createOrder, findOrders = late.deps.findOrders; let hidden = true;
  late.deps.createOrder = async payload => { await createLate(payload); throw new Error('timeout'); };
  late.deps.findOrders = async reference => hidden ? [] : findOrders(reference);
  await assert.rejects(late.submit(), /not sent twice/); assert.equal(late.ledger.state, 'unknown');
  await assert.rejects(late.submit(), /unknown/);
  hidden = false;
  const found = await verifyPrintifySubmission(RECEIPT, { deps: late.deps });
  assert.deepEqual([found.found, found.record.production, late.count('create'), late.review.status], [true, 'sent', 1, 'supplier_submitted']);
});

test('slow pricing waits and is finished later; a declined card is said, not retried', async () => {
  const w = world({ answers: {} }), get = w.deps.getOrder; let slow = true;
  w.deps.getOrder = async id => slow ? { status: 'cost-calculation', line_items: [] } : get(id);
  const waiting = await w.submit();
  assert.deepEqual([waiting.state, waiting.production, w.count('produce')], ['submitted', 'waiting', 0]);
  slow = false;
  assert.equal((await verifyPrintifySubmission(RECEIPT, { deps: w.deps })).record.production, 'sent');
  const card = world(); card.declined = true;
  const record = await card.submit();
  assert.deepEqual([record.production, card.count('produce')], ['attention', 1]); assert.match(record.productionNote, /could not charge your card/);
});

test('an order still shown on hold after it was sent is not sent again in the same run', async () => {
  const w = world(); w.deps.sendToProduction = async id => { w.calls.push(['produce', id]); return { id }; };
  assert.equal((await w.submit()).production, 'sending'); assert.equal(w.count('produce'), 1);
});

test('a refusal is final and says why; the price that was agreed is kept', async () => {
  const w = world({ answers: { createOrder: async () => { throw http(400, 'address invalid'); } } });
  await assert.rejects(w.submit(), /did not accept.*address invalid/); assert.equal(w.ledger.state, 'rejected');
  await assert.rejects(world().submit({ expectedUsd: 200 }), /price is now \$317\.88/);
  await assert.rejects(world().submit({ expectedUsd: undefined }), /price is now/);
  await assert.rejects(world().submit({ confirm: 'yes' }), /Confirm/);
});

test('blocked: other supplier, switches off, wrong shape, no shipping, bad address', async () => {
  const preview = w => previewPrintifyOrder(RECEIPT, { shopId: 77, deps: w.deps });
  const other = world(); other.ledger = transition(null, 'prepared', { provider: 'sensaria', fields: { receiptId: RECEIPT } });
  assert.match((await preview(other)).blockers[0], /with sensaria\. Move it to Printify/);
  assert.equal((await preview(world({ env: {} }))).switches.length, 2);
  await assert.rejects(world({ env: {} }).submit(), /switched off in Render/);
  assert.match((await preview(world({ answers: { variants: async () => [area(2, 15000, 18000), area(1, 9, 9), area(3, 9, 9)] } }))).blockers[0], /different shape/);
  assert.match((await preview(world({ answers: { shippingCost: async () => ({ express: 5 }) } }))).blockers[0], /no standard shipping/);
  assert.equal((await preview(world({ answers: { shippingCost: async () => ({ standard: 0 }) } }))).expectedCost.shippingUsd, 0);
  assert.deepEqual(printifyAddress({ name: 'A', first_line: '1 St', city: 'X', zip: '1', country_iso: 'us' }).issues, ['The Etsy shipping address has no state or province.']);
});

test('several items go as one order', async () => {
  const line = (id, sku, quantity) => ({ transaction_id: id, quantity, sku, listing_id: id, price: { amount: 1, divisor: 100 } });
  const w = world({ transactions: [line(1, 'SAC0104-FC-4060-BLK', 2), line(2, 'SAC0105-FC-4060-BLK', 1)] });
  const p = await previewPrintifyOrder(RECEIPT, { shopId: 77, deps: w.deps });
  assert.deepEqual(p._payload.line_items.map(item => item.quantity), [2, 1]);
  assert.equal(p.expectedCost.totalUsd, Math.round((184.79 * 3 + 133.09) * 100) / 100);
});

test('artwork placement and cost reading', async () => {
  assert.deepEqual(placeArtwork({ width: 3000, height: 4000 }, { width: 3000, height: 4000 }), { fits: true, scale: 1 });
  const wide = placeArtwork({ width: 3050, height: 4000 }, { width: 3000, height: 4000 }); assert.ok(wide.fits && wide.scale > 1.016);
  assert.equal(placeArtwork({ width: 4000, height: 3000 }, { width: 3000, height: 4000 }).fits, false);
  assert.equal((await choosePrintifyOffer({ meta: { offers: [offer(1, null)] } }, { width: 2, height: 3 }, async () => [])).offer, null);
  const order = { total_shipping: 1000, line_items: [{ cost: 5000, quantity: 2 }] };
  assert.equal(printifyOrderCost(order, 110), 110); assert.equal(printifyOrderCost(order, 60), 60);
  assert.equal(printifyOrderCost({ line_items: [{ cost: 0 }] }, 60), null, 'still being priced');
});

test('automatic: new recommended orders only, within the limit, held when a check fails', async () => {
  const env = { ...ENV, PRINTIFY_AUTO_SUBMIT_ENABLED: 'true' }, review = { status: 'awaiting_supplier_approval', regularPlan: { supplier: 'printify', artworkId: 'SAC0104', signature: 's1', quotedTotalUsd: 317.88 } };
  const make = (more = {}) => { const w = world({ assigned: false, env, review, ...more }); w.auto = { enabledSince: '2026-12-26T00:00:00Z' }; return w; };
  const run = w => autoSubmitPrintifyOrder(RECEIPT, { shopId: 77, deps: w.deps });
  const w = make(), sent = await run(w);
  assert.deepEqual([sent.status, sent.record.production, w.auto.days['2026-12-26']], ['submitted', 'sent', 1]);
  const old = make(); old.auto.enabledSince = '2026-12-26T09:30:00Z'; assert.equal((await run(old)).status, 'before_switch_on');
  const off = make({ env: ENV }); assert.equal((await run(off)).status, 'off');
  const full = make(); full.auto.days = { '2026-12-26': 5 }; assert.equal((await run(full)).status, 'daily_limit');
  const moved = make(); moved.ledger = transition(null, 'prepared', { provider: 'printify', fields: { receiptId: RECEIPT } }); assert.equal((await run(moved)).status, 'held');
  const dear = make(); dear.ship = 20000; const held = await run(dear);
  assert.equal(held.status, 'held'); assert.match(held.reasons[0], /now prices/); assert.equal(dear.count('create'), 0);
  assert.equal((await run(dear)).status, 'already_held');
  for (const x of [old, off, full, moved]) assert.equal(x.count('create'), 0);
  let state = {}; const store = { read: async () => state, write: async value => { state = value; } };
  assert.equal(await syncPrintifyAutoActivation({ env: ENV, state: store }), null);
  assert.ok(await syncPrintifyAutoActivation({ env, state: store }));
});

test('the API client: exact reference, right addresses, and no production with the switches off', async () => {
  const before = { fetch: globalThis.fetch, env: { ...process.env } }, seen = [];
  Object.assign(process.env, { PRINTIFY_API_TOKEN: 'test-only', PRINTIFY_SHOP_ID: '999' }); delete process.env.PRINTIFY_API_URL; delete process.env.PRINTIFY_FULFILLMENT_ENABLED;
  globalThis.fetch = async (url, options) => { seen.push(options.method + ' ' + url); return new Response(JSON.stringify({ id: 'abcde', data: [{ id: 'a', metadata: { shop_order_id: 'X-1' } }, { id: 'b', metadata: { shop_order_id: 'X-10' } }] })); };
  try {
    assert.deepEqual((await findPrintifyOrders('X-1')).map(order => order.id), ['a']);
    await assert.rejects(sendPrintifyOrderToProduction('abcde'), /disabled/); assert.equal(seen.length, 1);
    Object.assign(process.env, ENV); await sendPrintifyOrderToProduction('abcde');
    assert.deepEqual(seen, ['GET https://api.printify.com/v1/shops/999/orders.json?external_id=X-1', 'POST https://api.printify.com/v1/shops/999/orders/abcde/send_to_production.json']);
  } finally { globalThis.fetch = before.fetch; process.env = before.env; }
});
