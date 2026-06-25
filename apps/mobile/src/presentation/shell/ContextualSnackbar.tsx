/**
 * Snackbar_Contextuelle — bannière de Notification_Urgente (présentation, sans I/O).
 *
 * Reliée au `useSnackbarStore`, elle affiche la notification **visible** (message
 * FR borné à 120 caractères garanti par le domaine — Req. 6.1) avec **exactement
 * deux** actions « traiter » et « ignorer » (Req. 6.2). Les actions et
 * l'auto-masquage à 10 s sont délégués au store (Req. 6.4, 6.5) ; la présentation
 * séquentielle (Req. 6.6) découle de la file pure.
 *
 * Lorsqu'aucune Notification_Urgente n'est visible, la Region reste **montée**
 * mais avec une **hauteur de 0 et une opacité de 0** (Req. 1.2). Les autres
 * Region restent interactives (la Snackbar n'intercepte pas les gestes hors de sa
 * surface — Req. 6.3). Le couple texte/fond utilise des jetons de charte au
 * contraste ≥ 4.5:1 (Req. 6.7).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSnackbarStore } from '../stores/snackbar-store';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

export interface ContextualSnackbarProps {
  readonly testID?: string;
}

export function ContextualSnackbar(props: ContextualSnackbarProps): React.JSX.Element {
  const visible = useSnackbarStore((s) => s.queue.visible);
  const treat = useSnackbarStore((s) => s.treat);
  const ignore = useSnackbarStore((s) => s.ignore);

  const testID = props.testID ?? 'shell-snackbar';

  // Aucune notification visible : Region montée mais sans surface ni espace (Req. 1.2).
  if (visible === null) {
    return <View style={styles.hidden} testID={testID} />;
  }

  return (
    <View style={styles.banner} accessibilityRole="alert" testID={testID}>
      <Text style={styles.message} testID="shell-snackbar-message">
        {visible.messageFr}
      </Text>
      <View style={styles.actions}>
        <Pressable
          style={styles.action}
          onPress={treat}
          accessibilityRole="button"
          accessibilityLabel="Traiter la notification"
          testID="shell-snackbar-treat"
        >
          <Text style={styles.actionLabel}>traiter</Text>
        </Pressable>
        <Pressable
          style={styles.action}
          onPress={ignore}
          accessibilityRole="button"
          accessibilityLabel="Ignorer la notification"
          testID="shell-snackbar-ignore"
        >
          <Text style={styles.actionLabel}>ignorer</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    height: 0,
    opacity: 0,
  },
  banner: {
    // Fond primaire + texte onPrimary : paire de charte au contraste ≥ 4.5:1 (Req. 6.7).
    backgroundColor: theme.color.primary,
    borderRadius: theme.radius,
    padding: theme.space.md,
    gap: theme.space.sm,
    ...theme.elevation.high,
  },
  message: {
    color: theme.color.onPrimary,
    fontSize: theme.font.body,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.space.sm,
  },
  action: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.accent,
  },
  actionLabel: {
    color: theme.color.onAccent,
    fontSize: theme.font.body,
    fontWeight: theme.font.weight.semibold,
  },
});
