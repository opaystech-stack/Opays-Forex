# Requirements Document

## Introduction

Ce document spécifie la **réécriture complète de l'application mobile OpaysBiz** (dossier
`apps/mobile`). OpaysBiz abandonne officiellement **Flutter** au profit de **React Native
sur le framework Expo**. Seule l'application mobile est concernée : le backend (NestJS), les
microservices IA (Python/FastAPI) et le web (Next.js) **ne sont pas modifiés** par cette spec.

La **logique métier reste strictement identique** à celle déjà livrée dans les trois specs
Flutter historiques (`mobile-merchant-suite`, `mobile-voice-first-ui`,
`intelligent-stock-rag-ocr`) : offline-first strict, RAG structuré et vectoriel, cloisonnement
multi-tenant double niveau, prix négociés. Ces specs Flutter deviennent des **archives
historiques**. La présente spec **réimplémente** la fonctionnalité mobile sur la nouvelle pile
Expo, **intègre le chantier UX Terrain V2**, et **ajoute de nouvelles fonctionnalités**
(politique de prix négocié, module de dépenses et d'approvisionnement).

Le périmètre couvre trois volets :
1. **La migration technique elle-même** : archivage du code Flutter, initialisation du projet
   Expo (Expo Router, TypeScript, Expo SQLite, expo-secure-store, EAS Build/Update), outillage
   de test (Jest + React Native Testing Library + fast-check).
2. **La réimplémentation de la fonctionnalité mobile cœur** sur la pile Expo (auth/onboarding,
   multi-magasins, employés/RBAC 7 rôles, abonnement Free/Pro/Enterprise, POS + vente vocale,
   factures + WhatsApp, clients, crédits, sync offline-first, isolation multi-tenant, RAG
   vectoriel et structuré, OCR de stock, gating d'abonnement, présentation voice-first).
3. **Les nouvelles fonctionnalités UX Terrain V2** : charte visuelle unifiée, tableaux de bord
   adaptés au rôle, module dépenses & approvisionnement, politique de prix négocié, Voice
   Gatekeeper, simplification IA & onboarding express, résilience terrain, fondations sans
   dette technique.

Les piliers transversaux non négociables d'OpaysBiz s'appliquent : **offline-first strict**
(le téléphone est la source de vérité, jamais de message « connexion requise »), **IA-first**,
**WhatsApp-natif**, **mobile-first Android**, **français d'abord**, **conformité OHADA**
(distinction trésorerie / profit), **montants en unités mineures entières + code devise**
(jamais de flottant), **isolation multi-tenant double niveau** (tenant_id == Boss_ID ET
store_id == active_store_id), **sécurité OWASP** avec requêtes SQL paramétrées, et
**accessibilité** (contraste WCAG ≥ 4.5:1, cibles tactiles ≥ 48 dp, bouton micro ≥ 96 dp).

## Glossary

- **App_Mobile** : Application mobile OpaysBiz réécrite en React Native avec le framework Expo,
  ciblant Android en priorité, offline-first, source de vérité locale.
- **Expo_Router** : Système de navigation à routage par fichiers d'Expo utilisé pour structurer
  les écrans de l'App_Mobile.
- **Expo_SQLite** : Moteur de base de données locale SQLite fourni par Expo, chiffré, utilisé
  pour la persistance offline-first de l'intégralité des données du commerçant.
- **Stockage_Securise** : Mécanisme `expo-secure-store` utilisé pour conserver les tokens
  d'authentification sur l'appareil de façon sécurisée.
- **EAS_Build** : Service de build cloud d'Expo Application Services produisant les binaires
  Android de l'App_Mobile.
- **EAS_Update** : Service de mises à jour à distance (Over-The-Air) d'Expo Application Services
  permettant de livrer des mises à jour JavaScript sans passer par le store.
- **Code_Flutter_Historique** : Ensemble du code source Flutter/Dart existant dans `apps/mobile`
  avant la réécriture.
- **File_Sync** : File d'attente de synchronisation persistée localement (Expo_SQLite)
  enregistrant chaque modification locale en attente d'envoi au backend (local-write-first).
- **Routeur_Semantique** : Composant backend existant qui décide seul de la source RAG
  (structurée NL→SQL ou vectorielle) à interroger ; l'App_Mobile ne sélectionne jamais la source.
- **RAG_Structure** : Capacité de question-réponse en langage naturel traduite en requêtes SQL
  paramétrées sur les données structurées du commerçant.
- **RAG_Vectoriel** : Capacité de question-réponse sémantique fondée sur PGVector et la base de
  connaissances enrichie.
- **Base_Connaissances** : Espace optionnel d'enrichissement documentaire alimentant le
  RAG_Vectoriel.
- **Charte_Visuelle** : Charte graphique premium unique Teal/Blanc/Navy, accessible, définie par
  une source unique de design tokens partagée.
- **Design_Tokens** : Source unique de vérité des jetons de design (couleurs, typographie,
  espacements, dimensions) de la Charte_Visuelle.
- **Mode_Vocal** : État visuel de l'App_Mobile présentant le panneau / overlay vocal, et non une
  seconde feuille de style.
- **Bouton_Micro** : Composant tactile principal déclenchant la capture vocale.
- **Cible_Tactile** : Zone interactive d'un composant, dont la dimension minimale est exprimée
  en pixels indépendants de la densité (dp).
- **Role_Vendeur** : Rôle regroupant Caissier et Commercial, centré sur la vente terrain.
- **Role_Magasinier** : Rôle centré sur la gestion du stock et des mouvements.
- **Role_Comptable** : Rôle centré sur les marges, la validation des dépenses, les crédits et le RAG.
- **Role_Patron** : Rôle regroupant Propriétaire et Super Admin, centré sur le pilotage
  multi-magasins.
- **Tableau_Bord_Adaptatif** : Écran d'accueil dont les actions affichées dépendent du rôle de
  l'utilisateur.
- **Menu_Plus** : Menu secondaire regroupant les fonctions non prioritaires, soumis au RBAC et
  au gating d'abonnement.
- **RBAC** : Contrôle d'accès basé sur 7 rôles (Super Admin, Propriétaire, Gestionnaire,
  Caissier, Magasinier, Comptable, Commercial).
- **Gating_Abonnement** : Mécanisme de restriction de fonctionnalités selon le palier
  d'abonnement (Free, Pro, Enterprise).
- **Depense** : Entité représentant une dépense du commerçant, persistée localement en unités
  mineures entières + code devise, alimentant la rentabilité et le RAG_Structure.
- **Brouillon_Depense** : Objet immuable en mémoire représentant une Depense non confirmée,
  non persisté tant qu'il n'est pas validé.
- **Brouillon_Vente** : Objet immuable en mémoire représentant une vente non confirmée, non
  persisté tant qu'il n'est pas validé.
- **Voice_Gatekeeper** : Flux contrôlé Voix → brouillon (Brouillon_Vente ou Brouillon_Depense)
  → validation visuelle ou vocale → écriture locale (Expo_SQLite) → File_Sync.
- **Approvisionnement** : Opération d'achat / réapprovisionnement de stock, demandant le
  Pays_Import (si import étranger) OU le Fournisseur (si achat local).
- **Pays_Import** : Pays d'origine renseigné lors d'un Approvisionnement par import étranger.
- **Fournisseur** : Nom du fournisseur renseigné lors d'un Approvisionnement local.
- **Prix_Revient** : Prix de revient (coût) d'un article, masqué / caché à la vente.
- **Prix_Initial** : Prix de vente par défaut d'un article au catalogue.
- **Prix_Plancher** : Prix minimum autorisé pour la vente d'un article.
- **Demande_Autorisation_Reduction** : Demande adressée au Role_Patron pour autoriser une vente
  sous le Prix_Plancher.
- **Parseur_NLU_Local** : Analyseur de langage naturel embarqué sur l'appareil, utilisé en
  repli (fallback) en cas de latence réseau ou d'absence de réseau.
- **Marge_Nette** : Indicateur de rentabilité calculé comme Ventes − Dépenses, conforme à la
  distinction OHADA trésorerie / profit.
- **File_OCR** : File d'attente d'import OCR persistée localement (Expo_SQLite) pour
  l'alimentation du stock par photo ou document.
- **Module_TTS** : Composant de synthèse vocale en français pour la relecture des récapitulatifs.

## Requirements

### Requirement 1: Archivage du code Flutter historique

**User Story:** En tant que responsable technique, je veux que le code mobile Flutter soit
archivé proprement plutôt que détruit, afin de préserver l'historique sans bloquer la réécriture Expo.

#### Acceptance Criteria

1. WHERE une référence git vérifiable (tag ou SHA de commit) du Code_Flutter_Historique est
   consignée dans `apps/mobile/README.md`, THE App_Mobile SHALL autoriser le retrait du
   Code_Flutter_Historique du répertoire de travail `apps/mobile` et laisser `apps/mobile` prêt
   pour la réécriture Expo.
2. WHERE le Code_Flutter_Historique n'est pas intégralement récupérable via une référence git
   vérifiable, THE App_Mobile SHALL conserver le Code_Flutter_Historique dans l'emplacement
   d'archive dédié `apps/mobile-flutter-archive` plutôt que de le supprimer.
3. THE App_Mobile SHALL documenter dans `apps/mobile/README.md` la référence des trois specs
   Flutter historiques (`mobile-merchant-suite`, `mobile-voice-first-ui`, `mobile-ux-terrain-v2`)
   et leur statut d'archive parmi { retiré, archivé }.
4. THE App_Mobile SHALL préserver sans modification les contrats partagés du monorepo
   (`packages/shared-types`) référencés par l'ancienne application mobile.
5. IF le retrait ou l'archivage du Code_Flutter_Historique échoue, THEN THE App_Mobile SHALL
   conserver le Code_Flutter_Historique dans son état antérieur sans suppression partielle et
   signaler la cause de l'échec.

### Requirement 2: Initialisation du projet Expo

**User Story:** En tant que développeur, je veux un projet Expo TypeScript correctement
initialisé avec Expo Router et EAS, afin de bâtir l'App_Mobile sur des fondations standards et OTA.

#### Acceptance Criteria

1. THE App_Mobile SHALL être implémentée avec le framework Expo en utilisant une version stable
   précise et épinglée du SDK Expo, sans plage de versions.
2. THE App_Mobile SHALL utiliser Expo_Router comme unique source de définition des routes pour la
   navigation à routage par fichiers.
3. THE App_Mobile SHALL être écrite intégralement en TypeScript en mode strict et compiler sans
   aucune erreur de type.
4. IF la compilation TypeScript produit au moins une erreur de type, THEN THE App_Mobile SHALL
   échouer la validation de build et signaler les erreurs.
5. WHERE des DTO ou types sont déjà définis dans `packages/shared-types` pour le backend NestJS,
   THE App_Mobile SHALL importer ces types partagés sans en créer de copie locale ni les
   redéfinir.
6. THE App_Mobile SHALL définir une configuration EAS_Build comportant un profil de développement
   et un profil de production produisant un artefact Android installable (.apk ou .aab).
7. THE App_Mobile SHALL définir une configuration EAS_Update liant les canaux de mise à jour OTA
   aux profils EAS_Build.
8. THE App_Mobile SHALL intégrer Jest et React Native Testing Library en mode exécution unique
   pour les tests unitaires et de composants.
9. WHEN la suite de tests s'exécute, THE App_Mobile SHALL retourner un code de sortie nul si tous
   les tests réussissent et non nul si au moins un test échoue.
10. THE App_Mobile SHALL intégrer fast-check pour les tests basés sur les propriétés.

### Requirement 3: Persistance locale offline-first (Expo SQLite)

**User Story:** En tant que commerçant souvent hors réseau, je veux que toutes mes opérations
soient enregistrées d'abord en local, afin de ne jamais être bloqué par l'absence de connexion.

#### Acceptance Criteria

1. THE App_Mobile SHALL persister l'intégralité des données du commerçant (ventes, stock,
   dépenses, clients, crédits) dans Expo_SQLite, sans limite de volume, de façon à survivre au
   redémarrage de l'application et de l'appareil.
