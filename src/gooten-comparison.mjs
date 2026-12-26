// Gooten in the supplier comparison. Gooten's SKUs differ by region (inch
// sizes in the US, centimetre sizes in Europe), so the catalog is read for the
// destination country: its canvas, framed canvas and poster SKUs are matched
// to each row's exact size and frame colour, priced from the variant's partner
// price and shipped with the shippingprices endpoint to the reference address.
import { gootenConfigStatus, listGootenProducts, listGootenVariants, getGootenShippingOptions } from './gooten.mjs';
import { mapLimit, statusForError, redact } from './provider-http.mjs';
import { parseDimensions, sameSize, sizeLabel, shapeOf, finishFamily, wallArtFamily, rowKey, amount, quoteRecord, toUsd, PRODUCT_LABELS, FRAMED } from './supplier-catalog-match.mjs';
import { referenceAddress, describeReferenceAddress } from './quote-destinations.mjs';

const PROVIDER = 'Gooten';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const catalogs = new Map(), shippingCache = new Map(), pending = new Map();

const optionValue = (variant, pattern) => (variant?.Options || []).find(o => pattern.test(String(o?.Name || '')));
const recognizedFrame = value => ['black', 'white', 'natural', 'brown', 'gold', 'silver'].includes(finishFamily(value));

// A variant's size, frame colour and wrap from its options (or its SKU).
export function gootenVariantFacts(variant, family) {
  const sizeOption = optionValue(variant, /size|dimension/i);
  const size = parseDimensions(String(sizeOption?.Value || '').replace(/\((?:w|h|width|height)\)/gi, '')) ||
    parseDimensions(String(variant?.Sku || '').replace(/[-_]/g, ' '));
  const frame = optionValue(variant, /(?:frame|moulding|molding).*(?:colou?r|finish)/i) ||
    (variant?.Options || []).find(o => /frame|moulding|molding/i.test(o?.Name) && recognizedFrame(o?.Value)) ||
    (FRAMED.has(family) ? (variant?.Options || []).find(o => /^colou?r$/i.test(o?.Name) && recognizedFrame(o?.Value)) : null);
  const wrap = optionValue(variant, /wrap|edge|border/i);
  return { size, finish: frame ? finishFamily(frame.Value) : 'none', frame: frame?.Value || '', wrap: wrap?.Value || '',
    options: (variant?.Options || []).map(o => `${o?.Name}: ${o?.Value}`) };
}

function productFamily(product) {
  const name = wallArtFamily(product?.Name);
  const uid = wallArtFamily(product?.UId);
  // Some catalog entries use a more generic display name than their UID.
  if ((name === 'C' && uid === 'FC') || (name === 'P' && uid === 'FP')) return uid;
  return name || uid;
}

const productLabel = product => product?.Name || product?.UId || String(product?.Id || 'Unknown product');
const catalogSizes = entries => [...new Map(entries.map(e => [sizeLabel(e.size), e.size])).values()]
  .sort((a, b) => a.width - b.width || a.height - b.height).map(sizeLabel);

// Public product names and dimensions only. This lets the startup log
// distinguish a missing supplier product family from a failed catalog scan.
export function describeGootenFramedCatalog(catalog) {
  if (!catalog?.products || !catalog?.entries) return '';
  const framed = catalog.entries.filter(e => e.family === 'FC');
  const names = list => list.filter(e => e.family === 'FC').map(e => productLabel(e.product)).join(', ') || 'none';
  return ('Framed canvas families: ' + names(catalog.products) +
    '; unavailable: ' + names(catalog.unavailableProducts || []) +
    '; failed checks: ' + catalog.failures.filter(e => e.family === 'FC').length +
    '; available sizes (inches): ' + (catalogSizes(framed).join(', ') || 'none') +
    (catalog.failures.length ? '; framed check errors: ' + catalog.failures.filter(e => e.family === 'FC')
      .map(e => redact(e.message, [process.env.GOOTEN_RECIPE_ID, process.env.GOOTEN_PARTNER_BILLING_KEY]).slice(0, 200)).join(' | ') : '')).slice(0, 1800);
}

