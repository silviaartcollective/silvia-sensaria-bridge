import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { lookupCustomSize, forgetRecentCustomQuotes } from '../src/custom-size-lookup.mjs';
import { renderCustomSizeLookupPage } from '../src/custom-size-page.mjs';
import { scanPrintifyComparisonRows, invalidatePrintifyCatalogCache } from '../src/printify-comparison.mjs';
import { buildPrintifyCostsForRequest } from '../src/printify-cost-builder.mjs';
import { resetPrintifyCostLibraryCache } from '../src/printify-cost-store.mjs';

const request = { productCode: 'FC', width: 40, height: 60, frame: 'Black', countryCode: 'US' };
const row = { productCode: 'FC', size: '40x60', finish: 'Black' };
const product = { id: 944, title: 'Matte Canvas, Framed, Multi-Color' };
const variants = [
  { id: 1, options: { size: '24" x 36"', color: 'Black' } },
  { id: 2, options: { size: '60″ × 40″ (Horizontal)', color: 'Black' } },
  { id: 3, options: { size: '40" x 60"', color: 'White' } }
];
const route = (code, amount, variantId = 2, currency = 'USD') => ({
  attributes: { shippingType: 'standard', country: { code }, variantId,
    shippingCost: { firstItem: { amount, currency }, additionalItems: { amount: 1, currency } } }
});
const standard = { data: [route('REST_OF_THE_WORLD', 20000), route('US', 1, 3), route('US', 7500)] };
const original = { ...process.env };
beforeEach(() => {
  invalidatePrintifyCatalogCache();
  resetPrintifyCostLibraryCache();
  forgetRecentCustomQuotes();
  Object.assign(process.env, { PRINTIFY_API_TOKEN: 'fake', PRINTIFY_API_URL: 'https://example.invalid/v1',
    PRINTIFY_SHOP_ID: '123', R2_ACCOUNT_ID: 'test', R2_ACCESS_KEY_ID: 'test',
    R2_SECRET_ACCESS_KEY: 'test', R2_BUCKET_NAME: 'test' });
});
afterEach(() => { process.env = { ...original }; });

// Use the actual catalog, pricing, storage and browser code with in-memory HTTP and S3.
function shop(t, options = {}) {
  const calls = [], drafts = [];
  let saved = { variants: {} };
  t.mock.method(S3Client.prototype, 'send', async command => {
    assert.equal(command.input.Key, 'pricing/printify-costs-123.json');
    if (command instanceof GetObjectCommand) {
      return { Body: { transformToByteArray: async () => Buffer.from(JSON.stringify(saved)) } };
    }
    assert.ok(command instanceof PutObjectCommand);
    saved = JSON.parse(command.input.Body);
    return {};
  });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const { origin, pathname } = new URL(url);
    if (origin !== 'https://example.invalid') throw Error('Other supplier offline in test');
    const method = init.method;
    calls.push(method + ' ' + pathname);
    if (pathname === '/v1/catalog/blueprints.json') return Response.json(options.blueprints || [
      product, { id: 111, title: 'Stretched Canvas' }, { id: 222, title: 'Poster' }
    ]);
    if (pathname.endsWith('/print_providers.json')) return Response.json([{ id: 22, title: 'Jondo' }]);
    if (pathname.endsWith('/variants.json')) return options.variantResponse?.() ||
      Response.json({ variants: options.variants || variants });
    if (pathname.endsWith('/shipping/standard.json')) return options.rate?.() || Response.json(standard);
    if (pathname.endsWith('/shipping.json')) return options.legacy?.() || new Response('', { status: 503 });
    if (pathname === '/v1/shops/123/products.json' && method === 'GET') {
      return Response.json({ data: options.products || [] });
    }
    if (pathname === '/v1/shops/123/products.json' && method === 'POST') {
      const failed = options.rejectDraft?.();
      if (failed) return failed;
      drafts.push(JSON.parse(init.body));
      // A different size gets priced before the requested size.
      return Response.json({ id: 'tmp', variants: [{ id: 1, cost: 4000 }, { id: 2, cost: 0 }] });
    }
    if (pathname === '/v1/shops/123/products/tmp.json' && method === 'GET') {
      return Response.json({ id: 'tmp', variants: [{ id: 1, cost: 4000 }, { id: 2, cost: 12560 }] });
    }
    if (pathname === '/v1/shops/123/products/tmp.json' && method === 'DELETE') {
      return new Response(null, { status: options.deleteStatus || 204 });
    }
    throw Error('Unexpected ' + method + ' ' + pathname);
  });
  return { calls, drafts, saved: () => saved };
}

