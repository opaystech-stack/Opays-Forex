// File_OCR — file d'import OCR locale + abstraction `OcrProvider` (couche Data, offline-first).
//
// Feature: mobile-expo-rewrite — Phase D (fonctionnalités cœur), tâche 17.1.
// Requirements:
//   - 17.1 : capture d'une photo (JPEG/PNG) via expo-image-picker (derrière l'abstraction
//            `OcrFileSource`).
//   - 17.2 : import d'un document (PDF/Excel) via expo-document-picker (même abstraction).
//   - 17.3 : rejeter une soumission de format/taille non conforme (message FR, AUCUNE entrée
//            ajoutée à la File_OCR) — délégué au domaine pur `validateOcrFile`.
//   - 17.4 : ajouter une entrée valide à la File_OCR persistée (Expo_SQLite) en < 2 s.
//   - 17.5 : enfilage sans dépendance réseau (écriture purement locale, comme File_Sync).
//   - 17.6 : conserver chaque entrée jusqu'à confirmation de son traitement (`status = 'done'`).
//   - 17.7 : au redémarrage, restaurer toutes les entrées non confirmées (status ≠ 'done').
//   - 17.8 : sur échec de traitement, conserver l'entrée et planifier jusqu'à 3 reprises espacées
//            d'au moins 30 s (`attempts`, `next_attempt_at`) — délégué à `planOcrRetry`.
//   - 17.9 : après 3 échecs, marquer l'entrée en échec (`failed`), notifier le magasinier, et la
//            conserver sans la supprimer.
//
// Conception (design.md § File OCR) :
//   interface OcrQueueEntry { localId; uri; mime; sizeBytes(≤ 10 Mo); attempts(0..3); status; }
//   interface OcrProvider { process(entry): Promise<OcrResult>; }
//
// Périmètre de la tâche 17.1 : le MODÈLE `StoredOcrEntry`, la table `ocr_queue` (voir `schema.ts`
//   / migration `0005_ocr_queue`), l'ENFILAGE transactionnel validé, la RESTAURATION des entrées
//   non confirmées, et l'ORCHESTRATION de traitement avec politique de reprise. La logique pure de
//   validation (format/taille) et de reprise vit dans le domaine (`domain/ocr.ts`). Les modèles OCR
//   réels (PaddleOCR serveur / ML Kit on-device), les sélecteurs Expo et la notification concrète
//   restent DERRIÈRE des abstractions (`OcrProvider`, `OcrFileSource`, `OcrFailureNotifier`).
//
// Sécurité SQL (Req. 3.7) : toutes les valeurs sont liées via des placeholders `?` ; aucun texte
//   SQL n'est construit par concaténation de valeurs.

import {
  planOcrRetry,
  validateOcrFile,
  isOcrMimeType,
  isOcrStatus,
  type OcrFileInput,
  type OcrMimeType,
  type OcrRejectReason,
  type OcrStatus,
} from '../domain/ocr';
import type { LocalDatabase, SqlRow, Transaction } from './local-database';
import type { IdFactory, TenantContext } from './repository';

/** Nom de la table File_OCR (cohérent avec `schema.ts` / migration `0005_ocr_queue`). */
export const OCR_QUEUE_TABLE = 'ocr_queue';

// ---------------------------------------------------------------------------------------------
// Modèle persistant
// ---------------------------------------------------------------------------------------------

/**
 * Entrée de la File_OCR telle que persistée : forme métier (`OcrQueueEntry`, design.md § File OCR)
 * + double contexte d'isolation (`tenantId` ET `storeId`) exigé par la convention multi-tenant
 * (Req. 7.1) + champs de reprise (`nextAttemptAt`) et horodatages.
 */
