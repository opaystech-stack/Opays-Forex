# Rapport_Audit — Audit d'intégrité financière

> Livrable généré automatiquement par `scripts/audit/runAudit.js` (spec financial-ops-audit-voice-agent, tâche 13.6).

_Généré le : 2026-07-04T11:06:41.356Z_

Ce rapport agrège les quatre axes d'audit (calculs, sécurité, schéma, erreurs). Chaque écart précise le fichier, la ligne, la sévérité, la valeur attendue vs constatée et une description. Un fichier source illisible interrompt uniquement l'audit concerné : son erreur est consignée et les autres axes se poursuivent.

## Sommaire global

| Axe | Écarts | Détail |
|-----|--------|--------|
| calculs | 0 | Intégrité des calculs |
| securite | 0 | Navigation, contrôleurs et sécurité (RLS) |
| schema | 23 | Cohérence du schéma de données (verdict : incohérent) |
| erreurs | 2 | Recensement des erreurs financières non gérées |
| agentshield | 13 | Sécurité et intégrité opérationnelle (AgentShield) |
| **Total** | **38** | Tous axes confondus |

Répartition par sévérité : majeur : **23** · mineur : **2** · Élevée : **13**

---

## Axe « calculs » — Intégrité des calculs

Nombre d'écarts : **0**

_Aucun écart détecté pour cet axe._

## Axe « securite » — Navigation, contrôleurs et sécurité (RLS)

Nombre d'écarts : **0**

_Aucun écart détecté pour cet axe._

## Axe « schema » — Cohérence du schéma de données

Nombre d'écarts : **23**

**Récapitulatif schéma** : 23 écart(s) — verdict **incohérent**.

| # | Fichier | Ligne | Sévérité | Attendu | Constaté | Description |
|---|---------|-------|----------|---------|----------|-------------|
| 1 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « id » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 2 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « type » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 3 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « source_wallet_id » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 4 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « dest_wallet_id » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 5 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « customer_id » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 6 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « source_amount » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 7 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « dest_amount » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 8 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « exchange_rate » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 9 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « fee » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 10 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « fee_wallet_id » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 11 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « profit_usd » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 12 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « status » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 13 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « transaction_id » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 14 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « receipt_text » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 15 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « note » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 16 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « timestamp » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 17 | src/context/AppContext.jsx | — | majeur | — | — | Le champ d'opération « created_at » est manipulé dans src/context/AppContext.jsx mais absent des colonnes définies dans docs/03_Architecture/db_schema.md. |
| 18 | docs/03_Architecture/db_schema.md | — | majeur | CHECK (source_amount > 0) | — | Contrainte de schéma « CHECK (source_amount > 0) » absente ou divergente (manquante dans : docs/03_Architecture/db_schema.md). |
| 19 | docs/03_Architecture/db_schema.md | — | majeur | CHECK (dest_amount > 0) | — | Contrainte de schéma « CHECK (dest_amount > 0) » absente ou divergente (manquante dans : docs/03_Architecture/db_schema.md). |
| 20 | docs/03_Architecture/db_schema.md | — | majeur | CHECK (amount > 0) | — | Contrainte de schéma « CHECK (amount > 0) » absente ou divergente (manquante dans : docs/03_Architecture/db_schema.md). |
| 21 | docs/03_Architecture/db_schema.md | — | majeur | CHECK (fee >= 0) | — | Contrainte de schéma « CHECK (fee >= 0) » absente ou divergente (manquante dans : docs/03_Architecture/db_schema.md). |
| 22 | docs/03_Architecture/db_schema.md | — | majeur | CHECK (status IN ('completed', 'draft')) | — | Contrainte de schéma « CHECK (status IN ('completed', 'draft')) » absente ou divergente (manquante dans : docs/03_Architecture/db_schema.md). |
| 23 | docs/03_Architecture/db_schema.md | — | majeur | UNIQUE (currency, date) | — | Contrainte de schéma « UNIQUE (currency, date) » absente ou divergente (manquante dans : docs/03_Architecture/db_schema.md). |

## Axe « erreurs » — Recensement des erreurs financières non gérées

Nombre d'écarts : **2**

| # | Fichier | Ligne | Sévérité | Attendu | Constaté | Description |
|---|---------|-------|----------|---------|----------|-------------|
| 1 | src/pages/Transactions.jsx | 309 | mineur | — | — | Cas d'erreur financière non couvert au niveau UI/agents (Transactions.jsx) : Montant invalide. Pris en charge côté contexte (AppContext.jsx) ; vérifier la remontée explicite du message à l'Opérateur. |
| 2 | src/pages/Transactions.jsx | 309 | mineur | — | — | Cas d'erreur financière non couvert au niveau UI/agents (Transactions.jsx) : Doublon par transaction_id réseau. Pris en charge côté contexte (AppContext.jsx) ; vérifier la remontée explicite du message à l'Opérateur. |

## Axe « agentshield » — Sécurité et intégrité opérationnelle (AgentShield)

Nombre d'écarts : **13**

| # | Fichier | Ligne | Sévérité | Attendu | Constaté | Description |
|---|---------|-------|----------|---------|----------|-------------|
| 1 | supabase_schema.sql | 241 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 241 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 2 | supabase_schema.sql | 244 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 244 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 3 | supabase_schema.sql | 247 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 247 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 4 | supabase_schema.sql | 250 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 250 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 5 | supabase_schema.sql | 253 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 253 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 6 | supabase_schema.sql | 256 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 256 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 7 | supabase_schema.sql | 279 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 279 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 8 | supabase_schema.sql | 329 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 329 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 9 | supabase_schema.sql | 332 | Élevée | Politique RLS Supabase restrictive pour le rôle anonyme | Accès total (FOR ALL) autorisé pour le rôle anonyme | Politique de sécurité permissive détectée à la ligne 332 : les utilisateurs anonymes ont un accès complet (lecture/écriture/suppression) sans restriction d'identité. Recommandé uniquement pour le prototypage V1 privée. |
| 10 | api/db/migrate.js | 22 | Élevée | Requêtes SQL paramétrées ou méthodes de filtrage Supabase natives | Requête SQL dynamique contenant des interpolations ou des concaténations | Risque potentiel d'injection SQL à la ligne 22 dû à l'utilisation de concaténation de chaînes dans une requête. Privilégier les méthodes de filtrage de l'API client Supabase (ex: .eq(), .filter()). |
| 11 | api/db/migrate.js | 34 | Élevée | Requêtes SQL paramétrées ou méthodes de filtrage Supabase natives | Requête SQL dynamique contenant des interpolations ou des concaténations | Risque potentiel d'injection SQL à la ligne 34 dû à l'utilisation de concaténation de chaînes dans une requête. Privilégier les méthodes de filtrage de l'API client Supabase (ex: .eq(), .filter()). |
| 12 | api/routes/transfers.js | 25 | Élevée | Requêtes SQL paramétrées ou méthodes de filtrage Supabase natives | Requête SQL dynamique contenant des interpolations ou des concaténations | Risque potentiel d'injection SQL à la ligne 25 dû à l'utilisation de concaténation de chaînes dans une requête. Privilégier les méthodes de filtrage de l'API client Supabase (ex: .eq(), .filter()). |
| 13 | api/routes/transfers.js | 40 | Élevée | Requêtes SQL paramétrées ou méthodes de filtrage Supabase natives | Requête SQL dynamique contenant des interpolations ou des concaténations | Risque potentiel d'injection SQL à la ligne 40 dû à l'utilisation de concaténation de chaînes dans une requête. Privilégier les méthodes de filtrage de l'API client Supabase (ex: .eq(), .filter()). |

