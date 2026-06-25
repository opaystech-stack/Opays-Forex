# Implementation Plan: Chantier UX Terrain V2

## Overview

Ce plan décompose la conception du **chantier UX terrain V2** en étapes de codage incrémentales,
branchées sur l'existant (`mobile-merchant-suite`, `mobile-voice-first-ui`,
`intelligent-stock-rag-ocr`) **sans régression**. Chaque étape construit sur la précédente et se
termine par le câblage dans l'application. Stack imposée : **Flutter/Dart** (mobile, Clean
Architecture `data/domain/application/presentation`, Riverpod, Freezed, Drift/SQLCipher) et
**NestJS/TypeScript** (backend). Tests de propriétés avec **glados** (Dart) et **fast-check**
(TypeScript), ≥ 100 itérations, une propriété par test, annotés
`Feature: mobile-ux-terrain-v2, Property {n}: {texte}`.

Conventions transversales (steering) : offline-first strict (jamais « connexion requise »), montants
en `Money` entier (`amountMinor` + `currency`), double cloisonnement `(tenant_id == Boss_ID) AND
(store_id == active_store_id)`, SQL paramétré en lecture seule, secrets jamais journalisés,
contraste ≥ 4.5:1, Cible_Tactile ≥ 48 dp / Bouton_Micro ≥ 96 dp, messages en français.

## Tasks

- [x] 1. Fondations de données et entités du Module_Depenses (mobile)
  - [x] 1.1 Définir les entités domain Freezed et l'enum de catégorie
    - Créer `lib/features/expenses/domain/expense_category.dart` (`ExpenseCategory` : transport, loyer, electricite, salaires, achatMarchandise, divers)
    - Créer `lib/features/expenses/domain/depense.dart` (`Depense` Freezed : id, tenantId, storeId, amountMinor, currency, category, description ≤ 280, createdAt UTC)
    - Créer `lib/features/expenses/domain/expense_draft.dart` (`ExpenseDraft` réutilisant `DraftField<T>` de `voice-first`, champ `supplier`, `rawTranscript`)
    - Réutiliser `Money`/`Currency`/`minorUnitDigits` de `lib/domain/money.dart` (aucune duplication monétaire)
    - _Requirements: 1.1, 1.2, 1.4, 2.7, 3.2, 3.5_

  - [x] 1.2 Étendre le schéma Drift v3 → v4 (tables `Expenses` et `OcrQueue`)
    - Ajouter les tables `Expenses` et `OcrQueue` à `lib/core/db/` (index `(tenantId, storeId)`, SQLCipher)
    - Passer `AppDatabase.schemaVersion` de 3 à 4, ajouter `onUpgrade` avec `if (from < 4)` créant uniquement les nouvelles tables (non-régression sur les tables existantes)
    - Définir l'entité `OcrRequest` (Freezed) avec `kind` (`OcrKind`), `localImagePath`, `attempts`
    - _Requirements: 1.1, 20.1, 20.5_

  - [ ]* 1.3 Écrire le test d'intégration de migration Drift v3 → v4
    - Ouvrir une base v3 existante, exécuter l'upgrade, vérifier création de `Expenses`/`OcrQueue` sans perte de données existantes
    - _Requirements: 1.1, 20.1, 16.3_

