import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listingDescription, plainSectionLink, repairShopText } from '../src/listing-templates.mjs';

const OWN = 'SILVIA', OTHER = 'JAPANDI';
const builtIn = JSON.parse(readFileSync(new URL('../config/listing-defaults.json', import.meta.url), 'utf8')).descriptionTemplate;
const bold = text => text.replace(/[A-Z]/g, c => String.fromCodePoint(0x1D400 + c.charCodeAt(0) - 65));

test('a new description names this shop, in full, with its own link', () => {
  const text = listingDescription(null, builtIn, { shopSectionName: 'Abstract', shopSectionUrl: 'https://www.etsy.com/shop/X?ref=dashboard-header&section_id=60115367' });
  const plain = text.normalize('NFKC');
  assert.match(plain, new RegExp('MORE ART FROM ' + OWN + ' ART COLLECTIVE\\n'));
  assert.doesNotMatch(plain, new RegExp(OTHER, 'i'));
  assert.match(plain, new RegExp('https://www\\.etsy\\.com/shop/' + OWN + 'ArtCollective\\n', 'i'));
  assert.ok(text.includes('https://www.etsy.com/shop/X?section_id=60115367\n'));
});

test('a saved template with the other shop\'s name is corrected', () => {
  for (const style of [t => t, bold])
    assert.ok(listingDescription({ description_template: style('MORE ART FROM ' + OTHER + ' ART COLLECTIVE') }, builtIn).startsWith(style('MORE ART FROM ' + OWN + ' ART COLLECTIVE')));
});

test('only Etsy section links are shortened', () => {
  assert.equal(plainSectionLink('https://www.etsy.com/shop/X?section_id=5'), 'https://www.etsy.com/shop/X?section_id=5');
  assert.equal(plainSectionLink('https://www.etsy.com/shop/X'), 'https://www.etsy.com/shop/X');
  assert.equal(plainSectionLink('https://other.example/?a=1&section_id=5'), 'https://other.example/?a=1&section_id=5');
  assert.equal(plainSectionLink(''), '');
});

test('existing descriptions: wrong shop, missing E and broken links are repaired, nothing else', () => {
  const good = 'Intro "quoted" & more\n\n' + bold('EXPLORE MORE FROM ' + OWN + ' ART COLLECTIVE') + '\nAbstract\nhttps://www.etsy.com/shop/X?section_id=60\n\nEnd';
  assert.equal(repairShopText(good), null);
  for (const [heading, link] of [[OWN + ' ART COLLECTIV', '?ref=dashboard-header&section_id=60'], [OTHER + ' ART COLLECTIVE', '?ref=dashboard-header§ion_id=60'], [OTHER + ' ART COLLECTIV', '?section_id=60']])
    assert.equal(repairShopText(good.replace(bold(OWN + ' ART COLLECTIVE'), bold(heading)).replace('?section_id=60', link)).after, good);
  // As Etsy's API sends it: escaping alone is not a change, and is not written back.
  assert.equal(repairShopText(good.replace('&', '&amp;').replaceAll('"', '&quot;')), null);
  assert.equal(repairShopText('MORE ART FROM ' + OTHER + ' ART COLLECTIVE').after, 'MORE ART FROM ' + OWN + ' ART COLLECTIVE');
});
