// How well an artwork fits somewhere inside a listing photo (a room mockup shows
// it hanging on a wall). Runs in the browser, on small copies of both pictures.
// The artwork is laid over the photo at many sizes and places, and the colours
// of a grid of cells are compared, each channel around its own average, so a
// darker or warmer photo still fits. 1 is the same picture, 0 is nothing alike.
export const PHOTO_SIDE = 88;
const COARSE = 4, FINE = 8;

// { width, height, sum }: running colour totals, for the average of any box.
export function photoTable({ data, width, height }) {
  const stride = (width + 1) * 3, sum = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    const row = [0, 0, 0];
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
      row[c] += data[(y * width + x) * 4 + c];
      sum[(y + 1) * stride + (x + 1) * 3 + c] = sum[y * stride + (x + 1) * 3 + c] + row[c];
    }
  }
  return { width, height, sum, stride };
}
function cells({ width, sum, stride }, x, y, w, h, grid, out) {
  for (let gy = 0, i = 0; gy < grid; gy++) {
    const y0 = Math.round(y + h * gy / grid), y1 = Math.max(y0 + 1, Math.round(y + h * (gy + 1) / grid));
    for (let gx = 0; gx < grid; gx++) {
      const x0 = Math.round(x + w * gx / grid), x1 = Math.max(x0 + 1, Math.round(x + w * (gx + 1) / grid)), area = (x1 - x0) * (y1 - y0);
      for (let c = 0; c < 3; c++, i++) out[i] = (sum[y1 * stride + x1 * 3 + c] - sum[y0 * stride + x1 * 3 + c] - sum[y1 * stride + x0 * 3 + c] + sum[y0 * stride + x0 * 3 + c]) / area;
    }
  }
  return out;
}
// Around each channel's average, to length 1. Null when there is nothing to see.
function normalize(values) {
  const count = values.length / 3;
  let length = 0;
  for (let c = 0; c < 3; c++) {
    let mean = 0;
    for (let i = c; i < values.length; i += 3) mean += values[i];
    mean /= count;
    for (let i = c; i < values.length; i += 3) { values[i] -= mean; length += values[i] * values[i]; }
  }
  if (length < values.length * 2) return null;
  length = Math.sqrt(length);
  for (let i = 0; i < values.length; i++) values[i] /= length;
  return values;
}
const dot = (a, b) => { let total = 0; for (let i = 0; i < a.length; i++) total += a[i] * b[i]; return total; };
// Without the outer edge, which a frame or the photo's perspective hides.
const INSET = 0.04;

export function artworkShape(image) {
  const table = photoTable(image), { width, height } = table;
  const at = grid => normalize(cells(table, width * INSET, height * INSET, width * (1 - 2 * INSET), height * (1 - 2 * INSET), grid, new Float32Array(grid * grid * 3)));
  return { aspect: width / height, coarse: at(COARSE), fine: at(FINE) };
}

export function matchScore(shape, photo) {
  if (!shape.coarse || !shape.fine) return 0;
  const best = [], buffer = new Float32Array(COARSE * COARSE * 3);
  const maxW = Math.min(photo.width, photo.height * shape.aspect);
  for (let w = maxW; w >= Math.max(12, photo.width * 0.16); w /= 1.13) {
    const h = w / shape.aspect;
    if (h < 12) break;
    const step = Math.max(1, Math.min(w, h) / 12);
    for (let y = 0; y + h <= photo.height + 0.01; y += step) for (let x = 0; x + w <= photo.width + 0.01; x += step) {
      const values = normalize(cells(photo, x + w * INSET, y + h * INSET, w * (1 - 2 * INSET), h * (1 - 2 * INSET), COARSE, buffer));
      if (!values) continue;
      const score = dot(shape.coarse, values);
      if (best.length < 6 || score > best[best.length - 1].score) {
        best.push({ score, x, y, w, h }); best.sort((a, b) => b.score - a.score); if (best.length > 6) best.pop();
      }
    }
  }
  let top = 0;
  const fine = new Float32Array(FINE * FINE * 3);
  for (const found of best) for (const scale of [0.94, 1, 1.06]) for (const shape2 of [0.94, 1, 1.06]) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    const w = found.w * scale * shape2, h = found.h * scale, x = found.x + (found.w - w) / 2 + dx, y = found.y + (found.h - h) / 2 + dy;
    if (x < 0 || y < 0 || x + w > photo.width || y + h > photo.height) continue;
    const values = normalize(cells(photo, x + w * INSET, y + h * INSET, w * (1 - 2 * INSET), h * (1 - 2 * INSET), FINE, fine));
    if (values) top = Math.max(top, dot(shape.fine, values));
  }
  return top;
}

// Suggestions, best first, and whether the first stands out. A suggestion only:
// nothing is converted until the operator says it is right.
export function rankMatches(scores) {
  const ranked = Object.entries(scores).map(([listingId, score]) => ({ listingId: Number(listingId), score })).sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  const likely = Boolean(first && first.score >= 0.94 && first.score - (second?.score || 0) >= 0.05);
  return { ranked: ranked.filter(item => item.score >= 0.6).slice(0, 3), likely };
}

// What to tell the operator: 'match' (one unconverted listing stands out),
// 'taken' (the artwork hangs in a listing that is already converted or in
// progress) or 'unclear'. Soft landscapes all look a little alike, so a weak
// score is never put forward as the listing.
export function judgeMatch(scores, otherScores = {}) {
  const open = rankMatches(scores), other = rankMatches(otherScores);
  if (open.likely) return { ...open, kind: 'match', listingId: open.ranked[0].listingId };
  if (other.likely && other.ranked[0].score >= (open.ranked[0]?.score || 0) + 0.03) return { ...open, kind: 'taken', listingId: null, takenId: other.ranked[0].listingId };
  return { ...open, kind: 'unclear', listingId: null };
}
