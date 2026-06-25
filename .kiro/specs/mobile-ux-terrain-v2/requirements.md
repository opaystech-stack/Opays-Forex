# Requirements Document

## Introduction

Cette spec décrit le **chantier UX terrain V2** d'OpaysBiz : une refonte d'expérience mobile
orientée usage réel des commerçants en RDC, construite **par-dessus** trois specs déjà livrées
sans aucune régression :

- **`mobile-merchant-suite`** : schéma Drift, auth/onboarding, multi-boutiques, employés/RBAC
  7 rôles, abonnement Free/Pro/Enterprise, POS + vente vocale, factures + WhatsApp, clients,
  crédits, sync offline-first, isolation multi-tenant.
- **`mobile-voice-first-ui`** : couche présentation voice-first (Bouton_Micro géant,
  Popup_Confirmation, TTS, SecureTokenStore à tokens masqués, abstractions STT/TTS/MicPermission).
- **`intelligent-stock-rag-ocr`** : RAG vectoriel (PGVector) et structuré (NL→SQL paramétré),
  OCR d'alimentation du stock (mobile + WhatsApp), gating par abonnement, Cloisonnement
  multi-boutique.

Le périmètre couvre **six chantiers**, tous soumis aux piliers non négociables (offline-first
strict, IA-first, WhatsApp-natif, mobile-first Android, français d'abord, conformité OHADA) et
au principe de **simplicité radicale** :

1. **Module Dépenses** (nouveau) : entité Depense persistée localement (Drift/SQLite) + file de
   sync, trois modes de saisie (vocal via le flux Gatekeeper, OCR d'un reçu, formulaire tactile
   ultra-simple), intégration aux calculs de rentabilité et au RAG structuré (marge nette
   Ventes − Dépenses, historique par catégorie).
2. **Tableaux de bord adaptatifs par rôle** : un écran d'accueil différent par Role
   (Caissier/Vendeur, Magasinier, Comptable, Propriétaire/Admin), avec les fonctions secondaires
   reléguées dans un menu « Plus », en préservant le RBAC et le gating d'abonnement.
3. **Simplification IA & onboarding express** : suppression du sélecteur de source documentaire
   (barre de recherche unique + micro unique), Routeur_Semantique côté Backend décidant seul de
   la source RAG, onboarding en 30 secondes, enrichissement RAG déplacé dans un espace optionnel.
4. **Unification de la charte visuelle** : fusion des chartes Navy et Teal en une charte premium
   unique, mode vocal traité comme un **état visuel** (overlay sombre élégant) et non comme une
   seconde feuille de style, source unique de tokens sans casser les écrans existants.
5. **Résilience terrain (bruit & réseau)** : repli automatique sur le parser NLU local en cas de
   latence réseau, garantie qu'une commande vocale atteint toujours un brouillon local, et
   correction STT rapide par champ (suggestions phonétiques, redictée d'un mot, boutons de
   suggestion).
6. **Résolution de dette technique** : persistance de la file d'import OCR dans Drift/SQLite,
   et branchement réel de `image_picker` (photo) et `file_picker` (PDF/Excel) en remplacement
   des coutures de test (mocks).

Contraintes transversales : montants monétaires en **entiers d'unités mineures + code de devise**
(jamais de flottant) ; isolation multi-tenant **double niveau**
`(tenant_id == Boss_ID) AND (store_id == active_store_id)` ; offline-first strict (le téléphone
est la source de vérité, jamais de message « connexion requise ») ; accessibilité (contraste
WCAG ≥ 4.5:1, Cible_Tactile ≥ 48 dp, Bouton_Micro ≥ 96 dp) ; français d'abord ; sécurité OWASP
et requêtes SQL paramétrées ; conformité OHADA (distinction trésorerie/bénéfice).

## Glossary

- **App_Mobile** : Application Flutter OpaysBiz pour Android, offline-first, cible smartphones
  d'entrée de gamme, couches `data / domain / application / presentation`.
- **Backend** : API NestJS OpaysBiz exposant les endpoints métier et orchestrant les services IA.
- **Service_IA** : Microservices Python/FastAPI (`ocr-service`, `voice-service`,
  `assistant-service`) appelés par le Backend derrière des interfaces d'abstraction.
- **Commercant** : Utilisateur final propriétaire ou employé d'un commerce utilisant l'App_Mobile.
- **Tenant** : Entité commerçant (compte entreprise) isolée des autres tenants, identifiée par
  `tenant_id`, égal au Boss_ID du Patron propriétaire.
- **Boss_ID** : Identifiant du Patron propriétaire du Tenant, égal au `tenant_id`.
- **Boutique** : Point de vente appartenant à un Tenant, identifiée par `store_id`.
- **Boutique_Active** : Boutique actuellement sélectionnée, identifiée par `active_store_id`,
  contexte de toutes les opérations de vente, stock, dépenses, clients et requêtes IA.
- **Cloisonnement** : Filtre d'isolation à double niveau
  `(tenant_id == Boss_ID) AND (store_id == active_store_id)` appliqué à toute opération.
- **Role** : Rôle RBAC parmi { Super Admin, Proprietaire, Gestionnaire, Caissier, Magasinier,
  Comptable, Commercial }, défini dans `mobile-merchant-suite`. Un Commercant peut avoir un Role
  différent selon la Boutique.
- **Patron** : Commercant ayant le Role Proprietaire (ou Super Admin), disposant d'un accès
  transversal à toutes les Boutiques du Tenant.
- **Stockage_Local** : Base SQLite/Drift chiffrée (SQLCipher) sur l'appareil, source de vérité
  primaire de l'App_Mobile.
- **File_Sync** : File d'attente persistante des modifications locales en attente de
  synchronisation avec le Backend.
- **Money** : Représentation monétaire en entier d'unités mineures (`amountMinor`) associée à un
  code de devise (`currency`), parmi { USD, CDF }. Jamais représentée par un flottant.
- **Depense** : Charge enregistrée par un Commercant, comportant `id`, `tenantId`, `storeId`,
  `amountMinor`, `currency`, `category`, `description`, `createdAt`.
- **Categorie_Depense** : Catégorie d'une Depense parmi { transport, loyer, électricité,
  salaires, achat marchandise, divers }.
