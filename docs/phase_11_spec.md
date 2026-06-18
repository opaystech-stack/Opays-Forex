# Phase 11 — Services financiers & expansion (multi-pays)

## Objectif
Étendre OpaysBiz vers les **services financiers** et l'**expansion régionale** :
1. **Micro-crédit** avec **moteur de scoring IA** (santé financière du tenant à partir de son
   historique de ventes, retours et gestion de stock).
2. **Micro-assurance** (types de couverture, calcul de prime, souscription).
3. **Multi-pays & multi-devises** : devises et normes fiscales d'Afrique de l'Ouest/Centrale,
   fuseaux horaires, langues locales.

### Critères de succès (DoD)
- `npm run build` (backend + web) passe ; `pytest` (service IA) vert ; `flutter analyze` propre
  (compilation Flutter validée si SDK disponible).
- Le **score de crédit** est **déterministe et explicable** : le service IA (Python) et le mock
  NestJS produisent **le même score** pour les mêmes entrées (parité testée).
- Une **conversion de devise** (ex. USD→XOF) est exacte en unités mineures, sans dérive de
  flottant ; devise non supportée rejetée.
- Une **demande de crédit** renvoie score + plafond + facteurs ; une **souscription d'assurance**
  calcule une prime déterministe et crée une police `ACTIVE`.
- Le **cloisonnement multi-tenant** est respecté sur tous les nouveaux endpoints.

---

## 1. Multi-pays & multi-devises (fondation — `apps/backend/src/common`)

### 1.1 Devises (`common/domain/money.ts` — extension)
Étendre `Currency` aux devises cibles (montants toujours en **unités mineures entières**) :

| Devise | Code | Zone | Subdivision (minor) |
|--------|------|------|---------------------|
| Dollar US | `USD` | référence | 100 |
| Franc congolais | `CDF` | RDC | 100 |
| Franc CFA Ouest (BCEAO) | `XOF` | UEMOA | 1 (pas de centime) |
| Franc CFA Central (BEAC) | `XAF` | CEMAC | 1 (pas de centime) |
| Naira | `NGN` | Nigeria | 100 |
| Cedi | `GHS` | Ghana | 100 |

- `SUPPORTED_CURRENCIES` mis à jour ; `minorUnitDigits(currency)` ⇒ nombre de décimales
  (0 pour XOF/XAF, 2 sinon). `formatMoney` doit en tenir compte.

### 1.2 Conversion de devise (`common/domain/currency.ts` — nouveau, logique pure)
- `FxRate` : taux exprimé en **micro-unités** (rate × 1_000_000, entier) pour éviter les flottants.
- `convertMinor(amountMinor, from, to, rateMicro): number` — convertit en tenant compte des
  digits mineurs de chaque devise, arrondi **demi-supérieur** déterministe ; `from === to` ⇒
  identité ; rate ≤ 0 ⇒ erreur.
- Table de taux de démonstration (`DEMO_FX_RATES`) pour le MVP (substituable par un provider live
  en V2). Conversion `A→B→C` cohérente à l'arrondi près (test de propriété).

### 1.3 Registre pays (`common/domain/countries.ts` — nouveau)
`CountryProfile` : `code` (ISO-2), `name`, `defaultCurrency`, `defaultLocale` (`fr`/`en`),
`timezone` (IANA), `vatRatePercent`, `taxIdLabel`.

| Pays | code | devise | locale | timezone | TVA |
|------|------|--------|--------|----------|-----|
| RD Congo | CD | CDF | fr | Africa/Kinshasa | 16 |
| Côte d'Ivoire | CI | XOF | fr | Africa/Abidjan | 18 |
| Sénégal | SN | XOF | fr | Africa/Dakar | 18 |
| Cameroun | CM | XAF | fr | Africa/Douala | 19.25 |
| Nigeria | NG | NGN | en | Africa/Lagos | 7.5 |
| Ghana | GH | GHS | en | Africa/Accra | 15 |

- `getCountry(code)` ⇒ profil ou erreur ; `listCountries()`.
- `vatAmountMinor(baseMinor, vatRatePercent)` : TVA en unités mineures (arrondi déterministe).

### 1.4 Fuseaux horaires (`common/domain/time-zone.ts` — nouveau)
- `startOfBusinessDayUtc(now, tzOffsetMinutes): Date` et `endOfBusinessDayUtc(...)` — bornes du
  « jour commercial » dans le fuseau du magasin, en UTC, pour des agrégats analytiques corrects
  multi-pays. Logique pure et testée (pas de dépendance lourde ; offset en minutes au MVP).

