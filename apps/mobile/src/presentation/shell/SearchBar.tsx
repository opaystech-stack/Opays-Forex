/**
 * Barre_Recherche — champ de recherche unique centré (présentation, sans I/O).
 *
 * La Barre_Recherche affiche un **unique** champ centré (texte indicatif
 * « Votre recherche ») **sans sélecteur de source** (Req. 2.1, 2.2). À la
 * validation, elle délègue la **décision** de routage au domaine pur
 * ({@link validateSearchQuery}) : une requête non vide (≥ 1 caractère après
 * `trim`) est transmise à l'appelant via `onSubmitQuery` (qui route vers le
 * Routeur_Semantique injecté — Req. 2.3) ; une requête vide ou composée
 * uniquement d'espaces n'est **pas** transmise et le texte saisi est **conservé**
 * (Req. 2.4).
 *
 * Le composant ne fait aucune I/O et n'affiche jamais de message « connexion
 * requise » : hors-ligne, la requête validée est routée vers le moteur local par
 * le Routeur_Semantique (Req. 2.6). La Cible_Tactile respecte ≥ 48 dp (Req. 2.5).
 *
 * Feature: mobile-maps-shell-ui
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6
 */
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { validateSearchQuery } from '../../domain/search';
import { theme } from '../theme';
import { MIN_TOUCH_TARGET } from '../accessibility';

/** Texte indicatif FR affiché tant que la Barre_Recherche est vide (Req. 2.1). */
export const SEARCH_PLACEHOLDER_FR = 'Votre recherche';

export interface SearchBarProps {
  /**
   * Appelée avec la requête **nettoyée** lorsqu'une requête valide est validée
   * (≥ 1 caractère après `trim`). C'est à l'appelant de router vers le
   * `SemanticQueryClient` injecté (Req. 2.3) ; ce composant ne fait aucune I/O.
   */
  readonly onSubmitQuery?: (query: string) => void;
  readonly testID?: string;
}

export function SearchBar(props: SearchBarProps): React.JSX.Element {
  const [text, setText] = useState('');

  function handleSubmit(): void {
    const validation = validateSearchQuery(text);
    if (!validation.valid) {
      // Requête vide/espaces : ne rien router, conserver le texte saisi (Req. 2.4).
      return;
    }
    props.onSubmitQuery?.(validation.query);
  }

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        onSubmitEditing={handleSubmit}
        placeholder={SEARCH_PLACEHOLDER_FR}
        placeholderTextColor={theme.color.muted}
        textAlign="center"
        returnKeyType="search"
        accessibilityLabel={SEARCH_PLACEHOLDER_FR}
        testID={props.testID ?? 'shell-search-bar'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: theme.color.muted,
    borderRadius: theme.radii.pill,
    paddingHorizontal: theme.space.md,
    fontSize: theme.font.body,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
    // Centrage horizontal du texte indicatif et de la saisie (Req. 2.1).
    textAlign: 'center',
  },
});
