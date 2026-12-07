// One source of truth for the Silvia administrator sidebar.
import { readFileSync } from 'node:fs';
// The sidebar: the everyday pages, then System (collapsed) for setup and
// one-off tools. A group without a label, or with one link, shows plain links. `also`: other pages that belong to the link (shown as tabs
// on those pages, see ADMIN_TABS), which keep it highlighted.
export const ADMIN_GROUPS = Object.freeze([
  { label:'', links:[
    { href:'/', label:'Dashboard' },
    { href:'/orders', label:'Orders', also:['/custom-orders','/tracking','/fulfillment-review'] },
    { href:'/product-creator', label:'Product Creator' },
    { href:'/daily-listings', label:'Daily Listings', also:['/listing-reposter'] },
    { href:'/listings', label:'Listings', also:['/listing-converter','/listings/redo'] },
    { href:'/custom-listing', label:'Custom Order Listing' },
    { href:'/pricing', label:'Pricing & Shipping' },
    { href:'/compare', label:'Supplier Comparison' },
    { href:'/custom-size', label:'Custom Size Lookup' },
    { href:'/listing-fees', label:'Fees & Expenses' },
    { href:'/artwork-library', label:'Artwork', also:['/artwork-files'] }] },
  { label:'System', collapsed:true, links:[
    { href:'/readiness', label:'System Readiness' },
    { href:'/shipping-profile', label:'Shipping', also:['/international-shipping'] },
    { href:'/shop-data', label:'Shop Data' },
    { href:'/description-updater', label:'Description Updater' },
    { href:'/test-order', label:'Test Order' }] }
]);
export const LOGOUT_LINK = Object.freeze({ href:'/logout', label:'Log out' });
export const ADMIN_LINKS = Object.freeze([...ADMIN_GROUPS.flatMap(group=>group.links), LOGOUT_LINK]);
// Pages merged under one sidebar link: tabs at the top of each of them.
export const ADMIN_TABS = Object.freeze([
  [{ href:'/orders', label:'All orders' }, { href:'/custom-orders', label:'Custom orders' }, { href:'/tracking', label:'Tracking' }, { href:'/fulfillment-review', label:'Fulfillment review' }],
  [{ href:'/daily-listings', label:'Daily listings' }, { href:'/listing-reposter', label:'Listing reposter' }],
  [{ href:'/artwork-library', label:'Library' }, { href:'/artwork-files', label:'Download files' }],
  [{ href:'/shipping-profile', label:'Shipping profile' }, { href:'/international-shipping', label:'International planner' }]
]);
// The sidebar link a page belongs to.
export function sidebarHrefFor(path) {
  const clean=String(path||'/').split('?')[0];
  for (const link of ADMIN_LINKS) if (link.href===clean || link.also?.includes(clean)) return link.href;
  return clean;
}

