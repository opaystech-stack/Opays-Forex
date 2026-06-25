/**
 * Bouton principal accessible, stylé à partir des Design_Tokens.
 * Cible_Tactile ≥ 48 dp (Req. 18.6).
 *
 * Feature: mobile-expo-rewrite
 */
import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET, MIN_TOUCH_SPACING } from '../accessibility';

export interface PrimaryButtonProps {
  readonly title: string;
  readonly onPress: () => void;
  readonly variant?: 'primary' | 'secondary';
  readonly testID?: string;
}

export function PrimaryButton(props: PrimaryButtonProps): React.JSX.Element {
  const isSecondary = props.variant === 'secondary';
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.title}
      testID={props.testID}
      style={[styles.button, isSecondary ? styles.secondary : styles.primary]}
    >
      <Text style={[styles.text, isSecondary ? styles.secondaryText : styles.primaryText]}>
        {props.title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: theme.radius,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
    marginTop: MIN_TOUCH_SPACING,
  },
  primary: {
    backgroundColor: theme.color.accent,
  },
  secondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: theme.color.accent,
  },
  text: {
    fontSize: theme.font.body,
    fontWeight: theme.font.weight.bold,
  },
  primaryText: {
    color: theme.color.surface,
  },
  secondaryText: {
    color: theme.color.accent,
  },
});
