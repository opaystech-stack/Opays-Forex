import { expect, test } from '@playwright/test';
import { createOrderLink, createProduct, registerMerchant } from './helpers';

test.describe('Tunnel de commande public', () => {
  test('le client final consulte le lien, remplit le formulaire et reçoit la confirmation', async ({
    page,
    request,
  }) => {
    // Le commerçant prépare un produit et un lien de commande partageable.
    const merchant = await registerMerchant(request, { businessName: 'Perles de Kin' });
    const productId = await createProduct(request, merchant.token, {
      name: 'Collier en perles',
      sellingPriceMinor: 4500,
      currency: 'USD',
    });
    const linkId = await createOrderLink(request, merchant.token, productId);

    // Le client final ouvre le lien public (aucune authentification).
    await page.goto(`/order/${linkId}`);
    await expect(page.getByRole('heading', { name: 'Collier en perles' })).toBeVisible();
    await expect(page.getByText('Perles de Kin')).toBeVisible();
    await expect(page.getByText('45.00 USD')).toBeVisible();

    // Remplit le formulaire de commande.
    await page.getByPlaceholder('Votre nom').fill('Aline Mwamba');
    await page.getByPlaceholder('Téléphone (+243…)').fill('+243812345678');
    await page.getByPlaceholder('Adresse de livraison').fill('Gombe, Kinshasa');
    await page.getByPlaceholder('Quantité').fill('2');
    await page.getByRole('button', { name: 'Commander' }).click();

    // Message de succès affiché.
    await expect(page.getByRole('heading', { name: /Merci Aline Mwamba/ })).toBeVisible();
    await expect(page.getByText(/2 × Collier en perles/)).toBeVisible();
    await expect(page.getByText(/Perles de Kin/)).toBeVisible();
  });

  test('un lien invalide affiche un message d\'erreur', async ({ page }) => {
    await page.goto('/order/lien-inexistant-123');
    await expect(page.getByText(/lien de commande est invalide ou expiré/i)).toBeVisible();
  });
});
