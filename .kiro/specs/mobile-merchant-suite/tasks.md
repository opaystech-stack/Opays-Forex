# Implementation Plan — Suite Commerçant Mobile

## Overview

Ce plan câble l'application Flutter `apps/mobile` sur la logique métier du Backend NestJS en
respectant les trois piliers OpaysBiz (offline-first strict, IA-first, WhatsApp-natif) et la
simplicité radicale. L'implémentation s'appuie sur l'infrastructure déjà échafaudée (`ApiClient`,
`AppDatabase` Drift, `SyncClient`, `AppTheme`, Riverpod, `Money`, `SaleCalculator`) et progresse de
façon incrémentale : socle de données → domaine pur → repositories offline-first → écrans →
synchronisation → sécurité transversale → câblage final.

Langage d'implémentation : **Dart / Flutter** (déjà fixé par la conception, aucun pseudocode).
Tests basés sur les propriétés : bibliothèque PBT Dart (`glados`), minimum 100 itérations par
propriété, un test par propriété, étiqueté `Feature: mobile-merchant-suite, Property {n}`.

## Tasks

- [x] 1. Étendre le socle de données et le helper d'écriture offline-first
  - [x] 1.1 Étendre le schéma Drift et la migration
    - Ajouter les tables `Stores`, `Credits`, `CreditPayments`, `CommerceProfile`
    - Ajouter les colonnes `storeId` (Products/Customers/Sales), `whatsapp` (Customers),
      `saleType` / `paymentMethod` (Sales) ; montants en entiers `*Minor` + devise
    - Écrire la migration de schéma Drift et régénérer `app_database.g.dart`
    - Fichier : `lib/core/db/app_database.dart`
    - _Requirements: 10.6, 12.5, 13.1, 14.1, 14.5_
  - [x] 1.2 Définir les entités domain immuables (Freezed)
    - `Store`, `Customer`, `Credit`, `CreditPayment`, `CartLine`, `SaleDraft`, `SaleResult`,
      `CommerceProfile`
    - Invariants : `principalMinor > 0`, montants `*Minor` avec devise explicite
    - Fichiers : `lib/domain/entities/*.dart`
    - _Requirements: 3.2, 13.1, 14.1, 15.1_
  - [x] 1.3 Implémenter le helper d'écriture offline-first
    - `LocalWrite` : persistance locale puis `enqueue` PendingSync, exactement une entrée par
      enregistrement affecté, `id` UUID stable réutilisé comme clé de sync (idempotence)
    - Fichier : `lib/core/sync/local_write.dart`
    - _Requirements: 4.4, 10.1, 13.1, 14.1, 15.3, 17.1_
  - [x]* 1.4 Écrire le test de propriété pour l'écriture locale + File_Sync
    - **Property 8: Écriture locale d'abord puis mise en File_Sync**
    - **Validates: Requirements 4.4, 10.1, 13.1, 14.1, 15.3, 17.1**

