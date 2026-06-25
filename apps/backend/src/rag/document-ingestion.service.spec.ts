import fc from 'fast-check';

import { Role } from '../common/auth/roles.enum';
import {
  LlmProvider,
  VectorRecord,
  VectorStoreProvider,
  VectorQuery,
  VectorMatch,
  UploadedFileLike,
} from '../ai/intelligence-providers';
import { MockLlmProvider } from '../ai/mock-intelligence.providers';
import { AiScope } from './ai-scope';
import { AuditLogService } from './audit-log.service';
import { DefaultPromptSanitizer } from './prompt-sanitizer';
import {
  RagQuotaExceededException,
  RagQuotaService,
} from './rag-quota.service';
import { DocumentEntity } from './entities/document.entity';
import { RagUsageEntity } from './entities/rag-usage.entity';
import {
  DocumentIngestionService,
  UnsupportedDocumentFormatException,
  chunkText,
} from './document-ingestion.service';

/**
 * Dépôt `DocumentEntity` in-memory (création + sauvegarde + recherche cloisonnée).
 */
function makeDocRepo() {
  const rows: DocumentEntity[] = [];
  return {
    rows,
    create: (data: Partial<DocumentEntity>) =>
      ({ ...data, createdAt: new Date() } as DocumentEntity),
    save: async (e: DocumentEntity) => {
      rows.push(e);
      return e;
    },
    find: async ({ where }: { where: { tenantId: string; storeId: string } }) =>
      rows.filter(
        (r) => r.tenantId === where.tenantId && r.storeId === where.storeId,
      ),
  };
}

/**
 * Dépôt `RagUsageEntity` in-memory partagé entre `RagQuotaService` et le service d'ingestion.
 */
function makeUsageRepo(initial?: Record<string, number>) {
  const map = new Map<string, RagUsageEntity>();
  if (initial) {
    for (const [tenantId, usedBytes] of Object.entries(initial)) {
      map.set(tenantId, { tenantId, usedBytes });
    }
  }
  return {
    map,
    findOne: async ({ where }: { where: { tenantId: string } }) =>
      map.get(where.tenantId) ?? null,
    create: (data: Partial<RagUsageEntity>) => ({ ...data } as RagUsageEntity),
    save: async (e: RagUsageEntity) => {
      map.set(e.tenantId, e);
      return e;
    },
  };
}

/** Dépôt d'audit in-memory (capture les entrées append-only). */
function makeAuditRepo() {
  const rows: Array<Record<string, unknown>> = [];
  return {
    rows,
    create: (data: Record<string, unknown>) => ({ ...data }),
    save: async (e: Record<string, unknown>) => {
      rows.push(e);
      return e;
    },
  };
}

/** Magasin_Vectoriel capturant tous les Embeddings upsertés (inspection des propriétés). */
class CapturingVectorStore implements VectorStoreProvider {
  readonly upserts: VectorRecord[] = [];

  async upsert(records: VectorRecord[]): Promise<void> {
    for (const r of records) {
      this.upserts.push({ ...r, embedding: [...r.embedding] });
    }
  }

  async similaritySearch(_query: VectorQuery): Promise<VectorMatch[]> {
    return [];
  }
}

interface Harness {
  service: DocumentIngestionService;
  docRepo: ReturnType<typeof makeDocRepo>;
  usageRepo: ReturnType<typeof makeUsageRepo>;
  auditRepo: ReturnType<typeof makeAuditRepo>;
  vectorStore: CapturingVectorStore;
  llm: LlmProvider;
}

function makeHarness(initialUsage?: Record<string, number>): Harness {
  const docRepo = makeDocRepo();
  const usageRepo = makeUsageRepo(initialUsage);
  const auditRepo = makeAuditRepo();
  const vectorStore = new CapturingVectorStore();
  const llm = new MockLlmProvider();
  const quota = new RagQuotaService(usageRepo as any);
  const audit = new AuditLogService(auditRepo as any);
  const sanitizer = new DefaultPromptSanitizer();
  const service = new DocumentIngestionService(
    docRepo as any,
    usageRepo as any,
    quota,
    llm,
    vectorStore,
    sanitizer,
    audit,
  );
  return { service, docRepo, usageRepo, auditRepo, vectorStore, llm };
}

function makeScope(
  tenantId = 'tenant-1',
  activeStoreId = 'store-1',
  role: Role = Role.PROPRIETAIRE,
): AiScope {
  return {
    tenantId,
    role,
    activeStoreId,
    allowedStoreIds: [activeStoreId],
    consolidated: false,
  };
}

