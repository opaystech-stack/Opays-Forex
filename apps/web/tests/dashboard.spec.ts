import { expect, test } from '@playwright/test';
import { registerMerchant } from './helpers';

test.describe('Tableau de bord', () => {
  test('affiche les widgets (ventes, transactions, stock, prévision)', async ({
    page,
    request,
  }) => {
    const user = await registerMerchant(request);
    // Injecte le jeton avant le chargement de l'app (le client lit localStorage).
    await page.addInitScript((token) => {
      window.localStorage.setItem('opb_token', token as string);
    }, user.token);

    await page.goto('/dashboard');

    await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ventes du jour' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Alertes stock' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Prévision (7 j)' })).toBeVisible();
    // Section top produits rendue (aucune vente sur un compte neuf).
    await expect(page.getByText('Aucune vente récente.')).toBeVisible();
  });

  test('l\'assistant IA répond à une question', async ({ page, request }) => {
    const user = await registerMerchant(request);
    await page.addInitScript((token) => {
      window.localStorage.setItem('opb_token', token as string);
    }, user.token);

    await page.goto('/assistant');
    await expect(page.getByRole('heading', { name: 'Assistant' })).toBeVisible();

    await page
      .getByPlaceholder("Ex. : Combien ai-je vendu aujourd'hui ?")
      .fill('Combien ai-je vendu aujourd\'hui ?');
    await page.getByRole('button', { name: 'Demander' }).click();

    // Une réponse (carte) apparaît, prouvant la communication web ↔ backend ↔ IA.
    await expect(page.locator('.opb-card')).toBeVisible();
  });
});
