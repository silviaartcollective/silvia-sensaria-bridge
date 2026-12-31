export function renderShippingProfilePage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Silvia Shipping Profile</title>
<style>
:root{--bg:#f4f1eb;--panel:#fffdfa;--ink:#20221e;--muted:#74776f;--line:#dfdcd4;--green:#536454;--green2:#e8eee7;--amber:#946b35;--amber2:#f5ead9;--red:#934d45;--red2:#f7e7e4}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}
a{color:inherit;text-decoration:none}.shell{min-height:100vh;display:grid;grid-template-columns:238px 1fr}
aside{background:#252820;color:#f8f5ee;padding:28px 20px;display:flex;flex-direction:column}.brand{font-family:Georgia,serif;font-size:24px;line-height:1.08;margin-bottom:30px}.brand small{display:block;font-size:12px;color:#b9beb3;margin-top:8px}
nav{display:grid;gap:7px}.nav{padding:11px 12px;border-radius:9px;color:#cdd1c7;font-size:14px}.nav.active,.nav:hover{background:#373b33;color:#fff}.foot{margin-top:auto;color:#aeb3a8;font-size:12px;line-height:1.5}
main{padding:34px 38px 48px;max-width:1180px;width:100%;margin:auto}h1,h2{font-family:Georgia,serif;font-weight:500}h1{font-size:38px;margin:0 0 8px}h2{font-size:23px;margin:0 0 5px}.sub{margin:0;color:var(--muted);font-size:14px}
.top{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;margin-bottom:24px}.badge{border:1px solid var(--line);background:var(--panel);padding:8px 12px;border-radius:999px;font-size:12px}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:18px}.card{background:var(--panel);border:1px solid var(--line);border-radius:15px;padding:22px;box-shadow:0 10px 28px rgba(40,40,30,.05)}
.section-sub{color:var(--muted);font-size:13px;margin:0 0 18px}.form{display:grid;gap:15px}.twocol{display:grid;grid-template-columns:1fr 1fr;gap:14px}
label{display:grid;gap:7px;font-size:12px;font-weight:650}.hint{font-weight:400;color:var(--muted)}input{width:100%;border:1px solid var(--line);border-radius:10px;background:#fff;padding:11px 12px;font:inherit;color:var(--ink)}
input:focus{outline:2px solid #cfd9cf;border-color:#9bab9b}.btn{border:0;border-radius:10px;background:#30352e;color:#fff;padding:12px 15px;font-weight:700;cursor:pointer}.btn.secondary{background:#fff;color:var(--ink);border:1px solid var(--line)}.btn:disabled{opacity:.55;cursor:not-allowed}
.status{padding:12px;border-radius:10px;background:#f7f4ee;border:1px solid var(--line);font-size:12px;color:var(--muted);line-height:1.5}.status.ok{background:var(--green2);color:var(--green)}.status.warn{background:var(--amber2);color:var(--amber)}.status.error{background:var(--red2);color:var(--red)}
.market-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.market{display:flex;align-items:center;gap:9px;border:1px solid var(--line);border-radius:10px;padding:10px;background:#fff;font-size:13px}.market input{width:auto;margin:0}
.actions{display:flex;gap:10px;flex-wrap:wrap}.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}.list{display:grid;gap:8px}.item{padding:10px;border-radius:9px;background:#f7f4ee;border:1px solid var(--line);font-size:12px;line-height:1.45}
@media(max-width:920px){.grid{grid-template-columns:1fr}.market-grid{grid-template-columns:repeat(2,1fr)}}@media(max-width:720px){.shell{grid-template-columns:1fr}aside{display:none}main{padding:24px 18px}.top{flex-direction:column}.market-grid,.twocol{grid-template-columns:1fr}h1{font-size:32px}}
[hidden]{display:none!important} main{min-width:0}.card,.status{margin-bottom:16px}.sub{line-height:1.65}.btn{font-size:13px;display:inline-block;text-decoration:none}.badge{white-space:nowrap}
.rate{display:grid;grid-template-columns:1.2fr 1.15fr 1fr 1fr;align-items:center;gap:12px;padding:8px 14px;border-bottom:1px solid var(--line);font-size:13px;font-variant-numeric:tabular-nums}
.heading{color:var(--muted);font-size:12px;padding-block:14px}.chosen{background:rgba(115,155,105,.14)}.tick{display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px}.tick input{width:17px;height:17px;accent-color:#587052}
.rate input[type=number]{padding:9px 10px;font-size:14px;font-weight:500}.rate input:disabled{opacity:.62;background:transparent}.rate label span{display:none}.now{color:var(--muted)}.tools{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:16px 0;background:var(--panel);position:sticky;bottom:0}.tools .hint{font-size:12px}#apply{background:#8d4729}#origin{margin-bottom:12px}#origin input{max-width:260px}
@media(max-width:850px){.rate{grid-template-columns:1fr 1fr;padding:12px 4px}.heading{display:none}.rate label span{display:inline}.now:before{content:'Etsy · '}.tools{gap:6px}.btn{padding:10px}.card{padding:14px}.tick{font-size:13px}}
.chooser{margin:0 0 20px}.chooser select{padding:10px;border:1px solid var(--line);border-radius:9px;font:inherit;background:var(--panel);color:inherit;width:100%;min-width:0}.chooser{grid-template-columns:minmax(0,1fr)}
</style>
</head>
<body>
<div class="shell">
<aside>
  <div class="brand">Silvia<br>Fulfillment <small>Etsy → Sensaria</small></div>
  <nav>
    <a class="nav" href="/">Dashboard</a>
    <a class="nav" href="/product-creator">Product Creator</a>
    <a class="nav" href="/listing-converter">Gelato → Silvia Converter</a>
    <a class="nav active" href="/shipping-profile">Shipping Profile</a>
    <a class="nav" href="/pricing">Pricing & Shipping</a>
    <a class="nav" href="/compare">Supplier Comparison</a>
    <a class="nav" href="/custom-size">Custom Size Lookup</a>
    <a class="nav" href="/description-updater">Description Updater</a>
    <a class="nav" href="/tracking">Order Tracking</a>
    <a class="nav" href="/test-order">Test Order</a>
    <a class="nav" href="/#orders">Orders</a>
    <a class="nav" href="/#artworks">Artwork Library</a>
    <a class="nav" href="/#mappings">Product SKUs</a>
    <a class="nav" href="/etsy/status" target="_blank">Etsy Status</a>
    <a class="nav" href="/r2/status" target="_blank">R2 Status</a>
    <a class="nav" href="/logout">Log out</a>
  </nav>
  <div class="foot">Silvia Art Collective<br>Private fulfillment service</div>
</aside>
<main>
  <div class="top"><div><h1>Shipping by country</h1>
    <p class="sub" id="profile">Reading your Etsy profile…</p></div>
    <a class="btn secondary" href="/compare">Supplier comparison ↗</a></div>
  <div id="message" role="status" class="status">Loading rates…</div>
  <section id="editor" hidden class="card">
    <label class="chooser">Etsy shipping profile<select id="picker"></select></label>
    <div class="top"><div><h2 id="currency">Customer rates</h2>
      <p class="sub">Select only the rows to change. Unselected destinations stay as they are on Etsy.</p>
      <p class="sub">A country's rates apply to all sizes and styles on every listing using this profile.</p></div>
      <span class="badge" id="count"></span></div>
    <label id="origin" hidden>Origin postal code for new profile<input id="postal" autocomplete="postal-code"></label>
    <div class="rates" id="rates"></div>
    <div class="tools">
      <button class="btn" id="save" type="button">Save draft</button>
      <button class="btn secondary" id="review" type="button" disabled>Preview Etsy changes</button>
      <button class="btn secondary" id="clear" type="button">Clear selection</button>
      <span class="hint" id="state"></span>
    </div>
    <p class="sub">Each shop has one planning draft. Saving replaces the previous draft. Use Supplier Comparison to check first-item profit with your saved rates.</p>
  </section>
  <section class="card" id="preview" hidden>
    <h2 id="review-title">Review changes</h2>
    <p class="section-sub" id="impact"></p>
    <div id="diff"></div>
    <label class="tick" id="zero-note" hidden><input id="zero" type="checkbox">I understand the marked paid rates will become zero.</label>
    <div class="tools"><button type="button" class="btn" id="apply" disabled>Update Etsy profile</button>
    <button class="btn secondary" type="button" id="cancel">Cancel</button></div>
  </section>
</main>
</div>
<script>
const el=id=>document.getElementById(id);
let data, preview, busy=false, dirty=false;
function message(text,kind=''){
  el('message').textContent=text;
  el('message').className='status '+kind;
}
async function request(body,profile){
  const response=await fetch('/api/shipping-profile'+(profile?'?profile='+encodeURIComponent(profile):''),body?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,revision:data.revision,profile:data.snapshot.profileId||'new'})
  }:{cache:'no-store'});
  const result=await response.json();
  if(!response.ok || !result.ok)throw Error(result.error||'Failed to read shipping rates.');
  return result;
}
function ratesText(row){
  return row?row.first.toFixed(2)+' / '+row.extra.toFixed(2):'No country rate';
}
function selected(){return data.snapshot.countries.filter(c=>el('pick-'+c.code).checked)}
function refresh(){
  const count=selected().length;
  el('picker').disabled=busy;
  el('count').textContent=count+' selected';
  el('save').disabled=busy||!dirty;
  el('review').disabled=busy||dirty||!count||data.stale;
  el('apply').disabled=busy||!preview||!data.snapshot.canWrite||
    (preview.changes.some(c=>c.reset)&&!el('zero').checked);
  el('clear').disabled=busy||!count;
  el('state').textContent=dirty?'Unsaved changes':data.draft?.changes.length?'Draft saved in this app':'No pending rates';
  for(const field of document.querySelectorAll('#rates input, #postal'))field.disabled=busy;
  for(const c of data.snapshot.countries){
    const on=el('pick-'+c.code).checked;
    for(const k of ['first','extra'])el(k+'-'+c.code).disabled=busy||!on;
    el('row-'+c.code).classList.toggle('chosen',on);
  }
}
function closeReview(){
  preview=null;
  el('preview').hidden=true;
  el('zero').checked=false;
  refresh();
}
function change(){
  dirty=true;
  closeReview();
  message('Save your changes to refresh the profit preview. Etsy is unchanged.');
}
function draw(view){
  data=view;
  dirty=false;
  const s=data.snapshot;
  el('editor').hidden=false;
  const picker=el('picker');
  picker.replaceChildren();
  const choices=s.allowNew?[{id:'new',title:'New profile · '+s.title},...s.choices]:s.choices;
  for(const item of choices){
    const opt=document.createElement('option');
    opt.value=item.id;
    opt.textContent=item.title+(item.id==='new'?'':' · #'+item.id);
    picker.appendChild(opt);
  }
  picker.value=String(s.profileId||'new');
  el('profile').textContent=s.title+' · '+(s.profileId?'Etsy #'+s.profileId:'New profile')+' · Ships from '+s.origin+
    (s.otherCount?' · '+s.otherCount+' other Etsy destinations will be preserved':'');
  el('currency').textContent='Customer rates in '+s.currency;
  el('origin').hidden=Boolean(s.profileId);
  el('postal').value=data.draft?.postal||s.postal;
  const order=code=>code==='JP'?-2:code==='KR'?-1:0;
  const sorted=s.countries.slice().sort((a,b)=>order(a.code)-order(b.code));
  el('rates').innerHTML='<div class="rate heading"><b>Choose country</b><b>Etsy · first / extra</b><b>First item</b><b>Additional item</b></div>'+
    sorted.map(({code,name,live})=>{
      const pending=data.draft?.changes.find(d=>d.code===code);
      const rate=pending||live;
      const field=(k,title)=>'<label><span>'+title+'</span><input id="'+k+'-'+code+'" aria-label="'+name+' '+title+'" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Enter rate" value="'+(rate?rate[k].toFixed(2):'')+'"></label>';
      return '<div class="rate" id="row-'+code+'"><label class="tick"><input type="checkbox" id="pick-'+code+'" '+(pending?'checked':'')+'>'+name+'</label>'+
        '<div class="now">'+ratesText(live)+'</div>'+field('first','First item')+field('extra','Additional item')+'</div>';
    }).join('');
  closeReview();
  message(view.stale?'The shop draft uses a different profile or earlier rates. Saving will replace it.':
    data.draft?.changes.length?'Saved draft loaded. Etsy rates are shown alongside your proposed rates.':
    'Select a country and enter both rates. Enter 0 for free shipping.','');
}
async function run(fn){
  if(busy)return;
  busy=true;
  if(data)refresh();
  try{await fn()}catch(e){
    if(data)closeReview();
    message(e.message,'error');
    el('message').scrollIntoView({block:'nearest'});
  }finally{busy=false;if(data)refresh()}
}
el('picker').onchange=()=>run(async()=>{
  const target=el('picker').value;
  el('picker').value=String(data.snapshot.profileId||'new');
  if(dirty&&!confirm('Discard your unsaved edits and switch profiles?'))return;
  draw(await request(null,target));
});
el('rates').addEventListener('input',change);
el('postal').addEventListener('input',change);
el('clear').onclick=()=>{
  for(const c of selected())el('pick-'+c.code).checked=false;
  change();
};
el('save').onclick=()=>run(async()=>{
  const rates=selected().map(({code})=>({code,first:el('first-'+code).value,extra:el('extra-'+code).value}));
  draw(await request({action:'save',rates,postal:el('postal').value,snapshot:data.snapshot}));
  message('Draft '+(rates.length?'saved':'cleared')+'. No changes sent to Etsy.','ok');
});
el('cancel').onclick=closeReview;
el('zero').onchange=refresh;
el('review').onclick=()=>run(async()=>{
  preview=await request({action:'preview'});
  const s=data.snapshot;
  el('diff').replaceChildren();
  for(const c of preview.changes){
    const p=document.createElement('p');
    p.className='status '+(c.reset?'warn':'');
    p.textContent=(c.live?'Update ':'Add ')+c.name+' · '+ratesText(c.live)+' → '+ratesText(c)+
      (c.reset?' · Paid rate becomes zero':'')+(c.live?'':' · '+c.minDays+'–'+c.maxDays+' transit days');
    el('diff').appendChild(p);
  }
  el('review-title').textContent='Review '+preview.changes.length+' changes · first / additional in '+s.currency;
  el('impact').textContent=(s.profileId?'Changes will affect all listings using '+s.title+'. Other destinations and existing transit times stay unchanged.':
    'This creates a new Etsy profile from '+s.origin+' '+data.draft.postal+'.')+
    (s.canWrite?' The preview expires in ten minutes.':' Reconnect Etsy with shop write access before applying.');
  el('zero-note').hidden=!preview.changes.some(c=>c.reset);
  el('apply').textContent=s.profileId?'Update Etsy profile':'Create Etsy profile';
  el('preview').hidden=false;
  el('preview').scrollIntoView({block:'nearest'});
});
el('apply').onclick=()=>run(async()=>{
  if(!preview||!confirm('Send the reviewed shipping rates to Etsy now for '+preview.changes.map(c=>c.name).join(', ')+'?'))return;
  const result=await request({action:'apply',id:preview.id,confirm:true,confirmZero:el('zero').checked});
  closeReview();
  draw(await request());
  message('Etsy updated for '+result.done.join(', ')+'.','ok');
});
run(async()=>draw(await request()));
</script>
</body>
</html>`;
}
