import { expect, test } from '@playwright/test';
import { registerMerchant } from './helpers';

test.describe('Connexion', () => {
  test('affiche la page, accepte la saisie et redirige vers le tableau de bord', async ({
    page,
    request,
  }) => {
    // Prépare un compte commerçant via l'API.
    const user = await registerMerchant(request);

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();

    // Saisie des identifiants.
    await page.getByPlaceholder('Téléphone (+243…)').fill(user.phone);
    await page.getByPlaceholder('Mot de passe').fill(user.password);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    // Connexion réussie → redirection vers le tableau de bord (/dashboard).
    await page.waitForURL('**/dashboard');
    await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  });

  test('affiche un message d\'erreur sur identifiants invalides', async ({ page }) => {
    await page.goto('/login');
    // Numéro valide (passe la validation client) mais inexistant en base → erreur API.
    await page.getByPlaceholder('Téléphone (+243…)').fill('+243999999999');
    await page.getByPlaceholder('Mot de passe').fill('mauvaispass');
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page.getByText(/Téléphone ou mot de passe incorrect/)).toBeVisible();
  });
});
