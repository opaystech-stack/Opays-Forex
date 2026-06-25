import { BadRequestException } from '@nestjs/common';
import {
  MockLlmProvider,
  MockSttProvider,
  MockTtsProvider,
  MockVectorStoreProvider,
  MOCK_EMBEDDING_DIMENSIONS,
} from './mock-intelligence.providers';
import { UploadedFileLike, VectorRecord } from './intelligence-providers';
import {
  isRecord,
  optionalString,
  parseVector,
  parseVectors,
  requireNumber,
  requireString,
} from './intelligence-validation';

function file(content: string): UploadedFileLike {
  const buffer = Buffer.from(content, 'utf-8');
  return { buffer, originalname: 'audio.wav', size: buffer.length };
}

function record(partial: Partial<VectorRecord> & { id: string }): VectorRecord {
  return {
    documentId: 'doc-1',
    tenantId: 'tenant-A',
    storeId: 'store-1',
    chunkText: 'texte',
    embedding: [1, 0, 0],
    ...partial,
  };
}

describe('MockLlmProvider', () => {
  const provider = new MockLlmProvider();

  it('produit un embedding déterministe de dimension fixe par texte', async () => {
    const { vectors } = await provider.embed(['robe wax', 'robe wax', 'perles']);
    expect(vectors).toHaveLength(3);
    expect(vectors[0]).toHaveLength(MOCK_EMBEDDING_DIMENSIONS);
    // Déterminisme : même entrée ⇒ même vecteur.
    expect(vectors[0]).toEqual(vectors[1]);
    // Entrées différentes ⇒ vecteurs différents.
    expect(vectors[0]).not.toEqual(vectors[2]);
  });

  it('résume le contexte cloisonné fourni lors de la génération', async () => {
    const result = await provider.generate({ prompt: 'Quel stock ?', context: ['stock: 12 robes'] });
    expect(result.text).toContain('1 extrait');
    expect(result.model).toBe('mock-llm');
  });

  it('refuse un prompt vide', async () => {
    await expect(provider.generate({ prompt: '   ' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('MockVectorStoreProvider', () => {
  let store: MockVectorStoreProvider;

  beforeEach(() => {
    store = new MockVectorStoreProvider();
  });

  it('restreint strictement la recherche au tenant et aux boutiques autorisées', async () => {
    await store.upsert([
      record({ id: 'a', tenantId: 'tenant-A', storeId: 'store-1' }),
      record({ id: 'b', tenantId: 'tenant-A', storeId: 'store-2' }),
      record({ id: 'c', tenantId: 'tenant-B', storeId: 'store-1' }),
    ]);

    const matches = await store.similaritySearch({
      tenantId: 'tenant-A',
      storeIds: ['store-1'],
      embedding: [1, 0, 0],
      topK: 10,
    });

    expect(matches.map((m) => m.id)).toEqual(['a']);
  });

  it('trie par score décroissant et respecte topK', async () => {
    await store.upsert([
      record({ id: 'near', embedding: [1, 0, 0] }),
      record({ id: 'far', embedding: [0, 1, 0] }),
    ]);

    const matches = await store.similaritySearch({
      tenantId: 'tenant-A',
      storeIds: ['store-1'],
      embedding: [1, 0, 0],
      topK: 1,
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe('near');
    expect(matches[0].score).toBeGreaterThan(0);
    expect(matches[0].score).toBeLessThanOrEqual(1);
  });

  it("ne fuit pas l'embedding interne via une mutation externe", async () => {
    const rec = record({ id: 'a', embedding: [1, 0, 0] });
    await store.upsert([rec]);
    rec.embedding[0] = 999; // mutation après upsert
    const matches = await store.similaritySearch({
      tenantId: 'tenant-A',
      storeIds: ['store-1'],
      embedding: [1, 0, 0],
      topK: 1,
    });
    expect(matches[0].score).toBeCloseTo(1, 5);
  });
});

describe('MockSttProvider / MockTtsProvider', () => {
  it('transcrit un audio non vide et refuse un audio vide', async () => {
    const stt = new MockSttProvider();
    const result = await stt.transcribe(file('son'), { language: 'fr' });
    expect(result.text).toContain('mock');
    expect(result.language).toBe('fr');
    await expect(
      stt.transcribe({ buffer: Buffer.alloc(0), originalname: 'x', size: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('synthétise un texte non vide et refuse un texte vide', async () => {
    const tts = new MockTtsProvider();
    const result = await tts.synthesize('Bonjour');
    expect(result.audio.length).toBeGreaterThan(0);
    expect(result.mimeType).toBe('audio/mpeg');
    await expect(tts.synthesize('  ')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('helpers de validation des charges IA', () => {
  it('isRecord distingue les objets indexables', () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
  });

  it('requireString / optionalString valident les types', () => {
    expect(requireString({ a: 'x' }, 'a', 'ctx')).toBe('x');
    expect(() => requireString({ a: 1 }, 'a', 'ctx')).toThrow();
    expect(optionalString({}, 'a', 'ctx')).toBeUndefined();
    expect(() => optionalString({ a: 1 }, 'a', 'ctx')).toThrow();
  });

  it('requireNumber rejette les valeurs non finies', () => {
    expect(requireNumber({ n: 3.5 }, 'n', 'ctx')).toBe(3.5);
    expect(() => requireNumber({ n: Number.NaN }, 'n', 'ctx')).toThrow();
    expect(() => requireNumber({ n: 'x' }, 'n', 'ctx')).toThrow();
  });

  it('parseVector / parseVectors valident la forme des embeddings', () => {
    expect(parseVector([0.1, 0.2], 'ctx')).toEqual([0.1, 0.2]);
    expect(() => parseVector([], 'ctx')).toThrow();
    expect(() => parseVector(['x'], 'ctx')).toThrow();
    expect(parseVectors([[0.1], [0.2]], 'ctx')).toEqual([[0.1], [0.2]]);
    expect(() => parseVectors('nope', 'ctx')).toThrow();
  });
});
