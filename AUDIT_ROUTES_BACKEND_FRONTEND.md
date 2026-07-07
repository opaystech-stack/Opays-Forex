# Audit routes backend vs frontend web — OPAYSBIZ

> Date : 2026-07-07  
> Portée : `apps/backend` (NestJS, port 3000) vs `apps/web` (Next.js 14, port 3001) + tests Playwright (`apps/web/tests`).  
> Méthode : revue statique des contrôleurs, DTOs, entités TypeORM et du client API `lib/api.ts`. Aucune correction appliquée.

---

## 1. Résumé exécutif

| Indicateur | Valeur |
|------------|--------|
| Routes backend identifiées | ~62 endpoints répartis dans 27 contrôleurs |
| Appels API web identifiés dans `lib/api.ts` | 29 méthodes |
| Pages web utilisant `api.*` | 10 pages + `AuthProvider.tsx` |
| Incohérences critiques (CRITIQUE) | 4 |
| Incohérences majeures (MAJEUR) | 7 |
| Incohérences mineures (MINEUR) | 9 |
| Routes backend non exposées au web | ~18 endpoints majeurs |
| Appels web sans correspondance backend exacte | 6 |

---

## 2. Routes backend par contrôleur

| Module | Routes exposées | Garde remarquable |
|--------|-----------------|-------------------|
| `auth` | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me` | `@Public()` register/login/refresh |
| `products` | `POST/GET /products`, `GET /products/:id`, `PATCH /products/:id`, `DELETE /products/:id`, `GET /products/:id/stock` | Rôle PROPRIETAIRE/GESTIONNAIRE en écriture |
| `stock` | `POST /stock/movements` | Rôle MAGASINIER |
| `sales` | `POST/GET /sales`, `GET /sales/:id` | Aucun rôle explicite (tout utilisateur authentifié) |
| `customers` | `POST/GET /customers` | Aucun rôle explicite |
| `invoices` | `POST/GET /invoices`, `GET /invoices/:id`, `GET /invoices/:id/pdf` | Rôles encadrement/caisse |
| `stores` | `POST/GET /stores`, `GET /stores/:id`, `PATCH /stores/:id`, `GET /stores/:id/stock/:productId` | Écriture PROPRIETAIRE/GESTIONNAIRE |
| `transfers` | `POST/GET /transfers`, `GET /transfers/:id`, `POST /transfers/:id/ship/receive/cancel` | Rôle MAGASINIER |
| `employees` | `POST/GET /employees`, `GET /employees/:id`, `PATCH /employees/:id` | Écriture PROPRIETAIRE/GESTIONNAIRE |
| `expenses` | `GET /expenses`, `POST /expenses/:id/validate` | `CloisonnementGuard` + rôle COMPTABLE validation |
| `credits` | `POST/GET /credits`, `GET /credits/:id`, `POST /credits/:id/payments` | — |
| `credit-scoring` | `GET /credit-scoring/score`, `POST/GET /credit-scoring/applications` | `@RequiresFeature('financial_services')` |
| `insurance` | `GET /insurance/products`, `POST /insurance/quote`, `POST /insurance/policies`, `GET /insurance/policies`, `POST /insurance/policies/:id/cancel` | `@RequiresFeature('financial_services')` |
| `analytics` | `GET /analytics/dashboard`, `GET /analytics/sales-by-day`, `GET /analytics/forecast` | `dashboard` sans feature ; les deux autres `@RequiresFeature('advanced_reports')` |
| `subscriptions` | `GET /subscription/plans`, `GET /subscription`, `POST /subscription/change` | changement réservé PROPRIETAIRE |
| `platform-admin` | `GET /platform/stats`, `GET /platform/tenants`, `POST /platform/tenants/:id/plan/suspend/activate` | `@Roles(SUPER_ADMIN)` |
| `api-keys` | `POST/GET /api-keys`, `POST /api-keys/:id/revoke` | `@RequiresFeature('public_api')` |
| `webhooks` | `POST/GET /webhooks`, `POST /webhooks/:id/toggle`, `GET /webhooks/deliveries` | `@RequiresFeature('webhooks')` |
| `order-links` | `POST/GET /stores/order-links` (protégé) ; `GET /public/order-links/:linkId`, `POST /public/orders/:linkId` (public) | — |
| `ai` | `POST /ai/ocr/invoice`, `POST /ai/voice/sale`, `POST /ai/assistant/ask` | `@RequiresFeature('ai_assistant')` + rôles |
| `rag` | `POST /rag/documents`, `GET /rag/documents`, `GET /rag/usage`, `POST /rag/ask` | `@RequiresFeature('rag_vectoriel')` / `CloisonnementGuard` |
| `ai-ask` | `POST /ai/ask` | `CloisonnementGuard` + `@RequiresFeature('ai_assistant')` |
| `reference` | `GET /reference/countries`, `GET /reference/fx` | — |
| `marketplace` | `POST/GET /marketplace/listings`, `GET /marketplace/listings/mine`, `POST/GET /marketplace/orders`, `GET /marketplace/orders/received`, `POST /marketplace/orders/:id/status` | Aucun rôle explicite |
| `notifications` | `POST /notifications/run-credit-reminders`, `POST /notifications/run-daily-summary`, `GET /notifications/messages` | — |
| `sync` | `POST /sync/push`, `GET /sync/pull` | — |
| `whatsapp` | `POST /whatsapp/webhook`, `POST /whatsapp/inbound`, `GET /whatsapp/orders`, `GET /whatsapp/orders/:id`, `POST /whatsapp/orders/:id/confirm/cancel` | `@RequiresFeature('whatsapp')` |
| `agents` | `GET /agents`, `POST /agents/:key/toggle`, `POST /agents/:key/run` | `@RequiresFeature('ai_agents')` |
| `health` | `GET /health`, `GET /health/live` | `@Public()` |
| `stock-feed` | `GET /stock-feed/confirm/:token`, `POST /stock-feed/confirm/:token` | — |

---

## 3. Inventaire des appels frontend (`lib/api.ts`)

| Méthode frontend | Route appelée | Page(s) consommatrice(s) |
|------------------|---------------|--------------------------|
| `api.login` | `POST /auth/login` | `login/page.tsx` |
| `api.register` | `POST /auth/register` | `register/page.tsx` |
| `api.me` | `GET /auth/me` | `AuthProvider.tsx` |
| `api.dashboard` | `GET /analytics/dashboard` | `dashboard/page.tsx` |
| `api.forecast` | `GET /analytics/forecast?days=...` | `dashboard/page.tsx` |
| `api.products` | `GET /products` | `products/page.tsx` |
| `api.createProduct` | `POST /products` | `products/page.tsx` |
| `api.assistantAsk` | `POST /ai/assistant/ask` | `assistant/page.tsx`, `dashboard.spec.ts` |
| `api.createApiKey` | `POST /api-keys` | `developers/page.tsx` |
| `api.listApiKeys` | `GET /api-keys` | `developers/page.tsx` |
| `api.revokeApiKey` | `POST /api-keys/:id/revoke` | `developers/page.tsx` |
| `api.listWebhooks` | `GET /webhooks` | `developers/page.tsx` |
| `api.createWebhook` | `POST /webhooks` | `developers/page.tsx` |
| `api.toggleWebhook` | `POST /webhooks/:id/toggle` | non utilisé dans les pages auditées |
| `api.getSubscription` | `GET /subscriptions` | `admin/page.tsx` |
| `api.listPlans` | `GET /subscriptions/plans` | `admin/page.tsx` |
| `api.changePlan` | `POST /subscriptions/plan` | `admin/page.tsx` |
| `api.listCountries` | `GET /reference/countries` | non utilisé dans les pages auditées |
| `api.getFxRate` | `GET /reference/fx-rate?from=...&to=...` | non utilisé dans les pages auditées |
| `api.creditScore` | `GET /credits/score` | `financing/page.tsx` |
| `api.applyLoan` | `POST /credits/loans` | `financing/page.tsx` |
| `api.listLoanApplications` | `GET /credits/loans` | `financing/page.tsx` |
| `api.insuranceProducts` | `GET /insurance/products` | `financing/page.tsx` |
| `api.quoteInsurance` | `POST /insurance/quote` | `financing/page.tsx` |
| `api.listPolicies` | `GET /insurance/policies` | `financing/page.tsx` |
| `api.subscribeInsurance` | `POST /insurance/subscribe` | `financing/page.tsx` |
| `api.platformStats` | `GET /platform/stats` | `platform/page.tsx` |
| `api.platformTenants` | `GET /platform/tenants` | `platform/page.tsx` |
| `api.platformSetPlan` | `POST /platform/tenants/:id/plan` | `platform/page.tsx` |
| `api.platformSuspend` | `POST /platform/tenants/:id/suspend` | `platform/page.tsx` |
| `api.platformActivate` | `POST /platform/tenants/:id/activate` | `platform/page.tsx` |
| `publicApi.getLink` | `GET /public/order-links/:linkId` | `order/[linkId]/page.tsx` |
| `publicApi.submitOrder` | `POST /public/orders/:linkId` | `order/[linkId]/page.tsx` |

---

## 4. Problèmes identifiés (classés par sévérité)

### 🔴 CRITIQUE

#### C1 — `api.creditScore()` appelle `/credits/score` qui n'existe pas
- **Fichier / ligne** : `apps/web/lib/api.ts:286`
- **Détail** : le frontend appelle `GET /credits/score`. Le contrôleur `credits.controller.ts` n'expose pas ce chemin ; le scoring est sur `GET /credit-scoring/score` (`credit-scoring.controller.ts:14`).
- **Impact** : la page Financement affiche un score vide/erreur 404.
- **Suggestion** : remplacer par `api.creditScore() => request<CreditScoreResult>('/credit-scoring/score')`.

#### C2 — `api.applyLoan()` appelle `/credits/loans` qui n'existe pas
- **Fichier / ligne** : `apps/web/lib/api.ts:287`
- **Détail** : le frontend appelle `POST /credits/loans`. Le backend expose `POST /credit-scoring/applications` (`credit-scoring.controller.ts:21`) et `POST /credits` (`credits.controller.ts:11`). Le DTO attendu par le backend est `CreateLoanApplicationDto` avec `requestedAmountMinor` (pas `amountMinor`).
- **Impact** : toute demande de micro-crédit échoue en 404 ; de plus le champ envoyé est `amountMinor` au lieu de `requestedAmountMinor`.
- **Suggestion** : utiliser `POST /credit-scoring/applications` avec le payload `{ requestedAmountMinor, currency?, purpose?, durationDays? }` et aligner le DTO backend si `purpose`/`durationDays` doivent être persistés.

#### C3 — `api.listLoanApplications()` appelle `/credits/loans` qui n'existe pas
- **Fichier / ligne** : `apps/web/lib/api.ts:288`
- **Détail** : le frontend appelle `GET /credits/loans`. Le backend expose `GET /credit-scoring/applications` (`credit-scoring.controller.ts:28`).
- **Impact** : l'historique des demandes de crédit ne charge jamais.
- **Suggestion** : remplacer par `GET /credit-scoring/applications`.

#### C4 — `api.subscribeInsurance()` appelle `/insurance/subscribe` qui n'existe pas
- **Fichier / ligne** : `apps/web/lib/api.ts:292`
- **Détail** : le frontend appelle `POST /insurance/subscribe`. Le backend expose `POST /insurance/policies` (`insurance.controller.ts:27`). Le DTO backend `SubscribeDto` attend `productCode`, `insuredAmountMinor`, `termDays` (OK) mais le frontend envoie aussi `currency` alors que le backend déduit la devise du produit.
- **Impact** : souscription assurance échoue en 404.
- **Suggestion** : remplacer par `POST /insurance/policies` et retirer `currency` du payload envoyé.

---

### 🟠 MAJEUR

#### M1 — `api.changePlan()` appelle `/subscriptions/plan` au lieu de `/subscription/change`
- **Fichier / ligne** : `apps/web/lib/api.ts:281`
- **Détail** : le frontend appelle `POST /subscriptions/plan`. Le contrôleur `subscriptions.controller.ts` expose `POST /subscription/change` (`ligne 26`).
- **Impact** : le changement de plan depuis la page Admin échoue en 404.
- **Suggestion** : corriger l'URL en `/subscription/change`.

#### M2 — `api.getSubscription()` appelle `/subscriptions` au lieu de `/subscription`
- **Fichier / ligne** : `apps/web/lib/api.ts:279`
- **Détail** : le frontend appelle `GET /subscriptions`. Le backend expose `GET /subscription` (`subscriptions.controller.ts:20`).
- **Impact** : la page Admin ne récupère jamais l'abonnement courant (404).
- **Suggestion** : corriger l'URL en `/subscription`.

#### M3 — `api.listPlans()` appelle `/subscriptions/plans` au lieu de `/subscription/plans`
- **Fichier / ligne** : `apps/web/lib/api.ts:280`
- **Détail** : le frontend appelle `GET /subscriptions/plans`. Le backend expose `GET /subscription/plans` (`subscriptions.controller.ts:14`).
- **Impact** : catalogue des plans inaccessible (404).
- **Suggestion** : corriger l'URL en `/subscription/plans`.

#### M4 — `api.getFxRate()` appelle `/reference/fx-rate` au lieu de `/reference/fx`
- **Fichier / ligne** : `apps/web/lib/api.ts:284`
- **Détail** : le frontend appelle `GET /reference/fx-rate?from=...&to=...`. Le backend expose `GET /reference/fx` (`reference.controller.ts:16`).
- **Impact** : taux de change inaccessible (404).
- **Suggestion** : corriger l'URL en `/reference/fx`.

#### M5 — Payload `api.createProduct()` incomplet vs entité `ProductEntity`
- **Fichier / ligne** : `apps/web/lib/api.ts:262` ; `products/page.tsx:53-56`
- **Détail** : le frontend envoie `{ name, sellingPriceMinor, currency }`. L'entité `ProductEntity` (`product.entity.ts:11-20`) définit `sku` comme `@Column('varchar')` non nullable et un index unique `[tenantId, sku]`. Le DTO `CreateProductDto` le marque optionnel (`@IsOptional()`), mais le service génère-t-il un SKU par défaut ? Si `sku` est null/undefined en base, l'insertion TypeORM échoue ou duplique l'index unique.
- **Impact** : risque d'erreur 500 à la création de produit ou de conflit d'unicité si plusieurs produits sans SKU.
- **Suggestion** : rendre `sku` obligatoire côté frontend ou garantir un SKU auto-généré côté backend (UUID court) avant l'insertion.

#### M6 — Type `LoanApplication` frontend ne correspond pas à l'entité backend
- **Fichier / ligne** : `apps/web/lib/api.ts:181-191` ; `apps/backend/src/credit-scoring/loan-application.entity.ts:1-41`
- **Détail** : l'interface web définit `purpose: string` et `durationDays: number`. L'entité backend `LoanApplicationEntity` n'a ni `purpose` ni `durationDays`. Le DTO `CreateLoanApplicationDto` ne les requiert pas non plus.
- **Impact** : données métier perdues ; le frontend affiche des champs (`purpose`, `durationDays`) que le backend ignore.
- **Suggestion** : ajouter `purpose` et `durationDays` à l'entité et au DTO backend, ou les retirer de l'interface frontend.

#### M7 — `api.assistantAsk()` vs double route AI (`/ai/assistant/ask` et `/ai/ask`)
- **Fichier / ligne** : `apps/web/lib/api.ts:263-266` ; `ai.controller.ts:79` ; `ai-ask.controller.ts:32`
- **Détail** : le frontend appelle `POST /ai/assistant/ask` (AiController, rôles encadrement/caisse/commercial). Il existe aussi `POST /ai/ask` (AiAskController, routeur sémantique RAG). Les deux fonctionnalités se chevauchent et peuvent prêter à confusion.
- **Impact** : l'assistant du dashboard utilise `/ai/assistant/ask`, tandis que la barre de recherche unifiée devrait utiliser `/ai/ask`. Risque de divergence de comportement.
- **Suggestion** : unifier sous `/ai/ask` pour le web, ou documenter clairement que `/ai/assistant/ask` est un endpoint legacy/simple.

---

### 🟡 MINEUR

#### m1 — `api.toggleWebhook()` déclaré mais jamais utilisé
- **Fichier / ligne** : `apps/web/lib/api.ts:277`
- **Détail** : méthode exposée dans le client API mais aucune page web ne l'appelle (la page Développeurs affiche les webhooks sans action toggle).
- **Impact** : code mort côté UI.
- **Suggestion** : ajouter un interrupteur actif/inactif par webhook ou supprimer la méthode du client.

#### m2 — `api.listCountries()` et `api.getFxRate()` non utilisés
- **Fichier / ligne** : `apps/web/lib/api.ts:283-284`
- **Détail** : les helpers de localisation existent mais aucune page web ne les consomme.
- **Impact** : code mort.
- **Suggestion** : supprimer du client ou intégrer dans les paramètres/settings.

#### m3 — `formatMoney(minor, currency = 'USD')` ignore les devises sans centime
- **Fichier / ligne** : `apps/web/lib/api.ts:316-322`
- **Détail** : le frontend divise toujours par 100. Pour `XOF`/`XAF`, `minorUnitDigits` vaut 0 côté backend (`money.ts:22-26`). Un montant de 170000 XOF sera affiché « 1700,00 XOF » au lieu de « 170000 XOF ».
- **Impact** : affichage monétaire incorrect pour les pays CFA.
- **Suggestion** : utiliser `minorUnitDigits(currency)` du package partagé (à exposer) ou recoder la logique par devise.

#### m4 — `toMinor()` ne tient pas compte des devises sans centime
- **Fichier / ligne** : `apps/web/lib/api.ts:324-326`
- **Détail** : `toMinor` multiplie toujours par 100. Pour XOF/XAF, l'utilisateur saisit des unités entières et ne doit pas multiplier.
- **Impact** : montants XOF/XAF multipliés par 100 par erreur.
- **Suggestion** : accepter `currency` en paramètre et utiliser `minorUnitDigits`.

#### m5 — Tests E2E `public-order.spec.ts` masquent un numéro de téléphone
- **Fichier / ligne** : `apps/web/tests/public-order.spec.ts:26`
- **Détail** : le test remplit `+243****5678` (10 chiffres après l'indicatif). Le backend ne valide pas ce champ, mais le helper `uniquePhone()` génère 9 chiffres après +243.
- **Impact** : faible, mais incohérence de format de téléphone entre test et DTO (`MinLength(6)`).
- **Suggestion** : normaliser le format attendu (E.164) et valider côté backend.

#### m6 — Test `login.spec.ts` utilise un téléphone invalide (`+243****9999`)
- **Fichier / ligne** : `apps/web/tests/login.spec.ts:28`
- **Détail** : le test simule un échec de connexion avec un numéro contenant des astérisques. Le backend (`LoginDto`) n'applique aucune validation de format de téléphone, seulement `@IsString()`.
- **Impact** : le test repose sur l'absence de compte plutôt que sur une validation. Si un jour la validation est ajoutée, le test passera de 401 à 400.
- **Suggestion** : commenter le test pour qu'il documente l'erreur attendue (401) ou utiliser un numéro syntaxiquement valide mais inexistant.

#### m7 — `AuthProvider.tsx` : `PUBLIC_PATHS` contient `/order` sans le rendre dynamique
- **Fichier / ligne** : `apps/web/app/components/AuthProvider.tsx:26-29`
- **Détail** : `/order` est autorisé mais pas `/order/[linkId]`. Heureusement la fonction `isPublicPath` teste `pathname.startsWith(p)` pour `p !== '/'`, donc `/order/xxx` est bien couvert.
- **Impact** : logique correcte mais peu claire ; ajouter `/order/[linkId]` explicitement améliorerait la lisibilité.
- **Suggestion** : commenter ou ajouter `/order/[linkId]` dans la liste.

#### m8 — `InsurancePolicy` frontend contient `validUntil` mais backend `startDate`/`endDate`
- **Fichier / ligne** : `apps/web/lib/api.ts:208-217` ; `insurance-policy.entity.ts:33-38`
- **Détail** : l'interface web attend `validUntil: string`. L'entité backend expose `startDate` et `endDate`. Le service `listPolicies` renvoie l'entité telle quelle.
- **Impact** : affichage de la date de validité absent ou vide.
- **Suggestion** : mapper `validUntil` sur `endDate` dans l'interface frontend ou renommer le champ côté backend.

#### m9 — `CreateApiKeyResponse` frontend attend `key` mais backend non audité
- **Fichier / ligne** : `apps/web/lib/api.ts:125-130`
- **Détail** : l'interface attend un champ `key` (secret affiché une seule fois). Le DTO backend `api-key.dto.ts` ne contient que `name`. Il faut vérifier que le service renvoie bien le secret dans la réponse.
- **Impact** : si le backend ne renvoie pas `key`, le frontend affiche `undefined`.
- **Suggestion** : auditer `api-keys.service.ts` et, si nécessaire, ajouter un DTO de réponse explicite.

---

## 5. Routes backend majeures non utilisées par le frontend web

| Route backend | Usage probable | Statut web |
|---------------|----------------|------------|
| `POST /sales` | Caisse / point de vente | Non implémenté |
| `GET /sales`, `GET /sales/:id` | Historique des ventes | Non implémenté |
| `POST /customers` | Ajout client | Non implémenté |
| `GET /customers` | Liste clients | Non implémenté |
| `POST /invoices`, `GET /invoices` | Facturation | Non implémenté |
| `POST /stock/movements` | Mouvements de stock | Non implémenté |
| `POST /stores`, `GET /stores` | Multi-boutique | Non implémenté |
| `POST /transfers` | Transferts de stock | Non implémenté |
| `POST /employees` | Employés | Non implémenté |
| `GET /expenses` | Dépenses | Non implémenté |
| `POST /ai/ocr/invoice`, `POST /ai/voice/sale` | OCR/vocal IA | Non implémenté |
| `POST /rag/documents`, `GET /rag/usage` | RAG vectoriel | Non implémenté |
| `POST /marketplace/listings`, etc. | Marketplace B2B | Non implémenté |
| `POST /credits`, `GET /credits/:id`, `POST /credits/:id/payments` | Crédits clients | Non implémenté |
| `POST /sync/push`, `GET /sync/pull` | Sync mobile | Non implémenté |
| `POST /notifications/run-credit-reminders`, etc. | Notifications | Non implémenté |

---

## 6. Alignement DTO / entités — anomalies remarquables

| Entité / DTO | Anomalie | Sévérité |
|--------------|----------|----------|
| `CreateProductDto.sku` optionnel vs `ProductEntity.sku` NOT NULL | Risque d'erreur DB | MAJEUR |
| `LoanApplicationEntity` manque `purpose` et `durationDays` | Perte de données | MAJEUR |
| `InsurancePolicyEntity` a `startDate`/`endDate`, frontend attend `validUntil` | Affichage cassé | MINEUR |
| `CreateLoanApplicationDto` n'a pas de `currency` obligatoire mais l'entité `currency` est NOT NULL | Backend déduit la devise OK | — |
| `SaleEntity.lines` est `OneToMany(..., { eager: true })` | OK, mais le frontend ne consomme pas les ventes | — |
| `ExpenseEntity.amountMinor` est `bigint` avec transformer | OK, mais non exposé au web | — |
| `OrderLinkEntity` a `productName`, `unitPriceMinor`, `currency` | OK, utilisé par la page publique | — |

---

## 7. Tests Playwright

| Fichier | Couverture | Remarque |
|---------|------------|----------|
| `login.spec.ts` | Connexion OK/KO | Numéro invalide avec astérisques (voir m6) |
| `landing.spec.ts` | Landing + redirections | OK |
| `dashboard.spec.ts` | Dashboard + assistant IA | Appelle implicitement `assistantAsk` via l'UI |
| `public-order.spec.ts` | Tunnel de commande public | Crée un lien via `POST /stores/order-links` (helper), conforme au backend |
| `helpers.ts` | Inscription, création produit, lien de commande | Appelle `/auth/register`, `/products`, `/stores/order-links` — tous conformes |

**Anomalie E2E notable** : les tests ne couvrent aucun des modules en erreur critique du frontend (`/credits/score`, `/credits/loans`, `/subscriptions/plan`, etc.). Les tests passent actuellement probablement grâce au plan par défaut `ENTERPRISE` et aux routes qu'ils utilisent effectivement (dashboard, login, public order).

---

## 8. Recommandations prioritaires

1. **Corriger immédiatement les 4 routes CRITIQUES** : `creditScore`, `applyLoan`, `listLoanApplications`, `subscribeInsurance`.
2. **Corriger les 4 routes MAJEURES** : `changePlan`, `getSubscription`, `listPlans`, `getFxRate` (toutes simples substitutions d'URL).
3. **Ajouter `sku` obligatoire** ou générer un SKU par défaut côté backend pour éviter les erreurs DB.
4. **Aligner `LoanApplication`** : ajouter `purpose`/`durationDays` en base ou les retirer du frontend.
5. **Corriger `formatMoney` / `toMinor`** pour supporter XOF/XAF (0 décimales).
6. **Unifier les routes assistant** ou documenter la distinction `/ai/assistant/ask` vs `/ai/ask`.
7. **Étendre les tests E2E** aux pages Admin, Développeurs et Financement pour détecter les 404 listés ci-dessus.

---

*Fin du rapport.*
