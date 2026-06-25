import 'dart:async';

import 'package:drift/native.dart';
import 'package:glados/glados.dart';
import 'package:opaysbiz/core/db/app_database.dart' hide Credit, CreditPayment;
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/entities/cart_line.dart';
import 'package:opaysbiz/domain/entities/sale_draft.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/credits/data/credits_repository.dart';
import 'package:opaysbiz/features/pos/data/sales_repository.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 15.
///
/// **Property 15 : Absence d'UI réseau bloquante hors-ligne.**
/// Pour tout parcours métier exécuté sans réseau, l'App_Mobile n'affiche aucun
/// message « connexion requise » ni écran de chargement réseau bloquant, et le
/// parcours se termine localement.
///
/// **Validates: Requirements 10.4, 14.4, 17.4**
///
/// ## Cible sous test
/// Les chemins d'écriture offline-first : [SalesRepository.commitConfirmedSale],
/// [CreditsRepository] (`create` + `addPayment`) et le Gatekeeper [LocalWrite].
/// Ces composants sont instanciés en s'appuyant **uniquement** sur le
/// Stockage_Local (base Drift [AppDatabase] en mémoire) — AUCUN `ApiClient`,
/// AUCUN `Dio`, AUCUN `SyncClient` n'est fourni. L'absence structurelle de tout
/// client réseau est la matérialisation directe de la propriété : si un de ces
/// parcours dépendait du réseau, il ne pourrait pas se terminer ici.
///
/// ## Ce qui est vérifié
/// Pour des parcours métier variés (ventes + crédits + remboursements générés) :
/// 1. chaque opération se **termine localement** sans dépendance réseau ;
/// 2. aucune opération ne **bloque** (chaque `await` est borné par un timeout —
///    un blocage réseau lèverait [TimeoutException] et ferait échouer le test) ;
/// 3. aucune erreur de type « connexion requise »/réseau bloquant n'est levée ;
/// 4. chaque enregistrement est persisté dans le Stockage_Local **et** mis en
///    File_Sync (le parcours s'achève et la sync est enfilée, jamais imposée).
///
/// Implémentation PBT : `glados` (≥ 100 itérations via [ExploreConfig]).

/// Délai au-delà duquel une opération est considérée comme bloquante : sans
/// client réseau, toute écriture locale s'achève en quelques millisecondes.
const _opTimeout = Duration(seconds: 5);

/// Motifs interdits dans tout message d'erreur : un parcours offline ne doit
/// jamais échouer pour une raison de réseau/connexion bloquante (R10.4/R14.4/
/// R17.4).
const _forbiddenErrorPatterns = <String>[
  'connexion requise',
  'connexion internet',
  'connexion réseau',
  'pas de connexion',
  'réseau requis',
  'network required',
  'no connection',
];

/// Spécification d'une ligne de panier générée.
class _LineSpec {
  const _LineSpec({required this.quantity, required this.unitPriceMinor});

  final int quantity;
  final int unitPriceMinor;
}

/// Une Vente générée (panier non vide).
class _SaleSpec {
  const _SaleSpec(this.lines);

  final List<_LineSpec> lines;
}

/// Un Credit généré : montant prêté > 0 et un remboursement borné au solde
/// (`paymentMinor` ∈ [0, principalMinor], 0 = pas de remboursement).
class _CreditSpec {
  const _CreditSpec({required this.principalMinor, required this.paymentMinor});

  final int principalMinor;
  final int paymentMinor;

  bool get hasPayment => paymentMinor > 0;
}

/// Parcours métier hors-ligne complet : une suite de ventes et de crédits.
class _Scenario {
  const _Scenario({required this.sales, required this.credits});

  final List<_SaleSpec> sales;
  final List<_CreditSpec> credits;

  @override
  String toString() =>
      '_Scenario(sales: ${sales.length}, credits: ${credits.length})';
}

extension _OfflineAny on Any {
  /// Ligne de panier : `quantity` ∈ [1, 50], `unitPriceMinor` ∈ [0, 99999].
  Generator<_LineSpec> get lineSpec => positiveInt.bind(
        (q) => positiveInt.map(
          (p) => _LineSpec(
            quantity: (q % 50) + 1,
            unitPriceMinor: p % 100000,
          ),
        ),
      );

  /// Vente : panier non vide de lignes.
  Generator<_SaleSpec> get saleSpec =>
      nonEmptyList(lineSpec).map(_SaleSpec.new);

  /// Crédit : `principalMinor` ∈ [1, 1000000], remboursement borné au solde.
  Generator<_CreditSpec> get creditSpec => positiveInt.bind(
        (principalRaw) => positiveInt.map((paymentRaw) {
          final principal = (principalRaw % 1000000) + 1;
          // paymentMinor ∈ [0, principal] : jamais supérieur au solde, afin que
          // le remboursement soit toujours valide (parcours métier réussi).
          final payment = paymentRaw % (principal + 1);
          return _CreditSpec(
            principalMinor: principal,
            paymentMinor: payment,
          );
        }),
      );

