import '../../../domain/entities/sale_draft.dart';

/// WalkInCustomer — le « Client_Passage » du domaine (R13.3).
///
/// Un Client_Passage est un acheteur **non enregistré** dans l'annuaire : il
/// permet d'attribuer une Vente sans créer de fiche Client. Il ne possède donc
/// aucun identifiant de fiche (`customerId == null`) et son attribution ne
/// donne jamais lieu à une écriture dans la table Clients ni à une entrée
/// File_Sync côté clients.
///
/// Couche `domain` pure : aucune dépendance Flutter/Drift/réseau. La logique est
/// totale et déterministe et sert de source de vérité à l'UI comme aux
/// repositories offline-first.
///
/// Modèle d'attribution : une Vente est attribuée à un Client_Passage si et
/// seulement si elle ne référence aucune fiche Client enregistrée. L'absence de
/// fiche se matérialise par un `customerId` nul (le « marqueur » canonique
/// [customerId]). Aucune entité `Customer` n'est jamais matérialisée pour un
/// Client_Passage.
class WalkInCustomer {
  const WalkInCustomer._();

  /// Libellé français affiché pour une Vente attribuée à un Client_Passage.
  static const String displayName = 'Client de passage';

  /// Identifiant de fiche d'un Client_Passage : toujours absent.
  ///
  /// Un Client_Passage n'a pas de fiche, donc pas d'`id` de Client. C'est le
  /// marqueur canonique d'attribution d'une Vente à un Client_Passage.
  static const String? customerId = null;

  /// `true` ssi [candidateCustomerId] désigne un Client_Passage (aucune fiche).
  ///
  /// C'est le cas exactement lorsqu'aucun identifiant de Client enregistré n'est
  /// fourni : valeur nulle, ou chaîne vide une fois les espaces retirés.
  static bool isWalkIn(String? candidateCustomerId) =>
      (candidateCustomerId ?? '').trim().isEmpty;

  /// `true` ssi [draft] est attribué à un Client_Passage (pas de fiche Client).
  static bool isWalkInSale(SaleDraft draft) => isWalkIn(draft.customerId);

  /// Attribue [draft] à un Client_Passage, sans créer de fiche Client (R13.3).
  ///
  /// Retourne un brouillon dont le `customerId` est effacé (marqueur [customerId]
  /// canonique) : la Vente reste pleinement valide et persistable, mais
  /// n'entraîne aucune création de Client ni d'entrée File_Sync côté clients.
  /// Idempotent : un brouillon déjà attribué à un Client_Passage est renvoyé
  /// inchangé.
  static SaleDraft attribute(SaleDraft draft) =>
      draft.customerId == null ? draft : draft.copyWith(customerId: null);
}
