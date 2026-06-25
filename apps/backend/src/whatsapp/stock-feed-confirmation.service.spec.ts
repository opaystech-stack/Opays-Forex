import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { AuthUser, Role } from '../common/auth/roles.enum';
import { ConfirmationLinkEntity } from '../rag/entities/confirmation-link.entity';
import {
  StockFeedDraftEntity,
  StockFeedDraftItem,
} from '../rag/entities/stock-feed-draft.entity';
import {
  buildRecapMessage,
  normalizeCurrency,
  StockFeedConfirmationService,
} from './stock-feed-confirmation.service';

function actor(role: Role, tenantId = 't1'): AuthUser {
  return { sub: 'u1', tenantId, role, phone: '+243000' };
}

function makeHarness(opts?: {
  items?: StockFeedDraftItem[];
  ocrLines?: any[];
}) {
  const draft: StockFeedDraftEntity = {
    id: 'draft-1',
    tenantId: 't1',
    storeId: 's1',
    source: 'WHATSAPP',
    items: opts?.items ?? [
      { label: 'Riz', quantity: 2, unitCostMinor: 1500, currency: 'USD', productId: 'p1' },
    ],
    createdAt: new Date(),
  };
  const links = new Map<string, ConfirmationLinkEntity>();
  const drafts = new Map<string, StockFeedDraftEntity>([[draft.id, draft]]);

  const draftsRepo = {
    create: (o: any) => ({ ...o }),
    save: jest.fn(async (e: any) => {
      drafts.set(e.id, e);
      return e;
    }),
    findOne: jest.fn(async ({ where }: any) => drafts.get(where.id) ?? null),
  };
  const linksRepo = {
    create: (o: any) => ({ ...o }),
    save: jest.fn(async (e: any) => {
      links.set(e.token, e);
      return e;
    }),
    findOne: jest.fn(async ({ where }: any) => links.get(where.token) ?? null),
  };
  const movements: any[] = [];
  const stock = {
    recordMovement: jest.fn(async (tenantId: string, dto: any) => {
      movements.push({ tenantId, ...dto });
      return {};
    }),
  };
  const audit = { append: jest.fn(async () => undefined) };
  const ai = {
    ocrInvoice: jest.fn(async () => ({
      currency: 'USD',
      lines: opts?.ocrLines ?? [
        { label: 'Sucre', quantity: 3, unitPriceMinor: 800, lineTotalMinor: 2400 },
      ],
    })),
  };
  const whatsapp = { send: jest.fn(async () => ({ providerId: 'p' })) };
  const manager = {
    findOne: jest.fn(async (_e: any, { where }: any) => links.get(where.token) ?? null),
    save: jest.fn(async (e: any) => e),
  };
  const dataSource = { transaction: async (cb: any) => cb(manager) };

  const service = new StockFeedConfirmationService(
    draftsRepo as any,
    linksRepo as any,
    ai as any,
    stock as any,
    audit as any,
    whatsapp as any,
    dataSource as any,
  );
  return { service, draft, links, drafts, stock, audit, ai, whatsapp, movements, draftsRepo, linksRepo };
}

