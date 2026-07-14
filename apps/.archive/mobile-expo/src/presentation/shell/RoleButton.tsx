/**
 * Bouton_Role — bouton gauche de la Barre_Navigation (présentation, sans I/O).
 *
 * Affiche en permanence le libellé (≤ 20 car.) et le picto de l'écran principal
 * du Role_Connecte, décidés par le domaine pur ({@link RoleButtonTarget} issu de
 * `roleButtonTargetForRole`). Un appui simple navigue vers l'écran principal via
 * le callback `onNavigate` (la navigation Expo Router est branchée par l'appelant
 * — Req. 8.1-8.7). Si l'écran principal est **déjà actif**, l'appui est un
 * **no-op** (aucune navigation redondante — Req. 8.10). Si le rôle n'a **aucun
 * écran principal** (`enabled:false`), le bouton est **désactivé** et non
 * actionnable (Req. 8.11). Cible_Tactile ≥ 48 dp (Req. 8.9).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RoleButtonTarget } from '../../domain/shell';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

export interface RoleButtonProps {
  /** Destination décidée par le domaine (route + libellé ≤ 20 car. + picto + activé). */
  readonly target: RoleButtonTarget;
  /** Route actuellement active (pour éviter une navigation redondante — Req. 8.10). */
  readonly currentRoute?: string;
  /** Navigation effective vers la route (Expo Router branché par l'appelant). */
  readonly onNavigate?: (route: string) => void;
  readonly testID?: string;
}

export function RoleButton(props: RoleButtonProps): React.JSX.Element {
  const { target, currentRoute, onNavigate } = props;
  const disabled = !target.enabled;
  const isActiveScreen = currentRoute === target.route;

  function handlePress(): void {
    if (disabled) {
      return;
    }
    // Req. 8.10 : écran principal déjà actif ⇒ pas de navigation redondante.
    if (isActiveScreen) {
      return;
    }
    onNavigate?.(target.route);
  }

  return (
    <Pressable
      style={[styles.button, disabled ? styles.disabled : null]}
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: isActiveScreen }}
      accessibilityLabel={target.labelFr}
      testID={props.testID ?? 'shell-role-button'}
    >
      <View style={styles.icon} accessibilityElementsHidden testID={`shell-role-icon-${target.icon}`} />
      <Text style={[styles.label, disabled ? styles.labelDisabled : null]} numberOfLines={1}>
        {target.labelFr}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.sm,
    gap: theme.space.xs,
  },
  disabled: {
    opacity: 0.4,
  },
  icon: {
    width: theme.space.lg,
    height: theme.space.lg,
    borderRadius: theme.radii.sm,
    backgroundColor: theme.color.accent,
  },
  label: {
    color: theme.color.text,
    fontSize: theme.font.caption,
    fontWeight: theme.font.weight.semibold,
  },
  labelDisabled: {
    color: theme.color.muted,
  },
});
