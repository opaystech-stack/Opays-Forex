/**
 * @jest-environment node
 *
 * Tests d'intégration — File_OCR et orchestration de traitement (couche Data, tâche 17.1).
 *
 * Feature: mobile-expo-rewrite
 * Requirements:
 *   - 17.1/17.2 : capture (photo) / import (document) via l'abstraction `OcrFileSource`.
 *   - 17.3 : rejet d'une soumission non conforme (format/taille), AUCUNE entrée ajoutée.
 *   - 17.4/17.5 : enfilage local persistant sans dépendance réseau.
 *   - 17.6/17.7 : conservation jusqu'à confirmation + restauration des entrées non confirmées.
 *   - 17.8/17.9 : reprise bornée (≤ 3, ≥ 30 s) puis `failed` + notification, sans suppression.
 *
 * S'exécute sur un vrai moteur SQLite EN MÉMOIRE (`InMemoryLocalDatabase`, sql.js) : vraies
 * requêtes paramétrées, vraies transactions, migrations réelles (table `ocr_queue`). Aucun
 * simulacre de données. Les tests de propriété nommés (Property 47/48/49) relèvent des tâches
 * 17.2/17.3/17.4 et ne sont PAS implémentés ici.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import initSqlJs from 'sql.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { InMemoryLocalDatabase } from './in-memory-database';
import { ENCRYPTION_KEY_HEX_LENGTH } from './local-database';
import { MAX_OCR_FILE_BYTES, OCR_RETRY_DELAY_MS } from '../domain/ocr';
import type { TenantContext } from './repository';
import {
  OcrQueueService,
  OCR_QUEUE_TABLE,
  type OcrFileSource,
  type OcrFailureNotifier,
  type OcrProvider,
  type OcrResult,
  type StoredOcrEntry,
} from './ocr-queue';
import type { OcrFileInput } from '../domain/ocr';

const VALID_KEY = 'a'.repeat(ENCRYPTION_KEY_HEX_LENGTH);

const requireFromHere = createRequire(__filename);
const sqlJsConfig = {
  wasmBinary: readFileSync(requireFromHere.resolve('sql.js/dist/sql-wasm.wasm')),
  locateFile: (file: string) => requireFromHere.resolve(`sql.js/dist/${file}`),
};

const CTX: TenantContext = { tenantId: 'boss-1', storeId: 'store-1' };

const VALID_PHOTO: OcrFileInput = {
  uri: 'file:///tmp/facture.jpg',
  mime: 'image/jpeg',
  sizeBytes: 250_000,
};

/** Provider OCR qui réussit toujours. */
class AlwaysOkProvider implements OcrProvider {
  async process(): Promise<OcrResult> {
    return { text: 'facture reconnue' };
  }
}

/** Provider OCR qui échoue systématiquement (pour exercer la politique de reprise). */
class AlwaysFailProvider implements OcrProvider {
  async process(): Promise<OcrResult> {
    throw new Error('moteur OCR indisponible');
  }
}

/** Notifier de test qui mémorise les notifications d'échec. */
class RecordingNotifier implements OcrFailureNotifier {
  readonly calls: Array<{ entry: StoredOcrEntry; message: string }> = [];
  notifyFailure(entry: StoredOcrEntry, message: string): void {
    this.calls.push({ entry, message });
  }
}

