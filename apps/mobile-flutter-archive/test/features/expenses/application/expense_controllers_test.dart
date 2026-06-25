import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/data/tenant_scope.dart';
import 'package:opaysbiz/core/db/app_database.dart';
import 'package:opaysbiz/core/sync/local_write.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/expenses/application/expense_controller.dart';
import 'package:opaysbiz/features/expenses/application/expense_entry_state.dart';
import 'package:opaysbiz/features/expenses/application/expense_ocr_controller.dart';
import 'package:opaysbiz/features/expenses/application/expense_voice_controller.dart';
import 'package:opaysbiz/features/expenses/data/expense_repository.dart';
import 'package:opaysbiz/features/expenses/domain/expense_category.dart';
import 'package:opaysbiz/features/intelligence/data/ocr_queue_repository.dart';

/// Tests unitaires des contrôleurs d'orchestration du Module_Depenses
/// (couche `application`, tâche 4.1) : confirmation explicite avant
/// persistance (R2.4/R3.8), brouillon en mémoire jusqu'à confirmation (R2.7),
/// annulation abandonnant le brouillon (R2.6), câblage OCR ↔ File_OCR
/// (R3.1/R3.4/R3.6).
///
/// Stockage_Local Drift en mémoire + repositories réels (offline-first), double
/// d'extraction OCR injecté.
class _FakeReceiptOcr implements ReceiptOcrService {
  _FakeReceiptOcr(this._handler);

  final Future<ReceiptOcrExtraction> Function(OcrReceiptCapture) _handler;

  @override
  Future<ReceiptOcrExtraction> extract(OcrReceiptCapture capture) =>
      _handler(capture);
}

