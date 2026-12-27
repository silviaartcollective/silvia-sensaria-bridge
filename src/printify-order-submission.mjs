// Orders sent to Printify, for a regular Etsy order moved to Printify or with
// Printify as its recommendation. One OK in the app does it all:
//   1. each item's Printify product (cheapest printer that makes it in the
//      artwork's orientation), its price, and shipping to the buyer's address;
//   2. the order is created (Printify charges nothing yet);
//   3. Printify's own price for that order is compared with the expected one;
//   4. it is sent to production, which charges the Printify account. A dearer
//      order is cancelled instead.
// Needs FULFILLMENT_LIVE_SUBMISSION_ENABLED and PRINTIFY_FULFILLMENT_ENABLED.
// PRINTIFY_AUTO_SUBMIT_ENABLED also sends new orders without an OK.
//
// Never twice: the submission record (supplier-order-ledger.mjs) is saved
// before the request, Printify is asked for the order reference first, and it
// refuses a reference it already has. Endpoints and fields as in
// https://developers.printify.com (orders).
import { readOrder, saveReview, validReceiptId } from './custom-order-store.mjs';
import { eligibleRegularReceipt } from './regular-order-routing.mjs';
import { resolveProviderArtworkAsset } from './fulfillment-assets.mjs';
import { artworkObjectExists, getJsonObject, putJsonObject, isMissingR2Object } from './r2.mjs';
import { createPrintifyOrder, getPrintifyOrderTracking, findPrintifyOrders, sendPrintifyOrderToProduction, cancelPrintifyOrder, getPrintifyShippingCost } from './printify.mjs';
import { scanPrintifyComparisonRows, getCachedPrintifyVariants } from './printify-comparison.mjs';
import { buildPrintifyCostsForRequest } from './printify-cost-builder.mjs';
import { ledgerStore, transition, blockedBy } from './supplier-order-ledger.mjs';
import { iossNote, iossRequired, iossHoldReason } from './ioss.mjs';
import { AUTO_HOLD_REASON } from './old-order-sku.mjs';

const flag = (env, name) => String(env[name] || '').trim().toLowerCase() === 'true';
const words = value => String(value ?? '').trim();
const usd = cents => Math.round(cents) / 100;
const money = value => '$' + Number(value).toFixed(2);
const locks = new Set();
const PRODUCT_NAMES = { P: 'Poster', C: 'Canvas', FC: 'Framed Canvas' };
const FINISH_CODES = { Black: 'BLK', White: 'WHT', Natural: 'NAT', Brown: 'DWD' };
// How much more than expected Printify may charge, before tax.
const tolerance = expected => Math.max(2, expected * 0.1);

export function printifySubmissionSettings(env = process.env) {
  return {
    masterEnabled: flag(env, 'FULFILLMENT_LIVE_SUBMISSION_ENABLED'),
    printifyEnabled: flag(env, 'PRINTIFY_FULFILLMENT_ENABLED'),
    autoEnabled: flag(env, 'PRINTIFY_AUTO_SUBMIT_ENABLED'),
    dailyLimit: Math.min(50, Math.max(1, Math.floor(Number(env.PRINTIFY_AUTO_SUBMIT_DAILY_LIMIT) || 5)))
  };
}
export const printifyConfirmation = receiptId => `SUBMIT ${receiptId} TO PRINTIFY`;
export const printifyReference = (artworkId, receiptId) => (/^[A-Z]+/.exec(words(artworkId).toUpperCase())?.[0] || 'ETSY') + '-' + receiptId;

// Approved, but not placed yet, is still an open order.
function checkEligible(order, receipt, shopId) {
  const review = order?.review || {};
  const approvedOnly = review.status === 'approved_for_manual_order' && !review.approval?.supplierOrderSubmitted && !review.supplierOrderId;
  return eligibleRegularReceipt({ ...order, staged: { ...order?.staged, receipt },
    review: approvedOnly ? { ...review, status: 'awaiting_supplier_approval' } : review }, shopId);
}

