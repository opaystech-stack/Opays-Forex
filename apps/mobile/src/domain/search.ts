/**
 * Validation de requête de la Barre_Recherche (domaine pur, sans I/O).
 *
 * La Barre_Recherche transmet une requête au Routeur_Semantique **uniquement**
 * si elle contient au moins un caractère non blanc après suppression des espaces
 * de début et de fin (Req. 2.3). Une requête vide ou composée uniquement
 * d'espaces n'est **pas** routée et le texte saisi est conservé (Req. 2.4).
 *
 * Ce module se contente de **valider/normaliser** ; le routage effectif (moteur
 * local hors-ligne ou distant) relève du Routeur_Semantique côté data — la
 * coquille ne décide jamais de la source (Req. 2.2, 2.6).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 2.3, 2.4
 */

/** Résultat de validation d'une requête de Barre_Recherche (Req. 2.3, 2.4). */
export type SearchValidation =
  | { readonly valid: true; readonly query: string }
  | { readonly valid: false };

/**
 * Valide et normalise une requête de recherche.
 *
 * @returns `{ valid: true, query }` avec la requête **nettoyée** (espaces de
 * début/fin supprimés) **si et seulement si** la chaîne contient au moins un
 * caractère non blanc ; sinon `{ valid: false }` (requête vide ou uniquement des
 * espaces — ne pas router, Req. 2.4).
 *
 * Fonction **pure**.
 */
export function validateSearchQuery(raw: string): SearchValidation {
  const query = raw.trim();
  if (query.length === 0) {
    return { valid: false };
  }
  return { valid: true, query };
}
