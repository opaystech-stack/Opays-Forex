/**
 * Parseur_NLU_Local — analyse de langage naturel embarquée (logique pure, sans I/O).
 *
 * Le Parseur_NLU_Local est le **repli terrain** du traitement vocal : lorsqu'aucun réseau n'est
 * disponible ou que la latence réseau dépasse 2 s (résilience câblée côté Data, voir
 * `data/local-nlu-recognizer.ts`), l'extraction d'intention et de champs s'effectue **entièrement
 * sur l'appareil**, sans dépendance réseau et sans jamais afficher « connexion requise ».
 *
 * Ce module ne contient que de la logique **pure** :
 *   - {@link recognizeLocally} / {@link parseLocalNlu} : extraction d'un brouillon
 *     (`Brouillon_Vente` / `Brouillon_Depense`) depuis une transcription française, en conservant
 *     **toujours** la transcription brute et en marquant les champs non extraits « à compléter »
 *     (Req. 15.3, 15.4 — aucune perte de donnée) ;
 *   - {@link lowConfidenceFields} / {@link suggestFieldCorrections} : sous le seuil de confiance
 *     (défaut 0,7), proposer de 1 à 5 suggestions de correction approchée, classées par proximité
 *     décroissante (Req. 15.5) ;
 *   - {@link correctDraftField} : correction d'un champ unique sans toucher aux autres champs ni
 *     recommencer la dictée (Req. 15.6).
 *
 * La normalisation finale d'une reconnaissance en {@link DraftOperation} réutilise
 * {@link normalizeDraft} de `domain/voice.ts`, afin de partager exactement la même règle de calcul
 * des champs manquants et de bornage de confiance que la reconnaissance backend.
 *
 * Feature: mobile-expo-rewrite
 * Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6
 */

import {
  EXPENSE_REQUIRED_FIELDS,
  SALE_REQUIRED_FIELDS,
  missingRequiredFields,
  normalizeDraft,
  type DraftKind,
  type DraftOperation,
  type RawRecognition,
} from './voice';

/** Seuil de confiance par défaut (échelle 0..1) sous lequel des suggestions sont proposées (Req. 15.5). */
export const DEFAULT_NLU_CONFIDENCE_THRESHOLD = 0.7;

/** Nombre minimal de suggestions de correction proposées sous le seuil (Req. 15.5). */
export const MIN_CORRECTION_SUGGESTIONS = 1;

/** Nombre maximal de suggestions de correction proposées sous le seuil (Req. 15.5). */
export const MAX_CORRECTION_SUGGESTIONS = 5;

/** Marqueur français d'un champ non extrait, « à compléter » (Req. 15.4). */
export const FIELD_TO_COMPLETE_MARKER = 'à compléter';

/**
 * Reconnaissance locale enrichie : en plus du contrat {@link RawRecognition} (intention + champs +
 * confiance globale), expose la **confiance par champ** ({@link LocalNluRecognition.fieldConfidences})
 * et le **terme brut** reconnu pour chaque champ ({@link LocalNluRecognition.rawTokens}). Ces deux
 * informations servent aux suggestions de correction (Req. 15.5).
 */
export interface LocalNluRecognition extends RawRecognition {
  /** Confiance [0,1] par champ extrait (clé = nom de champ). */
  readonly fieldConfidences: Readonly<Record<string, number>>;
  /** Terme brut (mot de la transcription) à l'origine de chaque champ, pour la correction approchée. */
  readonly rawTokens: Readonly<Record<string, string>>;
}

/* -------------------------------------------------------------------------- */
/* Vocabulaire de reconnaissance (français)                                   */
/* -------------------------------------------------------------------------- */

/** Mots-clés signalant une dépense (Brouillon_Depense). */
const EXPENSE_KEYWORDS = new Set([
  'depense',
  'depense',
  'depenser',
  'achat',
  'acheter',
  'achete',
  'paye',
  'payer',
  'frais',
  'facture',
  'regle',
  'regler',
]);

/** Mots-clés signalant une vente (Brouillon_Vente). */
const SALE_KEYWORDS = new Set([
  'vente',
  'vend',
  'vends',
  'vendu',
  'vendue',
  'vendre',
  'vendez',
  'vendi',
]);

