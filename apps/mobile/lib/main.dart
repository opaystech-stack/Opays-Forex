import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'features/auth/presentation/login_screen.dart';
import 'features/financing/presentation/financing_screen.dart';
import 'features/insurance/presentation/insurance_screen.dart';
import 'features/pos/presentation/pos_screen.dart';
import 'features/profile/presentation/country_screen.dart';
import 'features/subscription/presentation/subscription_screen.dart';

void main() {
  runApp(const ProviderScope(child: OpaysBizApp()));
}

class OpaysBizApp extends StatelessWidget {
  const OpaysBizApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'OpaysBiz',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: const Color(0xFF0F2A36),
      ),
      routes: {
        '/pos': (_) => const PosScreen(),
        '/home': (_) => const _HomeScreen(),
        '/financing': (_) => const FinancingScreen(),
        '/insurance': (_) => const InsuranceScreen(),
        '/country': (_) => const CountryScreen(),
        '/subscription': (_) => const SubscriptionScreen(),
      },
      home: const LoginScreen(),
    );
  }
}

class _HomeScreen extends StatelessWidget {
  const _HomeScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('OpaysBiz')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: const [
          Padding(
            padding: EdgeInsets.symmetric(vertical: 16),
            child: Text(
              'OpaysBiz — votre commerce, simplement.\n'
              'Parlez. Vendez. Gérez.',
              textAlign: TextAlign.center,
            ),
          ),
          _NavTile(
            icon: Icons.point_of_sale,
            title: 'Caisse',
            subtitle: 'Vente rapide (offline-first)',
            route: '/pos',
          ),
          _NavTile(
            icon: Icons.savings_outlined,
            title: 'Financement',
            subtitle: 'Score IA + demande de micro-crédit',
            route: '/financing',
          ),
          _NavTile(
            icon: Icons.shield_outlined,
            title: 'Assurance',
            subtitle: 'Couvertures & souscription',
            route: '/insurance',
          ),
          _NavTile(
            icon: Icons.public,
            title: 'Pays & préférences',
            subtitle: 'Pays / langue / devise',
            route: '/country',
          ),
          _NavTile(
            icon: Icons.workspace_premium_outlined,
            title: 'Abonnement',
            subtitle: 'Plan, quotas & fonctionnalités',
            route: '/subscription',
          ),
        ],
      ),
    );
  }
}

class _NavTile extends StatelessWidget {
  const _NavTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.route,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String route;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        leading: Icon(icon),
        title: Text(title),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_right),
        onTap: () => Navigator.of(context).pushNamed(route),
      ),
    );
  }
}
