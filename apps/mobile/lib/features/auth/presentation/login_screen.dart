import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../data/auth_repository.dart';

/// Écran de connexion (téléphone + mot de passe).
///
/// En cas de succès, redirige vers la caisse (`/pos`).
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).login(
            phone: _phoneController.text.trim(),
            password: _passwordController.text,
          );
      if (mounted) {
        await Navigator.of(context).pushReplacementNamed('/pos');
      }
    } on DioException catch (e) {
      if (mounted) setState(() => _error = _messageForDioError(e));
    } catch (_) {
      // Filet de sécurité : aucune erreur ne doit échouer silencieusement.
      if (mounted) {
        setState(() => _error =
            'Une erreur inattendue est survenue. Veuillez réessayer.');
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  /// Traduit une [DioException] en message utilisateur clair (français).
  String _messageForDioError(DioException e) {
    switch (e.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        return 'Impossible de joindre le serveur. '
            'Vérifiez votre connexion réseau.';
      case DioExceptionType.badResponse:
        if (e.response?.statusCode == 401) {
          return 'Numéro de téléphone ou mot de passe incorrect';
        }
        return 'Erreur du serveur (${e.response?.statusCode ?? '??'}). '
            'Veuillez réessayer.';
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
      case DioExceptionType.unknown:
        return 'Impossible de joindre le serveur. '
            'Vérifiez votre connexion réseau.';
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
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
                      gradient: AppColors.accentGradient,
                      shape: BoxShape.circle,
                      boxShadow: AppShadows.soft,
                    ),
                    child: const Icon(Icons.storefront_rounded,
                        color: Colors.white, size: 44),
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                Text('OpaysBiz', textAlign: TextAlign.center, style: text.titleLarge),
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
                  onPressed: _submitting ? null : _submit,
                  child: _submitting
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
                if (_error != null) ...[
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    _error!,
                    key: const Key('login_error'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: AppColors.danger),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
