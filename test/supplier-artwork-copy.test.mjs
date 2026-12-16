import test from 'node:test';
import assert from 'node:assert/strict';
import { smallerSameShapeSize, supplierArtworkCopy } from '../src/supplier-artwork-copy.mjs';

test('smallerSameShapeSize keeps the exact shape with a long side of 40 in or less', () => {
  assert.equal(smallerSameShapeSize('40x60'), '26x39');
  assert.equal(smallerSameShapeSize('60x40'), '26x39');
  assert.equal(smallerSameShapeSize('48x60'), '32x40');
  assert.equal(smallerSameShapeSize('36x48'), '30x40');
  assert.equal(smallerSameShapeSize('50x50'), '40x40');
});

const big = { key: 'artworks/JAC0104/fulfillment/2x3.jpg', width: 17499, height: 11666 };

test('a crop of normal size goes to Lumaprints as it is', async () => {
  const asset = { key: 'a.jpg', width: 9000, height: 6000 };
  assert.equal(await supplierArtworkCopy(asset, { artworkId: 'JAC0104', size: '24x36' }, { sizeCrop: async () => { throw new Error('not called'); } }), asset);
});

test('a very large crop uses the smaller same-shape size crop', async () => {
  const asked = [];
  const copy = await supplierArtworkCopy(big, { artworkId: 'JAC0104', size: '40x60' }, {
    sizeCrop: async (id, size) => { asked.push([id, size]); return { key: 'artworks/JAC0104/fulfillment/by-size/26x39.jpg', url: 'https://x', width: 11700, height: 7800 }; } });
  assert.deepEqual(asked, [['JAC0104', '26x39']]);
  assert.equal(copy.width, 11700);
  assert.equal(copy.replacedLargeCrop, big.key);
});

test('while the PC makes the copy, the preview says so', async () => {
  await assert.rejects(supplierArtworkCopy(big, { artworkId: 'JAC0104', size: '40x60' }, {
    sizeCrop: async () => ({ queued: true, message: 'A 26x39 crop is queued on the PC crop worker.' }) }), /queued on the PC crop worker.*Preview again/);
});