describe('OcrQueueService — File_OCR (tâche 17.1)', () => {
  let db: InMemoryLocalDatabase;
  let seq: number;

  beforeEach(async () => {
    db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig);
    await db.open(VALID_KEY);
    seq = 0;
  });

  afterEach(async () => {
    await db.close();
  });

  function makeService(opts?: {
    provider?: OcrProvider;
    fileSource?: OcrFileSource;
    notifier?: OcrFailureNotifier;
    now?: () => number;
  }): OcrQueueService {
    return new OcrQueueService({
      db,
      provider: opts?.provider ?? new AlwaysOkProvider(),
      fileSource: opts?.fileSource,
      notifier: opts?.notifier,
      idFactory: () => `ocr-${++seq}`,
      now: opts?.now,
    });
  }

  describe('soumission et persistance (Req. 17.3, 17.4, 17.5)', () => {
    it('enfile une photo valide et la persiste comme entrée pending', async () => {
      const service = makeService({ now: () => 1_000 });
      const result = await service.submit(CTX, VALID_PHOTO);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.entry.status).toBe('pending');
      expect(result.entry.attempts).toBe(0);
      expect(result.entry.mime).toBe('image/jpeg');

      const pending = await service.loadUnconfirmed(CTX);
      expect(pending).toHaveLength(1);
      expect(pending[0]?.localId).toBe(result.entry.localId);
    });

    it('rejette un format non conforme sans ajouter d’entrée (Req. 17.3)', async () => {
      const service = makeService();
      const result = await service.submit(CTX, {
        uri: 'file:///tmp/x.gif',
        mime: 'image/gif',
        sizeBytes: 1_000,
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('format');
      expect(await service.loadUnconfirmed(CTX)).toHaveLength(0);
    });

    it('rejette un fichier au-delà de 10 Mo sans ajouter d’entrée (Req. 17.3)', async () => {
      const service = makeService();
      const result = await service.submit(CTX, {
        uri: 'file:///tmp/gros.pdf',
        mime: 'application/pdf',
        sizeBytes: MAX_OCR_FILE_BYTES + 1,
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('taille');
      expect(await service.loadUnconfirmed(CTX)).toHaveLength(0);
    });
  });

  describe('capture / import via abstraction (Req. 17.1, 17.2)', () => {
    it('capture une photo via OcrFileSource puis l’enfile', async () => {
      const fileSource: OcrFileSource = {
        capturePhoto: async () => VALID_PHOTO,
        importDocument: async () => null,
      };
      const service = makeService({ fileSource });
      const result = await service.capturePhoto(CTX);
      expect(result.ok).toBe(true);
      expect(await service.loadUnconfirmed(CTX)).toHaveLength(1);
    });

    it('traite l’annulation de l’import sans enfiler (Req. 17.3)', async () => {
      const fileSource: OcrFileSource = {
        capturePhoto: async () => null,
        importDocument: async () => null,
      };
      const service = makeService({ fileSource });
      const result = await service.importDocument(CTX);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe('annulation');
      expect(await service.loadUnconfirmed(CTX)).toHaveLength(0);
    });
  });

  describe('persistance et restauration au redémarrage (Req. 17.6, 17.7)', () => {
    it('restaure les entrées non confirmées après redémarrage simulé', async () => {
      const service = makeService({ now: () => 1_000 });
      await service.submit(CTX, VALID_PHOTO);

      // Redémarrage : rouvre une base à partir de l'image binaire.
      const snapshot = db.exportSnapshot();
      await db.close();
      db = new InMemoryLocalDatabase(initSqlJs as never, sqlJsConfig, snapshot);
      await db.open(VALID_KEY);

      const restored = await new OcrQueueService({
        db,
        provider: new AlwaysOkProvider(),
      }).loadUnconfirmed(CTX);
      expect(restored).toHaveLength(1);
      expect(restored[0]?.status).toBe('pending');
    });

    it('ne restaure pas une entrée confirmée (done)', async () => {
      const service = makeService({ now: () => 1_000 });
      const submitted = await service.submit(CTX, VALID_PHOTO);
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;

      const outcome = await service.processEntry(CTX, submitted.entry.localId);
      expect(outcome.status).toBe('done');
      expect(await service.loadUnconfirmed(CTX)).toHaveLength(0);
    });

    it('isole les entrées par tenant + magasin (Req. 7.1)', async () => {
      const service = makeService({ now: () => 1_000 });
      await service.submit(CTX, VALID_PHOTO);
      await service.submit({ tenantId: 'boss-1', storeId: 'store-2' }, VALID_PHOTO);

      const store1 = await service.loadUnconfirmed(CTX);
      expect(store1).toHaveLength(1);
      expect(store1[0]?.storeId).toBe('store-1');
    });
  });

  describe('politique de reprise (Req. 17.8, 17.9)', () => {
    it('conserve l’entrée et planifie une reprise ≥ 30 s après un échec', async () => {
      const now = 10_000;
      const service = makeService({ provider: new AlwaysFailProvider(), now: () => now });
      const submitted = await service.submit(CTX, VALID_PHOTO);
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;

      const outcome = await service.processEntry(CTX, submitted.entry.localId);
      expect(outcome.status).toBe('pending');
      if (outcome.status !== 'pending') return;
      expect(outcome.entry.attempts).toBe(1);
      expect(outcome.nextAttemptAt).toBe(now + OCR_RETRY_DELAY_MS);

      // L'entrée n'est pas due tant que l'échéance n'est pas atteinte.
      expect(await service.loadDueForProcessing(CTX, now + 1_000)).toHaveLength(0);
      expect(await service.loadDueForProcessing(CTX, now + OCR_RETRY_DELAY_MS)).toHaveLength(1);
    });

    it('marque failed + notifie après 3 échecs, sans supprimer l’entrée (Req. 17.9)', async () => {
      const notifier = new RecordingNotifier();
      let clock = 10_000;
      const service = makeService({
        provider: new AlwaysFailProvider(),
        notifier,
        now: () => clock,
      });
      const submitted = await service.submit(CTX, VALID_PHOTO);
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;
      const id = submitted.entry.localId;

      const first = await service.processEntry(CTX, id);
      expect(first.status).toBe('pending');
      clock += OCR_RETRY_DELAY_MS;
      const second = await service.processEntry(CTX, id);
      expect(second.status).toBe('pending');
      clock += OCR_RETRY_DELAY_MS;
      const third = await service.processEntry(CTX, id);
      expect(third.status).toBe('failed');

      expect(notifier.calls).toHaveLength(1);

      // L'entrée est conservée (non supprimée) avec le statut failed.
      const stillThere = await service.findEntry(CTX, id);
      expect(stillThere?.status).toBe('failed');
      expect(stillThere?.attempts).toBe(3);

      const count = await db.transaction((tx) =>
        tx.get<{ n: number }>({ sql: `SELECT COUNT(*) AS n FROM ${OCR_QUEUE_TABLE}` }),
      );
      expect(count?.n).toBe(1);
    });
  });
});
