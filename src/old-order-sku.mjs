// Orders placed under a Gelato SKU, for a listing that has been converted since:
// the new SKU from the listing's linked artwork and the size and style the buyer
// chose. Only one exact reading counts; anything else stays in manual review
// with the reason. A match is used only once the operator confirmed it on the
// order (review.skuMatch), and such an order is never sent automatically.
import { parseFulfillmentSku } from './regular-order-routing.mjs';

const decode = value => String(value ?? '').replace(/&quot;|&#34;|&#x22;/gi, '"').replace(/&amp;/gi, '&').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
export const orderOptions = transaction => (transaction?.variations || []).map(v => ({ name: decode(v.formatted_name ?? v.name), value: decode(v.formatted_value ?? v.value) }));
export const isOldSku = (sku, prefix) => !new RegExp('^' + prefix + '\\d+-', 'i').test(String(sku || '').trim());

function readSize(value) {
  const inches = [...value.matchAll(/(\d+(?:\.\d+)?)\s*(?:["″”]|in(?:ch(?:es)?)?)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:["″”]|in(?:ch(?:es)?)?\b)/gi)];
  if (inches.length !== 1) return { reason: 'the size "' + value + '" does not name one size in inches' };
  const [short, long] = inches[0].slice(1, 3).map(Number).sort((a, b) => a - b);
  const cm = /(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*cm/i.exec(value);
  if (cm) {
    const [a, b] = cm.slice(1, 3).map(n => Number(n) / 2.54).sort((x, y) => x - y);
    // 75x100 cm is 30x40 rounded; 21x29.7 cm (A4) is not 8x12.
    if (Math.abs(a / short - 1) > 0.05 || Math.abs(b / long - 1) > 0.05 || Math.abs((b / a) / (long / short) - 1) > 0.03)
      return { reason: 'the cm and inches in "' + value + '" are different sizes' };
  }
  return { size: short + 'x' + long };
}
function readStyle(value) {
  const text = value.toLowerCase(), framed = /fram/.test(text), canvas = /canvas/.test(text), paper = /poster|paper|art print/.test(text);
  if (canvas === paper) return { reason: 'the style "' + value + '" is not clearly a poster or a canvas' };
  if (paper) {
    if (framed || /hang|satin|gloss|silk|metal|acrylic/.test(text) || !/\bmatte?\b/.test(text)) return { reason: '"' + value + '" is not the matte poster the app orders' };
    return { product: 'P', frame: '' };
  }
  if (!framed) return /hang|roll|unstretch/.test(text) ? { reason: '"' + value + '" is not the stretched canvas the app orders' } : { product: 'C', frame: '' };
  const colors = [];
  const dark = /dark|walnut|brown/.test(text);
  if (dark) colors.push('BRN');
  if (/natural|\boak\b/.test(text)) colors.push('NAT');
  if (/black/.test(text)) colors.push('BLK');
  if (/white/.test(text)) colors.push('WHT');
  return colors.length === 1 ? { product: 'FC', frame: colors[0] } : { reason: 'the frame colour in "' + value + '" is not clear' };
}

const optionsKey = transaction => JSON.stringify(orderOptions(transaction).map(o => o.name + '=' + o.value).sort());

// { ok, oldSku, newSku, artworkId, size, style, ... } or { ok: false, reason }.
export function matchOldOrderLine(transaction, entry, prefix) {
  const oldSku = String(transaction?.sku || ''), options = orderOptions(transaction);
  const line = { oldSku, listingId: Number(transaction?.listing_id) || null, title: decode(transaction?.title), options, optionsKey: optionsKey(transaction) };
  const no = reason => ({ ...line, ok: false, reason });
  if (!entry) return no('This listing is not converted yet. Convert it first, then come back to this order.');
  if (entry.status !== 'converted') return no('This listing\'s conversion is not finished yet.');
  if (!new RegExp('^' + prefix + '\\d{4,}$').test(String(entry.artworkId || ''))) return no('This listing has no linked artwork.');
  const sizes = options.filter(o => /size/i.test(o.name)), styles = options.filter(o => /style|finish|material|product|type/i.test(o.name) && !/size/i.test(o.name));
  if (sizes.length !== 1) return no('The order does not show one clear size.');
  if (styles.length !== 1) return no('The order does not show one clear style (poster, canvas or framed canvas).');
  if (options.length !== 2) return no('The order has another option the app does not know: ' + options.filter(o => o !== sizes[0] && o !== styles[0]).map(o => o.name).join(', ') + '.');
  const size = readSize(sizes[0].value), style = readStyle(styles[0].value);
  if (size.reason || style.reason) return no('Check this one by hand: ' + (size.reason || style.reason) + '.');
  try {
    const parsed = parseFulfillmentSku(entry.artworkId + '-' + style.product + '-' + size.size.replace('x', '') + (style.frame ? '-' + style.frame : ''));
    // "1012" could be read two ways; the size must come back as it went in.
    if (parsed.size !== size.size) return no('The size ' + size.size + ' is not one the app orders.');
    return { ...line, ok: true, newSku: parsed.sku, artworkId: parsed.artworkId, size: parsed.size,
      style: { P: 'Matte poster', C: 'Canvas', FC: 'Framed canvas' }[parsed.productCode] + (parsed.frame ? ' · ' + parsed.frame : '') };
  } catch { return no('The app has no supplier product for ' + size.size + ' in in this style.'); }
}

// Every line with an old SKU, its match, and whether the order can be confirmed.
export function oldOrderMatches({ receipt, review, listings, prefix }) {
  if (receipt?.is_shipped || receipt?.was_shipped || receipt?.is_canceled || receipt?.was_canceled || receipt?.shipments?.length) return { needed: false, lines: [], ready: false, confirmed: false, confirmedAt: null };
  const lines = (receipt?.transactions || []).filter(t => isOldSku(t.sku, prefix)).map(t => {
    const match = matchOldOrderLine(t, listings[String(t.listing_id)], prefix), entry = listings[String(t.listing_id)];
    const bought = Number(receipt.create_timestamp || receipt.created_timestamp || 0) * 1000;
    const changed = match.ok && bought && Date.parse(entry.lastReconvertedAt || 0) > bought;
    return { ...match, transactionId: String(t.transaction_id || ''), ...(changed ? { warning: 'This listing\'s artwork was replaced after this order. Make sure it is still the picture the buyer chose.' } : {}) };
  });
  const confirmed = lines.length > 0 && lines.every(line => savedMatch(review, line)?.newSku === line.newSku && line.ok);
  return { needed: lines.length > 0, lines, ready: lines.length > 0 && lines.every(line => line.ok), confirmed, confirmedAt: confirmed ? review.skuMatch.at : null };
}
const savedMatch = (review, line) => (review?.skuMatch?.lines || []).find(saved => saved.oldSku === line.oldSku &&
  Number(saved.listingId) === Number(line.listingId) && saved.optionsKey === line.optionsKey && saved.transactionId === line.transactionId);

// The receipt with each confirmed line's new SKU. A line that changed in any
// way since it was confirmed keeps its old SKU, so it goes back to review.
export function withConfirmedSkus(receipt, review) {
  if (!review?.skuMatch?.lines?.length || !Array.isArray(receipt?.transactions)) return receipt;
  return { ...receipt, transactions: receipt.transactions.map(t => {
    const saved = savedMatch(review, { oldSku: String(t.sku || ''), listingId: Number(t.listing_id), optionsKey: optionsKey(t), transactionId: String(t.transaction_id || '') });
    return saved ? { ...t, sku: saved.newSku, originalSku: t.sku } : t;
  }) };
}
export const AUTO_HOLD_REASON = 'The SKU of this order was matched by hand from an old Gelato order, so it is never sent automatically.';
