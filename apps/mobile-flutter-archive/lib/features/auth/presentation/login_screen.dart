import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../application/session_controller.dart';

/// Écran de connexion (téléphone + mot de passe).
///
/// La logique d'authentification est entièrement déléguée au
/// [SessionController] (couche `application`) : cet écran ne fait que câbler les
/// champs et observer l'état de session. En cas de succès, la porte de session
/// (`SessionGate`) bascule automatiquement vers l'écran principal (R2.2) ; si
/// l'écran est atteint via une route empilée, on revient à la racine pour
/// révéler la porte de session.
///
/// Gestion d'échec de connexion (R2.3) : le message affiché est **générique** en
/// français et ne révèle pas quel champ est incorrect ; aucun jeton n'est
/// conservé et le Commercant reste sur l'écran de connexion — ces garanties sont
/// portées par le [SessionController].
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();

  @override
  void dispose() {
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final ok = await ref.read(sessionControllerProvider.notifier).signIn(
          phone: _phoneController.text.trim(),
          password: _passwordController.text,
        );
    if (!ok || !mounted) return;
    // Succès : si l'écran de connexion a été atteint via une route empilée
    // (ex. depuis l'inscription), on revient à la racine pour laisser la
    // SessionGate présenter l'écran principal. Lorsque l'écran est la racine,
    // la bascule d'état suffit (rien à dépiler).
    final navigator = Navigator.of(context);
    if (navigator.canPop()) {
      navigator.popUntil((route) => route.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final session = ref.watch(sessionControllerProvider);
    final submitting = session.submitting;
    final error = session.errorMessage;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 380),
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                const SizedBox(height: AppSpacing.xl),
                Center(
                  child: Container(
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
                ),
                const SizedBox(height: AppSpacing.lg),
                Text('OpaysBiz',
                    textAlign: TextAlign.center, style: text.titleLarge),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  'Parlez. Vendez. Gérez.',
                  textAlign: TextAlign.center,
                  style: text.bodyMedium,
                ),
                const SizedBox(height: AppSpacing.xl),
                TextField(
                  key: const Key('login_phone'),
                  controller: _phoneController,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(
                    labelText: 'Téléphone (+243...)',
                    prefixIcon: Icon(Icons.phone_rounded),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  key: const Key('login_password'),
                  controller: _passwordController,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Mot de passe',
                    prefixIcon: Icon(Icons.lock_rounded),
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                FilledButton(
                  key: const Key('login_submit'),
                  onPressed: submitting ? null : _submit,
                  child: submitting
                      ? const SizedBox(
                          height: 18,
                          width: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Text('Se connecter'),
                ),
                if (error != null) ...[
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    error,
                    key: const Key('login_error'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: DesignTokens.danger),
                  ),
                ],
                const SizedBox(height: AppSpacing.md),
                TextButton(
                  key: const Key('login_to_register'),
                  onPressed: submitting
                      ? null
                      : () => Navigator.of(context).pushNamed('/register'),
                  child: const Text('Créer un compte'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