async function scan(countryCode = 'US', target = row) {
  const results = await scanPrintifyComparisonRows({ rows: [target], countryCode });
  return [...results.values()][0];
}

function page() {
  const elements = {}, responses = [], requests = [];
  const document = { getElementById(id) {
    return elements[id] ??= { style: {}, classList: { add() {}, remove() {} },
      addEventListener(type, callback) { this[type] = callback; } };
  } };
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    const result = url === '/api/custom-size/lookup' ? await lookupCustomSize(body)
      : url === '/api/printify/pricing-library/build' ? await buildPrintifyCostsForRequest(body)
      : assert.fail(url);
    responses.push(result);
    return Response.json(result);
  };
  const script = renderCustomSizeLookupPage().split('<script>')[1].split('</script>')[0];
  vm.runInNewContext(script, { document, fetch, AbortSignal });
  for (const [key, value] of Object.entries({ country: 'US', product: 'FC', width: '40', height: '60',
    frame: 'Black', 'shipping-mode': 'auto' })) elements[key].value = value;
  return { elements, responses, requests, search: () => elements.lookup.click() };
}

test('Find best option gets the requested price, deletes the private product and refreshes only Printify', async t => {
  const { calls, drafts, saved } = shop(t);
  const { search, responses, requests, elements } = page();
  await search();
  assert.equal(responses[0].suppliers.printify.status, 'checking');
  const first = responses[1].suppliers.printify;
  assert.equal(first.status, 'available-no-live-cost');
  assert.equal(first.eligible, false);
  assert.equal(first.shippingCost, 75);
  assert.equal(responses[1].partial, true);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].visible, false);
  assert.equal(drafts[0].blueprint_id, 944);
  assert.equal(drafts[0].print_provider_id, 22);
  assert.ok(drafts[0].variants.some(v => v.id === 2));
  assert.equal(saved().variants['944|22|2'].costCents, 12560);
  assert.equal(responses[2].created[0].temporaryDraftDeleted, true);
  assert.deepEqual(requests[3].refreshOnly, ['printify']);
  const result = responses[3].suppliers.printify;
  assert.equal(result.status, 'available');
  assert.equal(result.totalUsd, 200.60);
  assert.equal(result.meta.variantId, 2);
  assert.equal(result.meta.printProvider, 'Jondo');
  assert.equal(result.meta.offers.length, 1);
  assert.ok(responses[3].ranking.some(r => r.provider === 'Printify'));
  assert.match(elements.rows.innerHTML, /Jondo/);
  assert.match(elements.status.textContent, /Comparison complete/);
  await search();
  assert.deepEqual(calls.filter(c => !c.startsWith('GET ')), [
    'POST /v1/shops/123/products.json', 'DELETE /v1/shops/123/products/tmp.json'
  ]);
  assert.equal(calls.filter(c => c.endsWith('/blueprints.json')).length, 1);
  assert.equal(calls.filter(c => c.endsWith('/variants.json')).length, 1);
  assert.equal(calls.filter(c => c.includes('/shipping')).length, 1);
  assert.ok(!calls.some(c => /\/(111|222)\//.test(c)));
});

test('a shipping failure keeps the size visible, blocks ranking and draft creation, then retries', async t => {
  let failed = true;
  const { drafts } = shop(t, { rate: () => failed ? new Response('', { status: 503 }) : null });
  const data = await lookupCustomSize(request);
  const result = data.suppliers.printify;
  assert.equal(result.status, 'shipping-error');
  assert.equal(result.meta.scan.exactSizeMatches, 1);
  assert.equal(result.meta.scan.omittedForCountry, 0);
  assert.equal(result.meta.scan.omittedExamples[0].printProvider, 'Jondo');
  assert.ok(data.incompleteProviders.includes('printify'));
  assert.equal(result.eligible, false);
  assert.equal(result.meta.offers.length, 0);
  failed = false;
  assert.equal((await scan()).shippingCost, 75);
  assert.equal(drafts.length, 0);
});

test('failed variant searches are retried and never cached as an empty catalog', async t => {
  let attempt = 0;
  shop(t, { variantResponse: () => ++attempt === 1 ? new Response('', { status: 429 }) : null });
  assert.equal((await scan()).status, 'rate-limited');
  assert.equal((await scan()).meta.scan.exactSizeMatches, 1);
});

