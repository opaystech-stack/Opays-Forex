import 'package:freezed_annotation/freezed_annotation.dart';

import '../money.dart';
import 'cart_line.dart';

part 'sale_draft.freezed.dart';

/// Origine d'une vente : dictée vocale ou saisie manuelle (R10.1).
enum SaleType { voice, manual }

/// SaleDraft — brouillon de vente immuable et **NON persisté** (pattern Gatekeeper).
///
/// Un `SaleDraft` représente une vente *capturée* (par exemple par la voix) AVANT
/// toute confirmation. Il s'agit d'un objet intermédiaire qui ne doit JAMAIS, par
/// lui-même, déclencher une écriture en base de données ni dans la File_Sync.
///
/// Le flux attendu est :
/// 1. Capture → construction d'un `SaleDraft` (en mémoire uniquement).
/// 2. Étape de confirmation explicite (popup ou validation vocale) — le « portail ».
/// 3. À la confirmation seulement, le draft est converti en `SaleResult` persisté
///    (décrément du stock + mise en File_Sync).
///
/// Tant qu'un `SaleDraft` n'a pas franchi le portail de confirmation, aucune
/// donnée n'est écrite : le brouillon reste librement modifiable ou abandonnable.
///
/// Invariants :
/// - `lines` non vide : un brouillon de vente porte au moins une ligne.
/// - `discountMinor >= 0` : remise globale en entier (`*Minor`), jamais négative.
/// - `currency` explicite, partagée par toutes les lignes.
@freezed
class SaleDraft with _$SaleDraft {
  @Assert('lines.length > 0', 'un SaleDraft doit contenir au moins une ligne')
  @Assert('discountMinor >= 0', 'discountMinor doit être positif ou nul')
  const factory SaleDraft({
    required List<CartLine> lines,
    required Currency currency,
    required SaleType saleType,
    @Default(0) int discountMinor,
    String? customerId,
  }) = _SaleDraft;
}
