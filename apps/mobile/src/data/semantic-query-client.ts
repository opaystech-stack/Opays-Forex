// Client de requête sémantique (RAG) — abstraction réseau de l'écran IA.
//
// Feature: mobile-expo-rewrite — Phase D (fonctionnalités cœur), tâche 16.1.
// Requirements:
//   - 16.3 : transmettre la requête SANS paramètre de source ; déléguer le choix de la source
//            RAG (RAG_Structure / RAG_Vectoriel / Base_Connaissances) au Routeur_Semantique
//            du backend. L'App_Mobile ne sélectionne JAMAIS la source.
//   - 16.5 : afficher les résultats OU le statut en moins de 10 secondes (budget de temps borné).
//   - 16.6 : sur indisponibilité ou expiration (timeout) du Routeur_Semantique, signaler une
//            erreur exploitable par la présentation (la requête est conservée pour réessai sans
//            ressaisie — géré par le store de présentation).
//   - 16.7 : restreindre les résultats aux données du tenant ET du magasin actifs (isolation
//            double niveau, cohérent avec Property 17).
//   - 16.8 : enrichissement de la Base_Connaissances limité au tenant actif (cf. `enrich`).
//
// Conception (design.md § Abstractions d'intégration externe) :
//   interface SemanticQueryClient { ask(ctx: TenantContext, query: string): Promise<RagResult[]>; }
//   // « sans paramètre de source »
//
// Le réseau reste DERRIÈRE une abstraction (`SemanticQueryTransport`) afin que la logique de
// délégation, de budget de temps et d'isolation soit testable avec un transport simulé (mock),
// indépendamment de l'I/O réelle (design.md § Testing Strategy : providers réseau mockés).

import type { TenantContext } from './repository';

// ---------------------------------------------------------------------------------------------
// Modèle de résultat unifié (liste continue unique — Req. 16.4)
// ---------------------------------------------------------------------------------------------

/**
 * Résultat de requête IA présenté dans la **liste continue unique** (Req. 16.4).
 *
 * Aucun champ de « source » n'est exposé : la présentation ne doit afficher ni séparateur ni
 * libellé de source (RAG_Structure vs RAG_Vectoriel). Le résultat porte son `tenantId` et son
 * `storeId` afin que le client puisse re-vérifier l'isolation double niveau (Req. 16.7) de façon
 * défensive, même si le backend est censé déjà filtrer.
 */
export interface RagResult {
  /** Identifiant stable du résultat (clé de liste). */
  readonly id: string;
  /** Titre court du résultat. */
  readonly title: string;
  /** Extrait / réponse en langage naturel. */
  readonly snippet: string;
  /** tenant_id du résultat (== Boss_ID) — pour la garde d'isolation. */
  readonly tenantId: string;
  /** store_id du résultat (== magasin actif) — pour la garde d'isolation. */
  readonly storeId: string;
}

// ---------------------------------------------------------------------------------------------
// Requête transmise au backend — SANS paramètre de source (Req. 16.3)
// ---------------------------------------------------------------------------------------------

/**
 * Charge utile transmise au Routeur_Semantique.
 *
 * IMPORTANT (Req. 16.3) : cet objet ne contient **aucun** champ de source. Le contexte
 * d'isolation (`tenantId`, `storeId`) sert UNIQUEMENT au cloisonnement multi-tenant (Req. 16.7),
 * pas à choisir une source RAG. Le choix de la source est délégué au backend.
 */
export interface SemanticQueryRequest {
  /** tenant_id actif (== Boss_ID). */
  readonly tenantId: string;
  /** store_id actif (== magasin actif). */
  readonly storeId: string;
  /** Texte de la requête en langage naturel. */
  readonly query: string;
}

/**
 * Transport réseau bas niveau (abstraction). Une implémentation concrète (HTTP/TLS 1.3) appelle
 * le backend ; les tests fournissent un transport simulé. Le `signal` permet l'annulation lorsque
 * le budget de temps (Req. 16.5) est dépassé.
 */
