import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { SafeAreaProvider } from 'react-native-safe-area-context';

/**
 * Layout racine de l'App_Mobile.
 *
 * Expo Router est l'UNIQUE source de définition des routes : toute la navigation
 * est dérivée de l'arborescence de fichiers sous `app/` (Req. 2.2). Aucune table
 * de routes impérative n'est définie ailleurs.
 *
 * Le `GestureHandlerRootView` et le `BottomSheetModalProvider` sont montés au
 * niveau racine afin que le Tiroir_Inferieur (`@gorhom/bottom-sheet`) reconnaisse
 * les gestes sur tout l'arbre de l'App_Mobile et puisse présenter des feuilles
 * modales depuis n'importe quelle Region de la Coquille_Maps (Req. 7.1, 16.3).
 */
export default function RootLayout(): React.JSX.Element {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <BottomSheetModalProvider>
          <StatusBar style="auto" />
          <Stack
            screenOptions={{
              headerShown: false,
            }}
          />
        </BottomSheetModalProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
