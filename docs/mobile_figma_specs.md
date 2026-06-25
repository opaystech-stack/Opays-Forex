# OpaysBiz Mobile — Cahier des charges de design (spécifications Figma/Sketch)

> Document de référence pour dessiner l'application mobile **Voice-First ultra-minimaliste**
> écran par écran. Cible : smartphone Android d'entrée de gamme, **portrait uniquement**,
> usage à une main au milieu d'un marché bruyant, utilisateur peu/non alphabétisé au clavier.
> Principe directeur : **simplicité radicale** — une action principale par écran, gros éléments,
> texte minimal, la **voix** est le mode d'interaction premier.

---

## 0. Fondations de design (Design System mobile)

### 0.1 Palette (3 couleurs)
| Rôle | Couleur | Hex | Usage |
|------|---------|-----|-------|
| **Primaire / Marine** | Bleu Marine | `#032B5B` | Fonds d'en-tête, textes forts, barre de navigation, icônes principales, états « inactif » du micro |
| **Action / Digital** | Bleu Digital | `#007BFF` | Bouton micro actif, CTA principaux, liens, accents, ondes animées, jauges |
| **Neutre** | Blanc | `#FFFFFF` | Fonds d'écran, cartes, textes sur fond marine |

**Couleurs sémantiques dérivées** (à partir des 3 de base, pour les états uniquement) :
- Succès : vert `#1E9E5A` (badges « synchronisé », confirmation de vente).
- Alerte/Erreur : rouge `#D64545` (stock négatif, échec, bouton Annuler).
- Gris neutres : `#F4F7FB` (fond gris très clair des sections), `#8A97A8` (texte secondaire),
  `#D7E0EA` (bordures, séparateurs).

**Dégradés** : `linear 135° #007BFF → #032B5B` réservé au halo du micro et aux en-têtes héro.

### 0.2 Typographie
- Police : **Inter** (ou system-ui en repli). Poids utilisés : 400, 600, 700, 800.
- Échelle (mobile) :
  - Display (chiffres géants, totaux) : **40–56 sp**, poids 800.
  - Titre écran (H1) : 24 sp, poids 700.
  - Sous-titre / libellé fort : 18 sp, poids 600.
  - Corps : 16 sp, poids 400 (jamais < 14 sp).
  - Légende : 13 sp, poids 400, couleur `#8A97A8`.
- Interligne 1.4 ; longueur de ligne courte (≤ 30 caractères pour les titres).

### 0.3 Grille, espacements, rayons
- Marges latérales écran : **20 px**. Gouttière entre cartes : 12–16 px.
- Échelle d'espacement (8-pt) : 4 / 8 / 12 / 16 / 24 / 32 / 48.
- Rayon des cartes : **16 px** ; boutons : **14 px** (ou pilule 999 px pour CTA) ; champs : 12 px.
- Ombre carte : `0 6px 20px rgba(3, 43, 91, 0.08)`.

### 0.4 Accessibilité (obligatoire)
- Zone de toucher minimale **48 × 48 dp** (boutons d'action ≥ 56 dp).
- Contraste texte ≥ 4.5:1 (texte marine sur blanc, blanc sur marine OK).
- Icônes **toujours accompagnées d'un libellé** (l'utilisateur peut être non-lecteur → privilégier
  pictogrammes universels + couleur + son/voix).
- Retour **haptique** (vibration) + **sonore** sur chaque action clé (micro on/off, succès, erreur).
- Tout écran critique dispose d'une **lecture vocale (TTS)** et d'une commande vocale équivalente.

### 0.5 Bibliothèque de composants (à créer comme composants Figma réutilisables)
- **Bouton Micro** (3 tailles : géant 160 dp, moyen 72 dp, mini 48 dp) — états : repos, écoute,
  traitement, désactivé.
- **CTA primaire** (plein `#007BFF`, texte blanc, pilule) / **CTA secondaire** (contour marine).
- **Carte produit** (image/initiale, nom, prix, quantité, bouton +).
- **Modal de confirmation** (plein écran bas, « bottom sheet »).
- **Champ OTP** (cases individuelles).
- **Pavé numérique** custom (gros chiffres).
- **Badge de statut sync** (point coloré + libellé).
- **Jauge circulaire** (score de crédit).
- **Barre de navigation basse** (3 onglets max).

