import 'package:freezed_annotation/freezed_annotation.dart';

import '../../../domain/money.dart';
import '../../../domain/sale_calculator.dart';

part 'sale_draft.freezed.dart';

/// DraftField — champ d'un [SaleDraft] pouvant être **renseigné** (`present`)
/// ou **non renseigné** (`missing`, c.-à-d. « à compléter », R4.7).
///
/// Type immuable (Freezed) générique sur la valeur portée. Sert à distinguer
/// explicitement « valeur absente de la dictée » de toute valeur par défaut,
/// afin que la Popup_Confirmation signale précisément les champs manquants.
@freezed
class DraftField<T> with _$DraftField<T> {
  /// Champ renseigné, portant [value].
  const factory DraftField.present(T value) = DraftFieldPresent<T>;

  /// Champ non renseigné — affiché « à compléter » (R4.7).
  const factory DraftField.missing() = DraftFieldMissing<T>;

  const DraftField._();

  /// `true` si le champ porte une valeur.
  bool get isPresent => this is DraftFieldPresent<T>;

  /// `true` si le champ est « à compléter ».
  bool get isMissing => this is DraftFieldMissing<T>;

  /// Valeur portée, ou `null` si le champ est manquant.
  T? get valueOrNull => switch (this) {
        final DraftFieldPresent<T> p => p.value,
        _ => null,
      };
}

/// SaleDraft — Brouillon_Vente **immuable** et **en mémoire uniquement**
/// (Requirements 3, 4, 10) de l'expérience voice-first.
///
/// Distinct de `lib/domain/entities/sale_draft.dart` (suite marchand / POS) :
/// ce brouillon-ci modélise une vente **mono-ligne** dictée à la voix, dont
/// chaque champ peut être absent ([DraftField.missing]) pour pouvoir afficher
/// un récapitulatif partiel sans bloquer le flux (R4.7, R10.2).
///
/// Aucune persistance : conformément à R3.7, le brouillon vit en mémoire tant
/// que l'utilisateur ne l'a pas confirmé. Le total est dérivé via la logique
/// monétaire partagée ([computeSale] / [Money]) — aucune duplication de calcul.
@freezed
class SaleDraft with _$SaleDraft {
  const factory SaleDraft({
    /// Nom de produit dicté (R4.2).
    required DraftField<String> productName,

    /// Quantité dictée (R4.2).
    required DraftField<int> quantity,

    /// Prix unitaire dicté, en unités mineures de [currency] (R4.2).
    required DraftField<int> unitPriceMinor,

    /// Devise du brouillon (porte le nombre de décimales pour l'affichage).
    required Currency currency,

    /// Texte source de la dictée (traçabilité ; non persisté — R3.7).
    required String rawTranscript,

    /// `false` ⇒ produit « non résolu » : récapitulatif affiché sans blocage
    /// (R10.2). Branché ultérieurement sur un `ProductResolver` (R10.1).
    @Default(false) bool productResolved,
  }) = _SaleDraft;

  const SaleDraft._();

  /// Total calculé = quantité × prix unitaire (unités mineures), via
  /// [computeSale] (réutilisation de la logique monétaire — aucune duplication).
  ///
  /// `missing` si la quantité ou le prix unitaire n'est pas renseigné, ou si la
  /// quantité dictée n'est pas strictement positive (entrée incohérente).
  DraftField<int> get totalMinor {
    final qty = quantity.valueOrNull;
    final unitPrice = unitPriceMinor.valueOrNull;
    if (qty == null || unitPrice == null || qty <= 0 || unitPrice < 0) {
      return const DraftField<int>.missing();
    }
    final computed = computeSale(
      currency: currency,
      lines: [
        SaleLineInput(
          productId: productName.valueOrNull ?? 'brouillon',
          quantity: qty,
          unitPriceMinor: unitPrice,
        ),
      ],
    );
    return DraftField<int>.present(computed.totalMinor);
  }

  /// `true` lorsque les trois champs dictés (produit, quantité, prix unitaire)
  /// sont renseignés.
  bool get isComplete =>
      productName.isPresent && quantity.isPresent && unitPriceMinor.isPresent;

  /// Clés canoniques des champs « à compléter » (R4.7). L'ensemble retourné est
  /// exactement celui des champs `missing` du brouillon.
  List<String> get missingFields => [
        if (productName.isMissing) 'productName',
        if (quantity.isMissing) 'quantity',
        if (unitPriceMinor.isMissing) 'unitPriceMinor',
      ];
}

/// ProductResolution — résultat de la résolution d'un nom de produit dicté
/// (point d'extension Requirement 10).
///
/// `resolved` : un produit du catalogue a été apparié (id + nom canonique).
/// `unresolved` : aucun produit apparié — on conserve le nom prononcé pour
/// affichage « non résolu » sans bloquer le flux (R10.2/10.3).
@freezed
class ProductResolution with _$ProductResolution {
  /// Produit résolu : identifiant + nom canonique du catalogue.
  const factory ProductResolution.resolved(String productId, String name) =
      ProductResolutionResolved;

  /// Produit non résolu : nom prononcé conservé tel quel.
  const factory ProductResolution.unresolved(String spokenName) =
      ProductResolutionUnresolved;
}
