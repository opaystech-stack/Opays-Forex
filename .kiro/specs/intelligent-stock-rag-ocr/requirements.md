# Requirements Document

## Introduction

Cette spec décrit la couche **intelligence multi-boutiques** d'OpaysBiz : RAG (Retrieval
Augmented Generation) vectoriel et structuré, OCR d'alimentation du stock (mobile + WhatsApp
entrant), onboarding documentaire, et gating par abonnement. Elle ajoute des capacités
**IA-first** par-dessus deux specs déjà livrées, sans les refaire :

- **`mobile-merchant-suite`** : schéma Drift, auth/session, onboarding, cold-start/OCR,
  admin multi-boutiques, employés/RBAC 7 rôles, abonnement + premium, POS + vente vocale
  (flux « Gatekeeper » voix → Brouillon_Vente → confirmation → vente engagée), factures +
  WhatsApp, clients, crédits, sync offline-first (push-avant-pull avec résolution de
  conflits), sécurité multi-tenant / RBAC.
- **`mobile-voice-first-ui`** : couche présentation voice-first (thème teal, SecureTokenStore
  à tokens masqués, abstractions STT/TTS/MicPermission/ProductResolver, contrôleur voice-first
  avec invariant de sûreté, route `/voice-first`).

Le périmètre couvre huit domaines :

1. **RAG vectoriel** — import de documents non structurés (PDF, logos, profils, politiques)
   par le Patron, chunking + embeddings + stockage vectoriel (PGVector dans PostgreSQL côté
   serveur), recherche sémantique vocale, quota par plan d'abonnement.
2. **RAG structuré** — LLM couplé aux bases SQLite/PostgreSQL, traduction question → requête
   SQL paramétrée exécutée uniquement sur la Boutique_Active concernée, réponse métier.
3. **Cloisonnement strict** mémoire/RAG multi-boutique : filtre double niveau
   `(tenant_id == Boss_ID) AND (store_id == active_store_id)`, accès transversal du Patron.
4. **Acceptation d'Internet** pour les fonctions intelligentes (STT/TTS cloud, LLM + base
   vectorielle serveur), tout en gardant le cœur métier 100 % offline-first.
5. **Gating par abonnement** (Gratuit / Pro / Enterprise) appliqué côté backend ET frontend.
6. **Mobile — alimentation du stock par OCR** : photo/import de facture dans la gestion de
   stock, révision des articles extraits, fuzzy match au catalogue, mouvements de stock « IN ».
7. **Mobile — onboarding questionnaire** : formulaire à choix multiples avec logo et documents
   d'entreprise qui alimentent le RAG.
8. **Backend — images WhatsApp entrantes** : récupération/téléchargement, identification du
   tenant + boutique via numéro, OCR, brouillon d'alimentation stock, réponse WhatsApp avec
   récap + lien unique de confirmation.

Contraintes transversales : architecture en couches strictes Domain → Data → UI ;
SecureTokenStore (toString masqué, pas de fuite en logs) ; charte Teal/White/Navy
(VoiceFirstColors), contraste WCAG ≥ 4.5:1, cibles tactiles ≥ 48 dp et Bouton_Micro ≥ 96 dp ;
sécurité OWASP, requêtes paramétrées, idempotence des webhooks WhatsApp, journal d'audit ;
offline-first non négociable pour le cœur ; montants en entiers d'unités mineures + devise ;
conformité OHADA/RGPD ; protection contre l'injection de prompt et la fuite de données
cross-tenant dans les réponses RAG.

## Glossary

- **App_Mobile** : Application Flutter OpaysBiz pour Android, offline-first, couches
  `data / domain / application / presentation`.
- **Backend** : API NestJS OpaysBiz exposant les endpoints métier et orchestrant les services IA.
- **Service_IA** : Microservices Python/FastAPI (`ocr-service`, `voice-service`,
  `assistant-service`) appelés par le Backend derrière des interfaces d'abstraction.
- **Tenant** : Entité commerçant (compte entreprise) isolée des autres tenants, identifiée par
  `tenant_id`. Le `tenant_id` correspond au `Boss_ID` du Patron propriétaire.
- **Boss_ID** : Identifiant du Patron propriétaire du Tenant, égal au `tenant_id`.
- **Boutique** : Point de vente appartenant à un Tenant, identifiée par `store_id`. Un Tenant
  peut posséder plusieurs Boutiques.
