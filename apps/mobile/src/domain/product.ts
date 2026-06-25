/**
 * Article du catalogue — modèle de domaine pur (sans I/O).
 *
 * Conforme à `Product` (design.md § Data Models). Les prix sont exprimés en **unités
 * mineures entières** + code devise ISO 4217 (jamais de flottant). Le triplet de prix
 * (Prix_Revient ≤ Prix_Plancher ≤ Prix_Initial) et sa validation relèvent de la
 * politique de prix négocié (tâche 21) ; ce module se limite à la **forme** de l'article
 * telle que référencée par le point de vente (tâche 13).
 *
 * Le `stockQty` est le stock local de l'article **pour le magasin actif** : il est
 * décrémenté à chaque vente (Req. 10.6) et incrémenté à chaque approvisionnement
 * (Req. 13.5). Le double contexte d'isolation (`tenant_id` ET `store_id`) est porté côté
 * Data via `StoredProduct`.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 10.6 (décrément du stock à la vente)
 */

/** Article du catalogue (forme métier pure). */
export interface Product {
  readonly id: string;
  readonly name: string;
  /** Prix_Revient en unités mineures entières (masqué à la vente — Req. 11.2). */
  readonly costMinor: number;
  /** Prix_Plancher en unités mineures entières. */
  readonly floorMinor: number;
  /** Prix_Initial (prix de vente par défaut) en unités mineures entières. */
  readonly initialMinor: number;
  /** Code devise ISO 4217 (3 lettres). */
  readonly currency: string;
  /** Stock local de l'article pour le magasin actif (entier). */
  readonly stockQty: number;
}
