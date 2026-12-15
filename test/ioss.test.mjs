import test from 'node:test';
import assert from 'node:assert/strict';
import { iossRequired, iossNote, etsyIossNumber, DEFAULT_ETSY_IOSS } from '../src/ioss.mjs';

test('IOSS: EU destinations need it from any non-EU supplier', () => {
  assert.equal(iossRequired({ supplier: 'artelo', country: 'DE', zip: '10115' }), true);
  assert.equal(iossRequired({ supplier: 'printshrimp', country: 'fr', zip: '75001' }), true);
  assert.equal(iossRequired({ supplier: 'lumaprints', country: 'IE', zip: 'D02' }), true);
});

test('IOSS: Northern Ireland needs it only from outside the UK', () => {
  assert.equal(iossRequired({ supplier: 'printshrimp', country: 'GB', zip: 'BT7 2GP' }), false);
  assert.equal(iossRequired({ supplier: 'artelo', country: 'GB', zip: 'BT7 2GP' }), true);
  assert.equal(iossRequired({ supplier: 'artelo', country: 'GB', zip: 'SW1A 1AA' }), false);
});

test('IOSS: US, Canada and the rest of the UK need nothing', () => {
  for (const country of ['US', 'CA', 'AU', 'CH', 'NO']) assert.equal(iossRequired({ supplier: 'artelo', country, zip: '1' }), false);
  assert.equal(iossNote({ supplier: 'artelo', country: 'US', zip: '10001' }), '');
});

test('IOSS: the note names the number, with an override from the environment', () => {
  assert.equal(etsyIossNumber({}), DEFAULT_ETSY_IOSS);
  assert.match(iossNote({ supplier: 'artelo', country: 'NL', zip: '1011', env: {} }), /IM3720000224/);
  assert.match(iossNote({ supplier: 'artelo', country: 'NL', zip: '1011', env: { ETSY_IOSS_NUMBER: 'IM0000000001' } }), /IM0000000001/);
});
