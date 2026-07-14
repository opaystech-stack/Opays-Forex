// Voice Gatekeeper — flux contrôlé Voix → brouillon → validation (couche Data).
//
// Feature: mobile-expo-rewrite — Phase E (UX Terrain V2 & nouveautés), tâche 24.1.
// Requirements:
//   - 14.1 : WHEN une commande vocale est reconnue comme une vente, produire un Brouillon_Vente.
//   - 14.2 : WHEN une commande vocale est reconnue comme une dépense, produire un Brouillon_Depense.
//   - 14.3 : présenter le brouillon pour validation (visuelle ou vocale) avant toute écriture.
//   - 14.4 : WHILE un brouillon n'est pas validé, le traiter UNIQUEMENT en mémoire (aucune écriture
//            Expo_SQLite ni File_Sync).
//   - 14.5 : WHEN le brouillon est validé, écrire l'opération en local puis l'ajouter à la File_Sync
//            (dans une seule transaction, via les services métier).
//   - 14.6 : WHEN l'utilisateur annule, purger le brouillon de la mémoire sans aucune écriture.
//   - 14.7 : IF l'intention n'est pas reconnue OU qu'un champ obligatoire manque, ne produire aucun
//            brouillon persistable, n'effectuer aucune écriture, et inviter à répéter.
//   - 14.8 : IF l'écriture locale d'un brouillon validé échoue, conserver le brouillon en mémoire,
//            n'ajouter aucune entrée File_Sync, et signaler l'échec.
//   - 14.9 : WHEN un récapitulatif est présenté, le Module_TTS énonce en français le type, le
//            montant, et l'article/quantité (vente) ou la catégorie (dépense).
//
// Conception (design.md § Voice Gatekeeper / § Abstractions d'intégration externe) :
//   interface VoiceGatekeeper {
//     buildDraft(transcript, source): DraftOperation;   // en mémoire uniquement
//     commit(ctx, draft): Promise<...>;                 // validation -> écriture locale + File_Sync
//     cancel(): void;                                   // purge mémoire, aucune écriture
//   }
//   interface TtsProvider { speakFr(summary: string): Promise<void>; }   // Module_TTS
//   interface SttProvider { transcribe(audioUri): Promise<{ text; latencyMs }>; }
//
// L'écriture locale transactionnelle (opération métier + entrée File_Sync atomiques) est déléguée
// aux services `SaleService.confirmSale` / `ExpenseService.recordExpense` : le gatekeeper n'effectue
// AUCUNE I/O directe sur la base. La reconnaissance (extraction d'intention/champs, NLU local) est
// fournie par la couture `DraftRecognizer` (tâche 24.2) ; ce module se limite au **gating** : tenir
// le brouillon en mémoire, valider (commit), annuler (purge), et énoncer le récapitulatif (TTS).

import {
  buildDraftSummaryFr,
  isPersistableDraft,
  missingFieldsPromptFr,
  normalizeDraft,
  VOICE_UNRECOGNIZED_PROMPT_FR,
  type DraftKind,
  type DraftOperation,
  type RawRecognition,
} from '../domain/voice';
import type { ExpenseDraft } from '../domain/expense';
import type { SaleDraft } from '../domain/sale';
import type { ExpenseService } from './expense-service';
import type { SaleService } from './sale-service';
import type { TenantContext } from './repository';

/** Origine de la reconnaissance vocale : backend (Whisper) ou Parseur_NLU_Local (repli terrain). */
export type DraftSource = 'backend' | 'local_nlu';

/**
 * Couture de reconnaissance vocale (design.md § STT / NLU). Transforme une transcription en
 * {@link RawRecognition} (intention + champs candidats + confiance). Implémentée par la tâche 24.2
 * (Parseur_NLU_Local + reconnaissance backend) ; ici elle est **injectée** afin que le gatekeeper
 * reste indépendant du moteur de reconnaissance.
 */
export interface DraftRecognizer {
  recognize(transcript: string, source: DraftSource): RawRecognition;
}

/**
 * Module de synthèse vocale (design.md § Abstractions — `TtsProvider`). Démarre sur `expo-speech`
 * (fr-FR) au MVP ; l'abstraction permet de basculer vers un TTS premium serveur sans toucher au
 * métier. Le gatekeeper l'utilise pour énoncer le récapitulatif d'un brouillon (Req. 14.9).
 */
export interface TtsProvider {
  /** Énonce un texte en français (Module_TTS). */
  speakFr(summary: string): Promise<void>;
}

/**
 * Module de reconnaissance vocale (design.md § Abstractions — `SttProvider`). Encapsule
 * l'enregistrement audio et la transcription (Whisper backend) ; renvoie le texte et la latence
 * mesurée (cette dernière sert au repli NLU local de la tâche 24.2).
 */
export interface SttProvider {
  transcribe(audioUri: string): Promise<{ readonly text: string; readonly latencyMs: number }>;
}

