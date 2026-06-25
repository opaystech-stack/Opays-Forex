/**
 * Identité stable des six Region de la Coquille_Maps (présentation, sans I/O).
 *
 * Ce module est un **module de constantes pur** (aucun composant React, aucune
 * dépendance native) : il expose les identifiants stables des six Region de la
 * coquille, ainsi qu'un `testID` et un libellé d'accessibilité **en français,
 * non vide** par Region. Les tests de présentation s'appuient sur ces
 * identifiants pour vérifier que **exactement** ces six Region sont présentes et
 * identifiables de façon unique (Req. 16.4), et que l'ensemble rendu correspond
 * à l'ensemble autorisé pour le Role_Connecte (Req. 16.5). Les libellés FR
 * satisfont l'exigence d'accessibilité (Req. 12.5).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 16.4, 16.5, 12.5
 */

/**
 * Les **six** Region de la Coquille_Maps, dans un ordre stable et exhaustif :
 *  - `header`       → En_Tete (Barre_Recherche + Avatar_Utilisateur) ;
 *  - `chips`        → Liste_Chips (raccourcis adaptés au rôle) ;
 *  - `whatsapp_fab` → Bouton_WhatsApp (FAB de partage) ;
 *  - `snackbar`     → Snackbar_Contextuelle (notifications urgentes) ;
 *  - `bottom_sheet` → Tiroir_Inferieur (`@gorhom/bottom-sheet`) ;
 *  - `nav_bar`      → Barre_Navigation (Rôle / Micro / Plus).
 *
 * Cet ensemble est **fermé** : ni plus, ni moins que ces six Region (Req. 16.4).
 */
export const SHELL_REGIONS = [
  'header',
  'chips',
  'whatsapp_fab',
  'snackbar',
  'bottom_sheet',
  'nav_bar',
] as const;

/** Type union des identifiants de Region (dérivé de {@link SHELL_REGIONS}). */
export type ShellRegionId = (typeof SHELL_REGIONS)[number];

/** Métadonnées d'identité d'une Region : `testID` stable + libellé FR non vide. */
export interface RegionMeta {
  /** Identifiant de test stable (utilisé par `@testing-library/react-native`). */
  readonly testID: string;
  /** Libellé d'accessibilité en français, non vide (Req. 12.5). */
  readonly accessibilityLabelFr: string;
}

/**
 * Métadonnées d'identité par Region (Req. 16.4, 16.5, 12.5).
 *
 * Chaque `testID` est préfixé `shell-region-` pour éviter toute collision avec
 * d'autres `testID` de l'App_Mobile. Chaque `accessibilityLabelFr` décrit la
 * fonction de la Region en français, jamais vide.
 */
export const REGION_META: Readonly<Record<ShellRegionId, RegionMeta>> = {
  header: {
    testID: 'shell-region-header',
    accessibilityLabelFr: 'En-tête avec barre de recherche et avatar',
  },
  chips: {
    testID: 'shell-region-chips',
    accessibilityLabelFr: 'Liste de raccourcis adaptés à votre rôle',
  },
  whatsapp_fab: {
    testID: 'shell-region-whatsapp-fab',
    accessibilityLabelFr: 'Bouton de partage WhatsApp',
  },
  snackbar: {
    testID: 'shell-region-snackbar',
    accessibilityLabelFr: 'Notification contextuelle',
  },
  bottom_sheet: {
    testID: 'shell-region-bottom-sheet',
    accessibilityLabelFr: 'Tiroir inférieur de données contextuelles',
  },
  nav_bar: {
    testID: 'shell-region-nav-bar',
    accessibilityLabelFr: 'Barre de navigation : rôle, micro, plus',
  },
};
