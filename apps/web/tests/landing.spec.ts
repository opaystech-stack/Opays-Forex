import { expect, test } from '@playwright/test';
import { registerMerchant } from './helpers';

test.describe('Landing page publique (/)', () => {
  test('affiche la vitrine pour un visiteur non connecté', async ({ page }) => {
    await page.goto('/');

    // Navbar + CTA.
    await expect(page.getByRole('banner').getByRole('link', { name: 'Se connecter' })).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Essayer gratuitement' }).first(),
    ).toBeVisible();

    // Sections clés.
    await expect(page.getByRole('heading', { name: /aussi simplement qu/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Un plan pour chaque étape' })).toBeVisible();
    await expect(page.getByText('Pro', { exact: true })).toBeVisible();
  });

  test('redirige un visiteur déjà connecté vers le tableau de bord', async ({ page, request }) => {
    const user = await registerMerchant(request);
    await page.addInitScript((token) => {
      window.localStorage.setItem('opb_token', token as string);
    }, user.token);

    await page.goto('/');
    await page.waitForURL('**/dashboard');
    await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  });

  test('le CTA « Essayer gratuitement » mène au formulaire d\'inscription', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Essayer gratuitement' }).first().click();
    await page.waitForURL('**/register');
    await expect(page.getByRole('heading', { name: 'Essayer gratuitement' })).toBeVisible();
  });
});