2. THE App_Mobile SHALL chiffrer la base locale Expo_SQLite au repos de sorte que son contenu ne
   soit pas lisible en clair sans la clé de chiffrement.
3. WHEN une opération métier est validée par l'utilisateur, THE App_Mobile SHALL écrire
   l'opération en local dans Expo_SQLite avant toute tentative d'envoi réseau, et confirmer
   l'enregistrement en moins de 1 seconde.
4. WHEN une opération est écrite en local, THE App_Mobile SHALL ajouter l'opération et son entrée
   File_Sync correspondante dans une même transaction atomique.
5. IF l'écriture locale d'une opération échoue, THEN THE App_Mobile SHALL annuler entièrement
   l'opération et son entrée File_Sync, préserver les données existantes, et signaler l'échec.
6. WHILE l'App_Mobile est utilisée hors réseau ou en réseau, THE App_Mobile SHALL exécuter toutes
   les fonctionnalités métier (ventes, stock, dépenses, clients, crédits) sans afficher de message
   « connexion requise » ni d'écran de chargement réseau bloquant.
7. THE App_Mobile SHALL exécuter toute requête sur Expo_SQLite via des requêtes paramétrées, sans
   concaténation de valeurs dans le texte SQL.

### Requirement 4: Synchronisation bidirectionnelle

