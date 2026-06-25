# Implementation Plan — Réécriture mobile Expo (mobile-expo-rewrite)

## Overview

Ce plan convertit la conception (`design.md`) et les exigences (`requirements.md`) en une série
de tâches de codage incrémentales, chacune s'appuyant sur les précédentes et se terminant par le
câblage des composants. Il suit la stratégie de migration **phasée et non destructive**
Flutter → Expo :

- **Phase A — Archivage** (Req. 1)
- **Phase B — Initialisation Expo** (Req. 2)
- **Phase C — Socle offline-first** (Req. 3-9 : LocalDatabase chiffrée, repositories, File_Sync,
  moteur de sync, secure-store, auth/OTP, isolation multi-tenant, RBAC, gating)
- **Phase D — Fonctionnalités cœur** (Req. 10, 16, 17, 20, 21 : POS, factures/WhatsApp, clients,
  crédits, RAG, OCR de stock)
- **Phase E — UX Terrain V2 & nouveautés** (Req. 11-15, 18, 19, 22 : charte visuelle, tableaux de
  bord adaptatifs, prix négocié, dépenses, approvisionnement, Voice Gatekeeper, NLU, OHADA)

**Pile imposée** : TypeScript strict, Expo (SDK épinglé) + Expo Router, expo-sqlite + SQLCipher +
Drizzle derrière l'abstraction `LocalDatabase`, expo-secure-store, EAS Build/Update, gestionnaire
de paquets **npm** (workspaces). **Piliers non négociables** : offline-first strict, isolation
multi-tenant double niveau (tenant_id ET store_id), sécurité OWASP (SQL paramétré, tokens en
stockage sécurisé, base chiffrée), OHADA (montants en unités mineures entières + code devise ISO
4217, jamais de flottant), français d'abord.

**Tests basés sur les propriétés (PBT)** : bibliothèque **fast-check**, **minimum 100 itérations**
par test, **une seule** test de propriété par propriété de conception (Property 1 à 59). Chaque
test PBT porte le commentaire de traçabilité :
`// Feature: mobile-expo-rewrite, Property {numéro}: {texte de la propriété}`

## Tasks

### Phase A — Archivage du code Flutter historique

- [x] 1. Archiver le code Flutter historique de façon non destructive
  - [x] 1.1 Documenter et archiver/retirer le code Flutter historique
    - Consigner dans `apps/mobile/README.md` la référence git vérifiable (tag/SHA) du
      `Code_Flutter_Historique`, ainsi que le statut d'archive { retiré, archivé } des trois specs
      historiques (`mobile-merchant-suite`, `mobile-voice-first-ui`, `mobile-ux-terrain-v2`)
    - Si la référence git est intégralement vérifiable : retirer le code Flutter de `apps/mobile`
      et laisser le dossier prêt pour la réécriture Expo ; sinon déplacer le code vers
      `apps/mobile-flutter-archive` plutôt que de le supprimer
    - En cas d'échec du retrait/archivage : restaurer l'état antérieur sans suppression partielle
      et signaler la cause de l'échec
    - Préserver `packages/shared-types` sans aucune modification
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x]* 1.2 Écrire les tests d'exemple de migration/archivage
    - Vérifier que `apps/mobile/README.md` consigne la référence git et le statut des trois specs
    - Vérifier que `packages/shared-types` reste inchangé
    - Simuler un échec de retrait/archivage et vérifier la restauration sans suppression partielle
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

### Phase B — Initialisation du projet Expo

- [x] 2. Initialiser le projet Expo TypeScript strict avec Expo Router et l'outillage
  - [x] 2.1 Initialiser le projet Expo et la navigation
    - Créer le projet Expo dans `apps/mobile` en TypeScript **strict**, avec une version stable
      **épinglée** du SDK Expo (pas de plage de versions)
    - Configurer Expo_Router comme **unique** source de définition des routes (routage par fichiers
      sous `app/`)
    - Importer les DTO/types depuis `packages/shared-types` sans copie locale ni redéfinition
    - Configurer `tsconfig` strict ; la compilation doit échouer le build sur toute erreur de type
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 2.2 Configurer EAS Build et EAS Update
    - Définir un profil EAS_Build de développement et un profil de production produisant un
      artefact Android installable (.apk/.aab)
    - Définir les canaux EAS_Update liés aux profils EAS_Build
    - _Requirements: 2.6, 2.7_

  - [x] 2.3 Mettre en place l'outillage de test
    - Intégrer Jest + React Native Testing Library en mode exécution unique (run once)
    - Intégrer fast-check pour les tests basés sur les propriétés
    - Câbler le code de sortie de la suite (0 si succès, ≠ 0 si au moins un échec)
    - _Requirements: 2.8, 2.9, 2.10_

  - [x]* 2.4 Écrire les tests smoke d'initialisation
    - Vérifier SDK épinglé, Expo Router unique source de routes, compilation TS stricte
    - Injecter une erreur de type et vérifier l'échec de build (Req. 2.4)
    - Vérifier la réutilisation de `packages/shared-types` sans copie locale
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10_