/** Mots à ignorer pour deviner un nom d'article ou une catégorie (articles, prépositions). */
const STOP_WORDS = new Set([
  'de',
  'des',
  'du',
  'la',
  'le',
  'les',
  'a',
  'au',
  'aux',
  'pour',
  'et',
  'en',
  'dans',
  'sur',
  'avec',
  'd',
  'l',
]);

/** Petits nombres écrits en toutes lettres (robustesse vocale). */
const WORD_NUMBERS: Readonly<Record<string, number>> = {
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
};

/** Codes devise reconnus par mot-clé (Req. 15 ; conformité OHADA — code ISO 4217). */
const CURRENCY_KEYWORDS: Readonly<Record<string, string>> = {
  franc: 'CDF',
  francs: 'CDF',
  fc: 'CDF',
  cdf: 'CDF',
  dollar: 'USD',
  dollars: 'USD',
  usd: 'USD',
  $: 'USD',
  euro: 'EUR',
  euros: 'EUR',
  eur: 'EUR',
};

/* Niveaux de confiance attribués selon la qualité de l'indice reconnu. */
const CONFIDENCE = {
  /** Intention reconnue par un mot-clé explicite. */
  intentKeyword: 0.95,
  /** Nombre écrit en chiffres. */
  numberDigits: 0.9,
  /** Nombre écrit en toutes lettres. */
  numberWords: 0.75,
  /** Devise reconnue explicitement. */
  currency: 0.95,
  /** Nom d'article / catégorie deviné (non vérifié contre le catalogue) → sous le seuil. */
  guessedTerm: 0.5,
} as const;

/* -------------------------------------------------------------------------- */
/* Tokenisation                                                               */
/* -------------------------------------------------------------------------- */

interface Token {
  /** Forme normalisée (minuscule, sans diacritiques) pour la correspondance. */
  readonly norm: string;
  /** Forme d'origine (telle que transcrite) pour l'affichage / la correction. */
  readonly orig: string;
  /** Position dans la séquence de tokens. */
  readonly index: number;
}