- [x] 2. Authentification & session
  - [x] 2.1 Implémenter `PhoneValidator` (domain)
    - Accepter le format international à indicatif pays (`+243...`), rejeter sinon
    - Fichier : `lib/features/auth/domain/phone_validator.dart`
    - _Requirements: 1.2_
  - [x]* 2.2 Écrire le test de propriété pour la validation du téléphone
    - **Property 1: Validation du format de téléphone international**
    - **Validates: Requirements 1.2**
  - [x] 2.3 Implémenter `AuthRepository`
    - `register` → `POST /auth/register`, `login` → `POST /auth/login`, `hasValidSession`,
      `logout` ; persistance des tokens dans `flutter_secure_storage` ; message « compte existe
      déjà » (R1.4)
    - Fichier : `lib/features/auth/data/auth_repository.dart`
    - _Requirements: 1.1, 1.3, 1.4, 2.1, 2.2, 2.4_
  - [x] 2.4 Implémenter la validation des champs d'inscription côté client
    - Bloquer la soumission et signaler le champ en français avant tout appel `POST /auth/register`
    - _Requirements: 1.5_
  - [x]* 2.5 Écrire le test de propriété pour les champs obligatoires d'inscription
    - **Property 2: Validation des champs obligatoires d'inscription**
    - **Validates: Requirements 1.5**
  - [x] 2.6 Implémenter la gestion d'échec de connexion
    - Message générique français (sans révéler le champ), aucun token conservé, rester sur l'écran
    - _Requirements: 2.3_
  - [x]* 2.7 Écrire le test de propriété pour l'échec de connexion
    - **Property 3: Échec de connexion sans conservation de token ni divulgation**
    - **Validates: Requirements 2.3**
  - [x] 2.8 Implémenter le filtrage des secrets (logs + UI)
    - Exclure mot de passe et tokens de toute journalisation et de tout texte affiché
    - Fichiers : intercepteur/couche log de `lib/core/network/api_client.dart`
    - _Requirements: 2.5, 18.5_
  - [x]* 2.9 Écrire le test de propriété pour l'absence de secrets exposés
    - **Property 4: Aucun secret journalisé ni affiché**
    - **Validates: Requirements 2.5, 18.5**
  - [x] 2.10 Câbler `SessionController` et les écrans login/register
    - Reprise de session si tokens valides (R2.4), libellés en français (R1.6, R2.x)
    - Fichiers : `lib/features/auth/application/`, `lib/features/auth/presentation/`
    - _Requirements: 1.6, 2.2, 2.4_

