/**
 * Tests unitaires des règles de résolution de conflit de synchronisation.
 *
 * Tâche 7.2 — règles métier par type de donnée (logique pure du domaine) :
 *   - Ventes          : conserver les deux (Req. 4.6).
 *   - Stock           : dernier-écrit-gagne + alerte responsable (Req. 4.8).
 *   - Crédits         : conserver les deux + alerte responsable (Req. 4.7).
 *   - Fiches produit  : merge des champs modifiés.
 *
 * Tests d'exemples ciblés (les propriétés PBT 10/11/12 relèvent des tâches
 * optionnelles 7.7–7.9).
 */
import { describe, it, expect } from '@jest/globals';
import {
  resolveConflict,
  mergeVersionedFields,
  type Versioned,
} from './conflict';

/** Entité de test versionnée avec quelques champs métier arbitraires. */
interface Fixture extends Versioned {
  readonly id: string;
  readonly label?: string;
  readonly amountMinor?: number;
}

const local: Fixture = {
  id: 'local-1',
  label: 'local',
  amountMinor: 100,
  updatedAt: 1_000,
  version: 1,
};

const remote: Fixture = {
  id: 'remote-1',
  label: 'remote',
  amountMinor: 200,
  updatedAt: 2_000,
  version: 2,
};

describe('resolveConflict — Ventes (Req. 4.6)', () => {
  it('conserve les deux ventes distinctes, sans alerte', () => {
    const res = resolveConflict('sale', local, remote);
    expect(res.strategy).toBe('keep_both');
    expect(res.resolved).toEqual([local, remote]);
    expect(res.alert).toBeNull();
  });

  it("n'écrase aucun des deux enregistrements", () => {
    const res = resolveConflict('sale', local, remote);
    expect(res.resolved).toHaveLength(2);
    expect(res.resolved).toContain(local);
    expect(res.resolved).toContain(remote);
  });
});

describe('resolveConflict — Crédits (Req. 4.7)', () => {
  it('conserve les deux crédits et émet une alerte au responsable', () => {
    const res = resolveConflict('credit', local, remote);
    expect(res.strategy).toBe('keep_both');
    expect(res.resolved).toEqual([local, remote]);
    expect(res.alert).toEqual({ reason: 'credit_conflict', kind: 'credit' });
  });
});

describe('resolveConflict — Stock (Req. 4.8)', () => {
  it('applique dernier-écrit-gagne (variante la plus récente) + alerte', () => {
    const res = resolveConflict('stock_movement', local, remote);
    expect(res.strategy).toBe('last_write_wins');
    expect(res.resolved).toEqual([remote]); // remote.updatedAt > local.updatedAt
    expect(res.alert).toEqual({ reason: 'stock_conflict', kind: 'stock_movement' });
  });

  it('retient la variante locale si elle est la plus récente', () => {
    const newerLocal: Fixture = { ...local, updatedAt: 9_000, version: 5 };
    const res = resolveConflict('stock_movement', newerLocal, remote);
    expect(res.resolved).toEqual([newerLocal]);
  });

  it('en cas d’égalité parfaite, le backend (remote) fait autorité', () => {
    const tieLocal: Fixture = { ...local, updatedAt: 5_000, version: 3 };
    const tieRemote: Fixture = { ...remote, updatedAt: 5_000, version: 3 };
    const res = resolveConflict('stock_movement', tieLocal, tieRemote);
    expect(res.resolved).toEqual([tieRemote]);
  });
});

describe('resolveConflict — Fiches produit (merge des champs modifiés)', () => {
  it('fusionne les champs, la variante la plus récente l’emportant sur les communs', () => {
    const older: Fixture = {
      id: 'p-1',
      label: 'ancien nom',
      amountMinor: 100,
      updatedAt: 1_000,
      version: 1,
    };
    const newer: Fixture = {
      id: 'p-1',
      label: 'nouveau nom',
      updatedAt: 2_000,
      version: 2,
    };

    const res = resolveConflict('product', older, newer);
    expect(res.strategy).toBe('merge_fields');
    expect(res.resolved).toHaveLength(1);

    const [merged] = res.resolved;
    expect(merged).toBeDefined();
    expect(merged?.label).toBe('nouveau nom'); // champ commun : le plus récent gagne
    expect(merged?.amountMinor).toBe(100); // champ uniquement présent côté ancien : conservé
    expect(merged?.updatedAt).toBe(2_000); // max des updatedAt
    expect(merged?.version).toBe(2); // max des versions
    expect(res.alert).toBeNull();
  });

  it('mergeVersionedFields est commutatif sur les métadonnées de version', () => {
    const a: Fixture = { id: 'a', label: 'A', updatedAt: 1_000, version: 1 };
    const b: Fixture = { id: 'b', label: 'B', updatedAt: 2_000, version: 4 };
    const m1 = mergeVersionedFields(a, b);
    const m2 = mergeVersionedFields(b, a);
    expect(m1.updatedAt).toBe(m2.updatedAt);
    expect(m1.version).toBe(m2.version);
    expect(m1.updatedAt).toBe(2_000);
    expect(m1.version).toBe(4);
  });
});

describe('resolveConflict — types sans règle dédiée (défaut dernier-écrit-gagne)', () => {
  it.each(['supply', 'expense', 'customer', 'report'] as const)(
    'applique dernier-écrit-gagne sans alerte pour « %s »',
    (kind) => {
      const res = resolveConflict(kind, local, remote);
      expect(res.strategy).toBe('last_write_wins');
      expect(res.resolved).toEqual([remote]);
      expect(res.alert).toBeNull();
    },
  );
});