### 0.6 Navigation globale
Barre basse persistante (sauf onboarding/connexion et modals plein écran), **3 onglets** :
1. 🎙️ **Vendre** (Voice Home — défaut) · 2. 🏪 **Boutique** (stock) · 3. ☰ **Menu** (profil/sync).
Le Propriétaire voit en plus l'accès **Crédits** depuis l'onglet Boutique ou Menu ; le Caissier a
une barre réduite (Vendre + Menu).

---

## Écran 1 — Bienvenue & Onboarding

**Objectif** : présenter OpaysBiz en 3 slides ultra-simples et amener à la connexion. Vu une seule
fois (premier lancement).

**Structure & disposition** :
- Plein écran, fond **dégradé marine→digital** (haut) virant au blanc (bas).
- **Haut (55%)** : illustration géante (pictogramme animé) centrée.
- **Centre** : titre court (24 sp, blanc) + 1 ligne de sous-titre (16 sp).
- **Bas** : indicateur de slides (3 points), CTA pleine largeur, lien « Passer ».

**Composants UI** :
- Carrousel 3 slides (swipe horizontal) :
  1. 🎙️ « Vendez en parlant » — « Dites ce que vous vendez, OpaysBiz s'occupe du reste. »
  2. 📶 « Marche sans Internet » — « Toutes vos ventes sont enregistrées, même hors réseau. »
  3. 📸 « Photographiez vos factures » — « Votre stock se remplit tout seul. »
- 3 points de pagination (actif = `#007BFF`, inactifs = `#D7E0EA`).
- CTA primaire pilule pleine largeur : **« Commencer »** (`#007BFF`, texte blanc, 56 dp).
- Lien texte discret en haut à droite : « Passer » (`#8A97A8`).

**États** :
- Défaut : slide 1. Transition fluide au swipe (auto-défilement optionnel 4 s).
- Dernier slide : le CTA passe de « Suivant » à « Commencer ».
- (Pas de chargement/erreur sur cet écran statique.)

**Interactions & navigation** :
- Swipe ou « Suivant » → slide suivant. « Passer »/« Commencer » → **Écran 2 (Connexion)**.
- Bouton vocal optionnel : dire « commencer » avance.

---

## Écran 2 — Connexion par téléphone & validation OTP

**Objectif** : authentifier l'utilisateur par numéro de téléphone + code OTP SMS, sans clavier
alphabétique. (Backend : `POST /auth/login` puis OTP ; connexion par **téléphone**, pas e-mail.)

**Structure & disposition** :
- **Haut (25%)** : bandeau marine `#032B5B` avec logo Opays**Biz** (le « Biz » en `#007BFF`).
- **Centre** : titre « Votre numéro » + champ téléphone (préfixe pays +243 figé) en gros caractères.
- **Bas (45%)** : **pavé numérique géant** custom (touches 64 dp), bouton de validation.

**Sous-étape OTP** (même écran, transition) :
- Titre « Code reçu par SMS » + **4–6 cases OTP** individuelles (48×56 dp), remplissage auto.
- Lien « Renvoyer le code » (compte à rebours 30 s), réception SMS auto-lue si permission.

**Composants UI** :
- Champ téléphone : fond `#F4F7FB`, texte 28 sp marine, drapeau + indicatif.
- Pavé numérique : chiffres marine sur blanc, touche « ⌫ » et « ✓ » (✓ en `#007BFF`).
- CTA « Recevoir le code » / « Valider » pilule `#007BFF` pleine largeur.
- Micro mini en coin : permet de **dicter le numéro** à la voix.

**États** :
- Défaut : champ vide, CTA désactivé (gris) tant que le numéro est incomplet.
- Chargement : CTA → spinner blanc, pavé désactivé (« Envoi du code… »).
- Erreur : liseré rouge `#D64545` + message court (« Numéro invalide » / « Code incorrect ») +
  vibration. Les cases OTP fausses deviennent rouges.
- Succès : coche verte animée → redirection.

**Interactions & navigation** :
- Saisie numéro → « Recevoir le code » → cases OTP → validation auto au dernier chiffre →
  **Écran 3 (Voice Home)**. Stockage du token (`flutter_secure_storage`).

---

## Écran 3 — Accueil principal vocal (Voice Home) ⭐ écran cœur

**Objectif** : permettre de **vendre en parlant** en 1 geste. C'est l'écran par défaut après
connexion et le centre de gravité de l'app.

