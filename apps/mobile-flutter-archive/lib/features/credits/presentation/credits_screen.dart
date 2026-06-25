import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/entities/credit.dart';
import '../../../domain/entities/customer.dart';
import '../../../domain/money.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../../customers/data/customers_repository.dart';
import '../../profile/presentation/country_screen.dart';
import '../data/credits_repository.dart';
import '../domain/credit_math.dart';
import 'whatsapp_reminder_button.dart';

/// Liste réactive des Credits de la Boutique_Active (R15.1), lue localement.
final creditsListProvider = FutureProvider<List<Credit>>((ref) {
  // Dépend de la Boutique_Active : la liste est recalculée à chaque bascule.
  ref.watch(activeStoreIdProvider);
  return ref.watch(creditsRepositoryProvider).list();
});

/// Écran Crédits — prêts clients et remboursements (R14.x, R15.x, R16.x).
///
/// Lecture locale offline-first (R15.1) ; création de crédit (R14.1) et
/// remboursement (R15.3) via écriture locale + File_Sync. Le solde restant est
/// recalculé via `CreditMath` (R15.4). Libellés français, charte OpaysBiz.
class CreditsScreen extends ConsumerWidget {
  const CreditsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final creditsAsync = ref.watch(creditsListProvider);
    final hasActiveStore = ref.watch(activeStoreIdProvider).isNotEmpty;

    return Scaffold(
      appBar: AppBar(title: const Text('Crédits')),
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('add_credit_fab'),
        onPressed:
            hasActiveStore ? () => _openCreateSheet(context, ref) : null,
        icon: const Icon(Icons.add_card_rounded),
        label: const Text('Nouveau crédit'),
      ),
      body: creditsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => _CenteredCard(message: 'Erreur de chargement : $e'),
        data: (credits) {
          if (!hasActiveStore) {
            return const _Hint(
              icon: Icons.store_mall_directory_outlined,
              message: 'Sélectionnez une boutique active pour gérer les '
                  'crédits.',
            );
          }
          if (credits.isEmpty) {
            return const _Hint(
              icon: Icons.credit_score_outlined,
              message: 'Aucun crédit pour le moment.',
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: credits.length,
            separatorBuilder: (_, __) =>
                const SizedBox(height: AppSpacing.md),
            itemBuilder: (_, index) => _CreditTile(credit: credits[index]),
          );
        },
      ),
    );
  }

  Future<void> _openCreateSheet(BuildContext context, WidgetRef ref) async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _CreateCreditSheet(),
    );
    if (created ?? false) {
      ref.invalidate(creditsListProvider);
    }
  }
}

class _CreditTile extends ConsumerWidget {
  const _CreditTile({required this.credit});