/** Supprime les diacritiques et met en minuscule (correspondance robuste). */
function normalizeWord(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Découpe une transcription en tokens (mots et symbole monétaire `$`). */
function tokenize(transcript: string): Token[] {
  const tokens: Token[] = [];
  const matches = transcript.match(/[\p{L}\p{N}$]+/gu) ?? [];
  matches.forEach((orig, index) => {
    tokens.push({ norm: normalizeWord(orig), orig, index });
  });
  return tokens;
}

/** Parse un token numérique : chiffres (`/^\d+$/`) ou nombre en toutes lettres. `null` sinon. */
function parseNumberToken(norm: string): { value: number; fromDigits: boolean } | null {
  if (/^\d+$/.test(norm)) {
    const value = Number.parseInt(norm, 10);
    return Number.isSafeInteger(value) ? { value, fromDigits: true } : null;
  }
  if (norm in WORD_NUMBERS) {
    return { value: WORD_NUMBERS[norm] as number, fromDigits: false };
  }
  return null;
}

/** Renvoie le code devise (ISO 4217) d'un token, ou `null`. */
function currencyOf(norm: string): string | null {
  return CURRENCY_KEYWORDS[norm] ?? null;
}

/** Un token est-il un « mot de contenu » candidat à un nom d'article / une catégorie ? */
function isContentWord(token: Token): boolean {
  if (STOP_WORDS.has(token.norm)) {
    return false;
  }
  if (parseNumberToken(token.norm) !== null) {
    return false;
  }
  if (currencyOf(token.norm) !== null) {
    return false;
  }
  if (EXPENSE_KEYWORDS.has(token.norm) || SALE_KEYWORDS.has(token.norm)) {
    return false;
  }
  return token.norm.length > 1;
}

/* -------------------------------------------------------------------------- */
/* Détection d'intention                                                      */
/* -------------------------------------------------------------------------- */

/** Détecte l'intention dominante (le mot-clé apparaissant le plus tôt l'emporte). */
function detectIntent(tokens: readonly Token[]): DraftKind | 'unknown' {
  for (const token of tokens) {
    if (EXPENSE_KEYWORDS.has(token.norm)) {
      return 'expense';
    }
    if (SALE_KEYWORDS.has(token.norm)) {
      return 'sale';
    }
  }
  return 'unknown';
}

interface NumberHit {
  readonly value: number;
  readonly index: number;
  readonly fromDigits: boolean;
}

/** Collecte tous les nombres (chiffres ou lettres) avec leur position. */
function collectNumbers(tokens: readonly Token[]): NumberHit[] {
  const hits: NumberHit[] = [];
  for (const token of tokens) {
    const parsed = parseNumberToken(token.norm);
    if (parsed !== null) {
      hits.push({ value: parsed.value, index: token.index, fromDigits: parsed.fromDigits });
    }
  }
  return hits;
}

/** Position du premier token devise, ou `-1`. */
function currencyIndex(tokens: readonly Token[]): number {
  for (const token of tokens) {
    if (currencyOf(token.norm) !== null) {
      return token.index;
    }
  }
  return -1;
}

/** Premier mot de contenu situé après `afterIndex`, ou `null`. */
function contentWordAfter(tokens: readonly Token[], afterIndex: number): Token | null {
  for (const token of tokens) {
    if (token.index > afterIndex && isContentWord(token)) {
      return token;
    }
  }
  return null;
}

/** Confiance numérique selon l'origine (chiffres vs lettres). */
function numberConfidence(fromDigits: boolean): number {
  return fromDigits ? CONFIDENCE.numberDigits : CONFIDENCE.numberWords;
}

/* -------------------------------------------------------------------------- */
/* Reconnaissance par intention                                               */
/* -------------------------------------------------------------------------- */

function recognizeSale(tokens: readonly Token[]): LocalNluRecognition {
  const numbers = collectNumbers(tokens);
  const curIdx = currencyIndex(tokens);
  const currency = curIdx >= 0 ? currencyOf(tokens.find((t) => t.index === curIdx)!.norm) : null;

  const fields: Record<string, string | number> = {};
  const fieldConfidences: Record<string, number> = {};
  const rawTokens: Record<string, string> = {};

  // Un nombre adjacent à la devise (±2 tokens) est interprété comme prix unitaire ; l'autre est la
  // quantité. À défaut de devise, le premier nombre est la quantité.
  let qty: NumberHit | null = null;
  let price: NumberHit | null = null;
  if (curIdx >= 0) {
    for (const hit of numbers) {
      if (Math.abs(hit.index - curIdx) <= 2 && price === null) {
        price = hit;
      } else if (qty === null) {
        qty = hit;
      }
    }
    if (qty === null && price !== null && numbers.length > 1) {
      qty = numbers.find((n) => n !== price) ?? null;
    }
  } else {
    qty = numbers[0] ?? null;
  }

  if (qty !== null) {
    fields['qty'] = qty.value;
    fieldConfidences['qty'] = numberConfidence(qty.fromDigits);
  }
  if (price !== null) {
    fields['unitPriceMinor'] = price.value;
    fieldConfidences['unitPriceMinor'] = numberConfidence(price.fromDigits);
  }
  if (currency !== null) {
    fields['currency'] = currency;
    fieldConfidences['currency'] = CONFIDENCE.currency;
  }

  // Nom d'article : premier mot de contenu après la quantité, sinon premier mot de contenu global.
  const afterIndex = qty?.index ?? -1;
  const productToken = contentWordAfter(tokens, afterIndex) ?? firstContentWord(tokens);
  if (productToken !== null) {
    fields['productId'] = productToken.orig;
    fieldConfidences['productId'] = CONFIDENCE.guessedTerm;
    rawTokens['productId'] = productToken.orig;
  }

  return finalizeRecognition('sale', fields, fieldConfidences, rawTokens, SALE_REQUIRED_FIELDS);
}

function recognizeExpense(tokens: readonly Token[]): LocalNluRecognition {
  const numbers = collectNumbers(tokens);
  const curIdx = currencyIndex(tokens);
  const currency = curIdx >= 0 ? currencyOf(tokens.find((t) => t.index === curIdx)!.norm) : null;

  const fields: Record<string, string | number> = {};
  const fieldConfidences: Record<string, number> = {};
  const rawTokens: Record<string, string> = {};

  // Montant : nombre adjacent à la devise en priorité, sinon premier nombre.
  let amount: NumberHit | null = null;
  if (curIdx >= 0) {
    amount = numbers.find((n) => Math.abs(n.index - curIdx) <= 2) ?? numbers[0] ?? null;
  } else {
    amount = numbers[0] ?? null;
  }

  if (amount !== null) {
    fields['amountMinor'] = amount.value;
    fieldConfidences['amountMinor'] = numberConfidence(amount.fromDigits);
  }
  if (currency !== null) {
    fields['currency'] = currency;
    fieldConfidences['currency'] = CONFIDENCE.currency;
  }

  // Catégorie : premier mot de contenu après le montant / la devise.
  const afterIndex = Math.max(amount?.index ?? -1, curIdx);
  const categoryToken = contentWordAfter(tokens, afterIndex) ?? firstContentWord(tokens);
  if (categoryToken !== null) {
    fields['categoryId'] = categoryToken.orig;
    fieldConfidences['categoryId'] = CONFIDENCE.guessedTerm;
    rawTokens['categoryId'] = categoryToken.orig;
  }

  return finalizeRecognition(
    'expense',
    fields,
    fieldConfidences,
    rawTokens,
    EXPENSE_REQUIRED_FIELDS,
  );
}

/** Premier mot de contenu de la séquence, ou `null`. */
function firstContentWord(tokens: readonly Token[]): Token | null {
  for (const token of tokens) {
    if (isContentWord(token)) {
      return token;
    }
  }
  return null;
}

/**
 * Calcule la confiance globale d'une reconnaissance : minimum des confiances des champs
 * **obligatoires** présents (un champ obligatoire absent ne pénalise pas la confiance — il sera
 * marqué « à compléter »). Si aucun champ obligatoire n'est présent, la confiance est faible.
 */
function finalizeRecognition(
  kind: DraftKind,
  fields: Record<string, string | number>,
  fieldConfidences: Record<string, number>,
  rawTokens: Record<string, string>,
  requiredFields: readonly string[],
): LocalNluRecognition {
  const presentRequired = requiredFields.filter((f) => f in fields);
  const requiredConfidences = presentRequired.map((f) => fieldConfidences[f] ?? 0);
  const confidence =
    requiredConfidences.length > 0 ? Math.min(...requiredConfidences) : CONFIDENCE.guessedTerm;
  return { kind, fields, confidence, fieldConfidences, rawTokens };
}

/* -------------------------------------------------------------------------- */
/* API publique                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Reconnaissance locale enrichie d'une transcription (intention, champs, confiances par champ).
 * Fonction **pure** : aucune écriture, aucune dépendance réseau (applicable hors ligne). Une
 * transcription vide ou non interprétable produit `kind: 'unknown'` sans perte (la transcription
 * brute est conservée par {@link parseLocalNlu}).
 */
export function recognizeLocally(transcript: string): LocalNluRecognition {
  const tokens = tokenize(transcript ?? '');
  const kind = detectIntent(tokens);
  if (kind === 'sale') {
    return recognizeSale(tokens);
  }
  if (kind === 'expense') {
    return recognizeExpense(tokens);
  }
  return { kind: 'unknown', fields: {}, confidence: 0, fieldConfidences: {}, rawTokens: {} };
}

/**
 * Parseur_NLU_Local (contrat de conception `parseLocalNlu(transcript): DraftOperation`).
 *
 * Produit un {@link DraftOperation} à partir d'une transcription, **toujours** en conservant la
 * transcription brute et en listant les champs non extraits dans `missing` (« à compléter ») :
 * aucune perte de donnée (Req. 15.3, 15.4). Fonction **pure**, exécutable hors ligne en < 3 s.
 */
export function parseLocalNlu(transcript: string): DraftOperation {
  return normalizeDraft(recognizeLocally(transcript), transcript ?? '');
}

/**
 * Construit la table d'affichage des champs « à compléter » d'un brouillon (Req. 15.4) : à chaque
 * champ manquant est associé le marqueur {@link FIELD_TO_COMPLETE_MARKER}.
 */
export function fieldsToComplete(draft: DraftOperation): Record<string, string> {
  const result: Record<string, string> = {};
  for (const field of draft.missing) {
    result[field] = FIELD_TO_COMPLETE_MARKER;
  }
  return result;
}

/**
 * Renvoie les noms des champs dont la confiance de reconnaissance est **strictement inférieure** au
 * seuil (défaut {@link DEFAULT_NLU_CONFIDENCE_THRESHOLD}) — champs candidats à des suggestions de
 * correction (Req. 15.5).
 */
export function lowConfidenceFields(
  recognition: LocalNluRecognition,
  threshold: number = DEFAULT_NLU_CONFIDENCE_THRESHOLD,
): string[] {
  return Object.entries(recognition.fieldConfidences)
    .filter(([, confidence]) => confidence < threshold)
    .map(([field]) => field);
}

/** Distance d'édition de Levenshtein entre deux chaînes (programmation dynamique). */
export function levenshtein(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a.length === 0) {
    return b.length;
  }
  if (b.length === 0) {
    return a.length;
  }
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let current = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      const deletion = (current[j - 1] ?? 0) + 1;
      const insertion = (previous[j] ?? 0) + 1;
      const substitution = (previous[j - 1] ?? 0) + cost;
      current[j] = Math.min(deletion, insertion, substitution);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length] ?? 0;
}

