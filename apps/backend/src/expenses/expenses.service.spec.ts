import { AiScope } from '../rag/ai-scope';
import type { AuditEntryInput } from '../rag/audit-log.service';
import type { AuditLogEntity } from '../rag/entities/audit-log.entity';
import { ExpenseEntity } from './expense.entity';
import {
  ExpensesService,
  MAX_EXPENSE_AMOUNT_MINOR,
  MAX_EXPENSE_DESCRIPTION_LENGTH,
} from './expenses.service';

/**
 * Dépôt en mémoire reproduisant le sous-contrat TypeORM utilisé par `ExpensesService`
 * (`findOne`, `find`, `create`, `save`). Permet de tester la logique de réception et de lecture
 * cloisonnée sans base de données.
 */
class InMemoryExpenseRepo {
  readonly store: ExpenseEntity[] = [];

  create(obj: Partial<ExpenseEntity>): ExpenseEntity {
    return { ...obj } as ExpenseEntity;
  }

  async save(entity: ExpenseEntity): Promise<ExpenseEntity> {
    const persisted: ExpenseEntity = {
      ...entity,
      createdAt: entity.createdAt ?? new Date(),
    } as ExpenseEntity;
    this.store.push(persisted);
    return persisted;
  }

  async findOne(opts: {
    where: { id: string; tenantId: string; storeId?: { _value?: string[] } & any };
  }): Promise<ExpenseEntity | null> {
    const { id, tenantId, storeId } = opts.where;
    const storeIds: string[] | null = storeId
      ? storeId?._value ?? storeId?.value ?? []
      : null;
    return (
      this.store.find(
        (e) =>
          e.id === id &&
          e.tenantId === tenantId &&
          (storeIds === null || storeIds.includes(e.storeId)),
      ) ?? null
    );
  }

  async find(opts: {
    where: { tenantId: string; storeId: { _value?: string[] } & any };
  }): Promise<ExpenseEntity[]> {
    // `In([...])` de TypeORM est simulé : on extrait les valeurs ciblées.
    const { tenantId, storeId } = opts.where;
    const storeIds: string[] = storeId?._value ?? storeId?.value ?? [];
    return this.store.filter(
      (e) => e.tenantId === tenantId && storeIds.includes(e.storeId),
    );
  }
}

/**
 * `AuditLogService` factice append-only : capture les entrées consignées et assigne un
 * horodatage serveur, comme le service réel. Aucune méthode de mutation.
 */
class InMemoryAudit {
  readonly entries: AuditLogEntity[] = [];

  async append(entry: AuditEntryInput): Promise<AuditLogEntity> {
    const record = {
      id: `audit-${this.entries.length + 1}`,
      ...entry,
      scope: entry.scope ?? null,
      targetId: entry.targetId ?? null,
      at: new Date(),
    } as AuditLogEntity;
    this.entries.push(record);
    return record;
  }
}

function makeScope(overrides: Partial<AiScope> = {}): AiScope {
  return {
    tenantId: 't1',
    role: 'CAISSIER' as AiScope['role'],
    activeStoreId: 's1',
    allowedStoreIds: ['s1'],
    consolidated: false,
    ...overrides,
  };
}

const validData = {
  storeId: 's1',
  amountMinor: 500,
  currency: 'USD',
  category: 'transport',
  description: 'Taxi marché',
};

describe('ExpensesService — réception /sync/push (R1.3, R1.4)', () => {
  let repo: InMemoryExpenseRepo;
  let service: ExpensesService;

  beforeEach(() => {
    repo = new InMemoryExpenseRepo();
    service = new ExpensesService(repo as never, new InMemoryAudit() as never);
  });

  it('persiste une Depense valide et impose le tenantId du token', async () => {
    const res = await service.applyFromSync('t1', { id: 'e1', data: validData });
    expect(res).toEqual({ id: 'e1', entity: 'expense', status: 'applied' });
    expect(repo.store).toHaveLength(1);
    expect(repo.store[0].tenantId).toBe('t1');
    expect(repo.store[0].storeId).toBe('s1');
    expect(repo.store[0].amountMinor).toBe(500);
  });

  it('ignore le tenantId du corps client (cloisonnement : tenant imposé par le token)', async () => {
    await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, tenantId: 'AUTRE_TENANT' },
    });
    expect(repo.store[0].tenantId).toBe('t1');
  });

  it('est idempotent : un id déjà présent est ignoré (conserver une seule fois)', async () => {
    await service.applyFromSync('t1', { id: 'e1', data: validData });
    const second = await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, amountMinor: 999 },
    });
    expect(second.status).toBe('skipped');
    expect(repo.store).toHaveLength(1);
    expect(repo.store[0].amountMinor).toBe(500);
  });

  it('rejette une Depense sans store_id', async () => {
    const res = await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, storeId: undefined },
    });
    expect(res.status).toBe('rejected');
    expect(repo.store).toHaveLength(0);
  });

  it('rejette un montant non entier, nul ou négatif', async () => {
    for (const amountMinor of [0, -5, 12.5, undefined, null, '500']) {
      const res = await service.applyFromSync('t1', {
        id: `e-${String(amountMinor)}`,
        data: { ...validData, amountMinor },
      });
      expect(res.status).toBe('rejected');
    }
    expect(repo.store).toHaveLength(0);
  });

  it('rejette un montant au-delà du maximum autorisé', async () => {
    const res = await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, amountMinor: MAX_EXPENSE_AMOUNT_MINOR + 1 },
    });
    expect(res.status).toBe('rejected');
  });

  it('accepte le montant exactement égal au maximum', async () => {
    const res = await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, amountMinor: MAX_EXPENSE_AMOUNT_MINOR },
    });
    expect(res.status).toBe('applied');
    expect(repo.store[0].amountMinor).toBe(MAX_EXPENSE_AMOUNT_MINOR);
  });

  it('rejette une devise hors { USD, CDF }', async () => {
    const res = await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, currency: 'EUR' },
    });
    expect(res.status).toBe('rejected');
  });

  it('rejette une catégorie hors ensemble fermé', async () => {
    const res = await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, category: 'voyage' },
    });
    expect(res.status).toBe('rejected');
  });

  it('tronque la description à 280 caractères', async () => {
    await service.applyFromSync('t1', {
      id: 'e1',
      data: { ...validData, description: 'x'.repeat(400) },
    });
    expect(repo.store[0].description).toHaveLength(MAX_EXPENSE_DESCRIPTION_LENGTH);
  });
});

