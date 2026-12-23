import { expect, test } from '@playwright/test';

test('superposes two shockwave origins, severs a bottleneck and restores the deep link', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Thirty Case Studies/ }).click();
  await page.getByRole('button', { name: 'Compare two' }).click();
  await page.getByLabel('Compare case A').selectOption('zhang-qian');
  await page.getByLabel('Compare case B').selectOption('muziris-trade');

  // A second origin interferes with the first through saturating superposition.
  await page.locator('.shockwave-seed select').selectOption('zhang-qian');
  await page.locator('.shockwave-second-seed select').selectOption('muziris-trade');
  await expect(page.locator('.shockwave-combined li').first()).toBeVisible();
  expect(await page.locator('.shockwave-combined li').count()).toBeGreaterThan(1);

  // The trade bottleneck names choke points; severing the strongest one cuts
  // the downstream flow to zero for this pair.
  const choke = page.locator('.chokepoint-list li button').first();
  await expect(choke).toBeVisible();
  await expect(page.getByRole('group', { name: 'Trade choke points' })).toBeVisible();
  await choke.click();
  await expect(page.getByRole('button', { name: 'Restore all' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore all' })).toBeEnabled();

  await page.getByLabel('Language').selectOption('hi');
  const url = page.url();
  expect(url).toContain('severed=');
  expect(url).toContain('shock=zhang-qian');
  expect(url).toContain('shock2=muziris-trade');
  expect(url).toContain('lang=hi');

  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'The Comparative Atlas' })).toBeVisible();
  await expect(page.locator('.shockwave-seed select')).toHaveValue('zhang-qian');
  await expect(page.locator('.shockwave-second-seed select')).toHaveValue('muziris-trade');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.locator('.compare-counterfactual-head button')).toBeVisible();
});
