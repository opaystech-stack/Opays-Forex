/**
 * Enrichissement de la Base_Connaissances — étape OPTIONNELLE et NON BLOQUANTE.
 *
 * Présentée **après** l'onboarding initial, distincte de celui-ci (Req. 6.4). L'utilisateur peut :
 *   - « Plus tard » → différer l'enrichissement et atteindre l'accueil opérationnel **sans saisie
 *     supplémentaire** (Req. 6.5) ;
 *   - « Enrichir maintenant » → poursuivre vers l'accueil (l'enrichissement détaillé relève d'une
 *     fonctionnalité ultérieure ; il n'est jamais un prérequis de l'accueil).
 *
 * Composant **présentationnel** : il reçoit `onContinue` et ne connaît pas le routeur.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 6.4, 6.5, 6.6
 */
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useOnboardingStore } from '../stores/onboarding-store';
import { PrimaryButton } from '../components/PrimaryButton';
import { theme } from '../theme';

export interface BaseConnaissancesStepProps {
  readonly onContinue: () => void;
}

export function BaseConnaissancesStep({
  onContinue,
}: BaseConnaissancesStepProps): React.JSX.Element {
  const deferBaseConnaissances = useOnboardingStore((s) => s.deferBaseConnaissances);

  const handleLater = (): void => {
    deferBaseConnaissances();
    onContinue();
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.badge}>Optionnel</Text>
      <Text style={styles.title}>Enrichir votre Base de connaissances</Text>
      <Text style={styles.subtitle}>
        Ajoutez vos produits, fournisseurs et documents pour de meilleures réponses de
        l'assistant. Vous pouvez le faire maintenant ou plus tard, sans bloquer votre activité.
      </Text>

      <PrimaryButton
        title="Enrichir maintenant"
        onPress={onContinue}
        testID="base-connaissances-enrich"
      />
      <PrimaryButton
        title="Plus tard"
        variant="secondary"
        onPress={handleLater}
        testID="base-connaissances-later"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: theme.space.lg,
    gap: theme.space.sm,
  },
  badge: {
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
});
