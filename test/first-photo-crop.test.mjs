import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstPhotoDecision, scanFirstPhotos, cropFirstPhotos, zoomedSinceSeconds } from '../src/first-photo-crop.mjs';

const since = zoomedSinceSeconds({});
const img = (id, rank, at) => ({ listing_image_id: id, rank, created_timestamp: at, url_fullxfull: 'https://i.etsystatic.com/' + id + '.jpg', alt_text: 'alt ' + id });

test('a first photo the app added since it zooms them is left alone; an older one is cropped', () => {
  assert.equal(since, Date.parse('2026-11-03T04:38:00Z') / 1000);
  assert.equal(firstPhotoDecision([img(2, 2, since - 99), img(1, 1, since - 10)], { since }).action, 'crop');
  assert.equal(firstPhotoDecision([img(1, 1, since + 10)], { since }).action, 'skip');
  // Only the first photo counts: a newer photo further down does not matter.
  assert.equal(firstPhotoDecision([img(1, 1, since - 10), img(2, 2, since + 10)], { since }).action, 'crop');
  assert.equal(firstPhotoDecision([img(1, 1, since - 10)], { since, cropped: new Set(['1']) }).action, 'skip');
  assert.equal(firstPhotoDecision([], { since }).action, 'skip');
});

function world() {
  const state = { job: null, uploads: [], images: {
    10: [img(100, 1, since - 5000), img(101, 2, since - 5000)],
    11: [img(110, 1, since + 5000)],
    12: [img(120, 1, since - 5000)],
    13: [img(130, 1, since - 5000)] } };
  const deps = { since, now: () => Date.parse('2026-12-04T00:00:00Z'), pause: async () => {},
    loadJob: async () => state.job && JSON.parse(JSON.stringify(state.job)), saveJob: async job => { state.job = JSON.parse(JSON.stringify(job)); },
    listListings: async () => [10, 11, 12, 13, 14].map(id => ({ listingId: id, title: 'L' + id, state: id === 14 ? 'expired' : 'active' })),
    getImages: async id => state.images[id],
    fetchImage: async url => Buffer.from('photo ' + url), zoom: async buffer => Buffer.concat([buffer, Buffer.from(' zoomed')]),
    uploadFirst: async ({ listingId, buffer, altText }) => {
      state.uploads.push({ listingId, body: String(buffer), altText });
      const id = listingId * 1000;
      state.images[listingId] = [img(id, 1, since + 99999), ...state.images[listingId].slice(1)];
      return { listing_image_id: id };
    } };
  return { state, deps };
}

test('check, then crop only the ticked listings, once; a photo changed since the check is left alone', async () => {
  const { state, deps } = world();
  await scanFirstPhotos(deps);
  assert.equal(state.job.status, 'scanned');
  assert.deepEqual(state.job.items.map(i => [i.listingId, i.status]), [[10, 'to-crop'], [11, 'skipped'], [12, 'to-crop'], [13, 'to-crop']]);
  assert.equal(state.uploads.length, 0);
  // Listing 13's first photo was replaced after the check.
  state.images[13] = [img(131, 1, since - 5000)];
  await cropFirstPhotos(deps, { listingIds: [10, 11, 13] });
  assert.deepEqual(state.uploads, [{ listingId: 10, body: 'photo https://i.etsystatic.com/100.jpg zoomed', altText: 'alt 100' }]);
  const by = Object.fromEntries(state.job.items.map(i => [i.listingId, i.status]));
  assert.deepEqual(by, { 10: 'cropped', 11: 'skipped', 12: 'to-crop', 13: 'skipped' });
  assert.deepEqual(state.job.cropped, ['10000']);
  // Checked again: the cropped one is not offered again.
  await scanFirstPhotos(deps);
  assert.equal(state.job.items.find(i => i.listingId === 10).status, 'skipped');
});

test('the page has the panel and its script; the route needs the confirmation', () => {
  const page = readFileSync(new URL('../src/listings-page.mjs', import.meta.url), 'utf8');
  assert.match(page, /id=\\"fc-scan\\"/);
  assert.match(page, /first-photo-crop-client\.js/);
  assert.doesNotThrow(() => new Function(readFileSync(new URL('../src/first-photo-crop-client.js', import.meta.url), 'utf8')));
  const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /body\.confirm!=='CROP FIRST PHOTOS'/);
});
