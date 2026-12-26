import test from 'node:test';
import assert from 'node:assert/strict';
import { listGootenVariants } from '../src/gooten.mjs';
import { scanGootenComparisonRows, clearGootenCaches, pickGootenOption } from '../src/gooten-comparison.mjs';

const row = { productCode: 'FC', size: '40x60', finish: 'Black' };
const key = 'FC|40x60|black';
const variant = (sku, size, color, cost = 180) => ({
  Sku: sku,
  Options: [
    { Name: 'Canvas Size', Value: size },
    { Name: 'Frame Depth', Value: '1.25"' },
    { Name: 'Frame Color', Value: color }
  ],
  PriceInfo: { Price: cost + 10, CurrencyCode: 'USD' },
  PartnerPriceInfo: { Price: cost, CurrencyCode: 'USD' }
});
const products = [
  { Id: 120, Name: 'Framed Canvas Wraps' },
  { Id: 700, Name: 'Framed Traditional Stretched Canvas' },
  { Id: 701, Name: 'Canvas Gallery', UId: 'Framed Canvas' },
  { Id: 702, Name: 'Canvas Tote Bags' }
];
const small = Array.from({ length: 50 }, (_, i) => variant('small-' + i, '24x36', 'Black'));
const big = variant('large-black', '60" x 40" (Horizontal)', 'Black', 148);
const excluded = variant('large-white', '40x60', 'White', 10);
const wrap = variant('wrap', '40x60', 'Black', 12);
const rate = (sku, price = 70) => [{ SKUs: [sku], ShipOptions: [
  { Id: 1, Name: 'Standard', Price: { Price: price, CurrencyCode: 'USD' } }
] }];
async function withRecipe(fn) {
  const old = process.env.GOOTEN_RECIPE_ID;
  process.env.GOOTEN_RECIPE_ID = 'fake-test-recipe';
  clearGootenCaches();
  try { await fn(); }
  finally {
    clearGootenCaches();
    if (old === undefined) delete process.env.GOOTEN_RECIPE_ID;
    else process.env.GOOTEN_RECIPE_ID = old;
  }
}

test('reads beyond a full first page, including APIs that number their first page 0 or 1', async () => withRecipe(async () => {
  for (const start of [0, 1]) {
    const calls = [];
    const result = await listGootenVariants(700, { fetchImpl: async url => {
      const u = new URL(url);
      const page = Number(u.searchParams.get('page') ?? start);
      calls.push(page);
      assert.equal(u.searchParams.get('all'), 'true');
      if (u.searchParams.has('page')) assert.equal(u.searchParams.get('pageSize'), '50');
      else assert.equal(u.searchParams.has('pageSize'), false);
      return Response.json({ TotalCount: 51, ProductVariants: page === start ? small : page === start + 1 ? [big] : [] });
    } });
    assert.equal(result.length, 51);
    assert.equal(result.at(-1).Sku, big.Sku);
    assert.ok(calls.includes(start + 1));
  }
}));