### Phase C — Socle offline-first

- [x] 3. Implémenter les objets valeur monétaires et la validation transverse (domaine pur)
  - [x] 3.1 Implémenter `Money` et les validateurs
    - Implémenter `Money { amountMinor: number; currency: string }` en unités mineures entières
    - Implémenter `isValidAmount` (entier 1..999 999 999 999, jamais de flottant), `isValidIso4217`
      (3 lettres, code connu) et `addMoney` (erreur si devises différentes)
    - _Requirements: 10.4, 10.5, 12.2, 12.3, 22.4, 22.5_

  - [x]* 3.2 Écrire le test de propriété de validation montant + devise
    - **Property 25 : Validation montant + devise (unités mineures, ISO 4217)**
    - **Validates: Requirements 10.4, 10.5, 12.2, 12.3, 12.4, 21.4**

  - [x]* 3.3 Écrire le test de propriété de rejet d'addition inter-devises
    - **Property 59 : Rejet de l'addition inter-devises**
    - **Validates: Requirements 22.5**

- [x] 4. Implémenter la base locale chiffrée et le stockage sécurisé
  - [x] 4.1 Implémenter l'abstraction `LocalDatabase`
    - Implémenter `LocalDatabase` sur expo-sqlite + SQLCipher (clé `PRAGMA key`) + Drizzle ORM,
      avec migrations et `transaction<T>` atomique
    - Persister l'intégralité des données du commerçant sans limite de volume, survivant au
      redémarrage app/appareil
    - N'exécuter que des requêtes **paramétrées** (aucune concaténation de valeurs dans le SQL)
    - _Requirements: 3.1, 3.2, 3.7_

  - [x] 4.2 Implémenter `SecureTokenStore`
    - Lire/écrire les tokens exclusivement via expo-secure-store (Keystore Android)
    - Implémenter `getOrCreateDbKey()` (clé 256 bits générée au premier lancement)
    - _Requirements: 5.1, 5.2_

  - [x]* 4.3 Écrire les tests smoke chiffrement et SQL paramétré
    - Vérifier que l'ouverture du fichier DB sans clé ne donne pas de contenu lisible en clair
    - Contrôle statique/lint interdisant toute concaténation de valeurs dans le SQL
    - _Requirements: 3.2, 3.7_

- [x] 5. Implémenter le contexte multi-tenant et les repositories isolés
  - [x] 5.1 Implémenter `TenantContext` et `Repository<T>` générique
    - Injecter `TenantContext { tenantId, storeId }` dans chaque lecture/écriture
    - Filtrer toute requête par `tenant_id` ET `store_id` ; garde de requête rejetant toute donnée
      hors contexte et journalisant une tentative d'accès cross-tenant (entrée d'audit)
    - Indexer les tables sur `(tenant_id, store_id)`
    - _Requirements: 7.1, 7.3, 7.4_

  - [x]* 5.2 Écrire le test de propriété d'isolation multi-tenant
    - **Property 17 : Isolation multi-tenant double niveau**
    - **Validates: Requirements 7.1, 7.3, 16.7**

  - [x]* 5.3 Écrire le test de propriété de rejet d'accès cross-tenant + audit
    - **Property 18 : Rejet d'accès cross-tenant + audit**
    - **Validates: Requirements 7.4, 8.4**

  - [x]* 5.4 Écrire le test de propriété de round-trip de persistance locale
    - **Property 1 : Round-trip de persistance locale**
    - **Validates: Requirements 3.1**

  - [x]* 5.5 Écrire le test de propriété de round-trip de sérialisation
    - **Property 5 : Sérialisation paramétrée sans concaténation**
    - **Validates: Requirements 3.1, 4.1**

