# Requirements Document

## Introduction

Cette spec définit la **coquille de mise en page (« shell UI ») de l'application mobile OpaysBiz**,
inspirée de l'ergonomie de Google Maps. L'objectif est de restructurer l'application mobile
(React Native via Expo, TypeScript strict, Clean Architecture `data / domain / presentation`,
navigation Expo Router, état Zustand, offline-first) pour implémenter exactement la disposition
validée par la maquette finale.

Le périmètre est **strictement la structure de présentation (layout/coquille)** et son adaptation
au rôle connecté. La coquille **assemble et orchestre** des comportements déjà spécifiés et
implémentés dans d'autres specs ; elle ne ré-implémente ni le métier ni l'IA :

- Le **bouton micro central** branche le flux existant du **Gatekeeper_Vocal** (voix → brouillon
  en mémoire → confirmation explicite → persistance locale + File_Sync, repli NLU local si latence
  > 2 s ou hors-ligne) — voir `mobile-voice-first-ui`.
- La **barre de recherche unifiée** branche l'interface de recherche RAG bi-moteur existante, sans
  sélecteur de source : le **Routeur_Semantique** assure le routage — voir `intelligent-stock-rag-ocr`.
- Les couches sous-jacentes (RBAC 7 rôles, multi-magasins avec magasin actif, abonnement
  Free/Pro/Enterprise) sont consommées par la coquille mais restent définies dans
  `mobile-expo-rewrite`, `mobile-ux-terrain-v2` et `mobile-merchant-suite`.

Les piliers non négociables s'appliquent : **offline-first** (le téléphone est la source de vérité,
jamais de message « connexion requise »), **IA-first**, **WhatsApp-natif**, **mobile-first Android**,
**français d'abord**, **conformité OHADA** (montants en unités mineures entières, jamais de flottants).

**Nouvelle dépendance signalée** : `@gorhom/bottom-sheet` est introduite pour le tiroir inférieur
coulissant (gestes fluides 60 fps). Toute autre dépendance native est hors périmètre.

Les six régions de la coquille sont : (1) En-tête avec barre de recherche + avatar,
(2) Chips de suggestion horizontaux adaptés au rôle, (3) Bouton d'action flottant WhatsApp,
(4) Snackbar de notification contextuelle, (5) Tiroir inférieur (bottom sheet), (6) Barre de
navigation basse à 3 boutons (rôle / micro / plus).

## Glossary

- **App_Mobile** : Application React Native via Expo d'OpaysBiz (Android prioritaire, TypeScript
  strict, Clean Architecture, Expo Router, Zustand, offline-first).
- **Coquille_Maps** : Conteneur de mise en page principal de l'App_Mobile reproduisant
  l'ergonomie Google Maps, assemblant les six régions définies par cette spec.
- **Region** : Zone de présentation distincte de la Coquille_Maps (En_Tete, Liste_Chips,
  Bouton_WhatsApp, Snackbar_Contextuelle, Tiroir_Inferieur, Barre_Navigation).
- **En_Tete** : Barre supérieure de la Coquille_Maps contenant la Barre_Recherche centrée et
  l'Avatar_Utilisateur.
- **Barre_Recherche** : Champ de recherche unique centré, libellé « Votre recherche », point
  d'entrée de l'interface de recherche RAG bi-moteur existante, sans sélecteur de source.
- **Routeur_Semantique** : Composant existant qui interprète une requête de recherche et la
  route vers le moteur approprié, sans intervention de l'utilisateur.
- **Avatar_Utilisateur** : Élément tactile de l'En_Tete affichant l'avatar de l'utilisateur
  connecté, situé à droite de la Barre_Recherche.
- **Selecteur_Magasin** : Surface permettant de choisir le Magasin_Actif parmi les magasins du
  tenant accessibles à l'utilisateur.
- **Magasin_Actif** : Magasin actuellement sélectionné pour le tenant, déterminant le contexte
  des données affichées.
- **Liste_Chips** : Liste horizontale défilante de Chip arrondis affichés sous l'En_Tete,
  adaptée au Role_Connecte.
