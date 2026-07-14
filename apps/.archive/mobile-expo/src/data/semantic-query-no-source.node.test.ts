/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 45 : Requête IA sans paramètre de source
 * (tâche 16.2).
 *
 * Feature: mobile-expo-rewrite, Property 45: Requête IA sans paramètre de source : pour toute
 * requête IA soumise, le payload transmis au backend ne contient aucun champ de sélection de
 * source (la source est déléguée au Routeur_Semantique).
 *
 * **Validates: Requirements 16.3**
 *
 * Stratégie : un transport simulé « capturant » (`CapturingTransport`) enregistre la
 * `SemanticQueryRequest` que `HttpSemanticQueryClient` transmet au réseau. Le réseau restant
 * derrière l'abstraction `SemanticQueryTransport`, ce transport représente exactement la
 * frontière App_Mobile → backend. On inspecte le payload capturé pour vérifier qu'il ne porte
 * AUCUN champ de sélection de source (la source est déléguée au Routeur_Semantique).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import type { TenantContext } from './repository';
import {
  HttpSemanticQueryClient,
  type RagResult,
  type SemanticQueryRequest,
  type SemanticQueryTransport,
} from './semantic-query-client';

/** ≥ 100 itérations imposées par la convention PBT du projet. */
const NUM_RUNS = 200;

/**
 * Champs de l'unique payload légitime transmis au backend (Req. 16.3) : contexte d'isolation
 * (`tenantId`, `storeId`) + texte de requête. Toute autre clé est interdite ; en particulier
 * toute clé évoquant une sélection de source.
 */
const ALLOWED_KEYS: ReadonlySet<string> = new Set(['tenantId', 'storeId', 'query']);

/**
 * Motif défensif : toute clé du payload contenant « source » ou « rag » trahirait une sélection
 * de source côté App_Mobile, ce qui viole la délégation au Routeur_Semantique (Req. 16.3).
 */
const SOURCE_LIKE_KEY = /source|rag/i;

/**
 * Transport capturant : n'effectue aucune I/O, enregistre la `SemanticQueryRequest` transmise et
 * renvoie une liste de résultats vide. C'est l'observatoire exact du payload réseau.
 */
class CapturingTransport implements SemanticQueryTransport {
  public lastRequest: SemanticQueryRequest | undefined;

  async query(
    request: SemanticQueryRequest,
    _signal: AbortSignal,
  ): Promise<readonly RagResult[]> {
    this.lastRequest = request;
    return [];
  }
}

/** Génère un contexte d'isolation arbitraire (tenant + magasin actifs). */
const ctxArb: fc.Arbitrary<TenantContext> = fc.record({
  tenantId: fc.uuid(),
  storeId: fc.uuid(),
});

/** Génère un texte de requête arbitraire (y compris vide, accents, ponctuation). */
const queryArb: fc.Arbitrary<string> = fc.string();

describe('Property 45 — Requête IA sans paramètre de source (Req. 16.3)', () => {
  it("ne transmet aucun champ de sélection de source dans le payload backend", async () => {
    await fc.assert(
      fc.asyncProperty(ctxArb, queryArb, async (ctx, query) => {
        const transport = new CapturingTransport();
        const client = new HttpSemanticQueryClient(transport);

        await client.ask(ctx, query);

        const payload = transport.lastRequest;
        // La requête doit bien avoir atteint le transport.
        expect(payload).toBeDefined();
        const captured = payload as SemanticQueryRequest;

        const keys = Object.keys(captured);
        // 1) Aucune clé inattendue : exactement le contexte d'isolation + le texte.
        for (const key of keys) {
          expect(ALLOWED_KEYS.has(key)).toBe(true);
        }
        // 2) Aucune clé n'évoque une sélection de source (défense en profondeur).
        for (const key of keys) {
          expect(SOURCE_LIKE_KEY.test(key)).toBe(false);
        }
        // 3) Le contexte transmis est intègre et le texte préservé (la requête est bien la requête
        //    soumise, non altérée par un quelconque routage de source côté App_Mobile).
        expect(captured.tenantId).toBe(ctx.tenantId);
        expect(captured.storeId).toBe(ctx.storeId);
        expect(captured.query).toBe(query);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
