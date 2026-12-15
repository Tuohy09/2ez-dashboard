import assert from 'node:assert/strict';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
const errors = [], external = [];
page.on('pageerror', e => errors.push(e.message));
page.on('request', r => { if (/^https?:/.test(r.url())) external.push(r.url()); });
const dir = resolve('artifacts/tuohy-dashboard');
try {
  for (const design of ['workbench', 'night', 'signal']) {
    await page.goto(`file://${dir}/preview.html?design=${design}`);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1080 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${design}: overflow at ${width}`);
      if (width === 1440 || width === 390) { await page.evaluate(() => document.activeElement.blur()); await page.screenshot({ path: `${dir}/${design}${width === 390 ? '-mobile' : ''}.png`, fullPage: true }); }
      await page.getByRole('button', { name: 'Inspect system', exact: true }).click();
      assert.equal(await page.locator('dialog').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }), true);
      await page.keyboard.press('Escape');
      await page.locator('dialog').waitFor({ state: 'hidden' });
    }
    await page.setViewportSize({ width: 1440, height: 1080 });
    const search = page.getByRole('searchbox', { name: 'Find a service' });
    await search.fill('jelly');
    assert.equal(await page.locator('.service').count(), 1);
    await search.fill('not-a-service');
    assert.equal(await page.locator('.empty').count(), 1);
    await search.fill('');
    // Long content must wrap instead of widening the layout.
    await page.locator('.service-name strong').first().evaluate(el => el.textContent = 'Jellyfin — family media, home videos and extended library');
    await page.setViewportSize({ width: 320, height: 1080 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await search.fill('Jellyfin'); await search.fill('');
    await page.setViewportSize({ width: 1440, height: 1080 });
    await page.locator('.service').first().click();
    assert.equal(await page.locator('#dialog-title').textContent(), 'Jellyfin');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement)), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.service').first().evaluate(el => el === document.activeElement), true);
    await page.getByRole('button', { name: '24h', exact: true }).click();
    assert.equal(await page.locator('#range-start').textContent(), '24 hours ago');
    await page.getByRole('button', { name: '1h', exact: true }).click();
    await page.getByRole('button', { name: 'View transfers' }).click();
    await page.getByRole('button', { name: 'Pause sample queue' }).click();
    assert.equal(await page.locator('#transfer-status').textContent(), 'Paused');
    await page.getByRole('button', { name: 'Resume sample queue' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open PC', exact: true }).click();
    await page.getByRole('button', { name: 'Wake sample PC' }).click();
    assert.equal(await page.locator('#pc-summary').textContent(), 'Online · ready to connect');
    await page.getByRole('button', { name: 'Put sample PC to sleep' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Customize overview' }).click();
    await page.getByRole('switch', { name: 'Show Gaming PC' }).click();
    assert.equal(await page.locator('.pc-panel').isVisible(), false);
    await page.getByRole('switch', { name: 'Show Gaming PC' }).click();
    await page.getByRole('switch', { name: 'Soft feedback' }).click();
    assert.equal(await page.locator('dialog').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
    await page.getByRole('switch', { name: 'Soft feedback' }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    // Rapid panel reversal and outside dismissal.
    for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: 'Inspect system', exact: true }).click(); await page.keyboard.press('Escape'); }
    await page.getByRole('button', { name: 'Inspect system', exact: true }).click();
    await page.mouse.click(5, 100);
    await page.locator('dialog').waitFor({ state: 'hidden' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Inspect system', exact: true }).click();
    assert.equal(await page.locator('dialog').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
    await page.keyboard.press('Escape');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    console.log(`${design}: responsive sizes, local interactions, focus, dismissal and reduced motion passed`);
  }
  // Direction switching works by keyboard, without erasing the focused control.
  const direction = page.getByRole('button', { name: 'Night room', exact: true });
  await direction.focus(); await page.keyboard.press('Enter');
  assert.equal(await page.locator('#app').getAttribute('data-design'), 'night');
  assert.equal(await direction.evaluate(el => el === document.activeElement), true);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('No browser errors or network requests.');
} finally { await browser.close(); }