export interface StoredOcrEntry {
  /** Identifiant local stable de l'entrée (clé primaire). */
  readonly localId: string;
  /** tenant_id == Boss_ID. */
  readonly tenantId: string;
  /** store_id == magasin actif. */
  readonly storeId: string;
  /** URI locale du fichier capturé/importé. */
  readonly uri: string;
  /** Type MIME validé (JPEG/PNG/PDF/Excel). */
  readonly mime: OcrMimeType;
  /** Taille du fichier en octets (≤ 10 Mo). */
  readonly sizeBytes: number;
  /** Nombre de tentatives de traitement effectuées (0..3). */
  readonly attempts: number;
  /** État : pending | processing | done | failed. */
  readonly status: OcrStatus;
  /** Horodatage de la prochaine tentative éligible (≥ 30 s après un échec). */
  readonly nextAttemptAt: number;
  /** Horodatage d'enfilage (epoch ms). */
  readonly createdAt: number;
  /** Horodatage de la dernière transition d'état (epoch ms). */
  readonly updatedAt: number;
}

// ---------------------------------------------------------------------------------------------
// Abstractions d'intégration externe (interchangeables — steering : OcrProvider obligatoire)
// ---------------------------------------------------------------------------------------------

/** Résultat de traitement OCR (contenu extrait). Le mapping vers le stock relève des tâches OCR. */
export interface OcrResult {
  /** Texte brut reconnu par le moteur OCR. */
  readonly text: string;
  /** Champs structurés éventuellement extraits (article, quantité, montant, ...). */
  readonly fields?: Readonly<Record<string, string | number>>;
}

/**
 * Abstraction du moteur OCR (design.md § File OCR / Abstractions d'intégration externe).
 * Implémentations interchangeables : PaddleOCR (serveur) ou ML Kit (on-device). La couche Data
 * n'en dépend que par cette interface (steering : `OcrProvider` modèle interchangeable).
 */
export interface OcrProvider {
  process(entry: StoredOcrEntry): Promise<OcrResult>;
}

/**
 * Abstraction des sélecteurs de fichiers (capture/import). Garde expo-image-picker /
 * expo-document-picker hors de la couche Data : l'implémentation concrète vit dans la
 * présentation. Une valeur `null` signale une annulation par l'utilisateur (aucun enfilage).
 */
export interface OcrFileSource {
  /** Capture une photo de facture/reçu (JPEG/PNG) — expo-image-picker (Req. 17.1). */
  capturePhoto(): Promise<OcrFileInput | null>;
  /** Importe un document (PDF/Excel) — expo-document-picker (Req. 17.2). */
  importDocument(): Promise<OcrFileInput | null>;
}

/** Abstraction de notification du magasinier (Req. 17.9). Interchangeable (toast, push, ...). */
export interface OcrFailureNotifier {
  notifyFailure(entry: StoredOcrEntry, message: string): Promise<void> | void;
}

// ---------------------------------------------------------------------------------------------
// Messages FR
// ---------------------------------------------------------------------------------------------

/** Message FR : soumission annulée par l'utilisateur (aucune entrée ajoutée). */
export const OCR_SUBMISSION_CANCELLED_MESSAGE =
  "Soumission annulée : aucun fichier n'a été sélectionné.";

/** Message FR : échec définitif de traitement après le nombre maximal de tentatives (Req. 17.9). */
export const OCR_PROCESSING_FAILED_MESSAGE =
  "Le traitement OCR du document a échoué après plusieurs tentatives. L'entrée est conservée pour une reprise manuelle.";

// ---------------------------------------------------------------------------------------------
// Résultats
// ---------------------------------------------------------------------------------------------

/** Cause de rejet d'une soumission, y compris l'annulation par l'utilisateur. */
export type OcrSubmitRejectReason = OcrRejectReason | 'annulation';

/** Résultat d'une soumission OCR (enfilage ou rejet). */
export type OcrSubmitResult =
  | { readonly ok: true; readonly entry: StoredOcrEntry }
  | {
      readonly ok: false;
      readonly reason: OcrSubmitRejectReason;
      readonly message: string;
    };

/** Issue d'une tentative de traitement d'une entrée File_OCR. */
export type OcrProcessOutcome =
  | { readonly status: 'done'; readonly entry: StoredOcrEntry; readonly result: OcrResult }
  | { readonly status: 'pending'; readonly entry: StoredOcrEntry; readonly nextAttemptAt: number }
  | { readonly status: 'failed'; readonly entry: StoredOcrEntry };

