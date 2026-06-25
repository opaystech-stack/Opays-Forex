import 'package:freezed_annotation/freezed_annotation.dart';

part 'rag_usage.freezed.dart';

/// RagUsage — volume documentaire RAG consommé vis-à-vis du Quota_RAG (R2.5).
///
/// `usedBytes` est le volume cumulé des Document_Entreprise indexés ;
/// `quotaBytes` est le quota du plan courant. Convention explicite :
/// **`quotaBytes == null` signifie un quota illimité** (plan Enterprise).
///
/// Désérialisation robuste : [RagUsage.fromJson] tolère les champs absents ou
/// mal typés ; un `usedBytes` négatif est ramené à `0`.
@freezed
class RagUsage with _$RagUsage {
  @Assert('usedBytes >= 0', 'usedBytes ne peut pas être négatif')
  @Assert(
    'quotaBytes == null || quotaBytes >= 0',
    'quotaBytes doit être null (illimité) ou positif',
  )
  const factory RagUsage({
    /// Volume cumulé consommé, en octets.
    required int usedBytes,

    /// Quota du plan courant en octets ; `null` = illimité (Enterprise).
    int? quotaBytes,
  }) = _RagUsage;

  const RagUsage._();

  /// Construit un [RagUsage] depuis un JSON Backend de façon tolérante.
  ///
  /// `quotaBytes` absent **ou** explicitement `null` ⇒ illimité. Une sentinelle
  /// négative (ex. `-1`, convention « illimité » côté quotas) est aussi
  /// interprétée comme illimitée.
  factory RagUsage.fromJson(Map<String, dynamic> json) {
    final used = (json['usedBytes'] as num?)?.toInt() ?? 0;
    final quotaRaw = (json['quotaBytes'] as num?)?.toInt();
    return RagUsage(
      usedBytes: used < 0 ? 0 : used,
      quotaBytes: (quotaRaw == null || quotaRaw < 0) ? null : quotaRaw,
    );
  }

  /// `true` si le quota est illimité (`quotaBytes == null`).
  bool get isUnlimited => quotaBytes == null;

  /// Octets restants avant d'atteindre le quota ; `null` si illimité.
  int? get remainingBytes {
    final quota = quotaBytes;
    if (quota == null) return null;
    final remaining = quota - usedBytes;
    return remaining < 0 ? 0 : remaining;
  }

  /// `true` si le quota est atteint ou dépassé (jamais le cas si illimité).
  bool get isExhausted {
    final quota = quotaBytes;
    if (quota == null) return false;
    return usedBytes >= quota;
  }

  /// Ratio d'occupation borné à `[0, 1]` ; `0.0` si illimité (jauge vide).
  double get ratio {
    final quota = quotaBytes;
    if (quota == null || quota <= 0) return 0;
    final occupied = usedBytes / quota;
    return occupied > 1 ? 1 : occupied;
  }

  /// Sérialise vers JSON (`quotaBytes` reste `null` si illimité).
  Map<String, dynamic> toJson() => <String, dynamic>{
        'usedBytes': usedBytes,
        'quotaBytes': quotaBytes,
      };
}
