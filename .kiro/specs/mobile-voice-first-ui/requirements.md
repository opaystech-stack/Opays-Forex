# Requirements Document

## Introduction

Ce document spécifie le **chantier 1** de la refonte de l'application mobile Flutter
OpaysBiz : une expérience **VOICE-FIRST ultra-minimaliste**. L'objectif est de permettre à
un commerçant de **vendre en parlant**, sur un smartphone Android d'entrée de gamme, sans
formation et en moins de 10 secondes.

Le périmètre de cette spec est **strictement l'UI/UX mobile Flutter** : aucune modification
backend, aucun nouvel endpoint, aucun changement de modèle serveur. Les dépendances
`speech_to_text` (reconnaissance vocale) et `flutter_tts` (synthèse vocale) sont déjà
déclarées dans le projet mais non utilisées ; cette spec les met en œuvre côté présentation.

Trois surfaces sont concernées :
1. Un **écran d'accueil** centré sur un micro géant — action principale unique : parler pour vendre.
2. Une **pop-up de confirmation** claire après dictée (produit, quantité, prix unitaire, total),
   avec relecture vocale (TTS) et correction vocale (« annuler » / « corriger »).
3. Des **listes de recherche/catalogue aérées** : gros caractères, grandes zones de toucher,
   contraste suffisant, peu d'éléments par écran.

Le flux vocal est conçu pour se **brancher ultérieurement** sur des specs séparées (vente
ad hoc « zéro saisie », ingestion OCR de factures, recherche floue offline) qui restent
**hors périmètre** ici. Cette spec n'introduit aucun comportement dépendant du réseau.

## Glossary

- **App_Mobile** : Application Flutter OpaysBiz pour Android, couche présentation, cible
  smartphones d'entrée de gamme.
- **Ecran_Accueil** : Premier écran affiché après authentification, centré sur le bouton micro géant.
- **Bouton_Micro** : Composant tactile principal de l'Ecran_Accueil déclenchant la capture vocale.
- **Module_Capture_Vocale** : Composant de présentation utilisant `speech_to_text` pour capturer
  et transcrire la parole en texte sur l'appareil.
- **Brouillon_Vente** : Objet immuable (Freezed) en mémoire représentant une vente non confirmée,
  contenant nom de produit, quantité, prix unitaire et total. Il n'est pas persisté tant qu'il
  n'est pas confirmé.
- **Popup_Confirmation** : Boîte de dialogue modale affichant le récapitulatif du Brouillon_Vente
  avec les boutons Confirmer et Annuler.
- **Module_TTS** : Composant de présentation utilisant `flutter_tts` pour la relecture vocale
  en français du récapitulatif.
- **Intent_Vocal** : Commande de contrôle reconnue dans la transcription parmi l'ensemble
  { confirmer, annuler, corriger }.
- **Liste_Catalogue** : Écran affichant les produits ou les résultats de recherche sous forme
  de liste aérée.
- **Theme_App** : Thème visuel partagé appliquant la charte design-system (teal foncé `#0f2a36`,
  accent teal `#2a9d8f`).
- **Stockage_Securise** : Mécanisme `flutter_secure_storage` utilisé pour conserver les tokens
  d'authentification sur l'appareil.
- **Cible_Tactile** : Zone interactive d'un composant, dont la dimension minimale est exprimée
  en pixels indépendants de la densité (dp).
- **Permission_Micro** : Autorisation système Android d'accès au microphone.

## Requirements

### Requirement 1: Écran d'accueil centré sur le micro géant

**User Story:** En tant que commerçant, je veux un écran d'accueil dominé par un seul gros
bouton micro, afin de démarrer une vente en parlant sans chercher de menu.

#### Acceptance Criteria

1. WHEN l'Ecran_Accueil est affiché, THE App_Mobile SHALL présenter le Bouton_Micro comme
   unique action principale visuellement dominante de l'écran.
2. THE Bouton_Micro SHALL exposer une Cible_Tactile d'au moins 96 dp de hauteur et 96 dp de largeur.
3. THE Ecran_Accueil SHALL afficher au maximum une action principale et trois actions
   secondaires simultanément.
4. WHEN l'utilisateur appuie sur le Bouton_Micro, THE App_Mobile SHALL démarrer le
   Module_Capture_Vocale dans un délai de 300 ms.
5. THE Ecran_Accueil SHALL afficher un libellé d'invite en français indiquant l'action
   « Parler pour vendre ».
6. WHILE le Module_Capture_Vocale est actif, THE Ecran_Accueil SHALL afficher un indicateur
   visuel d'écoute en cours.

### Requirement 2: Permission microphone et disponibilité hors-ligne

**User Story:** En tant que commerçant souvent hors réseau, je veux que la vente vocale reste
disponible sans connexion, afin de ne jamais être bloqué pendant une vente.

#### Acceptance Criteria