- **Boutique_Active** : Boutique actuellement sélectionnée, identifiée par `active_store_id`,
  contexte de toutes les opérations de vente, stock, clients et requêtes IA.
- **Patron** : Utilisateur ayant le Role Proprietaire (Admin), disposant d'un accès transversal
  à toutes les Boutiques du Tenant.
- **Vendeur** : Utilisateur employé rattaché à une seule Boutique avec un Role non transversal
  (par exemple Caissier ou Magasinier).
- **Role** : Rôle RBAC parmi { Super Admin, Proprietaire, Gestionnaire, Caissier, Magasinier,
  Comptable, Commercial }, défini dans la spec `mobile-merchant-suite`.
- **Document_Entreprise** : Document non structuré importé par le Patron (PDF, image de logo,
  profil d'entreprise, politique commerciale) destiné à alimenter le RAG_Vectoriel.
- **Chunk** : Segment de texte issu du découpage (chunking) d'un Document_Entreprise.
- **Embedding** : Représentation vectorielle numérique d'un Chunk, produite par le Service_IA.
- **PGVector** : Extension PostgreSQL stockant les Embeddings et permettant la recherche par
  similarité vectorielle côté Backend.
- **Magasin_Vectoriel** : Ensemble des Embeddings stockés via PGVector, indexés par `tenant_id`
  et `store_id`.
- **RAG_Vectoriel** : Capacité de recherche sémantique sur les Document_Entreprise via
  Embeddings + Magasin_Vectoriel + LLM.
- **RAG_Structurel** : Capacité de réponse métier traduisant une question en langage naturel en
  requête SQL paramétrée exécutée sur les données chiffrées de la Boutique_Active.
- **Service_LLM** : Grand modèle de langage hébergé côté serveur, utilisé pour la génération de
  réponses RAG et la traduction question → SQL.
- **Service_STT_Cloud** : Service cloud de transcription parole → texte haute qualité (par
  exemple Deepgram/Whisper), accédé derrière l'abstraction `SttProvider`.
- **Service_TTS_Cloud** : Service cloud de synthèse texte → parole haute qualité (par exemple
  ElevenLabs), accédé derrière l'abstraction `TtsProvider`.
- **Requete_IA** : Question en langage naturel (vocale ou textuelle) adressée au RAG_Vectoriel
  ou au RAG_Structurel.
- **Reponse_IA** : Réponse en langage naturel produite par le RAG_Vectoriel ou le RAG_Structurel.
- **Cloisonnement** : Filtre d'isolation à double niveau
  `(tenant_id == Boss_ID) AND (store_id == active_store_id)` appliqué à toute opération RAG.
- **Service_OCR** : Capacité IA d'extraction d'articles depuis un document, exposée par
  `POST /ai/ocr/invoice` (PaddleOCR + NLU), définie dans `mobile-merchant-suite`.
- **Article_Extrait** : Ligne extraite par le Service_OCR comportant un nom, une quantité et un
  prix d'achat unitaire (`unitCostMinor`).
- **Brouillon_Alimentation** : Ensemble révisable d'Article_Extrait avant validation en
  mouvements de stock.
- **Mouvement_Stock_IN** : Mouvement de stock de type entrée (« IN ») augmentant la quantité, et
  exigeant un coût unitaire `unitCostMinor`.
- **Fuzzy_Match** : Rapprochement approximatif d'un Article_Extrait avec un produit existant du
  Catalogue local.
- **Catalogue** : Ensemble des produits du Tenant pour la Boutique_Active, en Stockage_Local.
- **Stockage_Local** : Base SQLite/Drift chiffrée (SQLCipher) sur l'appareil, source de vérité
  primaire de l'App_Mobile.
- **File_Sync** : File d'attente persistante des modifications locales en attente de
  synchronisation avec le Backend.
- **Abonnement** : Plan de souscription du Tenant parmi { Gratuit, Pro, Enterprise } avec ses
  quotas et fonctions, exposé par `GET /subscription`.
- **Feature_Gating** : Mécanisme d'autorisation conditionnant l'accès à une fonctionnalité selon
  l'Abonnement, appliqué côté Backend ET frontend.
- **Quota_RAG** : Volume maximal cumulé de Document_Entreprise autorisé pour le RAG_Vectoriel
  selon l'Abonnement (Pro : 50 Mo ; Enterprise : illimité ; Gratuit : non disponible).
- **Service_Tunnel_WhatsApp** : Service Backend (`WhatsAppController` + `WhatsAppFunnelService`)
  traitant les messages WhatsApp entrants et sortants.
- **Image_WhatsApp_Entrante** : Image reçue via le webhook WhatsApp entrant.
- **Lien_Confirmation** : Lien unique et à usage contrôlé permettant de confirmer un
  Brouillon_Alimentation issu d'une Image_WhatsApp_Entrante.
- **SecureTokenStore** : Mécanisme de stockage sécurisé des tokens d'authentification sur
  l'appareil, dont la représentation textuelle masque les valeurs.
- **VoiceFirstColors** : Palette de la charte (teal foncé `#0f2a36`, accent teal `#2a9d8f`,
  blanc, navy) définie dans `mobile-voice-first-ui`.
- **Bouton_Micro** : Composant tactile principal déclenchant la capture vocale.
- **Cible_Tactile** : Zone interactive d'un composant, dimension minimale exprimée en pixels
  indépendants de la densité (dp).
- **Injection_Prompt** : Tentative de manipulation du Service_LLM via un contenu malveillant
  inséré dans une Requete_IA ou un Document_Entreprise.
- **Journal_Audit** : Registre immuable enregistrant qui, quoi et quand pour toute action sensible.
- **Money** : Représentation monétaire en entier d'unités mineures associée à un code de devise.

## Requirements

### Requirement 1: Import de documents d'entreprise pour le RAG vectoriel

**User Story:** En tant que Patron, je veux importer mes documents d'entreprise (PDF, logo,
profil, politiques), afin que l'assistant puisse répondre à partir de leur contenu.

