/**
 * Tests de cas limites et de dégradation de la Coquille_Maps :
 *  - aucune Chip ⇒ Liste_Chips masquée sans espace réservé (Req. 4.12) ;
 *  - glissement sans donnée contextuelle ⇒ message « aucune donnée » (Req. 7.7) ;
 *  - Bouton_Role déjà actif ⇒ aucune navigation (Req. 8.10) ;
 *  - indicateur d'écoute micro affiché/retiré (Req. 9.5) ;
 *  - Menu_Plus vide pour un rôle sans entrée autorisée (Req. 10.7) ;
 *  - rôle indéterminé ⇒ indicateur + Bouton_Role désactivé (Req. 11.4) ;
 *  - repli animations réduites en préservant l'état d'affichage (Req. 14.4) ;
 *  - contraste/tokens conformes (Req. 6.7, 12.1, 12.2, 12.6).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 4.12, 6.7, 7.7, 8.10, 9.8, 10.7, 11.4, 12.1, 12.2, 12.6, 14.4
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ChipsList } from './ChipsList';
import { RoleButton } from './RoleButton';
import { MorePlusMenu } from './MorePlusMenu';
import { NavBar } from './NavBar';
import { BottomSheet, NO_CONTEXT_DATA_MESSAGE_FR } from './BottomSheet';
import { MapsShell } from './MapsShell';
import { useBottomSheetStore } from '../stores/bottom-sheet-store';
import { roleButtonTargetForRole } from '../../domain/shell';
import { findContrastViolations, meetsContrast } from '../accessibility';
import { theme } from '../theme';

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

beforeEach(() => {
  useBottomSheetStore.setState({ snap: 'minimized', context: { kind: 'none' }, micListening: false });
});

describe('Coquille_Maps — cas limites & dégradation', () => {
  it('aucune Chip ⇒ Liste_Chips masquée (hauteur 0), sans espace réservé (Req. 4.12)', () => {
    const view = render(<ChipsList chips={[]} />);
    const style = StyleSheet.flatten(view.getByTestId('shell-chips-list').props.style);
    expect(style.height).toBe(0);
    expect(style.opacity).toBe(0);
  });

  it('glissement sans donnée contextuelle ⇒ message « aucune donnée » (Req. 7.7)', () => {
    const view = render(<BottomSheet />);
    expect(view.getByTestId('shell-bottom-sheet-empty')).toBeTruthy();
    expect(view.getByText(NO_CONTEXT_DATA_MESSAGE_FR)).toBeTruthy();
  });

  it('Bouton_Role déjà actif ⇒ aucune navigation redondante (Req. 8.10)', () => {
    const target = roleButtonTargetForRole('cashier'); // route '/pos'
    const onNavigate = jest.fn();
    const view = render(
      <RoleButton target={target} currentRoute={target.route} onNavigate={onNavigate} />,
    );
    fireEvent.press(view.getByTestId('shell-role-button'));
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('Bouton_Role sur un autre écran ⇒ navigue vers l’écran principal du rôle (Req. 8.1-8.7)', () => {
    const target = roleButtonTargetForRole('stock_keeper'); // route '/stock'
    const onNavigate = jest.fn();
    const view = render(
      <RoleButton target={target} currentRoute="/accueil" onNavigate={onNavigate} />,
    );
    fireEvent.press(view.getByTestId('shell-role-button'));
    expect(onNavigate).toHaveBeenCalledWith('/stock');
  });

  it('indicateur d’écoute micro affiché uniquement pendant l’écoute (Req. 9.5)', () => {
    const base = { roleButton: roleButtonTargetForRole('cashier'), roles: ['cashier'] as const, tier: 'free' as const };
    const idle = render(<NavBar {...base} micListening={false} />);
    expect(idle.queryByTestId('shell-mic-listening')).toBeNull();

    const listening = render(<NavBar {...base} micListening />);
    expect(listening.getByTestId('shell-mic-listening')).toBeTruthy();
  });

  it('Menu_Plus vide pour un rôle sans entrée autorisée (Req. 10.7)', () => {
    const view = render(<MorePlusMenu roles={['cashier']} tier="free" />);
    fireEvent.press(view.getByTestId('shell-more-button'));
    expect(view.getByTestId('shell-more-empty')).toBeTruthy();
  });

  it('rôle indéterminé ⇒ indicateur affiché et Bouton_Role désactivé (Req. 11.4)', () => {
    const view = render(<MapsShell config={null} />);
    expect(view.getByTestId('shell-role-indeterminate')).toBeTruthy();
    const roleButton = view.getByTestId('shell-role-button');
    expect(roleButton.props.accessibilityState?.disabled).toBe(true);
  });

  it('repli animations réduites ⇒ état d’affichage préservé (Req. 14.4)', () => {
    useBottomSheetStore.setState({ snap: 'expanded', context: { kind: 'cart' }, micListening: false });
    const view = render(<BottomSheet reducedAnimations />);
    // Le contenu contextuel reste rendu (état préservé malgré la réduction d'animation).
    expect(view.getByTestId('shell-bottom-sheet-content')).toBeTruthy();
    expect(useBottomSheetStore.getState().snap).toBe('expanded');
  });

  it('contraste/tokens conformes pour les paires de la charte (Req. 6.7, 12.1, 12.2, 12.6)', () => {
    // Aucune paire de couleurs de la charte ne viole son seuil de contraste.
    expect(findContrastViolations()).toEqual([]);
    // La Snackbar_Contextuelle (texte onPrimary sur fond primaire) ≥ 4.5:1 (Req. 6.7).
    expect(meetsContrast(theme.color.onPrimary, theme.color.primary, 'normalText')).toBe(true);
  });
});
