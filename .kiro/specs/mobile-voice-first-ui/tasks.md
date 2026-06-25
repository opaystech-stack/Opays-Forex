# Implementation Plan — Mobile Voice-First UI

## Overview

Implémentation de la couche présentation Flutter voice-first dans `apps/mobile/`, en suivant
la Clean Architecture (`domain` / `data` / `application` / `presentation`) et les modèles
immuables Freezed déjà imposés par le projet. Le travail progresse des fondations pures
(thème, sécurité, modèles de domaine, reconnaissance d'intent, construction du brouillon) vers
les effets de bord (STT/TTS/permission/résolution produit), puis l'orchestrateur Riverpod, et
enfin les surfaces UI, le câblage et les tests d'intégration. Aucune dépendance réseau n'est
introduite (offline-first). Langage : **Dart (Flutter)**, conformément au design et à `tech.md`.

Chaque propriété de la section *Correctness Properties* du design est couverte par exactement
un test à base de propriétés (PBT, ≥ 100 itérations), placé au plus près de l'implémentation
qu'il vérifie. Les sous-tâches de test sont marquées `*` (optionnelles, non implémentées par
défaut).

## Tasks

- [x] 1. Mettre en place la structure et l'outillage de test
  - Créer l'arborescence `lib/features/voice_sale/{domain,data,application,presentation}`,
    `lib/core/theme/`, `lib/core/security/`
  - Ajouter une bibliothèque de property-based testing Dart (`glados`) aux `dev_dependencies`
    de `apps/mobile/pubspec.yaml` (ne pas réimplémenter de moteur de génération)
  - Vérifier que `freezed`/`json_serializable`/`build_runner` sont disponibles pour la
    génération de code
  - _Requirements: 10.1_

- [x] 2. Implémenter le Theme_App et le calcul de contraste
  - [x] 2.1 Créer `lib/core/theme/app_theme.dart`
    - Définir la couleur primaire teal foncé `#0f2a36` et l'accent teal `#2a9d8f`
    - Exposer les tokens de dimension (dp/sp) et une fonction utilitaire de calcul du ratio
      de contraste WCAG entre deux couleurs
    - _Requirements: 8.1, 8.2, 8.3_
  - [x]* 2.2 Écrire le test de propriété sur le contraste du thème
    - **Property 12: Contraste du thème suffisant**
    - **Validates: Requirements 7.4**
  - [x]* 2.3 Écrire les tests d'exemple du thème
    - Vérifier primaire `#0f2a36` (R8.1), accent `#2a9d8f` (R8.2)
    - _Requirements: 8.1, 8.2, 8.3_

- [x] 3. Implémenter le Stockage_Securise des tokens
  - [x] 3.1 Créer `lib/core/security/secure_token_store.dart`
    - Wrapper exclusif autour de `flutter_secure_storage` pour lire/écrire les tokens
    - Garantir qu'aucune valeur de token n'est journalisée ni incluse dans une représentation
      de chaîne (toString masqué)
    - _Requirements: 9.1, 9.2_
  - [x]* 3.2 Écrire le test de propriété de non-fuite des tokens
    - **Property 13: Non-fuite des tokens d'authentification**
    - **Validates: Requirements 9.3**
  - [x]* 3.3 Écrire les tests unitaires d'accès aux tokens
    - Vérifier que tout accès passe par l'API du store (R9.1/9.2)
    - _Requirements: 9.1, 9.2_