// Printify's address_to. Etsy shares no buyer phone, and an email only sometimes.
export function printifyAddress(receipt) {
  const name = words(receipt?.name), space = name.lastIndexOf(' '), email = words(receipt?.buyer_email);
  const address = { first_name: space > 0 ? name.slice(0, space) : name, last_name: space > 0 ? name.slice(space + 1) : name,
    ...(/^\S+@\S+\.\S+$/.test(email) ? { email } : {}), country: words(receipt?.country_iso).toUpperCase(), region: words(receipt?.state),
    address1: words(receipt?.first_line), address2: words(receipt?.second_line), city: words(receipt?.city), zip: words(receipt?.zip) };
  const issues = [];
  for (const [field, label] of [['first_name', 'name'], ['address1', 'street'], ['city', 'city'], ['zip', 'postal code'], ['country', 'country']])
    if (!address[field]) issues.push(`The Etsy shipping address has no ${label}.`);
  if (['US', 'CA', 'AU'].includes(address.country) && !address.region) issues.push('The Etsy shipping address has no state or province.');
  return { address, issues };
}

// The artwork filling a print area: the scale is the picture's width over the
// area's. fits is false when more than 3% of the picture would be cut off.
export function placeArtwork(asset, area) {
  const picture = Number(asset?.width) / Number(asset?.height), place = Number(area?.width) / Number(area?.height);
  if (!(picture > 0) || !(place > 0)) return { fits: false, scale: 1 };
  return { fits: Math.abs(Math.log(picture / place)) <= Math.log(1.03), scale: Math.round(Math.max(1, picture / place) * 1e4) / 1e4 };
}

// The cheapest priced Printify offer whose front print area has the artwork's shape.
export async function choosePrintifyOffer(record, asset, variantsOf) {
  const offers = (record?.meta?.offers || []).filter(offer => offer.quotedTotalUsd != null).sort((a, b) => a.quotedTotalUsd - b.quotedTotalUsd);
  let area = null;
  for (const offer of offers) {
    const variant = (await variantsOf(offer.blueprintId, offer.providerId)).find(item => Number(item.id) === Number(offer.variantId));
    const front = (variant?.placeholders || []).find(item => item.position === 'front');
    if (!front) continue;
    const placed = placeArtwork(asset, front);
    if (placed.fits) return { offer, scale: placed.scale };
    // The nearest shape, for the message.
    if (!area || Math.abs(front.width / front.height - asset.width / asset.height) < Math.abs(area.width / area.height - asset.width / asset.height)) area = front;
  }
  return { offer: null, reason: !offers.length ? '' : area ? `the artwork is ${asset.width}×${asset.height} px and Printify's print area is ${area.width}×${area.height} px, a different shape` : 'Printify lists no front print area for it' };
}

// Printify's prices for one item; missing ones are read with the app's private test product.
async function quoteItem(item, countryCode) {
  const row = { countryCode, productCode: item.productCode, product: PRODUCT_NAMES[item.productCode] || item.productCode,
    size: item.size, finishCode: FINISH_CODES[item.frame] || 'NONE', finish: item.frame || '—', sku: '' };
  const scan = async () => [...(await scanPrintifyComparisonRows({ rows: [row], countryCode })).values()][0] || null;
  let record = await scan();
  if ((record?.meta?.offers || []).length && !record.meta.offers.some(offer => offer.quotedTotalUsd != null)) {
    const [width, height] = String(item.size).split('x').map(Number);
    await buildPrintifyCostsForRequest({ countryCode, productCode: item.productCode, width, height, frame: item.frame || '', confirm: 'CREATE_UNPUBLISHED_PRINTIFY_PRICING_DRAFTS' });
    record = await scan();
  }
  return record;
}

function defaultDeps() {
  return { readOrder, saveReview, resolveAsset: resolveProviderArtworkAsset, artworkExists: artworkObjectExists, quoteItem, variants: getCachedPrintifyVariants,
    shippingCost: payload => getPrintifyShippingCost(payload), createOrder: payload => createPrintifyOrder(undefined, payload), getOrder: id => getPrintifyOrderTracking(id),
    findOrders: reference => findPrintifyOrders(reference), sendToProduction: id => sendPrintifyOrderToProduction(id), cancelOrder: id => cancelPrintifyOrder(id),
    supplierCopy: null, publicArtworkUrl: null, ledger: ledgerStore(), trackingRecord: async () => null, env: process.env, now: () => new Date(),
    wait: ms => new Promise(resolve => setTimeout(resolve, ms)), autoState: printifyAutoState() };
}