#### Acceptance Criteria

1. WHERE le Role du Commercant authentifié est Proprietaire, THE App_Mobile SHALL afficher la
   fonction d'import de Document_Entreprise.
2. WHEN le Patron sélectionne un Document_Entreprise au format PDF ou image, THE App_Mobile
   SHALL transmettre le Document_Entreprise au Backend avec le `tenant_id` et le `store_id`
   associés.
3. WHEN le Backend reçoit un Document_Entreprise, THE Backend SHALL produire des Chunks via
   chunking puis des Embeddings via le Service_IA, et SHALL stocker les Embeddings dans le
   Magasin_Vectoriel avec `tenant_id` et `store_id`.
4. WHEN l'indexation d'un Document_Entreprise est terminée, THE Backend SHALL retourner un
   statut indiquant que le Document_Entreprise est interrogeable.
5. IF le format du Document_Entreprise n'est pas pris en charge, THEN THE Backend SHALL rejeter
   l'import et retourner un message en français précisant les formats acceptés.
6. THE Backend SHALL associer chaque Embedding au `tenant_id` et au `store_id` du
   Document_Entreprise source.

### Requirement 2: Quota d'import RAG par plan d'abonnement

**User Story:** En tant que responsable produit, je veux limiter le volume documentaire selon le
plan, afin de respecter les paliers commerciaux Gratuit/Pro/Enterprise.

#### Acceptance Criteria

1. WHERE l'Abonnement du Tenant est Gratuit, THE Backend SHALL refuser l'import de
   Document_Entreprise et retourner un message en français invitant à passer à un plan supérieur.
2. WHERE l'Abonnement du Tenant est Pro, THE Backend SHALL autoriser l'import de Document_Entreprise
   tant que le volume cumulé reste inférieur ou égal au Quota_RAG de 50 Mo.
3. WHERE l'Abonnement du Tenant est Enterprise, THE Backend SHALL autoriser l'import de
   Document_Entreprise sans limite de volume.
4. IF un import porterait le volume cumulé au-delà du Quota_RAG du plan courant, THEN THE Backend
   SHALL refuser l'import et retourner le volume utilisé et le volume restant.
5. WHEN le Patron consulte le RAG_Vectoriel, THE App_Mobile SHALL afficher le volume utilisé et le
   Quota_RAG du plan courant.

### Requirement 3: Recherche sémantique vocale sur les documents (RAG vectoriel)

**User Story:** En tant que Patron, je veux poser une question à voix haute sur mes documents,
afin d'obtenir une réponse sans chercher dans les fichiers.

#### Acceptance Criteria

