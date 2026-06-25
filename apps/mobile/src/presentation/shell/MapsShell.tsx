/**
 * MapsShell — conteneur de la Coquille_Maps (présentation, sans I/O ni métier).
 *
 * Monte **en permanence les six Region** (En_Tete, Liste_Chips, Bouton_WhatsApp,
 * Snackbar_Contextuelle, Tiroir_Inferieur, Barre_Navigation) en réservant
 * l'emplacement de chacune afin d'éviter tout saut de mise en page / CLS
 * (Req. 1.1, 1.2). Une Region inactive (Snackbar sans notification, Liste_Chips
 * sans Chip) **reste montée** mais avec hauteur 0 et opacité 0 (géré par la
 * Region elle-même — Req. 1.2).
 *
 * Ancrage sans chevauchement (Req. 1.3, 1.5) : En_Tete en haut, Liste_Chips
 * immédiatement sous l'En_Tete, Barre_Navigation en bas, Bouton_WhatsApp en bas à
 * droite au-dessus de la Barre_Navigation. Z-order (Req. 1.4) : Snackbar (40)
 * strictement au-dessus du Tiroir_Inferieur (30), lui-même au-dessus du
 * Bouton_WhatsApp (20) et de la Barre_Navigation (10). Tous les styles dérivent
 * des Jetons_Design via `theme` (Req. 12.6). Aucune logique métier ni I/O : la
 * configuration provient du domaine pur et les actions sont déléguées (Req. 1.6).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 11.4, 12.6
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  deriveShellConfig,
  type ChipDescriptor,
  type ShellConfig,
} from '../../domain/shell';
import type { Role } from '../../domain/rbac';
import type { Tier } from '../../domain/gating';
import type { ShellMenuEntry, ShellMenuSelection } from '../../domain/shell-menu';
import { theme } from '../theme';
import { REGION_META } from './region-ids';
import { Header } from './Header';
import { ChipsList } from './ChipsList';
import { WhatsAppFab } from './WhatsAppFab';
import { ContextualSnackbar } from './ContextualSnackbar';
import { BottomSheet } from './BottomSheet';
import { NavBar } from './NavBar';
import { StoreSelector, type StoreOption } from './StoreSelector';

export interface MapsShellProps {
  /** Configuration adaptative dérivée (ou `null` ⇒ configuration par défaut indéterminée). */
  readonly config: ShellConfig | null;
  /** Rôles RBAC pour le magasin actif (Menu_Plus). */
  readonly roles?: readonly Role[];
  /** Palier d'abonnement effectif (gating du Menu_Plus). */
  readonly tier?: Tier;
  /** Route active courante (no-op de navigation du Bouton_Role si déjà active). */
  readonly currentRoute?: string;
  /** Initiales affichées dans l'Avatar_Utilisateur. */
  readonly avatarInitials?: string;
  /** Magasins accessibles (déjà filtrés RBAC) pour le Selecteur_Magasin. */
  readonly stores?: readonly StoreOption[];
  /** Magasin_Actif courant (marqué dans le Selecteur_Magasin). */
  readonly activeStoreId?: string | null;
  /** Sélection d'un magasin (délègue à `ActiveStoreService`). */
  readonly onSelectStore?: (storeId: string) => void;
  /** Ouverture de l'écran de profil (avatar `profile`). */
  readonly onOpenProfile?: () => void;
  /** Requête validée à router vers le `SemanticQueryClient` injecté. */
  readonly onSubmitQuery?: (query: string) => void;
  /** Appui sur un Chip. */
  readonly onChipPress?: (chip: ChipDescriptor) => void;
  /** Déclenche le partage WhatsApp (service injecté). */
  readonly onWhatsAppShare?: () => void;
  /** Navigation Expo Router du Bouton_Role. */
  readonly onRoleNavigate?: (route: string) => void;
  /** Appui sur le Bouton_Micro (Gatekeeper_Vocal). */
  readonly onMicPress?: () => void;
  /** Indicateur d'écoute micro en cours. */
  readonly micListening?: boolean;
  /** Sélection d'une entrée du Menu_Plus. */
  readonly onMenuSelect?: (entry: ShellMenuEntry, selection: ShellMenuSelection) => void;
  /** Repli animations réduites du Tiroir_Inferieur (< 58 fps — Req. 14.4). */
  readonly reducedAnimations?: boolean;
  /** Contenu principal (carte / écran) inséré dans la zone centrale. */
  readonly children?: React.ReactNode;
}

