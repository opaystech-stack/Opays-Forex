/**
 * Selecteur_Magasin — surface de choix du Magasin_Actif (présentation, sans I/O).
 *
 * Présente **uniquement** les magasins du tenant accessibles à l'utilisateur
 * selon le RBAC (la liste filtrée est fournie par l'appelant, Req. 3.4) et
 * indique visuellement le Magasin_Actif courant (Req. 3.4). La sélection délègue
 * le changement effectif de Magasin_Actif à `ActiveStoreService` via le callback
 * `onSelect` (aucune I/O ici — Req. 3.3). Fonctionne hors-ligne : aucun message
 * « connexion requise » (Req. 3.7).
 *
 * Chaque entrée expose une Cible_Tactile ≥ 48 dp (Req. 12.3).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 3.3, 3.4, 3.7
 */
import { Modal, Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

/** Option de magasin présentée par le Selecteur_Magasin (déjà filtrée RBAC). */
export interface StoreOption {
  readonly id: string;
  readonly name: string;
}

export interface StoreSelectorProps {
  /** Visibilité de la surface (modale). */
  readonly visible: boolean;
  /** Magasins accessibles selon le RBAC (déjà filtrés par l'appelant — Req. 3.4). */
  readonly stores: readonly StoreOption[];
  /** Identifiant du Magasin_Actif courant (marqué visuellement — Req. 3.4). */
  readonly activeStoreId: string | null;
  /** Sélection d'un magasin : délègue le changement à `ActiveStoreService` (Req. 3.3). */
  readonly onSelect: (storeId: string) => void;
  /** Fermeture de la surface sans changer de magasin. */
  readonly onClose: () => void;
  readonly testID?: string;
}

export function StoreSelector(props: StoreSelectorProps): React.JSX.Element {
  const { visible, stores, activeStoreId, onSelect, onClose } = props;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      testID={props.testID ?? 'shell-store-selector'}
    >
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fermer le sélecteur de magasin">
        <Pressable style={styles.sheet} onPress={() => undefined} accessibilityLabel="Sélecteur de magasin">
          <Text style={styles.title}>Choisir un magasin</Text>
          {stores.map((store) => {
            const isActive = store.id === activeStoreId;
            return (
              <Pressable
                key={store.id}
                style={[styles.item, isActive ? styles.itemActive : null]}
                onPress={() => onSelect(store.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={
                  isActive ? `${store.name} (magasin actif)` : store.name
                }
                testID={`shell-store-option-${store.id}`}
              >
                <Text style={styles.itemLabel}>{store.name}</Text>
                {isActive ? <Text style={styles.activeMark}>✓</Text> : null}
              </Pressable>
            );
          })}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: theme.color.overlay,
    justifyContent: 'center',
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
  item: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.bg,
  },
  itemActive: {
    borderWidth: 1,
    borderColor: theme.color.accent,
  },
  itemLabel: {
    color: theme.color.text,
    fontSize: theme.font.body,
  },
  activeMark: {
    color: theme.color.accent,
    fontSize: theme.font.subtitle,
    fontWeight: theme.font.weight.bold,
  },
});
