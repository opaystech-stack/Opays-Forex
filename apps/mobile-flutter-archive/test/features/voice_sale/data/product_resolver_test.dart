import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/voice_sale/data/product_resolver.dart';
import 'package:opaysbiz/features/voice_sale/domain/sale_draft.dart';

/// Faux ProductResolver de test — **substitut** alternatif à
/// [UnresolvedProductResolver] qui résout systématiquement un produit.
///
/// Sa seule existence et son interchangeabilité démontrent que le point
/// d'extension du Requirement 10 fonctionne **sans modifier** l'Ecran_Accueil
/// ni la Popup_Confirmation : tout le code consommateur dépend de l'interface
/// [ProductResolver], jamais d'une implémentation concrète (R10.1).
class _FakeResolvingProductResolver implements ProductResolver {
  const _FakeResolvingProductResolver();

  @override
  ProductResolution resolve(String spokenName) =>
      ProductResolution.resolved('prod-123', spokenName.trim());
}

void main() {
  group('UnresolvedProductResolver — résolveur par défaut (R10)', () {
    const resolver = UnresolvedProductResolver();

    test('resolve renvoie toujours une résolution "unresolved" (R10.2)', () {
      // Divers cas d'entrée : nom simple, vide, espaces, ponctuation, accents.
      const inputs = <String>[
        'pagne',
        'deux pagnes wax',
        '',
        '   ',
        'café au lait',
        'T-shirt 100% coton',
        'Cœur de bœuf',
        '12345',
      ];

      for (final name in inputs) {
        final resolution = resolver.resolve(name);

        // Jamais résolu : l'implémentation par défaut ne résout rien.
        expect(
          resolution,
          isA<ProductResolutionUnresolved>(),
          reason: 'l\'entrée "$name" ne doit jamais être résolue',
        );
        // Le nom prononcé est conservé tel quel (aucune transformation).
        expect(
          (resolution as ProductResolutionUnresolved).spokenName,
          name,
        );
        expect(resolution, ProductResolution.unresolved(name));
      }
    });

    test('resolve est une fonction pure et synchrone — aucune I/O (R10.3)', () {
      // Le contrat retourne directement une ProductResolution (pas un Future) :
      // pas d'attente réseau, pas d'effet de bord asynchrone.
      final result = resolver.resolve('savon');
      expect(result, isA<ProductResolution>());
      expect(result, isNot(isA<Future<dynamic>>()));

      // Pureté / déterminisme : mêmes entrées => mêmes sorties, et aucune
      // mutation d'état observable entre deux appels successifs.
      final first = resolver.resolve('savon');
      final second = resolver.resolve('savon');
      expect(first, equals(second));
    });

    test('le résolveur par défaut est un const sans état (R10.3)', () {
      // Deux instances const sont identiques : aucun état interne, donc aucune
      // persistance ni cache susceptible d'introduire des effets de bord.
      const a = UnresolvedProductResolver();
      const b = UnresolvedProductResolver();
      expect(identical(a, b), isTrue);
    });
  });

  group("Substituabilité du ProductResolver (point d'extension R10.1)", () {
    test("un ProductResolver alternatif se substitue via l'interface", () {
      // Le code consommateur ne dépend que de l'interface ProductResolver :
      // on peut injecter n'importe quelle implémentation sans toucher l'UI.
      const ProductResolver defaultResolver = UnresolvedProductResolver();
      const ProductResolver fakeResolver = _FakeResolvingProductResolver();

      final viaDefault = defaultResolver.resolve('miel');
      final viaFake = fakeResolver.resolve('miel');

      // Même interface, comportements distincts substituables à la volée.
      expect(viaDefault, isA<ProductResolutionUnresolved>());
      expect(viaFake, isA<ProductResolutionResolved>());

      final resolved = viaFake as ProductResolutionResolved;
      expect(resolved.productId, 'prod-123');
      expect(resolved.name, 'miel');
    });

    test('le substitut reste synchrone et conforme au contrat (R10.3)', () {
      const ProductResolver fakeResolver = _FakeResolvingProductResolver();
      final result = fakeResolver.resolve('  thé  ');

      expect(result, isA<ProductResolution>());
      expect(result, isNot(isA<Future<dynamic>>()));
      expect((result as ProductResolutionResolved).name, 'thé');
    });
  });
}
