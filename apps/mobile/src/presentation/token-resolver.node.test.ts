/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 51 : Résolution de token avec repli (tâche 19.4).
 *
 * Feature: mobile-expo-rewrite, Property 51: Résolution de token avec repli : pour toute clé de
 * Design_Token (y compris une clé absente), le résolveur renvoie un token défini (token de repli
 * par défaut si absent), journalise l'anomalie dans ce cas, et ne bloque jamais l'écran (ne lève
 * jamais).
 *
 * **Validates: Requirements 18.3**
 *
 * Logique pure de présentation (`resolveToken`, src/presentation/token-resolver.ts) — aucune I/O.
 * Le journal d'anomalie est capturé via `setTokenAnomalyLogger` (injection de dépendance). Le test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { tokens } from '@opaysbiz/design-system';
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import { resolveToken, setTokenAnomalyLogger } from './token-resolver';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 300;

/**
 * Référence indépendante : ensemble de TOUTES les clés pointées « présentes » dans la source de
 * tokens (nœuds intermédiaires inclus). Construit par parcours récursif — implémentation
 * volontairement distincte du `lookup` interne du résolveur, afin de vérifier le comportement
 * sans dupliquer la logique testée.
 */
function collectPaths(node: unknown, prefix = ''): string[] {
  if (node === null || typeof node !== 'object') {
    return [];
  }
  const paths: string[] = [];
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    paths.push(path);
    paths.push(...collectPaths(v, path));
  }
  return paths;
}

const PRESENT_PATHS: readonly string[] = collectPaths(tokens);
const PRESENT_SET = new Set(PRESENT_PATHS);

/** Clés réellement présentes (feuilles + nœuds intermédiaires). */
const presentKeyArb: fc.Arbitrary<string> = fc.constantFrom(...PRESENT_PATHS);

/** Clés arbitraires (souvent absentes) : segments pointés aléatoires + chaînes brutes. */
const randomKeyArb: fc.Arbitrary<string> = fc.oneof(
  fc.string(),
  fc
    .array(fc.string({ minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 4 })
    .map((segments) => segments.join('.')),
);

/** Toute clé possible : présente OU arbitraire (y compris absente). */
const anyKeyArb: fc.Arbitrary<string> = fc.oneof(presentKeyArb, randomKeyArb);

/** Valeurs de repli arbitraires mais toujours **définies** (jamais `undefined`). */
const fallbackArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.boolean(),
  fc.constant({ repli: true }),
);

describe('Property 51 — Résolution de token avec repli (Req. 18.3)', () => {
  // Feature: mobile-expo-rewrite, Property 51: Résolution de token avec repli
  it('renvoie toujours un token défini (repli si absent), journalise l’anomalie le cas échéant, et ne lève jamais', () => {
    fc.assert(
      fc.property(anyKeyArb, fallbackArb, (key, fallback) => {
        // Capture du journal d'anomalie pour cette itération.
        const messages: string[] = [];
        setTokenAnomalyLogger((message) => messages.push(message));

        // Ne lève jamais : la résolution est toujours sûre pour l'écran.
        let result: unknown;
        expect(() => {
          result = resolveToken(key, fallback);
        }).not.toThrow();

        // Renvoie toujours un token DÉFINI (jamais `undefined`).
        expect(result).not.toBeUndefined();

        if (PRESENT_SET.has(key)) {
          // Clé présente : aucune anomalie, aucun repli, aucune journalisation.
          expect(messages).toHaveLength(0);
        } else {
          // Clé absente : repli par défaut appliqué ET anomalie journalisée (exactement une
          // fois), avec un message mentionnant la clé fautive.
          expect(result).toBe(fallback);
          expect(messages).toHaveLength(1);
          expect(messages[0]).toContain(key);
        }
      }),
      { numRuns: NUM_RUNS },
    );

    // Restaure le journal par défaut après la propriété.
    setTokenAnomalyLogger();
  });
});
