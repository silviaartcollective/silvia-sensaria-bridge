import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { isMissingR2Object } from '../src/r2.mjs';
import * as safety from '../src/converter-safety.mjs';
import { createConverterMapUpdater, normalizeConverterMap } from '../src/converter-map-store.mjs';
import { listingSeoPreservation, describeEtsyDescriptionDifference } from '../src/converter-description.mjs';
import { hasAuthorizedConverterLink } from '../src/listing-converter-link.mjs';

const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
const queueSource = readFileSync(new URL('../src/listing-conversion-queue.mjs', import.meta.url), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const PREFIX = /buildOwnJapandiInventory/.test(server) ? 'JAC' : 'SAC', ART = PREFIX + '0900', ID = 4500000001;
const between = (from, to) => { const start = server.indexOf(from), end = server.indexOf(to, start); assert.ok(start >= 0 && end > start, from); return server.slice(start, end); };

const variant = (sku, size, price, propertyId = 513) => ({ sku, property_values: [{ property_id: propertyId, property_name: 'Size', scale_id: null, value_ids: [77], values: [size] }],
  offerings: [{ price: { amount: price * 100, divisor: 100, currency_code: 'USD' }, quantity: 5, is_enabled: true, readiness_state_id: 9 }] });
const gelato = () => ({ products: [variant('4c7da41c_1', '12x16', 20), variant('4c7da41c_2', '30x40', 60)], price_on_property: [513], quantity_on_property: [], sku_on_property: [513] });

// The real conversion, restore and queue code, with a fake Etsy and a fake R2.
function world({ clock = { now: Date.now() } } = {}) {
  const r2 = new Map(), etsy = { writes: [], fail: {}, listing: { listing_id: ID, state: 'active', title: 'Fake', description: 'A calm meadow.', taxonomy_id: 1, shipping_profile_id: 2,
    shop_section_id: 3, readiness_state_id: 9, should_auto_renew: false, listing_type: 'physical' }, inventory: gelato(), properties: new Map([[50, { property_id: 50, property_name: 'Frame', value_ids: [1], values: ['No'] }]]) };
  const hit = name => { const queue = etsy.fail[name]; const error = queue?.shift(); if (error) throw error; };
  const manifest = { artworkId: ART, status: 'ready', orientation: 'portrait', sourceEtsyListingId: ID, sourceSystem: 'gelato-listing-converter', master: { key: 'm.jpg' }, cropWorkerJobId: 'c1' };
  r2.set('map', { version: 1, listings: { [ID]: { listingId: ID, artworkId: ART, status: 'reserved' } } });
  const getJsonObject = async key => { hit('r2get'); if (!r2.has(key)) throw Object.assign(new Error('The specified key does not exist.'), { name: 'NoSuchKey' }); return copy(r2.get(key)); };
  const putJsonObject = async (key, value) => { r2.set(key, copy(value)); };
  const newInventory = () => ({ enabledCount: 2, products: [variant(ART + '-P-1216', '12x16', 25), variant(ART + '-P-3040', '30x40', 72)], pricing: {} });
  class FakeDate extends Date { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } }
  const deps = { ...safety, createConverterMapUpdater, normalizeConverterMap, isMissingR2Object, getJsonObject, putJsonObject, hasAuthorizedConverterLink,
    crypto: globalThis.crypto, Date: FakeDate, console: { error() {}, warn() {}, log() {} }, setInterval: () => ({ unref() {} }), clearInterval() {}, setTimeout,
    LISTING_CONVERTER_MAP_KEY: 'map', sleepMs: async () => {}, masterListingPageCache: new Map(),
    loadArtworkManifest: async () => copy(manifest), updateArtworkManifest: async (id, change) => change(manifest), artworkObjectExists: async () => true,
    getCropJob: async () => ({ status: 'completed' }), getEtsySession: async () => { hit('session'); return { shop: { shop_id: 5 }, scope: 'listings_r listings_w' }; },
    activeOrDraftShopListing: async () => copy(etsy.listing), getListing: async () => copy(etsy.listing), getListingProperties: async () => ({ results: copy([...etsy.properties.values()]) }),
    getListingInventory: async () => { hit('getInventory'); return copy(etsy.staleReads-- > 0 ? etsy.stale : etsy.inventory); },
    updateListing: async ({ listing }) => { hit('updateListing'); etsy.writes.push('listing'); Object.assign(etsy.listing, copy(listing)); },
    updateListingInventory: async ({ inventory }) => { hit('updateInventory'); etsy.writes.push('inventory'); etsy.inventory = etsy.mangle ? etsy.mangle(copy(inventory)) : copy(inventory); },
    updateListingProperty: async ({ propertyId, valueIds, values }) => { hit('property'); etsy.properties.set(Number(propertyId), { property_id: Number(propertyId), value_ids: valueIds, values }); },
    deleteListingProperty: async ({ propertyId }) => { etsy.properties.delete(Number(propertyId)); },
    withEtsyListingRetry: task => task(), reviseCanvasThickness: text => text, readinessStateFromInventory: () => 9, listingDefaults: { taxonomyId: 1027, autoRenew: true, fixedAttributes: {} },
    cachedConverterShippingProfiles: async () => ({ results: [{ title: 'Managed', shipping_profile_id: 22 }] }), shippingProfileDefaults: { title: 'Managed' }, products: {},
    buildOwnJapandiInventory: newInventory, buildOwnSilviaInventory: newInventory, listingLayoutForReconversion: () => 'portrait',
    enabledInventoryProducts: inventory => inventory.products.filter(p => p.offerings.some(o => o.is_enabled)),
    priceSyncPlanForInventory: () => ({ changed: false, changes: [] }), getCachedTaxonomyProperties: async () => [],
    applyAllListingAttributes: async () => { hit('attributes'); etsy.properties.set(60, { property_id: 60, property_name: 'Style', value_ids: [4], values: ['Modern'] }); return { results: [], warnings: [] }; },
    listingSeoPreservation, describeEtsyDescriptionDifference, placeConverterFramePhoto: async () => null, activateConverterArtworkRevision: async () => null, assertConverterArtworkReady: async () => null };
  const queue = queueSource.replace(/^\s*import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/gm, '').replace(/^export /gm, '');
  const code = queue + between('// Only a map that was never saved counts as empty', '// One reservation at a time') + between('const updateListingConverterMap=', 'async function saveListingConverterMap') +
    between('async function saveListingConverterMap', '\n}\n') + '\n}\n' + between('class ConversionHttpError', 'const SHIPPING_CACHE_TTL') + between('async function ensureConverterListingSeo', '// A converter painting whose crops') +
    'let converterRunning=false;' + between('async function runPendingListingConversions', 'const conversionQueueTimer');
  const context = vm.createContext(deps);
  vm.runInContext(code + ';globalThis.api={enqueueConversion,runPendingListingConversions,getConversionJob,loadListingConverterMap,readConversionQueue};', context);
  const entry = () => r2.get('map').listings[ID];
  return { api: context.api, etsy, r2, entry, manifest, clock, start: async (extra = {}) => { const { job } = await context.api.enqueueConversion({ listingId: ID, artworkId: ART, ...extra }); await context.api.runPendingListingConversions(); return context.api.getConversionJob(job.id); } };
}

