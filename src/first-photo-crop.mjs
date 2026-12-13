// Listings → Replace a photo → "Crop first photos" (temporary): the slight
// thumbnail zoom (thumbnail-zoom.mjs) on the first photo of every listing the
// app has not already zoomed. Since ZOOMED_SINCE, every first photo the app
// uploads is zoomed as it goes up, so a first photo added on or after that
// time is left as it is (never zoomed twice); older ones are listed to crop.
// Nothing changes on Etsy until "Crop" is clicked, and only ticked listings.
export const ZOOMED_SINCE = '2026-11-03T04:38:00Z';
const JOB_KEY_VERSION = 1;

let running = false, stopRequested = false;
export const firstPhotoJobRunning = () => running;
export function stopFirstPhotoJob() { if (!running) return false; stopRequested = true; return true; }

// Seconds since 1970 of the time from which the app zooms first photos.
export function zoomedSinceSeconds(env = process.env) {
  const at = Date.parse(String(env.FIRST_PHOTO_ZOOMED_SINCE || ZOOMED_SINCE));
  return Math.floor((Number.isFinite(at) ? at : Date.parse(ZOOMED_SINCE)) / 1000);
}
const createdAt = image => Number(image?.created_timestamp || image?.creation_tsz || 0);
export const firstImage = images => [...(images || [])].sort((a, b) => Number(a.rank) - Number(b.rank))[0] || null;

// What to do with one listing's first photo.
export function firstPhotoDecision(images, { since, cropped = new Set() }) {
  const first = firstImage(images);
  if (!first) return { action: 'skip', reason: 'No photos' };
  const id = String(first.listing_image_id);
  if (cropped.has(id)) return { action: 'skip', reason: 'Cropped by this tool', first };
  const added = createdAt(first);
  if (added >= since) return { action: 'skip', reason: 'Already cropped by the app (added ' + new Date(added * 1000).toISOString().slice(0, 10) + ')', first };
  return { action: 'crop', reason: added ? 'Added ' + new Date(added * 1000).toISOString().slice(0, 10) : 'Older photo', first };
}

const view = (listing, decision) => ({
  listingId: listing.listingId, title: String(listing.title || '').slice(0, 140), state: listing.state,
  action: decision.action, reason: decision.reason,
  listingImageId: decision.first ? String(decision.first.listing_image_id) : null,
  thumb: decision.first?.url_570xN || decision.first?.url_fullxfull || '', status: decision.action === 'crop' ? 'to-crop' : 'skipped'
});

// deps: listListings, getImages(listingId), loadJob, saveJob, pause(ms), now(),
// since (seconds), fetchImage(url), zoom(buffer), uploadFirst({listingId,buffer,altText}).
function start(work) {
  if (running) throw new Error('A crop job is already running. Wait for it, or stop it.');
  running = true; stopRequested = false;
  const job = work().finally(() => { running = false; stopRequested = false; });
  job.catch(error => console.error('[first photo crop]', error?.message || error));
  return job;
}

export function scanFirstPhotos(deps) {
  return start(async () => {
    const previous = await deps.loadJob().catch(() => null);
    const cropped = new Set(previous?.cropped || []);
    const job = { version: JOB_KEY_VERSION, status: 'scanning', startedAt: new Date(deps.now()).toISOString(), since: deps.since,
      checked: 0, total: 0, items: [], cropped: [...cropped], error: null };
    await deps.saveJob(job);
    try {
      const listings = (await deps.listListings()).filter(item => ['active', 'draft'].includes(item.state));
      job.total = listings.length;
      for (const listing of listings) {
        if (stopRequested) { job.status = 'stopped'; break; }
        let decision;
        try { decision = firstPhotoDecision(await deps.getImages(listing.listingId), { since: deps.since, cropped }); }
        catch (error) { decision = { action: 'skip', reason: 'Could not read its photos: ' + String(error?.message || error).slice(0, 120) }; }
        job.items.push(view(listing, decision));
        job.checked++;
        if (job.checked % 20 === 0) await deps.saveJob(job);
        await deps.pause(120);
      }
      if (job.status === 'scanning') job.status = 'scanned';
    } catch (error) { job.status = 'failed'; job.error = String(error?.message || error); }
    job.finishedAt = new Date(deps.now()).toISOString();
    await deps.saveJob(job);
    return job;
  });
}

export function cropFirstPhotos(deps, { listingIds }) {
  const wanted = new Set((listingIds || []).map(Number));
  return start(async () => {
    const job = await deps.loadJob();
    if (!job || !['scanned', 'stopped', 'done'].includes(job.status) || !job.items?.length) throw new Error('Check the listings first.');
    const cropped = new Set(job.cropped || []);
    job.status = 'cropping'; job.error = null; job.done = 0; job.failed = 0;
    job.toDo = job.items.filter(item => wanted.has(Number(item.listingId)) && item.status === 'to-crop').length;
    await deps.saveJob(job);
    for (const item of job.items) {
      if (!wanted.has(Number(item.listingId)) || item.status !== 'to-crop') continue;
      if (stopRequested) { job.status = 'stopped'; break; }
      try {
        // The first photo as it is now: changed since the check, it is left alone.
        const images = await deps.getImages(item.listingId);
        const decision = firstPhotoDecision(images, { since: deps.since, cropped });
        if (decision.action !== 'crop' || String(decision.first.listing_image_id) !== item.listingImageId) {
          item.status = 'skipped'; item.reason = 'Its first photo changed since the check: ' + decision.reason;
        } else {
          const zoomed = await deps.zoom(await deps.fetchImage(decision.first.url_fullxfull || decision.first.url_570xN));
          const result = await deps.uploadFirst({ listingId: item.listingId, buffer: zoomed, altText: String(decision.first.alt_text || '') });
          const newId = String(result?.listing_image_id || result?.listingImageId || '');
          if (!newId) throw new Error('Etsy returned no image ID; check the listing on Etsy.');
          cropped.add(newId); job.cropped = [...cropped];
          item.status = 'cropped'; item.newImageId = newId; job.done++;
        }
      } catch (error) { item.status = 'failed'; item.error = String(error?.message || error).slice(0, 200); job.failed++; }
      await deps.saveJob(job);
      // A pause between photos lets the memory of the last one be freed.
      await deps.pause(1500);
    }
    if (job.status === 'cropping') job.status = 'done';
    job.finishedAt = new Date(deps.now()).toISOString();
    await deps.saveJob(job);
    return job;
  });
}