**User Story:** En tant que commerçant, je veux que mes données se synchronisent automatiquement
quand le réseau revient, afin de retrouver mes données sur tous mes appareils sans action manuelle.

#### Acceptance Criteria

1. WHERE la synchronisation n'est pas restreinte au WiFi par l'utilisateur, WHEN une connexion
   réseau est détectée ET la File_Sync contient au moins une entrée, THE App_Mobile SHALL envoyer
   les modifications locales en attente au backend avant de télécharger les mises à jour serveur.
2. WHEN une entrée de la File_Sync est confirmée par le backend, THE App_Mobile SHALL retirer
   cette entrée de la File_Sync au cours de la même session de synchronisation.
3. IF l'envoi d'une entrée de la File_Sync échoue, THEN THE App_Mobile SHALL conserver l'entrée
   dans la File_Sync et réessayer jusqu'à 5 tentatives avec un délai exponentiel démarrant à 1
   seconde.
4. IF une entrée de la File_Sync échoue après le nombre maximal de tentatives, THEN THE App_Mobile
   SHALL marquer l'entrée « en erreur » sans perte de donnée et alerter l'utilisateur.
5. WHILE une synchronisation est en cours, THE App_Mobile SHALL afficher un indicateur de statut
   non bloquant exposant les états { synchronisé, en attente, en cours, en erreur }.
6. WHERE deux ventes simultanées sont synchronisées, THE App_Mobile SHALL conserver les deux
   ventes comme deux enregistrements distincts.
7. WHERE deux crédits clients concurrents sont synchronisés, THE App_Mobile SHALL conserver les
   deux et alerter le responsable.
8. WHERE deux ajustements de stock concurrents sont synchronisés, THE App_Mobile SHALL appliquer
   la règle dernier-écrit-gagne et alerter le responsable.
9. THE App_Mobile SHALL traiter intégralement les entrées de ventes et de mouvements de stock de
   la File_Sync avant les entrées de rapports.
10. THE App_Mobile SHALL synchroniser 1000 transactions en attente en moins de 30 secondes sur un
    réseau 3G.

### Requirement 5: Authentification et stockage sécurisé des tokens

**User Story:** En tant que responsable sécurité, je veux que l'authentification et les tokens
soient gérés de façon sécurisée, afin de protéger l'accès au compte du commerçant.

#### Acceptance Criteria

