# Design Document — Réécriture mobile Expo (mobile-expo-rewrite)

## Overview

Cette conception décrit la **réécriture complète de l'application mobile OpaysBiz** depuis
Flutter/Dart vers **React Native sur Expo**. Le périmètre est strictement l'application mobile
(`apps/mobile`) : le backend NestJS, les microservices IA FastAPI et le web Next.js ne sont pas
modifiés. La logique métier reste identique aux trois specs Flutter historiques et intègre le
chantier UX Terrain V2 ainsi que deux nouveaux modules (prix négocié, dépenses & approvisionnement).

Les piliers non négociables guident chaque décision technique :

- **Offline-first strict** — le téléphone est la source de vérité. Toute opération métier est
  écrite **d'abord** dans une base locale chiffrée, dans une transaction atomique avec son entrée
  de file de synchronisation. Jamais de message « connexion requise », jamais d'écran de
  chargement réseau bloquant.
- **IA-first** — saisie vocale (Voice Gatekeeper), OCR de stock, assistant conversationnel à
  barre unique sans sélecteur de source.
- **WhatsApp-natif** — partage de factures via une abstraction `WhatsAppProvider`.
- **Sécurité OWASP** — tokens en stockage sécurisé, base locale chiffrée au repos, requêtes SQL
  paramétrées, RBAC 7 rôles, isolation multi-tenant double niveau (tenant_id ET store_id), TLS 1.3
  pour les échanges réseau.
- **Conformité OHADA** — montants en **unités mineures entières** + code devise ISO 4217 (jamais
  de flottant), calculs restreints à une seule devise, distinction trésorerie / profit.

### Correspondance de pile Flutter → Expo

| Préoccupation | Pile Flutter historique | Équivalent Expo / React Native retenu |
|---------------|-------------------------|----------------------------------------|
| Langage | Dart | TypeScript strict |
| UI / navigation | Flutter widgets + GoRouter | React Native + **Expo Router** (routage par fichiers) |
| Persistance locale | SQLite + **Drift** | **expo-sqlite** + **Drizzle ORM** (requêtes typées paramétrées + migrations) |
| Chiffrement au repos | **SQLCipher** | **SQLCipher** activé via le moteur SQLite (clé dérivée stockée dans `expo-secure-store`) derrière une abstraction `LocalDatabase` |
| Stockage sécurisé tokens | `flutter_secure_storage` | **`expo-secure-store`** (Keystore Android) |
| State management | Riverpod / BLoC + Freezed | **Zustand** (état UI) + repositories + requêtes live Drizzle ; modèles immuables via types `readonly` |
| Détection réseau | connectivity_plus | **`@react-native-community/netinfo`** |
| Sync arrière-plan | WorkManager | **`expo-task-manager`** + **`expo-background-fetch`** + déclencheurs NetInfo |
| TTS | `flutter_tts` | **`expo-speech`** (fr-FR) derrière `TtsProvider` |
| STT / audio | enregistrement + Whisper backend | **`expo-audio`** + `SttProvider` (Whisper backend) + Parseur NLU local |
| OCR capture | image_picker / file_picker | **`expo-image-picker`** + **`expo-document-picker`** + `OcrProvider` |
| Build / OTA | — | **EAS Build** (profils dev + prod) + **EAS Update** (canaux OTA) |
| Tests | flutter_test | **Jest** + **React Native Testing Library** + **fast-check** (PBT) |

### Décisions de conception notables

1. **Chiffrement de la base locale** : `expo-sqlite` n'embarque pas SQLCipher en mode managé
   standard ; on active SQLCipher via un build natif personnalisé (EAS Build / dev client), la
   base étant ouverte avec une clé `PRAGMA key`. La clé de chiffrement (256 bits) est générée au
   premier lancement et conservée dans `expo-secure-store`. L'accès au moteur passe par une
   abstraction `LocalDatabase` afin que le moteur reste interchangeable sans toucher au métier.
2. **Montants monétaires** : représentés par un objet valeur `Money { amountMinor: number;
   currency: string }`. `amountMinor` est un entier (plafond métier 999 999 999 999 < limite des
   entiers sûrs JavaScript ≈ 9 × 10¹⁵), jamais un flottant. Toute arithmétique est restreinte à
   une devise unique.
3. **Local-write-first transactionnel** : opération métier + entrée `File_Sync` écrites dans la
   **même transaction** SQLite. Échec ⇒ rollback complet, aucune donnée partielle.
4. **Isolation multi-tenant par construction** : un `TenantContext { tenantId, storeId }` est
   injecté dans **chaque** lecture/écriture du dépôt ; un garde de requête refuse toute donnée
   dont `tenant_id`/`store_id` ne correspond pas au contexte actif et journalise une tentative
   d'accès cross-tenant.

## Architecture

### Vue en couches (Clean Architecture)

L'application conserve la séparation `presentation / domain / data` héritée du standard projet.

```mermaid
graph TD
  subgraph Presentation["Presentation (Expo Router + React Native)"]
    Screens[Écrans & routes Expo Router]
    Stores[Stores Zustand - état UI]
    VoiceUI[Mode Vocal / Bouton Micro overlay]
  end

  subgraph Domain["Domain (pur, testable, sans I/O)"]
    Money[Money value object]
    PricePolicy[Politique de prix négocié]
    ConflictRules[Règles de résolution de conflit]
    RBAC[Moteur RBAC 7 rôles]
    Gating[Gating d'abonnement]
    Profit[Marge nette OHADA par devise]
    NLU[Parseur NLU local]
    Validation[Validateurs - montants, ISO 4217, bornes]
  end

  subgraph Data["Data (offline-first)"]
    Repos[Repositories par domaine]
    LocalDB[(LocalDatabase - expo-sqlite + SQLCipher / Drizzle)]
    SyncQueue[File_Sync]
    OcrQueue[File_OCR]
    SecureStore[expo-secure-store - tokens + clé DB]
  end

  subgraph Providers["Abstractions d'intégration externe"]
    WA[WhatsAppProvider]
    Stt[SttProvider]
    Tts[TtsProvider]
    Ocr[OcrProvider]
    ApiClient[Client API REST - TLS 1.3]
  end

  subgraph Backend["Backend (non modifié)"]
    NestJS[NestJS REST + OpenAPI]
    Router[Routeur_Semantique RAG]
    AI[FastAPI - OCR / Voice / Assistant]
  end

  Screens --> Stores --> Repos
  VoiceUI --> NLU
  Screens --> Domain
  Repos --> Domain
  Repos --> LocalDB
  Repos --> SyncQueue
  Repos --> OcrQueue
  Repos --> SecureStore
  SyncQueue -->|opportuniste, NetInfo| ApiClient
  OcrQueue --> Ocr
  VoiceUI --> Stt
  VoiceUI --> Tts
  Screens --> WA
  ApiClient --> NestJS
  Ocr --> AI
  Stt --> AI
  Repos -->|requêtes IA sans source| ApiClient --> Router
```