test('a network failure is never taken for a missing file', () => {
  assert.equal(isMissingR2Object(Object.assign(new Error('getaddrinfo ENOTFOUND x.r2.cloudflarestorage.com'), { code: 'ENOTFOUND' })), false);
  assert.equal(isMissingR2Object(Object.assign(new Error('getaddrinfo EAI_AGAIN x'), { code: 'EAI_AGAIN' })), false);
  assert.equal(isMissingR2Object(Object.assign(new Error('The specified bucket does not exist'), { name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 } })), false);
  assert.equal(isMissingR2Object(new Error('The specified key does not exist.')), true);
  assert.equal(isMissingR2Object(Object.assign(new Error('UnknownError'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } })), true);
});

test('a failed or damaged read of the converter map is an error; nothing is reserved or saved over it', async () => {
  const w = world(), before = copy(w.r2.get('map'));
  w.etsy.fail.r2get = [Object.assign(new Error('getaddrinfo ENOTFOUND r2'), { code: 'ENOTFOUND' })];
  await assert.rejects(w.api.loadListingConverterMap(), /ENOTFOUND/);
  assert.deepEqual(w.r2.get('map'), before);
  assert.deepEqual(copy(normalizeConverterMap(null)), { version: 1, listings: {} });
  assert.throws(() => normalizeConverterMap({ version: 1 }), /could not be read/);
  let saved = 0;
  const update = createConverterMapUpdater({ read: async () => ({ listings: { 1: {}, 2: {} } }), save: async () => { saved++; } });
  await assert.rejects(update(map => { map.listings = { 3: {} }; }), /would have removed 2/);
  assert.equal(saved, 0);
});