/**
 * Résultat de la validation d'un brouillon (`commit`).
 *
 * Le contrat de conception (`Promise<void>`) est enrichi en un résultat discriminé afin de
 * **signaler** explicitement les cas exigés par les exigences sans recourir à des exceptions de
 * contrôle de flux :
 *  - `ok: true` : brouillon écrit en local + File_Sync ; la mémoire est purgée (Req. 14.5).
 *  - `not_persistable` : intention non reconnue ou champ obligatoire absent ; aucune écriture, le
 *    brouillon est conservé en mémoire et l'utilisateur est invité à répéter (Req. 14.7).
 *  - `rejected` : l'opération a été refusée par le service métier (ex. article inconnu, montant
 *    invalide) ; aucune écriture, brouillon conservé en mémoire (Req. 14.8, prudence).
 *  - `write_failure` : l'écriture locale a échoué (exception) ; aucune entrée File_Sync, brouillon
 *    conservé en mémoire (Req. 14.8).
 */
export type CommitResult =
  | { readonly ok: true; readonly kind: DraftKind; readonly localId: string }
  | {
      readonly ok: false;
      readonly reason: 'not_persistable';
      readonly message: string;
      readonly draft: DraftOperation;
    }
  | {
      readonly ok: false;
      readonly reason: 'rejected';
      readonly message: string;
      readonly draft: DraftOperation;
    }
  | {
      readonly ok: false;
      readonly reason: 'write_failure';
      readonly message: string;
      readonly draft: DraftOperation;
    };

/** Message FR : échec d'écriture locale d'un brouillon validé (Req. 14.8). */
export const VOICE_WRITE_FAILURE_MESSAGE_FR =
  "L'enregistrement local a échoué. Votre saisie vocale est conservée : vous pouvez réessayer la validation.";

/** Options de construction du Voice_Gatekeeper. */
export interface VoiceGatekeeperOptions {
  /** Couture de reconnaissance vocale → brouillon (tâche 24.2). */
  readonly recognizer: DraftRecognizer;
  /** Service de point de vente : écriture locale + File_Sync atomiques d'une vente (Req. 14.5). */
  readonly saleService: SaleService;
  /** Service de dépenses : écriture locale + File_Sync atomiques d'une dépense (Req. 14.5). */
  readonly expenseService: ExpenseService;
  /** Module_TTS pour le récapitulatif français (Req. 14.9). */
  readonly tts: TtsProvider;
  /** Module STT optionnel (capture audio → transcription) pour `captureDraft`. */
  readonly stt?: SttProvider;
}

/**
 * Voice Gatekeeper (Req. 14.1–14.9).
 *
 * **Flux contrôlé** Voix → brouillon → validation :
 *  1. {@link buildDraft} (ou {@link captureDraft}) produit un {@link DraftOperation} tenu
 *     **uniquement en mémoire** (Req. 14.1, 14.2, 14.4) ; aucune écriture n'a lieu.
 *  2. {@link speakSummary} énonce le récapitulatif français avant validation (Req. 14.3, 14.9).
 *  3. {@link commit} écrit l'opération en local + File_Sync via le service métier (Req. 14.5) ;
 *     en cas d'échec, le brouillon reste en mémoire et l'échec est signalé (Req. 14.8). Un
 *     brouillon non persistable est refusé sans écriture, avec invite à répéter (Req. 14.7).
 *  4. {@link cancel} purge le brouillon de la mémoire sans aucune trace (Req. 14.6).
 *
 * Le brouillon courant est conservé dans l'état d'instance (mémoire du processus) ; il n'est jamais
 * sérialisé ni persisté tant qu'il n'est pas validé.
 */
export class VoiceGatekeeper {
  private readonly recognizer: DraftRecognizer;
  private readonly saleService: SaleService;
  private readonly expenseService: ExpenseService;
  private readonly tts: TtsProvider;
  private readonly stt?: SttProvider;

  /** Brouillon courant, en mémoire uniquement (Req. 14.4). `null` = aucun brouillon en cours. */
  private draft: DraftOperation | null = null;

  constructor(options: VoiceGatekeeperOptions) {
    this.recognizer = options.recognizer;
    this.saleService = options.saleService;
    this.expenseService = options.expenseService;
    this.tts = options.tts;
    this.stt = options.stt;
  }

  /**
   * Produit un brouillon à partir d'une transcription (Req. 14.1, 14.2, 14.7) — **sans aucune
   * écriture** (Req. 14.4). Le brouillon est normalisé (champs manquants calculés, transcription
   * brute conservée) et tenu en mémoire. Une intention reconnue comme vente produit un
   * Brouillon_Vente (`kind: 'sale'`), une dépense un Brouillon_Depense (`kind: 'expense'`) ; une
   * intention non reconnue produit un brouillon `unknown` non persistable (Req. 14.7).
   */
  buildDraft(transcript: string, source: DraftSource): DraftOperation {
    const recognition = this.recognizer.recognize(transcript, source);
    const draft = normalizeDraft(recognition, transcript);
    this.draft = draft;
    return draft;
  }

