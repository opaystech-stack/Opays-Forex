import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/auth/rbac_gate.dart';
import 'package:opaysbiz/core/providers.dart';
import 'package:opaysbiz/features/admin/employees/application/employee_management_visibility.dart';
import 'package:opaysbiz/features/admin/employees/presentation/employee_management_gate.dart';

/// Tests de la visibilité RBAC de la gestion des employés (tâche 7.3, R7.5).
///
/// Vérifient le câblage du Role de session ([currentRoleProvider]) sur la règle
/// pure [RbacGate] : la gestion des employés est visible/active **ssi** le Role
/// courant est Propriétaire, sinon masquée — y compris sans Role résolu (`null`).
ProviderContainer _containerWithRole(MerchantRole? role) {
  final container = ProviderContainer(
    overrides: [currentRoleProvider.overrideWithValue(role)],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  group('canManageEmployeesProvider (R7.5)', () {
    test('autorise uniquement le Propriétaire', () {
      expect(
        _containerWithRole(MerchantRole.proprietaire)
            .read(canManageEmployeesProvider),
        isTrue,
      );
    });

    test('masque la gestion pour tout autre Role', () {
      for (final role in MerchantRole.values
          .where((r) => r != MerchantRole.proprietaire)) {
        expect(
          _containerWithRole(role).read(canManageEmployeesProvider),
          isFalse,
          reason: '${role.wireName} ne doit pas gérer les employés',
        );
      }
    });

    test('masque la gestion sans Role résolu (session absente)', () {
      expect(
        _containerWithRole(null).read(canManageEmployeesProvider),
        isFalse,
      );
    });

    test('expose une FeatureVisibility cohérente pour le Propriétaire', () {
      final visibility = _containerWithRole(MerchantRole.proprietaire)
          .read(employeeManagementVisibilityProvider);
      expect(visibility.feature, AppFeature.employeeManagement);
      expect(visibility.allowed, isTrue);
      expect(visibility.shouldHide, isFalse);
    });
  });

  group('EmployeeManagementGate (R7.5)', () {
    Future<void> pumpGate(WidgetTester tester, MerchantRole? role) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [currentRoleProvider.overrideWithValue(role)],
          child: const Directionality(
            textDirection: TextDirection.ltr,
            child: EmployeeManagementGate(
              fallback: Text('masque'),
              child: Text('gestion-employes'),
            ),
          ),
        ),
      );
      await tester.pump();
    }

    testWidgets('rend la gestion pour le Propriétaire', (tester) async {
      await pumpGate(tester, MerchantRole.proprietaire);
      expect(find.text('gestion-employes'), findsOneWidget);
      expect(find.text('masque'), findsNothing);
    });

    testWidgets('masque la gestion pour un Caissier', (tester) async {
      await pumpGate(tester, MerchantRole.caissier);
      expect(find.text('gestion-employes'), findsNothing);
      expect(find.text('masque'), findsOneWidget);
    });

    testWidgets('masque la gestion sans Role (fallback vide par défaut)',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [currentRoleProvider.overrideWithValue(null)],
          child: const Directionality(
            textDirection: TextDirection.ltr,
            child: EmployeeManagementGate(child: Text('gestion-employes')),
          ),
        ),
      );
      await tester.pump();
      expect(find.text('gestion-employes'), findsNothing);
    });
  });
}
