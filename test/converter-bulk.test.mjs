import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { photoTable, artworkShape, matchScore, rankMatches, judgeMatch, PHOTO_SIDE } from '../src/artwork-match.mjs';
import { renderListingConverterPage } from '../src/listing-converter-page.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
let seed = 7; const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const COLOURS = ['#d8cbb4', '#6b7350', '#2b2a26', '#efe7d8', '#a89a7d', '#8a8f6d'], pick = () => COLOURS[Math.floor(random() * 6)];
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);
// Abstracts in one palette, so colour alone cannot tell them apart.
const artwork = () => sharp(svg(450, 600, `<rect width="100%" height="100%" fill="${pick()}"/>` + Array.from({ length: 7 }, () => `<ellipse cx="${random() * 450}" cy="${random() * 600}" rx="${54 + random() * 180}" ry="${60 + random() * 210}" fill="${pick()}"/>`).join(''))).png().toBuffer();
const small = async buffer => { const { data, info } = await sharp(buffer).resize(PHOTO_SIDE, PHOTO_SIDE, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height }; };
async function room(picture) {
  const h = Math.round(170 + random() * 180), w = Math.round(h * 0.75), left = Math.round(20 + random() * (560 - w)), top = Math.round(10 + random() * (430 - h));
  const hung = await sharp(picture).resize(w, h, { fit: 'fill' }).linear([0.85, 0.8, 0.72], [18, 14, 8]).png().toBuffer();
  return sharp(svg(600, 480, `<rect width="100%" height="100%" fill="#e6dfd2"/><rect y="375" width="100%" height="105" fill="#a58a68"/><rect x="${left - 5}" y="${top - 5}" width="${w + 10}" height="${h + 10}" fill="#4a3a2a"/>`)).composite([{ input: hung, left, top }]).jpeg({ quality: 75 }).toBuffer();
}

test('each artwork finds the photo it hangs in; one that hangs nowhere is never "likely"', async () => {
  const shapes = [], photos = [];
  for (let i = 0; i < 8; i++) { const picture = await artwork(); shapes.push(artworkShape(await small(picture))); photos.push(photoTable(await small(await room(picture)))); }
  const rank = shape => rankMatches(Object.fromEntries(photos.map((photo, id) => [id, matchScore(shape, photo)])));
  shapes.forEach((shape, id) => { const result = rank(shape); assert.equal(result.ranked[0].listingId, id); });
  for (let i = 0; i < 4; i++) assert.equal(rank(artworkShape(await small(await artwork()))).likely, false);
  const blank = artworkShape(await small(await sharp(svg(300, 400, '<rect width="100%" height="100%" fill="#ddd"/>')).png().toBuffer()));
  assert.equal(matchScore(blank, photos[0]), 0, 'a blank picture matches nothing');
});

test('two listings that look the same are not called likely', () => {
  assert.equal(rankMatches({ 1: 0.97, 2: 0.96 }).likely, false);
  assert.equal(rankMatches({ 1: 0.97, 2: 0.7 }).likely, true);
  assert.deepEqual(rankMatches({ 1: 0.4 }), { ranked: [], likely: false });
});

test('a weak match is not put forward, and an artwork on a converted listing is recognised', () => {
  // Scores of real soft landscapes: everything looks a little alike.
  assert.equal(judgeMatch({ 1: 0.92, 2: 0.86, 3: 0.85 }).listingId, null);
  assert.equal(judgeMatch({ 1: 0.92, 2: 0.86, 3: 0.85 }).kind, 'unclear');
  assert.deepEqual([judgeMatch({ 1: 1, 2: 0.94 }).kind, judgeMatch({ 1: 1, 2: 0.94 }).listingId], ['match', 1]);
  const taken = judgeMatch({ 1: 0.92, 2: 0.86 }, { 8: 1, 9: 0.9 });
  assert.deepEqual([taken.kind, taken.listingId, taken.takenId], ['taken', null, 8]);
  assert.equal(judgeMatch({ 1: 0.95 , 2: 0.94 }, { 8: 0.96, 9: 0.5 }).kind, 'unclear');
  assert.deepEqual([judgeMatch({}).kind, judgeMatch({}).listingId], ['unclear', null]);
});

test('the rendered page script is valid, and the bulk part only starts what was ticked', () => {
  const html = renderListingConverterPage(), client = read('src/converter-bulk-client.js');
  assert.doesNotThrow(() => new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]));
  for (const id of new Set([...client.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]))) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(client, /const chosen = \[\.\.\.rows\.values\(\)\]\.filter\(row => row\.confirmed && /);
  // Only the operator's tick confirms: every other assignment clears it.
  assert.deepEqual([...client.matchAll(/confirmed = ([^;]+);/g)].map(m => m[1]).filter(value => !/filter/.test(value)), ['false', 'tick.checked', 'false', 'false']);
  assert.equal((client.match(/confirm\('Convert /g) || []).length, 1, 'one confirmation for the batch');
});

test('photos come only from Etsy, and the preview changes nothing', async () => {
  const server = read('src/server.mjs'), from = server.indexOf("url.pathname==='/api/listing-converter/photo'"), code = server.slice(server.lastIndexOf('  if(', from), server.indexOf('  // What a conversion would change', from));
  const run = async (photoUrl, index = '0') => { const out = {}; await vm.runInNewContext('(async()=>{' + code + '})()', { req: { method: 'GET' }, url: new URL('http://x/api/listing-converter/photo?listingId=5&index=' + index), URL, Buffer, AbortSignal, Number, Error, String, requireAdminApi: () => true,
    getEtsySession: async () => ({}), cachedConverterListingPreview: async () => ({ photoUrls: [photoUrl] }), fetch: async () => { out.fetched = true; return new Response(new Uint8Array(3), { headers: { 'content-type': 'image/jpeg' } }); },
    sendJson: (r, status) => { out.status = status; }, res: { writeHead: status => { out.status = status; }, end() {} } }); return out; };
  assert.deepEqual(await run('https://i.etsystatic.com/a.jpg'), { fetched: true, status: 200 });
  assert.deepEqual(await run('https://i.etsystatic.com.evil.test/a.jpg'), { status: 502 });
  assert.deepEqual(await run('http://169.254.169.254/'), { status: 502 });
  assert.equal((await run('https://i.etsystatic.com/a.jpg', '2')).status, 404);
  const preview = server.slice(server.indexOf('async function converterPreview('), server.indexOf('// The master of a reserved listing is in R2'));
  assert.doesNotMatch(preview, /updateListing|updateListingInventory|putJsonObject|updateListingConverterMap|setProperty/);
});
