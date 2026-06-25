import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../application/session_controller.dart';
import 'login_screen.dart';

/// Porte de session : décide de l'écran initial selon l'état d'authentification.
///
/// Conforme au Requirement 2.4 : si des jetons valides sont déjà présents dans
/// le Stockage_Securise, l'écran principal ([authenticatedChild]) s'ouvre
/// directement, sans redemander les identifiants. Sinon, l'écran de connexion
/// est affiché. Pendant la reprise de session (état initial inconnu), un écran
/// de chargement bref est présenté — il s'agit d'un accès local au stockage
/// sécurisé, jamais d'un chargement réseau bloquant (offline-first).
///
/// Tous les libellés sont en français quel que soit le réglage de langue (R19.7).
class SessionGate extends ConsumerWidget {
  const SessionGate({required this.authenticatedChild, super.key});

  /// Écran principal affiché lorsqu'une session valide est disponible.
  final Widget authenticatedChild;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(sessionControllerProvider.select((s) => s.status));

    switch (status) {
      case SessionStatus.authenticated:
        return authenticatedChild;
      case SessionStatus.unauthenticated:
        return const LoginScreen();
      case SessionStatus.unknown:
        return const _SessionSplash();
    }
  }
}

/// Écran de chargement transitoire affiché pendant la reprise de session.
class _SessionSplash extends StatelessWidget {
  const _SessionSplash();

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 88,
                height: 88,
                decoration: const BoxDecoration(
                  gradient: DesignTokens.accentGradient,
                  shape: BoxShape.circle,
                  boxShadow: AppShadows.soft,
                ),
                child: const Icon(
                  Icons.storefront_rounded,
                  color: Colors.white,
                  size: 44,
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
              Text('OpaysBiz', style: text.titleLarge),
              const SizedBox(height: AppSpacing.lg),
              const SizedBox(
                height: 24,
                width: 24,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
              const SizedBox(height: AppSpacing.md),
              Semantics(
                liveRegion: true,
                child: Text('Chargement…', style: text.bodyMedium),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
