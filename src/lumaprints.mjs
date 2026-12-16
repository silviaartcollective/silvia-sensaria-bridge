// Lumaprints API v1 (open beta; https://us.api.lumaprints.com/api/v1, sandbox
// https://us.api-sandbox.lumaprints.com/api/v1). HTTP Basic authentication
// with the API key and secret from Developer > API Keys. Endpoints as in its
// documentation: categories, subcategories and options, product cost
// (pricing/product), shipping cost (pricing/shipping), stores, orders and
// shipments. Lumaprints prints any size within a subcategory's limits.
// Live orders stay off until LUMAPRINTS_FULFILLMENT_ENABLED and
// FULFILLMENT_LIVE_SUBMISSION_ENABLED are both true.
import { providerRequest, ProviderApiError } from './provider-http.mjs';

const PROVIDER = 'Lumaprints';
const LIVE_BASE = 'https://us.api.lumaprints.com/api/v1';
const SANDBOX_BASE = 'https://us.api-sandbox.lumaprints.com/api/v1';
const flag = name => String(process.env[name] || '').toLowerCase() === 'true';
// A value pasted in Render with quotes or spaces around it is read without them.
const clean = value => String(value || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
const key = () => clean(process.env.LUMAPRINTS_API_KEY);
const secret = () => clean(process.env.LUMAPRINTS_API_SECRET);
const storeId = () => String(process.env.LUMAPRINTS_STORE_ID || '').trim();
const base = () => String(process.env.LUMAPRINTS_API_URL || (flag('LUMAPRINTS_SANDBOX') ? SANDBOX_BASE : LIVE_BASE)).trim().replace(/\/+$/, '');
// The API's prices carry no currency field; Lumaprints bills its US accounts in USD.
export const lumaprintsCurrency = () => String(process.env.LUMAPRINTS_PRICE_CURRENCY || 'USD').trim().toUpperCase();

export function lumaprintsLiveSubmissionEnabled() {
  return flag('FULFILLMENT_LIVE_SUBMISSION_ENABLED') && flag('LUMAPRINTS_FULFILLMENT_ENABLED');
}

export function lumaprintsConfigStatus() {
  const ready = Boolean(key() && secret());
  return {
    ready,
    apiKeyConfigured: Boolean(key()),
    apiSecretConfigured: Boolean(secret()),
    storeIdConfigured: Boolean(storeId()),
    sandbox: base() === SANDBOX_BASE,
    apiBaseUrl: base(),
    authentication: 'HTTP Basic (LUMAPRINTS_API_KEY : LUMAPRINTS_API_SECRET)',
    catalogReadEnabled: ready,
    priceCurrency: lumaprintsCurrency(),
    liveSubmissionEnabled: false
  };
}

export async function lumaprintsRequest(path, { method = 'GET', body, query, retry, timeoutMs = 15000, fetchImpl } = {}) {
  if (!key() || !secret()) throw new ProviderApiError(PROVIDER, 'not-configured', 'LUMAPRINTS_API_KEY and LUMAPRINTS_API_SECRET are not configured in Render.');
  const auth = Buffer.from(`${key()}:${secret()}`).toString('base64');
  const search = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
  return providerRequest(base() + path + (search === '?' ? '' : search), {
    provider: PROVIDER, method, body, retry, timeoutMs, fetchImpl,
    headers: { Authorization: `Basic ${auth}` }, secrets: [key(), secret(), auth]
  });
}

// A list from a response that may wrap it ({ data: [...] }, { results: [...] }…).
export function listOf(payload, ...names) {
  if (Array.isArray(payload)) return payload;
  for (const name of [...names, 'data', 'results', 'items', 'result']) if (Array.isArray(payload?.[name])) return payload[name];
  return null;
}
const requireList = (payload, what, ...names) => {
  const list = listOf(payload, ...names);
  if (!list) throw new ProviderApiError(PROVIDER, 'malformed-response', `Lumaprints ${what} response was not a list.`);
  return list;
};

// Authenticated: the stores list needs the API key and secret.
// What the app sent, safe to show: which server and how long each value is
// (never the values), to compare with the Lumaprints dashboard after a 401.
export function lumaprintsCredentialFacts(env = process.env) {
  const raw = name => String(env[name] || '');
  const facts = { server: base().replace(/^https:\/\//, ''), sandbox: base() === SANDBOX_BASE,
    keyLength: key().length, secretLength: secret().length };
  const notes = [];
  if (env.LUMAPRINTS_API_URL) notes.push('LUMAPRINTS_API_URL is set and overrides the server');
  for (const name of ['LUMAPRINTS_API_KEY', 'LUMAPRINTS_API_SECRET'])
    if (/\s/.test(clean(raw(name)))) notes.push(name + ' has a space or line break inside it');
  if (key() && key() === secret()) notes.push('the key and secret are the same value');
  return { ...facts, notes };
}
export async function testLumaprintsConnection({ fetchImpl } = {}) {
  let response;
  try { response = await lumaprintsRequest('/stores', { fetchImpl, timeoutMs: 12000 }); }
  catch (error) {
    if (error?.kind === 'invalid-credentials') {
      const f = lumaprintsCredentialFacts();
      error.message += ` Sent to ${f.server} (${f.sandbox ? 'sandbox: needs keys from sandbox.lumaprints.com' : 'live: needs keys from dashboard.lumaprints.com, not the sandbox'}) ` +
        `with a ${f.keyLength}-character key and a ${f.secretLength}-character secret; compare these lengths with Developer → API Keys.` +
        (f.notes.length ? ' Note: ' + f.notes.join('; ') + '.' : '');
    }
    throw error;
  }
  const stores = requireList(response, 'stores', 'stores');
  // Each store's name and ID, so the ID for LUMAPRINTS_STORE_ID can be copied
  // from the app (Lumaprints lists it as storeId).
  const list = stores.map(store => ({ id: String(store?.storeId ?? store?.id ?? store?.store_id ?? ''),
    name: String(store?.storeName ?? store?.name ?? store?.store_name ?? '') })).filter(store => store.id);
  return { ok: true, authenticated: true, storeCount: stores.length, stores: list, sandbox: base() === SANDBOX_BASE,
    storeIdConfigured: Boolean(storeId()), storeIdMatches: Boolean(storeId()) && list.some(store => store.id === storeId()) };
}

export const listLumaprintsCategories = async ({ fetchImpl } = {}) =>
  requireList(await lumaprintsRequest('/products/categories', { fetchImpl }), 'categories', 'categories');
export const listLumaprintsSubcategories = async (categoryId, { fetchImpl } = {}) =>
  requireList(await lumaprintsRequest(`/products/categories/${encodeURIComponent(categoryId)}/subcategories`, { fetchImpl }), 'subcategories', 'subcategories');
export const listLumaprintsOptions = async (subcategoryId, { fetchImpl } = {}) =>
  requireList(await lumaprintsRequest(`/products/subcategories/${encodeURIComponent(subcategoryId)}/options`, { fetchImpl }), 'options', 'options', 'optionGroups');

// Product cost for one size with options (a read-only calculation).
// Lumaprints' Product cost endpoint documents { subcategoryId, size: { width,
// height }, options: [ids] } (not an order item's width/height and
// orderItemOptions) and answers with a price per item; whether it takes one
// item or a list is not settled, so a refused single item is asked once more
// as a one-item list (both are read-only price checks).
export async function getLumaprintsProductPrice({ subcategoryId, width, height, optionIds = [], fetchImpl } = {}) {
  const item = { subcategoryId: Number(subcategoryId), size: { width: Number(width), height: Number(height) }, options: optionIds.map(Number) };
  let response;
  try { response = await lumaprintsRequest('/pricing/product', { method: 'POST', retry: true, fetchImpl, body: item }); }
  catch (error) {
    if (error?.status !== 400) throw error;
    response = await lumaprintsRequest('/pricing/product', { method: 'POST', retry: true, fetchImpl, body: [item] });
  }
  const entry = Array.isArray(response) ? response[0] : (listOf(response, 'results', 'items')?.[0] ?? response);
  // A list answer carries each item's own status (400 with the reason, e.g. a required frame style).
  if (Number(entry?.status) >= 400)
    throw new ProviderApiError(PROVIDER, 'bad-request', 'Lumaprints could not price this product: ' + String(entry.message || entry.error || 'HTTP ' + entry.status).slice(0, 300), { status: Number(entry.status) });
  return entry;
}

// Shipping cost for one item to an address: the payload of an order without its file.
export async function getLumaprintsShippingPrice({ recipient, subcategoryId, width, height, optionIds = [], quantity = 1, fetchImpl } = {}) {
  try {
    return await lumaprintsRequest('/pricing/shipping', { method: 'POST', retry: true, fetchImpl,
      body: { recipient, orderItems: [{ subcategoryId: Number(subcategoryId), quantity, width: Number(width), height: Number(height),
        // A list of option IDs ([11, 51, 23]), as in an order (Lumaprints API docs).
        orderItemOptions: optionIds.map(Number) }] } });
  } catch (error) {
    // 406 is Lumaprints' "No shipping method available" for the address.
    if (error?.status === 406) throw new ProviderApiError(PROVIDER, 'destination-unsupported', 'Lumaprints: no shipping method available to this destination for this product.', { status: 406 });
    throw error;
  }
}

// ---- Orders: never called by a comparison or a connection test. ----

function assertSubmissionAllowed() {
  if (!lumaprintsLiveSubmissionEnabled())
    throw new ProviderApiError(PROVIDER, 'not-configured', 'Lumaprints order submission is disabled (LUMAPRINTS_FULFILLMENT_ENABLED and FULFILLMENT_LIVE_SUBMISSION_ENABLED must both be true).');
  if (!storeId()) throw new ProviderApiError(PROVIDER, 'not-configured', 'LUMAPRINTS_STORE_ID (a Standard Store) is required to submit orders.');
}

// The order with this external ID among recent orders of the store, or null.
export async function findLumaprintsOrderByExternalId(externalId, { fetchImpl } = {}) {
  const orders = listOf(await lumaprintsRequest('/orders', { fetchImpl, query: { storeId: storeId() || undefined, page: 1 } }), 'orders') || [];
  return orders.find(o => String(o?.externalId || o?.externalOrderId || '') === String(externalId)) || null;
}

// Lumaprints requires a production time on every order: regular (standard),
// nextday or sameday (LUMAPRINTS_PRODUCTION_TIME; regular unless set).
export function lumaprintsProductionTime(env = process.env) {
  const value = String(env.LUMAPRINTS_PRODUCTION_TIME || '').trim().toLowerCase();
  return ['regular', 'nextday', 'sameday'].includes(value) ? value : 'regular';
}
// Submits an order once: an existing order with this external ID is returned
// instead, the hook can refuse a repeat, and the request itself is not retried.
export async function submitLumaprintsOrder({ externalId, recipient, items, shippingMethod = 'default', alreadySubmitted, fetchImpl } = {}) {
  assertSubmissionAllowed();
  const id = String(externalId || '').trim();
  if (!id) throw new Error('A Lumaprints order needs an external ID.');
  if (typeof alreadySubmitted === 'function' && await alreadySubmitted(id)) return { duplicate: true, order: null };
  const existing = await findLumaprintsOrderByExternalId(id, { fetchImpl });
  if (existing) return { duplicate: true, order: existing };
  const order = await lumaprintsRequest('/orders', { method: 'POST', retry: false, fetchImpl,
    body: { externalId: id, storeId: Number(storeId()), shippingMethod, productionTime: lumaprintsProductionTime(), recipient, orderItems: items } });
  return { duplicate: false, order };
}

// Lumaprints' own image check (POST /images/checkImageConfig): whether the file
// fits the ordered size and options. 406 carries the pixels it expected.
export async function checkLumaprintsImage({ subcategoryId, width, height, optionIds = [], imageUrl, fetchImpl = fetch, timeoutMs = 60000 } = {}) {
  if (!key() || !secret()) return { checked: false, reason: 'Lumaprints is not configured.' };
  const response = await fetchImpl(base() + '/images/checkImageConfig', {
    method: 'POST', signal: AbortSignal.timeout(timeoutMs),
    headers: { Authorization: 'Basic ' + Buffer.from(`${key()}:${secret()}`).toString('base64'), 'content-type': 'application/json' },
    body: JSON.stringify({ subcategoryId: Number(subcategoryId), printWidth: Number(width), printHeight: Number(height),
      imageUrl: String(imageUrl), orderItemOptions: optionIds.map(Number) })
  });
  let body = null;
  try { body = await response.json(); } catch {}
  if (response.ok) return { checked: true, ok: true, body };
  if (response.status === 406) return { checked: true, ok: false, body };
  return { checked: false, reason: `Lumaprints image check answered HTTP ${response.status}` + (body?.message ? ': ' + String(body.message).slice(0, 200) : '') };
}

// Shipping for the whole order to the buyer's real address (the quotes use a
// sample address in the country): Lumaprints' methods and any message, such as
// an address carriers cannot reach.
export async function getLumaprintsOrderShipping({ recipient, items = [], fetchImpl } = {}) {
  try {
    return await lumaprintsRequest('/pricing/shipping', { method: 'POST', retry: true, fetchImpl,
      body: { recipient, orderItems: items.map(item => ({ subcategoryId: Number(item.subcategoryId), quantity: Number(item.quantity || 1),
        width: Number(item.width), height: Number(item.height), orderItemOptions: (item.orderItemOptions || []).map(Number) })) } });
  } catch (error) {
    if (error?.status === 406) return { message: 'No shipping method available for this address and products.', shippingMethods: [] };
    throw error;
  }
}

export function lumaprintsOrderItem({ externalItemId, subcategoryId, width, height, optionIds = [], fileUrl, quantity = 1 }) {
  return { externalItemId: String(externalItemId || ''), subcategoryId: Number(subcategoryId), quantity: Number(quantity) || 1,
    width: Number(width), height: Number(height), file: { imageUrl: String(fileUrl) },
    orderItemOptions: optionIds.map(Number) };
}

// The documentation gives the order's shipments as GET /shipments/{orderNumber};
// /orders/{orderNumber}/shipments is asked too, in case. Not found: none yet.
export async function getLumaprintsOrderTracking(orderNumber, { fetchImpl } = {}) {
  const id = encodeURIComponent(String(orderNumber || '').trim());
  const none = error => { if (error?.kind === 'not-found' || /\b404\b/.test(String(error?.message))) return null; throw error; };
  const order = await lumaprintsRequest(`/orders/${id}`, { fetchImpl });
  const shipments = [];
  for (const path of [`/shipments/${id}`, `/orders/${id}/shipments`]) {
    const payload = await lumaprintsRequest(path, { fetchImpl }).catch(none);
    if (payload) shipments.push(payload);
  }
  return { order, shipments };
}

// Shipped packages with tracking, from the order and its shipments. Field
// names are read defensively (tracking number, carrier and link under the
// names Lumaprints may use), anywhere in the response.
const TRACKING_KEYS = ['trackingNumber', 'tracking_number', 'trackingCode', 'tracking_code', 'trackingNo', 'trackingId', 'tracking'];
const CARRIER_KEYS = ['carrier', 'carrierName', 'carrier_name', 'shippingCarrier', 'courier'];
const URL_KEYS = ['trackingUrl', 'tracking_url', 'trackingLink', 'trackingURL'];
const pick = (object, keys) => { for (const key of keys) { const value = object?.[key]; if (typeof value === 'string' && value.trim()) return value.trim(); if (typeof value === 'number') return String(value); } return ''; };
function trackingRows(value, out = [], depth = 0) {
  if (!value || typeof value !== 'object' || depth > 5) return out;
  if (Array.isArray(value)) { for (const item of value) trackingRows(item, out, depth + 1); return out; }
  const numbers = pick(value, TRACKING_KEYS);
  const list = Array.isArray(value.trackingNumbers) ? value.trackingNumbers : [];
  if (numbers || list.length) {
    for (const number of numbers ? [numbers] : list.map(n => typeof n === 'object' ? pick(n, TRACKING_KEYS) || pick(n, ['number', 'value']) : String(n)))
      out.push({ trackingNumber: number, carrier: pick(value, CARRIER_KEYS), trackingUrl: pick(value, URL_KEYS), shipmentId: String(value.id ?? value.shipmentId ?? '') });
  }
  for (const [key, child] of Object.entries(value)) if (child && typeof child === 'object' && key !== 'recipient' && key !== 'shippingAddress') trackingRows(child, out, depth + 1);
  return out;
}
export function lumaprintsShipments(payload) {
  const order = payload?.order?.data || payload?.order || {};
  const status = String(order?.orderStatus || order?.status || 'unknown').toLowerCase();
  const seen = new Set();
  const shipments = trackingRows([order, payload?.shipments || []])
    .map(s => ({ ...s, trackingNumber: String(s.trackingNumber || '').trim(), status: 'shipped', source: 'lumaprints_api' }))
    .filter(s => s.trackingNumber && !/^https?:/i.test(s.trackingNumber) && !seen.has(s.trackingNumber) && seen.add(s.trackingNumber));
  return { status, shipments };
}
