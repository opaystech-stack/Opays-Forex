# Design Document — Suite Commerçant Mobile

## Overview

Cette conception décrit le branchement de l'application Flutter `apps/mobile` sur la logique
métier déjà disponible côté Backend NestJS (`apps/backend`), afin d'exposer les parcours
commerçants : inscription/onboarding, espace admin (boutiques, employés, abonnement, verrou
Assurance), caisse/stock/facturation, et base clients/crédits — le tout sous les trois piliers
non négociables d'OpaysBiz : **offline-first strict**, **IA-first** (OCR/vocal) et
**WhatsApp-natif**, sous le principe de **simplicité radicale**.

### Principes directeurs de la conception

1. **Le Stockage_Local est la source de vérité.** Toute écriture (vente, mouvement de stock,
   client, crédit, remboursement) est d'abord persistée dans SQLite/Drift (chiffré SQLCipher),
   puis mise en File_Sync. Aucun parcours métier ne dépend du réseau, aucun écran
   « connexion requise », aucun chargement réseau bloquant.
2. **Le réseau est opportuniste.** La synchronisation pousse les modifications locales d'abord,
   puis télécharge les mises à jour serveur (`/sync/push` → `/sync/pull`). Les échecs sont
   conservés en file et réessayés.
3. **Le métier critique reste explicite et testé.** Les calculs (décrément de stock, solde de
   crédit, totaux de vente, validation de montants) vivent dans la couche `domain` pure du
   mobile, sans flottants binaires (entiers en plus petite unité), en miroir du Backend.
4. **L'isolation multi-tenant / multi-boutique est systématique.** L'app n'affiche que les
   données du Tenant authentifié et de ses Boutiques ; le RBAC masque/désactive les fonctions
   non autorisées ; le JWT est joint à chaque appel et jamais journalisé.
5. **Réutilisation de l'existant.** On s'appuie sur l'infrastructure déjà échafaudée :
   `ApiClient` (Dio + intercepteur JWT + gzip), `AppDatabase` (Drift), `SyncClient`
   (push/pull/opportuniste), `AppTheme` (charte graphique), Riverpod.

### Périmètre

| Inclus | Exclu (différé / hors MVP) |
|--------|----------------------------|
| Wiring REST des 19 requirements via la couche `data` | Souscription Assurance depuis le mobile (verrou réglementaire) |
| Offline-first (écriture locale + File_Sync) | Facturation d'abonnement multi-paliers (Lago) |
| RBAC à 7 rôles côté UI (masquage/désactivation) | TTS premium serveur (VoxCPM) |
| OCR cold-start (fichier + photo) via `POST /ai/ocr/invoice` | Langues locales complètes (lingala/swahili) |
| Partage WhatsApp (facture, lien commande, relance) | Marketplace B2B, API publique tierce |

## Architecture

### Vue en couches (Clean Architecture mobile)

L'application suit le découpage `presentation → application → domain → data`, déjà amorcé dans
`lib/features/*` et `lib/core/*`.

```mermaid
flowchart TD
    subgraph Presentation["presentation (écrans Flutter)"]
        UI[Écrans + widgets charte OpaysBiz]
    end
    subgraph Application["application (Riverpod)"]
        VM[Providers / Notifiers d'état]
    end
    subgraph Domain["domain (logique pure, miroir backend)"]
        CALC[SaleCalculator / CreditMath / Validators / Money]
        ENT[Entités immuables Freezed]
    end
    subgraph Data["data (repositories offline-first)"]
        REPO[Repositories par domaine]
        DB[(AppDatabase — SQLite/SQLCipher)]
        QUEUE[[PendingSync — File_Sync]]
        SECURE[(flutter_secure_storage — tokens)]
    end
    subgraph CoreNet["core/network + core/sync"]
        API[ApiClient — Dio + JWT + gzip]
        SYNC[SyncClient — push/pull/opportuniste]
    end
    Backend[(Backend NestJS — REST)]

    UI --> VM --> REPO
    REPO --> CALC
    REPO --> ENT
    REPO --> DB
    REPO --> QUEUE
    REPO --> API
    SYNC --> QUEUE
    SYNC --> DB
    API --> SECURE
    API --> Backend
    SYNC --> Backend
```

### Règle de flux d'écriture offline-first

Toute opération métier mutante applique le même patron, illustré ici pour une Vente :

