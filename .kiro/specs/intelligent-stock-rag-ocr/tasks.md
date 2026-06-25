# Implementation Plan — Couche Intelligence (RAG, OCR, multi-boutiques)

## Overview

Plan d'implémentation incrémental de la couche intelligence d'OpaysBiz. Le travail s'ajoute
**par-dessus** les specs livrées `mobile-merchant-suite` et `mobile-voice-first-ui` : on
**réutilise** `StockService.recordMovement` (type `IN`, `unitCostMinor` requis), `Money`,
`FeatureGuard`/`@RequiresFeature`, `SubscriptionsService` (`GET /subscription`),
`WhatsAppController`/`WhatsAppFunnelService`, `SecureTokenStore` et `VoiceFirstTheme`. Ces
composants ne sont **jamais recréés**.

Langages (imposés par le design et `tech.md`) :
- **Backend** : TypeScript / NestJS (`apps/backend/`), modules par domaine.
- **Mobile** : Dart / Flutter (`apps/mobile/`), Clean Architecture Domain → Data → UI, Freezed.
- **IA** : services FastAPI atteints **uniquement** derrière des interfaces d'abstraction (providers DI).

Convention de chemins : sauf mention contraire, les chemins mobiles sont relatifs à
`apps/mobile/` (préfixe Flutter) et les chemins backend à `apps/backend/`.

Ordre incrémental (demande explicite) : (1) fondations → (2) couche domaine pure → (3)
repositories offline + online → (4) écrans UI + connecteurs WhatsApp. Chaque tâche s'appuie sur
les précédentes et se câble dans l'app ; aucun code orphelin.

Tests basés sur les propriétés (PBT) : **`glados`** côté mobile (≥ 100 itérations) et un
générateur équivalent côté backend (`fast-check`, ≥ 100 itérations). **Une propriété ⇒ un seul
test**, annoté en commentaire `Feature: intelligent-stock-rag-ocr, Property N`. Les 24
propriétés du design sont couvertes. Les sous-tâches de test sont marquées `*` (optionnelles).
Sous Windows/PowerShell, exécuter les tests en mode « run once » (`flutter test`,
`npm test -- --run`), séparateur de commandes `;`.

## Tasks

- [x] 1. Fondations backend (schéma PostgreSQL + PGVector, providers, gating, audit)
  - [x] 1.1 Créer le module `rag` et les migrations PostgreSQL + PGVector
    - Créer `src/rag/rag.module.ts` et les migrations des tables `documents`,
      `embedding_chunks` (colonne `embedding vector(N)` + index `(tenant_id, store_id)` +
      index IVFFlat/HNSW), `rag_usage`, `stock_feed_drafts`, `confirmation_links`
      (`token` pk, `used_at` nullable), `whatsapp_inbound_messages` (`message_id` pk),
      `audit_log` (append-only)
    - Réutiliser le value object `Money` (`src/common/domain/money.ts`) et
      `StockMovementEntity` (`type='IN'`, `unitCostMinor`) — ne pas les recréer
    - _Requirements: 1.3, 1.6, 2.2, 13.3, 14.3, 14.5, 15.4, 18.3, 18.5_
  - [x] 1.2 Définir les tokens DI et interfaces d'abstraction des providers IA
    - Déclarer `LlmProvider` (embed + generate), `VectorStoreProvider`, `SttProvider`,
      `TtsProvider` ; réutiliser l'`OcrProvider` existant (`AiProvider.ocrInvoice`)
    - Fournir une implémentation HTTP vers `services/ai` et une implémentation **mock** pour les tests
    - _Requirements: 7.3, 18.2_
  - [x] 1.3 Ajouter la FeatureKey `rag_vectoriel` au catalogue de gating
    - Étendre `feature.ts`/`plan.ts` : Gratuit (absente), Pro (présente, quota 50 Mo),
      Enterprise (présente, illimitée) ; conserver `ai_assistant` pour le RAG structuré
    - _Requirements: 2.1, 2.2, 2.3, 8.3_

