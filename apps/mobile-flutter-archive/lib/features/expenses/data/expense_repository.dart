import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/tenant_scope.dart';
// La table Drift `Expenses` génère une classe-ligne `Expense` qui n'entre pas en
// collision avec l'entité domain `Depense` (nom distinct) ; aucun masquage
// nécessaire.
import '../../../core/db/app_database.dart';
import '../../../core/providers.dart';
import '../../../core/sync/local_write.dart';
import '../../../core/sync/sync_models.dart';
import '../../../domain/money.dart';
import '../domain/depense.dart';
import '../domain/expense_category.dart';
import '../domain/expense_draft.dart';
import '../domain/expense_validator.dart';

/// Résultat **immuable** d'une tentative d'enregistrement d'une Depense via
/// [ExpenseRepository.save].
///
/// Trois issues possibles, mutuellement exclusives :
///
/// - **succès** ([isSuccess] == true) : la [depense] persistée est exposée ;
/// - **invalide** ([errors] non vide) : la validation métier
///   (`ExpenseValidator`) a refusé la saisie (R1.7, R1.8, R1.9) ou la portée
///   d'isolation est incomplète (R1.4) ; aucune écriture locale, aucune entrée
///   File_Sync ; les valeurs saisies sont conservées par l'appelant ;
/// - **échec local** ([message] non nul, [errors] vide) : l'écriture dans le
///   Stockage_Local a échoué (R1.10) ; aucune entrée File_Sync n'a été créée
///   (transaction atomique annulée) ; les valeurs saisies sont conservées.
///
/// Le résultat ne lève jamais : il porte toujours un message **en français**
/// destiné à l'utilisateur lorsqu'il n'est pas un succès, conformément au
/// pilier offline-first (jamais d'exception réseau remontée à l'UI).
class ExpenseSaveResult {
  const ExpenseSaveResult._({
    this.depense,
    this.errors = const <ExpenseFieldError>[],
    this.message,
  });

  /// Succès : la [depense] a été persistée localement puis enfilée en File_Sync.
  factory ExpenseSaveResult.success(Depense depense) =>
      ExpenseSaveResult._(depense: depense);

  /// Refus de validation : la saisie est invalide (R1.7, R1.8, R1.9) ou la
  /// portée d'isolation est incomplète (R1.4). Les valeurs sont conservées.
  factory ExpenseSaveResult.invalid(List<ExpenseFieldError> errors) =>
      ExpenseSaveResult._(errors: List.unmodifiable(errors));

  /// Échec d'écriture locale (R1.10) : message FR, aucune entrée File_Sync.
  factory ExpenseSaveResult.localFailure(String message) =>
      ExpenseSaveResult._(message: message);

  /// La Depense persistée en cas de succès, sinon `null`.
  final Depense? depense;

  /// Erreurs de champ (champ + message FR) en cas de refus de validation.
  final List<ExpenseFieldError> errors;

  /// Message FR global (échec local, ou portée incomplète), sinon `null`.
  final String? message;

  /// `true` ssi la Depense a été persistée et enfilée avec succès.
  bool get isSuccess => depense != null;

  /// `true` ssi le refus provient de la validation métier (champs invalides).
  bool get isInvalid => errors.isNotEmpty;

  /// `true` ssi l'écriture locale a échoué (R1.10).
  bool get isLocalFailure => depense == null && errors.isEmpty && message != null;
}

/// ExpenseRepository — couche `data` offline-first du Module_Depenses (R1).
///
/// Définit le contrat de persistance et de lecture des Depense, indépendant de
/// l'implémentation de stockage (testabilité). Voir [DriftExpenseRepository]
/// pour l'implémentation Drift/SQLCipher.
abstract class ExpenseRepository {
  /// Persiste une Depense **d'abord** dans le Stockage_Local (< 1 s, R1.1) PUIS
  /// l'enfile **exactement une fois** en File_Sync (R1.3), de façon atomique.
  ///
  /// La Depense est attribuée à la Boutique_Active et au Tenant authentifié via
  /// [scope] (`storeId = active_store_id`, `tenantId = Boss_ID`, R1.4).
  ///
  /// En cas d'échec d'écriture locale, **aucune** entrée File_Sync n'est créée,
  /// les valeurs saisies sont conservées et un message FR est retourné (R1.10).
  Future<ExpenseSaveResult> save(ExpenseDraft draft, TenantScope scope);

