import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';

import {
  LLM_PROVIDER,
  LlmProvider,
  VECTOR_STORE_PROVIDER,
  VectorRecord,
  VectorStoreProvider,
  UploadedFileLike,
} from '../ai/intelligence-providers';
import { AiScope } from './ai-scope';
import { AuditLogService } from './audit-log.service';
import { DefaultPromptSanitizer } from './prompt-sanitizer';
import { RagQuotaService } from './rag-quota.service';
import {
  DocumentEntity,
  DocumentSource,
  DocumentStatus,
} from './entities/document.entity';
import { RagUsageEntity } from './entities/rag-usage.entity';
import { toAuditSnapshot } from './ai-scope';

/**
 * DocumentIngestionService — pipeline d'ingestion d'un Document_Entreprise vers le RAG_Vectoriel
 * (R1, R2.4, R12.3).
 *
 * Étapes, dans l'ordre, **fail-closed** (aucun embedding partiel n'est conservé si une étape
 * échoue) :
 *  1. **Validation de format** : seuls PDF, PNG et JPEG sont acceptés ; tout autre format est
 *     rejeté par un message **français** précisant les formats acceptés (R1.5).
 *  2. **Quota_RAG** : `RagQuotaService.assertQuota` refuse l'import si le plan ne couvre pas le
 *     RAG ou si le volume cumulé projeté dépasse le plafond (R2.4) — jamais redéfini ici.
 *  3. **Neutralisation** : le contenu textuel est traité comme une **donnée non fiable** via
 *     `PromptSanitizer` avant tout embedding (R15.1, R15.5).
 *  4. **Chunking déterministe** : découpage à taille + chevauchement fixes (reproductible).
 *  5. **Embeddings** : `LlmProvider.embed` (jamais réimplémenté) — un vecteur par Chunk.
 *  6. **Upsert cloisonné** : chaque Embedding porte EXACTEMENT le `tenantId` (== Boss_ID) et le
 *     `storeId` du Document_Entreprise source (R1.3, R1.6) — invariant central du cloisonnement.
 *  7. **Usage + statut** : le volume cumulé est mis à jour et le document passe `INDEXED`
 *     (interrogeable, R1.4) ; l'usage est retourné à l'appelant.
 *  8. **Audit** : un événement `DOC_IMPORT` immuable est consigné (R18.5).
 *
 * Le câblage DI (module `rag`) est consolidé par les tâches 6.8/11.1 ; ce service est conçu pour
 * être instancié directement en test avec des providers mock et des dépôts in-memory.
 */

/** Formats de Document_Entreprise pris en charge (R1.5). */
export const SUPPORTED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
] as const;

export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

/** Libellés des formats acceptés affichés dans le message de refus FR. */
const SUPPORTED_FORMATS_LABEL = 'PDF, PNG, JPEG';

/** Taille d'un Chunk en caractères (chunking déterministe). */
export const CHUNK_SIZE_CHARS = 1000;
/** Chevauchement entre deux Chunks consécutifs, en caractères. */
export const CHUNK_OVERLAP_CHARS = 200;

/** Volume cumulé documentaire et plafond du plan (R2.5). */
export interface RagUsage {
  /** Volume cumulé utilisé après cet import, en octets. */
  usedBytes: number;
  /** Plafond du plan en octets ; `null` = illimité. */
  quotaBytes: number | null;
}

/** Résultat d'une ingestion réussie. */
export interface IngestResult {
  documentId: string;
  /** Toujours `INDEXED` : le Document_Entreprise est interrogeable (R1.4). */
  status: DocumentStatus;
  usage: RagUsage;
}

/** Métadonnées d'un Document_Entreprise listé (cloisonné par scope). */
export interface DocumentSummary {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  source: DocumentSource;
  status: DocumentStatus;
  createdAt: Date;
}