/**
 * Score de proximité dans [0,1] entre deux termes (1 = identiques) : `1 - distance / longueurMax`,
 * calculé sur les formes normalisées (insensible à la casse et aux accents).
 */
export function proximityScore(a: string, b: string): number {
  const na = normalizeWord(a);
  const nb = normalizeWord(b);
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) {
    return 1;
  }
  return 1 - levenshtein(na, nb) / maxLen;
}

/** Options de {@link suggestFieldCorrections}. */
export interface SuggestCorrectionsOptions {
  /** Nombre maximal de suggestions (borné à [1,5]). Défaut {@link MAX_CORRECTION_SUGGESTIONS}. */
  readonly max?: number;
}

/**
 * Propose de 1 à 5 suggestions de correction approchée pour une valeur reconnue à faible confiance,
 * choisies parmi `candidates` et **classées par proximité décroissante** (Req. 15.5).
 *
 * Les doublons sont éliminés ; en cas d'égalité de proximité, l'ordre alphabétique départage (tri
 * déterministe). Si aucune candidate exploitable n'est fournie, renvoie une liste vide (aucune
 * suggestion possible). Fonction **pure**.
 */
export function suggestFieldCorrections(
  rawValue: string,
  candidates: readonly string[],
  options: SuggestCorrectionsOptions = {},
): string[] {
  const max = clamp(
    Math.trunc(options.max ?? MAX_CORRECTION_SUGGESTIONS),
    MIN_CORRECTION_SUGGESTIONS,
    MAX_CORRECTION_SUGGESTIONS,
  );
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') {
      continue;
    }
    const trimmed = candidate.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    unique.push(trimmed);
  }
  if (unique.length === 0) {
    return [];
  }
  return unique
    .map((candidate) => ({ candidate, score: proximityScore(rawValue, candidate) }))
    .sort((a, b) => b.score - a.score || a.candidate.localeCompare(b.candidate))
    .slice(0, max)
    .map((entry) => entry.candidate);
}

/**
 * Corrige **un seul** champ d'un brouillon sans recommencer la dictée (Req. 15.6) : renvoie un
 * nouveau {@link DraftOperation} où seul `field` prend la valeur `value`, tous les autres champs
 * restant **inchangés**. La transcription brute et l'intention sont préservées ; la liste `missing`
 * est recalculée pour refléter la correction. Fonction **pure** (n'altère pas `draft`).
 */
export function correctDraftField(
  draft: DraftOperation,
  field: string,
  value: string | number,
): DraftOperation {
  const fields = { ...draft.fields, [field]: value };
  return {
    ...draft,
    fields,
    missing: missingRequiredFields(draft.kind, fields),
  };
}

/** Borne un entier dans l'intervalle [min, max]. */
function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}
