import {createHash} from 'node:crypto';
import {SILVIA_STYLES, productKeyFromVariationValues, silviaVariantSku} from './variants.mjs';
import {sameLabelInventory} from './landscape-labels.mjs';

const oldLabel = 'Matte Paper Poster';
const newLabel = SILVIA_STYLES.find(s => s.code === 'P').label;
const propertyLists = ['price_on_property','sku_on_property','quantity_on_property','readiness_state_on_property'];
const fingerprint = (id,inventory) => createHash('sha256').update(JSON.stringify([id,inventory])).digest('hex');

// The inventory endpoint replaces the complete matrix. Never rebuild it from
// the current price ladder or drop disabled combinations when changing a label.
export function paperLabelPlan(id, inventory) {
  if (!inventory?.products?.length) throw Error('No Etsy inventory.');
  const target = structuredClone(inventory);
  const artwork = new Set(), combinations = new Set();
  let changes = 0, renamed = 0, printed = 0;
  for (const product of target.products) {
    const props = product.property_values;
    const size = props?.find(v => +v.property_id === 513 && v.property_name === 'Size');
    const style = props?.find(v => +v.property_id === 514 && v.property_name === 'Product - Style');
    const offering = product.offerings?.[0];
    if (product.is_deleted || props?.length !== 2 || size?.values?.length !== 1 ||
        style?.values?.length !== 1 || product.offerings?.length !== 1 ||
        offering.is_deleted || typeof offering.is_enabled !== 'boolean' ||
        !Number.isInteger(offering.quantity) || offering.quantity < 0)
      throw Error('Nonstandard inventory. Review properties: '+props?.map(v=>v.property_name).join(', '));
    const price = offering.price;
    const usd = typeof price === 'number' ? price : price?.amount / price?.divisor;
    if (!(usd > 0) || !Number.isFinite(usd) || Math.abs(usd-Number(usd.toFixed(2))) > 1e-8 ||
        (price?.currency_code && price.currency_code !== 'USD'))
      throw Error('Unsupported price. No update.');
    const name = style.values[0];
    const isPaper = name === oldLabel;
    if (!isPaper && !SILVIA_STYLES.some(s=>s.label === name)) throw Error('Unexpected product style: '+name);
    if (name === newLabel) renamed++;
    const key = productKeyFromVariationValues(size.values[0], name);
    if (!key || combinations.has(key)) throw Error('Unrecognized or duplicate combination.');
    combinations.add(key);
    if (product.sku || offering.is_enabled) {
      const prefix = /^(SAC\d+)-/.exec(product.sku)?.[1];
      if (!prefix || product.sku !== silviaVariantSku(prefix,key)) throw Error('SKU does not match the variation.');
      artwork.add(prefix);
    }
    if (isPaper) {
      style.values = [newLabel];
      style.value_ids = [];
      changes++;
      if (offering.is_enabled) printed++;
    }
  }
  if (artwork.size !== 1 || (changes && renamed)) throw Error('Mixed artwork or paper labels.');
  return {inventory:target, changes, printed, fingerprint:fingerprint(id,inventory)};
}

export async function renamePaper({listing,shop,input,read,backup,save}) {
  const id = listing.listing_id;
  if (!id || String(shop.shop_name).toLowerCase() !== 'silviaartcollective' || +listing.shop_id !== +shop.shop_id)
    throw Error('Listing does not belong to the connected Silvia shop.');
  if (listing.state !== 'active' || listing.is_private)
    throw Error('Only public active listings are eligible.');
  const type = listing.listing_type || listing.type;
  if (type !== 'physical' || listing.is_digital || ['download','both'].includes(listing.type))
    throw Error('Physical listing required. Etsy reported '+(type || 'no type')+'.');
  const original = await read();
  const plan = paperLabelPlan(id,original);
  if (input.preview === true) return {changes:plan.changes,printed:plan.printed,
    fingerprint:plan.fingerprint,from:oldLabel,to:newLabel};
  if (input.confirm !== 'RENAME PAPER ONLY' || input.fingerprint !== plan.fingerprint)
    throw Error('Listing changed or unconfirmed. Preview again.');
  if (!plan.changes) return {changed:false};
  await backup('paper-label-backups/'+id+'/'+plan.fingerprint+'.json',original);
  if (fingerprint(id,await read()) !== plan.fingerprint) throw Error('Inventory changed during backup. Preview again.');
  await save(plan.inventory);
  const actual = await read();
  const list = (v,k) => JSON.stringify([...(v[k]||[])].map(Number).sort());
  if (!sameLabelInventory(plan.inventory,actual) ||
      propertyLists.some(k=>list(actual,k)!==list(original,k)) ||
      paperLabelPlan(id,actual).changes)
    throw Error('Etsy returned different inventory. Stop and review the saved listing.');
  return {changed:true,verified:true};
}
