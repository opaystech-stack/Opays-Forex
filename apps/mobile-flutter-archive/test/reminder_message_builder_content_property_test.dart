import 'package:glados/glados.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/credits/domain/reminder_message_builder.dart';

/// Test de propriété — Feature: mobile-merchant-suite, Property 20.
///
/// **Property 20 : Contenu du message de relance.**
/// Pour tout Client en retard et son Credit, le message de Relance_WhatsApp
/// généré est en français et contient le nom du Client ainsi que le solde
/// restant du Credit (formaté avec sa devise).
///
/// **Validates: Requirements 16.2**
///
/// Cible sous test : [ReminderMessageBuilder] (couche domain) —
/// `buildFromBalance`. Bibliothèque PBT : `glados` (≥ 100 itérations via
/// `ExploreConfig`).
///
/// Générateurs intelligents : à partir d'une chaîne arbitraire (nom du Client)
/// et de deux entiers arbitraires, on dérive un scénario « Client en retard »
/// où le solde restant est strictement positif (> 0) et la devise est tirée
/// parmi les devises supportées.
void main() {
  group('Feature: mobile-merchant-suite, Property 20', () {
    Glados3<String, int, int>(
      // Nom arbitraire et non vide du Client (lettres/chiffres).
      any.nonEmptyLetterOrDigits,
      // Graine du solde restant : ramenée à un entier strictement positif
      // (Client « en retard » ⇒ solde restant > 0).
      any.int,
      // Graine de la devise : tirage uniforme parmi les devises supportées.
      any.int,
      ExploreConfig(numRuns: 200),
    ).test(
      'le message de relance est en français et contient le nom du Client et '
      'le solde restant formaté (Validates: Requirements 16.2)',
      (rawName, balanceSeed, currencySeed) {
        final currency =
            supportedCurrencies[currencySeed.abs() % supportedCurrencies.length];
        // Solde restant strictement positif : Client en retard (R16.1).
        final balanceMinor = 1 + (balanceSeed.abs() % 100000000);

        final message = ReminderMessageBuilder.buildFromBalance(
          customerName: rawName,
          balanceMinor: balanceMinor,
          currency: currency,
        );

        // Contient le solde restant formaté avec sa devise (R16.2).
        final formattedBalance = formatMoney(balanceMinor, currency);
        expect(
          message,
          contains(formattedBalance),
          reason: 'le message doit contenir le solde restant « $formattedBalance »',
        );

        // Rédigé en français : salutation et formules de politesse françaises.
        expect(message, contains('Bonjour'));
        expect(message, contains('solde restant'));
        expect(message, contains('Merci'));

        // Contient le nom du Client (renseigné, non vide).
        final trimmedName = rawName.trim();
        expect(
          message,
          contains(trimmedName),
          reason: 'le message doit contenir le nom du Client « $trimmedName »',
        );
      },
    );
  });
}
