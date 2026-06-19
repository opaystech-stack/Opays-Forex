# OpaysBiz — Stress-test par personas (audit de failles & angles morts)

> Analyse basée sur l'inspection du **code source réel** (guards, services, NLU, parser, entités).
> Chaque constat cite le fichier concerné. Les corrections proposées sont concrètes (technique/UX).
> ⚠️ Convention : « 🔴 critique », « 🟠 important », « 🟡 amélioration ».

---

## 👤 Persona 1 — Le commerçant 100 % vocal & non-tech

### 1.1 🔴 Aucune correction vocale possible (et la voix n'est pas câblée sur mobile)
**Constat (code)** : `services/ai/app/main.py` expose `POST /voice/transcribe` et le backend
`AiController` (`/ai/voice/sale`) renvoie un **brouillon de vente** parsé. Mais :
- Aucun mécanisme d'intentions vocales **« annuler / corriger / oui / non »** : `nlu.py`
  (`parse_sale_command`) ne reconnaît qu'une commande de vente, pas des commandes de contrôle.
- Côté mobile, `speech_to_text` et `flutter_tts` sont **déclarés dans `pubspec.yaml` mais
  utilisés nulle part** (recherche `grep` : 0 occurrence dans `apps/mobile/lib`). Il n'existe donc
  **aucun écran vocal** : le persona ne peut pas piloter l'app à la voix aujourd'hui.

**Impact** : un mauvais mot capté (marché bruyant) produit un brouillon erroné que l'utilisateur ne
peut **ni entendre, ni corriger sans écran/clavier**.

**Correction proposée** :
1. Ajouter un **écran vocal Flutter** (`features/voice`) : capture `speech_to_text`, restitution
   **TTS** du brouillon (« 3 robes à 25 dollars, je confirme ? »), boucle confirmation.