test('a double click reserves one at a time per listing, without holding up other listings', async () => {
  const lock = safety.createKeyedLock(), order = [];
  const work = (name, ms) => async () => { order.push(name + '>'); await new Promise(r => setTimeout(r, ms)); order.push(name + '<'); };
  await Promise.all([lock(1, work('a', 15)), lock(1, work('b', 1)), lock(2, work('c', 1))]);
  assert.deepEqual(order.filter(x => /[ab]/.test(x)), ['a>', 'a<', 'b>', 'b<']);
  assert.ok(order.indexOf('c<') < order.indexOf('a<'));
  await assert.rejects(lock(1, async () => { throw new Error('x'); }), /x/);
  assert.equal(await lock(1, async () => 'next'), 'next');
  assert.match(server, /return await converterListingLock\(listingId,async\(\)=>\{\n\s*const session = await getEtsySession/);
});

test('a conversion backs the listing up before its first change and finishes', async () => {
  const w = world(), job = await w.start();
  assert.equal(job.status, 'completed', job.error);
  assert.equal(w.entry().status, 'converted');
  assert.equal(w.entry().etsyBackup.state, 'done');
  const backup = w.r2.get(w.entry().etsyBackup.key);
  assert.deepEqual(backup.inventory, gelato());
  assert.equal(backup.listing.shipping_profile_id, 2);
  assert.equal(w.manifest.etsyConfiguration.listingId, ID);
});

test('no backup, no change: when the backup cannot be saved Etsy is not touched', async () => {
  const w = world(); w.etsy.inventory = { products: [] };
  const job = await w.start();
  assert.equal(job.status, 'failed');
  assert.match(job.error, /nothing was changed/);
  assert.deepEqual(w.etsy.writes, []);
});

test('a temporary failure waits and finishes by itself, keeping the first backup', async () => {
  const w = world(); w.etsy.fail.attributes = [new Error('Etsy listing property update failed (503): busy')];
  w.etsy.fail.attributes[0] = Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNRESET' } });
  let job = await w.start();
  assert.equal(job.status, 'queued'); assert.equal(job.stage, 'Checking the result on Etsy'); assert.ok(job.retryAt);
  const key = w.entry().etsyBackup.key;
  await w.api.runPendingListingConversions();
  assert.equal((await w.api.getConversionJob(job.id)).status, 'queued', 'not before its time');
  w.clock.now += 61000;
  await w.api.runPendingListingConversions();
  job = await w.api.getConversionJob(job.id);
  assert.equal(job.status, 'completed', job.error);
  assert.equal(w.entry().etsyBackup.key, key);
  assert.deepEqual(w.r2.get(key).inventory, gelato());
});

test('temporary failures stop after five tries; permanent ones are not tried again', async () => {
  const w = world(); w.etsy.fail.session = Array.from({ length: 9 }, () => new Error('Etsy token refresh timed out'));
  let job = await w.start();
  for (let i = 0; i < 8; i++) { w.clock.now += 46 * 60000; await w.api.runPendingListingConversions(); }
  job = await w.api.getConversionJob(job.id);
  assert.equal(job.status, 'failed'); assert.equal(job.attempts, 5); assert.match(job.nextStep, /failed 5 times/);
  const p = world(); p.etsy.fail.updateInventory = [new Error('Etsy inventory update failed (400): Invalid value')];
  const failed = await p.start();
  assert.equal(failed.status, 'failed'); assert.equal(failed.attempts, 1); assert.equal(failed.stage, 'Updating Etsy'); assert.match(failed.nextStep, /Retry/);
});

test('one failed listing never blocks the next', async () => {
  const w = world(); w.etsy.fail.updateInventory = [new Error('timed out')];
  const first = await w.api.enqueueConversion({ listingId: ID, artworkId: ART });
  const other = await w.api.enqueueConversion({ listingId: ID + 1, artworkId: ART });
  await w.api.runPendingListingConversions();
  assert.ok((await w.api.getConversionJob(first.job.id)).retryAt);
  assert.notEqual((await w.api.getConversionJob(other.job.id)).status, 'queued');
});

test('a wrong result is reported, and the old listing goes back exactly as it was', async () => {
  const w = world(), original = copy(w.etsy.listing);
  w.etsy.mangle = inventory => { inventory.products[1].sku = 'wrong'; return inventory; };
  const job = await w.start();
  assert.equal(job.status, 'failed'); assert.match(job.error, /1 variant\(s\) without/); assert.match(job.nextStep, /Restore old version/);
  assert.equal(w.entry().status, 'reserved'); assert.equal(w.entry().etsyBackup.state, 'writing');
  w.etsy.mangle = null;
  const restored = await w.start({ restore: true });
  assert.equal(restored.status, 'completed', restored.error);
  assert.ok(safety.sameInventory(w.etsy.inventory, gelato()));
  assert.equal(w.etsy.inventory.products[0].property_values[0].value_ids.length, 0);
  for (const field of ['taxonomy_id', 'shipping_profile_id', 'shop_section_id', 'should_auto_renew', 'description']) assert.equal(w.etsy.listing[field], original[field], field);
  assert.deepEqual([...w.etsy.properties.keys()], [50]);
  assert.equal(w.entry().etsyBackup.state, 'restored');
  assert.equal((await w.start()).status, 'completed', 'it can be converted again');
});

test('Etsy answering with the old variants for a moment is not a failure', async () => {
  const w = world(); w.etsy.stale = gelato();
  w.etsy.mangle = inventory => { w.etsy.staleReads = 2; return inventory; };
  assert.equal((await w.start()).status, 'completed');
});

test('a listing half converted before backups existed is never "restored" to its half-converted state', async () => {
  const w = world(); w.etsy.inventory.products[0].sku = ART + '-P-1216';
  w.etsy.fail.updateInventory = [new Error('Etsy inventory update failed (400): no')];
  await w.start();
  assert.equal(w.entry().etsyBackup.complete, false);
  const writes = w.etsy.writes.length, restored = await w.start({ restore: true });
  assert.equal(restored.status, 'failed'); assert.match(restored.error, /not saved/); assert.equal(w.etsy.writes.length, writes);
});

test('restoring wins over a conversion waiting for its next try, and a restart loop ends', async () => {
  const w = world(); w.etsy.fail.updateInventory = [new Error('timed out')];
  const waiting = await w.start();
  assert.equal(waiting.status, 'queued');
  assert.equal((await w.start({ restore: true })).status, 'completed');
  assert.equal((await w.api.getConversionJob(waiting.id)).status, 'canceled');
  const loop = world(), { job } = await loop.api.enqueueConversion({ listingId: ID, artworkId: ART });
  const store = () => loop.r2.get('state/listing-conversion-queue-v1.json').jobs[0];
  for (let i = 0; i < 6; i++) { Object.assign(store(), { status: 'running', interruptions: i, updatedAt: new Date(loop.clock.now - 200000).toISOString() }); if (i === 5) break; }
  await loop.api.runPendingListingConversions();
  const ended = await loop.api.getConversionJob(job.id);
  assert.equal(ended.status, 'failed'); assert.match(ended.error, /restarted 6 times/);
});
