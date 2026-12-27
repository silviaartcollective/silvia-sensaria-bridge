export function renderListingConverterPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Gelato → Silvia Converter</title>
<style>
:root{--bg:#f4f1eb;--panel:#fffdfa;--ink:#20221e;--muted:#74776f;--line:#dfdcd4;--green:#536454;--green2:#e8eee7;--amber:#946b35;--amber2:#f5ead9;--red:#9b4439}
*{box-sizing:border-box}.batchbar[hidden]{display:none}.batch{font-weight:650;font-size:15px}.batch.done{color:var(--green)}.batch.attention{color:var(--amber)}body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}.shell{max-width:1500px;margin:0 auto;padding:34px 24px 55px}.top{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:20px}.toplinks{display:flex;gap:10px;flex-wrap:wrap}.btn,a.btn{border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);padding:10px 13px;font:inherit;font-size:13px;font-weight:700;text-decoration:none;cursor:pointer}.btn.primary{background:#30352e;color:#fff;border-color:#30352e}.btn.reconvert{background:#e8eee7;color:#314333;border-color:#c9d5c6}.btn.reconvert:hover{background:#dde8dc}.queue-remove{font-size:11px!important;padding:7px 10px!important;color:#8f5446!important}.reconvert-note{border:1px solid #e2e7dd;background:#f3f6f1;border-radius:8px;padding:9px 10px;color:#536454;font-size:11px}.etsy-view{display:inline-flex;align-items:center;justify-content:center;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:#fff;color:#3b453b;font-size:12px;font-weight:650;text-decoration:none;white-space:nowrap}.etsy-view:hover{border-color:#a7b5a6;background:#f4f7f2}.etsy-view:focus-visible{outline:2px solid var(--green);outline-offset:2px}.btn:disabled{opacity:.5;cursor:not-allowed}h1{font-family:Georgia,serif;font-weight:500;font-size:38px;margin:0 0 7px}.sub{margin:0;color:var(--muted);font-size:14px;line-height:1.55}.statusbar{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:14px 16px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:18px}.status{font-size:12px;color:var(--muted);line-height:1.5}.status.ok{color:var(--green)}.status.bad{color:var(--red)}.status.warn{color:var(--amber)}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.card{background:var(--panel);border:1px solid var(--line);border-radius:15px;overflow:hidden;box-shadow:0 10px 28px rgba(40,40,30,.05)}.preview{aspect-ratio:4/3;background:#ebe8e1;display:grid;place-items:center;overflow:hidden}.preview img{width:100%;height:100%;object-fit:cover}.preview .empty{font-size:12px;color:var(--muted)}.body{padding:15px}.title{font-weight:700;font-size:14px;line-height:1.4;margin-bottom:6px}.meta{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:11px}.pill{font-size:10px;padding:5px 7px;border-radius:999px;background:#f1eee8;color:var(--muted)}.pill.done{background:var(--green2);color:var(--green)}.pill.warn{background:var(--amber2);color:var(--amber)}.upload{display:grid;gap:9px;margin-top:11px}.upload input[type=file]{width:100%;font-size:13px;color:var(--muted)}input[type=file]::file-selector-button{margin-right:12px;padding:12px 22px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);font:inherit;font-size:14px;font-weight:700;cursor:pointer}input[type=file]::file-selector-button:hover{background:#f4f1ea}input[type=file]::-webkit-file-upload-button{margin-right:12px;padding:12px 22px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);font:inherit;font-size:14px;font-weight:700;cursor:pointer}.progress{height:6px;background:#e7e3dc;border-radius:99px;overflow:hidden}.progress span{display:block;width:0;height:100%;background:#667867;transition:width .2s}.cardstatus{font-size:11px;line-height:1.45;color:var(--muted);min-height:34px}.cardstatus.ok{color:var(--green)}.cardstatus.bad{color:var(--red)}.cardstatus.warn{color:var(--amber)}.search{width:min(460px,100%);padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:#fff;font:inherit}

.filters{display:flex;gap:8px;flex-wrap:wrap}.filters .btn[aria-pressed=true]{background:#30352e;color:#fff;border-color:#30352e}
.bulk{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:18px;margin-bottom:18px}.bulk h2{font-size:18px;margin:0 0 10px}
.bulk-drop{border:2px dashed #b9b5aa;border-radius:12px;padding:22px;text-align:center;display:block;cursor:pointer}.bulk-drop.over,.bulk-drop:focus-within{border-color:var(--green);background:var(--green2)}.bulk-drop input{position:absolute;opacity:0;width:1px;height:1px}
.bulk-row{display:grid;grid-template-columns:150px 20px 150px minmax(0,1fr);gap:14px;padding:14px 0;border-bottom:1px solid var(--line);align-items:start}.bulk-row.confirmed{background:var(--green2)}
.bulk-photo{width:150px;height:150px;object-fit:contain;background:#ece8df;border-radius:8px;display:grid;place-items:center;color:var(--muted);font-size:12px}.bulk-art .meta,.bulk-match .meta{display:block;overflow-wrap:anywhere;color:inherit}
.bulk-arrow{align-self:center;color:var(--muted)}.bulk-side{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.bulk-side .cardstatus,.bulk-side .search,.bulk-others{flex-basis:100%;margin:0;max-width:none}.bulk-others{display:flex;gap:6px;align-items:center}
.bulk-other{padding:0;border:1px solid var(--line);border-radius:6px;background:none;cursor:pointer}.bulk-mini{width:56px;height:56px;object-fit:cover;border-radius:6px;display:block}.bulk-tick{display:flex;gap:8px;align-items:center;font-weight:700;min-height:44px;cursor:pointer}.bulk-tick input{width:20px;height:20px}
.bulk-bar{position:sticky;bottom:0;background:var(--panel);display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:14px 0 4px}.bulk-bar[hidden],.restore[hidden],.queue-remove[hidden],.again[hidden]{display:none}
dialog{border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--ink);width:min(900px,94vw);max-height:88vh;overflow:auto}.compare{display:grid;grid-template-columns:1fr 1fr;gap:18px}.compare table{width:100%;border-collapse:collapse;font-size:12px}.compare td{padding:5px 4px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
@media(max-width:700px){.bulk-row{grid-template-columns:1fr 1fr}.bulk-arrow{display:none}.bulk-side{grid-column:1/-1}.bulk-photo{width:100%}.compare{grid-template-columns:1fr}.btn{min-height:44px}.shell{padding:20px 16px 40px}}
@media(max-width:1050px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:700px){.grid{grid-template-columns:1fr}.top{flex-direction:column}h1{font-size:31px}}

.app-shell{min-height:100vh;display:grid;grid-template-columns:238px minmax(0,1fr)}
.app-sidebar{background:#252820;color:#f8f5ee;padding:28px 20px;display:flex;flex-direction:column;min-height:100vh}
.app-sidebar .brand{font-family:Georgia,serif;font-size:24px;line-height:1.08;margin-bottom:30px}
.app-sidebar .brand small{display:block;font-size:12px;color:#b9beb3;margin-top:8px}
.app-sidebar nav{display:grid;gap:7px}
.app-sidebar .nav{padding:11px 12px;border-radius:9px;color:#cdd1c7;font-size:14px;text-decoration:none}
.app-sidebar .nav.active,.app-sidebar .nav:hover{background:#373b33;color:#fff}
.app-sidebar .foot{margin-top:auto;color:#aeb3a8;font-size:12px;line-height:1.5}
.app-shell>main{min-width:0;width:100%}
@media(max-width:720px){.app-shell{grid-template-columns:1fr}.app-sidebar{display:none}}

</style>
</head>
<body>
<div class="app-shell">
<aside class="app-sidebar">
  <div class="brand">Silvia<br>Fulfillment <small>Etsy → Sensaria</small></div>
  <nav>
    <a class="nav" href="/">Dashboard</a>
    <a class="nav" href="/product-creator">Product Creator</a>
    <a class="nav active" href="/listings?tab=converter">Listings</a>
    <a class="nav" href="/shipping-profile">Shipping Profile</a>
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
<main class="shell">
  <div class="top">
    <div>
      <h1>Gelato → Silvia listing converter</h1>
      <p class="sub">Moves old Gelato listings to Silvia variants, SKUs and prices. Photos, video, title, tags and description stay.</p>
    </div>
    
  </div>

  <div class="statusbar">
    <div><strong>Silvia PC crop worker</strong><div class="status" id="worker-status">Checking worker…</div></div>
    <a class="btn primary" id="launch-worker" href="pod-crop-worker://start">Launch Shared PC Crop Worker</a>
  </div>

  <div class="statusbar batchbar" id="batch-bar" hidden><div class="batch" id="batch-status" role="status" aria-live="polite"></div></div>

  <section class="bulk" aria-labelledby="bulk-title">
    <h2 id="bulk-title">Convert many at once</h2>
    <label class="bulk-drop" id="bulk-drop"><input id="bulk-files" type="file" multiple accept="image/jpeg,image/png,image/webp,image/tiff,.jpg,.jpeg,.png,.webp,.tif,.tiff">
      <strong>Drop your master artworks here</strong><br><span class="status">or click to choose them. The app suggests the listing for each one, and you check it.</span></label>
    <div class="status" id="bulk-status" role="status" aria-live="polite"></div>
    <div id="bulk-rows"></div>
    <datalist id="bulk-listings"></datalist>
    <div class="bulk-bar" id="bulk-bar" hidden><button class="btn primary" id="bulk-start" type="button" disabled>Convert</button><span class="status" id="bulk-count" role="status"></span><button class="btn" id="bulk-clear" type="button">Clear finished</button></div>
  </section>

  <div class="statusbar">
    <div class="filters" id="filters" role="group" aria-label="Show">
      <button class="btn" type="button" data-filter="todo" aria-pressed="true">Not converted</button><button class="btn" type="button" data-filter="working" aria-pressed="false">In progress</button>
      <button class="btn" type="button" data-filter="attention" aria-pressed="false">Needs attention</button><button class="btn" type="button" data-filter="converted" aria-pressed="false">Converted</button><button class="btn" type="button" data-filter="all" aria-pressed="false">All</button>
    </div>
    <input class="search" id="search" placeholder="Search listing title or Etsy listing ID">
    <div class="status" id="list-status">Loading Etsy listings…</div>
    <p class="sub">Listings with orders under an old SKU come first. Oldest originally listed first after that.</p>
    <button class="btn" id="refresh" type="button">Refresh listings</button>
  </div>

  <section class="grid" id="cards"></section>
  <dialog id="preview" aria-labelledby="preview-title"><h2 id="preview-title">Preview</h2><div id="preview-body"></div><form method="dialog"><button class="btn">Close</button></form></dialog>
</main>
</div>

<script>
const cards=document.getElementById('cards');
const listStatus=document.getElementById('list-status');
const workerStatus=document.getElementById('worker-status');
const search=document.getElementById('search');
const refresh=document.getElementById('refresh');
const launchWorker=document.getElementById('launch-worker');
let listingData=[],notConvertible=[],queueJobs=[];

// The batch counter: every listing started counts, and when none is still
// working it says Done. The next listing started after that begins a new batch.
const batchBar=document.getElementById('batch-bar'),batchStatus=document.getElementById('batch-status');
let batch=new Map(); // listingId -> {state:'working'|'done'|'attention', jobId}
const batchCount=state=>[...batch.values()].filter(v=>v.state===state).length;
// What the server has saved, for this page after a reload and for other tabs.
let saved={items:[],counts:{total:0,done:0,attention:0,needFile:0,working:0}};
function paintProgress(){
 for(const item of saved.items){
  if(batch.get(String(item.listingId))?.state==='working'||(item.stage!=='attention'&&queueForListing(item.listingId)))continue;
  const card=cards.querySelector('article[data-listing-id="'+item.listingId+'"]');
  if(!card||item.stage==='done')continue;
  card.querySelector('.again').hidden=item.stage!=='attention';
  const status=card.querySelector('.cardstatus');
  status.className='cardstatus '+(item.stage==='attention'?'bad':'warn');
  status.textContent=item.message+(item.needsFile?' The page was closed before it was uploaded: choose this file again.':'');
  card.querySelector('.progress span').style.width=item.percent+'%';
 }
}
async function refreshProgress(){
 try{
  const response=await fetch('/api/listing-converter/progress',{cache:'no-store'});
  const data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.error||'Progress unavailable');
  // Listings that moved to another group since the last look: redraw, unless a
  // file is chosen or something is being typed on a card.
  const groups=()=>listingData.map(groupOf).join();
  const before=groups();saved=data;renderBatch();
  for(const item of data.items)if(item.stage==='done'){const row=listingData.find(v=>Number(v.listingId)===Number(item.listingId));if(row&&!row.converted){row.converted=true;row.conversionStatus='converted';row.artworkId=item.artworkId;}}
  if(groups()!==before){if([...cards.querySelectorAll('.master')].some(input=>input.files.length)||batchCount('working'))renderFilters();else renderCards();}
  paintProgress();
 }catch(error){console.warn('Converter progress:',error.message)}
}
function renderBatch(){
 if(!batch.size){
  const c=saved.counts;
  batchBar.hidden=!(c.working||c.attention);
  batchStatus.className='batch '+(c.working?'':'attention');
  batchStatus.textContent=c.working+' in progress · '+c.done+' done today'+(c.attention?' · '+c.attention+' need attention':'')+
   (c.needFile?' · '+c.needFile+' waiting for their file':'');
  return;
 }
 batchBar.hidden=false;
 const total=batch.size,done=batchCount('done'),attention=batchCount('attention'),working=batchCount('working');
 const plural=n=>n===1?' listing':' listings';
 if(working){
  batchStatus.className='batch';
  batchStatus.textContent='Processing '+total+plural(total)+' · '+done+' done'+
   (attention?' · '+attention+' need attention':'')+' · '+working+' in progress';
 }else{
  batchStatus.className='batch '+(attention?'attention':'done');
  batchStatus.textContent='Done · '+done+' of '+total+plural(total)+' converted'+
   (attention?' · '+attention+' need attention (see the red or amber cards)':'');
 }
}
function batchStart(listingId){
 const id=String(listingId);
 if(batch.size&&!batchCount('working'))batch=new Map();
 batch.set(id,{state:'working',jobId:''});
 renderBatch();
}
function batchJob(listingId,jobId){
 const entry=batch.get(String(listingId));
 if(entry)entry.jobId=String(jobId||'');
}
// Listings hidden by the search count too, so this reads the queue itself.
function batchFromQueue(){
 for(const [id,entry] of batch){
  if(entry.state!=='working'||!entry.jobId)continue;
  const job=queueJobs.find(j=>String(j.id)===entry.jobId);
  if(job?.status==='completed')batchSettle(id,'done',job.id);
  else if(['failed','canceled'].includes(job?.status))batchSettle(id,'attention',job.id);
 }
}
function batchSettle(listingId,state,jobId){
 const entry=batch.get(String(listingId));
 if(!entry||entry.state!=='working')return;
 // An older Etsy job of a listing started again does not settle the new one.
 if(jobId!==undefined&&entry.jobId!==String(jobId))return;
 entry.state=state;
 renderBatch();
}

const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// A burst of clicks must not start dozens of R2 uploads or reservations at once.
// The setup slot is released as soon as the crop job has been queued, rather
// than occupying the slot during potentially long crop processing.
const MAX_SIMULTANEOUS_SETUPS=2;
let activeSetups=0;
const waitingSetups=[];
function withSetupSlot(work,onWaiting){
 return new Promise((resolve,reject)=>{
  const start=async()=>{
   activeSetups++;
   try{resolve(await work())}
   catch(error){reject(error)}
   finally{
    activeSetups--;
    const next=waitingSetups.shift();
    if(next)next();
   }
  };
  if(activeSetups>=MAX_SIMULTANEOUS_SETUPS){
   onWaiting?.(waitingSetups.length+1);
   waitingSetups.push(start);
  }else void start();
 });
}
function temporaryNetworkFailure(error){
 const name=String(error?.name||'');
 const message=String(error?.message||error||'');
 return /^(TimeoutError|AbortError|TypeError|NetworkError)$/i.test(name)||
  /timed? out|timeout|failed to fetch|network (?:request|error)|fetch failed/i.test(message);
}
async function requestJsonRetry(url,options={},maxAttempts=4){
 for(let attempt=0;attempt<maxAttempts;attempt++){
  try{
   // A request that never answers would hold its upload slot and stop every
   // conversion queued behind it; it is retried instead.
   const response=await fetch(url,options.signal?options:{...options,signal:globalThis.AbortSignal?.timeout?.(90000)});
   const data=await response.json();
   const retryable=[408,429,500,502,503,504].includes(response.status)||
     (!response.ok&&temporaryNetworkFailure({message:data?.error}));
   if(retryable&&attempt+1<maxAttempts){
    await sleep(850*(2**attempt)+Math.floor(Math.random()*250));continue;
   }
   if(!response.ok||!data?.ok)throw Error(data?.error||'Request failed ('+response.status+')');
   return data;
  }catch(error){
   if(attempt+1>=maxAttempts||!temporaryNetworkFailure(error))throw error;
   await sleep(850*(2**attempt)+Math.floor(Math.random()*250));
  }
 }
 throw Error('Temporary network failure; retry this listing.');
}

async function detectOrientation(file){
  try{
    const bitmap=await createImageBitmap(file);
    const orientation=bitmap.width===bitmap.height?'square':bitmap.width>bitmap.height?'landscape':'portrait';
    bitmap.close();
    return orientation;
  }catch{return 'portrait'}
}

async function artworkFingerprint(file){
  if(!globalThis.crypto?.subtle)throw new Error('Secure browser file verification is unavailable. Open this app over HTTPS.');
  const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
}

async function putFile(url,file,onProgress,contentType){
  onProgress(20);
  for(let attempt=0;attempt<3;attempt++){
   try{
    // Time limit by size (2 min plus 4 s per MB, at most 30 min): a stalled upload
    // is retried rather than holding its slot forever.
    const limit=Math.min(30*60000,120000+Math.ceil((file.size||0)/1048576)*4000);
    const response=await fetch(url,{method:'PUT',
     headers:{'content-type':contentType||file.type||'image/jpeg'},body:file,
     signal:globalThis.AbortSignal?.timeout?.(limit)});
    if(!response.ok){
     if(![408,429,500,502,503,504].includes(response.status)||attempt===2)
      throw Error('Cloudflare upload failed ('+response.status+')');
    }else{onProgress(65);return}
   }catch(error){
    if(attempt===2||!temporaryNetworkFailure(error))throw error;
   }
   onProgress(20);
   await sleep(1100*(2**attempt));
  }
}

// One batched request monitors ALL waiting artworks rather than a separate
// request every 1.5 seconds for each listing. Network timeouts never discard jobs.
const cropWaiters=new Map();
let cropPollActive=false,cropPollFailures=0;
async function pollAllCrops(){
 try{
  const ids=[...cropWaiters.keys()];
  if(!ids.length)return;
  const jobs={};
  for(let index=0;index<ids.length;index+=50){
   const part=ids.slice(index,index+50);
   const response=await fetch('/api/listing-converter/crop-status?ids='+encodeURIComponent(part.join(',')),
    {cache:'no-store'});
   if(!response.ok)throw Error('Crop status temporarily unavailable ('+response.status+')');
   const data=await response.json();
   if(!data.ok)throw Error(data.error||'Crop status unavailable');
   Object.assign(jobs,data.jobs||{});
  }
  cropPollFailures=0;
  for(const [id,listeners] of cropWaiters){
   const job=jobs[id];
   if(!job)continue;
   const progress=Number(job.progress||0);
   for(const watcher of listeners){
    watcher.setProgress(Math.max(68,Math.min(94,progress||72)));
    if(job.status==='completed')watcher.resolve({ok:true,job});
    else if(job.status==='failed')watcher.reject(Error(job.error||'Crop worker failed'));
    else watcher.setStatus('Crop '+String(job.currentRatio||job.message||'queued')+
      (progress?' · '+progress+'%':'')+' — other listings remain queued');
   }
   if(job.status==='completed'||job.status==='failed')cropWaiters.delete(id);
  }
 }catch(error){
  cropPollFailures++;
  for(const listeners of cropWaiters.values())
   for(const watcher of listeners)
    watcher.setStatus('Crop still queued or processing; reconnecting after a temporary network issue ('+
      String(error?.name||'network timeout')+'). No artwork was discarded.');
 }finally{
  if(cropWaiters.size){
   setTimeout(pollAllCrops,cropPollFailures?Math.min(30000,4000*(2**Math.min(cropPollFailures,3))):6000);
  }else{
   cropPollActive=false;
  }
 }
}
function waitForCrop(jobId,setStatus,setProgress){
 return new Promise((resolve,reject)=>{
  const id=String(jobId||'');
  if(!/^crop_[0-9a-f-]{36}$/i.test(id)){
   reject(Error('Missing production crop job ID'));return;
  }
  const entries=cropWaiters.get(id)||[];
  entries.push({resolve,reject,setStatus,setProgress});
  cropWaiters.set(id,entries);
  setProgress(70);
  setStatus('Production crop queued; waiting for shared workstation…');
  if(!cropPollActive){
   cropPollActive=true;
   void pollAllCrops();
  }
 });
}

// Each Convert click used to open the launch link, even with the worker running:
// a cmd window flashed every time, and leaving the page for the link while other
// artworks were uploading could cut them off. It now opens only when the worker
// is offline, at most once every 2 minutes.
let workerOnline=null,workerLaunchAt=0;
function launchWorkerIfOffline(){
  if(workerOnline!==false||Date.now()-workerLaunchAt<120000)return;
  workerLaunchAt=Date.now();
  try{window.location.href='pod-crop-worker://start'}catch{}
}
async function refreshWorker(){
  try{
    const r=await fetch('/api/crop-worker/status',{cache:'no-store'});
    const d=await r.json();
    if(!r.ok)throw new Error();
    const w=d.worker||{};
    workerOnline=Boolean(w.online);
    if(w.online){
      workerStatus.className='status ok';
      workerStatus.textContent=w.busy?'Online · currently cropping':'Online · ready';
    }else{
      workerStatus.className='status warn';
      workerStatus.textContent='Offline · launch it before converting a listing';
    }
  }catch{
    workerStatus.className='status bad';
    workerStatus.textContent='Could not read crop worker status';
  }
}

launchWorker.addEventListener('click',()=>{
  workerStatus.className='status';
  workerStatus.textContent='Launch requested from Windows…';
  setTimeout(async()=>{
    await refreshWorker();
    if(workerStatus.textContent.includes('Offline')){
      workerStatus.className='status warn';
      workerStatus.textContent='Still offline. Run the updated shared worker/setup-worker.cmd once, supply all 3 Render tokens, then launch the shared PC worker.';
    }
  },3000);
});

function queueForListing(listingId){
 return queueJobs.filter(j=>Number(j.request?.listingId)===Number(listingId))
  .sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')))[0]||null;
}
function showQueueState(item,card){
 const job=queueForListing(item.listingId),button=card.querySelector('.convert');
 const status=card.querySelector('.cardstatus'),remove=card.querySelector('.queue-remove');
 const input=card.querySelector('.master'),progress=card.querySelector('.progress span');
 const active=job&&['queued','running'].includes(job.status);
 remove.hidden=job?.status!=='queued';remove.disabled=!active;
 card.querySelector('.restore').hidden=!item.restorable||job?.status==='running'||Boolean(active&&job.request.restore);
 button.disabled=!!active;input.disabled=!!active;
 if(!job)return;
 if(job.status==='queued'&&job.retryAt){
  // It would go now if pressed: the server moves the same job to the front.
  button.textContent='Try again now';button.disabled=false;
  status.className='cardstatus warn';
  status.textContent='Temporary problem while: '+(job.stage||'converting')+'. '+(job.error||'')+
   ' The app tries again by itself at '+new Date(job.retryAt).toLocaleTimeString()+' (try '+(Number(job.retries||0)+1)+' of 5).';
  progress.style.width='96%';
 }else if(job.status==='queued'){
  button.textContent='Queued'+(job.position?' (#'+job.position+')':'');
  status.className='cardstatus warn';
  status.textContent='Waiting in Etsy queue'+(job.position?' · Position '+job.position:'')+
   ' · Artwork '+job.request.artworkId+'. Other listings continue independently.';
  progress.style.width='96%';
 }else if(job.status==='running'){
  button.textContent='Converting…';status.className='cardstatus';
  status.textContent=job.progress||'Applying Etsy variants and verifying prices…';
  progress.style.width='97%';
 }else if(job.status==='completed'&&job.request.restore){
  button.textContent=item.converted?'Reconvert listing':'Retry Etsy conversion';
  status.className='cardstatus ok';
  status.textContent='Old version restored and checked on Etsy.'+
   (job.result?.warnings?.length?' Please check: '+job.result.warnings.join(', ')+'.':'')+' The artwork is saved, so you can convert again.';
  progress.style.width='0%';item.restorable=false;
 }else if(job.status==='completed'){
  button.textContent=item.converted?'Reconvert listing':'Converted';
  status.className='cardstatus ok';
  status.textContent='Etsy conversion verified · '+job.request.artworkId+
   ' · '+String(job.result?.enabledVariants||0)+' variants checked.';
  progress.style.width='100%';item.converted=true;item.restorable=false;item.artworkId=job.request.artworkId;
 }else if(job.status==='failed'){
  const canRetrySaved=!item.converted&&item.conversionStatus==='reserved'&&Boolean(item.artworkId);
  button.textContent=item.converted?'Reconvert listing':(canRetrySaved?'Retry Etsy conversion':'Retry conversion');
  status.className='cardstatus bad';
  const previousError=String(job.error||'Unknown error');
  const oldError=previousError.includes('Etsy did not preserve the original description and section link.');
  status.textContent=(oldError?'Earlier conversion attempt failed before the updated verification. ':'' )+
   (job.stage?'Stopped at: '+job.stage+'. ':'Last attempt: ')+previousError+
   (job.nextStep?' Next: '+job.nextStep:'')+
   (canRetrySaved?' Retry Etsy settings with saved artwork '+item.artworkId+
    ' (no artwork re-upload or re-cropping needed).':' Existing artwork remains available.');
 }else if(job.status==='canceled'){
  button.textContent=item.converted?'Reconvert listing':'Upload artwork & convert';
  status.className='cardstatus';
  status.textContent=job.attempts?'Stopped by you while waiting for another try.':'Queued conversion canceled before Etsy changed.';
 }
}
async function refreshConversionQueue(){
 try{
  const response=await fetch('/api/listing-converter/queue',{cache:'no-store'});
  const result=await response.json();
  if(!response.ok||!result.ok)throw Error(result.error||'Queue unavailable');
  queueJobs=Array.isArray(result.jobs)?result.jobs:[];
  batchFromQueue();
  for(const card of cards.querySelectorAll('article[data-listing-id]')){
   const item=listingData.find(v=>String(v.listingId)===card.dataset.listingId);
   if(item)showQueueState(item,card);
  }
 }catch(error){console.warn('Conversion queue:',error.message)}
}
async function queuedConversion(item,card,payload){
 const result=await requestJsonRetry('/api/listing-converter/convert',{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify(payload)
 });
 if(!result.job)throw Error(result.error||'Could not queue Etsy conversion');
 batchJob(item.listingId,result.job.id);
 queueJobs=queueJobs.filter(j=>j.id!==result.job.id);
 queueJobs.push({...result.job,position:result.position});
 showQueueState(item,card);void refreshConversionQueue();
}
async function restoreListing(item,card){
 if(!confirm('Put the old version of listing #'+item.listingId+' back on Etsy?\\n\\nIts variants, SKUs, prices, shipping profile, section, attributes and description return to how they were before the conversion started.'))return;
 const result=await requestJsonRetry('/api/listing-converter/restore',{method:'POST',
  headers:{'content-type':'application/json'},body:JSON.stringify({listingId:item.listingId})});
 queueJobs=queueJobs.filter(j=>j.id!==result.job.id);queueJobs.push({...result.job,position:result.position});
 showQueueState(item,card);void refreshConversionQueue();
}
async function removeQueuedConversion(item,card){
 const job=queueForListing(item.listingId);
 if(!job||job.status!=='queued')return;
 if(!confirm('Remove this listing from the Etsy conversion queue? Uploaded artwork and crops will remain saved.'))return;
 const response=await fetch('/api/listing-converter/queue/'+encodeURIComponent(job.id)+'/cancel',{method:'POST'});
 const result=await response.json();
 if(!response.ok||!result.ok)throw Error(result.error||'Could not remove queued conversion');
 await refreshConversionQueue();
}
// Render listing cards immediately. Preview requests are limited and only start
// when a card nears the viewport; Etsy no longer gates the initial page render.
const previewQueue=[],pendingPreviews=new Set();
let activePreviews=0;
const MAX_PREVIEW_REQUESTS=4;
function updateCardPreview(item){
 const id=String(item.listingId);
 const card=cards.querySelector('article[data-listing-id="'+id+'"]');
 const preview=card?.querySelector('.preview');
 if(!preview)return;
 preview.innerHTML=item.firstImageUrl
  ?'<img src="'+esc(item.firstImageUrl)+'" loading="lazy" decoding="async" alt="">'
  :'<div class="empty">'+
    (item.imageError?'Etsy image preview unavailable':'No listing image')+'</div>';
}
function pumpPreviews(){
 while(activePreviews<MAX_PREVIEW_REQUESTS&&previewQueue.length){
  const listingId=previewQueue.shift();
  activePreviews++;
  void (async()=>{
   let data;
   try{
    const res=await fetch('/api/listing-converter/listing-image?listingId='+
      encodeURIComponent(String(listingId)),{cache:'no-store'});
    data=await res.json();
    if(!res.ok||!data.ok)throw Error(data.error||'Preview unavailable');
   }catch(error){
    data={firstImageUrl:null,imageCount:0,imageError:String(error?.message||error)};
   }finally{
    const item=listingData.find(row=>Number(row.listingId)===listingId);
    if(item){
     item.firstImageUrl=data.firstImageUrl||null;
     item.imageCount=Number(data.imageCount||0);
     item.imageError=data.imageError||null;
     item.imageLoaded=true;
     updateCardPreview(item);
    }
    pendingPreviews.delete(listingId);
    activePreviews--;
    pumpPreviews();
   }
  })();
 }
}
function queuePreview(item){
 const id=Number(item.listingId);
 if(!Number.isSafeInteger(id)||id<=0||item.imageLoaded||pendingPreviews.has(id))return;
 pendingPreviews.add(id);
 previewQueue.push(id);
 pumpPreviews();
}
const previewObserver=typeof IntersectionObserver==='function'?
 new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(!entry.isIntersecting)continue;
   previewObserver.unobserve(entry.target);
   const id=Number(entry.target.dataset.listingId);
   const item=listingData.find(row=>Number(row.listingId)===id);
   if(item)queuePreview(item);
  }
 },{rootMargin:'400px 0px'}):null;

// Which filter a listing belongs to, from what the server saved.
let filter='todo',orderCounts={};
const savedFor=id=>saved.items.find(item=>Number(item.listingId)===Number(id));
function groupOf(item){
 const progress=savedFor(item.listingId),job=queueForListing(item.listingId);
 if(progress?.stage==='attention'||(job?.status==='failed'&&!item.converted))return 'attention';
 if(item.converted&&job?.status==='failed'&&job.request.reconvert)return 'attention';
 if((progress&&progress.stage!=='done')||['queued','running'].includes(job?.status)||batch.get(String(item.listingId))?.state==='working')return 'working';
 return item.converted||progress?.stage==='done'?'converted':'todo';
}
const ordersOf=item=>orderCounts[item.listingId]||{orders:0,open:0};
function renderFilters(){
 const totals={todo:0,working:0,attention:0,converted:0,all:listingData.length};
 for(const item of listingData)totals[groupOf(item)]++;
 for(const button of document.querySelectorAll('#filters [data-filter]')){
  button.dataset.label||=button.textContent;
  button.textContent=button.dataset.label+' '+totals[button.dataset.filter];
  button.setAttribute('aria-pressed',String(button.dataset.filter===filter));
 }
}
async function loadOrderCounts(){
 try{
  const response=await fetch('/api/listing-converter/order-counts',{cache:'no-store'}),data=await response.json();
  if(response.ok&&data.ok){orderCounts=data.counts;if(Object.keys(orderCounts).length&&!batchCount('working'))renderCards();}
 }catch(error){console.warn('Order counts:',error.message)}
}
async function showPreview(item,shape){
 const dialog=document.getElementById('preview'),body=document.getElementById('preview-body');
 document.getElementById('preview-title').textContent=item.title||('Listing #'+item.listingId);
 body.textContent='Loading… Nothing is changed on Etsy.';dialog.showModal();
 try{
  const response=await fetch('/api/listing-converter/preview?listingId='+item.listingId+(shape?'&width='+shape.width+'&height='+shape.height:''),{cache:'no-store'}),data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.error||'Preview unavailable');
  const table=(title,rows)=>'<div><h3>'+title+' ('+rows.length+')</h3><table>'+rows.map(row=>'<tr><td>'+esc(row.options)+'</td><td>'+esc(row.sku||'no SKU')+'</td><td>'+(row.price==null?'':Number(row.price).toFixed(2))+'</td></tr>').join('')+'</table></div>';
  body.innerHTML='<p class="status">This is only a preview. Nothing was changed on Etsy.'+(data.shapeKnown?'':' Shown for a portrait artwork: choose the artwork first to see its own sizes.')+'</p>'+
   '<p>Shipping profile: '+esc(data.shippingBefore)+' → '+esc(data.shippingAfter)+'</p>'+
   '<div class="compare">'+table('Now on Etsy',data.before)+table('After converting',data.after)+'</div>';
 }catch(error){body.textContent='The preview could not be loaded: '+String(error.message||error);}
}
async function tryAgain(item,card){
 const result=await requestJsonRetry('/api/listing-converter/continue',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({listingId:item.listingId})});
 saved=result;renderBatch();renderFilters();await refreshConversionQueue();void refreshProgress();
}
document.getElementById('filters').addEventListener('click',event=>{
 const button=event.target.closest('[data-filter]');if(!button)return;
 filter=button.dataset.filter;renderCards();
});
function renderCards(){
  if(previewObserver)previewObserver.disconnect();
  const q=search.value.trim().toLowerCase();
  cards.innerHTML='';
  renderFilters();
  // A search looks through every listing, whatever the filter.
  const visible=listingData.filter(item=>q?String(item.title||'').toLowerCase().includes(q)||String(item.listingId).includes(q):filter==='all'||groupOf(item)===filter)
   .map((item,index)=>({item,index})).sort((a,b)=>(a.item.converted?0:ordersOf(a.item).orders)<(b.item.converted?0:ordersOf(b.item).orders)?1:
    (a.item.converted?0:ordersOf(a.item).orders)>(b.item.converted?0:ordersOf(b.item).orders)?-1:a.index-b.index).map(row=>row.item);
  listStatus.textContent=visible.length+' of '+listingData.length+' Etsy listings shown'+(notConvertible.length?' · '+notConvertible.length+' not listed here: digital, inactive, sold out or expired':'');

  for(const item of visible){
    const card=document.createElement('article');
    card.className='card';
    card.dataset.listingId=String(item.listingId);
    const mapped=item.artworkId?'<span class="pill done">'+esc(item.artworkId)+'</span>':'<span class="pill warn">Gelato / not linked</span>';
    const bought=item.converted?0:ordersOf(item).orders,open=ordersOf(item).open;
    const state='<span class="pill">'+esc(item.state||'')+'</span>'+(bought?'<span class="pill warn">'+bought+(bought===1?' order':' orders')+(open?' · '+open+' to send':'')+'</span>':'');
    const image=item.firstImageUrl
      ?'<img src="'+esc(item.firstImageUrl)+'" loading="lazy" decoding="async" alt="">'
      :'<div class="empty">'+(item.imageLoaded
       ?(item.imageError?'Etsy image preview unavailable':'No listing image')
       :'Preview loads when visible')+'</div>';

    card.innerHTML=
      '<div class="preview">'+image+'</div>'+
      '<div class="body">'+
        '<div class="title">'+esc(item.title||'Untitled listing')+'</div>'+
        '<div class="meta">'+state+mapped+'<span class="pill">#'+esc(item.listingId)+'</span></div>'+
        '<div class="meta"><a class="etsy-view" href="https://www.etsy.com/listing/'+encodeURIComponent(String(item.listingId))+'" target="_blank" rel="noopener noreferrer" aria-label="View listing '+esc(item.listingId)+' on Etsy">View on Etsy ↗</a></div>'+ 
        (item.originalListedAt?'<div class="meta">Originally listed: '+esc(new Date(item.originalListedAt).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}))+'</div>':'')+
        '<div class="upload">'+
          (item.converted
           ?'<div class="status reconvert-note">Choose a new master to replace the artwork, or leave the file empty to regenerate the crops from the master already stored in R2. Either way the artwork folder is rewritten only after verification. Artwork ID '+esc(item.artworkId)+' is preserved.</div>'
           :'<div class="status">Select the matching master artwork to convert this listing.</div>')+
          '<input class="master" type="file" accept="image/jpeg,image/png,image/webp,image/tiff,.jpg,.jpeg,.png,.webp,.tif,.tiff" aria-label="'+(item.converted?'Upload replacement master artwork (optional)':'Upload master artwork')+'">'+
          '<button class="btn '+(item.converted?'reconvert':'primary')+' convert" type="button">'+(item.converted?'Reconvert listing':'Upload artwork & convert')+'</button>'+
          '<button class="btn queue-remove" type="button" hidden>Remove from queue</button>'+
          '<button class="btn again" type="button" hidden>Try again</button>'+
          '<button class="btn restore" type="button" hidden>Restore old version</button>'+
          (item.converted?'':'<button class="btn preview-changes" type="button">Preview changes</button>')+
          '<div class="progress"><span></span></div>'+
          '<div class="cardstatus '+(item.converted?'ok':'')+'">'+(item.converted?'Linked to '+esc(item.artworkId)+' · Silvia variants active.'+(item.reconversionCount?' · Reconverted '+item.reconversionCount+' time(s).':''):'Select the master artwork that belongs to this listing.')+'</div>'+
        '</div>'+
      '</div>';

    const button=card.querySelector('.convert');
    button.addEventListener('click',()=>item.converted?reconvertListing(item,card):convertListing(item,card));
    card.querySelector('.queue-remove').addEventListener('click',()=>{
      removeQueuedConversion(item,card).catch(error=>{
       const status=card.querySelector('.cardstatus');
       status.className='cardstatus bad';status.textContent=String(error.message||error);
      });
    });
    card.querySelector('.preview-changes')?.addEventListener('click',()=>void showPreview(item));
    card.querySelector('.again').addEventListener('click',()=>{
      const button=card.querySelector('.again');button.disabled=true;
      tryAgain(item,card).catch(error=>{
       const status=card.querySelector('.cardstatus');
       status.className='cardstatus bad';status.textContent=String(error.message||error);
      }).finally(()=>{button.disabled=false;});
    });
    card.querySelector('.restore').addEventListener('click',()=>{
      restoreListing(item,card).catch(error=>{
       const status=card.querySelector('.cardstatus');
       status.className='cardstatus bad';status.textContent='The restore could not be queued: '+String(error.message||error);
      });
    });
    cards.appendChild(card);
    showQueueState(item,card);
    if(!item.imageLoaded){
     if(previewObserver)previewObserver.observe(card);
     else queuePreview(item);
    }
  }
  paintProgress();
}

async function reconvertListing(item,card){
  const button=card.querySelector('.convert');
  const input=card.querySelector('.master');
  const status=card.querySelector('.cardstatus');
  const bar=card.querySelector('.progress span');
  const artworkId=String(item.artworkId||'').trim();
  const file=input?.files?.[0];
  if(!artworkId){
    status.className='cardstatus bad';
    status.textContent='The linked artwork ID is missing. Refresh listings before reconverting.';
    return;
  }
  const useExistingMaster=!file;
  const orientation=useExistingMaster?'auto':await detectOrientation(file);
  const approved=useExistingMaster
   ?confirm(
    'Regenerate the production crops for this listing from the master already stored in R2?\\n\\n'+
    item.title+'\\nArtwork ID: '+artworkId+'\\n\\n'+
    'No upload is needed. The stored master is newly cropped on the shared PC worker and, after verification, '+
    'the master, crops and manifest in the '+artworkId+' folder are rewritten and the Silvia variants reapplied. '+
    'Old derived files (production renders, size crops) older than 7 days are removed. '+
    'Existing photos, video, title, description and tags are kept.\\n\\n'+
    'To replace the artwork itself, Cancel and choose a new master file instead.')
   :confirm(
    'Reconvert this Silvia Etsy listing with new artwork?\\n\\n'+
    item.title+'\\nArtwork ID: '+artworkId+'\\nNew file: '+file.name+'\\n\\n'+
    'Your new master artwork will be uploaded to R2 and newly cropped on the shared PC worker. '+
    'After the crops are verified, the current Silvia variants, SKUs, prices and listing settings will be reapplied. '+
    'The original master remains available until Etsy verification succeeds. '+
    'Existing photos, video, title, description and tags are kept.'
  );
  if(!approved)return;
  batchStart(item.listingId);
  button.disabled=true;input.disabled=true;
  bar.style.width='5%';
  status.className='cardstatus';
  let revision=null;
  try{
    const setup=await withSetupSlot(async()=>{
     let reserved;
     if(useExistingMaster){
      status.textContent='Copying the stored master for '+artworkId+' inside R2 (no upload)…';
      reserved=await requestJsonRetry('/api/listing-converter/reconvert/reserve',{
       method:'POST',headers:{'content-type':'application/json'},
       body:JSON.stringify({listingId:item.listingId,artworkId,useExistingMaster:true})
      });
      bar.style.width='65%';
     }else{
      status.textContent='Checking the new master artwork before upload…';
      const sha256=await artworkFingerprint(file);
      bar.style.width='9%';
      status.textContent='Reserving a fresh upload for '+artworkId+' (no new artwork ID)…';
      reserved=await requestJsonRetry('/api/listing-converter/reconvert/reserve',{
       method:'POST',headers:{'content-type':'application/json'},
       body:JSON.stringify({listingId:item.listingId,artworkId,orientation,
        master:{filename:file.name,contentType:file.type||'image/jpeg',size:file.size,sha256}})
      });
     }
     revision=reserved.revision;
     if(useExistingMaster){
      // Stored master already copied into the staging folder.
     }else if(!reserved.uploadAlreadyPresent){
      status.textContent='Uploading fresh master artwork '+file.name+' for '+artworkId+'…';
      await putFile(reserved.upload.uploadUrl,file,p=>{bar.style.width=p+'%'},reserved.upload.contentType);
     }else{
      status.textContent='Resuming previously uploaded master '+file.name+'…';
      bar.style.width='65%';
     }
     bar.style.width='68%';
     status.textContent='Queueing replacement production crops for '+artworkId+'…';
     const started=await requestJsonRetry('/api/listing-converter/reconvert/crop',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({listingId:item.listingId,artworkId,revision})
     });
     return {jobId:started.job?.id,cropsReady:started.job?.status==='completed',
      workerOnline:started.worker?.online};
    },position=>{
     status.textContent='Waiting for artwork upload slot (#'+position+
      '). Existing master and other conversions remain safe.';
    });
    if(!setup.cropsReady&&!setup.workerOnline){
     status.className='cardstatus warn';
     status.textContent=useExistingMaster
      ?'Crops queued from the stored master. Start the shared PC worker, then click Reconvert listing again (no file) to resume. Existing artwork and Etsy listing are unchanged.'
      :'New master uploaded and crops queued. Start the shared PC worker, then choose this same file and click Reconvert listing to resume. Existing artwork and Etsy listing are unchanged.';
     batchSettle(item.listingId,'attention');
     return;
    }
    if(!setup.cropsReady){
     await waitForCrop(setup.jobId,
      message=>{status.textContent='New artwork · '+message},
      percentage=>{bar.style.width=percentage+'%'});
    }
    bar.style.width='95%';
    status.className='cardstatus';
    status.textContent='New crops completed. Adding Etsy reconversion to the queue…';
    await queuedConversion(item,card,{listingId:item.listingId,artworkId,reconvert:true,revision});
    bar.style.width='96%';
  }catch(error){
    batchSettle(item.listingId,'attention');
    status.className='cardstatus bad';
    status.textContent='Reconversion incomplete: '+String(error.message||error)+
      '. Existing artwork ID remains '+artworkId+'. '+(useExistingMaster?'Retry when ready.':'Keep this file selected and retry if needed.');
    bar.style.width='0%';
  }finally{
    if(!['queued','running'].includes(queueForListing(item.listingId)?.status)){
      button.disabled=false;input.disabled=false;
    }
  }
}

async function retrySavedEtsyConversion(item,card){
 const job=queueForListing(item.listingId);
 const waiting=job?.status==='queued'&&job.retryAt,restored=job?.status==='completed'&&job.request.restore;
 if(!job||!(job.status==='failed'||waiting||restored)||item.conversionStatus!=='reserved'||!item.artworkId)return false;
 if(!confirm('Retry Etsy conversion for listing #'+item.listingId+' with saved artwork '+item.artworkId+
  '?\\n\\nThe master artwork and completed crop files will be reused from Cloudflare R2. '+
  'Etsy settings, SKUs and pricing will be verified again. No artwork re-upload is required.'))return true;
 const button=card.querySelector('.convert'),input=card.querySelector('.master');
 const status=card.querySelector('.cardstatus');
 batchStart(item.listingId);
 button.disabled=true;
 status.className='cardstatus';
 status.textContent='Retrying Etsy conversion using saved '+item.artworkId+'…';
 try{
  await queuedConversion(item,card,{listingId:item.listingId,artworkId:item.artworkId});
 }catch(error){
  batchSettle(item.listingId,'attention');
  status.className='cardstatus bad';
  status.textContent='Etsy retry could not be queued: '+String(error?.message||error);
  button.disabled=false;
  input.disabled=false;
 }
 return true;
}

async function convertListing(item,card){
 // A completed crop retry must not ask for the artwork twice.
 if(await retrySavedEtsyConversion(item,card))return;
 const input=card.querySelector('.master'),button=card.querySelector('.convert');
 const status=card.querySelector('.cardstatus'),bar=card.querySelector('.progress span');
 const file=input.files?.[0];
 if(!file){
  status.className='cardstatus bad';
  status.textContent='Choose the matching master artwork first.';return;
 }
 const confirmed=confirm(
  'Convert this Etsy listing to the Silvia system?\\n\\n'+item.title+
  '\\n\\nThe listing stays live/draft. The master will be uploaded to R2 and its production crops queued. '+
  'The conversion queue verifies Etsy settings, SKUs and pricing after crops finish. '+
  'Existing photos, video, title, description and tags stay in place.'
 );
 if(!confirmed)return;
 batchStart(item.listingId);
 launchWorkerIfOffline();
 button.disabled=true;input.disabled=true;bar.style.width='5%';
 status.className='cardstatus';
 try{
  const orientation=await detectOrientation(file);
  const setup=await withSetupSlot(async()=>{
   status.textContent='Reserving the artwork ID safely…';
   const d=await requestJsonRetry('/api/listing-converter/reserve',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({listingId:item.listingId,orientation,
     master:{filename:file.name,contentType:file.type||'image/jpeg',size:file.size}})
   });
   const artworkId=d.artworkId,previouslyQueuedCropJobId=d.cropJobId||null;
   if(d.resumed)status.textContent=d.replacedFile?'Using '+file.name+' for '+artworkId+' (an earlier try was left unfinished)…':
    'Resuming '+artworkId+' with the existing ID…';
   if(d.uploadAlreadyPresent){
    status.textContent='Artwork '+artworkId+' already in R2; reusing the uploaded source…';
    bar.style.width='65%';
   }else{
    status.textContent='Uploading '+artworkId+' master to Cloudflare R2…';
    await putFile(d.upload.uploadUrl,file,p=>{bar.style.width=p+'%'},d.upload.contentType);
   }
   status.textContent='Verifying uploaded artwork…';
   await requestJsonRetry('/api/artworks/'+encodeURIComponent(artworkId)+'/complete',{method:'POST'});
   bar.style.width='68%';
   let completedCrop=null;
   if(previouslyQueuedCropJobId){
    const previous=await requestJsonRetry('/api/crop-jobs/'+encodeURIComponent(previouslyQueuedCropJobId));
    if(previous.job?.status==='completed')completedCrop=previous.job;
    if(previous.job?.status==='failed')
     throw Error(previous.job.error||'Existing crop job failed');
   }
   if(completedCrop)return {artworkId,cropsReady:true};
   status.textContent='Adding production crops to the shared worker queue…';
   const started=await requestJsonRetry('/api/crop-jobs',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({artworkId,orientation})
   });
   return {artworkId,cropsReady:started.job?.status==='completed',
    cropJobId:started.job?.id,workerOnline:started.worker?.online};
  },position=>{
   status.textContent='Waiting for a free artwork upload slot (#'+position+
    '). Other conversions will continue in order.';
   bar.style.width='5%';
  });
  if(!setup.cropsReady&&!setup.workerOnline){
   status.className='cardstatus warn';
   status.textContent='Artwork '+setup.artworkId+' safely uploaded; crops are queued. '+
    'Start worker/start-worker.cmd on your PC, then retry with the same file to resume. No Etsy changes were made.';
   batchSettle(item.listingId,'attention');
   return;
  }
  if(!setup.cropsReady){
   await waitForCrop(setup.cropJobId,message=>{status.textContent=message},
    percentage=>{bar.style.width=percentage+'%'});
  }
  bar.style.width='95%';
  status.textContent='Crops complete. Adding '+setup.artworkId+' to the Etsy conversion queue…';
  await queuedConversion(item,card,{listingId:item.listingId,artworkId:setup.artworkId});
  bar.style.width='96%';
 }catch(error){
  batchSettle(item.listingId,'attention');
  status.className='cardstatus bad';
  status.textContent=String(error?.message||error)+
   (temporaryNetworkFailure(error)
    ?' — Temporary network timeout. Reuse the same master and retry; saved uploads and crops are preserved.':'');
 }finally{
  if(!['queued','running'].includes(queueForListing(item.listingId)?.status)){
   button.disabled=false;input.disabled=false;
  }
 }
}