1. WHEN un Commercant autorisé soumet une Requete_IA de type documentaire, THE Backend SHALL
   produire l'Embedding de la Requete_IA et rechercher les Chunks les plus similaires dans le
   Magasin_Vectoriel filtré par le Cloisonnement.
2. WHEN des Chunks pertinents sont récupérés, THE Backend SHALL fournir ces Chunks au Service_LLM
   pour générer une Reponse_IA en français.
3. THE Backend SHALL restreindre les Chunks récupérés à ceux dont `tenant_id` et `store_id`
   satisfont le Cloisonnement de la Requete_IA.
4. IF aucun Chunk pertinent n'est trouvé, THEN THE Backend SHALL retourner une Reponse_IA en
   français indiquant qu'aucune information correspondante n'est disponible.
5. WHEN la Reponse_IA est produite et que la Requete_IA est vocale, THE App_Mobile SHALL énoncer
   la Reponse_IA via le Service_TTS_Cloud et l'afficher à l'écran.
6. THE Backend SHALL exclure de la Reponse_IA tout contenu provenant d'un autre `tenant_id` ou
   d'un `store_id` non autorisé pour la Requete_IA.

### Requirement 4: Réponses métier sur données chiffrées (RAG structuré)

**User Story:** En tant que commerçant, je veux interroger mes chiffres en langage naturel (par
exemple le résumé des ventes à crédit en attente), afin d'obtenir une réponse métier immédiate.

#### Acceptance Criteria

1. WHEN un Commercant autorisé soumet une Requete_IA de type données, THE Backend SHALL traduire
   la Requete_IA en requête SQL paramétrée via le Service_LLM.
2. THE Backend SHALL exécuter la requête SQL générée uniquement sur les données dont `store_id`
   est égal à `active_store_id` et `tenant_id` est égal au Boss_ID de la Requete_IA.
3. THE Backend SHALL générer exclusivement des requêtes SQL en lecture, paramétrées, sans
   concaténation de valeurs issues de la Requete_IA.
4. WHEN la requête SQL retourne un résultat, THE Backend SHALL produire une Reponse_IA en français
   résumant le résultat métier.
5. IF la Requete_IA ne peut pas être traduite en requête SQL valide, THEN THE Backend SHALL
   retourner un message en français indiquant que la question n'a pas pu être interprétée.
6. IF la requête SQL générée porte sur une table ou une opération non autorisée, THEN THE Backend
   SHALL refuser l'exécution et journaliser la tentative dans le Journal_Audit.

### Requirement 5: Cloisonnement strict de la mémoire et du RAG multi-boutique

**User Story:** En tant que responsable sécurité, je veux que chaque requête IA soit cloisonnée
par tenant et par boutique, afin d'empêcher toute fuite de données entre commerçants et boutiques.

#### Acceptance Criteria

1. THE Backend SHALL appliquer à toute Requete_IA le Cloisonnement
   `(tenant_id == Boss_ID) AND (store_id == active_store_id)` avant tout accès au Magasin_Vectoriel
   ou aux données structurées.
2. WHERE le Commercant est un Vendeur rattaché à une Boutique, THE Backend SHALL restreindre la
   Requete_IA aux Embeddings et données dont `store_id` est égal à la Boutique du Vendeur.
3. IF une Requete_IA cible un `tenant_id` différent du Tenant authentifié, THEN THE Backend SHALL
   refuser la Requete_IA et journaliser la tentative dans le Journal_Audit.
4. IF une Requete_IA cible un `store_id` non rattaché au Commercant authentifié, THEN THE Backend
   SHALL refuser la Requete_IA et journaliser la tentative dans le Journal_Audit.
5. THE Backend SHALL produire un échec vérifiable pour toute tentative d'accès cross-tenant ou
   cross-store lors des tests d'isolation.

### Requirement 6: Accès transversal du Patron et requêtes consolidées

**User Story:** En tant que Patron multi-boutiques, je veux changer de boutique active et obtenir
des réponses consolidées, afin de piloter l'ensemble de mes points de vente.

#### Acceptance Criteria

1. WHERE le Role du Commercant est Proprietaire, THE App_Mobile SHALL afficher la liste des
   Boutiques dont le `tenant_id` est égal au Boss_ID du Patron et permettre la sélection de l'une
   d'elles comme Boutique_Active.