- **Chip** : Élément tactile arrondi de la Liste_Chips représentant un filtre ou un raccourci.
- **Bouton_WhatsApp** : Bouton d'action flottant (FAB) situé en bas à droite, dédié au partage
  WhatsApp (génération de lien ou envoi d'un reçu).
- **Snackbar_Contextuelle** : Composant d'alerte flottant de style Snackbar affiché au-dessus du
  Tiroir_Inferieur, présentant les notifications urgentes.
- **Notification_Urgente** : Événement métier prioritaire à signaler (dette client en retard,
  transfert de stock en attente).
- **Tiroir_Inferieur** : Tiroir coulissant inférieur (bottom sheet) implémenté avec
  `@gorhom/bottom-sheet`, affichant des données contextuelles (panier courant, détail produit).
- **Barre_Navigation** : Barre de navigation basse persistante à exactement trois boutons :
  Bouton_Role, Bouton_Micro, Menu_Plus.
- **Bouton_Role** : Bouton gauche de la Barre_Navigation menant à l'écran principal du
  Role_Connecte.
- **Bouton_Micro** : Bouton central de la Barre_Navigation, action IA principale, déclenchant
  l'écoute du Gatekeeper_Vocal et l'élévation du Tiroir_Inferieur de transcription.
- **Menu_Plus** : Bouton droit de la Barre_Navigation ouvrant le menu « Plus » (administration,
  gestion des employés, abonnements).
- **Gatekeeper_Vocal** : Flux vocal existant (voix → brouillon en mémoire → confirmation explicite
  → persistance locale + File_Sync, repli NLU local si latence > 2 s ou hors-ligne).
- **Role_Connecte** : Rôle RBAC actif de l'utilisateur pour le Magasin_Actif, parmi les sept rôles
  (Super Admin, Propriétaire/Patron, Gestionnaire, Caissier, Magasinier, Comptable, Commercial/Vendeur).
- **Plan_Abonnement** : Niveau d'abonnement du tenant parmi { Free, Pro, Enterprise }, conditionnant
  l'accès à certaines fonctionnalités.
- **Jetons_Design** : Jetons de design (couleurs Teal, Blanc, Navy ; typographie ; espacements ;
  rayons) exposés comme source unique par `packages/design-system`.
- **Cible_Tactile** : Zone interactive d'un composant, dont la dimension est exprimée en pixels
  indépendants de la densité (dp).
- **Appareil_Reference** : Smartphone Android d'entrée de gamme servant de référence unique pour
  toutes les exigences de performance et de mise en page de cette spec : Android 10 ou version
  ultérieure, 3 Go de RAM, processeur 8 cœurs cadencés à au plus 2,0 GHz. EN présence de 2 Go de
  RAM ou moins, l'App_Mobile DOIT simplifier ou réduire les animations tout en préservant la
  disposition et les fonctionnalités.
- **File_Sync** : File d'attente de synchronisation locale persistée, utilisée pour propager les
  modifications vers le cloud de façon opportuniste et non bloquante.

## Requirements

### Requirement 1: Coquille de mise en page de style Maps

**User Story:** En tant que commerçant, je veux une interface organisée comme Google Maps, afin de
retrouver instantanément la recherche, les raccourcis, le micro et le partage sans apprentissage.

#### Acceptance Criteria

1. QUAND un utilisateur authentifié ouvre l'écran principal, LA Coquille_Maps DOIT rendre les six Region suivantes (En_Tete, Liste_Chips, Bouton_WhatsApp, Snackbar_Contextuelle, Tiroir_Inferieur et Barre_Navigation) en 2000 ms au maximum à compter de l'ouverture.
2. QUAND l'écran principal est rendu, LA Coquille_Maps DOIT monter structurellement en permanence les six Region (En_Tete, Liste_Chips, Bouton_WhatsApp, Snackbar_Contextuelle, Tiroir_Inferieur et Barre_Navigation) en réservant l'emplacement de chacune afin d'éviter tout saut de mise en page (décalage cumulatif de disposition), chaque Region active étant entièrement contenue dans les limites de l'écran (aucun pixel hors écran) et non masquée par une autre Region ; une Region inactive (par exemple la Snackbar_Contextuelle sans Notification_Urgente ou la Liste_Chips sans Chip) DOIT rester montée tout en ayant une hauteur de 0 et une opacité de 0, état conforme à cette exigence.
3. LA Coquille_Maps DOIT positionner l'En_Tete ancrée en haut de l'écran (bord supérieur de l'En_Tete aligné sur le bord supérieur de la zone d'affichage utile, sans espace intercalé), la Liste_Chips immédiatement sous l'En_Tete (bord supérieur de la Liste_Chips aligné sur le bord inférieur de l'En_Tete, sans espace intercalé), la Barre_Navigation ancrée en bas de l'écran (bord inférieur de la Barre_Navigation aligné sur le bord inférieur de la zone d'affichage utile, sans espace intercalé), et le Bouton_WhatsApp en bas à droite au-dessus de la Barre_Navigation.
4. LA Coquille_Maps DOIT afficher la Snackbar_Contextuelle avec un indice z strictement supérieur à celui du Tiroir_Inferieur dans l'ordre d'empilement.
5. TANT QUE l'écran principal est affiché en orientation portrait sur un Appareil_Reference, LA Coquille_Maps DOIT disposer les Region ancrées (En_Tete, Liste_Chips, Barre_Navigation) avec zéro pixel de chevauchement entre elles.
6. LA Coquille_Maps DOIT être implémentée dans la couche `presentation` conformément à la Clean Architecture, sans logique métier ni appel réseau direct dans les composants de mise en page.

### Requirement 2: En-tête avec barre de recherche unifiée

**User Story:** En tant qu'utilisateur, je veux une barre de recherche unique et centrée, afin de
chercher n'importe quoi en un seul endroit sans choisir de source.

#### Acceptance Criteria