- [x] 4. Implémenter les modèles et la logique pure du domaine
  - [x] 4.1 Créer les modèles immuables du brouillon
    - `lib/features/voice_sale/domain/sale_draft.dart` : `DraftField<T>` (present/missing),
      `SaleDraft` (Freezed) avec `totalMinor`, `isComplete`, `missingFields`, `productResolved`,
      `rawTranscript`
    - `ProductResolution` (resolved/unresolved)
    - Réutiliser `Money`/`SaleCalculator` de `lib/domain/` pour le total (pas de duplication)
    - _Requirements: 3.3, 4.2, 4.7, 10.2_
  - [x]* 4.2 Écrire le test de propriété de signalement des champs manquants
    - **Property 9: Signalement exact des champs manquants**
    - **Validates: Requirements 4.7**
  - [x] 4.3 Créer l'`Intent_Vocal` et l'`IntentRecognizer`
    - `lib/features/voice_sale/domain/voice_intent.dart` : enum `VoiceIntent`
      { confirmer, annuler, corriger, aucun } + reconnaissance robuste (casse, ponctuation,
      synonymes, mots environnants)
    - _Requirements: 6.1, 6.5_
  - [x]* 4.4 Écrire le test de propriété de reconnaissance d'intent
    - **Property 1: Reconnaissance d'intent vocal**
    - **Validates: Requirements 6.1**
  - [x]* 4.5 Écrire le test de propriété d'absence de commande
    - **Property 2: Absence de commande => état inchangé** (volet reconnaissance : renvoie
      `VoiceIntent.aucun`)
    - **Validates: Requirements 6.5**
  - [x] 4.6 Créer le `SaleDraftBuilder` et le `DraftValidator`
    - `sale_draft_builder.dart` : transcription -> `SaleDraft` (quantité, produit, prix unitaire),
      gestion de la transcription vide
    - `draft_validator.dart` : complétude et liste des champs à compléter
    - _Requirements: 3.3, 3.6, 4.7_
  - [x]* 4.7 Écrire le test de propriété de construction du brouillon
    - **Property 6: Construction du Brouillon_Vente depuis la dictée**
    - **Validates: Requirements 3.3**

- [x] 5. Checkpoint — Vérifier la génération de code et les tests
  - Lancer la génération Freezed (`build_runner`) et s'assurer que tous les tests passent ;
    demander à l'utilisateur en cas de question.

