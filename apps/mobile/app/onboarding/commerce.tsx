import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { CommerceStep } from '../../src/presentation/onboarding/CommerceStep';
import { theme } from '../../src/presentation/theme';

/**
 * Onboarding — Écran 2/2 (route `/onboarding/commerce`).
 *
 * À la complétion de l'onboarding (Req. 6.1), on présente l'étape optionnelle d'enrichissement de
 * la Base_Connaissances (Req. 6.4), distincte de l'onboarding initial. Feature: mobile-expo-rewrite.
 */
export default function OnboardingCommerceScreen(): React.JSX.Element {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe}>
      <CommerceStep onComplete={() => router.replace('/base-connaissances')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.color.bg,
  },
});