1. WHEN l'authentification réussit, THE App_Mobile SHALL conserver les tokens d'authentification
   (token d'accès et token de rafraîchissement) exclusivement dans le Stockage_Securise.
2. THE App_Mobile SHALL lire et écrire les tokens d'authentification exclusivement via les API du
   Stockage_Securise, sans recourir à aucun autre mécanisme de persistance.
3. THE App_Mobile SHALL exclure la valeur des tokens d'authentification de toute journalisation et
   de tout message affiché à l'écran.
4. WHEN un objet contenant un token est converti en chaîne de caractères, THE App_Mobile SHALL
   remplacer la valeur du token par un marqueur de masquage et n'exposer aucun caractère de la
   valeur réelle dans la représentation produite.
5. WHEN l'utilisateur saisit son numéro de téléphone pour s'authentifier, THE App_Mobile SHALL
   exiger la vérification d'un code OTP à 6 chiffres, dont la durée de validité maximale est de 5
   minutes, avant d'accorder l'accès.
6. IF le code OTP saisi est incorrect, expiré, ou que le nombre maximal de 5 tentatives
   consécutives est atteint, THEN THE App_Mobile SHALL refuser l'accès, ne conserver aucun token
   dans le Stockage_Securise, et afficher un message d'erreur indiquant l'échec de la vérification
   OTP.
7. IF l'écriture ou la lecture d'un token dans le Stockage_Securise échoue, THEN THE App_Mobile
   SHALL refuser l'accès authentifié et afficher un message d'erreur indiquant l'échec d'accès au
   stockage sécurisé, sans exposer la valeur du token.

### Requirement 6: Onboarding express

**User Story:** En tant que nouveau commerçant, je veux démarrer en quelques secondes, afin de
vendre immédiatement sans configuration fastidieuse.

#### Acceptance Criteria

1. WHEN un nouvel utilisateur a fourni le numéro de téléphone vérifié et le nom du commerce,
   THE App_Mobile SHALL compléter l'onboarding et atteindre l'écran d'accueil opérationnel en
   moins de 3 secondes.
2. THE App_Mobile SHALL limiter l'onboarding initial à au plus 3 champs obligatoires répartis sur
   au plus 2 écrans, pour un parcours complet réalisable en 30 secondes du lancement à l'accueil.
3. IF une information obligatoire de l'onboarding est absente ou invalide, THEN THE App_Mobile
   SHALL refuser de compléter l'onboarding, conserver les données déjà saisies, et afficher en
   français un message identifiant le ou les champs à corriger.
4. THE App_Mobile SHALL présenter l'enrichissement de la Base_Connaissances comme étape
   optionnelle, distincte de l'onboarding initial, accessible après l'onboarding et non bloquante.
5. WHEN l'utilisateur diffère l'enrichissement de la Base_Connaissances, THE App_Mobile SHALL
   atteindre l'écran d'accueil opérationnel sans saisie supplémentaire.
6. THE App_Mobile SHALL afficher en français 100 % des libellés, invites et messages, y compris
   les messages d'erreur et de confirmation.

### Requirement 7: Multi-magasins et isolation multi-tenant

**User Story:** En tant que propriétaire de plusieurs boutiques, je veux gérer plusieurs
magasins de façon cloisonnée, afin qu'aucune donnée d'un magasin ne fuite vers un autre.

#### Acceptance Criteria

1. THE App_Mobile SHALL filtrer toute donnée affichée en exigeant simultanément tenant_id égal au
   Boss_ID de l'utilisateur authentifié ET store_id égal au store_id du magasin actif.
2. WHEN l'utilisateur change de magasin actif, THE App_Mobile SHALL recharger, depuis la base
   locale, l'intégralité des données filtrées par le store_id du magasin sélectionné en 1 000 ms
   au maximum.
3. IF une donnée ne correspond pas simultanément au tenant_id ET au store_id du magasin actif,
   THEN THE App_Mobile SHALL exclure cette donnée de l'affichage et de tout résultat de requête.
4. IF une opération tente d'accéder à une donnée dont le tenant_id ou le store_id diffère du
   contexte actif, THEN THE App_Mobile SHALL rejeter l'opération, n'effectuer aucune modification
   de données, et enregistrer une entrée d'audit indiquant la tentative d'accès cross-tenant.
5. WHERE l'utilisateur dispose du Role_Patron, THE App_Mobile SHALL permettre l'ajout d'un nouveau
   magasin uniquement si le Gating_Abonnement autorise un magasin supplémentaire au regard du
   nombre de magasins déjà actifs.
6. IF le Gating_Abonnement n'autorise pas de magasin supplémentaire au moment de l'ajout, THEN THE
   App_Mobile SHALL refuser la création du magasin, conserver l'état antérieur inchangé, et
   afficher un message indiquant que la limite d'abonnement est atteinte.

### Requirement 8: RBAC à 7 rôles et employés

**User Story:** En tant que propriétaire, je veux attribuer des rôles à mes employés, afin que
chacun n'accède qu'aux fonctions correspondant à sa responsabilité.

#### Acceptance Criteria

1. THE App_Mobile SHALL reconnaître exactement les 7 rôles RBAC { Super Admin, Propriétaire,
   Gestionnaire, Caissier, Magasinier, Comptable, Commercial } et n'accepter aucun autre rôle.
2. WHEN un utilisateur déclenche une fonction, THE App_Mobile SHALL n'autoriser l'exécution que si
   le rôle de l'utilisateur pour le magasin actif accorde cet accès, et refuser par défaut sinon.
3. WHEN l'utilisateur change de magasin actif, THE App_Mobile SHALL recalculer les permissions à
   partir du rôle correspondant au magasin actif.
4. IF un utilisateur tente d'accéder à une fonction non autorisée pour son rôle, THEN THE
   App_Mobile SHALL refuser l'accès, n'exécuter aucune action, conserver l'état, afficher un
   message en français, et enregistrer une entrée d'audit (utilisateur, fonction, magasin,
   horodatage).
5. WHILE l'App_Mobile est hors réseau, THE App_Mobile SHALL appliquer le RBAC à partir des
   données de rôle persistées localement.
6. WHERE l'utilisateur dispose du Role_Patron, THE App_Mobile SHALL permettre la création et la
   modification des fiches employés.
7. WHERE l'utilisateur dispose du Role_Patron, THE App_Mobile SHALL permettre l'attribution à un
   employé d'un rôle par magasin parmi les 7 rôles RBAC.
8. IF la création d'un employé omet un champ obligatoire, THEN THE App_Mobile SHALL rejeter la
   création, conserver les données saisies, et afficher un message en français identifiant le
   champ manquant.

### Requirement 9: Gating d'abonnement Free/Pro/Enterprise

**User Story:** En tant que responsable produit, je veux restreindre certaines fonctions selon
le palier d'abonnement, afin d'aligner l'usage avec l'offre commerciale.

#### Acceptance Criteria

1. THE App_Mobile SHALL appliquer le Gating_Abonnement aux paliers Free, Pro et Enterprise, avec
   une limite de magasins de 1 pour Free, d'au plus 5 pour Pro, et illimitée pour Enterprise.
2. IF l'utilisateur tente d'accéder à une fonctionnalité non incluse dans son palier d'abonnement,
   THEN THE App_Mobile SHALL bloquer l'accès, conserver l'état inchangé, et afficher en moins de 2
   secondes une invite de mise à niveau en français indiquant le palier requis.
3. IF le Role_Patron tente d'ajouter un magasin au-delà de la limite de son palier, THEN THE
   App_Mobile SHALL bloquer l'ajout, conserver la liste de magasins inchangée, et afficher une
   invite de mise à niveau.
4. WHILE l'App_Mobile est hors réseau, THE App_Mobile SHALL évaluer le Gating_Abonnement à partir
   de l'état d'abonnement persisté localement en moins de 500 ms.
5. IF l'état d'abonnement local est absent ou expiré, THEN THE App_Mobile SHALL appliquer par
   défaut les restrictions du palier Free.
