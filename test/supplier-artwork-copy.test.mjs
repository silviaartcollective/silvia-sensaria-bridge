import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { copyFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { supplierCopyPlan, supplierCopyKey, supplierArtworkCopy } from '../src/supplier-artwork-copy.mjs';

test('supplierCopyPlan keeps the shape and brings the long side to 12000 px or less', () => {
  const plan = supplierCopyPlan({ width: 17499, height: 11666 });
  assert.deepEqual(plan, { factor: 2, width: 8750, height: 5833 });
  assert.ok(Math.abs(plan.width / plan.height - 17499 / 11666) / (17499 / 11666) < 0.001);
  assert.equal(supplierCopyPlan({ width: 9000, height: 6000 }), null);
  assert.equal(supplierCopyPlan({ width: 30000, height: 20000 }).factor, 4);
  assert.equal(supplierCopyKey('artworks/JAC0104/fulfillment/2x3.jpg', plan), 'artworks/JAC0104/fulfillment/2x3-supplier-8750x5833.jpg');
});

test('a small crop is sent as it is', async () => {
  const asset = { key: 'a.jpg', width: 6000, height: 4000 };
  assert.equal(await supplierArtworkCopy(asset, { exists: async () => { throw new Error('not called'); } }), asset);
});

test('a large crop is copied smaller once and reused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'copy-test-'));
  const source = join(dir, 'big.jpg');
  await sharp({ create: { width: 12600, height: 8400, channels: 3, background: '#887766' } }).jpeg().toFile(source);
  const stored = new Map();
  const deps = {
    exists: async key => stored.has(key),
    download: async (key, path) => copyFile(source, path),
    upload: async ({ key, filePath }) => stored.set(key, await sharp(filePath).metadata())
  };
  const copy = await supplierArtworkCopy({ key: 'artworks/X/fulfillment/2x3.jpg', width: 12600, height: 8400, ratio: '2x3' }, deps);
  assert.equal(copy.key, 'artworks/X/fulfillment/2x3-supplier-6300x4200.jpg');
  assert.equal(copy.replacedLargeCrop, 'artworks/X/fulfillment/2x3.jpg');
  const meta = stored.get(copy.key);
  assert.equal(meta.width, 6300); assert.equal(meta.height, 4200);
  // Made once: the second order reuses it.
  deps.download = async () => { throw new Error('downloaded again'); };
  assert.equal((await supplierArtworkCopy({ key: 'artworks/X/fulfillment/2x3.jpg', width: 12600, height: 8400 }, deps)).key, copy.key);
});
