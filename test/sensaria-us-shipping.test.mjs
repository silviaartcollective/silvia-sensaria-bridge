import test from 'node:test';
import assert from 'node:assert/strict';
import { basicShippingRateUsd, pricingForAddress, sensariaPlanningShipping, sensariaRatesReadAt } from '../src/pricing.mjs';
import { getSensariaComparison } from '../src/prodigi.mjs';
import { shippingRateSnapshotsAgree } from '../src/international-shipping-planner.mjs';

const compare = (size, productCode, countryCode) => getSensariaComparison({ countryCode, entry: { productCode, size, finishCode: productCode === 'FC' ? 'BLK' : 'NONE' },
  sensariaProducts: { [`${productCode}|${size}|${productCode === 'FC' ? 'BLK' : 'NONE'}`]: { costUsd: 233.31 } } });

test('mainland US uses the December rates, in both places that hold them', () => {
  assert.equal(shippingRateSnapshotsAgree, true);
  assert.equal(sensariaRatesReadAt('1A'), '2026-12-26');
  for (const [format, size, usd] of [['P', '24x36', 2.5], ['C', '18x24', 2.5], ['FC', '30x40', 9.75], ['FC', '40x60', 138]]) {
    assert.equal(basicShippingRateUsd({ format, size, country: 'US', state: 'OH' }), usd, format + size);
    assert.equal(compare(size, format, 'US').shippingCost, usd, format + size);
  }
});

test('the 40x60 checkout to Ohio is reproduced, and marked to be checked', () => {
  const row = pricingForAddress({ format: 'FC', size: '40x60', country: 'US', state: 'OH' });
  assert.ok(Math.abs(row.trueFulfillmentCostUsd - 396.37) <= 0.02, String(row.trueFulfillmentCostUsd));
  const us = compare('40x60', 'FC', 'US');
  assert.deepEqual([us.checkShipping, us.publishedShippingCost], [true, 71.25]);
  assert.equal(compare('30x40', 'FC', 'US').checkShipping, false);
});

test('other countries keep their rates, and the published rate wins when it is higher', () => {
  assert.equal(compare('40x60', 'FC', 'CA').shippingCost, 75);
  assert.equal(compare('40x60', 'FC', 'GB').shippingCost, 0);
  assert.equal(compare('40x60', 'FC', 'SE').totalBeforeTax, null, 'no listed rate is not free shipping');
  assert.equal(compare('30x40', 'FC', 'SE').shippingCost, 30);
  assert.equal(sensariaPlanningShipping('Canvas Large', '1A', 200).usd, 200);
  assert.equal(sensariaPlanningShipping('Default', '1A', 2.5).usd, 2.5);
});