describe('ExpensesService — lecture cloisonnée (R1.6)', () => {
  let repo: InMemoryExpenseRepo;
  let service: ExpensesService;

  beforeEach(async () => {
    repo = new InMemoryExpenseRepo();
    service = new ExpensesService(repo as never, new InMemoryAudit() as never);
    // Jeu multi-tenant / multi-boutique.
    await service.applyFromSync('t1', { id: 'a', data: { ...validData, storeId: 's1' } });
    await service.applyFromSync('t1', { id: 'b', data: { ...validData, storeId: 's2' } });
    await service.applyFromSync('t2', { id: 'c', data: { ...validData, storeId: 's1' } });
  });

  it('ne retourne que les Depense du tenant ET de la Boutique_Active', async () => {
    const rows = await service.list(makeScope({ tenantId: 't1', activeStoreId: 's1' }));
    expect(rows.map((r) => r.id)).toEqual(['a']);
  });

  it('exclut les Depense d’un autre tenant même pour le même store_id', async () => {
    const rows = await service.list(makeScope({ tenantId: 't2', activeStoreId: 's1' }));
    expect(rows.map((r) => r.id)).toEqual(['c']);
  });

  it('consolidé (Patron) : retourne toutes les Boutiques autorisées du tenant', async () => {
    const rows = await service.list(
      makeScope({
        tenantId: 't1',
        role: 'PROPRIETAIRE' as AiScope['role'],
        activeStoreId: 's1',
        allowedStoreIds: ['s1', 's2'],
        consolidated: true,
      }),
    );
    expect(rows.map((r) => r.id).sort()).toEqual(['a', 'b']);
  });
});

describe('ExpensesService — validation par le Comptable (R8.3, EXPENSE_VALIDATED)', () => {
  let repo: InMemoryExpenseRepo;
  let audit: InMemoryAudit;
  let service: ExpensesService;

  beforeEach(async () => {
    repo = new InMemoryExpenseRepo();
    audit = new InMemoryAudit();
    service = new ExpensesService(repo as never, audit as never);
    await service.applyFromSync('t1', { id: 'a', data: { ...validData, storeId: 's1' } });
    await service.applyFromSync('t2', { id: 'c', data: { ...validData, storeId: 's1' } });
  });

  it('journalise { actorId, action, targetId, at } dans le Journal_Audit immuable', async () => {
    const scope = makeScope({
      tenantId: 't1',
      role: 'COMPTABLE' as AiScope['role'],
      activeStoreId: 's1',
    });
    const entry = await service.validate(scope, 'comptable-1', 'a');

    expect(audit.entries).toHaveLength(1);
    expect(entry.action).toBe('EXPENSE_VALIDATED');
    expect(entry.actorId).toBe('comptable-1');
    expect(entry.targetId).toBe('a');
    expect(entry.tenantId).toBe('t1');
    expect(entry.at).toBeInstanceOf(Date);
  });

  it('refuse (NotFound) une Depense hors périmètre de Cloisonnement et ne journalise rien', async () => {
    const scope = makeScope({
      tenantId: 't1',
      role: 'COMPTABLE' as AiScope['role'],
      activeStoreId: 's1',
    });
    // 'c' appartient à t2 : invisible pour le Comptable du tenant t1.
    await expect(service.validate(scope, 'comptable-1', 'c')).rejects.toThrow();
    expect(audit.entries).toHaveLength(0);
  });

  it('refuse (NotFound) un identifiant de Depense inexistant sans journaliser', async () => {
    const scope = makeScope({
      tenantId: 't1',
      role: 'COMPTABLE' as AiScope['role'],
      activeStoreId: 's1',
    });
    await expect(service.validate(scope, 'comptable-1', 'zzz')).rejects.toThrow();
    expect(audit.entries).toHaveLength(0);
  });
});