1. WHEN l'utilisateur déclenche la capture vocale pour la première fois et que la
   Permission_Micro n'est pas accordée, THE App_Mobile SHALL demander la Permission_Micro
   avant de capturer.
2. IF la Permission_Micro est refusée, THEN THE App_Mobile SHALL afficher un message en
   français expliquant que le microphone est requis et proposer un accès aux réglages.
3. THE App_Mobile SHALL exécuter la capture et la transcription vocales sans dépendre d'une
   connexion réseau, indépendamment d'éventuelles défaillances locales non liées au réseau.
4. THE App_Mobile SHALL réaliser le flux vocal sans afficher de message de type
   « connexion requise » ni d'écran de chargement réseau bloquant.
5. IF la reconnaissance vocale du périphérique est indisponible, THEN THE App_Mobile SHALL
   afficher un message en français indiquant l'indisponibilité et conserver l'accès aux
   autres fonctions de l'Ecran_Accueil.

### Requirement 3: Capture et transcription de la dictée

**User Story:** En tant que commerçant, je veux dicter ma vente à voix haute, afin que
l'application transforme ma parole en un brouillon de vente lisible.

#### Acceptance Criteria

1. WHILE le Module_Capture_Vocale est actif, THE App_Mobile SHALL afficher en temps réel le
   texte partiel transcrit.
2. WHEN l'utilisateur cesse de parler pendant 2 secondes, THE Module_Capture_Vocale SHALL
   arrêter la capture et finaliser la transcription.
3. WHEN la transcription est finalisée, THE App_Mobile SHALL produire un Brouillon_Vente à
   partir du texte transcrit.
4. THE Module_Capture_Vocale SHALL utiliser le français comme langue de reconnaissance par défaut.
5. WHERE l'utilisateur sélectionne une autre langue de reconnaissance, THE Module_Capture_Vocale
   SHALL appliquer la langue sélectionnée pour la session en cours.
6. IF la transcription finalisée est vide, THEN THE App_Mobile SHALL afficher un message en
   français invitant à recommencer la dictée et SHALL revenir à l'Ecran_Accueil.
7. THE App_Mobile SHALL traiter le Brouillon_Vente uniquement en mémoire sans le persister
   tant que l'utilisateur ne l'a pas confirmé.

### Requirement 4: Pop-up de confirmation claire

**User Story:** En tant que commerçant, je veux voir un récapitulatif grand et clair de ma
vente avant de l'enregistrer, afin de vérifier d'un coup d'œil le produit, la quantité et le prix.

#### Acceptance Criteria

1. WHEN un Brouillon_Vente est produit, THE App_Mobile SHALL afficher la Popup_Confirmation.
2. THE Popup_Confirmation SHALL afficher le nom du produit, la quantité, le prix unitaire et
   le montant total du Brouillon_Vente.
3. THE Popup_Confirmation SHALL afficher un bouton Confirmer et un bouton Annuler, chacun
   exposant une Cible_Tactile d'au moins 48 dp de hauteur.
4. WHEN l'utilisateur appuie sur le bouton Confirmer, THE App_Mobile SHALL valider le
   Brouillon_Vente et fermer la Popup_Confirmation.
5. WHEN l'utilisateur appuie sur le bouton Annuler, THE App_Mobile SHALL abandonner le
   Brouillon_Vente et revenir à l'Ecran_Accueil.
6. THE Popup_Confirmation SHALL afficher le montant total avec une taille de police supérieure
   à celle des autres champs du récapitulatif.
7. WHERE le Brouillon_Vente contient un champ non renseigné, THE Popup_Confirmation SHALL
   signaler visuellement ce champ comme à compléter.

### Requirement 5: Relecture vocale du récapitulatif (TTS)

**User Story:** En tant que commerçant qui ne lit pas toujours l'écran, je veux entendre le
récapitulatif lu à voix haute, afin de vérifier ma vente sans regarder le téléphone.

#### Acceptance Criteria

1. WHEN la Popup_Confirmation est affichée, THE Module_TTS SHALL énoncer en français le
   produit, la quantité, le prix unitaire et le total du Brouillon_Vente.
2. THE Module_TTS SHALL terminer l'énoncé par une invite vocale de confirmation en français.
3. WHEN l'utilisateur appuie sur Confirmer ou Annuler, THE Module_TTS SHALL interrompre tout
   énoncé vocal en cours.
4. THE App_Mobile SHALL afficher un contrôle permettant de relancer la relecture vocale du
   récapitulatif, y compris lorsque la synthèse vocale est indisponible sur l'appareil.
5. IF la synthèse vocale est indisponible sur l'appareil, THEN THE App_Mobile SHALL afficher
   la Popup_Confirmation sans relecture vocale et sans erreur bloquante.

### Requirement 6: Correction et confirmation vocales

