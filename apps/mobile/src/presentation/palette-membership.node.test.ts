/**
 * Test basé sur les propriétés — Appartenance à la palette de la Charte_Visuelle (Req. 18.1).
 *
 * Vérifie que, pour tout écran rendu (modélisé comme un sous-ensemble quelconque des jetons
 * de couleur sémantiques appliqués), 100 % des couleurs appliquées appartiennent à l'ensemble
 * fermé de la palette des Design_Tokens (Teal/Blanc/Navy + neutres + états), sans couleur hors
 * charte. Les couleurs translucides (ex. scrim du Mode_Vocal) sont acceptées dès lors que leur
 * composante RGB est dérivée d'une couleur de la palette (Req. 18.8).
 *
 * Feature: mobile-expo-rewrite
 */
import { tokens } from '@opaysbiz/design-system';
import { describe, it, expect } from '@jest/globals';
import fc from 'fast-check';
import { parseColor } from './accessibility';

/**
 * Ensemble fermé des couleurs autorisées : toutes les valeurs hexadécimales feuilles de la
 * palette de marque (`tokens.palette`). Aucune couleur en dehors de cet ensemble n'est admise
 * à l'écran (Req. 18.1).
 */
function collectPaletteHex(node: unknown, acc: Set<string>): Set<string> {
  if (typeof node === 'string') {
    if (/^#[0-9a-f]{3,8}$/i.test(node)) {
      const { r, g, b } = parseColor(node);
      acc.add(rgbToHex(r, g, b));
    }
  } else if (node && typeof node === 'object') {
    for (const value of Object.values(node as Record<string, unknown>)) {
      collectPaletteHex(value, acc);
    }
  }
  return acc;
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toLowerCase();
}

const SANCTIONED_PALETTE: ReadonlySet<string> = collectPaletteHex(tokens.palette, new Set());

/**
 * Une couleur appartient à la palette si sa composante RGB (hex ou rgba) correspond à une
 * couleur sanctionnée. L'alpha est ignoré : une couleur de la palette posée avec transparence
 * (scrim/overlay du Mode_Vocal) reste dans la charte (Req. 18.8).
 */
function isInPalette(color: string): boolean {
  const { r, g, b } = parseColor(color);
  return SANCTIONED_PALETTE.has(rgbToHex(r, g, b));
}

const SEMANTIC_COLOR_KEYS = Object.keys(tokens.color) as Array<keyof typeof tokens.color>;

describe('Property 50 — Appartenance à la palette de la charte (Req. 18.1)', () => {
  it('la palette sanctionnée est un ensemble fermé non vide', () => {
    expect(SANCTIONED_PALETTE.size).toBeGreaterThan(0);
    expect(SEMANTIC_COLOR_KEYS.length).toBeGreaterThan(0);
  });

  // Feature: mobile-expo-rewrite, Property 50: Pour tout écran rendu, toutes les couleurs
  // appliquées appartiennent à la palette des Design_Tokens (Teal/Blanc/Navy), sans couleur
  // hors charte.
  it('toute couleur appliquée sur un écran rendu appartient à la palette de la charte', () => {
    fc.assert(
      fc.property(
        // Un « écran rendu » = un sous-ensemble non vide quelconque des jetons sémantiques
        // effectivement appliqués à ses composants visibles.
        fc
          .subarray(SEMANTIC_COLOR_KEYS, { minLength: 1 })
          .map((keys) => keys.map((k) => tokens.color[k])),
        (appliedColors) => {
          for (const color of appliedColors) {
            expect(isInPalette(color)).toBe(true);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('rejette une couleur hors charte appliquée à l’écran', () => {
    expect(isInPalette('#ff00ff')).toBe(false);
    expect(isInPalette('rgba(255, 0, 255, 0.5)')).toBe(false);
  });
});
