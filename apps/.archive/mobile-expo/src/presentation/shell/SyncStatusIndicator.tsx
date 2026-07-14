/**
 * SyncStatusIndicator — indicateur de synchronisation **non bloquant** (présentation).
 *
 * Affiche en permanence l'un des états de synchronisation reflétés par le
 * `useSyncStatusStore` (synchronisé / en cours / en attente / erreur — ≥ 3 états,
 * Req. 13.6). Purement observationnel : il ne déclenche ni n'attend aucune
 * synchronisation et ne bloque jamais l'interaction.
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 13.6
 */
import { StyleSheet, Text, View } from 'react-native';
import type { SyncStatus } from '../../data/sync-queue';
import { useSyncStatusStore } from '../stores/sync-status-store';
import { theme } from '../theme';

/** Libellés FR par statut de synchronisation (Req. 13.6). */
const STATUS_LABEL_FR: Readonly<Record<SyncStatus, string>> = {
  synced: 'Synchronisé',
  syncing: 'Synchronisation…',
  pending: 'En attente',
  error: 'Erreur de sync',
};

/** Couleur (jeton de charte) par statut. */
const STATUS_COLOR: Readonly<Record<SyncStatus, string>> = {
  synced: theme.color.success,
  syncing: theme.color.accent,
  pending: theme.color.muted,
  error: theme.color.danger,
};

export interface SyncStatusIndicatorProps {
  readonly testID?: string;
}

export function SyncStatusIndicator(props: SyncStatusIndicatorProps): React.JSX.Element {
  const status = useSyncStatusStore((s) => s.status);

  return (
    <View
      style={styles.container}
      accessibilityRole="text"
      accessibilityLabel={`Synchronisation : ${STATUS_LABEL_FR[status]}`}
      testID={props.testID ?? 'shell-sync-status'}
    >
      <View style={[styles.dot, { backgroundColor: STATUS_COLOR[status] }]} />
      <Text style={styles.label}>{STATUS_LABEL_FR[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
  },
  dot: {
    width: theme.space.sm,
    height: theme.space.sm,
    borderRadius: theme.space.sm / 2,
  },
  label: {
    color: theme.color.muted,
    fontSize: theme.font.caption,
  },
});
