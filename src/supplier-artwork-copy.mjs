// A smaller artwork file for Lumaprints when the production crop is very large.
// Lumaprints refused a 17499×11666 crop as "the aspect ratio of the image is not
// same as the ordered size" though it was exactly 3:2. Resizing that file on the
// server needs more memory than the app has (a 200-megapixel progressive JPEG),
// so the PC crop worker makes it: an exact-size crop of a smaller size of the
// same shape (26x39 for 40x60), 300 dpi, long side at most 12000 px.
export const SUPPLIER_MAX_LONG_SIDE = 12000;
const MAX_LONG_INCHES = SUPPLIER_MAX_LONG_SIDE / 300;

// The largest size of exactly the same shape whose long side is at most 40 in.
export function smallerSameShapeSize(size) {
  const [a, b] = String(size).toLowerCase().split('x').map(Number);
  if (!(a > 0 && b > 0)) return null;
  const short = Math.min(a, b), long = Math.max(a, b);
  for (let candidate = Math.floor(MAX_LONG_INCHES); candidate >= 4; candidate--) {
    const other = candidate * short / long;
    if (Math.abs(other * 100 - Math.round(other * 100)) < 1e-6) return Math.round(other * 100) / 100 + 'x' + candidate;
  }
  return null;
}

export const needsSupplierCopy = asset => Math.max(Number(asset?.width) || 0, Number(asset?.height) || 0) > SUPPLIER_MAX_LONG_SIDE;

// asset: the production crop; item: { artworkId, size }; sizeCrop(artworkId, size)
// returns a ready crop ({ key, url, width, height, ... }) or { queued, message }.
export async function supplierArtworkCopy(asset, item, { sizeCrop }) {
  if (!needsSupplierCopy(asset)) return asset;
  const size = smallerSameShapeSize(item?.size);
  if (!size) throw new Error(`The ${asset.width}×${asset.height} artwork is too large for Lumaprints and no smaller size of the same shape was found: order this one in the Lumaprints dashboard.`);
  const crop = await sizeCrop(item.artworkId, size);
  if (crop?.key && crop?.url) return { ...asset, ...crop, replacedLargeCrop: asset.key };
  throw new Error(`The artwork is ${asset.width}×${asset.height} px, too large for Lumaprints to read. ` +
    (crop?.message || `A ${size} copy (same shape, 300 dpi) is needed.`) + ' Preview again once the PC crop worker has made it.');
}
