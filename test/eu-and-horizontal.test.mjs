import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeSize,productKeyFromVariationValues,buildOwnSilviaInventory} from '../src/variants.mjs';
import {planLandscapeLabels,sameLabelInventory,landscapeLabel} from '../src/landscape-labels.mjs';
import {euChecks,profilesFor,checkEuPlan,euOffers} from '../src/eu-custom.mjs';
import {renderListingsPage} from '../src/listings-page.mjs';
import {renderCustomListingPage} from '../src/custom-listing-page.mjs';
import {Script} from 'node:vm';

const artworkId='SAC0042',catalog=JSON.parse(readFileSync(new URL('../config/products.json',import.meta.url)));
const build=orientation=>buildOwnSilviaInventory({artworkId,catalog,orientation,readinessStateId:9});
const label=p=>p.property_values[0].values[0];
const options={artworkId,layout:'landscape',listingId:12345};
test('Horizontal is width first in both units with unchanged underlying products',()=>{
  const old=build('portrait'),next=build('landscape');
  assert.ok(old.products.some(p=>label(p)==='75x100 cm / 30x40″'));
  assert.ok(next.products.some(p=>label(p)==='100x75 cm / 40x30″'));
  assert.equal(normalizeSize('100x75 cm / 40x30″'),'30x40');
  assert.equal(productKeyFromVariationValues('150x100 cm / 60x40″','Canvas'),'C|40x60|NONE');
  for(const [i,p] of next.products.entries()){
    assert.equal(label(p),landscapeLabel(label(old.products[i])));
    assert.equal(landscapeLabel(label(p)),label(p));
    assert.equal(p.sku,old.products[i].sku);
    assert.deepEqual(p.offerings,old.products[i].offerings);
  }
  assert.equal(label(build('panoramic').products[0]),'20x41 cm / 8x16″');
  assert.equal(label(build('square').products[0]),'13x13 cm / 5x5″');
});
test('Migration is idempotent, retains custom quantities and prices and detects stale inventory',()=>{
  const inventory=build('portrait');
  const p=inventory.products.find(p=>p.sku);
  p.offerings[0].price={amount:18522,divisor:100,currency_code:'USD'};
  p.offerings[0].quantity=27;
  const before=structuredClone(inventory);
  const plan=planLandscapeLabels({...options,inventory});
  assert.ok(plan.changes.length);
  assert.deepEqual(inventory,before);
  assert.deepEqual(plan.inventory.products.map(p=>p.offerings),inventory.products.map(p=>p.offerings));
  assert.equal(planLandscapeLabels({...options,inventory:plan.inventory}).changes.length,0);
  assert.ok(!sameLabelInventory(plan.inventory,inventory));
  p.offerings[0].quantity--;
  assert.notEqual(plan.fingerprint,planLandscapeLabels({...options,inventory}).fingerprint);
  for(const layout of ['portrait','panoramic','square',''])assert.throws(()=>planLandscapeLabels({...options,inventory,layout}));
  p.sku='unverified';
  assert.throws(()=>planLandscapeLabels({...options,inventory}),/SKU/);
});
const profile=(id,origin,dest='FR')=>({shipping_profile_id:id,title:'Delivery',origin_country_iso:origin,shipping_profile_destinations:[{destination_country_iso:dest}]});
const profiles={results:[profile(1,'CA'),profile(2,'ES'),profile(3,'DE','IT'),profile(4,'GB'),profile(5,'FR')]};
const quote=(country)=>({eligible:true,totalUsd:42,provider:'Print lab',meta:{dispatchCountries:country?[country]:[]}});
const result={suppliers:{gelato:quote(),prodigi:quote('ES'),outside:quote('GB'),unavailable:{eligible:false,totalUsd:1}}};
const req={width:28,height:40,productCode:'C',frame:'',price:301};
test('EU check filters profiles by actual origin and destination and rejects stale or mismatched confirmation',()=>{
  assert.deepEqual(profilesFor(profiles,'FR').map(x=>x.id),[2,5]);
  assert.throws(()=>profilesFor(profiles,'US'));
  assert.deepEqual(euOffers(result).map(x=>x.key),['gelato','prodigi']);
  const checks=euChecks();
  const {token}=checks.open(9,12345,req,'FR',profiles,result);
  const input={token,profileId:2,supplier:'prodigi',destination:'FR',verified:true};
  const verify=(props={},r=req,p=profiles)=>checks.verify(9,12345,r,{...input,...props},p);
  for(const invalid of [{verified:false},{profileId:1},{profileId:5},{supplier:'outside'},{destination:'IT'}])
    assert.throws(()=>verify(invalid));
  assert.throws(()=>verify({},{...req,width:25}));
  assert.throws(()=>verify({},req,[profile(2,'FR')]));
  assert.equal(verify().origin,'ES');
  assert.equal(verify({supplier:'gelato'}).quotedOrigin,'');
  assert.throws(()=>verify({supplier:'gelato',verified:false}));
  const digest=checks.preview(token,req);
  assert.throws(()=>checks.consume(token,digest,{...req,price:1}));
  checks.consume(token,digest,req);
  assert.throws(()=>checks.consume(token,digest,req));
});
test('EU order requires the matching supplier, source country and size at approval',()=>{
  const draft={request:{...req,eu:{origin:'ES',destination:'FR',supplier:'prodigi'}}};
  const plan={...req,countryCode:'FR',supplier:'prodigi'};
  checkEuPlan(draft,plan);
  checkEuPlan(null,plan);
  for(const bad of [{supplier:'gelato'},{countryCode:'IT'},{height:41},{quoteDetails:{dispatchCountries:['GB']}}])
    assert.throws(()=>checkEuPlan(draft,{...plan,...bad}));
});
test('Admin pages include both controls and valid client scripts',()=>{
  assert.match(renderListingsPage(),/id="hs-apply"/);
  assert.match(renderCustomListingPage(),/id="eu-verified"/);
  for(const file of ['custom-listing-client.js','custom-orders-client.js','listings-client.js'])
    new Script(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'));
});
