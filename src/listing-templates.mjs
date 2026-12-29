// Listing templates: the defaults the Product Creator fills in for a new Etsy
// listing, one set per artwork orientation (Listings → Templates). Every field
// is optional; an empty one keeps the Product Creator's automatic default (the
// shop's most common setting, or the built-in description).
import {getJsonObject,putJsonObject,isMissingR2Object} from './r2.mjs';
import {canonicalWallArtStyle} from './etsy-style.mjs';
import {masterListingTags} from './master-listings.mjs';

export const TEMPLATE_ORIENTATIONS=Object.freeze(['portrait','landscape','square','panoramic']);
const KEY='settings/listing-templates.json';
const ETSY_IDS=['shipping_profile_id','readiness_state_id','shop_section_id','return_policy_id','production_partner_id'];
// 0 means "none" where Etsy allows it (no shop section, no production partner).
const NONE_ALLOWED=new Set(['shop_section_id','production_partner_id']);
const CHOICES={who_made:['i_did','collective','someone_else'],when_made:['made_to_order','2020_2026']};
export const DESCRIPTION_PLACEHOLDER='{{SHORT_SEO_DESCRIPTION}}';

const unset=value=>value===undefined||value===null||value==='';
const yesNo=(value,label)=>{
  if(unset(value))return null;
  if(value===true||value==='true')return true;
  if(value===false||value==='false')return false;
  throw Error(label+' must be yes, no, or automatic.');
};

// Checks one orientation's template and keeps only known fields.
export function cleanListingTemplate(input){
  const source=input&&typeof input==='object'?input:{};
  const out={};
  if(!unset(source.listing_style)){
    const style=canonicalWallArtStyle(source.listing_style);
    if(!style)throw Error('Choose a valid Etsy Style.');
    out.listing_style=style;
  }
  const tags=masterListingTags(Array.isArray(source.tags)?source.tags:String(source.tags||'').split(','));
  if(tags.length)out.tags=tags;
  for(const field of ETSY_IDS){
    if(unset(source[field]))continue;
    const id=Number(source[field]);
    if(!Number.isSafeInteger(id)||id<0||(id===0&&!NONE_ALLOWED.has(field)))throw Error('Invalid '+field.replace(/_/g,' ')+'.');
    out[field]=id;
  }
  for(const [field,options] of Object.entries(CHOICES)){
    if(unset(source[field]))continue;
    if(!options.includes(String(source[field])))throw Error('Invalid '+field.replace(/_/g,' ')+'.');
    out[field]=String(source[field]);
  }
  const supply=yesNo(source.is_supply,'Finished product'),renew=yesNo(source.should_auto_renew,'Auto renew');
  if(supply!==null)out.is_supply=supply;
  if(renew!==null)out.should_auto_renew=renew;
  const description=String(source.description_template||'').replace(/\r\n/g,'\n');
  if(description.trim()){
    if(!description.includes(DESCRIPTION_PLACEHOLDER))
      throw Error('The description template needs '+DESCRIPTION_PLACEHOLDER+' where the artwork\'s SEO description goes.');
    if(description.length>12000)throw Error('The description template must be 12,000 characters or fewer.');
    out.description_template=description;
  }
  return out;
}

export async function loadListingTemplates(){
  let stored=null;
  try{stored=await getJsonObject(KEY)}catch(error){if(!isMissingR2Object(error))throw error}
  const orientations={};
  for(const orientation of TEMPLATE_ORIENTATIONS){
    // A stored template that no longer validates is ignored, not used half-way.
    try{orientations[orientation]=cleanListingTemplate(stored?.orientations?.[orientation])}
    catch{orientations[orientation]={}}
  }
  return {orientations,updatedAt:stored?.updatedAt||null};
}

export async function saveListingTemplate(orientation,input){
  if(!TEMPLATE_ORIENTATIONS.includes(orientation))throw Error('Choose vertical, horizontal, square or panoramic.');
  const template=cleanListingTemplate(input);
  const current=await loadListingTemplates();
  const next={orientations:{...current.orientations,[orientation]:template},updatedAt:new Date().toISOString()};
  await putJsonObject(KEY,next);
  return next;
}

// Suppliers make the inch size; the cm in the size options are rounded, so a
// buyer who picks a frame by the cm gets the wrong one. The built-in description
// says so; a saved template that does not mention it gets the line in its notes
// (after the "physical product" line), or at its end.
export const INCH_SIZE_NOTE='• Sizes are made to the inch measurement; centimeters are rounded. Please use the inches when choosing a frame';
export function withInchSizeNote(text){
  if(/inch measurement/i.test(text)||/(?:cm|centimet(?:er|re)s?)\b[^.\n]*\brounded/i.test(text))return text;
  const lines=text.split('\n'),at=lines.findIndex(line=>/^\s*•.*physical product/i.test(line));
  if(at<0)return text.trimEnd()+'\n\n'+INCH_SIZE_NOTE;
  lines.splice(at+1,0,INCH_SIZE_NOTE);
  return lines.join('\n');
}
// This shop's name in the "MORE ART FROM …" heading, also when a saved template
// was copied from the other shop. Plain or bold capitals.
const OWN_SHOP='SILVIA',OTHER_SHOP='JAPANDI';
const boldCapitals=text=>text.replace(/[A-Z]/g,c=>String.fromCodePoint(0x1D400+c.charCodeAt(0)-65));
const withOwnShopName=text=>[text=>text,boldCapitals].reduce((all,style)=>
  all.replaceAll(style(OTHER_SHOP+' ART COLLECTIVE'),style(OWN_SHOP+' ART COLLECTIVE')),text);