- **Module_Depenses** : Ensemble des fonctions de l'App_Mobile dédiées à la saisie, à la
  consultation et à la synchronisation des Depense.
- **Flux_Gatekeeper** : Flux vocal existant voix → brouillon → confirmation explicite → commit
  local-first, défini dans `mobile-voice-first-ui` et réutilisé pour les Depense.
- **Brouillon_Vente** : Objet immuable en mémoire représentant une vente non confirmée, non
  persisté tant qu'il n'est pas confirmé (défini dans `mobile-voice-first-ui`).
- **Brouillon_Depense** : Objet immuable en mémoire représentant une Depense non confirmée
  (montant, devise, catégorie, description, fournisseur éventuel), non persisté tant qu'il n'est
  pas confirmé.
- **Popup_Confirmation** : Boîte de dialogue modale affichant le récapitulatif d'un
  Brouillon_Vente ou d'un Brouillon_Depense avec confirmation tactile et vocale explicite.
- **Carte_Confirmation** : Contenu de la Popup_Confirmation enrichi de la correction par champ.
- **Service_OCR** : Capacité IA d'extraction depuis un document (facture, reçu), exposée par le
  Backend, définie dans `mobile-merchant-suite` et `intelligent-stock-rag-ocr`.
- **Recu** : Photographie d'un reçu de dépense fournie au Service_OCR pour pré-remplir un
  Brouillon_Depense (montant et fournisseur).
- **RAG_Vectoriel** : Capacité de recherche sémantique sur les documents non structurés (PDF,
  logos) via Embeddings + PGVector + LLM, définie dans `intelligent-stock-rag-ocr`.
- **RAG_Structurel** : Capacité de réponse métier traduisant une question en langage naturel en
  requête SQL paramétrée en lecture, exécutée sous Cloisonnement, définie dans
  `intelligent-stock-rag-ocr`.
- **Routeur_Semantique** : Composant Backend décidant seul, pour chaque Requete_IA, si la réponse
  est produite par le RAG_Vectoriel ou par le RAG_Structurel, sans choix de source par le
  Commercant.
- **Requete_IA** : Question en langage naturel (vocale ou textuelle) adressée à l'assistant.
- **Reponse_IA** : Réponse en langage naturel produite par le RAG_Vectoriel ou le RAG_Structurel.
- **Barre_Recherche_Unique** : Champ de saisie unique de l'assistant mobile, accompagné d'un
  unique Bouton_Micro, sans sélecteur de source documentaire.
- **Onboarding_Express** : Parcours d'inscription minimal en quatre étapes (Téléphone → OTP →
  Nom boutique → type de commerce) visant une durée cible de 30 secondes.
- **Espace_Base_Connaissances** : Espace optionnel et différé permettant l'enrichissement RAG
  (logo, Document_Entreprise), accessible après l'Onboarding_Express.
- **Tableau_Bord_Adaptatif** : Écran d'accueil dont la composition d'actions dépend du Role du
  Commercant et de la Boutique_Active.
- **Menu_Plus** : Tiroir latéral regroupant les fonctions secondaires (configuration,
  abonnement, pays, mentions légales).
- **Charte_Unifiee** : Charte visuelle premium unique (arrière-plan clair/navy + accents
  teal/turquoise sur les éléments interactifs majeurs) remplaçant les chartes Navy et Teal.
- **Tokens_Design** : Source unique de jetons de design (couleurs, typographie, espacement) de
  la Charte_Unifiee, remplaçant les ensembles dupliqués `AppColors` et `VoiceFirstColors`.
- **Mode_Vocal** : État visuel de l'App_Mobile présentant un overlay/panneau sombre élégant
  par-dessus la Charte_Unifiee pendant l'interaction vocale, sans seconde feuille de style.
- **Parser_NLU_Local** : Composant on-device de compréhension du langage en français réutilisant
  l'`IntentRecognizer` et le `SaleDraftBuilder` existants, produisant un Brouillon_Vente ou un
  Brouillon_Depense sans réseau.
