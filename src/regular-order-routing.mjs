import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readOrder,saveReview,paidReceipt,validReceiptId} from './custom-order-store.mjs';
import {lookupCustomSize} from './custom-size-lookup.mjs';
import {resolveProviderArtworkAsset} from './fulfillment-assets.mjs';
import {artworkObjectExists} from './r2.mjs';
import {withConfirmedSkus} from './old-order-sku.mjs';

const PREFIX='SAC';
// Catalog is authoritative, including newly mapped sizes outside the old SKU list.
const PRODUCTS=JSON.parse(readFileSync(new URL('../config/products.json',import.meta.url),'utf8'));
const SIZES=[...new Set(Object.keys(PRODUCTS).map(key=>key.split('|')[1]))];
const FRAME={NAT:'Natural',BRN:'Brown',BLK:'Black',WHT:'White'};
const money=n=>Math.round((n+Number.EPSILON)*100)/100;
const MAX_ORDER_LINES=10,MAX_LINE_QUANTITY=10;
// Suppliers that charge shipping once per order (only the first item pays it):
// a combined order costs every item's price plus one shipping charge.
export const SHIPPING_PER_ORDER=new Set(['printshrimp']);
// A plan's items: every purchased item with its quantity and production crop.
// Plans made before combined orders name one item at the top level.
export function planItems(plan){
 if(Array.isArray(plan?.items)&&plan.items.length)return plan.items;
 return plan?.sku||plan?.artworkId?[{sku:plan.sku||'',artworkId:plan.artworkId,productCode:plan.productCode,size:plan.size,frame:plan.frame||'',quantity:1,
  assetKey:plan.assetKey,assetRatio:plan.assetRatio,assetWidth:plan.assetWidth,assetHeight:plan.assetHeight}]:[];
}
const itemsKey=items=>items.map(i=>String(i.sku)+'x'+Number(i.quantity||1)).join(',');
const words=v=>String(v??'').trim();
export function shippingAddressDigest(receipt) {
 const fields=['name','first_line','second_line','city','state','zip','country_iso'];
 if(!words(receipt?.first_line)||!words(receipt?.city)||!words(receipt?.country_iso))
   throw new Error('Etsy shipping address is incomplete. Verify it manually before preparing supplier fulfillment.');
 return crypto.createHash('sha256').update(
   JSON.stringify(fields.map(key=>words(receipt[key]).toLowerCase()))
 ).digest('hex');
}
export function parseFulfillmentSku(sku){
  const value=words(sku).toUpperCase();
  const match=new RegExp('^('+PREFIX+'[0-9]{4,})-(FC|P|C)-([0-9]{2,4})(?:-(NAT|BRN|BLK|WHT))?$').exec(value);
  if(!match)throw new Error('This item does not have a converted '+PREFIX+' variant SKU. Review fulfillment manually.');
  const [,artworkId,productCode,encoded,finishCode]=match;
  const size=SIZES.find(s=>s.replace('x','')===encoded);
  if(!size)throw new Error('Size in converted SKU is not in the approved product catalog.');
  if((productCode==='FC'&&!finishCode)||(productCode!=='FC'&&finishCode))
    throw new Error('Framed canvas SKU must include a known frame colour; non-framed products must not include one.');
  const key=productCode+'|'+size+'|'+(finishCode||'NONE');
  if(!PRODUCTS[key]?.friendlySku)
    throw new Error('Purchased format, size and finish are not mapped to a verified supplier product. Review manually.');
  const [width,height]=size.split('x').map(Number);
  return {sku:value,artworkId,productCode,size,width,height,frame:finishCode?FRAME[finishCode]:'',finishCode:finishCode||'NONE'};
}
export function eligibleRegularReceipt(order,expectedShopId) {
  // Lines of an old Gelato order carry the SKU confirmed for them.
  const receipt=withConfirmedSkus(order?.staged?.receipt||{},order?.review);
  if(receipt.was_paid!==true&&receipt.is_paid!==true)throw new Error('Etsy must explicitly confirm this receipt was paid.');
  if(!paidReceipt(receipt,order?.staged?.source)||receipt.is_canceled||receipt.was_canceled||receipt.is_cancelled)
    throw new Error('Canceled or unpaid receipts cannot enter fulfillment.');
  if(receipt.is_shipped===true||receipt.was_shipped===true||(receipt.shipments||[]).length>0)
    throw new Error('Etsy already considers the receipt shipped; no new supplier order should be placed.');
  if(receipt.shop_id&&String(receipt.shop_id)!==String(expectedShopId))
    throw new Error('This receipt belongs to another Etsy shop.');
  if(order?.review?.classification==='custom')throw new Error('Custom purchases must use Custom Orders.');
  // Approved only: nothing was bought yet (Approve never orders anything).
  if(order?.review?.status==='approved_for_manual_order'&&!order?.review?.approval?.supplierOrderSubmitted&&!order?.review?.supplierOrderId)
    throw new Error('This order is approved but not placed yet: send it to the supplier from "Order status" below (Preview, then Submit), or place it yourself on the supplier\'s site and record it.');
  if(['approved_for_manual_order','manually_ordered','supplier_submitted','submitted','fulfilled'].includes(order?.review?.status))
    throw new Error('The order has already been placed or fulfilled. Do not submit another.');
  if(order?.review?.approval?.supplierOrderSubmitted || order?.review?.supplierOrderId)
    throw new Error('Supplier order already recorded for this receipt.');
  const transactions=Array.isArray(receipt.transactions)?receipt.transactions:[];
  // Several items go to one supplier as one combined order (one parcel).
  if(!transactions.length)throw new Error('This receipt has no purchased items.');
  if(transactions.length>MAX_ORDER_LINES)
    throw new Error('More than '+MAX_ORDER_LINES+' different items in one order; review this order manually.');
  const quantities=transactions.map(t=>Number(t.quantity));
  if(quantities.some(q=>!Number.isSafeInteger(q)||q<1||q>MAX_LINE_QUANTITY))
    throw new Error('Each item needs a quantity of 1 to '+MAX_LINE_QUANTITY+' for safe routing; review this order manually.');
  const countryCode=words(receipt.country_iso).toUpperCase();
  if(!/^[A-Z]{2}$/.test(countryCode))
    throw new Error('Etsy shipping country is missing or invalid. Verify the destination before quoting.');
  const addressDigest=shippingAddressDigest(receipt);
  const items=transactions.map((t,index)=>({...parseFulfillmentSku(t.sku),quantity:quantities[index],listingId:t.listing_id||null}));
  return {receiptId:validReceiptId(receipt.receipt_id||receipt.id),countryCode,item:items[0],items,
    buyer:words(receipt.name)||'Etsy buyer',quantity:quantities.reduce((a,b)=>a+b,0),addressDigest,sourceListingId:transactions[0].listing_id||null};
}
export function rankEligibleOffers(lookup) {
 const choices=Object.entries(lookup?.suppliers||{}).flatMap(([key,v])=>{
   const quote=Number(v?.totalUsd),modeled=Number(v?.modeledLandedUsd??v?.totalUsd);
   if(!v?.eligible||v?.status!=='available'||!Number.isFinite(quote)||quote<=0||
      !Number.isFinite(modeled)||modeled<=0)return [];
   return [{supplier:key,provider:v.provider||key,quotedTotalUsd:money(quote),
     modeledLandedUsd:money(modeled),shippingUsd:v.shippingCost??null,
     currency:'USD',basis:words(v.basis),quoteDetails:v.meta||{}}];
 });
 return choices.sort((a,b)=>a.modeledLandedUsd-b.modeledLandedUsd);
}
export function quoteSignature(plan) {
 return crypto.createHash('sha256').update(JSON.stringify({
  receiptId:plan.receiptId,shopId:plan.shopId,sku:plan.sku,
  countryCode:plan.countryCode,addressDigest:plan.addressDigest,artworkId:plan.artworkId,assetKey:plan.assetKey,
  supplier:plan.supplier,cost:plan.quotedTotalUsd,modeled:plan.modeledLandedUsd,
  generatedAt:plan.generatedAt,
  // Combined orders sign every item; a one-item plan signs as it always did.
  ...(Array.isArray(plan.items)&&plan.items.length>1?{items:plan.items.map(i=>[i.sku,i.quantity,i.assetKey])}:{})
 })).digest('hex');
}
// The suppliers that can make every item, with the combined order's cost:
// item costs added up, except that a supplier charging shipping once per order
// (PrintShrimp) pays one shipping charge for the whole order.
export function combineOffers(lines){
 const byLine=lines.map(line=>new Map(rankEligibleOffers(line.live).map(offer=>[offer.supplier,offer])));
 const offers=[];
 for(const [supplier,first] of byLine[0]){
   if(!byLine.every(map=>map.has(supplier)))continue;
   const parts=byLine.map((map,index)=>({offer:map.get(supplier),quantity:Number(lines[index].quantity||1)}));
   let quote=parts.reduce((sum,{offer,quantity})=>sum+offer.quotedTotalUsd*quantity,0);
   let modeled=parts.reduce((sum,{offer,quantity})=>sum+offer.modeledLandedUsd*quantity,0);
   const ships=parts.map(({offer})=>Number(offer.shippingUsd));
   let shippingScope='per-item';
   if(SHIPPING_PER_ORDER.has(supplier)&&ships.every(n=>Number.isFinite(n)&&n>=0)){
     const paid=parts.reduce((sum,{quantity},index)=>sum+ships[index]*quantity,0),once=ships[0];
     quote-=paid-once;modeled-=paid-once;shippingScope='once-per-order';
   }
   offers.push({...first,quotedTotalUsd:money(quote),modeledLandedUsd:money(modeled),shippingScope,
     itemQuotes:parts.map(({offer,quantity})=>({quotedTotalUsd:offer.quotedTotalUsd,shippingUsd:offer.shippingUsd,quantity}))});
 }
 return offers.sort((a,b)=>a.modeledLandedUsd-b.modeledLandedUsd);
}
export async function prepareRegularRoute(receiptId,shopId){
 const order=await readOrder(receiptId);
 const {item,items,countryCode,buyer,addressDigest,sourceListingId}=eligibleRegularReceipt(order,shopId);
 // Every item's production crop and live quotes.
 const lines=[];
 for(const it of items){
   const asset=await resolveProviderArtworkAsset({artworkId:it.artworkId,size:it.size});
   if(!(await artworkObjectExists(asset.key)))
     throw new Error('Artwork crop'+(items.length>1?' of '+it.artworkId+' '+it.size:'')+' is marked ready but the image is missing from R2.');
   const live=await lookupCustomSize({
     countryCode,productCode:it.productCode,width:it.width,height:it.height,
     frame:it.frame,shippingMode:'included'
   });
   lines.push({item:it,asset,live,quantity:it.quantity});
 }
 const asset=lines[0].asset;
 const eligible=lines.length===1&&lines[0].quantity===1?rankEligibleOffers(lines[0].live):combineOffers(lines);
 if(!eligible.length)throw new Error(lines.length>1
   ?'No supplier can make every item in this order with a complete production + shipping quote. Review manually.'
   :'No supplier returned a complete eligible production + shipping quote. Review manually.');
 const winner=eligible[0],generatedAt=new Date().toISOString();
 const plan={
  version:1,receiptId:validReceiptId(receiptId),shopId:String(shopId),
  buyer,sourceListingId,addressDigest,sku:item.sku,artworkId:item.artworkId,
  productCode:item.productCode,size:item.size,frame:item.frame,countryCode,
  assetKey:asset.key,assetRatio:asset.ratio,assetWidth:asset.width,assetHeight:asset.height,
  items:lines.map(({item:it,asset:a,quantity},index)=>({sku:it.sku,artworkId:it.artworkId,productCode:it.productCode,size:it.size,
    frame:it.frame||'',quantity,assetKey:a.key,assetRatio:a.ratio,assetWidth:a.width,assetHeight:a.height,
    ...(winner.itemQuotes?{quotedTotalUsd:winner.itemQuotes[index].quotedTotalUsd,shippingUsd:winner.itemQuotes[index].shippingUsd??null}:{})})),
  supplier:winner.supplier,provider:winner.provider,quotedTotalUsd:winner.quotedTotalUsd,
  modeledLandedUsd:winner.modeledLandedUsd,shippingUsd:winner.shippingUsd,
  ...(winner.shippingScope?{shippingScope:winner.shippingScope}:{}),
  alternatives:eligible.map(v=>({supplier:v.supplier,provider:v.provider,
    quotedTotalUsd:v.quotedTotalUsd,modeledLandedUsd:v.modeledLandedUsd})),
  quoteBasis:winner.basis,quoteDetails:winner.quoteDetails,
  generatedAt,expiresAt:new Date(Date.now()+30*60*1000).toISOString(),
  submissionStatus:'not_submitted',reviewRequired:true
 };
 plan.signature=quoteSignature(plan);
 const review={...order.review,classification:'regular',status:'awaiting_supplier_approval',
  regularPlan:plan,approval:null,
  automaticRouting:{status:'ready',preparedAt:generatedAt,supplier:plan.supplier},updatedAt:generatedAt};
 await saveReview(receiptId,review);
 return {plan,review};
}
export async function approveRegularRoute(receiptId,shopId,input){
 const order=await readOrder(receiptId);
 const current=eligibleRegularReceipt(order,shopId);
 const review=order.review,plan=review?.regularPlan;
 if(review?.status!=='awaiting_supplier_approval'||!plan)
   throw new Error('Prepare a regular-order quote before approval.');
 if(plan.signature!==quoteSignature(plan))
   throw new Error('Stored supplier recommendation was modified. Rebuild the quote.');
 if(plan.shopId!==String(shopId)||plan.receiptId!==validReceiptId(receiptId) ||
  itemsKey(planItems(plan))!==itemsKey(current.items)||plan.countryCode!==current.countryCode||
  plan.addressDigest!==current.addressDigest)
   throw new Error('The Etsy order changed since preparation. Rebuild the quote.');
 if(Date.now()>Date.parse(plan.expiresAt)||!Number.isFinite(Date.parse(plan.expiresAt)))
   throw new Error('The quote is older than 30 minutes. Refresh prices first.');
 if(input?.confirm!=='APPROVE FOR REVIEW'||
    input?.addressVerified!==true||input?.artworkVerified!==true||
    input?.variantVerified!==true||input?.priceVerified!==true)
   throw new Error('Verify Etsy address, artwork/crop, supplier variant and quoted total.');
 for(const it of planItems(plan)){
   const currentAsset=await resolveProviderArtworkAsset({artworkId:it.artworkId,size:it.size});
   if(currentAsset.key!==it.assetKey||!(await artworkObjectExists(it.assetKey)))
     throw new Error('The fulfillment artwork'+(planItems(plan).length>1?' of '+it.artworkId:'')+' has changed or disappeared. Rebuild the quote.');
 }
 const now=new Date().toISOString();
 const approved={...review,status:'approved_for_manual_order',
   updatedAt:now,approval:{approvedAt:now,method:'review_only',
     supplierOrderSubmitted:false,planSignature:plan.signature}};
 await saveReview(receiptId,approved);
 return approved;
}