- [x] 6. Implémenter la File_Sync et l'écriture transactionnelle local-write-first
  - [x] 6.1 Implémenter `SyncQueueEntry` et l'enfilage transactionnel
    - Écrire l'opération métier **et** son entrée `File_Sync` dans une **même** transaction SQLite
      (rollback complet sur échec, aucune donnée partielle), confirmation en < 1 s
    - Garantir l'écriture locale avant toute tentative réseau ; aucune fonctionnalité métier
      n'affiche de message « connexion requise » ni d'écran de chargement bloquant
    - _Requirements: 3.3, 3.4, 3.5, 3.6_

  - [x]* 6.2 Écrire le test de propriété d'atomicité opération + entrée File_Sync
    - **Property 2 : Atomicité opération + entrée File_Sync**
    - **Validates: Requirements 3.4, 3.5, 14.5, 14.8**

  - [x]* 6.3 Écrire le test de propriété d'absence de dépendance réseau bloquante
    - **Property 3 : Aucune dépendance réseau bloquante hors ligne**
    - **Validates: Requirements 3.6, 10.7, 12.1, 13.5, 17.5, 20.3**

  - [x]* 6.4 Écrire le test de propriété d'écriture locale avant réseau
    - **Property 4 : Écriture locale avant toute tentative réseau**
    - **Validates: Requirements 3.3**

- [x] 7. Implémenter le moteur de synchronisation bidirectionnelle
  - [x] 7.1 Implémenter `SyncEngine` (upload avant download, reprise, statut)
    - Déclencher via NetInfo (connecté + non restreint WiFi le cas échéant) et File_Sync non vide,
      plus tâche `expo-background-fetch` ; uploader les modifs locales avant le download
    - Traiter `sale` et `stock_movement` avant `report` ; retirer les entrées confirmées dans la
      même session ; batching + compression gzip
    - Reprise jusqu'à 5 tentatives avec backoff exponentiel démarrant à 1 s (1,2,4,8,16 s) ;
      au-delà, état `error` sans perte + alerte ; indicateur non bloquant
      { synced, pending, syncing, error }
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.9_

  - [x] 7.2 Implémenter les règles de résolution de conflit
    - Ventes : conserver les deux ; stock : dernier-écrit-gagne + alerte responsable ; crédits :
      conserver les deux + alerte ; fiches produit : merge des champs modifiés
    - _Requirements: 4.6, 4.7, 4.8_

  - [x]* 7.3 Écrire le test de propriété d'ordre upload avant download
    - **Property 6 : Ordre upload avant download**
    - **Validates: Requirements 4.1**

  - [x]* 7.4 Écrire le test de propriété de retrait des entrées confirmées
    - **Property 7 : Retrait des entrées confirmées**
    - **Validates: Requirements 4.2**

  - [x]* 7.5 Écrire le test de propriété d'échéancier de reprise exponentiel borné
    - **Property 8 : Échéancier de reprise exponentiel borné**
    - **Validates: Requirements 4.3, 4.4**

  - [x]* 7.6 Écrire le test de propriété de priorité ventes/stock sur rapports
    - **Property 9 : Priorité ventes/stock sur rapports**
    - **Validates: Requirements 4.9**

  - [x]* 7.7 Écrire le test de propriété de conflit de ventes
    - **Property 10 : Conflit de ventes — conserver les deux**
    - **Validates: Requirements 4.6**

  - [x]* 7.8 Écrire le test de propriété de conflit de crédits
    - **Property 11 : Conflit de crédits — conserver les deux + alerte**
    - **Validates: Requirements 4.7, 21.6**

  - [x]* 7.9 Écrire le test de propriété de conflit de stock
    - **Property 12 : Conflit de stock — dernier-écrit-gagne + alerte**
    - **Validates: Requirements 4.8**

  - [x]* 7.10 Écrire le benchmark d'intégration de synchronisation
    - Synchroniser 1000 transactions en attente en < 30 s sur réseau 3G simulé (bridé)
    - _Requirements: 4.10_

- [x] 8. Checkpoint — socle de données
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Implémenter l'authentification OTP et l'onboarding express
  - [x] 9.1 Implémenter l'authentification OTP et la gestion sécurisée des tokens
    - Exiger un OTP à 6 chiffres (validité ≤ 5 min, ≤ 5 tentatives) avant d'accorder l'accès ;
      conserver les tokens (accès + rafraîchissement) exclusivement dans le Stockage_Securise
    - En cas d'OTP incorrect/expiré/trop de tentatives ou d'échec stockage : refuser l'accès,
      ne conserver aucun token, afficher un message d'erreur en français
    - Masquer la valeur des tokens dans tout log, message et toute sérialisation (marqueur de
      masquage)
    - _Requirements: 5.3, 5.4, 5.5, 5.6, 5.7_

  - [x]* 9.2 Écrire le test de propriété de décision d'accès OTP
    - **Property 15 : Décision d'accès OTP**
    - **Validates: Requirements 5.5, 5.6**

  - [x]* 9.3 Écrire le test de propriété d'isolation du stockage des tokens
    - **Property 13 : Isolation du stockage des tokens**
    - **Validates: Requirements 5.1, 5.2**

  - [x]* 9.4 Écrire le test de propriété de masquage des tokens
    - **Property 14 : Masquage des tokens (redaction)**
    - **Validates: Requirements 5.3, 5.4**

  - [x] 9.5 Implémenter l'onboarding express
    - Limiter l'onboarding à ≤ 3 champs obligatoires sur ≤ 2 écrans ; atteindre l'accueil
      opérationnel en < 3 s (parcours réalisable en 30 s)
    - Rejeter une saisie incomplète/invalide en conservant les données et en nommant les champs
      fautifs (message FR) ; rendre l'enrichissement Base_Connaissances optionnel et non bloquant
    - Afficher 100 % des libellés en français
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

  - [x]* 9.6 Écrire le test de propriété de validation d'onboarding
    - **Property 16 : Validation d'onboarding**
    - **Validates: Requirements 6.3**

