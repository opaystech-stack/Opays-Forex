// Moteur de synchronisation bidirectionnelle (offline-first) — tâche 7.1.
//
// Feature: mobile-expo-rewrite — couche Data (offline-first strict).
// Requirements:
//   - 4.1 : déclenchement (réseau détecté & non restreint WiFi le cas échéant) ET File_Sync non
//           vide ⇒ UPLOAD des modifications locales AVANT le DOWNLOAD des mises à jour serveur.
//   - 4.2 : retirer de la File_Sync les entrées confirmées par le backend, DANS la même session.
//   - 4.3 : en cas d'échec d'envoi, conserver l'entrée et réessayer jusqu'à 5 tentatives avec un
//           délai exponentiel démarrant à 1 s (1, 2, 4, 8, 16 s).
//   - 4.4 : au-delà du nombre maximal de tentatives, marquer l'entrée « en erreur » SANS perte de
//           donnée et alerter l'utilisateur.
//   - 4.5 : indicateur de statut non bloquant { synced, pending, syncing, error }.
//   - 4.9 : traiter intégralement les entrées `sale` et `stock_movement` AVANT les `report`.
//
// Conception (design.md § Moteur de synchronisation) :
//   - Déclenchement : changement d'état NetInfo (connecté + non restreint WiFi si l'option
//     l'interdit) ET File_Sync non vide ; plus tâche `expo-background-fetch` périodique.
//   - Ordre : upload AVANT download ; ventes/mouvements de stock AVANT rapports.
//   - Reprise : jusqu'à 5 tentatives, backoff exponentiel 1→16 s ; au-delà, état `error`.
//   - Indicateur non bloquant : { synced, pending, syncing, error }.
//   - Économie data/batterie : batching + compression gzip, option « sync uniquement sur WiFi ».
//   interface SyncEngine {
//     enqueue(tx, entry): Promise<void>;
//     run(ctx): Promise<SyncReport>;   // upload avant download, priorisé
//     status(): SyncStatus;
//   }
//
// Coutures / seams (testabilité, abstractions obligatoires — steering tech.md) :
//   Les paquets natifs `@react-native-community/netinfo`, `expo-background-fetch` et
//   `expo-task-manager`, ainsi que le client API REST (TLS 1.3) et le compresseur gzip, sont
//   abstraits derrière des INTERFACES injectables. Le moteur ne dépend d'AUCUN module natif :
//   il reste donc testable hors appareil avec des implémentations mockées (design.md § Testing).
//   Les adaptateurs concrets (NetInfo, background-fetch, fetch TLS, gzip) sont câblés au moment
//   du wiring applicatif sans toucher au métier.
//
// Sécurité (steering security.md) : le client API n'est jamais instancié ici (pas d'endpoint non
//   authentifié créé) ; le contrat impose un transport chiffré (TLS) côté implémentation. Toutes
//   les requêtes SQL restent paramétrées (Req. 3.7) : aucune valeur n'est concaténée dans le SQL.
//
// Périmètre tâche 7.1 : la « plomberie » du moteur (déclenchement, ordre upload→download,
//   priorisation, reprise bornée, statut, batching+gzip). Les RÈGLES de résolution de conflit
//   (tâche 7.2) ne sont PAS implémentées ici ; on expose seulement la couture
//   `RemoteUpdateApplier` que la tâche 7.2 viendra brancher.

import type { LocalDatabase, SqlRow, Transaction } from './local-database';
import type { SyncEntityKind, TenantContext } from './repository';
import {
  enqueueSyncEntry,
  MAX_SYNC_ATTEMPTS,
  SYNC_ENTITY_KINDS,
  SYNC_QUEUE_TABLE,
  SYNC_STATUSES,
  type Clock,
  type SyncQueueEntry,
  type SyncStatus,
} from './sync-queue';

// ---------------------------------------------------------------------------------------------
// Reprise sur erreur — backoff exponentiel borné (Req. 4.3, 4.4 ; Property 8)
// ---------------------------------------------------------------------------------------------

/** Délai initial de reprise (1 s) ; l'échéancier suit 2^(n-1) s (1, 2, 4, 8, 16). */
export const INITIAL_BACKOFF_MS = 1_000;