- [x] 2. Logique métier pure des dépenses (domain) + tests de propriétés
  - [x] 2.1 Implémenter `ExpenseValidator` (domain pur)
    - Créer `lib/features/expenses/domain/expense_validator.dart` : validation déterministe (montant entier 1..999 999 999 999, devise ∈ {USD,CDF}, catégorie ∈ ensemble, description ≤ 280), résultat `ExpenseValidation` avec erreurs de champ + message FR
    - _Requirements: 1.2, 1.7, 1.8, 1.9, 4.5_

  - [ ]* 2.2 Écrire le test de propriété de validité d'une Depense
    - **Property 2: Validité d'une Depense**
    - **Validates: Requirements 1.2, 1.7, 1.8, 1.9, 4.5**
    - Générateurs : montants dans/hors bornes, devises valides/invalides, catégories valides/invalides, descriptions autour de 280

  - [x] 2.3 Implémenter `ExpenseDraftBuilder` (domain pur)
    - Créer `lib/features/expenses/domain/expense_draft_builder.dart` : réutilise la tokenisation/détection nombre+devise du `SaleDraftBuilder`, ajoute un classifieur de `ExpenseCategory` par mots-clés FR ; champ absent ⇒ `missing` (« à compléter »)
    - _Requirements: 2.2, 2.8_

  - [ ]* 2.4 Écrire le test de propriété d'extraction vocale du brouillon
    - **Property 5: Extraction vocale d'un Brouillon_Depense**
    - **Validates: Requirements 2.2, 2.8**

  - [x] 2.5 Implémenter `ExpenseOcrMapper` (domain pur)
    - Créer `lib/features/expenses/domain/expense_ocr_mapper.dart` : `{amountMinor, supplier}` → `ExpenseDraft` (Money devise par défaut magasin, fournisseur en description tronquée 280) ; montant absent ⇒ `missing`
    - _Requirements: 3.2, 3.5_

  - [ ]* 2.6 Écrire le test de propriété de mapping OCR → brouillon
    - **Property 6: Mapping OCR → Brouillon_Depense**
    - **Validates: Requirements 3.2, 3.5**

  - [x] 2.7 Implémenter la validation de format/taille du Recu (domain pur)
    - Ajouter une fonction pure de validation (≤ 10 Mo ET format ∈ {JPEG, PNG}) avec message FR, sans création de brouillon en cas de rejet
    - _Requirements: 3.7_

  - [ ]* 2.8 Écrire le test de propriété de validation du Recu
    - **Property 7: Validation de format et de taille du Recu**
    - **Validates: Requirements 3.7**
    - Générateurs : tailles autour de 10 Mo, formats variés

- [x] 3. Couche données offline-first des dépenses + tests de propriétés
  - [x] 3.1 Implémenter `ExpenseRepository` (data, local-first + File_Sync)
    - Créer `lib/features/expenses/data/expense_repository.dart` : `save` écrit en Drift (< 1 s) PUIS enfile `PendingSync` (type `expense`) exactement une fois ; attribue `storeId`/`tenantId` via `TenantScope` ; échec d'écriture locale ⇒ pas d'enqueue + message FR + valeurs conservées
    - `list` restreinte par `TenantScope.retainByTenant` + `retainByStore`
    - _Requirements: 1.1, 1.3, 1.4, 1.6, 1.10_

  - [ ]* 3.2 Écrire le test de propriété d'écriture local-first
    - **Property 1: Écriture local-first d'une Depense**
    - **Validates: Requirements 1.1, 1.3, 1.4, 1.10**
    - File_Sync/Drift mockés

  - [ ]* 3.3 Écrire le test de propriété d'isolation par Cloisonnement (lectures)
    - **Property 3: Isolation par Cloisonnement des lectures de Depense**
    - **Validates: Requirements 1.6, 5.6, 12.2, 12.5**
    - Générateurs : jeux multi-tenant / multi-boutique

  - [x] 3.4 Implémenter `OcrQueueRepository` (File_OCR persistante Drift)
    - Créer `lib/features/intelligence/data/ocr_queue_repository.dart` : `enqueue`, `pending(scope)` (restauration + scope), `markProcessed` (retrait après succès), échec conservé pour retry ; chaque demande porte `tenantId`+`storeId`
    - _Requirements: 3.4, 3.6, 20.1, 20.2, 20.3, 20.4, 20.5_

  - [ ]* 3.5 Écrire le test de propriété de persistance/rejeu de la File_OCR
    - **Property 8: Persistance et rejeu de la File_OCR**
    - **Validates: Requirements 3.4, 3.6, 20.1, 20.2, 20.3, 20.4, 20.5**
    - Round-trip fermeture/réouverture, succès ⇒ retrait, échec ⇒ conservation

