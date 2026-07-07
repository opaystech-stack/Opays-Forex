import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { MapsShell } from '../src/presentation/shell/MapsShell';
import { resolveActiveStoreStartup } from '../src/presentation/shell/active-store-startup';
import { useSessionStore } from '../src/presentation/stores/session-store';
import { useShellStore } from '../src/presentation/stores/shell-store';
import { useOnboardingStore } from '../src/presentation/stores/onboarding-store';
import type { OnboardingData } from '../src/domain/onboarding';
import type { TenantContext } from '../src/data/repository';
import { theme } from '../src/presentation/theme';

/**
 * Dérive un `TenantContext` local à partir des données d'onboarding.
 *
 * En attendant le câblage complet de l'auth/OTP (qui établira la session côté serveur),
 * l'onboarding express crée une session **locale** offline-first : un Tenant et une première
 * Boutique déterministes, dérivés du numéro de téléphone (stable au sein de la session). Sans
 * cela, l'accueil ne disposerait d'aucun Magasin_Actif et renverrait en boucle à l'onboarding.
 */
function localTenantContext(data: OnboardingData): TenantContext {
  const slug = data.phoneNumber.replace(/[^0-9]/g, '') || 'local';
  return { tenantId: `tenant-${slug}`, storeId: `store-${slug}` };
}

/**
 * Écran d'accueil opérationnel (route `/accueil`) — monte la Coquille_Maps.
 *
 * Au démarrage, résout le Magasin_Actif à partir du `TenantContext` actif
 * (`useSessionStore`) via {@link resolveActiveStoreStartup} : restauration si
 * encore accessible (Req. 3.6), repli sinon (Req. 3.9), ou redirection vers
 * l'onboarding de création de magasin si aucun n'est accessible (Req. 3.10).
 * La configuration de coquille est (re)calculée par le domaine pur dès que le
 * Magasin_Actif change (Req. 11.1, 11.2), puis `MapsShell` est monté.
 *
 * Wrapper de route mince : aucune logique métier ni I/O directe ; la navigation
 * est branchée sur Expo Router et la configuration provient du domaine.
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 1.1, 3.3, 3.6, 3.9, 3.10, 11.1, 11.2, 17.1
 */
export default function AccueilScreen(): React.JSX.Element {
  const router = useRouter();
  const context = useSessionStore((s) => s.context);
  const setContext = useSessionStore((s) => s.setContext);
  const config = useShellStore((s) => s.config);
  const recompute = useShellStore((s) => s.recompute);
  const onboardingCompleted = useOnboardingStore((s) => s.completed);
  const onboardingData = useOnboardingStore((s) => s.data);

  // Résolution du Magasin_Actif au démarrage / changement de contexte (Req. 3.6, 3.9, 3.10).
  useEffect(() => {
    // Aucune session active : établir une session locale si l'onboarding est complété,
    // sinon (re)diriger vers l'onboarding. C'est ce qui évite la boucle de retour à l'étape 1.
    if (context === null) {
      if (onboardingCompleted && onboardingData !== null) {
        setContext(localTenantContext(onboardingData));
        return;
      }
      router.replace('/onboarding');
      return;
    }

    const accessibleStoreIds = context.storeId.length > 0 ? [context.storeId] : [];
    const startup = resolveActiveStoreStartup(accessibleStoreIds, context.storeId);

    if (startup.kind === 'onboarding') {
      // Aucun magasin accessible ⇒ onboarding de création de magasin (Req. 3.10).
      router.replace('/onboarding');
    }
  }, [context, onboardingCompleted, onboardingData, setContext, router]);

  // Recalcul de la configuration de coquille au changement de Magasin_Actif (Req. 11.1, 11.2).
  useEffect(() => {
    recompute({
      roles: [],
      accessibleStoreCount: context !== null && context.storeId.length > 0 ? 1 : 0,
    });
  }, [context, recompute]);

  return (
    <SafeAreaView style={styles.safe}>
      <MapsShell
        config={config}
        currentRoute="/accueil"
        onRoleNavigate={(route) => router.push(route as never)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.color.bg,
  },
});
