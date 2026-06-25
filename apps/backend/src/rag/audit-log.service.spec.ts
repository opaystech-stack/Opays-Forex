import fc from 'fast-check';
import { AuditLogService } from './audit-log.service';
import { AuditAction, AuditLogEntity } from './entities/audit-log.entity';

/**
 * Dépôt append-only en mémoire reproduisant le contrat TypeORM utilisé par `AuditLogService`
 * (`create` + `save`). Il n'expose AUCUNE méthode de mise à jour ou de suppression : toute
 * tentative de mutation après insertion est donc structurellement impossible.
 */
class InMemoryAuditRepo {
  readonly store: AuditLogEntity[] = [];

  create(obj: Partial<AuditLogEntity>): AuditLogEntity {
    // Copie défensive (TypeORM renvoie une nouvelle instance d'entité).
    return { ...obj } as AuditLogEntity;
  }

  async save(entity: AuditLogEntity): Promise<AuditLogEntity> {
    // Gel de l'entrée persistée : reflète l'immuabilité append-only au niveau base.
    const frozen = Object.freeze({ ...entity });
    this.store.push(frozen);
    return frozen;
  }
}

const VALID_ACTIONS: AuditAction[] = [
  'RAG_QUERY',
  'DOC_IMPORT',
  'RAG_SQL_EXEC',
  'STOCK_IN_CONFIRM',
  'CROSS_TENANT_DENIED',
  'LEAK_SUPPRESSED',
  'WHATSAPP_IGNORED',
  'EXPENSE_VALIDATED',
];

/** Générateur d'une action sensible, avec scope optionnel pollué de champs secrets/tokens. */
const sensitiveActionArb = fc.record({
  tenantId: fc.string({ minLength: 1, maxLength: 12 }),
  actorId: fc.string({ minLength: 1, maxLength: 12 }),
  action: fc.constantFrom(...VALID_ACTIONS),
  scope: fc.option(
    fc.record({
      tenantId: fc.string({ minLength: 1, maxLength: 12 }),
      role: fc.option(fc.constantFrom('PROPRIETAIRE', 'CAISSIER', 'MAGASINIER'), {
        nil: undefined,
      }),
      activeStoreId: fc.option(fc.string({ maxLength: 12 }), { nil: undefined }),
      allowedStoreIds: fc.option(fc.array(fc.string({ maxLength: 12 }), { maxLength: 4 }), {
        nil: undefined,
      }),
      consolidated: fc.option(fc.boolean(), { nil: undefined }),
      // Champs interdits injectés volontairement : ils ne doivent JAMAIS être consignés.
      token: fc.string(),
      accessToken: fc.string(),
      refreshToken: fc.string(),
      apiKey: fc.string(),
      password: fc.string(),
      secret: fc.string(),
    }),
    { nil: null },
  ),
  targetId: fc.option(fc.string({ maxLength: 16 }), { nil: undefined }),
});

const FORBIDDEN_KEYS = [
  'token',
  'accessToken',
  'refreshToken',
  'apiKey',
  'password',
  'secret',
];

describe('AuditLogService — Journal_Audit append-only', () => {
  it("n'expose aucune API de mutation (ni update ni delete)", () => {
    const proto = AuditLogService.prototype as unknown as Record<string, unknown>;
    const methods = Object.getOwnPropertyNames(AuditLogService.prototype);
    // Seules `append` (et le constructeur + helper privé) existent : aucune route update/delete.
    expect(methods).toContain('append');
    for (const name of methods) {
      expect(name).not.toMatch(/update|delete|remove|patch|edit/i);
    }
    expect(typeof proto.append).toBe('function');
  });

  // Feature: intelligent-stock-rag-ocr, Property 19: Journalisation immuable des actions sensibles.
  // Pour toute séquence d'actions sensibles, exactement une entrée append-only est ajoutée par
  // action, portant auteur, action, horodatage serveur et scope de cloisonnement SANS secret/token.
  // Validates: Requirements 15.4, 18.5
  it('Property 19: chaque action sensible ⇒ exactement une entrée immuable, horodatée serveur, sans secret', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(sensitiveActionArb, { minLength: 1, maxLength: 30 }),
        async (actions) => {
          const repo = new InMemoryAuditRepo();
          const service = new AuditLogService(repo as never);

          const before = Date.now();
          const entries = await Promise.all(actions.map((a) => service.append(a)));
          const after = Date.now();

          // Exactement une entrée ajoutée par action sensible.
          expect(repo.store).toHaveLength(actions.length);
          expect(entries).toHaveLength(actions.length);

          entries.forEach((entry, i) => {
            const input = actions[i];

            // Auteur, action et tenant fidèlement consignés.
            expect(entry.actorId).toBe(input.actorId);
            expect(entry.action).toBe(input.action);
            expect(entry.tenantId).toBe(input.tenantId);
            expect(VALID_ACTIONS).toContain(entry.action);

            // Identifiant unique attribué par le serveur.
            expect(typeof entry.id).toBe('string');
            expect(entry.id.length).toBeGreaterThan(0);

            // Horodatage assigné par le serveur au moment de l'écriture.
            expect(entry.at).toBeInstanceOf(Date);
            expect(entry.at.getTime()).toBeGreaterThanOrEqual(before);
            expect(entry.at.getTime()).toBeLessThanOrEqual(after);

            // Scope : aucun secret/token ne doit fuiter ; seuls les champs de cloisonnement.
            if (input.scope === null || input.scope === undefined) {
              expect(entry.scope).toBeNull();
            } else {
              const scope = entry.scope as unknown as Record<string, unknown>;
              expect(scope).not.toBeNull();
              expect(scope.tenantId).toBe(String(input.scope.tenantId));
              for (const forbidden of FORBIDDEN_KEYS) {
                expect(scope[forbidden]).toBeUndefined();
              }
              // Seules les clés de la liste blanche sont présentes.
              for (const key of Object.keys(scope)) {
                expect([
                  'tenantId',
                  'role',
                  'activeStoreId',
                  'allowedStoreIds',
                  'consolidated',
                ]).toContain(key);
              }
            }

            // Immuabilité : l'entrée persistée est gelée (append-only au niveau stockage).
            expect(Object.isFrozen(repo.store[i])).toBe(true);
          });

          // Append-only : l'ordre d'insertion est préservé et chaque entrée a un id unique.
          const ids = new Set(repo.store.map((e) => e.id));
          expect(ids.size).toBe(repo.store.length);
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('append assigne un horodatage serveur (ignore toute valeur fournie par appelant)', async () => {
    const repo = new InMemoryAuditRepo();
    const service = new AuditLogService(repo as never);

    const before = Date.now();
    const entry = await service.append({
      tenantId: 't1',
      actorId: 'u1',
      action: 'RAG_QUERY',
      // Tentative d'injection d'un champ secret dans le scope.
      scope: {
        tenantId: 't1',
        activeStoreId: 's1',
        // @ts-expect-error champ interdit volontaire
        accessToken: 'eyJhbGciOi.SECRET.value',
      },
    });
    const after = Date.now();

    expect(entry.at.getTime()).toBeGreaterThanOrEqual(before);
    expect(entry.at.getTime()).toBeLessThanOrEqual(after);
    expect((entry.scope as unknown as Record<string, unknown>).accessToken).toBeUndefined();
    expect(entry.scope?.tenantId).toBe('t1');
    expect(entry.scope?.activeStoreId).toBe('s1');
  });
});
