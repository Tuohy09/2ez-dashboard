import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const output = resolve('artifacts/interaction-polish');
await mkdir(output, { recursive: true });
const errors = [], writes = [];
async function makePage(options = {}) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (!/^\/(sys-api|qbt|pc-api|widget-api|um-api|arr-api|docker-api|files-api|stack-api)\//.test(path)) return route.continue();
    if (request.method() !== 'GET' && path !== '/um-api/pending/tasks') writes.push(path);
    if (path.startsWith('/sys-api/')) {
      const data = {
        cpu: { total: 24, cores: [12,24,18,30], model: 'Intel Core i5-14400', freq: 4200 },
        mem: { percent: 42, used: 10.1 * 1024 ** 3, total: 24 * 1024 ** 3 },
        swap: { percent: 0, used: 0, total: 8 * 1024 ** 3 },
        fs: [{ mnt_point: '/mnt/media', device_name: '/dev/sda1', percent: 61, used: 4.5e12, size: 7.3e12 }],
        uptime: '12d 7h', sensors: [{ type: 'temperature_core', label: 'Package', value: 48 }],
        containers: ['jellyfin','navidrome','sonarr','radarr','nextcloud','qbittorrent'].map(name => ({ name, status: 'running', cpu_percent: .3, memory_usage: 128e6 })),
        network: [{ interface_name: 'enp3s0', bytes_recv_rate_per_sec: 12.4e6, bytes_sent_rate_per_sec: 3.2e6 }],
        'network/history': Array.from({length: 60}, (_,i) => ({t: Date.now()-(60-i)*60000,lanRx: (8+Math.sin(i)*3)*1e6,lanTx: 2e6,tsRx: 2e5,tsTx: 8e4})),
        load: { min1: .4, min5: .3, min15: .2 }, alert: [], processlist: [], diskio: [], info: {},
      };
      return route.fulfill({ json: data[path.slice(9)] ?? {} });
    }
    if (/^\/arr-api\/(sonarr|radarr)\/summary$/.test(path)) return route.fulfill({ json: {total:0,collected:0,missing:0,queue:0,health:[],version:'4.0'} });
    if (/^\/arr-api\/(sonarr|radarr)\/library$/.test(path)) return route.fulfill({ json: {records:[],page:1,pageSize:24,totalRecords:0} });
    if (path === '/pc-api/session') return route.fulfill({ json: { authenticated: false, demo: false } });
    if (path === '/qbt/api/v2/app/version') return route.fulfill({ body: 'v5.2.3' });
    if (path.includes('/transfer/info')) return route.fulfill({ json: {dl_info_speed:8.5e6,up_info_speed:1e6} });
    if (path.includes('/torrents/info')) return route.fulfill({ json: [{hash:'a'.repeat(40),name:'Ubuntu 24.04.3 Desktop',progress:.68,dlspeed:8.5e6,eta:240,state:'downloading',size:5.7e9}] });
    if (path.includes('/sync/maindata')) return route.fulfill({ json: { full_update: true, rid: 1, torrents: {}, categories: {}, tags: [], server_state: {} } });
    return route.fulfill({ json: {} });
  });
  await page.goto(process.env.DASHBOARD_TEST_URL || 'http://127.0.0.1:5198');
  await page.getByText('System readings are up to date', { exact: true }).waitFor();
  return page;
}
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const settle = page => page.waitForTimeout(260);
try {
  const desktop = await makePage({ viewport: { width: 1440, height: 1080 } });
  const nav = label => desktop.locator('.nav-item').filter({ hasText: new RegExp(`^${label}$`) });
  await nav('Media Server').click();
  await desktop.waitForFunction(() => document.querySelector('#workspace').getAnimations().length > 0);
  await nav('Home').click();
  await settle(desktop);
  assert.equal(await desktop.locator('#workspace').evaluate(el => el.getAnimations().length), 0);
  await desktop.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await nav('Media Server').click();
  assert.equal(await desktop.evaluate(() => scrollY), 0, 'New screens start at the top');
  await nav('Home').focus(); await desktop.keyboard.press('Enter');
  assert.equal(await desktop.locator('#workspace').evaluate(el => el === document.activeElement), true);
  assert.equal(await desktop.locator('#workspace').evaluate(el => el.getAnimations().length), 0, 'Keyboard navigation is immediate');
  const settings = desktop.locator('.nav-footer').getByRole('button', {name: 'Settings', exact:true});
  await settings.click();
  const dialog = desktop.getByRole('dialog', {name: 'Settings',exact:true});
  await dialog.waitFor(); await settle(desktop);
  await dialog.getByRole('button', {name:'Close settings'}).click();
  assert.equal(await desktop.locator('dialog.settings-panel').evaluate(el => el.open), false);
  await settle(desktop); assert.equal(await desktop.locator('dialog.settings-panel').count(), 0, 'Exit removes the dialog');
  await settings.click(); await dialog.waitFor(); await desktop.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'}); assert.equal(await settings.evaluate(el => el === document.activeElement), true);
  await desktop.locator('.alerts-nav-btn').click(); await desktop.getByRole('dialog', {name:'System alerts'}).waitFor(); await desktop.keyboard.press('Escape');
  const bell = desktop.getByRole('button', {name:'Notifications',exact:true});
  await bell.click();
  const notifications = desktop.getByRole('region', {name:'Notifications',exact:true});
  await notifications.waitFor(); assert.equal(await notifications.evaluate(el => Number.parseFloat(getComputedStyle(el).transformOrigin) > 0), true);
  await desktop.keyboard.press('Escape'); await notifications.waitFor({state:'hidden'});
  await bell.click(); await notifications.waitFor(); await desktop.mouse.click(800,400); await notifications.waitFor({state:'hidden'});
  await desktop.getByRole('button', {name:'Add blocks',exact:true}).click();
  const widgets = desktop.getByRole('dialog', {name:'Add blocks',exact:true});
  await widgets.waitFor(); await settle(desktop); assert.equal(await widgets.evaluate(el => getComputedStyle(el).transform), 'none');
  await desktop.keyboard.press('Escape'); await widgets.waitFor({state:'hidden'});
  await desktop.locator('.home-edit-notice').getByRole('button', { name: 'Cancel', exact: true }).click();
  await desktop.screenshot({path:resolve(output,'desktop.png'),fullPage:true});
  const mobile = await makePage({ viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1 });
  for (const name of ['Search', 'Notifications', 'Open terminal']) {
    const target = await mobile.getByRole('button',{name,exact:true}).boundingBox();
    assert.ok(target.width >= 44 && target.height >= 44, `${name} has a 44px touch target`);
  }
  const more = mobile.getByRole('button', {name:'More',exact:true});
  const menu = mobile.getByRole('navigation', {name:'More workspace pages',exact:true});
  for (const [width,height] of [[320,740],[390,844],[600,900],[767,900],[667,375]]) {
    await mobile.setViewportSize({width,height});
    assert.equal(await overflow(mobile), false, `Home overflow ${width}`);
    await more.tap(); await menu.waitFor(); await settle(mobile);
    const bounds = await menu.boundingBox(); assert.ok(bounds.y >= 0 && bounds.y+bounds.height <= height, `Menu fits ${width}×${height}`);
    await menu.getByRole('button',{name:'Close more navigation'}).tap(); await settle(mobile);
  }
  await mobile.setViewportSize({width:390,height:844});
  await more.tap(); await menu.waitFor(); await settle(mobile); await mobile.screenshot({path:resolve(output,'mobile-menu.png')});
  await mobile.touchscreen.tap(180,150); await menu.waitFor({state:'hidden'}); await settle(mobile);
  // Rapid reversal must finish open, with no stale unmount timer.
  await more.evaluate(el => { el.click(); el.click(); el.click(); });
  await menu.waitFor(); await settle(mobile); assert.equal(await menu.evaluate(el => getComputedStyle(el).opacity), '1');
  await mobile.keyboard.press('Escape'); await menu.waitFor({state:'hidden'});
  await more.tap(); await menu.getByRole('button',{name:'Settings',exact:true}).tap();
  const mobileSettings = mobile.getByRole('dialog',{name:'Settings',exact:true});
  await mobileSettings.waitFor(); await mobile.keyboard.press('Escape'); await mobileSettings.waitFor({state:'hidden'});
  await more.tap(); await menu.getByRole('button',{name:'Gaming PC',exact:true}).tap();
  const password = mobile.getByLabel('Command centre password'); await password.waitFor();
  assert.equal(await password.evaluate(el => getComputedStyle(el).fontSize), '16px');
  for (const width of [320,390,600,767]) { await mobile.setViewportSize({width,height:844}); assert.equal(await overflow(mobile), false, `PC login overflow ${width}`); }
  assert.equal(await mobile.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute('content'), 'yes');
  assert.equal(await mobile.locator('meta[name="apple-mobile-web-app-status-bar-style"]').getAttribute('content'), 'black-translucent');
  // Synthetic safe-area geometry catches spacing regressions; this is not an iOS device test.
  const cdp = await mobile.context().newCDPSession(mobile);
  for (const [width,height,top,bottom,left,right] of [[402,874,59,34,0,0],[320,740,20,0,0,0],[667,375,0,21,59,59]]) {
    await mobile.setViewportSize({width,height});
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets:{top,bottom,left,right}});
    const header = await mobile.locator('.header').boundingBox();
    const controls = await mobile.locator('.header-right').boundingBox();
    const nav = await mobile.locator('.bottom-tab-bar').boundingBox();
    assert.equal(header.y, 0, 'Header material reaches the top edge');
    assert.ok(controls.y >= top && controls.x + controls.width <= width - right, 'Header controls clear the notch');
    assert.equal(nav.y + nav.height, height, 'Navigation material reaches the bottom edge');
    assert.ok(nav.height <= 80, 'Navigation avoids excessive bottom padding');
    const targets = await mobile.locator('.bottom-tab-bar button').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().toJSON()));
    assert.ok(targets.every(r => r.height >= 44 && r.x >= left && r.right <= width - right && r.bottom <= height - 8), 'Tab targets remain usable and clear of screen edges');
    assert.equal(await overflow(mobile), false, 'No safe-area overflow');
    await more.tap(); await menu.waitFor(); await settle(mobile);
    const bounds = await menu.boundingBox();
    assert.ok(bounds.y >= top && bounds.y + bounds.height <= nav.y, 'More menu fits above navigation and below the status bar');
    await mobile.keyboard.press('Escape'); await menu.waitFor({state:'hidden'});
  }
  await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets:{top:0,bottom:0,left:0,right:0}});
  await mobile.setViewportSize({width:390,height:844}); await mobile.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'Home',exact:true}).tap();
  await settle(mobile); await mobile.screenshot({path:resolve(output,'mobile.png'),fullPage:true});
  await mobile.getByRole('button',{name:'Search',exact:true}).tap();
  const search = mobile.locator('.search-mobile-overlay input'); await search.fill('radarr'); await mobile.getByRole('button',{name:/Radarr/}).last().tap();
  assert.equal(await mobile.locator('.search-mobile-overlay').count(), 0);
  // Enter should take the first matching service, without opening a search tab.
  await mobile.getByRole('button',{name:'Search',exact:true}).tap();
  await mobile.locator('.search-mobile-overlay input').fill('sonarr');
  await mobile.keyboard.press('Enter');
  assert.equal(await mobile.locator('.search-mobile-overlay').count(), 0);
  assert.equal(await mobile.locator('.nav-item[aria-current=page]').textContent(), 'Sonarr');
  assert.equal(await mobile.locator('#workspace').evaluate(el => el.getAnimations().length), 0);
  await mobile.getByRole('navigation',{name:'Primary navigation'}).getByRole('button',{name:'Home',exact:true}).tap();
  await mobile.emulateMedia({reducedMotion:'reduce'}); await more.tap(); await menu.waitFor();
  assert.equal(await menu.evaluate(el => el.getAnimations().length), 0);
  assert.equal(await menu.evaluate(el => getComputedStyle(el).transform), 'none');
  await mobile.keyboard.press('Escape'); await more.focus(); await mobile.keyboard.press('Enter'); await menu.waitFor();
  assert.equal(await menu.evaluate(el => el.getAnimations().length), 0);
  await mobile.setViewportSize({width:1024,height:800}); await menu.waitFor({state:'hidden'});
  assert.deepEqual(errors, []); assert.deepEqual(writes, [], 'Interaction checks do not mutate services');
  console.log('Interaction checks passed: screen cancellation, scroll/focus, native popovers, dialog exits, drawer, touch targets, 320–1440px layouts, synthetic PWA safe areas, landscape, search, reduced motion and keyboard.');
} finally { await browser.close(); }
