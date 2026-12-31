import { randomUUID } from 'node:crypto';
import { loadRetailCatalogLookup, profitScenarioPolicy, withEstimatedMargin, withSupplierProfits } from './retail-margin.mjs';

function check(condition, message) {
  if (!condition) throw new Error(message);
}
const round = value => Math.round((value + Number.EPSILON) * 100) / 100;
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

function amount(value) {
  check(['number','string'].includes(typeof value) && /^(0|[1-9]\d{0,5})(\.\d{1,2})?$/.test(String(value)),
    'Enter a nonnegative rate with up to two decimal places in both fields.');
  return Number(value);
}
function money(value, currency) {
  if (value && typeof value === 'object') {
    check(value.currency_code === currency && Number.isSafeInteger(value.amount) &&
      Number.isSafeInteger(value.divisor) && value.divisor > 0, 'Cannot verify the existing Etsy price or currency.');
    return amount(value.amount / value.divisor);
  }
  return amount(value);
}

export function rateSnapshot(defaults, session, response, selected) {
  const list = response?.results ?? response;
  check(Array.isArray(list) && !(response?.count > list.length), 'Incomplete Etsy profile list. Reload before editing.');
  const preferred=[defaults.title,defaults.title.replace(' Sensaria ',' ')];
  const choices=list.filter(p=>p.shipping_profile_id && p.profile_type!=='calculated')
    .map(p=>({id:p.shipping_profile_id,title:p.title}));
  const preferredId=preferred.map(t=>choices.find(p=>String(p.title).trim()===t.trim())?.id).find(Boolean);
  const id=selected==='new'?null:(selected || preferredId);
  check(id || !preferredId, 'A shipping profile already exists. Select it instead.');
  check(!id || choices.some(p=>String(p.id)===String(id)),'The selected fixed profile is unavailable. Reload the page.');
  const profile=id?list.find(p=>String(p.shipping_profile_id)===String(id)):null;
  const destinations = profile ? profile.shipping_profile_destinations : [];
  check(Array.isArray(destinations) && (!profile || (profile.shipping_profile_id && destinations.length)),
    'Etsy did not return the existing destinations. Reload before editing.');
  const currency = session.shop.currency_code || destinations.find(d=>d.primary_cost?.currency_code)?.primary_cost.currency_code;
  check(session.shop.shop_id && ['USD','CAD'].includes(currency), 'Cannot verify the Etsy shop currency (USD or CAD).');
  const catalog = new Map(defaults.destinations.map(d=>[d.countryIso,d.name]));
  catalog.set('JP','Japan');
  catalog.set('KR','South Korea');
  const live = {};
  for (const d of destinations) {
    const code = String(d.destination_country_iso || '').toUpperCase();
    if (!catalog.has(code)) continue;
    check(!live[code] && d.shipping_profile_destination_id, 'Cannot identify a unique destination for '+code+'.');
    live[code] = {
      id:d.shipping_profile_destination_id,
      first:money(d.primary_cost,currency), extra:money(d.secondary_cost,currency),
      minDays:d.min_delivery_days ?? null, maxDays:d.max_delivery_days ?? null
    };
  }
  return {
    shopId:session.shop.shop_id, profileId:profile?.shipping_profile_id ?? null, title:profile?.title || defaults.title, choices, allowNew:!preferredId,
    currency, origin:profile?.origin_country_iso || defaults.originCountryIso, postal:profile?.origin_postal_code || '',
    countries:Array.from(catalog,([code,name])=>({code,name,live:live[code] || null})),
    otherCount:destinations.length-Object.keys(live).length,
    canWrite:String(session.scope || '').split(/\s+/).includes('shops_w')
  };
}

export function planRates(snapshot, input, defaults) {
  check(Array.isArray(input) && input.length <= snapshot.countries.length, 'Choose the countries to edit.');
  const seen = new Set();
  const changes = [];
  for (const row of input) {
    const country = snapshot.countries.find(c=>c.code===row?.code);
    check(country && !seen.has(row.code), 'Unknown or duplicate country.');
    seen.add(row.code);
    const {code,name,live} = country;
    const first = amount(row.first), extra = amount(row.extra);
    if (live && live.first===first && live.extra===extra) continue;
    const timing = code===snapshot.origin ? defaults.domesticDelivery : defaults.internationalDelivery;
    changes.push({code,name,live,first,extra,
      minDays:live ? live.minDays : timing.minDays, maxDays:live ? live.maxDays : timing.maxDays,
      reset:Boolean(live && ((live.first>0 && !first)||(live.extra>0 && !extra)))});
  }
  return changes;
}

