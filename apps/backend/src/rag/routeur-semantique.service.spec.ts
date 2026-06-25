import { Role } from '../common/auth/roles.enum';
import { AiScope } from './ai-scope';
import { AiAnswer } from './response-leak.guard';
import { classifyRagSource, RagSource } from './rag-source-classifier';
import { StructuredAnswer } from './rag-structured.service';
import { RagVectorService } from './rag-vector.service';
import { RagStructuredService } from './rag-structured.service';
import {
  FR_QUESTION_NON_INTERPRETEE,
  RouteurSemantique,
} from './routeur-semantique.service';

/**
 * Tests unitaires (exemples + cas limites) du `RouteurSemantique` et de son classifieur (tâche 8.1).
 *
 * Les services RAG sont remplacés par des doubles in-process qui enregistrent le scope reçu, afin
 * de vérifier que le Cloisonnement est TOUJOURS transmis (R12.2) et que la source n'est jamais
 * exposée dans la réponse (R12). La propriété de totalité (Property 16) relève de la tâche 8.2.
 */

const SCOPE: AiScope = Object.freeze({
  tenantId: 'tenant-boss-1',
  role: Role.PROPRIETAIRE,
  activeStoreId: 'store-active-1',
  allowedStoreIds: Object.freeze(['store-active-1', 'store-2']),
  consolidated: false,
});

/** Double du RAG_Vectoriel : capture le scope et rend une réponse documentaire fixe. */
class StubVectorService {
  lastScope?: AiScope;
  lastQuestion?: string;
  constructor(private readonly answer: AiAnswer) {}
  async ask(scope: AiScope, question: string): Promise<AiAnswer> {
    this.lastScope = scope;
    this.lastQuestion = question;
    return this.answer;
  }
}

/** Double du RAG_Structurel : capture le scope/acteur et rend une réponse métier fixe. */
class StubStructuredService {
  lastScope?: AiScope;
  lastQuestion?: string;
  lastActor?: string;
  constructor(private readonly answer: StructuredAnswer) {}
  async ask(
    scope: AiScope,
    question: string,
    actorId?: string,
  ): Promise<StructuredAnswer> {
    this.lastScope = scope;
    this.lastQuestion = question;
    this.lastActor = actorId;
    return this.answer;
  }
}

function buildRouteur(
  vector: StubVectorService,
  structured: StubStructuredService,
): RouteurSemantique {
  return new RouteurSemantique(
    vector as unknown as RagVectorService,
    structured as unknown as RagStructuredService,
  );
}

describe('classifyRagSource — classification de la source RAG', () => {
  it('classe une question métier (marge, ventes, dépenses) en STRUCTUREL', () => {
    expect(classifyRagSource('Quelle est ma marge nette ce mois-ci ?')).toBe(
      RagSource.STRUCTUREL,
    );
    expect(
      classifyRagSource("Combien a-t-on dépensé en électricité ce mois-ci ?"),
    ).toBe(RagSource.STRUCTUREL);
    expect(classifyRagSource('Combien de ventes aujourd’hui ?')).toBe(
      RagSource.STRUCTUREL,
    );
  });

  it('classe une question documentaire (contrat, document) en VECTORIEL', () => {
    expect(classifyRagSource('Que dit mon contrat de bail ?')).toBe(
      RagSource.VECTORIEL,
    );
    expect(
      classifyRagSource('Selon le document de politique commerciale, ...'),
    ).toBe(RagSource.VECTORIEL);
  });

  it('renvoie INDETERMINE pour une entrée vide, blanche ou non interprétable', () => {
    expect(classifyRagSource('')).toBe(RagSource.INDETERMINE);
    expect(classifyRagSource('   ')).toBe(RagSource.INDETERMINE);
    expect(classifyRagSource('azerty qwerty zzz')).toBe(RagSource.INDETERMINE);
  });

  it('reste totale pour toute entrée non-chaîne (jamais d’exception)', () => {
    expect(classifyRagSource(undefined)).toBe(RagSource.INDETERMINE);
    expect(classifyRagSource(null)).toBe(RagSource.INDETERMINE);
    expect(classifyRagSource(42)).toBe(RagSource.INDETERMINE);
    expect(classifyRagSource({})).toBe(RagSource.INDETERMINE);
  });
});

describe('RouteurSemantique.route', () => {
  const vectorAnswer: AiAnswer = {
    answer: 'Voici ce que disent vos documents.',
    sources: ['chunk-1'],
    empty: false,
  };
  const structuredAnswer: StructuredAnswer = {
    answer: 'Votre marge nette est de 12 000 CDF.',
    interpreted: true,
  };

  it('achemine une question documentaire vers le RAG_Vectoriel sous Cloisonnement', async () => {
    const vector = new StubVectorService(vectorAnswer);
    const structured = new StubStructuredService(structuredAnswer);
    const routeur = buildRouteur(vector, structured);

    const reponse = await routeur.route(SCOPE, 'Que dit mon contrat ?', 'user-1');

    expect(reponse.answer).toBe(vectorAnswer.answer);
    expect(vector.lastScope).toBe(SCOPE); // R12.2 : scope toujours transmis
    expect(structured.lastScope).toBeUndefined();
    // R12 : aucune indication de source ni de sources dans la réponse exposée.
    expect(Object.keys(reponse)).toEqual(['answer']);
  });

  it('achemine une question métier vers le RAG_Structurel avec scope et acteur', async () => {
    const vector = new StubVectorService(vectorAnswer);
    const structured = new StubStructuredService(structuredAnswer);
    const routeur = buildRouteur(vector, structured);

    const reponse = await routeur.route(
      SCOPE,
      'Quelle est ma marge nette ?',
      'user-42',
    );

    expect(reponse.answer).toBe(structuredAnswer.answer);
    expect(structured.lastScope).toBe(SCOPE); // R12.2
    expect(structured.lastActor).toBe('user-42');
    expect(vector.lastScope).toBeUndefined();
    expect(Object.keys(reponse)).toEqual(['answer']);
  });

  it('renvoie le message FR « question non interprétée » pour une source indéterminée (R12.4)', async () => {
    const vector = new StubVectorService(vectorAnswer);
    const structured = new StubStructuredService(structuredAnswer);
    const routeur = buildRouteur(vector, structured);

    const reponse = await routeur.route(SCOPE, 'azerty qwerty', 'user-1');

    expect(reponse.answer).toBe(FR_QUESTION_NON_INTERPRETEE);
    expect(vector.lastScope).toBeUndefined();
    expect(structured.lastScope).toBeUndefined();
  });

  it('reste total : une défaillance de la source est rabattue sur le message FR neutre', async () => {
    const failingVector = {
      ask: async () => {
        throw new Error('panne provider');
      },
    } as unknown as RagVectorService;
    const structured = new StubStructuredService(structuredAnswer);
    const routeur = new RouteurSemantique(failingVector, structured as unknown as RagStructuredService);

    const reponse = await routeur.route(SCOPE, 'Que dit mon contrat ?', 'user-1');

    expect(reponse.answer).toBe(FR_QUESTION_NON_INTERPRETEE);
  });
});
