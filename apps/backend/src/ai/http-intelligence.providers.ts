import { Injectable } from '@nestjs/common';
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
import {
  isRecord,
  optionalString,
  parseVector,
  parseVectors,
  requireNumber,
  requireString,
} from './intelligence-validation';

/**
 * Base commune des providers HTTP relayant vers le microservice `services/ai`.
 *
 * - Lit l'URL de base via `AI_SERVICE_URL` (défaut local).
 * - Joint un en-tête `Authorization` UNIQUEMENT si `AI_SERVICE_TOKEN` est défini ; la valeur du
 *   token n'est JAMAIS journalisée ni incluse dans un message d'erreur (security.md).
 * - Centralise un parsing JSON robuste : toute réponse non conforme lève une erreur explicite.
 */
abstract class HttpIntelligenceBase {
  protected readonly baseUrl = process.env.AI_SERVICE_URL ?? 'http://localhost:8000';

  /** En-têtes d'authentification du service IA, jamais journalisés. */
  protected authHeaders(): Record<string, string> {
    const token = process.env.AI_SERVICE_TOKEN;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  /** Lit et valide un corps JSON objet ; lève si le statut HTTP ou la forme est invalide. */
  protected async readJsonObject(
    response: Response,
    context: string,
  ): Promise<Record<string, unknown>> {
    if (!response.ok) {
      // On n'expose que le statut, jamais d'en-tête (qui pourrait contenir un secret).
      throw new Error(`Service IA ${context} a échoué (${response.status})`);
    }
    const body: unknown = await response.json();
    if (!isRecord(body)) {
      throw new Error(`Réponse ${context} invalide : objet JSON attendu`);
    }
    return body;
  }
}

/**
 * Provider LLM relayant vers `assistant-service` (embeddings + génération).
 * Mapping snake_case ↔ camelCase et validation stricte des formes.
 */
@Injectable()
export class HttpLlmProvider extends HttpIntelligenceBase implements LlmProvider {
  async embed(texts: string[]): Promise<LlmEmbedResult> {
    const response = await fetch(`${this.baseUrl}/llm/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      body: JSON.stringify({ texts }),
    });
    const body = await this.readJsonObject(response, 'embeddings');
    return {
      vectors: parseVectors(body.vectors, 'embeddings'),
      model: optionalString(body, 'model', 'embeddings'),
    };
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    const response = await fetch(`${this.baseUrl}/llm/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      body: JSON.stringify({
        prompt: input.prompt,
        system: input.system,
        context: input.context ?? [],
        language: input.language ?? 'fr',
      }),
    });
    const body = await this.readJsonObject(response, 'génération');
    return {
      text: requireString(body, 'text', 'génération'),
      model: optionalString(body, 'model', 'génération'),
    };
  }
}

/**
 * Provider Magasin_Vectoriel HTTP (relais vers un service vectoriel de `services/ai`).
 *
 * En production, le Magasin_Vectoriel s'appuie sur PGVector ; cette implémentation HTTP couvre les
 * déploiements où la recherche vectorielle est externalisée. Le filtre de cloisonnement
 * `(tenantId, storeIds)` est toujours transmis au service.
 */
@Injectable()
export class HttpVectorStoreProvider extends HttpIntelligenceBase implements VectorStoreProvider {
  async upsert(records: VectorRecord[]): Promise<void> {
    const response = await fetch(`${this.baseUrl}/vector/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      body: JSON.stringify({
        records: records.map((record) => ({
          id: record.id,
          document_id: record.documentId,
          tenant_id: record.tenantId,
          store_id: record.storeId,
          chunk_text: record.chunkText,
          embedding: record.embedding,
        })),
      }),
    });
    if (!response.ok) {
      throw new Error(`Service IA vectoriel (upsert) a échoué (${response.status})`);
    }
  }

  async similaritySearch(query: VectorQuery): Promise<VectorMatch[]> {
    const response = await fetch(`${this.baseUrl}/vector/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      body: JSON.stringify({
        tenant_id: query.tenantId,
        store_ids: query.storeIds,
        embedding: query.embedding,
        top_k: query.topK,
      }),
    });
    const body = await this.readJsonObject(response, 'recherche vectorielle');
    const matches = body.matches;
    if (!Array.isArray(matches)) {
      throw new Error('Réponse recherche vectorielle invalide : liste « matches » attendue');
    }
    return matches.map((raw) => {
      if (!isRecord(raw)) {
        throw new Error('Réponse recherche vectorielle invalide : objet de correspondance attendu');
      }
      return {
        id: requireString(raw, 'id', 'recherche vectorielle'),
        documentId: requireString(raw, 'document_id', 'recherche vectorielle'),
        tenantId: requireString(raw, 'tenant_id', 'recherche vectorielle'),
        storeId: requireString(raw, 'store_id', 'recherche vectorielle'),
        chunkText: requireString(raw, 'chunk_text', 'recherche vectorielle'),
        score: requireNumber(raw, 'score', 'recherche vectorielle'),
      };
    });
  }
}

/** Provider STT HTTP relayant vers `voice-service` (parole → texte). */
@Injectable()
export class HttpSttProvider extends HttpIntelligenceBase implements SttProvider {
  async transcribe(audio: UploadedFileLike, options?: { language?: string }): Promise<SttResult> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audio.buffer)]), audio.originalname);
    if (options?.language) {
      form.append('language', options.language);
    }
    const response = await fetch(`${this.baseUrl}/stt/transcribe`, {
      method: 'POST',
      headers: { ...this.authHeaders() },
      body: form,
    });
    const body = await this.readJsonObject(response, 'transcription');
    return {
      text: requireString(body, 'text', 'transcription'),
      language: optionalString(body, 'language', 'transcription'),
    };
  }
}

/** Provider TTS HTTP relayant vers `voice-service` (texte → parole). */
@Injectable()
export class HttpTtsProvider extends HttpIntelligenceBase implements TtsProvider {
  async synthesize(
    text: string,
    options?: { language?: string; voice?: string },
  ): Promise<TtsResult> {
    const response = await fetch(`${this.baseUrl}/tts/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      body: JSON.stringify({ text, language: options?.language ?? 'fr', voice: options?.voice }),
    });
    if (!response.ok) {
      throw new Error(`Service IA TTS a échoué (${response.status})`);
    }
    const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new Error('Réponse TTS invalide : audio vide');
    }
    return { audio: Buffer.from(arrayBuffer), mimeType: contentType };
  }
}
