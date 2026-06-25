/**
 * Tiroir_Inferieur — bottom sheet coulissant (`@gorhom/bottom-sheet`, présentation).
 *
 * Deux points d'ancrage : minimisé (8–15 % de la hauteur d'écran) et étendu
 * (≥ 80 %) — Req. 7.2, 7.3. La **décision** d'ancrage au glissement relève du
 * domaine pur ({@link resolveSnapPoint}) ; l'état courant est tenu par le
 * `useBottomSheetStore`. La poignée de glissement expose une Cible_Tactile
 * **≥ 48 dp × 48 dp** ({@link DRAG_HANDLE_MIN_DP}, Req. 7.4). Lorsque le micro
 * déclenche l'écoute, le store élève le tiroir à l'ancrage étendu (Req. 7.6).
 *
 * **Repli animations réduites** (Req. 14.4) : quand la cadence chute sous la
 * cible (moyenne < 58 fps), la prop `reducedAnimations` désactive les animations
 * (`overrideReduceMotion='always'`, `animateOnMount=false`) **en préservant
 * l'état d'affichage** (le point d'ancrage et la région active restent inchangés,
 * pilotés par le store). Si aucune donnée contextuelle n'est disponible, un
 * message FR l'indique et le tiroir reste minimisé (Req. 7.7).
 *
 * Aucune I/O ni logique métier : le contenu contextuel est fourni par le store.
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.6, 7.7, 14.4
 */
import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import GorhomBottomSheet, { BottomSheetView } from '@gorhom/bottom-sheet';
import type { ReduceMotion } from 'react-native-reanimated';
import { DRAG_HANDLE_MIN_DP, type SnapPoint } from '../../domain/bottom-sheet';
import { useBottomSheetStore } from '../stores/bottom-sheet-store';
import { theme } from '../theme';

/** Points d'ancrage exprimés en fractions de hauteur d'écran (Req. 7.2, 7.3). */
const SNAP_POINTS = ['12%', '85%'] as const;

/** Message FR affiché en l'absence de données contextuelles (Req. 7.7). */
export const NO_CONTEXT_DATA_MESSAGE_FR =
  "Aucune donnée contextuelle pour le moment.";

/** Correspondance ancrage ↔ index de `@gorhom/bottom-sheet`. */
function indexForSnap(snap: SnapPoint): number {
  return snap === 'expanded' ? 1 : 0;
}

function snapForIndex(index: number): SnapPoint {
  return index >= 1 ? 'expanded' : 'minimized';
}

export interface BottomSheetProps {
  /**
   * Repli **animations réduites** (Req. 14.4) : `true` lorsque la cadence moyenne
   * mesurée passe sous 58 fps. Désactive les animations sans changer l'état.
   */
  readonly reducedAnimations?: boolean;
  readonly testID?: string;
}

export function BottomSheet(props: BottomSheetProps): React.JSX.Element {
  const snap = useBottomSheetStore((s) => s.snap);
  const context = useBottomSheetStore((s) => s.context);
  const setSnap = useBottomSheetStore((s) => s.setSnap);

  const ref = useRef<React.ElementRef<typeof GorhomBottomSheet>>(null);

  // Reflète l'état du store (ex. élévation au déclenchement micro — Req. 7.6) vers
  // le composant natif, en préservant l'état d'affichage.
  useEffect(() => {
    ref.current?.snapToIndex(indexForSnap(snap));
  }, [snap]);

  const handleChange = useCallback(
    (index: number): void => {
      // Synchronise le store avec l'ancrage atteint (jamais en deçà de minimisé).
      if (index < 0) {
        return;
      }
      setSnap(snapForIndex(index));
    },
    [setSnap],
  );

  const reduced = props.reducedAnimations === true;

  return (
    <GorhomBottomSheet
      ref={ref}
      index={indexForSnap(snap)}
      snapPoints={SNAP_POINTS as unknown as string[]}
      onChange={handleChange}
      animateOnMount={!reduced}
      overrideReduceMotion={
        (reduced ? 'always' : 'system') as unknown as ReduceMotion
      }
      handleComponent={DragHandle}
      {...({ testID: props.testID ?? 'shell-bottom-sheet' } as { testID?: string })}
    >
      <BottomSheetView style={styles.content}>
        {context.kind === 'none' ? (
          <Text style={styles.emptyMessage} testID="shell-bottom-sheet-empty">
            {NO_CONTEXT_DATA_MESSAGE_FR}
          </Text>
        ) : (
          <Text style={styles.contextLabel} testID="shell-bottom-sheet-content">
            {labelForContext(context.kind)}
          </Text>
        )}
      </BottomSheetView>
    </GorhomBottomSheet>
  );
}

/** Libellé FR du contenu contextuel courant. */
function labelForContext(kind: 'cart' | 'product' | 'transcription'): string {
  switch (kind) {
    case 'cart':
      return 'Panier courant';
    case 'product':
      return 'Détail produit';
    case 'transcription':
      return 'Transcription en cours';
  }
}

/** Poignée de glissement visible, Cible_Tactile ≥ 48 dp × 48 dp (Req. 7.4). */
function DragHandle(): React.JSX.Element {
  return (
    <View
      style={styles.handleArea}
      accessibilityRole="adjustable"
      accessibilityLabel="Poignée du tiroir : glisser pour ouvrir ou fermer"
      testID="shell-bottom-sheet-handle"
    >
      <View style={styles.handleBar} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    padding: theme.space.lg,
  },
  emptyMessage: {
    color: theme.color.muted,
    fontSize: theme.font.body,
    textAlign: 'center',
  },
  contextLabel: {
    color: theme.color.text,
    fontSize: theme.font.subtitle,
    fontWeight: theme.font.weight.semibold,
  },
  handleArea: {
    // Cible_Tactile ≥ 48 dp × 48 dp (Req. 7.4).
    minHeight: DRAG_HANDLE_MIN_DP,
    minWidth: DRAG_HANDLE_MIN_DP,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.xl,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.color.muted,
  },
});
