// Custom Order Listing page: load a listing, enter the request, preview, then
// create the Etsy draft (custom-listing.mjs). Nothing is sent before Create.
(()=>{'use strict';
const $=id=>document.getElementById(id);
async function post(path,body){
 const res=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 let data;try{data=await res.json();}catch{throw Error('The app returned an unreadable response (HTTP '+res.status+').');}
 if(!res.ok||data.ok===false)throw Error(data.error||'Request failed (HTTP '+res.status+').');
 return data;
}
function say(text,kind=''){const n=$('status');n.className='notice'+(kind?' '+kind:'');n.textContent=text;n.classList.toggle('hidden',!text);}
let source=null,previewed='';
const request=()=>({source:$('source').value.trim(),productCode:$('product').value,width:Number($('width').value),height:Number($('height').value),
 frame:$('product').value==='FC'?$('frame').value:'',price:Number($('price').value),buyer:$('buyer').value.trim(),note:$('note').value.trim()});
const key=()=>JSON.stringify(request());
function changed(){$('create').disabled=!previewed||previewed!==key();}
function syncFrame(){$('frame-label').classList.toggle('hidden',$('product').value!=='FC');$('gold-note').classList.toggle('hidden',!($('product').value==='FC'&&$('frame').value==='Gold'));}
for(const id of ['source','product','width','height','frame','price','buyer','note'])$(id).addEventListener('input',()=>{syncFrame();changed();});
$('product').addEventListener('change',()=>{syncFrame();changed();});$('frame').addEventListener('change',()=>{syncFrame();changed();});
syncFrame();
function busy(button,on){for(const b of document.querySelectorAll('button'))b.disabled=on;if(!on)changed();}
$('load').addEventListener('click',async()=>{
 busy($('load'),true);say('Loading the listing…');
 try{
  const d=await post('/api/custom-listings',{source:$('source').value.trim(),load:true});source=d.source;
  $('source-box').classList.remove('hidden');$('source-title').textContent=source.title;
  $('source-photo').src=source.photo||'';$('source-meta').textContent=(source.artworkId||'no artwork ID in its SKUs')+' · '+source.photos+' photos · Etsy #'+source.listingId;
  say(source.artworkId?'':'This listing has no artwork ID in its SKUs; a custom listing needs one (convert it first).',source.artworkId?'':'warn');
 }catch(error){say(String(error.message||error),'error');}
 finally{busy(null,false);}
});
// The regular price the Custom Size Lookup suggests for this size (US, before the shop's sale).
$('suggest').addEventListener('click',async()=>{
 const r=request();if(!(r.width>0&&r.height>0)){say('Enter the width and height first.','warn');return;}
 busy(null,true);$('suggest-note').textContent='Pricing this size…';
 try{
  const d=await post('/api/custom-size/lookup',{countryCode:'US',productCode:r.productCode,width:r.width,height:r.height,frame:r.frame,shippingMode:'included'});
  const p=d.pricing||{};
  if(!(p.suggestedRetailPriceUsd>0))throw Error('No suggested price for this size.');
  $('price').value=Number(p.suggestedRetailPriceUsd).toFixed(2);
  $('suggest-note').textContent='Suggested $'+Number(p.suggestedRetailPriceUsd).toFixed(2)+(p.salePriceAfterDiscountUsd?' (the buyer pays $'+Number(p.salePriceAfterDiscountUsd).toFixed(2)+' after the shop sale)':'')+
   (d.winner?.provider?' · cheapest supplier '+d.winner.provider:'');
 }catch(error){$('suggest-note').textContent=String(error.message||error);}
 finally{busy(null,false);}
});
$('preview').addEventListener('click',async()=>{
 busy(null,true);say('Checking…');
 try{
  const d=await post('/api/custom-listings',{...request(),preview:true}),p=d.plan;
  $('plan').classList.remove('hidden');$('plan-title').textContent=p.title;$('plan-sku').textContent=p.sku;
  $('plan-summary').textContent=p.summary.size+' · '+p.summary.product+(p.summary.frame?' · '+p.summary.frame+' frame':'')+' · $'+p.summary.price.toFixed(2)+' · quantity 1';
  $('plan-photos').textContent=p.photos+' from the listing';$('plan-desc').textContent=p.descriptionStart+'…';
  previewed=p.problems.length?'':key();
  say(p.problems.length?p.problems.join('\n'):'Ready. Create Etsy draft makes it as a draft; nothing is published.',p.problems.length?'error':'');
 }catch(error){previewed='';say(String(error.message||error),'error');}
 finally{busy(null,false);}
});
$('create').addEventListener('click',async()=>{
 if(!previewed||previewed!==key())return;
 if(!confirm('Create this custom listing as an Etsy draft? It is not published until you do so in Etsy.'))return;
 busy(null,true);say('Creating the draft and copying the photos (up to a minute)…');
 try{
  const d=await post('/api/custom-listings',{...request(),confirm:'CREATE CUSTOM LISTING'});
  const n=$('status');n.className='notice';n.textContent='';
  const strong=document.createElement('strong');strong.textContent='Draft created: Etsy #'+d.listingId+'. ';
  const link=document.createElement('a');link.href=d.editUrl;link.target='_blank';link.rel='noopener';link.textContent='Open it in Etsy';
  n.append(strong,d.photos+' photos copied · SKU '+d.sku+'. ',link,' to publish it, or make it private for the buyer.'+(d.warnings.length?'\n'+d.warnings.join('\n'):''));
  previewed='';
 }catch(error){say(String(error.message||error),'error');}
 finally{busy(null,false);}
});
})();