- [ ] 4. Orchestration applicative des dépenses (controllers Riverpod) + tests de propriétés
  - [ ] 4.1 Implémenter `ExpenseController` / `ExpenseVoiceController` / `ExpenseOcrController`
    - Créer `lib/features/expenses/application/` : `StateNotifier` orchestrant les 3 modes ; brouillon en mémoire tant que non confirmé ; confirmation explicite (tactile ou vocale) exigée avant `ExpenseRepository.save` ; annulation abandonne le brouillon
    - Câbler l'`OcrController` à `OcrQueueRepository` (hors réseau ⇒ enqueue + message FR non bloquant ; timeout 30 s ⇒ conservation pour retry)
    - _Requirements: 2.1, 2.4, 2.5, 2.6, 2.7, 3.1, 3.4, 3.6, 3.8_

  - [ ]* 4.2 Écrire le test de propriété d'absence de persistance sans confirmation
    - **Property 4: Aucune persistance sans confirmation explicite**
    - **Validates: Requirements 2.4, 2.6, 2.7, 3.8, 19.7**
    - Réducteurs de confirmation, séquences sans intent « confirmer »

- [ ] 5. Présentation du Module_Depenses (formulaire tactile + confirmation)
  - [ ] 5.1 Implémenter `ExpenseFormScreen` et réutiliser `ConfirmationSheet`
    - Créer `lib/features/expenses/presentation/expense_form_screen.dart` : champs montant, devise, 6 boutons de catégorie à toucher unique, description ; Cibles ≥ 48 dp ; messages FR de champ invalide ; soumission ⇒ persistance (R1)
    - Réutiliser `confirmation_sheet.dart` pour le récap (montant, devise, catégorie « à compléter » si absente, description)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 2.3, 3.3_

  - [ ]* 5.2 Écrire les widget tests du formulaire et de la Popup_Confirmation
    - Présence des champs (R4.1), 6 boutons de catégorie (R4.2), cibles ≥ 48 dp (R4.3), soumission ⇒ persistance (R4.4), rendu des champs dans la Popup_Confirmation (R2.3, R3.3)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 2.3, 3.3_

- [ ] 6. Checkpoint — couche dépenses mobile
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Rentabilité et RAG structuré des dépenses (backend NestJS) + tests de propriétés
  - [x] 7.1 Créer le module `expenses` backend (`ExpenseEntity` + `ExpensesService` + sync push)
    - Créer `apps/backend/src/expenses/` : entité PostgreSQL `expenses` (`amount_minor` bigint, index `(tenant_id, store_id, created_at)`), réception via `/sync/push`, lecture scopée par `CloisonnementGuard`
    - _Requirements: 1.3, 1.4_

  - [x] 7.2 Implémenter `ProfitabilityService` (marge nette / bénéfice consolidé entier)
    - Étendre la logique d'`AnalyticsService` : `netMargin(scope, period)` (Σ Ventes − Σ Dépenses par devise, arithmétique entière, jamais float) ; `consolidatedNetProfit(bossId, period)` agrégeant uniquement `tenant_id == Boss_ID`
    - _Requirements: 5.1, 5.2, 9.2, 9.3, 8.4_

  - [ ]* 7.3 Écrire le test de propriété de marge nette entière
    - **Property 9: Marge nette en arithmétique entière**
    - **Validates: Requirements 5.1, 5.2, 9.2**

  - [ ]* 7.4 Écrire le test de propriété de cloisonnement des agrégations consolidées
    - **Property 13: Cloisonnement des agrégations consolidées au Boss_ID**
    - **Validates: Requirements 8.4, 9.3**
    - Générateurs : Boutiques mêlant plusieurs tenants

  - [x] 7.5 Étendre `RagStructuredService` / `SqlPlanValidator` (table `expenses` en liste blanche)
    - Ajouter `expenses` (colonnes `amount_minor`, `currency`, `category`, `created_at`, `store_id`, `tenant_id`) à la liste blanche ; plans « marge nette » (Ventes − Dépenses) et « dépenses par catégorie/période » (SUM filtré) ; SQL lecture seule paramétré, `scope` en paramètres liés
    - _Requirements: 5.3, 5.4, 5.5, 5.6_

  - [ ]* 7.6 Écrire le test de propriété de réponse RAG structuré sous Cloisonnement
    - **Property 10: Réponse RAG structuré sur les dépenses sous Cloisonnement**
    - **Validates: Requirements 5.3, 5.4**

  - [ ]* 7.7 Écrire le test de propriété de SQL en lecture seule et paramétré
    - **Property 11: SQL du RAG structuré en lecture seule et paramétré**
    - **Validates: Requirements 5.5**
    - Générateurs : questions IA incluant tentatives d'injection SQL

  - [x] 7.8 Ajouter l'action d'audit `EXPENSE_VALIDATED`
    - Étendre `AuditLogService`/`AuditAction` : à la validation d'une Depense par le Comptable, journaliser `{actorId, targetId=expenseId, at}` (registre immuable)
    - _Requirements: 8.3_

