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
let euCheck=null,euPreview='';
const regions=new Intl.DisplayNames(['en'],{type:'region'});
for(const country of ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE"].slice().sort((a,b)=>regions.of(a).localeCompare(regions.of(b)))){
 $('eu-country').add(new Option(regions.of(country),country));
}
$('eu-country').value='FR';
function euRequest(){
 if(!$('eu').checked)return undefined;
 return {destination:$('eu-country').value,token:euCheck?.token,supplier:$('eu-provider').value,
  profileId:Number($('eu-profile').value),verified:$('eu-verified').checked};
}
function invalidateEU(){
 euCheck=null;euPreview='';previewed='';$('eu-verified').checked=false;
 $('eu-panel').classList.toggle('hidden',!$('eu').checked);
 $('eu-choices').classList.add('hidden');$('eu-status').textContent='';
 $('plan').classList.add('hidden');$('suggest-note').textContent='';changed();
}
for(const id of ['eu','eu-country','source','width','height','product','frame'])$(id).addEventListener('input',invalidateEU);
function originDetails(){
 const p=euCheck.options.find(p=>p.id===Number($('eu-profile').value));
 const s=euCheck.offers.find(s=>s.key===$('eu-provider').value);
 $('eu-verified').checked=false;previewed='';changed();$('plan').classList.add('hidden');
 $('eu-origin').textContent=(s?.origin?'Quote indicates '+regions.of(s.origin)+'. ':'Origin not supplied by the quote. ')+
  (p?'Confirm dispatch from '+regions.of(p.origin)+' '+p.postal+'. Dynamic networks such as Gelato may reroute.':'Select a matching EU profile that explicitly serves this country.');
}
function filterProfiles(){
 const s=euCheck.offers.find(s=>s.key===$('eu-provider').value);
 $('eu-profile').replaceChildren(new Option('Choose a profile',''));
 for(const p of euCheck.options)if(!s?.origin||s.origin===p.origin)
  $('eu-profile').add(new Option(p.name+' · '+p.origin+' '+p.postal,String(p.id)));
 originDetails();
}
$('eu-provider').onchange=filterProfiles;
$('eu-profile').onchange=originDetails;
$('eu-verified').onchange=changed;
$('eu-check').onclick=async()=>{
 invalidateEU();busy(null,true);say('');
 $('eu-status').textContent='Checking prices and Etsy profiles…';
 try{
  const d=await post('/api/custom-listings',{...request(),checkEU:true});
  euCheck=d.check;
  const {offers,options}=euCheck;
  if(!options.length)throw Error('No matching EU shipping profile. Create a separate profile in Etsy with the verified EU origin and an explicit destination for this country, then recheck.');
  if(!offers.length)throw Error('No eligible supplier quote for this product and destination. Verify the dimensions and try again.');
  $('eu-provider').replaceChildren(new Option('Choose a supplier',''));
  for(const s of offers)$('eu-provider').add(new Option(s.provider+' · $'+s.cost.toFixed(2)+' · '+(s.origin||'confirm origin'),s.key));
  filterProfiles();$('eu-choices').classList.remove('hidden');
  $('eu-status').textContent=(euCheck.partial?'Some suppliers did not respond. ':'')+'Quotes expire in 10 minutes. Verify production location, shipping rates and margins before creating a draft.';
 }catch(e){$('eu-status').textContent=e.message;}
 finally{busy(null,false);}
};

const request=()=>({source:$('source').value.trim(),productCode:$('product').value,width:Number($('width').value),height:Number($('height').value),
 frame:$('product').value==='FC'?$('frame').value:'',price:Number($('price').value),buyer:$('buyer').value.trim(),note:$('note').value.trim(),eu:euRequest()});
const key=()=>JSON.stringify(request());
function changed(){$('create').disabled=!previewed||previewed!==key();}
function syncFrame(){$('frame-label').classList.toggle('hidden',$('product').value!=='FC');$('gold-note').classList.toggle('hidden',!($('product').value==='FC'&&$('frame').value==='Gold'));}
for(const id of ['source','product','width','height','frame','price','buyer','note'])$(id).addEventListener('input',()=>{syncFrame();changed();});
$('product').addEventListener('change',()=>{syncFrame();changed();});$('frame').addEventListener('change',()=>{syncFrame();changed();});
syncFrame();
function busy(button,on){for(const field of document.querySelectorAll('input,select,textarea'))field.disabled=on;for(const b of document.querySelectorAll('button'))b.disabled=on;if(!on)changed();}
$('load').addEventListener('click',async()=>{
 busy($('load'),true);say('Loading the listing…');
 try{
  const d=await post('/api/custom-listings',{source:$('source').value.trim(),load:true});source=d.source;
  $('source-box').classList.remove('hidden');$('source-title').textContent=source.title;
  $('source-photo').src=source.photo||'';$('source-meta').textContent=(source.artworkId||'no artwork ID in its SKUs')+' · '+source.photos+' photos · Etsy #'+source.listingId;
  say(source.artworkId?'':'This listing has no artwork ID in its SKUs; standard custom orders require conversion. An EU draft can use a source reference and needs manual artwork linking before fulfillment.',source.artworkId?'':'warn');
 }catch(error){say(String(error.message||error),'error');}
 finally{busy(null,false);}
});
// The regular price the Custom Size Lookup suggests for this size (US, before the shop's sale).
$('suggest').addEventListener('click',async()=>{
 const r=request();if(!(r.width>0&&r.height>0)){say('Enter the width and height first.','warn');return;}
 busy(null,true);$('suggest-note').textContent='Pricing this size…';
 try{
  const d=await post('/api/custom-size/lookup',{countryCode:r.eu?.destination||'US',productCode:r.productCode,width:r.width,height:r.height,frame:r.frame,shippingMode:'included'});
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
  if($('eu').checked&&(!euCheck||!$('eu-provider').value||!$('eu-profile').value||!$('eu-verified').checked))throw Error('Check EU options, choose the supplier and profile and confirm the dispatch location first.');
  const d=await post('/api/custom-listings',{...request(),preview:true}),p=d.plan;
  $('plan').classList.remove('hidden');$('plan-title').textContent=p.title;$('plan-sku').textContent=p.sku;
  $('plan-summary').textContent=p.summary.size+' · '+p.summary.product+(p.summary.frame?' · '+p.summary.frame+' frame':'')+' · $'+p.summary.price.toFixed(2)+' · quantity 1';
  $('plan-photos').textContent=p.photos+' from the listing';$('plan-desc').textContent=p.descriptionStart+'…';
  const eu=p.summary.eu;euPreview=eu?.digest||'';
  if(eu)$('plan-summary').textContent+=' · '+eu.provider+' · '+eu.profileName+' ('+eu.origin+' → '+eu.destination+')'+(eu.manualArtwork?' · Link the production artwork manually before fulfillment.':'');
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
  const d=await post('/api/custom-listings',{...request(),confirm:'CREATE CUSTOM LISTING',euPreview});
  const n=$('status');n.className='notice';n.textContent='';
  const strong=document.createElement('strong');strong.textContent='Draft created: Etsy #'+d.listingId+'. ';
  const link=document.createElement('a');link.href=d.editUrl;link.target='_blank';link.rel='noopener';link.textContent='Open it in Etsy';
  n.append(strong,d.photos+' photos copied · SKU '+d.sku+'. ',link,' to review the draft. It is not private or reserved.'+(d.warnings.length?'\n'+d.warnings.join('\n'):''));
  previewed='';
  if($('eu').checked)invalidateEU();
 }catch(error){say(String(error.message||error),'error');}
 finally{busy(null,false);}
});
})();