### Flux offline-first (local-write-first)

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant UI as Écran / Voice Gatekeeper
  participant D as Domain (validation + règles)
  participant DB as LocalDatabase (transaction)
  participant Q as File_Sync
  participant S as Moteur de sync
  participant API as Backend NestJS

  U->>UI: Valide une opération (vente, dépense...)
  UI->>D: Valide montants, bornes, ISO 4217, invariants
  alt Validation échoue
    D-->>UI: Rejet + message FR, état conservé
  else Validation OK
    D->>DB: BEGIN TRANSACTION
    DB->>DB: Écrit l'opération + entrée File_Sync
    DB-->>UI: COMMIT (< 1 s) ou ROLLBACK si échec
    Note over S,API: Plus tard, de façon opportuniste
    S->>API: Upload modifs locales (gzip) si réseau + queue non vide
    API-->>S: Confirmation par entrée
    S->>Q: Retire l'entrée confirmée
    S->>API: Download mises à jour serveur
    S->>DB: Applique règles de conflit + réconciliation
  end
```

### Moteur de synchronisation

- **Déclenchement** : changement d'état `NetInfo` (connecté + non restreint au WiFi si l'option
  l'interdit) **et** `File_Sync` non vide ; plus tâche `expo-background-fetch` périodique.
- **Ordre** : upload des modifications locales **avant** download ; les entrées de **ventes** et
  **mouvements de stock** sont traitées **avant** les entrées de **rapports**.
- **Reprise sur erreur** : jusqu'à 5 tentatives avec backoff exponentiel démarrant à 1 s
  (1, 2, 4, 8, 16 s) ; au-delà, l'entrée passe à l'état `error` sans perte de donnée et alerte
  l'utilisateur.
- **Indicateur** : statut non bloquant exposant `{ synced, pending, syncing, error }`.
- **Économie data/batterie (RDC)** : batching + compression gzip, option « sync uniquement sur
  WiFi », pas de polling réseau permanent.
- **Conflits** (appliqués à la réconciliation, voir Domain) :

| Type de donnée | Stratégie |
|----------------|-----------|
| Ventes | Conserver les deux enregistrements distincts |
| Stock (ajustement) | Dernier-écrit-gagne + alerte responsable |
| Fiches produit | Merge des champs modifiés |
| Crédits clients | Conserver les deux + alerte responsable |

### Stratégie de migration Flutter → Expo

La migration est **phasée** et **non destructive** :

1. **Phase A — Archivage (Req. 1)** : consigner dans `apps/mobile/README.md` la référence git
   vérifiable (tag/SHA) du `Code_Flutter_Historique`, le statut d'archive des trois specs
   historiques, puis soit retirer le code Flutter de `apps/mobile`, soit, si la référence git
   n'est pas intégralement vérifiable, le déplacer vers `apps/mobile-flutter-archive`. En cas
   d'échec du retrait/archivage, restaurer l'état antérieur sans suppression partielle et signaler
   la cause. `packages/shared-types` est préservé sans modification.
2. **Phase B — Initialisation Expo (Req. 2)** : projet Expo TypeScript strict, SDK épinglé,
   Expo Router, EAS Build (profils dev + prod), EAS Update (canaux liés aux profils), Jest + RNTL
   + fast-check.
3. **Phase C — Socle offline-first** : `LocalDatabase` chiffrée, repositories, `File_Sync`,
   moteur de sync, `expo-secure-store`, auth/OTP, contexte multi-tenant, RBAC, gating.
4. **Phase D — Fonctionnalités cœur** : POS tactile/vocal, factures + WhatsApp, clients, crédits,
   RAG, OCR de stock.
5. **Phase E — UX Terrain V2 & nouveautés** : charte visuelle unifiée, tableaux de bord
   adaptatifs, prix négocié, dépenses, approvisionnement, Voice Gatekeeper, résilience NLU.

## Components and Interfaces

### Couche Data

```typescript
// Contexte d'isolation injecté dans chaque accès aux données
interface TenantContext {
  readonly tenantId: string;   // == Boss_ID
  readonly storeId: string;    // == active_store_id
}

// Abstraction du moteur de base locale chiffrée (interchangeable)
interface LocalDatabase {
  open(encryptionKey: string): Promise<void>;
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T>; // atomique
  close(): Promise<void>;
}

// Dépôt générique appliquant l'isolation multi-tenant par construction
interface Repository<T extends TenantScoped> {
  // Toutes les requêtes sont paramétrées et filtrées tenant_id AND store_id
  findAll(ctx: TenantContext): Promise<T[]>;
  findById(ctx: TenantContext, id: string): Promise<T | null>;
  // Écrit l'entité ET son entrée File_Sync dans une seule transaction
  save(ctx: TenantContext, entity: T): Promise<void>;
}

// Stockage sécurisé des tokens et de la clé de chiffrement DB
interface SecureTokenStore {
  setTokens(t: AuthTokens): Promise<void>;   // expo-secure-store uniquement
  getTokens(): Promise<AuthTokens | null>;
  clear(): Promise<void>;
  getOrCreateDbKey(): Promise<string>;        // clé 256 bits
}
```

### File de synchronisation

```typescript
type SyncEntityKind = 'sale' | 'stock_movement' | 'supply' | 'expense'
  | 'customer' | 'credit' | 'report';
type SyncStatus = 'pending' | 'syncing' | 'synced' | 'error';