- [x] 8. Routeur sémantique backend + contrôle d'accès + tests de propriétés
  - [x] 8.1 Implémenter `RouteurSemantique` (module `ai`/`rag`)
    - Créer le composant décidant seul de la source (VECTORIEL / STRUCTUREL / INDETERMINE), appliquant toujours l'`AiScope`, produisant la `Reponse_IA` en français ; source indéterminée ⇒ message FR « question non interprétée » ; exposer `POST /ai/ask` sans indication de source
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5_

  - [ ]* 8.2 Écrire le test de propriété de totalité du Routeur_Semantique
    - **Property 16: Totalité du Routeur_Semantique**
    - **Validates: Requirements 12.1, 12.4**

  - [x] 8.3 Renforcer le contrôle d'accès Role/Abonnement côté backend
    - Vérifier/compléter `RolesGuard` + `FeatureGuard` sur les endpoints dépenses/rapports/IA : autoriser ssi Role ET Abonnement le permettent, refuser (403) sinon, indépendamment de l'UI
    - _Requirements: 10.6_

  - [ ]* 8.4 Écrire le test de propriété de refus serveur des fonctions non autorisées
    - **Property 15: Refus serveur des fonctions non autorisées**
    - **Validates: Requirements 10.6**
    - Générateurs : couples (Role/Abonnement, endpoint)

- [ ] 9. Checkpoint — backend rentabilité, RAG et accès
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Tableaux de bord adaptatifs et Menu_Plus (mobile) + tests de propriétés
  - [x] 10.1 Implémenter `DashboardComposer` (domain pur) et `DashboardLayout`
    - Créer `lib/features/dashboard/domain/` : `compose(role, scope, subscription)` total et déterministe ; Caissier/Commercial (4 actions, sans graphique global), Magasinier (logistique, sans vente/Depense), Comptable (rapports/validation/crédits/factures/RAG, sans micro vente principal), Proprietaire/Super Admin (complet) ; secondaires → `plusMenu` ; actions filtrées par `RbacGate`, verrouillées si hors plan
    - _Requirements: 6.1, 6.2, 7.1, 7.2, 8.1, 8.2, 9.1, 10.1, 10.2, 10.3_

  - [ ]* 10.2 Écrire le test de propriété de composition du dashboard selon le Role
    - **Property 12: Composition du Tableau_Bord_Adaptatif selon le Role**
    - **Validates: Requirements 6.1, 6.2, 7.1, 7.2, 8.1, 8.2, 9.1, 10.1, 10.2, 10.3**
    - Générateurs : rôles RBAC, Boutique_Active

  - [ ] 10.3 Intégrer le Feature_Gating au dashboard (verrouillage par Abonnement)
    - Brancher le `FeatureGatingController` existant (lit `GET /subscription`) : marquer verrouillées les fonctions hors plan + invite de mise à niveau, en cohérence avec le backend
    - _Requirements: 10.4, 10.5_

  - [ ]* 10.4 Écrire le test de propriété de verrouillage selon l'Abonnement
    - **Property 14: Verrouillage des fonctions selon l'Abonnement**
    - **Validates: Requirements 10.4, 10.5**
    - Générateurs : plans d'abonnement

  - [ ] 10.5 Implémenter la présentation des dashboards par Role et `PlusMenu`
    - Créer `lib/features/dashboard/presentation/` : rendu des 4 layouts, `PlusMenu` (configuration, abonnement, pays, mentions légales), navigation « Dépense petite caisse » ⇒ saisie Depense (R6.4), réutilisation du parcours OCR Magasinier d'`intelligent-stock-rag-ocr` (R7.3) ; cibles 4 actions ≥ 48 dp, Bouton_Micro ≥ 96 dp
    - _Requirements: 6.3, 6.4, 7.3, 10.1_

  - [ ]* 10.6 Écrire les widget tests des dashboards et du Menu_Plus
    - Dimensions (≥ 48 dp / ≥ 96 dp), navigation « Dépense petite caisse », exclusions par Role, présence du Menu_Plus
    - _Requirements: 6.3, 6.4, 7.2, 7.3, 8.2_

