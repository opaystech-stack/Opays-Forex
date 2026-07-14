# Rapport consolidé — Phase_Nettoyage `apps/mobile`

> Spec : `mobile-code-cleanup` · Tâche 15.2 (consolidation des Rapport_Lot)
> Refactoring **iso-fonctionnel** : aucun comportement métier ajouté, retiré ni modifié.
> Référence Requirements 9.1, 9.2, 9.5.

## Confirmation finale (rappel tâche 15.1)

- **Typecheck** : `npm run typecheck` → code de sortie **0** (zéro erreur).
- **Suite_Test** : `npm test` → **105 suites / 476 tests** au vert, **0 failed**, code de sortie **0**.
- État de référence (471/104) **préservé et dépassé** : +5 tests via les filets de sécurité PBT,
  jamais de test supprimé ni nouvellement ignoré (skip).
- **FinalConfirmation** émise.

> Note : l'Etat_Reference_Tests d'origine était 104 suites / 471 tests. L'ajout des property tests
> (Property 2 dans un nouveau fichier) porte l'état final à 105 suites / 476 tests — augmentation
> autorisée (le nombre de tests peut croître, jamais diminuer).

## Chronologie des Lot (ancres de rollback)

| Lot | Objectif | Commit |
|-----|----------|--------|
| Stabilisation (pré-baseline) | Correction de 8 erreurs typecheck + épinglage `@gorhom/bottom-sheet` `5.2.3` | `4b7d2b1` |
| Lot 1 | Filets de sécurité PBT (Property 1–3) | `5354e32` |
| Lot 2 | Suppression code mort résidus Spec_Anterieure | `103445c` |
| Lot 3 | Suppression exports morts résiduels (bottom-sheet) | `1c974f2` |
| Tokens couleurs (tâche 7) | 0 changement — déjà tokenisé | — |
| Tokens espacement/typo/rayon (tâche 8) | 0 changement — déjà tokenisé | — |
| Typage (tâche 10) | 0 changement — zéro `any` injustifié | — |
| Lot 4 | Journalisation des Catch_Silencieux | `a86aa51` |
| Dépendances (tâche 14) | 0 retrait — toutes requises | — |
| Final (tâche 15.1) | Portes finales + FinalConfirmation | — |

---

## Synthèse des six catégories (agrégat tous Lot)

| # | Catégorie | Compte |
|---|-----------|--------|
| 1 | Fichiers supprimés | **1** |
| 2 | Fichiers modifiés | **13** (+ 2 fichiers de test ajoutés) |
| 3 | Jetons unifiés | **0** |
| 4 | `any` éliminés | **0** |
| 5 | `catch` corrigés | **4** |
| 6 | Dépendances retirées | **0** |

---

## 1. Fichiers supprimés — compte : 1

- `apps/mobile/src/domain/product.ts` — module de domaine résiduel de `mobile-expo-rewrite`,
  référencé par aucun module de production, aucun test, aucun écran monté (Lot 2, `103445c`).

## 2. Fichiers modifiés — compte : 13 (+ 2 fichiers de test ajoutés)

**Lot stabilisation (`4b7d2b1`) — correction de 8 erreurs typecheck, sans changement de comportement :**
- `apps/mobile/src/domain/notification.ts`
- `apps/mobile/src/presentation/shell/BottomSheet.tsx`
- `apps/mobile/src/presentation/shell/MapsShell.tsx`
- `apps/mobile/src/presentation/shell/MorePlusMenu.tsx`
- `apps/mobile/src/presentation/shell/StoreSelector.tsx`
- 3 fichiers de test du shell (alignement de types des tests sur les composants corrigés)
- `apps/mobile/package.json` — épinglage exact de `@gorhom/bottom-sheet` à `5.2.3` (Dependance_Protegee)

