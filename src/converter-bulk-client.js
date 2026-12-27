// Many artworks at once: the app suggests the listing each belongs to, the
// operator says which are right, and one button starts them all. After an
// upload the server goes on by itself (converter-progress.mjs).
import { artworkShape, judgeMatch, PHOTO_SIDE } from '/assets/artwork-match.mjs';

const page = window.ConverterPage, $ = id => document.getElementById(id);
const rows = new Map(); // id -> { id, file, thumb, shape, scores, otherScores, ranked, likely, listingId, takenId, confirmed, state, note }
let nextId = 1, uploading = 0;
const node = (tag, className, text) => { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; };
const listing = id => [...page.listings(), ...page.notConvertible()].find(item => Number(item.listingId) === Number(id));
const WHY = { digital: 'a digital download listing. The converter only changes physical listings', inactive: 'inactive on Etsy. Activate it there, press Refresh and add this artwork again',
  sold_out: 'sold out on Etsy. Add stock there, press Refresh and add this artwork again', expired: 'expired on Etsy. Renew it there, press Refresh and add this artwork again' };
// Listings that can still take an artwork.
const candidates = () => page.listings().filter(item => !item.converted && ['not-linked', 'reserved'].includes(item.conversionStatus) && !page.busy(item.listingId));

async function smallCopy(file) {
  // The browser shrinks while decoding, so a 200-megapixel master stays light.
  const full = await createImageBitmap(file, { resizeWidth: 320, resizeQuality: 'high' });
  const canvas = document.createElement('canvas'); canvas.width = full.width; canvas.height = full.height;
  canvas.getContext('2d').drawImage(full, 0, 0); full.close();
  const thumb = canvas.toDataURL('image/jpeg', 0.8), scale = PHOTO_SIDE / Math.max(canvas.width, canvas.height), small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(canvas.width * scale)); small.height = Math.max(1, Math.round(canvas.height * scale));
  const context = small.getContext('2d', { willReadFrequently: true }); context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, 0, 0, small.width, small.height);
  return { thumb, width: canvas.width, height: canvas.height, shape: artworkShape(context.getImageData(0, 0, small.width, small.height)) };
}

async function addFiles(files) {
  const images = [...files].filter(file => /\.(jpe?g|png|webp|tiff?)$/i.test(file.name)), skipped = files.length - images.length, added = [];
  for (const file of images) {
    if ([...rows.values()].some(row => row.file.name === file.name && row.file.size === file.size)) continue;
    const row = { id: nextId++, file, scores: {}, otherScores: {}, ranked: [], likely: false, listingId: null, confirmed: false, state: 'reading', note: 'Reading the picture…' };
    rows.set(row.id, row); added.push(row);
  }
  render();
  if (skipped) $('bulk-status').textContent = skipped + ' file(s) skipped: only JPG, PNG, WebP and TIFF artworks.';
  for (const row of added) {
    try { Object.assign(row, await smallCopy(row.file), { state: 'choose', note: 'Looking for its listing…' }); }
    // Browsers cannot open TIFF: the file still uploads, its listing is chosen by hand.
    catch { Object.assign(row, { state: 'choose', note: 'No preview for this file. Choose its listing yourself.' }); }
    renderRow(row);
  }
  await compare(added.filter(row => row.shape));
}