// The checks for one order, with Printify's live prices. Creates nothing.
export async function previewPrintifyOrder(receiptId, { shopId, latestReceipt = null, automatic = false, deps = {} } = {}) {
  const d = { ...defaultDeps(), ...deps };
  const id = validReceiptId(receiptId), settings = printifySubmissionSettings(d.env);
  const order = await d.readOrder(id), receipt = latestReceipt || order?.staged?.receipt || {};
  const review = order?.review || {}, plan = review.regularPlan || null, blockers = [];
  let eligible = null;
  const destination = { supplier: 'printify', country: words(receipt.country_iso).toUpperCase(), zip: receipt.zip, env: d.env || process.env };
  try { eligible = checkEligible(order, receipt, shopId ?? receipt.shop_id); }
  catch (error) { blockers.push(error.message); }
  const ledger = await d.ledger.read(id);
  if (automatic) {
    if (plan?.supplier !== 'printify') blockers.push('Printify is not the recommended supplier.');
    if (review.status !== 'awaiting_supplier_approval') blockers.push(`The order is ${review.status || 'not reviewed'}, not a new recommendation.`);
    if (ledger) blockers.push(`A submission record exists (${ledger.provider} · ${ledger.state}).`);
    if (iossRequired(destination)) blockers.push(iossHoldReason('printify'));
    if (review.skuMatch) blockers.push(AUTO_HOLD_REASON);
  } else if (ledger?.provider ? ledger.provider !== 'printify' : plan?.supplier !== 'printify')
    blockers.push(`This order is with ${ledger?.provider || plan?.provider || plan?.supplier || 'no supplier yet'}. Move it to Printify first ("Move this order to another supplier").`);
  const blocked = blockedBy(ledger, 'printify');
  if (blocked) blockers.push(blocked);
  const tracking = await d.trackingRecord(id).catch(() => null);
  if (tracking?.supplier) blockers.push(`Order Tracking links this receipt to ${tracking.supplier} order ${tracking.supplierOrderId}; it was fulfilled elsewhere.`);
  const { address, issues } = printifyAddress(receipt);
  blockers.push(...issues);
  const items = eligible?.items || (eligible?.item ? [{ ...eligible.item, quantity: 1 }] : []), several = items.length > 1, lines = [];
  if (!blockers.length) for (const [index, item] of items.entries()) {
    const label = several ? ` (${item.artworkId} ${item.size})` : '';
    try {
      let asset = await d.resolveAsset({ artworkId: item.artworkId, size: item.size });
      if (!(await d.artworkExists(asset.key))) throw new Error('The production artwork is missing from R2');
      // A smaller copy of the same shape is quicker for Printify to read, when there is one.
      if (d.supplierCopy) asset = await d.supplierCopy(asset, item).catch(() => asset);
      const url = d.publicArtworkUrl ? d.publicArtworkUrl(asset.key) : asset.url;
      if (!url) throw new Error('The production artwork has no download link');
      const quote = await d.quoteItem(item, eligible.countryCode);
      const { offer, scale, reason } = await choosePrintifyOffer(quote, asset, d.variants);
      if (!offer) throw new Error('Printify cannot make this: ' + (reason || quote?.reason || 'no product with a price was found'));
      const quantity = Number(item.quantity || 1);
      lines.push({ item, asset, offer, quantity, payload: { print_provider_id: Number(offer.providerId), blueprint_id: Number(offer.blueprintId), variant_id: Number(offer.variantId),
        print_areas: { front: [{ src: url, scale, x: 0.5, y: 0.5, angle: 0 }] }, ...(item.productCode === 'P' ? {} : { print_details: { print_on_side: 'mirror' } }),
        quantity, external_id: id + '-' + (index + 1) } });
    } catch (error) { blockers.push((error?.message || String(error)).replace(/\.$/, '') + label + '.'); }
  }
  if (eligible && !items.length) blockers.push('This receipt has no items to order.');
  const reference = printifyReference(items[0]?.artworkId || plan?.artworkId, id);
  let shippingUsd = null, productionUsd = null, payload = null;
  if (!blockers.length) {
    productionUsd = lines.reduce((sum, line) => sum + line.offer.productionUsd * line.quantity, 0);
    try {
      const answer = await d.shippingCost({ address_to: address, line_items: lines.map(({ payload: { print_areas, print_details, ...line } }) => line) });
      // 0 is a real answer (free shipping); a missing one is not.
      if (answer?.standard == null || !Number.isFinite(Number(answer.standard))) throw new Error('no standard shipping to this address');
      shippingUsd = usd(Number(answer.standard));
    } catch (error) { blockers.push('Printify shipping to this address could not be priced: ' + (error?.message || error) + '.'); }
    payload = { external_id: reference, label: reference, line_items: lines.map(line => line.payload), shipping_method: 1,
      is_printify_express: false, is_economy_shipping: false, send_shipping_notification: false, address_to: address };
  }
  const expectedUsd = shippingUsd == null ? null : Math.round((productionUsd + shippingUsd) * 100) / 100;
  // The recommendation's price is what the operator (or the automatic choice) relied on.
  if (automatic && expectedUsd != null && Number.isFinite(plan?.quotedTotalUsd) && expectedUsd - plan.quotedTotalUsd > tolerance(plan.quotedTotalUsd))
    blockers.push(`Printify now prices this order at ${money(expectedUsd)}, not the ${money(plan.quotedTotalUsd)} it was chosen for.`);
  const switches = [];
  if (!settings.masterEnabled) switches.push('FULFILLMENT_LIVE_SUBMISSION_ENABLED is not true');
  if (!settings.printifyEnabled) switches.push('PRINTIFY_FULFILLMENT_ENABLED is not true');
  if (automatic && !settings.autoEnabled) switches.push('PRINTIFY_AUTO_SUBMIT_ENABLED is not true');
  return { receiptId: id, supplier: 'printify', ready: !blockers.length && !switches.length, blockers, switches, customsNote: iossNote(destination), reference, address,
    items: lines.map(line => ({ artworkId: line.item.artworkId, size: line.item.size, quantity: line.quantity, product: line.offer.product, printer: line.offer.printProvider,
      variant: line.offer.variantTitle, productionUsd: line.offer.productionUsd, artwork: { key: line.asset.key, width: line.asset.width, height: line.asset.height } })),
    expectedCost: { productionUsd: productionUsd == null ? null : Math.round(productionUsd * 100) / 100, shippingUsd, totalUsd: expectedUsd },
    submission: ledger, confirmation: printifyConfirmation(id), _payload: payload, _planSignature: plan?.signature || null };
}

