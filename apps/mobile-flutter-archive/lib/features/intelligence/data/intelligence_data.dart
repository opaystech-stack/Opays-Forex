/// Couche **Data** de la feature `intelligence` (RAG, OCR, multi-boutiques).
///
/// Cette couche regroupe les repositories offline-first et les services d'accès
/// distant de la couche intelligence : `OcrService` (`POST /ai/ocr/invoice`),
/// `StockFeedRepository` (local-first → `Mouvement_Stock_IN` + `File_Sync`),
/// `RagRepository`, intercepteur `ApiClient` joignant le token du
/// `SecureTokenStore`, repository d'onboarding documentaire.
///
/// Elle dépend de la couche `domain` et jamais de la couche `presentation`. Ce
/// fichier est un point d'entrée (barrel) regroupant les symboles de la couche
/// data de la feature `intelligence`.
library;

export 'intelligence_api_client.dart';
export 'intelligence_ocr_service.dart';
export 'ocr_draft_mapper.dart';
export 'onboarding_profile_repository.dart';
export 'rag_repository.dart';
export 'secure_token_auth_interceptor.dart';
export 'stock_feed_repository.dart';
