// Schéma Drizzle de la base locale chiffrée (Expo_SQLite + SQLCipher).
//
// Feature: mobile-expo-rewrite — couche Data (offline-first).
//
// IMPORTANT : les tables d'entités métier (produits, ventes, stock, dépenses, clients,
// crédits, File_Sync, File_OCR, audit, ...) sont ajoutées par les tâches ultérieures
// (5.x, 6.x, 13.x, ...). Ce fichier est la **source unique** du schéma consommée par
// drizzle-kit pour générer les migrations (voir `drizzle.config.ts`).
//
// Toutes les requêtes Drizzle générées sont **paramétrées** (liaison par `?`), jamais par
// concaténation de valeurs — conforme à l'exigence 3.7 (SQL paramétré, OWASP).
//
// La table `local_db_meta` ci-dessous est une table d'infrastructure minimale : elle ancre
// une première migration concrète (afin de câbler et valider le mécanisme de migration) et
// sert à stocker des métadonnées locales (ex. version de schéma applicative, horodatage
// d'initialisation). Les montants monétaires éventuels seront toujours des entiers en unités
// mineures (jamais de flottant) lorsqu'ils apparaîtront dans les tables d'entités.

import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Métadonnées locales clé/valeur de la base chiffrée.
 * Sert d'ancre à la migration initiale et au suivi de la version de schéma.
 */
export const localDbMeta = sqliteTable('local_db_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/**
 * Journal d'audit immuable (append-only) — `AuditLogEntry` (design.md § Data Models).
 *
 * Enregistre les tentatives d'accès refusées : `cross_tenant_attempt` (accès à un
 * tenant_id/store_id étranger, Req. 7.4) et `denied_rbac` (fonction non autorisée, Req. 8.4).
 * Indexé sur `(tenant_id, store_id)` comme toute table portant le double contexte.
 *
 * Convention multi-tenant : la colonne `tenant_id` est nommée comme dans toutes les tables
 * d'entité ; `user_id` capture QUI, `fn` QUOI, `at` QUAND, `outcome` l'issue.
 */
export const auditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    userId: text('user_id').notNull(),
    fn: text('fn').notNull(),
    at: integer('at').notNull(),
    outcome: text('outcome').notNull(),
  },
  (table) => [index('idx_audit_log_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * File de synchronisation locale `File_Sync` — `SyncQueueEntry` (design.md § File de
 * synchronisation). Local-write-first : chaque opération métier validée enfile, dans la MÊME
 * transaction SQLite que son écriture, une entrée décrivant la modification à propager au backend
 * (Req. 3.3, 3.4). Aucune dépendance réseau : cette table est purement locale (Req. 3.6).
 *
 * - `id` : position de file monotone (surrogate, ordonne le traitement upload — tâche 7).
 * - `localId` : identifiant local de l'entité métier concernée.
 * - `kind` : type d'entité synchronisable (sale, stock_movement, supply, expense, customer,
 *   credit, report) — utilisé pour la priorisation upload (ventes/stock avant rapports, Req. 4.9).
 * - `payload` : opération sérialisée en JSON (round-trip — Property 5).
 * - `attempts` : nombre de tentatives d'envoi (0..5, reprise exponentielle bornée — tâche 7).
 * - `status` : pending | syncing | synced | error (indicateur non bloquant — Req. 4.5).
 * - `createdAt` : horodatage epoch ms de l'enfilage (ordre FIFO d'égalité d'`id`).
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (isolation),
 * et sur `status` pour sélectionner efficacement les entrées en attente lors de la synchronisation.
 */
export const syncQueue = sqliteTable(
  'sync_queue',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    localId: text('local_id').notNull(),
    kind: text('kind').notNull(),
    payload: text('payload').notNull(),
    attempts: integer('attempts').notNull().default(0),
    status: text('status').notNull().default('pending'),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_sync_queue_tenant_store').on(table.tenantId, table.storeId),
    index('idx_sync_queue_status').on(table.status),
  ],
);

/**
 * Magasins du commerçant — `Store` (design.md § Data Models). Un magasin appartient
 * à un tenant (`tenant_id` == Boss_ID) et se référence lui-même (`store_id` == `id`)
 * afin de respecter la convention de double contexte de toutes les tables. La liste
 * des magasins d'un tenant est gérée par le multi-magasins (Req. 7.2, 7.5, 7.6) :
 * elle est interrogée **par tenant** (et non par magasin actif) pour le changement de
 * magasin actif et le décompte servant au Gating_Abonnement.
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte,
 * et sur `tenant_id` pour lister/compter efficacement les magasins d'un tenant.
 */
