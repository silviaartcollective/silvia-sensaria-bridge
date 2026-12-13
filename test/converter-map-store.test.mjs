import test from 'node:test';
import assert from 'node:assert/strict';
import { createConverterMapUpdater } from '../src/converter-map-store.mjs';

const slowStore = () => {
  let stored = { version: 1, listings: {} };
  const pause = () => new Promise(resolve => setTimeout(resolve, Math.random() * 5));
  return { get: () => stored,
    read: async () => { await pause(); return JSON.parse(JSON.stringify(stored)); },
    save: async map => { await pause(); stored = JSON.parse(JSON.stringify(map)); } };
};

test('many paintings saved at once: every reservation and conversion is kept', async () => {
  const store = slowStore(), update = createConverterMapUpdater({ read: () => store.read(), save: map => store.save(map) });
  await Promise.all(Array.from({ length: 40 }, (_, i) => update(map => {
    map.listings[String(1000 + i)] = { listingId: 1000 + i, artworkId: 'SAC' + (100 + i), status: 'reserved' };
  })));
  await Promise.all(Array.from({ length: 40 }, (_, i) => update(map => {
    if (i % 2) map.listings[String(1000 + i)].status = 'converted';
    else map.listings[String(5000 + i)] = { listingId: 5000 + i, status: 'reserved' };
  })));
  const listings = store.get().listings;
  assert.equal(Object.keys(listings).length, 60);
  assert.equal(Object.values(listings).filter(l => l.status === 'converted').length, 20);
});

test('a failed read saves nothing and the next change still runs; false skips the save', async () => {
  const store = slowStore(), update = createConverterMapUpdater({ read: () => store.read(), save: map => store.save(map) });
  await update(map => { map.listings['1'] = { status: 'converted' }; });
  const read = store.read;
  store.read = async () => { throw new Error('R2 timeout'); };
  await assert.rejects(update(map => { map.listings['2'] = {}; }), /R2 timeout/);
  store.read = read;
  assert.deepEqual(Object.keys(store.get().listings), ['1']);
  let saves = 0; const save = store.save; store.save = async m => { saves++; return save(m); };
  await update(() => false);
  assert.equal(saves, 0);
  await assert.rejects(update(() => { throw new Error('changed'); }), /changed/);
  await update(map => { map.listings['3'] = {}; });
  assert.deepEqual(Object.keys(store.get().listings).sort(), ['1', '3']);
});

test('the server, not only the open page, queues a converted painting once its crops finish', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
  assert.match(source, /void queueConverterAfterCrop\(currentJob\.artworkId, currentJob\.id\)/);
  assert.match(source, /if\(entry\?\.status!=='reserved'\|\|entry\.artworkId!==artworkId\)return;\n  await enqueueConversion\(\{listingId,artworkId\}\);/);
  // Every converter map change goes through the one-at-a-time updater.
  assert.equal((source.match(/saveListingConverterMap\(/g) || []).length, 2);
  assert.doesNotMatch(source, /allShopListingsForPriceSync\(session\);\n\s*const listing = listings\.find/);
});
