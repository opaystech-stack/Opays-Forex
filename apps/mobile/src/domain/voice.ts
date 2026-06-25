/**
 * Voice Gatekeeper — modèle de brouillon et logique pure (sans I/O).
 *
 * Le Voice_Gatekeeper transforme une commande vocale (transcription) en un **brouillon**
 * d'opération — `Brouillon_Vente` ou `Brouillon_Depense` — qui reste **uniquement en mémoire**
 * tant qu'il n'est pas validé (Req. 14.1, 14.2, 14.4). Ce module ne contient que la logique
 * **pure** du gatekeeper :
 *   - le modèle `DraftOperation` (design.md § Voice Gatekeeper) ;
 *   - le calcul des champs manquants (`missing`) et de la « persistabilité » d'un brouillon
 *     (Req. 14.7 : intention non reconnue / champ obligatoire absent → aucun brouillon
 *     persistable) ;
 *   - le récapitulatif français énoncé par le Module_TTS (Req. 14.9 : type d'opération, montant,
 *     et article/quantité (vente) ou catégorie (dépense)).
 *
 * L'orchestration (écriture locale + File_Sync à la validation, purge mémoire à l'annulation,
 * signalement d'un échec d'écriture) est assurée par la couche Data (`data/voice-gatekeeper.ts`),
 * qui câble ce modèle aux services `SaleService` / `ExpenseService` et au `TtsProvider`.
 *
 * La **reconnaissance** elle-même (extraction d'intention et de champs depuis la transcription,
 * Parseur_NLU_Local et repli terrain) relève de la tâche 24.2 : ce module la reçoit déjà sous la
 * forme d'une {@link RawRecognition} (couture `DraftRecognizer`, côté Data) et se contente de la
 * **normaliser** en `DraftOperation`.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 14.1, 14.2, 14.3, 14.4, 14.7, 14.9
 */

/** Type d'opération porté par un brouillon vocal (design.md § Voice Gatekeeper). */
export type DraftKind = 'sale' | 'expense';

/**
 * Brouillon d'opération produit par le Voice_Gatekeeper (design.md § Voice Gatekeeper).
 *
 * Immuable et **en mémoire uniquement** tant qu'il n'est pas validé (Req. 14.4). `kind` vaut
 * `'unknown'` lorsque l'intention n'a pas été reconnue (Req. 14.7). `missing` liste les champs
 * obligatoires « à compléter » ; `rawTranscript` est toujours conservé (aucune perte de donnée,
 * en cohérence avec la résilience terrain de la tâche 24.2).
 */
export interface DraftOperation {
  readonly kind: DraftKind | 'unknown';
  /** Champs extraits (valeurs typées simples). Vente : `productId`, `qty`, `unitPriceMinor?`.
   *  Dépense : `amountMinor`, `currency`, `categoryId?`. */
  readonly fields: Readonly<Record<string, string | number>>;
  /** Champs obligatoires non extraits, « à compléter » (Req. 14.7). */
  readonly missing: readonly string[];
  /** Transcription brute, toujours conservée. */
  readonly rawTranscript: string;
  /** Confiance de reconnaissance, dans l'intervalle [0, 1]. */
  readonly confidence: number;
}

/**
 * Reconnaissance brute d'une commande vocale, produite par la couture de reconnaissance
 * (`DraftRecognizer`, côté Data — implémentée par la tâche 24.2 : NLU local + reconnaissance
 * backend). Le gatekeeper la normalise en {@link DraftOperation}.
 */
export interface RawRecognition {
  readonly kind: DraftKind | 'unknown';
  readonly fields: Readonly<Record<string, string | number>>;
  readonly confidence: number;
}

/** Champs obligatoires d'un Brouillon_Vente (Req. 14.7). La devise/le prix sont résolus depuis le
 *  catalogue à la validation ; seuls l'article et la quantité sont requis pour un brouillon. */
export const SALE_REQUIRED_FIELDS: readonly string[] = ['productId', 'qty'];

/** Champs obligatoires d'un Brouillon_Depense (Req. 14.7). */
export const EXPENSE_REQUIRED_FIELDS: readonly string[] = ['amountMinor', 'currency'];

/** Invite (FR) à répéter lorsqu'aucun brouillon persistable n'a pu être produit (Req. 14.7). */
export const VOICE_UNRECOGNIZED_PROMPT_FR =
  "Je n'ai pas compris la commande. Veuillez répéter, par exemple « vente de 2 sacs » ou « dépense de 5000 francs de transport ».";

/** Invite (FR) à compléter lorsqu'un champ obligatoire du brouillon est absent (Req. 14.7). */
export function missingFieldsPromptFr(missing: readonly string[]): string {
  const labels = missing.map((field) => DRAFT_FIELD_LABELS_FR[field] ?? field).join(', ');
  return `Il manque des informations pour valider (${labels}). Veuillez répéter en précisant ces éléments.`;
}

/** Libellés français des champs d'un brouillon (invites et récapitulatifs). */
export const DRAFT_FIELD_LABELS_FR: Readonly<Record<string, string>> = {
  productId: "l'article",
  qty: 'la quantité',
  unitPriceMinor: 'le prix unitaire',
  amountMinor: 'le montant',
  currency: 'la devise',
  categoryId: 'la catégorie',
};

