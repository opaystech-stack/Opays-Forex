import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/providers.dart';

/// Facture_PDF récupérée auprès du Backend (`GET /invoices/:id/pdf`).
///
/// Transporte uniquement les octets bruts du document et son type MIME : le
/// rendu (affichage du PDF + QR_Code) et le Partage_WhatsApp sont des
/// responsabilités de la couche `presentation` (`InvoiceView`, R11.2/R11.3) et
/// de l'abstraction `WhatsAppShareService` (R11.4).
class InvoicePdf {
  const InvoicePdf({
    required this.saleId,
    required this.bytes,
    this.contentType = 'application/pdf',
  });

  /// Identifiant de la Vente dont la facture a été générée.
  final String saleId;

  /// Octets bruts du document PDF.
  final Uint8List bytes;

  /// Type MIME du document (PDF par défaut).
  final String contentType;
}

/// Résultat de la demande de Facture_PDF (R11.1 / R11.5).
///
/// Type scellé volontairement explicite afin que la couche `application` /
/// `presentation` distingue, sans ambiguïté ni dépendance réseau bloquante :
/// - [InvoicePdfReady]  : la facture est disponible immédiatement (réseau OK) ;
/// - [InvoicePdfQueued] : aucun réseau, la demande a été placée en file et le
///   Commercant doit être informé en français (offline-first, R11.5).
sealed class InvoicePdfResult {
  const InvoicePdfResult();
}

/// La Facture_PDF a été récupérée et est prête à être affichée / partagée.
class InvoicePdfReady extends InvoicePdfResult {
  const InvoicePdfReady(this.invoice);

  final InvoicePdf invoice;
}

/// Aucun réseau disponible : la demande de Facture_PDF a été enfilée et sera
/// honorée au retour du réseau (R11.5). Le [message] français est destiné à
/// informer le Commercant sans bloquer le parcours.
class InvoicePdfQueued extends InvoicePdfResult {
  const InvoicePdfQueued({required this.saleId, required this.message});

  final String saleId;
  final String message;
}

/// Échec de génération de la Facture_PDF côté Backend (hors indisponibilité
/// réseau). Message exprimé en français, sans divulgation de détail sensible.
class InvoiceException implements Exception {
  const InvoiceException(this.message);

  final String message;

  @override
  String toString() => 'InvoiceException($message)';
}

/// File d'attente des demandes de Facture_PDF non encore honorées faute de
/// réseau (R11.5). Abstraction volontairement minimale : elle ne mémorise que
/// les identifiants de Vente, dans leur ordre d'arrivée, sans doublon.
///
/// L'implémentation par défaut ([InMemoryPendingInvoicePdfQueue]) suffit au
/// cycle de vie d'une session ; elle est interchangeable (persistance disque
/// ultérieure) sans toucher au [InvoiceRepository] ni à l'UI, conformément au
/// principe d'abstraction des intégrations.
abstract class PendingInvoicePdfQueue {
  /// Enfile une demande pour [saleId] (idempotent : pas de doublon).
  void enqueue(String saleId);

  /// Retire [saleId] de la file (demande honorée).
  void remove(String saleId);

  /// Identifiants de Vente en attente, dans l'ordre FIFO d'arrivée.
  List<String> get pending;
}

/// Implémentation en mémoire de la [PendingInvoicePdfQueue] (FIFO, sans doublon).
class InMemoryPendingInvoicePdfQueue implements PendingInvoicePdfQueue {
  final List<String> _pending = <String>[];

  @override
  void enqueue(String saleId) {
    final id = saleId.trim();
    if (id.isEmpty || _pending.contains(id)) return;
    _pending.add(id);
  }

  @override
  void remove(String saleId) => _pending.remove(saleId.trim());

  @override
  List<String> get pending => List<String>.unmodifiable(_pending);
}

/// InvoiceRepository — couche `data` offline-first de la facturation (R11.1,
/// R11.5, R11.6).
///
/// ## Rôle
/// Récupère la Facture_PDF d'une Vente via `GET /invoices/:id/pdf` (R11.1).
/// L'`ApiClient` partagé injecte automatiquement le JWT du Tenant ; aucun jeton
/// n'est manipulé ni journalisé ici.
///
/// ## Offline-first (pilier non négociable)
/// Le réseau n'est jamais bloquant. Si aucun réseau n'est disponible au moment
/// de la demande, la Vente est placée dans la [PendingInvoicePdfQueue] et un
/// [InvoicePdfQueued] porteur d'un message français est retourné (R11.5) :
/// la couche `presentation` informe le Commercant sans erreur bloquante. Au
/// retour du réseau, [processPending] honore les demandes en attente et notifie
/// le Commercant que chaque facture est prête à être partagée (R11.6).
class InvoiceRepository {
  InvoiceRepository(this._api, this._queue);