interface SyncQueueEntry {
  readonly localId: string;
  readonly kind: SyncEntityKind;
  readonly payload: string;        // JSON sérialisé de l'opération
  readonly attempts: number;       // 0..5
  readonly status: SyncStatus;
  readonly tenantId: string;
  readonly storeId: string;
  readonly createdAt: number;      // epoch ms
}

interface SyncEngine {
  enqueue(tx: Transaction, entry: SyncQueueEntry): Promise<void>;
  run(ctx: TenantContext): Promise<SyncReport>; // upload avant download, priorisé
  status(): SyncStatus;
}
```

### File OCR

```typescript
type OcrStatus = 'pending' | 'processing' | 'done' | 'failed';

interface OcrQueueEntry {
  readonly localId: string;
  readonly uri: string;            // fichier local capturé/importé
  readonly mime: 'image/jpeg' | 'image/png' | 'application/pdf'
    | 'application/vnd.ms-excel' | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  readonly sizeBytes: number;      // <= 10 Mo
  readonly attempts: number;       // 0..3
  readonly status: OcrStatus;
}

interface OcrProvider {        // abstraction (PaddleOCR backend / ML Kit on-device)
  process(entry: OcrQueueEntry): Promise<OcrResult>;
}
```

### Couche Domain (pure, sans I/O — cœur testable)

```typescript
// Objet valeur monétaire — entiers en unités mineures, jamais de flottant
interface Money {
  readonly amountMinor: number;    // entier 1..999_999_999_999
  readonly currency: string;       // ISO 4217, 3 lettres
}

// Validation transverse
function isValidAmount(n: number): boolean;          // entier, 1..999_999_999_999
function isValidIso4217(code: string): boolean;      // 3 lettres, code connu
function addMoney(a: Money, b: Money): Money;         // throw si devises différentes

// Politique de prix négocié — invariant Prix_Revient <= Prix_Plancher <= Prix_Initial
interface PriceTriplet {
  readonly costMinor: number;      // Prix_Revient (masqué à la vente)
  readonly floorMinor: number;     // Prix_Plancher
  readonly initialMinor: number;   // Prix_Initial
  readonly currency: string;
}
type PriceCheck = 'allowed' | 'blocked_below_floor';
function checkNegotiatedPrice(p: PriceTriplet, enteredMinor: number): PriceCheck;

// Moteur RBAC 7 rôles, refus par défaut
type Role = 'super_admin' | 'owner' | 'manager' | 'cashier'
  | 'stock_keeper' | 'accountant' | 'sales_rep';
function isAuthorized(roles: Role[], fn: AppFunction): boolean; // deny by default

// Gating d'abonnement
type Tier = 'free' | 'pro' | 'enterprise';
function maxStores(tier: Tier): number;              // free=1, pro=5, enterprise=Infinity
function canAddStore(tier: Tier, currentCount: number): boolean;

// Résolution de conflits de sync
function resolveConflict(kind: SyncEntityKind, local: Versioned, remote: Versioned): ConflictResolution;

// Rentabilité OHADA — Marge_Nette par devise
function netMarginByCurrency(sales: Money[], expenses: Money[]): Map<string, Money>;

// Parseur NLU local (fallback) — produit un brouillon, jamais de perte de donnée
function parseLocalNlu(transcript: string): DraftOperation;
```

### Voice Gatekeeper

```typescript
type DraftKind = 'sale' | 'expense';
interface DraftOperation {
  readonly kind: DraftKind | 'unknown';
  readonly fields: Readonly<Record<string, string | number>>;
  readonly missing: readonly string[];   // champs « à compléter »
  readonly rawTranscript: string;         // toujours conservé
  readonly confidence: number;            // 0..1
}

interface VoiceGatekeeper {
  // En mémoire uniquement tant que non validé
  buildDraft(transcript: string, source: 'backend' | 'local_nlu'): DraftOperation;
  // Validation -> écriture locale + File_Sync (transaction)
  commit(ctx: TenantContext, draft: DraftOperation): Promise<void>;
  cancel(): void;                          // purge mémoire, aucune écriture
}
```

### Abstractions d'intégration externe

```typescript
interface WhatsAppProvider { shareInvoice(invoice: Invoice): Promise<ShareResult>; }
interface SttProvider { transcribe(audioUri: string): Promise<{ text: string; latencyMs: number }>; }
interface TtsProvider { speakFr(summary: string): Promise<void>; }       // Module_TTS
interface SemanticQueryClient { ask(ctx: TenantContext, query: string): Promise<RagResult[]>; } // sans paramètre de source
```

### Présentation

- **Expo Router** : unique source de définition des routes (routage par fichiers sous `app/`).
- **Tableau de bord adaptatif** : actions dérivées du `Role` pour le magasin actif ; union sans
  doublon en cas de cumul de rôles ; suppression des graphiques financiers pour `Role_Vendeur`.
- **Charte visuelle** : tous les styles dérivés de la source unique `Design_Tokens`
  (`packages/design-system/tokens.ts`), aucune valeur codée en dur ; token de repli si absent.
- **Mode Vocal** : panneau/overlay dérivant ses styles des mêmes tokens, sans seconde feuille de
  style ; `Bouton_Micro` ≥ 96 dp, cibles tactiles ≥ 48 dp, espacement ≥ 8 dp.

## Data Models

Toutes les tables portent `tenant_id` et `store_id` (sauf entités globales explicites) et sont
indexées sur `(tenant_id, store_id)`. Tous les montants sont des **entiers en unités mineures** +
`currency` ISO 4217. Toutes les requêtes sont **paramétrées** (Drizzle).

```typescript
interface TenantScoped { readonly tenantId: string; readonly storeId: string; }
interface Versioned { readonly updatedAt: number; readonly version: number; }

interface Store extends TenantScoped { id: string; name: string; }

interface Employee extends TenantScoped {
  id: string; name: string;
  rolesByStore: Record<string, Role>;     // un rôle par magasin
}

interface Product extends TenantScoped, Versioned {
  id: string; name: string;
  costMinor: number;     // Prix_Revient (masqué à la vente)
  floorMinor: number;    // Prix_Plancher
  initialMinor: number;  // Prix_Initial
  currency: string;
  stockQty: number;      // stock local du magasin actif
}