- [x] 3. Onboarding & personnalisation
  - [x] 3.1 Implémenter `ProfileRepository`
    - Persister/relire le `CommerceProfile` dans le Stockage_Local ; appliquer les valeurs par
      défaut documentées aux questions facultatives ignorées
    - Fichier : `lib/features/profile/data/profile_repository.dart`
    - _Requirements: 3.2, 3.4_
  - [x]* 3.2 Écrire le test de propriété pour le round-trip du profil
    - **Property 5: Round-trip du Profil_Commerce en stockage local**
    - **Validates: Requirements 3.2**
  - [x]* 3.3 Écrire le test de propriété pour les valeurs par défaut documentées
    - **Property 7: Valeurs par défaut documentées pour les questions facultatives**
    - **Validates: Requirements 3.4**
  - [x] 3.4 Implémenter `ProfileConfigMapper` (domain)
    - Fonction totale : tout profil produit une configuration d'affichage valide et complète
    - Fichier : `lib/features/profile/domain/profile_config_mapper.dart`
    - _Requirements: 3.3_
  - [x]* 3.5 Écrire le test de propriété pour le mapping total du profil
    - **Property 6: Mapping total du Profil_Commerce vers la configuration d'affichage**
    - **Validates: Requirements 3.3**
  - [x] 3.6 Implémenter `OnboardingController`
    - Séquencer le questionnaire (type commerce + nombre d'employés), retour à la question
      précédente (R3.5), bloquer la progression tant que le questionnaire ne s'affiche pas (R3.6)
    - _Requirements: 3.1, 3.5, 3.6_

- [x] 4. Checkpoint — socle, auth et onboarding
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Cold-start stock / OCR
  - [x] 5.1 Implémenter l'abstraction `OcrService`
    - `extractFromFile(file)` et `extractFromPhoto(image)` → `POST /ai/ocr/invoice`
    - Fichier : `lib/features/cold_start/data/ocr_service.dart`
    - _Requirements: 4.2, 5.2_
  - [x] 5.2 Implémenter `ColdStartController`
    - Proposer import fichier (Excel/PDF) ou photo (R4.1, R5.1) ; afficher la liste extraite pour
      révision (R4.3, R5.3) ; hors réseau, enfiler la demande d'extraction et informer (R5.4) puis
      notifier au retour réseau (R5.5) ; message si extraction vide (R4.5) ; skip possible (R5.6)
    - _Requirements: 4.1, 4.3, 4.5, 5.1, 5.3, 5.4, 5.5, 5.6_
  - [x] 5.3 Implémenter `CatalogRepository`
    - À la confirmation de la liste révisée : insérer les produits localement + créer les entrées
      File_Sync correspondantes
    - Fichier : `lib/features/cold_start/data/catalog_repository.dart`
    - _Requirements: 4.4_
  - [x]* 5.4 Écrire les tests d'exemple OCR (wiring + extraction vide + notification)
    - Mock `OcrService`/réseau ; vérifier l'enfilement hors-ligne et le message d'extraction vide
    - _Requirements: 4.5, 5.4, 5.5_

- [x] 6. Espace Admin — Sélecteur multi-boutiques
  - [x] 6.1 Implémenter `StoreSelectorController` + `ActiveStoreProvider`
    - Lister les Boutiques du Tenant, basculer la Boutique_Active depuis le Stockage_Local sans
      chargement réseau bloquant (R6.2, R6.3), afficher le nom en permanence (R6.4), auto-sélection
      si une seule Boutique (R6.6)
    - Fichiers : `lib/features/admin/stores/application/`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.6_
  - [x] 6.2 Appliquer le filtrage d'isolation par Boutique/Tenant
    - Restreindre l'affichage aux seules Boutiques du Tenant authentifié
    - _Requirements: 6.5_
  - [x]* 6.3 Écrire le test d'exemple d'auto-sélection mono-boutique
    - Vérifier qu'une seule Boutique devient Boutique_Active sans présenter de choix
    - _Requirements: 6.6_

- [x] 7. Espace Admin — Employés & rôles
  - [x] 7.1 Implémenter `EmployeesRepository`
    - `list()` → `GET /employees`, `create(role)` → `POST /employees`,
      `updateRole(id, role)` → `PATCH /employees/:id` ; restriction aux employés du Tenant
    - Fichier : `lib/features/admin/employees/data/employees_repository.dart`
    - _Requirements: 7.1, 7.2, 7.3, 7.6_
  - [x] 7.2 Implémenter `InvitationService`
    - Générer un code d'invitation ou un Lien_Commande WhatsApp de rattachement
    - _Requirements: 7.4_
  - [x] 7.3 Appliquer la visibilité RBAC de la gestion des employés
    - Masquer la gestion si le Role n'est pas Proprietaire, afficher uniquement les fonctions
      autorisées
    - _Requirements: 7.5_

- [x] 8. Espace Admin — Abonnement & fonctions premium
  - [x] 8.1 Implémenter `SubscriptionRepository`
    - `current()` → `GET /subscription`, `plans()` → `GET /subscription/plans`,
      `change(plan)` → `POST /subscription/change` ; afficher limites d'usage vs quotas (R8.6)
    - Fichier : `lib/features/subscription/data/subscription_repository.dart`
    - _Requirements: 8.1, 8.2, 8.4, 8.5, 8.6_
  - [x] 8.2 Implémenter `PremiumGate` (domain)
    - Marquer une fonction verrouillée ssi non incluse dans le plan courant ; verrouillée mais
      tactile (déclenche l'invite de mise à niveau)
    - Fichier : `lib/features/subscription/domain/premium_gate.dart`
    - _Requirements: 8.3_
  - [x]* 8.3 Écrire le test de propriété pour le verrouillage premium
    - **Property 13: Verrouillage des Fonctions_Premium selon le plan**
    - **Validates: Requirements 8.3**
  - [x] 8.4 Implémenter l'invite de mise à niveau et l'affichage du plan
    - Indicateur grisé + cadenas (R8.3), invite via `POST /subscription/change` (R8.4, R8.5)
    - _Requirements: 8.3, 8.4, 8.5_

- [x] 9. Espace Admin — Verrou réglementaire Assurance
  - [x] 9.1 Implémenter `InsuranceLockView`
    - Module grisé + cadenas (R9.1), mention réglementaire française à proximité (R9.2), toute
      activation réaffiche la mention et maintient le module non souscriptible (R9.3), bloque
      l'activation si la mention ne peut être affichée (R9.4), aucune soumission possible (R9.5)
    - Fichier : `lib/features/insurance/presentation/insurance_lock_view.dart`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_
  - [x]* 9.2 Écrire le test de propriété pour l'absence de souscription Assurance
    - **Property 14: Aucune soumission de souscription Assurance**
    - **Validates: Requirements 9.5**

- [x] 10. Caisse / Vente & décrément de stock
  - [x] 10.1 Implémenter `StockService` (domain)
    - Appliquer le décrément, signaler un stock insuffisant sans bloquer l'enregistrement
    - Fichier : `lib/features/pos/domain/stock_service.dart`
    - _Requirements: 10.2, 10.5_
  - [x] 10.2 Implémenter `SalesRepository`
    - Persister Vente + StockMovement localement avant tout réseau (R10.1), décrémenter
      immédiatement le stock (R10.2), enfiler Vente + mouvement même si stock insuffisant (R10.3),
      attribuer à la Boutique_Active et au Tenant (R10.6) ; réutiliser `SaleCalculator`
    - Fichier : `lib/features/pos/data/sales_repository.dart`
    - _Requirements: 10.1, 10.2, 10.3, 10.6_
  - [x]* 10.3 Écrire le test de propriété pour le décrément immédiat + mouvement enfilé
    - **Property 9: Décrément immédiat du stock et mouvement enfilé**
    - **Validates: Requirements 10.2, 10.3**
  - [x]* 10.4 Écrire le test de propriété pour l'attribution Boutique/Tenant
    - **Property 10: Attribution à la Boutique_Active et au Tenant**
    - **Validates: Requirements 10.6, 12.5, 14.5**
  - [x] 10.5 Implémenter `VoiceSaleController` et l'écran POS
    - Dictée vocale (`speech_to_text`) → panier, avertissement non bloquant si stock insuffisant
      (R10.5), aucun message « connexion requise » ni chargement bloquant (R10.4)
    - Fichiers : `lib/features/voice_sale/`, `lib/features/pos/presentation/`
    - _Requirements: 10.4, 10.5_
  - [x]* 10.6 Écrire le test de propriété pour l'absence d'UI réseau bloquante
    - **Property 15: Absence d'UI réseau bloquante hors-ligne**
    - **Validates: Requirements 10.4, 14.4, 17.4**

- [x] 11. Facturation & partage WhatsApp
  - [x] 11.1 Implémenter `InvoiceRepository`
    - `pdf(saleId)` → `GET /invoices/:id/pdf` ; hors réseau, enfiler la demande de Facture_PDF et
      informer (R11.5), notifier au retour réseau (R11.6)
    - Fichier : `lib/features/invoices/data/invoice_repository.dart`
    - _Requirements: 11.1, 11.5, 11.6_
  - [x] 11.2 Implémenter l'abstraction `WhatsAppShareService`
    - `shareInvoice`, `shareOrderLink`, `shareReminder` (deep link `wa.me` / partage natif)
    - Fichier : `lib/core/whatsapp/whatsapp_share_service.dart`
    - _Requirements: 11.4, 12.2, 16.3_
  - [x] 11.3 Implémenter `InvoiceView`
    - Afficher la Facture_PDF avec son QR_Code (R11.2) et le bouton « Partager sur WhatsApp »
      déclenchant le partage (R11.3, R11.4)
    - _Requirements: 11.2, 11.3, 11.4_
  - [x]* 11.4 Écrire les tests d'exemple de facturation (wiring + branche hors-ligne)
    - Mock réseau ; vérifier `GET /invoices/:id/pdf`, l'enfilement et la notification
    - _Requirements: 11.1, 11.5, 11.6_

- [x] 12. Liens de commande WhatsApp
  - [x] 12.1 Implémenter `OrderLinkRepository`
    - `create(productId)` → `POST /stores/order-links`, `listMine()` → `GET /stores/order-links` ;
      restriction à la Boutique_Active du Tenant
    - Fichier : `lib/features/order_links/data/order_link_repository.dart`
    - _Requirements: 12.1, 12.3, 12.5_
  - [x] 12.2 Implémenter le partage et la gestion d'échec
    - Partage WhatsApp en une action (R12.2) ; message français + nouvelle tentative si échec de
      création (R12.4)
    - _Requirements: 12.2, 12.4_

- [x] 13. Base clients
  - [x] 13.1 Implémenter `CustomersRepository`
    - `create(name, phone, whatsapp)` → local + File_Sync via `POST /customers` (R13.1) ;
      `list()` depuis le Stockage_Local pour la Boutique_Active (R13.2) ; restriction au Tenant
    - Fichier : `lib/features/customers/data/customers_repository.dart`
    - _Requirements: 13.1, 13.2, 13.5_
  - [x] 13.2 Implémenter `WalkInCustomer` (domain)
    - Attribuer une Vente à un Client_Passage sans création de fiche
    - _Requirements: 13.3_
  - [x] 13.3 Implémenter le conditionnement des actions WhatsApp client
    - Conserver la fiche sans numéro WhatsApp mais désactiver les actions de partage
    - _Requirements: 13.4_
  - [x]* 13.4 Écrire le test de propriété pour le conditionnement WhatsApp
    - **Property 19: Conditionnement des actions WhatsApp à la présence du numéro**
    - **Validates: Requirements 13.4, 16.4**

- [x] 14. Crédits & remboursements
  - [x] 14.1 Implémenter `CreditMath` (domain)
    - Solde restant = montant prêté − somme remboursements (R15.4) ; rejeter montant ≤ 0 (R14.3) ;
      rejeter remboursement > solde restant (R15.5)
    - Fichier : `lib/features/credits/domain/credit_math.dart`
    - _Requirements: 14.3, 15.4, 15.5_
  - [x]* 14.2 Écrire le test de propriété pour la validation du montant de prêt
    - **Property 16: Validation du montant de prêt strictement positif**
    - **Validates: Requirements 14.3**
  - [x]* 14.3 Écrire le test de propriété pour la cohérence du solde
    - **Property 17: Solde de crédit cohérent**
    - **Validates: Requirements 15.1, 15.4**
  - [x]* 14.4 Écrire le test de propriété pour le rejet de remboursement excédentaire
    - **Property 18: Rejet d'un remboursement supérieur au solde**
    - **Validates: Requirements 15.5**
  - [x] 14.5 Implémenter `CreditsRepository`
    - `create(customerId, amount)` → local + File_Sync via `POST /credits` (R14.1) ;
      `list()` → `GET /credits` avec solde (R15.1) ; `detail(id)` → `GET /credits/:id` (R15.2) ;
      `addPayment(id, amount)` → local + File_Sync via `POST /credits/:id/payments` (R15.3) ;
      attribution Client/Boutique/Tenant (R14.2, R14.5) ; recalcul du solde (R15.4)
    - Fichier : `lib/features/credits/data/credits_repository.dart`
    - _Requirements: 14.1, 14.2, 14.5, 15.1, 15.2, 15.3, 15.4_
  - [x] 14.6 Implémenter `ReminderMessageBuilder` (domain)
    - Générer un message de relance en français incluant le nom du Client et le solde restant
    - Fichier : `lib/features/credits/domain/reminder_message_builder.dart`
    - _Requirements: 16.2_
  - [x]* 14.7 Écrire le test de propriété pour le contenu du message de relance
    - **Property 20: Contenu du message de relance**
    - **Validates: Requirements 16.2**
  - [x] 14.8 Implémenter le bouton « Relancer sur WhatsApp »
    - Afficher si retard de remboursement (R16.1), déclencher le partage vers le numéro du Client
      (R16.3), désactiver si pas de numéro WhatsApp (R16.4)
    - _Requirements: 16.1, 16.3, 16.4_

- [x] 15. Checkpoint — parcours métier (POS, factures, clients, crédits)
  - Ensure all tests pass, ask the user if questions arise.

- [x] 16. Synchronisation offline-first
  - [x] 16.1 Implémenter `SyncQueueRepository`
    - Lecture FIFO de `PendingSync`, purge des éléments confirmés, conservation/retry des échecs
    - Fichier : `lib/core/sync/sync_queue_repository.dart`
    - _Requirements: 17.2, 17.5_
  - [x] 16.2 Garantir l'ordre push-avant-pull dans le cycle `SyncClient`
    - `POST /sync/push` puis `GET /sync/pull?since=lastSyncAt`, sync opportuniste à la détection
      réseau
    - Fichier : `lib/core/sync/sync_client.dart`
    - _Requirements: 17.2_
  - [x]* 16.3 Écrire le test de propriété pour l'ordre push-avant-pull
    - **Property 22: Ordre push-avant-pull à chaque cycle de synchronisation**
    - **Validates: Requirements 17.2**
  - [x]* 16.4 Écrire le test de propriété pour la persistance/retry des modifications
    - **Property 23: Persistance et retry des modifications non confirmées**
    - **Validates: Requirements 17.5**
  - [x] 16.5 Implémenter `SyncStatusController`
    - Indicateur de statut de synchronisation non bloquant
    - _Requirements: 17.3_
  - [x] 16.6 Implémenter la résolution de conflits
    - Traiter `applied | skipped | conflict`, signaler `needsReview` via l'indicateur non bloquant,
      échec silencieux sans message bloquant (R17.6)
    - Fichier : `lib/core/sync/sync_client.dart`
    - _Requirements: 17.5, 17.6_

- [x] 17. Sécurité multi-tenant & RBAC transversal
  - [x] 17.1 Implémenter l'utilitaire de visibilité RBAC
    - Rendre une fonction visible/active ssi le Role l'autorise, sinon masquée/désactivée
    - Fichier : `lib/core/auth/rbac_gate.dart`
    - _Requirements: 7.5, 18.3_
  - [x]* 17.2 Écrire le test de propriété pour la visibilité RBAC
    - **Property 12: Visibilité des fonctions selon le rôle (RBAC)**
    - **Validates: Requirements 7.5, 18.3**
  - [x] 17.3 Garantir l'injection du token sur chaque appel Backend
    - Intercepteur Dio joignant le token d'autorisation à chaque requête authentifiée
    - Fichier : `lib/core/network/api_client.dart`
    - _Requirements: 18.1_
  - [x]* 17.4 Écrire le test de propriété pour le token sur chaque appel
    - **Property 21: Token d'authentification sur chaque appel Backend**
    - **Validates: Requirements 18.1**
  - [x] 17.5 Implémenter la gestion du rejet d'autorisation (403)
    - Message français « action non autorisée pour le Role courant »
    - _Requirements: 18.4_
  - [x] 17.6 Consolider le filtrage d'isolation tenant/boutique des repositories
    - Centraliser le filtre par Tenant + Boutique_Active appliqué par tous les repositories
      (boutiques, employés, clients, ventes, stock, crédits)
    - _Requirements: 6.3, 6.5, 7.6, 13.2, 13.5, 14.2, 18.2_
  - [x]* 17.7 Écrire le test de propriété pour l'isolation multi-tenant/boutique
    - **Property 11: Isolation multi-tenant et multi-boutique de l'affichage**
    - **Validates: Requirements 6.3, 6.5, 7.6, 13.2, 13.5, 14.2, 18.2**

- [x] 18. Charte graphique & accessibilité
  - [x] 18.1 Vérifier/étendre les tokens `AppTheme`
    - Fond `#FFFFFF`/`#F4F6F8` (R19.1), texte `#032B5B` (R19.2), accents `#00B4D8`/`#007BFF`
      (R19.3), coins arrondis 16 px + ombres douces (R19.4)
    - Fichier : `lib/core/theme/app_theme.dart`
    - _Requirements: 19.1, 19.2, 19.3, 19.4_
  - [x] 18.2 Appliquer les règles transversales d'accessibilité
    - Cibles tactiles ≥ 48 dp (R19.5), contraste ≥ 4.5:1 (R19.6), libellés en français quel que
      soit le réglage de langue, sans bascule de langue (R19.7)
    - _Requirements: 19.5, 19.6, 19.7_
  - [x]* 18.3 Écrire les tests widget de charte et d'accessibilité
    - Tokens du thème, mesure des cibles tactiles ≥ 48 dp, ratio de contraste ≥ 4.5:1, français
      sous plusieurs locales
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7_

- [x] 19. Câblage final & tests d'intégration
  - [x] 19.1 Câbler toutes les fonctionnalités dans la navigation de l'application
    - Intégrer auth/onboarding/cold-start/admin/POS/factures/liens/clients/crédits/sync dans
      `main.dart` et le routeur, avec providers Riverpod et application du RBAC
    - Fichiers : `lib/main.dart`, `lib/core/providers.dart`
    - _Requirements: 1.3, 2.2, 6.4, 18.1, 18.3_
  - [x]* 19.2 Étendre les tests d'intégration offline-first
    - Parcours vente hors-ligne → File_Sync → sync au retour réseau ; création crédit +
      remboursement hors-ligne ; bascule de Boutique_Active
    - Fichier : `integration_test/app_test.dart`
    - _Requirements: 17.1, 17.2, 17.4, 17.5_
  - [x]* 19.3 Écrire le test d'intégration d'isolation cross-tenant
    - Vérifier qu'une tentative d'accès cross-tenant échoue (attendu)
    - _Requirements: 18.2_
  - [x]* 19.4 Écrire le test de performance de synchronisation
    - 1000 transactions synchronisées < 30 s sur réseau 3G (mock throttlé)
    - _Requirements: 17.2_

- [x] 20. Checkpoint final — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Les tâches marquées `*` sont optionnelles (tests) et peuvent être ignorées pour un MVP plus rapide.
- Chaque tâche référence des sous-exigences précises pour la traçabilité.
- Les checkpoints assurent une validation incrémentale (mode `flutter test` « run once », jamais
  `--watch` en agent).
- Les tests de propriété (PBT, `glados`, ≥ 100 itérations) valident les 23 propriétés universelles ;
  les tests d'exemple/widget couvrent le wiring REST, la navigation et la charte UI.
- Le métier critique (décrément de stock, solde de crédit, conflits de sync) reste explicite et
  testé dans la couche `domain`/`data`, en miroir du Backend, jamais délégué à l'IA.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1", "3.4", "5.1", "8.2", "9.1", "11.2", "13.2", "14.1", "16.5", "17.1", "17.3", "17.5", "18.1"] },
    { "id": 1, "tasks": ["1.3", "2.2", "2.8", "3.5", "8.3", "9.2", "14.2", "14.3", "14.4", "14.6", "17.2", "17.4", "18.2"] },
    { "id": 2, "tasks": ["1.4", "2.3", "2.4", "2.9", "3.1", "5.3", "6.1", "7.1", "8.1", "10.1", "11.1", "12.1", "13.1", "14.5", "14.7", "16.1", "18.3"] },
    { "id": 3, "tasks": ["2.5", "2.6", "2.10", "3.2", "3.3", "3.6", "5.2", "6.2", "6.3", "7.2", "7.3", "8.4", "10.2", "13.3", "16.2", "16.4", "17.6"] },
    { "id": 4, "tasks": ["2.7", "5.4", "10.3", "10.4", "10.5", "11.3", "12.2", "13.4", "14.8", "16.3", "16.6", "17.7"] },
    { "id": 5, "tasks": ["10.6", "11.4", "19.1"] },
    { "id": 6, "tasks": ["19.2", "19.3", "19.4"] }
  ]
}
```
