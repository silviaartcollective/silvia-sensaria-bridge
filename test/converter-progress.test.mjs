import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createConverterCoordinator, describeConversion } from '../src/converter-progress.mjs';
import { createKeyedLock } from '../src/converter-safety.mjs';

const copy = value => JSON.parse(JSON.stringify(value));
// Everything saved lives in `disk`; a coordinator made anew over it is a restarted server.
function world(count = 1) {
  const disk = { listings: {}, manifests: {}, uploads: new Set(), crops: [], queue: [] }, calls = { complete: [], crops: [], enqueue: [], ids: 0 }, state = { now: Date.parse('2026-12-22T10:00:00Z'), online: true, fail: {} };
  const iso = () => new Date(state.now).toISOString();
  const add = (id, started = true) => {
    const artworkId = 'ART' + id;
    disk.listings[id] = { listingId: Number(id), artworkId, title: 'Fake ' + id, status: 'reserved', ...(started ? { continuedAt: iso(), startedAt: iso() } : {}) };
    disk.manifests[artworkId] = { artworkId, status: 'uploading', master: { key: artworkId, originalFilename: id + '.jpg' } };
  };
  for (let i = 1; i <= count; i++) add(String(i));
  const boot = () => {
    const lock = createKeyedLock();
    return createConverterCoordinator({ lock, now: () => state.now, workerOnline: () => state.online, log: { warn() {} },
      loadMap: async () => { if (state.fail.map) throw new Error('R2 timed out'); return { listings: copy(disk.listings) }; },
      updateMap: async change => { const map = { listings: copy(disk.listings) }; if (await change(map) !== false) disk.listings = map.listings; return map; },
      loadManifest: async id => copy(disk.manifests[id]), isUploaded: async m => disk.uploads.has(m.artworkId),
      completeUpload: async id => { const e = state.fail.complete; if (e) { state.fail.complete = null; throw e; } calls.complete.push(id); disk.manifests[id].status = 'ready'; },
      queueCrops: async id => { if (disk.crops.some(c => c.artworkId === id && c.status === 'pending')) return; calls.crops.push(id); const job = { id: 'crop' + (++calls.ids), artworkId: id, status: 'pending', progress: 0 }; disk.crops.push(job); disk.manifests[id].cropWorkerJobId = job.id; },
      readCrops: async () => ({ jobs: copy(disk.crops) }), readQueue: async () => ({ jobs: copy(disk.queue) }),
      enqueue: async request => { if (disk.queue.some(j => j.request.listingId === request.listingId && j.status === 'queued')) return; calls.enqueue.push(request.listingId); disk.queue.push({ id: 'j' + (++calls.ids), request, status: 'queued', createdAt: iso() }); }, runQueue: () => {} });
  };
  const crop = (artworkId, ok = true) => { const job = disk.crops.find(c => c.artworkId === artworkId && c.status === 'pending'); job.status = ok ? 'completed' : 'failed'; job.error = ok ? '' : 'disk full'; disk.manifests[artworkId].fulfillmentRatiosReady = ok; };
  const etsy = (id, status, more = {}) => { state.now += 1000; const job = disk.queue.find(j => j.request.listingId === id && j.status === 'queued'); Object.assign(job, { status, completedAt: iso() }, more); if (status === 'completed') Object.assign(disk.listings[id], { status: 'converted', convertedAt: iso() }); };
  return { disk, calls, state, boot, add, crop, etsy, stage: async (c, id = 1) => (await c.tick()).items.find(i => i.listingId === id) };
}

test('a restart in every stage: the listing goes on by itself, once per step', async () => {
  const w = world();
  assert.deepEqual([(await w.stage(w.boot())).stage, (await w.stage(w.boot())).needsFile], ['reserved', true]);
  w.disk.uploads.add('ART1');
  assert.equal((await w.stage(w.boot())).stage, 'cropping');
  assert.equal((await w.stage(w.boot())).stage, 'cropping');
  w.crop('ART1');
  assert.equal((await w.stage(w.boot())).stage, 'waiting');
  assert.equal((await w.stage(w.boot())).stage, 'waiting');
  Object.assign(w.disk.queue[0], { status: 'running', stage: 'Updating Etsy' });
  assert.equal((await w.stage(w.boot())).stage, 'updating');
  w.disk.queue[0].stage = 'Checking the result on Etsy';
  assert.equal((await w.stage(w.boot())).stage, 'checking');
  w.disk.queue[0].status = 'queued'; w.etsy(1, 'completed');
  assert.equal((await w.stage(w.boot())).stage, 'done');
  assert.deepEqual([w.calls.complete, w.calls.crops, w.calls.enqueue], [['ART1'], ['ART1'], [1]]);
});