/**
 * Délai de reprise (ms) pour la n-ième tentative, n ∈ 1..MAX_SYNC_ATTEMPTS.
 * Échéancier exponentiel démarrant à 1 s : délai = 2^(n-1) × 1000 ms (1, 2, 4, 8, 16 s).
 *
 * @throws {Error} si `attempt` est hors de 1..MAX_SYNC_ATTEMPTS (aucune 6ᵉ tentative planifiée).
 */
export function backoffDelayMs(attempt: number): number {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > MAX_SYNC_ATTEMPTS) {
    throw new Error(
      `Tentative de reprise hors bornes : ${attempt} (attendu 1..${MAX_SYNC_ATTEMPTS}).`,
    );
  }
  return INITIAL_BACKOFF_MS * 2 ** (attempt - 1);
}

// ---------------------------------------------------------------------------------------------
// Priorisation upload — ventes/stock avant rapports (Req. 4.9 ; Property 9)
// ---------------------------------------------------------------------------------------------

/**
 * Groupe de priorité d'un type d'entité pour l'upload :
 *   0 (haute)  : `sale`, `stock_movement` — traités en premier.
 *   1 (moyenne): `supply`, `expense`, `customer`, `credit`.
 *   2 (basse)  : `report` — traités en dernier (Req. 4.9).
 * Au sein d'un même groupe, l'ordre FIFO (position de file `id`) est préservé.
 */
export function syncPriority(kind: SyncEntityKind): number {
  if (kind === 'sale' || kind === 'stock_movement') {
    return 0;
  }
  if (kind === 'report') {
    return 2;
  }
  return 1;
}

