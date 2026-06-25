/**
 * Ingestion OCR du stock — modèle de domaine pur et validation (sans I/O).
 *
 * Le magasinier alimente son stock à partir d'une **photo** (capture via expo-image-picker,
 * JPEG/PNG) ou d'un **document** (import via expo-document-picker, PDF/Excel). Avant tout
 * enfilage dans la `File_OCR` (couche Data), la soumission est validée : **format** autorisé
 * et **taille ≤ 10 Mo** (Req. 17.3). Une soumission non conforme est rejetée avec un message
 * en français, **sans ajouter aucune entrée** à la File_OCR.
 *
 * Ce module ne contient **aucun** effet de bord : il valide une soumission et décide de la
 * politique de reprise après échec de traitement. La persistance (File_OCR), l'abstraction
 * `OcrProvider`, les sélecteurs de fichiers et la notification du magasinier sont assurés par
 * la couche Data (`data/ocr-queue.ts`).
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 17.1, 17.2, 17.3, 17.4, 17.8, 17.9
 */

/**
 * Types MIME autorisés pour l'ingestion OCR (design.md § File OCR) :
 *  - photo : `image/jpeg`, `image/png` (capture expo-image-picker — Req. 17.1) ;
 *  - document : `application/pdf`, Excel `.xls` (`application/vnd.ms-excel`) et `.xlsx`
 *    (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) (import
 *    expo-document-picker — Req. 17.2).
 */
export type OcrMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'application/pdf'
  | 'application/vnd.ms-excel'
  | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Ensemble fermé des types MIME autorisés (refus par défaut de tout autre format — Req. 17.3). */
export const OCR_MIME_TYPES: readonly OcrMimeType[] = [
  'image/jpeg',
  'image/png',
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

/** Taille maximale d'un fichier soumis à l'OCR : 10 Mo (Req. 17.3). */
export const MAX_OCR_FILE_BYTES = 10 * 1024 * 1024;

/** Nombre maximal de tentatives de traitement avant l'état `failed` (Req. 17.9 ; design : 0..3). */
export const MAX_OCR_ATTEMPTS = 3;

/** Délai minimal entre deux tentatives de traitement OCR : 30 s (Req. 17.8). */
export const OCR_RETRY_DELAY_MS = 30_000;

/** État d'une entrée de la File_OCR (design.md § File OCR). */
export type OcrStatus = 'pending' | 'processing' | 'done' | 'failed';

/** Ensemble fermé des statuts valides (validation défensive à la relecture). */
export const OCR_STATUSES: readonly OcrStatus[] = [
  'pending',
  'processing',
  'done',
  'failed',
];

/**
 * Soumission brute d'un fichier OCR (avant validation), telle que renvoyée par un sélecteur
 * (capture photo ou import document). Aucun champ n'est supposé fiable : la validation détecte
 * et nomme la cause de non-conformité (Req. 17.3).
 */
export interface OcrFileInput {
  /** URI locale du fichier capturé/importé. */
  readonly uri?: string | null;
  /** Type MIME déclaré par le sélecteur (peut être inconnu/absent à ce stade). */
  readonly mime?: string | null;
  /** Taille du fichier en octets (peut être absente/invalide à ce stade). */
  readonly sizeBytes?: number | null;
}

/** Soumission validée et normalisée, prête à être enfilée dans la File_OCR. */
export interface ValidatedOcrFile {
  readonly uri: string;
  readonly mime: OcrMimeType;
  readonly sizeBytes: number;
}

/** Cause de rejet d'une soumission OCR (utilisée pour le message FR). */
export type OcrRejectReason = 'uri' | 'format' | 'taille';

/** Résultat de validation d'une soumission OCR (Property 47). */
export type OcrFileValidation =
  | { readonly valid: true; readonly value: ValidatedOcrFile }
  | { readonly valid: false; readonly reason: OcrRejectReason; readonly message: string };

/** Message FR : URI de fichier manquante. */
export const MISSING_URI_MESSAGE =
  "Aucun fichier sélectionné : l'emplacement du document est introuvable.";

/** Message FR : format non conforme (Req. 17.3). */
export const INVALID_FORMAT_MESSAGE =
  "Format non conforme : seuls les fichiers JPEG, PNG, PDF ou Excel sont acceptés.";

/** Message FR : taille au-delà de la limite (Req. 17.3). */
export const FILE_TOO_LARGE_MESSAGE =
  `Fichier trop volumineux : la taille ne doit pas dépasser ${MAX_OCR_FILE_BYTES / (1024 * 1024)} Mo.`;

/** Indique si une valeur appartient à l'ensemble fermé des types MIME OCR autorisés. */
export function isOcrMimeType(value: unknown): value is OcrMimeType {
  return typeof value === 'string' && (OCR_MIME_TYPES as readonly string[]).includes(value);
}

/** Indique si une valeur appartient à l'ensemble fermé des statuts OCR. */
export function isOcrStatus(value: unknown): value is OcrStatus {
  return typeof value === 'string' && (OCR_STATUSES as readonly string[]).includes(value);
}

/**
 * Valide une soumission OCR avant enfilage (Property 47).
 *
 * Règles (refus = rejet sans persistance, aucune entrée ajoutée à la File_OCR — Req. 17.3) :
 *  1. **uri** présente et non vide ;
 *  2. **mime** parmi les formats autorisés JPEG/PNG/PDF/Excel ;
 *  3. **sizeBytes** entier strictement positif et ≤ {@link MAX_OCR_FILE_BYTES} (10 Mo).
 *
 * Fonction **pure** : aucune écriture, applicable hors ligne (Req. 17.5).
 *
 * @returns `{ valid: true, value }` si et seulement si la soumission est conforme ; sinon
 * `{ valid: false, reason, message }` nommant la cause de non-conformité en français.
 */
export function validateOcrFile(input: OcrFileInput): OcrFileValidation {
  const uri = typeof input.uri === 'string' ? input.uri.trim() : '';
  if (uri.length === 0) {
    return { valid: false, reason: 'uri', message: MISSING_URI_MESSAGE };
  }

  if (!isOcrMimeType(input.mime)) {
    return { valid: false, reason: 'format', message: INVALID_FORMAT_MESSAGE };
  }

  const size = input.sizeBytes;
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > MAX_OCR_FILE_BYTES) {
    return { valid: false, reason: 'taille', message: FILE_TOO_LARGE_MESSAGE };
  }

  return { valid: true, value: { uri, mime: input.mime, sizeBytes: size } };
}

