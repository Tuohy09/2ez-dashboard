import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const page=await browser.newPage({viewport:{width:1536,height:1024}});
const errors=[],network=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('request',request=>{if(/^https?:/.test(request.url()))network.push(request.url())});
const dir=resolve('artifacts/daylight-glass-dashboard');
const measurements=[];
try{
 await page.goto(`file://${dir}/preview.html`);await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.evaluate(()=>document.fonts.check('750 30px Manrope')),true);
 assert.equal(await page.locator('.service').count(),6);
 for(const [width,height] of [[1536,1024],[1024,768],[390,844],[320,568]]){
  await page.setViewportSize({width,height});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Overflow at ${width}`);
  const primary=await page.getByRole('button',{name:'Inspect system',exact:true}).boundingBox();
  assert.ok(primary.x>=0&&primary.x+primary.width<=width&&primary.y+primary.height<=height,`Primary action reachable at ${width}`);
  const panel=await page.locator('.network-panel').evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return{x:r.x,y:r.y,width:r.width,height:r.height,radius:s.borderRadius,background:s.backgroundImage,blur:s.backdropFilter}});
  measurements.push({width,height,panel});
  assert.equal(panel.radius,width<=860?'23px':'25px');
  if(width===1536||width===390){await page.evaluate(()=>document.activeElement.blur());await page.waitForTimeout(240);await page.screenshot({path:resolve(dir,width===1536?'desktop.png':'mobile.png'),fullPage:width===1536});}
  await page.getByRole('button',{name:'Inspect system',exact:true}).click();await page.getByRole('dialog').waitFor();
  assert.equal(await page.getByRole('dialog').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}),true);
  await page.keyboard.press('Escape');
 }
 await page.setViewportSize({width:1536,height:1024});
 const search=page.getByRole('searchbox',{name:'Find a service'});
 await search.fill('jelly');assert.equal(await page.locator('.service').count(),1);
 await search.fill('missing-service');assert.equal(await page.locator('.empty').count(),1);await search.fill('');
 await page.locator('.service').first().click();assert.equal(await page.locator('#dialog-title').textContent(),'Jellyfin');
 await page.keyboard.press('Shift+Tab');assert.equal(await page.getByRole('dialog').evaluate(el=>el.contains(document.activeElement)),true);
 await page.keyboard.press('Escape');assert.equal(await page.locator('.service').first().evaluate(el=>el===document.activeElement),true);
 await page.getByRole('button',{name:'24h',exact:true}).click();assert.equal(await page.locator('#range-start').textContent(),'24 hours ago');
 await page.getByRole('button',{name:'Live',exact:true}).click();assert.equal(await page.locator('#range-start').textContent(),'60 seconds ago');
 await page.getByRole('button',{name:'View transfers',exact:true}).click();await page.getByRole('button',{name:'Pause sample queue'}).click();assert.equal(await page.locator('#transfer-status').textContent(),'Paused');
 await page.getByRole('button',{name:'Resume sample queue'}).click();await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Open PC',exact:true}).click();await page.getByRole('button',{name:'Wake sample PC'}).click();assert.equal(await page.locator('#pc-summary').textContent(),'Online · ready to connect');
 await page.getByRole('button',{name:'Put sample PC to sleep'}).click();await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Refresh dashboard',exact:true}).click();await page.getByRole('status').filter({hasText:'Preview refreshed'}).waitFor();
 await page.getByRole('button',{name:'Open terminal',exact:true}).click();await page.getByText('This is a visual sample; no shell is connected.',{exact:true}).waitFor();await page.keyboard.press('Escape');
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'More',exact:true}).click();
 const menu=page.getByRole('navigation',{name:'More workspace pages'});await menu.waitFor();await menu.getByRole('button',{name:'Files',exact:true}).click();await page.getByRole('heading',{name:'Files',exact:true}).waitFor();await page.keyboard.press('Escape');
 await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('button',{name:'Inspect system',exact:true}).click();assert.equal(await page.getByRole('dialog').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');await page.keyboard.press('Escape');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.setViewportSize({width:320,height:568});
 await page.locator('.service-name strong').first().evaluate(el=>el.textContent='Jellyfin — family media, home videos and an extended library');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
 await writeFile(resolve(dir,'verification.json'),JSON.stringify({viewports:measurements,checks:['embedded Manrope','primary action access','panel corners and material','no overflow','search/empty state','dialog focus/Escape','network ranges','simulated transfers and PC','simulated refresh and terminal','mobile More','long labels','reduced motion'],errors,network},null,2));
 console.log('Daylight Glass preview verified: 1536/1024/390/320 layouts, fonts, glass geometry, local interactions, keyboard, reduced motion; no HTTP requests.');
}finally{await browser.close()}
