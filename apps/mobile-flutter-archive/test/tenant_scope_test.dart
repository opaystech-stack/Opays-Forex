import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/data/tenant_scope.dart';

/// Tests unitaires du [TenantScope] — l'unique filtre d'isolation
/// multi-tenant / multi-boutique partagé par tous les repositories (boutiques,
/// employés, clients, ventes, stock, crédits).
///
/// Couvre la résolution de portée, les prédicats de défense en profondeur
/// (OWASP A01) et, surtout, le **rejet cross-tenant / cross-boutique** : aucune
/// donnée d'un autre Tenant ou d'une autre Boutique ne doit jamais être admise
/// (R6.3, R6.5, R7.6, R13.2, R13.5, R14.2, R18.2).
void main() {
  group('Résolution de portée', () {
    test('normalise les identifiants (trim) — espaces traités comme absents', () {
      final scope = TenantScope(tenantId: '  t1  ', storeId: '  s1 ');
      expect(scope.tenantId, 't1');
      expect(scope.storeId, 's1');

      final blank = TenantScope(tenantId: '   ', storeId: '   ');
      expect(blank.hasTenant, isFalse);
      expect(blank.hasActiveStore, isFalse);
    });

    test('hasTenant / hasActiveStore / isStoreScoped', () {
      expect(TenantScope(tenantId: 't1', storeId: 's1').isStoreScoped, isTrue);
      expect(TenantScope(tenantId: 't1', storeId: '').isStoreScoped, isFalse);
      expect(TenantScope(tenantId: '', storeId: 's1').isStoreScoped, isFalse);
      expect(TenantScope(tenantId: '', storeId: '').isStoreScoped, isFalse);
    });

    test('tenantOnly : portée sans dimension Boutique', () {
      final scope = TenantScope.tenantOnly('t1');
      expect(scope.hasTenant, isTrue);
      expect(scope.hasActiveStore, isFalse);
      expect(scope.isStoreScoped, isFalse);
    });

    test('égalité de valeur', () {
      expect(
        TenantScope(tenantId: 't1', storeId: 's1'),
        TenantScope(tenantId: 't1', storeId: 's1'),
      );
      expect(
        TenantScope(tenantId: 't1', storeId: 's1'),
        isNot(TenantScope(tenantId: 't2', storeId: 's1')),
      );
    });
  });

  group('admitsTenant (défense en profondeur multi-tenant)', () {
    final scope = TenantScope.tenantOnly('t1');

    test('admet le Tenant courant', () {
      expect(scope.admitsTenant('t1'), isTrue);
    });

    test('REJETTE un autre Tenant (cross-tenant)', () {
      expect(scope.admitsTenant('t2'), isFalse);
    });

    test('rejette null par défaut, admet null si allowUnattributed', () {
      expect(scope.admitsTenant(null), isFalse);
      expect(scope.admitsTenant(null, allowUnattributed: true), isTrue);
    });

    test('aucun Tenant authentifié → rien admis', () {
      final empty = TenantScope.tenantOnly('');
      expect(empty.admitsTenant('t1'), isFalse);
      expect(empty.admitsTenant(null, allowUnattributed: true), isFalse);
    });
  });

  group('admitsStore (défense en profondeur multi-boutique)', () {
    final scope = TenantScope(tenantId: 't1', storeId: 's1');

    test('admet la Boutique_Active', () {
      expect(scope.admitsStore('s1'), isTrue);
    });

    test('REJETTE une autre Boutique (cross-store)', () {
      expect(scope.admitsStore('s2'), isFalse);
    });

    test('rejette null par défaut, admet null si allowUnattributed', () {
      expect(scope.admitsStore(null), isFalse);
      expect(scope.admitsStore(null, allowUnattributed: true), isTrue);
    });

    test('aucune Boutique_Active → rien admis', () {
      final noStore = TenantScope(tenantId: 't1', storeId: '');
      expect(noStore.admitsStore('s1'), isFalse);
    });
  });

  group('retainByTenant / retainByStore (filtres en mémoire)', () {
    test("retainByTenant écarte les éléments cross-tenant en préservant l'ordre",
        () {
      final scope = TenantScope.tenantOnly('t1');
      final items = [
        ('a', 't1'),
        ('intrus', 't2'),
        ('b', 't1'),
        ('orphelin', null),
      ];

      final kept = scope.retainByTenant(items, (e) => e.$2);
      expect(kept.map((e) => e.$1), ['a', 'b']);
    });

    test('retainByTenant avec allowUnattributed conserve les éléments sans Tenant',
        () {
      final scope = TenantScope.tenantOnly('t1');
      final items = [
        ('a', 't1'),
        ('intrus', 't2'),
        ('orphelin', null),
      ];

      final kept =
          scope.retainByTenant(items, (e) => e.$2, allowUnattributed: true);
      expect(kept.map((e) => e.$1), ['a', 'orphelin']);
    });

    test('retainByStore écarte les éléments cross-boutique', () {
      final scope = TenantScope(tenantId: 't1', storeId: 's1');
      final items = [
        ('vente1', 's1'),
        ('vente-autre-boutique', 's2'),
        ('vente2', 's1'),
      ];

      final kept = scope.retainByStore(items, (e) => e.$2);
      expect(kept.map((e) => e.$1), ['vente1', 'vente2']);
    });

    test('portée non résolue → aucun élément conservé (fail-closed)', () {
      final empty = TenantScope(tenantId: '', storeId: '');
      final items = [('a', 't1'), ('b', 't1')];
      expect(empty.retainByTenant(items, (e) => e.$2), isEmpty);
      expect(empty.retainByStore(items, (e) => e.$2), isEmpty);
    });
  });
}
