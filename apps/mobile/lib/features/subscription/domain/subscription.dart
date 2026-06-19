// Modèles d'abonnement (miroir Dart du backend — Phase 12).
//
// Le plan d'abonnement détermine les fonctionnalités payantes accessibles
// (gating). Le backend reste la source de vérité ; ces modèles servent à
// l'affichage et au repli offline déterministe.

/// Définition immuable d'un plan (miroir de `PlanDefinition`).
class PlanDefinition {
  const PlanDefinition({
    required this.code,
    required this.name,
    required this.priceMonthlyMinor,
    required this.currency,
    required this.features,
    required this.maxStores,
    required this.maxUsers,
    required this.maxApiKeys,
  });

  factory PlanDefinition.fromJson(Map<String, dynamic> json) => PlanDefinition(
        code: json['code'] as String,
        name: json['name'] as String,
        priceMonthlyMinor: json['priceMonthlyMinor'] as int,
        currency: json['currency'] as String? ?? 'USD',
        features: (json['features'] as List<dynamic>? ?? const [])
            .cast<String>()
            .toList(growable: false),
        maxStores: json['maxStores'] as int,
        maxUsers: json['maxUsers'] as int,
        maxApiKeys: json['maxApiKeys'] as int,
      );

  final String code;
  final String name;
  final int priceMonthlyMinor;
  final String currency;
  final List<String> features;
  final int maxStores;
  final int maxUsers;
  final int maxApiKeys;

  bool includes(String feature) => features.contains(feature);

  /// `true` si le quota `limit` (`-1` = illimité) couvre encore l'usage `used`.
  static bool withinQuota(int used, int limit) => limit == -1 || used < limit;

  @override
  bool operator ==(Object other) =>
      other is PlanDefinition && other.code == code;

  @override
  int get hashCode => code.hashCode;
}

/// Aperçu de l'abonnement courant (miroir de `SubscriptionOverview`).
class SubscriptionOverview {
  const SubscriptionOverview({
    required this.planCode,
    required this.plan,
    required this.status,
    required this.storesUsed,
    required this.usersUsed,
  });

  factory SubscriptionOverview.fromJson(Map<String, dynamic> json) {
    final usage = json['usage'] as Map<String, dynamic>? ?? const {};
    return SubscriptionOverview(
      planCode: json['planCode'] as String,
      plan: PlanDefinition.fromJson(json['plan'] as Map<String, dynamic>),
      status: json['status'] as String? ?? 'ACTIVE',
      storesUsed: usage['stores'] as int? ?? 0,
      usersUsed: usage['users'] as int? ?? 0,
    );
  }

  final String planCode;
  final PlanDefinition plan;
  final String status;
  final int storesUsed;
  final int usersUsed;

  bool get suspended => status == 'SUSPENDED';
}

/// Libellés lisibles des fonctionnalités (miroir de `FEATURE_LABELS`).
const Map<String, String> kFeatureLabels = {
  'multi_store': 'Multi-boutiques',
  'ai_assistant': 'Assistant IA',
  'ai_agents': 'Agents IA autonomes',
  'whatsapp': 'Canal WhatsApp',
  'public_api': 'API publique & clés',
  'webhooks': 'Webhooks sortants',
  'financial_services': 'Services financiers',
  'advanced_reports': 'Rapports avancés',
};

const List<String> kAllFeatureKeys = [
  'multi_store',
  'ai_assistant',
  'ai_agents',
  'whatsapp',
  'public_api',
  'webhooks',
  'financial_services',
  'advanced_reports',
];
