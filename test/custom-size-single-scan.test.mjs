import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Find best option runs the comparison once: missing Printify prices are captured only when asked', () => {
  const page = readFileSync(new URL('../src/custom-size-page.mjs', import.meta.url), 'utf8');
  const click = page.slice(page.indexOf("button.addEventListener('click'"), page.indexOf('async function runLookup(){'));
  assert.equal((click.match(/runLookup\(\)/g) || []).length, 1);
  assert.doesNotMatch(click, /capturePrintifyPrices/);
  assert.match(click, /if\(looking\)return;/);
  // The Printify card's own button still captures, then refreshes once.
  assert.match(page, /if\(await capturePrintifyPrices\(\)\)await runLookup\(\);/);
  assert.doesNotMatch(page, /captured automatically after the comparison/);
});