  /**
   * Capture audio → transcription (STT) → brouillon, en gardant le STT derrière l'abstraction.
   * Ne déclenche aucune écriture (Req. 14.4). Le repli NLU local sur latence/absence de réseau
   * relève de la tâche 24.2 : ici, `source` est choisie par l'appelant.
   *
   * @throws si aucun {@link SttProvider} n'a été fourni à la construction.
   */
  async captureDraft(audioUri: string, source: DraftSource): Promise<DraftOperation> {
    if (!this.stt) {
      throw new Error('Aucun SttProvider configuré : capture audio indisponible.');
    }
    const { text } = await this.stt.transcribe(audioUri);
    return this.buildDraft(text, source);
  }

  /** Brouillon courant tenu en mémoire (ou `null`). Permet de vérifier l'absence de persistance. */
  pendingDraft(): DraftOperation | null {
    return this.draft;
  }

  /**
   * Énonce en français le récapitulatif du brouillon via le Module_TTS (Req. 14.3, 14.9) :
   * type d'opération, montant, et article/quantité (vente) ou catégorie (dépense).
   * @returns le texte énoncé (utile pour l'affichage et les tests).
   */
  async speakSummary(draft: DraftOperation): Promise<string> {
    const summary = buildDraftSummaryFr(draft);
    await this.tts.speakFr(summary);
    return summary;
  }

  /**
   * Valide un brouillon et l'écrit en local + File_Sync via le service métier (Req. 14.5).
   *
   * Garde-fous :
   *  - brouillon non persistable (intention inconnue / champ manquant) → `not_persistable`, aucune
   *    écriture, brouillon conservé en mémoire, invite à répéter (Req. 14.7) ;
   *  - refus du service métier (article inconnu, montant invalide, …) → `rejected`, aucune
   *    écriture effective, brouillon conservé (Req. 14.8) ;
   *  - exception d'écriture → `write_failure`, aucune entrée File_Sync, brouillon conservé
   *    (Req. 14.8) ;
   *  - succès → mémoire purgée (Req. 14.5).
   */
  async commit(ctx: TenantContext, draft: DraftOperation): Promise<CommitResult> {
    // Req. 14.7 : aucun brouillon persistable → aucune écriture, conserver en mémoire, inviter.
    if (!isPersistableDraft(draft)) {
      this.draft = draft;
      const message =
        draft.kind === 'unknown'
          ? VOICE_UNRECOGNIZED_PROMPT_FR
          : missingFieldsPromptFr(draft.missing);
      return { ok: false, reason: 'not_persistable', message, draft };
    }

    if (draft.kind === 'sale') {
      return this.commitSale(ctx, draft);
    }
    return this.commitExpense(ctx, draft);
  }

  /**
   * Annule le brouillon courant : purge mémoire, **aucune** écriture locale ni entrée File_Sync
   * (Req. 14.6). Idempotent.
   */
  cancel(): void {
    this.draft = null;
  }

  /** Valide un Brouillon_Vente via `SaleService.confirmSale` (écriture locale + File_Sync). */
  private async commitSale(ctx: TenantContext, draft: DraftOperation): Promise<CommitResult> {
    const saleDraft: SaleDraft = {
      source: 'voice',
      lines: [
        {
          productId: String(draft.fields['productId']),
          qty: Number(draft.fields['qty']),
          unitPriceMinor:
            typeof draft.fields['unitPriceMinor'] === 'number'
              ? draft.fields['unitPriceMinor']
              : null,
        },
      ],
    };

    let result;
    try {
      result = await this.saleService.confirmSale(ctx, saleDraft);
    } catch {
      // Req. 14.8 : échec d'écriture → conserver le brouillon, aucune entrée File_Sync, signaler.
      this.draft = draft;
      return { ok: false, reason: 'write_failure', message: VOICE_WRITE_FAILURE_MESSAGE_FR, draft };
    }

    if (!result.ok) {
      // Refus métier (article inconnu, quantité/prix invalide…) : aucune écriture effective.
      this.draft = draft;
      return { ok: false, reason: 'rejected', message: result.message, draft };
    }

    this.draft = null; // Validé : purge mémoire (Req. 14.5).
    return { ok: true, kind: 'sale', localId: result.sale.id };
  }

  /** Valide un Brouillon_Depense via `ExpenseService.recordExpense` (écriture locale + File_Sync). */
  private async commitExpense(ctx: TenantContext, draft: DraftOperation): Promise<CommitResult> {
    const expenseDraft: ExpenseDraft = {
      amountMinor: Number(draft.fields['amountMinor']),
      currency: String(draft.fields['currency']),
      categoryId:
        typeof draft.fields['categoryId'] === 'string' ? draft.fields['categoryId'] : null,
      source: 'voice',
    };

    let result;
    try {
      result = await this.expenseService.recordExpense(ctx, expenseDraft);
    } catch {
      this.draft = draft;
      return { ok: false, reason: 'write_failure', message: VOICE_WRITE_FAILURE_MESSAGE_FR, draft };
    }

    if (!result.ok) {
      this.draft = draft;
      return { ok: false, reason: 'rejected', message: result.message, draft };
    }

    this.draft = null; // Validé : purge mémoire (Req. 14.5).
    return { ok: true, kind: 'expense', localId: result.expense.id };
  }
}
