import { sensariaDeliveryEstimate } from './delivery-estimates.mjs';
import { scanProdigiSilviaCatalog } from './prodigi.mjs';
import { estimateSupplierLandedCost, landedCostPolicy } from './landed-cost.mjs';
import { loadRetailCatalogLookup, withEstimatedMargin, profitScenarioPolicy } from './retail-margin.mjs';
import {
  getPrintShrimpPricing,
  PRINTSHRIMP_PRINT_SIZES,
  PRINTSHRIMP_PRINT_PAPER_TYPE,
  printShrimpPriceRow
} from './printshrimp.mjs';
import { scanPrintifyComparisonRows } from './printify-comparison.mjs';
import { scanGelatoComparisonRows } from './gelato-comparison.mjs';
import { getArteloUnframedPosterCost } from './artelo.mjs';
import { scanPrintfulComparisonRows } from './printful-comparison.mjs';
import { scanLumaprintsComparisonRows } from './lumaprints-comparison.mjs';
import { scanGootenComparisonRows } from './gooten-comparison.mjs';
import { withSupplierProfits } from './retail-margin.mjs';

// Statuses that mean a supplier's price could not be checked (not that it
// does not offer the product): a row with one of these has no overall winner,
// only a cheapest verified supplier.
const LOOKUP_FAILED = new Set(['error', 'quote-error', 'catalog-scan-error', 'timed-out', 'rate-limited',
  'api-unavailable', 'invalid-credentials', 'shipping-error', 'price-unavailable', 'fx-unavailable', 'currency-unverified']);

const FX_TTL_MS = 6 * 60 * 60 * 1000;
let gbpUsdCache = null;

function numeric(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function roundMoney(value) {
  if (value === null || value === undefined || value === '') return null;
  return Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) / 100 : null;
}

function comparisonSize(value) {
  const text = String(value || '').toLowerCase().replace(/[×]/g, 'x').replace(/\s+/g, '');
  const match = text.match(/(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)/);
  if (!match) return '';
  const a = Number(match[1]);
  const b = Number(match[2]);
  return `${Math.min(a, b)}x${Math.max(a, b)}`;
}

function comparisonFinish(value) {
  const text = String(value || '').toLowerCase();
  if (!text || text === '—' || text === '-') return 'none';
  if (/black/.test(text)) return 'black';
  if (/white/.test(text)) return 'white';
  if (/natural|oak|beech|birch/.test(text)) return 'natural';
  if (/brown|dark wood|walnut|espresso|mahogany/.test(text)) return 'brown';
  return text.trim();
}

function comparisonKey(row) {
  return `${row?.productCode || ''}|${comparisonSize(row?.size)}|${comparisonFinish(row?.finish)}`;
}

function providerFailureMap(provider, rows, error) {
  const message = error?.message || String(error || 'Provider scan failed');
  return new Map((rows || []).map(row => [comparisonKey(row), supplierRecord({
    provider,
    eligible: false,
    status: 'error',
    reason: message
  })]));
}