void main() {
  late AppDatabase db;
  late DriftExpenseRepository repo;
  late DriftOcrQueueRepository queue;

  const tenant = 'tenant-1';
  const store = 'store-a';
  final scope = TenantScope(tenantId: tenant, storeId: store);

  Future<int> expenseCount() async =>
      (await db.select(db.expenses).get()).length;
  Future<int> pendingSyncCount() async =>
      (await db.select(db.pendingSync).get()).length;

  setUp(() {
    db = AppDatabase(NativeDatabase.memory());
    repo = DriftExpenseRepository(db, LocalWrite(db));
    queue = DriftOcrQueueRepository(db);
  });

  tearDown(() async {
    await db.close();
  });

  group('ExpenseController — saisie tactile', () {
    ExpenseController controller() => ExpenseController(
          repository: repo,
          scopeOf: () => scope,
          defaultCurrency: Currency.usd,
        );

    test('beginManualEntry installe un brouillon vide en édition (R4.1)', () {
      final c = controller()..beginManualEntry();
      expect(c.state.phase, ExpenseEntryPhase.editing);
      expect(c.state.draft, isNotNull);
      expect(c.state.draft!.amountMinor.isMissing, isTrue);
      expect(c.state.draft!.currency, Currency.usd);
    });

    test('confirm sans champs complets : refus, rien persisté (R1.7)',
        () async {
      final c = controller()..beginManualEntry();
      await c.confirm();

      expect(c.state.hasFieldErrors, isTrue);
      expect(c.state.draft, isNotNull); // valeurs conservées
      expect(await expenseCount(), 0);
      expect(await pendingSyncCount(), 0);
    });

    test('édition puis confirm : persistance + File_Sync (R2.5, R1.3)',
        () async {
      final c = controller()
        ..beginManualEntry()
        ..setAmountMinor(1500)
        ..selectCategory(ExpenseCategory.loyer)
        ..setDescription('Loyer du mois');

      // Avant confirmation : rien persisté (R2.7).
      expect(await expenseCount(), 0);

      await c.confirm();

      expect(c.state.isSaved, isTrue);
      expect(c.state.savedDepense, isNotNull);
      expect(c.state.savedDepense!.amountMinor, 1500);
      expect(c.state.savedDepense!.category, ExpenseCategory.loyer);
      expect(await expenseCount(), 1);
      expect(await pendingSyncCount(), 1); // exactement une entrée (R1.3)
    });

    test('cancel abandonne le brouillon sans persister (R2.6)', () async {
      final c = controller()
        ..beginManualEntry()
        ..setAmountMinor(500)
        ..selectCategory(ExpenseCategory.transport)
        ..cancel();

      expect(c.state.phase, ExpenseEntryPhase.idle);
      expect(c.state.draft, isNull);
      expect(await expenseCount(), 0);
      expect(await pendingSyncCount(), 0);
    });
  });

  group('ExpenseVoiceController — saisie vocale (Flux_Gatekeeper)', () {
    ExpenseVoiceController controller() => ExpenseVoiceController(
          repository: repo,
          scopeOf: () => scope,
          defaultCurrency: Currency.cdf,
        );

    test('submitTranscript extrait montant/devise/catégorie (R2.2)', () {
      final c = controller()..submitTranscript('j’ai payé 5 dollars de transport');

      expect(c.state.phase, ExpenseEntryPhase.editing);
      final draft = c.state.draft!;
      expect(draft.amountMinor.valueOrNull, 500);
      expect(draft.currency, Currency.usd);
      expect(draft.category.valueOrNull, ExpenseCategory.transport);
    });

    test('transcription vide : message FR, aucun brouillon (R2.2)', () {
      final c = controller()..submitTranscript('   ');
      expect(c.state.draft, isNull);
      expect(c.state.message, ExpenseVoiceController.emptyTranscriptMessage);
    });

    test('confirmation vocale « confirmer » persiste la Depense (R2.4, R2.5)',
        () async {
      final c = controller()
        ..submitTranscript('j’ai payé 5 dollars de transport');

      // Pas de persistance tant que pas confirmé (R2.7).
      expect(await expenseCount(), 0);

      await c.onConfirmationTranscript('confirmer');

      expect(c.state.isSaved, isTrue);
      expect(await expenseCount(), 1);
    });

    test('commande non reconnue : aucun commit, brouillon conservé (R2.7)',
        () async {
      final c = controller()
        ..submitTranscript('j’ai payé 5 dollars de transport');
      await c.onConfirmationTranscript('euh je ne sais pas');

      expect(c.state.draft, isNotNull);
      expect(c.state.message, ExpenseVoiceController.voiceCommandsHelpMessage);
      expect(await expenseCount(), 0);
    });

    test('confirmation vocale « annuler » abandonne le brouillon (R2.6)',
        () async {
      final c = controller()
        ..submitTranscript('j’ai payé 5 dollars de transport');
      await c.onConfirmationTranscript('annuler');

      expect(c.state.phase, ExpenseEntryPhase.idle);
      expect(c.state.draft, isNull);
      expect(await expenseCount(), 0);
    });
  });

  group('ExpenseOcrController — pré-remplissage OCR + File_OCR', () {
    ExpenseOcrController controller(ReceiptOcrService ocr) =>
        ExpenseOcrController(
          repository: repo,
          scopeOf: () => scope,
          defaultCurrency: Currency.usd,
          ocrService: ocr,
          ocrQueue: queue,
        );

    const validCapture = OcrReceiptCapture(
      localImagePath: '/tmp/recu.jpg',
      sizeBytes: 1024,
      mimeTypeOrExtension: 'image/jpeg',
    );

    test('hors réseau : enqueue File_OCR + message FR non bloquant (R3.4)',
        () async {
      final c = controller(
        _FakeReceiptOcr((_) async => const ReceiptOcrExtraction()),
      );

      await c.captureReceipt(validCapture, online: false);

      expect(c.state.phase, ExpenseEntryPhase.offlineQueued);
      expect(c.state.message, ExpenseOcrController.offlineQueuedMessage);
      // Demande conservée en File_OCR persistante (R20.1), rien persisté.
      expect(await queue.pending(scope), hasLength(1));
      expect(await expenseCount(), 0);
    });

    test('en ligne, extraction réussie : brouillon pré-rempli + retrait file '
        '(R3.2, R20.3)', () async {
      final c = controller(
        _FakeReceiptOcr(
          (_) async =>
              const ReceiptOcrExtraction(amountMinor: 2599, supplier: 'SNEL'),
        ),
      );

      await c.captureReceipt(validCapture, online: true);

      expect(c.state.phase, ExpenseEntryPhase.editing);
      final draft = c.state.draft!;
      expect(draft.amountMinor.valueOrNull, 2599);
      expect(draft.currency, Currency.usd);
      expect(draft.description.valueOrNull, 'SNEL');
      // Succès ⇒ demande retirée de la File_OCR (R20.3).
      expect(await queue.pending(scope), isEmpty);
      // Toujours rien persisté avant confirmation explicite (R3.8).
      expect(await expenseCount(), 0);

      await c.confirm();
      expect(c.state.isSaved, isTrue);
      expect(await expenseCount(), 1);
    });

    test('en ligne, erreur/timeout : conservation pour retry + message FR '
        '(R3.6, R20.4)', () async {
      final c = controller(
        _FakeReceiptOcr((_) async => throw StateError('boom')),
      );

      await c.captureReceipt(validCapture, online: true);

      expect(c.state.phase, ExpenseEntryPhase.editing);
      expect(c.state.draft!.amountMinor.isMissing, isTrue);
      expect(c.state.message, ExpenseOcrController.retryQueuedMessage);
      // Demande CONSERVÉE en File_OCR pour rejeu (R20.4).
      expect(await queue.pending(scope), hasLength(1));
    });

    test('en ligne, aucun montant : brouillon « à compléter » + conservation '
        '(R3.5, R20.4)', () async {
      final c = controller(
        _FakeReceiptOcr(
          (_) async => const ReceiptOcrExtraction(supplier: 'Boutique X'),
        ),
      );

      await c.captureReceipt(validCapture, online: true);

      expect(c.state.phase, ExpenseEntryPhase.editing);
      expect(c.state.draft!.amountMinor.isMissing, isTrue);
      expect(c.state.draft!.description.valueOrNull, 'Boutique X');
      expect(c.state.message, ExpenseOcrController.noAmountMessage);
      expect(await queue.pending(scope), hasLength(1));
    });

    test('Recu de format non pris en charge : rejet, aucune file, aucun '
        'brouillon (R3.7)', () async {
      final c = controller(
        _FakeReceiptOcr((_) async => const ReceiptOcrExtraction()),
      );

      await c.captureReceipt(
        const OcrReceiptCapture(
          localImagePath: '/tmp/recu.pdf',
          sizeBytes: 1024,
          mimeTypeOrExtension: 'application/pdf',
        ),
        online: true,
      );

      expect(c.state.draft, isNull);
      expect(c.state.message, isNotNull);
      expect(await queue.pending(scope), isEmpty);
      expect(await expenseCount(), 0);
    });
  });
}