// These numbers are for single-item planning only. Routing and purchase decisions never read a draft.
export function rateScenario(snapshot, draft, code, mode) {
  const country = snapshot.countries.find(c=>c.code===code);
  const proposed = mode==='draft' && draft?.changes.find(c=>c.code===code);
  const rate = proposed || country?.live;
  const source = proposed ? 'Saved draft' : rate ? 'Etsy' : 'No country rate · free assumption';
  const first = rate?.first ?? 0;
  const fx = profitScenarioPolicy().cadPerUsd;
  check(snapshot.currency==='USD' || fx>0, 'Missing CAD conversion rate.');
  const usd = snapshot.currency==='USD' ? first : round(first/fx);
  return {usd,source,first,currency:snapshot.currency,profile:snapshot.title};
}

export function compareWithRate(result, shipping) {
  const lookup = loadRetailCatalogLookup();
  const policy = {...profitScenarioPolicy(), customerShippingUsd:shipping.usd,
    note:shipping.source+' · first item only. Includes estimated Etsy fees. Excludes advertising and refunds.'};
  return {...result,configuration:{...result.configuration,marginPolicy:policy,shipping},
    rows:result.rows.map(row=>{
      const priced=withSupplierProfits(withEstimatedMargin(row,lookup,policy),lookup,policy);
      const winner=Object.values(priced.suppliers || {}).find(s=>s.provider===priced.winner);
      const p=priced.profitScenario;
      if(p && winner?.estimatedProfit){
        // The provider estimate includes the fixed listing fee as well.
        p.contributionUsd=winner.estimatedProfit.contributionUsd;
        p.contributionCad=round(p.contributionUsd*policy.cadPerUsd);
        p.qualified=p.contributionUsd>=p.minimumUsd;
        priced.marginStatus=p.qualified?'estimated-pass':'review';
      }
      return {...priced,shipping};
    })};
}

export function pricedWithRate(rows, shipping) {
  return rows.map(row=>{
    const revenue=round(row.salePriceUsd+shipping.usd);
    const out={...row,customerShippingUsd:shipping.usd,totalCustomerRevenueUsd:revenue};
    for(const [key,cost] of [['profitBeforeTax',row.totalFulfillmentCostBeforeTaxUsd],['profitAfterTax',row.trueFulfillmentCostUsd]]){
      const profit=Number.isFinite(cost)?round(revenue-cost):null;
      out[key+'Usd']=profit;
      out[key+'Margin']=profit===null || !revenue ? null : profit/revenue;
    }
    return {...out,profitUsd:out.profitBeforeTaxUsd,profitMarginOnProductPrice:out.profitBeforeTaxMargin};
  });
}

