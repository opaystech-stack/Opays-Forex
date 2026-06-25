import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../application/session_controller.dart';
import '../data/auth_repository.dart';
import '../domain/registration_validator.dart';

/// Écran d'inscription d'un nouveau Commercant (entreprise + Proprietaire).
///
/// Conforme au Requirement 1.5 : la validation des champs s'effectue **côté
/// client, avant toute transmission au Backend**. Si un champ obligatoire est
/// absent ou invalide, la soumission est bloquée et le champ fautif est signalé
/// en français — aucun appel `POST /auth/register` n'est émis tant que le
/// formulaire n'est pas valide.
///
/// La logique de validation est entièrement déléguée à [RegistrationValidator]
/// (couche `domain` pure) ; cet écran ne fait que la câbler à l'UI et au
/// [AuthRepository] (couche `data`).
class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _businessController = TextEditingController();
  final _nameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();

  /// Messages d'erreur par champ, alimentés par [RegistrationValidator].
  /// Vide tant qu'aucune soumission n'a été tentée ou que le formulaire est valide.
  Map<RegistrationField, String> _fieldErrors = const {};

  bool _submitting = false;
  String? _formError;

  @override
  void dispose() {
    _businessController.dispose();
    _nameController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    // R1.5 : validation locale AVANT tout appel réseau. Si le formulaire est
    // invalide, on signale les champs fautifs et on bloque la soumission —
    // aucun `POST /auth/register` n'est émis.
    final result = RegistrationValidator.validate(
      businessName: _businessController.text,
      name: _nameController.text,
      phone: _phoneController.text,
      password: _passwordController.text,
    );

    if (!result.isValid) {
      setState(() {
        _fieldErrors = result.errors;
        _formError = null;
      });
      return;
    }

    setState(() {
      _fieldErrors = const {};
      _formError = null;
      _submitting = true;
    });

    try {
      await ref.read(authRepositoryProvider).register(
            RegisterInput(
              businessName: _businessController.text.trim(),
              name: _nameController.text.trim(),
              phone: _phoneController.text.trim(),
              password: _passwordController.text,
            ),
          );
      if (mounted) {
        // Inscription réussie : les jetons sont déjà persistés par le dépôt.
        // On marque la session authentifiée (R2.2) pour que la SessionGate
        // ouvre l'écran principal, puis on revient à la racine si l'écran a été
        // atteint via une route empilée (depuis la connexion).
        ref.read(sessionControllerProvider.notifier).markAuthenticated();
        final navigator = Navigator.of(context);
        if (navigator.canPop()) {
          navigator.popUntil((route) => route.isFirst);
        }
      }
    } on AccountAlreadyExistsException catch (e) {
      // R1.4 : numéro déjà associé à un Tenant existant.
      if (mounted) setState(() => _formError = e.message);
    } on DioException catch (e) {
      if (mounted) setState(() => _formError = _messageForDioError(e));
    } catch (_) {
      if (mounted) {
        setState(() => _formError =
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
      case DioExceptionType.badCertificate:
      case DioExceptionType.cancel:
      case DioExceptionType.unknown:
        return 'Impossible de joindre le serveur. '
            'Vérifiez votre connexion réseau.';
      case DioExceptionType.badResponse:
        return 'Erreur du serveur (${e.response?.statusCode ?? '??'}). '
            'Veuillez réessayer.';
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Créer mon compte')),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 380),
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                Text('Bienvenue sur OpaysBiz', style: text.titleLarge),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  'Quelques informations pour démarrer.',
                  style: text.bodyMedium,
                ),
                const SizedBox(height: AppSpacing.lg),
                TextField(
                  key: const Key('register_business'),
                  controller: _businessController,
                  textInputAction: TextInputAction.next,
                  decoration: InputDecoration(
                    labelText: "Nom de l'entreprise",
                    prefixIcon: const Icon(Icons.storefront_rounded),
                    errorText: _fieldErrors[RegistrationField.businessName],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  key: const Key('register_name'),
                  controller: _nameController,
                  textInputAction: TextInputAction.next,
                  decoration: InputDecoration(
                    labelText: 'Votre nom',
                    prefixIcon: const Icon(Icons.person_rounded),
                    errorText: _fieldErrors[RegistrationField.name],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  key: const Key('register_phone'),
                  controller: _phoneController,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.next,
                  decoration: InputDecoration(
                    labelText: 'Téléphone (+243...)',
                    prefixIcon: const Icon(Icons.phone_rounded),
                    errorText: _fieldErrors[RegistrationField.phone],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  key: const Key('register_password'),
                  controller: _passwordController,
                  obscureText: true,
                  decoration: InputDecoration(
                    labelText: 'Mot de passe',
                    prefixIcon: const Icon(Icons.lock_rounded),
                    errorText: _fieldErrors[RegistrationField.password],
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                FilledButton(
                  key: const Key('register_submit'),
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
                      : const Text('Créer mon compte'),
                ),
                if (_formError != null) ...[
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    _formError!,
                    key: const Key('register_error'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: DesignTokens.danger),
                  ),
                ],
                const SizedBox(height: AppSpacing.md),
                TextButton(
                  key: const Key('register_to_login'),
                  onPressed: _submitting
                      ? null
                      : () =>
                          Navigator.of(context).pushReplacementNamed('/login'),
                  child: const Text("J'ai déjà un compte — Se connecter"),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