```mermaid
sequenceDiagram
    participant U as Commerçant
    participant VM as Provider (application)
    participant R as Repository (data)
    participant DB as Stockage_Local
    participant Q as File_Sync
    participant S as SyncClient
    participant B as Backend

    U->>VM: Confirmer la vente (vocale/manuelle)
    VM->>R: enregistrerVente(panier)
    R->>R: domain.SaleCalculator (totaux, entiers)
    R->>DB: INSERT Sale + StockMovement (décrément immédiat)
    R->>Q: enqueue(sale), enqueue(stockMovement)
    R-->>VM: Vente confirmée (succès local, sans réseau)
    VM-->>U: Facture / confirmation immédiate
    Note over S,B: Plus tard, à la détection réseau (opportuniste)
    S->>Q: lire les modifications en attente (ordre FIFO)
    S->>B: POST /sync/push {changes}
    B-->>S: results[] (applied|skipped|conflict)
    S->>B: GET /sync/pull?since=lastSyncAt
    B-->>S: mises à jour serveur
    S->>DB: appliquer pull + purger la file poussée
```

### Synchronisation et résolution de conflits

- **Ordre** : `push` (upload modifications locales) **avant** `pull` (download serveur), conforme
  à R17.2 et au steering offline-first.
- **File persistante** : table `PendingSync` (déjà présente), FIFO par `seq`, payload JSON.
- **Conflits** : gérés côté serveur ; le `SyncChangeResult` renvoie `applied | skipped | conflict`
  avec `conflictedFields` et `needsReview`. Stratégies métier (steering) : Ventes = conserver les
  deux ; Crédits = conserver les deux + alerte ; Stock = last-write-wins + alerte ; Produits =
  merge des champs. Les éléments `needsReview` alimentent un indicateur non bloquant.
- **Échec** : une modification non confirmée reste en file et est réessayée à la prochaine
  détection réseau (R17.5) ; en cas de blocage, le parcours échoue silencieusement (R17.6).

### Sécurité et multi-tenant

- Le JWT (access/refresh) est conservé dans `flutter_secure_storage` (avec repli mémoire géré par
  `ApiClient`) et injecté par l'intercepteur Dio sur chaque appel (R18.1).
- Aucun mot de passe ni token n'est journalisé ni affiché (R2.5, R18.5).
- L'isolation tenant/boutique est garantie côté Backend (filtrage par `TenantId`) ; le mobile
  n'affiche que les données reçues pour le Tenant authentifié et filtre par `Boutique_Active`
  (R6.5, R13.5, R18.2).
- Le RBAC est appliqué à l'UI : les fonctions non autorisées pour le Role courant sont masquées ou
  désactivées (R7.5, R18.3) ; un rejet 403 du Backend affiche un message « action non autorisée »
  en français (R18.4).

### Stack et abstractions

- **Réseau** : `ApiClient` (Dio) existant — base URL résolue dynamiquement (`resolveApiBaseUrl`).
- **Persistance** : `AppDatabase` (Drift) — tables existantes `Products`, `Customers`, `Sales`,
  `StockMovements`, `PendingSync`, à étendre (voir Modèles de données).
- **WhatsApp** : abstraction `WhatsAppShareService` côté mobile (deep link `wa.me` / partage natif)
  pour facture, lien de commande et relance — découplée du provider Backend.
- **IA/OCR** : abstraction `OcrService` appelant `POST /ai/ocr/invoice` ; les demandes hors réseau
  sont mises en File_Sync (R5.4).
- **Vocal** : `speech_to_text` (STT) pour la vente vocale, déjà au pubspec.

## Components and Interfaces

Les composants sont organisés par domaine fonctionnel sous `lib/features/<domaine>/`
(`data / domain / presentation`) et s'appuient sur `lib/core/*`.

### 1. Authentification & session (`features/auth`)

- **`AuthRepository`** (data)
  - `register(RegisterInput)` → `POST /auth/register` ; persiste les tokens, ouvre l'Onboarding (R1).
  - `login(phone, password)` → `POST /auth/login` ; persiste les tokens en cas de succès (R2).
  - `hasValidSession()` → vrai si des tokens valides existent dans le Stockage_Securise (R2.4).
  - `logout()` → purge `ApiClient.clear()`.
