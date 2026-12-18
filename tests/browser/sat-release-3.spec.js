import { test, expect } from './support/fixtures.js';

test('desktop password and email-code sign-in actions fit without scrolling', async ({ page }) => {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/login');
    for (const [mode, action] of [['Password', 'Sign in'], ['Email code', 'Email a sign-in code']]) {
      await page.getByRole('button', { name: mode, exact: true }).click();
      const button = page.getByRole('button', { name: action, exact: true });
      await expect(button).toBeVisible();
      const bounds = await button.boundingBox();
      expect(bounds.y + bounds.height, `${mode} action fits ${viewport.width}×${viewport.height}`).toBeLessThanOrEqual(viewport.height);
      await expect(page.getByRole('checkbox', { name: /Remember me/ })).toBeVisible();
    }
  }
});
