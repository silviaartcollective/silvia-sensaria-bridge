import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_LINKS, renderAdminSidebar, decorateAdminHtml, extractActiveAdminPath, renderAdminTabs, sidebarHrefFor } from '../src/admin-sidebar.mjs';
import { renderTrackingPage } from '../src/tracking-page.mjs';
import { renderOrdersPage } from '../src/orders-page.mjs';
import { renderCustomOrdersPage } from '../src/custom-orders-page.mjs';
import { renderFulfillmentReviewPage } from '../src/fulfillment-review-page.mjs';

const expected = [
  'Dashboard','Orders','Product Creator','Daily Listings','Listings','Custom Order Listing',
  'Pricing & Shipping','Supplier Comparison','Custom Size Lookup','Fees & Expenses','Artwork',
  'System Readiness','Shipping','Shop Data','Description Updater','Test Order','Log out'
];

test('canonical sidebar contains all dashboard links in one permanent order', () => {
  assert.deepEqual(ADMIN_LINKS.map(link=>link.label),expected);
  assert.equal(new Set(ADMIN_LINKS.map(link=>link.href)).size,expected.length);
  assert.equal((renderAdminSidebar('/').match(/shared-nav-link/g)||[]).length,expected.length);
});
test('replaces a short legacy sidebar rather than leaving missing page links', () => {
  const old='<html><head></head><body><div class="shell"><aside><div>Old</div>'+
    '<nav><a class="nav active" href="/custom-orders">Custom Orders</a></nav></aside>'+
    '<main id="content">Custom order form</main></div></body></html>';
  const result=decorateAdminHtml(old);
  assert.equal((result.match(/class="nav shared-nav-link/g)||[]).length,expected.length);
  // The sidebar's Orders link, and the Custom orders tab.
  assert.equal(result.match(/aria-current="page"/g)?.length,2);
  assert.match(result,/class="nav shared-nav-link active is-current" href="\/orders" aria-current="page"/);
  assert.match(result,/href="\/custom-orders" class="is-current" aria-current="page">Custom orders/);
  assert.match(result,/<main id="content"><nav class="shared-page-tabs"[^]*<\/nav>Custom order form<\/main>/);
  assert.match(result,/shared-sidebar-mobile-toggle/);
  assert.match(result,/shared-admin-sidebar-styles/);
});
test('correct active section on new full-page admin tools',()=>{
  for(const [html,expectedPath] of [
    [renderTrackingPage('Silvia Art Collective'),'/tracking'],
    [renderOrdersPage(),'/orders'],
    [renderCustomOrdersPage(),'/custom-orders'],
    [renderFulfillmentReviewPage('Test Shop'),'/fulfillment-review']
  ]) {
    assert.equal(extractActiveAdminPath(html),expectedPath);
    const result=decorateAdminHtml(html);
    assert.equal((result.match(/class="nav shared-nav-link/g)||[]).length,expected.length);
    assert.ok(result.includes('href="'+sidebarHrefFor(expectedPath)+'" aria-current="page"'));
  }
});
test('pages without an admin sidebar are not modified',()=>{
  const login='<!doctype html><html><head></head><body><main>Sign in</main></body></html>';
  assert.equal(decorateAdminHtml(login),login);
});

test('slim sidebar: everyday links, System collapsed, merged pages get tabs and keep their link highlighted',()=>{
  const home=renderAdminSidebar('/');
  assert.equal((home.match(/<details class="shared-nav-group"/g)||[]).length,1);
  assert.match(home,/data-group="System">/);
  // The current page's group opens.
  assert.match(renderAdminSidebar('/test-order'),/data-group="System" open data-current>/);
  assert.match(renderAdminSidebar('/international-shipping'),/data-group="System" open data-current>/);
  for(const [page,link] of [['/custom-orders','/orders'],['/tracking','/orders'],['/fulfillment-review','/orders'],['/listing-reposter','/daily-listings'],
    ['/artwork-files','/artwork-library'],['/international-shipping','/shipping-profile'],['/listing-converter','/listings'],['/listings/redo','/listings']]){
    assert.equal(sidebarHrefFor(page),link);
    assert.match(renderAdminSidebar(page),new RegExp('href="'+link.replace(/\//g,'\\/')+'" aria-current="page"'));
  }
  for(const gone of ['/etsy/status','/r2/status','/#mappings','/custom-orders','/tracking','/listing-reposter','/fulfillment-review','/artwork-files','/international-shipping'])
    assert.ok(!ADMIN_LINKS.some(link=>link.href===gone),gone);
  for(const kept of ['/compare','/custom-size'])assert.ok(ADMIN_LINKS.some(link=>link.href===kept),kept);
  assert.match(renderAdminTabs('/tracking'),/>All orders<\/a><a href="\/custom-orders">Custom orders<\/a><a href="\/tracking" class="is-current" aria-current="page">Tracking<\/a>/);
  assert.match(renderAdminTabs('/artwork-files'),/href="\/artwork-library">Library<\/a><a href="\/artwork-files" class="is-current" aria-current="page">Download files/);
  assert.equal(renderAdminTabs('/pricing'),'');
  const page=decorateAdminHtml(renderFulfillmentReviewPage('Test Shop'));
  assert.match(page,/<main[^>]*><nav class="shared-page-tabs"/);
  assert.match(page,/shared-sidebar-groups-script/);
});
test('every admin page checks the Etsy connection and says when it is lost',()=>{
  const page=decorateAdminHtml(renderFulfillmentReviewPage('Test Shop'));
  const script=page.match(/<script id="shared-etsy-status-script">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  assert.doesNotThrow(()=>new Function(script));
  assert.match(script,/fetch\("\/etsy\/status"/);
  assert.match(script,/The app is not connected to Etsy\./);
  assert.match(script,/a\.href="\/etsy\/connect"/);
  assert.match(page,/\.shared-etsy-banner\{/);
});
test('/etsy/status says why it is not connected',async()=>{
  const {readFileSync}=await import('node:fs');
  const server=readFileSync(new URL('../src/server.mjs',import.meta.url),'utf8');
  assert.match(server,/reason=\/must be configured in Render\/\.test\(message\)\?'not_configured':/);
  assert.match(server,/invalid_grant\|invalid_token\/i\.test\(message\)\?'expired':'unavailable'/);
});
