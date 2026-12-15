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
const ready = () => page.getByText('System readings are up to date', { exact: true }).waitFor();
const block = id => page.locator(`.home-block[data-block-id="home:${id}"]`);
const prefs = () => page.evaluate(() => JSON.parse(localStorage.getItem('2ez-home-layouts-v1')));
const edit = () => page.getByRole('button', { name: 'Edit layout', exact: true }).click();
const save = () => page.getByRole('button', { name: 'Save layout', exact: true }).click();
const cancel = () => page.locator('.home-edit-notice').getByRole('button', { name: 'Cancel', exact: true }).click();
const mode = id => page.getByLabel('Home layout', { exact: true }).selectOption(id);
const dialog = () => page.getByRole('dialog');
const overflow = () => page.locator('.night-home *').evaluateAll(elements => elements.filter(el => {
  if (el.closest('[inert]') && getComputedStyle(el).visibility === 'hidden') return false;
  const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed';
}).map(el => ({ tag: el.tagName, class: String(el.className), width: Math.round(el.getBoundingClientRect().width) })));
try {
  await mkdir(resolve('artifacts/home-layout-implemented'), { recursive: true });
  await page.goto(process.env.DASHBOARD_TEST_URL || 'http://127.0.0.1:5196'); await ready();
  // First view keeps live data and the accepted material.
  assert.equal(await page.getByLabel('Home layout', { exact: true }).inputValue(), 'grid');
  assert.equal(await page.locator('.overview-service').count(), 6);
  assert.equal(await page.locator('.overview-metric').count(), 4);
  await page.getByRole('button', { name: '1 Hour', exact: true }).click();
  await page.locator('.home-net-chart path').first().waitFor();
  for (const layout of ['grid', 'sections', 'columns']) {
    await mode(layout);
    for (const width of [1536, 1024, 850, 768, 767, 600, 390, 320]) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 1024 });
      assert.deepEqual(await overflow(), [], `${layout}: overflow at ${width}`);
      if (width === 1536 || width === 390) {
        // Render the whole composition in the viewport to avoid Chromium culling
        // offscreen backdrop layers in a full-page capture.
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width, height });
        await page.screenshot({ path: resolve(`artifacts/home-layout-implemented/${layout}-${width === 1536 ? 'desktop' : 'mobile'}.png`), fullPage: true, animations: 'disabled' });
      }
    }
    await page.setViewportSize({ width: 1536, height: 1024 });
  }
  // Each composition remembers its own visibility, naming, size and placement.
  await mode('grid'); await edit(); assert.equal(await page.getByLabel('Home layout', { exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: 'Customize Network activity', exact: true }).click();
  await dialog().getByLabel('Block title').fill('Main server traffic');
  await dialog().getByLabel('Block width').selectOption('full');
  await dialog().getByRole('button', { name: 'Apply changes' }).click();
  await page.getByRole('button', { name: 'Hide Storage', exact: true }).click();
  await page.getByRole('button', { name: 'Move Memory earlier', exact: true }).click();
  await save(); await page.reload(); await ready();
  assert.equal(await block('fs').count(), 0); assert.equal(await block('network').getAttribute('data-width'), 'full');
  assert.equal(await block('network').getByRole('heading').first().textContent(), 'Main server traffic');
  const grid = (await prefs()).layouts.grid;
  assert.ok(grid.blocks.findIndex(b => b.id === 'home:mem') < grid.blocks.findIndex(b => b.id === 'home:cpu'));
  await mode('sections'); assert.equal(await block('fs').count(), 1); assert.equal(await block('network').getByRole('heading').first().textContent(), 'Network activity');
  await edit(); await page.getByRole('button', { name: 'Customize Network activity', exact: true }).click();
  await dialog().getByLabel('Section', { exact: true }).selectOption('activity');
  await dialog().getByRole('button', { name: 'Apply changes' }).click();
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByRole('button', { name: 'Rename New section', exact: true }).click();
  await dialog().getByLabel('Name', { exact: true }).fill('My media'); await dialog().getByRole('button', { name: 'Apply name' }).click();
  await page.getByRole('button', { name: 'Move My media earlier', exact: true }).click();
  await save(); await page.reload(); await ready(); assert.equal(await page.getByLabel('Home layout', { exact: true }).inputValue(), 'sections');
  assert.equal(await block('network').locator('xpath=ancestor::section[contains(@class,"home-shelf")]').getAttribute('aria-label'), 'Activity');
  assert.ok((await prefs()).layouts.sections.groups.some(g => g.title === 'My media'));
  // Cancel never leaks drafts into persistent state, including visibility changes made in the library.
  const before = await prefs(); await page.getByRole('button', { name: 'Add blocks', exact: true }).click();
  await dialog().getByRole('searchbox').fill('Storage');
  await dialog().getByRole('button', { name: /Storage/ }).first().click();
  await page.keyboard.press('Escape'); await cancel(); assert.deepEqual(await prefs(), before);
  // Page options and selected favourites are real controls.
  await page.getByRole('button', { name: 'Page options', exact: true }).click();
  await dialog().getByLabel('Page heading').fill('My homelab'); await dialog().getByLabel('Density', { exact: true }).selectOption('compact');
  await dialog().getByLabel('Space between blocks').selectOption('24');
  await dialog().getByRole('button', { name: 'Apply changes' }).click();
  await page.getByRole('button', { name: 'Customize Your services', exact: true }).click();
  for (const input of await dialog().locator('input[name=service]').all()) await input.uncheck();
  await dialog().getByLabel('ezlrc', { exact: true }).check();
  await dialog().getByRole('button', { name: 'Apply changes' }).click(); await save();
  assert.equal(await page.locator('.overview-service').count(), 1); assert.match(await page.locator('.overview-service').textContent(), /ezlrc/);
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'My homelab');
  // Drag between columns, then remove a column without losing its blocks.
  await mode('columns'); await edit();
  await page.getByRole('button', { name: 'Drag Processor to move', exact: true }).dragTo(block('downloads'));
  assert.equal(await block('cpu').locator('xpath=ancestor::section[contains(@class,"home-lane")]').getAttribute('data-container-id'), 'activity');
  await page.getByRole('button', { name: 'Add column', exact: true }).click();
  await page.getByRole('button', { name: 'Customize Storage', exact: true }).click();
  await dialog().getByLabel('Column', { exact: true }).selectOption({ label: 'New column' });
  await dialog().getByRole('button', { name: 'Apply changes' }).click();
  await page.getByRole('button', { name: 'Remove New column', exact: true }).click(); assert.equal(await block('fs').count(), 1); await save();
  // Native dialog focus, mobile editing, long labels and all three layouts' empty state.
  await page.setViewportSize({ width: 320, height: 700 }); await edit();
  assert.deepEqual(await overflow(), [], 'Mobile editing overflow');
  await page.getByRole('button', { name: 'Customize Memory', exact: true }).click();
  await page.keyboard.press('Shift+Tab'); assert.equal(await dialog().evaluate(el => el.contains(document.activeElement)), true);
  await dialog().getByLabel('Block title').fill('MemoryOnTheMainServerWithAnExtremelyLongUnbrokenName');
  await dialog().getByRole('button', { name: 'Apply changes' }).click(); assert.deepEqual(await overflow(), []);
  await cancel();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Page options', exact: true }).click();
  assert.equal(await dialog().evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  await page.keyboard.press('Escape'); await cancel();
  // An empty layout stays editable, and cancellation restores every hidden block.
  await page.setViewportSize({ width: 1440, height: 1024 });
  for (const layout of ['grid', 'sections', 'columns']) {
    await mode(layout);
    const count = await page.locator('.home-block').count();
    await page.getByRole('button', { name: 'Add blocks', exact: true }).click();
    while (await dialog().locator('.home-library-item[aria-pressed=true]').count()) await dialog().locator('.home-library-item[aria-pressed=true]').first().click();
    await dialog().getByRole('button', { name: 'Done', exact: true }).click();
    assert.equal(await page.locator('.home-block').count(), 0);
    await page.getByRole('button', { name: 'Add your first block', exact: true }).click();
    await dialog().getByRole('searchbox').fill('Network activity');
    await dialog().locator('.home-library-item').first().click();
    await page.keyboard.press('Escape'); await cancel(); assert.equal(await page.locator('.home-block').count(), count);
  }
  // A storage failure is surfaced while the arrangement remains usable.
  await page.evaluate(() => { const original = Storage.prototype.setItem; window.restoreStorage = () => { Storage.prototype.setItem = original; }; Storage.prototype.setItem = () => { throw new DOMException('Blocked', 'QuotaExceededError'); }; });
  await mode('grid'); await page.getByText('This browser could not save your layout. Changes will last until this page closes.', { exact: true }).waitFor();
  await page.evaluate(() => window.restoreStorage());
  await page.reload(); await ready();
  // Migration is read-only for the legacy key and retains all known widget order.
  await page.evaluate(() => { localStorage.removeItem('2ez-home-layouts-v1'); localStorage.setItem('2ez-home-widgets', JSON.stringify(['sys:load', 'link:lrcgen', 'sys:temps'])); });
  await page.reload(); await ready();
  for (const layout of ['grid', 'sections', 'columns']) { await mode(layout); assert.equal(await page.locator('.home-block[data-block-id="sys:load"]').count(), 1); }
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('2ez-home-widgets'))), ['sys:load','link:lrcgen','sys:temps']);
  // Live failures still communicate unavailable data rather than healthy zeroes.
  failure = true; await page.getByText('Monitoring unavailable', { exact: true }).waitFor();
  assert.equal(await page.locator('.overview-metric strong').first().textContent(), '—');
  assert.equal(await page.locator('.night-network-values strong').first().textContent(), '—');
  assert.deepEqual(errors, []); assert.deepEqual(writes, [], 'Layout editing issues no backend mutations');
  console.log('Home layouts passed: 3 modes, independent persistence, legacy migration, live/error states, resize, reorder, cross-column drag, sections, favourites, cancel, dialogs, mobile, and reduced motion.');
} finally { await browser.close(); }
