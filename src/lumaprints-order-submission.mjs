// Explicit, one-order-at-a-time Lumaprints submission for a regular Etsy order
// assigned to Lumaprints: its recommendation, or moved there from the order's
// supplier panel ("Move this order to another supplier"). It follows the
// PrintShrimp submission (printshrimp-order-submission.mjs):
//   - FULFILLMENT_LIVE_SUBMISSION_ENABLED=true and LUMAPRINTS_FULFILLMENT_ENABLED=true,
//     with LUMAPRINTS_STORE_ID (a Standard Store),
//   - the receipt in SUPPLIER_SUBMISSION_ALLOWED_RECEIPTS (or "all"),
//   - the typed confirmation "SUBMIT <receipt> TO LUMAPRINTS" and the
//     operator's statement that the Lumaprints dashboard has no order for it.
// Each item's Lumaprints product (subcategory and options: canvas depth, wrap,
// frame) and price are looked up live, as Supplier Comparison does, so the
// order is for the product that was quoted. The submission record
// (supplier-order-ledger.mjs) is "submitting" before the request; a timeout
// leaves it "unknown", never sent again on its own. Lumaprints finds an order
// by its externalId (SAC-<receipt>), which also stops a repeat.
import { readOrder, saveReview, validReceiptId } from './custom-order-store.mjs';
import { eligibleRegularReceipt } from './regular-order-routing.mjs';
import { resolveProviderArtworkAsset } from './fulfillment-assets.mjs';
import { artworkObjectExists } from './r2.mjs';
import { submitLumaprintsOrder, findLumaprintsOrderByExternalId, lumaprintsOrderItem, checkLumaprintsImage, getLumaprintsOrderShipping } from './lumaprints.mjs';
import { scanLumaprintsComparisonRows, lumaprintsShippingMethods } from './lumaprints-comparison.mjs';
import { ledgerStore, transition, blockedBy } from './supplier-order-ledger.mjs';
import { iossNote } from './ioss.mjs';

const flag = (env, name) => String(env[name] || '').trim().toLowerCase() === 'true';
const words = value => String(value ?? '').trim();
const locks = new Set();
const PRODUCT_NAMES = { P: 'Poster', C: 'Canvas', FC: 'Framed Canvas' };
const FINISH_CODES = { Black: 'BLK', White: 'WHT', Natural: 'NAT', Brown: 'DWD' };

export function lumaprintsSubmissionSettings(env = process.env) {
  const list = words(env.SUPPLIER_SUBMISSION_ALLOWED_RECEIPTS);
  return {
    masterEnabled: flag(env, 'FULFILLMENT_LIVE_SUBMISSION_ENABLED'),
    lumaprintsEnabled: flag(env, 'LUMAPRINTS_FULFILLMENT_ENABLED'),
    storeIdSet: Boolean(words(env.LUMAPRINTS_STORE_ID)),
    allReceipts: list.toLowerCase() === 'all',
    allowedReceipts: new Set(list.split(/[\s,]+/).filter(Boolean))
  };
}
export const lumaprintsConfirmation = receiptId => `SUBMIT ${receiptId} TO LUMAPRINTS`;
// The order reference Lumaprints stores (externalId): the shop prefix and the receipt.
export const lumaprintsReference = (artworkId, receiptId) => (/^[A-Z]+/.exec(words(artworkId).toUpperCase())?.[0] || 'ETSY') + '-' + receiptId;

// The regular-order checks; an approval (or an assignment) is not "already placed".
function checkEligible(order, receipt, shopId) {
  const review = order?.review || {};
  const approvedOnly = review.status === 'approved_for_manual_order' && !review.approval?.supplierOrderSubmitted && !review.supplierOrderId;
  return eligibleRegularReceipt({ ...order, staged: { ...order?.staged, receipt },
    review: approvedOnly ? { ...review, status: 'awaiting_supplier_approval' } : review }, shopId);
}

