import { randomUUID, createHash } from 'node:crypto';
export const EU = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' ');
export function profilesFor(profiles,destination) {
  if (!EU.includes(destination)) throw Error('Choose an EU destination.');
  return (profiles.results || profiles).flatMap(p=>{
    const origin=p.origin_country_iso;
    const id=Number(p.shipping_profile_id);
    if (!Number.isSafeInteger(id)||id<=0||!EU.includes(origin)||p.is_deleted) return [];
    const matches=(p.shipping_profile_destinations||[]).some(d=>
      !d.is_deleted && (d.destination_country_iso===destination ||
      (!d.destination_country_iso && ['eu','european_union'].includes(String(d.destination_region).toLowerCase()))));
    // Do not assume "everywhere else" or domestic eligibility.
    return matches?[{id,origin,name:String(p.title||'Shipping profile'),postal:String(p.origin_postal_code||'')}]:[];
  });
}
export function euOffers(result) {
  return Object.entries(result.suppliers).flatMap(([key,s])=>{
    const cost=Number(s?.totalUsd);
    if (!s?.eligible || !Number.isFinite(cost) || cost<=0) return [];
    const origins=[...new Set(s.meta?.dispatchCountries||s.meta?.fulfillmentLocations||[])];
    if(origins.some(x=>!EU.includes(x))||origins.length>1)return [];
    return [{key,provider:s.provider,cost,origin:origins[0]||''}];
  }).sort((a,b)=>a.cost-b.cost);
}
function dimensions(shopId,sourceId,r,destination){
  return JSON.stringify([shopId,sourceId,r.productCode,r.width,r.height,r.frame,destination]);
}
// Short-lived checks stay server-side. No credentials or buyer details are cached.
export function euChecks(){
  const checks=new Map();
  function open(shopId,sourceId,request,destination,profiles,result){
    const options=profilesFor(profiles,destination),offers=euOffers(result);
    const token=randomUUID();
    for(const [id,c] of checks)if(c.until<=Date.now())checks.delete(id);
    if(checks.size>=150)checks.delete(checks.keys().next().value);
    checks.set(token,{until:Date.now()+600000,key:dimensions(shopId,sourceId,request,destination),offers,options});
    return {token,options,offers,partial:!!result.partial};
  }
  function verify(shopId,sourceId,request,input,profiles){
    const {token,destination,supplier,profileId,verified}=input;
    const check=checks.get(token);
    if(!check||check.until<=Date.now()||check.key!==dimensions(shopId,sourceId,request,destination))
      throw Error('Run the EU supplier check again for this artwork, size and destination.');
    const offer=check.offers.find(s=>s.key===supplier);
    const profile=profilesFor(profiles,destination).find(p=>p.id===profileId);
    if(!profile||!check.options.some(p=>JSON.stringify(p)===JSON.stringify(profile)))
      throw Error('The EU shipping profile is missing or changed. Check suppliers again.');
    if(!offer||(offer.origin && offer.origin!==profile.origin))
      throw Error('Choose an eligible supplier matching the EU shipping profile.');
    if(verified!==true)throw Error('Confirm the supplier will dispatch this exact product from the selected origin.');
    return {destination,supplier,provider:offer.provider,cost:offer.cost,quotedOrigin:offer.origin,
      profileId,origin:profile.origin,profileName:profile.name,confirmed:true};
  }
  function preview(token,plan){
    const check=checks.get(token);
    if(!check)throw Error('Run the EU check again.');
    check.digest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
    return check.digest;
  }
  function consume(token,digest,plan){
    const check=checks.get(token);
    if(!digest||!check||check.until<=Date.now()||check.digest!==digest||
       createHash('sha256').update(JSON.stringify(plan)).digest('hex')!==digest)
      throw Error('The draft details changed or expired. Preview the draft again.');
    checks.delete(token);
  }
  return {open,verify,preview,consume};
}
export function checkEuPlan(saved,plan){
  const eu=saved?.request?.eu;
  if(!eu)return;
  const r=saved.request;
  if(eu.destination!==plan.countryCode||eu.supplier!==plan.supplier||r.productCode!==plan.productCode||
     r.width!==Number(plan.width)||r.height!==Number(plan.height)||r.frame!==(plan.frame||'')||
     (saved.artworkId&&saved.artworkId!==plan.artworkId)||
     (plan.quoteDetails?.dispatchCountries||plan.quoteDetails?.fulfillmentLocations||[]).some(country=>country!==eu.origin))
    throw Error('The supplier plan must match the EU draft, including its destination, product, artwork and dispatch origin.');
}
