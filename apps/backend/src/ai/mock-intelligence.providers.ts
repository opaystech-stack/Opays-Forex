import { BadRequestException, Injectable } from '@nestjs/common';
import {
  LlmEmbedResult,
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  SttProvider,
  SttResult,
  TtsProvider,
  TtsResult,
  UploadedFileLike,
  VectorMatch,
  VectorQuery,
  VectorRecord,
  VectorStoreProvider,
} from './intelligence-providers';

/** Dimension des embeddings mock (réduite pour des tests rapides et déterministes). */
export const MOCK_EMBEDDING_DIMENSIONS = 16;

/**
 * Produit un Embedding déterministe à partir d'un texte (hash réparti sur N composantes).
 *
 * Déterministe : un même texte produit toujours le même vecteur ; des textes proches partagent
 * des composantes proches. Suffisant pour exercer le pipeline RAG en test sans modèle réel.
 */
function deterministicEmbedding(text: string): number[] {
  const vector = new Array<number>(MOCK_EMBEDDING_DIMENSIONS).fill(0);
  const normalized = text.toLowerCase();
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    vector[code % MOCK_EMBEDDING_DIMENSIONS] += ((code % 17) + 1) / 17;
  }
  return vector;
}

function dot(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length && i < b.length; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}

function magnitude(a: number[]): number {
  return Math.sqrt(dot(a, a));
}

/** Similarité cosinus normalisée dans [0, 1] (0 si l'un des vecteurs est nul). */
function cosineSimilarity(a: number[], b: number[]): number {
  const denominator = magnitude(a) * magnitude(b);
  if (denominator === 0) {
    return 0;
  }
  const cosine = dot(a, b) / denominator;
  // Repli sur [0, 1] : les embeddings mock étant positifs, le cosinus est déjà ≥ 0.
  return Math.min(1, Math.max(0, cosine));
}

/**
 * LlmProvider in-process : embeddings déterministes et génération factice (tests / MVP local).
 * Aucune dépendance réseau ; la génération récapitule simplement le contexte cloisonné fourni.
 */
@Injectable()
export class MockLlmProvider implements LlmProvider {
  async embed(texts: string[]): Promise<LlmEmbedResult> {
    return {
      vectors: texts.map((text) => deterministicEmbedding(text)),
      model: 'mock-embedding',
    };
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    if (!input.prompt?.trim()) {
      throw new BadRequestException('Prompt vide');
    }
    const context = (input.context ?? []).filter((c) => c.trim().length > 0);
    const text =
      context.length > 0
        ? `Réponse (mock) basée sur ${context.length} extrait(s) : ${context.join(' ').slice(0, 200)}`
        : `Réponse (mock) à : ${input.prompt}`;
    return { text, model: 'mock-llm' };
  }
}

/**
 * Magasin_Vectoriel in-process : stockage en mémoire + recherche par similarité cosinus, avec
 * application stricte du Cloisonnement `(tenantId, storeIds)`. Idéal pour les tests d'isolation.
 *
 * Singleton (au sein du module) afin qu'un `upsert` soit visible par un `similaritySearch`
 * ultérieur dans le même contexte de test/exécution.
 */
@Injectable()
export class MockVectorStoreProvider implements VectorStoreProvider {
  private readonly records = new Map<string, VectorRecord>();

  async upsert(records: VectorRecord[]): Promise<void> {
    for (const record of records) {
      // Copie défensive pour éviter toute mutation externe du store.
      this.records.set(record.id, { ...record, embedding: [...record.embedding] });
    }
  }

  async similaritySearch(query: VectorQuery): Promise<VectorMatch[]> {
    const allowedStores = new Set(query.storeIds);
    const matches: VectorMatch[] = [];
    for (const record of this.records.values()) {
      // Cloisonnement strict : tenant ET store doivent correspondre AVANT tout calcul.
      if (record.tenantId !== query.tenantId || !allowedStores.has(record.storeId)) {
        continue;
      }
      matches.push({
        id: record.id,
        documentId: record.documentId,
        tenantId: record.tenantId,
        storeId: record.storeId,
        chunkText: record.chunkText,
        score: cosineSimilarity(query.embedding, record.embedding),
      });
    }
    matches.sort((a, b) => b.score - a.score);
    return matches.slice(0, Math.max(0, query.topK));
  }

  /** Réinitialise le store (utilitaire de test). */
  clear(): void {
    this.records.clear();
  }
}

/** SttProvider in-process : transcription factice déterministe (tests / MVP local). */
@Injectable()
export class MockSttProvider implements SttProvider {
  async transcribe(audio: UploadedFileLike, options?: { language?: string }): Promise<SttResult> {
    if (!audio || audio.size === 0) {
      throw new BadRequestException('Audio vide');
    }
    return {
      text: 'Transcription (mock) de la requête vocale.',
      language: options?.language ?? 'fr',
    };
  }
}

/** TtsProvider in-process : synthèse factice déterministe (tests / MVP local). */
@Injectable()
export class MockTtsProvider implements TtsProvider {
  async synthesize(
    text: string,
    _options?: { language?: string; voice?: string },
  ): Promise<TtsResult> {
    if (!text?.trim()) {
      throw new BadRequestException('Texte vide');
    }
    return { audio: Buffer.from(text, 'utf-8'), mimeType: 'audio/mpeg' };
  }
}
