/**
 * Tests de composants de l'onboarding express (tâche 9.5 — Req. 6.1, 6.3, 6.4, 6.5, 6.6).
 *
 * Vérifient le comportement observable des écrans présentationnels :
 *   - une saisie invalide est refusée, les données sont conservées et un message français nomme
 *     le champ fautif (Req. 6.3, 6.6) ;
 *   - une saisie valide complète l'onboarding et déclenche la transition (Req. 6.1) ;
 *   - l'étape Base_Connaissances est non bloquante : « Plus tard » diffère et poursuit (Req. 6.5).
 *
 * Feature: mobile-expo-rewrite
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { CommerceStep } from './CommerceStep';
import { BaseConnaissancesStep } from './BaseConnaissancesStep';
import { useOnboardingStore } from '../stores/onboarding-store';

beforeEach(() => {
  useOnboardingStore.getState().reset();
  // Le téléphone est réputé vérifié via le flux OTP (tâche 9.1).
  useOnboardingStore.getState().setPhone('+243812345678', true);
});

describe('CommerceStep — validation (Req. 6.1, 6.3, 6.6)', () => {
  it('refuse une saisie incomplète, conserve les données et nomme le champ fautif en français', () => {
    const onComplete = jest.fn();
    const { getByTestId, queryByText } = render(<CommerceStep onComplete={onComplete} />);

    // Nom saisi mais devise invalide → l'onboarding ne doit pas se compléter.
    fireEvent.changeText(getByTestId('onboarding-commerce-name'), 'Chez Léa');
    fireEvent.changeText(getByTestId('onboarding-currency'), 'ZZZ');
    fireEvent.press(getByTestId('onboarding-finish'));

    expect(onComplete).not.toHaveBeenCalled();
    // Message d'erreur français nommant la devise.
    expect(queryByText(/ISO 4217/)).toBeTruthy();
    // Les données saisies sont conservées dans le store (Req. 6.3).
    expect(useOnboardingStore.getState().commerceName).toBe('Chez Léa');
    expect(useOnboardingStore.getState().completed).toBe(false);
  });

  it('complète l’onboarding sur saisie valide et déclenche la transition (Req. 6.1)', () => {
    const onComplete = jest.fn();
    const { getByTestId } = render(<CommerceStep onComplete={onComplete} />);

    fireEvent.changeText(getByTestId('onboarding-commerce-name'), 'Chez Léa');
    // Devise CDF par défaut déjà présente.
    fireEvent.press(getByTestId('onboarding-finish'));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(useOnboardingStore.getState().completed).toBe(true);
  });
});

describe('BaseConnaissancesStep — non bloquant (Req. 6.4, 6.5)', () => {
  it('« Plus tard » diffère l’enrichissement et poursuit vers l’accueil', () => {
    const onContinue = jest.fn();
    const { getByTestId } = render(<BaseConnaissancesStep onContinue={onContinue} />);

    fireEvent.press(getByTestId('base-connaissances-later'));

    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(useOnboardingStore.getState().baseConnaissancesDeferred).toBe(true);
  });

  it('« Enrichir maintenant » poursuit également vers l’accueil', () => {
    const onContinue = jest.fn();
    const { getByTestId } = render(<BaseConnaissancesStep onContinue={onContinue} />);

    fireEvent.press(getByTestId('base-connaissances-enrich'));

    expect(onContinue).toHaveBeenCalledTimes(1);
  });
});