2. WHEN le Patron sélectionne une Boutique appartenant à son Tenant comme Boutique_Active, THE
   Backend SHALL enregistrer de façon persistante le nouvel `active_store_id` et l'appliquer à
   toutes les Requete_IA reçues après l'enregistrement, en au plus 2 secondes.
3. IF le Patron sélectionne comme Boutique_Active une Boutique dont le `tenant_id` n'est pas égal
   au Boss_ID du Patron OU une Boutique inexistante, THEN THE Backend SHALL rejeter la sélection,
   conserver l'`active_store_id` précédent inchangé et retourner une indication d'erreur signalant
   une Boutique invalide ou non autorisée.
4. WHERE le Role du Commercant est Proprietaire ET la Requete_IA demande des données consolidées,
   THE Backend SHALL exécuter la Requete_IA sur l'ensemble des Boutiques dont le `tenant_id` est
   égal au Boss_ID du Patron, à l'exclusion de toute Boutique dont le `tenant_id` diffère du
   Boss_ID du Patron.
5. IF une requête consolidée référence au moins une Boutique dont le `tenant_id` n'est pas égal au
   Boss_ID du Patron authentifié, THEN THE Backend SHALL rejeter la requête sans retourner aucune
   donnée des Boutiques hors Tenant et retourner une indication d'erreur d'accès non autorisé.
6. IF le Commercant n'a pas le Role Proprietaire ET émet une requête consolidée multi-boutiques,
   THEN THE Backend SHALL refuser la requête, ne retourner aucune donnée consolidée et retourner
   une indication d'erreur signalant un Role insuffisant.

### Requirement 7: Fonctions intelligentes en ligne, cœur métier hors ligne

**User Story:** En tant que commerçant, je veux que les fonctions intelligentes utilisent Internet
quand il est disponible, afin de profiter d'une qualité élevée tout en gardant la vente et le stock
utilisables sans réseau.

#### Acceptance Criteria

1. THE App_Mobile SHALL exécuter les ventes manuelles et la gestion de stock sur le Stockage_Local
   sans dépendre d'une connexion réseau.
2. WHEN le Commercant déclenche une fonction intelligente (STT, TTS, RAG) et qu'un réseau est
   disponible, THE App_Mobile SHALL transmettre au Backend uniquement l'audio ou le texte de la
   Requete_IA.
3. THE Backend SHALL réaliser la transcription, la synthèse vocale, l'inférence LLM et la recherche
   vectorielle côté serveur via le Service_STT_Cloud, le Service_TTS_Cloud, le Service_LLM et le
   Magasin_Vectoriel.
4. IF aucun réseau n'est disponible lorsqu'une fonction intelligente est déclenchée, THEN THE
   App_Mobile SHALL afficher un message en français indiquant que la fonction intelligente
   nécessite Internet, sans bloquer l'accès aux fonctions cœur hors ligne.
5. WHEN une connexion réseau est rétablie, THE App_Mobile SHALL transmettre les modifications de la
   File_Sync au Backend, qui SHALL mettre à jour le Magasin_Vectoriel et les données interrogeables
   par le RAG.
6. THE App_Mobile SHALL accéder au Service_STT_Cloud et au Service_TTS_Cloud exclusivement derrière
   les abstractions `SttProvider` et `TtsProvider`.

### Requirement 8: Gating des fonctionnalités par abonnement

**User Story:** En tant que responsable produit, je veux que chaque fonctionnalité respecte les
limites du plan, afin que les paliers Gratuit/Pro/Enterprise soient appliqués de bout en bout.

#### Acceptance Criteria

1. THE Backend SHALL autoriser un nombre de Boutiques selon l'Abonnement : 1 pour Gratuit, 3 pour
   Pro, illimité pour Enterprise.
2. WHERE l'Abonnement est Gratuit, THE Backend SHALL fournir la vente vocale en mode NLU standard ;
   WHERE l'Abonnement est Pro, THE Backend SHALL ajouter l'apprentissage IA ; WHERE l'Abonnement
   est Enterprise, THE Backend SHALL fournir l'IA personnalisée.
3. WHERE l'Abonnement est Gratuit, THE Backend SHALL rendre le RAG_Vectoriel indisponible ; WHERE
   l'Abonnement est Pro, THE Backend SHALL fournir le RAG_Vectoriel jusqu'à 50 Mo ; WHERE
   l'Abonnement est Enterprise, THE Backend SHALL fournir le RAG_Vectoriel illimité avec rapports IA.
