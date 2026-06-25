/**
 * Bouton micro unique de l'écran IA (Req. 16.1).
 *
 * L'écran de requête IA présente EXACTEMENT un micro (et une barre de recherche). Ce composant
 * matérialise ce micro unique. Le déclenchement de la capture vocale réelle (Voice_Gatekeeper)
 * relève de la tâche 24 ; ici on expose un point d'extension `onPress`.
 *
 * Stylé exclusivement à partir des Design_Tokens. La Cible_Tactile du Bouton_Micro vise ≥ 96 dp
 * (Req. 18.5, affinée en tâche 19).
 *
 * Feature: mobile-expo-rewrite
 */
import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '../theme';
import { MIC_TOUCH_TARGET, micTouchTargetStyle } from '../accessibility';

/**
 * Dimension minimale du Bouton_Micro (Req. 18.7), **dérivée de la source unique de
 * Design_Tokens** via les helpers d'accessibilité (`MIC_TOUCH_TARGET` = `theme.touchTarget.mic`) —
 * aucune valeur codée en dur (Req. 18.2). Garantie ≥ 96 dp × 96 dp.
 */
export const MIC_BUTTON_SIZE = MIC_TOUCH_TARGET;

const micShape = micTouchTargetStyle();

export interface MicButtonProps {
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly testID?: string;
}

export function MicButton(props: MicButtonProps): React.JSX.Element {
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      accessibilityLabel="Poser une question à la voix"
      testID={props.testID ?? 'ai-mic-button'}
      style={[styles.button, props.disabled ? styles.disabled : null]}
    >
      <Text style={styles.glyph}>🎤</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: micShape.width,
    height: micShape.height,
    borderRadius: micShape.borderRadius,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.accent,
    alignSelf: 'center',
  },
  disabled: {
    backgroundColor: theme.color.muted,
  },
  glyph: {
    fontSize: theme.font.title,
    color: theme.color.surface,
  },
});