function makeFile(
  content: string,
  originalname: string,
  size?: number,
): UploadedFileLike {
  const buffer = Buffer.from(content, 'utf-8');
  return { buffer, originalname, size: size ?? buffer.length };
}

describe('DocumentIngestionService', () => {
  describe('ingest — exemples', () => {
    it('indexe un PDF : statut INDEXED, usage mis à jour, document et embeddings cloisonnés, audit DOC_IMPORT', async () => {
      const h = makeHarness();
      const scope = makeScope('tenant-A', 'store-X');
      const result = await h.service.ingest(
        scope,
        makeFile('Contenu de la politique commerciale.', 'politique.pdf'),
        { source: 'RAG_IMPORT', planCode: 'ENTERPRISE', actorId: 'user-1' },
      );

      expect(result.status).toBe('INDEXED');
      expect(result.usage.usedBytes).toBeGreaterThan(0);
      expect(result.usage.quotaBytes).toBeNull(); // Enterprise illimité

      // Document persisté avec cloisonnement.
      expect(h.docRepo.rows).toHaveLength(1);
      expect(h.docRepo.rows[0].tenantId).toBe('tenant-A');
      expect(h.docRepo.rows[0].storeId).toBe('store-X');
      expect(h.docRepo.rows[0].mimeType).toBe('application/pdf');

      // Embeddings cloisonnés.
      expect(h.vectorStore.upserts.length).toBeGreaterThan(0);
      for (const rec of h.vectorStore.upserts) {
        expect(rec.tenantId).toBe('tenant-A');
        expect(rec.storeId).toBe('store-X');
        expect(rec.documentId).toBe(result.documentId);
      }

      // Audit immuable de l'import.
      expect(h.auditRepo.rows).toHaveLength(1);
      expect(h.auditRepo.rows[0]).toMatchObject({
        action: 'DOC_IMPORT',
        tenantId: 'tenant-A',
        actorId: 'user-1',
        targetId: result.documentId,
      });
    });

    it('rejette un format non pris en charge avec un message FR listant les formats', async () => {
      const h = makeHarness();
      const scope = makeScope();
      await expect(
        h.service.ingest(scope, makeFile('texte', 'notes.txt'), {
          source: 'RAG_IMPORT',
          planCode: 'ENTERPRISE',
          actorId: 'user-1',
          mimeType: 'text/plain',
        }),
      ).rejects.toBeInstanceOf(UnsupportedDocumentFormatException);

      try {
        await h.service.ingest(scope, makeFile('texte', 'notes.txt'), {
          source: 'RAG_IMPORT',
          planCode: 'ENTERPRISE',
          actorId: 'user-1',
          mimeType: 'text/plain',
        });
        fail('aurait dû lever');
      } catch (e) {
        const ex = e as UnsupportedDocumentFormatException;
        expect((ex.getResponse() as any).message).toMatch(/Formats accept/i);
        expect((ex.getResponse() as any).message).toMatch(/PDF, PNG, JPEG/);
      }
      // Aucune écriture sur rejet de format.
      expect(h.docRepo.rows).toHaveLength(0);
      expect(h.vectorStore.upserts).toHaveLength(0);
    });

    it('refuse l\u2019import sur un plan Gratuit (RAG indisponible)', async () => {
      const h = makeHarness();
      const scope = makeScope();
      await expect(
        h.service.ingest(scope, makeFile('contenu', 'doc.pdf'), {
          source: 'RAG_IMPORT',
          planCode: 'FREE',
          actorId: 'user-1',
        }),
      ).rejects.toBeInstanceOf(RagQuotaExceededException);
      expect(h.docRepo.rows).toHaveLength(0);
      expect(h.vectorStore.upserts).toHaveLength(0);
    });

    it('un document vide produit zéro embedding mais reste INDEXED', async () => {
      const h = makeHarness();
      const scope = makeScope();
      const result = await h.service.ingest(
        scope,
        makeFile('   ', 'vide.png', 10),
        { source: 'ONBOARDING', planCode: 'ENTERPRISE', actorId: 'user-1' },
      );
      expect(result.status).toBe('INDEXED');
      expect(h.vectorStore.upserts).toHaveLength(0);
      expect(h.docRepo.rows).toHaveLength(1);
    });

    it('listDocuments ne retourne que les documents du périmètre cloisonné', async () => {
      const h = makeHarness();
      const scopeA = makeScope('tenant-A', 'store-X');
      const scopeB = makeScope('tenant-B', 'store-Y');
      await h.service.ingest(scopeA, makeFile('a', 'a.pdf'), {
        source: 'RAG_IMPORT',
        planCode: 'ENTERPRISE',
        actorId: 'u',
      });
      await h.service.ingest(scopeB, makeFile('b', 'b.pdf'), {
        source: 'RAG_IMPORT',
        planCode: 'ENTERPRISE',
        actorId: 'u',
      });
      const listA = await h.service.listDocuments(scopeA);
      expect(listA).toHaveLength(1);
      expect(listA[0].filename).toBe('a.pdf');
    });

    it('chunkText est déterministe et applique taille + chevauchement', () => {
      const text = 'x'.repeat(2500);
      const a = chunkText(text);
      const b = chunkText(text);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(1);
      expect(a[0].length).toBe(1000);
    });
  });

  /**
   * Feature: intelligent-stock-rag-ocr, Property 1: Étiquetage tenant/store de tous les embeddings.
   * Pour tout Document_Entreprise ingéré (de toute taille et tout contenu), chaque Embedding stocké
   * dans le Magasin_Vectoriel porte EXACTEMENT le tenant_id et le store_id du document source, sans
   * exception.
   *
   * Validates: Requirements 1.3, 1.6
   */
  it('Property 1: chaque embedding porte exactement le tenant_id + store_id du document source', async () => {
    const supportedNames = ['doc.pdf', 'logo.png', 'photo.jpeg', 'photo.jpg'];
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 64 }),
        fc.string({ minLength: 1, maxLength: 64 }),
        fc.string({ maxLength: 4000 }),
        fc.constantFrom(...supportedNames),
        async (tenantId, storeId, content, filename) => {
          const h = makeHarness();
          const scope = makeScope(tenantId, storeId);
          const result = await h.service.ingest(
            scope,
            makeFile(content, filename),
            { source: 'RAG_IMPORT', planCode: 'ENTERPRISE', actorId: 'actor' },
          );

          // Invariant central : aucun embedding hors du cloisonnement du document source.
          for (const rec of h.vectorStore.upserts) {
            expect(rec.tenantId).toBe(tenantId);
            expect(rec.storeId).toBe(storeId);
            expect(rec.documentId).toBe(result.documentId);
          }
          // Le document source lui-même est étiqueté de façon cohérente.
          expect(h.docRepo.rows[0].tenantId).toBe(tenantId);
          expect(h.docRepo.rows[0].storeId).toBe(storeId);
        },
      ),
      { numRuns: 100 },
    );
  });

  /**
   * Feature: intelligent-stock-rag-ocr, Property 2: Acceptation des formats supportés uniquement.
   * Pour tout fichier soumis à l'ingestion, l'import est accepté si et seulement si son type est un
   * format supporté (PDF, PNG, JPEG) ; sinon il est rejeté avec un message français précisant les
   * formats acceptés.
   *
   * Validates: Requirements 1.5
   */
  it('Property 2: import accepté ssi le type MIME est PDF, PNG ou JPEG', async () => {
    const mimeArb = fc.constantFrom(
      // Supportés
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg', // normalisé en image/jpeg
      'image/JPEG', // casse
      // Non supportés
      'text/plain',
      'application/msword',
      'image/gif',
      'application/zip',
      'video/mp4',
      'application/octet-stream',
      '',
    );

    await fc.assert(
      fc.asyncProperty(mimeArb, async (mimeType) => {
        const h = makeHarness();
        const scope = makeScope();
        // Nom de fichier SANS extension reconnue : l'acceptation dépend uniquement du type MIME.
        const file = makeFile('facture', 'facture');

        const normalized = mimeType.trim().toLowerCase().split(';')[0];
        const effective = normalized === 'image/jpg' ? 'image/jpeg' : normalized;
        const accepted = ['application/pdf', 'image/png', 'image/jpeg'].includes(
          effective,
        );

        if (accepted) {
          const result = await h.service.ingest(scope, file, {
            source: 'RAG_IMPORT',
            planCode: 'ENTERPRISE',
            actorId: 'actor',
            mimeType,
          });
          expect(result.status).toBe('INDEXED');
        } else {
          let thrown: unknown = null;
          try {
            await h.service.ingest(scope, file, {
              source: 'RAG_IMPORT',
              planCode: 'ENTERPRISE',
              actorId: 'actor',
              mimeType,
            });
          } catch (e) {
            thrown = e;
          }
          expect(thrown).toBeInstanceOf(UnsupportedDocumentFormatException);
          expect(
            (thrown as UnsupportedDocumentFormatException).getResponse(),
          ).toMatchObject({ acceptedFormats: ['application/pdf', 'image/png', 'image/jpeg'] });
        }
      }),
      { numRuns: 100 },
    );
  });
});