- **`PhoneValidator`** (domain) : valide le format international à indicatif pays (ex. `+243...`) (R1.2).
- **`SessionController`** (application) : expose l'état d'authentification et la redirection.
- Contraintes : libellés en français (R1.6) ; messages d'échec de connexion ne révèlent pas le champ
  incorrect (R2.3) ; exclusion mot de passe/tokens des logs (R2.5).

### 2. Onboarding & personnalisation (`features/onboarding`)

- **`OnboardingController`** (application) : séquence le Questionnaire_Personnalisation, gère le
  retour à la question précédente (R3.5) et bloque la progression tant que le questionnaire ne
  s'affiche pas correctement (R3.6).
- **`ProfileRepository`** (data) : persiste le `Profil_Commerce` dans le Stockage_Local (R3.2) ;
  applique des valeurs par défaut documentées aux questions facultatives ignorées (R3.4).
- **`ProfileConfigMapper`** (domain) : transforme le `Profil_Commerce` en configuration d'affichage
  des fonctions de l'écran principal (R3.3).

### 3. Cold-start stock / OCR (`features/cold_start`)

- **`OcrService`** (data, abstraction) : `extractFromFile(file)` et `extractFromPhoto(image)` →
  `POST /ai/ocr/invoice` (R4.2, R5.2).
- **`ColdStartController`** (application) : propose import fichier (Excel/PDF) ou photo (R4.1, R5.1) ;
  affiche la liste extraite pour révision (R4.3, R5.3) ; en l'absence de réseau, met la demande
  d'extraction en File_Sync et informe le Commercant (R5.4) puis notifie au retour réseau (R5.5).
- **`CatalogRepository`** (data) : à la confirmation de la liste révisée, insère les produits dans
  le Stockage_Local et crée les entrées File_Sync correspondantes (R4.4).
- Si aucun produit n'est extrait : message français invitant à réessayer/saisir manuellement
  (R4.5) ; l'Onboarding peut se terminer sans amorçage (R5.6).

### 4. Espace Admin — Boutiques (`features/admin/stores`)

- **`StoreSelectorController`** (application) : expose la liste des Boutiques du Tenant et la
  `Boutique_Active` ; bascule instantanée depuis le Stockage_Local sans chargement réseau bloquant
  (R6.2, R6.3) ; auto-sélection si une seule Boutique (R6.6).
- **`ActiveStoreProvider`** (application) : `Boutique_Active` partagée, lue par tous les
  repositories pour filtrer les données ; le nom de la Boutique_Active est affiché en permanence
  (R6.4).
- Restriction d'affichage aux Boutiques du Tenant authentifié (R6.5).

### 5. Espace Admin — Employés (`features/admin/employees`)

- **`EmployeesRepository`** (data) : `list()` → `GET /employees` (R7.1) ; `create(role)` →
  `POST /employees` (R7.2) ; `updateRole(id, role)` → `PATCH /employees/:id` (R7.3).
- **`InvitationService`** (data) : génère un code d'invitation ou un Lien_Commande WhatsApp de
  rattachement (R7.4).
- Visibilité conditionnée au Role Proprietaire ; sinon gestion masquée (R7.5) ; restriction aux
  employés du Tenant (R7.6).

### 6. Espace Admin — Abonnement (`features/admin/subscription`)

- **`SubscriptionRepository`** (data) : `current()` → `GET /subscription` (R8.1) ; `plans()` →
  `GET /subscription/plans` (R8.2) ; `change(plan)` → `POST /subscription/change` (R8.4, R8.5).
- **`PremiumGate`** (domain) : détermine si une fonction est une `Fonction_Premium` verrouillée
  selon le plan courant ; les fonctions verrouillées restent tactiles avec indicateur grisé +
  cadenas (R8.3) et déclenchent l'invite de mise à niveau (R8.4).
- Affichage des limites d'usage atteintes vs quotas du plan (R8.6).

### 7. Espace Admin — Verrou Assurance (`features/admin/insurance`)

- **`InsuranceLockView`** (presentation) : affiche le Module_Assurance grisé + cadenas (R9.1), une
  mention réglementaire française à proximité (R9.2) ; toute activation réaffiche la mention et
  maintient le module non souscriptible (R9.3) ; bloque l'activation si la mention ne peut être
  affichée (R9.4). Aucune soumission de souscription n'est possible depuis le mobile (R9.5).

### 8. Caisse / Vente (`features/pos`, `features/voice_sale`)