- [x] 10. Implémenter le moteur RBAC à 7 rôles et la gestion des employés
  - [x] 10.1 Implémenter le moteur RBAC (refus par défaut)
    - Reconnaître exactement les 7 rôles ; autoriser une fonction si et seulement si un rôle du
      magasin actif l'accorde, refuser par défaut sinon ; recalculer au changement de magasin actif
    - Appliquer le RBAC hors ligne depuis les données de rôle persistées localement ; consigner une
      entrée d'audit sur refus (utilisateur, fonction, magasin, horodatage)
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

  - [x]* 10.2 Écrire le test de propriété de validité de l'ensemble des rôles
    - **Property 19 : Validité de l'ensemble des rôles RBAC**
    - **Validates: Requirements 8.1**

  - [x]* 10.3 Écrire le test de propriété d'autorisation par refus par défaut
    - **Property 20 : Autorisation RBAC par refus par défaut**
    - **Validates: Requirements 8.2, 8.3, 8.5, 19.6**

  - [x] 10.4 Implémenter la gestion des fiches employés
    - Permettre au Role_Patron de créer/modifier les employés et d'attribuer un rôle par magasin
      parmi les 7 rôles ; rejeter une création incomplète en nommant le champ manquant (FR)
    - _Requirements: 8.6, 8.7, 8.8_

  - [x]* 10.5 Écrire le test de propriété de validation de fiche employé
    - **Property 21 : Validation de fiche employé**
    - **Validates: Requirements 8.8**

- [x] 11. Implémenter le gating d'abonnement et le multi-magasins
  - [x] 11.1 Implémenter le moteur de gating
    - Implémenter `maxStores` (Free=1, Pro=5, Enterprise=∞), `canAddStore`, et le gating des
      fonctionnalités par palier ; blocage avec état conservé + invite de mise à niveau FR (< 2 s)
    - Évaluer hors ligne depuis l'état local (< 500 ms) ; défaut Free si absent/expiré ;
      réconcilier avec l'état backend faisant autorité
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [x]* 11.2 Écrire le test de propriété de limites de magasins par palier
    - **Property 22 : Limites de magasins par palier (gating)**
    - **Validates: Requirements 7.5, 9.1, 9.3**

  - [x]* 11.3 Écrire le test de propriété de gating des fonctionnalités
    - **Property 23 : Gating des fonctionnalités par palier**
    - **Validates: Requirements 9.2**

  - [x]* 11.4 Écrire le test de propriété de palier par défaut Free
    - **Property 24 : Palier par défaut Free**
    - **Validates: Requirements 9.5**

  - [x] 11.5 Implémenter le changement de magasin actif et l'ajout de magasin
    - Recharger les données filtrées par le store_id du magasin sélectionné en ≤ 1 000 ms ;
      autoriser l'ajout d'un magasin par le Role_Patron uniquement si le gating l'autorise, sinon
      refuser en conservant l'état et afficher la limite atteinte
    - _Requirements: 7.2, 7.5, 7.6_

- [x] 12. Checkpoint — auth, RBAC, gating
  - Ensure all tests pass, ask the user if questions arise.

### Phase D — Fonctionnalités cœur

- [x] 13. Implémenter le point de vente (POS) tactile/vocal et les mouvements de stock
  - [x] 13.1 Implémenter la création et la confirmation de vente
    - Permettre la création de vente par saisie tactile et par voix (via Voice_Gatekeeper) ;
      exprimer les montants en `Money` (entier 1..999 999 999 999 + ISO 4217), jamais de flottant
    - À la confirmation : enregistrer en local (< 2 s), décrémenter le stock du magasin actif, puis
      ajouter à la File_Sync ; parcours réalisable hors réseau en < 10 s sans « connexion requise »
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_

  - [x] 13.2 Gérer le stock insuffisant
    - Enregistrer néanmoins la vente si le stock local est insuffisant et émettre une alerte de
      stock au responsable
    - _Requirements: 10.9_

  - [x]* 13.3 Écrire le test de propriété de variation de stock par opération
    - **Property 26 : Variation de stock par opération**
    - **Validates: Requirements 10.6, 13.5**

  - [x]* 13.4 Écrire le test de propriété de vente malgré stock insuffisant
    - **Property 27 : Vente malgré stock insuffisant + alerte**
    - **Validates: Requirements 10.9**

