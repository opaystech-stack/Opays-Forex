import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/core/whatsapp/whatsapp_share_service.dart';
import 'package:opaysbiz/features/order_links/application/order_link_share_controller.dart';
import 'package:opaysbiz/features/order_links/application/order_link_share_state.dart';
import 'package:opaysbiz/features/order_links/data/order_link_repository.dart';
import 'package:opaysbiz/features/order_links/domain/order_link.dart';

/// Repository factice : la création réussit, échoue (OrderLinkException) ou
/// lève une ArgumentError, sans aucun appel réseau. Le compteur d'appels permet
/// de vérifier l'idempotence d'une nouvelle tentative de partage (pas de
/// nouvelle création).
class _FakeOrderLinkRepository extends OrderLinkRepository {
  _FakeOrderLinkRepository(this._behavior)
      : super(ApiClient(baseUrl: 'http://localhost'), storeId: 'store-A');

  final Future<OrderLinkCreation> Function(String productId) _behavior;
  int createCalls = 0;

  @override
  Future<OrderLinkCreation> create(String productId) {
    createCalls++;
    return _behavior(productId);
  }
}

/// Service WhatsApp factice : enregistre les partages et peut échouer un nombre
/// donné de fois avant de réussir (pour tester la nouvelle tentative).
class _FakeShareService implements WhatsAppShareService {
  _FakeShareService({this.failuresBeforeSuccess = 0});

  int failuresBeforeSuccess;
  final List<Uri> shared = <Uri>[];

  @override
  Future<void> shareOrderLink({
    required Uri orderLink,
    String? message,
    String? recipientPhone,
  }) async {
    if (failuresBeforeSuccess > 0) {
      failuresBeforeSuccess--;
      throw const WhatsAppShareException("Impossible d'ouvrir WhatsApp.");
    }
    shared.add(orderLink);
  }

  @override
  Future<void> shareInvoice({
    required String message,
    String? recipientPhone,
  }) async {}

  @override
  Future<void> shareReminder({
    required String recipientPhone,
    required String message,
  }) async {}
}

OrderLinkShareController _controller({
  required Future<OrderLinkCreation> Function(String) behavior,
  _FakeShareService? share,
}) {
  return OrderLinkShareController(
    repository: _FakeOrderLinkRepository(behavior),
    shareService: share ?? _FakeShareService(),
  );
}

void main() {
  const creation = OrderLinkCreation(
    linkId: 'link-1',
    url: 'https://opays.io/o/link-1',
  );

  group('generateAndShare — une seule action (R12.2)', () {
    test('création réussie → partage WhatsApp immédiat du lien créé', () async {
      final share = _FakeShareService();
      final controller = _controller(
        behavior: (_) async => creation,
        share: share,
      );

      await controller.generateAndShare('prod-1');

      expect(controller.state.phase, OrderLinkSharePhase.shared);
      expect(controller.state.creation, creation);
      // Le partage a ouvert WhatsApp avec l'URL publique du lien créé.
      expect(share.shared, [Uri.parse(creation.url)]);
    });
  });

  group("gestion d'échec de création (R12.4)", () {
    test('OrderLinkException → message français + nouvelle tentative possible',
        () async {
      final controller = _controller(
        behavior: (_) async =>
            throw const OrderLinkException('La création du lien a échoué.'),
      );

      await controller.generateAndShare('prod-1');

      expect(controller.state.phase, OrderLinkSharePhase.createFailed);
      expect(controller.state.message, 'La création du lien a échoué.');
      expect(controller.state.canRetry, isTrue);
      expect(controller.state.productId, 'prod-1');
    });

    test('retry après échec de création recrée puis partage avec succès',
        () async {
      var attempts = 0;
      final share = _FakeShareService();
      final controller = _controller(
        behavior: (_) async {
          attempts++;
          if (attempts == 1) {
            throw const OrderLinkException('Échec temporaire.');
          }
          return creation;
        },
        share: share,
      );

      await controller.generateAndShare('prod-1');
      expect(controller.state.phase, OrderLinkSharePhase.createFailed);

      await controller.retry();
      expect(controller.state.phase, OrderLinkSharePhase.shared);
      expect(share.shared, [Uri.parse(creation.url)]);
    });
  });

  group("gestion d'échec de partage (R12.4)", () {
    test('échec WhatsApp → message français, lien conservé, retry sans recréer',
        () async {
      final share = _FakeShareService(failuresBeforeSuccess: 1);
      final repo = _FakeOrderLinkRepository((_) async => creation);
      final controller = OrderLinkShareController(
        repository: repo,
        shareService: share,
      );

      await controller.generateAndShare('prod-1');
      expect(controller.state.phase, OrderLinkSharePhase.shareFailed);
      expect(controller.state.message, isNotEmpty);
      expect(controller.state.creation, creation);
      expect(repo.createCalls, 1);

      // La nouvelle tentative repartage le lien déjà créé (idempotence).
      await controller.retry();
      expect(controller.state.phase, OrderLinkSharePhase.shared);
      expect(repo.createCalls, 1, reason: 'aucune nouvelle création');
      expect(share.shared, [Uri.parse(creation.url)]);
    });
  });

  test("acknowledge réinitialise l'état après affichage du message", () async {
    final controller = _controller(behavior: (_) async => creation);
    await controller.generateAndShare('prod-1');
    expect(controller.state.phase, OrderLinkSharePhase.shared);

    controller.acknowledge();
    expect(controller.state.phase, OrderLinkSharePhase.idle);
  });
}
