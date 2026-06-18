import 'package:flutter_test/flutter_test.dart';
import 'package:opaysbiz/core/network/api_client.dart';
import 'package:opaysbiz/domain/money.dart';
import 'package:opaysbiz/features/insurance/data/insurance_repository.dart';
import 'package:opaysbiz/features/insurance/domain/insurance.dart';
import 'package:opaysbiz/features/profile/domain/country_profile.dart';

void main() {
  group('Registre pays (phase_11_spec §1.3)', () {
    test('contient les 6 pays cibles', () {
      expect(kCountryRegistry.length, 6);
      expect(
        kCountryRegistry.map((c) => c.code).toSet(),
        {'CD', 'CI', 'SN', 'CM', 'NG', 'GH'},
      );
    });

    test('getCountry retourne le bon profil', () {
      final ci = getCountry('CI');
      expect(ci.defaultCurrency, Currency.xof);
      expect(ci.defaultLocale, 'fr');
      expect(ci.timezone, 'Africa/Abidjan');
      expect(ci.vatRatePercent, 18);
    });

    test('getCountry est insensible à la casse', () {
      expect(getCountry('ng').defaultCurrency, Currency.ngn);
    });

    test('getCountry rejette un code inconnu', () {
      expect(() => getCountry('ZZ'), throwsArgumentError);
    });
  });

  group('Devis assurance (quotePremiumMinor)', () {
    final repo = InsuranceRepository(ApiClient(baseUrl: 'http://localhost'));
    const product = InsuranceProduct(
      code: 'STOCK_BASIC',
      name: 'Protection stock',
      coverageType: CoverageType.stockDamage,
      currency: Currency.usd,
      baseRateMicro: 20000, // 2,0 %
      minPremiumMinor: 500,
      active: true,
    );

    test('prime proportionnelle au montant et à la durée', () {
      // 1 000 000 × 0,02 × (365/365) = 20 000
      final premium = repo.quotePremiumMinor(
        product: product,
        insuredAmountMinor: 1000000,
        termDays: 365,
      );
      expect(premium, 20000);
    });

    test('applique le plancher de prime', () {
      final premium = repo.quotePremiumMinor(
        product: product,
        insuredAmountMinor: 100,
        termDays: 30,
      );
      expect(premium, product.minPremiumMinor);
    });

    test('rejette des entrées invalides', () {
      expect(
        () => repo.quotePremiumMinor(
          product: product,
          insuredAmountMinor: 0,
          termDays: 30,
        ),
        throwsArgumentError,
      );
    });
  });
}