/** Trie une copie des entrées par (priorité, position de file) — stable, sans mutation. */
export function prioritizeForUpload(entries: readonly SyncQueueEntry[]): SyncQueueEntry[] {
  return [...entries].sort((a, b) => {
    const pa = syncPriority(a.kind);
    const pb = syncPriority(b.kind);
    if (pa !== pb) {
      return pa - pb;
    }
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

// ---------------------------------------------------------------------------------------------
// Coutures réseau / arrière-plan / transport / compression (toutes injectables et mockables)
// ---------------------------------------------------------------------------------------------

/** État réseau observé (abstraction de `@react-native-community/netinfo`). */
export interface NetworkState {
  /** Une connectivité réseau est disponible. */
  readonly isConnected: boolean;
  /** La connexion active est de type WiFi (utile pour l'option « sync uniquement sur WiFi »). */
  readonly isWifi: boolean;
}

/** Observateur réseau (abstraction NetInfo). Injecté pour rester testable hors appareil. */
export interface NetworkMonitor {
  /** État réseau courant. */
  getState(): Promise<NetworkState>;
  /** Abonnement aux changements d'état ; renvoie une fonction de désabonnement. */
  subscribe(listener: (state: NetworkState) => void): () => void;
}

/** Confirmation d'upload renvoyée par le backend pour une entrée donnée (par `localId`). */
export interface UploadConfirmation {
  /** Identifiant local de l'entrée concernée. */
  readonly localId: string;
  /** `true` si le backend a accepté/persisté l'entrée (elle sera retirée — Req. 4.2). */
  readonly accepted: boolean;
}

/** Mise à jour serveur reçue lors du download (réconciliée par la tâche 7.2). */
export interface RemoteUpdate {
  readonly kind: SyncEntityKind;
  readonly localId?: string;
  /** Payload JSON sérialisé de l'entité distante. */
  readonly payload: string;
}

/** Lot d'upload compressé (batching + gzip — économie data RDC). */
export interface UploadBatch {
  /** Entrées incluses dans le lot (pour corréler les confirmations). */
  readonly entries: readonly SyncQueueEntry[];
  /** Algorithme de compression appliqué au corps. */
  readonly encoding: 'gzip';
  /** Corps compressé du lot (issu de la sérialisation JSON des entrées). */
  readonly body: Uint8Array;
}

/**
 * Client de synchronisation backend (abstraction du client API REST sur TLS 1.3).
 *
 * Le contrat impose un transport chiffré côté implémentation (TLS) ; aucune implémentation
 * concrète n'est fournie ici (aucun endpoint non authentifié n'est créé — steering security.md).
 */
export interface SyncBackend {
  /** Envoie un lot compressé et renvoie une confirmation par entrée. */
  upload(ctx: TenantContext, batch: UploadBatch): Promise<readonly UploadConfirmation[]>;
  /** Télécharge les mises à jour serveur depuis `sinceMs` (epoch ms). */
  download(ctx: TenantContext, sinceMs: number): Promise<readonly RemoteUpdate[]>;
}

/** Compresseur (abstraction gzip). Injecté pour éviter toute dépendance native dans le métier. */
export interface Compressor {
  /** Compresse `data` (gzip en production ; implémentation passe-plat possible en test). */
  gzip(data: Uint8Array): Promise<Uint8Array>;
}

/** Ordonnanceur de délais (abstraction de `setTimeout`). Mocké en test pour des attentes nulles. */
export interface Scheduler {
  /** Attend `ms` millisecondes. */
  wait(ms: number): Promise<void>;
}

/**
 * Applicateur des mises à jour serveur (réconciliation + résolution de conflit).
 *
 * COUTURE de la tâche 7.2 : non implémentée ici. Si fournie, `run` la sollicite après l'upload ;
 * sinon, les mises à jour téléchargées sont seulement comptées dans le `SyncReport`.
 */
export interface RemoteUpdateApplier {
  apply(ctx: TenantContext, updates: readonly RemoteUpdate[]): Promise<void>;
}

/** Référence d'une entrée passée à l'état `error` (sans exposer le payload). */
export interface SyncErrorRef {
  /** Identifiant local de l'entité concernée. */
  readonly localId: string;
  /** Type d'entité synchronisable. */
  readonly kind: SyncEntityKind;
}

/** Alerte émise lorsqu'une ou plusieurs entrées passent à l'état `error` (Req. 4.4). */
export interface SyncErrorAlert {
  /** Marqueur de catégorie d'alerte. */
  readonly type: 'sync_error';
  /** Entrées concernées (conservées sans perte ; seulement signalées à l'utilisateur). */
  readonly entries: readonly SyncErrorRef[];
}

/**
 * Récepteur d'alertes de synchronisation (abstraction de la couche présentation / notifications).
 *
 * COUTURE injectable et mockable : le moteur n'affiche rien lui-même (pas de dépendance UI). Si
 * fournie, `run` l'invoque APRÈS l'upload lorsque des entrées ont épuisé leurs tentatives et sont
 * passées à `error` (Req. 4.4 : « alerter l'utilisateur », sans perte de donnée). L'indicateur de
 * statut non bloquant (Req. 4.5) reste, lui, exposé via `status()`.
 */
export interface SyncAlertSink {
  /** Signale à l'utilisateur les entrées passées en erreur. Ne doit pas lever. */
  alertSyncError(alert: SyncErrorAlert): void | Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Rapport de synchronisation
// ---------------------------------------------------------------------------------------------

/** Bilan d'une session de synchronisation (`run`). */
export interface SyncReport {
  /** L'upload a-t-il été tenté (conditions de déclenchement réunies) ? */
  readonly attempted: boolean;
  /** Nombre d'entrées confirmées et retirées de la File_Sync (Req. 4.2). */
  readonly uploaded: number;
  /** Nombre d'entrées passées à l'état `error` après épuisement des tentatives (Req. 4.4). */
  readonly errored: number;
  /** Nombre d'entrées encore en attente après la session. */
  readonly remaining: number;
  /** Nombre de mises à jour serveur téléchargées (download après upload — Req. 4.1). */
  readonly downloaded: number;
  /** Statut final exposé par l'indicateur non bloquant (Req. 4.5). */
  readonly status: SyncStatus;
}

/** Options de construction du moteur de synchronisation. */
export interface SyncEngineOptions {
  /** Restreindre la synchronisation au WiFi (barrière data configurable). Défaut : `false`. */
  readonly wifiOnly?: boolean;
  /** Taille maximale d'un lot d'upload (batching). Défaut : 200. */
  readonly batchSize?: number;
  /** Réconciliation des mises à jour serveur (tâche 7.2). Optionnelle. */
  readonly remoteUpdateApplier?: RemoteUpdateApplier;
  /** Récepteur d'alertes utilisateur lorsqu'une entrée passe en erreur (Req. 4.4). Optionnel. */
  readonly alertSink?: SyncAlertSink;
  /** Horloge injectable (download depuis le dernier instant ; tests déterministes). */
  readonly now?: Clock;
}

const DEFAULT_BATCH_SIZE = 200;

// ---------------------------------------------------------------------------------------------
// Moteur de synchronisation
// ---------------------------------------------------------------------------------------------

/**
 * Moteur de synchronisation bidirectionnelle offline-first.
 *
 * Garanties de la tâche 7.1 :
 *  - Déclenchement conditionné (réseau autorisé + File_Sync non vide) — voir aussi `SyncTrigger`.
 *  - UPLOAD strictement AVANT DOWNLOAD (Req. 4.1, Property 6).
 *  - Priorisation ventes/stock avant rapports (Req. 4.9, Property 9).
 *  - Retrait des entrées confirmées dans la même session (Req. 4.2, Property 7).
 *  - Reprise bornée à 5 tentatives, backoff exponentiel 1→16 s ; au-delà, état `error` SANS perte
 *    (Req. 4.3, 4.4, Property 8).
 *  - Indicateur de statut non bloquant (Req. 4.5).
 *  - Batching + compression gzip (économie data RDC).
 */
export class SyncEngine {
  private readonly db: LocalDatabase;
  private readonly network: NetworkMonitor;
  private readonly backend: SyncBackend;
  private readonly compressor: Compressor;
  private readonly scheduler: Scheduler;
  private readonly wifiOnly: boolean;
  private readonly batchSize: number;
  private readonly remoteUpdateApplier?: RemoteUpdateApplier;
  private readonly alertSink?: SyncAlertSink;
  private readonly now: Clock;

  private currentStatus: SyncStatus = 'synced';
  /** Horodatage (epoch ms) du dernier download réussi : curseur de téléchargement incrémental. */
  private lastDownloadAt = 0;

  constructor(
    db: LocalDatabase,
    network: NetworkMonitor,
    backend: SyncBackend,
    compressor: Compressor,
    scheduler: Scheduler,
    options: SyncEngineOptions = {},
  ) {
    this.db = db;
    this.network = network;
    this.backend = backend;
    this.compressor = compressor;
    this.scheduler = scheduler;
    this.wifiOnly = options.wifiOnly ?? false;
    this.batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
    this.remoteUpdateApplier = options.remoteUpdateApplier;
    this.alertSink = options.alertSink;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Enfile une entrée dans la transaction fournie (parité avec l'interface `SyncEngine` de la
   * conception). Délègue à l'enfilage transactionnel local-write-first (tâche 6.1).
   */
  async enqueue(tx: Transaction, entry: SyncQueueEntry): Promise<void> {
    // Réutilise l'enfilage transactionnel paramétré et validé de la tâche 6.1.
    await enqueueSyncEntry(tx, entry);
  }

  /** Statut courant exposé à l'indicateur non bloquant (Req. 4.5). */
  status(): SyncStatus {
    return this.currentStatus;
  }

  /** Indique si les conditions réseau autorisent une synchronisation (Req. 4.1). */
  private isNetworkAllowed(state: NetworkState): boolean {
    if (!state.isConnected) {
      return false;
    }
    if (this.wifiOnly && !state.isWifi) {
      return false;
    }
    return true;
  }

  /**
   * Exécute une session de synchronisation : upload des modifications locales AVANT download.
   * Ne lève pas en cas d'indisponibilité réseau : renvoie un rapport `attempted: false`.
   */
  async run(ctx: TenantContext): Promise<SyncReport> {
    const state = await this.network.getState();

    // Déclenchement (Req. 4.1) : réseau autorisé ET File_Sync non vide. Sinon, on ne tente rien.
    const pendingCount = await this.countPending(ctx);
    if (!this.isNetworkAllowed(state) || pendingCount === 0) {
      this.currentStatus = await this.computeStatus(ctx);
      return {
        attempted: false,
        uploaded: 0,
        errored: 0,
        remaining: await this.countPending(ctx),
        downloaded: 0,
        status: this.currentStatus,
      };
    }

    this.currentStatus = 'syncing';

    // ----- Phase 1 : UPLOAD (strictement avant le download — Req. 4.1) -----
    const { uploaded, errored, erroredEntries } = await this.uploadPending(ctx);

    // Req. 4.4 : alerter l'utilisateur des entrées passées en erreur (sans perte de donnée).
    if (erroredEntries.length > 0 && this.alertSink) {
      await this.notifyError(erroredEntries);
    }

    // ----- Phase 2 : DOWNLOAD (après l'upload) -----
    const updates = await this.backend.download(ctx, this.lastDownloadAt);
    // Avance le curseur de téléchargement incrémental (download « depuis le dernier instant »).
    this.lastDownloadAt = this.now();
    if (this.remoteUpdateApplier && updates.length > 0) {
      // Réconciliation + résolution de conflit : déléguée à la tâche 7.2 (non implémentée ici).
      await this.remoteUpdateApplier.apply(ctx, updates);
    }

    const remaining = await this.countPending(ctx);
    this.currentStatus = await this.computeStatus(ctx);

    return {
      attempted: true,
      uploaded,
      errored,
      remaining,
      downloaded: updates.length,
      status: this.currentStatus,
    };
  }

  /**
   * Boucle d'upload priorisée avec reprise bornée. Les entrées confirmées sont retirées dans la
   * même session (Req. 4.2) ; les entrées en échec sont conservées et réessayées jusqu'à 5 fois
   * avec backoff exponentiel (Req. 4.3) ; au-delà, elles passent à `error` sans perte (Req. 4.4).
   */
  private async uploadPending(
    ctx: TenantContext,
  ): Promise<{ uploaded: number; errored: number; erroredEntries: SyncErrorRef[] }> {
    let uploaded = 0;
    let errored = 0;
    const erroredEntries: SyncErrorRef[] = [];

    // On travaille sur une copie en mémoire des entrées à traiter, priorisée. Les compteurs de
    // tentatives sont incrémentés à chaque échec et persistés pour survivre aux sessions futures.
    let toProcess = prioritizeForUpload(await this.readPending(ctx));

    while (toProcess.length > 0) {
      const survivors: SyncQueueEntry[] = [];
      let maxAttemptThisRound = 0;

      // Traitement par lots (batching) en respectant l'ordre de priorité.
      for (let i = 0; i < toProcess.length; i += this.batchSize) {
        const slice = toProcess.slice(i, i + this.batchSize);
        const confirmations = await this.uploadBatchSafely(ctx, slice);
        const acceptedIds = new Set(
          confirmations.filter((c) => c.accepted).map((c) => c.localId),
        );

        const accepted = slice.filter((e) => acceptedIds.has(e.localId));
        const rejected = slice.filter((e) => !acceptedIds.has(e.localId));

        // Req. 4.2 : retirer les entrées confirmées de la File_Sync (même session).
        if (accepted.length > 0) {
          await this.deleteEntries(accepted);
          uploaded += accepted.length;
        }

        // Échec : incrémenter les tentatives ; basculer en `error` au-delà du maximum (Req. 4.4).
        for (const entry of rejected) {
          const attempts = entry.attempts + 1;
          if (attempts >= MAX_SYNC_ATTEMPTS) {
            await this.persistAttemptStatus(entry, MAX_SYNC_ATTEMPTS, 'error');
            errored += 1;
            erroredEntries.push({ localId: entry.localId, kind: entry.kind });
          } else {
            await this.persistAttemptStatus(entry, attempts, 'pending');
            survivors.push({ ...entry, attempts, status: 'pending' });
            maxAttemptThisRound = Math.max(maxAttemptThisRound, attempts);
          }
        }
      }

      if (survivors.length === 0) {
        break;
      }

      // Reprise exponentielle bornée (Req. 4.3) : attendre selon la tentative la plus avancée.
      await this.scheduler.wait(backoffDelayMs(maxAttemptThisRound));
      toProcess = prioritizeForUpload(survivors);
    }

    return { uploaded, errored, erroredEntries };
  }

  /**
   * Compresse puis envoie un lot. Toute exception réseau est neutralisée en confirmations
   * « refusées » afin de conserver les entrées sans perte (Req. 4.4) et déclencher la reprise.
   */
  private async uploadBatchSafely(
    ctx: TenantContext,
    entries: readonly SyncQueueEntry[],
  ): Promise<readonly UploadConfirmation[]> {
    try {
      const serialized = JSON.stringify(entries.map((e) => ({ localId: e.localId, kind: e.kind, payload: e.payload })));
      const body = await this.compressor.gzip(utf8Encode(serialized));
      const batch: UploadBatch = { entries, encoding: 'gzip', body };
      return await this.backend.upload(ctx, batch);
    } catch {
      // Échec d'envoi (réseau, sérialisation, compression) : tout le lot est considéré non confirmé.
      return entries.map((e) => ({ localId: e.localId, accepted: false }));
    }
  }

  /**
   * Notifie l'utilisateur des entrées passées en erreur (Req. 4.4) via la couture `alertSink`.
   * Toute exception du récepteur est neutralisée : l'alerte ne doit jamais compromettre la
   * session de synchronisation ni la conservation des données (sans perte).
   */
  private async notifyError(entries: readonly SyncErrorRef[]): Promise<void> {
    if (!this.alertSink || entries.length === 0) {
      return;
    }
    try {
      await this.alertSink.alertSyncError({ type: 'sync_error', entries });
    } catch (error) {
      // L'échec d'une notification ne doit pas faire échouer la synchronisation : on se
      // contente de journaliser l'anomalie de remise de l'alerte.
      console.warn('Échec de remise de l’alerte de synchronisation.', error);
    }
  }

  /** Lit les entrées synchronisables (non terminales) du contexte actif. */
  private async readPending(ctx: TenantContext): Promise<SyncQueueEntry[]> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.all<SqlRow>({
        sql: `SELECT id, local_id, kind, payload, attempts, status, tenant_id, store_id, created_at
              FROM ${SYNC_QUEUE_TABLE}
              WHERE tenant_id = ? AND store_id = ? AND status IN ('pending', 'syncing')
              ORDER BY id ASC`,
        params: [ctx.tenantId, ctx.storeId],
      });
      return rows.map(rowToEntry);
    });
  }

  /** Compte les entrées non terminales (pending/syncing) du contexte actif. */
  private async countPending(ctx: TenantContext): Promise<number> {
    return this.db.transaction(async (tx) => {
      const row = await tx.get<{ n: number }>({
        sql: `SELECT COUNT(*) AS n FROM ${SYNC_QUEUE_TABLE}
              WHERE tenant_id = ? AND store_id = ? AND status IN ('pending', 'syncing')`,
        params: [ctx.tenantId, ctx.storeId],
      });
      return Number(row?.n ?? 0);
    });
  }

  /** Calcule le statut agrégé pour l'indicateur non bloquant (Req. 4.5). */
  private async computeStatus(ctx: TenantContext): Promise<SyncStatus> {
    return this.db.transaction(async (tx) => {
      const errorRow = await tx.get<{ n: number }>({
        sql: `SELECT COUNT(*) AS n FROM ${SYNC_QUEUE_TABLE}
              WHERE tenant_id = ? AND store_id = ? AND status = 'error'`,
        params: [ctx.tenantId, ctx.storeId],
      });
      if (Number(errorRow?.n ?? 0) > 0) {
        return 'error';
      }
      const pendingRow = await tx.get<{ n: number }>({
        sql: `SELECT COUNT(*) AS n FROM ${SYNC_QUEUE_TABLE}
              WHERE tenant_id = ? AND store_id = ? AND status IN ('pending', 'syncing')`,
        params: [ctx.tenantId, ctx.storeId],
      });
      return Number(pendingRow?.n ?? 0) > 0 ? 'pending' : 'synced';
    });
  }

  /** Persiste le compteur de tentatives et le statut d'une entrée (paramétré — Req. 3.7). */
  private async persistAttemptStatus(
    entry: SyncQueueEntry,
    attempts: number,
    status: SyncStatus,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.run({
        sql: `UPDATE ${SYNC_QUEUE_TABLE} SET attempts = ?, status = ?
              WHERE local_id = ? AND tenant_id = ? AND store_id = ?`,
        params: [attempts, status, entry.localId, entry.tenantId, entry.storeId],
      });
    });
  }

  /** Retire les entrées confirmées de la File_Sync (paramétré — Req. 3.7). */
  private async deleteEntries(entries: readonly SyncQueueEntry[]): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    await this.db.transaction(async (tx) => {
      for (const entry of entries) {
        await tx.run({
          sql: `DELETE FROM ${SYNC_QUEUE_TABLE}
                WHERE local_id = ? AND tenant_id = ? AND store_id = ?`,
          params: [entry.localId, entry.tenantId, entry.storeId],
        });
      }
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Déclencheur de synchronisation — câblage NetInfo + arrière-plan (Req. 4.1)
// ---------------------------------------------------------------------------------------------

/**
 * Planificateur de tâche périodique d'arrière-plan (abstraction `expo-background-fetch` +
 * `expo-task-manager`). Injecté pour rester testable ; l'adaptateur concret est câblé au wiring.
 */
export interface BackgroundSyncScheduler {
  /** Enregistre une tâche périodique invoquant `task` (intervalle géré par l'OS). */
  register(task: () => Promise<void>): Promise<void>;
  /** Désenregistre la tâche périodique. */
  unregister(): Promise<void>;
}

/**
 * Relie les déclencheurs (changement d'état réseau + tâche périodique d'arrière-plan) au moteur.
 *
 * Le déclenchement effectif (File_Sync non vide, réseau autorisé) est réévalué par `engine.run`
 * lui-même : `SyncTrigger` se contente de l'INVOQUER aux bons moments, sans dupliquer la logique.
 * Les exécutions sont sérialisées (pas de sessions concurrentes).
 */
export class SyncTrigger {
  private unsubscribeNetwork?: () => void;
  private running = false;

  constructor(
    private readonly engine: SyncEngine,
    private readonly network: NetworkMonitor,
    private readonly getActiveContext: () => TenantContext | null,
    private readonly background?: BackgroundSyncScheduler,
  ) {}

  /** Démarre l'écoute des changements réseau et enregistre la tâche d'arrière-plan. */
  async start(): Promise<void> {
    this.unsubscribeNetwork = this.network.subscribe((state) => {
      if (state.isConnected) {
        void this.triggerOnce();
      }
    });
    if (this.background) {
      await this.background.register(() => this.triggerOnce());
    }
  }

  /** Arrête l'écoute réseau et désenregistre la tâche d'arrière-plan. */
  async stop(): Promise<void> {
    this.unsubscribeNetwork?.();
    this.unsubscribeNetwork = undefined;
    if (this.background) {
      await this.background.unregister();
    }
  }

  /** Lance une session si aucune n'est déjà en cours (sérialisation). */
  async triggerOnce(): Promise<void> {
    if (this.running) {
      return;
    }
    const ctx = this.getActiveContext();
    if (!ctx) {
      return;
    }
    this.running = true;
    try {
      await this.engine.run(ctx);
    } finally {
      this.running = false;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Utilitaires internes
// ---------------------------------------------------------------------------------------------

/** Encode une chaîne en octets UTF-8 (TextEncoder si disponible, repli simple sinon). */
function utf8Encode(text: string): Uint8Array {
  const maybeEncoder = (globalThis as { TextEncoder?: new () => { encode(s: string): Uint8Array } })
    .TextEncoder;
  if (maybeEncoder) {
    return new maybeEncoder().encode(text);
  }
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/** Reconstruit une `SyncQueueEntry` depuis une ligne SQL (validation défensive des énumérés). */
function rowToEntry(row: SqlRow): SyncQueueEntry {
  const kind = String(row['kind']);
  const status = String(row['status']);
  if (!(SYNC_ENTITY_KINDS as readonly string[]).includes(kind)) {
    throw new Error(`Ligne File_Sync corrompue : kind inconnu « ${kind} ».`);
  }
  if (!(SYNC_STATUSES as readonly string[]).includes(status)) {
    throw new Error(`Ligne File_Sync corrompue : status inconnu « ${status} ».`);
  }
  return {
    id: Number(row['id']),
    localId: String(row['local_id']),
    kind: kind as SyncEntityKind,
    payload: String(row['payload']),
    attempts: Number(row['attempts']),
    status: status as SyncStatus,
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    createdAt: Number(row['created_at']),
  };
}