export async function getGbpToUsdRate() {
  const override = Number(process.env.PRINTSHRIMP_GBP_TO_USD || '');
  if (Number.isFinite(override) && override > 0) {
    return { rate: override, date: null, source: 'PRINTSHRIMP_GBP_TO_USD environment override' };
  }

  const now = Date.now();
  if (gbpUsdCache && now - gbpUsdCache.fetchedAt < FX_TTL_MS) return gbpUsdCache.value;

  const response = await fetch('https://api.frankfurter.dev/v2/rate/gbp/usd', {
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error(`FX API ${response.status}`);
  const data = await response.json();
  const rate = Number(data?.rate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('FX API returned no valid GBP/USD rate');

  const value = { rate, date: data?.date || null, source: 'Frankfurter' };
  gbpUsdCache = { fetchedAt: now, value };
  return value;
}

function supplierRecord({
  provider, eligible, status, totalUsd = null, originalTotal = null,
  currency = 'USD', productCost = null, shippingCost = null,
  reason = '', basis = '', meta = {}
}) {
  return {
    provider,
    eligible: Boolean(eligible),
    status: status || (eligible ? 'available' : 'unavailable'),
    totalUsd: roundMoney(totalUsd),
    originalTotal: roundMoney(originalTotal),
    currency,
    productCost: roundMoney(productCost),
    shippingCost: roundMoney(shippingCost),
    reason,
    basis,
    meta
  };
}

function sensariaRecord(row) {
  const item = row?.sensaria || {};
  const total = numeric(item.totalBeforeTax);
  return supplierRecord({
    provider: 'Sensaria',
    eligible: total != null,
    status: total != null ? 'available' : 'unavailable',
    totalUsd: total,
    originalTotal: total,
    currency: 'USD',
    productCost: item.productionCost,
    shippingCost: item.shippingCost,
    reason: total != null ? '' : 'No Sensaria comparison cost is configured for this variant.',
    basis: 'Production + captured Basic shipping before tax/duties.' + (item.checkShipping ? ' Shipping is what a real checkout came to, more than the published rate: check it before ordering.' : ''),
    meta: {
      productKey: item.productKey || '',
      friendlySku: item.friendlySku || '',
      shippingGroup: item.shippingGroup || '',
      deliveryEstimate: sensariaDeliveryEstimate(row?.countryCode, { shippingType: 'Basic' })
    }
  });
}

function prodigiRecord(row) {
  const total = numeric(row?.totalBeforeTax);
  return supplierRecord({
    provider: 'Prodigi',
    eligible: !row?.error && total != null,
    status: row?.error ? 'error' : total != null ? 'available' : 'unavailable',
    totalUsd: total,
    originalTotal: total,
    currency: row?.currency || 'USD',
    productCost: row?.productionCost,
    shippingCost: row?.shippingCost,
    reason: row?.error || (total != null ? '' : 'No live Prodigi quote was returned.'),
    basis: 'Live Quote API product + shipping before tax.',
    meta: {
      sku: row?.sku || '',
      shippingMethod: row?.shippingMethod || '',
      fulfillmentLocations: row?.fulfillmentLocations || []
    }
  });
}

function arteloRecord(row, arteloRows = new Map()) {
  if (row?.productCode !== 'P') {
    return supplierRecord({
      provider: 'Artelo',
      eligible: false,
      status: 'not-offered',
      reason: 'Artelo is mapped here to unframed Matte Poster only; Canvas and Framed Canvas are not treated as compatible.'
    });
  }

  return arteloRows.get(comparisonKey(row)) || supplierRecord({
    provider: 'Artelo',
    eligible: false,
    status: 'unavailable',
    reason: 'No live Artelo unframed-poster quote was returned for this exact size and destination.'
  });
}

async function scanArteloPosterRows(rows, countryCode) {
  const map = new Map();
  const posterRows = (rows || []).filter(row => row?.productCode === 'P');
  const unique = [...new Map(posterRows.map(row => [comparisonKey(row), row])).values()];

  await Promise.all(unique.map(async row => {
    try {
      const quote = await getArteloUnframedPosterCost({
        countryCode,
        size: row.size,
        quantity: 1
      });
      const total = numeric(quote?.totalBeforeTax);
      map.set(comparisonKey(row), supplierRecord({
        provider: 'Artelo',
        eligible: total != null,
        status: total != null ? 'available' : 'price-unavailable',
        totalUsd: total,
        originalTotal: total,
        currency: quote?.currency || 'USD',
        productCost: quote?.productionCost,
        shippingCost: quote?.shippingCost,
        reason: total != null ? '' : 'Artelo returned the product route but no complete production + shipping total.',
        basis: 'Live Artelo catalog cost for IndividualArtPrint, MattePoster, Unframed.',
        meta: {
          apiSize: quote?.apiSize || '',
          productType: 'IndividualArtPrint',
          frameStyle: 'Unframed',
          paperType: 'MattePoster'
        }
      }));
    } catch (error) {
      map.set(comparisonKey(row), supplierRecord({
        provider: 'Artelo',
        eligible: false,
        status: /size|unsupported|invalid/i.test(String(error?.message || '')) ? 'unsupported-size' : 'unavailable',
        reason: error?.message || String(error)
      }));
    }
  }));

  return map;
}

function printShrimpRecord(row, pricing, fx) {
  if (row?.productCode !== 'P') {
    return supplierRecord({
      provider: 'PrintShrimp',
      eligible: false,
      status: 'not-offered',
      reason: 'Current Silvia comparison maps PrintShrimp only to unframed posters.'
    });
  }

  if (!PRINTSHRIMP_PRINT_SIZES.includes(row.size)) {
    return supplierRecord({
      provider: 'PrintShrimp',
      eligible: false,
      status: 'unsupported-size',
      reason: 'Poster size is not in the current PrintShrimp API order-size mapping.'
    });
  }

  const priceRow = printShrimpPriceRow(pricing, row.size);
  const print = priceRow?.print;
  const product = numeric(print?.price);
  const shipping = numeric(print?.shipping);
  const currency = String(pricing?.currency || '').toUpperCase();
  const original = product != null && shipping != null ? product + shipping : null;
  const rate = numeric(fx?.rate);
  const totalUsd = original == null ? null :
    currency === 'USD' ? original :
    currency === 'GBP' && rate != null ? original * rate : null;

  return supplierRecord({
    provider: 'PrintShrimp',
    eligible: Boolean(print && totalUsd != null),
    status: !print || original == null ? 'unavailable' :
      !currency ? 'currency-unverified' :
      totalUsd == null ? 'fx-unavailable' : 'available',
    totalUsd,
    originalTotal: original,
    currency,
    productCost: product,
    shippingCost: shipping,
    reason: !print || original == null ? 'Live API print price or shipping is missing.' :
      !currency ? 'PrintShrimp API currency is missing.' :
      totalUsd == null ? 'GBP/USD conversion is unavailable.' : '',
    basis: 'Live country-specific PrintShrimp poster price + one-order shipping.',
    meta: {
      productType: 'Print',
      paperType: PRINTSHRIMP_PRINT_PAPER_TYPE,
      gbpToUsd: rate,
      fxDate: fx?.date || null,
      fxSource: fx?.source || '',
      shippingBasis: 'Single-item comparison; PrintShrimp documents shipping as charged once per order.'
    }
  });
}

const missingRecord = provider => supplierRecord({
  provider, eligible: false, status: 'unavailable',
  reason: `No ${provider} comparison record was returned for this variant.`
});

export function mergeSupplierComparisonRows({
  prodigiRows = [], printShrimpPricing = null, gbpUsd = null,
  printifyRows = new Map(), gelatoRows = new Map(), arteloRows = new Map(), riskPolicy = null,
  printfulRows = new Map(), lumaprintsRows = new Map(), gootenRows = new Map()
} = {}) {
  return (prodigiRows || []).map(row => {
    const rawSuppliers = {
      sensaria: sensariaRecord(row),
      prodigi: prodigiRecord(row),
      artelo: arteloRecord(row, arteloRows),
      printshrimp: printShrimpRecord(row, printShrimpPricing, gbpUsd),
      printify: printifyRows.get(comparisonKey(row)) || supplierRecord({
        provider: 'Printify', eligible: false, status: 'unavailable',
        reason: 'No Printify comparison record was returned for this variant.'
      }),
      gelato: gelatoRows.get(comparisonKey(row)) || supplierRecord({
        provider: 'Gelato', eligible: false, status: 'unavailable',
        reason: 'No Gelato comparison record was returned for this variant.'
      }),
      printful: printfulRows.get(comparisonKey(row)) || missingRecord('Printful'),
      lumaprints: lumaprintsRows.get(comparisonKey(row)) || missingRecord('Lumaprints'),
      gooten: gootenRows.get(comparisonKey(row)) || missingRecord('Gooten')
    };

    const suppliers = riskPolicy
      ? Object.fromEntries(Object.entries(rawSuppliers).map(([name, record]) => [
          name, estimateSupplierLandedCost(record, { countryCode: row.countryCode, policy: riskPolicy })
        ]))
      : rawSuppliers;

    const eligible = Object.values(suppliers)
      .filter(item => item.eligible && numeric(item.modeledLandedUsd ?? item.totalUsd) != null)
      .sort((a, b) => (a.modeledLandedUsd ?? a.totalUsd) - (b.modeledLandedUsd ?? b.totalUsd));

    const winner = eligible[0] || null;
    const runner = eligible[1] || null;
    const winnerCost = winner ? (winner.modeledLandedUsd ?? winner.totalUsd) : null;
    const missingProviders = Object.values(suppliers).filter(item => LOOKUP_FAILED.has(item?.status) || (item?.provider === 'Gooten' && item.meta?.scanIncomplete)).map(item => item.provider);
    const notConfiguredProviders = Object.values(suppliers).filter(item => item?.status === 'not-configured').map(item => item.provider);

    return {
      countryCode: row.countryCode,
      country: row.country,
      productCode: row.productCode,
      product: row.product,
      size: row.size,
      finishCode: row.finishCode,
      finish: row.finish,
      sku: row.sku,
      suppliers,
      winner: winner?.provider || '',
      winnerTotalUsd: winnerCost,
      winnerQuotedUsd: winner?.totalUsd ?? null,
      savingsVsNextBestUsd: winner && runner
        ? roundMoney((runner.modeledLandedUsd ?? runner.totalUsd) - winnerCost)
        : null,
      eligibleSupplierCount: eligible.length,
      // The cheapest VERIFIED supplier; with a failed lookup it is not the overall cheapest.
      winnerIsOverallCheapest: Boolean(winner) && missingProviders.length === 0,
      missingProviders,
      notConfiguredProviders,
      comparisonStatus: !eligible.length ? 'no-eligible-supplier' : missingProviders.length ? 'partial' : 'ready'
    };
  });
}

export async function scanSupplierComparison({
  countryCodes = ['CA'],
  productCodes = ['P', 'C', 'FC'],
  copies = 1,
  shippingMethod,
  sensariaProducts = {}
} = {}) {
  const countries = [...new Set((countryCodes || [])
    .map(code => String(code || '').trim().toUpperCase()).filter(Boolean))];
  const products = [...new Set((productCodes || [])
    .map(code => String(code || '').trim().toUpperCase()).filter(Boolean))];

  const allowed = new Set(['P', 'C', 'FC']);
  for (const code of products) {
    if (!allowed.has(code)) throw new Error(`Unsupported Silvia comparison product code: ${code}`);
  }

  const rows = [];
  const countryMeta = [];
  const retailLookup = loadRetailCatalogLookup();
  const marginPolicy = profitScenarioPolicy();

  for (const countryCode of countries) {
    const needsPrintShrimp = products.includes('P');
    const [prodigiResult, printShrimpResult, fxResult] = await Promise.all([
      scanProdigiSilviaCatalog({
        countryCodes: [countryCode],
        productCodes: products,
        copies,
        shippingMethod,
        sensariaProducts
      }),
      needsPrintShrimp
        ? getPrintShrimpPricing(countryCode).catch(error => ({ error: error.message, sizes: [], currency: 'GBP' }))
        : Promise.resolve(null),
      needsPrintShrimp
        ? getGbpToUsdRate().catch(error => ({ error: error.message, rate: null, source: 'unavailable' }))
        : Promise.resolve(null)
    ]);

    const baseRows = prodigiResult.rows || [];
    let printifyError = '';
    let gelatoError = '';
    let arteloError = '';
    let printfulError = '';
    let lumaprintsError = '';
    let gootenError = '';
    // Each supplier is scanned on its own: one supplier's outage only marks its own column.
    const [printifyRows, gelatoRows, arteloRows, printfulRows, lumaprintsRows, gootenRows] = await Promise.all([
      scanPrintifyComparisonRows({ rows: baseRows, countryCode }).catch(error => {
        printifyError = error?.message || String(error);
        return providerFailureMap('Printify', baseRows, error);
      }),
      scanGelatoComparisonRows({ rows: baseRows, countryCode }).catch(error => {
        gelatoError = error?.message || String(error);
        return providerFailureMap('Gelato', baseRows, error);
      }),
      products.includes('P')
        ? scanArteloPosterRows(baseRows, countryCode).catch(error => {
            arteloError = error?.message || String(error);
            return providerFailureMap('Artelo', baseRows, error);
          })
        : Promise.resolve(new Map()),
      scanPrintfulComparisonRows({ rows: baseRows, countryCode, keyOf: comparisonKey }).catch(error => {
        printfulError = error?.message || String(error);
        return providerFailureMap('Printful', baseRows, error);
      }),
      scanLumaprintsComparisonRows({ rows: baseRows, countryCode, keyOf: comparisonKey }).catch(error => {
        lumaprintsError = error?.message || String(error);
        return providerFailureMap('Lumaprints', baseRows, error);
      }),
      scanGootenComparisonRows({ rows: baseRows, countryCode, keyOf: comparisonKey }).catch(error => {
        gootenError = error?.message || String(error);
        return providerFailureMap('Gooten', baseRows, error);
      })
    ]);

    const merged = mergeSupplierComparisonRows({
      prodigiRows: baseRows,
      printShrimpPricing: printShrimpResult,
      gbpUsd: fxResult,
      printifyRows,
      gelatoRows,
      arteloRows,
      printfulRows,
      lumaprintsRows,
      gootenRows,
      riskPolicy: landedCostPolicy()
    });

    rows.push(...merged.map(row => withSupplierProfits(withEstimatedMargin(row, retailLookup, marginPolicy), retailLookup, marginPolicy)));
    countryMeta.push({
      countryCode,
      printShrimpError: printShrimpResult?.error || '',
      printifyError,
      gelatoError,
      arteloError,
      printfulError,
      lumaprintsError,
      gootenError,
      fxError: fxResult?.error || '',
      gbpToUsd: numeric(fxResult?.rate),
      fxDate: fxResult?.date || null,
      fxSource: fxResult?.source || null
    });
  }

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    configuration: {
      countries,
      products,
      copies,
      comparisonCurrency: 'USD',
      costBasis: 'quoted costs plus configured planning contingencies, not verified landed invoices',
      riskPolicy: landedCostPolicy(),
      marginPolicy,
      shippingMethod: shippingMethod || 'cheapest available'
    },
    note: 'Winner uses the lowest eligible risk-adjusted single-item supplier estimate in USD across Sensaria, Prodigi, PrintShrimp, Printify, Gelato, Printful, Lumaprints, Gooten and compatible Artelo poster routes. A row with a failed supplier lookup is "partial": its winner is only the cheapest verified supplier. Scans are planning-only and never submit an order or change live fulfillment.',
    countryMeta,
    rows
  };
}
