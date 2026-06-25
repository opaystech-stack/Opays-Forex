# OpaysBiz — Rapport de synthèse finale du projet

> « Parlez. Vendez. Gérez. OpaysBiz s'occupe du reste. »

Ce document récapitule l'ensemble du cycle de développement d'OpaysBiz, de l'amorçage du
monorepo à la livraison des **13 phases**. Il décrit l'architecture, les interactions entre
composants, les mécanismes de sécurité, puis renvoie au guide de lancement (README racine) et
aux recommandations de mise en production.

---

## 1. Vue d'ensemble du produit

OpaysBiz est une plateforme SaaS de **gestion commerciale intelligente** pour les PME et
commerçants d'Afrique (RDC d'abord). Positionnement : un « système d'exploitation du commerce
africain ». Quatre piliers non négociables :

- **Offline-first** — le téléphone est la source de vérité ; l'app fonctionne 100 % sans réseau.
- **IA-first** — saisie vocale, OCR de factures, assistant conversationnel, agents autonomes.
- **WhatsApp-natif** — notifications, prise de commande, facturation, relances, catalogue.
- **Mobile-first + web responsive**, **français** d'abord, **Mobile Money**, **conforme OHADA**.

Principe directeur : **simplicité radicale** (vente en moins de 10 s, utilisable sans formation,
cible Android d'entrée de gamme, data et batterie limitées).

---

## 2. Bilan des 13 phases livrées

| Phase | Contenu | Statut |
|-------|---------|--------|
| 1 | Socle backend & domaine métier cœur (produits, stock, ventes, valorisation FIFO/CMUP) | ✅ |
| 2 | Auth JWT (access+refresh, OTP), multi-tenant isolé, factures PDF, OpenAPI | ✅ |
| 3 | Sync offline-first (backend) + app mobile React Native via Expo (Drizzle ORM + Expo SQLite/SQLCipher) | ✅ |
| 4 | Multi-boutiques, transferts inter-magasins, employés, crédits clients | ✅ |
| 5 | WhatsApp & notifications (relances crédit, résumé patron) — provider `log` | ✅ |
| 6 | IA (FastAPI) : saisie vocale (NLU FR), OCR factures, assistant + intégration NestJS | ✅ |
| 7 | Web Next.js responsive, prévisions de vente, durcissement (helmet, throttler) | ✅ |
| 8 | Agents IA autonomes (Recouvrement, Conseiller, Commercial) + Marketplace B2B | ✅ |
| 9 | Tunnels de commande WhatsApp + Agent Convertisseur + liens de commande publics | ✅ |
| 10 | API ouverte : clés d'API (hachées), webhooks sortants, Swagger `/docs` | ✅ |
| 11 | Services financiers : micro-crédit (scoring IA), micro-assurance, multi-pays/devises | ✅ |
| 12 | Espace Admin & Abonnements : Merchant Admin, Super Admin, feature flagging | ✅ |
| 13 | Couche Intelligence : RAG vectoriel/structuré cloisonné, OCR stock (mobile + WhatsApp), onboarding documentaire, voice-first « Gatekeeper » | ✅ |

**Couverture de tests cumulée (dernière passe globale de bout en bout)** : backend NestJS
**228 tests unitaires + 73 tests e2e** verts ; service IA FastAPI **28 tests pytest** verts ;
web Next.js **build de production** réussi ; mobile React Native/Expo **`npm run typecheck`
propre** (TypeScript strict, aucune erreur) + suite **Jest + React Native Testing Library**
verte (tests de propriété **fast-check** inclus). La couche intelligence ajoute à elle seule
**24 propriétés de correction** (property-based testing) couvrant cloisonnement, quota, stock IN,
idempotence webhook, usage unique du lien de confirmation, anti-injection/anti-fuite et non-fuite
des tokens.

> **Réécriture mobile (post-MVP)** — L'application mobile, initialement livrée en Flutter/Dart
> lors des phases 1→13, a depuis été **intégralement réécrite en React Native sur Expo**
> (TypeScript, Expo Router, Drizzle ORM + Expo SQLite chiffré SQLCipher, état Zustand, stockage
> sécurisé `expo-secure-store`, tests Jest + fast-check). Le présent rapport reflète cette pile
> mobile actuelle ; le code Flutter historique est archivé (voir `apps/mobile/README.md`).

---

## 3. Architecture globale

```
                         ┌─────────────────────────────┐
                         │  Clients                     │
                         │  • Mobile React Native/Expo  │
                         │  • Web Next.js (responsive)  │
                         │  • API tierces (clés d'API)  │
                         │  • WhatsApp (clients finaux) │
                         └──────────────┬──────────────┘
                                        │ HTTPS / REST (JWT ou x-api-key)
                                        ▼
                         ┌─────────────────────────────┐
                         │  Backend NestJS (API REST)   │
                         │  Gardes globales :           │
                         │  Throttler → JwtAuth →       │
                         │  Roles → Feature             │
                         │  Modules par domaine métier  │
                         └───┬───────────────┬──────────┘
                             │               │
              REST interne   │               │  SQL (TypeORM)
                  (HTTP)      ▼               ▼
              ┌──────────────────┐   ┌────────────────────────┐
              │ Service IA       │   │ PostgreSQL (prod)       │
              │ FastAPI (Python) │   │ / SQLite sql.js (dev)   │
              │ OCR / Vocal /    │   │ Multi-tenant, JSONB     │
              │ Assistant /      │   └────────────────────────┘
              │ Scoring crédit   │
              └──────────────────┘
                                        ▲
                                        │ sync bidirectionnelle (offline-first)
                         ┌──────────────┴──────────────┐
                         │ SQLite locale (Drizzle ORM + │
                         │ Expo SQLite, chiffrée        │
                         │ SQLCipher) sur le téléphone  │
                         │ = source de vérité           │
                         └─────────────────────────────┘
```

### 3.1 Backend — NestJS (`apps/backend`)
- **Modularité par domaine métier** (SOLID) : `products`, `stock`, `sales`, `customers`,
  `invoices`, `auth`, `sync`, `stores`, `transfers`, `employees`, `credits`, `credit-scoring`,
  `insurance`, `reference`, `notifications`, `ai`, `analytics`, `agents`, `marketplace`,
  `whatsapp`, `order-links`, `api-keys`, `webhooks`, `subscriptions`, `platform-admin`.
- **Logique métier critique isolée et testée** : valorisation de stock (FIFO/CMUP), calcul de
  vente, scoring crédit, primes d'assurance, conversion multi-devises — sous forme de **domaine
  pur** (sans dépendance framework) avec tests unitaires. Le métier critique n'est jamais
  délégué à l'IA en production.
- **Persistance** : TypeORM. En dev/test, SQLite via **sql.js** (pur JS/WASM, sans natif ni
  Docker). En production, bascule vers **PostgreSQL** sans changer le code métier.
- **Montants** : toujours en **entiers d'unité mineure** (centimes), conforme OHADA ; devises
  sans centime (XOF/XAF) gérées explicitement.

### 3.2 Web — Next.js (`apps/web`)
- App Router, responsive desktop ↔ mobile. Client API centralisé (`lib/api.ts`) qui injecte le
  JWT et cible `NEXT_PUBLIC_API_URL`. Pages : tableau de bord, produits, assistant, financement,
  **admin** (abonnement), **plateforme** (Super Admin), développeurs, paramètres, et la route
  **publique** `/order/[linkId]` (formulaire de commande sans authentification).

### 3.3 Service IA — FastAPI (`services/ai`)
- Microservices indépendants derrière des interfaces d'abstraction côté NestJS
  (`OcrProvider`, `SttProvider`, assistant, scoring). Modèles interchangeables et **paresseux**
  (PaddleOCR/Whisper importés à la demande ; providers mock par défaut en test pour éviter les
  téléchargements lourds).
- Héberge le **scoring micro-crédit déterministe et explicable**, répliqué à l'identique côté
  NestJS (parité testée sur vecteurs canoniques) pour fonctionner aussi hors-ligne.

### 3.4 Mobile — React Native via Expo (`apps/mobile`)
- **Clean Architecture** (`data` / `domain` / `presentation`), navigation **Expo Router**, état
  applicatif **Zustand**, modèles immuables (types `readonly` TypeScript). Base locale **SQLite
  chiffrée (Drizzle ORM + Expo SQLite / SQLCipher)** = source de vérité. Tokens stockés via
  **`expo-secure-store`**. Repositories **offline-first** (appel REST puis repli déterministe
  local). Tests **Jest + React Native Testing Library + fast-check**.

### 3.5 Packages partagés (`packages`)
- `design-system` : tokens UI partagés mobile ↔ web. `shared-types` : contrats/DTO/types.

---

## 4. Interactions entre composants

### 4.1 API REST (clients ↔ backend)
Mobile et web consomment l'API REST NestJS. Authentification par **JWT** (`Authorization:
Bearer`) ; les intégrations tierces utilisent une **clé d'API** (`x-api-key`). Le contrat est
publié en **OpenAPI/Swagger** (`/docs`).

### 4.2 Synchronisation offline-first (mobile ↔ backend)
- Toutes les opérations s'enregistrent **d'abord en local**, instantanément. Les modifications
  sont mises en **file de sync persistante**.
- À la détection réseau : **upload** des modifs locales d'abord, puis **download** des mises à
  jour serveur. Batching + compression Gzip pour économiser la data.
- **Résolution de conflits** par règle métier : ventes → conserver les deux ; ajustement stock →
  last-write-wins + alerte ; fiche produit → merge des champs ; crédits → conserver les deux +
  alerte. Priorisation des ventes/mouvements de stock sur les rapports.

### 4.3 WhatsApp (clients finaux ↔ backend)
- Abstraction **`WhatsAppProvider`** : OpenWA en proto de dev, **Business API** officielle en
  cible — bascule sans toucher au métier. Notifications sortantes via une **outbox** avec retry.
- **Tunnels de commande** : un message en langage naturel est parsé et rapproché du catalogue,
  créant un **brouillon** que le commerçant confirme en un clic → vente. Un **lien de commande
  public** partageable ouvre un formulaire web qui crée une commande en attente.

### 4.4 Calcul du score de micro-crédit (backend ↔ IA)
- Le backend agrège les **features** du tenant (régularité et tendance des ventes, taux de
  retours, ruptures de stock, taux de remboursement, ancienneté).
- Le score (0..1000), le grade (A–E), la bande de risque, le plafond et la durée sont calculés
  par un **algorithme déterministe et explicable** (somme pondérée de facteurs normalisés ×
  facteur de maturité, arrondi demi-supérieur).
- La **même formule** est implémentée côté service IA (Python) et côté NestJS (TypeScript pur),
  garantissant un score **identique en ligne et hors-ligne** (parité vérifiée par tests partagés).

---

## 5. Mécanismes clés de sécurité

- **Isolation multi-tenant stricte** : chaque requête dérive le `tenantId` du **JWT**
  (`@TenantId()`), jamais d'une entrée client. Toutes les requêtes de données sont filtrées par
  tenant ; l'isolation est vérifiée par tests (tentative d'accès cross-tenant = échec attendu).
- **RBAC à 7 rôles** : `SUPER_ADMIN`, `PROPRIETAIRE`, `GESTIONNAIRE`, `CAISSIER`, `MAGASINIER`,
  `COMPTABLE`, `COMMERCIAL`. Appliqué par `RolesGuard` via `@Roles(...)`.
- **Gardes globales chaînées** : `ThrottlerGuard` (rate limiting) → `JwtAuthGuard`
  (authentification, routes ouvertes via `@Public()`) → `RolesGuard` (autorisation) →
  `FeatureGuard` (licence/plan).
- **Feature gating / licensing** : `@RequiresFeature(...)` + `FeatureGuard` restreignent les
  fonctionnalités payantes (IA, WhatsApp, API publique, agents, services financiers, webhooks,
  multi-boutiques) selon le plan Free/Pro/Enterprise. Le **frontend reflète** le gating
  (masquage/upsell) mais le **backend reste la source de vérité**.
- **Protection du Super Admin vis-à-vis des données financières** : les endpoints `/platform/*`
  sont réservés au `SUPER_ADMIN` et **n'exposent aucune donnée financière** des tenants (CA,
  ventes, montants, soldes). Garanti **par construction** (le service plateforme ne lit aucune
  entité financière) **et vérifié par test e2e** (la réponse ne contient aucun montant).
- **Chiffrement** : TLS 1.3 en transit (cible prod) ; AES-256 au repos (cible) ; base locale
  mobile chiffrée **SQLCipher** (Drizzle ORM + Expo SQLite) ; tokens mobiles dans
  **`expo-secure-store`**.
- **Pratiques** : OWASP Top 10 (A01/A02/A07), requêtes paramétrées (jamais de concaténation
  SQL), validation stricte des entrées (`class-validator`), clés d'API **hachées** (SHA-256),
  webhooks à vérification de signature/idempotence (anti-double-paiement), en-têtes `helmet`.
- **IA & données** : privacy-by-design ; protection contre le prompt injection ; aucune donnée
  d'un tenant exposée dans les réponses d'un autre ; conformité RGPD/OHADA.

---

## 6. Couche Intelligence multi-boutiques (Phase 13 — RAG, OCR, voice-first)

Cette couche, livrée par la spec `intelligent-stock-rag-ocr`, ajoute les capacités **IA-first**
par-dessus le socle existant **sans rien casser** (réutilisation de `StockService`, `Money`,
`FeatureGuard`, `SubscriptionsService`, `WhatsAppController`/`WhatsAppFunnelService`,
`SecureTokenStore`, `VoiceFirstTheme`).

### 6.1 RAG vectoriel (PDF/documents) & RAG structuré (SQL)

Deux moteurs de génération augmentée par récupération coexistent, tous deux côté serveur :

- **RAG vectoriel** (documents non structurés) — le Patron importe des `Document_Entreprise`
  (PDF, logos, profils, politiques). Le backend les **découpe en chunks**, génère des
  **embeddings** via le service IA et les stocke dans **PGVector** (PostgreSQL), chaque embedding
  étiqueté `tenant_id` + `store_id`. Une question vocale ou textuelle est embarquée puis confrontée
  au `Magasin_Vectoriel` par **recherche de similarité cosinus filtrée**, et le LLM rédige une
  réponse en français à partir des seuls chunks autorisés — sans halluciner hors périmètre.
- **RAG structuré** (données chiffrées) — une question métier en langage naturel (ex. « résumé des
  ventes à crédit en attente ») est traduite par le LLM en un **plan de requête structuré**, jamais
  en SQL brut. Le `SqlPlanValidator` produit un **SQL en lecture seule, paramétré**, avec
  `tenant_id` et `active_store_id` **toujours injectés comme paramètres liés** ; toute table ou
  opération hors liste blanche est refusée et journalisée.

### 6.2 Cloisonnement hermétique multi-boutiques

La sécurité repose sur un **filtre à double niveau**, appliqué côté serveur **avant tout accès**
aux données par un garde transversal (`CloisonnementGuard` + `AiScopeResolver`), en **échec fermé** :

```
Filtre = (tenant_id == Boss_ID) AND (store_id == active_store_id)
```

- Le **Vendeur** d'une boutique n'accède **qu'aux** embeddings et données `store_id` de sa
  boutique — son assistant n'a aucune mémoire d'une autre boutique.
- Le **Patron** (rôle `PROPRIETAIRE`) a un accès **transversal** : il peut changer d'`active_store_id`
  (persisté) et exécuter des **requêtes consolidées** limitées aux boutiques de **son** tenant.
- Toute tentative cross-tenant / cross-store est **refusée (403), ne retourne aucune donnée et est
  journalisée** au `Journal_Audit` immuable. Un `ResponseLeakGuard` supprime toute réponse qui
  référencerait un tenant étranger ; un `PromptSanitizer` neutralise les injections de prompt
  (contenu traité comme **donnée, jamais instruction**).

Ces invariants sont prouvés par property-based testing (récupération strictement cloisonnée,
rejet+audit cross-tenant/cross-store, requêtes consolidées limitées au tenant du Patron) et par
des tests e2e d'isolation.

### 6.3 Onboarding & alimentation du stock par OCR (mobile + WhatsApp)

- **Onboarding documentaire** : au premier enregistrement, un questionnaire à choix multiples
  recueille le profil de l'entreprise, avec ajout **facultatif** d'un logo et de documents qui
  **alimentent le RAG**. Enregistrement **local-first** (Stockage_Local + File_Sync).
- **OCR mobile** : depuis la gestion de stock, le commerçant **photographie ou importe** une
  facture (PDF/Excel) → `OcrService` appelle `POST /ai/ocr/invoice` → un **Brouillon_Alimentation**
  est construit. Un **écran de révision** affiche les articles extraits (nom, quantité, coût d'achat
  unitaire), propose un **rapprochement flou (Fuzzy_Match)** avec le catalogue local, et **bloque la
  validation** tant qu'un coût (`unitCostMinor`, en `Money`) manque. À la validation, un
  **Mouvement_Stock_IN** par article est écrit **localement d'abord** puis mis en File_Sync.
- **OCR via WhatsApp entrant** : le webhook vérifie la **signature HMAC avant tout traitement** et
  est **idempotent** (un `message_id` rejoué = no-op). L'expéditeur est identifié (tenant + boutique
  active) via son numéro ; une facture déclenche OCR → brouillon → **réponse WhatsApp automatique**
  récapitulant les articles + un **Lien_Confirmation à usage unique**. La confirmation par un
  commerçant autorisé crée les Mouvement_Stock_IN (avec résolution produit/coût), et toute seconde
  confirmation est refusée — **aucun doublon**.

### 6.4 Interface voice-first & patron de conception « Gatekeeper »

L'assistant vocal repose sur un invariant de **sûreté** : **aucune validation ni persistance n'a
lieu sans confirmation explicite**. Le flux « Gatekeeper » est :

```
voix → SaleDraft / Brouillon (intention reconnue) → confirmation explicite de l'utilisateur
     → commitConfirmedSale / Mouvement_Stock_IN (persistance locale d'abord, puis File_Sync)
```

La voix ne quitte jamais l'appareil sans nécessité : la capture parole→texte passe par
l'abstraction `SttProvider` (STT sur l'appareil ou cloud derrière interface), seul le **texte** est
transmis au backend, et la restitution passe par `TtsProvider`. **Accessibilité** : charte unifiée
**Teal/White/Navy** (`VoiceFirstColors`), contrastes **WCAG ≥ 4.5:1**, cibles tactiles **≥ 48 dp**
et **Bouton_Micro ≥ 96 dp** — vérifiés par des tests de composants (React Native Testing Library)
et un test de propriété de contraste (fast-check). Les tokens d'authentification sont masqués
(`SecureTokenStore` / `expo-secure-store`, `toString` masqué) et **jamais
journalisés** (propriété de non-fuite vérifiée).

### 6.5 Internet comme accélérateur, cœur métier toujours hors ligne

Les fonctions intelligentes (STT/TTS haute qualité, LLM, recherche vectorielle) s'exécutent **côté
serveur** et nécessitent Internet ; l'app n'envoie qu'audio/texte/image. Mais le **cœur** (ventes
manuelles, mouvements de stock) reste **100 % hors ligne** : aucune fonction intelligente ne bloque
le parcours métier. Au retour du réseau, la synchronisation met à jour le cloud qui nourrit le RAG.

### 6.6 Gating par abonnement

La fonctionnalité `rag_vectoriel` est gatée par plan : **Gratuit** (indisponible), **Pro**
(RAG documents jusqu'à **50 Mo**), **Enterprise** (illimité). Le gating est appliqué **côté serveur**
(`@RequiresFeature` + `FeatureGuard`) indépendamment du masquage frontend : un client qui se
comporterait comme « déverrouillé » est tout de même refusé (échec fermé, vérifié par e2e).

---

## 7. Guide de lancement & mise en production

- **Démarrage local** de chaque composant : voir le **README racine** (`README.md`) — section
  « Démarrage rapide ».
- **Recommandations de mise en production** : voir le **README racine** — section « Vers la
  production » (CI/CD, PostgreSQL managé, déploiement Docker/Kubernetes, serveurs IA).

---

## 8. Limites connues & suites possibles
- Providers externes encore en mode proto/mock par défaut (WhatsApp `log`, IA mock en test,
  billing forfaitaire) — abstractions prêtes pour bascule en V2 (Business API, Lago, modèles réels).
- Facturation réelle des abonnements (paiement, proration, essais) et enforcement de la
  suspension sur **toutes** les routes : hors périmètre MVP (documenté).
- Langues locales complètes (lingala/swahili/tshiluba) : préparées, non finalisées.
- Modèles IA lourds non committés : à monter via stockage objet / volume en production.
- **Couche intelligence** : les sélecteurs de fichiers mobiles s'appuient sur **`expo-image-picker`**
  (photo) et **`expo-document-picker`** (PDF/Excel) derrière des abstractions interchangeables ;
  la file d'attente OCR hors-ligne est **persistée** dans la base locale (Drizzle ORM + Expo SQLite).
  Embeddings PGVector réels servis par le service IA en production (mock déterministe en test).
