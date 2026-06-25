import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/features/subscription/data/subscription_repository.dart';

/// Adaptateur HTTP factice : renvoie une réponse canalisée par chemin, ou
/// échoue (réseau indisponible) pour exercer le repli offline-first.
class _FakeAdapter implements HttpClientAdapter {
  _FakeAdapter(this.handler);

  /// Associe les `RequestOptions` à un (statut, corps JSON). Lever une
  /// exception simule l'indisponibilité réseau.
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

/// Adaptateur qui échoue systématiquement → simule l'absence de réseau.
class _OfflineAdapter implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    throw DioException.connectionError(
      requestOptions: options,
      reason: 'offline',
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

void main() {
  group('SubscriptionRepository.current (R8.1, R8.6)', () {
    test('succès : GET /subscription, parse le plan et les quotas', () async {
      final adapter = _FakeAdapter(
        (_) => (
          status: 200,
          body: {
            'planCode': 'PRO',
            'status': 'ACTIVE',
            'usage': {'stores': 2, 'users': 4, 'apiKeys': 1},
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
          },
        ),
      );
      final repo = SubscriptionRepository(_clientWith(adapter));

      final overview = await repo.current();

      expect(adapter.lastRequest?.path, '/subscription');
      expect(adapter.lastRequest?.method, 'GET');
      expect(overview.planCode, 'PRO');
      expect(overview.storesUsed, 2);
      // R8.6 : limites d'usage vs quotas exposées.
      expect(
        overview.quotaUsages.map((u) => u.label).toList(),
        ['Boutiques', 'Utilisateurs', "Clés d'API"],
      );
      expect(overview.quotaUsages.first.limit, 5);
    });

    test('hors réseau : repli déterministe sur le plan pilote', () async {
      final repo = SubscriptionRepository(_clientWith(_OfflineAdapter()));

      final overview = await repo.current();

      expect(overview.planCode, 'ENTERPRISE');
      expect(overview.status, 'ACTIVE');
      expect(overview.quotaUsages, hasLength(3));
    });
  });

  group('SubscriptionRepository.plans (R8.2)', () {
    test('succès : GET /subscription/plans', () async {
      final adapter = _FakeAdapter(
        (_) => (
          status: 200,
          body: [
            {
              'code': 'FREE',
              'name': 'Gratuit',
              'priceMonthlyMinor': 0,
              'currency': 'USD',
              'features': <String>[],
              'maxStores': 1,
              'maxUsers': 2,
              'maxApiKeys': 0,
            },
          ],
        ),
      );
      final repo = SubscriptionRepository(_clientWith(adapter));

      final plans = await repo.plans();

      expect(adapter.lastRequest?.path, '/subscription/plans');
      expect(plans, hasLength(1));
      expect(plans.single.code, 'FREE');
    });

    test('hors réseau : repli sur le catalogue { Free, Pro, Enterprise }',
        () async {
      final repo = SubscriptionRepository(_clientWith(_OfflineAdapter()));

      final plans = await repo.plans();

      expect(
        plans.map((p) => p.code).toList(),
        ['FREE', 'PRO', 'ENTERPRISE'],
      );
    });
  });

  group('SubscriptionRepository.change (R8.4, R8.5)', () {
    test('succès : POST /subscription/change avec le code du plan', () async {
      final adapter = _FakeAdapter(
        (options) => (
          status: 200,
          body: {
            'planCode': 'PRO',
            'status': 'ACTIVE',
            'usage': {'stores': 1, 'users': 1, 'apiKeys': 0},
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
          },
        ),
      );
      final repo = SubscriptionRepository(_clientWith(adapter));

      final overview = await repo.change('PRO');

      expect(adapter.lastRequest?.path, '/subscription/change');
      expect(adapter.lastRequest?.method, 'POST');
      expect(adapter.lastRequest?.data, {'planCode': 'PRO'});
      expect(overview.planCode, 'PRO');
    });

    test('hors réseau : repli renvoie le plan demandé en ACTIVE', () async {
      final repo = SubscriptionRepository(_clientWith(_OfflineAdapter()));

      final overview = await repo.change('PRO');

      expect(overview.planCode, 'PRO');
      expect(overview.status, 'ACTIVE');
    });
  });
}
