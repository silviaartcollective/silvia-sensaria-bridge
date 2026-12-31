import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSupplierLandedCost, landedCostPolicy } from '../src/landed-cost.mjs';
import { mergeSupplierComparisonRows } from '../src/supplier-comparison.mjs';

const policy = landedCostPolicy();
const quote = { provider: 'Prodigi', eligible: true, totalUsd: 440 };
const estimate = (countryCode, meta, provider = 'Prodigi') =>
  estimateSupplierLandedCost({ ...quote, provider, meta }, { countryCode, policy });

test('Prodigi uses 5% for imports and unknown origins to Japan and South Korea', () => {
  for (const country of ['JP', 'kr']) {
    for (const meta of [{ fulfillmentLocations: ['US'] }, { dispatchCountries: ['AU'] },
      { fulfillmentLocations: [country, 'US'] }, {}]) {
      const cost = estimate(country, meta);
      assert.equal(cost.totalUsd, 440);
      assert.equal(cost.contingencyRate, 0.05);
      assert.equal(cost.contingencyUsd, 22);
      assert.equal(cost.modeledLandedUsd, 462);
    }
    for (const field of ['fulfillmentLocations', 'dispatchCountries']) {
      assert.equal(estimate(country, { [field]: [country] }).contingencyRate, policy.prodigiDomesticReserve);
    }
  }
});

test('other destinations, suppliers, and unavailable prices keep their existing rules', () => {
  const imported = { fulfillmentLocations: ['AU'] };
  for (const code of ['FR', 'CA', 'US', 'SG']) {
    assert.equal(estimate(code, imported).contingencyRate, policy.prodigiCrossBorderReserve);
  }
  assert.equal(estimate('US', { fulfillmentLocations:['US'] }).contingencyRate, policy.prodigiUsDomesticReserve);
  assert.equal(estimate('FR', { fulfillmentLocations:['FR'] }).contingencyRate, policy.prodigiEuReserve);
  for (const code of ['JP','KR']) {
    assert.equal(estimate(code, imported, 'Sensaria').contingencyRate, policy.sensariaInternationalReserve);
    assert.equal(estimate(code, imported, 'Gelato').contingencyRate, policy.gelatoReserve);
    assert.equal(estimateSupplierLandedCost({ ...quote, eligible:false }, { countryCode:code }).modeledLandedUsd, null);
  }
});

test('the comparison ranks the adjusted quote and keeps the original shipping charge', () => {
  for (const countryCode of ['JP','KR']) {
    const [row] = mergeSupplierComparisonRows({
      prodigiRows: [{ countryCode, productCode:'FC', size:'40x60', finishCode:'BLK',
        productionCost:250, shippingCost:190, totalBeforeTax:440, fulfillmentLocations:['US'],
        sensaria:{ totalBeforeTax:375 } }],
      riskPolicy:policy
    });
    assert.equal(row.winner, 'Prodigi');
    assert.equal(row.winnerTotalUsd, 462);
    assert.equal(row.winnerQuotedUsd, 440);
    assert.equal(row.suppliers.prodigi.shippingCost, 190);
  }
});