### 1.5 Endpoint référentiel
- `GET /reference/countries` (JWT) ⇒ liste des `CountryProfile`.
- `GET /reference/fx?from=USD&to=XOF` (JWT) ⇒ `{ from, to, rateMicro }`.
- Module `reference` (`apps/backend/src/reference/`).

---

## 2. Micro-crédit — moteur de scoring IA

### 2.1 Contrat de scoring (partagé service IA ↔ NestJS)
Requête (features dérivées de l'historique du tenant) :
```json
{
  "monthly_sales_minor": [120000, 130000, 0, 150000, ...],
  "returns_rate": 0.04,
  "stockout_rate": 0.10,
  "credit_repayment_rate": 0.92,
  "months_active": 14,
  "currency": "USD"
}
```
Réponse :
```json
{
  "score": 742,
  "grade": "B",
  "risk_band": "low",
  "max_loan_minor": 450000,
  "recommended_term_days": 60,
  "factors": [
    { "name": "ventes_regulieres", "impact": 0.30, "value": 0.81 },
    { "name": "tendance_ventes", "impact": 0.20, "value": 0.65 },
    { "name": "taux_retours", "impact": 0.15, "value": 0.96 },
    { "name": "rupture_stock", "impact": 0.15, "value": 0.90 },
    { "name": "remboursement_credit", "impact": 0.20, "value": 0.92 }
  ]
}
```

### 2.2 Algorithme (déterministe, explicable — PAS de boîte noire)
Score sur **0..1000** = 1000 × Σ(poids × feature_normalisée), avec :
- `ventes_regulieres` (poids 0.30) : régularité du chiffre (1 − coefficient de variation borné).
- `tendance_ventes` (poids 0.20) : pente normalisée des ventes mensuelles (croissance → haut).
- `taux_retours` (poids 0.15) : `1 − returns_rate`.
- `rupture_stock` (poids 0.15) : `1 − stockout_rate`.
- `remboursement_credit` (poids 0.20) : `credit_repayment_rate`.
- Pénalité d'ancienneté : si `months_active < 6`, facteur de confiance réduit (score × maturité).
- **Grade** : A (≥800), B (≥650), C (≥500), D (≥350), E (<350). **risk_band** : low (A/B),
  medium (C), high (D/E).
- **max_loan_minor** : multiple du CA mensuel moyen pondéré par le grade (ex. A=1.5×, B=1.0×,
  C=0.5×, D/E=0). **recommended_term_days** : 90 (A), 60 (B), 30 (C), 0 (D/E).
- Toutes les features sont bornées dans [0,1]. Entrées invalides ⇒ erreur 400/ValueError.

### 2.3 Service IA (`services/ai/app`)
- Module `scoring.py` : fonction pure `score_credit(features) -> dict`.
- Endpoint `POST /credit/score` dans `main.py` (modèle Pydantic `CreditScoreRequest`).
- Tests `tests/test_scoring.py` (cas nominal, bornes, entrées invalides, **vecteurs de parité**
  partagés avec NestJS).

### 2.4 Backend NestJS (`apps/backend/src/credit-scoring/`)
- **Domaine pur** `domain/credit-score.ts` : réplique exacte de l'algorithme Python (offline-first :
  fonctionne sans le service IA). `domain/credit-score.spec.ts` couvre les **mêmes vecteurs de
  parité** que `test_scoring.py`.
- Étendre `AiProvider` : `scoreCredit(features): Promise<CreditScoreResult>`.
  - `MockAiProvider.scoreCredit` ⇒ appelle le domaine pur TS (déterministe, hors-ligne, tests).
  - `HttpAiProvider.scoreCredit` ⇒ relaie `POST /credit/score` (snake_case ↔ camelCase).
- `CreditScoringService` : agrège les features du tenant (ventes mensuelles via `SaleEntity`,
  taux de remboursement via `credits`, ancienneté) puis appelle le provider.
- Entité `LoanApplicationEntity` : `id, tenantId, requestedAmountMinor, currency, score, grade,
  maxLoanMinor, recommendedTermDays, status (SCORED|APPROVED|REJECTED|DISBURSED), factorsJson,
  createdAt`.
