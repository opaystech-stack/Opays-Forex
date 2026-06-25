import '../../../domain/money.dart';
import 'sale_draft.dart';

/// Construit le **texte de relecture vocale** (TTS) d'un [SaleDraft], en
/// français, à destination du Module_TTS (`TtsProvider`).
///
/// Fonction **pure** (aucun effet de bord, déterministe) : elle est donc
/// réutilisable tant par la couche `data`/`application` pour la synthèse vocale
/// que par les tests à base de propriétés (Property 10).
///
/// Le texte énonce, dans cet ordre, le **produit**, la **quantité**, le **prix
/// unitaire** et le **total** du brouillon (R5.1), puis se termine par une
/// **invite de confirmation en français** (R5.2). Les champs non renseignés
/// ([DraftField.missing]) sont énoncés « à compléter » plutôt que d'être
/// omis, afin de rester cohérent avec le récapitulatif visuel (R4.7) et de ne
/// jamais bloquer le flux (R10.2).
///
/// Les montants (prix unitaire, total) sont formatés via [formatMoney] —
/// réutilisation de la logique monétaire partagée, aucune duplication.
String buildSaleSummarySpeech(SaleDraft draft) {
  final product = draft.productName.isPresent
      ? draft.productName.valueOrNull!
      : _aCompleter;

  final quantity = draft.quantity.isPresent
      ? draft.quantity.valueOrNull!.toString()
      : _aCompleter;

  final unitPrice = draft.unitPriceMinor.isPresent
      ? formatMoney(draft.unitPriceMinor.valueOrNull!, draft.currency)
      : _aCompleter;

  final totalField = draft.totalMinor;
  final total = totalField.isPresent
      ? formatMoney(totalField.valueOrNull!, draft.currency)
      : _aCompleter;

  return 'Récapitulatif de la vente. '
      'Produit : $product. '
      'Quantité : $quantity. '
      'Prix unitaire : $unitPrice. '
      'Total : $total. '
      '$confirmationPrompt';
}

/// Invite de confirmation vocale en français énoncée à la fin du récapitulatif
/// (R5.2) : indique les commandes vocales disponibles.
const String confirmationPrompt =
    'Dites « confirmer » pour valider, « annuler » pour recommencer, '
    'ou « corriger » pour redicter.';

/// Libellé énoncé pour un champ non renseigné (cohérent avec « à compléter »
/// affiché dans la Popup_Confirmation, R4.7).
const String _aCompleter = 'à compléter';
