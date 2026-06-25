import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/voice_first_theme.dart';
import '../application/rag_usage_controller.dart';
import '../domain/rag_usage.dart';

/// Titre FR de la section d'usage documentaire RAG.
const String kRagUsageTitle = 'Stockage documentaire (RAG)';

/// Libellé FR du quota illimité (plan Enterprise).
const String kRagUnlimitedLabel = 'Illimité';

/// Message FR affiché lorsque l'usage ne peut être chargé (hors ligne, R7.4).
const String kRagUsageUnavailable =
    'Volume indisponible hors ligne. Réessayez avec Internet.';

/// Formate un volume en octets vers un libellé FR lisible (o, Ko, Mo, Go).
///
/// Fonction **pure** (déterministe, sans I/O) : utilise les multiples binaires
/// (1 Ko = 1024 o) et la virgule décimale française. Réutilisable par les tests.
String formatBytesFr(int bytes) {
  if (bytes < 1024) return '$bytes o';
  const units = <String>['Ko', 'Mo', 'Go', 'To'];
  var value = bytes / 1024;
  var unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  final rounded = (value * 10).round() / 10;
  // Affiche sans décimale si entier (ex. « 50 Mo »), sinon une décimale FR.
  final text = rounded == rounded.truncateToDouble()
      ? rounded.toStringAsFixed(0)
      : rounded.toStringAsFixed(1).replaceAll('.', ',');
  return '$text ${units[unitIndex]}';
}

/// RagUsageDisplay — affichage **pur** du volume utilisé et du Quota_RAG (R2.5).
///
/// Présente le volume documentaire consommé ([RagUsage.usedBytes]) vis-à-vis du
/// Quota_RAG du plan courant :
/// - quota **fini** (Pro) ⇒ « utilisé / quota » + jauge d'occupation ;
/// - quota **illimité** (Enterprise, `quotaBytes == null`) ⇒ « utilisé /
///   Illimité » sans jauge bornée.
///
/// Charte `VoiceFirstColors` (R17.1), libellés FR (R17.5). Widget sans état ni
/// I/O : il ne fait que rendre une valeur [RagUsage] fournie, ce qui le rend
/// directement testable.
class RagUsageDisplay extends StatelessWidget {
  /// Construit l'affichage d'usage à partir d'une valeur [RagUsage].
  const RagUsageDisplay({required this.usage, super.key});

  /// Usage documentaire RAG à afficher.
  final RagUsage usage;

  @override
  Widget build(BuildContext context) {
    final used = formatBytesFr(usage.usedBytes);
    final quota =
        usage.isUnlimited ? kRagUnlimitedLabel : formatBytesFr(usage.quotaBytes!);

    return Card(
      color: DesignTokens.voiceSurface,
      margin: const EdgeInsets.all(8),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            const Row(
              children: <Widget>[
                Icon(
                  Icons.folder_outlined,
                  color: DesignTokens.voiceAccent,
                  size: 20,
                ),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    kRagUsageTitle,
                    style: TextStyle(
                      color: DesignTokens.onVoicePrimary,
                      fontWeight: FontWeight.bold,
                      fontSize: 16,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              '$used / $quota',
              style: const TextStyle(
                color: DesignTokens.onVoicePrimary,
                fontSize: 22,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 8),
            if (usage.isUnlimited)
              const Text(
                kRagUnlimitedLabel,
                style: TextStyle(
                  color: DesignTokens.onVoicePrimaryMuted,
                  fontSize: 14,
                ),
              )
            else
              ClipRRect(
                borderRadius: const BorderRadius.all(Radius.circular(6)),
                child: LinearProgressIndicator(
                  value: usage.ratio,
                  minHeight: 8,
                  backgroundColor: DesignTokens.voicePrimary,
                  valueColor: const AlwaysStoppedAnimation<Color>(
                    DesignTokens.voiceAccent,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// RagUsageView — variante connectée au [ragUsageProvider] (R2.5).
///
/// Charge l'usage RAG via `GET /rag/usage` (réutilisé, tâche 7.5) et délègue le
/// rendu à [RagUsageDisplay]. Affiche un indicateur de chargement et, en cas
/// d'échec réseau (R7.4), un message FR non bloquant.
class RagUsageView extends ConsumerWidget {
  /// Construit la vue d'usage connectée.
  const RagUsageView({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncUsage = ref.watch(ragUsageProvider);
    return asyncUsage.when(
      data: (RagUsage usage) => RagUsageDisplay(usage: usage),
      loading: () => const Padding(
        padding: EdgeInsets.all(16),
        child: Center(
          child: CircularProgressIndicator(color: DesignTokens.voiceAccent),
        ),
      ),
      error: (_, __) => const Card(
        color: DesignTokens.voiceSurface,
        margin: EdgeInsets.all(8),
        child: Padding(
          padding: EdgeInsets.all(16),
          child: Text(
            kRagUsageUnavailable,
            style: TextStyle(
              color: DesignTokens.onVoicePrimaryMuted,
              fontSize: 14,
            ),
          ),
        ),
      ),
    );
  }
}
