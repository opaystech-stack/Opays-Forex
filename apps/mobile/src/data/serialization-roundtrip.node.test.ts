/**
 * @jest-environment node
 *
 * Test de propriété — Property 5 : Sérialisation paramétrée sans concaténation (tâche 5.5).
 *
 * **Validates: Requirements 3.1, 4.1**
 *
 * Property 5 (design.md § Correctness Properties) :
 *   « Pour toute entité persistée, la sérialisation puis désérialisation de son payload
 *     File_Sync (JSON) produit une valeur équivalente (round-trip de sérialisation). »
 *
 * Le test exerce le CHEMIN DE PRODUCTION réel :
 *   `BaseRepository.save` → `SqliteSyncEnqueuer.enqueue` → `enqueueSyncEntry`
 *   (payload = `JSON.stringify(definition.toRow(entity))`), puis relecture via `readSyncQueue`.
 * Il s'appuie sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) avec de
 * vraies requêtes paramétrées : aucune valeur n'est concaténée dans le texte SQL (Req. 3.1, 4.1).
 * Les générateurs incluent volontairement des chaînes « pièges » (guillemets, point-virgule,
 * antislash, fragments de type injection SQL, unicode, sauts de ligne) afin de démontrer que le
 * round-trip reste exact quel que soit le contenu — propriété rendue possible par la
 * sérialisation JSON et les requêtes paramétrées.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import {
  BaseRepository,
  SqliteAuditLogWriter,
  type RepositoryDefinition,
  type SyncEntityKind,
  type TenantContext,
  type TenantScoped,
} from './repository';
import { readSyncQueue, SqliteSyncEnqueuer, SYNC_ENTITY_KINDS } from './sync-queue';

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Contexte d'isolation actif : toutes les entités générées y appartiennent. */
const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

// ---------------------------------------------------------------------------------------------
// Entité métier générique représentative + définition de dépôt (mapping colonnes <-> entité)
// ---------------------------------------------------------------------------------------------

/**
 * Entité persistée représentative couvrant les types de champs des entités du domaine
 * (vente, dépense, approvisionnement, client, crédit, produit) : identifiant, libellés textuels,
 * montants en unités mineures entières, code devise, quantité, horodatage.
 */
interface PersistedEntity extends TenantScoped {
  readonly id: string;
  readonly name: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly qty: number;
  readonly note: string;
  readonly createdAt: number;
}

const ENTITY_TABLE = 'entity';