// A shop section link with only its section: in "&section_id=" a page can read
// "&sect" as the sign §, which breaks the link.
export function plainSectionLink(link){
  const text=String(link||'').trim();
  const id=/^https:\/\/(?:www\.)?etsy\.com\//i.test(text)&&/[?&](?:amp;)?section_id=(\d+)/.exec(text)?.[1];
  return id?text.split(/[?#]/)[0]+'?section_id='+id:text;
}
// The section's name and link under the "MORE ART FROM …" heading: put in when
// they are missing, and replaced when the link is to a section that is not this
// shop's (known: the shop's section IDs) or not the given one (known left out).
const SECTION_HEADING=/^\W*(?:MORE ART|EXPLORE MORE)(?: ART)? FROM .{1,40} ART COLLECTIVE\W*$/i;
// A section's name in the bold letters of "𝗩𝗶𝗲𝘄 𝘁𝗵𝗲 𝗳𝘂𝗹𝗹 𝘀𝗵𝗼𝗽".
export const boldTitle=text=>String(text||'').replace(/[A-Za-z0-9]/g,c=>String.fromCodePoint(c.charCodeAt(0)+(c>='a'?0x1D5EE-97:c>='A'?0x1D5D4-65:0x1D7EC-48)));
const idOfSection=line=>/etsy\.com\/shop\/\S*section_id=(\d+)/i.exec(line)?.[1]||'';
export function withSectionLink(text,{title='',url='',known=null}={}){
  const wanted=idOfSection(url);if(!title||!wanted)return text;
  const lines=text.split('\n'),at=lines.findIndex(line=>SECTION_HEADING.test(line.normalize('NFKC').trim()));
  if(at<0)return text;
  let end=at+1;while(end<lines.length&&lines[end].trim())end++;
  const block=lines.slice(at+1,end),id=block.map(idOfSection).find(Boolean);
  if(id&&(known?known.includes(id):id===wanted)){
    // The right link: only its name still in plain letters is changed.
    const plain=block.length===2&&idOfSection(block[1])&&!/^https:/i.test(block[0].trim())&&block[0].trim().length<=60;
    if(plain)lines[at+1]=boldTitle(block[0]);
    return lines.join('\n');
  }
  // Anything but a short name and a link is someone's own text: left alone.
  if(block.length>2||block.some(line=>!/^https:\/\//i.test(line.trim())&&(line.trim().length>60||/:\s*$/.test(line))))return text;
  while(end<lines.length&&!lines[end].trim())end++;
  return [...lines.slice(0,at+1),boldTitle(unescapeEtsy(title)),plainSectionLink(url),...(end<lines.length?['',...lines.slice(end)]:[])].join('\n');
}
// Etsy's API returns descriptions with & and quotes escaped.
const unescapeEtsy=text=>text.replace(/&(amp|quot|lt|gt|#0?39|apos);/g,(all,name)=>({amp:'&',quot:'"',lt:'<',gt:'>'})[name]||"'");
// An existing description with this shop's name, in full, and links that work;
// null when there is nothing to correct. Nothing else changes.
export function repairShopText(description,section=null){
  const before=unescapeEtsy(String(description??''));
  const shopLink=name=>'https://www.etsy.com/shop/'+name[0]+name.slice(1).toLowerCase()+'ArtCollective';
  let text=before.replaceAll('§ion_id=','&section_id=');
  for(const style of [value=>value,boldCapitals])
    for(const shop of [OWN_SHOP,OTHER_SHOP])for(const end of ['COLLECTIVE','COLLECTIV'])
      text=text.replace(new RegExp(style(shop+' ART '+end)+'(?!'+style('E')+')','gu'),style(OWN_SHOP+' ART COLLECTIVE'));
  text=text.replace(/https:\/\/(?:www\.)?etsy\.com\/shop\/[^\s"<>]*section_id=\d+/gi,link=>plainSectionLink(link));
  // A plain link to the other shop. One to its section is left for a person: the section differs.
  text=text.replace(new RegExp(shopLink(OTHER_SHOP)+'(?=\\s|$)','gi'),shopLink(OWN_SHOP));
  const title=name=>name[0]+name.slice(1).toLowerCase()+' Art Collective';
  text=text.replaceAll(title(OTHER_SHOP),title(OWN_SHOP));
  if(section)text=withSectionLink(text,section);
  return text===before?null:{before,after:text};
}
// The description for a new listing: the orientation's template, else the built-in one.
export function listingDescription(template,builtIn,{seoDescription='',shopSectionName='',shopSectionUrl=''}={}){
  return withSectionLink(withInchSizeNote(withOwnShopName(String(template?.description_template||builtIn)))
    .replace(DESCRIPTION_PLACEHOLDER,seoDescription)
    .replace('{{SHOP_SECTION_NAME}}',()=>boldTitle(shopSectionName))
    .replace('{{SHOP_SECTION_URL}}',()=>plainSectionLink(shopSectionUrl)),{title:shopSectionName,url:shopSectionUrl});
}