- [x] 6. Implémenter la couche data (interfaces + implémentations, points d'extension)
  - [x] 6.1 Implémenter l'abstraction STT
    - `data/stt_provider.dart` : interface `SttProvider` (`isAvailable`, `listen` avec
      `localeId`/`pauseFor`, `stop`) + implémentation `speech_to_text` (locale par défaut
      `fr-FR`, `pauseFor` 2 s)
    - _Requirements: 2.1, 2.5, 3.1, 3.2, 3.4, 3.5_
  - [x] 6.2 Implémenter l'abstraction TTS et le constructeur de texte de récapitulatif
    - `data/tts_provider.dart` : interface `TtsProvider` (`isAvailable`, `speak`, `stop`) +
      implémentation `flutter_tts`
    - Fonction pure construisant le texte de relecture (produit, quantité, prix unitaire, total,
      invite de confirmation en français)
    - _Requirements: 5.1, 5.2, 5.3, 5.5_
  - [x]* 6.3 Écrire le test de propriété du texte de relecture
    - **Property 10: Texte de relecture vocale**
    - **Validates: Requirements 5.1, 5.2**
  - [x] 6.4 Implémenter le service de permission micro
    - `data/mic_permission_service.dart` : interface `MicPermissionService`
      (`ensureGranted`, `openSettings`) + implémentation
    - _Requirements: 2.1, 2.2_
  - [x] 6.5 Implémenter le `ProductResolver` (point d'extension R10)
    - `data/product_resolver.dart` : interface `ProductResolver` + `UnresolvedProductResolver`
      (défaut : ne résout rien, ne persiste pas, n'appelle pas le réseau)
    - _Requirements: 10.1, 10.2, 10.3_
  - [x]* 6.6 Écrire les tests d'exemple du résolveur par défaut
    - Vérifier substituabilité sans modifier accueil/popup (R10.1) et l'absence de
      persistance/réseau (R10.3)
    - _Requirements: 10.1, 10.3_

- [x] 7. Implémenter l'état et l'orchestrateur applicatif (Riverpod)
  - [x] 7.1 Créer `application/voice_sale_state.dart`
    - `VoiceSaleState` (Freezed) : `phase` (`CapturePhase`), `partialTranscript`, `draft`,
      `userMessage`, `sttUnavailable`, `ttsUnavailable`, `recognitionLocale` (défaut `fr-FR`)
    - _Requirements: 3.1, 3.4, 3.5, 2.5, 5.5_
  - [x] 7.2 Créer `application/voice_sale_controller.dart`
    - `VoiceSaleController extends StateNotifier<VoiceSaleState>` orchestrant
      permission -> capture -> construction -> confirmation
    - Méthodes : `startCapture`, `onPartialTranscript`, `onFinalTranscript`, `confirm`,
      `cancel`, `correct`, `replaySummary`, `onConfirmationTranscript`
    - Capturer les exceptions STT/TTS en messages FR (jamais de crash, jamais de token affiché) ;
      ne jamais valider ni persister sans confirmation explicite
    - Déclarer les providers Riverpod injectant `SttProvider`/`TtsProvider`/
      `MicPermissionService`/`ProductResolver`
    - _Requirements: 1.4, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.6, 3.7, 4.4, 4.5, 5.3, 5.4, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 10.2_
  - [x]* 7.3 Écrire le test de propriété de reflet du texte partiel
    - **Property 5: Reflet du texte partiel**
    - **Validates: Requirements 3.1**
  - [x]* 7.4 Écrire le test de propriété d'application de la langue de reconnaissance
    - **Property 7: Application de la langue de reconnaissance sélectionnée**
    - **Validates: Requirements 3.4, 3.5**
  - [x]* 7.5 Écrire le test de propriété d'équivalence confirmation/annulation vocale et tactile
    - **Property 3: Équivalence confirmation/annulation vocale et tactile**
    - **Validates: Requirements 6.2, 6.3**
  - [x]* 7.6 Écrire le test de propriété de l'invariant de sûreté
    - **Property 4: Invariant de sûreté — aucune validation ni persistance sans confirmation**
    - **Validates: Requirements 3.7, 6.6**
  - [x]* 7.7 Écrire le test de propriété du produit non résolu non bloquant
    - **Property 11: Produit non résolu non bloquant**
    - **Validates: Requirements 10.2**
  - [x]* 7.8 Écrire les tests unitaires de gestion d'erreurs du contrôleur
    - Permission refusée -> message FR + réglages (R2.2) ; STT indisponible (R2.5) ;
      transcription vide -> retour accueil (R3.6) ; TTS indisponible non bloquant (R5.5) ;
      transcription sans intent dans la popup -> état inchangé + aide FR (Property 2 volet
      contrôleur, R6.5)
    - _Requirements: 2.2, 2.5, 3.6, 5.5, 6.5_

- [x] 8. Checkpoint — Vérifier l'orchestrateur et les propriétés
  - S'assurer que tous les tests de domaine, data et application passent ; demander à
    l'utilisateur en cas de question.

- [x] 9. Implémenter les surfaces de présentation
  - [x] 9.1 Créer `presentation/voice_home_screen.dart` et `presentation/listening_indicator.dart`
    - Bouton_Micro unique action principale dominante (R1.1), Cible_Tactile ≥ 96×96 dp (R1.2),
      ≤ 1 principale + 3 secondaires (R1.3), libellé « Parler pour vendre » (R1.5)
    - Démarrer la capture en < 300 ms au tap (R1.4) ; afficher `ListeningIndicator` et le texte
      partiel pendant l'écoute (R1.6, R3.1) ; conserver les autres fonctions si STT indisponible
      (R2.5) ; aucune UI réseau bloquante (R2.4)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.4, 2.5, 3.1_
  - [x]* 9.2 Écrire les widget tests de l'Ecran_Accueil
    - Dimensions/composition/libellé/indicateur (R1.2, R1.3, R1.5, R1.6) ; capture synchrone au
      tap (R1.4) ; absence d'UI réseau bloquante (R2.4)
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 2.4_
  - [x] 9.3 Créer `presentation/confirmation_sheet.dart`
    - Bottom-sheet affichant produit, quantité, prix unitaire, total (R4.2) ; total en police
      plus grande (R4.6) ; boutons Confirmer/Annuler ≥ 48 dp (R4.3) ; champs manquants signalés
      « à compléter » (R4.7) ; produit non résolu affiché sans bloquer (R10.2)
    - Déclencher la relecture TTS au montage et contrôle de relecture toujours présent
      (R5.1, R5.2, R5.4) ; micro actif pour confirmer/annuler/corriger (R6.1)
    - Exposer une fonction pure construisant le contenu rendu du récapitulatif
    - _Requirements: 4.2, 4.3, 4.6, 4.7, 5.1, 5.2, 5.4, 6.1, 10.2_
  - [x]* 9.4 Écrire le test de propriété du rendu complet du récapitulatif
    - **Property 8: Rendu complet du récapitulatif**
    - **Validates: Requirements 4.2**
  - [x]* 9.5 Écrire les widget tests de la Popup_Confirmation
    - Cibles tactiles boutons (R4.3), total > autres champs (R4.6), champs à compléter (R4.7),
      contrôle de relecture présent même TTS indisponible (R5.4), reconnaissance vocale active
      (R6.1)
    - _Requirements: 4.3, 4.6, 4.7, 5.4, 6.1_
  - [x] 9.6 Créer `presentation/catalogue_list_view.dart`
    - Cible_Tactile ≥ 48×48 dp par élément (R7.1), libellé ≥ 18 sp (R7.2), ≤ 6 éléments visibles
      en portrait (R7.3), état vide explicite en français (R7.5), thème appliqué (R8.3)
    - _Requirements: 7.1, 7.2, 7.3, 7.5, 8.3_
  - [x]* 9.7 Écrire les widget tests de la Liste_Catalogue
    - Dimensions (R7.1, R7.2), ≤ 6 éléments (R7.3), état vide explicite (R7.5)
    - _Requirements: 7.1, 7.2, 7.3, 7.5_

- [x] 10. Câblage et intégration
  - [x] 10.1 Câbler l'Ecran_Accueil voice-first dans le routage de l'app
    - Brancher `VoiceHomeScreen` comme premier écran après authentification dans `main.dart`,
      enregistrer les providers Riverpod, connecter `SecureTokenStore` (lecture des tokens via
      le store uniquement) sans introduire de dépendance réseau dans ce flux
    - Appliquer le Theme_App aux trois surfaces ; tous les libellés en français
    - _Requirements: 8.3, 8.4, 9.1, 9.2_
  - [x]* 10.2 Écrire le test d'intégration bout-en-bout
    - Parcours « parler -> confirmer -> retour accueil » avec STT/TTS mockés, sans ApiClient
      injecté, prouvant l'absence de dépendance réseau
    - _Requirements: 2.3_

- [x] 11. Checkpoint final — Vérifier l'ensemble des tests
  - S'assurer que tous les tests (unitaires, propriétés, widget, intégration) passent ;
    demander à l'utilisateur en cas de question.

## Notes

- Les sous-tâches marquées `*` sont optionnelles (tests) et peuvent être ignorées pour un MVP
  plus rapide ; elles ne sont pas implémentées automatiquement.
- Chaque tâche référence des clauses d'exigences précises pour la traçabilité.
- Les tests de propriété (PBT) valident les propriétés universelles du design (≥ 100 itérations,
  annotés `Feature: mobile-voice-first-ui, Property {n}`), les tests unitaires/widget valident
  exemples, dimensions et cas limites.
- Aucune dépendance réseau n'est introduite ; le brouillon de vente reste en mémoire (R3.7).
- Si le SDK Flutter n'est pas encore installé, les tests sont écrits puis exécutés une fois le
  SDK disponible (cf. `roadmap.md`, Phase 3).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1", "4.3"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.3", "4.2", "4.4", "4.5", "4.6", "6.1", "6.2", "6.4", "6.5"] },
    { "id": 3, "tasks": ["4.7", "6.3", "6.6", "7.1"] },
    { "id": 4, "tasks": ["7.2"] },
    { "id": 5, "tasks": ["7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "9.1", "9.3", "9.6"] },
    { "id": 6, "tasks": ["9.2", "9.4", "9.5", "9.7", "10.1"] },
    { "id": 7, "tasks": ["10.2"] }
  ]
}
```
