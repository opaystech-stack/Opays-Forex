/**
 * Test smoke d'outillage (tâche 2.3 — Req. 2.8, 2.9, 2.10).
 *
 * Objectif UNIQUE : prouver que la chaîne d'outillage de test fonctionne de bout en bout —
 *   - Jest s'exécute en mode « run once » et transforme le TypeScript/TSX (preset jest-expo) ;
 *   - React Native Testing Library rend un composant React Native et l'interroge ;
 *   - fast-check exécute une propriété sur >= 100 itérations ;
 *   - le code de sortie de la suite est câblé (0 si succès, ≠ 0 si échec).
 *
 * Ce fichier n'implémente AUCUNE propriété de conception (Property 1..59) : celles-ci sont
 * couvertes par des tâches dédiées ultérieures.
 */
import { Text, View } from 'react-native';
import { render } from '@testing-library/react-native';
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

describe('Outillage de test (smoke)', () => {
  it('Jest s’exécute et évalue une assertion simple', () => {
    expect(1 + 1).toBe(2);
  });

  it('React Native Testing Library rend un composant et l’interroge', () => {
    const { getByText } = render(
      <View>
        <Text>OpaysBiz prêt</Text>
      </View>,
    );

    expect(getByText('OpaysBiz prêt')).toBeTruthy();
  });

  it('fast-check exécute une propriété sur au moins 100 itérations', () => {
    // Propriété triviale de démonstration (commutativité de l'addition entière).
    // NB : ceci n'est PAS une propriété de conception numérotée — voir design.md § Testing Strategy.
    fc.assert(
      fc.property(fc.integer(), fc.integer(), (a, b) => {
        return a + b === b + a;
      }),
      { numRuns: 100 },
    );
  });
});