**Structure & disposition** :
- Fond **blanc** épuré, beaucoup d'espace négatif.
- **Haut (15%)** : salutation courte (« Bonjour 👋 ») + **badge de statut sync** à droite
  (point vert « À jour » / orange « 3 en attente »). Pas de chiffres financiers ici (simplicité).
- **Centre (50%)** : **MICRO GÉANT** (cercle 160 dp) centré, entouré d'**ondes animées**
  concentriques `#007BFF` quand il écoute. Sous le micro, instruction dynamique :
  « Appuyez et parlez » → « J'écoute… » → « Je réfléchis… ».
- **Bas (35%)** : **mini-historique** des 3–4 dernières actions (liste aérée, cartes légères :
  « ✅ 2 sacs — 90 $ · il y a 5 min »). Bouton texte « Tout voir ».
- **Barre de navigation basse** : Vendre (actif) · Boutique · Menu.

**Composants UI** :
- Bouton micro : cercle dégradé `#007BFF→#032B5B`, icône micro blanche 56 dp.
  - Repos : marine plein, halo léger. Écoute : digital + ondes animées + halo pulsant.
  - Traitement : anneau de progression. Désactivé (pas de permission micro) : gris + libellé.
- Cartes historique : blanches, rayon 16, ombre douce, icône d'état (✅ vente, ⏳ en attente).
- Petit bouton secondaire « ⌨️ Saisir à la main » (repli pour qui le souhaite), discret en bas.

**États** :
- Défaut : micro au repos, instruction « Appuyez et parlez ».
- Écoute : ondes animées, transcription live en gros sous le micro.
- Traitement : anneau de progression (NLU/STT). 
- Succès : micro → coche verte 1 s, la nouvelle vente apparaît en tête d'historique.
- Erreur (rien compris / réseau) : micro vire au rouge 1 s + message vocal « Je n'ai pas compris,
  réessayez » ; **jamais de blocage** (offline-first : la vente est enregistrée localement).
- Hors-ligne : badge sync orange, mais le micro fonctionne (STT on-device).

**Interactions & navigation** :
- Appui (ou maintien) sur le micro → écoute → relâche → **Écran 4 (Modal de confirmation)**.
- Si la phrase contient « cherche … » → **Écran 5 (Recherche)**.
- Si produit non reconnu → proposition de **création à la volée** dans la modal (cf. Écran 4).
- Onglets bas → Boutique (Écran 6) / Menu (Écran 8).

---

## Écran 4 — Pop-up de confirmation (Modal bottom-sheet)

**Objectif** : faire **relire/valider** la vente dictée avant enregistrement. Tolérance zéro à
l'erreur silencieuse : tout est gros, lu à voix haute, corrigeable à la voix.

**Structure & disposition** :
- **Bottom sheet** occupant ~75% de la hauteur, coins supérieurs arrondis 24 px, fond blanc,
  voile sombre derrière. Poignée de glissement en haut.
- **Haut** : titre « Je confirme ? » (24 sp) + icône haut-parleur (relecture TTS auto au montage).
- **Centre** : récap en **caractères géants** :
  - Quantité × Produit (40 sp, marine) — ex. « 3 × Sac brodé ».
  - Prix unitaire (18 sp, gris) et **TOTAL** (display 48–56 sp, `#007BFF`).
  - Si plusieurs lignes : liste verticale aérée, total en bas.
- **Bas** : 2 gros boutons côte à côte :
  - **« ✅ Confirmer »** (plein `#007BFF`, 56 dp, ~60% largeur).
  - **« ✏️ Modifier »** (contour marine) ; + lien rouge discret « Annuler ».

**Cas produit non reconnu / ambigu** :
- Si `matched:false` → bandeau `#F4F7FB` : « Nouveau produit “pagne” — créer maintenant ? » avec
  bouton **« Créer et vendre »** (vente à la volée, stock 0 marqué à revoir).
- Si plusieurs candidats proches → liste de 2–3 cartes au choix (« Lequel ? »), choix vocal possible
  (« le premier »).

**Composants UI** :
- Ligne éditable : appui sur la quantité/prix ouvre un mini pavé numérique ; ou correction vocale.
- Indicateur d'écoute mini (le micro reste actif pour « confirmer »/« annuler »/« corrige le prix »).

**États** :
- Défaut : récap affiché + lecture TTS.
- Édition : champ surligné `#007BFF`, pavé numérique.
- Chargement : bouton Confirmer → spinner (« Enregistrement… »).
- Succès : coche verte plein écran 1 s + son + vibration → fermeture, retour Voice Home avec la
  vente en tête d'historique.