- **Repli_Local** : Bascule automatique du traitement vocal vers le Parser_NLU_Local lorsque le
  réseau est indisponible ou que la latence dépasse le seuil défini.
- **Seuil_Latence** : Durée maximale d'attente d'une réponse vocale en ligne, fixée à 2 secondes,
  au-delà de laquelle le Repli_Local est déclenché.
- **Correction_STT** : Mécanisme de correction rapide par champ dans la Carte_Confirmation
  (suggestions de produits proches, redictée d'un mot, boutons de suggestion).
- **Suggestion_Proche** : Proposition issue d'une similarité phonétique ou floue sur le Catalogue
  ou sur les Categorie_Depense, présentée comme bouton à toucher unique.
- **Catalogue** : Ensemble des produits du Tenant pour la Boutique_Active, en Stockage_Local.
- **File_OCR** : File d'attente des demandes d'extraction OCR en attente de traitement.
- **Bouton_Micro** : Composant tactile principal déclenchant la capture vocale.
- **Cible_Tactile** : Zone interactive d'un composant, dimension minimale exprimée en pixels
  indépendants de la densité (dp).
- **SecureTokenStore** : Mécanisme de stockage sécurisé des tokens d'authentification sur
  l'appareil, dont la représentation textuelle masque les valeurs.
- **Journal_Audit** : Registre immuable enregistrant qui, quoi et quand pour toute action sensible.
- **Abonnement** : Plan de souscription du Tenant parmi { Free, Pro, Enterprise }.
- **Feature_Gating** : Mécanisme d'autorisation conditionnant l'accès à une fonctionnalité selon
  l'Abonnement, appliqué côté Backend ET frontend.

## Requirements

### Requirement 1: Entité Dépense et persistance locale offline-first

**User Story:** En tant que commerçant, je veux enregistrer mes dépenses directement sur mon
téléphone, afin de suivre mes charges même sans connexion.

#### Acceptance Criteria

1. WHEN un Commercant confirme la saisie d'une Depense, THE App_Mobile SHALL persister la Depense
   dans le Stockage_Local avec un `id` unique, `tenantId`, `storeId`, `amountMinor`, `currency`,
   `category`, une `description` d'au plus 280 caractères et un `createdAt` horodaté en UTC, avant
   toute communication réseau et en moins de 1 seconde après la confirmation.
2. THE App_Mobile SHALL représenter le montant de chaque Depense en Money, sous forme d'entier
   d'unités mineures `amountMinor` compris entre 1 et 999 999 999 999 inclus, associé à un code de
   devise `currency` parmi { USD, CDF }.
3. WHEN une Depense est persistée dans le Stockage_Local, THE App_Mobile SHALL ajouter exactement
   une fois la Depense à la File_Sync pour synchronisation avec le Backend.
4. THE App_Mobile SHALL attribuer chaque Depense à la Boutique_Active et au Tenant authentifié en
   renseignant `storeId` avec l'`active_store_id` et `tenantId` avec le Boss_ID courants.
5. WHILE aucun réseau n'est disponible, THE App_Mobile SHALL permettre l'enregistrement d'une
   Depense sans afficher de message « connexion requise » ni d'écran de chargement réseau bloquant.
6. THE App_Mobile SHALL restreindre l'affichage et la modification des Depense aux Depense dont le
   `tenantId` et le `storeId` satisfont simultanément le Cloisonnement du Commercant authentifié.
7. IF le montant d'une Depense est absent, non entier, ou inférieur ou égal à zéro, THEN THE
   App_Mobile SHALL refuser l'enregistrement, conserver les valeurs saisies, et afficher un message
   en français exigeant un montant entier strictement positif.
8. IF le `amountMinor` d'une Depense est supérieur à 999 999 999 999, THEN THE App_Mobile SHALL
   refuser l'enregistrement, conserver les valeurs saisies, et afficher un message en français
   indiquant le montant maximal autorisé.
9. IF la Categorie_Depense d'une Depense n'appartient pas à l'ensemble { transport, loyer,
   électricité, salaires, achat marchandise, divers }, THEN THE App_Mobile SHALL refuser
   l'enregistrement, conserver les valeurs saisies, et afficher un message en français indiquant
   les catégories autorisées.
10. IF l'écriture de la Depense dans le Stockage_Local échoue, THEN THE App_Mobile SHALL ne pas
    ajouter la Depense à la File_Sync, conserver les valeurs saisies, et afficher un message en
    français indiquant l'échec de l'enregistrement local.

### Requirement 2: Saisie vocale d'une dépense via le flux Gatekeeper

**User Story:** En tant que commerçant occupé, je veux dicter une dépense à voix haute, afin de
l'enregistrer en parlant sans saisie manuelle.

#### Acceptance Criteria

1. WHEN le Commercant déclenche la saisie vocale d'une Depense, THE App_Mobile SHALL utiliser le
   Flux_Gatekeeper pour produire un Brouillon_Depense à partir de la parole transcrite.