export function MapsShell(props: MapsShellProps): React.JSX.Element {
  // Configuration par défaut (indéterminée) si aucune n'est fournie (Req. 11.4) :
  // aucune Region n'est laissée sans contenu, l'avatar et le Bouton_Role restent
  // renseignés (le Bouton_Role est alors désactivé).
  const cfg = props.config ?? deriveShellConfig({ roles: [], accessibleStoreCount: 0 });
  const roles = props.roles ?? [];
  const tier = props.tier ?? 'free';

  const [storeSelectorVisible, setStoreSelectorVisible] = useState(false);

  return (
    <View style={styles.root} testID="shell-root">
      {/* Region En_Tete — ancrée en haut (Req. 1.3). */}
      <View
        style={styles.header}
        accessibilityLabel={REGION_META.header.accessibilityLabelFr}
        testID={REGION_META.header.testID}
      >
        <Header
          avatarAction={cfg.avatarAction}
          avatarInitials={props.avatarInitials}
          onSubmitQuery={props.onSubmitQuery}
          onOpenStoreSelector={() => setStoreSelectorVisible(true)}
          onOpenProfile={props.onOpenProfile}
        />
        {cfg.resolution === 'indeterminate' ? (
          <Text style={styles.indeterminate} testID="shell-role-indeterminate">
            Rôle indéterminé
          </Text>
        ) : null}
      </View>

      {/* Region Liste_Chips — immédiatement sous l'En_Tete (Req. 1.3). */}
      <View
        accessibilityLabel={REGION_META.chips.accessibilityLabelFr}
        testID={REGION_META.chips.testID}
      >
        <ChipsList chips={cfg.chips} onChipPress={props.onChipPress} />
      </View>

      {/* Zone centrale (carte / contenu d'écran). */}
      <View style={styles.content}>{props.children}</View>

      {/* Region Barre_Navigation — ancrée en bas (Req. 1.3). */}
      <View
        style={styles.navBar}
        accessibilityLabel={REGION_META.nav_bar.accessibilityLabelFr}
        testID={REGION_META.nav_bar.testID}
      >
        <NavBar
          roleButton={cfg.roleButton}
          currentRoute={props.currentRoute}
          onRoleNavigate={props.onRoleNavigate}
          onMicPress={props.onMicPress}
          micListening={props.micListening}
          roles={roles}
          tier={tier}
          onMenuSelect={props.onMenuSelect}
        />
      </View>

      {/* Region Bouton_WhatsApp — bas-droite au-dessus de la Barre_Navigation (z 20). */}
      <View
        style={styles.fab}
        pointerEvents="box-none"
        accessibilityLabel={REGION_META.whatsapp_fab.accessibilityLabelFr}
        testID={REGION_META.whatsapp_fab.testID}
      >
        <WhatsAppFab onShare={props.onWhatsAppShare} />
      </View>

      {/* Region Tiroir_Inferieur — overlay bas (z 30). */}
      <View
        style={styles.bottomSheet}
        pointerEvents="box-none"
        accessibilityLabel={REGION_META.bottom_sheet.accessibilityLabelFr}
        testID={REGION_META.bottom_sheet.testID}
      >
        <BottomSheet reducedAnimations={props.reducedAnimations} />
      </View>

      {/* Region Snackbar_Contextuelle — strictement au-dessus du Tiroir (z 40, Req. 1.4). */}
      <View
        style={styles.snackbar}
        pointerEvents="box-none"
        accessibilityLabel={REGION_META.snackbar.accessibilityLabelFr}
        testID={REGION_META.snackbar.testID}
      >
        <ContextualSnackbar />
      </View>

      {/* Surface du Selecteur_Magasin (ouverte depuis l'Avatar_Utilisateur). */}
      <StoreSelector
        visible={storeSelectorVisible}
        stores={props.stores ?? []}
        activeStoreId={props.activeStoreId ?? null}
        onSelect={(storeId) => {
          setStoreSelectorVisible(false);
          props.onSelectStore?.(storeId);
        }}
        onClose={() => setStoreSelectorVisible(false)}
      />
    </View>
  );
}

/** Indices z relatifs des Region (Req. 1.4). */
const Z = {
  anchored: 10,
  fab: 20,
  bottomSheet: 30,
  snackbar: 40,
} as const;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.color.bg,
  },
  header: {
    zIndex: Z.anchored,
  },
  content: {
    flex: 1,
  },
  navBar: {
    zIndex: Z.anchored,
  },
  fab: {
    position: 'absolute',
    right: theme.space.md, // marge ≥ 16 dp (Req. 5.1).
    bottom: theme.space.xxl + theme.space.md,
    zIndex: Z.fab,
  },
  bottomSheet: {
    ...StyleSheet.absoluteFill,
    zIndex: Z.bottomSheet,
  },
  snackbar: {
    position: 'absolute',
    left: theme.space.md,
    right: theme.space.md,
    bottom: theme.space.xxl + theme.space.xl,
    zIndex: Z.snackbar, // strictement > Tiroir_Inferieur (Req. 1.4).
  },
  indeterminate: {
    color: theme.color.muted,
    fontSize: theme.font.caption,
    paddingHorizontal: theme.space.md,
    paddingBottom: theme.space.xs,
  },
});