- Erreur : message rouge, la modal reste ouverte, données conservées (jamais de perte).

**Interactions & navigation** :
- « Confirmer » (tap ou voix) → enregistre (local d'abord) → ferme → Écran 3.
- « Modifier » → mode édition. « Annuler »/swipe bas → ferme sans enregistrer.

---

## Écran 5 — Recherche & catalogue (Fuzzy Search)

**Objectif** : afficher les résultats d'une recherche (vocale « cherche… » ou manuelle), avec
**recherche floue locale** tolérante aux fautes (Drift/SQLite). Sert aussi à ajouter au panier.

**Structure & disposition** :
- **Haut** : barre de recherche (champ + micro intégré à droite) sur fond marine léger. Sous la
  barre : la requête interprétée (« Résultats pour “pagne” »).
- **Centre** : **liste de cartes produits AÉRÉES** (1 colonne, 1 carte = 88 dp de haut, gouttière
  16 px), tri par pertinence (score flou).
- **Bas** : si panier en cours → barre « panier » collante (n articles · total · « Valider »).

**Composants UI** :
- Carte produit : vignette/initiale colorée à gauche, **nom (18 sp, 600)**, prix (16 sp, `#007BFF`),
  badge stock (« 12 en stock » / « rupture » rouge), gros bouton rond **« + »** (`#007BFF`, 48 dp)
  à droite.
- État vide : illustration + « Aucun produit trouvé » + bouton **« Créer “pagne” »** (à la volée).
- Puce de score flou discrète (optionnel, debug) — masquée en prod.

**États** :
- Défaut : résultats listés. Chargement : skeletons de 3 cartes (shimmer).
- Aucun résultat : écran vide + CTA création.
- Hors-ligne : bandeau discret « Recherche locale » (la recherche fonctionne sur la base Drift).

**Interactions & navigation** :
- « + » sur une carte → ajoute au panier (toast + compteur). 
- Appui sur une carte → fiche produit rapide (prix/stock) optionnelle.
- « Valider » la barre panier → **Écran 4 (confirmation)**.
- Micro de la barre → nouvelle recherche vocale.

---

## Écran 6 — Gestionnaire de boutique & stock

**Objectif** (Propriétaire/Gestionnaire) : choisir la **boutique active**, voir un **état de stock
simplifié**, déclencher une **ingestion de facture par photo**.

**Structure & disposition** :
- **Haut** : sélecteur de **boutique active** (chip déroulant, ex. « Boutique Centre ▾ ») +
  bouton **📸 « Scanner une facture »** (CTA `#007BFF`).
- **Centre** : liste de stock simplifiée — cartes produit avec **pastille de niveau** (vert = ok,
  orange = bas, rouge = rupture/négatif), quantité en gros. Filtre rapide « À réapprovisionner ».
- **Bas** : barre nav.

**Composants UI** :
- Sélecteur de boutique : bottom-sheet listant les magasins du tenant (multi-boutiques selon plan).
- Carte stock : nom, quantité géante, pastille couleur, mini-bouton « + Entrée » (mouvement IN).
- **Flux d'ingestion facture** (sous-écrans) :
  1. Capture photo (cadre guide) ou import PDF/Excel.
  2. Traitement OCR (anneau de progression, « Lecture de la facture… »).
  3. **Récap pré-rempli 1 clic** : lignes détectées (produit, qté, coût) avec rapprochement
     catalogue ; exceptions surlignées ; bouton **« Tout ajouter au stock »**.

**États** :
- Défaut : stock de la boutique active. Chargement : skeletons.
- OCR : en cours / succès (« 7 articles ajoutés ») / erreur (« Photo illisible, reprenez »).
- Stock négatif (issu d'une vente à la volée) : carte rouge « à régulariser » (needsReview).

**Interactions & navigation** :
- Changer de boutique → recharge la liste. « Scanner une facture » → flux OCR → mise à jour stock.
- (Caissier : accès en lecture seule ou masqué selon RBAC.)

---

## Écran 7 — Crédits clients & micro-crédit

**Objectif** (Propriétaire/Comptable) : suivre les **crédits clients**, visualiser le **score de
crédit IA** (jauge), demander un **micro-crédit**, souscrire une **micro-assurance**.

**Structure & disposition** :
- **Haut** : 2 onglets segmentés — « Crédits clients » | « Mon financement ».
- **Onglet Crédits clients** : liste des clients à crédit (nom, **solde dû** en gros, badge
  « en retard » rouge), bouton « + Enregistrer un paiement ».
- **Onglet Mon financement** :
  - **Jauge circulaire** du score (0–1000) au centre, couleur selon grade (A/B vert, C orange,
    D/E rouge), libellé « Bon » / « Moyen » / « Faible ».
  - Carte « Plafond accordé » (montant géant `#007BFF`) + « Durée conseillée ».
  - Facteurs explicables (mini-barres : régularité des ventes, remboursements…).
  - CTA **« Demander un crédit »** + section assurance (cartes de couverture + « Souscrire »).

**Composants UI** :
- Jauge : anneau épais, valeur display au centre, grade en pastille.
- Carte facteur : libellé + barre de progression `#007BFF`.
- Formulaire de demande : champ montant (pavé numérique) → décision immédiate (Accordé/Refusé).

**États** :
- Défaut : score chargé. Chargement : jauge en skeleton.
- Demande : envoi → résultat (carte verte « Accordé » / rouge « Refusé » avec raison).
- Hors-ligne : score calculé localement (parité offline), mention « estimation ».

**Interactions & navigation** :
- Paiement crédit → modal montant → mise à jour solde. « Demander un crédit » → décision →
  historique. « Souscrire » assurance → confirmation.

---

## Écran 8 — Menu, synchronisation & profil

**Objectif** : statut **offline-first**, **synchronisation forcée**, préférences (pays/langue/
devise), abonnement, déconnexion.

**Structure & disposition** :
- **Haut** : carte profil (nom, rôle, téléphone, nom de la boutique).
- **Bloc Synchronisation** (mis en avant) : **badge d'état** géant (« ✅ À jour » / « ⏳ 5 actions
  en attente » / « ❌ Hors ligne »), date de dernière sync, **gros bouton « Synchroniser
  maintenant »** (`#007BFF`), interrupteur « Sync seulement en Wi-Fi ».
- **Liste de réglages** : Pays/Langue/Devise · Abonnement (plan courant + bouton « Changer ») ·
  Boutiques & employés (Propriétaire) · Aide · **Déconnexion** (texte rouge).
- **Bas** : barre nav + version de l'app.

**Composants UI** :
- Badge sync : point coloré + libellé + compteur d'éléments en file (`pending_sync`).
- Bouton sync : plein `#007BFF`, devient spinner pendant l'opération.
- Lignes de réglage : icône marine + libellé + chevron ; gros toucher (56 dp).
- Sélecteurs pays/langue/devise : bottom-sheets (drapeaux, libellés clairs).

**États** :
- Défaut : statut courant. Synchronisation : barre de progression (« 3/5 envoyées… »).
- Succès : « Tout est synchronisé » (vert) + horodatage. Erreur : « Échec, réessayer » (rouge),
  les actions restent en file (jamais de perte).
- Conflit détecté (ex. ajustement de stock) : pastille « 1 à vérifier » → écran de revue.

**Interactions & navigation** :
- « Synchroniser maintenant » → push/pull. Changer pays/langue/devise → applique + persiste.
- « Changer » abonnement → écran plans. « Déconnexion » → efface le token → Écran 2.

---

## Annexe A — Flux de navigation global (synthèse)

```
[1 Onboarding] → [2 Connexion+OTP] → [3 Voice Home] ⇄ barre basse:
     [3 Voice Home] --(parler: vente)--> [4 Confirmation] --confirmer--> [3]
     [3 Voice Home] --("cherche…")------> [5 Recherche] --valider------> [4]
     [Boutique] --------------------------> [6 Stock] --📸--> (OCR) ----> stock
     [6 Stock] / [Menu] ------------------> [7 Crédits & micro-crédit]
     [Menu] ------------------------------> [8 Sync & Profil] --logout--> [2]
```

## Annexe B — Règles transverses à respecter dans les maquettes
- **1 action principale par écran** ; tout le reste est secondaire/repliable.
- **Voix d'abord** : chaque écran clé expose un micro et une lecture TTS.
- **Jamais de blocage réseau** : afficher l'état sync, mais ne jamais empêcher de vendre.
- **Chiffres géants**, libellés courts, icônes + couleurs pour les non-lecteurs.
- **3 couleurs** seulement (Marine, Digital, Blanc) + couleurs sémantiques pour les états.
- Tailles de toucher ≥ 48 dp, contraste ≥ 4.5:1, portrait only, une main.