export async function loadGootenCatalog(countryCode, { fresh = false, deps = {} } = {}) {
  const country = String(countryCode || '').toUpperCase();
  const hit = catalogs.get(country);
  if (!fresh && hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
  if (pending.has(country)) return pending.get(country);
  if (fresh) catalogs.delete(country);
  const api = { listGootenProducts, listGootenVariants, ...deps };
  const promise = (async () => {
    const families = (await api.listGootenProducts({ countryCode: country }))
      .map(p => ({ product: p, family: productFamily(p) }))
      .filter(p => p.family);
    const products = families.filter(({ product }) => !product.IsComingSoon && product.HasAvailableProductVariants !== false);
    const unavailableProducts = families.filter(entry => !products.includes(entry));
    const entries = [], failures = [];
    await mapLimit(products, 3, async ({ product, family }) => {
      let variants;
      try {
        variants = await api.listGootenVariants(product.Id, { countryCode: country });
      } catch (error) {
        failures.push({ family, product: productLabel(product), message: error?.message || String(error) });
        variants = error.partialVariants || [];
      }
      let invalid = 0;
      for (const variant of variants) {
        const facts = gootenVariantFacts(variant, family);
        if (facts.size && variant?.Sku) entries.push({ family, product, variant, ...facts });
        if (!facts.size || !variant?.Sku || (FRAMED.has(family) && facts.finish === 'none')) invalid++;
      }
      if (invalid) failures.push({ family, product: productLabel(product), message: invalid + ' variants have missing size, SKU or frame details.' });
    });
    const value = { entries, failures, products, unavailableProducts, productCount: products.length };
    // A failed request or unrecognized variant must not become a six-hour
    // negative answer. Successful complete catalogs can be reused.
    if (!failures.length) catalogs.set(country, { at: Date.now(), value });
    return value;
  })().finally(() => pending.delete(country));
  pending.set(country, promise);
  return promise;
}

export function pickGootenOption(results, sku) {
  const group = (results || []).find(r => Array.isArray(r?.SKUs) && r.SKUs.includes(sku));
  const options = (group?.ShipOptions || []).map(o => ({ id: o?.Id, name: String(o?.Name || o?.MethodType || o?.CarrierName || ''),
    type: String(o?.MethodType || ''), price: amount(o?.Price?.Price ?? o?.Price), currency: String(o?.Price?.CurrencyCode || '').toUpperCase(),
    days: amount(o?.EstBusinessDaysTilDelivery) })).filter(o => o.price != null && o.price >= 0 && o.currency);
  return options.find(o => /^standard$/i.test(o.type) || /^standard$/i.test(o.name)) || options.sort((a, b) => a.price - b.price)[0] || null;
}

export async function scanGootenComparisonRows({ rows = [], countryCode, keyOf = rowKey, fresh = false, deps = {} } = {}) {
  const api = { getGootenShippingOptions, ...deps };
  const result = new Map();
  if (!gootenConfigStatus().ready) {
    for (const row of rows) result.set(keyOf(row), quoteRecord({ provider: PROVIDER, status: 'not-configured', reason: 'GOOTEN_RECIPE_ID is not configured.' }));
    return result;
  }
  const country = String(countryCode || '').toUpperCase();
  let loaded;
  try { loaded = await loadGootenCatalog(country, { fresh, deps }); }
  catch (error) {
    for (const row of rows) result.set(keyOf(row), quoteRecord({ provider: PROVIDER, status: statusForError(error, 'catalog-scan-error'), reason: 'Gooten catalog could not be read: ' + (error?.message || error) }));
    return result;
  }
  const address = referenceAddress(country);
  await mapLimit(rows, 3, async row => {
    const key = keyOf(row);
    const target = parseDimensions(row?.size);
    const finish = finishFamily(row?.finish);
    const family = loaded.entries.filter(e => e.family === row?.productCode);
    const failures = loaded.failures.filter(e => e.family === row?.productCode);
    const sizes = catalogSizes(family);
    const productsChecked = loaded.products.filter(e => e.family === row?.productCode).map(e => productLabel(e.product));
    const unavailableProducts = loaded.unavailableProducts.filter(e => e.family === row?.productCode).map(e => productLabel(e.product));
    const scan = { availableSizes: sizes, productsChecked, unavailableProducts, catalogErrors: failures, scanIncomplete: failures.length > 0 };
    const failedReason = failures.length ? 'Gooten catalog check incomplete. ' + failures.map(e => e.product + ': ' + e.message).join(' | ') : '';
    const sized = family.filter(e => sameSize(e.size, target));
    let matches = FRAMED.has(row?.productCode) ? sized.filter(e => e.finish === finish) : sized;
    if (row?.productCode === 'C') {
      const imageWrap = matches.filter(e => /image|photo|mirror/i.test(e.wrap));
      if (imageWrap.length) matches = imageWrap;
    }
    if (!matches.length) {
      const detail = (productsChecked.length ? ' Checked: ' + productsChecked.join(', ') + '.' : '') +
        (unavailableProducts.length ? ' Catalog marks unavailable: ' + unavailableProducts.join(', ') + '.' : '');
      result.set(key, quoteRecord({ provider: PROVIDER,
        status: failures.length ? 'catalog-scan-error' : !family.length ? 'not-offered' : sized.length ? 'finish-no-match' : 'unsupported-size',
        reason: (failedReason || (!family.length
          ? `Gooten has no available ${PRODUCT_LABELS[row?.productCode] || row?.productCode} product in its ${country} catalog.`
          : sized.length ? `For ${row?.size}, Gooten lists frames ${[...new Set(sized.map(e => e.frame || e.finish))].join(', ')}.`
          : `No ${row?.size} variant in the Gooten ${country} catalog. Available sizes (inches): ${sizes.join(', ')}.`)) + detail,
        meta: scan }));
      return;
    }
    const candidates = [...new Map(matches.map(e => [e.variant.Sku, e])).values()];
    const quotes = await mapLimit(candidates, 2, async entry => {
      try {
        const price = entry.variant?.PartnerPriceInfo ?? entry.variant?.PriceInfo;
        const product = amount(price?.Price);
        const productCurrency = String(price?.CurrencyCode || '').toUpperCase();
        if (product == null || product <= 0 || !productCurrency) return { entry, status: 'price-unavailable', reason: `Gooten returned no price for ${entry.variant.Sku}.` };
        const cacheKey = `${entry.variant.Sku}|${country}`;
        let results = shippingCache.get(cacheKey);
        if (!results || Date.now() - results.at > CACHE_TTL_MS) {
          results = { at: Date.now(), value: await api.getGootenShippingOptions({ items: [{ SKU: entry.variant.Sku, Quantity: 1 }],
            postalCode: address.postalCode, countryCode: country, state: address.state }) };
          shippingCache.set(cacheKey, results);
        }
        const option = pickGootenOption(results.value, entry.variant.Sku);
        if (!option) {
          const returnedOtherSku = results.value.some(group => Array.isArray(group?.SKUs) && group.SKUs.length && !group.SKUs.includes(entry.variant.Sku));
          if (returnedOtherSku) {
            shippingCache.delete(cacheKey);
            return { entry, status: 'quote-error', reason: `Gooten returned shipping for a different SKU than ${entry.variant.Sku}.` };
          }
          return { entry, status: 'destination-unsupported', reason: `Gooten offered no shipping option to ${country} for ${entry.variant.Sku}.` };
        }
        const usd = await toUsd({ product, productCurrency, shipping: option.price, shippingCurrency: option.currency }, { rate: api.usdRate });
        return { entry, product, productCurrency, option, usd, status: usd.totalUsd != null ? 'available' : 'fx-unavailable' };
      } catch (error) {
        return { entry, status: statusForError(error, 'quote-error'), reason: error?.message || String(error) };
      }
    });
    const good = quotes.filter(q => q.status === 'available').sort((a, b) => a.usd.totalUsd - b.usd.totalUsd);
    const quoteErrors = quotes.filter(q => q.status !== 'available' && q.status !== 'destination-unsupported')
      .map(q => ({ sku: q.entry.variant.Sku, status: q.status, reason: q.reason || 'Price could not be verified.' }));
    const meta = { ...scan, quoteErrors, scanIncomplete: scan.scanIncomplete || quoteErrors.length > 0 };
    const best = good[0];
    if (!best) {
      const first = quotes.find(q => q.status !== 'available' && q.status !== 'destination-unsupported') || quotes[0] || {};
      result.set(key, quoteRecord({ provider: PROVIDER, status: failures.length ? 'catalog-scan-error' : first.status || 'price-unavailable',
        reason: [failedReason, first.reason || 'No complete Gooten price.'].filter(Boolean).join(' '), meta }));
      return;
    }
    result.set(key, quoteRecord({ provider: PROVIDER, eligible: true, status: 'available',
      totalUsd: best.usd.totalUsd, originalTotal: best.product + best.option.price,
      currency: best.productCurrency === best.option.currency ? best.productCurrency : 'mixed',
      productCost: best.usd.productUsd, shippingCost: best.usd.shippingUsd,
      reason: meta.scanIncomplete ? [failedReason, quoteErrors.length ? quoteErrors.length + ' matching SKU prices unverified.' : ''].filter(Boolean).join(' ') : '',
      basis: `Live Gooten partner price for ${best.entry.variant.Sku} in ${country} + "${best.option.name}" shipping to ${describeReferenceAddress(address)}.`,
      meta: { ...meta, productId: best.entry.product.Id, productName: best.entry.product.Name || '', sku: best.entry.variant.Sku,
        size: sizeLabel(best.entry.size), shape: shapeOf(best.entry.size), frameColor: best.entry.frame, wrap: best.entry.wrap,
        material: best.entry.product.Name || '', options: best.entry.options, shippingMethod: best.option.name, shipCarrierMethodId: best.option.id,
        deliveryDays: best.option.days != null ? { min: best.option.days, max: best.option.days, businessDays: true } : null,
        quotedTo: describeReferenceAddress(address), fx: best.usd.fx,
        alternatives: good.slice(1).map(q => ({ productName: q.entry.product.Name, sku: q.entry.variant.Sku, totalUsd: Math.round(q.usd.totalUsd * 100) / 100 })) } }));
  });
  return result;
}

export function clearGootenCaches() { catalogs.clear(); shippingCache.clear(); }