/**
 * Renvoie la liste des champs obligatoires absents (ou de type invalide) d'un ensemble de champs,
 * selon le type d'opération reconnu. Un brouillon `unknown` n'a pas de champs requis définis : on
 * renvoie un marqueur générique non vide pour le rendre non persistable (Req. 14.7).
 */
export function missingRequiredFields(
  kind: DraftKind | 'unknown',
  fields: Readonly<Record<string, string | number>>,
): string[] {
  if (kind === 'unknown') {
    return ['kind'];
  }
  const required = kind === 'sale' ? SALE_REQUIRED_FIELDS : EXPENSE_REQUIRED_FIELDS;
  return required.filter((field) => !hasUsableValue(fields[field]));
}

/** Une valeur de champ est exploitable si c'est un nombre fini ou une chaîne non vide. */
function hasUsableValue(value: string | number | undefined): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  return false;
}

/**
 * Normalise une reconnaissance brute en {@link DraftOperation} : conserve la transcription brute,
 * calcule les champs obligatoires manquants (Req. 14.7) et borne la confiance dans [0, 1].
 *
 * Fonction **pure** : aucune écriture, aucune dépendance réseau (applicable hors ligne).
 */
export function normalizeDraft(raw: RawRecognition, rawTranscript: string): DraftOperation {
  const confidence = clampConfidence(raw.confidence);
  return {
    kind: raw.kind,
    fields: { ...raw.fields },
    missing: missingRequiredFields(raw.kind, raw.fields),
    rawTranscript,
    confidence,
  };
}

/** Borne une confiance dans l'intervalle [0, 1] (valeur non finie → 0). */
function clampConfidence(confidence: number): number {
  if (!Number.isFinite(confidence)) {
    return 0;
  }
  return Math.min(1, Math.max(0, confidence));
}

/**
 * Indique si un brouillon est **persistable** : l'intention est reconnue (`sale`/`expense`) ET
 * aucun champ obligatoire ne manque (Req. 14.7). Seul un brouillon persistable peut être validé
 * puis écrit en local.
 */
export function isPersistableDraft(draft: DraftOperation): boolean {
  return draft.kind !== 'unknown' && draft.missing.length === 0;
}

/**
 * Construit le récapitulatif **français** énoncé par le Module_TTS (Req. 14.9, Property 40) :
 *  - le **type** d'opération (« Vente » / « Dépense ») ;
 *  - le **montant** (en unités mineures + devise) lorsqu'il est disponible ;
 *  - pour une **vente** : l'article et la quantité ; pour une **dépense** : la catégorie.
 *
 * Fonction **pure** : ne déclenche aucune synthèse vocale (l'énonciation est faite par la couche
 * Data via le `TtsProvider`).
 */
export function buildDraftSummaryFr(draft: DraftOperation): string {
  if (draft.kind === 'sale') {
    return buildSaleSummaryFr(draft.fields);
  }
  if (draft.kind === 'expense') {
    return buildExpenseSummaryFr(draft.fields);
  }
  return VOICE_UNRECOGNIZED_PROMPT_FR;
}

function buildSaleSummaryFr(fields: Readonly<Record<string, string | number>>): string {
  const parts: string[] = ['Vente'];
  const qty = typeof fields['qty'] === 'number' ? fields['qty'] : undefined;
  const productId = typeof fields['productId'] === 'string' ? fields['productId'] : undefined;
  if (qty !== undefined && productId !== undefined) {
    parts.push(`${qty} × article ${productId}`);
  } else if (productId !== undefined) {
    parts.push(`article ${productId}`);
  } else if (qty !== undefined) {
    parts.push(`quantité ${qty}`);
  }

  const unitPrice = typeof fields['unitPriceMinor'] === 'number' ? fields['unitPriceMinor'] : undefined;
  const currency = typeof fields['currency'] === 'string' ? fields['currency'] : undefined;
  if (unitPrice !== undefined && qty !== undefined) {
    parts.push(`montant ${formatMinorFr(unitPrice * qty, currency)}`);
  } else if (unitPrice !== undefined) {
    parts.push(`prix unitaire ${formatMinorFr(unitPrice, currency)}`);
  }
  return `${parts.join(', ')}.`;
}

function buildExpenseSummaryFr(fields: Readonly<Record<string, string | number>>): string {
  const parts: string[] = ['Dépense'];
  const amount = typeof fields['amountMinor'] === 'number' ? fields['amountMinor'] : undefined;
  const currency = typeof fields['currency'] === 'string' ? fields['currency'] : undefined;
  if (amount !== undefined) {
    parts.push(`montant ${formatMinorFr(amount, currency)}`);
  }
  const category = typeof fields['categoryId'] === 'string' ? fields['categoryId'] : undefined;
  parts.push(`catégorie ${category ?? 'Non catégorisé'}`);
  return `${parts.join(', ')}.`;
}

/**
 * Formate un montant en unités mineures pour le récapitulatif (les montants restent des entiers
 * en unités mineures — jamais de flottant, conformité OHADA). La devise est ajoutée si connue.
 */
function formatMinorFr(amountMinor: number, currency?: string): string {
  return currency ? `${amountMinor} ${currency}` : `${amountMinor}`;
}