// The Lumaprints recipient from the Etsy shipping address. Etsy shares no buyer phone.
export function lumaprintsRecipient(receipt) {
  const name = words(receipt?.name), space = name.lastIndexOf(' ');
  const recipient = { firstName: space > 0 ? name.slice(0, space) : name, lastName: space > 0 ? name.slice(space + 1) : '',
    addressLine1: words(receipt?.first_line), addressLine2: words(receipt?.second_line), city: words(receipt?.city),
    state: words(receipt?.state), zipCode: words(receipt?.zip), country: words(receipt?.country_iso).toUpperCase() };
  const issues = [];
  for (const [field, label] of [['firstName', 'name'], ['addressLine1', 'street'], ['city', 'city'], ['zipCode', 'postal code'], ['country', 'country']])
    if (!recipient[field]) issues.push(`The Etsy shipping address has no ${label}.`);
  if (['US', 'CA', 'AU'].includes(recipient.country) && !recipient.state) issues.push('Lumaprints needs a state or province for this country, and the Etsy address has none.');
  return { recipient: Object.fromEntries(Object.entries(recipient).filter(([, value]) => value)), issues };
}

// An item printed in the artwork's orientation: the size's sides, the longer one
// across for a landscape crop.
export function orientedSize(size, asset) {
  const [a, b] = String(size).split('x').map(Number), low = Math.min(a, b), high = Math.max(a, b);
  return Number(asset?.width) > Number(asset?.height) ? { width: high, height: low } : { width: low, height: high };
}

// The Lumaprints product and price for one item, as Supplier Comparison finds them.
async function quoteItem(item, countryCode) {
  const row = { countryCode, productCode: item.productCode, product: PRODUCT_NAMES[item.productCode] || item.productCode,
    size: item.size, finishCode: FINISH_CODES[item.frame] || 'NONE', finish: item.frame || '—', sku: '' };
  const records = await scanLumaprintsComparisonRows({ rows: [row], countryCode });
  return [...records.values()][0] || null;
}

function defaultDeps() {
  return { readOrder, saveReview, resolveAsset: resolveProviderArtworkAsset, artworkExists: artworkObjectExists,
    quoteItem, checkImage: checkLumaprintsImage, orderShipping: getLumaprintsOrderShipping, submitOrder: submitLumaprintsOrder, findOrder: findLumaprintsOrderByExternalId, publicArtworkUrl: null,
    ledger: ledgerStore(), trackingRecord: async () => null, env: process.env, now: () => new Date() };
}

