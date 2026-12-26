import { readFileSync } from 'node:fs';

const ISO_COUNTRIES = JSON.parse(
  readFileSync(new URL('../config/iso-countries.json', import.meta.url), 'utf8')
);

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderCustomSizeLookupPage() {
  const countryOptions = ISO_COUNTRIES.map(([code, name]) =>
    `<option value="${escapeHtml(code)}"${code === 'CA' ? ' selected' : ''}>${escapeHtml(name)} (${escapeHtml(code)})</option>`
  ).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Silvia · Custom Size Lookup</title>
<style>
:root{--bg:#f4f1eb;--panel:#fffdfa;--ink:#20221e;--muted:#74776f;--line:#dfdcd4;--green:#536454;--green2:#e8eee7;--amber:#946b35;--amber2:#f5ead9;--red:#934d45;--red2:#f7e7e4}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}
a{color:inherit;text-decoration:none}.app-shell{min-height:100vh;display:grid;grid-template-columns:238px minmax(0,1fr)}
aside{background:#252820;color:#f8f5ee;padding:28px 20px;display:flex;flex-direction:column;min-height:100vh}.brand{font-family:Georgia,serif;font-size:24px;line-height:1.08;margin-bottom:30px}.brand small{display:block;font-size:12px;color:#b9beb3;margin-top:8px}
nav{display:grid;gap:7px}.nav{padding:11px 12px;border-radius:9px;color:#cdd1c7;font-size:14px}.nav.active,.nav:hover{background:#373b33;color:#fff}.foot{margin-top:auto;color:#aeb3a8;font-size:12px;line-height:1.5}
main{min-width:0;width:100%;max-width:1500px;margin:auto;padding:34px 30px 50px}h1,h2{font-family:Georgia,serif;font-weight:500}h1{font-size:38px;margin:0 0 8px}.sub{margin:0 0 22px;color:var(--muted);font-size:14px;line-height:1.55}
.card{background:var(--panel);border:1px solid var(--line);border-radius:15px;padding:20px;margin-bottom:18px;box-shadow:0 10px 28px rgba(40,40,30,.05)}
.lookup{display:grid;grid-template-columns:1.1fr 1.4fr 1fr 1fr 1.2fr auto;gap:11px;align-items:end}
label{display:grid;gap:7px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
input,select,button{border:1px solid var(--line);border-radius:10px;background:#fff;padding:11px 12px;font:inherit;color:var(--ink)}
button{cursor:pointer;font-weight:700}button.primary{background:#30352e;color:#fff;border-color:#30352e}button:disabled{opacity:.5;cursor:not-allowed}
.notice{padding:12px 14px;border-radius:10px;background:var(--green2);color:var(--green);font-size:12px;line-height:1.5;margin-bottom:18px}
.status{font-size:12px;color:var(--muted);line-height:1.5;margin-top:13px}.status.bad{color:var(--red)}
.hero{display:none;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}.hero.show{display:grid}.metric{background:#f7f4ee;border:1px solid var(--line);border-radius:11px;padding:13px}.metric small{display:block;color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.05em;margin-bottom:5px}.metric strong{font:500 22px Georgia,serif}.metric .detail{font-size:10px;color:var(--muted);margin-top:4px}.metric strong.loss{color:var(--red)}.metric strong.gain{color:var(--green)}
.table-wrap{display:none;overflow:auto;border:1px solid var(--line);border-radius:11px}.table-wrap.show{display:block}table{width:100%;border-collapse:collapse;background:#fff;font-size:12px}th,td{padding:10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;white-space:nowrap}th{background:#f1eee8;font-size:9px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}td.detail{white-space:normal;min-width:250px;max-width:390px;color:var(--muted);line-height:1.4}
.offers{margin-top:9px;padding:9px;border:1px solid var(--line);border-radius:8px;background:#fcfaf6;color:var(--ink)}
.offers summary{cursor:pointer;font-weight:700;font-size:11px}
.offers p{font-size:11px;color:var(--muted);margin:7px 0}
.offers-scroll{max-width:100%;overflow-x:auto}
table.offer-table{min-width:650px;font-size:11px;margin-top:10px}
table.offer-table th,table.offer-table td{padding:7px;white-space:normal;max-width:210px}
table.offer-table th{font-size:9px}
.shipping-settings{margin-top:16px;display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap}
.shipping-settings label{min-width:310px;max-width:420px;flex:1}
.shipping-settings .help{font-size:12px;color:var(--muted);max-width:700px;line-height:1.55}
.shipping-scenarios{display:none;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:15px}
.shipping-scenarios.show{display:grid}
.shipping-choice{border:1px solid var(--line);background:#fffdfa;border-radius:12px;padding:16px}
.shipping-choice.selected{border:2px solid var(--green);background:#f1f6ef}
.shipping-choice h3{font:500 20px Georgia,serif;margin:0 0 10px}
.shipping-choice .kv{display:flex;justify-content:space-between;gap:14px;border-bottom:1px solid var(--line);padding:6px 0;font-size:12px}
.shipping-choice .kv strong{font-size:13px;font-weight:700}
.shipping-choice p{color:var(--muted);font-size:11px;line-height:1.5;margin:9px 0 0}
.shipping-choice .badge{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--green);font-weight:700}
.pill{display:inline-block;padding:4px 7px;border-radius:999px;background:var(--green2);color:var(--green);font-size:10px}.pill.warn{background:var(--amber2);color:var(--amber)}.pill.bad{background:var(--red2);color:var(--red)}
.rank{font-weight:700}.spinner{display:inline-block;width:12px;height:12px;border:2px solid rgba(255,255,255,.45);border-top-color:#fff;border-radius:50%;vertical-align:-2px;margin-right:7px;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:1100px){.lookup{grid-template-columns:repeat(3,1fr)}.hero{grid-template-columns:1fr 1fr}.shipping-scenarios{grid-template-columns:1fr}}@media(max-width:720px){.app-shell{grid-template-columns:1fr}aside{display:none}main{padding:24px 16px}.lookup{grid-template-columns:1fr}.hero{grid-template-columns:1fr}h1{font-size:32px}}
</style></head>
<body><div class="app-shell">
<aside>
  <div class="brand">Silvia<br>Fulfillment <small>Etsy → Sensaria</small></div>
  <nav>
    <a class="nav" href="/">Dashboard</a>
    <a class="nav" href="/product-creator">Product Creator</a>
    <a class="nav" href="/listing-converter">Gelato → Silvia Converter</a>
    <a class="nav" href="/shipping-profile">Shipping Profile</a>
    <a class="nav" href="/pricing">Pricing & Shipping</a>
    <a class="nav" href="/compare">Supplier Comparison</a>
    <a class="nav active" href="/custom-size">Custom Size Lookup</a>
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
<h1>Custom Size Lookup</h1>
<p class="sub">Enter the customer's destination, exact requested size and product. The app checks the connected providers specifically for that request and ranks the available options by estimated landed cost.</p>
<div class="notice"><strong>Read-only quote:</strong> This lookup never creates an Etsy listing, shipping profile or supplier order. (To read Printify's print prices the first time, it makes a private, unpublished test product in your Printify shop and deletes it right after; the prices are saved.) Prodigi, Printify, Gelato, PrintShrimp and compatible Artelo poster routes are checked for this exact request. The destination list includes the full ISO country list, including countries outside the shop's normal Etsy shipping profile. Sensaria uses the captured full catalog plus captured shipping zones.</div>

<section class="card">
  <div class="lookup">
    <label>Destination country
      <select id="country">${countryOptions}</select>
    </label>
    <label>Product
      <select id="product">
        <option value="P">Poster</option>
        <option value="C" selected>Canvas</option>
        <option value="FC">Framed Canvas</option>
      </select>
    </label>
    <label>Width (in)
      <input id="width" type="number" min="1" max="120" step="0.1" value="20">
    </label>
    <label>Height (in)
      <input id="height" type="number" min="1" max="120" step="0.1" value="28">
    </label>
    <label id="frame-label" style="display:none">Frame
      <select id="frame">
        <option>Black</option>
        <option>White</option>
        <option>Natural</option>
        <option>Brown</option>
        <option>Gold</option>
      </select>
    </label>
    <button class="primary" id="lookup">Find best option</button>
  </div>
  <div class="shipping-settings"><label>Custom listing shipping approach
    <select id="shipping-mode">
      <option value="auto">Automatic suggestion — separate when supplier shipping is high</option>
      <option value="included">Free shipping — include delivery in artwork price</option>
      <option value="separate">Customer pays shipping — use Etsy custom order Shipping price</option>
    </select></label>
    <div class="help" id="shipping-guidance">For Etsy private custom orders, enter artwork and shipping in the separate Price and Shipping price fields. No delivery profile is needed. Standard listings stay unchanged.</div>
  </div>
  <div class="status" id="status">Ready. Choose the customer's destination country. Provider availability is checked independently of the shop's normal Etsy shipping profile.</div>
</section>

<section class="card">
  <h2>Crop artwork at this exact size</h2>
  <p class="sub">Uses the width and height above, including non-listing and custom sizes. The artwork must already be uploaded to R2; this does not change Etsy variants or create an order.</p>
  <div class="shipping-settings">
    <label>Stored artwork ID
      <input id="custom-crop-artwork" placeholder="SAC0018" autocomplete="off">
    </label>
    <button type="button" class="primary" id="custom-crop-queue">Generate artwork crop</button>
  </div>
  <div class="status" id="custom-crop-status">Enter a stored artwork ID, then queue the exact requested size. Generated files are saved in R2 separately from default listing crops.</div>
</section>

<section class="hero" id="hero">
  <div class="metric"><small>Best provider</small><strong id="winner">—</strong><div class="detail" id="winner-detail"></div></div>
  <div class="metric"><small>Estimated landed cost</small><strong id="winner-cost">—</strong><div class="detail">USD planning estimate</div></div>
  <div class="metric"><small>Suggested regular Etsy retail</small><strong id="regular-price">—</strong><div class="detail" id="sale-detail"></div></div>
  <div class="metric"><small>Artwork after shop discount</small><strong id="customer-price">—</strong><div class="detail" id="price-detail"></div></div>
  <div class="metric"><small>Custom delivery charged to buyer</small><strong id="customer-shipping">—</strong><div class="detail" id="customer-shipping-detail"></div></div>
  <div class="metric"><small>Customer total at checkout</small><strong id="customer-total">—</strong><div class="detail" id="customer-total-detail"></div></div>
  <div class="metric"><small>Est. profit (planning cost)</small><strong id="planned-profit">—</strong><div class="detail" id="profit-detail"></div></div>
  <div class="metric"><small>Est. profit (quoted cost)</small><strong id="quoted-profit">—</strong><div class="detail" id="profit-quote-detail"></div></div>
</section>
<section id="shipping-scenarios" class="shipping-scenarios" aria-label="Custom order shipping comparison"></section>

<div class="notice" id="profit-note" style="display:none">Suggested regular retail is based on the shop's existing size-price ladder; custom sizes between listed sizes are estimated by area, and international shipping may require a higher price. The cost-based minimum is only a price FLOOR, not your normal retail. For Etsy private custom orders, enter the final artwork price and separate delivery charge directly in the Price and Shipping price fields; no delivery profile is required. Standard sizes keep their existing shipping settings. For separately charged custom shipping, the fixed delivery fee is not discounted with the artwork. The estimated Etsy fee reserve applies to BOTH artwork and shipping. <strong>Planning profit</strong> uses the supplier cost plus the app's contingency; <strong>quoted profit</strong> uses only quoted production and shipping. Excludes ads, actual tax/duties, fixed fees, refunds and currency variation.</div>
<section class="card">
  <h2 style="margin:0 0 5px">Provider results</h2>
  <p class="sub" style="margin-bottom:14px">Availability and price are for the exact request above. Hover/status detail explains why a provider is not ranked.</p>
  <div class="table-wrap" id="table-wrap">
    <table><thead><tr><th>Rank</th><th>Provider</th><th>Status</th><th>Product</th><th>Shipping</th><th title="Supplier quote or estimate before tax. Gelato is a country-level estimate, not an exact checkout price for a specific address.">Quoted total (est.)</th><th>Planning total</th><th>Profit (planning)</th><th>Profit (quoted)</th><th>Details</th></tr></thead>
    <tbody id="rows"></tbody></table>
  </div>
  <div class="status" id="empty">Run a lookup to see provider results.</div>
</section>
<div class="notice" id="etsy-private-order-note" style="display:none"><strong>Etsy private custom order:</strong> Use the <strong>Artwork after shop discount</strong> figure as the intended final artwork charge in Etsy's <strong>Price</strong> field. Enter the <strong>Custom delivery charged to buyer</strong> amount directly in Etsy's <strong>Shipping price</strong> field (or US$0 for free delivery). No shipping profile is required. <strong>Check the customer's final checkout total for any additional Etsy sale or coupon</strong> before sending the private listing.</div>
<section class="card" id="printify-library-card" style="display:none">
 <h2 style="margin:0 0 8px">Printify Production Price Library</h2>
 <p class="sub" style="margin:0 0 14px">Printify shows its print price only on products in your Printify shop. For each Printify product and printer without a price, the app makes a <strong>private, unpublished test product</strong> in Printify, reads its prices for every size, and <strong>deletes it right away</strong>. The prices are saved, so later lookups for that product and printer need no test product. Nothing is published to Etsy or ordered.</p>
 <button class="primary" id="build-printify-library" type="button">Capture missing Printify prices now</button>
 <p class="status" id="printify-library-status">Missing Printify prices can be captured here when a comparison lacks them.</p>
</section>
</main></div>
<script>
(function(){
const country=document.getElementById('country'),product=document.getElementById('product'),width=document.getElementById('width'),height=document.getElementById('height'),frame=document.getElementById('frame'),frameLabel=document.getElementById('frame-label'),button=document.getElementById('lookup'),status=document.getElementById('status'),hero=document.getElementById('hero'),winner=document.getElementById('winner'),winnerCost=document.getElementById('winner-cost'),winnerDetail=document.getElementById('winner-detail'),customerPrice=document.getElementById('customer-price'),regularPrice=document.getElementById('regular-price'),priceDetail=document.getElementById('price-detail'),saleDetail=document.getElementById('sale-detail'),shippingMode=document.getElementById('shipping-mode'),shippingGuidance=document.getElementById('shipping-guidance'),shippingScenarios=document.getElementById('shipping-scenarios'),customerShipping=document.getElementById('customer-shipping'),customerShippingDetail=document.getElementById('customer-shipping-detail'),customerTotal=document.getElementById('customer-total'),customerTotalDetail=document.getElementById('customer-total-detail'),plannedProfit=document.getElementById('planned-profit'),quotedProfit=document.getElementById('quoted-profit'),profitDetail=document.getElementById('profit-detail'),profitQuoteDetail=document.getElementById('profit-quote-detail'),profitNote=document.getElementById('profit-note'),privateOrderNote=document.getElementById('etsy-private-order-note'),tableWrap=document.getElementById('table-wrap'),rows=document.getElementById('rows'),empty=document.getElementById('empty'),libraryCard=document.getElementById('printify-library-card'),libraryButton=document.getElementById('build-printify-library'),libraryStatus=document.getElementById('printify-library-status');
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>v==null||!Number.isFinite(Number(v))?'—':'$'+Number(v).toFixed(2);
function syncFrame(){frameLabel.style.display=product.value==='FC'?'grid':'none'}product.addEventListener('change',syncFrame);syncFrame();
function statusPill(r){const s=String(r?.status||'unavailable');const cls=r?.eligible?'':' '+(s==='error'?'bad':'warn');return '<span class="pill'+cls+'">'+esc(s)+'</span>';}
function offerBreakdown(record,mode){
 if(record.provider!=='Printify')return '';
 const offers=Array.isArray(record.meta?.offers)?record.meta.offers:[];
 const scan=record.meta?.scan||{};
 if(!record.meta?.scan)return '';
 const summary='Checked '+scan.wallArtBlueprints+' products and '+scan.blueprintProvidersScanned+' printer combinations. '+scan.exactSizeMatches+' exact matches, '+offers.length+' with shipping.';
 const pending=(scan.omittedExamples||[]).slice(0,scan.unverifiedShipping||0);
 const unverified=pending.length?'<p>Shipping unverified for '+esc(pending.map(x=>[x.printProvider,x.product,x.variantTitle].filter(Boolean).join(' · ')).join(', '))+'.</p>':'';
 const errorCount=Array.isArray(scan.catalogErrors)?scan.catalogErrors.length:0;
 const errors=unverified+(errorCount?'<p>'+errorCount+' Printify requests failed. Retry to check all options.</p>':'');
 if(!offers.length)return '<div class="offers"><p>'+esc(summary)+'</p>'+errors+'</div>';
 const head='<thead><tr><th>Printify product</th><th>Brand</th><th>Print provider</th><th>Variant</th><th>Production</th><th>Shipping</th><th>Quote total</th><th>Profit (planning)</th><th>Profit (quoted)</th></tr></thead>';
 const body=offers.map(o=>{const profit=o.profitByShippingMode?o.profitByShippingMode[mode]:o.profit;return '<tr><td>'+esc(o.product||'—')+'</td><td>'+esc(o.brand||'—')+'</td><td>'+esc(o.printProvider||'—')+'</td><td>'+esc(o.variantTitle||'—')+'</td><td>'+money(o.productionUsd)+'</td><td>'+money(o.shippingUsd)+'</td><td>'+money(o.quotedTotalUsd)+'</td><td>'+money(profit?.planningProfitUsd)+'</td><td>'+money(profit?.quotedProfitUsd)+'</td></tr>';}).join('');
 return '<details class="offers"><summary>View all '+offers.length+' Printify product / print-provider matches</summary><p>'+esc(summary)+'</p>'+errors+'<div class="offers-scroll"><table class="offer-table">'+head+'<tbody>'+body+'</tbody></table></div></details>';
}
let lastLookupData=null;
let captureWarning='';
function showCaptureWarning(message){
 captureWarning=message;
 libraryCard.style.display='block';
 libraryStatus.textContent=message;
 libraryStatus.className='status bad';
}
function scenarioCard(info,chosen,recommended){
 const p=info?.pricing;
 if(!info)return '';
 const name=info.mode==='separate'?'Customer pays shipping':'Free shipping included';
 const state=!info.available?'Unavailable':recommended===info.mode?'Recommended for this request':'Available option';
 return '<article class="shipping-choice'+(chosen===info.mode?' selected':'')+'"><div class="badge">'+esc(state)+'</div><h3>'+esc(name)+'</h3>'
  +'<div class="kv"><span>Regular Etsy artwork listing</span><strong>'+money(p?.suggestedRetailPriceUsd)+'</strong></div>'
  +'<div class="kv"><span>Artwork after shop discount</span><strong>'+money(p?.salePriceAfterDiscountUsd)+'</strong></div>'
  +'<div class="kv"><span>Delivery charged separately</span><strong>'+money(p?.customerShippingUsd)+'</strong></div>'
  +'<div class="kv"><span>Customer total before tax</span><strong>'+money(p?.buyerTotalUsd)+'</strong></div>'
  +'<div class="kv"><span>Profit using planning cost</span><strong>'+money(p?.estimatedContributionUsd)+'</strong></div>'
  +'<p>'+esc(info.warning||info.note||'')+'</p></article>';
}
function render(data){
 lastLookupData=data;
 const requested=shippingMode.value;
 const activeMode=requested==='auto'
   ? (data.recommendedShippingMode||data.shippingMode||'included') : requested;
 const option=data.shippingOptions?.[activeMode];
 const pCurrent=option?option.pricing:data.pricing;
 const providerProfits=option?option.providerProfits:(data.providerProfits||{});
 const suppliers=data.suppliers||{};const ranking=new Map((data.ranking||[]).map(x=>[x.provider,x.rank]));const fallback=['Sensaria','Prodigi','PrintShrimp','Printify','Gelato','Artelo','Printful','Lumaprints','Gooten'];
 const byProvider=Object.fromEntries(Object.values(suppliers).map(r=>[r.provider,r]));
 const order=fallback.slice().sort((a,b)=>{const ra=ranking.get(a),rb=ranking.get(b);if(ra!=null&&rb!=null)return ra-rb;if(ra!=null)return -1;if(rb!=null)return 1;return fallback.indexOf(a)-fallback.indexOf(b);});
 const printifyRow=byProvider.Printify||{};
 const missingOffers=(printifyRow.meta?.offers||[]).filter(item=>item.productionUsd==null);
 libraryCard.style.display=missingOffers.length||captureWarning?'block':'none';
 libraryButton.style.display=missingOffers.length?'':'none';
 libraryStatus.className=captureWarning?'status bad':'status';
 libraryStatus.textContent=captureWarning||(missingOffers.length+' Printify matches still need a production price.');
 rows.innerHTML=order.map(name=>{const r=byProvider[name]||{};const rank=ranking.get(name);const detail=[r.reason,r.basis,r.meta?.sku?'SKU '+r.meta.sku:'',r.meta?.printProvider?'Printify: '+r.meta.printProvider:'',r.meta?.deliveryDays?.min!=null?'Delivery '+r.meta.deliveryDays.min+'–'+r.meta.deliveryDays.max+' days':'',r.provider==='Gelato'&&r.meta?.shippingCountryMinimumUsd!=null?'Country minimum shipping '+money(r.meta.shippingCountryMinimumUsd)+' vs average '+money(r.meta.shippingCountryAverageUsd)+'; recipient checkout may differ':''].filter(Boolean).join(' · ');return '<tr><td class="rank">'+(rank||'—')+'</td><td><strong>'+esc(name)+'</strong></td><td>'+statusPill(r)+'</td><td>'+money(r.productCost)+'</td><td>'+money(r.shippingCost)+'</td><td>'+money(r.totalUsd)+'</td><td>'+money(r.modeledLandedUsd)+'</td><td>'+money(providerProfits[name.toLowerCase()]?.planningProfitUsd)+'</td><td>'+money(providerProfits[name.toLowerCase()]?.quotedProfitUsd)+'</td><td class="detail">'+esc(detail||'—')+offerBreakdown(r,activeMode)+'</td></tr>';}).join('');
 tableWrap.classList.add('show');empty.style.display='none';
 if(data.shippingOptions){
  shippingScenarios.innerHTML=scenarioCard(data.shippingOptions.included,activeMode,data.recommendedShippingMode)
    +scenarioCard(data.shippingOptions.separate,activeMode,data.recommendedShippingMode);
  shippingScenarios.classList.add('show');
  shippingGuidance.textContent='Automatic recommendation: '+(data.recommendedShippingMode==='separate'?'charge shipping separately':'include free shipping')+
    ' (supplier shipping threshold '+money(data.shippingThresholdUsd)+'). This is advisory only. For a private custom order, enter shipping in the Etsy Shipping price field; no delivery profile is needed.';
 }else{shippingScenarios.classList.remove('show');}
 if(data.winner){
  hero.classList.add('show');profitNote.style.display='block';privateOrderNote.style.display='block';
  winner.textContent=data.winner.provider;
  winnerCost.textContent=money(data.winner.modeledLandedUsd);
  winnerDetail.textContent=data.partial
    ? 'PROVISIONAL: lowest of completed providers. Other supplier quotes still unverified.'
    : data.winner.savingsVsNextBestUsd!=null
      ? 'Saves '+money(data.winner.savingsVsNextBestUsd)+' vs next best'
      : 'Only one eligible provider';
  if(pCurrent){
    const p=pCurrent;
    customerPrice.textContent=money(p.salePriceAfterDiscountUsd);
    regularPrice.textContent=money(p.suggestedRetailPriceUsd);
    const reference=p.referenceRetail;
    const source=p.retailPriceSource;
    const referenceSizes=Array.isArray(reference?.referenceSizes)?reference.referenceSizes.join(' and '):'';
    const sourceLabel=source==='interpolated-from-shop-sizes'
      ? 'custom size interpolated from '+referenceSizes
      : source==='existing-shop-size' ? 'configured shop retail'
      : source==='raised-above-shop-reference-for-shipping'
        ? 'retail raised to cover destination shipping'
        : 'cost-based floor; outside configured shop size range';
    saleDetail.textContent='Suggested · '+sourceLabel+' · '+p.shopSaleDiscountPercent+'% store discount';
    priceDetail.textContent='≈ CA$'+Number(p.minimumCustomerPriceCad||0).toFixed(2)+' · artwork after sale';
    customerShipping.textContent=money(p.customerShippingUsd);
    customerShippingDetail.textContent=activeMode==='separate'
      ? 'Enter in the private custom order Shipping price field · estimate'
      : 'Free delivery to customer';
    customerTotal.textContent=money(p.buyerTotalUsd);
    customerTotalDetail.textContent='≈ CA$'+Number(p.buyerTotalCad||0).toFixed(2)+' · artwork + delivery, before tax';
    plannedProfit.textContent=money(p.estimatedContributionUsd);
    plannedProfit.className=p.estimatedContributionUsd<0?'loss':'gain';
    profitDetail.textContent='≈ CA$'+Number(p.estimatedContributionCad||0).toFixed(2)+' · after '+p.etsyFeeReservePercent+'% Etsy fee reserve';
    quotedProfit.textContent=money(p.quotedProfitUsd);
    quotedProfit.className=p.quotedProfitUsd<0?'loss':'gain';
    profitQuoteDetail.textContent='≈ CA$'+Number(p.quotedProfitCad||0).toFixed(2)+' · before planning contingency';
  }else{
    customerPrice.textContent='—';regularPrice.textContent='—';
    customerShipping.textContent='—';customerTotal.textContent='—';
    customerShippingDetail.textContent=option?.warning||'No delivery charge could be calculated';
    customerTotalDetail.textContent='';
    plannedProfit.textContent='—';quotedProfit.textContent='—';
    priceDetail.textContent='';saleDetail.textContent='';
    profitDetail.textContent='';profitQuoteDetail.textContent='';
  }
 }else{
  hero.classList.remove('show');profitNote.style.display='none';privateOrderNote.style.display='none';
  shippingScenarios.classList.remove('show');
 }
}
const customCropButton=document.getElementById('custom-crop-queue');
const customCropStatus=document.getElementById('custom-crop-status');
function displayCustomCrop(size,asset,url){
 customCropStatus.replaceChildren();
 customCropStatus.className='status';
 customCropStatus.append(document.createTextNode('Crop ready: '+size+
   ' · '+String(asset?.width||'?')+' × '+String(asset?.height||'?')+' px. '));
 if(url){
  const a=document.createElement('a');a.href=url;a.target='_blank';
  a.rel='noopener noreferrer';a.textContent='Open R2 crop';a.style.textDecoration='underline';
  customCropStatus.append(a);
 }
}
async function pollCustomCrop(jobId,size){
 for(let i=0;i<180;i++){
  await new Promise(resolve=>setTimeout(resolve,3000));
  try{
   const response=await fetch('/api/crop-jobs/'+encodeURIComponent(jobId),{cache:'no-store'});
   const data=await response.json();
   if(!response.ok||!data.ok)throw Error(data.error||'Unable to get crop status.');
   const job=data.job||{};
   if(job.status==='completed'){
    const key=job.ratios?.[0];
    displayCustomCrop(size,job.resultAssets?.[key],data.previews?.[key]);return;
   }
   if(job.status==='failed')throw Error(job.error||'Crop worker failed.');
   customCropStatus.textContent='Crop '+size+': '+(job.message||job.status||'queued')+' · '+(job.progress||0)+'%';
  }catch(error){
   customCropStatus.className='status bad';
   customCropStatus.textContent=String(error.message||error)+'. Use the same artwork ID and size to retry.';
   return;
  }
 }
 customCropStatus.textContent='Crop is still processing. Re-enter the same artwork ID and dimensions to check again.';
}
customCropButton.addEventListener('click',async()=>{
 const artworkId=document.getElementById('custom-crop-artwork').value.trim().toUpperCase();
 const size=String(width.value||'')+'x'+String(height.value||'');
 customCropButton.disabled=true;customCropStatus.className='status';
 customCropStatus.textContent='Queueing artwork crop for '+size+'…';
 try{
  if(!(new RegExp('^SAC[0-9]+$')).test(artworkId))throw Error('Enter a valid existing SAC artwork ID.');
  const response=await fetch('/api/crop-jobs',{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({artworkId,size})});
  const data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.error||'Could not queue this artwork size.');
  if(data.cached){displayCustomCrop(data.size,data.asset,data.previewUrl);return;}
  customCropStatus.textContent='Queued '+data.size+' · '+(data.job?.id||'')+
   '. The shared workstation will create the crop.';
  if(data.job?.id)void pollCustomCrop(data.job.id,data.size);
 }catch(error){customCropStatus.className='status bad';customCropStatus.textContent=String(error.message||error);}
 finally{customCropButton.disabled=false;}
});
shippingMode.addEventListener('change',()=>{if(lastLookupData)render(lastLookupData);});
// Printify shows print prices only on products in the shop. Missing ones are
// captured automatically: the app makes a private, unpublished test product,
// reads its prices for every size, deletes it, and keeps the prices.
async function capturePrintifyPrices(){
 captureWarning='';
 libraryStatus.className='status';
 libraryButton.disabled=true;
 libraryStatus.textContent='Getting Printify\u2019s print prices for this size (only the first time for each Printify product and printer)…';
 try {
   const body={
     countryCode:country.value,productCode:product.value,
     width:Number(width.value),height:Number(height.value),
     frame:product.value==='FC'?frame.value:'',
     maxDrafts:4,
     confirm:'CREATE_UNPUBLISHED_PRINTIFY_PRICING_DRAFTS'
   };
   const response=await fetch('/api/printify/pricing-library/build',{
     method:'POST',headers:{'content-type':'application/json'},
     body:JSON.stringify(body)
   });
   const data=await response.json();
   if(!response.ok||!data.ok)throw Error(data.error||'Unable to capture Printify prices');
   const successes=data.created||[];
   const failures=data.errors||[];
   const deleted=[...successes,...failures].filter(item=>item.temporaryDraftDeleted).length;
   const warning=[...successes,...failures].filter(item=>item.warning).map(item=>item.printProvider+': '+item.warning);
   libraryStatus.textContent='Captured '+data.captured+' Printify print prices from '+successes.length+' test product(s); '+deleted+' deleted from Printify again.'+
     (data.pendingProviderPairsEstimate?' Still missing: '+data.pendingProviderPairsEstimate+' (captured on the next lookup).':'')+
     (failures.length?' Failures: '+failures.map(item=>item.printProvider+': '+item.error).join(' | '):'')+(warning.length?' Notes: '+warning.join(' | '):'');
   if(warning.length||failures.length)showCaptureWarning(libraryStatus.textContent);
   return data;
 } catch(error) {
   showCaptureWarning('Printify prices could not be captured. '+String(error?.message||error));
   return null;
 } finally {
   libraryButton.disabled=looking;
 }
}
function setBusy(value){
 looking=value;
 for(const field of [button,libraryButton,country,product,width,height,frame])field.disabled=value;
}
libraryButton.addEventListener('click',async()=>{
 if(looking)return;
 if(!window.confirm('Capture missing Printify prices using private test products? Each product is deleted after the check. Nothing is published or ordered.'))return;
 setBusy(true);
 try{
   if(!await capturePrintifyPrices())return;
   const data=await requestCustomQuote({...currentBody(),refreshOnly:['printify']},45000);
   render(data);
   showComparisonStatus(data);
 }catch(error){status.textContent='Printify refresh failed. '+String(error?.message||error);}
 finally{setBusy(false);}
});
async function requestCustomQuote(body,maxWaitMs){
  const response=await fetch('/api/custom-size/lookup',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(maxWaitMs)
  });
  const data=await response.json().catch(()=>null);
  if(!data)throw Error('Custom lookup returned an invalid response (HTTP '+response.status+').');
  if(!response.ok||!data.ok)throw Error(data.error||'Custom lookup failed (HTTP '+response.status+').');
  return data;
}
// One comparison per click. Printify prices it lacks are then captured by
// themselves (private test products, deleted at once) and only Printify is
// checked again, the other suppliers' quotes being kept.
let looking=false;

button.addEventListener('click',async()=>{
  if(looking)return;
  setBusy(true);
  captureWarning='';
  try{
    let data=await runLookup();
    const missing=d=>(d?.suppliers?.printify?.meta?.offers||[]).filter(item=>item.productionUsd==null).length;
    if(!data||!missing(data))return;
    for(let round=1;round<=3&&missing(data);round++){
      const before=missing(data);
      status.textContent='Checking production prices with private Printify test products…';
      const captured=await capturePrintifyPrices();
      if(!captured||(!captured.captured&&captured.attempted))break;
      status.textContent='Updating Printify prices…';
      try{data=await requestCustomQuote({...currentBody(),refreshOnly:['printify']},45000);render(data);}
      catch(error){status.className='status bad';status.textContent='Printify refresh failed. '+String(error?.message||error);return;}
      if(captureWarning||missing(data)>=before)break;
    }
    showComparisonStatus(data);
  }finally{setBusy(false);}
});
function showComparisonStatus(data){
  status.className=data.partial||captureWarning?'status bad':'status';
  const incomplete=(data.incompleteProviders||[]).map(key=>data.suppliers[key]?.provider||key).join(', ');
  status.textContent=data.partial
    ? 'Partial comparison: '+(data.winner?'lowest verified quote from '+data.winner.provider+'. ':'No verified quote yet. ')+
      'Checks still incomplete for '+incomplete+'. Only verified quotes count toward the ranking.'
    : data.winner
      ? 'Comparison complete · '+data.request.size+' '+data.request.product+' to '+data.request.countryCode+' · lowest eligible option: '+data.winner.provider+'.'
      : 'Comparison complete. No provider returned a fully priced eligible option.';
  if(captureWarning)status.textContent+=' Check the Printify warning below.';
}
function currentBody(){
  return {countryCode:country.value.trim().toUpperCase(),productCode:product.value,
    width:Number(width.value),height:Number(height.value),
    frame:product.value==='FC'?frame.value:'',shippingMode:shippingMode.value};
}
async function runLookup(){
  let result=null;
  button.disabled=true;button.innerHTML='<span class="spinner"></span>Checking providers…';
  status.className='status';
  status.textContent='Retrieving the captured Sensaria price first…';
  const body=currentBody();
  try{
    // Show a useful quote immediately even if a live supplier catalog stalls.
    try{
      const preview=await requestCustomQuote({...body,previewOnly:true},8000);
      render(preview);
      status.textContent='Sensaria estimate loaded. Checking other providers live (up to 24 seconds). Prices and ranking are provisional until these checks finish.';
    }catch(error){
      status.textContent='Preview was unavailable; checking live providers with a time limit…';
    }
    const data=await requestCustomQuote(body,36000);
    render(data);
    result=data;
    showComparisonStatus(data);
  }catch(error){
    status.className='status bad';
    status.textContent=error?.name==='TimeoutError'||error?.name==='AbortError'
      ? 'Live provider comparison exceeded its time limit. The Sensaria estimate above remains provisional. Please retry later.'
      : 'Custom lookup failed: '+String(error?.message||error)+'. If a Sensaria estimate appears above, it is provisional.';
  }finally{
    button.textContent='Find best option';
  }
  return result;
}
})();
</script></body></html>`;
}
