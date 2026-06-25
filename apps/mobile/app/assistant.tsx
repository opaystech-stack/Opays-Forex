import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FetchSemanticQueryTransport,
  HttpSemanticQueryClient,
  type SemanticQueryClient,
} from '../src/data';
import { AssistantView } from '../src/presentation/assistant/AssistantView';
import { useSessionStore } from '../src/presentation/stores/session-store';
import { theme } from '../src/presentation/theme';

/**
 * Écran de requête IA (route `/assistant`) — barre de recherche et micro UNIQUES (Req. 16.1).
 *
 * Câble le `SemanticQueryClient` par défaut (transport HTTP) et fournit le `TenantContext` actif
 * issu de la session. La source RAG est entièrement déléguée au backend (Req. 16.3).
 *
 * Feature: mobile-expo-rewrite
 */
export default function AssistantScreen(): React.JSX.Element {
  const context = useSessionStore((s) => s.context);

  const client = useMemo<SemanticQueryClient>(() => {
    const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:3000';
    return new HttpSemanticQueryClient(new FetchSemanticQueryTransport({ baseUrl }));
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      {context === null ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Connectez-vous et sélectionnez un magasin pour utiliser l'assistant.
          </Text>
        </View>
      ) : (
        <AssistantView client={client} context={context} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.color.bg,
  },
  notice: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.space.lg,
  },
  noticeText: {
    color: theme.color.muted,
    fontSize: theme.font.body,
    textAlign: 'center',
  },
});
