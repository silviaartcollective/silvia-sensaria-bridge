import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {paperLabelPlan,renamePaper} from '../src/paper-label.mjs';
import {buildOwnSilviaInventory,productKeyFromVariationValues} from '../src/variants.mjs';
import {renderListingsPage} from '../src/listings-page.mjs';
const catalog=JSON.parse(readFileSync(new URL('../config/products.json',import.meta.url),'utf8'));
const before='Matte Paper Poster',after='Fine Art Print – Matte Paper';
const build=orientation=>buildOwnSilviaInventory({artworkId:'SAC0009',catalog,readinessStateId:100,orientation});
const legacy=orientation=>JSON.parse(JSON.stringify(build(orientation)).replaceAll(after,before));
for(const orientation of ['portrait','landscape','square','panoramic']){
 test('Only paper wording changes for '+orientation,()=>{
  const inv=legacy(orientation), original=structuredClone(inv);
  const plan=paperLabelPlan(7,inv);
  assert.equal(plan.printed,orientation==='square'?9:orientation==='panoramic'?5:12);
  assert.deepEqual(plan.inventory,build(orientation));
  assert.deepEqual(original,inv);
  assert.equal(paperLabelPlan(7,plan.inventory).changes,0);
 });
}
test('Existing and new labels map to the same product key',()=>{
 for(const label of [before,after])assert.equal(productKeyFromVariationValues('12x16',label),'P|12x16|NONE');
 assert.match(renderListingsPage(),/id="pp-scan"/);
});
test('Keep existing live prices, stock and size IDs while clearing only the old style ID',()=>{
 const inv=legacy('portrait'), [p]=inv.products;
 p.property_values[0].value_ids=[72];p.property_values[1].value_ids=[73];
 p.offerings[0].price={amount:3563,divisor:100,currency_code:'USD'};
 p.offerings[0].quantity=32;
 const updated=paperLabelPlan(8,inv).inventory.products[0];
 assert.deepEqual(updated.offerings,p.offerings);
 assert.deepEqual(updated.property_values[0],p.property_values[0]);
 assert.deepEqual(updated.property_values[1],{...p.property_values[1],value_ids:[],values:[after]});
});
test('Reject mixed or invalid combinations',()=>{
 for(const fail of [p=>p.sku='JAC0009-P-57',p=>p.property_values[1].values=[after],p=>p.sku='SAC0009-C-57',p=>p.offerings[0].price=3.456]){
  const inv=legacy('portrait');fail(inv.products[0]);assert.throws(()=>paperLabelPlan(7,inv));
 }
});
test('No write until confirmed and backed up. Verify the actual result',async()=>{
 let inv=legacy('portrait');const calls=[];
 const ops={listing:{listing_id:7,shop_id:2,state:'active',type:'physical'},shop:{shop_name:'SilviaArtCollective',shop_id:2},
  read:async()=>structuredClone(inv),backup:async(key,v)=>{assert.deepEqual(v,inv);calls.push('backup');},
  save:async v=>{calls.push('save');inv=v;}};
 const preview=await renamePaper({...ops,input:{preview:true}});
 const input={confirm:'RENAME PAPER ONLY',fingerprint:preview.fingerprint};
 await assert.rejects(renamePaper({...ops,input:{}}));
 await assert.rejects(renamePaper({...ops,input,listing:{...ops.listing,state:'draft'}}));
 await assert.rejects(renamePaper({...ops,input,shop:{...ops.shop,shop_name:'Other'}}));
 inv.products[0].offerings[0].quantity--;
 await assert.rejects(renamePaper({...ops,input}),/changed/);
 inv.products[0].offerings[0].quantity++;
 assert.deepEqual(calls,[]);
 await assert.rejects(renamePaper({...ops,input,backup:async()=>{throw Error('backup failed');}}),/backup failed/);
 assert.deepEqual(calls,[]);
 assert.ok((await renamePaper({...ops,input})).verified);
 assert.deepEqual(calls,['backup','save']);
 inv=legacy('portrait');
 await assert.rejects(renamePaper({...ops,input,save:async()=>{}}),/different inventory/);
});
test('Read Etsy listing_type, excluding digital, private and cross-shop listings',async()=>{
 const listing={listing_id:7,shop_id:2,state:'active',listing_type:'physical'};
 const ops={shop:{shop_name:'SilviaArtCollective',shop_id:2},input:{preview:true},read:async()=>legacy('portrait')};
 assert.equal((await renamePaper({...ops,listing})).printed,12);
 for(const patch of [{listing_type:'download',type:'physical'},{listing_type:'both'},{is_digital:true},{type:'download'},{is_private:true},{shop_id:3},{listing_type:null}])
   await assert.rejects(renamePaper({...ops,listing:{...listing,...patch}}));
});