- [x] 14. Implémenter les factures et le partage WhatsApp
  - [x] 14.1 Implémenter la génération de facture et le partage via `WhatsAppProvider`
    - Générer la facture à partir des données locales (< 3 s) avec id de vente, date/heure,
      identité commerçant/magasin, lignes (quantité + prix unitaire), montant total ; bloquer la
      génération si une donnée minimale manque (message nommant les manquants, aucune facture
      partielle)
    - Partager via l'abstraction `WhatsAppProvider` ; sur échec, message d'erreur et conservation
      locale de la facture
    - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5_

  - [x]* 14.2 Écrire le test de propriété de complétude de la facture
    - **Property 55 : Complétude de la facture générée**
    - **Validates: Requirements 20.1, 20.4**

  - [x]* 14.3 Écrire le test d'exemple d'échec de partage WhatsApp
    - Vérifier message d'erreur et conservation locale lorsque WhatsApp est absent/interrompu
    - _Requirements: 20.5_

- [x] 15. Implémenter les clients et les crédits
  - [x] 15.1 Implémenter les fiches clients
    - Persister une fiche client de nom non vide ≤ 100 caractères (< 1 s) ; rejeter un nom
      invalide en conservant les données et en nommant le champ (FR) ; afficher le solde dû en
      unités mineures + ISO 4217
    - _Requirements: 21.1, 21.2, 21.3_

  - [x]* 15.2 Écrire le test de propriété de validation du nom de client
    - **Property 56 : Validation du nom de client**
    - **Validates: Requirements 21.1, 21.2**

  - [x] 15.3 Implémenter les crédits et remboursements
    - Persister crédit/remboursement valide (< 1 s) + File_Sync ; rejeter si montant hors bornes,
      devise non ISO 4217, ou remboursement > solde dû, sans modifier solde ni File_Sync
      (message FR) ; conflit de crédits géré par le moteur de sync (tâche 7.2)
    - _Requirements: 21.4, 21.5_

  - [x]* 15.4 Écrire le test de propriété de validation crédit/remboursement avec solde
    - **Property 57 : Validation crédit / remboursement avec solde**
    - **Validates: Requirements 21.5**

- [x] 16. Implémenter l'écran de requête IA (RAG) à barre/micro unique
  - [x] 16.1 Implémenter l'interface IA et le client `SemanticQueryClient`
    - Présenter exactement une barre de recherche et un micro unique, sans aucun sélecteur de
      source ; transmettre la requête sans paramètre de source (délégation au Routeur_Semantique)
    - Présenter une liste continue unique des résultats (sans séparateur ni libellé de source) ;
      restreindre les résultats au tenant + magasin actifs ; afficher résultats/statut < 10 s ;
      sur indisponibilité/timeout, message d'erreur + conservation de la requête (réessai sans
      ressaisie) ; enrichissement Base_Connaissances limité au tenant actif
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8_

  - [x]* 16.2 Écrire le test de propriété de requête IA sans paramètre de source
    - **Property 45 : Requête IA sans paramètre de source**
    - **Validates: Requirements 16.3**

  - [x]* 16.3 Écrire le test de propriété de liste de résultats IA unifiée
    - **Property 46 : Liste de résultats IA unifiée**
    - **Validates: Requirements 16.4**

- [x] 17. Implémenter l'ingestion OCR du stock (File_OCR)
  - [x] 17.1 Implémenter la File_OCR et l'`OcrProvider`
    - Capturer (expo-image-picker JPEG/PNG) ou importer (expo-document-picker PDF/Excel) ; valider
      format et taille (≤ 10 Mo) ; rejeter le non conforme (message, aucune entrée ajoutée)
    - Ajouter l'entrée à la File_OCR persistée (< 2 s) sans dépendre du réseau ; conserver jusqu'à
      confirmation ; restaurer les entrées non confirmées au redémarrage
    - Sur échec de traitement : conserver et planifier jusqu'à 3 reprises espacées d'au moins 30 s ;
      après 3 échecs, marquer en échec + notifier, sans supprimer
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 17.9_

  - [x]* 17.2 Écrire le test de propriété de validation format/taille de fichier OCR
    - **Property 47 : Validation format/taille de fichier OCR**
    - **Validates: Requirements 17.3, 17.4**

  - [x]* 17.3 Écrire le test de propriété de persistance et restauration de la File_OCR
    - **Property 48 : Persistance et restauration de la File_OCR**
    - **Validates: Requirements 17.6, 17.7**

  - [x]* 17.4 Écrire le test de propriété de politique de reprise OCR
    - **Property 49 : Politique de reprise OCR**
    - **Validates: Requirements 17.8, 17.9**

