/**
 * Tableau_Bord_Adaptatif & Menu_Plus — composant **présentationnel** (Req. 19).
 *
 * Ce composant ne décide de rien : il reçoit les rôles du magasin actif, le palier d'abonnement
 * effectif et le nombre de magasins, délègue toute la logique à la fonction **pure**
 * {@link deriveDashboard} (`domain/dashboard.ts`), puis se contente d'**afficher** :
 *   - la grille des actions primaires dérivées du/des rôle(s) (Req. 19.1-19.4, 19.8) ;
 *   - le Menu_Plus des fonctions secondaires (RBAC + gating — Req. 19.5, 19.6) ;
 *   - un message FR si aucun rôle reconnu n'autorise d'action (Req. 19.7) ;
 *   - si l'ajout de magasin est bloqué par le gating, un message « limite atteinte » (Req. 19.9).
 *
 * Tous les styles dérivent de la source unique de Design_Tokens via `theme` (Req. 18.1, 18.2),
 * et les Cibles_Tactiles respectent la dimension minimale (`theme.touch` ≥ 48 dp — Req. 18.6).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8, 19.9
 */
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  deriveDashboard,
  type DashboardAction,
  type DashboardActionId,
  type MenuPlusEntry,
} from '../../domain/dashboard';
import type { Role } from '../../domain/rbac';
import type { Tier } from '../../domain/gating';
import { theme } from '../theme';

export interface AdaptiveDashboardProps {
  /** Rôles RBAC de l'utilisateur pour le **magasin actif** (cumul possible). */
  readonly roles: readonly Role[];
  /** Palier d'abonnement effectif. */
  readonly tier: Tier;
  /** Nombre de magasins déjà actifs (gating d'ajout de magasin — Req. 19.9). */
  readonly currentStoreCount: number;
  /** Déclencheur d'une action primaire (navigation déléguée à l'appelant). */
  readonly onActionPress?: (id: DashboardActionId) => void;
  /** Déclencheur d'une entrée du Menu_Plus. */
  readonly onMenuPress?: (entry: MenuPlusEntry) => void;
}

export function AdaptiveDashboard(props: AdaptiveDashboardProps): React.JSX.Element {
  const { roles, tier, currentStoreCount, onActionPress, onMenuPress } = props;

  const view = useMemo(
    () => deriveDashboard({ roles, tier, currentStoreCount }),
    [roles, tier, currentStoreCount],
  );

  // Req. 19.9 : message « limite atteinte » lorsque l'ajout de magasin est bloqué par le gating.
  const addStoreBlockedMessage =
    !view.addStore.allowed && view.addStore.reason === 'subscription_limit'
      ? view.addStore.message
      : null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} testID="dashboard">
      <Text style={styles.title}>Accueil</Text>

      {/* Req. 19.7 : aucun rôle reconnu ⇒ aucune action métier + message FR. */}
      {view.emptyMessage !== null ? (
        <Text style={styles.emptyMessage} accessibilityRole="alert" testID="dashboard-empty">
          {view.emptyMessage}
        </Text>
      ) : null}

      {/* Actions primaires dérivées du/des rôle(s) (Req. 19.1-19.4, 19.8). */}
      {view.primaryActions.length > 0 ? (
        <View style={styles.grid} testID="dashboard-actions">
          {view.primaryActions.map((action: DashboardAction) => (
            <Pressable
              key={action.id}
              style={styles.actionTile}
              onPress={() => onActionPress?.(action.id)}
              accessibilityRole="button"
              accessibilityLabel={action.labelFr}
              testID={`dashboard-action-${action.id}`}
            >
              <Text style={styles.actionLabel}>{action.labelFr}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* Req. 19.9 : ajout de magasin bloqué par le gating ⇒ message « limite atteinte ». */}
      {addStoreBlockedMessage !== null ? (
        <Text style={styles.gatingMessage} accessibilityRole="alert" testID="dashboard-add-store-blocked">
          {addStoreBlockedMessage}
        </Text>
      ) : null}

      {/* Menu_Plus : fonctions secondaires (RBAC + gating — Req. 19.5, 19.6). */}
      {view.menuPlus.length > 0 ? (
        <View style={styles.menuPlus} testID="dashboard-menu-plus">
          <Text style={styles.menuTitle}>Plus</Text>
          {view.menuPlus.map((entry: MenuPlusEntry) => (
            <Pressable
              key={entry.function}
              style={styles.menuItem}
              onPress={() => onMenuPress?.(entry)}
              accessibilityRole="button"
              accessibilityLabel={entry.labelFr}
              testID={`dashboard-menu-${entry.function}`}
            >
              <Text style={styles.menuItemLabel}>{entry.labelFr}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.color.bg,
  },
  content: {
    padding: theme.space.lg,
    gap: theme.space.md,
  },
  title: {
    color: theme.color.primary,
    fontSize: theme.font.title,
    fontWeight: '700',
  },
  emptyMessage: {
    color: theme.color.text,
    fontSize: theme.font.body,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.space.md,
  },
  actionTile: {
    minWidth: 140,
    minHeight: theme.touch,
    flexGrow: 1,
    flexBasis: '45%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: theme.space.lg,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    ...theme.elevation.low,
  },
  actionLabel: {
    color: theme.color.text,
    fontSize: theme.font.subtitle,
    fontWeight: '600',
    textAlign: 'center',
  },
  gatingMessage: {
    color: theme.color.danger,
    fontSize: theme.font.body,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.danger,
  },
  menuPlus: {
    gap: theme.space.sm,
    marginTop: theme.space.md,
  },
  menuTitle: {
    color: theme.color.muted,
    fontSize: theme.font.label,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  menuItem: {
    minHeight: theme.touch,
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  menuItemLabel: {
    color: theme.color.text,
    fontSize: theme.font.body,
  },
});
