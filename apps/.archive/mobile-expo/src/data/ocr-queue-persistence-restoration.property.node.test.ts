/**
 * @jest-environment node
 *
 * Test BASÉ SUR LES PROPRIÉTÉS (fast-check) — tâche 17.3.
 *
 * Feature: mobile-expo-rewrite, Property 48: Persistance et restauration de la File_OCR — Pour tout
 * ensemble d'entrées File_OCR non confirmées, elles sont conservées jusqu'à confirmation de leur
 * traitement et toutes restaurées après redémarrage simulé.
 *
 * Validates: Requirements 17.6, 17.7
 *
 * Le test s'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, MIGRATIONS RÉELLES (table `ocr_queue` créée par la
 * migration `0005_ocr_queue` exécutée à l'ouverture). Aucun simulacre de données.
 *
 * Stratégie : pour chaque itération, on génère un ensemble d'entrées dans un contexte actif, chacune
 * amenée — via le CHEMIN DE PRODUCTION (`OcrQueueService.submit` + `processEntry`) — vers un statut
 * cible parmi { pending, processing, done, failed }. Les entrées `done` sont confirmées (Req. 17.6) ;
 * toutes les autres sont « non confirmées ». On vérifie d'abord sur la base vivante que
 * `loadUnconfirmed` renvoie EXACTEMENT les entrées non confirmées, puis on simule un REDÉMARRAGE
 * (export de l'image binaire, fermeture, réouverture sur les mêmes octets) et on revérifie que les
 * mêmes entrées non confirmées — et elles seules — sont restaurées, statut préservé ≠ 'done'
 * (Req. 17.7).
 *
 * Convention PBT (cf. jest.setup.ts) : fast-check, ≥ 100 itérations, une seule fonction de test par
 * propriété de conception.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import { OCR_RETRY_DELAY_MS, type OcrFileInput, type OcrStatus } from '../domain/ocr';
import type { TenantContext } from './repository';
import {
  OcrQueueService,
  OCR_QUEUE_TABLE,
  type OcrProvider,
  type OcrResult,
  type StoredOcrEntry,
} from './ocr-queue';

/** Clé de chiffrement valide (256 bits = 64 hex). Sans effet en mémoire, exigée par le contrat. */
const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

/** Localise le binaire WebAssembly de sql.js (hoisté en racine du monorepo). */
const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

/** Photo valide (JPEG, < 10 Mo) : l'enfilage produit toujours une entrée `pending`. */
const VALID_PHOTO: OcrFileInput = {
  uri: 'file:///tmp/facture.jpg',
  mime: 'image/jpeg',
  sizeBytes: 250_000,
};

/**
 * Provider OCR commutable : `mode = 'ok'` confirme le traitement (→ done) ; `mode = 'fail'` exerce
 * la politique de reprise (→ pending puis failed). Permet d'amener chaque entrée vers son statut
 * cible par le chemin de production réel (`processEntry`).
 */
class SwitchableProvider implements OcrProvider {
  mode: 'ok' | 'fail' = 'ok';
  async process(): Promise<OcrResult> {
    if (this.mode === 'fail') {
      throw new Error('échec OCR simulé');
    }
    return { text: 'facture reconnue' };
  }
}

const TENANT_POOL = ['boss-1', 'boss-2'] as const;
const STORE_POOL = ['store-1', 'store-2'] as const;
const STATUS_POOL = ['pending', 'processing', 'done', 'failed'] as const;

const contextArb: fc.Arbitrary<TenantContext> = fc.record({
  tenantId: fc.constantFrom(...TENANT_POOL),
  storeId: fc.constantFrom(...STORE_POOL),
});

/** Ensemble de statuts cibles (1..8) à matérialiser dans le contexte actif. */
const targetsArb: fc.Arbitrary<readonly OcrStatus[]> = fc.array(
  fc.constantFrom<OcrStatus>(...STATUS_POOL),
  { minLength: 1, maxLength: 8 },
);