test('50 listings at once: all finish, one failure stops only itself', async () => {
  const w = world(50), c = w.boot();
  for (let i = 1; i <= 50; i++) w.disk.uploads.add('ART' + i);
  assert.equal((await c.tick()).counts.working, 50);
  assert.equal(w.disk.crops.length, 50);
  for (let i = 1; i <= 50; i++) w.crop('ART' + i);
  await Promise.all([c.tick(), c.tick(), c.progress()]);
  assert.equal(w.calls.enqueue.length, 50); assert.equal(new Set(w.calls.enqueue).size, 50);
  w.etsy(7, 'failed', { stage: 'Updating Etsy', error: 'Invalid value', nextStep: 'Fix it.' });
  for (let i = 1; i <= 50; i++) if (i !== 7) w.etsy(i, 'completed');
  const { counts } = await c.tick();
  assert.deepEqual([counts.done, counts.attention, counts.working], [49, 1, 0]);
});

test('a failure stays as "needs attention" until Try again, which goes on from that stage', async () => {
  const w = world(), c = w.boot(); w.disk.uploads.add('ART1'); await c.tick(); w.crop('ART1'); await c.tick();
  w.etsy(1, 'failed', { stage: 'Updating Etsy', error: 'Invalid value', nextStep: 'Fix it.' });
  let item = await w.stage(c);
  assert.equal(item.message, 'Stopped at: Updating Etsy. Invalid value Next: Fix it.');
  w.disk.queue = []; // the queue's history was trimmed: the reason is still there, and nothing starts again
  item = await w.stage(w.boot()); assert.equal(item.stage, 'attention'); assert.match(item.message, /Invalid value/);
  await w.boot().tick(); assert.equal(w.calls.enqueue.length, 1);
  w.state.now += 1000; await c.resume(1);
  assert.deepEqual([w.calls.enqueue, w.calls.complete, w.calls.crops], [[1, 1], ['ART1'], ['ART1']]);
});

test('failed crops are tried again twice, then need attention; a removed or restored listing is not restarted', async () => {
  const w = world(), c = w.boot(); w.disk.uploads.add('ART1'); await c.tick();
  for (let i = 0; i < 3; i++) { w.crop('ART1', false); await c.tick(); }
  let item = await w.stage(c);
  assert.equal(item.stage, 'attention'); assert.match(item.message, /Cropping\. disk full/); assert.equal(w.calls.crops.length, 3);
  for (const [status, extra, text] of [['canceled', {}, /removed it/], ['completed', { restore: true }, /old version is back/]]) {
    const v = world(), d = v.boot(); v.disk.uploads.add('ART1'); await d.tick(); v.crop('ART1'); await d.tick();
    v.state.now += 1000; Object.assign(v.disk.queue[0], { status, completedAt: new Date(v.state.now).toISOString() }); Object.assign(v.disk.queue[0].request, extra);
    item = await v.stage(d); assert.equal(item.stage, 'attention'); assert.match(item.message, text);
    await d.tick(); assert.equal(v.calls.enqueue.length, 1);
  }
});

test('a conversion left by an earlier version never starts by itself', async () => {
  const w = world(0); w.add('9', false); w.disk.uploads.add('ART9');
  const item = await w.stage(w.boot(), 9);
  assert.equal(item.stage, 'attention'); assert.match(item.message, /not finished/); assert.deepEqual(w.calls.complete, []);
});

