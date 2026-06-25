import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { PhoneStep } from '../../src/presentation/onboarding/PhoneStep';
import { theme } from '../../src/presentation/theme';

/**
 * Onboarding — Écran 1/2 (route `/onboarding`).
 *
 * Wrapper de route mince : câble la navigation Expo Router au composant présentationnel
 * `PhoneStep`. Feature: mobile-expo-rewrite (Req. 6.2).
 */
export default function OnboardingPhoneScreen(): React.JSX.Element {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe}>
      <PhoneStep onNext={() => router.push('/onboarding/commerce')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.color.bg,
  },
});
