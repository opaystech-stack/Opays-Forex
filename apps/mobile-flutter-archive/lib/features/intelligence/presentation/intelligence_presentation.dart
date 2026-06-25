/// Couche **Presentation** de la feature `intelligence` (RAG, OCR, multi-boutiques).
///
/// Cette couche regroupe les écrans et widgets de la couche intelligence
/// (alimentation du stock par OCR, révision + fuzzy match, onboarding
/// questionnaire, requête IA avec `Bouton_Micro` ≥ 96 dp, UI de gating et
/// d'usage). Elle applique la charte `VoiceFirstColors`/`VoiceFirstTheme` et
/// les contraintes d'accessibilité (cibles ≥ 48 dp, contraste ≥ 4.5:1).
///
/// Elle dépend de la couche `application` (contrôleurs Riverpod). Ce fichier est
/// un point d'entrée (barrel) provisoire : il garantit le suivi du dossier et la
/// réussite de `flutter analyze` tant qu'aucun symbole n'y est encore exporté.
library;

export 'assistant_search_bar.dart';
export 'feature_gate.dart';
export 'onboarding_questionnaire_screen.dart';
export 'rag_query_screen.dart';
export 'rag_usage_display.dart';
export 'stock_feed_review_screen.dart';
export 'stock_feed_screen.dart';
