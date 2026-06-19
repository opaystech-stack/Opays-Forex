# Transfert de contexte — Espace Admin & Abonnements

> Document de passation pour le prochain agent / développeur.
> Il résume l'existant, fixe l'objectif de la prochaine étape (Espace Admin &
> Abonnements / Feature Flagging) et fournit un prompt d'amorçage prêt à copier-coller.

---

## 1. Résumé de l'existant

### 1.1 Produit
**OpaysBiz** (nom de code historique : *SmartBiz RDC*) est une plateforme SaaS de **gestion
commerciale intelligente** pour PME et commerçants de RDC et d'Afrique. Positionnement :
« Operating System du commerce africain » — ni simple POS, ni ERP classique.

Quatre piliers non négociables :
- **Offline-first** : le téléphone est la source de vérité, l'app fonctionne 100 % sans réseau.
- **IA-first** : réduire la saisie manuelle de +80 % (vocal, OCR, assistant, agents autonomes).
- **WhatsApp-natif** : notifications, prise de commande, facturation, catalogue.
- **Mobile-first + web responsive**, **français** d'abord, **Mobile Money**, **conforme OHADA**.

Principe directeur : **simplicité radicale** (vente en moins de 10 s, utilisable sans formation,
cible Android d'entrée de gamme).

### 1.2 Stack technique
| Couche | Techno | État |
|--------|--------|------|
| Backend API | NestJS (Node + TS) + TypeORM | Livré, testé |
| BDD (dev/test) | SQLite via **sql.js** (WASM, sans natif/Docker) ; PostgreSQL en prod (swappable) | OK |
| IA / ML | Python 3.11 + FastAPI (`services/ai/`) | Livré, testé |
| Web | Next.js 14.2.35 (React + TS), responsive | Livré, buildé |
| Mobile | Flutter (Android), Drift/SQLCipher, offline-first | Échafaudé, `flutter analyze` + tests verts |
| Cache/Queue (cible) | Redis + BullMQ | Non encore branché (providers mock/log) |
| Stockage objet (cible) | MinIO / S3 | Non encore branché |

### 1.3 Architecture backend (modules par domaine)
Assemblés dans `apps/backend/src/app.module.ts`. Modules présents :
`auth`, `health`, `products`, `stock`, `customers`, `sales`, `invoices`, `sync`, `stores`,
`transfers`, `employees`, `credits`, `credit-scoring`, `insurance`, `reference`,
`notifications`, `ai`, `analytics`, `agents`, `marketplace`, `whatsapp`, `order-links`,
`api-keys`, `webhooks`.

**Gardes globales (ordre d'exécution)** : `ThrottlerGuard` → `JwtAuthGuard` → `RolesGuard`
(déclarées via `APP_GUARD` dans `app.module.ts`). `helmet` appliqué en middleware (CSP off pour
une API JSON).

**Conventions d'auth** (dans `apps/backend/src/common/auth/`) :
- `@Public()` — ouvre une route (contourne le JwtAuthGuard).
- `@Roles(Role.X, ...)` — restreint par rôle ; vide = autorisé à tout authentifié.
- `@CurrentUser()` — injecte le payload JWT (`AuthUser`).
- `@TenantId()` — injecte le `tenantId` **issu du token** (jamais d'une entrée client) — clé de
  l'isolation multi-tenant.
- `AuthUser = { sub (userId), tenantId, role, phone }`.
- **RBAC 7 rôles** (`roles.enum.ts`) : `SUPER_ADMIN`, `PROPRIETAIRE`, `GESTIONNAIRE`,
  `CAISSIER`, `MAGASINIER`, `COMPTABLE`, `COMMERCIAL`.

**Entités auth actuelles** :
- `TenantEntity` : `id`, `name`, `createdAt` — **minimale** (pas encore de notion de plan/abonnement).
- `UserEntity` : `id`, `tenantId`, `name`, `phone` (unique), `passwordHash`, `role`, timestamps.

### 1.4 Bilan des phases (toutes livrées et testées)
- **Phase 1** — Socle backend & domaine métier cœur (produits, stock, ventes, valorisation FIFO/CMUP).
- **Phase 2** — Auth JWT (access+refresh, OTP), multi-tenant isolé, factures PDF (pdfkit), OpenAPI.
- **Phase 3** — Sync offline-first (backend) + app mobile Flutter échafaudée.
- **Phase 4** — Multi-boutiques, transferts inter-magasins, employés, crédits clients.
- **Phase 5** — WhatsApp & notifications (provider `log`, outbox, relances crédit, résumé patron).
- **Phase 6** — IA (FastAPI) : saisie vocale (NLU FR), OCR factures (PaddleOCR mock), assistant + intégration NestJS.
- **Phase 7** — Web Next.js responsive, prévisions de vente, durcissement (helmet, throttler).
- **Phase 8** — Agents IA autonomes (Recouvrement, Conseiller/réappro, Commercial) + Marketplace B2B.
- **Phase 9** — Tunnels de commande WhatsApp + Agent Convertisseur + **liens de commande publics**
  (`/order/[linkId]`, endpoint public non authentifié).
- **Phase 10** — API ouverte : clés d'API (hachées SHA-256, révocables, `ApiKeyGuard`), webhooks
  sortants (event-driven, livraisons tracées), Swagger `/docs`, section Développeurs (web).
- **Phase 11** — Services financiers : micro-crédit (scoring IA déterministe/explicable, **parité
  service IA ↔ NestJS offline** testée), micro-assurance (prime déterministe + souscription),
  **multi-pays/multi-devises** (USD/CDF/XOF/XAF/NGN/GHS, XOF/XAF sans centime, conversion sans
  dérive de flottant, référentiel pays : devise/langue/fuseau IANA/TVA).

---

## 2. Objectif de la prochaine étape — Espace Admin & Abonnements

L'objectif est de doter OpaysBiz d'une **couche d'administration** et d'une **gestion
d'abonnements / licences** permettant de commercialiser la plateforme en mode SaaS multi-paliers.
Trois chantiers complémentaires.

### (a) Merchant Admin (administration côté commerçant)
Espace permettant au **Propriétaire / Gestionnaire** d'un tenant de :
- gérer ses **boutiques** (création, paramètres, activation/désactivation) ;
- gérer ses **employés** et leurs rôles **par magasin** (un même utilisateur peut avoir des rôles
  différents selon le magasin) ;
- configurer les **agents IA** (activer/désactiver par tenant, paramétrer) ;
- consulter et gérer son **abonnement** (plan courant, quotas, renouvellement, historique).

### (b) Super Admin / Platform Admin (administration plateforme OpaysBiz)
Espace réservé au rôle `SUPER_ADMIN` (équipe OpaysBiz) pour :
- **piloter tous les tenants** (liste, recherche, statut, suspension) ;
- voir des **statistiques globales** (croissance, usage, santé plateforme) ;
- **gérer les plans et abonnements** (créer/éditer les plans, attribuer/modifier le plan d'un tenant).
- **Contrainte sécurité (steering `security.md`)** : le Super Admin **n'a PAS accès aux données
  financières sensibles** des tenants. À respecter strictement dans la conception des endpoints
  (séparer données opérationnelles d'administration vs données financières du commerçant).

### (c) Feature Flagging / Licensing (restriction par plan)
Mécanisme de **gating de fonctionnalités** selon le plan d'abonnement (ex. **Free / Pro /
Enterprise**), appliqué **côté NestJS ET côté frontend** :
- **Backend** : une garde/intercepteur (ex. `FeatureGuard` + décorateur `@RequiresFeature('ai.assistant')`)
  qui lit le plan du tenant et autorise/refuse l'accès aux capacités payantes (IA, WhatsApp,
  API publique, multi-boutiques, etc.). Doit s'intégrer **après** `JwtAuthGuard` (besoin du tenant)
  et cohabiter avec `RolesGuard`.
- **Frontend** (web + mobile) : masquer/désactiver les fonctionnalités non incluses dans le plan,
  afficher des invitations à upgrader. La source de vérité reste le backend (le frontend ne fait
  que refléter ; ne jamais se fier au seul gating client).
- Prévoir des **quotas** (ex. nombre de boutiques, d'utilisateurs, d'appels API/mois) et leur
  vérification.

### Pistes de modélisation (à raffiner dans la spec)
- Nouvelle entité `Plan` (code, nom, prix, liste de features incluses, quotas).
- Nouvelle entité `Subscription` (tenantId, planId, statut, dates début/fin, cycle).
- Enrichir `TenantEntity` (ou table dédiée) avec la référence au plan courant.
- `BillingProvider` (abstraction obligatoire, cf. steering tech) : forfait fixe au MVP →
  Lago en V2. Ne pas implémenter la facturation multi-paliers Lago sans validation (hors MVP).
- Catalogue de **features** centralisé (clé → plans qui l'incluent) pour piloter le gating.

### Démarche attendue (workflow par phase OpaysBiz)
1. Rédiger la spec `docs/phase_12_spec.md` (style : voir `docs/phase_11_spec.md`).
2. Implémenter par couche (backend → web → mobile).
3. Valider (builds + tests, cf. §3).
4. Mettre à jour `docs/roadmap.md`.
5. Proposer des **commits séparés par couche** (messages conventionnels sans accents).

---

## 3. Conventions & commandes (à respecter)

### Environnement
- **Windows / PowerShell** : séparateur de commandes `;` (jamais `&&`).
- Pour capturer la sortie de tests sans bruit stderr :
  `cmd /c "<commande> > %TEMP%\out.txt 2>&1"` puis lire le fichier.
- Ne **pas** lancer les serveurs de dev en commande bloquante (process d'arrière-plan ou humain).

### Backend (NestJS) — `apps/backend/`
- Build : `npm run build` (tsc).
- Tests unitaires : `npm test`.
- Tests e2e : `npm run test:e2e` (lancés avec `--runInBand`).
- En `NODE_ENV=test` : SQLite **en mémoire** (sql.js, `autoSave` off), Throttler quasi illimité,
  mocks déterministes (IA, WhatsApp = provider `log`, OCR/STT mock).
- **Multi-tenant** : toujours dériver le tenant via `@TenantId()` (jamais d'un body client).

### IA (FastAPI) — `services/ai/`
- Tests : `.venv\Scripts\python -m pytest`.
- Modèles lourds en **import paresseux**, providers mock par défaut. **Ne pas télécharger** de gros modèles.

### Web (Next.js) — `apps/web/`
- Build : `npx next build`.

### Mobile (Flutter) — `apps/mobile/`
- **SDK déjà installé à `C:\flutter`** (ne pas réinstaller ; préfixer le PATH si besoin).
- Valider via `flutter analyze` puis `flutter test`.

### Règles transverses
- **Montants** : entiers en **unité mineure** (centimes) ; XOF/XAF sans centime ; conversion sans
  dérive de flottant.
- **Commits** : uniquement sur demande explicite ; séparés par couche ; messages conventionnels
  (`feat(scope):`, `docs:`) **sans accents** (éviter les soucis d'encodage shell).
- **Sécurité** : secrets via env (`.env`, jamais commité ; `.env.example` fourni) ; requêtes
  paramétrées ; validation `class-validator` ; tout endpoint exposé doit être authentifié/contrôlé
  (signaler tout endpoint public).
- **Langue** : répondre en français, factuel et proportionné.

---

## 4. Texte d'introduction prêt à copier-coller (premier prompt du nouvel agent)

```
Contexte : Je travaille sur OpaysBiz, une plateforme SaaS de gestion commerciale intelligente
(RDC/Afrique), offline-first, IA-first et WhatsApp-natif. Le MVP et la vision long terme sont
livres : phases 1 a 11 completes, testees et committees (socle metier, auth JWT multi-tenant,
sync offline, multi-boutiques, WhatsApp/notifications, IA vocal/OCR/assistant, web Next.js,
agents IA + marketplace B2B, tunnels de commande WhatsApp + liens publics, API ouverte avec cles
d'API/webhooks/Swagger, services financiers micro-credit/assurance/multi-devises).

Lis d'abord docs/handover_admin_space.md (transfert de contexte complet), puis docs/roadmap.md,
docs/phase_11_spec.md, apps/backend/src/app.module.ts et apps/backend/src/common/auth/.

/goal Specifier, implementer et valider la Phase 12 d'OpaysBiz : Espace Admin & Abonnements.

Perimetre :
1. Merchant Admin : espace pour le Proprietaire/Gestionnaire d'un tenant (gerer boutiques,
   employes et roles par magasin, configuration des agents IA, gestion de son abonnement).
2. Super Admin / Platform Admin : espace reserve au role SUPER_ADMIN pour piloter tous les
   tenants, voir des statistiques globales et gerer les plans/abonnements. RAPPEL SECURITE :
   le Super Admin n'a PAS acces aux donnees financieres sensibles des tenants.
3. Feature Flagging / Licensing : restreindre les fonctionnalites payantes (IA, WhatsApp, API
   publique, multi-boutiques...) selon le plan (Free / Pro / Enterprise), cote NestJS (garde
   FeatureGuard + decorateur @RequiresFeature, integree apres JwtAuthGuard) ET cote frontend
   (masquage/upsell, le backend restant la source de verite). Prevoir des quotas.

Modelisation a raffiner : entites Plan et Subscription, reference au plan courant sur le tenant,
abstraction BillingProvider (forfait fixe au MVP, Lago differe en V2 - ne pas implementer Lago).

Demarche : spec docs/phase_12_spec.md (style phase_11) -> implementation par couche
(backend -> web -> mobile) -> validation (builds + tests) -> maj docs/roadmap.md -> proposer des
commits separes par couche (messages conventionnels sans accents). Respecte les conventions du
handover (PowerShell avec ;, montants en unite mineure, multi-tenant via @TenantId(), tests
backend npm test / npm run test:e2e --runInBand, web npx next build, IA pytest, Flutter a
C:\flutter avec flutter analyze + flutter test).
```
