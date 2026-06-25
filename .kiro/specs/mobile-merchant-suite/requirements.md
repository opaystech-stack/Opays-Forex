# Requirements Document

## Introduction

Cette spec décrit la **suite commerçant mobile** d'OpaysBiz : le branchement complet de
l'application Flutter (`apps/mobile`) sur la logique métier déjà disponible côté backend
NestJS. L'app mobile est aujourd'hui un squelette (Clean Architecture `data / domain /
application / presentation`, Riverpod, Dio, offline-first SQLite/Drift). L'objectif est
d'exposer dans l'UI mobile les parcours métiers existants en respectant les trois piliers
non négociables d'OpaysBiz : **offline-first strict**, **IA-first** et **WhatsApp-natif**,
sous le principe directeur de **simplicité radicale**.

Le périmètre fonctionnel couvre quatre grands domaines :

1. **Inscription & Onboarding** — création de l'entreprise, questionnaire de personnalisation,
   et alimentation du stock « cold start » par import de fichier (Excel/PDF) ou photo de
   facture fournisseur traitée par OCR/IA.
2. **Espace Admin Propriétaire** — sélecteur multi-boutiques, gestion des employés et des
   rôles, gestion de l'abonnement (Free/Pro/Enterprise) avec fonctions premium verrouillées,
   et verrou réglementaire du module Assurance.
3. **Caisse (POS), Stocks & Facturation** — vente vocale ou manuelle décrémentant le stock
   local immédiatement, facture PDF avec QR code et partage WhatsApp, liens de commande
   produit WhatsApp.
4. **Base Clients, Prêts & Crédits** — annuaire clients, création de dettes, suivi des
   remboursements, et relance WhatsApp automatique en cas de retard.

Toutes les opérations respectent l'offline-first (le téléphone est source de vérité, jamais
d'écran « connexion requise »), une file de synchronisation, l'isolation multi-tenant /
multi-boutique, le RBAC à 7 rôles, la langue française d'abord, la cible smartphones Android
d'entrée de gamme, la charte graphique OpaysBiz et les exigences d'accessibilité tactile.

Le branchement aux endpoints backend (Auth, Stores, Employees, Subscription, Products/Stock/Sync,
Sales/Invoices, Customers, Credits, WhatsApp/Order-links, AI/OCR/Voice/Assistant,
Credit-scoring) se fait via les repositories de la couche `data` ; les écrans consomment ces
données via la couche `application` (Riverpod).

## Glossary

- **App_Mobile** : Application Flutter OpaysBiz pour Android, offline-first, cible smartphones
  d'entrée de gamme, couches `data / domain / application / presentation`.
- **Commercant** : Utilisateur final propriétaire ou employé d'un commerce utilisant l'App_Mobile.
- **Tenant** : Entité commerçant (compte entreprise) isolée des autres tenants. Identifiée par `tenantId`.
- **Boutique** : Point de vente appartenant à un Tenant. Un Tenant peut posséder plusieurs Boutiques.
- **Boutique_Active** : Boutique actuellement sélectionnée dans l'App_Mobile, contexte de
  toutes les opérations de vente, stock et clients affichées.
- **Role** : Rôle RBAC parmi { Super Admin, Propriétaire, Gestionnaire, Caissier, Magasinier,
  Comptable, Commercial }. Un Commercant peut avoir un Role différent selon la Boutique.
- **Proprietaire** : Role disposant de l'accès complet à l'Espace_Admin.
- **Caissier** : Role limité aux opérations de caisse et de vente.
- **Gestionnaire** : Role disposant de la gestion opérationnelle d'une Boutique sans les
  privilèges complets du Proprietaire.
- **Stockage_Local** : Base SQLite/Drift chiffrée (SQLCipher) sur l'appareil, source de vérité
  primaire de l'App_Mobile.
- **File_Sync** : File d'attente persistante des modifications locales en attente de
  synchronisation avec le Backend.
- **Backend** : API NestJS OpaysBiz exposant les endpoints métier.
- **Tunnel_Inscription** : Parcours d'inscription d'un nouveau Tenant (entreprise, compte
  Proprietaire) via `POST /auth/register`.
