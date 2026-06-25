import '../../../domain/entities/credit.dart';
import '../../../domain/entities/customer.dart';
import '../../../domain/money.dart';
import 'credit_math.dart';

/// ReminderMessageBuilder — génère le message de Relance_WhatsApp (couche domain).
///
/// Couche DOMAIN pure : Dart pur, aucune dépendance Flutter/réseau. La fonction
/// est totale et déterministe — mêmes entrées ⇒ même message, sans effet de bord.
///
/// Le message est rédigé en FRANÇAIS, sur un ton courtois adapté au commerçant
/// RDC, et contient le nom du Client ainsi que le solde restant du Credit
/// formaté avec sa devise (R16.2). Il est prêt à être partagé tel quel sur
/// WhatsApp (texte simple, multi-lignes).
///
/// Le solde restant est calculé via [CreditMath] (métier critique, jamais
/// délégué à l'IA) et formaté via [formatMoney] (cohérence monétaire).
class ReminderMessageBuilder {
  const ReminderMessageBuilder._();

  /// Construit le message de relance pour un [customer] et son [credit].
  ///
  /// Le solde restant est dérivé du principal et des remboursements du Credit
  /// (R15.4) puis formaté avec la devise du Credit. Voir [buildFromBalance]
  /// pour fournir directement un solde déjà calculé.
  static String build({
    required Customer customer,
    required Credit credit,
  }) {
    final balanceMinor = CreditMath.balanceOf(credit);
    return buildFromBalance(
      customerName: customer.name,
      balanceMinor: balanceMinor,
      currency: credit.currency,
    );
  }

  /// Construit le message de relance à partir d'un solde restant déjà calculé.
  ///
  /// `balanceMinor` est exprimé en unités mineures de `currency` (jamais de
  /// flottant). Le nom est nettoyé de ses espaces superflus ; s'il est vide, la
  /// salutation reste courtoise sans nom.
  static String buildFromBalance({
    required String customerName,
    required int balanceMinor,
    required Currency currency,
  }) {
    final name = customerName.trim();
    final greeting = name.isEmpty ? 'Bonjour,' : 'Bonjour $name,';
    final balance = formatMoney(balanceMinor, currency);
    return '$greeting\n'
        '\n'
        'Nous vous rappelons aimablement que votre solde restant à régler est '
        'de $balance.\n'
        'Merci de bien vouloir effectuer votre remboursement dès que possible.\n'
        '\n'
        'Merci pour votre confiance.';
  }
}