2. WHEN la transcription est finalisée, THE App_Mobile SHALL extraire du Brouillon_Depense le
   montant, la devise, la Categorie_Depense et la description lorsque ces éléments sont présents
   dans la parole (par exemple « J'ai payé cinq dollars pour le transport »).
3. WHEN un Brouillon_Depense est produit, THE App_Mobile SHALL afficher la Popup_Confirmation
   présentant le montant, la devise, la Categorie_Depense et la description.
4. THE App_Mobile SHALL exiger une confirmation explicite, tactile ou vocale, avant de persister
   un Brouillon_Depense en Depense.
5. WHEN le Commercant confirme le Brouillon_Depense, THE App_Mobile SHALL persister la Depense
   selon le Requirement 1.
6. WHEN le Commercant annule le Brouillon_Depense, THE App_Mobile SHALL abandonner le
   Brouillon_Depense sans le persister.
7. THE App_Mobile SHALL traiter le Brouillon_Depense uniquement en mémoire tant que le Commercant
   ne l'a pas confirmé.
8. IF la Categorie_Depense n'est pas déterminée à partir de la parole, THEN THE App_Mobile SHALL
   afficher la Popup_Confirmation avec la Categorie_Depense marquée comme à compléter avant
   confirmation.

### Requirement 3: Pré-remplissage d'une dépense par OCR d'un reçu

**User Story:** En tant que commerçant, je veux photographier un reçu, afin que l'application
pré-remplisse le montant et le fournisseur de ma dépense.

#### Acceptance Criteria

1. WHEN le Commercant fournit une photographie de Recu et qu'un réseau est disponible, THE
   App_Mobile SHALL transmettre le Recu au Service_OCR via le Backend pour extraction du montant et
   du fournisseur, avec un délai d'attente maximal de 30 secondes.
2. WHEN le Service_OCR retourne un montant et un fournisseur, THE App_Mobile SHALL construire un
   Brouillon_Depense pré-rempli avec le montant exprimé en Money dans la devise par défaut du
   magasin, et le fournisseur reporté dans la description tronquée à 280 caractères maximum.
3. WHEN le Brouillon_Depense pré-rempli est construit, THE App_Mobile SHALL afficher la
   Popup_Confirmation permettant la révision du montant, de la devise, de la Categorie_Depense et
   de la description avant confirmation.
4. IF aucun réseau n'est disponible au moment de la capture du Recu, THEN THE App_Mobile SHALL
   placer la demande d'extraction dans la File_OCR persistante et informer le Commercant en
   français que l'extraction sera effectuée automatiquement dès le retour du réseau, sans afficher
   de message bloquant ni d'écran de chargement réseau.
5. IF aucun montant n'est extrait du Recu, THEN THE App_Mobile SHALL afficher un Brouillon_Depense
   avec le montant marqué comme à compléter et permettre la saisie manuelle du montant.
6. IF le Service_OCR ne retourne aucun résultat dans le délai de 30 secondes ou retourne une
   erreur, THEN THE App_Mobile SHALL conserver la demande dans la File_OCR persistante pour une
   nouvelle tentative ultérieure et informer le Commercant en français que l'extraction sera
   réessayée, sans bloquer la saisie manuelle du montant et du fournisseur.
7. IF la photographie fournie dépasse 10 Mo ou n'est pas dans un format image pris en charge (JPEG
   ou PNG), THEN THE App_Mobile SHALL rejeter la capture et afficher en français un message
   indiquant le format et la taille attendus, sans créer de Brouillon_Depense.
8. THE App_Mobile SHALL exiger une confirmation explicite via la Popup_Confirmation avant de
   persister une Depense issue d'un Recu, selon le Requirement 2.

### Requirement 4: Formulaire tactile ultra-simple de dépense

**User Story:** En tant que commerçant, je veux saisir une dépense en quelques touchers, afin de
l'enregistrer rapidement sans dicter ni photographier.

#### Acceptance Criteria

1. WHEN le Commercant ouvre la saisie manuelle d'une Depense, THE App_Mobile SHALL afficher un
   formulaire comportant le montant, la devise, la Categorie_Depense et la description.
2. THE App_Mobile SHALL proposer la sélection de la Categorie_Depense parmi { transport, loyer,
   électricité, salaires, achat marchandise, divers } sous forme de boutons à toucher unique.
3. THE App_Mobile SHALL exposer pour chaque élément interactif du formulaire une Cible_Tactile
   d'au moins 48 dp de hauteur et 48 dp de largeur.
4. WHEN le Commercant valide le formulaire, THE App_Mobile SHALL persister la Depense selon le
   Requirement 1.
5. IF un champ obligatoire du formulaire est absent ou invalide, THEN THE App_Mobile SHALL
   afficher un message en français précisant le champ à corriger avant tout enregistrement.

### Requirement 5: Intégration des dépenses à la rentabilité et au RAG structuré

**User Story:** En tant que propriétaire, je veux connaître ma marge nette et l'historique de mes
dépenses en langage naturel, afin de piloter la rentabilité de mon commerce.

#### Acceptance Criteria

