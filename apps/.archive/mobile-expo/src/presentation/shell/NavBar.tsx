/**
 * Barre_Navigation — barre basse persistante à exactement trois boutons
 * (présentation, sans I/O) : Bouton_Role (gauche), Bouton_Micro (centre),
 * Menu_Plus (droite). Un SyncStatusIndicator non bloquant y est adjoint.
 *
 * Le Bouton_Micro central réutilise le {@link MicButton} existant (Cible_Tactile
 * ≥ 96 dp — Req. 9.4), centré et plus proéminent que les autres éléments
 * (surface ≥ 25 % supérieure — Req. 9.1). Un appui **délègue** au callback
 * `onMicPress` (l'appelant déclenche le Gatekeeper_Vocal, élève le Tiroir_Inferieur
 * de transcription, gère la permission micro et l'arrêt au second appui — Req.
 * 9.2, 9.3, 9.7, 9.8). Tant que `micListening` est vrai, un indicateur visuel
 * d'écoute est affiché (Req. 9.5). Aucune persistance directe ici (Req. 9.10).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 8.1-8.11, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 14.2
 */
import { StyleSheet, Text, View } from 'react-native';
import type { RoleButtonTarget } from '../../domain/shell';
import type { Role } from '../../domain/rbac';
import type { Tier } from '../../domain/gating';
import type { ShellMenuEntry, ShellMenuSelection } from '../../domain/shell-menu';
import { MicButton } from '../components/MicButton';
import { theme } from '../theme';
import { RoleButton } from './RoleButton';
import { MorePlusMenu } from './MorePlusMenu';
import { SyncStatusIndicator } from './SyncStatusIndicator';

export interface NavBarProps {
  /** Destination du Bouton_Role décidée par le domaine. */
  readonly roleButton: RoleButtonTarget;
  /** Route active courante (no-op de navigation si déjà active — Req. 8.10). */
  readonly currentRoute?: string;
  /** Navigation Expo Router branchée par l'appelant. */
  readonly onRoleNavigate?: (route: string) => void;
  /** Appui sur le Bouton_Micro : délègue au Gatekeeper_Vocal (Req. 9.2, 9.3). */
  readonly onMicPress?: () => void;
  /** `true` tant que le Gatekeeper_Vocal écoute (indicateur d'écoute — Req. 9.5). */
  readonly micListening?: boolean;
  /** Rôles RBAC pour le Menu_Plus. */
  readonly roles: readonly Role[];
  /** Palier d'abonnement effectif pour le gating du Menu_Plus. */
  readonly tier: Tier;
  /** Sélection d'une entrée du Menu_Plus. */
  readonly onMenuSelect?: (entry: ShellMenuEntry, selection: ShellMenuSelection) => void;
  readonly testID?: string;
}

export function NavBar(props: NavBarProps): React.JSX.Element {
  const listening = props.micListening === true;

  return (
    <View style={styles.bar} accessibilityRole="toolbar" testID={props.testID ?? 'shell-nav-bar'}>
      <View style={styles.side}>
        <RoleButton
          target={props.roleButton}
          currentRoute={props.currentRoute}
          onNavigate={props.onRoleNavigate}
        />
      </View>

      <View style={styles.center}>
        <MicButton onPress={() => props.onMicPress?.()} testID="shell-mic-button" />
        {listening ? (
          <View style={styles.listeningRow} testID="shell-mic-listening">
            <View style={styles.listeningDot} />
            <Text style={styles.listeningLabel}>Écoute…</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.side}>
        <MorePlusMenu roles={props.roles} tier={props.tier} onSelectEntry={props.onMenuSelect} />
        <SyncStatusIndicator />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    backgroundColor: theme.color.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.muted,
    ...theme.elevation.medium,
  },
  side: {
    flex: 1,
    alignItems: 'center',
    gap: theme.space.xs,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  listeningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    marginTop: theme.space.xs,
  },
  listeningDot: {
    width: theme.space.sm,
    height: theme.space.sm,
    borderRadius: theme.space.sm / 2,
    backgroundColor: theme.color.danger,
  },
  listeningLabel: {
    color: theme.color.danger,
    fontSize: theme.font.caption,
  },
});
