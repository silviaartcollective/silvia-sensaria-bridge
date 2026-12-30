import {createHash} from 'node:crypto';

// Only the display order changes. Preserve the shop's curated metric values,
// separators and units, and never flip a previously updated label back.
const pair = /(\d+)(\s*(?:x|×|by)\s*)(\d+)/gi;
export function landscapeLabel(text) {
  return String(text).replace(pair, (s,a,sep,b) => +a < +b ? b+sep+a : s);
}
export function sizeLabelForLayout(label, layout) {
  return layout === 'landscape' ? landscapeLabel(label) : label;
}
export function catalogSize(a,b) {
  return Math.min(+a,+b)+'x'+Math.max(+a,+b);
}

export function planLandscapeLabels({inventory, artworkId, layout, listingId}) {
  if (layout !== 'landscape') throw Error('Only verified horizontal artwork is eligible.');
  if (!/^(JAC|SAC)\d+$/.test(artworkId) || !inventory?.products?.length) throw Error('Missing linked inventory.');
  const target = structuredClone(inventory);
  const changes = new Map(), sources = new Map();
  const fingerprint = createHash('sha256').update(JSON.stringify({listingId,artworkId,layout,inventory})).digest('hex');
  for (const p of target.products) {
    const size = p.property_values?.find(v=>Number(v.property_id)===513 && /^size$/i.test(v.property_name));
    if (!size || size.values?.length!==1 || p.property_values.length!==2 ||
        !p.property_values.some(v=>Number(v.property_id)===514 && /style/i.test(v.property_name)) ||
        !p.offerings?.length || p.is_deleted || p.offerings.some(o=>o.is_deleted))
      throw Error('Nonstandard variations. Review this listing manually.');
    const before = size.values[0];
    const parts = /^(\d{1,3})\s*[x×]\s*(\d{1,3})\s*cm\s*\/\s*(\d{1,2})\s*[x×]\s*(\d{1,2})\s*(?:″|"|in(?:ches)?)$/i.exec(before);
    if (!parts) throw Error('Unrecognized size label: '+before);
    const encoded = catalogSize(parts[3],parts[4]).replace('x','');
    if (p.sku || p.offerings.some(o=>o.is_enabled)) {
      const match = /^(JAC\d+|SAC\d+)-(?:P|C|FC)-(\d+)(?:-[A-Z]+)?$/i.exec(p.sku);
      if (!match || match[1].toUpperCase()!==artworkId || match[2]!==encoded)
        throw Error('SKU and size do not match this artwork. Review manually.');
    }
    const after = landscapeLabel(before);
    if (sources.has(after) && sources.get(after)!==before) throw Error('Two sizes would have the same label.');
    sources.set(after,before);
    if (after===before) continue;
    changes.set(before,after);
    size.values=[after];
    size.value_ids=[];
  }
  return {fingerprint,inventory:target,changes:[...changes].map(([from,to])=>({from,to}))};
}

export function sameLabelInventory(expected, actual) {
  const signature = inv => JSON.stringify(inv.products.map(p=>JSON.stringify([
    p.sku||'',p.property_values.map(v=>[v.property_id,v.values]),
    p.offerings.map(o=>[typeof o.price==='object'?o.price.amount/o.price.divisor:Number(o.price),
      o.quantity,o.is_enabled,o.readiness_state_id??null])
  ])).sort());
  return signature(expected)===signature(actual);
}