- **`SaleCalculator`** (domain, existant `lib/domain/sale_calculator.dart`) : calcul des totaux en
  entiers (sous-unité), miroir Backend.
- **`SalesRepository`** (data) : `record(cart)` — persiste la Vente + StockMovement localement avant
  tout réseau (R10.1), décrémente immédiatement le stock local (R10.2), enfile Vente + mouvement
  dans la File_Sync, y compris stock insuffisant (R10.3) ; attribue la Vente à la Boutique_Active et
  au Tenant (R10.6).
- **`StockService`** (domain) : applique le décrément et signale un stock insuffisant sans bloquer
  l'enregistrement (R10.5).
- **`VoiceSaleController`** (application) : dictée vocale via `speech_to_text` → panier.
- Aucun message « connexion requise » ni chargement bloquant (R10.4).

### 9. Facturation & WhatsApp (`features/invoices`)

- **`InvoiceRepository`** (data) : `pdf(saleId)` → `GET /invoices/:id/pdf` (R11.1) ; en l'absence de
  réseau, met la demande de Facture_PDF en File_Sync et informe (R11.5), notifie au retour réseau
  (R11.6).
- **`InvoiceView`** (presentation) : affiche la Facture_PDF avec son QR_Code (R11.2) et un bouton
  « Partager sur WhatsApp » (R11.3).
- **`WhatsAppShareService`** (data, abstraction) : `shareInvoice`, `shareOrderLink`,
  `shareReminder` (R11.4, R12.2, R16.3).

### 10. Liens de commande (`features/order_links`)

- **`OrderLinkRepository`** (data) : `create(productId)` → `POST /stores/order-links` (R12.1) ;
  `listMine()` → `GET /stores/order-links` (R12.3) ; partage WhatsApp en une action (R12.2) ;
  message d'échec + nouvelle tentative (R12.4) ; restriction à la Boutique_Active du Tenant (R12.5).

### 11. Clients (`features/customers`)

- **`CustomersRepository`** (data) : `create(name, phone, whatsapp)` — persiste localement + File_Sync
  via `POST /customers` (R13.1) ; `list()` depuis le Stockage_Local pour la Boutique_Active (R13.2) ;
  restriction aux Clients du Tenant (R13.5).
- **`WalkInCustomer`** (domain) : `Client_Passage` permettant d'attribuer une Vente sans fiche (R13.3).
- Une fiche sans numéro WhatsApp est conservée mais désactive les actions de Partage_WhatsApp (R13.4).

### 12. Crédits & remboursements (`features/credits`)

- **`CreditsRepository`** (data) : `create(customerId, amount)` — local + File_Sync via `POST /credits`
  (R14.1) ; `list()` → `GET /credits` avec solde restant (R15.1) ; `detail(id)` → `GET /credits/:id`
  (historique des remboursements, R15.2) ; `addPayment(id, amount)` → local + File_Sync via
  `POST /credits/:id/payments` (R15.3).
- **`CreditMath`** (domain) : calcule le solde restant = montant prêté − somme des remboursements
  (R15.4) ; rejette un montant ≤ 0 à la création (R14.3) ; rejette un remboursement dépassant le
  solde restant (R15.5).
- **`ReminderMessageBuilder`** (domain) : génère le message de Relance_WhatsApp en français incluant
  le nom du Client et le solde restant (R16.2).
- Bouton « Relancer sur WhatsApp » affiché si retard (R16.1) ; désactivé si pas de numéro WhatsApp
  (R16.4) ; chaque Credit associé à un Client du Tenant et à la Boutique_Active (R14.2, R14.5).

### 13. Synchronisation (`core/sync`, existant)

- **`SyncClient`** (existant) : `push` puis `pull`, `syncIfOnline` opportuniste (barrière WiFi).
- **`SyncQueueRepository`** (data) : lecture FIFO de `PendingSync`, purge des éléments confirmés,
  conservation/retry des échecs (R17.2, R17.5).
- **`SyncStatusController`** (application) : indicateur de statut non bloquant (R17.3).

### 14. Socle UI / charte (`core/theme`, `core/widgets`, existants)

- **`AppTheme`** (existant) : applique fond `#FFFFFF`/`#F4F6F8` (R19.1), texte bleu marine `#032B5B`
  (R19.2), accents turquoise `#00B4D8` / bleu `#007BFF` (R19.3), coins arrondis 16 px + ombres douces
  (R19.4).