1. TANT QUE la Barre_Recherche est vide, L'En_Tete DOIT afficher une Barre_Recherche unique, centrée horizontalement avec une tolérance de ±4 dp par rapport à l'axe vertical médian de l'En_Tete, et affichant le texte indicatif « Votre recherche » en français.
2. L'En_Tete DOIT afficher l'Avatar_Utilisateur à droite de la Barre_Recherche, sans aucun sélecteur de source de recherche visible dans l'En_Tete.
3. QUAND l'utilisateur valide une requête non vide (au moins 1 caractère après suppression des espaces de début et de fin) dans la Barre_Recherche, LA Barre_Recherche DOIT transmettre la requête au Routeur_Semantique pour routage en 200 ms ou moins, sans présenter de sélecteur de source à l'utilisateur.
4. SI l'utilisateur valide une requête vide ou composée uniquement d'espaces, ALORS LA Barre_Recherche NE DOIT PAS transmettre de requête au Routeur_Semantique et DOIT conserver le texte saisi sans le réinitialiser.
5. LA Barre_Recherche DOIT exposer une Cible_Tactile d'au moins 48 dp de hauteur et d'au moins 48 dp de largeur.
6. TANT QUE l'App_Mobile est hors-ligne, LA Barre_Recherche DOIT rester utilisable, DOIT router toute requête validée vers le moteur de recherche local, et NE DOIT afficher aucun message indiquant qu'une connexion réseau est requise.

### Requirement 3: Avatar adaptatif (sélecteur de magasin ou profil)

**User Story:** En tant que Patron multi-magasins, je veux changer de magasin actif depuis l'avatar,
et en tant qu'autre rôle accéder à mon profil, afin que l'action de l'avatar corresponde à mon rôle.

#### Acceptance Criteria

1. LÀ OÙ le Role_Connecte est Propriétaire/Patron ET LÀ OÙ l'utilisateur a accès à au moins deux magasins du tenant, QUAND l'utilisateur appuie sur l'Avatar_Utilisateur, L'App_Mobile DOIT ouvrir le Selecteur_Magasin en moins de 1 seconde.
2. LÀ OÙ le Role_Connecte n'est pas Propriétaire/Patron, QUAND l'utilisateur appuie sur l'Avatar_Utilisateur, L'App_Mobile DOIT ouvrir l'écran de profil de l'utilisateur en moins de 1 seconde.
3. QUAND l'utilisateur sélectionne un magasin dans le Selecteur_Magasin, L'App_Mobile DOIT définir ce magasin comme Magasin_Actif, DOIT fermer le Selecteur_Magasin, et DOIT afficher dans tous les écrans de données (stock, ventes, clients) uniquement les données du Magasin_Actif en moins de 1 seconde.
4. LE Selecteur_Magasin DOIT présenter uniquement les magasins du tenant auxquels l'utilisateur a accès selon le RBAC, et DOIT indiquer visuellement le Magasin_Actif courant.
5. SI le tenant ne possède qu'un seul magasin accessible à l'utilisateur, ALORS L'App_Mobile DOIT ouvrir l'écran de profil au lieu du Selecteur_Magasin lors de l'appui sur l'Avatar_Utilisateur.
6. QUAND l'utilisateur redémarre L'App_Mobile, SI le dernier Magasin_Actif mémorisé reste accessible à l'utilisateur selon le RBAC, ALORS L'App_Mobile DOIT le restaurer comme Magasin_Actif.
7. TANT QUE l'appareil est hors ligne, L'App_Mobile DOIT permettre l'ouverture du Selecteur_Magasin et le changement de Magasin_Actif à partir des données locales, sans message de connexion requise.
8. SI l'utilisateur n'a accès à aucun magasin du tenant selon le RBAC, ALORS QUAND il appuie sur l'Avatar_Utilisateur, L'App_Mobile DOIT ouvrir l'écran de profil et DOIT afficher un message indiquant l'absence de magasin accessible.
9. QUAND l'utilisateur redémarre L'App_Mobile, SI le dernier Magasin_Actif mémorisé n'est plus accessible à l'utilisateur selon le RBAC, ALORS L'App_Mobile DOIT basculer automatiquement le Magasin_Actif sur le premier magasin disponible accessible selon le RBAC.
10. QUAND l'utilisateur redémarre L'App_Mobile, SI aucun magasin n'est accessible à l'utilisateur selon le RBAC, ALORS L'App_Mobile DOIT rediriger vers l'onboarding de création de magasin.

### Requirement 4: Chips de suggestion horizontaux adaptés au rôle

**User Story:** En tant qu'utilisateur d'un rôle donné, je veux des raccourcis pertinents sous la
recherche, afin d'accéder en un geste aux actions les plus fréquentes de mon métier.

#### Acceptance Criteria

