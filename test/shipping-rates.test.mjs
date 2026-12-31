import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { rateManager, rateSnapshot, planRates, rateScenario, compareWithRate, pricedWithRate } from '../src/shipping-rates.mjs';
import { renderShippingProfilePage } from '../src/shipping-profile-page.mjs';
import { renderSupplierComparisonPage } from '../src/supplier-comparison-page.mjs';
import { renderPricingPage } from '../src/pricing-page.mjs';
import {profitScenarioPolicy} from '../src/retail-margin.mjs';

const defaults=JSON.parse(readFileSync(new URL('../config/etsy-shipping-profile.json',import.meta.url)));
const jp={code:'JP',first:'14.99',extra:'7.99'};
const kr={code:'KR',first:'19.99',extra:'9.99'};
function fixture(){
  const session={shop:{shop_id:321,currency_code:'USD'},scope:'shops_r shops_w'};
  const ca={shipping_profile_destination_id:4,destination_country_iso:'CA',primary_cost:0,secondary_cost:0};
  const fr={shipping_profile_destination_id:5,destination_country_iso:'FR',primary_cost:{amount:640,divisor:100,currency_code:'USD'},secondary_cost:3,min_delivery_days:5,max_delivery_days:12};
  const response={results:[{title:defaults.title.replace(' Sensaria ',' '),shipping_profile_id:42,shipping_profile_destinations:[ca,fr]}]};
  const calls=[];
  let stored;
  const manager=rateManager({defaults,sessionFor:async()=>session,profiles:async()=>response,
    get:async()=>structuredClone(stored),put:async(k,v)=>{assert.equal(k,'shipping-rates/321/draft.json');stored=structuredClone(v)},
    missing:()=>false,add:x=>calls.push(['add',x]),update:x=>calls.push(['update',x]),
    create:x=>{calls.push(['create',x]);return {shipping_profile_id:55}},remove:x=>calls.push(['remove',x])});
  const save=async rates=>manager.action({action:'save',...await manager.load(),rates,postal:'A1A 1A1'});
  return {manager,save,session,response,fr,calls};
}

test('draft and preview never write to Etsy, even with shop access',async()=>{
  const {manager,save,calls}=fixture();
  const view=await save([jp,kr,{code:'CA',first:0,extra:0}]);
  assert.equal(view.snapshot.profileId,42);
  assert.equal(view.snapshot.countries.length,20);
  assert.equal((await manager.load()).draft.changes.length,2);
  assert.equal((await manager.scenario('JP','draft')).usd,14.99);
  assert.equal((await manager.scenario('JP','live')).usd,0);
  assert.equal((await manager.scenario('FR','draft')).usd,6.4);
  await assert.rejects(manager.action({destinations:['FR']}),/Reload/);
  await assert.rejects(manager.action({action:'apply',revision:view.revision,confirm:true}),/preview/);
  const preview=await manager.action({action:'preview',revision:view.revision});
  assert.deepEqual(preview.changes.map(c=>c.code),['JP','KR']);
  await assert.rejects(manager.action({action:'apply',id:preview.id,revision:view.revision}),/preview/);
  assert.deepEqual(calls,[]);
});
test('require a reviewed exact diff and extra consent for paid to zero',async()=>{
  const {manager,save,calls}=fixture();
  const {revision}=await save([jp,{code:'FR',first:0,extra:3}]);
  const preview=async()=>(await manager.action({action:'preview',revision})).id;
  const args={action:'apply',confirm:true,revision};
  await assert.rejects(manager.action({...args,id:await preview()}),/zero/);
  assert.equal(calls.length,0);
  const input={...args,id:await preview(),confirmZero:true};
  await manager.action(input);
  assert.deepEqual(calls.map(([kind,p])=>[kind,p.shippingProfileId,p.primaryCost,p.secondaryCost]),[['add',42,14.99,7.99],['update',42,0,3]]);
  assert.equal(calls[1][1].shippingProfileDestinationId,5);
  assert.equal(calls[1][1].minDeliveryDays,undefined);
  await assert.rejects(manager.action(input));
  assert.equal(calls.length,2);
});
test('stale Etsy fees and revisions block publishing',async()=>{
  const {manager,save,fr,calls}=fixture();
  const {revision}=await save([{code:'FR',first:9,extra:1}]);
  const {id}=await manager.action({action:'preview',revision});
  fr.secondary_cost=7;
  await assert.rejects(manager.action({action:'apply',revision,id,confirm:true}));
  await assert.rejects(manager.scenario('FR','draft'));
  await save([]);
  await assert.rejects(manager.action({action:'preview',revision}));
  assert.equal(calls.length,0);
});
test('missing or invalid prices cannot silently become free',async()=>{
  const {manager,session,response}=fixture();
  const {snapshot}=await manager.load();
  for(const extra of [null,undefined,'',false,-1,NaN,'1.234','6junk','1e3'])assert.throws(()=>planRates(snapshot,[{...jp,extra}],defaults));
  assert.throws(()=>planRates(snapshot,[jp,jp],defaults));
  assert.throws(()=>planRates(snapshot,[{...jp,code:'ZZ'}],defaults));
  assert.throws(()=>rateSnapshot(defaults,session,{count:3,...response}));
  assert.throws(()=>rateSnapshot(defaults,session,response,'new'));
});
test('only reviewed new profiles include a domestic destination',async()=>{
  const {response,manager,save,calls}=fixture();
  response.results=[];
  let view=await save([kr]);
  await assert.rejects(manager.action({action:'preview',revision:view.revision}),/domestic/);
  assert.equal(calls.length,0);
  const {revision}=await save([kr,{code:'CA',first:5,extra:1}]);
  const {id}=await manager.action({action:'preview',revision});
  await manager.action({action:'apply',id,revision,confirm:true});
  assert.deepEqual(calls.map(([kind,p])=>[kind,p.destinationCountryIso,p.primaryCost]),[['create','CA',5],['add','KR',19.99]]);
});
test('profit includes the first rate and reserves fees on collected revenue without mutating quotes',()=>{
  const result={rows:[{productCode:'P',size:'8x10',winner:'Prodigi',winnerTotalUsd:20,suppliers:{prodigi:{provider:'Prodigi',eligible:true,totalUsd:20}}}]};
  const a=compareWithRate(result,{usd:0}).rows[0], b=compareWithRate(result,{usd:10}).rows[0];
  assert.equal(b.profitScenario.contributionUsd,b.suppliers.prodigi.estimatedProfit.contributionUsd);
  assert.ok(Math.abs(b.profitScenario.contributionUsd-a.profitScenario.contributionUsd-(10-profitScenarioPolicy().etsyFeeReservePercent/10))<0.02);
  assert.equal(result.rows[0].profitScenario,undefined);
  assert.equal(pricedWithRate([{salePriceUsd:30,trueFulfillmentCostUsd:22}],{usd:5})[0].profitAfterTaxUsd,13);
  assert.equal(rateScenario({currency:'CAD',countries:[{code:'CA',live:{first:profitScenarioPolicy().cadPerUsd*10}}]},null,'CA','live').usd,10);
});
test('shipping, comparison and pricing screens compile and expose rate controls',()=>{
  const pages=[renderShippingProfilePage(),renderSupplierComparisonPage(),renderPricingPage()];
  for(const html of pages)for(const [,code] of html.matchAll(/<script>([^]*?)<\/script>/g))new Script(code);
  assert.match(pages[0],/Preview Etsy changes/);
  assert.match(pages[1],/South Korea/);
  assert.match(pages[1],/Japan/);
  assert.match(pages[2],/Edit shipping by country/);
});
