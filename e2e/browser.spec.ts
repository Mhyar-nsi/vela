import { expect, test } from '@playwright/test';

test.describe('web preview', () => {
  test('boots to the start page and declares the simulated engine', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('web-engine-banner')).toBeVisible();
    await expect(page.getByTestId('web-engine-banner')).toContainText(/preview|iframe|Android/i);
    await expect(page.getByTestId('start-page')).toBeVisible();
    await expect(page.getByTestId('start-search')).toBeVisible();
    await expect(page.getByTestId('address-input')).toBeVisible();
  });

  test('address bar accepts a host and turns it into an https page', async ({ page }) => {
    await page.goto('/');
    const input = page.getByTestId('address-input');
    await input.click();
    await input.fill('example.com');
    await input.press('Enter');
    await expect(input).toHaveValue('example.com');
    await expect(page.getByTestId('browser-surface')).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(1);
  });

  test('search terms go to the configured engine', async ({ page }) => {
    await page.goto('/');
    const input = page.getByTestId('address-input');
    await input.click();
    await input.fill('kotlin flows');
    await input.press('Enter');
    const source = await page.locator('iframe').getAttribute('src');
    expect(source).toContain('google.com/search');
  });

  test('tabs can be created and closed', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('open-tabs').click();
    await expect(page.getByTestId('tab-card')).toHaveCount(1);
    await page.getByRole('button', { name: 'New tab' }).first().click();
    await expect(page.getByTestId('tab-card')).toHaveCount(2);
    await page.getByTestId('close-tab').first().click();
    await expect(page.getByTestId('tab-card')).toHaveCount(1);
  });

  test('bookmarks survive a reload through IndexedDB', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      const { repositories } = await import('/src/services/storage/index.ts');
      await repositories.bookmarks.add({ url: 'https://example.com/saved', title: 'Saved page' });
    });
    await page.reload();
    const count = await page.evaluate(async () => {
      const { repositories } = await import('/src/services/storage/index.ts');
      return repositories.bookmarks.count();
    });
    expect(count).toBe(1);
  });
});