- [x] 2. Fondations mobile (structure, outillage de test, schéma Drift, réutilisations)
  - [x] 2.1 Créer l'arborescence et l'outillage PBT
    - Créer `lib/features/intelligence/{domain,data,application,presentation}/`
    - Ajouter `glados` aux `dev_dependencies` de `pubspec.yaml` (ne pas réimplémenter de moteur)
    - Vérifier la disponibilité de `freezed`/`build_runner`
    - _Requirements: 18.1_
  - [x] 2.2 Étendre le schéma Drift (Stockage_Local)
    - Ajouter la table `StockFeedDrafts` (id, storeId, itemsJson, source, createdAt) et
      l'extension `CommerceProfile` (logoPath, documentRefsJson) + migration
    - Réutiliser la table `StockMovements` existante pour les `Mouvement_Stock_IN`
    - _Requirements: 10.3, 12.5_
  - [x]* 2.3 Écrire le test de propriété sur le contraste du thème
    - **Property 24: Contraste suffisant du thème** (réutilise `VoiceFirstColors`)
    - **Validates: Requirements 17.4**
  - [x]* 2.4 Écrire le test de propriété de non-fuite des tokens
    - **Property 22: Non-fuite des tokens d'authentification** (réutilise `SecureTokenStore`)
    - **Validates: Requirements 16.2, 16.3**