2. Étendre `nlu.py` avec un **intent classifier** minimal : `confirmer`, `annuler`,
   `corriger le prix`, `corriger la quantité`, `corriger le produit` (mots-clés FR + variantes
   lingala/swahili au fil de l'eau). Renvoyer `{intent, slot, value}`.
3. **Lecture à voix haute systématique** du brouillon avant enregistrement (TTS), avec
   réponse vocale « oui/non ». Aucune action destructive sans confirmation audio.

### 1.2 🟠 Ambiguïté produit : choix arbitraire silencieux, pas de question
**Constat (code)** : `whatsapp/domain/order-parser.ts` → `matchItems()` choisit le produit au
**meilleur recouvrement de mots** ; en cas d'**égalité de score**, la condition `overlap > bestScore`
**conserve le premier produit rencontré** (choix arbitraire selon l'ordre BDD). Pour « deux pagnes »
avec 3 variantes « Pagne … » (overlap = 1 chacune), le système **choisit silencieusement** l'un
d'eux. Les items non rapprochés deviennent `matched:false` avec `unitPriceMinor:0` sans alerte forte.

**Impact** : vente confirmée sur le mauvais article / mauvais prix, sans que l'utilisateur le sache.

**Correction proposée** :
1. Dans `matchItems`, détecter les **ex æquo** (plusieurs produits au même `bestScore`) → renvoyer
   un item `ambiguous: true` avec la **liste des candidats** au lieu d'auto-choisir.
2. Côté flux (`whatsapp-funnel`/écran vocal) : si `ambiguous` ou `matched:false`, **poser une
   question** (« Tu veux le Pagne Wax, le Pagne Java ou le Pagne Kente ? ») au lieu de créer un
   brouillon trompeur. Bloquer la confirmation tant que subsiste une ambiguïté (déjà partiellement
   en place : `confirm()` refuse si tous les items ne sont pas `matched`).
3. Améliorer le score : pondérer par proportion de mots correspondants et seuil minimal.

### 1.3 🔴 Coupure réseau pendant la dictée → audio perdu
**Constat (code)** : la transcription est **100 % serveur** (`/ai/voice/transcribe` → FastAPI). Le
mobile n'a **aucune file audio locale** : la table Drift `PendingSync` (`core/db/app_database.dart`)
ne stocke que des entités texte (`product`, `customer`, `sale`, `stock_movement`), pas d'audio. Si le
réseau coupe pendant l'envoi, **l'enregistrement vocal est perdu** — contradiction directe avec le
pilier offline-first (« le téléphone est la source de vérité »).

**Correction proposée** :
1. **STT on-device** (Whisper tiny/base, déjà prévu au steering) pour transcrire **localement**,
   sans réseau ; la vente est créée en local immédiatement (cohérent offline-first).
2. À défaut de STT local, **persister l'audio** (fichier + entrée de file) et le transcrire au
   retour réseau. Ne jamais dépendre du réseau pour finaliser une vente.
3. Indicateur non bloquant « transcription en attente » plutôt qu'un échec.

---

## 🕵️ Persona 2 — Le hacker malveillant

### 2.1 ✅ IDOR multi-tenant : défense solide sur les chemins REST (aucune faille triviale)
**Constat (code, vérifié sur les chemins sensibles)** :
- **Ventes** (`sales.service.ts`) : produits chargés via `find({ where: { id: In(ids), tenantId } })`
  → un `productId` d'un autre tenant est « introuvable » (404). Totaux **recalculés serveur**
  (`computeSale`), stock vérifié en transaction. ✓
- **Factures** (`invoices.service.ts`) : `findOne({id, tenantId})`, `renderPdf` recharge vente,
  produits et client **tous scoping tenant**. Pas de fuite PDF cross-tenant. ✓
- **Transferts** (`transfers.service.ts`) : `findOne({id, tenantId})`, magasins validés dans le
  tenant. ✓
- **Marketplace** (`marketplace.service.ts`) : cross-tenant **par conception** ; `placeOrder`
  interdit de commander sa propre offre ; `updateStatus` borné à `{id, sellerTenantId: tenantId}`
  (seul le vendeur modifie). ✓

**Conclusion** : le `tenantId` provient **toujours du JWT** (`@TenantId()`), jamais d'un body/param
client. Aucun IDOR trivial trouvé. **À préserver** par un test d'isolation systématique sur tout
nouvel endpoint.

### 2.2 🔴 Le chemin de SYNC ne revalide pas les données (angle mort d'intégrité)
**Constat (code)** : `sync/sync.service.ts` → `insertSale()` **stocke tels quels** les
`subtotalMinor`, `discountMinor`, `totalMinor`, lignes et **`unitPriceMinor`** fournis par le
client, **sans recalcul** (`computeSale`), **sans vérifier** que `productId` appartient au tenant,
**sans contrôle de stock**. De même `insertMovement()` accepte un `IN` avec `quantity`/`unitCostMinor`
arbitraires. C'est un **chemin de validation plus faible** que `SalesService.create`.

**Impact** : un appareil compromis (ou un client modifié) peut, **dans son propre tenant**, injecter
des ventes à `totalMinor` falsifié, des entrées de stock fictives (coût 0), polluant valorisation,
analytics et **scoring de micro-crédit** (qui se nourrit de l'historique de ventes → fraude au
crédit). Pas de fuite inter-tenant, mais corruption de l'intégrité financière (enjeu OHADA).

**Correction proposée** :
1. Dans `insertSale`, **recalculer** les totaux via `computeSale` à partir des lignes et **rejeter**
   (ou marquer `needsReview`) si l'écart dépasse un epsilon ; **valider `productId ∈ tenant`**.
2. Dans `insertMovement`, valider `productId ∈ tenant`, borner les types/quantités, marquer les `IN`
   sans `unitCostMinor` comme à revoir.
3. Idéalement, **signer** les changements côté appareil et vérifier la cohérence montant/lignes
   serveur ; journaliser les divergences (audit log immuable).

### 2.3 ✅ Clés d'API robustes ; 🟡 manque rotation/expiration
**Constat (code)** : `api-keys/domain/api-key.ts` → secret `randomBytes(24)` = **192 bits**
d'entropie, **haché SHA-256**, jamais stocké en clair ; `ApiKeyGuard` recherche par hash et rejette
les clés révoquées. La force brute est **infaisable** (espace 2¹⁹²). SHA-256 (rapide, non salé) est
**adapté à un secret aléatoire à haute entropie** (≠ mot de passe). ✓

**Améliorations 🟡** :
- Pas d'**expiration** ni de **rotation** des clés (champ `expiresAt`, rotation programmée).
- Pas de **scopes/permissions** par clé (tout-ou-rien sur `/api/v1`).
- Le `ThrottlerGuard` global (120/min) protège peu un abus ciblé par clé → throttle par clé.

### 2.4 🟠 Brute-force mot de passe : throttling insuffisant sur `/auth/login`
**Constat (code)** : `auth.service.ts` hache avec **bcrypt (10 rounds)** ✓, mais la seule protection
contre le brute-force est le `ThrottlerGuard` **global (120 req/min par IP)** — il n'y a **ni
verrouillage de compte, ni throttle dédié** à `/auth/login`, ni captcha/OTP après échecs répétés.
Une attaque distribuée (IP tournantes) reste possible.

**Correction proposée** :
1. Throttle **strict et dédié** sur `/auth/login` (ex. 5–10/min par téléphone + par IP).
2. **Verrouillage progressif** (backoff) après N échecs ; déclenchement de l'**OTP SMS** (déjà prévu)
   en cas d'anomalie. Journaliser les échecs (audit).

### 2.5 ✅ Invariant Super Admin (pas d'accès financier) : tenu, avec une réserve
**Constat (code)** :
- `platform-admin.service.ts` ne lit **aucune** entité financière (ventes, factures, crédits) —
  uniquement des compteurs (tenants, users, boutiques, plans, suspensions). ✓
- Les endpoints financiers (`/analytics/*`, `/sales`, `/credits`, …) dérivent le tenant du **JWT**.
  Le JWT d'un Super Admin a `tenantId = 'opaysbiz-platform'` → il ne peut **pas** lire le tenant d'un
  commerçant via `@TenantId()`. De plus `SUPER_ADMIN` **n'est pas** dans les `@Roles` de
  `AnalyticsController` (PROPRIETAIRE/GESTIONNAIRE/COMPTABLE) → 403 même sur son propre tenant. ✓

**Réserve 🟠** : l'invariant repose sur **une convention** (ne pas exposer de données financières
indexées par un `tenantId` en paramètre). Un futur endpoint `@Roles(SUPER_ADMIN)` prenant
`:tenantId` et lisant des montants **briserait** l'invariant silencieusement.
**Correction** : ajouter un **test e2e de non-régression** « la réponse plateforme ne contient aucun
montant » (déjà partiellement présent) + une règle d'architecture (lint/revue) interdisant à
`platform-admin` d'importer les repositories financiers.

---

## 😠 Persona 3 — L'utilisateur facilement agacé / fatigué

### 3.1 Dashboard (`apps/web/app/dashboard/page.tsx`) — trop abstrait par endroits
**Constat (code)** : 4 KPIs (Ventes du jour, Transactions, Alertes stock, **Prévision 7 j**) + Top
produits. La carte **« Prévision (7 j) »** affiche une **somme prévisionnelle** (`forecast.predictions`
réduites) : notion statistique **abstraite** pour un commerçant de quartier, peu actionnable.

**Corrections UX** :
- Remplacer « Prévision 7 j » par un indicateur **concret et actionnable** : « Bénéfice du jour »
  (trésorerie) ou « Produits à recommander bientôt » (lien agent réappro).
- Réordonner par priorité métier : **Ventes du jour** en grand, puis **À encaisser (crédits)**,
  **Stock bas** ; reléguer les prévisions dans une page « Analyses ».
- Gros chiffres, peu de cartes (3 max au-dessus de la ligne de flottaison).

### 3.2 Espace admin (`apps/web/app/admin/page.tsx`) — grille de features bavarde
**Constat (code)** : la page affiche **les 8 features** avec ✓/—, barré quand non incluses, plus 3
cartes de plan. Sur mobile, cela fait beaucoup d'éléments « techniques » (clés d'API, webhooks…)
peu parlants pour le persona.