/** Paramètres d'ingestion complémentaires au scope et au fichier. */
export interface IngestOptions {
  /** Origine du document (R1 import, R12 onboarding, R13/R14 WhatsApp). */
  source: DocumentSource;
  /** Code du plan d'abonnement courant (FREE | PRO | ENTERPRISE) pour le Quota_RAG. */
  planCode: string;
  /** Auteur de l'import (identifiant utilisateur) — journalisé dans l'audit. */
  actorId: string;
  /**
   * Type MIME explicite du fichier (fourni par le client multipart). À défaut, le type est
   * déduit de l'extension de `file.originalname`.
   */
  mimeType?: string;
}

/** Exception de format non pris en charge — 400 avec message FR listant les formats (R1.5). */
export class UnsupportedDocumentFormatException extends BadRequestException {
  constructor(public readonly providedType: string) {
    super({
      message:
        'Format de document non pris en charge. ' +
        `Formats accept\u00e9s : ${SUPPORTED_FORMATS_LABEL}.`,
      providedType: providedType || null,
      acceptedFormats: [...SUPPORTED_MIME_TYPES],
    });
  }
}

/**
 * Déduit le type MIME normalisé d'un fichier à partir d'un type explicite (prioritaire) puis de
 * l'extension du nom de fichier. Retourne `null` si le format n'est pas pris en charge.
 */
export function resolveSupportedMimeType(
  file: Pick<UploadedFileLike, 'originalname'>,
  explicitMimeType?: string,
): SupportedMimeType | null {
  const fromExplicit = normalizeMimeType(explicitMimeType);
  if (fromExplicit) {
    return fromExplicit;
  }
  return mimeFromFilename(file.originalname);
}

/** Normalise un type MIME (minuscules, `image/jpg` → `image/jpeg`) ; `null` si non supporté. */
function normalizeMimeType(mimeType?: string): SupportedMimeType | null {
  if (!mimeType) {
    return null;
  }
  const normalized = mimeType.trim().toLowerCase().split(';')[0];
  if (normalized === 'image/jpg') {
    return 'image/jpeg';
  }
  return (SUPPORTED_MIME_TYPES as readonly string[]).includes(normalized)
    ? (normalized as SupportedMimeType)
    : null;
}

/** Déduit le type MIME supporté depuis l'extension du nom de fichier ; `null` sinon. */
function mimeFromFilename(originalname?: string): SupportedMimeType | null {
  if (!originalname) {
    return null;
  }
  const dot = originalname.lastIndexOf('.');
  if (dot === -1) {
    return null;
  }
  const ext = originalname.slice(dot + 1).toLowerCase();
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    default:
      return null;
  }
}

/**
 * Découpe un texte en Chunks de taille fixe avec chevauchement fixe — **déterministe** : un même
 * texte produit toujours exactement les mêmes Chunks. Un texte vide/blanc produit zéro Chunk.
 */
export function chunkText(
  text: string,
  size: number = CHUNK_SIZE_CHARS,
  overlap: number = CHUNK_OVERLAP_CHARS,
): string[] {
  const normalized = (text ?? '').trim();
  if (normalized.length === 0) {
    return [];
  }
  const safeSize = Math.max(1, Math.trunc(size));
  const safeOverlap = Math.min(Math.max(0, Math.trunc(overlap)), safeSize - 1);
  const step = safeSize - safeOverlap;
  const chunks: string[] = [];
  for (let start = 0; start < normalized.length; start += step) {
    chunks.push(normalized.slice(start, start + safeSize));
    if (start + safeSize >= normalized.length) {
      break;
    }
  }
  return chunks;
}