  final Credit credit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final text = Theme.of(context).textTheme;
    final balance = CreditMath.balanceOf(credit);
    final customerName = _resolveCustomerName(ref, credit.customerId);
    return AppCard(
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => CreditDetailScreen(creditId: credit.id),
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: DesignTokens.surfaceMuted,
              borderRadius: BorderRadius.circular(AppRadii.sm),
            ),
            child: Icon(
              balance == 0
                  ? Icons.check_circle_rounded
                  : Icons.account_balance_wallet_rounded,
              color: balance == 0 ? DesignTokens.success : DesignTokens.accent,
            ),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(customerName, style: text.titleMedium),
                Text(
                  'Prêté : ${formatMoney(credit.principalMinor, credit.currency)}',
                  style: text.bodySmall,
                ),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                formatMoney(balance, credit.currency),
                style: text.titleMedium?.copyWith(
                  color: DesignTokens.textPrimary,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text(
                balance == 0 ? 'Soldé' : 'Solde restant',
                style: text.bodySmall,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Détail d'un Credit : historique des Remboursements, ajout d'un Remboursement
/// (R15.3) et relance WhatsApp si retard (R16.1).
class CreditDetailScreen extends ConsumerWidget {
  const CreditDetailScreen({required this.creditId, super.key});

  final String creditId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detailAsync = ref.watch(_creditDetailProvider(creditId));
    return Scaffold(
      appBar: AppBar(title: const Text('Détail du crédit')),
      body: detailAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => _CenteredCard(message: 'Erreur : $e'),
        data: (credit) {
          if (credit == null) {
            return const _Hint(
              icon: Icons.search_off_rounded,
              message: 'Crédit introuvable.',
            );
          }
          final balance = CreditMath.balanceOf(credit);
          final customer = _resolveCustomer(ref, credit.customerId);
          final text = Theme.of(context).textTheme;
          return ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      customer?.name ?? 'Client',
                      style: text.titleLarge,
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    _AmountRow(
                      label: 'Montant prêté',
                      value: formatMoney(
                        credit.principalMinor,
                        credit.currency,
                      ),
                    ),
                    _AmountRow(
                      label: 'Solde restant',
                      value: formatMoney(balance, credit.currency),
                      emphasize: true,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
              Text('Remboursements', style: text.titleMedium),
              const SizedBox(height: AppSpacing.sm),
              if (credit.payments.isEmpty)
                const _Hint(
                  icon: Icons.receipt_long_outlined,
                  message: 'Aucun remboursement enregistré.',
                )
              else
                AppCard(
                  child: Column(
                    children: [
                      for (final payment in credit.payments)
                        Padding(
                          padding: const EdgeInsets.symmetric(
                            vertical: AppSpacing.xs,
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.payments_rounded,
                                size: 18,
                                color: DesignTokens.accent,
                              ),
                              const SizedBox(width: AppSpacing.sm),
                              Expanded(
                                child: Text(
                                  formatMoney(
                                    payment.amountMinor,
                                    payment.currency,
                                  ),
                                  style: text.bodyMedium?.copyWith(
                                    color: DesignTokens.textPrimary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              const SizedBox(height: AppSpacing.lg),
              if (balance > 0)
                FilledButton.icon(
                  key: const Key('add_payment_button'),
                  onPressed: () => _openPaymentSheet(context, ref, credit),
                  icon: const Icon(Icons.add_rounded),
                  label: const Text('Enregistrer un remboursement'),
                ),
              if (customer != null) ...[
                const SizedBox(height: AppSpacing.md),
                WhatsAppReminderButton(customer: customer, credit: credit),
              ],
            ],
          );
        },
      ),
    );
  }

  Future<void> _openPaymentSheet(
    BuildContext context,
    WidgetRef ref,
    Credit credit,
  ) async {
    final added = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _AddPaymentSheet(credit: credit),
    );
    if (added ?? false) {
      ref
        ..invalidate(_creditDetailProvider(creditId))
        ..invalidate(creditsListProvider);
    }
  }
}

/// Détail d'un Credit donné, recalculé à la demande.
final _creditDetailProvider =
    FutureProvider.family<Credit?, String>((ref, creditId) {
  return ref.watch(creditsRepositoryProvider).detail(creditId);
});

/// Feuille de création d'un Credit : choix du Client + montant prêté (R14.1).
class _CreateCreditSheet extends ConsumerStatefulWidget {
  const _CreateCreditSheet();

  @override
  ConsumerState<_CreateCreditSheet> createState() =>
      _CreateCreditSheetState();
}

class _CreateCreditSheetState extends ConsumerState<_CreateCreditSheet> {
  final _amountController = TextEditingController();
  String? _customerId;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final customerId = _customerId;
    if (customerId == null) {
      setState(() => _error = 'Sélectionnez un client.');
      return;
    }
    final currency = ref.read(selectedCurrencyProvider);
    final principalMinor = parseAmountToMinor(_amountController.text, currency);
    if (principalMinor == null || principalMinor <= 0) {
      setState(() => _error = 'Saisissez un montant strictement positif.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(creditsRepositoryProvider).create(
            customerId: customerId,
            principalMinor: principalMinor,
            currency: currency,
          );
      if (mounted) Navigator.of(context).pop(true);
    } on CreditMathException catch (e) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _error = e.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _error = 'Impossible de créer le crédit. Veuillez réessayer.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final customersAsync = ref.watch(customersListProvider);
    final currency = ref.watch(selectedCurrencyProvider);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg + bottomInset,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Nouveau crédit', style: text.titleLarge),
          const SizedBox(height: AppSpacing.lg),
          customersAsync.when(
            loading: () => const LinearProgressIndicator(),
            error: (e, _) => Text('Erreur clients : $e'),
            data: (customers) {
              if (customers.isEmpty) {
                return Text(
                  'Ajoutez d’abord un client avant de créer un crédit.',
                  style: text.bodyMedium,
                );
              }
              return DropdownButtonFormField<String>(
                key: const Key('credit_customer_dropdown'),
                initialValue: _customerId,
                decoration: const InputDecoration(labelText: 'Client'),
                items: [
                  for (final c in customers)
                    DropdownMenuItem<String>(
                      value: c.id,
                      child: Text(c.name),
                    ),
                ],
                onChanged: (value) => setState(() => _customerId = value),
              );
            },
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('credit_amount_field'),
            controller: _amountController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(
              labelText: 'Montant prêté (${currencyCode(currency)})',
              prefixIcon: const Icon(Icons.payments_rounded),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: AppSpacing.md),
            Text(
              _error!,
              key: const Key('credit_error'),
              style: const TextStyle(color: DesignTokens.danger),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          FilledButton(
            key: const Key('credit_submit'),
            onPressed: _submitting ? null : _submit,
            child: _submitting
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Créer le crédit'),
          ),
        ],
      ),
    );
  }
}

/// Feuille d'ajout d'un Remboursement (R15.3, validé par CreditMath R15.5).
class _AddPaymentSheet extends ConsumerStatefulWidget {
  const _AddPaymentSheet({required this.credit});

  final Credit credit;

  @override
  ConsumerState<_AddPaymentSheet> createState() => _AddPaymentSheetState();
}

class _AddPaymentSheetState extends ConsumerState<_AddPaymentSheet> {
  final _amountController = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final currency = widget.credit.currency;
    final amountMinor = parseAmountToMinor(_amountController.text, currency);
    if (amountMinor == null || amountMinor <= 0) {
      setState(() => _error = 'Saisissez un montant strictement positif.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(creditsRepositoryProvider).addPayment(
            creditId: widget.credit.id,
            amountMinor: amountMinor,
          );
      if (mounted) Navigator.of(context).pop(true);
    } on CreditMathException catch (e) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _error = e.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _error = 'Impossible d’enregistrer le remboursement. Réessayez.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final balance = CreditMath.balanceOf(widget.credit);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg + bottomInset,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Remboursement', style: text.titleLarge),
          const SizedBox(height: AppSpacing.xs),
          Text(
            'Solde restant : ${formatMoney(balance, widget.credit.currency)}',
            style: text.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            key: const Key('payment_amount_field'),
            controller: _amountController,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(
              labelText:
                  'Montant remboursé (${currencyCode(widget.credit.currency)})',
              prefixIcon: const Icon(Icons.payments_rounded),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: AppSpacing.md),
            Text(
              _error!,
              key: const Key('payment_error'),
              style: const TextStyle(color: DesignTokens.danger),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          FilledButton(
            key: const Key('payment_submit'),
            onPressed: _submitting ? null : _submit,
            child: _submitting
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Enregistrer'),
          ),
        ],
      ),
    );
  }
}

/// Convertit un montant majeur saisi (ex. « 25,50 ») en unités mineures selon la
/// devise (XOF/XAF sans décimale). Renvoie `null` si la saisie est invalide.
int? parseAmountToMinor(String input, Currency currency) {
  final normalized = input.trim().replaceAll(',', '.');
  if (normalized.isEmpty) return null;
  final value = double.tryParse(normalized);
  if (value == null || value.isNaN || value.isInfinite || value < 0) {
    return null;
  }
  final digits = minorUnitDigits(currency);
  final factor = digits == 2 ? 100 : 1;
  return (value * factor).round();
}

String _resolveCustomerName(WidgetRef ref, String customerId) {
  return _resolveCustomer(ref, customerId)?.name ?? 'Client';
}

Customer? _resolveCustomer(WidgetRef ref, String customerId) {
  final customers = ref.watch(customersListProvider).valueOrNull;
  if (customers == null) return null;
  for (final c in customers) {
    if (c.id == customerId) return c;
  }
  return null;
}

class _AmountRow extends StatelessWidget {
  const _AmountRow({
    required this.label,
    required this.value,
    this.emphasize = false,
  });

  final String label;
  final String value;
  final bool emphasize;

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
            style: (emphasize ? text.titleMedium : text.bodyMedium)?.copyWith(
              color: DesignTokens.textPrimary,
              fontWeight: emphasize ? FontWeight.w700 : FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _Hint extends StatelessWidget {
  const _Hint({required this.icon, required this.message});

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: DesignTokens.textSecondary),
            const SizedBox(height: AppSpacing.md),
            Text(
              message,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ],
        ),
      ),
    );
  }
}

class _CenteredCard extends StatelessWidget {
  const _CenteredCard({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: AppCard(child: Text(message)),
      ),
    );
  }
}