const definiteRejection = error => Number(error?.status) >= 400 && Number(error?.status) < 500 && ![408, 409, 429].includes(Number(error.status));
const statusOf = order => words(order?.status).toLowerCase();
const IN_PRODUCTION = new Set(['sending-to-production', 'in-production', 'fulfilled', 'partially-fulfilled', 'sending_to_production_delegate', 'sending_to_production_delegate_sync', 'delivered', 'shipped']);
const STUCK = { 'payment-not-received': 'Printify could not charge your card. Fix the payment method in Printify and pay the order there.',
  'has-issues': 'Printify reports a problem with this order (often the address). Open it in Printify.', unfulfillable: 'Printify cannot make this order now. Cancel it in Printify and move it to another supplier.',
  'source-check-failed': 'Printify could not use the artwork file. Open the order in Printify.' };

// The order's cost at Printify before tax, or null while it is being worked
// out. A line's cost may be per piece or per line, so the lower fitting one counts.
export function printifyOrderCost(order, expectedUsd) {
  const lines = order?.line_items || [], ship = Number(order?.total_shipping) || lines.reduce((sum, line) => sum + (Number(line.shipping_cost) || 0), 0);
  if (!lines.length || lines.some(line => !(Number(line.cost) > 0))) return null;
  const once = usd(lines.reduce((sum, line) => sum + Number(line.cost), 0) + ship), each = usd(lines.reduce((sum, line) => sum + Number(line.cost) * (Number(line.quantity) || 1), 0) + ship);
  return each <= expectedUsd + tolerance(expectedUsd) ? each : Math.abs(once - expectedUsd) <= tolerance(expectedUsd) ? once : each;
}

