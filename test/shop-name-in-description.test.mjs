import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listingDescription, plainSectionLink, repairShopText, withSectionLink, boldTitle } from '../src/listing-templates.mjs';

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

test('a missing or foreign section link is filled in from the listing\'s own section', () => {
  const link = id => 'https://www.etsy.com/shop/X?section_id=' + id, section = { title: 'Abstract', url: link(60), known: ['60', '61'] };
  const head = bold('MORE ART FROM ' + OWN + ' ART COLLECTIVE'), rest = '\n\nView the full shop:\nhttps://www.etsy.com/shop/X\n\nEnd', good = 'Intro\n\n' + head + '\n' + boldTitle('Abstract') + '\n' + link(60) + rest;
  for (const gap of ['\n\n', '\nAbstract', '\n' + link(99), '\nOld name\n' + link(99), '']) assert.equal(repairShopText('Intro\n\n' + head + gap + rest, section).after, good, JSON.stringify(gap));
  // Its own link, or one to another of this shop's sections, stays; so does text someone wrote there, and a listing in no section.
  assert.equal(repairShopText(good, section), null);
  assert.equal(repairShopText(good.replace('=60', '=61'), section), null);
  assert.equal(repairShopText('Intro\n\n' + head + '\nSee the whole collection, updated weekly with new pieces for every room' + rest, section), null);
  assert.equal(repairShopText('Intro\n\n' + head + rest, null), null);
  assert.equal(repairShopText('No heading here', section), null);
  // The heading with nothing under it, then the shop link at once.
  assert.equal(withSectionLink(head + '\nView the full shop:\nhttps://www.etsy.com/shop/X', section), head + '\nView the full shop:\nhttps://www.etsy.com/shop/X');
  const other = OTHER[0] + OTHER.slice(1).toLowerCase(), own = OWN[0] + OWN.slice(1).toLowerCase();
  assert.equal(repairShopText('By ' + other + ' Art Collective.').after, 'By ' + own + ' Art Collective.');
});
test('a new description gets its section even when the saved template has no place for it', () => {
  const text = listingDescription({ description_template: '{{SHORT_SEO_DESCRIPTION}}\n\nMORE ART FROM ' + OTHER + ' ART COLLECTIVE\nOld\nhttps://www.etsy.com/shop/Y?section_id=5\n\nEnd' }, builtIn, { seoDescription: 'Hi', shopSectionName: 'Abstract', shopSectionUrl: 'https://www.etsy.com/shop/X?section_id=60' });
  assert.ok(text.startsWith('Hi\n\nMORE ART FROM ' + OWN + ' ART COLLECTIVE\n' + boldTitle('Abstract') + '\nhttps://www.etsy.com/shop/X?section_id=60\n\nEnd'), text);
});

test('the section name is in bold letters, also where the link was already right', () => {
  assert.equal(boldTitle('View & Vintage 24'), '𝗩𝗶𝗲𝘄 & 𝗩𝗶𝗻𝘁𝗮𝗴𝗲 𝟮𝟰');
  assert.equal(boldTitle(boldTitle('Abstract')), boldTitle('Abstract'));
  const link = 'https://www.etsy.com/shop/X?section_id=60', head = bold('MORE ART FROM ' + OWN + ' ART COLLECTIVE'), section = { title: 'Abstract &amp; Modern', url: link, known: ['60'] };
  const good = head + '\n' + boldTitle('Abstract & Modern') + '\n' + link + '\n\nEnd';
  assert.equal(repairShopText(head + '\nAbstract & Modern\n' + link + '\n\nEnd', section).after, good);
  assert.equal(repairShopText(head + '\n\nEnd', section).after, good);
  assert.equal(repairShopText(good, section), null);
  assert.ok(listingDescription(null, builtIn, { shopSectionName: 'Abstract', shopSectionUrl: link }).includes('\n' + boldTitle('Abstract') + '\n' + link + '\n'));
});