- **Règles transversales** : cibles tactiles ≥ 48 dp (R19.5), contraste ≥ 4.5:1 (R19.6), libellés en
  français quel que soit le réglage de langue, sans bascule de langue (R19.7).

## Data Models

Les modèles mobiles sont immuables (Freezed) côté `domain` et persistés via Drift côté `data`. Les
montants monétaires sont des **entiers en plus petite unité** (`*Minor`) avec devise explicite,
conformément au steering OHADA (jamais de flottant binaire, jamais de montant sans devise).

### Tables Drift (extension de `AppDatabase` existant)

Tables existantes réutilisées : `Products`, `Customers`, `Sales`, `StockMovements`, `PendingSync`.
Extensions nécessaires :

```text
Products
  + storeId: text                 # rattachement Boutique (filtrage multi-boutique)

Customers
  + whatsapp: text nullable       # numéro WhatsApp distinct du téléphone (R13.1, R13.4)
  + storeId: text

Sales
  + storeId: text                 # Boutique_Active (R10.6)
  + saleType: text                # VOICE | MANUAL
  + paymentMethod: text nullable  # espèces | mobile money | ... (OHADA)

StockMovements
  (existant : type IN|OUT|ADJUSTMENT, productId, quantity, saleId)

NOUVELLES TABLES

Stores            # Boutiques du Tenant (miroir local)
  id: text (pk)
  name: text
  tenantId: text
  updatedAt: dateTime

Credits
  id: text (pk)
  customerId: text
  storeId: text
  principalMinor: integer         # montant prêté (> 0)
  currency: text
  createdAt: dateTime
  updatedAt: dateTime

CreditPayments
  id: text (pk)
  creditId: text
  amountMinor: integer            # ≤ solde restant au moment de l'enregistrement
  createdAt: dateTime

CommerceProfile   # Profil_Commerce (R3.2)
  id: text (pk)
  businessType: text
  employeeCountBand: text
  prefsJson: text                 # réponses du questionnaire + valeurs par défaut
  updatedAt: dateTime
```

### Entités domain (Freezed) — principales

```text
Money { amountMinor: int, currency: String }     # déjà présent (lib/domain/money.dart)

CartLine { productId, name, unitPriceMinor, quantity }
SaleDraft { lines: List<CartLine>, customerId?, discountMinor, currency, saleType }
SaleResult { saleId, subtotalMinor, discountMinor, totalMinor, movements: List<StockMovement> }

Credit { id, customerId, storeId, principalMinor, currency, payments: List<CreditPayment> }
CreditPayment { id, amountMinor, createdAt }

Customer { id, name, phone?, whatsapp?, storeId }
SyncChange { entity, id, updatedAt, data }        # déjà présent (core/sync)
SyncChangeResult { id, entity, status, conflictedFields, needsReview }  # déjà présent
```

### Invariants de données

- `Credit.principalMinor > 0` (R14.3).
- `solde_restant(c) = c.principalMinor − Σ payments.amountMinor` et `0 ≤ solde_restant ≤ principalMinor`
  (R15.4, R15.5).
- Toute entité métier porte un `storeId` appartenant à la `Boutique_Active` et un rattachement Tenant
  (R10.6, R12.5, R14.5).
- Chaque écriture mutante produit exactement une entrée `PendingSync` par enregistrement affecté.

## Correctness Properties

*Une propriété est une caractéristique ou un comportement qui doit rester vrai pour toutes les
exécutions valides du système — c'est-à-dire un énoncé formel de ce que le système doit faire. Les
propriétés font le pont entre une spécification lisible par l'humain et des garanties de correction
vérifiables par la machine.*

Ces propriétés ciblent la couche `domain`/`data` du mobile (logique pure et règles offline-first),
testable par property-based testing. Les critères purement UI (charte, présentation, navigation) ou
de simple wiring REST sont couverts par des tests d'exemple/widget (voir Testing Strategy) et ne
figurent pas ici. À la suite de la réflexion sur les propriétés, les nombreux critères d'isolation
multi-tenant, d'écriture offline et de non-divulgation des secrets ont été consolidés en propriétés
uniques et exhaustives.

### Property 1: Validation du format de téléphone international

