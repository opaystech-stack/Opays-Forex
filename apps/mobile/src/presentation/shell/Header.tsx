/**
 * En_Tete — barre supérieure : Barre_Recherche centrée + Avatar_Utilisateur à droite
 * (présentation, sans I/O).
 *
 * L'En_Tete dispose la {@link SearchBar} centrée et l'{@link UserAvatar} à sa
 * droite, **sans aucun sélecteur de source** de recherche (Req. 2.1, 2.2). Elle
 * ne contient aucune logique : elle relaie la requête validée et les actions de
 * l'avatar aux callbacks injectés.
 *
 * Styles dérivés des Jetons_Design via `theme` (Req. 12.6).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 2.1, 2.2, 3.1, 3.2
 */
import { StyleSheet, View } from 'react-native';
import type { AvatarAction } from '../../domain/shell';
import { theme } from '../theme';
import { SearchBar } from './SearchBar';
import { UserAvatar } from './UserAvatar';

export interface HeaderProps {
  /** Action adaptative de l'avatar décidée par le domaine. */
  readonly avatarAction: AvatarAction;
  /** Initiales affichées dans l'avatar. */
  readonly avatarInitials?: string;
  /** Requête validée à router vers le Routeur_Semantique (délégué par l'appelant). */
  readonly onSubmitQuery?: (query: string) => void;
  /** Ouvre le Selecteur_Magasin (avatar `store_selector`). */
  readonly onOpenStoreSelector?: () => void;
  /** Ouvre l'écran de profil (avatar `profile`). */
  readonly onOpenProfile?: () => void;
}

export function Header(props: HeaderProps): React.JSX.Element {
  return (
    <View style={styles.container}>
      <SearchBar onSubmitQuery={props.onSubmitQuery} />
      <UserAvatar
        action={props.avatarAction}
        initials={props.avatarInitials}
        onOpenStoreSelector={props.onOpenStoreSelector}
        onOpenProfile={props.onOpenProfile}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    backgroundColor: theme.color.bg,
  },
});
