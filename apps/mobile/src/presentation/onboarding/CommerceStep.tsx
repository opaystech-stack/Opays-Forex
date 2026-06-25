/**
 * Onboarding — Écran 2/2 : nom du commerce + devise.
 *
 * Champs obligatoires n°2 et n°3 (Req. 6.2). À la validation (`Terminer`) :
 *   - si tout est valide → onboarding complété (Req. 6.1) et `onComplete()` est appelé ;
 *   - sinon → les données saisies sont conservées et les champs fautifs sont nommés en français
 *     sous chaque champ (Req. 6.3, 6.6).
 *
 * Composant **présentationnel** : il reçoit `onComplete` et ne connaît pas le routeur.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 6.1, 6.2, 6.3, 6.6
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ONBOARDING_FIELD_LABELS_FR } from '../../domain/onboarding';
import { useOnboardingStore } from '../stores/onboarding-store';
import { TextField } from '../components/TextField';
import { PrimaryButton } from '../components/PrimaryButton';
import { theme } from '../theme';

export interface CommerceStepProps {
  readonly onComplete: () => void;
}

export function CommerceStep({ onComplete }: CommerceStepProps): React.JSX.Element {
  const commerceName = useOnboardingStore((s) => s.commerceName);
  const currency = useOnboardingStore((s) => s.currency);
  const setCommerceName = useOnboardingStore((s) => s.setCommerceName);
  const setCurrency = useOnboardingStore((s) => s.setCurrency);
  const submit = useOnboardingStore((s) => s.submit);
  const errors = useOnboardingStore((s) => s.errors);
  const commerceNameError = errors.find((e) => e.field === 'commerceName');
  const currencyError = errors.find((e) => e.field === 'currency');

  const handleFinish = (): void => {
    if (submit()) {
      onComplete();
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.step}>Étape 2 sur 2</Text>
      <Text style={styles.title}>Votre commerce</Text>
      <Text style={styles.subtitle}>
        Deux dernières informations et vous pourrez vendre tout de suite.
      </Text>

      <TextField
        label={ONBOARDING_FIELD_LABELS_FR.commerceName}
        value={commerceName}
        onChangeText={setCommerceName}
        placeholder="Ex. Boutique Mama Léa"
        autoCapitalize="words"
        errorMessage={commerceNameError?.message}
        testID="onboarding-commerce-name"
      />

      <TextField
        label={ONBOARDING_FIELD_LABELS_FR.currency}
        value={currency}
        onChangeText={(text) => setCurrency(text.toUpperCase())}
        placeholder="CDF"
        autoCapitalize="characters"
        errorMessage={currencyError?.message}
        testID="onboarding-currency"
      />

      <Text style={styles.hint}>
        Devise par défaut : CDF (Franc congolais). Modifiable à tout moment.
      </Text>

      <View style={styles.spacer} />
      <PrimaryButton title="Terminer" onPress={handleFinish} testID="onboarding-finish" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: theme.space.lg,
    gap: theme.space.xs,
  },
  step: {
    color: theme.color.accent,
    fontSize: theme.font.caption,
    fontWeight: '700',
  },
  title: {
    color: theme.color.primary,
    fontSize: theme.font.title,
    fontWeight: '700',
  },
  subtitle: {
    color: theme.color.muted,
    fontSize: theme.font.body,
    marginBottom: theme.space.lg,
  },
  hint: {
    color: theme.color.muted,
    fontSize: theme.font.caption,
  },
  spacer: {
    height: theme.space.md,
  },
});
