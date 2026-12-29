import crypto from 'node:crypto';
import { getShopListings, getShopSections, updateListing } from './etsy.mjs';
import { sectionUrl } from './ai-seo.mjs';
import { repairShopText } from './listing-templates.mjs';

export const OLD_THICKNESS = '(Thickness: 2 cm)';
export const NEW_THICKNESS = '(Thickness: 1.25" / 3.2 cm)';

export function normalizeReplacement(options = {}) {
  const findText = options.findText == null ? OLD_THICKNESS : String(options.findText);
  const replaceText = options.replaceText == null ? NEW_THICKNESS : String(options.replaceText);
  if (!findText.trim() || findText.length > 4000) {
    throw new Error('Find text must contain 1–4000 characters and cannot be blank.');
  }
  if (replaceText.length > 10000) {
    throw new Error('Replacement text must not exceed 10,000 characters.');
  }
  if (findText === replaceText) throw new Error('Find and replacement text are identical.');
  return { findText, replaceText };
}

// Literal, case-sensitive find/replace. Only the matching text changes.
export function replaceDescriptionText(description, options = {}) {
  const { findText, replaceText } = normalizeReplacement(options);
  return String(description ?? '').replaceAll(findText, replaceText);
}
export function reviseCanvasThickness(description) {
  return replaceDescriptionText(description);
}
const fingerprint = value => crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 20);
function credentials(session) {
  return {
    shopId: session.shop.shop_id,
    keystring: session.keystring,
    sharedSecret: session.sharedSecret,
    accessToken: session.accessToken
  };
}
export async function activeListings(session, state = 'active') {
  const listings = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await getShopListings({ ...credentials(session), state, limit: 100, offset });
    const rows = Array.isArray(page?.results) ? page.results : [];
    listings.push(...rows);
    if (rows.length < 100) break;
    if (offset >= 4900) throw new Error('More than 5000 listings found; scan limit reached.');
  }
  return listings;
}
export function proposedUpdate(listing, options = {}) {
  const { findText, replaceText } = normalizeReplacement(options);
  const id = Number(listing?.listing_id);
  const oldText = String(listing?.description ?? '');
  const start = oldText.indexOf(findText);
  if (!Number.isSafeInteger(id) || id <= 0 || start < 0) return null;
  const newText = oldText.replaceAll(findText, replaceText);
  if (!newText.trim()) return null;
  if (newText.length > 13000) return null;
  return {
    listingId: id,
    title: String(listing.title || 'Untitled'),
    before: findText,
    after: replaceText,
    context: oldText.slice(Math.max(0, start - 90), Math.min(oldText.length, start + findText.length + 90)),
    previewContext: newText.slice(Math.max(0, start - 90), Math.min(newText.length, start + replaceText.length + 90)),
    hash: fingerprint(oldText + '\u0000' + findText + '\u0000' + replaceText),
    occurrenceCount: oldText.split(findText).length - 1,
    currentLength: oldText.length,
    updatedLength: newText.length
  };
}
export async function previewDescriptionUpdates(session, options = {}) {
  const { findText, replaceText } = normalizeReplacement(options);
  const listings = await activeListings(session);
  const matches = [];
  const tooLong = [];
  for (const listing of listings) {
    const description = String(listing?.description ?? '');
    if (!description.includes(findText)) continue;
    if (description.replaceAll(findText, replaceText).length > 13000 ||
        !description.replaceAll(findText, replaceText).trim()) {
      tooLong.push({ listingId: listing.listing_id, title: String(listing.title || 'Untitled') });
      continue;
    }
    const change = proposedUpdate(listing, { findText, replaceText });
    if (change) matches.push(change);
  }
  return {
    scanned: listings.length,
    matches,
    skipped: tooLong,
    from: findText,
    to: replaceText,
    note: 'Read-only exact text preview. All other description content stays unchanged.'
  };
}
export async function applyDescriptionUpdates(session, selections, options = {}) {
  const { findText, replaceText } = normalizeReplacement(options);
  if (!Array.isArray(selections) || !selections.length || selections.length > 500) {
    throw new Error('Select between 1 and 500 matching active listings.');
  }
  const requested = new Map();
  for (const row of selections) {
    const id = Number(row?.listingId);
    const hash = String(row?.hash || '');
    if (!Number.isSafeInteger(id) || id <= 0 || !/^[a-f0-9]{20}$/.test(hash)) {
      throw new Error('Invalid listing selection. Refresh the preview.');
    }
    if (requested.has(id)) throw new Error('Duplicate listing selection.');
    requested.set(id, hash);
  }
  const current = await activeListings(session);
  const eligible = new Map(current.map(item => [Number(item.listing_id), item]));
  const results = [];
  let updated = 0;
  for (const [id, hash] of requested.entries()) {
    const listing = eligible.get(id);
    const change = proposedUpdate(listing, { findText, replaceText });
    if (!change || change.hash !== hash) {
      results.push({ listingId: id, ok: false, error: 'Listing or replacement text changed after preview. Scan again.' });
      continue;
    }
    try {
      await updateListing({ ...credentials(session), listingId: id, listing: {
        description: replaceDescriptionText(listing.description, { findText, replaceText })
      } });
      updated += 1;
      results.push({ listingId: id, ok: true, title: change.title, occurrences: change.occurrenceCount });
    } catch (error) {
      results.push({ listingId: id, ok: false, error: String(error.message || error).slice(0, 300) });
    }
  }
  return { selected: requested.size, updated, failed: requested.size - updated, results };
}