**User Story:** En tant que commerçant les mains occupées, je veux confirmer, annuler ou
corriger ma vente à la voix, afin de piloter l'application sans toucher l'écran.

#### Acceptance Criteria

1. WHILE la Popup_Confirmation est affichée, THE App_Mobile SHALL pouvoir reconnaître un
   Intent_Vocal parmi { confirmer, annuler, corriger }.
2. WHEN l'Intent_Vocal « confirmer » est reconnu, THE App_Mobile SHALL exécuter la même action
   que le bouton Confirmer.
3. WHEN l'Intent_Vocal « annuler » est reconnu, THE App_Mobile SHALL exécuter la même action
   que le bouton Annuler.
4. WHEN l'Intent_Vocal « corriger » est reconnu, THE App_Mobile SHALL relancer le
   Module_Capture_Vocale pour une nouvelle dictée et conserver la Popup_Confirmation ouverte
   jusqu'à obtention d'un nouveau Brouillon_Vente.
5. IF la transcription pendant la Popup_Confirmation ne correspond à aucun Intent_Vocal,
   THEN THE App_Mobile SHALL maintenir la Popup_Confirmation inchangée et afficher un message
   en français indiquant les commandes vocales disponibles.
6. THE App_Mobile SHALL rendre disponibles simultanément la confirmation tactile et la
   confirmation vocale, et SHALL exiger l'une de ces confirmations explicites avant de valider
   un Brouillon_Vente.

### Requirement 7: Listes catalogue/recherche aérées

**User Story:** En tant que commerçant qui voit mal les petits écrans, je veux des listes
épurées avec de gros caractères, afin de retrouver un produit rapidement sans erreur de toucher.

#### Acceptance Criteria

1. THE Liste_Catalogue SHALL exposer pour chaque élément interactif une Cible_Tactile d'au
   moins 48 dp de hauteur et 48 dp de largeur.
2. THE Liste_Catalogue SHALL afficher le libellé principal de chaque élément avec une taille
   de police d'au moins 18 sp.
3. THE Liste_Catalogue SHALL afficher au maximum six éléments visibles simultanément sur un
   écran d'entrée de gamme en orientation portrait.
4. THE Liste_Catalogue SHALL respecter un ratio de contraste d'au moins 4.5:1 entre le texte
   et son arrière-plan.
5. WHILE le chargement de la Liste_Catalogue est terminé ET la Liste_Catalogue contient
   exactement zéro élément, THE App_Mobile SHALL afficher un état vide explicite en français
   au lieu d'une liste blanche.

### Requirement 8: Charte design-system et thème

**User Story:** En tant que responsable produit, je veux que l'expérience voice-first respecte
la charte visuelle OpaysBiz, afin d'assurer une identité cohérente sur toute l'application.

#### Acceptance Criteria

1. THE Theme_App SHALL utiliser la couleur teal foncé `#0f2a36` comme couleur primaire.
2. THE Theme_App SHALL utiliser la couleur accent teal `#2a9d8f` comme couleur d'accentuation.
3. THE App_Mobile SHALL appliquer le Theme_App à l'Ecran_Accueil, à la Popup_Confirmation et
   à la Liste_Catalogue.
4. THE App_Mobile SHALL afficher l'ensemble des libellés, invites et messages de cette spec en
   français.

### Requirement 9: Stockage sécurisé des tokens

**User Story:** En tant que responsable sécurité, je veux que les tokens d'authentification
soient stockés de façon sécurisée sur l'appareil, afin de protéger l'accès au compte du commerçant.

#### Acceptance Criteria

1. THE App_Mobile SHALL conserver les tokens d'authentification dans le Stockage_Securise.
2. THE App_Mobile SHALL accéder aux tokens d'authentification exclusivement via les API du
   Stockage_Securise, y compris pour tout token déjà chargé en mémoire.
3. THE App_Mobile SHALL exclure les tokens d'authentification de toute journalisation et de
   tout message affiché à l'écran.

### Requirement 10: Extensibilité vers les specs « zéro saisie » (point d'intégration)

**User Story:** En tant qu'architecte, je veux que le flux vocal expose un point d'extension
clair, afin de brancher plus tard la vente ad hoc, l'OCR de factures et la recherche floue
offline sans refondre l'UI.

#### Acceptance Criteria

1. THE App_Mobile SHALL produire le Brouillon_Vente derrière une interface de présentation
   permettant de substituer la source de résolution produit sans modifier l'Ecran_Accueil ni
   la Popup_Confirmation.
2. WHERE aucun produit correspondant n'est résolu pour un Brouillon_Vente, THE App_Mobile SHALL
   afficher le récapitulatif avec le produit marqué comme non résolu plutôt que de bloquer le flux.
3. THE App_Mobile SHALL exclure de cette spec la persistance de la vente, la résolution produit
   serveur et la recherche floue, et SHALL exposer ces étapes via des interfaces remplaçables.
