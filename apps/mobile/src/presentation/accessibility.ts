/**
 * Helpers d'accessibilité de la Charte_Visuelle (Req. 18.4, 18.5, 18.6, 18.7).
 *
 * Ce module fournit deux familles d'utilitaires, **toutes dérivées de la source unique de
 * Design_Tokens** (`packages/design-system/tokens.ts`) — aucune valeur codée en dur :
 *
 *  1. **Cibles tactiles** : dimensions minimales et styles dérivés des tokens
 *     (`tokens.touchTarget`) pour garantir des Cible_Tactile ≥ 48 dp × 48 dp avec un espacement
 *     ≥ 8 dp entre cibles adjacentes, et un Bouton_Micro ≥ 96 dp × 96 dp (Req. 18.6, 18.7).
 *  2. **Contraste** : calcul du ratio de contraste WCAG entre deux couleurs et validation des
 *     paires de couleurs de la charte (texte normal ≥ 4.5:1, grand texte/composants ≥ 3:1 —
 *     Req. 18.4, 18.5).
 *
 * Le module est **pur** (aucune dépendance React Native) afin d'être réutilisable côté écrans,
 * composants et tests, et exécutable hors environnement de rendu.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 18.4, 18.5, 18.6, 18.7
 */
import { tokens } from '@opaysbiz/design-system';

// ---------------------------------------------------------------------------------------------
// Cibles tactiles (Req. 18.6, 18.7)
// ---------------------------------------------------------------------------------------------

/** Dimension minimale d'une Cible_Tactile (dp) — dérivée de `tokens.touchTarget.min` (Req. 18.6). */
export const MIN_TOUCH_TARGET = tokens.touchTarget.min;

/** Espacement minimal entre cibles tactiles adjacentes (dp) — `tokens.touchTarget.spacing` (Req. 18.6). */
export const MIN_TOUCH_SPACING = tokens.touchTarget.spacing;

/** Dimension minimale du Bouton_Micro (dp) — dérivée de `tokens.touchTarget.mic` (Req. 18.7). */
export const MIC_TOUCH_TARGET = tokens.touchTarget.mic;

/** Style minimal d'une Cible_Tactile (objet de style compatible React Native, sans dépendance RN). */
export interface MinTouchTargetStyle {
  readonly minWidth: number;
  readonly minHeight: number;
}

/**
 * Renvoie un style imposant une Cible_Tactile d'au moins `MIN_TOUCH_TARGET` dp dans chaque
 * dimension. Une taille demandée inférieure au minimum est **relevée** au minimum (jamais en
 * dessous), garantissant le respect de la Req. 18.6.
 *
 * @param size Taille souhaitée (dp). Par défaut et plancher : `MIN_TOUCH_TARGET`.
 */
export function touchTargetStyle(size: number = MIN_TOUCH_TARGET): MinTouchTargetStyle {
  const dim = Math.max(MIN_TOUCH_TARGET, Math.floor(size));
  return { minWidth: dim, minHeight: dim };
}

/** Style carré/circulaire du Bouton_Micro (≥ 96 dp × 96 dp, Req. 18.7). */
export interface MicTouchTargetStyle {
  readonly width: number;
  readonly height: number;
  readonly borderRadius: number;
}

/**
 * Renvoie les dimensions du Bouton_Micro, plancher à `MIC_TOUCH_TARGET` (Req. 18.7).
 * Le rayon vaut la moitié du côté pour un rendu parfaitement circulaire.
 *
 * @param size Taille souhaitée (dp). Par défaut et plancher : `MIC_TOUCH_TARGET`.
 */
export function micTouchTargetStyle(size: number = MIC_TOUCH_TARGET): MicTouchTargetStyle {
  const dim = Math.max(MIC_TOUCH_TARGET, Math.floor(size));
  return { width: dim, height: dim, borderRadius: dim / 2 };
}

/** Espacement à appliquer entre deux cibles tactiles adjacentes (dp, Req. 18.6). */
export function adjacentTouchSpacing(): number {
  return MIN_TOUCH_SPACING;
}

/** Vrai si une cible des dimensions données satisfait le minimum 48 dp × 48 dp (Req. 18.6). */
export function meetsTouchTarget(width: number, height: number): boolean {
  return width >= MIN_TOUCH_TARGET && height >= MIN_TOUCH_TARGET;
}

