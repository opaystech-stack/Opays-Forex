import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/rag_repository.dart';
import '../domain/rag_usage.dart';

/// Provider d'usage RAG exposant le volume documentaire consommé et le
/// Quota_RAG du plan courant (R2.5).
///
/// Responsabilité unique : exposer à la couche `presentation` (tâche 9.5) un
/// `AsyncValue<RagUsage>` issu de `GET /rag/usage`, en **réutilisant**
/// [RagRepository.usage] (tâche 7.5) — aucune logique d'accès réseau n'est
/// dupliquée.
///
/// Le cas illimité (Enterprise) est porté par le modèle [RagUsage]
/// (`quotaBytes == null`) : l'affichage le distingue d'un quota fini (Pro).
///
/// `RagRepository.usage()` lève une `RagException` française en l'absence de
/// réseau (R7.4) ; cet échec est exposé tel quel via l'état `error` de
/// l'`AsyncValue`, sans bloquer le cœur métier hors ligne.
final ragUsageProvider = FutureProvider.autoDispose<RagUsage>((ref) async {
  return ref.watch(ragRepositoryProvider).usage();
});