/** Construit la définition de dépôt pour un type de synchronisation donné (variété des `kind`). */
function defForKind(kind: SyncEntityKind): RepositoryDefinition<PersistedEntity> {
  return {
    tableName: ENTITY_TABLE,
    syncKind: kind,
    idOf: (e) => e.id,
    toRow: (e) => ({
      id: e.id,
      name: e.name,
      amount_minor: e.amountMinor,
      currency: e.currency,
      qty: e.qty,
      note: e.note,
      created_at: e.createdAt,
      tenant_id: e.tenantId,
      store_id: e.storeId,
    }),
    fromRow: (row) => ({
      id: String(row['id']),
      name: String(row['name']),
      amountMinor: Number(row['amount_minor']),
      currency: String(row['currency']),
      qty: Number(row['qty']),
      note: String(row['note']),
      createdAt: Number(row['created_at']),
      tenantId: String(row['tenant_id']),
      storeId: String(row['store_id']),
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Générateurs (constreints sur l'espace d'entrée valide)
// ---------------------------------------------------------------------------------------------

/** Devises ISO 4217 plausibles dans le contexte RDC + zones franc/USD/EUR. */
const currencyArb = fc.constantFrom('CDF', 'USD', 'EUR', 'XAF', 'XOF', 'RWF');

/**
 * Texte « piège » : chaînes ordinaires + cas spéciaux JSON/SQL (guillemets, point-virgule,
 * antislash, tentative d'injection, unicode/emoji, sauts de ligne). Le `\u0000` est exclu :
 * un NUL brut n'a pas de sémantique métier et certains pilotes TEXT le tronquent.
 */
const trickyTextArb = fc
  .oneof(
    fc.string(),
    fc.constantFrom(
      "Robert'); DROP TABLE entity;--",
      '{"nested":"json","n":42}',
      'café ☕ — perles',
      '💰🧵👗',
      'guillemets "doubles" et \'simples\'',
      'antislash \\ slash / et %',
      'ligne1\nligne2\ttabulation',
      '',
    ),
  )
  .filter((s) => !s.includes('\u0000'));

/** Montant en unités mineures : entier strictement positif, plafond métier (jamais flottant). */
const amountMinorArb = fc.integer({ min: 1, max: 999_999_999_999 });

/** Quantité : entier strictement positif borné. */
const qtyArb = fc.integer({ min: 1, max: 999_999 });

const entityArb: fc.Arbitrary<PersistedEntity> = fc.record({
  // `id` sans caractères de contrôle (colonnes brutes) : un UUID couvre l'espace utile.
  id: fc.uuid(),
  name: trickyTextArb,
  amountMinor: amountMinorArb,
  currency: currencyArb,
  qty: qtyArb,
  note: trickyTextArb,
  createdAt: fc.integer({ min: 0, max: 4_102_444_800_000 }),
  // L'entité appartient toujours au contexte actif (sinon l'écriture serait refusée — Req. 7.4).
  tenantId: fc.constant(CTX.tenantId),
  storeId: fc.constant(CTX.storeId),
});

const kindArb = fc.constantFrom(...SYNC_ENTITY_KINDS);

// ---------------------------------------------------------------------------------------------
// Propriété
// ---------------------------------------------------------------------------------------------

describe('Property 5 — round-trip de sérialisation du payload File_Sync (tâche 5.5)', () => {
  let db: InMemoryLocalDatabase;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    // Table métier représentative (DDL sans aucune valeur utilisateur).
    await db.transaction((tx) =>
      tx.run({
        sql: `CREATE TABLE IF NOT EXISTS ${ENTITY_TABLE} (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                amount_minor INTEGER NOT NULL,
                currency TEXT NOT NULL,
                qty INTEGER NOT NULL,
                note TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                tenant_id TEXT NOT NULL,
                store_id TEXT NOT NULL
              )`,
      }),
    );
  });

  afterEach(async () => {
    await db.close();
  });

  // Feature: mobile-expo-rewrite, Property 5: Sérialisation paramétrée sans concaténation — pour
  // toute entité persistée, la sérialisation puis désérialisation de son payload File_Sync (JSON)
  // produit une valeur équivalente (round-trip de sérialisation).
  it('toute entité persistée : sérialiser puis désérialiser son payload File_Sync est équivalent', async () => {
    await fc.assert(
      fc.asyncProperty(entityArb, kindArb, async (entity, kind) => {
        const def = defForKind(kind);
        const repo = new BaseRepository<PersistedEntity>(db, def, {
          audit: new SqliteAuditLogWriter(db),
          syncEnqueuer: new SqliteSyncEnqueuer(() => 1_700_000_000_000),
        });

        // Écriture local-write-first : entité + entrée File_Sync dans une même transaction.
        // Le payload enfilé est `JSON.stringify(def.toRow(entity))` (sérialisation de production).
        await repo.save(CTX, entity);

        // L'entrée la plus récente correspond à cette écriture (la file n'est jamais réordonnée).
        const queue = await db.transaction((tx) => readSyncQueue(tx, CTX));
        const persistedPayload = queue[queue.length - 1]!.payload;

        // Round-trip de sérialisation : désérialiser le payload reproduit la valeur sérialisée...
        const deserialized = JSON.parse(persistedPayload);
        expect(deserialized).toEqual(def.toRow(entity));

        // ...et reconstruire l'entité depuis ce payload redonne une entité équivalente.
        expect(def.fromRow(deserialized)).toEqual(entity);
      }),
      { numRuns: 200 },
    );
  });
});
