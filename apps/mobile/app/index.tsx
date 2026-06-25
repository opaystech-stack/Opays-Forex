import { Redirect } from 'expo-router';
import { useOnboardingStore } from '../src/presentation/stores/onboarding-store';

/**
 * Porte d'entrée (route `/`), définie par fichier via Expo Router (Req. 2.2).
 *
 * Aiguille l'utilisateur :
 *   - vers l'onboarding express tant qu'il n'est pas complété (Req. 6.1, 6.2) ;
 *   - vers l'accueil opérationnel une fois l'onboarding complété.
 *
 * L'aiguillage est instantané (pas d'I/O ni d'appel réseau), conforme à l'objectif « accueil
 * opérationnel en moins de 3 secondes » (Req. 6.1).
 */
export default function IndexGate(): React.JSX.Element {
  const completed = useOnboardingStore((s) => s.completed);
  return <Redirect href={completed ? '/accueil' : '/onboarding'} />;
}
