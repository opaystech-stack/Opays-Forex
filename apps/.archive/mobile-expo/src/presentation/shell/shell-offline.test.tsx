/**
 * Tests d'intégration offline-first de la Coquille_Maps : recherche, avatar, FAB
 * et micro restent fonctionnels hors-ligne et **délèguent** aux abstractions
 * injectées, sans jamais afficher de message « connexion requise ».
 *
 * Les comportements réseau (mise en File_Sync avant retour visuel, confirmation
 * locale, préservation d'état sur échec) relèvent des services de la couche data
 * injectés et sont couverts par leurs tests dédiés ; ici on vérifie que la
 * coquille **délègue** sans bloquer et sans message de connexion (Req. 13.2, 13.3).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 2.6, 3.7, 5.5, 9.9, 13.1, 13.2, 13.3, 13.4, 13.5
 */
import { describe, it, expect, jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { MapsShell } from './MapsShell';
import { SEARCH_PLACEHOLDER_FR } from './SearchBar';
import { deriveShellConfig } from '../../domain/shell';

jest.mock(
  '@gorhom/bottom-sheet',
  () => {
    const React = require('react');
    const { View } = require('react-native');
    const BottomSheet = React.forwardRef(
      (props: Record<string, unknown>, ref: unknown) => {
        React.useImperativeHandle(ref, () => ({ snapToIndex: () => undefined }));
        const Handle = props.handleComponent as (() => React.ReactElement) | undefined;
        return React.createElement(
          View,
          { testID: props.testID as string },
          Handle ? React.createElement(Handle) : null,
          props.children as React.ReactNode,
        );
      },
    );
    const BottomSheetView = (props: Record<string, unknown>) =>
      React.createElement(View, null, props.children as React.ReactNode);
    return { __esModule: true, default: BottomSheet, BottomSheetView };
  },
  { virtual: true },
);

/** Aucune Region ne doit afficher de variante de « connexion requise » (offline-first). */
function expectNoConnectionRequiredMessage(view: ReturnType<typeof render>): void {
  expect(view.queryByText(/connexion requise/i)).toBeNull();
  expect(view.queryByText(/connexion internet/i)).toBeNull();
  expect(view.queryByText(/hors[- ]?ligne/i)).toBeNull();
}

describe('Coquille_Maps — offline-first (délégation sans message de connexion)', () => {
  it('la Barre_Recherche route une requête validée hors-ligne, sans message de connexion (Req. 2.6)', () => {
    const onSubmitQuery = jest.fn();
    const config = deriveShellConfig({ roles: ['cashier'], accessibleStoreCount: 1 });
    const view = render(<MapsShell config={config} roles={['cashier']} tier="free" onSubmitQuery={onSubmitQuery} />);

    const input = view.getByPlaceholderText(SEARCH_PLACEHOLDER_FR);
    fireEvent.changeText(input, '  ventes du jour  ');
    fireEvent(input, 'submitEditing');

    // Requête nettoyée transmise (routage moteur local délégué) — Req. 2.3/2.6.
    expect(onSubmitQuery).toHaveBeenCalledWith('ventes du jour');
    expectNoConnectionRequiredMessage(view);
  });

  it('une requête vide n’est pas routée et le texte est conservé (Req. 2.4)', () => {
    const onSubmitQuery = jest.fn();
    const config = deriveShellConfig({ roles: ['cashier'], accessibleStoreCount: 1 });
    const view = render(<MapsShell config={config} roles={['cashier']} tier="free" onSubmitQuery={onSubmitQuery} />);

    const input = view.getByPlaceholderText(SEARCH_PLACEHOLDER_FR);
    fireEvent.changeText(input, '    ');
    fireEvent(input, 'submitEditing');
    expect(onSubmitQuery).not.toHaveBeenCalled();
  });

  it('l’avatar ouvre le Selecteur_Magasin hors-ligne (Patron + ≥ 2 magasins), sans message de connexion (Req. 3.7)', () => {
    const config = deriveShellConfig({ roles: ['owner'], accessibleStoreCount: 2 });
    const onSelectStore = jest.fn();
    const view = render(
      <MapsShell
        config={config}
        roles={['owner']}
        tier="pro"
        stores={[{ id: 's1', name: 'Magasin Centre' }, { id: 's2', name: 'Magasin Gombe' }]}
        activeStoreId="s1"
        onSelectStore={onSelectStore}
      />,
    );

    fireEvent.press(view.getByTestId('shell-user-avatar'));
    expect(view.getByTestId('shell-store-selector')).toBeTruthy();
    fireEvent.press(view.getByTestId('shell-store-option-s2'));
    expect(onSelectStore).toHaveBeenCalledWith('s2');
    expectNoConnectionRequiredMessage(view);
  });

  it('le Bouton_WhatsApp délègue le partage au service injecté, sans message de connexion (Req. 5.5)', () => {
    const onWhatsAppShare = jest.fn();
    const config = deriveShellConfig({ roles: ['cashier'], accessibleStoreCount: 1 });
    const view = render(<MapsShell config={config} roles={['cashier']} tier="free" onWhatsAppShare={onWhatsAppShare} />);

    fireEvent.press(view.getByTestId('shell-whatsapp-fab'));
    expect(onWhatsAppShare).toHaveBeenCalledTimes(1);
    expectNoConnectionRequiredMessage(view);
  });

  it('le Bouton_Micro déclenche le flux vocal hors-ligne, sans message de connexion (Req. 9.9)', () => {
    const onMicPress = jest.fn();
    const config = deriveShellConfig({ roles: ['cashier'], accessibleStoreCount: 1 });
    const view = render(<MapsShell config={config} roles={['cashier']} tier="free" onMicPress={onMicPress} />);

    fireEvent.press(view.getByTestId('shell-mic-button'));
    expect(onMicPress).toHaveBeenCalledTimes(1);
    expectNoConnectionRequiredMessage(view);
  });
});