- [x] 18. Checkpoint — fonctionnalités cœur
  - Ensure all tests pass, ask the user if questions arise.

### Phase E — UX Terrain V2 & nouveautés

- [x] 19. Implémenter la charte visuelle unifiée et l'accessibilité
  - [x] 19.1 Implémenter la source unique de Design_Tokens et le résolveur
    - Dériver tous les styles (couleurs Teal/Blanc/Navy, typographie, espacements, rayons,
      élévations) de `packages/design-system/tokens.ts`, sans valeur codée en dur
    - Résolveur de token avec repli par défaut + journalisation si clé absente (écran jamais
      bloqué) ; Mode_Vocal dérivant des mêmes tokens, sans seconde feuille de style
    - _Requirements: 18.1, 18.2, 18.3, 18.8_

  - [x] 19.2 Implémenter les contraintes d'accessibilité
    - Cibles tactiles ≥ 48 dp × 48 dp avec espacement ≥ 8 dp ; Bouton_Micro ≥ 96 dp × 96 dp ;
      ratios de contraste ≥ 4.5:1 (texte normal) et ≥ 3:1 (grand texte/composants)
    - _Requirements: 18.4, 18.5, 18.6, 18.7_

  - [x]* 19.3 Écrire le test de propriété d'appartenance à la palette
    - **Property 50 : Appartenance à la palette de la charte**
    - **Validates: Requirements 18.1**

  - [x]* 19.4 Écrire le test de propriété de résolution de token avec repli
    - **Property 51 : Résolution de token avec repli**
    - **Validates: Requirements 18.3**

  - [x]* 19.5 Écrire le test de propriété de ratios de contraste
    - **Property 52 : Ratios de contraste**
    - **Validates: Requirements 18.4, 18.5**

  - [x]* 19.6 Écrire le test de propriété de dimensions des cibles tactiles
    - **Property 53 : Dimensions des cibles tactiles**
    - **Validates: Requirements 18.6, 18.7**

- [x] 20. Implémenter les tableaux de bord adaptatifs au rôle
  - [x] 20.1 Implémenter le Tableau_Bord_Adaptatif et le Menu_Plus
    - Dériver les actions du/des rôle(s) du magasin actif (union dédupliquée en cas de cumul) :
      Role_Vendeur = { POS, dépense du jour, stock local, micro IA } sans graphique financier (règle
      maintenue même en cumul) ; Role_Magasinier, Role_Comptable, Role_Patron selon la conception
    - Placer les fonctions secondaires dans le Menu_Plus (respect RBAC + gating) ; aucun rôle
      reconnu → aucune action + message FR ; ajout de magasin bloqué par le gating → refus + message
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8, 19.9_

  - [x]* 20.2 Écrire le test de propriété de dérivation des actions du tableau de bord
    - **Property 54 : Dérivation des actions du tableau de bord adaptatif**
    - **Validates: Requirements 19.1, 19.8**

- [x] 21. Implémenter la politique de prix négocié
  - [x] 21.1 Implémenter le triplet de prix et le contrôle de prix
    - Gérer `PriceTriplet { cost, floor, initial }` avec invariant Prix_Revient ≤ Prix_Plancher ≤
      Prix_Initial (rejet sinon) ; masquer le Prix_Revient sur les écrans de vente
    - Appliquer le Prix_Initial par défaut ; `checkNegotiatedPrice` renvoie `blocked_below_floor`
      ssi prix < Prix_Plancher, sinon `allowed`
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_

  - [x] 21.2 Implémenter la Demande_Autorisation_Reduction
    - Afficher un bouton de demande au Role_Patron sur blocage ; demande accordée → autoriser la
      validation au prix négocié ; refusée → maintenir le blocage, conserver le prix, indiquer le
      refus ; une ligne en attente reste bloquée sans empêcher l'enregistrement local ni la
      validation des autres lignes (y compris hors ligne)
    - _Requirements: 11.6, 11.7, 11.8, 11.9_

  - [x]* 21.3 Écrire le test de propriété d'invariant du triplet de prix
    - **Property 28 : Invariant du triplet de prix**
    - **Validates: Requirements 11.1**

  - [x]* 21.4 Écrire le test de propriété de masquage du Prix_Revient
    - **Property 29 : Masquage du Prix_Revient à la vente**
    - **Validates: Requirements 11.2**

  - [x]* 21.5 Écrire le test de propriété de prix de vente par défaut
    - **Property 30 : Prix de vente par défaut**
    - **Validates: Requirements 11.3**

  - [x]* 21.6 Écrire le test de propriété de contrôle du prix négocié
    - **Property 31 : Contrôle du prix négocié vs Prix_Plancher**
    - **Validates: Requirements 11.4, 11.5**

  - [x]* 21.7 Écrire le test de propriété de transition d'autorisation de réduction
    - **Property 32 : Transition d'autorisation de réduction**
    - **Validates: Requirements 11.7, 11.8**

  - [x]* 21.8 Écrire le test de propriété d'isolation d'une ligne en attente
    - **Property 33 : Isolation d'une ligne en attente d'autorisation**
    - **Validates: Requirements 11.9**