// The checks for one Lumaprints submission, with Lumaprints' live product and
// price for every item. Never creates an order.
export async function previewLumaprintsOrder(receiptId, { shopId, latestReceipt = null, deps = {} } = {}) {
  const d = { ...defaultDeps(), ...deps };
  const id = validReceiptId(receiptId);
  const settings = lumaprintsSubmissionSettings(d.env);
  const order = await d.readOrder(id);
  const receipt = latestReceipt || order?.staged?.receipt || {};
  const review = order?.review || {}, plan = review.regularPlan || null;
  const blockers = [];
  let eligible = null;
  const customsNote = iossNote({ supplier: 'lumaprints', country: String(receipt.country_iso || '').toUpperCase(), zip: receipt.zip, env: d.env || process.env });
  try { eligible = checkEligible(order, receipt, shopId ?? receipt.shop_id); }
  catch (error) { blockers.push(error.message); }
  const ledger = await d.ledger.read(id);
  // Lumaprints must be this order's supplier: assigned to it, or its approved recommendation.
  const assigned = ledger?.provider === 'lumaprints';
  const approved = plan?.supplier === 'lumaprints' && review.status === 'approved_for_manual_order' && review.approval?.planSignature === plan.signature;
  if (!assigned && !approved)
    blockers.push(ledger?.provider
      ? `This order is assigned to ${ledger.provider}. Move it to Lumaprints first ("Move this order to another supplier").`
      : plan?.supplier === 'lumaprints' ? 'Approve the Lumaprints recommendation on Fulfillment Review first.'
        : `The recommended supplier is ${plan?.provider || plan?.supplier || 'not set'}. Move this order to Lumaprints first ("Move this order to another supplier").`);
  const blocked = blockedBy(ledger, 'lumaprints');
  if (blocked) blockers.push(blocked);
  const tracking = await d.trackingRecord(id).catch(() => null);
  if (tracking?.supplier) blockers.push(`Order Tracking links this receipt to ${tracking.supplier} order ${tracking.supplierOrderId}; it was fulfilled elsewhere.`);
  const { recipient, issues: addressIssues } = lumaprintsRecipient(receipt);
  blockers.push(...addressIssues);
  // Every item: its production crop (a private link) and Lumaprints' product and price.
  // Every item (a combined order), or the one item of an app without combined orders.
  const items = (eligible?.items || (eligible?.item ? [{ ...eligible.item, quantity: 1 }] : [])), several = items.length > 1, lines = [];
  for (const [index, item] of items.entries()) {
    const label = several ? ` (${item.artworkId} ${item.size})` : '';
    let asset = null, quote = null;
    try {
      asset = await d.resolveAsset({ artworkId: item.artworkId, size: item.size });
      if (!(await d.artworkExists(asset.key))) blockers.push('The production artwork is missing from R2' + label + '.');
      // Lumaprints misreads very large files: it gets a smaller copy of the same shape.
      if (d.supplierCopy) asset = await d.supplierCopy(asset, item);
      if (d.publicArtworkUrl) asset = { ...asset, url: d.publicArtworkUrl(asset.key) };
      if (!asset.url) blockers.push('The production artwork has no download link' + label + '.');
    } catch (error) { blockers.push(error.message + label); }
    try {
      quote = await d.quoteItem(item, eligible.countryCode);
      if (!quote?.eligible || !quote?.meta?.subcategoryId)
        blockers.push('Lumaprints cannot make this' + label + ': ' + (quote?.reason || quote?.status || 'no product found') + '.');
    } catch (error) { blockers.push('Lumaprints product lookup failed' + label + ': ' + (error?.message || error)); }
    const size = orientedSize(item.size, asset);
    lines.push({ item, asset, quote, payload: quote?.meta?.subcategoryId ? lumaprintsOrderItem({ externalItemId: String(index + 1),
      subcategoryId: quote.meta.subcategoryId, width: size.width, height: size.height, optionIds: quote.meta.optionIds || [],
      fileUrl: asset?.url || '', quantity: item.quantity }) : null });
  }
  if (eligible && !items.length) blockers.push('This receipt has no items to order.');
  // Lumaprints' own check of each file against the ordered size and options,
  // so a file it would refuse shows here, with the pixels it expects.
  if (!blockers.length) for (const [index, line] of lines.entries()) {
    if (!line.payload || !line.asset?.url) continue;
    const label = several ? ` (${line.item.artworkId} ${line.item.size})` : '';
    try {
      const check = await d.checkImage({ subcategoryId: line.payload.subcategoryId, width: line.payload.width, height: line.payload.height,
        optionIds: line.payload.orderItemOptions || [], imageUrl: line.asset.url });
      if (check?.checked && !check.ok) {
        const b = check.body || {};
        blockers.push('Lumaprints says the artwork does not fit' + label + ': ' + (b.message || 'wrong size') +
          (b.expectedWidth ? ` It expects ${b.expectedWidth}×${b.expectedHeight} px; the file is ${b.actualImageWidth}×${b.actualImageHeight} px.` : ''));
      }
      lines[index].imageCheck = check?.checked ? (check.ok ? 'passed' : 'failed') : 'not run' + (check?.reason ? ' (' + check.reason + ')' : '');
    } catch (error) { lines[index].imageCheck = 'not run (' + (error?.message || error) + ')'; }
  }
  const reference = lumaprintsReference(items[0]?.artworkId || plan?.artworkId, id);
  const payload = lines.length && lines.every(line => line.payload) ? { externalId: reference, recipient, items: lines.map(line => line.payload) } : null;
  // Shipping to this buyer's address: the order is sent with the cheapest
  // method Lumaprints offers there, not "default", which can pick a carrier
  // that does not serve the address.
  let shipping = null;
  if (payload && !blockers.length) {
    try {
      const answer = await d.orderShipping({ recipient, items: payload.items });
      const methods = lumaprintsShippingMethods(answer);
      const note = String(answer?.message || '').trim();
      if (!methods.length) blockers.push('Lumaprints has no shipping to this address for this order' + (note ? ': ' + note : '.') +
        ' Check the address on Etsy (unit and street on one line), or order it in the Lumaprints dashboard or with another supplier.');
      else {
        payload.shippingMethod = methods[0].name;
        shipping = { method: methods[0].name, carrier: methods[0].carrier, cost: methods[0].cost, note, others: methods.slice(1, 4).map(m => m.name + ' ' + m.cost) };
      }
    } catch (error) { blockers.push('Lumaprints shipping to this address could not be checked: ' + (error?.message || error)); }
  }
  // Lumaprints' price for this order: each item's product and shipping as quoted.
  const totalUsd = lines.reduce((sum, line) => sum + (Number(line.quote?.totalUsd) || 0) * Number(line.item.quantity || 1), 0);
  if (approved && Number.isFinite(plan?.quotedTotalUsd) && totalUsd > 0 && Math.abs(totalUsd - plan.quotedTotalUsd) > Math.max(2, plan.quotedTotalUsd * 0.15))
    blockers.push(`Lumaprints now prices this order at $${totalUsd.toFixed(2)}, not the approved $${plan.quotedTotalUsd.toFixed(2)}: refresh the quote and approve again.`);
  const switches = [];
  if (!settings.masterEnabled) switches.push('FULFILLMENT_LIVE_SUBMISSION_ENABLED is not true');
  if (!settings.lumaprintsEnabled) switches.push('LUMAPRINTS_FULFILLMENT_ENABLED is not true');
  if (!settings.storeIdSet) switches.push('LUMAPRINTS_STORE_ID is not set (Supplier Comparison → Test on Lumaprints lists it)');
  if (!settings.allReceipts && !settings.allowedReceipts.has(id)) switches.push(`receipt ${id} is not in SUPPLIER_SUBMISSION_ALLOWED_RECEIPTS (or set it to all)`);
  return { receiptId: id, supplier: 'lumaprints', ready: !blockers.length && !switches.length, blockers, switches, customsNote, reference, shipping,
    recipient, items: lines.map(line => ({ artworkId: line.item.artworkId, size: line.item.size, quantity: line.item.quantity,
      product: line.quote?.meta?.productName || '', options: line.quote?.meta?.options || [], shippingMethod: line.quote?.meta?.shippingMethodName || '',
      totalUsd: line.quote?.totalUsd ?? null, artwork: line.asset ? { key: line.asset.key, width: line.asset.width, height: line.asset.height, ratio: line.asset.ratio } : null,
      printedAs: line.payload ? line.payload.width + 'x' + line.payload.height : '', imageCheck: line.imageCheck || '' })),
    expectedCost: { lumaprintsQuoteUsd: totalUsd ? Math.round(totalUsd * 100) / 100 : null, approvedQuoteUsd: approved ? plan.quotedTotalUsd : null },
    submission: ledger, confirmation: lumaprintsConfirmation(id), _payload: payload };
}