1. WHEN le Backend calcule la rentabilité d'une Boutique_Active sur une période, THE Backend SHALL
   calculer la marge nette comme la somme des Ventes moins la somme des Depense de la même
   Boutique_Active et de la même devise sur cette période.
2. THE Backend SHALL effectuer les calculs de rentabilité en arithmétique entière sur les
   `amountMinor`, sans flottant, et SHALL distinguer la trésorerie du bénéfice conformément au
   référentiel OHADA.
3. WHEN un Commercant autorisé soumet une Requete_IA portant sur la marge nette (par exemple
   « Quelle est ma marge nette ce mois-ci ? »), THE RAG_Structurel SHALL produire une Reponse_IA
   en français calculée comme Ventes − Dépenses sous Cloisonnement.
4. WHEN un Commercant autorisé soumet une Requete_IA portant sur l'historique des Depense (par
   exemple « Combien a-t-on dépensé en électricité ce mois-ci ? »), THE RAG_Structurel SHALL
   produire une Reponse_IA en français agrégeant les Depense de la Categorie_Depense et de la
   période concernées sous Cloisonnement.
5. THE RAG_Structurel SHALL générer exclusivement des requêtes SQL en lecture, paramétrées, sans
   concaténation de valeurs issues de la Requete_IA, pour interroger les Depense.
6. THE RAG_Structurel SHALL restreindre l'agrégation des Depense aux enregistrements dont le
   `tenant_id` et le `store_id` satisfont le Cloisonnement de la Requete_IA.

### Requirement 6: Tableau de bord adaptatif du Caissier/Vendeur

**User Story:** En tant que caissier ou vendeur, je veux un écran d'accueil ultra-minimaliste,
afin de vendre et d'enregistrer une dépense sans être distrait par des chiffres globaux.

#### Acceptance Criteria

1. WHERE le Role du Commercant authentifié est Caissier ou Commercial, THE App_Mobile SHALL
   afficher le Tableau_Bord_Adaptatif limité à quatre actions principales : « Vendre »,
   « Enregistrer une dépense petite caisse », « Consulter stock » et « Parler à l'Assistant ».
2. WHERE le Role du Commercant authentifié est Caissier ou Commercial, THE App_Mobile SHALL
   exclure du Tableau_Bord_Adaptatif les graphiques financiers globaux.
3. THE App_Mobile SHALL exposer chacune des quatre actions principales avec une Cible_Tactile d'au
   moins 48 dp de hauteur et 48 dp de largeur, et le Bouton_Micro avec une Cible_Tactile d'au
   moins 96 dp de hauteur et 96 dp de largeur.
4. WHEN le Caissier ou le Commercial active « Enregistrer une dépense petite caisse », THE
   App_Mobile SHALL ouvrir la saisie d'une Depense selon les Requirements 2, 3 ou 4.

### Requirement 7: Tableau de bord adaptatif du Magasinier

**User Story:** En tant que magasinier, je veux un écran d'accueil orienté logistique, afin de
gérer le stock sans accéder aux ventes ni aux dépenses.

#### Acceptance Criteria

1. WHERE le Role du Commercant authentifié est Magasinier, THE App_Mobile SHALL afficher le
   Tableau_Bord_Adaptatif orienté logistique avec l'alimentation du stock par OCR (photo ou
   facture), les mouvements de stock, les alertes de stock et les transferts entre Boutiques.
2. WHERE le Role du Commercant authentifié est Magasinier, THE App_Mobile SHALL exclure du
   Tableau_Bord_Adaptatif les actions de vente et d'enregistrement de Depense.
3. WHEN le Magasinier déclenche l'alimentation du stock par OCR, THE App_Mobile SHALL réutiliser
   le parcours OCR d'alimentation défini dans `intelligent-stock-rag-ocr` sans le redéfinir.

### Requirement 8: Tableau de bord adaptatif du Comptable

**User Story:** En tant que comptable, je veux un écran d'accueil centré sur les chiffres, afin
de consulter les rapports et de valider les dépenses sur l'ensemble des boutiques.

#### Acceptance Criteria

1. WHERE le Role du Commercant authentifié est Comptable, THE App_Mobile SHALL afficher le
   Tableau_Bord_Adaptatif centré sur les rapports de ventes, la validation des Depense sur
   plusieurs Boutiques, les crédits clients, les remboursements, l'historique des factures et
   l'accès au RAG_Structurel.
2. WHERE le Role du Commercant authentifié est Comptable, THE App_Mobile SHALL exclure du
   Tableau_Bord_Adaptatif le Bouton_Micro de vente comme action principale.
3. WHEN le Comptable valide une Depense, THE Backend SHALL enregistrer la validation dans le
   Journal_Audit avec l'identité du Comptable, l'identifiant de la Depense et l'horodatage.
4. THE App_Mobile SHALL restreindre les Depense et rapports affichés au Comptable aux Boutiques
   dont le `tenant_id` est égal au Boss_ID du Tenant authentifié.

### Requirement 9: Tableau de bord adaptatif du Propriétaire/Admin

