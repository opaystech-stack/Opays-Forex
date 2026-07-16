import { Injectable, Logger } from '@nestjs/common';
import { Worker } from 'worker_threads';
import { join } from 'path';
import type { OipDataProvider, OipExecutionContext } from './sdk/oip-data-provider';

/**
 * Runner de Sandbox OIP — Isolate V8 via isolated-vm, hébergé dans un WORKER
 * THREAD.
 *
 * Contexte : le host Callback de isolated-vm doit être SYNCHRONE et retourner
 * une valeur « plain » (string JSON). Or le provider OIP est asynchrone (DB
 * Nest). `deasync` (pont synchrone classique) n'est pas buildable sur cet
 * environnement (pas de toolchain C++), et isolated-vm refuse une Promise en
 * retour de Callback (« could not be cloned »).
 *
 * Solution : l'Isolate tourne DANS un worker thread. Le host Callback `hostCall`
 * (synchrone) poste l'appel au thread principal puis bloque le worker via
 * `Atomics.wait`. Le thread principal exécute le provider Nest réel, écrit le
 * JSON dans une SharedArrayBuffer et réveille le worker via `Atomics.notify`
 * (réveil futex, sans dépendre de la event-loop). Le provider reste sur le
 * thread principal => isolation tenant intacte et assertions de test valides.
 *
 * Garanties :
 *  - mémoire plafonnée à 128 Mo (memoryLimit) ;
 *  - durée plafonnée à 2 s (timeout) ;
 *  - aucun accès FS/réseau/DB direct depuis l'isolate : il ne parle qu'au SDK
 *    (cloisonné par tenantId).
 */
@Injectable()
export class OipSandboxService {
  private readonly logger = new Logger(OipSandboxService.name);

  private readonly MEMORY_LIMIT_MB = 128;
  private readonly TIMEOUT_MS = 2000;
  private readonly SAB_SIZE = 8 * 1024 * 1024; // 8 Mo pour les JSON de résultat

  async run(
    ctx: OipExecutionContext,
    skillCode: string,
    sdk: OipDataProvider,
    args: Record<string, unknown>,
  ): Promise<{ ok: boolean; result?: unknown; error?: string }> {
    const sab = new SharedArrayBuffer(this.SAB_SIZE);
    const worker = new Worker(join(__dirname, 'oip-sandbox.worker.js'), {
      workerData: { sab },
    });

    const ctrl = new Int32Array(sab, 0, 1);

    return new Promise<{ ok: boolean; result?: unknown; error?: string }>((resolve) => {
      const methods: Record<string, (...a: unknown[]) => Promise<unknown>> = {
        listCustomers: () => sdk.listCustomers(ctx),
        listProducts: () => sdk.listProducts(ctx),
        getStock: (p) => sdk.getStock(ctx, String(p)),
        creerVente: (p) => sdk.creerVente(ctx, p as Record<string, unknown>),
        creerFacture: (p) => sdk.creerFacture(ctx, p as Record<string, unknown>),
        enregistrerMouvement: (p) => sdk.enregistrerMouvement(ctx, p as Record<string, unknown>),
        autoBulkBreak: (productId, qty) => sdk.autoBulkBreak(ctx, String(productId), Number(qty)),
      };

      const strView = new Uint16Array(sab, 8, (sab.byteLength - 8) / 2);

      const writeResult = (out: string | null, error: string | null) => {
        const s = error ?? out ?? '';
        const len = Math.min(s.length, strView.length);
        for (let i = 0; i < len; i++) strView[i] = s.charCodeAt(i);
        new Int32Array(sab, 0, 2)[1] = len;
        ctrl[0] = error ? 2 : 1;
        Atomics.notify(ctrl, 0);
      };

      const timer = setTimeout(() => {
        worker.terminate();
        resolve({ ok: false, error: `sandbox:timeout ${this.TIMEOUT_MS}ms` });
      }, this.TIMEOUT_MS + 500);

      worker.on('message', (msg: { type: string; callId?: number; name?: string; argsJson?: string; json?: string }) => {
        if (msg.type === 'call') {
          const name = msg.name as string;
          const callArgs = JSON.parse(msg.argsJson ?? '[]') as unknown[];
          Promise.resolve()
            .then(() => methods[name](...callArgs))
            .then((out) => writeResult(JSON.stringify(out), null))
            .catch((e) => writeResult(null, String((e && e.message) || e)));
        } else if (msg.type === 'done') {
          clearTimeout(timer);
          worker.terminate();
          try {
            resolve(JSON.parse(msg.json ?? '{"ok":false,"error":"no-result"}'));
          } catch {
            resolve({ ok: false, error: 'sandbox:invalid-result' });
          }
        }
      });

      worker.on('error', (err) => {
        clearTimeout(timer);
        worker.terminate();
        this.logger.warn(`Sandbox OIP en erreur (tenant=${ctx.tenantId}): ${err.message}`);
        resolve({ ok: false, error: `sandbox:${err.message}` });
      });

      worker.postMessage({ type: 'run', skillCode, ctx, args });
    });
  }
}
