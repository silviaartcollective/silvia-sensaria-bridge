import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listingDescription, plainSectionLink } from '../src/listing-templates.mjs';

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