4. WHERE l'Abonnement est Gratuit, THE Backend SHALL fournir les notifications WhatsApp basiques ;
   WHERE l'Abonnement est Pro, THE Backend SHALL ajouter les relances de crédits ; WHERE
   l'Abonnement est Enterprise, THE Backend SHALL fournir les tunnels de commande complets.
5. WHERE l'Abonnement est Gratuit, THE Backend SHALL fournir les Rôles par défaut ; WHERE
   l'Abonnement est Pro, THE Backend SHALL autoriser les rôles personnalisés ; WHERE l'Abonnement
   est Enterprise, THE Backend SHALL autoriser les rôles sur-mesure.
6. IF un Commercant déclenche une fonctionnalité non incluse dans l'Abonnement courant, THEN THE
   Backend SHALL refuser l'opération et retourner un statut de mise à niveau requise.
7. WHERE une fonctionnalité n'est pas incluse dans l'Abonnement courant, THE App_Mobile SHALL
   afficher la fonctionnalité comme verrouillée et SHALL proposer une invite de mise à niveau.

### Requirement 9: Cohérence du gating entre backend et frontend

**User Story:** En tant que responsable sécurité, je veux que le gating soit appliqué côté serveur
en plus du masquage côté mobile, afin qu'aucune fonctionnalité premium ne soit accessible par
contournement de l'interface.

#### Acceptance Criteria

1. THE Backend SHALL appliquer le Feature_Gating à chaque endpoint concerné indépendamment de
   l'état d'affichage de l'App_Mobile.
2. IF une requête atteint un endpoint pour une fonctionnalité non incluse dans l'Abonnement, THEN
   THE Backend SHALL refuser la requête même lorsque l'App_Mobile a présenté la fonctionnalité comme
   disponible.
3. THE App_Mobile SHALL déterminer l'affichage verrouillé ou déverrouillé d'une fonctionnalité à
   partir de l'Abonnement retourné par `GET /subscription`.

### Requirement 10: Alimentation du stock par OCR depuis le mobile

**User Story:** En tant que commerçant, je veux photographier ou importer une facture d'achat dans
la gestion de stock, afin d'alimenter mon stock sans tout saisir à la main.

#### Acceptance Criteria

1. WHEN le Commercant ouvre la gestion de stock, THE App_Mobile SHALL afficher un bouton
   d'alimentation par photo ou par import de facture au format PDF ou Excel.
2. WHEN le Commercant fournit une photo ou un fichier de facture d'achat, THE App_Mobile SHALL
   transmettre le contenu au Service_OCR via `POST /ai/ocr/invoice` pour extraction des
   Article_Extrait.
3. WHEN le Service_OCR retourne des Article_Extrait, THE App_Mobile SHALL construire un
   Brouillon_Alimentation contenant pour chaque Article_Extrait un nom, une quantité et un prix
   d'achat unitaire `unitCostMinor`.
4. IF aucun réseau n'est disponible au moment de l'extraction, THEN THE App_Mobile SHALL placer la
   demande d'extraction dans la File_Sync et informer le Commercant en français que l'extraction
   sera effectuée dès le retour du réseau.
5. IF aucun Article_Extrait n'est obtenu, THEN THE App_Mobile SHALL afficher un message en français
   invitant à réessayer ou à saisir les articles manuellement.

### Requirement 11: Révision des articles extraits et validation en mouvements de stock

**User Story:** En tant que commerçant, je veux réviser et corriger les articles extraits avant
de valider, afin que mes entrées de stock et mes coûts d'achat soient justes.

#### Acceptance Criteria

1. WHEN un Brouillon_Alimentation est construit, THE App_Mobile SHALL afficher chaque
   Article_Extrait avec son nom, sa quantité et son prix d'achat unitaire `unitCostMinor` modifiables.
2. THE App_Mobile SHALL proposer pour chaque Article_Extrait un Fuzzy_Match avec les produits
   existants du Catalogue de la Boutique_Active.
3. WHEN le Commercant accepte un Fuzzy_Match, THE App_Mobile SHALL rattacher l'Article_Extrait au
   produit existant correspondant.
4. IF un Article_Extrait n'a pas de coût unitaire `unitCostMinor` renseigné, THEN THE App_Mobile
   SHALL bloquer la validation de cet Article_Extrait jusqu'à saisie d'un `unitCostMinor` valide.