- [x] 3. Couche domaine backend (logique pure + audit)
  - [x] 3.1 Implémenter `AiScope` et `AiScopeResolver`
    - Calculer le scope `(tenantId == Boss_ID, allowedStoreIds, activeStoreId, consolidated)`
      depuis le JWT et la liste des boutiques ; Vendeur → sa boutique, Patron → toutes ses
      boutiques, consolidé réservé au Proprietaire
    - _Requirements: 5.1, 5.2, 6.4, 6.6_
  - [x]* 3.2 Écrire le test de propriété de récupération cloisonnée
    - **Property 4: Récupération RAG strictement cloisonnée**
    - **Validates: Requirements 3.1, 3.3, 3.6, 5.1, 5.2, 15.2**
  - [x]* 3.3 Écrire le test de propriété de rejet/audit cross-tenant et cross-store
    - **Property 5: Rejet et audit des accès cross-tenant et cross-store**
    - **Validates: Requirements 5.3, 5.4, 5.5**
  - [x]* 3.4 Écrire le test de propriété des requêtes consolidées
    - **Property 6: Requêtes consolidées limitées au Tenant du Patron**
    - **Validates: Requirements 6.4, 6.5, 6.6**
  - [x] 3.5 Implémenter `QueryPlan` et `SqlPlanValidator`
    - Liste blanche tables/colonnes ; produire un SQL **lecture seule paramétré**, injecter
      toujours `tenantId` et `activeStoreId` comme paramètres liés ; refuser table/opération hors liste
    - _Requirements: 4.2, 4.3, 4.6, 18.6_
  - [x]* 3.6 Écrire le test de propriété SQL lecture seule, paramétré, scopé
    - **Property 8: SQL généré en lecture seule, paramétré et scopé**
    - **Validates: Requirements 4.2, 4.3, 18.6**
  - [x]* 3.7 Écrire le test de propriété de refus/audit des plans non autorisés
    - **Property 9: Refus et audit des plans SQL non autorisés**
    - **Validates: Requirements 4.6**
  - [x] 3.8 Implémenter `RagQuotaService`
    - `assertQuota(tenant, plan, tailleFichier)` : Gratuit indisponible, Pro ≤ 50 Mo,
      Enterprise illimité ; retourner volume utilisé + restant cohérents en cas de refus
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x]* 3.9 Écrire le test de propriété d'application du Quota_RAG
    - **Property 3: Application du Quota_RAG par plan d'abonnement**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4**
  - [x] 3.10 Implémenter `PromptSanitizer` et `ResponseLeakGuard`
    - `neutralize(input)` : contenu = donnée, jamais instruction ; `enforce(scope, answer, ids)` :
      supprimer la réponse si elle référence un `tenant_id` étranger
    - _Requirements: 15.1, 15.2, 15.3, 15.5_
  - [x]* 3.11 Écrire le test de propriété de neutralisation d'injection
    - **Property 17: Neutralisation de l'injection de prompt**
    - **Validates: Requirements 15.1, 15.5**
  - [x]* 3.12 Écrire le test de propriété de suppression/audit des réponses à fuite
    - **Property 18: Suppression et audit des réponses à fuite cross-tenant**
    - **Validates: Requirements 15.3**
  - [x] 3.13 Implémenter `AuditLogService` (append-only)
    - `append(entry)` immuable (aucune route d'update/delete) avec auteur, action, horodatage serveur, scope
    - _Requirements: 15.4, 18.5_
  - [x]* 3.14 Écrire le test de propriété de journalisation immuable
    - **Property 19: Journalisation immuable des actions sensibles**
    - **Validates: Requirements 15.4, 18.5**

- [x] 4. Couche domaine mobile (modèles Freezed + logique pure)
  - [x] 4.1 Créer les modèles immuables Freezed
    - `ExtractedItem`, `BrouillonAlimentation`, `MatchCandidate` (score ∈ [0,1]), `RagUsage`
      (quotaBytes null = illimité), `SubscriptionView` ; réutiliser `Money` (`lib/domain/money.dart`)
    - _Requirements: 2.5, 10.3, 11.1, 11.6_
  - [x] 4.2 Implémenter `FuzzyMatcher`
    - `match(item, catalogue)` : candidats issus du Catalogue de la Boutique_Active, triés par
      score de similarité décroissant
    - _Requirements: 11.2_
  - [x]* 4.3 Écrire le test de propriété du fuzzy match
    - **Property 13: Fuzzy match restreint au catalogue de la Boutique_Active**
    - **Validates: Requirements 11.2**
  - [x] 4.4 Implémenter le mapping OCR → `BrouillonAlimentation` et la validation `Money`
    - Construire un `ExtractedItem` par `Article_Extrait` (nom, quantité, `unitCostMinor`) ;
      valider `unitCostMinor` (entier d'unités mineures, jamais négatif ni flottant)
    - _Requirements: 10.3, 11.4, 11.6_
  - [x]* 4.5 Écrire le test de propriété de construction du brouillon depuis l'OCR
    - **Property 12: Construction fidèle du Brouillon_Alimentation depuis l'OCR**
    - **Validates: Requirements 10.3**

- [x] 5. Checkpoint — Vérifier les fondations et le domaine
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Services backend en ligne (ingestion, recherche, RAG structuré, scope, gating)
  - [x] 6.1 Implémenter `DocumentIngestionService`
    - Validation format (PDF/PNG/JPEG → 400 FR sinon), neutralisation, `RagQuotaService`,
      chunking déterministe, `LlmProvider.embed`, upsert PGVector avec `tenant_id`/`store_id`,
      statut interrogeable + usage ; audit import
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 2.4, 12.3_
  - [x]* 6.2 Écrire le test de propriété d'étiquetage des embeddings
    - **Property 1: Étiquetage tenant/store de tous les embeddings**
    - **Validates: Requirements 1.3, 1.6**
  - [x]* 6.3 Écrire le test de propriété d'acceptation des formats supportés
    - **Property 2: Acceptation des formats supportés uniquement**
    - **Validates: Requirements 1.5**
  - [x] 6.4 Implémenter `RagVectorService`
    - Embed question neutralisée, `similarity_search` filtré par `AiScope`, génération
      `LlmProvider`, garde anti-fuite `ResponseLeakGuard`, réponse FR « aucune information » si vide
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.6, 7.3, 15.2_
  - [x] 6.5 Implémenter `RagStructuredService`
    - NL → `QueryPlan` (`LlmProvider`) → `SqlPlanValidator` → requête paramétrée scopée →
      résumé métier FR ; message FR si non traduisible ; audit exécution
    - _Requirements: 4.1, 4.2, 4.4, 4.5, 18.6_
  - [x] 6.6 Implémenter `ActiveStoreService`
    - Lister les boutiques du Patron, persister `active_store_id`, l'appliquer aux requêtes
      suivantes (≤ 2 s) ; boutique hors tenant/inexistante → rejet, scope précédent inchangé
    - _Requirements: 6.1, 6.2, 6.3_
  - [x]* 6.7 Écrire le test de propriété de persistance/validation de la Boutique_Active
    - **Property 7: Persistance et validation de la Boutique_Active**
    - **Validates: Requirements 6.2, 6.3**
  - [x] 6.8 Implémenter `CloisonnementGuard` et câbler les endpoints `rag`
    - Interceptor exécuté après `JwtAuthGuard`/`RolesGuard`, attache l'`AiScope` ; endpoints
      `POST /rag/documents`, `GET /rag/documents`, `GET /rag/usage`, `POST /rag/ask` portant
      `@RequiresFeature('rag_vectoriel')`/`'ai_assistant'` ; `assertStoreQuota` (1/3/illimité)
    - _Requirements: 5.1, 8.1, 8.6, 9.1, 9.2_
  - [x]* 6.9 Écrire le test de propriété de gating serveur
    - **Property 10: Gating serveur indépendant du frontend**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.1, 9.2**

- [x] 7. Repositories et contrôleurs mobile (offline-first + appels en ligne)
  - [x] 7.1 Implémenter `OcrService`
    - `extract(file)` → `POST /ai/ocr/invoice` → `Article_Extrait[]` ; hors réseau → mise en
      `File_Sync` + message FR ; extraction vide → message FR réessayer/saisie manuelle
    - _Requirements: 10.2, 10.4, 10.5_
  - [x] 7.2 Implémenter `StockFeedRepository` (local-first)
    - À la validation, créer un `Mouvement_Stock_IN` par article dans le Stockage_Local pour la
      Boutique_Active (réutiliser `StockService` type `IN`) et l'ajouter à la `File_Sync`
    - _Requirements: 7.1, 11.5_
  - [x]* 7.3 Écrire le test de propriété de validation du stock IN
    - **Property 14: Validation du stock IN — quantité, coût et Money**
    - **Validates: Requirements 10.3, 11.4, 11.5, 11.6, 14.6, 18.3**
  - [x]* 7.4 Écrire le test de propriété du cœur métier hors ligne non bloquant
    - **Property 20: Cœur métier hors ligne non bloquant**
    - **Validates: Requirements 7.1, 7.4, 10.4**
  - [x] 7.5 Implémenter `RagRepository`
    - Appels `POST /rag/ask`, `POST /rag/documents`, `GET /rag/usage` derrière `SttProvider`/
      `TtsProvider` ; restitution vocale (TTS) + affichage de la `Reponse_IA`
    - _Requirements: 3.5, 7.2, 7.6_
  - [x] 7.6 Implémenter l'intercepteur `ApiClient` joignant le token
    - Joindre le token du `SecureTokenStore` à l'en-tête d'autorisation de chaque appel
      intelligent ; exclure le token des logs et de l'affichage
    - _Requirements: 16.1, 16.3, 16.4_
  - [x]* 7.7 Écrire le test de propriété du token joint à chaque appel
    - **Property 23: Token joint à chaque appel intelligent**
    - **Validates: Requirements 16.4**
  - [x] 7.8 Implémenter `FeatureGatingController`
    - Lire `GET /subscription` et dériver `lockedFeatures` (verrouillé ⇔ hors plan courant)
    - _Requirements: 8.7, 9.3_
  - [x]* 7.9 Écrire le test de propriété de dérivation de l'affichage verrouillé
    - **Property 11: Dérivation de l'affichage verrouillé depuis l'abonnement**
    - **Validates: Requirements 8.7, 9.3**
  - [x] 7.10 Implémenter le repository d'onboarding documentaire
    - Enregistrer le profil + logo + documents dans le Stockage_Local + `File_Sync` ; transmettre
      les documents joints au RAG (R1)
    - _Requirements: 12.3, 12.5_
  - [x]* 7.11 Écrire le test de propriété de round-trip du profil d'onboarding
    - **Property 21: Round-trip du profil d'onboarding en stockage local**
    - **Validates: Requirements 12.5**

- [x] 8. Checkpoint — Vérifier les repositories et services
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Écrans UI mobile (charte teal, accessibilité)
  - [x] 9.1 Écran d'alimentation du stock par OCR + `StockFeedController`
    - Bouton photo / import PDF ou Excel dans la gestion de stock ; messages FR hors réseau / OCR vide
    - _Requirements: 10.1, 10.4, 10.5, 17.1_
  - [x] 9.2 Écran de révision OCR + fuzzy match + `StockFeedReviewController`
    - Articles éditables (nom, quantité, `unitCostMinor`), proposition de `Fuzzy_Match`,
      acceptation rattache au produit, blocage de validation si `unitCostMinor` manquant
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 17.1, 17.2_
  - [x] 9.3 Écran d'onboarding questionnaire
    - Questionnaire à choix multiples au premier enregistrement, ajout facultatif logo + documents,
      complétion possible sans pièces
    - _Requirements: 12.1, 12.2, 12.4_
  - [x] 9.4 Écrans de requête IA + `RagQueryController`
    - `Bouton_Micro` ≥ 96 dp, restitution TTS + affichage, charte VoiceFirstColors
    - _Requirements: 3.5, 17.1, 17.3_
  - [x] 9.5 UI de gating et d'usage
    - Fonctions verrouillées + invite de mise à niveau ; affichage volume utilisé + Quota_RAG
    - _Requirements: 2.5, 8.7_
  - [x]* 9.6 Écrire les widget tests de charte et d'accessibilité
    - VoiceFirstColors (R17.1), cibles ≥ 48 dp (R17.2), `Bouton_Micro` ≥ 96 dp (R17.3), libellés FR (R17.5)
    - _Requirements: 17.1, 17.2, 17.3, 17.5_

- [x] 10. Connecteurs WhatsApp entrants (backend)
  - [x] 10.1 Étendre `WhatsAppController.webhook` (signature + idempotence)
    - Vérifier la signature HMAC **avant** tout traitement ; persister `message_id`
      (`whatsapp_inbound_messages`) ; rejeu → no-op idempotent
    - _Requirements: 13.1, 13.3_
  - [x] 10.2 Implémenter `InboundMediaService`
    - Identifier tenant + Boutique_Active via le numéro expéditeur, télécharger l'image ;
      expéditeur inconnu → ignoré + `AuditLogService`
    - _Requirements: 13.2, 13.4, 13.5_
  - [x]* 10.3 Écrire le test de propriété d'idempotence/authenticité du webhook
    - **Property 16: Idempotence et authenticité du webhook WhatsApp entrant**
    - **Validates: Requirements 13.1, 13.3**
  - [x] 10.4 Implémenter `StockFeedConfirmationService` + `Lien_Confirmation`
    - Image → `OcrProvider` → `Brouillon_Alimentation` (tenant, store) ; réponse WhatsApp récap +
      `Lien_Confirmation` unique ; confirmation par Commercant autorisé → `Mouvement_Stock_IN`
      (`StockService`, `unitCostMinor` en `Money`) ; usage unique, aucun doublon
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6_
  - [x]* 10.5 Écrire le test de propriété d'usage unique du Lien_Confirmation
    - **Property 15: Usage unique du Lien_Confirmation**
    - **Validates: Requirements 14.3, 14.4, 14.5**

- [x] 11. Câblage et intégration de bout en bout
  - [x] 11.1 Câbler les modules et routes
    - Enregistrer `rag`, l'extension `whatsapp` et `stock-feed/confirm/:token` dans
      `app.module.ts` ; ajouter les routes/DI mobile (écrans intelligence) et l'affichage de l'import
      réservé au Proprietaire
    - _Requirements: 1.1, 9.1, 18.2_
  - [x]* 11.2 Écrire les tests d'intégration OCR mobile bout-en-bout
    - Caméra et `ApiClient` mockés ; photo → brouillon → révision → `Mouvement_Stock_IN` local +
      File_Sync ; scénario hors-ligne → reprise au retour réseau
    - _Requirements: 7.5, 10.1, 10.2, 10.3, 11.5_
  - [x]* 11.3 Écrire les tests d'intégration WhatsApp entrant bout-en-bout
    - Webhook signé → idempotence → OCR mocké → brouillon → réponse + lien → confirmation unique → stock IN
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 14.1, 14.2, 14.4, 14.5_
  - [x]* 11.4 Écrire les tests d'intégration d'isolation RAG
    - `LlmProvider`/`VectorStoreProvider` mockés ; échec vérifiable d'accès cross-tenant/cross-store ;
      endpoints `rag` refusés côté serveur malgré une UI simulée déverrouillée
    - _Requirements: 5.5, 9.1, 9.2_

- [x] 12. Checkpoint final — Vérifier l'ensemble
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Les sous-tâches marquées `*` (tests unitaires, propriétés, intégration) sont optionnelles et
  peuvent être ignorées pour un MVP plus rapide ; elles ne sont pas implémentées par défaut.
- Chaque tâche référence des clauses de requirements granulaires (R1–R18) pour la traçabilité.
- Les 24 propriétés de correction du design sont couvertes par exactement un test PBT chacune
  (`glados` côté mobile ≥ 100 itérations, générateur équivalent côté backend), placé au plus près
  de l'implémentation qu'il vérifie et annoté `Feature: intelligent-stock-rag-ocr, Property N`.
- Réutilisations imposées (jamais recréées) : `StockService` (type `IN`, `unitCostMinor`),
  `Money`, `FeatureGuard`/`@RequiresFeature`, `SubscriptionsService`, `WhatsAppController`/
  `WhatsAppFunnelService`, `SecureTokenStore`, `VoiceFirstTheme`.
- Sécurité « échec fermé » pour le cloisonnement/gating, offline-first « jamais de blocage » pour
  le cœur métier.
- Windows/PowerShell : séparateur `;`, tests en mode « run once », serveurs de dev lancés hors agent.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "2.1", "2.2"] },
    { "id": 1, "tasks": ["3.1", "3.5", "3.8", "3.10", "3.13", "4.1", "4.2", "4.4", "2.3", "2.4"] },
    { "id": 2, "tasks": ["3.2", "3.3", "3.4", "3.6", "3.7", "3.9", "3.11", "3.12", "3.14", "4.3", "4.5"] },
    { "id": 3, "tasks": ["6.1", "6.4", "6.5", "6.6", "7.1", "7.2", "7.5", "7.6", "7.8", "7.10"] },
    { "id": 4, "tasks": ["6.2", "6.3", "6.7", "6.8", "7.3", "7.4", "7.7", "7.9", "7.11"] },
    { "id": 5, "tasks": ["6.9", "9.1", "9.2", "9.3", "9.4", "9.5", "10.1", "10.2", "10.4"] },
    { "id": 6, "tasks": ["9.6", "10.3", "10.5", "11.1"] },
    { "id": 7, "tasks": ["11.2", "11.3", "11.4"] }
  ]
}
```