  final ApiClient _api;
  final PendingInvoicePdfQueue _queue;

  /// Message français informant que la facture sera disponible au retour du
  /// réseau (R11.5).
  static const String offlineMessage =
      'Pas de connexion : la facture sera disponible dès le retour du réseau.';

  /// Récupère la Facture_PDF de la Vente [saleId] — `GET /invoices/:id/pdf`
  /// (R11.1).
  ///
  /// - Réseau OK : retourne [InvoicePdfReady] avec les octets du PDF.
  /// - Réseau indisponible : enfile la demande et retourne [InvoicePdfQueued]
  ///   (R11.5), sans lever d'erreur bloquante.
  /// - Échec Backend (réponse d'erreur, certificat, etc.) : lève une
  ///   [InvoiceException] porteuse d'un message français.
  Future<InvoicePdfResult> pdf(String saleId) async {
    final id = saleId.trim();
    if (id.isEmpty) {
      throw const InvoiceException('Vente introuvable.');
    }

    try {
      final invoice = await _fetch(id);
      return InvoicePdfReady(invoice);
    } on DioException catch (e) {
      if (_isOffline(e)) {
        _queue.enqueue(id);
        return InvoicePdfQueued(saleId: id, message: offlineMessage);
      }
      throw const InvoiceException(
        'La génération de la facture a échoué. Veuillez réessayer.',
      );
    }
  }

  /// Identifiants de Vente dont la Facture_PDF est en attente de réseau (R11.5).
  List<String> get pendingRequests => _queue.pending;

  /// Honore les demandes de Facture_PDF en attente au retour du réseau (R11.6).
  ///
  /// Pour chaque Vente enfilée (dans l'ordre d'arrivée), tente de récupérer la
  /// Facture_PDF. En cas de succès, la demande est retirée de la file et
  /// [onReady] est invoqué — la couche `presentation` notifie alors le
  /// Commercant que la facture est prête à être partagée. Si le réseau est de
  /// nouveau indisponible, la demande reste en file et sera réessayée au cycle
  /// suivant (aucune perte, aucun message bloquant).
  ///
  /// Retourne la liste des factures effectivement récupérées.
  Future<List<InvoicePdf>> processPending({
    void Function(InvoicePdf invoice)? onReady,
  }) async {
    final delivered = <InvoicePdf>[];

    // Snapshot : la file peut être modifiée pendant l'itération (retraits).
    for (final saleId in _queue.pending) {
      try {
        final invoice = await _fetch(saleId);
        _queue.remove(saleId);
        delivered.add(invoice);
        onReady?.call(invoice);
      } on DioException catch (e) {
        if (_isOffline(e)) {
          // Toujours hors réseau : on conserve la demande pour un retry.
          break;
        }
        // Échec Backend non lié au réseau : on retire la demande pour ne pas
        // boucler indéfiniment sur une Vente dont la facture est irrécupérable.
        _queue.remove(saleId);
      }
    }

    return delivered;
  }

  /// Appel réseau brut : récupère les octets du PDF (`GET /invoices/:id/pdf`).
  Future<InvoicePdf> _fetch(String saleId) async {
    final res = await _api.dio.get<List<int>>(
      '/invoices/$saleId/pdf',
      options: Options(responseType: ResponseType.bytes),
    );
    final contentType =
        res.headers.value(Headers.contentTypeHeader) ?? 'application/pdf';
    return InvoicePdf(
      saleId: saleId,
      bytes: Uint8List.fromList(res.data ?? const <int>[]),
      contentType: contentType,
    );
  }

  /// Distingue une indisponibilité réseau (à mettre en file, R11.5) d'une erreur
  /// de traitement côté Backend.
  bool _isOffline(DioException e) {
    switch (e.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return true;
      case DioExceptionType.badResponse:
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
      case DioExceptionType.unknown:
        return false;
    }
  }
}

/// File d'attente partagée des demandes de Facture_PDF en attente de réseau.
///
/// Singleton applicatif (en mémoire par défaut) afin que les demandes enfilées
/// hors-ligne survivent à la navigation et soient honorées par
/// [InvoiceRepository.processPending] au retour du réseau (R11.5/R11.6).
final pendingInvoicePdfQueueProvider = Provider<PendingInvoicePdfQueue>(
  (ref) => InMemoryPendingInvoicePdfQueue(),
);

/// InvoiceRepository partagé (facturation offline-first).
final invoiceRepositoryProvider = Provider<InvoiceRepository>(
  (ref) => InvoiceRepository(
    ref.watch(apiClientProvider),
    ref.watch(pendingInvoicePdfQueueProvider),
  ),
);
