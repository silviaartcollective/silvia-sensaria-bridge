import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFulfillmentSku,eligibleRegularReceipt,rankEligibleOffers,quoteSignature,shippingAddressDigest} from '../src/regular-order-routing.mjs';
import {renderFulfillmentReviewPage} from '../src/fulfillment-review-page.mjs';
import vm from 'node:vm';
const sku='SAC0012-FC-2436-BRN';
test('converted SKU is authoritative for artwork, exact size and frame',()=>{
 assert.deepEqual(parseFulfillmentSku(sku),{sku,artworkId:'SAC0012',productCode:'FC',
 size:'24x36',width:24,height:36,frame:'Brown',finishCode:'BRN'});
 assert.equal(parseFulfillmentSku('SAC0012-P-810').size,'8x10');
 assert.throws(()=>parseFulfillmentSku('legacy-gelato_123'),/converted/);
 assert.throws(()=>parseFulfillmentSku('SAC0012-FC-2436'),/frame/i);
 assert.throws(()=>parseFulfillmentSku('SAC0012-C-2436-BLK'),/frame/i);
});
const receipt={receipt_id:312,shop_id:123,was_paid:true,country_iso:'CA',name:'Test Buyer',first_line:'100 Test Street',city:'Test City',state:'BC',zip:'V1A 1A1',transactions:[{quantity:1,sku}]};
test('fail-closed paid, shop, shipped and quantity checks',()=>{
 const order=r=>({staged:{receipt:r,source:'manual-etsy-import'},review:null});
 assert.equal(eligibleRegularReceipt(order(receipt),123).item.artworkId,'SAC0012');
 assert.throws(()=>eligibleRegularReceipt(order({...receipt,was_paid:false}),123),/paid/);
 assert.throws(()=>eligibleRegularReceipt(order({...receipt,is_shipped:true}),123),/shipped/);
 // Several items, or several of one, are one combined order.
 const two=eligibleRegularReceipt(order({...receipt,transactions:[{quantity:2,sku}]}),123);
 assert.equal(two.items.length,1);assert.equal(two.items[0].quantity,2);assert.equal(two.quantity,2);
 assert.throws(()=>eligibleRegularReceipt(order({...receipt,transactions:[{quantity:0,sku}]}),123),/quantity of 1 to 10/);
 assert.throws(()=>eligibleRegularReceipt(order({...receipt,transactions:[{quantity:11,sku}]}),123),/quantity of 1 to 10/);
 assert.throws(()=>eligibleRegularReceipt(order({...receipt,transactions:Array.from({length:11},()=>({quantity:1,sku}))}),123),/More than 10/);
 assert.throws(()=>eligibleRegularReceipt(order({...receipt,transactions:[]}),123),/no purchased items/);
 assert.throws(()=>eligibleRegularReceipt(order({...receipt,shop_id:987}),123),/another Etsy shop/);
 const used=order(receipt);used.review={supplierOrderId:'SUP-100'};
 assert.throws(()=>eligibleRegularReceipt(used,123),/already recorded/);
});
test('rank excludes unsupported, incomplete, zero-price and non-eligible offers',()=>{
 const q={suppliers:{sensaria:{provider:'Sensaria',eligible:true,status:'available',totalUsd:32,modeledLandedUsd:34},
  gelato:{provider:'Gelato',eligible:true,status:'available',totalUsd:29,modeledLandedUsd:31},
  artelo:{provider:'Artelo',eligible:false,status:'unavailable',totalUsd:5},
  printify:{provider:'Printify',eligible:true,status:'available',totalUsd:null}}};
 assert.deepEqual(rankEligibleOffers(q).map(x=>x.supplier),['gelato','sensaria']);
});
test('quote approval fingerprint changes when supplier or price changes',()=>{
 const p={receiptId:'312',shopId:'123',sku,artworkId:'SAC0012',countryCode:'CA',
 assetKey:'artworks/SAC0012/fulfillment/2x3.jpg',supplier:'gelato',quotedTotalUsd:25,
 modeledLandedUsd:27,generatedAt:'2026-10-09T00:00:00Z'};
 assert.notEqual(quoteSignature(p),quoteSignature({...p,supplier:'prodigi'}));
 assert.notEqual(quoteSignature(p),quoteSignature({...p,quotedTotalUsd:30}));
});
test('review page is readable, shows checks and never submits orders automatically',()=>{
 const html=renderFulfillmentReviewPage('Test Shop');
 assert.ok(html.includes('Supplier Fulfillment Review'));
 assert.ok(html.includes('No supplier order is ever placed automatically'));
 assert.ok(html.includes('APPROVE FOR REVIEW'));
 assert.ok(!html.includes('submit-supplier-order'));
 // The one way to send an order is the shared supplier-order panel (test/supplier-order-panel.test.mjs).
 assert.ok(html.includes('<script src="/supplier-order-client.js"></script>'));
 const m=html.match(/<script>([\s\S]*?)<\/script>/);
 assert.ok(m);assert.doesNotThrow(()=>new vm.Script(m[1]));
});

test('street and city are required and address updates invalidate the plan',()=>{
 assert.notEqual(shippingAddressDigest(receipt),shippingAddressDigest({...receipt,zip:'V2B 9Z9'}));
 assert.throws(()=>shippingAddressDigest({...receipt,first_line:''}),/address is incomplete/);
 const approved={staged:{receipt,source:'manual-etsy-import'},review:{status:'approved_for_manual_order'}};
 // Approved only: refused, but it says it is not placed yet and how to send it.
 assert.throws(()=>eligibleRegularReceipt(approved,123),/approved but not placed yet: send it to the supplier from "Order status"/);
 const submitted={...approved,review:{status:'approved_for_manual_order',approval:{supplierOrderSubmitted:true}}};
 assert.throws(()=>eligibleRegularReceipt(submitted,123),/already been placed or fulfilled/);
});
