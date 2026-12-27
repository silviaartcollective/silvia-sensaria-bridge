// The supplier-order panel for one Etsy receipt, on the Orders and Supplier
// Fulfillment Review pages: Diagnose and Preview Artelo order only read;
// Submit sends that one order to Artelo once it is approved, authorized in
// Render and confirmed here. See docs/supplier-submission-safety.md.
(()=>{'use strict';
const line=(label,value)=>label+': '+(value===''||value==null?'—':value);
const money=value=>value==null||!Number.isFinite(Number(value))?'—':'$'+Number(value).toFixed(2);
async function api(path,body){
 const opts=body===undefined?{cache:'no-store'}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)};
 const res=await fetch(path,opts);
 const data=await res.json().catch(()=>({error:'Server returned an invalid response (HTTP '+res.status+').'}));
 if(!res.ok||data.ok===false)throw Error(data.error||'Request failed (HTTP '+res.status+').');
 return data;
}
function diagnosisText(d){
 if(!d.imported)return line('Imported','no · '+(d.error||''));
 const s=d.submission,live=d.liveSubmission||{};
 return [
  line('Imported','yes · '+(d.importedAt||'')+' · '+(d.importSource||'')),
  line('Paid on Etsy',d.paid?'yes':'no'),
  line('Shipped / canceled',(d.shipped?'shipped':'not shipped')+' · '+(d.canceled?'canceled':'not canceled')),
  line('Listing / SKU',(d.listingId||'')+' · '+(d.sku||'')),
  line('Variations',(d.variations||[]).join('; ')),
  line('Product',d.product?d.product.productCode+' '+d.product.size+(d.product.frame?' '+d.product.frame:''):''),
  line('Artwork',d.artwork?d.artwork.key+' ('+d.artwork.width+'×'+d.artwork.height+', '+d.artwork.orientation+')':''),
  line('Destination',d.destination),
  line('Review status',d.reviewStatus),
  line('Selected supplier',d.plan?d.plan.provider+' · quote '+money(d.plan.quotedTotalUsd):''),
  line('Approval',d.approval?(d.approval.method||'')+' · supplier order submitted: '+(d.approval.supplierOrderSubmitted?'yes':'no'):'none'),
  line('Supplier submission',s?s.provider+' · '+s.state+(s.lastError?' · '+s.lastError:''):'none (never sent to any supplier)'),
  line('Supplier order ID',d.supplierOrderId),
  line('Live submission',(live.masterEnabled?'master on':'master off')+' · '+(live.arteloEnabled?'Artelo on':'Artelo off')+' · '+
    (live.receiptAuthorized?'receipt authorized':'receipt not authorized')+((live.ignoredVariables||[]).length?' · ignored: '+live.ignoredVariables.join(', '):'')),
  live.note||'',
  ...((d.problems||[]).length?['Problems:',...d.problems.map(p=>' • '+p)]:['No problems found.'])
 ].join('\n');
}
function previewText(p){
 const a=p.payload?.customerAddress||{},item=p.payload?.items?.[0]?.productInfo||{},c=p.expectedCost||{},pc=c.arteloPriceCheck;
 return [
  line('Artelo order reference',p.payload?.orderId),
  line('Product',[item.catalogProductId,item.paperType,item.frameStyle,item.size,item.orientation].filter(Boolean).join(' · ')),
  line('Artwork',p.artwork?p.artwork.key+' ('+p.artwork.width+'×'+p.artwork.height+')':''),
  line('Ship to',[a.name,a.street1,a.street2,a.city,a.state,a.zipcode,a.countryCode].filter(Boolean).join(', ')),
  line('Approved quote',money(c.approvedQuoteUsd)+' (with reserve '+money(c.approvedModeledUsd)+')'),
  line('Artelo price check',pc?money(pc.total)+' '+(pc.currency||'')+' = production '+money(pc.productionCost)+' + shipping '+money(pc.shippingCost)+' + tax '+money(pc.taxes):'not run'),
  ...(p.customsNote?['Customs (IOSS): '+p.customsNote]:[]),
  line('Submission record',p.submission?p.submission.provider+' · '+p.submission.state:'none'),
  ...((p.blockers||[]).length?['Blocked:',...p.blockers.map(b=>' • '+b)]:['No blockers.']),
  ...((p.switches||[]).length?['Not authorized yet:',...p.switches.map(b=>' • '+b)]:['Authorized for this one order.'])
 ].join('\n');
}
// PrintShrimp's preview: its order format (customerInfo, products) and price check.
function printShrimpPreviewText(p){
 const a=p.payload?.customerInfo||{},item=p.payload?.products?.[0]||{},c=p.expectedCost||{},pc=c.printShrimpPriceCheck;
 return [
  line('Product',[item.type,item.paper_type,item.size].filter(Boolean).join(' · ')),
  line('Artwork',p.artwork?p.artwork.key+' ('+p.artwork.width+'×'+p.artwork.height+', '+p.artwork.orientation+
   (p.artwork.sizeBytes?', '+(p.artwork.sizeBytes/1048576).toFixed(1)+' MB':'')+')'+(p.artwork.replacedLargeCrop?' · used instead of '+p.artwork.replacedLargeCrop+' (over 50 MB)':''):''),
  line('PrintShrimp order reference',p.payload?.external_order_number),
  line('Ship to',[a.name,a.address1,a.address2,a.city,a.state,a.zip,a.country].filter(Boolean).join(', ')),
  line('Approved quote',money(c.approvedQuoteUsd)+' (with reserve '+money(c.approvedModeledUsd)+')'),
  line('PrintShrimp price now',pc?(pc.total!=null&&Number.isFinite(pc.total)?pc.total.toFixed(2)+' '+(pc.currency||'')+' (product '+pc.product+' + shipping '+pc.shipping+')':'—')+(pc.totalUsd!=null?' ≈ '+money(pc.totalUsd):''):'not run'),
  ...(p.customsNote?['Customs (IOSS): '+p.customsNote]:[]),
  line('Submission record',p.submission?p.submission.provider+' · '+p.submission.state:'none'),
  ...((p.blockers||[]).length?['Blocked:',...p.blockers.map(b=>' • '+b)]:['No blockers.']),
  ...((p.switches||[]).length?['Not authorized yet:',...p.switches.map(b=>' • '+b)]:['Authorized for this one order.'])
 ].join('\n');
}
function lumaprintsPreviewText(p){
 const r=p.recipient||{},c=p.expectedCost||{};
 return [
  ...(p.items||[]).map((i,n)=>line('Item '+(n+1),(i.quantity>1?i.quantity+' × ':'')+i.artworkId+' '+i.size+' · '+(i.product||'no Lumaprints product')+
   (i.options?.length?' ('+i.options.join(', ')+')':'')+(i.printedAs?' · printed '+i.printedAs:'')+(i.totalUsd!=null?' · '+money(i.totalUsd):'')+
   (i.artwork?'\n    artwork '+i.artwork.key+' ('+i.artwork.width+'×'+i.artwork.height+')':'')+(i.imageCheck?'\n    Lumaprints image check: '+i.imageCheck:''))),
  line('Lumaprints order reference',p.reference),
  line('Ship to',[[r.firstName,r.lastName].filter(Boolean).join(' '),r.addressLine1,r.addressLine2,r.city,r.state,r.zipCode,r.country].filter(Boolean).join(', ')),
  ...(p.shipping?[line('Shipping to this address',p.shipping.method+(p.shipping.carrier?' ('+p.shipping.carrier+')':'')+(p.shipping.cost!=null?' · '+p.shipping.cost:'')+(p.shipping.note?' · Lumaprints says: '+p.shipping.note:''))]:[]),
  line('Lumaprints price',money(c.lumaprintsQuoteUsd)+(c.approvedQuoteUsd!=null?' (approved '+money(c.approvedQuoteUsd)+')':'')+' · product + shipping as quoted live'),
  ...(p.customsNote?['Customs (IOSS): '+p.customsNote]:[]),
  line('Submission record',p.submission?p.submission.provider+' · '+p.submission.state:'none'),
  ...((p.blockers||[]).length?['Blocked:',...p.blockers.map(b=>' • '+b)]:['No blockers.']),
  ...((p.switches||[]).length?['Not authorized yet:',...p.switches.map(b=>' • '+b)]:['Authorized for this one order.'])
 ].join('\n');
}
// Printify's price for the order, and what it will make.
function printifyPreviewText(p){
 const a=p.address||{},c=p.expectedCost||{};
 return [
  ...(p.items||[]).map((i,n)=>line('Item '+(n+1),(i.quantity>1?i.quantity+' × ':'')+i.artworkId+' '+i.size+' · '+i.product+' · '+i.variant+' · made by '+i.printer+' · '+money(i.productionUsd)+
   '\n    artwork '+i.artwork.key+' ('+i.artwork.width+'×'+i.artwork.height+')')),
  line('Ship to',[[a.first_name,a.last_name].filter(Boolean).join(' '),a.address1,a.address2,a.city,a.region,a.zip,a.country].filter(Boolean).join(', ')),
  line('Price',c.totalUsd!=null?money(c.totalUsd)+' = production '+money(c.productionUsd)+' + shipping '+money(c.shippingUsd)+', before tax':'not known'),
  ...(p.customsNote?['Customs (IOSS): '+p.customsNote]:[]),
  ...((p.blockers||[]).length?['Cannot be ordered yet:',...p.blockers.map(b=>' • '+b)]:[]),
  ...((p.switches||[]).length?['Switched off in Render:',...p.switches.map(b=>' • '+b)]:[])
 ].join('\n');
}
const SUPPLIER_LABELS={artelo:'Artelo',printshrimp:'PrintShrimp',lumaprints:'Lumaprints'};
const SUPPLIER_SWITCHES={artelo:'ARTELO_FULFILLMENT_ENABLED',printshrimp:'PRINTSHRIMP_FULFILLMENT_ENABLED',lumaprints:'LUMAPRINTS_FULFILLMENT_ENABLED'};
// mount(root, { receipt: () => '<receipt id>', report: (message, isError) => {} });
// the handle's showArtelo(false) leaves only Diagnose, for orders another
// supplier fulfills.
const MOVE_SUPPLIERS=[['lumaprints','Lumaprints'],['sensaria','Sensaria'],['printshrimp','PrintShrimp'],['artelo','Artelo'],['prodigi','Prodigi'],
 ['gelato','Gelato'],['printify','Printify'],['printful','Printful'],['gooten','Gooten']];