interface Sale extends TenantScoped, Versioned {
  id: string; createdAt: number;
  lines: SaleLine[];
  totalMinor: number; currency: string;
}
interface SaleLine {
  productId: string; qty: number;
  unitPriceMinor: number;             // >= floor, ou autorisé par dérogation
  negotiationStatus: 'none' | 'pending_authorization' | 'authorized' | 'refused';
}

interface StockMovement extends TenantScoped, Versioned {
  id: string; productId: string; delta: number; reason: string; createdAt: number;
}

interface Supply extends TenantScoped, Versioned {   // Approvisionnement
  id: string; productId: string; qty: number;        // 1..999_999
  unitCostMinor: number;                              // 1..99_999_999_999
  currency: string;
  origin: { type: 'import'; importCountry: string } | { type: 'local'; supplier: string };
}

interface ExpenseCategory extends TenantScoped { id: string; label: string; }
interface Expense extends TenantScoped, Versioned {
  id: string; amountMinor: number; currency: string;
  categoryId: string;                  // défaut « Non catégorisé »
  source: 'voice' | 'ocr' | 'form'; createdAt: number;
}

interface Customer extends TenantScoped, Versioned {
  id: string; name: string;            // non vide, <= 100 caractères
}
interface Credit extends TenantScoped, Versioned {
  id: string; customerId: string;
  kind: 'credit' | 'repayment';
  amountMinor: number; currency: string; createdAt: number;
}

interface PriceAuthorizationRequest extends TenantScoped {
  id: string; saleLineRef: string; requestedPriceMinor: number;
  status: 'pending' | 'granted' | 'refused';
}

interface SubscriptionState extends TenantScoped {
  tier: Tier; updatedAt: number; expiresAt: number | null;
}

interface Invoice {
  saleId: string; createdAt: number; merchantOrStore: string;
  lines: { name: string; qty: number; unitPriceMinor: number }[];
  totalMinor: number; currency: string;
}

