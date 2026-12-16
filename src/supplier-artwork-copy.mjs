// A smaller copy of a very large production crop for suppliers that cannot
// read it: Lumaprints refused a 17499×11666 (200-megapixel) crop with "the
// aspect ratio of the image is not same as the ordered size" though it was
// exactly 3:2. The copy keeps the shape: both sides are divided by the same
// factor (2, 4 or 8, which JPEG decodes cheaply), so the long side is at most
// 12000 px — still about 200 dpi on a 60-inch print. It is made once and kept
// next to the crop in R2.
import sharp from 'sharp';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { artworkObjectExists, downloadArtworkObjectToFile, putArtworkFile } from './r2.mjs';

export const SUPPLIER_MAX_LONG_SIDE = 12000;

export function supplierCopyPlan({ width, height } = {}, max = SUPPLIER_MAX_LONG_SIDE) {
  const w = Number(width), h = Number(height);
  if (!(w > 0 && h > 0) || Math.max(w, h) <= max) return null;
  let factor = 2;
  while (Math.max(w, h) / factor > max) factor *= 2;
  return { factor, width: Math.round(w / factor), height: Math.round(h / factor) };
}

export const supplierCopyKey = (key, plan) => String(key).replace(/\.[^./]+$/, '') + `-supplier-${plan.width}x${plan.height}.jpg`;

// asset: { key, width, height, ... } → the same asset or its smaller copy.
export async function supplierArtworkCopy(asset, {
  exists = artworkObjectExists, download = downloadArtworkObjectToFile, upload = putArtworkFile, resize = resizeFile
} = {}) {
  const plan = supplierCopyPlan(asset || {});
  if (!plan) return asset;
  const key = supplierCopyKey(asset.key, plan);
  const copy = { ...asset, key, width: plan.width, height: plan.height, replacedLargeCrop: asset.key };
  if (await exists(key)) return copy;
  const id = randomUUID(), source = join(tmpdir(), `supplier-src-${id}`), output = join(tmpdir(), `supplier-out-${id}.jpg`);
  try {
    await download(asset.key, source);
    await resize(source, output, plan);
    await upload({ key, filePath: output, contentType: 'image/jpeg' });
    return copy;
  } finally {
    await rm(source, { force: true }).catch(() => {});
    await rm(output, { force: true }).catch(() => {});
  }
}

async function resizeFile(source, output, plan) {
  await sharp(source, { limitInputPixels: false, sequentialRead: true })
    .resize(plan.width, plan.height, { fit: 'fill' })
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .withMetadata({ density: 300 })
    .toFile(output);
}
