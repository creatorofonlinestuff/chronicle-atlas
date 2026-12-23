import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const LOCALES = ['en', 'hi', 'es', 'fr', 'ar'] as const;
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
];

for (const locale of LOCALES) {
  for (const viewport of VIEWPORTS) {
    test(`locale ${locale} renders cleanly at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/?lang=${locale}`);
      await expect(page.locator('.masthead')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      // Let the map and lazy panels settle before measuring.
      await page.waitForTimeout(1500);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(0);

      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact,
          nodes: violation.nodes.map((node) => node.target.join(' ')),
        })),
      ).toEqual([]);
    });
  }
}
