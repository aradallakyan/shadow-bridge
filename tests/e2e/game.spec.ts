import { expect, test } from '@playwright/test';

test('Shadow Bridge boots on its own welcome screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.pd-welcome__title')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.pd-welcome .pd-btn[title="Main menu"]')).toHaveCount(0);
});