const definiteRejection = error => /\(HTTP 4\d\d\)/.test(String(error?.message || '')) && !/\(HTTP (408|409|429)\)/.test(String(error?.message || ''));
export const lumaprintsOrderId = raw => words(raw?.orderNumber ?? raw?.order_number ?? raw?.orderId ?? raw?.id ?? raw?.data?.orderNumber ?? raw?.data?.id ?? '');

// Submits one Lumaprints order, once. Returns the submission record.
export async function submitLumaprintsOrderForReceipt(receiptId, input = {}, { shopId, latestReceipt, deps = {} } = {}) {
  const d = { ...defaultDeps(), ...deps };
  const id = validReceiptId(receiptId);
  if (locks.has(id)) throw new Error('This order is already being submitted.');
  locks.add(id);
  try {
    if (input?.confirm !== lumaprintsConfirmation(id)) throw new Error(`Type "${lumaprintsConfirmation(id)}" to submit this order.`);
    if (input?.dashboardChecked !== true) throw new Error('Confirm that the Lumaprints dashboard has no order for this receipt.');
    const preview = await previewLumaprintsOrder(id, { shopId, latestReceipt, deps: d });
    if (preview.switches.length) throw new Error('Lumaprints submission is not authorized: ' + preview.switches.join('; ') + '.');
    if (preview.blockers.length) throw new Error('Not submitted: ' + preview.blockers.join(' '));
    const at = () => d.now().toISOString();
    let record = await d.ledger.read(id);
    record = transition(record, 'prepared', { provider: 'lumaprints', at: at(), fields: { receiptId: id, reference: preview.reference } });
    record = transition(record, 'queued', { provider: 'lumaprints', at: at(), note: 'Explicitly authorized: ' + lumaprintsConfirmation(id) });
    // Saved before the request: if the app stops now, the order shows as
    // "submitting" and is treated as unknown, never sent again on its own.
    record = transition(record, 'submitting', { provider: 'lumaprints', at: at() });
    await d.ledger.write(id, record);
    let result;
    try { result = await d.submitOrder({ ...preview._payload }); }
    catch (error) {
      const rejected = definiteRejection(error);
      record = transition(record, rejected ? 'rejected' : 'unknown', { provider: 'lumaprints', at: at(),
        note: String(error?.message || error).slice(0, 400), fields: { lastError: String(error?.message || error).slice(0, 400) } });
      await d.ledger.write(id, record);
      throw Object.assign(new Error(rejected
        ? 'Lumaprints rejected the order: ' + (error?.message || error)
        : 'Lumaprints did not confirm the order (' + (error?.message || error) + '). It may or may not have been created: check the Lumaprints dashboard. It will not be sent again automatically.'), { record });
    }
    const supplierOrderId = lumaprintsOrderId(result?.order);
    record = transition(record, supplierOrderId ? 'submitted' : 'unknown', { provider: 'lumaprints', at: at(),
      fields: { supplierOrderId, duplicate: Boolean(result?.duplicate) },
      note: result?.duplicate ? 'Lumaprints already had an order ' + preview.reference + '; it was not created again.'
        : supplierOrderId ? '' : 'Lumaprints answered without an order number; verify in the dashboard.' });
    await d.ledger.write(id, record);
    const order = await d.readOrder(id);
    await d.saveReview(id, { ...order.review, status: 'supplier_submitted', supplierOrderId, updatedAt: at(),
      approval: { ...(order.review?.approval || {}), supplierOrderSubmitted: true, supplier: 'lumaprints', submittedAt: at() } });
    return record;
  } finally { locks.delete(id); }
}

// What Lumaprints has for this receipt, found by its order reference; an
// "unknown" submission that Lumaprints has becomes "submitted" with its number.
export async function verifyLumaprintsSubmission(receiptId, { deps = {} } = {}) {
  const d = { ...defaultDeps(), ...deps };
  const id = validReceiptId(receiptId);
  let record = await d.ledger.read(id);
  const order = await d.readOrder(id).catch(() => null);
  const firstSku = order?.staged?.receipt?.transactions?.[0]?.sku || order?.review?.regularPlan?.artworkId || '';
  const reference = record?.reference || lumaprintsReference(firstSku, id);
  const found = await d.findOrder(reference);
  if (!found) return { found: false, reference, record, note: 'Lumaprints has no order ' + reference + ' among its recent orders.' };
  const orderId = lumaprintsOrderId(found);
  if (record?.provider === 'lumaprints' && record.state === 'unknown' && orderId) {
    record = transition(record, 'submitted', { provider: 'lumaprints', at: d.now().toISOString(),
      fields: { supplierOrderId: orderId }, note: 'Found at Lumaprints by its order reference.' });
    await d.ledger.write(id, record);
  }
  return { found: true, reference, record, orderId, status: words(found.orderStatus || found.status) };
}
