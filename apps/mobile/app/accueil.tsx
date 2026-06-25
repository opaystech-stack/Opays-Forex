import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { MapsShell } from '../src/presentation/shell/MapsShell';
import { resolveActiveStoreStartup } from '../src/presentation/shell/active-store-startup';
import { useSessionStore } from '../src/presentation/stores/session-store';
import { useShellStore } from '../src/presentation/stores/shell-store';
import { theme } from '../src/presentation/theme';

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
  const config = useShellStore((s) => s.config);
  const recompute = useShellStore((s) => s.recompute);

  // Résolution du Magasin_Actif au démarrage / changement de contexte (Req. 3.6, 3.9, 3.10).
  useEffect(() => {
    const accessibleStoreIds =
      context !== null && context.storeId.length > 0 ? [context.storeId] : [];
    const lastActiveStoreId = context?.storeId ?? null;
    const startup = resolveActiveStoreStartup(accessibleStoreIds, lastActiveStoreId);

    if (startup.kind === 'onboarding') {
      // Aucun magasin accessible ⇒ onboarding de création de magasin (Req. 3.10).
      router.replace('/onboarding');
    }
  }, [context, router]);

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
