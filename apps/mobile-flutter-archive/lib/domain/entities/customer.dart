import 'package:freezed_annotation/freezed_annotation.dart';

part 'customer.freezed.dart';

/// Customer — Client enregistré dans l'annuaire d'un Tenant (immuable).
///
/// `whatsapp` est distinct de `phone` : une fiche sans numéro WhatsApp reste
/// valide (R13.4) mais désactive les actions de Partage_WhatsApp côté UI.
/// Rattachée à une Boutique via `storeId` (isolation multi-boutique).
@freezed
class Customer with _$Customer {
  const factory Customer({
    required String id,
    required String name,
    required String storeId,
    String? phone,
    String? whatsapp,
  }) = _Customer;

  const Customer._();

  /// Vrai si les actions WhatsApp (partage facture, relance) sont possibles.
  bool get hasWhatsApp => (whatsapp ?? '').trim().isNotEmpty;
}