- [x] 11. Assistant simplifié (Barre_Recherche_Unique) + onboarding express + base de connaissances
  - [x] 11.1 Implémenter `AssistantSearchBar` (barre + micro unique)
    - Créer/adapter `lib/features/intelligence/presentation/` : un seul champ + un seul `voice_mic_button.dart` (≥ 96 dp), aucun sélecteur de source, transmission de la Requete_IA à `POST /ai/ask` sans indication de source
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

  - [ ]* 11.2 Écrire les widget tests de l'assistant
    - Barre + micro unique (R11.1), absence de sélecteur (R11.2), payload sans source (R11.3), réponse rendue en FR (R12.3)
    - _Requirements: 11.1, 11.2, 11.3, 12.3_

  - [x] 11.3 Implémenter `OnboardingExpressController` (4 étapes)
    - Étendre `lib/features/onboarding/` : étapes ordonnées [téléphone, OTP, nom boutique, type de commerce] ; exclut logo/document du parcours obligatoire ; complétion ⇒ création Tenant + 1re Boutique + ouverture dashboard ; échec OTP ⇒ message FR + nouvelle tentative sans réinitialiser le numéro ; tokens dans `SecureTokenStore`
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_

  - [ ]* 11.4 Écrire le test de propriété de séquence/résilience de l'onboarding
    - **Property 17: Séquence et résilience de l'Onboarding_Express**
    - **Validates: Requirements 13.1, 13.4**

  - [x] 11.5 Implémenter `KnowledgeBaseSpace` (Espace_Base_Connaissances)
    - Créer l'espace optionnel post-onboarding réservé au Proprietaire, réutilisant l'import documentaire d'`intelligent-stock-rag-ocr` ; assistant utilisable via RAG_Structurel sans logo ni document
    - _Requirements: 14.1, 14.2, 14.3, 14.4_

  - [ ]* 11.6 Écrire les widget tests onboarding & base de connaissances
    - Complétion sans logo/document (R13.2), création tenant+boutique + ouverture dashboard (R13.3), accès KB réservé Proprietaire (R14.2), réutilisation import (R14.3), assistant sans KB (R14.4)
    - _Requirements: 13.2, 13.3, 14.2, 14.3, 14.4_