/** Fabrique d'horloge injectable (tests déterministes). */
export type Clock = () => number;

/** Identifiant aléatoire par défaut (UUID si disponible, repli horodatage + aléa). */
const defaultIdFactory: IdFactory = () => {
  const maybeCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (maybeCrypto?.randomUUID) {
    return maybeCrypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

// ---------------------------------------------------------------------------------------------
// Mapping ligne SQL <-> entrée (validation défensive à la relecture)
// ---------------------------------------------------------------------------------------------

function rowToEntry(row: SqlRow): StoredOcrEntry {
  const mime = String(row['mime']);
  const status = String(row['status']);
  if (!isOcrMimeType(mime)) {
    throw new Error(`Ligne File_OCR corrompue : type MIME inconnu « ${mime} ».`);
  }
  if (!isOcrStatus(status)) {
    throw new Error(`Ligne File_OCR corrompue : statut inconnu « ${status} ».`);
  }
  return {
    localId: String(row['local_id']),
    tenantId: String(row['tenant_id']),
    storeId: String(row['store_id']),
    uri: String(row['uri']),
    mime,
    sizeBytes: Number(row['size_bytes']),
    attempts: Number(row['attempts']),
    status,
    nextAttemptAt: Number(row['next_attempt_at']),
    createdAt: Number(row['created_at']),
    updatedAt: Number(row['updated_at']),
  };
}

// ---------------------------------------------------------------------------------------------
// Service File_OCR
// ---------------------------------------------------------------------------------------------

/** Options de construction du service File_OCR. */
export interface OcrQueueServiceOptions {
  /** Base locale chiffrée (offline-first). */
  readonly db: LocalDatabase;
  /** Moteur OCR interchangeable (PaddleOCR / ML Kit). */
  readonly provider: OcrProvider;
  /** Sélecteurs de fichiers (capture/import) — optionnel si l'appelant fournit déjà l'input. */
  readonly fileSource?: OcrFileSource;
  /** Notification du magasinier sur échec définitif (Req. 17.9). */
  readonly notifier?: OcrFailureNotifier;
  /** Fabrique d'identifiants locaux (injectable pour des tests déterministes). */
  readonly idFactory?: IdFactory;
  /** Horloge injectable (tests déterministes). */
  readonly now?: Clock;
}

/**
 * Service de gestion de la File_OCR (Req. 17.1–17.9).
 *
 * Offline-first strict : la soumission valide la photo/document (format + taille ≤ 10 Mo) puis
 * **écrit localement** l'entrée, sans aucune I/O réseau (l'OCR réel est différé et opportuniste).
 * Les entrées sont conservées jusqu'à confirmation (`done`) et restaurées au redémarrage tant
 * qu'elles ne sont pas confirmées. Le traitement applique une politique de reprise bornée
 * (≤ 3 tentatives, ≥ 30 s d'écart) ; au-delà, l'entrée passe à `failed`, le magasinier est notifié,
 * et l'entrée n'est jamais supprimée.
 */
export class OcrQueueService {
  private readonly db: LocalDatabase;
  private readonly provider: OcrProvider;
  private readonly fileSource?: OcrFileSource;
  private readonly notifier?: OcrFailureNotifier;
  private readonly idFactory: IdFactory;
  private readonly now: Clock;

  constructor(options: OcrQueueServiceOptions) {
    this.db = options.db;
    this.provider = options.provider;
    this.fileSource = options.fileSource;
    this.notifier = options.notifier;
    this.idFactory = options.idFactory ?? defaultIdFactory;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Valide puis enfile une soumission OCR (Req. 17.3, 17.4, 17.5).
   *
   * @returns `ok: true` avec l'entrée persistée si et seulement si la soumission est conforme
   * (format autorisé + taille ≤ 10 Mo) ; sinon `ok: false` avec la cause et un message FR, **sans
   * ajouter aucune entrée** à la File_OCR (Req. 17.3).
   */
  async submit(ctx: TenantContext, input: OcrFileInput): Promise<OcrSubmitResult> {
    const validation = validateOcrFile(input);
    if (!validation.valid) {
      return { ok: false, reason: validation.reason, message: validation.message };
    }

    const ts = this.now();
    const entry: StoredOcrEntry = {
      localId: this.idFactory(),
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
      uri: validation.value.uri,
      mime: validation.value.mime,
      sizeBytes: validation.value.sizeBytes,
      attempts: 0,
      status: 'pending',
      nextAttemptAt: ts,
      createdAt: ts,
      updatedAt: ts,
    };

    // Écriture purement locale (aucune I/O réseau — Req. 17.5), dans une transaction atomique.
    await this.db.transaction((tx) => insertEntry(tx, entry));
    return { ok: true, entry };
  }

  /**
   * Capture une photo (expo-image-picker, JPEG/PNG) puis la soumet (Req. 17.1). Nécessite un
   * `OcrFileSource`. Une annulation utilisateur renvoie `reason: 'annulation'` sans enfilage.
   */
  async capturePhoto(ctx: TenantContext): Promise<OcrSubmitResult> {
    return this.fromSource(ctx, (source) => source.capturePhoto());
  }

  /**
   * Importe un document (expo-document-picker, PDF/Excel) puis le soumet (Req. 17.2). Nécessite
   * un `OcrFileSource`. Une annulation utilisateur renvoie `reason: 'annulation'` sans enfilage.
   */
  async importDocument(ctx: TenantContext): Promise<OcrSubmitResult> {
    return this.fromSource(ctx, (source) => source.importDocument());
  }

  private async fromSource(
    ctx: TenantContext,
    pick: (source: OcrFileSource) => Promise<OcrFileInput | null>,
  ): Promise<OcrSubmitResult> {
    if (!this.fileSource) {
      throw new Error("Aucun OcrFileSource configuré : impossible de capturer/importer un fichier.");
    }
    const input = await pick(this.fileSource);
    if (input === null) {
      return { ok: false, reason: 'annulation', message: OCR_SUBMISSION_CANCELLED_MESSAGE };
    }
    return this.submit(ctx, input);
  }

  /**
   * Restaure les entrées **non confirmées** (status ≠ 'done') du contexte actif (Req. 17.6, 17.7).
   * Appelée au démarrage de l'application pour reprendre les imports en attente, en cours ou en
   * échec, sans perte. Filtrée par tenant_id ET store_id (isolation, Req. 7.1).
   */
  async loadUnconfirmed(ctx: TenantContext): Promise<StoredOcrEntry[]> {
    const rows = await this.db.transaction((tx) =>
      tx.all<SqlRow>({
        sql: `SELECT * FROM ${OCR_QUEUE_TABLE}
              WHERE tenant_id = ? AND store_id = ? AND status <> 'done'
              ORDER BY created_at ASC, local_id ASC`,
        params: [ctx.tenantId, ctx.storeId],
      }),
    );
    return rows.map(rowToEntry);
  }

  /**
   * Sélectionne les entrées éligibles à un (nouveau) traitement : `pending` dont l'échéance de
   * reprise (`next_attempt_at`) est atteinte (≥ 30 s après un échec — Req. 17.8). Filtrée par
   * double contexte.
   */
  async loadDueForProcessing(ctx: TenantContext, now: number = this.now()): Promise<StoredOcrEntry[]> {
    const rows = await this.db.transaction((tx) =>
      tx.all<SqlRow>({
        sql: `SELECT * FROM ${OCR_QUEUE_TABLE}
              WHERE tenant_id = ? AND store_id = ? AND status = 'pending' AND next_attempt_at <= ?
              ORDER BY created_at ASC, local_id ASC`,
        params: [ctx.tenantId, ctx.storeId, now],
      }),
    );
    return rows.map(rowToEntry);
  }

  /** Récupère une entrée du contexte actif, ou `null` si absente/hors contexte. */
  async findEntry(ctx: TenantContext, localId: string): Promise<StoredOcrEntry | null> {
    const row = await this.db.transaction((tx) =>
      tx.get<SqlRow>({
        sql: `SELECT * FROM ${OCR_QUEUE_TABLE} WHERE local_id = ? AND tenant_id = ? AND store_id = ?`,
        params: [localId, ctx.tenantId, ctx.storeId],
      }),
    );
    return row ? rowToEntry(row) : null;
  }

  /**
   * Traite une entrée de la File_OCR via l'`OcrProvider` (Req. 17.6, 17.8, 17.9).
   *
   * - Succès → l'entrée passe à `done` (confirmation de traitement, Req. 17.6).
   * - Échec → politique de reprise (`planOcrRetry`) : tant que la limite (3) n'est pas atteinte,
   *   l'entrée reste `pending` avec une nouvelle échéance ≥ 30 s (Req. 17.8) ; au-delà, elle passe
   *   à `failed`, le magasinier est notifié, et elle n'est **jamais supprimée** (Req. 17.9).
   *
   * @returns l'issue du traitement avec l'entrée mise à jour.
   */
  async processEntry(ctx: TenantContext, localId: string): Promise<OcrProcessOutcome> {
    const entry = await this.findEntry(ctx, localId);
    if (entry === null) {
      throw new Error(`Entrée File_OCR introuvable dans le contexte actif : « ${localId} ».`);
    }

    // Marque l'entrée « en cours » (survit au redémarrage comme non confirmée — Req. 17.7).
    const processingTs = this.now();
    const processing: StoredOcrEntry = { ...entry, status: 'processing', updatedAt: processingTs };
    await this.db.transaction((tx) => updateEntryState(tx, processing));

    try {
      const result = await this.provider.process(processing);
      const doneTs = this.now();
      const done: StoredOcrEntry = { ...processing, status: 'done', updatedAt: doneTs };
      await this.db.transaction((tx) => updateEntryState(tx, done));
      return { status: 'done', entry: done, result };
    } catch {
      const failureTs = this.now();
      const outcome = planOcrRetry(entry.attempts, failureTs);
      if (outcome.status === 'pending') {
        const retried: StoredOcrEntry = {
          ...processing,
          status: 'pending',
          attempts: outcome.attempts,
          nextAttemptAt: outcome.nextAttemptAt,
          updatedAt: failureTs,
        };
        await this.db.transaction((tx) => updateEntryState(tx, retried));
        return { status: 'pending', entry: retried, nextAttemptAt: outcome.nextAttemptAt };
      }

      const failed: StoredOcrEntry = {
        ...processing,
        status: 'failed',
        attempts: outcome.attempts,
        updatedAt: failureTs,
      };
      await this.db.transaction((tx) => updateEntryState(tx, failed));
      await this.notifier?.notifyFailure(failed, OCR_PROCESSING_FAILED_MESSAGE);
      return { status: 'failed', entry: failed };
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Accès SQL paramétré (Req. 3.7)
// ---------------------------------------------------------------------------------------------

/** Insère une entrée File_OCR (100 % paramétré — Req. 3.7). */
async function insertEntry(tx: Transaction, entry: StoredOcrEntry): Promise<void> {
  await tx.run({
    sql: `INSERT INTO ${OCR_QUEUE_TABLE}
            (local_id, tenant_id, store_id, uri, mime, size_bytes, attempts, status,
             next_attempt_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      entry.localId,
      entry.tenantId,
      entry.storeId,
      entry.uri,
      entry.mime,
      entry.sizeBytes,
      entry.attempts,
      entry.status,
      entry.nextAttemptAt,
      entry.createdAt,
      entry.updatedAt,
    ],
  });
}

/**
 * Met à jour l'état mutable d'une entrée (status/attempts/nextAttemptAt/updatedAt), filtrée par
 * double contexte (jamais de mutation cross-tenant). Paramétré (Req. 3.7).
 */
async function updateEntryState(tx: Transaction, entry: StoredOcrEntry): Promise<void> {
  await tx.run({
    sql: `UPDATE ${OCR_QUEUE_TABLE}
          SET status = ?, attempts = ?, next_attempt_at = ?, updated_at = ?
          WHERE local_id = ? AND tenant_id = ? AND store_id = ?`,
    params: [
      entry.status,
      entry.attempts,
      entry.nextAttemptAt,
      entry.updatedAt,
      entry.localId,
      entry.tenantId,
      entry.storeId,
    ],
  });
}
