import crypto from 'node:crypto';
import {getJsonObject,putJsonObject,isMissingR2Object} from './r2.mjs';

const STORE_KEY='state/listing-conversion-queue-v1.json';
const MAX_RECORDS=350;
const RUNNING_EXPIRES_MS=3*60*1000;
// A temporary failure is tried again after these waits, then needs attention.
export const RETRY_DELAYS_MS=[60*1000,5*60*1000,15*60*1000,45*60*1000];
// A conversion the server never finished (it restarted each time) stops here.
const MAX_INTERRUPTIONS=5;
let tail=Promise.resolve();
const clone=value=>JSON.parse(JSON.stringify(value));
const lock=fn=>{
 const job=tail.then(fn,fn);
 tail=job.catch(()=>{});
 return job;
};
export function normalizeConversionQueue(data){
 return {version:1,jobs:Array.isArray(data?.jobs)?data.jobs:[]};
}
export async function readConversionQueue(){
 try{return normalizeConversionQueue(await getJsonObject(STORE_KEY))}
 catch(error){if(isMissingR2Object(error))return {version:1,jobs:[]};throw error}
}
async function saveQueue(store){
 const pending=store.jobs.filter(j=>['queued','running'].includes(j.status));
 const history=store.jobs.filter(j=>!['queued','running'].includes(j.status))
  .sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))
  .slice(0,Math.max(0,MAX_RECORDS-pending.length));
 const jobs=[...pending,...history]; // Never trim active work, even under heavy backlog.
 await putJsonObject(STORE_KEY,{version:1,jobs});
}
function validate(input){
 const listingId=Number(input?.listingId),artworkId=String(input?.artworkId||'').toUpperCase();
 if(!Number.isSafeInteger(listingId)||listingId<=0)throw Error('Valid Etsy listing ID required.');
 if(!/^(SAC|JAC)\d+$/.test(artworkId))throw Error('A linked artwork ID is required.');
 const reconvert=input?.reconvert===true,revision=String(input?.revision||'');
 if(reconvert&&!/^[a-f0-9-]{36}$/i.test(revision))
  throw Error('The newly uploaded artwork revision is required for reconversion.');
 // Puts the listing's Etsy backup back instead of converting (converter-safety.mjs).
 if(input?.restore===true)return {listingId,artworkId,reconvert:false,revision:null,restore:true};
 return {listingId,artworkId,reconvert,revision:reconvert?revision:null};
}
export async function enqueueConversion(input){
 const request=validate(input);
 return lock(async()=>{
  const store=await readConversionQueue();
  const existing=store.jobs.find(job=>job.request.listingId===request.listingId&&
   (job.status==='queued'||job.status==='running'));
  if(existing&&request.restore&&existing.status==='queued'&&!existing.request.restore){
   // Restoring wins over a conversion still waiting for its next try.
   existing.status='canceled';existing.progress='Canceled';existing.retryAt=null;
   existing.error='Canceled: the old listing is being restored';
   existing.updatedAt=existing.completedAt=new Date().toISOString();
  }else if(existing){
   if(JSON.stringify(existing.request)!==JSON.stringify(request))
    throw Error('Another conversion is already queued for this listing. Wait for it to complete or cancel before trying different artwork.');
   // Asked again while waiting for its next automatic try: it goes now.
   if(existing.retryAt){existing.retryAt=null;existing.updatedAt=new Date().toISOString();await saveQueue(store);}
   return {job:clone(existing),reused:true,position:queuePosition(store,existing.id)};
  }
  const now=new Date().toISOString();
  const job={id:'listing_'+crypto.randomUUID(),request,status:'queued',createdAt:now,
   updatedAt:now,startedAt:null,completedAt:null,attempts:0,progress:'Waiting for Etsy conversion queue',
   error:null,result:null};
  store.jobs.push(job);
  await saveQueue(store);
  return {job:clone(job),reused:false,position:queuePosition(store,job.id)};
 });
}
function queuePosition(store,id){
 const awaiting=store.jobs.filter(job=>job.status==='queued')
  .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
 return awaiting.findIndex(job=>job.id===id)+1;
}
export async function getConversionJob(id){
 const store=await readConversionQueue();
 const job=store.jobs.find(row=>row.id===String(id));
 if(!job)return null;
 return {...clone(job),position:job.status==='queued'?queuePosition(store,job.id):0};
}
export async function getConversionQueueSummary(){
 const store=await readConversionQueue();
 const cutoff=Date.now()-30*60*1000;
 const jobs=store.jobs.filter(j=>['queued','running','failed'].includes(j.status)||
  (['completed','canceled'].includes(j.status)&&Date.parse(j.completedAt||0)>cutoff));
 return jobs.map(j=>({...clone(j),position:j.status==='queued'?queuePosition(store,j.id):0}));
}
export async function claimNextConversion(){
 return lock(async()=>{
  const store=await readConversionQueue(),now=Date.now();
  let reclaimed=false;
  // After a Render restart an orphan can be retried; conversion operations
  // verify SKU/pricing before reporting success and reuse existing Artwork ID.
  for(const job of store.jobs){
   if(job.status!=='running')continue;
   const updated=Date.parse(job.updatedAt||0);
   if(Number.isFinite(updated)&&now-updated>RUNNING_EXPIRES_MS){
    job.interruptions=(Number(job.interruptions)||0)+1;
    if(job.interruptions>MAX_INTERRUPTIONS){
     job.status='failed';job.progress='Conversion requires attention';reclaimed=true;
     job.error='The server restarted '+job.interruptions+' times during this conversion.';
     job.nextStep='Press Retry. If it happens again, check the app\'s logs in Render.';
     job.updatedAt=job.completedAt=new Date().toISOString();
     continue;
    }
    job.status='queued';job.progress='Recovering conversion after an interrupted server run';reclaimed=true;
   }
  }
  if(store.jobs.some(j=>j.status==='running')){if(reclaimed)await saveQueue(store);return null}
  const next=store.jobs.filter(j=>j.status==='queued'&&!(Date.parse(j.retryAt||0)>now))
    .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)))[0];
  if(!next){if(reclaimed)await saveQueue(store);return null}
  next.status='running';next.startedAt=new Date().toISOString();
  next.updatedAt=next.startedAt;next.attempts++;
  next.retryAt=null;next.error=null;next.stage='';
  next.progress='Applying and verifying Etsy variants';
  await saveQueue(store);
  return clone(next);
 });
}
export async function updateConversionJob(id,{status,progress,error,result,stage}={}){
 return lock(async()=>{
  const store=await readConversionQueue(),job=store.jobs.find(j=>j.id===String(id));
  if(!job)throw Error('Conversion queue job not found');
  if(['completed','failed','canceled'].includes(job.status))return clone(job);
  if(status&&['running','completed','failed','canceled'].includes(status))job.status=status;
  if(stage!==undefined)job.stage=String(stage).slice(0,80);
  if(progress!==undefined)job.progress=String(progress).slice(0,300);
  if(error!==undefined)job.error=String(error||'').slice(0,700);
  if(result!==undefined)job.result=result;
  job.updatedAt=new Date().toISOString();
  if(['completed','failed','canceled'].includes(job.status))job.completedAt=job.updatedAt;
  await saveQueue(store);
  return clone(job);
 });
}
// A failed try: a temporary failure waits and goes again by itself, a permanent
// one (or one too many) needs attention. The stage, reason and next step are kept.
export async function failConversionAttempt(id,{temporary=false,stage='',reason='',nextStep=''}={}){
 return lock(async()=>{
  const store=await readConversionQueue(),job=store.jobs.find(j=>j.id===String(id));
  if(!job)throw Error('Conversion queue job not found');
  if(job.status!=='running')return clone(job);
  const wait=temporary?RETRY_DELAYS_MS[Number(job.retries)||0]:undefined,now=Date.now();
  job.updatedAt=new Date(now).toISOString();
  job.stage=String(stage).slice(0,80);job.error=String(reason||'Unknown error').slice(0,700);
  if(wait){
   job.retries=(Number(job.retries)||0)+1;
   job.status='queued';job.retryAt=new Date(now+wait).toISOString();
   job.progress='Temporary problem; trying again by itself';job.nextStep='';
  }else{
   job.status='failed';job.retryAt=null;job.completedAt=job.updatedAt;
   job.progress='Conversion requires attention';
   job.nextStep=String(temporary?'It failed '+((Number(job.retries)||0)+1)+' times. Wait a little, then press Retry.':nextStep).slice(0,300);
  }
  await saveQueue(store);
  return clone(job);
 });
}
export async function cancelConversion(id){
 return lock(async()=>{
  const store=await readConversionQueue(),job=store.jobs.find(j=>j.id===String(id));
  if(!job)throw Error('Conversion job not found');
  if(job.status!=='queued')throw Error('Only waiting conversions can be canceled.');
  job.status='canceled';job.error=job.attempts?'Canceled while waiting for another try':'Canceled before Etsy changes';job.retryAt=null;job.completedAt=new Date().toISOString();
  job.updatedAt=job.completedAt;job.progress='Canceled';
  await saveQueue(store);
  return clone(job);
 });
}