- Endpoints (JWT, rôles Propriétaire/Gestionnaire/Comptable) :
  - `GET /credit-scoring/score` ⇒ score courant du tenant (features auto-dérivées).
  - `POST /credit-scoring/applications` ⇒ crée une demande (montant souhaité), calcule le score,
    décide `APPROVED`/`REJECTED` selon plafond.
  - `GET /credit-scoring/applications` ⇒ historique des demandes du tenant.

---

## 3. Micro-assurance (`apps/backend/src/insurance/`)

### 3.1 Domaine pur (`domain/insurance-math.ts`)
- Couvertures : `STOCK_DAMAGE`, `THEFT`, `CREDIT_DEFAULT`, `BUSINESS_INTERRUPTION`.
- `quotePremiumMinor({ coverageType, insuredAmountMinor, termDays, riskBand })` :
  prime = `insuredAmount × baseRate(coverageType) × riskFactor(riskBand) × (termDays/365)`,
  en unités mineures, arrondi déterministe, ≥ prime plancher. `baseRate` et `riskFactor` sont des
  constantes documentées (table). Entrées invalides ⇒ erreur. Tests `insurance-math.spec.ts`.

### 3.2 Entités
- `InsuranceProductEntity` : `code, name, coverageType, currency, baseRateMicro, minPremiumMinor,
  active`. Catalogue **seedé** au démarrage (par tenant ou global lecture seule).
- `InsurancePolicyEntity` : `id, tenantId, productCode, coverageType, currency, insuredAmountMinor,
  premiumMinor, termDays, startDate, endDate, status (QUOTED|ACTIVE|LAPSED|CANCELLED), createdAt`.

### 3.3 Endpoints (JWT)
- `GET /insurance/products` ⇒ catalogue.
- `POST /insurance/quote` `{ productCode, insuredAmountMinor, termDays }` ⇒ prime (réutilise le
  `risk_band` du scoring du tenant). Aucune persistance.
- `POST /insurance/policies` ⇒ souscription (police `ACTIVE`, prime figée).
- `GET /insurance/policies` ⇒ polices du tenant.
- `POST /insurance/policies/:id/cancel` ⇒ statut `CANCELLED`.

---

## 4. Frontend Web (`apps/web/`)

### 4.1 Client API (`lib/api.ts`)
Ajouter : `creditScore()`, `createLoanApplication(amountMinor, currency)`, `listLoanApplications()`,
`insuranceProducts()`, `insuranceQuote(...)`, `subscribeInsurance(...)`, `listPolicies()`,
`listCountries()`, `getFxRate(from,to)`. `formatMoney` doit gérer les devises sans centime.

### 4.2 Pages
- `/financing` : **carte score** (jauge 0..1000, grade, facteurs explicables), formulaire de
  **demande de crédit** (montant + devise) avec décision, et section **assurance** (catalogue,
  devis, souscription).
- `/settings` : sélection **pays / langue / devise** (référentiel), prévisualisation TVA et fuseau.
- Navigation : liens « Financement » et « Paramètres » dans le layout.

## 5. Frontend Mobile (`apps/mobile/` — Flutter)
- Écrans d'échafaudage (Clean Architecture, cohérents avec l'existant) :
  - `financing` : affichage du score IA + demande de micro-crédit.
  - `insurance` : souscription d'une couverture.
  - `profile/country` : sélection pays / langue / devise.
- Couche `data` : appels REST (ou stubs si offline) ; `domain` : modèles immuables.
- Validation : `flutter analyze` propre (build APK debug si SDK installé, sinon documenté).

## 6. Sécurité & conformité
- Tous les endpoints sous JWT + RBAC ; cloisonnement tenant vérifié par test.
- Données de scoring d'un tenant **jamais** exposées à un autre (anti prompt-injection côté IA).
- Montants en unités mineures entières (OHADA) ; aucune concaténation SQL ; validation
  `class-validator` stricte sur tous les DTO.
- Conformité multi-pays : TVA et fuseau pilotés par le référentiel, pas en dur dans le métier.

## 7. Hors périmètre (différé)
Décaissement réel des prêts (rails Mobile Money), provider FX live, tarification actuarielle
avancée, gestion des sinistres (claims), réassurance, signature électronique des contrats,
traduction complète lingala/swahili/tshiluba des UI (préparée mais non finalisée).