**Lot 1 — filets de sécurité PBT (`5354e32`) :**
- `apps/mobile/src/domain/money.property.test.ts` — complété (Property 1)
- *(ajouté)* `apps/mobile/src/domain/money-arithmetic.property.node.test.ts` — nouveau fichier (Property 2)
- *(ajouté)* `apps/mobile/src/presentation/token-resolver.node.test.ts` — nouveau fichier (Property 3)

**Lot 2 — suppression code mort Spec_Anterieure (`103445c`) :**
- `apps/mobile/src/domain/multi-store.ts` — retrait de l'export mort `AddStoreDenialReason`
- `apps/mobile/src/presentation/theme.ts` — retrait de l'export mort `Theme`
- `apps/mobile/src/presentation/components/MicButton.tsx` — retrait de `MIC_BUTTON_SIZE`
  et de l'import inutilisé `MIC_TOUCH_TARGET`

**Lot 3 — suppression exports morts résiduels (`1c974f2`) :**
- `apps/mobile/src/domain/bottom-sheet.ts` — retrait des exports morts `MINIMIZED_RANGE`
  et `EXPANDED_MIN_FRACTION`

**Lot 4 — journalisation des Catch_Silencieux (`a86aa51`) :**
- `apps/mobile/src/data/auth-service.ts`
- `apps/mobile/src/data/employee-service.ts`
- `apps/mobile/src/data/sync-engine.ts`
- `apps/mobile/src/data/sale-service.ts`

> Décompte « fichiers modifiés » = 13 fichiers source/config réellement édités (hors fichier supprimé
> et hors 2 fichiers de test créés ex nihilo, comptabilisés séparément comme ajouts).

## 3. Jetons unifiés — compte : 0

Liste vide. Les tâches 7 (couleurs) et 8 (espacements, typographies, rayons) n'ont produit
**aucune** modification : l'App_Mobile était déjà entièrement tokenisée (`theme.color.*`,
`theme.space/radii/font`), sans Valeur_Codee_En_Dur à rediriger.

## 4. `any` éliminés — compte : 0

Liste vide. L'Audit_Typage (tâche 10) n'a relevé **aucun** `any` injustifié dans `apps/mobile/src` ;
le `tsconfig` était déjà en mode `strict`. Aucun remplacement nécessaire.

## 5. `catch` corrigés — compte : 4

Ajout de journalisation `console.warn` en français à 4 Catch_Silencieux (Lot 4, `a86aa51`),
sans changement de comportement observable :
- `apps/mobile/src/data/auth-service.ts`
- `apps/mobile/src/data/employee-service.ts`
- `apps/mobile/src/data/sync-engine.ts`
- `apps/mobile/src/data/sale-service.ts`

## 6. Dépendances retirées — compte : 0

Liste vide. La double analyse (`npx depcheck` + recherche d'usage réel, tâche 14) a confirmé que
toutes les entrées de `apps/mobile/package.json` sont requises (configuration, modules natifs,
tests, types). Les Dependance_Protegee (`@gorhom/bottom-sheet`,
`react-native-gesture-handler`, `react-native-reanimated`) ont été exclues de toute analyse de retrait.

---

## Valeurs de style non unifiables (jeton manquant) — Req 9.5

**Aucune.** Aucun élément de style n'a été laissé non unifié faute de Jeton_Design correspondant :
l'App_Mobile était déjà intégralement tokenisée avant la phase d'unification (catégories couleurs,
espacements, typographies, rayons à 0 changement). Aucun jeton manquant à signaler.

---

## Observations hors périmètre (suivi ultérieur)

1. **Pairs natifs déclarés explicitement (traité en finalisation)** : `react-native-gesture-handler`
   et `react-native-reanimated`, auparavant résolus transitivement, ont été ajoutés explicitement
   aux dépendances de `apps/mobile/package.json` lors de l'étape de finalisation post-nettoyage.
2. **Tokenisation des graisses de police (font-weight)** : un Lot optionnel de tokenisation des
   `fontWeight` a été identifié mais n'entrait pas dans le périmètre des tâches 7/8. À évaluer
   séparément.
