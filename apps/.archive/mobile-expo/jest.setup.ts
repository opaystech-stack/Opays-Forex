// Jest setup — exécuté après l'environnement de test, avant chaque fichier de test.
//
// Outillage de test de l'App_Mobile (Req. 2.8, 2.9, 2.10) :
//   - Jest (preset `jest-expo`) + React Native Testing Library : tests unitaires & composants.
//   - fast-check : tests basés sur les propriétés (PBT).
//
// Mode d'exécution : « run once » (Req. 2.8). Le script `npm test` exécute `jest --ci` :
// aucune surveillance (watch), la suite se termine et renvoie un code de sortie (Req. 2.9) —
// 0 si tous les tests réussissent, ≠ 0 si au moins un échoue.
//
// --- Convention des tests basés sur les propriétés (fast-check) ---------------------------
// (Voir design.md § Testing Strategy. À appliquer pour les vraies propriétés Property 1..59,
//  implémentées dans des tâches ultérieures — NE PAS les implémenter ici.)
//
//   1. Bibliothèque : fast-check (Req. 2.10). Ne jamais réimplémenter de moteur PBT.
//   2. Itérations : minimum 100 par test de propriété → fc.assert(prop, { numRuns: 100 }).
//   3. Une seule fonction de test par propriété de conception (Property 1 à 59).
//   4. Traçabilité : chaque test de propriété porte le commentaire :
//        // Feature: mobile-expo-rewrite, Property {numéro}: {texte de la propriété}
//   5. Cible : la couche `domain` (pure) est testée directement ; la couche `data` est testée
//      avec un LocalDatabase en mémoire et des providers réseau mockés.
// ------------------------------------------------------------------------------------------

// Matchers supplémentaires pour React Native Testing Library.
// (RNTL >= 12.4 fournit aussi des matchers intégrés ; @testing-library/jest-native est conservé
//  pour compatibilité, conformément à la pile de conception.)
import '@testing-library/jest-native/extend-expect';