// Takes a created order the rest of the way: price check, then production.
// Safe to call again: it reads where the order is first.
async function advance(id, record, d, { tries = 6 } = {}) {
  const at = () => d.now().toISOString();
  const save = async (fields, note, state = 'submitted') => {
    record = transition(record, state, { provider: 'printify', at: at(), note, fields });
    await d.ledger.write(id, record); return record;
  };
  let sent = false;
  for (let turn = 0; turn < tries; turn++) {
    if (turn) await d.wait(2500);
    let order;
    try { order = await d.getOrder(record.supplierOrderId); } catch (error) { record = { ...record, lastError: String(error?.message || error).slice(0, 300) }; continue; }
    const status = statusOf(order);
    if (IN_PRODUCTION.has(status)) return save({ production: 'sent', supplierStatus: status, productionNote: '', lastError: '' }, 'In production at Printify.');
    if (STUCK[status]) return save({ production: 'attention', supplierStatus: status, productionNote: STUCK[status] }, STUCK[status]);
    if (status === 'canceled') return reopen(id, record, d, 'The order was cancelled at Printify.');
    // pending or cost-calculation, or not updated yet after it was sent.
    if (status !== 'on-hold' || sent) continue;
    const expected = Number(record.expectedUsd), cost = printifyOrderCost(order, expected);
    if (cost == null) continue;
    if (!(expected > 0) || cost > expected + tolerance(expected)) {
      const why = `Printify charges ${money(cost)} for this order, more than the expected ${money(expected)}.`;
      try { await d.cancelOrder(record.supplierOrderId); }
      catch (error) { return save({ production: 'attention', supplierStatus: status, productionNote: why + ' It is not in production. Send or cancel it in Printify.' }, why + ' Cancelling it failed: ' + (error?.message || error)); }
      return reopen(id, record, d, why + ' It was cancelled at Printify and nothing was charged.');
    }
    try { await d.sendToProduction(record.supplierOrderId); }
    catch (error) { record = { ...record, lastError: String(error?.message || error).slice(0, 300) }; continue; }
    sent = true;
    await save({ production: 'sending', supplierStatus: 'sending-to-production', chargedUsd: cost, taxUsd: usd(Number(order.total_tax) || 0), productionNote: '', lastError: '' }, 'Sent to production: ' + money(cost) + ' before tax.');
  }
  if (record.production === 'sending') return record;
  return save({ production: 'waiting', productionNote: 'Printify is still preparing this order. The app sends it to production by itself within 15 minutes.' + (record.lastError ? ' Last answer: ' + record.lastError : '') }, 'Not in production yet.');
}
// The supplier did not make it: the order can be sent again or moved.
async function reopen(id, record, d, why) {
  record = transition(record, 'rejected', { provider: 'printify', at: d.now().toISOString(), note: why, fields: { lastError: why, production: '', productionNote: '', cancelledOrderId: record.supplierOrderId, supplierOrderId: '' } });
  await d.ledger.write(id, record);
  const order = await d.readOrder(id);
  await d.saveReview(id, { ...order.review, status: 'approved_for_manual_order', supplierOrderId: null, approval: { ...(order.review?.approval || {}), supplierOrderSubmitted: false } });
  return record;
}

// The live order under this reference, and a free reference if every earlier one was cancelled.
async function lookUp(base, d) {
  for (let n = 1; n <= 6; n++) {
    const reference = n === 1 ? base : base + '-' + n, orders = await d.findOrders(reference);
    if (!orders.length) return { reference, order: null };
    const live = orders.find(order => statusOf(order) !== 'canceled');
    if (live) return { reference, order: live };
  }
  throw new Error('Printify already has several cancelled orders for this receipt. Place it in Printify.');
}

