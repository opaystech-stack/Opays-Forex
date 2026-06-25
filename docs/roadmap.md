# OpaysBiz — Feuille de route de développement (MVP 3 mois)

Ce document définit le découpage **d'ingénierie** du MVP et l'**objectif précis et mesurable**
de chaque phase. Il raffine les 3 jalons produit (voir `.kiro/steering/product.md`) en phases
techniques livrables et vérifiables.

## Principe de découpage
On construit de l'intérieur vers l'extérieur : d'abord le **domaine métier** (la logique de
valeur, testable et indépendante de l'UI), puis l'**API**, puis la **synchronisation offline**
et les **clients** (mobile/web), puis l'**IA** et **WhatsApp**. Chaque phase produit un livrable
exécutable et testé.

| Jalon produit | Phases d'ingénierie |
|---------------|---------------------|
| **Jalon 1** (S1-4) — Vendre & gérer | Phases 1, 2, 3 |
| **Jalon 2** (S5-8) — Piloter à distance | Phases 4, 5 |
| **Jalon 3** (S9-12) — Intelligence | Phases 6, 7 |

---

## Phase 1 — Socle backend & domaine métier cœur
**Objectif (mesurable)** : disposer d'une **API NestJS exécutable et testée** capable de gérer
le catalogue produit, les mouvements de stock et **d'enregistrer une vente avec un total exact
et une valorisation de stock correcte (FIFO/CMUP)**. Critère de succès : `npm run build` passe,
la suite de tests unitaires du domaine (calcul de vente, valorisation, mouvements de stock) est
**verte avec couverture ≥ 85 %** sur la logique métier, et les endpoints CRUD produits + création
de vente répondent correctement (tests e2e).

Périmètre : modules `products`, `stock`, `sales`, `customers` ; persistance locale SQLite
(swappable PostgreSQL) ; logique métier pure isolée et testée. Pas d'auth réseau ni d'UI ici.

