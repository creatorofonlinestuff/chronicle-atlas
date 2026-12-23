import { expect, test } from '@playwright/test';

test('inspects a contemporaneous polity and severs a causal edge', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Thirty Case Studies/ }).click();
  await expect(page.getByRole('heading', { name: 'The Comparative Atlas' })).toBeVisible();

  // Open an inland case and fly the map to it.
  await page.getByRole('button', { name: /Open case 22:/ }).click();
  await page.getByRole('button', { name: 'Show on map' }).click();
  await page.getByRole('button', { name: 'Close panel' }).click();
  await page.waitForTimeout(2200);

  // Historical borders are loaded from the bundled era snapshots.
  await page.getByRole('button', { name: /Thirty Case Studies/ }).click();
  await page.getByRole('button', { name: 'Historical borders' }).click();
  await expect(page.getByText(/Bundled|polity snapshot/).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Close panel' }).click();
  await page.waitForTimeout(800);

  const canvas = page.locator('.maplibregl-canvas');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  // The headless shell's compositor does not hit-test the WebGL canvas layer,
  // so dispatch the real mouse sequence to it directly. MapLibre's own handler
  // still resolves the clicked lng/lat and drives the inspector.
  await page.evaluate(() => {
    const target = document.querySelector('.maplibregl-canvas');
    if (!(target instanceof HTMLElement)) throw new Error('map canvas missing');
    const rect = target.getBoundingClientRect();
    const x = rect.left + rect.width / 2 + 120;
    const y = rect.top + rect.height / 2 + 60;
    for (const type of ['mousedown', 'mouseup', 'click']) {
      target.dispatchEvent(
        new MouseEvent(type, {
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
          view: window,
          button: 0,
        }),
      );
    }
  });
  const inspector = page.getByLabel('Polity inspector', { exact: true });
  await expect(inspector).toBeVisible({ timeout: 20_000 });
  await expect(inspector.getByText(/Border precision/)).toBeVisible();
  await expect(inspector.getByText('Succession')).toBeVisible();
  await inspector.getByRole('button', { name: 'Close polity inspector' }).click();
  await expect(inspector).toBeHidden();

  // Counterfactual lens: compare two connected cases and sever a path edge.
  await page.getByRole('button', { name: /Thirty Case Studies/ }).click();
  await page.getByRole('button', { name: 'Compare two' }).click();
  await page.getByLabel('Compare case A').selectOption('zhang-qian');
  await page.getByLabel('Compare case B').selectOption('muziris-trade');
  const sever = page.getByRole('button', { name: 'Sever' }).first();
  await expect(sever).toBeVisible();
  await sever.click();
  await expect(page.getByText('Bridge criticality')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore all' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore all' })).toBeEnabled();
});
