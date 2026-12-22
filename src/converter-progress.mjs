// Where every Gelato conversion stands, worked out from what is saved (the
// converter map, the artwork record, the crop list and the Etsy queue), and the
// next step for each. The server runs it on a timer, so a closed page or a
// restart changes nothing: whatever is uploaded goes on by itself. It never
// starts a listing nobody asked for: only one with `continuedAt`, set when the
// conversion is confirmed or tried again, moves.
import { classifyConversionFailure } from './converter-safety.mjs';

export const STAGES = Object.freeze({
  reserved: { label: 'Reserved', percent: 5 }, uploaded: { label: 'Uploaded', percent: 20 }, cropping: { label: 'Cropping', percent: 25 },
  waiting: { label: 'Waiting for Etsy', percent: 85 }, updating: { label: 'Updating Etsy', percent: 90 }, checking: { label: 'Checking', percent: 96 },
  done: { label: 'Done', percent: 100 }, attention: { label: 'Needs attention', percent: 0 }
});
const CROP_TRIES = 3;
const after = (value, since) => Date.parse(value || 0) >= Date.parse(since || 0);
const attention = (at, reason, nextStep, more = {}) => ({ stage: 'attention', at, reason, nextStep, message: 'Stopped at: ' + at + '. ' + reason + (nextStep ? ' Next: ' + nextStep : ''), ...more });

// facts: { entry, manifest, uploaded, cropJob, job, workerOnline }. job is the
// listing's latest Etsy queue job. Returns { stage, message, percent, action }.
export function describeConversion({ entry, manifest = null, uploaded = false, cropJob = null, job = null, workerOnline = true }) {
  const at = (stage, message, more = {}) => ({ stage, message, percent: STAGES[stage].percent, action: null, ...more });
  if (job?.status === 'running') {
    if (job.request.restore) return at('updating', 'Putting the old listing back…');
    return at(/check/i.test(job.stage || '') && !/artwork/i.test(job.stage) ? 'checking' : 'updating', (job.stage || 'Updating Etsy') + '…');
  }
  if (job?.status === 'queued') return at('waiting', job.retryAt
    ? 'Temporary problem: ' + (job.error || 'unknown') + ' It is tried again by itself.'
    : 'Waiting for its turn on Etsy' + (job.position ? ' (#' + job.position + ')' : '') + '.', { retryAt: job.retryAt || null, percent: 85 });
  if (entry.status === 'converted') return at('done', 'Converted and checked on Etsy.');
  if (entry.attention) return { percent: 0, action: null, ...attention(entry.attention.at, entry.attention.reason, entry.attention.nextStep) };
  // Its last Etsy job, unless it was continued after that job ended.
  if (job && !(entry.continuedAt && after(entry.continuedAt, job.completedAt || job.updatedAt))) {
    if (job.status === 'failed') return { percent: 0, action: 'pause', ...attention(job.stage || 'Updating Etsy', job.error || 'Unknown error.', job.nextStep || 'Press Try again.') };
    if (job.status === 'canceled') return { percent: 0, action: 'pause', ...attention('Waiting for Etsy', 'You removed it from the queue.', 'Press Try again when you want it converted.') };
    if (job.status === 'completed' && job.request.restore) return { percent: 0, action: 'pause', ...attention('Restored', 'The old version is back on Etsy.', 'Press Try again to convert it with the saved artwork.') };
  }
  if (!entry.continuedAt) return { percent: 0, action: null, ...attention('Earlier try', 'This conversion was started before and not finished.', 'Press Try again to go on with the saved artwork.') };
  if (!manifest) return at('reserved', 'Reading the saved artwork…');
  if (manifest.status !== 'ready') return uploaded
    ? at('uploaded', 'Artwork uploaded; checking it…', { action: 'complete-upload' })
    : at('reserved', 'Waiting for the artwork file' + (manifest.master?.originalFilename ? ' (' + manifest.master.originalFilename + ')' : '') + '.', { needsFile: true, filename: manifest.master?.originalFilename || '' });
  if (manifest.fulfillmentRatiosReady) return at('waiting', 'Crops ready; joining the Etsy queue…', { action: 'queue-etsy' });
  if (cropJob?.status === 'failed') return Number(entry.cropTries || 0) + 1 < CROP_TRIES
    ? at('cropping', 'The crops failed; trying them again…', { action: 'queue-crops', cropFailed: true })
    : { percent: 0, action: 'pause', ...attention('Cropping', cropJob.error || 'The PC could not make the crops.', 'Check the PC crop worker, then press Try again.') };
  if (!cropJob || cropJob.status === 'completed') return at('uploaded', 'Adding the crops to the PC\'s list…', { action: 'queue-crops' });
  const progress = Math.max(0, Math.min(100, Number(cropJob.progress) || 0));
  return at('cropping', !workerOnline ? 'Waiting for your PC: the crop worker is offline.' : cropJob.status === 'pending' ? 'Waiting for its turn on the PC.' : 'Making the crops · ' + progress + '%',
    { percent: Math.round(25 + progress * 0.55), waitingForPc: !workerOnline });
}

async function eachLimited(items, limit, work) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const index = next++; await work(items[index], index); } }));
}

