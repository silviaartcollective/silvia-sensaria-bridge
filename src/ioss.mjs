// Etsy's IOSS number (EU Import One-Stop Shop). Etsy collects the buyer's VAT
// on orders to the EU and Northern Ireland up to €150, and the carrier must be
// given this number so the buyer is not charged VAT again at the door. The
// supplier order APIs the app uses have no documented field for it, so the
// app shows it on the order preview and holds automatic submission instead.
export const DEFAULT_ETSY_IOSS = 'IM3720000224';
export const EU_COUNTRIES = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE']);
// Where each supplier ships from (ISO country).
export const SUPPLIER_ORIGINS = { artelo: 'US', lumaprints: 'US', printshrimp: 'GB' };
const SUPPLIER_NAMES = { artelo: 'Artelo', lumaprints: 'Lumaprints', printshrimp: 'PrintShrimp', printify: 'Printify' };

export const etsyIossNumber = (env = process.env) => String(env.ETSY_IOSS_NUMBER || '').trim() || DEFAULT_ETSY_IOSS;
const northernIreland = (country, zip) => country === 'GB' && /^\s*BT\d/i.test(String(zip || ''));

// The destination needs IOSS when the parcel enters the EU VAT area from
// outside it: an EU country from anywhere, or Northern Ireland (EU rules for
// goods) from outside the UK. A UK supplier shipping to Northern Ireland is a
// UK parcel with no customs.
export function iossRequired({ supplier, country, zip }) {
  const to = String(country || '').trim().toUpperCase(), from = SUPPLIER_ORIGINS[supplier] || '';
  if (EU_COUNTRIES.has(to)) return !EU_COUNTRIES.has(from);
  if (northernIreland(to, zip)) return from !== 'GB';
  return false;
}

export function iossNote({ supplier, country, zip, env = process.env }) {
  if (!iossRequired({ supplier, country, zip })) return '';
  const name = SUPPLIER_NAMES[supplier] || supplier;
  return `This order ships into the EU VAT area: ${name} must give the carrier Etsy's IOSS number ${etsyIossNumber(env)} ` +
    `(and the order value in euros from the Etsy order page), or the buyer may be charged VAT twice. The app cannot send it through ` +
    `${name}'s order system: place this order in the ${name} dashboard if it has an IOSS box, or send the number to ${name} support with the order reference.`;
}
export const iossHoldReason = supplier => `Ships into the EU VAT area and needs Etsy's IOSS number, which the app cannot send to ${SUPPLIER_NAMES[supplier] || supplier}: place it by hand.`;