describe('StockFeedConfirmationService', () => {
  describe('createFromInbound (R14.1, R14.2, R14.3)', () => {
    it('OCR → brouillon (tenant/store) + lien unique + réponse WhatsApp', async () => {
      const h = makeHarness();
      const res = await h.service.createFromInbound({
        tenantId: 't1',
        storeId: 's1',
        senderPhone: '+243111',
        image: { buffer: Buffer.from('img'), originalname: 'f.jpg', size: 3 },
      });
      expect(res.itemCount).toBe(1);
      expect(h.draftsRepo.save).toHaveBeenCalled();
      expect(h.links.get(res.token)).toMatchObject({ tenantId: 't1', storeId: 's1', usedAt: null });
      expect(h.whatsapp.send).toHaveBeenCalledWith(
        expect.objectContaining({ to: '+243111' }),
      );
      // Le récap WhatsApp contient l'URL de confirmation avec le token.
      const body = (h.whatsapp.send as jest.Mock).mock.calls[0][0].body as string;
      expect(body).toContain(res.token);
    });
  });

  describe('confirm (R14.4, R14.5, R14.6)', () => {
    async function seedLink(h: ReturnType<typeof makeHarness>) {
      const link: ConfirmationLinkEntity = {
        token: 'tok-1',
        draftId: h.draft.id,
        tenantId: 't1',
        storeId: 's1',
        usedAt: null,
        createdAt: new Date(),
      };
      h.links.set(link.token, link);
      return link;
    }

    it('première confirmation autorisée → crée les Mouvement_Stock_IN + audit', async () => {
      const h = makeHarness();
      await seedLink(h);
      const res = await h.service.confirm('tok-1', actor(Role.MAGASINIER));
      expect(res.movements).toHaveLength(1);
      expect(h.stock.recordMovement).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({ type: 'IN', storeId: 's1', unitCostMinor: 1500 }),
      );
      expect(h.audit.append).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'STOCK_IN_CONFIRM', targetId: 'draft-1' }),
      );
    });

    it('seconde confirmation → ConflictException, aucun doublon (R14.5)', async () => {
      const h = makeHarness();
      await seedLink(h);
      await h.service.confirm('tok-1', actor(Role.PROPRIETAIRE));
      await expect(h.service.confirm('tok-1', actor(Role.PROPRIETAIRE))).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(h.stock.recordMovement).toHaveBeenCalledTimes(1);
    });

    it('rôle non autorisé → Forbidden, lien non consommé', async () => {
      const h = makeHarness();
      const link = await seedLink(h);
      await expect(h.service.confirm('tok-1', actor(Role.CAISSIER))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(link.usedAt).toBeNull();
      expect(h.stock.recordMovement).not.toHaveBeenCalled();
    });

    it('Tenant étranger → Forbidden (cloisonnement)', async () => {
      const h = makeHarness();
      await seedLink(h);
      await expect(
        h.service.confirm('tok-1', actor(Role.PROPRIETAIRE, 'tenant-OTHER')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('token inconnu → NotFound', async () => {
      const h = makeHarness();
      await expect(h.service.confirm('ghost', actor(Role.PROPRIETAIRE))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('unitCostMinor manquant → BadRequest, lien non consommé (R14.6)', async () => {
      const h = makeHarness({
        items: [{ label: 'X', quantity: 1, unitCostMinor: null, currency: 'USD', productId: 'p1' }],
      });
      const link = await seedLink(h);
      await expect(h.service.confirm('tok-1', actor(Role.PROPRIETAIRE))).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(link.usedAt).toBeNull();
      expect(h.stock.recordMovement).not.toHaveBeenCalled();
    });

    it('article sans productId → BadRequest', async () => {
      const h = makeHarness({
        items: [{ label: 'X', quantity: 1, unitCostMinor: 100, currency: 'USD', productId: null }],
      });
      await seedLink(h);
      await expect(h.service.confirm('tok-1', actor(Role.PROPRIETAIRE))).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('confirm avec résolution (R14, gap WhatsApp product-matching)', () => {
    async function seedLink(h: ReturnType<typeof makeHarness>) {
      const link: ConfirmationLinkEntity = {
        token: 'tok-1',
        draftId: h.draft.id,
        tenantId: 't1',
        storeId: 's1',
        usedAt: null,
        createdAt: new Date(),
      };
      h.links.set(link.token, link);
      return link;
    }

    it('résout un brouillon WhatsApp (productId null) par index → crée le Mouvement_Stock_IN', async () => {
      const h = makeHarness({
        items: [
          { label: 'Sucre', quantity: 3, unitCostMinor: null, currency: 'USD', productId: null },
        ],
      });
      await seedLink(h);
      const res = await h.service.confirm('tok-1', actor(Role.MAGASINIER), [
        { index: 0, productId: 'prod-42', unitCostMinor: 800 },
      ]);
      expect(res.movements).toEqual([
        { productId: 'prod-42', quantity: 3, unitCostMinor: 800 },
      ]);
      expect(h.stock.recordMovement).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({ productId: 'prod-42', type: 'IN', unitCostMinor: 800 }),
      );
    });

    it('résout par label quand index absent', async () => {
      const h = makeHarness({
        items: [
          { label: 'Farine', quantity: 5, unitCostMinor: null, currency: 'USD', productId: null },
        ],
      });
      await seedLink(h);
      const res = await h.service.confirm('tok-1', actor(Role.PROPRIETAIRE), [
        { label: 'Farine', productId: 'prod-7', unitCostMinor: 1200 },
      ]);
      expect(res.movements).toHaveLength(1);
      expect(res.movements[0]).toMatchObject({ productId: 'prod-7', unitCostMinor: 1200 });
    });

    it('résolution incomplète (productId manquant après résolution) → BadRequest, lien non consommé', async () => {
      const h = makeHarness({
        items: [
          { label: 'Sel', quantity: 2, unitCostMinor: null, currency: 'USD', productId: null },
        ],
      });
      const link = await seedLink(h);
      await expect(
        h.service.confirm('tok-1', actor(Role.PROPRIETAIRE), [{ index: 0, unitCostMinor: 500 }]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(link.usedAt).toBeNull();
      expect(h.stock.recordMovement).not.toHaveBeenCalled();
    });

    it('résolution ciblant un article inexistant → BadRequest, lien non consommé', async () => {
      const h = makeHarness({
        items: [
          { label: 'Sel', quantity: 2, unitCostMinor: 500, currency: 'USD', productId: 'p1' },
        ],
      });
      const link = await seedLink(h);
      await expect(
        h.service.confirm('tok-1', actor(Role.PROPRIETAIRE), [
          { index: 9, productId: 'p2', unitCostMinor: 100 },
        ]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(link.usedAt).toBeNull();
      expect(h.stock.recordMovement).not.toHaveBeenCalled();
    });

    it('confirmation sans payload reste valide pour un brouillon déjà résolu', async () => {
      const h = makeHarness(); // item par défaut : productId p1, unitCostMinor 1500
      await seedLink(h);
      const res = await h.service.confirm('tok-1', actor(Role.PROPRIETAIRE));
      expect(res.movements).toHaveLength(1);
    });
  });

  describe('helpers', () => {
    it('normalizeCurrency : devise supportée conservée, sinon USD', () => {
      expect(normalizeCurrency('cdf')).toBe('CDF');
      expect(normalizeCurrency('???')).toBe('USD');
      expect(normalizeCurrency(undefined)).toBe('USD');
    });

    it('buildRecapMessage : liste FR + URL de confirmation', () => {
      const msg = buildRecapMessage(
        [{ label: 'Riz', quantity: 2, unitCostMinor: 1500, currency: 'USD', productId: null }],
        'USD',
        'abc',
      );
      expect(msg).toContain('Riz');
      expect(msg).toContain('/stock-feed/confirm/abc');
    });
  });
});