5. WHEN le Commercant valide le Brouillon_Alimentation, THE App_Mobile SHALL créer pour chaque
   Article_Extrait un Mouvement_Stock_IN dans le Stockage_Local pour la Boutique_Active et l'ajouter
   à la File_Sync.
6. THE App_Mobile SHALL représenter le coût unitaire `unitCostMinor` en Money (entier d'unités
   mineures associé à un code de devise).

### Requirement 12: Onboarding par questionnaire avec logo et documents

**User Story:** En tant que nouveau commerçant, je veux renseigner mon entreprise et joindre mon
logo et mes documents au premier enregistrement, afin que l'assistant connaisse mon activité.

#### Acceptance Criteria

1. WHEN le Commercant effectue son premier enregistrement, THE App_Mobile SHALL afficher un
   questionnaire d'informations d'entreprise à choix multiples.
2. THE App_Mobile SHALL proposer dans le questionnaire l'ajout facultatif d'un logo et de
   Document_Entreprise.
3. WHEN le Commercant joint un Document_Entreprise au questionnaire, THE App_Mobile SHALL le
   transmettre au Backend pour alimentation du RAG_Vectoriel selon le Requirement 1.
4. WHERE le Commercant ne joint ni logo ni Document_Entreprise, THE App_Mobile SHALL permettre de
   terminer le questionnaire et d'ajouter ces éléments ultérieurement.
5. WHEN le questionnaire est validé, THE App_Mobile SHALL enregistrer les informations d'entreprise
   dans le Stockage_Local et les ajouter à la File_Sync.

### Requirement 13: Réception des images WhatsApp entrantes

**User Story:** En tant que commerçant, je veux envoyer une photo de facture par WhatsApp, afin
que l'application la récupère automatiquement pour alimenter mon stock.

#### Acceptance Criteria

1. WHEN le Service_Tunnel_WhatsApp reçoit un webhook contenant une Image_WhatsApp_Entrante, THE
   Backend SHALL vérifier la signature du webhook avant tout traitement.
2. WHEN un webhook WhatsApp valide est reçu, THE Service_Tunnel_WhatsApp SHALL télécharger
   l'Image_WhatsApp_Entrante associée.
3. IF un webhook WhatsApp porte un identifiant de message déjà traité, THEN THE Backend SHALL
   ignorer le webhook et ne pas créer de traitement en double.
4. THE Service_Tunnel_WhatsApp SHALL identifier le Tenant et la Boutique_Active à partir du numéro
   de l'expéditeur de l'Image_WhatsApp_Entrante.
5. IF le numéro de l'expéditeur ne correspond à aucun Tenant connu, THEN THE Service_Tunnel_WhatsApp
   SHALL ignorer l'Image_WhatsApp_Entrante et journaliser l'événement dans le Journal_Audit.

### Requirement 14: Brouillon d'alimentation et confirmation via WhatsApp

**User Story:** En tant que commerçant, je veux recevoir par WhatsApp un récapitulatif des articles
détectés et un lien de confirmation, afin de valider l'entrée en stock à distance.

#### Acceptance Criteria

1. WHEN une Image_WhatsApp_Entrante est identifiée comme facture d'achat, THE Service_Tunnel_WhatsApp
   SHALL transmettre l'image au Service_OCR pour produire un Brouillon_Alimentation rattaché au
   Tenant et à la Boutique_Active identifiés.
2. WHEN le Brouillon_Alimentation est produit, THE Service_Tunnel_WhatsApp SHALL envoyer une réponse
   WhatsApp automatique récapitulant les Article_Extrait détectés et un Lien_Confirmation unique.
3. THE Backend SHALL associer le Lien_Confirmation à un seul Brouillon_Alimentation, au Tenant et à
   la Boutique_Active concernés.
4. WHEN le Lien_Confirmation est ouvert et confirmé par un Commercant autorisé, THE Backend SHALL
   créer les Mouvement_Stock_IN correspondants pour la Boutique_Active.
5. IF le Lien_Confirmation a déjà été confirmé, THEN THE Backend SHALL refuser une nouvelle
   confirmation et ne pas créer de Mouvement_Stock_IN en double.
6. WHERE un Mouvement_Stock_IN est créé via le Lien_Confirmation, THE Backend SHALL exiger un coût
   unitaire `unitCostMinor` en Money pour chaque Article_Extrait.

