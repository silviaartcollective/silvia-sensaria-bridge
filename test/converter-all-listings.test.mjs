import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadEveryListing, isDigitalListing, DIGITAL_LISTING_MESSAGE } from '../src/converter-safety.mjs';

const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
const shop = { active: 730, draft: 3, inactive: 120, sold_out: 2, expired: 1 };
const page = async (state, offset) => ({ results: Array.from({ length: Math.max(0, Math.min(100, shop[state] - offset)) }, (_, i) => ({ listing_id: Object.keys(shop).indexOf(state) * 10000 + offset + i + 1 })) });

test('every page and state is loaded, past 500 listings', async () => {
  const found = await loadEveryListing(page);
  assert.equal(found.length, 856);
  assert.equal(found.filter(item => item.state === 'active').length, 730);
});

test('active listings that cannot be read are an error; sold out ones are only left out', async () => {
  await assert.rejects(loadEveryListing(async (state, offset) => { if (state === 'active' && offset === 300) throw Error('503'); return page(state, offset); }), /503/);
  const found = await loadEveryListing(async (state, offset) => { if (state === 'sold_out') throw Error('503'); return page(state, offset); });
  assert.equal(found.length, 854);
});

test('digital and inactive listings are kept apart, and an already linked listing stays', async () => {
  const code = server.slice(server.indexOf('async function converterListingRows(session) {'), server.indexOf('function sendJson(res, status, value)'));
  const context = vm.createContext({ isDigitalListing, originalEtsyCreationTimestamp: () => null, sortConverterListingsOldestFirst: rows => rows, Date, Number, String, Math, Promise, Boolean,
    loadEveryListing: async () => [{ listing_id: 1, state: 'active', listing_type: 'physical' }, { listing_id: 2, state: 'active', listing_type: 'download', title: 'Print (Digital Download)' },
      { listing_id: 3, state: 'expired' }, { listing_id: 4, state: 'draft' }, { listing_id: 5, state: 'active', listing_type: 'download' }],
    loadListingConverterMap: async () => ({ listings: { 5: { status: 'converted', artworkId: 'X' } } }) });
  vm.runInContext(code + ';globalThis.load=converterListingRows;', context);
  const data = await context.load({ shop: { shop_id: 9 } });
  assert.deepEqual(Array.from(data.listings, item => item.listingId), [1, 4, 5]);
  assert.deepEqual(Array.from(data.notConvertible, item => item.listingId + ' ' + item.why), ['2 digital', '3 expired']);
});

test('a digital listing is refused before anything is saved or changed', () => {
  const reserve = server.slice(server.indexOf("url.pathname === '/api/listing-converter/reserve'"));
  assert.ok(reserve.indexOf('DIGITAL_LISTING_MESSAGE') > 0 && reserve.indexOf('DIGITAL_LISTING_MESSAGE') < reserve.indexOf('loadListingConverterMap'));
  const convert = server.slice(server.indexOf('async function performListingConversion(body){'));
  const guard = convert.indexOf('DIGITAL_LISTING_MESSAGE');
  assert.ok(guard > 0 && guard < convert.indexOf('ensureConverterBackup(') && guard < convert.indexOf('updateListingInventory('));
  assert.match(DIGITAL_LISTING_MESSAGE, /nothing was changed/);
});
