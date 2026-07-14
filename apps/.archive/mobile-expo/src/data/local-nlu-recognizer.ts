// Recognizer vocal résilient — aiguillage backend ↔ Parseur_NLU_Local (couche Data).
//
// Feature: mobile-expo-rewrite — Phase E (UX Terrain V2 & nouveautés), tâche 24.2.
// Requirements:
//   - 15.1 : IF la latence réseau mesurée dépasse 2 s lors d'un traitement vocal, basculer
//            automatiquement sur le Parseur_NLU_Local SANS message « connexion requise » ni
//            interruption de la saisie en cours.
//   - 15.2 : IF aucun réseau n'est disponible, utiliser le Parseur_NLU_Local SANS « connexion
//            requise ».
//   - 15.3 : WHEN le Parseur_NLU_Local est utilisé, produire un Brouillon_Vente/Brouillon_Depense
//            (réalisé par la couche domaine `parseLocalNlu`, < 3 s — opération purement locale).
//   - 15.4 : aucune perte de donnée (transcription brute conservée, champs « à compléter »).
//
// Conception (design.md § Components / § Voice Gatekeeper) :
//   - `parseLocalNlu(transcript): DraftOperation` (domaine pur) est le repli terrain ;
//   - le `VoiceGatekeeper` consomme un `DraftRecognizer` (couture sync `recognize(transcript,
//     source)`), `source ∈ { 'backend', 'local_nlu' }`.
//
// Ce module fournit `ResilientDraftRecognizer` : une implémentation de `DraftRecognizer` qui câble
// la reconnaissance backend (asynchrone, avec budget de latence) et le repli `Parseur_NLU_Local`.
// La **décision de source** (`route`) mesure la latence réseau et bascule automatiquement en local
// si la latence dépasse 2 s, si le backend échoue, ou si aucun réseau n'est disponible — **jamais**
// de message « connexion requise », jamais d'interruption de la saisie en cours.

import { recognizeLocally } from '../domain/nlu';
import type { DraftSource, DraftRecognizer } from './voice-gatekeeper';
import type { NetworkMonitor } from './sync-engine';
import type { RawRecognition } from '../domain/voice';

/** Budget de latence réseau (ms) au-delà duquel on bascule sur le Parseur_NLU_Local (Req. 15.1). */
export const NETWORK_LATENCY_FALLBACK_MS = 2000;

/**
 * Reconnaissance vocale backend (Whisper + NLU serveur), asynchrone et mesurée. Peut échouer
 * (rejet) en cas d'erreur réseau ; le recognizer résilient traite tout échec comme un repli local.
 */
export interface BackendDraftRecognizer {
  /** Reconnaît une transcription côté serveur. Le temps de résolution est mesuré par l'appelant. */
  recognize(transcript: string): Promise<RawRecognition>;
}

/** Motif de la décision d'aiguillage (utile pour la télémétrie/les tests). */
export type SourceReason = 'no_network' | 'latency_exceeded' | 'backend_error' | 'backend_ok';

/**
 * Résultat d'un aiguillage de reconnaissance ({@link ResilientDraftRecognizer.route}).
 *
 * `connexionRequiseShown` est **toujours** `false` : la résilience terrain n'affiche jamais de
 * message « connexion requise » (Req. 15.1, 15.2). `interrupted` est toujours `false` : la saisie
 * en cours n'est jamais interrompue.
 */
export interface RoutedRecognition {
  readonly source: DraftSource;
  readonly recognition: RawRecognition;
  readonly fellBackToLocal: boolean;
  readonly reason: SourceReason;
  /** Latence backend mesurée (ms), ou `null` si le backend n'a pas été sollicité (hors réseau). */
  readonly latencyMs: number | null;
  readonly networkAvailable: boolean;
  /** Invariant Req. 15.1/15.2 : aucun message « connexion requise » n'est affiché. */
  readonly connexionRequiseShown: false;
  /** Invariant Req. 15.1 : la saisie vocale en cours n'est pas interrompue. */
  readonly interrupted: false;
}

/** Décision pure d'aiguillage à partir d'un relevé (réseau + latence mesurée). */
export interface RecognitionProbe {
  /** Une connectivité réseau est disponible. */
  readonly networkAvailable: boolean;
  /** Latence backend mesurée (ms) ; `null` si inconnue ou hors réseau. */
  readonly latencyMs: number | null;
}

/** Décision d'aiguillage (source + repli). */
export interface SourceDecision {
  readonly source: DraftSource;
  readonly fellBackToLocal: boolean;
  readonly reason: SourceReason;
}

/**
 * Décide **purement** de la source de reconnaissance (Req. 15.1, 15.2) :
 *  - pas de réseau → `local_nlu` (repli) ;
 *  - latence inconnue OU strictement supérieure au seuil (> 2 s) → `local_nlu` (repli) ;
 *  - sinon → `backend`.
 */
export function decideRecognitionSource(
  probe: RecognitionProbe,
  thresholdMs: number = NETWORK_LATENCY_FALLBACK_MS,
): SourceDecision {
  if (!probe.networkAvailable) {
    return { source: 'local_nlu', fellBackToLocal: true, reason: 'no_network' };
  }
  if (probe.latencyMs === null || probe.latencyMs > thresholdMs) {
    return { source: 'local_nlu', fellBackToLocal: true, reason: 'latency_exceeded' };
  }
  return { source: 'backend', fellBackToLocal: false, reason: 'backend_ok' };
}

