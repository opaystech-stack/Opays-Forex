// Mécanisme de migration de la base locale (offline-first).
//
// Feature: mobile-expo-rewrite — couche Data.
// Requirements: 3.1 (persistance), 3.7 (SQL paramétré).
//
// Stratégie
//   Les migrations sont définies ici comme une **liste ordonnée et immuable** d'instructions DDL.
//   Un runner (`runMigrations`) les applique de façon idempotente, en consignant les migrations
//   déjà appliquées dans une table de suivi `__migrations`. Le runner s'exécute à l'intérieur
//   d'UNE transaction (atomicité : soit toutes les migrations en attente passent, soit aucune).
//
//   Ce mécanisme est volontairement **agnostique du moteur** : il n'utilise que l'API paramétrée
//   de `Transaction`, donc il fonctionne à l'identique sur le moteur Expo_SQLite (production) et
//   sur le moteur en mémoire sql.js (tests).
//
//   La source unique du SCHÉMA typé (pour les requêtes Drizzle des repositories) reste
//   `schema.ts`. Les instructions DDL ci-dessous doivent rester cohérentes avec `schema.ts`.
//   `drizzle.config.ts` + `npm run db:generate` permettent, en option, de générer un diff SQL
//   d'aide à la rédaction de nouvelles migrations.
//
//   Les tables d'entités métier (produits, ventes, File_Sync, File_OCR, audit, ...) seront
//   ajoutées comme NOUVELLES migrations par les tâches ultérieures (5.x, 6.x, 13.x, ...).
//   Ne jamais modifier une migration déjà publiée : ajouter une nouvelle entrée à la liste.

import type { Transaction } from './local-database';

/** Une migration : un identifiant stable et une suite d'instructions DDL à exécuter dans l'ordre. */
export interface Migration {
  /** Identifiant stable et ordonnable (préfixe numérique), p. ex. `0000_init`. */
  readonly id: string;
  /** Instructions DDL (sans valeurs utilisateur) exécutées dans l'ordre. */
  readonly statements: readonly string[];
}

