import { Stack } from 'expo-router';

/**
 * Layout de l'onboarding express : au plus 2 écrans (Req. 6.2), sans en-tête de navigation
 * pour un parcours épuré réalisable en ~30 secondes.
 *
 * Feature: mobile-expo-rewrite
 */
export default function OnboardingLayout(): React.JSX.Element {
  return <Stack screenOptions={{ headerShown: false }} />;
}
