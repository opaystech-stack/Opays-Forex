/**
 * Tests de composant — Tableau_Bord_Adaptatif & Menu_Plus (tâche 20.1).
 *
 * Vérifient le comportement observable du composant présentationnel :
 *   - Role_Vendeur ⇒ exactement les quatre actions, sans graphique financier (Req. 19.1) ;
 *   - aucun rôle reconnu ⇒ aucune action + message FR (Req. 19.7) ;
 *   - les fonctions secondaires apparaissent dans le Menu_Plus (Req. 19.5) ;
 *   - ajout de magasin bloqué par le gating ⇒ message « limite atteinte » (Req. 19.9).
 *
 * Feature: mobile-expo-rewrite
 */
import { describe, it, expect } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { AdaptiveDashboard } from './AdaptiveDashboard';
import { NO_RECOGNIZED_ROLE_MESSAGE_FR } from '../../domain/dashboard';

describe('AdaptiveDashboard — rendu adaptatif au rôle (Req. 19)', () => {
  it('Role_Vendeur ⇒ quatre actions primaires, sans graphique financier (Req. 19.1)', () => {
    const view = render(
      <AdaptiveDashboard roles={['cashier']} tier="free" currentStoreCount={0} />,
    );
    expect(view.getByTestId('dashboard-action-pos')).toBeTruthy();
    expect(view.getByTestId('dashboard-action-expense_today')).toBeTruthy();
    expect(view.getByTestId('dashboard-action-local_stock')).toBeTruthy();
    expect(view.getByTestId('dashboard-action-ai_mic')).toBeTruthy();
    // Aucun graphique financier global (profit net consolidé) pour le Role_Vendeur.
    expect(view.queryByTestId('dashboard-action-net_profit')).toBeNull();
  });

  it('aucun rôle reconnu ⇒ aucune action + message FR (Req. 19.7)', () => {
    const view = render(<AdaptiveDashboard roles={[]} tier="free" currentStoreCount={0} />);
    expect(view.getByTestId('dashboard-empty')).toBeTruthy();
    expect(view.getByText(NO_RECOGNIZED_ROLE_MESSAGE_FR)).toBeTruthy();
    expect(view.queryByTestId('dashboard-actions')).toBeNull();
  });

  it('fonctions secondaires présentées dans le Menu_Plus (Req. 19.5)', () => {
    const view = render(
      <AdaptiveDashboard roles={['cashier']} tier="free" currentStoreCount={0} />,
    );
    // generate_invoice (Factures) est une fonction secondaire du Vendeur.
    expect(view.getByTestId('dashboard-menu-generate_invoice')).toBeTruthy();
  });

  it('ajout de magasin bloqué par le gating ⇒ message « limite atteinte » (Req. 19.9)', () => {
    const view = render(
      <AdaptiveDashboard roles={['owner']} tier="free" currentStoreCount={1} />,
    );
    expect(view.getByTestId('dashboard-add-store-blocked')).toBeTruthy();
  });

  it('Patron sous la limite ⇒ pas de message de blocage d’ajout de magasin', () => {
    const view = render(
      <AdaptiveDashboard roles={['owner']} tier="pro" currentStoreCount={1} />,
    );
    expect(view.queryByTestId('dashboard-add-store-blocked')).toBeNull();
  });
});