export interface SemanticQueryTransport {
  query(
    request: SemanticQueryRequest,
    signal: AbortSignal,
  ): Promise<readonly RagResult[]>;
}

// ---------------------------------------------------------------------------------------------
// Contrat client (design.md) + erreurs typées
// ---------------------------------------------------------------------------------------------

/** Client de requête sémantique : transmet la requête sans paramètre de source (Req. 16.3). */
export interface SemanticQueryClient {
  /**
   * Soumet une requête IA pour le contexte actif et renvoie une liste continue unique de
   * résultats (Req. 16.4), restreinte au tenant ET au magasin actifs (Req. 16.7).
   * @throws {SemanticQueryError} si le Routeur_Semantique est indisponible ou expire (Req. 16.6).
   */
  ask(ctx: TenantContext, query: string): Promise<RagResult[]>;
}

/** Cause d'échec d'une requête IA (Req. 16.6). */
export type SemanticQueryFailureReason = 'unavailable' | 'timeout';

/**
 * Erreur de requête IA : le Routeur_Semantique est indisponible (`unavailable`) ou a expiré
 * (`timeout`). La présentation conserve la requête et propose un réessai sans ressaisie (Req. 16.6).
 */
export class SemanticQueryError extends Error {
  constructor(
    readonly reason: SemanticQueryFailureReason,
    message: string,
  ) {
    super(message);
    this.name = 'SemanticQueryError';
  }
}

/** Budget de temps maximal d'une requête IA (Req. 16.5) : 10 secondes. */
export const SEMANTIC_QUERY_TIMEOUT_MS = 10_000;

/** Message FR affiché en cas d'expiration du Routeur_Semantique (Req. 16.6). */
export const SEMANTIC_QUERY_TIMEOUT_MESSAGE_FR =
  "L'assistant met trop de temps à répondre. Réessayez sans ressaisir votre question.";

/** Message FR affiché en cas d'indisponibilité du Routeur_Semantique (Req. 16.6). */
export const SEMANTIC_QUERY_UNAVAILABLE_MESSAGE_FR =
  "L'assistant est momentanément indisponible. Réessayez sans ressaisir votre question.";

// ---------------------------------------------------------------------------------------------
// Implémentation : délégation de source + budget de temps + garde d'isolation
// ---------------------------------------------------------------------------------------------

/** Options de construction du client (toutes injectables pour des tests déterministes). */
export interface HttpSemanticQueryClientOptions {
  /** Budget de temps avant expiration (défaut {@link SEMANTIC_QUERY_TIMEOUT_MS}). */
  readonly timeoutMs?: number;
}

/**
 * Client de requête sémantique adossé à un {@link SemanticQueryTransport}.
 *
 * Responsabilités (et seulement celles-ci) :
 *  1. **Délégation de source** : construit une {@link SemanticQueryRequest} sans aucun champ de
 *     source (Req. 16.3).
 *  2. **Budget de temps** : annule la requête et lève `SemanticQueryError('timeout')` au-delà du
 *     budget (Req. 16.5/16.6).
 *  3. **Isolation** : ne renvoie que les résultats dont `tenantId` ET `storeId` correspondent au
 *     contexte actif (Req. 16.7), de façon défensive.
 *  4. **Robustesse** : toute autre défaillance du transport est convertie en
 *     `SemanticQueryError('unavailable')` (Req. 16.6).
 */
export class HttpSemanticQueryClient implements SemanticQueryClient {
  private readonly timeoutMs: number;

  constructor(
    private readonly transport: SemanticQueryTransport,
    options: HttpSemanticQueryClientOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? SEMANTIC_QUERY_TIMEOUT_MS;
  }

