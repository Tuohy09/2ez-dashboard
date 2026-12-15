import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
page.setDefaultTimeout(12000);
const origin = process.env.DASHBOARD_TEST_URL || 'http://127.0.0.1:5199';
let fail = true, refreshes = 0, documents = 0;
const errors=[], assetReads=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('request',request=>{if(request.isNavigationRequest()) documents++});
await page.route('**/dashboard-api/refresh',async route=>{
  refreshes++;
  assert.equal(route.request().method(),'POST');assert.equal(route.request().headers()['x-2ez-refresh'],'1');
  await new Promise(resolve=>setTimeout(resolve,100));
  return route.fulfill({status:fail?503:200,json:fail?{error:'Unavailable'}:{ok:true,assets:['/assets/refresh-fixture.js','/assets/refresh-fixture.css']}});
});
await page.route('**/assets/refresh-fixture.*',route=>{assetReads.push(route.request().url());return route.fulfill({body:'fresh',contentType:'text/plain'})});
for(const prefix of ['qbt','pc-api','widget-api','um-api','arr-api','docker-api','files-api','stack-api']) await page.route(`**/${prefix}/**`,route=>route.fulfill({json:{}}));
await page.route('**/sys-api/**',route=>{
  const endpoint=new URL(route.request().url()).pathname.slice('/sys-api/'.length);
  const data={cpu:{total:24,cores:[24],model:'CPU',freq:4000},mem:{percent:42,total:24e9,used:10e9},swap:{percent:0,total:0,used:0},fs:[],sensors:[],containers:[],network:[],processlist:[],diskio:[],alert:[],load:{min1:0,min5:0,min15:0},info:{},uptime:'12d','network/history':[]};
  return route.fulfill({json:data[endpoint]??{}});
});
try {
  await page.addInitScript(() => sessionStorage.setItem('2ez-refresh-loads', String(Number(sessionStorage.getItem('2ez-refresh-loads') || 0) + 1)));
  await page.goto(origin);
  const button=page.getByRole('button',{name:'Refresh dashboard',exact:true});
  const settings=page.getByRole('dialog',{name:'Settings',exact:true});
  const openSettings=async()=>{
    if(page.viewportSize().width<768){
      await page.getByRole('button',{name:'More',exact:true}).tap();
      await page.locator('.mobile-more').getByRole('button',{name:'Settings',exact:true}).tap();
    } else await page.locator('.nav-footer').getByRole('button',{name:'Settings',exact:true}).click();
    await settings.waitFor();
  };
  for(const width of [320,390,600,767,1024,1440]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.locator('.header .refresh-button').count(),0,'Headers have no refresh control');
    await openSettings();
    await button.scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`No overflow at ${width}`);
    const bounds=await button.boundingBox();assert.ok(bounds.width>=100&&bounds.height>=44);
    assert.equal(await settings.getByRole('button',{name:'Refresh dashboard',exact:true}).count(),1);
    await settings.getByRole('button',{name:'Close settings',exact:true}).click();
    await settings.waitFor({state:'hidden'});
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
    localStorage.setItem('2ez-refresh-preference','keep');
    sessionStorage.setItem('2ez-refresh-session','keep');
    const cache=await caches.open('2ez-dashboard-refresh-test');await cache.put('/old-refresh-fixture',new Response('stale'));
  });
  await page.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'System',exact:true}).tap();
  await openSettings();
  await button.tap();await settings.getByRole('alert').filter({hasText:'Could not refresh cached data'}).waitFor();
  assert.equal(documents,1,'Failure does not reload');assert.equal(await button.isEnabled(),true);
  fail=false;
  await settings.getByRole('button',{name:'Try again',exact:true}).tap();
  await page.waitForFunction(() => sessionStorage.getItem('2ez-refresh-loads') === '2');
  await page.locator('.nav-item[aria-current=page]').waitFor({state:'attached'});
  assert.equal(refreshes,2);assert.equal(new URL(page.url()).hash,'#main');
  assert.equal(await page.locator('.nav-item[aria-current=page]').textContent(),'System');
  assert.equal(await page.evaluate(()=>localStorage.getItem('2ez-refresh-preference')),'keep');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('2ez-refresh-session')),'keep');
  assert.equal(await page.evaluate(async()=>(await caches.keys()).includes('2ez-dashboard-refresh-test')),false);
  assert.equal(assetReads.length,2);assert.deepEqual(errors,[]);
  await openSettings();await button.waitFor();
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage unavailable', 'SecurityError'); } });
  });
  await page.reload();
  await page.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'Home',exact:true}).tap();
  await page.locator('.night-home').waitFor();
  await page.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'System',exact:true}).tap();
  await openSettings();
  await button.waitFor();
  assert.deepEqual(errors,[]);
  console.log('Refresh browser checks passed: Settings-only control, 44px mobile targets, 320–1440px dialogs, in-dialog failure/retry, fresh assets, cache deletion, page restoration and preserved preferences/session storage.');
} finally {await browser.close()}
