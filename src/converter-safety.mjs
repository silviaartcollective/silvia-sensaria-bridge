// What keeps a Gelato conversion safe: one reservation at a time per listing,
// a backup of the Etsy listing before its first change and its restore, and
// which failures are worth trying again. No Etsy or R2 calls of its own: the
// server passes them in, so every step is tested with fake ones.

// Runs work for the same key one after another; other keys do not wait.
export function createKeyedLock() {
  const tails = new Map();
  return (key, work) => {
    const id = String(key), run = (tails.get(id) || Promise.resolve()).then(work, work);
    const settled = run.catch(() => {});
    tails.set(id, settled);
    void settled.then(() => { if (tails.get(id) === settled) tails.delete(id); });
    return run;
  };
}

export const CONVERSION_STAGES = Object.freeze({
  ready: 'Checking the artwork', backup: 'Saving a backup of the listing',
  updating: 'Updating Etsy', checking: 'Checking the result on Etsy', restoring: 'Restoring the old listing'
});

// Etsy accepted the change but shows something else than was sent.
export class ConversionCheckError extends Error {
  constructor(message) { super(message); this.name = 'ConversionCheckError'; }
}

const NETWORK_CODE = /^(ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|EPIPE|EHOSTUNREACH|ENETUNREACH|UND_ERR_[A-Z_]+)$/;

// { temporary, reason, nextStep }: a temporary failure is tried again by itself.
export function classifyConversionFailure(error) {
  const reason = String(error?.message || error || 'Unknown error').slice(0, 600);
  const result = (temporary, nextStep) => ({ temporary, reason, nextStep });
  if (error instanceof ConversionCheckError)
    return result(false, 'Press Retry to apply it again, or Restore old version to put the Gelato listing back.');
  if (error?.details?.needsReauthorization || /invalid_grant|refresh.?token.*(?:invalid|expired)|reconnect etsy/i.test(reason))
    return result(false, 'Reconnect Etsy, then press Retry. The artwork and crops are saved.');
  const status = Number(error?.$metadata?.httpStatusCode || 0) || Number(/\((\d{3})\)/.exec(reason)?.[1] || 0);
  if (NETWORK_CODE.test(String(error?.code || error?.cause?.code || '')) || /^(TimeoutError|AbortError)$/.test(String(error?.name || '')) ||
      [401, 408, 409, 425, 429].includes(status) || status >= 500 ||
      /fetch failed|timed? ?out|socket hang up|ENOTFOUND|EAI_AGAIN|ECONNRE|network (?:error|request)|rate.?limit|exceeded per second/i.test(reason))
    return result(true, 'Nothing to do: the app tries again by itself.');
  if (/crop/i.test(reason)) return result(false, 'Start the PC crop worker and let the crops finish, then press Retry.');
  return result(false, 'Fix the reason shown, then press Retry. The artwork and crops are saved.');
}

const CUSTOM_VARIATIONS = new Set([513, 514]);

// The listing as Etsy has it, everything a conversion changes.
export function buildConverterBackup({ listingId, artworkId, reconvert = false, listing, inventory, properties, at = new Date().toISOString() }) {
  if (Number(listing?.listing_id) !== Number(listingId) || !Array.isArray(inventory?.products) || !inventory.products.length)
    throw new Error('The Etsy listing could not be read completely, so no backup was made and nothing was changed.');
  return {
    version: 1, listingId: Number(listingId), artworkId, reconvert, at,
    listing: {
      taxonomy_id: listing.taxonomy_id ?? null, shipping_profile_id: listing.shipping_profile_id ?? null,
      shop_section_id: listing.shop_section_id ?? null, readiness_state_id: listing.readiness_state_id ?? null,
      should_auto_renew: typeof listing.should_auto_renew === 'boolean' ? listing.should_auto_renew : null,
      type: listing.listing_type || listing.type || null, description: String(listing.description || '')
    },
    inventory: JSON.parse(JSON.stringify(inventory)),
    properties: JSON.parse(JSON.stringify(properties?.results || (Array.isArray(properties) ? properties : [])))
  };
}

