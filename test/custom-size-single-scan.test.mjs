import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Find best option runs the full comparison once; missing Printify prices are captured automatically, then only Printify is checked again', () => {
  const page = readFileSync(new URL('../src/custom-size-page.mjs', import.meta.url), 'utf8');
  const click = page.slice(page.indexOf("button.addEventListener('click'"), page.indexOf('function currentBody(){'));
  assert.equal((click.match(/runLookup\(\)/g) || []).length, 1);
  assert.match(click, /await capturePrintifyPrices\(\)/);
  assert.match(click, /refreshOnly:\['printify'\]/);
  assert.match(click, /if\(looking\)return;/);
  assert.doesNotMatch(page, /if\(await capturePrintifyPrices\(\)\)await runLookup\(\);/);
});

test('a refresh of one provider reuses the other providers\' quotes from the comparison just made', async () => {
  const lookup = readFileSync(new URL('../src/custom-size-lookup.mjs', import.meta.url), 'utf8');
  assert.match(lookup, /reuse && !refreshOnly\.includes\(key\) && reuse\[key\] \? reuse\[key\] : boundedCustomProvider\(key, fn\)/);
  // Printify's saved prices are read as they are now, not from the hours-long catalog cache.
  const printify = readFileSync(new URL('../src/printify-comparison.mjs', import.meta.url), 'utf8');
  assert.match(printify, /const latestLibrary = await loadPrintifyCostLibrary\(\)\.catch\(\(\) => null\);/);
});