**User Story:** En tant que propriétaire, je veux un écran d'administration complet, afin de
piloter mes boutiques, mon bénéfice net consolidé et mes abonnements.

#### Acceptance Criteria

1. WHERE le Role du Commercant authentifié est Proprietaire ou Super Admin, THE App_Mobile SHALL
   afficher le Tableau_Bord_Adaptatif complet avec la gestion multi-boutiques, le bénéfice net
   consolidé (Ventes − Dépenses), la gestion des Abonnement et l'assistant transversal.
2. WHEN le Patron consulte le bénéfice net consolidé, THE Backend SHALL agréger les Ventes et les
   Depense de l'ensemble des Boutiques dont le `tenant_id` est égal au Boss_ID du Patron, par
   devise et en arithmétique entière sur les `amountMinor`.
3. IF une agrégation consolidée référencerait une Boutique dont le `tenant_id` n'est pas égal au
   Boss_ID du Patron authentifié, THEN THE Backend SHALL exclure cette Boutique et ne retourner
   aucune de ses données.

### Requirement 10: Menu « Plus » et préservation du RBAC et du gating

**User Story:** En tant que commerçant, je veux que les réglages secondaires soient regroupés à
part, afin que mon écran d'accueil reste simple sans perdre l'accès aux fonctions de
configuration.

#### Acceptance Criteria

1. THE App_Mobile SHALL regrouper les fonctions secondaires de configuration, d'Abonnement, de
   pays et de mentions légales dans le Menu_Plus accessible depuis le Tableau_Bord_Adaptatif.
2. THE App_Mobile SHALL déterminer la composition du Tableau_Bord_Adaptatif et du Menu_Plus à
   partir du Role du Commercant authentifié et de la Boutique_Active.
3. WHERE le Role du Commercant n'autorise pas une fonction, THE App_Mobile SHALL masquer ou
   désactiver l'accès à cette fonction dans le Tableau_Bord_Adaptatif et le Menu_Plus.
4. THE App_Mobile SHALL conserver le Feature_Gating par Abonnement sur les fonctions affichées,
   en cohérence avec le gating appliqué par le Backend.
5. WHERE une fonctionnalité n'est pas incluse dans l'Abonnement courant, THE App_Mobile SHALL
   afficher la fonctionnalité comme verrouillée et SHALL proposer une invite de mise à niveau.
6. IF un Commercant atteint un endpoint pour une fonction non autorisée par son Role ou non
   incluse dans l'Abonnement, THEN THE Backend SHALL refuser la requête indépendamment de
   l'affichage de l'App_Mobile.

### Requirement 11: Barre de recherche unique et micro unique

**User Story:** En tant que commerçant, je veux poser ma question à un seul endroit, afin de ne
pas avoir à choisir entre « Documents » et « Données ».

#### Acceptance Criteria

1. THE App_Mobile SHALL présenter l'assistant via une Barre_Recherche_Unique accompagnée d'un
   unique Bouton_Micro.
2. THE App_Mobile SHALL exclure de l'assistant tout sélecteur de source documentaire (« Documents »
   ou « Données »).
3. WHEN le Commercant soumet une Requete_IA via la Barre_Recherche_Unique ou le Bouton_Micro, THE
   App_Mobile SHALL transmettre la Requete_IA au Backend sans indication de source.
4. THE Bouton_Micro de l'assistant SHALL exposer une Cible_Tactile d'au moins 96 dp de hauteur et
   96 dp de largeur.

### Requirement 12: Routeur sémantique de sélection de source RAG

**User Story:** En tant que commerçant, je veux que l'assistant choisisse seul où chercher la
réponse, afin d'obtenir une réponse pertinente sans connaître la mécanique interne.

#### Acceptance Criteria

1. WHEN le Backend reçoit une Requete_IA, THE Routeur_Semantique SHALL décider seul si la
   Requete_IA est traitée par le RAG_Vectoriel ou par le RAG_Structurel.
2. THE Routeur_Semantique SHALL appliquer le Cloisonnement de la Requete_IA quelle que soit la
   source RAG sélectionnée.
3. WHEN le Routeur_Semantique sélectionne une source, THE Backend SHALL produire la Reponse_IA via
   la source sélectionnée et la retourner en français.
4. IF le Routeur_Semantique ne peut pas déterminer une source pour une Requete_IA, THEN THE Backend
   SHALL retourner un message en français indiquant que la question n'a pas pu être interprétée.
5. THE Backend SHALL exclure de la sélection de source toute donnée provenant d'un `tenant_id` ou
   d'un `store_id` ne satisfaisant pas le Cloisonnement de la Requete_IA.

### Requirement 13: Onboarding express en 30 secondes

**User Story:** En tant que nouveau commerçant, je veux créer mon compte en quelques secondes,
afin de commencer à vendre immédiatement.

#### Acceptance Criteria

1. WHEN un nouveau Commercant démarre l'inscription, THE App_Mobile SHALL présenter
   l'Onboarding_Express en quatre étapes ordonnées : numéro de téléphone, vérification OTP, nom de
   boutique, type de commerce.
2. THE Onboarding_Express SHALL exclure de son parcours obligatoire l'ajout de logo et de
   Document_Entreprise.
