import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/intelligence/application/stock_feed_controller.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_ocr_service.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';
import 'package:opaysbiz/features/intelligence/intelligence_bootstrap.dart';
import 'package:opaysbiz/features/intelligence/presentation/knowledge_base_space_screen.dart';
import 'package:opaysbiz/features/intelligence/presentation/onboarding_questionnaire_screen.dart';
import 'package:opaysbiz/features/intelligence/presentation/rag_query_screen.dart';
import 'package:opaysbiz/features/intelligence/presentation/stock_feed_screen.dart';
import 'package:opaysbiz/main.dart';

/// Tests de **câblage** de la couche intelligence (tâche 11.1) :
/// - enregistrement des routes nommées des écrans intelligence ;
/// - résolution typée de l'écran de révision OCR (arguments) avec repli sûr ;
/// - liaisons d'amorçage non bloquantes des seams matériels (file picker,
///   File_Sync OCR) — les providers, auparavant « throwing », ne lèvent plus.
void main() {
  group('buildAppRoutes — routes intelligence enregistrées', () {
    test('expose les routes des écrans intelligence', () {
      final routes = buildAppRoutes();
      expect(routes.containsKey(StockFeedScreen.routeName), isTrue);
      expect(routes.containsKey(RagQueryScreen.routeName), isTrue);
      expect(routes.containsKey(kOnboardingQuestionnaireRoute), isTrue);
      // Espace_Base_Connaissances optionnel et différé (R14.1).
      expect(routes.containsKey(kKnowledgeBaseSpaceRoute), isTrue);
      // La route de révision OCR (à arguments) n'est PAS une route statique :
      // elle est résolue par generateAppRoute.
      expect(routes.containsKey(StockFeedScreen.reviewRouteName), isFalse);
    });
  });

  group('generateAppRoute — révision OCR (arguments typés)', () {
    BrouillonAlimentation draft() => const BrouillonAlimentation(
          id: 'draft-1',
          storeId: 'store-1',
        );

    test('argument BrouillonAlimentation → route de révision', () {
      final route = generateAppRoute(
        RouteSettings(name: StockFeedScreen.reviewRouteName, arguments: draft()),
      );
      expect(route, isA<MaterialPageRoute<void>>());
      expect(route!.settings.name, StockFeedScreen.reviewRouteName);
    });

    test('argument absent/invalide → repli non bloquant vers alimentation', () {
      final route = generateAppRoute(
        const RouteSettings(name: StockFeedScreen.reviewRouteName),
      );
      expect(route, isA<MaterialPageRoute<void>>());
      // Repli : la route retombe sur l'écran d'alimentation, jamais de crash.
      expect(route!.settings.name, StockFeedScreen.routeName);
    });

    test('route inconnue → null (déléguée aux routes statiques)', () {
      expect(generateAppRoute(const RouteSettings(name: '/inconnue')), isNull);
    });
  });

  group('intelligenceBootstrapOverrides — seams non bloquants', () {
    test('le sélecteur de facture est lié et ne lève pas (retourne null)',
        () async {
      final container = ProviderContainer(
        overrides: intelligenceBootstrapOverrides(),
      );
      addTearDown(container.dispose);

      final picker = container.read(stockFeedFilePickerProvider);
      // Aucun plugin disponible : sélection considérée annulée, jamais d'exception.
      expect(await picker.pick(StockFeedPickSource.photo), isNull);
      expect(await picker.pick(StockFeedPickSource.pdf), isNull);
      expect(await picker.pick(StockFeedPickSource.excel), isNull);
    });

    test('la File_Sync OCR est liée et enfile sans lever', () async {
      final container = ProviderContainer(
        overrides: intelligenceBootstrapOverrides(),
      );
      addTearDown(container.dispose);

      final queue = container.read(intelligenceOcrExtractionQueueProvider);
      await queue.enqueue(
        PendingOcrExtraction(
          storeId: 'store-1',
          bytes: Uint8List.fromList(const [1, 2, 3]),
          filename: 'facture.jpg',
        ),
      );
      // Binding minimal en mémoire : la demande est conservée.
      expect((queue as InMemoryOcrExtractionQueue).pending, hasLength(1));
    });
  });
}