// The one order request, recorded at every step. Callers hold the lock.
async function sendOnce(id, preview, d, { note, approval = {} }) {
  const at = () => d.now().toISOString();
  const known = await lookUp(preview.reference, d);
  let record = await d.ledger.read(id);
  record = transition(record, 'prepared', { provider: 'printify', at: at(), fields: { receiptId: id, reference: known.reference, expectedUsd: preview.expectedCost.totalUsd, lastError: '', production: '', productionNote: '' } });
  record = transition(record, 'queued', { provider: 'printify', at: at(), note });
  // Saved before the request: if the app stops now, the order is checked with Printify, never sent again on its own.
  record = transition(record, 'submitting', { provider: 'printify', at: at() });
  await d.ledger.write(id, record);
  let supplierOrderId = words(known.order?.id), found = Boolean(supplierOrderId);
  if (!found) {
    try { supplierOrderId = words((await d.createOrder({ ...preview._payload, external_id: known.reference, label: known.reference }))?.id); }
    catch (error) {
      if (definiteRejection(error)) {
        record = transition(record, 'rejected', { provider: 'printify', at: at(), note: String(error.message).slice(0, 400), fields: { lastError: String(error.message).slice(0, 400) } });
        await d.ledger.write(id, record);
        throw Object.assign(new Error('Printify did not accept the order: ' + error.message), { record });
      }
      // No clear answer (creating the product can take long): Printify knows whether it has it.
      for (let turn = 0; turn < 4 && !supplierOrderId; turn++) {
        await d.wait(4000);
        supplierOrderId = words((await d.findOrders(known.reference).catch(() => []))[0]?.id);
      }
      record.lastError = String(error?.message || error).slice(0, 400);
    }
  }
  if (!supplierOrderId) {
    record = transition(record, 'unknown', { provider: 'printify', at: at(), note: record.lastError || 'Printify answered without an order number.' });
    await d.ledger.write(id, record);
    throw Object.assign(new Error('Printify did not confirm the order. Press "Check Printify status" in a few minutes: if Printify has it, the app finishes it. It is not sent twice.'), { record });
  }
  record = transition(record, 'submitted', { provider: 'printify', at: at(), fields: { supplierOrderId, production: 'waiting', lastError: '' }, note: found ? 'Printify already had this order; it was not created again.' : '' });
  await d.ledger.write(id, record);
  await markSubmitted(id, record, d, approval);
  return advance(id, record, d);
}
async function markSubmitted(id, record, d, approval = {}) {
  const at = d.now().toISOString(), order = await d.readOrder(id);
  await d.saveReview(id, { ...order.review, status: 'supplier_submitted', supplierOrderId: record.supplierOrderId, updatedAt: at,
    approval: { ...(order.review?.approval || {}), ...approval, supplierOrderSubmitted: true, supplier: 'printify', submittedAt: at } });
}

// Sends one order, once. Returns the submission record.
export async function submitPrintifyOrder(receiptId, input = {}, { shopId, latestReceipt, deps = {} } = {}) {
  const d = { ...defaultDeps(), ...deps }, id = validReceiptId(receiptId);
  if (locks.has(id)) throw new Error('This order is already being sent.');
  locks.add(id);
  try {
    if (input?.confirm !== printifyConfirmation(id)) throw new Error('Confirm the Printify order first.');
    const preview = await previewPrintifyOrder(id, { shopId, latestReceipt, deps: d });
    if (preview.switches.length) throw new Error('Ordering at Printify is switched off in Render: ' + preview.switches.join('; ') + '.');
    if (preview.blockers.length) throw new Error('Not sent: ' + preview.blockers.join(' '));
    // The OK was for this price.
    const agreed = Number(input.expectedUsd);
    if (!(agreed > 0) || preview.expectedCost.totalUsd > agreed + 0.5) throw new Error(`The price is now ${money(preview.expectedCost.totalUsd)}. Press Order with Printify again to see it.`);
    return await sendOnce(id, preview, d, { note: `Confirmed in the app at ${money(agreed)}.`, approval: { method: 'operator' } });
  } finally { locks.delete(id); }
}

// Where the order is at Printify. Finishes one that was not in production yet.
export async function verifyPrintifySubmission(receiptId, { deps = {} } = {}) {
  const d = { ...defaultDeps(), ...deps }, id = validReceiptId(receiptId);
  if (locks.has(id)) throw new Error('This order is being sent right now. Check again in a minute.');
  locks.add(id);
  try {
    let record = await d.ledger.read(id);
    if (record?.provider !== 'printify') return { found: false, record, note: 'This order was not sent to Printify.' };
    if (['unknown', 'submitting'].includes(record.state)) {
      const orders = await d.findOrders(record.reference), live = orders.find(order => statusOf(order) !== 'canceled');
      if (!live) return { found: false, record, note: 'Printify has no order ' + record.reference + '.' };
      record = transition(record, 'submitted', { provider: 'printify', at: d.now().toISOString(), fields: { supplierOrderId: words(live.id), production: 'waiting' }, note: 'Found at Printify by its reference.' });
      await d.ledger.write(id, record); await markSubmitted(id, record, d);
    }
    if (!['submitted', 'accepted'].includes(record.state)) return { found: false, record, note: record.lastError || 'Printify has no open order for this receipt.' };
    if (record.production !== 'sent' && printifySubmissionSettings(d.env).masterEnabled && printifySubmissionSettings(d.env).printifyEnabled) record = await advance(id, record, d, { tries: 3 });
    return { found: Boolean(record.supplierOrderId), record, orderId: record.supplierOrderId, status: record.supplierStatus || '', note: record.productionNote || record.lastError || '' };
  } finally { locks.delete(id); }
}