*Pour tout* texte saisi comme numéro de téléphone, le `PhoneValidator` l'accepte si et seulement si
c'est un numéro international valide à indicatif pays (préfixe `+` suivi d'un indicatif et d'un nombre
de chiffres valide), et le rejette sinon.

**Validates: Requirements 1.2**

### Property 2: Validation des champs obligatoires d'inscription

*Pour tout* formulaire d'inscription auquel il manque au moins un champ obligatoire ou contenant un
champ invalide, l'App_Mobile rejette la soumission avec un message français et n'émet aucun appel à
`POST /auth/register`.

**Validates: Requirements 1.5**

### Property 3: Échec de connexion sans conservation de token ni divulgation

*Pour tout* identifiant rejeté par le Backend, l'App_Mobile ne conserve aucun token, maintient le
Commercant sur l'écran de connexion, et affiche un message d'échec invariant qui ne révèle pas quel
champ est incorrect.

**Validates: Requirements 2.3**

### Property 4: Aucun secret journalisé ni affiché

*Pour toute* opération d'authentification et tout couple (mot de passe, token) généré, ni le mot de
passe ni les tokens n'apparaissent dans les journaux ni dans le texte affiché à l'écran.

**Validates: Requirements 2.5, 18.5**

### Property 5: Round-trip du Profil_Commerce en stockage local

*Pour tout* Profil_Commerce valide, l'enregistrer dans le Stockage_Local puis le relire produit un
profil égal à l'original.

**Validates: Requirements 3.2**

### Property 6: Mapping total du Profil_Commerce vers la configuration d'affichage

*Pour tout* Profil_Commerce enregistré, le `ProfileConfigMapper` produit une configuration
d'affichage valide et complète (fonction totale, sans état indéfini).

**Validates: Requirements 3.3**

### Property 7: Valeurs par défaut documentées pour les questions facultatives

*Pour tout* questionnaire où des questions facultatives sont ignorées, le Profil_Commerce résultant
contient les valeurs par défaut documentées pour ces questions et reste complet.

**Validates: Requirements 3.4**

### Property 8: Écriture locale d'abord puis mise en File_Sync

*Pour toute* opération métier mutante (création de produit(s) lors du cold-start, vente, client,
crédit, remboursement), l'enregistrement est persisté dans le Stockage_Local et réussit sans réseau,
et exactement une entrée File_Sync est créée par enregistrement affecté.

**Validates: Requirements 4.4, 10.1, 13.1, 14.1, 15.3, 17.1**

### Property 9: Décrément immédiat du stock et mouvement enfilé

*Pour toute* vente enregistrée, la quantité en stock local de chaque produit vendu diminue
exactement de la quantité vendue, un mouvement de stock correspondant est créé, et la vente comme le
mouvement sont ajoutés à la File_Sync — y compris lorsque le stock est insuffisant.

**Validates: Requirements 10.2, 10.3**

### Property 10: Attribution à la Boutique_Active et au Tenant

*Pour toute* entité créée (vente, lien de commande, crédit), l'entité porte l'identifiant de la
Boutique_Active courante et le rattachement au Tenant authentifié.

**Validates: Requirements 10.6, 12.5, 14.5**

### Property 11: Isolation multi-tenant et multi-boutique de l'affichage

*Pour tout* jeu de données mêlant plusieurs tenants et plusieurs boutiques, toute liste affichée
(boutiques, employés, clients, ventes, stock, crédits) ne contient que des éléments du Tenant
authentifié et de la Boutique_Active, sans aucune donnée d'un autre tenant ou d'une autre boutique.

**Validates: Requirements 6.3, 6.5, 7.6, 13.2, 13.5, 14.2, 18.2**

### Property 12: Visibilité des fonctions selon le rôle (RBAC)

*Pour tout* couple (Role, fonction), l'App_Mobile rend la fonction visible et active si et seulement
si le Role autorise cette fonction ; sinon elle est masquée ou désactivée.

**Validates: Requirements 7.5, 18.3**

### Property 13: Verrouillage des Fonctions_Premium selon le plan

