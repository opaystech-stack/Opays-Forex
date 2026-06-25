import 'package:freezed_annotation/freezed_annotation.dart';

import '../money.dart';

part 'credit_payment.freezed.dart';

/// CreditPayment — Remboursement immuable appliqué à un Credit.
///
/// Invariants :
/// - `amountMinor > 0` : un remboursement porte toujours un montant positif.
/// - Montant en entier (`*Minor`) avec devise explicite (jamais de flottant).
@freezed
class CreditPayment with _$CreditPayment {
  @Assert('amountMinor > 0', 'amountMinor doit être strictement positif')
  const factory CreditPayment({
    required String id,
    required String creditId,
    required int amountMinor,
    required Currency currency,
    required DateTime createdAt,
  }) = _CreditPayment;
}
