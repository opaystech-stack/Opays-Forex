import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart' show TestWidgetsFlutterBinding;
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/security/secure_token_store.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/intelligence/data/intelligence_api_client.dart';
import 'package:opaysbiz/features/intelligence/data/rag_repository.dart';
import 'package:opaysbiz/features/intelligence/data/stock_feed_repository.dart';
import 'package:opaysbiz/features/intelligence/domain/brouillon_alimentation.dart';
import 'package:opaysbiz/features/intelligence/domain/extracted_item.dart';
import 'package:opaysbiz/features/voice_sale/data/stt_provider.dart';
import 'package:opaysbiz/features/voice_sale/data/tts_provider.dart';

/// Test de propriété (PBT) — Feature: intelligent-stock-rag-ocr, Property 20.
///
/// **Property 20 : Cœur métier hors ligne non bloquant.**
/// Pour TOUT parcours cœur (gestion de stock) exécuté sans réseau, l'opération
/// réussit sur le Stockage_Local sans dépendance réseau ; et pour TOUT
/// déclenchement d'une fonction intelligente hors ligne, l'App_Mobile affiche un
/// message français sans bloquer l'accès au cœur hors ligne.
///
/// **Validates: Requirements 7.1, 7.4, 10.4**
///
/// Cibles sous test :
/// - cœur métier : [StockFeedRepository.validateAndCommit] sur une base Drift
///   **en mémoire** ([NativeDatabase.memory]) — aucune dépendance réseau (R7.1) ;
/// - fonction intelligente : [RagRepository.askData] dont le transport `Dio` est
///   **forcé hors ligne** (adaptateur levant une `connectionError`), ce qui
///   produit une [RagException] `isOffline` portant le message français
///   [kRagOfflineMessage] (R7.4, R10.4) — sans muter le Stockage_Local.
///
/// Bibliothèque PBT : `glados` (≥ 100 itérations via [ExploreConfig]).
///
/// ## Stratégie de génération
/// On génère une **séquence arbitraire d'étapes** entremêlant des opérations
/// cœur (valeur 0) et des déclenchements intelligents hors ligne (valeur 1). On
/// vérifie qu'à chaque étape cœur l'écriture locale réussit hors réseau, qu'à
/// chaque étape intelligente un message français non bloquant est renvoyé sans
/// modifier le Stockage_Local, et que les opérations cœur restent possibles
/// avant comme après tout déclenchement intelligent.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const tenantId = 'tenant-1';
  const storeId = 'store-1';

  Glados<List<int>>(
    any.list(any.intInRange(0, 2)),
    ExploreConfig(numRuns: 120),
  ).test(
    'Feature: intelligent-stock-rag-ocr, Property 20 — le cœur stock réussit '
    'hors ligne et tout déclenchement intelligent hors ligne renvoie un '
    'message français sans bloquer ni muter le Stockage_Local '
    '(Validates: Requirements 7.1, 7.4, 10.4)',
    (List<int> steps) async {
      final db = AppDatabase(NativeDatabase.memory());

      // Client intelligent forcé hors ligne (toute requête ⇒ connectionError).
      final ragApi = IntelligenceApiClient(
        baseUrl: 'http://localhost:1',
        tokenStore: SecureTokenStore(),
      );
      ragApi.dio.httpClientAdapter = _OfflineHttpAdapter();
      final rag = RagRepository(
        apiClient: ragApi,
        ttsProvider: _NoopTtsProvider(),
        sttProvider: _UnavailableSttProvider(),
      );

      final repo = StockFeedRepository(db, LocalWrite(db));

      try {
        var coreCount = 0;

        for (var i = 0; i < steps.length; i++) {
          if (steps[i] == 0) {
            // --- Parcours cœur (gestion de stock) hors réseau ---
            final draft = BrouillonAlimentation(
              id: 'd-$i',
              storeId: storeId,
              items: [
                ExtractedItem(
                  label: 'p-$i',
                  quantity: 3,
                  unitCost: Money.of(1500, Currency.usd),
                  matchedProductId: 'prod-$i',
                ),
              ],
            );

            final result =
                await repo.validateAndCommit(draft, tenantId: tenantId);

            // Réussite locale sans réseau (R7.1).
            expect(result.movements.length, 1);
            final rows = await (db.select(db.stockMovements)
                  ..where((t) => t.id.equals('mv-in-d-$i-0')))
                .get();
            expect(rows.length, 1);
            coreCount++;
          } else {
            // --- Fonction intelligente déclenchée hors ligne ---
            final before = (await db.select(db.stockMovements).get()).length;

            RagException? caught;
            try {
              await rag.askData("Combien de ventes aujourd'hui ?");
            } on RagException catch (e) {
              caught = e;
            }

            // Message français, indiquant le besoin d'Internet, non bloquant.
            expect(caught, isNotNull);
            expect(caught!.isOffline, isTrue);
            expect(caught.message, kRagOfflineMessage);
            expect(caught.message.trim(), isNotEmpty);

            // N'altère jamais le Stockage_Local du cœur métier.
            final after = (await db.select(db.stockMovements).get()).length;
            expect(after, before);
          }
        }

        // Toutes les opérations cœur ont bien été persistées localement,
        // indépendamment des déclenchements intelligents hors ligne.
        final feed = await (db.select(db.stockMovements)
              ..where((t) => t.reason.equals('stock-feed:mobile')))
            .get();
        expect(feed.length, coreCount);
      } finally {
        ragApi.dio.close(force: true);
        await db.close();
      }
    },
  );
}

/// Adaptateur HTTP simulant une absence de réseau : toute requête lève une
/// `DioException` de type `connectionError`, traduite par [RagRepository] en
/// [RagException] `isOffline` portant [kRagOfflineMessage].
class _OfflineHttpAdapter implements HttpClientAdapter {
  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    throw DioException(
      requestOptions: options,
      type: DioExceptionType.connectionError,
      error: 'offline (test)',
    );
  }
}

/// TTS indisponible (jamais sollicité ici : `askData` n'énonce pas).
class _NoopTtsProvider implements TtsProvider {
  @override
  Future<bool> isAvailable() async => false;

  @override
  Future<void> speak(String text, {String localeId = 'fr-FR'}) async {}

  @override
  Future<void> stop() async {}
}

/// STT indisponible (jamais sollicité ici).
class _UnavailableSttProvider implements SttProvider {
  @override
  Future<bool> isAvailable() async => false;

  @override
  Stream<TranscriptEvent> listen({
    required String localeId,
    Duration pauseFor = kDefaultSttPauseFor,
  }) =>
      const Stream<TranscriptEvent>.empty();

  @override
  Future<void> stop() async {}
}
