/**
 * Liste_Chips — liste horizontale défilante de raccourcis adaptés au rôle
 * (présentation, sans I/O).
 *
 * Affiche les Chip fournis par le domaine ({@link ChipDescriptor} issus de
 * `chipsForRole`) dans une liste **horizontale défilante** (Req. 4.1), indique
 * visuellement le Chip sélectionné et applique le filtre via le callback injecté
 * (Req. 4.9). Au changement de rôle (la liste de Chip change), la sélection est
 * réinitialisée et le défilement repositionné sur le premier Chip (Req. 4.11).
 *
 * **Cas masqué** (Req. 4.12, outrepasse la garantie « ≥ 1 Chip » de 11.3) :
 * lorsque la liste est vide, la Liste_Chips est rendue avec une **hauteur de 0**
 * et une **opacité de 0**, **sans réserver d'espace vertical**. Chaque Chip
 * expose une Cible_Tactile ≥ 48 dp (Req. 4.10).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 4.1, 4.9, 4.10, 4.11, 4.12
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { ChipDescriptor } from '../../domain/shell';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

export interface ChipsListProps {
  /** Chip à présenter (déjà décidés par le domaine selon le Role_Connecte). */
  readonly chips: readonly ChipDescriptor[];
  /** Appui sur un Chip : applique le filtre/raccourci associé (délégué — Req. 4.9). */
  readonly onChipPress?: (chip: ChipDescriptor) => void;
  readonly testID?: string;
}

export function ChipsList(props: ChipsListProps): React.JSX.Element {
  const { chips, onChipPress } = props;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);

  // Au changement de rôle (la liste de Chip change), réinitialiser la sélection et
  // repositionner le défilement sur le premier Chip (Req. 4.11).
  const chipsKey = chips.map((c) => c.id).join('|');
  useEffect(() => {
    setSelectedId(null);
    scrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [chipsKey]);

  // Cas masqué : aucune Chip ⇒ hauteur 0, opacité 0, aucun espace réservé (Req. 4.12).
  if (chips.length === 0) {
    return <ScrollView ref={scrollRef} style={styles.hidden} testID={props.testID ?? 'shell-chips-list'} />;
  }

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.container}
      contentContainerStyle={styles.content}
      testID={props.testID ?? 'shell-chips-list'}
    >
      {chips.map((chip) => {
        const isSelected = chip.id === selectedId;
        return (
          <Pressable
            key={chip.id}
            style={[styles.chip, isSelected ? styles.chipSelected : null]}
            onPress={() => {
              setSelectedId(chip.id);
              onChipPress?.(chip);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={chip.labelFr}
            testID={`shell-chip-${chip.id}`}
          >
            <Text style={[styles.chipLabel, isSelected ? styles.chipLabelSelected : null]}>
              {chip.labelFr}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hidden: {
    height: 0,
    opacity: 0,
  },
  container: {
    backgroundColor: theme.color.bg,
  },
  content: {
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    gap: theme.space.sm,
    alignItems: 'center',
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.muted,
    marginRight: theme.space.sm,
  },
  chipSelected: {
    backgroundColor: theme.color.accent,
    borderColor: theme.color.accent,
  },
  chipLabel: {
    color: theme.color.text,
    fontSize: theme.font.body,
  },
  chipLabelSelected: {
    color: theme.color.onAccent,
    fontWeight: theme.font.weight.semibold,
  },
});