async function loadListings(){
  refresh.disabled=true;
  listStatus.className='status';
  listStatus.textContent='Loading Etsy listing details…';
  try{
    const r=await fetch('/api/listing-converter/listings',{cache:'no-store'});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error||'Could not load listings');
    const previous=new Map(listingData.map(item=>[Number(item.listingId),item]));
    notConvertible=d.notConvertible||[];
    listingData=(d.listings||[]).map(item=>{
      const before=previous.get(Number(item.listingId));
      return before?.imageLoaded&&!before.imageError
       ?{...item,firstImageUrl:before.firstImageUrl,imageCount:before.imageCount,
          imageError:null,imageLoaded:true}
       :{...item,imageLoaded:false};
    });
    renderCards();
    void refreshConversionQueue().then(refreshProgress);
    void loadOrderCounts();
  }catch(error){
    listStatus.className='status bad';
    listStatus.textContent=String(error.message||error);
  }finally{
    refresh.disabled=false;
  }
}

search.addEventListener('input',renderCards);
// What converter-bulk-client.js uses from this page.
window.ConverterPage={skuPrefix:'SAC',listings:()=>listingData,notConvertible:()=>notConvertible,busy:id=>['working'].includes(groupOf({listingId:id})),withSetupSlot,requestJsonRetry,putFile,launchWorkerIfOffline,
 preview:showPreview,refresh:refreshProgress};
refresh.addEventListener('click',loadListings);
refreshWorker();
loadListings();
setInterval(refreshWorker,12000);
setInterval(()=>{void refreshConversionQueue()},5000);
setInterval(()=>{void refreshProgress()},8000);
</script>
<script type="module" src="/assets/converter-bulk-client.js"></script>
</body>
</html>`;
}