export function createConverterCoordinator({ loadMap, updateMap, loadManifest, isUploaded, completeUpload, queueCrops, readCrops, readQueue, enqueue, runQueue,
  lock, workerOnline = () => true, now = () => Date.now(), log = console }) {
  let running = null, snapshot = null;
  const change = (listingId, artworkId, edit) => updateMap(map => {
    const entry = map.listings[String(listingId)];
    if (!entry || entry.artworkId !== artworkId || entry.status !== 'reserved') return false;
    edit(entry);
  });
  const pause = (item, info) => change(item.listingId, item.artworkId, entry => {
    entry.attention = { at: info.at, reason: String(info.reason).slice(0, 700), nextStep: String(info.nextStep || '').slice(0, 300), since: new Date(now()).toISOString() };
    entry.continuedAt = null;
  });

  async function facts() {
    const [map, queue, crops] = await Promise.all([loadMap(), readQueue(), readCrops()]);
    const latest = new Map(), cropJobs = new Map(crops.jobs.map(job => [job.id, job]));
    const waiting = queue.jobs.filter(job => job.status === 'queued').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    for (const job of queue.jobs) {
      const id = String(job.request.listingId), known = latest.get(id), active = ['queued', 'running'].includes(job.status);
      if (!known || active || (!['queued', 'running'].includes(known.status) && String(job.createdAt) > String(known.createdAt))) latest.set(id, { ...job, position: waiting.indexOf(job) + 1 });
    }
    return { map, latest, cropJobs };
  }
  async function describe(id, { map, latest, cropJobs }) {
    const entry = map.listings[id], job = latest.get(id) || null, item = { listingId: Number(id), artworkId: entry.artworkId, title: entry.title || '' };
    const probe = describeConversion({ entry, job, workerOnline: workerOnline() });
    if (probe.stage !== 'reserved' || probe.action) return { ...item, ...probe };
    const manifest = await loadManifest(entry.artworkId);
    const uploaded = manifest?.status !== 'ready' && await isUploaded(manifest);
    return { ...item, ...describeConversion({ entry, manifest, uploaded, job, cropJob: cropJobs.get(manifest?.cropWorkerJobId) || null, workerOnline: workerOnline() }) };
  }
  // One step for one listing, from what is saved at that moment.
  const advance = id => lock(id, async () => {
    const known = await facts();
    if (known.map.listings[id]?.status !== 'reserved') return;
    const item = await describe(id, known);
    try {
      if (item.action === 'pause') await pause(item, item);
      else if (item.action === 'complete-upload') { await completeUpload(item.artworkId); await queueCrops(item.artworkId); }
      else if (item.action === 'queue-crops') {
        if (item.cropFailed) await change(item.listingId, item.artworkId, entry => { entry.cropTries = Number(entry.cropTries || 0) + 1; });
        await queueCrops(item.artworkId);
      } else if (item.action === 'queue-etsy') { await enqueue({ listingId: item.listingId, artworkId: item.artworkId }); void runQueue(); }
    } catch (error) {
      const failure = classifyConversionFailure(error);
      log.warn('[Etsy converter] listing ' + id + ' (' + item.stage + '): ' + failure.reason);
      // A temporary one is simply tried again on the next round.
      if (!failure.temporary) await pause(item, { at: STAGES[item.stage].label, reason: failure.reason, nextStep: item.action === 'complete-upload' ? 'Choose the artwork file again.' : failure.nextStep });
    }
  });
  async function look() {
    const known = await facts(), dayAgo = now() - 24 * 3600 * 1000;
    const ids = Object.keys(known.map.listings).filter(id => {
      const entry = known.map.listings[id], job = known.latest.get(id);
      return entry.status === 'reserved' || ['queued', 'running'].includes(job?.status) || (entry.status === 'converted' && entry.startedAt && Date.parse(entry.convertedAt || 0) > dayAgo);
    });
    const items = new Array(ids.length);
    await eachLimited(ids, 6, async (id, index) => {
      try { items[index] = await describe(id, known); }
      catch (error) { items[index] = { listingId: Number(id), artworkId: known.map.listings[id].artworkId, title: known.map.listings[id].title || '', stage: 'reserved', percent: 5, action: null, message: 'Its progress could not be read just now: ' + String(error?.message || error).slice(0, 200) }; }
    });
    return items;
  }
  async function round() {
    let items = await look();
    const todo = items.filter(item => item.action);
    if (todo.length) { await eachLimited(todo, 2, item => advance(String(item.listingId))); items = await look(); }
    const count = stage => items.filter(item => item.stage === stage).length;
    const done = count('done'), needs = count('attention'), needFile = items.filter(item => item.needsFile).length;
    snapshot = { at: now(), items, counts: { total: items.length, done, attention: needs, needFile, working: items.length - done - needs } };
    return snapshot;
  }
  // Rounds never overlap; asking during one waits for it.
  const tick = () => running ||= round().finally(() => { running = null; });
  return {
    tick,
    progress: async (maxAgeMs = 5000) => snapshot && now() - snapshot.at < maxAgeMs ? snapshot : tick(),
    busy: () => Boolean(snapshot?.counts.working),
    // The conversion was confirmed, or Try again was pressed.
    resume: async listingId => {
      let artworkId = '';
      await updateMap(map => {
        const entry = map.listings[String(listingId)];
        if (entry?.status !== 'reserved') throw new Error('This listing has no unfinished conversion.');
        artworkId = entry.artworkId;
        entry.continuedAt = new Date(now()).toISOString(); entry.startedAt ||= entry.continuedAt;
        entry.attention = null; entry.cropTries = 0;
      });
      snapshot = null;
      if (running) await running.catch(() => {});
      return { artworkId, ...await tick() };
    }
  };
}
