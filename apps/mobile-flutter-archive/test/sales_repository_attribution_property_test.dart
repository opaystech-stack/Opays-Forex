import 'dart:convert';

import 'package:drift/native.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/entities/cart_line.dart';
import 'package:opaysbiz/domain/entities/sale_draft.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/pos/data/sales_repository.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 10.
///
/// **Property 10 : Attribution à la Boutique_Active et au Tenant.**
/// Pour toute entité créée (ici une Vente, cible de la tâche 10.2/10.4),
/// l'entité porte l'identifiant de la Boutique_Active courante et le
/// rattachement au Tenant authentifié — à la fois sur l'enregistrement local et
/// sur le payload de synchronisation. À l'inverse, un Tenant ou une
/// Boutique_Active vide est rejeté et laisse l'état inchangé (aucune écriture
/// locale, aucune entrée File_Sync).
///
/// **Validates: Requirements 10.6, 12.5, 14.5**
///
/// Cible sous test : [SalesRepository.commitConfirmedSale] (couche `data`,
/// offline-first). La base Drift est instanciée **en mémoire** et recréée à
/// chaque itération pour garantir l'isolation entre exécutions de la propriété.
///
/// Les `tenantId` / `storeId` sont générés arbitrairement (préfixés pour
/// garantir le caractère non vide du cas « attribution valide ») et confrontés
/// au cas limite vide/blanc qui doit être rejeté (`ArgumentError`).
///
/// Implémentation PBT : `glados` (100 itérations via `ExploreConfig`).

/// Spécification d'une ligne de panier générée (quantité, prix unitaire).
class _LineSpec {
  const _LineSpec({required this.quantity, required this.unitPriceMinor});

  final int quantity;
  final int unitPriceMinor;

  @override
  String toString() => '_LineSpec(qty: $quantity, price: $unitPriceMinor)';
}

/// Cas généré : panier + identifiants d'attribution arbitraires.
class _SaleCase {
  const _SaleCase({
    required this.lines,
    required this.tenantSuffix,
    required this.storeSuffix,
  });

  final List<_LineSpec> lines;
  final String tenantSuffix;
  final String storeSuffix;

  /// Tenant non vide garanti (préfixe stable + suffixe arbitraire).
  String get tenantId => 'tenant-$tenantSuffix';

  /// Boutique_Active non vide garantie (préfixe stable + suffixe arbitraire).
  String get storeId => 'store-$storeSuffix';

  @override
  String toString() =>
      '_SaleCase(lines: ${lines.length}, tenant: $tenantId, store: $storeId)';
}

extension _SaleAny on Any {
  /// Ligne de panier arbitraire : `quantity` ∈ [1, 50], `unitPriceMinor` ∈
  /// [0, 99999] (entier, jamais négatif).
  Generator<_LineSpec> get saleLineSpec => positiveInt.bind(
        (q) => positiveInt.map(
          (p) => _LineSpec(
            quantity: (q % 50) + 1,
            unitPriceMinor: p % 100000,
          ),
        ),
      );

  /// Cas de vente : panier non vide + suffixes d'identifiants arbitraires.
  Generator<_SaleCase> get saleCase => nonEmptyList(saleLineSpec).bind(
        (lines) => letterOrDigits.bind(
          (t) => letterOrDigits.map(
            (s) => _SaleCase(lines: lines, tenantSuffix: t, storeSuffix: s),
          ),
        ),
      );
}

void main() {
  Glados<_SaleCase>(
    any.saleCase,
    // ignore: avoid_redundant_argument_values
    ExploreConfig(numRuns: 100),
  ).test(
    'Feature: mobile-merchant-suite, Property 10',
    (testCase) async {
      // --- Cas nominal : attribution valide (Boutique_Active + Tenant). ---
      final db = AppDatabase(NativeDatabase.memory());
      try {
        final repo = SalesRepository(db, LocalWrite(db));

        final lines = <CartLine>[];
        for (var i = 0; i < testCase.lines.length; i++) {
          final spec = testCase.lines[i];
          lines.add(
            CartLine(
              productId: 'prod-$i',
              name: 'Produit $i',
              unitPriceMinor: spec.unitPriceMinor,
              quantity: spec.quantity,
            ),
          );
        }

        final draft = SaleDraft(
          lines: lines,
          currency: Currency.usd,
          saleType: SaleType.manual,
        );

        final result = await repo.commitConfirmedSale(
          draft,
          tenantId: testCase.tenantId,
          storeId: testCase.storeId,
        );

        // 1. L'enregistrement local de la Vente porte la Boutique_Active.
        final saleRow = await (db.select(db.sales)
              ..where((t) => t.id.equals(result.saleId)))
            .getSingle();
        expect(saleRow.storeId, testCase.storeId);

        // 2. Le payload de synchronisation de la Vente porte tenantId + storeId.
        final pending = await db.select(db.pendingSync).get();
        final saleEntries =
            pending.where((e) => e.entity == 'sale').toList(growable: false);
        expect(saleEntries, hasLength(1));
        final salePayload =
            jsonDecode(saleEntries.single.payloadJson) as Map<String, dynamic>;
        expect(salePayload['tenantId'], testCase.tenantId);
        expect(salePayload['storeId'], testCase.storeId);

        // 3. Chaque mouvement de stock enfilé porte aussi tenantId + storeId.
        final movementEntries = pending
            .where((e) => e.entity == 'stock_movement')
            .toList(growable: false);
        expect(movementEntries, hasLength(testCase.lines.length));
        for (final entry in movementEntries) {
          final payload =
              jsonDecode(entry.payloadJson) as Map<String, dynamic>;
          expect(payload['tenantId'], testCase.tenantId);
          expect(payload['storeId'], testCase.storeId);
        }
      } finally {
        await db.close();
      }

      // --- Cas limites : Tenant ou Boutique_Active vide/blanc → rejet. ---
      // Chaque variante doit lever ArgumentError et ne RIEN écrire (ni Vente,
      // ni mouvement, ni entrée File_Sync). Variantes : tenant vide, store vide,
      // tenant blanc (espaces), store blanc — TenantScope normalise par trim.
      final invalidPairs = <({String tenantId, String storeId})>[
        (tenantId: '', storeId: testCase.storeId),
        (tenantId: testCase.tenantId, storeId: ''),
        (tenantId: '   ', storeId: testCase.storeId),
        (tenantId: testCase.tenantId, storeId: '   '),
        (tenantId: '', storeId: ''),
      ];

      for (final pair in invalidPairs) {
        final db = AppDatabase(NativeDatabase.memory());
        try {
          final repo = SalesRepository(db, LocalWrite(db));
          final draft = SaleDraft(
            lines: const [
              CartLine(
                productId: 'prod-0',
                name: 'Produit 0',
                unitPriceMinor: 1000,
                quantity: 1,
              ),
            ],
            currency: Currency.usd,
            saleType: SaleType.manual,
          );

          await expectLater(
            () => repo.commitConfirmedSale(
              draft,
              tenantId: pair.tenantId,
              storeId: pair.storeId,
            ),
            throwsA(isA<ArgumentError>()),
          );

          // État inchangé : aucune Vente, aucun mouvement, aucune File_Sync.
          expect(await db.select(db.sales).get(), isEmpty);
          expect(await db.select(db.stockMovements).get(), isEmpty);
          expect(await db.select(db.pendingSync).get(), isEmpty);
        } finally {
          await db.close();
        }
      }
    },
  );
}
