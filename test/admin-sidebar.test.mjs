import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_LINKS, renderAdminSidebar, decorateAdminHtml, extractActiveAdminPath, renderAdminTabs, sidebarHrefFor } from '../src/admin-sidebar.mjs';
import { renderTrackingPage } from '../src/tracking-page.mjs';
import { renderOrdersPage } from '../src/orders-page.mjs';
import { renderCustomOrdersPage } from '../src/custom-orders-page.mjs';
import { renderFulfillmentReviewPage } from '../src/fulfillment-review-page.mjs';

const expected = [
  'Dashboard','All Orders','Custom Orders','Order Tracking',
  'Product Creator','Daily Listings','Listing Reposter','Listings','Custom Order Listing','Description Updater',
  'Pricing & Shipping','Supplier Comparison','Custom Size Lookup','Shipping',
  'Fees & Expenses','Shop Data','Artwork','System Readiness','Test Order','Product SKUs','Log out'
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
  assert.equal(result.match(/aria-current="page"/g)?.length,1);
  assert.match(result,/href="\/custom-orders" aria-current="page"/);
  assert.match(result,/<main id="content">Custom order form<\/main>/);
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

test('grouped sidebar: groups collapse, System starts closed, merged pages get tabs and keep their link highlighted',()=>{
  const home=renderAdminSidebar('/');
  for(const group of ['Orders','Listings','Pricing &amp; Suppliers','Money &amp; Data','System'])
    assert.match(home,new RegExp('<details class="shared-nav-group" data-group="'+group+'"'));
  assert.match(home,/data-group="Orders" open>/);
  assert.match(home,/data-group="System">/);
  // The current page's group opens, even System.
  assert.match(renderAdminSidebar('/test-order'),/data-group="System" open data-current>/);
  for(const [page,link] of [['/fulfillment-review','/orders'],['/artwork-files','/artwork-library'],['/international-shipping','/shipping-profile'],
    ['/listing-converter','/listings'],['/listings/redo','/listings']]){
    assert.equal(sidebarHrefFor(page),link);
    assert.match(renderAdminSidebar(page),new RegExp('href="'+link.replace(/\//g,'\\/')+'" aria-current="page"'));
  }
  for(const gone of ['/etsy/status','/r2/status','/fulfillment-review','/artwork-files','/international-shipping'])
    assert.ok(!ADMIN_LINKS.some(link=>link.href===gone),gone);
  assert.match(renderAdminTabs('/artwork-files'),/href="\/artwork-library">Library<\/a><a href="\/artwork-files" class="is-current" aria-current="page">Download files/);
  assert.equal(renderAdminTabs('/pricing'),'');
  const page=decorateAdminHtml(renderFulfillmentReviewPage('Test Shop'));
  assert.match(page,/<main[^>]*><nav class="shared-page-tabs"/);
  assert.match(page,/shared-sidebar-groups-script/);
});
