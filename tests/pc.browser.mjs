import { chooseAppearance } from './appearance.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(12000);
const errors = []; page.on('pageerror', error => errors.push(error.message));
const writes = [], terminalMessages = [];
let authenticated = false, failure = false, actionFailure = false, terminalClosed = false;
let config = { name: 'Fedora Gaming PC', host: '192.168.0.42', username: 'gamer', port: 22, mac: '00:11:22:33:44:55', broadcast: '192.168.0.255', fingerprint: `SHA256:${'a'.repeat(43)}`, keyPresent: true, upsnap: { enabled: false } };
let status = { configured: true, reachable: true, state: 'online', pending: null, checkedAt: new Date().toISOString(), lastSeen: new Date().toISOString(), metrics: { cpu: 24, cpuTemperature: 48, memoryUsed: 12 * 1073741824, memoryTotal: 32 * 1073741824, diskUsed: 714 * 1073741824, diskTotal: 1863 * 1073741824, gpu: { name: 'Gaming GPU', usage: 42, temperature: 58 }, download: 2300000, upload: 128000, uptime: 14742 } };
await page.route('**/sys-api/**', route => route.fulfill({ json: [] }));
await page.route('**/qbt/**', route => route.fulfill({ json: {} }));
await page.route('**/um-api/**', route => route.fulfill({ json: {} }));
await page.route('**/widget-api/**', route => route.fulfill({ json: {} }));
await page.route('https://**', route => route.abort());
await page.route('**/pc-api/**', async route => {
  const req = route.request(), endpoint = new URL(req.url()).pathname.slice('/pc-api/'.length), data = req.method() === 'GET' ? null : req.postDataJSON();
  if (failure) return route.fulfill({ status: 502, json: { error: 'Controller unavailable.' } });
  if (endpoint === 'session') return route.fulfill({ json: { authenticated, demo: false } });
  if (req.method() !== 'GET') writes.push({ endpoint, data, method: req.method() });
  if (endpoint === 'login') {
    if (data.password !== 'test-password') return route.fulfill({ status: 401, json: { error: 'Incorrect password.' } });
    authenticated = true; return route.fulfill({ json: { ok: true } });
  }
  if (endpoint === 'logout') { authenticated = false; return route.fulfill({ json: { ok: true } }); }
  if (!authenticated) return route.fulfill({ status: 401, json: { error: 'Please sign in.' } });
  if (endpoint === 'config') {
    if (req.method() === 'PUT') config = { ...config, ...data };
    return route.fulfill({ json: config });
  }
  if (endpoint === 'status' || endpoint === 'test') return route.fulfill({ json: status });
  if (endpoint === 'activity') return route.fulfill({ json: [{ id: '1', at: new Date().toISOString(), action: 'wake', result: 'observed', detail: 'SSH is available. <script>not HTML</script>' }] });
  if (endpoint.startsWith('actions/')) {
    if (actionFailure) return route.fulfill({ status: 502, json: { error: 'Delivery unconfirmed.', deliveryUnconfirmed: true } });
    const action = endpoint.split('/')[1]; status = { ...status, pending: action, state: { wake: 'starting', suspend: 'suspending', restart: 'restarting', shutdown: 'shutting-down' }[action] };
    return route.fulfill({ status: 202, json: { ok: true, message: 'Waiting for SSH.' } });
  }
  if (endpoint.startsWith('upsnap/')) {
    config = { ...config, upsnap: { enabled: endpoint !== 'upsnap/disconnect', identity: 'gamer', device: { name: 'Fedora' } } };
    return route.fulfill({ json: config.upsnap });
  }
  throw new Error(`Unexpected PC endpoint ${endpoint}`);
});
await page.routeWebSocket('**/pc-api/terminal', ws => {
  ws.send(JSON.stringify({ type: 'ready' }));
  ws.send(JSON.stringify({ type: 'output', data: Buffer.from('Fedora ✓\r\ngamer@fedora:~$ ').toString('base64') }));
  ws.onMessage(message => terminalMessages.push(JSON.parse(message)));
  ws.onClose(() => { terminalClosed = true; });
});
const button = name => page.getByRole('button', { name, exact: true });
const section = name => page.getByRole('navigation', { name: 'Gaming PC sections' }).getByRole('button', { name, exact: true });
const refresh = async () => { await button('Refresh status').click(); await button('Refresh status').waitFor(); };
const ready = () => page.getByRole('heading', { name: 'Your PC is within reach' }).waitFor();
await mkdir(resolve('artifacts'), { recursive: true });
try {
  await page.addInitScript(() => localStorage.setItem('2ez-home-widgets', JSON.stringify(['svc:pc-command-centre', 'link:pc-command-centre'])));
  await page.goto(`${process.env.DASHBOARD_TEST_URL || 'http://127.0.0.1:5186'}/#pc`);
  await page.getByLabel('Command centre password').fill('wrong'); await button('Sign in').click(); await page.getByText('Incorrect password.', { exact: true }).waitFor();
  await page.getByLabel('Command centre password').fill('test-password'); await button('Sign in').click(); await ready();
  assert.equal(await button('Wake PC').isDisabled(), true);
  await button('Shut down').click(); await page.getByRole('dialog').waitFor(); await page.keyboard.press('Escape'); assert.equal(writes.filter(w => w.endpoint.startsWith('actions/')).length, 0);
  await button('Restart').click(); await page.getByRole('dialog').getByRole('button', { name: 'Restart', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(writes.at(-1), { endpoint: 'actions/restart', method: 'POST', data: { confirm: 'restart' } });
  assert.equal(await button('Shut down').isDisabled(), true);
  status = { ...status, pending: null, state: 'online' }; await refresh();
  await chooseAppearance(page, 'Light');
  await page.screenshot({ path: resolve('artifacts/pc-desktop.png'), fullPage: true });
  for (const theme of ['Light', 'Dark', 'OLED']) {
    await page.setViewportSize({ width: 1440, height: 1100 }); await chooseAppearance(page, theme);
    for (const width of [1440, 1024, 768, 600, 390, 320]) {
      await page.setViewportSize({ width, height: 1100 }); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${theme} overflow at ${width}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1100 }); await chooseAppearance(page, 'Light');
  await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: resolve('artifacts/pc-mobile.png'), fullPage: true });
  await section('Settings').click(); await page.getByLabel('PC name', { exact: true }).fill('Fedora rig'); await button('Save connection').click(); await page.getByText('Connection settings saved.', { exact: true }).waitFor();
  assert.equal(writes.at(-1).data.name, 'Fedora rig'); assert.equal(writes.at(-1).data.port, 22);
  await page.getByLabel('UpSnap username or email').fill('gamer'); await page.getByLabel('UpSnap password').fill('example'); await button('Connect UpSnap').click(); await button('Test UpSnap').waitFor();
  assert.equal(await page.getByLabel('UpSnap password').inputValue(), '');
  await button('Use direct Wake-on-LAN').click(); await page.getByRole('dialog').getByRole('button', { name: 'Use direct Wake-on-LAN', exact: true }).click(); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await section('Activity').click(); await page.getByText('SSH is available. <script>not HTML</script>', { exact: true }).waitFor(); assert.equal(await page.locator('.pc-activity script').count(), 0);
  await section('Terminal').click(); await button('Connect terminal').click(); await page.getByText('SSH connected', { exact: true }).waitFor();
  await page.keyboard.type('hostname'); await page.locator('.pc-terminal-host .xterm-screen').waitFor();
  assert.ok(terminalMessages.some(m => m.type === 'resize')); assert.ok(terminalMessages.some(m => m.type === 'input'));
  await page.setViewportSize({ width: 1440, height: 1100 }); await page.screenshot({ path: resolve('artifacts/pc-terminal.png'), fullPage: true });
  await section('Overview').click(); await page.waitForTimeout(50); assert.equal(terminalClosed, true);
  status = { ...status, reachable: false, state: 'unreachable', metrics: null }; await refresh();
  assert.equal(await button('Wake PC').isDisabled(), false); assert.equal(await button('Restart').isDisabled(), true);
  assert.equal(await page.locator('.pc-metric > strong').first().textContent(), '—');
  actionFailure = true; const count = writes.length; await button('Wake PC').click(); await button('I’ve checked the PC').waitFor();
  assert.equal(await button('Wake PC').isDisabled(), true); assert.equal(writes.length, count + 1);
  await button('I’ve checked the PC').click(); assert.equal(await button('Wake PC').isDisabled(), false); actionFailure = false;
  failure = true; await refresh(); await page.getByRole('alert').filter({ hasText: 'Controller unavailable.' }).waitFor(); assert.equal(await button('Wake PC').isDisabled(), true);
  failure = false; await button('Retry connection').click(); await button('Refresh status').waitFor();
  await page.locator('.nav-item').filter({ hasText: /^Home$/ }).click(); await page.getByRole('region', { name: 'Gaming PC widget' }).waitFor();
  assert.ok(await page.getByRole('link', { name: 'Open PC', exact: false }).isVisible());
  await page.getByRole('link', { name: 'Open PC', exact: false }).click(); await page.locator('.pc-page').waitFor(); assert.equal(new URL(page.url()).hash, '#pc');
  authenticated = false; await page.evaluate(() => window.dispatchEvent(new Event('online'))); await button('Sign in').waitFor();
  assert.equal(await page.getByRole('navigation', { name: 'Gaming PC sections' }).count(), 0);
  assert.deepEqual(errors, []);
  console.log('PC browser checks passed: login, power confirmations, pending/uncertain states, settings, terminal, widgets, expiry, and responsive themes.');
} finally { await browser.close(); }
