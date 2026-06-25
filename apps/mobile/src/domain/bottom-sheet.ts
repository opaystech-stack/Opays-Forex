/**
 * Résolution du point d'ancrage du Tiroir_Inferieur (domaine pur, sans I/O).
 *
 * Le Tiroir_Inferieur (`@gorhom/bottom-sheet`) possède deux points d'ancrage :
 * `minimized` (8–15 % de la hauteur d'écran) et `expanded` (≥ 80 %). Un
 * glissement bascule l'ancrage **uniquement** lorsque son amplitude dépasse
 * strictement 25 % de la hauteur d'écran (Req. 7.2, 7.3) ; en deçà, le tiroir
 * conserve son ancrage courant.
 *
 * Cette logique est isolée ici en **fonction pure** afin d'être testée (PBT)
 * sans rendu ; l'animation, la cadence 60 fps et la poignée de glissement
 * relèvent de la présentation (`BottomSheet.tsx`).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 7.2, 7.3
 */

/** Points d'ancrage du Tiroir_Inferieur. */
export type SnapPoint = 'minimized' | 'expanded';

/** Seuil de bascule au glissement, en fraction de hauteur d'écran (Req. 7.2, 7.3). */
export const SNAP_THRESHOLD_FRACTION = 0.25;

/** Bornes de l'ancrage minimisé, en fraction de hauteur d'écran (Req. 7.3). */
export const MINIMIZED_RANGE = { min: 0.08, max: 0.15 } as const;

/** Borne basse de l'ancrage étendu, en fraction de hauteur d'écran (Req. 7.2). */
export const EXPANDED_MIN_FRACTION = 0.8 as const;

/** Cible_Tactile minimale de la poignée de glissement (Req. 7.4) : ≥ 48 dp × 48 dp. */
export const DRAG_HANDLE_MIN_DP = 48 as const;

/**
 * Décide le point d'ancrage cible après un glissement (Req. 7.2, 7.3).
 *
 * @param current point d'ancrage courant.
 * @param dragFraction déplacement **signé** en fraction de hauteur d'écran
 * (positif = vers le haut, négatif = vers le bas).
 *
 * @returns `expanded` si le glissement vers le haut dépasse strictement le seuil
 * de 25 % ; `minimized` si le glissement vers le bas le dépasse strictement ;
 * sinon le point d'ancrage `current` (amplitude ≤ 25 %).
 *
 * Fonction **pure**.
 */
export function resolveSnapPoint(
  current: SnapPoint,
  dragFraction: number,
): SnapPoint {
  if (dragFraction > SNAP_THRESHOLD_FRACTION) {
    return 'expanded';
  }
  if (dragFraction < -SNAP_THRESHOLD_FRACTION) {
    return 'minimized';
  }
  return current;
}
