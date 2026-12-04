// A slight centred zoom on a listing's first photo, the one Etsy shows as the
// thumbnail in search: the same effect as a few clicks of Etsy's "Adjust
// thumbnail" zoom, which the Etsy API cannot set. The photo keeps its size;
// only its edges are trimmed. THUMBNAIL_ZOOM_PERCENT in Render (default 15,
// 0 turns it off).
import sharp from 'sharp';

export function thumbnailZoomPercent(env = process.env) {
  const value = Number(env.THUMBNAIL_ZOOM_PERCENT ?? 15);
  return Number.isFinite(value) ? Math.min(50, Math.max(0, value)) : 15;
}

// The image zoomed in by `percent` (15: 15% closer), JPEG. Same width and
// height, unless `maxSide` is given: then its longer side is at most that
// (a 6000-pixel photo decoded at full size needs several hundred MB).
export async function zoomForThumbnail(buffer, { percent = thumbnailZoomPercent(), maxSide = 0 } = {}) {
  if (!(percent > 0)) return buffer;
  const image = sharp(buffer, { limitInputPixels: false, sequentialRead: true }).rotate();
  const meta = await image.metadata();
  // EXIF orientations 5-8 swap width and height.
  const turned = meta.orientation >= 5;
  const width = turned ? meta.height : meta.width, height = turned ? meta.width : meta.height;
  if (!width || !height) return buffer;
  const scale = 1 + percent / 100;
  const cropWidth = Math.max(1, Math.round(width / scale)), cropHeight = Math.max(1, Math.round(height / scale));
  const shrink = maxSide > 0 ? Math.min(1, maxSide / Math.max(width, height)) : 1;
  return image
    .extract({ left: Math.floor((width - cropWidth) / 2), top: Math.floor((height - cropHeight) / 2), width: cropWidth, height: cropHeight })
    .resize(Math.max(1, Math.round(width * shrink)), Math.max(1, Math.round(height * shrink)), { kernel: sharp.kernel.lanczos3 })
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toBuffer();
}
