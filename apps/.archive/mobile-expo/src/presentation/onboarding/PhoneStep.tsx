/**
 * Onboarding — Écran 1/2 : numéro de téléphone (vérifié par OTP en amont).
 *
 * Champ obligatoire n°1 (Req. 6.2). Le numéro est réputé vérifié via le flux OTP (tâche 9.1) ;
 * cet écran le confirme et le conserve dans le store. 100 % des libellés sont en français
 * (Req. 6.6).
 *
 * Composant **présentationnel** : il reçoit `onNext` et ne connaît pas le routeur, ce qui le rend
 * directement testable.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 6.2, 6.3, 6.6
 */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ONBOARDING_FIELD_LABELS_FR } from '../../domain/onboarding';
import { useOnboardingStore } from '../stores/onboarding-store';
import { TextField } from '../components/TextField';
import { PrimaryButton } from '../components/PrimaryButton';
import { theme } from '../theme';

export interface PhoneStepProps {
  readonly onNext: () => void;
}

export function PhoneStep({ onNext }: PhoneStepProps): React.JSX.Element {
  const phoneNumber = useOnboardingStore((s) => s.phoneNumber);
  const setPhone = useOnboardingStore((s) => s.setPhone);
  const errors = useOnboardingStore((s) => s.errors);
  const phoneError = errors.find((e) => e.field === 'phoneNumber');

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.step}>Étape 1 sur 2</Text>
      <Text style={styles.title}>Bienvenue sur OpaysBiz</Text>
      <Text style={styles.subtitle}>
        Confirmez votre numéro de téléphone pour démarrer en quelques secondes.
      </Text>

      <TextField
        label={ONBOARDING_FIELD_LABELS_FR.phoneNumber}
        value={phoneNumber}
        onChangeText={(text) => setPhone(text)}
        placeholder="+243 000 000 000"
        keyboardType="phone-pad"
        errorMessage={phoneError?.message}
        testID="onboarding-phone"
      />

      <View style={styles.spacer} />
      <PrimaryButton title="Continuer" onPress={onNext} testID="onboarding-phone-next" />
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
  spacer: {
    height: theme.space.md,
  },
});
