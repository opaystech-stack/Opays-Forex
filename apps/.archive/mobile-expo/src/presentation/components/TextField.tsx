/**
 * Champ de saisie texte accessible, stylé exclusivement à partir des Design_Tokens.
 *
 * Affiche un libellé (français), le champ, et un message d'erreur français le cas échéant.
 * La Cible_Tactile respecte la hauteur minimale `theme.touch` (≥ 48 dp, Req. 18.6).
 *
 * Feature: mobile-expo-rewrite
 */
import { StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

export interface TextFieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly placeholder?: string;
  readonly errorMessage?: string;
  readonly keyboardType?: KeyboardTypeOptions;
  readonly autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  readonly testID?: string;
}

export function TextField(props: TextFieldProps): React.JSX.Element {
  const hasError = props.errorMessage !== undefined && props.errorMessage.length > 0;
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        style={[styles.input, hasError ? styles.inputError : null]}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={theme.color.muted}
        keyboardType={props.keyboardType}
        autoCapitalize={props.autoCapitalize}
        accessibilityLabel={props.label}
        testID={props.testID}
      />
      {hasError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {props.errorMessage}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: theme.space.xs,
    marginBottom: theme.space.md,
  },
  label: {
    color: theme.color.text,
    fontSize: theme.font.label,
    fontWeight: theme.font.weight.semibold,
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: theme.color.muted,
    borderRadius: theme.radius,
    paddingHorizontal: theme.space.md,
    fontSize: theme.font.body,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
  },
  inputError: {
    borderColor: theme.color.danger,
  },
  error: {
    color: theme.color.danger,
    fontSize: theme.font.caption,
  },
});
