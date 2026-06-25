/**
 * OpaysBiz — Design_Tokens (TypeScript), **source unique de vérité** de la Charte_Visuelle
 * partagée mobile ↔ web (miroir de `tokens.css`).
 *
 * Toute valeur de style de l'App_Mobile (couleurs Teal/Blanc/Navy, typographie, espacements,
 * rayons, élévations) DOIT être dérivée de ce module — aucune valeur codée en dur dans les
 * écrans ou composants (Req. 18.1, 18.2). Le résolveur de tokens applique un repli par défaut
 * et journalise toute clé absente sans jamais bloquer l'écran (Req. 18.3).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 18.1, 18.2, 18.3, 18.8
 */

/**
 * Palette de marque Teal / Blanc / Navy de la Charte_Visuelle.
 *
 * Les nuances sont dérivées des couleurs de marque OpaysBiz (logo). Elles constituent
 * l'ensemble fermé des couleurs autorisées : aucune couleur hors de cette palette ne doit
 * apparaître à l'écran (Req. 18.1).
 */
export const palette = {
  /** Teal — couleur d'accent / d'action principale. */
  teal: {
    500: '#2a9d8f',
    600: '#21867a',
    700: '#1b6f65',
  },
  /** Navy — couleur primaire / surfaces sombres et texte de marque. */
  navy: {
    700: '#16404f',
    800: '#123443',
    900: '#0f2a36',
  },
  /** Blanc — fonds et surfaces claires. */
  white: {
    pure: '#ffffff',
    off: '#f7f7f5',
  },
  /** Neutres utilitaires (texte, bordures, états). */
  neutral: {
    ink: '#1a1a1a',
    muted: '#6b7280',
  },
  /** Couleurs sémantiques d'état. */
  state: {
    danger: '#c0392b',
    success: '#2e7d32',
  },
} as const;

export const tokens = {
  palette,

  /**
   * Couleurs sémantiques consommées par l'UI, toutes issues de {@link palette}
   * (Teal/Blanc/Navy + neutres + états). Aucune autre couleur n'est autorisée.
   */
  color: {
    primary: palette.navy[900],
    primary600: palette.navy[700],
    /**
     * Accent / action principale. Dérivé du Teal 700 afin que le texte blanc posé dessus
     * (`onAccent`) et le texte accent posé sur fond clair atteignent un ratio de contraste
     * ≥ 4.5:1 (texte normal, Req. 18.4). Le Teal 500 (≈ 3.32:1 avec le blanc) ne satisfaisait
     * pas cette contrainte d'accessibilité ; il reste disponible via `palette.teal[500]` pour
     * un usage purement décoratif de grande taille (≥ 3:1, Req. 18.5).
     */
    accent: palette.teal[700],
    /** Variante d'accent plus claire (états/survol), réservée aux composants (≥ 3:1). */
    accent600: palette.teal[600],
    bg: palette.white.off,
    surface: palette.white.pure,
    text: palette.neutral.ink,
    muted: palette.neutral.muted,
    danger: palette.state.danger,
    success: palette.state.success,
    /** Texte/icône posé sur une surface accent ou primaire (contraste ≥ 4.5:1). */
    onAccent: palette.white.pure,
    onPrimary: palette.white.pure,
    /** Scrim du Mode_Vocal — dérivé du Navy, pas une couleur hors charte (Req. 18.8). */
    overlay: 'rgba(15, 42, 54, 0.72)',
  },

  /**
   * Typographie. La famille système garantit lisibilité et performance sur Android d'entrée
   * de gamme. Échelle de tailles min. 13 (légende) → 34 (display) ; corps ≥ 16, actions ≥ 16.
   */
  typography: {
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    size: {
      caption: 13,
      label: 14,
      body: 16,
      subtitle: 18,
      title: 28,
      display: 34,
    },
    weight: {
      regular: '400',
      medium: '500',
      semibold: '600',
      bold: '700',
    },
    lineHeight: {
      tight: 1.2,
      normal: 1.4,
      relaxed: 1.6,
    },
  },

  /** Échelle d'espacement (pas de base 16 dp). */
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 48,
  },

  /** Rayons d'arrondi. */
  radii: {
    sm: 8,
    md: 12,
    lg: 20,
    pill: 999,
  },

  /**
   * Élévations (ombres). Chaque niveau décrit à la fois les propriétés iOS
   * (`shadow*`) et Android (`elevation`) consommées par React Native.
   */
  elevation: {
    none: {
      shadowColor: palette.navy[900],
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    low: {
      shadowColor: palette.navy[900],
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.12,
      shadowRadius: 2,
      elevation: 2,
    },
    medium: {
      shadowColor: palette.navy[900],
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.16,
      shadowRadius: 6,
      elevation: 6,
    },
    high: {
      shadowColor: palette.navy[900],
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.22,
      shadowRadius: 12,
      elevation: 12,
    },
  },

  /**
   * Dimensions de Cible_Tactile minimales (dp) — accessibilité (Req. 18.6, 18.7).
   */
  touchTarget: {
    /** Cible tactile standard. */
    min: 48,
    /** Espacement minimal entre cibles adjacentes. */
    spacing: 8,
    /** Bouton_Micro. */
    mic: 96,
  },

  // --- Scalaires de compatibilité (consommateurs existants) -------------------------------
  /** @deprecated Utiliser `radii.md`. Conservé pour compatibilité. */
  radius: 12,
  /** @deprecated Utiliser `spacing.md`. Conservé pour compatibilité. */
  space: 16,
  /** @deprecated Utiliser `touchTarget.min`. Conservé pour compatibilité. */
  touch: 48,
} as const;

export type Palette = typeof palette;
export type Tokens = typeof tokens;
