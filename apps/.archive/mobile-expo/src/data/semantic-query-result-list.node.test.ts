/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 46 : Liste de résultats IA unifiée (tâche 16.3).
 *
 * Feature: mobile-expo-rewrite, Property 46: Liste de résultats IA unifiée : pour tout mélange de
 * résultats RAG_Structure et RAG_Vectoriel, la liste rendue est unique et continue, sans
 * séparateur ni libellé de source.
 *
 * **Validates: Requirements 16.4**
 *
 * Le modèle `RagResult` n'expose aucun champ de source : la présentation reçoit une seule liste
 * continue, sans regroupement ni discriminateur. Le mélange RAG_Structure/RAG_Vectoriel est
 * décidé par le backend ; côté App_Mobile, le client (`HttpSemanticQueryClient`) renvoie cette
 * liste telle quelle (après garde d'isolation), sans réordonner ni étiqueter.
 *
 * On simule le backend par un transport mock qui renvoie un mélange arbitraire des deux sources,
 * fusionné en une liste unique. On vérifie alors que la liste rendue (1) reste une liste plate
 * unique, (2) préserve l'ordre de fusion, et (3) n'expose aucun discriminateur de source.
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété ;
 * projet Jest « node » (`*.node.test.ts` + `@jest-environment node`).
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  HttpSemanticQueryClient,
  type RagResult,
  type SemanticQueryTransport,
} from './semantic-query-client';
import type { TenantContext } from './repository';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/** Contexte actif : tous les résultats du mélange y appartiennent (pas de filtrage d'isolation). */
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

/** Sources RAG dont les résultats sont fusionnés en une liste continue unique (Req. 16.4). */
type RagSource = 'RAG_Structure' | 'RAG_Vectoriel';

/** Clés autorisées d'un `RagResult` : AUCUNE ne révèle la source d'origine (Req. 16.4). */
const ALLOWED_KEYS = ['id', 'title', 'snippet', 'tenantId', 'storeId'].sort();

/** Mots-clés interdits : tout champ qui trahirait la source ou un regroupement. */
const FORBIDDEN_KEY_PATTERN = /source|origin|kind|type|section|group|categor|label|rag/i;

/**
 * Élément « taggé » du mélange : on connaît sa source d'origine (pour composer un mélange
 * réaliste) mais on ne la propage JAMAIS dans le `RagResult` rendu.
 */
interface TaggedResult {
  readonly source: RagSource;
  readonly result: RagResult;
}

/** Génère un résultat appartenant au contexte actif, étiqueté par sa source d'origine. */
const taggedArb: fc.Arbitrary<TaggedResult> = fc
  .record({
    source: fc.constantFrom<RagSource>('RAG_Structure', 'RAG_Vectoriel'),
    id: fc.uuid(),
    title: fc.string(),
    snippet: fc.string(),
  })
  .map(({ source, id, title, snippet }) => ({
    source,
    // Le RagResult rendu ne contient QUE les champs du modèle : pas de champ de source.
    result: { id, title, snippet, tenantId: CTX.tenantId, storeId: CTX.storeId },
  }));

/**
 * Mélange arbitraire des deux sources (ids uniques pour vérifier l'ordre sans ambiguïté).
 * La longueur va de 0 à plusieurs dizaines pour couvrir liste vide et listes mixtes.
 */
const mixedArb: fc.Arbitrary<readonly TaggedResult[]> = fc.uniqueArray(taggedArb, {
  selector: (t) => t.result.id,
  minLength: 0,
  maxLength: 40,
});

describe('Property 46 — Liste de résultats IA unifiée (Req. 16.4)', () => {
  // Feature: mobile-expo-rewrite, Property 46: Liste de résultats IA unifiée
  it('rend une liste plate unique, ordonnée et sans discriminateur de source pour tout mélange RAG_Structure/RAG_Vectoriel', async () => {
    await fc.assert(
      fc.asyncProperty(mixedArb, async (mixed) => {
        // Le backend fusionne les deux sources en UNE liste continue, dans cet ordre.
        const merged: readonly RagResult[] = mixed.map((t) => t.result);
        const transport: SemanticQueryTransport = {
          query: async () => merged,
        };
        const client = new HttpSemanticQueryClient(transport);

        const rendered = await client.ask(CTX, 'requête quelconque');

        // (1) Liste plate unique : un seul tableau, aucun élément n'est lui-même une liste
        // (pas de regroupement par section/source).
        expect(Array.isArray(rendered)).toBe(true);
        for (const item of rendered) {
          expect(Array.isArray(item)).toBe(false);
        }

        // (2) Ordre de fusion préservé à l'identique (aucun tri ni regroupement par source).
        expect(rendered.map((r) => r.id)).toEqual(mixed.map((t) => t.result.id));

        // (3) Aucun discriminateur de source exposé : chaque résultat n'a que les clés du modèle.
        for (const item of rendered) {
          expect(Object.keys(item).sort()).toEqual(ALLOWED_KEYS);
          for (const key of Object.keys(item)) {
            expect(FORBIDDEN_KEY_PATTERN.test(key)).toBe(false);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
