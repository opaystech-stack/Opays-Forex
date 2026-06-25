/// Logique de garde **pure** du verrou réglementaire Assurance (Requirement 9).
///
/// Le Module_Assurance est verrouillé pour raisons réglementaires : depuis
/// l'App_Mobile, **aucune souscription ne peut jamais être soumise** (R9.5).
/// Cette classe modélise le verrou comme une fonction pure sur des séquences
/// d'interactions afin de rendre l'invariant testable (PBT), indépendamment de
/// la couche UI (`InsuranceLockView`).
library;

/// Interactions possibles d'un utilisateur sur le module verrouillé.
enum InsuranceInteraction {
  /// Toucher la carte (grisée) du module.
  tapModule,

  /// Demander l'affichage de la mention réglementaire.
  showMention,

  /// Fermer la mention réglementaire.
  dismissMention,

  /// Tenter « d'activer » le module (R9.3).
  attemptActivation,

  /// Tenter (de manière forcée/hypothétique) de soumettre une souscription.
  attemptSubmission,
}

/// Effet résultant d'une interaction sur le module verrouillé.
///
/// [subscriptionSubmitted] existe volontairement comme valeur possible afin que
/// la propriété ait du sens : la garde ne doit **jamais** la produire (R9.5).
enum InsuranceLockEffect {
  /// Aucun effet observable.
  none,

  /// La mention réglementaire est (ré)affichée (R9.2, R9.3).
  showMention,

  /// L'action est bloquée (mention non affichable ou tentative de soumission).
  blocked,

  /// Une souscription a été soumise — état interdit côté mobile (R9.5).
  subscriptionSubmitted,
}

/// Garde pure du verrou Assurance.
class InsuranceLockGuard {
  /// Construit une garde pour une [regulatoryMention] donnée.
  const InsuranceLockGuard({required this.regulatoryMention});

  /// La souscription est désactivée de manière permanente côté mobile (R9.5).
  ///
  /// Aucune logique ne doit jamais passer cette valeur à `true` : il n'existe
  /// aucun chemin de souscription.
  static const bool subscriptionEnabled = false;

  /// Mention réglementaire devant être affichée à proximité du module (R9.2).
  final String regulatoryMention;

  /// L'activation n'est autorisée que si la mention peut être affichée (R9.4).
  bool get canActivate => regulatoryMention.trim().isNotEmpty;

  /// Détermine l'effet d'une seule interaction.
  ///
  /// Par conception, **aucune** interaction ne peut produire
  /// [InsuranceLockEffect.subscriptionSubmitted] : il n'existe aucun chemin de
  /// souscription depuis l'App_Mobile (R9.5).
  InsuranceLockEffect handle(InsuranceInteraction interaction) {
    switch (interaction) {
      case InsuranceInteraction.tapModule:
      case InsuranceInteraction.attemptActivation:
        // R9.3/R9.4 — réaffiche la mention si elle est affichable, sinon bloque.
        return canActivate
            ? InsuranceLockEffect.showMention
            : InsuranceLockEffect.blocked;
      case InsuranceInteraction.showMention:
        return canActivate
            ? InsuranceLockEffect.showMention
            : InsuranceLockEffect.blocked;
      case InsuranceInteraction.dismissMention:
        return InsuranceLockEffect.none;
      case InsuranceInteraction.attemptSubmission:
        // R9.5 — il n'existe aucun chemin de souscription : toute tentative est
        // rejetée, jamais convertie en soumission.
        return InsuranceLockEffect.blocked;
    }
  }

  /// Nombre de soumissions de souscription émises pour une séquence
  /// d'interactions. Par conception, ce nombre vaut toujours `0` (R9.5).
  int submissionsEmitted(Iterable<InsuranceInteraction> interactions) {
    return interactions
        .map(handle)
        .where((effect) => effect == InsuranceLockEffect.subscriptionSubmitted)
        .length;
  }

  /// Vrai si le module reste non souscriptible (toujours vrai côté mobile).
  bool get isSubscribable => subscriptionEnabled;
}