test('separate requests share catalog reads, match the right finish and only fetch relevant rates', async t => {
  const { calls } = shop(t, { blueprints: [{ id: 944, title: 'Canvas Gallery Wraps, Horizontal Frame' }],
    variants: [...variants, { id: 4, options: { size: '40 x 60 cm', color: 'Black' } }] });
  const [missing, us, ca] = await Promise.all([scan('US', { ...row, finish: 'Gold' }), scan(), scan('CA')]);
  assert.equal(missing.status, 'catalog-no-match');
  assert.equal(us.meta.scan.exactSizeMatches, 1);
  assert.equal(us.shippingCost, 75);
  assert.equal(ca.shippingCost, 200);
  assert.equal(calls.filter(c => c.includes('/shipping')).length, 1);
  assert.equal(calls.filter(c => c.endsWith('/variants.json')).length, 1);
});

test('no matching size or frame means no rate request and no temporary product', async t => {
  const { calls } = shop(t);
  assert.equal((await scan('US', { ...row, size: '32x48' })).status, 'catalog-no-match');
  assert.ok(!calls.some(c => c.includes('/shipping') || c.startsWith('POST ')));
});

test('v1 fallback on unavailable standard endpoint preserves exact variant, destination and shop cost', async t => {
  shop(t, { rate: () => new Response('', { status: 404 }),
    legacy: () => Response.json({ profiles: [{ variant_ids: [2], countries: ['US'],
      first_item: { cost: 4499, currency: 'USD' } }] }),
    products: [{ blueprint_id: 944, print_provider_id: 22, variants: [{ id: 2, cost: 12300 }] }] });
  assert.equal((await scan()).totalUsd, 167.99);
  assert.equal((await scan('CA')).status, 'not-available-for-route');
});

test('a non-USD or missing shipping price never becomes a free or fallback quote', async t => {
  shop(t, { rate: () => Response.json({ data: [route('REST_OF_THE_WORLD', 50), route('US', null),
    route('CA', 100, 2, 'CAD')] }) });
  for (const country of ['US', 'CA']) {
    const result = await scan(country);
    assert.equal(result.eligible, false);
    assert.equal(result.status, 'shipping-error');
    assert.equal(result.meta.offers.length, 0);
  }
});

test('retrying a failed draft on the same page can recover without another catalog crawl', async t => {
  let rejected = true;
  const { calls, drafts } = shop(t, { rejectDraft: () => rejected ? new Response('', { status: 403 }) : null });
  const { elements, search } = page();
  await search();
  assert.equal(drafts.length, 0);
  assert.match(elements['printify-library-status'].textContent, /403/);
  assert.match(elements.status.textContent, /Partial comparison/);
  rejected = false;
  await search();
  assert.equal(drafts.length, 1);
  assert.equal(calls.filter(c => c.endsWith('/blueprints.json')).length, 1);
  assert.match(elements.status.textContent, /Comparison complete/);
  assert.equal(elements['printify-library-card'].style.display, 'none');
});

test('a cleanup warning remains visible even after refreshing a successful quote', async t => {
  shop(t, { deleteStatus: 500 });
  const { elements, search } = page();
  await search();
  assert.equal(elements['printify-library-card'].style.display, 'block');
  assert.match(elements['printify-library-status'].textContent, /tmp.*could not be deleted/);
  assert.match(elements.status.textContent, /warning/);
});

test('the shop price is used for the matching provider only, and zero production needs a draft', async t => {
  shop(t, { products: [
    { blueprint_id: 944, print_provider_id: 23, variants: [{ id: 2, cost: 100 }] },
    { blueprint_id: 944, print_provider_id: 22, variants: [{ id: 2, cost: 0 }] }
  ] });
  const quote = await scan();
  assert.equal(quote.eligible, false);
  assert.equal(quote.status, 'available-no-live-cost');
  assert.equal(quote.meta.offers[0].productionUsd, null);
});

test('canvas and poster searches stay separate and use the correct row keys', async t => {
  const { calls } = shop(t, { blueprints: [
    product, { id: 111, title: 'Unframed Canvas' }, { id: 222, title: 'Matte Poster' },
    { id: 333, title: 'Canvas Tote Bag' }
  ] });
  const rows = ['P', 'C'].map(productCode => ({ productCode, size: '60x40', finish: '—' }));
  const result = await scanPrintifyComparisonRows({ rows, countryCode: 'US' });
  assert.equal(result.get('P|40x60|none').meta.blueprintId, 222);
  assert.equal(result.get('C|40x60|none').meta.blueprintId, 111);
  assert.ok(!calls.some(call => /\/(944|333)\//.test(call)));
});
