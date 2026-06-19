import '../../../core/network/api_client.dart';
import '../domain/subscription.dart';

/// Couche data des abonnements (Phase 12).
///
/// Offline-first : tente l'appel REST puis, en cas d'indisponibilité réseau,
/// retombe sur un aperçu déterministe local (plan ENTERPRISE pilote par défaut),
/// cohérent avec `docs/phase_12_spec.md`.
class SubscriptionRepository {
  SubscriptionRepository(this._api);

  final ApiClient _api;

  /// Abonnement courant — `GET /subscription`.
  Future<SubscriptionOverview> fetchOverview() async {
    try {
      final res = await _api.dio.get<Map<String, dynamic>>('/subscription');
      return SubscriptionOverview.fromJson(res.data ?? const {});
    } on Exception {
      return _stubOverview();
    }
  }

  /// Catalogue des plans — `GET /subscription/plans`.
  Future<List<PlanDefinition>> fetchPlans() async {
    try {
      final res = await _api.dio.get<List<dynamic>>('/subscription/plans');
      return (res.data ?? const [])
          .cast<Map<String, dynamic>>()
          .map(PlanDefinition.fromJson)
          .toList();
    } on Exception {
      return _stubPlans();
    }
  }

  /// Changement de plan — `POST /subscription/change`.
  Future<SubscriptionOverview> changePlan(String planCode) async {
    try {
      final res = await _api.dio.post<Map<String, dynamic>>(
        '/subscription/change',
        data: {'planCode': planCode},
      );
      return SubscriptionOverview.fromJson(res.data ?? const {});
    } on Exception {
      final plans = _stubPlans();
      final plan = plans.firstWhere(
        (p) => p.code == planCode,
        orElse: () => plans.last,
      );
      return SubscriptionOverview(
        planCode: plan.code,
        plan: plan,
        status: 'ACTIVE',
        storesUsed: 1,
        usersUsed: 1,
      );
    }
  }

  List<PlanDefinition> _stubPlans() => const [
        PlanDefinition(
          code: 'FREE',
          name: 'Gratuit',
          priceMonthlyMinor: 0,
          currency: 'USD',
          features: [],
          maxStores: 1,
          maxUsers: 2,
          maxApiKeys: 0,
        ),
        PlanDefinition(
          code: 'PRO',
          name: 'Pro',
          priceMonthlyMinor: 2900,
          currency: 'USD',
          features: ['multi_store', 'ai_assistant', 'whatsapp', 'advanced_reports'],
          maxStores: 5,
          maxUsers: 15,
          maxApiKeys: 3,
        ),
        PlanDefinition(
          code: 'ENTERPRISE',
          name: 'Enterprise',
          priceMonthlyMinor: 9900,
          currency: 'USD',
          features: [
            'multi_store',
            'ai_assistant',
            'ai_agents',
            'whatsapp',
            'public_api',
            'webhooks',
            'financial_services',
            'advanced_reports',
          ],
          maxStores: -1,
          maxUsers: -1,
          maxApiKeys: -1,
        ),
      ];

  SubscriptionOverview _stubOverview() {
    final enterprise = _stubPlans().last;
    return SubscriptionOverview(
      planCode: enterprise.code,
      plan: enterprise,
      status: 'ACTIVE',
      storesUsed: 1,
      usersUsed: 1,
    );
  }
}