6. WHEN une mise à jour d'abonnement est reçue du backend, THE App_Mobile SHALL réconcilier l'état
   local avec l'état backend faisant autorité.

### Requirement 10: Point de vente (POS) tactile et vocal

**User Story:** En tant que caissier, je veux encaisser une vente en moins de 10 secondes au
toucher ou à la voix, afin de servir mes clients rapidement.

#### Acceptance Criteria

1. THE App_Mobile SHALL permettre la création d'une vente par saisie tactile au POS.
2. THE App_Mobile SHALL permettre la création d'une vente par saisie vocale via le Voice_Gatekeeper.
3. WHEN une vente est confirmée, THE App_Mobile SHALL enregistrer la vente en local dans
   Expo_SQLite en moins de 2 secondes, puis l'ajouter à la File_Sync.
4. THE App_Mobile SHALL exprimer tous les montants de vente sous la forme d'un entier en unités
   mineures, compris entre 1 et 999 999 999 999, associé à un code devise ISO 4217 à 3 lettres.
5. THE App_Mobile SHALL exclure toute représentation des montants monétaires en nombre à virgule
   flottante.
6. WHEN une vente est enregistrée, THE App_Mobile SHALL décrémenter le stock local de l'article
   vendu pour le magasin actif.
7. WHILE le réseau est indisponible, THE App_Mobile SHALL permettre la création et la confirmation
   d'une vente sans message « connexion requise », pour un parcours réalisable en moins de 10
   secondes.
8. IF une saisie vocale de vente n'est pas reconnue par le Voice_Gatekeeper, THEN THE App_Mobile
   SHALL ne créer aucune vente, conserver l'état, et inviter l'utilisateur à recommencer.
9. IF le stock local d'un article vendu est insuffisant, THEN THE App_Mobile SHALL néanmoins
   enregistrer la vente et signaler une alerte de stock au responsable.

### Requirement 11: Politique de prix négocié

**User Story:** En tant que propriétaire, je veux encadrer les remises des vendeurs par un prix
plancher, afin de protéger ma marge tout en autorisant la négociation contrôlée.

#### Acceptance Criteria

1. THE App_Mobile SHALL gérer pour chaque article un Prix_Revient, un Prix_Initial et un
   Prix_Plancher, exprimés en unités mineures entières, en respectant l'invariant
   Prix_Revient ≤ Prix_Plancher ≤ Prix_Initial.
2. THE App_Mobile SHALL masquer le Prix_Revient sur les écrans de vente.
3. WHEN un article est ajouté à une vente sans prix négocié, THE App_Mobile SHALL appliquer le
   Prix_Initial comme prix de vente par défaut.
4. IF le prix saisi pour un article est strictement inférieur au Prix_Plancher, THEN THE
   App_Mobile SHALL bloquer la validation de la vente pour cet article.
5. WHERE le prix saisi pour un article est supérieur ou égal au Prix_Plancher, THE App_Mobile
   SHALL autoriser la validation de la vente sans Demande_Autorisation_Reduction.
6. WHEN la vente est bloquée pour un prix sous le Prix_Plancher, THE App_Mobile SHALL afficher un
   bouton de Demande_Autorisation_Reduction adressée au Role_Patron.
7. WHEN une Demande_Autorisation_Reduction est accordée par le Role_Patron, THE App_Mobile SHALL
   autoriser la validation de la vente au prix négocié inférieur au Prix_Plancher.
8. IF une Demande_Autorisation_Reduction est refusée par le Role_Patron, THEN THE App_Mobile SHALL
   maintenir le blocage, conserver le prix saisi, et indiquer le refus.
9. WHILE une Demande_Autorisation_Reduction est en attente, y compris hors réseau, THE App_Mobile
   SHALL maintenir le blocage de cette ligne sans empêcher l'enregistrement local ni la validation
   des autres lignes de la vente.

### Requirement 12: Module dépenses

**User Story:** En tant que commerçant, je veux enregistrer mes dépenses simplement, afin de
suivre ma rentabilité réelle.

#### Acceptance Criteria

1. WHEN une Depense est validée par l'utilisateur, THE App_Mobile SHALL la persister en local dans
   Expo_SQLite en moins de 1 seconde, puis l'ajouter à la File_Sync, sans exiger de connexion
   réseau ni afficher d'écran d'attente réseau.
2. THE App_Mobile SHALL exprimer le montant de chaque Depense sous la forme d'un entier en unités
   mineures associé à un code devise ISO 4217 à 3 lettres.
3. THE App_Mobile SHALL exclure toute représentation du montant d'une Depense en nombre à virgule
   flottante, à toutes les étapes de saisie, de stockage et de calcul.
4. IF le montant saisi d'une Depense n'est pas un entier strictement positif compris entre 1 et
   999 999 999 999 unités mineures, ou si le code devise est absent ou non conforme à ISO 4217,
   THEN THE App_Mobile SHALL rejeter l'enregistrement, conserver les données déjà saisies sans les
   persister, et afficher un message indiquant la nature de l'erreur de validation.
5. THE App_Mobile SHALL permettre la saisie d'une Depense selon trois modes : saisie vocale via le
   Voice_Gatekeeper, OCR de reçu, et formulaire tactile ultra-simple.
6. IF la saisie vocale via le Voice_Gatekeeper ou l'OCR de reçu échoue ou produit un montant ne
   satisfaisant pas la validation du critère 4, THEN THE App_Mobile SHALL en informer
   l'utilisateur et basculer sur le formulaire tactile ultra-simple en pré-remplissant les champs
   reconnus.
7. WHEN une Depense est enregistrée, THE App_Mobile SHALL lui associer exactement une catégorie de
   dépense choisie par l'utilisateur, et appliquer une catégorie par défaut « Non catégorisé » si
   aucune n'est sélectionnée.