// A backup taken from a listing an earlier app version had already half
// converted does not hold the old variants.
export const backupHasOldVariants = backup => backup.reconvert ||
  !backup.inventory.products.some(product => String(product?.sku || '').startsWith(backup.artworkId + '-'));

// The inventory to send back. Etsy may have dropped the value IDs of custom
// variations (513, 514) once they were replaced, so those go by their text.
export function inventoryForRestore(inventory) {
  const copy = JSON.parse(JSON.stringify(inventory));
  for (const product of copy.products) for (const property of product.property_values || [])
    if (CUSTOM_VARIATIONS.has(Number(property.property_id))) property.value_ids = [];
  return copy;
}

const priceOf = price => price && typeof price === 'object' ? Number(price.amount) / Number(price.divisor || 100) : Number(price);
export function inventoryRows(inventory) {
  return (inventory?.products || []).filter(product => !product?.is_deleted).map(product => {
    const offering = (product.offerings || []).find(item => item?.is_enabled) || product.offerings?.[0] || {};
    return JSON.stringify([String(product.sku || ''), (product.property_values || []).map(p => Number(p.property_id) + '=' + (p.values || []).join('/')).sort(),
      Number(priceOf(offering.price)).toFixed(2), Boolean(offering.is_enabled)]);
  }).sort();
}
export function sameInventory(left, right) {
  const a = inventoryRows(left), b = inventoryRows(right);
  return a.length === b.length && a.every((row, index) => row === b[index]);
}

const valuesKey = property => JSON.stringify([[...(property.value_ids || [])].map(String).sort(), property.scale_id ?? null]);

// Puts a backup back on Etsy and checks it. `etsy` has getListing, getInventory,
// getProperties, updateListing, updateInventory, setProperty and deleteProperty.
export async function restoreConverterBackup(backup, etsy, { pause = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const { description, ...settings } = backup.listing, warnings = [];
  await etsy.updateListing(Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== null)));
  await etsy.updateInventory(inventoryForRestore(backup.inventory));
  const now = await etsy.getProperties(), current = new Map((now?.results || []).map(p => [Number(p.property_id), p]));
  for (const property of backup.properties) {
    const live = current.get(Number(property.property_id));
    current.delete(Number(property.property_id));
    if (live && valuesKey(live) === valuesKey(property)) continue;
    try { await etsy.setProperty(property); }
    catch (error) { if (classifyConversionFailure(error).temporary) throw error; warnings.push((property.property_name || property.property_id) + ' was not restored'); }
  }
  for (const property of current.values()) {
    try { await etsy.deleteProperty(property); }
    catch (error) { if (classifyConversionFailure(error).temporary) throw error; warnings.push((property.property_name || property.property_id) + ' was not removed'); }
  }
  if (description) await etsy.updateListing({ description });
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await pause(1000);
    if (sameInventory(await etsy.getInventory(), backup.inventory)) return { restored: true, variants: backup.inventory.products.length, warnings };
  }
  throw new ConversionCheckError('Etsy does not show all of the old variants after the restore.');
}

// Etsy calls a digital listing's type "download". Converting one would put
// print sizes and shipping on it.
export const isDigitalListing = listing => ['download', 'both'].includes(String(listing?.listing_type || listing?.type || '').toLowerCase()) || listing?.is_digital === true;
export const DIGITAL_LISTING_MESSAGE = 'This is a digital download listing. The converter only changes physical listings; nothing was changed.';

// Every listing of the shop, all pages. The ones not for sale now are loaded
// too, so the page can say why an artwork's listing cannot be converted; if
// only those cannot be read, the page still works without them.
export async function loadEveryListing(getPage) {
  const found = new Map();
  for (const states of [['active', 'draft'], ['inactive', 'sold_out', 'expired']]) await Promise.all(states.map(async state => {
    try {
      for (let offset = 0; offset < 12000; offset += 100) {
        const page = await getPage(state, offset), items = Array.isArray(page?.results) ? page.results : [];
        for (const item of items) { const id = Number(item?.listing_id); if (id && !found.has(id)) found.set(id, { ...item, state }); }
        if (items.length < 100) break;
      }
    } catch (error) { if (states.includes('active')) throw error; console.error('[converter] ' + state + ' listings: ' + String(error?.message || error)); }
  }));
  return [...found.values()];
}
