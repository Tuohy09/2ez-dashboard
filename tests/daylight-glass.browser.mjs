import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const page = await browser.newPage({ viewport: { width: 1536, height: 1024 } });
page.setDefaultTimeout(12000);
const errors = [], writes = [];
page.on('pageerror', error => errors.push(error.message));
let failure = false, denied = false, empty = false, samples = 0;
const ids = ['jellyfin', 'navidrome', 'sonarr', 'radarr', 'nextcloud', 'qbittorrent'];
const history = Array.from({ length: 60 }, (_, i) => ({ t: Date.now() - (60 - i) * 60000, lanRx: (8 + Math.sin(i * 1.8) * 3 + i / 12) * 1e6, lanTx: (2 + Math.sin(i) * .5) * 1e6, tsRx: 200000, tsTx: 80000 }));
await page.route('**/*', async route => {
  const req = route.request(), url = new URL(req.url());
  if (!/\/(sys-api|qbt|pc-api|widget-api|um-api|arr-api|docker-api|files-api|stack-api|terminal)\//.test(url.pathname)) return route.continue();
  // Unmanic's existing listing API uses POST for a read-only query.
  if (req.method() !== 'GET' && url.pathname !== '/um-api/pending/tasks') writes.push(url.pathname);
  if (url.pathname.startsWith('/sys-api/')) {
    if (failure || denied) return route.fulfill({ status: denied ? 403 : 502, json: { error: 'Unavailable' } });
    const key = url.pathname.slice('/sys-api/'.length);
    const data = {
      cpu: { total: 24, model: 'Intel Core i5-14400', cores: [12, 24, 18, 30], freq: 4200 },
      mem: { percent: 42, used: 10.1 * 1024 ** 3, total: 24 * 1024 ** 3 },
      swap: { percent: 0, used: 0, total: 8 * 1024 ** 3 },
      fs: [{ mnt_point: '/mnt/ironwolf', device_name: '/dev/sda1', percent: 61, used: 4.5e12, size: 7.3e12 }],
      uptime: '12d 7h', sensors: [{ type: 'temperature_core', label: 'Package', value: 48 }],
      containers: [...ids, ...Array.from({ length: 11 }, (_, i) => `service-${i}`)].map(name => ({ name, status: 'running', cpu_percent: .3, memory_usage: 128e6 })),
      network: [{ interface_name: 'enp3s0', bytes_recv_rate_per_sec: (12.4 + Math.sin(samples++) * .6) * 1024 ** 2, bytes_sent_rate_per_sec: 3.2 * 1024 ** 2 }, { interface_name: 'tailscale0', bytes_recv_rate_per_sec: 200000, bytes_sent_rate_per_sec: 80000 }],
      'network/history': history, load: { min1: .4, min5: .3, min15: .2 }, alert: [], processlist: [], diskio: [], info: { system: { hostname: '2ez-server' } },
    };
    return route.fulfill({ json: data[key] ?? {} });
  }
  if (url.pathname.startsWith('/qbt/')) {
    if (failure || denied) return route.fulfill({ status: denied ? 403 : 502, json: {} });
    const torrents = empty ? [] : [{ hash: 'a'.repeat(40), name: 'Ubuntu 24.04.3 Desktop', progress: .68, dlspeed: 8.5 * 1024 ** 2, eta: 240, state: 'downloading', size: 5.7e9 }];
    const endpoint = url.pathname.split('/api/v2/')[1];
    if (endpoint === 'app/version') return route.fulfill({ body: 'v5.2.3' });
    return route.fulfill({ json: endpoint === 'transfer/info' ? { dl_info_speed: empty ? 0 : 8.5 * 1024 ** 2, up_info_speed: 1e6 } : endpoint === 'torrents/info' ? torrents : endpoint === 'sync/maindata' ? { full_update: true, rid: 1, torrents: Object.fromEntries(torrents.map(t => [t.hash, t])), categories: {}, tags: [], server_state: { dl_info_speed: 8.5e6, up_info_speed: 1e6, connection_status: 'connected' } } : {} });
  }
  if (url.pathname.startsWith('/pc-api/')) return route.fulfill({ json: { authenticated: false, demo: false } });
  if (url.pathname.startsWith('/widget-api/')) return route.fulfill({ status: 503, json: {} });
  return route.fulfill({ json: {} });
});
const home = () => page.locator('.nav-item').filter({ hasText: /^Home$/ }).click();
const ready = () => page.getByText('System readings are up to date', { exact: true }).waitFor();
const canvas = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
try {
  await mkdir(resolve('artifacts/daylight-glass-live'), { recursive: true });
  await page.goto(process.env.DASHBOARD_TEST_URL || 'http://127.0.0.1:5196');
  await ready();
  assert.equal(await canvas(), '#141923');
  assert.equal(await page.locator('.nav-sidebar .appearance-toggle').count(), 0, 'Appearance controls belong only in Settings');
  assert.equal(await page.locator('.overview-service').count(), 6);
  assert.equal(await page.locator('.night-pc').count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.appearance), 'daylight-glass');
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => document.fonts.check('750 30px \"Daylight Manrope\"')));
  assert.equal(await page.locator('.nav-sidebar').evaluate(el => getComputedStyle(el).width), '230px');
  assert.equal(await page.locator('.night-network').evaluate(el => getComputedStyle(el).borderRadius), '25px');
  assert.equal(await page.locator('.overview-service').first().evaluate(el => getComputedStyle(el).flexDirection), 'row');
  await page.getByRole('button', { name: '1 Hour', exact: true }).click();
  await page.locator('.home-net-chart path').first().waitFor();
  const chart = await page.locator('.night-network').boundingBox(), metrics = await page.locator('.home-block[data-block-id="home:cpu"]').boundingBox(), services = await page.locator('.overview-services').boundingBox();
  assert.ok(metrics.x > chart.x + chart.width && Math.abs(metrics.y - chart.y) < 2, 'Readings sit beside the network stage');
  assert.ok(services.y >= chart.y + chart.height, 'Service shelf follows the stage');
  for (const width of [1536,1440, 1024, 950, 850, 768, 767, 600, 390, 320]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : width === 320 ? 568 : 1024 });
    const overflowing = await page.locator('.night-home *').evaluateAll(elements => elements.filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed'; }).map(el => el.className));
    assert.deepEqual(overflowing, [], `Overflow at ${width}`);
    if (width === 1536 || width === 390) {
      await page.evaluate(() => document.activeElement.blur());
      await page.screenshot({ path: resolve(`artifacts/daylight-glass-live/${width === 1536 ? 'desktop' : 'mobile'}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1080 });
  const filter = page.getByRole('searchbox', { name: 'Find a service', exact: true });
  await filter.fill('radarr'); assert.equal(await page.locator('.overview-service').count(), 1);
  await filter.fill('missing'); await page.getByRole('button', { name: 'Clear search', exact: true }).click(); assert.equal(await page.locator('.overview-service').count(), 6);
  assert.match(await page.locator('.overview-service').filter({ hasText: 'Jellyfin' }).getAttribute('href'), /jellyfin/);
  await page.locator('.overview-service').filter({ hasText: 'qBittorrent' }).click(); await page.locator('.qb-page').waitFor(); await home(); await ready();
  await page.locator('.night-pc').getByRole('link', { name: /Open PC/ }).click(); await page.getByLabel('Command centre password').waitFor(); await home();
  const settingsButton = page.locator('.nav-footer').getByRole('button', { name: 'Settings', exact: true });
  await settingsButton.click(); const dialog = page.getByRole('dialog', { name: 'Settings', exact: true }); await dialog.waitFor();
  assert.equal(await dialog.getByRole('group', { name: 'Appearance', exact: true }).count(), 1);
  await page.keyboard.press('Shift+Tab'); assert.equal(await dialog.evaluate(el => el.contains(document.activeElement)), true);
  await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' }); assert.equal(await settingsButton.evaluate(el => el === document.activeElement), true);
  await settingsButton.click(); await page.mouse.click(3, 100); await dialog.waitFor({ state: 'hidden' });
  for (const [name, bg] of [['Daylight Glass', '#141923'], ['Light', '#F5F5F3'], ['Dark', '#141517'], ['OLED', '#000000'], ['Night Room', '#151f21']]) {
    await settingsButton.click();
    await dialog.getByRole('group', { name: 'Appearance', exact: true }).getByRole('button', { name, exact: true }).click(); assert.equal(await canvas(), bg);
    await page.keyboard.press('Escape');
    await page.reload(); await ready(); assert.equal(await canvas(), bg, 'Appearance survives reload');
  }
  // A saved pre-selection appearance migrates once; future explicit choices persist.
  await page.evaluate(() => { localStorage.setItem('2ez-appearance-version','night-room-v1'); localStorage.setItem('2ez-home-widgets',JSON.stringify(['sys:cpu'])); localStorage.setItem('2ez-theme', JSON.stringify({ bg: '#F5F5F3' })); });
  await page.reload(); await ready(); assert.equal(await canvas(), '#141923');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('2ez-theme-before-daylight-glass')).bg), '#F5F5F3');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('2ez-home-widgets'))), ['sys:cpu']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settingsButton.click(); assert.equal(await dialog.evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.keyboard.press('Escape');
  empty = true; await page.getByText('No active transfers. Your queue is clear.', { exact: true }).waitFor();
  failure = true; await page.getByText('Monitoring unavailable', { exact: true }).waitFor();
  assert.equal(await page.locator('.overview-metric strong').first().textContent(), '—');
  assert.equal(await page.locator('.night-network-values strong').first().textContent(), '—');
  assert.equal(await page.locator('.night-service-grid .service-state.running').count(), 0);
  await page.getByText('Downloads unavailable. Retrying automatically.', { exact: true }).waitFor();
  failure = false; denied = true; await page.locator('.overview-state strong').filter({hasText:'Access needed'}).waitFor();
  await page.getByText('Access needed. Open qBittorrent to check permissions.', { exact: true }).waitFor();
  denied = false; empty = false; await ready();
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, [], 'Overview, search and navigation never issue service mutations');
  console.log('Daylight Glass passed: layout, responsive sizes, live/error/denied/empty states, navigation, theme migration/persistence, dialogs and reduced motion.');
} finally { await browser.close(); }