test('a temporary problem waits for the next round; a bad file needs attention; a failed read changes nothing', async () => {
  const w = world(), c = w.boot(); w.disk.uploads.add('ART1');
  w.state.fail.complete = new Error('fetch failed'); assert.equal((await w.stage(c)).stage, 'uploaded');
  assert.equal((await w.stage(c)).stage, 'cropping');
  const b = world(), d = b.boot(); b.disk.uploads.add('ART1'); b.state.fail.complete = new Error('Unsupported image');
  const item = await b.stage(d); assert.match(item.message, /Uploaded\. Unsupported image Next: Choose the artwork file again/);
  const before = copy(b.disk.listings); b.state.fail.map = true; await assert.rejects(d.tick(), /timed out/); assert.deepEqual(b.disk.listings, before);
});

test('an offline PC is said plainly, and an Etsy retry shows its time', () => {
  const entry = { status: 'reserved', continuedAt: '2026-12-22T10:00:00Z' }, manifest = { status: 'ready', cropWorkerJobId: 'c' };
  assert.match(describeConversion({ entry, manifest, cropJob: { status: 'pending' }, workerOnline: false }).message, /crop worker is offline/);
  assert.equal(describeConversion({ entry, job: { status: 'queued', retryAt: 'T', error: 'busy', request: {} } }).retryAt, 'T');
});

test('the crop list never drops crops still waiting, and a replaced master is not taken for uploaded', () => {
  const store = readFileSync(new URL('../src/crop-job-store.mjs', import.meta.url), 'utf8');
  const write = store.slice(store.indexOf('async function writeStore'), store.indexOf('\n}\n', store.indexOf('async function writeStore')) + 2);
  let saved; const statuses = "const ACTIVE_STATUSES=new Set(['pending','claimed','processing','uploading']),MAX_STORED_JOBS=150;";
  const run = new Function('putJsonObject', 'storeKey', statuses + write + ';return writeStore;')(async (key, value) => { saved = value; }, () => 'k');
  return run({ jobs: [...Array.from({ length: 200 }, (_, i) => ({ id: 'p' + i, status: 'pending', updatedAt: '1' })), ...Array.from({ length: 300 }, (_, i) => ({ id: 'd' + i, status: 'completed', updatedAt: '2' }))] }).then(async () => {
    assert.equal(saved.jobs.filter(j => j.status === 'pending').length, 200); assert.equal(saved.jobs.length, 220);
    const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8'), from = server.indexOf('async function converterMasterUploaded');
    const make = info => new Function('artworkObjectInfo', 'isMissingR2Object', server.slice(from, server.indexOf('\n}\n', from) + 2) + ';return converterMasterUploaded;')(async () => info, () => true);
    const manifest = { master: { key: 'k', size: 10 }, masterReplacedAt: '2026-12-22T10:00:00Z' };
    assert.equal(await make({ size: 9 })(manifest), false);
    assert.equal(await make({ size: 10, lastModified: '2026-12-22T09:00:00Z' })(manifest), false);
    assert.equal(await make({ size: 10, lastModified: '2026-12-22T10:01:00Z' })(manifest), true);
  });
});

test('an upload finished by the page and the server at once is completed once, keeping its crop job', async () => {
  const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8'), from = server.indexOf('const uploadedId = artworkCompleteMatch');
  const code = server.slice(from, server.indexOf(': await completeArtworkUpload(uploadedId);', from)) + ': await completeArtworkUpload(uploadedId); return manifest;';
  let manifest = { artworkId: 'A', status: 'uploading', sourceSystem: 'gelato-listing-converter', sourceEtsyListingId: 5 }, completed = 0;
  const complete = async () => { completed++; const copyOf = copy(manifest); await new Promise(r => setTimeout(r, 5)); manifest = { ...copyOf, status: 'ready' }; return manifest; };
  const AsyncFunction = (async () => {}).constructor, lock = createKeyedLock();
  const page = () => new AsyncFunction('artworkCompleteMatch', 'loadArtworkManifest', 'converterListingLock', 'completeArtworkUpload', code)([0, 'a'], async () => copy(manifest), lock, complete);
  const own = lock('5', async () => { await complete(); manifest.cropWorkerJobId = 'crop1'; });
  await Promise.all([own, page(), page()]);
  assert.equal(completed, 1); assert.equal(manifest.cropWorkerJobId, 'crop1');
});