/**
 * Liste ordonnée des migrations. APPEND-ONLY : ne jamais éditer/supprimer une entrée publiée.
 *
 * `0000_init` ancre le mécanisme et crée la table de métadonnées locales `local_db_meta`
 * (cohérente avec `schema.ts`).
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    id: '0000_init',
    statements: [
      `CREATE TABLE IF NOT EXISTS local_db_meta (
         key TEXT PRIMARY KEY NOT NULL,
         value TEXT NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
    ],
  },
  {
    // Journal d'audit immuable (append-only) — `AuditLogEntry` (design.md § Data Models).
    // Cohérent avec `schema.ts` (`auditLog`). Enregistre les tentatives d'accès refusées :
    // `cross_tenant_attempt` (Req. 7.4) et `denied_rbac` (Req. 8.4). La garde de requête du
    // dépôt générique (`BaseRepository`) écrit dans cette table à chaque rejet cross-tenant ;
    // la table DOIT donc exister dès l'ouverture de la base (tâche 5.1).
    // Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (Req. 7.1).
    id: '0001_audit_log',
    statements: [
      `CREATE TABLE IF NOT EXISTS audit_log (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         user_id TEXT NOT NULL,
         fn TEXT NOT NULL,
         at INTEGER NOT NULL,
         outcome TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_store ON audit_log (tenant_id, store_id)`,
    ],
  },
  {
    // File_Sync — file de synchronisation locale (local-write-first). Cohérent avec `schema.ts`
    // (`syncQueue`). Purement locale : aucune dépendance réseau (Req. 3.3, 3.4, 3.6).
    // La colonne `id` est un surrogate auto-incrémenté qui ordonne le traitement upload (tâche 7).
    id: '0002_sync_queue',
    statements: [
      `CREATE TABLE IF NOT EXISTS sync_queue (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         local_id TEXT NOT NULL,
         kind TEXT NOT NULL,
         payload TEXT NOT NULL,
         attempts INTEGER NOT NULL DEFAULT 0,
         status TEXT NOT NULL DEFAULT 'pending',
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         created_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_sync_queue_tenant_store ON sync_queue (tenant_id, store_id)`,
      `CREATE INDEX IF NOT EXISTS idx_sync_queue_status ON sync_queue (status)`,
    ],
  },
  {
    // Fiches employés — `Employee` (design.md § Data Models). Cohérent avec `schema.ts`
    // (`employee`). Le Role_Patron crée/modifie les fiches (Req. 8.6) et attribue un rôle
    // par magasin parmi les 7 rôles RBAC (Req. 8.7), sérialisé en JSON dans `roles_by_store`.
    // Indexée sur `(tenant_id, store_id)` (isolation double niveau, Req. 7.1).
    id: '0003_employee',
    statements: [
      `CREATE TABLE IF NOT EXISTS employee (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         name TEXT NOT NULL,
         roles_by_store TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_employee_tenant_store ON employee (tenant_id, store_id)`,
    ],
  },
  {
    // Magasins du commerçant — `Store` (design.md § Data Models). Cohérent avec `schema.ts`
    // (`store`). Multi-magasins (tâche 11.5) : la liste des magasins d'un tenant sert au
    // changement de magasin actif (Req. 7.2) et au décompte pour le Gating_Abonnement
    // (Req. 7.5, 7.6). Un magasin se référence lui-même (`store_id` == `id`) pour respecter
    // la convention de double contexte. Indexée sur `(tenant_id, store_id)` et sur `tenant_id`
    // (lecture/décompte par tenant).
    id: '0004_store',
    statements: [
      `CREATE TABLE IF NOT EXISTS store (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         name TEXT NOT NULL,
         created_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_store_tenant_store ON store (tenant_id, store_id)`,
      `CREATE INDEX IF NOT EXISTS idx_store_tenant ON store (tenant_id)`,
    ],
  },
  {
    // File_OCR — file d'import OCR locale (alimentation du stock par photo/document). Cohérent
    // avec `schema.ts` (`ocrQueue`). Purement locale : aucune dépendance réseau (Req. 17.4, 17.5).
    // Une entrée est conservée jusqu'à confirmation de son traitement (Req. 17.6) et restaurée au
    // redémarrage tant qu'elle n'est pas `done` (Req. 17.7). Après échec, jusqu'à 3 tentatives
    // espacées d'au moins 30 s (`attempts`, `next_attempt_at` — Req. 17.8) ; au-delà, `status`
    // passe à `failed` sans suppression (Req. 17.9). Indexée sur `(tenant_id, store_id)`
    // (isolation double niveau, Req. 7.1) et sur `status` (sélection des entrées à traiter).
    id: '0005_ocr_queue',
    statements: [
      `CREATE TABLE IF NOT EXISTS ocr_queue (
         local_id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         uri TEXT NOT NULL,
         mime TEXT NOT NULL,
         size_bytes INTEGER NOT NULL,
         attempts INTEGER NOT NULL DEFAULT 0,
         status TEXT NOT NULL DEFAULT 'pending',
         next_attempt_at INTEGER NOT NULL,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_ocr_queue_tenant_store ON ocr_queue (tenant_id, store_id)`,
      `CREATE INDEX IF NOT EXISTS idx_ocr_queue_status ON ocr_queue (status)`,
    ],
  },
  {
    // Fiches clients — `Customer` (design.md § Data Models). Cohérent avec `schema.ts`
    // (`customer`). Le commerçant enregistre des clients (nom non vide ≤ 100 caractères,
    // Req. 21.1) ; le solde de crédit dû est dérivé des entrées de crédit (tâche 15.3) et
    // affiché en unités mineures + ISO 4217 (Req. 21.3). Un client appartient à un magasin :
    // double contexte `(tenant_id, store_id)`. Indexée sur `(tenant_id, store_id)` (Req. 7.1).
    id: '0006_customer',
    statements: [
      `CREATE TABLE IF NOT EXISTS customer (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         name TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_customer_tenant_store ON customer (tenant_id, store_id)`,
    ],
  },
  {
    // Articles du catalogue — `Product` (design.md § Data Models). Cohérent avec `schema.ts`
    // (`product`). Porte le triplet de prix (Prix_Revient/Prix_Plancher/Prix_Initial) en unités
    // mineures entières + `currency` ISO 4217 (jamais de flottant), et le stock local `stock_qty`
    // du magasin actif (décrémenté à la vente — Req. 10.6, incrémenté à l'approvisionnement —
    // Req. 13.5). Entité versionnée (`updated_at`, `version`) pour la réconciliation de sync
    // (merge des champs modifiés). Indexée sur `(tenant_id, store_id)` (isolation double niveau,
    // Req. 7.1).
    id: '0007_product',
    statements: [
      `CREATE TABLE IF NOT EXISTS product (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         name TEXT NOT NULL,
         cost_minor INTEGER NOT NULL,
         floor_minor INTEGER NOT NULL,
         initial_minor INTEGER NOT NULL,
         currency TEXT NOT NULL,
         stock_qty INTEGER NOT NULL,
         updated_at INTEGER NOT NULL,
         version INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_product_tenant_store ON product (tenant_id, store_id)`,
    ],
  },
  {
    // Ventes — `Sale` (design.md § Data Models). Cohérent avec `schema.ts` (`sale`). À la
    // confirmation d'une vente (toucher ou voix), la ligne `sale`, les mouvements de stock
    // associés (`stock_movement`) et l'entrée File_Sync (`kind: 'sale'`) sont écrits dans une
    // MÊME transaction atomique (Req. 3.4, 10.3, Property 2). Les `lines` sont sérialisées en
    // JSON dans la colonne `lines` (round-trip paramétré — Property 5). Montants en unités
    // mineures entières + `currency` ISO 4217 (jamais de flottant — Req. 10.4, 10.5). Entité
    // versionnée pour la réconciliation (conflit de ventes : conserver les deux — Req. 4.6).
    // Indexée sur `(tenant_id, store_id)` (Req. 7.1).
    id: '0008_sale',
    statements: [
      `CREATE TABLE IF NOT EXISTS sale (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         created_at INTEGER NOT NULL,
         lines TEXT NOT NULL,
         total_minor INTEGER NOT NULL,
         currency TEXT NOT NULL,
         updated_at INTEGER NOT NULL,
         version INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_sale_tenant_store ON sale (tenant_id, store_id)`,
    ],
  },
  {
    // Mouvements de stock — `StockMovement` (design.md § Data Models). Cohérent avec `schema.ts`
    // (`stockMovement`). Chaque vente confirmée écrit un mouvement par ligne avec un `delta`
    // signé négatif (décrément — Req. 10.6) ; les approvisionnements (tâche 23) écriront un
    // `delta` positif (Req. 13.5). Écrit dans la même transaction atomique que la vente et son
    // entrée File_Sync. Entité versionnée (conflit de stock : dernier-écrit-gagne + alerte —
    // Req. 4.8). Indexée sur `(tenant_id, store_id)` (Req. 7.1).
    id: '0009_stock_movement',
    statements: [
      `CREATE TABLE IF NOT EXISTS stock_movement (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         product_id TEXT NOT NULL,
         delta INTEGER NOT NULL,
         reason TEXT NOT NULL,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL,
         version INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_stock_movement_tenant_store ON stock_movement (tenant_id, store_id)`,
    ],
  },
  {
    // Approvisionnements — `Supply` (design.md § Data Models). Cohérent avec `schema.ts`
    // (`supply`). Le magasinier enregistre un réapprovisionnement (tâche 23.1) : écriture locale
    // (< 1 s), incrément du stock local de l'article concerné pour le magasin actif (Req. 13.5),
    // mouvement de stock `delta` positif (`stock_movement`) et entrée File_Sync (`kind: 'supply'`)
    // écrits dans une MÊME transaction atomique, sans dépendance réseau.
    // Origine mutuellement exclusive (Req. 13.1, 13.2, 13.3) : `origin_type` ∈ {'import','local'}
    // avec `import_country` (Pays_Import) XOR `supplier` (Fournisseur) — l'autre colonne reste
    // NULL. Quantité entier 1..999 999 et coût unitaire entier en unités mineures
    // 1..99 999 999 999 (Req. 13.4 ; jamais de flottant). Entité versionnée pour la
    // réconciliation de sync. Indexée sur `(tenant_id, store_id)` (isolation double niveau,
    // Req. 7.1).
    id: '0010_supply',
    statements: [
      `CREATE TABLE IF NOT EXISTS supply (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         product_id TEXT NOT NULL,
         qty INTEGER NOT NULL,
         unit_cost_minor INTEGER NOT NULL,
         currency TEXT NOT NULL,
         origin_type TEXT NOT NULL,
         import_country TEXT,
         supplier TEXT,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL,
         version INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_supply_tenant_store ON supply (tenant_id, store_id)`,
    ],
  },
  {
    // Catégories de dépense — `ExpenseCategory` (design.md § Data Models). Cohérent avec
    // `schema.ts` (`expenseCategory`). Chaque dépense est classée par exactement une catégorie ;
    // à défaut de sélection, la catégorie par défaut « Non catégorisé » est appliquée (Req. 12.7,
    // Property 34). Une catégorie appartient à un magasin : double contexte `(tenant_id, store_id)`.
    // Indexée sur `(tenant_id, store_id)` (isolation double niveau, Req. 7.1).
    id: '0011_expense_category',
    statements: [
      `CREATE TABLE IF NOT EXISTS expense_category (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         label TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_expense_category_tenant_store ON expense_category (tenant_id, store_id)`,
    ],
  },
  {
    // Dépenses — `Expense` (design.md § Data Models). Cohérent avec `schema.ts` (`expense`).
    // À la validation (voix/OCR/formulaire — Req. 12.5), la ligne `expense` et l'entrée File_Sync
    // (`kind: 'expense'`) sont écrites dans une MÊME transaction (Req. 12.1, local-write-first).
    // Montant en unités mineures entières + `currency` ISO 4217 (Req. 12.2, 12.3) ; `category_id`
    // référence exactement une catégorie (défaut « Non catégorisé » — Req. 12.7) ; `source` trace
    // le mode de saisie. Le montant alimente la Marge_Nette (Req. 12.8) et la dépense est
    // interrogeable via le RAG_Structure, par catégorie et par devise (Req. 12.9). Indexée sur
    // `(tenant_id, store_id)` (Req. 7.1) et sur la catégorie et la devise (interrogation RAG).
    id: '0012_expense',
    statements: [
      `CREATE TABLE IF NOT EXISTS expense (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         amount_minor INTEGER NOT NULL,
         currency TEXT NOT NULL,
         category_id TEXT NOT NULL,
         source TEXT NOT NULL,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL,
         version INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_expense_tenant_store ON expense (tenant_id, store_id)`,
      `CREATE INDEX IF NOT EXISTS idx_expense_category ON expense (tenant_id, store_id, category_id)`,
      `CREATE INDEX IF NOT EXISTS idx_expense_currency ON expense (tenant_id, store_id, currency)`,
    ],
  },
  {
    // Crédits et remboursements clients — `Credit` (design.md § Data Models). Cohérent avec
    // `schema.ts` (`credit`). À l'enregistrement d'un crédit/remboursement valide (tâche 15.3),
    // la ligne `credit` et l'entrée File_Sync (`kind: 'credit'`) sont écrites dans une MÊME
    // transaction atomique (Req. 21.4, local-write-first). Montant en unités mineures entières +
    // `currency` ISO 4217 (Req. 21.4) ; `kind` ∈ {'credit','repayment'}. Un remboursement ne peut
    // dépasser le solde dû du client dans la devise de l'opération (Req. 21.5). Le solde dû est
    // dérivé de ces lignes (somme crédits − somme remboursements, par devise — Req. 21.3). Entité
    // versionnée (conflit de crédits concurrents : conserver les deux + alerte — Req. 4.7, 21.6).
    // Indexée sur `(tenant_id, store_id)` (Req. 7.1) et sur `(tenant_id, store_id, customer_id)`
    // (calcul instantané du solde dû d'un client).
    id: '0013_credit',
    statements: [
      `CREATE TABLE IF NOT EXISTS credit (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         customer_id TEXT NOT NULL,
         kind TEXT NOT NULL,
         amount_minor INTEGER NOT NULL,
         currency TEXT NOT NULL,
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL,
         version INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_credit_tenant_store ON credit (tenant_id, store_id)`,
      `CREATE INDEX IF NOT EXISTS idx_credit_customer ON credit (tenant_id, store_id, customer_id)`,
    ],
  },
  {
    // Demandes d'autorisation de réduction — `PriceAuthorizationRequest` (design.md § Data
    // Models). Cohérent avec `schema.ts` (`priceAuthorizationRequest`) et
    // `domain/price-authorization.ts`. Lorsqu'un prix saisi est strictement inférieur au
    // Prix_Plancher (Req. 11.4), la validation de la ligne est bloquée et une
    // Demande_Autorisation_Reduction adressée au Role_Patron peut être créée (Req. 11.6),
    // persistée LOCALEMENT (offline-first — Req. 11.9), en attente de décision. La décision du
    // Role_Patron fait passer `status` à `granted` (Req. 11.7) ou `refused` (Req. 11.8) ; une
    // ligne en attente reste bloquée sans empêcher la validation des autres lignes (Req. 11.9).
    // Indexée sur `(tenant_id, store_id)` (isolation double niveau, Req. 7.1) et sur `status`
    // (sélection des demandes en attente).
    id: '0014_price_authorization_request',
    statements: [
      `CREATE TABLE IF NOT EXISTS price_authorization_request (
         id TEXT PRIMARY KEY NOT NULL,
         tenant_id TEXT NOT NULL,
         store_id TEXT NOT NULL,
         sale_line_ref TEXT NOT NULL,
         requested_price_minor INTEGER NOT NULL,
         status TEXT NOT NULL DEFAULT 'pending',
         created_at INTEGER NOT NULL,
         updated_at INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_price_authorization_request_tenant_store ON price_authorization_request (tenant_id, store_id)`,
      `CREATE INDEX IF NOT EXISTS idx_price_authorization_request_status ON price_authorization_request (status)`,
    ],
  },
];

/** Nom de la table de suivi des migrations appliquées. */
const MIGRATIONS_TABLE = '__migrations';

