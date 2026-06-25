/// Couche **Application** de la feature `intelligence` (RAG, OCR, multi-boutiques).
///
/// Cette couche regroupe les contrôleurs Riverpod et l'orchestration d'état de
/// la couche intelligence : `StockFeedController`, `StockFeedReviewController`,
/// `OnboardingQuestionnaireController`, `RagQueryController`,
/// `FeatureGatingController`.
///
/// Elle coordonne les couches `domain` et `data` pour la couche `presentation`.
/// Ce fichier est un point d'entrée (barrel) provisoire : il garantit le suivi
/// du dossier et la réussite de `flutter analyze` tant qu'aucun symbole n'y est
/// encore exporté.
library;

export 'assistant_controller.dart';
export 'feature_gating_controller.dart';
export 'onboarding_questionnaire_controller.dart';
export 'rag_query_controller.dart';
export 'rag_usage_controller.dart';
export 'stock_feed_controller.dart';
export 'stock_feed_review_controller.dart';