## 8. Stratégie de tests
- **Backend (jest)** : `credit-score.spec.ts` (parité + bornes), `insurance-math.spec.ts`,
  `currency.spec.ts`, `countries.spec.ts`, `time-zone.spec.ts` ; e2e
  `financial-services.e2e-spec.ts` (score, demande, devis, souscription, conversion, isolation).
- **IA (pytest)** : `test_scoring.py` (parité, bornes, invalides).
- **Vecteurs de parité** : un jeu d'entrées/sorties identiques référencé des deux côtés garantit
  que mock TS et service Python ne divergent jamais.

---

## Annexe A — Contrat de parité du scoring (à copier verbatim des deux côtés)

Les implémentations Python (`scoring.py`) et TypeScript (`domain/credit-score.ts`) DOIVENT
appliquer ces formules à l'identique pour garantir un score entier identique.

```
clamp01(x)            = max(0, min(1, x))
mean(xs)              = sum(xs) / len(xs)          // 0 si liste vide
populationStdDev(xs)  = sqrt( mean( (x - mean(xs))^2 ) )

// 1) Régularité des ventes (poids 0.30)
m  = mean(monthly_sales_minor)
cv = m > 0 ? populationStdDev(monthly_sales_minor) / m : 1
f_regularite = clamp01(1 - cv)

// 2) Tendance (poids 0.20) — moyenne 2nde moitié vs 1re moitié
n          = len(monthly_sales_minor)
firstHalf  = monthly_sales_minor[0 : floor(n/2)]
secondHalf = monthly_sales_minor[floor(n/2) : n]
a = mean(firstHalf); b = mean(secondHalf)
ratio = a > 0 ? (b - a) / a : 0
f_tendance = clamp01(0.5 + 0.5 * clamp(ratio, -1, 1))   // clamp(ratio,-1,1) borne le ratio

// 3..5) Qualité opérationnelle / crédit
f_retours       = clamp01(1 - returns_rate)             // poids 0.15
f_rupture       = clamp01(1 - stockout_rate)            // poids 0.15
f_remboursement = clamp01(credit_repayment_rate)        // poids 0.20

// Somme pondérée et maturité
weighted = 0.30*f_regularite + 0.20*f_tendance + 0.15*f_retours
         + 0.15*f_rupture   + 0.20*f_remboursement
maturity = clamp01(months_active / 6)                   // pleine confiance à 6 mois
raw      = weighted * maturity
score    = floor(1000 * raw + 0.5)                      // arrondi demi-supérieur => entier identique

// Grade / risque
grade     = score>=800 ? "A" : score>=650 ? "B" : score>=500 ? "C" : score>=350 ? "D" : "E"
risk_band = (grade in {A,B}) ? "low" : grade=="C" ? "medium" : "high"

// Plafond & durée
gradeMult = { A:1.5, B:1.0, C:0.5, D:0, E:0 }[grade]
max_loan_minor       = floor(mean(monthly_sales_minor) * gradeMult)
recommended_term_days= { A:90, B:60, C:30, D:0, E:0 }[grade]
```

### Vecteurs de parité (entrées → sorties EXACTES, figées)
Ces cas servent de tests partagés (Python + TS). Les valeurs ci-dessous sont **canoniques** :
les deux implémentations DOIVENT produire **exactement** ces sorties.

- **V1 commerçant sain** : `monthly_sales_minor=[100000,110000,105000,120000,115000,130000]`,
  `returns_rate=0.03`, `stockout_rate=0.05`, `credit_repayment_rate=0.95`, `months_active=12`,
  `currency="USD"`
  ⇒ `score=868`, `grade="A"`, `risk_band="low"`, `max_loan_minor=170000`, `recommended_term_days=90`.
- **V2 jeune/instable** : `monthly_sales_minor=[0,50000,0,80000]`, `returns_rate=0.20`,
  `stockout_rate=0.30`, `credit_repayment_rate=0.50`, `months_active=4`
  ⇒ `score=323`, `grade="E"`, `risk_band="high"`, `max_loan_minor=0`, `recommended_term_days=0`.
- **V3 limites** : `monthly_sales_minor=[100000,100000,100000,100000,100000,100000]`,
  `returns_rate=0.0`, `stockout_rate=0.0`, `credit_repayment_rate=1.0`, `months_active=24`
  ⇒ `score=900`, `grade="A"`, `risk_band="low"`, `max_loan_minor=150000`, `recommended_term_days=90`.
- **Invalide** : `returns_rate=1.5` ou `monthly_sales_minor=[]` ⇒ erreur (ValueError / 400).