const SHOPS = { SAC: 'Silvia', JAC: 'Japandi' };
// "SAC0013 - 13.jpeg" in the Japandi app is probably the other shop's artwork.
function otherShop(name) {
  const found = /^(SAC|JAC)\d{3,}/i.exec(name), prefix = found?.[1].toUpperCase();
  return prefix && prefix !== page.skuPrefix ? ' The file name starts with ' + found[0].toUpperCase() + ', a ' + SHOPS[prefix] + ' number: is it for that shop?' : '';
}
async function compare(added) {
  await score(added, candidates(), 'scores', 'Comparing with listing photos… ');
  // No clear match: is it on a listing that is already converted or in progress?
  const open = new Set(candidates().map(item => item.listingId)), unmatched = added.filter(row => judgeMatch(row.scores).kind !== 'match');
  await score(unmatched, page.listings().filter(item => !open.has(item.listingId)), 'otherScores', 'Comparing with converted listings… ');
  // Still nothing: a digital listing, or one that is not for sale now?
  await score(unmatched.filter(row => judgeMatch(row.scores, row.otherScores).kind === 'unclear'), page.notConvertible(), 'otherScores', 'Comparing with inactive and digital listings… ');
  for (const row of added) {
    if (row.state !== 'choose' || row.listingId) continue;
    const found = judgeMatch(row.scores, row.otherScores), taken = found.kind === 'taken' && listing(found.takenId);
    Object.assign(row, { ranked: found.ranked, likely: found.kind === 'match', listingId: found.listingId, takenId: taken ? found.takenId : null });
    row.note = found.kind === 'match' ? 'Looks right. Check it, then tick the box.' + (/digital|download|printable/i.test(listing(found.listingId)?.title || '') ? ' Careful: the title says it is digital.' : '')
      : taken?.why ? 'This artwork looks like it is on this listing, which is ' + (WHY[taken.why] || 'not active on Etsy') + '.'
      : taken ? 'This artwork looks like it is already on this listing' + (taken.artworkId ? ' (' + taken.artworkId + ')' : '') + ', which is ' + (taken.converted ? 'converted' : 'being converted') + '. Nothing to do here: remove it. To replace that listing\'s artwork, use Reconvert on its card below.'
      : 'No clear match in this shop.' + otherShop(row.file.name) + ' Find its listing below, or remove it.';
  }
  render();
}
async function score(added, targets, field, label) {
  const listings = targets.map(item => item.listingId), total = listings.length;
  if (!added.length || !total) return;
  const artworks = added.map(row => ({ id: row.id, shape: row.shape }));
  let done = 0, failed = 0;
  const show = () => { $('bulk-status').textContent = done < total ? label + done + ' of ' + total : failed ? failed + ' listing(s) could not be compared because their photos did not load. You can still choose them yourself.' : ''; };
  show();
  const lanes = Array.from({ length: Math.min(3, total, navigator.hardwareConcurrency || 2) }, () => new Worker('/assets/converter-match-worker.js', { type: 'module' }));
  await Promise.all(lanes.map(worker => new Promise(resolve => {
    const next = () => { const listingId = listings.shift(); if (!listingId) { worker.terminate(); resolve(); return; } worker.postMessage({ listingId, artworks }); };
    worker.onmessage = ({ data }) => {
      done++; if (data.error) failed++;
      for (const row of added) row[field][data.listingId] = data.scores[row.id] || 0;
      show(); next();
    };
    worker.onerror = () => { worker.terminate(); resolve(); };
    next();
  })));
}

