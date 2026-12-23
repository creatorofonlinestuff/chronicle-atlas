import { expect, test } from '@playwright/test';

test('triggers a shockwave and restores the full deep link', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Thirty Case Studies/ }).click();
  await page.getByRole('button', { name: 'Compare two' }).click();
  await page.getByLabel('Compare case A').selectOption('zhang-qian');
  await page.getByLabel('Compare case B').selectOption('muziris-trade');

  // Seed the ripple at the earliest case so it propagates forward in time.
  await page.getByLabel('Seed event').selectOption('zhang-qian');
  const arrivals = page.locator('.shockwave-arrivals li');
  await expect(arrivals.first()).toBeVisible();
  expect(await arrivals.count()).toBeGreaterThan(1);
  await expect(page.locator('.shockwave-bar i').first()).toBeVisible();

  // Severing a path edge changes the graph the ripple runs on.
  await page.getByRole('button', { name: 'Sever' }).first().click();
  await expect(page.getByRole('button', { name: 'Restore all' })).toBeVisible();
  await expect(page.getByText('Bridge criticality')).toBeVisible();
  const arrivalCount = await arrivals.count();

  // Switch the interface language just before sharing the link.
  await page.getByLabel('Language').selectOption('hi');

  // The URL now carries severed, shock and lang.
  const url = page.url();
  expect(url).toContain('severed=');
  expect(url).toContain('shock=zhang-qian');
  expect(url).toContain('lang=hi');

  // Reloading the link restores the exact state.
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'The Comparative Atlas' })).toBeVisible();
  await expect(page.locator('.shockwave-seed select')).toHaveValue('zhang-qian');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.locator('.compare-counterfactual-head button')).toBeVisible();
  await expect(page.locator('.shockwave-arrivals li')).toHaveCount(arrivalCount);
});
