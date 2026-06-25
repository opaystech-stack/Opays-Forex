import 'package:freezed_annotation/freezed_annotation.dart';

import '../../../domain/money.dart';
import 'expense_category.dart';

part 'depense.freezed.dart';

/// Depense — entité **immuable** d'une charge enregistrée par un Commercant
/// (Requirements 1.1, 1.2, 1.4).
///
/// Persistée en premier lieu dans le Stockage_Local (Drift/SQLCipher) puis
/// enfilée en File_Sync (offline-first strict). Le montant est porté par la
/// logique monétaire partagée [Money] (`amountMinor` entier + [Currency]) :
/// **aucune duplication** de logique monétaire (cf. design — principe 1/5).
///
/// Double cloisonnement non négociable : chaque Depense porte à la fois
/// [tenantId] (= Boss_ID) **et** [storeId] (= active_store_id) afin que le
/// filtre `(tenant_id == Boss_ID) AND (store_id == active_store_id)` puisse
/// s'appliquer côté mobile (`TenantScope`) et côté Backend
/// (`CloisonnementGuard`) — Requirements 1.4, 1.6.
@freezed
class Depense with _$Depense {
  /// Construit une Depense.
  ///
  /// Les invariants métier (montant 1..999 999 999 999, devise ∈ {USD, CDF},
  /// description ≤ 280) sont vérifiés par l'`ExpenseValidator` (Requirements
  /// 1.2, 1.7, 1.8, 1.9) avant la création/persistance ; cette entité reste un
  /// conteneur de données immuable.
  const factory Depense({
    /// Identifiant unique de la Depense (R1.1).
    required String id,

    /// Identifiant du Tenant propriétaire (= Boss_ID) — cloisonnement (R1.4).
    required String tenantId,

    /// Identifiant de la Boutique_Active (= active_store_id) — cloisonnement
    /// (R1.4).
    required String storeId,

    /// Montant en unités mineures de [currency] (entier, jamais flottant).
    /// Borné 1..999 999 999 999 par l'`ExpenseValidator` (R1.2).
    required int amountMinor,

    /// Devise du montant, parmi les devises supportées par [Money].
    /// Restreinte à { USD, CDF } par l'`ExpenseValidator` (R1.2).
    required Currency currency,

    /// Catégorie de la dépense (R1.9).
    required ExpenseCategory category,

    /// Description libre, d'au plus 280 caractères (R1.1).
    required String description,

    /// Horodatage de création en **UTC** (R1.1).
    required DateTime createdAt,
  }) = _Depense;

  const Depense._();

  /// Montant exposé comme value object [Money] partagé (aucune duplication de
  /// logique monétaire).
  Money get amount => Money.of(amountMinor, currency);
}
