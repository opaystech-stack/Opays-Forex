/**
 * Ensemble des Region montées par la Coquille_Maps (présentation, pur).
 *
 * Les **six** Region sont montées **en permanence**, quel que soit le
 * Role_Connecte ou l'état de la configuration (Req. 1.2). Cette fonction est la
 * source de vérité de l'ensemble de Region attendu : `MapsShell` monte ces
 * Region et les tests vérifient que l'ensemble rendu correspond **exactement** à
 * l'ensemble autorisé (Req. 16.5).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 1.2, 16.4, 16.5
 */
import type { ShellConfig } from '../../domain/shell';
import { SHELL_REGIONS, type ShellRegionId } from './region-ids';

/**
 * Renvoie l'ensemble (ordonné) des Region montées pour une configuration donnée.
 *
 * Invariant : **toujours** les six Region (montage permanent — Req. 1.2). Une
 * Region inactive reste montée (hauteur 0 / opacité 0) ; elle n'est jamais
 * retirée de l'ensemble. La configuration n'a donc aucune incidence sur
 * l'ensemble de Region monté.
 */
export function mountedRegions(_config: ShellConfig | null): readonly ShellRegionId[] {
  return SHELL_REGIONS;
}