  async ask(ctx: TenantContext, query: string): Promise<RagResult[]> {
    // Construction de la requête : AUCUN champ de source (Req. 16.3).
    const request: SemanticQueryRequest = {
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
      query,
    };

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        // Rejeter AVANT d'abandonner : sinon l'abandon réglerait d'abord la promesse du
        // transport et la course renverrait une « indisponibilité » au lieu d'un « timeout ».
        reject(new SemanticQueryError('timeout', SEMANTIC_QUERY_TIMEOUT_MESSAGE_FR));
        controller.abort();
      }, this.timeoutMs);
    });

    try {
      const results = await Promise.race([
        this.transport.query(request, controller.signal),
        timeout,
      ]);
      // Garde d'isolation double niveau (Req. 16.7) — défensive.
      return this.isolate(ctx, results);
    } catch (error) {
      if (error instanceof SemanticQueryError) {
        throw error;
      }
      // Toute autre défaillance (réseau coupé, statut non-200, abandon) = indisponibilité.
      throw new SemanticQueryError('unavailable', SEMANTIC_QUERY_UNAVAILABLE_MESSAGE_FR);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  /** Ne conserve que les résultats appartenant au tenant ET au magasin actifs (Req. 16.7). */
  private isolate(ctx: TenantContext, results: readonly RagResult[]): RagResult[] {
    return results.filter(
      (r) => r.tenantId === ctx.tenantId && r.storeId === ctx.storeId,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// Enrichissement de la Base_Connaissances — limité au tenant actif (Req. 16.8)
// ---------------------------------------------------------------------------------------------

/** Document soumis pour enrichir le RAG_Vectoriel via la Base_Connaissances. */
export interface KnowledgeBaseDocument {
  /** Identifiant local du document. */
  readonly id: string;
  /** Titre du document. */
  readonly title: string;
  /** Contenu textuel (ou référence) à indexer. */
  readonly content: string;
}

/** Charge utile d'enrichissement transmise au backend — scellée au tenant actif (Req. 16.8). */
export interface KnowledgeBaseEnrichRequest {
  /** tenant_id actif : l'enrichissement est limité à ce tenant (Req. 16.8). */
  readonly tenantId: string;
  readonly document: KnowledgeBaseDocument;
}

/** Transport bas niveau de l'enrichissement (abstraction, testable avec mock). */
export interface KnowledgeBaseTransport {
  enrich(request: KnowledgeBaseEnrichRequest, signal: AbortSignal): Promise<void>;
}

/**
 * Client d'enrichissement de la Base_Connaissances (RAG_Vectoriel), **limité au tenant actif**
 * (Req. 16.8). On ne transmet jamais le `storeId` : l'enrichissement documentaire est partagé à
 * l'échelle du tenant, jamais au-delà.
 */
export interface KnowledgeBaseClient {
  enrich(tenantId: string, document: KnowledgeBaseDocument): Promise<void>;
}

/** Implémentation adossée à un {@link KnowledgeBaseTransport}, bornée par le même budget de temps. */
export class HttpKnowledgeBaseClient implements KnowledgeBaseClient {
  private readonly timeoutMs: number;

  constructor(
    private readonly transport: KnowledgeBaseTransport,
    options: HttpSemanticQueryClientOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? SEMANTIC_QUERY_TIMEOUT_MS;
  }

  async enrich(tenantId: string, document: KnowledgeBaseDocument): Promise<void> {
    // Limité au tenant actif : aucun store_id transmis (Req. 16.8).
    const request: KnowledgeBaseEnrichRequest = { tenantId, document };

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new SemanticQueryError('timeout', SEMANTIC_QUERY_TIMEOUT_MESSAGE_FR));
        controller.abort();
      }, this.timeoutMs);
    });

    try {
      await Promise.race([this.transport.enrich(request, controller.signal), timeout]);
    } catch (error) {
      if (error instanceof SemanticQueryError) {
        throw error;
      }
      throw new SemanticQueryError('unavailable', SEMANTIC_QUERY_UNAVAILABLE_MESSAGE_FR);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }
}
