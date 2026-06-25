import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../domain/entities/customer.dart';
import '../../admin/stores/application/store_selector_controller.dart';
import '../data/customers_repository.dart';
import 'customer_whatsapp_actions.dart';

/// Écran Base_Clients — annuaire des Clients de la Boutique_Active (R13.x).
///
/// Liste les Clients lus **exclusivement** depuis le Stockage_Local (offline-first,
/// R13.2) et permet d'en créer un nouveau (écriture locale + File_Sync, R13.1).
/// Les actions de Partage_WhatsApp sont conditionnées à la présence d'un numéro
/// WhatsApp sur la fiche (R13.4). Libellés en français, charte OpaysBiz.
class CustomersScreen extends ConsumerWidget {
  const CustomersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final customersAsync = ref.watch(customersListProvider);
    final hasActiveStore = ref.watch(activeStoreIdProvider).isNotEmpty;

    return Scaffold(
      appBar: AppBar(title: const Text('Clients')),
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('add_customer_fab'),
        onPressed:
            hasActiveStore ? () => _openCreateSheet(context, ref) : null,
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Nouveau client'),
      ),
      body: customersAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => _ErrorCard(message: 'Erreur de chargement : $e'),
        data: (customers) {
          if (!hasActiveStore) {
            return const _Hint(
              icon: Icons.store_mall_directory_outlined,
              message: 'Sélectionnez une boutique active pour gérer les '
                  'clients.',
            );
          }
          if (customers.isEmpty) {
            return const _Hint(
              icon: Icons.people_outline_rounded,
              message: 'Aucun client pour le moment. Ajoutez votre premier '
                  'client.',
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: customers.length,
            separatorBuilder: (_, __) =>
                const SizedBox(height: AppSpacing.md),
            itemBuilder: (_, index) =>
                _CustomerTile(customer: customers[index]),
          );
        },
      ),
    );
  }

  Future<void> _openCreateSheet(BuildContext context, WidgetRef ref) async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _CreateCustomerSheet(),
    );
    if (created ?? false) {
      ref.invalidate(customersListProvider);
    }
  }
}

class _CustomerTile extends StatelessWidget {
  const _CustomerTile({required this.customer});

  final Customer customer;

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
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: DesignTokens.surfaceMuted,
                  borderRadius: BorderRadius.circular(AppRadii.sm),
                ),
                child: const Icon(
                  Icons.person_rounded,
                  color: DesignTokens.accent,
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(customer.name, style: text.titleMedium),
                    if ((customer.phone ?? '').isNotEmpty)
                      Text(customer.phone!, style: text.bodySmall),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          CustomerWhatsAppShareButton(
            customer: customer,
            label: 'Contacter sur WhatsApp',
            onShare: (service) => service.shareInvoice(
              message: 'Bonjour ${customer.name}, merci pour votre confiance.',
              recipientPhone: customer.whatsapp,
            ),
          ),
        ],
      ),
    );
  }
}

/// Feuille de création d'un Client (nom, téléphone, WhatsApp).
class _CreateCustomerSheet extends ConsumerStatefulWidget {
  const _CreateCustomerSheet();

  @override
  ConsumerState<_CreateCustomerSheet> createState() =>
      _CreateCustomerSheetState();
}

class _CreateCustomerSheetState extends ConsumerState<_CreateCustomerSheet> {
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _whatsappController = TextEditingController();

  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    _whatsappController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Le nom du client est obligatoire.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(customersRepositoryProvider).create(
            name: name,
            storeId: ref.read(activeStoreIdProvider),
            phone: _phoneController.text,
            whatsapp: _whatsappController.text,
          );
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _error = 'Impossible de créer le client. Veuillez réessayer.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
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
          Text('Nouveau client', style: text.titleLarge),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            key: const Key('customer_name_field'),
            controller: _nameController,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(
              labelText: 'Nom du client',
              prefixIcon: Icon(Icons.person_rounded),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('customer_phone_field'),
            controller: _phoneController,
            keyboardType: TextInputType.phone,
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(
              labelText: 'Téléphone (optionnel)',
              prefixIcon: Icon(Icons.phone_rounded),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('customer_whatsapp_field'),
            controller: _whatsappController,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(
              labelText: 'WhatsApp (optionnel, +243...)',
              prefixIcon: Icon(Icons.chat_rounded),
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: AppSpacing.md),
            Text(
              _error!,
              key: const Key('customer_error'),
              style: const TextStyle(color: DesignTokens.danger),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          FilledButton(
            key: const Key('customer_submit'),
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

class _ErrorCard extends StatelessWidget {
  const _ErrorCard({required this.message});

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
