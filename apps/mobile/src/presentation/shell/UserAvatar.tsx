/**
 * Avatar_Utilisateur — élément tactile adaptatif de l'En_Tete (présentation, sans I/O).
 *
 * L'action de l'avatar est **décidée** par le domaine pur
 * ({@link resolveAvatarAction} via {@link AvatarAction}) : un appui ouvre le
 * Selecteur_Magasin (Patron + ≥ 2 magasins — Req. 3.1) ou l'écran de profil
 * (autres cas — Req. 3.2, 3.5). Lorsque l'utilisateur n'a accès à aucun magasin,
 * l'action `profile` porte un message FR que l'avatar expose (Req. 3.8).
 *
 * Le composant ne fait aucune I/O : il **délègue** l'ouverture du
 * Selecteur_Magasin ou du profil aux callbacks injectés. Cible_Tactile ≥ 48 dp,
 * libellé d'accessibilité FR non vide (Req. 12.3, 12.5).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 3.1, 3.2, 3.5, 3.8
 */
import { StyleSheet, Pressable, Text, View } from 'react-native';
import type { AvatarAction } from '../../domain/shell';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

export interface UserAvatarProps {
  /** Action adaptative décidée par le domaine (`resolveAvatarAction`). */
  readonly action: AvatarAction;
  /** Initiales/court libellé affiché dans la pastille (par défaut « ? »). */
  readonly initials?: string;
  /** Ouvre le Selecteur_Magasin (action `store_selector` — Req. 3.1). */
  readonly onOpenStoreSelector?: () => void;
  /** Ouvre l'écran de profil (action `profile` — Req. 3.2, 3.5, 3.8). */
  readonly onOpenProfile?: () => void;
  readonly testID?: string;
}

export function UserAvatar(props: UserAvatarProps): React.JSX.Element {
  const { action, initials, onOpenStoreSelector, onOpenProfile } = props;

  const isStoreSelector = action.kind === 'store_selector';
  const noticeFr = action.kind === 'profile' ? action.noticeFr : null;

  const accessibilityLabel = isStoreSelector
    ? 'Changer de magasin actif'
    : 'Ouvrir mon profil';

  function handlePress(): void {
    if (isStoreSelector) {
      onOpenStoreSelector?.();
    } else {
      onOpenProfile?.();
    }
  }

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.avatar}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={props.testID ?? 'shell-user-avatar'}
      >
        <Text style={styles.initials}>{initials ?? '?'}</Text>
      </Pressable>
      {noticeFr !== null ? (
        <Text style={styles.notice} accessibilityRole="alert" testID="shell-avatar-notice">
          {noticeFr}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  avatar: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: MIN_TOUCH_TARGET / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.primary,
  },
  initials: {
    color: theme.color.onPrimary,
    fontSize: theme.font.body,
    fontWeight: theme.font.weight.bold,
  },
  notice: {
    color: theme.color.danger,
    fontSize: theme.font.caption,
    maxWidth: 120,
    textAlign: 'center',
    marginTop: theme.space.xs,
  },
});
