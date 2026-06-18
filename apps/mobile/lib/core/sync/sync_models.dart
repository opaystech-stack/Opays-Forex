/// Types d'entités synchronisables (alignés sur le backend).
enum SyncEntity { product, customer, sale, stockMovement }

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
