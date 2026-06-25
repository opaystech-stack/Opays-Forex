import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/domain/entities/store.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_state.dart';
import 'package:opaysbiz/features/admin/stores/data/store_local_source.dart';

/// Source locale en mémoire (aucun réseau, aucune base) : garantit que le
/// contrôleur lit bien depuis le « Stockage_Local » sans chargement bloquant.
class _FakeStoreLocalSource implements StoreLocalSource {
  _FakeStoreLocalSource(this._byTenant);

  final Map<String, List<Store>> _byTenant;

  @override
  Future<List<Store>> storesForTenant(String tenantId) async {
    return _byTenant[tenantId] ?? const <Store>[];
  }
}

Store _store(String id, String name, String tenantId) => Store(
      id: id,
      name: name,
      tenantId: tenantId,
      updatedAt: DateTime.utc(2024),
    );

void main() {
  group('StoreSelectorController (R6.2, R6.3, R6.4, R6.6)', () {
    test("auto-sélectionne l'unique Boutique sans présenter de choix (R6.6)",
        () async {
      final source = _FakeStoreLocalSource({
        't1': [_store('s1', 'Boutique Centre', 't1')],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );

      await controller.load();

      expect(controller.state.activeStoreId, 's1');
      expect(controller.state.activeStoreName, 'Boutique Centre');
      expect(controller.state.showSelector, isFalse);
      controller.dispose();
    });

    test('plusieurs Boutiques : sélecteur proposé + nom actif affiché (R6.1, R6.4)',
        () async {
      final source = _FakeStoreLocalSource({
        't1': [
          _store('s1', 'Boutique A', 't1'),
          _store('s2', 'Boutique B', 't1'),
        ],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );

      await controller.load();

      expect(controller.state.hasMultipleStores, isTrue);
      expect(controller.state.showSelector, isTrue);
      // Une Boutique_Active par défaut existe toujours pour afficher son nom.
      expect(controller.state.activeStore, isNotNull);
      expect(controller.state.activeStoreName, isNotEmpty);
      controller.dispose();
    });

    test('bascule la Boutique_Active sans réseau (R6.2, R6.3)', () async {
      final source = _FakeStoreLocalSource({
        't1': [
          _store('s1', 'Boutique A', 't1'),
          _store('s2', 'Boutique B', 't1'),
        ],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );
      await controller.load();

      controller.selectStore('s2');

      expect(controller.state.activeStoreId, 's2');
      expect(controller.state.activeStoreName, 'Boutique B');
      controller.dispose();
    });

    test('ignore une Boutique inconnue ou hors Tenant (isolation, R6.5)',
        () async {
      final source = _FakeStoreLocalSource({
        't1': [_store('s1', 'Boutique A', 't1')],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );
      await controller.load();

      controller.selectStore('autre-tenant-store');

      expect(controller.state.activeStoreId, 's1');
      controller.dispose();
    });

    test("conserve la sélection valide lors d'un rechargement", () async {
      final source = _FakeStoreLocalSource({
        't1': [
          _store('s1', 'Boutique A', 't1'),
          _store('s2', 'Boutique B', 't1'),
        ],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );
      await controller.load();
      controller.selectStore('s2');

      await controller.load();

      expect(controller.state.activeStoreId, 's2');
      controller.dispose();
    });

    test('aucune Boutique : aucun nom actif, état chargé (R6.4)', () async {
      final source = _FakeStoreLocalSource(const {});
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't-vide',
      );

      await controller.load();

      expect(controller.state.activeStore, isNull);
      expect(controller.state.activeStoreName, '');
      expect(controller.state.loaded, isTrue);
      controller.dispose();
    });

    test('état initial vide avant chargement', () {
      const s = StoreSelectorState.initial;
      expect(s.loaded, isFalse);
      expect(s.stores, isEmpty);
      expect(s.activeStore, isNull);
    });
  });

  group('Isolation multi-tenant — défense en profondeur (R6.5, OWASP A01)', () {
    test(
        "une Boutique d'un autre Tenant fuitée par la source n'est jamais affichée",
        () async {
      // La source (simulant une régression / cache corrompu) renvoie pour 't1'
      // une Boutique légitime ET une Boutique appartenant en réalité à 't2'.
      final source = _FakeStoreLocalSource({
        't1': [
          _store('s1', 'Boutique Centre', 't1'),
          _store('intrus', 'Boutique Autre Tenant', 't2'),
        ],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );

      await controller.load();

      // Seule la Boutique du Tenant authentifié subsiste.
      expect(controller.state.stores.map((s) => s.id), ['s1']);
      expect(
        controller.state.stores.every((s) => s.tenantId == 't1'),
        isTrue,
      );
      // La Boutique cross-tenant ne peut pas devenir Boutique_Active.
      expect(controller.state.activeStoreId, 's1');
      controller.dispose();
    });

    test('une Boutique cross-tenant ne peut pas être activée via selectStore',
        () async {
      final source = _FakeStoreLocalSource({
        't1': [
          _store('s1', 'Boutique Centre', 't1'),
          _store('intrus', 'Boutique Autre Tenant', 't2'),
        ],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );
      await controller.load();

      // L'identifiant intrus a été filtré → il n'existe pas dans l'état,
      // donc la bascule est ignorée (garde-fou de selectStore).
      controller.selectStore('intrus');

      expect(controller.state.activeStoreId, 's1');
      controller.dispose();
    });

    test('toutes les Boutiques retournées hors Tenant → affichage vide',
        () async {
      final source = _FakeStoreLocalSource({
        't1': [
          _store('x1', 'Boutique T2', 't2'),
          _store('x2', 'Boutique T3', 't3'),
        ],
      });
      final controller = StoreSelectorController(
        localSource: source,
        tenantId: 't1',
      );

      await controller.load();

      expect(controller.state.stores, isEmpty);
      expect(controller.state.activeStore, isNull);
      expect(controller.state.activeStoreName, '');
      expect(controller.state.loaded, isTrue);
      controller.dispose();
    });
  });
}
