/**
 * Bouton_WhatsApp — bouton d'action flottant de partage (présentation, sans I/O).
 *
 * FAB vert ancré en bas à droite, au-dessus de la Barre_Navigation, avec une
 * marge ≥ 16 dp et une position fixe (Req. 5.1). L'appui **délègue** le partage
 * (reçu affiché ou lien) à `InvoiceSharingService`/`WhatsAppProvider` via le
 * callback injecté `onShare` (Req. 5.2, 5.3, 5.7) ; ce composant ne fait aucune
 * I/O et ne connaît aucun fournisseur concret. Le comportement hors-ligne
 * (mise en File_Sync + confirmation, Req. 5.5) et la gestion d'échec sans perte
 * (Req. 5.6) relèvent du service injecté et de l'appelant.
 *
 * La couleur verte est dérivée du jeton de charte `theme.color.success` (aucune
 * couleur hors palette). Cible_Tactile ≥ 48 dp (Req. 5.4).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7
 */
import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

export interface WhatsAppFabProps {
  /** Déclenche le partage WhatsApp (délégué au service injecté — Req. 5.2, 5.3, 5.7). */
  readonly onShare?: () => void;
  readonly testID?: string;
}

export function WhatsAppFab(props: WhatsAppFabProps): React.JSX.Element {
  return (
    <Pressable
      style={styles.fab}
      onPress={props.onShare}
      accessibilityRole="button"
      accessibilityLabel="Partager via WhatsApp"
      testID={props.testID ?? 'shell-whatsapp-fab'}
    >
      <Text style={styles.glyph}>WA</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: MIN_TOUCH_TARGET / 2,
    alignItems: 'center',
    justifyContent: 'center',
    // Vert dérivé du jeton de charte (aucune couleur hors palette).
    backgroundColor: theme.color.success,
    ...theme.elevation.medium,
  },
  glyph: {
    color: theme.color.onAccent,
    fontSize: theme.font.body,
    fontWeight: theme.font.weight.bold,
  },
});