function escapeHtml(str) {
  return String(str).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;');
}
export function extractActiveAdminPath(html) {
  const nav = String(html).match(/<a\b[^>]*\bclass\s*=\s*["'][^"']*\bnav\b[^"']*\bactive\b[^"']*["'][^>]*\bhref\s*=\s*["']([^"']+)["']/i);
  if (nav) return nav[1];
  const reverse = String(html).match(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*\bclass\s*=\s*["'][^"']*\bnav\b[^"']*\bactive\b[^"']*["']/i);
  return reverse?.[1] || '/';
}
function navLink({href,label},active) {
  const selected=href===active;
  return '<a class="nav shared-nav-link'+(selected?' active is-current':'')+
    '" href="'+escapeHtml(href)+'"'+(selected?' aria-current="page"':'')+'>'+escapeHtml(label)+'</a>';
}
export function renderAdminSidebar(activePath='/') {
  const active=sidebarHrefFor(activePath);
  const nav=ADMIN_GROUPS.map(group=>{
    const links=group.links.map(link=>navLink(link,active)).join('\n');
    if (!group.label || group.links.length===1) return links;
    const here=group.links.some(link=>link.href===active);
    return '<details class="shared-nav-group" data-group="'+escapeHtml(group.label)+'"'+(here||!group.collapsed?' open':'')+
      (here?' data-current':'')+'><summary>'+escapeHtml(group.label)+'</summary><div class="shared-nav-items">'+links+'</div></details>';
  }).join('\n')+'\n'+navLink(LOGOUT_LINK,active);
  return '<aside class="shared-admin-sidebar app-sidebar" aria-label="Admin navigation">'+
    '<div class="shared-admin-brand">Silvia<br>Fulfillment'+
    '<small>Etsy → Sensaria</small></div>'+
    '<nav class="shared-admin-nav" aria-label="All dashboard pages">'+nav+'</nav>'+
    '<div class="shared-admin-foot"><button type="button" class="shared-theme-toggle" data-theme-toggle aria-pressed="false">☾ Dark mode</button>Silvia Art Collective<br>Private fulfillment service</div>'+
    '</aside>';
}
// The tabs of a merged page (empty for other pages).
export function renderAdminTabs(activePath) {
  const clean=String(activePath||'').split('?')[0];
  const set=ADMIN_TABS.find(tabs=>tabs.some(tab=>tab.href===clean));
  if (!set) return '';
  return '<nav class="shared-page-tabs" aria-label="Related pages">'+set.map(tab=>'<a href="'+escapeHtml(tab.href)+'"'+
    (tab.href===clean?' class="is-current" aria-current="page"':'')+'>'+escapeHtml(tab.label)+'</a>').join('')+'</nav>';
}

const STYLE = [
  '<style id="shared-admin-sidebar-styles">',
  'aside.shared-admin-sidebar{background:#252820!important;color:#f8f5ee!important;padding:28px 20px!important;width:238px;height:100vh;max-height:100vh;min-height:0!important;position:sticky;top:0;align-self:start;display:flex!important;flex-direction:column;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#5a6358 transparent;box-sizing:border-box;z-index:20}',
  'aside.shared-admin-sidebar .shared-admin-brand{flex:none;font:24px/1.1 Georgia,serif!important;margin:0 0 30px;color:#f8f5ee}',
  'aside.shared-admin-sidebar .shared-admin-brand small{display:block;font:12px/1.5 system-ui,sans-serif;margin-top:8px;color:#b9beb3}',
  'aside.shared-admin-sidebar nav.shared-admin-nav{flex:none;display:grid!important;gap:7px!important;padding:0;margin:0;min-width:0}',
  'aside.shared-admin-sidebar .shared-nav-link{display:block!important;width:100%;box-sizing:border-box;color:#cdd1c7!important;background:transparent;padding:11px 12px!important;border:0!important;border-radius:9px!important;text-align:left;text-decoration:none!important;font:14px/1.3 system-ui,sans-serif!important;font-weight:400!important;white-space:normal!important;word-break:normal;min-height:40px;box-shadow:none!important}',
  'aside.shared-admin-sidebar .shared-nav-link:hover,aside.shared-admin-sidebar .shared-nav-link:focus-visible,aside.shared-admin-sidebar .shared-nav-link.is-current{color:#fff!important;background:#373b33!important}',
  'aside.shared-admin-sidebar .shared-nav-link.is-current{font-weight:650!important}',
  'aside.shared-admin-sidebar details.shared-nav-group{margin:6px 0 0}',
  'aside.shared-admin-sidebar details.shared-nav-group>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;padding:8px 12px 4px;color:#8f9688;font:600 11px/1.3 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;border-radius:7px}',
  'aside.shared-admin-sidebar details.shared-nav-group>summary::-webkit-details-marker{display:none}',
  'aside.shared-admin-sidebar details.shared-nav-group>summary::after{content:"▾";font-size:12px;transition:transform .15s}',
  'aside.shared-admin-sidebar details.shared-nav-group:not([open])>summary::after{transform:rotate(-90deg)}',
  'aside.shared-admin-sidebar details.shared-nav-group>summary:hover,aside.shared-admin-sidebar details.shared-nav-group>summary:focus-visible{color:#e6e9e1}',
  'aside.shared-admin-sidebar .shared-nav-items{display:grid;gap:3px;margin-top:3px}',
  'aside.shared-admin-sidebar .shared-nav-items .shared-nav-link{min-height:36px;padding:9px 12px!important}',
  '.shared-page-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 18px;padding:4px;border:1px solid #dcd8cf;border-radius:11px;width:max-content;max-width:100%;box-sizing:border-box}',
  '.shared-page-tabs a{padding:8px 14px;border-radius:8px;color:inherit;text-decoration:none;font:600 13px/1.2 system-ui,sans-serif;opacity:.75}',
  '.shared-page-tabs a:hover{opacity:1}',
  '.shared-page-tabs a.is-current{background:#313c32;color:#fff;opacity:1}',
  '.shared-etsy-banner{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0 0 18px;padding:13px 16px;border-radius:11px;background:#fbe9e4;color:#7d2f22;border:1px solid #ecc3b8;font:14px/1.45 system-ui,sans-serif}',
  '.shared-etsy-banner.soft{background:#fff5e2;color:#6f5124;border-color:#ecd9b3}',
  '.shared-etsy-banner a{background:#7d2f22;color:#fff!important;padding:7px 12px;border-radius:8px;text-decoration:none;font-weight:650}',
  '.shared-etsy-banner small{flex-basis:100%;opacity:.85}',
  'aside.shared-admin-sidebar .shared-admin-foot{flex:none;margin-top:25px;padding-top:18px;color:#aeb3a8;font:12px/1.5 system-ui,sans-serif}',
  'aside.shared-admin-sidebar .shared-theme-toggle{display:block;width:100%;box-sizing:border-box;margin:0 0 14px;padding:9px 12px;border:1px solid #4a4f45;border-radius:9px;background:transparent;color:#e6e9e1;font:600 13px/1.2 system-ui,sans-serif;text-align:left;cursor:pointer}',
  'aside.shared-admin-sidebar .shared-theme-toggle:hover,aside.shared-admin-sidebar .shared-theme-toggle:focus-visible{background:#373b33;color:#fff}',
  '.shared-sidebar-mobile-toggle,.shared-sidebar-backdrop{display:none}',
  '@media(max-width:800px){',
  'body>.shell,body>.app-shell{grid-template-columns:minmax(0,1fr)!important}',
  'aside.shared-admin-sidebar{position:fixed!important;top:0;left:0;bottom:0;width:min(285px,86vw);max-height:100dvh;height:100dvh;display:flex!important;transform:translateX(-110%);transition:transform .2s ease;z-index:1002;box-shadow:10px 0 30px #0002;visibility:hidden}',
  'body.shared-sidebar-open aside.shared-admin-sidebar{transform:translateX(0);visibility:visible}',
  '.shared-sidebar-mobile-toggle{display:flex!important;align-items:center;gap:8px;position:fixed;top:12px;left:12px;z-index:1003;border:1px solid #d6d3ca;border-radius:9px;background:#252820;color:#fff;padding:9px 12px;font:13px system-ui,sans-serif;box-shadow:0 3px 12px #0002;cursor:pointer}',
  'body.shared-sidebar-open .shared-sidebar-mobile-toggle{left:min(297px,calc(86vw + 12px))}',
  '.shared-sidebar-backdrop{position:fixed;inset:0;border:0;padding:0;background:rgb(0 0 0 / 40%);z-index:1001}',
  'body.shared-sidebar-open .shared-sidebar-backdrop{display:block}',
  'body.shared-sidebar-open{overflow:hidden}',
  'body>.shell>main,body>.app-shell>main{padding-top:68px!important}',
  '}',
  '@media(prefers-reduced-motion:reduce){aside.shared-admin-sidebar{transition:none!important}}',
  '</style>'
].join('\n');

const MOBILE_CONTROLS = '<button type="button" class="shared-sidebar-mobile-toggle" aria-label="Open navigation menu" aria-expanded="false" aria-controls="admin-navigation">☰ Menu</button>'+
'<button type="button" class="shared-sidebar-backdrop" aria-label="Close navigation menu" tabindex="-1"></button>';

// Which groups are open is remembered on this computer; the current page's
// group always opens.
const GROUP_SCRIPT = '<script id="shared-sidebar-groups-script">'+
  '(()=>{const KEY="adminNavGroups";let saved={};try{saved=JSON.parse(localStorage.getItem(KEY)||"{}")||{}}catch{}'+
  'for(const d of document.querySelectorAll("aside.shared-admin-sidebar details.shared-nav-group")){'+
  'const name=d.dataset.group;if(!d.hasAttribute("data-current")&&typeof saved[name]==="boolean")d.open=saved[name];'+
  'd.addEventListener("toggle",()=>{saved[name]=d.open;try{localStorage.setItem(KEY,JSON.stringify(saved))}catch{}});}'+
  'const cur=document.querySelector("aside.shared-admin-sidebar .is-current");if(cur&&cur.scrollIntoView)cur.scrollIntoView({block:"nearest"});'+
  '})();</script>';

// Every admin page says so, at the top, when the app cannot reach the Etsy shop
// (/etsy/status). A working connection is remembered for 3 minutes per tab.
const ETSY_STATUS_SCRIPT = '<script id="shared-etsy-status-script">'+
  '(()=>{const KEY="etsyConnectedAt";try{if(Date.now()-Number(sessionStorage.getItem(KEY)||0)<180000)return}catch{}'+
  'fetch("/etsy/status",{cache:"no-store"}).then(r=>r.json().catch(()=>({}))).then(d=>{'+
  'if(d&&d.connected){try{sessionStorage.setItem(KEY,String(Date.now()))}catch{}return}'+
  'if(!d||d.error==="Admin login required.")return;'+
  'const main=document.querySelector("main");if(!main||document.getElementById("etsy-disconnected"))return;'+
  'const box=document.createElement("div");box.id="etsy-disconnected";box.setAttribute("role","alert");'+
  'const down=d.reason==="unavailable";box.className="shared-etsy-banner"+(down?" soft":"");'+
  'const b=document.createElement("strong");b.textContent=down?"Etsy could not be reached just now.":"The app is not connected to Etsy.";'+
  'const p=document.createElement("span");p.textContent=down?" Listings, orders and fees may not load. It usually comes back by itself; refresh in a few minutes.":'+
  '(d.reason==="not_configured"?" The Etsy keys are missing in Render.":" Etsy no longer accepts the saved authorization (it expires 90 days after connecting).")+'+
  '" Nothing that reads or changes Etsy works until it is reconnected. ";'+
  'box.append(b,p);if(!down){const a=document.createElement("a");a.href="/etsy/connect";a.textContent="Reconnect Etsy";'+
  'const n=document.createElement("small");n.textContent=d.autoSave?"The new connection is saved in Render by the app.":"Then save the new refresh token shown in Render as ETSY_REFRESH_TOKEN.";box.append(a,n)}'+
  'main.prepend(box)}).catch(()=>{})})();</script>';

const AUTO_WORKER_SCRIPT = '<script id="shared-worker-auto-script" defer src="/assets/crop-worker-auto.js"></script>';

const MOBILE_SCRIPT = '<script id="shared-sidebar-mobile-script">'+
  '(()=>{const nav=document.querySelector("aside.shared-admin-sidebar"),'+
  'toggle=document.querySelector(".shared-sidebar-mobile-toggle"),'+
  'backdrop=document.querySelector(".shared-sidebar-backdrop");'+
  'if(!nav||!toggle||!backdrop)return;nav.id="admin-navigation";'+
  'function close(){document.body.classList.remove("shared-sidebar-open");'+
  'toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-label","Open navigation menu");toggle.textContent="☰ Menu";}'+
  'toggle.addEventListener("click",()=>{if(document.body.classList.contains("shared-sidebar-open"))close();else{'+
  'document.body.classList.add("shared-sidebar-open");toggle.setAttribute("aria-expanded","true");'+
  'toggle.setAttribute("aria-label","Close navigation menu");toggle.textContent="✕ Close";}});'+
  'backdrop.addEventListener("click",close);'+
  'nav.addEventListener("click",e=>{if(e.target.closest("a"))close();});'+
  'document.addEventListener("keydown",e=>{if(e.key==="Escape")close();});'+
  'window.matchMedia("(min-width:801px)").addEventListener("change",e=>{if(e.matches)close();});'+
  '})();</script>';

// Dark mode (admin-theme-client.js), on every page, sidebar or not: it runs at
// the end of <head>, after the page's styles, so the page never shows light first.
const THEME_SCRIPT='<script id="admin-theme-script">'+readFileSync(new URL('./admin-theme-client.js',import.meta.url),'utf8')+'</script>';
export function withAdminTheme(html){
  const source=String(html||'');
  if(source.includes('id="admin-theme-script"')||!/<\/head>/i.test(source))return source;
  return source.replace(/<\/head>/i,()=>THEME_SCRIPT+'</head>');
}

export function decorateAdminHtml(html) {
  const source=String(html||'');
  if(!/<aside\b[^>]*>[\s\S]*?<nav\b/i.test(source))return source;
  const aside=/<aside\b[^>]*>[\s\S]*?<\/aside>/i;
  if(!aside.test(source)||!/<\/head>/i.test(source)||!/<\/body>/i.test(source))return source;
  const active=extractActiveAdminPath(source);
  return source
    .replace(aside,renderAdminSidebar(active))
    .replace(/<\/head>/i,STYLE+'</head>')
    .replace(/<body([^>]*)>/i,(_m,attrs)=>'<body'+attrs+'>'+MOBILE_CONTROLS)
    .replace(/<main\b[^>]*>/i,match=>match+renderAdminTabs(active))
    .replace(/<\/body>/i,MOBILE_SCRIPT+GROUP_SCRIPT+ETSY_STATUS_SCRIPT+AUTO_WORKER_SCRIPT+'</body>');
}