## Phase 2 — Authentification, multi-tenant & API complète
**Objectif** : sécuriser et compléter l'API. Auth JWT (access + refresh) avec inscription par
téléphone + OTP, RBAC 7 rôles, isolation multi-tenant (par tenant et magasin) vérifiée par
tests, factures (numérotation séquentielle par tenant + PDF), contrats OpenAPI publiés.
Succès : un utilisateur d'un tenant ne peut jamais accéder aux données d'un autre (test
d'isolation vert) ; génération de facture PDF fonctionnelle.

## Phase 3 — Synchronisation offline-first & app mobile (React Native via Expo)
**Objectif** : app **React Native (Expo)** Android opérationnelle **100 % hors ligne** avec base
locale chiffrée (Drizzle ORM + Expo SQLite/SQLCipher), file de sync et résolution de conflits selon
les règles métier. Parcours de
vente **< 10 s** sur appareil milieu de gamme. Succès : test d'intégration sync offline→online
(1000 transactions < 30 s sur 3G simulée) vert ; les 3 parcours critiques (vente, stock, ajout
produit) fonctionnent sans réseau.

## Phase 4 — Multi-boutiques, employés & crédits clients
**Objectif** : vue consolidée multi-magasins, transferts inter-magasins avec workflow de
validation, gestion des employés, suivi des crédits clients avec échéancier. Succès : un
transfert déduit d'un magasin arrive bien dans l'autre (intégrité transactionnelle testée) ;
tableau de bord consolidé multi-magasins.

## Phase 5 — WhatsApp & notifications (Agent Crédit / Agent Patron)
**Objectif** : canal WhatsApp via `WhatsAppProvider` (OpenWA en proto, Business API en cible) :
notifications de vente/stock/paiement, relances de crédit automatiques, résumé journalier.
Succès : scénario complet vente → notification → relance crédit en retard, livré avec retry et
file persistante ; taux de livraison des messages mesuré.

## Phase 6 — IA : saisie vocale, OCR & assistant (Agent Caissier / Conseiller)
**Objectif** : microservices IA (FastAPI) opérationnels — saisie vocale (Whisper + NLU)
créant une vente, OCR de facture (PaddleOCR) créant une entrée de stock, assistant
conversationnel (LLM + RAG) répondant aux questions chiffrées. Succès : accuracy vocale > 90 %
et extraction OCR > 85 % sur jeux de test ; création d'une vente par la voix de bout en bout.

## Phase 7 — Web responsive, prévisions & durcissement
**Objectif** : interface web Next.js responsive (mobile↔desktop) avec dashboards et rapports ;
prévisions de stock/réapprovisionnement (Agent Stock) ; recommandations (Agent Conseiller) ;
durcissement sécurité (audit OWASP, pentest auth) et performance. Succès : MVP déployable,
audit de sécurité passé, rapports consolidés générés en < 3 s.

---

## Suivi
- Périmètre hors MVP : voir `.kiro/steering/product.md` (« Hors périmètre MVP »).
- Spécifications détaillées par phase : `docs/phase_<n>_spec.md`.
- **Avancement** :
  - ✅ Phase 1 — Socle backend & domaine cœur (livrée, testée)
  - ✅ Phase 2 — Auth JWT, multi-tenant & factures PDF (livrée, testée)
  - ✅ Phase 3 — Sync offline-first (backend testé) + app mobile **React Native via Expo**
    (réécrite depuis Flutter : TypeScript, Expo Router, Drizzle ORM + Expo SQLite/SQLCipher,
    Zustand, `expo-secure-store` ; suite Jest + fast-check verte)
  - ✅ Phase 4 — Multi-boutiques, transferts inter-magasins, employés & crédits clients (livrée, testée)
  - ✅ Phase 5 — WhatsApp & notifications (vente, stock faible, relances crédit, résumé patron) — backend livré, testé (provider `log`)
  - ✅ Phase 6 — IA : saisie vocale (NLU FR), OCR factures, assistant — microservice FastAPI + intégration NestJS, testés (mocks/NLU pur)
  - ✅ Phase 7 — Web responsive Next.js, prévisions de vente & durcissement (helmet, throttler) — livrée, testée
  - 🎉 **MVP 3 mois complet** — backend (NestJS), IA (FastAPI), web (Next.js) buildés et testés ; app mobile (React Native via Expo) réécrite, typecheck propre et suite Jest/fast-check verte.

---

## Vision long terme (au-delà du MVP)
Après le MVP, OpaysBiz évolue vers le « système d'exploitation du commerce africain ».

### Phase 8 — Agents IA autonomes & Marketplace B2B
**Objectif** : transformer l'app en plateforme proactive. Framework d'**agents IA** modulaires,
activables/désactivables par tenant, produisant des recommandations et actions autonomes
(Recouvrement, Conseiller/réapprovisionnement, Commercial/clients inactifs). Amorçage de la
**marketplace B2B** : un commerçant publie des offres, d'autres parcourent et commandent.
Succès : exécution d'un agent renvoyant des recommandations exploitables ; cycle marketplace
(offre → parcours inter-tenant → commande) testé.

### Phase 9 — Tunnels de commande WhatsApp & Agent IA Convertisseur
**Objectif** : transformer WhatsApp en canal de vente. Un client envoie une commande en langage
naturel sur WhatsApp ; l'IA la **parse** et la **rapproche du catalogue**, crée un **brouillon de
commande** (panier) que le commerçant **confirme en un clic** → conversion en vente. Un **Agent
Convertisseur** relance les commandes en attente (paniers abandonnés) pour maximiser la
conversion. Succès : message WhatsApp → brouillon rapproché du catalogue → confirmation →
vente créée ; relance des brouillons en attente testée.

### Phase 10 — API ouverte & écosystème
API publique versionnée + clés d'API pour intégrations tierces (comptables, livraison,
paiement), webhooks sortants, documentation OpenAPI publique.