/** Vrai si un Bouton_Micro des dimensions données satisfait le minimum 96 dp × 96 dp (Req. 18.7). */
export function meetsMicTouchTarget(width: number, height: number): boolean {
  return width >= MIC_TOUCH_TARGET && height >= MIC_TOUCH_TARGET;
}

// ---------------------------------------------------------------------------------------------
// Contraste WCAG (Req. 18.4, 18.5)
// ---------------------------------------------------------------------------------------------

/** Ratio de contraste minimal pour le texte normal (< 18 pt, ou < 14 pt gras) — Req. 18.4. */
export const CONTRAST_AA_NORMAL = 4.5;

/** Ratio de contraste minimal pour le grand texte et les composants d'interface — Req. 18.5. */
export const CONTRAST_AA_LARGE = 3;

/** Classe d'usage d'une paire de couleurs, déterminant le seuil de contraste applicable. */
export type UsageClass = 'normalText' | 'largeText' | 'component';

/** Seuil de contraste requis pour une classe d'usage donnée (Req. 18.4, 18.5). */
export function requiredContrast(usage: UsageClass): number {
  return usage === 'normalText' ? CONTRAST_AA_NORMAL : CONTRAST_AA_LARGE;
}

interface Rgba {
  readonly r: number; // 0..255
  readonly g: number; // 0..255
  readonly b: number; // 0..255
  readonly a: number; // 0..1
}

/**
 * Analyse une couleur CSS/RN en composantes RGBA. Formats supportés :
 *  - hexadécimal `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` ;
 *  - fonctionnel `rgb(r, g, b)` et `rgba(r, g, b, a)`.
 *
 * @throws Error si le format n'est pas reconnu (couleur hors charte ou mal formée).
 */
export function parseColor(input: string): Rgba {
  const value = input.trim().toLowerCase();

  if (value.startsWith('#')) {
    const hex = value.slice(1);
    const at = (i: number): string => {
      const ch = hex[i];
      if (ch === undefined) throw new Error(`Couleur hexadécimale invalide: ${input}`);
      return ch;
    };
    const dup = (i: number): string => at(i) + at(i);
    let rr: string;
    let gg: string;
    let bb: string;
    let aa = 'ff';
    if (hex.length === 3 || hex.length === 4) {
      rr = dup(0);
      gg = dup(1);
      bb = dup(2);
      if (hex.length === 4) aa = dup(3);
    } else if (hex.length === 6 || hex.length === 8) {
      rr = hex.slice(0, 2);
      gg = hex.slice(2, 4);
      bb = hex.slice(4, 6);
      if (hex.length === 8) aa = hex.slice(6, 8);
    } else {
      throw new Error(`Couleur hexadécimale invalide: ${input}`);
    }
    return {
      r: parseInt(rr, 16),
      g: parseInt(gg, 16),
      b: parseInt(bb, 16),
      a: parseInt(aa, 16) / 255,
    };
  }

  const fn = value.match(/^rgba?\(([^)]+)\)$/);
  const body = fn?.[1];
  if (body !== undefined) {
    const parts = body.split(',').map((p) => p.trim());
    const [rs, gs, bs, as] = parts;
    if (rs === undefined || gs === undefined || bs === undefined) {
      throw new Error(`Couleur rgb/rgba invalide: ${input}`);
    }
    return {
      r: Math.round(Number(rs)),
      g: Math.round(Number(gs)),
      b: Math.round(Number(bs)),
      a: as !== undefined ? Number(as) : 1,
    };
  }

  throw new Error(`Format de couleur non supporté: ${input}`);
}

