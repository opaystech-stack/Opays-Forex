/**
 * Thème de présentation dérivé de la source unique de Design_Tokens
 * (`packages/design-system/tokens.ts`), conformément à la Charte_Visuelle (Req. 18.1, 18.2).
 *
 * Aucune valeur de couleur, d'espacement, de typographie, de rayon, d'élévation ou de
 * Cible_Tactile n'est codée en dur ici : **tout** est dérivé de `tokens` (la source unique).
 * Ce module se contente de ré-exposer les jetons sous une forme pratique pour les écrans et
 * composants, y compris le Mode_Vocal qui dérive des mêmes tokens sans seconde feuille de
 * style (Req. 18.8).
 *
 * Pour un accès robuste à un jeton susceptible d'être absent (montée de version de la charte,
 * divergence mobile/web), utiliser `resolveToken(key, fallback)` (`token-resolver.ts`, Req. 18.3).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 18.1, 18.2, 18.3, 18.8
 */
import { tokens } from '@opaysbiz/design-system';

export const theme = {
  /** Couleurs sémantiques de la Charte_Visuelle Teal/Blanc/Navy (y compris `overlay` du Mode_Vocal). */
  color: tokens.color,

  /** Rayon d'arrondi par défaut (dérivé de `tokens.radii.md`). */
  radius: tokens.radii.md,
  /** Échelle complète des rayons d'arrondi. */
  radii: tokens.radii,

  /** Échelle d'espacement (dérivée de `tokens.spacing`). */
  space: {
    xs: tokens.spacing.xs,
    sm: tokens.spacing.sm,
    md: tokens.spacing.md,
    lg: tokens.spacing.lg,
    xl: tokens.spacing.xl,
    xxl: tokens.spacing.xxl,
  },
  /** Échelle d'espacement brute (alias structuré). */
  spacing: tokens.spacing,

  /** Dimension minimale d'une Cible_Tactile (Req. 18.6) — dérivée de `tokens.touchTarget.min`. */
  touch: tokens.touchTarget.min,
  /** Dimensions de Cible_Tactile (min, espacement, Bouton_Micro) — accessibilité (Req. 18.6, 18.7). */
  touchTarget: tokens.touchTarget,

  /** Élévations (ombres) iOS + Android, dérivées de `tokens.elevation`. */
  elevation: tokens.elevation,

  /** Échelle typographique dérivée de `tokens.typography`. */
  font: {
    family: tokens.typography.fontFamily,
    display: tokens.typography.size.display,
    title: tokens.typography.size.title,
    subtitle: tokens.typography.size.subtitle,
    body: tokens.typography.size.body,
    label: tokens.typography.size.label,
    caption: tokens.typography.size.caption,
    weight: tokens.typography.weight,
    lineHeight: tokens.typography.lineHeight,
  },
  /** Typographie brute (alias structuré). */
  typography: tokens.typography,
} as const;

export type Theme = typeof theme;