  /// Parcours métier : listes (éventuellement vides) de ventes et de crédits.
  Generator<_Scenario> get scenario => list(saleSpec).bind(
        (sales) => list(creditSpec).map(
          (credits) => _Scenario(sales: sales, credits: credits),
        ),
      );
}

void main() {
  group('Feature: mobile-merchant-suite, Property 15', () {
    Glados<_Scenario>(
      any.scenario,
      // ignore: avoid_redundant_argument_values
      ExploreConfig(numRuns: 120),
    ).test(
      'tout parcours hors-ligne (ventes/crédits) se termine localement et '
      'enfile la sync, sans réseau ni UI bloquante '
      '(Validates: Requirements 10.4, 14.4, 17.4)',
      (scenario) async {
        const tenantId = 'tenant-offline';
        const storeId = 'store-offline';

        // Stockage_Local en mémoire UNIQUEMENT : aucun ApiClient/Dio/SyncClient
        // n'est construit ni injecté. Les parcours ne peuvent donc dépendre
        // d'aucun réseau.
        final db = AppDatabase(NativeDatabase.memory());
        try {
          final salesRepo = SalesRepository(db, LocalWrite(db));
          final creditsRepo = CreditsRepository(
            db,
            LocalWrite(db),
            activeStoreId: storeId,
            tenantId: tenantId,
          );

          var expectedPending = 0;

          // --- Parcours de ventes hors-ligne (R10.4). ---
          for (var s = 0; s < scenario.sales.length; s++) {
            final spec = scenario.sales[s];
            final lines = <CartLine>[
              for (var i = 0; i < spec.lines.length; i++)
                CartLine(
                  // Produit unique par (vente, ligne) → un mouvement OUT chacun.
                  productId: 'prod-$s-$i',
                  name: 'Produit $s-$i',
                  unitPriceMinor: spec.lines[i].unitPriceMinor,
                  quantity: spec.lines[i].quantity,
                ),
            ];
            final draft = SaleDraft(
              lines: lines,
              currency: Currency.cdf,
              saleType: SaleType.manual,
            );

            final result = await _expectNonBlocking(
              () => salesRepo.commitConfirmedSale(
                draft,
                tenantId: tenantId,
                storeId: storeId,
              ),
            );

            // Le parcours se termine localement : la Vente est persistée.
            final saleRows = await (db.select(db.sales)
                  ..where((t) => t.id.equals(result.saleId)))
                .get();
            expect(
              saleRows,
              hasLength(1),
              reason: 'vente non persistée localement hors-ligne',
            );

            // 1 entrée File_Sync pour la vente + 1 par mouvement de stock.
            expectedPending += 1 + spec.lines.length;
          }

          // --- Parcours de crédits + remboursements hors-ligne (R14.4). ---
          for (var c = 0; c < scenario.credits.length; c++) {
            final spec = scenario.credits[c];

            final credit = await _expectNonBlocking(
              () => creditsRepo.create(
                customerId: 'cust-$c',
                principalMinor: spec.principalMinor,
                currency: Currency.cdf,
              ),
            );
            expectedPending += 1; // entrée `credit`

            final created = await (db.select(db.credits)
                  ..where((t) => t.id.equals(credit.id)))
                .get();
            expect(
              created,
              hasLength(1),
              reason: 'crédit non persisté localement hors-ligne',
            );

            if (spec.hasPayment) {
              await _expectNonBlocking(
                () => creditsRepo.addPayment(
                  creditId: credit.id,
                  amountMinor: spec.paymentMinor,
                ),
              );
              expectedPending += 1; // entrée `credit_payment`
            }
          }

          // La sync est enfilée (jamais imposée) : exactement une entrée
          // File_Sync par enregistrement affecté par le parcours.
          final pending = await db.select(db.pendingSync).get();
          expect(
            pending,
            hasLength(expectedPending),
            reason: 'le parcours offline doit enfiler la sync sans la déclencher',
          );
        } finally {
          await db.close();
        }
      },
    );
  });
}

/// Exécute [action] et garantit qu'elle :
/// - ne **bloque** pas (bornée par [_opTimeout] — un blocage réseau lèverait
///   [TimeoutException]) ;
/// - n'échoue pas pour un motif « connexion requise »/réseau bloquant.
Future<T> _expectNonBlocking<T>(Future<T> Function() action) async {
  try {
    return await action().timeout(_opTimeout);
  } on TimeoutException {
    fail(
      'Parcours métier bloquant détecté : une opération offline a dépassé '
      '${_opTimeout.inSeconds}s (dépendance réseau interdite hors-ligne).',
    );
  } catch (error) {
    final message = error.toString().toLowerCase();
    for (final pattern in _forbiddenErrorPatterns) {
      if (message.contains(pattern)) {
        fail(
          'Erreur réseau bloquante interdite hors-ligne ("$pattern") : $error',
        );
      }
    }
    rethrow;
  }
}
