import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/features/order_links/data/order_link_repository.dart';
import 'package:opaysbiz/features/order_links/domain/order_link.dart';

/// Adaptateur HTTP factice : renvoie un (statut, corps JSON) par requête et
/// mémorise la dernière requête pour inspection.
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
  group('OrderLinkRepository.create (R12.1, R12.2, R12.5)', () {
    test('succès : POST /stores/order-links borné à la Boutique_Active',
        () async {
      final adapter = _FakeAdapter(
        (_) => (
          status: 201,
          body: {
            'linkId': 'link-1',
            'url': 'http://localhost:3001/order/link-1',
          },
        ),
      );
      final repo = OrderLinkRepository(_clientWith(adapter), storeId: 'store-A');

      final created = await repo.create('prod-1');

      expect(adapter.lastRequest?.path, '/stores/order-links');
      expect(adapter.lastRequest?.method, 'POST');
      // R12.5 : la génération embarque la Boutique_Active.
      expect(
        adapter.lastRequest?.data,
        {'productId': 'prod-1', 'storeId': 'store-A'},
      );
      expect(created.linkId, 'link-1');
      expect(created.url, 'http://localhost:3001/order/link-1');
    });

    test('sans Boutique_Active : refuse la génération (R12.5)', () async {
      final adapter = _FakeAdapter((_) => (status: 201, body: const <String, dynamic>{}));
      final repo = OrderLinkRepository(_clientWith(adapter), storeId: '');

      expect(() => repo.create('prod-1'), throwsA(isA<OrderLinkException>()));
      // Aucun appel réseau ne doit avoir lieu.
      expect(adapter.lastRequest, isNull);
    });

    test('productId vide : ArgumentError', () async {
      final adapter = _FakeAdapter((_) => (status: 201, body: const <String, dynamic>{}));
      final repo = OrderLinkRepository(_clientWith(adapter), storeId: 'store-A');

      expect(() => repo.create('   '), throwsA(isA<ArgumentError>()));
    });

    test('échec Backend : OrderLinkException avec message français (R12.4)',
        () async {
      final repo =
          OrderLinkRepository(_clientWith(_OfflineAdapter()), storeId: 'store-A');

      await expectLater(
        repo.create('prod-1'),
        throwsA(
          isA<OrderLinkException>().having(
            (e) => e.message,
            'message',
            isNotEmpty,
          ),
        ),
      );
    });
  });

  group('OrderLinkRepository.listMine (R12.3)', () {
    test('succès : GET /stores/order-links et mapping des champs', () async {
      final adapter = _FakeAdapter(
        (_) => (
          status: 200,
          body: [
            {
              'id': 'link-1',
              'productId': 'prod-1',
              'productName': 'Perles rouges',
              'unitPriceMinor': 1500,
              'currency': 'USD',
              'active': true,
              'createdAt': '2024-01-02T03:04:05.000Z',
            },
          ],
        ),
      );
      final repo = OrderLinkRepository(_clientWith(adapter), storeId: 'store-A');

      final links = await repo.listMine();

      expect(adapter.lastRequest?.path, '/stores/order-links');
      expect(adapter.lastRequest?.method, 'GET');
      expect(links, hasLength(1));
      expect(links.single.id, 'link-1');
      expect(links.single.productName, 'Perles rouges');
      expect(links.single.unitPriceMinor, 1500);
      expect(links.single.active, isTrue);
    });

    test('sans Boutique_Active : liste vide sans appel réseau', () async {
      final adapter = _FakeAdapter((_) => (status: 200, body: const <dynamic>[]));
      final repo = OrderLinkRepository(_clientWith(adapter), storeId: '');

      final links = await repo.listMine();

      expect(links, isEmpty);
      expect(adapter.lastRequest, isNull);
    });

    test('échec Backend : OrderLinkException (R12.4)', () async {
      final repo =
          OrderLinkRepository(_clientWith(_OfflineAdapter()), storeId: 'store-A');

      await expectLater(
        repo.listMine(),
        throwsA(isA<OrderLinkException>()),
      );
    });
  });
}