1. TANT QUE le nombre de Chip de la Liste_Chips dépasse la largeur visible de l'écran, LA Liste_Chips DOIT permettre le défilement horizontal tactile sans tronquer ni masquer définitivement aucun Chip, chaque Chip restant atteignable par défilement.
2. LÀ OÙ le Role_Connecte est Commercial/Vendeur, LA Liste_Chips DOIT présenter entre 1 et 10 Chip de filtres rapides par catégorie de produit, ordonnés du plus fréquemment utilisé au moins fréquemment utilisé.
3. LÀ OÙ le Role_Connecte est Magasinier, LA Liste_Chips DOIT présenter entre 1 et 10 Chip de raccourcis vers les alertes de stock et les transferts.
4. LÀ OÙ le Role_Connecte est Comptable, LA Liste_Chips DOIT présenter entre 1 et 10 Chip de filtres rapides par période temporelle.
5. LÀ OÙ le Role_Connecte est Propriétaire/Patron, LA Liste_Chips DOIT présenter entre 1 et 10 Chip de raccourcis incluant « Alertes stock », « Dépenses » et « Crédits en retard ».
6. LÀ OÙ le Role_Connecte est Caissier, LA Liste_Chips DOIT présenter entre 1 et 10 Chip de catégories de vente rapides (par exemple « Jus », « Habits »).
7. LÀ OÙ le Role_Connecte est Gestionnaire, LA Liste_Chips DOIT présenter entre 1 et 10 Chip de raccourcis incluant « Alertes stock » et « Achat local ».
8. LÀ OÙ le Role_Connecte est Super Admin, LA Liste_Chips DOIT présenter entre 1 et 10 Chip de raccourcis de monitoring système et tenants, sans aucun Chip donnant accès à des données financières.
9. QUAND l'utilisateur appuie sur un Chip, LA Liste_Chips DOIT appliquer le filtre ou le raccourci associé au contexte affiché en 300 ms au maximum et indiquer visuellement l'état sélectionné du Chip activé.
10. CHAQUE Chip DOIT exposer une Cible_Tactile d'au moins 48 dp de hauteur et d'au moins 48 dp de largeur.
11. QUAND le Role_Connecte change, LA Liste_Chips DOIT remplacer la totalité des Chip affichés par ceux du nouveau Role_Connecte et réinitialiser la position de défilement horizontal au premier Chip.
12. SI aucun Chip n'est défini pour le Role_Connecte, ALORS LA Liste_Chips DOIT être masquée sans réserver d'espace vertical dans la mise en page.

### Requirement 5: Bouton d'action flottant de partage WhatsApp

**User Story:** En tant que commerçant, je veux un bouton WhatsApp toujours accessible, afin de
partager un lien ou envoyer un reçu en un seul geste.

#### Acceptance Criteria

1. TANT QUE la Coquille_Maps est affichée, LA Coquille_Maps DOIT rendre le Bouton_WhatsApp comme bouton d'action flottant ancré en bas à droite, au-dessus de la Barre_Navigation, avec l'icône WhatsApp verte, en conservant une marge d'au moins 16 dp par rapport aux bords de l'écran et à la Barre_Navigation, et en maintenant cette position fixe pendant le défilement du contenu.
2. QUAND l'utilisateur appuie sur le Bouton_WhatsApp ALORS QU'un reçu est affiché, L'App_Mobile DOIT déclencher l'envoi de ce reçu via WhatsApp en au plus 1 seconde.
3. QUAND l'utilisateur appuie sur le Bouton_WhatsApp ALORS QU'aucun reçu n'est affiché, L'App_Mobile DOIT générer un lien de partage et déclencher son partage via WhatsApp en au plus 1 seconde.
4. LE Bouton_WhatsApp DOIT exposer une Cible_Tactile d'au moins 48 dp de hauteur et 48 dp de largeur.
5. TANT QUE l'App_Mobile est hors-ligne, L'App_Mobile DOIT préparer le partage WhatsApp, l'inscrire dans la File_Sync, et afficher une confirmation indiquant que le partage est enregistré et sera envoyé à la reconnexion, sans afficher de message « connexion requise ».
6. SI l'abstraction `WhatsAppProvider` est indisponible ou échoue lors du déclenchement du partage, ALORS L'App_Mobile DOIT afficher une indication d'erreur signalant l'échec du partage et préserver le contexte courant ainsi que les données du reçu ou du lien sans perte.
7. LE Bouton_WhatsApp DOIT router toute communication WhatsApp via l'abstraction `WhatsAppProvider`, sans appel direct à un fournisseur depuis la couche de présentation.

### Requirement 6: Snackbar de notification contextuelle

**User Story:** En tant que commerçant, je veux être alerté des situations urgentes par une bannière
discrète, afin de réagir sans quitter mon écran courant.

#### Acceptance Criteria

1. QUAND une Notification_Urgente est émise, LA Snackbar_Contextuelle DOIT afficher, dans un délai inférieur à 500 ms, un message en français d'au plus 120 caractères décrivant la situation au-dessus du Tiroir_Inferieur.
2. LA Snackbar_Contextuelle DOIT afficher exactement deux actions étiquetées, l'une libellée « traiter » et l'autre « ignorer », permettant respectivement de traiter ou d'ignorer la Notification_Urgente.
3. TANT QUE LA Snackbar_Contextuelle est affichée, LES autres Region de la Coquille_Maps DOIVENT rester interactives et accessibles.
4. QUAND l'utilisateur sélectionne l'action « traiter » ou l'action « ignorer », LA Snackbar_Contextuelle DOIT se masquer dans un délai inférieur à 300 ms.
5. SI aucune action n'est sélectionnée dans les 10 secondes suivant l'affichage, ALORS LA Snackbar_Contextuelle DOIT se masquer automatiquement en conservant l'état de la Notification_Urgente comme non traité.
6. LÀ OÙ au moins deux Notification_Urgente sont en attente, LA Snackbar_Contextuelle DOIT les présenter séquentiellement, la suivante n'étant affichée qu'après le masquage de la précédente.
7. LA Snackbar_Contextuelle DOIT respecter un ratio de contraste d'au moins 4.5:1 entre le texte du message et son arrière-plan.