/**
 * Décision de reprise après un échec de traitement d'une entrée File_OCR (Req. 17.8, 17.9).
 *
 *  - `pending` : une nouvelle tentative est planifiée à `nextAttemptAt` (≥ 30 s après `now`),
 *    l'entrée est **conservée** ;
 *  - `failed` : le nombre maximal de tentatives ({@link MAX_OCR_ATTEMPTS}) est atteint, l'entrée
 *    est marquée en échec et **conservée** (jamais supprimée — Req. 17.9), le magasinier est notifié.
 */
export type OcrRetryOutcome =
  | { readonly status: 'pending'; readonly attempts: number; readonly nextAttemptAt: number }
  | { readonly status: 'failed'; readonly attempts: number };

/**
 * Planifie la suite après un échec de traitement (fonction **pure**).
 *
 * Incrémente le compteur de tentatives ; tant que la limite n'est pas atteinte, programme une
 * nouvelle tentative espacée d'au moins {@link OCR_RETRY_DELAY_MS} (Req. 17.8). Une fois la limite
 * atteinte, renvoie `failed` (Req. 17.9). Ne supprime jamais l'entrée.
 *
 * @param currentAttempts Nombre de tentatives déjà effectuées avant cet échec (≥ 0).
 * @param now             Horodatage courant (epoch ms).
 * @param retryDelayMs    Délai de reprise (défaut {@link OCR_RETRY_DELAY_MS}).
 */
export function planOcrRetry(
  currentAttempts: number,
  now: number,
  retryDelayMs: number = OCR_RETRY_DELAY_MS,
): OcrRetryOutcome {
  const attempts = Math.max(0, Math.trunc(currentAttempts)) + 1;
  if (attempts >= MAX_OCR_ATTEMPTS) {
    return { status: 'failed', attempts };
  }
  return { status: 'pending', attempts, nextAttemptAt: now + retryDelayMs };
}
