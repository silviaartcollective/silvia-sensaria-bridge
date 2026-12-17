import {parseFulfillmentSku,shippingAddressDigest,quoteSignature,planItems} from './regular-order-routing.mjs';

// assignedTo: the supplier the order was moved to ("Move this order to another
// supplier"): an order moved to Sensaria uses its prepared recommendation's
// items, address and crops, whichever supplier that recommendation named.
export function validateSensariaCsvOrder(order,receipt,shopId,{assignedTo=''}={}) {
  const review=order?.review||{};
  const plan=review.regularPlan;
  const forSensaria=String(plan?.supplier||'').toLowerCase()==='sensaria'||String(assignedTo).toLowerCase()==='sensaria';
  if(String(review.classification||'')!=='regular' ||
     !['awaiting_supplier_approval','approved_for_manual_order'].includes(String(review.status||'')) ||
     !plan || !forSensaria) {
    throw new Error('An active Sensaria supplier recommendation is required before downloading its CSV.');
  }
  if(plan.signature!==quoteSignature(plan))
    throw new Error('Supplier recommendation integrity check failed. Refresh the quote.');
  if(review.supplierOrderId || review.approval?.supplierOrderSubmitted)
    throw new Error('This order was already submitted to a supplier; duplicate CSV preparation is blocked.');
  if(receipt?.was_paid!==true && receipt?.is_paid!==true)
    throw new Error('Etsy no longer confirms that the order is paid.');
  if(receipt?.was_canceled||receipt?.is_canceled||receipt?.is_cancelled ||
     /cancel(?:ed|led)/i.test(String(receipt?.status||'')))
    throw new Error('Cancelled Etsy orders cannot produce a supplier CSV.');
  if(receipt?.was_shipped||receipt?.is_shipped ||
     (Array.isArray(receipt?.shipments) && receipt.shipments.length))
    throw new Error('This Etsy order is already shipped.');
  const id=String(receipt?.receipt_id||receipt?.id||'');
  if(!/^[1-9]\d{0,19}$/.test(id) || String(plan.receiptId)!==id ||
     String(plan.shopId)!==String(shopId) ||
     (receipt.shop_id && String(receipt.shop_id)!==String(shopId)))
    throw new Error('Etsy receipt does not match the authorized shop and recommendation.');
  // Every item of a combined order is one CSV row; each must match the plan.
  const lines=Array.isArray(receipt?.transactions)?receipt.transactions:[];
  const items=planItems(plan);
  if(!lines.length || lines.length!==items.length)
    throw new Error('Etsy purchase details changed. Refresh supplier recommendation before CSV download.');
  const parsedLines=lines.map(line=>parseFulfillmentSku(line.sku));
  const changed=parsedLines.some((parsed,index)=>{
    const item=items[index];
    return String(item.sku)!==parsed.sku||String(item.artworkId)!==parsed.artworkId||String(item.size)!==parsed.size||
      String(item.productCode)!==parsed.productCode||Number(item.quantity||1)!==Number(lines[index].quantity||1);
  });
  if(changed ||
     String(plan.countryCode)!==String(receipt.country_iso||'').toUpperCase() ||
     plan.addressDigest!==shippingAddressDigest(receipt))
    throw new Error('Etsy purchase details changed. Refresh supplier recommendation before CSV download.');
  const parsed=parsedLines[0];
  // A quote's short-lived price estimate is not a production-file expiry:
  // the CSV is downloaded for manual submission, never an automatic purchase.
  // Payment, address, SKU, provider, plan signature and duplicate-order safety
  // remain validated above even when the estimated supplier price is stale.
  const quoteExpired=Number.isFinite(Date.parse(plan.expiresAt)) &&
    Date.now()>Date.parse(plan.expiresAt);
  return {plan,parsed,quoteExpired};
}