- [x] 12. Charte unifiée et tokens de design + tests de propriétés
  - [x] 12.1 Implémenter `DesignTokens` (source unique) et migrer les alias
    - Créer `lib/core/theme/design_tokens.dart` (couleurs clair/navy + accents teal/turquoise, typographie, espacement) ; transformer `AppColors` et `VoiceFirstColors` en alias dépréciés pointant vers `DesignTokens` ; faire référencer `DesignTokens` exclusivement par les écrans des 3 specs existantes
    - _Requirements: 15.1, 15.2, 15.4, 16.1, 16.2, 16.3_

  - [ ]* 12.2 Écrire le test de propriété de contraste suffisant
    - **Property 18: Contraste suffisant de la Charte_Unifiee et du Mode_Vocal**
    - **Validates: Requirements 15.3, 17.4**
    - Générateurs : paires (texte, arrière-plan) des tokens

  - [x] 12.3 Implémenter `VoiceModeOverlay` (Mode_Vocal comme état visuel)
    - Créer l'overlay/panneau sombre par-dessus la Charte_Unifiee pendant la capture, réutilisant `DesignTokens` (pas de seconde feuille de style), retiré en fin de capture, contraste ≥ 4.5:1
    - _Requirements: 17.1, 17.2, 17.3, 17.4_

  - [ ]* 12.4 Écrire le test de propriété de non-divulgation des tokens
    - **Property 22: Non-divulgation des tokens d'authentification**
    - **Validates: Requirements 13.5, 16.4**
    - Vérifie que `SecureTokenStore` ne fuit jamais (sérialisation d'état, messages, logs)

  - [ ]* 12.5 Écrire les widget tests de charte et overlay
    - Valeurs des tokens (R15.1), source unique/alias dépréciés (R15.2, R16.1), référence exclusive sur écrans existants (R16.2), application aux 4 surfaces (R15.4), overlay présent puis retiré (R17.1, R17.2, R17.3)
    - _Requirements: 15.1, 15.2, 15.4, 16.1, 16.2, 17.1, 17.2, 17.3_

- [ ] 13. Résilience terrain — Repli_Local et Correction_STT + tests de propriétés
  - [x] 13.1 Implémenter `OnlineVoiceGateway` + `LocalNluParser` (Repli_Local)
    - Étendre `lib/features/voice_sale/` : `OnlineVoiceGateway.process(transcript, online)` (course contre `Seuil_Latence` 2 s ; pas de réseau OU dépassement ⇒ Repli_Local) ; `LocalNluParser` réutilise `IntentRecognizer` + `SaleDraftBuilder`/`ExpenseDraftBuilder` ; brouillon local garanti, poursuite du Flux_Gatekeeper jusqu'à la Popup_Confirmation, aucun message réseau bloquant
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6_

  - [ ]* 13.2 Écrire le test de propriété de Repli_Local garantissant un brouillon
    - **Property 19: Repli_Local garantissant un brouillon**
    - **Validates: Requirements 18.1, 18.2, 18.3, 18.5, 18.6**
    - Générateurs : transcripts + conditions réseau (online/offline, latence autour de 2 s)

  - [ ]* 13.3 Écrire le test de propriété d'absence d'UI réseau bloquante hors ligne
    - **Property 20: Absence d'UI réseau bloquante hors ligne**
    - **Validates: Requirements 1.5, 3.4, 18.4**

  - [x] 13.4 Implémenter `PhoneticSuggester` et la Correction_STT par champ
    - Créer le `PhoneticSuggester` (domaine produit ⇒ Catalogue Boutique_Active, domaine catégorie ⇒ `ExpenseCategory`) ; intégrer la Correction_STT dans la `Carte_Confirmation` (suggestions à toucher unique ≥ 48 dp, redictée d'un seul champ, remplacement + mise à jour du récap, confirmation explicite après correction)
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7_

  - [ ]* 13.5 Écrire le test de propriété des suggestions phonétiques
    - **Property 21: Suggestions phonétiques de Correction_STT**
    - **Validates: Requirements 19.2, 19.3, 19.5**

  - [ ]* 13.6 Écrire les widget tests de la Correction_STT
    - Contrôles par champ (R19.1), redictée d'un seul champ (R19.4), cibles ≥ 48 dp (R19.6)
    - _Requirements: 19.1, 19.4, 19.6_

- [x] 14. Résolution de dette technique — sélecteurs réels image_picker / file_picker
  - [x] 14.1 Implémenter `MediaPickerService` réel (image_picker / file_picker)
    - Créer `lib/core/data/` (ou feature intelligence) : implémentation réelle `pickImage()` (image_picker : vente, Recu, facture, stock) et `pickDocument()` (file_picker : PDF/Excel) ; déclarer dans `pubspec.yaml` + init au bootstrap ; permission refusée ⇒ message FR + accès réglages ; remplacer les coutures de test sans casser les parcours OCR existants
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5_

  - [ ]* 14.2 Écrire les tests d'intégration des sélecteurs réels
    - Capture photo + import PDF/Excel branchés sur les plugins réels (R21.1, R21.2), déclaration/init (R21.3), permission refusée → message FR (R21.4), parcours OCR existants préservés (R21.5)
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5_

- [ ] 15. Câblage final et non-régression
  - [ ] 15.1 Câbler le Module_Depenses, les dashboards et l'assistant dans `main.dart`
    - Enregistrer les providers Riverpod, routes et points d'entrée (dashboard adaptatif comme écran d'accueil post-onboarding, navigation vers dépenses/assistant/Menu_Plus), brancher la File_OCR au cycle de détection réseau et `ExpenseRepository` à la File_Sync existante
    - _Requirements: 1.3, 6.4, 10.1, 13.3, 20.3_

  - [ ]* 15.2 Écrire les tests d'intégration OCR bout-en-bout et offline → online
    - Recu → Service_OCR (mock HTTP, timeout 30 s) → Brouillon_Depense → confirmation → persistance + File_Sync ; enregistrement Depense + mise en File_OCR hors réseau puis sync/extraction opportuniste au retour réseau
    - _Requirements: 3.1, 3.4, 20.3_

  - [ ]* 15.3 Exécuter les suites de non-régression des specs existantes
    - Réexécuter `mobile-merchant-suite`, `mobile-voice-first-ui`, `intelligent-stock-rag-ocr` après adoption des `Tokens_Design` et migration Drift v3 → v4
    - _Requirements: 16.3, 21.5_

- [ ] 16. Checkpoint final — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Les sous-tâches marquées `*` (tests unitaires, de propriétés, widget, intégration) sont optionnelles et peuvent être différées pour un MVP plus rapide.
- Chaque tâche référence des clauses de requirements précises pour la traçabilité.
- Les checkpoints assurent une validation incrémentale.
- Les tests de propriétés (glados/fast-check, ≥ 100 itérations) valident les 22 propriétés universelles de la conception ; les tests d'exemple/widget couvrent l'UI, les dimensions, la charte et le wiring.
- Aucune logique monétaire, RBAC, sync ou cloisonnement n'est dupliquée : réutilisation systématique de l'existant (`Money`, `TenantScope`, `RbacGate`, `SyncClient`/`PendingSync`, `SaleDraftBuilder`/`IntentRecognizer`, `confirmation_sheet.dart`, `OcrService`, `SqlPlanValidator`, `FeatureGuard`, `AuditLogService`).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "7.1", "8.1", "8.3", "12.1", "14.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "2.3", "2.5", "2.7", "7.2", "7.5", "7.8", "8.2", "8.4", "11.1", "12.2", "12.3", "13.1", "13.4", "14.2"] },
    { "id": 2, "tasks": ["1.3", "2.2", "2.4", "2.6", "2.8", "3.1", "3.4", "7.3", "7.4", "7.6", "7.7", "10.1", "11.2", "11.3", "11.5", "12.4", "12.5", "13.2", "13.3", "13.5", "13.6"] },
    { "id": 3, "tasks": ["3.2", "3.3", "3.5", "4.1", "10.2", "10.3", "10.5", "11.4", "11.6"] },
    { "id": 4, "tasks": ["4.2", "5.1", "10.4", "10.6"] },
    { "id": 5, "tasks": ["5.2", "15.1"] },
    { "id": 6, "tasks": ["15.2", "15.3"] }
  ]
}
```