*Pour tout* couple (plan d'Abonnement, fonction), le `PremiumGate` marque la fonction comme
verrouillée si et seulement si elle n'est pas incluse dans le plan courant ; une fonction verrouillée
reste tactile (déclenche l'invite de mise à niveau).

**Validates: Requirements 8.3**

### Property 14: Aucune soumission de souscription Assurance

*Pour toute* séquence d'interactions sur le Module_Assurance, l'App_Mobile n'émet jamais de requête
de souscription d'assurance.

**Validates: Requirements 9.5**

### Property 15: Absence d'UI réseau bloquante hors-ligne

*Pour tout* parcours métier exécuté sans réseau, l'App_Mobile n'affiche aucun message
« connexion requise » ni écran de chargement réseau bloquant, et le parcours se termine localement.

**Validates: Requirements 10.4, 14.4, 17.4**

### Property 16: Validation du montant de prêt strictement positif

*Pour tout* montant fourni à la création d'un Credit, le Credit est créé si et seulement si le
montant est strictement positif ; sinon aucun Credit n'est créé et un message français est affiché.

**Validates: Requirements 14.3**

### Property 17: Solde de crédit cohérent

*Pour tout* Credit et toute suite de remboursements valides, le solde restant affiché est égal au
montant prêté moins la somme des remboursements, et reste compris entre 0 et le montant prêté.

**Validates: Requirements 15.1, 15.4**

### Property 18: Rejet d'un remboursement supérieur au solde

*Pour tout* Credit et tout remboursement dont le montant dépasse le solde restant, l'App_Mobile
refuse l'enregistrement, laisse le solde inchangé et affiche un message français exigeant un montant
inférieur ou égal au solde.

**Validates: Requirements 15.5**

### Property 19: Conditionnement des actions WhatsApp à la présence du numéro

*Pour tout* Client, les actions de Partage_WhatsApp (partage et relance) sont activées si et seulement
si le Client possède un numéro WhatsApp enregistré ; la fiche Client est conservée dans tous les cas.

**Validates: Requirements 13.4, 16.4**

### Property 20: Contenu du message de relance

*Pour tout* Client en retard et son Credit, le message de Relance_WhatsApp généré est en français et
contient le nom du Client ainsi que le solde restant du Credit.

**Validates: Requirements 16.2**

### Property 21: Token d'authentification sur chaque appel Backend

*Pour tout* appel Backend émis pendant une session authentifiée, la requête inclut le token
d'authentification du Tenant dans l'en-tête d'autorisation.

**Validates: Requirements 18.1**

### Property 22: Ordre push-avant-pull à chaque cycle de synchronisation

*Pour tout* ensemble de modifications en attente, lorsqu'une synchronisation s'exécute, l'envoi des
modifications locales (`/sync/push`) précède le téléchargement des mises à jour serveur
(`/sync/pull`).

**Validates: Requirements 17.2**

### Property 23: Persistance et retry des modifications non confirmées

*Pour toute* modification dont la synchronisation n'est pas confirmée (échec ou conflit), la
modification reste dans la File_Sync et est de nouveau tentée à la prochaine détection réseau.

**Validates: Requirements 17.5**

## Error Handling

La gestion des erreurs sert la règle d'or offline-first : **une erreur ne doit jamais bloquer un
parcours métier ni révéler de secret**.

### Catégories et stratégies

| Catégorie | Exemples | Stratégie |
|-----------|----------|-----------|
| Validation locale | téléphone invalide (R1.2), champ manquant (R1.5), montant ≤ 0 (R14.3), remboursement > solde (R15.5) | Bloquer avant tout appel réseau ; message français précis ; état inchangé. |
| Authentification | identifiants rejetés (R2.3), 403 autorisation (R18.4) | Message français générique (sans divulgation de champ) ; aucun token conservé ; rester sur l'écran. |
| Réseau indisponible | vente/crédit/client hors-ligne (R10.4, R14.4), OCR (R5.4), facture (R11.5) | Écrire en local + File_Sync ; informer sans bloquer ; notifier au retour réseau (R5.5, R11.6). |
| Échec de synchronisation | push refusé, conflit serveur (R17.5, R17.6) | Conserver en file, réessayer ; conflits `needsReview` signalés via indicateur non bloquant ; échec silencieux sans message bloquant. |
| Extraction OCR vide | aucun produit extrait (R4.5) | Message français invitant à réessayer ou saisir manuellement ; onboarding poursuivable (R5.6). |
| Création distante | échec lien de commande (R12.4) | Message français + nouvelle tentative ; aucune perte d'état local. |
| Garde-fou réglementaire | mention Assurance non affichable (R9.4) | Bloquer l'activation tant que la mention n'est pas affichée ; jamais de souscription (R9.5). |
| Garde-fou onboarding | questionnaire non affichable (R3.6) | Bloquer la progression jusqu'à affichage correct. |

### Principes transversaux

- **Stock insuffisant** : avertissement non bloquant ; la vente reste possible (R10.5) et est tout de
  même enregistrée et enfilée (R10.3).
- **Secrets** : les mots de passe et tokens sont exclus de toute journalisation et de tout message
  (R2.5, R18.5) ; les intercepteurs et la couche de log filtrent ces champs.
- **Idempotence** : chaque enregistrement local porte un `id` (UUID) stable réutilisé comme clé de
  sync, évitant les doublons côté Backend lors des retries (cohérent avec l'exigence OHADA
  anti double-paiement).
- **Messages** : tous en français, quel que soit le réglage de langue de l'appareil (R19.7).

## Testing Strategy

Approche duale : **tests d'exemple/widget** pour les comportements spécifiques, le wiring REST et la
charte UI ; **tests basés sur les propriétés** pour les invariants universels de la logique métier.
L'infrastructure de test Flutter existe déjà (`flutter test`, `integration_test/app_test.dart`).

### Property-based testing

- **Bibliothèque** : utiliser une bibliothèque PBT Dart existante — `glados` (ou `fast_check` pour
  Dart le cas échéant). Ne pas réimplémenter de moteur de génération.
- **Itérations** : minimum **100 itérations** par test de propriété.
- **Cible** : les 23 propriétés ci-dessus, couvrant la couche `domain` pure (`PhoneValidator`,
  `SaleCalculator`/`StockService`, `CreditMath`, `PremiumGate`, `ProfileConfigMapper`,
  `ReminderMessageBuilder`) et la couche `data` offline-first (repositories testés avec
  `ApiClient`/`SyncClient` mockés et une `AppDatabase` en mémoire).
- **Étiquetage** : chaque test de propriété référence sa propriété de conception, au format
  **Feature: mobile-merchant-suite, Property {numéro}: {texte de la propriété}**.
- **Un test par propriété** : chaque propriété de correction est implémentée par un unique test PBT.
- **Générateurs** : produire des paniers, états de stock (y compris insuffisants), suites de
  remboursements, jeux de données multi-tenant/multi-boutique, rôles RBAC, couples (plan, fonction),
  numéros de téléphone valides/invalides, et caractères spéciaux/encodage pour couvrir les cas limites
  (R5.4, R10.5, etc.).

### Tests d'exemple et widget

- **Wiring REST** : pour chaque endpoint (`/auth/*`, `/employees`, `/subscription*`,
  `/invoices/:id/pdf`, `/stores/order-links`, `/customers`, `/credits*`, `/ai/ocr/invoice`,
  `/sync/*`), un test mocké vérifie l'appel, le mapping des champs et la branche d'erreur (R1.4, R4.5,
  R5.5, R8.x, R11.x, R12.4, R18.4).
- **Navigation/onboarding** : retour arrière du questionnaire (R3.5), skip cold-start (R5.6),
  auto-sélection mono-boutique (R6.6), gardes d'affichage (R3.6, R9.4).
- **Charte & accessibilité** : tests de tokens du thème (R19.1–R19.4) ; tests widget mesurant les
  cibles tactiles ≥ 48 dp (R19.5) ; calcul du ratio de contraste ≥ 4.5:1 pour chaque paire
  texte/fond du thème (R19.6) ; vérification du français sous plusieurs locales (R19.7).

### Tests d'intégration offline-first

- Étendre `integration_test/app_test.dart` : parcours vente hors-ligne → File_Sync → sync au retour
  réseau ; création de crédit + remboursement hors-ligne ; bascule de Boutique_Active.
- **Performance sync** (steering) : viser un test « 1000 transactions synchronisées < 30 s sur 3G »
  (mock réseau throttlé).
- **Isolation multi-tenant** : test dédié vérifiant qu'une tentative d'accès cross-tenant échoue
  (attendu), en complément de la Property 11.

### Couverture et CI

- Priorité de couverture élevée sur la couche `sync` et chaque scénario de conflit (steering
  offline-first).
- Tout code généré passe la CI (tests, `flutter analyze`, sécurité) avec revue humaine avant merge.
- Mode « run once » privilégié (`flutter test`), pas de `--watch` en agent.