export function rateManager({defaults,sessionFor,profiles,get,put,missing,create,add,update,remove}){
  const previews=new Map();
  let busy=false;

  async function read(selected){
    const session=await sessionFor();
    const auth={shopId:session.shop.shop_id,keystring:session.keystring,sharedSecret:session.sharedSecret,accessToken:session.accessToken};
    const key='shipping-rates/'+auth.shopId+'/draft.json';
    let stored;
    try{stored=await get(key)}catch(error){if(!missing(error))throw error}
    const response=await profiles(auth);
    const savedId=stored?.binding?.[1];
    const current=(response.results ?? response).some(p=>p.shipping_profile_id===savedId)?savedId:undefined;
    const snapshot=rateSnapshot(defaults,session,response,selected || current);
    const binding=[snapshot.shopId,snapshot.profileId,snapshot.currency];
    const draft=stored && same(stored.binding,binding) ? stored : null;
    const stale=Boolean(stored?.changes?.length && (!draft || draft.changes.some(row=>
      !same(row.live,snapshot.countries.find(c=>c.code===row.code)?.live))));
    return {auth,key,binding,view:{snapshot,draft,stale,revision:stored?.revision || ''}};
  }

  async function scenario(code,mode){
    const {view}=await read();
    check(mode!=='draft'||!view.stale,'Etsy changed. Review and save the shipping draft again.');
    return rateScenario(view.snapshot,view.draft,code,mode);
  }

  async function action(body){
    check(!busy,'A shipping change is in progress. Reload and try again.');
    check(['save','preview','apply'].includes(body?.action),'Reload the shipping editor and review a draft first.');
    busy=true;
    try{
      const {auth,key,binding,view}=await read(body.profile);
      const {snapshot,draft,revision,stale}=view;
      check(body.revision===revision,'The saved draft changed. Reload before continuing.');
      if(body.action==='save'){
        check(same(body.snapshot,snapshot),'Etsy changed. Reload the current rates before saving.');
        const changes=planRates(snapshot,body.rates,defaults);
        const postal=snapshot.profileId ? snapshot.postal : String(body.postal || '').trim();
        const next={binding,postal,changes,revision:randomUUID(),savedAt:new Date().toISOString()};
        await put(key,next);
        previews.clear();
        return {...view,draft:next,revision:next.revision,stale:false};
      }
      check(!stale && draft?.changes.length,'Save a current draft with at least one change.');
      const changes=planRates(snapshot,draft.changes,defaults);
      check(same(changes,draft.changes),'The draft is out of date. Review the rates again.');
      if(!snapshot.profileId){
        check(draft.postal && changes.some(c=>c.code===snapshot.origin),'Creating a profile requires a postal code and a domestic rate.');
      }
      const signature=JSON.stringify([snapshot,draft]);
      if(body.action==='preview'){
        const id=randomUUID();
        for(const [token,p] of previews) if(p.until<Date.now()) previews.delete(token);
        if(previews.size>=50) previews.delete(previews.keys().next().value);
        previews.set(id,{signature,until:Date.now()+600000});
        return {id,changes};
      }
      const preview=previews.get(body.id);
      previews.delete(body.id);
      check(snapshot.canWrite && body.confirm===true && preview?.signature===signature && preview.until>Date.now(),
        'Etsy access or rates changed, or the preview expired. Review again.');
      check(!changes.some(c=>c.reset)||body.confirmZero===true,'Confirm replacing paid shipping with zero.');
      const done=[];
      let profileId=snapshot.profileId;
      try{
        for(const row of changes.slice().sort((a,b)=>Number(b.code===snapshot.origin)-Number(a.code===snapshot.origin))){
          const args={...auth,primaryCost:row.first,secondaryCost:row.extra};
          if(!profileId){
            const made=await create({...args,title:snapshot.title,originCountryIso:snapshot.origin,
              originPostalCode:draft.postal,destinationCountryIso:row.code,minDeliveryDays:row.minDays,maxDeliveryDays:row.maxDays});
            profileId=made.shipping_profile_id;
            check(profileId,'Etsy did not return the new profile ID.');
          }else if(row.live){
            await update({...args,shippingProfileId:profileId,shippingProfileDestinationId:row.live.id});
          }else{
            await add({...args,shippingProfileId:profileId,destinationCountryIso:row.code,
              minDeliveryDays:row.minDays,maxDeliveryDays:row.maxDays});
          }
          done.push(row.code);
        }
      }catch(error){
        if(!snapshot.profileId && profileId){
          try{await remove({...auth,shippingProfileId:profileId})}
          catch{throw Error('Could not undo partial profile creation. Check Etsy and reload.')}
          throw Error('New profile creation rolled back. '+error.message);
        }
        throw Error('Check Etsy and reload before retrying. Completed countries: '+(done.join(', ')||'none confirmed')+'. '+error.message);
      }
      try{await put(key,{binding:[snapshot.shopId,profileId,snapshot.currency],changes:[],revision:randomUUID()})}
      catch{throw Error('Etsy updated. Could not clear the draft. Reload before continuing.')}
      return {done};
    }finally{busy=false}
  }
  return {load:async selected=>(await read(selected)).view,action,scenario};
}
