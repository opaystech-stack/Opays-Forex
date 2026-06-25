import '../domain/sale_draft.dart';

/// ProductResolver — point d'extension de la **résolution produit**
/// (Requirement 10).
///
/// Cette interface de présentation découple la production d'un
/// [SaleDraft] de la source qui apparie un nom de produit dicté à un produit
/// du catalogue. Elle permet de **substituer** la stratégie de résolution
/// (vente ad hoc « zéro saisie », OCR de factures, recherche floue offline,
/// résolution serveur) **sans modifier l'Ecran_Accueil ni la
/// Popup_Confirmation** (R10.1).
///
/// Le contrat est **synchrone et non bloquant** : `resolve` ne doit jamais
/// dépendre du réseau ni d'une opération asynchrone susceptible de figer le
/// flux vocal (cohérent offline-first). Les implémentations qui auraient
/// besoin d'I/O doivent rester hors périmètre de cette spec (R10.3).
///
/// L'interface n'expose volontairement qu'un seul membre : c'est le **point
/// d'extension** substituable du Requirement 10, et non une fonction utilitaire.
// ignore: one_member_abstracts
abstract class ProductResolver {
  /// Résout [spokenName] (nom de produit prononcé) en une [ProductResolution].
  ///
  /// Renvoie une résolution `resolved` lorsqu'un produit du catalogue est
  /// apparié, sinon une résolution `unresolved` conservant le nom prononcé
  /// afin d'afficher le récapitulatif « non résolu » sans bloquer le flux
  /// (R10.2). (R10.1)
  ProductResolution resolve(String spokenName);
}

/// UnresolvedProductResolver — implémentation **par défaut** de cette spec.
///
/// Elle **ne résout rien** : tout nom prononcé est renvoyé tel quel via
/// [ProductResolution.unresolved], si bien que la Popup_Confirmation peut
/// afficher le produit comme « non résolu » plutôt que de bloquer le flux
/// (R10.2).
///
/// Conforme à R10.3, cette implémentation est **pure** : `const`,
/// **non bloquante**, **sans réseau** et **sans persistance**. Elle sert de
/// point d'extension neutre tant que les specs « zéro saisie » (vente ad hoc,
/// OCR, recherche floue, résolution serveur) ne sont pas branchées.
class UnresolvedProductResolver implements ProductResolver {
  /// Construit le résolveur par défaut (aucun état, donc `const`).
  const UnresolvedProductResolver();

  @override
  ProductResolution resolve(String spokenName) =>
      ProductResolution.unresolved(spokenName);
}
