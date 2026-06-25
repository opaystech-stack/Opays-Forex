import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/theme/app_theme.dart';
import 'package:opaysbiz/core/theme/voice_first_theme.dart';
import 'package:opaysbiz/features/voice_sale/presentation/catalogue_list_view.dart';

/// Widget tests de la Liste_Catalogue (spec mobile-voice-first-ui, tâche 9.7).
///
/// Vérifie les exigences de présentation aérée :
/// * R7.1 — Cible_Tactile ≥ 48×48 dp par élément interactif.
/// * R7.2 — libellé principal ≥ 18 sp.
/// * R7.3 — au plus six éléments visibles simultanément en portrait.
/// * R7.5 — état vide explicite en français.
void main() {
  /// Construit `count` éléments de catalogue interactifs déterministes.
  List<CatalogueListItem> buildItems(int count) => List.generate(
        count,
        (i) => CatalogueListItem(
          label: 'Produit ${i + 1}',
          trailing: '${(i + 1) * 100} FC',
          onTap: () {},
        ),
      );

  Future<void> pumpCatalogue(
    WidgetTester tester, {
    required List<CatalogueListItem> items,
    String? emptyStateLabel,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: CatalogueListView(
            items: items,
            emptyStateLabel:
                emptyStateLabel ?? 'Aucun article pour le moment',
          ),
        ),
      ),
    );
  }

  group('CatalogueListView — Liste_Catalogue (Requirement 7)', () {
    testWidgets(
        'R7.1 — chaque élément interactif expose une Cible_Tactile ≥ 48×48 dp',
        (tester) async {
      await pumpCatalogue(tester, items: buildItems(4));

      final tiles = find.byType(InkWell);
      expect(tiles, findsWidgets);

      for (final element in tiles.evaluate()) {
        final size = tester.getSize(find.byWidget(element.widget));
        expect(
          size.height,
          greaterThanOrEqualTo(VoiceFirstDimensions.minTouchTargetDp),
          reason: 'la hauteur de la tuile doit être ≥ 48 dp (R7.1)',
        );
        expect(
          size.width,
          greaterThanOrEqualTo(VoiceFirstDimensions.minTouchTargetDp),
          reason: 'la largeur de la tuile doit être ≥ 48 dp (R7.1)',
        );
      }
    });

    testWidgets('R7.2 — le libellé principal est rendu à au moins 18 sp',
        (tester) async {
      await pumpCatalogue(tester, items: buildItems(3));

      for (var i = 1; i <= 3; i++) {
        final text = tester.widget<Text>(find.text('Produit $i'));
        expect(text.style?.fontSize, isNotNull);
        expect(
          text.style!.fontSize,
          greaterThanOrEqualTo(VoiceFirstDimensions.listLabelSp),
          reason: 'le libellé "Produit $i" doit être ≥ 18 sp (R7.2)',
        );
      }
    });

    testWidgets(
        'R7.3 — au plus six éléments sont visibles simultanément en portrait',
        (tester) async {
      // Écran d'entrée de gamme en portrait.
      tester.view.physicalSize = const Size(360, 690);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      // Plus d'éléments que le maximum visible.
      await pumpCatalogue(tester, items: buildItems(20));

      final listFinder = find.byKey(const Key('catalogue_list'));
      expect(listFinder, findsOneWidget);

      // Le viewport est borné : sa hauteur ne dépasse pas 6 × itemExtent, donc
      // au plus six tuiles tiennent à l'écran ; le reste défile (R7.3).
      final listHeight = tester.getSize(listFinder).height;
      const maxVisibleHeight = VoiceFirstDimensions.maxVisibleListItems *
          CatalogueListView.itemExtentDp;
      expect(
        listHeight,
        lessThanOrEqualTo(maxVisibleHeight),
        reason: 'la hauteur de la liste borne le nombre de tuiles visibles',
      );

      final visibleTiles = (listHeight / CatalogueListView.itemExtentDp).floor();
      expect(
        visibleTiles,
        lessThanOrEqualTo(VoiceFirstDimensions.maxVisibleListItems),
        reason: 'au plus 6 éléments visibles en portrait (R7.3)',
      );
    });

    testWidgets(
        'R7.3 — moins de six éléments : la liste s’ajuste sans dépasser 6',
        (tester) async {
      tester.view.physicalSize = const Size(360, 690);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await pumpCatalogue(tester, items: buildItems(3));

      final listHeight =
          tester.getSize(find.byKey(const Key('catalogue_list'))).height;
      const maxVisibleHeight = VoiceFirstDimensions.maxVisibleListItems *
          CatalogueListView.itemExtentDp;
      expect(listHeight, lessThanOrEqualTo(maxVisibleHeight));
      // Trois éléments rendus et trouvables.
      expect(find.text('Produit 1'), findsOneWidget);
      expect(find.text('Produit 3'), findsOneWidget);
    });

    testWidgets(
        'R7.5 — liste vide : état vide explicite en français au lieu d’une liste blanche',
        (tester) async {
      await pumpCatalogue(tester, items: const []);

      // L'état vide dédié est affiché et la liste ne l'est pas.
      expect(find.byKey(const Key('catalogue_empty_state')), findsOneWidget);
      expect(find.byKey(const Key('catalogue_list')), findsNothing);

      // Le message d'état vide français par défaut est visible.
      expect(find.text('Aucun article pour le moment'), findsOneWidget);
    });

    testWidgets('R7.5 — le libellé d’état vide est paramétrable (français)',
        (tester) async {
      await pumpCatalogue(
        tester,
        items: const [],
        emptyStateLabel: 'Aucun résultat trouvé',
      );

      expect(find.byKey(const Key('catalogue_empty_state')), findsOneWidget);
      expect(find.text('Aucun résultat trouvé'), findsOneWidget);
    });
  });
}