- [x] 22. Implémenter le module dépenses
  - [x] 22.1 Implémenter la saisie et la persistance des dépenses
    - Trois modes de saisie : voix (Voice_Gatekeeper), OCR de reçu, formulaire tactile ; sur échec
      voix/OCR, basculer sur le formulaire en pré-remplissant les champs reconnus
    - Persister la Depense (< 1 s) + File_Sync sans réseau ; montant en unités mineures + ISO 4217
      (rejet/validation par les validateurs de la tâche 3.1) ; associer exactement une catégorie
      (défaut « Non catégorisé ») ; intégrer au calcul de la Marge_Nette et rendre interrogeable via
      le RAG_Structure
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9_

  - [x]* 22.2 Écrire le test de propriété de catégorie unique de dépense
    - **Property 34 : Catégorie unique de dépense**
    - **Validates: Requirements 12.7**

- [x] 23. Implémenter l'approvisionnement de stock
  - [x] 23.1 Implémenter la saisie d'Approvisionnement
    - Exiger exactement un des deux champs Pays_Import / Fournisseur (ou-exclusif) selon import
      étranger ou achat local ; quantité entier 1..999 999, coût unitaire entier 1..99 999 999 999
    - Sur validité : écrire en local (< 1 s), incrémenter le stock du magasin actif, ajouter à la
      File_Sync sans réseau ; sinon rejet sans modification de stock ni entrée File_Sync
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6_

  - [x]* 23.2 Écrire le test de propriété d'origine mutuellement exclusive
    - **Property 35 : Origine d'approvisionnement mutuellement exclusive**
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.6**

  - [x]* 23.3 Écrire le test de propriété de bornes de quantité et de coût
    - **Property 36 : Bornes de quantité et de coût d'approvisionnement**
    - **Validates: Requirements 13.4, 13.6**

- [x] 24. Implémenter le Voice Gatekeeper et le repli NLU local
  - [x] 24.1 Implémenter le `VoiceGatekeeper`
    - Produire un Brouillon_Vente ou Brouillon_Depense selon l'intention reconnue ; traiter le
      brouillon **uniquement en mémoire** tant qu'il n'est pas validé (aucune écriture/File_Sync)
    - À la validation : écrire en local + File_Sync (transaction) ; annulation → purge mémoire sans
      trace ; intention non reconnue/champ manquant → aucun brouillon persistable, invite à répéter ;
      échec d'écriture → conserver le brouillon en mémoire, signaler ; récapitulatif TTS FR (type,
      montant, article/quantité ou catégorie)
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9_

  - [x] 24.2 Implémenter le Parseur_NLU_Local et la résilience terrain
    - Basculer automatiquement sur le NLU local si latence réseau > 2 s ou absence de réseau, sans
      message « connexion requise » ni interruption ; produire un brouillon (< 3 s) conservant la
      transcription brute, champs non extraits marqués « à compléter » (aucune perte)
    - Sous le seuil de confiance (défaut 0,7), proposer 1 à 5 suggestions classées par proximité
      décroissante ; permettre la correction d'un champ unique sans recommencer la dictée
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6_

  - [x]* 24.3 Écrire le test de propriété de typage du brouillon Voice Gatekeeper
    - **Property 37 : Typage du brouillon Voice Gatekeeper**
    - **Validates: Requirements 14.1, 14.2, 14.3**

  - [x]* 24.4 Écrire le test de propriété de brouillon non validé en mémoire seulement
    - **Property 38 : Brouillon non validé en mémoire seulement**
    - **Validates: Requirements 14.4**

  - [x]* 24.5 Écrire le test de propriété d'annulation sans trace
    - **Property 39 : Annulation sans trace**
    - **Validates: Requirements 14.6**

  - [x]* 24.6 Écrire le test de propriété de contenu du récapitulatif TTS
    - **Property 40 : Contenu du récapitulatif TTS**
    - **Validates: Requirements 14.9**

  - [x]* 24.7 Écrire le test de propriété de repli automatique vers le NLU local
    - **Property 41 : Repli automatique vers le NLU local**
    - **Validates: Requirements 15.1, 15.2**

  - [x]* 24.8 Écrire le test de propriété de NLU local sans perte de donnée
    - **Property 42 : NLU local sans perte de donnée**
    - **Validates: Requirements 15.4**

  - [x]* 24.9 Écrire le test de propriété de suggestions de correction
    - **Property 43 : Suggestions de correction sous le seuil de confiance**
    - **Validates: Requirements 15.5**

  - [x]* 24.10 Écrire le test de propriété de correction d'un champ unique
    - **Property 44 : Correction d'un champ unique**
    - **Validates: Requirements 15.6**