  /// Liste les Depense restreintes par le Cloisonnement de [scope]
  /// (`tenant_id == Boss_ID` ET `store_id == active_store_id`, R1.6).
  Future<List<Depense>> list(TenantScope scope);
}

/// DriftExpenseRepository — implémentation offline-first de [ExpenseRepository]
/// adossée au Stockage_Local Drift/SQLCipher et au Gatekeeper d'écriture
/// [LocalWrite] (transaction atomique écriture locale + mise en File_Sync).
///
/// ## Offline-first (pilier non négociable)
/// La Depense est persistée **d'abord** dans le Stockage_Local puis mise en
/// File_Sync via [LocalWrite.commitOne]. Aucune dépendance réseau, jamais
/// d'écran « connexion requise » ni de chargement bloquant (R1.1, R1.5). La
/// synchronisation Backend est assurée plus tard, de façon transparente, par le
/// `SyncClient` à partir des entrées `PendingSync` (entité `expense`) enfilées
/// ici.
///
/// ## Exactement une mise en File_Sync (R1.3)
/// [LocalWrite.commitOne] garantit, dans **une seule transaction**, l'insertion
/// de la Depense ET l'enfilement d'exactement une entrée `PendingSync` pour
/// l'`id` de la Depense (anti-doublon par clé stable). Soit les deux réussissent,
/// soit aucune n'est appliquée : il est impossible d'avoir une Depense locale
/// sans son entrée de sync (ou l'inverse).
///
/// ## Échec d'écriture locale (R1.10)
/// Toute exception levée pendant l'écriture locale annule la transaction
/// (rollback) : aucune entrée File_Sync n'est créée. L'exception est convertie
/// en [ExpenseSaveResult.localFailure] (message FR), les valeurs saisies étant
/// conservées par l'appelant.
///
/// ## Isolation multi-tenant / multi-boutique (R1.4, R1.6)
/// L'attribution (`tenantId`/`storeId`) et le filtrage des lectures passent par
/// l'unique [TenantScope] partagé (défense en profondeur, OWASP A01). Aucune
/// Depense d'un autre Tenant ou d'une autre Boutique n'est jamais écrite ni
/// retournée.
///
/// ## Validation métier
/// La validation des champs (montant 1..999 999 999 999, devise ∈ {USD, CDF},
/// catégorie, description ≤ 280) est déléguée à l'[ExpenseValidator] (domain
/// pur, R1.2, R1.7, R1.8, R1.9) AVANT toute écriture : une saisie invalide n'est
/// jamais persistée et aucune entrée File_Sync n'est créée.
class DriftExpenseRepository implements ExpenseRepository {
  DriftExpenseRepository(
    this._db,
    this._localWrite, {
    ExpenseValidator validator = const ExpenseValidator(),
  }) : _validator = validator;

  final AppDatabase _db;
  final LocalWrite _localWrite;
  final ExpenseValidator _validator;