// One click: this shop's name and links in every active and draft listing.
const shopListings = async session => [...await activeListings(session), ...await activeListings(session, 'draft')];
// Each listing's own shop section: its name and link belong under "MORE ART FROM …".
async function sectionOf(session) {
  const sections = (await getShopSections(credentials(session)))?.results || [], known = sections.map(item => String(item.shop_section_id));
  return listing => { const found = sections.find(item => String(item.shop_section_id) === String(listing?.shop_section_id || ''));
    return found ? { title: found.title, url: sectionUrl(session.shop.shop_name, found.shop_section_id), known } : null; };
}
function shopTextChange(listing, section = null) {
  const id = Number(listing?.listing_id), change = repairShopText(listing?.description, section);
  if (!change || !Number.isSafeInteger(id) || id <= 0 || !change.after.trim() || change.after.length > 13000) return null;
  // The first changed line and the lines around it.
  const old = change.before.split('\n'), next = change.after.split('\n'), at = Math.max(0, old.findIndex((line, i) => line !== next[i]));
  return { listingId: id, title: String(listing.title || 'Untitled'), context: old.slice(Math.max(0, at - 1), at + 3).join('\n'), previewContext: next.slice(Math.max(0, at - 1), at + 3).join('\n'),
    hash: fingerprint(change.before + '\u0000' + change.after), occurrenceCount: old.filter((line, i) => line !== next[i]).length,
    currentLength: change.before.length, updatedLength: change.after.length, after: change.after };
}
export async function previewShopText(session) {
  const [listings, section] = await Promise.all([shopListings(session), sectionOf(session)]);
  return { scanned: listings.length, noSection: listings.filter(listing => !section(listing)).length, matches: listings.map(listing => shopTextChange(listing, section(listing))).filter(Boolean).map(({ after, ...row }) => row), skipped: [] };
}
export async function applyShopText(session, selections) {
  if (!Array.isArray(selections) || !selections.length || selections.length > 100) throw new Error('Select between 1 and 100 listings.');
  const [listings, section] = await Promise.all([shopListings(session), sectionOf(session)]);
  const current = new Map(listings.map(item => [Number(item.listing_id), item])), results = [];
  for (const row of selections) {
    const id = Number(row?.listingId), change = shopTextChange(current.get(id), section(current.get(id)));
    if (!change || change.hash !== String(row?.hash || '')) { results.push({ listingId: id, ok: false, error: 'The listing changed after the preview. Scan again.' }); continue; }
    try { await updateListing({ ...credentials(session), listingId: id, listing: { description: change.after } }); results.push({ listingId: id, ok: true, title: change.title }); }
    catch (error) { results.push({ listingId: id, ok: false, error: String(error.message || error).slice(0, 300) }); }
  }
  const updated = results.filter(row => row.ok).length;
  return { selected: results.length, updated, failed: results.length - updated, results };
}
