// Listings → Replace a photo → Crop first photos (temporary): check every
// listing's first photo, then crop the ticked ones (first-photo-crop.mjs).
(()=>{'use strict';
const $=id=>document.getElementById(id);
if(!$('fc-scan'))return;
const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const say=(text,kind='')=>{const n=$('fc-status');n.className='notice'+(kind?' '+kind:'');n.textContent=text;n.classList.toggle('hidden',!text);};
async function call(path,body){
 const res=await fetch('/api/first-photo-crop'+path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const data=await res.json().catch(()=>({}));
 if(!res.ok||data.ok===false)throw Error(data.error||'Request failed (HTTP '+res.status+').');
 return data;
}
const ticked=new Set();let job=null,running=false,timer=0,listed='',autoTicked='';
function count(){
 const n=[...ticked].filter(id=>job?.items?.some(i=>String(i.listingId)===id&&i.status==='to-crop')).length;
 $('fc-crop').textContent='Crop '+n+' first photo'+(n===1?'':'s');$('fc-crop').disabled=running||!n;
}
function render(){
 const items=job?.items||[];
 $('fc-scan').disabled=running;$('fc-stop').classList.toggle('hidden',!running);
 if(!job){$('fc-results').classList.add('hidden');count();return;}
 const toCrop=items.filter(i=>i.status==='to-crop').length,cropped=items.filter(i=>i.status==='cropped').length;
 const skipped=items.filter(i=>i.status==='skipped').length,failed=items.filter(i=>i.status==='failed').length;
 let text='';
 if(job.status==='scanning')text='Checking listings… '+job.checked+' of '+(job.total||'?')+'.';
 else if(job.status==='cropping')text='Cropping on Etsy… '+(job.done||0)+' of '+(job.toDo||0)+' done'+(job.failed?' · '+job.failed+' failed':'')+'.';
 else if(job.status==='failed')text='The check stopped: '+(job.error||'unknown error');
 else text=toCrop+' to crop · '+cropped+' cropped · '+skipped+' left as they are'+(failed?' · '+failed+' failed':'')+(job.status==='stopped'?' (stopped)':'')+'.';
 say(text,job.status==='failed'?'error':'');
 $('fc-results').classList.toggle('hidden',!items.length);
 // The list is rebuilt only when it changes, so ticks are not lost.
 const key=items.map(i=>i.listingId+':'+i.status).join(',');
 if(key===listed){count();return;}
 // A finished check ticks every photo to crop, once.
 if(job.status==='scanned'&&autoTicked!==job.startedAt){autoTicked=job.startedAt;for(const i of items)if(i.status==='to-crop')ticked.add(String(i.listingId));}
 listed=key;
 const box=$('fc-list');box.replaceChildren();
 for(const i of items.slice().sort((a,b)=>(a.status==='to-crop'?0:1)-(b.status==='to-crop'?0:1))){
  const row=make('label','fc-item'+(i.status!=='to-crop'?' off':''));
  const tick=make('input');tick.type='checkbox';tick.disabled=i.status!=='to-crop'||running;tick.checked=i.status==='to-crop'&&ticked.has(String(i.listingId));
  tick.addEventListener('change',()=>{tick.checked?ticked.add(String(i.listingId)):ticked.delete(String(i.listingId));count();});
  const img=make('img');img.loading='lazy';img.alt='';if(i.thumb)img.src=i.thumb;
  const info=make('div');info.append(make('b','',i.title||('Listing '+i.listingId)),
   make('div','muted',{ 'to-crop':'To crop · '+i.reason,cropped:'Cropped',skipped:i.reason,failed:'Failed: '+(i.error||'') }[i.status]||i.status));
  row.append(tick,img,info);box.append(row);
 }
 count();
}
async function refresh(){
 try{const d=await call('');job=d.job;running=d.running;$('fc-since').textContent=new Date(d.since).toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'});render();}
 catch(error){say(String(error.message||error),'error');}
 clearTimeout(timer);if(running)timer=setTimeout(refresh,2500);
}
$('fc-scan').addEventListener('click',async()=>{
 try{ticked.clear();listed='';await call('/scan',{});running=true;render();setTimeout(refresh,800);}catch(error){say(String(error.message||error),'error');}
});
$('fc-crop').addEventListener('click',async()=>{
 const ids=[...ticked];if(!ids.length)return;
 if(!confirm('Crop the first photo of '+ids.length+' listing'+(ids.length===1?'':'s')+' on Etsy?\n\nEach first photo is replaced by the same photo slightly zoomed in. This cannot be undone from the app.'))return;
 try{await call('/crop',{listingIds:ids.map(Number),confirm:'CROP FIRST PHOTOS'});running=true;render();setTimeout(refresh,800);}catch(error){say(String(error.message||error),'error');}
});
$('fc-stop').addEventListener('click',async()=>{try{await call('/stop',{});}catch{}});
$('fc-all').addEventListener('click',()=>{for(const i of job?.items||[])if(i.status==='to-crop')ticked.add(String(i.listingId));listed='';render();});
$('fc-none').addEventListener('click',()=>{ticked.clear();listed='';render();});
// A check already done is not ticked again on this visit.
call('').then(d=>{autoTicked=d.job?.startedAt||'';}).catch(()=>{}).finally(refresh);
})();
