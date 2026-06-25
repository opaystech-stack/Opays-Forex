import '../../../domain/entities/credit.dart';
import '../../../domain/entities/credit_payment.dart';
import '../../../domain/money.dart';

/// Statut d'un Credit déduit du montant remboursé (miroir du backend).
enum CreditStatus {
  /// Aucun remboursement enregistré.
  open,

  /// Partiellement remboursé (solde restant > 0).
  partial,

  /// Intégralement remboursé (solde restant = 0).
  paid,
}

/// Exception métier levée lorsqu'une règle de crédit est violée.
///
/// Le message est en français, destiné à être affiché au Commercant.
class CreditMathException implements Exception {
  const CreditMathException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// CreditMath — logique financière pure des crédits clients (couche domain).
///
/// Métier critique : explicite, testé, jamais délégué à l'IA. Tous les montants
/// sont des ENTIERS en unités mineures (`*Minor`) avec devise explicite, en
/// miroir du backend et cohérent avec [Money] / `SaleCalculator`.
///
/// Règles couvertes :
/// - Solde restant = montant prêté − somme des remboursements (R15.4).
/// - Rejet d'un montant de prêt ≤ 0 (R14.3).
/// - Rejet d'un remboursement dépassant le solde restant (R15.5).
class CreditMath {
  const CreditMath._();

  /// Valide qu'un montant de prêt est strictement positif (R14.3).
  ///
  /// Lève [CreditMathException] si `principalMinor <= 0`.
  static void validatePrincipal(int principalMinor) {
    if (principalMinor <= 0) {
      throw const CreditMathException(
        'Le montant du prêt doit être strictement positif.',
      );
    }
  }

  /// Somme des remboursements d'une liste de [CreditPayment].
  ///
  /// Tous les remboursements doivent porter la même devise que le crédit, sinon
  /// une [CreditMathException] est levée (cohérence monétaire).
  static int totalPaidMinor(
    Iterable<CreditPayment> payments, {
    required Currency currency,
  }) {
    var total = 0;
    for (final payment in payments) {
      if (payment.currency != currency) {
        throw const CreditMathException(
          'Incohérence de devise entre le crédit et un remboursement.',
        );
      }
      total += payment.amountMinor;
    }
    return total;
  }

  /// Solde restant = montant prêté − somme des remboursements (R15.4).
  ///
  /// Le solde reste compris entre 0 et le montant prêté.
  static int remainingBalanceMinor({
    required int principalMinor,
    required int paidMinor,
  }) {
    validatePrincipal(principalMinor);
    return principalMinor - paidMinor;
  }

  /// Solde restant d'un [Credit] à partir de ses remboursements (R15.4).
  static int balanceOf(Credit credit) {
    final paid = totalPaidMinor(credit.payments, currency: credit.currency);
    return remainingBalanceMinor(
      principalMinor: credit.principalMinor,
      paidMinor: paid,
    );
  }

  /// Indique si un [Credit] présente un retard de Remboursement (R16.1).
  ///
  /// Le modèle local du MVP ne porte pas d'échéance (`dueDate`) ; un Credit est
  /// donc considéré « en retard » dès qu'il conserve un solde restant
  /// strictement positif (statut ≠ payé). C'est le miroir de la moitié
  /// « non soldé » de la règle Backend `isOverdue` ; la moitié « échéance
  /// dépassée » est différée tant que le Stockage_Local n'expose pas d'échéance.
  ///
  /// Conditionne l'affichage du bouton « Relancer sur WhatsApp » : un Credit
  /// intégralement remboursé (solde = 0) n'a pas à être relancé.
  static bool isOverdue(Credit credit) => balanceOf(credit) > 0;

  /// Statut d'un crédit déduit du principal et du montant remboursé.
  static CreditStatus statusOf({
    required int principalMinor,
    required int paidMinor,
  }) {
    if (paidMinor <= 0) {
      return CreditStatus.open;
    }
    if (paidMinor >= principalMinor) {
      return CreditStatus.paid;
    }
    return CreditStatus.partial;
  }

  /// Valide un remboursement par rapport au solde restant (R15.5).
  ///
  /// Lève [CreditMathException] si le montant est ≤ 0 ou s'il dépasse le solde
  /// restant. L'appelant doit appeler cette méthode AVANT d'enregistrer le
  /// remboursement : un échec laisse l'état inchangé.
  static void validateRepayment({
    required int remainingMinor,
    required int amountMinor,
  }) {
    if (amountMinor <= 0) {
      throw const CreditMathException(
        'Le montant du remboursement doit être strictement positif.',
      );
    }
    if (amountMinor > remainingMinor) {
      throw CreditMathException(
        'Le remboursement ($amountMinor) dépasse le solde restant '
        '($remainingMinor). Saisissez un montant inférieur ou égal au solde.',
      );
    }
  }

  /// Applique un remboursement à un crédit et retourne le nouveau solde restant.
  ///
  /// Valide le montant contre le solde courant (R15.5) avant de calculer le
  /// nouveau solde. Ne mute aucune entité (logique pure).
  static int applyRepayment({
    required int principalMinor,
    required int paidMinor,
    required int amountMinor,
  }) {
    final remaining = remainingBalanceMinor(
      principalMinor: principalMinor,
      paidMinor: paidMinor,
    );
    validateRepayment(remainingMinor: remaining, amountMinor: amountMinor);
    return remaining - amountMinor;
  }
}
