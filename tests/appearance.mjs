export async function chooseAppearance(page, name) {
  await page.locator('.nav-footer').getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  await settings.getByRole('group', { name: 'Appearance' }).getByRole('button', { name, exact: true }).click();
  await settings.getByRole('button', { name: 'Close settings', exact: true }).click();
  await settings.waitFor({ state: 'hidden' });
}
