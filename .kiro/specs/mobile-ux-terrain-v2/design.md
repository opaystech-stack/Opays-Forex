# Design Document — Chantier UX Terrain V2

## Overview

Ce document décrit la conception technique du **chantier UX terrain V2** d'OpaysBiz : une refonte
d'expérience mobile orientée usage réel des commerçants en RDC, ajoutée **par-dessus** trois specs
déjà livrées, **sans aucune régression** :

- **`mobile-merchant-suite`** — schéma Drift (`AppDatabase`, `schemaVersion: 3`), `Money`
  (entiers d'unités mineures + devise), offline-first (`SyncClient` push→pull, `PendingSync`),
  RBAC 7 rôles (`RbacGate`/`MerchantRole`/`AppFeature`), isolation (`TenantScope`),
  abonnement/gating, POS, factures + WhatsApp, clients, crédits.
- **`mobile-voice-first-ui`** — couche présentation voice-first (`VoiceFirstController`,
  `confirmation_sheet.dart`, `voice_mic_button.dart`), Flux_Gatekeeper voix → brouillon →
  confirmation → commit local-first, abstractions `SttProvider`/`TtsProvider`/`MicPermissionService`,
  `SaleDraftBuilder`, `TranscriptParser`, `IntentRecognizer` (`voice_intent.dart`),
  `SecureTokenStore` (tokens masqués), thème `VoiceFirstColors`/`VoiceFirstTheme`.
- **`intelligent-stock-rag-ocr`** — RAG vectoriel (PGVector) et structuré (NL→SQL paramétré),
  `CloisonnementGuard` + `AiScope` + `SqlPlanValidator` côté Backend, `OcrService` mobile
  (`POST /ai/ocr/invoice`), gating par abonnement (`FeatureGuard`), `AuditLogService`.

Le périmètre couvre **six chantiers**, tous soumis aux piliers non négociables (offline-first
strict, IA-first, WhatsApp-natif, mobile-first Android, français d'abord, conformité OHADA) et au
principe de **simplicité radicale** :

1. **Module Dépenses** (nouveau) — entité `Depense` persistée localement (Drift/SQLite chiffré) +
   File_Sync, trois modes de saisie (vocal via Flux_Gatekeeper, OCR d'un Recu, formulaire tactile),
   intégration à la rentabilité (marge nette Ventes − Dépenses) et au RAG_Structurel.
2. **Tableaux de bord adaptatifs par Role** — un `Tableau_Bord_Adaptatif` par Role
   (Caissier/Commercial, Magasinier, Comptable, Proprietaire/Super Admin), fonctions secondaires
   reléguées dans le `Menu_Plus`, RBAC et gating d'abonnement préservés.
3. **Simplification IA & onboarding express** — `Barre_Recherche_Unique` + micro unique (plus de
   sélecteur de source), `Routeur_Semantique` Backend décidant seul de la source RAG,
   `Onboarding_Express` 30 s, enrichissement RAG déplacé dans l'`Espace_Base_Connaissances` optionnel.
4. **Unification de la charte visuelle** — fusion des chartes Navy (`AppColors`) et Teal
   (`VoiceFirstColors`) en une `Charte_Unifiee` premium, source unique `Tokens_Design`, `Mode_Vocal`
   traité comme un **état visuel** (overlay sombre) et non une seconde feuille de style.
5. **Résilience terrain (bruit & réseau)** — `Repli_Local` automatique sur le `Parser_NLU_Local`
   (réutilisant `IntentRecognizer`/`SaleDraftBuilder`) en cas d'absence réseau ou de dépassement du
   `Seuil_Latence` (2 s), garantie qu'une commande vocale aboutit toujours à un brouillon local,
   `Correction_STT` rapide par champ.
6. **Résolution de dette technique** — persistance de la `File_OCR` dans Drift/SQLite, branchement
   réel d'`image_picker` (photo) et `file_picker` (PDF/Excel) en remplacement des coutures de test.

### Principes directeurs de la conception

1. **Réutilisation, pas réinvention.** On branche les nouveaux parcours sur l'existant : `Money`,
   `TenantScope`, `RbacGate`, `SyncClient`/`PendingSync`, `SaleDraftBuilder`/`IntentRecognizer`,
   `confirmation_sheet.dart`, `OcrService`, `CloisonnementGuard`/`AiScope`/`SqlPlanValidator`,
   `FeatureGuard`, `AuditLogService`. Aucune logique monétaire, RBAC, sync ou cloisonnement n'est
   dupliquée.
2. **Le Stockage_Local est la source de vérité.** Toute `Depense` est persistée d'abord en
   SQLite/Drift puis enfilée en File_Sync. Aucun parcours métier ne dépend du réseau, aucun écran
   « connexion requise », aucun chargement réseau bloquant.
3. **L'intelligence est en ligne, le cœur reste hors ligne.** STT/LLM/OCR/RAG s'exécutent côté
   serveur, mais ne bloquent jamais l'enregistrement local. Le `Repli_Local` garantit un brouillon
   même sans réseau.
4. **Cloisonnement vérifiable comme invariant transversal.** Le filtre double niveau
   `(tenant_id == Boss_ID) AND (store_id == active_store_id)` s'applique à toute opération sur les
   `Depense`, côté mobile (`TenantScope`) **et** côté Backend (`CloisonnementGuard`).
5. **Montants en entiers, jamais en flottant.** Tout montant est un `Money` (`amountMinor: int` +
   `currency`). La marge nette est calculée en arithmétique entière, par devise, conformément à OHADA.

### Périmètre

| Inclus | Exclu (différé / hors MVP) |
|--------|----------------------------|
| Module_Depenses (3 modes de saisie) offline-first + File_Sync | Catégories de dépense personnalisées par le commerçant |
| Marge nette / bénéfice net consolidé (entiers, par devise) | Comptabilité OHADA complète (grand livre, bilan) |
| Tableaux de bord adaptatifs par Role + Menu_Plus | Nouveaux rôles RBAC (les 7 existants suffisent) |
| Barre_Recherche_Unique + Routeur_Semantique Backend | Réentraînement du modèle de routage sémantique |
| Onboarding_Express 30 s + Espace_Base_Connaissances | Conversion de devise inter-devises (taux de change) |
| Charte_Unifiee + Tokens_Design uniques + Mode_Vocal overlay | Refonte des parcours fonctionnels existants |
| Repli_Local + Seuil_Latence + Correction_STT | NLU serveur avancé hors `IntentRecognizer` existant |
| File_OCR persistante (Drift) + image_picker/file_picker réels | OCR on-device (ML Kit) en repli hors ligne |

### Mapping requirements → sections de conception

| Requirement | Sections |
|-------------|----------|
| R1 Entité Dépense + persistance locale | Architecture (flux d'écriture), Composants §A, Data Models (`Depense`, table `Expenses`), Propriétés 1–4 |
| R2 Saisie vocale Gatekeeper | Architecture (séquence vocale dépense), Composants §A2, Propriété 5 |
| R3 Pré-remplissage OCR reçu | Architecture (séquence OCR + File_OCR), Composants §A3/§G1, Propriétés 6, 13 |
| R4 Formulaire tactile | Composants §A4, Testing Strategy (widget), Propriété 3 |
| R5 Rentabilité + RAG structuré dépenses | Composants §B, Propriétés 7–9 |
| R6–R9 Tableaux de bord adaptatifs | Composants §C, Data Models (`DashboardLayout`), Propriétés 10–12 |
| R10 Menu_Plus + RBAC + gating | Composants §C, Propriétés 11–12 |
| R11 Barre_Recherche_Unique | Composants §D1, Testing Strategy (widget) |
| R12 Routeur_Semantique | Composants §D2, Propriétés 14–15 |
| R13 Onboarding_Express | Composants §D3, Propriété 16 |
| R14 Espace_Base_Connaissances | Composants §D4, Testing Strategy (widget) |
| R15 Charte_Unifiee | Composants §E, Propriété 17 |
| R16 Source unique de tokens | Composants §E, Propriétés 17–18 |
| R17 Mode_Vocal état visuel | Composants §E, Propriété 17 |
| R18 Timeout + Repli_Local | Architecture (séquence repli), Composants §F1, Propriétés 19–20 |
| R19 Correction_STT par champ | Composants §F2, Propriété 21 |
| R20 File_OCR persistante Drift | Composants §G1, Data Models (table `OcrQueue`), Propriétés 13, 22 |
| R21 image_picker / file_picker réels | Composants §G2, Testing Strategy (intégration) |

## Architecture

L'App_Mobile suit la Clean Architecture en **quatre couches**
(`data / domain / application / presentation`), conformément au glossaire de la spec et aux
conventions existantes. Le Module_Depenses est isolé sous `lib/features/expenses/`, en miroir des
features existantes (`voice_sale`, `intelligence`, `pos`).

### Vue d'ensemble (mobile ↔ backend ↔ services IA)

```mermaid
flowchart LR
    subgraph Mobile["App_Mobile — Flutter (offline-first)"]
        DASH[Tableau_Bord_Adaptatif<br/>par Role]
        EXP[Module_Depenses<br/>vocal / OCR / tactile]
        ASSIST[Assistant<br/>Barre_Recherche_Unique]
        CTRL[Riverpod controllers]
        DOM[Domain pur<br/>ExpenseValidator, DashboardComposer,<br/>NetMargin, Parser_NLU_Local]
        REPO[Repositories offline-first]
        LOCAL[(Drift / SQLCipher<br/>Stockage_Local)]
        QSYNC[[File_Sync]]
        QOCR[[File_OCR persistante]]
        TOK[(Tokens_Design uniques)]
        SEC[(SecureTokenStore)]
    end

    subgraph Backend["Backend — NestJS"]
        GATE[CloisonnementGuard +<br/>FeatureGuard + RolesGuard]
        EXPS[ExpensesService]
        PROF[ProfitabilityService<br/>marge nette entière]
        ROUT[Routeur_Semantique]
        RAGS[RagStructuredService +<br/>SqlPlanValidator]
        RAGV[RagVectorService]
        AUDIT[AuditLogService]
        PG[(PostgreSQL + PGVector)]
    end

    subgraph AI["services/ai — FastAPI"]
        OCR[ocr-service]
        STT[voice-service]
        LLM[assistant-service]
    end

    DASH --> CTRL
    EXP --> CTRL
    ASSIST --> CTRL
    CTRL --> DOM
    CTRL --> REPO
    REPO --> LOCAL
    REPO --> QSYNC
    REPO --> QOCR
    REPO -. JWT .-> SEC
    DASH -. lit .-> TOK
    EXP -. lit .-> TOK
    REPO -->|HTTPS + JWT| GATE
    GATE --> EXPS
    GATE --> PROF
    GATE --> ROUT
    ROUT --> RAGS
    ROUT --> RAGV
    EXPS --> PG
    PROF --> PG
    RAGS --> PG
    RAGV --> PG
    REPO -->|POST /ai/ocr/invoice| OCR
    ROUT --> LLM
    EXPS --> AUDIT
    PROF --> AUDIT
```

### Flux d'écriture offline-first d'une Depense (R1)

Toute saisie de Depense — quel que soit le mode (vocal, OCR, tactile) — converge vers le même
patron local-first, identique au flux Vente de `mobile-merchant-suite` :

```mermaid
sequenceDiagram
    participant U as Commerçant
    participant C as ExpenseController
    participant V as ExpenseValidator (domain pur)
    participant R as ExpenseRepository
    participant DB as Stockage_Local (Drift)
    participant Q as File_Sync
    participant S as SyncClient
    participant B as Backend

    U->>C: confirme le Brouillon_Depense
    C->>V: validate(montant, devise, catégorie, description)
    alt invalide (R1.7/1.8/1.9)
        V-->>C: erreur (champ + message FR)
        C-->>U: message FR, valeurs conservées, rien persisté
    else valide
        C->>R: save(depense, scope=TenantScope)
        R->>DB: INSERT Expense (id, tenantId, storeId, amountMinor,<br/>currency, category, description, createdAt UTC) (< 1 s)
        alt échec écriture locale (R1.10)
            DB-->>R: erreur
            R-->>C: échec ; AUCUN enqueue File_Sync
            C-->>U: message FR « échec enregistrement local »
        else succès
            R->>Q: enqueue(expense)  %% exactement une fois (R1.3)
            R-->>C: Depense confirmée (succès local, sans réseau)
            C-->>U: confirmation immédiate
            Note over S,B: Plus tard, opportuniste à la détection réseau
            S->>Q: lire FIFO
            S->>B: POST /sync/push { expenses }
        end
    end
```

### Saisie vocale d'une Depense via le Flux_Gatekeeper (R2)

Le flux réutilise intégralement le Flux_Gatekeeper de `mobile-voice-first-ui` (voix → brouillon →
Popup_Confirmation → commit). Seule la **construction du brouillon** est spécialisée par un
`ExpenseDraftBuilder` (analogue au `SaleDraftBuilder`).

```mermaid
sequenceDiagram
    participant U as Commerçant
    participant C as ExpenseVoiceController
    participant S as SttProvider
    participant DB as ExpenseDraftBuilder (domain pur)
    participant Sheet as ConfirmationSheet (réutilisée)

    U->>C: déclenche la saisie vocale d'une dépense
    C->>S: listen(locale=fr-FR, pauseFor=2s)
    S-->>C: transcription finale (« j'ai payé 5 dollars de transport »)
    C->>DB: build(transcript)
    DB-->>C: Brouillon_Depense (montant, devise, catégorie?, description)
    C->>Sheet: afficher récap (catégorie « à compléter » si absente, R2.8)
    U->>Sheet: confirmer (tactile ou vocal explicite, R2.4)
    Sheet->>C: confirm()
    C->>C: persister selon flux R1
```

### Pré-remplissage OCR d'un Recu et persistance de la File_OCR (R3, R20)

```mermaid
sequenceDiagram
    participant U as Commerçant
    participant C as ExpenseOcrController
    participant Pick as image_picker (réel, R21)
    participant Q as File_OCR (Drift, persistante)
    participant O as OcrService
    participant B as Backend (Service_OCR)
    participant Sheet as ConfirmationSheet

    U->>C: photographier un Recu
    C->>Pick: pickImage()
    Pick-->>C: image réelle
    alt image > 10 Mo ou format ≠ JPEG/PNG (R3.7)
        C-->>U: message FR (format/taille) ; AUCUN brouillon
    else valide
        C->>Q: enqueue(OcrRequest{tenantId, storeId, kind=RECEIPT}) (R20.1)
        alt réseau disponible
            C->>O: extract(image) (timeout 30 s, R3.1)
            alt montant + fournisseur extraits
                O-->>C: { amountMinor, supplier }
                C->>Q: retirer la demande (succès, R20.3)
                C->>Sheet: Brouillon_Depense pré-rempli (R3.2/3.3)
            else aucun montant (R3.5) / erreur / timeout (R3.6)
                C->>Q: conserver pour retry (R20.4)
                C->>Sheet: Brouillon_Depense montant « à compléter »
            end
        else hors réseau (R3.4)
            C-->>U: message FR « extraction au retour réseau » (non bloquant)
        end
    end
```

La File_OCR est **persistée dans Drift** (table `OcrQueue`) : elle survit à la fermeture de l'app
(R20.2) et est rejouée à chaque détection réseau (R20.3/R20.4). Chaque demande porte `tenantId` +
`storeId` (R20.5), filtrés par `TenantScope`.

### Timeout intelligent et Repli_Local (R18)

```mermaid
flowchart TD
    A[Commande vocale déclenchée] --> B{Réseau disponible ?}
    B -->|Non R18.1| L[Repli_Local immédiat]
    B -->|Oui| T[Appel vocal en ligne<br/>course contre Seuil_Latence 2 s]
    T --> C{Réponse < 2 s ?}
    C -->|Oui| ON[Traitement en ligne]
    C -->|Non R18.2| L
    L --> P[Parser_NLU_Local<br/>IntentRecognizer + SaleDraftBuilder/ExpenseDraftBuilder]
    P --> D[Brouillon_Vente ou Brouillon_Depense local R18.3/18.6]
    ON --> D
    D --> G[Flux_Gatekeeper → Popup_Confirmation R18.5]
```

Le `Repli_Local` ne produit **jamais** de message « connexion requise » (R18.4) et garantit qu'une
commande vocale aboutit toujours à un brouillon local (R18.6).

### Composition des tableaux de bord adaptatifs (R6–R10)

```mermaid
flowchart TD
    AUTH[Session : Role + Boutique_Active] --> DC[DashboardComposer domain pur]
    SUB[SubscriptionView : plan + lockedFeatures] --> DC
    DC --> RB{Role ?}
    RB -->|Caissier / Commercial| L1[Vendre · Dépense petite caisse ·<br/>Consulter stock · Assistant]
    RB -->|Magasinier| L2[Alimentation OCR · Mouvements ·<br/>Alertes · Transferts]
    RB -->|Comptable| L3[Rapports ventes · Validation Dépenses ·<br/>Crédits · Factures · RAG_Structurel]
    RB -->|Proprietaire / Super Admin| L4[Multi-boutiques · Bénéfice net consolidé ·<br/>Abonnements · Assistant transversal]
    L1 --> GATE[RbacGate + Feature_Gating]
    L2 --> GATE
    L3 --> GATE
    L4 --> GATE
    GATE --> OUT[Actions principales rendues<br/>+ secondaires → Menu_Plus]
```

La composition est une **fonction pure** `DashboardComposer.compose(role, scope, subscription)` ; les
actions non autorisées par le Role (`RbacGate`) sont retirées et celles non incluses dans
l'Abonnement sont marquées verrouillées (invite de mise à niveau). Le Backend réapplique le RBAC et
le gating indépendamment de l'affichage (R10.6).

### Routeur_Semantique côté Backend (R11, R12)

```mermaid
sequenceDiagram
    participant U as Commerçant (Barre_Recherche_Unique / micro)
    participant B as Backend (Routeur_Semantique)
    participant G as CloisonnementGuard (AiScope)
    participant V as RagVectorService
    participant S as RagStructuredService
    participant AU as AuditLogService

    U->>B: POST /ai/ask { question }  %% aucune indication de source (R11.3)
    B->>G: résoudre AiScope { tenantId=Boss_ID, storeId=active }
    B->>AU: log requête + scope
    B->>B: classer la Requete_IA (documentaire vs métier) (R12.1)
    alt indéterminable (R12.4)
        B-->>U: message FR « question non interprétée »
    else source = vectoriel
        B->>V: ask(scope, question)  %% scope appliqué (R12.2/12.5)
        V-->>U: Reponse_IA FR
    else source = structuré
        B->>S: ask(scope, question)  %% NL→SQL paramétré scopé
        S-->>U: Reponse_IA FR
    end
```

### Sécurité, isolation et conformité

- **Double cloisonnement** : `TenantScope.admitsTenant/admitsStore` côté mobile (défense en
  profondeur) ; `CloisonnementGuard` + `AiScope` côté Backend (autorité). Une `Depense`,
  un agrégat de rentabilité ou une réponse RAG ne référence jamais un `tenant_id ≠ Boss_ID` ou un
  `store_id` hors scope.
- **OWASP & SQL** : le RAG_Structurel produit exclusivement du SQL **en lecture, paramétré** via
  `SqlPlanValidator` ; `scope.tenantId`/`scope.activeStoreId` sont toujours des paramètres liés,
  jamais concaténés (R5.5).
- **Audit** : la validation d'une Depense par le Comptable et l'exécution RAG sont journalisées
  dans le `Journal_Audit` immuable (R8.3).
- **Secrets** : les tokens restent dans `SecureTokenStore` (toString masqué), exclus des logs et de
  l'affichage, indépendamment de l'unification de la charte (R16.4).
- **OHADA** : la rentabilité distingue trésorerie et bénéfice ; les calculs sont entiers, par devise.

## Components and Interfaces

### A. Module_Depenses — App_Mobile (`lib/features/expenses/`)

Organisation en quatre couches : `domain/`, `data/`, `application/`, `presentation/`.

**A1. `ExpenseValidator` (domain pur) — R1.2, R1.7, R1.8, R1.9, R4.5**

```dart
/// Validation pure et déterministe d'une Depense avant persistance.
class ExpenseValidator {
  const ExpenseValidator();

  /// Borne supérieure inclusive du montant (unités mineures).
  static const int maxAmountMinor = 999999999999;
  static const int maxDescriptionLength = 280;

  ExpenseValidation validate({
    required int? amountMinor,
    required Currency currency,
    required ExpenseCategory? category,
    required String description,
  });
}

/// Résultat immuable : ok, ou ensemble d'erreurs de champ avec message FR.
class ExpenseValidation {
  final bool isValid;
  final List<ExpenseFieldError> errors; // champ + message FR
}
```

- `amountMinor` absent, non entier, ≤ 0 → rejet, message FR « montant entier strictement positif »
  (R1.7).
- `amountMinor > 999 999 999 999` → rejet, message FR indiquant le maximum (R1.8).
- `category ∉ ExpenseCategory.values` → rejet, message FR listant les catégories (R1.9).
- `description` tronquée/refusée au-delà de 280 caractères (R1.1).
- Devise ∈ { USD, CDF } (R1.2) — sous-ensemble des `Currency` supportées.

**A2. `ExpenseDraftBuilder` (domain pur) — R2.2, R2.8**

Construit un `Brouillon_Depense` à partir d'une transcription française, en réutilisant les
mécanismes de tokenisation, détection de nombres et de devises du `SaleDraftBuilder` (montant,
devise) et en ajoutant un classifieur de `ExpenseCategory` par mots-clés (« transport », « loyer »,
« électricité », « salaires », « marchandise », sinon « divers »).

```dart
class ExpenseDraftBuilder {
  const ExpenseDraftBuilder({this.defaultCurrency = Currency.cdf});
  /// Retourne null si transcript vide/blanc ; sinon un brouillon dont chaque
  /// champ absent reste `missing` (« à compléter », R2.8).
  ExpenseDraft? build(String transcript);
}
```

**A3. `ExpenseOcrMapper` (domain pur) — R3.2, R3.5**

Transforme la réponse du `Service_OCR` (`{ amountMinor, supplier }`) en `ExpenseDraft` pré-rempli :
montant en `Money` (devise par défaut du magasin), fournisseur reporté dans la description tronquée
à 280 caractères. Montant absent → champ `missing` (R3.5).

**A4. `ExpenseRepository` (data) — R1.1, R1.3, R1.4, R1.6, R1.10**

```dart
abstract class ExpenseRepository {
  /// Persiste localement (< 1 s) PUIS enfile en File_Sync exactement une fois.
  /// Attribue storeId=active_store_id et tenantId=Boss_ID via TenantScope.
  Future<ExpenseSaveResult> save(ExpenseDraft draft, TenantScope scope);

  /// Liste filtrée par Cloisonnement (tenant + store) depuis le Stockage_Local.
  Future<List<Depense>> list(TenantScope scope);
}
```

- Écriture locale d'abord (`LocalWrite`), enqueue `PendingSync` (entité `expense`) exactement une
  fois (R1.3), réutilisant le mécanisme existant.
- Échec d'écriture locale → **pas** d'enqueue, message FR, valeurs conservées (R1.10).
- Lecture restreinte par `TenantScope.retainByTenant` + `retainByStore` (R1.6).

**A5. `ExpenseController` / `ExpenseVoiceController` / `ExpenseOcrController` (application)**

`StateNotifier` Riverpod orchestrant chaque mode de saisie ; tous convergent vers
`ExpenseRepository.save`. Le brouillon reste **en mémoire** tant que non confirmé (R2.7). La
confirmation explicite (tactile ou vocale) est exigée avant persistance (R2.4, R3.8).

**A6. Présentation — R4**

`ExpenseFormScreen` (formulaire tactile : montant, devise, catégorie en boutons à toucher unique,
description), `ConfirmationSheet` réutilisée pour le récap. Cibles tactiles ≥ 48 dp (R4.3).

### B. Rentabilité et RAG structuré des dépenses — Backend (`apps/backend/src`)

**B1. `ExpensesService` + `ExpenseEntity` (module `expenses`)**

Reçoit les `Depense` via `/sync/push`, persiste avec `tenant_id`/`store_id`, expose la lecture
scopée. Montants en entiers (`amountMinor` + `currency`).

**B2. `ProfitabilityService` (étend la logique de `AnalyticsService`) — R5.1, R5.2, R9.2**

```ts
interface ProfitabilityService {
  // Marge nette = Σ Ventes − Σ Dépenses, par devise, en entiers (jamais float).
  netMargin(scope: AiScope, period: Period): Promise<MoneyAmount[]>; // une entrée par devise
  // Bénéfice net consolidé : agrège toutes les boutiques WHERE tenant_id = Boss_ID.
  consolidatedNetProfit(bossId: string, period: Period): Promise<MoneyAmount[]>;
}
interface MoneyAmount { amountMinor: number; currency: 'USD' | 'CDF'; }
```

- Somme des Ventes et des Dépenses de la **même Boutique_Active** et de la **même devise** sur la
  période (R5.1). Arithmétique entière sur `amountMinor`, distinction trésorerie/bénéfice OHADA
  (R5.2).
- Consolidation Patron : agrège uniquement les boutiques `tenant_id == Boss_ID`, par devise ; toute
  boutique hors tenant est exclue (R9.2, R9.3).

**B3. `RagStructuredService` étendu (table `expenses` en liste blanche) — R5.3, R5.4, R5.5, R5.6**

Ajoute `expenses` à la liste blanche des `AllowedTable` du `SqlPlanValidator`, avec colonnes
autorisées (`amount_minor`, `currency`, `category`, `created_at`, `store_id`, `tenant_id`).
Questions « marge nette » → plan Ventes − Dépenses (R5.3) ; « dépenses par catégorie/période » →
agrégat `SUM` filtré (R5.4). SQL en lecture seule, paramétré, `scope` injecté en paramètres liés
(R5.5, R5.6).

**B4. `AuditLogService` (réutilisé) — R8.3**

Nouvelle `AuditAction` `EXPENSE_VALIDATED` : à la validation d'une Depense par le Comptable,
enregistre `{ actorId, targetId=expenseId, at }` (R8.3).

### C. Tableaux de bord adaptatifs et Menu_Plus (`lib/features/dashboard/`)

**C1. `DashboardComposer` (domain pur) — R6, R7, R8, R9, R10.2, R10.3**

```dart
/// Compose le Tableau_Bord_Adaptatif et le Menu_Plus à partir du Role et du plan.
class DashboardComposer {
  const DashboardComposer();
  DashboardLayout compose({
    required MerchantRole role,
    required TenantScope scope,
    required SubscriptionView subscription,
  });
}

/// Layout immuable (Freezed) : actions principales + entrées Menu_Plus.
class DashboardLayout {
  final List<DashboardAction> primaryActions; // ordonnées
  final List<DashboardAction> plusMenu;       // fonctions secondaires
}

class DashboardAction {
  final DashboardActionId id;
  final AppFeature feature;     // pour RbacGate
  final FeatureKey? gatedBy;    // null = inclus dans tous les plans
  final bool locked;            // true ⇒ invite de mise à niveau (R10.5)
}
```

- **Caissier/Commercial** (R6) : exactement 4 actions principales (Vendre, Dépense petite caisse,
  Consulter stock, Assistant), aucun graphique financier global (R6.2). Bouton_Micro ≥ 96 dp (R6.3).
- **Magasinier** (R7) : alimentation OCR (réutilise le parcours `intelligent-stock-rag-ocr` sans le
  redéfinir, R7.3), mouvements, alertes, transferts ; exclut vente et Depense (R7.2).
- **Comptable** (R8) : rapports ventes, validation Dépenses multi-boutiques, crédits,
  remboursements, factures, RAG_Structurel ; exclut le Bouton_Micro de vente comme action
  principale (R8.2) ; restreint aux boutiques `tenant_id == Boss_ID` (R8.4).
- **Proprietaire/Super Admin** (R9) : multi-boutiques, bénéfice net consolidé, abonnements,
  assistant transversal.

**C2. `PlusMenu` (presentation) + Feature_Gating — R10**

Regroupe configuration, Abonnement, pays, mentions légales (R10.1). La composition dépend du Role et
de la Boutique_Active (R10.2). `RbacGate` masque/désactive les fonctions non autorisées (R10.3) ; le
`FeatureGatingController` existant (lit `GET /subscription`) marque verrouillées les fonctions hors
plan et affiche l'invite de mise à niveau (R10.4, R10.5).

### D. Simplification IA & onboarding express

**D1. `AssistantSearchBar` (presentation, `lib/features/intelligence/presentation/`) — R11**

`Barre_Recherche_Unique` + unique `voice_mic_button.dart` (≥ 96 dp, R11.4). **Aucun** sélecteur de
source documentaire (R11.2). La Requete_IA est transmise sans indication de source (R11.3).

**D2. `Routeur_Semantique` (Backend, module `ai`/`rag`) — R12**

```ts
interface RouteurSemantique {
  // Décide seul de la source ; applique TOUJOURS le scope ; renvoie la Reponse_IA FR.
  route(scope: AiScope, question: string): Promise<AiAnswer>;
}
enum RagSource { VECTORIEL, STRUCTUREL, INDETERMINE }
```

- Classifie la Requete_IA (R12.1) ; applique le `CloisonnementGuard`/`AiScope` quelle que soit la
  source (R12.2, R12.5) ; produit la réponse en français (R12.3) ; source indéterminée → message FR
  « question non interprétée » (R12.4).

**D3. `OnboardingExpressController` (`lib/features/onboarding/`) — R13**

Parcours en 4 étapes ordonnées : téléphone → OTP → nom boutique → type de commerce (R13.1). Exclut
logo et Document_Entreprise du parcours obligatoire (R13.2). À la complétion, crée le Tenant + la
première Boutique et ouvre le Tableau_Bord_Adaptatif (R13.3). Échec OTP → message FR + nouvelle
tentative sans réinitialiser le numéro (R13.4). Tokens conservés dans `SecureTokenStore` (R13.5).

**D4. `KnowledgeBaseSpace` (`Espace_Base_Connaissances`) — R14**

Espace optionnel, accessible après l'onboarding, réservé au Proprietaire (R14.2), réutilisant le
parcours d'import documentaire d'`intelligent-stock-rag-ocr` (R14.3). L'assistant reste utilisable
via le RAG_Structurel sans logo ni document (R14.4).

### E. Charte_Unifiee et Tokens_Design (`lib/core/theme/`)

**E1. `DesignTokens` (source unique) — R15, R16**

```dart
/// Source UNIQUE de jetons de design (couleurs, typographie, espacement).
/// Remplace AppColors (navy) et VoiceFirstColors (teal) — R16.1.
abstract final class DesignTokens {
  // Couleurs : arrière-plan clair/navy + accents teal/turquoise (R15.1).
  static const Color background = ...;
  static const Color accent = ...;        // teal/turquoise
  static const Color onBackground = ...;  // contraste ≥ 4.5:1 garanti
  // Typographie + espacement centralisés.
}
```

- `AppColors` et `VoiceFirstColors` deviennent des **alias dépréciés** pointant vers `DesignTokens`
  (migration sans casse, R16.2, R16.3) ; les écrans des trois specs existantes référencent
  exclusivement `DesignTokens` (R16.2).
- Contraste ≥ 4.5:1 sur tous les écrans (R15.3), appliqué au Tableau_Bord_Adaptatif, à la
  Popup_Confirmation, à l'assistant et au Module_Depenses (R15.4).
- Le masquage des tokens `SecureTokenStore` reste indépendant de l'unification (R16.4).

**E2. `VoiceModeOverlay` (`Mode_Vocal`) — R17**

Overlay/panneau sombre élégant **par-dessus** la Charte_Unifiee pendant la capture vocale (R17.1),
réutilisant les `DesignTokens` sans seconde feuille de style (R17.2). Retiré en fin de capture
(R17.3). Contraste ≥ 4.5:1 maintenu sur l'overlay (R17.4).

### F. Résilience terrain (`lib/features/voice_sale/`, étendu)

**F1. `Parser_NLU_Local` + `OnlineVoiceGateway` (Repli_Local) — R18**

```dart
/// Garde de repli : course entre l'appel vocal en ligne et le Seuil_Latence.
class OnlineVoiceGateway {
  static const Duration seuilLatence = Duration(seconds: 2); // R18.2

  /// Si pas de réseau (R18.1) OU réponse > seuilLatence (R18.2) → Repli_Local.
  /// Garantit toujours un brouillon local (R18.6), sans message réseau bloquant.
  Future<VoiceProcessingResult> process(String transcript, {required bool online});
}

/// Réutilise IntentRecognizer + SaleDraftBuilder/ExpenseDraftBuilder existants.
class LocalNluParser {
  VoiceDraft parse(String transcript); // Brouillon_Vente ou Brouillon_Depense
}
```

Le `Repli_Local` poursuit le Flux_Gatekeeper jusqu'à la Popup_Confirmation à partir du brouillon
local (R18.5). Aucun composant nouveau de NLU : `IntentRecognizer`, `TranscriptParser`,
`SaleDraftBuilder` sont réutilisés tels quels (R18.3).

**F2. `Correction_STT` dans la `Carte_Confirmation` — R19**

```dart
/// Suggestions phonétiques/floues sur le Catalogue (produits) ou les catégories.
abstract class PhoneticSuggester {
  List<SuggestionProche> suggest(String fieldValue, SuggestionDomain domain);
}
enum SuggestionDomain { product, expenseCategory }
```

- Chaque champ transcrit offre une `Correction_STT` sans ressaisie complète (R19.1).
- Champ produit → `Suggestion_Proche` floue/phonétique sur le `Catalogue` de la Boutique_Active
  (R19.2) ; champ catégorie → suggestions parmi les `ExpenseCategory` (R19.3).
- Redictée d'un seul mot/champ sans relancer toute la dictée (R19.4) ; toucher une suggestion
  remplace la valeur et met à jour le récap (R19.5). Cibles ≥ 48 dp (R19.6). Confirmation explicite
  exigée après correction (R19.7).

### G. Résolution de dette technique

**G1. `OcrQueueRepository` (File_OCR persistante, `lib/features/intelligence/data/`) — R20**

```dart
abstract class OcrQueueRepository {
  Future<void> enqueue(OcrRequest request);       // R20.1 (Drift chiffré)
  Future<List<OcrRequest>> pending(TenantScope s); // R20.2 restauration + scope (R20.5)
  Future<void> markProcessed(String id);           // R20.3 retrait après succès
  // échec ⇒ conservé pour retry (R20.4) : aucune suppression
}
```

Persistée dans la nouvelle table Drift `OcrQueue` (chiffrée SQLCipher). Restaurée au démarrage
(R20.2), rejouée à la détection réseau puis purgée après succès (R20.3) ; les échecs restent en file
(R20.4). Chaque demande porte `tenantId` + `storeId` (R20.5).

**G2. `MediaPickerService` (image_picker / file_picker réels) — R21**

```dart
abstract class MediaPickerService {
  Future<PickedImage?> pickImage();          // image_picker (R21.1)
  Future<PickedFile?> pickDocument();        // file_picker PDF/Excel (R21.2)
}
```

- Implémentation réelle branchée sur `image_picker` (photo : vente, Recu, facture, stock) et
  `file_picker` (PDF/Excel), déclarés dans `pubspec.yaml` et initialisés au bootstrap, en
  remplacement des coutures de test (R21.1, R21.2, R21.3).
- Permission refusée → message FR + accès aux réglages (R21.4). Les parcours OCR existants sont
  préservés (R21.5).

## Data Models

### App_Mobile — entités domain (Freezed)

```dart
/// Catégorie d'une Depense (ensemble fermé, R1.9 / R4.2).
enum ExpenseCategory { transport, loyer, electricite, salaires, achatMarchandise, divers }

/// Depense persistée (immuable).
@freezed
class Depense with _$Depense {
  const factory Depense({
    required String id,            // UUID, clé de sync
    required String tenantId,      // == Boss_ID (R1.4)
    required String storeId,       // == active_store_id (R1.4)
    required int amountMinor,      // 1..999_999_999_999 (R1.2/R1.8)
    required Currency currency,    // USD | CDF (R1.2)
    required ExpenseCategory category,
    required String description,   // ≤ 280 caractères (R1.1)
    required DateTime createdAt,   // UTC (R1.1)
  }) = _Depense;
}

/// Brouillon_Depense — en mémoire uniquement tant que non confirmé (R2.7).
@freezed
class ExpenseDraft with _$ExpenseDraft {
  const factory ExpenseDraft({
    required DraftField<int> amountMinor,        // « à compléter » si absent (R3.5)
    required Currency currency,
    required DraftField<ExpenseCategory> category, // « à compléter » si absent (R2.8)
    required DraftField<String> description,
    String? supplier,                             // reporté en description (R3.2)
    required String rawTranscript,
  }) = _ExpenseDraft;
}

/// Demande d'extraction OCR persistée (File_OCR).
@freezed
class OcrRequest with _$OcrRequest {
  const factory OcrRequest({
    required String id,
    required String tenantId,   // R20.5
    required String storeId,    // R20.5
    required OcrKind kind,      // RECEIPT | INVOICE | STOCK
    required String localImagePath,
    required DateTime createdAt,
    @Default(0) int attempts,
  }) = _OcrRequest;
}
enum OcrKind { receipt, invoice, stock }
```

`DraftField<T>` (`present`/`missing`) est réutilisé tel quel depuis `mobile-voice-first-ui`. `Money`,
`Currency`, `minorUnitDigits` sont réutilisés depuis `lib/domain/money.dart` (aucune duplication
monétaire).

### App_Mobile — tables Drift (extension de `AppDatabase`)

```text
Expenses                          # Depense (Module_Depenses)
  id: text (pk)
  tenantId: text                  # == Boss_ID (R1.4) — INDEX (tenantId, storeId)
  storeId: text                   # == active_store_id (R1.4)
  amountMinor: integer            # 1..999_999_999_999 (R1.2)
  currency: text                  # USD | CDF
  category: text                  # ExpenseCategory.name
  description: text               # ≤ 280
  createdAt: dateTime             # UTC

OcrQueue                          # File_OCR persistante (R20)
  id: text (pk)
  tenantId: text                  # R20.5
  storeId: text                   # R20.5
  kind: text                      # RECEIPT | INVOICE | STOCK
  localImagePath: text
  attempts: integer (default 0)
  createdAt: dateTime
```

**Migration** : `AppDatabase.schemaVersion` passe de **3 à 4**. `onUpgrade` ajoute `if (from < 4)`
créant les tables `Expenses` et `OcrQueue` (les tables `StockFeedDrafts`, etc. restent inchangées —
non-régression). Les `Mouvement_Stock_IN` continuent d'utiliser `StockMovements` (réutilisation).

### Backend — PostgreSQL

```text
expenses                          # miroir cloud des Depense synchronisées
  id: uuid (pk)
  tenant_id: varchar (index)      # == Boss_ID
  store_id: varchar (index)
  amount_minor: bigint            # entier, jamais float (R5.2)
  currency: varchar               # USD | CDF
  category: varchar
  description: varchar(280)
  created_at: timestamptz
  INDEX (tenant_id, store_id, created_at)

# audit_log (réutilisé) : nouvelle action EXPENSE_VALIDATED (R8.3)
```

`expenses` est ajoutée à la liste blanche du `SqlPlanValidator` (lecture seule, colonnes
restreintes) pour le RAG_Structurel (R5.3–R5.6).

### Invariants de données

- `1 ≤ Expense.amountMinor ≤ 999 999 999 999` et `currency ∈ { USD, CDF }` (R1.2, R1.8).
- `Expense.category ∈ ExpenseCategory.values` (R1.9) ; `length(description) ≤ 280` (R1.1).
- Toute `Expense` porte `tenantId == Boss_ID` et `storeId == active_store_id` courants (R1.4).
- Chaque `Expense` persistée crée **exactement une** entrée `PendingSync` (R1.3).
- `createdAt` est en UTC (R1.1).
- Tout `OcrRequest` persisté porte `tenantId` + `storeId` non vides (R20.5).
- La marge nette est calculée en `bigint`/`int` (jamais flottant) et regroupée par devise (R5.2).

## Correctness Properties

*Une propriété est une caractéristique ou un comportement qui doit rester vrai pour toutes les
exécutions valides du système — c'est-à-dire un énoncé formel de ce que le système doit faire. Les
propriétés font le pont entre une spécification lisible par l'humain et des garanties de correction
vérifiables par la machine.*

Le périmètre mêle de la logique **pure et testable** côté mobile (validation des Depense,
construction de brouillons, composition des tableaux de bord, repli local, suggestions
phonétiques, persistance offline) et côté Backend (marge nette entière, validation de plan SQL,
cloisonnement, routage sémantique, contrôle d'accès). Les critères purement UI (charte, dimensions
tactiles, libellés FR, wiring REST, réutilisation de parcours) sont couverts par des widget/exemples
et des tests d'intégration (voir Testing Strategy) et ne figurent pas ici. Après réflexion, les
nombreux critères de validation, de cloisonnement, de composition de dashboard, de file OCR et de
repli ont été **consolidés** en propriétés uniques et exhaustives.

### Property 1: Écriture local-first d'une Depense

*Pour toute* Depense valide enregistrée, l'enregistrement est persisté dans le Stockage_Local
(avec `id`, `tenantId == Boss_ID`, `storeId == active_store_id`, `amountMinor`, `currency`,
`category`, `description ≤ 280`, `createdAt` en UTC) et réussit **sans réseau**, et **exactement
une** entrée File_Sync est créée ; si l'écriture locale échoue, **aucune** entrée File_Sync n'est
créée et les valeurs saisies sont conservées.

**Validates: Requirements 1.1, 1.3, 1.4, 1.10**

### Property 2: Validité d'une Depense

*Pour tout* quadruplet (montant, devise, catégorie, description), l'enregistrement d'une Depense est
accepté **si et seulement si** le montant est un entier compris entre 1 et 999 999 999 999 inclus,
la devise appartient à { USD, CDF }, la catégorie appartient à { transport, loyer, électricité,
salaires, achat marchandise, divers } et la description fait au plus 280 caractères ; sinon
l'enregistrement est refusé, les valeurs saisies sont conservées, et un message en français
précisant le champ fautif est produit.

**Validates: Requirements 1.2, 1.7, 1.8, 1.9, 4.5**

### Property 3: Isolation par Cloisonnement des lectures de Depense

*Pour tout* jeu de Depense mêlant plusieurs tenants et plusieurs boutiques, la liste retournée pour
affichage ou modification ne contient que les Depense dont le `tenantId` **et** le `storeId`
satisfont simultanément le Cloisonnement `(tenant_id == Boss_ID) AND (store_id == active_store_id)`
du Commercant authentifié, sans aucune donnée d'un autre tenant ou d'une autre boutique.

**Validates: Requirements 1.6, 5.6, 12.2, 12.5**

### Property 4: Aucune persistance sans confirmation explicite

*Pour toute* séquence d'évènements ne contenant aucune confirmation explicite (ni appui sur
Confirmer, ni intent vocal « confirmer »), aucun Brouillon_Depense — quelle que soit son origine
(vocale, OCR, tactile, ou après une Correction_STT) — n'est persisté en Depense, et une annulation
abandonne le brouillon sans le persister.

**Validates: Requirements 2.4, 2.6, 2.7, 3.8, 19.7**

### Property 5: Extraction vocale d'un Brouillon_Depense

*Pour toute* phrase de dépense française bien formée, `ExpenseDraftBuilder` produit un
Brouillon_Depense dont chaque champ présent dans la parole (montant, devise, catégorie, description)
reflète la valeur dictée, et dont chaque champ absent — en particulier la catégorie non déterminée —
reste marqué `missing` (« à compléter »).

**Validates: Requirements 2.2, 2.8**

### Property 6: Mapping OCR → Brouillon_Depense

*Pour toute* réponse du Service_OCR `{ montant, fournisseur }`, le Brouillon_Depense construit porte
le montant exprimé en Money dans la devise par défaut du magasin et la description égale au
fournisseur tronqué à 280 caractères ; lorsque le montant est absent, le champ montant reste
`missing` (« à compléter ») et la saisie manuelle reste possible.

**Validates: Requirements 3.2, 3.5**

### Property 7: Validation de format et de taille du Recu

*Pour toute* image fournie comme Recu, la capture est acceptée **si et seulement si** sa taille est
inférieure ou égale à 10 Mo **et** son format appartient à { JPEG, PNG } ; sinon la capture est
rejetée avec un message français indiquant le format et la taille attendus, et aucun
Brouillon_Depense n'est créé.

**Validates: Requirements 3.7**

### Property 8: Persistance et rejeu de la File_OCR

*Pour toute* demande d'extraction OCR mise en attente, la demande est persistée dans la File_OCR
(Drift/SQLite chiffré) en portant son `tenant_id` et son `store_id` ; elle est restaurée à
l'identique après fermeture/réouverture de l'App_Mobile, retirée de la file après un traitement
réussi, et conservée pour une nouvelle tentative en cas d'échec ou de timeout.

**Validates: Requirements 3.4, 3.6, 20.1, 20.2, 20.3, 20.4, 20.5**

### Property 9: Marge nette en arithmétique entière

*Pour tout* ensemble de Ventes et de Depense d'une même Boutique_Active sur une période, la marge
nette calculée pour chaque devise est égale à la somme des `amountMinor` des Ventes moins la somme
des `amountMinor` des Depense de cette devise, en arithmétique entière (sans flottant), et des
montants de devises différentes ne sont jamais additionnés ensemble.

**Validates: Requirements 5.1, 5.2, 9.2**

### Property 10: Réponse RAG structuré sur les dépenses sous Cloisonnement

*Pour toute* Requete_IA portant sur la marge nette ou sur l'historique des Depense, la Reponse_IA est
calculée (Ventes − Dépenses, ou agrégat par Categorie_Depense et période) exclusivement à partir des
enregistrements satisfaisant le Cloisonnement de la requête, et est rendue en français.

**Validates: Requirements 5.3, 5.4**

### Property 11: SQL du RAG structuré en lecture seule et paramétré

*Pour toute* Requete_IA (y compris des tentatives d'injection), la requête produite par le
RAG_Structurel pour interroger les Depense est en lecture seule, paramétrée, sans concaténation des
valeurs issues de la Requete_IA, et `tenant_id`/`store_id` du scope y figurent comme paramètres liés.

**Validates: Requirements 5.5**

### Property 12: Composition du Tableau_Bord_Adaptatif selon le Role

*Pour tout* Role et toute Boutique_Active, `DashboardComposer.compose` est une fonction totale et
déterministe produisant, pour Caissier/Commercial les quatre actions principales spécifiées sans
graphique financier global, pour Magasinier les actions logistiques sans vente ni Depense, pour
Comptable les rapports/validation/crédits/factures/RAG sans Bouton_Micro de vente principal, et pour
Proprietaire/Super Admin le dashboard complet ; toute action n'est rendue visible et active que si
le `RbacGate` l'autorise, et les fonctions secondaires (configuration, abonnement, pays, mentions)
sont placées dans le Menu_Plus.

**Validates: Requirements 6.1, 6.2, 7.1, 7.2, 8.1, 8.2, 9.1, 10.1, 10.2, 10.3**

### Property 13: Cloisonnement des agrégations consolidées au Boss_ID

*Pour tout* ensemble de Boutiques mêlant plusieurs tenants, toute agrégation consolidée (bénéfice net
du Patron, rapports et validations du Comptable) n'inclut que les Boutiques dont le `tenant_id` est
égal au Boss_ID authentifié et exclut entièrement toute Boutique d'un autre tenant.

**Validates: Requirements 8.4, 9.3**

### Property 14: Verrouillage des fonctions selon l'Abonnement

*Pour tout* couple (plan d'Abonnement, fonction affichée), la fonction est marquée verrouillée (avec
invite de mise à niveau) **si et seulement si** elle n'est pas incluse dans le plan courant, en
cohérence avec le gating appliqué par le Backend.

**Validates: Requirements 10.4, 10.5**

### Property 15: Refus serveur des fonctions non autorisées

*Pour tout* couple (Role/Abonnement, endpoint), le Backend autorise la requête **si et seulement si**
le Role et l'Abonnement permettent la fonction, et la refuse sinon, indépendamment de l'affichage de
l'App_Mobile.

**Validates: Requirements 10.6**

### Property 16: Totalité du Routeur_Semantique

*Pour toute* Requete_IA, le Routeur_Semantique renvoie exactement une décision parmi { RAG_Vectoriel,
RAG_Structurel, indéterminé } de façon déterministe, et lorsqu'aucune source ne peut être déterminée,
le Backend retourne un message en français indiquant que la question n'a pas pu être interprétée.

**Validates: Requirements 12.1, 12.4**

### Property 17: Séquence et résilience de l'Onboarding_Express

*Pour tout* parcours d'Onboarding_Express, les étapes se succèdent dans l'ordre [téléphone, OTP, nom
de boutique, type de commerce], et un échec de vérification OTP conserve le numéro de téléphone déjà
saisi tout en autorisant une nouvelle tentative avec un message en français.

**Validates: Requirements 13.1, 13.4**

### Property 18: Contraste suffisant de la Charte_Unifiee et du Mode_Vocal

*Pour toute* paire (couleur de texte, couleur d'arrière-plan) des `Tokens_Design` utilisée sur les
écrans de la Charte_Unifiee comme sur l'overlay du Mode_Vocal, le ratio de contraste calculé est
supérieur ou égal à 4.5:1.

**Validates: Requirements 15.3, 17.4**

### Property 19: Repli_Local garantissant un brouillon

*Pour tout* transcript et toute condition réseau (absence de réseau, ou réponse en ligne dépassant le
Seuil_Latence de 2 secondes), le traitement vocal aboutit toujours à un Brouillon_Vente ou un
Brouillon_Depense local produit par le Parser_NLU_Local (réutilisant `IntentRecognizer` et
`SaleDraftBuilder`/`ExpenseDraftBuilder`), et le Flux_Gatekeeper se poursuit jusqu'à la
Popup_Confirmation.

**Validates: Requirements 18.1, 18.2, 18.3, 18.5, 18.6**

### Property 20: Absence d'UI réseau bloquante hors ligne

*Pour tout* parcours métier exécuté sans réseau (enregistrement de Depense, capture de Recu, commande
vocale en Repli_Local), l'App_Mobile n'affiche aucun message « connexion requise » ni écran de
chargement réseau bloquant, et le parcours se termine localement.

**Validates: Requirements 1.5, 3.4, 18.4**

### Property 21: Suggestions phonétiques de Correction_STT

*Pour tout* champ transcrit et son domaine, les Suggestion_Proche proposées sont issues d'une
similarité phonétique ou floue : pour un champ produit, elles appartiennent au Catalogue de la
Boutique_Active ; pour un champ catégorie, elles appartiennent à l'ensemble des Categorie_Depense ;
et toucher une suggestion remplace la valeur du champ concerné puis met à jour le récapitulatif.

**Validates: Requirements 19.2, 19.3, 19.5**

### Property 22: Non-divulgation des tokens d'authentification

*Pour tout* token d'authentification (y compris ceux issus de l'Onboarding_Express), la valeur du
token est conservée dans le `SecureTokenStore` et n'apparaît jamais dans la sérialisation de l'état
applicatif, dans les messages affichés, ni dans la journalisation, indépendamment de l'unification de
la charte.

**Validates: Requirements 13.5, 16.4**

## Error Handling

La gestion des erreurs sert la règle d'or offline-first : **une erreur ne doit jamais bloquer un
parcours métier ni révéler de secret**, et le cœur métier reste utilisable même quand l'intelligence
en ligne est indisponible.

| Catégorie | Exemples | Stratégie | Exigences |
|-----------|----------|-----------|-----------|
| Validation locale Depense | montant ≤ 0 / non entier, > max, catégorie hors ensemble, champ manquant | Bloquer avant tout réseau ; message FR précis ; valeurs conservées ; rien persisté | R1.7, R1.8, R1.9, R4.5 |
| Échec d'écriture locale | INSERT Drift en erreur | Aucun enqueue File_Sync ; message FR « échec enregistrement local » ; valeurs conservées | R1.10 |
| Réseau indisponible (Depense) | enregistrement hors ligne | Écrire en local + File_Sync ; aucun message « connexion requise » | R1.5, R18.4 |
| Recu invalide | > 10 Mo ou format ≠ JPEG/PNG | Rejet + message FR (format/taille) ; aucun Brouillon_Depense | R3.7 |
| OCR hors réseau | capture sans réseau | Mise en File_OCR persistante + message FR non bloquant ; extraction au retour réseau | R3.4, R20.1 |
| OCR timeout/erreur/vide | pas de réponse < 30 s, erreur, aucun montant | Conserver en File_OCR pour retry + message FR ; saisie manuelle possible ; montant « à compléter » | R3.5, R3.6, R20.4 |
| Permission appareil refusée | caméra/fichiers refusés | Message FR expliquant la permission + accès aux réglages | R21.4 |
| Latence vocale en ligne | réponse > 2 s ou réseau absent | Repli_Local sur Parser_NLU_Local ; brouillon local garanti ; pas de blocage | R18.1, R18.2, R18.6 |
| Requete_IA indéterminée | routage impossible | Message FR « question non interprétée » | R12.4 |
| Accès non autorisé | Role/Abonnement insuffisant | Backend refuse (403) indépendamment de l'UI ; UI masque/verrouille | R10.3, R10.5, R10.6 |
| Tentative cross-tenant/store | scope étranger dans une requête | `CloisonnementGuard` rejette + `AuditLogService` journalise | R8.4, R9.3, R12.5 |
| Échec de synchronisation | push refusé / conflit | Conserver en File_Sync, réessayer ; indicateur non bloquant (réutilise l'existant) | (offline-first) |

### Principes transversaux

- **Idempotence de sync** : chaque Depense porte un `id` (UUID) stable réutilisé comme clé de sync,
  évitant les doublons côté Backend lors des retries (cohérent avec l'exigence OHADA anti
  double-comptage).
- **Secrets** : tokens exclus de toute journalisation et de tout message (`SecureTokenStore`,
  `redacting_log_interceptor`), indépendamment de l'unification de la charte (R16.4).
- **SQL sûr** : le RAG_Structurel ne produit jamais de SQL concaténé ; tout passe par le
  `SqlPlanValidator` (lecture seule, table en liste blanche, scope en paramètres liés).
- **Messages** : tous en français, quel que soit le réglage de langue de l'appareil.

## Testing Strategy

Approche **duale** : tests d'exemple/widget et d'intégration pour l'UI, les dimensions, la charte, le
wiring REST et les branchements de plugins ; tests **basés sur les propriétés** (PBT) pour les
invariants universels de la logique pure (mobile et backend). L'infrastructure de test existe déjà
(`flutter_test`, `integration_test/` côté mobile ; `jest` côté backend).

### Tests basés sur les propriétés (PBT)

- **Bibliothèques** : utiliser une bibliothèque PBT existante — `glados` (Dart, côté mobile) et
  `fast-check` (TypeScript, côté backend). **Ne pas réimplémenter** de moteur de génération.
- **Itérations** : minimum **100 itérations** par test de propriété (générateurs aléatoires).
- **Annotation** : chaque test porte un commentaire au format
  **Feature: mobile-ux-terrain-v2, Property {n}: {texte de la propriété}**.
- **Couverture** : une **seule** propriété par test, couvrant les 22 propriétés ci-dessus.
- **Cibles principales (logique pure)** :
  - Mobile : `ExpenseValidator` (P2), `ExpenseRepository` + File_Sync/Drift mockés (P1), `TenantScope`
    appliqué aux listes (P3, P13), réducteurs de confirmation (P4), `ExpenseDraftBuilder` (P5),
    `ExpenseOcrMapper` (P6), validation de Recu (P7), `OcrQueueRepository` round-trip (P8),
    `DashboardComposer` + `RbacGate` (P12), `FeatureGatingController` (P14), `OnlineVoiceGateway` +
    `LocalNluParser` (P19, P20), `PhoneticSuggester` (P21), calcul de contraste des `DesignTokens`
    (P18), `OnboardingExpressController` (P17), non-fuite `SecureTokenStore` (P22).
  - Backend : `ProfitabilityService` (P9), `RagStructuredService` + scope (P10), `SqlPlanValidator`
    (P11), contrôle d'accès `FeatureGuard`/`RolesGuard` (P15), `RouteurSemantique` totalité (P16),
    `CloisonnementGuard`/`AiScope` (P3, P13).
- **Générateurs à prévoir** : montants (dans/hors bornes), devises (dans/hors { USD, CDF }),
  catégories valides/invalides, descriptions (longueurs autour de 280), phrases de dépense
  françaises (montant/devise/catégorie/description), sorties OCR (fournisseurs de longueurs variées,
  montant présent/absent), images (tailles autour de 10 Mo, formats variés), jeux de données
  multi-tenant/multi-boutique, rôles RBAC, plans d'abonnement, transcripts + conditions réseau
  (online/offline, latence autour de 2 s), paires de couleurs des tokens, questions IA (dont
  tentatives d'injection SQL), tokens opaques.

### Tests d'exemple et widget tests

- **Module_Depenses** : formulaire (champs présents R4.1, 6 boutons de catégorie R4.2), cibles ≥ 48 dp
  (R4.3), soumission ⇒ persistance (R4.4), Popup_Confirmation rendant les champs (R2.3, R3.3).
- **Dashboards** : dimensions (4 actions ≥ 48 dp, Bouton_Micro ≥ 96 dp R6.3, R11.4), navigation
  « Dépense petite caisse » (R6.4), réutilisation du parcours OCR Magasinier (R7.3), audit de
  validation Comptable (R8.3).
- **Assistant** : barre unique + micro unique (R11.1), absence de sélecteur de source (R11.2),
  payload sans source (R11.3), routage vers la source choisie en FR (R12.3).
- **Onboarding & KB** : complétion sans logo/document (R13.2), création tenant+boutique + ouverture
  dashboard (R13.3), accès KB réservé Proprietaire (R14.2), réutilisation de l'import documentaire
  (R14.3), assistant utilisable sans KB (R14.4).
- **Charte** : valeurs des `Tokens_Design` (R15.1), source unique / alias dépréciés (R15.2, R16.1),
  référence exclusive aux tokens sur les écrans existants (R16.2), application aux 4 surfaces (R15.4),
  overlay Mode_Vocal présent pendant la capture puis retiré (R17.1, R17.2, R17.3).
- **Correction_STT** : contrôles par champ (R19.1), redictée d'un seul champ (R19.4), cibles ≥ 48 dp
  (R19.6).

### Tests d'intégration

- **image_picker / file_picker réels** : capture photo et import PDF/Excel branchés sur les plugins
  réels (R21.1, R21.2), déclaration `pubspec.yaml` + init au bootstrap (R21.3), permission refusée →
  message FR + réglages (R21.4), parcours OCR existants préservés (R21.5).
- **OCR bout-en-bout** : Recu → Service_OCR (mock HTTP) → Brouillon_Depense → confirmation →
  persistance + File_Sync, avec timeout 30 s (R3.1).
- **Non-régression** : réexécution des suites existantes de `mobile-merchant-suite`,
  `mobile-voice-first-ui` et `intelligent-stock-rag-ocr` après adoption des `Tokens_Design` et la
  migration Drift v3 → v4, pour garantir l'absence de régression (R16.3, R21.5).
- **Migration Drift** : ouverture d'une base v3 existante puis upgrade v4 (création `Expenses`,
  `OcrQueue`) sans perte des données existantes.
- **Offline → online** : enregistrement de Depense et mise en File_OCR hors réseau, puis
  synchronisation/extraction opportuniste au retour réseau (cohérent avec l'objectif offline-first
  « 1000 transactions < 30 s sur 3G »).