3. WHEN le Commercant complète les quatre étapes de l'Onboarding_Express, THE App_Mobile SHALL
   créer le Tenant et la première Boutique et ouvrir le Tableau_Bord_Adaptatif.
4. IF la vérification OTP échoue, THEN THE App_Mobile SHALL afficher un message en français et
   permettre une nouvelle tentative sans réinitialiser le numéro de téléphone déjà saisi.
5. THE App_Mobile SHALL conserver les tokens d'authentification issus de l'Onboarding_Express dans
   le SecureTokenStore.

### Requirement 14: Espace « Base de connaissances » optionnel et différé

**User Story:** En tant que propriétaire, je veux enrichir l'assistant avec mon logo et mes
documents plus tard, afin de ne pas alourdir mon inscription initiale.

#### Acceptance Criteria

1. THE App_Mobile SHALL proposer l'enrichissement RAG (logo, Document_Entreprise) exclusivement
   dans l'Espace_Base_Connaissances accessible après l'Onboarding_Express.
2. WHERE le Role du Commercant authentifié est Proprietaire, THE App_Mobile SHALL afficher l'accès
   à l'Espace_Base_Connaissances.
3. WHEN le Patron importe un Document_Entreprise depuis l'Espace_Base_Connaissances, THE App_Mobile
   SHALL réutiliser le parcours d'import documentaire défini dans `intelligent-stock-rag-ocr` sans
   le redéfinir.
4. WHERE le Patron n'ajoute aucun logo ni Document_Entreprise, THE App_Mobile SHALL permettre
   l'usage de l'assistant via le RAG_Structurel sans bloquer le parcours.

### Requirement 15: Charte visuelle premium unifiée

**User Story:** En tant que responsable produit, je veux une charte visuelle unique et premium,
afin d'assurer une identité cohérente sur toute l'application.

#### Acceptance Criteria

1. THE App_Mobile SHALL appliquer la Charte_Unifiee avec un arrière-plan clair ou navy et des
   accents teal/turquoise sur les éléments interactifs majeurs.
2. THE App_Mobile SHALL définir les couleurs, la typographie et l'espacement de la Charte_Unifiee
   dans une source unique Tokens_Design.
3. THE App_Mobile SHALL respecter un ratio de contraste d'au moins 4.5:1 entre le texte et son
   arrière-plan sur l'ensemble des écrans de la Charte_Unifiee.
4. THE App_Mobile SHALL appliquer la Charte_Unifiee au Tableau_Bord_Adaptatif, à la
   Popup_Confirmation, à l'assistant et au Module_Depenses.

### Requirement 16: Source unique de tokens et non-régression visuelle

**User Story:** En tant que développeur, je veux une seule source de tokens de design, afin
d'éliminer les doublons sans casser les écrans existants.

#### Acceptance Criteria

1. THE Tokens_Design SHALL remplacer les ensembles de jetons dupliqués `AppColors` et
   `VoiceFirstColors` par une source unique.
2. THE App_Mobile SHALL référencer les couleurs, la typographie et l'espacement exclusivement via
   les Tokens_Design sur les écrans livrés par `mobile-merchant-suite`,
   `mobile-voice-first-ui` et `intelligent-stock-rag-ocr`.
3. THE App_Mobile SHALL préserver le comportement fonctionnel des écrans existants après l'adoption
   des Tokens_Design.
4. THE App_Mobile SHALL conserver le masquage des valeurs de tokens du SecureTokenStore
   indépendamment de l'unification de la charte.

### Requirement 17: Mode vocal traité comme un état visuel

**User Story:** En tant que commerçant, je veux que le mode vocal soit une vue élégante par-dessus
l'application, afin de garder une expérience cohérente pendant la dictée.

#### Acceptance Criteria

1. WHILE l'App_Mobile capture la parole, THE App_Mobile SHALL présenter le Mode_Vocal comme un
   overlay ou panneau sombre par-dessus la Charte_Unifiee.
2. THE Mode_Vocal SHALL réutiliser les Tokens_Design de la Charte_Unifiee sans introduire de
   seconde feuille de style.
3. WHEN la capture vocale se termine, THE App_Mobile SHALL retirer l'overlay du Mode_Vocal et
   revenir à l'affichage standard de la Charte_Unifiee.
4. WHILE le Mode_Vocal est affiché, THE App_Mobile SHALL maintenir un ratio de contraste d'au
   moins 4.5:1 entre le texte et l'arrière-plan de l'overlay.

### Requirement 18: Timeout intelligent et repli sur le parser NLU local

**User Story:** En tant que commerçant en zone à réseau faible, je veux que ma vente vocale
aboutisse même quand le réseau est lent, afin de ne jamais être bloqué pendant une vente.

#### Acceptance Criteria

1. IF aucun réseau n'est disponible lorsque le Commercant déclenche une commande vocale, THEN THE
   App_Mobile SHALL déclencher le Repli_Local et traiter la parole via le Parser_NLU_Local.
