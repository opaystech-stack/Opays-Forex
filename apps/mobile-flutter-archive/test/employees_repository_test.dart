import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/auth/rbac_gate.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/features/admin/employees/data/employees_repository.dart';

/// Adaptateur HTTP factice : renvoie une réponse canalisée selon la requête.
class _FakeAdapter implements HttpClientAdapter {
  _FakeAdapter(this.handler);

  final ({int status, dynamic body}) Function(RequestOptions) handler;

  RequestOptions? lastRequest;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastRequest = options;
    final res = handler(options);
    return ResponseBody.fromString(
      jsonEncode(res.body),
      res.status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

ApiClient _clientWith(HttpClientAdapter adapter) {
  final client = ApiClient(baseUrl: 'http://localhost:3000');
  client.dio.httpClientAdapter = adapter;
  return client;
}

Map<String, dynamic> _employeeJson({
  required String id,
  required String tenantId,
  String position = 'CAISSIER',
  String name = 'Amani',
}) =>
    {
      'id': id,
      'tenantId': tenantId,
      'name': name,
      'position': position,
      'phone': '+243810000000',
      'storeId': 'store-1',
      'active': true,
    };

void main() {
  group('EmployeesRepository.list (R7.1, R7.6)', () {
    test('GET /employees et résout le Role depuis position', () async {
      final adapter = _FakeAdapter(
        (_) => (
          status: 200,
          body: [_employeeJson(id: 'e1', tenantId: 't-1')],
        ),
      );
      final repo = EmployeesRepository(_clientWith(adapter));

      final employees = await repo.list(tenantId: 't-1');

      expect(adapter.lastRequest?.path, '/employees');
      expect(adapter.lastRequest?.method, 'GET');
      expect(employees, hasLength(1));
      expect(employees.single.id, 'e1');
      expect(employees.single.role, MerchantRole.caissier);
    });

    test("écarte les employés d'un autre Tenant (isolation, R7.6)", () async {
      final adapter = _FakeAdapter(
        (_) => (
          status: 200,
          body: [
            _employeeJson(id: 'e1', tenantId: 't-1'),
            _employeeJson(id: 'e2', tenantId: 't-2'),
          ],
        ),
      );
      final repo = EmployeesRepository(_clientWith(adapter));

      final employees = await repo.list(tenantId: 't-1');

      expect(employees.map((e) => e.id), ['e1']);
    });

    test('tenantId vide → liste vide sans appel', () async {
      final adapter = _FakeAdapter((_) => (status: 200, body: const <dynamic>[]));
      final repo = EmployeesRepository(_clientWith(adapter));

      final employees = await repo.list(tenantId: '');

      expect(employees, isEmpty);
      expect(adapter.lastRequest, isNull);
    });
  });

  group('EmployeesRepository.create (R7.2)', () {
    test('POST /employees avec le Role sérialisé en position', () async {
      final adapter = _FakeAdapter(
        (_) => (status: 201, body: _employeeJson(id: 'e9', tenantId: 't-1')),
      );
      final repo = EmployeesRepository(_clientWith(adapter));

      final created = await repo.create(
        MerchantRole.caissier,
        name: 'Amani',
        phone: '+243810000000',
        storeId: 'store-1',
      );

      expect(adapter.lastRequest?.path, '/employees');
      expect(adapter.lastRequest?.method, 'POST');
      final data = adapter.lastRequest?.data as Map<String, dynamic>;
      expect(data['name'], 'Amani');
      expect(data['position'], 'CAISSIER');
      expect(data['storeId'], 'store-1');
      expect(created.role, MerchantRole.caissier);
    });

    test('rejette un Role non assignable', () async {
      final adapter = _FakeAdapter((_) => (status: 201, body: const <String, dynamic>{}));
      final repo = EmployeesRepository(_clientWith(adapter));

      expect(
        () => repo.create(MerchantRole.proprietaire, name: 'Bob'),
        throwsArgumentError,
      );
      expect(adapter.lastRequest, isNull);
    });

    test('rejette un nom vide', () async {
      final adapter = _FakeAdapter((_) => (status: 201, body: const <String, dynamic>{}));
      final repo = EmployeesRepository(_clientWith(adapter));

      expect(
        () => repo.create(MerchantRole.caissier, name: '   '),
        throwsArgumentError,
      );
    });
  });

  group('EmployeesRepository.updateRole (R7.3)', () {
    test('PATCH /employees/:id avec le nouveau Role en position', () async {
      final adapter = _FakeAdapter(
        (_) => (
          status: 200,
          body: _employeeJson(id: 'e9', tenantId: 't-1', position: 'GESTIONNAIRE'),
        ),
      );
      final repo = EmployeesRepository(_clientWith(adapter));

      final updated = await repo.updateRole('e9', MerchantRole.gestionnaire);

      expect(adapter.lastRequest?.path, '/employees/e9');
      expect(adapter.lastRequest?.method, 'PATCH');
      expect(
        (adapter.lastRequest?.data as Map<String, dynamic>)['position'],
        'GESTIONNAIRE',
      );
      expect(updated.role, MerchantRole.gestionnaire);
    });

    test('rejette un identifiant vide', () async {
      final adapter = _FakeAdapter((_) => (status: 200, body: const <String, dynamic>{}));
      final repo = EmployeesRepository(_clientWith(adapter));

      expect(
        () => repo.updateRole('', MerchantRole.caissier),
        throwsArgumentError,
      );
    });
  });
}
