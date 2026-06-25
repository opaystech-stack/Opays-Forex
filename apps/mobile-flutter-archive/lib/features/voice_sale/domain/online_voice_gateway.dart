import 'dart:async';

import 'local_nlu_parser.dart';

/// VoiceProcessingSource — origine du brouillon produit par le
/// [OnlineVoiceGateway].
///
/// Sert uniquement à informer la couche présentation (indicateur **non
/// bloquant**) ; le parcours métier ne dépend jamais de cette valeur.
enum VoiceProcessingSource {
  /// Traitement obtenu en ligne dans le Seuil_Latence.
  online,

  /// Repli_Local déclenché (pas de réseau ou dépassement du Seuil_Latence).
  repliLocal,
}

/// VoiceProcessingResult — résultat **toujours exploitable** du traitement
/// vocal : un [VoiceDraft] garanti et sa [source] (Requirements 18.4, 18.6).
class VoiceProcessingResult {
  /// Construit un résultat de traitement vocal.
  const VoiceProcessingResult({required this.draft, required this.source});

  /// Brouillon_Vente ou Brouillon_Depense produit — **jamais** `null` (R18.6).
  final VoiceDraft draft;

  /// Origine du brouillon (en ligne ou Repli_Local).
  final VoiceProcessingSource source;

  /// `true` si le brouillon provient du Repli_Local.
  bool get isRepliLocal => source == VoiceProcessingSource.repliLocal;
}

/// OnlineVoiceProcessor — abstraction du traitement vocal **en ligne** (NLU/RAG
/// serveur derrière le Backend).
///
/// Volontairement minimale : le [OnlineVoiceGateway] ne connaît ni HTTP, ni
/// l'implémentation. En l'absence d'implémentation branchée (offline-first par
/// défaut), le gateway traite tout localement.
///
/// L'interface n'expose volontairement qu'un seul membre : c'est le **point
/// d'extension** substituable du traitement en ligne (branché au câblage final),
/// et non une fonction utilitaire.
// ignore: one_member_abstracts
abstract class OnlineVoiceProcessor {
  /// Tente de produire un [VoiceDraft] à partir de [transcript] via le réseau.
  ///
  /// Peut échouer (réseau, serveur) ou dépasser le Seuil_Latence : le gateway
  /// gère ces cas par un Repli_Local, sans jamais propager d'erreur réseau.
  Future<VoiceDraft> process(String transcript);
}

/// OnlineVoiceGateway — garde de repli organisant la **course** entre le
/// traitement vocal en ligne et le `Seuil_Latence`, avec garantie de brouillon
/// local (Requirement 18).
///
/// ## Règle de décision (déterministe)
/// - Hors réseau **ou** aucun [OnlineVoiceProcessor] branché ⇒ Repli_Local
///   immédiat (R18.1).
/// - En ligne ⇒ appel du processeur en course contre [seuilLatence] (2 s) :
///   - réponse obtenue avant le seuil ⇒ résultat **en ligne** ;
///   - dépassement du seuil, erreur réseau, ou indisponibilité ⇒ Repli_Local
///     (R18.2).
///
/// ## Invariants offline-first
/// - [process] retourne **toujours** un [VoiceProcessingResult] portant un
///   [VoiceDraft] non nul (R18.6).
/// - Aucune exception réseau n'est propagée et **aucun** message « connexion
///   requise » n'est produit ici (R18.4) : le repli est silencieux et le
///   Flux_Gatekeeper se poursuit jusqu'à la Popup_Confirmation (R18.5).
class OnlineVoiceGateway {
  /// Construit le gateway.
  ///
  /// [localParser] est le Parser_NLU_Local garantissant un brouillon hors ligne.
  /// [onlineProcessor] est optionnel : `null` ⇒ traitement toujours local
  /// (défaut offline-first, jusqu'au branchement réseau en câblage final).
  const OnlineVoiceGateway({
    required LocalNluParser localParser,
    OnlineVoiceProcessor? onlineProcessor,
  })  : _localParser = localParser,
        _onlineProcessor = onlineProcessor;

  /// Durée maximale d'attente d'une réponse vocale en ligne (R18.2).
  static const Duration seuilLatence = Duration(seconds: 2);

  final LocalNluParser _localParser;
  final OnlineVoiceProcessor? _onlineProcessor;

  /// Traite [transcript] selon la disponibilité réseau ([online]).
  ///
  /// Garantit un [VoiceProcessingResult] exploitable dans tous les cas (R18.6),
  /// sans message réseau bloquant (R18.4).
  Future<VoiceProcessingResult> process(
    String transcript, {
    required bool online,
  }) async {
    final processor = _onlineProcessor;

    // Pas de réseau (R18.1) ou aucun traitement en ligne disponible ⇒ local.
    if (!online || processor == null) {
      return _repliLocal(transcript);
    }

    try {
      // Course contre le Seuil_Latence : .timeout déclenche le repli au-delà
      // de 2 s (R18.2). Toute erreur réseau/serveur bascule aussi en local.
      final draft = await processor.process(transcript).timeout(seuilLatence);
      return VoiceProcessingResult(
        draft: draft,
        source: VoiceProcessingSource.online,
      );
    } catch (_) {
      // Timeout (R18.2), erreur réseau ou indisponibilité : Repli_Local
      // silencieux, jamais de message « connexion requise » (R18.4).
      return _repliLocal(transcript);
    }
  }

  /// Produit un résultat local garanti via le [LocalNluParser] (R18.3, R18.6).
  VoiceProcessingResult _repliLocal(String transcript) => VoiceProcessingResult(
        draft: _localParser.parse(transcript),
        source: VoiceProcessingSource.repliLocal,
      );
}
