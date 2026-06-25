/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 52 : Ratios de contraste (tâche 19.5).
 *
 * Feature: mobile-expo-rewrite, Property 52: Ratios de contraste : pour tout couple
 * (texte, arrière-plan) issu des Design_Tokens, le ratio de contraste est ≥ 4.5:1 pour le texte
 * normal et ≥ 3:1 pour le texte de grande taille et les composants d'interface.
 *
 * **Validates: Requirements 18.4, 18.5**
 *
 * Logique pure (`contrastRatio`, `requiredContrast`, `ACCESSIBLE_PAIRS`,
 * src/presentation/accessibility.ts) — aucune I/O, aucune dépendance React Native. Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  ACCESSIBLE_PAIRS,
  contrastRatio,
  requiredContrast,
  type ColorPair,
} from './accessibility';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Générateur ranger sur les paires de couleurs effectivement déclarées par la charte
 * (Design_Tokens). On échantillonne dans `ACCESSIBLE_PAIRS` : l'espace d'entrée pertinent pour
 * la Req. 18.4/18.5 est exactement l'ensemble des couples (texte, arrière-plan) de la charte,
 * chacun porteur de sa classe d'usage (seuil applicable).
 */
const charterPairArb: fc.Arbitrary<ColorPair> = fc.constantFrom(...ACCESSIBLE_PAIRS);

describe('Property 52 — Ratios de contraste de la charte (Req. 18.4, 18.5)', () => {
  // Feature: mobile-expo-rewrite, Property 52: Ratios de contraste
  it('toute paire (texte, arrière-plan) de la charte atteint le seuil de contraste de son usage', () => {
    fc.assert(
      fc.property(charterPairArb, (pair) => {
        const ratio = contrastRatio(pair.foreground, pair.background);
        const required = requiredContrast(pair.usage);

        // Seuil dépendant de l'usage : texte normal ≥ 4.5:1 (Req. 18.4),
        // grand texte / composant d'interface ≥ 3:1 (Req. 18.5).
        expect(required).toBe(pair.usage === 'normalText' ? 4.5 : 3);

        // Le ratio reste dans la plage WCAG valide [1, 21]…
        expect(ratio).toBeGreaterThanOrEqual(1);
        expect(ratio).toBeLessThanOrEqual(21);

        // …et satisfait le seuil requis pour la classe d'usage de la paire.
        expect(ratio).toBeGreaterThanOrEqual(required);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