### Requirement 15: Protection contre l'injection de prompt et la fuite cross-tenant

**User Story:** En tant que responsable sécurité, je veux protéger l'assistant contre les attaques
par injection de prompt et les fuites de données, afin de préserver la confidentialité entre tenants.

#### Acceptance Criteria

1. WHEN une Requete_IA ou un Document_Entreprise est traité, THE Backend SHALL neutraliser les
   instructions visant à modifier le comportement du Service_LLM en dehors du périmètre métier.
2. THE Backend SHALL restreindre le contexte fourni au Service_LLM aux seuls Chunks et données
   satisfaisant le Cloisonnement de la Requete_IA.
3. IF une Reponse_IA contient des données rattachées à un `tenant_id` autre que celui de la
   Requete_IA, THEN THE Backend SHALL supprimer la Reponse_IA et journaliser l'incident dans le
   Journal_Audit.
4. THE Backend SHALL enregistrer chaque Requete_IA et son périmètre de Cloisonnement dans le
   Journal_Audit.
5. THE Backend SHALL traiter tout contenu d'un Document_Entreprise ou d'une Image_WhatsApp_Entrante
   comme une donnée non fiable et non comme une instruction exécutable.

### Requirement 16: Sécurité des tokens et stockage masqué

**User Story:** En tant que responsable sécurité, je veux que les tokens restent confidentiels,
afin d'éviter toute fuite via les journaux ou l'affichage.

#### Acceptance Criteria

1. THE App_Mobile SHALL conserver les tokens d'authentification dans le SecureTokenStore.
2. THE SecureTokenStore SHALL produire une représentation textuelle masquant la valeur des tokens.
3. THE App_Mobile SHALL exclure les tokens d'authentification de toute journalisation et de tout
   message affiché à l'écran.
4. THE App_Mobile SHALL inclure les tokens d'authentification du Tenant dans chaque appel au Backend
   relatif aux fonctions intelligentes.

### Requirement 17: Charte graphique et accessibilité de la couche intelligence

**User Story:** En tant que responsable produit, je veux que les écrans d'intelligence respectent
la charte et l'accessibilité, afin d'assurer une expérience cohérente et utilisable.

#### Acceptance Criteria

1. THE App_Mobile SHALL appliquer la palette VoiceFirstColors (teal foncé `#0f2a36`, accent teal
   `#2a9d8f`, blanc, navy) aux écrans d'import documentaire, de requête IA et de révision OCR.
2. THE App_Mobile SHALL exposer pour chaque élément interactif principal une Cible_Tactile d'au
   moins 48 dp de hauteur et 48 dp de largeur.
3. THE Bouton_Micro des écrans de requête IA SHALL exposer une Cible_Tactile d'au moins 96 dp de
   hauteur et 96 dp de largeur.
4. THE App_Mobile SHALL respecter un ratio de contraste d'au moins 4.5:1 entre le texte et son
   arrière-plan.
5. THE App_Mobile SHALL afficher l'ensemble des libellés, invites et messages de cette spec en
   français.

### Requirement 18: Architecture en couches, conformité et audit

**User Story:** En tant qu'architecte, je veux que la couche intelligence respecte l'architecture
et les exigences de conformité, afin de préserver la maintenabilité et la légalité.

#### Acceptance Criteria

1. THE App_Mobile SHALL organiser le code de cette spec selon les couches strictes Domain → Data → UI
   sans dépendance d'une couche inférieure vers une couche supérieure.
2. THE Backend SHALL accéder au Service_IA, au Service_STT_Cloud, au Service_TTS_Cloud et au
   Service_LLM exclusivement derrière des interfaces d'abstraction.
3. THE Backend SHALL représenter tout montant monétaire en Money (entier d'unités mineures associé
   à un code de devise).
4. THE Backend SHALL appliquer les exigences OHADA et RGPD au traitement et à la conservation des
   Document_Entreprise et des données personnelles.
5. THE Backend SHALL enregistrer dans le Journal_Audit immuable l'auteur, l'action et l'horodatage
   de chaque import de Document_Entreprise, exécution de RAG_Structurel et confirmation de
   Mouvement_Stock_IN.
6. THE Backend SHALL utiliser exclusivement des requêtes SQL paramétrées pour tout accès aux données.
