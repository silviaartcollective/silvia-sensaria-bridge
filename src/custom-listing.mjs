// Custom Order Listing (/custom-listing): an Etsy DRAFT for one buyer's custom
// request, made from one of the shop's listings: its artwork, details and
// photos, at the size, product, frame and price agreed with the buyer. The
// draft is published, or made private/reserved, in Etsy (the API cannot
// reserve a listing for one buyer).
//
// Its title starts "Custom Order" and its SKU carries the request
// (SAC0017-CUSTOM-FC-3040-GLD), so a paid order is recognised as a custom
// order (Custom Orders), never routed as a regular one.
export const CUSTOM_PRODUCTS = { P: 'Poster', C: 'Canvas', FC: 'Framed Canvas' };
export const CUSTOM_FRAMES = { Black: 'BLK', White: 'WHT', Natural: 'NAT', Brown: 'BRN', Gold: 'GLD' };
const MAX_SIDE = 100;
const words = value => String(value ?? '').replace(/\s+/g, ' ').trim();

// The listing ID in an Etsy listing URL or a bare ID.
export function listingIdFrom(value) {
  const text = String(value || '').trim();
  const id = /\/listing\/(\d{5,20})/.exec(text)?.[1] || (/^\d{5,20}$/.test(text) ? text : '');
  if (!id) throw new Error('Enter the Etsy listing ID or paste its link.');
  return Number(id);
}

// The checked request: product, size (as the buyer wants it hung), frame, price, buyer.
export function checkCustomRequest(input = {}) {
  const productCode = String(input.productCode || '').toUpperCase();
  if (!CUSTOM_PRODUCTS[productCode]) throw new Error('Choose Poster, Canvas or Framed Canvas.');
  const width = Number(input.width), height = Number(input.height);
  for (const side of [width, height])
    if (!Number.isInteger(side) || side < 4 || side > MAX_SIDE) throw new Error(`Each side must be a whole number of inches from 4 to ${MAX_SIDE}.`);
  const frame = productCode === 'FC' ? String(input.frame || '') : '';
  if (productCode === 'FC' && !CUSTOM_FRAMES[frame]) throw new Error('Choose the frame: ' + Object.keys(CUSTOM_FRAMES).join(', ') + '.');
  const price = Number(input.price);
  if (!Number.isFinite(price) || price < 0.2 || price > 50000 || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6)
    throw new Error('Enter a price of $0.20 or more, with at most two decimals.');
  const buyer = words(input.buyer).slice(0, 40);
  const note = String(input.note || '').trim().slice(0, 1000);
  return { productCode, width, height, frame, price: Number(price.toFixed(2)), buyer, note };
}

export const customSizeLabel = ({ width, height }) =>
  `${Math.round(width * 2.54)}x${Math.round(height * 2.54)} cm / ${width}x${height}″`;

export function customSku(artworkId, request) {
  const id = String(artworkId || '').toUpperCase();
  if (!/^[A-Z]{2,5}\d+$/.test(id)) throw new Error('The listing has no artwork ID in its SKUs, so a custom listing cannot be made from it.');
  return `${id}-CUSTOM-${request.productCode}-${request.width}${request.height}${request.frame ? '-' + CUSTOM_FRAMES[request.frame] : ''}`;
}

// A title that fits Etsy's 140 characters, ending on a whole word.
function fitTitle(text) {
  if (text.length <= 140) return text;
  const cut = text.slice(0, 140);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 100)).replace(/[\s,·—-]+$/, '');
}

// The draft: the source listing's details, with the custom request on top.
// source: the Etsy listing; readinessStateId: its processing profile.
export function planCustomListing({ source, artworkId, request, readinessStateId }) {
  const product = CUSTOM_PRODUCTS[request.productCode];
  const what = `${request.width}x${request.height}″ ${product}${request.frame ? ', ' + request.frame + ' Frame' : ''}`;
  const title = fitTitle(`Custom Order${request.buyer ? ' for ' + request.buyer : ''} · ${what} · ${words(source?.title)}`);
  const header = [
    'CUSTOM ORDER' + (request.buyer ? ' for ' + request.buyer : ''),
    `Size: ${customSizeLabel(request)}`,
    `Product: ${product}${request.frame ? ' · ' + request.frame + ' frame' : ''}`,
    ...(request.note ? ['', request.note] : []),
    '', '———', ''
  ].join('\n');
  const description = (header + String(source?.description || '')).slice(0, 13000);
  const tags = [...(source?.tags || [])].slice(0, 13);
  if (tags.length < 13 && !tags.some(t => /custom/i.test(t))) tags.push('custom order');
  const sku = customSku(artworkId, request);
  const listing = {
    quantity: 1, title, description, price: request.price,
    who_made: source?.who_made || 'i_did', when_made: source?.when_made || 'made_to_order',
    taxonomy_id: source?.taxonomy_id, shipping_profile_id: source?.shipping_profile_id,
    readiness_state_id: readinessStateId || undefined, return_policy_id: source?.return_policy_id || undefined,
    shop_section_id: source?.shop_section_id || undefined, is_supply: Boolean(source?.is_supply),
    should_auto_renew: false, tags, materials: source?.materials || [], production_partner_ids: source?.production_partner_ids || []
  };
  const inventory = { products: [{ sku, property_values: [], offerings: [{ price: request.price, quantity: 1, is_enabled: true,
    ...(readinessStateId ? { readiness_state_id: Number(readinessStateId) } : {}) }] }],
    price_on_property: [], quantity_on_property: [], sku_on_property: [] };
  const problems = [];
  if (!listing.taxonomy_id) problems.push('The source listing has no Etsy category.');
  if (!listing.shipping_profile_id) problems.push('The source listing has no shipping profile.');
  if (!readinessStateId) problems.push('The source listing has no processing profile.');
  return { title, description, sku, tags, listing, inventory, problems, summary: { product, size: customSizeLabel(request), frame: request.frame, price: request.price } };
}
