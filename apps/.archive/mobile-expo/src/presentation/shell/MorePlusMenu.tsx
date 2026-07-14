/**
 * Menu_Plus — bouton droit de la Barre_Navigation + menu déroulant (présentation).
 *
 * Les entrées et leur état sont **décidés** par le domaine pur
 * ({@link deriveShellMenu}) à partir du Role_Connecte (RBAC) et du Plan_Abonnement
 * (gating) : les entrées non autorisées sont **masquées** (omises — Req. 10.2),
 * les entrées conditionnées par un palier supérieur sont **verrouillées** et
 * visuellement distinctes avec une invite de mise à niveau (Req. 10.3), les autres
 * sont **actives**. La sélection d'une entrée verrouillée ne modifie jamais le
 * palier ({@link selectShellMenuEntry}, Req. 10.5). Si aucune entrée n'est
 * autorisée, un état vide est présenté (Req. 10.7). Chaque entrée expose une
 * Cible_Tactile ≥ 48 dp (Req. 10.4).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7
 */
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text } from 'react-native';
import type { Role } from '../../domain/rbac';
import type { Tier } from '../../domain/gating';
import {
  deriveShellMenu,
  selectShellMenuEntry,
  type ShellMenuEntry,
  type ShellMenuSelection,
} from '../../domain/shell-menu';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

export interface MorePlusMenuProps {
  /** Rôles RBAC de l'utilisateur pour le magasin actif. */
  readonly roles: readonly Role[];
  /** Palier d'abonnement effectif (gating). */
  readonly tier: Tier;
  /**
   * Sélection d'une entrée. Reçoit l'entrée et la décision pure
   * ({@link selectShellMenuEntry}) : accès accordé (active) ou invite de mise à
   * niveau (verrouillée, palier inchangé — Req. 10.5).
   */
  readonly onSelectEntry?: (entry: ShellMenuEntry, selection: ShellMenuSelection) => void;
  readonly testID?: string;
}

export function MorePlusMenu(props: MorePlusMenuProps): React.JSX.Element {
  const { roles, tier, onSelectEntry } = props;
  const [open, setOpen] = useState(false);

  const view = useMemo(() => deriveShellMenu({ roles, tier }), [roles, tier]);

  function handleSelect(entry: ShellMenuEntry): void {
    // Décision pure : ne mute jamais le palier (Req. 10.5).
    const selection = selectShellMenuEntry(entry, tier);
    onSelectEntry?.(entry, selection);
  }

  return (
    <>
      <Pressable
        style={styles.button}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Ouvrir le menu Plus"
        testID={props.testID ?? 'shell-more-button'}
      >
        <Text style={styles.buttonLabel}>Plus</Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        testID="shell-more-menu"
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessibilityLabel="Fermer le menu Plus"
        >
          <Pressable style={styles.sheet} onPress={() => undefined} accessibilityLabel="Menu Plus">
            <Text style={styles.title}>Plus</Text>

            {view.emptyMessageFr !== null ? (
              <Text style={styles.empty} accessibilityRole="alert" testID="shell-more-empty">
                {view.emptyMessageFr}
              </Text>
            ) : (
              view.entries.map((entry) => {
                const locked = entry.state === 'locked';
                return (
                  <Pressable
                    key={entry.id}
                    style={[styles.item, locked ? styles.itemLocked : null]}
                    onPress={() => handleSelect(entry)}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: false }}
                    accessibilityLabel={
                      locked
                        ? `${entry.labelFr} (verrouillé, mise à niveau requise)`
                        : entry.labelFr
                    }
                    testID={`shell-more-entry-${entry.id}`}
                  >
                    <Text style={[styles.itemLabel, locked ? styles.itemLabelLocked : null]}>
                      {entry.labelFr}
                    </Text>
                    {locked ? (
                      <Text style={styles.lockMark} testID={`shell-more-lock-${entry.id}`}>
                        🔒
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.sm,
  },
  buttonLabel: {
    color: theme.color.text,
    fontSize: theme.font.caption,
    fontWeight: theme.font.weight.semibold,
  },
  backdrop: {
    flex: 1,
    backgroundColor: theme.color.overlay,
    justifyContent: 'flex-end',
    padding: theme.space.lg,
  },
  sheet: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radii.lg,
    padding: theme.space.lg,
    gap: theme.space.sm,
    ...theme.elevation.high,
  },
  title: {
    color: theme.color.text,
    fontSize: theme.font.subtitle,
    fontWeight: theme.font.weight.bold,
    marginBottom: theme.space.sm,
  },
  empty: {
    color: theme.color.muted,
    fontSize: theme.font.body,
  },
  item: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.bg,
  },
  itemLocked: {
    borderWidth: 1,
    borderColor: theme.color.muted,
    backgroundColor: theme.color.surface,
  },
  itemLabel: {
    color: theme.color.text,
    fontSize: theme.font.body,
  },
  itemLabelLocked: {
    color: theme.color.muted,
  },
  lockMark: {
    fontSize: theme.font.body,
  },
});