interface AuditLogEntry extends TenantScoped {
  id: string; userId: string; fn: string; storeId: string; at: number;
  outcome: 'denied_rbac' | 'cross_tenant_attempt';
}
```

### Schéma relationnel (vue d'ensemble)

```mermaid
erDiagram
  STORE ||--o{ PRODUCT : contient
  STORE ||--o{ SALE : enregistre
  STORE ||--o{ EXPENSE : enregistre
  STORE ||--o{ SUPPLY : enregistre
  STORE ||--o{ CUSTOMER : possede
  SALE ||--|{ SALE_LINE : compose
  SALE ||--|| INVOICE : genere
  PRODUCT ||--o{ STOCK_MOVEMENT : ajuste
  PRODUCT ||--o{ SALE_LINE : reference
  CUSTOMER ||--o{ CREDIT : doit
  EXPENSE }o--|| EXPENSE_CATEGORY : classe
  SALE_LINE ||--o| PRICE_AUTH_REQUEST : declenche
  SALE ||--o{ SYNC_QUEUE : alimente
  PRODUCT ||--o{ OCR_QUEUE : alimente
```

## Correctness Properties

*Une propriété est une caractéristique ou un comportement qui doit rester vrai pour toutes les
exécutions valides du système — un énoncé formel de ce que le logiciel doit faire. Les propriétés
servent de pont entre les spécifications lisibles par l'humain et des garanties de correction
vérifiables par la machine.*

Les propriétés ci-dessous sont issues de l'analyse de testabilité (prework) des critères
d'acceptation. Les critères purement infrastructure/config (initialisation Expo, EAS, i18n,
chiffrement au repos, benchmarks de performance) sont couverts par des tests smoke/intégration et
ne figurent pas comme propriétés. Les propriétés redondantes ont été consolidées.

### Property 1: Round-trip de persistance locale

*Pour toute* entité métier valide (vente, dépense, approvisionnement, client, crédit, produit),
son écriture dans `LocalDatabase` puis sa relecture renvoie une entité équivalente, y compris
après redémarrage simulé.

**Validates: Requirements 3.1**

### Property 2: Atomicité opération + entrée File_Sync

*Pour toute* opération métier validée, après la transaction, soit l'opération **et** son entrée
`File_Sync` sont toutes deux persistées, soit aucune des deux ne l'est (en cas d'échec, rollback
complet sans donnée partielle).

**Validates: Requirements 3.4, 3.5, 14.5, 14.8**

### Property 3: Aucune dépendance réseau bloquante hors ligne

*Pour toute* opération métier exécutée avec le réseau désactivé, l'opération aboutit à une
écriture locale sans qu'aucun message « connexion requise » ni écran de chargement réseau
bloquant ne soit émis.

**Validates: Requirements 3.6, 10.7, 12.1, 13.5, 17.5, 20.3**

### Property 4: Écriture locale avant toute tentative réseau

*Pour toute* opération métier validée, aucune tentative d'appel réseau n'a lieu avant la
confirmation (commit) de l'écriture locale.

**Validates: Requirements 3.3**

### Property 5: Sérialisation paramétrée sans concaténation

*Pour toute* entité persistée, la sérialisation puis désérialisation de son payload `File_Sync`
(JSON) produit une valeur équivalente (round-trip de sérialisation).

**Validates: Requirements 3.1, 4.1**

### Property 6: Ordre upload avant download

*Pour tout* état de file `File_Sync` non vide avec réseau autorisé (non restreint au WiFi), la
phase d'upload des modifications locales précède strictement la phase de download des mises à jour
serveur.

**Validates: Requirements 4.1**

### Property 7: Retrait des entrées confirmées

*Pour tout* ensemble d'entrées `File_Sync` avec des résultats de confirmation arbitraires, à
l'issue de la session de synchronisation, exactement les entrées confirmées par le backend sont
retirées de la file, les autres étant conservées.

**Validates: Requirements 4.2**

### Property 8: Échéancier de reprise exponentiel borné

*Pour tout* indice de tentative n dans 1..5, le délai de reprise calculé suit l'échéancier
exponentiel démarrant à 1 s (délai = 2^(n-1) s) ; aucune 6ᵉ tentative n'est planifiée et, après la
5ᵉ tentative en échec, l'entrée passe à l'état `error` sans perte de payload.

**Validates: Requirements 4.3, 4.4**

### Property 9: Priorité ventes/stock sur rapports

*Pour toute* file `File_Sync`, toutes les entrées de type `sale` et `stock_movement` sont traitées
avant toute entrée de type `report`.

**Validates: Requirements 4.9**

### Property 10: Conflit de ventes — conserver les deux

*Pour tout* couple de ventes concurrentes synchronisées, la résolution produit deux
enregistrements distincts (aucun écrasement).

**Validates: Requirements 4.6**

### Property 11: Conflit de crédits — conserver les deux + alerte

*Pour tout* couple de crédits clients concurrents (y compris sur la même fiche), la résolution
conserve les deux crédits sans écrasement et émet une alerte au responsable identifiant la fiche.

**Validates: Requirements 4.7, 21.6**

### Property 12: Conflit de stock — dernier-écrit-gagne + alerte

*Pour tout* couple d'ajustements de stock concurrents, le résultat est la valeur de l'ajustement à
l'horodatage le plus récent et une alerte est émise au responsable.

**Validates: Requirements 4.8**

### Property 13: Isolation du stockage des tokens

*Pour toute* authentification réussie, les tokens d'accès et de rafraîchissement sont écrits et
lus **exclusivement** via `expo-secure-store`, sans qu'aucun autre mécanisme de persistance ne
soit sollicité.

**Validates: Requirements 5.1, 5.2**

### Property 14: Masquage des tokens (redaction)

*Pour tout* token et tout objet le contenant, sa conversion en chaîne (toString/JSON), tout
message affiché et toute entrée de journal contiennent un marqueur de masquage et **aucun**
caractère de la valeur réelle du token.

**Validates: Requirements 5.3, 5.4**

### Property 15: Décision d'accès OTP

*Pour tout* code OTP saisi, temps écoulé et compteur de tentatives, l'accès est accordé **si et
seulement si** le code est correct, à 6 chiffres, l'âge ≤ 5 minutes, et le nombre de tentatives
consécutives ≤ 5 ; sinon l'accès est refusé et aucun token n'est conservé dans le Stockage_Securise.

**Validates: Requirements 5.5, 5.6**

### Property 16: Validation d'onboarding

*Pour toute* saisie d'onboarding, l'onboarding aboutit **si et seulement si** tous les champs
obligatoires (≤ 3) sont présents et valides ; sinon il est refusé, les données déjà saisies sont
conservées, et un message en français nomme le(s) champ(s) fautif(s).

**Validates: Requirements 6.3**

### Property 17: Isolation multi-tenant double niveau

*Pour tout* jeu de données (incluant des lignes d'autres tenants/magasins) et tout
`TenantContext` actif, l'ensemble des éléments retournés par une lecture/requête ne contient que
des éléments dont `tenant_id` == contexte.tenantId **ET** `store_id` == contexte.storeId. Cela
s'applique aussi aux résultats IA.

**Validates: Requirements 7.1, 7.3, 16.7**

### Property 18: Rejet d'accès cross-tenant + audit

*Pour toute* opération ciblant un `tenant_id` ou `store_id` différent du contexte actif,
l'opération est rejetée, aucune donnée n'est modifiée, et une entrée d'audit (utilisateur,
fonction, magasin, horodatage) est enregistrée.

**Validates: Requirements 7.4, 8.4**

### Property 19: Validité de l'ensemble des rôles RBAC

*Pour toute* chaîne de caractères, elle est reconnue comme rôle **si et seulement si** elle
appartient exactement à l'ensemble des 7 rôles { super_admin, owner, manager, cashier,
stock_keeper, accountant, sales_rep }.

**Validates: Requirements 8.1**

### Property 20: Autorisation RBAC par refus par défaut

*Pour tout* ensemble de rôles (du magasin actif, évalué y compris hors ligne depuis les données
locales) et toute fonction, l'exécution est autorisée **si et seulement si** au moins un rôle
accorde explicitement l'accès à cette fonction ; tout autre cas est refusé par défaut.

**Validates: Requirements 8.2, 8.3, 8.5, 19.6**

### Property 21: Validation de fiche employé

*Pour toute* saisie de création d'employé, la création aboutit **si et seulement si** tous les
champs obligatoires sont présents ; sinon elle est rejetée, les données saisies conservées, et un
message en français nomme le champ manquant.

**Validates: Requirements 8.8**

### Property 22: Limites de magasins par palier (gating)

*Pour tout* palier { Free, Pro, Enterprise } et tout nombre courant de magasins, `canAddStore`
renvoie vrai **si et seulement si** le nombre courant est strictement inférieur à la limite du
palier (Free = 1, Pro = 5, Enterprise = ∞).

**Validates: Requirements 7.5, 9.1, 9.3**

### Property 23: Gating des fonctionnalités par palier

*Pour toute* fonctionnalité et tout palier d'abonnement, l'accès est bloqué **si et seulement si**
la fonctionnalité n'est pas incluse dans le palier ; en cas de blocage, l'état est conservé
inchangé et une invite de mise à niveau en français indiquant le palier requis est présentée.

**Validates: Requirements 9.2**

### Property 24: Palier par défaut Free

*Pour tout* état d'abonnement local absent ou expiré, le palier effectif évalué est Free.

**Validates: Requirements 9.5**

### Property 25: Validation montant + devise (unités mineures, ISO 4217)

*Pour tout* montant et code devise saisis pour une vente, une dépense, un crédit ou un
remboursement, l'opération est acceptée **si et seulement si** le montant est un entier compris
entre 1 et 999 999 999 999 (jamais un flottant) **et** le code devise est un code ISO 4217 valide
à 3 lettres ; sinon elle est rejetée sans persistance, les données saisies sont conservées, et un
message indique la nature de l'erreur.

**Validates: Requirements 10.4, 10.5, 12.2, 12.3, 12.4, 21.4**

### Property 26: Variation de stock par opération

*Pour toute* vente de quantité q d'un article, le stock local de cet article pour le magasin actif
diminue d'exactement q ; *pour tout* approvisionnement valide de quantité q, le stock augmente
d'exactement q (variation signée exacte, atomique avec l'entrée `File_Sync`).

**Validates: Requirements 10.6, 13.5**

### Property 27: Vente malgré stock insuffisant + alerte

*Pour toute* vente dont la quantité dépasse le stock local disponible, la vente est néanmoins
enregistrée localement et une alerte de stock est émise au responsable.

**Validates: Requirements 10.9**

### Property 28: Invariant du triplet de prix

*Pour tout* article, l'enregistrement de ses prix est accepté **si et seulement si**
Prix_Revient ≤ Prix_Plancher ≤ Prix_Initial (en unités mineures entières) ; sinon il est rejeté.

**Validates: Requirements 11.1**

### Property 29: Masquage du Prix_Revient à la vente

*Pour tout* article, le rendu d'un écran de vente ne contient jamais la valeur de son Prix_Revient.

**Validates: Requirements 11.2**

### Property 30: Prix de vente par défaut

*Pour tout* article ajouté à une vente sans prix négocié, le prix unitaire appliqué est égal au
Prix_Initial de l'article.

**Validates: Requirements 11.3**

### Property 31: Contrôle du prix négocié vs Prix_Plancher

*Pour tout* article et tout prix saisi, `checkNegotiatedPrice` renvoie `blocked_below_floor` **si
et seulement si** le prix saisi est strictement inférieur au Prix_Plancher ; sinon il renvoie
`allowed` (validation autorisée sans Demande_Autorisation_Reduction).

**Validates: Requirements 11.4, 11.5**

### Property 32: Transition d'autorisation de réduction

*Pour toute* ligne de vente bloquée sous le Prix_Plancher, une Demande_Autorisation_Reduction
**accordée** autorise la validation au prix négocié inférieur au plancher, tandis qu'une demande
**refusée** maintient le blocage, conserve le prix saisi et indique le refus.

**Validates: Requirements 11.7, 11.8**

### Property 33: Isolation d'une ligne en attente d'autorisation

*Pour toute* vente comportant une ligne en attente d'autorisation (y compris hors ligne) et
d'autres lignes valides, la ligne en attente reste bloquée tandis que les autres lignes peuvent
être enregistrées localement et validées indépendamment.

**Validates: Requirements 11.9**

### Property 34: Catégorie unique de dépense

*Pour toute* dépense enregistrée, elle est associée à exactement une catégorie ; lorsqu'aucune
catégorie n'est sélectionnée, la catégorie par défaut « Non catégorisé » est appliquée.

**Validates: Requirements 12.7**

### Property 35: Origine d'approvisionnement mutuellement exclusive

*Pour toute* saisie d'approvisionnement, elle est acceptée **si et seulement si** exactement un des
deux champs Pays_Import / Fournisseur est renseigné (ou-exclusif) ; tout autre cas est rejeté sans
modification de stock ni entrée `File_Sync`.

**Validates: Requirements 13.1, 13.2, 13.3, 13.6**

### Property 36: Bornes de quantité et de coût d'approvisionnement

*Pour toute* saisie d'approvisionnement, elle est acceptée **si et seulement si** la quantité est
un entier dans 1..999 999 **et** le coût unitaire un entier en unités mineures dans
1..99 999 999 999 ; sinon elle est rejetée sans modification de stock ni entrée `File_Sync`.

**Validates: Requirements 13.4, 13.6**

### Property 37: Typage du brouillon Voice Gatekeeper

*Pour toute* commande vocale reconnue comme vente, le Voice_Gatekeeper produit un Brouillon_Vente ;
*pour toute* commande reconnue comme dépense, il produit un Brouillon_Depense.

**Validates: Requirements 14.1, 14.2, 14.3**

### Property 38: Brouillon non validé en mémoire seulement

*Pour tout* brouillon non encore validé, il n'existe aucune écriture dans `LocalDatabase` ni
aucune entrée `File_Sync` qui lui corresponde.

**Validates: Requirements 14.4**

### Property 39: Annulation sans trace

*Pour tout* brouillon annulé, il ne subsiste aucune écriture locale ni entrée `File_Sync`.

**Validates: Requirements 14.6**

### Property 40: Contenu du récapitulatif TTS

*Pour tout* brouillon, le récapitulatif énoncé par le Module_TTS contient le type d'opération, le
montant, et l'article/quantité (vente) ou la catégorie (dépense).

**Validates: Requirements 14.9**

### Property 41: Repli automatique vers le NLU local

*Pour tout* traitement vocal où la latence réseau mesurée dépasse 2 secondes **ou** où aucun
réseau n'est disponible, le Parseur_NLU_Local est utilisé sans message « connexion requise » ni
interruption de la saisie en cours.

**Validates: Requirements 15.1, 15.2**

### Property 42: NLU local sans perte de donnée

*Pour toute* transcription, le Parseur_NLU_Local produit un brouillon conservant la transcription
brute ; les champs non extraits sont marqués « à compléter » et aucune donnée n'est perdue.

**Validates: Requirements 15.4**

### Property 43: Suggestions de correction sous le seuil de confiance

*Pour tout* champ dont la confiance de reconnaissance est inférieure au seuil (par défaut 0,7), le
système propose entre 1 et 5 suggestions de correction, classées par proximité décroissante.

**Validates: Requirements 15.5**

### Property 44: Correction d'un champ unique

*Pour tout* brouillon et toute correction ciblant un champ, seul ce champ est modifié, les autres
champs restant inchangés.

**Validates: Requirements 15.6**

### Property 45: Requête IA sans paramètre de source

*Pour toute* requête IA soumise, le payload transmis au backend ne contient aucun champ de
sélection de source (la source est déléguée au Routeur_Semantique).

**Validates: Requirements 16.3**

### Property 46: Liste de résultats IA unifiée

*Pour tout* mélange de résultats RAG_Structure et RAG_Vectoriel, la liste rendue est unique et
continue, sans séparateur ni libellé de source.

**Validates: Requirements 16.4**

### Property 47: Validation format/taille de fichier OCR

*Pour tout* fichier soumis, une entrée est ajoutée à la File_OCR **si et seulement si** son type
est JPEG, PNG, PDF ou Excel **et** sa taille ≤ 10 Mo ; sinon la soumission est rejetée avec
message d'erreur et aucune entrée n'est ajoutée.

**Validates: Requirements 17.3, 17.4**

### Property 48: Persistance et restauration de la File_OCR

*Pour tout* ensemble d'entrées File_OCR non confirmées, elles sont conservées jusqu'à confirmation
de leur traitement et toutes restaurées après redémarrage simulé.

**Validates: Requirements 17.6, 17.7**

### Property 49: Politique de reprise OCR

*Pour toute* entrée File_OCR dont le traitement échoue, jusqu'à 3 nouvelles tentatives sont
planifiées, espacées d'au moins 30 secondes chacune ; après 3 échecs l'entrée est marquée en échec
et conservée sans suppression.

**Validates: Requirements 17.8, 17.9**

### Property 50: Appartenance à la palette de la charte

*Pour tout* écran rendu, toutes les couleurs appliquées appartiennent à la palette des
Design_Tokens (Teal/Blanc/Navy), sans couleur hors charte.

**Validates: Requirements 18.1**

### Property 51: Résolution de token avec repli

*Pour toute* clé de Design_Token (y compris une clé absente), le résolveur renvoie un token défini
(token de repli par défaut si absent), journalise l'anomalie dans ce cas, et ne bloque jamais
l'écran.

**Validates: Requirements 18.3**

### Property 52: Ratios de contraste

*Pour tout* couple (texte, arrière-plan) issu des Design_Tokens, le ratio de contraste est ≥ 4.5:1
pour le texte normal et ≥ 3:1 pour le texte de grande taille et les composants d'interface.

**Validates: Requirements 18.4, 18.5**

### Property 53: Dimensions des cibles tactiles

*Pour tout* élément interactif, sa Cible_Tactile déclarée mesure au moins 48 dp × 48 dp avec un
espacement ≥ 8 dp entre cibles adjacentes ; le Bouton_Micro mesure au moins 96 dp × 96 dp.

**Validates: Requirements 18.6, 18.7**

### Property 54: Dérivation des actions du tableau de bord adaptatif

*Pour toute* combinaison de rôles pour le magasin actif, les actions présentées sont l'union
dédupliquée des actions autorisées par ces rôles ; pour le Role_Vendeur seul, l'ensemble est
exactement { POS, dépense du jour, stock local, micro IA } sans graphique financier global ; si le
Role_Vendeur fait partie d'un cumul, la suppression des graphiques financiers reste appliquée.

**Validates: Requirements 19.1, 19.8**

### Property 55: Complétude de la facture générée

*Pour toute* vente confirmée disposant des données minimales, la facture générée contient
l'identifiant unique de la vente, la date et l'heure, l'identité du commerçant/magasin, chaque
ligne avec quantité et prix unitaire, et le montant total ; si une donnée minimale manque, aucune
facture (même partielle) n'est générée et un message nomme les données manquantes.

**Validates: Requirements 20.1, 20.4**

### Property 56: Validation du nom de client

*Pour toute* chaîne de nom, la fiche client est acceptée **si et seulement si** le nom est non vide
et de longueur ≤ 100 caractères ; sinon elle est rejetée, les données saisies conservées, et un
message indique le champ invalide.

**Validates: Requirements 21.1, 21.2**

### Property 57: Validation crédit / remboursement avec solde

*Pour toute* opération de crédit ou de remboursement, elle est acceptée **si et seulement si** le
montant est un entier valide en unités mineures (1..999 999 999 999), le code devise est ISO 4217
valide, **et** (l'opération n'est pas un remboursement **ou** le montant ≤ solde dû) ; sinon ni le
solde ni la File_Sync ne sont modifiés et un message indique la cause du rejet.

**Validates: Requirements 21.5**

### Property 58: Marge nette par devise (OHADA)

*Pour tout* ensemble de ventes et de dépenses, `netMarginByCurrency` calcule, pour chaque devise
présente, la différence entre la somme des ventes et la somme des dépenses de cette même devise,
sans jamais additionner des montants de devises différentes, et indexe chaque résultat par son
code ISO 4217.

**Validates: Requirements 22.1, 22.2, 22.4**

### Property 59: Rejet de l'addition inter-devises

*Pour tout* couple de montants `Money` de devises différentes, `addMoney` rejette l'opération
(erreur), conserve les sources inchangées et signale qu'une addition inter-devises n'est pas
autorisée ; pour deux montants de même devise, l'addition réussit et reste en unités mineures
entières.

**Validates: Requirements 22.5**

## Error Handling

La gestion d'erreur respecte le principe offline-first : un échec ne bloque jamais le commerçant et
ne provoque jamais de perte de donnée.

| Domaine | Condition d'erreur | Comportement |
|---------|--------------------|--------------|
| Écriture locale | Échec d'écriture SQLite | Rollback complet de la transaction (opération + entrée `File_Sync`), données existantes préservées, échec signalé (Prop. 2) |
| Stockage sécurisé | Échec lecture/écriture token | Refus de l'accès authentifié, message d'erreur d'accès au stockage sécurisé, **aucune** valeur de token exposée (Req. 5.7) |
| OTP | Code incorrect/expiré, > 5 tentatives | Accès refusé, aucun token conservé, message d'échec de vérification OTP (Prop. 15) |
| Synchronisation | Échec d'envoi d'une entrée | Conservation de l'entrée, jusqu'à 5 tentatives backoff exponentiel ; au-delà état `error` + alerte (Prop. 8) |
| Sync | Conflit de données | Application des règles métier par type (Prop. 10/11/12) |
| Isolation | Accès cross-tenant/store | Rejet, aucune mutation, entrée d'audit (Prop. 18) |
| RBAC | Fonction non autorisée | Refus, aucune action, état conservé, message FR, entrée d'audit (Prop. 20, 18) |
| Gating | Fonction/magasin hors palier | Blocage, état conservé, invite de mise à niveau FR (Prop. 22, 23) |
| Validation montants | Montant non entier/hors bornes, devise non ISO 4217 | Rejet sans persistance, données conservées, message FR (Prop. 25, 57) |
| Prix négocié | Prix < Prix_Plancher | Blocage de la ligne + bouton Demande_Autorisation_Reduction ; autres lignes non affectées (Prop. 31, 33) |
| Approvisionnement | Origine ambiguë/absente, bornes dépassées | Rejet, aucune modif de stock ni `File_Sync` (Prop. 35, 36) |
| Voice Gatekeeper | Intention non reconnue / champ manquant | Aucun brouillon persistable, aucune écriture, invite à répéter (Req. 14.7) |
| NLU | Latence > 2 s / pas de réseau | Repli automatique sur le Parseur_NLU_Local, sans message « connexion requise » (Prop. 41) |
| OCR | Format/taille invalide | Rejet, message, aucune entrée File_OCR (Prop. 47) |
| OCR | Échec de traitement | Conservation + jusqu'à 3 reprises ≥ 30 s ; puis état échec + notification (Prop. 49) |
| Facture | Données minimales manquantes | Blocage de génération, message nommant les données manquantes, aucune facture partielle (Prop. 55) |
| WhatsApp | Partage échoué / app absente | Message d'échec, facture conservée localement (Req. 20.5) |
| RAG | Routeur indisponible/timeout | Message d'erreur, requête conservée, nouvelle tentative sans ressaisie (Req. 16.6) |
| Charte | Token absent | Token de repli + journalisation, écran jamais bloqué (Prop. 51) |

**Messages** : 100 % en français (Req. 6.6). **Aucun secret** (token, clé) n'apparaît jamais dans
un message ou un log (Prop. 14).

## Testing Strategy

### Approche duale

- **Tests unitaires (exemples & cas limites)** : scénarios concrets, points d'intégration,
  conditions d'erreur précises (échec stockage sécurisé, partage WhatsApp échoué, OTP expiré,
  fichier OCR hors format, etc.).
- **Tests basés sur les propriétés (PBT)** : vérifient les propriétés universelles ci-dessus sur un
  large espace d'entrées générées.

### Property-Based Testing

- **Bibliothèque** : **fast-check** (Req. 2.10). Ne pas réimplémenter de moteur PBT.
- **Itérations** : minimum **100 itérations** par test de propriété.
- **Traçabilité** : chaque test de propriété référence sa propriété de conception via un
  commentaire au format :
  `// Feature: mobile-expo-rewrite, Property {numéro}: {texte de la propriété}`
- **Implémentation** : **une seule** test de propriété par propriété de conception (Property 1 à 59).
- **Cible** : la couche `domain` (pure, sans I/O) est testée directement par PBT ; la couche `data`
  (repositories, sync, files) est testée par PBT avec un `LocalDatabase` en mémoire et des
  providers réseau **mockés** (NetInfo, client API, WhatsApp/STT/OCR) afin de garder un coût faible
  et de tester la logique indépendamment de l'I/O réelle.
- **Générateurs clés** :
  - `Money` : montants entiers (dont 0, négatifs, > 999 999 999 999, flottants pour les cas de
    rejet) et codes devise (ISO 4217 valides et invalides, casse, longueur ≠ 3).
  - Chaînes Unicode (noms, transcriptions) incluant chaînes vides, > 100 caractères, espaces.
  - Jeux de données multi-tenant mélangeant lignes du contexte actif et lignes étrangères.
  - Files `File_Sync`/`File_OCR` de taille variable avec statuts/échecs arbitraires.
  - Combinaisons de rôles (0 à plusieurs) et de fonctions ; paliers d'abonnement.
  - Triplets de prix couvrant l'invariant et ses violations.

### Tests d'intégration & smoke (hors PBT)

- **Initialisation Expo (Req. 2)** : SDK épinglé, Expo Router unique source de routes, compilation
  TS stricte sans erreur (et échec de build sur erreur de type injectée), profils EAS Build dev +
  prod produisant un artefact Android, canaux EAS Update liés aux profils, présence Jest/RNTL,
  réutilisation de `packages/shared-types` sans copie locale, code de sortie suite de tests
  (0 succès / ≠ 0 échec).
- **Chiffrement au repos (Req. 3.2)** : ouverture du fichier DB sans clé ⇒ contenu non lisible en
  clair (1-2 exemples).
- **SQL paramétré (Req. 3.7)** : lint/contrôle statique interdisant toute concaténation de valeurs
  dans le SQL ; repositories en liaison par paramètres uniquement.
- **Performance/RDC (Req. 4.10)** : benchmark d'intégration — 1000 transactions en attente
  synchronisées en < 30 s sur réseau 3G simulé (réseau bridé).
- **Budgets de temps** (Req. 6.1, 7.2, 9.2, 9.4, 16.5, 20.1, 10.3, 12.1, 13.5, 17.4) : tests
  d'exemple mesurant les seuils (< 3 s, ≤ 1000 ms, < 2 s, < 500 ms, < 10 s, < 1 s, < 2 s).
- **i18n (Req. 6.6)** : contrôle de complétude des libellés français, absence de chaînes en dur.
- **Migration (Req. 1)** : tests d'exemple — `apps/mobile/README.md` consigne la référence git et
  le statut d'archive des trois specs ; `packages/shared-types` inchangé ; en cas d'échec simulé du
  retrait/archivage, l'état antérieur est restauré sans suppression partielle.
- **Charte/styles (Req. 18.2, 18.8)** : lint interdisant les valeurs de style codées en dur ;
  vérification que le Mode_Vocal dérive des mêmes tokens.
- **Flux UI/exemples** : POS tactile (10.1), barre/micro unique IA (16.1, 16.2), capture/import OCR
  (17.1, 17.2), sections trésorerie/profit (22.3), tableaux de bord par rôle (19.2-19.5, 19.7),
  enrichissement Base_Connaissances (6.4, 6.5, 16.8), réconciliation d'abonnement (9.6).

### Couverture & CI

- Couverture élevée exigée sur la couche sync et chaque scénario de conflit (steering
  offline-first).
- Tests d'isolation multi-tenant : toute tentative d'accès cross-tenant échoue (steering sécurité).
- La suite s'exécute en mode « run once » (Req. 2.8, 2.9) et conditionne la CI ; tout code généré
  passe la même CI/CD (lint, tests, sécurité) avec revue humaine avant merge.
