/// Couche **Domain** de la feature `intelligence` (RAG, OCR, multi-boutiques).
///
/// Cette couche regroupe la logique métier **pure** (modèles immuables Freezed,
/// invariants, fonctions déterministes) de la couche intelligence : mapping
/// OCR → `BrouillonAlimentation`, `FuzzyMatcher`, validation `Money`,
/// `RagUsage`, `SubscriptionView`.
///
/// Conformément à la Clean Architecture du projet (Domain → Data → UI), cette
/// couche ne dépend d'aucune couche supérieure. Ce fichier est un point
/// d'entrée (barrel) regroupant les modèles immuables de la couche domaine.
library;

export 'brouillon_alimentation.dart';
export 'extracted_item.dart';
export 'fuzzy_matcher.dart';
export 'match_candidate.dart';
export 'ocr_request.dart';
export 'onboarding_profile.dart';
export 'rag_usage.dart';
export 'subscription_view.dart';
