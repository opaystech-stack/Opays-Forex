import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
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

/// Écran « Profil / Pays » : sélection pays / langue / devise, épuré et aligné
/// sur la charte graphique (fond blanc, cartes arrondies, ombres douces).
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
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          _SettingsSection(
            icon: Icons.public_rounded,
            title: 'Pays',
            child: DropdownButtonFormField<String>(
              initialValue: country.code,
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
          ),
          const SizedBox(height: AppSpacing.md),
          _SettingsSection(
            icon: Icons.translate_rounded,
            title: 'Langue',
            child: DropdownButtonFormField<String>(
              initialValue: locale,
              items: const [
                DropdownMenuItem(value: 'fr', child: Text('Français')),
                DropdownMenuItem(value: 'en', child: Text('English')),
              ],
              onChanged: (value) {
                if (value == null) return;
                ref.read(selectedLocaleProvider.notifier).state = value;
              },
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          _SettingsSection(
            icon: Icons.payments_rounded,
            title: 'Devise',
            child: DropdownButtonFormField<Currency>(
              initialValue: currency,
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
          ),
          const SizedBox(height: AppSpacing.lg),
          _PreviewCard(country: country, currency: currency),
        ],
      ),
    );
  }
}

/// Section de réglage : icône + titre + champ, le tout dans une carte douce.
class _SettingsSection extends StatelessWidget {
  const _SettingsSection({
    required this.icon,
    required this.title,
    required this.child,
  });

  final IconData icon;
  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: DesignTokens.surfaceMuted,
                  borderRadius: BorderRadius.circular(AppRadii.sm),
                ),
                child: Icon(icon, size: 20, color: DesignTokens.accent),
              ),
              const SizedBox(width: AppSpacing.md),
              Text(title, style: text.titleMedium),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          child,
        ],
      ),
    );
  }
}

class _PreviewCard extends StatelessWidget {
  const _PreviewCard({required this.country, required this.currency});

  final CountryProfile country;
  final Currency currency;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AppCard(
      padding: const EdgeInsets.all(AppSpacing.lg),
      color: DesignTokens.surfaceMuted,
      shadows: const [],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.visibility_rounded,
                  size: 20, color: DesignTokens.textSecondary),
              const SizedBox(width: AppSpacing.sm),
              Text('Aperçu', style: text.titleSmall),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          _PreviewRow(label: 'Fuseau horaire', value: country.timezone),
          _PreviewRow(label: 'TVA', value: '${country.vatRatePercent}%'),
          _PreviewRow(label: 'Identifiant fiscal', value: country.taxIdLabel),
          _PreviewRow(
            label: 'Exemple de montant',
            value: formatMoney(123456, currency),
          ),
        ],
      ),
    );
  }
}

class _PreviewRow extends StatelessWidget {
  const _PreviewRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: text.bodyMedium),
          Text(
            value,
            style: text.titleMedium?.copyWith(color: DesignTokens.textPrimary),
          ),
        ],
      ),
    );
  }
}
