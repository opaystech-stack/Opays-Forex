import 'package:freezed_annotation/freezed_annotation.dart';

import '../money.dart';
import 'credit_payment.dart';

part 'credit.freezed.dart';

/// Credit — Dette immuable d'un Client envers le Tenant.
///
/// Invariants :
/// - `principalMinor > 0` : un prêt porte toujours un montant strictement
///   positif (R14.3).
/// - Montant en entier (`*Minor`) avec devise explicite (jamais de flottant).
/// - Rattaché à un Client (`customerId`) et à une Boutique (`storeId`).
///
/// Le calcul du solde restant relève de la couche métier dédiée (`CreditMath`) ;
/// cette entité reste une structure de données pure.
@freezed
class Credit with _$Credit {
  @Assert('principalMinor > 0', 'principalMinor doit être strictement positif')
  const factory Credit({
    required String id,
    required String customerId,
    required String storeId,
    required int principalMinor,
    required Currency currency,
    required DateTime createdAt,
    required DateTime updatedAt,
    @Default(<CreditPayment>[]) List<CreditPayment> payments,
  }) = _Credit;
}