// Automatic sending: since when, and how many each day.
const AUTO_STATE_KEY = 'fulfillment/auto-submit/printify-state.json';
export function printifyAutoState({ get = getJsonObject, put = putJsonObject } = {}) {
  return {
    async read() { try { return await get(AUTO_STATE_KEY); } catch (error) { if (isMissingR2Object(error) || error?.code === 'missing') return {}; throw error; } },
    write: value => put(AUTO_STATE_KEY, value)
  };
}
// Orders placed before it was switched on are never sent on their own.
export async function syncPrintifyAutoActivation({ env = process.env, state = printifyAutoState(), now = () => new Date() } = {}) {
  const current = await state.read(), on = Object.values(printifySubmissionSettings(env)).slice(0, 3).every(Boolean);
  if (!on) { if (current.enabledSince) await state.write({ ...current, enabledSince: null }); return null; }
  if (current.enabledSince) return current.enabledSince;
  await state.write({ ...current, enabledSince: now().toISOString() });
  return now().toISOString();
}
export async function autoSubmitPrintifyOrder(receiptId, { shopId, latestReceipt, deps = {} } = {}) {
  const d = { ...defaultDeps(), ...deps }, id = validReceiptId(receiptId), settings = printifySubmissionSettings(d.env);
  if (!settings.autoEnabled || !settings.masterEnabled || !settings.printifyEnabled) return { receiptId: id, status: 'off' };
  const order = await d.readOrder(id), review = order?.review || {}, plan = review.regularPlan || null;
  if (plan?.supplier !== 'printify' || review.status !== 'awaiting_supplier_approval') return { receiptId: id, status: 'not_printify' };
  if (review.automaticSubmission?.planSignature && review.automaticSubmission.planSignature === plan.signature) return { receiptId: id, status: 'already_held' };
  const state = await d.autoState.read(), receipt = latestReceipt || order?.staged?.receipt || {};
  const placed = Number(receipt.create_timestamp || receipt.created_timestamp) * 1000;
  if (!state.enabledSince || !(placed >= Date.parse(state.enabledSince))) return { receiptId: id, status: 'before_switch_on' };
  const day = d.now().toISOString().slice(0, 10), sent = state.days?.[day] || 0;
  if (sent >= settings.dailyLimit) return { receiptId: id, status: 'daily_limit', reasons: [`${settings.dailyLimit} Printify orders were already sent automatically today.`] };
  if (locks.has(id)) return { receiptId: id, status: 'already_processing' };
  locks.add(id);
  try {
    const preview = await previewPrintifyOrder(id, { shopId, latestReceipt, automatic: true, deps: d });
    if (!preview.ready) {
      const reasons = [...preview.switches, ...preview.blockers];
      await d.saveReview(id, { ...review, automaticSubmission: { status: 'held', supplier: 'printify', planSignature: plan.signature, reasons, at: d.now().toISOString() } });
      return { receiptId: id, status: 'held', reasons };
    }
    // Counted before the request, so a crash cannot exceed the limit.
    await d.autoState.write({ ...state, days: { ...Object.fromEntries(Object.entries(state.days || {}).slice(-30)), [day]: sent + 1 } });
    const record = await sendOnce(id, preview, d, { note: 'Sent automatically: every check passed (' + money(preview.expectedCost.totalUsd) + ').',
      approval: { method: 'automatic', approvedAt: d.now().toISOString(), planSignature: plan.signature } });
    return { receiptId: id, status: record.state === 'rejected' ? 'failed' : 'submitted', record, ...(record.state === 'rejected' ? { reasons: [record.lastError] } : {}) };
  } catch (error) { return { receiptId: id, status: 'failed', reasons: [String(error?.message || error)] }; }
  finally { locks.delete(id); }
}
