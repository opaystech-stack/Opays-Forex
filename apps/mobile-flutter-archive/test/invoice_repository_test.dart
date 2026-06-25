import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/features/invoices/data/invoice_repository.dart';

/// Tests d'exemple de la couche `data` de facturation (`InvoiceRepository`).
///
/// Couvre le câblage REST et la branche offline-first :
/// - chemin « réseau OK » : `GET /invoices/:id/pdf` (R11.1) ;
/// - chemin hors-ligne : enfilement de la demande + message français (R11.5) ;
/// - retour réseau : `processPending` honore les demandes et notifie (R11.6).
///
/// Le réseau est simulé via un `HttpClientAdapter` Dio factice, sans dépendre
/// d'un vrai Backend.

/// Adaptateur HTTP factice renvoyant des octets bruts (PDF) et mémorisant les
/// requêtes émises pour inspection du câblage REST.
class _FakeBytesAdapter implements HttpClientAdapter {
  _FakeBytesAdapter({
    this.status = 200,
    Uint8List? body,
    this.contentType = 'application/pdf',
  }) : body = body ?? Uint8List.fromList(<int>[0x25, 0x50, 0x44, 0x46]); // %PDF

  final int status;
  final Uint8List body;
  final String contentType;

  final List<RequestOptions> requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody.fromBytes(
      body,
      status,
      headers: {
        Headers.contentTypeHeader: [contentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Adaptateur qui échoue systématiquement par erreur de connexion → simule
/// l'absence de réseau (offline-first).
class _OfflineAdapter implements HttpClientAdapter {
  int calls = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    calls++;
    throw DioException.connectionError(
      requestOptions: options,
      reason: 'offline',
    );
  }

  @override
  void close({bool force = false}) {}
}

/// Adaptateur dont la disponibilité réseau est commutable à chaud : hors-ligne
/// d'abord (enfilement), puis en ligne (livraison via `processPending`).
class _SwitchableAdapter implements HttpClientAdapter {
  bool online = false;
  final List<RequestOptions> requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (!online) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    requests.add(options);
    return ResponseBody.fromBytes(
      Uint8List.fromList(<int>[0x25, 0x50, 0x44, 0x46]),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/pdf'],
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

void main() {
  group('InvoiceRepository.pdf — chemin réseau OK (R11.1)', () {
    test('appelle GET /invoices/:id/pdf et retourne InvoicePdfReady', () async {
      final adapter = _FakeBytesAdapter();
      final repo = InvoiceRepository(
        _clientWith(adapter),
        InMemoryPendingInvoicePdfQueue(),
      );

      final result = await repo.pdf('sale-42');

      // Câblage REST exact (R11.1).
      expect(adapter.requests, hasLength(1));
      expect(adapter.requests.single.path, '/invoices/sale-42/pdf');
      expect(adapter.requests.single.method, 'GET');

      // Facture prête, octets et type MIME transportés.
      expect(result, isA<InvoicePdfReady>());
      final ready = result as InvoicePdfReady;
      expect(ready.invoice.saleId, 'sale-42');
      expect(ready.invoice.bytes, isNotEmpty);
      expect(ready.invoice.contentType, contains('application/pdf'));

      // Réseau OK : aucune demande n'est enfilée.
      expect(repo.pendingRequests, isEmpty);
    });

    test('saleId vide : lève InvoiceException sans appel réseau', () async {
      final adapter = _FakeBytesAdapter();
      final repo = InvoiceRepository(
        _clientWith(adapter),
        InMemoryPendingInvoicePdfQueue(),
      );

      expect(() => repo.pdf('   '), throwsA(isA<InvoiceException>()));
      expect(adapter.requests, isEmpty);
    });

    test('échec Backend (non réseau) : InvoiceException, pas d enfilement',
        () async {
      final adapter = _FakeBytesAdapter(status: 500, contentType: 'text/plain');
      final repo = InvoiceRepository(
        _clientWith(adapter),
        InMemoryPendingInvoicePdfQueue(),
      );

      await expectLater(
        repo.pdf('sale-err'),
        throwsA(
          isA<InvoiceException>().having(
            (e) => e.message,
            'message',
            isNotEmpty,
          ),
        ),
      );
      expect(repo.pendingRequests, isEmpty);
    });
  });

  group('InvoiceRepository.pdf — branche hors-ligne (R11.5)', () {
    test('enfile la demande et retourne InvoicePdfQueued avec message français',
        () async {
      final adapter = _OfflineAdapter();
      final repo = InvoiceRepository(
        _clientWith(adapter),
        InMemoryPendingInvoicePdfQueue(),
      );

      final result = await repo.pdf('sale-7');

      expect(result, isA<InvoicePdfQueued>());
      final queued = result as InvoicePdfQueued;
      expect(queued.saleId, 'sale-7');
      expect(queued.message, InvoiceRepository.offlineMessage);
      expect(queued.message, isNotEmpty);

      // R11.5 : la demande est placée dans la file (offline-first, non bloquant).
      expect(repo.pendingRequests, ['sale-7']);
    });

    test('enfilement idempotent : pas de doublon pour la même Vente', () async {
      final repo = InvoiceRepository(
        _clientWith(_OfflineAdapter()),
        InMemoryPendingInvoicePdfQueue(),
      );

      await repo.pdf('sale-7');
      await repo.pdf('sale-7');

      expect(repo.pendingRequests, ['sale-7']);
    });
  });

  group('InvoiceRepository.processPending — retour réseau (R11.6)', () {
    test('honore les demandes en attente, notifie et purge la file', () async {
      final adapter = _SwitchableAdapter();
      final repo = InvoiceRepository(
        _clientWith(adapter),
        InMemoryPendingInvoicePdfQueue(),
      );

      // Hors-ligne : deux demandes sont enfilées (R11.5).
      await repo.pdf('sale-1');
      await repo.pdf('sale-2');
      expect(repo.pendingRequests, ['sale-1', 'sale-2']);

      // Retour du réseau.
      adapter.online = true;
      final notified = <String>[];
      final delivered = await repo.processPending(
        onReady: (invoice) => notified.add(invoice.saleId),
      );

      // R11.6 : chaque facture en attente est récupérée via GET et notifiée.
      expect(delivered.map((i) => i.saleId), ['sale-1', 'sale-2']);
      expect(notified, ['sale-1', 'sale-2']);
      expect(
        adapter.requests.map((r) => r.path),
        ['/invoices/sale-1/pdf', '/invoices/sale-2/pdf'],
      );
      // La file est vidée des demandes honorées.
      expect(repo.pendingRequests, isEmpty);
    });

    test('toujours hors-ligne : conserve les demandes pour un retry', () async {
      final adapter = _SwitchableAdapter();
      final repo = InvoiceRepository(
        _clientWith(adapter),
        InMemoryPendingInvoicePdfQueue(),
      );

      await repo.pdf('sale-1');
      final delivered = await repo.processPending();

      expect(delivered, isEmpty);
      // Aucune livraison : la demande reste en file (R17.5, aucune perte).
      expect(repo.pendingRequests, ['sale-1']);
    });
  });
}
