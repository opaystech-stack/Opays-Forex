import { UserEntity } from '../auth/user.entity';
import { EmployeeEntity } from '../employees/employee.entity';
import { ActiveStoreSelectionEntity } from '../rag/entities/active-store-selection.entity';
import { StoreEntity } from '../stores/store.entity';
import { InboundMediaService } from './inbound-media.service';

function repoFrom<T>(rows: T[], match: (r: T, where: any) => boolean) {
  return {
    findOne: jest.fn(async ({ where }: any) => rows.find((r) => match(r, where)) ?? null),
    find: jest.fn(async ({ where }: any) => rows.filter((r) => match(r, where))),
  };
}

function makeService(opts: {
  users?: Partial<UserEntity>[];
  employees?: Partial<EmployeeEntity>[];
  stores?: Partial<StoreEntity>[];
  selections?: Partial<ActiveStoreSelectionEntity>[];
}) {
  const users = repoFrom(opts.users ?? [], (r: any, w) => r.phone === w.phone);
  const employees = repoFrom(
    opts.employees ?? [],
    (r: any, w) => r.phone === w.phone && (w.active === undefined || r.active === w.active),
  );
  const stores = repoFrom(opts.stores ?? [], (r: any, w) => r.tenantId === w.tenantId);
  const selections = repoFrom(
    opts.selections ?? [],
    (r: any, w) => r.tenantId === w.tenantId && r.userId === w.userId,
  );
  const downloader = { download: jest.fn(async () => ({ buffer: Buffer.from('x'), originalname: 'x.jpg', size: 1 })) };
  const service = new InboundMediaService(
    users as any,
    employees as any,
    stores as any,
    selections as any,
    downloader as any,
  );
  return { service, downloader };
}

describe('InboundMediaService — identification expéditeur (R13.4/R13.5)', () => {
  it('identifie un utilisateur via son numéro + Boutique_Active persistée', async () => {
    const { service } = makeService({
      users: [{ id: 'u1', tenantId: 't1', phone: '+243111' }],
      stores: [{ id: 's1', tenantId: 't1' }, { id: 's2', tenantId: 't1' }],
      selections: [{ tenantId: 't1', userId: 'u1', activeStoreId: 's2' }],
    });
    await expect(service.identifySender('+243111')).resolves.toEqual({
      tenantId: 't1',
      userId: 'u1',
      storeId: 's2',
    });
  });

  it('utilise la première Boutique du Tenant si aucune sélection persistée', async () => {
    const { service } = makeService({
      users: [{ id: 'u1', tenantId: 't1', phone: '+243111' }],
      stores: [{ id: 'sB', tenantId: 't1' }, { id: 'sA', tenantId: 't1' }],
    });
    const res = await service.identifySender('+243111');
    expect(res?.storeId).toBe('sA'); // tri déterministe par id
  });

  it('identifie un employé actif rattaché à une Boutique', async () => {
    const { service } = makeService({
      employees: [{ id: 'e1', tenantId: 't2', phone: '+243222', storeId: 'sx', active: true }],
      stores: [{ id: 'sx', tenantId: 't2' }],
    });
    await expect(service.identifySender('+243222')).resolves.toEqual({
      tenantId: 't2',
      userId: 'e1',
      storeId: 'sx',
    });
  });

  it('expéditeur inconnu ⇒ null (R13.5)', async () => {
    const { service } = makeService({ users: [], employees: [] });
    await expect(service.identifySender('+243999')).resolves.toBeNull();
  });

  it('utilisateur connu mais Tenant sans Boutique ⇒ null', async () => {
    const { service } = makeService({
      users: [{ id: 'u1', tenantId: 't1', phone: '+243111' }],
      stores: [],
    });
    await expect(service.identifySender('+243111')).resolves.toBeNull();
  });

  it('télécharge l\u2019image via l\u2019abstraction (R13.2)', async () => {
    const { service, downloader } = makeService({});
    await service.downloadImage({ url: 'https://m/x.jpg', mimeType: 'image/jpeg' });
    expect(downloader.download).toHaveBeenCalled();
  });
});