  @override
  Future<ExpenseSaveResult> save(ExpenseDraft draft, TenantScope scope) async {
    // 1. Attribution obligatoire AVANT toute écriture (R1.4). La portée doit
    // résoudre à la fois le Tenant authentifié ET la Boutique_Active ; sinon on
    // refuse sans rien persister, en conservant les valeurs saisies.
    if (!scope.hasTenant) {
      return ExpenseSaveResult.localFailure(
        "Aucun commerce authentifié : impossible d'enregistrer la dépense.",
      );
    }
    if (!scope.hasActiveStore) {
      return ExpenseSaveResult.localFailure(
        'Aucune boutique active sélectionnée : '
        "impossible d'enregistrer la dépense.",
      );
    }

    // 2. Résolution des champs du brouillon (en mémoire, R2.7).
    final amountMinor = draft.amountMinor.valueOrNull;
    final category = draft.category.valueOrNull;
    final description = draft.description.valueOrNull ?? '';

    // 3. Validation métier déterministe AVANT écriture (R1.2, R1.7, R1.8, R1.9).
    // Une saisie invalide n'est jamais persistée ni enfilée ; les valeurs sont
    // conservées par l'appelant.
    final validation = _validator.validate(
      amountMinor: amountMinor,
      currency: draft.currency,
      category: category,
      description: description,
    );
    if (!validation.isValid) {
      return ExpenseSaveResult.invalid(validation.errors);
    }

    // À ce stade, la validation garantit la présence et la validité des champs.
    final depense = Depense(
      id: _localWrite.newId(),
      tenantId: scope.tenantId,
      storeId: scope.storeId,
      amountMinor: amountMinor!,
      currency: draft.currency,
      category: category!,
      description: description,
      createdAt: DateTime.now().toUtc(),
    );

    // 4. Écriture locale d'abord (< 1 s, R1.1) PUIS mise en File_Sync
    // exactement une fois (R1.3), de façon atomique. Un échec d'écriture locale
    // annule la transaction : aucune entrée File_Sync (R1.10).
    try {
      await _localWrite.commitOne(
        write: () => _db.into(_db.expenses).insert(
              ExpensesCompanion.insert(
                id: depense.id,
                tenantId: depense.tenantId,
                storeId: depense.storeId,
                amountMinor: depense.amountMinor,
                currency: currencyCode(depense.currency),
                category: expenseCategoryCode(depense.category),
                description: Value(depense.description),
                createdAt: depense.createdAt,
              ),
            ),
        entity: SyncEntity.expense,
        id: depense.id,
        updatedAt: depense.createdAt,
        data: <String, dynamic>{
          'id': depense.id,
          'tenantId': depense.tenantId,
          'storeId': depense.storeId,
          'amountMinor': depense.amountMinor,
          'currency': currencyCode(depense.currency),
          'category': expenseCategoryCode(depense.category),
          'description': depense.description,
          'createdAt': depense.createdAt.toIso8601String(),
        },
      );
    } catch (_) {
      // R1.10 : échec d'écriture locale ⇒ pas d'enqueue (rollback atomique),
      // valeurs conservées, message FR. On ne divulgue jamais le détail
      // technique de l'erreur à l'utilisateur.
      return ExpenseSaveResult.localFailure(
        "Échec de l'enregistrement local de la dépense. "
        'Veuillez réessayer ; vos informations ont été conservées.',
      );
    }

    return ExpenseSaveResult.success(depense);
  }

  @override
  Future<List<Depense>> list(TenantScope scope) async {
    // Lecture scopée par Boutique : tant que le Tenant + la Boutique_Active ne
    // sont pas résolus, on ne retourne rien (R1.6).
    if (!scope.isStoreScoped) return const <Depense>[];

    final rows = await (_db.select(_db.expenses)
          ..where(
            (t) =>
                t.tenantId.equals(scope.tenantId) &
                t.storeId.equals(scope.storeId),
          )
          ..orderBy([
            (t) => OrderingTerm(
                  expression: t.createdAt,
                  mode: OrderingMode.desc,
                ),
          ]))
        .get();

    final depenses = rows.map(_fromRow);

    // Défense en profondeur via le [TenantScope] partagé (OWASP A01) : la requête
    // SQL filtre déjà par (tenantId, storeId), ce double filtre en mémoire écarte
    // une seconde fois toute Depense d'un autre Tenant ou d'une autre Boutique
    // (R1.6).
    final byTenant = scope.retainByTenant(depenses, (d) => d.tenantId);
    return scope.retainByStore(byTenant, (d) => d.storeId);
  }

  /// Reconstruit l'entité domain immuable [Depense] depuis une ligne Drift.
  ///
  /// La devise et la catégorie sont reconstruites depuis leurs codes canoniques
  /// persistés (`currencyFromCode`, `expenseCategoryFromCode`).
  Depense _fromRow(Expense row) {
    return Depense(
      id: row.id,
      tenantId: row.tenantId,
      storeId: row.storeId,
      amountMinor: row.amountMinor,
      currency: currencyFromCode(row.currency),
      category: expenseCategoryFromCode(row.category),
      description: row.description,
      createdAt: row.createdAt,
    );
  }
}

/// Provider du [ExpenseRepository], adossé au Stockage_Local Drift partagé et au
/// Gatekeeper d'écriture [LocalWrite].
///
/// La portée d'isolation ([TenantScope]) est passée explicitement à `save`/`list`
/// par l'appelant ; voir le `tenantScopeProvider` partagé pour la résolution
/// courante (Tenant authentifié + Boutique_Active).
final expenseRepositoryProvider = Provider<ExpenseRepository>((ref) {
  final db = ref.watch(appDatabaseProvider);
  return DriftExpenseRepository(db, LocalWrite(db));
});