- [x] 25. Implémenter la conformité OHADA de la rentabilité
  - [x] 25.1 Implémenter `netMarginByCurrency` et le rapport de rentabilité
    - Calculer la Marge_Nette par devise (Ventes − Dépenses, jamais d'addition inter-devises),
      indexée par code ISO 4217 ; présenter le résultat séparément pour chaque devise
    - Afficher dans des sections distinctes et libellées les mouvements de trésorerie d'une part,
      les éléments de profit (Ventes, Dépenses, Marge_Nette) d'autre part ; rejeter toute opération
      combinant des devises différentes (message FR), tous calculs en unités mineures entières
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5_

  - [x]* 25.2 Écrire le test de propriété de marge nette par devise
    - **Property 58 : Marge nette par devise (OHADA)**
    - **Validates: Requirements 22.1, 22.2, 22.4**

- [x] 26. Checkpoint final — câblage de bout en bout
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Les tâches marquées `*` (tests unitaires, de propriété, d'intégration et smoke) sont optionnelles
  et peuvent être ignorées pour un MVP plus rapide ; les tâches d'implémentation cœur ne le sont
  jamais.
- Chaque tâche référence des sous-exigences précises (clause par clause) pour la traçabilité.
- Les tests de propriété utilisent **fast-check** (≥ 100 itérations), **une seule** test par
  propriété de conception (Property 1 à 59), avec le commentaire de traçabilité
  `// Feature: mobile-expo-rewrite, Property {n}: {texte}`.
- La couche `domain` (pure, sans I/O) est testée directement par PBT ; la couche `data`
  (repositories, sync, files) est testée par PBT avec un `LocalDatabase` en mémoire et des
  providers réseau mockés (NetInfo, client API, WhatsApp/STT/OCR).
- Piliers transversaux appliqués à chaque tâche : offline-first strict (jamais de « connexion
  requise »), isolation multi-tenant double niveau, SQL paramétré (OWASP), montants en unités
  mineures entières + ISO 4217 (OHADA), français d'abord, gestionnaire de paquets npm.
- Les serveurs/builds longs (EAS, dev client) ne sont pas lancés en commande bloquante par l'agent.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4"] },
    { "id": 3, "tasks": ["3.1", "4.1", "4.2"] },
    { "id": 4, "tasks": ["3.2", "3.3", "4.3", "5.1"] },
    { "id": 5, "tasks": ["5.2", "5.3", "5.4", "5.5", "6.1"] },
    { "id": 6, "tasks": ["6.2", "6.3", "6.4", "7.1"] },
    { "id": 7, "tasks": ["7.2", "7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "7.9", "7.10", "9.1", "10.1", "11.1"] },
    { "id": 8, "tasks": ["9.2", "9.3", "9.4", "9.5", "10.2", "10.3", "10.4", "11.2", "11.3", "11.4", "11.5"] },
    { "id": 9, "tasks": ["9.6", "10.5", "13.1", "14.1", "15.1", "16.1", "17.1", "19.1", "21.1", "22.1", "23.1", "24.1"] },
    { "id": 10, "tasks": ["13.2", "13.3", "13.4", "14.2", "14.3", "15.2", "15.3", "16.2", "16.3", "17.2", "17.3", "17.4", "19.2", "21.2", "22.2", "23.2", "23.3", "24.2", "25.1"] },
    { "id": 11, "tasks": ["15.4", "19.3", "19.4", "19.5", "19.6", "20.1", "21.3", "21.4", "21.5", "21.6", "21.7", "21.8", "24.3", "24.4", "24.5", "24.6", "24.7", "24.8", "24.9", "24.10", "25.2"] },
    { "id": 12, "tasks": ["20.2"] }
  ]
}
```
