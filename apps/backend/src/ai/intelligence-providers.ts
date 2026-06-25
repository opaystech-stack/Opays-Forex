import { UploadedFileLike } from './ai-provider';

/**
 * Interfaces d'abstraction des providers IA de la couche intelligence (RAG, vocal cloud).
 *
 * Le Backend est le **seul orchestrateur** des microservices `services/ai` (R18.2) : tout accès
 * passe par ces abstractions injectées par token DI. Chaque provider possède une implémentation
 * HTTP (relais vers `services/ai`) et une implémentation **mock** in-process (tests / MVP local),
 * sélectionnées par fabrique dans `AiModule`, exactement comme l'`AI_PROVIDER` existant.
 *
 * L'`OcrProvider` n'est PAS redéclaré ici : il est déjà fourni par `AiProvider.ocrInvoice`
 * (token `AI_PROVIDER`). On le réutilise tel quel.
 *
 * Réexport de `UploadedFileLike` pour que les consommateurs disposent d'un type unique de fichier.
 */
export { UploadedFileLike } from './ai-provider';

// ---------------------------------------------------------------------------
// LlmProvider — embeddings + génération de texte (assistant-service)
// ---------------------------------------------------------------------------

/** Entrée de génération : prompt utilisateur, system prompt verrouillé et contexte cloisonné. */
export interface LlmGenerateInput {
  /** Question/instruction métier de l'utilisateur (déjà neutralisée en amont). */
  prompt: string;
  /** System prompt verrouillé (périmètre métier). Optionnel : valeur par défaut côté service. */
  system?: string;
  /** Chunks de contexte strictement cloisonnés fournis au LLM (RAG). */
  context?: string[];
  /** Langue de la réponse attendue (français par défaut). */
  language?: string;
}

export interface LlmGenerateResult {
  /** Texte généré par le Service_LLM. */
  text: string;
  /** Identifiant du modèle ayant produit la réponse (traçabilité). */
  model?: string;
}

export interface LlmEmbedResult {
  /** Un vecteur par texte d'entrée, dans le même ordre. */
  vectors: number[][];
  /** Identifiant du modèle d'embedding. */
  model?: string;
}

/**
 * Service_LLM : production d'Embeddings et génération de Reponse_IA. Jamais réimplémenté côté
 * appelant — la logique vit dans `assistant-service`.
 */
export interface LlmProvider {
  /** Produit un Embedding par texte fourni (même ordre). */
  embed(texts: string[]): Promise<LlmEmbedResult>;
  /** Génère une Reponse_IA à partir d'un prompt et d'un contexte cloisonné. */
  generate(input: LlmGenerateInput): Promise<LlmGenerateResult>;
}

export const LLM_PROVIDER = 'LLM_PROVIDER';

// ---------------------------------------------------------------------------
// VectorStoreProvider — Magasin_Vectoriel (PGVector) derrière une abstraction
// ---------------------------------------------------------------------------

/** Embedding à stocker, porteur obligatoire du cloisonnement `(tenantId, storeId)`. */
export interface VectorRecord {
  id: string;
  documentId: string;
  /** Cloisonnement niveau 1 (== Boss_ID). */
  tenantId: string;
  /** Cloisonnement niveau 2. */
  storeId: string;
  chunkText: string;
  embedding: number[];
}

/** Requête de recherche par similarité, filtrée par le Cloisonnement. */
export interface VectorQuery {
  /** Cloisonnement niveau 1 : tenant de la Requete_IA. */
  tenantId: string;
  /** Cloisonnement niveau 2 : boutiques autorisées (Vendeur : 1 ; Patron : N). */
  storeIds: string[];
  /** Embedding de la Requete_IA. */
  embedding: number[];
  /** Nombre maximal de Chunks à retourner. */
  topK: number;
}

/** Chunk récupéré avec son score de similarité. */
export interface VectorMatch {
  id: string;
  documentId: string;
  tenantId: string;
  storeId: string;
  chunkText: string;
  /** Score de similarité dans [0, 1] (1 = identique). */
  score: number;
}

/**
 * Magasin_Vectoriel : stockage et recherche d'Embeddings cloisonnés. L'implémentation de
 * production s'appuie sur PGVector ; le mock fournit une recherche in-process pour les tests.
 */
export interface VectorStoreProvider {
  /** Insère/met à jour des Embeddings (idempotent par `id`). */
  upsert(records: VectorRecord[]): Promise<void>;
  /** Recherche les Chunks les plus similaires, strictement filtrés par `(tenantId, storeIds)`. */
  similaritySearch(query: VectorQuery): Promise<VectorMatch[]>;
}

export const VECTOR_STORE_PROVIDER = 'VECTOR_STORE_PROVIDER';

// ---------------------------------------------------------------------------
// SttProvider — transcription parole → texte (Service_STT_Cloud)
// ---------------------------------------------------------------------------

export interface SttResult {
  /** Transcription de l'audio. */
  text: string;
  /** Langue détectée/utilisée (optionnel). */
  language?: string;
}

/** Service_STT_Cloud : transcription haute qualité côté serveur (R7.3). */
export interface SttProvider {
  transcribe(audio: UploadedFileLike, options?: { language?: string }): Promise<SttResult>;
}

export const STT_PROVIDER = 'STT_PROVIDER';

// ---------------------------------------------------------------------------
// TtsProvider — synthèse texte → parole (Service_TTS_Cloud)
// ---------------------------------------------------------------------------

export interface TtsResult {
  /** Données audio synthétisées. */
  audio: Buffer;
  /** Type MIME de l'audio (ex. `audio/mpeg`). */
  mimeType: string;
}

/** Service_TTS_Cloud : synthèse vocale haute qualité côté serveur (R7.3). */
export interface TtsProvider {
  synthesize(text: string, options?: { language?: string; voice?: string }): Promise<TtsResult>;
}

export const TTS_PROVIDER = 'TTS_PROVIDER';
