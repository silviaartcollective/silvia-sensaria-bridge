import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseTrackingLink } from '../src/order-tracking.mjs';

test('moving an order releases its Order Tracking link to the old supplier', async () => {
  let saved = null;
  const old = { receiptId: '4285485640', supplier: 'lumaprints', supplierOrderId: '10002294514', shipments: [] };
  const result = await releaseTrackingLink('4285485640', 'sensaria', { read: async () => old, put: async (k, doc) => { saved = doc; }, now: () => new Date('2026-12-17T10:00:00Z') });
  assert.deepEqual(result, { released: true, supplier: 'lumaprints', supplierOrderId: '10002294514' });
  assert.equal(saved.supplier, '');
  assert.equal(saved.previousLinks[0].supplierOrderId, '10002294514');
  assert.equal(saved.previousLinks[0].movedTo, 'sensaria');
});

test('a link with shipments, or to the same supplier, is kept', async () => {
  const put = async () => { throw new Error('not saved'); };
  assert.equal((await releaseTrackingLink('1', 'sensaria', { read: async () => ({ supplier: 'lumaprints', shipments: [{ tracking: 'X' }] }), put })).released, false);
  assert.equal((await releaseTrackingLink('1', 'sensaria', { read: async () => ({ supplier: 'sensaria' }), put })).released, false);
  assert.equal((await releaseTrackingLink('1', 'sensaria', { read: async () => null, put })).released, false);
});