test('a lookup gets the 40x60 black frame on a later page, selects partner pricing, and quotes its actual SKU', async () => withRecipe(async () => {
  const quoted = [];
  const deps = {
    listGootenProducts: async () => products,
    listGootenVariants: (id, options) => listGootenVariants(id, { ...options, fetchImpl: async url => {
      const u = new URL(url);
      const page = Number(u.searchParams.get('page') ?? 1);
      if (id === 702) assert.fail('non-wall-art product should be skipped');
      const vs = id === 700 ? page === 1 ? small : [big, excluded]
        : id === 701 ? [wrap] : [variant('small-wrap', '30x40', 'Black')];
      return Response.json({ ProductVariants: vs, ...(id === 700 ? { TotalCount: 52 } : {}) });
    } }),
    getGootenShippingOptions: async ({ items }) => {
      const sku = items[0].SKU; quoted.push(sku);
      return rate(sku, sku === 'wrap' ? 400 : 70);
    }
  };
  const result = (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  assert.equal(result.status, 'available');
  assert.equal(result.meta.sku, 'large-black');
  assert.equal(result.productCost, 148);
  assert.equal(result.totalUsd, 218);
  assert.ok(quoted.includes('large-black'));
  assert.ok(quoted.includes('wrap'), 'the product UID also identifies its framed family');
  assert.ok(!quoted.includes(excluded.Sku), 'a white frame is not a black frame');
}));

test('checks all exact SKUs, including variants sharing a single product ID', async () => withRecipe(async () => {
  const matches = Array.from({ length: 6 }, (_, i) => variant('match-' + i, '40x60', 'Black', 200 - 10 * i));
  const calls = [];
  const deps = {
    listGootenProducts: async () => [{ Id: 120, Name: 'Framed Canvas Wraps' }],
    listGootenVariants: async () => matches,
    getGootenShippingOptions: async ({ items }) => { calls.push(items[0].SKU); return rate(items[0].SKU); }
  };
  const result = (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  assert.equal(calls.length, 6);
  assert.equal(result.meta.sku, 'match-5');
  assert.equal(result.totalUsd, 220);
}));

test('failed framed catalog fetches remain incomplete and a next lookup retries', async () => withRecipe(async () => {
  let failed = true, attempted = 0;
  const deps = {
    listGootenProducts: async () => products.slice(0, 2),
    listGootenVariants: async id => {
      if (id === 120) return [variant('smaller', '30x40', 'Black')];
      attempted++;
      if (failed) throw Error('temporary API failure');
      return [big];
    },
    getGootenShippingOptions: async ({ items }) => rate(items[0].SKU)
  };
  const scan = async () => (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  const first = await scan();
  assert.equal(first.status, 'catalog-scan-error');
  assert.match(first.reason, /Traditional.*temporary API failure/);
  failed = false;
  assert.equal((await scan()).meta.sku, big.Sku);
  assert.equal(attempted, 2);
  await scan();
  assert.equal(attempted, 2, 'complete catalogs may be cached');
}));

test('complete negatives report the entire size list and explain an explicitly unavailable family', async () => withRecipe(async () => {
  const v = Array.from({ length: 16 }, (_, i) => variant('v' + i, (8 + i) + 'x30', 'Black'));
  const deps = {
    listGootenProducts: async () => [products[0], { ...products[1], HasAvailableProductVariants: false }],
    listGootenVariants: async () => v
  };
  const result = (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  assert.equal(result.status, 'unsupported-size');
  assert.equal(result.meta.availableSizes.length, 16);
  assert.match(result.reason, /23x30/);
  assert.match(result.reason, /Traditional Stretched Canvas/);
}));

test('shipping from another SKU cannot supply the missing shipping cost', () => {
  assert.equal(pickGootenOption(rate('different-sku'), big.Sku), null);
});

test('a repeating full page is an incomplete API response, never a complete catalog', async () => withRecipe(async () => {
  let calls = 0;
  await assert.rejects(listGootenVariants(700, { fetchImpl: async () => {
    calls++;
    return Response.json({ ProductVariants: small, HasMore: true });
  } }), /repeated a SKU page/);
  assert.equal(calls, 3);
}));

test('a priced match with a failed alternative remains explicitly provisional', async () => withRecipe(async () => {
  const deps = {
    listGootenProducts: async () => products.slice(0, 2),
    listGootenVariants: async id => {
      if (id === 120) throw Error('unavailable');
      return [big];
    },
    getGootenShippingOptions: async ({ items }) => rate(items[0].SKU)
  };
  const result = (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  assert.equal(result.eligible, true);
  assert.equal(result.totalUsd, 218);
  assert.equal(result.meta.scanIncomplete, true);
  assert.match(result.reason, /incomplete/);
  const { mergeSupplierComparisonRows } = await import('../src/supplier-comparison.mjs');
  const [comparison] = mergeSupplierComparisonRows({
    prodigiRows: [{ ...row, countryCode: 'US' }],
    gootenRows: new Map([[key, result]])
  });
  assert.ok(comparison.missingProviders.includes('Gooten'));
  assert.equal(comparison.winnerIsOverallCheapest, false);
}));

test('startup coverage reports the actual framed product families, all sizes, and failed checks', async () => withRecipe(async () => {
  const { loadGootenCatalog, describeGootenFramedCatalog } = await import('../src/gooten-comparison.mjs');
  const loaded = await loadGootenCatalog('US', { deps: {
    listGootenProducts: async () => [products[0], { ...products[1], HasAvailableProductVariants: false }],
    listGootenVariants: async () => [variant('small', '30x40', 'Black'), variant('other', '24x36', 'Black')]
  } });
  const message = describeGootenFramedCatalog(loaded);
  assert.match(message, /families: Framed Canvas Wraps/);
  assert.match(message, /unavailable: Framed Traditional Stretched Canvas/);
  assert.match(message, /failed checks: 0/);
  assert.match(message, /24x36, 30x40/);
}));

test('a valid earlier page survives a later failed page as a provisional quote', async () => withRecipe(async () => {
  const deps = {
    listGootenProducts: async () => [products[1]],
    listGootenVariants: (id, options) => listGootenVariants(id, { ...options, fetchImpl: async url => {
      const page = Number(new URL(url).searchParams.get('page') ?? 1);
      return page === 1 ? Response.json({ ProductVariants: [big, ...small.slice(1)], TotalCount: 51 })
        : Response.json({ message: 'page unavailable' }, { status: 400 });
    } }),
    getGootenShippingOptions: async ({ items }) => rate(items[0].SKU)
  };
  const result = (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  assert.equal(result.totalUsd, 218);
  assert.equal(result.meta.scanIncomplete, true);
  assert.match(result.reason, /page unavailable/);
}));

test('the working all-variants query succeeds without unsupported pagination or provisional status', async () => withRecipe(async () => {
  const calls = [];
  const deps = {
    listGootenProducts: async () => [products[1]],
    listGootenVariants: (id, options) => listGootenVariants(id, { ...options, fetchImpl: async url => {
      const q = new URL(url).searchParams;
      calls.push(q.get('pageSize'));
      assert.equal(q.get('all'), 'true');
      return q.has('pageSize') ? Response.json({ message: 'pagination refused' }, { status: 400 })
        : Response.json({ ProductVariants: [big] });
    } }),
    getGootenShippingOptions: async ({ items }) => rate(items[0].SKU)
  };
  const result = (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  assert.deepEqual(calls, [null]);
  assert.equal(result.totalUsd, 218);
  assert.equal(result.meta.scanIncomplete, false);
}));

test('malformed variants cannot discard valid variants on the same page', async () => withRecipe(async () => {
  await assert.rejects(listGootenVariants(700, { fetchImpl: async () =>
    Response.json({ ProductVariants: [big, { Sku: null }] })
  }), error => {
    assert.match(error.message, /entries without a SKU/);
    assert.equal(error.partialVariants[0].Sku, big.Sku);
    return true;
  });
}));

test('the live catalog contract returns all 16 regular framed sizes and a definitive unsupported-size result for 40x60', async () => withRecipe(async () => {
  const sizes = ['8x10','11x14','12x12','12x16','12x18','16x16','16x20','16x24','18x24','20x20','20x24','24x24','24x30','24x36','30x30','30x40'];
  const variants = sizes.flatMap(size => ['Black', 'White', 'Walnut'].map(color => variant(size + color, size, color)));
  let calls = 0;
  const deps = {
    listGootenProducts: async () => [products[0]],
    listGootenVariants: (id, options) => listGootenVariants(id, { ...options, fetchImpl: async url => {
      calls++;
      const q = new URL(url).searchParams;
      return q.has('pageSize') || q.has('page') ? Response.json({ message: 'VALIDATION_ERROR' }, { status: 400 })
        : Response.json({ ProductVariants: variants });
    } })
  };
  const result = (await scanGootenComparisonRows({ rows: [row], countryCode: 'US', deps })).get(key);
  assert.equal(calls, 1);
  assert.equal(result.status, 'unsupported-size');
  assert.equal(result.meta.scanIncomplete, false);
  assert.deepEqual(result.meta.availableSizes, sizes);
  assert.match(result.reason, /30x40/);
  assert.doesNotMatch(result.reason, /VALIDATION_ERROR/);
}));

test('a large unpaginated catalog is not capped at 50 variants', async () => withRecipe(async () => {
  const variants = [...small, ...small.map(v => ({ ...v, Sku: v.Sku + '-second' })), big];
  const result = await listGootenVariants(700, { fetchImpl: async url => {
    const q = new URL(url).searchParams;
    assert.equal(q.has('page'), false);
    assert.equal(q.has('pageSize'), false);
    return Response.json({ ProductVariants: variants });
  } });
  assert.equal(result.length, 101);
  assert.equal(result.at(-1).Sku, big.Sku);
}));

test('an explicitly truncated catalog still cannot become a definitive unsupported size', async () => withRecipe(async () => {
  await assert.rejects(listGootenVariants(700, { fetchImpl: async url => {
    const q = new URL(url).searchParams;
    return q.has('page') ? Response.json({ message: 'VALIDATION_ERROR' }, { status: 400 })
      : Response.json({ ProductVariants: small, TotalCount: 51 });
  }}), error => {
    assert.match(error.message, /VALIDATION_ERROR/);
    assert.equal(error.partialVariants.length, 50);
    return true;
  });
}));
