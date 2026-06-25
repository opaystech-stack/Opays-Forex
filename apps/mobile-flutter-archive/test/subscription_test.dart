import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/features/subscription/domain/subscription.dart';

void main() {
  group('PlanDefinition (Phase 12)', () {
    PlanDefinition free() => const PlanDefinition(
          code: 'FREE',
          name: 'Gratuit',
          priceMonthlyMinor: 0,
          currency: 'USD',
          features: [],
          maxStores: 1,
          maxUsers: 2,
          maxApiKeys: 0,
        );

    PlanDefinition enterprise() => const PlanDefinition(
          code: 'ENTERPRISE',
          name: 'Enterprise',
          priceMonthlyMinor: 9900,
          currency: 'USD',
          features: ['ai_agents', 'financial_services'],
          maxStores: -1,
          maxUsers: -1,
          maxApiKeys: -1,
        );

    test('includes reflète les fonctionnalités du plan', () {
      expect(free().includes('ai_agents'), isFalse);
      expect(enterprise().includes('ai_agents'), isTrue);
    });

    test('withinQuota : strictement sous la limite, illimite autorise toujours', () {
      expect(PlanDefinition.withinQuota(0, 1), isTrue);
      expect(PlanDefinition.withinQuota(1, 1), isFalse);
      expect(PlanDefinition.withinQuota(99, -1), isTrue);
    });
  });

  group('SubscriptionOverview.fromJson', () {
    test("parse le plan, le statut et l'usage", () {
      final overview = SubscriptionOverview.fromJson({
        'planCode': 'PRO',
        'status': 'ACTIVE',
        'usage': {'stores': 2, 'users': 4},
        'plan': {
          'code': 'PRO',
          'name': 'Pro',
          'priceMonthlyMinor': 2900,
          'currency': 'USD',
          'features': ['ai_assistant', 'whatsapp'],
          'maxStores': 5,
          'maxUsers': 15,
          'maxApiKeys': 3,
        },
      });
      expect(overview.planCode, 'PRO');
      expect(overview.suspended, isFalse);
      expect(overview.storesUsed, 2);
      expect(overview.usersUsed, 4);
      expect(overview.plan.includes('whatsapp'), isTrue);
    });

    test('détecte un compte suspendu', () {
      final overview = SubscriptionOverview.fromJson({
        'planCode': 'FREE',
        'status': 'SUSPENDED',
        'usage': {'stores': 1, 'users': 1},
        'plan': {
          'code': 'FREE',
          'name': 'Gratuit',
          'priceMonthlyMinor': 0,
          'currency': 'USD',
          'features': <String>[],
          'maxStores': 1,
          'maxUsers': 2,
          'maxApiKeys': 0,
        },
      });
      expect(overview.suspended, isTrue);
    });
  });

  group('QuotaUsage & quotaUsages (R8.6)', () {
    test('expose usage vs quota pour boutiques, utilisateurs et clés d\'API', () {
      final overview = SubscriptionOverview.fromJson({
        'planCode': 'PRO',
        'status': 'ACTIVE',
        'usage': {'stores': 5, 'users': 4, 'apiKeys': 1},
        'plan': {
          'code': 'PRO',
          'name': 'Pro',
          'priceMonthlyMinor': 2900,
          'currency': 'USD',
          'features': ['whatsapp'],
          'maxStores': 5,
          'maxUsers': 15,
          'maxApiKeys': 3,
        },
      });

      final usages = overview.quotaUsages;
      expect(usages.map((u) => u.label).toList(),
          ['Boutiques', 'Utilisateurs', "Clés d'API"]);
      expect(overview.apiKeysUsed, 1);

      final stores = usages[0];
      expect(stores.used, 5);
      expect(stores.limit, 5);
      expect(stores.atLimit, isTrue); // limite atteinte
      expect(stores.withinQuota, isFalse);
      expect(stores.ratio, 1.0);

      final users = usages[1];
      expect(users.atLimit, isFalse);
      expect(users.withinQuota, isTrue);
      expect(users.ratio, closeTo(4 / 15, 1e-9));
    });

    test('quota illimité (-1) : jamais atteint, jauge pleine', () {
      const usage = QuotaUsage(label: 'Boutiques', used: 99, limit: -1);
      expect(usage.unlimited, isTrue);
      expect(usage.atLimit, isFalse);
      expect(usage.withinQuota, isTrue);
      expect(usage.ratio, 1.0);
    });

    test("apiKeysUsed vaut 0 lorsque l'usage est absent du JSON", () {
      final overview = SubscriptionOverview.fromJson({
        'planCode': 'FREE',
        'status': 'ACTIVE',
        'usage': {'stores': 1, 'users': 1},
        'plan': {
          'code': 'FREE',
          'name': 'Gratuit',
          'priceMonthlyMinor': 0,
          'currency': 'USD',
          'features': <String>[],
          'maxStores': 1,
          'maxUsers': 2,
          'maxApiKeys': 0,
        },
      });
      expect(overview.apiKeysUsed, 0);
      expect(overview.quotaUsages.last.used, 0);
    });
  });
}
