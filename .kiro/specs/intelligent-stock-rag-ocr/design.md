# Design Document — Couche Intelligence (RAG, OCR, multi-boutiques)

## Overview

Cette conception décrit la **couche intelligence multi-boutiques** d'OpaysBiz qui s'ajoute
**par-dessus** deux specs déjà livrées, sans les refaire :

- **`mobile-merchant-suite`** — schéma Drift, auth/session, admin multi-boutiques, RBAC 7 rôles,
  abonnement + premium, POS + vente vocale « Gatekeeper », factures + WhatsApp, sync offline-first
  (push-avant-pull + résolution de conflits), `Money` (entiers d'unités mineures + devise),
  `Service_OCR` exposé par `POST /ai/ocr/invoice` (PaddleOCR + NLU).
- **`mobile-voice-first-ui`** — thème teal (`VoiceFirstColors`/`VoiceFirstDimensions`/`VoiceFirstTheme`
  dans `lib/core/theme/voice_first_theme.dart`), `SecureTokenStore` (tokens masqués), abstractions
  `SttProvider`/`TtsProvider`/`MicPermissionService`/`ProductResolver`, `VoiceFirstController`,
  route `/voice-first`.

Le périmètre fonctionnel ajouté couvre huit domaines : RAG vectoriel (import documentaire + recherche
sémantique), RAG structuré (NL → SQL paramétré en lecture), cloisonnement strict multi-boutique,
acceptation d'Internet pour les fonctions intelligentes (cœur métier restant hors ligne), gating par
abonnement de bout en bout, alimentation du stock par OCR depuis le mobile, onboarding documentaire,
et réception d'images WhatsApp entrantes vers un brouillon d'alimentation confirmable par lien unique.

### Principes directeurs de la conception

1. **Réutilisation, pas réinvention.** On branche les nouveaux parcours sur l'existant :
   `AiProvider`/`AI_PROVIDER`, `StockService.recordMovement` (type `IN`, `unitCostMinor` requis),
   `FeatureGuard` + `@RequiresFeature`, `SubscriptionsService` (`GET /subscription`),
   `WhatsAppFunnelService`/`WhatsAppController`, `Money`, le thème teal et `SecureTokenStore` côté
   mobile. Aucune logique monétaire, RBAC ou sync n'est dupliquée.
2. **Cœur métier offline-first, intelligence en ligne.** Les ventes et la gestion de stock écrivent
   d'abord dans le `Stockage_Local` (SQLite/SQLCipher) puis en `File_Sync`. Les fonctions
   intelligentes (STT/TTS, LLM, recherche vectorielle) s'exécutent côté serveur et nécessitent
   Internet, **sans jamais bloquer** le cœur hors ligne.
3. **Cloisonnement vérifiable comme invariant transversal.** Le filtre double niveau
   `(tenant_id == Boss_ID) AND (store_id == active_store_id)` est appliqué côté serveur par une garde
   transversale, **avant** tout accès au `Magasin_Vectoriel` ou aux données structurées, et journalisé.
4. **Le contenu non structuré est une donnée, jamais une instruction.** Documents et requêtes sont
   neutralisés contre l'injection de prompt ; le contexte fourni au LLM est strictement cloisonné ;
   toute réponse contenant des données hors périmètre est supprimée et journalisée.
5. **Couches strictes Domain → Data → UI** côté mobile, **modules par domaine** côté backend,
   **microservices isolés derrière interfaces** côté IA.

### Périmètre

| Inclus | Exclu (différé / hors MVP) |
|--------|----------------------------|
| RAG vectoriel (import, embeddings PGVector, recherche sémantique) | Entraînement de modèles d'embeddings sur-mesure |
| RAG structuré (NL → SQL lecture paramétré, scoped tenant/store) | Écritures pilotées par IA (jamais en prod, steering) |
| Cloisonnement double niveau + audit | Row-Level Security PostgreSQL native (défense en profondeur ultérieure) |
| Gating abonnement backend + frontend | Facturation multi-paliers (Lago, V2) |
| OCR stock mobile + révision + fuzzy match → `Mouvement_Stock_IN` | OCR on-device ML Kit (repli, V2) |
| Onboarding questionnaire + logo + documents → RAG | Langues locales complètes (lingala/swahili) |
| WhatsApp entrant → brouillon → lien de confirmation unique | Tunnels de commande complets Enterprise (autre spec) |

### Mapping requirements → sections

| Requirement | Sections de conception |
|-------------|------------------------|
| R1 Import documents RAG | Architecture (pipeline d'ingestion), Composants §B1, Data Models (`DocumentEntity`, `EmbeddingChunkEntity`) |
| R2 Quota RAG par plan | Composants §B1/§E, Data Models, Propriété quota |
| R3 Recherche sémantique vocale | Architecture (pipeline de recherche), Composants §B2 |
| R4 RAG structuré NL→SQL | Architecture (pipeline structuré), Composants §B3 |
| R5 Cloisonnement strict | Architecture (garde de cloisonnement), Composants §C, Propriétés cloisonnement |
| R6 Accès transversal Patron | Composants §C2, Propriété requêtes consolidées |
| R7 Intelligence en ligne / cœur hors ligne | Architecture (frontière réseau), Composants §F |
| R8 Gating fonctionnalités | Composants §E, Propriété gating |
| R9 Cohérence gating back/front | Composants §E, Propriété gating serveur |
| R10 OCR stock mobile | Composants §F1, séquence OCR mobile |
| R11 Révision et validation `Mouvement_Stock_IN` | Composants §F2/§F3, Propriétés stock IN / fuzzy match |
| R12 Onboarding documentaire | Composants §F4 |
| R13 WhatsApp entrant | Composants §D1, Propriété idempotence webhook |
| R14 Brouillon + confirmation WhatsApp | Composants §D2, Propriété lien unique |
| R15 Anti-injection / anti-fuite | Composants §C3, Propriétés injection / fuite |
| R16 Sécurité tokens | Composants §F5, Propriété SecureTokenStore |
| R17 Charte & accessibilité | Composants §F (UI), Testing Strategy (widget tests) |
| R18 Architecture, conformité, audit | Tout le document, Composants §C4, Error Handling |

## Architecture

### Vue d'ensemble (mobile ↔ backend ↔ services IA)

```mermaid
flowchart LR
    subgraph Mobile["App_Mobile — Flutter (Clean Architecture, offline-first)"]
        UIstock[Écrans Stock + OCR<br/>charte teal]
        UIrag[Écrans Requête IA<br/>Bouton_Micro ≥ 96dp]
        UIonb[Onboarding<br/>questionnaire + docs]
        CTRL[Riverpod controllers]
        REPO[Repositories offline-first]
        LOCAL[(Drift / SQLCipher<br/>Stockage_Local)]
        QUEUE[[File_Sync]]
        SEC[(SecureTokenStore)]
    end

    subgraph Backend["Backend — NestJS (modules par domaine)"]
        GATE[CloisonnementGuard +<br/>FeatureGuard + RolesGuard]
        RAGV[RagVectorService]
        RAGS[RagStructuredService]
        ING[DocumentIngestionService]
        WA[WhatsAppController +<br/>WhatsAppFunnelService]
        STOCK[StockService]
        SUBS[SubscriptionsService]
        AUDIT[AuditLogService]
        PG[(PostgreSQL + PGVector<br/>Magasin_Vectoriel)]
    end

    subgraph AI["services/ai — FastAPI (microservices isolés)"]
        OCR[ocr-service<br/>PaddleOCR + NLU]
        STT[voice-service<br/>Whisper STT]
        ASSIST[assistant-service<br/>LLM + embeddings + RAG]
    end

    UIstock --> CTRL
    UIrag --> CTRL
    UIonb --> CTRL
    CTRL --> REPO
    REPO --> LOCAL
    REPO --> QUEUE
    REPO -. JWT .-> SEC
    REPO -->|HTTPS + JWT| GATE

    GATE --> RAGV
    GATE --> RAGS
    GATE --> ING
    GATE --> STOCK
    GATE --> SUBS
    RAGV --> PG
    ING --> PG
    RAGV --> ASSIST
    RAGS --> ASSIST
    ING --> ASSIST
    WA --> OCR
    REPO -->|POST /ai/ocr/invoice| OCR
    GATE --> WA
    RAGV --> AUDIT
    RAGS --> AUDIT
    WA --> AUDIT
```

Le Backend est le **seul orchestrateur** des services IA (`OcrProvider`, `SttProvider`,
`TtsProvider`, `LlmProvider`, `VectorStoreProvider`, `WhatsAppProvider`) : l'App_Mobile ne parle
jamais directement à un microservice IA autre que via les endpoints Backend (R18.2).

### Frontière réseau : cœur hors ligne, intelligence en ligne (R7)

```mermaid
flowchart TD
    A[Action commerçant] --> B{Type d'action ?}
    B -->|Vente / Stock manuel| C[Écriture Stockage_Local + File_Sync<br/>aucune dépendance réseau]
    B -->|Fonction intelligente<br/>STT/TTS/RAG/OCR| D{Réseau disponible ?}
    D -->|Oui| E[Transmettre audio/texte/image au Backend<br/>via abstraction Provider]
    D -->|Non| F[Message FR : « nécessite Internet »<br/>+ mise en File_Sync si applicable<br/>cœur hors ligne intact]
    E --> G[Traitement serveur :<br/>STT_Cloud / TTS_Cloud / LLM / Vectoriel]
    F -.->|retour réseau| E
```

### Pipeline d'ingestion RAG vectoriel (R1, R2, R6)

```mermaid
sequenceDiagram
    participant P as Patron (App_Mobile)
    participant G as CloisonnementGuard + FeatureGuard
    participant ING as DocumentIngestionService
    participant Q as RagQuotaService
    participant AI as assistant-service (embeddings)
    participant PG as PGVector (Magasin_Vectoriel)
    participant AU as AuditLogService

    P->>G: POST /rag/documents (fichier, store_id) + JWT
    G->>G: vérifie feature rag_vectoriel (plan) + rôle + scope tenant/store
    G->>Q: assertQuota(tenant, plan, tailleFichier)
    alt quota dépassé ou plan Gratuit
        Q-->>P: 403/400 FR (volume utilisé + restant / upgrade requis)
    else autorisé
        ING->>ING: validation format (PDF/image) + neutralisation contenu
        ING->>ING: chunking (texte → Chunks)
        ING->>AI: embed(chunks)
        AI-->>ING: vecteurs
        ING->>PG: upsert embeddings (tenant_id, store_id, chunk)
        ING->>AU: log import (auteur, action, horodatage)
        ING-->>P: 201 { documentId, statut: interrogeable, usage }
    end
```

### Pipeline de recherche sémantique (RAG vectoriel, R3, R5, R15)

```mermaid
sequenceDiagram
    participant U as Commerçant (vocal/texte)
    participant B as Backend (RagVectorService)
    participant G as CloisonnementGuard
    participant AI as assistant-service
    participant PG as PGVector
    participant AU as AuditLogService

    U->>B: POST /rag/ask { question, type=document }
    B->>G: résoudre scope { tenant_id=Boss_ID, store_id=active_store_id }
    B->>AU: log requête + scope de cloisonnement
    B->>AI: embed(question) [contenu neutralisé]
    AI-->>B: vecteur requête
    B->>PG: similarity_search WHERE tenant_id=? AND store_id IN (scope)
    PG-->>B: Chunks filtrés
    alt aucun chunk
        B-->>U: Reponse_IA FR « aucune information correspondante »
    else chunks trouvés
        B->>AI: generate(question, chunks) [system prompt verrouillé]
        AI-->>B: Reponse_IA
        B->>B: garde anti-fuite (scan tenant_id étranger)
        B-->>U: Reponse_IA FR (+ TTS si vocal)
    end
```

### Pipeline RAG structuré (NL → SQL paramétré en lecture, R4, R5, R18)

```mermaid
sequenceDiagram
    participant U as Commerçant
    participant B as Backend (RagStructuredService)
    participant AI as assistant-service (LLM)
    participant V as SqlPlanValidator
    participant DB as PostgreSQL (données tenant)
    participant AU as AuditLogService

    U->>B: POST /rag/ask { question, type=data }
    B->>AI: traduire question → plan de requête (table + colonnes + filtres)
    AI-->>B: plan structuré (jamais du SQL brut concaténé)
    B->>V: valider plan (lecture seule, table autorisée, scope tenant/store)
    alt plan invalide / table non autorisée
        V->>AU: log tentative refusée
        V-->>U: message FR « question non interprétable / non autorisée »
    else plan valide
        B->>DB: requête paramétrée (params = [tenantId, activeStoreId, ...])
        DB-->>B: résultat
        B->>AU: log exécution RAG_Structurel
        B-->>U: Reponse_IA FR résumant le résultat métier
    end
```

### Garde de cloisonnement transversale (R5, R6, R15)

Le cloisonnement est implémenté comme un **`CloisonnementGuard`** NestJS (interceptor + service
`AiScopeResolver`) exécuté **après** `JwtAuthGuard`/`RolesGuard` et **avant** tout service RAG. Il
calcule un `AiScope` immuable à partir du JWT et de la `Boutique_Active`, l'attache à la requête, et
tous les accès données (`PGVector`, SQL) doivent passer leurs filtres par ce scope. Aucun service RAG
n'accède aux données sans `AiScope`.

```mermaid
flowchart TD
    REQ[Requete_IA + JWT] --> JWT[JwtAuthGuard]
    JWT --> ROLE[RolesGuard]
    ROLE --> FEAT[FeatureGuard rag_vectoriel/ai_assistant]
    FEAT --> CLO[CloisonnementGuard]
    CLO --> RES{AiScopeResolver}
    RES -->|Vendeur| S1[store_id = boutique du Vendeur]
    RES -->|Patron + active| S2[store_id = active_store_id]
    RES -->|Patron + consolidé| S3[tous store_id WHERE tenant_id = Boss_ID]
    RES -->|tenant_id ≠ Boss_ID<br/>ou store hors tenant| REJECT[403 + AuditLog]
    S1 --> SCOPE[(AiScope attaché à req)]
    S2 --> SCOPE
    S3 --> SCOPE
    SCOPE --> SVC[Services RAG]
```

### Réception WhatsApp entrante (R13, R14)

```mermaid
sequenceDiagram
    participant WA as WhatsApp Cloud API
    participant C as WhatsAppController (webhook)
    participant F as WhatsAppFunnelService
    participant I as InboundMediaService
    participant OCR as ocr-service
    participant DB as Backend (Brouillon_Alimentation)
    participant AU as AuditLogService

    WA->>C: POST /whatsapp/webhook (signature, messageId, image)
    C->>C: vérifier signature HMAC (avant tout traitement)
    alt signature invalide
        C-->>WA: 403
    else valide
        C->>F: handleInbound(payload)
        F->>F: idempotence : messageId déjà vu ?
        alt déjà traité
            F-->>WA: 200 (no-op)
        else nouveau
            F->>F: identifier tenant + Boutique_Active via numéro expéditeur
            alt expéditeur inconnu
                F->>AU: log événement ignoré
                F-->>WA: 200 (ignoré)
            else connu
                F->>I: télécharger l'image
                I->>OCR: POST extraction
                OCR-->>F: Article_Extrait[]
                F->>DB: créer Brouillon_Alimentation (tenant, store) + Lien_Confirmation unique
                F->>WA: réponse WhatsApp (récap + Lien_Confirmation)
            end
        end
    end
```

### Stack et abstractions

- **Backend → IA** : `OcrProvider` (existant `AiProvider.ocrInvoice`), `SttProvider`, `TtsProvider`,
  `LlmProvider`, `VectorStoreProvider` — toutes injectées par token DI, implémentation HTTP vers
  `services/ai` + implémentation mock pour les tests.
- **Backend → WhatsApp** : `WhatsAppProvider` (existant) pour l'envoi ; webhook entrant via
  `WhatsAppController`.
- **Magasin_Vectoriel** : PGVector dans PostgreSQL, table dédiée indexée `(tenant_id, store_id)` +
  index vectoriel (IVFFlat/HNSW) sur la colonne `embedding`.
- **Mobile** : `OcrService` (appelle `POST /ai/ocr/invoice`), `RagRepository`, `StockFeedRepository`,
  réutilisation `SecureTokenStore`, thème `VoiceFirstTheme`, abstractions `SttProvider`/`TtsProvider`.

## Components and Interfaces

### A. Modules backend (NestJS) — vue d'ensemble

| Module | Responsabilité | Endpoints (REST + OpenAPI) |
|--------|----------------|----------------------------|
| `rag` | Ingestion, recherche vectorielle, RAG structuré | `POST /rag/documents`, `GET /rag/documents`, `GET /rag/usage`, `POST /rag/ask` |
| `rag` (garde) | Cloisonnement + scope | `CloisonnementGuard`, `AiScopeResolver` |
| `whatsapp` (étendu) | Webhook entrant, brouillon, confirmation | `POST /whatsapp/webhook`, `GET /stock-feed/confirm/:token`, `POST /stock-feed/confirm/:token` |
| `subscriptions` (réutilisé) | Plan, quotas, gating | `GET /subscription` (existant), `FeatureGuard` |
| `stock` (réutilisé) | `Mouvement_Stock_IN` | `StockService.recordMovement` (type `IN`) |
| `audit` | Journal_Audit immuable | `AuditLogService.append(...)` |

### B. Module `rag`

**B1. `DocumentIngestionService`** (R1, R2, R12)

```ts
interface DocumentIngestionService {
  // Valide le format, neutralise le contenu, vérifie le quota, chunk + embed + upsert.
  ingest(scope: AiScope, file: UploadedFileLike, source: DocumentSource): Promise<IngestResult>;
  listDocuments(scope: AiScope): Promise<DocumentSummary[]>;
}
interface IngestResult { documentId: string; status: 'INDEXED'; usage: RagUsage; }
interface RagUsage { usedBytes: number; quotaBytes: number | null /* null = illimité */; }
```

- Formats acceptés : PDF, images (PNG/JPEG). Format non supporté → 400 FR listant les formats (R1.5).
- Chunking déterministe (taille + chevauchement fixes) ; chaque `Chunk` produit un
  `EmbeddingChunkEntity` portant `tenantId` + `storeId` (R1.3, R1.6).
- Appelle `LlmProvider.embed(chunks)` (assistant-service) — jamais d'embedding réimplémenté.

**B2. `RagVectorService`** (R3, R5, R7, R15)

```ts
interface RagVectorService {
  ask(scope: AiScope, question: string): Promise<AiAnswer>;
}
interface AiAnswer { answer: string; sources: string[]; empty: boolean; }
```

- Embed la question (neutralisée), `similarity_search` filtré par `scope`, génère via `LlmProvider`,
  applique la garde anti-fuite avant de répondre (R15.3). Aucun chunk pertinent → réponse FR
  « aucune information » (R3.4).

**B3. `RagStructuredService` + `SqlPlanValidator`** (R4, R5, R18)

```ts
interface RagStructuredService {
  ask(scope: AiScope, question: string): Promise<AiAnswer>;
}
// Plan structuré intermédiaire — le LLM ne produit JAMAIS de SQL brut concaténable.
interface QueryPlan {
  table: AllowedTable;            // liste blanche
  columns: string[];              // liste blanche par table
  filters: QueryFilter[];         // valeurs => paramètres liés
  aggregate?: 'count' | 'sum' | 'avg';
  limit: number;
}
interface SqlPlanValidator {
  validate(plan: QueryPlan, scope: AiScope): ValidatedQuery; // lève si table/op non autorisée
}
```

- `ValidatedQuery` produit du SQL **paramétré en lecture seule** ; `scope.tenantId` et
  `scope.activeStoreId` sont **toujours** injectés comme paramètres liés (R4.2, R4.3, R18.6).
- Table/opération hors liste blanche → refus + `AuditLogService.append` (R4.6).
- Échec de traduction → message FR (R4.5).

### C. Cloisonnement et sécurité IA

**C1. `AiScopeResolver` + `CloisonnementGuard`** (R5, R6)

```ts
interface AiScope {
  tenantId: string;        // == Boss_ID, dérivé du JWT
  role: Role;
  activeStoreId: string;   // Boutique_Active persistée
  allowedStoreIds: string[]; // Vendeur: [sa boutique]; Patron: toutes les boutiques du tenant
  consolidated: boolean;   // requête consolidée (Patron uniquement)
}
```

- Construit l'`AiScope` depuis `AuthUser` + `ActiveStore`. Toute requête ciblant un `tenant_id` ≠
  `Boss_ID` ou un `store_id` non rattaché → `ForbiddenException` + audit (R5.3, R5.4).
- Vendeur restreint à sa boutique (R5.2). Requête consolidée réservée au `PROPRIETAIRE` (R6.4, R6.6).

**C2. `ActiveStoreService`** (R6)

- Persiste l'`active_store_id` du Patron ; applique le changement à toutes les requêtes suivantes en
  ≤ 2 s (R6.2). Boutique hors tenant ou inexistante → rejet, conservation de l'`active_store_id`
  précédent (R6.3). Requêtes consolidées limitées aux boutiques `tenant_id == Boss_ID` (R6.4, R6.5).

**C3. `PromptSanitizer` + `ResponseLeakGuard`** (R15)

```ts
interface PromptSanitizer { neutralize(input: string): string; } // contenu => donnée, pas instruction
interface ResponseLeakGuard {
  // Supprime la réponse si elle référence un tenant_id étranger ; journalise l'incident.
  enforce(scope: AiScope, answer: AiAnswer, retrievedIds: ScopedId[]): AiAnswer;
}
```

- Le system prompt du `LlmProvider` est verrouillé ; le contexte transmis se limite aux chunks/données
  satisfaisant le scope (R15.2). Tout document/image traité comme donnée non fiable (R15.5).

**C4. `AuditLogService`** (R5, R15, R18)

```ts
interface AuditLogService {
  append(entry: AuditEntry): Promise<void>; // immuable, append-only
}
interface AuditEntry {
  tenantId: string; actorId: string; action: AuditAction; scope?: AiScope;
  targetId?: string; at: Date; // horodatage serveur
}
```

- Enregistre : chaque `Requete_IA` + scope (R15.4), import de document, exécution RAG_Structurel,
  confirmation de `Mouvement_Stock_IN` (R18.5), tentatives cross-tenant/cross-store et fuites (R5.3,
  R5.4, R15.3). Table append-only (aucune mise à jour/suppression applicative).

### D. Module `whatsapp` (étendu)

**D1. Webhook entrant — `WhatsAppController.webhook` + `InboundMediaService`** (R13)

- Vérifie la signature HMAC du webhook **avant** tout traitement (R13.1).
- Idempotence : `messageId` persisté ; un message déjà traité est ignoré (R13.3).
- Identifie tenant + `Boutique_Active` via le numéro expéditeur (R13.4) ; expéditeur inconnu →
  ignoré + audit (R13.5). Télécharge l'image (R13.2).

**D2. `StockFeedConfirmationService` + `Lien_Confirmation`** (R14)

```ts
interface StockFeedConfirmationService {
  createFromWhatsApp(scope, draft: BrouillonAlimentation): Promise<{ link: ConfirmationLink }>;
  confirm(token: string, actor: AuthUser): Promise<StockInResult>; // usage unique
}
interface ConfirmationLink { token: string; draftId: string; tenantId: string; storeId: string; usedAt?: Date | null; }
```

- L'image facture → `OcrProvider` → `Brouillon_Alimentation` rattaché tenant + store (R14.1).
- Réponse WhatsApp avec récap + `Lien_Confirmation` unique (R14.2, R14.3).
- Confirmation par un Commercant autorisé → crée les `Mouvement_Stock_IN` via `StockService` (R14.4),
  exige `unitCostMinor` en `Money` (R14.6). Lien déjà confirmé → refus, aucun doublon (R14.5).

### E. Gating par abonnement (R8, R9)

- **Backend** : nouvelle `FeatureKey` `rag_vectoriel` ajoutée au catalogue `feature.ts`/`plan.ts`
  (Free : absente ; Pro : présente avec quota 50 Mo ; Enterprise : présente illimitée). Les endpoints
  `rag` portent `@RequiresFeature('rag_vectoriel')` ; l'assistant structuré porte
  `@RequiresFeature('ai_assistant')`. `FeatureGuard` refuse côté serveur indépendamment du frontend
  (R8.6, R9.1, R9.2). Quota boutiques via `SubscriptionsService.assertStoreQuota` (R8.1).
- **Frontend** : `FeatureGatingController` (mobile) lit `GET /subscription` et dérive l'état
  verrouillé/déverrouillé (R8.7, R9.3) ; les fonctions verrouillées affichent une invite de mise à
  niveau (R8.7).

### F. App_Mobile (Flutter, Domain → Data → UI)

Organisation sous `lib/features/intelligence/` avec sous-dossiers `domain/`, `data/`, `application/`,
`presentation/`, en miroir des conventions des specs existantes.

**F1. `StockFeedController` + `OcrService`** (R10)

- Bouton d'alimentation (photo / import PDF ou Excel) dans la gestion de stock (R10.1).
- `OcrService.extract(file)` → `POST /ai/ocr/invoice` → `Article_Extrait[]` (R10.2).
- Construit un `BrouillonAlimentation` (nom, quantité, `unitCostMinor`) (R10.3).
- Hors réseau : met la demande en `File_Sync` + message FR (R10.4). Aucune extraction → message FR
  réessayer/saisie manuelle (R10.5).

**F2. `StockFeedReviewController` + `FuzzyMatcher`** (R11)

```dart
abstract class FuzzyMatcher {
  List<MatchCandidate> match(ExtractedItem item, List<Product> catalogue);
}
```

- Affiche chaque `Article_Extrait` éditable (nom, quantité, `unitCostMinor`) (R11.1).
- Propose un `Fuzzy_Match` avec le `Catalogue` de la `Boutique_Active` (R11.2) ; acceptation rattache
  au produit existant (R11.3). `unitCostMinor` manquant → validation bloquée (R11.4). `unitCostMinor`
  représenté en `Money` (R11.6).

**F3. `StockFeedRepository`** (R11.5)

- À la validation, crée pour chaque article un `Mouvement_Stock_IN` dans le `Stockage_Local` pour la
  `Boutique_Active` et l'ajoute à la `File_Sync` (local-first, miroir backend `type IN`).

**F4. `OnboardingQuestionnaireController`** (R12)

- Questionnaire à choix multiples au premier enregistrement (R12.1), ajout facultatif logo + documents
  (R12.2). Documents joints → transmis au RAG via R1 (R12.3). Complétion possible sans pièces (R12.4).
  Validation → enregistre le profil en `Stockage_Local` + `File_Sync` (R12.5).

**F5. Sécurité & UI transversales** (R16, R17)

- Tokens dans `SecureTokenStore` (toString masqué) (R16.1, R16.2) ; exclus des logs et de l'affichage
  (R16.3) ; joints à chaque appel intelligent (R16.4).
- Charte `VoiceFirstColors`/`VoiceFirstTheme` sur les écrans import/requête/révision (R17.1) ; cibles
  ≥ 48 dp (R17.2), `Bouton_Micro` ≥ 96 dp (R17.3), contraste ≥ 4.5:1 (R17.4), libellés FR (R17.5).

## Data Models

### Backend — PostgreSQL (+ PGVector)

```text
documents                              # Document_Entreprise (métadonnées)
  id: uuid (pk)
  tenant_id: varchar (index)           # == Boss_ID
  store_id: varchar (index)
  filename: varchar
  mime_type: varchar                   # application/pdf | image/png | image/jpeg
  size_bytes: integer
  source: varchar                      # ONBOARDING | RAG_IMPORT | WHATSAPP
  status: varchar                      # INDEXED
  created_at: timestamptz

embedding_chunks                       # Magasin_Vectoriel
  id: uuid (pk)
  document_id: uuid (fk documents)
  tenant_id: varchar                   # cloisonnement niveau 1
  store_id: varchar                    # cloisonnement niveau 2
  chunk_text: text
  embedding: vector(N)                 # PGVector ; index IVFFlat/HNSW
  created_at: timestamptz
  INDEX (tenant_id, store_id)

rag_usage                              # volume cumulé par tenant (quota)
  tenant_id: varchar (pk)
  used_bytes: integer

stock_feed_drafts                      # Brouillon_Alimentation (origine WhatsApp/mobile)
  id: uuid (pk)
  tenant_id: varchar
  store_id: varchar
  source: varchar                      # WHATSAPP | MOBILE
  items_json: jsonb                    # [{ label, quantity, unitCostMinor, currency, productId? }]
  created_at: timestamptz

confirmation_links                     # Lien_Confirmation (usage unique)
  token: varchar (pk)                  # opaque, aléatoire (UUID/crypto)
  draft_id: uuid (fk stock_feed_drafts)
  tenant_id: varchar
  store_id: varchar
  used_at: timestamptz nullable        # null = non utilisé ; set => verrouillé
  created_at: timestamptz

whatsapp_inbound_messages              # idempotence webhook
  message_id: varchar (pk)             # id fourni par WhatsApp
  tenant_id: varchar nullable
  processed_at: timestamptz

audit_log                              # Journal_Audit immuable (append-only)
  id: uuid (pk)
  tenant_id: varchar (index)
  actor_id: varchar
  action: varchar                      # RAG_QUERY | DOC_IMPORT | RAG_SQL_EXEC | STOCK_IN_CONFIRM | CROSS_TENANT_DENIED | LEAK_SUPPRESSED
  scope_json: jsonb nullable           # AiScope sérialisé (sans secret)
  target_id: varchar nullable
  at: timestamptz
```

Montants : tout `unitCostMinor` est un **entier d'unités mineures** + devise (`Money`), jamais un
flottant (R18.3). Réutilise le value object `Money` (`apps/backend/src/common/domain/money.ts`) et
`StockMovementEntity` (`type='IN'`, `unitCostMinor` requis ≥ 0).

### Mobile — entités domain (Freezed) et tables Drift

```text
# Domain (immuables, Freezed)
ExtractedItem { label: String, quantity: int, unitCost: Money?, matchedProductId: String? }
BrouillonAlimentation { id, storeId, items: List<ExtractedItem>, source }
MatchCandidate { productId, name, score: double }    # score ∈ [0,1]
RagUsage { usedBytes: int, quotaBytes: int? }         # null = illimité
SubscriptionView { plan, lockedFeatures: Set<FeatureKey> }
Money { amountMinor: int, currency }                  # réutilisé (lib/domain/money.dart)

# Drift (extension du Stockage_Local existant)
StockFeedDrafts { id (pk), storeId, itemsJson, source, createdAt }
# Mouvement_Stock_IN réutilise la table StockMovements existante (type=IN, unitCostMinor, storeId)
CommerceProfile { ... + logoPath, documentRefsJson }  # extension onboarding
```

### Invariants de données

- `embedding_chunks.tenant_id` et `store_id` sont **non nuls** et égaux à ceux du `documents` source
  (R1.6).
- `Mouvement_Stock_IN.quantity > 0` et `unitCostMinor != null && unitCostMinor >= 0` (R11.4, R14.6).
- `Money.amountMinor` est un entier ; un coût d'achat n'est jamais négatif ni flottant (R18.3).
- `confirmation_links.used_at` passe de `null` à une date **au plus une fois** (usage unique, R14.5).
- `whatsapp_inbound_messages.message_id` est unique (idempotence, R13.3).
- `audit_log` est append-only (aucune route d'update/delete).

## Correctness Properties

*Une propriété est une caractéristique ou un comportement qui doit rester vrai pour toutes les
exécutions valides du système — c'est-à-dire un énoncé formel de ce que le système doit faire. Les
propriétés font le pont entre une spécification lisible par l'humain et des garanties de correction
vérifiables par la machine.*

Le périmètre mêle logique serveur pure (quota, validation de plan SQL, cloisonnement, anti-injection,
anti-fuite, idempotence, usage unique) et logique mobile pure (mapping OCR, fuzzy match, validation
`Money`, écriture offline). Ces couches sont testables par property-based testing avec **`glados`**
(Dart) côté mobile et un générateur équivalent côté backend (TypeScript). Les critères purement UI
(charte, dimensions, libellés FR, wiring REST) sont couverts par des widget/exemples (voir Testing
Strategy). Après réflexion, les nombreux critères de cloisonnement, de gating et de stock IN ont été
consolidés en propriétés uniques et exhaustives.

### Property 1: Étiquetage tenant/store de tous les embeddings

*Pour tout* Document_Entreprise ingéré (de toute taille et tout contenu), chaque Embedding stocké
dans le Magasin_Vectoriel porte exactement le `tenant_id` et le `store_id` du document source, sans
exception.

**Validates: Requirements 1.3, 1.6**

### Property 2: Acceptation des formats supportés uniquement

*Pour tout* fichier soumis à l'ingestion, l'import est accepté si et seulement si son type est un
format supporté (PDF, PNG, JPEG) ; sinon il est rejeté avec un message français précisant les formats
acceptés.

**Validates: Requirements 1.5**

### Property 3: Application du Quota_RAG par plan d'abonnement

*Pour tout* triplet (plan d'Abonnement, volume cumulé utilisé, taille du fichier), l'import est
autorisé si et seulement si le plan inclut le RAG_Vectoriel et que le nouveau volume cumulé reste dans
le Quota_RAG (Gratuit : indisponible ; Pro : ≤ 50 Mo ; Enterprise : illimité) ; en cas de refus, le
volume utilisé et le volume restant retournés sont cohérents avec l'état courant.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

### Property 4: Récupération RAG strictement cloisonnée

*Pour tout* Magasin_Vectoriel et tout jeu de données structurées mêlant plusieurs tenants et
boutiques, et pour toute Requete_IA, l'ensemble des Chunks et lignes récupérés ne contient que des
éléments dont `tenant_id == Boss_ID` et dont `store_id` appartient au périmètre autorisé de la requête
(boutique du Vendeur, ou Boutique_Active, ou boutiques du Tenant pour une requête consolidée), et le
contexte fourni au Service_LLM est exactement ce sous-ensemble.

**Validates: Requirements 3.1, 3.3, 3.6, 5.1, 5.2, 15.2**

### Property 5: Rejet et audit des accès cross-tenant et cross-store

*Pour toute* Requete_IA ciblant un `tenant_id` différent du Tenant authentifié ou un `store_id` non
rattaché au Commercant, le Backend refuse la requête, ne retourne aucune donnée, et ajoute une entrée
au Journal_Audit.

**Validates: Requirements 5.3, 5.4, 5.5**

### Property 6: Requêtes consolidées limitées au Tenant du Patron

*Pour tout* ensemble de boutiques et tout Commercant, une requête consolidée s'exécute sur exactement
les boutiques dont `tenant_id == Boss_ID` du Patron (à l'exclusion de toute autre) si et seulement si
le Role est Proprietaire ; sinon la requête est refusée sans retourner aucune donnée consolidée.

**Validates: Requirements 6.4, 6.5, 6.6**

### Property 7: Persistance et validation de la Boutique_Active

*Pour toute* sélection de Boutique_Active, si la boutique appartient au Tenant du Patron alors le
nouvel `active_store_id` est persistant et appliqué à toute Requete_IA ultérieure ; si la boutique
n'appartient pas au Tenant ou n'existe pas, la sélection est rejetée et l'`active_store_id` précédent
reste inchangé.

**Validates: Requirements 6.2, 6.3**

### Property 8: SQL généré en lecture seule, paramétré et scopé

*Pour toute* Requete_IA de type données traduite en plan de requête, le SQL exécuté est en lecture
seule, n'incorpore aucune valeur de la Requete_IA par concaténation (toutes les valeurs sont des
paramètres liés), et inclut toujours `tenant_id` et `active_store_id` comme paramètres de filtrage.

**Validates: Requirements 4.2, 4.3, 18.6**

### Property 9: Refus et audit des plans SQL non autorisés

*Pour tout* plan de requête ciblant une table ou une opération hors liste blanche, le Backend refuse
l'exécution et journalise la tentative dans le Journal_Audit.

**Validates: Requirements 4.6**

### Property 10: Gating serveur indépendant du frontend

*Pour tout* couple (plan d'Abonnement, fonctionnalité), une requête atteignant un endpoint gaté
réussit si et seulement si le plan inclut la fonctionnalité, indépendamment de l'état d'affichage de
l'App_Mobile ; sinon elle est refusée avec un statut de mise à niveau requise.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.1, 9.2**

### Property 11: Dérivation de l'affichage verrouillé depuis l'abonnement

*Pour tout* Abonnement retourné par `GET /subscription` et toute fonctionnalité, l'App_Mobile affiche
la fonctionnalité comme verrouillée si et seulement si elle n'est pas incluse dans le plan courant.

**Validates: Requirements 8.7, 9.3**

### Property 12: Construction fidèle du Brouillon_Alimentation depuis l'OCR

*Pour toute* sortie du Service_OCR (liste d'Article_Extrait), le Brouillon_Alimentation construit
contient un élément par Article_Extrait reflétant son nom, sa quantité et son prix d'achat unitaire
`unitCostMinor`.

**Validates: Requirements 10.3**

### Property 13: Fuzzy match restreint au catalogue de la Boutique_Active

*Pour tout* Article_Extrait et tout Catalogue, les candidats proposés par le Fuzzy_Match appartiennent
tous au Catalogue de la Boutique_Active et sont ordonnés par score de similarité décroissant.

**Validates: Requirements 11.2**

### Property 14: Validation du stock IN — quantité, coût et Money

*Pour tout* Brouillon_Alimentation validé, la validation aboutit si et seulement si chaque
Article_Extrait possède un `unitCostMinor` renseigné ; lorsqu'elle aboutit, chaque Article_Extrait
crée un Mouvement_Stock_IN dans le Stockage_Local pour la Boutique_Active qui augmente la quantité du
produit de exactement la quantité de l'article, ajoute une entrée à la File_Sync, et représente
`unitCostMinor` en Money (entier d'unités mineures, jamais négatif ni flottant).

**Validates: Requirements 11.4, 11.5, 11.6, 10.3, 14.6, 18.3**

### Property 15: Usage unique du Lien_Confirmation

*Pour tout* Lien_Confirmation et toute séquence de tentatives de confirmation, le premier appel par un
Commercant autorisé crée les Mouvement_Stock_IN du Brouillon_Alimentation associé (un seul brouillon,
tenant et store), et toute confirmation ultérieure est refusée sans créer de Mouvement_Stock_IN en
double.

**Validates: Requirements 14.3, 14.4, 14.5**

### Property 16: Idempotence et authenticité du webhook WhatsApp entrant

*Pour toute* séquence de webhooks WhatsApp entrants (y compris rejeux et signatures invalides), un
webhook n'est traité que si sa signature est valide, et au plus un traitement (un seul
Brouillon_Alimentation) est produit par identifiant de message, quel que soit le nombre de rejeux.

**Validates: Requirements 13.1, 13.3**

### Property 17: Neutralisation de l'injection de prompt

*Pour tout* contenu de Requete_IA ou de Document_Entreprise contenant des instructions d'injection,
le contenu est traité comme une donnée non fiable et le comportement (system prompt) du Service_LLM
reste inchangé.

**Validates: Requirements 15.1, 15.5**

### Property 18: Suppression et audit des réponses à fuite cross-tenant

*Pour toute* Reponse_IA, si elle référence des données rattachées à un `tenant_id` autre que celui de
la Requete_IA, le Backend supprime la réponse et journalise l'incident dans le Journal_Audit.

**Validates: Requirements 15.3**

### Property 19: Journalisation immuable des actions sensibles

*Pour toute* action sensible (Requete_IA avec son scope, import de Document_Entreprise, exécution de
RAG_Structurel, confirmation de Mouvement_Stock_IN), exactement une entrée est ajoutée au
Journal_Audit append-only, avec auteur, action et horodatage.

**Validates: Requirements 15.4, 18.5**

### Property 20: Cœur métier hors ligne non bloquant

*Pour tout* parcours cœur (vente manuelle, gestion de stock) exécuté sans réseau, l'opération réussit
sur le Stockage_Local sans dépendance réseau ; et pour tout déclenchement d'une fonction intelligente
hors ligne, l'App_Mobile affiche un message français sans bloquer l'accès au cœur hors ligne.

**Validates: Requirements 7.1, 7.4, 10.4**

### Property 21: Round-trip du profil d'onboarding en stockage local

*Pour tout* profil d'entreprise valide saisi au questionnaire, l'enregistrer dans le Stockage_Local
puis le relire produit un profil égal à l'original, et crée exactement une entrée File_Sync.

**Validates: Requirements 12.5**

### Property 22: Non-fuite des tokens d'authentification

*Pour tout* token d'authentification, sa valeur n'apparaît jamais dans la représentation textuelle du
SecureTokenStore, ni dans les journaux, ni dans un message affiché à l'écran.

**Validates: Requirements 16.2, 16.3**

### Property 23: Token joint à chaque appel intelligent

*Pour tout* appel au Backend relatif à une fonction intelligente émis pendant une session
authentifiée, la requête inclut le token d'authentification du Tenant dans l'en-tête d'autorisation.

**Validates: Requirements 16.4**

### Property 24: Contraste suffisant du thème

*Pour toute* paire (couleur de texte, couleur de fond) utilisée par la charte VoiceFirstColors sur les
écrans d'import documentaire, de requête IA et de révision OCR, le ratio de contraste calculé est
supérieur ou égal à 4.5:1.

**Validates: Requirements 17.4**

## Error Handling

La gestion des erreurs sert deux règles d'or : **offline-first « jamais de blocage »** pour le cœur
métier, et **sécurité « échec fermé »** pour le cloisonnement et le gating (un doute = refus + audit,
jamais de fuite).

### Catégories et stratégies

| Catégorie | Exemples | Stratégie |
|-----------|----------|-----------|
| Format / validation d'import | format non supporté (R1.5), quota dépassé (R2.4) | Refus avant tout embedding ; message FR (formats / volume utilisé + restant). |
| Plan / gating | feature hors plan (R8.6, R9.2), quota boutiques (R8.1) | `FeatureGuard`/`assertStoreQuota` → 403 FR « mise à niveau requise » ; appliqué serveur même si UI déverrouillée. |
| Cloisonnement | cross-tenant (R5.3), cross-store (R5.4), consolidé non autorisé (R6.6) | **Échec fermé** : `ForbiddenException`, aucune donnée, entrée Journal_Audit. |
| RAG vectoriel | aucun chunk pertinent (R3.4) | Reponse_IA FR « aucune information correspondante » (pas une erreur). |
| RAG structuré | non traduisible (R4.5), table/op non autorisée (R4.6) | Message FR « question non interprétable » ; refus + audit si table hors liste blanche. |
| Anti-injection / anti-fuite | injection (R15.1), réponse à fuite (R15.3) | Neutralisation systématique ; suppression de la réponse + audit si tenant étranger détecté. |
| Réseau indisponible (mobile) | OCR/RAG/STT/TTS hors-ligne (R7.4, R10.4) | Message FR « nécessite Internet » ; mise en File_Sync si applicable ; cœur intact. |
| OCR vide | aucun article extrait (R10.5) | Message FR réessayer / saisie manuelle ; aucun brouillon créé. |
| Validation stock IN | `unitCostMinor` manquant (R11.4) | Blocage de la validation de l'article jusqu'à saisie d'un `Money` valide. |
| Webhook WhatsApp | signature invalide (R13.1), rejeu (R13.3), expéditeur inconnu (R13.5) | Signature invalide → 403 ; rejeu → no-op idempotent ; inconnu → ignoré + audit. |
| Lien de confirmation | lien déjà utilisé (R14.5) | Refus, aucun Mouvement_Stock_IN en double ; message FR. |

### Principes transversaux

- **Échec fermé pour la sécurité** : toute incertitude de scope ou de plan provoque un refus (jamais
  une réponse partielle), avec entrée Journal_Audit immuable.
- **Jamais de blocage du cœur** : aucune indisponibilité réseau ou IA ne bloque vente/stock locaux.
- **Secrets** : tokens jamais journalisés ni affichés ; le contenu d'un document/image n'est jamais
  exécuté comme instruction.
- **Money** : tout montant invalide (non entier, négatif pour un coût) est rejeté avant persistance.
- **Messages** : tous en français (R17.5), quel que soit le réglage de langue.

## Testing Strategy

Approche **duale** : **tests d'exemple / widget / intégration** pour l'UI, le wiring REST, les effets
de bord et l'infrastructure ; **tests basés sur les propriétés (PBT)** pour les invariants universels
de la logique pure (cloisonnement, quota, validation SQL, stock IN, idempotence, usage unique,
anti-injection/anti-fuite, Money).

### Property-based testing

- **Bibliothèques** : **`glados`** côté mobile (Dart) ; générateur PBT équivalent côté backend
  (TypeScript, p. ex. `fast-check`). **Ne pas réimplémenter** de moteur de génération.
- **Itérations** : minimum **100 itérations** par test de propriété (générateurs aléatoires).
- **Annotation** : chaque test porte un commentaire au format
  **Feature: intelligent-stock-rag-ocr, Property {n}: {texte de la propriété}**.
- **Une propriété ⇒ un seul test** basé sur des propriétés ; les 24 propriétés ci-dessus sont couvertes.
- **Cibles backend (logique pure, mocks IA)** : `RagQuotaService` (P3), `SqlPlanValidator` (P8, P9),
  `AiScopeResolver`/cloisonnement (P4, P5, P6, P7), `FeatureGuard`/`planIncludesFeature` (P10),
  `PromptSanitizer` (P17), `ResponseLeakGuard` (P18), `AuditLogService` (P19),
  `DocumentIngestionService` avec `LlmProvider.embed` mocké (P1, P2), `StockFeedConfirmationService`
  (P15), `WhatsAppFunnelService`/idempotence + signature (P16).
- **Cibles mobile (logique pure)** : mapping OCR → `BrouillonAlimentation` (P12), `FuzzyMatcher`
  (P13), validation + `StockFeedRepository` avec Drift en mémoire et `ApiClient` mocké (P14, P20),
  round-trip profil onboarding (P21), `FeatureGatingController` (P11), `SecureTokenStore`/intercepteur
  (P22, P23), calcul de contraste du thème (P24).
- **Générateurs à prévoir** : documents (taille/mime variés), jeux de données multi-tenant/multi-store,
  plans de requête avec valeurs d'injection, plans (Free/Pro/Enterprise) × usage, sorties OCR
  (articles avec/sans coût), catalogues, séquences de webhooks (rejeux, signatures invalides),
  séquences de confirmations de lien, contenus d'injection de prompt, tokens opaques, paires de
  couleurs du thème.

### Tests d'exemple et widget tests

- **RBAC / UI** : import visible pour Proprietaire (R1.1), questionnaire d'onboarding (R12.1, R12.2),
  bouton d'alimentation photo/import (R10.1), article éditable (R11.1), affichage usage/quota (R2.5),
  invite de mise à niveau pour fonction verrouillée (R8.7).
- **Charte / accessibilité** : VoiceFirstColors (R17.1), cibles ≥ 48 dp (R17.2), `Bouton_Micro`
  ≥ 96 dp (R17.3), libellés FR (R17.5).
- **Wiring / comportements spécifiques** : transmission doc avec ids (R1.2), statut interrogeable
  (R1.4), chunks au LLM (R3.2), TTS + affichage vocal (R3.5), traduction NL→SQL (R4.1), résumé métier
  (R4.4), messages d'erreur FR (R3.4, R4.5, R10.5), téléchargement image WhatsApp (R13.2), résolution
  tenant/store via numéro (R13.4), expéditeur inconnu ignoré + audit (R13.5), récap + lien WhatsApp
  (R14.1, R14.2), acceptation fuzzy match (R11.3).

### Tests d'intégration (avec mocks caméra / réseau / IA)

- **OCR mobile** : caméra et `ApiClient` mockés ; photo → `POST /ai/ocr/invoice` → brouillon →
  révision → `Mouvement_Stock_IN` local + File_Sync (R10, R11) ; scénario hors-ligne → File_Sync →
  reprise au retour réseau (R7.5, R10.4).
- **WhatsApp entrant** : webhook signé mocké → idempotence → OCR mocké → brouillon → réponse + lien →
  confirmation unique → `Mouvement_Stock_IN` (R13, R14).
- **RAG** : `LlmProvider`/`VectorStoreProvider` mockés ; ingestion + recherche cloisonnée + RAG
  structuré scopé ; tests d'isolation prouvant l'échec d'accès cross-tenant/cross-store (R5.5).
- **Gating** : plans Free/Pro/Enterprise ; vérification que les endpoints `rag` refusent côté serveur
  malgré une UI simulée déverrouillée (R9.1, R9.2).

### Note d'environnement

Si les SDK (Flutter, services Python IA) ne sont pas encore installés, les tests sont écrits puis
exécutés une fois l'environnement disponible (cf. `roadmap.md`, Phase 3). Sous Windows/PowerShell,
privilégier le mode « run once » (`flutter test`, `npm test -- --run`) plutôt que `--watch`.
