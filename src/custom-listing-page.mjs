// Custom Order Listing page (custom-listing.mjs; script: custom-listing-client.js).
export function renderCustomListingPage({ shopName = 'Silvia', idPrefix = 'SAC' } = {}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${shopName} | Custom Order Listing</title>
<style>
:root{--bg:#f4f1eb;--panel:#fffdfa;--ink:#242921;--muted:#72776f;--line:#dcd8cf;--soft:#e8eee7}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 Inter,system-ui,sans-serif}
.shell{display:grid;grid-template-columns:238px minmax(0,1fr);min-height:100vh}aside{background:#252820;color:#fff;padding:25px}
main{padding:30px;min-width:0;max-width:1100px}h1,h2{font-family:Georgia,serif;font-weight:500}h1{font-size:35px;margin:0 0 5px}h2{font-size:22px;margin:0 0 12px}
.sub{color:var(--muted);margin:0 0 20px}.panel{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:20px;margin-bottom:16px}
label{display:grid;gap:6px;font-weight:650;font-size:13px}.hint{font-weight:400;color:var(--muted)}
input,select,textarea{font:inherit;background:#fff;border:1px solid #d4d0c6;padding:10px;border-radius:8px;width:100%}
textarea{min-height:80px;resize:vertical}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.wide{grid-column:1/-1}
button{font:inherit;background:#fff;border:1px solid var(--line);padding:10px 14px;border-radius:8px;cursor:pointer;font-weight:650}
button.primary{background:#313c32;color:#fff;border-color:#313c32}button:disabled{opacity:.6;cursor:default}
.row{display:flex;gap:10px;align-items:end;flex-wrap:wrap}.row>label{flex:1}
.source{display:flex;gap:14px;align-items:center}.source img{width:110px;height:110px;object-fit:cover;border-radius:9px;background:var(--soft)}
.notice{padding:11px 13px;border-radius:9px;background:#eaf0e9;color:#37583b;margin:12px 0;white-space:pre-wrap}.notice.error{background:#fff0e9;color:#964538}.notice.warn{background:#fff7e8;color:#785c36}
.hidden{display:none!important}.plan dt{font-weight:650;margin-top:8px}.plan dd{margin:2px 0 0}
@media(max-width:800px){.shell{grid-template-columns:1fr}aside{display:none}main{padding:20px 15px}.grid{grid-template-columns:1fr}}
</style></head><body><div class="shell"><aside><div class="brand">${shopName} Fulfillment</div><nav><a class="nav" href="/">Dashboard</a><a class="nav active" href="/custom-listing">Custom Order Listing</a></nav></aside><main>
<h1>Custom Order Listing</h1>
<p class="sub">Make an Etsy draft for one buyer's custom request: one of your listings, at the size, product, frame and price you agreed. It copies the listing's details and photos. Review the draft in Etsy. It is not reserved for a specific buyer. When they buy it, the order shows under Custom Orders.</p>
<div class="panel"><h2>1. The artwork</h2>
<div class="row"><label>Etsy listing <span class="hint">its link or listing ID: the artwork the buyer wants</span><input id="source" placeholder="https://www.etsy.com/listing/…"></label><button type="button" id="load">Load listing</button></div>
<div id="source-box" class="source hidden" style="margin-top:14px"><img id="source-photo" alt=""><div><b id="source-title"></b><div class="hint" id="source-meta"></div></div></div>
</div>
<div class="panel"><h2>2. The request</h2><div class="grid">
<label>Product<select id="product"><option value="P">Poster</option><option value="C" selected>Canvas</option><option value="FC">Framed Canvas</option></select></label>
<label>Width (inches) <span class="hint">as it hangs</span><input id="width" type="number" min="4" max="100" step="1" placeholder="30"></label>
<label>Height (inches)<input id="height" type="number" min="4" max="100" step="1" placeholder="40"></label>
<label id="frame-label" class="hidden">Frame<select id="frame"><option>Black</option><option>White</option><option>Natural</option><option>Brown</option><option>Gold</option></select></label>
<label>Price (USD) <span class="hint">listing price, before your shop-wide sale</span><input id="price" type="number" min="0.2" step="0.01"></label>
<label>Buyer's name <span class="hint">optional, in the title</span><input id="buyer" maxlength="40"></label>
<label class="wide">Note for the description <span class="hint">optional: what was agreed</span><textarea id="note" maxlength="1000"></textarea></label>
</div>
<div class="row" style="margin-top:14px"><button type="button" id="suggest">Suggest price</button><span class="hint" id="suggest-note"></span></div>
<div id="gold-note" class="notice warn hidden">Gold frames are made by Lumaprints or Prodigi, not Sensaria: when the order comes in, send it to one of them.</div>
</div>
<div class="panel">
<label style="display:flex;gap:10px;align-items:center"><input id="eu" type="checkbox" style="width:auto"> EU custom order</label>
<div id="eu-panel" class="hidden">
<p class="hint">For a single draft only. Choose the buyer's destination and check suppliers for the exact size above. This does not change the original listing or guarantee checkout in France.</p>
<div class="row"><label>Deliver to<select id="eu-country"></select></label><button type="button" id="eu-check">Check EU options</button></div>
<div class="hint" role="status" id="eu-status" style="margin-top:12px"></div>
<div id="eu-choices" class="hidden">
<div class="grid" style="margin-top:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
<label>Supplier · quoted cost in USD<select id="eu-provider"></select></label>
<label>Etsy shipping profile<select id="eu-profile"></select></label>
</div>
<p id="eu-origin" class="hint"></p>
<label style="display:flex;gap:10px;align-items:start"><input id="eu-verified" type="checkbox" style="width:auto;flex:none">I have confirmed with this supplier that this product will ship from the selected profile's actual location to this destination.</label>
</div></div></div>
<div class="panel"><h2>3. Check and create</h2>
<div class="row"><button type="button" id="preview">Preview the draft</button><button type="button" class="primary" id="create" disabled>Create Etsy draft</button></div>
<div id="plan" class="hidden"><dl class="plan"><dt>Title</dt><dd id="plan-title"></dd><dt>SKU</dt><dd id="plan-sku"></dd><dt>Product</dt><dd id="plan-summary"></dd><dt>Photos copied</dt><dd id="plan-photos"></dd><dt>Description begins</dt><dd id="plan-desc" style="white-space:pre-wrap"></dd></dl></div>
<div id="status" class="notice hidden" role="status"></div>
</div>
</main></div><script src="/custom-listing-client.js" defer></script></body></html>`;
}