### Phase 11 — Services financiers & expansion
**Objectif** : étendre OpaysBiz aux services financiers et à l'expansion régionale.
**Micro-crédit** avec moteur de **scoring IA déterministe et explicable** (santé financière du
tenant : régularité/tendance des ventes, retours, ruptures de stock, historique de remboursement)
hébergé côté service IA et **répliqué offline** côté NestJS (parité testée). **Micro-assurance**
(couvertures, calcul de prime déterministe, souscription). **Multi-pays & multi-devises** :
USD/CDF/XOF/XAF/NGN/GHS (unités mineures, devises sans centime gérées), conversion sans dérive de
flottant, référentiel pays (devise, langue, fuseau IANA, TVA), bornes de « jour commercial »
par fuseau. Succès : parité score IA↔NestJS, conversion exacte, demande de crédit + souscription
d'assurance fonctionnelles, isolation multi-tenant testée, monorepo buildé et testé.

**Avancement vision** :
- ✅ Phase 8 — Agents IA autonomes (Conseiller/réappro, Commercial/clients inactifs,
  Recouvrement) & Marketplace B2B (offres inter-tenant + commandes) — livrée, testée
- ✅ Phase 9 — Tunnels de commande WhatsApp & Agent IA Convertisseur (parsing/rapprochement,
  brouillon → confirmation → vente, relance des paniers) + **liens de commande publics**
  (URL partageable → formulaire web Next.js → commande client) — livrée, testée
- ✅ Phase 10 — API ouverte & écosystème : clés d'API (hachées, révocables), webhooks sortants
  (event-driven, livraisons tracées), Swagger `/docs`, section Développeurs web — livrée, testée
- ✅ Phase 11 — Services financiers & expansion : micro-crédit (scoring IA déterministe/explicable,
  parité service IA ↔ NestJS offline), micro-assurance (prime déterministe + souscription),
  multi-pays & multi-devises (USD/CDF/XOF/XAF/NGN/GHS, conversion sans dérive, référentiel pays
  TVA/fuseau) — **livrée, testée**
- ✅ Phase 12 — Espace Admin & Abonnements : Merchant Admin (gestion de l'abonnement), Super Admin
  plateforme (pilotage des tenants & stats globales, sans données financières), feature flagging
  par plan Free/Pro/Enterprise (`FeatureGuard` + `@RequiresFeature` côté NestJS, gating reflété
  côté web/mobile) — livrée, testée (unit + e2e backend, build web, typecheck + tests Jest/fast-check mobile)
- ✅ Phase 13 — Couche Intelligence (RAG, OCR, multi-boutiques) : RAG vectoriel (import de
  Document_Entreprise → chunking + embeddings PGVector, recherche sémantique vocale) et RAG
  structuré (NL → SQL paramétré en lecture seule), **cloisonnement hermétique** double niveau
  `(tenant_id == Boss_ID) AND (store_id == active_store_id)`, alimentation du stock par OCR
  (mobile + WhatsApp entrant → brouillon → Lien_Confirmation à usage unique → Mouvement_Stock_IN),
  onboarding documentaire, gating `rag_vectoriel` (Free/Pro 50 Mo/Enterprise illimité) — livrée,
  testée (24 propriétés PBT + unit/composants/e2e ; backend 228 unit + 73 e2e verts ; feature mobile
  `intelligence` réécrite en React Native/Expo, typecheck propre). Voir `.kiro/specs/intelligent-stock-rag-ocr/` et
  `docs/final_project_summary.md`.

### Phase 12 — Espace Admin & Abonnements
**Objectif** : doter OpaysBiz d'une couche d'administration et d'une gestion d'abonnements/licences
pour la commercialisation SaaS. **Merchant Admin** (le commerçant gère boutiques, employés,
agents IA et **son abonnement**). **Super Admin / Platform Admin** (équipe OpaysBiz : pilotage de
tous les tenants, statistiques globales, gestion des plans — **sans accès aux données financières**
des commerces). **Feature Flagging / Licensing** : restriction des fonctionnalités payantes (IA,
WhatsApp, API publique, agents, services financiers, webhooks, multi-boutiques) selon le plan
(Free / Pro / Enterprise), côté NestJS (`FeatureGuard` + `@RequiresFeature`) et frontend. Succès :
un tenant FREE est bloqué (403) sur une route gatée et autorisé (200) en ENTERPRISE ; le Super
Admin liste les tenants/stats sans aucune donnée financière ; suspension/réactivation testées.
