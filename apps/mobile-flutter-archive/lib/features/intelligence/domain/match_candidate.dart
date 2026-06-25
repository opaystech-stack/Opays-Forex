import 'package:freezed_annotation/freezed_annotation.dart';

part 'match_candidate.freezed.dart';

/// MatchCandidate — candidat de Fuzzy_Match immuable (R11.2).
///
/// Rapprochement approximatif d'un Article_Extrait (`ExtractedItem`) avec un
/// produit existant du Catalogue de la Boutique_Active. `score` est un indice de
/// similarité **borné à `[0, 1]`** (0 = aucune similarité, 1 = correspondance
/// parfaite).
///
/// L'invariant `0 <= score <= 1` est garanti à la construction par un `assert`.
/// La fabrique tolérante [MatchCandidate.of] et [MatchCandidate.fromJson]
/// **bornent** (clamp) toute valeur hors plage avant construction, de sorte
/// qu'un score aberrant issu d'un calcul ou d'un JSON ne lève jamais.
@freezed
class MatchCandidate with _$MatchCandidate {
  @Assert('score >= 0.0 && score <= 1.0', 'score doit être dans [0, 1]')
  const factory MatchCandidate({
    /// Identifiant du produit candidat du Catalogue.
    required String productId,

    /// Nom canonique du produit candidat.
    required String name,

    /// Score de similarité borné à `[0, 1]`.
    required double score,
  }) = _MatchCandidate;

  const MatchCandidate._();

  /// Fabrique sûre : borne (clamp) le `score` dans `[0, 1]` avant construction.
  factory MatchCandidate.of({
    required String productId,
    required String name,
    required double score,
  }) {
    return MatchCandidate(
      productId: productId,
      name: name,
      score: _clampScore(score),
    );
  }

  /// Construit un [MatchCandidate] depuis un JSON de façon tolérante : champs
  /// absents/mal typés ⇒ valeurs sûres, `score` borné à `[0, 1]`.
  factory MatchCandidate.fromJson(Map<String, dynamic> json) {
    return MatchCandidate(
      productId: _asString(json['productId'])?.trim() ?? '',
      name: _asString(json['name'])?.trim() ?? '',
      score: _clampScore((json['score'] as num?)?.toDouble() ?? 0),
    );
  }

  /// Sérialise vers JSON.
  Map<String, dynamic> toJson() => <String, dynamic>{
        'productId': productId,
        'name': name,
        'score': score,
      };
}

/// Borne un score dans `[0, 1]` ; les `NaN` retombent sur `0`.
double _clampScore(double value) {
  if (value.isNaN || value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/// Renvoie la valeur si c'est une `String`, sinon `null` (jamais de cast-crash).
String? _asString(Object? raw) => raw is String ? raw : null;
