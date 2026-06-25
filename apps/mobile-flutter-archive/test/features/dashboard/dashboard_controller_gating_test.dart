import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/auth/rbac_gate.dart';
import 'package:opaysbiz/core/data/tenant_scope.dart';
import 'package:opaysbiz/core/providers.dart';
import 'package:opaysbiz/features/admin/stores/application/store_selector_controller.dart';
import 'package:opaysbiz/features/dashboard/application/dashboard_controller.dart';
import 'package:opaysbiz/features/dashboard/domain/dashboard_layout.dart';
import 'package:opaysbiz/features/intelligence/application/feature_gating_controller.dart';
import 'package:opaysbiz/features/intelligence/domain/subscription_view.dart';

/// Faux contrôleur de gating : renvoie une [SubscriptionView] fixe, sans I/O
/// (réutilise le `FeatureGatingController` existant — tâche 10.3).
class _FakeGatingController extends FeatureGatingController {
  _FakeGatingController(this._view);

  final SubscriptionView _view;

  @override
  Future<SubscriptionView> build() async => _view;
}

ProviderContainer _container({
  required MerchantRole? role,
  required SubscriptionView view,
}) {
  return ProviderContainer(
    overrides: [
      currentRoleProvider.overrideWithValue(role),
      tenantScopeProvider.overrideWithValue(
        TenantScope(tenantId: 'boss-1', storeId: 'store-1'),
      ),
      featureGatingControllerProvider
          .overrideWith(() => _FakeGatingController(view)),
    ],
  );
}

/// Lit le layout en attendant que l'`AsyncValue` soit résolu.
Future<DashboardLayout> _resolveLayout(ProviderContainer container) async {
  // Force la construction du provider de gating asynchrone, puis attend sa valeur.
  await container.read(featureGatingControllerProvider.future);
  final async = container.read(dashboardLayoutProvider);
  return async.requireValue;
}

void main() {
  group('dashboardLayoutProvider — branchement du Feature_Gating (R10.4, R10.5)',
      () {
    test(
        'marque verrouillée une action hors plan tout en la conservant (R10.5)',
        () async {
      final container = _container(
        role: MerchantRole.proprietaire,
        view: const SubscriptionView(
          plan: 'GRATUIT',
          lockedFeatures: {kFeatureAiAssistant},
        ),
      );
      addTearDown(container.dispose);

      final layout = await _resolveLayout(container);

      final assistant = layout.primaryActions.firstWhere(
        (a) => a.id == DashboardActionId.assistantTransversal,
      );
      expect(assistant.locked, isTrue,
          reason: 'hors plan ⇒ verrouillée + invite de mise à niveau');
    });

    test('laisse déverrouillée une action incluse dans le plan (R10.4)',
        () async {
      final container = _container(
        role: MerchantRole.proprietaire,
        view: const SubscriptionView(
          plan: 'PRO',
          // Aucune fonctionnalité verrouillée : tout est inclus.
        ),
      );
      addTearDown(container.dispose);

      final layout = await _resolveLayout(container);

      final assistant = layout.primaryActions.firstWhere(
        (a) => a.id == DashboardActionId.assistantTransversal,
      );
      expect(assistant.locked, isFalse);
    });

    test("renvoie un layout vide tant qu'aucun Role n'est résolu", () async {
      final container = _container(
        role: null,
        view: const SubscriptionView(plan: 'GRATUIT'),
      );
      addTearDown(container.dispose);

      final layout = await _resolveLayout(container);

      expect(layout.primaryActions, isEmpty);
      expect(layout.plusMenu, isEmpty);
    });
  });
}