### Requirement 7: Tiroir inférieur coulissant (bottom sheet)

**User Story:** En tant qu'utilisateur, je veux faire glisser un tiroir pour voir le panier ou un
détail produit, afin de consulter les données contextuelles sans changer d'écran.

#### Acceptance Criteria

1. LE Tiroir_Inferieur DOIT être implémenté avec la dépendance `@gorhom/bottom-sheet`.
2. QUAND l'utilisateur fait glisser le Tiroir_Inferieur vers le haut au-delà d'un seuil de 25% de la hauteur d'écran, LE Tiroir_Inferieur DOIT s'aligner sur le point d'ancrage étendu (hauteur ≥ 80% de la hauteur d'écran) en une transition d'une durée ≤ 300 ms, conservant intégralement les données contextuelles courantes (panier courant ou détail produit).
3. QUAND l'utilisateur fait glisser le Tiroir_Inferieur vers le bas au-delà d'un seuil de 25% de la hauteur d'écran, LE Tiroir_Inferieur DOIT s'aligner sur le point d'ancrage minimisé (hauteur comprise entre 8% et 15% de la hauteur d'écran) en une transition d'une durée ≤ 300 ms, conservant intégralement les données contextuelles.
4. TANT QUE le Tiroir_Inferieur est dans son état minimisé, LE Tiroir_Inferieur DOIT exposer une poignée de glissement visible dont la Cible_Tactile mesure au moins 48 dp × 48 dp.
5. QUAND le Tiroir_Inferieur exécute une transition de glissement, LE Tiroir_Inferieur DOIT maintenir une cadence d'animation à une cadence cible de 60 images par seconde (moyenne ≥ 58 fps, avec au plus 1 % d'images dont le temps de rendu dépasse 16,7 ms) sur un Appareil_Reference.
6. QUAND le Bouton_Micro déclenche l'écoute, LE Tiroir_Inferieur DOIT s'élever jusqu'au point d'ancrage étendu (hauteur ≥ 80% de la hauteur d'écran) en une transition d'une durée ≤ 300 ms et afficher la transcription en cours.
7. SI aucune donnée contextuelle n'est disponible au moment du glissement vers le haut, ALORS LE Tiroir_Inferieur DOIT afficher un message indiquant l'absence de données contextuelles et rester dans son état minimisé.

### Requirement 8: Barre de navigation — bouton de rôle (gauche)

**User Story:** En tant qu'utilisateur d'un rôle donné, je veux que le bouton gauche m'amène à mon
écran principal, afin d'accéder directement à mon activité quotidienne.

#### Acceptance Criteria

1. LÀ OÙ le Role_Connecte est Commercial/Vendeur, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, L'App_Mobile DOIT naviguer vers l'écran point de vente (POS) en moins de 1 seconde.
2. LÀ OÙ le Role_Connecte est Magasinier, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, L'App_Mobile DOIT naviguer vers l'écran Stock en moins de 1 seconde.
3. LÀ OÙ le Role_Connecte est Comptable, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, L'App_Mobile DOIT naviguer vers l'écran Comptabilité en moins de 1 seconde.
4. LÀ OÙ le Role_Connecte est Propriétaire/Patron, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, L'App_Mobile DOIT naviguer vers le Dashboard consolidé à accès total en moins de 1 seconde.
5. LÀ OÙ le Role_Connecte est Caissier, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, L'App_Mobile DOIT naviguer vers l'écran point de vente (POS / Caisse) en moins de 1 seconde.
6. LÀ OÙ le Role_Connecte est Gestionnaire, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, L'App_Mobile DOIT naviguer vers l'écran combiné Caisse + Stock en moins de 1 seconde.
7. LÀ OÙ le Role_Connecte est Super Admin, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, L'App_Mobile DOIT naviguer vers l'écran de monitoring système et tenants en moins de 1 seconde, sans présenter aucune donnée financière des tenants.
8. LE Bouton_Role DOIT afficher en permanence un libellé d'au plus 20 caractères et un picto correspondant à l'écran principal du Role_Connecte.
9. LE Bouton_Role DOIT exposer une Cible_Tactile d'au moins 48 dp de hauteur et 48 dp de largeur.
10. SI l'écran principal du Role_Connecte est déjà l'écran actif, QUAND l'utilisateur effectue un appui simple sur le Bouton_Role, ALORS L'App_Mobile DOIT conserver l'écran actif sans déclencher de navigation redondante.
11. SI le Role_Connecte n'a aucun écran principal défini, ALORS L'App_Mobile DOIT afficher le Bouton_Role à l'état désactivé et non actionnable.

### Requirement 9: Barre de navigation — bouton micro central (action IA)

**User Story:** En tant que commerçant, je veux un bouton micro central proéminent, afin de piloter
l'application à la voix comme action principale.

#### Acceptance Criteria

1. LA Barre_Navigation DOIT positionner le Bouton_Micro centré horizontalement et avec une surface visible d'au moins 25 % supérieure à celle de tout autre élément de la Barre_Navigation.
2. QUAND l'utilisateur appuie sur le Bouton_Micro, L'App_Mobile DOIT déclencher l'écoute du Gatekeeper_Vocal en 500 ms au maximum.
3. QUAND l'utilisateur appuie sur le Bouton_Micro, L'App_Mobile DOIT élever le Tiroir_Inferieur de transcription en 500 ms au maximum.
4. LE Bouton_Micro DOIT exposer une Cible_Tactile d'au moins 96 dp de hauteur et 96 dp de largeur.
5. TANT QUE le Gatekeeper_Vocal écoute, LE Bouton_Micro DOIT afficher un indicateur visuel d'écoute en cours.
6. QUAND le Gatekeeper_Vocal arrête d'écouter, L'App_Mobile DOIT retirer l'indicateur visuel d'écoute en 500 ms au maximum.
7. QUAND l'utilisateur appuie sur le Bouton_Micro pendant que le Gatekeeper_Vocal écoute, L'App_Mobile DOIT arrêter l'écoute en 500 ms au maximum.
8. SI la permission d'accès au microphone n'est pas accordée QUAND l'utilisateur appuie sur le Bouton_Micro, ALORS L'App_Mobile DOIT demander la permission d'accès au microphone, DOIT afficher une indication d'erreur signalant qu'un accès micro est requis, et NE DOIT NI élever le Tiroir_Inferieur NI déclencher l'écoute.
9. TANT QUE l'App_Mobile est hors-ligne, LE Bouton_Micro DOIT rester actif et déclencher le flux vocal local sans afficher de message « connexion requise ».
10. L'App_Mobile NE DOIT déléguer au Bouton_Micro aucune persistance directe ; la persistance reste gérée par le flux du Gatekeeper_Vocal après confirmation explicite.

### Requirement 10: Barre de navigation — menu « Plus » (droite)

**User Story:** En tant que responsable, je veux un menu « Plus » regroupant les fonctions
d'administration, afin d'y accéder sans encombrer l'écran principal.

#### Acceptance Criteria

1. QUAND l'utilisateur appuie sur le Menu_Plus, L'App_Mobile DOIT ouvrir, en moins de 300 ms, un menu présentant les entrées d'administration, de gestion des employés et d'abonnements.
2. L'App_Mobile DOIT afficher dans le Menu_Plus uniquement les entrées autorisées pour le Role_Connecte selon le RBAC, et DOIT masquer (ne pas rendre visibles) toutes les entrées non autorisées.
3. LÀ OÙ une entrée du Menu_Plus est conditionnée par le Plan_Abonnement, SI le Plan_Abonnement du tenant n'inclut pas cette entrée, ALORS L'App_Mobile DOIT présenter cette entrée dans un état verrouillé, visuellement distinct des entrées actives et indiquant la mise à niveau requise.
4. LE Menu_Plus DOIT exposer, pour chaque entrée, une Cible_Tactile d'au moins 48 dp de hauteur et 48 dp de largeur.
5. QUAND l'utilisateur appuie sur une entrée affichée dans un état verrouillé, L'App_Mobile DOIT empêcher l'accès à la fonction et présenter une indication de mise à niveau requise, sans modifier le Plan_Abonnement du tenant.
6. QUAND le Menu_Plus est ouvert et que l'utilisateur appuie de nouveau sur le Menu_Plus ou en dehors de la zone du menu, L'App_Mobile DOIT fermer le menu en moins de 300 ms.
7. SI aucune entrée n'est autorisée pour le Role_Connecte selon le RBAC, ALORS L'App_Mobile DOIT présenter un état vide indiquant l'absence d'entrées disponibles.

### Requirement 11: Adaptation au rôle de la coquille

**User Story:** En tant qu'utilisateur multi-rôles, je veux que la coquille reflète mon rôle actif,
afin que les actions présentées correspondent toujours à mon contexte.

#### Acceptance Criteria

1. QUAND le Role_Connecte est déterminé pour le Magasin_Actif, LA Coquille_Maps DOIT configurer simultanément les trois éléments suivants selon ce Role_Connecte : l'action déclenchée par l'Avatar_Utilisateur, le contenu de la Liste_Chips et la destination du Bouton_Role, en moins de 300 ms après la détermination du Role_Connecte.
2. QUAND le Role_Connecte change à la suite d'un changement de Magasin_Actif, LA Coquille_Maps DOIT ré-adapter l'action de l'Avatar_Utilisateur, le contenu de la Liste_Chips et la destination du Bouton_Role au nouveau Role_Connecte en moins de 300 ms après la détection du changement, sans conserver aucun élément configuré pour le Role_Connecte précédent.
3. LÀ OÙ le Role_Connecte ne possède pas de configuration spécifique définie, LA Coquille_Maps DOIT appliquer une configuration par défaut qui renseigne l'action de l'Avatar_Utilisateur et la destination du Bouton_Role, de sorte qu'aucune Region ne reste vide ; toutefois la garantie « aucune Region vide » NE s'applique PAS à la Liste_Chips lorsqu'un Role_Connecte n'a légitimement aucun Chip, auquel cas la Liste_Chips DOIT être masquée (hauteur = 0, sans espace réservé) conformément au critère 12 du Requirement 4, qui outrepasse l'exigence d'au moins un Chip.
4. SI le Role_Connecte ne peut pas être déterminé pour le Magasin_Actif, ALORS LA Coquille_Maps DOIT appliquer la configuration par défaut définie au critère 3 et afficher un indicateur signalant que le rôle est indéterminé, sans laisser de Region vide et sans bloquer l'accès à la coquille.

#### Table d'adaptation par rôle

LA Coquille_Maps DOIT configurer le Bouton_Role et la Liste_Chips selon le Role_Connecte conformément à la table suivante :

| Role_Connecte | Destination du Bouton_Role | Chips de la Liste_Chips |
|---|---|---|
| Propriétaire/Patron | Dashboard consolidé (accès total) | « Alertes stock », « Dépenses », « Crédits en retard » |
| Caissier | Écran POS / Caisse direct | Catégories de vente rapides (ex. « Jus », « Habits ») |
| Gestionnaire | Écran combiné Caisse + Stock | « Alertes stock », « Achat local » |
| Magasinier | Écran Stock | Raccourcis vers alertes de stock et transferts |
| Comptable | Écran Comptabilité | Filtres rapides par période temporelle |
| Commercial/Vendeur | Écran point de vente (POS) | Filtres rapides par catégorie de produit |
| Super Admin | Écran de monitoring système et tenants (aucune donnée financière) | Raccourcis de monitoring (aucune finance) |

### Requirement 12: Accessibilité (WCAG)

**User Story:** En tant qu'utilisateur sur smartphone d'entrée de gamme, je veux une interface
lisible et facile à toucher, afin de l'utiliser sans erreur dans des conditions difficiles.

#### Acceptance Criteria

1. LA Coquille_Maps DOIT respecter un ratio de contraste d'au moins 4.5:1 entre le texte normal (taille de police inférieure à 18 pt, ou inférieure à 14 pt en gras) et son arrière-plan.
2. LA Coquille_Maps DOIT respecter un ratio de contraste d'au moins 3:1 entre, d'une part, le texte de grande taille (taille de police d'au moins 18 pt, ou d'au moins 14 pt en gras) ainsi que les composants d'interface et indicateurs d'état, et, d'autre part, leur arrière-plan adjacent.
3. CHAQUE élément interactif de la Coquille_Maps DOIT exposer une Cible_Tactile d'au moins 48 dp de hauteur et 48 dp de largeur, à l'exception du Bouton_Micro qui DOIT exposer une Cible_Tactile d'au moins 96 dp de hauteur et 96 dp de largeur.
4. LA Coquille_Maps DOIT séparer deux Cibles_Tactiles adjacentes d'un espacement d'au moins 8 dp.
5. CHAQUE élément interactif de la Coquille_Maps DOIT exposer un libellé d'accessibilité non vide, rédigé en français, décrivant la fonction de l'élément.
6. LA Coquille_Maps DOIT dériver l'ensemble de ses couleurs, typographies, espacements et rayons des Jetons_Design exposés par `packages/design-system`.

### Requirement 13: Comportement offline-first

**User Story:** En tant que commerçant souvent hors réseau, je veux que la coquille reste pleinement
fonctionnelle sans connexion, afin de ne jamais être bloqué pendant mon activité.

#### Acceptance Criteria

1. TANT QUE l'App_Mobile est hors-ligne, LA Coquille_Maps DOIT rester affichée et répondre à toute interaction utilisateur (tap, défilement, navigation entre Regions) en moins de 300 ms, sans aucun appel réseau bloquant.
2. L'App_Mobile NE DOIT JAMAIS afficher, depuis une Region de la Coquille_Maps, de message indiquant qu'une connexion réseau est requise, ni d'écran de chargement réseau qui empêche l'interaction utilisateur.
3. QUAND une action déclenchée depuis la Coquille_Maps nécessite une propagation réseau, L'App_Mobile DOIT inscrire cette action dans la File_Sync de façon persistante avant tout retour visuel.
4. QUAND une action nécessitant une propagation réseau est inscrite dans la File_Sync, L'App_Mobile DOIT confirmer l'action localement et mettre à jour l'affichage de la Coquille_Maps en moins de 300 ms, sans attendre de réponse réseau.
5. SI l'inscription d'une action dans la File_Sync échoue, ALORS L'App_Mobile DOIT conserver l'état local antérieur à l'action et afficher une indication d'échec non bloquante, sans afficher de message de connexion requise.
6. LA Coquille_Maps DOIT afficher en permanence un indicateur de statut de synchronisation présentant au minimum les états « synchronisé », « synchronisation en cours » et « en attente de synchronisation », cet indicateur n'empêchant aucune interaction utilisateur.

### Requirement 14: Performance des gestes et transitions

**User Story:** En tant qu'utilisateur, je veux des animations et des gestes fluides, afin que
l'application paraisse réactive même sur un appareil modeste.

#### Acceptance Criteria

1. QUAND l'utilisateur déclenche le glissement du Tiroir_Inferieur ou une transition entre Region, LA Coquille_Maps DOIT rendre l'animation à une cadence cible de 60 images par seconde (moyenne ≥ 58 fps, avec ≤ 1 % d'images dont le temps de rendu dépasse 16,7 ms) sur un Appareil_Reference.
2. QUAND l'utilisateur appuie sur le Bouton_Micro, L'App_Mobile DOIT afficher l'indicateur d'écoute à l'écran dans un délai maximal de 300 ms après l'appui.
3. QUAND une animation de geste du Tiroir_Inferieur s'exécute, LA Coquille_Maps DOIT maintenir le fil d'interface (UI thread) réactif avec une latence d'entrée maximale de 100 ms entre une interaction utilisateur et sa prise en compte.
4. SI le frame rate mesuré chute en dessous de 58 images par seconde pendant une animation de geste ou une transition, ALORS LA Coquille_Maps DOIT basculer en mode animations réduites tout en préservant l'état d'affichage courant (position du Tiroir_Inferieur et Region active).

### Requirement 15: Conformité OHADA des montants affichés

**User Story:** En tant que responsable conformité, je veux que les montants restent exacts au
centime, afin de respecter les règles comptables OHADA.

#### Acceptance Criteria

1. LA Coquille_Maps DOIT stocker et manipuler tout montant monétaire exclusivement sous forme d'entier non signé (positif ou nul, ≥ 0) en unités mineures (centimes), sans recourir à un type à virgule flottante à aucune étape de stockage, de calcul ou de transfert ; le sens d'une opération (par exemple remboursement, correction) NE DOIT PAS être porté par le signe du montant mais par un indicateur de type distinct (par exemple DEBIT/CREDIT, IN/OUT).
2. QUAND L'App_Mobile affiche un montant, ELLE DOIT formater l'entier en unités mineures reçu de la Coquille_Maps en conservant à l'identique la valeur entière stockée (aucune modification de la valeur source).
3. QUAND L'App_Mobile effectue une opération arithmétique sur des montants (addition, soustraction, multiplication par une quantité entière), ELLE DOIT produire un résultat entier en unités mineures sans perte ni arrondi implicite.
4. SI une valeur de montant fournie en entrée n'est pas un entier non signé en unités mineures (valeur fractionnaire, non numérique, négative, ou hors de la plage représentable de 0 à 999 999 999 999 unités mineures), ALORS LA Coquille_Maps DOIT rejeter la valeur, conserver intacte la valeur précédemment stockée, et signaler une indication d'erreur précisant la cause du rejet. LE sens ou le type d'une opération (remboursement, correction, entrée/sortie) DOIT être porté par un indicateur de type distinct (par exemple DEBIT/CREDIT, IN/OUT) et non par le signe du montant.

### Requirement 16: Non-régression des tests et nouvelle dépendance

**User Story:** En tant que développeur, je veux que la restructuration n'introduise pas de
régression, afin de conserver une base de tests verte et une intégration maîtrisée.

#### Acceptance Criteria

1. QUAND la suite de tests de l'App_Mobile est exécutée après l'implémentation de la Coquille_Maps, L'App_Mobile DOIT faire réussir 100% des tests Jest et fast-check existants (zéro test en échec, zéro test ignoré nouvellement introduit) et se terminer avec un code de sortie 0.
2. SI au moins un test existant échoue après l'implémentation de la Coquille_Maps, ALORS L'App_Mobile DOIT signaler l'échec via un code de sortie non nul et la restructuration DOIT être considérée comme non conforme.
3. L'App_Mobile DOIT déclarer la dépendance `@gorhom/bottom-sheet` dans le `package.json` de `apps/mobile` avec une version épinglée exacte (numéro de version complet `MAJEUR.MINEUR.CORRECTIF`, sans préfixe `^` ni `~` ni plage).
4. QUAND la Coquille_Maps est rendue, LA Coquille_Maps DOIT être couverte par des tests de présentation vérifiant que les six Region attendues sont chacune présentes et identifiables de façon unique (six éléments distincts, ni plus ni moins).
5. QUAND la Coquille_Maps est rendue pour un Role_Connecte donné, LES tests de présentation DOIVENT vérifier que l'ensemble des Region affichées correspond exactement à l'ensemble des Region autorisées pour ce Role_Connecte (aucune Region non autorisée affichée, aucune Region autorisée manquante).