describe('Persistance et restauration de la File_OCR (Property 48)', () => {
  let db: InMemoryLocalDatabase;
  let provider: SwitchableProvider;
  let clock: number;
  let seq: number;
  let service: OcrQueueService;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY); // exécute les migrations réelles (table ocr_queue)
    provider = new SwitchableProvider();
    clock = 1_000;
    seq = 0;
    service = new OcrQueueService({
      db,
      provider,
      idFactory: () => `ocr-${++seq}`,
      now: () => clock,
    });
  });

  afterEach(async () => {
    await db.close();
  });

  /** Force le statut `processing` (entrée saisie mais app fermée en plein traitement) — SQL paramétré. */
  async function markProcessing(entry: StoredOcrEntry): Promise<void> {
    await db.transaction((tx) =>
      tx.run({
        sql: `UPDATE ${OCR_QUEUE_TABLE} SET status = ?, updated_at = ?
              WHERE local_id = ? AND tenant_id = ? AND store_id = ?`,
        params: ['processing', clock, entry.localId, entry.tenantId, entry.storeId],
      }),
    );
  }

  /** Amène une entrée fraîchement enfilée (pending) vers son statut cible via le chemin de production. */
  async function driveToStatus(
    ctx: TenantContext,
    entry: StoredOcrEntry,
    target: OcrStatus,
  ): Promise<void> {
    if (target === 'pending') {
      return; // déjà pending après submit
    }
    if (target === 'processing') {
      await markProcessing(entry);
      return;
    }
    if (target === 'done') {
      provider.mode = 'ok';
      const outcome = await service.processEntry(ctx, entry.localId);
      expect(outcome.status).toBe('done');
      return;
    }
    // target === 'failed' : 3 échecs successifs (≥ 30 s d'écart) → failed
    provider.mode = 'fail';
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await service.processEntry(ctx, entry.localId);
      clock += OCR_RETRY_DELAY_MS;
    }
    const failed = await service.findEntry(ctx, entry.localId);
    expect(failed?.status).toBe('failed');
  }

  // Feature: mobile-expo-rewrite, Property 48: Persistance et restauration de la File_OCR
  it('conserve les entrées non confirmées (≠ done) et les restaure toutes après redémarrage simulé', async () => {
    await fc.assert(
      fc.asyncProperty(contextArb, targetsArb, async (ctx, targets) => {
        // Table vierge + horloge/identifiants réinitialisés à chaque itération (moteur réutilisé).
        await db.transaction((tx) => tx.run({ sql: `DELETE FROM ${OCR_QUEUE_TABLE}` }));
        clock = 1_000;
        seq = 0;

        // Matérialise chaque statut cible via le chemin de production (submit puis transition).
        const expectedUnconfirmed = new Set<string>();
        for (const target of targets) {
          const submitted = await service.submit(ctx, VALID_PHOTO);
          expect(submitted.ok).toBe(true);
          if (!submitted.ok) return;
          await driveToStatus(ctx, submitted.entry, target);
          if (target !== 'done') {
            expectedUnconfirmed.add(submitted.entry.localId);
          }
          clock += 1; // horodatages d'enfilage distincts (ordre déterministe)
        }

        // --- Base VIVANTE : loadUnconfirmed renvoie EXACTEMENT les entrées non confirmées.
        const live = await service.loadUnconfirmed(ctx);
        expect(new Set(live.map((e) => e.localId))).toEqual(expectedUnconfirmed);
        for (const e of live) {
          expect(e.status).not.toBe('done');
        }

        // --- REDÉMARRAGE SIMULÉ : export de l'image binaire, fermeture, réouverture (mêmes octets).
        const snapshot = db.exportSnapshot();
        const reopened = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig, snapshot);
        await reopened.open(VALID_KEY);
        try {
          const serviceAfterRestart = new OcrQueueService({
            db: reopened,
            provider: new SwitchableProvider(),
            now: () => clock,
          });

          const restored = await serviceAfterRestart.loadUnconfirmed(ctx);
          // Toutes les entrées non confirmées — et elles seules — sont restaurées (Req. 17.7).
          expect(new Set(restored.map((e) => e.localId))).toEqual(expectedUnconfirmed);
          // Aucune entrée confirmée (done) n'est restaurée ; les statuts survivent au redémarrage.
          for (const e of restored) {
            expect(e.status).not.toBe('done');
          }
        } finally {
          await reopened.close();
        }
      }),
      { numRuns: 150 },
    );
  });
});