8. WHEN une Depense est enregistrée, THE App_Mobile SHALL intégrer son montant au calcul de la
   Marge_Nette définie comme Ventes − Dépenses, en n'agrégeant que les montants exprimés dans la
   même devise.
9. THE App_Mobile SHALL rendre chaque Depense interrogeable via le RAG_Structure, y compris par
   catégorie et par devise.

### Requirement 13: Approvisionnement de stock

**User Story:** En tant que magasinier, je veux enregistrer un réapprovisionnement en précisant
son origine, afin de tracer mes achats locaux et mes imports.

#### Acceptance Criteria

1. WHEN l'utilisateur saisit un Approvisionnement, THE App_Mobile SHALL exiger de renseigner soit
   le Pays_Import, soit le Fournisseur, de façon mutuellement exclusive.
2. WHERE l'Approvisionnement est un import étranger, THE App_Mobile SHALL exiger le Pays_Import et
   interdire la saisie du Fournisseur.
3. WHERE l'Approvisionnement est un achat local, THE App_Mobile SHALL exiger le Fournisseur et
   interdire la saisie du Pays_Import.
4. THE App_Mobile SHALL exprimer la quantité approvisionnée comme un entier compris entre 1 et
   999 999, et le coût unitaire comme un entier en unités mineures compris entre 1 et
   99 999 999 999.
5. WHEN un Approvisionnement est enregistré, THE App_Mobile SHALL écrire l'opération en local en
   moins de 1 seconde, incrémenter le stock local de l'article concerné pour le magasin actif,
   puis l'ajouter à la File_Sync, sans exiger de connexion réseau.
6. IF l'origine est absente, renseignée pour les deux champs à la fois, ou si la quantité ou le
   coût unitaire sont hors bornes, THEN THE App_Mobile SHALL rejeter l'enregistrement, conserver
   les données saisies, et n'effectuer aucune modification de stock ni d'entrée File_Sync.

### Requirement 14: Voice Gatekeeper

**User Story:** En tant que commerçant les mains occupées, je veux dicter mes ventes et dépenses
avec une validation contrôlée, afin de saisir sans erreur et sans toucher l'écran.

#### Acceptance Criteria

1. WHEN l'utilisateur dicte une commande vocale reconnue comme une vente, THE Voice_Gatekeeper
   SHALL produire un Brouillon_Vente.
2. WHEN l'utilisateur dicte une commande vocale reconnue comme une dépense, THE Voice_Gatekeeper
   SHALL produire un Brouillon_Depense.
3. THE Voice_Gatekeeper SHALL présenter le brouillon pour validation visuelle ou vocale avant
   toute écriture.
4. WHILE un brouillon n'est pas validé, THE Voice_Gatekeeper SHALL le traiter uniquement en
   mémoire, sans écriture dans Expo_SQLite ni dans la File_Sync.
5. WHEN le brouillon est validé, THE Voice_Gatekeeper SHALL écrire l'opération en local dans
   Expo_SQLite puis l'ajouter à la File_Sync.
6. WHEN l'utilisateur annule le brouillon, THE Voice_Gatekeeper SHALL purger le brouillon de la
   mémoire sans aucune écriture locale ni entrée File_Sync.
7. IF l'intention vocale n'est pas reconnue ou qu'un champ obligatoire du brouillon est absent,
   THEN THE Voice_Gatekeeper SHALL ne produire aucun brouillon persistable, n'effectuer aucune
   écriture, et inviter l'utilisateur à répéter.
8. IF l'écriture locale d'un brouillon validé échoue, THEN THE Voice_Gatekeeper SHALL conserver le
   brouillon en mémoire, n'ajouter aucune entrée File_Sync, et signaler l'échec.
9. WHEN un récapitulatif de brouillon est présenté, THE Module_TTS SHALL énoncer en français le
   type d'opération, le montant, et l'article/quantité ou la catégorie du brouillon.

### Requirement 15: Résilience terrain et repli NLU local

**User Story:** En tant que commerçant en zone à réseau instable, je veux qu'une commande vocale
aboutisse toujours à un brouillon, afin de ne jamais perdre une vente faute de réseau.

#### Acceptance Criteria

1. IF la latence réseau mesurée dépasse 2 secondes lors d'un traitement vocal, THEN THE App_Mobile
   SHALL basculer automatiquement sur le Parseur_NLU_Local sans afficher de message « connexion
   requise » ni interrompre la saisie en cours.
2. IF aucun réseau n'est disponible lors d'un traitement vocal, THEN THE App_Mobile SHALL utiliser
   le Parseur_NLU_Local sans afficher de message « connexion requise ».
3. WHEN le Parseur_NLU_Local est utilisé, THE App_Mobile SHALL produire un Brouillon_Vente ou un
   Brouillon_Depense à partir de la commande vocale en moins de 3 secondes.
4. IF le Parseur_NLU_Local n'extrait aucun champ exploitable, THEN THE App_Mobile SHALL néanmoins
   produire un brouillon conservant la transcription brute, marquer les champs non reconnus comme
   « à compléter », et n'occasionner aucune perte de donnée.
5. WHEN la confiance de reconnaissance d'un champ transcrit est inférieure à un seuil configurable
   (par défaut 0,7 sur une échelle de 0 à 1), THE App_Mobile SHALL proposer de 1 à 5 suggestions de
   correction phonétique ou approchée pour ce champ, classées par proximité décroissante.
6. THE App_Mobile SHALL permettre la correction d'un champ individuel du brouillon sans recommencer
   la dictée complète, en ne modifiant que le champ ciblé.

### Requirement 16: Simplification IA et RAG

**User Story:** En tant que commerçant, je veux poser mes questions par une seule barre de
recherche ou un seul micro, afin de ne jamais avoir à choisir une source de données.

#### Acceptance Criteria

1. THE App_Mobile SHALL présenter exactement une barre de recherche et un micro unique sur l'écran
   de requête IA.
2. THE App_Mobile SHALL exclure de l'interface de requête IA tout sélecteur de source (onglet,
   menu ou filtre) entre RAG_Structure, RAG_Vectoriel et Base_Connaissances.