/** Compose `top` (potentiellement translucide) sur `bottom` (supposé opaque) — alpha blending. */
function composite(top: Rgba, bottom: Rgba): Rgba {
  if (top.a >= 1) return top;
  const a = top.a;
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

/** Luminance relative WCAG (0..1) d'une couleur opaque (composantes 0..255). */
function relativeLuminance(c: Rgba): number {
  const channel = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/**
 * Calcule le ratio de contraste WCAG 2.x entre une couleur de premier plan et d'arrière-plan.
 * Renvoie une valeur dans `[1, 21]`. Si le premier plan est translucide, il est composé sur
 * l'arrière-plan avant le calcul.
 *
 * @returns Ratio `(L_clair + 0.05) / (L_sombre + 0.05)`.
 */
export function contrastRatio(foreground: string, background: string): number {
  const bg = parseColor(background);
  const fg = composite(parseColor(foreground), bg);
  const lFg = relativeLuminance(fg);
  const lBg = relativeLuminance(bg);
  const lighter = Math.max(lFg, lBg);
  const darker = Math.min(lFg, lBg);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Vrai si le contraste entre `foreground` et `background` satisfait le seuil de la classe
 * d'usage (texte normal ≥ 4.5:1, grand texte/composant ≥ 3:1 — Req. 18.4, 18.5).
 */
export function meetsContrast(
  foreground: string,
  background: string,
  usage: UsageClass = 'normalText',
): boolean {
  return contrastRatio(foreground, background) >= requiredContrast(usage);
}

// ---------------------------------------------------------------------------------------------
// Validation des paires de couleurs de la charte (Req. 18.4, 18.5)
// ---------------------------------------------------------------------------------------------

/** Paire de couleurs de la charte avec sa classe d'usage, à valider en contraste. */
export interface ColorPair {
  readonly name: string;
  readonly foreground: string;
  readonly background: string;
  readonly usage: UsageClass;
}

/**
 * Paires de couleurs sémantiques effectivement utilisées par l'App_Mobile, classées selon leur
 * usage réel à l'écran. Toutes les valeurs proviennent de `tokens.color` (source unique) afin
 * que cette table reste fidèle à la charte et soit validée par {@link findContrastViolations}.
 */
export const ACCESSIBLE_PAIRS: readonly ColorPair[] = [
  // Texte normal sur fonds clairs.
  { name: 'texte / surface', foreground: tokens.color.text, background: tokens.color.surface, usage: 'normalText' },
  { name: 'texte / fond', foreground: tokens.color.text, background: tokens.color.bg, usage: 'normalText' },
  { name: 'secondaire (muted) / surface', foreground: tokens.color.muted, background: tokens.color.surface, usage: 'normalText' },
  { name: 'accent (texte) / surface', foreground: tokens.color.accent, background: tokens.color.surface, usage: 'normalText' },
  { name: 'accent (texte) / fond', foreground: tokens.color.accent, background: tokens.color.bg, usage: 'normalText' },
  { name: 'erreur (danger) / surface', foreground: tokens.color.danger, background: tokens.color.surface, usage: 'normalText' },
  { name: 'succès / surface', foreground: tokens.color.success, background: tokens.color.surface, usage: 'normalText' },
  // Texte sur surfaces colorées (libellés de boutons).
  { name: 'onAccent / accent', foreground: tokens.color.onAccent, background: tokens.color.accent, usage: 'normalText' },
  { name: 'onPrimary / primaire', foreground: tokens.color.onPrimary, background: tokens.color.primary, usage: 'normalText' },
  // Composants d'interface (bordures, icônes) : seuil ≥ 3:1.
  { name: 'bordure accent / surface', foreground: tokens.color.accent, background: tokens.color.surface, usage: 'component' },
  { name: 'bordure muted / surface', foreground: tokens.color.muted, background: tokens.color.surface, usage: 'component' },
  // Glyphe (grand texte) du Bouton_Micro sur fond accent.
  { name: 'glyphe micro / accent', foreground: tokens.color.onAccent, background: tokens.color.accent, usage: 'largeText' },
];

/** Détail d'une paire de couleurs ne satisfaisant pas son seuil de contraste. */
export interface ContrastViolation {
  readonly name: string;
  readonly usage: UsageClass;
  readonly ratio: number;
  readonly required: number;
}

/**
 * Retourne la liste des paires de couleurs dont le contraste est insuffisant pour leur classe
 * d'usage. Une liste vide signifie que la charte respecte intégralement les seuils WCAG retenus
 * (Req. 18.4, 18.5).
 */
export function findContrastViolations(
  pairs: readonly ColorPair[] = ACCESSIBLE_PAIRS,
): ContrastViolation[] {
  const violations: ContrastViolation[] = [];
  for (const pair of pairs) {
    const ratio = contrastRatio(pair.foreground, pair.background);
    const required = requiredContrast(pair.usage);
    if (ratio < required) {
      violations.push({ name: pair.name, usage: pair.usage, ratio, required });
    }
  }
  return violations;
}
