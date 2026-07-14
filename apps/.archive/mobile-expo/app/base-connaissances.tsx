import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { BaseConnaissancesStep } from '../src/presentation/onboarding/BaseConnaissancesStep';
import { theme } from '../src/presentation/theme';

/**
 * Étape optionnelle d'enrichissement de la Base_Connaissances (route `/base-connaissances`).
 *
 * Non bloquante : que l'utilisateur enrichisse ou diffère, il atteint l'accueil opérationnel
 * (Req. 6.4, 6.5). Feature: mobile-expo-rewrite.
 */
export default function BaseConnaissancesScreen(): React.JSX.Element {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe}>
      <BaseConnaissancesStep onContinue={() => router.replace('/accueil')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.color.bg,
  },
});
