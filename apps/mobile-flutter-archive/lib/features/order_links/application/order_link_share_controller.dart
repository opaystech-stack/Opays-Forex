import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/whatsapp/whatsapp_share_service.dart';
import '../data/order_link_repository.dart';
import '../domain/order_link.dart';
import 'order_link_share_state.dart';

/// OrderLinkShareController — génération + Partage_WhatsApp d'un Lien_Commande
/// en **une seule action** et gestion d'échec (couche `application`).
///
/// ## Rôle (R12.2, R12.4)
/// Orchestrer le parcours déclenché par une activation unique côté UI :
///
/// 1. **Création** — délègue au [OrderLinkRepository] (`POST /stores/order-links`,
///    tâche 12.1) ; le lien est borné à la Boutique_Active du Tenant (R12.5,
///    garanti par le repository).
/// 2. **Partage immédiat** — en cas de succès, déclenche sans interaction
///    supplémentaire le Partage_WhatsApp via l'abstraction
///    [WhatsAppShareService] (`shareOrderLink`, tâche 11.2) : la création et le
///    partage forment **une seule action** pour le Commercant (R12.2).
///
/// ## Gestion d'échec (R12.4)
/// - Si la **création** échoue ([OrderLinkException]) ou si le produit est
///   invalide ([ArgumentError]), l'état passe en [OrderLinkSharePhase.createFailed]
///   avec un message **français** ; [retry] recrée le lien pour le même produit.
/// - Si le **partage** échoue ([WhatsAppShareException]), l'état passe en
///   [OrderLinkSharePhase.shareFailed] avec un message français ; [retry]
///   réouvre WhatsApp pour le lien **déjà créé** (pas de nouvelle création :
///   aucun état n'est perdu, aucun doublon n'est généré).
///
/// Le contrôleur n'altère jamais l'état local de façon destructive : un échec
/// reste rejouable tant que le Commercant le souhaite.
class OrderLinkShareController extends StateNotifier<OrderLinkShareState> {
  OrderLinkShareController({
    required OrderLinkRepository repository,
    required WhatsAppShareService shareService,
  })  : _repository = repository,
        _shareService = shareService,
        super(OrderLinkShareState.initial);

  final OrderLinkRepository _repository;
  final WhatsAppShareService _shareService;

  /// Message d'accompagnement et destinataire de la dernière tentative,
  /// mémorisés pour rejouer une nouvelle tentative à l'identique (R12.4).
  String? _lastMessage;
  String? _lastRecipientPhone;

  static const String _shareFailedMessage =
      "Le lien a été créé mais WhatsApp n'a pas pu s'ouvrir. Veuillez réessayer.";

  /// Génère un Lien_Commande pour [productId] puis ouvre le Partage_WhatsApp en
  /// une seule action (R12.2).
  ///
  /// [message] : texte d'invitation **français** facultatif joint au lien.
  /// [recipientPhone] : destinataire WhatsApp facultatif (sélection du contact
  /// sinon). En cas d'échec, un message français est exposé et une nouvelle
  /// tentative est possible via [retry] (R12.4).
  Future<void> generateAndShare(
    String productId, {
    String? message,
    String? recipientPhone,
  }) async {
    _lastMessage = message;
    _lastRecipientPhone = recipientPhone;

    // Validation locale avant tout appel : un produit est obligatoire (évite un
    // appel Backend voué à l'échec) ; message français + nouvelle tentative.
    if (productId.trim().isEmpty) {
      state = OrderLinkShareState(
        phase: OrderLinkSharePhase.createFailed,
        productId: productId,
        message: 'Le produit est obligatoire pour générer un lien de commande.',
      );
      return;
    }

    state = OrderLinkShareState(
      phase: OrderLinkSharePhase.creating,
      productId: productId,
    );

    final OrderLinkCreation creation;
    try {
      creation = await _repository.create(productId);
    } on OrderLinkException catch (e) {
      // R12.4 : échec de création côté Backend → message français + retry.
      state = OrderLinkShareState(
        phase: OrderLinkSharePhase.createFailed,
        productId: productId,
        message: e.message,
      );
      return;
    }

    await _share(creation, productId: productId);
  }

  /// Rejoue la dernière tentative selon la phase d'échec courante (R12.4).
  ///
  /// - Depuis [OrderLinkSharePhase.createFailed] : recrée le lien puis partage.
  /// - Depuis [OrderLinkSharePhase.shareFailed] : repartage le lien déjà créé,
  ///   sans nouvelle création (idempotence, aucun doublon).
  /// No-op si aucune tentative n'est en échec.
  Future<void> retry() async {
    switch (state.phase) {
      case OrderLinkSharePhase.createFailed:
        final productId = state.productId;
        if (productId == null) return;
        await generateAndShare(
          productId,
          message: _lastMessage,
          recipientPhone: _lastRecipientPhone,
        );
      case OrderLinkSharePhase.shareFailed:
        final creation = state.creation;
        if (creation == null) return;
        await _share(creation, productId: state.productId);
      case OrderLinkSharePhase.idle:
      case OrderLinkSharePhase.creating:
      case OrderLinkSharePhase.sharing:
      case OrderLinkSharePhase.shared:
        return;
    }
  }

  /// Acquitte le message courant (succès/échec) afin que l'UI ne le réaffiche
  /// pas et revient à l'état neutre.
  void acknowledge() {
    if (state.phase == OrderLinkSharePhase.idle) return;
    state = OrderLinkShareState.initial;
  }

  /// Déclenche le Partage_WhatsApp du lien [creation], partagé par la création
  /// initiale et la nouvelle tentative de partage.
  Future<void> _share(OrderLinkCreation creation, {String? productId}) async {
    state = OrderLinkShareState(
      phase: OrderLinkSharePhase.sharing,
      productId: productId,
      creation: creation,
    );

    try {
      await _shareService.shareOrderLink(
        orderLink: Uri.parse(creation.url),
        message: _lastMessage,
        recipientPhone: _lastRecipientPhone,
      );
      state = OrderLinkShareState(
        phase: OrderLinkSharePhase.shared,
        productId: productId,
        creation: creation,
      );
    } on WhatsAppShareException catch (e) {
      state = OrderLinkShareState(
        phase: OrderLinkSharePhase.shareFailed,
        productId: productId,
        creation: creation,
        message: e.message,
      );
    } on Object {
      state = OrderLinkShareState(
        phase: OrderLinkSharePhase.shareFailed,
        productId: productId,
        creation: creation,
        message: _shareFailedMessage,
      );
    }
  }
}

/// Provider du contrôleur de génération/partage des Liens_Commande.
///
/// Réutilise le [OrderLinkRepository] offline-first (tâche 12.1, borné à la
/// Boutique_Active) et l'abstraction [WhatsAppShareService] interchangeable
/// (tâche 11.2). Le `StateNotifier` est recréé si la Boutique_Active change, ce
/// qui est sans conséquence : aucune tentative n'est en cours lors d'une bascule.
final orderLinkShareControllerProvider =
    StateNotifierProvider<OrderLinkShareController, OrderLinkShareState>((ref) {
  return OrderLinkShareController(
    repository: ref.watch(orderLinkRepositoryProvider),
    shareService: ref.watch(whatsAppShareServiceProvider),
  );
});
