/**
 * Tests unitaires de la validation d'onboarding express (tâche 9.5 — Req. 6.1, 6.2, 6.3, 6.6).
 *
 * Ces tests couvrent des exemples concrets et les cas limites de `validateOnboarding` et des
 * helpers associés. Ce fichier n'implémente PAS la propriété numérotée (Property 16 — tâche 9.6
 * optionnelle) : il se concentre sur la logique fonctionnelle (champs obligatoires, conservation
 * des données, messages français nommant les champs fautifs).
 *
 * Feature: mobile-expo-rewrite
 */
import { describe, it, expect } from '@jest/globals';
import {
  MAX_COMMERCE_NAME_LENGTH,
  MAX_ONBOARDING_REQUIRED_FIELDS,
  MAX_ONBOARDING_SCREENS,
  ONBOARDING_FIELD_LABELS_FR,
  isValidPhoneNumber,
  validateOnboarding,
  type OnboardingInput,
} from './onboarding';

function baseInput(overrides: Partial<OnboardingInput> = {}): OnboardingInput {
  return {
    phoneNumber: '+243812345678',
    phoneVerified: true,
    commerceName: 'Boutique Mama Léa',
    currency: 'CDF',
    ...overrides,
  };
}

describe('Onboarding express — contraintes de parcours (Req. 6.2)', () => {
  it('limite l’onboarding à au plus 3 champs obligatoires sur au plus 2 écrans', () => {
    expect(MAX_ONBOARDING_REQUIRED_FIELDS).toBeLessThanOrEqual(3);
    expect(MAX_ONBOARDING_SCREENS).toBeLessThanOrEqual(2);
    // Exactement 3 champs obligatoires sont définis (téléphone, nom, devise).
    expect(Object.keys(ONBOARDING_FIELD_LABELS_FR)).toHaveLength(MAX_ONBOARDING_REQUIRED_FIELDS);
  });

  it('expose des libellés de champs 100 % en français (Req. 6.6)', () => {
    expect(ONBOARDING_FIELD_LABELS_FR.phoneNumber).toBe('Numéro de téléphone');
    expect(ONBOARDING_FIELD_LABELS_FR.commerceName).toBe('Nom du commerce');
    expect(ONBOARDING_FIELD_LABELS_FR.currency).toBe('Devise');
  });
});

describe('validateOnboarding — succès (Req. 6.1)', () => {
  it('accepte une saisie complète et valide, et normalise les données', () => {
    const result = validateOnboarding(
      baseInput({ phoneNumber: '+243 812-345-678', commerceName: '  Chez Léa  ', currency: 'cdf' }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.phoneNumber).toBe('+243812345678'); // séparateurs retirés
      expect(result.data.commerceName).toBe('Chez Léa'); // trim
      expect(result.data.currency).toBe('CDF'); // majuscules
    }
  });

  it('accepte les devises ISO 4217 connues (USD, EUR)', () => {
    expect(validateOnboarding(baseInput({ currency: 'USD' })).ok).toBe(true);
    expect(validateOnboarding(baseInput({ currency: 'EUR' })).ok).toBe(true);
  });
});

describe('validateOnboarding — refus + champs nommés en français (Req. 6.3, 6.6)', () => {
  it('rejette un nom de commerce vide en nommant le champ', () => {
    const result = validateOnboarding(baseInput({ commerceName: '   ' }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]?.field).toBe('commerceName');
      expect(result.errors[0]?.label).toBe('Nom du commerce');
      expect(result.errors[0]?.message).toMatch(/obligatoire/i);
    }
  });

  it('rejette un nom de commerce trop long', () => {
    const tooLong = 'a'.repeat(MAX_COMMERCE_NAME_LENGTH + 1);
    const result = validateOnboarding(baseInput({ commerceName: tooLong }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.field).toBe('commerceName');
      expect(result.errors[0]?.message).toContain(String(MAX_COMMERCE_NAME_LENGTH));
    }
  });

  it('rejette un numéro de téléphone absent', () => {
    const result = validateOnboarding(baseInput({ phoneNumber: '' }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.field).toBe('phoneNumber');
      expect(result.errors[0]?.message).toMatch(/obligatoire/i);
    }
  });

  it('rejette un numéro de téléphone non vérifié (OTP)', () => {
    const result = validateOnboarding(baseInput({ phoneVerified: false }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.field).toBe('phoneNumber');
      expect(result.errors[0]?.message).toMatch(/vérifié/i);
    }
  });

  it('rejette une devise non ISO 4217', () => {
    const result = validateOnboarding(baseInput({ currency: 'ZZZ' }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.field).toBe('currency');
      expect(result.errors[0]?.message).toMatch(/ISO 4217/);
    }
  });

  it('nomme TOUS les champs fautifs en une seule passe', () => {
    const result = validateOnboarding({
      phoneNumber: '',
      phoneVerified: false,
      commerceName: '',
      currency: '',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const fields = result.errors.map((e) => e.field).sort();
      expect(fields).toEqual(['commerceName', 'currency', 'phoneNumber']);
      // Tous les messages sont non vides (français).
      for (const e of result.errors) {
        expect(e.message.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('isValidPhoneNumber', () => {
  it('accepte les formats plausibles (avec séparateurs)', () => {
    expect(isValidPhoneNumber('+243812345678')).toBe(true);
    expect(isValidPhoneNumber('0812 345 678')).toBe(true);
    expect(isValidPhoneNumber('(243) 81-234-5678')).toBe(true);
  });

  it('rejette les formats invalides', () => {
    expect(isValidPhoneNumber('')).toBe(false);
    expect(isValidPhoneNumber('12345')).toBe(false); // trop court
    expect(isValidPhoneNumber('abcdefgh')).toBe(false);
    expect(isValidPhoneNumber('+'.repeat(3) + '123456')).toBe(false);
  });
});