export const store = sqliteTable(
  'store',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    name: text('name').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_store_tenant_store').on(table.tenantId, table.storeId),
    index('idx_store_tenant').on(table.tenantId),
  ],
);

/**
 * Fiches employés — `Employee` (design.md § Data Models). Le Role_Patron crée/modifie
 * les fiches (Req. 8.6) et attribue à chaque employé **un rôle par magasin** parmi les
 * 7 rôles RBAC (Req. 8.7). L'attribution `rolesByStore` (Record<storeId, Role>) est
 * sérialisée en JSON dans la colonne `roles_by_store` (round-trip paramétré).
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte
 * (isolation multi-tenant double niveau, Req. 7.1).
 */
export const employee = sqliteTable(
  'employee',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    name: text('name').notNull(),
    rolesByStore: text('roles_by_store').notNull(),
  },
  (table) => [index('idx_employee_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * File d'import OCR locale `File_OCR` — `OcrQueueEntry` (design.md § File OCR). Le magasinier
 * alimente son stock à partir d'une photo (JPEG/PNG) ou d'un document (PDF/Excel). Chaque
 * soumission **valide** (format autorisé + taille ≤ 10 Mo — Req. 17.3) ajoute une entrée
 * persistée localement, **sans dépendance réseau** (Req. 17.4, 17.5). L'entrée est conservée
 * jusqu'à confirmation de son traitement (`status = 'done'`, Req. 17.6) et les entrées non
 * confirmées sont restaurées au redémarrage (Req. 17.7).
 *
 * - `localId` : identifiant local stable de l'entrée (clé primaire).
 * - `uri` / `mime` / `sizeBytes` : fichier capturé/importé (≤ 10 Mo).
 * - `attempts` : nombre de tentatives de traitement effectuées (0..3, reprise — Req. 17.8, 17.9).
 * - `status` : pending | processing | done | failed.
 * - `nextAttemptAt` : horodatage de la prochaine tentative éligible (≥ 30 s après un échec).
 * - `createdAt` / `updatedAt` : horodatages epoch ms (enfilage / dernière transition d'état).
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (isolation,
 * Req. 7.1), et sur `status` pour sélectionner efficacement les entrées non confirmées / à traiter.
 */
export const ocrQueue = sqliteTable(
  'ocr_queue',
  {
    localId: text('local_id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    uri: text('uri').notNull(),
    mime: text('mime').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    attempts: integer('attempts').notNull().default(0),
    status: text('status').notNull().default('pending'),
    nextAttemptAt: integer('next_attempt_at').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_ocr_queue_tenant_store').on(table.tenantId, table.storeId),
    index('idx_ocr_queue_status').on(table.status),
  ],
);

/**
 * Fiches clients — `Customer` (design.md § Data Models). Le commerçant enregistre des
 * clients comportant un nom non vide ≤ 100 caractères (Req. 21.1) ; le solde de crédit dû
 * est dérivé des entrées de crédit/remboursement (table `credit`, tâche 15.3) et affiché en
 * unités mineures + ISO 4217 (Req. 21.3). Un client appartient à un magasin
 * (`STORE ||--o{ CUSTOMER`) et porte donc le double contexte `(tenant_id, store_id)`.
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte
 * (isolation multi-tenant double niveau, Req. 7.1).
 */
export const customer = sqliteTable(
  'customer',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    name: text('name').notNull(),
  },
  (table) => [index('idx_customer_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * Crédits et remboursements clients — `Credit` (design.md § Data Models). À l'enregistrement d'un
 * crédit (le client doit plus) ou d'un remboursement (le client doit moins) valide, la ligne
 * `credit` et l'entrée File_Sync (`kind: 'credit'`) sont écrites dans une MÊME transaction atomique
 * (Req. 21.4, local-write-first). Montant en unités mineures entières + `currency` ISO 4217 (jamais
 * de flottant — Req. 21.4) ; `kind` ∈ {'credit','repayment'}. Un remboursement ne peut dépasser le
 * solde dû du client dans la devise de l'opération (Req. 21.5, validation domaine). Le solde dû est
 * dérivé de ces lignes (somme crédits − somme remboursements, par devise — Req. 21.3). Entité
 * versionnée (`updated_at`, `version`) : conflit de crédits concurrents = conserver les deux +
 * alerte (Req. 4.7, 21.6). `customer_id` rattache l'opération à une fiche (`CUSTOMER ||--o{ CREDIT`).
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (Req. 7.1), et
 * sur `(tenant_id, store_id, customer_id)` pour calculer instantanément le solde dû d'un client.
 */
export const credit = sqliteTable(
  'credit',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    customerId: text('customer_id').notNull(),
    kind: text('kind').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull(),
  },
  (table) => [
    index('idx_credit_tenant_store').on(table.tenantId, table.storeId),
    index('idx_credit_customer').on(table.tenantId, table.storeId, table.customerId),
  ],
);

/**
 * Articles du catalogue — `Product` (design.md § Data Models). Porte le triplet de prix
 * (Prix_Revient/Prix_Plancher/Prix_Initial) en unités mineures entières + `currency` ISO 4217,
 * et le stock local `stock_qty` du magasin actif (décrémenté à la vente — Req. 10.6,
 * incrémenté à l'approvisionnement — Req. 13.5). Entité versionnée (`updated_at`, `version`)
 * pour la réconciliation de sync (merge des champs — design.md § Moteur de synchronisation).
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (Req. 7.1).
 */
export const product = sqliteTable(
  'product',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    name: text('name').notNull(),
    costMinor: integer('cost_minor').notNull(),
    floorMinor: integer('floor_minor').notNull(),
    initialMinor: integer('initial_minor').notNull(),
    currency: text('currency').notNull(),
    stockQty: integer('stock_qty').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull(),
  },
  (table) => [index('idx_product_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * Ventes — `Sale` (design.md § Data Models). À la confirmation d'une vente (toucher ou voix),
 * l'enregistrement local précède toute tentative réseau (Req. 10.3) : la ligne `sale`, les
 * mouvements de stock associés et l'entrée File_Sync (`kind: 'sale'`) sont écrits dans une
 * MÊME transaction atomique (Req. 3.4, Property 2). Les `lines` (lignes de vente) sont
 * sérialisées en JSON dans la colonne `lines` (round-trip paramétré — Property 5), conformément
 * au modèle `Sale { lines: SaleLine[] }`. Montants en unités mineures entières + `currency`
 * ISO 4217 (jamais de flottant — Req. 10.4, 10.5). Entité versionnée pour la réconciliation
 * (conflit de ventes : conserver les deux — Req. 4.6).
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (Req. 7.1).
 */
export const sale = sqliteTable(
  'sale',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    createdAt: integer('created_at').notNull(),
    lines: text('lines').notNull(),
    totalMinor: integer('total_minor').notNull(),
    currency: text('currency').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull(),
  },
  (table) => [index('idx_sale_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * Mouvements de stock — `StockMovement` (design.md § Data Models). Chaque vente confirmée écrit
 * un mouvement par ligne avec un `delta` signé négatif (décrément — Req. 10.6) ; les
 * approvisionnements (tâche 23) écriront un `delta` positif (Req. 13.5). Écrit dans la même
 * transaction atomique que la vente et son entrée File_Sync. Entité versionnée (conflit de stock :
 * dernier-écrit-gagne + alerte — Req. 4.8).
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (Req. 7.1).
 */
export const stockMovement = sqliteTable(
  'stock_movement',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    productId: text('product_id').notNull(),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull(),
  },
  (table) => [index('idx_stock_movement_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * Catégories de dépense — `ExpenseCategory` (design.md § Data Models). Chaque dépense est
 * classée par exactement une catégorie ; à défaut de sélection, la catégorie par défaut
 * « Non catégorisé » est appliquée (Req. 12.7, Property 34). Une catégorie appartient à un
 * magasin et porte donc le double contexte `(tenant_id, store_id)`.
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (Req. 7.1).
 */
export const expenseCategory = sqliteTable(
  'expense_category',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    label: text('label').notNull(),
  },
  (table) => [index('idx_expense_category_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * Dépenses — `Expense` (design.md § Data Models). À la validation d'une dépense (voix, OCR de
 * reçu ou formulaire tactile — Req. 12.5), l'enregistrement local précède toute tentative réseau :
 * la ligne `expense` et l'entrée File_Sync (`kind: 'expense'`) sont écrites dans une MÊME
 * transaction atomique (Req. 12.1, local-write-first). Montant en unités mineures entières +
 * `currency` ISO 4217 (jamais de flottant — Req. 12.2, 12.3). `category_id` référence exactement
 * une catégorie (défaut « Non catégorisé » — Req. 12.7). `source` trace le mode de saisie. Entité
 * versionnée pour la réconciliation de sync. Le montant alimente la Marge_Nette (Req. 12.8) et la
 * dépense est interrogeable via le RAG_Structure, par catégorie et par devise (Req. 12.9).
 *
 * Indexée sur `(tenant_id, store_id)` (Req. 7.1), et sur `(tenant_id, store_id, category_id)` et
 * `(tenant_id, store_id, currency)` pour des interrogations RAG_Structure instantanées par
 * catégorie et par devise (Req. 12.9).
 */
export const expense = sqliteTable(
  'expense',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull(),
    categoryId: text('category_id').notNull(),
    source: text('source').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull(),
  },
  (table) => [
    index('idx_expense_tenant_store').on(table.tenantId, table.storeId),
    index('idx_expense_category').on(table.tenantId, table.storeId, table.categoryId),
    index('idx_expense_currency').on(table.tenantId, table.storeId, table.currency),
  ],
);

/**
 * Approvisionnements — `Supply` (design.md § Data Models). Le magasinier enregistre un
 * réapprovisionnement valide (tâche 23.1) : l'opération est écrite en local (< 1 s), le stock
 * local de l'article concerné est incrémenté pour le magasin actif (Req. 13.5), un mouvement de
 * stock `delta` positif est enregistré (cf. `stock_movement`), et une entrée File_Sync
 * (`kind: 'supply'`) est enfilée dans la MÊME transaction atomique — sans dépendance réseau.
 *
 * L'origine est mutuellement exclusive (Req. 13.1, 13.2, 13.3) : `origin_type` vaut `'import'`
 * (Pays_Import dans `import_country`, `supplier` NULL) ou `'local'` (Fournisseur dans `supplier`,
 * `import_country` NULL). La quantité est un entier dans 1..999 999 et le coût unitaire un entier
 * en unités mineures dans 1..99 999 999 999 (Req. 13.4 ; jamais de flottant). Entité versionnée
 * pour la réconciliation de sync.
 *
 * Indexée sur `(tenant_id, store_id)` comme toute table portant le double contexte (Req. 7.1).
 */
export const supply = sqliteTable(
  'supply',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    productId: text('product_id').notNull(),
    qty: integer('qty').notNull(),
    unitCostMinor: integer('unit_cost_minor').notNull(),
    currency: text('currency').notNull(),
    originType: text('origin_type').notNull(),
    importCountry: text('import_country'),
    supplier: text('supplier'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    version: integer('version').notNull(),
  },
  (table) => [index('idx_supply_tenant_store').on(table.tenantId, table.storeId)],
);

/**
 * Demandes d'autorisation de réduction — `PriceAuthorizationRequest` (design.md § Data Models).
 * Cohérent avec `domain/price-authorization.ts`. Lorsqu'un prix saisi est strictement inférieur
 * au Prix_Plancher (Req. 11.4), la validation de la ligne est bloquée et une
 * Demande_Autorisation_Reduction adressée au Role_Patron peut être créée (Req. 11.6) : elle est
 * persistée **localement** (offline-first, Req. 11.9), en attente de décision. Une décision du
 * Role_Patron fait passer `status` à `granted` (Req. 11.7) ou `refused` (Req. 11.8).
 *
 * `sale_line_ref` référence la ligne de vente concernée ; `requested_price_minor` est le prix
 * négocié demandé en unités mineures entières. La table porte le double contexte
 * `(tenant_id, store_id)` (isolation, Req. 7.1) et est indexée en conséquence, ainsi que sur
 * `status` pour retrouver efficacement les demandes en attente.
 */
export const priceAuthorizationRequest = sqliteTable(
  'price_authorization_request',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    storeId: text('store_id').notNull(),
    saleLineRef: text('sale_line_ref').notNull(),
    requestedPriceMinor: integer('requested_price_minor').notNull(),
    status: text('status').notNull().default('pending'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_price_authorization_request_tenant_store').on(table.tenantId, table.storeId),
    index('idx_price_authorization_request_status').on(table.status),
  ],
);
