import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../domain/money.dart';
import '../data/subscription_repository.dart';
import '../domain/subscription.dart';

final subscriptionRepositoryProvider = Provider<SubscriptionRepository>(
  (ref) => SubscriptionRepository(ref.watch(apiClientProvider)),
);

/// Abonnement courant du tenant — `GET /subscription`.
final subscriptionOverviewProvider = FutureProvider<SubscriptionOverview>(
  (ref) => ref.watch(subscriptionRepositoryProvider).fetchOverview(),
);

String _quota(int value) => value == -1 ? 'Illimité' : value.toString();

/// Écran « Abonnement » : plan courant, usage vs quotas, fonctionnalités incluses.
class SubscriptionScreen extends ConsumerWidget {
  const SubscriptionScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(subscriptionOverviewProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Abonnement')),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Erreur de chargement: $e')),
        data: (overview) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _PlanCard(overview: overview),
            const SizedBox(height: 16),
            Text(
              'Fonctionnalités',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            ...kAllFeatureKeys.map((key) {
              final on = overview.plan.includes(key);
              return ListTile(
                dense: true,
                leading: Icon(
                  on ? Icons.check_circle : Icons.remove_circle_outline,
                  color: on ? Colors.green : Colors.grey,
                ),
                title: Text(
                  kFeatureLabels[key] ?? key,
                  style: TextStyle(
                    color: on ? null : Colors.grey,
                    decoration: on ? null : TextDecoration.lineThrough,
                  ),
                ),
              );
            }),
          ],
        ),
      ),
    );
  }
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({required this.overview});

  final SubscriptionOverview overview;

  @override
  Widget build(BuildContext context) {
    final plan = overview.plan;
    final currency = currencyFromCode(plan.currency);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('Plan ${plan.name}',
                    style: Theme.of(context).textTheme.titleLarge,),
                Chip(label: Text(plan.code)),
              ],
            ),
            if (overview.suspended)
              const Padding(
                padding: EdgeInsets.only(top: 4),
                child: Text('Compte suspendu',
                    style: TextStyle(color: Colors.red),),
              ),
            const SizedBox(height: 8),
            Text('${formatMoney(plan.priceMonthlyMinor, currency)} / mois'),
            const Divider(height: 24),
            Text('Boutiques: ${overview.storesUsed} / ${_quota(plan.maxStores)}'),
            Text('Utilisateurs: ${overview.usersUsed} / ${_quota(plan.maxUsers)}'),
            Text("Clés d'API: ${_quota(plan.maxApiKeys)}"),
          ],
        ),
      ),
    );
  }
}