3. WHEN une requête IA est soumise, THE App_Mobile SHALL transmettre la requête sans paramètre de
   source et déléguer le choix de la source RAG au Routeur_Semantique du backend.
4. THE App_Mobile SHALL présenter les résultats du RAG_Structure et du RAG_Vectoriel dans une
   liste continue unique, sans séparation visuelle ni libellé de source.
5. THE App_Mobile SHALL afficher les résultats ou le statut d'une requête IA en moins de 10
   secondes.
6. IF le Routeur_Semantique est indisponible ou expire, THEN THE App_Mobile SHALL afficher un
   message d'erreur, conserver la requête, et permettre une nouvelle tentative sans ressaisie.
7. THE App_Mobile SHALL restreindre les résultats IA aux données du tenant et du magasin actifs.
8. WHERE l'utilisateur ouvre l'espace Base_Connaissances, THE App_Mobile SHALL permettre
   l'enrichissement documentaire du RAG_Vectoriel limité au tenant actif.

### Requirement 17: Ingestion OCR du stock

**User Story:** En tant que magasinier, je veux alimenter mon stock à partir d'une photo ou d'un
document, afin de réduire la saisie manuelle.

#### Acceptance Criteria

1. WHEN un document ou une photo est soumis pour OCR, THE App_Mobile SHALL permettre la capture
   d'une photo de facture ou de reçu via expo-image-picker au format JPEG ou PNG.
2. WHEN le magasinier déclenche l'import, THE App_Mobile SHALL permettre l'import d'un document
   PDF ou Excel via expo-document-picker.
3. IF le fichier sélectionné n'est pas au format JPEG, PNG, PDF ou Excel, OU si sa taille dépasse
   10 Mo, THEN THE App_Mobile SHALL rejeter la soumission, afficher un message d'erreur indiquant
   le format ou la taille non conforme, et n'ajouter aucune entrée à la File_OCR.
4. WHEN une photo ou un document valide est soumis pour OCR, THE App_Mobile SHALL ajouter une
   entrée à la File_OCR persistée dans Expo_SQLite en moins de 2 secondes.
5. THE App_Mobile SHALL réaliser l'ajout à la File_OCR sans dépendre d'une connexion réseau.
6. THE App_Mobile SHALL conserver chaque entrée de la File_OCR jusqu'à confirmation de son
   traitement.
7. WHEN l'application redémarre, THE App_Mobile SHALL restaurer toutes les entrées non confirmées
   de la File_OCR persistées dans Expo_SQLite.
8. IF le traitement d'une entrée de la File_OCR échoue, THEN THE App_Mobile SHALL conserver
   l'entrée et programmer jusqu'à 3 nouvelles tentatives espacées d'au moins 30 secondes chacune.
9. IF une entrée de la File_OCR échoue après 3 tentatives, THEN THE App_Mobile SHALL marquer
   l'entrée comme en échec, notifier le magasinier par un message indiquant l'échec, et conserver
   l'entrée sans la supprimer.

### Requirement 18: Charte visuelle unifiée et accessibilité

**User Story:** En tant que responsable produit, je veux une charte visuelle unique, premium et
accessible, afin d'offrir une expérience cohérente et utilisable par tous sur le terrain.

#### Acceptance Criteria

1. WHEN un écran est rendu, THE App_Mobile SHALL appliquer la Charte_Visuelle Teal/Blanc/Navy à
   100 % des composants visibles, sans couleur hors charte.
2. THE App_Mobile SHALL dériver tous les styles (couleurs, typographie, espacements, rayons,
   élévations) de la source unique de Design_Tokens, sans valeur codée en dur.
3. IF un Design_Token requis est absent, THEN THE App_Mobile SHALL appliquer un token de repli par
   défaut, journaliser l'anomalie, et ne jamais bloquer l'écran.
4. THE App_Mobile SHALL respecter un ratio de contraste d'au moins 4.5:1 entre le texte normal
   (taille inférieure à 18 pt, ou 14 pt en gras) et son arrière-plan.
5. THE App_Mobile SHALL respecter un ratio de contraste d'au moins 3:1 pour le texte de grande
   taille et les composants d'interface.
6. THE App_Mobile SHALL exposer pour chaque élément interactif une Cible_Tactile d'au moins 48 dp
   de hauteur et 48 dp de largeur, avec un espacement d'au moins 8 dp entre cibles adjacentes.
7. THE Bouton_Micro SHALL exposer une Cible_Tactile d'au moins 96 dp de hauteur et 96 dp de largeur.
8. WHILE le Mode_Vocal est actif, THE App_Mobile SHALL le présenter comme un panneau ou overlay
   dérivant ses styles de la même source unique de Design_Tokens, sans seconde feuille de style.

### Requirement 19: Tableaux de bord adaptatifs au rôle

**User Story:** En tant qu'utilisateur, je veux un tableau de bord adapté à mon rôle, afin de
n'avoir sous les yeux que les actions utiles à mon métier.

#### Acceptance Criteria

1. WHERE l'utilisateur dispose du Role_Vendeur, THE Tableau_Bord_Adaptatif SHALL présenter
   exactement quatre actions : POS (tactile/vocal), dépense du jour, stock local et micro IA, sans
   graphique financier global (entendu comme tout graphique de chiffre d'affaires, profit ou marge
   consolidés).
2. WHERE l'utilisateur dispose du Role_Magasinier, THE Tableau_Bord_Adaptatif SHALL présenter le
   stock OCR (photo/PDF), les mouvements et les transferts.
3. WHERE l'utilisateur dispose du Role_Comptable, THE Tableau_Bord_Adaptatif SHALL présenter les
   rapports de marge, la validation des dépenses, les crédits et le RAG.
4. WHERE l'utilisateur dispose du Role_Patron, THE Tableau_Bord_Adaptatif SHALL présenter la
   gestion multi-magasins, l'ajout de magasin soumis au Gating_Abonnement, et le profit net
   consolidé défini comme Ventes − Dépenses.