/** Options de construction du {@link ResilientDraftRecognizer}. */
export interface ResilientDraftRecognizerOptions {
  /** Reconnaissance backend (asynchrone, mesurée). */
  readonly backend: BackendDraftRecognizer;
  /** Moniteur réseau (NetInfo) pour détecter l'absence de réseau (Req. 15.2). */
  readonly network: NetworkMonitor;
  /** Budget de latence (ms) ; défaut {@link NETWORK_LATENCY_FALLBACK_MS}. */
  readonly latencyBudgetMs?: number;
  /** Horloge monotone injectable (tests) ; défaut `Date.now`. */
  readonly clock?: () => number;
}

/**
 * Message d'erreur **interdit** côté résilience terrain — exporté à seule fin de documentation et
 * de test (la valeur ne doit JAMAIS être affichée lors d'un repli vocal, Req. 15.1/15.2).
 */
export const FORBIDDEN_CONNECTION_REQUIRED_MESSAGE_FR = 'connexion requise';

/**
 * Recognizer résilient (Req. 15.1–15.4).
 *
 * Implémente la couture `DraftRecognizer` du `VoiceGatekeeper` :
 *  - `recognize(transcript, 'local_nlu')` → {@link recognizeLocally} (toujours synchrone, hors
 *    ligne) ;
 *  - `recognize(transcript, 'backend')` → reconnaissance backend **déjà obtenue** par
 *    {@link route} (mémoïsée) — `route` DOIT être appelée avant pour la source backend.
 *
 * Le point d'entrée recommandé est {@link route} : il mesure la latence réseau, bascule
 * automatiquement sur le Parseur_NLU_Local au-delà du budget (> 2 s), sur erreur backend, ou en
 * l'absence de réseau, **sans** « connexion requise » ni interruption. Le couple
 * `{ transcript, source }` qu'il renvoie peut être passé tel quel à `VoiceGatekeeper.buildDraft`.
 */
export class ResilientDraftRecognizer implements DraftRecognizer {
  private readonly backend: BackendDraftRecognizer;
  private readonly network: NetworkMonitor;
  private readonly latencyBudgetMs: number;
  private readonly clock: () => number;

  /** Mémoïsation de la dernière reconnaissance backend réussie (consommée par `recognize`). */
  private cachedBackend: { transcript: string; recognition: RawRecognition } | null = null;

  constructor(options: ResilientDraftRecognizerOptions) {
    this.backend = options.backend;
    this.network = options.network;
    this.latencyBudgetMs = options.latencyBudgetMs ?? NETWORK_LATENCY_FALLBACK_MS;
    this.clock = options.clock ?? Date.now;
  }

  /**
   * Couture synchrone consommée par le `VoiceGatekeeper`. Pour `local_nlu`, exécute le
   * Parseur_NLU_Local (hors ligne). Pour `backend`, restitue la reconnaissance mémoïsée par
   * {@link route} ; si aucune ne correspond, lève une erreur (la source backend exige un `route`
   * préalable).
   */
  recognize(transcript: string, source: DraftSource): RawRecognition {
    if (source === 'local_nlu') {
      return recognizeLocally(transcript);
    }
    if (this.cachedBackend !== null && this.cachedBackend.transcript === transcript) {
      return this.cachedBackend.recognition;
    }
    throw new Error(
      'Reconnaissance backend non préparée : appelez route() avant recognize(transcript, "backend").',
    );
  }

  /**
   * Aiguille une transcription vers le backend ou le repli local selon la latence réseau mesurée
   * (Req. 15.1, 15.2). Ne déclenche aucune écriture et n'affiche jamais « connexion requise ».
   */
  async route(transcript: string): Promise<RoutedRecognition> {
    const state = await this.network.getState();
    if (!state.isConnected) {
      return this.localRouted(transcript, false, 'no_network', null);
    }

    const start = this.clock();
    let recognition: RawRecognition;
    try {
      recognition = await this.withLatencyBudget(this.backend.recognize(transcript));
    } catch (error) {
      const latencyMs = this.clock() - start;
      const reason: SourceReason = error instanceof LatencyBudgetExceededError
        ? 'latency_exceeded'
        : 'backend_error';
      return this.localRouted(transcript, true, reason, latencyMs);
    }

    const latencyMs = this.clock() - start;
    if (latencyMs > this.latencyBudgetMs) {
      // Sécurité : si le backend a résolu juste après l'échéance, on privilégie le repli local.
      return this.localRouted(transcript, true, 'latency_exceeded', latencyMs);
    }

    this.cachedBackend = { transcript, recognition };
    return {
      source: 'backend',
      recognition,
      fellBackToLocal: false,
      reason: 'backend_ok',
      latencyMs,
      networkAvailable: true,
      connexionRequiseShown: false,
      interrupted: false,
    };
  }

  /** Construit un résultat d'aiguillage local (repli Parseur_NLU_Local). */
  private localRouted(
    transcript: string,
    networkAvailable: boolean,
    reason: SourceReason,
    latencyMs: number | null,
  ): RoutedRecognition {
    return {
      source: 'local_nlu',
      recognition: recognizeLocally(transcript),
      fellBackToLocal: true,
      reason,
      latencyMs,
      networkAvailable,
      connexionRequiseShown: false,
      interrupted: false,
    };
  }

  /** Encadre une promesse d'un budget de latence ; rejette si l'échéance est dépassée. */
  private withLatencyBudget<T>(promise: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new LatencyBudgetExceededError(this.latencyBudgetMs));
      }, this.latencyBudgetMs);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }
}

/** Erreur interne : le budget de latence backend a été dépassé (déclenche le repli local). */
export class LatencyBudgetExceededError extends Error {
  constructor(budgetMs: number) {
    super(`Budget de latence réseau dépassé (${budgetMs} ms) : repli sur le Parseur_NLU_Local.`);
    this.name = 'LatencyBudgetExceededError';
  }
}