/**
 * Applique, dans la transaction fournie, toutes les migrations non encore appliquées, dans
 * l'ordre, et consigne chaque application dans `__migrations`. Idempotent.
 *
 * @param tx        Transaction atomique active.
 * @param migrations Liste des migrations (défaut : `MIGRATIONS`). Injectable pour les tests.
 */
export async function runMigrations(
  tx: Transaction,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<void> {
  // Table de suivi (DDL sans valeur utilisateur).
  await tx.run({
    sql: `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
            id TEXT PRIMARY KEY NOT NULL,
            applied_at INTEGER NOT NULL
          )`,
  });

  const applied = await tx.all<{ id: string }>({
    sql: `SELECT id FROM ${MIGRATIONS_TABLE}`,
  });
  const appliedIds = new Set(applied.map((row) => row.id));

  for (const migration of migrations) {
    if (appliedIds.has(migration.id)) {
      continue;
    }
    for (const statement of migration.statements) {
      await tx.run({ sql: statement });
    }
    // Identifiant et horodatage liés en PARAMÈTRES (jamais concaténés — Req. 3.7).
    await tx.run({
      sql: `INSERT INTO ${MIGRATIONS_TABLE} (id, applied_at) VALUES (?, ?)`,
      params: [migration.id, Date.now()],
    });
  }
}
