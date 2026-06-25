import 'package:freezed_annotation/freezed_annotation.dart';

part 'subscription_view.freezed.dart';

/// SubscriptionView — vue de gating dérivée de l'abonnement courant (R8.7, R9.3).
///
/// Modèle immuable côté présentation : `plan` est le code du plan courant
/// (`GRATUIT` / `PRO` / `ENTERPRISE`, miroir du Backend) et `lockedFeatures` est
/// l'ensemble des clés de fonctionnalités **verrouillées** (hors plan courant).
/// L'App_Mobile dérive l'affichage verrouillé/déverrouillé exclusivement à
/// partir de l'abonnement retourné par `GET /subscription` (R9.3).
///
/// Les clés de fonctionnalité sont des chaînes (miroir du catalogue Backend,
/// cf. `kAllFeatureKeys` / `rag_vectoriel`, `ai_assistant`).
///
/// Désérialisation robuste : [SubscriptionView.fromJson] tolère les champs
/// absents/mal typés et n'agrège que des clés non vides.
@freezed
class SubscriptionView with _$SubscriptionView {
  const factory SubscriptionView({
    /// Code du plan courant (ex. `GRATUIT`, `PRO`, `ENTERPRISE`).
    required String plan,

    /// Clés des fonctionnalités verrouillées (hors plan courant).
    @Default(<String>{}) Set<String> lockedFeatures,
  }) = _SubscriptionView;

  const SubscriptionView._();

  /// Construit une [SubscriptionView] depuis un JSON de façon tolérante.
  ///
  /// Accepte `lockedFeatures` (clés verrouillées explicites) ; à défaut, dérive
  /// les clés verrouillées par différence entre `allFeatures` et `features`
  /// (clés déverrouillées du plan), si ces listes sont fournies.
  factory SubscriptionView.fromJson(Map<String, dynamic> json) {
    final plan = _asString(json['plan'])?.trim() ??
        _asString(json['planCode'])?.trim() ??
        '';
    return SubscriptionView(
      plan: plan,
      lockedFeatures: _resolveLockedFeatures(json),
    );
  }

  /// `true` si la fonctionnalité [feature] est verrouillée pour le plan courant.
  bool isLocked(String feature) => lockedFeatures.contains(feature);

  /// `true` si la fonctionnalité [feature] est accessible (non verrouillée).
  bool isUnlocked(String feature) => !lockedFeatures.contains(feature);

  /// Sérialise vers JSON.
  Map<String, dynamic> toJson() => <String, dynamic>{
        'plan': plan,
        'lockedFeatures': lockedFeatures.toList(growable: false),
      };
}

/// Résout l'ensemble des clés verrouillées de façon tolérante.
Set<String> _resolveLockedFeatures(Map<String, dynamic> json) {
  final explicit = _stringSet(json['lockedFeatures']);
  if (explicit.isNotEmpty) return explicit;

  // Dérivation optionnelle : (toutes les fonctionnalités) - (celles du plan).
  final all = _stringSet(json['allFeatures']);
  if (all.isEmpty) return <String>{};
  final unlocked = _stringSet(json['features']);
  return all.difference(unlocked);
}

/// Convertit une valeur JSON en `Set<String>` non vide, en ignorant les
/// éléments vides ou mal typés.
Set<String> _stringSet(Object? raw) {
  if (raw is! List) return <String>{};
  return raw
      .whereType<String>()
      .map((value) => value.trim())
      .where((value) => value.isNotEmpty)
      .toSet();
}

/// Renvoie la valeur si c'est une `String`, sinon `null` (jamais de cast-crash).
String? _asString(Object? raw) => raw is String ? raw : null;