2. IF la réponse vocale en ligne n'est pas obtenue dans le Seuil_Latence de 2 secondes, THEN THE
   App_Mobile SHALL déclencher le Repli_Local et traiter la parole via le Parser_NLU_Local.
3. THE Parser_NLU_Local SHALL réutiliser l'`IntentRecognizer` et le `SaleDraftBuilder` existants
   en français pour produire un Brouillon_Vente ou un Brouillon_Depense sur l'appareil.
4. WHEN le Repli_Local est déclenché, THE App_Mobile SHALL produire un Brouillon_Vente ou un
   Brouillon_Depense local sans afficher de message « connexion requise » ni d'écran de chargement
   réseau bloquant.
5. WHEN le Repli_Local est déclenché, THE App_Mobile SHALL poursuivre le Flux_Gatekeeper jusqu'à
   la Popup_Confirmation à partir du brouillon produit localement.
6. THE App_Mobile SHALL garantir qu'une commande vocale aboutit toujours à un Brouillon_Vente ou
   à un Brouillon_Depense local, y compris lorsque le RAG documentaire en ligne est indisponible.

### Requirement 19: Correction STT rapide par champ dans la carte de confirmation

**User Story:** En tant que commerçant dans un environnement bruyant, je veux corriger un champ
mal transcrit en un geste, afin de valider ma vente sans tout ressaisir au clavier.

#### Acceptance Criteria

1. WHEN la Popup_Confirmation est affichée, THE Carte_Confirmation SHALL proposer pour chaque champ
   transcrit une Correction_STT permettant la correction sans ressaisie complète au clavier.
2. WHERE un champ correspond à un produit, THE Carte_Confirmation SHALL proposer des
   Suggestion_Proche issues d'une similarité phonétique ou floue sur le Catalogue de la
   Boutique_Active.
3. WHERE un champ correspond à une Categorie_Depense, THE Carte_Confirmation SHALL proposer des
   Suggestion_Proche issues des Categorie_Depense de l'ensemble { transport, loyer, électricité,
   salaires, achat marchandise, divers }.
4. THE Carte_Confirmation SHALL permettre la redictée d'un seul mot ou d'un seul champ sans
   relancer la dictée complète.
5. WHEN le Commercant touche une Suggestion_Proche, THE App_Mobile SHALL remplacer la valeur du
   champ concerné par la Suggestion_Proche sélectionnée et mettre à jour le récapitulatif.
6. THE Carte_Confirmation SHALL exposer chaque Suggestion_Proche et chaque contrôle de
   Correction_STT avec une Cible_Tactile d'au moins 48 dp de hauteur et 48 dp de largeur.
7. THE App_Mobile SHALL exiger une confirmation explicite après toute Correction_STT avant de
   persister le Brouillon_Vente ou le Brouillon_Depense.

### Requirement 20: Persistance de la file d'import OCR dans Drift/SQLite

**User Story:** En tant que commerçant, je veux que mes imports OCR en attente survivent à la
fermeture de l'application, afin de ne perdre aucune extraction de facture ou de reçu.

#### Acceptance Criteria

1. WHEN une demande d'extraction OCR est mise en attente, THE App_Mobile SHALL persister la demande
   dans la File_OCR stockée en Drift/SQLite chiffré.
2. WHEN l'App_Mobile est fermée puis rouverte, THE App_Mobile SHALL restaurer les demandes de la
   File_OCR non encore traitées depuis le Stockage_Local.
3. WHEN un réseau est disponible, THE App_Mobile SHALL traiter les demandes de la File_OCR
   persistante puis les retirer de la File_OCR après traitement réussi.
4. IF le traitement d'une demande de la File_OCR échoue, THEN THE App_Mobile SHALL conserver la
   demande dans la File_OCR et SHALL réessayer lors de la prochaine détection réseau.
5. THE App_Mobile SHALL associer chaque demande de la File_OCR au `tenant_id` et au `store_id` du
   Commercant l'ayant créée.

### Requirement 21: Branchement réel des sélecteurs de photo et de fichier

**User Story:** En tant que commerçant, je veux prendre une photo ou choisir un fichier réel,
afin d'importer mes factures et reçus sans dépendre d'un mécanisme de test.

#### Acceptance Criteria

1. WHEN le Commercant déclenche une capture de photo (vente, Recu, facture, stock), THE App_Mobile
   SHALL utiliser `image_picker` pour fournir l'image réelle au parcours concerné.
2. WHEN le Commercant déclenche un import de fichier PDF ou Excel, THE App_Mobile SHALL utiliser
   `file_picker` pour fournir le fichier réel au parcours concerné.
3. THE App_Mobile SHALL déclarer `image_picker` et `file_picker` dans `pubspec.yaml` et les
   initialiser au bootstrap, en remplacement des coutures de test antérieures.
4. IF la permission d'accès à l'appareil photo ou aux fichiers est refusée, THEN THE App_Mobile
   SHALL afficher un message en français expliquant la permission requise et proposer un accès aux
   réglages.
5. THE App_Mobile SHALL préserver le comportement des parcours OCR existants après le remplacement
   des coutures de test par `image_picker` et `file_picker`.
