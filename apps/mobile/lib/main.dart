import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/theme/app_theme.dart';
import 'core/widgets/app_card.dart';
import 'core/widgets/pressable.dart';
import 'features/auth/presentation/login_screen.dart';
import 'features/financing/presentation/financing_screen.dart';
import 'features/insurance/presentation/insurance_screen.dart';
import 'features/pos/presentation/pos_screen.dart';
import 'features/profile/presentation/country_screen.dart';
import 'features/subscription/presentation/subscription_screen.dart';
import 'features/voice_sale/presentation/voice_home_screen.dart';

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
      theme: AppTheme.light,
      routes: {
        '/pos': (_) => const PosScreen(),
        '/voice': (_) => const VoiceHomeScreen(),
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
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('OpaysBiz')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Text('Votre commerce, simplement.', style: text.titleLarge),
          const SizedBox(height: AppSpacing.xs),
          Text('Parlez. Vendez. Gérez.', style: text.bodyMedium),
          const SizedBox(height: AppSpacing.lg),
          _FeaturedVoiceCard(),
          const SizedBox(height: AppSpacing.lg),
          const _NavTile(
            icon: Icons.point_of_sale_rounded,
            title: 'Caisse',
            subtitle: 'Vente rapide (offline-first)',
            route: '/pos',
          ),
          const SizedBox(height: AppSpacing.md),
          const _NavTile(
            icon: Icons.savings_rounded,
            title: 'Financement',
            subtitle: 'Score IA + demande de micro-crédit',
            route: '/financing',
          ),
          const SizedBox(height: AppSpacing.md),
          const _NavTile(
            icon: Icons.shield_rounded,
            title: 'Assurance',
            subtitle: 'Couvertures & souscription',
            route: '/insurance',
          ),
          const SizedBox(height: AppSpacing.md),
          const _NavTile(
            icon: Icons.public_rounded,
            title: 'Pays & préférences',
            subtitle: 'Pays / langue / devise',
            route: '/country',
          ),
          const SizedBox(height: AppSpacing.md),
          const _NavTile(
            icon: Icons.workspace_premium_rounded,
            title: 'Abonnement',
            subtitle: 'Plan, quotas & fonctionnalités',
            route: '/subscription',
          ),
        ],
      ),
    );
  }
}

class _FeaturedVoiceCard extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Pressable(
      onTap: () => Navigator.of(context).pushNamed('/voice'),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          gradient: AppColors.accentGradient,
          borderRadius: AppRadii.card,
          boxShadow: AppShadows.soft,
        ),
        child: Row(
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.22),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.mic_rounded, color: Colors.white, size: 30),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Vente vocale',
                    style: text.titleLarge?.copyWith(color: Colors.white),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Dictez une vente en quelques secondes',
                    style: text.bodyMedium?.copyWith(
                      color: Colors.white.withValues(alpha: 0.9),
                    ),
                  ),
                ],
              ),
            ),
            const Icon(Icons.arrow_forward_rounded, color: Colors.white),
          ],
        ),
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
    final text = Theme.of(context).textTheme;
    return AppCard(
      onTap: () => Navigator.of(context).pushNamed(route),
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: AppColors.surfaceMuted,
              borderRadius: BorderRadius.circular(AppRadii.sm),
            ),
            child: Icon(icon, color: AppColors.accent),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: text.titleMedium),
                const SizedBox(height: 2),
                Text(subtitle, style: text.bodyMedium),
              ],
            ),
          ),
          const Icon(Icons.chevron_right_rounded,
              color: AppColors.textSecondary),
        ],
      ),
    );
  }
}