function mount(root,{receipt,report:pageReport}){
 if(!root)return null;
 root.innerHTML='<div data-so="old-sku" hidden style="border:1px solid #b8934f;border-radius:8px;padding:12px;margin:6px 0;font-size:13px"></div>'+
  '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">'+
  '<button type="button" data-so="diagnose">Diagnose this order</button>'+
  '<button type="button" data-so="preview" data-artelo>Preview Artelo order</button>'+
  '<button type="button" data-so="verify" data-artelo>Check Artelo status</button>'+
  '<button type="button" data-so="ps-preview">Preview PrintShrimp order</button>'+
  '<button type="button" data-so="ps-verify">Check PrintShrimp status</button>'+
  '<button type="button" data-so="lm-preview">Preview Lumaprints order</button>'+
  '<button type="button" data-so="lm-verify">Check Lumaprints status</button>'+
  '<button type="button" data-so="pf-order" style="background:#303a30;color:#fff;border-color:#303a30">Order with Printify</button>'+
  '<button type="button" data-so="pf-verify">Check Printify status</button></div>'+
  '<div data-so="status" role="status" aria-live="polite" style="font-size:13px;margin:4px 0"></div>'+
  '<pre data-so="out" hidden style="white-space:pre-wrap;background:#f6f5f0;padding:12px;border-radius:8px;font-size:13px;margin:8px 0"></pre>'+
  '<div data-so="submit-box" hidden><p data-so="submit-note" style="color:#835d2c;background:#f6edda;padding:10px 12px;border-radius:8px;font-size:13px"></p>'+
  '<label style="display:block;padding:6px 0;font-size:13px"><input type="checkbox" data-so="dashboard"> <span data-so="dashboard-label"></span></label>'+
  '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">'+
  '<button type="button" data-so="submit" style="background:#303a30;color:#fff;border-color:#303a30">Submit this order to Artelo</button></div></div>'+
  // Moving the order to another supplier (assigned elsewhere, or cancelled there).
  '<details data-so="move-box" style="margin-top:10px;font-size:13px"><summary style="cursor:pointer;font-weight:600">Move this order to another supplier</summary>'+
  '<p data-so="move-note" style="margin:8px 0;color:#555">For an order assigned to one supplier (e.g. its Sensaria CSV was downloaded) that is going to another, or that the supplier cancelled. Cancel it with the first supplier before you order it anywhere else.</p>'+
  '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select data-so="move-to" aria-label="New supplier" style="padding:9px;border:1px solid #ccc;border-radius:8px">'+
  '<option value="">Choose the new supplier…</option>'+MOVE_SUPPLIERS.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'+
  '<button type="button" data-so="move">Move order</button></div></details>';
 const el=name=>root.querySelector('[data-so="'+name+'"]');
 // The supplier the submit step sends to: the last one previewed.
 // phrase: what the server needs to hear, for the order that was previewed.
 let supplier='artelo',phrase='';
 const useSupplier=name=>{
  supplier=name;phrase='';const label=SUPPLIER_LABELS[name];
  el('submit-note').textContent='Sends this ONE order to '+label+' for production and payment. It needs FULFILLMENT_LIVE_SUBMISSION_ENABLED and '+
   SUPPLIER_SWITCHES[name]+' set to true and this receipt listed in SUPPLIER_SUBMISSION_ALLOWED_RECEIPTS (or all) in Render. No other order is sent, and a failed or uncertain submission is never repeated on its own.';
  el('dashboard-label').textContent='I checked the '+label+' dashboard and it has no order for this receipt.';
  el('submit').textContent='Submit this order to '+label;
 };
 useSupplier('artelo');
 const out=text=>{el('out').hidden=false;el('out').textContent=text;};
 // Each message shows beside the panel and in the page's own status line.
 const report=(message,failed)=>{el('status').textContent=message;el('status').style.color=failed?'#a33':'';pageReport?.(message,failed);};
 let busy=false;
 const run=fn=>async()=>{
  if(busy)return;busy=true;
  for(const b of root.querySelectorAll('button'))b.disabled=true;
  try{await fn(receipt())}catch(error){report(String(error?.message||error),true)}
  finally{busy=false;for(const b of root.querySelectorAll('button'))b.disabled=false;}
 };
 const path=(id,action)=>'/api/fulfillment-review/'+encodeURIComponent(id)+'/'+action;
 el('diagnose').addEventListener('click',run(async id=>{
  const d=await api(path(id,'diagnose'));out(diagnosisText(d.diagnosis));report('Diagnosis loaded. Nothing was changed.');
 }));
 el('preview').addEventListener('click',run(async id=>{
  useSupplier('artelo');
  report('Checking the order and asking Artelo for its price (no order is created)…');
  const d=await api(path(id,'artelo-preview')),p=d.preview;
  out(previewText(p));
  el('submit-box').hidden=Boolean(p.blockers.length);
  phrase=p.confirmation;
  report(p.ready?'Ready to submit this one order.':'Not ready to submit; see the list. Nothing was sent.',!p.ready&&p.blockers.length>0);
 }));
 el('ps-preview').addEventListener('click',run(async id=>{
  useSupplier('printshrimp');
  report('Checking the order and asking PrintShrimp for its price (no order is created)…');
  const d=await api(path(id,'printshrimp-preview')),p=d.preview;
  out(printShrimpPreviewText(p));
  el('submit-box').hidden=Boolean(p.blockers.length);
  phrase=p.confirmation;
  report(p.ready?'Ready to submit this one order to PrintShrimp.':'Not ready to submit; see the list. Nothing was sent.',!p.ready&&p.blockers.length>0);
 }));
 el('lm-preview').addEventListener('click',run(async id=>{
  useSupplier('lumaprints');
  report('Checking the order and asking Lumaprints for its product and price (no order is created)…');
  const d=await api(path(id,'lumaprints-preview')),p=d.preview;
  out(lumaprintsPreviewText(p));
  el('submit-box').hidden=Boolean(p.blockers.length);
  phrase=p.confirmation;
  report(p.ready?'Ready to submit this one order to Lumaprints.':'Not ready to submit; see the list. Nothing was sent.',!p.ready&&p.blockers.length>0);
 }));
 // One OK with the price: the app creates the order, checks Printify's price and sends it to production.
 const printifyResult=r=>r.state==='rejected'?'Not ordered. '+(r.lastError||'')
  :r.production==='sent'||r.production==='sending'?'Ordered at Printify and sent to production (order '+r.supplierOrderId+(r.chargedUsd?', '+money(r.chargedUsd)+' before tax':'')+'). Tracking follows when it ships.'
  :'Created at Printify (order '+r.supplierOrderId+'). '+(r.productionNote||'Not in production yet.');
 const orderWithPrintify=async id=>{
  report('Checking the order and Printify’s price. This can take a minute. Nothing is ordered yet…');
  const {preview:p}=await api(path(id,'printify-preview'));
  out(printifyPreviewText(p));
  if(!p.ready){report('Not ordered. '+[...p.blockers,...p.switches.map(s=>'In Render: '+s+'.')].join(' '),true);return;}
  if(!window.confirm('Order '+id+' from Printify now?\n\n'+p.items.map(i=>i.quantity+' × '+i.artworkId+' · '+i.variant).join('\n')+'\nShip to '+[p.address.first_name,p.address.last_name].join(' ')+', '+p.address.city+', '+p.address.country+
   '\nPrice '+money(p.expectedCost.totalUsd)+' plus tax\n'+(p.customsNote?'\n'+p.customsNote+'\n':'')+'\nOK places a real, paid order.')){report('Nothing was ordered.');return;}
  report('Ordering at Printify. Keep this page open for a minute…');
  const {submission}=await api(path(id,'printify-submit'),{confirm:p.confirmation,expectedUsd:p.expectedCost.totalUsd});
  report(printifyResult(submission),submission.state==='rejected'||submission.production==='attention');
 };
 el('pf-order').addEventListener('click',run(orderWithPrintify));
 el('pf-verify').addEventListener('click',run(async id=>{
  const d=await api(path(id,'printify-verify'),{});
  report(d.found?printifyResult(d.record)+(d.status?' Status: '+d.status+'.':''):(d.note||'Printify has no order for this receipt.'),d.record?.production==='attention');
 }));
 el('lm-verify').addEventListener('click',run(async id=>{
  const d=await api(path(id,'lumaprints-verify'),{});
  report(d.found?'Lumaprints has '+d.reference+' (order '+d.orderId+')'+(d.status?': '+d.status:'')+'.':(d.note||'Lumaprints has no order for this receipt.'));
 }));
 el('ps-verify').addEventListener('click',run(async id=>{
  const d=await api(path(id,'printshrimp-verify'),{});
  report(d.found?'PrintShrimp has '+d.reference+' (order '+d.orderId+'): '+(d.status||'?')+' · '+(d.paid?'paid':'not paid yet: pay it in the PrintShrimp dashboard, or turn on Auto-pay')+
   (d.tracking?' · tracking '+d.tracking:'')+'.':(d.note||'PrintShrimp has no order for this receipt.'));
 }));
 el('verify').addEventListener('click',run(async id=>{
  const d=await api(path(id,'artelo-verify'),{});
  report(d.found?'Artelo has this order ('+d.record.supplierOrderId+'): '+d.record.state+'.':(d.note||'Artelo has no order with the recorded ID.'));
 }));
 el('submit').addEventListener('click',run(async id=>{
  const label=SUPPLIER_LABELS[supplier];
  if(!el('dashboard').checked)throw Error('Check the '+label+' dashboard first and tick the box.');
  if(!phrase.includes(' '+id+' '))throw Error('Preview this order first.');
  if(!window.confirm('Send receipt '+id+' to '+label+' for production now? This places a real, paid order.'))return;
  const body=supplier==='artelo'?{confirm:phrase,arteloDashboardChecked:true}:{confirm:phrase,dashboardChecked:true};
  const d=await api(path(id,supplier+'-submit'),body);
  report('Submitted to '+label+': order '+(d.submission.supplierOrderId||'(no ID returned: check the dashboard)')+' · '+d.submission.state+'.'+
   (supplier==='printshrimp'?' It waits in the PrintShrimp dashboard as Pending until it is paid (checkout there, or Auto-pay from wallet in its Settings).':''));
  el('submit-box').hidden=true;
 }));
// The words the move needs depends on the order's record: assigned
 // (or none) is reassigned; one the supplier received must be cancelled there first.
 let moveRecord;
 const movePhrase=(id,to)=>moveRecord&&['submitted','accepted'].includes(moveRecord.state)
  ?'CANCELLED '+id+' AT '+String(moveRecord.provider).toUpperCase():'REASSIGN '+id+' TO '+String(to).toUpperCase();
 el('move-to').addEventListener('change',run(async id=>{
  const to=el('move-to').value;if(!to)return;
  const d=await api(path(id,'diagnose'));moveRecord=d.diagnosis?.submission||null;
  if(moveRecord&&['queued','submitting','unknown'].includes(moveRecord.state))
   throw Error('This order is '+moveRecord.state+' with '+moveRecord.provider+'. Check its status with the supplier first.');
  if(moveRecord&&moveRecord.state==='fulfilled_elsewhere')throw Error('This order is recorded as fulfilled by '+moveRecord.provider+'.');
  report(moveRecord?'This order is '+moveRecord.state+' with '+moveRecord.provider+'.'+(['submitted','accepted'].includes(moveRecord.state)?' Cancel it with '+moveRecord.provider+' first.':''):'No supplier holds this order yet; it will be assigned to the one chosen.');
 }));
 el('move').addEventListener('click',run(async id=>{
  const to=el('move-to').value;if(!to)throw Error('Choose the new supplier.');
  // Read again: another order may have been opened since the supplier was chosen.
  moveRecord=(await api(path(id,'diagnose'))).diagnosis?.submission||null;
  const cancelled=moveRecord&&['submitted','accepted'].includes(moveRecord.state);
  const toLabel=(MOVE_SUPPLIERS.find(([value])=>value===to)||[])[1]||to;
  if(!window.confirm(cancelled?'Has '+moveRecord.provider+' confirmed that order '+id+' is cancelled?\n\nOK moves it to '+toLabel+'. If it is not cancelled yet, you could pay twice.'
   :'Move order '+id+' to '+toLabel+'?\n\n'+(to==='printify'?'Next you see the price and can order it.':'Nothing is ordered by this.')))return;
  const body=cancelled?{outcome:'cancelled',confirm:movePhrase(id,to),moveTo:to}:{outcome:'reassign',provider:to,confirm:movePhrase(id,to)};
  const d=await api(path(id,'submission-resolve'),body);
  moveRecord=d.submission;
  report('This order is now assigned to '+d.submission.provider+'.'+(d.trackingLink?.released?' Its Order Tracking link to '+d.trackingLink.supplier+' order '+d.trackingLink.supplierOrderId+' was removed.':d.trackingLink?.reason?' '+d.trackingLink.reason:'')+''+(to==='printify'?'':' Order it there, then link the supplier order in Order Tracking.'));
  if(to==='printify'){showSupplier('printify');await orderWithPrintify(id);}
 }));
 // An order under an old Gelato SKU: what each item is now, to be confirmed.
 let oldSkuFor='';
 const showOldSku=async id=>{
  const box=el('old-sku');oldSkuFor=String(id||'');box.hidden=true;box.replaceChildren();
  if(!oldSkuFor)return;
  let d;try{d=await api(path(id,'old-sku'));}catch{return;}
  if(oldSkuFor!==String(id)||!d.needed)return;
  const add=(tag,text,style)=>{const node=document.createElement(tag);node.textContent=text;if(style)node.style.cssText=style;box.append(node);return node;};
  add('strong',d.confirmed?'Old Gelato order · match confirmed':'Old Gelato order');
  for(const l of d.lines){
   const row=document.createElement('div');row.style.cssText='display:flex;gap:12px;align-items:center;margin:10px 0';
   if(l.ok){const img=document.createElement('img');img.alt='Linked artwork '+l.artworkId;img.src='/api/artwork-library/'+l.artworkId+'/gallery';
    img.style.cssText='width:84px;height:84px;object-fit:contain';img.onerror=()=>img.remove();row.append(img);}
   const text=document.createElement('div');text.style.whiteSpace='pre-line';
   text.textContent=(l.title||'Listing '+l.listingId)+'\nBuyer chose: '+l.options.map(o=>o.value).join(' · ')+'\n'+
    (l.ok?'Matches: '+l.artworkId+' · '+l.size+' in · '+l.style+' ('+l.newSku+')'+(l.warning?'\n⚠ '+l.warning:''):'No exact match: '+l.reason);
   row.append(text);box.append(row);
  }
  if(d.ready&&!d.confirmed){
   add('p','Check that the picture, size and style are what the buyer chose. Confirming orders nothing; you still approve and send the order yourself.','margin:6px 0');
   const button=add('button','The match is right');button.type='button';
   button.addEventListener('click',run(async()=>{
    await api(path(id,'old-sku'),{skus:d.lines.map(l=>l.newSku)});
    report('Match confirmed. Getting supplier prices…');
    await showOldSku(id);
    try{await api(path(id,'prepare'),{});report('Match confirmed and supplier prices ready. Open View Supplier Recommendation to check and approve. Nothing was ordered.');}
    catch(error){report('Match confirmed. Supplier prices are not ready yet: '+String(error?.message||error),true);}
   }));
  }
  box.hidden=false;
 };
 const reset=()=>{void showOldSku(receipt());el('status').textContent='';moveRecord=undefined;if(el('move-to'))el('move-to').value='';if(el('move-confirm')){el('move-confirm').value='';el('move-confirm').placeholder='';}el('out').hidden=true;el('out').textContent='';el('submit-box').hidden=true;el('dashboard').checked=false;el('confirm').value='';};
 const showArtelo=on=>{for(const b of root.querySelectorAll('[data-artelo]'))b.hidden=!on;if(!on)el('submit-box').hidden=true;};
 // Only the approved supplier's buttons (Diagnose always).
 const showSupplier=name=>{showArtelo(name==='artelo');el('ps-preview').hidden=name!=='printshrimp';el('ps-verify').hidden=name!=='printshrimp';
  el('lm-preview').hidden=name!=='lumaprints';el('lm-verify').hidden=name!=='lumaprints';
  el('pf-order').hidden=name!=='printify';el('pf-verify').hidden=name!=='printify';};
 return {reset,showArtelo,showSupplier,showOldSku};
}
window.SupplierOrderPanel={mount,diagnosisText,previewText,printShrimpPreviewText,lumaprintsPreviewText,printifyPreviewText};
})();