const taken = row => [...rows.values()].some(other => other !== row && other.confirmed && Number(other.listingId) === Number(row.listingId) && other.state !== 'failed');
function choose(row, listingId) {
  row.listingId = listingId; row.takenId = null; row.confirmed = false;
  row.note = listingId ? 'Check that both pictures show the same artwork, then tick the box.' : 'Choose its listing.';
  renderRow(row); renderBar();
}
function photoBox(listingId, small) {
  const image = node('img', small ? 'bulk-mini' : 'bulk-photo');
  image.alt = 'Listing photo'; image.loading = 'lazy'; image.src = '/api/listing-converter/photo?listingId=' + listingId + '&index=0';
  return image;
}
function renderRow(row) {
  const old = $('bulk-row-' + row.id), box = node('div', 'bulk-row ' + row.state + (row.confirmed ? ' confirmed' : '')), item = row.listingId && listing(row.listingId), shown = item || (row.takenId && listing(row.takenId));
  box.id = 'bulk-row-' + row.id;
  const art = node('div', 'bulk-art');
  if (row.thumb) { const image = node('img', 'bulk-photo'); image.src = row.thumb; image.alt = 'Your artwork'; art.append(image); } else art.append(node('div', 'bulk-photo empty', 'No preview'));
  art.append(node('div', 'meta', row.file.name));
  const match = node('div', 'bulk-match');
  if (shown) { match.append(photoBox(shown.listingId)); const link = node('a', 'meta', shown.title); link.href = 'https://www.etsy.com/listing/' + shown.listingId; link.target = '_blank'; link.rel = 'noopener noreferrer'; match.append(link); }
  else match.append(node('div', 'bulk-photo empty', 'No listing chosen'));
  const side = node('div', 'bulk-side');
  side.append(node('div', 'cardstatus' + (row.state === 'failed' ? ' bad' : row.state === 'sent' ? ' ok' : row.likely ? '' : ' warn'), row.note));
  if (['choose', 'failed'].includes(row.state)) {
    const others = row.ranked.filter(found => found.listingId !== Number(row.listingId));
    if (others.length) { const strip = node('div', 'bulk-others'); strip.append(node('span', 'meta', item ? 'Or:' : 'Closest, but probably not:')); for (const found of others) { const button = node('button', 'bulk-other'); button.type = 'button'; button.title = listing(found.listingId)?.title || ''; button.append(photoBox(found.listingId, true)); button.addEventListener('click', () => choose(row, found.listingId)); strip.append(button); } side.append(strip); }
    const input = node('input', 'search'); input.placeholder = 'Find by title or listing number'; input.setAttribute('list', 'bulk-listings'); input.setAttribute('aria-label', 'Listing for ' + row.file.name);
    input.addEventListener('change', () => { const id = Number(/#(\d+)\s*$/.exec(input.value)?.[1] || (/^\d+$/.test(input.value.trim()) ? input.value.trim() : 0)); if (candidates().some(found => Number(found.listingId) === id)) choose(row, id); else { row.note = 'That is not an unconverted listing.'; renderRow(row); } });
    side.append(input);
    if (item) {
      const label = node('label', 'bulk-tick'), tick = node('input'); tick.type = 'checkbox'; tick.checked = row.confirmed;
      tick.addEventListener('change', () => {
        row.confirmed = tick.checked;
        if (row.confirmed && taken(row)) { row.confirmed = false; row.note = 'Another artwork is already ticked for this listing.'; }
        renderRow(row); renderBar();
      });
      label.append(tick, node('span', '', 'This is the right listing')); side.append(label);
      const preview = node('button', 'btn', 'Preview changes'); preview.type = 'button'; preview.addEventListener('click', () => page.preview(item, row.width ? { width: row.width, height: row.height } : null)); side.append(preview);
    }
    const remove = node('button', 'btn', 'Remove'); remove.type = 'button'; remove.addEventListener('click', () => { rows.delete(row.id); render(); }); side.append(remove);
  }
  box.append(art, node('div', 'bulk-arrow', '→'), match, side);
  if (old) old.replaceWith(box); else $('bulk-rows').append(box);
}
function renderBar() {
  const all = [...rows.values()], waiting = all.filter(row => ['choose', 'failed', 'reading'].includes(row.state)), confirmed = waiting.filter(row => row.confirmed);
  $('bulk-bar').hidden = !all.length;
  $('bulk-count').textContent = confirmed.length + ' of ' + waiting.length + ' ticked' + (uploading ? ' · ' + uploading + ' still uploading: keep this page open' : '');
  const start = $('bulk-start'); start.disabled = !confirmed.length; start.textContent = confirmed.length ? 'Convert ' + confirmed.length + (confirmed.length === 1 ? ' listing' : ' listings') : 'Convert';
}
function render() {
  for (const element of [...$('bulk-rows').children]) if (!rows.has(Number(element.id.replace('bulk-row-', '')))) element.remove();
  const list = $('bulk-listings'); list.replaceChildren(...candidates().map(item => { const option = node('option'); option.value = item.title + ' #' + item.listingId; return option; }));
  for (const row of rows.values()) renderRow(row);
  renderBar();
}

async function send(row) {
  const note = text => { row.note = text; renderRow(row); };
  uploading++; row.state = 'uploading'; note('Waiting to upload…'); renderBar();
  try {
    await page.withSetupSlot(async () => {
      note('Reserving its artwork ID…');
      const orientation = row.width ? row.width === row.height ? 'square' : row.width > row.height ? 'landscape' : 'portrait' : 'portrait';
      const saved = await page.requestJsonRetry('/api/listing-converter/reserve', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ listingId: row.listingId, orientation, master: { filename: row.file.name, contentType: row.file.type || 'image/jpeg', size: row.file.size } }) });
      if (!saved.uploadAlreadyPresent) { note('Uploading as ' + saved.artworkId + '…'); await page.putFile(saved.upload.uploadUrl, row.file, () => {}, saved.upload.contentType); }
      await page.requestJsonRetry('/api/listing-converter/continue', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ listingId: row.listingId }) });
      row.state = 'sent'; note('Uploaded as ' + saved.artworkId + '. The app does the rest; you can close this page.');
    });
  } catch (error) { row.state = 'failed'; row.confirmed = false; note('Stopped at: Uploading. ' + String(error?.message || error) + ' Next: tick it again and press Convert.'); }
  finally { uploading--; renderBar(); void page.refresh(); }
}

$('bulk-start').addEventListener('click', () => {
  const chosen = [...rows.values()].filter(row => row.confirmed && ['choose', 'failed'].includes(row.state));
  if (!chosen.length || !confirm('Convert ' + chosen.length + (chosen.length === 1 ? ' listing' : ' listings') + '?\n\nTheir variants, SKUs, prices, shipping profile and attributes on Etsy are replaced once the crops are ready. Photos, video, title, tags and description stay.\n\nEach listing is backed up first.')) return;
  page.launchWorkerIfOffline();
  for (const row of chosen) void send(row);
});
$('bulk-clear').addEventListener('click', () => { for (const [id, row] of rows) if (row.state === 'sent') rows.delete(id); render(); });
$('bulk-files').addEventListener('change', event => { const files = [...event.target.files]; event.target.value = ''; void addFiles(files); });
const drop = $('bulk-drop');
for (const name of ['dragenter', 'dragover']) drop.addEventListener(name, event => { event.preventDefault(); drop.classList.add('over'); });
for (const name of ['dragleave', 'drop']) drop.addEventListener(name, event => { event.preventDefault(); drop.classList.remove('over'); });
drop.addEventListener('drop', event => void addFiles([...event.dataTransfer.files]));
window.addEventListener('beforeunload', event => { if (uploading) { event.preventDefault(); event.returnValue = ''; } });