- **Onboarding** : Parcours de première connexion configurant le profil et amorçant le stock.
- **Questionnaire_Personnalisation** : Suite de questions à choix multiples (type de commerce,
  nombre d'employés) configurant le Profil_Commerce.
- **Profil_Commerce** : Ensemble des préférences issues du Questionnaire_Personnalisation
  appliquées à la configuration de l'App_Mobile.
- **Cold_Start_Stock** : Étape d'amorçage du catalogue produit en fin d'Onboarding.
- **Service_OCR** : Capacité IA d'extraction de produits depuis un document, exposée par
  `POST /ai/ocr/invoice` (PaddleOCR + NLU).
- **Catalogue** : Ensemble des produits du Tenant pour la Boutique_Active.
- **Espace_Admin** : Section de l'App_Mobile réservée au Proprietaire (boutiques, employés, abonnement).
- **Selecteur_Boutiques** : Composant permettant de basculer la Boutique_Active.
- **Invitation_Employe** : Mécanisme générant un code d'invitation ou un lien WhatsApp pour
  rattacher un employé à une Boutique avec un Role.
- **Abonnement** : Plan de souscription du Tenant parmi { Free, Pro, Enterprise } avec ses
  quotas et fonctions, exposé par `GET /subscription`.
- **Fonction_Premium** : Fonctionnalité non incluse dans le plan courant du Tenant.
- **Module_Assurance** : Module d'assurance affiché dans l'Espace_Admin, verrouillé et non
  souscriptible depuis l'App_Mobile pour motif réglementaire.
- **Vente** : Transaction de cession de produits décrémentant le stock et générant une facture.
- **Facture_PDF** : Document PDF d'une Vente, avec QR code, fourni par `GET /invoices/:id/pdf`.
- **QR_Code** : Code visuel inclus dans la Facture_PDF permettant la vérification de la facture.
- **Lien_Commande** : Lien public de commande produit partageable sur WhatsApp, géré par
  `/stores/order-links` et `/public/order-links/:linkId`.
- **Partage_WhatsApp** : Action de transmettre un contenu (facture, relance, lien) via WhatsApp.
- **Client** : Personne enregistrée dans l'annuaire d'un Tenant (nom, téléphone, numéro WhatsApp).
- **Client_Passage** : Acheteur non enregistré dans l'annuaire.
- **Credit** : Dette d'un Client envers le Tenant, créée par un prêt de montant, gérée par `/credits`.
- **Remboursement** : Paiement réduisant le solde d'un Credit, via `POST /credits/:id/payments`.
- **Relance_WhatsApp** : Message de relance automatique envoyé à un Client en retard de Remboursement.
- **Charte_Graphique** : Identité visuelle OpaysBiz (fond blanc / gris clair `#F4F6F8`, texte
  bleu marine `#032B5B`, accents turquoise `#00B4D8` et bleu `#007BFF`, coins arrondis 16 px,
  ombres douces, animations fluides).
- **Cible_Tactile** : Zone interactive d'un composant, dimension minimale exprimée en pixels
  indépendants de la densité (dp).

## Requirements

### Requirement 1: Inscription d'un nouveau commerçant

**User Story:** En tant que nouveau commerçant, je veux créer mon compte entreprise depuis mon
téléphone, afin de commencer à utiliser OpaysBiz immédiatement.

#### Acceptance Criteria

1. WHEN le Commercant soumet le formulaire d'inscription avec le nom d'entreprise, le nom, le
   numéro de téléphone et le mot de passe, THE App_Mobile SHALL transmettre la demande à
   `POST /auth/register` du Backend.
2. WHERE le numéro de téléphone est saisi, THE App_Mobile SHALL accepter le format international
   à indicatif pays (par exemple `+243...`).
3. WHEN l'inscription aboutit, THE App_Mobile SHALL conserver les tokens d'authentification dans
   le Stockage_Securise et ouvrir l'Onboarding.
4. IF le numéro de téléphone est déjà associé à un Tenant existant, THEN THE App_Mobile SHALL
   afficher un message en français indiquant que le compte existe déjà et proposer la connexion.
5. IF un champ obligatoire du formulaire est absent ou invalide, THEN THE App_Mobile SHALL
   afficher un message en français précisant le champ à corriger avant toute transmission au Backend.
6. THE App_Mobile SHALL afficher l'ensemble des libellés et messages de l'inscription en français.

### Requirement 2: Connexion du commerçant

**User Story:** En tant que commerçant déjà inscrit, je veux me connecter avec mon téléphone et
mon mot de passe, afin de retrouver mes données.

#### Acceptance Criteria

1. WHEN le Commercant soumet le numéro de téléphone et le mot de passe, THE App_Mobile SHALL
   transmettre la demande à `POST /auth/login` du Backend pour validation des identifiants.
2. WHEN le Backend valide les identifiants et retourne un succès, THE App_Mobile SHALL conserver
   les tokens d'authentification dans le Stockage_Securise et ouvrir l'écran principal.
3. IF le Backend rejette les identifiants à l'issue de la validation, THEN THE App_Mobile SHALL
   afficher un message en français indiquant l'échec de connexion sans révéler quel champ est
   incorrect et SHALL maintenir le Commercant sur l'écran de connexion sans conserver de tokens.
4. WHERE des tokens d'authentification valides sont déjà présents dans le Stockage_Securise, THE
   App_Mobile SHALL ouvrir l'écran principal sans redemander les identifiants.
5. THE App_Mobile SHALL exclure le mot de passe et les tokens de toute journalisation et de tout
   message affiché à l'écran.

### Requirement 3: Questionnaire de personnalisation de l'onboarding

**User Story:** En tant que nouveau commerçant, je veux répondre à quelques questions simples,
afin que l'application s'adapte à mon type de commerce.

#### Acceptance Criteria

1. WHEN l'Onboarding démarre, THE App_Mobile SHALL afficher le Questionnaire_Personnalisation avec
   au moins le type de commerce et le nombre d'employés sous forme de choix multiples.
2. WHEN le Commercant valide le Questionnaire_Personnalisation, THE App_Mobile SHALL enregistrer le
   Profil_Commerce dans le Stockage_Local.
3. WHEN le Profil_Commerce est enregistré, THE App_Mobile SHALL appliquer la configuration
   correspondante à l'affichage des fonctions de l'écran principal.
4. WHERE le Commercant ignore une question facultative, THE App_Mobile SHALL appliquer une valeur
   par défaut documentée et poursuivre l'Onboarding.
5. THE App_Mobile SHALL permettre au Commercant de revenir à une question précédente du
   Questionnaire_Personnalisation avant validation.
6. IF le Questionnaire_Personnalisation ne peut pas s'afficher correctement, THEN THE App_Mobile
   SHALL bloquer la progression de l'Onboarding tant que le Questionnaire_Personnalisation n'est
   pas affiché correctement.

### Requirement 4: Amorçage du stock « cold start » par import de fichier

**User Story:** En tant que nouveau commerçant, je veux importer un fichier Excel ou PDF de mes
produits, afin de remplir mon catalogue sans tout saisir à la main.

#### Acceptance Criteria

1. WHEN le Commercant atteint l'étape Cold_Start_Stock, THE App_Mobile SHALL proposer l'import
   d'un fichier Excel ou PDF comme source d'amorçage du Catalogue.
2. WHEN le Commercant sélectionne un fichier Excel ou PDF, THE App_Mobile SHALL transmettre le
   fichier au Service_OCR via `POST /ai/ocr/invoice` pour extraction des produits.
3. WHEN le Service_OCR retourne des produits extraits, THE App_Mobile SHALL afficher la liste des
   produits extraits pour révision avant ajout au Catalogue.
4. WHEN le Commercant confirme la liste révisée, THE App_Mobile SHALL ajouter les produits au
   Catalogue dans le Stockage_Local et créer les entrées correspondantes dans la File_Sync.
5. IF aucun produit n'est extrait du fichier, THEN THE App_Mobile SHALL afficher un message en
   français invitant à réessayer ou à saisir les produits manuellement.

### Requirement 5: Amorçage du stock « cold start » par photo de facture

**User Story:** En tant que nouveau commerçant, je veux photographier une facture fournisseur
papier, afin que l'application en extraie mes produits automatiquement.

#### Acceptance Criteria

1. WHEN le Commercant choisit l'amorçage par photo à l'étape Cold_Start_Stock, THE App_Mobile
   SHALL permettre la capture d'une photographie de facture fournisseur.
2. WHEN la photographie est capturée, THE App_Mobile SHALL transmettre l'image au Service_OCR via
   `POST /ai/ocr/invoice` pour extraction des produits.
3. WHEN le Service_OCR retourne des produits extraits, THE App_Mobile SHALL afficher la liste des
   produits extraits pour révision avant ajout au Catalogue.
4. IF aucun réseau n'est disponible au moment de la capture, THEN THE App_Mobile SHALL placer la
   demande d'extraction dans la File_Sync et informer le Commercant en français que l'extraction
   sera effectuée dès le retour du réseau.
5. WHEN la demande d'extraction en attente est traitée après retour du réseau, THE App_Mobile SHALL
   notifier le Commercant que les produits extraits sont prêts à être révisés.
6. THE App_Mobile SHALL permettre au Commercant de terminer l'Onboarding sans amorcer le stock et
   d'ajouter des produits ultérieurement.

### Requirement 6: Sélecteur multi-boutiques

**User Story:** En tant que propriétaire de plusieurs boutiques, je veux basculer d'une boutique à
l'autre instantanément, afin de gérer chaque point de vente séparément.

#### Acceptance Criteria

1. WHERE le Tenant possède plusieurs Boutiques, THE App_Mobile SHALL afficher le Selecteur_Boutiques
   dans l'Espace_Admin.
2. WHEN le Commercant sélectionne une Boutique dans le Selecteur_Boutiques, THE App_Mobile SHALL
   définir cette Boutique comme Boutique_Active.
3. WHEN la Boutique_Active change, THE App_Mobile SHALL afficher les données de vente, de stock et
   de clients de la Boutique_Active depuis le Stockage_Local sans afficher d'écran de chargement réseau bloquant.
4. THE App_Mobile SHALL afficher en permanence le nom de la Boutique_Active sur l'écran principal.
5. THE App_Mobile SHALL restreindre l'affichage aux seules Boutiques appartenant au Tenant authentifié.
6. WHILE une seule Boutique existe pour le Tenant, THE App_Mobile SHALL définir cette Boutique
   comme Boutique_Active sans présenter de choix.

### Requirement 7: Gestion des employés et des rôles

**User Story:** En tant que propriétaire, je veux gérer mes employés et leurs rôles, afin de
contrôler qui accède à quelles fonctions de ma boutique.

#### Acceptance Criteria

1. WHERE le Commercant authentifié a le Role Proprietaire, THE App_Mobile SHALL afficher la liste
   des employés de la Boutique_Active via `GET /employees`.
2. WHEN le Proprietaire crée un employé avec un Role parmi { Caissier, Gestionnaire }, THE
   App_Mobile SHALL transmettre la création à `POST /employees` du Backend.
3. WHEN le Proprietaire modifie le Role d'un employé, THE App_Mobile SHALL transmettre la
   modification à `PATCH /employees/:id` du Backend.
4. WHEN le Proprietaire active « Inviter un employé », THE App_Mobile SHALL générer un code
   d'invitation ou un Lien_Commande WhatsApp permettant le rattachement de l'employé à la Boutique_Active.
5. IF le Commercant authentifié n'a pas le Role Proprietaire, THEN THE App_Mobile SHALL masquer la
   gestion des employés et afficher uniquement les fonctions autorisées pour son Role.
6. THE App_Mobile SHALL restreindre la gestion des employés aux employés rattachés au Tenant authentifié.

### Requirement 8: Gestion de l'abonnement et fonctions premium

**User Story:** En tant que propriétaire, je veux voir mon plan d'abonnement et ses limites, afin
de savoir quelles fonctions premium nécessitent une mise à niveau.

#### Acceptance Criteria

1. WHEN le Proprietaire ouvre la gestion de l'abonnement, THE App_Mobile SHALL afficher le plan
   courant et les limites d'usage via `GET /subscription`.
2. THE App_Mobile SHALL afficher les plans disponibles parmi { Free, Pro, Enterprise } via
   `GET /subscription/plans`.
3. WHERE le plan courant est Free, THE App_Mobile SHALL afficher chaque Fonction_Premium avec un
   indicateur visuel grisé et un cadenas tout en conservant la Fonction_Premium tactile.
4. WHEN le Proprietaire touche une Fonction_Premium verrouillée non incluse dans le plan courant,
   THE App_Mobile SHALL afficher une invite de mise à niveau présentant l'option de changement de
   plan via `POST /subscription/change`.
5. WHEN le Proprietaire confirme un changement de plan, THE App_Mobile SHALL transmettre la
   demande à `POST /subscription/change` du Backend et afficher le plan mis à jour.
6. THE App_Mobile SHALL afficher les limites d'usage atteintes par rapport aux quotas du plan courant.

### Requirement 9: Verrou réglementaire du module Assurance

**User Story:** En tant que propriétaire, je veux comprendre pourquoi le module Assurance est
indisponible, afin de savoir qu'il n'est pas souscriptible depuis le mobile pour raison réglementaire.

#### Acceptance Criteria

1. THE App_Mobile SHALL afficher le Module_Assurance dans l'Espace_Admin avec un indicateur visuel
   grisé et un cadenas.
2. THE App_Mobile SHALL afficher, à proximité du Module_Assurance, une mention réglementaire en
   français indiquant que la souscription d'assurance n'est pas disponible depuis l'App_Mobile.
3. WHEN le Commercant active le Module_Assurance, THE App_Mobile SHALL afficher la mention
   réglementaire et SHALL maintenir le Module_Assurance non souscriptible.
4. IF la mention réglementaire ne peut pas être affichée avec succès, THEN THE App_Mobile SHALL
   bloquer l'activation du Module_Assurance tant que la mention réglementaire n'a pas été affichée
   avec succès.
5. THE App_Mobile SHALL empêcher toute soumission de souscription au Module_Assurance depuis l'App_Mobile.

### Requirement 10: Vente et décrément immédiat du stock

**User Story:** En tant que commerçant, je veux que chaque vente diminue mon stock immédiatement,
afin que mes quantités restent justes même hors connexion.

#### Acceptance Criteria

1. WHEN une Vente est confirmée par dictée vocale ou par saisie manuelle, THE App_Mobile SHALL
   enregistrer la Vente dans le Stockage_Local avant toute communication réseau.
2. WHEN une Vente est enregistrée, THE App_Mobile SHALL décrémenter immédiatement la quantité en
   stock des produits vendus dans le Stockage_Local, indépendamment du succès de l'enregistrement
   de la Vente.
3. WHEN une Vente est enregistrée, THE App_Mobile SHALL créer le mouvement de stock correspondant
   et ajouter la Vente et le mouvement de stock à la File_Sync pour synchronisation via `/sync`,
   y compris en cas de stock insuffisant.
4. WHILE aucun réseau n'est disponible, THE App_Mobile SHALL permettre l'enregistrement des Ventes
   sans afficher de message « connexion requise » ni d'écran de chargement réseau bloquant.
5. IF la quantité en stock d'un produit est insuffisante pour la Vente, THEN THE App_Mobile SHALL
   afficher un avertissement en français et SHALL permettre au Commercant de poursuivre ou d'annuler la Vente.
6. THE App_Mobile SHALL attribuer chaque Vente à la Boutique_Active et au Tenant authentifié.

### Requirement 11: Facture PDF avec QR code et partage WhatsApp

**User Story:** En tant que commerçant, je veux montrer ou envoyer la facture au client dès la
vente confirmée, afin de fournir une preuve d'achat immédiate.

#### Acceptance Criteria

1. WHEN une Vente est confirmée, THE App_Mobile SHALL récupérer la Facture_PDF associée via
   `GET /invoices/:id/pdf` et l'afficher au Commercant.
2. THE App_Mobile SHALL afficher la Facture_PDF avec son QR_Code.
3. THE App_Mobile SHALL afficher un bouton « Partager sur WhatsApp » à proximité de la Facture_PDF.
4. WHEN le Commercant active « Partager sur WhatsApp », THE App_Mobile SHALL déclencher le
   Partage_WhatsApp de la Facture_PDF vers le destinataire choisi.
5. IF aucun réseau n'est disponible au moment de la confirmation, THEN THE App_Mobile SHALL placer
   la demande de Facture_PDF dans la File_Sync et informer le Commercant en français que la facture
   sera disponible dès le retour du réseau.
6. WHEN la Facture_PDF en attente devient disponible après retour du réseau, THE App_Mobile SHALL
   notifier le Commercant que la facture est prête à être partagée.

### Requirement 12: Lien de commande produit sur WhatsApp

**User Story:** En tant que commerçant, je veux publier un lien de commande d'un produit sur
WhatsApp en un clic, afin que mes clients commandent à distance.

#### Acceptance Criteria

1. WHEN le Commercant active la génération d'un Lien_Commande pour un produit, THE App_Mobile SHALL
   créer le Lien_Commande via `POST /stores/order-links` du Backend.
2. WHEN le Lien_Commande est créé, THE App_Mobile SHALL proposer le Partage_WhatsApp du Lien_Commande
   en une seule action.
3. THE App_Mobile SHALL afficher la liste des Liens_Commande existants de la Boutique_Active via
   `GET /stores/order-links`.
4. IF la création du Lien_Commande échoue côté Backend, THEN THE App_Mobile SHALL afficher un
   message en français indiquant l'échec et permettre une nouvelle tentative.
5. THE App_Mobile SHALL restreindre la génération de Liens_Commande à la Boutique_Active du Tenant authentifié.

### Requirement 13: Annuaire des clients

**User Story:** En tant que commerçant, je veux tenir un annuaire de mes clients, afin de les
retrouver pour les ventes, les crédits et les relances.

#### Acceptance Criteria

1. WHEN le Commercant enregistre un Client avec un nom, un téléphone et un numéro WhatsApp, THE
   App_Mobile SHALL enregistrer le Client dans le Stockage_Local et l'ajouter à la File_Sync via `POST /customers`.
2. THE App_Mobile SHALL afficher la liste des Clients de la Boutique_Active depuis le Stockage_Local.
3. WHERE une Vente concerne un acheteur non enregistré, THE App_Mobile SHALL permettre d'attribuer
   la Vente à un Client_Passage sans création de fiche Client.
4. IF un Client est enregistré sans numéro WhatsApp, THEN THE App_Mobile SHALL conserver la fiche
   Client et SHALL désactiver les actions de Partage_WhatsApp pour ce Client.
5. THE App_Mobile SHALL restreindre l'affichage des Clients aux Clients du Tenant authentifié.

### Requirement 14: Prêt à un client (création de dette)

**User Story:** En tant que commerçant, je veux prêter un montant à un client, afin d'enregistrer
une dette et d'en assurer le suivi.

#### Acceptance Criteria

1. WHEN le Commercant sélectionne un Client et saisit un montant à prêter, THE App_Mobile SHALL
   créer un Credit dans le Stockage_Local et l'ajouter à la File_Sync via `POST /credits`.
2. THE App_Mobile SHALL associer chaque Credit à un Client enregistré du Tenant authentifié.
3. IF le montant à prêter est absent ou inférieur ou égal à zéro, THEN THE App_Mobile SHALL afficher
   un message en français indiquant qu'un montant valide est requis avant création du Credit.
4. WHILE aucun réseau n'est disponible, THE App_Mobile SHALL permettre la création d'un Credit sans
   afficher de message « connexion requise » ni d'écran de chargement réseau bloquant.
5. THE App_Mobile SHALL attribuer chaque Credit à la Boutique_Active et au Tenant authentifié.

### Requirement 15: Suivi des dettes et remboursements

**User Story:** En tant que commerçant, je veux suivre les dettes de mes clients et leurs
remboursements, afin de connaître le solde restant de chacun.

#### Acceptance Criteria

1. THE App_Mobile SHALL afficher la liste des Credits de la Boutique_Active avec leur solde restant
   via `GET /credits`.
2. WHEN le Commercant ouvre un Credit, THE App_Mobile SHALL afficher l'historique des Remboursements
   du Credit via `GET /credits/:id`.
3. WHEN le Commercant enregistre un Remboursement sur un Credit, THE App_Mobile SHALL enregistrer le
   Remboursement dans le Stockage_Local et l'ajouter à la File_Sync via `POST /credits/:id/payments`.
4. WHEN un Remboursement est enregistré, THE App_Mobile SHALL recalculer et afficher le solde restant du Credit.
5. IF un Remboursement dépasse le solde restant du Credit, THEN THE App_Mobile SHALL bloquer la
   transaction, refuser l'enregistrement du Remboursement et afficher un message en français
   exigeant un montant inférieur ou égal au solde restant avant de pouvoir poursuivre.

### Requirement 16: Relance WhatsApp en cas de retard

**User Story:** En tant que commerçant, je veux relancer un client en retard via WhatsApp en un
clic, afin de récupérer mon argent sans rédiger de message.

#### Acceptance Criteria

1. WHERE un Credit présente un retard de Remboursement, THE App_Mobile SHALL afficher un bouton
   « Relancer sur WhatsApp » pour le Credit concerné.
2. WHEN le Commercant active « Relancer sur WhatsApp », THE App_Mobile SHALL générer un message de
   Relance_WhatsApp en français incluant le nom du Client et le solde restant du Credit.
3. WHEN le message de Relance_WhatsApp est généré, THE App_Mobile SHALL déclencher le Partage_WhatsApp
   du message vers le numéro WhatsApp du Client.
4. IF le Client n'a pas de numéro WhatsApp enregistré, THEN THE App_Mobile SHALL désactiver le bouton
   « Relancer sur WhatsApp » et afficher un message en français indiquant qu'un numéro WhatsApp est requis.

### Requirement 17: Synchronisation offline-first transparente

**User Story:** En tant que commerçant souvent hors réseau, je veux que mes données se synchronisent
automatiquement, afin de ne jamais être bloqué et de retrouver mes données sur tous mes appareils.

#### Acceptance Criteria

1. THE App_Mobile SHALL utiliser le Stockage_Local comme source de vérité primaire de toutes les
   opérations de vente, stock, clients et crédits.
2. WHEN une connexion réseau est détectée, THE App_Mobile SHALL transmettre d'abord les modifications
   en attente de la File_Sync au Backend, puis télécharger les mises à jour serveur via `/sync`.
3. THE App_Mobile SHALL afficher un indicateur de statut de synchronisation non bloquant.
4. THE App_Mobile SHALL réaliser l'ensemble des parcours métier sans afficher de message
   « connexion requise » ni d'écran de chargement réseau bloquant.
5. IF la synchronisation d'une modification échoue, THEN THE App_Mobile SHALL conserver la modification
   dans la File_Sync et SHALL réessayer lors de la prochaine détection réseau.
6. IF des problèmes de synchronisation empêchent l'exécution d'un parcours métier, THEN THE
   App_Mobile SHALL laisser le parcours échouer silencieusement sans afficher de message bloquant.

### Requirement 18: Isolation multi-tenant et contrôle d'accès par rôle

**User Story:** En tant que responsable sécurité, je veux que chaque commerçant n'accède qu'à ses
propres données selon son rôle, afin de garantir la confidentialité entre tenants et boutiques.

#### Acceptance Criteria

1. THE App_Mobile SHALL inclure les tokens d'authentification du Tenant dans chaque appel au Backend.
2. THE App_Mobile SHALL afficher exclusivement les données du Tenant authentifié et de ses Boutiques.
3. WHERE le Role du Commercant n'autorise pas une fonction, THE App_Mobile SHALL masquer ou désactiver
   l'accès à cette fonction.
4. IF le Backend rejette un appel pour défaut d'autorisation, THEN THE App_Mobile SHALL afficher un
   message en français indiquant que l'action n'est pas autorisée pour le Role courant.
5. THE App_Mobile SHALL exclure les tokens d'authentification de toute journalisation et de tout
   message affiché à l'écran.

### Requirement 19: Charte graphique et accessibilité

**User Story:** En tant que responsable produit, je veux une interface cohérente et facile à toucher,
afin que les commerçants utilisent l'application sans erreur sur des smartphones d'entrée de gamme.

#### Acceptance Criteria

1. THE App_Mobile SHALL utiliser un fond blanc ou gris clair `#F4F6F8` comme arrière-plan principal.
2. THE App_Mobile SHALL utiliser le bleu marine `#032B5B` comme couleur de texte principale.
3. THE App_Mobile SHALL utiliser le turquoise `#00B4D8` et le bleu `#007BFF` comme couleurs d'accentuation.
4. THE App_Mobile SHALL appliquer des coins arrondis de 16 px et des ombres douces aux conteneurs principaux.
5. THE App_Mobile SHALL exposer pour chaque élément interactif principal une Cible_Tactile d'au moins
   48 dp de hauteur et 48 dp de largeur.
6. THE App_Mobile SHALL respecter un ratio de contraste d'au moins 4.5:1 entre le texte et son arrière-plan.
7. THE App_Mobile SHALL afficher l'ensemble des libellés, invites et messages en français quel que
   soit le réglage de langue de l'appareil, sans permettre au Commercant de modifier la langue.
