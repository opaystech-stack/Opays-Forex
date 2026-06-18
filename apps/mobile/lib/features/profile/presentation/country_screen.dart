import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../domain/money.dart';
import '../domain/country_profile.dart';

/// Pays sélectionné par l'utilisateur (par défaut : RD Congo).
final selectedCountryProvider = StateProvider<CountryProfile>(
  (ref) => getCountry('CD'),
);

/// Devise active (initialisée sur la devise par défaut du pays sélectionné).
final selectedCurrencyProvider = StateProvider<Currency>(
  (ref) => ref.watch(selectedCountryProvider).defaultCurrency,
);

/// Langue active (initialisée sur la locale par défaut du pays sélectionné).
final selectedLocaleProvider = StateProvider<String>(
  (ref) => ref.watch(selectedCountryProvider).defaultLocale,
);

/// Écran « Profil / Pays » : sélection pays / langue / devise.
class CountryScreen extends ConsumerWidget {
  const CountryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final country = ref.watch(selectedCountryProvider);
    final currency = ref.watch(selectedCurrencyProvider);
    final locale = ref.watch(selectedLocaleProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Pays & préférences')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('Pays', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            initialValue: country.code,
            decoration: const InputDecoration(border: OutlineInputBorder()),
            items: kCountryRegistry
                .map(
                  (c) => DropdownMenuItem(
                    value: c.code,
                    child: Text('${c.name} (${c.code})'),
                  ),
                )
                .toList(),
            onChanged: (code) {
              if (code == null) return;
              final selected = getCountry(code);
              ref.read(selectedCountryProvider.notifier).state = selected;
              // Aligne devise et langue sur les valeurs par défaut du pays.
              ref.read(selectedCurrencyProvider.notifier).state =
                  selected.defaultCurrency;
              ref.read(selectedLocaleProvider.notifier).state =
                  selected.defaultLocale;
            },
          ),
          const SizedBox(height: 24),
          Text('Langue', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            initialValue: locale,
            decoration: const InputDecoration(border: OutlineInputBorder()),
            items: const [
              DropdownMenuItem(value: 'fr', child: Text('Français')),
              DropdownMenuItem(value: 'en', child: Text('English')),
            ],
            onChanged: (value) {
              if (value == null) return;
              ref.read(selectedLocaleProvider.notifier).state = value;
            },
          ),
          const SizedBox(height: 24),
          Text('Devise', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          DropdownButtonFormField<Currency>(
            initialValue: currency,
            decoration: const InputDecoration(border: OutlineInputBorder()),
            items: supportedCurrencies
                .map(
                  (c) => DropdownMenuItem(
                    value: c,
                    child: Text(currencyCode(c)),
                  ),
                )
                .toList(),
            onChanged: (value) {
              if (value == null) return;
              ref.read(selectedCurrencyProvider.notifier).state = value;
            },
          ),
          const SizedBox(height: 24),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Aperçu',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 8),
                  Text('Fuseau horaire: ${country.timezone}'),
                  Text('TVA: ${country.vatRatePercent}%'),
                  Text('Identifiant fiscal: ${country.taxIdLabel}'),
                  Text(
                    'Exemple de montant: '
                    '${formatMoney(123456, currency)}',
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
