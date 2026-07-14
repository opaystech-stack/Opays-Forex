/**
 * Tests de présentation — Coquille_Maps : présence et identité des six Region,
 * Barre_Recherche centrée « Votre recherche » sans sélecteur de source, z-order
 * Snackbar > Tiroir, absence de chevauchement des Region ancrées.
 *
 * Le composant natif `@gorhom/bottom-sheet` (épinglé mais piloté par gestes) est
 * remplacé par un substitut de rendu afin de tester la mise en page sans moteur
 * d'animation natif ; la dépendance réelle (version épinglée + montage des
 * providers racine) est vérifiée par `dependency.smoke.test.ts`.
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 1.2, 1.4, 1.5, 2.1, 2.2, 16.4, 16.5
 */
import { describe, it, expect, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { MapsShell } from './MapsShell';
import { SEARCH_PLACEHOLDER_FR } from './SearchBar';
import { SHELL_REGIONS, REGION_META } from './region-ids';
import { deriveShellConfig } from '../../domain/shell';

jest.mock(
  '@gorhom/bottom-sheet',
  () => {
    const React = require('react');
    const { View } = require('react-native');
    const BottomSheet = React.forwardRef(
      (props: Record<string, unknown>, ref: unknown) => {
        React.useImperativeHandle(ref, () => ({
          snapToIndex: () => undefined,
          expand: () => undefined,
          collapse: () => undefined,
          close: () => undefined,
        }));
        const Handle = props.handleComponent as
          | ((() => React.ReactElement) | undefined);
        return React.createElement(
          View,
          { testID: props.testID as string },
          Handle ? React.createElement(Handle) : null,
          props.children as React.ReactNode,
        );
      },
    );
    const BottomSheetView = (props: Record<string, unknown>) =>
      React.createElement(View, { testID: props.testID as string }, props.children as React.ReactNode);
    return {
      __esModule: true,
      default: BottomSheet,
      BottomSheetView,
      BottomSheetModalProvider: (props: { children: React.ReactNode }) => props.children,
      BottomSheetModal: BottomSheet,
    };
  },
  { virtual: true },
);

const CONFIG = deriveShellConfig({ roles: ['cashier'], accessibleStoreCount: 1 });

describe('MapsShell — présentation des six Region (Req. 16.4, 16.5)', () => {
  it('monte exactement les six Region, identifiées de façon unique (Req. 1.2, 16.4)', () => {
    const view = render(<MapsShell config={CONFIG} roles={['cashier']} tier="free" />);
    for (const region of SHELL_REGIONS) {
      expect(view.getByTestId(REGION_META[region].testID)).toBeTruthy();
    }
  });

  it('affiche une Barre_Recherche centrée « Votre recherche » sans sélecteur de source (Req. 2.1, 2.2)', () => {
    const view = render(<MapsShell config={CONFIG} roles={['cashier']} tier="free" />);
    const input = view.getByPlaceholderText(SEARCH_PLACEHOLDER_FR);
    expect(input).toBeTruthy();
    const style = StyleSheet.flatten(input.props.style);
    expect(style.textAlign).toBe('center');
    // Aucun sélecteur de source de recherche dans l'En_Tete.
    expect(view.queryByTestId('ai-source-selector')).toBeNull();
    expect(view.queryByTestId('shell-search-source')).toBeNull();
  });

  it('place la Snackbar_Contextuelle strictement au-dessus du Tiroir_Inferieur (z-order, Req. 1.4)', () => {
    const view = render(<MapsShell config={CONFIG} roles={['cashier']} tier="free" />);
    const snackbar = StyleSheet.flatten(view.getByTestId(REGION_META.snackbar.testID).props.style);
    const sheet = StyleSheet.flatten(view.getByTestId(REGION_META.bottom_sheet.testID).props.style);
    expect(typeof snackbar.zIndex).toBe('number');
    expect(typeof sheet.zIndex).toBe('number');
    expect(snackbar.zIndex).toBeGreaterThan(sheet.zIndex);
  });

  it('monte les Region ancrées sans chevauchement (En_Tete / Liste_Chips / Barre_Navigation, Req. 1.5)', () => {
    const view = render(<MapsShell config={CONFIG} roles={['cashier']} tier="free" />);
    // En_Tete et Barre_Navigation sont rendues comme blocs distincts dans le flux
    // vertical (pas en position absolue) : aucun chevauchement par construction.
    const header = StyleSheet.flatten(view.getByTestId(REGION_META.header.testID).props.style);
    const navBar = StyleSheet.flatten(view.getByTestId(REGION_META.nav_bar.testID).props.style);
    expect(header.position).not.toBe('absolute');
    expect(navBar.position).not.toBe('absolute');
  });
});
