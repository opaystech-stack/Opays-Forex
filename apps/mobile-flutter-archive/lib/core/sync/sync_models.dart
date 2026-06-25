/// Types d'entités synchronisables (alignés sur le backend).
enum SyncEntity {
  product,
  customer,
  sale,
  stockMovement,
  credit,
  creditPayment,

  /// Profil d'entreprise issu de l'onboarding documentaire (R12.5) : enregistré
  /// localement (Stockage_Local) puis enfilé en File_Sync comme toute autre
  /// modification locale.
  commerceProfile,

  /// Depense (Module_Depenses, R1.3) : persistée d'abord dans le Stockage_Local
  /// puis enfilée **exactement une fois** en File_Sync.
  expense,
}

String syncEntityWire(SyncEntity e) {
  switch (e) {
    case SyncEntity.product:
      return 'product';
    case SyncEntity.customer:
      return 'customer';
    case SyncEntity.sale:
      return 'sale';
    case SyncEntity.stockMovement:
      return 'stock_movement';
    case SyncEntity.credit:
      return 'credit';
    case SyncEntity.creditPayment:
      return 'credit_payment';
    case SyncEntity.commerceProfile:
      return 'commerce_profile';
    case SyncEntity.expense:
      return 'expense';
  }
}

/// Reconstruit un [SyncEntity] depuis sa représentation « wire » (réciproque de
/// [syncEntityWire]). Utilisé à la relecture de la File_Sync.
SyncEntity syncEntityFromWire(String wire) {
  switch (wire) {
    case 'product':
      return SyncEntity.product;
    case 'customer':
      return SyncEntity.customer;
    case 'sale':
      return SyncEntity.sale;
    case 'stock_movement':
      return SyncEntity.stockMovement;
    case 'credit':
      return SyncEntity.credit;
    case 'credit_payment':
      return SyncEntity.creditPayment;
    case 'commerce_profile':
      return SyncEntity.commerceProfile;
    case 'expense':
      return SyncEntity.expense;
    default:
      throw ArgumentError('Entité de sync inconnue: $wire');
  }
}

/// Une modification locale en attente de synchronisation (push).
class SyncChange {
  const SyncChange({
    required this.entity,
    required this.id,
    required this.updatedAt,
    required this.data,
  });

  final SyncEntity entity;
  final String id;
  final DateTime updatedAt;
  final Map<String, dynamic> data;

  Map<String, dynamic> toJson() => {
        'entity': syncEntityWire(entity),
        'id': id,
        'updatedAt': updatedAt.toUtc().toIso8601String(),
        'data': data,
      };
}

/// Résultat serveur pour une modification poussée.
class SyncChangeResult {
  const SyncChangeResult({
    required this.id,
    required this.entity,
    required this.status,
    this.conflictedFields = const [],
    this.needsReview = false,
  });

  factory SyncChangeResult.fromJson(Map<String, dynamic> json) => SyncChangeResult(
        id: json['id'] as String,
        entity: json['entity'] as String,
        status: json['status'] as String,
        conflictedFields:
            (json['conflictedFields'] as List<dynamic>?)?.cast<String>() ?? const [],
        needsReview: json['needsReview'] as bool? ?? false,
      );

  final String id;
  final String entity;
  final String status; // applied | skipped | conflict
  final List<String> conflictedFields;
  final bool needsReview;
}
