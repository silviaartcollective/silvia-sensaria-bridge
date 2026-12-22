// Compares artworks with one listing's photos, off the page's own thread.
// Photos come through the app, which only serves this shop's listings.
import { photoTable, matchScore, PHOTO_SIDE } from '/assets/artwork-match.mjs';

const cache = new Map();
async function photo(listingId, index) {
  const key = listingId + ':' + index;
  if (!cache.has(key)) cache.set(key, (async () => {
    const response = await fetch('/api/listing-converter/photo?listingId=' + listingId + '&index=' + index);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('photo ' + response.status);
    const bitmap = await createImageBitmap(await response.blob()), scale = PHOTO_SIDE / Math.max(bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale))), context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
    return photoTable(context.getImageData(0, 0, canvas.width, canvas.height));
  })().catch(error => { cache.delete(key); throw error; }));
  return cache.get(key);
}
self.onmessage = async ({ data: { listingId, artworks } }) => {
  const scores = {}; let error = '';
  for (const artwork of artworks) scores[artwork.id] = 0;
  try {
    // The first photo nearly always shows the artwork; the next two help when it does not.
    for (let index = 0; index < 3; index++) {
      const left = artworks.filter(artwork => scores[artwork.id] < 0.94);
      if (!left.length || (index && !left.some(artwork => scores[artwork.id] > 0.6) && index > 1)) break;
      const table = await photo(listingId, index);
      if (!table) break;
      for (const artwork of left) scores[artwork.id] = Math.max(scores[artwork.id], matchScore(artwork.shape, table));
    }
  } catch (problem) { error = String(problem.message || problem); }
  self.postMessage({ listingId, scores, error });
};