**Corrections UX** :
- Réduire à l'essentiel : **plan courant + usage (boutiques/utilisateurs) + 1 bouton**
  « Changer d'offre ». Masquer la liste exhaustive des features derrière un lien « Voir les détails ».
- Libellés orientés bénéfice (« Vendre sur WhatsApp ») plutôt que techniques (« public_api »).

### 3.3 Formulaire public (`apps/web/app/order/[linkId]/page.tsx`) — réductible à < 10 s
**Constat (code)** : 4 champs (Nom, Téléphone, **Adresse**, Quantité). L'adresse est déjà optionnelle
(`required` absent), mais elle alourdit visuellement ; la quantité par défaut est 1.

**Corrections UX** :
- **2 champs seulement par défaut** : Nom + Téléphone (quantité pré-réglée à 1 avec boutons +/−,
  pas de saisie clavier). Adresse repliée derrière « Ajouter une adresse de livraison ».
- Gros bouton unique **« Commander »** collant en bas (pouce), feedback immédiat.
- Pré-remplir/retenir le téléphone (localStorage) pour les commandes répétées.

---

## Récapitulatif des actions prioritaires

| # | Sévérité | Domaine | Action |
|---|----------|---------|--------|
| 2.2 | 🔴 | Sync/intégrité | Recalculer & valider ventes/mouvements côté serveur dans `sync.push` |
| 1.1 | 🔴 | Vocal | Écran vocal + intents annuler/corriger + relecture TTS |
| 1.3 | 🔴 | Offline | STT on-device ou file audio locale (jamais dépendre du réseau) |
| 1.2 | 🟠 | Vocal/match | Détecter l'ambiguïté et poser une question (pas d'auto-choix) |
| 2.4 | 🟠 | Auth | Throttle dédié `/auth/login` + verrouillage progressif + OTP |
| 2.3 | 🟡 | API keys | Expiration, rotation, scopes, throttle par clé |
| 2.5 | 🟠 | Super Admin | Test de non-régression « zéro montant » + règle d'archi |
| 3.1–3.3 | 🟡 | UX web | Dashboard actionnable, admin épuré, formulaire public 2 champs |

> Bonne nouvelle : le **cloisonnement multi-tenant REST** et la **robustesse des clés d'API** sont
> solides. Le risque le plus sérieux n'est pas une fuite inter-tenant mais l'**intégrité du chemin
> de synchronisation** (2.2), à corriger avant l'ouverture large du canal offline et du micro-crédit.
