import {
  getPrintifyBlueprints,
  getPrintifyPrintProviders,
  getPrintifyVariants,
  getPrintifyShipping,
  getPrintifyShippingMethod,
  getPrintifyProducts,
  printifyConfigStatus
} from './printify.mjs';
import { loadPrintifyCostLibrary } from './printify-cost-store.mjs';

const CACHE_TTL_MS = 30 * 60 * 1000;
// Cache only reusable API responses. A size, country or failed call must
// never decide what a different lookup can see for the next 30 minutes.
const catalogCache = new Map();

function cached(key, load) {
  const previous = catalogCache.get(key);
  if (previous && previous.expires > Date.now()) return previous.promise;
  const entry = { expires: Infinity };
  entry.promise = Promise.resolve().then(load).then(value => {
    entry.expires = Date.now() + CACHE_TTL_MS;
    return value;
  }, error => {
    if (catalogCache.get(key) === entry) catalogCache.delete(key);
    throw error;
  });
  catalogCache.set(key, entry);
  return entry.promise;
}

function numeric(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function moneyFromCents(value) {
  const n = numeric(value);
  return Number.isSafeInteger(n) && n >= 0 ? n / 100 : null;
}

function compact(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[“”″]/g, '"')
    .replace(/[×]/g, 'x')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSize(value) {
  const text = compact(value)
    .replace(/\((?:w|h|width|height)\)/g, '')
    .replace(/in(?:ch(?:es)?)?\b|["']/g, '')
    .replace(/\s+/g, '');
  const match = text.match(/(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(?![\d.]|\(?(?:cm|mm))/);
  if (!match) return '';
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return '';
  const left = Math.min(a, b);
  const right = Math.max(a, b);
  return `${left}x${right}`;
}

function classifyBlueprint(title) {
  const text = compact(title);
  if (!text) return '';
  const framed = /\bframe(?:d|s)?\b/.test(text) && !/\b(?:unframed|no frame|without (?:a )?frame)\b/.test(text);
  if (/\b(?:totes?|bags?|backpacks?|shoes?|sneakers?|aprons?|pouches?)\b/.test(text)) return '';
  if (/canvas|stretched[- ]?print|gallery[- ]?wrap/.test(text)) return framed ? 'FC' : 'C';
  if (/(poster|fine art print|art print)/.test(text) && !framed) return 'P';
  return '';
}

function optionText(variant) {
  const options = variant?.options;
  if (options && !Array.isArray(options) && typeof options === 'object') {
    return Object.entries(options)
      .map(([key, value]) => `${key}:${value}`)
      .join(' ');
  }
  return '';
}

function variantSize(variant) {
  const fromOptions = variant?.options && !Array.isArray(variant.options)
    ? Object.entries(variant.options).find(([key]) => /size|dimension|format/i.test(key))?.[1]
    : '';
  for (const candidate of [fromOptions, variant?.title, optionText(variant)]) {
    const found = normalizeSize(candidate);
    if (found) return found;
  }
  return '';
}

function finishFamily(value) {
  const text = compact(value);
  if (!text || text === '—' || text === '-') return 'none';
  if (/black/.test(text)) return 'black';
  if (/white/.test(text)) return 'white';
  if (/gold/.test(text)) return 'gold';
  if (/natural|oak|beech|birch/.test(text)) return 'natural';
  if (/brown|dark wood|walnut|espresso|mahogany/.test(text)) return 'brown';
  return text;
}

function variantFinish(variant, blueprintTitle = '') {
  const options = variant?.options;
  const fields = Object.entries(options || {});
  const explicit = fields.find(([key]) => /frame.*(colou?r|finish)|^frame$/i.test(key)) ||
    fields.find(([key]) => /colou?r|finish|wood/i.test(key));
  for (const value of [explicit?.[1], variant?.title, blueprintTitle]) {
    const finish = finishFamily(value);
    if (['black', 'white', 'natural', 'brown', 'gold'].includes(finish)) return finish;
  }
  return 'none';
}

function finishCompatible(row, variant, blueprintTitle) {
  if (row?.productCode !== 'FC') return true;
  const wanted = finishFamily(row?.finish);
  const actual = variantFinish(variant, blueprintTitle);
  return wanted !== 'none' && actual === wanted;
}

function costMapKey(blueprintId, providerId, variantId) {
  return `${Number(blueprintId)}|${Number(providerId)}|${Number(variantId)}`;
}

async function buildShopCostMap() {
  const map = new Map();
  const products = await getPrintifyProducts(undefined, { signal: AbortSignal.timeout(6000) });
  for (const product of products) {
    const blueprintId = Number(product?.blueprint_id);
    const providerId = Number(product?.print_provider_id);
    if (!Number.isFinite(blueprintId) || !Number.isFinite(providerId)) continue;
    for (const variant of product?.variants || []) {
      const cost = moneyFromCents(variant?.cost);
      if (!cost || variant?.id == null) continue;
      map.set(costMapKey(blueprintId, providerId, variant.id), cost);
    }
  }
  return { map, productCount: products.length };
}

// Index the standard first-item rate separately for each variant and country.
// Never substitute a cheaper additional-item or another variant's price.
async function standardRates(blueprintId, providerId) {
  const rates = new Map();
  const add = (id, country, amount, currency, handlingTime) => {
    if (id == null || !country) throw new Error('Invalid Printify shipping route');
    const cost = String(currency).toUpperCase() === 'USD' ? moneyFromCents(amount) : null;
    rates.set(id + '|' + String(country).toUpperCase(), { cost, handlingTime });
  };
  let response;
  try {
    response = await getPrintifyShippingMethod(blueprintId, providerId, 'standard');
  } catch (error) {
    if (![404, 410].includes(error.status)) throw error;
    const legacy = await getPrintifyShipping(blueprintId, providerId);
    if (!Array.isArray(legacy?.profiles)) throw new Error('Invalid Printify shipping profiles');
    for (const profile of legacy.profiles) {
      for (const id of profile.variant_ids) {
        for (const country of profile.countries) {
          add(id, country, profile.first_item?.cost, profile.first_item?.currency, legacy.handling_time);
        }
      }
    }
    return rates;
  }
  if (!Array.isArray(response?.data)) throw new Error('Invalid Printify standard shipping rates');
  for (const { attributes } of response.data) {
    if (attributes.shippingType && attributes.shippingType !== 'standard') continue;
    const first = attributes.shippingCost?.firstItem;
    add(attributes.variantId, attributes.country?.code, first?.amount, first?.currency, attributes.handlingTime);
  }
  return rates;
}

export function getCachedPrintifyVariants(blueprintId, providerId) {
  return cached('variants:' + blueprintId + ':' + providerId, async () => {
    const payload = await getPrintifyVariants(blueprintId, providerId);
    const variants = Array.isArray(payload) ? payload : payload?.variants;
    if (!Array.isArray(variants)) throw new Error('Invalid Printify variant list');
    return variants;
  });
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function loadCatalog(rows) {
  const requested = new Set(rows.map(rowKey));
  const products = new Set(rows.map(row => row.productCode));
  const blueprints = await cached('blueprints', getPrintifyBlueprints);
  const relevant = blueprints
    .map(item => ({ ...item, productCode: classifyBlueprint(item?.title) }))
    .filter(item => item.productCode && products.has(item.productCode));
  const errors = [];
  let scanned = 0;
  let limited = false;
  function failed(blueprint, provider, stage, error) {
    if (error.status === 429) limited = true;
    errors.push({ productCode: blueprint.productCode, blueprintId: blueprint.id,
      provider: provider?.title, stage, status: error.status, error: error.message });
  }

  const groups = await mapLimit(relevant, 4, async blueprint => {
    if (limited) return [];
    try {
      const providers = await cached('providers:' + blueprint.id, () => getPrintifyPrintProviders(blueprint.id));
      return providers.map(provider => ({ blueprint, provider }));
    } catch (error) {
      failed(blueprint, null, 'providers', error);
      return [];
    }
  });
  const tasks = groups.flat();
  const matches = await mapLimit(tasks, 5, async ({ blueprint, provider }) => {
    if (limited) return null;
    const { id, title, productCode } = blueprint;
    scanned++;
    let variants;
    try {
      const all = await getCachedPrintifyVariants(id, provider.id);
      variants = all.filter(variant => {
        const size = variantSize(variant);
        const finish = productCode === 'FC' ? variantFinish(variant, title) : 'none';
        return size && (productCode !== 'FC' || finish !== 'none') &&
          requested.has(productCode + '|' + size + '|' + finish);
      });
    } catch (error) {
      failed(blueprint, provider, 'variants', error);
      return null;
    }
    if (!variants.length) return null;
    let shipping = null;
    if (!limited) {
      try {
        shipping = await cached('rates:' + id + ':' + provider.id, () => standardRates(id, provider.id));
      } catch (error) {
        failed(blueprint, provider, 'shipping', error);
      }
    }
    return { blueprintId: id, blueprintTitle: title, productCode, brand: blueprint.brand,
      providerId: provider.id, providerTitle: provider.title, providerLocation: provider.location,
      variants, shipping };
  });
  return { rows: matches.filter(Boolean), blueprintCount: blueprints.length,
    wallArtBlueprintCount: relevant.length, printProviderOffersScanned: scanned, errors, limited };
}

function rowKey(row) {
  return `${row?.productCode || ''}|${normalizeSize(row?.size)}|${finishFamily(row?.finish)}`;
}

export async function scanPrintifyComparisonRows({ rows = [], countryCode, fresh = false } = {}) {
  if (!printifyConfigStatus().ready) {
    return new Map((rows || []).map(row => [rowKey(row), {
      provider: 'Printify', eligible: false, status: 'not-configured',
      reason: 'PRINTIFY_API_TOKEN is not configured.'
    }]));
  }

  if (!rows.length) return new Map();
  if (fresh) invalidatePrintifyCatalogCache();
  const [loaded, shop] = await Promise.all([
    loadCatalog(rows),
    cached('shop', buildShopCostMap).catch(error => ({ map: new Map(), warning: error.message }))
  ]);
  const catalog = loaded.rows;
  const shopCosts = shop.map;
  // Read prices independently so the next lookup sees the draft just saved.
  const latestLibrary = await loadPrintifyCostLibrary().catch(() => null);
  const savedCosts = latestLibrary?.variants || {};
  const country = String(countryCode || '').trim().toUpperCase();
  const result = new Map();

  for (const row of rows || []) {
    const wantedSize = normalizeSize(row?.size);
    const candidates = [];
    const missingDestination = [];
    const unverified = [];
    let exactSizeCount = 0;

    for (const offering of catalog) {
      if (offering.productCode !== row?.productCode) continue;
      for (const variant of offering.variants || []) {
        if (variantSize(variant) !== wantedSize) continue;
        if (!finishCompatible(row, variant, offering.blueprintTitle)) continue;

        exactSizeCount++;
        const profile = offering.shipping?.get(variant.id + '|' + country) ??
          offering.shipping?.get(variant.id + '|REST_OF_THE_WORLD');
        if (profile?.cost == null) {
          const omitted = (!offering.shipping || profile) ? unverified : missingDestination;
          if (profile) catalogCache.delete('rates:' + offering.blueprintId + ':' + offering.providerId);
          omitted.push({
            product: offering.blueprintTitle,
            printProvider: offering.providerTitle,
            variantTitle: variant?.title || ''
          });
          continue;
        }

        const costKey = costMapKey(offering.blueprintId, offering.providerId, variant?.id);
        const saved = savedCosts[costKey];
        // A pending production cost can be zero. Only shipping can be free.
        const catalogCost = moneyFromCents(variant?.cost);
        const productCost = shopCosts.get(costKey) || catalogCost || moneyFromCents(saved?.costCents) || null;
        const costSource = shopCosts.has(costKey)
          ? 'printify-shop-product' : catalogCost
          ? 'printify-catalog' : productCost != null
          ? 'r2-pricing-library' : 'unavailable';
        const shippingCost = profile.cost;
        const totalUsd = productCost != null ? Math.round((productCost + shippingCost) * 100) / 100 : null;
        candidates.push({ offering, variant, profile, productCost, shippingCost, totalUsd, costSource });
      }
    }

    candidates.sort((a, b) => {
      // Prefer a complete production + shipping quote; of those, choose
      // the lowest real landed total, NOT merely the lowest shipping fee.
      if (a.totalUsd == null && b.totalUsd != null) return 1;
      if (a.totalUsd != null && b.totalUsd == null) return -1;
      if (a.totalUsd != null && b.totalUsd != null && a.totalUsd !== b.totalUsd) {
        return a.totalUsd - b.totalUsd;
      }
      if (a.shippingCost !== b.shippingCost) return a.shippingCost - b.shippingCost;
      return String(a.offering.providerTitle).localeCompare(String(b.offering.providerTitle));
    });
    const best = candidates[0];
    const offers = candidates.map(item => ({
      product: item.offering.blueprintTitle,
      brand: item.offering.brand || '',
      printProvider: item.offering.providerTitle,
      printProviderCountry: item.offering.providerLocation?.country || '',
      blueprintId: item.offering.blueprintId,
      providerId: item.offering.providerId,
      variantId: item.variant?.id ?? null,
      variantTitle: item.variant?.title || '',
      productionUsd: item.productCost,
      shippingUsd: item.shippingCost,
      quotedTotalUsd: item.totalUsd,
      costSource: item.costSource,
      priceStatus: item.totalUsd != null ? 'priced' : 'production-cost-missing'
    }));
    const scan = {
      totalCatalogBlueprints: loaded.blueprintCount,
      wallArtBlueprints: loaded.wallArtBlueprintCount,
      blueprintProvidersScanned: loaded.printProviderOffersScanned,
      exactSizeMatches: exactSizeCount,
      shippableOffers: offers.length,
      omittedForCountry: missingDestination.length,
      savedLibraryUpdatedAt: latestLibrary?.updatedAt ?? null,
      priceLibraryWarning: latestLibrary ? '' : 'Saved Printify prices could not be read.',
      catalogErrors: loaded.errors.filter(error => error.productCode === row.productCode &&
        (error.stage !== 'shipping' || unverified.some(item => item.printProvider === error.provider))),
      unverifiedShipping: unverified.length,
      omittedExamples: [...unverified, ...missingDestination].slice(0, 12)
    };

    if (!best) {
      let status = exactSizeCount ? 'not-available-for-route' : 'catalog-no-match';
      let reason = exactSizeCount
        ? `Printify matched ${exactSizeCount} variants but found no shipping to ${country}.`
        : `No matching Printify variant for ${wantedSize} among the requested products.`;
      if (loaded.limited) {
        status = 'rate-limited';
        reason = 'Printify limited catalog requests. Try again in a minute.';
      } else if (unverified.length) {
        status = 'shipping-error';
        reason = `Printify found ${wantedSize} but could not verify USD shipping to ${country}. Retry the lookup.`;
      } else if (scan.catalogErrors.length) {
        status = 'catalog-scan-error';
        reason = 'Printify could not check all printers. Retry the lookup.';
      }
      result.set(rowKey(row), {
        provider: 'Printify', eligible: false, status, reason,
        meta: { scan, offers }
      });
      continue;
    }

    if (best.productCost == null) {
      result.set(rowKey(row), {
        provider: 'Printify', eligible: false, status: 'available-no-live-cost',
        totalUsd: null,
        currency: 'USD',
        productCost: null,
        shippingCost: best.shippingCost,
        reason: shop.warning
          ? `Printify offers this size and shipping route, but production cost could not be loaded from the connected shop: ${shop.warning}. It cannot be safely ranked until cost is verified.`
          : `Printify offers this size and shipping route, but there is no production cost for this exact blueprint/provider/variant in the connected shop's ${shop.productCount} products. The catalog API only exposes shipping, not production cost. It cannot be safely ranked yet.`,
        basis: 'Live Printify catalog availability + destination shipping. Production cost is not exposed by the catalog endpoint.',
        meta: {
          blueprintId: best.offering.blueprintId,
          blueprintTitle: best.offering.blueprintTitle,
          printProviderId: best.offering.providerId,
          printProvider: best.offering.providerTitle,
          providerCountry: best.offering.providerLocation?.country || '',
          variantId: best.variant?.id,
          variantTitle: best.variant?.title || '',
          candidates: candidates.length,
          shopProductCount: shop.productCount,
          pricedVariantCount: shopCosts.size,
          scan, offers
        }
      });
      continue;
    }

    result.set(rowKey(row), {
      provider: 'Printify',
      eligible: true,
      status: 'available',
      totalUsd: Math.round(best.totalUsd * 100) / 100,
      originalTotal: Math.round(best.totalUsd * 100) / 100,
      currency: 'USD',
      productCost: best.productCost,
      shippingCost: best.shippingCost,
      reason: '',
      basis: best.costSource === 'r2-pricing-library'
          ? 'Production price captured from an unpublished Printify test product and saved to R2; live destination shipping. Recheck when rates change.'
          : 'Printify shop-product or catalog fulfillment cost + live catalog shipping for the same blueprint/provider/variant.',
      meta: {
        blueprintId: best.offering.blueprintId,
        blueprintTitle: best.offering.blueprintTitle,
        printProviderId: best.offering.providerId,
        printProvider: best.offering.providerTitle,
        providerCountry: best.offering.providerLocation?.country || '',
        variantId: best.variant?.id,
        variantTitle: best.variant?.title || '',
        handlingTime: best.profile.handlingTime || null,
        costSource: best.costSource,
        libraryCapturedAt: best.costSource === 'r2-pricing-library'
          ? latestLibrary?.updatedAt ?? null : null,
        candidates: candidates.length,
        scan, offers
      }
    });
  }

  return result;
}

export function invalidatePrintifyCatalogCache() {
  catalogCache.clear();
}
export const __test = { normalizeSize, classifyBlueprint, finishFamily, variantSize, rowKey };