5. THE App_Mobile SHALL placer les fonctions secondaires dans le Menu_Plus.
6. THE Menu_Plus SHALL respecter le RBAC et le Gating_Abonnement pour chaque fonction présentée.
7. IF l'utilisateur ne dispose d'aucun rôle reconnu pour le magasin actif, THEN THE App_Mobile
   SHALL ne présenter aucune action métier et afficher un message en français.
8. WHERE l'utilisateur cumule plusieurs rôles pour le magasin actif, THE Tableau_Bord_Adaptatif
   SHALL présenter l'union des actions autorisées sans doublon, la suppression des graphiques
   financiers du Role_Vendeur restant appliquée lorsqu'il est présent.
9. IF l'ajout d'un magasin est bloqué par le Gating_Abonnement, THEN THE App_Mobile SHALL refuser
   la création, conserver l'état inchangé, et afficher un message indiquant que la limite est
   atteinte.

### Requirement 20: Factures et partage WhatsApp

**User Story:** En tant que commerçant, je veux générer et partager une facture par WhatsApp,
afin de communiquer avec mes clients sur leur canal habituel.

#### Acceptance Criteria

1. WHEN une vente est confirmée, THE App_Mobile SHALL générer une facture associée à la vente en
   moins de 3 secondes, contenant au minimum l'identifiant unique de la vente, la date et l'heure,
   l'identité du commerçant (ou du magasin), la liste des articles avec quantité et prix unitaire,
   et le montant total.
2. WHEN le commerçant demande le partage d'une facture générée, THE App_Mobile SHALL transmettre
   cette facture à WhatsApp via l'abstraction WhatsAppProvider.
3. THE App_Mobile SHALL générer la facture à partir des données locales, sans dépendre d'une
   connexion réseau, et sans afficher d'écran de chargement réseau ni de message « connexion
   requise ».
4. IF les données minimales requises pour la facture (articles, quantités, prix, montant total)
   sont absentes ou incomplètes au moment de la génération, THEN THE App_Mobile SHALL bloquer la
   génération et afficher un message d'erreur indiquant les données manquantes, sans créer de
   facture partielle.
5. IF le partage via WhatsApp échoue (application WhatsApp absente sur l'appareil, partage
   interrompu par l'utilisateur, ou WhatsAppProvider indisponible), THEN THE App_Mobile SHALL
   afficher un message d'erreur indiquant l'échec du partage et conserver la facture générée en
   local sans la supprimer.

### Requirement 21: Clients et crédits

**User Story:** En tant que commerçant, je veux gérer mes clients et leurs crédits, afin de
suivre les sommes dues sans connexion permanente.

#### Acceptance Criteria

1. WHEN le commerçant enregistre une fiche client comportant un nom non vide d'au plus 100
   caractères, THE App_Mobile SHALL persister la fiche dans Expo_SQLite et l'afficher dans la liste
   des clients en moins de 1 seconde.
2. IF le commerçant tente d'enregistrer une fiche client dont le nom est vide ou dépasse 100
   caractères, THEN THE App_Mobile SHALL rejeter l'enregistrement, conserver les données déjà
   saisies et afficher un message d'erreur indiquant le champ invalide.
3. WHEN le commerçant consulte une fiche client, THE App_Mobile SHALL afficher le solde de crédit
   dû, exprimé en unités mineures entières et accompagné de son code devise ISO 4217.
4. WHEN le commerçant enregistre un crédit ou un remboursement dont le montant est un entier
   compris entre 1 et 999 999 999 999 unités mineures et dont le code devise est conforme à la
   norme ISO 4217, THE App_Mobile SHALL persister l'opération dans Expo_SQLite et l'ajouter à la
   File_Sync en moins de 1 seconde.
5. IF le montant saisi pour un crédit ou un remboursement n'est pas un entier compris entre 1 et
   999 999 999 999 unités mineures, ou si le code devise n'est pas conforme à la norme ISO 4217, ou
   si un remboursement dépasse le solde dû du client, THEN THE App_Mobile SHALL rejeter
   l'opération, ne modifier ni le solde ni la File_Sync, et afficher un message d'erreur indiquant
   la cause du rejet.
6. WHERE deux crédits clients concurrents portant sur la même fiche sont synchronisés, THE
   App_Mobile SHALL conserver les deux crédits sans en écraser aucun et afficher au responsable une
   alerte signalant le conflit et la fiche client concernée.

### Requirement 22: Conformité OHADA de la rentabilité

**User Story:** En tant que comptable, je veux que la rentabilité distingue trésorerie et profit,
afin de respecter les principes comptables OHADA.

#### Acceptance Criteria

1. WHEN un rapport de rentabilité est généré pour une devise donnée, THE App_Mobile SHALL calculer
   la Marge_Nette de cette devise comme la différence entre la somme des Ventes et la somme des
   Dépenses exprimées dans la même devise, sans additionner de montants de devises différentes.
2. WHEN un rapport de rentabilité est généré, THE App_Mobile SHALL présenter le résultat séparément
   pour chaque devise présente dans les données, chaque résultat étant accompagné de son code
   devise au format ISO 4217 (3 lettres).
3. WHEN un rapport de rentabilité est généré, THE App_Mobile SHALL afficher dans des sections
   distinctes et explicitement libellées les mouvements de trésorerie (entrées et sorties d'argent
   réelles) d'une part, et les éléments de profit (Ventes, Dépenses, Marge_Nette) d'autre part.
4. THE App_Mobile SHALL réaliser tous les calculs monétaires en unités mineures entières (sans
   nombre à virgule flottante) accompagnées d'un code devise ISO 4217, chaque calcul étant
   restreint à une seule devise.
5. IF une opération de calcul de rentabilité combine des montants de devises différentes, THEN THE
   App_Mobile SHALL rejeter l'opération, conserver les données sources inchangées, et afficher un
   message d'erreur indiquant qu'une addition inter-devises n'est pas autorisée.
