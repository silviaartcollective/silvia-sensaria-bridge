import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { matchOldOrderLine, oldOrderMatches, withConfirmedSkus, AUTO_HOLD_REASON } from '../src/old-order-sku.mjs';
import { eligibleRegularReceipt } from '../src/regular-order-routing.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const PREFIX = /const PREFIX='(\w+)'/.exec(read('src/regular-order-routing.mjs'))[1], ART = PREFIX + '0900', LISTING = 4500000001;
const entry = { status: 'converted', artworkId: ART };
const line = (size, style, more = {}) => ({ transaction_id: 71, sku: '4c7da41c_51', listing_id: LISTING, title: 'Fake', quantity: 1,
  variations: [size && { formatted_name: 'Size', formatted_value: size }, style && { formatted_name: 'Product - Style', formatted_value: style }].filter(Boolean), ...more });
const match = (size, style, e = entry, more) => matchOldOrderLine(line(size, style, more), e, PREFIX);
const P = 'Classic Matte Paper Poster - -';

test('exact options give the new SKU', () => {
  for (const [size, style, sku] of [['75x100 cm / 30x40″', P, 'P-3040'], ['60x90 cm / 24x36″', P, 'P-2436'], ['20x25 cm / 8x10&quot;', 'Premium Matte Paper Poster - -', 'P-810'],
    ['27x35 cm / 11x14″', P, 'P-1114'], ['40x50 cm / 16x20″', 'Canvas - -', 'C-1620'], ['60x90 cm / 24x36″', 'Framed Canvas - Dark wood frame', 'FC-2436-BRN'],
    ['36" x 24"', 'Framed Canvas - Black', 'FC-2436-BLK']]) {
    const result = match(size, style);
    assert.equal(result.newSku, ART + '-' + sku, size + ' ' + style + ': ' + result.reason);
  }
  assert.equal(matchOldOrderLine({ ...line('75x100 cm / 30x40″'), variations: [{ formatted_name: 'Size', formatted_value: '75x100 cm / 30x40″' }, { formatted_name: 'Finish', formatted_value: P }] }, entry, PREFIX).newSku, ART + '-P-3040');
});

test('anything unclear stays in manual review, with the reason', () => {
  for (const [size, style, reason] of [['21x29.7 cm / 8x12&quot;', P, /different sizes/], ['30x40 cm', P, /inches/], ['50x70 cm / 20x28″', P, /no supplier product/], ['60x90 cm / 24x36″', 'Framed Canvas - Wood frame', /frame colour/],
    ['60x90 cm / 24x36″', 'Semi-Glossy Paper Poster', /matte poster/], ['60x90 cm / 24x36″', 'Framed Matte Poster - Black', /matte poster/], ['50x70 cm / 20x28″', null, /clear style/], [null, P, /clear size/], ['60x90 cm / 24x36″', 'Black', /poster or a canvas/]])
    { const result = match(size, style); assert.equal(result.ok, false, size + ' ' + style); assert.match(result.reason, reason); }
  assert.match(match('75x100 cm / 30x40″', P, null).reason, /not converted yet/);
  assert.match(match('75x100 cm / 30x40″', P, { ...entry, status: 'reserved' }).reason, /not finished/);
  const extra = line('75x100 cm / 30x40″', P); extra.variations.push({ formatted_name: 'Border', formatted_value: 'White' });
  assert.match(matchOldOrderLine(extra, entry, PREFIX).reason, /Border/);
});

const order = (transactions = [line('75x100 cm / 30x40″', P)]) => ({ staged: { source: 'manual-etsy-import', receipt: { receipt_id: 991, is_paid: true, was_paid: true, shop_id: 5, name: 'Test Buyer', first_line: '1 Test St', city: 'Testville', state: 'PA', zip: '10000', country_iso: 'US', transactions } }, review: {} });
const confirm = o => { const { lines } = oldOrderMatches({ receipt: o.staged.receipt, review: o.review, listings: { [LISTING]: entry }, prefix: PREFIX }); o.review.skuMatch = { at: 'now', lines }; return o; };

test('the order is routed only after its match is confirmed, and goes back to review if a line changes', () => {
  const o = order();
  assert.throws(() => eligibleRegularReceipt(o, 5), /does not have a converted/);
  confirm(o);
  assert.equal(eligibleRegularReceipt(o, 5).item.sku, ART + '-P-3040');
  assert.equal(o.staged.receipt.transactions[0].sku, '4c7da41c_51', 'the Etsy receipt itself is untouched');
  for (const change of [{ sku: 'other_1' }, { listing_id: 1 }, { transaction_id: 72 }, { variations: line('60x90 cm / 24x36″', P).variations }]) {
    const changed = structuredClone(o); Object.assign(changed.staged.receipt.transactions[0], change);
    assert.throws(() => eligibleRegularReceipt(changed, 5), /does not have a converted/);
  }
});

test('one unclear item keeps the whole order in review; new SKUs, shipped orders and later artwork changes', () => {
  const listings = { [LISTING]: entry }, view = (o, l = listings) => oldOrderMatches({ receipt: o.staged.receipt, review: o.review, listings: l, prefix: PREFIX });
  assert.equal(view(order([line('75x100 cm / 30x40″', P), line('30x40 cm', P, { transaction_id: 72 })])).ready, false);
  assert.equal(view(order([line('x', P, { sku: ART + '-P-3040' })])).needed, false);
  const shipped = order(); shipped.staged.receipt.is_shipped = true; assert.equal(view(shipped).needed, false);
  const late = order(); late.staged.receipt.create_timestamp = 1700000000;
  assert.match(view(late, { [LISTING]: { ...entry, lastReconvertedAt: '2026-01-01T00:00:00Z' } }).lines[0].warning, /artwork was replaced/);
  assert.equal(view(confirm(order())).confirmed, true);
  assert.equal(withConfirmedSkus({ transactions: [line('a', 'b')] }, {}).transactions[0].sku, '4c7da41c_51');
});

test('confirming saves what was on the screen, only once and only before approval', async () => {
  const server = read('src/server.mjs'), start = server.indexOf('  const oldSkuRoute='), end = server.indexOf('  const regularRoute=url.pathname', start);
  let o = order(), saved = null; const run = (method, body) => vm.runInNewContext('(async()=>{' + server.slice(start, end) + '})()', { req: { method, headers: { 'content-type': 'application/json' } }, res: {}, url: { pathname: '/api/fulfillment-review/991/old-sku' },
    requireAdminApi: () => true, readOrder: async () => o, loadListingConverterMap: async () => ({ listings: { [LISTING]: entry } }), oldOrderMatches, readJsonBody: async () => body, saveReview: async (id, review) => { saved = review; }, sendJson: (res, status, value) => ({ status, ...value }) });
  assert.equal((await run('GET')).lines[0].newSku, ART + '-P-3040');
  assert.match((await run('POST', { skus: [ART + '-P-2436'] })).error, /changed since/); assert.equal(saved, null);
  assert.equal((await run('POST', { skus: [ART + '-P-3040'] })).confirmed, true); assert.equal(saved.skuMatch.lines[0].oldSku, '4c7da41c_51');
  o.review.status = 'approved_for_manual_order'; assert.match((await run('POST', { skus: [ART + '-P-3040'] })).error, /already approved/);
});

test('a matched order is never sent automatically', () => {
  for (const file of ['src/artelo-order-submission.mjs', 'src/printshrimp-order-submission.mjs']) assert.match(read(file), /if \(automatic && review\.skuMatch\) blockers\.push\(AUTO_HOLD_REASON\);/);
  assert.match(AUTO_HOLD_REASON, /never sent automatically/);
});
