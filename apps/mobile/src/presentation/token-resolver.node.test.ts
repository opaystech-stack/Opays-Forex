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

/**
 * Référence indépendante : couples (clé pointée présente → valeur du token). Construit par un
 * parcours récursif distinct du `lookup` interne du résolveur, afin d'asserter « renvoie la valeur
 * du token » sans dupliquer la logique testée. Inclut feuilles ET nœuds intermédiaires (objets).
 */
function collectEntries(node: unknown, prefix = ''): Array<readonly [string, unknown]> {
  if (node === null || typeof node !== 'object') {
    return [];
  }
  const entries: Array<readonly [string, unknown]> = [];
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    entries.push([path, v] as const);
    entries.push(...collectEntries(v, path));
  }
  return entries;
}

const PRESENT_ENTRIES: ReadonlyArray<readonly [string, unknown]> = collectEntries(tokens);

/** Sentinelle de repli unique : ne peut égaler aucune valeur de token (vérifie « pas de repli »). */
const SENTINEL_FALLBACK = Symbol('repli-sentinelle');

/** Clés présentes avec leur valeur attendue. */
const presentEntryArb: fc.Arbitrary<readonly [string, unknown]> = fc.constantFrom(
  ...PRESENT_ENTRIES,
);

/** Clés garanties ABSENTES : clés arbitraires filtrées contre l'ensemble des clés présentes. */
const absentKeyArb: fc.Arbitrary<string> = randomKeyArb.filter((k) => !PRESENT_SET.has(k));

describe('Property 3 — Robustesse du résolveur de Jeton_Design (Req. 4.1, 4.2, 4.3)', () => {
  // Feature: mobile-code-cleanup, Property 3: Robustesse du résolveur de Jeton_Design (seam d'unification)
  it('clé absente + repli arbitraire → renvoie exactement le repli, sans jamais lever', () => {
    fc.assert(
      fc.property(absentKeyArb, fallbackArb, (key, fallback) => {
        // Journal capturé pour ne pas polluer la sortie (la clé est absente → anomalie attendue).
        setTokenAnomalyLogger(() => {});

        let result: unknown;
        // Ne lève jamais : un écran ne peut pas crasher sur une clé manquante.
        expect(() => {
          result = resolveToken(key, fallback);
        }).not.toThrow();

        // Le repli fourni est renvoyé à l'identique (égalité référentielle stricte).
        expect(result).toBe(fallback);
      }),
      { numRuns: NUM_RUNS },
    );

    setTokenAnomalyLogger();
  });

  // Feature: mobile-code-cleanup, Property 3: Robustesse du résolveur de Jeton_Design (seam d'unification)
  it('clé présente → renvoie la valeur du token (jamais le repli), sans jamais lever', () => {
    fc.assert(
      fc.property(presentEntryArb, ([key, expectedValue]) => {
        const messages: string[] = [];
        setTokenAnomalyLogger((message) => messages.push(message));

        let result: unknown;
        expect(() => {
          // Repli sentinelle distinct de toute valeur de token : si renvoyé, c'est un échec.
          result = resolveToken(key, SENTINEL_FALLBACK);
        }).not.toThrow();

        // Renvoie la valeur du token (et non le repli sentinelle), sans journaliser d'anomalie.
        expect(result).toBe(expectedValue);
        expect(result).not.toBe(SENTINEL_FALLBACK);
        expect(messages).toHaveLength(0);
      }),
      { numRuns: NUM_RUNS },
    );

    setTokenAnomalyLogger();
  });
});
