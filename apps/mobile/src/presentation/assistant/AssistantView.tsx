/**
 * Écran de requête IA (RAG) — barre de recherche et micro UNIQUES (Req. 16).
 *
 * Composant **présentationnel** : il reçoit le `SemanticQueryClient` et le `TenantContext` actif,
 * et ne connaît ni le routeur ni le câblage réseau (testable avec un client simulé).
 *
 * Garanties d'interface (Req. 16) :
 *   - 16.1 : EXACTEMENT une barre de recherche + un micro unique.
 *   - 16.2 : AUCUN sélecteur de source (onglet/menu/filtre) — il n'en existe pas dans cet écran.
 *   - 16.3 : la soumission délègue le choix de la source au backend (via le client).
 *   - 16.4 : une **liste continue unique** de résultats, sans séparateur ni libellé de source.
 *   - 16.5 : un indicateur de statut (« Recherche… ») s'affiche pendant la requête.
 *   - 16.6 : sur erreur, message FR + bouton « Réessayer » réutilisant la requête sans ressaisie.
 *   - 16.7 : l'isolation tenant+magasin est appliquée par le client (contexte fourni ici).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7
 */
import { useCallback } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SemanticQueryClient, RagResult } from '../../data/semantic-query-client';
import type { TenantContext } from '../../data/repository';
import { useAiQueryStore } from '../stores/ai-query-store';
import { MicButton } from '../components/MicButton';
import { PrimaryButton } from '../components/PrimaryButton';
import { theme } from '../theme';

export interface AssistantViewProps {
  /** Client de requête sémantique (source déléguée au backend — Req. 16.3). */
  readonly client: SemanticQueryClient;
  /** Contexte d'isolation actif (tenant + magasin — Req. 16.7). */
  readonly context: TenantContext;
  /** Déclencheur de capture vocale (Voice_Gatekeeper, tâche 24). Optionnel ici. */
  readonly onMicPress?: () => void;
}

export function AssistantView(props: AssistantViewProps): React.JSX.Element {
  const query = useAiQueryStore((s) => s.query);
  const status = useAiQueryStore((s) => s.status);
  const results = useAiQueryStore((s) => s.results);
  const errorMessage = useAiQueryStore((s) => s.errorMessage);
  const hasSearched = useAiQueryStore((s) => s.hasSearched);
  const setQuery = useAiQueryStore((s) => s.setQuery);
  const submit = useAiQueryStore((s) => s.submit);

  const { client, context, onMicPress } = props;

  const handleSubmit = useCallback((): void => {
    void submit(client, context);
  }, [submit, client, context]);

  const handleMic = useCallback((): void => {
    onMicPress?.();
  }, [onMicPress]);

  const isLoading = status === 'loading';

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Assistant</Text>
      <Text style={styles.hint}>
        Posez votre question. OpaysBiz choisit la meilleure source pour vous répondre.
      </Text>

      {/* Barre de recherche UNIQUE (Req. 16.1) — aucun sélecteur de source (Req. 16.2). */}
      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={handleSubmit}
          placeholder="Posez une question…"
          placeholderTextColor={theme.color.muted}
          accessibilityLabel="Barre de recherche de l'assistant"
          testID="ai-search-bar"
          returnKeyType="search"
          editable={!isLoading}
        />
      </View>

      {/* Micro UNIQUE (Req. 16.1). */}
      <MicButton onPress={handleMic} disabled={isLoading} testID="ai-mic-button" />

      <PrimaryButton title="Rechercher" onPress={handleSubmit} testID="ai-search-submit" />

      {/* Indicateur de statut < 10 s (Req. 16.5). */}
      {isLoading ? (
        <View style={styles.statusRow} testID="ai-status-loading">
          <ActivityIndicator color={theme.color.accent} />
          <Text style={styles.statusText}>Recherche…</Text>
        </View>
      ) : null}

      {/* Message d'erreur + réessai sans ressaisie (Req. 16.6). */}
      {status === 'error' && errorMessage !== null ? (
        <View style={styles.errorBox} testID="ai-error">
          <Text style={styles.errorText} accessibilityRole="alert">
            {errorMessage}
          </Text>
          <PrimaryButton title="Réessayer" onPress={handleSubmit} testID="ai-retry" />
        </View>
      ) : null}

      {/* Liste continue UNIQUE des résultats (Req. 16.4) — sans séparateur ni libellé de source. */}
      <FlatList
        style={styles.list}
        data={results}
        keyExtractor={(item: RagResult) => item.id}
        testID="ai-results"
        renderItem={({ item }) => (
          <View style={styles.resultItem}>
            <Text style={styles.resultTitle}>{item.title}</Text>
            <Text style={styles.resultSnippet}>{item.snippet}</Text>
          </View>
        )}
        ListEmptyComponent={
          status === 'success' && hasSearched ? (
            <Text style={styles.empty} testID="ai-empty">
              Aucun résultat pour cette question.
            </Text>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: theme.space.lg,
    gap: theme.space.sm,
    backgroundColor: theme.color.bg,
  },
  title: {
    color: theme.color.primary,
    fontSize: theme.font.title,
    fontWeight: '700',
  },
  hint: {
    color: theme.color.muted,
    fontSize: theme.font.body,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    minHeight: theme.touch,
    borderWidth: 1,
    borderColor: theme.color.muted,
    borderRadius: theme.radius,
    paddingHorizontal: theme.space.md,
    fontSize: theme.font.body,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
  },
  statusText: {
    color: theme.color.text,
    fontSize: theme.font.body,
  },
  errorBox: {
    gap: theme.space.sm,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.danger,
  },
  errorText: {
    color: theme.color.danger,
    fontSize: theme.font.body,
  },
  list: {
    flex: 1,
    marginTop: theme.space.sm,
  },
  resultItem: {
    paddingVertical: theme.space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.muted,
  },
  resultTitle: {
    color: theme.color.text,
    fontSize: theme.font.subtitle,
    fontWeight: '600',
  },
  resultSnippet: {
    color: theme.color.muted,
    fontSize: theme.font.body,
  },
  empty: {
    color: theme.color.muted,
    fontSize: theme.font.body,
    textAlign: 'center',
    marginTop: theme.space.lg,
  },
});
