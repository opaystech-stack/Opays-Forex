/**
 * @jest-environment node
 *
 * Test de propriété (fast-check) — Property 23 : Gating des fonctionnalités par palier (tâche 11.3).
 *
 * **Validates: Requirements 9.2**
 *
 * Feature: mobile-expo-rewrite, Property 23: Pour toute fonctionnalité et tout palier d'abonnement,
 * l'accès est bloqué si et seulement si la fonctionnalité n'est pas incluse dans le palier ; en cas
 * de blocage, l'état est conservé inchangé et une invite de mise à niveau en français indiquant le
 * palier requis est présentée.
 *
 * Oracle de référence indépendant
 * --------------------------------
 * « La fonctionnalité est incluse dans le palier » est ancrée par une COPIE de référence de l'ordre
 * total des paliers (REFERENCE_TIER_RANK), reproduite ici depuis la conception (design.md § Gating)
 * et NON importée du module testé. Une fonctionnalité de palier requis R est incluse dans le palier
 * courant T si et seulement si rang(T) ≥ rang(R). L'accès doit donc être bloqué exactement dans le
 * cas contraire (rang(T) < rang(R)).
 *
 * Le test exerce le moteur sur des catalogues d'exigences générés aléatoirement (data-driven) afin
 * de couvrir toutes les combinaisons palier-requis × palier-courant, et pas seulement le catalogue
 * par défaut.
 *
 * État conservé inchangé : le moteur de gating est pur (aucune I/O, aucune mutation). On vérifie
 * qu'une décision de blocage n'altère pas le catalogue d'exigences fourni (figé puis comparé à un
 * instantané) et que la décision est immuable et reproductible.
 *
 * Le moteur de gating pur (`domain/gating.ts`) n'a aucune dépendance native/navigateur : ce test
 * tourne dans le projet Jest « node » (convention `*.node.test.ts` + `@jest-environment node`).
 *
 * Convention PBT : fast-check, ≥ 100 itérations, une seule fonction de test par propriété.
 */
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';

import {
  gateFeature,
  type GatedFeature,
  type Tier,
} from './gating';

/** Nombre minimal d'itérations exigé pour une propriété (≥ 100). */
const NUM_RUNS = 300;

/**
 * Copie de RÉFÉRENCE de l'ordre total des paliers (oracle indépendant du module testé).
 * Reflète design.md § Gating : Free < Pro < Enterprise (du moins au plus permissif).
 */
const REFERENCE_TIER_RANK: Readonly<Record<Tier, number>> = {
  free: 0,
  pro: 1,
  enterprise: 2,
};

/** Libellés FR de référence attendus dans l'invite de mise à niveau (indépendants du module). */
const REFERENCE_TIER_LABELS: Readonly<Record<Tier, string>> = {
  free: 'Free',
  pro: 'Pro',
  enterprise: 'Enterprise',
};

/** Liste de référence des fonctionnalités gatées (design.md § Gating). */
const ALL_FEATURES: readonly GatedFeature[] = [
  'multi_store',
  'whatsapp_notifications',
  'advanced_reports',
  'ai_assistant',
  'unlimited_stores',
  'priority_support',
];

const arbTier = fc.constantFrom<Tier>('free', 'pro', 'enterprise');
const arbFeature = fc.constantFrom<GatedFeature>(...ALL_FEATURES);

/** Catalogue d'exigences généré (chaque fonctionnalité → palier requis aléatoire). */
const arbCatalog: fc.Arbitrary<Record<GatedFeature, Tier>> = fc.record(
  Object.fromEntries(ALL_FEATURES.map((f) => [f, arbTier])) as Record<
    GatedFeature,
    fc.Arbitrary<Tier>
  >,
) as fc.Arbitrary<Record<GatedFeature, Tier>>;

/** « Incluse dans le palier » selon l'oracle : rang courant ≥ rang requis. */
function isIncluded(tier: Tier, requiredTier: Tier): boolean {
  return REFERENCE_TIER_RANK[tier] >= REFERENCE_TIER_RANK[requiredTier];
}

describe('Property 23 — Gating des fonctionnalités par palier (Req. 9.2)', () => {
  it('bloque l’accès SI ET SEULEMENT SI la fonctionnalité n’est pas incluse dans le palier ; le blocage conserve l’état et présente une invite FR nommant le palier requis', () => {
    fc.assert(
      fc.property(arbTier, arbFeature, arbCatalog, (tier, feature, catalog) => {
        const requiredTier = catalog[feature];
        const included = isIncluded(tier, requiredTier);

        // Instantané du catalogue (figé) pour prouver l'absence de mutation d'état.
        const snapshot = { ...catalog };
        const frozen = Object.freeze({ ...catalog });

        const decision = gateFeature(tier, feature, frozen);

        // Équivalence stricte : blocage SSI non inclus dans le palier.
        expect(decision.allowed).toBe(included);

        if (included) {
          // Autorisé : aucune invite, aucun palier requis (état non muté, rien à afficher).
          expect(decision).toEqual({ allowed: true });
        } else {
          // Bloqué : palier requis exact + invite de mise à niveau en français nommant ce palier.
          if (decision.allowed) {
            throw new Error('décision attendue : bloquée');
          }
          expect(decision.requiredTier).toBe(requiredTier);
          expect(decision.message).toContain(REFERENCE_TIER_LABELS[requiredTier]);
          expect(decision.message.toLowerCase()).toContain('palier');
          // Invite de mise à niveau (français).
          expect(decision.message.toLowerCase()).toContain('niveau');
        }

        // État conservé inchangé : le catalogue fourni n'est pas muté par la décision.
        expect(catalog).toEqual(snapshot);

        // Décision immuable et reproductible (fonction pure).
        expect(gateFeature(tier, feature, frozen)).toEqual(decision);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