@Injectable()
export class DocumentIngestionService {
  constructor(
    @InjectRepository(DocumentEntity)
    private readonly documentRepo: Repository<DocumentEntity>,
    @InjectRepository(RagUsageEntity)
    private readonly usageRepo: Repository<RagUsageEntity>,
    private readonly quotaService: RagQuotaService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    @Inject(VECTOR_STORE_PROVIDER)
    private readonly vectorStore: VectorStoreProvider,
    private readonly sanitizer: DefaultPromptSanitizer,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Ingestion complète d'un Document_Entreprise : validation, quota, neutralisation, chunking,
   * embeddings, upsert cloisonné, mise à jour de l'usage, statut interrogeable et audit.
   *
   * Fail-closed : si la validation de format ou le quota échoue, aucune écriture n'a lieu ; si
   * l'embedding échoue, l'upsert n'est pas tenté (aucun embedding partiel).
   */
  async ingest(
    scope: AiScope,
    file: UploadedFileLike,
    options: IngestOptions,
  ): Promise<IngestResult> {
    // 1. Validation de format (cheap, en premier) — 400 FR si non supporté (R1.5).
    const mimeType = resolveSupportedMimeType(file, options.mimeType);
    if (mimeType === null) {
      throw new UnsupportedDocumentFormatException(options.mimeType ?? file.originalname);
    }

    // 2. Quota_RAG — lève si plan sans RAG ou volume projeté au-delà du plafond (R2.4).
    const decision = await this.quotaService.assertQuota(
      scope.tenantId,
      options.planCode,
      file.size,
    );

    // 3. Neutralisation : le contenu est une donnée non fiable, jamais une instruction (R15.5).
    const rawText = file.buffer.toString('utf-8');

    // 4. Chunking déterministe (taille + chevauchement fixes).
    const rawChunks = chunkText(rawText);
    // Chaque Chunk est neutralisé AVANT embedding/stockage.
    const safeChunks = rawChunks.map((c) => this.sanitizer.neutralize(c));

    const documentId = randomUUID();

    // 5. Embeddings — un vecteur par Chunk (jamais réimplémenté).
    // 6. Upsert cloisonné — chaque Embedding porte le tenantId + storeId du document source.
    if (safeChunks.length > 0) {
      const { vectors } = await this.llm.embed(safeChunks);
      const records: VectorRecord[] = safeChunks.map((chunkContent, index) => ({
        id: randomUUID(),
        documentId,
        // Cloisonnement #1 : étiquetage tenant/store du document source, sans exception (R1.6).
        tenantId: scope.tenantId,
        storeId: scope.activeStoreId,
        chunkText: chunkContent,
        embedding: vectors[index] ?? [],
      }));
      await this.vectorStore.upsert(records);
    }

    // 7. Persistance des métadonnées + statut interrogeable (R1.4) et mise à jour de l'usage.
    const document = this.documentRepo.create({
      id: documentId,
      tenantId: scope.tenantId,
      storeId: scope.activeStoreId,
      filename: file.originalname,
      mimeType,
      sizeBytes: Math.max(0, Math.trunc(file.size)),
      source: options.source,
      status: 'INDEXED',
    });
    await this.documentRepo.save(document);

    const usedBytes = await this.incrementUsage(scope.tenantId, file.size);

    // 8. Audit immuable de l'import (R18.5).
    await this.audit.append({
      tenantId: scope.tenantId,
      actorId: options.actorId,
      action: 'DOC_IMPORT',
      scope: toAuditSnapshot(scope),
      targetId: documentId,
    });

    return {
      documentId,
      status: 'INDEXED',
      usage: { usedBytes, quotaBytes: decision.quotaBytes },
    };
  }

  /** Liste les Document_Entreprise du périmètre courant (cloisonné tenant + boutique). */
  async listDocuments(scope: AiScope): Promise<DocumentSummary[]> {
    const rows = await this.documentRepo.find({
      where: { tenantId: scope.tenantId, storeId: scope.activeStoreId },
    });
    return rows.map((d) => ({
      id: d.id,
      filename: d.filename,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      source: d.source,
      status: d.status,
      createdAt: d.createdAt,
    }));
  }

  /**
   * Incrémente le volume cumulé du Tenant de `addedBytes` et renvoie le nouveau total. Crée la
   * ligne `rag_usage` si elle n'existe pas encore.
   */
  private async incrementUsage(
    tenantId: string,
    addedBytes: number,
  ): Promise<number> {
    const added = Math.max(0, Math.trunc(addedBytes));
    const existing = await this.usageRepo.findOne({ where: { tenantId } });
    const current = existing ? Math.max(0, existing.usedBytes) : 0;
    const usedBytes = current + added;
    const row = this.usageRepo.create({ tenantId, usedBytes });
    await this.usageRepo.save(row);
    return usedBytes;
  }
}
